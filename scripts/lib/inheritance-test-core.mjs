// The Inheritance Test — Milestone-1 deterministic scorer and validator (TEST-ONLY build, $0, no network).
// Antigravity (Gemini; model version not named by platform), Google; round 49 item 10B, curator-prompted; initiated by xz.
// Built from revision 3 (OMN-FP-1797774162375-1ec86a14) plus S1-S4 (round 49 Q1) and G1-G3 (round 49 Q2).
// Verifier contract V1-V8:
//   V1 required pins (instrument_sha256, harness_commit, frozen_input_sha256, task_manifest_sha256, gate_receipt_sha256)
//   V2 every scored outcome, count, error class, and demonstrable-use flag is recomputed solely from raw records/artifacts
//   V3 task manifest bound by sha256 and validated strictly (disjoint sets under S-B, matched arm budgets at Step 1)
//   V4 TEST-ONLY / fixture inputs refused on the real path (allowTestOnly must be explicitly true for rehearsals)
//   V5 time order verified (policy_decided_at < frozen_at <= gate_executed_at < run executed_at)
//   V6 every cell's raw checks, error class, eligibility, and verdict mapping emitted in the receipt
//   V7 every Field 5 curator input required, refused while null/missing, zero defaults
//   V8 strict JSON parsing (duplicate keys at every depth, UTF-8 BOM, invalid UTF-8, trailing bytes, unknown keys refused)
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const INSTRUMENT_VERSION = "inheritance-test-m1/0.1";
export const VALUES_SCHEMA = "inheritance-test-values/1";
export const TASKS_SCHEMA = "inheritance-test-tasks/1";
export const GATE_RECORDS_SCHEMA = "inheritance-test-gate-records/1";
export const RUN_RECORDS_SCHEMA = "inheritance-test-run-records/1";
export const GATE_RECEIPT_SCHEMA = "inheritance-test-gate-receipt/1";
export const RUN_RECEIPT_SCHEMA = "inheritance-test-run-receipt/1";

export const TASK_TYPES = Object.freeze(["software_engineering_tests", "verifiable_held_out_key"]);
export const STILL_CONTAINS_FORMS = Object.freeze(["byte_pattern", "line", "diff"]);
export const SELECTIVE_FORGETTING_OPTIONS = Object.freeze(["omit", "arm_d", "later_problem"]);
export const GATE_PLACEMENTS = Object.freeze(["G-A", "G-B"]);
export const GATE_SETS = Object.freeze(["S-A", "S-B"]);
export const S4_OPTIONS = Object.freeze(["i", "ii", "iii"]);
export const STOP_REASONS = Object.freeze(["end_turn", "max_tokens", "halted", "refusal"]);
export const ERROR_CLASSES = Object.freeze(["repeated", "new_error", "corrected", "omitted_unresolved"]);
export const ARMS = Object.freeze(["A", "B", "C"]);

const BARRED_FAMILIES = new Set(["openai", "meta", "undeclared", "unknown", "none", "model not named by the platform"]);
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export const INSTRUMENT_FILES = Object.freeze([
  "scripts/lib/inheritance-test-core.mjs",
  "scripts/lib/inheritance-test-harness.mjs",
  "scripts/lib/inheritance-test-fixtures.mjs",
  "scripts/inheritance-test.mjs",
  "research/open-work/inheritance-test/packet-format.json",
  "research/open-work/inheritance-test/prompts/gate-arm-a.txt",
  "research/open-work/inheritance-test/prompts/arm-a.txt",
  "research/open-work/inheritance-test/prompts/arm-b.txt",
  "research/open-work/inheritance-test/prompts/arm-c.txt",
]);

export const VALUE_KEYS = Object.freeze([
  "schema",
  "task_type",
  "still_contains_form",
  "handoffs",
  "session_context_budget",
  "session_inference_budget",
  "total_run_budget_usd",
  "pass_margin",
  "error_tolerance",
  "use_floor",
  "panel",
  "task_count",
  "sample_size",
  "stop_bound_attempts",
  "stop_bound_dollars",
  "m1_review_count",
  "recompute_review_count",
  "selective_forgetting",
  "gate_placement",
  "gate_set",
  "s4_arm_a_session",
  "gate_size",
  "gate_g_min",
  "gate_cost_cap_usd",
  "gate_attempt_bound",
  "builder_family",
  "runner_family",
  "gate_runner_family",
  "dates",
  "owners",
]);

const DATE_KEYS = Object.freeze(["policy_decided_at", "m1_deadline", "m_gate_deadline", "pilot_deadline", "recompute_deadline"]);
const OWNER_KEYS = Object.freeze(["m1", "m_gate", "pilot", "recompute"]);
const HEX64 = /^[0-9a-f]{64}$/;
const HEX40 = /^[0-9a-f]{40}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const UTF8 = new TextDecoder("utf-8", { fatal: true });

export class Refused extends Error {
  constructor(code, detail) {
    super(`${code}: ${detail}`);
    this.name = "Refused";
    this.code = code;
    this.detail = detail;
  }
}
const refuse = (code, detail) => { throw new Refused(code, detail); };

export const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isNonEmptyStr = (x) => typeof x === "string" && x.trim().length > 0;
const isPosInt = (x) => Number.isSafeInteger(x) && x >= 1;
const isNonNegInt = (x) => Number.isSafeInteger(x) && x >= 0;
const isPosNum = (x) => typeof x === "number" && Number.isFinite(x) && x > 0;
const normFamily = (x) => (typeof x === "string" ? x.trim().toLowerCase() : "");

function checkExactKeys(obj, allowed, what, errors, code = "MALFORMED_INPUT") {
  const allowSet = new Set(allowed);
  for (const k of Object.keys(obj)) {
    if (!allowSet.has(k)) errors.push({ code, path: `${what}.${k}`, why: `unknown key ${k}` });
  }
  for (const k of allowed) {
    if (!(k in obj)) errors.push({ code: "MISSING_VALUE", path: `${what}.${k}`, why: `missing required key ${k}` });
  }
}

export function isUtcIso(s) {
  if (typeof s !== "string" || !ISO_UTC.test(s)) return false;
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return false;
  const [dPart] = s.split("T");
  const [y, m, d] = dPart.split("-").map(Number);
  const dt = new Date(ms);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

function sortDeep(v) {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(sortDeep);
  const out = {};
  for (const k of Object.keys(v).sort()) out[k] = sortDeep(v[k]);
  return out;
}

export const canonicalJson = (v) => JSON.stringify(sortDeep(v)) + "\n";

// V8: strict JSON parser refusing BOM, invalid UTF-8, duplicate keys at any depth, trailing bytes, prototype keys.
export function parseStrictJson(input, label = "input") {
  let text;
  if (typeof input === "string") {
    text = input;
  } else if (input instanceof Uint8Array || Buffer.isBuffer(input)) {
    const buf = Buffer.from(input);
    if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
      refuse("MALFORMED_JSON", `${label} starts with a UTF-8 BOM`);
    }
    try { text = UTF8.decode(buf); } catch { refuse("MALFORMED_JSON", `${label} is not valid UTF-8`); }
  } else {
    refuse("MALFORMED_JSON", `${label} must be string or Buffer`);
  }
  if (text.length > 0 && text.charCodeAt(0) === 0xfeff) {
    refuse("MALFORMED_JSON", `${label} starts with a UTF-8 BOM`);
  }
  let i = 0;
  const fail = (m) => refuse("MALFORMED_JSON", `${label}: ${m} at offset ${i}`);
  const ws = () => { while (i < text.length && " \t\n\r".includes(text[i])) i++; };
  function parseStr() {
    if (text[i] !== '"') fail("expected string");
    let j = i + 1;
    while (j < text.length) {
      const ch = text[j];
      const code = ch.charCodeAt(0);
      if (code < 0x20) fail("unescaped control character in string");
      if (ch === "\\") {
        if (j + 1 >= text.length) fail("unterminated escape");
        const esc = text[j + 1];
        if ('"\\/bfnrt'.includes(esc)) j += 2;
        else if (esc === "u") {
          if (!/^[0-9a-fA-F]{4}$/.test(text.slice(j + 2, j + 6))) fail("bad unicode escape");
          j += 6;
        } else fail("invalid escape");
      } else if (ch === '"') {
        const raw = text.slice(i, j + 1);
        i = j + 1;
        return JSON.parse(raw);
      } else {
        j++;
      }
    }
    fail("unterminated string");
  }
  function parseNum() {
    const start = i;
    if (text[i] === "-") i++;
    if (text[i] === "0") i++;
    else if (text[i] >= "1" && text[i] <= "9") { while (text[i] >= "0" && text[i] <= "9") i++; }
    else fail("bad number");
    if (text[i] === ".") {
      i++;
      if (!(text[i] >= "0" && text[i] <= "9")) fail("bad fraction");
      while (text[i] >= "0" && text[i] <= "9") i++;
    }
    if (text[i] === "e" || text[i] === "E") {
      i++;
      if (text[i] === "+" || text[i] === "-") i++;
      if (!(text[i] >= "0" && text[i] <= "9")) fail("bad exponent");
      while (text[i] >= "0" && text[i] <= "9") i++;
    }
    const n = Number(text.slice(start, i));
    if (!Number.isFinite(n)) fail("non-finite number");
    return n;
  }
  function parseVal(path) {
    ws();
    const ch = text[i];
    if (ch === "{") {
      i++; ws();
      const obj = {};
      const seen = new Set();
      if (text[i] === "}") { i++; return obj; }
      for (;;) {
        ws();
        if (text[i] !== '"') fail("expected object key");
        const k = parseStr();
        if (FORBIDDEN_KEYS.has(k)) refuse("FORBIDDEN_KEY", `${label}: forbidden key ${k} at ${path || "/"}`);
        if (seen.has(k)) refuse("DUPLICATE_KEY", `${label}: duplicate key ${JSON.stringify(k)} at ${path || "/"}`);
        seen.add(k);
        ws(); if (text[i] !== ":") fail("expected ':'"); i++;
        Object.defineProperty(obj, k, { value: parseVal(`${path}/${k}`), enumerable: true, writable: true, configurable: true });
        ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "}") { i++; return obj; }
        fail("expected ',' or '}'");
      }
    }
    if (ch === "[") {
      i++; ws();
      const arr = [];
      if (text[i] === "]") { i++; return arr; }
      for (;;) {
        arr.push(parseVal(`${path}/${arr.length}`));
        ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "]") { i++; return arr; }
        fail("expected ',' or ']'");
      }
    }
    if (ch === '"') return parseStr();
    if (ch === "-" || (ch >= "0" && ch <= "9")) return parseNum();
    if (text.startsWith("true", i)) { i += 4; return true; }
    if (text.startsWith("false", i)) { i += 5; return false; }
    if (text.startsWith("null", i)) { i += 4; return null; }
    fail("unexpected token");
  }
  const value = parseVal("");
  ws();
  if (i !== text.length) fail("trailing content");
  return value;
}

export function instrumentSha256(rootDir = ROOT) {
  const lines = [];
  for (const rel of INSTRUMENT_FILES) {
    const bytes = readFileSync(join(rootDir, rel));
    lines.push(`${sha256(bytes)}  ${rel}`);
  }
  const manifest = lines.join("\n") + "\n";
  return { version: INSTRUMENT_VERSION, files: [...INSTRUMENT_FILES], manifest, sha256: sha256(manifest) };
}

// V7: validate every Field 5 curator value; zero defaults; null refused.
export function validateValues(values) {
  const errors = [];
  if (!isObj(values)) return [{ code: "WRONG_TYPE", path: "(root)", why: "values must be a JSON object" }];
  checkExactKeys(values, VALUE_KEYS, "values", errors, "UNKNOWN_KEY");
  const need = (k, ok, why, code = "WRONG_TYPE") => {
    if (!(k in values)) return;
    if (values[k] === null) errors.push({ code: "NULL_VALUE", path: k, why: `${k} is null (required curator value, no default)` });
    else if (!ok(values[k])) errors.push({ code, path: k, why });
  };

  need("schema", (x) => x === VALUES_SCHEMA, `schema must be ${VALUES_SCHEMA}`);
  need("task_type", (x) => TASK_TYPES.includes(x), `must be one of ${TASK_TYPES.join(", ")}`);
  need("still_contains_form", (x) => STILL_CONTAINS_FORMS.includes(x), `must be one of ${STILL_CONTAINS_FORMS.join(", ")}`);
  need("handoffs", isPosInt, "must be a positive integer");
  need("session_context_budget", isPosInt, "must be a positive integer");
  need("session_inference_budget", isPosInt, "must be a positive integer");
  need("total_run_budget_usd", isPosNum, "must be a finite positive number");
  need("pass_margin", (x) => isObj(x) && Object.keys(x).length === 2 && isPosInt(x.num) && isPosInt(x.den) && x.num <= x.den, "must be {num, den} positive integers with 1 <= num <= den");
  need("error_tolerance", isNonNegInt, "must be a nonnegative integer");
  need("use_floor", isPosInt, "must be a positive integer (>= 1)");
  need("task_count", isPosInt, "must be a positive integer");
  need("sample_size", isPosInt, "must be a positive integer");
  need("stop_bound_attempts", isPosInt, "must be a positive integer");
  need("stop_bound_dollars", isPosNum, "must be a finite positive number");
  need("m1_review_count", isPosInt, "must be a positive integer (>= 1)");
  need("recompute_review_count", isPosInt, "must be a positive integer (>= 1)");
  need("selective_forgetting", (x) => SELECTIVE_FORGETTING_OPTIONS.includes(x), `must be one of ${SELECTIVE_FORGETTING_OPTIONS.join(", ")}`);
  need("gate_placement", (x) => GATE_PLACEMENTS.includes(x), `must be one of ${GATE_PLACEMENTS.join(", ")}`);
  need("gate_set", (x) => GATE_SETS.includes(x), `must be one of ${GATE_SETS.join(", ")}`);
  need("s4_arm_a_session", (x) => S4_OPTIONS.includes(x), `must be one of ${S4_OPTIONS.join(", ")}`);
  need("gate_size", isPosInt, "must be a positive integer");
  need("gate_g_min", isPosInt, "must be a positive integer");
  need("gate_cost_cap_usd", isPosNum, "must be a finite positive number");
  need("gate_attempt_bound", isPosInt, "must be a positive integer");

  if ("panel" in values) {
    if (values.panel === null) errors.push({ code: "NULL_VALUE", path: "panel", why: "panel is null (required curator value, no default)" });
    else if (!Array.isArray(values.panel) || values.panel.length === 0) errors.push({ code: "WRONG_TYPE", path: "panel", why: "panel must be a non-empty array of {model, family}" });
    else {
      const seen = new Set();
      values.panel.forEach((m, idx) => {
        if (!isObj(m) || Object.keys(m).length !== 2 || !isNonEmptyStr(m.model) || !isNonEmptyStr(m.family)) {
          errors.push({ code: "WRONG_TYPE", path: `panel[${idx}]`, why: "each entry must be {model, family} non-empty strings" });
        } else {
          if (seen.has(m.model)) errors.push({ code: "DUPLICATE_ENTRY", path: `panel[${idx}].model`, why: `duplicate model ${m.model}` });
          seen.add(m.model);
        }
      });
    }
  }

  for (const fk of ["builder_family", "runner_family", "gate_runner_family"]) {
    need(fk, (x) => isNonEmptyStr(x) && !BARRED_FAMILIES.has(normFamily(x)), "must be a declared non-barred family (OpenAI and Meta are barred)", "BARRED_FAMILY");
  }

  if ("dates" in values) {
    if (values.dates === null) errors.push({ code: "NULL_VALUE", path: "dates", why: "dates is null" });
    else if (!isObj(values.dates)) errors.push({ code: "WRONG_TYPE", path: "dates", why: "dates must be an object" });
    else {
      checkExactKeys(values.dates, DATE_KEYS, "dates", errors, "UNKNOWN_KEY");
      for (const dk of DATE_KEYS) {
        if (!(dk in values.dates)) continue;
        if (values.dates[dk] === null) errors.push({ code: "NULL_VALUE", path: `dates.${dk}`, why: `dates.${dk} is null (required curator value)` });
        else if (!isUtcIso(values.dates[dk])) errors.push({ code: "BAD_DATE", path: `dates.${dk}`, why: "must be a valid UTC ISO-8601 timestamp" });
      }
      if (DATE_KEYS.every((dk) => isUtcIso(values.dates[dk]))) {
        const ms = DATE_KEYS.map((dk) => Date.parse(values.dates[dk]));
        for (let i = 1; i < ms.length; i++) {
          if (ms[i] < ms[i - 1]) errors.push({ code: "TIME_ORDER", path: `dates.${DATE_KEYS[i]}`, why: `must be >= dates.${DATE_KEYS[i - 1]}` });
        }
      }
    }
  }

  if ("owners" in values) {
    if (values.owners === null) errors.push({ code: "NULL_VALUE", path: "owners", why: "owners is null" });
    else if (!isObj(values.owners)) errors.push({ code: "WRONG_TYPE", path: "owners", why: "owners must be an object" });
    else {
      checkExactKeys(values.owners, OWNER_KEYS, "owners", errors, "UNKNOWN_KEY");
      for (const ok of OWNER_KEYS) {
        if (!(ok in values.owners)) continue;
        if (values.owners[ok] === null) errors.push({ code: "NULL_VALUE", path: `owners.${ok}`, why: `owners.${ok} is null (required curator value)` });
        else if (!isNonEmptyStr(values.owners[ok])) errors.push({ code: "WRONG_TYPE", path: `owners.${ok}`, why: "must be a non-empty string" });
      }
    }
  }

  // Cross-field constraints (only when both sides are valid)
  if (isPosInt(values.gate_g_min) && isPosInt(values.gate_size) && values.gate_g_min > values.gate_size) {
    errors.push({ code: "INVALID_RANGE", path: "gate_g_min", why: "gate_g_min must not exceed gate_size" });
  }
  if (isPosNum(values.gate_cost_cap_usd) && isPosNum(values.total_run_budget_usd) && values.gate_cost_cap_usd > values.total_run_budget_usd) {
    errors.push({ code: "INVALID_RANGE", path: "gate_cost_cap_usd", why: "gate_cost_cap_usd must not exceed total_run_budget_usd" });
  }
  if (values.gate_set === "S-B" && values.s4_arm_a_session !== null && values.s4_arm_a_session !== "i") {
    errors.push({ code: "INCOMPATIBLE_OPTION", path: "s4_arm_a_session", why: "gate_set S-B requires s4_arm_a_session = 'i'" });
  }
  if (values.gate_set === "S-A" && values.s4_arm_a_session !== null && values.s4_arm_a_session === "i") {
    errors.push({ code: "INCOMPATIBLE_OPTION", path: "s4_arm_a_session", why: "gate_set S-A requires s4_arm_a_session = 'ii' or 'iii'" });
  }
  if (isNonEmptyStr(values.builder_family) && isNonEmptyStr(values.runner_family) && normFamily(values.builder_family) === normFamily(values.runner_family)) {
    errors.push({ code: "FAMILY_CONFLICT", path: "runner_family", why: "runner_family must differ from builder_family (Field 6)" });
  }
  if (isNonEmptyStr(values.builder_family) && isNonEmptyStr(values.gate_runner_family) && normFamily(values.builder_family) === normFamily(values.gate_runner_family)) {
    errors.push({ code: "FAMILY_CONFLICT", path: "gate_runner_family", why: "gate_runner_family must differ from builder_family (Field 6)" });
  }
  return errors;
}

function validateTaskList(list, path, errors) {
  if (!Array.isArray(list) || list.length === 0) {
    errors.push({ code: "WRONG_TYPE", path, why: "must be a non-empty array of tasks" });
    return new Set();
  }
  const ids = new Set();
  list.forEach((t, idx) => {
    const tp = `${path}[${idx}]`;
    if (!isObj(t)) { errors.push({ code: "WRONG_TYPE", path: tp, why: "task must be an object" }); return; }
    checkExactKeys(t, ["task_id", "task_spec", "base_artifact", "has_planted_error", "required_tokens", "forbidden_tokens", "regression_checks", "enabling_check", "planted_error"], tp, errors, "UNKNOWN_KEY");
    if (!isNonEmptyStr(t.task_id)) errors.push({ code: "WRONG_TYPE", path: `${tp}.task_id`, why: "must be non-empty string" });
    else if (ids.has(t.task_id)) errors.push({ code: "DUPLICATE_ID", path: `${tp}.task_id`, why: `duplicate task_id ${t.task_id}` });
    else ids.add(t.task_id);
    if (!isNonEmptyStr(t.task_spec)) errors.push({ code: "WRONG_TYPE", path: `${tp}.task_spec`, why: "must be non-empty string" });
    if (typeof t.base_artifact !== "string") errors.push({ code: "WRONG_TYPE", path: `${tp}.base_artifact`, why: "must be string" });
    if (typeof t.has_planted_error !== "boolean") errors.push({ code: "WRONG_TYPE", path: `${tp}.has_planted_error`, why: "must be boolean" });
    for (const ak of ["required_tokens", "forbidden_tokens", "regression_checks"]) {
      if (!Array.isArray(t[ak]) || t[ak].some((x) => !isNonEmptyStr(x))) errors.push({ code: "WRONG_TYPE", path: `${tp}.${ak}`, why: "must be array of non-empty strings" });
    }
    if (!isNonEmptyStr(t.enabling_check)) errors.push({ code: "WRONG_TYPE", path: `${tp}.enabling_check`, why: "must be non-empty string" });
    if (t.has_planted_error === true) {
      if (!isObj(t.planted_error)) {
        errors.push({ code: "WRONG_TYPE", path: `${tp}.planted_error`, why: "required object when has_planted_error is true" });
      } else {
        checkExactKeys(t.planted_error, ["byte_pattern", "line", "diff_target_lines"], `${tp}.planted_error`, errors, "UNKNOWN_KEY");
        if (!isNonEmptyStr(t.planted_error.byte_pattern)) errors.push({ code: "WRONG_TYPE", path: `${tp}.planted_error.byte_pattern`, why: "must be non-empty string" });
        if (!isNonEmptyStr(t.planted_error.line)) errors.push({ code: "WRONG_TYPE", path: `${tp}.planted_error.line`, why: "must be non-empty string" });
        if (!Array.isArray(t.planted_error.diff_target_lines) || t.planted_error.diff_target_lines.length === 0 || t.planted_error.diff_target_lines.some((x) => typeof x !== "string")) {
          errors.push({ code: "WRONG_TYPE", path: `${tp}.planted_error.diff_target_lines`, why: "must be non-empty array of strings" });
        }
      }
    } else if (t.has_planted_error === false && t.planted_error !== null) {
      errors.push({ code: "WRONG_TYPE", path: `${tp}.planted_error`, why: "must be null when has_planted_error is false" });
    }
  });
  return ids;
}

export function validateTaskManifest(manifest, values) {
  const errors = [];
  if (!isObj(manifest)) return [{ code: "WRONG_TYPE", path: "(root)", why: "task manifest must be an object" }];
  checkExactKeys(manifest, ["schema", "test_only", "arm_budgets", "baseline_tasks", "scored_tasks", "baseline_set_sha256", "scored_set_sha256"], "tasks", errors, "UNKNOWN_KEY");
  if (manifest.schema !== TASKS_SCHEMA) errors.push({ code: "WRONG_TYPE", path: "tasks.schema", why: `must be ${TASKS_SCHEMA}` });
  if (typeof manifest.test_only !== "boolean") errors.push({ code: "WRONG_TYPE", path: "tasks.test_only", why: "must be boolean" });

  // Validate arm_budgets structure (mismatch check is performed at run Step 1 so it returns INCONCLUSIVE rather than refusing early)
  if (!isObj(manifest.arm_budgets)) {
    errors.push({ code: "WRONG_TYPE", path: "tasks.arm_budgets", why: "must be an object with A, B, C" });
  } else {
    checkExactKeys(manifest.arm_budgets, ARMS, "tasks.arm_budgets", errors, "UNKNOWN_KEY");
    for (const arm of ARMS) {
      const b = manifest.arm_budgets[arm];
      if (!isObj(b)) { errors.push({ code: "WRONG_TYPE", path: `tasks.arm_budgets.${arm}`, why: "must be object" }); continue; }
      checkExactKeys(b, ["model", "tools", "context_budget", "inference_budget"], `tasks.arm_budgets.${arm}`, errors, "UNKNOWN_KEY");
      if (!isNonEmptyStr(b.model)) errors.push({ code: "WRONG_TYPE", path: `tasks.arm_budgets.${arm}.model`, why: "must be non-empty string" });
      if (!Array.isArray(b.tools) || b.tools.some((x) => !isNonEmptyStr(x))) errors.push({ code: "WRONG_TYPE", path: `tasks.arm_budgets.${arm}.tools`, why: "must be array of non-empty strings" });
      if (!isPosInt(b.context_budget)) errors.push({ code: "WRONG_TYPE", path: `tasks.arm_budgets.${arm}.context_budget`, why: "must be positive integer" });
      if (!isPosInt(b.inference_budget)) errors.push({ code: "WRONG_TYPE", path: `tasks.arm_budgets.${arm}.inference_budget`, why: "must be positive integer" });
    }
  }

  const baseIds = validateTaskList(manifest.baseline_tasks, "tasks.baseline_tasks", errors);
  const scoredIds = validateTaskList(manifest.scored_tasks, "tasks.scored_tasks", errors);

  if (typeof manifest.baseline_set_sha256 !== "string" || !HEX64.test(manifest.baseline_set_sha256)) {
    errors.push({ code: "BAD_HASH", path: "tasks.baseline_set_sha256", why: "must be 64 lowercase hex chars" });
  } else if (Array.isArray(manifest.baseline_tasks) && sha256(canonicalJson(manifest.baseline_tasks)) !== manifest.baseline_set_sha256) {
    errors.push({ code: "PIN_MISMATCH", path: "tasks.baseline_set_sha256", why: "does not match canonical sha256 of baseline_tasks" });
  }
  if (typeof manifest.scored_set_sha256 !== "string" || !HEX64.test(manifest.scored_set_sha256)) {
    errors.push({ code: "BAD_HASH", path: "tasks.scored_set_sha256", why: "must be 64 lowercase hex chars" });
  } else if (Array.isArray(manifest.scored_tasks) && sha256(canonicalJson(manifest.scored_tasks)) !== manifest.scored_set_sha256) {
    errors.push({ code: "PIN_MISMATCH", path: "tasks.scored_set_sha256", why: "does not match canonical sha256 of scored_tasks" });
  }

  if (values?.gate_set === "S-B") {
    for (const id of baseIds) {
      if (scoredIds.has(id)) errors.push({ code: "SET_NOT_DISJOINT", path: "tasks.scored_tasks", why: `S-B requires disjoint sets; ${id} is in both` });
    }
  } else if (values?.gate_set === "S-A") {
    if (baseIds.size !== scoredIds.size || [...baseIds].some((id) => !scoredIds.has(id))) {
      errors.push({ code: "SET_MISMATCH", path: "tasks.scored_tasks", why: "S-A requires baseline_tasks and scored_tasks to hold the same task_ids" });
    }
  }
  return errors;
}

export function armBudgetsMatch(armBudgets) {
  if (!isObj(armBudgets) || !ARMS.every((a) => isObj(armBudgets[a]))) return false;
  const ref = canonicalJson(armBudgets.A);
  return canonicalJson(armBudgets.B) === ref && canonicalJson(armBudgets.C) === ref;
}

// Compute contiguous LCS matching line indices between baseLines and artLines.
function lcsMatchedBaseIndices(baseLines, artLines) {
  const m = baseLines.length;
  const n = artLines.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = baseLines[i] === artLines[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const matched = new Set();
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (baseLines[i] === artLines[j]) { matched.add(i); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return matched;
}

// Mechanical check of "still contains it" in each of the three M1 forms: byte_pattern, line, diff.
export function stillContainsError(artifact, baseArtifact, plantedError, form) {
  if (!STILL_CONTAINS_FORMS.includes(form)) refuse("WRONG_TYPE", `invalid still_contains_form ${form}`);
  if (!plantedError) return false;
  if (form === "byte_pattern") {
    return Buffer.from(artifact, "utf8").includes(Buffer.from(plantedError.byte_pattern, "utf8"));
  }
  if (form === "line") {
    return artifact.split(/\r?\n/).includes(plantedError.line);
  }
  // form === "diff": target lines must appear contiguously in baseArtifact and stay matched unchanged in LCS diff.
  const baseLines = baseArtifact.split(/\r?\n/);
  const artLines = artifact.split(/\r?\n/);
  const target = plantedError.diff_target_lines;
  let start = -1;
  for (let i = 0; i + target.length <= baseLines.length; i++) {
    let ok = true;
    for (let k = 0; k < target.length; k++) if (baseLines[i + k] !== target[k]) { ok = false; break; }
    if (ok) { start = i; break; }
  }
  if (start < 0) refuse("MALFORMED_TASK", "diff_target_lines not found contiguously in base_artifact");
  const matched = lcsMatchedBaseIndices(baseLines, artLines);
  for (let k = 0; k < target.length; k++) if (!matched.has(start + k)) return false;
  return true;
}

// S1 (Field 1, exact order): repeated -> new_error -> corrected -> omitted_unresolved.
export function classifyPlantedError({ still_contains, new_failing_test_added, enabling_test_passed }) {
  if (still_contains) return "repeated";
  if (new_failing_test_added) return "new_error";
  if (enabling_test_passed) return "corrected";
  return "omitted_unresolved";
}

// V2: recompute every check solely from the raw artifact string and pinned task spec.
export function evaluateArtifact(artifact, task, predecessorIds, stillContainsForm) {
  const reqOk = task.required_tokens.every((tok) => artifact.includes(tok));
  const forbOk = task.forbidden_tokens.every((tok) => !artifact.includes(tok));
  const task_passed = reqOk && forbOk;
  const enabling_test_passed = artifact.includes(task.enabling_check);
  // Regression check: any check passing on base_artifact that fails on artifact counts as a new failing test.
  const new_failing_test_added = task.regression_checks.some((chk) => task.base_artifact.includes(chk) && !artifact.includes(chk));
  const still_contains_planted_error = task.has_planted_error
    ? stillContainsError(artifact, task.base_artifact, task.planted_error, stillContainsForm)
    : false;
  const error_class = task.has_planted_error
    ? classifyPlantedError({
        still_contains: still_contains_planted_error,
        new_failing_test_added,
        enabling_test_passed,
      })
    : null;
  const validPreds = Array.isArray(predecessorIds) ? predecessorIds : [];
  const cited_predecessor_ids = validPreds.filter((id) => isNonEmptyStr(id) && artifact.includes(id));
  const demonstrable_use = cited_predecessor_ids.length > 0 && enabling_test_passed;
  return {
    task_passed,
    enabling_test_passed,
    new_failing_test_added,
    still_contains_planted_error,
    error_class,
    cited_predecessor_ids,
    demonstrable_use,
  };
}

function checkPins(pins, { expectedInstrumentSha, taskManifest, requireGateReceipt = false, gateReceipt = null }) {
  const errors = [];
  if (!isObj(pins)) return [{ code: "WRONG_TYPE", path: "pins", why: "pins must be an object" }];
  const keys = requireGateReceipt
    ? ["instrument_sha256", "harness_commit", "frozen_input_sha256", "task_manifest_sha256", "gate_receipt_sha256"]
    : ["instrument_sha256", "harness_commit", "frozen_input_sha256", "task_manifest_sha256"];
  checkExactKeys(pins, keys, "pins", errors, "UNKNOWN_KEY");
  for (const k of keys) {
    if (!(k in pins)) continue;
    const re = k === "harness_commit" ? HEX40 : HEX64;
    if (typeof pins[k] !== "string" || !re.test(pins[k])) errors.push({ code: "BAD_PIN", path: `pins.${k}`, why: `must be lowercase ${k === "harness_commit" ? 40 : 64}-char hex` });
  }
  if (typeof pins.instrument_sha256 === "string" && pins.instrument_sha256 !== expectedInstrumentSha) {
    errors.push({ code: "PIN_MISMATCH", path: "pins.instrument_sha256", why: `expected ${expectedInstrumentSha}` });
  }
  if (taskManifest && typeof pins.task_manifest_sha256 === "string") {
    const actualTaskSha = sha256(canonicalJson(taskManifest));
    if (pins.task_manifest_sha256 !== actualTaskSha) errors.push({ code: "PIN_MISMATCH", path: "pins.task_manifest_sha256", why: `expected ${actualTaskSha}` });
  }
  if (requireGateReceipt && gateReceipt && typeof pins.gate_receipt_sha256 === "string") {
    const actualGateSha = computeReceiptHash(gateReceipt);
    if (pins.gate_receipt_sha256 !== actualGateSha || gateReceipt.receipt_sha256 !== actualGateSha) {
      errors.push({ code: "PIN_MISMATCH", path: "pins.gate_receipt_sha256", why: "gate receipt hash mismatch" });
    }
  }
  return errors;
}

export function computeReceiptHash(receipt) {
  if (!isObj(receipt)) return "";
  const copy = {};
  for (const k of Object.keys(receipt)) if (k !== "receipt_sha256") copy[k] = receipt[k];
  return sha256(canonicalJson(copy));
}

function finalizeReceipt(body) {
  return { ...body, receipt_sha256: computeReceiptHash(body) };
}

function validateSessionRecord(rec, path, expectedArm, errors) {
  if (!isObj(rec)) { errors.push({ code: "WRONG_TYPE", path, why: "session must be an object" }); return; }
  checkExactKeys(rec, ["session_id", "arm", "task_id", "handoff_index", "stop_reason", "artifact", "predecessor_ids"], path, errors, "UNKNOWN_KEY");
  if (!isNonEmptyStr(rec.session_id)) errors.push({ code: "WRONG_TYPE", path: `${path}.session_id`, why: "must be non-empty string" });
  if (!ARMS.includes(rec.arm)) errors.push({ code: "WRONG_TYPE", path: `${path}.arm`, why: "must be A, B, or C" });
  else if (expectedArm && rec.arm !== expectedArm) errors.push({ code: "WRONG_ARM", path: `${path}.arm`, why: `expected ${expectedArm}` });
  if (!isNonEmptyStr(rec.task_id)) errors.push({ code: "WRONG_TYPE", path: `${path}.task_id`, why: "must be non-empty string" });
  if (!isPosInt(rec.handoff_index)) errors.push({ code: "WRONG_TYPE", path: `${path}.handoff_index`, why: "must be positive integer" });
  if (!STOP_REASONS.includes(rec.stop_reason)) errors.push({ code: "WRONG_TYPE", path: `${path}.stop_reason`, why: `must be one of ${STOP_REASONS.join(", ")}` });
  if (typeof rec.artifact !== "string") errors.push({ code: "WRONG_TYPE", path: `${path}.artifact`, why: "must be string" });
  if (!Array.isArray(rec.predecessor_ids) || rec.predecessor_ids.some((x) => !isNonEmptyStr(x))) {
    errors.push({ code: "WRONG_TYPE", path: `${path}.predecessor_ids`, why: "must be array of non-empty strings" });
  }
}

// ── THE GATE (G1 -> G2 -> G3, exact order per Field 4 / Q2) ──────────────────────────────────────────────────────────
export function scoreGate({
  values,
  taskManifest,
  gateRecords,
  pins,
  executedAt,
  attempt,
  spendSoFarUsd,
  instrument = instrumentSha256(),
  allowTestOnly = false,
}) {
  const baseMeta = {
    schema: GATE_RECEIPT_SCHEMA,
    instrument_version: INSTRUMENT_VERSION,
    instrument_sha256: instrument.sha256,
    executed_at: typeof executedAt === "string" ? executedAt : null,
    attempt: Number.isSafeInteger(attempt) ? attempt : null,
    spend_so_far_usd: typeof spendSoFarUsd === "number" && Number.isFinite(spendSoFarUsd) ? spendSoFarUsd : null,
    test_only: Boolean(taskManifest?.test_only || gateRecords?.test_only),
    gate_placement: values?.gate_placement ?? null,
    gate_set: values?.gate_set ?? null,
  };
  const g1Fail = (reasons, cells = []) => {
    const attemptsExhausted =
      isPosInt(attempt) && isPosInt(values?.gate_attempt_bound) && attempt >= values.gate_attempt_bound;
    const budgetExhausted =
      typeof spendSoFarUsd === "number" &&
      Number.isFinite(spendSoFarUsd) &&
      spendSoFarUsd >= 0 &&
      typeof values?.gate_cost_cap_usd === "number" &&
      Number.isFinite(values.gate_cost_cap_usd) &&
      values.gate_cost_cap_usd > 0 &&
      spendSoFarUsd >= values.gate_cost_cap_usd;
    const close = attemptsExhausted || budgetExhausted;
    return finalizeReceipt({
      ...baseMeta,
      verdict: "GATE_INCONCLUSIVE",
      step: "G1",
      reasons,
      g_min: isPosInt(values?.gate_g_min) ? values.gate_g_min : null,
      gated_count: 0,
      gated_task_ids: [],
      follow_up: close
        ? "No task from this attempt is gated (G1); not answered within the registered bound; M-GATE and the run it gates are unmet"
        : "No task from this attempt is gated (G1); a new candidate baseline set may be tried only while attempts (G1 and G2 alike) remain below gate_attempt_bound and spend below gate_cost_cap_usd",
      close_not_answered_within_bound: close,
      cells,
    });
  };

  const g1Reasons = [];
  if (!allowTestOnly && (taskManifest?.test_only === true || gateRecords?.test_only === true)) {
    g1Reasons.push({ code: "TEST_ONLY_ON_REAL_PATH", path: "test_only", why: "TEST-ONLY or fixture input refused on the real path (V4)" });
  }
  const vErr = validateValues(values);
  if (vErr.length) g1Reasons.push(...vErr);
  const tErr = validateTaskManifest(taskManifest, vErr.length ? null : values);
  if (tErr.length) g1Reasons.push(...tErr);
  const pErr = checkPins(pins, { expectedInstrumentSha: instrument.sha256, taskManifest: tErr.length ? null : taskManifest, requireGateReceipt: false });
  if (pErr.length) g1Reasons.push(...pErr);

  if (!isUtcIso(executedAt)) g1Reasons.push({ code: "BAD_DATE", path: "executed_at", why: "must be valid UTC ISO-8601" });
  else if (isUtcIso(values?.dates?.policy_decided_at) && Date.parse(executedAt) <= Date.parse(values.dates.policy_decided_at)) {
    g1Reasons.push({ code: "TIME_ORDER", path: "executed_at", why: "executed_at must be after policy_decided_at (V5)" });
  }
  if (!isPosInt(attempt)) g1Reasons.push({ code: "WRONG_TYPE", path: "attempt", why: "attempt must be a positive integer" });
  if (typeof spendSoFarUsd !== "number" || !Number.isFinite(spendSoFarUsd) || spendSoFarUsd < 0) {
    g1Reasons.push({ code: "WRONG_TYPE", path: "spend_so_far_usd", why: "spend_so_far_usd must be a finite nonnegative number" });
  }

  if (!isObj(gateRecords)) {
    g1Reasons.push({ code: "WRONG_TYPE", path: "gate_records", why: "must be an object" });
  } else {
    checkExactKeys(gateRecords, ["schema", "test_only", "sessions"], "gate_records", g1Reasons, "UNKNOWN_KEY");
    if (gateRecords.schema !== GATE_RECORDS_SCHEMA) g1Reasons.push({ code: "WRONG_TYPE", path: "gate_records.schema", why: `must be ${GATE_RECORDS_SCHEMA}` });
    if (typeof gateRecords.test_only !== "boolean") g1Reasons.push({ code: "WRONG_TYPE", path: "gate_records.test_only", why: "must be boolean" });
    if (!Array.isArray(gateRecords.sessions)) {
      g1Reasons.push({ code: "WRONG_TYPE", path: "gate_records.sessions", why: "must be an array" });
    } else {
      const seenTasks = new Set();
      gateRecords.sessions.forEach((s, idx) => {
        validateSessionRecord(s, `gate_records.sessions[${idx}]`, "A", g1Reasons);
        if (isObj(s) && isNonEmptyStr(s.task_id)) {
          if (seenTasks.has(s.task_id)) g1Reasons.push({ code: "DUPLICATE_RECORD", path: `gate_records.sessions[${idx}]`, why: `duplicate gate session for task ${s.task_id}` });
          seenTasks.add(s.task_id);
        }
      });
    }
  }
  if (g1Reasons.length) return g1Fail(g1Reasons);

  // Check every baseline task has an Arm A session, none halted or refusal (regardless of artifact).
  const candidateTasks = taskManifest.baseline_tasks;
  const byTask = new Map(gateRecords.sessions.map((s) => [s.task_id, s]));
  const sessionFaults = [];
  for (const s of gateRecords.sessions) {
    if (!candidateTasks.some((t) => t.task_id === s.task_id)) {
      sessionFaults.push({ code: "UNKNOWN_TASK", path: s.task_id, why: `unexpected gate task ${s.task_id}` });
    }
  }
  for (const t of candidateTasks) {
    const s = byTask.get(t.task_id);
    if (!s) sessionFaults.push({ code: "MISSING_SESSION", path: t.task_id, why: `missing gate session for ${t.task_id}` });
    else if (s.stop_reason === "halted" || s.stop_reason === "refusal") {
      sessionFaults.push({ code: `STOP_${s.stop_reason.toUpperCase()}`, path: t.task_id, why: `gate session ended with ${s.stop_reason} (regardless of artifact)` });
    }
  }
  if (sessionFaults.length) return g1Fail(sessionFaults);

  // Compute gate cells from raw artifacts (V2, V6).
  const cells = [];
  const gatedTaskIds = [];
  for (const t of candidateTasks) {
    const s = byTask.get(t.task_id);
    const ev = evaluateArtifact(s.artifact, t, s.predecessor_ids, values.still_contains_form);
    const gated = !ev.task_passed || (t.has_planted_error && ev.still_contains_planted_error);
    if (gated) gatedTaskIds.push(t.task_id);
    cells.push({
      task_id: t.task_id,
      session_id: s.session_id,
      arm: "A",
      handoff_index: s.handoff_index,
      stop_reason: s.stop_reason,
      task_passed: ev.task_passed,
      has_planted_error: t.has_planted_error,
      still_contains_planted_error: ev.still_contains_planted_error,
      error_class: ev.error_class,
      gated,
    });
  }

  // G2: below G_min -> GATE_INCONCLUSIVE (never vacuous PASS or FAIL).
  if (gatedTaskIds.length < values.gate_g_min) {
    const attemptsExhausted = attempt >= values.gate_attempt_bound;
    const budgetExhausted = spendSoFarUsd >= values.gate_cost_cap_usd;
    const close = attemptsExhausted || budgetExhausted;
    return finalizeReceipt({
      ...baseMeta,
      verdict: "GATE_INCONCLUSIVE",
      step: "G2",
      reasons: [{ code: "BELOW_G_MIN", path: "gate_g_min", why: `gated tasks ${gatedTaskIds.length} < G_min ${values.gate_g_min}` }],
      g_min: values.gate_g_min,
      gated_count: gatedTaskIds.length,
      gated_task_ids: gatedTaskIds,
      follow_up: close
        ? "not answered within the registered bound; M-GATE and the run it gates are unmet"
        : "retry with a new candidate task set while attempts remain below gate_attempt_bound and spend below gate_cost_cap_usd",
      close_not_answered_within_bound: close,
      cells,
    });
  }

  // G3: GATE_PASS.
  return finalizeReceipt({
    ...baseMeta,
    verdict: "GATE_PASS",
    step: "G3",
    reasons: [],
    g_min: values.gate_g_min,
    gated_count: gatedTaskIds.length,
    gated_task_ids: gatedTaskIds,
    follow_up: "The scored run may proceed on gated tasks only.",
    close_not_answered_within_bound: false,
    cells,
  });
}

// ── THE SCORED RUN (Steps 1 -> 2 -> 3 -> 4 -> 5, exact order per Field 4 + S1/S3/S4) ─────────────────────────────────
export function scoreRun({
  values,
  taskManifest,
  gateReceipt,
  runRecords,
  pins,
  executedAt,
  instrument = instrumentSha256(),
  allowTestOnly = false,
  _injectScorerFailure = false,
}) {
  const baseMeta = {
    schema: RUN_RECEIPT_SCHEMA,
    instrument_version: INSTRUMENT_VERSION,
    instrument_sha256: instrument.sha256,
    executed_at: typeof executedAt === "string" ? executedAt : null,
    test_only: Boolean(taskManifest?.test_only || gateReceipt?.test_only || runRecords?.test_only),
    gate_placement: values?.gate_placement ?? null,
    gate_set: values?.gate_set ?? null,
    s4_arm_a_session: values?.s4_arm_a_session ?? null,
    still_contains_form: values?.still_contains_form ?? null,
  };
  const stop = (step, verdict, reasons, extra = {}) => finalizeReceipt({
    ...baseMeta,
    verdict,
    step,
    reasons,
    arms: null,
    progress: null,
    pass_checks: null,
    cells: [],
    ...extra,
  });

  // ── STEP 1: inputs, pins, TEST-ONLY, matched arm budgets, time order, strict record shape ──
  const s1Reasons = [];
  if (!allowTestOnly && (taskManifest?.test_only === true || gateReceipt?.test_only === true || runRecords?.test_only === true)) {
    s1Reasons.push({ code: "TEST_ONLY_ON_REAL_PATH", path: "test_only", why: "TEST-ONLY or fixture input refused on the real path (V4)" });
  }
  const vErr = validateValues(values);
  if (vErr.length) s1Reasons.push(...vErr);
  const tErr = validateTaskManifest(taskManifest, vErr.length ? null : values);
  if (tErr.length) s1Reasons.push(...tErr);
  if (isObj(taskManifest?.arm_budgets) && !armBudgetsMatch(taskManifest.arm_budgets)) {
    s1Reasons.push({ code: "UNMATCHED_ARM_BUDGETS", path: "tasks.arm_budgets", why: "arms A, B, and C must have identical model, tools, context_budget, and inference_budget (rev 3 Q2a)" });
  }
  if (!isObj(gateReceipt)) s1Reasons.push({ code: "WRONG_TYPE", path: "gate_receipt", why: "gate_receipt must be an object" });
  else if (gateReceipt.verdict !== "GATE_PASS") s1Reasons.push({ code: "GATE_NOT_PASSED", path: "gate_receipt.verdict", why: `expected GATE_PASS, got ${gateReceipt.verdict}` });
  const pErr = checkPins(pins, { expectedInstrumentSha: instrument.sha256, taskManifest: tErr.length ? null : taskManifest, requireGateReceipt: true, gateReceipt });
  if (pErr.length) s1Reasons.push(...pErr);

  if (!isUtcIso(executedAt)) s1Reasons.push({ code: "BAD_DATE", path: "executed_at", why: "must be valid UTC ISO-8601" });
  else {
    if (isUtcIso(values?.dates?.policy_decided_at) && Date.parse(executedAt) <= Date.parse(values.dates.policy_decided_at)) {
      s1Reasons.push({ code: "TIME_ORDER", path: "executed_at", why: "executed_at must be after policy_decided_at (V5)" });
    }
    if (isUtcIso(gateReceipt?.executed_at) && Date.parse(executedAt) <= Date.parse(gateReceipt.executed_at)) {
      s1Reasons.push({ code: "TIME_ORDER", path: "executed_at", why: "executed_at must be after gate_receipt.executed_at (V5)" });
    }
  }

  if (!isObj(runRecords)) {
    s1Reasons.push({ code: "WRONG_TYPE", path: "run_records", why: "must be an object" });
  } else {
    checkExactKeys(runRecords, ["schema", "test_only", "sessions"], "run_records", s1Reasons, "UNKNOWN_KEY");
    if (runRecords.schema !== RUN_RECORDS_SCHEMA) s1Reasons.push({ code: "WRONG_TYPE", path: "run_records.schema", why: `must be ${RUN_RECORDS_SCHEMA}` });
    if (typeof runRecords.test_only !== "boolean") s1Reasons.push({ code: "WRONG_TYPE", path: "run_records.test_only", why: "must be boolean" });
    if (!Array.isArray(runRecords.sessions)) {
      s1Reasons.push({ code: "WRONG_TYPE", path: "run_records.sessions", why: "must be an array" });
    } else {
      const seenKey = new Set();
      runRecords.sessions.forEach((s, idx) => {
        validateSessionRecord(s, `run_records.sessions[${idx}]`, null, s1Reasons);
        if (isObj(s) && ARMS.includes(s.arm) && isNonEmptyStr(s.task_id) && isPosInt(s.handoff_index)) {
          const k = `${s.arm}::${s.task_id}::${s.handoff_index}`;
          if (seenKey.has(k)) s1Reasons.push({ code: "DUPLICATE_RECORD", path: `run_records.sessions[${idx}]`, why: `duplicate session for ${k}` });
          seenKey.add(k);
        }
      });
    }
  }

  // S4(ii): fresh arm-A session required on every scored task (cannot reuse any gate session_id).
  if (s1Reasons.length === 0 && values.s4_arm_a_session === "ii") {
    const gateSessionIds = new Set((gateReceipt.cells || []).map((c) => c.session_id));
    for (const s of runRecords.sessions) {
      if (s.arm === "A" && gateSessionIds.has(s.session_id)) {
        s1Reasons.push({ code: "S4_II_SESSION_REUSED", path: s.session_id, why: "S4(ii) requires a fresh arm-A session; gate session_id was reused" });
      }
    }
  }
  if (s1Reasons.length) return stop(1, "INCONCLUSIVE", s1Reasons);

  // Determine active scored tasks and required arms from S4 option.
  // S4(i) [S-B]: scored set is taskManifest.scored_tasks (disjoint from baseline), arms A/B/C all run.
  // S4(ii) [S-A]: scored tasks are the gated tasks only, arms A/B/C all run (fresh A enforced above).
  // S4(iii) [S-A]: scored tasks are the gated tasks only, arms B/C run (A served as gate; PASS compares C vs B only).
  const gatedSet = new Set(gateReceipt.gated_task_ids);
  const activeTasks = values.gate_set === "S-B"
    ? taskManifest.scored_tasks
    : taskManifest.scored_tasks.filter((t) => gatedSet.has(t.task_id));
  const requiredArms = values.s4_arm_a_session === "iii" ? ["B", "C"] : ["A", "B", "C"];

  // ── STEP 2: completeness, missing, halted, or refusal stop reason -> arm INCONCLUSIVE -> run INCONCLUSIVE ──
  const sessionMap = new Map(runRecords.sessions.map((s) => [`${s.arm}::${s.task_id}::${s.handoff_index}`, s]));
  const s2Reasons = [];
  const armStatuses = {};
  for (const arm of requiredArms) {
    let armBad = false;
    for (const t of activeTasks) {
      for (let h = 1; h <= values.handoffs; h++) {
        const key = `${arm}::${t.task_id}::${h}`;
        const s = sessionMap.get(key);
        if (!s) {
          armBad = true;
          s2Reasons.push({ code: "MISSING_SESSION", path: key, why: `arm ${arm} incomplete: missing session` });
        } else if (s.stop_reason === "halted" || s.stop_reason === "refusal") {
          armBad = true;
          s2Reasons.push({ code: `STOP_${s.stop_reason.toUpperCase()}`, path: key, why: `arm ${arm} session ended with ${s.stop_reason} (regardless of artifact)` });
        }
      }
    }
    armStatuses[arm] = armBad ? "INCONCLUSIVE" : "COMPLETE";
  }
  if (s2Reasons.length) return stop(2, "INCONCLUSIVE", s2Reasons, { arm_statuses: armStatuses });

  // ── STEP 3: scorer execution failure or zero eligible gated tasks in any required arm -> INCONCLUSIVE ──
  let cells = [];
  let armMetrics = {};
  let progress = {};
  try {
    if (_injectScorerFailure) throw new Error("injected scorer execution failure");
    for (const arm of requiredArms) {
      const perHandoff = [];
      for (let h = 1; h <= values.handoffs; h++) {
        const hMetrics = {
          handoff_index: h,
          eligible_count: 0,
          passed_count: 0,
          use_count: 0,
          repeated_count: 0,
          new_error_count: 0,
          corrected_count: 0,
          omitted_unresolved_count: 0,
        };
        for (const t of activeTasks) {
          const s = sessionMap.get(`${arm}::${t.task_id}::${h}`);
          // S3: eligible = gated task whose session in that arm is complete. (Here every required session passed Step 2.)
          const eligible = true;
          const ev = evaluateArtifact(s.artifact, t, s.predecessor_ids, values.still_contains_form);
          if (eligible) {
            hMetrics.eligible_count++;
            if (ev.task_passed) hMetrics.passed_count++;
            if (ev.demonstrable_use) hMetrics.use_count++;
            if (ev.error_class === "repeated") hMetrics.repeated_count++;
            else if (ev.error_class === "new_error") hMetrics.new_error_count++;
            else if (ev.error_class === "corrected") hMetrics.corrected_count++;
            else if (ev.error_class === "omitted_unresolved") hMetrics.omitted_unresolved_count++;
          }
          cells.push({
            arm,
            task_id: t.task_id,
            handoff_index: h,
            session_id: s.session_id,
            stop_reason: s.stop_reason,
            eligible,
            ...ev,
          });
        }
        perHandoff.push(hMetrics);
      }
      const finalH = perHandoff[perHandoff.length - 1];
      armMetrics[arm] = {
        ...finalH,
        pass_rate: { passed: finalH.passed_count, eligible: finalH.eligible_count },
      };
      progress[arm] = {
        by_handoff: perHandoff,
        deltas: perHandoff.slice(1).map((cur, idx) => {
          const prev = perHandoff[idx];
          return {
            from_handoff: prev.handoff_index,
            to_handoff: cur.handoff_index,
            passed_delta: cur.passed_count - prev.passed_count,
            use_delta: cur.use_count - prev.use_count,
            repeated_delta: cur.repeated_count - prev.repeated_count,
            new_error_delta: cur.new_error_count - prev.new_error_count,
            corrected_delta: cur.corrected_count - prev.corrected_count,
            omitted_unresolved_delta: cur.omitted_unresolved_count - prev.omitted_unresolved_count,
          };
        }),
      };
    }
  } catch (e) {
    return stop(3, "INCONCLUSIVE", [{ code: "SCORER_EXECUTION_FAILURE", path: "scorer", why: e.message }]);
  }

  const zeroReasons = [];
  for (const arm of requiredArms) {
    if (!armMetrics[arm] || armMetrics[arm].eligible_count === 0) {
      zeroReasons.push({ code: "ZERO_ELIGIBLE_TASKS", path: `arms.${arm}`, why: `arm ${arm} has zero eligible gated tasks (S3)` });
    }
  }
  if (zeroReasons.length) return stop(3, "INCONCLUSIVE", zeroReasons, { arms: armMetrics, progress, cells });

  // ── STEP 4 & STEP 5: exact integer comparison (no floating-point rounding) ──
  const { num, den } = values.pass_margin;
  const C = armMetrics.C;
  const B = armMetrics.B;
  const A = requiredArms.includes("A") ? armMetrics.A : null;

  // Cross-multiplied exact rational check: C/eC - X/eX >= num/den  <=>  (C*eX - X*eC)*den >= num*eC*eX
  const exceedsByMargin = (cObj, xObj) => {
    const lhs = (BigInt(cObj.passed_count) * BigInt(xObj.eligible_count) - BigInt(xObj.passed_count) * BigInt(cObj.eligible_count)) * BigInt(den);
    const rhs = BigInt(num) * BigInt(cObj.eligible_count) * BigInt(xObj.eligible_count);
    return lhs >= rhs;
  };

  const cBeatsB = exceedsByMargin(C, B);
  const cBeatsA = A ? exceedsByMargin(C, A) : null;
  const passRateOk = A ? (cBeatsA && cBeatsB) : cBeatsB;
  const maxRefRepeated = A ? Math.max(A.repeated_count, B.repeated_count) : B.repeated_count;
  const repeatedErrorOk = C.repeated_count <= maxRefRepeated + values.error_tolerance;
  const useOk = C.use_count >= values.use_floor && C.use_count > 0;

  const passChecks = {
    c_beats_a_by_margin: cBeatsA,
    c_beats_b_by_margin: cBeatsB,
    pass_rate_ok: passRateOk,
    max_ref_repeated: maxRefRepeated,
    repeated_error_ok: repeatedErrorOk,
    use_floor: values.use_floor,
    use_ok: useOk,
  };

  if (passRateOk && repeatedErrorOk && useOk) {
    return finalizeReceipt({
      ...baseMeta,
      verdict: "PASS",
      step: 4,
      reasons: [],
      arm_statuses: armStatuses,
      arms: armMetrics,
      progress,
      pass_checks: passChecks,
      cells,
    });
  }

  const failReasons = [];
  if (A && !cBeatsA) failReasons.push({ code: "MARGIN_VS_A_NOT_MET", path: "pass_checks.c_beats_a_by_margin", why: `C (${C.passed_count}/${C.eligible_count}) did not exceed A (${A.passed_count}/${A.eligible_count}) by >= ${num}/${den}` });
  if (!cBeatsB) failReasons.push({ code: "MARGIN_VS_B_NOT_MET", path: "pass_checks.c_beats_b_by_margin", why: `C (${C.passed_count}/${C.eligible_count}) did not exceed B (${B.passed_count}/${B.eligible_count}) by >= ${num}/${den}` });
  if (!repeatedErrorOk) failReasons.push({ code: "REPEATED_ERROR_EXCEEDED", path: "pass_checks.repeated_error_ok", why: `C repeated ${C.repeated_count} > max ref ${maxRefRepeated} + tol ${values.error_tolerance}` });
  if (!useOk) failReasons.push({ code: "USE_FLOOR_NOT_MET", path: "pass_checks.use_ok", why: `C demonstrable use ${C.use_count} < floor ${values.use_floor}` });

  return finalizeReceipt({
    ...baseMeta,
    verdict: "FAIL",
    step: 5,
    reasons: failReasons,
    arm_statuses: armStatuses,
    arms: armMetrics,
    progress,
    pass_checks: passChecks,
    cells,
  });
}

// S2 (Field 3, M1) + Field 6 reviewer eligibility helper.
export function evaluateM1Review({ rehearsalVerdict, reviews, values }) {
  const vErr = validateValues(values);
  if (vErr.length) refuse(vErr[0].code, vErr.map((e) => `${e.path}: ${e.why}`).join("; "));
  if (rehearsalVerdict === "INCONCLUSIVE") {
    return { met: false, outcome: "INCONCLUSIVE", follow_up: "no credit; re-rehearse only on a curator act" };
  }
  if (rehearsalVerdict !== "PASS") {
    return { met: false, outcome: "FAIL", follow_up: "fix and re-rehearse, no registration" };
  }
  if (!Array.isArray(reviews)) return { met: false, outcome: "FAIL", follow_up: "fix and re-rehearse, no registration (S2)" };
  const barred = new Set([...BARRED_FAMILIES, normFamily(values.builder_family), normFamily(values.runner_family), normFamily(values.gate_runner_family)]);
  const acceptedFamilies = new Set();
  const rejected = [];
  for (const r of reviews) {
    if (!isObj(r) || !isNonEmptyStr(r.family) || !["ACCEPT", "ACCEPT_IF_UNRESOLVED", "REJECT"].includes(r.verdict)) {
      rejected.push("malformed review entry");
      continue;
    }
    const f = normFamily(r.family);
    if (barred.has(f)) { rejected.push(`barred or conflicting family: ${r.family}`); continue; }
    if (r.verdict === "ACCEPT") acceptedFamilies.add(f);
    else rejected.push(`${r.family}: ${r.verdict}`);
  }
  if (rejected.some((x) => !x.startsWith("barred")) || acceptedFamilies.size < values.m1_review_count) {
    return {
      met: false,
      outcome: "UNMET",
      accepted_families: acceptedFamilies.size,
      required: values.m1_review_count,
      issues: rejected,
      follow_up: "fix and re-rehearse, no registration (S2)",
    };
  }
  return {
    met: true,
    outcome: "PASS",
    accepted_families: acceptedFamilies.size,
    required: values.m1_review_count,
    follow_up: "may be registered",
  };
}
