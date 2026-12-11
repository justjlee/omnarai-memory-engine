// DOCUMENTED-BOUND EFFORT CHOICES: reasoning settings a run may choose instead of the ones caps.mjs records, for the live
// caller (scripts/lib/live-caller.mjs). DRAFT, $0: data and checks only, no network.
//
// Why this exists. caps.mjs records ONE set of reasoning controls per model (the Inheritance study's), and the caller
// refuses a plan whose controls differ, because a bound documented for one setting need not hold for another. Problem 6
// (correction-relay-001, DL-0082 item 3) runs gpt-6.1-sol at its lowest effort, "low", not caps.mjs's "medium". OpenAI
// documents that max_completion_tokens bounds visible output AND reasoning tokens, with no exception by effort, and that
// GPT-6.1 Sol supports "low". So the same documented bound holds at "low". This table records that, with its sources.
//
// Unlike THINKING ON (live-caller-thinking.mjs), nothing here is "enforced after the call": every entry's bound is the
// provider's documented one, so a call's pre-call worst case is its true maximum. caps.mjs stays byte-identical to the
// Inheritance study's copy.
//
// A panel entry chooses this table by sending exactly the `controls` recorded here; any other controls fall back to the
// caps.mjs rule.
export const EFFORT_READ_ON = "2026-12-11";

export const EFFORT_CHOICES = Object.freeze({
  "gpt-6.1-sol": Object.freeze({
    provider: "openai",
    label: "effort-low",
    controls: Object.freeze({ reasoning_effort: "low" }),
    bound: "documented",
    decided: "DL-0082 item 3 (xz, 2026-12-10): Problem 6 models at their lowest documented reasoning setting",
    basis: "max_completion_tokens bounds visible output plus reasoning tokens (no exception by effort); GPT-6.1 Sol supports low, medium (default), high, xhigh, max.",
    sources: Object.freeze([
      Object.freeze({ url: "https://developers.openai.com/api/reference/resources/chat", read_on: EFFORT_READ_ON, quote: "including visible output tokens and reasoning tokens" }),
      Object.freeze({ url: "https://developers.openai.com/api/docs/models/gpt-6.1-sol", read_on: EFFORT_READ_ON, quote: "`reasoning.effort` supports `low`, `medium` (default), `high`, `xhigh`, and `max`." }),
      Object.freeze({ url: "https://developers.openai.com/api/docs/guides/reasoning", read_on: EFFORT_READ_ON, quote: "`reasoning.effort` (Responses) or `reasoning_effort` (Chat Completions)" }),
    ]),
  }),
});

export const effortEntry = (modelId) => (Object.hasOwn(EFFORT_CHOICES, String(modelId)) ? EFFORT_CHOICES[modelId] : null);

/** The effort entry this panel member chose (same model, same provider, exactly the recorded controls), else null. */
export function effortChosen({ model_id, provider, controls } = {}) {
  const e = effortEntry(model_id);
  if (!e || provider !== e.provider) return null;
  return JSON.stringify(controls ?? null) === JSON.stringify(e.controls) ? e : null;
}

/** [] when the member may be called live under its effort choice, else the reasons it may not. */
export function effortProblems(m) {
  const e = effortChosen(m);
  if (!e) return [`${m?.model_id}: controls are not an effort choice on file (scripts/lib/live-caller-effort.mjs)`];
  const out = [];
  if (!e.sources?.length || e.sources.some((s) => !/^https:\/\//.test(s.url || "") || !/^\d{4}-\d{2}-\d{2}$/.test(s.read_on || ""))) out.push(`${m.model_id}: effort entry lacks a dated source`);
  if (e.bound !== "documented") out.push(`${m.model_id}: an effort choice must rest on the documented bound`);
  return out;
}
