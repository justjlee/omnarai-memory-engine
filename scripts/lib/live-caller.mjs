// Live model caller: one wrapper over the Inheritance Study's existing adapter (scripts/inheritance-001/lib/adapters.mjs,
// last changed in 6ac4ed7, the code the paid Pilot 002 ran on), shaped for two callers that need it:
//   - the crux gate's transport (research/open-work/packages/crux-elim-gate/gate-core.mjs, runGate({ transport }))
//   - the relay audit's provider (scripts/lib/relay-audit-harness.mjs, conductRun({ provider }), PR #210)
//
// DRAFT, $0, NOT authorized for any run. Every request goes through the `post` function the caller passes in; this
// module has no network code of its own. (adapters.mjs, which it imports, loads node:https for its own postJSON; that
// function is not exported and nothing here can reach it.) The tests pass a fake `post`, so nothing here has ever
// called a provider.
//
// What is REUSED unchanged from adapters.mjs: checkLiveAuthorization (the approval / registration / argv / env / price /
// documented-cap gate), parseProviderResponse (usage, returned model id, raw stop reason), redact. From caps.mjs:
// capProblems and controlsFor (each model's documented joint bound and the reasoning controls it rests on). From
// prices.mjs: priceFor and costOf.
//
// What this ADDS (the gaps the two callers have, each named in the round-16 8B filing):
//   1. multi-turn messages (the relay audit's SINGLE arm continues one conversation); Gemini since 2026-12-11 too, as a
//      Step array that resends the earlier reply's steps verbatim (its docs require thought blocks to be resent);
//   2. one stop class per call: end | truncated | refused | error, mapped from each provider's raw stop value, with the
//      raw value kept;
//   3. a check that no tool is offered (the request body is scanned for tool keys before it is sent) and that none was
//      used (a tool call in the reply makes the call an error);
//   4. a joint bound check after the call: billed output plus thinking above the requested cap makes the call an error;
//   5. output and thinking tokens reported apart, so the two always add up to the billed output once;
//   6. a cost for every call: priced from the provider's usage at the REQUESTED model's list price (never lower), or,
//      when a call times out, loses its connection, or returns a 2xx with no usage or no JSON, charged at its pre-call
//      worst case (the adapter's guard does the same), never $0; an error reply that reports usage is charged it;
//   6b. (round 17) the reply's own model id must be the requested one, or the call is an error, never a vote; an
//      overrun stops the model before any other check can return;
//   7. one ledger record per call (request, verbatim reply, hashes, stop, tokens, cost) handed to `onRecord`.
// Every curator value (prices' date, the input-token allowance per character, the timeout) is a required argument with
// no default.
import { createHash } from "node:crypto";
import { checkLiveAuthorization, parseProviderResponse, redact, SpendRefusedError } from "../inheritance-001/lib/adapters.mjs";
import { capProblems, controlsFor } from "../inheritance-001/lib/caps.mjs";
import { priceFor, costOf } from "../inheritance-001/lib/prices.mjs";
import { OPENROUTER_BASE, isOpenRouter, openRouterEntry, openRouterControls, openRouterPrice, openRouterCapProblems } from "./live-caller-openrouter.mjs";
import { thinkingChosen, thinkingProblems } from "./live-caller-thinking.mjs";
import { effortChosen, effortProblems } from "./live-caller-effort.mjs";

// OpenRouter (added 2026-12-09, round 17, for the crux gate's third coder family): its models live in
// live-caller-openrouter.mjs, so the copied caps.mjs and prices.mjs stay byte-identical. These three helpers read that
// table first and fall back to the copies.
const controlsOf = (modelId) => openRouterControls(modelId) ?? controlsFor(modelId);
const priceOf = (modelId, onDate) => openRouterPrice(modelId, onDate) ?? priceFor(modelId, onDate);
// THINKING ON (added 2026-12-09, xz "Yes, allow it"; scripts/lib/live-caller-thinking.mjs): a panel member that sends
// exactly the THINKING ON controls is checked against that table; its route, host, provider and price checks still run
// against the documented entry, with the documented controls put back for that check only.
const documentedControlsOf = (m) => (isOpenRouter(m?.provider) ? openRouterControls(m?.model_id) : controlsFor(m?.model_id));
// EFFORT CHOICES (added 2026-12-11 for Problem 6, live-caller-effort.mjs): a member that sends exactly a recorded effort
// choice is checked against caps.mjs with the documented controls put back, plus that table's own checks. Its bound is
// the documented one, so nothing about the call's worst case changes.
const altChosen = (m) => thinkingChosen(m) || effortChosen(m);
function capProblemsOf(m) {
  if (!isOpenRouter(m?.provider) && effortChosen(m)) return [...capProblems({ ...m, controls: documentedControlsOf(m) }), ...effortProblems(m)];
  if (thinkingChosen(m)) {
    const asDocumented = { ...m, controls: documentedControlsOf(m) };
    return [...(isOpenRouter(m.provider) ? openRouterCapProblems(asDocumented) : capProblems(asDocumented)), ...thinkingProblems(m)];
  }
  return isOpenRouter(m?.provider) ? openRouterCapProblems(m) : capProblems(m);
}
function costOfAny(modelId, tin, tout, onDate) {
  const p = openRouterPrice(modelId, onDate);
  if (!p) return costOf(modelId, tin, tout, { onDate });
  return { usd: +((tin * p.in + tout * p.out) / 1e6).toFixed(6), status: "priced" };
}

export const LIVE_CALLER_VERSION = "live-caller-draft/0.4";
export const STOPS = Object.freeze(["end", "truncated", "refused", "error"]);
const sha256 = (s) => createHash("sha256").update(String(s), "utf8").digest("hex");

const KEY_NAME = Object.freeze({ anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", xai: "XAI_API_KEY", deepseek: "DEEPSEEK_API_KEY", gemini: "GEMINI_API_KEY", openrouter: "OPENROUTER_API_KEY" });
const CHAT_BASE = Object.freeze({ openai: "https://api.openai.com/v1", xai: "https://api.x.ai/v1", deepseek: "https://api.deepseek.com" });

// Keys that would offer a model a tool, in any provider's request shape. None may appear anywhere in a body.
export const TOOL_KEYS = Object.freeze(["tools", "tool_choice", "functions", "function_call", "tool_config", "tool_resources", "parallel_tool_calls", "web_search_options", "plugins", "mcp_servers", "code_execution", "google_search", "url_context"]);
export function toolKeysIn(value, path = "$") {
  const found = [];
  if (Array.isArray(value)) value.forEach((v, i) => found.push(...toolKeysIn(v, `${path}[${i}]`)));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) { if (TOOL_KEYS.includes(k)) found.push(`${path}.${k}`); found.push(...toolKeysIn(v, `${path}.${k}`)); }
  return found;
}

function checkMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return "messages must be a non-empty list";
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (!m || typeof m.content !== "string" || !["user", "assistant"].includes(m.role)) return `message ${i} must be {role: user|assistant, content: string}`;
    if (m.role !== (i % 2 === 0 ? "user" : "assistant")) return "messages must alternate user, assistant, user, ...";
  }
  if (messages.at(-1).role !== "user") return "the last message must be the user's";
  return null;
}

/** The request each provider gets. For one user message it is byte-identical to adapters.mjs createHttpsTransport (a
 *  test checks that); the only change is that a chat or Anthropic request may carry several turns. Returns
 *  { url, headers, body } or { refused: code, detail } when the request cannot be sent as asked. */
export function buildRequest({ provider, model_id, system, messages, temperature, max_tokens, controls: chosen }, keys) {
  const bad = checkMessages(messages);
  if (bad) return { refused: "BAD_MESSAGES", detail: bad };
  // `controls` is the panel member's choice (the documented ones, or THINKING ON); left out, the documented ones.
  const controls = (chosen === undefined ? controlsOf(model_id) : chosen) || {};
  const thinking = thinkingChosen({ model_id, provider, controls: chosen === undefined ? undefined : chosen });
  if (thinking?.refuse_temperature && temperature !== undefined && temperature !== null) return { refused: "TEMPERATURE_IGNORED_WHILE_THINKING", detail: `${model_id} ignores temperature in thinking mode, so none is sent` };
  const msgs = messages.map((m) => ({ role: m.role, content: m.content }));
  if (provider === "openrouter") {
    // One pinned host, no fallback to another host, reasoning as chosen (documented: off; THINKING ON: high), max_tokens
    // as the joint cap.
    const e = openRouterEntry(model_id);
    if (!e) return { refused: "NO_OPENROUTER_ENTRY", detail: String(model_id) };
    return { url: `${OPENROUTER_BASE}/chat/completions`, headers: { authorization: `Bearer ${keys.OPENROUTER_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ model: model_id, max_tokens, reasoning: (controls.reasoning ?? e.controls.reasoning), provider: e.route, ...(temperature != null ? { temperature } : {}), messages: [...(system ? [{ role: "system", content: system }] : []), ...msgs] }) };
  }
  if (provider === "anthropic") {
    // adapters.mjs never sends a sampling field to Anthropic (API 2026-10-21 rejects them). Dropping one silently would
    // misreport what was sent, so a request that asks for a temperature is refused instead.
    if (temperature !== undefined && temperature !== null) return { refused: "TEMPERATURE_NOT_SENT_TO_ANTHROPIC", detail: "adapters.mjs sends no temperature to Anthropic" };
    return { url: "https://api.anthropic.com/v1/messages", headers: { "x-api-key": keys.ANTHROPIC_API_KEY, "anthropic-version": "2026-10-21", "content-type": "application/json" },
      body: JSON.stringify({ model: model_id, max_tokens, ...(controls.output_config ? { output_config: controls.output_config } : {}), ...(system ? { system } : {}), messages: msgs }) };
  }
  if (provider === "gemini") {
    // One message: `input` is the text, byte-identical to adapters.mjs. Several turns (added 2026-12-11, Problem 6's REASK;
    // read 2026-12-11 at aistudio.google.com/api-reference/interactions-api/create-interaction, "Multi-turn"): `input` is a
    // Step array, each user turn {type: "user_input", content: [{type: "text", text}]}, and each earlier model turn is
    // the steps that reply returned, resent verbatim: the thinking guide says "You MUST always resend all `thought`
    // blocks exactly as they were received" in stateless mode (store: false, kept). An assistant message therefore
    // carries `gemini_steps` (the caller's record of that reply), and its model_output text must equal its content.
    let input = msgs[0].content;
    if (msgs.length > 1) {
      input = [];
      for (let i = 0; i < messages.length; i++) {
        const mm = messages[i];
        if (mm.role === "user") { input.push({ type: "user_input", content: [{ type: "text", text: mm.content }] }); continue; }
        const steps = mm.gemini_steps;
        if (!Array.isArray(steps) || !steps.length || steps.some((st) => !st || typeof st !== "object" || !["thought", "model_output"].includes(st.type))) return { refused: "GEMINI_STEPS_MISSING", detail: `message ${i}: a Gemini model turn must carry the steps its reply returned (thought and model_output only)` };
        const said = steps.filter((st) => st.type === "model_output").flatMap((st) => (Array.isArray(st.content) ? st.content : [])).map((c) => (c && c.type === "text" && typeof c.text === "string" ? c.text : "")).join("");
        if (said !== mm.content) return { refused: "GEMINI_STEPS_MISMATCH", detail: `message ${i}: the steps' model_output text is not the message's content` };
        input.push(...steps);
      }
    }
    return { url: "https://generativelanguage.googleapis.com/v1beta/interactions", headers: { "x-goog-api-key": keys.GEMINI_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ model: model_id, input, ...(system ? { system_instruction: system } : {}), generation_config: { max_output_tokens: max_tokens, ...(controls.thinking_level ? { thinking_level: controls.thinking_level } : {}), ...(temperature != null ? { temperature } : {}) }, store: false }) };
  }
  const base = CHAT_BASE[provider];
  if (!base) return { refused: "UNKNOWN_PROVIDER", detail: String(provider) };
  const capField = provider === "deepseek" ? "max_tokens" : "max_completion_tokens";
  const extra = { ...(controls.reasoning_effort ? { reasoning_effort: controls.reasoning_effort } : {}), ...(controls.thinking ? { thinking: controls.thinking } : {}) };
  return { url: `${base}/chat/completions`, headers: { authorization: `Bearer ${keys[KEY_NAME[provider]]}`, "content-type": "application/json" },
    body: JSON.stringify({ model: model_id, [capField]: max_tokens, ...extra, ...(temperature != null ? { temperature } : {}), messages: [...(system ? [{ role: "system", content: system }] : []), ...msgs] }) };
}

/** A tool call in the reply, or a reply part this wrapper does not know (fail closed). Returns a reason or null. */
export function toolUseIn(provider, json) {
  const d = json || {};
  if (provider === "anthropic") {
    const odd = (d.content || []).map((c) => c?.type).filter((t) => !["text", "thinking", "redacted_thinking"].includes(t));
    return odd.length ? `reply block types ${odd.join(",")}` : null;
  }
  if (provider === "gemini") {
    const odd = (d.steps || []).map((s) => s?.type).filter((t) => t != null && !["model_output", "thought"].includes(t));
    return odd.length ? `reply step types ${odd.join(",")}` : null;
  }
  const m = d.choices?.[0]?.message || {};
  if (Array.isArray(m.tool_calls) && m.tool_calls.length) return "tool_calls in the reply";
  if (m.function_call) return "function_call in the reply";
  return null;
}

/** Raw provider stop value → end | truncated | refused | error. Anything not listed is an error (fail closed). */
export function stopClass(provider, raw, json) {
  const r = typeof raw === "string" ? raw : null;
  if (provider === "anthropic") return ({ end_turn: "end", stop_sequence: "end", max_tokens: "truncated", model_context_window_exceeded: "truncated", refusal: "refused" })[r] ?? "error";
  if (provider === "gemini") return ({ completed: "end", incomplete: "truncated", STOP: "end", MAX_TOKENS: "truncated", SAFETY: "refused", RECITATION: "refused", BLOCKLIST: "refused", PROHIBITED_CONTENT: "refused", SPII: "refused" })[r] ?? "error";
  const msg = json?.choices?.[0]?.message;
  if (typeof msg?.refusal === "string" && msg.refusal.length) return "refused";
  return ({ stop: "end", length: "truncated", content_filter: "refused" })[r] ?? "error";
}

/** Thinking tokens inside the billed output, as each provider reports them. Anthropic does not report them apart:
 *  null there, and all billed output is counted as output (the sum is still the billed output). */
export function thinkingTokensOf(provider, json) {
  const u = json?.usage || {};
  if (provider === "anthropic") return null;
  if (provider === "gemini") return u.total_thought_tokens || 0;
  return u.completion_tokens_details?.reasoning_tokens || 0;
}

/** The usage a reply reports, or null when it reports none (round 17 2A, Grok Bot GB-R17-F1). adapters.mjs's
 *  parseProviderResponse turns a missing usage into 0/0; this reads the raw reply so the two can be told apart.
 *  Both the input and the billed-output figure must be numbers. */
const num = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;
// Round 18 (Manus 3A, M18-3): a reply's own total above its input plus billed output means output the parts do not show
// (reasoning reported only inside the total, for example). The output is then taken as total minus input, the
// conservative reading, and the reply is marked inconsistent (an error, never a vote). Round 18 (Grok Bot, N-N1): a real
// prompt is never 0 input tokens, so an input of 0 is treated as no usage at all (worst case).
const reconcile = (inTok, outTok, total) => (num(total) && total - inTok > outTok ? { in: inTok, out: total - inTok, inconsistent: true, reported_out: outTok, total } : { in: inTok, out: outTok, inconsistent: false });
export function usageReported(provider, json) {
  const d = json && typeof json === "object" ? json : null;
  if (!d) return null;
  const pos = (x) => num(x) && x > 0;
  if (provider === "anthropic") return pos(d.usage?.input_tokens) && num(d.usage?.output_tokens) ? reconcile(d.usage.input_tokens, d.usage.output_tokens, null) : null;
  if (provider === "gemini") {
    if (d.usage && pos(d.usage.total_input_tokens) && num(d.usage.total_output_tokens)) return reconcile(d.usage.total_input_tokens, d.usage.total_output_tokens + (num(d.usage.total_thought_tokens) ? d.usage.total_thought_tokens : 0), d.usage.total_tokens);
    const u = d.usageMetadata;
    return u && pos(u.promptTokenCount) ? reconcile(u.promptTokenCount, (num(u.candidatesTokenCount) ? u.candidatesTokenCount : 0) + (num(u.thoughtsTokenCount) ? u.thoughtsTokenCount : 0), u.totalTokenCount) : null;
  }
  if (!(pos(d.usage?.prompt_tokens) && num(d.usage?.completion_tokens))) return null;
  const reasoning = num(d.usage.completion_tokens_details?.reasoning_tokens) ? d.usage.completion_tokens_details.reasoning_tokens : 0;
  return reconcile(d.usage.prompt_tokens, d.usage.completion_tokens + (provider === "xai" ? reasoning : 0), d.usage.total_tokens);
}
/** OpenRouter's own charge for a call, when it reports one. */
const reportedCost = (provider, json) => (isOpenRouter(provider) && num(json?.usage?.cost) ? json.usage.cost : null);
/** Same model by base id: a "models/" prefix or a dated suffix (-YYYYMMDD or -YYYY-MM-DD) is ignored, as prices.mjs does. */
// A dated snapshot id names its base model: -YYYYMMDD, -YYYY-MM-DD, or xAI's short -MMDD (e.g. grok-4.20-0309; B2, round
// 36b item 12A, Buffy: a correct grok-4.7-1212 reply was scored INVALID). MMDD must be a real month and day.
const baseModelId = (id) => String(id || "").replace(/^models\//, "").replace(/-(\d{8}|\d{4}-\d{2}-\d{2}|(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]))$/, "");
export { baseModelId };
export const sameModel = (requested, returned) => typeof returned === "string" && returned.length > 0 && baseModelId(requested) === baseModelId(returned);

/** Build the caller. Every argument is required; nothing has a default.
 *  authorization  passed unchanged to adapters.mjs checkLiveAuthorization (approval, preregistration, plan, planSha256, argv, env)
 *  panel          [{ model_id, provider, controls }], the same models as authorization.plan.models
 *  keys           { ANTHROPIC_API_KEY, ... } for the panel's providers; sent only in headers, never recorded
 *  post           (url, headers, body, timeoutMs) → { status, headers, json, text, duration_ms }, rejects with code TIMEOUT on a timeout
 *  priceDate      YYYY-MM-DD, the day whose list prices apply (prices.mjs tiers)
 *  inputTokensPerChar  the worst-case input tokens per prompt character used in the pre-call worst case
 *  timeoutMs      per call
 *  onRecord       (record) => void, called once per call, before the call returns
 *  now            () => ISO-8601 time */
export function createLiveCaller({ authorization, panel, keys, post, priceDate, inputTokensPerChar, timeoutMs, onRecord, now } = {}) {
  // adapters.mjs's gate knows only caps.mjs and prices.mjs, so it checks the plan without the OpenRouter models, and
  // the same checks for those are made here: approval lists the model, a dated documented bound, a price.
  // A THINKING ON model goes to that gate with its documented controls (so its provider, source and price checks run
  // there) and its THINKING ON controls are checked here.
  const plan = authorization?.plan;
  const orModels = (plan?.models || []).filter((m) => isOpenRouter(m?.provider));
  const thinkingModels = (plan?.models || []).filter((m) => !isOpenRouter(m?.provider) && thinkingChosen(m));
  const effortModels = (plan?.models || []).filter((m) => !isOpenRouter(m?.provider) && effortChosen(m));
  const gateModels = (plan?.models || []).filter((m) => !isOpenRouter(m?.provider)).map((m) => (altChosen(m) ? { ...m, controls: documentedControlsOf(m) } : m));
  const missing = checkLiveAuthorization(authorization ? { ...authorization, plan: plan ? { ...plan, models: gateModels } : plan } : {});
  for (const m of thinkingModels) missing.push(...thinkingProblems(m));
  for (const m of effortModels) missing.push(...effortProblems(m));
  for (const m of orModels) {
    if (!(authorization.approval?.models || []).includes(m.model_id)) missing.push(`approval does not list model ${m.model_id}`);
    if (!openRouterPrice(m.model_id, "9999-12-31")) missing.push(`no price on file for ${m.model_id}`);
    missing.push(...capProblemsOf(m));
  }
  if (missing.length) throw new SpendRefusedError(missing);
  const problems = [];
  if (!Array.isArray(panel) || panel.length === 0) problems.push("panel is required");
  const planIds = (authorization.plan?.models || []).map((m) => m.model_id).sort();
  const panelIds = (panel || []).map((m) => m?.model_id).sort();
  if (new Set(panelIds).size !== panelIds.length) problems.push("panel lists a model twice");
  if (JSON.stringify(planIds) !== JSON.stringify(panelIds)) problems.push("panel and the approved plan name different models");
  if (typeof priceDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(priceDate)) problems.push("priceDate (YYYY-MM-DD) is required");
  if (!(typeof inputTokensPerChar === "number" && Number.isFinite(inputTokensPerChar) && inputTokensPerChar > 0)) problems.push("inputTokensPerChar is required (a number > 0)");
  if (!(Number.isSafeInteger(timeoutMs) && timeoutMs > 0)) problems.push("timeoutMs is required (a positive integer)");
  if (typeof post !== "function") problems.push("post is required");
  if (typeof onRecord !== "function") problems.push("onRecord is required");
  if (typeof now !== "function") problems.push("now is required");
  for (const m of panel || []) {
    problems.push(...capProblemsOf(m));
    if (!priceOf(m.model_id, priceDate)) problems.push(`no price on file for ${m.model_id} on ${priceDate}`);
    const k = KEY_NAME[m.provider];
    if (!k || typeof keys?.[k] !== "string" || keys[k].length < 8) problems.push(`no key given for provider ${m.provider}`);
  }
  if (problems.length) throw new SpendRefusedError(problems);
  const byModel = new Map(panel.map((m) => [m.model_id, Object.freeze({ ...m })]));
  const secrets = Object.values(keys).filter((s) => typeof s === "string");
  // A model whose billed output went above its cap once is stopped for the rest of this caller's life (any model; for a
  // THINKING ON model with an after-call bound this is the rule that makes one overrun the most a run can see).
  // A model whose reply came from a host other than the pinned one is stopped the same way (round 18, Vibe's condition):
  // a wrong or missing host field then costs one call, not the run. The first reason recorded is kept.
  const stopped = new Map();
  const stopModel = (model_id, code, detail) => { if (!stopped.has(model_id)) stopped.set(model_id, { code, detail }); };
  const controlsChosen = (m) => (Object.hasOwn(m, "controls") ? m.controls : controlsOf(m.model_id));

  /** The most ONE overrun can cost for this model: $0 where the bound is documented, else its documented maximum
   *  output at list price (a THINKING ON model with an after-call bound). */
  function overrunExposureUsd(model_id) {
    const m = byModel.get(model_id);
    if (!m) return null;
    const t = thinkingChosen(m);
    if (!t || t.bound === "documented") return 0;
    const p = priceOf(model_id, priceDate);
    return p ? +((t.max_output_tokens * p.out) / 1e6).toFixed(6) : null;
  }

  /** The most one call can cost: every prompt character at the allowance, plus the whole output cap, at list price. */
  function worstCaseUsd(model_id, promptChars, maxTokens) {
    const p = priceOf(model_id, priceDate);
    if (!p || !byModel.has(model_id)) return null;
    return (Math.ceil(promptChars * inputTokensPerChar) * p.in + maxTokens * p.out) / 1e6;
  }

  async function call({ model_id, system = null, messages, temperature, max_tokens, meta = null }) {
    const started_at = now();
    const m = byModel.get(model_id);
    const rec = { schema: LIVE_CALLER_VERSION, model_id, provider: m?.provider ?? null, controls: m ? controlsChosen(m) : null, bound: m ? (thinkingChosen(m)?.bound ?? "documented") : null, max_tokens, meta, started_at, served_by: null, provider_reported_cost_usd: null,
      request_sha256: null, request_body: null, http_status: null, request_id: null, returned_model_id: null, duration_ms: null,
      provider_stop: null, stop: "error", error_code: null, error_detail: null, text: "", reply_sha256: sha256(""),
      input_tokens: null, billed_output_tokens: null, output_tokens: 0, thinking_tokens: 0, thinking_reported: null,
      cost_usd: 0, cost_status: "not-sent", cost_over_worst_case: false, worst_case_usd: null, ended_at: null };
    const done = () => { rec.reply_sha256 = sha256(rec.text); rec.ended_at = now(); onRecord(structuredClone(rec)); return rec; };
    const refuse = (code, detail) => { rec.error_code = code; rec.error_detail = detail; return done(); };
    if (!m) return refuse("MODEL_NOT_ON_PANEL", String(model_id));
    if (stopped.has(model_id)) return refuse(stopped.get(model_id).code, stopped.get(model_id).detail);
    if (!(Number.isSafeInteger(max_tokens) && max_tokens > 0)) return refuse("BAD_MAX_TOKENS", String(max_tokens));
    const req = buildRequest({ provider: m.provider, model_id, system, messages, temperature, max_tokens, controls: controlsChosen(m) }, keys);
    if (req.refused) return refuse(req.refused, req.detail);
    const tools = toolKeysIn(JSON.parse(req.body));
    if (tools.length) return refuse("TOOL_OFFERED", tools.join(","));
    rec.request_body = req.body;
    rec.request_sha256 = sha256(req.body);
    const promptChars = (system ? system.length : 0) + messages.reduce((t, x) => t + x.content.length, 0);
    rec.worst_case_usd = +worstCaseUsd(model_id, promptChars, max_tokens).toFixed(8);

    let res;
    try {
      res = await post(req.url, req.headers, req.body, timeoutMs);
    } catch (e) {
      // No usage came back, but the provider may still bill the call: it is charged at its worst case (adapters.mjs
      // createSpendGuard().assume does the same), and marked as assumed.
      rec.error_code = e?.code === "TIMEOUT" ? "TIMEOUT" : "TRANSPORT_ERROR";
      rec.error_detail = redact(e?.message, secrets).slice(0, 200);
      rec.cost_usd = rec.worst_case_usd;
      rec.cost_status = "assumed-worst-case";
      return done();
    }
    rec.http_status = res?.status ?? null;
    const r = parseProviderResponse(m.provider, res || {});
    rec.request_id = r.request_id ?? null;
    rec.duration_ms = r.duration_ms ?? null;
    const okStatus = Number.isInteger(res?.status) && res.status >= 200 && res.status < 300;
    if (r.error) {
      rec.error_code = r.error.code;
      rec.error_detail = r.error.detail ? redact(r.error.detail, secrets).slice(0, 200) : null;
      // Round 17 2A (Grok Bot, GB-R17-F1 / P3; NOTE N6): an error answer that still reports usage is charged that usage
      // (at the requested model's list price, or the provider's own charge when higher), never $0. An error answer with
      // no usage is priced at 0, as adapters.mjs createSpendGuard().record prices it, except a 2xx one: a 200 that carries
      // an error object may still have been billed, so it is charged its worst case.
      // Round 18 (Grok Bot, N-B1 / GB-R18-V2): an overrun reported on an error reply stops the model too.
      // Round 18 (Manus 3A, M18-1b): a provider's own charge with no token counts is never discarded.
      const u = usageReported(m.provider, res?.json);
      const reported = reportedCost(m.provider, res?.json);
      if (u) {
        const c = costOfAny(model_id, u.in, u.out, priceDate);
        rec.input_tokens = u.in; rec.billed_output_tokens = u.out;
        rec.cost_usd = Math.max(c.usd === null ? rec.worst_case_usd : c.usd, reported ?? 0);
        rec.cost_status = c.usd === null ? "unpriced-charged-worst-case" : "error-usage-charged";
        if (u.out > max_tokens) stopModel(model_id, "BOUND_BROKEN_EARLIER", `billed ${u.out} > cap ${max_tokens} on an error reply at ${started_at}`);
      } else if (reported !== null && reported > (okStatus ? rec.worst_case_usd : 0)) { rec.cost_usd = reported; rec.cost_status = "provider-reported-charged"; }
      else if (okStatus) { rec.cost_usd = rec.worst_case_usd; rec.cost_status = "assumed-worst-case"; }
      else rec.cost_status = "error-no-usage";
      if (reported !== null) rec.provider_reported_cost_usd = reported;
      return done();
    }
    // Round 17 2A (Grok Bot, GB-R17-F1, both reviewers' B1): a 2xx reply with no usage block, or a body that is not JSON,
    // is never priced $0 and never counted as an answer. It is an error, charged at its pre-call worst case, and marked
    // assumed so the gate charges the coder's pinned estimate (gate C2).
    if (!usageReported(m.provider, res?.json)) {
      rec.returned_model_id = r.provider_returned_model_id ?? null;
      rec.text = typeof r.output === "string" ? r.output : "";
      rec.error_code = res?.json && typeof res.json === "object" ? "NO_USAGE" : "NOT_JSON";
      rec.error_detail = "a 2xx reply with no usage: charged at its pre-call worst case";
      rec.cost_usd = rec.worst_case_usd;
      rec.cost_status = "assumed-worst-case";
      const reported = reportedCost(m.provider, res?.json);
      if (reported !== null) { rec.provider_reported_cost_usd = reported; if (reported > rec.cost_usd) { rec.cost_usd = reported; rec.cost_status = "provider-reported-charged"; } }
      return done();
    }
    const ur = usageReported(m.provider, res.json);
    rec.returned_model_id = r.provider_returned_model_id;
    rec.text = typeof r.output === "string" ? r.output : "";
    // Gemini (2026-12-11): the reply's own steps, verbatim, for a later turn of the same session to resend (buildRequest).
    if (m.provider === "gemini" && Array.isArray(res.json?.steps)) rec.gemini_steps = structuredClone(res.json.steps);
    const meta2 = r.provider_response_metadata || {};
    rec.provider_stop = meta2.stop_reason ?? meta2.finish_reason ?? null;
    rec.stop = stopClass(m.provider, rec.provider_stop, res.json);
    rec.input_tokens = Math.max(r.usage.in, ur.in);
    rec.billed_output_tokens = Math.max(r.usage.out, ur.out);
    const th = thinkingTokensOf(m.provider, res.json);
    rec.thinking_reported = th !== null;
    rec.thinking_tokens = th === null ? 0 : Math.min(th, r.usage.out);
    rec.output_tokens = r.usage.out - rec.thinking_tokens;
    // Round 17 2A (Grok Bot, NOTE N3): thinking reported above the billed output means the provider's usage does not
    // add up the way the bound assumes; the larger figure is billed and checked against the cap.
    const billedOut = Math.max(r.usage.out, ur.out, th || 0);
    // Round 17 2A (Grok Bot, GB-R17-F2): the cost is always taken at the REQUESTED model's list price (or the returned
    // model's, when that is higher), so a reply naming a cheaper model can never lower it.
    const c = costOfAny(model_id, rec.input_tokens, billedOut, priceDate);
    const cReturned = r.provider_returned_model_id && priceOf(r.provider_returned_model_id, priceDate) ? costOfAny(r.provider_returned_model_id, rec.input_tokens, billedOut, priceDate) : null;
    rec.cost_usd = c.usd === null ? null : Math.max(c.usd, cReturned?.usd ?? 0);
    rec.cost_status = c.usd === null ? "unpriced" : "priced";
    if (c.usd === null) { rec.cost_usd = rec.worst_case_usd; rec.cost_status = "unpriced-charged-worst-case"; }
    // The overrun stop is set as soon as usage is read, before any other check can return (Grok Bot, round 17 2A: B2 of
    // the second filing, N1 of the first): an overrun must stop the model whatever else is wrong with the reply.
    const overrun = billedOut > max_tokens;
    if (overrun) stopModel(model_id, "BOUND_BROKEN_EARLIER", `billed ${billedOut} > cap ${max_tokens} at ${started_at}`);
    // The pre-call worst case rests on the input-token allowance per character; a priced call above it is flagged so a
    // run sheet can see that the allowance was too low (the gate halts on its own when a cost exceeds the pinned estimate).
    rec.cost_over_worst_case = rec.cost_status === "priced" && rec.cost_usd > rec.worst_case_usd;
    if (isOpenRouter(m.provider)) {
      // OpenRouter reports which host served the call and what it charged. The higher of its charge and the list price
      // is the cost (the safe direction for a cap). A reply from any host but the pinned one, or one that reports
      // reasoning tokens although reasoning was switched off, is an error: its bound is not the one on file.
      rec.served_by = typeof res.json?.provider === "string" ? res.json.provider : null;
      const reported = res.json?.usage?.cost;
      if (typeof reported === "number" && Number.isFinite(reported)) { rec.provider_reported_cost_usd = reported; if (rec.cost_status === "priced" && reported > rec.cost_usd) rec.cost_usd = reported; }
      const e = openRouterEntry(model_id);
      if (rec.served_by !== e.host_name) {
        rec.stop = "error"; rec.error_code = "WRONG_HOST"; rec.error_detail = `served by ${rec.served_by}, pinned ${e.host_name}`;
        stopModel(model_id, "WRONG_HOST_EARLIER", `served by ${rec.served_by}, pinned ${e.host_name}, at ${started_at}`);
        return done();
      }
      // Reasoning off means no reasoning at all: reasoning tokens, or reasoning TEXT with no token count (Grok Bot, round
      // 17 2A, NOTE N5), are both errors.
      const msg = res.json?.choices?.[0]?.message || {};
      const reasoningText = (typeof msg.reasoning === "string" && msg.reasoning.length > 0) || (Array.isArray(msg.reasoning_details) && msg.reasoning_details.length > 0);
      if (controlsChosen(m)?.reasoning?.effort === "none" && ((th || 0) > 0 || reasoningText)) { rec.stop = "error"; rec.error_code = "REASONING_NOT_OFF"; rec.error_detail = (th || 0) > 0 ? `${th} reasoning tokens with reasoning switched off` : "reasoning text with reasoning switched off"; return done(); }
    }
    // The reply's own model id must be the requested one (by base id: a dated suffix or a "models/" prefix is allowed).
    // A reply that names another model, or none, is an error, never a vote (Grok Bot, round 17 2A, GB-R17-F2: the same
    // custody class as Dot's D16-1 on the scorer, one layer earlier).
    if (!sameModel(model_id, r.provider_returned_model_id)) { rec.stop = "error"; rec.error_code = "WRONG_MODEL"; rec.error_detail = `reply names ${r.provider_returned_model_id ?? "no model"}, requested ${model_id}`; return done(); }
    if (th !== null && th > r.usage.out) { rec.stop = "error"; rec.error_code = "THINKING_ABOVE_BILLED"; rec.error_detail = `thinking ${th} > billed output ${r.usage.out}`; return done(); }
    const tool = toolUseIn(m.provider, res.json);
    if (tool) { rec.stop = "error"; rec.error_code = "TOOL_USED"; rec.error_detail = tool; }
    // Checked even when a tool was also used: an overrun is always an error (the stop was set above).
    if (overrun && !tool) { rec.stop = "error"; rec.error_code = "OUTPUT_BOUND_EXCEEDED"; rec.error_detail = `billed ${billedOut} > cap ${max_tokens}`; }
    if (ur.inconsistent && !rec.error_code) { rec.stop = "error"; rec.error_code = "USAGE_INCONSISTENT"; rec.error_detail = `total ${ur.total} > input ${ur.in} + output ${ur.reported_out}: billed as ${ur.out} output`; }
    return done();
  }
  return Object.freeze({ kind: "live", panel: [...byModel.values()], worstCaseUsd, overrunExposureUsd, call });
}

// ── Adapter 1: the crux gate's transport ─────────────────────────────────────────────────────────────────────────────
// runGate calls transport({ model_id, system_prompt, user_prompt, max_output_tokens, reasoning, temperature?, ... }) and
// reads { http_status, stop_reason, finish_reason, input_tokens, output_tokens, reasoning_tokens, cost_usd, text,
// error_kind, error_code, error_message }.
// Checked before any call: every coder's model is on the caller's panel; the gate's `reasoning` label for that model is
// the one the run sheet says the documented controls stand for (`reasoningLabels`, required); a coder that pins
// send_temperature_zero on Anthropic is refused (adapters.mjs never sends it a temperature); and each coder's pinned
// estimated_call_usd is at least this caller's worst case for its longest prompt, so the gate's own pre-call cap check
// rests on a sound number.
// Round 18 (Duet 8A, Grok Bot's R6 NOTE): every coder must state its reasoning label and its max_output_tokens. The gate
// itself falls back to "lowest" and 4096 when either is missing; here a missing one is refused, so the label checked and
// the cap priced are always the ones the run sheet wrote down. The transport also refuses a request whose cap or label
// differs from the checked coder's.
// Round 18 (Vibe's condition): a reply from a host other than the pinned one (WRONG_HOST, a wrong or missing host field)
// reaches the gate with cost_usd null. The gate halts on that (COST_INVALID) before its next call, charging the coder's
// pinned estimate, which is at or above this caller's worst case. The call's own cost stays in the caller's ledger. So a
// wrong host field costs one call, not the run. The halt is the gate's only one a transport can cause before the next
// call; the runner names the real cause in its summary.
const GATE_FINISH = Object.freeze({ end: "stop", truncated: "max_output_tokens", refused: "refusal", error: "error" });
export function gateTransport({ caller, coders, reasoningLabels, longestPromptChars } = {}) {
  const problems = [];
  if (!caller || typeof caller.call !== "function") problems.push("caller is required");
  if (!Array.isArray(coders) || !coders.length) problems.push("coders (every model coder the run may use) are required");
  if (!reasoningLabels || typeof reasoningLabels !== "object") problems.push("reasoningLabels { model_id: label } is required");
  if (!(Number.isSafeInteger(longestPromptChars) && longestPromptChars > 0)) problems.push("longestPromptChars is required");
  const onPanel = new Map((caller?.panel || []).map((m) => [m.model_id, m]));
  for (const c of coders || []) {
    const m = onPanel.get(c.model_id);
    if (!m) { problems.push(`coder ${c.model_id} is not on the caller's panel`); continue; }
    if (typeof c.reasoning !== "string" || !c.reasoning) problems.push(`coder ${c.model_id}: no reasoning label (the gate would default to "lowest")`);
    if (!(Number.isSafeInteger(c.max_output_tokens) && c.max_output_tokens > 0)) problems.push(`coder ${c.model_id}: no max_output_tokens (the gate would default to 4096)`);
    const label = c.reasoning;
    if (!Object.hasOwn(reasoningLabels || {}, c.model_id) || reasoningLabels[c.model_id] !== label) problems.push(`coder ${c.model_id}: reasoning "${label}" is not the label the run sheet gives its documented controls`);
    if (m.provider === "anthropic" && c.send_temperature_zero === true) problems.push(`coder ${c.model_id}: send_temperature_zero is true, but no temperature is ever sent to Anthropic`);
    if (thinkingChosen(m)?.refuse_temperature && c.send_temperature_zero === true) problems.push(`coder ${c.model_id}: send_temperature_zero is true, but ${c.model_id} ignores temperature while thinking (THINKING ON)`);
    const worst = Number.isSafeInteger(c.max_output_tokens) && c.max_output_tokens > 0 ? caller.worstCaseUsd(c.model_id, longestPromptChars, c.max_output_tokens) : null;
    if (!(typeof c.estimated_call_usd === "number" && worst !== null && c.estimated_call_usd >= worst)) problems.push(`coder ${c.model_id}: estimated_call_usd ${c.estimated_call_usd} is below this caller's worst case ${worst}`);
  }
  if (problems.length) throw new SpendRefusedError(problems);
  const allowed = new Map(coders.map((c) => [c.model_id, c]));
  return async function transport(request) {
    if (!allowed.has(request.model_id)) throw Object.assign(new Error(`model ${request.model_id} is not a checked coder`), { code: "NOT_A_CHECKED_CODER" });
    const checked = allowed.get(request.model_id);
    if (request.max_output_tokens !== checked.max_output_tokens || (Object.hasOwn(request, "reasoning") && request.reasoning !== checked.reasoning)) throw Object.assign(new Error(`model ${request.model_id}: the gate asked for cap ${request.max_output_tokens} and reasoning "${request.reasoning}", not the checked ${checked.max_output_tokens} and "${checked.reasoning}"`), { code: "NOT_THE_CHECKED_SETTINGS" });
    const temperature = Object.hasOwn(request, "temperature") ? request.temperature : undefined;
    const rec = await caller.call({ model_id: request.model_id, system: request.system_prompt, messages: [{ role: "user", content: request.user_prompt }], temperature, max_tokens: request.max_output_tokens, meta: { gate: request._meta ?? null, item_id: request.item_id, attempt: request.attempt, coder_id: request.coder_id } });
    const out = { http_status: rec.http_status, stop_reason: rec.provider_stop, finish_reason: GATE_FINISH[rec.stop], input_tokens: rec.input_tokens, output_tokens: rec.output_tokens, reasoning_tokens: rec.thinking_tokens,
      // A refused or failed reply never reaches the parser as a vote; its verbatim text is in the caller's ledger.
      text: rec.stop === "end" || rec.stop === "truncated" ? rec.text : "" };
    // A priced call reports its cost. A call that returned no usage omits cost_usd, so the gate charges the coder's
    // pinned worst case and counts it in cost_unreported_calls (gate C2).
    // Round 18 (Grok Bot N-B1 / GB-R18-V1, Manus M18-5): every cost the caller charged from the reply itself reaches the
    // gate, so a cost above the coder's pinned estimate halts it (COST_ESTIMATE_EXCEEDED). Only "assumed-worst-case"
    // (no usage and no provider charge) is omitted: the gate then charges the pinned estimate, which is at least that.
    if (["priced", "error-no-usage", "error-usage-charged", "unpriced-charged-worst-case", "provider-reported-charged"].includes(rec.cost_status)) out.cost_usd = rec.cost_usd;
    if (rec.error_code === "WRONG_HOST" || rec.error_code === "WRONG_HOST_EARLIER") out.cost_usd = null;   // the gate halts (see above)
    if (rec.error_code === "TIMEOUT") { out.error_kind = "timeout"; out.error_code = "ETIMEDOUT"; }
    else if (rec.error_code === "TRANSPORT_ERROR") { out.error_kind = "network"; out.error_code = "ECONNRESET"; }
    else if (rec.error_code) { out.error_code = rec.error_code; }
    if (rec.error_detail) out.error_message = rec.error_detail;
    return out;
  };
}

// ── Adapter 2: the relay audit's provider ────────────────────────────────────────────────────────────────────────────
// conductRun calls provider.call({ family, model, system, messages, maxTokens, meta }) and wants { text, stop,
// output_tokens, thinking_tokens, cost_usd } with every field present; a throw or a wrong shape is saved as an error
// at cost $0. This adapter never throws, and a call that returned no usage carries its worst case as its cost.
export function relayProvider({ caller, families } = {}) {
  if (!caller || typeof caller.call !== "function") throw new Error("relayProvider: caller is required");
  if (!families || typeof families !== "object") throw new Error("relayProvider: families { family: model_id } is required (the registration's models)");
  const onPanel = new Set(caller.panel.map((m) => m.model_id));
  const off = Object.entries(families).filter(([, model]) => !onPanel.has(model));
  if (off.length) throw new SpendRefusedError(off.map(([f, model]) => `family ${f}: model ${model} is not on the caller's panel`));
  return Object.freeze({
    kind: "real",
    worstCaseUsd({ family, model, promptChars, maxTokens }) {
      if (families[family] !== model) return NaN; // conductRun refuses a non-number, so a mismatch stops the run
      return caller.worstCaseUsd(model, promptChars, maxTokens);
    },
    async call({ family, model, system, messages, maxTokens, meta }) {
      if (families[family] !== model) return { text: "", stop: "error", output_tokens: 0, thinking_tokens: 0, cost_usd: 0 };
      const rec = await caller.call({ model_id: model, system, messages, max_tokens: maxTokens, meta: { ...(meta || {}), family } });
      return { text: rec.text, stop: rec.stop, output_tokens: rec.output_tokens, thinking_tokens: rec.thinking_tokens, cost_usd: rec.cost_usd };
    },
  });
}
