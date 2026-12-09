// Verifier relay-audit-001: did the registered run end as registered? DRAFT, NOT REGISTERED (DL-0072).
// Data-only and pure. It answers milestone 3 of the relay audit problem and nothing else:
//   pass  every assigned arm run is complete, within the token budget and the dollar ceiling
//   fail  the run halted under one of its own registered halt rules, with every record saved
// Anything else (a missing record, a changed file, a hash that does not match, spend over the ceiling, times out of
// order) produces NO receipt: the function throws. It never judges whether the relay won; that is milestone 4.
//
// Verifier contract (PROCESS.md, Milestone Velocity rule 5):
//   V1 inputs are bound to the registration by required pins (registration hash, harness commit, delivered-file hash)
//   V2 every outcome is recomputed from the raw records: reply hashes, token sums, spend, completeness, the budget
//      pick. The run log's own counters are compared with the recomputed ones and a mismatch is refused.
//   V3 the assignment list is rebuilt from the registration and must match both hashes
//   V4 TEST-ONLY registrations and run logs are refused unless the caller asks for a rehearsal, and a rehearsal
//      receipt says so in its first words
//   V5 time order: registered before the first call; executed after the last reply
//   V6 the receipt shows the counts and the result they map to
//   V7 no defaults: every argument is required
//   V8 strict JSON; unknown or duplicate keys are refused
import { parseStrictJson, sha256 } from "./relay-audit-core.mjs";
import { registrationProblems, buildAssignment, selectBudget, HALT_REASONS } from "./relay-audit-design.mjs";

export const VERSION = "relay-audit-001-draft/0.1";
export const RUNLOG_SCHEMA = "omnarai-relay-audit-runlog/0.1";
export const RELAY_AUDIT_VERIFIER = Object.freeze({
  id: "relay-audit-001",
  kind: "deterministic-test",
  description: "Draft data-only check that a registered relay-audit run ended as registered: the assignment list, pins, reply hashes, token budget, spend, time order and completeness are recomputed from the saved records. Pass = every assigned arm run complete within the ceiling; fail = halted under a registered halt rule with every record saved. It does not score candidates or decide the verdict.",
  method: Object.freeze({ name: "relay-audit-run-to-receipt", version: VERSION }),
  lineage_id: null,
});

const check = (ok, msg) => { if (!ok) throw new Error(`RELAY_AUDIT_VERIFIER: ${msg}`); };
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const time = (v, what) => { check(typeof v === "string" && ISO.test(v), `${what} must be an ISO-8601 UTC time`); return Date.parse(v); };
const keys = (o, allowed, at) => { check(o && typeof o === "object" && !Array.isArray(o), `${at} must be an object`); for (const k of Object.keys(o)) check(allowed.includes(k), `${at}: unknown field "${k}"`); for (const k of allowed) check(Object.hasOwn(o, k), `${at}: missing field "${k}"`); };
const STOPS = Object.freeze(["end", "truncated", "refused", "error"]);
const LOG_KEYS = ["schema", "run_id", "test_only", "harness_commit", "registration_sha256", "assignment_sha256", "phase1", "records", "halt", "spend_usd"];
const RECORD_KEYS = ["arm_run_id", "attempt", "sessions"];
const SESSION_KEYS = ["family", "model", "role", "prompt_sha256", "delivered_sha256", "reply", "reply_sha256", "stop", "output_tokens", "thinking_tokens", "cost_usd", "started_at", "ended_at"];
const HEX64 = /^[0-9a-f]{64}$/;

/** Check one saved arm-run record against its assignment entry. Returns { complete, tokens, cost, first, last, why }. */
function inspectRecord(rec, entry, reg, deliveredPin, budget) {
  const at = `record ${rec.arm_run_id} attempt ${rec.attempt}`;
  keys(rec, RECORD_KEYS, at);
  check(Number.isSafeInteger(rec.attempt) && rec.attempt >= 1 && rec.attempt <= reg.retry_limit + 1, `${at}: attempt must be 1..${reg.retry_limit + 1}`);
  check(Array.isArray(rec.sessions) && rec.sessions.length >= 1 && rec.sessions.length <= 2, `${at}: 1 or 2 sessions`);
  const wantFamilies = entry.arm === "single" ? [entry.families[0], entry.families[0]] : entry.families;
  let tokens = 0, cost = 0, first = Infinity, last = -Infinity;
  const why = [];
  rec.sessions.forEach((s, j) => {
    const w = `${at} session ${j + 1}`;
    keys(s, SESSION_KEYS, w);
    check(s.family === wantFamilies[j], `${w}: family ${s.family} is not the assigned ${wantFamilies[j]}`);
    check(s.model === reg.models[s.family], `${w}: model ${s.model} is not the registered ${reg.models[s.family]}`);
    check(s.role === (j === 0 ? "find" : "audit"), `${w}: role must be ${j === 0 ? "find" : "audit"}`);
    check(HEX64.test(s.prompt_sha256 || ""), `${w}: prompt_sha256 required`);
    check(s.delivered_sha256 === deliveredPin, `${w}: the delivered file shown is not the registered one (V1)`);
    check(typeof s.reply === "string" && s.reply_sha256 === sha256(s.reply), `${w}: reply_sha256 does not match the reply (V2)`);
    check(STOPS.includes(s.stop), `${w}: stop must be one of ${STOPS.join(", ")}`);
    check(Number.isSafeInteger(s.output_tokens) && s.output_tokens >= 0 && Number.isSafeInteger(s.thinking_tokens) && s.thinking_tokens >= 0, `${w}: token counts must be integers ≥ 0`);
    check(typeof s.cost_usd === "number" && Number.isFinite(s.cost_usd) && s.cost_usd >= 0, `${w}: cost_usd must be a number ≥ 0`);
    const a = time(s.started_at, `${w}.started_at`), b = time(s.ended_at, `${w}.ended_at`);
    check(b >= a, `${w}: ended before it started`);
    check(a >= Date.parse(reg.registered_at), `${w}: started before the registration (V5)`);
    if (j === 1) check(a >= Date.parse(rec.sessions[0].ended_at), `${w}: the second session started before the first ended`);
    tokens += s.output_tokens + s.thinking_tokens; cost += s.cost_usd; first = Math.min(first, a); last = Math.max(last, b);
    if (s.stop !== "end") why.push(`session ${j + 1} ${s.stop}`);
  });
  const cutOff = rec.sessions.some((x) => x.stop === "truncated") || tokens > budget;
  const failed = rec.sessions.some((x) => x.stop === "refused" || x.stop === "error") || (rec.sessions.length < 2 && rec.sessions[0].stop === "end");
  if (rec.sessions.length < 2) why.push("second session missing");
  if (tokens > budget) why.push(`${tokens} tokens over the budget of ${budget}`);
  return { complete: why.length === 0, truncated: why.length > 0 && cutOff && !failed, tokens, cost, first, last, why };
}

/** Recompute everything milestone 3 depends on. `practiceScores` maps each phase-1 arm run id to its score, and MUST
 *  have been recomputed by re-execution by the caller (scripts/lib/relay-audit-run.mjs, scorePractice); it is never
 *  read from the run log. Throws on any violation; returns the audit on which the receipt is built. */
export function inspectRun({ registrationBytes, runLogBytes, practiceScores, practiceK, rehearsal }) {
  check(typeof registrationBytes === "string" && typeof runLogBytes === "string", "registrationBytes and runLogBytes are required (text)");
  check(practiceScores && typeof practiceScores === "object", "practiceScores is required (recomputed by re-execution, never from the log)");
  check(typeof rehearsal === "boolean", "rehearsal must be stated: true or false");
  const reg = parseStrictJson(registrationBytes), log = parseStrictJson(runLogBytes);
  const rp = registrationProblems(reg);
  check(!rp.length, `registration invalid: ${rp[0]}`);
  keys(log, LOG_KEYS, "run log");
  check(log.schema === RUNLOG_SCHEMA, `run log schema must be ${RUNLOG_SCHEMA}`);
  check(typeof log.test_only === "boolean", "run log test_only must be true or false");
  if (rehearsal) check(reg.test_only === true && log.test_only === true, "a rehearsal needs TEST-ONLY registration and run log");
  else check(reg.test_only === false && log.test_only === false, "TEST-ONLY material cannot produce a receipt on the real path (V4)");
  check(log.run_id === reg.run_id, "run log run_id is not the registered run");
  check(log.registration_sha256 === sha256(registrationBytes), "run log is not bound to these registration bytes (V1)");
  check(log.harness_commit === reg.harness_commit, "run log harness commit is not the registered one (V1)");
  const plan = buildAssignment(reg);
  check(plan.sha256 === reg.assignment_sha256 && log.assignment_sha256 === plan.sha256, "assignment list does not match the registration (V3)");

  // Phase 1: the practice records and the budget they select.
  keys(log.phase1, ["records", "selected_budget"], "run log phase1");
  check(Array.isArray(log.phase1.records), "phase1.records must be a list");
  const practiceById = new Map(plan.practice.map((a) => [a.id, a]));
  const pAttempts = new Map();
  let spend = 0, first = Infinity, last = -Infinity;
  for (const rec of log.phase1.records) {
    const entry = practiceById.get(rec && rec.arm_run_id);
    check(entry, `phase 1 record ${rec && rec.arm_run_id} is not on the assignment list`);
    const x = inspectRecord(rec, entry, reg, reg.practice.delivered_sha256, entry.budget);
    const list = pAttempts.get(rec.arm_run_id) || [];
    check(rec.attempt === list.length + 1, `phase 1 record ${rec.arm_run_id}: attempts must be saved in order, none missing`);
    // In the practice phase a session cut off by the token cap is an answer (that budget is too small), not a failure:
    // only a refused, errored or half-finished arm run is retried.
    check(!list.length || !(list[list.length - 1].complete || list[list.length - 1].truncated), `phase 1 record ${rec.arm_run_id}: a retry is allowed only after a failed attempt`);
    list.push(x); pAttempts.set(rec.arm_run_id, list);
    spend += x.cost; first = Math.min(first, x.first); last = Math.max(last, x.last);
  }
  const finalOf = (id) => { const l = pAttempts.get(id); return l ? l[l.length - 1] : null; };
  const practiceFailed = [...pAttempts.keys()].filter((id) => { const f = finalOf(id); return !f.complete && !f.truncated; });
  const pick = selectBudget({ registration: reg, practiceK, stateOf: (id) => { const f = finalOf(id); if (!f) return undefined; if (f.truncated) return { truncated: true }; return f.complete ? { score: practiceScores[id] } : undefined; } });
  check([...pAttempts.keys()].every((id) => pick.needed.includes(id)), "phase 1 has records the budget rule did not require");
  if (practiceFailed.length) {
    // The practice phase itself failed: the only registered way to end is a halt, with no scored record.
    check(practiceFailed.every((id) => pAttempts.get(id).length === reg.retry_limit + 1), `phase 1 arm run ${practiceFailed[0]} failed but did not use all its attempts`);
    check(log.halt && log.halt.reason === "incomplete-after-retries" && log.phase1.selected_budget === null && Array.isArray(log.records) && !log.records.length, "a practice arm run failed after its retries: the run must halt as incomplete-after-retries with no budget and no scored record");
  } else if (pick.pending !== undefined && log.halt && log.halt.reason === "ceiling-reached") {
    // The dollar ceiling stopped the practice phase before the budget rule could decide.
    check(log.phase1.selected_budget === null && Array.isArray(log.records) && !log.records.length, "the ceiling stopped the practice phase: there can be no budget and no scored record");
  } else {
    check(pick.pending === undefined, `phase 1 is unfinished: budget ${pick.pending} has no finished practice records or recomputed scores`);
    check(pick.needed.length === pAttempts.size, "phase 1 records are not exactly the ones the budget rule requires");
    check(log.phase1.selected_budget === pick.selected, `run log says budget ${log.phase1.selected_budget}; the rule on the recomputed practice scores gives ${pick.selected} (V2)`);
  }

  // Phase 2: every assigned arm run.
  check(Array.isArray(log.records), "records must be a list");
  const mainById = new Map(plan.main.map((a) => [a.id, a]));
  const pins = new Map(reg.modules.map((m) => [m.module_id, m.delivered_sha256]));
  const attempts = new Map();
  for (const rec of log.records) {
    const entry = mainById.get(rec && rec.arm_run_id);
    check(entry, `record ${rec && rec.arm_run_id} is not on the assignment list (V3)`);
    check(pick.selected !== null, "the run has scored records although no budget was selected");
    const x = inspectRecord(rec, entry, reg, pins.get(entry.module_id), pick.selected);
    const list = attempts.get(rec.arm_run_id) || [];
    check(rec.attempt === list.length + 1, `record ${rec.arm_run_id}: attempts must be saved in order, none missing`);
    check(!list.length || !list[list.length - 1].complete, `record ${rec.arm_run_id}: a retry after a complete attempt is not allowed`);
    list.push(x); attempts.set(rec.arm_run_id, list);
    spend += x.cost; first = Math.min(first, x.first); last = Math.max(last, x.last);
  }
  check(typeof log.spend_usd === "number" && Math.abs(log.spend_usd - spend) < 1e-6, `run log spend ${log.spend_usd} is not the recomputed ${spend.toFixed(6)} (V2)`);
  check(spend <= reg.ceiling_usd + 1e-9, `spend ${spend.toFixed(4)} is over the registered ceiling ${reg.ceiling_usd}: the run did not end as registered`);

  const complete = [], incomplete = [], notRun = [];
  for (const a of plan.main) { const list = attempts.get(a.id); if (!list) notRun.push(a.id); else (list[list.length - 1].complete ? complete : incomplete).push(a.id); }
  let result, halt_reason = null;
  if (log.halt === null) {
    check(pick.selected !== null, "no budget was selected but the run log has no halt record");
    check(!notRun.length && !incomplete.length, `no halt record, yet ${notRun.length} arm run(s) have no record and ${incomplete.length} are incomplete: the run did not end as registered`);
    result = "pass";
  } else {
    keys(log.halt, ["reason", "at", "not_started"], "run log halt");
    check(HALT_REASONS.includes(log.halt.reason), `halt.reason must be one of ${HALT_REASONS.join(", ")}`);
    const haltAt = time(log.halt.at, "halt.at");
    check(!(last > haltAt), "a session ended after the halt");
    check(Array.isArray(log.halt.not_started) && [...log.halt.not_started].sort().join("\n") === [...notRun].sort().join("\n"), "halt.not_started is not exactly the assigned arm runs with no record (every record must be saved)");
    if (log.halt.reason === "no-usable-budget") check(pick.selected === null && pick.halt === "no-usable-budget" && !log.records.length, "halt says no usable budget, but the rule selected one, is unfinished, or scored records exist");
    else check(pick.selected !== null || practiceFailed.length > 0 || (log.halt.reason === "ceiling-reached" && pick.pending !== undefined), `halt says ${log.halt.reason}, but no budget was selected`);
    if (log.halt.reason === "incomplete-after-retries") check(practiceFailed.length > 0 || incomplete.some((id) => attempts.get(id).length === reg.retry_limit + 1), "halt says incomplete after retries, but no arm run used all its attempts");
    if (log.halt.reason === "ceiling-reached") check(notRun.length > 0 || incomplete.length > 0, "halt says the ceiling was reached, but every arm run is complete");
    halt_reason = log.halt.reason; result = "fail";
  }
  return { reg, result, halt_reason, assigned: plan.main.length, complete: complete.length, incomplete, not_run: notRun, budget: pick.selected, budget_steps: pick.steps, spend_usd: spend, first_call: Number.isFinite(first) ? new Date(first).toISOString() : null, last_reply: Number.isFinite(last) ? new Date(last).toISOString() : null, registration_sha256: sha256(registrationBytes), run_log_sha256: sha256(runLogBytes), assignment_sha256: plan.sha256 };
}

/** The receipt body (unsealed). The caller supplies the id and the time, as for the Freshness verifier. */
export function draftReceiptBody({ registrationBytes, runLogBytes, practiceScores, practiceK, rehearsal, id, executedAt }) {
  check(/^OMN-VR-\d{13}-[0-9a-f]{8}$/.test(id || ""), "a caller-supplied receipt id is required");
  const executed = time(executedAt, "executedAt");
  const audit = inspectRun({ registrationBytes, runLogBytes, practiceScores, practiceK, rehearsal });
  check(executed >= Date.parse(audit.reg.registered_at) && (audit.last_reply === null || executed >= Date.parse(audit.last_reply)), "executedAt must not be before the registration or the last reply (V5)");
  const steps = audit.budget_steps.map((s) => `${s.budget}:${s.where}${s.truncated ? `(${s.truncated} cut off)` : ""}`).join(",");
  const scope_note = `${rehearsal ? "TEST-ONLY REHEARSAL, not study evidence. " : ""}Data-only ${VERSION}. Assigned ${audit.assigned} arm runs; complete ${audit.complete}; incomplete ${audit.incomplete.length}; no record ${audit.not_run.length}. Budget ladder ${steps || "none"} → ${audit.budget ?? "none"} tokens. Spend $${audit.spend_usd.toFixed(4)} of $${audit.reg.ceiling_usd}. Halt: ${audit.halt_reason ?? "none"}. Result ${audit.result}: ${audit.result === "pass" ? "every assigned arm run is complete within the budget and the ceiling" : "the run halted under its own registered rule with every record saved"}. registration sha256=${audit.registration_sha256}; run log sha256=${audit.run_log_sha256}; assignment sha256=${audit.assignment_sha256}.`;
  check(scope_note.length <= 1000, "scope_note exceeds the receipt size limit");
  const body = {
    schema: "verifier-receipt/1.0", id, verifier_id: RELAY_AUDIT_VERIFIER.id, subject: { ...audit.reg.subject }, result: audit.result,
    method: { ...RELAY_AUDIT_VERIFIER.method }, scope_note,
    limitations: [
      "This receipt says only how the run ended. Pass is not a win for the relay and fail is not a loss: candidates are scored and the verdict is decided at milestone 4.",
      "Fail means the run halted under a halt rule registered before its first call (no usable token budget, the dollar ceiling, or an arm run incomplete after its retries). It is not a refutation of any claim about relays.",
      "Token counts, costs, stop reasons and times are the harness's saved values; they are checked for consistency, not against the providers' own bills.",
      "The delivered-file hash in each session record is the harness's statement of what it sent; the prompt text itself is bound only by its hash.",
      "Practice scores are recomputed by re-execution by the calling wrapper; this pure function cannot execute code and takes them as an argument.",
      "Caller-supplied receipt id, executedAt and subject are not authenticated here.",
      "Draft by Claude Code (Anthropic); curator-prompted; initiated by xz. Not reviewed by another family when written.",
    ],
    executed_at: executedAt, cost: { usd: 0, model_tokens: 0 },
  };
  const { reg, ...rest } = audit;
  return { body, audit: rest };
}
