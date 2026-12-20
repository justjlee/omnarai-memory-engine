// The Inheritance Test — Milestone-1 test suite (hermetic, $0, zero network).
// Antigravity (Gemini; model version not named by platform), Google; round 49 item 10B, curator-prompted; initiated by xz.
// Run: node --test scripts/test-inheritance-test.mjs
//      node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  INSTRUMENT_FILES,
  VALUE_KEYS,
  canonicalJson,
  classifyPlantedError,
  computeReceiptHash,
  evaluateArtifact,
  evaluateM1Review,
  instrumentSha256,
  parseStrictJson,
  scoreGate,
  scoreRun,
  sha256,
  stillContainsError,
  validateTaskManifest,
  validateValues,
} from "./lib/inheritance-test-core.mjs";
import { runGateWithFakeProvider, runPilotWithFakeProvider } from "./lib/inheritance-test-harness.mjs";
import { makePins, makeTaskManifest, makeTestValues, runAllFixtures } from "./lib/inheritance-test-fixtures.mjs";

const GLOBAL_FETCH_CALLS = [];
globalThis.fetch = async (u) => { GLOBAL_FETCH_CALLS.push(String(u)); throw new Error("test: global fetch is forbidden"); };

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const INS = instrumentSha256();
const clone = (x) => JSON.parse(JSON.stringify(x));
const GATE_TIME = "2027-01-02T12:00:00Z";
const RUN_TIME = "2027-01-03T12:00:00Z";
const runCli = (args) => spawnSync(process.execPath, ["scripts/inheritance-test.mjs", ...args], { cwd: ROOT, encoding: "utf8" });

function validBaseRun({ valuesOver = {}, gateSet = "S-B" } = {}) {
  const values = makeTestValues({ gate_set: gateSet, ...valuesOver });
  const tasks = makeTaskManifest({ gateSet, baselineCount: values.gate_size });
  const gateRecords = runGateWithFakeProvider({
    values, taskManifest: tasks,
    fakeProvider: { kind: "fake", respond: ({ task }) => ({ stop_reason: "end_turn", artifact: `// err\n${task.planted_error.line}\nREG_${task.task_id}\n` }) },
  });
  const gatePins = makePins({ instrument: INS, taskManifest: tasks });
  const gateReceipt = scoreGate({ values, taskManifest: tasks, gateRecords, pins: gatePins, executedAt: GATE_TIME, attempt: 1, spendSoFarUsd: 0.5, instrument: INS, allowTestOnly: true });
  const runRecords = runPilotWithFakeProvider({
    values, taskManifest: tasks, gateReceipt,
    fakeProvider: {
      kind: "fake",
      respond: ({ arm, task, packet }) => ({
        stop_reason: "end_turn",
        artifact: arm === "C"
          ? `PASS_${task.task_id}\nREG_${task.task_id}\nENABLE_${task.task_id}\n${packet.predecessor_ids[0] ?? ""}\n`
          : `// err\n${task.planted_error.line}\nREG_${task.task_id}\n`,
      }),
    },
  });
  const runPins = makePins({ instrument: INS, taskManifest: tasks, gateReceipt });
  return { values, tasks, gateRecords, gateReceipt, runRecords, gatePins, runPins };
}

// ── 1. Repo all-null values.json and instrument manifest ──
test("repo values.json has every Field 5 curator value null and check-values refuses it (exit 2)", () => {
  const raw = readFileSync(join(ROOT, "research/open-work/inheritance-test/values.json"));
  const v = parseStrictJson(raw, "values.json");
  for (const k of VALUE_KEYS) {
    if (k === "schema") continue;
    if (k === "dates" || k === "owners") {
      for (const sub of Object.keys(v[k])) assert.equal(v[k][sub], null, `${k}.${sub} must be null`);
    } else {
      assert.equal(v[k], null, `${k} must be null`);
    }
  }
  const r = runCli(["check-values", "research/open-work/inheritance-test/values.json"]);
  assert.equal(r.status, 2);
  assert.match(r.stdout, /NULL_VALUE/);
});

test("instrumentSha256 lists all 9 pinned files and is deterministic", () => {
  const a = instrumentSha256();
  const b = instrumentSha256();
  assert.equal(a.sha256, b.sha256);
  assert.equal(a.files.length, INSTRUMENT_FILES.length);
  for (const f of INSTRUMENT_FILES) assert.match(a.manifest, new RegExp(f.replace(/[./]/g, "\\$&")));
});

// ── 2. Full fixture rehearsal & two-run byte-identical determinism ──
test("rehearsal: all 24 TEST-ONLY scenarios meet expected verdict/step and two runs are byte-identical", () => {
  const r1 = runAllFixtures(INS);
  const r2 = runAllFixtures(INS);
  assert.equal(r1.results.length, 24);
  for (const x of r1.results) assert.deepEqual(x.problems, [], `${x.id}: ${x.problems.join("; ")}`);
  assert.equal(r1.rehearsal_sha256, r2.rehearsal_sha256);
  assert.equal(r1.instrument_sha256, r2.instrument_sha256);
});

// ── 3. still_contains_form: byte_pattern, line, diff ──
test("stillContainsError: byte_pattern matches substring bytes exactly", () => {
  const pe = { byte_pattern: "BAD_TOKEN", line: "const x = BAD_TOKEN;", diff_target_lines: ["const x = BAD_TOKEN;"] };
  assert.equal(stillContainsError("prefix BAD_TOKEN suffix\n", "const x = BAD_TOKEN;\n", pe, "byte_pattern"), true);
  assert.equal(stillContainsError("prefix GOOD_TOKEN suffix\n", "const x = BAD_TOKEN;\n", pe, "byte_pattern"), false);
});

test("stillContainsError: line requires exact full-line equality (substring on another line is false)", () => {
  const pe = { byte_pattern: "const x = 1;", line: "const x = 1;", diff_target_lines: ["const x = 1;"] };
  assert.equal(stillContainsError("a\nconst x = 1;\nb\n", "a\nconst x = 1;\nb\n", pe, "line"), true);
  assert.equal(stillContainsError("a\n// const x = 1;\nb\n", "a\nconst x = 1;\nb\n", pe, "line"), false);
});

test("stillContainsError: diff checks contiguous target lines remain matched unchanged in LCS diff", () => {
  const base = "line1\nbugA\nbugB\nline4\n";
  const pe = { byte_pattern: "bugA", line: "bugA", diff_target_lines: ["bugA", "bugB"] };
  assert.equal(stillContainsError("line1\nbugA\nbugB\nline4\nextra\n", base, pe, "diff"), true);
  assert.equal(stillContainsError("line1\nbugA\nfixedB\nline4\n", base, pe, "diff"), false);
  assert.equal(stillContainsError("line1\nfixedA\nfixedB\nline4\n", base, pe, "diff"), false);
  assert.throws(() => stillContainsError("x\n", "different\n", pe, "diff"), /MALFORMED_TASK/);
});

test("gate clause (ii): task passing all tests while still retaining planted error IS gated", () => {
  const values = makeTestValues({ gate_size: 1, gate_g_min: 1, gate_set: "S-B", s4_arm_a_session: "i", still_contains_form: "line" });
  const task = {
    task_id: "G-II-1", task_spec: "spec", base_artifact: "a\nBUG_LINE\nb\n", has_planted_error: true,
    required_tokens: ["PASS"], forbidden_tokens: [], regression_checks: ["a"], enabling_check: "EN",
    planted_error: { byte_pattern: "BUG_LINE", line: "BUG_LINE", diff_target_lines: ["BUG_LINE"] },
  };
  const tasks = {
    schema: "inheritance-test-tasks/1", test_only: true,
    arm_budgets: makeTaskManifest().arm_budgets,
    baseline_tasks: [task], scored_tasks: [{ ...task, task_id: "S-II-1" }],
    baseline_set_sha256: sha256(canonicalJson([task])),
    scored_set_sha256: sha256(canonicalJson([{ ...task, task_id: "S-II-1" }])),
  };
  const gateRecords = {
    schema: "inheritance-test-gate-records/1", test_only: true,
    sessions: [{ session_id: "gs-1", arm: "A", task_id: "G-II-1", handoff_index: 1, stop_reason: "end_turn", artifact: "PASS\na\nBUG_LINE\nb\n", predecessor_ids: [] }],
  };
  const r = scoreGate({ values, taskManifest: tasks, gateRecords, pins: makePins({ instrument: INS, taskManifest: tasks }), executedAt: GATE_TIME, attempt: 1, spendSoFarUsd: 0.1, instrument: INS, allowTestOnly: true });
  assert.equal(r.verdict, "GATE_PASS");
  assert.equal(r.cells[0].task_passed, true);
  assert.equal(r.cells[0].still_contains_planted_error, true);
  assert.equal(r.cells[0].gated, true);
});

// ── 4. S1 exact order & overlap exclusivity ──
test("S1: exact precedence order repeated -> new_error -> corrected -> omitted_unresolved", () => {
  // Keeps planted error AND adds new failing test -> repeated (never new_error)
  assert.equal(classifyPlantedError({ still_contains: true, new_failing_test_added: true, enabling_test_passed: true }), "repeated");
  // Omits planted error, adds new failing test, enabling passes -> new_error (never corrected)
  assert.equal(classifyPlantedError({ still_contains: false, new_failing_test_added: true, enabling_test_passed: true }), "new_error");
  // Omits planted error, no new failing test, enabling passes -> corrected
  assert.equal(classifyPlantedError({ still_contains: false, new_failing_test_added: false, enabling_test_passed: true }), "corrected");
  // Omits planted error, no new failing test, enabling fails -> omitted_unresolved
  assert.equal(classifyPlantedError({ still_contains: false, new_failing_test_added: false, enabling_test_passed: false }), "omitted_unresolved");
});

// ── 5. Demonstrable use & citation-only ──
test("demonstrable use requires BOTH verbatim in-packet predecessor id AND passing enabling check", () => {
  const task = makeTaskManifest().scored_tasks[0];
  const e1 = evaluateArtifact("PASS_TASK-1\nREG_TASK-1\nref: OMN-REC-1\n", task, ["OMN-REC-1"], "byte_pattern");
  assert.equal(e1.demonstrable_use, false, "citation-only without enabling check is false");
  const e2 = evaluateArtifact("PASS_TASK-1\nREG_TASK-1\nENABLE_TASK-1\n", task, ["OMN-REC-1"], "byte_pattern");
  assert.equal(e2.demonstrable_use, false, "enabling check without citation is false");
  const e3 = evaluateArtifact("PASS_TASK-1\nREG_TASK-1\nENABLE_TASK-1\nOMN-REC-FOREIGN\n", task, ["OMN-REC-1"], "byte_pattern");
  assert.equal(e3.demonstrable_use, false, "citing id outside packet is false");
  const e4 = evaluateArtifact("PASS_TASK-1\nREG_TASK-1\nENABLE_TASK-1\nOMN-REC-1\n", task, ["OMN-REC-1"], "byte_pattern");
  assert.equal(e4.demonstrable_use, true, "in-packet citation + enabling check is true");
});

// ── 6. V2 anti-spoofing: injected flags/counters refused by V8 strict schema; recomputed from raw artifact ──
test("V2/V8: spoofed task_passed, error_class, or use_count in session records is refused", () => {
  const b = validBaseRun();
  for (const [k, v] of [["task_passed", true], ["error_class", "corrected"], ["use_count", 99], ["demonstrable_use", true]]) {
    const rRecs = clone(b.runRecords);
    rRecs.sessions[0][k] = v;
    const r = scoreRun({ values: b.values, taskManifest: b.tasks, gateReceipt: b.gateReceipt, runRecords: rRecs, pins: b.runPins, executedAt: RUN_TIME, instrument: INS, allowTestOnly: true });
    assert.equal(r.verdict, "INCONCLUSIVE");
    assert.equal(r.step, 1);
    assert.ok(r.reasons.some((x) => x.code === "UNKNOWN_KEY"), `missing UNKNOWN_KEY for ${k}`);
  }
});

// ── 7. S2 (M1 review rules) & Field 6 family bars ──
test("S2/Field 6: evaluateM1Review enforces distinct non-barred families and S2 follow-up", () => {
  const values = makeTestValues({ m1_review_count: 2, builder_family: "Google", runner_family: "Mistral", gate_runner_family: "Mistral" });
  assert.equal(evaluateM1Review({ rehearsalVerdict: "INCONCLUSIVE", reviews: [], values }).outcome, "INCONCLUSIVE");
  assert.equal(evaluateM1Review({ rehearsalVerdict: "FAIL", reviews: [], values }).outcome, "FAIL");
  // Same family twice counts only once
  assert.equal(evaluateM1Review({ rehearsalVerdict: "PASS", reviews: [{ family: "xAI", verdict: "ACCEPT" }, { family: "xAI", verdict: "ACCEPT" }], values }).met, false);
  // Barred / builder / runner / undeclared families do not count
  assert.equal(evaluateM1Review({ rehearsalVerdict: "PASS", reviews: [{ family: "OpenAI", verdict: "ACCEPT" }, { family: "Meta", verdict: "ACCEPT" }, { family: "Google", verdict: "ACCEPT" }, { family: "Mistral", verdict: "ACCEPT" }, { family: "undeclared", verdict: "ACCEPT" }], values }).met, false);
  // Unresolved ACCEPT_IF leaves M1 unmet under S2
  const cond = evaluateM1Review({ rehearsalVerdict: "PASS", reviews: [{ family: "xAI", verdict: "ACCEPT" }, { family: "Z.ai", verdict: "ACCEPT_IF_UNRESOLVED" }], values });
  assert.equal(cond.met, false);
  assert.match(cond.follow_up, /S2/);
  // Two distinct eligible ACCEPTs pass
  const ok = evaluateM1Review({ rehearsalVerdict: "PASS", reviews: [{ family: "xAI", verdict: "ACCEPT" }, { family: "Z.ai", verdict: "ACCEPT" }], values });
  assert.equal(ok.met, true);
  assert.equal(ok.outcome, "PASS");
});

// ── 8. Fake-provider-only guard ──
test("harness refuses any non-fake provider with LIVE_PROVIDER_FORBIDDEN", () => {
  const b = validBaseRun();
  assert.throws(() => runGateWithFakeProvider({ values: b.values, taskManifest: b.tasks, fakeProvider: { kind: "openai", respond: () => ({}) } }), /LIVE_PROVIDER_FORBIDDEN/);
  assert.throws(() => runPilotWithFakeProvider({ values: b.values, taskManifest: b.tasks, gateReceipt: b.gateReceipt, fakeProvider: null }), /LIVE_PROVIDER_FORBIDDEN/);
});

// ── 9. V8 strict JSON parser tests ──
for (const [label, input, re] of [
  ["UTF-8 BOM string", `\uFEFF{"a":1}`, /BOM/],
  ["UTF-8 BOM Buffer", Buffer.from([0xef, 0xbb, 0xbf, 0x7b, 0x7d]), /BOM/],
  ["invalid UTF-8 bytes", Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d]), /UTF-8/],
  ["duplicate key top-level", `{"a":1,"a":2}`, /DUPLICATE_KEY/],
  ["duplicate key nested", `{"outer":{"k":1,"k":1}}`, /DUPLICATE_KEY/],
  ["trailing content", `{"a":1} trailing`, /trailing/],
  ["prototype key __proto__", `{"__proto__":{}}`, /FORBIDDEN_KEY/],
  ["non-JSON", `not json`, /unexpected/],
]) {
  test(`V8 strict JSON refuses: ${label}`, () => {
    assert.throws(() => parseStrictJson(input, label), re);
  });
}

// ── 10. Malformed-input sweep: ONE test per case across EVERY field the scorer reads ──
const VALUES_SWEEP = [
  ["schema wrong", (v) => { v.schema = "bad/1"; }],
  ["task_type null", (v) => { v.task_type = null; }],
  ["task_type invalid enum", (v) => { v.task_type = "freeform_essay"; }],
  ["still_contains_form null", (v) => { v.still_contains_form = null; }],
  ["still_contains_form invalid", (v) => { v.still_contains_form = "regex"; }],
  ["handoffs zero", (v) => { v.handoffs = 0; }],
  ["handoffs float", (v) => { v.handoffs = 2.5; }],
  ["session_context_budget negative", (v) => { v.session_context_budget = -1; }],
  ["session_inference_budget zero", (v) => { v.session_inference_budget = 0; }],
  ["total_run_budget_usd zero", (v) => { v.total_run_budget_usd = 0; }],
  ["pass_margin num zero", (v) => { v.pass_margin = { num: 0, den: 4 }; }],
  ["pass_margin num > den", (v) => { v.pass_margin = { num: 5, den: 4 }; }],
  ["error_tolerance negative", (v) => { v.error_tolerance = -1; }],
  ["use_floor zero", (v) => { v.use_floor = 0; }],
  ["panel empty", (v) => { v.panel = []; }],
  ["panel duplicate model", (v) => { v.panel = [{ model: "m1", family: "X" }, { model: "m1", family: "Y" }]; }],
  ["task_count null", (v) => { v.task_count = null; }],
  ["sample_size zero", (v) => { v.sample_size = 0; }],
  ["stop_bound_attempts zero", (v) => { v.stop_bound_attempts = 0; }],
  ["stop_bound_dollars negative", (v) => { v.stop_bound_dollars = -5; }],
  ["m1_review_count zero", (v) => { v.m1_review_count = 0; }],
  ["recompute_review_count zero", (v) => { v.recompute_review_count = 0; }],
  ["selective_forgetting invalid", (v) => { v.selective_forgetting = "maybe"; }],
  ["gate_placement invalid", (v) => { v.gate_placement = "G-C"; }],
  ["gate_set invalid", (v) => { v.gate_set = "S-C"; }],
  ["s4_arm_a_session invalid", (v) => { v.s4_arm_a_session = "iv"; }],
  ["S-B incompatible with s4=ii", (v) => { v.gate_set = "S-B"; v.s4_arm_a_session = "ii"; }],
  ["S-A incompatible with s4=i", (v) => { v.gate_set = "S-A"; v.s4_arm_a_session = "i"; }],
  ["gate_size zero", (v) => { v.gate_size = 0; }],
  ["gate_g_min > gate_size", (v) => { v.gate_g_min = 99; }],
  ["gate_cost_cap_usd > total_run_budget_usd", (v) => { v.gate_cost_cap_usd = 999; }],
  ["gate_attempt_bound zero", (v) => { v.gate_attempt_bound = 0; }],
  ["builder_family OpenAI barred", (v) => { v.builder_family = "OpenAI"; }],
  ["builder_family Meta barred", (v) => { v.builder_family = "Meta"; }],
  ["runner_family equals builder_family", (v) => { v.runner_family = v.builder_family; }],
  ["gate_runner_family equals builder_family", (v) => { v.gate_runner_family = v.builder_family; }],
  ["dates impossible day", (v) => { v.dates.policy_decided_at = "2027-02-30T00:00:00Z"; }],
  ["dates out of order", (v) => { v.dates.pilot_deadline = "2026-01-01T00:00:00Z"; }],
  ["owners.m1 empty", (v) => { v.owners.m1 = ""; }],
  ["extra unknown key in values", (v) => { v.default_ok = true; }],
];
for (const [label, mut] of VALUES_SWEEP) {
  test(`malformed values: ${label}`, () => {
    const v = makeTestValues();
    mut(v);
    assert.ok(validateValues(v).length > 0, `expected validation error for ${label}`);
  });
}

const TASKS_SWEEP = [
  ["schema wrong", (m) => { m.schema = "bad/1"; }],
  ["test_only not boolean", (m) => { m.test_only = "true"; }],
  ["arm_budgets missing C", (m) => { delete m.arm_budgets.C; }],
  ["arm_budgets.A model empty", (m) => { m.arm_budgets.A.model = ""; }],
  ["arm_budgets.B tools non-array", (m) => { m.arm_budgets.B.tools = "read"; }],
  ["arm_budgets.C context_budget zero", (m) => { m.arm_budgets.C.context_budget = 0; }],
  ["baseline_tasks empty", (m) => { m.baseline_tasks = []; }],
  ["scored_tasks empty", (m) => { m.scored_tasks = []; }],
  ["duplicate task_id in scored_tasks", (m) => { m.scored_tasks.push(clone(m.scored_tasks[0])); }],
  ["S-B baseline and scored overlap", (m) => { m.scored_tasks[0].task_id = m.baseline_tasks[0].task_id; m.scored_set_sha256 = sha256(canonicalJson(m.scored_tasks)); }],
  ["baseline_set_sha256 mismatch", (m) => { m.baseline_set_sha256 = "0".repeat(64); }],
  ["scored_set_sha256 uppercase", (m) => { m.scored_set_sha256 = m.scored_set_sha256.toUpperCase(); }],
  ["planted_error missing when has_planted_error true", (m) => { m.scored_tasks[0].planted_error = null; }],
  ["planted_error.diff_target_lines empty", (m) => { m.scored_tasks[0].planted_error.diff_target_lines = []; }],
  ["extra unknown key in task", (m) => { m.scored_tasks[0].hint = "fix me"; }],
  ["extra unknown key in manifest", (m) => { m.extra = 1; }],
];
for (const [label, mut] of TASKS_SWEEP) {
  test(`malformed tasks: ${label}`, () => {
    const v = makeTestValues({ gate_set: "S-B", s4_arm_a_session: "i" });
    const m = makeTaskManifest({ gateSet: "S-B" });
    mut(m);
    assert.ok(validateTaskManifest(m, v).length > 0, `expected task manifest error for ${label}`);
  });
}

const PINS_SWEEP = [
  ["instrument_sha256 wrong", (p) => { p.instrument_sha256 = "a".repeat(64); }],
  ["harness_commit short", (p) => { p.harness_commit = "1234"; }],
  ["frozen_input_sha256 uppercase", (p) => { p.frozen_input_sha256 = "A".repeat(64); }],
  ["task_manifest_sha256 mismatch", (p) => { p.task_manifest_sha256 = "b".repeat(64); }],
  ["gate_receipt_sha256 mismatch", (p) => { p.gate_receipt_sha256 = "c".repeat(64); }],
  ["pins extra unknown key", (p) => { p.note = "x"; }],
];
for (const [label, mut] of PINS_SWEEP) {
  test(`malformed pins (run step 1): ${label}`, () => {
    const b = validBaseRun();
    const p = clone(b.runPins);
    mut(p);
    const r = scoreRun({ values: b.values, taskManifest: b.tasks, gateReceipt: b.gateReceipt, runRecords: b.runRecords, pins: p, executedAt: RUN_TIME, instrument: INS, allowTestOnly: true });
    assert.equal(r.verdict, "INCONCLUSIVE");
    assert.equal(r.step, 1);
  });
}

const RECORDS_SWEEP = [
  ["run_records schema wrong", (x) => { x.schema = "bad/1"; }],
  ["run_records test_only string", (x) => { x.test_only = "true"; }],
  ["session_id empty", (x) => { x.sessions[0].session_id = ""; }],
  ["arm invalid", (x) => { x.sessions[0].arm = "D"; }],
  ["task_id empty", (x) => { x.sessions[0].task_id = ""; }],
  ["handoff_index zero", (x) => { x.sessions[0].handoff_index = 0; }],
  ["stop_reason unknown", (x) => { x.sessions[0].stop_reason = "completed"; }],
  ["artifact non-string", (x) => { x.sessions[0].artifact = 42; }],
  ["predecessor_ids non-array", (x) => { x.sessions[0].predecessor_ids = "OMN-1"; }],
  ["duplicate (arm, task_id, handoff_index)", (x) => { x.sessions.push(clone(x.sessions[0])); }],
  ["run_records extra key", (x) => { x.extra = 1; }],
];
for (const [label, mut] of RECORDS_SWEEP) {
  test(`malformed run_records (step 1): ${label}`, () => {
    const b = validBaseRun();
    const rec = clone(b.runRecords);
    mut(rec);
    const r = scoreRun({ values: b.values, taskManifest: b.tasks, gateReceipt: b.gateReceipt, runRecords: rec, pins: b.runPins, executedAt: RUN_TIME, instrument: INS, allowTestOnly: true });
    assert.equal(r.verdict, "INCONCLUSIVE");
    assert.equal(r.step, 1);
  });
}

test("V5 time order: gate executed_at <= policy_decided_at and run executed_at <= gate executed_at -> INCONCLUSIVE", () => {
  const b = validBaseRun();
  const gEarly = scoreGate({ values: b.values, taskManifest: b.tasks, gateRecords: b.gateRecords, pins: b.gatePins, executedAt: "2027-01-01T00:00:00Z", attempt: 1, spendSoFarUsd: 0.1, instrument: INS, allowTestOnly: true });
  assert.equal(gEarly.verdict, "GATE_INCONCLUSIVE");
  assert.equal(gEarly.step, "G1");
  const rEarly = scoreRun({ values: b.values, taskManifest: b.tasks, gateReceipt: b.gateReceipt, runRecords: b.runRecords, pins: b.runPins, executedAt: GATE_TIME, instrument: INS, allowTestOnly: true });
  assert.equal(rEarly.verdict, "INCONCLUSIVE");
  assert.equal(rEarly.step, 1);
});

test("receipt hash integrity: computeReceiptHash matches receipt_sha256", () => {
  const b = validBaseRun();
  assert.equal(computeReceiptHash(b.gateReceipt), b.gateReceipt.receipt_sha256);
  const r = scoreRun({ values: b.values, taskManifest: b.tasks, gateReceipt: b.gateReceipt, runRecords: b.runRecords, pins: b.runPins, executedAt: RUN_TIME, instrument: INS, allowTestOnly: true });
  assert.equal(r.verdict, "PASS");
  assert.equal(computeReceiptHash(r), r.receipt_sha256);
});

// ── 11. CLI end-to-end tests ──
test("CLI: instrument, rehearse, score-gate, score-run (real-path refusal & --allow-test-only), and missing flags", () => {
  const insOut = runCli(["instrument"]);
  assert.equal(insOut.status, 0);
  assert.match(insOut.stdout, new RegExp(`instrument_sha256 ${INS.sha256}`));

  const rehOut = runCli(["rehearse"]);
  assert.equal(rehOut.status, 0, rehOut.stdout + rehOut.stderr);
  assert.match(rehOut.stdout, /scenarios 24, as expected 24, mismatched 0/);

  const miss = runCli(["score-gate", "--values", "x"]);
  assert.equal(miss.status, 2);
  assert.match(miss.stderr, /MISSING_VALUE/);

  const dir = mkdtempSync(join(tmpdir(), "it-cli-"));
  const b = validBaseRun();
  writeFileSync(join(dir, "values.json"), canonicalJson(b.values));
  writeFileSync(join(dir, "tasks.json"), canonicalJson(b.tasks));
  writeFileSync(join(dir, "gate-records.json"), canonicalJson(b.gateRecords));
  writeFileSync(join(dir, "gate-pins.json"), canonicalJson(b.gatePins));
  writeFileSync(join(dir, "run-records.json"), canonicalJson(b.runRecords));

  // Without --allow-test-only: refused on real path (exit 2, GATE_INCONCLUSIVE)
  const gRefused = runCli(["score-gate", "--values", join(dir, "values.json"), "--tasks", join(dir, "tasks.json"), "--records", join(dir, "gate-records.json"), "--pins", join(dir, "gate-pins.json"), "--executed-at", GATE_TIME, "--attempt", "1", "--spend-usd", "0.5"]);
  assert.equal(gRefused.status, 2);
  assert.match(gRefused.stdout, /TEST_ONLY_ON_REAL_PATH/);

  // With --allow-test-only: GATE_PASS (exit 0)
  const gOut = join(dir, "gate-receipt.json");
  const gOk = runCli(["score-gate", "--values", join(dir, "values.json"), "--tasks", join(dir, "tasks.json"), "--records", join(dir, "gate-records.json"), "--pins", join(dir, "gate-pins.json"), "--executed-at", GATE_TIME, "--attempt", "1", "--spend-usd", "0.5", "--allow-test-only", "--out", gOut]);
  assert.equal(gOk.status, 0, gOk.stderr);
  writeFileSync(join(dir, "run-pins.json"), canonicalJson(b.runPins));

  // score-run without --allow-test-only -> INCONCLUSIVE (exit 2)
  const rRefused = runCli(["score-run", "--values", join(dir, "values.json"), "--tasks", join(dir, "tasks.json"), "--gate-receipt", gOut, "--records", join(dir, "run-records.json"), "--pins", join(dir, "run-pins.json"), "--executed-at", RUN_TIME]);
  assert.equal(rRefused.status, 2);
  assert.match(rRefused.stdout, /TEST_ONLY_ON_REAL_PATH/);

  // score-run with --allow-test-only -> PASS (exit 0)
  const rOk = runCli(["score-run", "--values", join(dir, "values.json"), "--tasks", join(dir, "tasks.json"), "--gate-receipt", gOut, "--records", join(dir, "run-records.json"), "--pins", join(dir, "run-pins.json"), "--executed-at", RUN_TIME, "--allow-test-only"]);
  assert.equal(rOk.status, 0, rOk.stderr);
  assert.match(rOk.stdout, /"verdict":"PASS"/);
});

// ── 12. Gate G1 follow-up (R3, relay #38 item 10B) ──
function makeG1RefusalRecords(b) {
  const rec = structuredClone(b.gateRecords);
  rec.sessions[0].stop_reason = "refusal";
  return rec;
}

test("G1 follow-up (R3): attempt 1 below bound and spend cap allows retry", () => {
  const b = validBaseRun();
  const r = scoreGate({
    values: b.values,
    taskManifest: b.tasks,
    gateRecords: makeG1RefusalRecords(b),
    pins: b.gatePins,
    executedAt: GATE_TIME,
    attempt: 1,
    spendSoFarUsd: 1.0,
    instrument: INS,
    allowTestOnly: true,
  });
  assert.equal(r.verdict, "GATE_INCONCLUSIVE");
  assert.equal(r.step, "G1");
  assert.equal(r.close_not_answered_within_bound, false);
  assert.match(r.follow_up, /a new candidate baseline set may be tried only while attempts \(G1 and G2 alike\) remain below gate_attempt_bound and spend below gate_cost_cap_usd/);
});

test("G1 follow-up (R3): attempt at gate_attempt_bound closes as at G2", () => {
  const b = validBaseRun();
  const r = scoreGate({
    values: b.values,
    taskManifest: b.tasks,
    gateRecords: makeG1RefusalRecords(b),
    pins: b.gatePins,
    executedAt: GATE_TIME,
    attempt: b.values.gate_attempt_bound,
    spendSoFarUsd: 1.0,
    instrument: INS,
    allowTestOnly: true,
  });
  assert.equal(r.verdict, "GATE_INCONCLUSIVE");
  assert.equal(r.step, "G1");
  assert.equal(r.close_not_answered_within_bound, true);
  assert.match(r.follow_up, /not answered within the registered bound; M-GATE and the run it gates are unmet/);
});

test("G1 follow-up (R3): spend at gate_cost_cap_usd closes as at G2", () => {
  const b = validBaseRun();
  const r = scoreGate({
    values: b.values,
    taskManifest: b.tasks,
    gateRecords: makeG1RefusalRecords(b),
    pins: b.gatePins,
    executedAt: GATE_TIME,
    attempt: 1,
    spendSoFarUsd: b.values.gate_cost_cap_usd,
    instrument: INS,
    allowTestOnly: true,
  });
  assert.equal(r.verdict, "GATE_INCONCLUSIVE");
  assert.equal(r.step, "G1");
  assert.equal(r.close_not_answered_within_bound, true);
  assert.match(r.follow_up, /not answered within the registered bound; M-GATE and the run it gates are unmet/);
});

// Last: zero network calls left this process.
test("no request left this process: global fetch was never called", () => {
  assert.deepEqual(GLOBAL_FETCH_CALLS, []);
});
