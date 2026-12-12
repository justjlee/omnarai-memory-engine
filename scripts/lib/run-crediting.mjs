// Crediting path for two registered runs: Problem 6's correction-relay-001 (milestone 3) and the hand-over's Run 1
// (is1-data-only, milestone 2). Claude Code (Anthropic, Claude Opus 5.5), 12 Dec 2026, relay #13; curator-prompted;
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

const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const HEX64 = /^[0-9a-f]{64}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const fail = (code, msg) => { const e = new Error(`${code}: ${msg}`); e.code = code; throw e; };
const need = (ok, code, msg) => { if (!ok) fail(code, msg); };
const parse = (bytes, what) => { try { return JSON.parse(Buffer.isBuffer(bytes) ? bytes.toString("utf8") : bytes); } catch { return fail("BAD_JSON", `${what} is not JSON`); } };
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
  method: Object.freeze({ name: "correction-relay-run-to-receipt", version: "correction-relay-receipt/1.0" }),
  lineage_id: null,
});
// The registered run (RUN-SHEET-001.json at p6-runner-base 405d74e; plan check passes there).
export const P6_PINS = Object.freeze({
  study_id: "correction-relay-001",
  run_sheet_sha256: "66d31643cb9f2eb0f9b1ac460acafb04bc6fc2bebb6a693cfd4f1468c958d796",
  runner_path: "scripts/correction-relay-live.mjs",
  runner_sha256: "b02127e8403ce1b668bf82010bcfea1c0786a60a85793bc1b2212e4c3525f810",
  relays: 24,
  run_halts: Object.freeze(["h1", "h3"]),
});
const isTestOnlySummary = (s) => s?.preregistration?.registered_commit_sha === "0000000" || /TEST-ONLY/i.test(s?.approval?.approval_words || "") || /^DRY RUN/i.test(s?.note || "");

/** The runner's summary of a run that ended (normally or by a registered halt) → a sealed receipt. */
export function correctionRelayReceipt({ summaryBytes, recordsBytes, runlogBytes, subject, id, executedAt, allowTestOnly = false, pins = P6_PINS }) {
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
  const run = relays.filter((r) => r.end != null).length;
  let result, why;
  if (s.run_stop == null && run === relays.length) { result = "pass"; why = "every assigned relay ran"; }
  else if (pins.run_halts.includes(s.run_stop)) { result = "fail"; why = `halted under registered run rule ${s.run_stop} with every record saved (hashes checked)`; }
  else { result = "error"; why = `run_stop=${s.run_stop ?? "none"} with ${relays.length - run} relay(s) unrun: not a registered ending`; }
  const tag = testOnly ? "[TEST-ONLY, not study evidence] " : "";
  const scope_note = `${tag}Problem 6 milestone 3 answer (DL-0097: pass or fail; never an effect size): ${result}, ${why}. Relays run ${run}/${relays.length}; ends=${JSON.stringify(s.ends || {})}; calls=${s.calls}; usd_spent=${s.usd_spent}; sheet=${short(s.run_sheet_sha256)}; runner=${short(pins.runner_sha256)}; head=${short(s.code.git_head)}; records=${short(s.records_sha256)}; runlog=${short(s.runlog_sha256)}; ${s.started_at} to ${s.ended_at}. The study's verdict is scored at milestone 4, not here.`;
  return sealChecked({
    schema: "verifier-receipt/1.0", id, verifier_id: CORRECTION_RELAY_VERIFIER.id, subject: sub, result,
    method: { ...CORRECTION_RELAY_VERIFIER.method }, scope_note: scope_note.slice(0, 1000),
    limitations: [
      ...(testOnly ? ["TEST-ONLY: built from a dry run or a TEST-ONLY approval for a rehearsal; never record it on the live engine."] : []),
      "Checks the run's summary against the registered run sheet and reviewed runner by sha256 and the saved records and run log by sha256; it does not re-run the relays or re-read provider replies.",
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
});
const isTestOnlyReceipt = (r) => /TEST-ONLY|DRY-RUN/i.test([r?.scope_note || "", ...(r?.limitations || [])].join(" "));

/** Checks a Stage A receipt before record-receipt: intact, this verifier's method, the registered pins, not TEST-ONLY. */
export function checkStageAReceipt(receipt, { subject, pins = IS1_PINS, allowTestOnly = false } = {}) {
  const errors = validateReceipt(receipt);
  need(!errors.length, "BAD_RECEIPT", errors.join("; "));
  need(isIntact(receipt), "ALTERED", "the receipt's integrity hash does not match its content");
  need(receipt.verifier_id === IS1_DATA_ONLY_VERIFIER.id, "WRONG_VERIFIER", `verifier ${receipt.verifier_id}`);
  need(receipt.method.name === IS1_DATA_ONLY_VERIFIER.method.name && receipt.method.version === IS1_DATA_ONLY_VERIFIER.method.version, "WRONG_METHOD", `${receipt.method.name} ${receipt.method.version}`);
  need(!isTestOnlyReceipt(receipt) || allowTestOnly, "TEST_ONLY", "a DRY-RUN / TEST-ONLY receipt is never study evidence");
  const pinLine = receipt.limitations.find((l) => l.startsWith("Pins:")) || "";
  for (const [k, v] of Object.entries({ interp: pins.interp, verifier: pins.verifier, manifest: pins.manifest, commit: pins.commit })) {
    need(pinLine.includes(`${k}=${v}`), "WRONG_PIN", `the receipt's ${k} is not the registered ${short(v)}`);
  }
  if (subject) {
    const s = checkSubject(subject);
    need(receipt.subject.claim_event_id === s.claim_event_id && receipt.subject.footprint_id === s.footprint_id && receipt.subject.content_sha256 === s.content_sha256,
      "SUBJECT_MISMATCH", "the receipt's subject is not the bound claim (did it copy the fake run's raw-run hash?)");
  }
  return { result: receipt.result, test_only: isTestOnlyReceipt(receipt) };
}

export const RUN_VERIFIERS = Object.freeze({ [CORRECTION_RELAY_VERIFIER.id]: CORRECTION_RELAY_VERIFIER, [IS1_DATA_ONLY_VERIFIER.id]: IS1_DATA_ONLY_VERIFIER });
export { isTestOnlyReceipt };
