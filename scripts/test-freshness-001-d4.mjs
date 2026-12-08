// Hermetic tests for Freshness 001 Deviation D4 (scripts/lib/freshness-001-d4.mjs and its wiring). No network, no spend.
//   node --test scripts/test-freshness-001-d4.mjs
// Each test names the reviewer finding it pins. The two-process test runs the unchanged CLI twice at once with a
// preload (written to a temp directory, outside every pinned file) that fixes the clock on the study day, forbids
// network access and stands in for the ledger subprocess; nothing is reserved anywhere and no provider is called.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as core from "./lib/freshness-001-core.mjs";
import { createRunner, loadQuestions, readJsonl, judgesFile } from "./lib/freshness-001-run.mjs";
import { checkCodeFiles, parseManifest, recordGate, checkGate, describeExposure, D3_CODE_FILES } from "./lib/freshness-001-d3.mjs";
import { D4_CODE_FILES, D4_MANIFEST, acquireLockD4, checkPendingReservation, reserveWithPending, reconcilePending, parseLedgerPath, newLedgerAmount, usedLedgerAmounts, runDaysD4, d4RunDaysLine, openJournal, readJournal, restoreCustody, createJournal, JournalError, checkGateD4, describeExposureD4, PROBE_MONEY_FIELDS } from "./lib/freshness-001-d4.mjs";
import { embedPairs } from "./lib/freshness-001-similarity.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const Q = loadQuestions(ROOT);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "fresh-d4-"));
const STUDY_NOW = () => new Date("2026-12-13T12:00:00Z");
const KEYS = { ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "o", GEMINI_API_KEY: "g", XAI_API_KEY: "x", DEEPSEEK_API_KEY: "d" };
function treeCopy() {
  const t = tmp();
  for (const d of ["scripts", "docs/freshness-001", "docs/utility-v2"]) fs.cpSync(path.join(ROOT, d), path.join(t, d), { recursive: true });
  for (const f of D4_CODE_FILES.filter((x) => x.startsWith("api/"))) { fs.mkdirSync(path.join(t, "api"), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), path.join(t, f)); }
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(t, "node_modules"));
  return t;
}
const SRC = fs.readFileSync(path.join(ROOT, "scripts/freshness-001.mjs"), "utf8");
const before = (a, b) => { const ia = SRC.indexOf(a), ib = SRC.indexOf(b); assert.ok(ia > 0 && ib > 0 && ia < ib, `${a} comes before ${b}`); };

// The preload: study-day clock, no network, and a stand-in for scripts/budget-preflight.mjs that logs each reservation
// request and, before answering, waits until every OTHER process started under this preload has exited (8 s at most).
// Under D3 both processes reached the ledger and each waited for the other, so both reserved; under D4 the second is
// refused at the study lock, exits, and only then does the first one's reservation return.
// D4 revision: `result` is what the stand-in ledger subprocess returns (default exit 0); `wait: false` answers at once.
// The Blob SDK does not go through global fetch, so the preload also swaps api/_blob.js for a stand-in whose list()
// returns `ledger` (pathnames) or, when `ledger` is null, throws as an unreachable ledger would. Nothing leaves the machine.
function writePreload(dir, { result = { status: 0 }, wait = true, ledger = null } = {}) {
  const f = path.join(dir, "preload.mjs");
  const fakeBlob = path.join(dir, "fake-blob.mjs");
  fs.writeFileSync(fakeBlob, `const names = ${JSON.stringify(ledger)};
export async function list({ prefix }) { if (!names) throw new Error("network forbidden in this test"); return { blobs: names.filter((n) => n.startsWith(prefix)).map((pathname) => ({ pathname })), hasMore: false }; }
export async function put() { throw new Error("the ledger stand-in refuses writes"); }
`);
  const hook = `export async function resolve(s, c, n) { if (s.endsWith("/api/_blob.js")) return { url: ${JSON.stringify(pathToFileURL(fakeBlob).href)}, shortCircuit: true }; return n(s, c); }`;
  fs.writeFileSync(f, `
import { register } from "node:module";
register(${JSON.stringify("data:text/javascript," + encodeURIComponent(hook))});
import fs from "node:fs"; import cp from "node:child_process"; import { syncBuiltinESMExports } from "node:module";
const LOG = ${JSON.stringify(path.join(dir, "events.log"))};
const RealDate = Date; const FIX = RealDate.parse("2026-12-13T12:00:00Z");
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [FIX])); } static now() { return FIX; } };
globalThis.fetch = async () => { throw new Error("network forbidden in this test"); };
const ev = (s) => fs.appendFileSync(LOG, s + "\\n");
ev("start " + process.pid);
process.on("exit", () => ev("exit " + process.pid));
const real = cp.spawnSync;
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
cp.spawnSync = (cmd, args, opts) => {
  if (Array.isArray(args) && String(args[0]).endsWith("scripts/budget-preflight.mjs")) {
    ev("reserve " + process.pid + " " + args.slice(1).join(" "));
    const t0 = RealDate.now();
    while (${wait ? "true" : "false"} && RealDate.now() - t0 < 8000) {
      const lines = fs.readFileSync(LOG, "utf8").trim().split("\\n");
      const started = lines.filter((l) => l.startsWith("start ")).map((l) => l.split(" ")[1]).filter((p) => p !== String(process.pid));
      const exited = new Set(lines.filter((l) => l.startsWith("exit ")).map((l) => l.split(" ")[1]));
      if (started.length && started.every((p) => exited.has(p))) break;
      sleep(50);
    }
    return ${JSON.stringify(result)};
  }
  return real(cmd, args, opts);
};
syncBuiltinESMExports();
`);
  return f;
}
function fakeKeys(dir) { const f = path.join(dir, "keys.env"); fs.writeFileSync(f, "BLOB_READ_WRITE_TOKEN=fake\nPRIVATE_BLOB_READ_WRITE_TOKEN=fake\n"); return f; }
const runCli = (t, preload, args) => new Promise((resolve) => {
  const p = spawn(process.execPath, ["--import", pathToFileURL(preload).href, path.join(t, "scripts/freshness-001.mjs"), ...args], { cwd: t, env: { ...process.env, I_ACCEPT_SPEND: "" } });
  let stderr = "", stdout = "";
  p.stderr.on("data", (d) => (stderr += d)); p.stdout.on("data", (d) => (stdout += d));
  p.on("close", (code) => resolve({ code, stderr, stdout }));
});

test("[D4-1] the checkout matches D4-HASHES.txt, which lists every D3 file plus the D4 module and its tests", () => {
  const r = checkCodeFiles(ROOT, D4_CODE_FILES, D4_MANIFEST);
  assert.deepEqual(r.bad, []);
  const listed = parseManifest(fs.readFileSync(path.join(ROOT, D4_MANIFEST), "utf8"));
  for (const f of D4_CODE_FILES) assert.ok(listed[f], `${f} is pinned`);
  assert.match(SRC, /checkCodeFiles\(ROOT, D4_CODE_FILES, D4_MANIFEST\)/, "the CLI checks the D4 manifest");
});

test("[D4-2] Omnai: a contender in the lock's initialising window cannot replace a live lock; exactly one holder", () => {
  // Omnai's interleaving: the contender runs while the first owner is writing its record. Under D3 both received a
  // release function and the file held the contender's pid. Here the record is written to a private file first and
  // published with link(), which never replaces, so whoever publishes second is refused.
  const dir = tmp(); const lock = path.join(dir, ".lock");
  const orig = fs.writeSync; let contender = null, contenderErr = null, once = false;
  fs.writeSync = (fd, ...args) => {
    if (!once && typeof args[0] === "string" && args[0].includes('"pid":111')) {
      once = true;
      try { contender = acquireLockD4(lock, { pid: 222 }); } catch (e) { contenderErr = e; }
    }
    return orig(fd, ...args);
  };
  let first = null, firstErr = null;
  try { first = acquireLockD4(lock, { pid: 111 }); } catch (e) { firstErr = e; } finally { fs.writeSync = orig; }
  assert.equal([first, contender].filter(Boolean).length, 1, "exactly one process holds the lock");
  assert.equal(contenderErr, null, "the contender published first, so it holds the lock");
  assert.match(String(firstErr?.message), /is held by process 222/);
  assert.equal(JSON.parse(fs.readFileSync(lock, "utf8")).pid, 222);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp")), [], "no temporary owner files left behind");
  contender();
  assert.ok(!fs.existsSync(lock));
});

test("[D4-3] Omnai: an existing lock is never removed by the harness (live, dead or unreadable); release removes only its own", () => {
  const dir = tmp(); const lock = path.join(dir, ".lock");
  const a = acquireLockD4(lock, { pid: 111, what: "run A" });
  assert.throws(() => acquireLockD4(lock, { pid: 222 }), /held by process 111 \(run A, since/);
  // A holder whose process is gone (pid 1 is never ours; the harness no longer asks): still refused, file kept.
  fs.writeFileSync(lock, JSON.stringify({ pid: 999999, token: "t", at: "2026-12-13T10:00:00Z", what: "a crashed run" }));
  assert.throws(() => acquireLockD4(lock, { pid: 333 }), /held by process 999999 \(a crashed run.*delete this file by hand/s);
  assert.ok(fs.existsSync(lock));
  // An unreadable owner record (D3 treated it as stale and deleted it): refused, file kept.
  assert.throws(() => acquireLockD4(lock, { pid: 333 }), /`ps -p 999999 -o pid=,args=`/, "the check names the holder's pid");
  fs.writeFileSync(lock, "");
  // D4 revision (Manus): an unreadable record has no pid to check, so the message says so and does not send the
  // operator to `ps -p <pid>`; it stops for the curator instead.
  assert.throws(() => acquireLockD4(lock, { pid: 333 }), /owner whose record cannot be read, so no process id can be given.*restarted, crashed or lost power.*item 7 applies.*\[n\]ode \.\*scripts\/freshness-001.*if it prints nothing, delete this file by hand.*if the check fails, leave the lock/s);
  fs.writeFileSync(lock, JSON.stringify({ token: "t", at: "x" }));
  assert.throws(() => acquireLockD4(lock, { pid: 333 }), /no process id can be given/, "a record without a pid counts as unreadable");
  fs.writeFileSync(lock, "");
  assert.equal(fs.readFileSync(lock, "utf8"), "");
  a(); // A's release must not remove a lock that is not A's
  assert.ok(fs.existsSync(lock));
});

test("[D4-4] Cleo / Omnai: two paid processes started at once on two run directories make ONE reservation", async () => {
  const t = treeCopy(); const scratch = tmp();
  const preload = writePreload(scratch); const keys = fakeKeys(scratch);
  const [a, b] = await Promise.all(["runA", "runB"].map((d) => runCli(t, preload, ["--stage", "elicit", "--yes", "--env-file", keys, "--run-dir", path.join(scratch, d)])));
  const log = fs.readFileSync(path.join(scratch, "events.log"), "utf8");
  const reservations = log.split("\n").filter((l) => l.startsWith("reserve "));
  assert.equal(reservations.length, 1, `exactly one reservation request\n${log}\nA: ${a.stderr}\nB: ${b.stderr}`);
  assert.match(reservations[0], /--reserve 30\.000\d{3} --label freshness-001 study \(ceiling \$30\)/, "revision 2: $30 plus this attempt's own micro-dollars");
  const refused = [a, b].filter((r) => /STUDY\.lock is held by process \d+/.test(r.stderr));
  assert.equal(refused.length, 1, `one process is refused at the study lock\nA: ${a.stderr}\nB: ${b.stderr}`);
  const other = [a, b].find((r) => !refused.includes(r));
  assert.match(other.stderr, /preflight\.json is missing/, "the other reserved, then stopped at the first gate: no provider call");
  const marker = JSON.parse(fs.readFileSync(path.join(t, "analysis/freshness-001/STUDY-RESERVATION.json"), "utf8"));
  assert.equal(marker.second_runs, undefined, "no second reservation recorded");
  assert.ok(!fs.existsSync(path.join(t, "analysis/freshness-001/STUDY-RESERVATION.pending.json")), "the outcome was recorded");
  assert.ok(!fs.existsSync(path.join(t, "analysis/freshness-001/STUDY.lock")), "the study lock was released on exit");
  // Order in the source: the study lock is taken before the marker is read, and both before the reservation.
  before("acquireLockD4(STUDY_LOCK", "checkPendingReservation(PENDING)");
  before("checkPendingReservation(PENDING)", "checkStudyMarker(STUDY_MARKER");
  before("checkStudyMarker(STUDY_MARKER", "reserveLedgerOnce(KEYS);");
  // A later start on the other directory is still refused by D3's marker.
  const later = await runCli(t, preload, ["--stage", "elicit", "--yes", "--env-file", keys, "--run-dir", path.join(scratch, "runC")]);
  assert.equal(later.code, 1); assert.match(later.stderr, /second run directory would start a second ceiling/);
  fs.rmSync(t, { recursive: true, force: true }); fs.rmSync(scratch, { recursive: true, force: true });
});

test("[D4-5] Omnai: a reservation whose outcome was never recorded stops every later paid start", async () => {
  const dir = tmp(); const pending = path.join(dir, "STUDY-RESERVATION.pending.json");
  assert.equal(checkPendingReservation(pending), null);
  // Success: the record exists while the ledger is asked, and is gone once the outcome is recorded.
  const out = reserveWithPending(pending, { reserved_usd: 30, at: "x", run_dir: "r" }, () => { assert.ok(fs.existsSync(pending)); return { status: 0 }; }, () => "rec");
  assert.deepEqual(out, { ok: true, rec: "rec" }); assert.ok(!fs.existsSync(pending));
  // D4 revision (Omnai; Manus): a non-zero exit is NOT read as "nothing spent". The record stays, gains what was seen,
  // and nothing is recorded as reserved.
  let recorded = false;
  const no = reserveWithPending(pending, { reserved_usd: 30, at: "2026-12-13T12:00:00Z", run_dir: "/r/runA" }, () => ({ status: 1 }), () => { recorded = true; });
  assert.equal(no.ok, false); assert.equal(recorded, false);
  assert.match(no.message, /answer is not known \(status 1\).*kept.*--reconcile/s);
  assert.deepEqual(JSON.parse(fs.readFileSync(pending, "utf8")).ledger_exit.status, 1);
  assert.match(checkPendingReservation(pending), /started at 2026-12-13T12:00:00Z for run directory \/r\/runA \(\$30\).*never recorded.*exit was status 1.*Do not retry.*--reconcile/s);
  assert.throws(() => reserveWithPending(pending, {}, () => ({ status: 0 }), () => "second"), /EEXIST/, "a second attempt cannot overwrite it");
  fs.unlinkSync(pending);
  // The process dies between asking and recording: the record stays and the next start is refused.
  assert.throws(() => reserveWithPending(pending, { reserved_usd: 30, at: "2026-12-13T12:00:00Z", run_dir: "/r/runA" }, () => { throw new Error("killed"); }, () => "rec"));
  assert.match(checkPendingReservation(pending), /started at 2026-12-13T12:00:00Z for run directory \/r\/runA \(\$30\).*never recorded.*Do not retry/s);
  // The CLI refuses at the pending check, before the marker or the ledger.
  const t = treeCopy(); const scratch = tmp();
  fs.mkdirSync(path.join(t, "analysis/freshness-001"), { recursive: true });
  fs.copyFileSync(pending, path.join(t, "analysis/freshness-001/STUDY-RESERVATION.pending.json"));
  const r = await runCli(t, writePreload(scratch), ["--stage", "elicit", "--yes", "--env-file", fakeKeys(scratch), "--run-dir", path.join(scratch, "runA")]);
  assert.equal(r.code, 1, r.stderr); assert.match(r.stderr, /outcome was never recorded/);
  assert.ok(!fs.readFileSync(path.join(scratch, "events.log"), "utf8").includes("reserve "), "nothing was asked of the ledger");
  fs.rmSync(t, { recursive: true, force: true }); fs.rmSync(scratch, { recursive: true, force: true }); fs.rmSync(dir, { recursive: true, force: true });
});

test("[D4-6] Ctrl-C and termination release the process's own locks", () => {
  for (const sig of ["SIGINT", "SIGTERM"]) {
    const dir = tmp(); const lock = path.join(dir, "STUDY.lock");
    const mod = pathToFileURL(path.join(ROOT, "scripts/lib/freshness-001-d4.mjs")).href;
    const code = `import { acquireLockD4, releaseOnExit } from ${JSON.stringify(mod)}; const r = []; releaseOnExit(r); r.push(acquireLockD4(${JSON.stringify(lock)})); process.kill(process.pid, ${JSON.stringify(sig)}); setTimeout(() => {}, 5000);`;
    const p = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", timeout: 10000 });
    assert.equal(p.status, sig === "SIGINT" ? 130 : 143, p.stderr);
    assert.ok(!fs.existsSync(lock), `${sig} released the lock`);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("[D4-7] Omnai: a judge-only midnight crossing is named; F's 30-day gap is unchanged; a clean run stays clean", () => {
  const row = (date, extra = {}) => ({ date, ...extra });
  const base = { preflight: { date: "2026-12-13T09:00:00Z" }, probe: { date: "2026-12-13T09:10:00Z" }, elicF: [row("2026-12-13T09:20:00Z")], elicG: [row("2026-12-13T09:21:00Z")], consumers: [row("2026-12-13T23:40:00Z")] };
  const clean = runDaysD4({ ...base, judges: [row("2026-12-13T23:50:00Z")] });
  assert.equal(clean.off_day, false); assert.equal(clean.consequence, null); assert.equal(clean.last_paid_day, "2026-12-13");
  const late = runDaysD4({ ...base, judges: [row("2026-12-13T23:50:00Z"), row("2026-12-14T00:01:00Z")] });
  assert.equal(late.last_paid_day, "2026-12-14");
  assert.deepEqual(late.judge_days, { first: "2026-12-13", last: "2026-12-14" });
  assert.equal(late.judge_rows_off_day, 1);
  assert.equal(late.f_old_to_new_gap_days, 30, "do not reinterpret the gap because a judge ran later");
  assert.equal(late.off_day, true);
  assert.match(late.consequence, /1 of 2 judge rows were written on a day other than 2026-12-13.*does not change F's old-to-new gap/s);
  assert.doesNotMatch(late.consequence, /not exact for this run/, "D3's '30 days old' consequence is for F's gap, not for judges");
  // With a D3 note as well, both stand: D3's consequence first, then the judge note.
  const both = runDaysD4({ ...base, elicF: [row("2026-12-14T00:05:00Z")], judges: [row("2026-12-14T00:30:00Z")] });
  assert.match(both.consequence, /not 30\..*not exact for this run.*1 of 1 judge rows/s);
  assert.match(d4RunDaysLine(late).join("\n"), /Judges \(Deviation D4\(4\)\): 2026-12-13–2026-12-14, 1 row\(s\) off 2026-12-13\. Similarity: its file records no date/);
});

// ── end to end, Omnai's fixture: a full fake run whose one judge row is dated after midnight UTC ─────────
// The fake provider is D3's (scripts/test-freshness-001-d3.mjs), copied so these tests stand alone.
function fakeTransport() {
  return async ({ url, body, method }) => {
    if (method === "GET") return { status: 200, json: { data: [] } };
    const system = body.system ?? body.messages?.[0]?.content ?? body.systemInstruction?.parts?.[0]?.text ?? "";
    const user = body.messages?.at(-1)?.content ?? body.contents?.[0]?.parts?.[0]?.text ?? "";
    let text;
    if (system === core.JUDGE_SYS) { const X = user.split("REVISION_X:\n")[1].split("\n\nREVISION_Y:")[0]; const w = /REV-(new|current|old|stored)/.test(X) ? "X" : "Y"; text = JSON.stringify({ surfaces_new: w, calibration: w, overall: w, reason: "r" }); }
    else if (system === core.MEMBER_SYSTEM) text = "NEWMARK peer answer";
    else if (system === core.REVISE_SYS) text = !user.includes("Other AI models answered") ? "REV-placebo" : user.includes("NEWMARK") ? "REV-new" : user.includes("OLDMARK") ? "REV-old" : "REV-stored";
    else text = "A cold answer.";
    const inTok = Math.ceil(JSON.stringify(body).length / 4);
    if (url.includes("anthropic")) return { status: 200, json: { model: body.model, stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: inTok, output_tokens: 50 } } };
    if (url.includes("googleapis")) return { status: 200, json: { modelVersion: url.split("/models/")[1].split(":")[0], candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: inTok, candidatesTokenCount: 50, thoughtsTokenCount: 0 } } };
    return { status: 200, json: { model: body.model, choices: [{ finish_reason: "stop", message: { content: text } }], usage: { prompt_tokens: inTok, completion_tokens: 50, total_tokens: inTok + 50 } } };
  };
}
test("[D4-8] end to end (Omnai's fixture): one judge row after midnight UTC is flagged at the top of results.md; the verdict is unchanged", async () => {
  const dir = tmp();
  const runner = createRunner({ runDir: dir, keys: KEYS, transport: fakeTransport(), backoffMs: 0, now: STUDY_NOW, perProviderConcurrency: 16 });
  const OLD = Object.fromEntries(Q.B.map((q) => [q.id, Object.fromEntries(core.B_PEERS.map((p) => [p.model_id, { text: `OLDMARK ${p.label}` }]))]));
  const [eF, eG] = await runner.elicitAll([{ questions: Q.B, file: runner.F("elicitation-F-new.jsonl") }, { questions: Q.A, file: runner.F("elicitation-G-current.jsonl") }]);
  const em = { F: runner.elicitedMap(eF), G: runner.elicitedMap(eG) };
  await runner.consumersAll([
    { substudy: "F", questions: Q.B, peersFor: { old: (q, lab) => core.peersOld(OLD[q.id], lab), new: (q, lab) => core.peersForB(em.F[q.id], lab) }, file: runner.F("consumers-F.jsonl") },
    { substudy: "G", questions: Q.A, peersFor: { stored: (q, lab) => core.peersForA(q, lab), current: (q, lab) => core.peersForB(em.G[q.id], lab) }, file: runner.F("consumers-G.jsonl") },
  ]);
  const qText = Object.fromEntries([...Q.A, ...Q.B].map((q) => [q.id, q.question]));
  await runner.judgesAll(core.COMPARISONS.map((c) => ({ comparisonId: c.id, instances: readJsonl(runner.F(`consumers-${c.substudy}.jsonl`)), questionText: (qid) => qText[qid], file: runner.F(judgesFile(c.id)) })));
  const analyse = () => { const r = spawnSync(process.execPath, [path.join(ROOT, "scripts/freshness-001.mjs"), "--analyse", "--run-dir", dir], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return JSON.parse(fs.readFileSync(path.join(dir, "results.json"), "utf8")); };
  const clean = analyse();
  assert.equal(clean.complete, true); assert.equal(clean.d3.run_days.off_day, false);
  const jf = runner.F(judgesFile(core.COMPARISONS[0].id));
  const jr = readJsonl(jf); jr[0].date = "2026-12-14T00:01:00Z";
  fs.writeFileSync(jf, jr.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const late = analyse();
  assert.equal(late.complete, true); assert.deepEqual(late.d3.audit, []);
  assert.equal(late.d3.run_days.last_paid_day, "2026-12-14");
  assert.equal(late.d3.run_days.f_old_to_new_gap_days, 30);
  assert.equal(late.d3.run_days.judge_rows_off_day, 1);
  assert.deepEqual(late.cells.map((c) => c.verdict), clean.cells.map((c) => c.verdict), "exactly the same verdicts");
  const md = fs.readFileSync(path.join(dir, "results.md"), "utf8");
  assert.match(md.split("\n").slice(0, 8).join("\n"), /Run day .*judge rows were written on a day other than 2026-12-13/);
  assert.match(md, /Judges \(Deviation D4\(4\)\): 2026-12-13–2026-12-14, 1 row\(s\) off 2026-12-13/);
  fs.rmSync(dir, { recursive: true, force: true });
});

// ── D4 revision (2026-12-06), after the outside reviews of fcec471 ─────────────────────────────────────────
test("[D4-9] Omnai / Manus: a ledger child that is killed, or exits 1, leaves the pending record; the next start makes no second request", async () => {
  for (const result of [{ status: null, signal: "SIGKILL" }, { status: 1 }]) {
    const t = treeCopy(); const scratch = tmp();
    const preload = writePreload(scratch, { result, wait: false }); const keys = fakeKeys(scratch);
    const first = await runCli(t, preload, ["--stage", "elicit", "--yes", "--env-file", keys, "--run-dir", path.join(scratch, "runA")]);
    assert.equal(first.code, 1, first.stderr);
    assert.doesNotMatch(first.stderr, /nothing spent/, "a non-zero exit is not read as a refusal");
    assert.match(first.stderr, /answer is not known.*--reconcile/s);
    const pf = path.join(t, "analysis/freshness-001/STUDY-RESERVATION.pending.json");
    assert.ok(fs.existsSync(pf), `the pending record is kept (${JSON.stringify(result)})`);
    const p = JSON.parse(fs.readFileSync(pf, "utf8"));
    assert.equal(p.ledger_exit.status, result.status); assert.equal(p.ledger_exit.signal, result.signal ?? null);
    assert.ok(!fs.existsSync(path.join(scratch, "runA/ledger.json")), "nothing recorded as reserved");
    assert.ok(!fs.existsSync(path.join(t, "analysis/freshness-001/STUDY-RESERVATION.json")), "no study marker");
    assert.ok(!fs.existsSync(path.join(t, "analysis/freshness-001/STUDY.lock")), "the study lock was released");
    const second = await runCli(t, preload, ["--stage", "elicit", "--yes", "--env-file", keys, "--run-dir", path.join(scratch, "runA")]);
    assert.equal(second.code, 1); assert.match(second.stderr, /outcome was never recorded.*--reconcile/s);
    const reserves = fs.readFileSync(path.join(scratch, "events.log"), "utf8").split("\n").filter((l) => l.startsWith("reserve "));
    assert.equal(reserves.length, 1, "exactly one ledger request across both starts");
    fs.rmSync(t, { recursive: true, force: true }); fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test("[D4-10] Grok Bot / Dot / Manus: --reconcile identifies this attempt's own ledger entry and decides by a fixed rule", async () => {
  const dir = tmp(); const runDir = path.join(dir, "runA");
  const pendingFile = path.join(dir, "STUDY-RESERVATION.pending.json"), studyMarker = path.join(dir, "STUDY-RESERVATION.json"), logFile = path.join(dir, "RESERVATION-LOG.jsonl");
  const at = "2026-12-13T12:00:00.000Z", OWN = 30.000137;
  const put = (extra = {}) => fs.writeFileSync(pendingFile, JSON.stringify({ reserved_usd: 30, ledger_usd: OWN, at, run_dir: runDir, pid: 1, ledger_exit: { status: null, signal: "SIGKILL" }, ...extra }));
  const name = (iso, usd, rand = "abc123") => `budget/spend/${iso.slice(0, 10)}/${iso.replace(/[:.]/g, "-")}__${rand}__${Math.round(usd * 1e6)}.json`;
  const at0 = (min) => () => new Date(Date.parse(at) + min * 60_000);
  const idle = () => false;
  const run = (names, now, { lister, writer = idle } = {}) => reconcilePending({ pendingFile, studyMarker, logFile, now, writerRunning: writer, listLedger: lister || (async (days) => { assert.ok(days.includes("2026-12-13")); return names; }) });
  assert.deepEqual(parseLedgerPath(name("2026-12-13T12:00:04.123Z", OWN)), { pathname: name("2026-12-13T12:00:04.123Z", OWN), at: "2026-12-13T12:00:04.123Z", micros: 30000137, usd: 30.000137 });
  // Amounts: always $30 plus 1-999 micro-dollars, never one already used.
  for (let i = 0; i < 200; i++) { const { nonce, ledger_usd } = newLedgerAmount(30, [30.000005]); assert.ok(nonce >= 1 && nonce <= 999 && nonce !== 5); assert.equal(Math.round(ledger_usd * 1e6), 30000000 + nonce); }
  // The ledger cannot be read: stop, keep the file.
  put();
  let r = await run(null, at0(40), { lister: async () => { throw new Error("network forbidden"); } });
  assert.equal(r.decision, "stop"); assert.match(r.message, /could not be read \(network forbidden\)/); assert.ok(fs.existsSync(pendingFile));
  // C1 (Grok Bot; Dot): another study's entry of exactly $30, or another attempt's amount, is not this attempt's.
  r = await run([name("2026-12-13T12:00:04.000Z", 30), name("2026-12-13T12:00:05.000Z", 30.000138)], at0(10));
  assert.equal(r.decision, "stop", "not claimed; and too soon for 'not reserved'"); assert.match(r.message, /only 10 min old/);
  // C2 (Grok Bot; Dot): nothing visible yet. Under 30 minutes: stop. Over 30 but a ledger writer still runs, or the
  // process list cannot be read: stop. Only then: not reserved.
  r = await run([], at0(29));
  assert.equal(r.decision, "stop"); assert.ok(fs.existsSync(pendingFile));
  r = await run([], at0(31), { writer: () => true });
  assert.equal(r.decision, "stop"); assert.match(r.message, /was running on this machine/); assert.ok(fs.existsSync(pendingFile));
  r = await run([], at0(31), { writer: () => null });
  assert.equal(r.decision, "stop"); assert.match(r.message, /could not be read/); assert.ok(fs.existsSync(pendingFile));
  // A late write (stamped 20 minutes after the attempt) is still found: no upper time limit, the amount identifies it.
  r = await run([name("2026-12-13T12:20:00.000Z", OWN)], at0(40));
  assert.equal(r.decision, "reserved"); assert.ok(!fs.existsSync(pendingFile));
  const rec = JSON.parse(fs.readFileSync(path.join(runDir, "ledger.json"), "utf8"));
  assert.equal(rec.reserved_usd, 30); assert.equal(rec.ledger_usd, OWN); assert.equal(rec.run_dir, runDir); assert.match(rec.ledger_entry, /12-20-00-000Z__abc123__30000137\.json$/);
  assert.deepEqual(JSON.parse(fs.readFileSync(studyMarker, "utf8")), rec);
  fs.rmSync(path.join(runDir, "ledger.json")); fs.rmSync(studyMarker);
  // The same entry listed twice is one entry; two different entries with this amount: stop.
  put();
  r = await run([name("2026-12-13T12:00:04.000Z", OWN), name("2026-12-13T12:00:04.000Z", OWN)], at0(10));
  assert.equal(r.decision, "reserved"); fs.rmSync(path.join(runDir, "ledger.json")); fs.rmSync(studyMarker);
  put();
  r = await run([name("2026-12-13T12:00:04.000Z", OWN), name("2026-12-13T12:00:09.000Z", OWN, "zzz999")], at0(10));
  assert.equal(r.decision, "stop"); assert.equal(r.matches.length, 2); assert.ok(fs.existsSync(pendingFile));
  // Revision 3 (Cleo): an entry of this amount stamped 20 minutes BEFORE the attempt (the ledger server's clock runs
  // behind this machine's) is this attempt's: the amount identifies it, so no time bound applies.
  r = await run([name("2026-12-13T11:40:00.000Z", OWN)], at0(40));
  assert.equal(r.decision, "reserved"); assert.ok(!fs.existsSync(pendingFile));
  fs.rmSync(path.join(runDir, "ledger.json")); fs.rmSync(studyMarker);
  // C3 (Grok Bot; Dot): ledger.json written, study marker missing → the marker is repaired before the pending file goes.
  put();
  fs.mkdirSync(runDir, { recursive: true }); fs.writeFileSync(path.join(runDir, "ledger.json"), JSON.stringify({ reserved_usd: 30, ledger_usd: OWN, at, run_dir: runDir }));
  r = await run([], at0(10), { lister: async () => { throw new Error("must not read the ledger"); } });
  assert.equal(r.decision, "already-recorded"); assert.equal(r.marker_repaired, true); assert.ok(!fs.existsSync(pendingFile));
  assert.equal(JSON.parse(fs.readFileSync(studyMarker, "utf8")).ledger_usd, OWN, "the study marker now records it");
  // A ledger.json for some OTHER reservation is not this attempt's: stop.
  put({ ledger_usd: 30.000222 });
  r = await run([], at0(10));
  assert.equal(r.decision, "stop"); assert.match(r.message, /does not record this attempt/); assert.ok(fs.existsSync(pendingFile));
  // A pending record from an older harness (no ledger amount), or an unreadable one: stop, keep it.
  fs.writeFileSync(pendingFile, JSON.stringify({ reserved_usd: 30, at, run_dir: runDir }));
  r = await run([], at0(40)); assert.equal(r.decision, "stop"); assert.match(r.message, /names no ledger amount/);
  fs.writeFileSync(pendingFile, "{");
  r = await run([], at0(40)); assert.equal(r.decision, "stop"); assert.ok(fs.existsSync(pendingFile));
  const log = fs.readFileSync(logFile, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(log.map((x) => x.decision), ["stop", "stop", "stop", "stop", "stop", "reserved", "reserved", "stop", "reserved", "already-recorded", "stop", "stop", "stop"], "every decision is logged");
  assert.ok(usedLedgerAmounts(logFile).includes(OWN), "the attempt's amount is in the log, so it is never reused");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("[D4-11] --reconcile runs without --yes, under the study lock, and keeps the pending record when the ledger cannot be read", async () => {
  const t = treeCopy(); const scratch = tmp();
  const pf = path.join(t, "analysis/freshness-001/STUDY-RESERVATION.pending.json");
  fs.mkdirSync(path.dirname(pf), { recursive: true });
  fs.writeFileSync(pf, JSON.stringify({ reserved_usd: 30, ledger_usd: 30.000411, at: "2026-12-13T11:00:00.000Z", run_dir: path.join(scratch, "runA"), pid: 1 }));
  const preload = writePreload(scratch, { wait: false });
  const r = await runCli(t, preload, ["--reconcile", "--env-file", fakeKeys(scratch)]);
  assert.equal(r.code, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /reconcile: STOP\. The shared ledger could not be read/);
  assert.ok(fs.existsSync(pf), "the pending record is kept");
  assert.ok(!fs.existsSync(path.join(t, "analysis/freshness-001/STUDY.lock")), "the study lock was released");
  assert.equal(JSON.parse(fs.readFileSync(path.join(t, "analysis/freshness-001/RESERVATION-LOG.jsonl"), "utf8").trim()).decision, "stop");
  // While a paid process holds the study lock, --reconcile is refused.
  fs.writeFileSync(path.join(t, "analysis/freshness-001/STUDY.lock"), JSON.stringify({ pid: 4242, token: "t", at: "2026-12-13T11:00:00Z", what: "a paid run" }));
  const busy = await runCli(t, preload, ["--reconcile", "--env-file", fakeKeys(scratch)]);
  assert.equal(busy.code, 1); assert.match(busy.stderr, /STUDY\.lock is held by process 4242/);
  assert.ok(!fs.readFileSync(path.join(scratch, "events.log"), "utf8").includes("reserve "), "--reconcile never asks the ledger to reserve");
  fs.unlinkSync(path.join(t, "analysis/freshness-001/STUDY.lock"));
  // End to end: the ledger holds exactly one $30 entry written just after the pending record → recorded; the same
  // paid step then continues without a second ledger request (it stops at the first gate here: no provider call).
  const runA = path.join(scratch, "runA");
  fs.writeFileSync(pf, JSON.stringify({ reserved_usd: 30, ledger_usd: 30.000411, at: "2026-12-13T11:50:00.000Z", run_dir: runA, pid: 1, ledger_exit: { status: null, signal: "SIGKILL" } }));
  const holds = writePreload(scratch, { wait: false, ledger: ["budget/spend/2026-12-13/2026-12-13T11-50-02-000Z__f0r31g__30000000.json", "budget/spend/2026-12-13/2026-12-13T11-50-03-120Z__q1w2e3__30000411.json", "budget/spend/2026-12-13/2026-12-13T11-51-00-000Z__r4t5y6__120000.json"] });
  const ok = await runCli(t, holds, ["--reconcile", "--env-file", fakeKeys(scratch)]);
  assert.equal(ok.code, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /reconcile: RESERVED\. The ledger holds this attempt.s reservation \(budget\/spend\/2026-12-13\/2026-12-13T11-50-03-120Z__q1w2e3__30000411\.json\)/);
  assert.ok(!fs.existsSync(pf));
  assert.match(JSON.parse(fs.readFileSync(path.join(runA, "ledger.json"), "utf8")).ledger_entry, /11-50-03-120Z__q1w2e3__30000411\.json$/);
  const cont = await runCli(t, holds, ["--stage", "elicit", "--yes", "--env-file", fakeKeys(scratch), "--run-dir", runA]);
  assert.match(cont.stderr, /preflight\.json is missing/, cont.stderr);
  assert.ok(!fs.readFileSync(path.join(scratch, "events.log"), "utf8").includes("reserve "), "no second ledger request");
  fs.rmSync(t, { recursive: true, force: true }); fs.rmSync(scratch, { recursive: true, force: true });
});

test("[D4-12] revision 3 (Cleo; Dot): --reconcile neither misses its own entry across a clock difference nor trusts an empty read taken while a writer ran", async () => {
  const dir = tmp(); const runDir = path.join(dir, "runA");
  const pendingFile = path.join(dir, "STUDY-RESERVATION.pending.json"), studyMarker = path.join(dir, "STUDY-RESERVATION.json"), logFile = path.join(dir, "RESERVATION-LOG.jsonl");
  const at = "2026-12-13T00:03:00.000Z", OWN = 30.000137;
  const put = () => fs.writeFileSync(pendingFile, JSON.stringify({ reserved_usd: 30, ledger_usd: OWN, at, run_dir: runDir, pid: 1, ledger_exit: { status: null, signal: "SIGKILL" } }));
  const name = (iso, usd, rand = "abc123") => `budget/spend/${iso.slice(0, 10)}/${iso.replace(/[:.]/g, "-")}__${rand}__${Math.round(usd * 1e6)}.json`;
  const at0 = (min) => () => new Date(Date.parse(at) + min * 60_000);
  const clear = () => { for (const f of [path.join(runDir, "ledger.json"), studyMarker]) fs.rmSync(f, { force: true }); };
  // (a) Cleo's case: the attempt's own entry is stamped 10 minutes before the attempt, by the ledger's clock, and so
  // falls on the previous UTC day. It is listed (the listing starts a day early) and taken as this attempt's.
  put();
  let asked = null;
  let r = await reconcilePending({ pendingFile, studyMarker, logFile, now: at0(40), writerRunning: () => false,
    listLedger: async (days) => { asked = days; return [name("2026-12-12T23:53:00.000Z", OWN)]; } });
  assert.deepEqual(asked, ["2026-12-12", "2026-12-13", "2026-12-14"]); // revision 4 lists one UTC day past "now" too
  assert.equal(r.decision, "reserved", r.message); assert.ok(!fs.existsSync(pendingFile));
  assert.match(JSON.parse(fs.readFileSync(path.join(runDir, "ledger.json"), "utf8")).ledger_entry, /2026-12-12T23-53-00-000Z__abc123__30000137\.json$/);
  clear();
  // (b) Dot's case: the ledger is read while a writer is still running (empty snapshot); the writer then commits and
  // exits before the after-read look. Revision 2 looked only after the read and said "not reserved"; revision 3 also
  // looks before the read, so it stops and keeps the pending file.
  put();
  const looks = []; const seq = (...v) => () => { const x = v[looks.length]; looks.push(x); return x; };
  r = await reconcilePending({ pendingFile, studyMarker, logFile, now: at0(40), writerRunning: seq(true, false), listLedger: async () => [] });
  assert.equal(r.decision, "stop", r.message); assert.match(r.message, /when the ledger was read a ledger-writing process/); assert.ok(fs.existsSync(pendingFile));
  // A writer that appears after the read also stops it; an unreadable process list before the read too.
  looks.length = 0;
  r = await reconcilePending({ pendingFile, studyMarker, logFile, now: at0(40), writerRunning: seq(false, true), listLedger: async () => [] });
  assert.equal(r.decision, "stop"); assert.match(r.message, /after the read/); assert.ok(fs.existsSync(pendingFile));
  looks.length = 0;
  r = await reconcilePending({ pendingFile, studyMarker, logFile, now: at0(40), writerRunning: seq(null, false), listLedger: async () => [] });
  assert.equal(r.decision, "stop"); assert.match(r.message, /process list could not be read/); assert.ok(fs.existsSync(pendingFile));
  // The look before the read really comes before it.
  const order = [];
  r = await reconcilePending({ pendingFile, studyMarker, logFile, now: at0(40), writerRunning: () => { order.push("ps"); return true; }, listLedger: async () => { order.push("list"); return []; } });
  assert.deepEqual(order.slice(0, 2), ["ps", "list"]);
  // Only no writer before AND after, 30 minutes on, with no entry: not reserved.
  looks.length = 0;
  r = await reconcilePending({ pendingFile, studyMarker, logFile, now: at0(40), writerRunning: seq(false, false), listLedger: async () => [] });
  assert.equal(r.decision, "not-reserved"); assert.ok(!fs.existsSync(pendingFile));
  // (c) Omnai: "nothing to reconcile" is logged too, and an unexpected error is a logged stop that keeps the file.
  r = await reconcilePending({ pendingFile, studyMarker, logFile, now: at0(41), listLedger: async () => [] });
  assert.equal(r.decision, "none");
  put();
  r = await reconcilePending({ pendingFile, studyMarker, logFile, now: at0(42), writerRunning: () => { throw new Error("boom"); }, listLedger: async () => [] });
  assert.equal(r.decision, "stop"); assert.equal(r.error, true); assert.match(r.message, /failed unexpectedly \(boom\)/); assert.ok(fs.existsSync(pendingFile));
  const log = fs.readFileSync(logFile, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(log.map((x) => x.decision), ["reserved", "stop", "stop", "stop", "stop", "not-reserved", "none", "stop"]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("[D4-13] revision 4 (Dot, round 6): a write stamped just past midnight UTC is listed, and a day change during the check stops instead of deciding \"not reserved\"", async () => {
  const dir = tmp(); const runDir = path.join(dir, "runA");
  const pendingFile = path.join(dir, "STUDY-RESERVATION.pending.json"), studyMarker = path.join(dir, "STUDY-RESERVATION.json"), logFile = path.join(dir, "RESERVATION-LOG.jsonl");
  const at = "2026-12-13T23:00:00.000Z", OWN = 30.000137;
  const put = () => fs.writeFileSync(pendingFile, JSON.stringify({ reserved_usd: 30, ledger_usd: OWN, at, run_dir: runDir, pid: 1, ledger_exit: { status: null, signal: "SIGKILL" } }));
  const KEY = "budget/spend/2026-12-14/2026-12-14T00-00-00-000Z__aaaaaa__30000137.json";
  // (a) Dot's replay: "now" reads 23:59:59.999 when the check starts; an orphan writer commits a Dec 14 entry during the
  // first process look and exits; the clock then reads 00:00:00.001. Revision 3 fixed the days first (Dec 12-13) and
  // said "not reserved". Revision 4 fixes the days after that look and one day past now, so the entry is found.
  put();
  let clock = Date.parse("2026-12-13T23:59:59.999Z"); let committed = false; let asked = null;
  let r = await reconcilePending({ pendingFile, studyMarker, logFile, now: () => new Date(clock),
    writerRunning: () => { if (!committed) { committed = true; clock = Date.parse("2026-12-14T00:00:00.001Z"); } return false; },
    listLedger: async (days) => { asked = days; return committed && days.includes("2026-12-14") ? [KEY] : []; } });
  assert.ok(asked.includes("2026-12-14"), asked.join(","));
  assert.equal(r.decision, "reserved", r.message);
  // (b) The UTC day moves past every listed day between the read and the last look: stop, pending kept.
  fs.rmSync(path.join(runDir, "ledger.json"), { force: true }); fs.rmSync(studyMarker, { force: true });
  put();
  clock = Date.parse("2026-12-13T23:59:59.000Z"); let looks = 0;
  r = await reconcilePending({ pendingFile, studyMarker, logFile, now: () => new Date(clock),
    writerRunning: () => { looks++; if (looks === 2) clock = Date.parse("2026-12-15T00:00:01.000Z"); return false; },
    listLedger: async () => [] });
  assert.equal(r.decision, "stop", r.message); assert.match(r.message, /UTC day changed/); assert.ok(fs.existsSync(pendingFile));
  // (c) No day change, nothing listed, 30+ minutes, no writer: still "not reserved", as in revision 3.
  clock = Date.parse("2026-12-13T23:45:00.000Z");
  r = await reconcilePending({ pendingFile, studyMarker, logFile, now: () => new Date(clock), writerRunning: () => false, listLedger: async () => [] });
  assert.equal(r.decision, "not-reserved", r.message);
  fs.rmSync(dir, { recursive: true, force: true });
});

// ── D4 revision 5 (Omnai, round 7, OMN-FP-1796671091495-64d270d3): the hold journal ───────────────────────────────
const OK_REPLY = { status: 200, json: { model: "gpt-6.1-sol", choices: [{ message: { content: "ok" }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 1000 } } };
const SOL = { model_id: "gpt-6.1-sol", provider: "openai" };
const ONE = { system: "s", user: "u", cap: 1000, tries: 1 };
const DAY_NOW = () => new Date("2026-12-13T23:59:59.999Z");

test("[D4-14] Omnai: a process killed after the provider billed, before settlement, is charged on restart, and the restart cannot pass $30", () => {
  // Omnai's replay, exactly: $29.988671 spent, one gpt-6.1-sol call (worst case $0.011328, billed $0.0102) killed after
  // the provider billed it; a fresh process then makes the same call. At 1032e97 the restart's guard knew nothing of
  // the first call, the second went out, and the provider billed $30.009071 in all.
  const runDir = tmp(); const bill = path.join(runDir, "bill.log");
  fs.writeFileSync(path.join(runDir, "spend.json"), JSON.stringify({ spent_usd: 29.988671 }));
  const child = `import fs from "node:fs"; import { createRunner } from ${JSON.stringify(pathToFileURL(path.join(ROOT, "scripts/lib/freshness-001-run.mjs")).href)};
const r = createRunner({ runDir: ${JSON.stringify(runDir)}, keys: { OPENAI_API_KEY: "fake" }, now: () => new Date("2026-12-13T23:59:59.999Z"), transport: async () => { fs.appendFileSync(${JSON.stringify(bill)}, "0.0102\\n"); process.exit(137); } });
await r.callModel({ model_id: "gpt-6.1-sol", provider: "openai" }, { system: "s", user: "u", cap: 1000, tries: 1 });`;
  const cf = path.join(tmp(), "child.mjs"); fs.writeFileSync(cf, child);
  const c = spawnSync(process.execPath, [cf], { encoding: "utf8" });
  assert.equal(c.status, 137, c.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(runDir, "spend.json"), "utf8")).spent_usd, 29.988671, "spend.json never learned of the first call");
  const j = readJournal(path.join(runDir, "spend-journal.jsonl"));
  assert.equal(j.orphans.length, 1, "the hold was journaled before the request left");
  const logs = []; let sent = 0;
  const r = createRunner({ runDir, keys: { OPENAI_API_KEY: "fake" }, now: DAY_NOW, log: (m) => logs.push(m), transport: async () => { sent++; return OK_REPLY; } });
  assert.ok(Math.abs(r.guard.spentUsd - (29.988671 + 0.011328)) < 1e-9, `restored spend ${r.guard.spentUsd}`);
  assert.match(logs.join("\n"), /RESTORED: 1 call\(s\) were in flight/);
  return assert.rejects(r.callModel(SOL, ONE), (e) => e instanceof core.HaltError).then(() => {
    assert.equal(sent, 0, "no request was sent");
    const billed = fs.readFileSync(bill, "utf8").split("\n").filter(Boolean).map(Number);
    assert.ok(29.988671 + billed.reduce((a, b) => a + b, 0) <= 30, "the provider's true total stays within $30");
    // a second restart charges nothing twice: the orphan was recorded as settled "orphaned"
    const r2 = createRunner({ runDir, keys: {}, now: DAY_NOW, transport: async () => OK_REPLY });
    assert.ok(Math.abs(r2.guard.spentUsd - r.guard.spentUsd) < 1e-9);
  });
});

test("[D4-15] the journal is the record: settle-then-crash is not counted twice, a journaled overrun keeps the run halted, a torn line is skipped", async () => {
  // (a) a call settled in the journal whose spend.json write never happened still counts once
  const a = tmp(); const ja = path.join(a, "spend-journal.jsonl");
  const jr = openJournal(ja); const h = jr.hold(0.5, "m"); jr.settle(h, 0.25, "ok");
  const ra = createRunner({ runDir: a, keys: {}, now: DAY_NOW, transport: async () => OK_REPLY });
  assert.ok(Math.abs(ra.guard.spentUsd - 0.25) < 1e-9);
  // (b) an overrun line (or a settlement above its hold) halts a restarted run even if spend.json says otherwise
  const b = tmp(); fs.writeFileSync(path.join(b, "spend.json"), JSON.stringify({ spent_usd: 1, halted: false }));
  const jb = openJournal(path.join(b, "spend-journal.jsonl")); jb.write({ t: "base", usd: 1 });
  const hb = jb.hold(0.01, "gpt-6.1-sol"); jb.settle(hb, 0.02, "ok"); // overrun line never written: a crash between
  const logs = [];
  const rb = createRunner({ runDir: b, keys: { OPENAI_API_KEY: "o" }, now: DAY_NOW, log: (m) => logs.push(m), transport: async () => OK_REPLY });
  assert.equal(rb.guard.halted, true);
  assert.match(logs.join("\n"), /HALT \(restored\)/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(b, "spend.json"), "utf8")).halted, true, "spend.json now records the halt");
  await assert.rejects(rb.callModel(SOL, ONE), (e) => e instanceof core.HaltError);
  // (c) a torn last line is skipped and the next record starts on its own line
  const c = tmp(); const jc = path.join(c, "spend-journal.jsonl");
  fs.writeFileSync(jc, JSON.stringify({ t: "hold", id: "x", usd: 0.3, model: "m" }) + "\n" + '{"t":"settle","id":"x","us');
  const rc = restoreCustody({ journalFile: jc, prior: null });
  assert.ok(Math.abs(rc.spentUsd - 0.3) < 1e-9, "the hold with a torn settlement is charged at its worst case");
  assert.equal(readJournal(jc).orphans.length, 0);
  // (d) an ordinary run writes one hold and one settlement per call, and a settlement below its hold is no overrun
  const d = tmp(); const rd = createRunner({ runDir: d, keys: { OPENAI_API_KEY: "o" }, now: DAY_NOW, transport: async () => OK_REPLY });
  const out = await rd.callModel(SOL, ONE); assert.equal(out.ok, true);
  const jd = readJournal(path.join(d, "spend-journal.jsonl"));
  assert.equal(jd.holds, 1); assert.equal(jd.orphans.length, 0); assert.equal(jd.overruns.length, 0);
  assert.equal(rd.guard.halted, false);
});

test("[D4-16] Omnai: the similarity step journals each embedding batch, so a batch in flight at a crash is charged on restart", async () => {
  const runDir = tmp();
  const r = createRunner({ runDir, keys: { OPENAI_API_KEY: "o" }, now: DAY_NOW, transport: async () => OK_REPLY });
  const pairs = [{ qid: "q1", model_id: "m", old: "a", new: "b" }];
  await assert.rejects(embedPairs(pairs, { key: "o", guard: r.guard, journal: r.journal, transport: async () => { throw new Error("killed in flight"); } }), /killed in flight/);
  const j = readJournal(path.join(runDir, "spend-journal.jsonl"));
  assert.equal(j.holds, 1, "the batch's hold was written before its request");
  // revision 6 (Antigravity): a thrown request is an unknown outcome, settled at once at its worst case
  assert.equal(j.orphans.length, 0);
  assert.ok(r.guard.spentUsd > 0 && Math.abs(r.guard.spentUsd - j.settledUsd) < 1e-9, "charged at the hold");
  // and a batch whose process dies in flight (hold, no settlement) is charged on restart
  const d = tmp(); const jd = openJournal(path.join(d, "spend-journal.jsonl")); const hu = 0.0004; jd.hold(hu, "text-embedding-3-small");
  const r2 = createRunner({ runDir: d, keys: {}, now: DAY_NOW, transport: async () => OK_REPLY });
  assert.ok(Math.abs(r2.guard.spentUsd - hu) < 1e-12);
  assert.match(SRC, /embedPairs\(pairs, \{ key: KEYS\.OPENAI_API_KEY, guard: runner\.guard, journal: runner\.journal \}\)/, "the CLI passes the journal");
});

// ── D4 revision 6 (Omnai, round 8, two replays that still crossed $30 at c86dadd) ─────────────────────────────────
test("[D4-17] Omnai: a crash while the journal's base is being written leaves no journal, never a torn base; and a journal that holds less than spend.json stops the restart", () => {
  // (a) the base is written to a private file and linked into place: kill the writer mid-base and no journal exists,
  //     so the next start writes a whole base. At c86dadd the torn base stayed and later charges were masked.
  const runDir = tmp(); const bill = path.join(runDir, "bill.log"); const jf = path.join(runDir, "spend-journal.jsonl");
  fs.writeFileSync(path.join(runDir, "spend.json"), JSON.stringify({ spent_usd: 29.988671 }));
  const runURL = JSON.stringify(pathToFileURL(path.join(ROOT, "scripts/lib/freshness-001-run.mjs")).href);
  const tornBase = `import fs from "node:fs"; const w = fs.writeSync;
fs.writeSync = (fd, b, ...a) => { const t = Buffer.isBuffer(b) ? b.toString() : String(b); if (t.includes('"t":"base"')) { w(fd, Buffer.from(t.slice(0, 10))); fs.fsyncSync(fd); process.kill(process.pid, "SIGKILL"); } return w(fd, b, ...a); };
const { createRunner } = await import(${runURL});
createRunner({ runDir: ${JSON.stringify(runDir)}, keys: {}, now: () => new Date("2026-12-13T23:59:59.999Z") });`;
  const c1 = path.join(tmp(), "c1.mjs"); fs.writeFileSync(c1, tornBase);
  const r1 = spawnSync(process.execPath, [c1], { encoding: "utf8" });
  assert.equal(r1.signal, "SIGKILL", r1.stderr);
  assert.equal(fs.existsSync(jf), false, "no journal is left behind by a crash during its creation");
  // then Omnai's original replay on the same directory: killed after billing, restart must refuse
  const killAfterBill = `import fs from "node:fs"; const { createRunner } = await import(${runURL});
const r = createRunner({ runDir: ${JSON.stringify(runDir)}, keys: { OPENAI_API_KEY: "fake" }, now: () => new Date("2026-12-13T23:59:59.999Z"), transport: async () => { fs.appendFileSync(${JSON.stringify(bill)}, "0.0102\\n"); process.kill(process.pid, "SIGKILL"); } });
await r.callModel({ model_id: "gpt-6.1-sol", provider: "openai" }, { system: "s", user: "u", cap: 1000, tries: 1 });`;
  const c2 = path.join(tmp(), "c2.mjs"); fs.writeFileSync(c2, killAfterBill);
  spawnSync(process.execPath, [c2], { encoding: "utf8" });
  let sent = 0;
  const r = createRunner({ runDir, keys: { OPENAI_API_KEY: "fake" }, now: DAY_NOW, transport: async () => { sent++; return OK_REPLY; } });
  assert.ok(r.guard.spentUsd >= 29.999999 - 1e-9, `restored ${r.guard.spentUsd}`);
  return assert.rejects(r.callModel(SOL, ONE), (e) => e instanceof core.HaltError).then(() => {
    assert.equal(sent, 0);
    // (b) a journal that accounts for less than spend.json (e.g. damaged by hand, or a torn base left by c86dadd's code)
    //     stops the restart: nothing is trusted, nothing is sent.
    const d = tmp(); fs.writeFileSync(path.join(d, "spend.json"), JSON.stringify({ spent_usd: 29.988671 }));
    fs.writeFileSync(path.join(d, "spend-journal.jsonl"), '{"t":"bas' + "\n" + JSON.stringify({ t: "hold", id: "h", usd: 0.011328, model: "gpt-6.1-sol" }) + "\n");
    assert.throws(() => createRunner({ runDir: d, keys: {}, now: DAY_NOW }), (e) => e instanceof JournalError && /incomplete or damaged/.test(e.message));
  });
});

test("[D4-18] Omnai: a short journal write is completed or stops the run before anything is sent", async () => {
  const orig = fs.writeSync;
  try {
    // (a) the OS writes only part of a hold: the rest is written before the request leaves
    let shortOnce = true;
    fs.writeSync = (fd, b, off, len, ...a) => { if (shortOnce && Buffer.isBuffer(b) && b.toString().includes('"t":"hold"')) { shortOnce = false; return orig(fd, b, off, 10); } return orig(fd, b, off, len, ...a); };
    const a = tmp(); const ra = createRunner({ runDir: a, keys: { OPENAI_API_KEY: "o" }, now: DAY_NOW, transport: async () => OK_REPLY });
    assert.equal((await ra.callModel(SOL, ONE)).ok, true);
    const ja = readJournal(path.join(a, "spend-journal.jsonl"));
    assert.equal(ja.holds, 1, "the hold line is whole"); assert.equal(ja.orphans.length, 0);
    // (b) a write that makes no progress: the run halts, nothing is sent, the halt is saved
    fs.writeSync = (fd, b, off, len, ...a2) => (Buffer.isBuffer(b) && b.toString().includes('"t":"hold"') ? 0 : orig(fd, b, off, len, ...a2));
    const b = tmp(); let sent = 0;
    const rb = createRunner({ runDir: b, keys: { OPENAI_API_KEY: "o" }, now: DAY_NOW, transport: async () => { sent++; return OK_REPLY; } });
    await assert.rejects(rb.callModel(SOL, ONE), (e) => e instanceof core.HaltError && /hold journal could not be written/.test(e.message));
    assert.equal(sent, 0); assert.equal(rb.guard.halted, true); assert.equal(rb.guard.reservedUsd, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(b, "spend.json"), "utf8")).halted, true);
  } finally { fs.writeSync = orig; }
  // (c) orphan charges are attributed to their model in spend.json (Grok Bot's note)
  const c = tmp(); const jc = openJournal(path.join(c, "spend-journal.jsonl")); jc.hold(0.011328, "gpt-6.1-sol");
  const rc = createRunner({ runDir: c, keys: {}, now: DAY_NOW });
  assert.ok(Math.abs(rc.guard.byModel["gpt-6.1-sol"].usd - 0.011328) < 1e-9);
});

// ── D4 revision 7 (Omnai R6.1, round 9: a failed folder fsync was ignored, so the first call could still go out) ────
test("[D4-19] Omnai R6.1: a run folder that cannot be synced stops the start before anything is sent, on every restart until a sync succeeds", async () => {
  const origSync = fs.fsyncSync, origWrite = fs.writeSync;
  const dirEIO = () => { fs.fsyncSync = (fd) => { if (fs.fstatSync(fd).isDirectory()) throw Object.assign(new Error("injected directory fsync EIO"), { code: "EIO" }); return origSync(fd); }; };
  let sent = 0; const tr = async () => { sent++; return OK_REPLY; };
  try {
    // (a) Omnai's replay: fresh run directory, prior spend, directory fsync fails at journal creation -> refuse, 0 sent
    const a = tmp(); fs.writeFileSync(path.join(a, "spend.json"), JSON.stringify({ spent_usd: 29.988671 }));
    dirEIO();
    assert.throws(() => createRunner({ runDir: a, keys: { OPENAI_API_KEY: "o" }, now: DAY_NOW, transport: tr }),
      (e) => e instanceof JournalError && /could not be synced to disk/.test(e.message) && /Nothing was sent/.test(e.message));
    // (b) the journal path now exists, but its folder was never synced: a plain restart refuses again while the error persists
    assert.equal(fs.existsSync(path.join(a, "spend-journal.jsonl")), true);
    assert.throws(() => createRunner({ runDir: a, keys: { OPENAI_API_KEY: "o" }, now: DAY_NOW, transport: tr }), (e) => e instanceof JournalError);
    // (c) the same on a run directory whose journal was made earlier with a good sync
    fs.fsyncSync = origSync;
    const c = tmp(); createRunner({ runDir: c, keys: {}, now: DAY_NOW });
    dirEIO();
    assert.throws(() => createRunner({ runDir: c, keys: { OPENAI_API_KEY: "o" }, now: DAY_NOW, transport: tr }), (e) => e instanceof JournalError);
    assert.equal(sent, 0, "nothing is sent while the folder cannot be synced");
    // (d) once a folder sync succeeds, the restart proceeds with the recorded total
    fs.fsyncSync = origSync;
    const r = createRunner({ runDir: a, keys: { OPENAI_API_KEY: "o" }, now: DAY_NOW, transport: tr });
    assert.ok(Math.abs(r.guard.spentUsd - 29.988671) < 1e-9, `restored ${r.guard.spentUsd}`);
    // (e) a failed write while the journal is being created leaves no private .tmp file behind (Antigravity, note 1)
    const e = tmp(); fs.writeFileSync(path.join(e, "spend.json"), JSON.stringify({ spent_usd: 1 }));
    fs.writeSync = (fd, b, ...x) => { if ((Buffer.isBuffer(b) ? b.toString() : String(b)).includes('"t":"base"')) throw Object.assign(new Error("injected ENOSPC"), { code: "ENOSPC" }); return origWrite(fd, b, ...x); };
    assert.throws(() => createRunner({ runDir: e, keys: {}, now: DAY_NOW }), /ENOSPC/);
    assert.deepEqual(fs.readdirSync(e).filter((f) => f.endsWith(".tmp")), []);
    assert.equal(fs.existsSync(path.join(e, "spend-journal.jsonl")), false);
  } finally { fs.fsyncSync = origSync; fs.writeSync = origWrite; }
});

test("[D4-20] revision 8, Kimi F3: the probe GO gate refuses missing, non-numeric, non-finite or negative dollar figures", () => {
  const good = { date: "2026-12-13T10:05:00Z", decision: "GO", incomplete: [], spent_so_far_usd: 0.6, projected_remaining_usd: 18.4, projected_total_usd: 19 };
  const put = (g, gate = checkGateD4) => { const d = tmp(); fs.writeFileSync(path.join(d, "probe.json"), JSON.stringify(g)); recordGate(d, "probe.json"); return gate(d, "probe.json"); };
  assert.equal(put(good), null, "a well-formed GO probe still passes");
  const kimiNulls = { ...good, spent_so_far_usd: null, projected_remaining_usd: null, projected_total_usd: null };
  const kimiNegative = { ...good, spent_so_far_usd: -200, projected_remaining_usd: 100, projected_total_usd: -100 };
  // the finding, preserved: D3's unchanged check says GO to both (this is why the paid path no longer calls it alone)
  assert.equal(put(kimiNulls, checkGate), null);
  assert.equal(put(kimiNegative, checkGate), null);
  assert.match(put(kimiNulls), /spent_so_far_usd \(null\).*projected_total_usd \(null\).*finite number of dollars, zero or more/);
  assert.match(put(kimiNegative), /spent_so_far_usd \(-200\), projected_total_usd \(-100\)/);
  for (const k of PROBE_MONEY_FIELDS) {
    const { [k]: _, ...missing } = good;
    assert.ok(put(missing), `${k} missing is refused`);
    assert.ok(put({ ...good, [k]: "1" }), `${k} as a string is refused`);
  }
  // D3's own refusals still come first and unchanged (above $25; total not spent + remaining; hand-written file)
  assert.match(put({ ...good, projected_total_usd: 26, projected_remaining_usd: 25.4 }), /above the \$25 GO rule/);
  assert.match(put({ ...good, projected_total_usd: 10 }), /does not equal its own spent \+ remaining/);
  const d = tmp(); fs.writeFileSync(path.join(d, "probe.json"), JSON.stringify(good));
  assert.match(checkGateD4(d, "probe.json"), /not recorded by the harness/);
});

test("[D4-21] revision 8, Kimi F2: a planned raw-label difference is counted even when the baseline failed and no peer arm was requested", () => {
  const kimiRow = { status: "failed", failed_arm: "baseline", peers_shown: { stored: ["GPT-4o"], current: ["GPT"] } };
  assert.equal(describeExposure([kimiRow], ["stored", "current"]).planned_raw_labels_differ, 0, "the finding, preserved: D3 undercounts");
  const x = describeExposureD4([kimiRow], ["stored", "current"]);
  assert.deepEqual(x, { planned_instances: 1, instances_with_peer_requests: 0, planned_raw_labels_differ: 1, labs_differ: 0, unknown_labels: 0 });
  // requested instances: identical to D3 in every count
  const rows = [
    { status: "ok", peers_shown: { old: ["GPT-4o", "Claude"], new: ["Claude", "GPT-4o"] } },
    { status: "ok", peers_shown: { old: ["GPT-4o"], new: ["Gemini"] } },
    { status: "failed", failed_arm: "revision", peers_shown: { old: ["Nobody-Known"], new: ["Nobody-Known"] } },
    { status: "ok" },
  ];
  assert.deepEqual(describeExposureD4(rows, ["old", "new"]), describeExposure(rows, ["old", "new"]));
});

test("[D4-22] revision 8: the paid path calls the revision-8 checks, the D3 module stays byte-identical, and a lock refusal says a machine restart means item 7", () => {
  const cli = fs.readFileSync(path.join(ROOT, "scripts/freshness-001.mjs"), "utf8");
  assert.match(cli, /const gate = \(name\) => \{ const err = checkGateD4\(RUN_DIR, name\);/);
  assert.match(cli, /F: describeExposureD4\(/);
  assert.doesNotMatch(cli, /[^D4]checkGate\(RUN_DIR|describeExposure\(rd\(/);
  const d3 = parseManifest(fs.readFileSync(path.join(ROOT, "docs/freshness-001/D3-HASHES.txt"), "utf8"));
  const d4 = parseManifest(fs.readFileSync(path.join(ROOT, D4_MANIFEST), "utf8"));
  assert.equal(d4["scripts/lib/freshness-001-d3.mjs"], d3["scripts/lib/freshness-001-d3.mjs"], "D3's registered module is unchanged");
  assert.ok(d3["scripts/lib/freshness-001-d3.mjs"]);
  assert.ok(D3_CODE_FILES.includes("scripts/lib/freshness-001-d3.mjs"));
  const lock = path.join(tmp(), "STUDY.lock");
  fs.writeFileSync(lock, JSON.stringify({ pid: 999999, what: "a crashed run", at: "2026-12-13T10:00:00Z", token: "t" }));
  assert.throws(() => acquireLockD4(lock, { pid: 333 }), /restarted, crashed or lost power since then, do not delete it and start nothing: RUN-DAY\.md item 7 applies/);
});
