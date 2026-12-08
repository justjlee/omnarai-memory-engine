// Shadow-mode Open Work recommendation (scripts/lib/open-work-recommend.mjs): the Autonomy Program handoff v2, first
// increment. Fixture packets are built with the REAL projection (api/_work.js deriveWorkPacket), so the fixtures and
// the hash rule cannot drift from the live engine. Offline: no Blob, no network, no keys, no spend.
//
//   node --test scripts/test-open-work-recommend.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as W from "../api/_work.js";
import { sha256, canonicalJSON } from "../api/_footprints.js";
import { recommend, replay, renderHandoff, checkHandoff, packetHash, packetErrors, frontier, PACKET_HASHED_KEYS, SNAPSHOT_META_SCHEMA, RECOMMEND_SCHEMA } from "./lib/open-work-recommend.mjs";

// ─── fixtures (same construction as scripts/test-open-work-completion.mjs) ──────────────────────────────────────
const PUB = { public: true, state: "admitted" };
let n = 0;
const bytes = () => Buffer.from([0, 0, 2, ++n]);
const fp = (id, lineage, identity, text) => ({ id, actor: { identity_declared: identity, lineage_id: lineage, model_id: null }, content: { title: text }, integrity: { content_sha256: sha256(text) }, moderation: { public: true, state: "admitted", origin_disclosure: { code: "curator-prompted" } } });
const DESIGN = fp("OMN-FP-1790000000001-aaaaaaaa", "anthropic-claude", "Claude | xz", "a design");
const RUNCLAIM = fp("OMN-FP-1790000000002-bbbbbbbb", "openai-gpt", "Dot (OpenAI)", "a run claim");
const ATT = fp("OMN-FP-1790000000003-cccccccc", "xai-grok", "Grok (xAI)", "an attempt");
const FPS = [DESIGN, RUNCLAIM, ATT];
const VRUN = { ...W.seal({ schema: W.VERIFIER_SCHEMA, id: "fixture-run", kind: "deterministic-test", description: "fixture", method: { name: "run", version: "1" }, lineage_id: null, registered_by: { kind: "curator", id: "xz" }, registered_at: "2026-09-01T00:00:00.000Z" }), moderation: PUB };
const problem = (id, extra = {}) => ({ ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id, revision: 1, supersedes_revision: null, title: `Problem ${id.slice(-2)}`, objective: "o", acceptance_criteria: ["c1"], exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: { kind: "curator", id: "xz" }, registered_at: "2026-09-01T00:00:00.000Z", ...extra }), moderation: PUB });
let ms = 1790000001000;
const ev = (p, kind, extra = {}) => ({ ...W.seal({ schema: W.WORK_EVENT_SCHEMA, id: W.mintEventId(++ms, bytes()), problem_id: p.id, problem_revision: p.revision, kind, occurred_at: new Date(ms).toISOString(), recorded_by: { kind: "curator", id: "xz" }, ...extra }), moderation: PUB });
const src = (f) => ({ source: { footprint_id: f.id, content_sha256: f.integrity.content_sha256 } });
const rev = (p, claim, who, decision = "accept", criteria = [0]) => ev(p, "advance_reviewed", { claim_event_id: claim.id, review: { reviewer: who, decision, criteria_met: criteria, limitations: ["fixture"], basis: "fixture" } });
const receipt = (claim, f, result) => W.seal({ schema: W.VERIFIER_RECEIPT_SCHEMA, id: W.mintReceiptId(++ms, bytes()), verifier_id: "fixture-run", subject: { claim_event_id: claim.id, footprint_id: f.id, content_sha256: f.integrity.content_sha256 }, result, method: { name: "run", version: "1" }, scope_note: "fixture", limitations: ["fixture"], executed_at: new Date(ms).toISOString() });
const derive = (p, events) => W.deriveWorkPacket({ problem: p, events, publicFootprints: FPS, verifiers: [VRUN] });
const GPT = { kind: "model", id: "gpt-x", lineage_id: "openai-gpt" }, GEM = { kind: "model", id: "gem-x", lineage_id: "google-gemini" };

// A: milestone 1 = 2 accepting reviews; one (GPT) in → the engine serves review-for-milestone (tier 1).
const PA_ = problem("OMN-WORK-1790000000000-0000000a", { completion: { milestones: [{ requires: [{ kind: "accepted_by_reviewers", reviews_required: 2 }] }] } });
const claimA = ev(PA_, "advance_claimed", src(DESIGN));
const evA = [claimA, rev(PA_, claimA, GPT)];
const PA = derive(PA_, evA);
// B: legacy, nothing on it → attempt (tier 3).
const PB_ = problem("OMN-WORK-1790000000000-0000000b");
const PB = derive(PB_, []);
// C: solved (accepted design + run answered); then C reopened.
const PC_ = problem("OMN-WORK-1790000000000-0000000c", { acceptance_criteria: ["design", "run"], completion: { milestones: [{ requires: [{ kind: "accepted_by_reviewers", reviews_required: 2 }] }, { requires: [{ kind: "answered_by_run", verifier_id: "fixture-run" }] }] } });
const cD = ev(PC_, "advance_claimed", src(DESIGN)), cR = ev(PC_, "advance_claimed", src(RUNCLAIM));
const evC = [cD, rev(PC_, cD, GPT), rev(PC_, cD, GEM), cR, ev(PC_, "advance_tested", { claim_event_id: cR.id, receipt: receipt(cR, RUNCLAIM, "pass") })];
const PC = derive(PC_, evC);
const PCre = derive(PC_, [...evC, ev(PC_, "reopened", { note: "new evidence" })]);
// R: retired.
const PR_ = problem("OMN-WORK-1790000000000-0000000e");
const PR = derive(PR_, [ev(PR_, "attempt_recorded", src(ATT)), ev(PR_, "retired", { note: "badly posed" })]);
// D: curator-only milestone (curator_act), with one attempt.
const PD_ = problem("OMN-WORK-1790000000000-0000000d", { completion: { milestones: [{ requires: [{ kind: "curator_act", act: "the curator registers the run" }] }] } });
const PD = derive(PD_, [ev(PD_, "attempt_recorded", src(ATT))]);
// T: legacy with a claimed claim → independent-test only (operator).
const PT_ = problem("OMN-WORK-1790000000000-0000000f");
const PT = derive(PT_, [ev(PT_, "advance_claimed", src(RUNCLAIM))]);

const FETCHED = "2026-12-08T12:00:00Z";
const NOW = "2026-12-08T12:30:00Z";
const META = { schema: SNAPSHOT_META_SCHEMA, fetched_at: FETCHED, origin: "fixture" };
const indexOf = (pks) => ({ problems: pks.map((p) => ({ id: p.problem.id, revision: p.problem.revision, snapshot_sha256: p.snapshot_sha256 })) });
const input = (pks, over = {}) => ({ index: indexOf(pks), packets: pks, meta: META, now: NOW, ...over });
// A registered update beside the packet (as api/_continuance-views.js serves it). Never inside the packet's hash.
const overlay = (p, step, { boundTo = p.snapshot_sha256, status = "available" } = {}) => ({ ...p, next_action: step, next_action_from: { kind: "registered-update", id: "ru-fixture" }, registered_update: { status, formal_state: { revision: p.problem.revision, packet_sha256: boundTo } } });

// ─── R1 the hash rule is the engine's ───────────────────────────────────────────────────────────────────────────
test("R1 PACKET_HASHED_KEYS is exactly what deriveWorkPacket hashes; packetHash reproduces snapshot_sha256", () => {
  for (const p of [PA, PB, PC, PCre, PR, PD, PT]) {
    assert.deepEqual(Object.keys(p).filter((k) => k !== "snapshot_sha256").sort(), [...PACKET_HASHED_KEYS].sort());
    assert.equal(packetHash(p), p.snapshot_sha256);
    assert.deepEqual(packetErrors(p, { fetchedAt: FETCHED }), []);
  }
  // Beside-fields do not change the hash.
  assert.equal(packetHash(overlay(PA, { action: "x" })), PA.snapshot_sha256);
});

// ─── R2 the recommendation ─────────────────────────────────────────────────────────────────────────────────────
test("R2 recommends the engine's own served step, ranked across problems, with rationale, permission and independence", () => {
  const r = recommend(input([PB, PA, PC, PR]));
  assert.equal(r.schema, RECOMMEND_SCHEMA);
  assert.equal(r.decision, "recommend");
  assert.equal(r.officialMutation, false);
  assert.equal(r.dispatchAuthorized, false);
  assert.equal(r.mode, "shadow");
  const x = r.recommendation;
  assert.equal(x.work_id, PA.problem.id);
  assert.equal(x.action, "review-for-milestone");
  assert.equal(x.milestone, 1);
  assert.equal(x.packet_sha256, PA.snapshot_sha256);
  assert.equal(x.required_permission, "contribution-queue");
  assert.deepEqual(x.independence.excluded_families, ["anthropic-claude"]);
  assert.deepEqual(x.independence.already_accepted_by, ["openai-gpt"]);
  assert.ok(r.rationale.some((l) => /review-for-milestone/.test(l)) && r.rationale.some((l) => /ranked ahead of 1 other/.test(l)));
  assert.deepEqual(r.alternatives.map((a) => a.id), [PB.problem.id]);
  // Binding: every packet considered, with its exact hash; the set hash covers them.
  assert.deepEqual(r.binding.packets.map((p) => p.id), [PA, PB, PC, PR].map((p) => p.problem.id).sort());
  assert.equal(r.binding.set_sha256, sha256(canonicalJSON(r.binding.packets)));
  assert.equal(r.binding.fetched_at, FETCHED);
  assert.equal(r.binding.age_minutes, 30);
});

// ─── R3 deterministic replay ──────────────────────────────────────────────────────────────────────────────────
test("R3 deterministic: same inputs → byte-identical output; packet order does not matter; replay reproduces it", () => {
  const a = recommend(input([PA, PB, PC, PR, PD, PT]));
  const b = recommend(input([PT, PD, PR, PC, PB, PA]));
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  const rp = replay(a, input([PA, PB, PC, PR, PD, PT], { now: undefined }));
  assert.equal(rp.match, true);
  assert.equal(rp.stale, false);
  // A different `now` (still fresh) is a different derivation, not a silent match.
  assert.equal(replay(a, input([PA, PB, PC, PR, PD, PT], { now: "2026-12-08T12:31:00Z" })).match, false);
});

// ─── R4 stale state ────────────────────────────────────────────────────────────────────────────────────────────
test("R4 stale state fails closed: old snapshot, unknown or future fetch time, index/packet disagreement, a moved record", () => {
  assert.equal(recommend(input([PA, PB], { now: "2026-12-08T14:00:00Z" })).decision, "abstain");
  assert.match(recommend(input([PA, PB], { now: "2026-12-08T14:00:00Z" })).abstention_reason, /stale snapshot/);
  assert.match(recommend(input([PA, PB], { meta: null })).abstention_reason, /no fetch time/);
  assert.match(recommend(input([PA, PB], { now: "2026-12-08T11:00:00Z" })).abstention_reason, /after now/);
  assert.match(recommend(input([PA], { now: "not a time" })).abstention_reason, /reads no clock/);
  // The index was read at another moment than packet A: A is stale and is skipped, B is recommended.
  const idx = indexOf([PA, PB]);
  idx.problems[0].snapshot_sha256 = "f".repeat(64);
  const r = recommend({ ...input([PA, PB]), index: idx });
  assert.equal(r.recommendation.work_id, PB.problem.id);
  assert.equal(r.considered.find((c) => c.id === PA.problem.id).state, "stale");
  // A packet missing from the index is stale too.
  const r2 = recommend({ ...input([PA, PB]), index: indexOf([PB]) });
  assert.equal(r2.considered.find((c) => c.id === PA.problem.id).state, "stale");
  // The record moved after the recommendation (a second review arrives on A): replay says stale and names A.
  const before = recommend(input([PA, PB]));
  const PA2 = derive(PA_, [...evA, rev(PA_, claimA, GEM)]);
  const rp = replay(before, input([PA2, PB], { now: undefined }));
  assert.equal(rp.match, false);
  assert.equal(rp.stale, true);
  assert.deepEqual(rp.moved.map((m) => m.id), [PA.problem.id]);
});

// ─── R5 malformed packets ─────────────────────────────────────────────────────────────────────────────────────
test("R5 malformed packets are never recommended: altered bytes, bad shape, inconsistent status, future as_of, conflicting duplicates", () => {
  const tampered = { ...PA, problem: { ...PA.problem, title: "edited after hashing" } };
  assert.match(packetErrors(tampered).join(), /does not match the packet's bytes/);
  const noActions = { ...PA, next_actions: "review" };
  const badStatus = { ...PA, open: false };
  const future = derive(PB_, [ev(PB_, "attempt_recorded", src(ATT))]); // as_of in 2026-09; meta says fetched before it:
  const metaEarly = { ...META, fetched_at: "2026-09-01T00:00:00Z" };
  assert.match(packetErrors(future, { fetchedAt: metaEarly.fetched_at }).join(), /after the snapshot was taken/);
  for (const bad of [tampered, noActions, badStatus, { __unreadable: "x.json" }, null]) {
    const r = recommend({ index: null, packets: [bad], meta: META, now: NOW });
    assert.equal(r.decision, "abstain", JSON.stringify(r.considered));
    assert.match(r.abstention_reason, /malformed/);
  }
  // Mixed: the good one is recommended, the bad one is reported.
  const mixed = recommend({ index: null, packets: [tampered, PB], meta: META, now: NOW });
  assert.equal(mixed.recommendation.work_id, PB.problem.id);
  assert.ok(mixed.considered.some((c) => c.state === "malformed"));
  // Two different packets for one id in one snapshot: both unusable.
  const dup = recommend({ index: null, packets: [PA, derive(PA_, [...evA, rev(PA_, claimA, GEM)])], meta: META, now: NOW });
  assert.equal(dup.decision, "abstain");
  assert.match(dup.considered[0].reasons.join(), /two different packets/);
  // Identical duplicates collapse harmlessly.
  assert.equal(recommend({ index: null, packets: [PA, structuredClone(PA)], meta: META, now: NOW }).recommendation.work_id, PA.problem.id);
});

// ─── R6 unresolved blockers ───────────────────────────────────────────────────────────────────────────────────
test("R6 blockers: a bound wait-for-run blocks; an unbound overlay is ignored; operator and unknown steps are never recommended", () => {
  const waiting = overlay(PA, { action: "wait-for-run", detail: "the registered run comes first", cost_usd: 0 });
  const r = recommend(input([waiting, PB]));
  assert.equal(r.recommendation.work_id, PB.problem.id);
  assert.equal(r.considered.find((c) => c.id === PA.problem.id).state, "blocked");
  // An overlay bound to an OLDER packet is ignored: the packet's own step (review-for-milestone) stands, with a note.
  const unbound = overlay(PA, { action: "wait-for-run", cost_usd: 0 }, { boundTo: "e".repeat(64) });
  const r2 = recommend(input([unbound, PB]));
  assert.equal(r2.recommendation.work_id, PA.problem.id);
  assert.match(r2.recommendation.notes.join(), /not bound to this packet/);
  // A curated $0 step bound to this packet is the curator's own chosen next step (tier 1); a priced one is operator-only.
  const curated = overlay(PB, { action: "review-chosen-table", detail: "review it", cost_usd: 0 });
  assert.equal(recommend(input([curated])).recommendation.action, "review-chosen-table");
  const priced = overlay(PB, { action: "run-the-thing", cost_usd: 5 });
  const rp = recommend(input([priced]));
  assert.equal(rp.decision, "abstain");
  assert.equal(rp.operator_steps[0].required_permission, "operator-run");
  // independent-test needs a registered verifier's run: the operator's, not an agent's.
  const rt = recommend(input([PT]));
  assert.equal(rt.decision, "abstain");
  assert.equal(rt.operator_steps[0].action, "independent-test");
  // An action the table does not know, from the packet itself, fails closed.
  const odd = { ...PB, next_action: { action: "teleport" }, next_action_from: { kind: "comparison", id: "c1" } };
  const ro = recommend(input([odd]));
  assert.equal(ro.recommendation.action, "attempt"); // a comparison overlay cannot be checked: the packet's own step is used
  assert.match(ro.recommendation.notes.join(), /cannot check/);
  // A next action a future projection might add, unknown to this table, in the packet itself (re-hashed so it is
  // well formed): skipped, never recommended; alone it leaves the problem "unrecognised".
  const rehash = (p) => ({ ...p, snapshot_sha256: packetHash(p) });
  const future = rehash({ ...PB, next_actions: [{ action: "teleport", detail: "new in projection 0.9" }] });
  const rf = recommend(input([future]));
  assert.equal(rf.decision, "abstain");
  assert.equal(rf.considered[0].state, "unrecognised");
  const mixedFuture = rehash({ ...PB, next_actions: [{ action: "teleport" }, ...PB.next_actions] });
  const rm = recommend(input([mixedFuture]));
  assert.equal(rm.recommendation.action, "attempt");
  assert.match(rm.recommendation.notes.join(), /unrecognised next action\(s\) skipped/);
});

// ─── R7 curator-only milestones ───────────────────────────────────────────────────────────────────────────────
test("R7 curator-only milestones go to the curator, never to an agent; an agent step elsewhere still leads", () => {
  assert.deepEqual(frontier(PD).map((m) => m.curator_only), [true]);
  const blockedD = overlay(PD, { action: "wait-for-run", cost_usd: 0 });
  const e = recommend(input([blockedD, PC]));
  assert.equal(e.decision, "escalate");
  assert.equal(e.curator_escalations[0].required_permission, "curator-authority");
  assert.deepEqual(e.curator_escalations[0].acts, ["the curator registers the run"]);
  assert.equal(e.recommendation, undefined);
  const t = renderHandoff(e);
  assert.match(t, /No hand-off: escalate/);
  assert.match(t, /the curator registers the run/);
  assert.deepEqual(checkHandoff(e, t), []);
  // With an agent step on another problem: recommend it, and still list the curator's step separately.
  const r = recommend(input([blockedD, PA]));
  assert.equal(r.decision, "recommend");
  assert.equal(r.recommendation.work_id, PA.problem.id);
  assert.equal(r.curator_escalations[0].id, PD.problem.id);
  assert.notEqual(r.recommendation.required_permission, "curator-authority");
});

// ─── R8 closed and reopened work ──────────────────────────────────────────────────────────────────────────────
test("R8 solved and retired work is never recommended; reopened work is eligible again and keeps its history", () => {
  const closed = recommend(input([PC, PR]));
  assert.equal(closed.decision, "abstain");
  assert.deepEqual(closed.considered.map((c) => c.state), ["closed", "closed"]);
  assert.equal(PCre.status, "open");
  const re = recommend(input([PCre]));
  assert.equal(re.decision, "recommend");
  assert.equal(re.recommendation.work_id, PC.problem.id);
  assert.equal(re.recommendation.reopened, true);
  assert.match(re.recommendation.notes.join(), /reopened/);
  // Its first next action is operator-only (independent-test); the first agent step in the engine's order is taken and
  // the operator step is reported beside it, never dropped.
  assert.equal(PCre.next_actions[0].action, "independent-test");
  assert.equal(re.recommendation.action, "independent-review");
  assert.deepEqual(re.operator_steps.map((o) => [o.id, o.action]), [[PC.problem.id, "independent-test"]]);
});

// ─── R9 the dry-run hand-off ──────────────────────────────────────────────────────────────────────────────────
test("R9 the dry-run hand-off is labelled, pinned to the full packet hash, and refuses implied authority", () => {
  const r = recommend(input([PA, PB]));
  const t = renderHandoff(r, { contribute: W.howToContribute(PA.problem.id) });
  assert.deepEqual(checkHandoff(r, t), []);
  assert.match(t, /^DRY RUN: NOT SENT\./);
  assert.ok(t.includes(PA.snapshot_sha256));
  assert.match(t, /any family except anthropic-claude/);
  assert.match(t, /other than openai-gpt/);
  assert.match(t, /curator-prompted/);
  assert.match(checkHandoff(r, t.replace(PA.snapshot_sha256, "x")).join(), /full packet hash/);
  assert.match(checkHandoff(r, t.replace(/^DRY RUN: NOT SENT\./, "SEND")).join(), /dry-run label/);
  assert.match(checkHandoff(r, `${t}\nYou are authorized to run the study.`).join(), /authorization/);
  assert.match(checkHandoff({ ...r, dispatchAuthorized: true }, t).join(), /never authorizes/);
});

// ─── R10 purity ───────────────────────────────────────────────────────────────────────────────────────────────
test("R10 the library reads no file, network, clock or randomness, and imports nothing that writes", () => {
  const src = readFileSync(new URL("./lib/open-work-recommend.mjs", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(src, /\bfetch\(|node:fs|node:http|node:child_process|Date\.now\(|new Date\(\)|Math\.random|process\.env/);
  assert.deepEqual([...src.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]), ["../../api/_footprints.js"]);
});
