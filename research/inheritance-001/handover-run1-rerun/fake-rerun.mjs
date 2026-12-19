// Hand-over Run 1 re-registration: a FAKE network that checks the chosen option's caps. No key, no provider, no socket.
// Claude Duet (Anthropic, Claude), round 32 item 8A. curator-prompted; initiated by xz. Every reply is SYNTHETIC.
// Replies go through the real adapters.mjs parseProviderResponse, as in ../handover-run1/fake-network.mjs, whose reply
// texts and body builders are reused. Two truncation shapes copy Run 1's recorded numbers (call-log.json at 24d13c3):
//   truncated-thought: Gemini "incomplete", no steps, total_output_tokens 0, total_thought_tokens = the cap (calls 5, 32, 38);
//   truncated-visible: DeepSeek "length", completion_tokens = the cap, visible text only (calls 6, 39); for Gemini, visible
//   text plus 120 thought tokens summing to the cap.
import { createHash } from "node:crypto";
import { replyText, geminiBody, deepseekBody } from "../handover-run1/fake-network.mjs";

const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");

function truncated(shape, provider, model, task, arm, cap) {
  const full = replyText(arm === "treatment" ? "treatment-correct" : "control-correct", task);
  const text = full.slice(0, Math.floor(full.length / 3));
  if (provider === "gemini") {
    if (shape === "truncated-thought") return { status: 200, headers: { "x-request-id": "fake-thought" }, json: { model, object: "interaction", status: "incomplete", usage: { total_input_tokens: 1137, total_output_tokens: 0, total_thought_tokens: cap } } };
    return geminiBody({ text, status: "incomplete", out: cap - 120, thought: 120, model });
  }
  return deepseekBody({ text, finish: "length", out: cap, model });
}

// caps: the chosen option's table, written by the test from truncation-options.json, never from the harness.
export function makeFakeSendForCaps({ arms, scenario, caps }) {
  const bySha = new Map();
  arms.taskIds.forEach((id, i) => { bySha.set(sha(arms.control.get(id)), { id, i, arm: "control" }); bySha.set(sha(arms.treatment.get(id)), { id, i, arm: "treatment" }); });
  const taskById = new Map(arms.tasks.map((t) => [t.public.id, t]));
  const sent = [];
  const send = async (req) => {
    if (req.max_output_tokens !== caps[req.model_id]) throw new Error(`FAKE NETWORK: cap ${req.max_output_tokens} != option cap ${caps[req.model_id]} for ${req.model_id}`);
    const slot = bySha.get(sha(req.input.user));
    if (!slot) throw new Error("FAKE NETWORK: unknown user text");
    sent.push({ model_id: req.model_id, task_id: slot.id, arm: slot.arm, max_output_tokens: req.max_output_tokens });
    const spec = scenario(req.model_id, slot.arm, slot.i);
    const task = taskById.get(slot.id);
    if (spec.kind === "truncated-thought" || spec.kind === "truncated-visible") return truncated(spec.kind, req.provider, req.model_id, task, slot.arm, caps[req.model_id]);
    if (spec.kind === "throw-timeout") throw Object.assign(new Error("SYNTHETIC timeout"), { code: "TIMEOUT" });
    const text = replyText(spec.kind, task, spec);
    return req.provider === "gemini" ? geminiBody({ text, out: spec.out ?? 300, thought: spec.thought ?? 120, model: req.model_id }) : deepseekBody({ text, out: spec.out ?? 300, model: req.model_id });
  };
  return { send, sent };
}

// A clean base: every call ends normally (control correct, treatment correct with a supported ruled-out item).
const CLEAN = (fam, arm) => (arm === "control" ? { kind: "control-correct" } : { kind: "treatment-correct" });

// Fault cases (rule 14), each by id with exact slots ("i" is the task's position in CAL-003 plan order).
export const RERUN_SCENARIOS = Object.freeze({
  // R32-CLEAN: no truncation anywhere -> no instrument fault.
  "R32-CLEAN": CLEAN,
  // R32-IF-G: Run 1's pattern: two Gemini treatment calls end "incomplete" with every billed token thought (tasks 0, 1).
  "R32-IF-G": (fam, arm, i) => (fam === "gemini-4-carbon" && arm === "treatment" && i < 2 ? { kind: "truncated-thought" } : CLEAN(fam, arm)),
  // R32-IF-D: two DeepSeek control calls end "length" at the option's cap with visible text only (tasks 0, 1).
  "R32-IF-D": (fam, arm, i) => (fam === "deepseek-v4-pro" && arm === "control" && i < 2 ? { kind: "truncated-visible" } : CLEAN(fam, arm)),
  // R32-IF-MIX: one Gemini control call truncated by thought and one by visible text in the same cell.
  "R32-IF-MIX": (fam, arm, i) => (fam === "gemini-4-carbon" && arm === "control" && i === 0 ? { kind: "truncated-thought" } : fam === "gemini-4-carbon" && arm === "control" && i === 1 ? { kind: "truncated-visible" } : CLEAN(fam, arm)),
  // R32-ONE-PER-CELL: Run 1's other three: one truncated call in each of three cells -> no instrument fault.
  "R32-ONE-PER-CELL": (fam, arm, i) => (i === 0 && !(fam === "deepseek-v4-pro" && arm === "treatment") ? { kind: fam === "gemini-4-carbon" ? "truncated-thought" : "truncated-visible" } : CLEAN(fam, arm)),
});
