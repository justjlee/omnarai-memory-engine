// Tests for the Inheritance Test's crediting path. Claude (Anthropic, Claude Opus 5.6, Claude chat), round 53 item 9A;
// curator-prompted; initiated by xz. $0, hermetic. Every fault case has an id (ITC-..) and its exact edit.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-crediting.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, writeFileSync, appendFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { IT_INSTRUMENT_FILES, loadInheritanceInstrument } from "./lib/inheritance-instrument.mjs";
import { INHERITANCE_GATE_VERIFIER as GV, INHERITANCE_RUN_VERIFIER as RV, IT_FREEZE, checkGate, checkRun, checkRecord, buildReceipt, reviewBar } from "./lib/inheritance-crediting.mjs";
import { RUN_VERIFIERS, isTestOnlyReceipt } from "./lib/run-crediting.mjs";
import { makeBundle, edited } from "./lib/inheritance-crediting-testkit.mjs";
import { validateReceipt, isIntact } from "../api/_work.js";
import { validateCompletion } from "../api/_work-completion.js";
import { readFileSync } from "node:fs";

const fetches = []; globalThis.fetch = async (u) => { fetches.push(String(u)); throw new Error("no network in tests"); };
const ROOT = fileURLToPath(new URL("../", import.meta.url));
const instrument = await loadInheritanceInstrument(ROOT);
const T = { instrument, allowTestOnly: true };
const PASS = makeBundle("pass"), FAIL = makeBundle("fail");
const refuses = (code, fn) => assert.throws(fn, (e) => { assert.equal(e.code, code, e.message); return true; });
const run = (o, x = {}) => checkRun({ ...makeBundle(o.kind ?? "pass", o).runInput, ...T, ...x });
const HEX = "d".repeat(64), WE = (n) => `OMN-WE-179900000000${n}-0000000${n}`, FP = "OMN-FP-1799000000001-00000001";
const record = (c, over = {}) => ({
  verifier: { ...c.verifier, registered_at: "2026-12-31T00:00:00Z" },
  claim: { claim_event_id: WE(2), footprint_id: FP, content_sha256: HEX, claimed_at: "2027-01-13T00:00:00Z", state: "claimed", tests: [] },
  claims: [{ claim_event_id: WE(1), state: "tested", tests: [{ verifier_id: GV.id, result: "pass", executed_at: "2027-01-06T00:00:00Z", limitations: [`Files (sha256): gate receipt ${c.gateFileSha}`] }] }], ...over });
const build = (c, r = record(c)) => buildReceipt(c, { record: r, id: "OMN-VR-1799000000009-00000009", executedAt: "2027-01-13T01:00:00Z" });

test("answers: GATE_PASS → pass, PASS → pass, FAIL → fail; valid sealed receipts, TEST-ONLY marked, every cell written", () => {
  const g = checkGate({ ...PASS.gateInput, ...T }), p = checkRun({ ...PASS.runInput, ...T }), f = checkRun({ ...FAIL.runInput, ...T });
  assert.deepEqual([g.answer, p.answer, f.answer], ["pass", "pass", "fail"]);
  for (const c of [g, p, f]) {
    const r = build(c); assert.deepEqual(validateReceipt(r), []); assert.ok(isIntact(r) && isTestOnlyReceipt(r)); assert.equal(r.result, c.answer);
    const text = r.limitations.join(" ");
    for (const t of c.stage === "gate" ? c.tasks.baseline_tasks : c.tasks.scored_tasks) assert.ok(text.includes(`${t.task_id} `), t.task_id);
    if (c.stage === "run") assert.equal((text.match(/[PF][rnco-]u?(?=[ ,|]|$)/g) || []).length, 72);
  }
});
test("INCONCLUSIVE gate and run get no receipt", () => {
  refuses("GATE_INCONCLUSIVE", () => checkGate({ ...makeBundle("pass", { gateGood: true }).gateInput, ...T }));
  refuses("INCONCLUSIVE", () => run({ kind: "halted" }));
});

// ── The scorer says PASS on these (F1); the converter refuses them ──
const drop = (k, from, to) => (m) => { m[k] = m[k].slice(from, to); };
const each = (fn) => (r) => r.sessions.forEach(fn);
const F1 = [
  ["ITC-01 one scored task, task_count 8", { tasks: drop("scored_tasks", 3, 4) }, "MANIFEST_NOT_VALUES"],
  ["ITC-02 fifteen baseline tasks, gate_size 16", { tasks: drop("baseline_tasks", 0, 15) }, "MANIFEST_NOT_VALUES"],
  ["ITC-03 another model than the panel's", { tasks: (m) => { for (const a of "ABC") m.arm_budgets[a].model = "some-other-model"; } }, "MANIFEST_NOT_VALUES"],
  ["ITC-04 budgets above the values'", { tasks: (m) => { for (const a of "ABC") m.arm_budgets[a].inference_budget = 999999; } }, "MANIFEST_NOT_VALUES"],
  ["ITC-05 a session at handoff 9", { runRecords: (r) => r.sessions.push({ ...r.sessions[0], session_id: "x", handoff_index: 9 }) }, "EXTRA_SESSION"],
  ["ITC-06 a session on an unknown task", { runRecords: (r) => r.sessions.push({ ...r.sessions[0], session_id: "x", task_id: "NOPE" }) }, "EXTRA_SESSION"],
  ["ITC-07 one session id for every session", { runRecords: each((s) => { s.session_id = "same"; }) }, "SESSION_REUSED"],
  ["ITC-08 a gate session id reused in the run", { runRecords: (r) => { r.sessions[0].session_id = "gate-A-BASE-1-h1"; } }, "SESSION_REUSED"],
  ["ITC-09 'use' only from a forged id that is a task token", { runRecords: each((s) => { if (s.arm === "C") { s.artifact = s.artifact.replace(/ref: .*\n/, ""); if (s.handoff_index > 1) s.predecessor_ids = ["PASS"]; } }) }, "BAD_PREDECESSORS"],
  ["ITC-10 arm A with predecessor ids", { runRecords: (r) => { r.sessions.find((s) => s.arm === "A").predecessor_ids = ["OMN-REC-x"]; } }, "BAD_PREDECESSORS"],
  ["ITC-11 arm C loses an earlier id", { runRecords: (r) => { r.sessions.find((s) => s.arm === "C" && s.handoff_index === 3).predecessor_ids = ["OMN-REC-new"]; } }, "BAD_PREDECESSORS"],
  ["ITC-12 sample_size 4, one session per cell", { values: (v) => { v.sample_size = 4; } }, "MANIFEST_NOT_VALUES"],
  ["ITC-13 error_tolerance 2 (the text says 0)", { values: (v) => { v.error_tolerance = 2; } }, "VALUES_NOT_TEXT"],
];
for (const [name, edit, code] of F1) test(name, () => { const b = makeBundle("pass", { edit }); assert.equal(b.run.verdict, "PASS", "the pinned scorer itself says PASS"); refuses(code, () => checkRun({ ...b.runInput, ...T })); });
test("ITC-14 gate attempt 3 with a bound of 2: the scorer says GATE_PASS", () => { const b = makeBundle("pass", { attempt: 3 }); assert.equal(b.gate.verdict, "GATE_PASS"); refuses("GATE_BOUND", () => checkGate({ ...b.gateInput, ...T })); });
test("ITC-15 attempt 2 needs attempt 1's own receipt, and passes with it", () => {
  const first = makeBundle("pass", { gateGood: true, gateAt: "2027-01-04T12:00:00Z", spend: 0.6 }).gateInput.gateReceiptBytes;
  refuses("GATE_BOUND", () => checkGate({ ...makeBundle("pass", { attempt: 2 }).gateInput, ...T }));
  const ok = makeBundle("pass", { attempt: 2, prior: [first], baselineTag: "-SET2" }); assert.equal(checkGate({ ...ok.gateInput, ...T }).answer, "pass");
  const closed = makeBundle("pass", { gateGood: true, gateAt: "2027-01-04T12:00:00Z", spend: 3 }).gateInput.gateReceiptBytes;
  refuses("GATE_BOUND", () => checkGate({ ...makeBundle("pass", { attempt: 2, spend: 3.5, prior: [closed] }).gateInput, ...T }));
  refuses("GATE_BOUND", () => checkGate({ ...makeBundle("pass", { attempt: 2, prior: [PASS.gateInput.gateReceiptBytes] }).gateInput, ...T }));
  refuses("GATE_BOUND", () => checkGate({ ...PASS.gateInput, priorGateReceiptBytes: [first], ...T }));
  refuses("MISSING_INPUT", () => checkGate({ ...PASS.gateInput, priorGateReceiptBytes: undefined, ...T }));
});

// ── Edited after scoring ──
const EDITS = [
  ["ITC-20 verdict FAIL → PASS", FAIL, "runReceiptBytes", (o) => { o.verdict = "PASS"; }, "RESCORE_MISMATCH"],
  ["ITC-21 a count", PASS, "runReceiptBytes", (o) => { o.arms.C.passed_count++; }, "RESCORE_MISMATCH"],
  ["ITC-22 a cell", PASS, "runReceiptBytes", (o) => { o.cells[0].task_passed = !o.cells[0].task_passed; }, "RESCORE_MISMATCH"],
  ["ITC-23 the same receipt, pretty-printed", PASS, "runReceiptBytes", (o) => JSON.stringify(o, null, 2), "RESCORE_MISMATCH"],
  ["ITC-24 a gate cell", PASS, "gateReceiptBytes", (o) => { o.cells[0].gated = false; }, "RESCORE_MISMATCH"],
  ["ITC-25 an artifact, receipt unchanged", PASS, "runRecordsBytes", (o) => { o.sessions.at(-1).artifact += "x"; }, "PIN_MISMATCH"],
  ["ITC-26 values", PASS, "valuesBytes", (o) => { o.pass_margin.den = 9; }, "PIN_MISMATCH"],
  ["ITC-27 crediting pins name another run file", PASS, "creditPinsBytes", (o) => { o.run_records_sha256 = HEX; }, "PIN_MISMATCH"],
  ["ITC-28 crediting pins: another harness commit than the scorer's", PASS, "creditPinsBytes", (o) => { o.harness_commit = "e".repeat(40); }, "PIN_MISMATCH"],
  ["ITC-29 a duplicate key", PASS, "runReceiptBytes", (o) => JSON.stringify(o).replace("{", '{"verdict":"FAIL",'), "DUPLICATE_KEY"],
  ["ITC-30 an unknown pin", PASS, "creditPinsBytes", (o) => { o.extra = 1; }, "BAD_PINS"],
];
for (const [name, b, key, fn, code] of EDITS) test(name, () => refuses(code, () => checkRun({ ...edited(b.runInput, key, fn), ...T })));
test("ITC-31 every input and every crediting pin is required, none has a default", () => {
  for (const k of Object.keys(PASS.runInput)) refuses("MISSING_INPUT", () => checkRun({ ...PASS.runInput, [k]: undefined, ...T }));
  for (const k of Object.keys(JSON.parse(PASS.runInput.creditPinsBytes))) refuses("BAD_PINS", () => checkRun({ ...edited(PASS.runInput, "creditPinsBytes", (o) => { delete o[k]; }), ...T }));
});

// ── The real path ──
test("ITC-40 real path: TEST-ONLY refused, IT_FREEZE null refused, mixed marks refused, and it opens only on the registered pins", () => {
  assert.equal(IT_FREEZE, null);
  refuses("TEST_ONLY", () => checkRun({ ...PASS.runInput, instrument })); refuses("TEST_ONLY", () => checkGate({ ...PASS.gateInput, instrument }));
  const b = makeBundle("pass", { real: true });
  refuses("NOT_FROZEN", () => checkRun({ ...b.runInput, instrument })); refuses("NOT_FROZEN", () => checkGate({ ...b.gateInput, instrument }));
  const c = checkRun({ ...b.runInput, instrument, freeze: b.freeze }); assert.equal(c.answer, "pass"); assert.equal(isTestOnlyReceipt(build(c)), false);
  for (const k of ["freeze_commit", "harness_commit", "values_sha256", "scored_set_sha256"]) refuses("PIN_NOT_FROZEN", () => checkRun({ ...b.runInput, instrument, freeze: { ...b.freeze, [k]: "0" } }));
  refuses("PIN_NOT_FROZEN", () => checkRun({ ...b.runInput, instrument, freeze: { ...b.freeze, task_manifest_sha256_by_attempt: [] } }));
  refuses("TEST_ONLY", () => checkRun({ ...edited(b.runInput, "creditPinsBytes", (o) => { o.test_only = true; }), ...T, freeze: b.freeze }));
});
test("ITC-44 S1: a gate or run session that ended at max_tokens is refused, though the pinned scorer accepts it", () => {
  const cut = (o) => { o.sessions[0].stop_reason = "max_tokens"; };
  const g = makeBundle("pass", { edit: { gateRecords: cut } }); assert.equal(g.gate.verdict, "GATE_PASS"); refuses("OUTPUT_CAP", () => checkGate({ ...g.gateInput, ...T }));
  const b = makeBundle("pass", { edit: { runRecords: cut } }); assert.equal(b.run.verdict, "PASS"); refuses("OUTPUT_CAP", () => checkRun({ ...b.runInput, ...T }));
});
test("ITC-45 S6: attempt 2's frozen input is its own; attempt 1's, a missing one and the old single field are refused", () => {
  const b = makeBundle("pass", { real: true }), own = b.freeze.frozen_input_sha256_by_attempt[0];
  const at = (freeze) => checkRun({ ...b.runInput, instrument, freeze: { ...b.freeze, ...freeze } });
  assert.equal(at({ frozen_input_sha256_by_attempt: [own, HEX] }).answer, "pass");
  refuses("PIN_NOT_FROZEN", () => at({ frozen_input_sha256_by_attempt: [HEX, own] }));
  refuses("PIN_NOT_FROZEN", () => at({ frozen_input_sha256_by_attempt: [] }));
  refuses("PIN_NOT_FROZEN", () => at({ frozen_input_sha256_by_attempt: undefined, frozen_input_sha256: own }));
});
test("ITC-41 the public record: verifier first, a claim of its own, the gate credited first, time order", () => {
  const c = checkRun({ ...PASS.runInput, ...T }), base = record(c), bad = (code, over) => refuses(code, () => checkRecord(c, { ...base, ...over }));
  assert.equal(checkRecord(c, base).claim_event_id, WE(2));
  bad("VERIFIER_NOT_REGISTERED", { verifier: undefined }); bad("VERIFIER_LATE", { verifier: { ...base.verifier, registered_at: c.scoredAt } });
  bad("BAD_SUBJECT", { claim: { ...base.claim, claimed_at: "2027-01-11T00:00:00Z" } }); bad("BAD_SUBJECT", { claim: { ...base.claim, tests: [{}] } }); bad("BAD_SUBJECT", { claim: { ...base.claim, state: "refuted" } });
  bad("GATE_NOT_CREDITED", { claims: [] }); bad("GATE_NOT_CREDITED", { claims: [{ ...base.claims[0], state: "superseded" }] });
  bad("GATE_NOT_CREDITED", { claims: [{ ...base.claims[0], tests: [{ ...base.claims[0].tests[0], limitations: ["another gate"] }] }] });
  refuses("BAD_TIME", () => buildReceipt(c, { record: base, id: "OMN-VR-1799000000009-00000009", executedAt: "2027-01-12T13:00:00Z" }));
});
test("ITC-42 the cells are written or refused, never cut", () => {
  const long = (m) => m.scored_tasks.forEach((t) => { t.task_id += "x".repeat(900); });
  refuses("CELLS_DO_NOT_FIT", () => build(run({ edit: { tasks: long } })));
});
test("ITC-43 a run scored after its deadline says so in the receipt", () => {
  const c = run({ runAt: "2027-01-15T12:00:00Z" }), r = record(c); r.claim.claimed_at = "2027-01-16T00:00:00Z";
  assert.match(buildReceipt(c, { record: r, id: "OMN-VR-1799000000009-00000009", executedAt: "2027-01-16T01:00:00Z" }).limitations.join(" "), /deadline 2027-01-14T23:59:00Z PASSED/);
});
test("ITC-44 a changed instrument file is refused before it is imported", async () => {
  const d = mkdtempSync(join(tmpdir(), "itc-"));
  for (const f of IT_INSTRUMENT_FILES) cpSync(join(ROOT, f), join(d, f), { recursive: true });
  appendFileSync(join(d, IT_INSTRUMENT_FILES[0]), "\nglobalThis.__ran = true;\n");
  await assert.rejects(loadInheritanceInstrument(d), { code: "INSTRUMENT_MISMATCH" }); assert.equal(globalThis.__ran, undefined);
  rmSync(d, { recursive: true });
});
test("ITC-45 the review bar (Field 6)", () => {
  const v = PASS.values, may = (f, m) => reviewBar(v, m, f) === null;
  for (const f of ["openai-gpt", "Meta", "google-gemini", "anthropic", "undeclared", "freebuff", "", null]) for (const m of [1, 4]) assert.equal(may(f, m), false, `${f} ${m}`);
  for (const f of ["xai-grok", "mistral-ai", "moonshot-kimi", "zai-glm"]) for (const m of [1, 4]) assert.equal(may(f, m), true, `${f} ${m}`);
  assert.deepEqual([may("deepseek", 1), may("deepseek", 4)], [true, false]);
});
test("ITC-46 the verifiers and every completion option are valid for the engine; M2 never names fail", () => {
  for (const v of [GV, RV]) { assert.equal(RUN_VERIFIERS[v.id], v); }
  const o = JSON.parse(readFileSync(join(ROOT, "research/open-work/inheritance-test/crediting/completion-options.json")));
  for (const a of ["a", "b"]) for (const d of ["a", "b"]) assert.deepEqual(validateCompletion({ milestones: [o.M1[a], o.M2.a, o.M3.a, o.M4[d]].map((m) => ({ requires: m.requires })) }, 4), []);
  assert.deepEqual(o.M2.a.requires[0].answers, ["pass"]);
});
test("ITC-47 the command: checks both, refuses without the switch, requires every flag", () => {
  const d = mkdtempSync(join(tmpdir(), "itc-")), w = (n, b) => { const p = join(d, n); writeFileSync(p, b); return p; }, r = PASS.runInput;
  const args = ["--gate-receipt", w("g", r.gateReceiptBytes), "--values", w("v", r.valuesBytes), "--tasks", w("t", r.tasksBytes), "--gate-records", w("gr", r.gateRecordsBytes), "--gate-pins", w("gp", r.gatePinsBytes), "--prior-gate-receipts", "none", "--pins", w("p", r.creditPinsBytes), "--instrument-root", ROOT, "--run-receipt", w("r", r.runReceiptBytes), "--run-records", w("rr", r.runRecordsBytes), "--run-pins", w("rp", r.runPinsBytes)];
  const cli = (...a) => spawnSync(process.execPath, [join(ROOT, "scripts/inheritance-credit.mjs"), ...a], { encoding: "utf8" });
  const ok = cli("check-run", ...args, "--allow-test-only"); assert.equal(ok.status, 0, ok.stderr); assert.match(ok.stdout, /run: answer pass \(PASS\) \[TEST-ONLY\]/);
  assert.match(cli("check-run", ...args).stderr, /^TEST_ONLY/);
  for (let i = 0; i < args.length; i += 2) assert.match(cli("check-run", ...args.toSpliced(i, 2), "--allow-test-only").stderr, /^BAD_ARGUMENT/);
  rmSync(d, { recursive: true });
});
// ── One test per remaining guard, matched on its own message ──
const says = (re, fn) => assert.throws(fn, (e) => { assert.match(e.message, re); return true; });
const RI = (b, key, fn, x = T) => () => checkRun({ ...edited(b.runInput, key, fn), ...x });
test("ITC-50 malformed inputs and pins", () => {
  for (const k of ["gateReceiptBytes", "tasksBytes", "gatePinsBytes"]) says(/^BAD_INPUT: every input must be/, () => checkRun({ ...PASS.runInput, [k]: Buffer.from("null"), ...T }));
  for (const k of ["runReceiptBytes", "runRecordsBytes", "runPinsBytes"]) says(/^BAD_INPUT: run receipt and run records/, () => checkRun({ ...PASS.runInput, [k]: Buffer.from("null"), ...T }));
  says(/^BAD_INPUT: gate receipt, task manifest/, RI(PASS, "tasksBytes", (o) => { o.test_only = "no"; }));
  says(/^BAD_INPUT: gate verdict/, RI(PASS, "gateReceiptBytes", (o) => { o.verdict = "GATE_FAIL"; })); says(/^BAD_INPUT: run verdict/, RI(PASS, "runReceiptBytes", (o) => { o.verdict = "WIN"; }));
  says(/the pins file must be an object/, () => checkRun({ ...PASS.runInput, creditPinsBytes: Buffer.from("null"), ...T }));
  says(/^BAD_PINS: schema/, RI(PASS, "creditPinsBytes", (o) => { o.stage = "gate"; })); says(/^BAD_PINS: values_sha256 must be/, RI(PASS, "creditPinsBytes", (o) => { o.values_sha256 = "ABC"; }));
  says(/^PIN_MISMATCH: the pins name another instrument/, RI(PASS, "creditPinsBytes", (o) => { o.instrument_sha256 = HEX; }));
  says(/^INSTRUMENT_MISMATCH/, () => checkRun({ ...PASS.runInput, ...T, instrument: { ...instrument, sha256: HEX } }));
});
test("ITC-51 every TEST-ONLY guard alone", () => {
  const b = makeBundle("pass", { real: true }), real = { instrument, freeze: b.freeze };
  says(/^TEST_ONLY: a TEST-ONLY input/, () => checkGate({ ...PASS.gateInput, instrument })); says(/^TEST_ONLY: a TEST-ONLY input/, RI(b, "runRecordsBytes", (o) => { o.test_only = true; }, real));
  says(/^TEST_ONLY: the crediting pins/, RI(b, "creditPinsBytes", (o) => { o.test_only = true; }, real));
  says(/^TEST_ONLY: TEST-ONLY and real files/, RI(b, "tasksBytes", (o) => { o.test_only = true; })); says(/^TEST_ONLY: TEST-ONLY and real files/, RI(b, "runRecordsBytes", (o) => { o.test_only = true; }));
  const named = makeBundle("pass", { real: true, edit: { tasks: (m) => { m.scored_tasks[0].task_id = "DRY-RUN-1"; } } });
  says(/^TEST_ONLY: a task id spells/, () => build(checkRun({ ...named.runInput, instrument, freeze: named.freeze })));
});
test("ITC-52 the gate alone: re-score, history in arm A, bound, attempt receipts and their order", () => {
  says(/does not give this gate receipt back/, () => checkGate({ ...edited(PASS.gateInput, "gateReceiptBytes", (o) => { o.cells[0].gated = false; }), ...T }));
  says(/^BAD_PREDECESSORS: gate/, () => checkGate({ ...makeBundle("pass", { edit: { gateRecords: (r) => { r.sessions[0].predecessor_ids = ["OMN-REC-x"]; } } }).gateInput, ...T }));
  says(/is past the bound/, () => checkGate({ ...makeBundle("pass", { attempt: 3 }).gateInput, ...T }));
  const g = (at, spend = 0.6) => makeBundle("pass", { gateGood: true, gateAt: at, spend }).gateInput.gateReceiptBytes;
  const second = (p) => () => checkGate({ ...makeBundle("pass", { attempt: 2, prior: [p] }).gateInput, ...T });
  says(/is not that attempt's/, second(edited({ g: g("2027-01-04T12:00:00Z") }, "g", (o) => { o.spend_so_far_usd = 0.1; }).g));
  says(/^BAD_TIME: the attempts/, second(g("2027-01-06T12:00:00Z"))); says(/^BAD_TIME: the attempts/, second(g("2027-01-04T12:00:00Z", 2)));
});
test("ITC-53 this module's own count catches a scorer that lies consistently", () => {
  const lie = (f, fn) => ({ ...instrument, [f]: (x) => { const r = instrument[f](x); fn(r); return r; } });
  const g = (o) => { o.gated_count = 15; }, r = (o) => { o.arms.C.use_count++; };
  says(/^RECOUNT_MISMATCH: recounted 16 gated/, () => checkGate({ ...edited(PASS.gateInput, "gateReceiptBytes", g), ...T, instrument: lie("scoreGate", g) }));
  says(/^RECOUNT_MISMATCH: recounted from the raw/, () => checkRun({ ...edited(PASS.runInput, "runReceiptBytes", r), ...T, instrument: lie("scoreRun", r) }));
});
test("ITC-54 a two-model panel, no claim, a bad receipt id", () => {
  refuses("MANIFEST_NOT_VALUES", () => run({ edit: { values: (v) => { v.panel.push({ model: "second", family: "xai" }); } } }));
  const c = checkRun({ ...PASS.runInput, ...T }); refuses("BAD_SUBJECT", () => checkRecord(c, { ...record(c), claim: undefined }));
  refuses("BAD_ID", () => buildReceipt(c, { record: record(c), id: "x", executedAt: "2027-01-13T01:00:00Z" }));
});
test("no network was used", () => assert.deepEqual(fetches, []));
