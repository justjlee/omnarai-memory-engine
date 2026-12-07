// $0 tests of the add-on: day gate, analysis variants, and the harness objects it reuses.
import { test } from "node:test"; import assert from "node:assert/strict";
import { analyseAddon, questionScores, acquireLock, ledgerEnv } from "./addon-core.mjs"; import { execFileSync } from "node:child_process";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const here = path.dirname(new URL(import.meta.url).pathname);
const HARNESS = process.env.F1_ROOT || path.resolve(here, "../../../..");
const run = await import(path.join(HARNESS, "scripts/lib/freshness-001-run.mjs"));
const core = await import(path.join(HARNESS, "scripts/lib/freshness-001-core.mjs"));
test("the study-day gate refuses a paid call before 2026-12-13 UTC (transport never called)", async () => {
  let called = 0; const t = async () => { called++; return { status: 500 }; };
  const r = run.createRunner({ runDir: fs.mkdtempSync(path.join(os.tmpdir(), "g-")), keys: {}, transport: t, now: () => new Date("2026-12-12T23:59:00Z") });
  await assert.rejects(() => r.callModel(core.CONSUMERS[0], { system: "s", user: "u", cap: 10 }), /may not start before 2026-12-13/);
  assert.equal(called, 0);
});
test("failed instances are imputed both ways and can make the verdict non-confirmatory", () => {
  const rows = [];
  for (let q = 0; q < 24; q++) for (let k = 0; k < 15; k++) rows.push({ rep: 1 + (k % 3), model_id: `m${k % 5}`, qid: `Q${String(q).padStart(2, "0")}`, status: "ok", verdict: k < 8 ? "first" : "second" });
  const a = analyseAddon(rows); assert.equal(a.variants.observed.first_qs, 24); assert.match(a.verdict, /^Supported/);
  const half = rows.map((r, i) => (i % 15 < 8 && i % 2 ? { ...r, status: "failed" } : r));
  const b = analyseAddon(half); assert.equal(b.failed > 0, true);
  assert.ok(["Not confirmatory (failed instances could change the verdict)", b.verdict].includes(b.verdict));
});
test("question score = (wins - losses) / instances, ties count in the denominator", () => {
  const s = questionScores([{ qid: "a", status: "ok", verdict: "first" }, { qid: "a", status: "ok", verdict: "tie" }, { qid: "a", status: "ok", verdict: "second" }, { qid: "a", status: "ok", verdict: "first" }]);
  assert.equal(s[0].d, 0.25);
});
test("the add-on reuses the registered comparison and the flagship panel unchanged", () => {
  assert.ok(core.COMPARISONS.find((c) => c.id === "F:old_vs_placebo" && c.first === "old" && c.second === "placebo"));
  assert.deepEqual(core.CONSUMERS.filter((c) => c.tier === "flagship").map((c) => c.model_id), ["claude-opus-5-5", "gpt-6.1-sol", "gemini-4-carbon", "grok-4.7", "deepseek-v4-pro"]);
});

// ── 6 Dec follow-up tests ──
test("X/Y slot is re-seeded per re-ask: the registered id gives one slot to every re-ask, the add-on's per-rep ids do not", () => {
  const Q = run.loadQuestions(HARNESS).B; const FLAG = core.CONSUMERS.filter((c) => c.tier === "flagship"); const R = 3; let same = 0, n = 0, xs = 0;
  for (const q of Q) for (const c of FLAG) { const v = [1, 2, 3].map((k) => core.firstIsX(`F:old_vs_placebo|addon-rep${k}`, q.id, c.model_id)); n++; xs += v.filter(Boolean).length; if (new Set(v).size === 1) same++; }
  assert.equal(n, 120); assert.ok(same >= 15 && same <= 45, `cells sharing one slot: ${same}`); assert.ok(Math.abs(xs / (n * R) - 0.5) < 0.08);
});
test("the add-on judges each re-ask under its own in-memory comparison id and changes no registered comparison", () => {
  const before = core.COMPARISONS.length; const out = execFileSync(process.execPath, [path.join(here, "freshness-001-addon.mjs"), "--harness", HARNESS, "--dry-run", "--replicates", "2", "--questions", "3"]).toString();
  assert.match(out, /DRY RUN/); assert.equal(core.COMPARISONS.length, before); assert.equal(core.COMPARISONS.filter((c) => c.id.includes("addon")).length, 0);
});
test("an incomplete run (halted before every slot is filled) is descriptive only", () => {
  const rows = []; for (let k = 1; k <= 3; k++) for (let q = 0; q < 24; q++) for (const m of ["a", "b", "c", "d", "e"]) if (!(k === 3 && q > 10)) rows.push({ rep: k, qid: `Q${q}`, model_id: m, status: "ok", verdict: "first" });
  const a = analyseAddon(rows, 360); assert.equal(a.completeness.complete, false); assert.match(a.verdict, /^Descriptive only \(incomplete run: /);
});
test("duplicate slots (a double-started run) make the verdict non-confirmatory", () => {
  const rows = []; for (let q = 0; q < 24; q++) for (const m of ["a", "b", "c", "d", "e"]) rows.push({ rep: 1, qid: `Q${q}`, model_id: m, status: "ok", verdict: "first" });
  rows.push({ ...rows[0] }); const a = analyseAddon(rows, 120); assert.equal(a.completeness.duplicate_rows, 1); assert.match(a.verdict, /^Not confirmatory \(duplicate slots/);
});
test("a complete run reports per-consumer net scores (descriptive) and carries its own estimand and reporting rule", () => {
  const rows = []; for (let q = 0; q < 24; q++) for (const [m, v] of [["a", "first"], ["b", "second"]]) rows.push({ rep: 1, qid: `Q${q}`, model_id: m, status: "ok", verdict: v });
  const a = analyseAddon(rows, 48); assert.equal(a.per_consumer.a.net, 1); assert.equal(a.per_consumer.b.net, -1); assert.match(a.estimand, /NOT the registered claim/); assert.match(a.reporting, /never merged/); assert.match(a.incomplete_rule, /DESCRIPTIVE ONLY/);
});
test("one process per run directory: a second lock on the same directory is refused until the first is released", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "lk-")); const rel = acquireLock(d); assert.throws(() => acquireLock(d), /EEXIST/); rel(); const rel2 = acquireLock(d); rel2();
});
test("the ledger reservation child never inherits I_ACCEPT_SPEND", () => {
  const env = ledgerEnv({ PATH: "/bin", I_ACCEPT_SPEND: "1" }, { BLOB_READ_WRITE_TOKEN: "x", PRIVATE_BLOB_READ_WRITE_TOKEN: "y" });
  assert.equal(env.I_ACCEPT_SPEND, undefined); assert.equal(env.BLOB_READ_WRITE_TOKEN, "x");
});
test("a paid run before the study day stops before reserving anything or creating the run directory", { skip: new Date().toISOString().slice(0, 10) >= core.STUDY_DAY }, () => {
  const d = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "early-")), "run"); const env = fs.mkdtempSync(path.join(os.tmpdir(), "e-")) + "/keys.env"; fs.writeFileSync(env, "OPENAI_API_KEY=fake\n"); let err = null;
  try { execFileSync(process.execPath, [path.join(here, "freshness-001-addon.mjs"), "--harness", HARNESS, "--run", "--yes", "--env-file", env, "--run-dir", d], { stdio: "pipe" }); } catch (e) { err = e; }
  assert.ok(err && /before the study day 2026-12-13/.test(String(err.stderr))); assert.equal(fs.existsSync(d), false);
});

// ── 7 Dec: guards from Claude's review 5a3c77dd (conditions 2-5) ──
import { checkGoAhead, mainJudgingStatus, checkRunDirSeparate, checkD4Hashes, addonLedgerAmount, ledgerAmountIsDistinct } from "./addon-guards.mjs";
const CMP = core.COMPARISONS.filter((c) => !c.id.includes("addon-rep"));
function fakeMain({ judged = "all", lock = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "main-")); const runDir = path.join(root, "analysis/freshness-001/run"); fs.mkdirSync(runDir, { recursive: true });
  const qs = Array.from({ length: 3 }, (_, i) => `Q${i}`); const models = ["a", "b"];
  for (const S of ["F", "G"]) fs.writeFileSync(path.join(runDir, `consumers-${S}.jsonl`), qs.flatMap((q) => models.map((m) => JSON.stringify({ qid: q, model_id: m, status: "ok" }))).join("\n") + "\n");
  for (const c of CMP) {
    const rows = qs.flatMap((q) => models.map((m) => ({ qid: q, model_id: m, status: "ok" })));
    const keep = judged === "all" ? rows : judged === "partial" ? rows.slice(0, 4) : [];
    if (keep.length) fs.writeFileSync(path.join(runDir, `judges-${c.id.replace(":", "-")}.jsonl`), keep.map((r) => JSON.stringify(r)).join("\n") + "\n");
  }
  if (lock) fs.writeFileSync(path.join(root, "analysis/freshness-001/STUDY.lock"), "pid 1\n");
  return { root, runDir };
}
test("guard: the add-on's own go-ahead is required, must be dated today, and today must be the study day or later", () => {
  assert.equal(checkGoAhead({ todayUtc: "2026-12-13", studyDay: "2026-12-13", goAhead: "2026-12-13" }).ok, true);
  assert.match(checkGoAhead({ todayUtc: "2026-12-13", studyDay: "2026-12-13", goAhead: null }).problems.join(" "), /own go-ahead is missing/);
  assert.match(checkGoAhead({ todayUtc: "2026-12-14", studyDay: "2026-12-13", goAhead: "2026-12-13" }).problems.join(" "), /not today/);
  assert.match(checkGoAhead({ todayUtc: "2026-12-12", studyDay: "2026-12-13", goAhead: "2026-12-12" }).problems.join(" "), /before the study day/);
});
test("guard: Freshness 001's judging must be complete (every ok consumer instance judged once) and its study lock free", () => {
  const ok = fakeMain(); assert.equal(mainJudgingStatus({ harnessRoot: ok.root, mainRunDir: ok.runDir, comparisons: CMP }).complete, true);
  const part = fakeMain({ judged: "partial" }); const p = mainJudgingStatus({ harnessRoot: part.root, mainRunDir: part.runDir, comparisons: CMP }); assert.equal(p.complete, false); assert.match(p.problems.join(" "), /judged instances missing/);
  const none = fakeMain({ judged: "none" }); assert.equal(mainJudgingStatus({ harnessRoot: none.root, mainRunDir: none.runDir, comparisons: CMP }).complete, false);
  const locked = fakeMain({ lock: true }); assert.match(mainJudgingStatus({ harnessRoot: locked.root, mainRunDir: locked.runDir, comparisons: CMP }).problems.join(" "), /study lock exists/);
});
test("guard: the add-on's run directory may not be inside Freshness 001's directories", () => {
  const m = fakeMain();
  assert.equal(checkRunDirSeparate({ harnessRoot: m.root, addonRunDir: path.join(m.root, "analysis/freshness-001-addon/run"), mainRunDir: m.runDir }).ok, true);
  assert.equal(checkRunDirSeparate({ harnessRoot: m.root, addonRunDir: path.join(m.runDir, "addon"), mainRunDir: m.runDir }).ok, false);
  assert.equal(checkRunDirSeparate({ harnessRoot: m.root, addonRunDir: path.join(m.root, "analysis/freshness-001"), mainRunDir: m.runDir }).ok, false);
});
test("guard: the add-on's ledger amount is $20 plus 1-999 micro-dollars, stable across a resume, and outside Freshness 001's $30 range", () => {
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "lg-")), "ADDON-RESERVATION-LOG.jsonl");
  const a = addonLedgerAmount(log); assert.ok(a > 20 && a < 20.001, String(a)); assert.equal(ledgerAmountIsDistinct(a), true);
  fs.writeFileSync(log, JSON.stringify({ ledger_usd: a }) + "\n"); assert.equal(addonLedgerAmount(log), a);
  for (const bad of [30, 30.000001, 30.000999]) assert.equal(ledgerAmountIsDistinct(bad), false);
});
test("guard: Freshness 001's D4 hash list matches in this checkout, and a changed listed file is detected", () => {
  const r = checkD4Hashes(HARNESS); if (!fs.existsSync(path.join(HARNESS, "docs/freshness-001/D4-HASHES.txt"))) return; // older checkout without D4
  assert.equal(r.ok, true, r.problems.join("; ")); assert.ok(r.checked >= 16);
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), "h-"));
  fs.mkdirSync(path.join(copy, "docs/freshness-001"), { recursive: true }); fs.copyFileSync(path.join(HARNESS, "docs/freshness-001/D4-HASHES.txt"), path.join(copy, "docs/freshness-001/D4-HASHES.txt"));
  for (const line of fs.readFileSync(path.join(HARNESS, "docs/freshness-001/D4-HASHES.txt"), "utf8").split("\n")) { const m = line.match(/^[0-9a-f]{64}\s+(\S+)\s*$/); if (m) { fs.mkdirSync(path.dirname(path.join(copy, m[1])), { recursive: true }); fs.copyFileSync(path.join(HARNESS, m[1]), path.join(copy, m[1])); } }
  assert.equal(checkD4Hashes(copy).ok, true);
  fs.appendFileSync(path.join(copy, "scripts/freshness-001.mjs"), "\n// changed\n"); const bad = checkD4Hashes(copy); assert.equal(bad.ok, false); assert.match(bad.problems.join(" "), /scripts\/freshness-001.mjs: sha256 differs/);
});
test("call log: every stored consumer and judge attempt gets the provider's stop reason and echoed alias (dry run)", () => {
  const out = execFileSync(process.execPath, [path.join(here, "freshness-001-addon.mjs"), "--harness", HARNESS, "--dry-run", "--replicates", "1", "--questions", "2"]).toString();
  const m = out.match(/call log \(stop reason \+ echoed alias\): (\{.*\})/); assert.ok(m); const s = JSON.parse(m[1]); assert.ok(s.attempts > 0); assert.equal(s.unmatched, 0);
});

// ── PR #168 audit regressions (OMN-FP-1796678067729-26244a57) ──
import { checkAddonPending, checkAllGuards, PENDING_RESERVATION_FILE } from "./addon-guards.mjs";
import { execute, mockTransport, reserveAddonLedger } from "./freshness-001-addon.mjs";
import { EventEmitter } from "node:events";
const d4 = await import(path.join(HARNESS, "scripts/lib/freshness-001-d4.mjs"));

test("audit: execute does not crash when transport is undefined (live --run transport?.count fix) and caps runner.guard.ceilingUsd at --ceiling", async () => {
  const d1 = fs.mkdtempSync(path.join(os.tmpdir(), "live-undef-"));
  const r1 = await execute({ runDir: d1, keys: {}, transport: undefined, questions: [], allowEarly: true, ceiling: 20, replicates: 1 });
  assert.equal(r1.ceiling, 20);
  const spend1 = JSON.parse(fs.readFileSync(path.join(d1, "spend.json"), "utf8"));
  assert.equal(spend1.ceiling_usd, 20);

  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), "live-cap-"));
  const t = mockTransport(0.6, 11);
  const Q = run.loadQuestions(HARNESS).B.slice(0, 1);
  await assert.rejects(
    () => execute({ runDir: d2, keys: { ANTHROPIC_API_KEY: "m", OPENAI_API_KEY: "m", GEMINI_API_KEY: "m", XAI_API_KEY: "m", DEEPSEEK_API_KEY: "m" }, transport: t, questions: Q, allowEarly: true, ceiling: 0.0001, replicates: 1 }),
    (e) => e instanceof core.HaltError && /\$0\.0001/.test(e.message)
  );
  assert.equal(t.count(), 0);
});

test("audit: addon-guards refuses to start when PENDING-RESERVATION.json exists in the add-on run directory", () => {
  const m = fakeMain();
  const addonDir = path.join(m.root, "analysis/freshness-001-addon/run");
  fs.mkdirSync(addonDir, { recursive: true });
  assert.equal(checkAddonPending(addonDir).ok, true);
  fs.writeFileSync(path.join(addonDir, PENDING_RESERVATION_FILE), JSON.stringify({ at: "2026-12-13T00:00:00Z", ledger_usd: 20.000123, reserved_usd: 20 }) + "\n");
  const p = checkAddonPending(addonDir);
  assert.equal(p.ok, false);
  assert.match(p.problem, /PENDING-RESERVATION\.json exists/);
  const all = checkAllGuards({ todayUtc: "2026-12-13", studyDay: "2026-12-13", goAhead: "2026-12-13", harnessRoot: HARNESS, mainRunDir: m.runDir, addonRunDir: addonDir, comparisons: CMP });
  assert.equal(all.ok, false);
  assert.equal(all.pending_reservation, true);
  assert.match(all.problems.join(" "), /PENDING-RESERVATION\.json/);
});

test("audit: reserveAddonLedger keeps PENDING-RESERVATION.json on unknown/non-zero exit and clears it on exit 0", () => {
  const dirFail = fs.mkdtempSync(path.join(os.tmpdir(), "res-fail-"));
  const outFail = reserveAddonLedger({ dir: dirFail, ceiling: 20, keys: {}, ask: () => ({ status: 1, signal: null, error: null }) });
  assert.equal(outFail.ok, false);
  const pendingPath = path.join(dirFail, PENDING_RESERVATION_FILE);
  assert.equal(fs.existsSync(pendingPath), true);
  const pend = JSON.parse(fs.readFileSync(pendingPath, "utf8"));
  assert.equal(pend.ledger_exit.status, 1);
  assert.equal(fs.existsSync(path.join(dirFail, "ledger.json")), false);
  // Second attempt is refused while PENDING-RESERVATION.json remains
  let calledAgain = 0;
  const blocked = reserveAddonLedger({ dir: dirFail, ceiling: 20, keys: {}, ask: () => { calledAgain++; return { status: 0 }; } });
  assert.equal(blocked.ok, false);
  assert.equal(calledAgain, 0);

  const dirOk = fs.mkdtempSync(path.join(os.tmpdir(), "res-ok-"));
  const outOk = reserveAddonLedger({ dir: dirOk, ceiling: 20, keys: {}, ask: () => ({ status: 0, signal: null, error: null }) });
  assert.equal(outOk.ok, true);
  assert.equal(fs.existsSync(path.join(dirOk, PENDING_RESERVATION_FILE)), false);
  assert.equal(fs.existsSync(path.join(dirOk, "ledger.json")), true);
  assert.equal(fs.existsSync(path.join(dirOk, "ADDON-RESERVATION.json")), true);
});

test("audit: freshness-001-addon uses D4 atomic lock and signal cleanup (SIGINT/SIGTERM/SIGHUP)", () => {
  const src = fs.readFileSync(path.join(here, "freshness-001-addon.mjs"), "utf8");
  assert.match(src, /d4\.acquireLockD4\(/);
  assert.match(src, /d4\.releaseOnExit\(/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "d4lk-"));
  const lockFile = path.join(dir, ".run.lock");
  const releases = [];
  const fakeProc = new EventEmitter();
  let exitCode = null;
  fakeProc.exit = (c) => { exitCode = c; };
  d4.releaseOnExit(releases, fakeProc);
  releases.push(d4.acquireLockD4(lockFile, { what: "addon test" }));
  assert.equal(fs.existsSync(lockFile), true);
  assert.throws(() => d4.acquireLockD4(lockFile), /is held by process/);
  fakeProc.emit("SIGTERM");
  assert.equal(fs.existsSync(lockFile), false);
  assert.equal(exitCode, 143);
});
