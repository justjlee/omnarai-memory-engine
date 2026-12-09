// Open Work verifier definition and Stage A pilot receipt builder for the Inheritance Study 001
// data-only interpreter ("is1-data-only").
//
// PURE (besides reading this module's own UTF-8 bytes for IS1_VERIFIER_SELF_SHA256 and
// IS1_INNER_VERIFIER.code_sha256 from ./verify.mjs): no network, no clock, no randomness, no model calls.
// Modelled on CRUX_VERIFIER and receiptBody in scripts/lib/crux-core.mjs, and compatible with
// validateVerifier / validateReceipt / seal / isIntact in api/_work.js (on main).
//
// Epistemic scope & Verifier Contract V1–V8:
//   • V1: Binds inputs & outputs to the registered run via required run_pin (expected_interpreter_sha256,
//         expected_verifier_sha256, harness_commit, run_id).
//   • V2: Never trusts supplied flags, counters, or programs: evaluateStageAPilot requires sealedIndex and
//         recomputes every positive and negative call from raw_text / finish_code / ruled_out_input.
//         verifyStageARun scores and evaluates directly from raw provider records.
//   • V3: Binds a frozen task_manifest (plan_sha256, domain, checks_sha256, examples_sha256,
//         sealed_commitment_sha256, manifest_sha256) and binds every locked_baseline to that exact manifest.
//   • V4: Refuses TEST-ONLY / fixture / synthetic / dry-run inputs on the real path (dryRun=false).
//   • V5: Checks strict UTC calendar round-trips and time order:
//         policy_decided_at < run_started_at <= run_completed_at <= executedAt.
//   • V6: Displays every family's control/treatment cell status, baseline verdict, control gate verdict,
//         U4 ruled-out scope, and overall outcome mapping inside receipt.scope_note without silent truncation.
//   • V7: Requires all 11 named curator inputs with zero defaults.
//   • V8: Provides strict RFC 8259 JSON parsing rejecting duplicate keys, invalid UTF-8, and prototype keys,
//         and enforces strict field allowlists everywhere.
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { canonicalJSON, sha256 as sha256Text, CANONICALIZATION, FP_ID_RE } from "../../../api/_footprints.js";
import { runProgram, formatValue, parseValue, extractProgram, ProgramError } from "./dsl.mjs";
import { VERIFIER as IS1_INNER_VERIFIER, verifyArtifact } from "./verify.mjs";

export const IS1_VERIFIER_ID = "is1-data-only";
export const IS1_VERIFIER_VERSION = "is1-data-only/2.0";
export const IS1_INTERPRETER_SHA256 = IS1_INNER_VERIFIER.code_sha256;
export const IS1_HISTORICAL_INTERPRETER_SHA256 = "245e4132b2dbee461883b6b36521cc38c00f3f9e7476b25cab5640b4b9f05ff1";
export const IS1_VERIFIER_SELF_SHA256 = sha256Text(readFileSync(fileURLToPath(import.meta.url), "utf8"));
export const STAGE_A_RAW_SCHEMA = "is1-stage-a-raw/1.0";
export const STAGE_A_SCORED_SCHEMA = "is1-stage-a-scored/2.0";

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
const HEX40 = /^[0-9a-f]{40}$/;
const RECEIPT_LIMITS = Object.freeze({ item: 1000, limitations: 12 });
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const FIXTURE_MARKER_RE = /(?:^|[^a-z0-9])(?:test[-_ ]?only|fixture|synthetic|dry[-_ ]?run|mock|fake|rehearsal|example[-_ ]?only)(?:$|[^a-z0-9])/i;

// Hand-over v3 Stage A constants (settled by v3; not curator choices).
export const CALL_CODES = Object.freeze([
  "SUCCESS",
  "WRONG",
  "REFUSED",
  "TRUNCATED",
  "MALFORMED_OR_MISSING",
  "API_ERROR",
]);
export const RAW_FINISH_CODES = Object.freeze(["NORMAL", "REFUSED", "TRUNCATED", "API_ERROR"]);
export const TASK_DOMAINS = Object.freeze(["str", "num"]);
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
  verifier_sha256: IS1_VERIFIER_SELF_SHA256,
  rules: STAGE_A_RULES,
  call_codes: CALL_CODES,
  raw_finish_codes: RAW_FINISH_CODES,
  arms: STAGE_A_ARMS,
}));

// The registered Open Work verifier definition (work-verifier/1.0 fields; curator tool seals and admits it).
export const IS1_DATA_ONLY_VERIFIER = Object.freeze({
  id: IS1_VERIFIER_ID,
  kind: "deterministic-test",
  description: `Scores Inheritance Study 001 Stage A hand-over records (${IS1_VERIFIER_VERSION}; interp ${IS1_INTERPRETER_SHA256.slice(0, 16)}…, verifier ${IS1_VERIFIER_SELF_SHA256.slice(0, 16)}…) by re-running each record's first program block in dsl.mjs + verify.mjs on 8 hidden checks, bound to a frozen task manifest, run pin, and required curator inputs. Producer models are measured, not asked to judge.`,
  method: Object.freeze({ name: "is1-data-only-stage-a", version: IS1_VERIFIER_VERSION }),
  lineage_id: null,
});

// Named curator inputs with NO defaults. Every field is required when evaluating a Stage A pilot.
export const CURATOR_INPUT_KEYS = Object.freeze([
  "policy_decided_at",
  "run_pin",
  "task_manifest",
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

export class StrictJsonError extends Error {
  constructor(message) {
    super(`MALFORMED_OR_DUPLICATE_KEY_JSON: ${message}`);
    this.code = "MALFORMED_OR_DUPLICATE_KEY_JSON";
  }
}

export class FixtureRefusedError extends Error {
  constructor(message) {
    super(`FIXTURE_OR_TEST_ONLY_REFUSED: ${message}`);
    this.code = "FIXTURE_OR_TEST_ONLY_REFUSED";
  }
}

const VERIFIED_EVALUATIONS = new WeakMap();
const brandEvaluation = (ev) => {
  VERIFIED_EVALUATIONS.set(ev, sha256Text(canonicalJSON(ev)));
  return ev;
};

const isPlainObj = (v) => Boolean(v && typeof v === "object" && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null));
const isStr = (s, max, min = 1) => typeof s === "string" && s.trim().length >= min && s.length <= max;
const hasFixtureMarker = (s) => typeof s === "string" && FIXTURE_MARKER_RE.test(s);

function checkAllowedKeys(obj, allowed, where, errors) {
  for (const k of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(k) || !allowed.includes(k)) {
      errors.push(`${where}: unknown or forbidden field "${k}"`);
    }
  }
}

// ── Strict JSON parser (V8: duplicate keys, invalid UTF-8, prototype keys, non-finite numbers refused) ──
const JSON_STR_RE = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
const JSON_LIT_RE = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null/y;

export function parseStrictJson(input, label = "json") {
  let text;
  if (typeof input === "string") {
    text = input;
  } else if (Buffer.isBuffer(input)) {
    text = input.toString("utf8");
    if (!Buffer.from(text, "utf8").equals(input)) {
      throw new StrictJsonError(`${label}: input buffer is not valid UTF-8`);
    }
  } else {
    throw new StrictJsonError(`${label}: expected UTF-8 string or Buffer`);
  }

  let i = 0;
  const n = text.length;
  const ws = () => {
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) i++;
      else break;
    }
  };
  const failAt = (msg) => {
    throw new StrictJsonError(`${label}: ${msg} at char ${i}`);
  };
  const readString = () => {
    JSON_STR_RE.lastIndex = i;
    const m = JSON_STR_RE.exec(text);
    if (!m) failAt("invalid JSON string");
    i = JSON_STR_RE.lastIndex;
    return JSON.parse(m[0]);
  };
  const readValue = (depth) => {
    if (depth > 256) failAt("maximum JSON nesting depth exceeded");
    ws();
    if (i >= n) failAt("unexpected end of JSON");
    const ch = text[i];
    if (ch === "{") {
      i++;
      const obj = {};
      const seen = new Set();
      ws();
      if (text[i] === "}") { i++; return obj; }
      for (;;) {
        ws();
        if (text[i] !== "\"") failAt("expected object key string");
        const k = readString();
        if (FORBIDDEN_KEYS.has(k)) failAt(`forbidden key ${JSON.stringify(k)}`);
        if (seen.has(k)) failAt(`duplicate key ${JSON.stringify(k)}`);
        seen.add(k);
        ws();
        if (text[i] !== ":") failAt("expected ':'");
        i++;
        const v = readValue(depth + 1);
        Object.defineProperty(obj, k, { value: v, enumerable: true, writable: true, configurable: true });
        ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "}") { i++; return obj; }
        failAt("expected ',' or '}'");
      }
    }
    if (ch === "[") {
      i++;
      const arr = [];
      ws();
      if (text[i] === "]") { i++; return arr; }
      for (;;) {
        arr.push(readValue(depth + 1));
        ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "]") { i++; return arr; }
        failAt("expected ',' or ']'");
      }
    }
    if (ch === "\"") return readString();
    JSON_LIT_RE.lastIndex = i;
    const m = JSON_LIT_RE.exec(text);
    if (!m) failAt("invalid JSON token");
    i = JSON_LIT_RE.lastIndex;
    const parsed = JSON.parse(m[0]);
    if (typeof parsed === "number" && !Number.isFinite(parsed)) {
      failAt("non-finite JSON number");
    }
    return parsed;
  };

  const out = readValue(0);
  ws();
  if (i !== n) failAt("trailing content after JSON");
  return out;
}

// ── Strict UTC timestamp validation (V5) ──────────────────────────────────────────────────────────────
export function parseStrictUtcMs(value, label = "timestamp") {
  if (typeof value !== "string" || !ISO_RE.test(value)) {
    throw new Error(`INVALID_UTC_TIMESTAMP: ${label} must be ISO-8601 UTC (YYYY-MM-DDTHH:MM:SS[.sss]Z)`);
  }
  const ms = Date.parse(value);
  const [whole, frac = ""] = value.slice(0, -1).split(".");
  const normalized = `${whole}.${frac.padEnd(3, "0")}Z`;
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== normalized) {
    throw new Error(`INVALID_UTC_TIMESTAMP: ${label} (${JSON.stringify(value)}) is not a valid UTC calendar date`);
  }
  return ms;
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

// ── Frozen task manifest commitments (C2 / V3) ───────────────────────────────────────────────────────
export function computeSealedTaskCommitment(sealedTask) {
  if (!isPlainObj(sealedTask)) throw new Error("sealedTask must be a plain object");
  return sha256Text(canonicalJSON({
    program: sealedTask.program,
    expected: sealedTask.expected,
    checks: sealedTask.checks,
    canary: sealedTask.canary,
    salt: sealedTask.salt,
  }));
}

export function computeTaskManifestSha256({ manifest_id, plan_sha256, tasks }) {
  return sha256Text(canonicalJSON({ manifest_id, plan_sha256, tasks }));
}

/**
 * Pure helper (never used as a default) to construct a frozen task_manifest and sealedIndex
 * from { plan, tasks } returned by buildProbe({ probe: PROBE_3 }) or any compatible generator.
 */
export function buildTaskManifestFromPlan(plan, tasks) {
  if (!isPlainObj(plan) || !isStr(plan.study_id, 120) || !HEX64.test(plan.plan_sha256 || "")) {
    throw new Error("buildTaskManifestFromPlan: plan must have study_id and plan_sha256");
  }
  if (!Array.isArray(tasks) || tasks.length === 0) {
    throw new Error("buildTaskManifestFromPlan: tasks must be a non-empty array");
  }
  const sealedIndex = new Map();
  const manifestTasks = [];
  for (const t of tasks) {
    const pub = t?.public;
    const sealed = t?.sealed;
    if (!pub || !sealed || !isStr(pub.id, 120) || !TASK_DOMAINS.includes(pub.domain)) {
      throw new Error("buildTaskManifestFromPlan: malformed task entry");
    }
    const commitment = computeSealedTaskCommitment(sealed);
    if (commitment !== pub.sealed_commitment_sha256) {
      throw new Error(`buildTaskManifestFromPlan: sealed commitment mismatch for ${pub.id}`);
    }
    manifestTasks.push({
      task_id: pub.id,
      domain: pub.domain,
      checks_sha256: sha256Text(canonicalJSON(sealed.checks)),
      examples_sha256: sha256Text(canonicalJSON(pub.prompt.examples)),
      sealed_commitment_sha256: pub.sealed_commitment_sha256,
    });
    sealedIndex.set(pub.id, {
      id: pub.id,
      task_id: pub.id,
      domain: pub.domain,
      examples: pub.prompt.examples,
      checks: sealed.checks,
      program: sealed.program,
      expected: sealed.expected,
      canary: sealed.canary,
      salt: sealed.salt,
    });
  }
  const manifest = {
    manifest_id: plan.study_id,
    plan_sha256: plan.plan_sha256,
    tasks: manifestTasks,
    manifest_sha256: computeTaskManifestSha256({
      manifest_id: plan.study_id,
      plan_sha256: plan.plan_sha256,
      tasks: manifestTasks,
    }),
  };
  return { manifest, sealedIndex };
}

// ── Curator input validation (fail closed, zero defaults, V1/V3/V4/V5/V7/V8) ─────────────────────────
const RUN_PIN_KEYS = ["run_id", "expected_interpreter_sha256", "expected_verifier_sha256", "harness_commit"];
const TASK_MANIFEST_KEYS = ["manifest_id", "plan_sha256", "tasks", "manifest_sha256"];
const MANIFEST_TASK_KEYS = ["task_id", "domain", "checks_sha256", "examples_sha256", "sealed_commitment_sha256"];
const BASELINE_KEYS = ["verified", "assigned", "source", "task_manifest_sha256"];

export function validateCuratorInputs(inputs, { dryRun = false } = {}) {
  const e = [];
  if (!isPlainObj(inputs)) return ["curatorInputs must be a plain object"];
  checkAllowedKeys(inputs, CURATOR_INPUT_KEYS, "curatorInputs", e);
  for (const k of CURATOR_INPUT_KEYS) {
    if (!Object.hasOwn(inputs, k) || inputs[k] === undefined || inputs[k] === null) {
      e.push(`missing required curator input "${k}" (no default)`);
    }
  }

  // V5: policy_decided_at
  if (inputs.policy_decided_at != null) {
    try {
      parseStrictUtcMs(inputs.policy_decided_at, "policy_decided_at");
    } catch (err) {
      e.push(err.message);
    }
  }

  // V1: run_pin
  const rp = inputs.run_pin;
  if (rp != null) {
    if (!isPlainObj(rp)) {
      e.push("run_pin must be an object");
    } else {
      checkAllowedKeys(rp, RUN_PIN_KEYS, "run_pin", e);
      for (const rk of RUN_PIN_KEYS) {
        if (!Object.hasOwn(rp, rk) || rp[rk] === undefined || rp[rk] === null) {
          e.push(`missing required curator input "run_pin.${rk}" (no default)`);
        }
      }
      if (rp.run_id != null && (!isStr(rp.run_id, 120) || /[\r\n]/.test(rp.run_id))) {
        e.push("run_pin.run_id must be a single-line non-empty string (<=120 chars)");
      }
      if (rp.expected_interpreter_sha256 != null && !HEX64.test(String(rp.expected_interpreter_sha256))) {
        e.push("run_pin.expected_interpreter_sha256 must be a 64-hex sha256");
      }
      if (rp.expected_verifier_sha256 != null && !HEX64.test(String(rp.expected_verifier_sha256))) {
        e.push("run_pin.expected_verifier_sha256 must be a 64-hex sha256");
      }
      if (rp.harness_commit != null && !HEX40.test(String(rp.harness_commit))) {
        e.push("run_pin.harness_commit must be a 40-hex lowercase git commit sha");
      }
      if (!dryRun && hasFixtureMarker(rp.run_id)) {
        e.push(`FIXTURE_OR_TEST_ONLY_REFUSED: run_pin.run_id "${rp.run_id}" carries a TEST-ONLY/fixture marker`);
      }
    }
  }

  // V3 / C2: task_manifest
  const tm = inputs.task_manifest;
  let manifestShaOk = null;
  let manifestTaskCount = null;
  if (tm != null) {
    if (!isPlainObj(tm)) {
      e.push("task_manifest must be an object");
    } else {
      checkAllowedKeys(tm, TASK_MANIFEST_KEYS, "task_manifest", e);
      for (const mk of TASK_MANIFEST_KEYS) {
        if (!Object.hasOwn(tm, mk) || tm[mk] === undefined || tm[mk] === null) {
          e.push(`missing required curator input "task_manifest.${mk}" (no default)`);
        }
      }
      if (tm.manifest_id != null && (!isStr(tm.manifest_id, 120) || /[\r\n]/.test(tm.manifest_id))) {
        e.push("task_manifest.manifest_id must be a single-line non-empty string (<=120 chars)");
      }
      if (!dryRun && hasFixtureMarker(tm.manifest_id)) {
        e.push(`FIXTURE_OR_TEST_ONLY_REFUSED: task_manifest.manifest_id "${tm.manifest_id}" carries a TEST-ONLY/fixture marker`);
      }
      if (tm.plan_sha256 != null && !HEX64.test(String(tm.plan_sha256))) {
        e.push("task_manifest.plan_sha256 must be a 64-hex sha256");
      }
      if (tm.manifest_sha256 != null && !HEX64.test(String(tm.manifest_sha256))) {
        e.push("task_manifest.manifest_sha256 must be a 64-hex sha256");
      }
      if (tm.tasks != null) {
        if (!Array.isArray(tm.tasks) || tm.tasks.length === 0) {
          e.push("task_manifest.tasks must be a non-empty array");
        } else {
          manifestTaskCount = tm.tasks.length;
          const seenTaskIds = new Set();
          let allTasksWellFormed = true;
          for (let i = 0; i < tm.tasks.length; i++) {
            const mt = tm.tasks[i];
            if (!isPlainObj(mt)) {
              e.push(`task_manifest.tasks[${i}] must be a plain object`);
              allTasksWellFormed = false;
              continue;
            }
            checkAllowedKeys(mt, MANIFEST_TASK_KEYS, `task_manifest.tasks[${i}]`, e);
            for (const tk of MANIFEST_TASK_KEYS) {
              if (!Object.hasOwn(mt, tk) || mt[tk] === undefined || mt[tk] === null) {
                e.push(`missing required curator input "task_manifest.tasks[${i}].${tk}" (no default)`);
                allTasksWellFormed = false;
              }
            }
            if (!isStr(mt.task_id, 120)) {
              e.push(`task_manifest.tasks[${i}].task_id must be a non-empty string`);
              allTasksWellFormed = false;
            } else {
              if (seenTaskIds.has(mt.task_id)) {
                e.push(`task_manifest.tasks[${i}]: duplicate task_id "${mt.task_id}"`);
                allTasksWellFormed = false;
              }
              seenTaskIds.add(mt.task_id);
              if (!dryRun && hasFixtureMarker(mt.task_id)) {
                e.push(`FIXTURE_OR_TEST_ONLY_REFUSED: task_manifest task_id "${mt.task_id}" carries a TEST-ONLY/fixture marker`);
              }
            }
            if (!TASK_DOMAINS.includes(mt.domain)) {
              e.push(`task_manifest.tasks[${i}].domain must be one of ${TASK_DOMAINS.join(", ")}`);
              allTasksWellFormed = false;
            }
            for (const hk of ["checks_sha256", "examples_sha256", "sealed_commitment_sha256"]) {
              if (mt[hk] != null && !HEX64.test(String(mt[hk]))) {
                e.push(`task_manifest.tasks[${i}].${hk} must be a 64-hex sha256`);
                allTasksWellFormed = false;
              }
            }
          }
          if (allTasksWellFormed && isStr(tm.manifest_id, 120) && HEX64.test(String(tm.plan_sha256)) && HEX64.test(String(tm.manifest_sha256))) {
            const expectedManifestSha = computeTaskManifestSha256({
              manifest_id: tm.manifest_id,
              plan_sha256: tm.plan_sha256,
              tasks: tm.tasks,
            });
            if (expectedManifestSha !== tm.manifest_sha256) {
              e.push(`task_manifest.manifest_sha256 mismatch (expected ${expectedManifestSha}, got ${tm.manifest_sha256})`);
            } else {
              manifestShaOk = tm.manifest_sha256;
            }
          }
        }
      }
    }
  }

  const nTasks = inputs.expected_tasks_per_family;
  if (nTasks != null) {
    if (!Number.isInteger(nTasks) || nTasks < 1) {
      e.push("expected_tasks_per_family must be an integer >= 1");
    } else if (manifestTaskCount !== null && nTasks !== manifestTaskCount) {
      e.push(`expected_tasks_per_family (${nTasks}) must equal task_manifest.tasks.length (${manifestTaskCount})`);
    }
  }

  // C2 / V3: locked_baselines bound to task_manifest
  const lb = inputs.locked_baselines;
  let families = [];
  if (lb != null) {
    if (!isPlainObj(lb)) {
      e.push("locked_baselines must be an object keyed by model family id");
    } else {
      families = Object.keys(lb);
      if (families.length < STAGE_A_RULES.min_producer_families_for_m1) {
        e.push(`locked_baselines must name at least ${STAGE_A_RULES.min_producer_families_for_m1} producer model families`);
      }
      for (const fam of families) {
        if (FORBIDDEN_KEYS.has(fam) || !isStr(fam, 64)) {
          e.push(`locked_baselines family key "${fam}" must be a safe non-empty string`);
        }
        if (!dryRun && hasFixtureMarker(fam)) {
          e.push(`FIXTURE_OR_TEST_ONLY_REFUSED: locked_baselines family "${fam}" carries a TEST-ONLY/fixture marker`);
        }
        const b = lb[fam];
        if (!isPlainObj(b)) {
          e.push(`locked_baselines.${fam} must be {verified, assigned, source, task_manifest_sha256}`);
          continue;
        }
        checkAllowedKeys(b, BASELINE_KEYS, `locked_baselines.${fam}`, e);
        for (const bk of BASELINE_KEYS) {
          if (!Object.hasOwn(b, bk) || b[bk] === undefined || b[bk] === null) {
            e.push(`missing required curator input "locked_baselines.${fam}.${bk}" (no default)`);
          }
        }
        if (!Number.isInteger(b.assigned) || b.assigned < 1) {
          e.push(`locked_baselines.${fam}.assigned must be an integer >= 1`);
        } else if (manifestTaskCount !== null && b.assigned !== manifestTaskCount) {
          e.push(`locked_baselines.${fam}.assigned (${b.assigned}) must equal task_manifest.tasks.length (${manifestTaskCount})`);
        }
        if (!Number.isInteger(b.verified) || b.verified < 0 || (Number.isInteger(b.assigned) && b.verified > b.assigned)) {
          e.push(`locked_baselines.${fam}.verified must be an integer in [0, assigned]`);
        }
        if (!isStr(b.source, 300)) {
          e.push(`locked_baselines.${fam}.source must be a non-empty provenance string`);
        } else if (!dryRun && hasFixtureMarker(b.source)) {
          e.push(`FIXTURE_OR_TEST_ONLY_REFUSED: locked_baselines.${fam}.source carries a TEST-ONLY/fixture marker`);
        }
        if (b.task_manifest_sha256 != null) {
          if (!HEX64.test(String(b.task_manifest_sha256))) {
            e.push(`locked_baselines.${fam}.task_manifest_sha256 must be a 64-hex sha256`);
          } else if (tm?.manifest_sha256 && b.task_manifest_sha256 !== tm.manifest_sha256) {
            e.push(`locked_baselines.${fam}.task_manifest_sha256 (${b.task_manifest_sha256}) does not match task_manifest.manifest_sha256 (${tm.manifest_sha256})`);
          }
        }
      }
    }
  }

  // Silence unused-var note on manifestShaOk while keeping check explicit above
  void manifestShaOk;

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

export function parseCuratorInputsJson(bytes, { dryRun = false } = {}) {
  const inputs = parseStrictJson(bytes, "curatorInputs");
  const errors = validateCuratorInputs(inputs, { dryRun });
  if (errors.length) throw new CuratorInputError(errors);
  return inputs;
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
  if (!isPlainObj(item)) {
    return { status: "UNSUPPORTED", example_index: null, output: null, reason: "MISSING_ITEM" };
  }
  for (const k of Object.keys(item)) {
    if (k !== "program" && k !== "example_index") {
      return { status: "UNSUPPORTED", example_index: null, output: null, reason: "INVALID_RULED_OUT_SHAPE" };
    }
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
    if (!(e instanceof ProgramError)) throw e;
    return { status: "UNSUPPORTED", example_index: idx, output: null, reason: e.code || "INTERPRETER_ERROR" };
  }
}

const RAW_RUN_KEYS = ["schema", "study_id", "run_id", "harness_commit", "task_manifest_sha256", "run_started_at", "run_completed_at", "records"];
const RAW_CALL_KEYS = ["family", "model_id", "arm", "task_id", "domain", "finish_code", "raw_text", "raw_text_sha256", "ruled_out", "family_mismatch"];

function hasValidSealedChecks(sealedTask) {
  return Boolean(
    sealedTask &&
    Array.isArray(sealedTask.checks) &&
    sealedTask.checks.length === STAGE_A_RULES.hidden_checks_per_task &&
    sealedTask.checks.every((c) => isPlainObj(c) && typeof c.input === "string" && typeof c.output === "string")
  );
}

function scoreSingleCall(call, sealedIndex, { studyId, recordedAt }) {
  const sealedTask = sealedIndex.get(call.task_id);
  const domain = call.domain || sealedTask?.domain || "str";
  if (!TASK_DOMAINS.includes(domain)) {
    throw new Error(`INVALID_DOMAIN: ${call.task_id} has unknown domain ${JSON.stringify(domain)}`);
  }
  const checksValid = hasValidSealedChecks(sealedTask);
  const checksTotal = Array.isArray(sealedTask?.checks) ? sealedTask.checks.length : 0;
  const rawText = typeof call.raw_text === "string" ? call.raw_text : null;
  const rawTextSha = rawText !== null ? sha256Text(rawText) : null;
  let code, verified = false, checksPassed = 0, program = null, evalRecord = null, detail = null;

  if (call.finish_code === "TRUNCATED" || call.finish_code === "REFUSED" || call.finish_code === "API_ERROR") {
    code = call.finish_code;
    detail = call.finish_code;
  } else if (call.finish_code === "NORMAL") {
    if (rawText === null) {
      throw new Error(`NORMAL_CALL_MISSING_RAW_TEXT: ${call.family}/${call.arm}/${call.task_id}`);
    }
    const extracted = extractProgram(rawText, domain);
    if (!extracted.program) {
      code = "MALFORMED_OR_MISSING";
      detail = extracted.error;
    } else if (!checksValid) {
      program = extracted.program;
      code = "WRONG";
      detail = sealedTask ? `INVALID_SEALED_CHECKS_COUNT:${checksTotal}` : "SOURCE_TASK_NOT_IN_SEALED_INDEX";
    } else if (sealedTask.domain && sealedTask.domain !== domain) {
      program = extracted.program;
      code = "WRONG";
      detail = `DOMAIN_MISMATCH:${domain}!=${sealedTask.domain}`;
    } else {
      program = extracted.program;
      const artifact = {
        id: `IS1-ART-${call.family}-${call.arm}-${call.task_id}`,
        study_id: studyId,
        sha256: rawTextSha,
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
  } else {
    throw new Error(`UNKNOWN_FINISH_CODE: ${String(call.finish_code)} (refused)`);
  }

  const ruledOutInput = call.arm === "treatment" ? (call.ruled_out ?? null) : null;
  const ruledOut = call.arm === "treatment" && Array.isArray(sealedTask?.examples)
    ? scoreRuledOutItem(ruledOutInput, sealedTask.examples, domain)
    : null;

  return {
    family: call.family,
    model_id: call.model_id,
    arm: call.arm,
    task_id: call.task_id,
    domain,
    finish_code: call.finish_code,
    raw_text: rawText,
    raw_text_sha256: rawTextSha,
    ruled_out_input: ruledOutInput,
    code,
    verified,
    checks_passed: checksPassed,
    checks_total: checksTotal,
    program,
    family_mismatch: Boolean(call.family_mismatch),
    ruled_out: ruledOut,
    evaluation_sha256: evalRecord?.sha256 ?? null,
    detail,
  };
}

/**
 * Score raw Stage A producer calls with the real data-only interpreter (dsl.mjs + verify.mjs).
 * rawInput: rawRun bundle ({ schema: "is1-stage-a-raw/1.0", study_id, run_id, harness_commit, task_manifest_sha256, run_started_at, run_completed_at, records })
 *           OR bare array of raw calls (with run metadata in options).
 * sealedIndex: required Map<task_id, { domain, checks: [{input, output}], examples: [{input, output}] }>
 */
export function scoreStageARecords(rawInput, sealedIndex, options = {}) {
  if (!(sealedIndex instanceof Map)) {
    throw new Error("SEALED_INDEX_REQUIRED: scoreStageARecords requires a sealedIndex Map");
  }
  const opts = options || {};
  let rawCalls;
  let studyId = opts.studyId ?? "IS1-STAGE-A";
  let runId = opts.runId ?? null;
  let harnessCommit = opts.harnessCommit ?? null;
  let taskManifestSha256 = opts.taskManifestSha256 ?? null;
  let runStartedAt = opts.runStartedAt ?? null;
  let runCompletedAt = opts.runCompletedAt ?? null;
  const recordedAt = opts.recordedAt;

  if (Array.isArray(rawInput)) {
    rawCalls = rawInput;
  } else {
    if (!isPlainObj(rawInput)) throw new Error("RAW_RUN_INVALID: rawRun must be an object or array");
    const err = [];
    checkAllowedKeys(rawInput, RAW_RUN_KEYS, "rawRun", err);
    if (err.length) throw new Error(`RAW_RUN_INVALID: ${err.join("; ")}`);
    if (rawInput.schema !== STAGE_A_RAW_SCHEMA) throw new Error(`RAW_RUN_INVALID: schema must be ${STAGE_A_RAW_SCHEMA}`);
    if (!Array.isArray(rawInput.records)) throw new Error("RAW_RUN_INVALID: records must be an array");
    rawCalls = rawInput.records;
    studyId = rawInput.study_id;
    runId = rawInput.run_id;
    harnessCommit = rawInput.harness_commit;
    taskManifestSha256 = rawInput.task_manifest_sha256;
    runStartedAt = rawInput.run_started_at;
    runCompletedAt = rawInput.run_completed_at;
  }

  const scored = [];
  for (let i = 0; i < rawCalls.length; i++) {
    const call = rawCalls[i];
    if (!isPlainObj(call)) throw new Error(`RAW_CALL_INVALID: record[${i}] must be a plain object`);
    const callErrs = [];
    checkAllowedKeys(call, RAW_CALL_KEYS, `rawCall[${i}]`, callErrs);
    if (callErrs.length) throw new Error(`RAW_CALL_INVALID: ${callErrs.join("; ")}`);
    if (!RAW_FINISH_CODES.includes(call.finish_code)) {
      throw new Error(`UNKNOWN_FINISH_CODE: record[${i}] has finish_code ${JSON.stringify(call.finish_code)}`);
    }
    if (call.finish_code === "NORMAL") {
      if (typeof call.raw_text !== "string") {
        throw new Error(`RAW_CALL_INVALID: record[${i}] NORMAL call requires string raw_text`);
      }
      if (call.raw_text_sha256 != null && call.raw_text_sha256 !== sha256Text(call.raw_text)) {
        throw new Error(`RAW_TEXT_SHA256_MISMATCH: record[${i}]`);
      }
    } else if (call.raw_text != null) {
      if (typeof call.raw_text !== "string") {
        throw new Error(`RAW_CALL_INVALID: record[${i}].raw_text must be string or null`);
      }
      if (call.raw_text_sha256 != null && call.raw_text_sha256 !== sha256Text(call.raw_text)) {
        throw new Error(`RAW_TEXT_SHA256_MISMATCH: record[${i}]`);
      }
    } else if (call.raw_text_sha256 != null) {
      throw new Error(`RAW_CALL_INVALID: record[${i}] has raw_text_sha256 without raw_text`);
    }
    scored.push(scoreSingleCall(call, sealedIndex, { studyId, recordedAt }));
  }

  return {
    schema: STAGE_A_SCORED_SCHEMA,
    study_id: studyId,
    run_id: runId,
    harness_commit: harnessCommit,
    task_manifest_sha256: taskManifestSha256,
    run_started_at: runStartedAt,
    run_completed_at: runCompletedAt,
    interpreter_sha256: IS1_INTERPRETER_SHA256,
    verifier_sha256: IS1_VERIFIER_SELF_SHA256,
    records: scored,
  };
}

// ── Stage A evaluation against curator inputs (fail-closed, full recomputation) ──────────────────────
const SCORED_OUTPUT_KEYS = [
  "schema",
  "study_id",
  "run_id",
  "harness_commit",
  "task_manifest_sha256",
  "run_started_at",
  "run_completed_at",
  "interpreter_sha256",
  "verifier_sha256",
  "records",
];
const SCORED_RECORD_KEYS = [
  "family",
  "model_id",
  "arm",
  "task_id",
  "domain",
  "finish_code",
  "raw_text",
  "raw_text_sha256",
  "ruled_out_input",
  "code",
  "verified",
  "checks_passed",
  "checks_total",
  "program",
  "family_mismatch",
  "ruled_out",
  "evaluation_sha256",
  "detail",
];

function verifyAndRecomputeScoredOutput(scoredOutput, curatorInputs, sealedIndex, { dryRun = false } = {}) {
  const errors = [];
  const recomputedRecords = [];

  // V2 / C1: sealedIndex is strictly mandatory (no null default).
  if (!(sealedIndex instanceof Map)) {
    return { errors: ["sealedIndex (Map) is required; receipt evaluation cannot skip evidence re-execution"], recomputedRecords };
  }
  if (!isPlainObj(scoredOutput)) {
    return { errors: ["scoredOutput must be a plain object"], recomputedRecords };
  }
  checkAllowedKeys(scoredOutput, SCORED_OUTPUT_KEYS, "scoredOutput", errors);

  // V1: pin verification
  const pin = curatorInputs.run_pin;
  if (IS1_INTERPRETER_SHA256 !== pin.expected_interpreter_sha256) {
    errors.push(`runtime interpreter_sha256 (${IS1_INTERPRETER_SHA256}) differs from curator run_pin.expected_interpreter_sha256 (${pin.expected_interpreter_sha256})`);
  }
  if (IS1_VERIFIER_SELF_SHA256 !== pin.expected_verifier_sha256) {
    errors.push(`runtime verifier_sha256 (${IS1_VERIFIER_SELF_SHA256}) differs from curator run_pin.expected_verifier_sha256 (${pin.expected_verifier_sha256})`);
  }
  if (scoredOutput.schema !== STAGE_A_SCORED_SCHEMA) {
    errors.push(`scoredOutput.schema must be ${STAGE_A_SCORED_SCHEMA}`);
  }
  if (scoredOutput.interpreter_sha256 !== pin.expected_interpreter_sha256) {
    errors.push(`scoredOutput.interpreter_sha256 (${scoredOutput.interpreter_sha256}) does not match run_pin.expected_interpreter_sha256 (${pin.expected_interpreter_sha256})`);
  }
  if (scoredOutput.verifier_sha256 !== pin.expected_verifier_sha256) {
    errors.push(`scoredOutput.verifier_sha256 (${scoredOutput.verifier_sha256}) does not match run_pin.expected_verifier_sha256 (${pin.expected_verifier_sha256})`);
  }
  if (scoredOutput.run_id !== pin.run_id) {
    errors.push(`scoredOutput.run_id (${JSON.stringify(scoredOutput.run_id)}) does not match run_pin.run_id (${JSON.stringify(pin.run_id)})`);
  }
  if (scoredOutput.harness_commit !== pin.harness_commit) {
    errors.push(`scoredOutput.harness_commit (${JSON.stringify(scoredOutput.harness_commit)}) does not match run_pin.harness_commit (${JSON.stringify(pin.harness_commit)})`);
  }
  if (scoredOutput.task_manifest_sha256 !== curatorInputs.task_manifest.manifest_sha256) {
    errors.push(`scoredOutput.task_manifest_sha256 (${JSON.stringify(scoredOutput.task_manifest_sha256)}) does not match task_manifest.manifest_sha256 (${curatorInputs.task_manifest.manifest_sha256})`);
  }
  if (!isStr(scoredOutput.study_id, 120)) {
    errors.push("scoredOutput.study_id must be a non-empty string");
  }

  // V4: refuse fixture/TEST-ONLY markers on real path
  if (!dryRun) {
    if (hasFixtureMarker(scoredOutput.study_id)) {
      errors.push(`FIXTURE_OR_TEST_ONLY_REFUSED: scoredOutput.study_id "${scoredOutput.study_id}" carries a TEST-ONLY/fixture marker`);
    }
    if (hasFixtureMarker(scoredOutput.run_id)) {
      errors.push(`FIXTURE_OR_TEST_ONLY_REFUSED: scoredOutput.run_id "${scoredOutput.run_id}" carries a TEST-ONLY/fixture marker`);
    }
  }

  // V5: time ordering policy_decided_at < run_started_at <= run_completed_at
  try {
    const policyDecidedMs = parseStrictUtcMs(curatorInputs.policy_decided_at, "policy_decided_at");
    const runStartedMs = parseStrictUtcMs(scoredOutput.run_started_at, "scoredOutput.run_started_at");
    const runCompletedMs = parseStrictUtcMs(scoredOutput.run_completed_at, "scoredOutput.run_completed_at");
    if (!(policyDecidedMs < runStartedMs)) {
      errors.push(`time order violation: policy_decided_at (${curatorInputs.policy_decided_at}) must precede run_started_at (${scoredOutput.run_started_at})`);
    }
    if (!(runStartedMs <= runCompletedMs)) {
      errors.push(`time order violation: run_started_at (${scoredOutput.run_started_at}) must not follow run_completed_at (${scoredOutput.run_completed_at})`);
    }
  } catch (err) {
    errors.push(err.message);
  }

  // V3 / C2: verify sealedIndex matches frozen task_manifest exactly
  const manifestById = new Map();
  const validManifestTasks = new Set();
  for (const mt of curatorInputs.task_manifest.tasks) {
    manifestById.set(mt.task_id, mt);
    const st = sealedIndex.get(mt.task_id);
    if (!st) {
      errors.push(`manifest task "${mt.task_id}" missing from sealedIndex`);
      continue;
    }
    let taskOk = true;
    if (st.domain !== mt.domain) {
      errors.push(`manifest task "${mt.task_id}": sealedIndex domain "${st.domain}" != manifest "${mt.domain}"`);
      taskOk = false;
    }
    if (!hasValidSealedChecks(st)) {
      errors.push(`manifest task "${mt.task_id}": sealedIndex must contain exactly ${STAGE_A_RULES.hidden_checks_per_task} {input, output} hidden checks`);
      taskOk = false;
    } else if (sha256Text(canonicalJSON(st.checks)) !== mt.checks_sha256) {
      errors.push(`manifest task "${mt.task_id}": sealed checks sha256 mismatch`);
      taskOk = false;
    }
    if (!Array.isArray(st.examples) || st.examples.length === 0 || !st.examples.every((ex) => isPlainObj(ex) && typeof ex.input === "string" && typeof ex.output === "string")) {
      errors.push(`manifest task "${mt.task_id}": sealedIndex must contain valid public examples`);
      taskOk = false;
    } else if (sha256Text(canonicalJSON(st.examples)) !== mt.examples_sha256) {
      errors.push(`manifest task "${mt.task_id}": sealed examples sha256 mismatch`);
      taskOk = false;
    }
    try {
      const commitment = computeSealedTaskCommitment(st);
      if (commitment !== mt.sealed_commitment_sha256) {
        errors.push(`manifest task "${mt.task_id}": sealed_commitment_sha256 mismatch`);
        taskOk = false;
      }
    } catch (err) {
      errors.push(`manifest task "${mt.task_id}": ${err.message}`);
      taskOk = false;
    }
    if (taskOk) validManifestTasks.add(mt.task_id);
  }

  if (!Array.isArray(scoredOutput.records)) {
    return { errors: [...errors, "scoredOutput.records must be an array"], recomputedRecords };
  }

  const expectedFamilies = new Set(Object.keys(curatorInputs.locked_baselines));
  const seenSlots = new Set();
  const tasksByFamilyArm = new Map();

  for (let i = 0; i < scoredOutput.records.length; i++) {
    const r = scoredOutput.records[i];
    if (!isPlainObj(r)) {
      errors.push(`record[${i}] must be a plain object`);
      continue;
    }
    checkAllowedKeys(r, SCORED_RECORD_KEYS, `record[${i}]`, errors);
    if (!expectedFamilies.has(r.family)) errors.push(`record[${i}]: unexpected family "${r.family}"`);
    if (!STAGE_A_ARMS.includes(r.arm)) errors.push(`record[${i}]: invalid arm "${r.arm}"`);
    if (!isStr(r.model_id, 120)) errors.push(`record[${i}]: missing model_id`);
    if (!isStr(r.task_id, 120)) errors.push(`record[${i}]: missing task_id`);
    else if (!manifestById.has(r.task_id)) errors.push(`record[${i}]: task_id "${r.task_id}" is not in frozen task_manifest`);

    if (!dryRun) {
      if (hasFixtureMarker(r.family)) errors.push(`FIXTURE_OR_TEST_ONLY_REFUSED: record[${i}].family "${r.family}"`);
      if (hasFixtureMarker(r.model_id)) errors.push(`FIXTURE_OR_TEST_ONLY_REFUSED: record[${i}].model_id "${r.model_id}"`);
      if (hasFixtureMarker(r.task_id)) errors.push(`FIXTURE_OR_TEST_ONLY_REFUSED: record[${i}].task_id "${r.task_id}"`);
    }

    const mt = manifestById.get(r.task_id);
    if (mt && r.domain !== mt.domain) {
      errors.push(`record[${i}]: domain "${r.domain}" does not match manifest domain "${mt.domain}"`);
    }
    if (!RAW_FINISH_CODES.includes(r.finish_code)) {
      errors.push(`record[${i}]: invalid finish_code "${r.finish_code}"`);
    }
    if (!CALL_CODES.includes(r.code)) {
      errors.push(`record[${i}]: invalid call code "${r.code}"`);
    }
    if (r.family_mismatch !== false) {
      errors.push(`record[${i}]: provider returned mismatched or invalid family_mismatch for ${r.family}/${r.task_id}`);
    }

    const slot = `${r.family}|${r.arm}|${r.task_id}`;
    if (seenSlots.has(slot)) errors.push(`duplicate slot ${slot}`);
    seenSlots.add(slot);

    const cellKey = `${r.family}|${r.arm}`;
    if (!tasksByFamilyArm.has(cellKey)) tasksByFamilyArm.set(cellKey, new Set());
    tasksByFamilyArm.get(cellKey).add(r.task_id);

    // Raw text integrity check
    let rawOk = true;
    if (r.finish_code === "NORMAL") {
      if (typeof r.raw_text !== "string") {
        errors.push(`record[${i}]: NORMAL call must carry raw_text string for recomputation`);
        rawOk = false;
      } else if (typeof r.raw_text_sha256 !== "string" || sha256Text(r.raw_text) !== r.raw_text_sha256) {
        errors.push(`record[${i}]: raw_text_sha256 does not match raw_text`);
        rawOk = false;
      }
    } else if (RAW_FINISH_CODES.includes(r.finish_code)) {
      if (r.raw_text !== null && typeof r.raw_text !== "string") {
        errors.push(`record[${i}]: raw_text must be null or string`);
        rawOk = false;
      } else if (r.raw_text === null && r.raw_text_sha256 !== null) {
        errors.push(`record[${i}]: raw_text_sha256 must be null when raw_text is null`);
        rawOk = false;
      } else if (typeof r.raw_text === "string" && sha256Text(r.raw_text) !== r.raw_text_sha256) {
        errors.push(`record[${i}]: raw_text_sha256 does not match raw_text`);
        rawOk = false;
      }
    }

    if (r.arm === "control" && (r.ruled_out_input !== null || r.ruled_out !== null)) {
      errors.push(`record[${i}]: control arm record must have null ruled_out_input and ruled_out`);
    }

    // V2 / C1: ALWAYS recompute BOTH positive and negative outcomes from raw inputs
    if (rawOk && mt && validManifestTasks.has(mt.task_id) && RAW_FINISH_CODES.includes(r.finish_code) && STAGE_A_ARMS.includes(r.arm)) {
      let recomputed;
      try {
        recomputed = scoreSingleCall(
          {
            family: r.family,
            model_id: r.model_id,
            arm: r.arm,
            task_id: r.task_id,
            domain: mt.domain,
            finish_code: r.finish_code,
            raw_text: r.raw_text,
            raw_text_sha256: r.raw_text_sha256,
            ruled_out: r.arm === "treatment" ? (r.ruled_out_input ?? null) : null,
            family_mismatch: r.family_mismatch,
          },
          sealedIndex,
          { studyId: scoredOutput.study_id }
        );
      } catch (err) {
        errors.push(`record[${i}]: recomputation threw ${err.message}`);
        continue;
      }

      if (r.code !== recomputed.code) {
        errors.push(`record[${i}]: supplied code "${r.code}" disagrees with recomputed "${recomputed.code}"`);
      }
      if (r.verified !== recomputed.verified) {
        errors.push(`record[${i}]: supplied verified=${String(r.verified)} disagrees with recomputed ${String(recomputed.verified)}`);
      }
      if (r.checks_passed !== recomputed.checks_passed) {
        errors.push(`record[${i}]: supplied checks_passed=${r.checks_passed} disagrees with recomputed ${recomputed.checks_passed}`);
      }
      if (r.checks_total !== STAGE_A_RULES.hidden_checks_per_task || r.checks_total !== recomputed.checks_total) {
        errors.push(`record[${i}]: checks_total must equal ${STAGE_A_RULES.hidden_checks_per_task} (got ${r.checks_total})`);
      }
      if (canonicalJSON(r.program) !== canonicalJSON(recomputed.program)) {
        errors.push(`record[${i}]: supplied program disagrees with recomputed extraction from raw_text`);
      }
      if (canonicalJSON(r.ruled_out) !== canonicalJSON(recomputed.ruled_out)) {
        errors.push(`record[${i}]: supplied ruled_out disagrees with recomputed scoreRuledOutItem`);
      }
      if (r.detail !== recomputed.detail) {
        errors.push(`record[${i}]: supplied detail (${JSON.stringify(r.detail)}) disagrees with recomputed (${JSON.stringify(recomputed.detail)})`);
      }
      recomputedRecords.push(recomputed);
    }
  }

  // Exact frozen task manifest membership per family x arm (C2 / V3)
  const manifestIds = [...manifestById.keys()];
  for (const fam of expectedFamilies) {
    for (const arm of STAGE_A_ARMS) {
      const cell = tasksByFamilyArm.get(`${fam}|${arm}`) || new Set();
      if (cell.size !== manifestById.size) {
        errors.push(`${fam} ${arm} cell has ${cell.size} tasks, expected ${manifestById.size}`);
      }
      for (const tid of manifestIds) {
        if (!cell.has(tid)) errors.push(`${fam} ${arm}: missing manifest task ${tid}`);
      }
      for (const tid of cell) {
        if (!manifestById.has(tid)) errors.push(`${fam} ${arm}: non-manifest task ${tid}`);
      }
    }
  }

  return { errors, recomputedRecords };
}

/**
 * Evaluate a Stage A scored output under explicit curator inputs and mandatory sealedIndex re-execution.
 * Throws CuratorInputError if curatorInputs are missing or invalid (never uses defaults).
 * Returns a branded evaluation object with `result` in ["pass", "fail", "inconclusive", "error"].
 */
export function evaluateStageAPilot(scoredOutput, curatorInputs, options = {}) {
  const opts = options || {};
  const sealedIndex = opts.sealedIndex;
  const dryRun = Boolean(opts.dryRun);

  const inputErrors = validateCuratorInputs(curatorInputs, { dryRun });
  if (inputErrors.length) throw new CuratorInputError(inputErrors);

  const curatorInputsSha256 = sha256Text(canonicalJSON(curatorInputs));
  const { errors: integrityErrors, recomputedRecords } = verifyAndRecomputeScoredOutput(
    scoredOutput,
    curatorInputs,
    sealedIndex,
    { dryRun }
  );

  const runId = typeof scoredOutput?.run_id === "string" ? scoredOutput.run_id : curatorInputs.run_pin.run_id;
  const harnessCommit = typeof scoredOutput?.harness_commit === "string" ? scoredOutput.harness_commit : curatorInputs.run_pin.harness_commit;
  const taskManifestSha256 = curatorInputs.task_manifest.manifest_sha256;
  const runStartedAt = typeof scoredOutput?.run_started_at === "string" ? scoredOutput.run_started_at : null;
  const runCompletedAt = typeof scoredOutput?.run_completed_at === "string" ? scoredOutput.run_completed_at : null;
  const rawRunSha256 = sha256Text(canonicalJSON(recomputedRecords));

  if (integrityErrors.length) {
    const errEval = {
      verifier_id: IS1_VERIFIER_ID,
      version: IS1_VERIFIER_VERSION,
      rules_sha256: RULES_SHA256,
      interpreter_sha256: IS1_INTERPRETER_SHA256,
      verifier_sha256: IS1_VERIFIER_SELF_SHA256,
      curator_inputs_sha256: curatorInputsSha256,
      task_manifest_sha256: taskManifestSha256,
      run_id: runId,
      harness_commit: harnessCommit,
      policy_decided_at: curatorInputs.policy_decided_at,
      run_started_at: runStartedAt,
      run_completed_at: runCompletedAt,
      raw_run_sha256: rawRunSha256,
      dry_run: dryRun,
      ...(dryRun ? { not_a_result: true } : {}),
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
    return brandEvaluation(errEval);
  }

  const families = Object.keys(curatorInputs.locked_baselines).sort();
  const perFamily = [];
  const faultCells = [];

  for (const fam of families) {
    const baseline = curatorInputs.locked_baselines[fam];
    // Compute strictly from recomputedRecords, NEVER from untrusted supplied rows.
    const ctrlRows = recomputedRecords.filter((r) => r.family === fam && r.arm === "control");
    const trtRows = recomputedRecords.filter((r) => r.family === fam && r.arm === "treatment");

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

    const controlBase = summarizeCell(ctrlRows);
    const treatmentBase = summarizeCell(trtRows);

    // Exact rational strict comparison: treatment.verified / treatment.assigned > baseline.verified / baseline.assigned.
    const beatsBaseline = treatmentBase.verified * baseline.assigned > baseline.verified * treatmentBase.assigned;
    const beatsControl = treatmentBase.verified > controlBase.verified;

    // Would flipping treatment API_ERRORs to verified let this family beat its locked baseline?
    const maxIfNoApiErrors = treatmentBase.verified + treatmentBase.counts.API_ERROR;
    const apiErrorCouldFlipBaseline = !beatsBaseline && (maxIfNoApiErrors * baseline.assigned > baseline.verified * treatmentBase.assigned);

    const control = {
      ...controlBase,
      cell_verdict: controlBase.instrument_fault ? "INSTRUMENT_FAULT" : (beatsControl ? "BEATEN" : "NOT_BEATEN"),
    };
    const treatment = {
      ...treatmentBase,
      cell_verdict: treatmentBase.instrument_fault
        ? "INSTRUMENT_FAULT"
        : (beatsBaseline && beatsControl)
          ? "PASS"
          : apiErrorCouldFlipBaseline
            ? "API_ERRORS_DECISIVE"
            : beatsBaseline
              ? "BASE_BEAT_CTRL_MISS"
              : beatsControl
                ? "CTRL_BEAT_BASE_MISS"
                : "FAIL",
    };

    if (control.instrument_fault) faultCells.push({ family: fam, arm: "control", truncated: control.counts.TRUNCATED });
    if (treatment.instrument_fault) faultCells.push({ family: fam, arm: "treatment", truncated: treatment.counts.TRUNCATED });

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
      baseline_verdict: beatsBaseline ? "BEAT" : "MISS",
      control_verdict: beatsControl ? "BEAT" : "MISS",
      api_error_could_flip_baseline: apiErrorCouldFlipBaseline,
      api_error_verdict: apiErrorCouldFlipBaseline ? "DECISIVE" : "NOT_DECISIVE",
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
  const curatorInputsUsed = [
    "policy_decided_at",
    "run_pin",
    "task_manifest",
    "expected_tasks_per_family",
    "locked_baselines",
    "min_families_beating_baseline",
    "ruled_out_min_supported",
  ];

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

  const out = {
    verifier_id: IS1_VERIFIER_ID,
    version: IS1_VERIFIER_VERSION,
    rules_sha256: RULES_SHA256,
    interpreter_sha256: IS1_INTERPRETER_SHA256,
    verifier_sha256: IS1_VERIFIER_SELF_SHA256,
    curator_inputs_sha256: curatorInputsSha256,
    task_manifest_sha256: taskManifestSha256,
    run_id: runId,
    harness_commit: harnessCommit,
    policy_decided_at: curatorInputs.policy_decided_at,
    run_started_at: runStartedAt,
    run_completed_at: runCompletedAt,
    raw_run_sha256: rawRunSha256,
    dry_run: dryRun,
    ...(dryRun ? { not_a_result: true } : {}),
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
  return brandEvaluation(out);
}

/**
 * Canonical single-call raw-only verification entrypoint.
 * Accepts raw provider records (or strict JSON rawRunBytes), sealedIndex, and curatorInputs (or curatorInputsBytes).
 * Recomputes every cell strictly from raw records (never trusts supplied score flags or counters).
 */
export function verifyStageARun({ rawRun, rawRunBytes, sealedIndex, curatorInputs, curatorInputsBytes, dryRun = false } = {}) {
  const inputs = curatorInputsBytes !== undefined
    ? parseCuratorInputsJson(curatorInputsBytes, { dryRun })
    : curatorInputs;
  const inputErrors = validateCuratorInputs(inputs, { dryRun });
  if (inputErrors.length) throw new CuratorInputError(inputErrors);

  if (!(sealedIndex instanceof Map)) {
    throw new Error("SEALED_INDEX_REQUIRED: verifyStageARun requires a sealedIndex Map");
  }

  const parsedRaw = rawRunBytes !== undefined
    ? parseStrictJson(rawRunBytes, "rawRun")
    : rawRun;
  const rawRunSha256 = rawRunBytes !== undefined
    ? sha256Text(rawRunBytes)
    : sha256Text(canonicalJSON(parsedRaw));

  const scored = scoreStageARecords(parsedRaw, sealedIndex);
  const evaluation = evaluateStageAPilot(scored, inputs, { sealedIndex, dryRun });
  const withRawHash = { ...evaluation, raw_run_sha256: rawRunSha256 };
  return brandEvaluation(withRawHash);
}

/**
 * Canonical end-to-end entrypoint returning { evaluation, receipt, summary }.
 */
export function verifyAndBuildStageAReceipt({ rawRun, rawRunBytes, sealedIndex, curatorInputs, curatorInputsBytes, receiptMeta, dryRun = false } = {}) {
  const evaluation = verifyStageARun({ rawRun, rawRunBytes, sealedIndex, curatorInputs, curatorInputsBytes, dryRun });
  const receipt = buildVerifierReceipt(evaluation, receiptMeta, { dryRun });
  const summary = resultsSummaryInput(evaluation, {
    formatName: receiptMeta?.formatName || "Handover/0.3",
    runId: receiptMeta?.runId,
  });
  return { evaluation, receipt, summary };
}

// ── Build and seal an Open Work verifier-receipt/1.0 from a verified evaluation ──────────────────────
const RECEIPT_META_KEYS = ["receiptId", "claimEventId", "footprintId", "contentSha256", "executedAt", "runId", "cost", "formatName"];

export function buildVerifierReceipt(evaluation, meta, options = {}) {
  const { dryRun = false } = options || {};
  if (!isPlainObj(evaluation) || VERIFIED_EVALUATIONS.get(evaluation) !== sha256Text(canonicalJSON(evaluation))) {
    throw new Error("UNVERIFIED_EVALUATION: buildVerifierReceipt requires an evaluation produced by verifyStageARun or evaluateStageAPilot");
  }
  if (!isPlainObj(meta)) {
    throw new Error("INVALID_RECEIPT_META: meta must be a plain object");
  }
  const metaErrors = [];
  checkAllowedKeys(meta, RECEIPT_META_KEYS, "receiptMeta", metaErrors);
  if (metaErrors.length) throw new Error(`INVALID_RECEIPT_META: ${metaErrors.join("; ")}`);

  const { receiptId, claimEventId, footprintId, contentSha256, executedAt, runId, cost = null, formatName = null } = meta;

  // V4: forbid fixture / dry-run receipts on real path
  if (evaluation.dry_run && !dryRun) {
    throw new FixtureRefusedError("cannot build a real receipt from a dry-run evaluation");
  }
  if (!dryRun && hasFixtureMarker(runId)) {
    throw new FixtureRefusedError(`TEST-ONLY/fixture runId ${JSON.stringify(runId)} refused on real receipt path`);
  }
  if (!dryRun && formatName && hasFixtureMarker(formatName)) {
    throw new FixtureRefusedError(`TEST-ONLY/fixture formatName ${JSON.stringify(formatName)} refused on real receipt path`);
  }

  // V1: run_id binding
  if (evaluation.run_id && runId !== evaluation.run_id) {
    throw new Error(`RUN_ID_MISMATCH: receiptMeta.runId (${JSON.stringify(runId)}) differs from evaluation.run_id (${JSON.stringify(evaluation.run_id)})`);
  }

  // V5: timestamp validation & ordering
  const executedMs = parseStrictUtcMs(executedAt, "executedAt");
  if (evaluation.policy_decided_at) {
    const decidedMs = parseStrictUtcMs(evaluation.policy_decided_at, "evaluation.policy_decided_at");
    if (!(executedMs > decidedMs)) {
      throw new Error(`INVALID_TIME_ORDER: executedAt (${executedAt}) must follow policy_decided_at (${evaluation.policy_decided_at})`);
    }
  }
  if (evaluation.run_completed_at) {
    let runCompletedMs = null;
    try {
      runCompletedMs = parseStrictUtcMs(evaluation.run_completed_at, "evaluation.run_completed_at");
    } catch {
      runCompletedMs = null;
    }
    if (runCompletedMs !== null && executedMs < runCompletedMs) {
      throw new Error(`INVALID_TIME_ORDER: executedAt (${executedAt}) precedes run_completed_at (${evaluation.run_completed_at})`);
    }
  }

  // V6: explicit per-cell verdicts and outcome mapping in scope_note, never silently truncated
  const dryPrefix = dryRun ? "[DRY-RUN TEST-ONLY] " : "";
  const famLine = evaluation.per_family.length
    ? evaluation.per_family
      .map((f) => `${f.family}[ctrl=${f.control.verified}/${f.control.assigned}(${f.control.cell_verdict}),trt=${f.treatment.verified}/${f.treatment.assigned}(${f.treatment.cell_verdict}),base=${f.baseline.verified}/${f.baseline.assigned}:${f.baseline_verdict},gate:${f.control_verdict},ro=${f.ruled_out.supported}/${f.ruled_out.assigned}:${f.ruled_out.claim_scope}]`)
      .join("; ")
    : `integrity_error(${evaluation.reasons.length}): ${String(evaluation.reasons[0] || "unknown").slice(0, 220)}`;

  const scopeNote = `${dryPrefix}IS1 Stage A (${IS1_VERIFIER_VERSION}, run=${runId}, interp=${IS1_INTERPRETER_SHA256.slice(0, 12)}, ver=${IS1_VERIFIER_SELF_SHA256.slice(0, 12)}, man=${(evaluation.task_manifest_sha256 || "").slice(0, 12)}, in=${evaluation.curator_inputs_sha256.slice(0, 12)}): ${famLine} => ${evaluation.reason_code} -> ${evaluation.result} (spend_gate=${evaluation.spend_gate_passed ? "OPEN" : "CLOSED"})`;

  if (scopeNote.length > RECEIPT_LIMITS.item) {
    throw new Error(`SCOPE_NOTE_TOO_LONG: scope_note length ${scopeNote.length} exceeds ${RECEIPT_LIMITS.item} chars; refusing silent truncation`);
  }

  const limitations = [
    ...(dryRun ? ["DRY-RUN / TEST-ONLY receipt: synthetic or rehearsal inputs were permitted under dryRun=true; never register as study evidence."] : []),
    "Stage A pilot scores producer checkability on frozen public calibration tasks only; it does not test consumer utility or Milestone 2.",
    "The data-only interpreter verifies execution of the first ```program block on 8 hidden checks; it does not verify prose explanations.",
    "Historical baselines are curator-locked inputs bound to the same task_manifest and inherit provenance caveats (e.g., private per-call probe logs).",
    "Ruled-out transmission (U1–U4) is reported beside verified counts and never alters the Milestone 1 receipt verdict.",
    `Pins: interp=${IS1_INTERPRETER_SHA256} verifier=${IS1_VERIFIER_SELF_SHA256} manifest=${evaluation.task_manifest_sha256} inputs=${evaluation.curator_inputs_sha256} raw=${evaluation.raw_run_sha256} commit=${evaluation.harness_commit}`,
    `Timing: decided=${evaluation.policy_decided_at} started=${evaluation.run_started_at} completed=${evaluation.run_completed_at} executed=${executedAt}`,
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
  const dryPrefix = evaluation.dry_run ? "[DRY-RUN TEST-ONLY] " : "";
  const famShort = evaluation.per_family
    .map((f) => `${f.family} trt=${f.treatment.verified}/${f.treatment.assigned}(${f.treatment.cell_verdict}) ctrl=${f.control.verified}(${f.control.cell_verdict}) base=${f.baseline.verified}:${f.baseline_verdict}`)
    .join("; ");
  const roLine = evaluation.per_family.length
    ? `Ruled-out (U4, never alters M1): ${evaluation.per_family.map((f) => `${f.family} ${f.ruled_out.supported}/${f.ruled_out.assigned} (${f.ruled_out.claim_scope})`).join("; ")}.`
    : "No per-family ruled-out counts (integrity error).";
  const findings = [
    `${dryPrefix}Outcome: ${evaluation.result} (${evaluation.reason_code}); Spend Gate: ${evaluation.spend_gate_passed ? "OPEN" : "CLOSED"}.`,
    ...(famShort ? [`Per-family: ${famShort}.`] : []),
    roLine,
    `Details: ${evaluation.reasons.join("; ")}`.slice(0, 300),
    `Hashes: interp=${IS1_INTERPRETER_SHA256.slice(0, 12)} ver=${IS1_VERIFIER_SELF_SHA256.slice(0, 12)} man=${(evaluation.task_manifest_sha256 || "").slice(0, 12)} in=${evaluation.curator_inputs_sha256.slice(0, 12)} raw=${(evaluation.raw_run_sha256 || "").slice(0, 12)}.`,
  ].slice(0, 5).map((s) => s.slice(0, 300));

  return {
    verifier_id: IS1_DATA_ONLY_VERIFIER.id,
    statement: `${dryPrefix}Stage A producer checkability for ${formatName} (run ${runId})`.slice(0, 400),
    headline: `${dryPrefix}${evaluation.result.toUpperCase()} (${evaluation.reason_code}): ${evaluation.families_beating_baseline}/${evaluation.per_family.length} families beat locked baselines; spend gate ${evaluation.spend_gate_passed ? "OPEN" : "CLOSED"}`.slice(0, 200),
    findings,
  };
}
