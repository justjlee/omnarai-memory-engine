// Crediting path for Problem 6's run (correction-relay-001, M3) and hand-over Run 1 (is1-data-only, M2): the converter,
// the checks, and a rehearsal of crediting through the engine's own projection on each problem's LIVE completion block
// (PROCESS.md MILESTONE VELOCITY rule 7). Claude Code (Anthropic), 12 Dec 2026, relay #13. $0, no network.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-run-crediting.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as W from "../api/_work.js";
import { validateCompletion } from "../api/_work-completion.js";
import { CORRECTION_RELAY_VERIFIER, IS1_DATA_ONLY_VERIFIER, P6_PINS, P6_DRAFT_SHEET_SHA256, correctionRelayReceipt, correctionRelayStartedRunReceipt, checkStageAReceipt, RUN_VERIFIERS } from "./lib/run-crediting.mjs";

const FX = "scripts/fixtures/run-crediting/";
const fx = (f) => readFileSync(FX + f, "utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const RUNLOG = Buffer.from('{"event":"start"}\n');
// The registered assignment (registration-r21/assignment.json at p6-runner-base, sha256 a84c305b…, copied as a fixture).
const ASSIGNMENT = readFileSync(FX + "p6-assignment-r21.json");
const ASSIGNED = Object.fromEntries(JSON.parse(ASSIGNMENT).relays.map((a) => [a.relay_id, a]));
// records.json as the runner writes it (schema, run_id, one record per relay that ran, in position order), trimmed to
// the fields the crediting path reads (the real file is 250+ KB).
const recordsFor = (relays) => ({ schema: "correction-relay-records/0.3", run_id: "correction-relay-001",
  relays: relays.filter((r) => r.end != null).map((r) => ({ relay_id: r.relay_id, first_family: ASSIGNED[r.relay_id]?.first_family, final_family: ASSIGNED[r.relay_id]?.final_family, end: r.end })) });
let RECORDS = null; // the records.json bytes of the last summary() built
// The dry run's real summary, with its records and run log pointed at the stand-ins above.
function summary(edit = (s) => s, editRecords = (r) => r) {
  const s = edit(JSON.parse(fx("p6-dry-summary.json")));
  RECORDS = Buffer.from(JSON.stringify(editRecords(recordsFor(s.relays))) + "\n");
  s.records_sha256 = sha(RECORDS); s.runlog_sha256 = sha(RUNLOG);
  return Buffer.from(JSON.stringify(s));
}
const realRun = (s) => { s.preregistration.registered_commit_sha = "405d74ee99f81f6d6fb293f319ca1ba94d6f1c3a"; s.approval.approval_words = "Yes, run it today"; s.note = "registered run"; return s; };
const SUBJ = { claim_event_id: "OMN-WE-1797090000000-aaaaaaaa", footprint_id: "OMN-FP-1797090000000-aaaaaaaa", content_sha256: "a".repeat(64) };
const ID = "OMN-VR-1797090000001-bbbbbbbb", AT = "2026-12-16T23:00:00.000Z";
const p6 = (s, extra = {}) => correctionRelayReceipt({ summaryBytes: s, recordsBytes: RECORDS, runlogBytes: RUNLOG, assignmentBytes: ASSIGNMENT, subject: SUBJ, id: ID, executedAt: AT, ...extra });

test("[RC1] a dry run or TEST-ONLY approval never yields a creditable receipt", () => {
  assert.throws(() => p6(summary()), /TEST_ONLY/);
  const r = p6(summary(), { allowTestOnly: true });
  assert.equal(r.result, "pass");
  assert.match(r.scope_note, /^\[TEST-ONLY/);
  assert.match(r.limitations[0], /TEST-ONLY/);
});

test("[RC2] a registered run with every relay run → pass; sealed, valid, this verifier's method", () => {
  const r = p6(summary(realRun));
  assert.equal(r.result, "pass");
  assert.deepEqual(W.validateReceipt(r), []);
  assert.ok(W.isIntact(r));
  assert.equal(r.verifier_id, "correction-relay-001");
  assert.deepEqual(r.method, CORRECTION_RELAY_VERIFIER.method);
  assert.deepEqual(r.subject, SUBJ);
  assert.match(r.scope_note, /Relays run 24\/24/);
  assert.ok(r.scope_note.length <= 1000);
});

test("[RC3] halted under a registered run rule (h1, h3) with records saved → fail; any other stop → error", () => {
  for (const h of ["h1", "h3"]) {
    const r = p6(summary((s) => { realRun(s); s.run_stop = h; for (const x of s.relays.slice(10)) { x.end = null; x.cause = `unrun (${h})`; } return s; }));
    assert.equal(r.result, "fail", h);
    assert.match(r.scope_note, new RegExp(`registered run rule ${h}`));
  }
  const odd = p6(summary((s) => { realRun(s); s.run_stop = "h9"; s.relays[23].end = null; return s; }));
  assert.equal(odd.result, "error");
  // A relay unrun in the middle with no stop: the runner cannot write such records (it stops only by not starting
  // later relays), so the records are refused, not credited (KB-1, 1.1).
  assert.throws(() => p6(summary((s) => { realRun(s); s.relays[5].end = null; return s; })), /RECORDS_NOT_ASSIGNED/);
});

test("[RC4] the run must be the registered one: sheet, runner, clean tree, 24 relays, study id", () => {
  const cases = [
    [(s) => { s.run_sheet_sha256 = "0".repeat(64); }, /WRONG_SHEET/],
    // 2026-12-13: the DRAFT sheet is not the run's sheet: the runner refuses it, and the run-day re-pin changes its hash.
    [(s) => { s.run_sheet_sha256 = P6_DRAFT_SHEET_SHA256; }, /WRONG_SHEET/],
    [(s) => { s.code.files[P6_PINS.runner_path] = "1".repeat(64); }, /WRONG_RUNNER/],
    [(s) => { s.code.dirty = true; }, /DIRTY_TREE/],
    [(s) => { s.relays.pop(); }, /WRONG_ASSIGNMENT/],
    [(s) => { s.registration_sha256["assignment.json"] = "0".repeat(64); }, /WRONG_ASSIGNMENT/],
    [(s) => { s.study_id = "correction-relay-002"; }, /WRONG_STUDY/],
    [(s) => { s.schema = "x"; }, /BAD_SUMMARY/],
  ];
  for (const [edit, re] of cases) assert.throws(() => p6(summary((s) => { realRun(s); edit(s); return s; })), re);
});

test("[RC5] saved records must be the ones the summary names; the subject and time must be real", () => {
  const s = summary(realRun);
  assert.throws(() => p6(s, { recordsBytes: Buffer.from("x") }), /RECORDS_MISMATCH/);
  assert.throws(() => p6(s, { runlogBytes: null }), /RUNLOG_MISMATCH/);
  assert.throws(() => p6(s, { assignmentBytes: null }), /WRONG_ASSIGNMENT/);
  assert.throws(() => p6(s, { assignmentBytes: Buffer.from(ASSIGNMENT.toString().replace('"R01"', '"R99"')) }), /WRONG_ASSIGNMENT/);
  assert.throws(() => p6(s, { subject: { ...SUBJ, content_sha256: "short" } }), /BAD_SUBJECT/);
  assert.throws(() => p6(s, { id: "OMN-VR-1" }), /BAD_ID/);
  assert.throws(() => p6(s, { executedAt: "2026-12-12T12:00:00.000Z" }), /before the run ended/);
});

test("[RC6] a started run with no summary (DL-0095/DL-0100) → fail, only on the curator's recorded act", () => {
  assert.throws(() => correctionRelayStartedRunReceipt({ journalFiles: {}, curatorAct: null, subject: SUBJ, id: ID, executedAt: AT }), /NO_ACT/);
  const r = correctionRelayStartedRunReceipt({ journalFiles: { "records.jsonl": Buffer.from("{}\n") }, curatorAct: { event_id: "OMN-WE-1797090000002-cccccccc", basis: "DL-0095/DL-0100" }, subject: SUBJ, id: ID, executedAt: AT });
  assert.equal(r.result, "fail");
  assert.deepEqual(W.validateReceipt(r), []);
  assert.match(r.limitations[1], /records\.jsonl [0-9a-f]{64}/);
});

test("[RC6b] a started-run receipt refuses a dry run's journal (fake-network reply ids), N2 of the 12 Dec rehearsal", () => {
  const act = { event_id: "OMN-WE-1797090000002-cccccccc", basis: "DL-0095/DL-0100" };
  // The dry run's fake network answers with reply ids c<n> (OpenAI-shaped) and i<n> (Gemini-shaped); no provider does.
  const call = (rid) => JSON.stringify({ kind: "call", model_id: "m", request_id: rid, duration_ms: 1 });
  for (const rid of ["i1", "c12"]) {
    const runlog = Buffer.from(`{"kind":"event","event":"relay_start","relay_id":"R01"}\n${call(rid)}\n`);
    assert.throws(() => correctionRelayStartedRunReceipt({ journalFiles: { "records.jsonl": Buffer.from(""), "runlog.jsonl": runlog }, curatorAct: act, subject: SUBJ, id: ID, executedAt: AT }), /TEST_ONLY/);
  }
  // A live-shaped journal (provider ids, a torn last line from the crash, a withheld line, a not-sent call) still gives a fail receipt.
  const live = Buffer.from([call("chatcmpl-AbC123"), call("0b6f2c1e-9a7d-4c1b-8d1e-2f3a4b5c6d7e"), call(null),
    JSON.stringify({ kind: "withheld", journal: "runlog", line_no: 4 }), '{"kind":"call","request_id":"i'].join("\n"));
  assert.equal(correctionRelayStartedRunReceipt({ journalFiles: { "records.jsonl": Buffer.from(""), "runlog.jsonl": live }, curatorAct: act, subject: SUBJ, id: ID, executedAt: AT }).result, "fail");
  // A death before the first call leaves empty journal files (or none): still a started run.
  assert.equal(correctionRelayStartedRunReceipt({ journalFiles: { "records.jsonl": Buffer.from(""), "runlog.jsonl": Buffer.from("") }, curatorAct: act, subject: SUBJ, id: ID, executedAt: AT }).result, "fail");
});

test("[IS1] a Stage A receipt: intact, this method, the registered pins; TEST-ONLY refused; subject must be the claim", () => {
  const e2e = JSON.parse(fx("stage-a-E2E-1-receipt.json"));
  assert.throws(() => checkStageAReceipt(e2e), /TEST_ONLY/);
  assert.deepEqual(checkStageAReceipt(e2e, { allowTestOnly: true }), { result: "pass", test_only: true });
  assert.equal(checkStageAReceipt(JSON.parse(fx("stage-a-FC-IF1-receipt.json")), { allowTestOnly: true }).result, "inconclusive");
  // TRAP 1: the fake run's subject carries the raw-run hash, not a claim's content hash.
  assert.throws(() => checkStageAReceipt(e2e, { allowTestOnly: true, subject: SUBJ }), /SUBJECT_MISMATCH/);
  assert.throws(() => checkStageAReceipt({ ...e2e, result: "fail" }, { allowTestOnly: true }), /ALTERED/);
  assert.throws(() => checkStageAReceipt(e2e, { allowTestOnly: true, pins: { interp: "0".repeat(64), verifier: "", manifest: "", commit: "" } }), /WRONG_PIN/);
  assert.deepEqual(e2e.method, IS1_DATA_ONLY_VERIFIER.method, "the registration names the method the verifier writes");
});

// ── Rehearsal (rule 7): each problem's LIVE completion block, the registration the curator tool writes, the engine's
//    own projection. A run answer meets the milestone; inconclusive and a mismatched subject do not.
const PUB = { public: true, state: "admitted" };
let n = 0;
const bytes = () => Buffer.from([0, 0, 2, ++n]);
const registered = (v) => ({ ...W.seal({ schema: W.VERIFIER_SCHEMA, id: v.id, kind: v.kind, description: v.description, method: v.method, lineage_id: v.lineage_id ?? null, registered_by: { kind: "curator", id: "xz" }, registered_at: "2026-12-12T14:00:00.000Z" }), moderation: PUB });
const footprint = (id, identity, lineage, text) => ({ id, actor: { identity_declared: identity, lineage_id: lineage, model_id: null }, content: { title: text }, integrity: { content_sha256: sha(text) }, moderation: { public: true, state: "admitted", origin_disclosure: { code: "curator-prompted" } } });
function problemFrom(file, id) {
  const live = JSON.parse(fx(file));
  assert.deepEqual(validateCompletion(live.completion, live.acceptance_criteria.length), [], file);
  return { ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id, revision: 1, supersedes_revision: null, title: "rehearsal", objective: "rehearsal of the crediting path", acceptance_criteria: live.acceptance_criteria, exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: { kind: "curator", id: "xz" }, registered_at: "2026-12-12T14:00:00.000Z", completion: live.completion }), moderation: PUB };
}
let ms = 1797090100000;
const ev = (p, kind, extra = {}) => ({ ...W.seal({ schema: W.WORK_EVENT_SCHEMA, id: W.mintEventId(++ms, bytes()), problem_id: p.id, problem_revision: p.revision, kind, occurred_at: new Date(ms).toISOString(), recorded_by: { kind: "curator", id: "xz" }, ...extra }), moderation: PUB });
const subjectOf = (claim, f) => ({ claim_event_id: claim.id, footprint_id: f.id, content_sha256: f.integrity.content_sha256 });
const recorded = (p, claim, receipt) => ev(p, receipt.result === "fail" ? "advance_refuted" : "advance_tested", { claim_event_id: claim.id, receipt });

test("[RH1] Problem 6 (live revision 3): the run's pass or fail meets milestone 3; error does not; refusals named", () => {
  const P = problemFrom("problem6-r3-completion.json", "OMN-WORK-1797090000000-0000000a");
  const RUN = footprint("OMN-FP-1797090000010-dddddddd", "Claude Code (Anthropic)", "anthropic-claude", "Problem 6 registered run correction-relay-001");
  const V = registered(RUN_VERIFIERS["correction-relay-001"]);
  const derive = (evs, verifiers = [V]) => W.deriveWorkPacket({ problem: P, events: evs, publicFootprints: [RUN], verifiers });
  const M3 = 2;
  const claim = ev(P, "advance_claimed", { source: { footprint_id: RUN.id, content_sha256: RUN.integrity.content_sha256 } });
  const mk = (edit) => { const sb = summary((s) => edit(realRun(s))); return correctionRelayReceipt({ summaryBytes: sb, recordsBytes: RECORDS, runlogBytes: RUNLOG, assignmentBytes: ASSIGNMENT, subject: subjectOf(claim, RUN), id: W.mintReceiptId(++ms, bytes()), executedAt: AT }); };
  const pass = derive([claim, recorded(P, claim, mk((s) => s))]);
  assert.equal(pass.milestones[M3].met, true, "pass meets M3");
  const failed = derive([claim, recorded(P, claim, mk((s) => { s.run_stop = "h3"; for (const x of s.relays.slice(20)) x.end = null; return s; }))]);
  assert.equal(failed.milestones[M3].met, true, "a registered halt (fail) meets M3 (DL-0097)");
  assert.equal(failed.claims[0].state, "refuted", "fail refutes the RUN claim: it must never be a design claim");
  const err = derive([claim, recorded(P, claim, mk((s) => { s.run_stop = "h9"; s.relays[23].end = null; return s; }))]);
  assert.equal(err.milestones[M3].met, false, "error never answers");
  const unregistered = derive([claim, recorded(P, claim, mk((s) => s))], []);
  assert.equal(unregistered.milestones[M3].met, false, "before this build: no registered verifier, no credit");
  assert.equal(unregistered.history.at(-1).reason, "verifier-not-registered");
});

test("[RH2] Hand-over (live revision 4): Run 1's pass or fail meets milestone 2; inconclusive and the fake-run subject do not", () => {
  const P = problemFrom("handover-r4-completion.json", "OMN-WORK-1797090000000-0000000b");
  const RUN1 = footprint("OMN-FP-1797090000020-eeeeeeee", "Claude Code (Anthropic)", "anthropic-claude", "Hand-over Run 1 is1-handover-run1-001 as registered");
  const V = registered(RUN_VERIFIERS["is1-data-only"]);
  const derive = (evs) => W.deriveWorkPacket({ problem: P, events: evs, publicFootprints: [RUN1], verifiers: [V] });
  const M2 = 1;
  const claim = ev(P, "advance_claimed", { source: { footprint_id: RUN1.id, content_sha256: RUN1.integrity.content_sha256 } });
  // A live Stage A receipt as open-work-verifier.mjs writes it: same method and limitations shape, the claim as subject.
  const fake = JSON.parse(fx("stage-a-E2E-1-receipt.json"));
  const live = (result, subject = subjectOf(claim, RUN1)) => {
    const { integrity, ...body } = fake;
    return W.seal({ ...body, id: W.mintReceiptId(++ms, bytes()), subject, result, scope_note: body.scope_note.replace("[DRY-RUN TEST-ONLY] ", "").replace("IS1-HANDOVER-RUN1-FAKE-dry-run", "is1-handover-run1-001"), limitations: body.limitations.filter((l) => !/TEST-ONLY/.test(l)) });
  };
  for (const result of ["pass", "fail"]) {
    const r = live(result);
    assert.throws(() => checkStageAReceipt(r, { subject: subjectOf(claim, RUN1) }), /NO_CALL_LOG/, "KB-3: never credited without the live call log");
    assert.equal(derive([claim, recorded(P, claim, r)]).milestones[M2].met, true, result);
  }
  assert.equal(derive([claim, recorded(P, claim, live("inconclusive"))]).milestones[M2].met, false, "inconclusive never answers");
  // TRAP 1, end to end: the fake run's habit (raw-run hash as content_sha256) is refused by the engine.
  const wrong = derive([claim, recorded(P, claim, live("pass", { ...subjectOf(claim, RUN1), content_sha256: fake.subject.content_sha256 }))]);
  assert.equal(wrong.milestones[M2].met, false);
  assert.equal(wrong.history.at(-1).reason, "receipt-subject-mismatch");
});

test("[CLI] record-receipt refuses a TEST-ONLY receipt before touching any store; both verifiers are registrable", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "rc-"));
  const f = path.join(dir, "r.json");
  writeFileSync(f, fx("stage-a-E2E-1-receipt.json"));
  const r = spawnSync(process.execPath, ["scripts/open-work-curator.mjs", "record-receipt", "OMN-WORK-1795552340807-e0ede0c4", "OMN-WE-1797040000000-0d0e0a0d", f], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr + r.stdout, /TEST_ONLY/);
  for (const id of ["correction-relay-001", "is1-data-only"]) {
    const d = spawnSync(process.execPath, ["scripts/open-work-curator.mjs", "register-verifier", id], { encoding: "utf8" });
    assert.equal(d.status, 0, id);
    assert.deepEqual(JSON.parse(d.stdout.slice(d.stdout.indexOf("{"))), JSON.parse(JSON.stringify(RUN_VERIFIERS[id])));
  }
});

// ── Round 26 item KB (Kimi, Moonshot AI): three BLOCKING faults, each a regression test that fails on 1de252c and
//    passes on the fixed head. Claude Code (Anthropic), 12 Dec 2026, relay #14.
test("[KB-F1] one relay credited 24 times is refused: completion is recomputed from records.json against the registered assignment", () => {
  // Kimi's exact fault: summary.relays = 24 copies of R01, every other field kept.
  const r01x24 = (s) => { realRun(s); s.relays = Array.from({ length: 24 }, () => structuredClone(s.relays[0])); return s; };
  assert.throws(() => p6(summary(r01x24)), /DUPLICATE_RELAY|SUMMARY_NOT_ASSIGNED/);
  // An honest summary over records that hold R01 24 times.
  assert.throws(() => p6(summary(realRun, (rec) => ({ ...rec, relays: rec.relays.map(() => ({ ...rec.relays[0] })) }))), /DUPLICATE_RELAY/);
  // Records with the wrong families for a relay, or out of the assignment's order.
  assert.throws(() => p6(summary(realRun, (rec) => { rec.relays[3].final_family = rec.relays[3].first_family; return rec; })), /RECORDS_NOT_ASSIGNED/);
  assert.throws(() => p6(summary(realRun, (rec) => { [rec.relays[0], rec.relays[1]] = [rec.relays[1], rec.relays[0]]; return rec; })), /RECORDS_NOT_ASSIGNED/);
  // The summary says completed where the saved record says halted.
  assert.throws(() => p6(summary(realRun, (rec) => { rec.relays[7].end = "halted"; return rec; })), /SUMMARY_NOT_RECORDS/);
  // A summary claiming 24 run over records holding 20 (and no stop): refused.
  assert.throws(() => p6(summary(realRun, (rec) => ({ ...rec, relays: rec.relays.slice(0, 20) }))), /SUMMARY_NOT_RECORDS/);
  // The honest run still passes, with the count taken from the records.
  assert.match(p6(summary(realRun)).scope_note, /Relays run 24\/24 \(distinct, from records\)/);
});

test("[KB-F2] duplicate-key JSON is refused for every scored input (never last-wins)", () => {
  // Kimi's KB-F2a: "study_id":"wrong-study","study_id":"correction-relay-001" in the P6 summary.
  const s = summary(realRun).toString().replace('"study_id":"correction-relay-001"', '"study_id":"wrong-study","study_id":"correction-relay-001"');
  assert.throws(() => p6(Buffer.from(s)), /DUPLICATE_KEY/);
  // The same in records.json (hash recomputed so only the duplicate is wrong).
  const sb = summary(realRun);
  const rec = Buffer.from(RECORDS.toString().replace('"run_id":"correction-relay-001"', '"run_id":"x","run_id":"correction-relay-001"'));
  const s2 = JSON.parse(sb); s2.records_sha256 = sha(rec);
  assert.throws(() => p6(Buffer.from(JSON.stringify(s2)), { recordsBytes: rec }), /DUPLICATE_KEY/);
  // A receipt with a duplicate key is refused by record-receipt before any store is touched.
  const dir = mkdtempSync(path.join(tmpdir(), "rc-dup-"));
  const f = path.join(dir, "r.json");
  writeFileSync(f, fx("stage-a-E2E-1-receipt.json").replace('"result":"pass"', '"result":"fail","result":"pass"'));
  const r = spawnSync(process.execPath, ["scripts/open-work-curator.mjs", "record-receipt", "OMN-WORK-1795552340807-e0ede0c4", "OMN-WE-1797040000000-0d0e0a0d", f], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr + r.stdout, /DUPLICATE_KEY/);
});

// A creditable (not TEST-ONLY) Stage A receipt over a raw run under the REGISTERED run id, built from the fake run's
// committed call log (synthetic replies): exactly the shape of Kimi's KB-3 (test RL3 at #254).
function stageA({ live = true, editLog = (l) => l, editRaw = (r) => r } = {}) {
  const raw = editRaw(JSON.parse(fx("stage-a-E2E-1-raw-run.json")));
  raw.run_id = "is1-handover-run1-001";
  const rawBytes = Buffer.from(JSON.stringify(raw));
  let log = JSON.parse(fx("stage-a-E2E-1-call-log.json"));
  log.config = { ...log.config, run_id: raw.run_id, study_id: raw.study_id };
  if (live) {
    for (const c of log.calls) c.response.json.id = `resp-${c.seq}`;
    log.live = { version: "test", plan_sha256: "1".repeat(64), approval_sha256: "2".repeat(64), run_day: raw.run_started_at.slice(0, 10), approved_by: "xz", registration_commit: "3".repeat(40) };
  }
  log = editLog(log);
  const fake = JSON.parse(fx("stage-a-E2E-1-receipt.json"));
  const { integrity, ...body } = fake;
  const receipt = W.seal({ ...body, subject: SUBJ, scope_note: body.scope_note.replace("[DRY-RUN TEST-ONLY] ", "").replace("IS1-HANDOVER-RUN1-FAKE-dry-run", raw.run_id),
    limitations: body.limitations.filter((l) => !/TEST-ONLY/.test(l)).map((l) => l.replace(/raw=[0-9a-f]{64}/, `raw=${sha(rawBytes)}`)) });
  return { receipt, rawRunBytes: rawBytes, callLogBytes: Buffer.from(JSON.stringify(log)) };
}

test("[KB-F3] a creditable Stage A receipt needs the run's live call log, bound to the raw run it scored", () => {
  const ok = stageA();
  const chk = (x, extra = {}) => checkStageAReceipt(x.receipt, { subject: SUBJ, callLogBytes: x.callLogBytes, rawRunBytes: x.rawRunBytes, ...extra });
  // Kimi's chain: the receipt alone (no call log) used to return {result: "pass", test_only: false}.
  assert.throws(() => checkStageAReceipt(ok.receipt, { subject: SUBJ }), /NO_CALL_LOG/);
  assert.throws(() => chk(ok, { rawRunBytes: undefined }), /NO_RAW_RUN/);
  // The committed fake run's call log never went through the run-day gate: no live block.
  assert.throws(() => chk(stageA({ live: false })), /NOT_LIVE/);
  // A live block pasted onto fake-network replies is still refused.
  assert.throws(() => chk(stageA({ editLog: (l) => { l.calls[4].response.json.id = "fake"; return l; } })), /FAKE_TRANSPORT/);
  // One reply changed after the run: the raw run's text is not the call log's output.
  assert.throws(() => chk(stageA({ editLog: (l) => { l.calls[2].output += " "; return l; } })), /CALL_LOG_MISMATCH/);
  // A call missing from the log, or the log from another day than the approval.
  assert.throws(() => chk(stageA({ editLog: (l) => { l.calls.pop(); return l; } })), /CALL_LOG_MISMATCH/);
  assert.throws(() => chk(stageA({ editLog: (l) => { l.live.run_day = "2026-12-31"; return l; } })), /CALL_LOG_MISMATCH/);
  // A raw run other than the one the receipt scored.
  assert.throws(() => chk({ ...ok, rawRunBytes: Buffer.from(ok.rawRunBytes.toString() + " ") }), /RAW_RUN_MISMATCH/);
  // Bound: the result stands and the binding names both files' sha256.
  const b = chk(ok);
  assert.equal(b.result, "pass");
  assert.equal(b.test_only, false);
  assert.equal(b.binding.raw_run_sha256, sha(ok.rawRunBytes));
  assert.equal(b.binding.call_log_sha256, sha(ok.callLogBytes));
  // TEST-ONLY receipts (rehearsals) are unchanged: no call log needed, never creditable.
  assert.deepEqual(checkStageAReceipt(JSON.parse(fx("stage-a-E2E-1-receipt.json")), { allowTestOnly: true }), { result: "pass", test_only: true });
});

test("[RC9] the pin is the run-day sheet (re-pinned, not DRAFT), and the git object at a12df1a hashes to it when present", async () => {
  assert.notEqual(P6_PINS.run_sheet_sha256, P6_DRAFT_SHEET_SHA256);
  const { execFileSync } = await import("node:child_process");
  const { createHash } = await import("node:crypto");
  let bytes = null;
  try { bytes = execFileSync("git", ["show", "a12df1a:research/open-work/correction-relay/live/RUN-SHEET-001.json"], { stdio: ["ignore", "pipe", "ignore"] }); } catch { /* branch not fetched here */ }
  if (!bytes) return; // CI without the run-sheet branch: the constant check above still runs
  assert.equal(createHash("sha256").update(bytes).digest("hex"), P6_PINS.run_sheet_sha256);
  const sheet = JSON.parse(bytes.toString("utf8"));
  assert.ok(!/DRAFT/.test(sheet.status), "the runner refuses a DRAFT sheet");
  assert.equal(sheet.price_date, "2026-12-16");
});

test("[IS1-RERUN] the 13 Dec re-run (is1-handover-run1-002, harness 7461aff) is a registered run; an unregistered run id is refused on the real path", async () => {
  const m = await import("./lib/run-crediting.mjs");
  const mk = (run, commit) => ({ limitations: [`Pins: interp=${m.IS1_PINS.interp} verifier=${m.IS1_PINS.verifier} manifest=${m.IS1_PINS.manifest} commit=${commit}`], scope_note: `IS1 Stage A (is1-data-only/2.0, run=${run}, interp=x)` });
  assert.equal(m.is1PinsFor(mk("is1-handover-run1-002", m.IS1_RERUN_PINS.commit)).commit, "7461aff8458b9b732bedfacaaf816462bd681fc7");
  assert.equal(m.is1PinsFor(mk("is1-handover-run1-001", m.IS1_PINS.commit)).commit, m.IS1_PINS.commit);
  assert.throws(() => m.is1PinsFor(mk("is1-handover-run1-003", m.IS1_PINS.commit)), /WRONG_RUN/);
  assert.throws(() => m.is1PinsFor({ limitations: [], scope_note: "" }), /WRONG_RUN/);
});
