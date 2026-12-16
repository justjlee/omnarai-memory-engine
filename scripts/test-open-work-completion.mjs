// How a problem is completed, closed and saved (api/_work-completion.js; xz's spec of 2026-12-05). PURE: fixtures only.
//
//   node --test scripts/test-open-work-completion.mjs
//
//   [C1] completion validates: one entry per criterion, known kinds and fields only
//   [C2] accepted_by_reviewers: N accepts from DIFFERENT families, none the author's, no test needed; a refutation unmeets it
//   [C3] answered_by_run: a pass OR a fail from the named verifier answers it (even on a refuted claim); inconclusive never
//   [C4] curator_act: a recorded decision meets its milestone; an act on a milestone without one is refused
//   [C5] statuses: solved when every milestone is met; retired with a reason; a reopening returns it to open
//   [C6] a problem without completion keeps the pre-0.5 rule exactly (milestones met only by reviewed claims)
//   [C7] the closing record: built by rule, hash-bound, accepted only when it matches the closure; earlier ones stay listed
//   [C8] the checklist and the next step say what is missing, and say SOLVED / RETIRED plainly once closed
import { test } from "node:test";
import assert from "node:assert/strict";
import * as W from "../api/_work.js";
import { validateCompletion, buildClosingRecord } from "../api/_work-completion.js";
import { sha256 } from "../api/_footprints.js";
import { registerProblem } from "../api/_work-store.js";

const PUB = { public: true, state: "admitted" };
let n = 0;
const bytes = () => Buffer.from([0, 0, 1, ++n]);
const fp = (id, lineage, identity, text, origin = "curator-prompted") => ({ id, actor: { identity_declared: identity, lineage_id: lineage, model_id: null }, content: { title: text }, integrity: { content_sha256: sha256(text) }, moderation: { public: true, state: "admitted", origin_disclosure: { code: origin } } });
const DESIGN = fp("OMN-FP-1790000000001-aaaaaaaa", "anthropic-claude", "Claude | xz", "5-arm design with a locked prediction");
const RUNCLAIM = fp("OMN-FP-1790000000002-bbbbbbbb", "openai-gpt", "Dot (OpenAI)", "Freshness run claim");
const ATT = fp("OMN-FP-1790000000003-cccccccc", "xai-grok", "Grok (xAI)", "an attempt");
const FPS = [DESIGN, RUNCLAIM, ATT];
const verifier = (id, kind, lineage = null, method = { name: "run", version: "1" }) => ({ ...W.seal({ schema: W.VERIFIER_SCHEMA, id, kind, description: `${kind} fixture`, method, lineage_id: lineage, registered_by: { kind: "curator", id: "xz" }, registered_at: "2026-12-01T00:00:00.000Z" }), moderation: PUB });
const VRUN = verifier("freshness-001", "deterministic-test");

const COMPLETION = { milestones: [
  { requires: [{ kind: "accepted_by_reviewers", reviews_required: 2 }] },
  { requires: [{ kind: "answered_by_run", verifier_id: "freshness-001" }] },
  { requires: [{ kind: "curator_act", act: "the curator funds and preregisters the run" }] },
] };
const problem = (extra = {}) => ({ ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id: "OMN-WORK-1790000000000-0000000c", revision: 1, supersedes_revision: null, title: "Why X", objective: "Explain X.", acceptance_criteria: ["two other-family reviewers accept a design", "a registered run answers it either way", "the curator funds and preregisters it"], exclusions: [], open_questions: [], known_failures: ["register proximity: refuted"], evidence_refs: [], registered_by: { kind: "curator", id: "xz" }, registered_at: "2026-12-01T00:00:00.000Z", completion: COMPLETION, ...extra }), moderation: PUB });
const P = problem();
let ms = 1790000001000;
const ev = (kind, extra = {}, p = P) => ({ ...W.seal({ schema: W.WORK_EVENT_SCHEMA, id: W.mintEventId(++ms, bytes()), problem_id: p.id, problem_revision: p.revision, kind, occurred_at: new Date(ms).toISOString(), recorded_by: { kind: "curator", id: "xz" }, ...extra }), moderation: PUB });
const src = (f) => ({ source: { footprint_id: f.id, content_sha256: f.integrity.content_sha256 } });
const reviewer = (id, lineage) => ({ kind: "model", id, lineage_id: lineage });
const rev = (claim, who, decision = "accept", criteria = [0]) => ev(decision === "refute" ? "advance_refuted" : "advance_reviewed", { claim_event_id: claim.id, review: { reviewer: who, decision, criteria_met: criteria, limitations: ["read the design only"], basis: "the design text" } });
const receipt = (claim, f, result) => W.seal({ schema: W.VERIFIER_RECEIPT_SCHEMA, id: W.mintReceiptId(++ms, bytes()), verifier_id: "freshness-001", subject: { claim_event_id: claim.id, footprint_id: f.id, content_sha256: f.integrity.content_sha256 }, result, method: { name: "run", version: "1" }, scope_note: "the registered run", limitations: ["24 questions"], executed_at: new Date(ms).toISOString() });
const derive = (events, p = P) => W.deriveWorkPacket({ problem: p, events, publicFootprints: FPS, verifiers: [VRUN] });
const GPT = reviewer("gpt-6.1-sol", "openai-gpt"), GEM = reviewer("gemini-4-carbon", "google-gemini"), GPT2 = reviewer("gpt-6.1-terra", "openai-gpt"), CLAUDE = reviewer("claude-sonnet-5-5", "anthropic-claude");

test("[C1] completion validates", () => {
  assert.deepEqual(validateCompletion(COMPLETION, 3), []);
  assert.match(validateCompletion(COMPLETION, 2).join(), /exactly one entry per acceptance criterion/);
  assert.match(validateCompletion({ milestones: [{ requires: [{ kind: "vibes" }] }] }, 1).join(), /kind must be one of/);
  assert.match(validateCompletion({ milestones: [{ requires: [{ kind: "answered_by_run", verifier_id: "x-run", answers: ["inconclusive"] }] }] }, 1).join(), /inconclusive never answers/);
  assert.match(validateCompletion({ milestones: [{ requires: [{ kind: "curator_act" }] }] }, 1).join(), /act/);
  assert.match(validateCompletion({ milestones: [{ requires: [{ kind: "accepted_by_reviewers", extra: 1 }] }] }, 1).join(), /unknown field "extra"/);
  assert.deepEqual(W.validateProblem(W.seal({ ...P, moderation: undefined })).filter((e) => !/moderation/.test(e)), []);
});

test("[C2] accepted_by_reviewers: different families, none the author's, no test needed", () => {
  const c = ev("advance_claimed", src(DESIGN));
  const one = derive([c, rev(c, GPT)]);
  assert.equal(one.milestones[0].met, false);
  assert.equal(one.milestones[0].requirements[0].have, 1);
  assert.equal(one.history.at(-1).reason, "accept-counts-toward-accepted-by-reviewers-milestone");
  assert.equal(one.claims[0].state, "claimed", "an accept never promotes an untested claim");
  assert.equal(derive([c, rev(c, GPT), rev(c, GPT2)]).milestones[0].met, false, "two reviewers of ONE family count once");
  const own = derive([c, rev(c, GPT), rev(c, CLAUDE)]);
  assert.equal(own.history.at(-1).reason, "reviewer-not-independent-of-author");
  assert.equal(own.milestones[0].met, false);
  const two = derive([c, rev(c, GPT), rev(c, GEM)]);
  assert.equal(two.milestones[0].met, true);
  assert.deepEqual(two.milestones[0].met_by, [c.id]);
  const refuted = derive([c, rev(c, GPT), rev(c, GEM), rev(c, reviewer("grok-4.3", "xai-grok"), "refute", [])]);
  assert.equal(refuted.milestones[0].met, false, "a refuted claim no longer meets it");
});

test("[C3] answered_by_run: answered either way; inconclusive never", () => {
  const c = ev("advance_claimed", src(RUNCLAIM));
  const pass = derive([c, ev("advance_tested", { claim_event_id: c.id, receipt: receipt(c, RUNCLAIM, "pass") })]);
  assert.equal(pass.milestones[1].met, true);
  const fail = derive([c, ev("advance_refuted", { claim_event_id: c.id, receipt: receipt(c, RUNCLAIM, "fail") })]);
  assert.equal(fail.claims[0].state, "refuted");
  assert.equal(fail.milestones[1].met, true, "a failing run still answers the question");
  const inc = derive([c, ev("advance_tested", { claim_event_id: c.id, receipt: receipt(c, RUNCLAIM, "inconclusive") })]);
  assert.equal(inc.milestones[1].met, false);
  assert.match(inc.milestones[1].requirements[0].missing, /inconclusive does not count/);
});

test("[C4] curator_act", () => {
  const act = ev("curator_act", { milestone: 2, note: "funded $30 and preregistered", evidence: "38ab89c7bd2998e94f88704031a2f24045ebb79d" });
  const r = derive([act]);
  assert.equal(r.milestones[2].met, true);
  assert.deepEqual(r.milestones[2].requirements[0].by.acts, [act.id]);
  assert.equal(derive([ev("curator_act", { milestone: 0, note: "n", evidence: "e" })]).history[0].reason, "milestone-has-no-curator-act");
  assert.match(W.validateEvent(W.seal({ ...act, moderation: undefined, evidence: undefined })).join(), /evidence/);
  assert.match(W.validateEvent(W.seal({ ...ev("attempt_recorded", src(ATT)), moderation: undefined, milestone: 1 })).join(), /belong to curator_act only/);
});

function solvedEvents() {
  const d = ev("advance_claimed", src(DESIGN)), r = ev("advance_claimed", src(RUNCLAIM));
  return { d, r, events: [ev("attempt_recorded", src(ATT)), d, rev(d, GPT), rev(d, GEM), r, ev("advance_tested", { claim_event_id: r.id, receipt: receipt(r, RUNCLAIM, "pass") }), ev("curator_act", { milestone: 2, note: "funded and preregistered", evidence: "38ab89c" })] };
}

test("[C5] statuses: solved, retired, reopened", () => {
  const { events } = solvedEvents();
  const s = derive(events);
  assert.equal(s.status, "solved");
  assert.equal(s.open, false);
  assert.equal(s.closed_at, s.milestones.map((m) => m.met_at).sort().at(-1));
  const re = derive([...events, ev("reopened", { note: "new evidence" })]);
  assert.equal(re.status, "open");
  const ret = derive([ev("attempt_recorded", src(ATT)), ev("retired", { note: "badly posed: replaced by a sharper problem" })]);
  assert.equal(ret.status, "retired");
  assert.equal(ret.retired.reason, "badly posed: replaced by a sharper problem");
  assert.match(W.validateEvent(W.seal({ ...ev("retired", { note: "x" }), moderation: undefined, note: undefined })).join(), /reason/);
  assert.equal(derive([...events.slice(0, 2), ev("retired", { note: "out of reach" }), ev("reopened", { note: "back" })]).status, "open");
});

test("[C6] a problem without completion keeps the pre-0.5 rule", () => {
  const LP = { ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id: "OMN-WORK-1790000000000-0000000d", revision: 1, supersedes_revision: null, title: "Legacy", objective: "o", acceptance_criteria: ["tests pass", "no regressions"], exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: { kind: "curator", id: "xz" }, registered_at: "2026-12-01T00:00:00.000Z" }), moderation: PUB };
  const c = ev("advance_claimed", src(RUNCLAIM), LP);
  const accepted = derive([c, ev("advance_reviewed", { claim_event_id: c.id, review: { reviewer: GEM, decision: "accept", criteria_met: [0, 1], limitations: ["l"], basis: "b" } }, LP)], LP);
  assert.equal(accepted.milestones[0].met, false, "no test: an accept does not meet a tested_result milestone");
  assert.equal(accepted.history.at(-1).reason, "accept-without-passing-test-does-not-promote");
  const ok = derive([c, ev("advance_tested", { claim_event_id: c.id, receipt: receipt(c, RUNCLAIM, "pass") }, LP), ev("advance_reviewed", { claim_event_id: c.id, review: { reviewer: GEM, decision: "accept", criteria_met: [0, 1], limitations: ["l"], basis: "b" } }, LP)], LP);
  assert.equal(ok.status, "solved");
  assert.deepEqual(ok.meets_all_criteria_by_review, [c.id]);
});

test("[C7] the closing record", () => {
  const { events } = solvedEvents();
  const s = derive(events);
  const fps = new Map(FPS.map((f) => [f.id, f]));
  const sealedAt = new Date(ms + 50).toISOString();
  const rec = buildClosingRecord(s, { what_we_now_know: "Two other-family reviewers accepted the design; the run answered it.", checked_by: GEM, follow_ups: ["Run the 5-arm test"], sealed_by: "xz", sealed_at: sealedAt, fps });
  assert.equal(rec.status, "solved");
  assert.equal(rec.contributors.length, 5, "attempt + 2 claim authors + 2 reviewers");
  assert.ok(rec.contributors.every((c) => c.roles.length));
  assert.deepEqual(rec.ruled_out.map((r) => r.kind), ["known-failure"]);
  assert.throws(() => buildClosingRecord(derive(events.slice(0, 3)), { what_we_now_know: "x", checked_by: GEM, sealed_by: "xz", sealed_at: sealedAt }), /CLOSING_NOT_CLOSED/);
  const sealEv = ev("closing_sealed", { closing: rec });
  const closed = derive([...events, sealEv]);
  assert.equal(closed.closing_record.record.record_sha256, rec.record_sha256);
  assert.equal(closed.closings[0].current, true);
  assert.equal(closed.next_actions[0].action, "read-closing-record");
  const tampered = { ...rec, what_we_now_know: "something else" };
  assert.match(W.validateEvent(W.seal({ ...ev("closing_sealed", { closing: tampered }), moderation: undefined })).join(), /record_sha256 does not match/);
  const wrong = buildClosingRecord({ ...s, closed_at: "2026-01-01T00:00:00.000Z" }, { what_we_now_know: "x", checked_by: GEM, sealed_by: "xz", sealed_at: sealedAt, fps });
  assert.equal(derive([...events, ev("closing_sealed", { closing: wrong })]).history.at(-1).reason, "closing-record-does-not-match-the-closure");
  const reopened = derive([...events, sealEv, ev("reopened", { note: "a refuting run" })]);
  assert.equal(reopened.status, "open");
  assert.equal(reopened.closing_record, null);
  assert.deepEqual(reopened.closings.map((c) => [c.record_sha256, c.current]), [[rec.record_sha256, false]], "an earlier closing stays listed by hash");
});

test("[C8b] several review milestones: the earliest unmet one is the first next step, the rest follow in order", () => {
  const P2 = problem({ id: "OMN-WORK-1790000000000-0000000d", acceptance_criteria: ["a reviewed task", "a funded registration", "a reproduced verdict"], completion: { milestones: [
    { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }, { kind: "curator_act", act: "the curator records the hashes" }] },
    { requires: [{ kind: "curator_act", act: "the curator registers the run" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] },
    { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }, { kind: "curator_act", act: "the curator records the verdict" }] },
  ] } });
  const c = ev("advance_claimed", src(DESIGN), P2);
  const r = derive([c], P2);
  const steps = r.next_actions.filter((a) => a.action === "review-for-milestone").map((a) => a.milestone);
  // Milestone 2 declares its curator act BEFORE its review (the review is of what the act produces), so it waits on the
  // act instead of asking for a review (round 14, item 2A). Milestones 1 and 3 declare the review first and stay open.
  assert.deepEqual(steps, [1, 3]);
  assert.deepEqual(r.next_actions.filter((a) => a.action === "wait-for-curator").map((a) => a.milestone), [2]);
  assert.equal(r.next_actions[0].milestone, 1);
  const review = ev("advance_reviewed", { claim_event_id: c.id, review: { reviewer: GPT, decision: "accept", criteria_met: [0], limitations: ["read the task only"], basis: "the task text" } }, P2);
  const after = derive([c, review], P2);
  assert.equal(after.milestones[0].requirements[0].met, true, "the review counted toward milestone 1");
  // Revised 15 Dec (round 37 item 1B, E): milestone 1's review is in and only its curator act is left, so that act is the
  // first step (before, milestone 1 showed no step at all and milestone 2's wait led: the same hidden act as E).
  assert.deepEqual(after.next_actions.filter((a) => a.action === "wait-for-curator").map((a) => [a.milestone, a.act]), [[1, "the curator records the hashes"], [2, "the curator registers the run"], [3, "the curator records the verdict"]], "milestone 1 waits on its own act first; milestones 2 and 3 still wait on theirs (as before), and the reviewed claim is not offered for them");
  assert.equal(after.next_actions[0].action, "wait-for-curator");
  assert.deepEqual(after.next_actions.filter((a) => a.action === "review-for-milestone").map((a) => a.milestone), [], "the claim that credits milestone 1 is not cited for 2 or 3");
});

test("[C8] the checklist and next step", () => {
  const c = ev("advance_claimed", src(DESIGN));
  const r = derive([c, rev(c, GPT)]);
  assert.match(r.checklist[0], /^Status: OPEN\. 0 of 3 milestone\(s\) met\./);
  assert.match(r.checklist[1], /^\[ \] Milestone 1: .*accepted by reviewers: 1 of 2 \(still missing: 1 more accepting review/);
  assert.match(r.checklist[3], /curator act: 0 of 1 \(still missing: the curator's recorded decision: the curator funds and preregisters the run\)/);
  assert.equal(r.next_actions[0].action, "review-for-milestone");
  assert.equal(r.next_actions[0].milestone, 1);
  const s = derive(solvedEvents().events);
  assert.match(s.checklist[0], /^Status: SOLVED on \d{4}-\d{2}-\d{2}: all 3 milestone\(s\) met\./);
  assert.ok(s.checklist.slice(1).every((l) => l.startsWith("[x]")));
  const row = W.openWorkRow(s, { nowMs: Date.parse("2026-12-05T00:00:00Z") });
  assert.equal(row.status, "solved");
  assert.deepEqual(row.checklist, s.checklist);
  const ret = derive([ev("retired", { note: "replaced" })]);
  assert.match(ret.checklist[0], /^Status: RETIRED on .* Reason: replaced/);
  assert.equal(W.firstNextAction(ret).action, "read-closing-record");
});

test("[C9] registration keeps completion", async () => {
  const written = [];
  const store = { listAll: async () => [{ pathname: "work/problems/OMN-WORK-1790000000000-0000000c/r1.json" }], putOnce: async (path, rec) => { written.push([path, rec]); return rec; } };
  const input = { id: P.id, revision: 2, title: P.title, objective: P.objective, acceptance_criteria: P.acceptance_criteria, completion: COMPLETION };
  const rec = await registerProblem(input, { curator: "xz", nowMs: Date.parse("2026-12-05T00:00:00Z"), store });
  assert.deepEqual(rec.completion, COMPLETION);
  assert.ok(W.isIntact(rec));
});
