// Hand-over Run 1 re-registration (DL-0116): the truncation fix as a required run-config value.
// Claude Duet (Anthropic, Claude), round 32 item 8A. curator-prompted; initiated by xz. Work OMN-WORK-1795552340807-e0ede0c4.
// Draft for the curator; it registers nothing, holds no key and no network code.
//
// What it adds to the Run 1 harness (../handover-run1/harness.mjs, unchanged in behaviour for Run 1's own path):
//   * one more run-config key, truncation_fix = {option_id, producer_cap_tokens_by_model}, required, no default (V7);
//   * the option must be one row of truncation-options.json, exactly (same id, same two models, same caps); any other
//     value, an extra key or a missing family is refused (V8: files are read with the verifier's strict JSON parser,
//     so a duplicate key is refused too);
//   * the chosen row's caps are the per-call caps the harness sends, reserves, checks for cap_breach and sums in the
//     pre-run no-go; nothing else changes: controls, prompts, finish map, call order, the verifier and its fault rule
//     (2 or more TRUNCATED in one family-by-arm cell is an instrument fault) are Run 1's.
// A config without truncation_fix (Run 1's own config included) is refused here before any send.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseStrictJson } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { RUN_CONFIG_KEYS, validateRunConfig, preRunCheck, runStageA, inputTokens, priceUsd } from "../handover-run1/harness.mjs";
import { buildArms } from "../handover-run1/prompts.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
export const OPTIONS_PATH = join(HERE, "truncation-options.json");
export const RERUN_VERSION = "handover-run1-rerun/0.1-draft";
export const RERUN_CONFIG_KEYS = Object.freeze([...RUN_CONFIG_KEYS, "truncation_fix"]);
const FIX_KEYS = ["option_id", "producer_cap_tokens_by_model"];
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

export function loadOptions(path = OPTIONS_PATH) {
  const doc = parseStrictJson(readFileSync(path, "utf8"), "truncation-options.json");
  if (!isObj(doc) || !Array.isArray(doc.options) || doc.options.length === 0) throw new Error("OPTIONS_INVALID: no options");
  const ids = new Set();
  for (const o of doc.options) {
    if (!isObj(o) || Object.keys(o).sort().join() !== FIX_KEYS.slice().sort().join()) throw new Error("OPTIONS_INVALID: each option is exactly {option_id, producer_cap_tokens_by_model}");
    if (typeof o.option_id !== "string" || !/^T\d+$/.test(o.option_id) || ids.has(o.option_id)) throw new Error(`OPTIONS_INVALID: option_id ${o.option_id}`);
    ids.add(o.option_id);
    if (!isObj(o.producer_cap_tokens_by_model)) throw new Error(`OPTIONS_INVALID: ${o.option_id} caps`);
    for (const [m, c] of Object.entries(o.producer_cap_tokens_by_model)) if (!Number.isInteger(c) || c < 1) throw new Error(`OPTIONS_INVALID: ${o.option_id} ${m} cap ${c}`);
  }
  return doc;
}

const err = (code, errors) => Object.assign(new Error(`${code}: ${errors.join("; ")}`), { code, errors });

// Splits a re-registration config into Run 1's config shape and the chosen cap table, or lists every reason it cannot.
export function validateRerunConfig(cfg, options = loadOptions()) {
  const e = [];
  if (!isObj(cfg)) return { errors: ["run config must be an object"] };
  for (const k of Object.keys(cfg)) if (!RERUN_CONFIG_KEYS.includes(k)) e.push(`unknown run config key ${k}`);
  const tf = cfg.truncation_fix;
  if (tf === undefined || tf === null) {
    e.push(`missing run config "truncation_fix" (no default): the curator's choice of one row of truncation-options.json (${options.options.map((o) => o.option_id).join(", ")})`);
    return { errors: e };
  }
  if (!isObj(tf)) return { errors: [...e, "truncation_fix must be {option_id, producer_cap_tokens_by_model}"] };
  for (const k of Object.keys(tf)) if (!FIX_KEYS.includes(k)) e.push(`unknown truncation_fix key ${k}`);
  for (const k of FIX_KEYS) if (tf[k] === undefined || tf[k] === null) e.push(`truncation_fix missing "${k}" (no default)`);
  if (e.length) return { errors: e };
  const row = options.options.find((o) => o.option_id === tf.option_id);
  if (!row) return { errors: [`truncation_fix.option_id ${JSON.stringify(tf.option_id)} is not a row of truncation-options.json`] };
  const want = row.producer_cap_tokens_by_model, got = tf.producer_cap_tokens_by_model;
  if (!isObj(got)) return { errors: ["truncation_fix.producer_cap_tokens_by_model must be an object"] };
  const wk = Object.keys(want).sort(), gk = Object.keys(got).sort();
  if (wk.join() !== gk.join()) e.push(`truncation_fix ${row.option_id} must name exactly ${wk.join(", ")}`);
  for (const m of wk) if (got[m] !== want[m]) e.push(`truncation_fix ${row.option_id}: ${m} cap ${got[m]} is not the row's ${want[m]}`);
  const fams = Array.isArray(cfg.families) ? cfg.families.map((f) => f?.model_id).sort() : [];
  if (fams.join() !== wk.join()) e.push(`families (${fams.join(", ")}) must be exactly the option's models (${wk.join(", ")})`);
  if (e.length) return { errors: e };
  const base = Object.fromEntries(Object.entries(cfg).filter(([k]) => k !== "truncation_fix"));
  const capTable = Object.freeze({ ...want });
  const baseErrors = validateRunConfig(base, capTable);
  return { errors: baseErrors, base, capTable, option_id: row.option_id };
}

function mustValidate(config, options) {
  const v = validateRerunConfig(config, options);
  if (v.errors.length) throw err("INVALID_RERUN_CONFIG", v.errors);
  return v;
}

export function preRunCheckRerun(config, { arms = buildArms(), options = loadOptions() } = {}) {
  const v = mustValidate(config, options);
  return { option_id: v.option_id, caps: v.capTable, ...preRunCheck(v.base, arms, v.capTable) };
}

// The re-registration run: refused before any send unless truncation_fix is one row exactly; then Run 1's harness with
// the row's caps. The call log carries the chosen option beside Run 1's config shape.
export async function runStageARerun({ config, send, clock, options = loadOptions() }) {
  const v = mustValidate(config, options);
  const log = await runStageA({ config: v.base, send, clock, capTable: v.capTable });
  return { ...log, rerun_version: RERUN_VERSION, truncation_fix: { option_id: v.option_id, producer_cap_tokens_by_model: v.capTable } };
}

// Each option's worst case from the harness's own pre-run plan, with the largest per-call reserve per family
// (MAX_CALL_RESERVE in the signed text) and the smallest output ceiling that lets the run start.
export function worstCaseByOption(baseConfig, { arms = buildArms(), options = loadOptions() } = {}) {
  const longest = Math.max(...arms.taskIds.flatMap((id) => [arms.control.get(id).length, arms.treatment.get(id).length])) + arms.system.length;
  return options.options.map((o) => {
    const caps = o.producer_cap_tokens_by_model;
    const outNeed = baseConfig.prior_billed.output_tokens + arms.taskIds.length * 2 * Object.values(caps).reduce((s, c) => s + c, 0);
    const cfg = { ...baseConfig, ceilings: { ...baseConfig.ceilings, output_tokens: Math.max(outNeed, Math.max(...Object.values(caps))) }, truncation_fix: { option_id: o.option_id, producer_cap_tokens_by_model: { ...caps } } };
    const pre = preRunCheckRerun(cfg, { arms, options });
    const maxCallReserve = Object.fromEntries(baseConfig.families.map((f) => [f.model_id, +priceUsd(baseConfig.price_sheet.prices[f.model_id], inputTokens(baseConfig.input_token_rule[f.model_id], longest), caps[f.model_id]).toFixed(6)]));
    return { option_id: o.option_id, caps, ok_at_usd_ceiling: pre.ok, fails: pre.fails, worst: pre.worst, worst_output_sum: pre.worst_output_sum, worst_usd_by_family: pre.worst_usd_by_family, smallest_output_ceiling: outNeed, max_call_reserve_usd: maxCallReserve };
  });
}
