// Hand-over Run 2 (consumer study): the run config. Claude Duet (Anthropic, Claude), round 30 item 8A.
// curator-prompted; initiated by xz. Draft for curator review; it registers nothing and chooses no value.
//
// Every value milestone 3 leaves to the curator is a REQUIRED key with NO default (rule 13 V7). A missing, null, unknown
// or malformed key refuses the run before anything is built. The config is read only through parseStrictJson (V8:
// duplicate keys, __proto__ and trailing data are refused).
import { capFor, capProblems } from "../../../scripts/inheritance-001/lib/caps.mjs";
import { familyOfModelId } from "../../../scripts/inheritance-001/lib/identity.mjs";
import { parseStrictJson, parseStrictUtcMs } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";

export const RUN2_CONFIG_SCHEMA = "handover-run2-config/0.1-draft";
export const RUN2_CONFIG_KEYS = Object.freeze([
  "schema", "study_id", "run_id", "harness_commit", "policy_decided_at", "pairing_seed", "timeout_ms",
  "record_source", "record_bar", "records_budget_tokens",
  "consumer_families", "task_source", "held_out_exclusions", "blocks_per_family",
  "caps", "base_reasoning_tokens", "control_matching",
  "price_sheet", "input_token_rule", "prior_billed", "ceilings",
  "contrast", "refusal_handling", "truncation_handling", "halt",
]);
// The closed choice lists. A choice is a kind of rule, not a value: the numbers inside each rule stay the curator's.
export const RECORD_SOURCE_KINDS = Object.freeze(["run1-folder"]); // "fresh" (new producer calls) is not built: refused
export const RECORD_BAR_KINDS = Object.freeze(["verified-only", "family-beat-baseline-in-run1", "min-verified-per-family"]);
export const CONTROL_MATCHING = Object.freeze(["context-diff-plus-amortized-curation", "context-diff-only"]);
export const CONTRAST_TESTS = Object.freeze(["exact-sign-one-sided", "difference-at-least"]);
export const CONTRAST_COMBINE = Object.freeze(["every-family", "at-least-k-families"]);
export const REFUSAL_RULES = Object.freeze(["count-as-unsolved", "drop-block", "drop-block-inconclusive-over"]);
export const TRUNCATION_RULES = Object.freeze(["count-as-unsolved", "grade-as-is"]);
export const TASK_SOURCE_KINDS = Object.freeze(["sealed-file", "test-only-generated"]);
export const CONSUMER_FAMILY_KEYS = Object.freeze(["family", "model_id", "provider", "controls"]);

const HEX40 = /^[0-9a-f]{40}$/, HEX64 = /^[0-9a-f]{64}$/;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const num = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;
const posInt = (x) => Number.isInteger(x) && x >= 1;
const oneLine = (x) => typeof x === "string" && x.trim() !== "" && !/[\r\n]/.test(x);
function exactKeys(obj, keys, label, e) {
  if (!isObj(obj)) { e.push(`${label} must be an object`); return false; }
  for (const k of Object.keys(obj)) if (!keys.includes(k)) e.push(`unknown ${label} key ${k}`);
  for (const k of keys) if (obj[k] === undefined || obj[k] === null) e.push(`missing ${label}.${k} (no default)`);
  return true;
}

export function validateRun2Config(cfg) {
  const e = [];
  if (!isObj(cfg)) return ["run config must be an object"];
  for (const k of Object.keys(cfg)) if (!RUN2_CONFIG_KEYS.includes(k)) e.push(`unknown run config key ${k}`);
  for (const k of RUN2_CONFIG_KEYS) if (cfg[k] === undefined || cfg[k] === null) e.push(`missing run config "${k}" (no default)`);
  if (e.length) return e;
  if (cfg.schema !== RUN2_CONFIG_SCHEMA) e.push(`schema must be ${RUN2_CONFIG_SCHEMA}`);
  for (const k of ["study_id", "run_id", "pairing_seed"]) if (!oneLine(cfg[k])) e.push(`${k} must be a one-line string`);
  if (!HEX40.test(cfg.harness_commit)) e.push("harness_commit must be a 40-hex commit");
  try { parseStrictUtcMs(cfg.policy_decided_at, "policy_decided_at"); } catch (err) { e.push(String(err.message)); }
  if (!posInt(cfg.timeout_ms)) e.push("timeout_ms must be a positive integer");

  // Record source: Run 1's run folder, every file pinned by sha256 (V1).
  const rs = cfg.record_source;
  if (exactKeys(rs, ["kind", "run_id", "raw_run_sha256", "call_log_sha256", "evaluation_sha256", "receipt_sha256", "task_manifest_sha256"], "record_source", e)) {
    if (!RECORD_SOURCE_KINDS.includes(rs.kind)) e.push(`record_source.kind ${JSON.stringify(rs.kind)} is not built (only ${RECORD_SOURCE_KINDS.join(", ")}); a fresh record source is refused`);
    if (!oneLine(rs.run_id)) e.push("record_source.run_id must be a one-line string");
    for (const k of ["raw_run_sha256", "call_log_sha256", "evaluation_sha256", "receipt_sha256", "task_manifest_sha256"]) if (!HEX64.test(rs[k])) e.push(`record_source.${k} must be 64-hex`);
  }
  // The per-family bar Run 1's records must clear before any consumer sees them.
  const rb = cfg.record_bar;
  if (isObj(rb)) {
    if (!RECORD_BAR_KINDS.includes(rb.kind)) e.push(`record_bar.kind must be one of ${RECORD_BAR_KINDS.join(", ")}`);
    const want = rb.kind === "min-verified-per-family" ? ["kind", "min_verified"] : ["kind"];
    exactKeys(rb, want, "record_bar", e);
    if (rb.kind === "min-verified-per-family" && !posInt(rb.min_verified)) e.push("record_bar.min_verified must be a positive integer");
  } else e.push("record_bar must be an object");
  if (!posInt(cfg.records_budget_tokens)) e.push("records_budget_tokens must be a positive integer");

  // Consumer families: each a boundable model (caps.mjs), each its own family, no default list.
  if (!Array.isArray(cfg.consumer_families) || cfg.consumer_families.length < 1) e.push("consumer_families must list at least one family");
  else {
    const seen = new Set();
    for (const f of cfg.consumer_families) {
      if (!exactKeys(f, CONSUMER_FAMILY_KEYS, "consumer_families[]", e)) continue;
      const fam = familyOfModelId(f.model_id);
      if (!fam) e.push(`consumer ${f.model_id}: unknown model family`);
      if (f.family !== f.model_id) e.push(`consumer_families[].family must equal its model_id (${f.model_id})`);
      if (seen.has(fam)) e.push(`two consumers from one family ${fam}`);
      seen.add(fam);
      for (const p of capProblems({ model_id: f.model_id, provider: f.provider, controls: f.controls })) e.push(`PRE-REGISTRATION NO-GO: ${p}`);
      const c = capFor(f.model_id);
      // As Run 1: a cap that is documented NOT to bound thought tokens is refused; DeepSeek (null) passes only with thinking
      // disabled, which capProblems checks against caps.mjs controls.
      if (c && c.cap_includes_reasoning === false) e.push(`PRE-REGISTRATION NO-GO: ${f.model_id} cap does not bound thought tokens`);
      if (!posInt(cfg.caps?.[f.model_id])) e.push(`caps["${f.model_id}"] must be a positive integer (no default)`);
      const p = cfg.price_sheet?.prices?.[f.model_id];
      if (!isObj(p) || !num(p.in_per_m) || !num(p.out_per_m)) e.push(`price_sheet.prices["${f.model_id}"] must be {in_per_m, out_per_m}`);
      const r = cfg.input_token_rule?.[f.model_id];
      if (!isObj(r) || !(num(r.chars_per_token) && r.chars_per_token > 0) || !(num(r.scale) && r.scale > 0)) e.push(`input_token_rule["${f.model_id}"] must be {chars_per_token, scale}`);
    }
    if (isObj(cfg.caps)) for (const k of Object.keys(cfg.caps)) if (!cfg.consumer_families.some((f) => f?.model_id === k)) e.push(`caps names ${k}, which is not a consumer`);
  }
  if (!isObj(cfg.caps)) e.push("caps must be an object {model_id: tokens}");

  // Held-out tasks: where they come from and what they must not be (V3 binds them by a manifest hash).
  const ts = cfg.task_source;
  if (exactKeys(ts, ["kind", "tasks_sha256", "manifest_sha256"], "task_source", e)) {
    if (!TASK_SOURCE_KINDS.includes(ts.kind)) e.push(`task_source.kind must be one of ${TASK_SOURCE_KINDS.join(", ")}`);
    if (!HEX64.test(ts.tasks_sha256)) e.push("task_source.tasks_sha256 must be 64-hex");
    if (!HEX64.test(ts.manifest_sha256)) e.push("task_source.manifest_sha256 must be 64-hex");
  }
  const hx = cfg.held_out_exclusions;
  if (exactKeys(hx, ["source", "task_ids", "sealed_commitments", "op_sets"], "held_out_exclusions", e)) {
    if (!oneLine(hx.source)) e.push("held_out_exclusions.source must say where the excluded tasks come from (one line)");
    for (const k of ["task_ids", "sealed_commitments", "op_sets"]) {
      if (!Array.isArray(hx[k]) || hx[k].some((x) => !oneLine(x))) e.push(`held_out_exclusions.${k} must be an array of strings (an empty array is a stated value, not a default)`);
    }
    if (Array.isArray(hx.sealed_commitments) && hx.sealed_commitments.some((x) => !HEX64.test(x))) e.push("held_out_exclusions.sealed_commitments must be 64-hex");
  }
  if (!posInt(cfg.blocks_per_family)) e.push("blocks_per_family must be a positive integer");
  if (!posInt(cfg.base_reasoning_tokens)) e.push("base_reasoning_tokens must be a positive integer");
  if (!CONTROL_MATCHING.includes(cfg.control_matching)) e.push(`control_matching must be one of ${CONTROL_MATCHING.join(", ")}`);

  const ps = cfg.price_sheet;
  if (!isObj(ps) || !oneLine(ps.sheet_id) || !isObj(ps.prices) || !Array.isArray(ps.non_token_fees)) e.push("price_sheet must be {sheet_id, prices, non_token_fees: [{name, usd}]}");
  else for (const f of ps.non_token_fees) if (!isObj(f) || typeof f.name !== "string" || !num(f.usd)) e.push("non_token_fees entries must be {name, usd}");
  const pb = cfg.prior_billed;
  if (!isObj(pb) || !num(pb.input_tokens) || !num(pb.output_tokens) || !num(pb.usd)) e.push("prior_billed must be {input_tokens, output_tokens, usd}");
  const c = cfg.ceilings;
  if (exactKeys(c, ["input_tokens", "output_tokens", "usd"], "ceilings", e)) {
    if (!posInt(c.input_tokens)) e.push("ceilings.input_tokens must be a positive integer");
    if (!posInt(c.output_tokens)) e.push("ceilings.output_tokens must be a positive integer");
    if (!(num(c.usd) && c.usd > 0)) e.push("ceilings.usd must be > 0");
  }

  // The helping contrast: sign, test, and how consumer families combine.
  const ct = cfg.contrast;
  if (isObj(ct)) {
    const want = ["sign", "test", "combine"];
    if (ct.test === "exact-sign-one-sided") want.push("alpha");
    if (ct.test === "difference-at-least") want.push("min_difference");
    if (ct.combine === "at-least-k-families") want.push("k");
    exactKeys(ct, want, "contrast", e);
    if (ct.sign !== "consumer_minus_control") e.push('contrast.sign must be "consumer_minus_control" (helping = consumer arm solves more)');
    if (!CONTRAST_TESTS.includes(ct.test)) e.push(`contrast.test must be one of ${CONTRAST_TESTS.join(", ")}`);
    if (!CONTRAST_COMBINE.includes(ct.combine)) e.push(`contrast.combine must be one of ${CONTRAST_COMBINE.join(", ")}`);
    if (ct.test === "exact-sign-one-sided" && !(num(ct.alpha) && ct.alpha > 0 && ct.alpha < 1)) e.push("contrast.alpha must be in (0, 1)");
    if (ct.test === "difference-at-least" && !(typeof ct.min_difference === "number" && ct.min_difference > 0 && ct.min_difference <= 1)) e.push("contrast.min_difference must be in (0, 1]");
    if (ct.combine === "at-least-k-families" && !(posInt(ct.k) && Array.isArray(cfg.consumer_families) && ct.k <= cfg.consumer_families.length)) e.push("contrast.k must be a positive integer no larger than the number of consumer families");
  } else e.push("contrast must be an object");

  const rf = cfg.refusal_handling;
  if (isObj(rf)) {
    exactKeys(rf, rf.rule === "drop-block-inconclusive-over" ? ["rule", "max_dropped_share"] : ["rule"], "refusal_handling", e);
    if (!REFUSAL_RULES.includes(rf.rule)) e.push(`refusal_handling.rule must be one of ${REFUSAL_RULES.join(", ")}`);
    if (rf.rule === "drop-block-inconclusive-over" && !(num(rf.max_dropped_share) && rf.max_dropped_share < 1)) e.push("refusal_handling.max_dropped_share must be in [0, 1)");
  } else e.push("refusal_handling must be an object");
  if (!TRUNCATION_RULES.includes(cfg.truncation_handling)) e.push(`truncation_handling must be one of ${TRUNCATION_RULES.join(", ")}`);
  const h = cfg.halt;
  if (exactKeys(h, ["max_api_errors"], "halt", e) && !(Number.isInteger(h.max_api_errors) && h.max_api_errors >= 0)) e.push("halt.max_api_errors must be an integer >= 0");
  return e;
}

export class Run2ConfigError extends Error {
  constructor(errors) { super(`INVALID_RUN2_CONFIG: ${errors.join("; ")}`); this.code = "INVALID_RUN2_CONFIG"; this.errors = errors; }
}
// The only way a config enters the harness: bytes -> strict JSON (V8) -> every key checked (V7).
export function parseRun2Config(bytes) {
  const cfg = parseStrictJson(typeof bytes === "string" ? bytes : Buffer.from(bytes), "run2-config");
  const errs = validateRun2Config(cfg);
  if (errs.length) throw new Run2ConfigError(errs);
  return cfg;
}
