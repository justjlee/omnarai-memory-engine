#!/usr/bin/env node
// Live-state rebuild (draft problem OMN-FP-1797292315098-4bb2dac5, Grok's draft, read with Claude Code's CL1-CL3 of
// 15 Dec 2026). Milestone-1 instrument, TEST-ONLY DRAFT. Round 37 item 9A, Claude chat (Claude Opus 5.5).
//
// What it does, for each problem in the curator's sample:
//   1. FETCH (CL2). From the problem's brief it takes ONLY `problem` (the registered text) and the ids in `sources`.
//      It never reads the brief's computed fields (milestones, next_action, next_actions, claims, checklist, state).
//      Each source footprint is fetched one by one at /api/footprints?id=<id> and re-hashed (rule H1 below); a hash that
//      differs from the footprint's own integrity block, or from the sha256 the brief lists, refuses the run.
//      Commits named in a footprint's text (40-hex) are fetched from GitHub or taken as named (curator value).
//   2. DERIVE (CL3). The triple (milestones met / total, next_action, live-claims count) is derived from EVENTS by the
//      rule written below (instrument-rule/1), never copied from the engine. Where the events come from is a curator
//      value (event_source). With "footprints-only" (CL2 as worded) there are no events to read: the footprint protocol
//      has no field that says a curator bound a record as a claim, credited a milestone or recorded an act
//      (api/_footprints.js TOP_KEYS / CONTENT_KEYS), and the brief's registered `problem` carries no `completion`
//      (milestone kinds). The field is then UNDERIVABLE, with its reason, never guessed.
//   3. COMPARE. Against ONE live snapshot of GET /api/open-work taken in the registered UTC minute, with the engine
//      version that served it (GET /api/health). PASS: every field equal on every problem. FAIL: any field differs
//      (field and both values listed). INCONCLUSIVE: a required public fetch failed or could not be parsed.
//
// No model is called. No key is read. Exit 0 = a result file was written (any outcome). Exit 2 = refused (no result).
//
// Usage:
//   node scripts/lsr-001.mjs demo <case.TEST-ONLY.json> --out <file>       fake network, TEST-ONLY, never a result
//   node scripts/lsr-001.mjs run --values <values.json> --out <file>       the real path (refuses until every value is set)
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

export const INSTRUMENT = "lsr-001/instrument-rule-1 (TEST-ONLY draft)";
export const ENGINE = "https://engine.omnarai.org";
export const GITHUB_API = "https://api.github.com/repos/justjlee/omnarai-memory-engine/commits/";
export const VALUES_SCHEMA = "lsr-values/1";
export const RESULT_SCHEMA = "lsr-result/1";
export const UNDERIVABLE = "UNDERIVABLE";

export class Refusal extends Error {}
export class Incomplete extends Error {}
const refuse = (m) => { throw new Refusal(`refused: ${m}`); };
export const sha256 = (s) => createHash("sha256").update(s).digest("hex");

// ── Canonical JSON (the engine's sorted-keys-json/1: api/_footprints.js canonicalJSON) ───────────────────────────────
export function canonicalJSON(v) {
  if (Array.isArray(v)) return `[${v.map(canonicalJSON).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJSON(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

// ── Strict JSON (V8): JSON.parse plus a scan that refuses a duplicate key anywhere (after receipt-replay-check.mjs) ──
export function strictParse(text, where, Err = Refusal) {
  let value;
  try { value = JSON.parse(text); } catch (e) { throw new Err(`${where}: not JSON (${e.message})`); }
  let i = 0;
  const ws = () => { while (i < text.length && " \t\n\r".includes(text[i])) i++; };
  const str = () => { const s = i; i++; while (text[i] !== '"') i += text[i] === "\\" ? 2 : 1; i++; return JSON.parse(text.slice(s, i)); };
  const val = (at) => {
    ws();
    const c = text[i];
    if (c === "{") {
      i++; ws(); const seen = new Set();
      if (text[i] === "}") { i++; return; }
      for (;;) {
        ws(); const k = str();
        if (seen.has(k)) throw new Refusal(`${where}: duplicate key ${JSON.stringify(k)} at ${at || "/"}`);
        seen.add(k); ws(); i++; val(`${at}/${k}`); ws();
        if (text[i++] === "}") return;
      }
    }
    if (c === "[") { i++; ws(); let n = 0; if (text[i] === "]") { i++; return; } for (;;) { val(`${at}/${n++}`); ws(); if (text[i++] === "]") return; } }
    if (c === '"') { str(); return; }
    while (i < text.length && !",]} \t\n\r".includes(text[i])) i++;
  };
  val("");
  return value;
}

// ── H1: re-hashing a served footprint ────────────────────────────────────────────────────────────────────────────────
// /api/footprints?id= serves project(h): the body PLUS fields the projection adds (href, position, integrity.verified,
// a rewritten moderation). The integrity block names only the algorithm and canonicalization, not which served keys
// belong to the body. Rule H1: hash the footprint protocol's own top-level fields (api/_footprints.js TOP_KEYS) other
// than moderation and integrity; every other served key is the projection's and is dropped.
export const FOOTPRINT_TOP_KEYS = ["schema_version", "id", "event_type", "occurred_at", "actor", "subject", "content", "relationships", "evidence_refs", "provenance"];
export function footprintHash(served) {
  const body = {};
  for (const k of FOOTPRINT_TOP_KEYS) if (k in served) body[k] = served[k];
  return sha256(canonicalJSON(body));
}
// A sealed Open Work record (problem revision or work event): api/_work.js contentHash = everything but integrity.
// Moderation is folded in by the engine after reading and is dropped here too.
export function sealedHash(rec) {
  const { integrity, moderation, ...rest } = rec; // eslint-disable-line no-unused-vars
  return sha256(canonicalJSON(rest));
}

// ── The curator values (V7: every one required, none defaulted) ─────────────────────────────────────────────────────
export const VALUE_KEYS = {
  sample: "array of OMN-WORK ids, or the string \"open-at-minute\"",
  fields: "non-empty subset of [\"milestones\",\"next_action\",\"live_claims\"]",
  snapshot_minute_utc: "YYYY-MM-DDTHH:MMZ",
  decided_at: "ISO time the values were decided; must be before snapshot_minute_utc (V5)",
  commit_policy: "\"fetch\" or \"as-named\"",
  engine_change_rule: "\"fail\" or \"refreeze\"",
  event_source: "\"footprints-only\" (CL2 as worded) or \"sealed-events-route\" (GET /api/open-work?id=…&format=events; option A, not deployed yet)",
  underivable_counts_as: "\"FAIL\" or \"INCONCLUSIVE\"",
  instrument_sha256: "sha256 of scripts/lsr-001.mjs as frozen at milestone 1 (V1)",
};
const OPTIONS = {
  fields: ["milestones", "next_action", "live_claims"],
  commit_policy: ["fetch", "as-named"],
  engine_change_rule: ["fail", "refreeze"],
  event_source: ["footprints-only", "sealed-events-route"],
  underivable_counts_as: ["FAIL", "INCONCLUSIVE"],
};
const WORK_ID = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/;
const FP_ID = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;

export function validateValues(v, { testOnly }) {
  if (!v || typeof v !== "object" || Array.isArray(v)) refuse("values: not an object");
  const allowed = ["schema", "test_only", "note", ...Object.keys(VALUE_KEYS)];
  for (const k of Object.keys(v)) if (!allowed.includes(k)) refuse(`values: unknown field ${JSON.stringify(k)}`);
  if (v.schema !== VALUES_SCHEMA) refuse(`values: schema must be ${VALUES_SCHEMA}`);
  if (v.test_only !== undefined && v.test_only !== true) refuse("values: test_only may only be true");
  if (!testOnly && v.test_only) refuse("values: a TEST-ONLY values file is refused on the real path (V4)");
  if (testOnly && v.test_only !== true) refuse("values: a demo runs only on values marked test_only (fixtures never mix with real values)");
  for (const k of Object.keys(VALUE_KEYS)) {
    if (!(k in v) || v[k] === null) refuse(`values: ${k} is a curator value with no default and is not set (${VALUE_KEYS[k]}) (V7)`);
  }
  if (!(v.sample === "open-at-minute" || (Array.isArray(v.sample) && v.sample.length && v.sample.every((x) => WORK_ID.test(x)) && new Set(v.sample).size === v.sample.length))) refuse("values: sample must be \"open-at-minute\" or distinct OMN-WORK ids");
  if (!Array.isArray(v.fields) || !v.fields.length || !v.fields.every((f) => OPTIONS.fields.includes(f)) || new Set(v.fields).size !== v.fields.length) refuse(`values: fields must be a non-empty subset of ${OPTIONS.fields.join(", ")}`);
  if (!MINUTE.test(v.snapshot_minute_utc)) refuse("values: snapshot_minute_utc must be YYYY-MM-DDTHH:MMZ");
  if (Number.isNaN(Date.parse(v.decided_at))) refuse("values: decided_at must be an ISO time");
  if (!(Date.parse(v.decided_at) < Date.parse(v.snapshot_minute_utc.replace("Z", ":00Z")))) refuse("values: decided_at must be before the snapshot minute (V5)");
  for (const k of ["commit_policy", "engine_change_rule", "event_source", "underivable_counts_as"]) if (!OPTIONS[k].includes(v[k])) refuse(`values: ${k} must be one of ${OPTIONS[k].join(", ")}`);
  if (!HEX64.test(v.instrument_sha256)) refuse("values: instrument_sha256 must be a sha256");
  return v;
}

// ── Fetching (CL2) ───────────────────────────────────────────────────────────────────────────────────────────────────
// `net(url)` returns {status, text}. The real path uses fetch with x-omnarai-self: 1; a demo uses its fixture map.
async function getJSON(net, url, where) {
  let r;
  try { r = await net(url); } catch (e) { throw new Incomplete(`${where}: fetch failed (${e.message})`); }
  if (!r || r.status !== 200) throw new Incomplete(`${where}: HTTP ${r?.status ?? "none"} from ${url}`);
  return strictParse(r.text, where, Incomplete);
}

const REGISTERED_KEYS = ["id", "revision", "title", "objective", "why_it_matters", "acceptance_criteria", "exclusions", "open_questions", "known_failures", "evidence_refs", "registered_at", "success_contract", "content_sha256"];
export async function fetchProblem(net, id, values) {
  const brief = await getJSON(net, `${ENGINE}/api/open-work?id=${id}&format=brief`, `brief ${id}`);
  // CL2: only `problem` (registered text) and the ids in `sources`. Nothing else is read from the brief.
  if (!brief.problem || brief.problem.id !== id) throw new Incomplete(`brief ${id}: no registered problem text`);
  const registered = {};
  for (const k of REGISTERED_KEYS) if (k in brief.problem) registered[k] = brief.problem[k];
  if (!Array.isArray(brief.sources)) throw new Incomplete(`brief ${id}: no sources list`);
  const listed = brief.sources.map((s) => ({ id: s?.footprint_id, listed_sha256: s?.content_sha256 }));
  for (const s of listed) if (!FP_ID.test(s.id || "") || !HEX64.test(s.listed_sha256 || "")) throw new Incomplete(`brief ${id}: a source entry is not an id with a sha256`);

  const footprints = [];
  for (const s of listed) {
    const r = await getJSON(net, `${ENGINE}/api/footprints?id=${s.id}`, `footprint ${s.id}`);
    const fp = r.footprint;
    if (!fp || fp.id !== s.id) throw new Incomplete(`footprint ${s.id}: response carries no footprint with that id`);
    if (fp.integrity?.algorithm !== "sha256" || fp.integrity?.canonicalization !== "sorted-keys-json/1") throw new Incomplete(`footprint ${s.id}: integrity block names an unknown algorithm or canonicalization`);
    const rehash = footprintHash(fp);
    if (rehash !== fp.integrity.content_sha256 || rehash !== s.listed_sha256) refuse(`footprint ${s.id}: re-hash ${rehash} differs from its integrity block (${fp.integrity.content_sha256}) or the brief's listing (${s.listed_sha256})`);
    footprints.push({ id: s.id, sha256: rehash, body: fp });
  }

  // Commits named in the footprints' own text (content.answer). Recorded; rule 1 derives nothing from them (see README).
  const named = [...new Set(footprints.flatMap((f) => (String(f.body.content?.answer || "").match(/\b[0-9a-f]{40}\b/g) || [])))].sort();
  const commits = [];
  for (const c of named) {
    if (values.commit_policy === "as-named") { commits.push({ sha: c, checked: "as-named" }); continue; }
    let r;
    try { r = await net(`${GITHUB_API}${c}`); } catch (e) { throw new Incomplete(`commit ${c}: check failed (${e.message})`); }
    // A named commit that the public repository does not hold is a FACT about the record (recorded), not a failed fetch.
    commits.push({ sha: c, checked: r.status === 200 ? "found" : r.status === 404 ? "not-in-public-repository" : (() => { throw new Incomplete(`commit ${c}: HTTP ${r.status}`); })() });
  }

  // Events. footprints-only: none exist in the protocol (see header). sealed-events-route: the read-only page GET /api/open-work?id=<id>&format=events
  // (option A, not deployed yet) serving the raw sealed problem revision (with `completion`) and every public work event, each re-hashed.
  let completion = null, events = null, why = null;
  if (values.event_source === "footprints-only") {
    why = "footprint protocol has no binding, credit or curator-act field; the brief's registered problem has no completion";
  } else {
    const raw = await getJSON(net, `${ENGINE}/api/open-work?id=${id}&format=events`, `events ${id}`);
    if (!raw.problem || sealedHash(raw.problem) !== raw.problem.integrity?.content_sha256 || raw.problem.integrity.content_sha256 !== registered.content_sha256) refuse(`events ${id}: the sealed problem record does not re-hash to the registered content_sha256`);
    completion = raw.problem.completion || null;
    events = [];
    for (const ev of raw.events || []) {
      if (!ev?.integrity || sealedHash(ev) !== ev.integrity.content_sha256) refuse(`events ${id}: event ${ev?.id} does not re-hash to its integrity`);
      if (ev.problem_id !== id) refuse(`events ${id}: event ${ev.id} names another problem`);
      events.push(ev);
    }
    const ids = events.map((e) => e.id);
    if (new Set(ids).size !== ids.length) refuse(`events ${id}: duplicate event id`);
  }
  return { id, registered, footprints, commits, completion, events, why };
}

// ── instrument-rule/1: events → the triple (CL3; frozen with the instrument) ──────────────────────────────────────────
// R1 Order: events by (occurred_at, id). R2 Claims: advance_claimed whose source footprint is a fetched source with the
// same sha256 → claimed; advance_tested pass → tested; advance_reviewed accept on a tested claim → reviewed;
// advance_refuted → refuted; superseded → superseded. Live = not refuted, not superseded. R3 Milestone i is met when
// every requirement holds: curator_act (a curator_act event for i); accepted_by_reviewers n (default 2: accepting
// reviews crediting i on one live claim from >= n distinct families, none the author's lineage); answered_by_run
// (a claim, live or refuted, has a receipt from the named verifier whose result is in answers, default pass|fail, plus
// reviews_required accepting reviews crediting i, default 0); tested_result n (default 1: a reviewed live claim with
// >= n accepting reviews crediting i). R4 next_action: retired or every milestone met → "read-closing-record";
// otherwise the FIRST unmet milestone (lowest index), its FIRST unmet requirement in listed order: curator_act →
// "wait-for-curator <n>"; answered_by_run with no answering receipt → "wait-for-run <n>"; a review requirement with a
// live claim that credits no other milestone → "review-for-milestone <n>"; otherwise "attempt <n>". (n is 1-based.)
const famOf = (rv) => (rv.kind === "model" ? `model:${rv.lineage_id}` : `human:${rv.id}`);
export function deriveTriple(p) {
  if (p.events === null || p.completion === null) {
    const u = { value: UNDERIVABLE, reason: p.why || "no completion kinds in the registered record" };
    return { milestones: u, next_action: u, live_claims: u };
  }
  const nM = p.registered.acceptance_criteria.length;
  if (!Array.isArray(p.completion.milestones) || p.completion.milestones.length !== nM) refuse(`${p.id}: completion does not list one entry per acceptance criterion`);
  const reqs = p.completion.milestones.map((m) => m.requires.map((r) => ({
    ...r,
    ...(r.kind === "tested_result" ? { reviews_required: r.reviews_required ?? 1 } : {}),
    ...(r.kind === "accepted_by_reviewers" ? { reviews_required: r.reviews_required ?? 2 } : {}),
    ...(r.kind === "answered_by_run" ? { answers: r.answers ?? ["pass", "fail"], reviews_required: r.reviews_required ?? 0 } : {}),
  })));
  const fps = new Map(p.footprints.map((f) => [f.id, f]));
  const evs = [...p.events].sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.id.localeCompare(b.id));
  const claims = new Map(); const acts = []; let retired = false;
  for (const ev of evs) {
    if (ev.kind === "curator_act") { if (ev.milestone < nM) acts.push(ev.milestone); continue; }
    if (ev.kind === "retired") { retired = true; continue; }
    if (ev.kind === "advance_claimed") {
      const f = fps.get(ev.source?.footprint_id);
      if (f && f.sha256 === ev.source.content_sha256) claims.set(ev.id, { id: ev.id, author: f.body.actor?.lineage_id || "unresolved", state: "claimed", tests: [], reviews: [] });
      continue;
    }
    const c = claims.get(ev.claim_event_id);
    if (!c) continue;
    const isLive = c.state !== "refuted" && c.state !== "superseded";
    if (ev.kind === "advance_tested" && isLive) { c.tests.push({ verifier_id: ev.receipt?.verifier_id, result: ev.receipt?.result }); if (ev.receipt?.result === "pass" && c.state === "claimed") c.state = "tested"; }
    else if (ev.kind === "advance_reviewed" && isLive) {
      const rv = ev.review;
      const independent = rv.reviewer.kind !== "model" || (c.author !== "unresolved" && rv.reviewer.lineage_id !== c.author);
      if (!independent) continue;
      c.reviews.push({ decision: rv.decision, criteria: rv.criteria_met, fam: famOf(rv.reviewer) });
      if (rv.decision === "accept" && c.state === "tested") c.state = "reviewed";
    } else if (ev.kind === "advance_refuted" && isLive) c.state = "refuted";
    else if (ev.kind === "superseded" && isLive) c.state = "superseded";
  }
  const all = [...claims.values()];
  const liveClaims = all.filter((c) => c.state !== "refuted" && c.state !== "superseded");
  const famsFor = (c, i) => new Set(c.reviews.filter((r) => r.decision === "accept" && r.criteria.includes(i)).map((r) => r.fam));
  const holds = (r, i) => {
    if (r.kind === "curator_act") return acts.includes(i);
    if (r.kind === "accepted_by_reviewers") return liveClaims.some((c) => famsFor(c, i).size >= r.reviews_required);
    if (r.kind === "tested_result") return liveClaims.some((c) => c.state === "reviewed" && famsFor(c, i).size >= r.reviews_required);
    if (r.kind === "answered_by_run") return all.some((c) => c.tests.some((t) => t.verifier_id === r.verifier_id && r.answers.includes(t.result)) && famsFor(c, i).size >= r.reviews_required);
    refuse(`${p.id}: unknown requirement kind ${r.kind}`);
  };
  const met = reqs.map((rs, i) => rs.every((r) => holds(r, i)));
  const nMet = met.filter(Boolean).length;
  let next;
  if (retired || nMet === nM) next = "read-closing-record";
  else {
    const i = met.indexOf(false), n = i + 1;
    const r = reqs[i].find((q) => !holds(q, i));
    const creditsOther = (c) => c.reviews.some((rv) => rv.decision === "accept" && rv.criteria.some((k) => k !== i));
    if (r.kind === "curator_act") next = `wait-for-curator ${n}`;
    else if (r.kind === "answered_by_run" && !all.some((c) => c.tests.some((t) => t.verifier_id === r.verifier_id && r.answers.includes(t.result)))) next = `wait-for-run ${n}`;
    else next = liveClaims.some((c) => !creditsOther(c)) ? `review-for-milestone ${n}` : `attempt ${n}`;
  }
  return { milestones: { value: `${nMet}/${nM}` }, next_action: { value: next }, live_claims: { value: liveClaims.length } };
}

// ── The live snapshot (one read, at the registered minute) ───────────────────────────────────────────────────────────
export function liveTriple(row) {
  const na = row.next_action;
  return {
    milestones: { value: row.milestones ? `${row.milestones.met}/${row.milestones.total}` : "none" },
    next_action: { value: na ? (na.milestone != null ? `${na.action} ${na.milestone}` : na.action) : "none", from: row.next_action_from ?? null },
    live_claims: { value: row.live_claims },
  };
}

// ── Compare ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function compareAll({ problems, live, values }) {
  const rows = [];
  for (const p of problems) {
    const d = deriveTriple(p);
    const l = live.get(p.id);
    for (const f of values.fields) {
      const lv = l ? l[f].value : "absent from live snapshot";
      const dv = d[f].value;
      const verdict = dv === UNDERIVABLE ? `UNDERIVABLE→${values.underivable_counts_as}` : dv === lv ? "EQUAL" : "DIFFERS";
      rows.push({ problem: p.id, field: f, derived: dv, live: lv, verdict, ...(d[f].reason ? { reason: d[f].reason } : {}), ...(f === "next_action" && l?.next_action.from ? { live_from: l.next_action.from } : {}) });
    }
  }
  let outcome = "PASS";
  if (rows.some((r) => r.verdict === "DIFFERS" || r.verdict === "UNDERIVABLE→FAIL")) outcome = "FAIL";
  if (rows.some((r) => r.verdict === "UNDERIVABLE→INCONCLUSIVE") && outcome === "PASS") outcome = "INCONCLUSIVE";
  return { rows, outcome };
}

// ── One run ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function runOnce({ net, values, testOnly, instrumentSha }) {
  validateValues(values, { testOnly });
  if (values.instrument_sha256 !== instrumentSha) refuse(`instrument sha256 ${instrumentSha} is not the frozen one in values (${values.instrument_sha256}) (V1)`);
  const base = { schema: RESULT_SCHEMA, instrument: INSTRUMENT, instrument_sha256: instrumentSha, values_sha256: sha256(canonicalJSON(values)), test_only: Boolean(testOnly), snapshot_minute_utc: values.snapshot_minute_utc, event_source: values.event_source };
  try {
    // The snapshot first, so every later read is taken after the registered moment.
    const health = await getJSON(net, `${ENGINE}/api/health`, "health");
    const index = await getJSON(net, `${ENGINE}/api/open-work`, "open-work index");
    if (!Array.isArray(index.problems)) throw new Incomplete("open-work index: no problems list");
    const live = new Map(index.problems.map((r) => [r.id, liveTriple(r)]));
    const sample = values.sample === "open-at-minute" ? index.problems.filter((r) => r.status === "open").map((r) => r.id).sort() : [...values.sample];
    const problems = [];
    for (const id of sample) problems.push(await fetchProblem(net, id, values));
    const { rows, outcome } = compareAll({ problems, live, values });
    return {
      ...base, engine_version: health.version ?? null, sample,
      problems: problems.map((p) => ({ id: p.id, registered_sha256: p.registered.content_sha256 ?? null, sources: p.footprints.map((f) => ({ id: f.id, sha256: f.sha256 })), commits: p.commits, events_read: p.events ? p.events.length : null })),
      rows, outcome,
    };
  } catch (e) {
    if (e instanceof Incomplete) return { ...base, rows: [], outcome: "INCONCLUSIVE", reason: e.message };
    throw e;
  }
}

// ── The real network ─────────────────────────────────────────────────────────────────────────────────────────────────
// Engine reads: fetch with x-omnarai-self: 1. Commit checks: git against the public repository, never the GitHub REST
// API (unauthenticated it allows 60 calls an hour per address, and a run naming 35 commits then ends INCONCLUSIVE for a
// reason that is not the record's: seen 15 Dec 2026). A commit is "found" when `git fetch --depth=1 origin <sha>`
// succeeds and the object is a commit. No key is used.
export const REPO_URL = "https://github.com/justjlee/omnarai-memory-engine";
export function realNet({ gitDir = process.cwd() } = {}) {
  return async (url) => {
    if (url.startsWith(GITHUB_API)) {
      const sha = url.slice(GITHUB_API.length);
      if (!/^[0-9a-f]{40}$/.test(sha)) return { status: 400, text: "{}" };
      const git = (...a) => execFileSync("git", ["-C", gitDir, ...a], { stdio: ["ignore", "pipe", "pipe"] }).toString().trim();
      try { if (git("cat-file", "-t", sha) === "commit") return { status: 200, text: JSON.stringify({ sha }) }; } catch { /* not local yet */ }
      try { git("fetch", "-q", "--depth=1", REPO_URL, sha); } catch { return { status: 404, text: "{}" }; }
      try { return git("cat-file", "-t", sha) === "commit" ? { status: 200, text: JSON.stringify({ sha }) } : { status: 404, text: "{}" }; } catch { return { status: 404, text: "{}" }; }
    }
    const r = await fetch(url, { headers: { "x-omnarai-self": "1", accept: "application/json" } });
    return { status: r.status, text: await r.text() };
  };
}

// ── CLI ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const SELF = fileURLToPath(import.meta.url);
export const instrumentSha256 = () => sha256(readFileSync(SELF));
export const writeResult = (file, result) => writeFileSync(file, canonicalJSON(result) + "\n");
export function fixtureNet(fx) {
  return async (url) => { const r = fx.network[url]; if (!r) return { status: 404, text: "{\"error\":\"not in fixture\"}" }; return { status: r.status, text: typeof r.body === "string" ? r.body : JSON.stringify(r.body) }; };
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  const opt = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : null; };
  const out = opt("--out");
  if (!out) refuse("--out <file> is required");
  if (cmd === "demo") {
    const file = rest[0];
    if (!file || !/TEST-ONLY/.test(file)) refuse("demo: the case file's name must carry TEST-ONLY");
    const fx = strictParse(readFileSync(file, "utf8"), file);
    if (fx.test_only !== true) refuse("demo: case file not marked test_only");
    const values = { ...fx.values, instrument_sha256: instrumentSha256() };
    const res = await runOnce({ net: fixtureNet(fx), values, testOnly: true, instrumentSha: instrumentSha256() });
    writeResult(out, { ...res, case: fx.case, expected: fx.expected, as_expected: res.outcome === fx.expected });
    console.log(`${fx.case}: ${res.outcome} (expected ${fx.expected})`);
    return;
  }
  if (cmd === "live-test") {
    // The real network, TEST-ONLY values, a TEST-ONLY result. Never the registered run: no registered minute, no frozen
    // instrument hash (the running script's own is used), and `run` still refuses every TEST-ONLY input (V4).
    const vf = opt("--values");
    if (!vf || !/TEST-ONLY/.test(vf)) refuse("live-test: --values must name a TEST-ONLY values file");
    const values = { ...strictParse(readFileSync(vf, "utf8"), vf), instrument_sha256: instrumentSha256() };
    const net = realNet();
    const res = await runOnce({ net, values, testOnly: true, instrumentSha: instrumentSha256() });
    writeResult(out, { ...res, note: "TEST-ONLY live probe on the public record. Not the registered run and not a result." });
    console.log(res.outcome);
    return;
  }
  if (cmd === "run") {
    const vf = opt("--values");
    if (!vf) refuse("run: --values <file> is required");
    if (/TEST-ONLY/.test(vf)) refuse("run: a TEST-ONLY values file is refused on the real path (V4)");
    const values = strictParse(readFileSync(vf, "utf8"), vf);
    validateValues(values, { testOnly: false });
    const now = new Date().toISOString().slice(0, 16) + "Z";
    if (now !== values.snapshot_minute_utc) refuse(`run: the snapshot is taken only in the registered minute ${values.snapshot_minute_utc} (now ${now}) (V5)`);
    const net = realNet();
    const res = await runOnce({ net, values, testOnly: false, instrumentSha: instrumentSha256() });
    writeResult(out, res);
    console.log(res.outcome);
    return;
  }
  refuse("usage: demo <case.TEST-ONLY.json> --out <file> | run --values <values.json> --out <file>");
}

if (process.argv[1] === SELF) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(e instanceof Refusal ? 2 : 1); });
}
