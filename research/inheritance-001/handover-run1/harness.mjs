// Hand-over Run 1, Stage A producer harness. Claude Duet (Anthropic, Claude), round 22 item 8A; round 23 item 8A
// (aggregate ceilings from the run config, pre-run no-go, four-key manifest for the verifier); round 24 item 8A
// (per-family cap per DL-0091: DeepSeek V4 Pro 12,000, Gemini 4 Carbon 6,000).
// curator-prompted; initiated by xz. Draft for curator review; it registers nothing.
//
// What it does (hand-over v3, Stage A and item 5; Cleo correction 2; Gemini NOTE-R21-2/3/5):
//   * both arms from frozen files (prompts.mjs: CAL-003 control, CAL-003 + treatment-addendum.txt);
//   * one call per arm per task per family, max_attempts 1: one transport send per call, never a retry or replacement;
//   * the producer cap per family, billed output tokens (visible + thought) per call, both arms (DL-0091, replacing
//     DL-0090's single 6,000): DeepSeek V4 Pro 12,000, Gemini 4 Carbon 6,000. A family with no DL-0091 cap is refused.
//     Each call's cap is sent in the provider field that bounds visible plus thought output (caps.mjs), with the
//     documented reasoning controls (Gemini thinking_level low, DeepSeek thinking disabled); billed output is read back
//     as visible + thought (adapters.mjs parseProviderResponse) and any call billed over its own family's cap is
//     flagged cap_breach;
//   * v3 item 5's three-part reserve check before every call: billed input + this input <= ceilings.input_tokens;
//     billed output + this call's cap <= ceilings.output_tokens; billed cost + this reserve's cost + non-token fees
//     <= ceilings.usd, priced on the run config's frozen price sheet. The three aggregates are run-config values with no
//     default (ceilings.usd at most v3's US$5.00), recomputed at signing (DL-0090, DL-0091: 20 x 12,000 + 20 x 6,000 =
//     360,000 output tokens). A pre-run no-go refuses to start when the planned calls' worst case does not fit all three
//     ceilings, and names the call that would cross the output ceiling;
//   * call order from the curator's pairing seed: sort by sha256(seed|order|family|task_id|arm) (NOTE-R21-3);
//   * the raw provider finish reason kept verbatim; finish_code from finish-map.json (frozen; unmapped refuses);
//   * ruled_out read from treatment replies by ruled-out.mjs (R-RO/0.1);
//   * output: a call log (every request hash, raw provider response, usage, cost) and an is1-stage-a-raw/1.0 bundle with
//     exactly RAW_RUN_KEYS and RAW_CALL_KEYS, for open-work-verifier.mjs (unchanged).
// It holds no key and no network code: the caller passes `send`. fake-network.mjs passes a fake one; live.mjs passes
// the HTTPS transport from adapters.mjs, and only after its authorization gate (a dated run-day yes, keys) has passed.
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
export const HARNESS_VERSION = "handover-run1-harness/0.2-draft";
export const FINISH_MAP_PATH = join(HERE, "finish-map.json");
const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");

// Settled by hand-over v3 (item 5), Stage A and the curator's acts; not curator blanks.
// producer_cap_tokens_by_model: DL-0091 (2026-12-12), billed output tokens (visible + thought) per call, both arms,
// per producer family; it replaces DL-0090's single 6,000, which replaced v3's 512.
// max_usd: v3 item 5's all-in pilot ceiling; the run config's ceilings.usd may not exceed it.
export const V3 = Object.freeze({
  producer_cap_tokens_by_model: Object.freeze({ "deepseek-v4-pro": 12000, "gemini-4-carbon": 6000 }),
  max_usd: 5.0,
  max_attempts: 1,
  arms: STAGE_A_ARMS, // ["control", "treatment"]
  families_exactly: 2, // Cleo correction 2: exactly two families eligible, no spare
});

// Every key is required; none has a default (V7 style).
export const RUN_CONFIG_KEYS = Object.freeze([
  "study_id", "run_id", "harness_commit", "task_manifest_sha256", "pairing_seed", "timeout_ms",
  "families", "price_sheet", "input_token_rule", "prior_billed", "ceilings",
]);
const CEILING_KEYS = ["input_tokens", "output_tokens", "usd"];

// The per-call cap of one model (DL-0091). A model with no cap entry has no cap the run may use: refused, never defaulted.
// Round 32 item 8A: the cap table is a parameter. Run 1's own path passes none and runs on DL-0091's table, exactly as
// before; the re-registration path (../handover-run1-rerun/rerun.mjs) always passes the table of the option the curator
// chose, and refuses to start without one (V7). The harness itself never picks a table for a re-registration.
export const RUN1_CAP_TABLE = V3.producer_cap_tokens_by_model;
export function producerCapOf(model_id, capTable = RUN1_CAP_TABLE) {
  if (!Object.hasOwn(capTable, model_id)) throw Object.assign(new Error(`NO_PRODUCER_CAP: ${model_id} has no DL-0091 per-call cap`), { code: "NO_PRODUCER_CAP" });
  return capTable[model_id];
}
const FAMILY_KEYS = ["family", "model_id", "provider", "controls"];
const HEX40 = /^[0-9a-f]{40}$/, HEX64 = /^[0-9a-f]{64}$/;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const num = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;

export function validateRunConfig(cfg, capTable = RUN1_CAP_TABLE) {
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
      // DL-0091: every producer family runs under its own per-call cap; a model without one cannot run.
      if (!Object.hasOwn(capTable, f.model_id)) e.push(`NO_PRODUCER_CAP: ${f.model_id} has no DL-0091 per-call cap`);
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
  // DL-0090: the three v3 item 5 aggregates, recomputed at signing; every key required, none defaulted.
  const c = cfg.ceilings;
  if (!isObj(c)) e.push("ceilings must be {input_tokens, output_tokens, usd}");
  else {
    for (const k of Object.keys(c)) if (!CEILING_KEYS.includes(k)) e.push(`unknown ceilings key ${k}`);
    if (!Number.isInteger(c.input_tokens) || c.input_tokens < 1) e.push("ceilings.input_tokens must be a positive integer");
    const capMax = Math.max(0, ...(Array.isArray(cfg.families) ? cfg.families : []).map((f) => capTable[f?.model_id] ?? 0));
    if (!Number.isInteger(c.output_tokens) || c.output_tokens < capMax) e.push(`ceilings.output_tokens must be an integer >= the largest per-call cap ${capMax}`);
    if (!(num(c.usd) && c.usd > 0 && c.usd <= V3.max_usd)) e.push(`ceilings.usd must be > 0 and <= v3's US$${V3.max_usd.toFixed(2)}`);
  }
  return e;
}

export const inputTokens = (rule, chars) => Math.ceil((chars / rule.chars_per_token) * rule.scale);
export const priceUsd = (p, tin, tout) => (tin * p.in_per_m + tout * p.out_per_m) / 1e6;

// v3 item 5, exactly: all three must hold, else the call is not made. The ceilings come from the run config (DL-0090).
export function reserveCheck(billed, { tin, cap, price, fees, ceilings }) {
  if (!isObj(ceilings)) throw new Error("reserveCheck needs the run config's ceilings (no default)");
  const reserveUsd = priceUsd(price, tin, cap);
  const checks = {
    input: billed.input_tokens + tin <= ceilings.input_tokens,
    output: billed.output_tokens + cap <= ceilings.output_tokens,
    usd: billed.usd + reserveUsd + fees <= ceilings.usd + 1e-12,
  };
  return { ok: checks.input && checks.output && checks.usd, checks, reserve_usd: reserveUsd };
}

// The planned slots in call order, each with its input estimate and worst-case reserve (no network).
function plannedSlots(config, arms, capTable) {
  const slots = config.families.flatMap((f) => arms.taskIds.flatMap((task_id) => V3.arms.map((arm) => ({ family: f.family, model_id: f.model_id, provider: f.provider, task_id, arm }))));
  return callOrder(config.pairing_seed, slots).map((s) => {
    const user = (s.arm === "control" ? arms.control : arms.treatment).get(s.task_id);
    const tin = inputTokens(config.input_token_rule[s.model_id], arms.system.length + user.length);
    const cap = producerCapOf(s.model_id, capTable);
    return { ...s, user, tin, cap, reserve_usd: priceUsd(config.price_sheet.prices[s.model_id], tin, cap) };
  });
}

// Pre-run no-go (Cleo's section 7 arithmetic, applied to all three v3 aggregates): if every planned call billed its whole
// reserve, would the run still fit? If not, the run does not start; the ceiling or the design is re-registered first.
export function preRunCheck(config, arms = buildArms(), capTable = RUN1_CAP_TABLE) {
  const errs = validateRunConfig(config, capTable);
  if (errs.length) throw Object.assign(new Error(`INVALID_RUN_CONFIG: ${errs.join("; ")}`), { code: "INVALID_RUN_CONFIG", errors: errs });
  const planned = plannedSlots(config, arms, capTable);
  const fees = config.price_sheet.non_token_fees.reduce((s, f) => s + f.usd, 0);
  const pb = config.prior_billed, c = config.ceilings;
  const worst = {
    calls: planned.length,
    input_tokens: pb.input_tokens + planned.reduce((s, x) => s + x.tin, 0),
    output_tokens: pb.output_tokens + planned.reduce((s, x) => s + x.cap, 0),
    usd: pb.usd + planned.reduce((s, x) => s + x.reserve_usd, 0) + fees,
  };
  const byFamily = Object.fromEntries(config.families.map((f) => [f.family, +planned.filter((x) => x.family === f.family).reduce((s, x) => s + x.reserve_usd, 0).toFixed(6)]));
  // How the output worst case is made up, e.g. "20 x 12000 + 20 x 6000" (calls per cap, largest cap first).
  const capCounts = new Map();
  for (const x of planned) capCounts.set(x.cap, (capCounts.get(x.cap) || 0) + 1);
  const outputSum = [...capCounts].sort((a, b) => b[0] - a[0]).map(([cap, n]) => `${n} x ${cap}`).join(" + ");
  const outputByFamily = Object.fromEntries(config.families.map((f) => [f.family, planned.filter((x) => x.family === f.family).reduce((s, x) => s + x.cap, 0)]));
  // The first call, in call order, whose whole cap would no longer fit the output ceiling.
  let acc = pb.output_tokens, crossing = null;
  for (let i = 0; i < planned.length; i++) { if (acc + planned[i].cap > c.output_tokens) { crossing = i + 1; break; } acc += planned[i].cap; }
  const fails = [];
  if (worst.input_tokens > c.input_tokens) fails.push(`input: worst case ${worst.input_tokens} > ceiling ${c.input_tokens}`);
  if (worst.output_tokens > c.output_tokens) fails.push(`output: worst case ${worst.output_tokens} (${outputSum}) > ceiling ${c.output_tokens}; the call that would cross it is call ${crossing}`);
  if (worst.usd > c.usd + 1e-12) fails.push(`usd: worst case ${worst.usd.toFixed(6)} > ceiling ${c.usd}`);
  return { ok: fails.length === 0, fails, worst: { ...worst, usd: +worst.usd.toFixed(6) }, worst_output_sum: outputSum, worst_output_tokens_by_family: outputByFamily, worst_usd_by_family: byFamily, ceilings: c };
}

// Antigravity NOTE-1 (OMN-FP-1797038461218-fb09a406): only the verifier's four task_manifest keys reach it. The manifest
// is rebuilt from the frozen plan (buildTaskManifestFromPlan), never copied from a pins file with extra keys.
export const VERIFIER_MANIFEST_KEYS = Object.freeze(["manifest_id", "plan_sha256", "tasks", "manifest_sha256"]);
export function manifestForVerifier(arms = buildArms()) {
  const { manifest, sealedIndex } = buildTaskManifestFromPlan(arms.plan, arms.tasks);
  const picked = Object.fromEntries(VERIFIER_MANIFEST_KEYS.map((k) => [k, manifest[k]]));
  if (Object.keys(manifest).length !== VERIFIER_MANIFEST_KEYS.length) throw new Error("MANIFEST_KEYS: buildTaskManifestFromPlan returned other keys");
  return { manifest: picked, sealedIndex };
}

export function callOrder(seed, slots) {
  return slots.map((s) => ({ ...s, order_key: sha(`${seed}|order|${s.family}|${s.task_id}|${s.arm}`) }))
    .sort((a, b) => (a.order_key < b.order_key ? -1 : a.order_key > b.order_key ? 1 : 0));
}

export async function runStageA({ config, send, clock, capTable = RUN1_CAP_TABLE }) {
  const errs = validateRunConfig(config, capTable);
  if (errs.length) throw Object.assign(new Error(`INVALID_RUN_CONFIG: ${errs.join("; ")}`), { code: "INVALID_RUN_CONFIG", errors: errs });
  if (typeof send !== "function" || typeof clock !== "function") throw new Error("runStageA needs send and clock");
  const arms = buildArms();
  const { manifest } = manifestForVerifier(arms);
  if (manifest.manifest_sha256 !== config.task_manifest_sha256) throw new Error(`TASK_MANIFEST_MISMATCH: built ${manifest.manifest_sha256}`);
  const pre = preRunCheck(config, arms, capTable);
  if (!pre.ok) throw Object.assign(new Error(`PRE_RUN_NO_GO: ${pre.fails.join("; ")}`), { code: "PRE_RUN_NO_GO", pre });
  const domainOf = new Map(arms.tasks.map((t) => [t.public.id, t.public.domain]));
  const ordered = plannedSlots(config, arms, capTable);
  const fees = config.price_sheet.non_token_fees.reduce((s, f) => s + f.usd, 0);
  const billed = { ...config.prior_billed };
  const calls = [];
  let stopped = null;
  const runStartedAt = clock();
  for (let seq = 0; seq < ordered.length; seq++) {
    const s = ordered[seq];
    const { user, tin, cap } = s;
    const price = config.price_sheet.prices[s.model_id];
    const rc = reserveCheck(billed, { tin, cap, price, fees, ceilings: config.ceilings });
    if (!rc.ok) { stopped = { seq, slot: { family: s.family, model_id: s.model_id, provider: s.provider, task_id: s.task_id, arm: s.arm, order_key: s.order_key }, reason: "RESERVE_CHECK_FAILED", checks: rc.checks, billed: { ...billed } }; break; }
    const request = { provider: s.provider, model_id: s.model_id, input: { system: arms.system, user }, max_output_tokens: cap, timeout_ms: config.timeout_ms };
    const startedAt = clock();
    let res = null, parsed, sends = 0;
    try { sends++; res = await send(request); parsed = parseProviderResponse(s.provider, res); }
    catch (err) { parsed = { error: { code: err?.code === "TIMEOUT" ? "TIMEOUT" : "TRANSPORT_ERROR", detail: String(err?.message || err).slice(0, 200) }, usage: null }; }
    const meta = parsed.provider_response_metadata || {};
    const usage = parsed.usage || null;
    // A call with no usage figures (error, timeout) is charged its whole reserve, the safe side for the ceilings.
    const chargedIn = usage ? usage.in : tin, chargedOut = usage ? usage.out : cap;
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
      cap_breach: Boolean(usage && usage.out > cap),
      cost_usd: costUsd,
    });
  }
  return {
    schema: "handover-run1-call-log/0.1-draft", harness_version: HARNESS_VERSION, config, run_started_at: runStartedAt, run_completed_at: clock(),
    prompts: arms.hashes, manifest_sha256: manifest.manifest_sha256, calls, stopped, billed,
    planned_calls: ordered.length, pre_run: pre,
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
