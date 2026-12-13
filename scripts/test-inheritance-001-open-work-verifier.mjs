// Open Work verifier tests for Hand-over Milestone 1 ("is1-data-only", Stage A pilot).
// $0, no network, no clock, no model calls:
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-open-work-verifier.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  IS1_VERIFIER_ID,
  IS1_VERIFIER_VERSION,
  IS1_INTERPRETER_SHA256,
  IS1_HISTORICAL_INTERPRETER_SHA256,
  IS1_VERIFIER_SELF_SHA256,
  IS1_DATA_ONLY_VERIFIER,
  STAGE_A_RAW_SCHEMA,
  STAGE_A_SCORED_SCHEMA,
  VERIFIER_SCHEMA,
  CURATOR_INPUT_KEYS,
  CuratorInputError,
  StrictJsonError,
  FixtureRefusedError,
  parseStrictJson,
  parseCuratorInputsJson,
  parseStrictUtcMs,
  computeSealedTaskCommitment,
  computeTaskManifestSha256,
  buildTaskManifestFromPlan,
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
  verifyStageARun,
  verifyAndBuildStageAReceipt,
  buildVerifierReceipt,
  resultsSummaryInput,
} from "./inheritance-001/lib/open-work-verifier.mjs";
import { canonicalJSON, sha256 as sha256Text } from "../api/_footprints.js";
import { runProgram, formatValue, extractProgram, MAX_PROGRAM_BLOCK_CHARS } from "./inheritance-001/lib/dsl.mjs";
import { VERIFIER as INNER_VERIFIER } from "./inheritance-001/lib/verify.mjs";
import { buildProbe, PROBE_3 } from "./inheritance-001/lib/probe.mjs";

const DECIDED_AT = "2026-12-12T10:00:00.000Z";
const RUN_STARTED_AT = "2026-12-14T10:00:00.000Z";
const RUN_COMPLETED_AT = "2026-12-14T11:30:00.000Z";
const EXECUTED_AT = "2026-12-15T12:00:00.000Z";
const HARNESS_COMMIT = "d3ef555517ee633dc4a6db6e10b3126a2448e224";
const RUN_ID = "IS1-SA-2026-12-14";

const SUBJECT = {
  claimEventId: "OMN-WE-1796750000000-11223344",
  footprintId: "OMN-FP-1796749000000-aabbccdd",
  contentSha256: "a".repeat(64),
};

const GOOD_PROG = [{ op: "reverse" }];
const BAD_PROG = [{ op: "sort" }];
const GOOD_FENCE = `\`\`\`program\n${JSON.stringify(GOOD_PROG)}\n\`\`\``;
const BAD_FENCE = `\`\`\`program\n${JSON.stringify(BAD_PROG)}\n\`\`\``;

function makeSealedAndManifest(n = 10, prefix = "CAL003-T", manifestId = "IS1-CAL-PANEL-01") {
  const sealedIndex = new Map();
  const manifestTasks = [];
  for (let i = 1; i <= n; i++) {
    const id = `${prefix}${String(i).padStart(2, "0")}`;
    const examples = ["abc", "defg", "xyz"].map((inp) => ({
      input: inp,
      output: formatValue(runProgram(GOOD_PROG, inp, "str"), "str"),
    }));
    const checks = Array.from({ length: 8 }, (_, k) => {
      const inp = `t${i}c${k}ab`;
      return { input: inp, output: formatValue(runProgram(GOOD_PROG, inp, "str"), "str") };
    });
    const expected = formatValue(runProgram(GOOD_PROG, "qwert", "str"), "str");
    const canary = `CANARY-${id}`;
    const salt = `salt-${id}`;
    const sealed = {
      id,
      task_id: id,
      domain: "str",
      examples,
      checks,
      program: GOOD_PROG,
      expected,
      canary,
      salt,
    };
    sealedIndex.set(id, sealed);
    manifestTasks.push({
      task_id: id,
      domain: "str",
      checks_sha256: sha256Text(canonicalJSON(checks)),
      examples_sha256: sha256Text(canonicalJSON(examples)),
      sealed_commitment_sha256: computeSealedTaskCommitment(sealed),
    });
  }
  const planSha = sha256Text(`plan-${manifestId}`);
  const taskManifest = {
    manifest_id: manifestId,
    plan_sha256: planSha,
    tasks: manifestTasks,
    manifest_sha256: computeTaskManifestSha256({
      manifest_id: manifestId,
      plan_sha256: planSha,
      tasks: manifestTasks,
    }),
  };
  return { sealedIndex, taskManifest };
}

const { sealedIndex: SEALED, taskManifest: TASK_MANIFEST } = makeSealedAndManifest(10);
const TASK_IDS = TASK_MANIFEST.tasks.map((t) => t.task_id);

const MODEL_FOR_FAMILY = {
  "google-gemini": "gemini-4-carbon",
  deepseek: "deepseek-v4-pro",
  "openai-gpt": "gpt-6.1-sol",
};

function baseCuratorInputs(overrides = {}) {
  const manifest = overrides.task_manifest || TASK_MANIFEST;
  const manifestSha = manifest.manifest_sha256;
  const base = {
    policy_decided_at: DECIDED_AT,
    run_pin: {
      run_id: RUN_ID,
      expected_interpreter_sha256: IS1_INTERPRETER_SHA256,
      expected_verifier_sha256: IS1_VERIFIER_SELF_SHA256,
      harness_commit: HARNESS_COMMIT,
    },
    task_manifest: manifest,
    expected_tasks_per_family: manifest.tasks.length,
    locked_baselines: {
      "google-gemini": {
        verified: 9,
        assigned: manifest.tasks.length,
        source: "IS1-PROBE-CAL-003 (OMN-FP-1796692526575-b647c236, flag F1)",
        task_manifest_sha256: manifestSha,
      },
      deepseek: {
        verified: 0,
        assigned: manifest.tasks.length,
        source: "IS1-PROBE-CAL-003 (OMN-FP-1796692526575-b647c236, flag F1)",
        task_manifest_sha256: manifestSha,
      },
    },
    min_families_beating_baseline: 2,
    outcome_baseline_pass_control_not_beaten: "inconclusive",
    outcome_partial_family_pass: "inconclusive",
    outcome_instrument_fault: "inconclusive",
    outcome_api_errors_decisive: "inconclusive",
    ruled_out_min_supported: Math.floor(manifest.tasks.length / 2) + 1,
  };
  return { ...base, ...overrides };
}

function makeRawRunFromSpec(spec, { ruledOutSupportedByFamily = {}, runId = RUN_ID, manifest = TASK_MANIFEST, sealed = SEALED } = {}) {
  const records = [];
  const taskIds = manifest.tasks.map((t) => t.task_id);
  for (const [family, arms] of Object.entries(spec)) {
    const modelId = MODEL_FOR_FAMILY[family] || `${family}-4-pro`;
    for (const arm of ["control", "treatment"]) {
      const callCodes = arms[arm];
      const roCount = arm === "treatment" ? (ruledOutSupportedByFamily[family] ?? 0) : 0;
      callCodes.forEach((code, idx) => {
        const taskId = taskIds[idx];
        const domain = sealed.get(taskId)?.domain || "str";
        let finishCode = "NORMAL";
        let rawText = null;
        if (code === "SUCCESS") rawText = GOOD_FENCE;
        else if (code === "WRONG") rawText = BAD_FENCE;
        else if (code === "MALFORMED_OR_MISSING") rawText = "no fenced program here";
        else {
          finishCode = code; // REFUSED, TRUNCATED, API_ERROR
          rawText = null;
        }
        const roItem = arm === "treatment"
          ? (idx < roCount ? { program: BAD_PROG, example_index: 0 } : { program: GOOD_PROG, example_index: 0 })
          : undefined;
        records.push({
          family,
          model_id: modelId,
          arm,
          task_id: taskId,
          domain,
          finish_code: finishCode,
          raw_text: rawText,
          ...(rawText !== null ? { raw_text_sha256: sha256Text(rawText) } : {}),
          ...(arm === "treatment" ? { ruled_out: roItem } : {}),
          family_mismatch: false,
        });
      });
    }
  }
  return {
    schema: STAGE_A_RAW_SCHEMA,
    study_id: "IS1-STAGE-A",
    run_id: runId,
    harness_commit: HARNESS_COMMIT,
    task_manifest_sha256: manifest.manifest_sha256,
    run_started_at: RUN_STARTED_AT,
    run_completed_at: RUN_COMPLETED_AT,
    records,
  };
}

function makeScoredFromSpec(spec, opts = {}) {
  const rawRun = makeRawRunFromSpec(spec, opts);
  return scoreStageARecords(rawRun, opts.sealed || SEALED, { recordedAt: EXECUTED_AT });
}

const codes = (nOk, extra = [], total = 10) => [
  ...Array(nOk).fill("SUCCESS"),
  ...extra,
  ...Array(Math.max(0, total - nOk - extra.length)).fill("WRONG"),
];

function makeReceipt(evaluation, runId = RUN_ID, cost = { usd: 1.25, cpu_ms: 42 }, opts = {}) {
  return buildVerifierReceipt(
    evaluation,
    {
      receiptId: mintReceiptId(1796750000100, Buffer.from("01020304", "hex")),
      ...SUBJECT,
      executedAt: EXECUTED_AT,
      runId,
      cost,
    },
    opts
  );
}

// ── Core Verifier Tests V1–V12 ────────────────────────────────────────────────────────────────────────
test("[V1] IS1_DATA_ONLY_VERIFIER matches work-verifier/1.0 and pins interpreter & verifier sha256", () => {
  assert.equal(IS1_DATA_ONLY_VERIFIER.id, IS1_VERIFIER_ID);
  assert.equal(IS1_DATA_ONLY_VERIFIER.id, "is1-data-only");
  assert.equal(IS1_DATA_ONLY_VERIFIER.kind, "deterministic-test");
  assert.equal(IS1_DATA_ONLY_VERIFIER.lineage_id, null);
  assert.equal(IS1_DATA_ONLY_VERIFIER.method.version, IS1_VERIFIER_VERSION);
  assert.equal(IS1_INTERPRETER_SHA256, INNER_VERIFIER.code_sha256);
  assert.match(IS1_VERIFIER_SELF_SHA256, /^[0-9a-f]{64}$/);
  assert.ok(IS1_DATA_ONLY_VERIFIER.description.includes(INNER_VERIFIER.code_sha256.slice(0, 16)));
  assert.ok(IS1_DATA_ONLY_VERIFIER.description.includes(IS1_VERIFIER_SELF_SHA256.slice(0, 16)));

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

  // Every required top-level key omitted must throw CuratorInputError.
  for (const key of CURATOR_INPUT_KEYS) {
    const partial = baseCuratorInputs();
    delete partial[key];
    assert.throws(() => evaluateStageAPilot(makeScoredFromSpec({}), partial, { sealedIndex: SEALED }), CuratorInputError, `missing ${key} throws`);
  }

  // Unknown key refused.
  assert.ok(validateCuratorInputs(baseCuratorInputs({ extra_choice: true })).some((m) => /unknown or forbidden field/.test(m)));

  // Fewer than 2 families refused.
  const oneFam = baseCuratorInputs({
    locked_baselines: {
      deepseek: { verified: 0, assigned: 10, source: "audit", task_manifest_sha256: TASK_MANIFEST.manifest_sha256 },
    },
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

test("[V3] real dsl.mjs + verify.mjs scoring via verifyStageARun and U1-U4 ruled-out decoupling", () => {
  const rawRun = makeRawRunFromSpec(
    {
      "google-gemini": { control: codes(9), treatment: codes(10) },
      deepseek: { control: codes(0), treatment: codes(4, Array(6).fill("MALFORMED_OR_MISSING")) },
    },
    { ruledOutSupportedByFamily: { "google-gemini": 7, deepseek: 2 } }
  );

  // Direct U1-U2 edge checks.
  assert.equal(scoreRuledOutItem(null, SEALED.get(TASK_IDS[0]).examples).status, "UNSUPPORTED");
  assert.equal(scoreRuledOutItem({ program: BAD_PROG, example_index: 99 }, SEALED.get(TASK_IDS[0]).examples).status, "UNSUPPORTED");
  assert.equal(scoreRuledOutItem({ program: BAD_PROG, example_index: 0, extra: 1 }, SEALED.get(TASK_IDS[0]).examples).reason, "INVALID_RULED_OUT_SHAPE");
  assert.equal(scoreRuledOutItem({ program: GOOD_PROG, example_index: 0 }, SEALED.get(TASK_IDS[0]).examples).status, "UNSUPPORTED");
  assert.equal(scoreRuledOutItem({ program: BAD_PROG, example_index: 0 }, SEALED.get(TASK_IDS[0]).examples).status, "SUPPORTED");

  const ev = verifyStageARun({ rawRun, sealedIndex: SEALED, curatorInputs: baseCuratorInputs() });
  assert.equal(ev.result, "pass");
  assert.equal(ev.spend_gate_passed, true);

  const gem = ev.per_family.find((f) => f.family === "google-gemini");
  const ds = ev.per_family.find((f) => f.family === "deepseek");
  assert.equal(gem.ruled_out.supported, 7);
  assert.equal(gem.ruled_out.claim_scope, "transmits-ruled-out");
  assert.equal(ds.ruled_out.supported, 2);
  assert.equal(ds.ruled_out.claim_scope, "program-only");
  assert.equal(ds.treatment.counts.MALFORMED_OR_MISSING, 6);
});

test("[V4] outcome PASS: both families beat locked baselines and concurrent controls -> valid sealed receipt", () => {
  const rawRun = makeRawRunFromSpec(
    {
      "google-gemini": { control: codes(9), treatment: codes(10) },
      deepseek: { control: codes(1), treatment: codes(6) },
    },
    { ruledOutSupportedByFamily: { "google-gemini": 8, deepseek: 6 } }
  );
  const { evaluation: ev, receipt, summary } = verifyAndBuildStageAReceipt({
    rawRun,
    sealedIndex: SEALED,
    curatorInputs: baseCuratorInputs(),
    receiptMeta: {
      receiptId: mintReceiptId(1796750000100, Buffer.from("01020304", "hex")),
      ...SUBJECT,
      executedAt: EXECUTED_AT,
      runId: RUN_ID,
      cost: { usd: 1.25, cpu_ms: 42 },
      formatName: "Handover/0.3",
    },
  });
  assert.equal(ev.result, "pass");
  assert.equal(ev.reason_code, "PASS_BASELINE_AND_CONTROL");
  assert.equal(ev.spend_gate_passed, true);
  assert.equal(receipt.result, "pass");
  assert.deepEqual(validateReceiptCompat(receipt), []);
  assert.equal(isOpenWorkRecordIntact(receipt), true);
  assert.equal(summary.verifier_id, "is1-data-only");
  assert.ok(summary.headline.startsWith("PASS (PASS_BASELINE_AND_CONTROL)"));
  assert.ok(summary.findings.length >= 1 && summary.findings.length <= 5);
});

test("[V5] outcome FAIL: zero families beat locked historical baseline -> fail receipt", () => {
  const scored = makeScoredFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(9) },
    deepseek: { control: codes(0), treatment: codes(0) },
  });
  const ev = evaluateStageAPilot(scored, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(ev.result, "fail");
  assert.equal(ev.reason_code, "NO_FAMILY_BEAT_BASELINE");
  assert.equal(ev.families_beating_baseline, 0);

  const receipt = makeReceipt(ev);
  assert.equal(receipt.result, "fail");
  assert.deepEqual(validateReceiptCompat(receipt), []);
  assert.equal(isOpenWorkRecordIntact(receipt), true);
});

test("[V6] curator input outcome_baseline_pass_control_not_beaten: baseline beaten but concurrent control tied", () => {
  const scored = makeScoredFromSpec({
    "google-gemini": { control: codes(10), treatment: codes(10) },
    deepseek: { control: codes(2), treatment: codes(5) },
  });
  for (const choice of ["pass", "inconclusive", "fail"]) {
    const ev = evaluateStageAPilot(scored, baseCuratorInputs({ outcome_baseline_pass_control_not_beaten: choice }), { sealedIndex: SEALED });
    assert.equal(ev.result, choice);
    assert.equal(ev.reason_code, "BASELINE_PASSED_CONTROL_NOT_BEATEN");
    assert.equal(ev.spend_gate_passed, false);
    const receipt = makeReceipt(ev);
    assert.equal(receipt.result, choice);
    assert.deepEqual(validateReceiptCompat(receipt), []);
  }
});

test("[V7] curator input outcome_partial_family_pass: 1 of 2 families beats locked baseline", () => {
  const scored = makeScoredFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(9) },
    deepseek: { control: codes(0), treatment: codes(7) },
  });
  for (const choice of ["inconclusive", "fail"]) {
    const ev = evaluateStageAPilot(scored, baseCuratorInputs({ outcome_partial_family_pass: choice }), { sealedIndex: SEALED });
    assert.equal(ev.result, choice);
    assert.equal(ev.reason_code, "PARTIAL_FAMILY_PASS");
    assert.equal(ev.families_beating_baseline, 1);
    assert.equal(ev.spend_gate_passed, true);
    const receipt = makeReceipt(ev);
    assert.equal(receipt.result, choice);
    assert.deepEqual(validateReceiptCompat(receipt), []);
  }
});

test("[V8] curator input outcome_instrument_fault: >=2 TRUNCATED faults and closes Spend Gate; 1 TRUNCATED does not", () => {
  const faultScored = makeScoredFromSpec({
    "google-gemini": { control: codes(7, ["TRUNCATED", "TRUNCATED"]), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  for (const choice of ["inconclusive", "error", "fail"]) {
    const ev = evaluateStageAPilot(faultScored, baseCuratorInputs({ outcome_instrument_fault: choice }), { sealedIndex: SEALED });
    assert.equal(ev.result, choice);
    assert.equal(ev.reason_code, "INSTRUMENT_FAULT");
    assert.equal(ev.instrument_fault, true);
    assert.equal(ev.spend_gate_passed, false);
    assert.deepEqual(ev.fault_cells, [{ family: "google-gemini", arm: "control", truncated: 2 }]);
    const receipt = makeReceipt(ev);
    assert.equal(receipt.result, choice);
    assert.deepEqual(validateReceiptCompat(receipt), []);
  }

  const singleTrunc = makeScoredFromSpec({
    "google-gemini": { control: codes(8, ["TRUNCATED"]), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(4, ["TRUNCATED"]) },
  });
  const evOk = evaluateStageAPilot(singleTrunc, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(evOk.instrument_fault, false);
  assert.equal(evOk.result, "pass");
});

test("[V9] curator input outcome_api_errors_decisive: decisive API_ERRORs map per curator input; non-decisive do not", () => {
  const decisive = makeScoredFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(9, ["API_ERROR"]) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  for (const choice of ["fail", "inconclusive", "error"]) {
    const ev = evaluateStageAPilot(decisive, baseCuratorInputs({ outcome_api_errors_decisive: choice }), { sealedIndex: SEALED });
    assert.equal(ev.result, choice);
    assert.equal(ev.reason_code, "API_ERRORS_DECISIVE");
    assert.equal(ev.api_errors_decisive, true);
    const receipt = makeReceipt(ev);
    assert.equal(receipt.result, choice);
    assert.deepEqual(validateReceiptCompat(receipt), []);
  }

  const nonDecisive = makeScoredFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(8, ["API_ERROR"]) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  const evNonDec = evaluateStageAPilot(
    nonDecisive,
    baseCuratorInputs({ outcome_api_errors_decisive: "error", outcome_partial_family_pass: "fail" }),
    { sealedIndex: SEALED }
  );
  assert.equal(evNonDec.api_errors_decisive, false);
  assert.equal(evNonDec.reason_code, "PARTIAL_FAMILY_PASS");
  assert.equal(evNonDec.result, "fail");
});

test("[V10] outcome ERROR: integrity, interpreter hash, forged verification, slot or family-mismatch faults fail closed", () => {
  const valid = makeScoredFromSpec({
    "google-gemini": { control: codes(9), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });

  // (a) Wrong interpreter sha256
  const badHash = { ...valid, interpreter_sha256: "0".repeat(64) };
  const evHash = evaluateStageAPilot(badHash, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(evHash.result, "error");
  assert.equal(evHash.reason_code, "INTEGRITY_OR_SCHEMA_ERROR");
  const rErr = makeReceipt(evHash);
  assert.equal(rErr.result, "error");
  assert.deepEqual(validateReceiptCompat(rErr), []);
  assert.equal(isOpenWorkRecordIntact(rErr), true);

  // (b) Forged verified=true with a failing program caught by sealedIndex recomputation
  const forged = structuredClone(valid);
  forged.records.find((r) => r.family === "google-gemini" && r.arm === "treatment").program = BAD_PROG;
  const evForged = evaluateStageAPilot(forged, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(evForged.result, "error");
  assert.ok(evForged.reasons.some((m) => /disagrees with recomputed/.test(m)));

  // (c) verified=true smuggled onto TRUNCATED record
  const smuggled = structuredClone(valid);
  const rec0 = smuggled.records[0];
  rec0.code = "TRUNCATED";
  rec0.verified = true;
  assert.equal(evaluateStageAPilot(smuggled, baseCuratorInputs(), { sealedIndex: SEALED }).result, "error");

  // (d) Missing task slot
  const missingSlot = { ...valid, records: valid.records.slice(1) };
  assert.equal(evaluateStageAPilot(missingSlot, baseCuratorInputs(), { sealedIndex: SEALED }).result, "error");

  // (e) Provider family mismatch
  const famMismatch = structuredClone(valid);
  famMismatch.records[0].family_mismatch = true;
  assert.equal(evaluateStageAPilot(famMismatch, baseCuratorInputs(), { sealedIndex: SEALED }).result, "error");

  // (f) Wrong hidden-check count (4 instead of 8)
  const badChecks = structuredClone(valid);
  badChecks.records[0].checks_total = 4;
  assert.equal(evaluateStageAPilot(badChecks, baseCuratorInputs(), { sealedIndex: SEALED }).result, "error");
});

test("[V11] 3-family pilot honors curator min_families_beating_baseline (2 vs 3) and exact rational shares", () => {
  const scored3 = makeScoredFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(4) },
    "openai-gpt": { control: codes(6), treatment: codes(7) },
  });
  const inputsBase = baseCuratorInputs({
    locked_baselines: {
      "google-gemini": { verified: 9, assigned: 10, source: "IS1-PROBE-CAL-003", task_manifest_sha256: TASK_MANIFEST.manifest_sha256 },
      deepseek: { verified: 0, assigned: 10, source: "IS1-PROBE-CAL-003", task_manifest_sha256: TASK_MANIFEST.manifest_sha256 },
      "openai-gpt": { verified: 7, assigned: 10, source: "IS1-PROBE-CAL-004", task_manifest_sha256: TASK_MANIFEST.manifest_sha256 },
    },
  });

  const ev2 = evaluateStageAPilot(scored3, { ...inputsBase, min_families_beating_baseline: 2 }, { sealedIndex: SEALED });
  assert.equal(ev2.families_beating_baseline, 2);
  assert.equal(ev2.result, "pass");

  const ev3 = evaluateStageAPilot(
    scored3,
    { ...inputsBase, min_families_beating_baseline: 3, outcome_partial_family_pass: "inconclusive" },
    { sealedIndex: SEALED }
  );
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

// ── Manus Fault Cases & Probes (PR #186 review, OMN-FP-1796758010728-938c5ac9 / -d571dfd1) ─────────
test("[M-F1] Manus F1: invalid JSON in first program fence -> MALFORMED_OR_MISSING, verified=false, non-pass", () => {
  const rawRun = makeRawRunFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  const firstGemTrt = rawRun.records.find((r) => r.family === "google-gemini" && r.arm === "treatment");
  firstGemTrt.raw_text = "```program\nnot-json\n```";
  firstGemTrt.raw_text_sha256 = sha256Text(firstGemTrt.raw_text);

  const scored = scoreStageARecords(rawRun, SEALED);
  const row = scored.records.find((r) => r.family === "google-gemini" && r.arm === "treatment" && r.task_id === firstGemTrt.task_id);
  assert.equal(row.code, "MALFORMED_OR_MISSING");
  assert.equal(row.verified, false);

  const ev = evaluateStageAPilot(scored, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(ev.result, "inconclusive");
  assert.equal(ev.reason_code, "PARTIAL_FAMILY_PASS");
});

test("[M-F2] Manus F2: removing DeepSeek calls while retaining baseline fails closed as error", () => {
  const scored = makeScoredFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  scored.records = scored.records.filter((r) => r.family !== "deepseek");

  const ev = evaluateStageAPilot(scored, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(ev.result, "error");
  assert.equal(ev.reason_code, "INTEGRITY_OR_SCHEMA_ERROR");
  assert.ok(ev.reasons.some((m) => /deepseek control cell has 0 tasks/.test(m)));
  assert.ok(ev.reasons.some((m) => /deepseek treatment cell has 0 tasks/.test(m)));
  assert.equal(makeReceipt(ev).result, "error");
});

test("[M-F3] Manus F3 (C1): invalid program [{op:NOT_A_DSL_OP}] with omitted sealedIndex -> refused, error receipt", () => {
  const scored = makeScoredFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  scored.records.find((r) => r.family === "google-gemini" && r.arm === "treatment").program = [{ op: "NOT_A_DSL_OP" }];

  // Without sealedIndex: must fail closed (never "pass")!
  const evNoIndex = evaluateStageAPilot(scored, baseCuratorInputs());
  assert.equal(evNoIndex.result, "error");
  assert.equal(evNoIndex.reason_code, "INTEGRITY_OR_SCHEMA_ERROR");
  assert.ok(evNoIndex.reasons.some((m) => /sealedIndex \(Map\) is required/.test(m)));
  assert.equal(makeReceipt(evNoIndex).result, "error");

  // With sealedIndex: also fails closed!
  const evWithIndex = evaluateStageAPilot(scored, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(evWithIndex.result, "error");
  assert.equal(evWithIndex.reason_code, "INTEGRITY_OR_SCHEMA_ERROR");
  assert.equal(makeReceipt(evWithIndex).result, "error");
});

test("[M-F4] Manus F4 (C1): sealedIndex supplied with checks:[] while row counters say 8/8 -> refused as error", () => {
  const scored = makeScoredFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  const emptyChecks = new Map([...SEALED].map(([id, t]) => [id, { ...t, checks: [] }]));

  const ev = evaluateStageAPilot(scored, baseCuratorInputs(), { sealedIndex: emptyChecks });
  assert.equal(ev.result, "error");
  assert.equal(ev.reason_code, "INTEGRITY_OR_SCHEMA_ERROR");
  assert.ok(ev.reasons.some((m) => /exactly 8 \{input, output\} hidden checks/.test(m)));
  assert.equal(makeReceipt(ev).result, "error");
});

test("[M-F5] Manus F5 (C2): disjoint 10-task sets per family (0 shared IDs) -> refused as error", () => {
  const scored = makeScoredFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  const disjointIndex = new Map();
  for (const r of scored.records) {
    const orig = SEALED.get(r.task_id);
    r.task_id = `${r.family}-OTHER-${r.task_id}`;
    disjointIndex.set(r.task_id, { ...orig, id: r.task_id, task_id: r.task_id });
  }

  const ev = evaluateStageAPilot(scored, baseCuratorInputs(), { sealedIndex: disjointIndex });
  assert.equal(ev.result, "error");
  assert.equal(ev.reason_code, "INTEGRITY_OR_SCHEMA_ERROR");
  assert.ok(ev.reasons.some((m) => /missing from sealedIndex|not in frozen task_manifest/.test(m)));
  assert.equal(makeReceipt(ev).result, "error");
});

test("[M-P1] Manus P1 (C2/V3): real IS1-PROBE-CAL-003 plan & manifest binds both str/num tasks and refuses disjoint tasks", () => {
  const diskPlan = JSON.parse(
    readFileSync(new URL("../research/inheritance-001/pilot/IS1-PROBE-CAL-003-plan.json", import.meta.url), "utf8")
  );
  const { plan, tasks } = buildProbe({ probe: PROBE_3 });
  assert.equal(plan.plan_sha256, diskPlan.plan_sha256);
  assert.equal(tasks.length, 10);

  const { manifest, sealedIndex } = buildTaskManifestFromPlan(plan, tasks);
  assert.deepEqual(
    manifest.tasks.map((t) => t.task_id),
    diskPlan.tasks.map((t) => t.id)
  );
  assert.equal(manifest.tasks.filter((t) => t.domain === "str").length, 8);
  assert.equal(manifest.tasks.filter((t) => t.domain === "num").length, 2);

  // Genuine CAL-003 programs from tasks[i].sealed.program pass on both str and num domains.
  const realRecords = [];
  for (const family of ["google-gemini", "deepseek"]) {
    const modelId = MODEL_FOR_FAMILY[family];
    for (const arm of ["control", "treatment"]) {
      for (const t of tasks) {
        const pub = t.public;
        const rawText = arm === "treatment"
          ? `\`\`\`program\n${JSON.stringify(t.sealed.program)}\n\`\`\``
          : "```program\n[]\n```";
        realRecords.push({
          family,
          model_id: modelId,
          arm,
          task_id: pub.id,
          domain: pub.domain,
          finish_code: "NORMAL",
          raw_text: rawText,
          raw_text_sha256: sha256Text(rawText),
          ...(arm === "treatment" ? { ruled_out: null } : {}),
          family_mismatch: false,
        });
      }
    }
  }
  const realRawRun = {
    schema: STAGE_A_RAW_SCHEMA,
    study_id: "IS1-STAGE-A",
    run_id: RUN_ID,
    harness_commit: HARNESS_COMMIT,
    task_manifest_sha256: manifest.manifest_sha256,
    run_started_at: RUN_STARTED_AT,
    run_completed_at: RUN_COMPLETED_AT,
    records: realRecords,
  };
  const calInputs = baseCuratorInputs({ task_manifest: manifest });
  const { evaluation, receipt } = verifyAndBuildStageAReceipt({
    rawRun: realRawRun,
    sealedIndex,
    curatorInputs: calInputs,
    receiptMeta: {
      receiptId: mintReceiptId(1796750000200, Buffer.from("aabbccdd", "hex")),
      ...SUBJECT,
      executedAt: EXECUTED_AT,
      runId: RUN_ID,
      cost: { usd: 0.42 },
    },
  });
  assert.equal(evaluation.result, "pass");
  assert.equal(receipt.result, "pass");
  assert.deepEqual(validateReceiptCompat(receipt), []);
  assert.equal(isOpenWorkRecordIntact(receipt), true);

  // Disjoint unregistered task IDs against CAL-003 manifest are refused even under dryRun=true.
  const unregisteredRaw = [];
  const unregisteredIndex = new Map();
  for (const family of ["google-gemini", "deepseek"]) {
    for (let i = 0; i < 10; i++) {
      const tid = `${family}-UNREGISTERED-${i}`;
      const orig = tasks[i];
      unregisteredIndex.set(tid, {
        id: tid,
        task_id: tid,
        domain: orig.public.domain,
        examples: orig.public.prompt.examples,
        checks: orig.sealed.checks,
        program: orig.sealed.program,
        expected: orig.sealed.expected,
        canary: orig.sealed.canary,
        salt: orig.sealed.salt,
      });
      for (const arm of ["control", "treatment"]) {
        const rawText = `\`\`\`program\n${JSON.stringify(orig.sealed.program)}\n\`\`\``;
        unregisteredRaw.push({
          family,
          model_id: `${family}-dry`,
          arm,
          task_id: tid,
          domain: orig.public.domain,
          finish_code: "NORMAL",
          raw_text: rawText,
          raw_text_sha256: sha256Text(rawText),
          ...(arm === "treatment" ? { ruled_out: null } : {}),
          family_mismatch: false,
        });
      }
    }
  }
  const evDisjoint = verifyStageARun({
    rawRun: { ...realRawRun, records: unregisteredRaw },
    sealedIndex: unregisteredIndex,
    curatorInputs: calInputs,
    dryRun: true,
  });
  assert.equal(evDisjoint.result, "error");
  assert.equal(evDisjoint.reason_code, "INTEGRITY_OR_SCHEMA_ERROR");

  // Tampering a sealed task's check output breaks task_manifest commitment.
  const tamperedSealed = new Map([...sealedIndex].map(([k, v]) => [k, structuredClone(v)]));
  const firstTask = tamperedSealed.get(tasks[0].public.id);
  firstTask.checks[0].output = firstTask.checks[0].output + "X";
  const evTamper = verifyStageARun({ rawRun: realRawRun, sealedIndex: tamperedSealed, curatorInputs: calInputs });
  assert.equal(evTamper.result, "error");
  assert.ok(evTamper.reasons.some((m) => /checks sha256 mismatch/.test(m)));
});

test("[M-P2] Manus P2 (C1): fabricated failing programs without sealedIndex -> refused as error", () => {
  const scored = makeScoredFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  for (const r of scored.records) {
    if (r.verified) r.program = BAD_PROG;
  }
  const ev = evaluateStageAPilot(scored, baseCuratorInputs());
  assert.equal(ev.result, "error");
  assert.equal(ev.reason_code, "INTEGRITY_OR_SCHEMA_ERROR");
  assert.equal(makeReceipt(ev).result, "error");
});

test("[M-P3] Manus P3 (C1): mutating control scores on honest 10/10 tie with sealedIndex supplied -> error (never pass)", () => {
  const rawTie = makeRawRunFromSpec({
    "google-gemini": { control: codes(10), treatment: codes(10) },
    deepseek: { control: codes(10), treatment: codes(10) },
  });
  const honestScored = scoreStageARecords(rawTie, SEALED);
  const honestEval = evaluateStageAPilot(honestScored, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(honestEval.result, "inconclusive");
  assert.equal(honestEval.reason_code, "BASELINE_PASSED_CONTROL_NOT_BEATEN");

  // Mutate only control score flags without changing raw_text or programs; sealedIndex still supplied.
  const suppressed = structuredClone(honestScored);
  for (const r of suppressed.records) {
    if (r.arm === "control") {
      r.verified = false;
      r.code = "WRONG";
      r.checks_passed = 0;
    }
  }
  const evSuppressed = evaluateStageAPilot(suppressed, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(evSuppressed.result, "error");
  assert.equal(evSuppressed.reason_code, "INTEGRITY_OR_SCHEMA_ERROR");
  assert.ok(evSuppressed.reasons.some((m) => /disagrees with recomputed/.test(m)));
  assert.equal(makeReceipt(evSuppressed).result, "error");

  // Also test tampering r.ruled_out while keeping ruled_out_input untouched -> caught!
  const roTampered = structuredClone(honestScored);
  roTampered.records.find((r) => r.arm === "treatment").ruled_out = {
    status: "SUPPORTED",
    example_index: 0,
    output: "spoofed",
    reason: null,
  };
  const evRoTampered = evaluateStageAPilot(roTampered, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(evRoTampered.result, "error");
  assert.ok(evRoTampered.reasons.some((m) => /ruled_out disagrees with recomputed/.test(m)));
});

test("[M-P5] Manus P5 / V1: run_pin mismatches (interpreter, verifier, commit, run_id) -> error", () => {
  const scored = makeScoredFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });

  const badInterp = baseCuratorInputs({
    run_pin: {
      run_id: RUN_ID,
      expected_interpreter_sha256: "f".repeat(64),
      expected_verifier_sha256: IS1_VERIFIER_SELF_SHA256,
      harness_commit: HARNESS_COMMIT,
    },
  });
  const ev1 = evaluateStageAPilot(scored, badInterp, { sealedIndex: SEALED });
  assert.equal(ev1.result, "error");
  assert.ok(ev1.reasons.some((m) => /runtime interpreter_sha256/.test(m)));

  const badVerifier = baseCuratorInputs({
    run_pin: {
      run_id: RUN_ID,
      expected_interpreter_sha256: IS1_INTERPRETER_SHA256,
      expected_verifier_sha256: "e".repeat(64),
      harness_commit: HARNESS_COMMIT,
    },
  });
  const ev2 = evaluateStageAPilot(scored, badVerifier, { sealedIndex: SEALED });
  assert.equal(ev2.result, "error");
  assert.ok(ev2.reasons.some((m) => /runtime verifier_sha256/.test(m)));

  const badRunId = evaluateStageAPilot({ ...scored, run_id: "OTHER-RUN" }, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(badRunId.result, "error");

  const badCommit = evaluateStageAPilot({ ...scored, harness_commit: "0".repeat(40) }, baseCuratorInputs(), { sealedIndex: SEALED });
  assert.equal(badCommit.result, "error");
});

// ── Verifier Contract V4–V8 Tests ──────────────────────────────────────────────────────────────────────
test("[C-V4] TEST-ONLY / fixture / synthetic / mock / dry-run inputs refused on real path, allowed only with dryRun=true", () => {
  const validRaw = makeRawRunFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });

  // 1. Fixture marker in curatorInputs -> refused on real path
  for (const marker of ["TEST-ONLY-run-1", "fixture-run", "SYNTHETIC-01", "dry-run-2", "mock_panel"]) {
    const badInputs = baseCuratorInputs({
      run_pin: {
        run_id: marker,
        expected_interpreter_sha256: IS1_INTERPRETER_SHA256,
        expected_verifier_sha256: IS1_VERIFIER_SELF_SHA256,
        harness_commit: HARNESS_COMMIT,
      },
    });
    assert.throws(
      () => verifyStageARun({ rawRun: { ...validRaw, run_id: marker }, sealedIndex: SEALED, curatorInputs: badInputs }),
      CuratorInputError
    );
  }

  // 2. Fixture marker in rawRun study_id or model_id -> refused on real path
  const badModelRaw = structuredClone(validRaw);
  badModelRaw.records[0].model_id = "mock-gemini-test";
  const evBadModel = verifyStageARun({ rawRun: badModelRaw, sealedIndex: SEALED, curatorInputs: baseCuratorInputs() });
  assert.equal(evBadModel.result, "error");
  assert.ok(evBadModel.reasons.some((m) => /FIXTURE_OR_TEST_ONLY_REFUSED/.test(m)));

  // 3. Same fixture input allowed ONLY when dryRun: true, marked not_a_result, and cannot produce real receipt
  const dryInputs = baseCuratorInputs({
    run_pin: {
      run_id: "TEST-ONLY-dry-1",
      expected_interpreter_sha256: IS1_INTERPRETER_SHA256,
      expected_verifier_sha256: IS1_VERIFIER_SELF_SHA256,
      harness_commit: HARNESS_COMMIT,
    },
  });
  const dryRaw = { ...validRaw, run_id: "TEST-ONLY-dry-1" };
  const dryEval = verifyStageARun({ rawRun: dryRaw, sealedIndex: SEALED, curatorInputs: dryInputs, dryRun: true });
  assert.equal(dryEval.result, "pass");
  assert.equal(dryEval.dry_run, true);
  assert.equal(dryEval.not_a_result, true);

  assert.throws(
    () => makeReceipt(dryEval, "TEST-ONLY-dry-1"),
    FixtureRefusedError
  );

  const dryReceipt = makeReceipt(dryEval, "TEST-ONLY-dry-1", { usd: 0 }, { dryRun: true });
  assert.ok(dryReceipt.scope_note.startsWith("[DRY-RUN TEST-ONLY] "));
  assert.deepEqual(validateReceiptCompat(dryReceipt), []);
});

test("[C-V5] strict UTC calendar and time order checks", () => {
  assert.throws(() => parseStrictUtcMs("2026-02-30T00:00:00Z", "bad"), /not a valid UTC calendar date/);
  assert.throws(() => parseStrictUtcMs("2026-12-12T10:00:00", "no-z"), /ISO-8601 UTC/);

  const rawRun = makeRawRunFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });

  // policy_decided_at >= run_started_at refused
  const latePolicy = baseCuratorInputs({ policy_decided_at: RUN_STARTED_AT });
  const evLate = verifyStageARun({ rawRun, sealedIndex: SEALED, curatorInputs: latePolicy });
  assert.equal(evLate.result, "error");
  assert.ok(evLate.reasons.some((m) => /time order violation/.test(m)));

  // run_completed_at < run_started_at refused
  const reversedRun = { ...rawRun, run_started_at: RUN_COMPLETED_AT, run_completed_at: RUN_STARTED_AT };
  const evRev = verifyStageARun({ rawRun: reversedRun, sealedIndex: SEALED, curatorInputs: baseCuratorInputs() });
  assert.equal(evRev.result, "error");
  assert.ok(evRev.reasons.some((m) => /time order violation/.test(m)));

  // executedAt < run_completed_at refused in buildVerifierReceipt
  const okEval = verifyStageARun({ rawRun, sealedIndex: SEALED, curatorInputs: baseCuratorInputs() });
  assert.throws(
    () => buildVerifierReceipt(okEval, {
      receiptId: mintReceiptId(1796750000100, Buffer.from("01020304", "hex")),
      ...SUBJECT,
      executedAt: "2026-12-14T11:00:00.000Z",
      runId: RUN_ID,
    }),
    /INVALID_TIME_ORDER/
  );
});

test("[C-V6] receipt scope_note displays every cell verdict and mapping without silent truncation", () => {
  const rawRun = makeRawRunFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  const { evaluation, receipt } = verifyAndBuildStageAReceipt({
    rawRun,
    sealedIndex: SEALED,
    curatorInputs: baseCuratorInputs(),
    receiptMeta: {
      receiptId: mintReceiptId(1796750000100, Buffer.from("01020304", "hex")),
      ...SUBJECT,
      executedAt: EXECUTED_AT,
      runId: RUN_ID,
      cost: { usd: 0.5 },
    },
  });
  assert.ok(receipt.scope_note.includes("deepseek[ctrl=0/10(BEATEN),trt=5/10(PASS),base=0/10:BEAT,gate:BEAT"));
  assert.ok(receipt.scope_note.includes("google-gemini[ctrl=8/10(BEATEN),trt=10/10(PASS),base=9/10:BEAT,gate:BEAT"));
  assert.ok(receipt.scope_note.includes("=> PASS_BASELINE_AND_CONTROL -> pass (spend_gate=OPEN)"));
  assert.ok(receipt.scope_note.length <= 1000);

  // Refuses silent truncation if runId makes scope_note > 1000 chars
  assert.throws(
    () => verifyAndBuildStageAReceipt({
      rawRun: { ...rawRun, run_id: "R".repeat(900) },
      sealedIndex: SEALED,
      curatorInputs: baseCuratorInputs({
        run_pin: {
          run_id: "R".repeat(120),
          expected_interpreter_sha256: IS1_INTERPRETER_SHA256,
          expected_verifier_sha256: IS1_VERIFIER_SELF_SHA256,
          harness_commit: HARNESS_COMMIT,
        },
      }),
      receiptMeta: {
        receiptId: mintReceiptId(1796750000100, Buffer.from("01020304", "hex")),
        ...SUBJECT,
        executedAt: EXECUTED_AT,
        runId: "R".repeat(120),
      },
    }),
    /SCOPE_NOTE_TOO_LONG|run_id/
  );
  // Also test direct >1000 scope_note error with 10 families
  const tenFamSpec = {};
  const tenBaselines = {};
  for (let i = 1; i <= 10; i++) {
    const f = `family-verylongname-${String(i).padStart(2, "0")}`;
    tenFamSpec[f] = { control: codes(8), treatment: codes(10) };
    tenBaselines[f] = { verified: 9, assigned: 10, source: "audit", task_manifest_sha256: TASK_MANIFEST.manifest_sha256 };
  }
  const tenEval = verifyStageARun({
    rawRun: makeRawRunFromSpec(tenFamSpec),
    sealedIndex: SEALED,
    curatorInputs: baseCuratorInputs({ locked_baselines: tenBaselines, min_families_beating_baseline: 2 }),
  });
  assert.throws(() => makeReceipt(tenEval), /SCOPE_NOTE_TOO_LONG/);
  void evaluation;
});

test("[C-V7] nested curator inputs (run_pin, task_manifest, locked_baselines) have zero defaults", () => {
  for (const nestedKey of ["run_id", "expected_interpreter_sha256", "expected_verifier_sha256", "harness_commit"]) {
    const inp = baseCuratorInputs();
    delete inp.run_pin[nestedKey];
    assert.ok(validateCuratorInputs(inp).some((m) => m.includes(`run_pin.${nestedKey}`)), `missing run_pin.${nestedKey}`);
  }
  for (const nestedKey of ["manifest_id", "plan_sha256", "tasks", "manifest_sha256"]) {
    const inp = baseCuratorInputs();
    inp.task_manifest = structuredClone(inp.task_manifest);
    delete inp.task_manifest[nestedKey];
    assert.ok(validateCuratorInputs(inp).some((m) => m.includes(`task_manifest.${nestedKey}`)), `missing task_manifest.${nestedKey}`);
  }
  for (const nestedKey of ["verified", "assigned", "source", "task_manifest_sha256"]) {
    const inp = baseCuratorInputs();
    inp.locked_baselines = structuredClone(inp.locked_baselines);
    delete inp.locked_baselines.deepseek[nestedKey];
    assert.ok(validateCuratorInputs(inp).some((m) => m.includes(`locked_baselines.deepseek.${nestedKey}`)), `missing locked_baselines.deepseek.${nestedKey}`);
  }
});

test("[C-V8] strict JSON parser refuses duplicate keys, invalid UTF-8, prototype keys, and raw pre-scored fields", () => {
  assert.throws(() => parseStrictJson('{"a":1,"a":2}'), StrictJsonError);
  assert.throws(() => parseStrictJson('{"a":1,"\\u0061":2}'), StrictJsonError);
  assert.throws(() => parseStrictJson('{"nested":{"x":1,"x":2}}'), StrictJsonError);
  assert.throws(() => parseStrictJson('{"__proto__":1}'), StrictJsonError);
  assert.throws(() => parseStrictJson('{"x":1e999}'), StrictJsonError);
  assert.throws(() => parseStrictJson('{"x":1} trailing'), StrictJsonError);
  assert.throws(() => parseStrictJson(Buffer.from([0x7b, 0xff, 0x7d])), StrictJsonError);

  assert.throws(() => parseCuratorInputsJson('{"a":1,"a":2}'), StrictJsonError);

  // Raw call carrying pre-scored fields (verified, code, checks_passed) refused
  const rawRun = makeRawRunFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  const poisonedRaw = structuredClone(rawRun);
  poisonedRaw.records[0].verified = true;
  assert.throws(() => verifyStageARun({ rawRun: poisonedRaw, sealedIndex: SEALED, curatorInputs: baseCuratorInputs() }), /RAW_CALL_INVALID/);

  // Unknown finish_code refused
  const badFinish = structuredClone(rawRun);
  badFinish.records[0].finish_code = "BOGUS";
  assert.throws(() => scoreStageARecords(badFinish, SEALED), /UNKNOWN_FINISH_CODE/);

  // Duplicate key inside rawRunBytes refused
  const rawBytes = JSON.stringify(rawRun).replace('"study_id":', '"study_id":"dup","study_id":');
  assert.throws(() => verifyStageARun({ rawRunBytes: rawBytes, sealedIndex: SEALED, curatorInputs: baseCuratorInputs() }), StrictJsonError);

  // Hand-crafted or mutated-in-place evaluation refused by buildVerifierReceipt
  assert.throws(
    () => makeReceipt({ result: "pass", reason_code: "SPOOF", per_family: [], reasons: [], spend_gate_passed: true, curator_inputs_sha256: "a".repeat(64) }),
    /UNVERIFIED_EVALUATION/
  );
  const failEval = verifyStageARun({
    rawRun: makeRawRunFromSpec({
      "google-gemini": { control: codes(8), treatment: codes(9) },
      deepseek: { control: codes(0), treatment: codes(0) },
    }),
    sealedIndex: SEALED,
    curatorInputs: baseCuratorInputs(),
  });
  assert.equal(failEval.result, "fail");
  failEval.result = "pass";
  assert.throws(() => makeReceipt(failEval), /UNVERIFIED_EVALUATION/);
});

test("[M-P4] Manus P4 (C3): first ```program fence is checked first; oversized/malformed/empty/duplicate-key blocks never skip to second fence", () => {
  // Manus exact P4: first block is valid WRONG program padded past 2000 chars, second block is GOOD_PROG.
  const normalTwo = `${BAD_FENCE}\n${GOOD_FENCE}`;
  const oversizedTwo = `\`\`\`program\n${JSON.stringify(BAD_PROG)}${" ".repeat(2001)}\n\`\`\`\n${GOOD_FENCE}`;
  assert.deepEqual(extractProgram(normalTwo).program, BAD_PROG);
  const extOver = extractProgram(oversizedTwo);
  assert.equal(extOver.program, null);
  assert.equal(extOver.error, "PROGRAM_BLOCK_TOO_LONG");

  // Under Stage A scoring & evaluation: normalTwo -> fail; oversizedTwo -> MALFORMED_OR_MISSING -> fail (never pass!)
  const makeTwoBlockRun = (trtText) => makeRawRunFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  const normalRun = makeTwoBlockRun();
  const oversizedRun = makeTwoBlockRun();
  for (const r of normalRun.records) {
    if (r.arm === "treatment") {
      r.raw_text = normalTwo;
      r.raw_text_sha256 = sha256Text(normalTwo);
    }
  }
  for (const r of oversizedRun.records) {
    if (r.arm === "treatment") {
      r.raw_text = oversizedTwo;
      r.raw_text_sha256 = sha256Text(oversizedTwo);
    }
  }
  const evNormal = verifyStageARun({ rawRun: normalRun, sealedIndex: SEALED, curatorInputs: baseCuratorInputs() });
  const evOver = verifyStageARun({ rawRun: oversizedRun, sealedIndex: SEALED, curatorInputs: baseCuratorInputs() });
  assert.equal(evNormal.result, "fail");
  assert.equal(evOver.result, "fail");
  assert.equal(evOver.per_family[0].treatment.counts.MALFORMED_OR_MISSING, 10);
  assert.equal(evOver.per_family[1].treatment.counts.MALFORMED_OR_MISSING, 10);

  // Empty first block followed by valid second block -> EMPTY_PROGRAM_BLOCK (no skip)
  const emptyFirst = `\`\`\`program\n\`\`\`\n${GOOD_FENCE}`;
  assert.deepEqual(extractProgram(emptyFirst), { program: null, error: "EMPTY_PROGRAM_BLOCK" });

  // Unclosed first block followed by valid second block -> PROGRAM_NOT_JSON (no skip)
  const unclosedFirst = `\`\`\`program\nnot closed\n${GOOD_FENCE}`;
  assert.deepEqual(extractProgram(unclosedFirst), { program: null, error: "PROGRAM_NOT_JSON" });

  // Unclosed block with no closing fence at all -> UNCLOSED_PROGRAM_BLOCK
  assert.deepEqual(extractProgram(`\`\`\`program\n${JSON.stringify(GOOD_PROG)}\n`), { program: null, error: "UNCLOSED_PROGRAM_BLOCK" });

  // Exact 2000 vs 2001 boundary
  const padBody = (len) => {
    const prefix = "[";
    const suffix = `${JSON.stringify(GOOD_PROG[0])}]`;
    return prefix + " ".repeat(len - prefix.length - suffix.length) + suffix;
  };
  const body2000 = padBody(MAX_PROGRAM_BLOCK_CHARS);
  const body2001 = padBody(MAX_PROGRAM_BLOCK_CHARS + 1);
  assert.equal(body2000.length, 2000);
  assert.equal(body2001.length, 2001);
  assert.deepEqual(extractProgram(`\`\`\`program\n${body2000}\n\`\`\``), { program: GOOD_PROG, error: null });
  assert.deepEqual(extractProgram(`\`\`\`program\n${body2001}\n\`\`\`\n${GOOD_FENCE}`), { program: null, error: "PROGRAM_BLOCK_TOO_LONG" });

  // Duplicate key in program JSON refused
  assert.deepEqual(
    extractProgram('```program\n[{"op":"sort","op":"reverse"}]\n```'),
    { program: null, error: "PROGRAM_DUPLICATE_KEY" }
  );

  // CRLF fences parse cleanly
  assert.deepEqual(
    extractProgram(`\`\`\`program\r\n${JSON.stringify(GOOD_PROG)}\r\n\`\`\``),
    { program: GOOD_PROG, error: null }
  );

  // [needs registration] pin guard: historical interpreter sha256 cannot pass against C3 parser without re-registration
  assert.notEqual(IS1_INTERPRETER_SHA256, IS1_HISTORICAL_INTERPRETER_SHA256);
  const rawPass = makeRawRunFromSpec({
    "google-gemini": { control: codes(8), treatment: codes(10) },
    deepseek: { control: codes(0), treatment: codes(5) },
  });
  const historicalInputs = baseCuratorInputs({
    run_pin: {
      run_id: RUN_ID,
      expected_interpreter_sha256: IS1_HISTORICAL_INTERPRETER_SHA256,
      expected_verifier_sha256: IS1_VERIFIER_SELF_SHA256,
      harness_commit: HARNESS_COMMIT,
    },
  });
  const evHistoricalPin = verifyStageARun({ rawRun: rawPass, sealedIndex: SEALED, curatorInputs: historicalInputs });
  assert.equal(evHistoricalPin.result, "error");
  assert.equal(evHistoricalPin.reason_code, "INTEGRITY_OR_SCHEMA_ERROR");
  assert.ok(evHistoricalPin.reasons.some((m) => /runtime interpreter_sha256/.test(m)));
});
