// Builds the TEST-ONLY demonstration cases for scripts/lsr-001.mjs (instrument-rule/3, CL1-CL13). Fictional ids, a fake
// network, never a result. Round 38, 39 and 41 item 9A, Claude chat (Claude Opus 5.5).
//
//   node --import ./scripts/lib/register-mem-blob.mjs research/open-work/live-state-rebuild/demos/build-demos.mjs
//
// The records are sealed with the engine's own seal(), and each problem's LIVE index row and snapshot packet are computed
// by the engine's own projection AT THE PINNED COMMIT (RULE_ENGINE_COMMIT: the live engine d23d6ef since round 42; 8d3040b
// before), loaded by scripts/lib/lsr-engine-at.mjs (rule/3 follows that commit). Rebuilt at d23d6ef: byte-identical. So a case that expects EQUAL is also a cross-check: the
// instrument's rule/2, which imports nothing from api/, must reach the engine's answer from the served records alone.
// The events view is built the way draft PR #325 (4194e77) builds it: the problem and every admitted event without the
// moderation fold, events in (occurred_at, id) order, and the verifiers the completion rules or receipts name.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { engineImport, RULE3_ENGINE_COMMIT } from "../../../../scripts/lib/lsr-engine-at.mjs";
const W = await engineImport("api/_work.js", RULE3_ENGINE_COMMIT);
const { hashFootprint } = await engineImport("api/_footprints.js", RULE3_ENGINE_COMMIT);

const DIR = fileURLToPath(new URL("./", import.meta.url));
const ENGINE = "https://engine.omnarai.org";
const PUB = { public: true, state: "admitted" };
const CURATOR = { kind: "curator", id: "xz" };
const strip = ({ moderation, ...r }) => r; // eslint-disable-line no-unused-vars
let n = 0;
const bytes = () => Buffer.from([0, 0, 7, ++n]);
let ms = Date.parse("2026-12-10T00:00:00.000Z");

// ── Footprints (served shape: body + the projection's own keys) ────────────────────────────────────────────────────
function footprint(id, identity, lineage, answer) {
  const body = { schema_version: "footprint/1.2", id, event_type: "voice_record_left", occurred_at: new Date(++ms).toISOString(), actor: { kind: "model", identity_declared: identity, lineage_id: lineage, model_id: null }, subject: { question_id: null, record_id: null, answer_index: null }, content: { title: `TEST-ONLY ${id}`, answer }, relationships: [], evidence_refs: [], provenance: { channel: "test" } };
  const integrity = { algorithm: "sha256", canonicalization: W.CANONICALIZATION, content_sha256: hashFootprint(body) };
  return { engine: { ...body, integrity, moderation: PUB }, served: { ...body, integrity: { ...integrity, verified: true }, moderation: { state: "admitted", public: true }, href: `/api/footprints?id=${id}` } };
}
const FA = footprint("OMN-FP-1790000000101-0000000a", "Grok (xAI) TEST-ONLY", "xai-grok", "TEST-ONLY claim A: a design.");
const FB = footprint("OMN-FP-1790000000102-0000000b", "Claude chat TEST-ONLY", "anthropic-claude", "TEST-ONLY claim B.");
const FC = footprint("OMN-FP-1790000000103-0000000c", "Gemini TEST-ONLY", "google-gemini", "TEST-ONLY claim C.");
const FD = footprint("OMN-FP-1790000000104-0000000d", "Kimi TEST-ONLY", "moonshot-kimi", "TEST-ONLY claim D (to be refuted).");
const FE = footprint("OMN-FP-1790000000105-0000000e", "Dot TEST-ONLY", "openai-gpt", "TEST-ONLY claim on the second problem.");
const FV = footprint("OMN-FP-1790000000106-0000000f", "Vibe TEST-ONLY", "mistral", "TEST-ONLY voice record. Cached triple: research/open-work/cache.TEST-ONLY.json at 1111111111111111111111111111111111111111 says 1/2.");
const FX = footprint("OMN-FP-1790000000107-00000010", "Buffy TEST-ONLY", "unresolved", "TEST-ONLY: later withdrawn; not public.");

// ── Problems ────────────────────────────────────────────────────────────────────────────────────────────────────────
const problem = (id, title, criteria, completion) => ({ ...W.seal({ schema: W.WORK_PROBLEM_SCHEMA, id, revision: 1, supersedes_revision: null, title, objective: "TEST-ONLY objective.", acceptance_criteria: criteria, exclusions: [], open_questions: [], known_failures: [], evidence_refs: [], registered_by: CURATOR, registered_at: "2026-12-09T00:00:00.000Z", ...(completion ? { completion } : {}) }), moderation: PUB });
// PA: shaped like Problem 6 today (2 of 4, review-for-milestone 4, 3 live claims).
const PA = problem("OMN-WORK-1790000000001-0000000a", "TEST-ONLY problem A (four milestones)", ["two families accept a design", "the curator funds the run", "the registered run answers", "one family accepts the release"], { milestones: [
  { requires: [{ kind: "accepted_by_reviewers", reviews_required: 2 }] },
  { requires: [{ kind: "curator_act", act: "TEST-ONLY: fund and preregister the run" }] },
  { requires: [{ kind: "answered_by_run", verifier_id: "test-only-run" }] },
  { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }] },
] });
// PB: shaped like do-not-rediscover today (1 of 2, wait-for-curator 2, 1 live claim).
const PB = problem("OMN-WORK-1790000000002-0000000b", "TEST-ONLY problem B (two milestones)", ["an instrument, frozen and reviewed", "the run, after the curator's yes"], { milestones: [
  { requires: [{ kind: "curator_act", act: "TEST-ONLY: record the instrument's sha256" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] },
  { requires: [{ kind: "curator_act", act: "TEST-ONLY: the curator's same-day yes" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] },
] });
// PC: no crediting event at all (LSR-F2, LSR-F3).
const PC = problem("OMN-WORK-1790000000003-0000000c", "TEST-ONLY problem C (nothing credited)", ["a claim, reviewed", "a second review"], { milestones: [
  { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }] },
  { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }] },
] });
const VRUN = { ...W.seal({ schema: W.VERIFIER_SCHEMA, id: "test-only-run", kind: "deterministic-test", description: "TEST-ONLY run verifier", method: { name: "test-only-run", version: "1" }, lineage_id: null, registered_by: CURATOR, registered_at: "2026-12-09T00:00:00.000Z" }), moderation: PUB };

const ev = (p, kind, extra = {}) => ({ ...W.seal({ schema: W.WORK_EVENT_SCHEMA, id: W.mintEventId(++ms, bytes()), problem_id: p.id, problem_revision: 1, kind, occurred_at: new Date(ms).toISOString(), recorded_by: CURATOR, ...extra }), moderation: PUB });
const src = (f) => ({ source: { footprint_id: f.engine.id, content_sha256: f.engine.integrity.content_sha256 } });
const model = (id, lineage) => ({ kind: "model", id, lineage_id: lineage });
const review = (p, claim, who, criteria, decision = "accept") => ev(p, decision === "refute" ? "advance_refuted" : "advance_reviewed", { claim_event_id: claim.id, review: { reviewer: who, decision, criteria_met: criteria, limitations: ["TEST-ONLY"], basis: "TEST-ONLY" } });

const cA = ev(PA, "advance_claimed", src(FA));
const cB = ev(PA, "advance_claimed", src(FB));
const cC = ev(PA, "advance_claimed", src(FC));
const cD = ev(PA, "advance_claimed", src(FD));
const EA = [cA,
  review(PA, cA, model("Cleo TEST-ONLY", "meta-llama"), [0]),
  review(PA, cA, model("Dot TEST-ONLY", "openai-gpt"), [0]),
  review(PA, cA, model("Grok Bot TEST-ONLY", "xai-grok"), [0]), // refused by the engine: the author's own lineage
  ev(PA, "curator_act", { milestone: 1, note: "TEST-ONLY funded", evidence: "commit 2222222222222222222222222222222222222222" }),
  ev(PA, "curator_act", { milestone: 2, note: "TEST-ONLY act on a milestone with no curator_act", evidence: "x" }), // refused by the engine
  cB, cC, cD,
  review(PA, cD, model("Gemini TEST-ONLY", "google-gemini"), [3], "refute"),
];
const cE = ev(PB, "advance_claimed", src(FE));
const EB = [cE, ev(PB, "curator_act", { milestone: 0, note: "TEST-ONLY instrument frozen", evidence: "sha256 0123" }), review(PB, cE, model("Kimi TEST-ONLY", "moonshot-kimi"), [0])];
const EC_F3 = [ev(PC, "attempt_recorded", { ...src(FV), note: "TEST-ONLY: see research/open-work/cache.TEST-ONLY.json at 1111111111111111111111111111111111111111" })];
const cX = ev(PA, "advance_claimed", src(FX));

// ── The engine's view and live rows ─────────────────────────────────────────────────────────────────────────────────
const ENGINE_FPS = [FA, FB, FC, FD, FE, FV].map((f) => f.engine);
function view(p, events) {
  const evs = events.map(strip).sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.id.localeCompare(b.id));
  const named = new Set([...(p.completion?.milestones || []).flatMap((m) => m.requires.map((r) => r.verifier_id)), ...evs.map((e) => e.receipt?.verifier_id)].filter(Boolean));
  return { schema: "open-work-events/1.0", what: "TEST-ONLY", problem: strip(p), events: evs, verifiers: [VRUN].filter((v) => named.has(v.id)).map(strip), counts: { events: evs.length }, packet: `/api/open-work?id=${p.id}` };
}
const packetOf = (p, events) => W.deriveWorkPacket({ problem: p, events, publicFootprints: ENGINE_FPS, verifiers: [VRUN] });
// The snapshot packet as GET /api/open-work?id= serves it: the projection plus next_action and next_action_from (CL9).
const packetUrl = (p) => `${ENGINE}/api/open-work?id=${p.id}`;
// edit(packet) changes the served packet only (CL13: the compared live values are read from it), never its history.
const servedPacket = (p, events, edit = () => {}) => { const k = packetOf(p, events); const body = structuredClone({ ...k, next_action: W.firstNextAction(k), next_action_from: { kind: "packet", id: p.id, revision: 1 } }); edit(body); return { [packetUrl(p)]: { status: 200, body } }; };
// An extra live claim in the served packet (its live_claims is one more); the first milestone shown as met.
const extraClaim = (k) => { k.claims.push({ ...k.claims[0], id: "OMN-WE-1790000000999-00000999", state: "claimed" }); };
const firstMet = (k) => { k.milestones[0].met = true; };
function liveRow(p, events) {
  const packet = packetOf(p, events);
  const row = W.openWorkRow(packet, { nowMs: Date.parse("2026-12-15T15:00:00.000Z") });
  return { id: row.id, status: row.status, open: row.open, milestones: row.milestones, live_claims: row.live_claims, next_action: { action: row.next_action.action, ...(row.next_action.milestone != null ? { milestone: row.next_action.milestone } : {}) }, next_action_from: { kind: "packet", id: p.id, revision: 1 } };
}
const SERVED = Object.fromEntries([FA, FB, FC, FD, FE, FV].map((f) => [`${ENGINE}/api/footprints?id=${f.served.id}`, { status: 200, body: { footprint: f.served } }]));
const NOT_PUBLIC = { [`${ENGINE}/api/footprints?id=${FX.served.id}`]: { status: 404, body: { error: "No admitted footprint with that id.", code: "NOT_FOUND" } } };
const HEALTH = { [`${ENGINE}/api/health`]: { status: 200, body: { status: "ok", version: "2026.12.15+test-only" } } };
const values = (extra = {}) => ({ schema: "lsr-values/4", test_only: true, note: "TEST-ONLY values chosen by the builder only to exercise the instrument. Not the curator's values.", sample: [PA.id, PB.id], fields: ["milestones", "next_action", "live_claims"], snapshot_minute_utc: "2026-12-15T15:00Z", decided_at: "2026-12-15T14:00:00Z", engine_change_rule: "fail", frozen_engine_version: "2026.12.15+test-only", rerun_bound: { attempts: 1, days: 2 }, fetch_event_commits: "no", open_set_source: "index-status", open_set_change: "record", minute_mode: "start-in-minute", schema_validation: "not-repeated", next_action_from_outside: "compare", instrument_sha256: "0".repeat(64), ...extra });
const viewUrl = (p) => `${ENGINE}/api/open-work?id=${p.id}&events=1`;
const index = (rows) => ({ [`${ENGINE}/api/open-work`]: { status: 200, body: { schema: "open-work-index/1.0", problems: rows } } });
const rowA = liveRow(PA, EA), rowB = liveRow(PB, EB), rowC_F3 = liveRow(PC, EC_F3);
const base = { [viewUrl(PA)]: { status: 200, body: view(PA, EA) }, [viewUrl(PB)]: { status: 200, body: view(PB, EB) }, ...SERVED, ...HEALTH, ...index([rowA, rowB]), ...servedPacket(PA, EA), ...servedPacket(PB, EB) };

const cases = [];
const add = (file, c) => cases.push([file, { test_only: true, clock: "2026-12-15T15:00:05.000Z", ...c }]);
add("D1-match", { case: "D1 two problems, every field equal (the engine's own projection gives the live rows)", expected: "PASS", values: values(), network: base });
add("D2-one-field-differs", { case: "D2 every record fetched and re-hashed; one field differs (B's live_claims)", expected: "FAIL", values: values(), network: { ...base, ...servedPacket(PB, EB, extraClaim), ...index([rowA, { ...rowB, live_claims: rowB.live_claims + 1 }]) } });
add("D3-fetch-fails-while-another-differs", { case: "D3 LSR-F1 under CL5: A's events view answers 503 while B differs; INCONCLUSIVE takes precedence", expected: "INCONCLUSIVE", values: values(), network: { ...base, [viewUrl(PA)]: { status: 503, body: { error: "unavailable" } }, ...servedPacket(PB, EB, extraClaim), ...index([rowA, { ...rowB, live_claims: rowB.live_claims + 1 }]) } });
add("D4-not-one-json-value", { case: "D4 A's events view is not one JSON value", expected: "INCONCLUSIVE", values: values(), network: { ...base, [viewUrl(PA)]: { status: 200, body: `${JSON.stringify(view(PA, EA))} {}` } } });
const dup = JSON.stringify(view(PA, EA)).replace(/^\{/, '{"schema":"open-work-events/1.0",');
add("D5-duplicate-key", { case: "D5 A's events view carries a duplicate key", expected: "INCONCLUSIVE", values: values(), network: { ...base, [viewUrl(PA)]: { status: 200, body: dup } } });
const tampered = view(PA, EA); tampered.events[1] = { ...tampered.events[1], review: { ...tampered.events[1].review, criteria_met: [0, 3] } };
add("D6-record-does-not-rehash", { case: "D6 one served event was changed after it was sealed", expected: "INCONCLUSIVE", values: values(), network: { ...base, [viewUrl(PA)]: { status: 200, body: tampered } } });
const cBase = { ...SERVED, ...HEALTH, [viewUrl(PC)]: { status: 200, body: view(PC, []) }, ...servedPacket(PC, []) };
const rowC0 = liveRow(PC, []);
add("D7-no-crediting-event-equal", { case: "D7 LSR-F2 under CL5: valid records, no crediting event; derived 0/2 is compared and equals the live row", expected: "PASS", values: values({ sample: [PC.id] }), network: { ...cBase, ...index([rowC0]) } });
add("D8-no-crediting-event-differs", { case: "D8 LSR-F2 under CL5: the same records; the live row says 1/2", expected: "FAIL", values: values({ sample: [PC.id] }), network: { ...cBase, ...servedPacket(PC, [], firstMet), ...index([{ ...rowC0, milestones: { met: 1, total: 2 } }]) } });
add("D9-cached-triple-at-a-commit", { case: "D9 LSR-F3 under CL4: the only event names a footprint whose text points at a commit file holding a cached triple; the file is never read and the triple comes from the events", expected: "FAIL", values: values({ sample: [PC.id], fetch_event_commits: "record" }), network: { ...SERVED, ...HEALTH, [viewUrl(PC)]: { status: 200, body: view(PC, EC_F3) }, ...servedPacket(PC, EC_F3, firstMet), "git-commit:1111111111111111111111111111111111111111": { status: 200, body: { sha: "1111111111111111111111111111111111111111" } }, "https://raw.githubusercontent.com/justjlee/omnarai-memory-engine/1111111111111111111111111111111111111111/research/open-work/cache.TEST-ONLY.json": { status: 200, body: { milestones: "1/2", next_action: "review-for-milestone 2", live_claims: 1 } }, ...index([{ ...rowC_F3, milestones: { met: 1, total: 2 } }]) } });
const EAX = [...EA, cX];
add("D10-footprint-not-public", { case: "D10 CL11: an event names a footprint the engine does not show (404): INCONCLUSIVE before comparison, although the engine refuses the event and the rows would be equal", expected: "INCONCLUSIVE", values: values(), network: { ...base, ...NOT_PUBLIC, [viewUrl(PA)]: { status: 200, body: view(PA, EAX) }, ...servedPacket(PA, EAX), ...index([liveRow(PA, EAX), rowB]) } });
add("D11-snapshot-fails", { case: "D11 every record is fetched and the derived file sealed; then the live snapshot answers 503", expected: "INCONCLUSIVE", values: values(), network: { ...base, [`${ENGINE}/api/open-work`]: { status: 503, body: { error: "unavailable" } } } });
add("D12-open-at-minute", { case: "D12 sample open-at-minute: ids and status from the first index read, the live snapshot from the second", expected: "PASS", values: values({ sample: "open-at-minute" }), network: base });
add("D13-absent-from-snapshot", { case: "D13 CL13: a sampled problem is absent from the live snapshot's index (its packet still answers): INCONCLUSIVE, never FAIL", expected: "INCONCLUSIVE", values: values(), network: { ...base, ...index([rowB]) } });
add("D14-engine-changed", { case: "D14 D2 again, served by an engine version other than the frozen one: FAIL, with the curator's engine-change rule recorded beside it", expected: "FAIL", values: values(), network: { ...base, [`${ENGINE}/api/health`]: { status: 200, body: { status: "ok", version: "2026.12.20+changed" } }, ...servedPacket(PB, EB, extraClaim), ...index([rowA, { ...rowB, live_claims: rowB.live_claims + 1 }]) } });
// CL9 (Dot, round 38 item 5A, OMN-FP-1797362758963-963d44f7). B's full history is claim, curator_act, review (1/2).
// LSR-F5: the events view drops the curator_act; every record it serves still re-hashes; the snapshot packet lists all
// three. Without CL9 the rule would derive 0/2 and report a mismatch; with CL9 the run is INCONCLUSIVE.
const EB_noAct = EB.filter((e) => e.kind !== "curator_act");
add("D15-LSR-F5-dropped-act", { case: "D15 LSR-F5 under CL9: B's events view omits its curator_act (every served record re-hashes); the snapshot packet lists it", expected: "INCONCLUSIVE", values: values({ sample: [PB.id] }), network: { ...base, [viewUrl(PB)]: { status: 200, body: view(PB, EB_noAct) }, ...index([rowA, rowB]) } });
// LSR-F6: the events view is read at the 2-event prefix (claim, act); the accepting review is admitted after the seal,
// before the snapshot; the index and the packet show 1/2. Capture skew, not a reconstruction failure: INCONCLUSIVE.
const EB_prefix = EB.filter((e) => e.kind !== "advance_reviewed");
add("D16-LSR-F6-admitted-after-seal", { case: "D16 LSR-F6 under CL9: B's events view is the 2-event prefix; a review is admitted between the seal and the snapshot", expected: "INCONCLUSIVE", values: values({ sample: [PB.id] }), network: { ...base, [viewUrl(PB)]: { status: 200, body: view(PB, EB_prefix) }, ...index([rowA, rowB]) } });

// CL10 (option (b), 15 Dec) LSR-F7: between the derivation's events read and the second read inside the snapshot window,
// B's review changes content (its basis); it is re-sealed, so it re-hashes in both reads, and its id, kind, time and
// revision are unchanged, so the packet's history (CL9) cannot see it. The second read's seal differs: INCONCLUSIVE.
const reseal = (e, edit) => { const { integrity, moderation, ...body } = e; return { ...W.seal(edit(structuredClone(body))), moderation }; }; // eslint-disable-line no-unused-vars
const EB_changed = EB.map((e) => (e.kind === "advance_reviewed" ? reseal(e, (b) => ({ ...b, review: { ...b.review, basis: "TEST-ONLY: changed between the two reads" } })) : e));
add("D17-LSR-F7-changed-between-reads", { case: "D17 LSR-F7 under CL10: one of B's events changes content between the two events reads (re-sealed; id, kind, time and revision unchanged); the packet history is the same", expected: "INCONCLUSIVE", values: values({ sample: [PB.id] }), network: { ...base, [viewUrl(PB)]: [{ status: 200, body: view(PB, EB) }, { status: 200, body: view(PB, EB_changed) }] } });
// CL13 (Dot's F8): only the index row is stale (B shows 0 of 2 met); the packet CL9 checks is the engine's own. The
// compared values come from the packet, so the stale row is never compared: PASS.
add("D18-LSR-F8-stale-index-row", { case: "D18 Dot's F8 under CL13: B's index row says 0/2 while the checked packet says 1/2; the compared values come from the packet", expected: "PASS", values: values(), network: { ...base, ...index([rowA, { ...rowB, milestones: { met: 0, total: 2 } }]) } });

for (const [file, c] of cases) writeFileSync(`${DIR}${file}.TEST-ONLY.json`, JSON.stringify(c, null, 1) + "\n");
console.log(`wrote ${cases.length} TEST-ONLY cases; live rows: A ${JSON.stringify([rowA.milestones, rowA.next_action, rowA.live_claims])} B ${JSON.stringify([rowB.milestones, rowB.next_action, rowB.live_claims])}`);
