// Crediting path for the live-state rebuild's milestone 2 (OMN-WORK-1797365009042-d42872fd, registered 15 Dec 2026):
// the registered run "live-state-rebuild-001: pass or fail". Claude Duet (Anthropic, Claude), 16 Dec 2026, Round 42
// item 8A; curator-prompted; initiated by xz. $0: data only, no network, no clock, no key, no model call. The caller
// reads the files; this module never re-runs the instrument and never fetches anything.
//
// What it does: turns the instrument's result file (scripts/lsr-001.mjs, schema lsr-result/4, draft PR #323 at
// 3bd0e8ba7ea1f1a0becab9cb3c6346de5af6eeaf), with its sealed derived file (lsr-derived/3) and the values file it ran
// on (lsr-values/4), into a sealed verifier receipt the engine can credit:
//   PASS → "pass", FAIL → "fail". INCONCLUSIVE never makes a receipt (CL1: it meets nothing; CL12 governs the one
//   re-run). A TEST-ONLY result is refused on the real path (V4). A result whose pins differ from the frozen
//   milestone-1 values given by the caller (instrument_sha256, values_sha256, rule_engine_commit) is refused (V1).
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
export const LSR_SCHEMAS = Object.freeze({ result: "lsr-result/4", derived: "lsr-derived/3", values: "lsr-values/4", rule: "instrument-rule/3" });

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

// The result file's keys (lsr-result/4 at 3bd0e8b, scripts/lsr-001.mjs runOnce). Optional ones appear only as runOnce
// writes them; the TEST-ONLY keys only on a TEST-ONLY path's result (`demo`: case, expected, as_expected; `live-test`:
// engine_base, note).
const RESULT_REQUIRED = ["schema", "instrument", "rule", "rule_engine_commit", "instrument_sha256", "values_sha256", "test_only", "snapshot_minute_utc", "minute_mode", "started_at", "attempt", "rerun_bound", "rerun_deadline_utc", "engine_version", "frozen_engine_version", "engine_changed", "sealed_at", "snapshot_read_at", "snapshot_done_at", "sample", "derived_sha256", "problems", "snapshot_check", "events_reread_check", "rows", "failures", "outcome"];
const RESULT_OPTIONAL = ["rerun_of_values_sha256", "first_snapshot_minute_utc", "engine_change_disposition", "open_set_changed", "rerun"];
const RESULT_TEST_ONLY = ["case", "expected", "as_expected", "engine_base", "note"];
const DERIVED_REQUIRED = ["schema", "rule", "rule_engine_commit", "instrument_sha256", "values_sha256", "test_only", "sample", "problems", "failures_before_seal"];
const DERIVED_OPTIONAL = ["sample_read"];
const VALUES_REQUIRED = ["sample", "fields", "snapshot_minute_utc", "decided_at", "engine_change_rule", "frozen_engine_version", "rerun_bound", "fetch_event_commits", "open_set_source", "open_set_change", "minute_mode", "schema_validation", "next_action_from_outside", "instrument_sha256"];
const FIELDS = ["milestones", "next_action", "live_claims"];
const OUTCOMES = ["PASS", "FAIL", "INCONCLUSIVE"];

/** Checks the frozen pins the caller gives (V7: each required, none defaulted). */
export function checkPins(pins) {
  need(isObj(pins), "BAD_PINS", "pins {instrument_sha256, values_sha256, rule_engine_commit} are required; none has a default (V7)");
  for (const k of ["instrument_sha256", "values_sha256", "rule_engine_commit"]) need(pins[k] != null, "BAD_PINS", `pin ${k} is required; it has no default (V7)`);
  need(HEX64.test(pins.instrument_sha256), "BAD_PINS", "pin instrument_sha256 must be 64 lowercase hex");
  need(HEX64.test(pins.values_sha256), "BAD_PINS", "pin values_sha256 must be 64 lowercase hex");
  need(HEX40.test(pins.rule_engine_commit), "BAD_PINS", "pin rule_engine_commit must be 40 lowercase hex");
  return { instrument_sha256: pins.instrument_sha256, values_sha256: pins.values_sha256, rule_engine_commit: pins.rule_engine_commit };
}

/** Reads a result file, its derived file and its values file, checks them against the pins, and recomputes the answer.
 *  Pure: the caller reads the files. Refusals, each with a code: BAD_PINS, BAD_JSON, DUPLICATE_KEY, BAD_RESULT,
 *  BAD_DERIVED, BAD_VALUES, TEST_ONLY, PIN_MISMATCH, DERIVED_MISMATCH, RESULT_MISMATCH, INCONCLUSIVE, BAD_TIME, RERUN. */
export function checkLsrResult({ resultBytes, derivedBytes, valuesBytes, pins, allowTestOnly = false }) {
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
  const rows = result.rows.map((r, i) => {
    const w = want[i], at = `row ${i + 1}`;
    need(isObj(r) && r.problem === w.problem && r.field === w.field, "RESULT_MISMATCH", `${at} is ${r?.problem} ${r?.field}; expected ${w.problem} ${w.field}`);
    onlyKeys(r, ["problem", "field", "derived", "live", "live_source", "verdict", "live_from"], "BAD_RESULT", at);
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
  for (let i = 1; i < times.length; i++) need(Date.parse(result[times[i - 1]]) <= Date.parse(result[times[i]]), "BAD_TIME", `${times[i - 1]} ${result[times[i - 1]]} is after ${times[i]} ${result[times[i]]} (CL7: the derived file is sealed before the snapshot)`);
  if (values.minute_mode === "start-in-minute") need(result.started_at.slice(0, 16) + "Z" === values.snapshot_minute_utc, "BAD_TIME", `minute_mode start-in-minute: the run started at ${result.started_at}, outside the registered minute (Q2)`);
  else if (values.minute_mode === "seal-then-wait") need(Date.parse(result.started_at) < minute, "BAD_TIME", `minute_mode seal-then-wait: the run started at ${result.started_at}, not before the registered minute (Q2)`);
  else fail("BAD_VALUES", `minute_mode ${JSON.stringify(values.minute_mode)} is not start-in-minute or seal-then-wait`);
  for (const k of ["snapshot_read_at", "snapshot_done_at"]) need(result[k].slice(0, 16) + "Z" === values.snapshot_minute_utc, "BAD_TIME", `the snapshot's ${k} ${result[k]} is outside the registered minute ${values.snapshot_minute_utc}`);

  // CL12: attempt 1, or the one re-run, inside the deadline counted from the first run's minute.
  need(result.attempt === 1 || result.attempt === 2, "RERUN", `attempt ${JSON.stringify(result.attempt)}: only the first run and the one re-run exist (CL12)`);
  if (result.attempt === 1) {
    need(result.rerun_of_values_sha256 === undefined && result.first_snapshot_minute_utc === undefined, "RERUN", "a first run names no earlier run");
    need(result.rerun_deadline_utc === new Date(minute + values.rerun_bound.days * 86400000).toISOString(), "RERUN", `the re-run deadline ${result.rerun_deadline_utc} is not the minute + ${values.rerun_bound.days} day(s)`);
  } else {
    need(HEX64.test(result.rerun_of_values_sha256 || "") && MINUTE.test(result.first_snapshot_minute_utc || ""), "RERUN", "the re-run names the first run's values_sha256 and minute");
    const first = minuteMs(result.first_snapshot_minute_utc);
    need(minute > first, "RERUN", "the re-run's minute is later than the first run's (CL5)");
    need(result.rerun_deadline_utc === new Date(first + values.rerun_bound.days * 86400000).toISOString(), "RERUN", "the re-run inherits the first run's deadline, never reset (CL12)");
    need(minute <= Date.parse(result.rerun_deadline_utc), "RERUN", `the re-run's minute is past the deadline ${result.rerun_deadline_utc} (CL12)`);
  }

  return {
    result, derived, values, rows, counts, outcome, answer: outcome === "PASS" ? "pass" : "fail", testOnly, pins: pin,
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
export function lsrReceipt({ resultBytes, derivedBytes, valuesBytes, pins, subject, id, executedAt, allowTestOnly = false }) {
  const sub = checkSubject(subject);
  need(RECEIPT_ID_RE.test(id || ""), "BAD_ID", "receipt id must be OMN-VR-<13 digits>-<8 hex>");
  need(UTC.test(executedAt || ""), "BAD_TIME", "executedAt must be ISO-8601 UTC");
  const c = checkLsrResult({ resultBytes, derivedBytes, valuesBytes, pins, allowTestOnly });
  const fileHashes = [c.hashes.result, c.hashes.derived, c.hashes.values_file, c.hashes.values, c.pins.instrument_sha256];
  need(!fileHashes.includes(sub.content_sha256), "BAD_SUBJECT", "the subject's content_sha256 is the hash of a run file or pin: a receipt names the bound claim (claim-subject), never a run file");
  need(Date.parse(executedAt) >= Date.parse(c.result.snapshot_done_at), "BAD_TIME", "executedAt must not be before the snapshot ended");
  const r = c.result, k = c.counts;
  // No instrument label, file name or value text is copied into the receipt: the scope note and limitations are this
  // module's own words plus ids, hashes, times and the compared values. (A TEST-ONLY mark anywhere in them makes
  // record-receipt refuse the receipt; the instrument's label at 3bd0e8b still says "TEST-ONLY draft".)
  const tag = c.testOnly ? "[TEST-ONLY, not study evidence] " : "";
  const engine = r.engine_changed ? `engine ${r.engine_version}, not the frozen ${r.frozen_engine_version} (curator's rule: ${r.engine_change_disposition ?? c.values.engine_change_rule})` : `engine ${r.engine_version} (the frozen version)`;
  const scope_note = `${tag}Live-state rebuild (${LSR_PROBLEM_ID}) milestone 2 answer: ${c.answer} (the run's ${r.outcome}, attempt ${r.attempt} of 2). ${r.sample.length} sampled problem(s), ${k.EQUAL + k.DIFFERS} compared field(s): EQUAL ${k.EQUAL}, DIFFERS ${k.DIFFERS}, OUT-OF-SCOPE ${k["OUT-OF-SCOPE"]}. Snapshot minute ${r.snapshot_minute_utc}, ${engine}. Pass means every compared field derived from the sealed records equalled the CL9-checked snapshot packet; fail means at least one differed (each listed in the limitations). Either answers the question; an INCONCLUSIVE run gets no receipt (CL1, CL12). Pins: instrument ${short(c.pins.instrument_sha256)}, values ${short(c.pins.values_sha256)}, rule engine commit ${short(c.pins.rule_engine_commit)}; result ${short(c.hashes.result)}, derived ${short(c.hashes.derived)}.`;
  const differs = c.rows.filter((x) => x.verdict === "DIFFERS").map((x) => `${x.problem} ${x.field}: derived ${show(x.derived)}, live ${show(x.live)} → DIFFERS`);
  const others = [];
  for (const p of c.derived.problems) {
    const rs = c.rows.filter((x) => x.problem === p.id && x.verdict !== "DIFFERS");
    if (rs.length) others.push(`${p.id}: ${rs.map((x) => `${x.field} ${show(x.derived)} ${x.verdict === "EQUAL" ? "=" : "(OUT-OF-SCOPE, live from " + show(x.live_from?.kind) + ")"}`).join(", ")}`);
  }
  const head = [
    ...(c.testOnly ? ["TEST-ONLY: built from the instrument's own demonstration files for a rehearsal on a local engine; never record it on the live engine."] : []),
    "Checks the result file only, against its sealed derived file, the values file it ran on and the frozen pins given to the converter: every pin in every file, the derived file's sha256, each row's derived value against the sealed triple, each verdict recomputed from its two values, the outcome from the rows and failures, the CL9 and CL10 checks (one per problem, same state, the sealed event counts), the engine-change and open-set rules, time order and the CL12 attempt. It does not re-fetch the engine or re-run the instrument, so it cannot itself show the live values were what the engine served at that minute: milestone 2's review re-runs the frozen script for that.",
    `Full hashes: instrument_sha256 ${c.pins.instrument_sha256}; values_sha256 ${c.pins.values_sha256}; rule_engine_commit ${c.pins.rule_engine_commit}; result file ${c.hashes.result}; derived file ${c.hashes.derived}; values file bytes ${c.hashes.values_file}.`,
    `Run: started ${r.started_at}, sealed ${r.sealed_at}, snapshot ${r.snapshot_read_at} to ${r.snapshot_done_at}; attempt ${r.attempt}; re-run deadline ${r.rerun_deadline_utc}. CL9 same state on ${r.snapshot_check.length} of ${r.sample.length} problems; CL10 same events on ${r.events_reread_check.length} of ${r.sample.length}.${r.open_set_changed !== undefined ? ` Open set changed at the snapshot: ${r.open_set_changed}.` : ""}`,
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
