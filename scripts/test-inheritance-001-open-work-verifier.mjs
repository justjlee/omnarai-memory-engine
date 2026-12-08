// Hermetic tests for the Inheritance Study 001 Open Work verifier ("is1-data-only").
// $0, no network, no clock, no model calls:
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-open-work-verifier.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  IS1_VERIFIER_ID,
  IS1_VERIFIER_VERSION,
  IS1_INTERPRETER_SHA256,
  IS1_DATA_ONLY_VERIFIER,
  STAGE_A_SCORED_SCHEMA,
  VERIFIER_SCHEMA,
  CURATOR_INPUT_KEYS,
  CuratorInputError,
  validateVerifierCompat,
  validateReceiptCompat,
  validateCuratorInputs,
  sealOpenWorkRecord,
  isOpenWorkRecordIntact,
  mintReceiptId,
  exactOneSidedSignP,
  scoreRuledOutItem,
  scoreStageARecords,
  evaluateStageAPilot,
  buildVerifierReceipt,
  resultsSummaryInput,
} from "./inheritance-001/lib/open-work-verifier.mjs";
import { runProgram, formatValue } from "./inheritance-001/lib/dsl.mjs";
import { VERIFIER as INNER_VERIFIER } from "./inheritance-001/lib/verify.mjs";

const EXECUTED_AT = "2026-12-15T12:00:00.000Z";
const SUBJECT = {
  claimEventId: "OMN-WE-1796750000000-11223344",
  footprintId: "OMN-FP-1796749000000-aabbccdd",
  contentSha256: "a".repeat(64),
};

// Build 10 deterministic synthetic string tasks (each with 3 public examples and 8 hidden checks).
const GOOD_PROG = [{ op: "reverse" }];
const BAD_PROG = [{ op: "sort" }];

function makeSealedIndex(n = 10) {
  const m = new Map();
  for (let i = 1; i <= n; i++) {
    const id = `CAL003-T${String(i).padStart(2, "0")}`;
    const examples = ["abc", "defg", "xyz"].map((inp) => ({ input: inp, output: formatValue(runProgram(GOOD_PROG, inp, "str"), "str") }));
    const checks = Array.from({ length: 8 }, (_, k) => {
      const inp = `t${i}c${k}ab`;
      return { input: inp, output: formatValue(runProgram(GOOD_PROG, inp, "str"), "str") };
    });
    m.set(id, { id, domain: "str", examples, checks });
  }
  return m;
}

const SEALED = makeSealedIndex(10);
const TASK_IDS = [...SEALED.keys()];

// Helper: build a valid scored Stage A output with explicit per-family arm call code arrays.
// Each array has length n, with entries in CALL_CODES ("SUCCESS" gets GOOD_PROG and 8/8 checks).
function makeScoredFixture(spec, { ruledOutSupportedByFamily = {} } = {}) {
  const records = [];
  for (const [family, arms] of Object.entries(spec)) {
    for (const arm of ["control", "treatment"]) {
      const codes = arms[arm];
      const roCount = arm === "treatment" ? (ruledOutSupportedByFamily[family] ?? 0) : 0;
      codes.forEach((code, idx) => {
        const verified = code === "SUCCESS";
        records.push({
          family,
          model_id: `${family}-model`,
          arm,
          task_id: TASK_IDS[idx],
          domain: "str",
          code,
          verified,
          checks_passed: verified ? 8 : 0,
          checks_total: 8,
          program: verified ? GOOD_PROG : code === "WRONG" ? BAD_PROG : null,
          family_mismatch: false,
          ruled_out: arm === "treatment"
            ? { status: idx < roCount ? "SUPPORTED" : "UNSUPPORTED", example_index: 0, output: "x", reason: idx < roCount ? null : "MATCHES_EXAMPLE_OUTPUT" }
            : null,
          evaluation_sha256: null,
          detail: verified ? null : code,
        });
      });
    }
  }
  return {
    schema: STAGE_A_SCORED_SCHEMA,
    study_id: "IS1-STAGE-A-FIXTURE",
    interpreter_sha256: IS1_INTERPRETER_SHA256,
    records,
  };
}

const codes = (nOk, extra = [], total = 10) => [
  ...Array(nOk).fill("SUCCESS"),
  ...extra,
  ...Array(Math.max(0, total - nOk - extra.length)).fill("WRONG"),
];

function baseCuratorInputs(overrides = {}) {
  return {
    expected_tasks_per_family: 10,
    locked_baselines: {
      "google-gemini": { verified: 9, assigned: 10, source: "IS1-PROBE-CAL-003 (OMN-FP-1796692526575-b647c236, flag F1)" },
      deepseek: { verified: 0, assigned: 10, source: "IS1-PROBE-CAL-003 (OMN-FP-1796692526575-b647c236, flag F1)" },
    },
    min_families_beating_baseline: 2,
    outcome_baseline_pass_control_not_beaten: "inconclusive",
    outcome_partial_family_pass: "inconclusive",
    outcome_instrument_fault: "inconclusive",
    outcome_api_errors_decisive: "inconclusive",
    ruled_out_min_supported: 6,
    ...overrides,
  };
}

function makeReceipt(evaluation, runId = "stage-a-fixture-01", cost = { usd: 1.25, cpu_ms: 42 }) {
  return buildVerifierReceipt(evaluation, {
    receiptId: mintReceiptId(1796750000100, Buffer.from("01020304", "hex")),
    ...SUBJECT,
    executedAt: EXECUTED_AT,
    runId,
    cost,
  });
}

test("[V1] IS1_DATA_ONLY_VERIFIER definition matches work-verifier/1.0 and pins verify.mjs + dsl.mjs", () => {
  assert.equal(IS1_DATA_ONLY_VERIFIER.id, IS1_VERIFIER_ID);
  assert.equal(IS1_DATA_ONLY_VERIFIER.id, "is1-data-only");
  assert.equal(IS1_DATA_ONLY_VERIFIER.kind, "deterministic-test");
  assert.equal(IS1_DATA_ONLY_VERIFIER.lineage_id, null);
  assert.equal(IS1_DATA_ONLY_VERIFIER.method.version, IS1_VERIFIER_VERSION);
  assert.equal(IS1_INTERPRETER_SHA256, INNER_VERIFIER.code_sha256);
  assert.ok(IS1_DATA_ONLY_VERIFIER.description.includes(INNER_VERIFIER.code_sha256.slice(0, 16)));

  const registered = sealOpenWorkRecord({
    schema: VERIFIER_SCHEMA,
    ...IS1_DATA_ONLY_VERIFIER,
    registered_by: { kind: "curator", id: "xz" },
    registered_at: EXECUTED_AT,
  });
  assert.deepEqual(validateVerifierCompat(registered), []);
  assert.equal(isOpenWorkRecordIntact(registered), true);
});

test("[V2] curator inputs have zero defaults: every missing, unknown, or out-of-range field is refused", () => {
  assert.deepEqual(validateCuratorInputs(baseCuratorInputs()), []);

  // Every required key omitted must throw CuratorInputError.
  for (const key of CURATOR_INPUT_KEYS) {
    const partial = baseCuratorInputs();
    delete partial[key];
    assert.throws(() => evaluateStageAPilot(makeScoredFixture({}), partial), CuratorInputError, `missing ${key} throws`);
  }

  // Unknown key refused.
  assert.ok(validateCuratorInputs(baseCuratorInputs({ extra_choice: true })).some((m) => /unknown curator input/.test(m)));

  // Fewer than 2 families refused (M1 requires at least two model families).
  const oneFam = baseCuratorInputs({
    locked_baselines: { deepseek: { verified: 0, assigned: 10, source: "audit" } },
  });
  assert.ok(validateCuratorInputs(oneFam).some((m) => /at least 2 producer model families/.test(m)));

  // min_families_beating_baseline < 2 or > family count refused.
  assert.ok(validateCuratorInputs(baseCuratorInputs({ min_families_beating_baseline: 1 })).some((m) => /integer >= 2/.test(m)));
  assert.ok(validateCuratorInputs(baseCuratorInputs({ min_families_beating_baseline: 3 })).some((m) => /cannot exceed/.test(m)));

  // Invalid enum values refused.
  assert.ok(validateCuratorInputs(baseCuratorInputs({ outcome_partial_family_pass: "pass" })).length > 0);
  assert.ok(validateCuratorInputs(baseCuratorInputs({ outcome_instrument_fault: "pass" })).length > 0);
  assert.ok(validateCuratorInputs(baseCuratorInputs({ outcome_api_errors_decisive: "pass" })).length > 0);
  assert.ok(validateCuratorInputs(baseCuratorInputs({ outcome_baseline_pass_control_not_beaten: "error" })).length > 0);

  // ruled_out_min_supported below v3 U4 strict-majority floor (6/10) refused.
  assert.ok(validateCuratorInputs(baseCuratorInputs({ ruled_out_min_supported: 5 })).some((m) => /strict-majority floor/.test(m)));
});

test("[V3] real dsl.mjs + verify.mjs scoring via scoreStageARecords and U1-U4 ruled-out decoupling", () => {
  const rawCalls = [];
  for (const [fam, ctrlOk, trtOk, roSupported] of [
    ["google-gemini", 9, 10, 7],
    ["deepseek", 0, 4, 2],
  ]) {
    TASK_IDS.forEach((tid, idx) => {
      rawCalls.push({
        family: fam,
        model_id: `${fam}-m`,
        arm: "control",
        task_id: tid,
        finish_code: "NORMAL",
        raw_text: idx < ctrlOk ? `\`\`\`program\n${JSON.stringify(GOOD_PROG)}\n\`\`\`` : `\`\`\`program\n${JSON.stringify(BAD_PROG)}\n\`\`\``,
      });
      // For ruled-out: BAD_PROG on example 0 ("abc" -> sort="abc" === "cba"? "abc" !== "cba" so SUPPORTED!).
      // GOOD_PROG on example 0 produces exact output -> UNSUPPORTED.
      const roItem = idx < roSupported
        ? { program: BAD_PROG, example_index: 0 }
        : { program: GOOD_PROG, example_index: 0 };
      rawCalls.push({
        family: fam,
        model_id: `${fam}-m`,
        arm: "treatment",
        task_id: tid,
        finish_code: "NORMAL",
        raw_text: idx < trtOk ? `\`\`\`program\n${JSON.stringify(GOOD_PROG)}\n\`\`\`` : "no fenced program here",
        ruled_out: roItem,
      });
    });
  }

  // Direct U1-U2 edge checks.
  assert.equal(scoreRuledOutItem(null, SEALED.get(TASK_IDS[0]).examples).status, "UNSUPPORTED");
  assert.equal(scoreRuledOutItem({ program: BAD_PROG, example_index: 99 }, SEALED.get(TASK_IDS[0]).examples).status, "UNSUPPORTED");
  assert.equal(scoreRuledOutItem({ program: GOOD_PROG, example_index: 0 }, SEALED.get(TASK_IDS[0]).examples).status, "UNSUPPORTED");
  assert.equal(scoreRuledOutItem({ program: BAD_PROG, example_index: 0 }, SEALED.get(TASK_IDS[0]).examples).status, "SUPPORTED");

  const scored = scoreStageARecords(rawCalls, SEALED, { recordedAt: EXECUTED_AT });
  const ev = evaluateStageAPilot(scored, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(ev.result, "pass");
  assert.equal(ev.spend_gate_passed, true);

  // U4 check: gemini 7/10 transmits-ruled-out, deepseek 2/10 program-only; M1 pass is unaffected.
  const gem = ev.per_family.find((f) => f.family === "google-gemini");
  const ds = ev.per_family.find((f) => f.family === "deepseek");
  assert.equal(gem.ruled_out.supported, 7);
  assert.equal(gem.ruled_out.claim_scope, "transmits-ruled-out");
  assert.equal(ds.ruled_out.supported, 2);
  assert.equal(ds.ruled_out.claim_scope, "program-only");
  assert.equal(ds.treatment.counts.MALFORMED_OR_MISSING, 6);
});

test("[V4] outcome PASS: both families beat locked baselines and concurrent controls -> valid sealed receipt", () => {
  const scored = makeScoredFixture(
    {
      "google-gemini": { control: codes(9), treatment: codes(10) },
      deepseek: { control: codes(1), treatment: codes(6) },
    },
    { ruledOutSupportedByFamily: { "google-gemini": 8, deepseek: 6 } }
  );
  const ev = evaluateStageAPilot(scored, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(ev.result, "pass");
  assert.equal(ev.reason_code, "PASS_BASELINE_AND_CONTROL");
  assert.equal(ev.spend_gate_passed, true);

  const receipt = makeReceipt(ev, "stage-a-pass");
  assert.equal(receipt.result, "pass");
  assert.deepEqual(validateReceiptCompat(receipt), []);
  assert.equal(isOpenWorkRecordIntact(receipt), true);

  const summary = resultsSummaryInput(ev, { formatName: "Handover/0.3", runId: "stage-a-pass" });
  assert.equal(summary.verifier_id, "is1-data-only");
  assert.ok(summary.headline.startsWith("PASS (PASS_BASELINE_AND_CONTROL)"));
  assert.ok(summary.findings.length >= 1 && summary.findings.length <= 5);
});

test("[V5] outcome FAIL: zero families beat locked historical baseline -> fail receipt", () => {
  const scored = makeScoredFixture({
    "google-gemini": { control: codes(8), treatment: codes(9) }, // ties locked 9/10 (does not strictly beat)
    deepseek: { control: codes(0), treatment: codes(0) },       // ties locked 0/10
  });
  const ev = evaluateStageAPilot(scored, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(ev.result, "fail");
  assert.equal(ev.reason_code, "NO_FAMILY_BEAT_BASELINE");
  assert.equal(ev.families_beating_baseline, 0);

  const receipt = makeReceipt(ev, "stage-a-fail");
  assert.equal(receipt.result, "fail");
  assert.deepEqual(validateReceiptCompat(receipt), []);
  assert.equal(isOpenWorkRecordIntact(receipt), true);
});

test("[V6] curator input outcome_baseline_pass_control_not_beaten: baseline beaten but concurrent control tied", () => {
  // Both families strictly beat locked baselines (10>9, 5>0), but Gemini ties concurrent control (10 vs 10).
  const scored = makeScoredFixture({
    "google-gemini": { control: codes(10), treatment: codes(10) },
    deepseek: { control: codes(2), treatment: codes(5) },
  });
  for (const choice of ["pass", "inconclusive", "fail"]) {
    const ev = evaluateStageAPilot(scored, baseCuratorInputs({ outcome_baseline_pass_control_not_beaten: choice }), { sealedIndex: SEALED });
    assert.equal(ev.result, choice);
    assert.equal(ev.reason_code, "BASELINE_PASSED_CONTROL_NOT_BEATEN");
    assert.equal(ev.spend_gate_passed, false);
    const receipt = makeReceipt(ev, `stage-a-drift-${choice}`);
    assert.equal(receipt.result, choice);
    assert.deepEqual(validateReceiptCompat(receipt), []);
  }
});

test("[V7] curator input outcome_partial_family_pass: 1 of 2 families beats locked baseline", () => {
  // DeepSeek beats 0/10 (7/10), Gemini ties 9/10 (9/10).
  const scored = makeScoredFixture({
    "google-gemini": { control: codes(8), treatment: codes(9) },
    deepseek: { control: codes(0), treatment: codes(7) },
  });
  for (const choice of ["inconclusive", "fail"]) {
    const ev = evaluateStageAPilot(scored, baseCuratorInputs({ outcome_partial_family_pass: choice }), { sealedIndex: SEALED });
    assert.equal(ev.result, choice);
    assert.equal(ev.reason_code, "PARTIAL_FAMILY_PASS");
    assert.equal(ev.families_beating_baseline, 1);
    assert.equal(ev.spend_gate_passed, true);
    const receipt = makeReceipt(ev, `stage-a-partial-${choice}`);
    assert.equal(receipt.result, choice);
    assert.deepEqual(validateReceiptCompat(receipt), []);
  }
});

test("[V8] curator input outcome_instrument_fault: >=2 TRUNCATED faults and closes Spend Gate; 1 TRUNCATED does not", () => {
  // 2 TRUNCATED in control cell -> INSTRUMENT FAULT even though treatment beats both control and baseline!
  const faultScored = makeScoredFixture({
    "google-gemini": { control: codes(7, ["TRUNCATED", "TRUNCATED"]), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  for (const choice of ["inconclusive", "error", "fail"]) {
    const ev = evaluateStageAPilot(faultScored, baseCuratorInputs({ outcome_instrument_fault: choice }), { sealedIndex: SEALED });
    assert.equal(ev.result, choice);
    assert.equal(ev.reason_code, "INSTRUMENT_FAULT");
    assert.equal(ev.instrument_fault, true);
    assert.equal(ev.spend_gate_passed, false, "v3: no later stage runs after an INSTRUMENT FAULT");
    assert.deepEqual(ev.fault_cells, [{ family: "google-gemini", arm: "control", truncated: 2 }]);
    const receipt = makeReceipt(ev, `stage-a-fault-${choice}`);
    assert.equal(receipt.result, choice);
    assert.deepEqual(validateReceiptCompat(receipt), []);
  }

  // Exactly 1 TRUNCATED in a cell is NOT an instrument fault (v3: scores as denominator failure and proceeds).
  const singleTrunc = makeScoredFixture({
    "google-gemini": { control: codes(8, ["TRUNCATED"]), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(4, ["TRUNCATED"]) },
  });
  const evOk = evaluateStageAPilot(singleTrunc, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(evOk.instrument_fault, false);
  assert.equal(evOk.result, "pass");
});

test("[V9] curator input outcome_api_errors_decisive: decisive API_ERRORs map per curator input; non-decisive do not", () => {
  // Gemini gets 9/10 + 1 API_ERROR (could have reached 10/10 > locked 9/10); DeepSeek gets 5/10 > 0/10.
  const decisive = makeScoredFixture({
    "google-gemini": { control: codes(8), treatment: codes(9, ["API_ERROR"]) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  for (const choice of ["fail", "inconclusive", "error"]) {
    const ev = evaluateStageAPilot(decisive, baseCuratorInputs({ outcome_api_errors_decisive: choice }), { sealedIndex: SEALED });
    assert.equal(ev.result, choice);
    assert.equal(ev.reason_code, "API_ERRORS_DECISIVE");
    assert.equal(ev.api_errors_decisive, true);
    const receipt = makeReceipt(ev, `stage-a-api-${choice}`);
    assert.equal(receipt.result, choice);
    assert.deepEqual(validateReceiptCompat(receipt), []);
  }

  // Non-decisive API_ERROR: Gemini gets 8/10 + 1 API_ERROR + 1 WRONG (max possible 9/10, still <= locked 9/10).
  const nonDecisive = makeScoredFixture({
    "google-gemini": { control: codes(8), treatment: codes(8, ["API_ERROR"]) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  const evNonDec = evaluateStageAPilot(nonDecisive, baseCuratorInputs({ outcome_api_errors_decisive: "error", outcome_partial_family_pass: "fail" }), { sealedIndex: SEALED });
  assert.equal(evNonDec.api_errors_decisive, false);
  assert.equal(evNonDec.reason_code, "PARTIAL_FAMILY_PASS");
  assert.equal(evNonDec.result, "fail");
});

test("[V10] outcome ERROR: integrity, interpreter hash, forged verification, slot or family-mismatch faults fail closed", () => {
  const valid = makeScoredFixture({
    "google-gemini": { control: codes(9), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });

  // (a) Wrong interpreter sha256
  const badHash = { ...valid, interpreter_sha256: "0".repeat(64) };
  const evHash = evaluateStageAPilot(badHash, baseCuratorInputs());
  assert.equal(evHash.result, "error");
  assert.equal(evHash.reason_code, "INTEGRITY_OR_SCHEMA_ERROR");
  const rErr = makeReceipt(evHash, "stage-a-error");
  assert.equal(rErr.result, "error");
  assert.deepEqual(validateReceiptCompat(rErr), []);
  assert.equal(isOpenWorkRecordIntact(rErr), true);

  // (b) Forged verified=true with a failing program caught by sealedIndex re-execution
  const forged = structuredClone(valid);
  forged.records.find((r) => r.family === "google-gemini" && r.arm === "treatment").program = BAD_PROG;
  const evForged = evaluateStageAPilot(forged, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(evForged.result, "error");
  assert.ok(evForged.reasons.some((m) => /re-verification failed/.test(m)));

  // (c) verified=true smuggled onto TRUNCATED record
  const smuggled = structuredClone(valid);
  const rec0 = smuggled.records[0];
  rec0.code = "TRUNCATED";
  rec0.verified = true;
  assert.equal(evaluateStageAPilot(smuggled, baseCuratorInputs()).result, "error");

  // (d) Missing task slot
  const missingSlot = { ...valid, records: valid.records.slice(1) };
  assert.equal(evaluateStageAPilot(missingSlot, baseCuratorInputs()).result, "error");

  // (e) Provider family mismatch
  const famMismatch = structuredClone(valid);
  famMismatch.records[0].family_mismatch = true;
  assert.equal(evaluateStageAPilot(famMismatch, baseCuratorInputs()).result, "error");

  // (f) Wrong hidden-check count (4 instead of 8)
  const badChecks = structuredClone(valid);
  badChecks.records[0].checks_total = 4;
  assert.equal(evaluateStageAPilot(badChecks, baseCuratorInputs()).result, "error");
});

test("[V11] 3-family pilot honors curator min_families_beating_baseline (2 vs 3) and exact rational shares", () => {
  const scored3 = makeScoredFixture({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(4) },
    "openai-gpt": { control: codes(6), treatment: codes(7) },
  });
  const inputsBase = baseCuratorInputs({
    locked_baselines: {
      "google-gemini": { verified: 9, assigned: 10, source: "audit" },
      deepseek: { verified: 0, assigned: 10, source: "audit" },
      // 7/10 vs 7/10 = tie (not strict beat); tests rational comparison with different denominator (14/20 == 7/10).
      "openai-gpt": { verified: 14, assigned: 20, source: "audit-20" },
    },
  });

  // With min_families_beating_baseline = 2 (M1's "at least two"): 2 of 3 beat baseline, all 3 beat control -> pass!
  const ev2 = evaluateStageAPilot(scored3, { ...inputsBase, min_families_beating_baseline: 2 }, { sealedIndex: SEALED });
  assert.equal(ev2.families_beating_baseline, 2);
  assert.equal(ev2.result, "pass");

  // With min_families_beating_baseline = 3 (every family): only 2 of 3 beat baseline -> partial!
  const ev3 = evaluateStageAPilot(scored3, { ...inputsBase, min_families_beating_baseline: 3, outcome_partial_family_pass: "inconclusive" }, { sealedIndex: SEALED });
  assert.equal(ev3.families_beating_baseline, 2);
  assert.equal(ev3.result, "inconclusive");
  assert.equal(ev3.reason_code, "PARTIAL_FAMILY_PASS");
});

test("[V12] exact one-sided McNemar sign test matches Hand-over v3 printed reference probabilities", () => {
  assert.equal(exactOneSidedSignP(0, 0), 1);
  assert.equal(exactOneSidedSignP(5, 0), 0.03125);
  assert.equal(exactOneSidedSignP(6, 0), 0.015625);
  assert.equal(exactOneSidedSignP(7, 1), 0.03515625);
});
