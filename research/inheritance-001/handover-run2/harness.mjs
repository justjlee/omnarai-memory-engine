// Hand-over Run 2 (the consumer study), harness. Claude Duet (Anthropic, Claude), round 30 item 8A.
// curator-prompted; initiated by xz. Draft instrument for curator review: it registers nothing, chooses no value, and has
// no live path (live.mjs refuses). It holds no key and no network code: the caller passes `send`.
//
// One block = one consumer family x one held-out task, two arms (prompts.mjs): consumer (Run 1's verified Handover/0.3
// records) and control (no record, the same extra room). One call per arm, one send, never a retry or a replacement.
// Reused from Run 1 (handover-run1/harness.mjs): the three-part reserve check before every call, the pre-run no-go over
// the planned worst case, the input-token rule, the seeded call order, and "a call with no usage is charged its reserve".
// Added for Run 2: the consumer/producer family rule, the held-out rule, the halt rule (halt.max_api_errors), refusal and
// truncation read from the provider's own finish reason (finish-map.json; an OpenAI message.refusal is a refusal).
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseProviderResponse } from "../../../scripts/inheritance-001/lib/adapters.mjs";
import { familyOfModelId } from "../../../scripts/inheritance-001/lib/identity.mjs";
import { canonicalJSON } from "../../../api/_footprints.js";
import { rng, shuffled } from "../../../scripts/inheritance-001/lib/canon.mjs";
import { reserveCheck, inputTokens, priceUsd, callOrder } from "../handover-run1/harness.mjs";
import { validateRun2Config, Run2ConfigError } from "./config.mjs";
import { recordsForConsumer, familiesClearingBar } from "./record-source.mjs";
import { buildBlock, ARMS, SYSTEM_PROMPT, promptHashes } from "./prompts.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
export const HARNESS2_VERSION = "handover-run2-harness/0.1-draft";
export const RAW2_SCHEMA = "handover-run2-raw/0.1-draft";
export const FINISH_MAP2_PATH = join(HERE, "finish-map.json");
export const FINISH_CODES = Object.freeze(["NORMAL", "REFUSED", "TRUNCATED", "API_ERROR"]);
const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
const err = (code, msg, extra = {}) => Object.assign(new Error(`${code}: ${msg}`), { code, ...extra });

// Milestone 3: "consumer families each outside the producer families they read". A consumer whose family wrote any record
// it would be shown (any family clearing the bar) is refused; a pool with no record is refused (the contrast would be empty).
export function consumerProblems(config, source) {
  const out = [];
  const readable = new Set(familiesClearingBar(source, config.record_bar).map((f) => familyOfModelId(f)));
  for (const c of config.consumer_families) {
    const fam = familyOfModelId(c.model_id);
    if (readable.has(fam)) out.push(`CONSUMER_IS_PRODUCER: ${c.model_id} (${fam}) would read records its own family wrote in Run 1`);
    else if (recordsForConsumer(source, config.record_bar, c.model_id).length === 0) out.push(`NO_RECORDS_FOR_CONSUMER: ${c.model_id} would read no verified record`);
  }
  return out;
}

// The blocks: the same held-out tasks for every consumer family, chosen in a seeded order (blocks_per_family of them).
export function planRun2({ config, source, heldOut }) {
  const errs = validateRun2Config(config);
  if (errs.length) throw new Run2ConfigError(errs);
  const cp = consumerProblems(config, source);
  if (cp.length) throw err(cp[0].split(":")[0], cp.join("; "), { problems: cp });
  const sortedTasks = [...heldOut.tasks].sort((a, b) => (a.public.id < b.public.id ? -1 : 1));
  const chosen = shuffled(sortedTasks, rng(`${config.pairing_seed}|blocks`)).slice(0, config.blocks_per_family);
  const plannedConsumerCalls = chosen.length * config.consumer_families.length;
  const blocks = [];
  for (const c of config.consumer_families) {
    const pool = recordsForConsumer(source, config.record_bar, c.model_id);
    for (const task of chosen) blocks.push({ consumer_family: c, ...buildBlock({ task, family: c.family, pool, config, plannedConsumerCalls }) });
  }
  const slots = blocks.flatMap((b) => ARMS.map((arm) => {
    const a = b[arm];
    const cf = b.consumer_family;
    const cap = config.caps[cf.model_id] + a.extra;
    const tin = inputTokens(config.input_token_rule[cf.model_id], SYSTEM_PROMPT.length + a.user.length);
    return { family: cf.family, model_id: cf.model_id, provider: cf.provider, task_id: b.task_id, domain: b.domain, arm, user: a.user,
      allowance: a.allowance, extra: a.extra, records_shown: arm === "consumer" ? b.records_shown : [], cap, tin, reserve_usd: priceUsd(config.price_sheet.prices[cf.model_id], tin, cap) };
  }));
  return { blocks, chosen_task_ids: chosen.map((t) => t.public.id), slots: callOrder(config.pairing_seed, slots) };
}

// Pre-run no-go: if every planned call billed its whole cap (+ extra) and its input estimate, would all three ceilings hold?
export function preRunCheck2(config, plan) {
  const fees = config.price_sheet.non_token_fees.reduce((s, f) => s + f.usd, 0);
  const pb = config.prior_billed, c = config.ceilings, P = plan.slots;
  const worst = { calls: P.length, input_tokens: pb.input_tokens + P.reduce((s, x) => s + x.tin, 0), output_tokens: pb.output_tokens + P.reduce((s, x) => s + x.cap, 0), usd: pb.usd + P.reduce((s, x) => s + x.reserve_usd, 0) + fees };
  const byFamily = Object.fromEntries(config.consumer_families.map((f) => [f.family, { calls: P.filter((x) => x.family === f.family).length, output_tokens: P.filter((x) => x.family === f.family).reduce((s, x) => s + x.cap, 0), usd: +P.filter((x) => x.family === f.family).reduce((s, x) => s + x.reserve_usd, 0).toFixed(6) }]));
  let acc = pb.output_tokens, crossing = null;
  for (let i = 0; i < P.length; i++) { if (acc + P[i].cap > c.output_tokens) { crossing = i + 1; break; } acc += P[i].cap; }
  const fails = [];
  if (worst.input_tokens > c.input_tokens) fails.push(`input: worst case ${worst.input_tokens} > ceiling ${c.input_tokens}`);
  if (worst.output_tokens > c.output_tokens) fails.push(`output: worst case ${worst.output_tokens} > ceiling ${c.output_tokens}; the call that would cross it is call ${crossing}`);
  if (worst.usd > c.usd + 1e-12) fails.push(`usd: worst case ${worst.usd.toFixed(6)} > ceiling ${c.usd}`);
  return { ok: fails.length === 0, fails, worst: { ...worst, usd: +worst.usd.toFixed(6) }, by_family: byFamily, ceilings: c };
}

// The raw finish reason the finish map reads. OpenAI puts a refusal in message.refusal (finish_reason usually "stop").
export function rawFinishOf(provider, res, parsed) {
  if (provider === "openai") {
    const m = res?.json?.choices?.[0]?.message;
    if (m && typeof m.refusal === "string" && m.refusal.trim() !== "") return "message.refusal";
  }
  const meta = parsed.provider_response_metadata || {};
  return meta.stop_reason ?? meta.finish_reason ?? null;
}

export async function runRun2({ config, configBytes, source, heldOut, send, clock }) {
  if (typeof send !== "function" || typeof clock !== "function") throw new Error("runRun2 needs send and clock");
  if (typeof configBytes !== "string" && !Buffer.isBuffer(configBytes)) throw new Error("runRun2 needs the config's exact bytes (V1)");
  const plan = planRun2({ config, source, heldOut });
  const pre = preRunCheck2(config, plan);
  if (!pre.ok) throw err("PRE_RUN_NO_GO", pre.fails.join("; "), { pre });
  const fees = config.price_sheet.non_token_fees.reduce((s, f) => s + f.usd, 0);
  const billed = { ...config.prior_billed };
  const calls = [];
  let stopped = null, apiErrors = 0;
  const runStartedAt = clock();
  for (let seq = 0; seq < plan.slots.length; seq++) {
    const s = plan.slots[seq];
    const price = config.price_sheet.prices[s.model_id];
    const rc = reserveCheck(billed, { tin: s.tin, cap: s.cap, price, fees, ceilings: config.ceilings });
    if (!rc.ok) { stopped = { seq, reason: "RESERVE_CHECK_FAILED", checks: rc.checks, billed: { ...billed } }; break; }
    const request = { provider: s.provider, model_id: s.model_id, input: { system: SYSTEM_PROMPT, user: s.user }, max_output_tokens: s.cap, timeout_ms: config.timeout_ms };
    const startedAt = clock();
    let res = null, parsed;
    try { res = await send(request); parsed = parseProviderResponse(s.provider, res); }
    catch (e) { parsed = { error: { code: e?.code === "TIMEOUT" ? "TIMEOUT" : "TRANSPORT_ERROR", detail: String(e?.message || e).slice(0, 200) }, usage: null }; }
    const usage = parsed.usage || null;
    const chargedIn = usage ? usage.in : s.tin, chargedOut = usage ? usage.out : s.cap;
    const costUsd = priceUsd(price, chargedIn, chargedOut);
    billed.input_tokens += chargedIn; billed.output_tokens += chargedOut; billed.usd += costUsd;
    if (parsed.error) apiErrors++;
    calls.push({
      seq, order_key: s.order_key, family: s.family, model_id: s.model_id, provider: s.provider, arm: s.arm, task_id: s.task_id, domain: s.domain,
      records_shown: s.records_shown, reasoning_allowance_tokens: s.allowance, extra_tokens: s.extra, started_at: startedAt, ended_at: clock(),
      request: { system_sha256: sha(SYSTEM_PROMPT), user_sha256: sha(s.user), max_output_tokens: s.cap, input_tokens_estimated: s.tin, reserve_usd: rc.reserve_usd },
      response: res ? { status: res.status ?? null, json: res.json ?? null } : null, error: parsed.error || null,
      raw_finish_reason: parsed.error ? null : rawFinishOf(s.provider, res, parsed), stop_details: parsed.provider_response_metadata?.stop_details ?? null,
      provider_returned_model_id: parsed.provider_returned_model_id ?? null, output: typeof parsed.output === "string" ? parsed.output : null,
      usage, usage_source: usage ? "provider" : "reserve (no usage returned)", cap_breach: Boolean(usage && usage.out > s.cap), cost_usd: costUsd,
    });
    if (apiErrors > config.halt.max_api_errors) { stopped = { seq: seq + 1, reason: "HALT_API_ERRORS", api_errors: apiErrors, billed: { ...billed } }; break; }
  }
  return {
    schema: "handover-run2-call-log/0.1-draft", harness_version: HARNESS2_VERSION, config, config_sha256: sha(Buffer.isBuffer(configBytes) ? configBytes.toString("utf8") : configBytes),
    record_source_raw_run_sha256: source.raw_run_sha256, task_manifest_sha256: heldOut.manifest.manifest_sha256, prompts: promptHashes(),
    chosen_task_ids: plan.chosen_task_ids, run_started_at: runStartedAt, run_completed_at: clock(), calls, stopped, billed, planned_calls: plan.slots.length, pre_run: pre,
  };
}

export function loadFinishMap2(path = FINISH_MAP2_PATH) { return JSON.parse(readFileSync(path, "utf8")); }
export function finishCodeOf2(call, finishMap) {
  if (call.error) return { code: "API_ERROR", raw: call.error.code };
  const row = finishMap.map?.[call.provider], raw = call.raw_finish_reason;
  if (!row || raw === null || !Object.hasOwn(row, raw)) return { code: null, raw };
  if (!FINISH_CODES.includes(row[raw])) throw new Error(`FINISH_MAP_INVALID: ${call.provider}.${raw}`);
  return { code: row[raw], raw };
}

// Deterministic: the same call log and frozen files always give the same bytes.
export function buildRawRun2(log, { finishMap = loadFinishMap2() } = {}) {
  const unmapped = [];
  const famOrder = new Map(log.config.consumer_families.map((f, i) => [f.family, i]));
  const taskOrder = new Map(log.chosen_task_ids.map((t, i) => [t, i]));
  const sorted = [...log.calls].sort((a, b) => famOrder.get(a.family) - famOrder.get(b.family) || taskOrder.get(a.task_id) - taskOrder.get(b.task_id) || ARMS.indexOf(a.arm) - ARMS.indexOf(b.arm));
  const records = sorted.map((c) => {
    const f = finishCodeOf2(c, finishMap);
    if (f.code === null) unmapped.push(`${c.provider}:${JSON.stringify(f.raw)} (${c.family}/${c.arm}/${c.task_id})`);
    const rawText = f.code === "API_ERROR" ? null : c.output;
    const ret = c.provider_returned_model_id;
    return {
      family: c.family, model_id: c.model_id, arm: c.arm, task_id: c.task_id, domain: c.domain, records_shown: c.records_shown,
      reasoning_allowance_tokens: c.reasoning_allowance_tokens, max_output_tokens: c.request.max_output_tokens, user_sha256: c.request.user_sha256,
      finish_code: f.code, raw_finish_reason: f.raw, refusal_category: c.stop_details?.category ?? null,
      raw_text: rawText, raw_text_sha256: rawText === null ? null : sha(rawText), family_mismatch: ret ? familyOfModelId(ret) !== familyOfModelId(c.model_id) : false,
    };
  });
  if (unmapped.length) throw err("UNMAPPED_FINISH_REASON", unmapped.join("; "), { unmapped });
  const rawRun = {
    schema: RAW2_SCHEMA, study_id: log.config.study_id, run_id: log.config.run_id, harness_commit: log.config.harness_commit, config_sha256: log.config_sha256,
    record_source_raw_run_sha256: log.record_source_raw_run_sha256, task_manifest_sha256: log.task_manifest_sha256, chosen_task_ids: log.chosen_task_ids,
    planned_calls: log.planned_calls, stopped: log.stopped ? { seq: log.stopped.seq, reason: log.stopped.reason } : null,
    run_started_at: log.run_started_at, run_completed_at: log.run_completed_at, records,
  };
  const bytes = canonicalJSON(rawRun);
  return { rawRun, rawRunBytes: bytes, raw_run_sha256: sha(bytes) };
}
