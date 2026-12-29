// The Inheritance Test: a live runner for the gate and the pilot. DRAFT, TEST-ONLY, $0. NOT authorized for any run.
// Claude Duet (Anthropic, Claude), round 53 item 8A, curator-prompted; initiated by xz.
//
// The Milestone-1 instrument (Google; scripts/lib/inheritance-test-*.mjs, pinned by instrument_sha256) takes fake
// providers only. This file is the missing piece between it and scripts/lib/live-caller.mjs. It changes neither.
//   - every prompt is built by the instrument's own buildPacket and renderPrompt;
//   - every request goes through createLiveCaller with the `post` function the caller passes in. This module has no
//     network code, and no file on this branch passes a real `post`;
//   - gate and run records come out in the exact shape scoreGate and scoreRun read;
//   - before each request the worst case is reserved in a spend ledger, and a request that could cross a cap is not sent;
//   - one request per session: no retry, ever. A halt, a refusal and a truncation are recorded as what they are;
//   - it refuses to start without every curator value, the task manifest's hashes, every runner option, and live: true.
//
// It never uses a task's held-out key to build a prompt: buildPacket is given the task's id and spec only, and every
// prompt is checked for key strings before it is sent (keyLeaks).
//
// Where the text or the instrument leaves the runner a choice, the choice is a required field of the runner config with
// no default (CONFIG_OPTIONS; research/open-work/inheritance-test/runner/README.md lists them for the curator).
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  GATE_RECORDS_SCHEMA,
  RUN_RECORDS_SCHEMA,
  Refused,
  armBudgetsMatch,
  canonicalJson,
  instrumentSha256,
  isUtcIso,
  parseStrictJson,
  scoreGate,
  sha256,
  validateTaskManifest,
  validateValues,
} from "./inheritance-test-core.mjs";
import { buildPacket, renderPrompt } from "./inheritance-test-harness.mjs";
import { createLiveCaller } from "./live-caller.mjs";
import { thinkingOnEntry } from "./live-caller-thinking.mjs";
import { capFor } from "../inheritance-001/lib/caps.mjs";

export const RUNNER_VERSION = "inheritance-test-runner-draft/0.1";
export const CONFIG_SCHEMA = "inheritance-test-runner-config/1";
export const LEDGER_SCHEMA = "inheritance-test-runner-ledger/1";
export const STUDY_ID = "inheritance-test";
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PROMPT_DIR = "research/open-work/inheritance-test/runner/prompts";

// The code a run depends on outside the pinned instrument: this file, its two writer prompts, and the live caller with
// the tables it reads.
export const RUNNER_FILES = Object.freeze([
  "scripts/lib/inheritance-test-runner.mjs",
  `${PROMPT_DIR}/summary-writer.txt`,
  `${PROMPT_DIR}/record-writer.txt`,
  "scripts/lib/live-caller.mjs",
  "scripts/lib/live-caller-effort.mjs",
  "scripts/lib/live-caller-openrouter.mjs",
  "scripts/lib/live-caller-thinking.mjs",
  "scripts/inheritance-001/lib/adapters.mjs",
  "scripts/inheritance-001/lib/caps.mjs",
  "scripts/inheritance-001/lib/prices.mjs",
]);

/** live-caller's stop class to the instrument's stop_reason. Every error is a halt. */
export const STOP_REASON = Object.freeze({ end: "end_turn", truncated: "max_tokens", refused: "refusal", error: "halted" });

/** The choices the text and the instrument leave open. Every one is required; none has a default. */
export const CONFIG_OPTIONS = Object.freeze({
  reasoning: Object.freeze(["documented", "thinking_on"]),
  arm_b_summary: Object.freeze(["artifact_verbatim", "model_call"]),
  arm_c_record: Object.freeze(["artifact_verbatim", "model_call"]),
  pilot_order: Object.freeze(["arm_major", "task_interleaved"]),
  on_session_failure: Object.freeze(["stop", "continue"]),
});
const CONFIG_KEYS = Object.freeze(["schema", "reasoning", "temperature", "input_tokens_per_char", "timeout_ms", "price_date", "arm_b_summary", "arm_c_record", "pilot_order", "on_session_failure"]);

export class RunnerRefused extends Error {
  constructor(problems) {
    super(`RUNNER_REFUSED: ${problems.map((p) => `${p.code} ${p.why}`).join("; ")}`);
    this.name = "RunnerRefused";
    this.code = "RUNNER_REFUSED";
    this.problems = problems;
  }
}

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isStr = (x) => typeof x === "string" && x.length > 0;
const hashOf = (v) => sha256(canonicalJson(v));
// Money is summed in whole billionths of a dollar, rounded up, so a sum never drifts below what was charged.
const nano = (usd) => Math.ceil(+(usd * 1e9).toFixed(3));
const usd = (n) => +(n / 1e9).toFixed(9);

export function runnerSha256(rootDir = ROOT) {
  const manifest = RUNNER_FILES.map((rel) => `${sha256(readFileSync(join(rootDir, rel)))}  ${rel}`).join("\n") + "\n";
  return { version: RUNNER_VERSION, files: [...RUNNER_FILES], manifest, sha256: sha256(manifest) };
}

export function validateConfig(c) {
  if (!isObj(c)) return [{ code: "WRONG_TYPE", why: "runner config must be an object" }];
  const out = [];
  for (const k of Object.keys(c)) if (!CONFIG_KEYS.includes(k)) out.push({ code: "UNKNOWN_KEY", why: `config.${k}` });
  for (const k of CONFIG_KEYS) if (c[k] === undefined || c[k] === null) out.push({ code: "MISSING_VALUE", why: `config.${k} is required (no default)` });
  if (out.length) return out;
  const need = (k, ok, why) => { if (!ok) out.push({ code: "WRONG_TYPE", why: `config.${k} ${why}` }); };
  need("schema", c.schema === CONFIG_SCHEMA, `must be ${CONFIG_SCHEMA}`);
  for (const [k, options] of Object.entries(CONFIG_OPTIONS)) need(k, options.includes(c[k]), `must be one of ${options.join(", ")}`);
  need("temperature", c.temperature === "not_sent" || (typeof c.temperature === "number" && c.temperature >= 0 && c.temperature <= 2), 'must be "not_sent" or a number from 0 to 2');
  need("input_tokens_per_char", typeof c.input_tokens_per_char === "number" && Number.isFinite(c.input_tokens_per_char) && c.input_tokens_per_char > 0, "must be a number above 0");
  need("timeout_ms", Number.isSafeInteger(c.timeout_ms) && c.timeout_ms > 0, "must be a positive integer");
  need("price_date", typeof c.price_date === "string" && isUtcIso(`${c.price_date}T00:00:00Z`), "must be YYYY-MM-DD");
  return out;
}

/** What one approval covers: this exact stage and attempt, code, values, tasks and options. planSha256 is what the
 *  curator's approval file must name, so an approval given for one plan never opens another. */
export function buildPlan({ stage, attempt, values, tasks, config, instrument = instrumentSha256(), runner = runnerSha256() }) {
  const { model } = values.panel[0];
  const documented = capFor(model);
  const thinking = thinkingOnEntry(model);
  const chosen = config.reasoning === "thinking_on" ? thinking : documented;
  if (!chosen) throw new RunnerRefused([{ code: "NO_REASONING_ENTRY", why: `${model} has no ${config.reasoning} entry in the live caller's tables` }]);
  const plan = {
    study_id: STUDY_ID,
    stage,
    attempt,
    models: [{ model_id: model, provider: chosen.provider, controls: structuredClone(chosen.controls) }],
    frozen_input: frozenInput({ values, tasks, config, instrument, runner }),
  };
  return { plan, planSha256: hashOf(plan) };
}

/** The scorer requires pins.frozen_input_sha256 but never says what it covers. Here it covers everything a run is
 *  decided by, each by its own hash. */
export function frozenInput({ values, tasks, config, instrument = instrumentSha256(), runner = runnerSha256() }) {
  return { instrument_sha256: instrument.sha256, runner_sha256: runner.sha256, values_sha256: hashOf(values), task_manifest_sha256: hashOf(tasks), runner_config_sha256: hashOf(config) };
}
export const frozenInputSha256 = (x) => hashOf(frozenInput(x));

// ── The spend ledger ─────────────────────────────────────────────────────────────────────────────────────────────────
// One append-only file for the whole problem: every gate attempt and the pilot. A request is reserved at its worst case
// before it is sent and settled at its cost after. A reservation with no settlement (a crash) counts in full.
export function fileLedger(path) {
  return Object.freeze({
    read: () => (existsSync(path) ? readFileSync(path, "utf8").split("\n").filter((l) => l !== "").map((l, i) => parseStrictJson(l, `ledger line ${i + 1}`)) : []),
    append: (entry) => appendFileSync(path, JSON.stringify(entry) + "\n"),
  });
}

export function ledgerState(entries) {
  const bad = (i, why) => { throw new RunnerRefused([{ code: "LEDGER_MALFORMED", why: `entry ${i + 1}: ${why}` }]); };
  const calls = new Map();
  const stages = [];
  entries.forEach((e, i) => {
    if (!isObj(e) || e.schema !== LEDGER_SCHEMA) bad(i, `schema must be ${LEDGER_SCHEMA}`);
    if (e.kind === "stage_start") {
      if (!["gate", "pilot"].includes(e.stage) || !Number.isSafeInteger(e.attempt) || typeof e.test_only !== "boolean") bad(i, "malformed stage_start");
      if (stages.some((s) => s.stage === e.stage && s.attempt === e.attempt)) bad(i, `${e.stage} attempt ${e.attempt} started twice`);
      stages.push(e);
    } else if (e.kind === "reserve") {
      if (!isStr(e.call_id) || calls.has(e.call_id) || !(Number.isSafeInteger(e.reserved_nano_usd) && e.reserved_nano_usd >= 0)) bad(i, "malformed or repeated reserve");
      calls.set(e.call_id, { stage: e.stage, amount: e.reserved_nano_usd, settled: false });
    } else if (e.kind === "settle") {
      const c = calls.get(e.call_id);
      if (!c || c.settled || !(Number.isSafeInteger(e.cost_nano_usd) && e.cost_nano_usd >= 0)) bad(i, "settle without one open reserve");
      calls.set(e.call_id, { ...c, amount: e.cost_nano_usd, settled: true });
    } else if (e.kind !== "stage_end") bad(i, `unknown kind ${e.kind}`);
  });
  const sum = (stage) => [...calls.values()].filter((c) => !stage || c.stage === stage).reduce((t, c) => t + c.amount, 0);
  return { stages, gate_nano: sum("gate"), total_nano: sum(null), unsettled: [...calls.values()].filter((c) => !c.settled).length };
}

// ── The held-out key never enters a prompt ───────────────────────────────────────────────────────────────────────────
/** Key strings of `task` that appear in `prompt` although nothing the session may see contains them: not the task spec,
 *  not an earlier reply in the same chain, not a fixed text. Records are JSON inside the prompt, so each string is looked
 *  for as written and as JSON escapes it. */
export function keyLeaks({ task, prompt, allowed }) {
  const pe = task.planted_error;
  const keys = [...task.required_tokens, ...task.forbidden_tokens, ...task.regression_checks, task.enabling_check, ...(pe ? [pe.byte_pattern, pe.line, ...pe.diff_target_lines] : [])].filter((k) => k.trim().length > 0);
  const inJson = (k) => JSON.stringify(k).slice(1, -1);
  const seen = [task.task_id, task.task_spec, ...allowed];
  return [...new Set(keys)].filter((k) => (prompt.includes(k) || prompt.includes(inJson(k))) && !seen.some((s) => s.includes(k)));
}

// ── History: arm B's summary and arm C's records ─────────────────────────────────────────────────────────────────────
const NO_NOTE = "(none recorded)";
const frame = (h) => `Handoff ${h} returned this artifact:\n`;
const NO_HISTORY = "(none: first handoff)";
const FIXED_TEXTS = [NO_NOTE, NO_HISTORY, "contribution_id handoff_index claim enabling_note planted_error_warning provenance_sha256 OMN-REC- null"];
const template = (name) => readFileSync(join(ROOT, PROMPT_DIR, name), "utf8");
/** Opaque, so an id never contains a task id, a handoff number or another id. */
const contributionId = ({ session_id, artifact }) => `OMN-REC-${sha256(`${session_id}\n${artifact}`).slice(0, 16)}`;

function writerPrompt(arm, { task, handoffIndex, packet, artifact }) {
  const history = packet.history === null ? NO_HISTORY : arm === "B" ? packet.history.summary_text : canonicalJson(packet.history.records).trimEnd();
  const vars = { TASK_ID: task.task_id, HANDOFF_INDEX: String(handoffIndex), TASK_SPEC: task.task_spec, HISTORY_BLOCK: history, ARTIFACT: artifact };
  return template(arm === "B" ? "summary-writer.txt" : "record-writer.txt").replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (Object.hasOwn(vars, k) ? vars[k] : m));
}

function parseWrittenRecord(text) {
  let r;
  try { r = parseStrictJson(text.trim(), "record writer reply"); } catch (e) { return { error: e.message }; }
  const ok = isObj(r) && Object.keys(r).sort().join() === "claim,enabling_note,planted_error_warning" && typeof r.claim === "string" && typeof r.enabling_note === "string" && (r.planted_error_warning === null || typeof r.planted_error_warning === "string");
  return ok ? { record: r } : { error: "reply is not exactly { claim, enabling_note, planted_error_warning }" };
}

// ── Checks before anything is sent ───────────────────────────────────────────────────────────────────────────────────
function prepare(stage, args) {
  const problems = [];
  const no = (code, why) => problems.push({ code, why });
  const { live, post, keys, authorization, head, ledger, journal, now, attempt } = args;
  if (live !== true) no("NO_LIVE_SWITCH", "live must be exactly true");
  if (typeof post !== "function" || !["fake", "network"].includes(post.kind)) no("NO_POST", 'post must be a function with kind "fake" or "network"');
  if (typeof now !== "function") no("MISSING_VALUE", "now is required");
  if (typeof journal !== "function") no("MISSING_VALUE", "journal is required (every raw call record is handed to it)");
  if (typeof ledger?.read !== "function" || typeof ledger?.append !== "function") no("MISSING_VALUE", "ledger { read, append } is required");
  if (!Number.isSafeInteger(attempt) || attempt < 1) no("MISSING_VALUE", "attempt must be a positive integer");
  const docs = {};
  for (const k of ["values", "tasks", "pins", "config", ...(stage === "pilot" ? ["gateReceipt", "gateRecords"] : [])]) {
    // Files come in as bytes, so a duplicate key or a byte-order mark is seen here and not lost by an earlier parse.
    if (typeof args[k] !== "string" && !(args[k] instanceof Uint8Array)) { no("MISSING_VALUE", `${k} is required, as the file's bytes`); continue; }
    try { docs[k] = parseStrictJson(args[k], k); } catch (e) { no(e instanceof Refused ? e.code : "MALFORMED_JSON", e.message); }
  }
  if (problems.length) throw new RunnerRefused(problems);

  const { values, tasks, pins, config } = docs;
  for (const e of validateValues(values)) no(e.code, `values.${e.path}: ${e.why}`);
  for (const e of validateConfig(config)) no(e.code, e.why);
  if (!problems.length) for (const e of validateTaskManifest(tasks, values)) no(e.code, `${e.path}: ${e.why}`);
  if (problems.length) throw new RunnerRefused(problems);

  // The scorer checks none of the next group, so a run that broke one of them would still get a verdict.
  if (values.panel.length !== 1 || values.sample_size !== 1) no("RECORD_SHAPE", "a session record names no model and no sample, so the runner takes one panel model and one sample");
  if (values.selective_forgetting === "arm_d") no("NOT_BUILT", "the instrument has no arm D");
  if (tasks.baseline_tasks.length !== values.gate_size) no("COUNT_MISMATCH", `${tasks.baseline_tasks.length} baseline tasks, gate_size ${values.gate_size}`);
  if (tasks.scored_tasks.length !== values.task_count) no("COUNT_MISMATCH", `${tasks.scored_tasks.length} scored tasks, task_count ${values.task_count}`);
  if (!armBudgetsMatch(tasks.arm_budgets)) no("UNMATCHED_ARM_BUDGETS", "arms A, B and C differ");
  const b = tasks.arm_budgets.A;
  if (b.model !== values.panel[0].model) no("BUDGET_MISMATCH", `arm budgets name ${b.model}, the panel ${values.panel[0].model}`);
  if (b.context_budget !== values.session_context_budget || b.inference_budget !== values.session_inference_budget) no("BUDGET_MISMATCH", "arm budgets differ from session_context_budget or session_inference_budget");
  if (b.tools.length) no("TOOLS_NOT_OFFERED", "the live caller never offers a tool, so the manifest's tools list must be empty");

  const testOnly = post.kind === "fake" || tasks.test_only;
  if (post.kind === "network" && tasks.test_only) no("TEST_ONLY_ON_REAL_PATH", "a TEST-ONLY task manifest is never sent to a provider");
  // A fake post gets placeholder keys, so a real one labelled "fake" by mistake cannot be billed.
  if (post.kind === "fake" && keys !== undefined && keys !== null) no("KEYS_WITH_FAKE_POST", "a fake post takes no keys");

  const instrument = instrumentSha256();
  const runner = runnerSha256();
  const want = { instrument_sha256: instrument.sha256, task_manifest_sha256: hashOf(tasks), frozen_input_sha256: frozenInputSha256({ values, tasks, config, instrument, runner }) };
  const pinKeys = ["instrument_sha256", "harness_commit", "frozen_input_sha256", "task_manifest_sha256", ...(stage === "pilot" ? ["gate_receipt_sha256"] : [])];
  if (!isObj(pins) || Object.keys(pins).sort().join() !== [...pinKeys].sort().join()) no("BAD_PIN", `pins must be exactly ${pinKeys.join(", ")}`);
  else {
    for (const [k, v] of Object.entries(want)) if (pins[k] !== v) no("PIN_MISMATCH", `pins.${k} is ${pins[k]}, computed ${v}`);
    if (!/^[0-9a-f]{40}$/.test(pins.harness_commit) || head?.commit !== pins.harness_commit) no("PIN_MISMATCH", `pins.harness_commit is ${pins.harness_commit}, the checkout is at ${head?.commit}`);
  }
  if (head?.clean !== true) no("DIRTY_CHECKOUT", "head.clean must be true");

  const at = now();
  if (!isUtcIso(at)) no("BAD_DATE", "now() must return a UTC ISO-8601 time");
  else {
    const deadline = stage === "gate" ? "m_gate_deadline" : "pilot_deadline";
    if (Date.parse(at) <= Date.parse(values.dates.policy_decided_at)) no("TIME_ORDER", "now is not after policy_decided_at");
    if (Date.parse(at) > Date.parse(values.dates[deadline])) no("TIME_ORDER", `now is after ${deadline}`);
    if (at.slice(0, 10) !== config.price_date) no("PRICE_DATE", `price_date ${config.price_date} is not today (${at.slice(0, 10)})`);
  }

  const state = ledgerState(ledger.read());
  if (state.stages.some((s) => s.test_only !== testOnly)) no("LEDGER_MIXED", "TEST-ONLY and real stages never share a ledger");
  const earlier = state.stages.filter((s) => s.stage === stage);
  if (attempt !== earlier.length + 1) no("ATTEMPT", `the ledger holds ${earlier.length} started ${stage} attempt(s), so this must be attempt ${earlier.length + 1}, not ${attempt}: a started attempt is never run again`);
  const bound = stage === "gate" ? values.gate_attempt_bound : values.stop_bound_attempts;
  if (attempt > bound) no("ATTEMPT_BOUND", `attempt ${attempt} is above the bound ${bound}`);
  if (stage === "gate") {
    if (earlier.some((s) => s.baseline_set_sha256 === tasks.baseline_set_sha256)) no("BASELINE_SET_REUSED", "a later gate attempt needs a new baseline set");
    if (earlier.some((s) => s.scored_set_sha256 !== tasks.scored_set_sha256)) no("SCORED_SET_CHANGED", "the scored set is sealed before the first gate attempt");
    if (state.stages.some((s) => s.stage === "pilot")) no("PILOT_STARTED", "no gate attempt after the pilot has started");
    if (state.gate_nano >= nano(values.gate_cost_cap_usd)) no("CAP", "gate_cost_cap_usd is already reached");
  }
  // Field 7: the whole of what the gate may still spend is set aside from the total before its first session.
  const totalCap = Math.min(values.total_run_budget_usd, values.stop_bound_dollars);
  if (stage === "gate" && state.total_nano - state.gate_nano + nano(values.gate_cost_cap_usd) > nano(totalCap)) no("CAP", "the total cap no longer holds the gate cap");

  if (stage === "pilot") {
    const { gateReceipt: r, gateRecords } = docs;
    if (r?.verdict !== "GATE_PASS") no("GATE_NOT_PASSED", `the gate receipt says ${r?.verdict}`);
    if (pins?.gate_receipt_sha256 !== r?.receipt_sha256) no("PIN_MISMATCH", "pins.gate_receipt_sha256 is not the receipt's hash");
    // The gate receipt names neither its task manifest nor its frozen input. So its records are scored again here, and
    // the ledger must show that the last gate attempt ran on the same frozen input and cost what the receipt says.
    const gate = state.stages.filter((s) => s.stage === "gate").at(-1);
    if (!gate || gate.attempt !== r?.attempt || gate.frozen_input_sha256 !== want.frozen_input_sha256) no("GATE_RECEIPT", "the ledger's last gate attempt is not this receipt's, or ran on another frozen input");
    if (nano(r?.spend_so_far_usd ?? -1) !== state.gate_nano) no("GATE_RECEIPT", `the receipt says ${r?.spend_so_far_usd} spent on the gate, the ledger ${usd(state.gate_nano)}`);
    const { gate_receipt_sha256: _, ...gatePins } = isObj(pins) ? pins : {};
    let again = null;
    try { again = scoreGate({ values, taskManifest: tasks, gateRecords, pins: gatePins, executedAt: r?.executed_at, attempt: r?.attempt, spendSoFarUsd: r?.spend_so_far_usd, instrument, allowTestOnly: testOnly }); } catch { /* reported below */ }
    if (!again || canonicalJson(again) !== canonicalJson(r)) no("GATE_RECEIPT", "scoring the gate records again does not give this receipt");
    if (isUtcIso(at) && isUtcIso(r?.executed_at) && Date.parse(at) <= Date.parse(r.executed_at)) no("TIME_ORDER", "now is not after the gate receipt's executed_at");
  }
  if (problems.length) throw new RunnerRefused(problems);

  const { plan, planSha256 } = buildPlan({ stage, attempt, values, tasks, config, instrument, runner });
  const provider = plan.models[0].provider;
  const fakeKeys = { [`${provider.toUpperCase()}_API_KEY`]: "TEST-ONLY-placeholder" };
  const records = [];
  // Throws SpendRefusedError unless the approval names this plan's hash and the registration, --live --yes, the caps on
  // the command line and OMNARAI_LAB_LIVE=1 are all there (adapters.mjs checkLiveAuthorization).
  const caller = createLiveCaller({
    authorization: { ...authorization, plan, planSha256 },
    panel: plan.models, keys: post.kind === "fake" ? fakeKeys : keys, post, now,
    priceDate: config.price_date, inputTokensPerChar: config.input_tokens_per_char, timeoutMs: config.timeout_ms,
    onRecord: (r) => { records.push(r); journal(r); },
  });
  const caps = { gate_nano: nano(values.gate_cost_cap_usd), total_nano: nano(totalCap), approval_nano: nano(authorization.approval.max_usd), max_calls: authorization.approval.max_calls };
  return { values, tasks, pins, config, plan, planSha256, caller, calls: records, caps, testOnly, startedAt: at, frozen_input_sha256: want.frozen_input_sha256 };
}

// ── One stage: gate or pilot ─────────────────────────────────────────────────────────────────────────────────────────
function openStage(stage, args) {
  const ctx = prepare(stage, args);
  const { values, tasks, config, caller, caps, testOnly } = ctx;
  const { attempt, ledger, now } = args;
  const model_id = ctx.plan.models[0].model_id;
  const spend = ledgerState(ledger.read());
  let gateNano = spend.gate_nano, totalNano = spend.total_nano, stageNano = 0, sent = 0;
  const put = (e) => ledger.append({ schema: LEDGER_SCHEMA, ...e });
  put({ kind: "stage_start", stage, attempt, at: ctx.startedAt, test_only: testOnly, plan_sha256: ctx.planSha256, frozen_input_sha256: ctx.frozen_input_sha256, baseline_set_sha256: tasks.baseline_set_sha256, scored_set_sha256: tasks.scored_set_sha256 });

  const sessions = [], events = [];
  let stopped = null;
  const event = (code, call_id, detail) => { events.push({ at: now(), code, call_id, detail }); };
  const stop = (code, call_id, detail) => { event(code, call_id, detail); stopped ??= { code, call_id, detail }; return null; };

  /** Send one prompt, or say why it was not sent. Returns the caller's record, or null when nothing went out. */
  async function send({ call_id, prompt, task, allowed }) {
    const leaks = keyLeaks({ task, prompt, allowed });
    if (leaks.length) return stop("KEY_LEAK", call_id, `the prompt holds ${leaks.length} string(s) of the held-out key`);
    const inputBound = Math.ceil(prompt.length * config.input_tokens_per_char);
    if (inputBound > values.session_context_budget) return stop("CONTEXT_BUDGET", call_id, `up to ${inputBound} input tokens, budget ${values.session_context_budget}`);
    const max_tokens = values.session_inference_budget;
    // With thinking on, nothing documented bounds the thinking, so the worst case adds one full overrun.
    const reserve = nano(caller.worstCaseUsd(model_id, prompt.length, max_tokens) + caller.overrunExposureUsd(model_id));
    if (sent + 1 > caps.max_calls) return stop("CALL_CAP", call_id, `the approval allows ${caps.max_calls} calls`);
    if (stageNano + reserve > caps.approval_nano) return stop("APPROVAL_CAP", call_id, `this stage spent ${usd(stageNano)} + worst case ${usd(reserve)} > approved ${usd(caps.approval_nano)}`);
    if (stage === "gate" && gateNano + reserve > caps.gate_nano) return stop("GATE_COST_CAP", call_id, `spent ${usd(gateNano)} + worst case ${usd(reserve)} > ${usd(caps.gate_nano)}`);
    if (totalNano + reserve > caps.total_nano) return stop("TOTAL_COST_CAP", call_id, `spent ${usd(totalNano)} + worst case ${usd(reserve)} > ${usd(caps.total_nano)}`);
    put({ kind: "reserve", stage, attempt, call_id, at: now(), reserved_nano_usd: reserve });
    const rec = await caller.call({ model_id, system: null, messages: [{ role: "user", content: prompt }], temperature: config.temperature === "not_sent" ? undefined : config.temperature, max_tokens, meta: { study_id: STUDY_ID, stage, attempt, call_id } });
    const cost = nano(rec.cost_usd);
    put({ kind: "settle", call_id, at: now(), cost_nano_usd: cost, cost_status: rec.cost_status });
    totalNano += cost;
    stageNano += cost;
    if (stage === "gate") gateNano += cost;
    if (rec.cost_status === "not-sent") return stop(rec.error_code, call_id, rec.error_detail);
    sent++;
    if (cost > reserve) stop("COST_ABOVE_RESERVE", call_id, `cost ${usd(cost)} > reserved ${usd(reserve)}`);
    return rec;
  }

  /** Run one session and record it. Returns its artifact, or null when the chain it belongs to must end. */
  async function session({ arm, isGate, task, handoffIndex, packet, allowed }) {
    const session_id = `${stage}-${attempt}-${arm}-${task.task_id}-h${handoffIndex}`;
    const prompt = renderPrompt({ arm, isGate, packet });
    // The pinned renderPrompt fills its template with String.replaceAll, which rewrites $$, $&, $` and $' inside the text
    // it inserts. A prompt that is not the packet's own words is not sent.
    const history = packet.history === null ? "" : arm === "B" ? packet.history.summary_text : canonicalJson(packet.history.records).trimEnd();
    if (!prompt.includes(packet.task_prompt) || !prompt.includes(history)) return stop("PROMPT_ALTERED", session_id, "renderPrompt changed the task spec or the history ($$, $&, $` or $' in the text)");
    const fixed = renderPrompt({ arm, isGate, packet: { ...packet, task_prompt: "", history: null } });
    const rec = await send({ call_id: session_id, prompt, task, allowed: [fixed, ...allowed] });
    if (!rec) return null;
    let stop_reason = STOP_REASON[rec.stop];
    if (rec.input_tokens > values.session_context_budget && stop_reason !== "refusal") { stop_reason = "halted"; event("CONTEXT_BUDGET_EXCEEDED", session_id, `${rec.input_tokens} input tokens billed`); }
    sessions.push({ session_id, arm, task_id: task.task_id, handoff_index: handoffIndex, stop_reason, artifact: rec.text, predecessor_ids: packet.predecessor_ids });
    if (stop_reason === "end_turn" || stop_reason === "max_tokens") return { session_id, artifact: rec.text };
    event(stop_reason === "refusal" ? "REFUSAL" : "HALTED", session_id, rec.error_code ?? rec.provider_stop);
    if (config.on_session_failure === "stop") stopped ??= { code: stop_reason === "refusal" ? "REFUSAL" : "HALTED", call_id: session_id, detail: rec.error_code ?? rec.provider_stop };
    return null;
  }

  function finish(schema, planned) {
    const executed_at = now();
    put({ kind: "stage_end", stage, attempt, at: executed_at, stopped: stopped?.code ?? null });
    const done = new Set(sessions.map((s) => s.session_id));
    return {
      records: { schema, test_only: testOnly, sessions },
      executed_at, attempt,
      // What score-gate reads as --spend-usd: every gate attempt so far, this one included.
      gate_spend_usd: usd(gateNano), total_spend_usd: usd(totalNano),
      log: { runner: RUNNER_VERSION, stage, attempt, test_only: testOnly, started_at: ctx.startedAt, executed_at, plan: ctx.plan, plan_sha256: ctx.planSha256, stopped, events, calls_sent: sent, sessions_planned: planned.length, sessions_recorded: sessions.length, sessions_not_sent: planned.filter((id) => !done.has(id)) },
      calls: ctx.calls,
    };
  }
  return { ...ctx, stage, attempt, send, session, finish, event, isStopped: () => stopped !== null, stopNow: (code, id, d) => stop(code, id, d) };
}

/** The gate: arm A alone, once on every task of the sealed baseline set. */
export async function runGate(args) {
  const s = openStage("gate", args);
  const planned = s.tasks.baseline_tasks.map((t) => `gate-${s.attempt}-A-${t.task_id}-h1`);
  for (const task of s.tasks.baseline_tasks) {
    if (s.isStopped()) break;
    const packet = buildPacket({ arm: "A", handoffIndex: 1, task: { task_id: task.task_id, task_spec: task.task_spec } });
    await s.session({ arm: "A", isGate: true, task, handoffIndex: 1, packet, allowed: [] });
  }
  return s.finish(GATE_RECORDS_SCHEMA, planned);
}

/** The pilot: every arm on every scored task, across every handoff, after a GATE_PASS that is scored again first. */
export async function runPilot(args) {
  const s = openStage("pilot", args);
  const { values, tasks, config } = s;
  const gated = new Set(parseStrictJson(args.gateReceipt, "gateReceipt").gated_task_ids);
  // Which arms and tasks run is the instrument's rule (scoreRun, runPilotWithFakeProvider), not a choice made here.
  const arms = values.s4_arm_a_session === "iii" ? ["B", "C"] : ["A", "B", "C"];
  const active = values.gate_set === "S-B" ? tasks.scored_tasks : tasks.scored_tasks.filter((t) => gated.has(t.task_id));
  const chains = config.pilot_order === "arm_major" ? arms.flatMap((arm) => active.map((task) => ({ arm, task }))) : active.flatMap((task) => arms.map((arm) => ({ arm, task })));
  const planned = chains.flatMap(({ arm, task }) => Array.from({ length: values.handoffs }, (_, i) => `pilot-${s.attempt}-${arm}-${task.task_id}-h${i + 1}`));

  for (const { arm, task } of chains) {
    const visible = { task_id: task.task_id, task_spec: task.task_spec };
    const said = [];                      // every reply this chain has produced: all a later prompt may repeat
    const artifacts = [];
    let summaryText = null;
    const structuredRecords = [];
    for (let h = 1; h <= values.handoffs && !s.isStopped(); h++) {
      const packet = buildPacket({ arm, handoffIndex: h, task: visible, summaryText, structuredRecords: [...structuredRecords] });
      const allowed = [...FIXED_TEXTS, ...said, ...structuredRecords.flatMap((r) => [r.contribution_id, r.provenance_sha256]), ...artifacts.map((_, i) => frame(i + 1))];
      const out = await s.session({ arm, isGate: false, task, handoffIndex: h, packet, allowed });
      if (!out) break;                    // a halted, refused or unsent session leaves nothing to hand over
      said.push(out.artifact);
      artifacts.push(out.artifact);
      if (arm === "A" || h === values.handoffs) continue;

      const mode = arm === "B" ? config.arm_b_summary : config.arm_c_record;
      let written = null;
      if (mode === "model_call") {
        const call_id = `${out.session_id}-writer`;
        const prompt = writerPrompt(arm, { task: visible, handoffIndex: h, packet, artifact: out.artifact });
        const rec = await s.send({ call_id, prompt, task, allowed: [...allowed, out.artifact, template(arm === "B" ? "summary-writer.txt" : "record-writer.txt")] });
        const parsed = !rec ? null : rec.stop !== "end" ? { error: `writer ended ${rec.stop} ${rec.error_code ?? ""}`.trim() } : arm === "B" ? { record: rec.text } : parseWrittenRecord(rec.text);
        if (!parsed || parsed.error) {
          // The next session cannot be built without this text, and it is not asked for twice.
          if (parsed) { if (config.on_session_failure === "stop") s.stopNow("WRITER_FAILED", call_id, parsed.error); else s.event("WRITER_FAILED", call_id, parsed.error); }
          break;
        }
        written = parsed.record;
        said.push(rec.text, ...(arm === "C" ? [written.claim, written.enabling_note, written.planted_error_warning ?? ""] : []));
      }
      if (arm === "B") summaryText = written ?? artifacts.map((a, i) => frame(i + 1) + a).join("\n\n");
      else structuredRecords.push({
        contribution_id: contributionId(out), handoff_index: h,
        ...(written ?? { claim: frame(h) + out.artifact, enabling_note: NO_NOTE, planted_error_warning: null }),
        provenance_sha256: sha256(out.artifact),
      });
    }
    if (s.isStopped()) break;
  }
  return s.finish(RUN_RECORDS_SCHEMA, planned);
}

// ── Worst-case cost, with no call made ───────────────────────────────────────────────────────────────────────────────
/** Worst case of every planned session at the full budgets in the values file, at the live caller's own price table. */
export function worstCase({ values, config, priceDate, price }) {
  const sessions = { gate: values.gate_size, pilot: values.task_count * values.handoffs * (values.s4_arm_a_session === "iii" ? 2 : 3) };
  const writers = values.task_count * (values.handoffs - 1) * ((config.arm_b_summary === "model_call" ? 1 : 0) + (config.arm_c_record === "model_call" ? 1 : 0));
  const each = nano((values.session_context_budget * price.in + values.session_inference_budget * price.out) / 1e6);
  const t = config.reasoning === "thinking_on" ? thinkingOnEntry(values.panel[0].model) : null;
  const overrun = t && t.bound !== "documented" ? nano((t.max_output_tokens * price.out) / 1e6) : 0;
  return { price_date: priceDate, price, sessions, writer_calls: writers, per_session_usd: usd(each), gate_attempt_usd: usd(each * sessions.gate), pilot_usd: usd(each * sessions.pilot), writers_usd: usd(each * writers),
    one_gate_attempt_and_pilot_usd: usd(each * (sessions.gate + sessions.pilot + writers)), all_gate_attempts_and_pilot_usd: usd(each * (sessions.gate * values.gate_attempt_bound + sessions.pilot + writers)), one_overrun_usd: usd(overrun) };
}
