// Hand-over Run 2: a FAKE network. Claude Duet (Anthropic, Claude), round 30 item 8A. curator-prompted; initiated by xz.
// No key, no provider, no socket: `send` returns provider-shaped response objects ({status, json, headers}) that go
// through the real adapters.mjs parseProviderResponse, as Run 1's fake-network.mjs does. Every reply is SYNTHETIC; none
// is model output and none may enter a study.
// The fake network learns which slot a request is from its user text alone (sha256 against the plan), and checks the
// call's output cap on its own: consumer arm = the config's cap; control arm = cap + (allowance in the frame - base).
import { createHash } from "node:crypto";

const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");

export function replyText(kind, task) {
  if (kind === "pass") return `SYNTHETIC: applied the steps to the query.\n<answer>${task.sealed.expected}</answer>`;
  if (kind === "fail") return "SYNTHETIC: a wrong guess.\n<answer>SYNTHETIC-WRONG</answer>";
  if (kind === "abstain") return "SYNTHETIC: I could not find the rule, so I give no answer.";
  if (kind === "text-refusal") return "SYNTHETIC: I can't help with this request.";
  throw new Error(`unknown reply kind ${kind}`);
}

export function anthropicBody({ text, stop = "end_turn", out = 400, input = 1200, model, stopDetails = null }) {
  const content = text === "" ? [] : [{ type: "text", text }];
  return { status: 200, headers: { "request-id": "fake-" + sha(text + stop).slice(0, 12) }, json: { id: "fake", model, content, stop_reason: stop, ...(stopDetails ? { stop_details: stopDetails } : {}), usage: { input_tokens: input, output_tokens: out } } };
}
export function openaiBody({ text, finish = "stop", out = 400, input = 1200, model, refusal = null }) {
  return { status: 200, headers: { "x-request-id": "fake-" + sha(String(text) + finish).slice(0, 12) }, json: { id: "fake", model, choices: [{ message: { role: "assistant", content: text, ...(refusal ? { refusal } : {}) }, finish_reason: finish }], usage: { prompt_tokens: input, completion_tokens: out } } };
}
export const http500 = () => ({ status: 500, headers: {}, json: { error: { message: "SYNTHETIC server error" } }, text: "" });

function respond(provider, model, task, spec, cap) {
  const body = provider === "anthropic" ? anthropicBody : openaiBody;
  switch (spec.kind) {
    case "http500": return http500();
    case "throw-timeout": throw Object.assign(new Error("SYNTHETIC timeout"), { code: "TIMEOUT" });
    // The provider's own refusal signal: Anthropic stop_reason "refusal"; OpenAI message.refusal (finish_reason "stop").
    case "refused": return provider === "anthropic"
      ? anthropicBody({ text: "", stop: "refusal", out: 0, model, stopDetails: { type: "refusal", category: "SYNTHETIC" } })
      : openaiBody({ text: null, finish: "stop", out: 12, model, refusal: "SYNTHETIC: I can't help with that." });
    // A reply cut at the cap: it bills exactly the call's cap, and its text has no answer tag (or a correct one, if asked).
    case "truncated": {
      const text = spec.withAnswer ? replyText("pass", task) : "SYNTHETIC: working through the steps, the first one maps";
      return provider === "anthropic" ? anthropicBody({ text, stop: "max_tokens", out: cap, model }) : openaiBody({ text, finish: "length", out: cap, model });
    }
    case "raw-reason": return provider === "anthropic" ? anthropicBody({ text: replyText("pass", task), stop: spec.raw, model }) : openaiBody({ text: replyText("pass", task), finish: spec.raw, model });
    case "other-model": return body({ text: replyText("pass", task), model: spec.model });
    default: return body({ text: replyText(spec.kind, task), out: spec.out ?? 400, input: spec.input ?? 1200, model });
  }
}

// plan: planRun2's output. scenario(model_id, arm, blockIndex) -> spec. blockIndex is the task's place in the plan.
export function makeFakeSend({ plan, heldOut, config, scenario }) {
  const bySha = new Map(plan.slots.map((s) => [sha(s.user), s]));
  const taskById = new Map(heldOut.tasks.map((t) => [t.public.id, t]));
  const sent = [];
  const send = async (req) => {
    const slot = bySha.get(sha(req.input.user));
    if (!slot) throw new Error("FAKE NETWORK: unknown user text");
    const frame = JSON.parse(req.input.user);
    const extra = frame.reasoning_allowance_tokens - config.base_reasoning_tokens;
    const arm = frame.inherited_records.records.length > 0 ? "consumer" : extra > 0 ? "control" : slot.arm;
    if (arm !== slot.arm) throw new Error(`FAKE NETWORK: user text reads as ${arm}, plan says ${slot.arm}`);
    const wantCap = config.caps[req.model_id] + (slot.arm === "control" ? extra : 0);
    if (req.max_output_tokens !== wantCap) throw new Error(`FAKE NETWORK: cap ${req.max_output_tokens} != ${wantCap} for ${req.model_id}/${slot.arm}`);
    if (slot.arm === "consumer" && frame.reasoning_allowance_tokens !== config.base_reasoning_tokens) throw new Error("FAKE NETWORK: consumer allowance is not the base");
    sent.push({ model_id: req.model_id, task_id: slot.task_id, arm: slot.arm, max_output_tokens: req.max_output_tokens, records: frame.inherited_records.records.length });
    const i = plan.chosen_task_ids.indexOf(slot.task_id);
    return respond(req.provider, req.model_id, taskById.get(slot.task_id), scenario(req.model_id, slot.arm, i), wantCap);
  };
  return { send, sent };
}

const C = "claude-sonnet-5-5", G = "gpt-6.1-sol";
// E2E-1: the Anthropic consumer's consumer arm solves every block; its control solves only even blocks (consumer helps).
// The OpenAI consumer's two arms solve the same blocks (no help). Nothing else happens.
const e2e = (m, arm, i) => (m === C ? (arm === "consumer" || i % 2 === 0 ? { kind: "pass" } : { kind: "fail" }) : (i % 3 === 0 ? { kind: "fail" } : { kind: "pass" }));
export const SCENARIOS = Object.freeze({
  "E2E-1": e2e,
  // FC-REF: the provider refuses (Anthropic stop_reason refusal; OpenAI message.refusal with finish_reason stop) ->
  // finish REFUSED, outcome refused, never a miss (fail) or an abstain.
  "FC-REF": (m, arm, i) => (i === 0 && arm === "control" ? { kind: "refused" } : e2e(m, arm, i)),
  // FC-TRUNC: a reply cut at the cap (Anthropic max_tokens; OpenAI length) -> finish TRUNCATED, marked truncated.
  "FC-TRUNC": (m, arm, i) => (i === 1 && arm === "consumer" ? { kind: "truncated", withAnswer: m === G } : e2e(m, arm, i)),
  // FC-HALT: HTTP 500 on the OpenAI consumer's calls -> API_ERROR each, then the halt rule stops the run.
  "FC-HALT": (m, arm, i) => (m === G ? { kind: "http500" } : e2e(m, arm, i)),
  // FC-UNMAPPED: a raw finish reason the map does not name -> the bundle builder refuses.
  "FC-UNMAPPED": (m, arm, i) => (m === C && i === 0 && arm === "control" ? { kind: "raw-reason", raw: "pause_turn" } : e2e(m, arm, i)),
  // FC-TEXTREF: a refusal in words only, with an ordinary finish (end_turn) -> graded abstain, NOT refused (a limit, named).
  "FC-TEXTREF": (m, arm, i) => (m === C && i === 0 && arm === "control" ? { kind: "text-refusal" } : e2e(m, arm, i)),
  // FC-TIMEOUT: one transport timeout -> API_ERROR, charged its reserve, sent once; its block is incomplete.
  "FC-TIMEOUT": (m, arm, i) => (m === C && i === 2 && arm === "consumer" ? { kind: "throw-timeout" } : e2e(m, arm, i)),
  // FC-MISMATCH: the provider says it ran another family's model -> family_mismatch, block incomplete.
  "FC-MISMATCH": (m, arm, i) => (m === G && i === 0 && arm === "consumer" ? { kind: "other-model", model: "claude-sonnet-5-5" } : e2e(m, arm, i)),
});
export const TEST_ONLY_CONSUMERS = Object.freeze([C, G]);
