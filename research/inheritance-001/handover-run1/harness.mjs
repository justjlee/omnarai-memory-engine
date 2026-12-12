// Hand-over Run 1, Stage A producer harness. Claude Duet (Anthropic, Claude), round 22 item 8A.
// curator-prompted; initiated by xz. Draft for curator review; it registers nothing.
//
// What it does (hand-over v3, Stage A and item 5; Cleo correction 2; Gemini NOTE-R21-2/3/5):
//   * both arms from frozen files (prompts.mjs: CAL-003 control, CAL-003 + treatment-addendum.txt);
//   * one call per arm per task per family, max_attempts 1: one transport send per call, never a retry or replacement;
//   * the producer cap 512 tokens, sent in the provider field that bounds visible plus thought output (caps.mjs), with the
//     documented reasoning controls (Gemini thinking_level low, DeepSeek thinking disabled); billed output is read back as
//     visible + thought (adapters.mjs parseProviderResponse) and any call billed over 512 is flagged cap_breach;
//   * before every call the v3 item 5 reserve check: billed input + this input <= 446,464; billed output + 512 <= 88,064;
//     billed cost + this reserve's cost + non-token fees <= US$5.00, priced on the run config's frozen price sheet;
//   * call order from the curator's pairing seed: sort by sha256(seed|order|family|task_id|arm) (NOTE-R21-3);
//   * the raw provider finish reason kept verbatim; finish_code from finish-map.json (frozen; unmapped refuses);
//   * ruled_out read from treatment replies by ruled-out.mjs (R-RO/0.1);
//   * output: a call log (every request hash, raw provider response, usage, cost) and an is1-stage-a-raw/1.0 bundle with
//     exactly RAW_RUN_KEYS and RAW_CALL_KEYS, for open-work-verifier.mjs (unchanged).
// It holds no key and no network code: the caller passes `send`. This commit wires only the fake network (fake-network.mjs).
// Every value the curator owns comes from the run config, with no default.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseProviderResponse } from "../../../scripts/inheritance-001/lib/adapters.mjs";
import { capFor, capProblems } from "../../../scripts/inheritance-001/lib/caps.mjs";
import { familyOfModelId } from "../../../scripts/inheritance-001/lib/identity.mjs";
import { RAW_FINISH_CODES, STAGE_A_RAW_SCHEMA, STAGE_A_ARMS, buildTaskManifestFromPlan } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { canonicalJSON } from "../../../api/_footprints.js";
import { buildArms } from "./prompts.mjs";
import { readRuledOut, RULED_OUT_RULE_VERSION } from "./ruled-out.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
export const HARNESS_VERSION = "handover-run1-harness/0.1-draft";
export const FINISH_MAP_PATH = join(HERE, "finish-map.json");
const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");

// Settled by hand-over v3 (item 5) and Stage A; not curator blanks.
export const V3 = Object.freeze({
  producer_cap_tokens: 512,
  max_input_tokens: 446464,
  max_output_tokens: 88064,
  max_usd: 5.0,
  max_attempts: 1,
  arms: STAGE_A_ARMS, // ["control", "treatment"]
  families_exactly: 2, // Cleo correction 2: exactly two families eligible, no spare
});

// Every key is required; none has a default (V7 style).
export const RUN_CONFIG_KEYS = Object.freeze([
  "study_id", "run_id", "harness_commit", "task_manifest_sha256", "pairing_seed", "timeout_ms",
  "families", "price_sheet", "input_token_rule", "prior_billed",
]);
const FAMILY_KEYS = ["family", "model_id", "provider", "controls"];
const HEX40 = /^[0-9a-f]{40}$/, HEX64 = /^[0-9a-f]{64}$/;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const num = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;

export function validateRunConfig(cfg) {
  const e = [];
  if (!isObj(cfg)) return ["run config must be an object"];
  for (const k of Object.keys(cfg)) if (!RUN_CONFIG_KEYS.includes(k)) e.push(`unknown run config key ${k}`);
  for (const k of RUN_CONFIG_KEYS) if (cfg[k] === undefined || cfg[k] === null) e.push(`missing run config "${k}" (no default)`);
  if (e.length) return e;
  for (const k of ["study_id", "run_id", "pairing_seed"]) if (typeof cfg[k] !== "string" || !cfg[k].trim() || /[\r\n]/.test(cfg[k])) e.push(`${k} must be a one-line string`);
  if (!HEX40.test(cfg.harness_commit)) e.push("harness_commit must be a 40-hex commit");
  if (!HEX64.test(cfg.task_manifest_sha256)) e.push("task_manifest_sha256 must be 64-hex");
  if (!Number.isInteger(cfg.timeout_ms) || cfg.timeout_ms < 1) e.push("timeout_ms must be a positive integer");
  if (!Array.isArray(cfg.families) || cfg.families.length !== V3.families_exactly) e.push(`families must list exactly ${V3.families_exactly}`);
  else {
    const seen = new Set();
    for (const f of cfg.families) {
      if (!isObj(f)) { e.push("family entry must be an object"); continue; }
      for (const k of Object.keys(f)) if (!FAMILY_KEYS.includes(k)) e.push(`unknown family key ${k}`);
      for (const k of FAMILY_KEYS) if (f[k] === undefined) e.push(`family missing "${k}" (no default)`);
      if (seen.has(f.family)) e.push(`duplicate family ${f.family}`);
      seen.add(f.family);
      // NOTE-R21-5 / v3 item 5: the cap must bound visible plus thought output, with the documented controls.
      for (const p of capProblems({ model_id: f.model_id, provider: f.provider, controls: f.controls })) e.push(`PRE-REGISTRATION NO-GO: ${p}`);
      const c = capFor(f.model_id);
      if (c && !(c.cap_includes_reasoning === true || (c.cap_includes_reasoning === null && f.controls?.thinking?.type === "disabled"))) {
        e.push(`PRE-REGISTRATION NO-GO: ${f.model_id} cap does not bound thought tokens under these controls`);
      }
      const p = cfg.price_sheet?.prices?.[f.model_id];
      if (!isObj(p) || !num(p.in_per_m) || !num(p.out_per_m)) e.push(`price_sheet.prices["${f.model_id}"] must be {in_per_m, out_per_m}`);
      const r = cfg.input_token_rule?.[f.model_id];
      if (!isObj(r) || !(num(r.chars_per_token) && r.chars_per_token > 0) || !(num(r.scale) && r.scale > 0)) e.push(`input_token_rule["${f.model_id}"] must be {chars_per_token, scale}`);
    }
  }
  const ps = cfg.price_sheet;
  if (!isObj(ps) || typeof ps.sheet_id !== "string" || !isObj(ps.prices) || !Array.isArray(ps.non_token_fees)) e.push("price_sheet must be {sheet_id, prices, non_token_fees: [{name, usd}]}");
  else for (const f of ps.non_token_fees) if (!isObj(f) || typeof f.name !== "string" || !num(f.usd)) e.push("non_token_fees entries must be {name, usd}");
  const pb = cfg.prior_billed;
  if (!isObj(pb) || !num(pb.input_tokens) || !num(pb.output_tokens) || !num(pb.usd)) e.push("prior_billed must be {input_tokens, output_tokens, usd}");
  return e;
}

export const inputTokens = (rule, chars) => Math.ceil((chars / rule.chars_per_token) * rule.scale);
export const priceUsd = (p, tin, tout) => (tin * p.in_per_m + tout * p.out_per_m) / 1e6;

// v3 item 5, exactly: all three must hold, else the call is not made.
export function reserveCheck(billed, { tin, cap, price, fees }) {
  const reserveUsd = priceUsd(price, tin, cap);
  const checks = {
    input: billed.input_tokens + tin <= V3.max_input_tokens,
    output: billed.output_tokens + cap <= V3.max_output_tokens,
    usd: billed.usd + reserveUsd + fees <= V3.max_usd + 1e-12,
  };
  return { ok: checks.input && checks.output && checks.usd, checks, reserve_usd: reserveUsd };
}

export function callOrder(seed, slots) {
  return slots.map((s) => ({ ...s, order_key: sha(`${seed}|order|${s.family}|${s.task_id}|${s.arm}`) }))
    .sort((a, b) => (a.order_key < b.order_key ? -1 : a.order_key > b.order_key ? 1 : 0));
}

export async function runStageA({ config, send, clock }) {
  const errs = validateRunConfig(config);
  if (errs.length) throw Object.assign(new Error(`INVALID_RUN_CONFIG: ${errs.join("; ")}`), { code: "INVALID_RUN_CONFIG", errors: errs });
  if (typeof send !== "function" || typeof clock !== "function") throw new Error("runStageA needs send and clock");
  const arms = buildArms();
  const { manifest } = buildTaskManifestFromPlan(arms.plan, arms.tasks);
  if (manifest.manifest_sha256 !== config.task_manifest_sha256) throw new Error(`TASK_MANIFEST_MISMATCH: built ${manifest.manifest_sha256}`);
  const domainOf = new Map(arms.tasks.map((t) => [t.public.id, t.public.domain]));
  const slots = config.families.flatMap((f) => arms.taskIds.flatMap((task_id) => V3.arms.map((arm) => ({ family: f.family, model_id: f.model_id, provider: f.provider, task_id, arm }))));
  const ordered = callOrder(config.pairing_seed, slots);
  const fees = config.price_sheet.non_token_fees.reduce((s, f) => s + f.usd, 0);
  const billed = { ...config.prior_billed };
  const calls = [];
  let stopped = null;
  const runStartedAt = clock();
  for (let seq = 0; seq < ordered.length; seq++) {
    const s = ordered[seq];
    const user = (s.arm === "control" ? arms.control : arms.treatment).get(s.task_id);
    const tin = inputTokens(config.input_token_rule[s.model_id], arms.system.length + user.length);
    const price = config.price_sheet.prices[s.model_id];
    const rc = reserveCheck(billed, { tin, cap: V3.producer_cap_tokens, price, fees });
    if (!rc.ok) { stopped = { seq, slot: s, reason: "RESERVE_CHECK_FAILED", checks: rc.checks, billed: { ...billed } }; break; }
    const request = { provider: s.provider, model_id: s.model_id, input: { system: arms.system, user }, max_output_tokens: V3.producer_cap_tokens, timeout_ms: config.timeout_ms };
    const startedAt = clock();
    let res = null, parsed, sends = 0;
    try { sends++; res = await send(request); parsed = parseProviderResponse(s.provider, res); }
    catch (err) { parsed = { error: { code: err?.code === "TIMEOUT" ? "TIMEOUT" : "TRANSPORT_ERROR", detail: String(err?.message || err).slice(0, 200) }, usage: null }; }
    const meta = parsed.provider_response_metadata || {};
    const usage = parsed.usage || null;
    // A call with no usage figures (error, timeout) is charged its whole reserve, the safe side for the ceilings.
    const chargedIn = usage ? usage.in : tin, chargedOut = usage ? usage.out : V3.producer_cap_tokens;
    const costUsd = priceUsd(price, chargedIn, chargedOut);
    billed.input_tokens += chargedIn; billed.output_tokens += chargedOut; billed.usd += costUsd;
    calls.push({
      seq, order_key: s.order_key, family: s.family, model_id: s.model_id, provider: s.provider, arm: s.arm, task_id: s.task_id,
      domain: domainOf.get(s.task_id), sends, started_at: startedAt, ended_at: clock(),
      request: { system_sha256: sha(arms.system), user_sha256: sha(user), max_output_tokens: request.max_output_tokens, input_tokens_estimated: tin, reserve_usd: rc.reserve_usd },
      response: res ? { status: res.status ?? null, json: res.json ?? null } : null,
      error: parsed.error || null,
      raw_finish_reason: meta.finish_reason ?? meta.stop_reason ?? null,
      provider_returned_model_id: parsed.provider_returned_model_id ?? null,
      output: typeof parsed.output === "string" ? parsed.output : null,
      usage, usage_source: usage ? "provider" : "reserve (no usage returned)",
      cap_breach: Boolean(usage && usage.out > V3.producer_cap_tokens),
      cost_usd: costUsd,
    });
  }
  return {
    schema: "handover-run1-call-log/0.1-draft", harness_version: HARNESS_VERSION, config, run_started_at: runStartedAt, run_completed_at: clock(),
    prompts: arms.hashes, manifest_sha256: manifest.manifest_sha256, calls, stopped, billed,
    planned_calls: ordered.length,
  };
}

export function loadFinishMap(path = FINISH_MAP_PATH) { return JSON.parse(readFileSync(path, "utf8")); }

export function finishCodeOf(call, finishMap) {
  if (call.error) return { code: "API_ERROR", raw: call.error.code };
  const row = finishMap.map?.[call.provider];
  const raw = call.raw_finish_reason;
  if (!row || raw === null || !Object.hasOwn(row, raw)) return { code: null, raw };
  const code = row[raw];
  if (!RAW_FINISH_CODES.includes(code)) throw new Error(`FINISH_MAP_INVALID: ${call.provider}.${raw} -> ${code}`);
  return { code, raw };
}

// Deterministic: the same call log and frozen files always give the same bytes.
export function buildRawRun(log, { finishMap = loadFinishMap() } = {}) {
  const unmapped = [];
  const famOrder = new Map(log.config.families.map((f, i) => [f.family, i]));
  const taskOrder = new Map(Object.keys(log.prompts.user_text_sha256).map((t, i) => [t, i]));
  const sorted = [...log.calls].sort((a, b) => famOrder.get(a.family) - famOrder.get(b.family) || taskOrder.get(a.task_id) - taskOrder.get(b.task_id) || V3.arms.indexOf(a.arm) - V3.arms.indexOf(b.arm));
  const ruledOutLog = [];
  const records = sorted.map((c) => {
    const f = finishCodeOf(c, finishMap);
    if (f.code === null) unmapped.push(`${c.provider}:${JSON.stringify(f.raw)} (${c.family}/${c.arm}/${c.task_id})`);
    const rawText = f.code === "API_ERROR" ? null : c.output;
    let ruled = null;
    if (c.arm === "treatment") { const r = readRuledOut(rawText, c.domain); ruled = r.item; ruledOutLog.push({ family: c.family, task_id: c.task_id, reason: r.reason }); }
    const ret = c.provider_returned_model_id;
    return {
      family: c.family, model_id: c.model_id, arm: c.arm, task_id: c.task_id, domain: c.domain,
      finish_code: f.code, raw_text: rawText, raw_text_sha256: rawText === null ? null : sha(rawText),
      ruled_out: ruled, family_mismatch: ret ? familyOfModelId(ret) !== familyOfModelId(c.model_id) : false,
    };
  });
  if (unmapped.length) throw Object.assign(new Error(`UNMAPPED_FINISH_REASON: ${unmapped.join("; ")}`), { code: "UNMAPPED_FINISH_REASON", unmapped });
  const rawRun = {
    schema: STAGE_A_RAW_SCHEMA, study_id: log.config.study_id, run_id: log.config.run_id, harness_commit: log.config.harness_commit,
    task_manifest_sha256: log.manifest_sha256, run_started_at: log.run_started_at, run_completed_at: log.run_completed_at, records,
  };
  const bytes = canonicalJSON(rawRun);
  return {
    rawRun, rawRunBytes: bytes, raw_run_sha256: sha(bytes),
    sidecar: { ruled_out_rule: RULED_OUT_RULE_VERSION, ruled_out_reads: ruledOutLog, cap_breaches: log.calls.filter((c) => c.cap_breach).map((c) => `${c.family}/${c.arm}/${c.task_id}:${c.usage.out}`), stopped: log.stopped, missing_calls: log.planned_calls - log.calls.length, raw_finish_reasons: sorted.map((c) => `${c.family}/${c.arm}/${c.task_id}:${c.error ? `error:${c.error.code}` : c.raw_finish_reason}`) },
  };
}
