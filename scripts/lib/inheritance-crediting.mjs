// Crediting path for The Inheritance Test: milestone 2 (the gate) and milestone 3 (the pilot run).
// Claude (Anthropic, Claude Opus 5.6, Claude chat), 29 Dec 2026, round 53 item 9A; curator-prompted; initiated by xz.
// TEST-ONLY: the problem is not registered. IT_FREEZE is null, so the real path refuses everything (NOT_FROZEN) until the
// curator's registered pins are written there. $0: data only; no file, clock, key or network is read here.
//
// Two converters: a gate receipt (GATE_PASS) and a run receipt (PASS or FAIL) of the pinned instrument -> a sealed
// verifier-receipt/1.0 ("pass"; "pass" or "fail"). GATE_INCONCLUSIVE and INCONCLUSIVE never make a receipt.
//
// The verifier contract (rule 13), by check code:
//   V1 pins required and equal to the freeze (BAD_PINS, NOT_FROZEN, PIN_NOT_FROZEN, PIN_MISMATCH, INSTRUMENT_MISMATCH)
//   V2 this module's own arithmetic from the raw artifacts (RECOUNT_MISMATCH), then the pinned scorer must give the
//      receipt back byte for byte (RESCORE_MISMATCH); for a run the gate is re-scored too
//   V3 the task manifest bound by hash AND to the values: set sizes, model, budgets, no extra session (MANIFEST_NOT_VALUES,
//      EXTRA_SESSION). The pinned scorer does not check these: see crediting/README.md, F1
//   V4 TEST-ONLY refused on the real path, never mixed (TEST_ONLY)
//   V5 time order, from the files and from the public record (BAD_TIME, VERIFIER_LATE, GATE_NOT_CREDITED, BAD_SUBJECT)
//   V6 every cell written in the receipt, or refused, never cut (CELLS_DO_NOT_FIT)
//   V7 every input required (MISSING_INPUT)   V8 strict JSON, exact key sets (MALFORMED_JSON, DUPLICATE_KEY, BAD_PINS)
import { createHash } from "node:crypto";
import { seal, isIntact, validateReceipt, RECEIPT_ID_RE } from "../../api/_work.js";
import { IT_INSTRUMENT_SHA256 } from "./inheritance-instrument.mjs";

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const HEX64 = /^[0-9a-f]{64}$/, HEX40 = /^[0-9a-f]{40}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const fail = (code, msg) => { const e = new Error(`${code}: ${msg}`); e.code = code; throw e; };
const need = (ok, code, msg) => { if (!ok) fail(code, msg); };
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isUtc = (v) => typeof v === "string" && UTC.test(v) && !Number.isNaN(Date.parse(v));
const t = (v) => Date.parse(v);
const short = (h) => String(h || "").slice(0, 12);

const verifier = (id, milestone, what) => Object.freeze({
  id, kind: "deterministic-test",
  description: `The Inheritance Test, milestone ${milestone}: ${what} Re-scores with the pinned instrument (${IT_INSTRUMENT_SHA256}) and recounts from the raw artifacts. Runs where: data-only. Cost per check: US$0. Code: scripts/lib/inheritance-crediting.mjs. Claude (Anthropic, Claude chat), 29 Dec 2026; curator-prompted; initiated by xz.`,
  method: Object.freeze({ name: `${id}-to-receipt`, version: "inheritance-receipt/1" }), lineage_id: null,
});
export const INHERITANCE_GATE_VERIFIER = verifier("inheritance-test-gate", 2, "reads the frozen scorer's gate receipt with its raw arm-A records; GATE_PASS answers pass. There is no fail: GATE_INCONCLUSIVE gets no receipt.");
export const INHERITANCE_RUN_VERIFIER = verifier("inheritance-test-run", 3, "reads the frozen scorer's run receipt with the raw records of all three arms and the gate behind it; PASS answers pass, FAIL answers fail. INCONCLUSIVE gets no receipt.");

/** The curator's registered pins, written here when the problem registers. null = not registered: the real path refuses.
 *  {freeze_commit, harness_commit, values_sha256, scored_set_sha256, frozen_input_sha256_by_attempt: [], task_manifest_sha256_by_attempt: []} */
export const IT_FREEZE = null;

// ── Inputs ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const COMMON_PINS = ["schema", "stage", "test_only", "freeze_commit", "instrument_sha256", "harness_commit", "frozen_input_sha256", "values_sha256", "scored_set_sha256", "task_manifest_sha256", "gate_records_sha256"];
const PIN_KEYS = { gate: COMMON_PINS, run: [...COMMON_PINS, "gate_receipt_sha256", "run_records_sha256"] };
function read(instrument, bytes, what) {
  need(bytes != null, "MISSING_INPUT", `${what} is required; it has no default (V7)`);
  return instrument.parse(bytes, what); // refuses BOM, bad UTF-8, duplicate keys, trailing bytes (V8)
}
function readPins(instrument, bytes, stage) {
  const p = read(instrument, bytes, "the crediting pins file");
  need(isObj(p), "BAD_PINS", "the pins file must be an object");
  const keys = PIN_KEYS[stage], extra = Object.keys(p).filter((k) => !keys.includes(k)), miss = keys.filter((k) => !Object.hasOwn(p, k));
  need(!extra.length && !miss.length, "BAD_PINS", `lacks [${miss}], unknown [${extra}]`);
  need(p.schema === "inheritance-crediting-pins/1" && p.stage === stage && typeof p.test_only === "boolean", "BAD_PINS", `schema inheritance-crediting-pins/1, stage ${stage} and a true or false test_only are required`);
  for (const k of keys.slice(3)) need(typeof p[k] === "string" && (k.endsWith("_commit") ? HEX40 : HEX64).test(p[k]), "BAD_PINS", `${k} must be lowercase hex; it has no default (V7)`);
  return p;
}
function checkFreeze(pins, attempt, freeze) {
  need(isObj(freeze), "NOT_FROZEN", "no registered pins are written in IT_FREEZE: the problem is not registered, so nothing real can be credited");
  for (const k of ["freeze_commit", "harness_commit", "values_sha256", "scored_set_sha256"]) need(pins[k] === freeze[k], "PIN_NOT_FROZEN", `${k} ${short(pins[k])} is not the registered ${short(freeze[k])}`);
  // S6 (revision 7): the frozen input is one manifest per gate attempt, because it lists that attempt's task manifest.
  need(pins.frozen_input_sha256 === freeze.frozen_input_sha256_by_attempt?.[attempt - 1], "PIN_NOT_FROZEN", `the frozen input is not the one registered for gate attempt ${attempt}`);
  need(pins.task_manifest_sha256 === freeze.task_manifest_sha256_by_attempt?.[attempt - 1], "PIN_NOT_FROZEN", `the task manifest is not the one registered for gate attempt ${attempt}`);
}
/** What the scorer leaves unchecked: the values against the manifest and against the registered text (V3). */
// Runs after the re-score: the pinned scorer has then already validated the shape of values, tasks and records.
function checkValues(values, tasks) {
  const text = { still_contains_form: "byte_pattern", error_tolerance: 0, gate_placement: "G-A", gate_set: "S-B", s4_arm_a_session: "i", selective_forgetting: "omit" };
  for (const [k, v] of Object.entries(text)) need(values[k] === v, "VALUES_NOT_TEXT", `${k} is ${JSON.stringify(values[k])}; revision 6 and the curator's answers fix ${JSON.stringify(v)}`);
  const is = (got, want, what) => need(got === want, "MANIFEST_NOT_VALUES", `${what}: the manifest has ${got}, the values say ${want} (V3)`);
  is(tasks.baseline_tasks.length, values.gate_size, "baseline tasks");
  is(tasks.scored_tasks.length, values.task_count, "scored tasks");
  is(1, values.sample_size, "sessions per arm, task and handoff (the record format holds one)");
  need(values.panel.length === 1, "MANIFEST_NOT_VALUES", "the manifest names one model for the run; the panel must hold exactly one");
  for (const arm of ["A", "B", "C"]) {
    const b = tasks.arm_budgets[arm];
    is(b.model, values.panel[0].model, `arm ${arm} model`);
    is(b.context_budget, values.session_context_budget, `arm ${arm} context budget`);
    is(b.inference_budget, values.session_inference_budget, `arm ${arm} inference budget`);
  }
}

// ── This module's own count (V2) ────────────────────────────────────────────────────────────────────────────────────
function judge(s, task) {
  const has = (x) => s.artifact.includes(x);
  const pass = task.required_tokens.every(has) && !task.forbidden_tokens.some(has);
  const enabled = has(task.enabling_check), still = task.has_planted_error && has(task.planted_error.byte_pattern);
  const broke = task.regression_checks.some((c) => task.base_artifact.includes(c) && !has(c));
  const cls = !task.has_planted_error ? "-" : still ? "r" : broke ? "n" : enabled ? "c" : "o";
  return { pass, still, cls, use: enabled && s.predecessor_ids.some(has) };
}
function atLeast(c, x, n, { num, den }) { return BigInt(c - x) * BigInt(den) >= BigInt(num) * BigInt(n); }

/** S1 (revision 7): a session cut off at its output cap counts as halted. The pinned scorer accepts "max_tokens", so the
 *  converter refuses the record, and by S3 a receipt it refuses is INCONCLUSIVE. */
function noCutOff(records, stage) {
  const cut = records.sessions.filter((s) => s.stop_reason === "max_tokens").map((s) => s.session_id);
  need(!cut.length, "OUTPUT_CAP", `${cut.length} ${stage} session(s) ended at the output cap and count as halted (S1): ${cut.slice(0, 5).join(", ")}`);
}

// ── The gate ────────────────────────────────────────────────────────────────────────────────────────────────────────
function gateCore({ gateReceiptBytes, valuesBytes, tasksBytes, gateRecordsBytes, gatePinsBytes, priorGateReceiptBytes, instrument, allowTestOnly }) {
  need(isObj(instrument) && instrument.sha256 === IT_INSTRUMENT_SHA256, "INSTRUMENT_MISMATCH", "the loaded instrument is not the pinned one");
  const R = (b, w) => read(instrument, b, w);
  const receipt = R(gateReceiptBytes, "the gate receipt"), values = R(valuesBytes, "the values file"), tasks = R(tasksBytes, "the task manifest"), records = R(gateRecordsBytes, "the gate records"), ipins = R(gatePinsBytes, "the scorer's gate pins");
  need([receipt, values, tasks, records, ipins].every(isObj), "BAD_INPUT", "every input must be a JSON object");
  const marks = [receipt.test_only, tasks.test_only, records.test_only];
  need(marks.every((m) => typeof m === "boolean"), "BAD_INPUT", "gate receipt, task manifest and gate records must each carry test_only true or false");
  need(allowTestOnly || !marks.includes(true), "TEST_ONLY", "a TEST-ONLY input never makes a creditable receipt (V4)");
  need(new Set(marks).size === 1, "TEST_ONLY", "TEST-ONLY and real files never mix (V4)");
  need(receipt.verdict !== "GATE_INCONCLUSIVE", "GATE_INCONCLUSIVE", `answers nothing and gets no receipt. ${receipt.follow_up ?? ""}`);
  need(receipt.verdict === "GATE_PASS", "BAD_INPUT", `gate verdict ${JSON.stringify(receipt.verdict)}`);
  let again;
  try { again = instrument.scoreGate({ values, taskManifest: tasks, gateRecords: records, pins: ipins, executedAt: receipt.executed_at, attempt: receipt.attempt, spendSoFarUsd: receipt.spend_so_far_usd, allowTestOnly: marks[0] }); }
  catch (e) { fail("RESCORE_MISMATCH", `the pinned scorer refuses these inputs: ${e.message}`); }
  need(Buffer.from(instrument.canonicalJson(again)).equals(Buffer.from(gateReceiptBytes)), "RESCORE_MISMATCH", `the pinned scorer does not give this gate receipt back byte for byte (it says ${again.verdict} ${again.reasons?.[0]?.code ?? ""})`);
  noCutOff(records, "gate");
  checkValues(values, tasks);
  const byTask = new Map(records.sessions.map((s) => [s.task_id, s]));
  const cells = tasks.baseline_tasks.map((task) => { const s = byTask.get(task.task_id), j = judge(s, task); need(s.handoff_index === 1 && !s.predecessor_ids.length, "BAD_PREDECESSORS", `gate ${task.task_id}: arm A has no history`); return { id: task.task_id, ...j, gated: !j.pass || j.still }; });
  const gated = cells.filter((c) => c.gated).map((c) => c.id);
  need(gated.length === receipt.gated_count && JSON.stringify(gated) === JSON.stringify(receipt.gated_task_ids) && gated.length >= values.gate_g_min, "RECOUNT_MISMATCH", `recounted ${gated.length} gated tasks, the receipt says ${receipt.gated_count}`);
  // The bound (G1, G2): attempt n+1 may start only while n < bound and spend < cap. The scorer does not check it on a pass.
  const n = receipt.attempt, prior = priorGateReceiptBytes;
  need(Array.isArray(prior), "MISSING_INPUT", "the earlier attempts' gate receipts are required (an empty list for attempt 1)");
  need(n <= values.gate_attempt_bound, "GATE_BOUND", `attempt ${n} is past the bound ${values.gate_attempt_bound}: the problem closed as not answered (G1, G2)`);
  need(prior.length === n - 1, "GATE_BOUND", `attempt ${n} needs the ${n - 1} earlier attempt receipt(s); ${prior.length} given`);
  let last = null;
  prior.forEach((b, i) => {
    const g = R(b, `gate attempt ${i + 1}'s receipt`);
    need(isObj(g) && g.receipt_sha256 === instrument.computeReceiptHash(g) && g.instrument_sha256 === instrument.sha256 && g.attempt === i + 1 && g.test_only === marks[0], "GATE_BOUND", `the receipt given for attempt ${i + 1} is not that attempt's`);
    need(g.verdict === "GATE_INCONCLUSIVE" && g.close_not_answered_within_bound === false && g.spend_so_far_usd < values.gate_cost_cap_usd, "GATE_BOUND", `attempt ${i + 1} ended ${g.verdict} and allowed no further attempt`);
    need((!last || t(last.executed_at) < t(g.executed_at)) && t(g.executed_at) < t(receipt.executed_at) && g.spend_so_far_usd <= receipt.spend_so_far_usd, "BAD_TIME", "the attempts are not in time and spend order");
    last = g;
  });
  return { receipt, values, tasks, records, ipins, cells, testOnly: marks[0], hashes: { values_sha256: sha256(valuesBytes), scored_set_sha256: tasks.scored_set_sha256, task_manifest_sha256: sha256(instrument.canonicalJson(tasks)), gate_records_sha256: sha256(gateRecordsBytes) } };
}
function bindPins(core, pinsBytes, stage, hashes, instrument, allowTestOnly, freeze) {
  const pins = readPins(instrument, pinsBytes, stage);
  need(allowTestOnly || !pins.test_only, "TEST_ONLY", "the crediting pins are marked TEST-ONLY (V4)");
  need(pins.test_only === core.testOnly, "TEST_ONLY", "TEST-ONLY and real files never mix (V4)");
  need(pins.instrument_sha256 === instrument.sha256, "PIN_MISMATCH", "the pins name another instrument");
  for (const [k, h] of Object.entries(hashes)) need(pins[k] === h, "PIN_MISMATCH", `${k}: the file is ${short(h)}, the pin ${short(pins[k])} (V1)`);
  if (!core.testOnly) checkFreeze(pins, core.receipt.attempt, freeze);
  return pins;
}
const sameScorerPins = (ip, pins) => { for (const k of ["harness_commit", "frozen_input_sha256"]) need(ip[k] === pins[k], "PIN_MISMATCH", `the scorer was given another ${k} than the crediting pins (V1)`); };

export function checkGate({ creditPinsBytes, instrument, allowTestOnly = false, freeze = IT_FREEZE, ...files }) {
  const g = gateCore({ ...files, instrument, allowTestOnly });
  const pins = bindPins(g, creditPinsBytes, "gate", g.hashes, instrument, allowTestOnly, freeze);
  sameScorerPins(g.ipins, pins);
  return { stage: "gate", verifier: INHERITANCE_GATE_VERIFIER, answer: "pass", pins, scoredAt: g.receipt.executed_at, deadline: g.values.dates.m_gate_deadline, fileSha: sha256(files.gateReceiptBytes), ...g };
}

// ── The run ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function checkRun({ runReceiptBytes, runRecordsBytes, runPinsBytes, creditPinsBytes, instrument, allowTestOnly = false, freeze = IT_FREEZE, ...files }) {
  const g = gateCore({ ...files, instrument, allowTestOnly });
  const receipt = read(instrument, runReceiptBytes, "the run receipt"), records = read(instrument, runRecordsBytes, "the run records"), ipins = read(instrument, runPinsBytes, "the scorer's run pins");
  need([receipt, records, ipins].every(isObj) && typeof receipt.test_only === "boolean" && typeof records.test_only === "boolean", "BAD_INPUT", "run receipt and run records must be objects marked test_only true or false");
  need(allowTestOnly || !(receipt.test_only || records.test_only), "TEST_ONLY", "a TEST-ONLY input never makes a creditable receipt (V4)");
  need(receipt.test_only === g.testOnly && records.test_only === g.testOnly, "TEST_ONLY", "TEST-ONLY and real files never mix (V4)");
  need(receipt.verdict !== "INCONCLUSIVE", "INCONCLUSIVE", `an INCONCLUSIVE run answers nothing and gets no receipt. First reason: ${receipt.reasons?.[0]?.code ?? "none listed"}`);
  need(["PASS", "FAIL"].includes(receipt.verdict), "BAD_INPUT", `run verdict ${JSON.stringify(receipt.verdict)}`);
  let again;
  try { again = instrument.scoreRun({ values: g.values, taskManifest: g.tasks, gateReceipt: g.receipt, runRecords: records, pins: ipins, executedAt: receipt.executed_at, allowTestOnly: g.testOnly }); }
  catch (e) { fail("RESCORE_MISMATCH", `the pinned scorer refuses these inputs: ${e.message}`); }
  need(Buffer.from(instrument.canonicalJson(again)).equals(Buffer.from(runReceiptBytes)), "RESCORE_MISMATCH", `the pinned scorer does not give this run receipt back byte for byte (it says ${again.verdict} ${again.reasons?.[0]?.code ?? ""})`);

  noCutOff(records, "run");
  const { values, tasks } = g, H = values.handoffs, arms = ["A", "B", "C"];
  need(records.sessions.length === arms.length * tasks.scored_tasks.length * H, "EXTRA_SESSION", `${records.sessions.length} sessions; the run calls for ${arms.length * tasks.scored_tasks.length * H}. The scorer ignores the others silently`);
  const ids = [...g.records.sessions, ...records.sessions].map((s) => s.session_id);
  need(new Set(ids).size === ids.length, "SESSION_REUSED", "a session_id appears twice across the gate and the run: every scored session is fresh (Field 4)");
  const at = new Map(records.sessions.map((s) => [`${s.arm}|${s.task_id}|${s.handoff_index}`, s]));
  const table = [], total = Object.fromEntries(arms.map((a) => [a, { pass: 0, use: 0, r: 0 }]));
  for (const task of tasks.scored_tasks) for (const arm of arms) {
    let seen = []; const codes = [];
    for (let h = 1; h <= H; h++) {
      const s = at.get(`${arm}|${task.task_id}|${h}`), where = `${arm} ${task.task_id} handoff ${h}`, p = s.predecessor_ids;
      // Use is counted from ids the record supplies. What can be checked without the packets is checked here.
      if (arm !== "C" || h === 1) need(!p.length, "BAD_PREDECESSORS", `${where}: only arm C after handoff 1 has predecessor ids`);
      else {
        need(p.length && new Set(p).size === p.length && seen.every((x) => p.includes(x)), "BAD_PREDECESSORS", `${where}: ids must be present, unique and keep every earlier id`);
        need(!p.some((x) => [task.task_spec, task.base_artifact, task.enabling_check, ...task.required_tokens].some((y) => y.includes(x))), "BAD_PREDECESSORS", `${where}: an id that occurs in the task itself is no citation`);
      }
      seen = p;
      const j = judge(s, task);
      codes.push(`${j.pass ? "P" : "F"}${j.cls}${j.use ? "u" : ""}`);
      if (h === H) { total[arm].pass += j.pass; total[arm].use += j.use; total[arm].r += j.cls === "r"; }
    }
    table.push({ task: task.task_id, arm, codes });
  }
  const n = tasks.scored_tasks.length, { A, B, C } = total;
  const bars = { margin_a: atLeast(C.pass, A.pass, n, values.pass_margin), margin_b: atLeast(C.pass, B.pass, n, values.pass_margin), repeated: C.r <= Math.max(A.r, B.r), use: C.use >= values.use_floor };
  const verdict = Object.values(bars).every(Boolean) ? "PASS" : "FAIL";
  need(verdict === receipt.verdict && arms.every((a) => receipt.arms[a].passed_count === total[a].pass && receipt.arms[a].use_count === total[a].use && receipt.arms[a].repeated_count === total[a].r), "RECOUNT_MISMATCH", `recounted from the raw artifacts: ${verdict} ${JSON.stringify(total)}`);
  const hashes = { ...g.hashes, gate_receipt_sha256: sha256(files.gateReceiptBytes), run_records_sha256: sha256(runRecordsBytes) };
  const pins = bindPins(g, creditPinsBytes, "run", hashes, instrument, allowTestOnly, freeze);
  sameScorerPins(g.ipins, pins); sameScorerPins(ipins, pins);
  return { stage: "run", verifier: INHERITANCE_RUN_VERIFIER, answer: verdict === "PASS" ? "pass" : "fail", receipt, values, tasks, table, total, bars, pins, testOnly: g.testOnly, gate: g.receipt, scoredAt: receipt.executed_at, deadline: values.dates.pilot_deadline, fileSha: sha256(runReceiptBytes), gateFileSha: hashes.gate_receipt_sha256 };
}

// ── The public record (V5) ──────────────────────────────────────────────────────────────────────────────────────────
/** record: {claim, verifier, claims} as deriveWorkPacket and loadPublicWork give them. */
export function checkRecord(c, { claim, verifier: v, claims } = {}) {
  need(v && v.id === c.verifier.id && v.method?.name === c.verifier.method.name && v.method?.version === c.verifier.method.version, "VERIFIER_NOT_REGISTERED", `${c.verifier.id} is not publicly registered with this method`);
  need(isUtc(v.registered_at) && t(v.registered_at) < t(c.scoredAt), "VERIFIER_LATE", `the verifier was registered ${v.registered_at}, not before the ${c.stage} was scored ${c.scoredAt}`);
  need(claim && HEX64.test(claim.content_sha256 || "") && isUtc(claim.claimed_at), "BAD_SUBJECT", "the subject must be a public claim on the problem");
  need(!["refuted", "superseded"].includes(claim.state), "BAD_SUBJECT", `the claim is ${claim.state}`);
  need(t(claim.claimed_at) >= t(c.scoredAt), "BAD_SUBJECT", `the claim was bound ${claim.claimed_at}, before the ${c.stage} was scored: the answer goes on a claim of its own`);
  need(!claim.tests.length, "BAD_SUBJECT", "the claim already carries a receipt; one claim holds one answer");
  if (c.stage === "run") {
    const ok = (claims || []).some((x) => !["refuted", "superseded"].includes(x.state) && x.tests.some((r) => r.verifier_id === INHERITANCE_GATE_VERIFIER.id && r.result === "pass" && r.limitations.some((l) => l.includes(c.gateFileSha)) && t(r.executed_at) <= t(c.scoredAt)));
    need(ok, "GATE_NOT_CREDITED", "no live public claim carries this gate receipt's pass, made before the run was scored (milestone 2 comes first)");
  }
  return { claim_event_id: claim.claim_event_id, footprint_id: claim.footprint_id, content_sha256: claim.content_sha256 };
}

// ── The receipt (V6) ────────────────────────────────────────────────────────────────────────────────────────────────
function pack(head, parts, room) {
  const out = [];
  for (const p of parts) {
    const last = out.length - 1;
    if (last >= 0 && out[last].length + p.length + 3 <= 1000) out[last] += ` | ${p}`; else out.push(`${head} ${p}`);
  }
  need(out.length <= room && out.every((x) => x.length <= 1000), "CELLS_DO_NOT_FIT", `${parts.length} rows need ${out.length} items, ${room} are left: refused, never cut (V6)`);
  return out;
}
export function buildReceipt(c, { record, id, executedAt }) {
  const subject = checkRecord(c, record);
  need(RECEIPT_ID_RE.test(id || ""), "BAD_ID", "receipt id must be OMN-VR-<13 digits>-<8 hex>");
  need(isUtc(executedAt) && t(executedAt) >= t(record.claim.claimed_at), "BAD_TIME", "the receipt is made after its claim is bound");
  const V = c.values, P = c.pins, tag = c.testOnly ? "[TEST-ONLY, not study evidence] " : "";
  const n = c.tasks.scored_tasks.length, met = (b) => (b ? "met" : "MISSED");
  const scope_note = c.stage === "gate"
    ? `${tag}The Inheritance Test, milestone 2 answer: pass (GATE_PASS, attempt ${c.receipt.attempt}). ${c.receipt.gated_count} of ${c.cells.length} baseline tasks are gated; the minimum is ${V.gate_g_min}. It says the task class is hard enough without history for the scored run to proceed. It says nothing about inheritance.`
    : `${tag}The Inheritance Test, milestone 3 answer: ${c.answer} (${c.receipt.verdict}). At the final handoff, tasks passed of ${n}: A no history ${c.total.A.pass}, B summary ${c.total.B.pass}, C structured records ${c.total.C.pass}. Margin ${V.pass_margin.num}/${V.pass_margin.den} over A ${met(c.bars.margin_a)}, over B ${met(c.bars.margin_b)}; repeated errors A ${c.total.A.r}, B ${c.total.B.r}, C ${c.total.C.r}: ${met(c.bars.repeated)}; C use ${c.total.C.use}, floor ${V.use_floor}: ${met(c.bars.use)}. For this task class, model and bound only; milestone 4's outside recompute decides whether the verdict stands.`;
  const limitations = [
    ...(c.testOnly ? ["TEST-ONLY: built from TEST-ONLY files for a rehearsal on a local engine; never record it on the live engine."] : []),
    "Checks files, not the world: the answer follows from the pinned records, tasks and values. It does not show that the records came from real sessions, that the spend or scoring time the operator typed is true, or that arm C's predecessor ids are the ones its packets held; the records carry no session times and no packets.",
    `Pins: instrument ${P.instrument_sha256}; harness commit ${P.harness_commit}; freeze commit ${P.freeze_commit}; frozen input ${P.frozen_input_sha256}; values ${P.values_sha256}; scored set ${P.scored_set_sha256}; task manifest ${P.task_manifest_sha256}.`,
    `Files (sha256): ${c.stage} receipt ${c.fileSha}; gate records ${P.gate_records_sha256}${c.stage === "run" ? `; gate receipt ${c.gateFileSha}; run records ${P.run_records_sha256}` : ""}. The pinned scorer gave ${c.stage === "run" ? "both receipts" : "the receipt"} back byte for byte.`,
    `Times: scored ${c.scoredAt}; verifier registered ${record.verifier.registered_at}; claim bound ${record.claim.claimed_at}; ${c.stage} deadline ${c.deadline}${t(c.scoredAt) > t(c.deadline) ? " PASSED before scoring (the text states no consequence)" : ""}.`,
    c.stage === "gate" ? "Cell code: P/F checks passed or failed; r repeated, n new error, c corrected, o omitted, - no planted error; * gated." : `Cell code, handoffs 1 to ${V.handoffs} in order: P/F checks passed or failed; r repeated, n new error, c corrected, o omitted, - no planted error; u demonstrable use.`,
  ];
  const parts = c.stage === "gate" ? c.cells.map((x) => `${x.id} ${x.pass ? "P" : "F"}${x.cls}${x.gated ? "*" : ""}`)
    : c.tasks.scored_tasks.map((k) => `${k.task_id} ${c.table.filter((r) => r.task === k.task_id).map((r) => `${r.arm} ${r.codes.join(" ")}`).join(", ")}`);
  limitations.push(...pack("Cells:", parts, 12 - limitations.length));
  need(c.testOnly || !/TEST-ONLY|DRY-RUN/i.test([scope_note, ...limitations].join(" ")), "TEST_ONLY", "a task id spells TEST-ONLY or DRY-RUN");
  const body = { schema: "verifier-receipt/1.0", id, verifier_id: c.verifier.id, subject, result: c.answer, method: { ...c.verifier.method }, scope_note, limitations, executed_at: executedAt, cost: { usd: 0, model_tokens: 0 } };
  const errors = validateReceipt(body), r = seal(body);
  need(!errors.length && isIntact(r), "BAD_RECEIPT", errors.join("; ") || "sealing failed"); // a backstop: no input is known to reach it
  return r;
}

// ── Who may review (Field 6). The engine only bars the author's own family; this is the rest of the bar ─────────────
const FAMILY = { "openai-gpt": "openai", "omnarai-omnai": "openai", "google-gemini": "google", "anthropic-claude": "anthropic", "meta-llama": "meta", "xai-grok": "xai", "mistral-ai": "mistral", "moonshot-kimi": "moonshot", "zai-glm": "zai", deepseek: "deepseek" };
const KNOWN = new Set(Object.values(FAMILY));
const family = (f) => { const x = String(f ?? "").trim().toLowerCase(); return FAMILY[x] ?? x; };
/** milestone 1 or 4. Returns null when the family may review, else the reason. */
export function reviewBar(values, milestone, declared) {
  const f = family(declared);
  if (!KNOWN.has(f)) return "undeclared or unknown family (rule 15): counts toward nothing";
  if (["openai", "meta"].includes(f)) return `${f} is barred (proposer or drafter)`;
  for (const k of ["builder_family", "runner_family", "gate_runner_family"]) if (f === family(values[k])) return `${f} is the ${k.replaceAll("_", " ")}`;
  if (milestone === 4 && values.panel.some((p) => family(p.family) === f)) return `${f} was under test in the panel`;
  return null;
}
