// Hermetic tests for search-displacement-001's spend custody and judge record. No network, no keys, no spend.
//   node --test scripts/test-search-displacement-001-custody.mjs
// Each CLI test copies the repository's script and data into a temp directory, replaces scripts/budget-preflight.mjs
// (the ledger) and scripts/lib/utility-v2-run.mjs (the HTTPS transport) with stand-ins that only write to a local
// events log, writes fake keys, and runs `--run` under a preload that fixes the clock at 2026-12-13T12:00Z and makes
// global fetch throw. Nothing in these tests can reach a provider or the shared ledger.
// The same file runs unchanged against commit 5581dd8 (before the fix) and the patched script (after).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = "scripts/search-displacement-001.mjs";
const YES = ["--run", "--operator-yes", "2026-12-13"];

// ── stand-ins ────────────────────────────────────────────────────────────────
// Ledger stand-in. In-process (the pre-fix script imports preflightSpend) and as a CLI (the fixed script spawns it,
// as Freshness 001 does). Behaviour comes from stub-mode.json: ledger "ok" (recorded), "not-recorded" (the write
// failed: preflightSpend returns recorded:false, the CLI exits 1, as the real file does).
const LEDGER_STUB = `import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const DIR = path.dirname(fileURLToPath(import.meta.url));
const mode = () => JSON.parse(fs.readFileSync(path.join(DIR, "stub-mode.json"), "utf8"));
const ev = (s) => fs.appendFileSync(mode().events, s + "\\n");
export async function preflightSpend({ estUsd }) { ev("reserve " + process.pid + " " + estUsd); return { recorded: mode().ledger !== "not-recorded", overridden: false }; }
if (process.argv[1] === fileURLToPath(import.meta.url)) { ev("reserve " + process.ppid + " " + process.argv[process.argv.indexOf("--reserve") + 1]); process.exit(mode().ledger === "not-recorded" ? 1 : 0); }
`;
// Transport stand-in. transport "fail400": every call is refused (HTTP 400, $0). "kill-first": the first call kills
// the process with SIGKILL while its hold is in flight. "judge-trunc": revisions succeed; judges answer X, except
// OpenAI's judge, whose X comes back cut at the output cap, and Google's, which fails both tries.
const TRANSPORT_STUB = `import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = () => JSON.parse(fs.readFileSync(path.join(DIR, "stub-mode.json"), "utf8"));
const usage = { prompt_tokens: 50, completion_tokens: 20 };
const over = { prompt_tokens: 50, completion_tokens: 5000000 }; // "overbill": billed far above any hold
export async function httpsTransport({ url, body }) {
  const m = mode(); fs.appendFileSync(m.events, "call " + process.pid + "\\n");
  if (m.transport === "kill-first") process.kill(process.pid, "SIGKILL");
  if (m.transport === "fail400") return { status: 400, json: null, text: "stub refuses" };
  const judge = JSON.stringify(body).includes("impartial evaluator");
  const host = new URL(url).hostname;
  const text = judge ? '{"overall":"X","surfaces_new":"X","calibration":"tie","reason":"stub"}' : "A revised answer from the stand-in.";
  if (host.includes("anthropic")) return { status: 200, json: { model: body.model + "-stub", content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 50, output_tokens: m.transport === "overbill" ? 5000000 : 20 } } };
  if (host.includes("googleapis")) { if (judge) return { status: 400, json: null, text: "stub refuses" }; return { status: 200, json: { modelVersion: "gemini-stub", candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 20 } } }; }
  const truncated = judge && host.includes("openai");
  return { status: 200, json: { model: body.model + "-stub", choices: [{ message: { content: text }, finish_reason: truncated ? "length" : "stop" }], usage: m.transport === "overbill" ? over : usage } };
}
`;
// Ledger listing stand-in (api/_blob.js), read-only: lists stub-mode.json's ledgerEntries under a prefix; "listFail"
// makes it throw, as an unreachable ledger would. Every listing is logged as "list <prefix>".
const BLOB_STUB = `import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = () => JSON.parse(fs.readFileSync(path.join(DIR, "scripts/stub-mode.json"), "utf8"));
export async function list({ prefix }) { const m = mode(); fs.appendFileSync(m.events, "list " + prefix + "\\n"); if (m.listFail) throw new Error("ledger unreachable (stub)");
  return { blobs: (m.ledgerEntries || []).filter((n) => n.startsWith(prefix)).map((pathname) => ({ pathname })), hasMore: false }; }
`;
const PRELOAD = `const RealDate = Date; const FIX = RealDate.parse("2026-12-13T12:00:00Z");
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [FIX])); } static now() { return FIX; } };
globalThis.fetch = async () => { throw new Error("network forbidden in this test"); };
`;

function tree() {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), "sd001-"));
  fs.cpSync(path.join(ROOT, "scripts"), path.join(t, "scripts"), { recursive: true });
  for (const d of ["docs/utility-v2", "docs/search-displacement-001", "analysis/utility-v2/run"]) fs.cpSync(path.join(ROOT, d), path.join(t, d), { recursive: true });
  fs.writeFileSync(path.join(t, "scripts/budget-preflight.mjs"), LEDGER_STUB);
  fs.writeFileSync(path.join(t, "scripts/lib/utility-v2-run.mjs"), TRANSPORT_STUB);
  fs.mkdirSync(path.join(t, "api"), { recursive: true }); fs.writeFileSync(path.join(t, "api/_blob.js"), BLOB_STUB);
  fs.writeFileSync(path.join(t, ".env.local"), ["ANTHROPIC_API_KEY=a", "OPENAI_API_KEY=o", "GEMINI_API_KEY=g", "XAI_API_KEY=x", "DEEPSEEK_API_KEY=d", "BLOB_READ_WRITE_TOKEN=b", "PRIVATE_BLOB_READ_WRITE_TOKEN=p"].join("\n") + "\n");
  fs.writeFileSync(path.join(t, "preload.mjs"), PRELOAD);
  fs.rmSync(path.join(t, "analysis/search-displacement-001"), { recursive: true, force: true });
  const events = path.join(t, "events.log"); fs.writeFileSync(events, "");
  const setMode = (m) => fs.writeFileSync(path.join(t, "scripts/stub-mode.json"), JSON.stringify({ ledger: "ok", transport: "fail400", events, ...m }));
  setMode({});
  const env = () => { const e = { ...process.env, NODE_OPTIONS: `--import=${pathToFileURL(path.join(t, "preload.mjs")).href}` }; delete e.I_ACCEPT_SPEND; return e; };
  const run = (args = YES) => spawnSync(process.execPath, [path.join(t, SCRIPT), ...args], { cwd: t, env: env(), encoding: "utf8", timeout: 120000 });
  const runAsync = (args = YES) => new Promise((res) => { const c = spawn(process.execPath, [path.join(t, SCRIPT), ...args], { cwd: t, env: env() }); let err = ""; c.stderr.on("data", (d) => (err += d)); c.on("exit", (status, signal) => res({ status, signal, stderr: err })); });
  const ev = () => fs.readFileSync(events, "utf8").split("\n").filter(Boolean);
  const count = (kind) => ev().filter((l) => l.startsWith(kind + " ")).length;
  const callers = () => new Set(ev().filter((l) => l.startsWith("call ")).map((l) => l.split(" ")[1])).size;
  const OUT = path.join(t, "analysis/search-displacement-001");
  return { t, OUT, setMode, run, runAsync, ev, count, callers };
}

// ── FAULT 1 (Dot, OMN-FP-1796585618762-a5b170c9): the $10 ceiling must hold for the study, not per process ─────────
test("FAULT 1a: two runs started at once make one ledger reservation, and only one sends model calls", async () => {
  const T = tree();
  const [a, b] = await Promise.all([T.runAsync(), T.runAsync()]);
  assert.equal(T.count("reserve"), 1, `ledger reservations: ${T.count("reserve")} (each process got its own $10)`);
  assert.equal(T.callers(), 1, `processes that sent model calls: ${T.callers()}`);
  assert.ok([a.status, b.status].includes(0), "one run completes");
});

test("FAULT 1b: a resumed run reuses the study's reservation instead of reserving another $10", () => {
  const T = tree();
  assert.equal(T.run().status, 0);
  assert.equal(T.run().status, 0);
  assert.equal(T.count("reserve"), 1, `ledger reservations after a run and a resume: ${T.count("reserve")}`);
});

test("FAULT 1c: a hold in flight when the process dies is still charged after restart", () => {
  const T = tree();
  T.setMode({ transport: "kill-first" });
  const first = T.run();
  assert.equal(first.signal, "SIGKILL", "the stand-in killed the first run mid-call");
  // An operator recovering after a crash: the dead process's lock (if any) is removed by hand, as its message says.
  const lock = path.join(T.OUT, "STUDY.lock");
  if (fs.existsSync(lock)) { const pid = JSON.parse(fs.readFileSync(lock, "utf8")).pid; assert.equal(spawnSync("kill", ["-0", String(pid)]).status, 1, "holder is dead"); fs.unlinkSync(lock); }
  T.setMode({ transport: "fail400" }); // every later call is refused at $0, so any spend left is the forgotten hold
  assert.equal(T.run().status, 0);
  const spend = JSON.parse(fs.readFileSync(path.join(T.OUT, "spend.json"), "utf8"));
  assert.ok(spend.spent_usd > 0, `spend after restart: $${spend.spent_usd} (the in-flight hold was forgotten)`);
});

test("FAULT 1d: a run that halted at the ceiling stays halted when restarted", () => {
  const T = tree();
  fs.mkdirSync(T.OUT, { recursive: true });
  fs.writeFileSync(path.join(T.OUT, "spend.json"), JSON.stringify({ ceiling_usd: 10, spent_usd: 1, calls: 0, no_usage: 0, halted: true, by_model: {} }));
  const r = T.run();
  assert.equal(T.count("call"), 0, `model calls after restarting a halted run: ${T.count("call")}`);
  assert.notEqual(r.status, 0);
});

// ── FAULT 2 (same footprint): a failed ledger write must stop the run, and stop the next start too ───────────────
test("FAULT 2: when the ledger write fails, no model is called, and a second start does not ask the ledger again", () => {
  const T = tree();
  T.setMode({ ledger: "not-recorded" });
  const first = T.run();
  assert.notEqual(first.status, 0, "the run must stop");
  assert.equal(T.count("call"), 0, `model calls after a failed ledger write: ${T.count("call")}`);
  T.setMode({ ledger: "ok" });
  const second = T.run();
  assert.notEqual(second.status, 0, "a second start must be refused until the first reservation is reconciled");
  assert.equal(T.count("reserve"), 1, `ledger requests across the two starts: ${T.count("reserve")}`);
  assert.equal(T.count("call"), 0);
});

// ── FAULT 3 (Dot, OMN-FP-1796585618717-a1f80d11): a truncated judge vote can count, invisibly ─────────────────────
// The registration does not say whether a parseable but truncated judge reply counts, and v2's rule (a parseable
// verdict counts) is kept. The test pins that the verdict is UNCHANGED and that the truncation is now on the record.
test("FAULT 3: a counted truncated judge vote is recorded per judge, per row and in the tallies; the verdict is unchanged", () => {
  const T = tree();
  T.setMode({ transport: "judge-trunc" });
  const r = T.run();
  assert.equal(r.status, 0, r.stderr.slice(-800));
  const rows = fs.readFileSync(path.join(T.OUT, "judgments.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(rows.length, 48 * 6);
  for (const row of rows) {
    // unchanged rule: two usable votes (one of them cut at the cap), both for X → status ok, X's arm wins
    assert.equal(row.status, "ok");
    const [A, B] = row.pair.split("-");
    assert.equal(row.verdict, row.a_is_x ? A : B);
    const openai = row.judges.find((j) => j.judge === "gpt-6.1-terra");
    assert.equal(openai.truncated, true, "the counted OpenAI vote is marked truncated");
    assert.equal(row.truncated_votes_counted, 1);
    assert.ok(openai.attempts?.[0]?.resolved, "provider-returned model id recorded for the judge call (registration §7)");
  }
  const a = spawnSync(process.execPath, [path.join(T.t, SCRIPT), "--analyse"], { cwd: T.t, encoding: "utf8" });
  const out = JSON.parse(a.stdout);
  assert.equal(out.tallies.opus["T-P"].decided_with_truncated_vote, 24);
  assert.equal(out.tallies.opus["T-P"].decided, 24, "decided count unchanged");
});

// ── the ported D4 rules (new module; no "before") ─────────────────────────────────────────────────────────────
test("custody: reconcile follows Freshness D4 revision 2's fixed rule (Grok Bot C1-C3; Dot)", async () => {
  const C = await import(pathToFileURL(path.join(ROOT, "scripts/lib/search-displacement-001-custody.mjs")).href);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "sd001r-"));
  const pend = path.join(d, "p.json"), led = path.join(d, "ledger.json"), log = path.join(d, "log.jsonl");
  const at = "2026-12-13T12:00:00.000Z", OWN = 10.000137, min = (m) => () => new Date(Date.parse(at) + m * 60_000);
  const name = (iso, usd, rand = "abc123") => `budget/spend/${iso.slice(0, 10)}/${iso.replace(/[:.]/g, "-")}__${rand}__${Math.round(usd * 1e6)}.json`;
  const put = (x = {}) => fs.writeFileSync(pend, JSON.stringify({ reserved_usd: 10, ledger_usd: OWN, at, ...x }));
  const rc = (names, now, o = {}) => C.reconcilePending({ pendingFile: pend, ledgerFile: led, logFile: log, now, writerRunning: o.writer || (() => false), listLedger: o.lister || (async () => names) });
  for (let i = 0; i < 100; i++) { const { nonce, ledger_usd } = C.newLedgerAmount(10, [10.000005]); assert.ok(nonce >= 1 && nonce <= 999 && nonce !== 5); assert.equal(Math.round(ledger_usd * 1e6), 10000000 + nonce); }
  // This attempt's own entry, even written late: reserved.
  put(); assert.equal((await rc([name("2026-12-13T12:20:00.000Z", OWN)], min(40))).decision, "reserved");
  assert.ok(fs.existsSync(led) && !fs.existsSync(pend)); assert.equal(JSON.parse(fs.readFileSync(led, "utf8")).ledger_usd, OWN);
  fs.unlinkSync(led);
  // C1: an entry of exactly $10 (another script's), or another attempt's amount, is not ours.
  put(); assert.equal((await rc([name("2026-12-13T12:00:01.000Z", 10), name("2026-12-13T12:00:02.000Z", 10.000138)], min(10))).decision, "stop");
  // Two entries with our amount: stop. Unreadable ledger: stop.
  assert.equal((await rc([name("2026-12-13T12:00:01.000Z", OWN), name("2026-12-13T12:02:00.000Z", OWN, "zz9")], min(40))).decision, "stop");
  assert.equal((await rc(null, min(40), { lister: async () => { throw new Error("down"); } })).decision, "stop");
  // C2: none visible: under 30 minutes, or a ledger writer still running, or unknown: stop. Then: not reserved.
  assert.equal((await rc([], min(29))).decision, "stop");
  assert.equal((await rc([], min(31), { writer: () => true })).decision, "stop");
  assert.equal((await rc([], min(31), { writer: () => null })).decision, "stop");
  assert.ok(fs.existsSync(pend));
  assert.equal((await rc([], min(31))).decision, "not-reserved"); assert.ok(!fs.existsSync(pend));
  // C3 (this study keeps one record): a ledger.json that names this attempt → already recorded; another one → stop.
  put(); fs.writeFileSync(led, JSON.stringify({ reserved_usd: 10, ledger_usd: OWN, at }));
  assert.equal((await rc([], min(10), { lister: async () => { throw new Error("must not read"); } })).decision, "already-recorded");
  put({ ledger_usd: 10.000222 }); assert.equal((await rc([], min(10))).decision, "stop");
  // A pending record without a ledger amount (older script): stop.
  fs.unlinkSync(led); fs.writeFileSync(pend, JSON.stringify({ reserved_usd: 10, at })); assert.equal((await rc([], min(40))).decision, "stop");
  assert.ok(C.usedLedgerAmounts(log).includes(OWN), "the attempt's amount is logged, so it is never reused");
});

test("custody: a killed or failed ledger child keeps the pending record; only exit 0 counts", async () => {
  const C = await import(pathToFileURL(path.join(ROOT, "scripts/lib/search-displacement-001-custody.mjs")).href);
  for (const r of [{ status: 1 }, { status: null, signal: "SIGKILL" }, { status: null, error: new Error("spawn failed") }]) {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "sd001p-")), pend = path.join(d, "p.json");
    let recorded = false;
    const out = C.reserveWithPending(pend, { reserved_usd: 10, ledger_usd: 10.000137, at: new Date().toISOString() }, () => r, () => (recorded = true));
    assert.equal(out.ok, false); assert.equal(recorded, false); assert.ok(fs.existsSync(pend));
    assert.match(C.checkPendingReservation(pend), /Refused/);
  }
});

test("custody: the journal charges unsettled holds once, at their reserved amount", async () => {
  const C = await import(pathToFileURL(path.join(ROOT, "scripts/lib/search-displacement-001-custody.mjs")).href);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sd001j-")), "j.jsonl");
  const j = C.openJournal(f);
  const h1 = j.hold(0.5, "m"); j.hold(0.25, "m"); j.settle(h1, 0.1);
  fs.appendFileSync(f, '{"t":"hold","id":"torn'); // a torn last line
  const r1 = C.restoreCustody({ journalFile: f, prior: { spent_usd: 0.1, halted: false } });
  assert.equal(+r1.spentUsd.toFixed(6), 0.35); assert.equal(r1.orphans.length, 1);
  const r2 = C.restoreCustody({ journalFile: f, prior: { spent_usd: 0.1, halted: true } });
  assert.equal(+r2.spentUsd.toFixed(6), 0.35, "charged once, not twice"); assert.equal(r2.orphans.length, 0); assert.equal(r2.halted, true);
});

// ── revision 3 (DEVIATIONS 3): Grok Bot's K2-K4 (OMN-FP-1796596255814-92b54901); Cleo's and Dot's --reconcile faults ──
test("K2: a call billed above its hold halts the run, the overrun is recorded, and a restart stays halted", () => {
  const T = tree();
  T.setMode({ transport: "overbill" });
  const r = T.run();
  assert.notEqual(r.status, 0, "the run stops");
  assert.match(r.stderr, /HALT: .* billed \$[\d.]+ against a hold of/);
  const spend = JSON.parse(fs.readFileSync(path.join(T.OUT, "spend.json"), "utf8"));
  assert.equal(spend.halted, true); assert.ok(spend.overruns.length >= 1, "overrun kept in spend.json");
  assert.ok(fs.readFileSync(path.join(T.OUT, "spend-journal.jsonl"), "utf8").includes('"t":"overrun"'), "and in the journal");
  const calls = T.count("call");
  T.setMode({ transport: "fail400" });
  assert.notEqual(T.run().status, 0);
  assert.equal(T.count("call"), calls, "no call after restarting an overrun-halted run");
});

test("K3: a pair whose revision failed gets one blocked-by-revision row; every expected pair has exactly one status", () => {
  const T = tree(); // fail400: every revision fails, so every pair is blocked
  assert.equal(T.run().status, 0);
  const rows = fs.readFileSync(path.join(T.OUT, "judgments.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(rows.length, 48 * 6);
  assert.equal(new Set(rows.map((r) => `${r.qid}|${r.model_id}|${r.pair}`)).size, 48 * 6, "one row per pair key");
  for (const r of rows) { assert.equal(r.status, "failed"); assert.equal(r.reason, "blocked-by-revision"); assert.equal(r.failed_revisions.length, 2); }
  assert.equal(T.run().status, 0); // a resume writes nothing new
  assert.equal(fs.readFileSync(path.join(T.OUT, "judgments.jsonl"), "utf8").split("\n").filter(Boolean).length, 48 * 6);
  const a = JSON.parse(spawnSync(process.execPath, [path.join(T.t, SCRIPT), "--analyse"], { cwd: T.t, encoding: "utf8" }).stdout);
  assert.equal(a.tallies.opus["T-P"].failed, 24, "blocked pairs count as failed, as v2 counts a pair with no verdict");
  assert.equal(a.tallies.opus["T-P"].decided, 0);
});

test("K4: with ledger.json missing, an earlier reservation of this study's kind on the ledger refuses a new one", () => {
  const name = (iso, micros) => `budget/spend/${iso.slice(0, 10)}/${iso.replace(/[:.]/g, "-")}__abc123__${micros}.json`;
  // An earlier attempt's entry ($10.000555), and the study folder is gone: refused, nothing reserved or sent.
  let T = tree();
  T.setMode({ ledgerEntries: [name("2026-12-13T09:00:00.000Z", 10000555)] });
  let r = T.run();
  assert.notEqual(r.status, 0); assert.match(r.stderr, /already holds 1 reservation\(s\) of this study's kind.*is missing/s);
  assert.equal(T.count("reserve"), 0); assert.equal(T.count("call"), 0);
  // The ledger cannot be read: refused too (fails closed).
  T = tree(); T.setMode({ listFail: true });
  r = T.run(); assert.notEqual(r.status, 0); assert.match(r.stderr, /could not be read to check/); assert.equal(T.count("reserve"), 0);
  // Entries of other kinds ($10 exactly, Freshness's $30.000137, a cent amount) do not count: the run reserves once.
  T = tree(); T.setMode({ ledgerEntries: [name("2026-12-13T09:00:00.000Z", 10000000), name("2026-12-13T09:01:00.000Z", 30000137), name("2026-12-13T09:02:00.000Z", 10010000)] });
  assert.equal(T.run().status, 0); assert.equal(T.count("reserve"), 1);
  // A resume (ledger.json present) does not list the ledger again.
  const lists = T.count("list");
  assert.equal(T.run().status, 0); assert.equal(T.count("list"), lists); assert.equal(T.count("reserve"), 1);
});

test("custody revision 3: no clock bound on the match; a writer is looked for before the read; none and errors are logged", async () => {
  const C = await import(pathToFileURL(path.join(ROOT, "scripts/lib/search-displacement-001-custody.mjs")).href);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "sd001r3-"));
  const pend = path.join(d, "p.json"), led = path.join(d, "ledger.json"), log = path.join(d, "log.jsonl");
  const at = "2026-12-13T00:03:00.000Z", OWN = 10.000137, min = (m) => () => new Date(Date.parse(at) + m * 60_000);
  const name = (iso, usd) => `budget/spend/${iso.slice(0, 10)}/${iso.replace(/[:.]/g, "-")}__abc123__${Math.round(usd * 1e6)}.json`;
  const put = () => fs.writeFileSync(pend, JSON.stringify({ reserved_usd: 10, ledger_usd: OWN, at }));
  // Cleo: the ledger's clock is 10 minutes behind, so the entry is stamped on the previous UTC day. Found.
  put(); let asked;
  let r = await C.reconcilePending({ pendingFile: pend, ledgerFile: led, logFile: log, now: min(40), writerRunning: () => false, listLedger: async (days) => { asked = days; return [name("2026-12-12T23:53:00.000Z", OWN)]; } });
  assert.deepEqual(asked, ["2026-12-12", "2026-12-13", "2026-12-14"]); assert.equal(r.decision, "reserved"); fs.unlinkSync(led); // revision 4: one day past now
  // Dot: an empty read taken while a writer ran, which then exits before the after-read look: stop, file kept.
  put(); const seq = (...v) => { let i = 0; return () => v[i++]; };
  r = await C.reconcilePending({ pendingFile: pend, ledgerFile: led, logFile: log, now: min(40), writerRunning: seq(true, false), listLedger: async () => [] });
  assert.equal(r.decision, "stop"); assert.ok(fs.existsSync(pend));
  r = await C.reconcilePending({ pendingFile: pend, ledgerFile: led, logFile: log, now: min(40), writerRunning: seq(false, false), listLedger: async () => [] });
  assert.equal(r.decision, "not-reserved");
  r = await C.reconcilePending({ pendingFile: pend, ledgerFile: led, logFile: log, now: min(41), listLedger: async () => [] });
  assert.equal(r.decision, "none");
  put();
  r = await C.reconcilePending({ pendingFile: pend, ledgerFile: led, logFile: log, now: min(42), writerRunning: () => { throw new Error("boom"); }, listLedger: async () => [] });
  assert.equal(r.decision, "stop"); assert.equal(r.error, true); assert.ok(fs.existsSync(pend));
  assert.deepEqual(fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l).decision), ["reserved", "stop", "not-reserved", "none", "stop"]);
  assert.deepEqual(C.findStudyEntries([name("2026-12-13T01:00:00.000Z", 10), name("2026-12-13T01:00:00.000Z", 10.000999), name("2026-12-13T01:00:01.000Z", 10.001), name("2026-12-13T01:00:02.000Z", 30.000137)], 10).map((x) => x.micros), [10000999]);
});

// ── DEVIATIONS 5 (Dot, OMN-FP-1796606218808-0552cd9b) ───────────────────────────────────────────────────────────────
test("DEVIATIONS 5a: an overrun in the journal halts a restart even when spend.json was saved before it (Dot's crash fixture)", () => {
  for (const withEvent of [true, false]) {
    const T = tree();
    fs.mkdirSync(T.OUT, { recursive: true });
    // A crash after the journal lines were fsynced but before spend.json was rewritten: spend.json still says not halted.
    const id = "999-1-0";
    const lines = [{ t: "hold", id, usd: 0.10, model: "fixture", at: "2026-12-13T12:00:00.000Z" },
      { t: "settle", id, usd: 0.20, outcome: "ok", at: "2026-12-13T12:00:01.000Z" }];
    if (withEvent) lines.push({ t: "overrun", id, model: "fixture", hold_usd: 0.10, billed_usd: 0.20, at: "2026-12-13T12:00:01.000Z" });
    fs.writeFileSync(path.join(T.OUT, "spend-journal.jsonl"), lines.map((o) => JSON.stringify(o)).join("\n") + "\n");
    fs.writeFileSync(path.join(T.OUT, "spend.json"), JSON.stringify({ ceiling_usd: 10, spent_usd: 0, calls: 0, no_usage: 0, halted: false, by_model: {} }));
    T.setMode({ transport: "fail400" });
    const r = T.run();
    assert.equal(T.count("call"), 0, `model calls after restarting (overrun event written: ${withEvent}): ${T.count("call")}`);
    assert.notEqual(r.status, 0, `the restart stops (overrun event written: ${withEvent})`);
  }
});

test("DEVIATIONS 5b: restoreCustody reads overruns from the journal; an ordinary settlement is not one", async () => {
  const C = await import(pathToFileURL(path.join(ROOT, "scripts/lib/search-displacement-001-custody.mjs")).href);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "sd001d5-"));
  const jf = path.join(d, "j.jsonl");
  fs.writeFileSync(jf, [{ t: "hold", id: "a", usd: 0.1, model: "m" }, { t: "settle", id: "a", usd: 0.05 }, { t: "hold", id: "b", usd: 0.1, model: "m" }, { t: "settle", id: "b", usd: 0.1 }].map((o) => JSON.stringify(o)).join("\n") + "\n");
  let c = C.restoreCustody({ journalFile: jf, prior: { spent_usd: 0, halted: false } });
  assert.equal(c.halted, false); assert.equal(c.overruns.length, 0);
  fs.appendFileSync(jf, JSON.stringify({ t: "hold", id: "c", usd: 0.1, model: "m" }) + "\n" + JSON.stringify({ t: "settle", id: "c", usd: 0.3 }) + "\n");
  c = C.restoreCustody({ journalFile: jf, prior: { spent_usd: 0, halted: false } });
  assert.equal(c.halted, true); assert.equal(c.overruns.length, 1); assert.equal(c.overruns[0].source, "settle-above-hold");
  assert.equal(C.restoreCustody({ journalFile: path.join(d, "none.jsonl"), prior: { halted: true } }).halted, true, "a saved halt stays a halt");
  fs.rmSync(d, { recursive: true, force: true });
});

test("custody revision 4: a write stamped just past midnight UTC is listed; a day change during the check stops", async () => {
  const C = await import(pathToFileURL(path.join(ROOT, "scripts/lib/search-displacement-001-custody.mjs")).href);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "sd001r4-"));
  const pend = path.join(d, "p.json"), led = path.join(d, "ledger.json"), log = path.join(d, "log.jsonl");
  const put = () => fs.writeFileSync(pend, JSON.stringify({ reserved_usd: 10, ledger_usd: 10.000137, at: "2026-12-13T23:00:00.000Z" }));
  const KEY = "budget/spend/2026-12-14/2026-12-14T00-00-00-000Z__abcdef__10000137.json";
  // Dot's replay: now reads 23:59:59.999; an orphan writer commits a Dec 14 entry during the first look; then 00:00:00.001.
  put(); let clock = Date.parse("2026-12-13T23:59:59.999Z"), committed = false, asked;
  let r = await C.reconcilePending({ pendingFile: pend, ledgerFile: led, logFile: log, now: () => new Date(clock),
    writerRunning: () => { if (!committed) { committed = true; clock = Date.parse("2026-12-14T00:00:00.001Z"); } return false; },
    listLedger: async (days) => { asked = days; return committed && days.includes("2026-12-14") ? [KEY] : []; } });
  assert.ok(asked.includes("2026-12-14"), asked.join(",")); assert.equal(r.decision, "reserved", r.message);
  fs.unlinkSync(led);
  // The UTC day moves past every listed day before the last look: stop, pending kept.
  put(); clock = Date.parse("2026-12-13T23:59:59.000Z"); let looks = 0;
  r = await C.reconcilePending({ pendingFile: pend, ledgerFile: led, logFile: log, now: () => new Date(clock),
    writerRunning: () => { looks++; if (looks === 2) clock = Date.parse("2026-12-15T00:00:01.000Z"); return false; }, listLedger: async () => [] });
  assert.equal(r.decision, "stop", r.message); assert.match(r.message, /UTC day changed/); assert.ok(fs.existsSync(pend));
  fs.rmSync(d, { recursive: true, force: true });
});
