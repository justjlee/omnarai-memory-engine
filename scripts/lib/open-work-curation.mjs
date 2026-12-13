// Two curator steps the work model always supported but no command recorded (hand-over OMN-HO-2026-11-29, WS2.1 and
// WS2.2; xz's decisions C-3 and C-4): a new REVISION of a problem, and an independent REVIEW of a tested claim.
// Used by scripts/open-work-curator.mjs `revise` and `review`. Both are append-only: a revision is a new write-once
// record that supersedes the previous one (nothing is edited), and a review is a new advance_reviewed event.
// Both are planned first (no write) and show what the projection would do with them, so the curator sees the effect
// before saying yes. Neither sets a milestone or a claim state: the projection derives those (api/_work.js).
import { loadPublicWork, registerProblem, recordWorkEvent, moderateWorkRecord, getDefaultWorkStore, PROBLEMS_PREFIX, listComparisonVersions, recordComparison, loadComparisonBundles } from "../../api/_work-store.js";
import { COMPARISON_SCHEMA, validateComparison, comparisonInputKey, deriveComparisons } from "../../api/_work-compare.js";
import { seal, validateProblem, validateEvent, deriveWorkPacket, WORK_PROBLEM_SCHEMA, WORK_EVENT_SCHEMA, WORK_PROBLEM_ID_RE, WORK_EVENT_ID_RE } from "../../api/_work.js";
import { buildClosingRecord } from "../../api/_work-completion.js";

export class CurationError extends Error {
  constructor(errors) { super(errors.join("; ")); this.errors = errors; }
}

const PROBLEM_FIELDS = ["title", "objective", "why_it_matters", "success_contract", "completion", "acceptance_criteria", "exclusions", "open_questions", "known_failures", "evidence_refs"];
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function packetFor(pub, problem, extraEvents = []) {
  return deriveWorkPacket({ problem, events: [...pub.events.filter((e) => e.problem_id === problem.id), ...extraEvents], publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results });
}
const stateOf = (packet) => ({
  revision: packet.problem.revision,
  status: packet.status,
  // What completes each milestone, as the engine reads it (so a dry run shows a declared `completion` took effect).
  kinds: packet.milestones.map((m) => m.kinds.join("+")),
  milestones_met: packet.milestones.filter((m) => m.met).map((m) => m.index),
  claims: packet.claims.map((c) => ({ claim_event_id: c.claim_event_id, state: c.state, tests: c.tests.length, reviews: c.reviews.length })),
  candidates: packet.candidates.map((c) => c.state),
});

/**
 * Plan revision n+1 of a public problem from a draft file. The draft names the revision it revises and that
 * revision's content hash, so a draft written against an older revision is refused rather than applied to a newer one.
 * Guards, because events and reviews point into a problem by index: acceptance_criteria must stay identical (reviews'
 * criteria_met are indices into them) unless allowCriteriaChange; success-contract candidates may be reworded or
 * appended, never removed or reordered by count (claims carry candidate indices).
 * Draft: { revises: {id, revision, content_sha256}, rationale, <every problem field of the new revision> }.
 */
export async function planRevision(draft, { curator = "xz", allowCriteriaChange = false, store = getDefaultWorkStore(), footprintStore } = {}) {
  const e = [];
  const base = draft?.revises || {};
  if (!WORK_PROBLEM_ID_RE.test(base.id || "")) e.push("revises.id must be a problem id");
  if (!Number.isInteger(base.revision) || base.revision < 1) e.push("revises.revision must be the revision this draft replaces");
  if (!/^[0-9a-f]{64}$/.test(base.content_sha256 || "")) e.push("revises.content_sha256 must be that revision's content hash");
  if (typeof draft?.rationale !== "string" || !draft.rationale.trim()) e.push("rationale: say in words why this revision exists (it goes in the decision log)");
  for (const k of Object.keys(draft || {})) if (!["revises", "rationale", ...PROBLEM_FIELDS].includes(k)) e.push(`unknown field ${k}`);
  if (e.length) throw new CurationError(e);

  const pub = await loadPublicWork({ store, ...(footprintStore ? { footprintStore } : {}) });
  const current = pub.problems.find((p) => p.id === base.id);
  if (!current) throw new CurationError([`${base.id} is not a public problem`]);
  if (current.revision !== base.revision) throw new CurationError([`the draft revises r${base.revision}, but the public revision is r${current.revision}: rewrite it against r${current.revision}`]);
  if (current.integrity.content_sha256 !== base.content_sha256) throw new CurationError([`r${base.revision}'s content hash is ${current.integrity.content_sha256}, not ${base.content_sha256}`]);
  const next = current.revision + 1;
  const existing = (await store.listAll(`${PROBLEMS_PREFIX}${current.id}/`)).map((b) => b.pathname);
  if (existing.includes(`${PROBLEMS_PREFIX}${current.id}/r${next}.json`)) throw new CurationError([`r${next} already exists (perhaps registered but not admitted): admit or reject it, do not write another`]);

  const input = { id: current.id, revision: next };
  for (const k of PROBLEM_FIELDS) if (draft[k] !== undefined) input[k] = draft[k];
  for (const k of ["title", "objective", "acceptance_criteria"]) if (input[k] === undefined) e.push(`${k} is required (a revision restates the whole problem)`);
  if (!allowCriteriaChange && !same(input.acceptance_criteria, current.acceptance_criteria)) e.push("acceptance_criteria differ from the current revision; reviews point at them by index (pass allowCriteriaChange only with a decision-log entry that says why)");
  const oldC = current.success_contract?.candidates || [], newC = input.success_contract?.candidates || [];
  if (newC.length < oldC.length) e.push(`success_contract.candidates: ${oldC.length} → ${newC.length}; candidates may be reworded or added, never removed (claims point at them by index)`);
  if (e.length) throw new CurationError(e);

  const preview = seal({ schema: WORK_PROBLEM_SCHEMA, ...input, supersedes_revision: current.revision, exclusions: input.exclusions ?? [], open_questions: input.open_questions ?? [], known_failures: input.known_failures ?? [], evidence_refs: input.evidence_refs ?? [], registered_by: { kind: "curator", id: curator }, registered_at: new Date().toISOString() });
  const invalid = validateProblem(preview);
  if (invalid.length) throw new CurationError(invalid);

  const changes = [];
  for (const k of PROBLEM_FIELDS) {
    if (k === "success_contract" && input.success_contract && current.success_contract) {
      for (const sk of new Set([...Object.keys(current.success_contract), ...Object.keys(input.success_contract)])) {
        if (sk === "candidates") {
          newC.forEach((t, i) => { if (t !== oldC[i]) changes.push({ field: `success_contract.candidates[${i}]`, before: oldC[i] ?? null, after: t }); });
        } else if (!same(current.success_contract[sk], input.success_contract[sk])) changes.push({ field: `success_contract.${sk}`, before: current.success_contract[sk] ?? null, after: input.success_contract[sk] ?? null });
      }
      continue;
    }
    const before = current[k] ?? (["exclusions", "open_questions", "known_failures", "evidence_refs"].includes(k) ? [] : null);
    const after = input[k] ?? (["exclusions", "open_questions", "known_failures", "evidence_refs"].includes(k) ? [] : null);
    if (!same(before, after)) changes.push({ field: k, before, after });
  }
  if (!changes.length) throw new CurationError(["the draft changes nothing"]);

  // What the projection would show under the new revision: every earlier event must still apply.
  const before = stateOf(packetFor(pub, current));
  const after = stateOf(packetFor(pub, { ...preview, moderation: { public: true } }));
  return { input, rationale: draft.rationale, base: { id: current.id, revision: current.revision, content_sha256: current.integrity.content_sha256 }, next_revision: next, changes, projection: { before, after } };
}

/** Write a planned revision. It is PRIVATE until the curator admits `<id>@r<n>`; nothing public changes before that. */
export async function registerRevision(plan, { curator = "xz", nowMs = Date.now(), store = getDefaultWorkStore() } = {}) {
  return registerProblem(plan.input, { curator, nowMs, store });
}

/**
 * Plan an advance_reviewed event: an independent review of a tested claim. The draft:
 * { problem_id, claim_event_id, review: {reviewer:{kind,id,lineage_id}, decision, criteria_met, limitations, basis}, note?, source_footprint_id? }
 * source_footprint_id (added 2026-11-29): the ADMITTED footprint in which an outside reviewer wrote the review. The event then
 * cites it (hash-bound), and the reviewer named must be that footprint's declared author and lineage.
 * The projection decides what it changes (claim tested → reviewed on an accept; a milestone only for the criteria the
 * review lists). Refused here if the projection would refuse it, so a dry run says why before anything is written.
 */
export async function planReview(draft, { curator = "xz", store = getDefaultWorkStore(), footprintStore } = {}) {
  const e = [];
  if (!WORK_PROBLEM_ID_RE.test(draft?.problem_id || "")) e.push("problem_id must be a problem id");
  if (!WORK_EVENT_ID_RE.test(draft?.claim_event_id || "")) e.push("claim_event_id must be the claim's event id");
  if (!draft?.review || typeof draft.review !== "object") e.push("review is required");
  for (const k of Object.keys(draft || {})) if (!["problem_id", "claim_event_id", "review", "note", "source_footprint_id"].includes(k)) e.push(`unknown field ${k}`);
  if (e.length) throw new CurationError(e);

  const pub = await loadPublicWork({ store, ...(footprintStore ? { footprintStore } : {}) });
  const problem = pub.problems.find((p) => p.id === draft.problem_id);
  if (!problem) throw new CurationError([`${draft.problem_id} is not a public problem`]);
  const beforePacket = packetFor(pub, problem);
  const claim = beforePacket.claims.find((c) => c.claim_event_id === draft.claim_event_id);
  if (!claim) throw new CurationError([`${draft.claim_event_id} is not a public claim on ${draft.problem_id}`]);
  if (claim.reviews.some((r) => r.reviewer.id === draft.review.reviewer?.id && r.decision === draft.review.decision)) throw new CurationError([`${draft.review.reviewer?.id} already has a recorded ${draft.review.decision} on this claim: one review per reviewer and decision`]);

  let source = null;
  if (draft.source_footprint_id != null) {
    const fp = pub.publicFootprints.find((f) => f.id === draft.source_footprint_id);
    if (!fp) throw new CurationError([`${draft.source_footprint_id} is not an admitted public footprint`]);
    const r = draft.review.reviewer || {};
    if (fp.actor?.identity_declared !== r.id) throw new CurationError([`the footprint was written by "${fp.actor?.identity_declared}", not "${r.id}": the reviewer named must be its author`]);
    if (r.kind === "model" && fp.actor?.lineage_id !== r.lineage_id) throw new CurationError([`the footprint's lineage is ${fp.actor?.lineage_id}, not ${r.lineage_id}`]);
    source = { footprint_id: fp.id, content_sha256: fp.integrity.content_sha256 };
  }
  const input = { problem_id: problem.id, problem_revision: problem.revision, kind: "advance_reviewed", claim_event_id: claim.claim_event_id, review: draft.review, ...(source ? { source } : {}), ...(draft.note != null ? { note: draft.note } : {}) };
  // The event exactly as it would be stored, with a stand-in id and time just after everything already public.
  const lastAt = [problem.registered_at, ...pub.events.filter((x) => x.problem_id === problem.id).map((x) => x.occurred_at)].sort().at(-1);
  const at = new Date(Math.max(Date.now(), Date.parse(lastAt) + 1)).toISOString();
  const preview = seal({ schema: WORK_EVENT_SCHEMA, id: "OMN-WE-0000000000000-00000000", problem_id: input.problem_id, problem_revision: input.problem_revision, kind: input.kind, occurred_at: at, recorded_by: { kind: "curator", id: curator }, claim_event_id: input.claim_event_id, review: input.review, ...(input.source ? { source: input.source } : {}), ...(input.note != null ? { note: input.note } : {}) });
  const invalid = validateEvent(preview);
  if (invalid.length) throw new CurationError(invalid);
  const afterPacket = packetFor(pub, problem, [{ ...preview, moderation: { public: true } }]);
  const effect = afterPacket.history.find((h) => h.event_id === preview.id) || { effect: "refused", reason: "not in history" };
  if (effect.effect === "refused") throw new CurationError([`the projection would refuse this review: ${effect.reason}`]);
  return { input, effect, projection: { before: stateOf(beforePacket), after: stateOf(afterPacket) } };
}

/** Write a planned review and admit it (the same two steps record-receipt takes). */
export async function recordReview(plan, { curator = "xz", nowMs = Date.now(), store = getDefaultWorkStore(), admitNote = null } = {}) {
  const ev = await recordWorkEvent(plan.input, { curator, nowMs, store });
  await moderateWorkRecord({ record: ev.id, action: "admit", curator, note: admitNote, nowMs: nowMs + 1 }, { store });
  return ev;
}

// ── Comparisons (2026-12-01, field handoff) ─────────────────────────────────────────────────────────────────
// A sourced comparison of a claim's registered forecast with a rival (api/_work-compare.js). Planned first with no
// write: the plan resolves every hash from the PUBLIC record (the claim's content hash, each receipt's hash), validates
// the record, and computes exactly what readers would see once it is admitted, from the sealed result bundles. Recording
// writes it PRIVATE (work/comparisons/…); it shows nowhere until `admit <OMN-WC-…>`, a separate curator decision.
// Draft: { problem_id, claim_event_id, series, basis, rules_version, runs: [receipt ids], original: {label},
//          rival: {label, statement, predictions, stated_in, introduced_by}, arms, reviews: [{event_id, read_runs, scope}], note }
const DRAFT_KEYS = ["problem_id", "claim_event_id", "series", "basis", "rules_version", "runs", "original", "rival", "arms", "reviews", "note", "_comment"];
export async function planComparison(draft, { curator = "xz", nowMs = Date.now(), store = getDefaultWorkStore(), footprintStore } = {}) {
  const e = [];
  for (const k of Object.keys(draft || {})) if (!DRAFT_KEYS.includes(k)) e.push(`unknown field ${k}`);
  if (!WORK_PROBLEM_ID_RE.test(draft?.problem_id || "")) e.push("problem_id must be a problem id");
  if (!WORK_EVENT_ID_RE.test(draft?.claim_event_id || "")) e.push("claim_event_id must be the claim's OMN-WE id");
  if (!Array.isArray(draft?.runs) || !draft.runs.length) e.push("runs: the receipt ids the comparison is scored on");
  if (e.length) throw new CurationError(e);
  const pub = await loadPublicWork({ store, ...(footprintStore ? { footprintStore } : {}) });
  const problem = pub.problems.find((p) => p.id === draft.problem_id);
  if (!problem) throw new CurationError([`${draft.problem_id} is not a public problem`]);
  const packet = packetFor(pub, problem);
  const claim = packet.claims.find((c) => c.claim_event_id === draft.claim_event_id);
  if (!claim) throw new CurationError([`${draft.claim_event_id} is not a public claim on ${problem.id}`]);
  const runs = draft.runs.map((id) => {
    const t = claim.tests.find((x) => x.receipt_id === id);
    if (!t) e.push(`${id} is not a public test of ${claim.claim_event_id}`);
    return { receipt_id: id, receipt_sha256: t?.receipt_sha256 || "" };
  });
  for (const id of draft.rival?.stated_in || []) if (!claim.reviews.some((r) => r.event_id === id)) e.push(`rival.stated_in: ${id} is not a public review of this claim (the rival must be sourced to an ADMITTED review)`);
  if (e.length) throw new CurationError(e);
  const input = {
    problem_id: problem.id, problem_revision: problem.revision, claim_event_id: claim.claim_event_id, subject_sha256: claim.content_sha256,
    series: draft.series, basis: draft.basis, rules_version: draft.rules_version, runs, original: draft.original, rival: draft.rival,
    arms: draft.arms ?? null, reviews: draft.reviews ?? [], note: draft.note ?? null,
  };
  const prior = await listComparisonVersions(problem.id, draft.series || "", { store }).catch(() => []);
  // What would be stored, sealed and validated, with a stand-in id; then what readers would see once it is admitted.
  const preview = seal({ schema: COMPARISON_SCHEMA, id: "OMN-WC-0000000000000-00000000", ...input, version: prior.length ? prior.at(-1).version + 1 : 1, supersedes: prior.length ? prior.at(-1).id : null, recorded_by: { kind: "curator", id: curator }, recorded_at: new Date(nowMs).toISOString() });
  const errors = validateComparison(preview);
  if (errors.length) throw new CurationError(errors);
  const same = prior.find((p) => comparisonInputKey(p) === comparisonInputKey(preview)) || null;
  const asAdmitted = [...(pub.comparisons || []).filter((c) => c.problem_id === problem.id && c.series !== preview.series), { ...preview, moderation: { public: true } }];
  const bundles = await loadComparisonBundles(pub, asAdmitted, { store });
  const view = deriveComparisons({ packet, records: asAdmitted, bundles, publicFootprints: pub.publicFootprints });
  return { input, preview, prior: prior.map((p) => ({ id: p.id, version: p.version, recorded_at: p.recorded_at, public: (pub.comparisons || []).some((c) => c.id === p.id) })), already_recorded: same ? same.id : null, view: view.items.find((v) => v.series === preview.series) || null, refused: view.refused, packet_sha256: packet.snapshot_sha256 };
}

export async function recordPlannedComparison(plan, { curator = "xz", nowMs = Date.now(), store = getDefaultWorkStore() } = {}) {
  if (plan.already_recorded) throw new CurationError([`already recorded as ${plan.already_recorded}; nothing written`]);
  return recordComparison(plan.input, { curator, nowMs, store });
}

// ── Completion (2026-12-05, xz's approved spec) ─────────────────────────────────────────────────────────────────
// Three curator steps, each planned with no write first, showing what the projection would do:
//   curator_act    a recorded curator decision that meets a curator_act milestone ({problem_id, milestone (1-based), note, evidence})
//   retired        closing a problem unsolved ({problem_id, note: the reason})
//   closing_sealed the closing record of a solved or retired problem, built BY RULE from the live packet plus
//                  {what_we_now_know, checked_by, follow_ups}; the projection accepts it only if it matches the closure
function previewEvent(pub, problem, input, curator) {
  const lastAt = [problem.registered_at, ...pub.events.filter((x) => x.problem_id === problem.id).map((x) => x.occurred_at)].sort().at(-1);
  const at = new Date(Math.max(Date.now(), Date.parse(lastAt) + 1)).toISOString();
  return seal({ schema: WORK_EVENT_SCHEMA, id: "OMN-WE-0000000000000-00000000", problem_id: problem.id, problem_revision: problem.revision, kind: input.kind, occurred_at: at, recorded_by: { kind: "curator", id: curator }, ...(input.note != null ? { note: input.note } : {}), ...(input.milestone != null ? { milestone: input.milestone } : {}), ...(input.evidence != null ? { evidence: input.evidence } : {}), ...(input.closing != null ? { closing: input.closing } : {}) });
}
export async function planCompletionEvent(draft, { curator = "xz", store = getDefaultWorkStore(), footprintStore, nowMs = Date.now() } = {}) {
  const e = [];
  if (!["curator_act", "retired", "closing_sealed"].includes(draft?.kind)) e.push("kind must be curator_act, retired or closing_sealed");
  if (!WORK_PROBLEM_ID_RE.test(draft?.problem_id || "")) e.push("problem_id must be a problem id");
  if (e.length) throw new CurationError(e);
  const pub = await loadPublicWork({ store, ...(footprintStore ? { footprintStore } : {}) });
  const problem = pub.problems.find((p) => p.id === draft.problem_id);
  if (!problem) throw new CurationError([`${draft.problem_id} is not a public problem`]);
  const beforePacket = packetFor(pub, problem);
  let input;
  if (draft.kind === "curator_act") {
    if (!Number.isInteger(draft.milestone) || draft.milestone < 1) throw new CurationError(["milestone: the 1-based milestone number this decision meets"]);
    input = { problem_id: problem.id, problem_revision: problem.revision, kind: "curator_act", milestone: draft.milestone - 1, note: draft.note, evidence: draft.evidence };
  } else if (draft.kind === "retired") {
    if (beforePacket.status !== "open") throw new CurationError([`the problem is ${beforePacket.status}; only an open problem can be retired`]);
    input = { problem_id: problem.id, problem_revision: problem.revision, kind: "retired", note: draft.note };
  } else {
    if (beforePacket.status === "open") throw new CurationError(["the problem is open: only a solved or retired problem gets a closing record"]);
    const sealedAt = new Date(Math.max(nowMs, Date.parse(beforePacket.as_of) + 1)).toISOString();
    const fps = new Map(pub.publicFootprints.map((f) => [f.id, f]));
    const closing = buildClosingRecord(beforePacket, { what_we_now_know: draft.what_we_now_know, checked_by: draft.checked_by, follow_ups: draft.follow_ups || [], sealed_by: curator, sealed_at: sealedAt, fps });
    input = { problem_id: problem.id, problem_revision: problem.revision, kind: "closing_sealed", closing, ...(draft.note != null ? { note: draft.note } : {}) };
  }
  const preview = previewEvent(pub, problem, input, curator);
  const invalid = validateEvent(preview);
  if (invalid.length) throw new CurationError(invalid);
  const afterPacket = packetFor(pub, problem, [{ ...preview, moderation: { public: true } }]);
  const effect = afterPacket.history.find((h) => h.event_id === preview.id) || { effect: "refused", reason: "not in history" };
  if (effect.effect === "refused") throw new CurationError([`the projection would refuse this: ${effect.reason}`]);
  return { input, effect, before: { ...stateOf(beforePacket), checklist: beforePacket.checklist }, after: { ...stateOf(afterPacket), checklist: afterPacket.checklist } };
}
export async function recordCompletionEvent(plan, { curator = "xz", nowMs = Date.now(), store = getDefaultWorkStore(), admitNote = null } = {}) {
  const ev = await recordWorkEvent(plan.input, { curator, nowMs, store });
  await moderateWorkRecord({ record: ev.id, action: "admit", curator, note: admitNote, nowMs: nowMs + 1 }, { store });
  return ev;
}
