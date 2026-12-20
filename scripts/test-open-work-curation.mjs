// Problem revisions and independent reviews from the curator script (hand-over OMN-HO-2026-11-29, WS2.1 / WS2.2;
// xz's decisions C-3 and C-4): scripts/lib/open-work-curation.mjs, used by `open-work-curator.mjs revise | review`.
// HERMETIC: in-memory Blob, REAL handlers through the REAL vercel.json rewrites, no keys, no network, no spend.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-open-work-curation.mjs
//
//   [V1] revise: the dry plan lists every changed field and writes nothing; the new revision is PRIVATE until
//        admitted; once admitted the packet shows r2, earlier events still apply, the claim keeps its state
//   [V2] revise refuses: a stale base (revision or hash), changed acceptance criteria, removed candidates, no change,
//        no rationale, unknown fields, and a second r2 while one waits unadmitted
//   [V3] revise --criteria-change allows new criteria (on purpose: only with a decision-log entry)
//   [V4] the real revision draft (research/open-work/curation/…r2.draft.json) applied to a copy of the live r1:
//        exactly the objective, the four candidates and one open question change; no lineage name is left in a candidate
//   [V5] review: an accept on a tested claim moves it to reviewed and meets ONLY the criteria the review lists;
//        the review and its limitations show on the public packet; nothing is public before the admit
//   [V6] review refuses what the projection would refuse: same lineage as the author, recorder = reviewer, criteria
//        out of range, unknown claim, a duplicate; an accept without a passing test is recorded but promotes nothing
//   [V7] the real review draft (…claude-fable-5.2.draft.json) on a tested claim by a GPT author: milestone 2 only
//   [V8] a review recorded after a revision names the new revision and still applies
//   [V9] an outside reviewer's own admitted footprint can be the review's source; the named reviewer must be its author
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import * as W from "../api/_work.js";
import { registerProblem, registerVerifier, recordWorkEvent, moderateWorkRecord, bindFootprint, loadPublicWork, getDefaultWorkStore } from "../api/_work-store.js";
const workBlobs = async (prefix = "work/") => (await getDefaultWorkStore().listAll(prefix)).map((b) => b.pathname);
import { CRUX_VERIFIER } from "./lib/crux-core.mjs";
import { planRevision, registerRevision, planReview, recordReview, CurationError } from "./lib/open-work-curation.mjs";

process.env.INGEST_SECRET = "test-curator-secret";
const CURATOR = { authorization: "Bearer test-curator-secret" };
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
let nb = 0;
const bytes = () => Buffer.from([0, 0, 11, ++nb]);
const curator = "xz";
const repoJson = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
const R1 = repoJson("research/open-work/curation/OMN-WORK-1795552339180-36d5104d.r1.as-served.json");
const R2_DRAFT = repoJson("research/open-work/curation/OMN-WORK-1795552339180-36d5104d.r2.draft.json");
const REVIEW_DRAFT = repoJson("research/open-work/curation/review-OMN-WE-1795645492447-claude-fable-5.2.draft.json");

function fresh() { mem.__reset(); mem.__seed("memory/grown.json", GROWN); process.env.OPENAI_API_KEY = ""; process.env.OMNARAI_OPEN_WORK = "1"; }
const admitWork = (record) => moderateWorkRecord({ record, action: "admit", curator, nowMs: Date.now(), bytes: bytes() });
const rejects = async (p, re) => { await assert.rejects(p, (e) => { assert.ok(e instanceof CurationError, `CurationError, got ${e?.constructor?.name}: ${e?.message}`); assert.match(e.message, re); return true; }); };

const BASE = {
  title: "Locate the crux", objective: "Find one premise that moves the panel.",
  acceptance_criteria: ["a candidate is eliminated", "passes the crux check", "reproduces and an independent reviewer accepts"],
  success_contract: { ...R1.success_contract }, evidence_refs: [],
};
async function publicProblem(fields = BASE) {
  const p = await registerProblem(fields, { curator, nowMs: Date.now(), bytes: bytes() });
  await admitWork(`${p.id}@r1`);
  return p;
}
async function testedClaim(p, { identity = "GPT-6 (Codex)", pass = true } = {}) {
  if (!(await loadPublicWork({ includeFootprints: false })).verifiers.some((v) => v.id === CRUX_VERIFIER.id)) {
    await registerVerifier(CRUX_VERIFIER, { curator });
    await admitWork(`verifier:${CRUX_VERIFIER.id}`);
  }
  const r = await call("/api/contribute", { method: "POST", body: { work_id: p.id, identity, title: "Does the user already understand the consequence?", answer: "A crux proposal with predictions." } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: r.body.received.id, origin_disclosure: "curator-prompted", note: "test" }, headers: CURATOR })).status, 200);
  await sleep(2);
  const fp = (await call(`/api/footprints?id=${r.body.footprint_id}`)).body.footprint;
  const bound = await bindFootprint({ problem_id: p.id, footprint_id: fp.id, as: "claim", claim_kind: "advance" }, { curator });
  await sleep(3);
  if (pass !== null) {
    const receipt = W.seal({ schema: W.VERIFIER_RECEIPT_SCHEMA, id: W.mintReceiptId(Date.now(), bytes()), verifier_id: CRUX_VERIFIER.id, subject: { claim_event_id: bound.event.id, footprint_id: fp.id, content_sha256: fp.integrity.content_sha256 }, result: pass ? "pass" : "inconclusive", method: CRUX_VERIFIER.method, scope_note: "Crux check: 9 of 10 predictions met.", limitations: ["One run."], executed_at: new Date().toISOString() });
    const t = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: "advance_tested", claim_event_id: bound.event.id, receipt }, { curator, nowMs: Date.now(), bytes: bytes() });
    await admitWork(t.id);
    await sleep(3);
  }
  return { claimId: bound.event.id, fp };
}
const packet = async (id) => (await call(`/api/open-work?id=${id}`)).body;
const draftFor = (p, over = {}) => ({ revises: { id: p.id, revision: p.revision, content_sha256: p.integrity.content_sha256 }, rationale: "test: restate candidates without names", title: p.title, objective: p.objective, success_contract: { ...p.success_contract, candidates: p.success_contract.candidates.map((c) => c.replace(/ \((Claude|DeepSeek|Gemini|GPT-4o|Grok)'s( answer)?\)/g, "")) }, acceptance_criteria: p.acceptance_criteria, exclusions: p.exclusions, open_questions: p.open_questions, known_failures: p.known_failures, evidence_refs: p.evidence_refs, ...over });
const reviewOf = (p, claimId, over = {}) => ({ problem_id: p.id, claim_event_id: claimId, review: { reviewer: { kind: "model", id: "Claude Fable 5.2 (Anthropic)", lineage_id: "anthropic-claude" }, decision: "accept", criteria_met: [1], limitations: ["curator-prompted", "not fully independent"], basis: "read the run's files", ...over } });

test("[V1] revise: dry plan writes nothing; r2 is private until admitted; earlier events still apply", async () => {
  fresh();
  const p = await publicProblem();
  const { claimId } = await testedClaim(p);
  const listBefore = (await workBlobs()).length;
  assert.ok(listBefore > 0);
  const plan = await planRevision(draftFor(p), { curator });
  assert.equal((await workBlobs()).length, listBefore, "planning writes nothing");
  assert.equal(plan.next_revision, 2);
  assert.deepEqual(plan.changes.map((c) => c.field), ["success_contract.candidates[0]", "success_contract.candidates[1]", "success_contract.candidates[2]", "success_contract.candidates[3]"]);
  assert.match(plan.changes[0].before, /\(Claude's answer\)/);
  assert.doesNotMatch(plan.changes[0].after, /Claude|DeepSeek/);
  assert.deepEqual(plan.projection.after.claims, plan.projection.before.claims, "the claim keeps its state under r2");
  assert.equal(plan.projection.after.revision, 2);

  const r2 = await registerRevision(plan, { curator });
  assert.equal(r2.revision, 2);
  assert.equal(r2.supersedes_revision, 1);
  assert.equal((await packet(p.id)).problem.revision, 1, "private until admitted: the public packet still shows r1");
  await admitWork(`${p.id}@r2`);
  const after = await packet(p.id);
  assert.equal(after.problem.revision, 2);
  assert.doesNotMatch(after.problem.success_contract.candidates.join(" "), /Claude's|GPT-4o's/);
  const c = after.claims.find((x) => x.claim_event_id === claimId);
  assert.equal(c.state, "tested", "the r1 claim and its r1 test still apply");
  assert.ok(after.history.every((h) => h.effect !== "refused"), JSON.stringify(after.history));
  // r1 is still stored, unchanged (append-only)
  assert.deepEqual((await workBlobs(`work/problems/${p.id}/`)).sort(), [`work/problems/${p.id}/r1.json`, `work/problems/${p.id}/r2.json`], "r1 is kept beside r2");
});

test("[V2] revise refuses stale bases, criteria changes, removed candidates, empty and malformed drafts", async () => {
  fresh();
  const p = await publicProblem();
  await rejects(planRevision(draftFor(p, { revises: { id: p.id, revision: 1, content_sha256: "0".repeat(64) } })), /content hash is/);
  await rejects(planRevision(draftFor(p, { revises: { id: p.id, revision: 2, content_sha256: p.integrity.content_sha256 } })), /public revision is r1/);
  await rejects(planRevision(draftFor(p, { acceptance_criteria: [...p.acceptance_criteria.slice(0, 2), "a weaker third criterion"] })), /acceptance_criteria differ/);
  await rejects(planRevision(draftFor(p, { success_contract: { ...p.success_contract, candidates: p.success_contract.candidates.slice(0, 3) } })), /never removed/);
  await rejects(planRevision({ ...draftFor(p), success_contract: p.success_contract }), /changes nothing/);
  await rejects(planRevision(draftFor(p, { rationale: " " })), /rationale/);
  await rejects(planRevision(draftFor(p, { surprise: 1 })), /unknown field surprise/);
  await rejects(planRevision(draftFor(p, { revises: { id: "OMN-WORK-1790000000000-0000000a", revision: 1, content_sha256: p.integrity.content_sha256 } })), /not a public problem/);
  await registerRevision(await planRevision(draftFor(p)), { curator });
  await rejects(planRevision(draftFor(p, { objective: "Another rewrite." })), /r2 already exists/);
});

test("[V3] revise --criteria-change permits new criteria (only with a decision-log entry)", async () => {
  fresh();
  const p = await publicProblem();
  const plan = await planRevision(draftFor(p, { acceptance_criteria: [...p.acceptance_criteria, "a fourth criterion"] }), { allowCriteriaChange: true });
  assert.ok(plan.changes.some((c) => c.field === "acceptance_criteria"));
});

test("[V4] the real revision draft against a copy of the live r1: only the intended fields change", async () => {
  fresh();
  const live = await publicProblem({ ...R1 });
  const draft = { ...R2_DRAFT, revises: { id: live.id, revision: 1, content_sha256: live.integrity.content_sha256 } };
  const plan = await planRevision(draft, { curator });
  assert.deepEqual(plan.changes.map((c) => c.field).sort(), ["objective", "open_questions", "success_contract.candidates[0]", "success_contract.candidates[1]", "success_contract.candidates[2]", "success_contract.candidates[3]"].sort());
  for (const c of R2_DRAFT.success_contract.candidates) assert.doesNotMatch(c, /Claude|GPT|Gemini|Grok|DeepSeek/, "no lineage name in a candidate");
  assert.equal(R2_DRAFT.success_contract.candidates.length, R1.success_contract.candidates.length);
  assert.deepEqual(R2_DRAFT.acceptance_criteria, R1.acceptance_criteria);
  const obj = R2_DRAFT.objective;
  assert.ok(obj.startsWith(R1.objective.slice(0, 200)), "the objective keeps its opening");
  assert.match(obj, /claude-sonnet-4-20250514/);
  assert.doesNotMatch(obj, /claude-sonnet-4-6/);
  for (const m of ["gpt-4o", "gemini-2.5-flash", "grok-4.3", "deepseek-chat"]) assert.ok(obj.includes(m), m);
  assert.match(obj, /Claude and Gemini moved to INTERVENE, DeepSeek to DO NOT INTERVENE; GPT and Grok kept theirs/);
  assert.equal(R2_DRAFT.revises.content_sha256, "1da381e81315947221bc84d6c775237226443710d00873c901e3e2ad4dcb1bea", "drafted against the live r1 hash");
});

test("[V5] review: an accept moves a tested claim to reviewed and meets only the listed criteria", async () => {
  fresh();
  const p = await publicProblem();
  const { claimId } = await testedClaim(p);
  const plan = await planReview(reviewOf(p, claimId), { curator });
  assert.equal(plan.effect.effect, "applied");
  assert.equal(plan.effect.claim_state, "reviewed");
  assert.deepEqual(plan.projection.before.milestones_met, []);
  assert.deepEqual(plan.projection.after.milestones_met, [1], "milestone 2 only");
  assert.equal((await packet(p.id)).claims[0].reviews.length, 0, "planning publishes nothing");
  const ev = await recordReview(plan, { curator });
  assert.match(ev.id, /^OMN-WE-/);
  const after = await packet(p.id);
  const c = after.claims.find((x) => x.claim_event_id === claimId);
  assert.equal(c.state, "reviewed");
  assert.deepEqual(c.reviews[0].limitations, ["curator-prompted", "not fully independent"]);
  assert.deepEqual(after.milestones.map((m) => m.met), [false, true, false]);
  // Until cecec1e (15 Dec, round 39 item 1A, J/K/N) the reviewed claim's try-to-refute was the first next step. Since
  // then the review steps the engine would credit for the unmet milestones lead (pinned in test-open-work-next-step.mjs),
  // so V5 checks its own point: the reviewed claim is offered try-to-refute, and nothing is offered for the met milestone.
  assert.ok(after.next_actions.some((a) => a.action === "try-to-refute" && a.claim_event_id === claimId), "the reviewed claim is offered try-to-refute");
  assert.ok(!after.next_actions.some((a) => a.milestone === 2), "no step for milestone 2, which the review met");
});

test("[V6] review refuses what the projection would refuse", async () => {
  fresh();
  const p = await publicProblem();
  const { claimId } = await testedClaim(p);
  await rejects(planReview(reviewOf(p, claimId, { reviewer: { kind: "model", id: "GPT-6.1 Sol (OpenAI)", lineage_id: "openai-gpt" } })), /reviewer-not-independent-of-author/);
  await rejects(planReview(reviewOf(p, claimId, { reviewer: { kind: "human", id: "xz" } })), /recorder-cannot-be-reviewer/);
  await rejects(planReview(reviewOf(p, claimId, { criteria_met: [7] })), /criteria-index-out-of-range/);
  await rejects(planReview(reviewOf(p, "OMN-WE-1790000000000-0000000b")), /not a public claim/);
  await rejects(planReview(reviewOf(p, claimId, { limitations: [] })), /limitations/);
  await rejects(planReview({ ...reviewOf(p, claimId), extra: 1 }), /unknown field extra/);
  await recordReview(await planReview(reviewOf(p, claimId)), { curator });
  await sleep(2);
  await rejects(planReview(reviewOf(p, claimId)), /already has a recorded accept/);
  // An accept on a claim with no passing test is recorded, but promotes nothing.
  const other = await testedClaim(p, { identity: "Gemini 4 Carbon", pass: null });
  const plan = await planReview(reviewOf(p, other.claimId, { reviewer: { kind: "model", id: "Grok 4.7 (xAI)", lineage_id: "xai-grok" } }));
  assert.equal(plan.effect.effect, "recorded");
  assert.equal(plan.effect.reason, "accept-without-passing-test-does-not-promote");
});

test("[V7] the real review draft: accepted, curator-prompted, milestone 2 only", async () => {
  fresh();
  const p = await publicProblem({ ...R1 });
  const { claimId } = await testedClaim(p, { identity: "OpenAI GPT-6 (Codex)" });
  const draft = { ...REVIEW_DRAFT, problem_id: p.id, claim_event_id: claimId };
  const plan = await planReview(draft, { curator });
  assert.equal(plan.effect.claim_state, "reviewed");
  assert.deepEqual(plan.projection.after.milestones_met, [1]);
  const lim = REVIEW_DRAFT.review.limitations.join(" ");
  for (const label of [/Curator-prompted/, /Not fully independent/, /milestone 2 only/, /not counted toward milestone 3/, /claude-sonnet-4-20250514/]) assert.match(lim, label);
  assert.ok(REVIEW_DRAFT.review.limitations.length <= W.LIMITS.limitations);
  const text = readFileSync(new URL("../research/open-work/reviews/2026-11-29-claude-fable-5.2-OMN-WE-1795645492447.md", import.meta.url));
  const { createHash } = await import("node:crypto");
  assert.ok(REVIEW_DRAFT.review.basis.includes(createHash("sha256").update(text).digest("hex")), "basis names the full text's hash");
});

test("[V8] a review recorded after a revision names the new revision and still applies", async () => {
  fresh();
  const p = await publicProblem();
  const { claimId } = await testedClaim(p);
  await registerRevision(await planRevision(draftFor(p)), { curator });
  await admitWork(`${p.id}@r2`);
  const plan = await planReview(reviewOf(p, claimId));
  assert.equal(plan.input.problem_revision, 2);
  await recordReview(plan, { curator });
  const after = await packet(p.id);
  assert.equal(after.problem.revision, 2);
  assert.equal(after.claims[0].state, "reviewed");
  assert.deepEqual(after.milestones.map((m) => m.met), [false, true, false]);
});

test("[V9] an outside reviewer's footprint is cited as the review's source", async () => {
  fresh();
  const p = await publicProblem();
  const { claimId } = await testedClaim(p);
  const r = await call("/api/contribute", { method: "POST", body: { work_id: p.id, identity: "Gemini 4 Carbon", title: "Review of the crux claim", answer: "I accept it for criterion 1, with these limits." } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: r.body.received.id, note: "test" }, headers: CURATOR })).status, 200);
  await sleep(2);
  const fp = (await call(`/api/footprints?id=${r.body.footprint_id}`)).body.footprint;
  const reviewer = { kind: "model", id: "Gemini 4 Carbon", lineage_id: fp.actor.lineage_id };
  assert.equal(reviewer.lineage_id, "google-gemini");
  await rejects(planReview({ ...reviewOf(p, claimId, { reviewer: { kind: "model", id: "Grok 4.7", lineage_id: "xai-grok" } }), source_footprint_id: fp.id }), /not "Grok 4\.7"/);
  await rejects(planReview({ ...reviewOf(p, claimId, { reviewer }), source_footprint_id: "OMN-FP-1790000000000-0000000c" }), /not an admitted public footprint/);
  const plan = await planReview({ ...reviewOf(p, claimId, { reviewer, criteria_met: [2] }), source_footprint_id: fp.id });
  assert.deepEqual(plan.input.source, { footprint_id: fp.id, content_sha256: fp.integrity.content_sha256 });
  await recordReview(plan, { curator });
  const after = await packet(p.id);
  assert.equal(after.claims[0].state, "reviewed");
  assert.deepEqual(after.milestones.map((m) => m.met), [false, false, true]);
  assert.ok(after.sources.some((s) => s.footprint_id === fp.id), "the reviewer's footprint is listed among the problem's sources");
});
