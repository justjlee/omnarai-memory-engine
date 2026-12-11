// OpenRouter models for the live caller (scripts/lib/live-caller.mjs). DRAFT, $0: data and checks only, no network.
//
// Why a separate table: scripts/inheritance-001/lib/caps.mjs and prices.mjs are byte-identical copies whose canonical
// home is branch inheritance-001-sync, so they are not edited here. A model reached through OpenRouter gets its entry
// in this file instead, under the same rule caps.mjs states: it may be called live only if a dated provider document
// shows that the request's output limit bounds ALL billed output, and the request sends the controls recorded here.
//
// Each entry also pins the ROUTE: OpenRouter serves one model from many hosts at different prices and precisions. A
// call is sent to the one host named here, with fallbacks to other hosts switched off, and a reply that reports any
// other host is an error. The price is that host's list price as published by OpenRouter on the day read.
//
// Added 2026-12-09 by Claude Code for the crux gate's third coder family (xz: "build it, Kimi", decision sitting 6,
// D10). Re-read every source before a live run; change an entry only with a dated line here.
export const OPENROUTER_READ_ON = "2026-12-09";
export const OPENROUTER_BASE = "https://openrouter.ai/api/v1";

const SRC = Object.freeze({
  budget: Object.freeze({ url: "https://openrouter.ai/docs/guides/best-practices/reasoning-tokens.md", read_on: OPENROUTER_READ_ON, quote: "On Chat Completions (`/api/v1/chat/completions`), the same budget is `max_tokens`" }),
  most: Object.freeze({ url: "https://openrouter.ai/docs/guides/best-practices/reasoning-tokens.md", read_on: OPENROUTER_READ_ON, quote: "On most providers, the request's `max_output_tokens` limit applies to reasoning and visible output combined." }),
  off: Object.freeze({ url: "https://openrouter.ai/docs/guides/best-practices/reasoning-tokens.md", read_on: OPENROUTER_READ_ON, quote: "Disables reasoning entirely" }),
  pin: Object.freeze({ url: "https://openrouter.ai/docs/guides/routing/provider-selection.md", read_on: OPENROUTER_READ_ON, quote: "Whether to allow backup providers when the primary is unavailable." }),
});

export const OPENROUTER_MODELS = Object.freeze({
  "moonshotai/kimi-k3.1-pro": Object.freeze({
    provider: "openrouter",
    family: "Moonshot",
    api: "POST https://openrouter.ai/api/v1/chat/completions",
    cap_field: "max_tokens",
    cap_includes_reasoning: true,
    cap_enforced: true,
    status: "from docs, reasoning switched OFF (effort none), host pinned",
    // OpenRouter says the budget covers reasoning on MOST providers, not all. So reasoning is switched off (the model
    // marks it not mandatory and accepts effort "none"), and the caller also treats any reported reasoning token as an
    // error and any billed output above the cap as an error, as for every other model.
    controls: Object.freeze({ reasoning: Object.freeze({ effort: "none" }) }),
    route: Object.freeze({ order: Object.freeze(["moonshotai/mxfp4"]), only: Object.freeze(["moonshotai/mxfp4"]), allow_fallbacks: false, require_parameters: true }),
    host_name: "Moonshot AI",
    // GET /api/v1/models/moonshotai/kimi-k3.1-pro/endpoints, 2026-12-09: Moonshot AI moonshotai/mxfp4, prompt 0.000002,
    // completion 0.00001 USD per token; models API: reasoning {mandatory: false, supported_efforts [max, high, low, none]}.
    prices: Object.freeze([Object.freeze({ from: "2026-12-09", in: 2, out: 10 })]),
    sources: Object.freeze([SRC.budget, SRC.most, SRC.off, SRC.pin,
      Object.freeze({ url: "https://openrouter.ai/api/v1/models/moonshotai/kimi-k3.1-pro/endpoints", read_on: OPENROUTER_READ_ON, quote: "Moonshot AI moonshotai/mxfp4 prompt 0.000002 completion 0.00001" })]),
  }),
});

export const isOpenRouter = (provider) => provider === "openrouter";
export const openRouterEntry = (modelId) => (Object.hasOwn(OPENROUTER_MODELS, String(modelId)) ? OPENROUTER_MODELS[modelId] : null);
export const openRouterControls = (modelId) => openRouterEntry(modelId)?.controls ?? null;
export function openRouterPrice(modelId, onDate) {
  const e = openRouterEntry(modelId);
  const t = e?.prices.filter((x) => x.from <= onDate).at(-1);
  return t ? { in: t.in, out: t.out } : null;
}
/** [] when the model may be called live through OpenRouter, else the reasons it may not (same tests as caps.mjs). */
export function openRouterCapProblems({ model_id, provider, controls }) {
  const e = openRouterEntry(model_id);
  if (!e) return [`no documented, enforced output bound on file for ${model_id} through OpenRouter (scripts/lib/live-caller-openrouter.mjs)`];
  const out = [];
  if (e.cap_enforced !== true) out.push(`${model_id}: output cap is not enforced`);
  if (!e.sources?.length || e.sources.some((s) => !/^https:\/\//.test(s.url || "") || !/^\d{4}-\d{2}-\d{2}$/.test(s.read_on || ""))) out.push(`${model_id}: entry lacks a dated source`);
  if (provider !== "openrouter") out.push(`${model_id}: plan provider ${provider} is not openrouter`);
  if (JSON.stringify(controls ?? null) !== JSON.stringify(e.controls ?? null)) out.push(`${model_id}: the plan's reasoning controls differ from the documented ones the cap relies on`);
  if (e.route?.allow_fallbacks !== false || !e.route?.only?.length) out.push(`${model_id}: route must pin one host with fallbacks off`);
  if (typeof e.host_name !== "string" || !e.host_name) out.push(`${model_id}: no host name to check replies against`);
  return out;
}
