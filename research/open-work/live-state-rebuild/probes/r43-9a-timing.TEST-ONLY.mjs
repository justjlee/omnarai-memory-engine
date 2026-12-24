// TEST-ONLY timing harness, Round 43 item 9A (Claude chat, Claude Opus 5.5, Anthropic). Not a result; changes no
// instrument file. It imports scripts/lsr-001.mjs UNCHANGED from the checkout given, calls its own runOnce with its own
// realNet, and only wraps the network function to log each read: phase, url, start, end, ms, HTTP status, and the edge
// cache headers (x-vercel-cache, age). Values are TEST-ONLY and builder-chosen to time the path, never the curator's.
//
// usage (cwd = the instrument checkout at 47591e79ef02c58f715e9be3af8e6690d01b9f93):
//   node <this> --checkout . --out <dir>/run-<n> --commits no|record [--gitdir <dir>] [--lead-min <m>]
// minute_mode "seal-then-wait"; sample "open-at-minute" (index-status); the minute = start + lead, rounded up to a
// minute; enforceMinute true (the real path's minute check, which live-test leaves off).
import { pathToFileURL } from "node:url";
import { writeFileSync, mkdirSync } from "node:fs";

const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const checkout = arg("--checkout", ".");
const out = arg("--out");
const commits = arg("--commits", "no");
const gitDir = arg("--gitdir", checkout);
const leadMin = Number(arg("--lead-min", "4"));
if (!out || !["no", "record", "require"].includes(commits)) { console.error("usage: --out <path> --commits no|record [--gitdir d] [--lead-min m]"); process.exit(2); }

const I = await import(pathToFileURL(`${checkout}/scripts/lsr-001.mjs`).href);

// Wrap the global fetch (realNet calls it at each read) to keep the response headers the instrument discards.
const headerLog = new Map();
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => { const r = await realFetch(url, init); headerLog.set(url, { cache: r.headers.get("x-vercel-cache"), age: r.headers.get("age") }); return r; };

const reads = [];
let phase = "pre-seal";
const net0 = I.realNet({ gitDir });
const net = async (url) => {
  const rec = { phase, url, start: new Date().toISOString() };
  const t0 = performance.now();
  try {
    const r = await net0(url);
    Object.assign(rec, { ms: +(performance.now() - t0).toFixed(1), status: r.status, ...(headerLog.get(url) || {}) });
    headerLog.delete(url);
    return r;
  } catch (e) { Object.assign(rec, { ms: +(performance.now() - t0).toFixed(1), error: e.message }); throw e; }
  finally { rec.end = new Date().toISOString(); reads.push(rec); }
};

const now = new Date();
const minuteDate = new Date(Math.ceil((now.getTime() + leadMin * 60000) / 60000) * 60000);
const minute = minuteDate.toISOString().slice(0, 16) + "Z";
const sha = I.instrumentSha256();
const values = {
  schema: I.VALUES_SCHEMA, test_only: true,
  note: "TEST-ONLY values chosen by Claude chat (round 43 item 9A) only to TIME the real path; not the curator's values.",
  sample: "open-at-minute", fields: ["milestones", "next_action", "live_claims"],
  snapshot_minute_utc: minute, decided_at: new Date(now.getTime() - 60000).toISOString().slice(0, 19) + "Z",
  engine_change_rule: "fail", frozen_engine_version: "2026.12.16+71277d3", rerun_bound: { attempts: 1, days: 2 },
  fetch_event_commits: commits, instrument_sha256: sha, open_set_source: "index-status", open_set_change: "record",
  minute_mode: "seal-then-wait", schema_validation: "repeated", next_action_from_outside: "compare",
};
mkdirSync(out.replace(/\/[^/]+$/, ""), { recursive: true });
writeFileSync(`${out}.values.TEST-ONLY.json`, JSON.stringify(values, null, 1) + "\n");
// Mark the snapshot phase: the instrument calls sleep() only in seal-then-wait, right after the seal. Wrap it to flip the
// phase label once the wait is over (any read after that is a snapshot read).
const sleep = async (ms) => { phase = "waiting"; await new Promise((r) => setTimeout(r, ms)); phase = "snapshot"; };
const wallStart = performance.now();
const res = await I.runOnce({ net, values, testOnly: true, instrumentSha: sha, derivedPath: `${out}.derived.json`, sleep, enforceMinute: true });
const wall = (performance.now() - wallStart) / 1000;
// A seal that lands after the minute starts means no wait: label the post-seal reads by time instead.
for (const r of reads) if (r.phase !== "snapshot" && r.start >= res.snapshot_read_at) r.phase = "snapshot";
writeFileSync(`${out}.result.TEST-ONLY.json`, I.canonicalJSON(res) + "\n");
writeFileSync(`${out}.reads.TEST-ONLY.json`, JSON.stringify(reads, null, 1) + "\n");

const s = (a, b) => ((Date.parse(b) - Date.parse(a)) / 1000).toFixed(3);
const pre = reads.filter((r) => r.phase === "pre-seal"), snap = reads.filter((r) => r.phase === "snapshot");
const cm = pre.filter((r) => r.url.startsWith("git-commit:"));
const sum = (a) => (a.reduce((x, r) => x + r.ms, 0) / 1000).toFixed(3);
const hit = (a) => a.filter((r) => r.cache === "HIT").length;
const summary = JSON.stringify({
  outcome: res.outcome, failures: res.failures.map((f) => f.reason), engine: res.engine_version, sample: res.sample,
  fetch_event_commits: commits, git_dir: gitDir, minute, started_at: res.started_at, sealed_at: res.sealed_at,
  snapshot_read_at: res.snapshot_read_at, snapshot_done_at: res.snapshot_done_at,
  pre_seal_s: s(res.started_at, res.sealed_at), wait_s: s(res.sealed_at, res.snapshot_read_at), snapshot_s: s(res.snapshot_read_at, res.snapshot_done_at),
  margin_before_minute_s: s(res.sealed_at, minute.replace("Z", ":00Z")), snapshot_end_into_minute_s: s(minute.replace("Z", ":00Z"), res.snapshot_done_at),
  wall_s: wall.toFixed(1),
  pre_seal_reads: pre.length, pre_seal_engine_reads: pre.length - cm.length, pre_seal_hit: hit(pre),
  commit_checks: cm.length, commit_checks_s: sum(cm), commit_found: cm.filter((r) => r.status === 200).length,
  snapshot_reads: snap.map((r) => ({ url: r.url.replace("https://engine.omnarai.org", ""), start: r.start, end: r.end, ms: r.ms, status: r.status, cache: r.cache, age: r.age })),
  snapshot_hit: hit(snap), rows: `${res.rows.filter((r) => r.verdict === "EQUAL").length}/${res.rows.length} EQUAL`,
  cl9: `${res.snapshot_check.filter((c) => c.same_state).length}/${res.snapshot_check.length}`,
  cl10: `${res.events_reread_check.filter((c) => c.same_events).length}/${res.events_reread_check.length}`,
  derived_sha256: res.derived_sha256,
}, null, 1);
writeFileSync(`${out}.summary.TEST-ONLY.json`, summary + "\n");
console.log(summary);
