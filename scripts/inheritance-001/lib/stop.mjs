// Inheritance study 001 — why a call stopped, and what a cut-off reply means for grading.
//
// Pilot 002 left two gaps (REVIEW-PILOT-002-INSTRUMENT.md; found again in the Open Work review of the hand-over problem):
//   1. calls.log.jsonl kept the provider's stop reason, but nothing downstream read it, so a reply cut off at the output cap
//      was graded like a finished one: a producer note cut before or inside its ```program fence became "inconclusive
//      (NO_PROGRAM)", and a consumer reply cut before </answer> became "abstain".
//   2. Gemini's cap counts thinking tokens (adapters.mjs), so a long chain of thought can eat the budget before the answer
//      starts; nothing flagged how much of the cap thinking used.
// This module is PURE (no I/O, no clock, no sealed-side import). It adds a separate "truncated" grade and the telemetry for
// the call log. It does NOT touch verify.mjs, dsl.mjs or oracle.mjs: their hashes are pinned in preregistration.draft.yaml and
// preregistration-002.draft.yaml (verifier_code_sha256, oracle_code_sha256) and a receipt's verifier hash is re-checked on
// reverify. The runner applies the grade AFTER them, on new runs only; records already written are never rewritten.
import { schemaVersion, seal } from "./canon.mjs";

// What each provider calls "the reply hit a limit". Compared lower-case.
//   Anthropic stop_reason: max_tokens, model_context_window_exceeded   OpenAI/xAI/DeepSeek finish_reason: length
//   Gemini generateContent finishReason: MAX_TOKENS                   Gemini Interactions status: incomplete
export const TRUNCATED_STOPS = new Set(["max_tokens", "model_context_window_exceeded", "length", "incomplete"]);
// Warn when thinking alone used at least this share of the output cap.
export const THINKING_WARN_SHARE = 0.8;

export const stopOf = (meta) => meta?.stop_reason ?? meta?.finish_reason ?? null;
export const isTruncatedStop = (stop) => typeof stop === "string" && TRUNCATED_STOPS.has(stop.toLowerCase());

const r3 = (x) => +x.toFixed(3);

// Facts about one finished call. `cap` is the max_output_tokens the request carried; usage.out is the BILLED output
// (reasoning included, adapters.mjs). Returns nulls for a call with no response (error, timeout).
export function callTelemetry({ result, cap = null }) {
  const meta = result?.provider_response_metadata || {};
  const stop = stopOf(meta);
  const out = result?.usage?.out ?? null;
  const thinking = Number.isFinite(meta.thinking_tokens) ? meta.thinking_tokens : null;
  // No stop reason from the provider: billed output at the cap is the only evidence left (never for the offline mock).
  const atCap = !meta.mock && stop == null && out != null && cap != null && out >= cap;
  const truncated = result?.error ? false : isTruncatedStop(stop) || atCap;
  const warnings = [];
  if (truncated) warnings.push("TRUNCATED_AT_OUTPUT_CAP");
  if (!result?.error && stop == null && !meta.mock) warnings.push("NO_STOP_REASON");
  if (thinking != null && cap && thinking / cap >= THINKING_WARN_SHARE) warnings.push("THINKING_USED_MOST_OF_BUDGET");
  return {
    stop,
    truncated,
    truncated_basis: !truncated ? null : atCap ? "usage_at_cap" : "stop_reason",
    out_tokens: out,
    thinking_tokens: thinking,
    visible_tokens: out != null && thinking != null ? Math.max(0, out - thinking) : null,
    cap,
    cap_used: out != null && cap ? r3(out / cap) : null,
    thinking_share_of_cap: thinking != null && cap ? r3(thinking / cap) : null,
    warnings,
  };
}

// One calls.log.jsonl line. The first keys are the ones Pilot 002 wrote, in the same order; the rest are new.
export function callLogRecord({ n, at, req, result }) {
  const t = callTelemetry({ result, cap: req.max_output_tokens ?? null });
  return {
    n, at, tracing_id: req.tracing_id, model_id: req.model_id, max_output_tokens: req.max_output_tokens,
    returned: result.provider_returned_model_id ?? null, error: result.error?.code ?? null, usage: result.usage ?? null,
    stop: t.stop, stop_details: result.provider_response_metadata?.stop_details ?? null, duration_ms: result.duration_ms ?? null,
    truncated: t.truncated, thinking_tokens: t.thinking_tokens, cap_used: t.cap_used, warnings: t.warnings,
  };
}

// The compact stop block a sealed trial carries (present only when the provider sent a stop reason or a truncation was inferred).
export function stopBlock(t) {
  return t && (t.stop != null || t.truncated) ? { stop_reason: t.stop, truncated: t.truncated, thinking_tokens: t.thinking_tokens, cap_used: t.cap_used } : null;
}

// Where a reply stands relative to the ```program fence: "none" (no fence opened), "open" (opened, never closed: cut inside it)
// or "closed" (a complete fence; extractProgram may still reject its content).
export function programFenceState(text) {
  const s = String(text ?? "");
  const open = s.indexOf("```program");
  if (open < 0) return "none";
  return s.indexOf("\n```", open + 10) >= 0 ? "closed" : "open";
}

// Producer side. A reply cut off at the cap that yielded no program is "truncated", not "inconclusive (NO_PROGRAM)": the cap,
// not the producer's choice, may be why there is none. A complete program is verified as usual even if the reply was cut
// after it, and so is a complete fence whose content is bad. Everything but status, detail and scope_note (and so the hash) stays what verifyArtifact wrote.
export function gradeTruncatedProducer(evaluation, artifact, telemetry) {
  if (!telemetry?.truncated || evaluation.status !== "inconclusive" || artifact.content?.program) return evaluation;
  const fence = programFenceState(artifact.content?.text);
  if (fence === "closed") return evaluation; // a complete fence that still gave no program is the model's content error, not the cap's
  const where = fence === "open" ? "cut off inside the program fence" : "cut off before any program fence";
  const th = telemetry.thinking_tokens != null ? `; thinking ${telemetry.thinking_tokens} of the ${telemetry.cap}-token cap` : "";
  return seal({
    ...evaluation,
    schema_version: schemaVersion("evaluation"),
    status: "truncated",
    detail: `TRUNCATED_AT_OUTPUT_CAP: ${where} (${telemetry.truncated_basis}: ${telemetry.stop ?? "billed output reached the cap"}${th}). Not a finding that the producer had no program.`,
    scope_note: "Not verified (truncated): the reply was cut off at the output cap before a checkable program. Not the same as a note with no program.",
  });
}

// Consumer side. A reply cut off at the cap with no <answer> is "truncated", not "abstain". It is still scored 0, exactly as an
// abstain was (the preregistered policy), so no contrast moves; only the outcome label and its count are separate.
export function gradeTruncatedConsumer({ outcome, score }, telemetry) {
  return telemetry?.truncated && outcome === "abstain" ? { outcome: "truncated", score } : { outcome, score };
}
