// Milestone advancement (2026-12-08, from Omnai's Open Work handoff, spec 07 "Milestone Advancement Engine", initiated
// by xz). A PRIVATE, READ-ONLY planning aid for the curator:
//
//   submission → private assessment → (curator decides, using the existing admit/bind/review/act commands) →
//   residual milestone requirements → feasible closure routes → proposed next round → new returns → replan.
//
// PURE: no I/O, no clock (now is passed in), no network, no model call, no write. Nothing here changes a packet, a
// milestone, a claim, a review, an admission or a run decision. Every output carries officialMutation:false and
// dispatchAuthorized:false. The existing projection (api/_work.js → api/_work-completion.js) stays the ONLY authority
// on whether a milestone is met; this module reads its result and never re-decides it.
//
// Inputs:
//   packet   the public work packet (GET /api/open-work?id=… or deriveWorkPacket). Authoritative.
//   context  a curator-maintained operational file (schema milestone-advance-context/0.1): which registered verifier
//            tests which milestone, run gates (date, cost, the curator's yes), operational prerequisites (pull requests
//            to review and merge), declared workers (family, harness, capabilities) and duration estimates WITH their
//            provenance. It can add prerequisites; it can never add, remove or weaken a milestone's terminal evidence:
//            those come from the packet's own requirements.
//   submissions  structured intake rows a curator (or Claude for the curator) made from filings; their text is
//            untrusted evidence and is never executed or followed.
//
// What it is not: a verifier, a review quorum, a semantic grader, a dispatcher, or proof that any route is the fastest
// in reality. The schedule search is exact only for its small declared model (fixed estimates, one worker per task).

export const ADVANCE_SCHEMA = "milestone-advance/0.1";
export const CONTEXT_SCHEMA = "milestone-advance-context/0.1";
export const ASSIGNMENT_SCHEMA = "proposed-round-assignment/1.0";
export const ROW_RESULTS = ["verified_satisfied", "reported_unverified", "partially_addressed", "failed_check", "contested", "not_checked", "not_applicable"];
export const OUTCOMES = ["ready_for_curator_decision", "partial", "needs_reproduction", "needs_independent_review", "revision_mismatch", "duplicate", "contested", "blocked", "invalid"];
export const NODE_STATUSES = ["done", "ready", "waiting_curator", "waiting_operator", "blocked", "planned"];
export const ROLES = ["curator", "operator-run", "reviewer", "builder"];

const SHA_RE = /^[0-9a-f]{64}$/;
const COMMIT_RE = /^[0-9a-f]{7,40}$/;
const WORK_RE = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/;
const FP_RE = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,80}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const nonempty = (s) => typeof s === "string" && s.trim().length > 0;
const live = (c) => c.state !== "refuted" && c.state !== "superseded";
const uniq = (xs) => [...new Set(xs)];
const BASE = Object.freeze({ officialMutation: false, dispatchAuthorized: false, visibility: "private" });

// ─── context ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Validation of the curator's operational context. Returns error strings (empty when valid). */
export function validateContext(ctx) {
  const e = [];
  if (!ctx || typeof ctx !== "object") return ["context must be an object"];
  if (ctx.schema !== CONTEXT_SCHEMA) e.push(`schema must be ${CONTEXT_SCHEMA}`);
  if (!ISO_RE.test(ctx.as_of || "")) e.push("as_of: ISO time");
  for (const [vid, v] of Object.entries(ctx.verifiers || {})) {
    if (!/^[a-z0-9][a-z0-9.-]{2,60}$/.test(vid)) e.push(`verifiers.${vid}: id`);
    if (typeof v?.registered !== "boolean") e.push(`verifiers.${vid}.registered: boolean`);
    if (v?.gate) e.push(...validateGate(v.gate, `verifiers.${vid}.gate`));
  }
  const workerIds = new Set();
  for (const [i, w] of (ctx.workers || []).entries()) {
    if (!ID_RE.test(w?.id || "")) e.push(`workers[${i}].id`);
    if (workerIds.has(w?.id)) e.push(`workers[${i}].id duplicated`);
    workerIds.add(w?.id);
    if (!nonempty(w?.family)) e.push(`workers[${i}].family (say "unknown" when not declared)`);
    if (!Array.isArray(w?.capabilities)) e.push(`workers[${i}].capabilities: array`);
  }
  for (const [wid, p] of Object.entries(ctx.problems || {})) {
    const at = `problems.${wid}`;
    if (!WORK_RE.test(wid)) e.push(`${at}: work id`);
    if (p.target_order != null && (!Array.isArray(p.target_order) || !p.target_order.every(Number.isInteger))) e.push(`${at}.target_order: milestone indexes`);
    for (const [mi, m] of Object.entries(p.milestones || {})) {
      if (!/^\d+$/.test(mi)) e.push(`${at}.milestones.${mi}: index`);
      if (m.verifier != null && !/^[a-z0-9][a-z0-9.-]{2,60}$/.test(m.verifier)) e.push(`${at}.milestones.${mi}.verifier`);
      if (m.claim_kind != null && !["advance", "elimination"].includes(m.claim_kind)) e.push(`${at}.milestones.${mi}.claim_kind`);
      const routeIds = new Set();
      for (const [ri, r] of (m.routes || []).entries()) {
        if (!ID_RE.test(r?.id || "") || routeIds.has(r.id)) e.push(`${at}.milestones.${mi}.routes[${ri}].id`);
        routeIds.add(r?.id);
        for (const [ni, n] of (r.nodes || []).entries()) e.push(...validateOpNode(n, `${at}.milestones.${mi}.routes[${ri}].nodes[${ni}]`));
      }
      if (m.excluded_receipts != null && (!Array.isArray(m.excluded_receipts) || !m.excluded_receipts.every((r) => /^OMN-VR-\d{13}-[0-9a-f]{8}$/.test(r)) || !nonempty(m.excluded_basis))) e.push(`${at}.milestones.${mi}.excluded_receipts: receipt ids, with excluded_basis citing the recorded decision`);
      for (const [ci, c] of (m.contested || []).entries()) if (!ID_RE.test(c?.id || "") || !nonempty(c?.question)) e.push(`${at}.milestones.${mi}.contested[${ci}]`);
    }
  }
  return e;
}
function validateGate(g, at) {
  const e = [];
  if (g.not_before != null && !ISO_RE.test(g.not_before)) e.push(`${at}.not_before: ISO`);
  if (g.cost_usd != null && !(typeof g.cost_usd === "number" && g.cost_usd >= 0)) e.push(`${at}.cost_usd`);
  if (g.paid != null && typeof g.paid !== "boolean") e.push(`${at}.paid`);
  return e;
}
function validateOpNode(n, at) {
  const e = [];
  if (!ID_RE.test(n?.id || "")) e.push(`${at}.id`);
  if (!ROLES.includes(n?.role)) e.push(`${at}.role: ${ROLES.join("|")}`);
  if (!nonempty(n?.title)) e.push(`${at}.title`);
  if (n?.deps != null && !Array.isArray(n.deps)) e.push(`${at}.deps`);
  if (n?.pin != null && !((nonempty(n.pin.repo) && COMMIT_RE.test(n.pin.commit || "")) || (Array.isArray(n.pin.footprints) && n.pin.footprints.length && n.pin.footprints.every((f) => FP_RE.test(f))))) e.push(`${at}.pin: {repo, commit} or {footprints: [OMN-FP-…]}`);
  if (n?.gate) e.push(...validateGate(n.gate, `${at}.gate`));
  if (n?.done != null && typeof n.done !== "boolean") e.push(`${at}.done`);
  if (n?.done === true && !nonempty(n.done_evidence)) e.push(`${at}.done_evidence: an operational node is done only with a cited record (commit, merge, receipt)`);
  return e;
}

// ─── residuals ────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The residual closure graph of one problem. Requirements and whether each is met come from the packet ONLY. Each
 * unmet requirement is reverse-chained into the observable steps its kind needs (mirroring
 * api/_work-completion.js evaluateRequirement exactly), then the context's operational prerequisites are attached.
 */
export function residualGraph(packet, ctx) {
  const pid = packet?.problem?.id;
  if (!WORK_RE.test(pid || "")) return { ...BASE, schema: ADVANCE_SCHEMA, status: "invalid", reason: "packet without a problem id" };
  const pc = ctx?.problems?.[pid] || {};
  const head = { ...BASE, schema: ADVANCE_SCHEMA, work_id: pid, title: packet.problem.title, revision: packet.problem.revision, packet_sha256: packet.snapshot_sha256 ?? null, as_of: packet.as_of ?? null };
  if (!packet.open) {
    return { ...head, status: packet.status, nodes: [], milestones: packet.milestones.map(msView), advisories: [closedAdvisory(packet)] };
  }
  const nodes = [];
  const advisories = [];
  const claims = packet.claims || [];
  const liveClaims = claims.filter(live);
  const authorFamilies = uniq(claims.map((c) => c.author?.lineage_id).filter(Boolean));
  if (pc.encoding === "legacy-default") {
    advisories.push({ kind: "legacy-encoding", milestones: packet.milestones.map((m) => m.index + 1), text: "This problem has no declared completion kinds, so every milestone uses the pre-2026-12-05 default: a live claim that passes a registered test plus one accepting review. Where a criterion's wording asks for something else (accepted review of a design, a curator act, a run answered either way), no amount of that other evidence will mark it met. Only a curator revision that declares completion kinds (as was done for Question 5 and the Claude-harm problem) changes the encoding; this tool never does, and never treats the wording as the rule." });
  }
  const order = pc.target_order ?? packet.milestones.map((m) => m.index);
  const milestones = [];
  for (const m of packet.milestones) {
    const mc = pc.milestones?.[String(m.index)] || {};
    const view = msView(m);
    view.priority = order.indexOf(m.index) >= 0 ? order.indexOf(m.index) + 1 : null;
    if (m.met) { milestones.push(view); continue; }
    const routes = (mc.routes && mc.routes.length) ? mc.routes : [{ id: "registered-route", label: "the encoded requirements as they stand", nodes: [] }];
    view.routes = [];
    for (const route of routes) {
      const rn = chainMilestone(m, mc, route, { pid, liveClaims, authorFamilies, ctx, multi: routes.length > 1 });
      nodes.push(...rn.nodes);
      view.routes.push({ id: route.id, label: route.label ?? route.id, terminal: rn.terminal, nodes: rn.nodes.map((n) => n.id) });
    }
    for (const c of mc.contested || []) {
      advisories.push({ kind: "contested", milestone: m.index + 1, id: c.id, text: c.question, positions: c.positions || [], proposed: c.proposed || "a discriminating test or an explicit curator adjudication of this question, not a vote count" });
    }
    milestones.push(view);
  }
  const dissent = liveClaims.flatMap((c) => c.reviews.filter((r) => r.decision !== "accept").map((r) => ({ claim: c.claim_event_id, review: r.event_id, decision: r.decision, reviewer_family: r.reviewer?.lineage_id ?? (r.reviewer?.kind === "human" ? `human:${r.reviewer.id}` : null) })));
  if (dissent.length) advisories.push({ kind: "dissent-on-record", text: "Recorded non-accepting reviews stand beside the claim; they are kept, never averaged away.", items: dissent });
  return { ...head, status: "open", milestones, nodes: dedupeNodes(nodes), advisories };
}

function msView(m) {
  return { index: m.index, number: m.index + 1, met: m.met, met_at: m.met_at ?? null, text: m.text, kinds: m.kinds, requirements: (m.requirements || []).map((r) => ({ kind: r.kind, met: r.met, have: r.have ?? 0, need: r.need, missing: r.missing ?? null })) };
}
function closedAdvisory(p) {
  const kinds = uniq(p.milestones.flatMap((m) => m.kinds || []));
  return { kind: "closed", status: p.status, text: `${p.status === "solved" ? "Solved" : "Retired"} as defined: every milestone's own evidence kind (${kinds.join(", ")}) is met. That is not proof of the hypothesis behind it; an answered-by-run milestone is met by a FAIL as well as a pass, and an accepted design is not a tested mechanism. No new work is assigned on a closed problem; its follow-ups are separate.` };
}

// PREP CHAINS (xz, 2026-12-08: "if it's known that an agent could complete them, that kind of thing should be automatic").
// A curator step is a DECISION on something. When that something does not exist yet, the planner puts the work that
// produces it in front of the decision, as agent steps: a builder makes it, an outside family reviews it, and the
// curator is left with one yes or no. The curator step itself is never assigned. State comes from the context
// (mc.prep[key]: {build: {done, done_evidence, built_by_family, pin}, review: {done, done_evidence}}).
function prepNodes(R, key, { pid, M, route, spec, state = {}, review = true }) {
  const b = state.build || {}, r = state.review || {};
  const build = {
    id: `${R}:${key}-build`, work_id: pid, milestone: M, route: route.id, step: "prep", role: "builder", title: spec.title,
    deps: spec.deps || [], done: b.done === true, done_evidence: b.done_evidence ?? null, pin: b.pin ?? null,
    requires: spec.requires || ["repo-write", "local-execution"], ...(spec.only_workers ? { only_workers: spec.only_workers } : {}),
    ...(spec.only_families ? { only_families: spec.only_families } : {}), deliverable: spec.deliverable ?? null,
    accept: spec.accept || [], why: spec.why, source: "prep", prep_for: spec.prep_for,
  };
  if (!review) return [build];
  const rev = {
    id: `${R}:${key}-review`, work_id: pid, milestone: M, route: route.id, step: "prep", role: "reviewer", title: spec.review_title,
    deps: [build.id], done: r.done === true, done_evidence: r.done_evidence ?? null, pin: b.pin ?? null,
    requires: spec.review_requires || ["read-public-record", "repo-read", "local-execution"],
    excluded_families: uniq([...(b.built_by_family ? [b.built_by_family] : []), ...(spec.review_excluded || [])]), independence_required: true,
    why: "an outside family checks what the curator will be asked to approve", source: "prep", prep_for: spec.prep_for,
  };
  return [build, rev];
}

// One milestone, one route → nodes. Node ids are stable: `${short}:M${n}:${step}` (+ route-specific op ids).
function chainMilestone(m, mc, route, { pid, liveClaims, authorFamilies, ctx, multi }) {
  const short = pid.slice(-8);
  const M = m.index + 1;
  const nodes = [];
  const opIds = [];
  for (const op of route.nodes || []) {
    const id = `${short}:${op.id}`;
    opIds.push(id);
    nodes.push({
      id, work_id: pid, milestone: M, route: route.id, step: "operational", role: op.role, title: op.title,
      deps: (op.deps || []).map((d) => `${short}:${d}`), feeds: op.feeds ?? "claim",
      done: op.done === true, done_evidence: op.done_evidence ?? null, pin: op.pin ?? null, slot: op.slot ?? null,
      gate: op.gate ?? null, requires: op.requires ?? defaultRequires(op.role), ...(op.need ? { need: op.need } : {}), ...(op.only_families ? { only_families: op.only_families } : {}), ...(op.only_workers ? { only_workers: op.only_workers } : {}), excluded_families: uniq([...(op.excluded_families || [])]),
      independence_required: op.role === "reviewer", duration: op.duration ?? null, accept: op.accept ?? [], deliverable: op.deliverable ?? null,
      not_repeat: op.not_repeat ?? [], why: op.why ?? `prerequisite of milestone ${M} on route ${route.id} (curator context)`, source: "context",
    });
  }
  const opFeeding = (step) => nodes.filter((n) => n.step === "operational" && n.feeds === step && !nodes.some((x) => x.deps.includes(n.id))).map((n) => n.id);
  let terminal = null;
  for (const [ri, req] of (m.requirements || []).entries()) {
    const R = `${short}:M${M}${m.requirements.length > 1 ? `r${ri + 1}` : ""}${multi ? `@${route.id}` : ""}`;
    const wantKind = mc.claim_kind ?? null;
    const claimsOk = liveClaims.filter((c) => !wantKind || c.claim_kind === wantKind);
    const claimNode = {
      id: `${R}:claim`, work_id: pid, milestone: M, route: route.id, step: "claim", role: "curator",
      title: wantKind ? `A live ${wantKind} claim bound to this problem (the curator binds an admitted contribution as a claim)` : "A live claim bound to this problem (the curator binds an admitted contribution as a claim)",
      deps: opFeeding("claim"), done: claimsOk.length > 0, done_evidence: claimsOk.map((c) => c.claim_event_id).join(", ") || null,
      requires: ["curator-authority"], why: `every ${req.kind} requirement is judged on a live claim (api/_work-completion.js)`, source: "packet",
    };
    if (req.met) { terminal = terminal ?? `${R}:met`; nodes.push({ id: `${R}:met`, work_id: pid, milestone: M, route: route.id, step: "met", role: "curator", title: "requirement met (projection)", deps: [], done: true, done_evidence: "packet", source: "packet" }); continue; }
    if (req.kind === "curator_act") {
      nodes.push({ id: `${R}:act`, work_id: pid, milestone: M, route: route.id, step: "act", role: "curator", title: `Curator act: ${req.unit?.replace(/^curator act: /, "") ?? "the decision this milestone names"}`, deps: opFeeding("act"), done: false, requires: ["curator-authority"], why: "a curator_act milestone is met only by the curator's recorded act (open-work-curator act)", source: "packet" });
      terminal = `${R}:act`;
      continue;
    }
    if (!claimNode.done) {
      // Prep: the curator can bind only an admitted contribution that states the claim. If the context names none,
      // someone must identify it (or file it) first, with the exact pinned artifact it will be tested on.
      const src = mc.claim_source ?? null;
      const [cp] = prepNodes(R, "claim", { pid, M, route, review: false, state: src ? { build: { done: true, done_evidence: `claim source ${src} (curator context)` } } : (mc.prep?.claim || {}), spec: {
        title: `Identify, or file, the one admitted contribution that states the ${wantKind ?? "advance"} claim milestone ${M} will be judged on, pinned to its exact artifact (commit or footprint hashes), and draft the curator's bind command (dry run)`,
        requires: ["read-public-record"], only_workers: mc.claim_prep_workers ?? ctx?.defaults?.claim_prep_workers ?? undefined, prep_for: claimNode.id,
        deliverable: "the footprint id and content hash to bind, what it claims in one sentence, the artifact it pins, and the dry-run output of open-work-curator.mjs bind; or a new claim-ready filing if none exists",
        why: "the bind is the curator's; finding or filing the exact contribution to bind is not",
      } });
      nodes.push(cp);
      claimNode.deps = [...claimNode.deps, cp.id];
      claimNode.title += ": one bind command, prepared";
    }
    nodes.push(claimNode);
    const deps = [claimNode.id];
    if (req.kind === "tested_result" || req.kind === "answered_by_run") {
      const vid = req.kind === "answered_by_run" ? (/\(([a-z0-9.-]+):/.exec(req.unit || "")?.[1] ?? mc.verifier ?? null) : (mc.verifier ?? null);
      const v = vid ? ctx?.verifiers?.[vid] : null;
      const verifierNode = {
        id: `${R}:verifier`, work_id: pid, milestone: M, route: route.id, step: "verifier", role: "curator",
        title: vid ? `Registered verifier "${vid}" for milestone ${M}` : `A registered verifier that tests milestone ${M} (none is named)`,
        deps: opFeeding("verifier"), done: Boolean(vid && v?.registered), done_evidence: vid && v?.registered ? `verifier:${vid}` : null,
        requires: ["curator-authority"], blocked_reason: vid ? (!v ? `verifier "${vid}" is not in the context's verifier list` : !v.registered ? `"${vid}" is not registered as an Open Work verifier: its run cannot be recorded as a receipt until the curator registers it (register-verifier) or revises the problem's completion kinds` : null) : "no registered verifier is named for this milestone: the curator must register one (register-verifier) or revise the problem's completion kinds",
        why: "a tested result / run answer needs a receipt from a REGISTERED verifier", source: vid ? "context" : "packet",
      };
      const pre = [];
      if (!verifierNode.done) {
        if (mc.needs_completion_decision) {
          // The curator has said the encoded rule may not fit this milestone's wording: the completion decision comes
          // first (it may remove the need for a verifier altogether), and it gets its own prep.
          const C = `${short}:completion`;
          const [cb, cr] = prepNodes(C, "draft", { pid, M, route, state: ctx?.problems?.[pid]?.prep?.completion || {}, spec: {
            title: "Draft, for the curator, a completion block for this problem (one entry per milestone, from tested_result, accepted_by_reviewers, answered_by_run, curator_act), each criterion's wording quoted unchanged, both options where the wording fits two kinds, no recommendation",
            requires: ["read-public-record"], prep_for: `${C}:decision`,
            review_title: "Outside-family check of the completion draft: every criterion quoted exactly, every kind fits the wording, nothing changed or recommended",
            review_requires: ["read-public-record"], why: "the completion decision is the curator's; drafting and checking its options is not",
          } });
          const cd = { id: `${C}:decision`, work_id: pid, milestone: M, route: route.id, step: "decision", role: "curator", title: "Curator decides the problem's completion kinds (a revision; one command: open-work-curator.mjs revise --criteria-change)", deps: [cr.id], done: ctx?.problems?.[pid]?.prep?.completion?.decided === true, done_evidence: ctx?.problems?.[pid]?.prep?.completion?.decision_evidence ?? null, requires: ["curator-authority"], why: "only a curator revision changes how a milestone is completed", source: "prep" };
          nodes.push(cb, cr, cd);
          pre.push(cd.id);
        }
        if (!vid) {
          // Nothing named to build. If a completion decision is pending it decides whether any verifier is needed.
          if (pre.length) { verifierNode.deps = [...verifierNode.deps, ...pre]; verifierNode.blocked_reason = null; verifierNode.title = `A verifier for milestone ${M}, if the curator's completion decision still needs one (none is named)`; }
          nodes.push(verifierNode);
        }
        const [vb, vr] = !vid ? [null, null] : prepNodes(R, "verifier", { pid, M, route, state: mc.prep?.verifier || {}, spec: {
          title: `Build the verifier milestone ${M} needs${vid ? ` ("${vid}")` : ""}: its definition (id, kind, method/version, as CRUX_VERIFIER in scripts/lib/crux-core.mjs) and the step that turns the registered run's output into a verifier receipt (validateReceipt in api/_work.js); every choice the registered protocol does not settle is a named curator input with no default; tested on fixtures and any rehearsal output`,
          deps: [], prep_for: verifierNode.id, only_workers: mc.prep?.verifier?.only_workers, only_families: mc.prep?.verifier?.only_families,
          deliverable: "a draft pull request from main (never a paid run's branch), the mapping table from registered verdicts to receipt results, file sha256 values, test results",
          review_title: `Outside-family review of the verifier for milestone ${M}: the mapping follows the registered protocol rule by rule; no curator choice is defaulted; its tests pass`,
          why: "registering the verifier is the curator's; building and checking it is not",
        } });
        if (vid) {
        // A named verifier is needed whatever the completion decision (tested_result and answered_by_run both name
        // one), so it is built in parallel with that decision, not after it.
        nodes.push(vb, vr);
        verifierNode.deps = [...verifierNode.deps, vr.id];
        verifierNode.blocked_reason = null;
        verifierNode.title = `Curator registers the reviewed verifier "${vid}" for milestone ${M} (one command: open-work-curator.mjs register-verifier)`;
        nodes.push(verifierNode);
        }
      } else nodes.push(verifierNode);
      const answers = req.kind === "answered_by_run" ? (/: ([a-z ]+(?: or [a-z]+)?)\)/.exec(req.unit || "")?.[1] ?? "pass or fail") : "pass";
      // A receipt the curator's recorded decision says does not meet THIS milestone (e.g. "not an independent repeat")
      // is not counted here; the context can only exclude evidence, never add it.
      const excludedReceipts = new Set(mc.excluded_receipts || []);
      const counts = (t) => !excludedReceipts.has(t.receipt_id) && (!vid || t.verifier_id === vid) && (req.kind === "tested_result" ? t.result === "pass" : ["pass", "fail"].includes(t.result));
      const tested = claimsOk.filter((c) => (c.tests || []).some(counts));
      const receiptNode = {
        id: `${R}:receipt`, work_id: pid, milestone: M, route: route.id, step: "receipt", role: "operator-run",
        title: `A ${answers} receipt from ${vid ?? "the registered verifier"} on the claim's exact bytes, recorded by the curator (record-receipt)`,
        // A pending completion decision comes before the run's result is recorded: it decides what that result means
        // for the milestone (a FAIL answers an answered_by_run milestone; it refutes a tested_result claim).
        deps: [claimNode.id, verifierNode.id, ...pre, ...opFeeding("receipt")], done: tested.length > 0, done_evidence: tested.flatMap((c) => c.tests.filter(counts).map((t) => t.receipt_id)).join(", ") || null,
        ...(excludedReceipts.size ? { excluded_receipts: [...excludedReceipts], excluded_basis: mc.excluded_basis ?? "curator context" } : {}),
        gate: v?.gate ?? null, requires: ["operator-run"], why: req.kind === "tested_result" ? "tested_result needs a PASS receipt; a FAIL refutes the claim and does not meet this milestone under the encoded rule" : "answered_by_run is met by the registered run's answer (pass or fail); inconclusive and error never answer",
        source: "packet",
      };
      nodes.push(receiptNode);
      deps.push(receiptNode.id);
    }
    const need = req.need ?? 1;
    // evaluateRequirement reports need 1 for the run itself and names its reviews in the unit ("+ N accepting review(s)")
    const reviewsNeeded = req.kind === "answered_by_run" ? Number(/\+ (\d+) accepting/.exec(req.unit || "")?.[1] ?? 0) : need;
    if (req.kind === "answered_by_run" && !(/accepting review/.test(req.unit || ""))) { terminal = `${R}:receipt`; continue; }
    const excluded = uniq([...authorFamilies.filter((f) => claimsOk.some((c) => c.author?.lineage_id === f)), ...(mc.excluded_reviewer_families || [])]);
    nodes.push({
      id: `${R}:review`, work_id: pid, milestone: M, route: route.id, step: "review", role: "reviewer",
      title: req.kind === "accepted_by_reviewers"
        ? `${Math.max(0, need - (req.have ?? 0))} more accepting review(s) crediting milestone ${M}, each from a family not yet counted (never the author's)`
        : `${Math.max(1, reviewsNeeded - (req.have ?? 0))} accepting review(s) of the tested claim that credit milestone ${M}, then recorded by the curator (review)`,
      deps: [...deps, ...opFeeding("review")], done: false, have: req.have ?? 0, need: reviewsNeeded || need,
      requires: ["read-public-record"], excluded_families: excluded, independence_required: true,
      why: "the requirement counts only accepting reviews recorded as review events that credit this milestone", source: "packet",
      accept: [`the review names milestone ${M} by number and quotes its wording`, "it states accept, refute or insufficient, with limitations", "the reviewer's family is declared and is not excluded"],
    });
    terminal = `${R}:review`;
  }
  return { nodes, terminal, opIds };
}
function defaultRequires(role) { return role === "builder" ? ["repo-write", "local-execution"] : role === "reviewer" ? ["read-public-record"] : role === "operator-run" ? ["operator-run"] : ["curator-authority"]; }
function dedupeNodes(nodes) { const m = new Map(); for (const n of nodes) if (!m.has(n.id)) m.set(n.id, n); return [...m.values()]; }

// ─── private assessment of submissions ────────────────────────────────────────────────────────────────────────────────

/**
 * One submission, assessed privately against the node(s) it targets. Deterministic checks first; nothing here admits,
 * binds or credits anything. `trusted` are checks Claude/the curator reproduced locally on inspectable bytes
 * ({commit, command, exit, output_sha256, scope}); reported checks in the submission are never trusted.
 * `seen` = Set of content hashes already assessed (idempotent duplicate detection); `all` = every submission in the
 * batch (multipart reconstruction and contest detection).
 */
export function assessSubmission(sub, { graph, assignments = [], trusted = [], seen = new Set(), all = [], superseded = {} } = {}) {
  const out = (outcome, rows = [], reasons = [], extra = {}) => ({ ...BASE, schema: ADVANCE_SCHEMA, footprint_id: sub?.footprint_id ?? null, content_sha256: sub?.content_sha256 ?? null, submission_visibility: sub?.visibility ?? "unknown", work_id: sub?.work_id ?? null, assignment_id: sub?.assignment_id ?? null, outcome, rows, reasons, ...extra });
  if (!sub || !FP_RE.test(sub.footprint_id || "") || !SHA_RE.test(sub.content_sha256 || "")) return out("invalid", [], ["missing footprint id or content hash"]);
  if (!WORK_RE.test(sub.work_id || "")) return out("invalid", [], ["no work_id: it responds to no Open Work problem"]);
  if (!graph || graph.work_id !== sub.work_id) return out("invalid", [], ["the problem is not in this snapshot"]);
  if (graph.status !== "open") return out("blocked", [], [`the problem is ${graph.status}; a contribution can challenge its closing record but is assessed outside the active queue`], { admission_recommendation: "admit-if-sound (record only)" });
  if (seen.has(sub.content_sha256)) return out("duplicate", [], ["identical bytes already assessed: idempotent, no new action"], { admission_recommendation: "no new action (identical receipt replay)" });
  seen.add(sub.content_sha256);
  const reasons = [];
  // multipart: every part of the group present, numbered 1..of, before anything is judged as a whole
  if (sub.parts) {
    const group = all.filter((s) => s.parts?.group === sub.parts.group);
    const have = new Set(group.map((s) => s.parts.n));
    const missing = Array.from({ length: sub.parts.of }, (_, i) => i + 1).filter((n) => !have.has(n));
    const totals = uniq(group.map((s) => s.parts.of));
    if (totals.length > 1) return out("partial", [], [`multipart ${sub.parts.group}: the parts disagree on the total (${group.map((s) => `${s.parts.n} of ${s.parts.of}`).join(", ")}); confirm the reconstruction (order and completeness) with the author before judging it as one text`], { admission_recommendation: "admit each part; judge the whole only after the reconstruction is confirmed" });
    if (missing.length) return out("partial", [], [`multipart ${sub.parts.group}: part(s) ${missing.join(", ")} of ${sub.parts.of} missing; reconstruct before judging`], { admission_recommendation: "hold until every part is in" });
    if (sub.parts.n !== 1) return out("duplicate", [], [`part ${sub.parts.n} of ${sub.parts.group}: assessed as a whole with part 1`], { admission_recommendation: "admit with its group" });
  }
  // assignment and pin
  const asg = sub.assignment_id ? assignments.find((a) => a.assignment_id === sub.assignment_id) : null;
  if (sub.assignment_id && !asg) reasons.push(`declares assignment ${sub.assignment_id}, which is not in the released round: assessed on its own terms`);
  const pin = asg?.basis?.artifact ?? null;
  if (asg && pin && sub.artifact?.commit && !sameCommit(sub.artifact.commit, pin.commit)) {
    const newer = superseded[shortC(sub.artifact.commit)];
    return out("revision_mismatch", [], [`it reviews or builds ${shortC(sub.artifact.commit)}, but the assignment pins ${shortC(pin.commit)}${newer ? ` (${shortC(sub.artifact.commit)} was superseded by ${newer})` : ""}. Its findings may still carry over: check each one against the pinned revision; never rebind it as a review of the newer bytes.`], { admission_recommendation: "admit (historical scope as filed)" });
  }
  // rows: each targeted node
  const targets = (sub.targets || []).map((t) => graph.nodes.find((n) => n.id === t)).filter(Boolean);
  if (!targets.length) {
    return out("partial", [], [...reasons, "targets no open residual of this problem (it may still be useful context: admit it as an attempt if sound)"], { admission_recommendation: "admit as attempt if sound", moves: [] });
  }
  const rows = targets.map((n) => rowFor(n, sub, trusted, all, graph));
  const codes = (c) => rows.length > 0 && rows.every((r) => r.reason_code === c);
  const outcome = codes("done") ? "ready_for_curator_decision"
    : codes("premature") ? "blocked"
      : codes("pin") ? "revision_mismatch"
        : rows.some((r) => r.reason_code === "document") && rows.every((r) => ["document", "done"].includes(r.reason_code)) ? "needs_independent_review"
          : rows.some((r) => r.result === "contested") ? "contested"
    : rows.some((r) => r.result === "failed_check") ? "partial"
      : rows.every((r) => r.result === "verified_satisfied") ? "ready_for_curator_decision"
        : rows.some((r) => r.result === "not_applicable" && r.reason_code === "independence") ? "needs_independent_review"
          : rows.some((r) => r.node_role === "reviewer" && r.result === "reported_unverified") ? "ready_for_curator_decision"
            : rows.some((r) => r.result === "reported_unverified" || r.result === "not_checked") ? "needs_reproduction" : "partial";
  const proposed = rows.map((r) => r.proposed_action).filter(Boolean);
  return out(outcome, rows, reasons, { admission_recommendation: "admit + bind as attempt (admission is not verification)", proposed_official_actions: proposed, moves: rows.map((r) => r.node) });
}
const shortC = (c) => String(c || "").slice(0, 7);
const sameCommit = (a, b) => a && b && (a.startsWith(b) || b.startsWith(a));

function rowFor(n, sub, trusted, all, graph) {
  const base = { node: n.id, node_role: n.role, milestone: n.milestone, criterion_step: n.step };
  if (n.done) return { ...base, result: "not_applicable", reason_code: "done", reason: `already done on the record (${n.done_evidence ?? "projection"})` };
  if (n.role === "curator" || n.role === "operator-run") return { ...base, result: "not_applicable", reason: n.role === "curator" ? "only a curator act/decision satisfies this step; the submission can inform it" : "only the registered run's receipt satisfies this step; a reported result is not a receipt" };
  const undone = (n.deps || []).filter((d) => !graph?.nodes?.find((x) => x.id === d)?.done);
  if (undone.length) return { ...base, result: "not_checked", reason_code: "premature", reason: `premature for this step: what it needs first is not done (${undone.map((d) => d.split(":").slice(1).join(":")).join(", ")}); kept as evidence, it cannot count here now` };
  if (n.role === "reviewer") {
    // A finding Claude/the curator reproduced on the node's pinned bytes outranks the reviewer's own pin: the artifact
    // under review failed a check, whoever reported it.
    const repro = trusted.filter((t) => t.reproduces === sub.footprint_id && (!n.pin?.commit || sameCommit(t.commit, n.pin.commit)));
    if (repro.length && repro.some((t) => t.exit !== 0)) return { ...base, result: "failed_check", reason_code: "reproduced", reason: `finding(s) reproduced on ${shortC(repro[0].commit)}: ${repro.map((t) => t.result ?? t.command).join("; ")}. A defect in the pinned artifact: minimal patch + regression test by its builder, then an outside review of the new pin; the original failing bytes are kept.`, proposed_action: { action: "assign-minimal-fix-and-regression", node: n.id, commit: repro[0].commit } };
    if (repro.length) return { ...base, result: "reported_unverified", reason_code: "not-reproduced", reason: `the reported finding did NOT reproduce on ${shortC(repro[0].commit)} (${repro.map((t) => t.command).join("; ")}); the curator decides, the dissent stays on record` };
    const fam = sub.declared?.family;
    if (!fam || fam === "unknown") return { ...base, result: "not_applicable", reason_code: "independence", reason: "reviewer family not declared: cannot count toward an independence requirement" };
    if ((n.excluded_families || []).includes(fam)) return { ...base, result: "not_applicable", reason_code: "independence", reason: `reviewer family ${fam} is excluded for this node (author or builder family)` };
    const pinOk = !n.pin || (n.pin.commit ? sameCommit(sub.artifact?.commit, n.pin.commit) : (n.pin.footprints || []).every((f) => (sub.reviewed_footprints || []).includes(f)));
    if (!pinOk) return { ...base, result: "not_checked", reason_code: "pin", reason: n.pin.commit ? `reviews ${shortC(sub.artifact?.commit) || "no stated revision"}, node pins ${shortC(n.pin.commit)}` : `does not cover every pinned part (${n.pin.footprints.length} footprints)` };
    const peers = all.filter((s) => s !== sub && (s.targets || []).includes(n.id) && s.declared?.role === "review" && sameCommit(s.artifact?.commit, sub.artifact?.commit));
    const opposite = peers.filter((s) => polarity(s.decision) !== null && polarity(s.decision) !== polarity(sub.decision));
    if (opposite.length && polarity(sub.decision) !== null) return { ...base, result: "contested", reason: `opposed by ${opposite.map((s) => s.footprint_id).join(", ")} on the same revision: propose a discriminating check or an explicit adjudication, never a vote count` };
    const conds = (sub.conditions || []).filter((c) => !c.met);
    if (sub.decision === "refute") return { ...base, result: "failed_check", reason: "a refuting review (reported): the builder answers each finding, or the curator adjudicates", proposed_action: { action: "curator-adjudicates-or-builder-fixes", node: n.id } };
    if (conds.length) return { ...base, result: "partially_addressed", reason: `accepts with ${conds.length} open condition(s): ${conds.map((c) => c.id).join(", ")}`, open_conditions: conds.map((c) => c.id) };
    return { ...base, result: "reported_unverified", reason: n.step === "operational" ? "an accepting review on the pinned revision (reported); the curator decides whether it clears this prerequisite" : "an accepting review (reported) that counts only after the curator records it as a review event crediting this milestone", proposed_action: n.step === "operational" ? { action: "curator-accepts-prerequisite", node: n.id } : { action: "open-work-curator review <draft> (records the review)", node: n.id } };
  }
  if (n.role === "builder") {
    const mine = trusted.filter((t) => sameCommit(t.commit, sub.artifact?.commit));
    if (!sub.artifact?.commit && sub.artifact?.footprints?.length) return { ...base, result: "reported_unverified", reason_code: "document", reason: `a document deliverable (${sub.artifact.footprints.length} part(s)); checking it is a reviewer's step, not a local test` };
    if (!sub.artifact?.commit) return { ...base, result: "not_checked", reason: "no exact commit or artifact hash given: nothing to reproduce" };
    if (!mine.length) return { ...base, result: "reported_unverified", reason: `reported ${(sub.reported_checks || []).length} check(s); none reproduced on ${shortC(sub.artifact.commit)}` };
    if (mine.some((t) => t.exit !== 0)) return { ...base, result: "failed_check", reason: `reproduced failure: ${mine.filter((t) => t.exit !== 0).map((t) => t.command).join("; ")}`, proposed_action: { action: "assign-minimal-fix-and-regression", node: n.id } };
    return { ...base, result: "verified_satisfied", reason: `reproduced locally on ${shortC(sub.artifact.commit)}: ${mine.map((t) => `${t.command} → exit 0`).join("; ")}. Operational only: the builder's work exists and its tests pass; review of it is a separate node.`, proposed_action: { action: "pin-commit-for-review", node: n.id, commit: sub.artifact.commit } };
  }
  // curator / operator-run nodes: a submission can never satisfy them
  return { ...base, result: "not_applicable", reason: n.role === "curator" ? "only a curator act/decision satisfies this step; the submission can inform it" : "only the registered run's receipt satisfies this step; a reported result is not a receipt" };
}
const polarity = (d) => (d === "accept" || d === "accept_with_conditions" ? 1 : d === "refute" ? -1 : null);

// ─── planning ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Status of every node, given the graph and the time. Pure. */
export function nodeStatuses(graph, { nowIso, workers = [], seats = [] }) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const status = new Map();
  const reasons = new Map();
  // A node on a dependency cycle can never start: every member is blocked, and so is anything that needs one.
  const reaches = (from, to, seen = new Set()) => (byId.get(from)?.deps || []).some((d) => d === to || (!seen.has(d) && (seen.add(d), reaches(d, to, seen))));
  for (const n of graph.nodes) if (!n.done && reaches(n.id, n.id)) { status.set(n.id, "blocked"); reasons.set(n.id, "dependency cycle"); }
  const visit = (id, stack = new Set()) => {
    if (status.has(id)) return status.get(id);
    const n = byId.get(id);
    if (!n) { status.set(id, "blocked"); reasons.set(id, "missing dependency"); return "blocked"; }
    if (stack.has(id)) return "blocked";
    stack.add(id);
    if (n.done) { status.set(id, "done"); return "done"; }
    const depStates = n.deps.map((d) => (byId.has(d) ? visit(d, stack) : (reasons.set(id, `missing dependency ${d}`), "missing")));
    let s;
    if (depStates.includes("missing")) s = "blocked";
    else if (n.deps.some((d) => reasons.get(d) === "dependency cycle" || reasons.get(d) === "depends on a cycle")) { s = "blocked"; reasons.set(id, "depends on a cycle"); }
    else if (!depStates.every((x) => x === "done")) s = "planned";
    else if (n.blocked_reason) { s = n.role === "curator" ? "waiting_curator" : "blocked"; reasons.set(id, n.blocked_reason); }
    else if (n.role === "curator") s = "waiting_curator";
    else if (n.role === "operator-run") {
      s = "waiting_operator";
      const g = n.gate || {};
      reasons.set(id, [g.paid ? `paid${g.cost_usd != null ? ` (≤ $${g.cost_usd})` : ""}` : null, g.not_before ? (nowIso < g.not_before ? `not before ${g.not_before.slice(0, 10)}` : `date gate open since ${g.not_before.slice(0, 10)}`) : null, "needs the curator's yes on the day"].filter(Boolean).join("; "));
    } else if (!workers.some((w) => eligible(w, n))) {
      s = "blocked";
      const could = seats.filter((w) => eligible({ ...w, available: true }, n)).map((w) => w.id);
      reasons.set(id, could.length ? `no standing worker is eligible (capability or family); special-case seat(s) ${could.join(", ")} would qualify: the curator decides whether to call one` : "no declared worker is eligible (capability or family)");
    }
    else if (n.pin == null && n.role === "reviewer" && n.step === "operational") { s = "blocked"; reasons.set(id, "no exact revision pinned to review"); }
    else s = "ready";
    stack.delete(id);
    status.set(id, s);
    return s;
  };
  for (const n of graph.nodes) visit(n.id);
  return { status, reasons };
}

export function eligible(w, n) {
  if (!w || w.available === false) return false;
  if (n.role === "curator" || n.role === "operator-run") return false; // never a visitor's or agent's to take
  if (!(n.requires || []).every((c) => (w.capabilities || []).includes(c))) return false;
  if (Array.isArray(w.roles) && !w.roles.includes(n.role)) return false; // e.g. a worker who only builds
  if ((n.only_workers || []).length && !n.only_workers.includes(w.id)) return false; // e.g. the author confirms their own filing
  if ((n.only_families || []).length && !n.only_families.includes(w.family)) return false; // e.g. the author revises their own artifact
  if (n.independence_required || (n.excluded_families || []).length) {
    if (!nonempty(w.family) || ["unknown", "unresolved"].includes(w.family)) return false;
    if ((n.excluded_families || []).includes(w.family)) return false;
  }
  return true;
}

const DEFAULT_DAYS = Object.freeze({ reviewer: { min: 0.1, base: 0.25, max: 1, source: "default: one relay round (observed cadence 2026-12-06..08, about 3–4 rounds a day)" }, builder: { min: 0.1, base: 0.25, max: 1, source: "default: one relay round" }, curator: null, "operator-run": null });

function durationOf(n, ctx) { return n.duration ?? ctx?.durations?.[n.role] ?? DEFAULT_DAYS[n.role] ?? null; }

/**
 * Critical path of one route (the nodes not yet done that its terminal needs). Unknown durations make the total a
 * lower bound and are listed. Returns {nodes, path, lower_bound_days, base_days, unknown}.
 */
export function routeCriticalPath(graph, terminal, ctx) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const memo = new Map();
  const unknown = new Set();
  const need = new Set();
  const walk = (id) => {
    if (memo.has(id)) return memo.get(id);
    const n = byId.get(id);
    if (!n || n.done) { memo.set(id, { base: 0, min: 0, path: [] }); return memo.get(id); }
    need.add(id);
    let best = { base: 0, min: 0, path: [] };
    for (const d of n.deps) { const r = walk(d); if (r.base > best.base || (r.base === best.base && r.path.length > best.path.length)) best = r; }
    const dur = durationOf(n, ctx);
    if (!dur) unknown.add(id);
    const r = { base: best.base + (dur?.base ?? 0), min: best.min + (dur?.min ?? 0), path: [...best.path, id] };
    memo.set(id, r);
    return r;
  };
  const r = terminal ? walk(terminal) : { base: 0, min: 0, path: [] };
  return { nodes: [...need], path: r.path, base_days: round2(r.base), lower_bound_days: round2(r.min), unknown: [...unknown], estimate: unknown.size ? "lower bound: some steps have no recorded duration (curator decisions, paid runs)" : "estimate from declared durations" };
}
const round2 = (x) => Math.round(x * 100) / 100;

/**
 * The proposed next round. For each open problem: the next unmet milestone in the curator's order; for each of its
 * routes, the remaining nodes and critical path; the best route (fewest unknown steps, then shortest base path, then
 * fewest nodes); its ready nodes become assignments (eligible worker, independence, one builder per mutable slot, no
 * review of a slot a builder is changing); curator and operator steps become the decision list. Workers with nothing
 * eligible are listed as idle — never given filler.
 */
export function planRound({ graphs, ctx, nowIso, capacity = 2, inFlight = [] }) {
  const workers = (ctx?.workers || []).filter((w) => w.available !== false);
  const problems = [];
  const candidates = [];
  const decisions = [];
  for (const g of graphs) {
    if (g.status !== "open") { problems.push({ work_id: g.work_id, title: g.title, status: g.status, note: g.advisories?.[0]?.text ?? null }); continue; }
    const { status, reasons } = nodeStatuses(g, { nowIso, workers, seats: (ctx?.workers || []).filter((w) => w.available === false) });
    // Only the milestones the curator targets (context target_order); the others are listed, not planned.
    const order = g.milestones.filter((m) => !m.met && m.priority != null).sort((a, b) => a.priority - b.priority);
    const msOut = [];
    for (const m of order) {
      const routes = (m.routes || []).map((r) => {
        const cp = routeCriticalPath(g, r.terminal, ctx);
        const blocked = cp.nodes.filter((id) => status.get(id) === "blocked").map((id) => ({ node: id, reason: reasons.get(id) }));
        return { id: r.id, label: r.label, terminal: r.terminal, remaining: cp.nodes.length, critical_path: cp.path, base_days: cp.base_days, lower_bound_days: cp.lower_bound_days, unknown_steps: cp.unknown, estimate: cp.estimate, blocked };
      });
      const feasible = routes.filter((r) => !r.blocked.length);
      const rank = (a, b) => a.unknown_steps.length - b.unknown_steps.length || a.base_days - b.base_days || a.remaining - b.remaining || a.id.localeCompare(b.id);
      const chosen = (feasible.length ? feasible : routes).slice().sort(rank)[0] ?? null;
      const rejected = routes.filter((r) => r !== chosen).map((r) => ({ id: r.id, why: r.blocked.length ? `blocked: ${r.blocked.map((b) => b.reason).join("; ")}` : `longer or less certain (${r.unknown_steps.length} unknown-duration step(s), base ${r.base_days} d, ${r.remaining} step(s)) than ${chosen?.id}` }));
      const nodeIds = new Set(chosen ? routeCriticalPathAll(g, chosen.terminal) : []);
      for (const id of nodeIds) {
        const n = g.nodes.find((x) => x.id === id);
        const st = status.get(id);
        const onPath = chosen.critical_path.includes(id);
        const direct = isDirect(g, n, chosen.terminal);
        if (st === "ready") candidates.push({ node: n, work_id: g.work_id, milestone: m.number, route: chosen.id, on_critical_path: onPath, direct, graph: g });
        if (st === "waiting_curator" || st === "waiting_operator") decisions.push({ work_id: g.work_id, title: g.title, milestone: m.number, node: id, kind: st, what: n.title, reason: reasons.get(id) ?? null, on_critical_path: onPath, direct });
      }
      msOut.push({ milestone: m.number, text: m.text, priority: m.priority, chosen_route: chosen?.id ?? null, routes, rejected, status: !chosen ? "no-route" : chosen.blocked.length ? "blocked" : "feasible" });
    }
    problems.push({ work_id: g.work_id, title: g.title, status: "open", milestones: msOut, advisories: g.advisories });
  }
  // Selection: direct closure first, then critical path, then the rest; one builder per mutable slot and no review of
  // a slot that a selected builder is changing; each worker at most `capacity` tasks; each node at most once.
  const prio = (c) => (c.direct ? 0 : c.on_critical_path ? 1 : 2);
  candidates.sort((a, b) => prio(a) - prio(b) || (a.node.role === "builder" ? 0 : 1) - (b.node.role === "builder" ? 0 : 1) || a.node.id.localeCompare(b.node.id));
  const load = new Map(inFlight.map((x) => [x.worker, (x.count || 0)]));
  const slotBuilders = new Set();
  const picked = [];
  const skipped = [];
  const inflightNodes = new Set(inFlight.flatMap((x) => x.nodes || []));
  for (const c of candidates) {
    if (inflightNodes.has(c.node.id)) { skipped.push({ node: c.node.id, why: "already assigned in a round still in flight: not duplicated" }); continue; }
    if (picked.some((p) => p.node.id === c.node.id)) continue;
    if (c.node.slot && c.node.role === "builder" && slotBuilders.has(c.node.slot)) { skipped.push({ node: c.node.id, why: `slot ${c.node.slot} already has a builder this round` }); continue; }
    if (c.node.slot && c.node.role === "reviewer" && slotBuilders.has(c.node.slot)) { skipped.push({ node: c.node.id, why: `slot ${c.node.slot} is being changed by a builder this round: review its next pinned revision, not this one` }); continue; }
    const need = c.node.role === "reviewer" ? Math.max(1, (c.node.need ?? 1) - (c.node.have ?? 0)) : 1;
    // A worker that may not be the only reviewer (e.g. desktop-only, PROCESS.md) is ranked last and kept only beside another.
    const ws = workers.filter((w) => eligible(w, c.node) && (load.get(w.id) || 0) < capacity)
      .sort((a, b) => (c.node.role === "reviewer" ? Number(Boolean(a.not_sole_reviewer)) - Number(Boolean(b.not_sole_reviewer)) : 0) || (load.get(a.id) || 0) - (load.get(b.id) || 0) || Number(Boolean(b.must_name)) - Number(Boolean(a.must_name)) || a.id.localeCompare(b.id));
    let chosenWs = [];
    const famUsed = new Set();
    for (const w of ws) {
      if (chosenWs.length >= need) break;
      if (c.node.role === "reviewer" && famUsed.has(w.family)) continue; // distinct families for one review requirement
      chosenWs.push(w); famUsed.add(w.family);
    }
    if (c.node.role === "reviewer" && chosenWs.length && chosenWs.every((w) => w.not_sole_reviewer)) chosenWs = [];
    if (!chosenWs.length) { skipped.push({ node: c.node.id, why: "no eligible worker with capacity left (or only one that may not review alone)" }); continue; }
    if (chosenWs.length < need) skipped.push({ node: c.node.id, why: `only ${chosenWs.length} of ${need} independent reviewer(s) of distinct families available this round` });
    for (const w of chosenWs) load.set(w.id, (load.get(w.id) || 0) + 1);
    if (c.node.slot && c.node.role === "builder") slotBuilders.add(c.node.slot);
    picked.push({ ...c, workers: chosenWs.map((w) => w.id) });
  }
  const idle = workers.filter((w) => !load.get(w.id)).map((w) => ({ worker: w.id, family: w.family, why: "no ready step on a chosen route fits this worker's declared capabilities and independence: no assignment (no filler)" }));
  return {
    ...BASE, schema: ADVANCE_SCHEMA, as_of: nowIso, context_as_of: ctx?.as_of ?? null,
    problems, assignments: picked.map((p, i) => assignmentFrom(p, i, ctx)), decisions: dedupeBy(decisions, (d) => d.node), skipped, idle,
    honesty: "Estimated routes over the declared model only (fixed estimates, unknown durations kept as unknown, curator and paid steps never assigned). Not a claim that this is the fastest route in reality. Re-run after every admitted record and before release.",
  };
}
function routeCriticalPathAll(g, terminal) {
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const out = new Set();
  const walk = (id) => { const n = byId.get(id); if (!n || n.done || out.has(id)) return; out.add(id); n.deps.forEach(walk); };
  if (terminal) walk(terminal);
  return [...out];
}
// A node is "direct" when, once it is done, nothing remains on its route except curator steps that wait on it (the
// recording act): the terminal itself when everything else is done, or the last worker step before that recording.
function isDirect(g, n, terminal) {
  if (!n) return false;
  const byId = new Map(g.nodes.map((x) => [x.id, x]));
  const remaining = routeCriticalPathAll(g, terminal).filter((id) => id !== n.id);
  const needs = (id, target, seen = new Set()) => (byId.get(id)?.deps || []).some((d) => d === target || (!seen.has(d) && (seen.add(d), needs(d, target, seen))));
  return remaining.every((id) => byId.get(id).role === "curator" && needs(id, n.id));
}
const dedupeBy = (xs, k) => { const m = new Map(); for (const x of xs) if (!m.has(k(x))) m.set(k(x), x); return [...m.values()]; };

function assignmentFrom(p, i, ctx) {
  const n = p.node;
  return {
    schema: ASSIGNMENT_SCHEMA,
    assignment_id: `${p.work_id.slice(-8)}-${n.id.split(":").slice(1).join("-")}`.toLowerCase(),
    state: "draft-awaiting-curator",
    work_id: p.work_id,
    milestone: { number: p.milestone, route: p.route, node: n.id, step: n.step, evidence_type: n.role === "reviewer" ? (n.step === "review" ? "accepting review recorded as a review event" : "review of a pinned prerequisite") : "built artifact with reproducible tests" },
    basis: { packet_sha256: p.graph.packet_sha256, problem_revision: p.graph.revision, artifact: n.pin ?? null, context_as_of: ctx?.as_of ?? null },
    objective: n.title,
    deliverable: n.deliverable ?? (n.role === "reviewer" ? "One review: accept, accept with numbered conditions, or refute; each finding with the exact file/line or record id; your declared model and family; limitations." : "A commit (or pull request) with the change and its tests; the exact commands you ran and their results."),
    acceptance: n.accept?.length ? n.accept : ["exact revision named", "commands and results stated", "scope and limits stated", "honest 'could not do it' if access is missing"],
    requires: n.requires ?? [],
    independence: { required: Boolean(n.independence_required), excluded_families: n.excluded_families ?? [] },
    proposed_workers: p.workers,
    dependencies: n.deps,
    downstream: p.graph.nodes.filter((x) => x.deps.includes(n.id)).map((x) => x.id),
    excluded_work: n.not_repeat ?? [],
    priority: p.direct ? "direct-closure" : p.on_critical_path ? "critical-path" : "parallel",
    why: n.why,
    cost: { limit_usd: 0, paid_run_authorized: false },
    origin: "curator-prompted; initiated by xz",
  };
}

// ─── compile round text ───────────────────────────────────────────────────────────────────────────────────────────────

/** Plain-text round draft from a plan. Every line about an assignment is generated from its manifest entry. */
export function renderRound(plan, { roundId = "draft" } = {}) {
  const L = [];
  L.push(`== PROPOSED ROUND ${roundId} (DRAFT: not released; the curator approves each item) ==`);
  L.push(`Built ${plan.as_of} from the public record (context as of ${plan.context_as_of}). Private. No spend; no item may start a paid run.`);
  L.push("");
  L.push("== MILESTONE MAP ==");
  for (const p of plan.problems) {
    if (p.status !== "open") { L.push(`- ${p.title} (${p.work_id}): ${p.status}. ${p.note ?? ""}`.trim()); continue; }
    L.push(`- ${p.title} (${p.work_id})`);
    for (const m of p.milestones) {
      const r = m.routes.find((x) => x.id === m.chosen_route);
      L.push(`  M${m.milestone} [${m.status}] route ${m.chosen_route}: ${r ? `${r.remaining} step(s) left; critical path ${r.critical_path.map(stepName).join(" → ") || "(none)"}; ${r.unknown_steps.length ? `≥ ${r.lower_bound_days} d plus ${r.unknown_steps.length} step(s) of unknown duration` : `about ${r.base_days} d`}` : "no route"}`);
      for (const x of m.rejected) L.push(`    not chosen: ${x.id}: ${x.why}`);
      for (const b of r?.blocked || []) L.push(`    BLOCKED at ${stepName(b.node)}: ${b.reason}`);
    }
    for (const a of p.advisories || []) if (a.kind !== "dissent-on-record") L.push(`  NOTE (${a.kind}): ${a.text}`);
  }
  L.push("");
  L.push("== DECISIONS ONLY THE CURATOR CAN MAKE (each blocks a milestone) ==");
  if (!plan.decisions.length) L.push("- none");
  for (const d of plan.decisions) L.push(`- [${d.kind === "waiting_operator" ? "run gate" : "decision"}] ${shortWork(d.work_id)} M${d.milestone}: ${d.what}${d.reason ? ` (${d.reason})` : ""}${d.direct ? " (DIRECT: this closes the milestone's last step)" : d.on_critical_path ? " (critical path)" : ""}`);
  L.push("");
  L.push("== ASSIGNMENTS ==");
  if (!plan.assignments.length) L.push("- none: nothing on a chosen route is ready for a worker. Waiting on the decisions above.");
  for (const a of plan.assignments) {
    L.push(`- [${a.assignment_id}] for ${a.proposed_workers.join(" + ")} (${a.priority}) — ${shortWork(a.work_id)} M${a.milestone.number}`);
    L.push(`  Do: ${a.objective}`);
    if (a.basis.artifact?.commit) L.push(`  Pinned: ${a.basis.artifact.repo}@${a.basis.artifact.commit}${a.basis.artifact.path ? `:${a.basis.artifact.path}` : ""}`);
    if (a.basis.artifact?.footprints) L.push(`  Pinned: footprints ${a.basis.artifact.footprints.join(", ")} (every part, reconstructed in order)`);
    L.push(`  Deliver: ${a.deliverable}`);
    L.push(`  Accepted when: ${a.acceptance.join("; ")}`);
    if (a.independence.required) L.push(`  Independence: reviewer family must not be ${a.independence.excluded_families.join(", ") || "the author's"}`);
    if (a.excluded_work.length) L.push(`  Do not send: ${a.excluded_work.join("; ")}`);
    L.push(`  Next after this: ${a.downstream.map(stepName).join(", ") || "the curator records it"}. Cost: $0; no paid run is authorized.`);
  }
  if (plan.idle.length) { L.push(""); L.push(`No assignment this round (nothing eligible; no filler): ${plan.idle.map((x) => x.worker).join(", ")}.`); }
  L.push("");
  L.push(plan.honesty);
  return L.join("\n");
}
const stepName = (id) => String(id).split(":").slice(1).join(":");
const shortWork = (w) => String(w).slice(-8);

/** Does the text say exactly what the manifest says? Returns mismatch strings (empty when they agree). */
export function checkRoundAgreement(plan, text) {
  const e = [];
  for (const a of plan.assignments) {
    if (!text.includes(`[${a.assignment_id}]`)) e.push(`${a.assignment_id}: missing from text`);
    if (a.basis.artifact?.commit && !text.includes(`${a.basis.artifact.repo}@${a.basis.artifact.commit}`)) e.push(`${a.assignment_id}: pin missing`);
    if (a.basis.artifact?.footprints && !a.basis.artifact.footprints.every((f) => text.includes(f))) e.push(`${a.assignment_id}: pinned footprints missing`);
    if (!text.includes(`M${a.milestone.number}`)) e.push(`${a.assignment_id}: milestone missing`);
    for (const w of a.proposed_workers) if (!text.includes(w)) e.push(`${a.assignment_id}: worker ${w} missing`);
  }
  if (/paid run (is|has been) (authori[sz]ed|approved)/i.test(text.replace(/no paid run is authori[sz]ed/gi, ""))) e.push("text implies an authorized paid run");
  return e;
}

// ─── replan ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * After new authoritative records: which released/draft assignments still stand. An assignment is invalidated when its
 * node is now done, gone, or its pin or packet revision changed; others are kept (no churn). Returns {kept, invalidated}.
 */
/**
 * Did the evidence an assignment was pinned to change? (Omnai, OMN-FP-1796740048937-c2b8a3af, 2026-12-08: the old test
 * compared commits only, so an identical footprint pin was re-assigned, a withdrawn or newly required pin was kept, and
 * the same SHA in a different repository passed.) Each supported form is compared on its own: no pin; a Git repository
 * plus resolved revision; required footprint ids (ordered: the order is multipart order). Returns null when nothing
 * changed, otherwise why.
 */
export function basisChange(assigned, current) {
  const form = (p) => (p == null ? "none" : p.commit ? "git" : Array.isArray(p.footprints) ? "footprints" : "unknown");
  const fa = form(assigned), fc = form(current);
  if (fa === "none" && fc === "none") return null;
  if (fa === "unknown" || fc === "unknown") return "evidence basis is in an unrecognised form; withheld until the curator re-pins it";
  if (fa === "none") return `evidence newly required (${fc === "git" ? `${current.repo}@${shortC(current.commit)}` : `${current.footprints.length} footprint(s)`}); the assignment was scoped without it`;
  if (fc === "none") return "evidence pin withdrawn; the assignment's basis no longer stands";
  if (fa !== fc) return `evidence basis changed form (${fa} → ${fc})`;
  if (fa === "git") {
    if ((assigned.repo || "") !== (current.repo || "")) return `repository changed (${assigned.repo} → ${current.repo}); the same revision string in another repository is not the same evidence`;
    if (!sameCommit(assigned.commit, current.commit)) return `pin moved (${shortC(assigned.commit)} → ${shortC(current.commit)})`;
    if ((assigned.path ?? null) !== (current.path ?? null)) return `pinned path changed (${assigned.path ?? "none"} → ${current.path ?? "none"})`;
    return null;
  }
  const a = assigned.footprints, c = current.footprints;
  if (a.length === c.length && a.every((f, i) => f === c[i])) return null;
  return `pinned footprints changed (${a.length} → ${c.length}; ${c.filter((f) => !a.includes(f)).length} new, ${a.filter((f) => !c.includes(f)).length} removed${a.length === c.length && a.every((f) => c.includes(f)) ? ", order changed" : ""})`;
}

export function revalidate(assignments, graphs) {
  const kept = [], invalidated = [];
  for (const a of assignments) {
    const g = graphs.find((x) => x.work_id === a.work_id);
    const n = g?.nodes?.find((x) => x.id === a.milestone.node);
    const why = !g ? "problem no longer in the snapshot" : g.status !== "open" ? `problem is ${g.status}` : !n ? "its step is no longer a residual (met or removed)" : n.done ? "its step is now done on the record" : g.revision !== a.basis.problem_revision ? `problem revised (r${a.basis.problem_revision} → r${g.revision})` : basisChange(a.basis.artifact, n.pin);
    (why ? invalidated : kept).push(why ? { assignment_id: a.assignment_id, why, ...(n && !n.done && g?.status === "open" && g.revision === a.basis.problem_revision ? { prior_basis: a.basis.artifact ?? null, current_basis: n.pin ?? null } : {}) } : a);
  }
  return { ...BASE, kept, invalidated };
}

// ─── baselines and comparison ─────────────────────────────────────────────────────────────────────────────────────────

/** Earliest-ready baseline: every ready node of every unmet milestone, first eligible worker, no route choice. */
export function earliestReadyBaseline({ graphs, ctx, nowIso }) {
  const workers = (ctx?.workers || []).filter((w) => w.available !== false);
  const out = [];
  for (const g of graphs.filter((x) => x.status === "open")) {
    const { status } = nodeStatuses(g, { nowIso, workers });
    for (const n of g.nodes) if (status.get(n.id) === "ready") { const w = workers.find((x) => eligible(x, n)); if (w) out.push({ node: n.id, work_id: g.work_id, worker: w.id }); }
  }
  return out;
}

/**
 * Compare assignment sets against the residual graph: how many target a residual at all, how many sit on the chosen
 * critical path, duplicates of the same step, assignments to steps that are done/curator-only, and curator decisions
 * surfaced. `manual` rows: {label, node|null, worker} (node null when an item targets no residual step).
 */
export function compareRounds({ plan, manual = [], baseline = [], graphs }) {
  const all = new Map(graphs.flatMap((g) => g.nodes.map((n) => [n.id, n])));
  const critical = new Set(plan.problems.flatMap((p) => (p.milestones || []).flatMap((m) => (m.routes.find((r) => r.id === m.chosen_route)?.critical_path) || [])));
  const score = (rows, nodeOf) => {
    const nodes = rows.map(nodeOf);
    const residual = nodes.filter((id) => id && all.has(id) && !all.get(id).done);
    // A duplicate is a further WORKER on one step beyond what the step needs (two items for one worker are one task).
    const workersOn = new Map();
    rows.forEach((r, i) => { const id = nodes[i]; if (id && all.has(id) && !all.get(id).done) workersOn.set(id, new Set([...(workersOn.get(id) || []), ...(r.proposed_workers || [r.worker])])); });
    return {
      items: rows.length,
      target_a_residual_step: residual.length,
      on_chosen_critical_path: residual.filter((id) => critical.has(id)).length,
      no_residual_target: nodes.filter((id) => !id || !all.has(id)).length,
      duplicate_items_on_one_step: [...workersOn.entries()].reduce((s, [id, ws]) => s + Math.max(0, ws.size - Math.max(1, (all.get(id).need ?? 1) - (all.get(id).have ?? 0))), 0),
      curator_or_paid_step_given_to_a_worker: residual.filter((id) => ["curator", "operator-run"].includes(all.get(id).role)).length,
    };
  };
  return {
    planner: { ...score(plan.assignments, (a) => a.milestone.node), curator_decisions_surfaced: plan.decisions.length },
    manual: score(manual, (m) => m.node),
    earliest_ready: score(baseline, (b) => b.node),
    caveat: "Structural comparison on one snapshot: whether each item targets an unmet step of the formal record and its critical path. It is not a measure of time to closure, which needs replayed outcomes; no claim that the planner is faster.",
  };
}
