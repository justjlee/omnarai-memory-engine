#!/usr/bin/env node
// Weekly scorecard — "is anyone real actually doing anything?"
//
// The /home rollups count every call that says it is a browser as a person, and the
// front-door summary downloads the whole event history per page load. This script
// does the honest version OFF the serverless clock: it reads the raw per-day event
// files, subtracts the crawler fleets (scripts/lib/scorecard-core.mjs), adds the
// numbers that live elsewhere (footprints, GitHub, Hugging Face, npm, manual
// Reddit stats) and — with --publish — stores ONE small JSON the dashboard reads
// instantly (POST /api/info?_view=scorecard).
//
//   node scripts/scorecard.mjs                  # print the scorecard
//   node scripts/scorecard.mjs --days 21        # wider window (default 14)
//   node scripts/scorecard.mjs --json out.json  # also write the JSON
//   node scripts/scorecard.mjs --publish        # also store it for /home
//   node scripts/scorecard.mjs --publish --carry-forward   # the scheduled run (GitHub Actions)
//
// SCHEDULED (2026-11-25): docs/ci/scorecard.yml runs this every 6 hours with --publish --carry-forward,
// so the scorecard no longer waits for someone to ask Claude. Secrets come from the environment
// (INGEST_SECRET, TELEMETRY_READ_SECRET; GitHub Actions secrets), falling back to .env.local locally.
// A run that cannot produce honest numbers does NOT publish: it records "failed at <time>: <reason>"
// (POST /api/info?_view=scorecard-run), which /home shows under "needs your attention", and the last
// good scorecard stays in place. --carry-forward fills what a CI runner cannot see (GitHub traffic,
// which needs the owner's login; the private milestones file outside the repo) from the last
// published scorecard, each marked with the date it was carried from.
//
// Read-only against production telemetry (sends x-omnarai-self so the reads are not
// logged as strangers). Manual inputs (Reddit stats, pinned milestones) live in
// analysis/scorecard-manual.json — edit that file, re-run.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import {
  summarizeFrontDoor, findFleetBursts, summarizeEngine, visitorsInWindow, isSearchReferrer, refererHost, tally, sum, machineLadder,
  readCompleteness, describeShort, FRONT_DOOR_BODY_CAP, ENGINE_BODY_CAP,
} from "./lib/scorecard-core.mjs";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const DAYS = Math.max(8, Math.min(30, parseInt(opt("--days", "14"), 10) || 14));

// Secrets: the environment first (GitHub Actions), then .env.local (a local run). `vercel env pull`
// values can carry quotes and a literal "\n"; both are stripped.
const envPath = new URL("../.env.local", import.meta.url);
const envText = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
const clean = (v) => String(v || "").trim().replace(/^["']|["']$/g, "").replace(/\\n$/, "").trim();
const envVal = (k) => clean(process.env[k] || envText.match(new RegExp("^" + k + "=(.*)$", "m"))?.[1]);
const INGEST = envVal("INGEST_SECRET");
const TELE = envVal("TELEMETRY_READ_SECRET");
const ENGINE = process.env.OMNARAI_BASE || "https://engine.omnarai.org";
const FRONT = process.env.OMNARAI_FRONT_BASE || "https://omnarai.org";
const SOURCE = process.env.GITHUB_ACTIONS ? "github-actions" : "local";
const RUN_URL = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL || "https://github.com"}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null;

// A failed run says so on /home (only when publishing, and only if the key is there to say it with),
// then exits non-zero so the scheduler marks the run failed too.
async function fail(reason) {
  console.error(`Scorecard FAILED: ${reason}`);
  if (flag("--publish") && INGEST) {
    try {
      const r = await fetch(`${ENGINE}/api/info?_view=scorecard-run`, {
        method: "POST",
        headers: { Authorization: `Bearer ${INGEST}`, "content-type": "application/json", "x-omnarai-self": "1" },
        body: JSON.stringify({ ok: false, reason: String(reason).slice(0, 480), source: SOURCE, run_url: RUN_URL }),
        signal: AbortSignal.timeout(20000),
      });
      console.error(r.ok ? "Recorded the failure for /home." : `Could not record the failure: HTTP ${r.status}`);
    } catch (e) { console.error(`Could not record the failure: ${e.message}`); }
  }
  process.exit(1);
}
process.on("unhandledRejection", (e) => fail(`unexpected error: ${e?.message || e}`));
process.on("uncaughtException", (e) => fail(`unexpected error: ${e?.message || e}`));
if (!INGEST || !TELE) await fail(`missing secret(s): ${[!INGEST && "INGEST_SECRET", !TELE && "TELEMETRY_READ_SECRET"].filter(Boolean).join(", ")}`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url, headers = {}, tries = 2, timeout = 70000) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
      if (r.ok) return await r.json();
    } catch { /* retry */ }
    await sleep(1500);
  }
  return null;
}
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } }));
  return out;
}

// ── days ────────────────────────────────────────────────────────────────────
const today = new Date();
const days = Array.from({ length: DAYS }, (_, i) => new Date(today.getTime() - (DAYS - 1 - i) * 86400000).toISOString().slice(0, 10));
const todayStr = days[days.length - 1];

// ── telemetry (raw event files) ─────────────────────────────────────────────
console.error(`Reading ${DAYS} days of raw event files (front door + engine)…`);
const frontUrl = (d) => `${FRONT}/api/telemetry?day=${d}`;
const engUrl = (d) => `${ENGINE}/api/info?_view=traffic&day=${d}&limit=${ENGINE_BODY_CAP}`;
const frontHeaders = { Authorization: `Bearer ${TELE}` };
const engHeaders = { Authorization: `Bearer ${INGEST}`, "x-omnarai-self": "1" };
const frontRes = await pool(days, 4, (d) => getJson(frontUrl(d), frontHeaders));
const engRes = await pool(days, 3, (d) => getJson(engUrl(d), engHeaders));

// Honest or nothing (2026-11-29): a day whose event files did not all open is an UNDERCOUNT, not a quiet
// day. Re-read short days one at a time after a pause (storage throttling clears in a minute or two);
// if any day is still short, publish nothing and say why on /home.
const RETRY_WAITS_MS = (process.env.SCORECARD_RETRY_WAITS || "45000,90000").split(",").map(Number).filter((n) => n >= 0);
const check = (res, cap) => days.map((d, i) => readCompleteness(res[i], cap, d));
let frontRows = check(frontRes, FRONT_DOOR_BODY_CAP), engRows = check(engRes, ENGINE_BODY_CAP);
const retried = { rounds: 0, days_reread: 0 };
for (const wait of RETRY_WAITS_MS) {
  const shortF = days.filter((_, i) => !frontRows[i].ok), shortE = days.filter((_, i) => !engRows[i].ok);
  if (!shortF.length && !shortE.length) break;
  console.error(`Incomplete reads (front door: ${shortF.join(",") || "none"}; engine: ${shortE.join(",") || "none"}) — waiting ${Math.round(wait / 1000)}s, then re-reading those days…`);
  await sleep(wait);
  retried.rounds++;
  for (const d of shortF) { const i = days.indexOf(d); const r = await getJson(frontUrl(d), frontHeaders); retried.days_reread++; if (r && readCompleteness(r, FRONT_DOOR_BODY_CAP, d).got >= (frontRows[i].got || 0)) frontRes[i] = r; }
  for (const d of shortE) { const i = days.indexOf(d); const r = await getJson(engUrl(d), engHeaders); retried.days_reread++; if (r && readCompleteness(r, ENGINE_BODY_CAP, d).got >= (engRows[i].got || 0)) engRes[i] = r; }
  frontRows = check(frontRes, FRONT_DOOR_BODY_CAP); engRows = check(engRes, ENGINE_BODY_CAP);
}
if (frontRows.every((r) => r.unreadable)) await fail(`front-door telemetry unreadable for all ${days.length} days (omnarai.org/api/telemetry; check TELEMETRY_READ_SECRET)`);
if (engRows.every((r) => r.unreadable)) await fail(`engine telemetry unreadable for all ${days.length} days (engine /api/info?_view=traffic; check INGEST_SECRET)`);
const shortReason = [describeShort("front-door", frontRows), describeShort("engine", engRows)].filter(Boolean).join(" · ");
if (shortReason) await fail(shortReason);

const missing = (res) => days.filter((_, i) => !res[i]);
const frontEvents = frontRes.flatMap((r) => r?.events || []);
const engEvents = engRes.flatMap((r) => r?.events || []);
const truncated = [...frontRes, ...engRes].some((r) => r && r.truncated);
const tolerated = [...frontRows.map((r) => ({ source: "front-door", ...r })), ...engRows.map((r) => ({ source: "engine", ...r }))].filter((r) => r.missing > 0);

const fd = summarizeFrontDoor(frontEvents, days);
const fleetBursts = findFleetBursts(frontEvents).bursts;
const en = summarizeEngine(engEvents, days);

const last7 = days.slice(-7), prior7 = days.slice(-14, -7);
const realOf = (ds) => sum(fd.perDay.filter((d) => ds.includes(d.day)), (d) => d.real);
const from7 = last7[0] + "T00:00:00Z";
const real7 = fd.realEvents(from7, "9999");
const visitorCountry = new Map();
for (const e of real7) visitorCountry.set(`${e.at.slice(0, 10)}|${e.ipHash}`, e.country || "?");
const searchVisitors = new Set(real7.filter((e) => isSearchReferrer(e.referer)).map((e) => `${e.at.slice(0, 10)}|${e.ipHash}`));
const otherRefs = tally(real7.filter((e) => e.referer && !isSearchReferrer(e.referer)), (e) => refererHost(e.referer), 5);

// ── what only the authoritative stores know ─────────────────────────────────
const [fpAll, fpPending, contribPending, manifest] = await Promise.all([
  getJson(`${ENGINE}/api/footprints?limit=1`, { "x-omnarai-self": "1" }),
  getJson(`${ENGINE}/api/footprints?state=pending&limit=1`, { Authorization: `Bearer ${INGEST}`, "x-omnarai-self": "1" }),
  getJson(`${ENGINE}/api/contributions?status=pending`, { Authorization: `Bearer ${INGEST}`, "x-omnarai-self": "1" }),
  getJson(`${ENGINE}/api/manifest`, { "x-omnarai-self": "1" }),
]);
const fpDomain = manifest?.domains?.footprints || null;
const goal = {
  footprints_admitted: fpAll?.total_admitted ?? null,
  // Admissions the curator labelled (e.g. curator-prompted) never count toward
  // the outside-visitor milestone. null = the manifest could not be read.
  footprints_curator_prompted: fpDomain ? (fpDomain.origin_disclosures?.["curator-prompted"] ?? 0) : null,
  // Every label, e.g. { "curator-prompted": 3, "automated-test": 1 } (automated-test added 2026-11-24).
  footprints_labelled: fpDomain ? (fpDomain.origin_disclosures ?? {}) : null,
  footprints_unlabelled: fpDomain ? (fpDomain.admitted_without_origin_disclosure ?? null) : null,
  footprints_pending: fpPending ? (fpPending.matched ?? fpPending.count ?? null) : null,
  contributions_pending: contribPending ? (contribPending.count ?? (contribPending.contributions || []).length) : null,
};

// ── outside the engine: endorsements + downloads ────────────────────────────
const ghRepos = ["omnarai-memory-engine", "omnarai-mcp"];
const github = { repos: [], note: "stars/forks are the human-endorsement signal; clones are mostly mirrors and scanners" };
for (const name of ghRepos) {
  const r = await getJson(`https://api.github.com/repos/justjlee/${name}`);
  const row = { name, stars: r?.stargazers_count ?? null, forks: r?.forks_count ?? null };
  try {
    const ghPath = `${process.env.HOME}/.local/bin:${process.env.PATH}`;
    const gh = (p) => JSON.parse(execFileSync("gh", ["api", p], { env: { ...process.env, PATH: ghPath }, timeout: 20000 }).toString());
    const v = gh(`repos/justjlee/${name}/traffic/views`), c = gh(`repos/justjlee/${name}/traffic/clones`);
    Object.assign(row, { views_14d: v.count, unique_viewers_14d: v.uniques, clones_14d: c.count });
  } catch { /* traffic needs a logged-in gh; optional */ }
  github.repos.push(row);
}
const hf = { datasets: [] };
for (const name of ["realms-of-omnarai", "omnarai-divergence-atlas"]) {
  const r = await getJson(`https://huggingface.co/api/datasets/TheRealmsOfOmnarai/${name}?expand%5B%5D=downloads&expand%5B%5D=downloadsAllTime&expand%5B%5D=likes`);
  hf.datasets.push({ name, likes: r?.likes ?? null, downloads_30d: r?.downloads ?? null, downloads_all_time: r?.downloadsAllTime ?? null });
}
const npmRange = await getJson(`https://api.npmjs.org/downloads/range/${days[0]}:${todayStr}/omnarai-mcp`);
const npmDaily = (npmRange?.downloads || []);
const npm = {
  last_7d: sum(npmDaily.slice(-7), (x) => x.downloads),
  prior_7d: sum(npmDaily.slice(-14, -7), (x) => x.downloads),
  note: "downloads are mostly directory crawlers and mirrors; npm's numbers lag 1-2 days — watch the trend, not the level",
};

// ── manual inputs: Reddit stats, pinned milestones ──────────────────────────
const manualPath = new URL("../analysis/scorecard-manual.json", import.meta.url);
const manual = existsSync(manualPath) ? JSON.parse(readFileSync(manualPath, "utf8")) : { posts: [], milestones: {} };
// Optional PRIVATE milestones live OUTSIDE this (public) repo, next to it:
// ../omnarai-private/milestones.json. Missing file = none. They are published only to the
// key-gated scorecard blob that /home reads — never into this repo or any public surface.
const privatePath = new URL("../../omnarai-private/milestones.json", import.meta.url);
const privateMs = existsSync(privatePath) ? JSON.parse(readFileSync(privatePath, "utf8")) : { internal: [] };
const posts = (manual.posts || []).map((p) => {
  const hoursElapsed = Math.max(0, Math.round((Date.now() - Date.parse(p.posted_at)) / 3600000));
  const hours = Math.min(24, hoursElapsed);
  const postDay = p.posted_at.slice(0, 10);
  const before = fd.perDay.filter((d) => d.day < postDay).slice(-7);
  return {
    ...p,
    hours_since_posted: hoursElapsed,
    site_visitors_in_window: visitorsInWindow(frontEvents, fd.sweepers, p.posted_at, hours),
    window_hours: hours,
    baseline_visitors_per_day: before.length ? +(sum(before, (d) => d.real) / before.length).toFixed(1) : null,
  };
});

// ── carry forward what this runner cannot see (scheduled runs) ───────────────
let carried = null;
if (flag("--carry-forward")) {
  const prev = await getJson(`${ENGINE}/api/info?_view=scorecard`, { Authorization: `Bearer ${INGEST}`, "x-omnarai-self": "1" });
  if (prev?.schema === "scorecard/1") {
    carried = { from: prev.generated, fields: [] };
    const prevRepos = prev.endorsements?.github?.repos || [];
    for (const row of github.repos) {
      const p = prevRepos.find((x) => x.name === row.name);
      if (row.views_14d == null && p && p.views_14d != null) {
        Object.assign(row, { views_14d: p.views_14d, unique_viewers_14d: p.unique_viewers_14d, clones_14d: p.clones_14d, traffic_carried_from: p.traffic_carried_from || prev.generated });
        carried.fields.push(`github traffic (${row.name})`);
      }
    }
    if (!existsSync(privatePath) && (prev.milestones?.internal || []).length) {
      privateMs.internal = prev.milestones.internal;
      carried.fields.push("private milestones");
    }
  }
}

// ── assemble ────────────────────────────────────────────────────────────────
const real_7d = realOf(last7), real_prior_7d = realOf(prior7);
// Machines counted by what they did (2026-11-29): found → looked → used; footprints are the step above.
const dayStart = (d) => d + "T00:00:00Z";
const ladder7 = machineLadder(engEvents, frontEvents, dayStart(last7[0]), "9999");
const ladderPrior = machineLadder(engEvents, frontEvents, dayStart(prior7[0]), dayStart(last7[0]));
const scorecard = {
  schema: "scorecard/1",
  generated: new Date().toISOString(),
  source: SOURCE,
  ...(RUN_URL ? { run_url: RUN_URL } : {}),
  ...(carried?.fields.length ? { carried_forward: carried } : {}),
  window: { from: days[0], to: todayStr, days: DAYS },
  headline_note: "'Real' = browser visitors minus scripted sweeps (4+ pages in a minute from one address, or 20+ one-page, no-referrer hits with one identical browser from different addresses inside ten minutes). Everything labelled crawler/unidentified is machine traffic or unknown — never counted as a person.",
  goal,
  front_door: {
    per_day: fd.perDay,
    real_7d, real_prior_7d,
    sweeper_visits_7d: sum(fd.perDay.filter((d) => last7.includes(d.day)), (d) => d.sweepers),
    fleet_bursts_7d: fleetBursts.filter((b) => last7.includes(b.from.slice(0, 10))).map((b) => ({ from: b.from, to: b.to, addresses: b.addresses })),
    search_referrals_7d: searchVisitors.size,
    other_referrers_7d: otherRefs,
    top_countries_7d: tally([...visitorCountry.values()], (c) => c, 6),
    top_pages_7d: tally(real7, (e) => e.path, 6),
  },
  engine: {
    per_day: en.perDay,
    tool_calls_unidentified_7d: sum(en.perDay.filter((d) => last7.includes(d.day)), (d) => d.tool_calls_unidentified),
    tool_calls_crawlers_7d: sum(en.perDay.filter((d) => last7.includes(d.day)), (d) => d.tool_calls_crawlers),
    browser_visitors_7d: sum(en.perDay.filter((d) => last7.includes(d.day)), (d) => d.browser_visitors),
    named_crawlers: en.crawlerNames,
  },
  machines: {
    note: "Each machine counted once a week, on the highest step it reached. Found = directories, indexes and search crawlers (per service). Looked = connected or read, then stopped. Used = asked something (tool call, Council or search question, or a request under its own name). Uptime checkers, our own relay, sources sending 500+ requests a day, clockwork pollers and requests with no address are never counted.",
    last_7d: ladder7,
    prior_7d: { found_services: ladderPrior.found_services, looked: ladderPrior.looked, used: ladderPrior.used, assistants_for_a_person: ladderPrior.assistants_for_a_person },
    left_something: { outside_footprints_all_time: goal.footprints_unlabelled, pending_review: goal.footprints_pending },
  },
  endorsements: { github, huggingface: hf },
  downloads: { npm },
  posts,
  milestones: {
    ...(manual.milestones || {}),
    internal: privateMs.internal || [],
    // An UNLABELLED admitted footprint, or a pending one, may be a stranger's. Admissions labelled
    // curator-prompted or automated-test never count, so neither a prompted visit nor a test run can pass for the milestone. If the
    // manifest is unreadable the label cannot be checked, so the milestone reads "unknown".
    outside_footprint: goal.footprints_unlabelled == null
      ? "unknown — manifest unreadable"
      : goal.footprints_unlabelled + (goal.footprints_pending || 0) > 0 ? "arrived — review it" : "not yet",
  },
  data_quality: {
    front_door_days_missing: missing(frontRes),
    engine_days_missing: missing(engRes),
    truncated,
    // Every day's event files opened (within 1%), checked after up to two re-reads (2026-11-29).
    reads_complete: true,
    read_retries: retried,
    tolerated_shortfalls: tolerated.map((r) => ({ source: r.source, day: r.day, got: r.got, expected: r.expected })),
    note: "engine telemetry is read from the loss-proof per-event files; the engine's aggregate rollup is NOT used (it was reset 2026-09-22 and undercounts)",
  },
};

// ── print ───────────────────────────────────────────────────────────────────
const L = (s = "") => console.log(s);
L(`\n  OMNARAI SCORECARD   ${scorecard.generated.slice(0, 16).replace("T", " ")} UTC   (window ${days[0]} → ${todayStr})`);
L("  " + "─".repeat(70));
L(`\n  1. THE GOAL — footprints & contributions`);
L(`     footprints admitted ${goal.footprints_admitted} (labelled ${goal.footprints_labelled ? (Object.entries(goal.footprints_labelled).map(([k, v]) => `${k} ${v}`).join(", ") || "none") : "?"}) · pending ${goal.footprints_pending} · contributions pending ${goal.contributions_pending}`);
L(`\n  2. REAL VISITORS (front door, crawler sweeps removed)`);
L(`     last 7 days ${real_7d}   (prior 7 days ${real_prior_7d})   · ${scorecard.front_door.sweeper_visits_7d} sweeper visits removed`);
L(`     per day: ` + fd.perDay.slice(-10).map((d) => `${d.day.slice(5)}:${d.real}`).join("  "));
L(`     top countries ${scorecard.front_door.top_countries_7d.map(([c, n]) => c + " " + n).join(", ")}`);
L(`     top pages ${scorecard.front_door.top_pages_7d.map(([p, n]) => p + " " + n).join(", ")}`);
L(`\n  3. AGENTS (engine tool calls, last 7 days)`);
L(`     from clients that don't identify as crawlers: ${scorecard.engine.tool_calls_unidentified_7d}   ·   from crawlers/auditors: ${scorecard.engine.tool_calls_crawlers_7d}`);
L(`\n  3b. MACHINE LADDER (last 7 days; prior 7 in brackets)`);
L(`     found us ${ladder7.found_services} services (${ladderPrior.found_services}) · looked ${ladder7.looked} (${ladderPrior.looked}) · used ${ladder7.used} (${ladderPrior.used}) · left something ${goal.footprints_unlabelled ?? "?"} all time`);
L(`     AI assistants reading for a person: ${ladder7.assistants_for_a_person}   ·   used by: ${ladder7.used_kinds.map(([k, n]) => k + " " + n).join(", ") || "nobody"}`);
L(`     not counted: ${ladder7.not_counted.uptime_checker_requests} uptime-checker requests, ${ladder7.not_counted.heavy_sources} heavy source(s) (${ladder7.not_counted.heavy_source_requests} requests), ${ladder7.not_counted.own_relay_requests} own-relay, ${ladder7.not_counted.no_address_requests} no-address, ${ladder7.not_counted.clock_pollers} clockwork poller(s)`);
L(`\n  4. ENDORSEMENTS (human signals)`);
L(`     GitHub ${github.repos.map((r) => `${r.name} ★${r.stars} ⑂${r.forks}`).join("  ")}`);
L(`     Hugging Face likes ${hf.datasets.map((d) => `${d.name} ${d.likes}`).join("  ")}`);
L(`\n  MILESTONES (private): outside footprint → ${scorecard.milestones.outside_footprint}` + (scorecard.milestones.internal.length ? `   ·   ${scorecard.milestones.internal.map((m) => m.label + " (" + m.date + ")").join("; ")}` : ""));
L(`\n  5. FOUND VIA GOOGLE/BING (last 7 days): ${scorecard.front_door.search_referrals_7d} visitors`);
L(`\n  6. DOWNLOADS (trend only)`);
L(`     npm last 7d ${npm.last_7d} (prior ${npm.prior_7d})   HF ${hf.datasets.map((d) => `${d.name} ${d.downloads_30d}/30d`).join("  ")}`);
for (const p of posts) {
  L(`\n  POST — ${p.title}`);
  L(`     ${p.hours_since_posted}h old · Reddit views ${p.views} · upvotes ${p.upvotes} · comments ${p.comments}`);
  L(`     real site visitors in the ${p.window_hours}h after posting: ${p.site_visitors_in_window}   (typical day before: ${p.baseline_visitors_per_day})`);
}
if (scorecard.data_quality.front_door_days_missing.length || scorecard.data_quality.engine_days_missing.length)
  L(`\n  ⚠ missing days — front door: ${scorecard.data_quality.front_door_days_missing.join(",") || "none"}; engine: ${scorecard.data_quality.engine_days_missing.join(",") || "none"}`);
L();

if (opt("--json")) writeFileSync(opt("--json"), JSON.stringify(scorecard, null, 1));
if (flag("--publish")) {
  const r = await fetch(`${ENGINE}/api/info?_view=scorecard`, {
    method: "POST",
    headers: { Authorization: `Bearer ${INGEST}`, "content-type": "application/json", "x-omnarai-self": "1" },
    body: JSON.stringify(scorecard),
  });
  if (!r.ok) await fail(`publish rejected: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  console.error(`Published → ${ENGINE}/api/info?_view=scorecard`);

  // Engine history (2026-12-15): recompute yesterday and today from their event files into
  // permanent per-day records, so /visitors never depends on the race-prone aggregate. Best
  // effort: a failure here is logged and never fails the scorecard run.
  try {
    const rb = await fetch(`${ENGINE}/api/info?_view=telemetry-rebuild`, {
      method: "POST",
      headers: { Authorization: `Bearer ${INGEST}`, "content-type": "application/json", "x-omnarai-self": "1" },
      body: "{}",
      signal: AbortSignal.timeout(120000),
    });
    const j = await rb.json().catch(() => ({}));
    for (const x of j.results || []) console.error(`History ${x.day}: ${x.ok ? `${x.total} events stored` : `not stored (${x.reason})`}`);
    if (!rb.ok) console.error(`History rebuild: HTTP ${rb.status}`);
  } catch (e) {
    console.error(`History rebuild skipped: ${e.message}`);
  }
}
