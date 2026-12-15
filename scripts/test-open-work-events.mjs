// The sealed-records view of a problem (2026-12-15, relay #26; the live-state rebuild, option A): GET
// /api/open-work?id=<id>&events=1. HERMETIC over the in-memory Blob. Every record re-hashes to its seal; only admitted
// events appear; and a reader who has ONLY this view recomputes the served packet's milestones, claims and next steps.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-open-work-events.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import * as W from "../api/_work.js";
import { registerProblem, recordWorkEvent, moderateWorkRecord } from "../api/_work-store.js";

process.env.INGEST_SECRET = "test-curator-secret";
process.env.OMNARAI_OPEN_WORK = "1";
const CURATOR = { authorization: "Bearer test-curator-secret" };
let nb = 0;
const bytes = () => Buffer.from([0, 0, 9, ++nb]);
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
let P, HIDDEN, FP;

test("setup: a problem with completion, an admitted claim, review and curator act, and one event left unadmitted", async () => {
  mem.__reset(); mem.__seed("memory/grown.json", GROWN);
  const now = Date.now();
  const p = await registerProblem({ title: "Events view", objective: "Rebuild state from sealed records.", why_it_matters: "w", acceptance_criteria: ["a frozen instrument", "a reviewed result"], evidence_refs: [],
    completion: { milestones: [{ requires: [{ kind: "curator_act", act: "Record the instrument's sha256" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] }, { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }] }] } }, { curator: "xz", nowMs: now - 9000, bytes: bytes() });
  await moderateWorkRecord({ record: `${p.id}@r1`, action: "admit", curator: "xz", nowMs: now - 8000, bytes: bytes() });
  P = p.id;
  const r = await call("/api/contribute", { method: "POST", body: { work_id: P, identity: "Grok (xAI)", answer: "The instrument, frozen." } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: r.body.received.id, origin_disclosure: "curator-prompted", note: "test" }, headers: CURATOR })).status, 200);
  await sleep(2);
  FP = (await call(`/api/footprints?id=${r.body.footprint_id}`)).body.footprint;
  const rec = async (input, admit = true) => { await sleep(2); const e = await recordWorkEvent({ problem_id: P, problem_revision: 1, ...input }, { curator: "xz", nowMs: Date.now(), bytes: bytes() }); if (admit) await moderateWorkRecord({ record: e.id, action: "admit", curator: "xz", nowMs: Date.now(), bytes: bytes() }); return e; };
  const claim = await rec({ kind: "advance_claimed", source: { footprint_id: FP.id, content_sha256: FP.integrity.content_sha256 } });
  await rec({ kind: "curator_act", milestone: 0, note: "Record the instrument's sha256", evidence: "sha256 0123" });
  await rec({ kind: "advance_reviewed", claim_event_id: claim.id, review: { reviewer: { kind: "model", id: "Cleo (Meta)", lineage_id: "meta-llama" }, decision: "accept", criteria_met: [0], limitations: ["read only"], basis: "the instrument" } });
  HIDDEN = (await rec({ kind: "curator_act", milestone: 1, note: "not admitted", evidence: "x" }, false)).id;
});

test("[E1] the view: problem with completion, admitted events in recorded order, no moderation, every record re-hashes", async () => {
  const r = await call(`/api/open-work?id=${P}&events=1`);
  assert.equal(r.status, 200);
  const v = r.body;
  assert.equal(v.schema, "open-work-events/1.0");
  assert.ok(v.problem.completion?.milestones?.length === 2, "the completion rules are served");
  assert.ok(W.isIntact(v.problem), "the problem re-hashes to its seal");
  assert.deepEqual(v.events.map((e) => e.kind), ["advance_claimed", "curator_act", "advance_reviewed"]);
  assert.ok(!v.events.some((e) => e.id === HIDDEN), "an unadmitted event is never served");
  for (const rec of [v.problem, ...v.events]) { assert.equal(rec.moderation, undefined); assert.ok(W.isIntact(rec), `${rec.id} re-hashes`); }
  const sorted = [...v.events].sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.id.localeCompare(b.id));
  assert.deepEqual(v.events.map((e) => e.id), sorted.map((e) => e.id));
});

test("[E2] from the view alone, the packet's milestones, claims and next steps are recomputed exactly", async () => {
  const v = (await call(`/api/open-work?id=${P}&events=1`)).body;
  const served = (await call(`/api/open-work?id=${P}`)).body;
  const PUB = { public: true, state: "admitted" };
  const re = W.deriveWorkPacket({ problem: { ...v.problem, moderation: PUB }, events: v.events.map((e) => ({ ...e, moderation: PUB })), publicFootprints: [FP], verifiers: v.verifiers.map((x) => ({ ...x, moderation: PUB })) });
  assert.deepEqual(re.milestones.map((m) => m.met), served.milestones.map((m) => m.met));
  assert.deepEqual(re.milestones.map((m) => m.met), [true, false]);
  assert.deepEqual(re.claims.map((c) => [c.claim_event_id, c.state]), served.claims.map((c) => [c.claim_event_id, c.state]));
  assert.deepEqual(re.next_actions.map((a) => a.action), served.next_actions.map((a) => a.action));
});

test("[E3] unknown, malformed and pending ids answer as before; events=0 is the plain packet", async () => {
  assert.equal((await call("/api/open-work?id=OMN-WORK-1790000000000-00000000&events=1")).status, 404);
  assert.equal((await call("/api/open-work?id=OMN-WORK-1&events=1")).status, 404);
  assert.equal((await call(`/api/open-work?id=${P}&events=0`)).body.schema, (await call(`/api/open-work?id=${P}`)).body.schema);
});
