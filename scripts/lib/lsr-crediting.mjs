// Crediting path for the live-state rebuild's milestone 2 (OMN-WORK-1797365009042-d42872fd, registered 15 Dec 2026):
// the registered run "live-state-rebuild-001: pass or fail". Claude Duet (Anthropic, Claude), 16 Dec 2026, Round 42
// item 8A; curator-prompted; initiated by xz. $0: data only, no network, no clock, no key, no model call. The caller
// reads the files; this module never re-runs the instrument and never fetches anything.
//
// What it does: turns the instrument's result file (scripts/lsr-001.mjs, schema lsr-result/4, draft PR #323 at
// 47591e79ef02c58f715e9be3af8e6690d01b9f93; round 43 aligned it from 3bd0e8b), with its sealed derived file
// (lsr-derived/3), the values file it ran on (lsr-values/4) and the run ledger it wrote (lsr-ledger/1, B1), into a
// sealed verifier receipt the engine can credit:
//   PASS → "pass", FAIL → "fail". INCONCLUSIVE never makes a receipt (CL1: it meets nothing; CL12 governs the one
//   re-run). A TEST-ONLY result is refused on the real path (V4). A result whose pins differ from the frozen
//   milestone-1 values given by the caller (instrument_sha256, values_sha256, rule_engine_commit) is refused (V1).
//   Round 43: a result with a run_id is bound to its run ledger (research/open-work/live-state-rebuild/runs/ on the
//   real path): the attempt's reservation and the recorded result sha256 must match the result file, else refused. A
//   demo result (run_id null, no ledger) is never credited on the real path.
//   Round 43 (Dot's B1-B3, Claude chat's NOTE 2): an attempt-2 result is bound to its authoritative predecessor, the
//   first run's own result and values files, through the run ledger (B1), and its values may differ from the first
//   run's only in snapshot_minute_utc and decided_at (NOTE 2); the values' decided_at and the curator's freeze
//   (pin frozen_at) must both be strictly before the run's started_at (B2); CL9, CL10 and every live value are
//   checked (B3). Default, the curator's option (a): only what the frozen instrument writes. Every CL10 row carries a
//   64-hex view_sha256, and its same_events is exactly whether that hash equals the sealed derived file's first-read
//   view_sha256 for the problem (else CL10_UNBOUND); live values stay as the result states them. Optional, stronger:
//   with capture evidence (lsr-capture/1: each sampled problem's snapshot packet and CL10 second events read, which the
//   instrument at 47591e7 does not save), CL9, CL10 and every live value are recomputed from it.
// Every field the receipt states is listed with its source in research/open-work/live-state-rebuild/CREDITING.md.
//
// Two traps it guards against, the same as scripts/lib/run-crediting.mjs:
//   1. The receipt's subject must be the bound milestone-2 claim's {claim_event_id, footprint_id, content_sha256}
//      (open-work-curator.mjs claim-subject); a hash of the result, derived or values file is refused.
//   2. A "fail" receipt refutes the claim it sits on, and a refuted claim takes no review: milestone 2's accepting
//      review must be recorded BEFORE a fail receipt.
//
// Kept apart from run-crediting.mjs so this file's own sha256 is the converter's code hash
// (LSR_CREDITING_CODE.sha256 is read by the tests and the curator tool, never written into this file).
import { createHash } from "node:crypto";
import { seal, isIntact, validateReceipt, RECEIPT_ID_RE } from "../../api/_work.js";
// Duplicate keys refused at every depth (KB-2): the registered Freshness supplement's parser, as run-crediting.mjs uses.
import { strictJSON } from "./freshness-001-sensitivity.mjs";

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const HEX64 = /^[0-9a-f]{64}$/;
const HEX40 = /^[0-9a-f]{40}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;
const WORK_ID = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/;
const fail = (code, msg) => { const e = new Error(`${code}: ${msg}`); e.code = code; throw e; };
const need = (ok, code, msg) => { if (!ok) fail(code, msg); };
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const short = (h) => String(h || "").slice(0, 12);
const minuteMs = (m) => Date.parse(m.replace("Z", ":00Z"));
// The instrument's canonical JSON (sorted-keys-json/1), used for values_sha256 and for comparing values.
export const canonicalJSON = (v) => Array.isArray(v) ? `[${v.map(canonicalJSON).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJSON(v[k])}`).join(",")}}` : JSON.stringify(v);
const same = (a, b) => canonicalJSON(a) === canonicalJSON(b);

function parse(bytes, what) {
  need(bytes != null, "BAD_JSON", `${what} is missing`);
  try { return strictJSON(bytes, what); }
  catch (e) { return fail(/duplicate key/.test(e.message) ? "DUPLICATE_KEY" : "BAD_JSON", /duplicate key/.test(e.message) ? `${what} has a duplicate key (refused, never last-wins): ${e.message.replace(/^.*duplicate key /, "")}` : `${what} is not one JSON value`); }
}
const onlyKeys = (o, keys, code, what) => { const extra = Object.keys(o).filter((k) => !keys.includes(k)); need(!extra.length, code, `${what} carries unknown key(s) ${extra.join(", ")}`); };
const requireKeys = (o, keys, code, what) => { const miss = keys.filter((k) => !Object.hasOwn(o, k)); need(!miss.length, code, `${what} lacks ${miss.join(", ")}`); };

export const LSR_PROBLEM_ID = "OMN-WORK-1797365009042-d42872fd";
export const LSR_SCHEMAS = Object.freeze({ result: "lsr-result/4", derived: "lsr-derived/3", values: "lsr-values/4", rule: "instrument-rule/3", ledger: "lsr-ledger/1", capture: "lsr-capture/1" });
// The instrument's run ledger on the real path (B1 at 47591e7: scripts/lsr-001.mjs RUN_LEDGER_DIR), from the repo root.
export const LSR_RUN_LEDGER_DIR = "research/open-work/live-state-rebuild/runs";
const RUN_ID = /^lsr-run-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const LIVE_STATE_REBUILD_VERIFIER = Object.freeze({
  id: "live-state-rebuild-001",
  kind: "deterministic-test",
  description: `Live-state rebuild (${LSR_PROBLEM_ID}) milestone 2: reads the frozen instrument's result file (lsr-result/4) with its sealed derived file and the values it ran on, checks every pin against the curator's milestone-1 act (instrument sha256, values sha256, rule engine commit), recomputes the outcome from the rows and failures (each verdict from its two values, each derived value from the sealed file, CL9 and CL10 checks), and answers pass (PASS) or fail (FAIL). INCONCLUSIVE gets no receipt (CL1, CL12). Runs where: data-only. Cost per check: US$0. Code: scripts/lib/lsr-crediting.mjs, its sha256 recorded with the registration. Claude Duet (Anthropic), 16 Dec 2026; curator-prompted; initiated by xz.`,
  method: Object.freeze({ name: "live-state-rebuild-result-to-receipt", version: "lsr-receipt/1" }),
  lineage_id: null,
  // Not stored by the engine's registry (api/_work.js VERIFIER_KEYS); kept on the constant so the dry run of
  // register-verifier shows them, as receipt-replay-001 does.
  runs_where: "data-only",
  cost_per_check_usd: 0,
  code: Object.freeze({ path: "scripts/lib/lsr-crediting.mjs" }),
});

// The result file's keys (lsr-result/4 at 47591e7, scripts/lsr-001.mjs runOnce; run_id and rerun_of_result_sha256 are B1's). Optional ones appear only as runOnce
// writes them; the TEST-ONLY keys only on a TEST-ONLY path's result (`demo`: case, expected, as_expected; `live-test`:
// engine_base, note).
const RESULT_REQUIRED = ["schema", "instrument", "rule", "rule_engine_commit", "instrument_sha256", "values_sha256", "test_only", "run_id", "snapshot_minute_utc", "minute_mode", "started_at", "attempt", "rerun_bound", "rerun_deadline_utc", "engine_version", "frozen_engine_version", "engine_changed", "sealed_at", "snapshot_read_at", "snapshot_done_at", "sample", "derived_sha256", "problems", "snapshot_check", "events_reread_check", "rows", "failures", "outcome"];
const RESULT_OPTIONAL = ["rerun_of_values_sha256", "rerun_of_result_sha256", "first_snapshot_minute_utc", "engine_change_disposition", "open_set_changed", "rerun"];
const RESULT_TEST_ONLY = ["case", "expected", "as_expected", "engine_base", "note"];
const DERIVED_REQUIRED = ["schema", "rule", "rule_engine_commit", "instrument_sha256", "values_sha256", "test_only", "sample", "problems", "failures_before_seal"];
const DERIVED_OPTIONAL = ["sample_read"];
const VALUES_REQUIRED = ["sample", "fields", "snapshot_minute_utc", "decided_at", "engine_change_rule", "frozen_engine_version", "rerun_bound", "fetch_event_commits", "open_set_source", "open_set_change", "minute_mode", "schema_validation", "next_action_from_outside", "instrument_sha256"];
const FIELDS = ["milestones", "next_action", "live_claims"];
const OUTCOMES = ["PASS", "FAIL", "INCONCLUSIVE"];

/** Checks the frozen pins the caller gives (V7: each required, none defaulted). frozen_at (round 43, B2): the time of
 *  the curator's act that froze these values (milestone 1's act, or the re-freeze before a re-run). */
export function checkPins(pins) {
  need(isObj(pins), "BAD_PINS", "pins {instrument_sha256, values_sha256, rule_engine_commit, frozen_at} are required; none has a default (V7)");
  for (const k of ["instrument_sha256", "values_sha256", "rule_engine_commit", "frozen_at"]) need(pins[k] != null, "BAD_PINS", `pin ${k} is required; it has no default (V7)`);
  need(HEX64.test(pins.instrument_sha256), "BAD_PINS", "pin instrument_sha256 must be 64 lowercase hex");
  need(HEX64.test(pins.values_sha256), "BAD_PINS", "pin values_sha256 must be 64 lowercase hex");
  need(HEX40.test(pins.rule_engine_commit), "BAD_PINS", "pin rule_engine_commit must be 40 lowercase hex");
  need(typeof pins.frozen_at === "string" && UTC.test(pins.frozen_at), "BAD_PINS", "pin frozen_at must be ISO-8601 UTC (the curator's freeze of these values)");
  return { instrument_sha256: pins.instrument_sha256, values_sha256: pins.values_sha256, rule_engine_commit: pins.rule_engine_commit, frozen_at: pins.frozen_at };
}

// ── The authoritative predecessor of a re-run (B1, NOTE 2) ──────────────────────────────────────────────────────────
// `predecessor`: {resultBytes, valuesBytes}, the first run's own result file and the values file it ran on. Bound
// through the run ledger: its sorted-keys sha256 is the ledger's attempt-1 result_sha256 (the one the re-run names),
// its values' sha256 is the attempt-1 reservation's and result record's values_sha256 (the one the re-run names), its
// outcome is the recorded INCONCLUSIVE, and its minute, start and deadline are the ones the ledger reserved.
const RERUN_MAY_DIFFER = ["snapshot_minute_utc", "decided_at"];
function checkPredecessor(predecessor, { result, values, a1, r1, testOnly }) {
  need(isObj(predecessor), "PREDECESSOR", `attempt 2 of ${result.run_id}: its predecessor (the first run's own result and values files) is required; a re-run is credited only against the first run the ledger recorded (B1)`);
  const p = parse(predecessor.resultBytes, "the predecessor's result file");
  const pv = parse(predecessor.valuesBytes, "the predecessor's values file");
  need(isObj(p) && isObj(pv), "PREDECESSOR", "the predecessor's result and values files must be objects");
  const pSha = lsrResultSha256(p), pvSha = sha256(canonicalJSON(pv));
  const deadlineOf = (m) => new Date(minuteMs(m) + pv.rerun_bound?.days * 86400000).toISOString();
  for (const [what, ok] of [
    [`its schema ${JSON.stringify(p.schema)} is ${LSR_SCHEMAS.result}`, p.schema === LSR_SCHEMAS.result],
    [`it is attempt 1 of ${result.run_id} (it is attempt ${p.attempt} of ${p.run_id})`, p.run_id === result.run_id && p.attempt === 1],
    [`its test_only is the re-run's (${testOnly})`, p.test_only === testOnly && (pv.test_only === true) === testOnly],
    [`its sha256 ${short(pSha)} is the ledger's recorded first result ${short(r1.result_sha256)} and the one the re-run names ${short(result.rerun_of_result_sha256)}`, pSha === r1.result_sha256 && pSha === result.rerun_of_result_sha256],
    [`its outcome ${p.outcome} is the ledger's recorded INCONCLUSIVE`, p.outcome === "INCONCLUSIVE" && r1.outcome === "INCONCLUSIVE"],
    [`its values file hashes to ${short(pvSha)}: the ledger's attempt-1 values_sha256 ${short(a1.values_sha256)} (result record ${short(r1.values_sha256)}), the first result's ${short(p.values_sha256)} and the one the re-run names ${short(result.rerun_of_values_sha256)}`, [a1.values_sha256, r1.values_sha256, p.values_sha256, result.rerun_of_values_sha256].every((h) => h === pvSha)],
    [`its derived_sha256 ${short(p.derived_sha256)} is the ledger's ${short(r1.derived_sha256)}`, p.derived_sha256 === r1.derived_sha256],
    [`its instrument ${short(p.instrument_sha256)} is the re-run's`, p.instrument_sha256 === result.instrument_sha256 && pv.instrument_sha256 === values.instrument_sha256],
    [`its minute ${p.snapshot_minute_utc} is the ledger's ${a1.snapshot_minute_utc}, its values' ${pv.snapshot_minute_utc} and the re-run's first_snapshot_minute_utc ${result.first_snapshot_minute_utc}`, [a1.snapshot_minute_utc, pv.snapshot_minute_utc, result.first_snapshot_minute_utc].every((m) => m === p.snapshot_minute_utc)],
    [`its start ${p.started_at} is the ledger's reservation ${a1.reserved_at}`, p.started_at === a1.reserved_at],
    [`its deadline ${p.rerun_deadline_utc} is the ledger's ${a1.rerun_deadline_utc}, its minute + ${pv.rerun_bound?.days} day(s), its own rerun line's and the re-run's inherited ${result.rerun_deadline_utc}`, MINUTE.test(pv.snapshot_minute_utc || "") && [a1.rerun_deadline_utc, deadlineOf(pv.snapshot_minute_utc), p.rerun?.deadline_utc, result.rerun_deadline_utc].every((d) => d === p.rerun_deadline_utc) && p.rerun?.remaining === 1],
  ]) need(ok, "PREDECESSOR", `attempt 2's predecessor is not the first run the ledger recorded (B1); the check that failed: ${what}`);
  // NOTE 2 (Claude chat, round 43): a re-run answers the same question as the first run. Its values differ only in the
  // new minute and the time that minute was decided.
  const keys = [...new Set([...Object.keys(pv), ...Object.keys(values)])].sort();
  const differ = keys.filter((k) => !RERUN_MAY_DIFFER.includes(k) && !same(pv[k], values[k]));
  need(!differ.length, "RERUN_VALUES", `the re-run's values differ from the first run's in ${differ.join(", ")}; a re-run may change only ${RERUN_MAY_DIFFER.join(" and ")} (NOTE 2)`);
  return { result_sha256: pSha, values_sha256: pvSha, result_file_sha256: sha256(predecessor.resultBytes), values_file_sha256: sha256(predecessor.valuesBytes) };
}

// ── Capture evidence (B3) ───────────────────────────────────────────────────────────────────────────────────────────
// The instrument's result names its snapshot packets and its CL10 second events reads only by hash. lsr-capture/1
// holds them: {schema, test_only, run_id, attempt, snapshot_minute_utc, problems: [{id, packet, events_view}]}, one entry
// per sampled problem in the derived file's order (scripts/fixtures/lsr-crediting/build-captures.mjs makes the TEST-ONLY
// ones). Bound to the result: each events_view's sorted-keys sha256 is the result's view_sha256 (the instrument's own
// hash of that read); each packet carries the result's snapshot_sha256 and re-hashes to it over the engine's projection
// (api/_work.js deriveWorkPacket at the rule engine commit d23d6ef: the keys below; next_action and next_action_from are
// served beside it, outside the hash).
const PACKET_PROJECTION_KEYS = Object.freeze(["schema", "projection_version", "problem", "progress_rung", "open", "status", "closed_at", "solved_at", "retired", "curator_acts", "meets_all_criteria_by_review", "milestones", "candidates", "claims", "attempts", "tried", "history", "next_actions", "sources", "reproduce", "epistemic_labels", "as_of", "checklist", "closing_record", "closings"]);
const CAPTURE_KEYS = ["schema", "test_only", "run_id", "attempt", "snapshot_minute_utc", "problems"];
const CANON = "sorted-keys-json/1";
const sealedHash = (rec) => { const { integrity, ...rest } = rec; return sha256(canonicalJSON(rest)); };
const intactRecord = (rec) => isObj(rec) && rec.integrity?.canonicalization === CANON && HEX64.test(rec.integrity.content_sha256 || "") && sealedHash(rec) === rec.integrity.content_sha256;
// api/_work.js firstNextAction at d23d6ef: the packet's own next action.
function firstNextAction(packet) {
  if (packet.next_actions.length) return packet.next_actions[0];
  if (packet.open) return { action: "attempt", detail: "No live claim remains: each was refuted or superseded. A new attempt or claim is the next step." };
  if (packet.status === "retired") return { action: "read-closing-record", detail: "Retired without being solved; the reason is in the record." };
  return { action: "try-to-refute", detail: "Closed: a reviewed claim meets every acceptance criterion. Reviewed is not proven; a failing registered test or an independent refuting review would reopen it." };
}
// The instrument's packetTriple (scripts/lsr-001.mjs at 47591e7, CL13): the compared live values, from the packet only.
const CLAIM_STATES = ["claimed", "tested", "reviewed", "refuted", "superseded"];
const NEXT_ACTION_FROM_KINDS = ["packet", "comparison", "registered-update"];
function packetTriple(pk) {
  const missing = [];
  const bad = (field) => { if (!missing.includes(field)) missing.push(field); };
  const ms = pk?.milestones;
  if (!Array.isArray(ms)) bad("milestones");
  else ms.forEach((m, k) => { if (!isObj(m) || !Number.isInteger(m.index) || m.index !== k || typeof m.met !== "boolean") bad("milestones"); });
  const cs = pk?.claims;
  if (!Array.isArray(cs)) bad("claims");
  else cs.forEach((c) => { if (!isObj(c) || !CLAIM_STATES.includes(c.state)) bad("claims"); });
  const na = pk?.next_action;
  if (!isObj(na)) bad("next_action");
  else {
    if (typeof na.action !== "string" || !na.action.trim()) bad("next_action");
    const total = Array.isArray(ms) ? ms.length : null;
    if ("milestone" in na && !(Number.isInteger(na.milestone) && na.milestone >= 1 && (total === null || na.milestone <= total))) bad("next_action");
  }
  const from = pk?.next_action_from;
  if (!isObj(from) || !NEXT_ACTION_FROM_KINDS.includes(from.kind)) bad("next_action_from");
  if (missing.length) return { missing };
  return { milestones: `${ms.filter((m) => m.met).length}/${ms.length}`, next_action: "milestone" in na ? `${na.action} ${na.milestone}` : na.action, live_claims: cs.filter((c) => c.state !== "refuted" && c.state !== "superseded").length, from };
}
// R44-M: the frozen field formats packetTriple writes (milestones "met/total", live_claims a count, next_action
// "<action>" or "<action> <milestone>"). The engine's actions are single words; a value outside these is refused.
function parseMilestones(v) {
  if (typeof v !== "string") return null;
  const m = /^(0|[1-9][0-9]*)\/(0|[1-9][0-9]*)$/.exec(v);
  if (!m) return null;
  const met = Number(m[1]), total = Number(m[2]);
  return Number.isSafeInteger(met) && Number.isSafeInteger(total) && met <= total ? { met, total } : null;
}
function rowValueOk(field, v, total) {
  if (field === "milestones") return parseMilestones(v) !== null;
  if (field === "live_claims") return Number.isSafeInteger(v) && v >= 0;
  if (field === "next_action") {
    if (typeof v !== "string") return false;
    const m = /^(\S+)(?: ([1-9][0-9]*))?$/.exec(v);
    if (!m) return false;
    if (m[2] === undefined) return true;
    const n = Number(m[2]);
    return Number.isSafeInteger(n) && (total === null || n <= total);
  }
  return false;
}
// B3, the default (curator's option (a)): what the frozen instrument writes, checked against the sealed derived file.
// No capture is needed; the live values stay as the result states them (the receipt says so).
function checkSealedHashes({ result, derived }) {
  derived.problems.forEach((p, i) => {
    const c10 = result.events_reread_check[i], c9 = result.snapshot_check[i];
    need(c10.problem === p.id && result.sample[i] === p.id && result.problems[i]?.id === p.id, "CL10_UNBOUND", `CL10: row ${i + 1} is ${c10.problem}; the sealed derived file and the sample have ${p.id} there`);
    need(HEX64.test(c10.view_sha256 || ""), "CL10_UNBOUND", `CL10: ${p.id}: the result records no 64-hex view_sha256 for its second events read, so its same_events is not bound to anything the run sealed (B3)`);
    need(HEX64.test(p.view_sha256 || ""), "CL10_UNBOUND", `CL10: ${p.id}: the sealed derived file records no 64-hex view_sha256 for its first events read (B3)`);
    const equal = c10.view_sha256 === p.view_sha256;
    need(c10.same_events === equal, "CL10_UNBOUND", `CL10: ${p.id}: same_events is ${c10.same_events}, but the second read's view_sha256 ${short(c10.view_sha256)} ${equal ? "equals" : "is not"} the sealed first read's ${short(p.view_sha256)} (B3)`);
    need(p.events === p.event_list.length && c10.events === p.events && c9.snapshot_events === p.events, "RESULT_MISMATCH", `${p.id}: event counts disagree (derived ${p.events}, its event list ${p.event_list.length}, CL10 ${c10.events}, CL9 ${c9.snapshot_events})`);
    need(c9.snapshot_sha256 === undefined || c9.snapshot_sha256 === null || HEX64.test(c9.snapshot_sha256), "RESULT_MISMATCH", `CL9: ${p.id}: snapshot_sha256 is not 64 hex`);
  });
  return null;
}
function checkCapture(captureBytes, { result, derived, values, rows, testOnly }) {
  const cap = parse(captureBytes, "the capture file");
  need(isObj(cap) && cap.schema === LSR_SCHEMAS.capture, "CAPTURE", `the capture file's schema is ${JSON.stringify(cap?.schema)}, not ${LSR_SCHEMAS.capture}`);
  requireKeys(cap, CAPTURE_KEYS, "CAPTURE", "the capture file");
  onlyKeys(cap, [...CAPTURE_KEYS, ...(testOnly ? ["note"] : [])], "CAPTURE", "the capture file");
  need(cap.test_only === testOnly, "TEST_ONLY", `the capture file has test_only ${cap.test_only}; the result has ${testOnly} (V4)`);
  need(cap.run_id === result.run_id && cap.attempt === result.attempt && cap.snapshot_minute_utc === result.snapshot_minute_utc, "CAPTURE_MISMATCH", `the capture is of run ${cap.run_id} attempt ${cap.attempt} at ${cap.snapshot_minute_utc}; the result is run ${result.run_id} attempt ${result.attempt} at ${result.snapshot_minute_utc}`);
  need(Array.isArray(cap.problems) && cap.problems.length === derived.problems.length, "CAPTURE", `the capture holds ${cap.problems?.length} problem(s); the sealed derived file samples ${derived.problems.length}`);
  derived.problems.forEach((p, i) => {
    const e = cap.problems[i], at = `capture ${p.id}`;
    need(isObj(e) && e.id === p.id, "CAPTURE_MISMATCH", `capture entry ${i + 1} is ${e?.id}, not the derived file's ${p.id}`);
    requireKeys(e, ["id", "packet", "events_view"], "CAPTURE", at);
    onlyKeys(e, ["id", "packet", "events_view"], "CAPTURE", at);
    // CL10: the second events read, bound by the instrument's own hash of it.
    const c10 = result.events_reread_check[i], view = e.events_view;
    need(HEX64.test(c10.view_sha256 || ""), "CAPTURE", `CL10: ${p.id}: the result records no view_sha256 for its second events read, so no captured read can be bound to the run (B3)`);
    need(isObj(view) && sha256(canonicalJSON(view)) === c10.view_sha256, "CAPTURE_MISMATCH", `CL10: ${p.id}: the captured second events read hashes to ${short(isObj(view) ? sha256(canonicalJSON(view)) : "")}, not the result's view_sha256 ${short(c10.view_sha256)}`);
    need(view.schema === "open-work-events/1.0" && isObj(view.problem) && view.problem.id === p.id && intactRecord(view.problem) && Array.isArray(view.events), "CAPTURE_MISMATCH", `CL10: ${p.id}: the captured second read is not an open-work-events/1.0 view of that problem whose record re-hashes to its seal`);
    const second = new Map();
    for (const ev of view.events) {
      need(intactRecord(ev) && ev.problem_id === p.id && !second.has(ev.id), "CAPTURE_MISMATCH", `CL10: ${p.id}: the captured second read serves event ${ev?.id} that does not re-hash to its seal, names another problem or is served twice`);
      second.set(ev.id, ev.integrity.content_sha256);
    }
    const first = new Map(p.event_list.map((x) => [x.id, x.sha256]));
    const d10 = [...[...first.keys()].filter((k) => !second.has(k)).map((k) => `${k} not in the second read`), ...[...second.keys()].filter((k) => !first.has(k)).map((k) => `${k} only in the second read`), ...[...first].filter(([k, s]) => second.has(k) && second.get(k) !== s).map(([k]) => `${k} seal changed`)];
    need(!d10.length, "RESULT_MISMATCH", `CL10 recomputed from the captured second read: ${p.id} is not the same events (${d10.join("; ")}), yet the result says same_events`);
    need(c10.events === view.events.length, "RESULT_MISMATCH", `CL10: ${p.id}: the result counts ${c10.events} events; the captured second read serves ${view.events.length}`);
    // CL9: the snapshot packet, bound by the engine's hash of its projection, which the run recorded.
    const c9 = result.snapshot_check[i], pk = e.packet;
    need(HEX64.test(c9.snapshot_sha256 || ""), "CAPTURE", `CL9: ${p.id}: the result records no snapshot_sha256 for its snapshot packet, so no captured packet can be bound to the run (B3)`);
    need(isObj(pk) && pk.snapshot_sha256 === c9.snapshot_sha256, "CAPTURE_MISMATCH", `CL9: ${p.id}: the captured packet's snapshot_sha256 ${short(pk?.snapshot_sha256)} is not the result's ${short(c9.snapshot_sha256)}`);
    const projection = Object.fromEntries(PACKET_PROJECTION_KEYS.filter((k) => Object.hasOwn(pk, k)).map((k) => [k, pk[k]]));
    need(sha256(canonicalJSON(projection)) === pk.snapshot_sha256, "CAPTURE_MISMATCH", `CL9: ${p.id}: the captured packet does not re-hash to its snapshot_sha256 (the engine's sha256 of its projection), so it is not the packet the engine sealed (B3)`);
    need(pk.schema === "work-packet/1.0" && isObj(pk.problem) && pk.problem.id === p.id && Array.isArray(pk.history), "CAPTURE_MISMATCH", `CL9: ${p.id}: the captured packet is not a work-packet/1.0 of that problem with a history list`);
    const d9 = [];
    if (pk.problem.revision !== p.revision) d9.push(`revision ${pk.problem.revision}, derived from ${p.revision}`);
    if (pk.problem.content_sha256 !== p.problem_sha256) d9.push("problem seal differs");
    const snap = new Map();
    for (const h of pk.history) { if (!isObj(h) || typeof h.event_id !== "string" || snap.has(h.event_id)) d9.push(`history entry ${h?.event_id} missing or twice`); else snap.set(h.event_id, h); }
    const mine = new Map(p.event_list.map((x) => [x.id, x]));
    for (const k of snap.keys()) if (!mine.has(k)) d9.push(`${k} in the snapshot's history only`);
    for (const [k, x] of mine) { const h = snap.get(k); if (!h) d9.push(`${k} not in the snapshot's history`); else for (const f of ["kind", "occurred_at", "problem_revision"]) if (h[f] !== x[f]) d9.push(`${k} ${f}`); }
    need(!d9.length, "RESULT_MISMATCH", `CL9 recomputed from the captured packet: ${p.id} is not the state the records were read at (${d9.join("; ")}), yet the result says same_state`);
    need(c9.snapshot_events === pk.history.length, "RESULT_MISMATCH", `CL9: ${p.id}: the result counts ${c9.snapshot_events} history entries; the captured packet lists ${pk.history.length}`);
    // The live values, recomputed from the validated packet (CL13). next_action and next_action_from sit beside the
    // projection, outside snapshot_sha256: bound only when the packet itself supplies the next action.
    if (values.fields.includes("next_action")) {
      const from = pk.next_action_from;
      need(isObj(from) && from.kind === "packet" && from.id === p.id && from.revision === pk.problem.revision, "CAPTURE_UNBOUND", `${p.id}: next_action_from is ${JSON.stringify(from ?? null)}. Only the packet's own next action is bound to the sealed projection; the instrument records no hash of next_action or next_action_from, so a next action from a comparison or a registered update cannot be verified (B3)`);
      need(same(pk.next_action, firstNextAction(projection)), "CAPTURE_MISMATCH", `${p.id}: the captured packet's next_action is not its own first next action (api/_work.js firstNextAction at d23d6ef)`);
    }
    const live = packetTriple(pk);
    need(!live.missing, "RESULT_MISMATCH", `${p.id}: the captured packet carries no usable ${live.missing?.join(", ")}; the instrument would have made the run INCONCLUSIVE (CL13)`);
    for (const r of rows.filter((x) => x.problem === p.id)) {
      need(same(r.live, live[r.field]), "CAPTURE_MISMATCH", `${p.id} ${r.field}: the result's live value ${JSON.stringify(r.live)}; recomputed from the captured packet it is ${JSON.stringify(live[r.field])}`);
      if (r.field === "next_action") need(same(r.live_from, live.from), "CAPTURE_MISMATCH", `${p.id} next_action: the result's live_from is not the captured packet's next_action_from`);
    }
  });
  return { sha256: sha256(captureBytes), problems: cap.problems.length };
}

// ── The run ledger (B1 at 47591e7) ──────────────────────────────────────────────────────────────────────────────────
// The instrument writes, write-once, into one directory: lsr-registered-run.json (the real path's one registered run),
// <run_id>.attempt-N.json (the reservation, written before any fetch) and <run_id>.attempt-N.result.json (the sha256 of
// the result it returned: of its sorted-keys JSON, as writeResult writes it, without the trailing newline). Each record
// is sorted-keys JSON + "\n". The converter reads every file the caller gives it from that directory.
const LEDGER_KEYS = Object.freeze({
  registered: ["schema", "registered_run", "run_id", "test_only", "reserved_at"],
  attempt: ["schema", "run_id", "attempt", "test_only", "instrument_sha256", "values_sha256", "snapshot_minute_utc", "rerun_bound", "rerun_deadline_utc", "derived_file", "reserved_at"],
  result: ["schema", "run_id", "attempt", "test_only", "result_sha256", "outcome", "derived_sha256", "values_sha256"],
});
const LEDGER_NAME = /^(lsr-run-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.attempt-([12])(\.result)?\.json$/;
// The sha256 the ledger records for a result (scripts/lsr-001.mjs resultSha256 at 47591e7).
export const lsrResultSha256 = (result) => sha256(canonicalJSON(result));

/** Binds a result that carries a run_id to its run ledger. `ledger`: {file name: bytes} for EVERY file in the ledger
 *  directory. Refusals: LEDGER (the directory is not one run's write-once chain) and LEDGER_MISMATCH (the chain does not
 *  record this result file). Returns the records it read and the sha256 of each file, for the receipt. */
function checkLedger(ledger, result, testOnly, { values, predecessor }) {
  need(isObj(ledger) && Object.keys(ledger).length, "LEDGER", `the result names run ${result.run_id}: its run ledger (every file in ${LSR_RUN_LEDGER_DIR}/ on the real path) is required (B1)`);
  const recs = [];
  for (const name of Object.keys(ledger).sort()) {
    need(/\.json$/.test(name), "LEDGER", `run ledger: ${name} is not a ledger record (only lsr-registered-run.json and <run_id>.attempt-N[.result].json belong there)`);
    const d = parse(ledger[name], `run ledger ${name}`);
    need(isObj(d) && d.schema === LSR_SCHEMAS.ledger, "LEDGER", `run ledger: ${name} is not an ${LSR_SCHEMAS.ledger} record`);
    const kind = d.registered_run !== undefined ? "registered" : d.result_sha256 !== undefined ? "result" : "attempt";
    const keys = LEDGER_KEYS[kind];
    requireKeys(d, keys, "LEDGER", `run ledger ${name}`);
    onlyKeys(d, [...keys, ...(kind === "attempt" ? ["rerun_of_result_sha256"] : [])], "LEDGER", `run ledger ${name}`);
    recs.push({ name, kind, d, sha256: sha256(ledger[name]) });
  }
  // Content first, names second: two records of the same attempt (a copy under another name, or a second first run)
  // are refused as such whatever the files are called.
  const seen = new Map();
  for (const r of recs) {
    const key = r.kind === "registered" ? "registered" : `${r.d.run_id} attempt ${r.d.attempt} ${r.kind === "result" ? "result" : "reservation"}`;
    need(!seen.has(key), "LEDGER", `run ledger: ${seen.get(key)} and ${r.name} are both the ${key === "registered" ? "registered-run record" : key} (records are write-once; one registered run and one of each attempt record, B1)`);
    seen.set(key, r.name);
  }
  const firsts = [...new Set(recs.filter((r) => r.kind !== "registered").map((r) => r.d.run_id))];
  need(firsts.length === 1, "LEDGER", `run ledger: it holds records of ${firsts.length} runs (${firsts.join(", ")}); it holds one registered run and its one re-run (B1, CL12)`);
  for (const r of recs) {
    if (r.kind === "registered") need(r.name === "lsr-registered-run.json" && r.d.registered_run === true, "LEDGER", `run ledger: ${r.name} is not lsr-registered-run.json`);
    else {
      const m = LEDGER_NAME.exec(r.name);
      need(m && m[1] === r.d.run_id && Number(m[2]) === r.d.attempt && Boolean(m[3]) === (r.kind === "result"), "LEDGER", `run ledger: ${r.name} holds ${r.d.run_id} attempt ${r.d.attempt} ${r.kind === "result" ? "result" : "reservation"}; its name says otherwise (B1)`);
    }
    need(RUN_ID.test(r.d.run_id || ""), "LEDGER", `run ledger: ${r.name} names no valid run_id`);
    need(r.d.test_only === testOnly, "TEST_ONLY", `run ledger: ${r.name} has test_only ${r.d.test_only}; the result has ${testOnly} (a TEST-ONLY run and a real run never mix, V4)`);
  }
  const get = (kind, attempt) => recs.find((r) => r.kind === kind && (attempt === undefined || r.d.attempt === attempt))?.d;
  // The registered run: required on the real path (it keeps one registered run, B1); optional on a TEST-ONLY chain.
  const reg = get("registered");
  need(reg || testOnly, "LEDGER", "run ledger: no lsr-registered-run.json; the real path's ledger holds one registered run (B1)");
  need(result.run_id === firsts[0], "LEDGER_MISMATCH", `the result names run ${result.run_id}; the run ledger records run ${firsts[0]}`);
  if (reg) need(reg.run_id === result.run_id, "LEDGER_MISMATCH", `the registered run is ${reg.run_id}, not the result's ${result.run_id}`);
  const a1 = get("attempt", 1), r1 = get("result", 1), a2 = get("attempt", 2), r2 = get("result", 2);
  need(a1, "LEDGER", `run ledger: no reservation of ${result.run_id} attempt 1; every run reserves its attempt before any fetch (B1)`);
  if (reg) need(reg.reserved_at === a1.reserved_at, "LEDGER", "run ledger: the registered run and its attempt 1 were not reserved at the same moment");
  need(!a1.rerun_of_result_sha256, "LEDGER", "run ledger: attempt 1's reservation names a predecessor");
  need(r1 || !a2, "LEDGER", "run ledger: an attempt 2 is reserved but attempt 1 recorded no result");
  // This result's own attempt.
  const mine = result.attempt === 1 ? a1 : a2, mineResult = result.attempt === 1 ? r1 : r2;
  need(mine, "LEDGER_MISMATCH", `the result is attempt ${result.attempt} of ${result.run_id}; the run ledger holds no reservation of that attempt (B1)`);
  need(mineResult, "LEDGER_MISMATCH", `the result is attempt ${result.attempt} of ${result.run_id}; the run ledger recorded no result for that attempt, so this file is not one the instrument returned (B1)`);
  const resultSha = lsrResultSha256(result);
  for (const [what, got, want] of [
    ["recorded result sha256", mineResult.result_sha256, resultSha],
    ["recorded outcome", mineResult.outcome, result.outcome],
    ["recorded derived_sha256", mineResult.derived_sha256, result.derived_sha256],
    ["recorded values_sha256", mineResult.values_sha256, result.values_sha256],
    ["reservation's instrument_sha256", mine.instrument_sha256, result.instrument_sha256],
    ["reservation's values_sha256", mine.values_sha256, result.values_sha256],
    ["reservation's snapshot minute", mine.snapshot_minute_utc, result.snapshot_minute_utc],
    ["reservation's rerun_deadline_utc", mine.rerun_deadline_utc, result.rerun_deadline_utc],
    ["reservation's reserved_at", mine.reserved_at, result.started_at],
  ]) need(got === want, "LEDGER_MISMATCH", `attempt ${result.attempt}: the run ledger's ${what} ${HEX64.test(got) ? short(got) : got} is not the result file's ${HEX64.test(want) ? short(want) : want} (B1)`);
  need(same(mine.rerun_bound, result.rerun_bound), "LEDGER_MISMATCH", `attempt ${result.attempt}: the run ledger's rerun_bound is not the result's`);
  need(typeof mine.derived_file === "string" && mine.derived_file.length > 0, "LEDGER", "run ledger: the reservation names no derived file");
  let first = null;
  if (result.attempt === 1) {
    need(!a2 && !r2, "LEDGER_MISMATCH", `the run ledger records a re-run of ${result.run_id}: attempt 1 is not the run's answer (CL12, B1)`);
    need(predecessor == null, "PREDECESSOR", "a first run has no predecessor; one given with it is refused rather than ignored");
  } else {
    // The one re-run: of the recorded first run's INCONCLUSIVE, unaltered, with its bound and its original deadline.
    need(r1.outcome === "INCONCLUSIVE", "LEDGER_MISMATCH", `the run ledger records attempt 1 as ${r1.outcome}; only an INCONCLUSIVE run is re-run (CL1, B1)`);
    need(a2.rerun_of_result_sha256 === r1.result_sha256 && result.rerun_of_result_sha256 === r1.result_sha256, "LEDGER_MISMATCH", `the re-run names predecessor ${short(result.rerun_of_result_sha256)} (reservation ${short(a2.rerun_of_result_sha256)}); the run ledger's first result is ${short(r1.result_sha256)} (B1)`);
    need(result.rerun_of_values_sha256 === a1.values_sha256 && r1.values_sha256 === a1.values_sha256, "LEDGER_MISMATCH", "the re-run's rerun_of_values_sha256 is not the first run's as the ledger records it");
    need(result.first_snapshot_minute_utc === a1.snapshot_minute_utc, "LEDGER_MISMATCH", `the re-run's first_snapshot_minute_utc ${result.first_snapshot_minute_utc} is not the ledger's ${a1.snapshot_minute_utc}`);
    need(same(a2.rerun_bound, a1.rerun_bound) && a2.rerun_deadline_utc === a1.rerun_deadline_utc, "LEDGER_MISMATCH", "the re-run's bound and deadline are not the first run's as the ledger recorded them (CL12, B1)");
    need(Date.parse(a1.reserved_at) < Date.parse(a2.reserved_at), "LEDGER", "run ledger: attempt 2 was reserved before attempt 1");
    // B1 (Dot, round 43): the ledger's own records of attempt 1 are matched to the first run's files themselves.
    first = checkPredecessor(predecessor, { result, values, a1, r1, testOnly });
  }
  return { records: recs.map(({ name, sha256: h }) => ({ name, sha256: h })), result_sha256: resultSha, first };
}

/** Reads a result file, its derived file and its values file, checks them against the pins, and recomputes the answer.
 *  Pure: the caller reads the files. Refusals, each with a code: BAD_PINS, BAD_JSON, DUPLICATE_KEY, BAD_RESULT,
 *  BAD_DERIVED, BAD_VALUES, TEST_ONLY, PIN_MISMATCH, DERIVED_MISMATCH, RESULT_MISMATCH, INCONCLUSIVE, BAD_TIME, RERUN,
 *  NO_RUN_ID, LEDGER, LEDGER_MISMATCH, PREDECESSOR, RERUN_VALUES, CAPTURE, CAPTURE_MISMATCH, CAPTURE_UNBOUND. `ledger`:
 *  {file name: bytes} of every file in the run ledger directory; required when the result carries a run_id, refused
 *  when it carries none. `predecessor`: {resultBytes, valuesBytes} of the first run, required for attempt 2 only (B1).
 *  `captureBytes`: optional lsr-capture/1 file of this attempt (B3's stronger path); without it, option (a). */
export function checkLsrResult({ resultBytes, derivedBytes, valuesBytes, captureBytes = null, ledger = null, predecessor = null, pins, allowTestOnly = false }) {
  const pin = checkPins(pins);
  const result = parse(resultBytes, "the result file");
  const derived = parse(derivedBytes, "the derived file");
  const values = parse(valuesBytes, "the values file");
  need(isObj(result), "BAD_RESULT", "the result file is not an object");
  need(isObj(derived), "BAD_DERIVED", "the derived file is not an object");
  need(isObj(values), "BAD_VALUES", "the values file is not an object");
  need(result.schema === LSR_SCHEMAS.result, "BAD_RESULT", `the result file's schema is ${JSON.stringify(result.schema)}, not ${LSR_SCHEMAS.result} (a new schema needs a new converter version)`);
  need(derived.schema === LSR_SCHEMAS.derived, "BAD_DERIVED", `the derived file's schema is ${JSON.stringify(derived.schema)}, not ${LSR_SCHEMAS.derived}`);
  need(values.schema === undefined || values.schema === LSR_SCHEMAS.values, "BAD_VALUES", `the values file's schema is ${JSON.stringify(values.schema)}, not ${LSR_SCHEMAS.values}`);

  // V4: TEST-ONLY. Every file must say the same thing; a TEST-ONLY file never yields a creditable receipt.
  need([true, false].includes(result.test_only), "BAD_RESULT", "the result file's test_only must be true or false");
  need([true, false].includes(derived.test_only), "BAD_DERIVED", "the derived file's test_only must be true or false");
  need(values.test_only === undefined || values.test_only === true, "BAD_VALUES", "the values file's test_only may only be true");
  const marks = [result.test_only, derived.test_only, values.test_only === true];
  const testOnly = marks.some(Boolean);
  need(!testOnly || allowTestOnly, "TEST_ONLY", "a TEST-ONLY result (result, derived or values file marked test_only) never produces a creditable receipt; rehearsals on a local engine pass --allow-test-only");
  need(marks.every((m) => m === testOnly), "TEST_ONLY", "the result, derived and values files disagree on test_only: a TEST-ONLY run and a real run never mix (V4)");

  requireKeys(result, RESULT_REQUIRED, "BAD_RESULT", "the result file");
  onlyKeys(result, [...RESULT_REQUIRED, ...RESULT_OPTIONAL, ...(testOnly ? RESULT_TEST_ONLY : [])], "BAD_RESULT", "the result file");
  requireKeys(derived, DERIVED_REQUIRED, "BAD_DERIVED", "the derived file");
  onlyKeys(derived, [...DERIVED_REQUIRED, ...DERIVED_OPTIONAL], "BAD_DERIVED", "the derived file");
  requireKeys(values, VALUES_REQUIRED, "BAD_VALUES", "the values file");
  onlyKeys(values, ["schema", "test_only", "note", ...VALUES_REQUIRED], "BAD_VALUES", "the values file");

  // B1: the registered run identity. A demo (run_id null) keeps no ledger and is never credited on the real path.
  need(result.run_id === null || RUN_ID.test(result.run_id || ""), "BAD_RESULT", `the result's run_id ${JSON.stringify(result.run_id)} is not null or lsr-run-<uuid>`);
  need(result.run_id !== null || testOnly, "NO_RUN_ID", "the result has no run_id: it was never written into a run ledger (a demo), so it is never credited on the real path (B1)");
  need(result.run_id !== null || ledger == null, "LEDGER", "the result has no run_id, so no run ledger records it; a ledger given with it is refused rather than ignored");

  // V1: every pin, in every file that carries it.
  const valuesSha = sha256(canonicalJSON(values));
  const pinChecks = [
    ["the result file's instrument_sha256", result.instrument_sha256, pin.instrument_sha256],
    ["the derived file's instrument_sha256", derived.instrument_sha256, pin.instrument_sha256],
    ["the values file's instrument_sha256", values.instrument_sha256, pin.instrument_sha256],
    ["the result file's values_sha256", result.values_sha256, pin.values_sha256],
    ["the derived file's values_sha256", derived.values_sha256, pin.values_sha256],
    ["the values file's own sha256 (sorted-keys JSON, as the instrument computes it)", valuesSha, pin.values_sha256],
    ["the result file's rule_engine_commit", result.rule_engine_commit, pin.rule_engine_commit],
    ["the derived file's rule_engine_commit", derived.rule_engine_commit, pin.rule_engine_commit],
  ];
  for (const [what, got, want] of pinChecks) need(got === want, "PIN_MISMATCH", `${what} ${short(got)} is not the frozen ${short(want)}`);
  need(result.rule === LSR_SCHEMAS.rule && derived.rule === LSR_SCHEMAS.rule, "BAD_RESULT", `the result and derived files must both name ${LSR_SCHEMAS.rule}`);

  // CL7 / V3: the derived file is the sealed one the result names.
  const derivedSha = sha256(derivedBytes);
  need(result.derived_sha256 === derivedSha, "DERIVED_MISMATCH", `the result names derived file ${short(result.derived_sha256)}; the derived file given is ${short(derivedSha)}`);
  need(same(result.sample, derived.sample), "DERIVED_MISMATCH", "the result's sample is not the sealed derived file's");
  need(Array.isArray(derived.problems) && Array.isArray(result.problems) && derived.problems.length === result.problems.length, "DERIVED_MISMATCH", "the result and the derived file list a different number of problems");
  derived.problems.forEach((p, i) => {
    need(isObj(p) && WORK_ID.test(p.id || "") && isObj(p.triple) && Array.isArray(p.event_list), "BAD_DERIVED", `derived problem ${i + 1} has no id, triple or event_list`);
    const { triple, event_list, ...rest } = p; // eslint-disable-line no-unused-vars
    need(same(rest, result.problems[i]), "DERIVED_MISMATCH", `the result's problem ${i + 1} (${result.problems[i]?.id}) is not the sealed derived file's`);
  });

  // The values the run was bound to.
  need(result.snapshot_minute_utc === values.snapshot_minute_utc && MINUTE.test(values.snapshot_minute_utc), "BAD_RESULT", `the result's minute ${result.snapshot_minute_utc} is not the values' ${values.snapshot_minute_utc}`);
  need(result.minute_mode === values.minute_mode, "BAD_RESULT", "the result's minute_mode is not the values'");
  need(same(result.rerun_bound, values.rerun_bound) && isObj(values.rerun_bound) && values.rerun_bound.attempts === 1 && Number.isInteger(values.rerun_bound.days) && values.rerun_bound.days >= 1, "BAD_RESULT", "the result's rerun_bound is not the values' {attempts: 1, days} (CL12)");
  need(result.frozen_engine_version === values.frozen_engine_version, "BAD_RESULT", "the result's frozen_engine_version is not the values'");
  need(Array.isArray(values.fields) && values.fields.length > 0 && values.fields.every((f) => FIELDS.includes(f)), "BAD_VALUES", "the values' fields must be a non-empty subset of milestones, next_action, live_claims");
  if (values.sample !== "open-at-minute") need(same(result.sample, values.sample), "BAD_RESULT", "the result's sample is not the values' named sample");

  // INCONCLUSIVE never makes a receipt (CL1). Checked on the result's own word and again on its failures list, so a
  // result that says PASS with a failure listed is caught below as a mismatch, never credited.
  need(OUTCOMES.includes(result.outcome), "BAD_RESULT", `the result's outcome ${JSON.stringify(result.outcome)} is not PASS, FAIL or INCONCLUSIVE`);
  need(Array.isArray(result.failures) && Array.isArray(derived.failures_before_seal), "BAD_RESULT", "failures lists are missing");
  if (result.outcome === "INCONCLUSIVE") {
    const what = result.rerun?.remaining === 1 ? `one re-run remains, by ${result.rerun.deadline_utc}` : result.rerun?.ending ?? "see the result's rerun";
    fail("INCONCLUSIVE", `an INCONCLUSIVE run answers nothing and gets no receipt (CL1); ${what} (CL12). ${result.failures.length} failure(s), the first: ${result.failures[0]?.reason ?? "none listed"}`);
  }
  need(!result.failures.length, "RESULT_MISMATCH", `the result says ${result.outcome} but lists ${result.failures.length} failure(s); recomputed it is INCONCLUSIVE`);
  need(!derived.failures_before_seal.length, "RESULT_MISMATCH", `the sealed derived file lists ${derived.failures_before_seal.length} failure(s) before the seal; recomputed the run is INCONCLUSIVE`);
  need(result.rerun === undefined, "RESULT_MISMATCH", "a PASS or FAIL result carries no rerun");

  // V2 / V6: every row recomputed. With no failure, every sampled problem has one row per field, in order; each
  // derived value is the sealed triple's, each verdict follows from its two values.
  const want = derived.problems.flatMap((p) => values.fields.map((f) => ({ problem: p.id, field: f, derived: p.triple[f] })));
  need(Array.isArray(result.rows) && result.rows.length === want.length, "RESULT_MISMATCH", `the result has ${result.rows?.length} rows; ${derived.problems.length} problem(s) × ${values.fields.length} field(s) need ${want.length}`);
  // R44-M (Dot, round 44 5A): before any verdict on either path, every row must carry BOTH its own values, each in the
  // frozen field's output format (packetTriple above, the instrument's): milestones "met/total" (non-negative integers,
  // met <= total), live_claims a non-negative integer, next_action one non-blank action word with, where it names one,
  // its milestone (a positive integer, at most that problem's milestone total). A missing or malformed value is never
  // read as a disagreement, so missing evidence never earns a FAIL.
  const totals = new Map();
  for (const p of derived.problems) {
    const d = parseMilestones(p.triple.milestones);
    const liveRow = result.rows.find((r) => isObj(r) && r.problem === p.id && r.field === "milestones");
    const l = liveRow ? parseMilestones(liveRow.live) : null;
    totals.set(p.id, { derived: d ? d.total : null, live: l ? l.total : d ? d.total : null });
  }
  const rows = result.rows.map((r, i) => {
    const w = want[i], at = `row ${i + 1}`;
    need(isObj(r) && r.problem === w.problem && r.field === w.field, "RESULT_MISMATCH", `${at} is ${r?.problem} ${r?.field}; expected ${w.problem} ${w.field}`);
    onlyKeys(r, ["problem", "field", "derived", "live", "live_source", "verdict", "live_from"], "BAD_RESULT", at);
    for (const side of ["derived", "live"]) {
      need(side in r && rowValueOk(r.field, r[side], totals.get(r.problem)?.[side] ?? null), "BAD_ROW", `${at} (${r.problem} ${r.field}): the ${side} value ${side in r ? JSON.stringify(r[side]) : "is missing"}${side in r ? " is not in the frozen field's output format" : ""}; a row needs both its values, well formed, before any verdict (R44-M)`);
    }
    need(same(r.derived, w.derived), "RESULT_MISMATCH", `${at}: derived ${JSON.stringify(r.derived)} is not the sealed triple's ${JSON.stringify(w.derived)}`);
    need(r.live_source === "snapshot packet", "RESULT_MISMATCH", `${at}: the live value must come from the CL9-checked snapshot packet, not ${JSON.stringify(r.live_source)}`);
    need(r.field === "next_action" ? isObj(r.live_from) : r.live_from === undefined, "BAD_RESULT", `${at}: live_from is required on next_action rows only`);
    const outside = r.field === "next_action" && r.live_from.kind && r.live_from.kind !== "packet";
    const verdict = outside && values.next_action_from_outside === "out-of-scope" ? "OUT-OF-SCOPE" : same(r.derived, r.live) ? "EQUAL" : "DIFFERS";
    need(r.verdict === verdict, "RESULT_MISMATCH", `${at}: verdict ${r.verdict}; recomputed from derived ${JSON.stringify(r.derived)} and live ${JSON.stringify(r.live)} it is ${verdict}`);
    return r;
  });
  const counts = { EQUAL: 0, DIFFERS: 0, "OUT-OF-SCOPE": 0 };
  for (const r of rows) counts[r.verdict]++;
  need(counts.EQUAL + counts.DIFFERS > 0, "RESULT_MISMATCH", "no field was compared: recomputed the run is INCONCLUSIVE");

  // CL9 and CL10: one check per sampled problem, every one the same state, with the sealed event counts.
  for (const [key, flag, label] of [["snapshot_check", "same_state", "CL9"], ["events_reread_check", "same_events", "CL10"]]) {
    const list = result[key];
    need(Array.isArray(list) && list.length === derived.problems.length, "RESULT_MISMATCH", `${label}: ${key} must hold one check per sampled problem`);
    list.forEach((c, i) => {
      const p = derived.problems[i];
      need(isObj(c) && c.problem === p.id && c[flag] === true && c.differences === undefined, "RESULT_MISMATCH", `${label}: ${p.id} is not the same state, yet the result is ${result.outcome}`);
      const n = key === "snapshot_check" ? c.snapshot_events : c.events;
      need(n === p.event_list.length, "RESULT_MISMATCH", `${label}: ${p.id} lists ${n} events; the sealed derived file lists ${p.event_list.length}`);
    });
  }

  // The engine-change rule (CL3; Q8) and the open set (Q1), recomputed.
  const engineChanged = result.engine_version !== null && result.engine_version !== values.frozen_engine_version;
  need(result.engine_changed === engineChanged, "RESULT_MISMATCH", `engine_changed ${result.engine_changed}; recomputed from ${result.engine_version} and ${values.frozen_engine_version} it is ${engineChanged}`);
  if (engineChanged && counts.DIFFERS) need(result.engine_change_disposition === values.engine_change_rule, "RESULT_MISMATCH", "engine_change_disposition must record the curator's engine_change_rule");
  else need(result.engine_change_disposition === undefined, "RESULT_MISMATCH", "engine_change_disposition only when the engine changed and a field differs");
  if (values.sample === "open-at-minute") {
    need(typeof result.open_set_changed === "boolean", "RESULT_MISMATCH", "an open-at-minute run records open_set_changed");
    need(!(result.open_set_changed && values.open_set_change === "inconclusive"), "RESULT_MISMATCH", "the open set changed and the curator's open_set_change is \"inconclusive\": recomputed the run is INCONCLUSIVE");
  } else need(result.open_set_changed === undefined, "RESULT_MISMATCH", "open_set_changed only with sample open-at-minute");
  let outcome = counts.DIFFERS ? "FAIL" : "PASS";
  need(!(outcome === "FAIL" && engineChanged && values.engine_change_rule === "refreeze"), "RESULT_MISMATCH", "a field differs on a changed engine under the curator's \"refreeze\" rule: recomputed the run is INCONCLUSIVE");
  need(result.outcome === outcome, "RESULT_MISMATCH", `the result says ${result.outcome}; recomputed from its rows it is ${outcome}`);

  // V5: time order. Values decided before the minute; started ≤ sealed ≤ snapshot read ≤ snapshot done; the whole
  // snapshot inside the registered minute (the instrument makes anything else INCONCLUSIVE; checked again here).
  const minute = minuteMs(values.snapshot_minute_utc);
  need(UTC.test(values.decided_at) && Date.parse(values.decided_at) < minute, "BAD_TIME", `the values were decided at ${values.decided_at}, not before the minute ${values.snapshot_minute_utc}`);
  const times = ["started_at", "sealed_at", "snapshot_read_at", "snapshot_done_at"];
  for (const k of times) need(UTC.test(result[k] || ""), "BAD_TIME", `the result's ${k} must be ISO-8601 UTC`);
  // B2 (Dot, round 43): the policy is decided, and frozen by the curator, strictly before the run it governs starts.
  need(Date.parse(values.decided_at) < Date.parse(result.started_at), "BAD_TIME", `the values were decided at ${values.decided_at}, not before the run started at ${result.started_at} (B2)`);
  need(Date.parse(pin.frozen_at) < Date.parse(result.started_at), "BAD_TIME", `the curator's freeze ${pin.frozen_at} is not before the run started at ${result.started_at} (B2)`);
  for (let i = 1; i < times.length; i++) need(Date.parse(result[times[i - 1]]) <= Date.parse(result[times[i]]), "BAD_TIME", `${times[i - 1]} ${result[times[i - 1]]} is after ${times[i]} ${result[times[i]]} (CL7: the derived file is sealed before the snapshot)`);
  if (values.minute_mode === "start-in-minute") need(result.started_at.slice(0, 16) + "Z" === values.snapshot_minute_utc, "BAD_TIME", `minute_mode start-in-minute: the run started at ${result.started_at}, outside the registered minute (Q2)`);
  else if (values.minute_mode === "seal-then-wait") need(Date.parse(result.started_at) < minute, "BAD_TIME", `minute_mode seal-then-wait: the run started at ${result.started_at}, not before the registered minute (Q2)`);
  else fail("BAD_VALUES", `minute_mode ${JSON.stringify(values.minute_mode)} is not start-in-minute or seal-then-wait`);
  for (const k of ["snapshot_read_at", "snapshot_done_at"]) need(result[k].slice(0, 16) + "Z" === values.snapshot_minute_utc, "BAD_TIME", `the snapshot's ${k} ${result[k]} is outside the registered minute ${values.snapshot_minute_utc}`);

  // CL12: attempt 1, or the one re-run, inside the deadline counted from the first run's minute.
  need(result.attempt === 1 || result.attempt === 2, "RERUN", `attempt ${JSON.stringify(result.attempt)}: only the first run and the one re-run exist (CL12)`);
  if (result.attempt === 1) {
    need(result.rerun_of_values_sha256 === undefined && result.rerun_of_result_sha256 === undefined && result.first_snapshot_minute_utc === undefined, "RERUN", "a first run names no earlier run");
    need(result.rerun_deadline_utc === new Date(minute + values.rerun_bound.days * 86400000).toISOString(), "RERUN", `the re-run deadline ${result.rerun_deadline_utc} is not the minute + ${values.rerun_bound.days} day(s)`);
  } else {
    need(HEX64.test(result.rerun_of_values_sha256 || "") && HEX64.test(result.rerun_of_result_sha256 || "") && MINUTE.test(result.first_snapshot_minute_utc || ""), "RERUN", "the re-run names the first run's values_sha256, result sha256 and minute");
    need(result.run_id !== null, "RERUN", "a re-run is made against its first run's ledger, so it carries a run_id (B1)");
    const first = minuteMs(result.first_snapshot_minute_utc);
    need(minute > first, "RERUN", "the re-run's minute is later than the first run's (CL5)");
    need(result.rerun_deadline_utc === new Date(first + values.rerun_bound.days * 86400000).toISOString(), "RERUN", "the re-run inherits the first run's deadline, never reset (CL12)");
    need(minute <= Date.parse(result.rerun_deadline_utc), "RERUN", `the re-run's minute is past the deadline ${result.rerun_deadline_utc} (CL12)`);
  }

  // B3: by default (option (a)) CL10 bound by the sealed view hashes; with capture evidence, CL9, CL10 and every live
  // value recomputed from it.
  const capture = captureBytes == null ? checkSealedHashes({ result, derived }) : checkCapture(captureBytes, { result, derived, values, rows, testOnly });

  // B1: the run ledger records this result file (checked last, so every other refusal reads as before), and an attempt 2
  // is matched to its first run's own files.
  need(result.run_id !== null || predecessor == null, "PREDECESSOR", "the result has no run_id, so no ledger names a predecessor; one given with it is refused rather than ignored");
  const ledgerCheck = result.run_id === null ? null : checkLedger(ledger, result, testOnly, { values, predecessor });

  return {
    result, derived, values, rows, counts, outcome, answer: outcome === "PASS" ? "pass" : "fail", testOnly, pins: pin, ledger: ledgerCheck, capture,
    hashes: { result: sha256(resultBytes), derived: derivedSha, values_file: sha256(valuesBytes), values: valuesSha },
  };
}

function checkSubject(s) {
  need(s && /^OMN-WE-\d{13}-[0-9a-f]{8}$/.test(s.claim_event_id || "") && /^OMN-FP-\d{13}-[0-9a-f]{8}$/.test(s.footprint_id || "") && HEX64.test(s.content_sha256 || ""),
    "BAD_SUBJECT", "subject must be the bound milestone-2 claim's {claim_event_id, footprint_id, content_sha256} (claim-subject)");
  return { claim_event_id: s.claim_event_id, footprint_id: s.footprint_id, content_sha256: s.content_sha256 };
}
const show = (v) => (typeof v === "string" ? v : JSON.stringify(v));
// Packs lines into at most `room` limitation items of at most 1000 characters each; anything that does not fit is
// counted on the last item and named by the result file's sha256 (every row is in that file).
function pack(lines, room, resultSha, prefix) {
  const items = [];
  let left = lines.length;
  for (const l of lines) {
    const last = items.length - 1;
    if (last >= 0 && items[last].length + 3 + l.length <= 1000) { items[last] += ` | ${l}`; left--; continue; }
    if (items.length === room) break;
    items.push(`${prefix}${l}`.slice(0, 1000)); left--;
  }
  if (left > 0) {
    const tail = ` | … ${left} more, every one in the result file (sha256 ${resultSha})`;
    const last = items.length - 1;
    items[last] = items[last].length + tail.length <= 1000 ? items[last] + tail : `${items[last].slice(0, 1000 - tail.length)}${tail}`;
  }
  return items;
}

/** The result → a sealed receipt for record-receipt. Subject: the bound milestone-2 claim, never a run file. */
export function lsrReceipt({ resultBytes, derivedBytes, valuesBytes, captureBytes = null, ledger = null, predecessor = null, pins, subject, id, executedAt, allowTestOnly = false }) {
  const sub = checkSubject(subject);
  need(RECEIPT_ID_RE.test(id || ""), "BAD_ID", "receipt id must be OMN-VR-<13 digits>-<8 hex>");
  need(UTC.test(executedAt || ""), "BAD_TIME", "executedAt must be ISO-8601 UTC");
  const c = checkLsrResult({ resultBytes, derivedBytes, valuesBytes, captureBytes, ledger, predecessor, pins, allowTestOnly });
  const fileHashes = [c.hashes.result, c.hashes.derived, c.hashes.values_file, c.hashes.values, c.pins.instrument_sha256, ...(c.capture ? [c.capture.sha256] : []), ...(c.ledger ? [c.ledger.result_sha256, ...c.ledger.records.map((x) => x.sha256), ...(c.ledger.first ? Object.values(c.ledger.first) : [])] : [])];
  need(!fileHashes.includes(sub.content_sha256), "BAD_SUBJECT", "the subject's content_sha256 is the hash of a run file or pin: a receipt names the bound claim (claim-subject), never a run file");
  need(Date.parse(executedAt) >= Date.parse(c.result.snapshot_done_at), "BAD_TIME", "executedAt must not be before the snapshot ended");
  const r = c.result, k = c.counts;
  // No instrument label, file name or value text is copied into the receipt: the scope note and limitations are this
  // module's own words plus ids, hashes, times and the compared values. (A TEST-ONLY mark anywhere in them makes
  // record-receipt refuse the receipt; the instrument's label at 47591e7 still says "TEST-ONLY draft".)
  // NOTE-5 (round 42): text copied from the engine (its version string, the compared values) is not this module's
  // word. On the real path, where it spells test-only or dry-run, its hyphen is written as the escape \u002d, so
  // record-receipt's TEST-ONLY check (/TEST-ONLY|DRY-RUN/i) reads only this converter's own mark; the text stays
  // readable and reverses exactly (replace "\u002d" with "-").
  let escaped = 0;
  const inert = (text) => (c.testOnly ? text : text.replace(/(TEST|DRY)-(ONLY|RUN)/gi, (m, a, b) => { escaped++; return `${a}\\u002d${b}`; }));
  const tag = c.testOnly ? "[TEST-ONLY, not study evidence] " : "";
  const engine = inert(r.engine_changed ? `engine ${r.engine_version}, not the frozen ${r.frozen_engine_version} (curator's rule: ${r.engine_change_disposition ?? c.values.engine_change_rule})` : `engine ${r.engine_version} (the frozen version)`);
  const scope_note = `${tag}Live-state rebuild (${LSR_PROBLEM_ID}) milestone 2 answer: ${c.answer} (the run's ${r.outcome}, attempt ${r.attempt} of 2). ${r.sample.length} sampled problem(s), ${k.EQUAL + k.DIFFERS} compared field(s): EQUAL ${k.EQUAL}, DIFFERS ${k.DIFFERS}, OUT-OF-SCOPE ${k["OUT-OF-SCOPE"]}. Snapshot minute ${r.snapshot_minute_utc}, ${engine}. Pass means every compared field derived from the sealed records equalled the CL9-checked snapshot packet; fail means at least one differed (each listed in the limitations). Either answers the question; an INCONCLUSIVE run gets no receipt (CL1, CL12). Pins: instrument ${short(c.pins.instrument_sha256)}, values ${short(c.pins.values_sha256)}, rule engine commit ${short(c.pins.rule_engine_commit)}; result ${short(c.hashes.result)}, derived ${short(c.hashes.derived)}.`;
  const differs = c.rows.filter((x) => x.verdict === "DIFFERS").map((x) => inert(`${x.problem} ${x.field}: derived ${show(x.derived)}, live ${show(x.live)} → DIFFERS`));
  const others = [];
  for (const p of c.derived.problems) {
    const rs = c.rows.filter((x) => x.problem === p.id && x.verdict !== "DIFFERS");
    if (rs.length) others.push(inert(`${p.id}: ${rs.map((x) => `${x.field} ${show(x.derived)} ${x.verdict === "EQUAL" ? "=" : "(OUT-OF-SCOPE, live from " + show(x.live_from?.kind) + ")"}`).join(", ")}`));
  }
  const head = [
    ...(c.testOnly ? ["TEST-ONLY: built from the instrument's own demonstration files for a rehearsal on a local engine; never record it on the live engine."] : []),
    `Checks the result file against its sealed derived file, the values file it ran on${c.capture ? ", its capture evidence" : ""} and the frozen pins given to the converter: every pin in every file, the derived file's sha256, each row's derived value against the sealed triple, each verdict recomputed from its two values, the outcome from the rows and failures, ${c.capture ? "CL9 and CL10 recomputed from the captured snapshot packets and second events reads, each live value recomputed from its packet" : "CL10 by the sealed view hashes, CL9 by the sealed event counts"}, the engine-change and open-set rules, time order (policy decided and frozen before the start) and the CL12 attempt. It does not re-fetch the engine or re-run the instrument, so it cannot itself show the live values were what the engine served at that minute: milestone 2's review re-runs the frozen script for that.`,
    ...(c.capture ? [] : ["Live values are as the frozen instrument's result states; CL10 is checked by its sealed view hashes; raw snapshot bodies are not saved by the instrument frozen at milestone 1."]),
    `Full hashes: instrument_sha256 ${c.pins.instrument_sha256}; values_sha256 ${c.pins.values_sha256}; rule_engine_commit ${c.pins.rule_engine_commit}; result file ${c.hashes.result}; derived file ${c.hashes.derived}; values file bytes ${c.hashes.values_file}.`,
    `Run: values decided ${c.values.decided_at}, frozen ${c.pins.frozen_at}, started ${r.started_at}, sealed ${r.sealed_at}, snapshot ${r.snapshot_read_at} to ${r.snapshot_done_at}; attempt ${r.attempt}; re-run deadline ${r.rerun_deadline_utc}. CL9 same state on ${r.snapshot_check.length} of ${r.sample.length} problems; CL10 same events on ${r.events_reread_check.length} of ${r.sample.length}; ${c.capture ? `both recomputed from capture file ${c.capture.sha256} (B3)` : "CL10 bound by the sealed view hashes (B3, option (a))"}.${r.open_set_changed !== undefined ? ` Open set changed at the snapshot: ${r.open_set_changed}.` : ""}`,
    c.ledger
      ? `Run ledger (B1): run_id ${r.run_id}; the attempt-${r.attempt} reservation and the recorded result sha256 ${c.ledger.result_sha256} (sorted-keys JSON of the result) match the result file. Ledger files (sha256): ${c.ledger.records.map((x) => `${x.name} ${x.sha256}`).join("; ")}.`.slice(0, 1000)
      : "Run ledger: none (run_id null). The instrument's demo keeps no ledger; on the real path such a result is refused (B1).",
    ...(c.ledger?.first ? [`First run (B1, NOTE 2): the re-run's predecessor is the first run the ledger recorded, INCONCLUSIVE, with the same minute, start and deadline; its values differ from the re-run's only in snapshot_minute_utc and decided_at. Its result ${c.ledger.first.result_sha256} (sorted-keys JSON; file bytes ${c.ledger.first.result_file_sha256}); its values ${c.ledger.first.values_sha256} (file bytes ${c.ledger.first.values_file_sha256}).`] : []),
    ...(escaped ? ["Engine-copied text above that spells test\\u002donly or dry\\u002drun shows its hyphen as the escape \\u002d (NOTE-5), so it is not read as this receipt's own mark; read it with the hyphen."] : []),
  ];
  const room = 12 - head.length;
  const dItems = differs.length ? pack(differs, Math.max(1, room - (others.length ? 1 : 0)), c.hashes.result, "Differs (V6): ") : [];
  const oItems = others.length ? pack(others, room - dItems.length, c.hashes.result, "Equal or out of scope (V6): ") : [];
  const limitations = [...head, ...dItems, ...oItems];
  return sealChecked({
    schema: "verifier-receipt/1.0", id, verifier_id: LIVE_STATE_REBUILD_VERIFIER.id, subject: sub, result: c.answer,
    method: { ...LIVE_STATE_REBUILD_VERIFIER.method }, scope_note: scope_note.slice(0, 1000), limitations,
    executed_at: executedAt, cost: { usd: 0, model_tokens: 0 },
  });
}

function sealChecked(body) {
  const errors = validateReceipt(body);
  if (errors.length) fail("LSR_RECEIPT", errors.join("; "));
  const r = seal(body);
  need(!validateReceipt(r).length && isIntact(r), "LSR_RECEIPT", "sealing failed");
  return r;
}
