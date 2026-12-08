// Open Work verifier definition and Stage A pilot receipt builder for the Inheritance Study 001
// data-only interpreter ("is1-data-only").
//
// PURE (besides VERIFIER.code_sha256 from ./verify.mjs): no network, no clock, no randomness, no model calls.
// Modelled on CRUX_VERIFIER and receiptBody in scripts/lib/crux-core.mjs, and compatible with
// validateVerifier / validateReceipt / seal / isIntact in api/_work.js (on main).
//
// Epistemic scope:
//   • Scores hand-over records by re-running each record's first ```program block in the data-only
//     interpreter (scripts/inheritance-001/lib/dsl.mjs + verify.mjs) on the task's 8 hidden checks.
//   • Applies Hand-over v3 Stage A rules and Open Work Hand-over Milestone 1 criteria.
//   • Wherever Hand-over v3 or Milestone 1's wording does not settle pass, fail, inconclusive, or error,
//     the decision is a required named curator input with NO default. This module refuses to guess.
import { Buffer } from "node:buffer";
import { canonicalJSON, sha256 as sha256Text, CANONICALIZATION, FP_ID_RE } from "../../../api/_footprints.js";
import { runProgram, formatValue, parseValue, extractProgram, ProgramError } from "./dsl.mjs";
import { VERIFIER as IS1_INNER_VERIFIER, verifyArtifact } from "./verify.mjs";

export const IS1_VERIFIER_ID = "is1-data-only";
export const IS1_VERIFIER_VERSION = "is1-data-only/1.0";
export const IS1_INTERPRETER_SHA256 = IS1_INNER_VERIFIER.code_sha256;
export const STAGE_A_SCORED_SCHEMA = "is1-stage-a-scored/1.0";

// Exact Open Work constants mirrored from api/_work.js (so this branch, stacked on inheritance-001-sync,
// produces byte-identical receipts and passes validateVerifier / validateReceipt on main).
export const VERIFIER_SCHEMA = "work-verifier/1.0";
export const VERIFIER_RECEIPT_SCHEMA = "verifier-receipt/1.0";
export const VERIFIER_KINDS = Object.freeze(["deterministic-test", "human-adjudication", "model-judge"]);
export const RECEIPT_RESULTS = Object.freeze(["pass", "fail", "error", "inconclusive"]);
export const VERIFIER_ID_RE = /^[a-z0-9][a-z0-9.-]{2,60}$/;
export const WORK_EVENT_ID_RE = /^OMN-WE-\d{13}-[0-9a-f]{8}$/;
export const RECEIPT_ID_RE = /^OMN-VR-\d{13}-[0-9a-f]{8}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const HEX64 = /^[0-9a-f]{64}$/;
const RECEIPT_LIMITS = Object.freeze({ item: 1000, limitations: 12 });

// Hand-over v3 Stage A constants (settled by v3; not curator choices).
export const CALL_CODES = Object.freeze([
  "SUCCESS",
  "WRONG",
  "REFUSED",
  "TRUNCATED",
  "MALFORMED_OR_MISSING",
  "API_ERROR",
]);
export const STAGE_A_ARMS = Object.freeze(["control", "treatment"]);
export const STAGE_A_RULES = Object.freeze({
  hidden_checks_per_task: 8,
  instrument_fault_min_truncated_per_cell: 2, // v3: >= 2 TRUNCATED in any family x arm cell
  min_producer_families_for_m1: 2,            // M1: "for producers of at least two model families"
  spend_gate_requires_strict_beat_per_family: true, // v3(a): treatment > control in every family; tie is fail
  ruled_out_floor_supported: 6,               // v3 U4: >= 6/10 minimum; any stricter bar is curator input
});

export const RULES_SHA256 = sha256Text(canonicalJSON({
  version: IS1_VERIFIER_VERSION,
  interpreter_sha256: IS1_INTERPRETER_SHA256,
  rules: STAGE_A_RULES,
  call_codes: CALL_CODES,
  arms: STAGE_A_ARMS,
}));

// The registered Open Work verifier definition (work-verifier/1.0 fields; curator tool seals and admits it).
export const IS1_DATA_ONLY_VERIFIER = Object.freeze({
  id: IS1_VERIFIER_ID,
  kind: "deterministic-test",
  description: `Scores Inheritance Study 001 Stage A hand-over records by re-running each record's first program block in the data-only DSL interpreter (scripts/inheritance-001/lib/dsl.mjs + verify.mjs, code sha256 ${IS1_INTERPRETER_SHA256.slice(0, 16)}…) on the task's ${STAGE_A_RULES.hidden_checks_per_task} hidden checks, then evaluates per-family verified shares against curator-locked baselines and Stage A rules (scripts/inheritance-001/lib/open-work-verifier.mjs). Producer models are measured, not asked to judge.`,
  method: Object.freeze({ name: "is1-data-only-stage-a", version: IS1_VERIFIER_VERSION }),
  lineage_id: null,
});

// Named curator inputs with NO defaults. Every field is required when evaluating a Stage A pilot.
export const CURATOR_INPUT_KEYS = Object.freeze([
  "expected_tasks_per_family",
  "locked_baselines",
  "min_families_beating_baseline",
  "outcome_baseline_pass_control_not_beaten",
  "outcome_partial_family_pass",
  "outcome_instrument_fault",
  "outcome_api_errors_decisive",
  "ruled_out_min_supported",
]);

export const CURATOR_INPUT_OPTIONS = Object.freeze({
  outcome_baseline_pass_control_not_beaten: Object.freeze(["pass", "fail", "inconclusive"]),
  outcome_partial_family_pass: Object.freeze(["fail", "inconclusive"]),
  outcome_instrument_fault: Object.freeze(["inconclusive", "error", "fail"]),
  outcome_api_errors_decisive: Object.freeze(["fail", "inconclusive", "error"]),
});

export class CuratorInputError extends Error {
  constructor(errors) {
    super(`INVALID_CURATOR_INPUTS: ${errors.join("; ")}`);
    this.code = "INVALID_CURATOR_INPUTS";
    this.errors = errors;
  }
}

// ── Sealing & Open Work receipt validation (byte-identical to api/_work.js) ─────────────────────────
const contentOf = (rec) => {
  // eslint-disable-next-line no-unused-vars
  const { integrity, ...rest } = rec;
  return rest;
};
export const receiptContentHash = (rec) => sha256Text(canonicalJSON(contentOf(rec)));
export function sealOpenWorkRecord(rec) {
  return { ...rec, integrity: { canonicalization: CANONICALIZATION, content_sha256: receiptContentHash(rec) } };
}
export function isOpenWorkRecordIntact(rec) {
  return Boolean(
    rec?.integrity?.canonicalization === CANONICALIZATION &&
    HEX64.test(rec.integrity.content_sha256 || "") &&
    receiptContentHash(rec) === rec.integrity.content_sha256
  );
}
export function mintReceiptId(ms, bytes) {
  const hex8 = Buffer.from(bytes).toString("hex").slice(0, 8).padStart(8, "0");
  return `OMN-VR-${String(ms).padStart(13, "0")}-${hex8}`;
}

const isStr = (s, max, min = 1) => typeof s === "string" && s.trim().length >= min && s.length <= max;
const RECEIPT_KEYS = ["schema", "id", "verifier_id", "subject", "result", "method", "scope_note", "limitations", "executed_at", "cost", "integrity"];
const VERIFIER_KEYS = ["schema", "id", "kind", "description", "method", "lineage_id", "registered_by", "registered_at", "integrity"];

/** Exact mirror of validateVerifier in api/_work.js (returns [] iff valid). */
export function validateVerifierCompat(v) {
  const e = [];
  if (!v || typeof v !== "object" || Array.isArray(v)) return ["verifier must be an object"];
  for (const k of Object.keys(v)) if (!VERIFIER_KEYS.includes(k)) e.push(`verifier: unknown field "${k}"`);
  if (v.schema !== VERIFIER_SCHEMA) e.push(`schema must be ${VERIFIER_SCHEMA}`);
  if (!VERIFIER_ID_RE.test(v.id || "")) e.push("id: lowercase slug, 3–61 chars");
  if (!VERIFIER_KINDS.includes(v.kind)) e.push(`kind must be one of ${VERIFIER_KINDS.join(", ")} (a curator is not a verifier)`);
  if (!isStr(v.description, RECEIPT_LIMITS.item)) e.push("description required");
  if (!v.method || !isStr(v.method.name, 120) || !isStr(v.method.version, 60)) e.push("method {name, version} required");
  if (v.kind === "model-judge" ? !isStr(v.lineage_id, 40) : !(v.lineage_id === null || isStr(v.lineage_id, 40))) e.push("lineage_id: required for a model-judge, else null or a string");
  if (!v.registered_by || v.registered_by.kind !== "curator" || !isStr(v.registered_by.id, 80)) e.push('registered_by must be {kind:"curator", id}');
  if (!ISO_RE.test(v.registered_at || "")) e.push("registered_at must be ISO-8601 UTC");
  return e;
}

/** Exact mirror of validateReceipt in api/_work.js (returns [] iff valid). */
export function validateReceiptCompat(r) {
  const e = [];
  if (!r || typeof r !== "object" || Array.isArray(r)) return ["receipt must be an object"];
  for (const k of Object.keys(r)) if (!RECEIPT_KEYS.includes(k)) e.push(`receipt: unknown field "${k}"`);
  if (r.schema !== VERIFIER_RECEIPT_SCHEMA) e.push(`schema must be ${VERIFIER_RECEIPT_SCHEMA}`);
  if (!RECEIPT_ID_RE.test(r.id || "")) e.push("id must match OMN-VR-<13 digits>-<8 hex>");
  if (!VERIFIER_ID_RE.test(r.verifier_id || "")) e.push("verifier_id required");
  const s = r.subject || {};
  for (const k of Object.keys(s)) if (!["claim_event_id", "footprint_id", "content_sha256"].includes(k)) e.push(`receipt.subject: unknown field "${k}"`);
  if (!WORK_EVENT_ID_RE.test(s.claim_event_id || "") || !FP_ID_RE.test(s.footprint_id || "") || !HEX64.test(s.content_sha256 || "")) e.push("subject must name {claim_event_id, footprint_id, content_sha256} exactly");
  if (!RECEIPT_RESULTS.includes(r.result)) e.push(`result must be one of ${RECEIPT_RESULTS.join(", ")}`);
  if (!r.method || !isStr(r.method.name, 120) || !isStr(r.method.version, 60)) e.push("method {name, version} required");
  if (!isStr(r.scope_note, RECEIPT_LIMITS.item)) e.push("scope_note required: what this receipt does and does not establish");
  if (!Array.isArray(r.limitations) || r.limitations.length === 0 || r.limitations.length > RECEIPT_LIMITS.limitations || !r.limitations.every((x) => isStr(x, RECEIPT_LIMITS.item))) e.push(`limitations must be 1–${RECEIPT_LIMITS.limitations} non-empty strings`);
  if (!ISO_RE.test(r.executed_at || "")) e.push("executed_at must be ISO-8601 UTC");
  if (r.cost != null) {
    const c = r.cost;
    if (typeof c !== "object" || Array.isArray(c) || !Object.entries(c).every(([k, v]) => ["usd", "cpu_ms", "human_minutes", "model_tokens"].includes(k) && typeof v === "number" && Number.isFinite(v) && v >= 0)) {
      e.push("cost: {usd?, cpu_ms?, human_minutes?, model_tokens?} non-negative numbers");
    }
  }
  return e;
}

// ── Curator input validation (fail closed, zero defaults) ────────────────────────────────────────────
export function validateCuratorInputs(inputs) {
  const e = [];
  if (!inputs || typeof inputs !== "object" || Array.isArray(inputs)) return ["curatorInputs must be an object"];
  for (const k of Object.keys(inputs)) if (!CURATOR_INPUT_KEYS.includes(k)) e.push(`unknown curator input "${k}"`);
  for (const k of CURATOR_INPUT_KEYS) if (!(k in inputs) || inputs[k] === undefined || inputs[k] === null) e.push(`missing required curator input "${k}" (no default)`);

  const nTasks = inputs.expected_tasks_per_family;
  if (nTasks != null && (!Number.isInteger(nTasks) || nTasks < 1)) e.push("expected_tasks_per_family must be an integer >= 1");

  const lb = inputs.locked_baselines;
  let families = [];
  if (lb != null) {
    if (typeof lb !== "object" || Array.isArray(lb)) {
      e.push("locked_baselines must be an object keyed by model family id");
    } else {
      families = Object.keys(lb);
      if (families.length < STAGE_A_RULES.min_producer_families_for_m1) {
        e.push(`locked_baselines must name at least ${STAGE_A_RULES.min_producer_families_for_m1} producer model families`);
      }
      for (const fam of families) {
        if (!isStr(fam, 64)) e.push(`locked_baselines family key "${fam}" must be a non-empty string`);
        const b = lb[fam];
        if (!b || typeof b !== "object" || Array.isArray(b)) { e.push(`locked_baselines.${fam} must be {verified, assigned, source}`); continue; }
        for (const bk of Object.keys(b)) if (!["verified", "assigned", "source"].includes(bk)) e.push(`locked_baselines.${fam}: unknown field "${bk}"`);
        if (!Number.isInteger(b.assigned) || b.assigned < 1) e.push(`locked_baselines.${fam}.assigned must be an integer >= 1`);
        if (!Number.isInteger(b.verified) || b.verified < 0 || (Number.isInteger(b.assigned) && b.verified > b.assigned)) {
          e.push(`locked_baselines.${fam}.verified must be an integer in [0, assigned]`);
        }
        if (!isStr(b.source, 300)) e.push(`locked_baselines.${fam}.source must be a non-empty provenance string`);
      }
    }
  }

  const minFam = inputs.min_families_beating_baseline;
  if (minFam != null) {
    if (!Number.isInteger(minFam) || minFam < STAGE_A_RULES.min_producer_families_for_m1) {
      e.push(`min_families_beating_baseline must be an integer >= ${STAGE_A_RULES.min_producer_families_for_m1}`);
    } else if (families.length >= STAGE_A_RULES.min_producer_families_for_m1 && minFam > families.length) {
      e.push(`min_families_beating_baseline (${minFam}) cannot exceed locked_baselines family count (${families.length})`);
    }
  }

  for (const [k, allowed] of Object.entries(CURATOR_INPUT_OPTIONS)) {
    if (inputs[k] != null && !allowed.includes(inputs[k])) {
      e.push(`${k} must be one of ${allowed.join(", ")} (got ${JSON.stringify(inputs[k])})`);
    }
  }

  const roMin = inputs.ruled_out_min_supported;
  if (roMin != null) {
    if (!Number.isInteger(roMin) || roMin < 1) e.push("ruled_out_min_supported must be an integer >= 1");
    else if (Number.isInteger(nTasks) && roMin > nTasks) e.push(`ruled_out_min_supported (${roMin}) cannot exceed expected_tasks_per_family (${nTasks})`);
    else if (Number.isInteger(nTasks) && roMin < Math.floor(nTasks / 2) + 1) {
      e.push(`ruled_out_min_supported (${roMin}) is below v3 U4's strict-majority floor (${Math.floor(nTasks / 2) + 1} of ${nTasks})`);
    }
  }

  return e;
}

// ── Exact one-sided paired McNemar (sign) test per Hand-over v3 ──────────────────────────────────────
function comb(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) r = (r * (n - i + 1)) / i;
  return r;
}

export function exactOneSidedSignP(b, c) {
  const n = b + c;
  if (n === 0) return 1;
  let sum = 0;
  for (let k = b; k <= n; k++) sum += comb(n, k);
  return sum / Math.pow(2, n);
}

// ── Data-only interpreter scoring for raw Stage A records (connects to dsl.mjs + verify.mjs) ─────────
/**
 * Score a Hand-over v3 U1–U2 ruled-out item in the data-only interpreter.
 * item: { program, example_index } | null; examples: [{ input, output }, ...].
 * Returns { status: "SUPPORTED" | "UNSUPPORTED", example_index, output, reason }.
 */
export function scoreRuledOutItem(item, examples, domain = "str") {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    return { status: "UNSUPPORTED", example_index: null, output: null, reason: "MISSING_ITEM" };
  }
  const idx = item.example_index;
  if (!Number.isInteger(idx) || idx < 0 || !Array.isArray(examples) || idx >= examples.length) {
    return { status: "UNSUPPORTED", example_index: idx ?? null, output: null, reason: "INVALID_EXAMPLE_INDEX" };
  }
  if (!Array.isArray(item.program) || item.program.length === 0) {
    return { status: "UNSUPPORTED", example_index: idx, output: null, reason: "NO_PROGRAM" };
  }
  try {
    const ex = examples[idx];
    const got = formatValue(runProgram(item.program, parseValue(ex.input, domain), domain), domain);
    if (got !== ex.output) return { status: "SUPPORTED", example_index: idx, output: got, reason: null };
    return { status: "UNSUPPORTED", example_index: idx, output: got, reason: "MATCHES_EXAMPLE_OUTPUT" };
  } catch (e) {
    return { status: "UNSUPPORTED", example_index: idx, output: null, reason: e instanceof ProgramError ? e.code : "INTERPRETER_ERROR" };
  }
}

/**
 * Score raw Stage A producer calls with the real data-only interpreter (dsl.mjs + verify.mjs).
 * rawCalls: [{ family, model_id, arm: "control"|"treatment", task_id, domain?, finish_code, raw_text?, ruled_out?, family_mismatch? }]
 *   finish_code: "NORMAL" | "REFUSED" | "TRUNCATED" | "API_ERROR"
 * sealedIndex: Map<task_id, { checks: [{input, output}], examples?: [{input, output}] }>
 */
export function scoreStageARecords(rawCalls, sealedIndex, { studyId = "IS1-STAGE-A", recordedAt } = {}) {
  const scored = [];
  for (const call of rawCalls) {
    const domain = call.domain || "str";
    const sealedTask = sealedIndex.get(call.task_id);
    const checksTotal = sealedTask?.checks?.length ?? 0;
    let code, verified = false, checksPassed = 0, program = null, evalRecord = null, detail = null;

    if (call.finish_code === "TRUNCATED" || call.finish_code === "REFUSED" || call.finish_code === "API_ERROR") {
      code = call.finish_code;
      detail = call.finish_code;
    } else if (call.finish_code !== "NORMAL") {
      code = "MALFORMED_OR_MISSING";
      detail = `UNKNOWN_FINISH_CODE:${String(call.finish_code)}`;
    } else {
      const extracted = extractProgram(call.raw_text || "", domain);
      if (!extracted.program) {
        code = "MALFORMED_OR_MISSING";
        detail = extracted.error;
      } else {
        program = extracted.program;
        const artifact = {
          id: `IS1-ART-${call.family}-${call.arm}-${call.task_id}`,
          study_id: studyId,
          sha256: sha256Text(String(call.raw_text || "")),
          domain,
          source: { task_id: call.task_id },
          producer: { family: call.family, model_id: call.model_id },
          content: { program },
        };
        evalRecord = verifyArtifact(artifact, sealedIndex, { recordedAt: recordedAt || "1970-01-01T00:00:00.000Z" });
        checksPassed = evalRecord.cases.passed;
        verified = evalRecord.status === "passed" && evalRecord.cases.passed === evalRecord.cases.n && evalRecord.cases.n === STAGE_A_RULES.hidden_checks_per_task;
        code = verified ? "SUCCESS" : "WRONG";
        detail = evalRecord.detail;
      }
    }

    const ruledOut = call.arm === "treatment" && sealedTask?.examples
      ? scoreRuledOutItem(call.ruled_out ?? null, sealedTask.examples, domain)
      : null;

    scored.push({
      family: call.family,
      model_id: call.model_id,
      arm: call.arm,
      task_id: call.task_id,
      domain,
      code,
      verified,
      checks_passed: checksPassed,
      checks_total: checksTotal,
      program,
      family_mismatch: Boolean(call.family_mismatch),
      ruled_out: ruledOut,
      evaluation_sha256: evalRecord?.sha256 ?? null,
      detail,
    });
  }

  return {
    schema: STAGE_A_SCORED_SCHEMA,
    study_id: studyId,
    interpreter_sha256: IS1_INTERPRETER_SHA256,
    records: scored,
  };
}

// ── Stage A evaluation against curator inputs (turns scored output into a verdict) ───────────────────
function verifyScoredOutputIntegrity(scoredOutput, curatorInputs, sealedIndex = null) {
  const errors = [];
  if (!scoredOutput || typeof scoredOutput !== "object" || Array.isArray(scoredOutput)) {
    return ["scoredOutput must be an object"];
  }
  if (scoredOutput.schema !== STAGE_A_SCORED_SCHEMA) {
    errors.push(`scoredOutput.schema must be ${STAGE_A_SCORED_SCHEMA}`);
  }
  if (scoredOutput.interpreter_sha256 !== IS1_INTERPRETER_SHA256) {
    errors.push(`interpreter_sha256 mismatch: expected ${IS1_INTERPRETER_SHA256}, got ${scoredOutput.interpreter_sha256}`);
  }
  if (!Array.isArray(scoredOutput.records)) {
    return [...errors, "scoredOutput.records must be an array"];
  }

  const expectedFamilies = new Set(Object.keys(curatorInputs.locked_baselines));
  const seenSlots = new Set();
  const tasksByFamilyArm = new Map();

  for (let i = 0; i < scoredOutput.records.length; i++) {
    const r = scoredOutput.records[i];
    if (!r || typeof r !== "object") { errors.push(`record[${i}] must be an object`); continue; }
    if (!expectedFamilies.has(r.family)) errors.push(`record[${i}]: unexpected family "${r.family}"`);
    if (!STAGE_A_ARMS.includes(r.arm)) errors.push(`record[${i}]: invalid arm "${r.arm}"`);
    if (!isStr(r.task_id, 120)) errors.push(`record[${i}]: missing task_id`);
    if (!CALL_CODES.includes(r.code)) errors.push(`record[${i}]: invalid call code "${r.code}"`);
    if (r.family_mismatch) errors.push(`record[${i}]: provider returned mismatched model family for ${r.family}/${r.task_id}`);

    const slot = `${r.family}|${r.arm}|${r.task_id}`;
    if (seenSlots.has(slot)) errors.push(`duplicate slot ${slot}`);
    seenSlots.add(slot);

    const cellKey = `${r.family}|${r.arm}`;
    if (!tasksByFamilyArm.has(cellKey)) tasksByFamilyArm.set(cellKey, new Set());
    tasksByFamilyArm.get(cellKey).add(r.task_id);

    if (r.checks_total !== STAGE_A_RULES.hidden_checks_per_task) {
      errors.push(`record[${i}]: checks_total must equal ${STAGE_A_RULES.hidden_checks_per_task} (got ${r.checks_total})`);
    }

    // Consistency between verified flag, call code, and hidden checks count.
    if (typeof r.verified !== "boolean") {
      errors.push(`record[${i}]: verified must be boolean`);
    } else if (r.verified) {
      if (r.code !== "SUCCESS") errors.push(`record[${i}]: verified=true requires code="SUCCESS" (got "${r.code}")`);
      if (r.checks_total !== STAGE_A_RULES.hidden_checks_per_task || r.checks_passed !== STAGE_A_RULES.hidden_checks_per_task) {
        errors.push(`record[${i}]: verified=true requires ${STAGE_A_RULES.hidden_checks_per_task}/${STAGE_A_RULES.hidden_checks_per_task} hidden checks (got ${r.checks_passed}/${r.checks_total})`);
      }
      // Optional fail-closed re-execution against sealedIndex (verify.mjs principle: never trust a receipt blindly).
      if (sealedIndex) {
        const task = sealedIndex.get(r.task_id);
        const domain = r.domain || "str";
        if (!task) errors.push(`record[${i}]: task "${r.task_id}" missing from sealedIndex`);
        else if (!Array.isArray(r.program)) errors.push(`record[${i}]: verified=true requires program array for re-verification`);
        else {
          try {
            for (const c of task.checks) {
              const got = formatValue(runProgram(r.program, parseValue(c.input, domain), domain), domain);
              if (got !== c.output) { errors.push(`record[${i}]: re-verification failed on ${r.task_id}`); break; }
            }
          } catch (e) {
            errors.push(`record[${i}]: re-verification threw ${e.code || e.message}`);
          }
        }
      }
    } else if (r.code === "SUCCESS") {
      errors.push(`record[${i}]: code="SUCCESS" cannot have verified=false`);
    }
  }

  // Exact slot & paired-task checks per family.
  for (const fam of expectedFamilies) {
    const ctrl = tasksByFamilyArm.get(`${fam}|control`) || new Set();
    const trt = tasksByFamilyArm.get(`${fam}|treatment`) || new Set();
    if (ctrl.size !== curatorInputs.expected_tasks_per_family) {
      errors.push(`${fam} control cell has ${ctrl.size} tasks, expected ${curatorInputs.expected_tasks_per_family}`);
    }
    if (trt.size !== curatorInputs.expected_tasks_per_family) {
      errors.push(`${fam} treatment cell has ${trt.size} tasks, expected ${curatorInputs.expected_tasks_per_family}`);
    }
    for (const tid of ctrl) if (!trt.has(tid)) errors.push(`${fam}: unpaired task ${tid} (in control, missing in treatment)`);
    for (const tid of trt) if (!ctrl.has(tid)) errors.push(`${fam}: unpaired task ${tid} (in treatment, missing in control)`);
  }

  return errors;
}

/**
 * Evaluate a Stage A scored output under explicit curator inputs.
 * Throws CuratorInputError if curatorInputs are missing or invalid (never uses defaults).
 * Returns a deterministic evaluation object with `result` in ["pass", "fail", "inconclusive", "error"].
 */
export function evaluateStageAPilot(scoredOutput, curatorInputs, { sealedIndex = null } = {}) {
  const inputErrors = validateCuratorInputs(curatorInputs);
  if (inputErrors.length) throw new CuratorInputError(inputErrors);

  const curatorInputsSha256 = sha256Text(canonicalJSON(curatorInputs));
  const integrityErrors = verifyScoredOutputIntegrity(scoredOutput, curatorInputs, sealedIndex);

  if (integrityErrors.length) {
    return {
      verifier_id: IS1_VERIFIER_ID,
      version: IS1_VERIFIER_VERSION,
      rules_sha256: RULES_SHA256,
      interpreter_sha256: IS1_INTERPRETER_SHA256,
      curator_inputs_sha256: curatorInputsSha256,
      result: "error",
      reason_code: "INTEGRITY_OR_SCHEMA_ERROR",
      reasons: integrityErrors,
      instrument_fault: false,
      fault_cells: [],
      spend_gate_passed: false,
      families_beating_baseline: 0,
      families_required_for_m1: curatorInputs.min_families_beating_baseline,
      api_errors_decisive: false,
      per_family: [],
      curator_inputs_used: [],
    };
  }

  const families = Object.keys(curatorInputs.locked_baselines).sort();
  const perFamily = [];
  const faultCells = [];

  for (const fam of families) {
    const baseline = curatorInputs.locked_baselines[fam];
    const ctrlRows = scoredOutput.records.filter((r) => r.family === fam && r.arm === "control");
    const trtRows = scoredOutput.records.filter((r) => r.family === fam && r.arm === "treatment");

    const summarizeCell = (rows) => {
      const counts = Object.fromEntries(CALL_CODES.map((c) => [c, 0]));
      for (const r of rows) counts[r.code]++;
      const verified = rows.filter((r) => r.verified).length;
      const assigned = rows.length;
      return {
        assigned,
        verified,
        verified_share: +(verified / assigned).toFixed(4),
        counts,
        instrument_fault: counts.TRUNCATED >= STAGE_A_RULES.instrument_fault_min_truncated_per_cell,
      };
    };

    const control = summarizeCell(ctrlRows);
    const treatment = summarizeCell(trtRows);
    if (control.instrument_fault) faultCells.push({ family: fam, arm: "control", truncated: control.counts.TRUNCATED });
    if (treatment.instrument_fault) faultCells.push({ family: fam, arm: "treatment", truncated: treatment.counts.TRUNCATED });

    // Exact rational strict comparison: treatment.verified / treatment.assigned > baseline.verified / baseline.assigned.
    const beatsBaseline = treatment.verified * baseline.assigned > baseline.verified * treatment.assigned;
    const beatsControl = treatment.verified > control.verified;

    // Would flipping treatment API_ERRORs to verified let this family beat its locked baseline?
    const maxIfNoApiErrors = treatment.verified + treatment.counts.API_ERROR;
    const apiErrorCouldFlipBaseline = !beatsBaseline && (maxIfNoApiErrors * baseline.assigned > baseline.verified * treatment.assigned);

    // Paired McNemar (sign) test: b = treatment verified & control failed; c = control verified & treatment failed.
    const ctrlByTask = new Map(ctrlRows.map((r) => [r.task_id, r]));
    let b = 0, c = 0;
    for (const tr of trtRows) {
      const cr = ctrlByTask.get(tr.task_id);
      if (tr.verified && !cr.verified) b++;
      else if (!tr.verified && cr.verified) c++;
    }

    // U4 ruled-out transmission reporting (decoupled from M1 result).
    const ruledOutSupported = trtRows.filter((r) => r.ruled_out?.status === "SUPPORTED").length;
    const ruledOutTransmits = ruledOutSupported >= curatorInputs.ruled_out_min_supported;

    perFamily.push({
      family: fam,
      baseline: { ...baseline, verified_share: +(baseline.verified / baseline.assigned).toFixed(4) },
      control,
      treatment,
      beats_baseline: beatsBaseline,
      beats_control: beatsControl,
      api_error_could_flip_baseline: apiErrorCouldFlipBaseline,
      paired: { b, c, diff: +((b - c) / treatment.assigned).toFixed(4), sign_test_p: +exactOneSidedSignP(b, c).toFixed(6) },
      ruled_out: {
        supported: ruledOutSupported,
        assigned: treatment.assigned,
        bar: curatorInputs.ruled_out_min_supported,
        claim_scope: ruledOutTransmits ? "transmits-ruled-out" : "program-only",
      },
    });
  }

  const instrumentFault = faultCells.length > 0;
  const familiesBeatingBaseline = perFamily.filter((f) => f.beats_baseline).length;
  // v3: an INSTRUMENT FAULT stops any later stage from running, so the Spend Gate is closed on fault.
  const spendGatePassed = !instrumentFault && perFamily.every((f) => f.beats_control);
  const potentialFamiliesIfNoApiErrors = perFamily.filter((f) => f.beats_baseline || f.api_error_could_flip_baseline).length;
  const apiErrorsDecisive =
    familiesBeatingBaseline < curatorInputs.min_families_beating_baseline &&
    potentialFamiliesIfNoApiErrors >= curatorInputs.min_families_beating_baseline;

  let result, reasonCode;
  const reasons = [];
  const curatorInputsUsed = ["expected_tasks_per_family", "locked_baselines", "min_families_beating_baseline", "ruled_out_min_supported"];

  if (instrumentFault) {
    result = curatorInputs.outcome_instrument_fault;
    reasonCode = "INSTRUMENT_FAULT";
    curatorInputsUsed.push("outcome_instrument_fault");
    reasons.push(`INSTRUMENT FAULT (>= ${STAGE_A_RULES.instrument_fault_min_truncated_per_cell} TRUNCATED calls in ${faultCells.map((x) => `${x.family}/${x.arm}=${x.truncated}`).join(", ")}); mapped to "${result}" by curator input outcome_instrument_fault`);
  } else if (familiesBeatingBaseline >= curatorInputs.min_families_beating_baseline) {
    if (spendGatePassed) {
      result = "pass";
      reasonCode = "PASS_BASELINE_AND_CONTROL";
      reasons.push(`${familiesBeatingBaseline}/${perFamily.length} families strictly beat locked baselines (needed ${curatorInputs.min_families_beating_baseline}) and every family strictly beat its concurrent control arm`);
    } else {
      result = curatorInputs.outcome_baseline_pass_control_not_beaten;
      reasonCode = "BASELINE_PASSED_CONTROL_NOT_BEATEN";
      curatorInputsUsed.push("outcome_baseline_pass_control_not_beaten");
      const notBeaten = perFamily.filter((f) => !f.beats_control).map((f) => `${f.family} (${f.treatment.verified} vs control ${f.control.verified})`);
      reasons.push(`${familiesBeatingBaseline}/${perFamily.length} families beat locked baselines, but concurrent Spend Gate failed for ${notBeaten.join(", ")}; mapped to "${result}" by curator input outcome_baseline_pass_control_not_beaten`);
    }
  } else if (apiErrorsDecisive) {
    result = curatorInputs.outcome_api_errors_decisive;
    reasonCode = "API_ERRORS_DECISIVE";
    curatorInputsUsed.push("outcome_api_errors_decisive");
    const affected = perFamily.filter((f) => f.api_error_could_flip_baseline).map((f) => `${f.family} (${f.treatment.verified}/${f.treatment.assigned} verified, ${f.treatment.counts.API_ERROR} API_ERROR vs baseline ${f.baseline.verified}/${f.baseline.assigned})`);
    reasons.push(`Only ${familiesBeatingBaseline}/${perFamily.length} families beat locked baselines, and API_ERROR calls could change the outcome for ${affected.join(", ")}; mapped to "${result}" by curator input outcome_api_errors_decisive`);
  } else if (familiesBeatingBaseline >= 1) {
    result = curatorInputs.outcome_partial_family_pass;
    reasonCode = "PARTIAL_FAMILY_PASS";
    curatorInputsUsed.push("outcome_partial_family_pass");
    const passed = perFamily.filter((f) => f.beats_baseline).map((f) => f.family);
    const missed = perFamily.filter((f) => !f.beats_baseline).map((f) => `${f.family} (${f.treatment.verified}/${f.treatment.assigned} vs locked ${f.baseline.verified}/${f.baseline.assigned})`);
    reasons.push(`Partial result: ${passed.join(", ")} beat locked baseline, but ${missed.join(", ")} did not (needed ${curatorInputs.min_families_beating_baseline}); mapped to "${result}" by curator input outcome_partial_family_pass`);
  } else {
    result = "fail";
    reasonCode = "NO_FAMILY_BEAT_BASELINE";
    reasons.push(`0/${perFamily.length} families strictly beat their locked historical baseline (${perFamily.map((f) => `${f.family} ${f.treatment.verified}/${f.treatment.assigned} vs ${f.baseline.verified}/${f.baseline.assigned}`).join("; ")})`);
  }

  return {
    verifier_id: IS1_VERIFIER_ID,
    version: IS1_VERIFIER_VERSION,
    rules_sha256: RULES_SHA256,
    interpreter_sha256: IS1_INTERPRETER_SHA256,
    curator_inputs_sha256: curatorInputsSha256,
    result,
    reason_code: reasonCode,
    reasons,
    instrument_fault: instrumentFault,
    fault_cells: faultCells,
    spend_gate_passed: spendGatePassed,
    families_beating_baseline: familiesBeatingBaseline,
    families_required_for_m1: curatorInputs.min_families_beating_baseline,
    api_errors_decisive: apiErrorsDecisive,
    per_family: perFamily,
    curator_inputs_used: curatorInputsUsed,
  };
}

// ── Build and seal an Open Work verifier-receipt/1.0 from an evaluation ──────────────────────────────
export function buildVerifierReceipt(evaluation, { receiptId, claimEventId, footprintId, contentSha256, executedAt, runId, cost = null }) {
  const famLine = evaluation.per_family.length
    ? evaluation.per_family.map((f) => `${f.family}: trt ${f.treatment.verified}/${f.treatment.assigned} vs ctrl ${f.control.verified}/${f.control.assigned} & locked ${f.baseline.verified}/${f.baseline.assigned} [${f.ruled_out.claim_scope} ${f.ruled_out.supported}/${f.ruled_out.assigned}]`).join("; ")
    : "no valid family summary";

  const scopeNote = `IS1 data-only Stage A (${IS1_VERIFIER_VERSION}, interp ${IS1_INTERPRETER_SHA256.slice(0, 12)}…, rules ${RULES_SHA256.slice(0, 12)}…, inputs ${evaluation.curator_inputs_sha256.slice(0, 12)}…), run ${runId}: ${evaluation.reason_code}. ${famLine}. Spend gate: ${evaluation.spend_gate_passed ? "OPEN" : "CLOSED"}. ${evaluation.reasons.join("; ")}`.slice(0, RECEIPT_LIMITS.item);

  const limitations = [
    "Stage A pilot scores producer checkability on public calibration tasks only; it does not test consumer utility or Milestone 2.",
    "The data-only interpreter verifies execution of the first ```program block on 8 hidden checks; it does not verify prose explanations.",
    "Historical baselines are curator-locked inputs and inherit any provenance caveats recorded in their audit sheet (e.g., private per-call probe logs).",
    "Ruled-out transmission (U1–U4) is reported beside verified counts and never alters the Milestone 1 receipt verdict.",
  ];

  const body = {
    schema: VERIFIER_RECEIPT_SCHEMA,
    id: receiptId,
    verifier_id: IS1_DATA_ONLY_VERIFIER.id,
    subject: {
      claim_event_id: claimEventId,
      footprint_id: footprintId,
      content_sha256: contentSha256,
    },
    result: evaluation.result,
    method: { ...IS1_DATA_ONLY_VERIFIER.method },
    scope_note: scopeNote,
    limitations,
    executed_at: executedAt,
    ...(cost != null ? { cost } : {}),
  };

  const sealed = sealOpenWorkRecord(body);
  const errors = validateReceiptCompat(sealed);
  if (errors.length) {
    throw new Error(`INVALID_RECEIPT: ${errors.join("; ")}`);
  }
  return sealed;
}

/**
 * Build verifier-results/1.0 input fields (modelled on resultsSummaryInput in scripts/lib/crux-core.mjs).
 */
export function resultsSummaryInput(evaluation, { formatName, runId }) {
  const famShort = evaluation.per_family.map((f) => `${f.family} ${f.treatment.verified}/${f.treatment.assigned} (ctrl ${f.control.verified}, base ${f.baseline.verified})`).join("; ");
  const roLine = evaluation.per_family.length
    ? `Ruled-out (U4, never alters M1): ${evaluation.per_family.map((f) => `${f.family} ${f.ruled_out.supported}/${f.ruled_out.assigned} (${f.ruled_out.claim_scope})`).join("; ")}.`
    : "No per-family ruled-out counts (integrity error).";
  const findings = [
    `Outcome: ${evaluation.result} (${evaluation.reason_code}); Spend Gate: ${evaluation.spend_gate_passed ? "OPEN" : "CLOSED"}.`,
    ...(famShort ? [`Per-family verified: ${famShort}.`] : []),
    roLine,
    `Details: ${evaluation.reasons.join("; ")}`.slice(0, 300),
    `Hashes: interp ${IS1_INTERPRETER_SHA256.slice(0, 16)}…, rules ${RULES_SHA256.slice(0, 16)}…, inputs ${evaluation.curator_inputs_sha256.slice(0, 16)}….`,
  ].slice(0, 5).map((s) => s.slice(0, 300));

  return {
    verifier_id: IS1_DATA_ONLY_VERIFIER.id,
    statement: `Stage A producer checkability for ${formatName} (run ${runId})`.slice(0, 400),
    headline: `${evaluation.result.toUpperCase()} (${evaluation.reason_code}): ${evaluation.families_beating_baseline}/${evaluation.per_family.length} families beat locked baselines; spend gate ${evaluation.spend_gate_passed ? "OPEN" : "CLOSED"}`.slice(0, 200),
    findings,
  };
}
