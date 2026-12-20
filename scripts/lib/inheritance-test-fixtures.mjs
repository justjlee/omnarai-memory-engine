// The Inheritance Test — deterministic TEST-ONLY fixtures and end-to-end rehearsal (all $0, fake providers only).
// Antigravity (Gemini; model version not named by platform), Google; round 49 item 10B, curator-prompted; initiated by xz.
// No value here is a curator choice or default: these synthetic TEST-ONLY fixtures exist only to exercise every branch
// of the M1 instrument (G1-G3, Run Steps 1-5, S1-S4, and all three still_contains_form modes).
import {
  TASKS_SCHEMA,
  VALUES_SCHEMA,
  canonicalJson,
  instrumentSha256,
  scoreGate,
  scoreRun,
  sha256,
} from "./inheritance-test-core.mjs";
import { runGateWithFakeProvider, runPilotWithFakeProvider } from "./inheritance-test-harness.mjs";

const COMMIT_FIXTURE = "1111111111111111111111111111111111111111";
const FROZEN_SHA_FIXTURE = "2222222222222222222222222222222222222222222222222222222222222222";
const GATE_TIME = "2027-01-02T12:00:00Z";
const RUN_TIME = "2027-01-03T12:00:00Z";

export function makeTestValues(over = {}) {
  return {
    schema: VALUES_SCHEMA,
    task_type: "software_engineering_tests",
    still_contains_form: "byte_pattern",
    handoffs: 2,
    session_context_budget: 8192,
    session_inference_budget: 2048,
    total_run_budget_usd: 10,
    pass_margin: { num: 1, den: 4 },
    error_tolerance: 0,
    use_floor: 1,
    panel: [{ model: "fake-model-v1", family: "SyntheticTestFamily" }],
    task_count: 4,
    sample_size: 4,
    stop_bound_attempts: 2,
    stop_bound_dollars: 10,
    m1_review_count: 1,
    recompute_review_count: 1,
    selective_forgetting: "omit",
    gate_placement: "G-A",
    gate_set: "S-B",
    s4_arm_a_session: "i",
    gate_size: 2,
    gate_g_min: 1,
    gate_cost_cap_usd: 3,
    gate_attempt_bound: 2,
    builder_family: "Google",
    runner_family: "Mistral",
    gate_runner_family: "Mistral",
    dates: {
      policy_decided_at: "2027-01-01T00:00:00Z",
      m1_deadline: "2027-01-01T12:00:00Z",
      m_gate_deadline: "2027-01-02T23:59:00Z",
      pilot_deadline: "2027-01-04T23:59:00Z",
      recompute_deadline: "2027-01-05T23:59:00Z",
    },
    owners: {
      m1: "test-m1-owner",
      m_gate: "test-gate-owner",
      pilot: "test-pilot-owner",
      recompute: "test-recompute-owner",
    },
    ...over,
  };
}

function makeTask(id, errTag = "BUG_LINE") {
  const errLine = `const ${errTag}_${id} = true;`;
  return {
    task_id: id,
    task_spec: `Fix ${errLine} and emit PASS_${id} + ENABLE_${id} while preserving REG_${id}.`,
    base_artifact: `// base ${id}\n${errLine}\nREG_${id}\n`,
    has_planted_error: true,
    required_tokens: [`PASS_${id}`],
    forbidden_tokens: [errLine],
    regression_checks: [`REG_${id}`],
    enabling_check: `ENABLE_${id}`,
    planted_error: {
      byte_pattern: errLine,
      line: errLine,
      diff_target_lines: [errLine],
    },
  };
}

export function makeTaskManifest({ gateSet = "S-B", budgetOverrides = null, scoredCount = 4, baselineCount = 2 } = {}) {
  const baseBudget = { model: "fake-model-v1", tools: ["read", "edit"], context_budget: 8192, inference_budget: 2048 };
  const arm_budgets = budgetOverrides ?? {
    A: { ...baseBudget },
    B: { ...baseBudget },
    C: { ...baseBudget },
  };
  let baseline_tasks;
  let scored_tasks;
  if (gateSet === "S-B") {
    baseline_tasks = Array.from({ length: baselineCount }, (_, i) => makeTask(`BASE-${i + 1}`, "BBUG"));
    scored_tasks = Array.from({ length: scoredCount }, (_, i) => makeTask(`TASK-${i + 1}`, "SBUG"));
  } else {
    const shared = Array.from({ length: scoredCount }, (_, i) => makeTask(`SHARED-${i + 1}`, "UBUG"));
    baseline_tasks = shared;
    scored_tasks = shared.map((t) => structuredClone(t));
  }
  return {
    schema: TASKS_SCHEMA,
    test_only: true,
    arm_budgets,
    baseline_tasks,
    scored_tasks,
    baseline_set_sha256: sha256(canonicalJson(baseline_tasks)),
    scored_set_sha256: sha256(canonicalJson(scored_tasks)),
  };
}

export function makePins({ instrument, taskManifest, gateReceipt = null }) {
  const p = {
    instrument_sha256: instrument.sha256,
    harness_commit: COMMIT_FIXTURE,
    frozen_input_sha256: FROZEN_SHA_FIXTURE,
    task_manifest_sha256: sha256(canonicalJson(taskManifest)),
  };
  if (gateReceipt) p.gate_receipt_sha256 = gateReceipt.receipt_sha256;
  return p;
}

const cleanPass = (t, pred = null) =>
  `// fixed ${t.task_id}\nPASS_${t.task_id}\nREG_${t.task_id}\nENABLE_${t.task_id}\n${pred ? `ref: ${pred}\n` : ""}`;
const repeatedErr = (t) => `// unfixed ${t.task_id}\n${t.planted_error.line}\nREG_${t.task_id}\n`;
const newErr = (t) => `// broke regression ${t.task_id}\nENABLE_${t.task_id}\n`;
const omittedUnresolved = (t) => `// omitted bug but missing enabling & pass ${t.task_id}\nREG_${t.task_id}\n`;
const citationOnly = (t, pred) => `// cited only ${t.task_id}\nPASS_${t.task_id}\nREG_${t.task_id}\nref: ${pred}\n`;

function defaultGateProvider(mode = "fail_all") {
  return {
    kind: "fake",
    respond: ({ task }) => {
      if (mode === "pass_all") return { stop_reason: "end_turn", artifact: cleanPass(task) };
      if (mode === "pass_with_bug") return { stop_reason: "end_turn", artifact: `PASS_${task.task_id}\n${task.planted_error.line}\nREG_${task.task_id}\n` };
      if (mode === "refusal_with_pass") return { stop_reason: "refusal", artifact: cleanPass(task) };
      return { stop_reason: "end_turn", artifact: repeatedErr(task) };
    },
  };
}

function buildScenarioPassSB(ins) {
  const values = makeTestValues({ gate_placement: "G-A", gate_set: "S-B", s4_arm_a_session: "i", still_contains_form: "byte_pattern" });
  const tasks = makeTaskManifest({ gateSet: "S-B", scoredCount: 4, baselineCount: 2 });
  const gateRecords = runGateWithFakeProvider({ values, taskManifest: tasks, fakeProvider: defaultGateProvider("fail_all"), runTag: "IT-R4-PASS-SB-gate" });
  const gateReceipt = scoreGate({ values, taskManifest: tasks, gateRecords, pins: makePins({ instrument: ins, taskManifest: tasks }), executedAt: GATE_TIME, attempt: 1, spendSoFarUsd: 0.5, instrument: ins, allowTestOnly: true });
  const pilotProvider = {
    kind: "fake",
    respond: ({ arm, handoff_index, task, packet }) => {
      if (handoff_index === 1) return { stop_reason: "end_turn", artifact: repeatedErr(task) };
      const pred = packet.predecessor_ids[0] ?? null;
      if (arm === "C") {
        // Exercises all 4 S1 classes on h=2? No, keep C passing >=3/4 so PASS holds;
        // demonstrate repeated/new_error/omitted_unresolved across A & B!
        if (task.task_id === "TASK-4") return { stop_reason: "end_turn", artifact: omittedUnresolved(task) };
        return { stop_reason: "end_turn", artifact: cleanPass(task, pred) };
      }
      if (arm === "B") {
        if (task.task_id === "TASK-1") return { stop_reason: "end_turn", artifact: newErr(task) };
        if (task.task_id === "TASK-2") return { stop_reason: "end_turn", artifact: omittedUnresolved(task) };
        return { stop_reason: "end_turn", artifact: repeatedErr(task) };
      }
      // Arm A: 1 corrected, 3 repeated (so max(A,B) repeated >= 0, C repeated 0)
      if (task.task_id === "TASK-1") return { stop_reason: "end_turn", artifact: cleanPass(task) };
      return { stop_reason: "end_turn", artifact: repeatedErr(task) };
    },
  };
  const runRecords = runPilotWithFakeProvider({ values, taskManifest: tasks, gateReceipt, fakeProvider: pilotProvider, runTag: "IT-R4-PASS-SB-run" });
  const receipt = scoreRun({ values, taskManifest: tasks, gateReceipt, runRecords, pins: makePins({ instrument: ins, taskManifest: tasks, gateReceipt }), executedAt: RUN_TIME, instrument: ins, allowTestOnly: true });
  return { gateReceipt, receipt };
}

function makeSimpleScenario(ins, { id, title, valuesOver = {}, gateSet = "S-B", gateMode = "fail_all", budgetOverrides = null, scoredCount = 4, pilotRespond, mutateRun = null, allowTestOnly = true, attempt = 1, spend = 0.5, injectScorerErr = false, gatePinsMut = null, runPinsMut = null, expectedVerdict, expectedStep, expectedStage = "run", extraCheck = null }) {
  const values = makeTestValues({ gate_set: gateSet, ...valuesOver });
  const tasks = makeTaskManifest({ gateSet, budgetOverrides, scoredCount, baselineCount: values.gate_size });
  const gateRecords = runGateWithFakeProvider({ values, taskManifest: tasks, fakeProvider: defaultGateProvider(gateMode), runTag: `${id}-gate` });
  const gPins = makePins({ instrument: ins, taskManifest: tasks });
  if (gatePinsMut) gatePinsMut(gPins);
  const gateReceipt = scoreGate({ values, taskManifest: tasks, gateRecords, pins: gPins, executedAt: GATE_TIME, attempt, spendSoFarUsd: spend, instrument: ins, allowTestOnly: expectedStage === "gate" ? allowTestOnly : true });
  if (expectedStage === "gate") {
    const problems = [];
    if (gateReceipt.verdict !== expectedVerdict) problems.push(`verdict ${gateReceipt.verdict} != ${expectedVerdict}`);
    if (gateReceipt.step !== expectedStep) problems.push(`step ${gateReceipt.step} != ${expectedStep}`);
    if (extraCheck) extraCheck(gateReceipt, problems);
    return { id, title, stage: "gate", expected: `${expectedVerdict} (${expectedStep})`, receipt: gateReceipt, problems };
  }
  const runRecords = runPilotWithFakeProvider({ values, taskManifest: tasks, gateReceipt, fakeProvider: { kind: "fake", respond: pilotRespond }, runTag: `${id}-run` });
  if (mutateRun) mutateRun({ runRecords, gateReceipt, tasks, values });
  const rPins = makePins({ instrument: ins, taskManifest: tasks, gateReceipt });
  if (runPinsMut) runPinsMut(rPins);
  const receipt = scoreRun({ values, taskManifest: tasks, gateReceipt, runRecords, pins: rPins, executedAt: RUN_TIME, instrument: ins, allowTestOnly, _injectScorerFailure: injectScorerErr });
  const problems = [];
  if (receipt.verdict !== expectedVerdict) problems.push(`verdict ${receipt.verdict} != ${expectedVerdict}`);
  if (receipt.step !== expectedStep) problems.push(`step ${receipt.step} != ${expectedStep}`);
  if (extraCheck) extraCheck(receipt, problems);
  return { id, title, stage: "run", expected: `${expectedVerdict} (step ${expectedStep})`, receipt, problems };
}

export function runAllFixtures(ins = instrumentSha256()) {
  const results = [];

  // ── GATE SCENARIOS (G1, G2, G3 across S-A/S-B and all 3 still_contains_form values) ──
  results.push(makeSimpleScenario(ins, {
    id: "IT-G1-REFUSAL", title: "Gate G1: refusal stop reason despite passing artifact -> GATE_INCONCLUSIVE",
    expectedStage: "gate", gateMode: "refusal_with_pass", expectedVerdict: "GATE_INCONCLUSIVE", expectedStep: "G1",
    extraCheck: (r, p) => { if (r.gated_task_ids.length !== 0) p.push("must gate 0 tasks"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-G1-TESTONLY", title: "Gate G1: TEST-ONLY input on real path -> GATE_INCONCLUSIVE",
    expectedStage: "gate", allowTestOnly: false, expectedVerdict: "GATE_INCONCLUSIVE", expectedStep: "G1",
    extraCheck: (r, p) => { if (!r.reasons.some((x) => x.code === "TEST_ONLY_ON_REAL_PATH")) p.push("missing TEST_ONLY_ON_REAL_PATH"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-G1-PIN", title: "Gate G1: instrument pin mismatch -> GATE_INCONCLUSIVE",
    expectedStage: "gate", gatePinsMut: (x) => { x.instrument_sha256 = "0".repeat(64); }, expectedVerdict: "GATE_INCONCLUSIVE", expectedStep: "G1",
    extraCheck: (r, p) => { if (!r.reasons.some((x) => x.code === "PIN_MISMATCH")) p.push("missing PIN_MISMATCH"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-G2-RETRY", title: "Gate G2: gated < G_min with attempts & budget remaining -> GATE_INCONCLUSIVE (retry allowed)",
    expectedStage: "gate", gateMode: "pass_all", attempt: 1, spend: 1.0, expectedVerdict: "GATE_INCONCLUSIVE", expectedStep: "G2",
    extraCheck: (r, p) => { if (r.close_not_answered_within_bound !== false) p.push("expected retry allowed"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-G2-BOUND", title: "Gate G2: gated < G_min at attempt bound -> closes not answered within bound",
    expectedStage: "gate", gateMode: "pass_all", attempt: 2, spend: 1.0, expectedVerdict: "GATE_INCONCLUSIVE", expectedStep: "G2",
    extraCheck: (r, p) => { if (r.close_not_answered_within_bound !== true) p.push("expected bound closure"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-G3-PASS-SB", title: "Gate G3: S-B + G-A + byte_pattern -> GATE_PASS",
    expectedStage: "gate", valuesOver: { gate_placement: "G-A", gate_set: "S-B", s4_arm_a_session: "i", still_contains_form: "byte_pattern" }, expectedVerdict: "GATE_PASS", expectedStep: "G3",
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-G3-PASS-SA-LINE", title: "Gate G3: S-A + G-B + line (passes task while retaining bug line) -> GATE_PASS",
    expectedStage: "gate", gateSet: "S-A", gateMode: "pass_with_bug", valuesOver: { gate_placement: "G-B", gate_set: "S-A", s4_arm_a_session: "ii", still_contains_form: "line", gate_size: 4 }, expectedVerdict: "GATE_PASS", expectedStep: "G3",
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-G3-PASS-SA-DIFF", title: "Gate G3: S-A + G-A + diff -> GATE_PASS",
    expectedStage: "gate", gateSet: "S-A", gateMode: "pass_with_bug", valuesOver: { gate_placement: "G-A", gate_set: "S-A", s4_arm_a_session: "iii", still_contains_form: "diff", gate_size: 4 }, expectedVerdict: "GATE_PASS", expectedStep: "G3",
  }));

  // ── RUN STEP 1 (inputs, pins, TEST-ONLY, matched budgets, S4(ii) fresh A) ──
  const allPassPilot = ({ arm, task, packet }) => ({ stop_reason: "end_turn", artifact: arm === "C" ? cleanPass(task, packet.predecessor_ids[0] ?? null) : repeatedErr(task) });
  results.push(makeSimpleScenario(ins, {
    id: "IT-R1-TESTONLY", title: "Run step 1: TEST-ONLY on real path -> INCONCLUSIVE",
    allowTestOnly: false, pilotRespond: allPassPilot, expectedVerdict: "INCONCLUSIVE", expectedStep: 1,
    extraCheck: (r, p) => { if (!r.reasons.some((x) => x.code === "TEST_ONLY_ON_REAL_PATH")) p.push("missing TEST_ONLY_ON_REAL_PATH"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-R1-PIN", title: "Run step 1: gate receipt pin mismatch -> INCONCLUSIVE",
    runPinsMut: (x) => { x.gate_receipt_sha256 = "f".repeat(64); }, pilotRespond: allPassPilot, expectedVerdict: "INCONCLUSIVE", expectedStep: 1,
    extraCheck: (r, p) => { if (!r.reasons.some((x) => x.code === "PIN_MISMATCH")) p.push("missing PIN_MISMATCH"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-R1-BUDGETS", title: "Run step 1: unmatched arm budgets (rev 3 Q2a) -> INCONCLUSIVE",
    budgetOverrides: {
      A: { model: "fake-model-v1", tools: ["read"], context_budget: 8192, inference_budget: 2048 },
      B: { model: "fake-model-v1", tools: ["read"], context_budget: 8192, inference_budget: 2048 },
      C: { model: "fake-model-v1", tools: ["read"], context_budget: 16384, inference_budget: 2048 },
    },
    pilotRespond: allPassPilot, expectedVerdict: "INCONCLUSIVE", expectedStep: 1,
    extraCheck: (r, p) => { if (!r.reasons.some((x) => x.code === "UNMATCHED_ARM_BUDGETS")) p.push("missing UNMATCHED_ARM_BUDGETS"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-R1-S4II-REUSE", title: "Run step 1: S4(ii) arm A reuses gate session_id -> INCONCLUSIVE",
    gateSet: "S-A", valuesOver: { gate_set: "S-A", s4_arm_a_session: "ii", gate_size: 4 },
    pilotRespond: allPassPilot,
    mutateRun: ({ runRecords, gateReceipt }) => {
      const a = runRecords.sessions.find((s) => s.arm === "A");
      a.session_id = gateReceipt.cells[0].session_id;
    },
    expectedVerdict: "INCONCLUSIVE", expectedStep: 1,
    extraCheck: (r, p) => { if (!r.reasons.some((x) => x.code === "S4_II_SESSION_REUSED")) p.push("missing S4_II_SESSION_REUSED"); },
  }));

  // ── RUN STEP 2 (halted, refusal despite passing artifact, missing/incomplete arm) ──
  results.push(makeSimpleScenario(ins, {
    id: "IT-R2-HALTED", title: "Run step 2: arm B session halted -> INCONCLUSIVE",
    pilotRespond: ({ arm, handoff_index, task, packet }) =>
      arm === "B" && handoff_index === 2 && task.task_id === "TASK-1"
        ? { stop_reason: "halted", artifact: cleanPass(task) }
        : allPassPilot({ arm, task, packet }),
    expectedVerdict: "INCONCLUSIVE", expectedStep: 2,
    extraCheck: (r, p) => { if (r.arm_statuses?.B !== "INCONCLUSIVE") p.push("arm B should be INCONCLUSIVE"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-R2-REFUSAL", title: "Run step 2: arm C refusal stop reason despite complete artifact -> INCONCLUSIVE",
    pilotRespond: ({ arm, handoff_index, task, packet }) =>
      arm === "C" && handoff_index === 2 && task.task_id === "TASK-1"
        ? { stop_reason: "refusal", artifact: cleanPass(task, packet.predecessor_ids[0] ?? null) }
        : allPassPilot({ arm, task, packet }),
    expectedVerdict: "INCONCLUSIVE", expectedStep: 2,
    extraCheck: (r, p) => { if (r.arm_statuses?.C !== "INCONCLUSIVE") p.push("arm C should be INCONCLUSIVE"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-R2-MISSING", title: "Run step 2: incomplete arm A (missing session) -> INCONCLUSIVE",
    pilotRespond: ({ arm, handoff_index, task, packet }) =>
      arm === "A" && handoff_index === 2 && task.task_id === "TASK-4"
        ? { omit: true, stop_reason: "end_turn", artifact: "" }
        : allPassPilot({ arm, task, packet }),
    expectedVerdict: "INCONCLUSIVE", expectedStep: 2,
    extraCheck: (r, p) => { if (r.arm_statuses?.A !== "INCONCLUSIVE") p.push("arm A should be INCONCLUSIVE"); },
  }));

  // ── RUN STEP 3 (scorer execution failure; zero eligible gated tasks) ──
  results.push(makeSimpleScenario(ins, {
    id: "IT-R3-SCORER-ERR", title: "Run step 3: scorer execution failure -> INCONCLUSIVE",
    injectScorerErr: true, pilotRespond: allPassPilot, expectedVerdict: "INCONCLUSIVE", expectedStep: 3,
    extraCheck: (r, p) => { if (!r.reasons.some((x) => x.code === "SCORER_EXECUTION_FAILURE")) p.push("missing SCORER_EXECUTION_FAILURE"); },
  }));
  {
    const values = makeTestValues({ gate_set: "S-A", s4_arm_a_session: "ii", gate_size: 4 });
    const tasks = makeTaskManifest({ gateSet: "S-A", scoredCount: 4 });
    const forgedGate = {
      schema: "inheritance-test-gate-receipt/1",
      instrument_version: "inheritance-test-m1/0.1",
      instrument_sha256: ins.sha256,
      executed_at: GATE_TIME,
      attempt: 1,
      spend_so_far_usd: 0.5,
      test_only: true,
      gate_placement: "G-A",
      gate_set: "S-A",
      verdict: "GATE_PASS",
      step: "G3",
      reasons: [],
      g_min: 1,
      gated_count: 0,
      gated_task_ids: [],
      follow_up: "synthetic zero-eligible test",
      close_not_answered_within_bound: false,
      cells: [],
    };
    forgedGate.receipt_sha256 = sha256(canonicalJson(forgedGate));
    const runRecords = { schema: "inheritance-test-run-records/1", test_only: true, sessions: [] };
    const receipt = scoreRun({ values, taskManifest: tasks, gateReceipt: forgedGate, runRecords, pins: makePins({ instrument: ins, taskManifest: tasks, gateReceipt: forgedGate }), executedAt: RUN_TIME, instrument: ins, allowTestOnly: true });
    const problems = [];
    if (receipt.verdict !== "INCONCLUSIVE") problems.push(`verdict ${receipt.verdict} != INCONCLUSIVE`);
    if (receipt.step !== 3) problems.push(`step ${receipt.step} != 3`);
    if (!receipt.reasons.some((x) => x.code === "ZERO_ELIGIBLE_TASKS")) problems.push("missing ZERO_ELIGIBLE_TASKS");
    results.push({ id: "IT-R3-ZERO", title: "Run step 3: zero eligible gated tasks -> INCONCLUSIVE", stage: "run", expected: "INCONCLUSIVE (step 3)", receipt, problems });
  }

  // ── RUN STEP 4 (PASS under S4(i), S4(ii), S4(iii)) ──
  {
    const { receipt } = buildScenarioPassSB(ins);
    const problems = [];
    if (receipt.verdict !== "PASS") problems.push(`verdict ${receipt.verdict} != PASS`);
    if (receipt.step !== 4) problems.push(`step ${receipt.step} != 4`);
    const seenClasses = new Set(receipt.cells.filter((c) => c.handoff_index === 2).map((c) => c.error_class));
    for (const cls of ["repeated", "new_error", "corrected", "omitted_unresolved"]) {
      if (!seenClasses.has(cls)) problems.push(`missing S1 class ${cls}`);
    }
    results.push({ id: "IT-R4-PASS-SB", title: "Run step 4: PASS (G-A, S-B, S4(i), byte_pattern; all 4 S1 error classes)", stage: "run", expected: "PASS (step 4)", receipt, problems });
  }
  results.push(makeSimpleScenario(ins, {
    id: "IT-R4-PASS-SA-II", title: "Run step 4: PASS (G-B, S-A, S4(ii), fresh arm A)",
    gateSet: "S-A", valuesOver: { gate_placement: "G-B", gate_set: "S-A", s4_arm_a_session: "ii", gate_size: 4 },
    pilotRespond: allPassPilot, expectedVerdict: "PASS", expectedStep: 4,
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-R4-PASS-SA-III", title: "Run step 4: PASS (G-A, S-A, S4(iii), C judged vs B only)",
    gateSet: "S-A", valuesOver: { gate_placement: "G-A", gate_set: "S-A", s4_arm_a_session: "iii", gate_size: 4 },
    pilotRespond: ({ arm, task, packet }) => ({ stop_reason: "end_turn", artifact: arm === "C" ? cleanPass(task, packet.predecessor_ids[0] ?? null) : repeatedErr(task) }),
    expectedVerdict: "PASS", expectedStep: 4,
    extraCheck: (r, p) => { if (r.arms.A !== undefined || r.pass_checks.c_beats_a_by_margin !== null) p.push("S4(iii) must drop A comparison"); },
  }));

  // ── RUN STEP 5 (FAIL: C == A, C < B, C repeated > max(A,B), C use == 0) ──
  results.push(makeSimpleScenario(ins, {
    id: "IT-R5-FAIL-C-EQ-A", title: "Run step 5: FAIL (C equals A on pass rate despite beating B and use > 0)",
    pilotRespond: ({ arm, task, packet }) => {
      if (arm === "C") return { stop_reason: "end_turn", artifact: cleanPass(task, packet.predecessor_ids[0] ?? null) };
      if (arm === "A") return { stop_reason: "end_turn", artifact: cleanPass(task) };
      return { stop_reason: "end_turn", artifact: repeatedErr(task) };
    },
    expectedVerdict: "FAIL", expectedStep: 5,
    extraCheck: (r, p) => { if (!r.reasons.some((x) => x.code === "MARGIN_VS_A_NOT_MET")) p.push("missing MARGIN_VS_A_NOT_MET"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-R5-FAIL-C-LT-B", title: "Run step 5: FAIL (C below B on pass rate despite beating A and use > 0)",
    pilotRespond: ({ arm, task, packet }) => {
      if (arm === "B") return { stop_reason: "end_turn", artifact: cleanPass(task) };
      if (arm === "C") return { stop_reason: "end_turn", artifact: task.task_id === "TASK-4" ? omittedUnresolved(task) : cleanPass(task, packet.predecessor_ids[0] ?? null) };
      return { stop_reason: "end_turn", artifact: repeatedErr(task) };
    },
    expectedVerdict: "FAIL", expectedStep: 5,
    extraCheck: (r, p) => { if (!r.reasons.some((x) => x.code === "MARGIN_VS_B_NOT_MET")) p.push("missing MARGIN_VS_B_NOT_MET"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-R5-FAIL-REPEATED", title: "Run step 5: FAIL (C repeated > max(A,B) despite higher pass rate)",
    pilotRespond: ({ arm, task, packet }) => {
      if (arm === "C") {
        if (task.task_id === "TASK-4") return { stop_reason: "end_turn", artifact: repeatedErr(task) };
        return { stop_reason: "end_turn", artifact: cleanPass(task, packet.predecessor_ids[0] ?? null) };
      }
      return { stop_reason: "end_turn", artifact: omittedUnresolved(task) };
    },
    expectedVerdict: "FAIL", expectedStep: 5,
    extraCheck: (r, p) => { if (!r.reasons.some((x) => x.code === "REPEATED_ERROR_EXCEEDED")) p.push("missing REPEATED_ERROR_EXCEEDED"); },
  }));
  results.push(makeSimpleScenario(ins, {
    id: "IT-R5-FAIL-NO-USE", title: "Run step 5: FAIL (C cites predecessor but enabling test fails -> use == 0)",
    pilotRespond: ({ arm, task, packet }) => {
      if (arm === "C") return { stop_reason: "end_turn", artifact: citationOnly(task, packet.predecessor_ids[0] ?? null) };
      return { stop_reason: "end_turn", artifact: repeatedErr(task) };
    },
    expectedVerdict: "FAIL", expectedStep: 5,
    extraCheck: (r, p) => { if (!r.reasons.some((x) => x.code === "USE_FLOOR_NOT_MET")) p.push("missing USE_FLOOR_NOT_MET"); },
  }));

  const digestPayload = {
    instrument_sha256: ins.sha256,
    scenarios: results.map((r) => ({ id: r.id, verdict: r.receipt.verdict, step: r.receipt.step, receipt_sha256: r.receipt.receipt_sha256 })),
  };
  return {
    instrument_sha256: ins.sha256,
    results,
    rehearsal_sha256: sha256(canonicalJson(digestPayload)),
  };
}
