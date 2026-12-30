// Crediting path for three registered runs: Problem 6's correction-relay-001 (milestone 3), the hand-over's Run 1
// (is1-data-only, milestone 2) and, since 13 Dec (round 31, at the end of this file), the receipt replay run
// (receipt-replay-001, milestone 3). Claude Code (Anthropic, Claude Opus 5.5), 12 Dec 2026, relay #13; curator-prompted;
// initiated by xz. $0: data only, no I/O, no clock, no key, no model or network call.
//
// Why it exists: a problem milestone of kind answered_by_run is met only by a receipt from a REGISTERED verifier
// (api/_work.js receiptCheck), and before this file the curator tool could register only crux-reask and
// freshness-001. Neither registered run could have been credited, however it ended.
//
// Two traps this file guards against (both found while building it):
//   1. A receipt's subject must equal the bound claim's {claim_event_id, footprint_id, content_sha256}. The hand-over's
//      fake run puts the raw-run hash in content_sha256; a live receipt built that way is refused by the engine as
//      "receipt-subject-mismatch". Use the claim's own subject (open-work-curator.mjs claim-subject).
//   2. A "fail" receipt refutes the claim it sits on, and a refuted claim stops counting toward accepted_by_reviewers.
//      Each run's answer therefore goes on a claim of its own, never on a milestone-1 design claim.
import { createHash } from "node:crypto";
import { seal, isIntact, validateReceipt, RECEIPT_ID_RE } from "../../api/_work.js";
// KB-2 (Kimi, round 26): every scored input is parsed with a parser that REFUSES duplicate keys at every depth
// (JSON.parse keeps the last one silently). strictJSON is the registered Freshness supplement's parser, reused as is.
import { strictJSON } from "./freshness-001-sensitivity.mjs";
// Round 42 item 8A: the live-state rebuild's milestone-2 verifier lives in its own file (its sha256 is its code hash).
import { LIVE_STATE_REBUILD_VERIFIER } from "./lsr-crediting.mjs";
// Relay #41 (23 Dec 2026): withdrawn evidence's milestone-2 verifier, likewise in its own file.
import { WITHDRAWN_EVIDENCE_VERIFIER, WE_FAIL_EVENT_KIND } from "./we-crediting.mjs";
// Relay #42 (30 Dec 2026): "Unreachable endings" milestone-2 verifier, likewise in its own file.
import { UNREACHABLE_ENDINGS_VERIFIER } from "./ue-crediting.mjs";

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const HEX64 = /^[0-9a-f]{64}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const fail = (code, msg) => { const e = new Error(`${code}: ${msg}`); e.code = code; throw e; };
const need = (ok, code, msg) => { if (!ok) fail(code, msg); };
export function parseScored(bytes, what) {
  if (bytes == null) return fail("BAD_JSON", `${what} is missing`);
  try { return strictJSON(bytes, what); }
  catch (e) { return fail(/duplicate key/.test(e.message) ? "DUPLICATE_KEY" : "BAD_JSON", /duplicate key/.test(e.message) ? `${what} has a duplicate key (refused, never last-wins): ${e.message.replace(/^.*duplicate key /, "")}` : `${what} is not JSON`); }
}
const parse = parseScored;
const short = (h) => String(h || "").slice(0, 12);

function checkSubject(s) {
  need(s && /^OMN-WE-\d{13}-[0-9a-f]{8}$/.test(s.claim_event_id || "") && /^OMN-FP-\d{13}-[0-9a-f]{8}$/.test(s.footprint_id || "") && HEX64.test(s.content_sha256 || ""),
    "BAD_SUBJECT", "subject must be the bound claim's {claim_event_id, footprint_id, content_sha256}");
  return { claim_event_id: s.claim_event_id, footprint_id: s.footprint_id, content_sha256: s.content_sha256 };
}
function sealChecked(body, code) {
  const errors = validateReceipt(body);
  if (errors.length) fail(code, errors.join("; "));
  const r = seal(body);
  need(!validateReceipt(r).length && isIntact(r), code, "sealing failed");
  return r;
}

// ── Problem 6: correction-relay-001 ─────────────────────────────────────────────────────────────────────
export const CORRECTION_RELAY_VERIFIER = Object.freeze({
  id: "correction-relay-001",
  kind: "deterministic-test",
  description: "Problem 6 (OMN-WORK-1796741280284-96c523a1) milestone 3: reads the registered runner's summary.json, checks it against the registered run sheet and runner and the saved records' sha256, and answers pass (every assigned relay run) or fail (halted under a registered run halt rule with every record saved, or a started run that ended under DL-0095/DL-0100). It does not score the study (milestone 4). Claude Code (Anthropic), 12 Dec 2026; curator-prompted; initiated by xz.",
  method: Object.freeze({ name: "correction-relay-run-to-receipt", version: "correction-relay-receipt/1.1" }),
  lineage_id: null,
});
// The registered run: RUN-SHEET-001.json AS RE-PINNED for the run day (RUN-DAY §2 item 3), on branch
// p6-run-sheet-2026-12-16 at a12df1a (cut from p6-runner-base 405d74e; plan and dry-run pass there).
// 2026-12-13: this pinned the DRAFT sheet (66d31643…d796). The runner refuses a DRAFT sheet, and the re-pin that lets
// it run changes the sheet's sha256, so every real receipt would have been refused WRONG_SHEET, pass or fail (found by
// the crediting rehearsal, rehearsals/REHEARSAL-P6-CREDITING-2026-12-13.md). If the run day moves, price_date changes,
// the sheet is re-pinned again, and this pin must follow it.
export const P6_DRAFT_SHEET_SHA256 = "66d31643cb9f2eb0f9b1ac460acafb04bc6fc2bebb6a693cfd4f1468c958d796";
export const P6_PINS = Object.freeze({
  study_id: "correction-relay-001",
  run_sheet_sha256: "8a4b0daf0d4f2f1ae75e9cc0abb1ea5ef29903d2a1f15168b23053cb4979418c",
  runner_path: "scripts/correction-relay-live.mjs",
  runner_sha256: "b02127e8403ce1b668bf82010bcfea1c0786a60a85793bc1b2212e4c3525f810",
  relays: 24,
  run_halts: Object.freeze(["h1", "h3"]),
  // KB-1 (Kimi, round 26): the registered assignment (registration-r21/assignment.json, pinned by the run sheet) and
  // the runner's records schema. Completion is recomputed from the saved records against this list, never from the
  // summary's own flags.
  assignment_path: "research/open-work/correction-relay/registration-r21/assignment.json",
  assignment_sha256: "a84c305b21bc39bf0eaf93e1eb8382275f03017d75fb288e5c28a2de9672b529",
  records_schema: "correction-relay-records/0.3",
});

// KB-1: which relays ran, recomputed from the registered assignment and the saved records (records.json), and checked
// against the summary. A relay counts as run only if records.json holds exactly one record for it, with the assigned
// families, at its assigned position; the run's records must be a prefix of the assignment in position order (the
// runner stops only by not starting later relays); the summary must list every assigned relay once, in order, with the
// same ending as its record, and null for every relay with no record.
export function relaysFromRecords({ assignmentBytes, recordsBytes, summary, pins = P6_PINS }) {
  need(assignmentBytes != null && sha256(assignmentBytes) === pins.assignment_sha256, "WRONG_ASSIGNMENT", `assignment.json ${short(assignmentBytes == null ? "" : sha256(assignmentBytes))} is not the registered ${short(pins.assignment_sha256)}`);
  need(summary.registration_sha256?.["assignment.json"] === pins.assignment_sha256, "WRONG_ASSIGNMENT", "the summary's registration does not pin the registered assignment.json");
  const assigned = parse(assignmentBytes, "assignment.json").relays;
  need(Array.isArray(assigned) && assigned.length === pins.relays, "WRONG_ASSIGNMENT", `${assigned?.length} relays assigned, ${pins.relays} registered`);
  const order = [...assigned].sort((a, b) => a.position - b.position);
  const ids = order.map((a) => a.relay_id);
  need(new Set(ids).size === ids.length && ids.every((x) => typeof x === "string" && x), "WRONG_ASSIGNMENT", "assigned relay ids are not unique");
  const rec = parse(recordsBytes, "records.json");
  need(rec.schema === pins.records_schema, "BAD_RECORDS", `records schema ${rec.schema}, expected ${pins.records_schema}`);
  need(rec.run_id === pins.study_id, "BAD_RECORDS", `records are for run ${rec.run_id}`);
  need(Array.isArray(rec.relays), "BAD_RECORDS", "records.json has no relays list");
  const recIds = rec.relays.map((r) => r?.relay_id);
  need(new Set(recIds).size === recIds.length, "DUPLICATE_RELAY", `records.json holds ${recIds.length} records for ${new Set(recIds).size} distinct relays`);
  rec.relays.forEach((r, i) => {
    const a = order[i];
    need(a && r.relay_id === a.relay_id, "RECORDS_NOT_ASSIGNED", `record ${i + 1} is ${r.relay_id}; the assignment's relay at that position is ${a?.relay_id ?? "none"}`);
    need(r.first_family === a.first_family && r.final_family === a.final_family, "RECORDS_NOT_ASSIGNED", `${r.relay_id}: families ${r.first_family}/${r.final_family}, assigned ${a.first_family}/${a.final_family}`);
    need(typeof r.end === "string" && r.end, "RECORDS_NOT_ASSIGNED", `${r.relay_id}: a saved record with no ending`);
  });
  const sumRelays = Array.isArray(summary.relays) ? summary.relays : [];
  need(sumRelays.length === ids.length && sumRelays.every((r, i) => r?.relay_id === ids[i]), "SUMMARY_NOT_ASSIGNED", "the summary does not list every assigned relay once, in position order");
  sumRelays.forEach((r, i) => {
    const want = i < rec.relays.length ? rec.relays[i].end : null;
    need((r.end ?? null) === want, "SUMMARY_NOT_RECORDS", `${r.relay_id}: summary end ${r.end ?? null}, records ${want}`);
  });
  return { run: rec.relays.length, assigned: ids.length, distinct_run: new Set(recIds).size };
}
const isTestOnlySummary = (s) => s?.preregistration?.registered_commit_sha === "0000000" || /TEST-ONLY/i.test(s?.approval?.approval_words || "") || /^DRY RUN/i.test(s?.note || "");

/** The runner's summary of a run that ended (normally or by a registered halt) → a sealed receipt. */
export function correctionRelayReceipt({ summaryBytes, recordsBytes, runlogBytes, assignmentBytes, subject, id, executedAt, allowTestOnly = false, pins = P6_PINS }) {
  const sub = checkSubject(subject);
  need(RECEIPT_ID_RE.test(id || ""), "BAD_ID", "receipt id must be OMN-VR-<13 digits>-<8 hex>");
  need(UTC.test(executedAt || ""), "BAD_TIME", "executedAt must be ISO-8601 UTC");
  const s = parse(summaryBytes, "summary.json");
  need(s.schema === "correction-relay-live-summary/0.1", "BAD_SUMMARY", `unknown summary schema ${s.schema}`);
  need(s.study_id === pins.study_id, "WRONG_STUDY", `summary is for ${s.study_id}`);
  const testOnly = isTestOnlySummary(s);
  need(!testOnly || allowTestOnly, "TEST_ONLY", "a dry run or TEST-ONLY approval never produces a creditable receipt");
  need(s.run_sheet_sha256 === pins.run_sheet_sha256, "WRONG_SHEET", `run sheet ${short(s.run_sheet_sha256)} is not the registered ${short(pins.run_sheet_sha256)}`);
  need(s.code && s.code.dirty === false, "DIRTY_TREE", "the run came from a tree with uncommitted changes");
  need(s.code.files?.[pins.runner_path] === pins.runner_sha256, "WRONG_RUNNER", `runner ${short(s.code.files?.[pins.runner_path])} is not the reviewed ${short(pins.runner_sha256)}`);
  need(recordsBytes != null && sha256(recordsBytes) === s.records_sha256, "RECORDS_MISMATCH", "records.json is missing or differs from the summary's records_sha256");
  need(runlogBytes != null && sha256(runlogBytes) === s.runlog_sha256, "RUNLOG_MISMATCH", "runlog.jsonl is missing or differs from the summary's runlog_sha256");
  need(Date.parse(executedAt) >= Date.parse(s.ended_at), "BAD_TIME", "executedAt must not be before the run ended");
  const relays = Array.isArray(s.relays) ? s.relays : [];
  need(relays.length === pins.relays, "WRONG_ASSIGNMENT", `${relays.length} relays in the summary, ${pins.relays} registered`);
  const { run } = relaysFromRecords({ assignmentBytes, recordsBytes, summary: s, pins });
  let result, why;
  if (s.run_stop == null && run === relays.length) { result = "pass"; why = "every assigned relay ran (recomputed from records.json against the registered assignment)"; }
  else if (pins.run_halts.includes(s.run_stop)) { result = "fail"; why = `halted under registered run rule ${s.run_stop} with every record saved (hashes checked)`; }
  else { result = "error"; why = `run_stop=${s.run_stop ?? "none"} with ${relays.length - run} relay(s) unrun: not a registered ending`; }
  const tag = testOnly ? "[TEST-ONLY, not study evidence] " : "";
  const scope_note = `${tag}Problem 6 milestone 3 answer (DL-0097: pass or fail; never an effect size): ${result}, ${why}. Relays run ${run}/${relays.length} (distinct, from records); ends=${JSON.stringify(s.ends || {})}; calls=${s.calls}; usd_spent=${s.usd_spent}; sheet=${short(s.run_sheet_sha256)}; runner=${short(pins.runner_sha256)}; head=${short(s.code.git_head)}; records=${short(s.records_sha256)}; runlog=${short(s.runlog_sha256)}; ${s.started_at} to ${s.ended_at}. The study's verdict is scored at milestone 4, not here.`;
  return sealChecked({
    schema: "verifier-receipt/1.0", id, verifier_id: CORRECTION_RELAY_VERIFIER.id, subject: sub, result,
    method: { ...CORRECTION_RELAY_VERIFIER.method }, scope_note: scope_note.slice(0, 1000),
    limitations: [
      ...(testOnly ? ["TEST-ONLY: built from a dry run or a TEST-ONLY approval for a rehearsal; never record it on the live engine."] : []),
      "Checks the run's summary against the registered run sheet and reviewed runner by sha256 and the saved records and run log by sha256, and recomputes which relays ran from records.json against the registered assignment.json (distinct ids, assigned families, position order); it does not re-run the relays or re-read provider replies.",
      "Pass means every assigned relay ran; fail means the run halted under a registered run rule (h1 budget, h3 transport) with every record saved. Neither says whether the correction survived: that is milestone 4's scoring.",
      `Full hashes: run_sheet ${s.run_sheet_sha256}; records ${s.records_sha256}; runlog ${s.runlog_sha256}; git_head ${s.code.git_head}.`,
    ],
    executed_at: executedAt, cost: { usd: 0, model_tokens: 0 },
  }, "P6_RECEIPT");
}

/** A run that started (the ledger confirmed its reservation) and ended without a summary: DL-0095, DL-0100 → fail. */
export function correctionRelayStartedRunReceipt({ journalFiles, curatorAct, subject, id, executedAt }) {
  const sub = checkSubject(subject);
  need(RECEIPT_ID_RE.test(id || ""), "BAD_ID", "receipt id must be OMN-VR-<13 digits>-<8 hex>");
  need(UTC.test(executedAt || ""), "BAD_TIME", "executedAt must be ISO-8601 UTC");
  need(curatorAct && /^OMN-WE-\d{13}-[0-9a-f]{8}$/.test(curatorAct.event_id || "") && /DL-0095|DL-0100/.test(curatorAct.basis || ""), "NO_ACT",
    "a started run with no summary is credited only on the curator's recorded act citing DL-0095/DL-0100");
  // N2 (crediting rehearsal, 12 Dec): the journal carries no live/dry mark, but the dry run's fake network answers every
  // call with reply id c<n> or i<n>, which no provider returns. Lines that do not parse (a crash mid-write) are skipped.
  const fakeIds = String(journalFiles?.["runlog.jsonl"] ?? "").split("\n").filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((x) => x?.kind === "call" && typeof x.request_id === "string" && /^[ci]\d+$/.test(x.request_id));
  need(fakeIds.length === 0, "TEST_ONLY", `the journal's calls carry the dry run's fake-network reply ids (${fakeIds.slice(0, 3).map((x) => x.request_id).join(", ")}): a dry run never produces a creditable receipt`);
  const files = Object.entries(journalFiles || {}).map(([name, bytes]) => `${name} ${sha256(bytes)}`);
  const scope_note = `Problem 6 milestone 3 answer: fail. The run started (the ledger confirmed its reservation, DL-0095; reading DL-0100) and ended without a summary; the curator's act ${curatorAct.event_id} records it. Saved journal files: ${files.length}. The study's verdict is scored from the journal at milestone 4.`;
  return sealChecked({
    schema: "verifier-receipt/1.0", id, verifier_id: CORRECTION_RELAY_VERIFIER.id, subject: sub, result: "fail",
    method: { ...CORRECTION_RELAY_VERIFIER.method }, scope_note,
    limitations: [
      "No summary.json: the answer rests on the curator's recorded act and the ledger read it cites, not on the runner's own end record.",
      ...(files.length ? [`Journal files and sha256: ${files.join("; ")}`.slice(0, 600)] : ["No journal file was saved."]),
    ],
    executed_at: executedAt, cost: { usd: 0, model_tokens: 0 },
  }, "P6_RECEIPT");
}

// ── Hand-over Run 1: is1-data-only (the Stage A verifier writes the receipt itself) ─────────────────────
export const IS1_DATA_ONLY_VERIFIER = Object.freeze({
  id: "is1-data-only",
  kind: "deterministic-test",
  description: "Hand-over (OMN-WORK-1795552340807-e0ede0c4) Run 1, the Stage A pilot: the data-only interpreter re-runs each record's stated program on its task's 8 hidden checks and the Stage A rules decide pass, fail, inconclusive or error per the registered signing text (open-work-verifier.mjs sha256 629f6ad6…, interpreter 07b442fa…). No model judges. Registered by the curator on Claude Code's crediting build, 12 Dec 2026; curator-prompted; initiated by xz.",
  method: Object.freeze({ name: "is1-data-only-stage-a", version: "is1-data-only/2.0" }),
  lineage_id: null,
});
export const IS1_PINS = Object.freeze({
  interp: "07b442fa8bbd62f70f527b6157b8eab26ce729a73d9c927d922b0a9e74df9f0f",
  verifier: "629f6ad6c4ce8ca265baacf09915b5766bb0a1b3256d6553f334342bd8a775f3",
  manifest: "0c0d55d8bffa342d7bac15b1d182aba128dbb121558f5cbdfc28ee8e0301a71f",
  commit: "26846544a87224031ffb1c82efad0ef5994e6b08",
  run_id: "is1-handover-run1-001",
});
// The re-run signed by the curator on 13 Dec 2026 (revision 4f, DL-0116/DL-0120): same interpreter, verifier and task
// manifest; the re-run's own harness commit (HARNESS_COMMIT 7461aff) and run id (RUN_ID is1-handover-run1-002).
export const IS1_RERUN_PINS = Object.freeze({ ...IS1_PINS, commit: "7461aff8458b9b732bedfacaaf816462bd681fc7", run_id: "is1-handover-run1-002" });
// Registered Stage A runs, by run id. A receipt is checked against the pins of the run it names (its "run=" pin), and
// a run id that is not registered here is refused (WRONG_RUN): never a default.
export const IS1_REGISTERED_RUNS = Object.freeze({ [IS1_PINS.run_id]: IS1_PINS, [IS1_RERUN_PINS.run_id]: IS1_RERUN_PINS });
export function is1PinsFor(receipt) {
  const pinLine = (receipt?.limitations || []).find((l) => l.startsWith("Pins:")) || "";
  const m = /(?:^|[\s,(])run=([A-Za-z0-9_.-]+)/.exec(pinLine) || /run=([A-Za-z0-9_.-]+)/.exec(String(receipt?.scope_note || ""));
  const id = m && m[1];
  need(id && Object.prototype.hasOwnProperty.call(IS1_REGISTERED_RUNS, id), "WRONG_RUN", `the receipt names run ${id || "(none)"}, which is not a registered Stage A run`);
  return IS1_REGISTERED_RUNS[id];
}

// KB-3 (Kimi, round 26): a Stage A receipt is credited only with the run's own live call log beside it, bound to the
// raw-run bytes the receipt pins. Synthetic replies under the registered run id (test RL3) pass the verifier like real
// ones, so provenance is checked here, at the crediting boundary, not left to the operator:
//   - raw-run.json's sha256 is the receipt's "raw=" pin; its run id, harness commit and manifest are the registered ones;
//   - call-log.json carries the block only runLive writes after the run-day gate (live: plan, approval, run day,
//     registration commit), with the same run id, study, harness commit, manifest and run times as the raw run;
//   - every raw-run record is exactly one call in the log (task, arm, model), with the same text hash (API_ERROR: no
//     text), and no call came from the fake network (its responses carry id "fake").
export function bindStageACallLog({ receipt, callLogBytes, rawRunBytes, pins = IS1_PINS }) {
  need(callLogBytes != null, "NO_CALL_LOG", "a Stage A receipt is credited only with the run's live call-log.json beside it (KB-3)");
  need(rawRunBytes != null, "NO_RAW_RUN", "a Stage A receipt is credited only with the run's raw-run.json beside it (KB-3)");
  const pinLine = receipt.limitations.find((l) => l.startsWith("Pins:")) || "";
  const rawSha = sha256(rawRunBytes);
  need(pinLine.includes(`raw=${rawSha}`), "RAW_RUN_MISMATCH", `raw-run.json ${short(rawSha)} is not the raw run the receipt scored`);
  const raw = parse(rawRunBytes, "raw-run.json"), log = parse(callLogBytes, "call-log.json");
  need(raw.run_id === pins.run_id, "WRONG_RUN", `raw run ${raw.run_id} is not the registered ${pins.run_id}`);
  need(raw.harness_commit === pins.commit && raw.task_manifest_sha256 === pins.manifest, "WRONG_PIN", "the raw run's harness commit or task manifest is not the registered one");
  const L = log.live;
  need(L && typeof L === "object" && HEX64.test(L.plan_sha256 || "") && HEX64.test(L.approval_sha256 || "") && /^\d{4}-\d{2}-\d{2}$/.test(L.run_day || "") && typeof L.approved_by === "string" && L.approved_by && /^[0-9a-f]{40}$/.test(L.registration_commit || ""),
    "NOT_LIVE", "the call log has no live block (plan, approval, run day, approver, registration commit): it did not come through the run-day gate");
  const c = log.config || {};
  need(c.run_id === raw.run_id && c.study_id === raw.study_id && c.harness_commit === raw.harness_commit && log.manifest_sha256 === raw.task_manifest_sha256, "CALL_LOG_MISMATCH", "the call log's run id, study, harness commit or manifest differ from the raw run's");
  need(log.run_started_at === raw.run_started_at && log.run_completed_at === raw.run_completed_at, "CALL_LOG_MISMATCH", "the call log's run times differ from the raw run's");
  need(String(raw.run_started_at).slice(0, 10) === L.run_day, "CALL_LOG_MISMATCH", `the run started ${String(raw.run_started_at).slice(0, 10)}, the approval's run day is ${L.run_day}`);
  const calls = Array.isArray(log.calls) ? log.calls : [], recs = Array.isArray(raw.records) ? raw.records : [];
  need(calls.length === recs.length && recs.length > 0, "CALL_LOG_MISMATCH", `${calls.length} calls in the log, ${recs.length} records in the raw run`);
  need(!calls.some((k) => k?.response?.json?.id === "fake"), "FAKE_TRANSPORT", "a call in the log came from the fake network");
  const used = new Set();
  for (const r of recs) {
    const hits = calls.map((k, i) => [k, i]).filter(([k, i]) => !used.has(i) && k.task_id === r.task_id && k.arm === r.arm && k.model_id === r.model_id);
    need(hits.length === 1, "CALL_LOG_MISMATCH", `${r.model_id}/${r.arm}/${r.task_id}: ${hits.length} matching calls in the log`);
    const [k, i] = hits[0]; used.add(i);
    const want = r.raw_text_sha256 === null ? null : sha256(String(k.output ?? ""));
    need(r.raw_text_sha256 === null ? r.finish_code === "API_ERROR" : r.raw_text_sha256 === want, "CALL_LOG_MISMATCH", `${r.model_id}/${r.arm}/${r.task_id}: the raw run's text is not the call log's output`);
  }
  return { call_log_sha256: sha256(callLogBytes), raw_run_sha256: rawSha, run_day: L.run_day, plan_sha256: L.plan_sha256 };
}
const isTestOnlyReceipt = (r) => /TEST-ONLY|DRY-RUN/i.test([r?.scope_note || "", ...(r?.limitations || [])].join(" "));

/** Checks a Stage A receipt before record-receipt: intact, this verifier's method, the registered pins, not TEST-ONLY. */
export function checkStageAReceipt(receipt, { subject, pins, allowTestOnly = false, callLogBytes, rawRunBytes } = {}) {
  const errors = validateReceipt(receipt);
  need(!errors.length, "BAD_RECEIPT", errors.join("; "));
  need(isIntact(receipt), "ALTERED", "the receipt's integrity hash does not match its content");
  need(receipt.verifier_id === IS1_DATA_ONLY_VERIFIER.id, "WRONG_VERIFIER", `verifier ${receipt.verifier_id}`);
  need(receipt.method.name === IS1_DATA_ONLY_VERIFIER.method.name && receipt.method.version === IS1_DATA_ONLY_VERIFIER.method.version, "WRONG_METHOD", `${receipt.method.name} ${receipt.method.version}`);
  need(!isTestOnlyReceipt(receipt) || allowTestOnly, "TEST_ONLY", "a DRY-RUN / TEST-ONLY receipt is never study evidence");
  // The registered run this receipt names (Run 1, or the 13 Dec re-run); an unregistered run id is refused.
  if (!pins) {
    // TEST-ONLY rehearsal receipts carry made-up run ids and keep Run 1's pins (unchanged behaviour); a creditable receipt
    // must name a registered run.
    let named = null; try { named = is1PinsFor(receipt); } catch (e) { if (!(isTestOnlyReceipt(receipt) && allowTestOnly)) throw e; }
    pins = named || IS1_PINS;
  }
  const pinLine = receipt.limitations.find((l) => l.startsWith("Pins:")) || "";
  for (const [k, v] of Object.entries({ interp: pins.interp, verifier: pins.verifier, manifest: pins.manifest, commit: pins.commit })) {
    need(pinLine.includes(`${k}=${v}`), "WRONG_PIN", `the receipt's ${k} is not the registered ${short(v)}`);
  }
  if (subject) {
    const s = checkSubject(subject);
    need(receipt.subject.claim_event_id === s.claim_event_id && receipt.subject.footprint_id === s.footprint_id && receipt.subject.content_sha256 === s.content_sha256,
      "SUBJECT_MISMATCH", "the receipt's subject is not the bound claim (did it copy the fake run's raw-run hash?)");
  }
  const testOnly = isTestOnlyReceipt(receipt);
  // KB-3: a creditable (not TEST-ONLY) receipt needs the live call log bound to the raw run it scored.
  const binding = testOnly && callLogBytes == null ? null : bindStageACallLog({ receipt, callLogBytes, rawRunBytes, pins });
  return { result: receipt.result, test_only: testOnly, ...(binding ? { binding } : {}) };
}

// ── Receipt replay: receipt-replay-001 (OMN-WORK-1797116463362-bd01c71a, milestone 3) ────────────────────
// Claude Duet (Anthropic, Claude), 13 Dec 2026, round 31 item 8A; curator-prompted; initiated by xz. $0, data
// only. The replay run itself is the frozen checker (scripts/receipt-replay-check.mjs at 4d45e1f) run once per bundle;
// this code only turns the run's folder (rows.jsonl + run.json, "THE RUN FILES FORMAT" of round 31) into a sealed
// receipt the engine can credit. It never re-runs the checker and never fetches anything.
//
// checked_by, copied word for word from the problem's success contract (revision 2,
// https://engine.omnarai.org/api/open-work?id=OMN-WORK-1797116463362-bd01c71a&format=brief). The engine's verifier
// record (api/_work.js VERIFIER_KEYS) has no field for runs_where, cost or rules, so they are kept here AND written
// into the registered description, which is the only free-text field the record stores.
export const RECEIPT_REPLAY_CHECKED_BY = Object.freeze({
  verifier_id: "receipt-replay-001",
  method: "Replay checker frozen at milestone 2: for each receipt in the frozen sample, fetch its public inputs at their pins, re-run the verifier's scoring rule on the recorded run files (model outputs taken as recorded), compare the fields the frozen comparison rule names, recompute the receipt's content_sha256 from the public packet, and write one row per receipt.",
  runs_where: "data-only",
  cost_per_check_usd: 0,
  rules: "Public record only (engine public routes, the public repository at a named commit); no model or paid API call; ids, timestamps and signatures are never compared; a step that would need a paid call is taken as recorded or the row is CANNOT REPRODUCE naming the call.",
});
export const RECEIPT_REPLAY_VERIFIER = Object.freeze({
  id: "receipt-replay-001",
  kind: "deterministic-test",
  description: `Receipt replay (OMN-WORK-1797116463362-bd01c71a) milestone 3. Method: ${RECEIPT_REPLAY_CHECKED_BY.method} Rules: ${RECEIPT_REPLAY_CHECKED_BY.rules} Runs where: data-only. Cost per check: US$0. The receipt is written from the run's rows (receipt-replay-row/1) against the curator's frozen hashes (act OMN-WE-1797166544889-8af64700); pass only when every row is REPRODUCED. Claude Duet (Anthropic), 13 Dec 2026; curator-prompted; initiated by xz.`,
  method: Object.freeze({ name: "receipt-replay-run-to-receipt", version: "receipt-replay-receipt/1" }),
  lineage_id: null,
  // Not stored by the engine's registry (see above); kept on the constant so the dry run of register-verifier shows them.
  runs_where: RECEIPT_REPLAY_CHECKED_BY.runs_where,
  cost_per_check_usd: RECEIPT_REPLAY_CHECKED_BY.cost_per_check_usd,
  checked_by: Object.freeze({ method: RECEIPT_REPLAY_CHECKED_BY.method, rules: RECEIPT_REPLAY_CHECKED_BY.rules }),
});
// The curator's milestone-2 act (OMN-WE-1797166544889-8af64700, DL-0113) as amended by DL-0114's act OMN-WE-1797176201859-b9ea894b (relay #19, 9A B1):
// the rule's one key renamed back to open_values at 16ff45a, checker and sample bytes unchanged. The run reads all
// three files at 16ff45a; research/open-work/receipt-replay/freeze-DL-0114.json (PR #291) carries these pins.
export const RR_PINS = Object.freeze({
  problem_id: "OMN-WORK-1797116463362-bd01c71a",
  act_event_id: "OMN-WE-1797176201859-b9ea894b",
  act_at: "2026-12-13T15:36:41.859Z",
  checker_commit: "16ff45a50643c1ce839eb890994bca9538941166",
  checker_sha256: "a21c97792b1a7a2f3224cf4601fcba9d6d77251500062c00c098185126b96465",
  sample_sha256: "6388288d1596a37e698d8a74828d13ce5a83d50ce816f20388cb3eed3fb0d139",
  rule_sha256: "c2770dcd927783285698cfaa61a38abee9a3bf65b3bc3ca86ebf610b95214385",
});
const RR = Object.freeze({ freeze: "receipt-replay-freeze/1", run: "receipt-replay-run/1", row: "receipt-replay-row/1", checker: "receipt-replay-check/1" });
// The checker's own TEST-ONLY demonstration (scripts/fixtures/receipt-replay at 8e3387b): its rule file and verifier.
const RR_TEST_ONLY = Object.freeze({ rule_sha256: "3859cc70372fcd61be958e777b5b81514dea6b0f1bcc01f835a9514a70b6879e", verifier_id: "test-sum-001", commit: "0".repeat(40) });
const HEX40 = /^[0-9a-f]{40}$/;
const RECEIPT_ID = /^OMN-VR-\d{13}-[0-9a-f]{8}$/;
const LABELS = ["REPRODUCED", "MISMATCH", "CANNOT REPRODUCE"];
const ROW_KEYS = ["schema", "checker", "checker_sha256", "rules_sha256", "receipt_id", "repository_commit", "row", "verifier_id", "checks", "hash", "mismatch", "missing"];
const RUN_KEYS = ["schema", "sample_sha256", "rule_sha256", "checker_commit", "checker_sha256", "bundles", "rows_sha256", "started_at", "finished_at", "result"];
const FREEZE_KEYS = ["schema", "test_only", "act_event_id", "act_at", "checker_commit", "checker_sha256", "sample_sha256", "rule_sha256"];
const isObj = (o) => o !== null && typeof o === "object" && !Array.isArray(o);
const onlyKeys = (o, keys, code, what) => { need(isObj(o), code, `${what} is not an object`); for (const k of Object.keys(o)) need(keys.includes(k), code, `${what} has an unknown field ${JSON.stringify(k)}`); };
const requireKeys = (o, keys, code, what) => { for (const k of keys) need(Object.hasOwn(o, k), code, `${what} has no ${k} (every field is required; none has a default)`); };
// api/_footprints.js canonicalJSON, as the checker prints its row (scripts/receipt-replay-check.mjs canonicalJSON).
const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(",")}]` : isObj(v) ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v);
function jsonLines(bytes, what, code) {
  const text = Buffer.isBuffer(bytes) ? bytes.toString("utf8") : String(bytes);
  need(text.length > 0 && text.endsWith("\n"), code, `${what} must be one JSON object per line, each line ending in a newline`);
  const lines = text.slice(0, -1).split("\n");
  need(lines.every((l) => l.length > 0), code, `${what} has an empty line`);
  return lines;
}

/** V2: whether a check's two values are equal, recomputed from the values themselves under the frozen rule (the
 *  checker's equalUnder: a scope_note number is equal when the recomputed value, rounded to the decimals the note
 *  shows, prints the same digits; everything else is equal only as canonical JSON). The row's own flag is not trusted. */
function equalRecomputed(field, check) {
  if (!field) return check.recorded === check.recomputed && HEX64.test(check.recorded); // receipt.content_sha256
  if (field.recorded?.from === "scope_note" && field.recorded?.type === "number") {
    const d = (String(check.recorded).split(".")[1] || "").length;
    return typeof check.recomputed === "number" && check.recomputed.toFixed(d) === Number(check.recorded).toFixed(d);
  }
  return canon(check.recorded) === canon(check.recomputed);
}

/** One checker row, checked against the frozen rule and its sample line (refusal code BAD_ROW unless named). */
function checkRow(line, i, { sampleLine, rule }) {
  const row = parse(line, `rows.jsonl line ${i + 1}`); // DUPLICATE_KEY / BAD_JSON
  const at = `rows.jsonl line ${i + 1}`;
  onlyKeys(row, ROW_KEYS, "BAD_ROW", at);
  need(row.schema === RR.row, "BAD_ROW", `${at}: schema ${JSON.stringify(row.schema)}, expected ${RR.row}`);
  need(row.checker === RR.checker, "BAD_ROW", `${at}: checker ${JSON.stringify(row.checker)}, expected ${RR.checker}`);
  need(line === canon(row), "BAD_ROW", `${at} is not the line the checker prints (canonical JSON, sorted keys): rows are copied, never rewritten`);
  need(RECEIPT_ID.test(row.receipt_id || "") && HEX40.test(row.repository_commit || "") && HEX64.test(row.checker_sha256 || "") && HEX64.test(row.rules_sha256 || ""), "BAD_ROW", `${at}: receipt_id, repository_commit (40 hex), checker_sha256 and rules_sha256 are required`);
  need(LABELS.includes(row.row), "BAD_ROW", `${at}: row ${JSON.stringify(row.row)} is not one of ${LABELS.join(", ")}`);
  need(row.receipt_id === sampleLine.receipt_id, "ORDER", `${at} is receipt ${row.receipt_id}; the frozen sample's line ${i + 1} is ${sampleLine.receipt_id} (rows follow the sample's order)`);
  if (row.verifier_id !== undefined) need(row.verifier_id === sampleLine.verifier_id, "SAMPLE_MISMATCH", `${at}: verifier ${row.verifier_id}, the sample says ${sampleLine.verifier_id}`);
  if (row.hash !== undefined) {
    onlyKeys(row.hash, ["recorded", "rebuilt", "rebuilt_as"], "BAD_ROW", `${at} hash`);
    need(HEX64.test(row.hash.recorded || "") && HEX64.test(row.hash.rebuilt || "") && ["cost-absent", "cost-null", "cost-as-shown"].includes(row.hash.rebuilt_as), "BAD_ROW", `${at}: hash must be {recorded, rebuilt, rebuilt_as}`);
    need(row.hash.recorded === sampleLine.receipt_sha256, "SAMPLE_MISMATCH", `${at}: the packet's receipt hash ${short(row.hash.recorded)} is not the sample's ${short(sampleLine.receipt_sha256)}`);
  }
  if (row.row === "CANNOT REPRODUCE") {
    need(row.checks === undefined && row.mismatch === undefined, "BAD_ROW", `${at}: a CANNOT REPRODUCE row carries no checks or mismatch`);
    onlyKeys(row.missing, ["input", "looked_for"], "BAD_ROW", `${at} missing`);
    need(typeof row.missing.input === "string" && row.missing.input && Array.isArray(row.missing.looked_for) && row.missing.looked_for.length > 0 && row.missing.looked_for.every((x) => typeof x === "string" && x), "BAD_ROW", `${at}: a CANNOT REPRODUCE row must name the missing input and where it was looked for (its cause)`);
    return row;
  }
  need(row.missing === undefined, "BAD_ROW", `${at}: only a CANNOT REPRODUCE row names a missing input`);
  need(row.hash !== undefined && row.verifier_id !== undefined, "BAD_ROW", `${at}: a ${row.row} row carries the rebuilt hash and the verifier`);
  // V2/V3: the fields compared are exactly the frozen rule's fields for this verifier (and receipt profile), in order.
  const v = rule.verifiers?.[row.verifier_id];
  need(isObj(v) && Array.isArray(v.fields), "BAD_ROW", `${at}: the frozen rule has no entry for verifier ${row.verifier_id}`);
  const profile = v.profiles ? v.profiles[v.receipts?.[row.receipt_id]] : null;
  need(!v.profiles || isObj(profile), "BAD_ROW", `${at}: the frozen rule names no profile for receipt ${row.receipt_id}`);
  const fields = v.fields.filter((f) => !profile?.fields || profile.fields.includes(f.name));
  const want = ["receipt.content_sha256", ...fields.map((f) => f.name)];
  need(Array.isArray(row.checks) && row.checks.length === want.length && row.checks.every((c, k) => c?.field === want[k]), "BAD_ROW", `${at}: checks must be ${want.join(", ")} (the frozen rule's fields, in order; none skipped)`);
  row.checks.forEach((c, k) => {
    onlyKeys(c, ["equal", "field", "recomputed", "recorded"], "BAD_ROW", `${at} check ${c.field}`);
    requireKeys(c, ["equal", "field", "recomputed", "recorded"], "BAD_ROW", `${at} check ${c.field}`);
    need(c.equal === equalRecomputed(k === 0 ? null : fields[k - 1], c), "BAD_ROW", `${at}: check ${c.field} says equal=${c.equal}; recomputed from its two values it is ${!c.equal} (the row's flag is never trusted)`);
  });
  need(row.checks[0].recorded === row.hash.recorded && row.checks[0].recomputed === row.hash.rebuilt, "BAD_ROW", `${at}: the content_sha256 check differs from the row's hash`);
  const bad = row.checks.filter((c) => !c.equal).map(({ field, recorded, recomputed }) => ({ field, recorded, recomputed }));
  if (row.row === "REPRODUCED") need(!bad.length && row.mismatch === undefined, "BAD_ROW", `${at}: REPRODUCED with ${bad.length} unequal field(s)`);
  else need(bad.length > 0 && canon(row.mismatch) === canon(bad), "BAD_ROW", `${at}: a MISMATCH row's mismatch list must be exactly its unequal checks (field, recorded, recomputed), in order`);
  return row;
}

const testOnlyRun = ({ freeze, rows, sample, run }) => run?.test_only === true || freeze.test_only === true || sample.some((s) => s.test_only === true)
  || rows.some((r) => r.repository_commit === RR_TEST_ONLY.commit || r.rules_sha256 === RR_TEST_ONLY.rule_sha256 || r.verifier_id === RR_TEST_ONLY.verifier_id);

/** Reads a replay run's folder (THE RUN FILES FORMAT) and checks it against the curator's frozen hashes. Pure: the
 *  caller reads the files. `files` maps a file name in the run folder to its bytes (null or absent: not there).
 *  Refusals, each with a code: HALTED, NO_ROWS, ROW_COUNT, FREEZE_MISMATCH, BAD_FREEZE, BAD_SAMPLE, BAD_RULES, BAD_ROW,
 *  BAD_RUN, DUPLICATE_KEY, BAD_JSON, TEST_ONLY, ORDER, SAMPLE_MISMATCH, ROWS_HASH, RESULT_MISMATCH, BAD_TIME. */
export function checkReceiptReplayRun({ files, freezeBytes, sampleBytes, rulesBytes, allowTestOnly = false, pins = RR_PINS }) {
  // A halted run is not an answer (revision 2): refused before anything else is read.
  need(files?.["HALTED.json"] == null, "HALTED", "the run folder holds HALTED.json: a halted run is not an answer and gets no receipt");
  need(files?.["rows.jsonl"] != null, "NO_ROWS", "the run folder has no rows.jsonl");
  need(files?.["run.json"] != null, "BAD_RUN", "the run folder has no run.json");
  // V7: the curator's frozen values come in one required file, every field required, none defaulted.
  const freeze = parse(freezeBytes, "the --freeze file");
  onlyKeys(freeze, FREEZE_KEYS, "BAD_FREEZE", "the --freeze file");
  requireKeys(freeze, FREEZE_KEYS.filter((k) => k !== "test_only"), "BAD_FREEZE", "the --freeze file");
  need(freeze.schema === RR.freeze && /^OMN-WE-\d{13}-[0-9a-f]{8}$/.test(freeze.act_event_id) && UTC.test(freeze.act_at) && HEX40.test(freeze.checker_commit)
    && [freeze.checker_sha256, freeze.sample_sha256, freeze.rule_sha256].every((h) => HEX64.test(h)) && (freeze.test_only === undefined || freeze.test_only === true),
    "BAD_FREEZE", `the --freeze file must be ${RR.freeze} {act_event_id, act_at, checker_commit (40 hex), checker_sha256, sample_sha256, rule_sha256}`);
  // V1/V3: the frozen sample and comparison rule, bound by their sha256.
  need(sampleBytes != null && sha256(sampleBytes) === freeze.sample_sha256, "FREEZE_MISMATCH", `the --sample file ${short(sampleBytes == null ? "" : sha256(sampleBytes))} is not the frozen sample ${short(freeze.sample_sha256)}`);
  need(rulesBytes != null && sha256(rulesBytes) === freeze.rule_sha256, "FREEZE_MISMATCH", `the --rules file ${short(rulesBytes == null ? "" : sha256(rulesBytes))} is not the frozen comparison rule ${short(freeze.rule_sha256)}`);
  const sample = jsonLines(sampleBytes, "the sample", "BAD_SAMPLE").map((l, i) => {
    const s = parse(l, `sample line ${i + 1}`);
    need(isObj(s) && RECEIPT_ID.test(s.receipt_id || "") && HEX64.test(s.receipt_sha256 || "") && typeof s.verifier_id === "string" && s.verifier_id, "BAD_SAMPLE", `sample line ${i + 1} must name receipt_id, receipt_sha256 and verifier_id`);
    return s;
  });
  const rule = parse(rulesBytes, "the comparison rule");
  need(isObj(rule) && isObj(rule.verifiers), "BAD_RULES", "the comparison rule has no verifiers");
  // One row per receipt of the frozen sample, in its order.
  const rowsBytes = files["rows.jsonl"];
  const lines = jsonLines(rowsBytes, "rows.jsonl", "BAD_ROW");
  need(lines.length === sample.length, "ROW_COUNT", `rows.jsonl has ${lines.length} rows; the frozen sample has ${sample.length} receipts`);
  const rows = lines.map((l, i) => checkRow(l, i, { sampleLine: sample[i], rule }));
  const run = parse(files["run.json"], "run.json");
  // Relay #19 integration: the run script (#291) marks a TEST-ONLY run with test_only: true. Allowed only as true; it
  // makes the run TEST-ONLY (V4), never creditable.
  onlyKeys(run, [...RUN_KEYS, "test_only"], "BAD_RUN", "run.json");
  requireKeys(run, RUN_KEYS, "BAD_RUN", "run.json");
  need(run.test_only === undefined || run.test_only === true, "BAD_RUN", "run.json test_only may only be true");
  need(run.schema === RR.run, "BAD_RUN", `run.json schema ${JSON.stringify(run.schema)}, expected ${RR.run}`);
  // V4: a TEST-ONLY run (or freeze, or sample) never produces a creditable receipt.
  const testOnly = testOnlyRun({ freeze, rows, sample, run });
  need(!testOnly || allowTestOnly, "TEST_ONLY", "a TEST-ONLY run (TEST-ONLY freeze, sample, rule, verifier or all-zero commit) never produces a creditable receipt; rehearsals pass --allow-test-only");
  if (testOnly) need(freeze.test_only === true, "TEST_ONLY", "a TEST-ONLY run is written only against a TEST-ONLY freeze file (test_only: true)");
  // V1: on the real path the freeze file must be the curator's recorded act, value for value.
  else for (const k of ["act_event_id", "act_at", "checker_commit", "checker_sha256", "sample_sha256", "rule_sha256"]) need(freeze[k] === pins[k], "FREEZE_MISMATCH", `the --freeze file's ${k} ${freeze[k]} is not the curator's act's ${pins[k]}`);
  for (const k of ["sample_sha256", "rule_sha256", "checker_sha256", "checker_commit"]) need(run[k] === freeze[k], "FREEZE_MISMATCH", `run.json ${k} ${short(run[k])} is not the frozen ${short(freeze[k])}`);
  rows.forEach((r, i) => need(r.rules_sha256 === freeze.rule_sha256 && r.checker_sha256 === freeze.checker_sha256, "FREEZE_MISMATCH", `rows.jsonl line ${i + 1} was written by checker ${short(r.checker_sha256)} under rule ${short(r.rules_sha256)}, not the frozen ${short(freeze.checker_sha256)} / ${short(freeze.rule_sha256)}`));
  need(run.rows_sha256 === sha256(rowsBytes), "ROWS_HASH", `run.json rows_sha256 ${short(run.rows_sha256)} is not rows.jsonl's ${short(sha256(rowsBytes))}`);
  need(Array.isArray(run.bundles) && run.bundles.length === sample.length, "BAD_RUN", `run.json lists ${run.bundles?.length} bundles; the sample has ${sample.length} receipts`);
  run.bundles.forEach((b, i) => {
    onlyKeys(b, ["receipt_id", "manifest_sha256"], "BAD_RUN", `run.json bundle ${i + 1}`);
    need(HEX64.test(b.manifest_sha256 || ""), "BAD_RUN", `run.json bundle ${i + 1} has no manifest_sha256`);
    need(b.receipt_id === sample[i].receipt_id, "ORDER", `run.json bundle ${i + 1} is ${b.receipt_id}; the sample's line ${i + 1} is ${sample[i].receipt_id}`);
  });
  // V5: the inputs were frozen by the curator's act before the run started; the run ended after it started.
  need(UTC.test(run.started_at) && UTC.test(run.finished_at), "BAD_TIME", "run.json started_at and finished_at must be ISO-8601 UTC");
  need(Date.parse(run.started_at) >= Date.parse(freeze.act_at), "BAD_TIME", `the run started ${run.started_at}, before the curator froze its inputs at ${freeze.act_at}`);
  need(Date.parse(run.finished_at) >= Date.parse(run.started_at), "BAD_TIME", "the run finished before it started");
  // V2/V6: the answer is recomputed from the rows; run.json's own result is checked against it, never used.
  const counts = Object.fromEntries(LABELS.map((l) => [l, rows.filter((r) => r.row === l).length]));
  const result = counts.REPRODUCED === rows.length ? "pass" : "fail";
  need(["pass", "fail"].includes(run.result) && run.result === result, "RESULT_MISMATCH", `run.json says ${JSON.stringify(run.result)}; recomputed from the rows it is ${result}`);
  return { freeze, sample, run, rows, counts, result, testOnly, rows_sha256: sha256(rowsBytes),
    hashes: { "rows.jsonl": sha256(rowsBytes), "run.json": sha256(files["run.json"]), sample: sha256(sampleBytes), rules: sha256(rulesBytes), freeze: sha256(freezeBytes) } };
}

const verdict = (r, i) => {
  const head = `${i + 1}. ${r.receipt_id} (${r.verifier_id ?? "verifier not reached"}) ${r.row}`;
  if (r.row === "REPRODUCED") return `${head} → counts toward pass`;
  const cause = r.row === "MISMATCH"
    ? r.mismatch.map((m) => `${m.field} recorded ${canon(m.recorded).slice(0, 60)}, recomputed ${canon(m.recomputed).slice(0, 60)}`).join("; ")
    : `missing ${r.missing.input}; looked for ${r.missing.looked_for.join(" | ")}`;
  const line = `${head} → fail. Cause: ${cause}`;
  return line.length > 420 ? `${line.slice(0, 417)}…` : line;
};

/** The replay run → a sealed receipt for record-receipt. Subject: the bound claim (claim-subject), never a run file. */
export function receiptReplayReceipt({ files, freezeBytes, sampleBytes, rulesBytes, subject, id, executedAt, allowTestOnly = false, pins = RR_PINS }) {
  const sub = checkSubject(subject);
  need(RECEIPT_ID_RE.test(id || ""), "BAD_ID", "receipt id must be OMN-VR-<13 digits>-<8 hex>");
  need(UTC.test(executedAt || ""), "BAD_TIME", "executedAt must be ISO-8601 UTC");
  const c = checkReceiptReplayRun({ files, freezeBytes, sampleBytes, rulesBytes, allowTestOnly, pins });
  need(!Object.values(c.hashes).includes(sub.content_sha256), "BAD_SUBJECT", "the subject's content_sha256 is the hash of a run file: a receipt names the bound claim (claim-subject), never a run file");
  need(Date.parse(executedAt) >= Date.parse(c.run.finished_at), "BAD_TIME", "executedAt must not be before the run finished");
  const tag = c.testOnly ? "[TEST-ONLY, not study evidence] " : "";
  const n = c.rows.length, k = c.counts;
  const scope_note = `${tag}Receipt replay (${pins.problem_id}) milestone 3 answer: ${c.result}. ${n} rows, one per receipt of the frozen sample: REPRODUCED ${k.REPRODUCED}, MISMATCH ${k.MISMATCH}, CANNOT REPRODUCE ${k["CANNOT REPRODUCE"]}. Pass means every receipt reproduced from the public record under the frozen checker and rule; fail means at least one did not (each such row and its cause are in the limitations). Either answers the question. Frozen by ${c.freeze.act_event_id}: checker ${short(c.freeze.checker_commit)} (${short(c.freeze.checker_sha256)}), sample ${short(c.freeze.sample_sha256)}, rule ${short(c.freeze.rule_sha256)}; rows ${short(c.rows_sha256)}; run ${c.run.started_at} to ${c.run.finished_at}.`;
  // V6: every row's verdict and the result it maps to, packed into the receipt's limitations (≤ 12 items, ≤ 1000 chars).
  const chunks = [];
  for (const v of c.rows.map(verdict)) {
    const last = chunks.length - 1;
    if (last >= 0 && chunks[last].length + 3 + v.length <= 1000) chunks[last] += ` | ${v}`; else chunks.push(`Rows: ${v}`);
  }
  const bundles = `Bundle manifests (sha256, in sample order): ${c.run.bundles.map((b) => `${b.receipt_id} ${b.manifest_sha256}`).join("; ")}`;
  const limitations = [
    ...(c.testOnly ? ["TEST-ONLY: built from a hand-written TEST-ONLY run folder for a rehearsal on a local engine; never record it on the live engine."] : []),
    "Checks the run folder only: each row's form, that its compared fields are exactly the frozen rule's and each equal flag matches its two values, row order and receipt hashes against the frozen sample, and every sha256 against the curator's act. It does not re-run the checker or re-fetch any input, so it cannot itself show that a bundle came from the public record.",
    `Full hashes: checker_commit ${c.freeze.checker_commit}; checker ${c.freeze.checker_sha256}; sample ${c.freeze.sample_sha256}; rule ${c.freeze.rule_sha256}; rows.jsonl ${c.rows_sha256}; run.json ${c.hashes["run.json"]}.`,
    bundles.length > 1000 ? `${bundles.slice(0, 997)}…` : bundles,
    ...chunks,
  ];
  need(limitations.length <= 12, "TOO_MANY_ROWS", `${n} rows need ${chunks.length} verdict lines; the receipt holds 12 limitations in all`);
  return sealChecked({
    schema: "verifier-receipt/1.0", id, verifier_id: RECEIPT_REPLAY_VERIFIER.id, subject: sub, result: c.result,
    method: { ...RECEIPT_REPLAY_VERIFIER.method }, scope_note: scope_note.slice(0, 1000), limitations,
    executed_at: executedAt, cost: { usd: 0, model_tokens: 0 },
  }, "RR_RECEIPT");
}

export const RUN_VERIFIERS = Object.freeze({ [CORRECTION_RELAY_VERIFIER.id]: CORRECTION_RELAY_VERIFIER, [IS1_DATA_ONLY_VERIFIER.id]: IS1_DATA_ONLY_VERIFIER, [RECEIPT_REPLAY_VERIFIER.id]: RECEIPT_REPLAY_VERIFIER, [LIVE_STATE_REBUILD_VERIFIER.id]: LIVE_STATE_REBUILD_VERIFIER, [WITHDRAWN_EVIDENCE_VERIFIER.id]: WITHDRAWN_EVIDENCE_VERIFIER, [UNREACHABLE_ENDINGS_VERIFIER.id]: UNREACHABLE_ENDINGS_VERIFIER });
/** The event a receipt is recorded as. A fail refutes its claim (advance_refuted), except where the problem's registered
 *  text says otherwise: withdrawn evidence's WE-CL7 records a FAIL via advance_tested, so the claim stays live. */
export const receiptEventKind = (r) => (r.result !== "fail" ? "advance_tested" : r.verifier_id === WITHDRAWN_EVIDENCE_VERIFIER.id ? WE_FAIL_EVENT_KIND : "advance_refuted");
export { isTestOnlyReceipt };
