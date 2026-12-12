#!/usr/bin/env node
// Problem 6, milestone 3: run-day fault cases against the runner. $0: fake network, TEST-ONLY set, a stub reservation,
// start markers in a temporary folder; no key, no provider, no ledger, nothing written inside the repository.
// Claude chat (Anthropic, Claude Opus 5.5). Round 21 item 9A wrote P6-RD-1..4 against #242 (85ac174); round 22 item 9A
// points RD-2 and RD-3 at the guards #247 (ed05719) added to run mode (checkRunDay, the start marker), makes RD-1 and
// RD-4 say what the journal holds, and adds RD-5 and RD-6 (what the start marker does when a start is refused).
// Each line ends "as found" (the fault is there), "fixed" (the guard holds) or "OPEN" (a new gap, named in RUN-DAY.md).
// On a runner without #247's guards (no checkRunDay export) RD-2, RD-3, RD-5 and RD-6 print "as found (no guard)".
//
//   node research/open-work/correction-relay/live/run-day-faults.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const L = await import(path.join(ROOT, "scripts/correction-relay-live.mjs"));
const G = await import(path.join(ROOT, "scripts/crux-gate-live.mjs"));
const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), `p6rd-${n}-`));
const files = (d) => (fs.existsSync(d) ? fs.readdirSync(d).sort() : null);
const lines = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : null);
const guarded = typeof L.checkRunDay === "function";

// One live-path start on the fake network, as run mode calls runLive (startMarker and reserve passed), with the
// approval dated now. `env` and `reserve` can be replaced to make a start fail at a chosen point.
async function start({ outDir, startMarker = null, reserve = () => {}, env = { OMNARAI_LAB_LIVE: "1" } }) {
  const loaded = L.loadSheet(ROOT), sheet = loaded.sheet;
  const reg = await L.loadRegistration(sheet, ROOT), set = await L.syntheticSet(ROOT);
  const post = await L.fakeNetwork({ T: reg.T, cases: set.cases });
  const approval = G.approvalFrom({ sheet, sheet_sha256: loaded.sheet_sha256, words: "TEST-ONLY fault case", at: new Date().toISOString() });
  const argv = ["--live", "--yes", "--experiment", sheet.study_id, "--max-usd", String(sheet.usd_cap), "--max-calls", String(sheet.max_calls)];
  const keys = { OPENAI_API_KEY: "TEST-ONLY-openai", GEMINI_API_KEY: "TEST-ONLY-gemini", DEEPSEEK_API_KEY: "TEST-ONLY-deepseek" };
  return L.runLive({ sheet, sheet_sha256: loaded.sheet_sha256, reg, cases: set.cases, approval, preregistration: { status: "registered", registered_commit_sha: "0000000", study_id: sheet.study_id },
    argv, env, keys, post, outDir, reserve, ...(guarded ? { startMarker } : {}) });
}

// P6-RD-1: the process dies on its 11th call (SIGKILL from inside, as a crash or a closed terminal would).
if (process.argv[2] === "--child-rd1") {
  let n = 0;
  await L.dryRun({ outDir: process.argv[3], wrapCaller: (c) => ({ ...c, panel: c.panel, worstCaseUsd: c.worstCaseUsd, call: async (a) => { if (++n > 10) process.kill(process.pid, "SIGKILL"); return c.call(a); } }) });
  process.exit(0);
}
{
  const out = path.join(tmp("rd1"), "run");
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), "--child-rd1", out], { encoding: "utf8" });
  const recs = lines(path.join(out, "journal", "records.jsonl")), log = lines(path.join(out, "journal", "runlog.jsonl"));
  console.log(`P6-RD-1 process dies on call 11 of 48: signal ${r.signal}; files in --out: ${JSON.stringify(files(out))}`);
  if (recs === null) console.log("  as found: 10 calls sent and charged, no record, no RUNLOG line and no summary on disk");
  else {
    const calls = log.filter((l) => l.kind === "call");
    console.log(`  fixed: journal/records.jsonl ${recs.length} relay record(s) (${recs.map((x) => `${x.relay_id} ${x.end}`).join(", ")}); journal/runlog.jsonl ${log.length} line(s), ${calls.length} of them calls; no summary.json`);
  }
}

// P6-RD-2: an approval written on 16 Dec, used on 20 Dec (inside the 23 Dec window, on a day with no yes).
{
  const approval = { approval_words: "Yes, run it today", approved_at: "2026-12-16T09:00:00Z" };
  const p = G.checkRunAuthority({ approval, preregistration: { registered_commit_sha: "abc1234" }, registeredAt: "2026-12-15T20:00:00Z", nowIso: "2026-12-20T09:00:00Z" });
  if (guarded) p.push(...L.checkRunDay({ approval, nowIso: "2026-12-20T09:00:00Z" }));
  console.log(`P6-RD-2 approval of 16 Dec used on 20 Dec: run-mode problems ${JSON.stringify(p)}`);
  console.log(`  ${p.length === 0 ? `as found${guarded ? "" : " (no guard)"}: accepted; nothing in run mode ties the approval to the UTC day of the run` : "fixed: refused before any reservation or call"}`);
  if (guarded) {   // the Eastern-evening trap: written 18:30 Eastern on 15 Dec (23:30 UTC), used at 19:30 Eastern (00:30 UTC 16 Dec)
    const q = L.checkRunDay({ approval: { approved_at: "2026-12-15T23:30:00Z" }, nowIso: "2026-12-16T00:30:00Z" });
    console.log(`  and an approval written 18:30 Eastern 15 Dec, used 19:30 Eastern the same evening: ${q.length ? "refused (UTC day differs)" : "accepted"}`);
  }
}

// P6-RD-3: `run` started twice (a second folder after a failure), with the start marker as run mode passes it.
{
  const reserved = [], marker = path.join(tmp("rd3m"), "STARTED-correction-relay-001.json");
  let calls = 0, second = null;
  for (const n of [1, 2]) {
    try { const r = await start({ outDir: path.join(tmp(`rd3-${n}`), "run"), startMarker: marker, reserve: (usd) => reserved.push(usd) }); calls += r.calls; }
    catch (e) { second = e.message; }
  }
  const total = reserved.reduce((a, b) => a + b, 0);
  console.log(`P6-RD-3 run started twice: reservations ${JSON.stringify(reserved)} = $${total}; calls ${calls}; second start: ${second ? `"${second.slice(0, 90)}…"` : "not refused"}`);
  console.log(`  ${reserved.length === 2 ? `as found${guarded ? "" : " (no guard)"}: the second start is not refused; worst case 2 x $11.76 = $23.52 > C_USD $15` : "fixed: the second start is refused before any reservation; one $15 reservation"}`);
}

// P6-RD-4: a key string appears in the 48th reply (echoed): the end-of-run files are refused after every call was made.
{
  const out = path.join(tmp("rd4"), "run");
  let err = null;
  try { await L.dryRun({ outDir: out, behave: (ctx) => (ctx.n === 48 ? { kind: "reply", text: "C01: Gate 1\nTEST-ONLY-OPENAI_API_KEY" } : null) }); } catch (e) { err = e.message; }
  const recs = lines(path.join(out, "journal", "records.jsonl")), log = lines(path.join(out, "journal", "runlog.jsonl"));
  console.log(`P6-RD-4 a key string in the last reply: error "${err}"; files in --out: ${JSON.stringify(files(out))}`);
  if (recs === null) console.log("  as found: 48 calls charged, nothing written (records, RUNLOG and summary all lost)");
  else {
    const leaked = [...fs.readFileSync(path.join(out, "journal", "records.jsonl"), "utf8"), ...fs.readFileSync(path.join(out, "journal", "runlog.jsonl"), "utf8")].join("").includes("TEST-ONLY-OPENAI_API_KEY");
    console.log(`  fixed (in part): journal kept, ${recs.length} relay record(s) and ${log.length} RUNLOG line(s), ${[...recs, ...log].filter((x) => x.kind === "withheld").length} withheld; key in journal: ${leaked}; records.json, runlog.jsonl and summary.json not written`);
  }
}

// P6-RD-5 (new, round 22): the start marker is written, then the ledger refuses the reservation (nothing spent). Is a
// second start the same day, after the cause is fixed (room restored), allowed?
{
  const marker = path.join(tmp("rd5m"), "STARTED-correction-relay-001.json"), reserved = [];
  let first = null, second = null;
  try { await start({ outDir: path.join(tmp("rd5-1"), "run"), startMarker: marker, reserve: () => { throw new Error("the budget ledger refused the reservation: nothing spent"); } }); } catch (e) { first = e.message; }
  const markerAfter = fs.existsSync(marker);
  try { await start({ outDir: path.join(tmp("rd5-2"), "run"), startMarker: marker, reserve: (u) => reserved.push(u) }); } catch (e) { second = e.message; }
  console.log(`P6-RD-5 ledger refuses, then a retry: first "${first}"; marker left: ${markerAfter}; retry ${second ? `refused "${second.slice(0, 70)}…"` : "ran"}; reservations ${JSON.stringify(reserved)}`);
  console.log(`  ${!guarded ? "as found (no guard): no marker; a retry runs" : markerAfter && second ? "OPEN: a start refused at the ledger (nothing spent) leaves a marker that refuses every later start; only an act can clear it" : "fixed: a start refused at the ledger can be retried"}`);
}

// P6-RD-6 (new, round 22): the live caller refuses before the marker (OMNARAI_LAB_LIVE unset). Is the marker written?
{
  const marker = path.join(tmp("rd6m"), "STARTED-correction-relay-001.json"), reserved = [];
  let first = null;
  try { await start({ outDir: path.join(tmp("rd6"), "run"), startMarker: marker, env: {}, reserve: (u) => reserved.push(u) }); } catch (e) { first = e.message; }
  console.log(`P6-RD-6 SPEND_REFUSED (OMNARAI_LAB_LIVE unset): error "${String(first).slice(0, 80)}…"; marker written: ${fs.existsSync(marker)}; reservations ${JSON.stringify(reserved)}`);
  console.log(`  ${!guarded ? "as found (no guard)" : !fs.existsSync(marker) && first ? "fixed: refused before the marker; the corrected command may run again" : "OPEN: the marker is written before the caller's own refusal"}`);
}
