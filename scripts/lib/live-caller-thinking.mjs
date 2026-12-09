// THINKING ON: the reasoning settings a run may choose instead of the documented-bound ones, for the live caller
// (scripts/lib/live-caller.mjs). DRAFT, $0: data and checks only, no network.
//
// Why this exists. caps.mjs (and live-caller-openrouter.mjs) allow a model to think only where the provider documents that
// the request's output limit also bounds the thinking. That kept DeepSeek's thinking OFF and Kimi's reasoning OFF, while
// Claude thought at effort medium: the families did not work under equal conditions. On 2026-12-09 the curator decided
// (xz, "Yes, allow it", after the high-thinking re-price, reviews/agent-rounds/REPRICE-2026-12-09-high-thinking.md): a
// run may let every panel model think at HIGH effort, and where the bound is NOT documented, an overrun is an error that
// is caught after the call.
//
// What "enforced after the call" means here (live-caller.mjs does it):
//   - a call whose billed output (answer plus thinking) is above the requested cap is an error (OUTPUT_BOUND_EXCEEDED);
//   - that model is then STOPPED for the rest of the caller's life: every later call to it is refused
//     (BOUND_BROKEN_EARLIER) before anything is sent, so one model can overrun at most once per run;
//   - the most one overrun can cost is the model's documented maximum output at list price (`max_output_tokens` below),
//     reported by caller.overrunExposureUsd(model_id) so a run sheet can show it beside the ceiling.
// This is weaker than a documented bound: one call can still cost more than its pre-call worst case. The run sheet must
// say so and show the exposure.
//
// A panel entry chooses this table by sending exactly the `controls` recorded here; any other controls fall back to the
// documented-bound rule in caps.mjs or live-caller-openrouter.mjs.
export const THINKING_ON_DECIDED = Object.freeze({ on: "2026-12-09", by: "xz", words: "Yes, allow it", record: "reviews/agent-rounds/REPRICE-2026-12-09-high-thinking.md" });
export const THINKING_READ_ON = "2026-12-09";

export const THINKING_ON = Object.freeze({
  "claude-sonnet-5-5": Object.freeze({
    provider: "anthropic",
    label: "effort-high",
    controls: Object.freeze({ output_config: Object.freeze({ effort: "high" }) }),
    bound: "documented",
    max_output_tokens: null,
    basis: "Same documented bound as caps.mjs (max_tokens counts all thinking and is a strict limit); only the effort changes, from medium to high (Sonnet 5.5's default).",
    sources: Object.freeze([
      Object.freeze({ url: "https://platform.claude.com/docs/en/build-with-claude/effort", read_on: "2026-11-20", quote: "Thinking counts toward `max_tokens`" }),
    ]),
  }),
  "deepseek-v4-pro": Object.freeze({
    provider: "deepseek",
    label: "thinking-high",
    controls: Object.freeze({ reasoning_effort: "high", thinking: Object.freeze({ type: "enabled" }) }),
    bound: "enforced-after-call",
    // API reference, read 2026-12-09: max_tokens "between 1 and 384K (393216)". The docs do not say whether max_tokens
    // bounds the chain of thought. Our six closing-check calls (6 Dec) reported completion_tokens >= reasoning_tokens
    // (e.g. 18058 vs 18000), so completion_tokens includes the thinking and the after-call check sees all of it.
    max_output_tokens: 393216,
    // DeepSeek ignores temperature in thinking mode without an error; sending one would misreport what was used.
    refuse_temperature: true,
    basis: "Thinking ON at effort high. Whether max_tokens bounds the thinking is NOT documented; an overrun is caught after the call and stops the model.",
    sources: Object.freeze([
      Object.freeze({ url: "https://api-docs.deepseek.com/guides/thinking_mode", read_on: THINKING_READ_ON, quote: "{\"thinking\": {\"type\": \"enabled/disabled\"}}" }),
      Object.freeze({ url: "https://api-docs.deepseek.com/api/create-chat-completion", read_on: THINKING_READ_ON, quote: "The default effort is `high`." }),
      Object.freeze({ url: "https://api-docs.deepseek.com/api/create-chat-completion", read_on: THINKING_READ_ON, quote: "between 1 and 384K (393216)" }),
      Object.freeze({ url: "https://api-docs.deepseek.com/guides/thinking_mode", read_on: THINKING_READ_ON, quote: "will not trigger an error but will also have no effect" }),
    ]),
  }),
  "moonshotai/kimi-k3.1-pro": Object.freeze({
    provider: "openrouter",
    label: "reasoning-high",
    controls: Object.freeze({ reasoning: Object.freeze({ effort: "high" }) }),
    bound: "enforced-after-call",
    // GET /api/v1/models/moonshotai/kimi-k3.1-pro/endpoints, 2026-12-09: the pinned host (Moonshot AI, moonshotai/mxfp4)
    // lists max_completion_tokens 943718. The OpenRouter key itself has a $10 limit, a hard stop above any run.
    max_output_tokens: 943718,
    refuse_temperature: false,
    basis: "Reasoning ON at effort high. OpenRouter says max_tokens covers reasoning on MOST providers, not all; an overrun is caught after the call and stops the model.",
    sources: Object.freeze([
      Object.freeze({ url: "https://openrouter.ai/docs/guides/best-practices/reasoning-tokens.md", read_on: THINKING_READ_ON, quote: "On most providers, the request's `max_output_tokens` limit applies to reasoning and visible output combined." }),
      Object.freeze({ url: "https://openrouter.ai/api/v1/models/moonshotai/kimi-k3.1-pro/endpoints", read_on: THINKING_READ_ON, quote: "Moonshot AI moonshotai/mxfp4 max_completion_tokens 943718" }),
    ]),
  }),
});

export const thinkingOnEntry = (modelId) => (Object.hasOwn(THINKING_ON, String(modelId)) ? THINKING_ON[modelId] : null);

/** The THINKING ON entry this panel member chose (same model, same provider, exactly the recorded controls), else null. */
export function thinkingChosen({ model_id, provider, controls } = {}) {
  const e = thinkingOnEntry(model_id);
  if (!e || provider !== e.provider) return null;
  return JSON.stringify(controls ?? null) === JSON.stringify(e.controls) ? e : null;
}

/** [] when the member may be called live under THINKING ON, else the reasons it may not. */
export function thinkingProblems(m) {
  const e = thinkingChosen(m);
  if (!e) return [`${m?.model_id}: controls are not the THINKING ON controls on file (scripts/lib/live-caller-thinking.mjs)`];
  const out = [];
  if (!e.sources?.length || e.sources.some((s) => !/^https:\/\//.test(s.url || "") || !/^\d{4}-\d{2}-\d{2}$/.test(s.read_on || ""))) out.push(`${m.model_id}: THINKING ON entry lacks a dated source`);
  if (!["documented", "enforced-after-call"].includes(e.bound)) out.push(`${m.model_id}: THINKING ON entry has no bound rule`);
  if (e.bound === "enforced-after-call" && !(Number.isSafeInteger(e.max_output_tokens) && e.max_output_tokens > 0)) out.push(`${m.model_id}: an after-call bound needs the model's documented maximum output, to price one overrun`);
  return out;
}
