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
import { CORRECTION_RELAY_VERIFIER, IS1_DATA_ONLY_VERIFIER, P6_PINS, correctionRelayReceipt, correctionRelayStartedRunReceipt, checkStageAReceipt, RUN_VERIFIERS } from "./lib/run-crediting.mjs";

const FX = "scripts/fixtures/run-crediting/";
const fx = (f) => readFileSync(FX + f, "utf8");
const sha = (b) => createHash("sha256").update(b).digest("hex");
const RECORDS = Buffer.from('{"schema":"records","relays":[]}\n'), RUNLOG = Buffer.from('{"event":"start"}\n');
// The dry run's real summary, with hashes pointed at small stand-in files (the real ones are 250+ KB).
function summary(edit = (s) => s) {
  const s = JSON.parse(fx("p6-dry-summary.json"));
  s.records_sha256 = sha(RECORDS); s.runlog_sha256 = sha(RUNLOG);
  return Buffer.from(JSON.stringify(edit(s)));
}
const realRun = (s) => { s.preregistration.registered_commit_sha = "405d74ee99f81f6d6fb293f319ca1ba94d6f1c3a"; s.approval.approval_words = "Yes, run it today"; s.note = "registered run"; return s; };
const SUBJ = { claim_event_id: "OMN-WE-1797090000000-aaaaaaaa", footprint_id: "OMN-FP-1797090000000-aaaaaaaa", content_sha256: "a".repeat(64) };
const ID = "OMN-VR-1797090000001-bbbbbbbb", AT = "2026-12-16T23:00:00.000Z";
const p6 = (s, extra = {}) => correctionRelayReceipt({ summaryBytes: s, recordsBytes: RECORDS, runlogBytes: RUNLOG, subject: SUBJ, id: ID, executedAt: AT, ...extra });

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
  const gap = p6(summary((s) => { realRun(s); s.relays[5].end = null; return s; }));
  assert.equal(gap.result, "error", "no stop recorded but a relay unrun is not a registered ending");
});

test("[RC4] the run must be the registered one: sheet, runner, clean tree, 24 relays, study id", () => {
  const cases = [
    [(s) => { s.run_sheet_sha256 = "0".repeat(64); }, /WRONG_SHEET/],
    [(s) => { s.code.files[P6_PINS.runner_path] = "1".repeat(64); }, /WRONG_RUNNER/],
    [(s) => { s.code.dirty = true; }, /DIRTY_TREE/],
    [(s) => { s.relays.pop(); }, /WRONG_ASSIGNMENT/],
    [(s) => { s.study_id = "correction-relay-002"; }, /WRONG_STUDY/],
    [(s) => { s.schema = "x"; }, /BAD_SUMMARY/],
  ];
  for (const [edit, re] of cases) assert.throws(() => p6(summary((s) => { realRun(s); edit(s); return s; })), re);
});

test("[RC5] saved records must be the ones the summary names; the subject and time must be real", () => {
  const s = summary(realRun);
  assert.throws(() => correctionRelayReceipt({ summaryBytes: s, recordsBytes: Buffer.from("x"), runlogBytes: RUNLOG, subject: SUBJ, id: ID, executedAt: AT }), /RECORDS_MISMATCH/);
  assert.throws(() => correctionRelayReceipt({ summaryBytes: s, recordsBytes: RECORDS, runlogBytes: null, subject: SUBJ, id: ID, executedAt: AT }), /RUNLOG_MISMATCH/);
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
  const mk = (edit) => correctionRelayReceipt({ summaryBytes: summary((s) => edit(realRun(s))), recordsBytes: RECORDS, runlogBytes: RUNLOG, subject: subjectOf(claim, RUN), id: W.mintReceiptId(++ms, bytes()), executedAt: AT });
  const pass = derive([claim, recorded(P, claim, mk((s) => s))]);
  assert.equal(pass.milestones[M3].met, true, "pass meets M3");
  const failed = derive([claim, recorded(P, claim, mk((s) => { s.run_stop = "h3"; for (const x of s.relays.slice(20)) x.end = null; return s; }))]);
  assert.equal(failed.milestones[M3].met, true, "a registered halt (fail) meets M3 (DL-0097)");
  assert.equal(failed.claims[0].state, "refuted", "fail refutes the RUN claim: it must never be a design claim");
  const err = derive([claim, recorded(P, claim, mk((s) => { s.run_stop = "h9"; s.relays[0].end = null; return s; }))]);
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
    assert.equal(checkStageAReceipt(r, { subject: subjectOf(claim, RUN1) }).result, result);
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
