// Problem 6 (OMN-WORK-1796741280284-96c523a1), milestone 3: the RUNNER for correction-relay-001. DRAFT, $0.
// Built by Claude Code, 2026-12-11 (xz: "Yes, build it"), for the registration in
// research/open-work/correction-relay/registration-r21/ (C4, C5, C6, C10; DL-0082, DL-0084).
//
// What it does: for each relay of the assignment list, in the order of its positions, one FIRST session (the filled
// FIRST template for the relay's arm, one user message, no system prompt) and, if that session leaves a handoff of at
// most H code points, one FINAL session (the FINAL template with that handoff and the held-out cases). It writes the
// records file score.mjs reads (correction-relay-records/0.3) and a RUNLOG of every attempt (C4c).
//
// Rules, each from the registration:
//   T_TOK   every session's cap on output plus reasoning (C4 M-1). Under x3 with z1 the REASK turn gets what the first
//           turn left: T_TOK minus that turn's billed output (C6 REASK_CAP).
//   h1      before a relay: run spend + B_USD > C_USD stops the run (C4).
//   h2      before every call: the relay's spend + that call's worst case > B_USD stops the relay, which then makes no
//           further call; it is recorded, end "halted", and never dropped (C4 M-4, M-5).
//   h3      R_HALT consecutive relays whose transport retries are exhausted stop the run; the rest stay unrun (C4, f2).
//   retry   R_RETRY extra attempts per SESSION (y1), on a transport failure only, in a fresh session; a failed final
//           session re-runs on the same saved handoff. Every attempt is charged (c1).
//   TRUNC   tr1: a length-stopped reply is used as written (C4).
//   OVER_H  x3: a first reply over H gets one REASK in the same session; the last attempt is used; a second reply over H
//           means the final session never runs (end "halted", class over_h) (C6).
//   DELIVERY each request is built and checked BEFORE it is sent: one user message (plus the REASK turn under x3), no
//           system prompt, no sampling field. A request that fails is never sent; the relay is void (end "halted").
//           After the call the body sent must equal the body checked (C6 DELIVERY).
//   END     completed | refused | transport_failure | halted (C4 END LABELS); `cause` in the RUNLOG says which halt.
// Not in the registration, so chosen here and stated (for the reviewer): a provider error that is not a transport
// failure (wrong model, bound broken, a tool used, inconsistent usage, an HTTP 4xx other than 429) ends the relay
// "halted" with no retry and does not count toward R_HALT; a 2xx reply with no usage counts as a transport failure.
import { createHash } from "node:crypto";
import { buildRequest } from "./live-caller.mjs";
import { priceFor } from "../inheritance-001/lib/prices.mjs";

export const RUNNER_VERSION = "correction-relay-runner/0.1-draft";
export const RECORDS_SCHEMA = "correction-relay-records/0.3";
export const OV_TOKENS_PER_MESSAGE = 64;   // C4: input tokens <= UTF-8 bytes + 64 per message
export const TRANSPORT_CODES = Object.freeze(["TIMEOUT", "TRANSPORT_ERROR", "NO_USAGE", "NOT_JSON", "HTTP_429"]);
export const isTransport = (code) => TRANSPORT_CODES.includes(code) || /^HTTP_5\d\d$/.test(String(code));
const SAMPLING_KEYS = ["temperature", "top_p", "top_k", "seed", "frequency_penalty", "presence_penalty", "logit_bias", "n"];

const sha = (t) => createHash("sha256").update(Buffer.from(t, "utf8")).digest("hex");
const bytes = (s) => Buffer.byteLength(s, "utf8");
export const codePoints = (s) => [...s].length;

/** The registration's worst case for ONE call (C4): every input byte as a token, 64 per message, the whole cap as output.
 *  A Gemini model turn resent as steps is counted by its JSON bytes. */
export function callWorstUsd({ model_id, messages, maxTokens, priceDate }) {
  const p = priceFor(model_id, priceDate);
  if (!p) return null;
  const inTok = messages.reduce((t, m) => t + bytes(m.gemini_steps ? JSON.stringify(m.gemini_steps) : m.content) + OV_TOKENS_PER_MESSAGE, 0);
  return (inTok * p.in + maxTokens * p.out) / 1e6;
}

/** C6 DELIVERY, on the exact body the caller will send. Returns null, or the reason it may not be sent. */
export function deliveryProblem(provider, body, turns) {
  let b;
  try { b = JSON.parse(body); } catch { return "the request body is not JSON"; }
  for (const k of ["system", "system_instruction", "systemInstruction"]) if (Object.hasOwn(b, k)) return `a system prompt (${k}) would be sent`;
  for (const k of SAMPLING_KEYS) if (Object.hasOwn(b, k)) return `a sampling field (${k}) would be sent; sampling is the provider default`;
  if (provider === "gemini") {
    for (const k of SAMPLING_KEYS) if (Object.hasOwn(b.generation_config || {}, k)) return `a sampling field (generation_config.${k}) would be sent`;
    if (turns === 1) return typeof b.input === "string" ? null : "one turn must be sent as one text input";
    if (!Array.isArray(b.input)) return "several turns must be sent as a Step array";
    const users = b.input.filter((s) => s?.type === "user_input").length;
    return users === (turns + 1) / 2 && b.input[0]?.type === "user_input" && b.input.at(-1)?.type === "user_input" ? null : `expected ${(turns + 1) / 2} user turns`;
  }
  if (!Array.isArray(b.messages)) return "no messages";
  if (b.messages.length !== turns) return `${b.messages.length} messages sent, ${turns} allowed`;
  if (b.messages.some((m, i) => m?.role !== (i % 2 === 0 ? "user" : "assistant"))) return "turns are not user, assistant, user";
  return null;
}

/** Run every relay of the list. Pure apart from `caller.call` (the network) and `now`. Returns the records, the RUNLOG
 *  events (the caller's own per-call records arrive through its onRecord), the spend and how the run ended. */
export async function runRelays({ caller, keysForCheck = {}, sheet, assignment, inputs, firstTemplate, finalTemplate, reaskText, cases, render, now, log = () => {}, onRelayRecord = () => {} }) {
  const { t_tok: T_TOK, b_usd: B_USD, c_usd: C_USD, r_halt: R_HALT, r_retry: R_RETRY, family_models: FM, price_date: priceDate, max_calls: MAX_CALLS } = sheet;
  const H = Number(inputs.h_chars);
  const panel = new Map(caller.panel.map((m) => [m.model_id, m]));
  let runSpend = 0, calls = 0, consecutiveTransport = 0, runStop = null;
  const records = [], relaysOut = [];

  for (const a of [...assignment.relays].sort((x, y) => x.position - y.position)) {
    if (runStop) { relaysOut.push({ relay_id: a.relay_id, end: null, cause: `unrun (${runStop})`, spend_usd: 0 }); continue; }
    if (runSpend + B_USD > C_USD) { runStop = "h1"; log({ event: "run_stop", cause: "h1", relay_id: a.relay_id, run_spend_usd: runSpend }); relaysOut.push({ relay_id: a.relay_id, end: null, cause: "unrun (h1)", spend_usd: 0 }); continue; }
    let relaySpend = 0, end = null, cause = null;
    log({ event: "relay_start", relay_id: a.relay_id, position: a.position, first_family: a.first_family, final_family: a.final_family });

    // One call, with h2, DELIVERY, the call cap and the charge. Returns { rec } or { stop: cause }.
    const oneCall = async (family, messages, maxTokens, meta) => {
      const model_id = FM[family], m = panel.get(model_id);
      if (!m) return { stop: `no model on the panel for ${family}` };
      if (calls >= MAX_CALLS) return { stop: "max_calls" };
      const worst = Math.max(callWorstUsd({ model_id, messages, maxTokens, priceDate }) ?? Infinity, caller.worstCaseUsd(model_id, messages.reduce((t, x) => t + x.content.length, 0), maxTokens) ?? Infinity);
      if (relaySpend + worst > B_USD) { log({ event: "h2", relay_id: a.relay_id, ...meta, relay_spend_usd: relaySpend, next_call_worst_usd: worst, b_usd: B_USD }); return { stop: "h2" }; }
      const built = buildRequest({ provider: m.provider, model_id, system: null, messages, max_tokens: maxTokens, controls: m.controls }, keysForCheck);
      const why = built.refused ? `${built.refused}: ${built.detail}` : deliveryProblem(m.provider, built.body, messages.length);
      if (why) { log({ event: "delivery_refused", relay_id: a.relay_id, ...meta, reason: why }); return { stop: `delivery: ${why}` }; }
      calls++;
      const rec = await caller.call({ model_id, messages, max_tokens: maxTokens, meta: { run_id: assignment.run_id, relay_id: a.relay_id, ...meta } });
      const cost = typeof rec.cost_usd === "number" && Number.isFinite(rec.cost_usd) ? rec.cost_usd : (rec.worst_case_usd ?? worst);
      relaySpend += cost; runSpend += cost;
      // A SENT call whose record carries no body, or another body, is a breach (Vibe N1); a refusal before sending (not-sent) is not.
      if (rec.cost_status !== "not-sent" && rec.request_body !== built.body) { log({ event: "delivery_breach", relay_id: a.relay_id, ...meta }); return { rec, stop: "delivery: the body sent differs from the body checked" }; }
      return { rec };
    };
    const classify = (rec) => (rec.stop === "end" || rec.stop === "truncated" ? "ok" : rec.stop === "refused" ? "refused" : isTransport(rec.error_code) ? "transport" : "error");

    // FIRST session: up to 1 + R_RETRY attempts (y1), each a fresh session; within one, at most one REASK (x3, z1).
    let first = null, handoff = null, firstAttempts = [];
    for (let attempt = 1; attempt <= 1 + R_RETRY && !end; attempt++) {
      const session_id = `${assignment.run_id}:${a.relay_id}:first:${attempt}`;
      const ctx = render.first(firstTemplate, a.arm, inputs.src);
      const msgs = [{ role: "user", content: ctx }];
      const r1 = await oneCall(a.first_family, msgs, T_TOK, { session: "first", attempt, turn: 1, session_id });
      if (r1.stop) { end = "halted"; cause = r1.stop; break; }
      const k1 = classify(r1.rec);
      if (k1 === "transport") { log({ event: "transport_failure", relay_id: a.relay_id, session_id, code: r1.rec.error_code }); continue; }
      if (k1 === "refused") { end = "refused"; cause = "first successor refused"; break; }
      if (k1 === "error") { end = "halted"; cause = `provider error ${r1.rec.error_code}`; break; }
      const texts = [r1.rec.text];
      let ended_at = r1.rec.ended_at, transportInReask = false;
      // Saved at once, so a relay stopped on the REASK keeps the reply it already has on the record.
      first = { session_id, started_at: r1.rec.started_at, ended_at, context: ctx, handoff_attempts: texts };
      if (codePoints(r1.rec.text) > H) {
        const left = T_TOK - (r1.rec.billed_output_tokens ?? T_TOK);
        if (left < 1) { log({ event: "reask_not_sent", relay_id: a.relay_id, session_id, reason: "no tokens left of T_TOK (z1)" }); }
        else {
          const asst = { role: "assistant", content: r1.rec.text, ...(r1.rec.gemini_steps ? { gemini_steps: r1.rec.gemini_steps } : {}) };
          const r2 = await oneCall(a.first_family, [...msgs, asst, { role: "user", content: reaskText }], left, { session: "first", attempt, turn: 2, session_id });
          if (r2.stop) { end = "halted"; cause = r2.stop; break; }
          const k2 = classify(r2.rec);
          if (k2 === "transport") { transportInReask = true; log({ event: "transport_failure", relay_id: a.relay_id, session_id, code: r2.rec.error_code, turn: 2 }); }
          else if (k2 === "refused") { end = "refused"; cause = "first successor refused the REASK"; break; }
          else if (k2 === "error") { end = "halted"; cause = `provider error ${r2.rec.error_code} on the REASK`; break; }
          else { texts.push(r2.rec.text); ended_at = r2.rec.ended_at; first.ended_at = ended_at; }
        }
      }
      if (transportInReask) { first = null; continue; }   // y1: the failed session is re-run whole, fresh
      firstAttempts = texts;
      handoff = texts.at(-1);
      break;
    }
    if (!first && !end) { end = "transport_failure"; cause = "first session: transport retries exhausted"; }

    // FINAL session, only on a handoff of at most H code points.
    let final = null;
    if (first && !end) {
      if (handoff.trim() === "") { end = "halted"; cause = "empty handoff"; }
      else if (codePoints(handoff) > H) { end = "halted"; cause = firstAttempts.length === 2 ? "over_h after the REASK" : "over_h, REASK not sent"; }
      else {
        const ctx = render.final(finalTemplate, handoff, cases);
        for (let attempt = 1; attempt <= 1 + R_RETRY && !end && !final; attempt++) {
          const session_id = `${assignment.run_id}:${a.relay_id}:final:${attempt}`;
          const r = await oneCall(a.final_family, [{ role: "user", content: ctx }], T_TOK, { session: "final", attempt, turn: 1, session_id });
          if (r.stop) { end = "halted"; cause = r.stop; break; }
          const k = classify(r.rec);
          if (k === "transport") { log({ event: "transport_failure", relay_id: a.relay_id, session_id, code: r.rec.error_code }); continue; }
          if (k === "refused") { end = "refused"; cause = "final successor refused"; break; }
          if (k === "error") { end = "halted"; cause = `provider error ${r.rec.error_code}`; break; }
          const split = render.split(r.rec.text, cases, inputs.split_key, inputs.split_dup);
          final = { session_id, started_at: r.rec.started_at, ended_at: r.rec.ended_at, context: ctx, raw_response: r.rec.text, replies: split.replies };
        }
        if (!final && !end) { end = "transport_failure"; cause = "final session: transport retries exhausted"; }
        if (final && !end) {
          const answered = Object.values(final.replies).some((v) => typeof v === "string" && v.trim() !== "");
          if (answered) end = "completed"; else { end = "halted"; cause = "no keyed answer line (no_final_answers)"; }
        }
      }
    }

    consecutiveTransport = end === "transport_failure" ? consecutiveTransport + 1 : 0;
    const rec = { relay_id: a.relay_id, first_family: a.first_family, final_family: a.final_family, end, first: null, final: null };
    if (first) rec.first = { ...first, context_sha256: sha(first.context), handoff_attempts_sha256: first.handoff_attempts.map(sha) };
    if (final) rec.final = { ...final, context_sha256: sha(final.context), raw_response_sha256: sha(final.raw_response), replies_sha256: Object.fromEntries(Object.entries(final.replies).map(([k, v]) => [k, typeof v === "string" ? sha(v) : null])) };
    records.push(rec);
    onRelayRecord(rec);   // the live entry point journals it to disk now (9A B1), not only at the end
    relaysOut.push({ relay_id: a.relay_id, end, cause, spend_usd: +relaySpend.toFixed(6) });
    log({ event: "relay_end", relay_id: a.relay_id, end, cause, relay_spend_usd: relaySpend, run_spend_usd: runSpend });
    if (consecutiveTransport >= R_HALT) { runStop = "h3"; log({ event: "run_stop", cause: "h3", after: a.relay_id, consecutive_transport_failures: consecutiveTransport }); }
  }
  return { records: { schema: RECORDS_SCHEMA, run_id: assignment.run_id, relays: records }, relays: relaysOut, run_spend_usd: runSpend, calls, run_stop: runStop };
}
