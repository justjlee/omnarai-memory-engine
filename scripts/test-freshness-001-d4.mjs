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
import { checkCodeFiles, parseManifest } from "./lib/freshness-001-d3.mjs";
import { D4_CODE_FILES, D4_MANIFEST, acquireLockD4, checkPendingReservation, reserveWithPending, runDaysD4, d4RunDaysLine } from "./lib/freshness-001-d4.mjs";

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
function writePreload(dir) {
  const f = path.join(dir, "preload.mjs");
  fs.writeFileSync(f, `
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
    while (RealDate.now() - t0 < 8000) {
      const lines = fs.readFileSync(LOG, "utf8").trim().split("\\n");
      const started = lines.filter((l) => l.startsWith("start ")).map((l) => l.split(" ")[1]).filter((p) => p !== String(process.pid));
      const exited = new Set(lines.filter((l) => l.startsWith("exit ")).map((l) => l.split(" ")[1]));
      if (started.length && started.every((p) => exited.has(p))) break;
      sleep(50);
    }
    return { status: 0 };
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
  fs.writeFileSync(lock, "");
  assert.throws(() => acquireLockD4(lock, { pid: 333 }), /owner whose record cannot be read/);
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
  assert.match(reservations[0], /--reserve 30 --label freshness-001 study \(ceiling \$30\)/);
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
  const out = reserveWithPending(pending, { reserved_usd: 30, at: "x", run_dir: "r" }, () => { assert.ok(fs.existsSync(pending)); return "ok"; });
  assert.equal(out, "ok"); assert.ok(!fs.existsSync(pending));
  // Refused by the ledger: nothing will be spent, so the record is removed before stopping.
  assert.throws(() => reserveWithPending(pending, { reserved_usd: 30 }, ({ refused }) => { refused(); throw new Error("exit 1"); }), /exit 1/);
  assert.ok(!fs.existsSync(pending));
  // The process dies between asking and recording: the record stays and the next start is refused.
  assert.throws(() => reserveWithPending(pending, { reserved_usd: 30, at: "2026-12-13T12:00:00Z", run_dir: "/r/runA" }, () => { throw new Error("killed"); }));
  assert.match(checkPendingReservation(pending), /started at 2026-12-13T12:00:00Z for run directory \/r\/runA \(\$30\).*never recorded.*Do not retry blindly/s);
  assert.throws(() => reserveWithPending(pending, {}, () => "second"), /EEXIST/, "a second attempt cannot overwrite it");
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
