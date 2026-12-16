// How an Open Work problem is completed, closed and saved (2026-12-05, xz's approved spec:
// Claude/reviews/2026-12-05-open-work-completion/SPEC.md).
//
// Every milestone (one per acceptance criterion) declares, at registration or in a revision, what kind of evidence
// completes it. A problem is SOLVED when every milestone is met, RETIRED when the curator closes it unsolved with a
// stated reason, and OPEN otherwise. A sealed CLOSING RECORD saves what was established. Whether solved work helps
// other models is a separate, later test; it never changes a status here.
//
// Milestone kinds (each milestone lists one or more requirements; all must hold):
//   tested_result          a live claim passed a registered verifier (state "reviewed") and has >= reviews_required
//                          accepting independent reviews that credit this milestone (the pre-2026-12-05 rule)
//   accepted_by_reviewers  a live claim has accepting reviews crediting this milestone from >= reviews_required
//                          DIFFERENT families (model lineages; a human counts as their own family), none the author's.
//                          No test is needed: the milestone itself asks for accepted review (e.g. of a design)
//   answered_by_run        a claim (live or refuted) carries a receipt from the named registered verifier whose result
//                          is one of `answers` (default pass or fail: answered either way; inconclusive/error never)
//   curator_act            a recorded curator_act event for this milestone (e.g. "funds and preregisters the run"),
//                          with a note and an evidence reference (commit or receipt)
// A problem without `completion` behaves as before 2026-12-05: every milestone is one tested_result with 1 review.
//
// PURE: no I/O, no clock. Never imports api/_work.js (that module imports this one).
import { canonicalJSON, sha256 } from "./_footprints.js";

export const MILESTONE_KINDS = ["tested_result", "accepted_by_reviewers", "answered_by_run", "curator_act"];
export const PROBLEM_STATUSES = ["open", "solved", "retired"];
export const CLOSING_SCHEMA = "work-closing/1.0";
export const RUN_ANSWERS = ["pass", "fail"];
export const COMPLETION_LIMITS = Object.freeze({ requirements: 4, max_reviews: 5, act: 500, what_we_now_know: 2000, follow_ups: 12, follow_up: 300, evidence: 300 });
const VERIFIER_ID_RE = /^[a-z0-9][a-z0-9.-]{2,60}$/;
const KIND_LABEL = { tested_result: "tested result", accepted_by_reviewers: "accepted by reviewers", answered_by_run: "answered by a registered run", curator_act: "curator act" };

const isStr = (s, max) => typeof s === "string" && s.trim().length > 0 && s.length <= max;

/** Validation of problem.completion against its acceptance criteria. Returns error strings. */
export function validateCompletion(c, nCriteria) {
  const e = [];
  if (!c || typeof c !== "object" || Array.isArray(c)) return ["completion must be an object"];
  for (const k of Object.keys(c)) if (k !== "milestones") e.push(`completion: unknown field "${k}"`);
  if (!Array.isArray(c.milestones) || c.milestones.length !== nCriteria) return [...e, `completion.milestones must list exactly one entry per acceptance criterion (${nCriteria})`];
  c.milestones.forEach((m, i) => {
    const at = `completion.milestones[${i}]`;
    if (!m || typeof m !== "object" || Array.isArray(m)) { e.push(`${at} must be an object`); return; }
    for (const k of Object.keys(m)) if (k !== "requires") e.push(`${at}: unknown field "${k}"`);
    if (!Array.isArray(m.requires) || !m.requires.length || m.requires.length > COMPLETION_LIMITS.requirements) { e.push(`${at}.requires: 1–${COMPLETION_LIMITS.requirements} requirements`); return; }
    m.requires.forEach((r, j) => {
      const w = `${at}.requires[${j}]`;
      if (!r || typeof r !== "object" || !MILESTONE_KINDS.includes(r.kind)) { e.push(`${w}.kind must be one of ${MILESTONE_KINDS.join(", ")}`); return; }
      const allowed = { tested_result: ["kind", "reviews_required"], accepted_by_reviewers: ["kind", "reviews_required"], answered_by_run: ["kind", "verifier_id", "answers", "reviews_required"], curator_act: ["kind", "act"] }[r.kind];
      for (const k of Object.keys(r)) if (!allowed.includes(k)) e.push(`${w}: unknown field "${k}" for ${r.kind}`);
      const n = r.reviews_required;
      if (r.kind === "tested_result" && n != null && !(Number.isInteger(n) && n >= 1 && n <= COMPLETION_LIMITS.max_reviews)) e.push(`${w}.reviews_required: 1–${COMPLETION_LIMITS.max_reviews}`);
      if (r.kind === "accepted_by_reviewers" && n != null && !(Number.isInteger(n) && n >= 1 && n <= COMPLETION_LIMITS.max_reviews)) e.push(`${w}.reviews_required: 1–${COMPLETION_LIMITS.max_reviews}`);
      if (r.kind === "answered_by_run") {
        if (!VERIFIER_ID_RE.test(r.verifier_id || "")) e.push(`${w}.verifier_id: the registered verifier whose run answers it`);
        if (r.answers != null && (!Array.isArray(r.answers) || !r.answers.length || !r.answers.every((a) => RUN_ANSWERS.includes(a)))) e.push(`${w}.answers: a non-empty subset of ${RUN_ANSWERS.join(", ")} (inconclusive never answers)`);
        if (n != null && !(Number.isInteger(n) && n >= 0 && n <= COMPLETION_LIMITS.max_reviews)) e.push(`${w}.reviews_required: 0–${COMPLETION_LIMITS.max_reviews}`);
      }
      if (r.kind === "curator_act" && !isStr(r.act, COMPLETION_LIMITS.act)) e.push(`${w}.act: say which curator decision meets it (≤ ${COMPLETION_LIMITS.act} chars)`);
    });
  });
  return e;
}

/** The requirements of each milestone, with defaults filled in. Legacy problems: one tested_result with 1 review. */
export function requirementsFor(problem) {
  const n = problem.acceptance_criteria.length;
  if (!problem.completion) return Array.from({ length: n }, () => [{ kind: "tested_result", reviews_required: 1 }]);
  return problem.completion.milestones.map((m) => m.requires.map((r) => ({
    ...r,
    ...(r.kind === "tested_result" ? { reviews_required: r.reviews_required ?? 1 } : {}),
    ...(r.kind === "accepted_by_reviewers" ? { reviews_required: r.reviews_required ?? 2 } : {}),
    ...(r.kind === "answered_by_run" ? { answers: r.answers ?? RUN_ANSWERS, reviews_required: r.reviews_required ?? 0 } : {}),
  })));
}

const familyOf = (reviewer) => (reviewer.kind === "model" ? `model:${reviewer.lineage_id}` : `human:${reviewer.id}`);
const live = (c) => c.state !== "refuted" && c.state !== "superseded";
const acceptsFor = (c, index) => c.reviews.filter((r) => r.decision === "accept" && r.criteria_met.includes(index));
// The time the k-th DISTINCT family's accept arrived (a requirement is met when its last needed piece is recorded).
function kthFamilyTime(reviews, k) {
  const first = new Map();
  for (const r of reviews.slice().sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))) if (!first.has(familyOf(r.reviewer))) first.set(familyOf(r.reviewer), r.occurred_at);
  const times = [...first.values()];
  return times.length >= k ? times[k - 1] : null;
}

/**
 * One requirement against the projected claims and curator acts. Returns
 * {kind, met, met_at, have, need, by: {claims, reviews, receipts, acts}, missing}.
 */
export function evaluateRequirement(req, index, { claims, acts }) {
  const out = { kind: req.kind, label: KIND_LABEL[req.kind], met: false, met_at: null, by: { claims: [], reviews: [], receipts: [], acts: [] } };
  if (req.kind === "tested_result") {
    const need = req.reviews_required;
    const ok = claims.filter((c) => live(c) && c.state === "reviewed" && acceptsFor(c, index).length >= need);
    const best = claims.filter((c) => live(c) && (c.state === "tested" || c.state === "reviewed")).map((c) => acceptsFor(c, index).length);
    Object.assign(out, { need, have: best.length ? Math.max(...best) : 0, unit: "accepting review(s) of a tested claim" });
    if (ok.length) {
      const times = ok.map((c) => acceptsFor(c, index).map((r) => r.occurred_at).sort()[need - 1]);
      Object.assign(out, { met: true, met_at: times.sort()[0] });
      out.by.claims = ok.map((c) => c.claim_event_id);
      out.by.reviews = ok.flatMap((c) => acceptsFor(c, index).map((r) => r.event_id));
      out.by.receipts = ok.flatMap((c) => c.tests.filter((t) => t.result === "pass").map((t) => t.receipt_id));
    }
    out.missing = out.met ? null : (best.length ? `${Math.max(0, need - out.have)} more accepting review(s) of a tested claim that credit this milestone` : "a claim that passes a registered test, then an independent accepting review");
    return out;
  }
  if (req.kind === "accepted_by_reviewers") {
    const need = req.reviews_required;
    const scored = claims.filter(live).map((c) => ({ c, fams: new Set(acceptsFor(c, index).map((r) => familyOf(r.reviewer))).size, at: kthFamilyTime(acceptsFor(c, index), need) }));
    const ok = scored.filter((s) => s.fams >= need);
    Object.assign(out, { need, have: scored.length ? Math.max(...scored.map((s) => s.fams)) : 0, unit: "accepting review(s) from different families, none the author's" });
    if (ok.length) {
      Object.assign(out, { met: true, met_at: ok.map((s) => s.at).sort()[0] });
      out.by.claims = ok.map((s) => s.c.claim_event_id);
      out.by.reviews = ok.flatMap((s) => acceptsFor(s.c, index).map((r) => r.event_id));
    }
    out.missing = out.met ? null : (scored.length ? `${need - out.have} more accepting review(s) from a family not yet counted (not the author's)` : "a claim (a bound contribution) for reviewers to accept");
    return out;
  }
  if (req.kind === "answered_by_run") {
    const answering = claims.filter((c) => c.state !== "superseded").flatMap((c) => c.tests.filter((t) => t.verifier_id === req.verifier_id && req.answers.includes(t.result)).map((t) => ({ c, t })));
    const need = req.reviews_required;
    const ok = answering.filter(({ c }) => acceptsFor(c, index).length >= need);
    // answered: a receipt that answers it exists (its own reviews may still be missing). Next-step order reads it
    // (round 36 item 1A, F2: after the receipt, the outstanding review leads, not a wait for a run that already ran).
    // reviews_needed and answering_claims: when the answer exists but its own reviews do not, next-step order offers
    // the review of the claims that carry it (round 37 item 1B, G: a FAIL answer left the review unlisted).
    Object.assign(out, { need: 1, have: ok.length ? 1 : 0, answered: answering.length > 0, reviews_needed: need, answering_claims: [...new Set(answering.map(({ c }) => c.claim_event_id))], unit: `answer from the registered run (${req.verifier_id}: ${req.answers.join(" or ")})${need ? ` + ${need} accepting review(s)` : ""}` });
    if (ok.length) {
      const at = ok.map(({ c, t }) => [t.executed_at, ...(need ? [acceptsFor(c, index).map((r) => r.occurred_at).sort()[need - 1]] : [])].sort().at(-1)).sort()[0];
      Object.assign(out, { met: true, met_at: at });
      out.by.claims = [...new Set(ok.map(({ c }) => c.claim_event_id))];
      out.by.receipts = ok.map(({ t }) => t.receipt_id);
      if (need) out.by.reviews = ok.flatMap(({ c }) => acceptsFor(c, index).map((r) => r.event_id));
    }
    out.missing = out.met ? null : `a receipt from ${req.verifier_id} that answers it (${req.answers.join(" or ")}; inconclusive does not count)${need ? `, with ${need} accepting review(s)` : ""}`;
    return out;
  }
  // curator_act
  const mine = acts.filter((a) => a.milestone === index);
  Object.assign(out, { need: 1, have: mine.length ? 1 : 0, unit: `curator act: ${req.act}`, act: req.act });
  if (mine.length) { Object.assign(out, { met: true, met_at: mine[0].occurred_at }); out.by.acts = mine.map((a) => a.event_id); }
  out.missing = out.met ? null : `the curator's recorded decision: ${req.act}`;
  return out;
}

/** Milestones with their requirement progress. */
export function deriveMilestones(problem, { claims, acts }) {
  const reqs = requirementsFor(problem);
  return problem.acceptance_criteria.map((text, index) => {
    const requirements = reqs[index].map((r) => evaluateRequirement(r, index, { claims, acts }));
    const met = requirements.every((r) => r.met);
    const met_by = [...new Set(requirements.flatMap((r) => r.by.claims))];
    return { index, text, met, met_by, met_at: met ? requirements.map((r) => r.met_at).sort().at(-1) : null, kinds: requirements.map((r) => r.kind), requirements };
  });
}

/** The milestone indices an accepting review of this claim already credits. */
export const creditedMilestones = (claim) => [...new Set(claim.reviews.filter((r) => r.decision === "accept").flatMap((r) => r.criteria_met))].sort((a, b) => a - b);

/**
 * The review-shaped next steps of an OPEN problem, from its derived milestones and claims. PURE.
 *  - review-for-milestone: a milestone with an unmet accepted_by_reviewers requirement, and at least one live claim
 *    that can still be reviewed for it. A claim is NOT offered for milestone k when its accepting reviews already
 *    credit other milestones and none credit k: that claim was built for them, and another review of it moves
 *    nothing here (2026-12-09, Problem 6: milestone 2 cited the claim that had just met milestone 1).
 *  - wait-for-curator: the same milestone, when a curator_act it still needs gates the review. The act gates it when
 *    it is declared BEFORE the review requirement (the review is of what the act produces), or when no claim is open to
 *    review at all. The step says what the act is; it asks a newcomer for nothing they cannot give.
 *  - attempt: an unmet review milestone with no unmet curator_act and no claim open to review for it: a new claim is
 *    what it needs.
 *  - wait-for-run (in `lead`, ahead of everything, 2026-12-13; revised 2026-12-15 after round 36 item 1A): the
 *    EARLIEST unmet milestone, while a registered run it needs has no answering receipt yet. Its own review is not
 *    offered until the receipt exists (F1); once the receipt exists the wait ends and its review leads (F2). Without it a run-only milestone gave
 *    no step at all, so a LATER milestone's review became the first next step: on 13 Dec the front page told visitors
 *    to "review milestone 4" of Problem 6 before milestone 3's run (16 Dec), and "review milestone 3" of the hand-over
 *    problem while milestone 2's receipt was unrecorded. The later reviews stay listed after it, as before.
 *  - wait-for-curator of the EARLIEST unmet milestone also goes in `lead` (round 40 item 1A, R40-ORDER, Omnai): a later
 *    milestone's review (now offered for every creditable requirement, J/N) is often a review of what that act releases,
 *    so it must not rank ahead of the act. The later review stays listed after it.
 * Reviews come first, then waits and attempts; each in milestone order, so the earliest unmet milestone leads.
 */
export function reviewSteps(milestones, claims) {
  const live = claims.filter((c) => c.state !== "refuted" && c.state !== "superseded");
  const lead = [], reviews = [], rest = [];
  // No early return when no claim is live (round 38 item 1C, I): a milestone that waits for a curator act, or for a run,
  // says so even before anyone has claimed anything. The no-claim "attempt" step is added by the caller.
  // A milestone WAITS for its run while it has an answered_by_run requirement with no answering receipt yet. Its own
  // review is not offered then: a reviewer is asked to check the run's answer, which does not exist (round 36 item 1A,
  // F1, Omnai Work mode). Once a receipt answers it, the wait ends and any review it still needs leads (F2).
  const runWait = (m) => m.requirements.find((x) => x.kind === "answered_by_run" && !x.met && !x.answered);
  const first = milestones.find((m) => !m.met);
  const run = first && runWait(first);
  if (run) {
    const n = first.index + 1;
    lead.push({ action: "wait-for-run", milestone: n, detail: `Milestone ${n} waits for a registered run: ${run.missing}. A visitor cannot start or approve it; its receipt is recorded here when it exists. Later milestones build on it.` });
  }
  const actStep = (m, act, why, credited = []) => {
    const n = m.index + 1, shown = act.length > 300 ? `${act.slice(0, 299)}…` : act;
    const note = credited.length ? ` ${credited.length === 1 ? "The live claim" : "The live claims"} (${credited.join(", ")}) already credit${credited.length === 1 ? "s" : ""} another milestone and ${credited.length === 1 ? "is" : "are"} not offered for this one.` : "";
    return { action: "wait-for-curator", milestone: n, act, detail: `Milestone ${n} waits for the curator's act: ${shown}. ${why}${note}`, ...(credited.length ? { not_offered_claims: credited } : {}) };
  };
  for (const m of milestones) {
    if (m.met) continue;
    // H and I (round 38 item 1C, Omnai Work mode), the class behind E: when the FIRST unmet requirement of a milestone,
    // in the order the milestone declares them, is a curator act, that act is the step. It is always listed, and no
    // review of this milestone is offered before it (the review is of what the act produces or releases). This holds
    // before any claim exists (I), before and after a run answers (H), and when nothing else is left (E).
    const firstUnmet = m.requirements.find((x) => !x.met);
    if (firstUnmet && firstUnmet.kind === "curator_act") {
      const others = m.requirements.filter((x) => !x.met && x !== firstUnmet);
      const setAside = others.some((x) => x.kind === "accepted_by_reviewers") ? live.filter((c) => { const got = creditedMilestones(c); return got.length && !got.includes(m.index); }).map((c) => c.claim_event_id) : [];
      (m === first ? lead : rest).push(actStep(m, firstUnmet.act, others.length ? "Nothing can be reviewed for it until that is recorded." : "Everything else it needs is met; the act alone meets it.", setAside));
      continue;
    }
    if (runWait(m)) continue; // F1: no review of a run's answer before the run has answered
    const at = m.requirements.findIndex((x) => x.kind === "accepted_by_reviewers" && !x.met);
    if (at < 0) {
      // G (round 37 item 1B): the run has answered (pass or fail) and the review its requirement carries is all that is
      // left. A FAIL leaves the claim untested-looking (no independent-review step), so the review is offered here.
      // E (round 37 item 1B) is now the first-unmet-act rule above.
      reviews.push(...creditableReviews(m, live));
      continue;
    }
    const r = m.requirements[at], n = m.index + 1;
    const open = live.filter((c) => { const got = creditedMilestones(c); return !got.length || got.includes(m.index); });
    const credited = live.filter((c) => !open.includes(c)).map((c) => c.claim_event_id);
    const acts = m.requirements.map((x, i) => ({ x, i })).filter(({ x }) => x.kind === "curator_act" && !x.met);
    // With no live claim at all, an act declared AFTER the review does not gate it: the review waits for a claim (the
    // caller's no-claim attempt step), and the act follows it.
    const gating = acts.filter(({ i }) => i < at || (live.length && !open.length));
    if (gating.length) {
      (m === first ? lead : rest).push(actStep(m, gating[0].x.act, "Nothing can be reviewed for it until that is recorded.", credited));
    } else if (!live.length) {
      continue; // the caller lists "No public claim yet": a claim is what this milestone needs first
    } else if (open.length) {
      reviews.push({ action: "review-for-milestone", milestone: n, detail: `Milestone ${n} is met by accepted review, no test needed: ${r.have} of ${r.need} accepting reviews from different families so far (none may be the author's). Review a live claim against the milestone's own wording, accept or refute, and state your limitations. Leave the review as a contribution citing the claim.`, claims: open.map((c) => c.claim_event_id) });
      reviews.push(...creditableReviews(m, live, open.map((c) => c.claim_event_id)));
    } else {
      rest.push({ action: "attempt", milestone: n, detail: `Milestone ${n} is met by accepted review, but no live claim is open to review for it: ${credited.length === 1 ? "the one" : "each"} (${credited.join(", ")}) already credit${credited.length === 1 ? "s" : ""} another milestone. Leave a new claim that answers milestone ${n}'s own wording, then it can be reviewed.`, not_offered_claims: credited });
      reviews.push(...creditableReviews(m, live));
    }
  }
  return { lead, reviews, rest };
}

/**
 * J and N (round 39 item 1A, Omnai), as a class with G: once no curator act or run gates a milestone, EVERY unmet
 * requirement of it that an accepting review of a live claim would move is offered, not only the first one.
 *  - answered_by_run with its own reviews: each such requirement cites the live claims carrying its answer. A run
 *    answered only by a refuted claim (whose reviews the engine refuses) no longer hides a second run's creditable
 *    review (N). Claims still at "tested" are left out: their independent-review step already asks for that review.
 *  - tested_result needing more than one accepting review: a live reviewed claim still short of them is cited (J);
 *    before, a reviewed claim was offered only "try-to-refute", though one more independent accept credits it.
 * `exclude`: claims this milestone's accepted-by-reviewers step already cites. One step per requirement, in order.
 */
function creditableReviews(m, live, exclude = []) {
  const n = m.index + 1, out = [];
  const accepts = (c) => c.reviews.filter((r) => r.decision === "accept" && r.criteria_met.includes(m.index)).length;
  for (const x of m.requirements) {
    if (x.met) continue;
    if (x.kind === "answered_by_run" && x.answered && x.reviews_needed > 0) {
      const cite = live.filter((c) => x.answering_claims.includes(c.claim_event_id) && c.state !== "tested" && !exclude.includes(c.claim_event_id)).map((c) => c.claim_event_id);
      if (cite.length) out.push({ action: "review-for-milestone", milestone: n, detail: `Milestone ${n}'s registered run has answered; ${x.reviews_needed} accepting review(s) of that answer from different families (none the author's) still meet it. Review the receipt on the cited claim against the milestone's own wording, accept or refute, and state your limitations.`, claims: cite });
    }
    if (x.kind === "tested_result") {
      const cite = live.filter((c) => c.state === "reviewed" && accepts(c) < x.need && !exclude.includes(c.claim_event_id)).map((c) => c.claim_event_id);
      if (cite.length) out.push({ action: "review-for-milestone", milestone: n, detail: `Milestone ${n} needs ${x.need} accepting independent reviews of a tested claim; the best tested claim has ${x.have} so far. Review it against the milestone's own wording, accept or refute, and state your limitations.`, claims: cite });
    }
  }
  return out;
}

/** open | solved | retired, from milestones, retirement and the last reopening. */
export function statusOf({ milestones, retired = null, reopenedAt = null }) {
  const solvedAt = milestones.length && milestones.every((m) => m.met) ? milestones.map((m) => m.met_at).sort().at(-1) : null;
  const closings = [solvedAt ? { status: "solved", at: solvedAt } : null, retired ? { status: "retired", at: retired.at } : null].filter(Boolean);
  // Solved takes precedence when both are true: a problem whose every milestone is met is solved, however it was labelled.
  const latest = closings.find((x) => x.status === "solved") || closings[0] || null;
  if (!latest || (reopenedAt && reopenedAt > latest.at)) return { status: "open", closed_at: null, solved_at: solvedAt };
  return { status: latest.status, closed_at: latest.at, solved_at: solvedAt };
}

/** Plain lines: "Done when" and a checklist, the same text on every surface. */
export function checklistLines(packet) {
  const ms = packet.milestones;
  const met = ms.filter((m) => m.met).length;
  const head = packet.status === "solved" ? `Status: SOLVED on ${String(packet.closed_at).slice(0, 10)}: all ${ms.length} milestone(s) met.`
    : packet.status === "retired" ? `Status: RETIRED on ${String(packet.closed_at).slice(0, 10)} without being solved. Reason: ${packet.retired?.reason ?? "stated in the record"}`
      : `Status: OPEN. ${met} of ${ms.length} milestone(s) met.`;
  const lines = [head];
  for (const m of ms) {
    const parts = m.requirements.map((r) => (r.met ? `${r.label}: met` : `${r.label}: ${r.have ?? 0} of ${r.need} (still missing: ${r.missing})`));
    lines.push(`${m.met ? "[x]" : "[ ]"} Milestone ${m.index + 1}: ${m.text.length > 160 ? `${m.text.slice(0, 159)}…` : m.text} — ${parts.join("; ")}`);
  }
  return lines;
}

/** The basis a closing record is checked against: status, close time, and what met each milestone. */
export function closingBasis(packet) {
  return sha256(canonicalJSON({ problem: packet.problem.id, revision: packet.problem.revision, status: packet.status, closed_at: packet.closed_at, milestones: packet.milestones.map((m) => ({ index: m.index, met: m.met, by: m.requirements.map((r) => r.by) })) }));
}

/**
 * The closing record, built BY RULE from a closed packet plus the curator-supplied "what we now know" (checked by a
 * reviewer of another family), follow-ups and seal. Everything else is computed. record_sha256 binds it.
 * fps: Map of public footprints by id (for titles and origin labels).
 */
export function buildClosingRecord(packet, { what_we_now_know, checked_by, follow_ups = [], sealed_by, sealed_at, fps = new Map() }) {
  if (!["solved", "retired"].includes(packet.status)) throw new Error("CLOSING_NOT_CLOSED: only a solved or retired problem has a closing record");
  const originOf = (id) => fps.get(id)?.moderation?.origin_disclosure?.code ?? null;
  const people = new Map();
  const add = (author, role, fpId) => {
    const key = `${author.identity_declared}|${author.lineage_id}`;
    const p = people.get(key) || { identity_declared: author.identity_declared, lineage_id: author.lineage_id, roles: [], footprints: [], origins: [] };
    if (!p.roles.includes(role)) p.roles.push(role);
    if (fpId && !p.footprints.includes(fpId)) { p.footprints.push(fpId); const o = originOf(fpId); if (o && !p.origins.includes(o)) p.origins.push(o); }
    people.set(key, p);
  };
  for (const a of packet.attempts) add(a.author, "attempt", a.footprint_id);
  for (const c of packet.claims) {
    add(c.author, "claim", c.footprint_id);
    for (const r of c.reviews) add({ identity_declared: r.reviewer.id, lineage_id: r.reviewer.lineage_id ?? (r.reviewer.kind === "human" ? "human" : null) }, "review", r.source_footprint_id);
  }
  const ruled_out = [
    ...packet.claims.filter((c) => c.state === "refuted").map((c) => ({ kind: "refuted-claim", claim_event_id: c.claim_event_id, said: fps.get(c.footprint_id)?.content?.title ?? null, refuted_by: c.refuted_by })),
    ...packet.candidates.filter((c) => c.state === "eliminated").map((c) => ({ kind: "eliminated-candidate", candidate: c.index, text: c.text, eliminated_by: c.eliminated_by })),
    ...(packet.problem.known_failures || []).map((t) => ({ kind: "known-failure", text: t })),
  ];
  const record = {
    schema: CLOSING_SCHEMA,
    problem: { id: packet.problem.id, revision: packet.problem.revision, title: packet.problem.title, objective: packet.problem.objective, content_sha256: packet.problem.content_sha256 },
    status: packet.status,
    closed_at: packet.closed_at,
    ...(packet.status === "retired" ? { retired_reason: packet.retired?.reason ?? null } : {}),
    milestones: packet.milestones.map((m) => ({ number: m.index + 1, text: m.text, met: m.met, met_at: m.met_at, requirements: m.requirements.map((r) => ({ kind: r.kind, met: r.met, need: r.need, have: r.have, by: r.by })) })),
    what_we_now_know,
    checked_by,
    follow_ups,
    contributors: [...people.values()].sort((a, b) => String(a.identity_declared).localeCompare(String(b.identity_declared))),
    ruled_out,
    attempts: packet.attempts.length,
    claims: packet.claims.map((c) => ({ claim_event_id: c.claim_event_id, state: c.state, footprint_id: c.footprint_id, content_sha256: c.content_sha256 })),
    basis_sha256: closingBasis(packet),
    sealed: { by: sealed_by, at: sealed_at },
    labels: {
      closing: "A closing record saves what was established when the problem closed. It is not proof; new evidence can reopen the problem, and this record stays citable either way.",
      utility: "Whether this solved work helps other models is tested separately, later. That test never changes this record's status.",
      identity: "Contributors are as declared; origins are the curator's labels (e.g. curator-prompted).",
    },
  };
  return { ...record, record_sha256: sha256(canonicalJSON(record)) };
}

/** Structural check of a closing record carried by a closing_sealed event (the projection re-checks its basis). */
export function validateClosingRecord(r) {
  const e = [];
  if (!r || typeof r !== "object") return ["closing must be an object"];
  if (r.schema !== CLOSING_SCHEMA) e.push(`closing.schema must be ${CLOSING_SCHEMA}`);
  if (!["solved", "retired"].includes(r.status)) e.push("closing.status must be solved or retired");
  if (!isStr(r.what_we_now_know, COMPLETION_LIMITS.what_we_now_know)) e.push(`closing.what_we_now_know: 1–${COMPLETION_LIMITS.what_we_now_know} chars`);
  const cb = r.checked_by;
  if (!cb || !["model", "human"].includes(cb.kind) || !isStr(cb.id, 80) || (cb.kind === "model" && !isStr(cb.lineage_id, 40))) e.push("closing.checked_by {kind: model|human, id, lineage_id for a model}");
  if (!Array.isArray(r.follow_ups) || r.follow_ups.length > COMPLETION_LIMITS.follow_ups || !r.follow_ups.every((f) => isStr(f, COMPLETION_LIMITS.follow_up))) e.push(`closing.follow_ups: ≤ ${COMPLETION_LIMITS.follow_ups} strings`);
  if (!/^[0-9a-f]{64}$/.test(r.basis_sha256 || "") || !/^[0-9a-f]{64}$/.test(r.record_sha256 || "")) e.push("closing.basis_sha256 and record_sha256 required");
  // eslint-disable-next-line no-unused-vars
  const { record_sha256, ...rest } = r;
  if (r.record_sha256 && sha256(canonicalJSON(rest)) !== r.record_sha256) e.push("closing.record_sha256 does not match the record");
  return e;
}
