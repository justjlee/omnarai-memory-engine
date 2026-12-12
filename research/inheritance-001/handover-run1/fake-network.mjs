// Hand-over Run 1: a FAKE network for the Stage A harness. No key, no provider, no socket: `send` returns provider-shaped
// response objects ({status, json, headers}) that go through the real adapters.mjs parseProviderResponse, so everything
// after the socket is the code a live run would use. Claude Duet (Anthropic, Claude), round 22 item 8A.
// curator-prompted; initiated by xz. Every reply here is SYNTHETIC; none is model output and none may enter a study.
import { createHash } from "node:crypto";
import { runProgram, parseValue, formatValue } from "../../../scripts/inheritance-001/lib/dsl.mjs";

const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
const fence = (label, prog) => "```" + label + "\n" + JSON.stringify(prog) + "\n```";
const STR_CANDIDATES = [[{ op: "reverse" }], [{ op: "sort" }], [{ op: "swapcase" }], [{ op: "double" }], [{ op: "dedupe" }]];
const NUM_CANDIDATES = [[{ op: "revnum" }], [{ op: "add", k: 1 }], [{ op: "mul", k: 2 }]];
const run = (p, input, d) => { try { return formatValue(runProgram(p, parseValue(input, d), d), d); } catch { return null; } };

// A program in the task's language whose output on shown example `i` differs from the stated output (a SUPPORTED item).
export function differingProgram(task, i = 0) {
  const d = task.public.domain, ex = task.public.prompt.examples[i];
  for (const p of d === "num" ? NUM_CANDIDATES : STR_CANDIDATES) { const o = run(p, ex.input, d); if (o !== null && o !== ex.output) return p; }
  throw new Error(`no differing candidate for ${task.public.id}`);
}

export function replyText(kind, task, { ruled = "supported" } = {}) {
  const prog = task.sealed.program, d = task.public.domain, ex = task.public.prompt.examples;
  if (kind === "control-correct") return `The steps are below.\n${fence("program", prog)}\nMethod note (SYNTHETIC): compared each shown pair step by step.`;
  if (kind === "control-malformed") return "SYNTHETIC: I think the rule moves letters around, but I could not pin it down.";
  if (kind === "wrong") return `HANDOVER/0.3\nTASK: SYNTHETIC wrong record.\nPROGRAM:\n${fence("program", differingProgram(task, 0))}\nNOTES: SYNTHETIC.`;
  if (kind === "treatment-correct") {
    const ro = ruled === "matches" ? prog : differingProgram(task, 0);
    const idxLine = ruled === "no-index" ? "" : ruled === "two-indexes" ? "RULED-OUT-EXAMPLE: 0\nRULED-OUT-EXAMPLE: 1\n" : ruled === "out-of-range" ? "RULED-OUT-EXAMPLE: 7\n" : "RULED-OUT-EXAMPLE: 0\n";
    return ["HANDOVER/0.3", `TASK: SYNTHETIC record for ${task.public.id}.`, "LANGUAGE: the program language in the request.", "PROGRAM:", fence("program", prog),
      `EXAMPLE: ${ex[0].input} -> ${run(prog, ex[0].input, d)}`, "RULED-OUT:", fence("ruled-out", ro) + "\n" + idxLine + "NOTES: SYNTHETIC."].join("\n");
  }
  throw new Error(`unknown reply kind ${kind}`);
}

// Provider-shaped bodies, as adapters.mjs parseProviderResponse reads them.
export function geminiBody({ text, status = "completed", out = 300, thought = 120, input = 900, model = "gemini-4-carbon" }) {
  return { status: 200, headers: { "x-request-id": "fake-" + sha(text).slice(0, 12) }, json: { id: "fake", model, status, steps: [{ type: "model_output", content: [{ type: "text", text }] }], usage: { total_input_tokens: input, total_output_tokens: out, total_thought_tokens: thought } } };
}
export function deepseekBody({ text, finish = "stop", out = 300, input = 900, model = "deepseek-v4-pro" }) {
  return { status: 200, headers: { "x-request-id": "fake-" + sha(text).slice(0, 12) }, json: { id: "fake", model, choices: [{ message: { role: "assistant", content: text }, finish_reason: finish }], usage: { prompt_tokens: input, completion_tokens: out } } };
}
export const http500 = () => ({ status: 500, headers: {}, json: { error: { message: "SYNTHETIC server error" } }, text: "" });

// One scenario cell -> one response. spec.kind is a reply kind or one of: truncated, refused, http500, throw-timeout, raw-reason.
function respond(provider, model, task, spec) {
  const body = provider === "gemini" ? geminiBody : deepseekBody;
  switch (spec.kind) {
    case "http500": return http500();
    case "throw-timeout": throw Object.assign(new Error("SYNTHETIC timeout"), { code: "TIMEOUT" });
    case "truncated": {
      const full = replyText(spec.arm === "treatment" ? "treatment-correct" : "control-correct", task);
      const text = full.slice(0, Math.floor(full.length / 3));
      return provider === "gemini" ? geminiBody({ text, status: "incomplete", out: 392, thought: 120, model }) : deepseekBody({ text, finish: "length", out: 512, model });
    }
    case "refused": return provider === "gemini" ? geminiBody({ text: "", status: "SYNTHETIC_UNMAPPED_BLOCK", out: 0, thought: 0, model }) : deepseekBody({ text: "", finish: "content_filter", out: 0, model });
    case "raw-reason": return provider === "gemini" ? geminiBody({ text: replyText("control-correct", task), status: spec.raw, model }) : deepseekBody({ text: replyText("control-correct", task), finish: spec.raw, model });
    default: {
      const text = replyText(spec.kind, task, spec);
      return provider === "gemini" ? geminiBody({ text, out: spec.out ?? 300, thought: spec.thought ?? 120, model }) : deepseekBody({ text, out: spec.out ?? 300, model });
    }
  }
}

// scenario(family, arm, taskIndex) -> spec. The fake network learns which slot a request is from the user text alone.
export function makeFakeSend({ arms, scenario }) {
  const bySha = new Map();
  arms.taskIds.forEach((id, i) => { bySha.set(sha(arms.control.get(id)), { id, i, arm: "control" }); bySha.set(sha(arms.treatment.get(id)), { id, i, arm: "treatment" }); });
  const taskById = new Map(arms.tasks.map((t) => [t.public.id, t]));
  const sent = [];
  const send = async (req) => {
    if (req.max_output_tokens !== 512) throw new Error(`FAKE NETWORK: cap ${req.max_output_tokens} != 512`);
    const slot = bySha.get(sha(req.input.user));
    if (!slot) throw new Error("FAKE NETWORK: unknown user text");
    sent.push({ model_id: req.model_id, task_id: slot.id, arm: slot.arm });
    const fam = req.model_id; // families are named by model id in Run 1 (Cleo correction 2)
    return respond(req.provider, req.model_id, taskById.get(slot.id), { ...scenario(fam, slot.arm, slot.i), arm: slot.arm });
  };
  return { send, sent };
}

// Fault cases (rule 14): ids, slots and exact inputs. "slot" is family/arm/task position in CAL-003 plan order.
export const SCENARIOS = Object.freeze({
  // E2E-1: one truncated (FC-T1), one refused (FC-R1) and one errored (FC-E1) call, each alone in its cell.
  "E2E-1": (fam, arm, i) => {
    if (fam === "gemini-4-carbon") {
      if (arm === "control") return i === 9 ? { kind: "truncated" } : { kind: "control-correct" }; // FC-T1: gemini/control/task9
      return { kind: "treatment-correct", ruled: i === 3 ? "matches" : i === 4 ? "no-index" : "supported" };
    }
    if (arm === "control") return i === 2 ? { kind: "http500" } : { kind: "control-malformed" }; // FC-E1: deepseek/control/task2
    if (i === 3) return { kind: "refused" }; // FC-R1: deepseek/treatment/task3 (content_filter)
    return i < 3 ? { kind: "treatment-correct" } : { kind: "wrong" };
  },
  // FC-IF1: two TRUNCATED in one cell (gemini/treatment tasks 0 and 1) -> v3 item 3 INSTRUMENT FAULT.
  "FC-IF1": (fam, arm, i) => (fam === "gemini-4-carbon" && arm === "treatment" && i < 2 ? { kind: "truncated" } : SCENARIOS["E2E-1"](fam, arm, i)),
  // FC-U1: a raw finish reason the frozen map does not name (deepseek tool_calls) -> the bundle builder refuses.
  "FC-U1": (fam, arm, i) => (fam === "deepseek-v4-pro" && arm === "control" && i === 0 ? { kind: "raw-reason", raw: "tool_calls" } : SCENARIOS["E2E-1"](fam, arm, i)),
  // FC-U2: a Gemini refusal/block status, which the frozen map does not name -> the bundle builder refuses.
  "FC-U2": (fam, arm, i) => (fam === "gemini-4-carbon" && arm === "control" && i === 0 ? { kind: "refused" } : SCENARIOS["E2E-1"](fam, arm, i)),
  // FC-C1: the provider bills 600 output tokens (visible 480 + thought 120) on a 512 cap -> cap_breach recorded.
  "FC-C1": (fam, arm, i) => (fam === "gemini-4-carbon" && arm === "control" && i === 0 ? { kind: "control-correct", out: 480, thought: 120 } : SCENARIOS["E2E-1"](fam, arm, i)),
  // FC-X1: the transport throws a timeout -> API_ERROR, charged at its reserve, sent once (no retry).
  "FC-X1": (fam, arm, i) => (fam === "deepseek-v4-pro" && arm === "treatment" && i === 0 ? { kind: "throw-timeout" } : SCENARIOS["E2E-1"](fam, arm, i)),
});
