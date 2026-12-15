#!/usr/bin/env node
// Builds the TEST-ONLY demonstration cases for scripts/lsr-001.mjs: a fake network in which every footprint and
// sealed record re-hashes correctly, so each case fails or passes for the one reason it names.
// Run from the repository root: node research/open-work/live-state-rebuild/demos/build-demos.mjs
// Every id below is fictional (OMN-…-0000…). Nothing here is a result.
import { writeFileSync } from "node:fs";
import { canonicalJSON, footprintHash, sealedHash, ENGINE, GITHUB_API } from "../../../../scripts/lsr-001.mjs";

const DIR = new URL(".", import.meta.url).pathname;
const P = "OMN-WORK-1797000000001-aaaaaaa1";
const COMMIT = "0123456789abcdef0123456789abcdef01234567";

function footprint(id, identity, lineage, text, at) {
  const body = {
    schema_version: "footprint/1.2", id, event_type: "voice_record_left", occurred_at: at,
    actor: { identity_declared: identity, lineage_id: lineage, lineage_resolution: "declared-name-match", provider: null, model_id: null, actor_kind: "synthetic" },
    subject: { question_id: null, claim_id: null, record_id: null },
    content: { answer: text, stance: null, summary: null, conditions: [], justification: null, title: `TEST-ONLY ${id}` },
    relationships: { cites: [], challenges: [], extends: [], encountered: [], responds_to: [P] },
    evidence_refs: [], provenance: { channel: "test", source_contribution_id: null, client: null, submitted_by: null, recorded_at: at, submission: null },
  };
  const h = footprintHash(body);
  // What /api/footprints?id= serves: the body plus the projection's own keys (href, position, folded moderation).
  const served = { ...body, moderation: { state: "admitted", public: true, birth_state: "pending", reviewed_at: at, state_since: at }, integrity: { algorithm: "sha256", canonicalization: "sorted-keys-json/1", content_sha256: h, verified: true }, href: `/api/footprints?id=${id}` };
  return { id, h, served };
}
const sealed = (rec) => ({ ...rec, integrity: { canonicalization: "sorted-keys-json/1", content_sha256: sealedHash(rec) } });

const FP1 = footprint("OMN-FP-1797000000100-0000aaa1", "Builder (Gemini)", "google-gemini", `TEST-ONLY instrument built at commit ${COMMIT}.`, "2026-12-01T10:00:00.000Z");
const FP2 = footprint("OMN-FP-1797000000200-0000aaa2", "Reviewer (Mistral)", "mistral-ai", "TEST-ONLY review: ACCEPT for milestone 1.", "2026-12-02T10:00:00.000Z");

const problemRecord = sealed({
  schema: "work-problem/1.0", id: P, revision: 1, supersedes_revision: null, registered_by: { kind: "curator", id: "curator" }, title: "TEST-ONLY problem", objective: "TEST-ONLY", acceptance_criteria: ["M1: instrument frozen", "M2: the run"],
  exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_at: "2026-11-30T10:00:00.000Z",
  completion: { milestones: [{ requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }] }, { requires: [{ kind: "curator_act", act: "records the run's hashes" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] }] },
});
const E1 = sealed({ schema: "work-event/1.0", id: "OMN-WE-1797000000300-0000bbb1", problem_id: P, problem_revision: 1, kind: "advance_claimed", occurred_at: "2026-12-01T11:00:00.000Z", source: { footprint_id: FP1.id, content_sha256: FP1.h }, claim_kind: "advance", recorded_by: { kind: "curator", id: "curator" } });
const E2 = sealed({ schema: "work-event/1.0", id: "OMN-WE-1797000000400-0000bbb2", problem_id: P, problem_revision: 1, kind: "advance_reviewed", occurred_at: "2026-12-02T11:00:00.000Z", claim_event_id: E1.id, source: { footprint_id: FP2.id, content_sha256: FP2.h }, review: { decision: "accept", reviewer: { id: "Reviewer (Mistral)", kind: "model", lineage_id: "mistral-ai" }, criteria_met: [0], limitations: ["TEST-ONLY"], basis: "TEST-ONLY" }, recorded_by: { kind: "curator", id: "curator" } });

// The brief: its computed fields are deliberately WRONG, so a script that read them would be caught (V2).
const brief = {
  problem: { ...Object.fromEntries(Object.entries(problemRecord).filter(([k]) => !["completion", "integrity"].includes(k))), content_sha256: problemRecord.integrity.content_sha256 },
  milestones: [{ met: true }, { met: true }], next_action: { action: "read-closing-record" }, next_actions: [], claims: [{}, {}, {}],
  sources: [FP1, FP2].map((f) => ({ footprint_id: f.id, content_sha256: f.h, href: `/api/footprints?id=${f.id}` })).sort((a, b) => a.footprint_id.localeCompare(b.footprint_id)),
};
const liveRow = { id: P, status: "open", milestones: { met: 1, total: 2 }, next_action: { action: "wait-for-curator", milestone: 2 }, next_action_from: "packet", live_claims: 1 };

function network({ row = liveRow, fp2Status = 200 } = {}) {
  return {
    [`${ENGINE}/api/health`]: { status: 200, body: { status: "ok", version: "2026.12.15+test000" } },
    [`${ENGINE}/api/open-work`]: { status: 200, body: { problems: [row] } },
    [`${ENGINE}/api/open-work?id=${P}&format=brief`]: { status: 200, body: brief },
    [`${ENGINE}/api/footprints?id=${FP1.id}`]: { status: 200, body: { footprint: FP1.served, edges: [], referenced_by: [] } },
    [`${ENGINE}/api/footprints?id=${FP2.id}`]: fp2Status === 200 ? { status: 200, body: { footprint: FP2.served, edges: [], referenced_by: [] } } : { status: fp2Status, body: { error: "unavailable" } },
    [`${GITHUB_API}${COMMIT}`]: { status: 200, body: { sha: COMMIT } },
    // The page commissioned under option A (curator's choice, 15 Dec 2026). Not deployed yet: live it answers 400 today.
    [`${ENGINE}/api/open-work?id=${P}&format=events`]: { status: 200, body: { problem: problemRecord, events: [E1, E2] } },
  };
}
const values = (over = {}) => ({
  schema: "lsr-values/1", test_only: true, note: "TEST-ONLY demonstration values; the real ones are the curator's.",
  sample: [P], fields: ["milestones", "next_action", "live_claims"], snapshot_minute_utc: "2026-12-15T12:00Z", decided_at: "2026-12-15T09:00:00Z",
  commit_policy: "fetch", engine_change_rule: "fail", event_source: "sealed-events-route", underivable_counts_as: "FAIL", instrument_sha256: "0".repeat(64), ...over,
});
const cases = [
  { file: "D1-match.TEST-ONLY.json", case: "D1 match: every field derived from events equals the live snapshot", expected: "PASS", values: values(), network: network() },
  { file: "D2-mismatch.TEST-ONLY.json", case: "D2 mismatch: the live snapshot shows 2 live claims; events give 1", expected: "FAIL", values: values(), network: network({ row: { ...liveRow, live_claims: 2 } }) },
  { file: "D3-incomplete.TEST-ONLY.json", case: "D3 incomplete: one source footprint answers HTTP 503", expected: "INCONCLUSIVE", values: values(), network: network({ fp2Status: 503 }) },
  { file: "D4-footprints-only.TEST-ONLY.json", case: "D4 CL2 as worded (footprints only): the triple is underivable, so every field fails with its reason", expected: "FAIL", values: values({ event_source: "footprints-only" }), network: network() },
];
for (const c of cases) {
  const { file, ...rest } = c;
  writeFileSync(DIR + file, JSON.stringify({ test_only: true, ...rest }, null, 1) + "\n");
  console.log(file);
}
void canonicalJSON;
