// Crediting path for host loss, milestone 2 (OMN-WORK-1797627048880-b1c4537d): the registered run "host-loss-001: pass
// or fail". Claude chat (Anthropic, Claude Opus 5.5), 20 Dec 2026, round 48 item 9A; curator-prompted; initiated by xz.
// TEST-ONLY build. $0: data only. This module reads no file, no clock, no key and no network; the caller reads the files
// and hands over their bytes (scripts/host-loss-credit.mjs, the rehearsal, the tests).
//
// What it does: turns the instrument's own receipt (host-loss-receipt/1, the stdout of `host-loss-001.mjs score`), with
// the four inputs it scored (values, file list, freeze, capture) and the capture log written beside the capture, into a
// sealed verifier receipt (verifier-receipt/1.0) that the engine can credit:
//   PASS -> "pass", FAIL -> "fail". INCONCLUSIVE never makes a receipt (the problem's M2 text: "a receipt from
//   host-loss-001 that answers it (pass or fail; inconclusive does not count)").
//
// The verifier contract (rule 13), each named where it is met below:
//   V1 every input is bound to the curator's pins (freeze, instrument, capture, capture log) by sha256;
//   V2 the instrument receipt is re-scored with the pinned instrument from the four inputs and must come back byte for
//      byte; independently, every row's outcome, the counts and the verdict are recomputed from the row's own fields and
//      the floor in the values file (no flag, count or verdict in the receipt is trusted);
//   V3 the file list (the task manifest) is bound through the freeze and the receipt's inputs;
//   V4 a TEST-ONLY input (any test_only mark, a fake-network or fixed-clock capture log, a .test host) is refused unless
//      the caller is a rehearsal (allowTestOnly), and then the receipt says TEST-ONLY in its first words;
//   V5 time order: frozen_at <= the curator's M1 act <= capture start <= captured_at < executed_at <= the attempt's
//      cutoff (final deadline for attempt 1, retry cutoff for attempt 2);
//   V6 the receipt lists every row's outcome and what it maps to, and the floor arithmetic;
//   V7 every pin is required and has no default (host-loss-crediting-pins/1);
//   V8 every JSON input goes through the instrument's strict parser (duplicate keys at any depth, __proto__, a BOM,
//      bad UTF-8 and trailing content refused), then an exact key set.
//
// Two traps it guards against, as scripts/lib/run-crediting.mjs and lsr-crediting.mjs do:
//   1. The subject is the bound milestone-2 claim's {claim_event_id, footprint_id, content_sha256}
//      (open-work-curator.mjs claim-subject); a subject that is the hash of any run file or pin is refused.
//   2. A "fail" receipt refutes the claim it sits on: the rehearsal shows what that does to milestone 2's other two
//      requirements (see research/open-work/host-loss-001/crediting/README.md).
//
// Kept in its own file so its sha256 is the converter's code hash (read by the tests, never written in here).
import { createHash } from "node:crypto";
import { seal, isIntact, validateReceipt, RECEIPT_ID_RE } from "../../api/_work.js";
// The instrument's strict parser (V8). Pure; importing it changes nothing in #370's files.
import { parseStrictJson } from "./host-loss-core.mjs";

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const HEX64 = /^[0-9a-f]{64}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const WE_ID = /^OMN-WE-\d{13}-[0-9a-f]{8}$/;
const FP_ID = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
const fail = (code, msg) => { const e = new Error(`${code}: ${msg}`); e.code = code; throw e; };
const need = (ok, code, msg) => { if (!ok) fail(code, msg); };
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isStr = (v) => typeof v === "string" && v.trim().length > 0;
const isNat = (v) => Number.isSafeInteger(v) && v >= 0;
const isPos = (v) => Number.isSafeInteger(v) && v > 0;
const isUtc = (v) => typeof v === "string" && UTC.test(v) && !Number.isNaN(Date.parse(v)) && new Date(Date.parse(v)).toISOString().slice(0, 19) === v.slice(0, 19);
const t = (v) => Date.parse(v);
const short = (h) => String(h || "").slice(0, 12);
const exactKeys = (o, required, optional, code, what) => {
  need(isObj(o), code, `${what} must be an object`);
  const extra = Object.keys(o).filter((k) => !required.includes(k) && !optional.includes(k));
  need(!extra.length, code, `${what} carries unknown key(s) ${extra.join(", ")}`);
  const miss = required.filter((k) => !Object.hasOwn(o, k));
  need(!miss.length, code, `${what} lacks ${miss.join(", ")}`);
};

function parse(bytes, what) {
  need(bytes != null, "MISSING_INPUT", `${what} is required (no default)`);
  try { return parseStrictJson(typeof bytes === "string" ? Buffer.from(bytes, "utf8") : bytes, what); }
  catch (e) { return fail(e.code === "DUPLICATE_KEY" ? "DUPLICATE_KEY" : "BAD_JSON", `${what}: ${e.detail || e.message}`); }
}

export const HOST_LOSS_PROBLEM_ID = "OMN-WORK-1797627048880-b1c4537d";
export const HOST_LOSS_SCHEMAS = Object.freeze({ receipt: "host-loss-receipt/1", values: "host-loss-values/1", files: "host-loss-files/1", freeze: "host-loss-freeze/1", capture: "host-loss-capture/1", log: "host-loss-capture-log/1", pins: "host-loss-crediting-pins/1" });
export const HOST_LOSS_VERIFIER = Object.freeze({
  id: "host-loss-001",
  kind: "deterministic-test",
  description: `Host loss (${HOST_LOSS_PROBLEM_ID}) milestone 2: reads the instrument's receipt (host-loss-receipt/1) with the four inputs it scored and the capture log, binds each by sha256 to the curator's pins (the milestone-1 freeze, the frozen instrument, the capture and its log), re-scores the inputs with the pinned instrument and requires the same receipt byte for byte, recomputes every row's outcome, the counts and the verdict from the rows and the frozen floor, checks time order (freeze, the curator's milestone-1 act, capture, scoring, the attempt's cutoff), and answers pass (PASS) or fail (FAIL). INCONCLUSIVE gets no receipt. Runs where: data-only. Cost per check: US$0. Code: scripts/lib/host-loss-crediting.mjs, its sha256 recorded with the registration. Claude chat (Anthropic), 20 Dec 2026; curator-prompted; initiated by xz.`,
  method: Object.freeze({ name: "host-loss-receipt-to-receipt", version: "host-loss-credit/1" }),
  lineage_id: null,
  // Not stored by the engine's registry (api/_work.js VERIFIER_KEYS); kept on the constant so register-verifier's dry run
  // shows them, as receipt-replay-001 and live-state-rebuild-001 do.
  runs_where: "data-only",
  cost_per_check_usd: 0,
  code: Object.freeze({ path: "scripts/lib/host-loss-crediting.mjs" }),
});

// ── V7: the curator's pins, one file, every field required, none defaulted ──────────────────────────────────────────
const PIN_KEYS = ["format", "freeze_sha256", "instrument_sha256", "capture_sha256", "capture_log_sha256", "m1_act_event_id", "m1_act_at"];
export function checkPins(pinsBytes) {
  const p = parse(pinsBytes, "the pins file");
  exactKeys(p, PIN_KEYS, ["test_only"], "BAD_PINS", "the pins file");
  need(p.format === HOST_LOSS_SCHEMAS.pins, "BAD_PINS", `the pins file's format is ${JSON.stringify(p.format)}, expected ${HOST_LOSS_SCHEMAS.pins}`);
  for (const k of ["freeze_sha256", "instrument_sha256", "capture_sha256", "capture_log_sha256"]) need(typeof p[k] === "string" && HEX64.test(p[k]), "BAD_PINS", `pin ${k} must be 64 lower-case hex (required, no default)`);
  need(typeof p.m1_act_event_id === "string" && WE_ID.test(p.m1_act_event_id), "BAD_PINS", "pin m1_act_event_id must be the curator's milestone-1 act, OMN-WE-<13 digits>-<8 hex>");
  need(isUtc(p.m1_act_at), "BAD_PINS", "pin m1_act_at must be the act's time, ISO-8601 UTC");
  need(!Object.hasOwn(p, "test_only") || p.test_only === true, "BAD_PINS", "the pins file's test_only may only be true");
  return p;
}

// ── V8: the instrument receipt's exact shape (host-loss-receipt/1 as scoreRun writes it at bce07fd) ──────────────────
const VERDICTS = ["PASS", "FAIL", "INCONCLUSIVE"];
const OUTCOMES = ["RECOVERED", "LOST", "INCONCLUSIVE"];
const RECEIPT_KEYS = ["format", "test_only", "executed_at", "attempt", "inputs", "floor", "row_rule", "verdict", "reasons", "counts", "rows", "exclusions"];
const INPUT_KEYS = ["values_sha256", "file_list_sha256", "freeze_sha256", "capture_sha256", "instrument_sha256"];
const ROW_KEYS = ["file_id", "removed_group", "pin_source", "outcome", "witness", "negatives", "unresolved", "excluded"];
const NEGATIVE_WHY = ["HTTP_404", "HTTP_410", "INDEX_ABSENT", "WRONG_BYTES", "UNREADABLE_AS_CLASS"];
const UNRESOLVED_WHY = ["HTTP_5XX", "HTTP_429", "TIMEOUT", "TRUNCATED", "MISSING_REQUIRED_CAPTURE"];
function checkLookup(x, whys, at) {
  exactKeys(x, ["source_id", "url", "why"], [], "BAD_RECEIPT", at);
  need(isStr(x.source_id) && (x.url === null || isStr(x.url)) && whys.includes(x.why), "BAD_RECEIPT", `${at}: {source_id, url, why} with why one of ${whys.join(", ")}`);
  need((x.url === null) === (x.why === "MISSING_REQUIRED_CAPTURE"), "BAD_RECEIPT", `${at}: url is null exactly when the lookup is MISSING_REQUIRED_CAPTURE`);
}
export function checkReceiptShape(r) {
  exactKeys(r, RECEIPT_KEYS, [], "BAD_RECEIPT", "the instrument receipt");
  need(r.format === HOST_LOSS_SCHEMAS.receipt, "BAD_FORMAT", `the instrument receipt's format is ${JSON.stringify(r.format)}, expected ${HOST_LOSS_SCHEMAS.receipt}`);
  need(typeof r.test_only === "boolean", "BAD_RECEIPT", "test_only must be a boolean");
  need(isUtc(r.executed_at), "BAD_TIME", "executed_at must be ISO-8601 UTC");
  need(r.attempt === 1 || r.attempt === 2, "BAD_ATTEMPT", `attempt ${JSON.stringify(r.attempt)}: Field 7 allows attempt 1 and one replay, attempt 2`);
  exactKeys(r.inputs, INPUT_KEYS, [], "BAD_RECEIPT", "inputs");
  for (const k of INPUT_KEYS) need(typeof r.inputs[k] === "string" && HEX64.test(r.inputs[k]), "BAD_RECEIPT", `inputs.${k} must be 64 lower-case hex`);
  exactKeys(r.floor, ["p", "q"], [], "BAD_RECEIPT", "floor");
  need(isPos(r.floor.p) && isPos(r.floor.q), "BAD_RECEIPT", "floor p and q must be positive integers");
  need(["canonical_per_file", "each_hosting_group_per_file"].includes(r.row_rule), "BAD_RECEIPT", `row_rule ${JSON.stringify(r.row_rule)}`);
  need(VERDICTS.includes(r.verdict), "BAD_VERDICT", `verdict ${JSON.stringify(r.verdict)} is not one of ${VERDICTS.join(", ")}`);
  need(Array.isArray(r.reasons) && r.reasons.length > 0, "BAD_RECEIPT", "reasons must be a non-empty list");
  r.reasons.forEach((x, i) => { exactKeys(x, ["code", "detail"], [], "BAD_RECEIPT", `reasons[${i}]`); need(isStr(x.code) && typeof x.detail === "string", "BAD_RECEIPT", `reasons[${i}] {code, detail}`); });
  need(Array.isArray(r.rows), "BAD_RECEIPT", "rows must be a list");
  if (r.counts !== null) {
    exactKeys(r.counts, ["eligible_rows", "recovered", "lost", "inconclusive"], [], "BAD_RECEIPT", "counts");
    for (const k of Object.keys(r.counts)) need(isNat(r.counts[k]), "BAD_RECEIPT", `counts.${k} must be a non-negative integer`);
  }
  r.rows.forEach((row, i) => {
    const at = `rows[${i}]`;
    exactKeys(row, ROW_KEYS, [], "BAD_RECEIPT", at);
    need(isStr(row.file_id) && isStr(row.removed_group) && ["pre_published", "m1_original"].includes(row.pin_source), "BAD_RECEIPT", `${at}: file_id, removed_group, pin_source`);
    need(OUTCOMES.includes(row.outcome), "BAD_RECEIPT", `${at}: outcome ${JSON.stringify(row.outcome)} is not one of ${OUTCOMES.join(", ")}`);
    if (row.witness !== null) {
      exactKeys(row.witness, ["source_id", "url", "sha256"], [], "BAD_RECEIPT", `${at}.witness`);
      need(isStr(row.witness.source_id) && isStr(row.witness.url) && typeof row.witness.sha256 === "string" && HEX64.test(row.witness.sha256), "BAD_RECEIPT", `${at}.witness {source_id, url, sha256}`);
    }
    need(Array.isArray(row.negatives) && Array.isArray(row.unresolved), "BAD_RECEIPT", `${at}: negatives and unresolved are lists`);
    row.negatives.forEach((x, k) => checkLookup(x, NEGATIVE_WHY, `${at}.negatives[${k}]`));
    row.unresolved.forEach((x, k) => checkLookup(x, UNRESOLVED_WHY, `${at}.unresolved[${k}]`));
    exactKeys(row.excluded, ["touches_removed_group", "unproven"], [], "BAD_RECEIPT", `${at}.excluded`);
    need(isNat(row.excluded.touches_removed_group) && isNat(row.excluded.unproven), "BAD_RECEIPT", `${at}.excluded counts are non-negative integers`);
  });
  need(r.exclusions === null || isObj(r.exclusions), "BAD_RECEIPT", "exclusions must be an object or null");
  return r;
}

// V2 (structural half): each row's outcome from its own fields, the counts from the rows, the verdict from the counts
// and the frozen floor, with integer arithmetic (q x RECOVERED >= p x eligible rows). The receipt's own outcome,
// counts and verdict are compared with these, never used.
export function recomputeVerdict(r, values) {
  need(r.floor.p === values.floor?.p && r.floor.q === values.floor?.q, "FLOOR_MISMATCH", `the receipt's floor ${r.floor.p}/${r.floor.q} is not the frozen values' ${values.floor?.p}/${values.floor?.q}`);
  need(r.row_rule === values.row_rule, "ROW_RULE_MISMATCH", `the receipt's row_rule ${r.row_rule} is not the frozen values' ${values.row_rule}`);
  const seen = new Set();
  const counts = { eligible_rows: r.rows.length, recovered: 0, lost: 0, inconclusive: 0 };
  r.rows.forEach((row, i) => {
    const key = `${row.file_id}\u0000${row.removed_group}`;
    need(!seen.has(key), "DUPLICATE_ROW", `rows[${i}] repeats (${row.file_id}, ${row.removed_group})`);
    seen.add(key);
    const want = row.witness ? "RECOVERED" : row.unresolved.length ? "INCONCLUSIVE" : "LOST";
    need(row.outcome === want, "ROW_MISMATCH", `rows[${i}] ${row.file_id}: outcome ${row.outcome}; from its witness, negatives and unresolved lookups it is ${want}`);
    counts[want.toLowerCase()]++;
  });
  if (r.verdict === "INCONCLUSIVE") return { counts, verdict: "INCONCLUSIVE" };
  need(r.rows.length > 0, "ROW_MISMATCH", `a ${r.verdict} receipt has no rows`);
  need(r.counts !== null && Object.keys(counts).every((k) => r.counts[k] === counts[k]), "COUNTS_MISMATCH", `the receipt's counts ${JSON.stringify(r.counts)}; recomputed from the rows ${JSON.stringify(counts)}`);
  const lhs = BigInt(values.floor.q) * BigInt(counts.recovered), rhs = BigInt(values.floor.p) * BigInt(counts.eligible_rows);
  const verdict = counts.inconclusive ? "INCONCLUSIVE" : lhs >= rhs ? "PASS" : "FAIL";
  need(r.verdict === verdict, "VERDICT_MISMATCH", `the receipt says ${r.verdict}; recomputed from the rows and the floor it is ${verdict}`);
  const detail = `q*RECOVERED = ${values.floor.q}*${counts.recovered} = ${lhs} ${lhs >= rhs ? ">=" : "<"} p*eligible = ${values.floor.p}*${counts.eligible_rows} = ${rhs}`;
  need(r.reasons.length === 1 && r.reasons[0].code === "FLOOR" && r.reasons[0].detail === detail, "VERDICT_MISMATCH", `a ${verdict} receipt carries exactly one FLOOR reason, "${detail}"`);
  return { counts, verdict, lhs, rhs, detail };
}

// The capture log (host-loss-capture-log/1, written beside the capture by scripts/host-loss-capture.mjs at #375's
// a3475b9; never read by the scorer). Bound here because it is the only record of how the capture was made: on the
// real path it must say network "real" and clock "system".
const LOG_REQUIRED = ["format", "note", "capture_sha256", "inputs", "plan_place", "network", "clock", "options", "started_at", "captured_at", "copies", "requests"];
function checkLog(log, { hashes, freeze, capture }) {
  exactKeys(log, LOG_REQUIRED, ["test_only"], "BAD_LOG", "the capture log");
  need(log.format === HOST_LOSS_SCHEMAS.log, "BAD_LOG", `the capture log's format is ${JSON.stringify(log.format)}, expected ${HOST_LOSS_SCHEMAS.log}`);
  need(!Object.hasOwn(log, "test_only") || log.test_only === true, "BAD_LOG", "the capture log's test_only may only be true");
  exactKeys(log.inputs, ["values_sha256", "file_list_sha256", "freeze_sha256", "plan_sha256"], [], "BAD_LOG", "the capture log's inputs");
  need(log.capture_sha256 === hashes.capture, "LOG_NOT_BOUND", `the capture log names capture ${short(log.capture_sha256)}, not ${short(hashes.capture)}`);
  for (const [k, h] of [["values_sha256", hashes.values], ["file_list_sha256", hashes.files], ["freeze_sha256", hashes.freeze]]) need(log.inputs[k] === h, "LOG_NOT_BOUND", `the capture log's ${k} ${short(log.inputs[k])} is not the scored input's ${short(h)}`);
  need(typeof log.inputs.plan_sha256 === "string" && HEX64.test(log.inputs.plan_sha256), "BAD_LOG", "the capture log's plan_sha256 must be 64 lower-case hex");
  // N47-1 (#376): a freeze that names its plan binds the capture to that plan.
  if (Object.hasOwn(freeze, "capture_plan_sha256")) need(log.plan_place === "freeze" && log.inputs.plan_sha256 === freeze.capture_plan_sha256, "LOG_NOT_BOUND", `the freeze names plan ${short(freeze.capture_plan_sha256)}; the capture log ran plan ${short(log.inputs.plan_sha256)} from place ${log.plan_place}`);
  else need(log.plan_place === "file", "LOG_NOT_BOUND", `a freeze that names no plan is captured with plan place "file", not ${JSON.stringify(log.plan_place)}`);
  need(typeof log.network === "string" && /^(real|fake:.+)$/.test(log.network), "BAD_LOG", `the capture log's network ${JSON.stringify(log.network)}`);
  need(typeof log.clock === "string" && /^(system|fixed:.+)$/.test(log.clock), "BAD_LOG", `the capture log's clock ${JSON.stringify(log.clock)}`);
  need(isUtc(log.started_at) && isUtc(log.captured_at), "BAD_TIME", "the capture log's started_at and captured_at must be ISO-8601 UTC");
  need(log.captured_at === capture.captured_at, "LOG_NOT_BOUND", `the capture log says captured_at ${log.captured_at}; the capture says ${capture.captured_at}`);
  need(Array.isArray(log.copies) && Array.isArray(log.requests) && isObj(log.options), "BAD_LOG", "the capture log's copies and requests are lists, its options an object");
  return log;
}

const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ""; } };
const TEST_HOST = /(^|\.)test$/;
/** V4: every mark of a rehearsal, wherever it is. Each is named, so a refusal says which. */
export function testOnlyMarks({ receipt, values, files, freeze, capture, log, pins }) {
  const marks = [];
  if (receipt.test_only === true) marks.push("the instrument receipt says test_only (scored with real_path false)");
  for (const [k, o] of [["values", values], ["file list", files], ["freeze", freeze], ["capture", capture], ["capture log", log], ["pins file", pins]]) if (o?.test_only === true) marks.push(`the ${k} is marked test_only`);
  if (log.network !== "real") marks.push(`the capture log's network is ${log.network}`);
  if (log.clock !== "system") marks.push(`the capture log's clock is ${log.clock}`);
  const hosts = new Set([...Object.keys(values.origin_redirect_map?.hosts || {}), ...(capture.copies || []).flatMap((c) => [hostOf(c?.url), ...(Array.isArray(c?.redirect_chain) ? c.redirect_chain.map(hostOf) : [])])]);
  const fake = [...hosts].filter((h) => TEST_HOST.test(h)).sort();
  if (fake.length) marks.push(`fixture hosts ending in .test: ${fake.slice(0, 3).join(", ")}${fake.length > 3 ? ", …" : ""}`);
  return marks;
}

/**
 * Checks one instrument receipt and everything it depends on. Pure: the caller reads the files.
 * `instrument`: {sha256, scoreRun, canonicalJson} of the frozen instrument (scripts/lib/host-loss-crediting-instrument.mjs
 * loads it from a checkout and hashes its two files itself). Refusals, each with a code: MISSING_INPUT, BAD_JSON,
 * DUPLICATE_KEY, BAD_PINS, BAD_RECEIPT, BAD_FORMAT, BAD_VERDICT, BAD_ATTEMPT, BAD_TIME, INCONCLUSIVE, INSTRUMENT_MISMATCH,
 * INPUT_MISMATCH, WRONG_FREEZE, WRONG_CAPTURE, WRONG_CAPTURE_LOG, BAD_FREEZE, BAD_INPUT, CAPTURE_NOT_BOUND, BAD_LOG,
 * LOG_NOT_BOUND, TEST_ONLY, LATE, PREDECESSOR, FLOOR_MISMATCH, ROW_RULE_MISMATCH, DUPLICATE_ROW, ROW_MISMATCH,
 * COUNTS_MISMATCH, VERDICT_MISMATCH, WITNESS_NOT_CAPTURED, RESCORE_MISMATCH.
 */
export function checkHostLossRun({ receiptBytes, valuesBytes, filesBytes, freezeBytes, captureBytes, logBytes, predecessorBytes = null, pinsBytes, instrument, allowTestOnly = false }) {
  const pins = checkPins(pinsBytes);
  need(isObj(instrument) && typeof instrument.scoreRun === "function" && typeof instrument.canonicalJson === "function" && typeof instrument.sha256 === "string" && HEX64.test(instrument.sha256), "INSTRUMENT_MISMATCH", "the frozen instrument {sha256, scoreRun, canonicalJson} is required (load it from a checkout of the frozen commit)");
  need(instrument.sha256 === pins.instrument_sha256, "INSTRUMENT_MISMATCH", `the instrument given hashes to ${short(instrument.sha256)}; the pinned instrument is ${short(pins.instrument_sha256)}`);
  for (const [k, b] of [["values", valuesBytes], ["file list", filesBytes], ["freeze", freezeBytes], ["capture", captureBytes], ["capture log", logBytes]]) need(b != null, "MISSING_INPUT", `the ${k} is required (no default)`);
  const receipt = checkReceiptShape(parse(receiptBytes, "the instrument receipt"));
  // An INCONCLUSIVE run meets nothing (M2). It is refused before any other check, with what follows.
  need(receipt.verdict !== "INCONCLUSIVE", "INCONCLUSIVE", `the run is INCONCLUSIVE (${receipt.reasons.map((x) => x.code).join(", ")}): it answers nothing and gets no receipt. Field 7: at most one replay on unchanged pins, by the retry cutoff (attempt 2)`);
  // V1: every input by sha256, against the receipt's own inputs and the curator's pins.
  const hashes = { values: sha256(valuesBytes), files: sha256(filesBytes), freeze: sha256(freezeBytes), capture: sha256(captureBytes), log: sha256(logBytes) };
  for (const [k, h] of [["values_sha256", hashes.values], ["file_list_sha256", hashes.files], ["freeze_sha256", hashes.freeze], ["capture_sha256", hashes.capture]]) need(receipt.inputs[k] === h, "INPUT_MISMATCH", `the receipt's inputs.${k} ${short(receipt.inputs[k])} is not the given file's ${short(h)}`);
  need(receipt.inputs.instrument_sha256 === pins.instrument_sha256, "INSTRUMENT_MISMATCH", `the receipt was scored by instrument ${short(receipt.inputs.instrument_sha256)}, not the pinned ${short(pins.instrument_sha256)}`);
  need(hashes.freeze === pins.freeze_sha256, "WRONG_FREEZE", `the freeze ${short(hashes.freeze)} is not the curator's milestone-1 freeze ${short(pins.freeze_sha256)}`);
  need(hashes.capture === pins.capture_sha256, "WRONG_CAPTURE", `the capture ${short(hashes.capture)} is not the pinned capture ${short(pins.capture_sha256)}`);
  need(hashes.log === pins.capture_log_sha256, "WRONG_CAPTURE_LOG", `the capture log ${short(hashes.log)} is not the pinned log ${short(pins.capture_log_sha256)}`);
  // V3, V8: the freeze binds the values, the file list and the instrument; the capture binds the freeze.
  const values = parse(valuesBytes, "the values"), files = parse(filesBytes, "the file list"), freeze = parse(freezeBytes, "the freeze"), capture = parse(captureBytes, "the capture"), log = parse(logBytes, "the capture log");
  need(isObj(values) && values.format === HOST_LOSS_SCHEMAS.values && isObj(values.floor) && isObj(values.cutoffs), "BAD_INPUT", `the values file is not ${HOST_LOSS_SCHEMAS.values}`);
  need(isObj(files) && files.format === HOST_LOSS_SCHEMAS.files, "BAD_INPUT", `the file list is not ${HOST_LOSS_SCHEMAS.files}`);
  exactKeys(freeze, ["format", "frozen_at", "values_sha256", "file_list_sha256", "instrument_sha256"], ["test_only", "capture_plan_sha256"], "BAD_FREEZE", "the freeze");
  need(freeze.format === HOST_LOSS_SCHEMAS.freeze && isUtc(freeze.frozen_at), "BAD_FREEZE", `the freeze is not ${HOST_LOSS_SCHEMAS.freeze} with a UTC frozen_at`);
  need(freeze.values_sha256 === hashes.values && freeze.file_list_sha256 === hashes.files && freeze.instrument_sha256 === pins.instrument_sha256, "BAD_FREEZE", "the freeze does not bind these values, this file list and the pinned instrument");
  need(isObj(capture) && capture.format === HOST_LOSS_SCHEMAS.capture && Array.isArray(capture.copies) && isUtc(capture.captured_at), "BAD_INPUT", `the capture is not ${HOST_LOSS_SCHEMAS.capture}`);
  need(capture.freeze_sha256 === hashes.freeze, "CAPTURE_NOT_BOUND", `the capture names freeze ${short(capture.freeze_sha256)}, not ${short(hashes.freeze)}`);
  checkLog(log, { hashes, freeze, capture });
  // V4.
  const marks = testOnlyMarks({ receipt, values, files, freeze, capture, log, pins });
  const testOnly = marks.length > 0;
  need(!testOnly || allowTestOnly, "TEST_ONLY", `a TEST-ONLY run never produces a creditable receipt (${marks.join("; ")}); rehearsals pass --allow-test-only`);
  // V5: freeze, then the curator's act, then the capture, then the scoring, by the attempt's cutoff.
  const ct = values.cutoffs;
  need(isUtc(ct.final_deadline) && isUtc(ct.retry_cutoff), "BAD_INPUT", "the values' cutoffs need final_deadline and retry_cutoff");
  need(t(freeze.frozen_at) <= t(pins.m1_act_at), "BAD_TIME", `the freeze was written ${freeze.frozen_at}, after the curator's act ${pins.m1_act_at}`);
  need(t(pins.m1_act_at) <= t(log.started_at), "BAD_TIME", `the capture started ${log.started_at}, before the curator's milestone-1 act ${pins.m1_act_at} ("freezing … before alternate capture")`);
  need(t(log.started_at) <= t(log.captured_at), "BAD_TIME", "the capture ended before it started");
  need(t(capture.captured_at) < t(receipt.executed_at), "BAD_TIME", `scored ${receipt.executed_at}, not after the capture ${capture.captured_at}`);
  const cutoff = receipt.attempt === 1 ? ct.final_deadline : ct.retry_cutoff;
  need(t(receipt.executed_at) <= t(cutoff), "LATE", `attempt ${receipt.attempt} was scored ${receipt.executed_at}, after its cutoff ${cutoff} (${receipt.attempt === 1 ? "final deadline" : "retry cutoff"})`);
  // Field 7's one replay: attempt 2 is bound to the attempt-1 receipt of the same inputs; attempt 1 has none.
  let predecessor = null;
  if (receipt.attempt === 1) need(predecessorBytes == null, "PREDECESSOR", "attempt 1 has no predecessor; a predecessor was given");
  else {
    need(predecessorBytes != null, "PREDECESSOR", "attempt 2 (the one replay) is credited only with the attempt-1 receipt of the same pins beside it");
    const p = checkReceiptShape(parse(predecessorBytes, "the attempt-1 receipt"));
    need(p.attempt === 1, "PREDECESSOR", `the predecessor is attempt ${p.attempt}, not 1`);
    need(INPUT_KEYS.every((k) => p.inputs[k] === receipt.inputs[k]), "PREDECESSOR", "the replay's inputs are not the attempt-1 inputs (Field 7: a replay is on unchanged pins)");
    need(p.test_only === receipt.test_only, "PREDECESSOR", "the replay and its predecessor differ in test_only");
    need(t(p.executed_at) < t(receipt.executed_at), "PREDECESSOR", "the replay was scored before its predecessor");
    predecessor = { sha256: sha256(predecessorBytes), verdict: p.verdict, executed_at: p.executed_at };
  }
  // V2, structural half.
  const v = recomputeVerdict(receipt, values);
  for (const [i, row] of receipt.rows.entries()) if (row.witness) {
    const hit = capture.copies.filter((c) => isObj(c) && c.file_id === row.file_id && c.source_id === row.witness.source_id && c.url === row.witness.url && c.status === "ok");
    need(hit.length === 1, "WITNESS_NOT_CAPTURED", `rows[${i}] ${row.file_id}: its witness (${row.witness.source_id}, ${row.witness.url}) is ${hit.length} ok copies in the capture, not exactly one`);
  }
  // V2, full: re-score the inputs with the pinned instrument; the receipt must come back byte for byte.
  let rescored;
  try { rescored = instrument.canonicalJson(instrument.scoreRun({ values: valuesBytes, files: filesBytes, freeze: freezeBytes, capture: captureBytes }, { executed_at: receipt.executed_at, attempt: receipt.attempt, real_path: !receipt.test_only }, { instrument: { sha256: instrument.sha256 } })); }
  catch (e) { return fail("RESCORE_MISMATCH", `the pinned instrument refused the inputs (${e.code || ""} ${e.detail || e.message})`); }
  const given = Buffer.isBuffer(receiptBytes) ? receiptBytes.toString("utf8") : typeof receiptBytes === "string" ? receiptBytes : Buffer.from(receiptBytes).toString("utf8");
  need(rescored === given, "RESCORE_MISMATCH", `re-scoring the inputs with the pinned instrument gives ${short(sha256(rescored))}, not the receipt's ${short(sha256(given))} (byte for byte)`);
  // The answer from the recomputed verdict only: PASS -> pass, FAIL -> fail, anything else is no answer (checked again
  // here, apart from the early refusal, so no later edit can turn an INCONCLUSIVE into a fail).
  const answer = { PASS: "pass", FAIL: "fail" }[v.verdict];
  need(answer !== undefined, "INCONCLUSIVE", `recomputed from the rows the run is ${v.verdict}: it answers nothing and gets no receipt`);
  return { receipt, values, files, freeze, capture, log, pins, hashes: { ...hashes, receipt: sha256(given) }, testOnly, marks, counts: v.counts, answer, floor: v, predecessor };
}

// The receipt's own words only: ids, hashes, counts and statuses. On the real path, copied text that spells test-only or
// dry-run is written with its hyphen as \u002d, so record-receipt's TEST-ONLY check reads only this converter's mark.
const inertText = (testOnly) => (s) => (testOnly ? String(s) : String(s).replace(/(TEST|DRY)-(ONLY|RUN)/gi, (m, a, b) => `${a}\\u002d${b}`));
function rowLine(row, inert) {
  const ex = row.excluded.touches_removed_group || row.excluded.unproven ? ` [excluded: ${row.excluded.touches_removed_group} via the removed group, ${row.excluded.unproven} unproven]` : "";
  const how = row.witness ? `RECOVERED by ${inert(row.witness.source_id)} (${short(row.witness.sha256)})` : `LOST: ${row.negatives.map((n) => `${inert(n.source_id)} ${n.why}`).join(", ") || "no lookup"}`;
  return `${inert(row.file_id)} @${inert(row.removed_group)}: ${how}${ex}`;
}
function pack(lines, room, label) {
  const out = [];
  for (const l of lines) {
    const last = out.length - 1;
    if (last >= 0 && out[last].length + 3 + l.length <= 1000) out[last] += ` | ${l}`;
    else out.push(`${label}${l}`);
  }
  need(out.length <= room && out.every((x) => x.length <= 1000), "TOO_MANY_ROWS", `${lines.length} rows need ${out.length} limitation item(s); the receipt has room for ${room} (12 in all): every row's outcome must be in it (V6)`);
  return out;
}

/** The instrument's receipt -> a sealed verifier receipt for record-receipt. Subject: the bound milestone-2 claim. */
export function hostLossReceipt({ subject, id, executedAt, ...input }) {
  need(isObj(subject) && WE_ID.test(subject.claim_event_id || "") && FP_ID.test(subject.footprint_id || "") && HEX64.test(subject.content_sha256 || "") && Object.keys(subject).length === 3, "BAD_SUBJECT", "subject must be the bound claim's {claim_event_id, footprint_id, content_sha256} (open-work-curator.mjs claim-subject)");
  need(RECEIPT_ID_RE.test(id || ""), "BAD_ID", "receipt id must be OMN-VR-<13 digits>-<8 hex>");
  need(isUtc(executedAt), "BAD_TIME", "executedAt must be ISO-8601 UTC");
  const c = checkHostLossRun(input);
  const runHashes = [...Object.values(c.hashes), c.pins.instrument_sha256, ...(c.predecessor ? [c.predecessor.sha256] : [])];
  need(!runHashes.includes(subject.content_sha256), "BAD_SUBJECT", "the subject's content_sha256 is the hash of a run file or pin: a receipt names the bound claim (claim-subject), never a run file");
  need(t(executedAt) >= t(c.receipt.executed_at), "BAD_TIME", "the crediting receipt is written after the run was scored");
  const r = c.receipt, k = c.counts, inert = inertText(c.testOnly);
  const tag = c.testOnly ? "[TEST-ONLY, not study evidence] " : "";
  const scope_note = `${tag}Host loss (${HOST_LOSS_PROBLEM_ID}) milestone 2 answer: ${c.answer} (the instrument's ${r.verdict}, attempt ${r.attempt} of 2). ${k.eligible_rows} row(s) under ${r.row_rule}: RECOVERED ${k.recovered}, LOST ${k.lost}. Floor ${r.floor.p}/${r.floor.q}: ${c.floor.detail}. Pass means at least p/q of the rows were recovered byte for byte from eligible alternate captures outside each row's removed group; fail means fewer were. Either answers the question; an INCONCLUSIVE run gets no receipt. The instrument receipt was re-scored from its four inputs with the pinned instrument and came back byte for byte. Pins: freeze ${short(c.pins.freeze_sha256)} (act ${c.pins.m1_act_event_id}), instrument ${short(c.pins.instrument_sha256)}, capture ${short(c.pins.capture_sha256)}, capture log ${short(c.pins.capture_log_sha256)}; instrument receipt ${short(c.hashes.receipt)}.`;
  const head = [
    ...(c.testOnly ? [`TEST-ONLY: built from the instrument's own rehearsal fixtures for a rehearsal on a local engine; never record it on the live engine. Marks: ${c.marks.join("; ")}.`.slice(0, 1000)] : []),
    "Checks the instrument receipt against the four inputs it scored (values, file list, freeze, capture) and the capture log, each bound by sha256 to the curator's pins; re-runs the pinned instrument's scorer on those inputs and requires the same receipt byte for byte; recomputes each row's outcome from its witness, negatives and unresolved lookups, the counts, and the verdict from the frozen floor with integer arithmetic; checks each witness is one ok copy in the capture, and the time order freeze, curator's act, capture, scoring, cutoff. It does not fetch anything: whether a captured copy was really served by its source on that day rests on the capture log and its proofs, which milestone 2's reviewer re-reads.",
    `Full hashes: freeze ${c.hashes.freeze}; instrument ${c.pins.instrument_sha256}; values ${c.hashes.values}; file list ${c.hashes.files}; capture ${c.hashes.capture}; capture log ${c.hashes.log}; instrument receipt ${c.hashes.receipt}.`,
    `Times: frozen ${c.freeze.frozen_at}; curator's milestone-1 act ${c.pins.m1_act_event_id} at ${c.pins.m1_act_at}; capture ${c.log.started_at} to ${c.capture.captured_at}; scored ${r.executed_at} (attempt ${r.attempt}; cutoff ${r.attempt === 1 ? `final deadline ${c.values.cutoffs.final_deadline}` : `retry cutoff ${c.values.cutoffs.retry_cutoff}`}).${c.predecessor ? ` Replay of attempt 1 ${c.predecessor.sha256} (${c.predecessor.verdict}, scored ${c.predecessor.executed_at}) on the same inputs.` : ""}`,
  ];
  const rows = pack(r.rows.map((row) => rowLine(row, inert)), 12 - head.length, `Rows (V6), each -> ${c.answer}: `);
  return sealChecked({
    schema: "verifier-receipt/1.0", id, verifier_id: HOST_LOSS_VERIFIER.id, subject: { claim_event_id: subject.claim_event_id, footprint_id: subject.footprint_id, content_sha256: subject.content_sha256 }, result: c.answer,
    method: { ...HOST_LOSS_VERIFIER.method }, scope_note: scope_note.slice(0, 1000), limitations: [...head, ...rows],
    executed_at: executedAt, cost: { usd: 0, model_tokens: 0 },
  });
}

function sealChecked(body) {
  const errors = validateReceipt(body);
  if (errors.length) fail("HL_RECEIPT", errors.join("; "));
  const r = seal(body);
  need(!validateReceipt(r).length && isIntact(r), "HL_RECEIPT", "sealing failed");
  return r;
}
