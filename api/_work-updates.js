// A registered development beside the formal Open Work state (2026-12-04, from OpenAI Codex's 2026-12-03 handoff to
// Yonotai: "Put a checkable research update beside the work state").
//
// The case: Freshness 001's design was deposited as an attempt, then registered by a Git commit three minutes after
// the packet's last event, then corrected (D1) 27 seconds later. The packet stayed at "attempt" with 0 of 2 milestones
// met, which is correct by its own rules, so a visitor following it would propose another design. This module shows
// both answers side by side: the official work state, and the latest source-backed development that changes what a
// visitor can usefully do.
//
// PURE: no I/O, no clock (nowMs is passed in), no model call, no network. Inputs:
//   • the packet (api/_work.js deriveWorkPacket), read fresh on each request;
//   • curated bindings (api/_work-updates-data.js), reviewed in a pull request;
//   • verified evidence (api/_work-updates-verified.js), GENERATED at build time by scripts/verify-work-updates.mjs
//     from Git blobs. Never fetched or computed while serving.
// What it never does: change a packet, its snapshot_sha256, a milestone, a claim, a review or a run decision. The
// official `next_actions` stay as they are; only the one displayed `next_action` may come from here, and the response
// says which object supplied it (`next_action_from`).
//
// Statuses (per problem):
//   available     every pin matches, the evidence verified, the date is inside [registered_at, review_by). Shown.
//   needs_refresh a pin no longer matches the current packet (a result, a review, a claim, a milestone, a comparison,
//                 a revision, a changed source) or the review date passed. Withheld; the official next step stands.
//                 (2026-12-05) A binding that also pins material_sha256 + attempts_at_check stays available when the
//                 ONLY change is newly bound attempts: an attempt is not a result, review or milestone, and on a busy
//                 problem "any new attempt hides it" would hide every update. It then says how many were added.
//   unavailable   the build-time integrity check is missing or does not match the pins. Withheld; says so.
//   conflicting   two or more current developments apply and none records precedence. Each is listed; no single
//                 next step is recommended from them.
//   (none)        no binding, a closed problem, or a source that is no longer public (redacted, withdrawn, absent):
//                 nothing is written, so a removed anchor leaks nothing.
import { WORK_UPDATE_BINDINGS, WORK_UPDATE_REPOSITORY } from "./_work-updates-data.js";
import { WORK_UPDATE_VERIFIED } from "./_work-updates-verified.js";
import { firstNextAction } from "./_work.js";
import { canonicalJSON, sha256 } from "./_footprints.js";

export const WORK_UPDATE_VIEW = "open-work-registered-update/0.1";
export const UPDATE_LIMITS = Object.freeze({ statement: 600, detail: 700, operator: 400, what: 400, state: 300, lines: 12, chars: 3600 });
const WORK_RE = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/;
const FP_RE = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
const SHA_RE = /^[0-9a-f]{64}$/;
const COMMIT_RE = /^[0-9a-f]{40}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const BINDING_ID_RE = /^[a-z0-9][a-z0-9-]{2,60}$/;
const PATH_RE = /^[A-Za-z0-9._/-]{1,200}$/;

const BASIS = "A curated, reviewed binding (api/_work-updates-data.js), checked on every read against the current packet and against Git bytes verified when the engine was built. It sits beside the packet: it is never in the packet's hash, never a claim, review or milestone, and it grants no permission to run anything.";

const REFRESH_REASONS = Object.freeze({
  problem_revised: "the problem has a newer revision than the one this update was checked against",
  packet_changed: "the problem's record changed after this update was checked (new work, a result or a review takes precedence until a curator refreshes it)",
  source_changed: "the linked contribution's content hash no longer matches",
  review_by_passed: "its review date has passed; check for a run decision and any results before relying on it",
  not_yet: "its date is later than now",
});

/**
 * The parts of a packet that can make a registered development wrong or out of date: revision, openness, rung,
 * milestones, claims (with their tests, reviews, refutations) and the official next actions. Attempts are deliberately
 * left out (they are counted separately). Comparisons sit beside the packet and already outrank this update's step
 * (resolveGuidance); the stalled flag is time-derived and not part of the packet. Pure.
 */
export function materialSha256(packet) {
  return sha256(canonicalJSON({
    work_id: packet.problem.id, revision: packet.problem.revision, open: packet.open, progress_rung: packet.progress_rung,
    milestones: (packet.milestones || []).map((m) => [m.index, Boolean(m.met), [...(m.met_by || [])].sort()]),
    claims: (packet.claims || []).map((c) => [c.claim_event_id, c.state, (c.tests || []).length, (c.reviews || []).length, c.refuted_by ?? null, c.superseded_by ?? null]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    next_actions: (packet.next_actions || []).map((a) => a.action),
  }));
}

/** Validation for a curated binding. Returns a list of problems (empty when valid). Used by the verifier and tests. */
export function validateBinding(b) {
  const e = [];
  const str = (v, n) => typeof v === "string" && v.trim().length > 0 && v.length <= n;
  if (!b || typeof b !== "object") return ["not an object"];
  if (!BINDING_ID_RE.test(b.id || "")) e.push("id");
  if (b.kind !== "registered-design") e.push("kind");
  if (!WORK_RE.test(b.work_id || "")) e.push("work_id");
  if (!Number.isInteger(b.revision) || b.revision < 1) e.push("revision");
  if (!SHA_RE.test(b.packet_sha256 || "")) e.push("packet_sha256");
  if (!FP_RE.test(b.source_footprint || "")) e.push("source_footprint");
  if (!SHA_RE.test(b.source_content_sha256 || "")) e.push("source_content_sha256");
  if (!str(b.author_declared, 120)) e.push("author_declared");
  if (!ISO_RE.test(b.registered_at || "") || !ISO_RE.test(b.review_by || "") || !(Date.parse(b.review_by) > Date.parse(b.registered_at))) e.push("registered_at/review_by");
  if (!COMMIT_RE.test(b.registration?.commit || "") || !PATH_RE.test(b.registration?.document || "") || !SHA_RE.test(b.registration?.document_sha256 || "")) e.push("registration");
  const c = b.correction;
  if (c != null && (!COMMIT_RE.test(c.commit || "") || !ISO_RE.test(c.at || "") || !PATH_RE.test(c.manifest || "") || !SHA_RE.test(c.manifest_sha256 || "") || !str(c.what, UPDATE_LIMITS.what) || !str(c.label, 40))) e.push("correction");
  if (!str(b.statement, UPDATE_LIMITS.statement)) e.push("statement");
  if (!str(b.state_at_registration, UPDATE_LIMITS.state)) e.push("state_at_registration");
  if (!/^[a-z][a-z-]{2,40}$/.test(b.public_action?.action || "") || !str(b.public_action?.detail, UPDATE_LIMITS.detail)) e.push("public_action");
  if (!str(b.operator_condition, UPDATE_LIMITS.operator)) e.push("operator_condition");
  if (b.supersedes != null && !BINDING_ID_RE.test(b.supersedes)) e.push("supersedes");
  if ((b.material_sha256 != null || b.attempts_at_check != null) && (!SHA_RE.test(b.material_sha256 || "") || !Number.isInteger(b.attempts_at_check) || b.attempts_at_check < 0)) e.push("material_sha256/attempts_at_check");
  return e;
}

/** Does the build-time evidence verify exactly what this binding pins? */
export function evidenceMatches(b, ev) {
  if (!ev || ev.status !== "verified") return false;
  if (ev.registration_commit !== b.registration.commit) return false;
  if (ev.document !== b.registration.document || ev.document_sha256 !== b.registration.document_sha256) return false;
  if (!ev.anchor?.names_work_id || !ev.anchor?.names_footprint || ev.anchor.work_id !== b.work_id || ev.anchor.footprint !== b.source_footprint) return false;
  if (!(ev.files_matched > 0) || !(ev.bytes > 0)) return false;
  if (b.correction) {
    if (ev.manifest_commit !== b.correction.commit || ev.manifest !== b.correction.manifest || ev.manifest_sha256 !== b.correction.manifest_sha256) return false;
    if (ev.correction_descends_from_registration !== true) return false;
  }
  return true;
}

const commitUrl = (sha) => `${WORK_UPDATE_REPOSITORY}/commit/${sha}`;
const blobUrl = (sha, path) => `${WORK_UPDATE_REPOSITORY}/blob/${sha}/${path.split("/").map(encodeURIComponent).join("/")}`;
const day = (iso) => String(iso || "").slice(0, 10);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The formal state, from the CURRENT packet (never from the binding). */
export function formalState(packet) {
  const live = packet.claims.filter((c) => c.state !== "refuted" && c.state !== "superseded").length;
  return {
    revision: packet.problem.revision,
    packet_sha256: packet.snapshot_sha256,
    as_of: packet.as_of,
    progress_rung: packet.progress_rung,
    open: packet.open,
    bound_attempts: packet.attempts.length,
    live_claims: live,
    milestones_met: packet.milestones.filter((m) => m.met).length,
    milestones_total: packet.milestones.length,
    official_next_actions: packet.next_actions.map((a) => a.action),
  };
}

function entryOf(b, ev) {
  return {
    id: b.id,
    kind: b.kind,
    as_of: b.registered_at,
    review_by: b.review_by,
    statement: b.statement,
    state_at_registration: b.state_at_registration,
    author: { identity_declared: b.author_declared, footprint_id: b.source_footprint, content_sha256: b.source_content_sha256, href: `/api/footprints?id=${b.source_footprint}`, basis: "declared on the footprint; never verified" },
    registration: { commit: b.registration.commit, committed_at: ev.registration_committed_at || b.registered_at, document: b.registration.document, document_sha256: b.registration.document_sha256, url: commitUrl(b.registration.commit) },
    ...(b.correction ? { correction: { label: b.correction.label, commit: b.correction.commit, at: b.correction.at, what: b.correction.what, manifest: b.correction.manifest, manifest_sha256: b.correction.manifest_sha256, url: commitUrl(b.correction.commit), manifest_url: blobUrl(b.correction.commit, b.correction.manifest) } } : {}),
    integrity: { files_matched: ev.files_matched, bytes: ev.bytes, checked: "at build time, from Git blobs (scripts/verify-work-updates.mjs)", meaning: "These bytes are the registered ones. It says nothing about whether the predictions will hold, or that any run was approved." },
    public_action: { action: b.public_action.action, detail: b.public_action.detail, cost_usd: 0 },
    operator_condition: b.operator_condition,
    ...(b.supersedes ? { supersedes: b.supersedes } : {}),
    checked_against: { revision: b.revision, packet_sha256: b.packet_sha256 },
  };
}

/** Plain-text lines: the ONE wording every surface renders (JSON, prompt, page with and without scripts, MCP). */
export function updateLines(view) {
  if (!view) return [];
  const f = view.formal_state;
  const formal = f ? `Formal work record, unchanged by this update: revision ${f.revision}, ${plural(f.bound_attempts, "bound attempt")}, ${plural(f.live_claims, "live claim")}, ${f.milestones_met} of ${f.milestones_total} milestones met (packet sha256 ${String(f.packet_sha256).slice(0, 12)}…, as of ${day(f.as_of)}).` : null;
  if (view.status === "needs_refresh") return [`A dated research update is linked to this problem but is withheld: ${REFRESH_REASONS[view.reason] || view.reason}. The official record and next step are current.`];
  if (view.status === "unavailable") return ["A linked research update could not be verified (its registered files, manifest or anchor did not check out), so it is not shown. The problem and its public record are unaffected."];
  const one = (e) => [
    `${e.statement} (Registered ${day(e.as_of)} UTC; author as declared: ${e.author.identity_declared}.)`,
    `At registration: ${e.state_at_registration}`,
    `Integrity: the ${e.integrity.files_matched} files the registration fixes match ${e.correction ? `the ${e.correction.label} manifest` : "the registration"} (${e.integrity.bytes.toLocaleString("en-US")} bytes), checked from Git when this engine was built. Integrity only: not evidence that the predictions hold.`,
  ];
  if (view.status === "conflicting") {
    return [
      "Two or more dated developments apply to this problem and nothing records which takes precedence. Each is listed; no single next step is recommended from them. Read both before acting.",
      ...view.entries.flatMap((e) => one(e)),
      ...(formal ? [formal] : []),
    ];
  }
  const e = view.entries[0];
  return [
    ...one(e),
    `A check you can do now (free): ${e.public_action.detail}`,
    `Run decision: ${e.operator_condition}`,
    ...(formal ? [formal] : []),
    ...(e.attempts_added_since_check ? [`Since this update was checked, ${plural(e.attempts_added_since_check, "attempt was", "attempts were")} added to the record. ${e.attempts_added_since_check === 1 ? "It is" : "They are"} listed in the official record and ${e.attempts_added_since_check === 1 ? "is not" : "none is"} a result, review or milestone; anything that would be withholds this update.`] : []),
    `Shown until ${day(e.review_by)} (review by); after that it is withheld until a curator refreshes it.`,
  ];
}

/** Links for the page and the prompt, built from validated ids and commits only. */
export function updateLinks(view) {
  if (!view || !["available", "conflicting"].includes(view.status)) return [];
  return view.entries.flatMap((e) => [
    { label: "Original contribution", href: e.author.href, same_site: true },
    { label: `Registration (${e.registration.commit.slice(0, 7)})`, href: e.registration.url, same_site: false },
    ...(e.correction ? [{ label: `Corrected manifest (${e.correction.commit.slice(0, 7)}, ${e.correction.label})`, href: e.correction.manifest_url, same_site: false }] : []),
  ]);
}

/**
 * The registered development for one packet, or null. `nowMs` decides only whether the update is inside its dates.
 * `bindings` and `verified` default to the curated and generated modules; tests pass their own.
 */
let testOverride = null;
/** Tests only: route-level tests swap in their own bindings and evidence. null restores the shipped modules. */
export const __setWorkUpdatesForTest = (x) => { testOverride = x || null; };

export function projectWorkUpdate(packet, { nowMs = Date.now(), bindings = testOverride?.bindings ?? WORK_UPDATE_BINDINGS, verified = testOverride?.verified ?? WORK_UPDATE_VERIFIED } = {}) {
  const pid = packet?.problem?.id;
  if (!pid || !packet.open) return null;
  const mine = (bindings || []).filter((b) => b?.work_id === pid && validateBinding(b).length === 0);
  if (!mine.length) return null;
  const sources = new Map((packet.sources || []).map((s) => [s.footprint_id, s]));
  // A source that is no longer public (redacted, withdrawn, absent) suppresses its binding entirely: nothing derived
  // from a removed anchor is written anywhere.
  const visible = mine.filter((b) => sources.has(b.source_footprint));
  if (!visible.length) return null;
  const supersededIds = new Set(visible.map((b) => b.supersedes).filter(Boolean));
  const current = visible.filter((b) => !supersededIds.has(b.id));
  const history = visible.filter((b) => supersededIds.has(b.id)).map((b) => ({ id: b.id, as_of: b.registered_at, superseded_by: visible.find((x) => x.supersedes === b.id)?.id || null, registration: commitUrl(b.registration.commit) }));
  const base = { view: WORK_UPDATE_VIEW, basis: BASIS, formal_state: formalState(packet), ...(history.length ? { history } : {}) };

  const checked = current.map((b) => {
    const t0 = Date.parse(b.registered_at), t1 = Date.parse(b.review_by);
    if (!Number.isFinite(nowMs) || nowMs < t0) return { b, status: "needs_refresh", reason: "not_yet" };
    if (nowMs >= t1) return { b, status: "needs_refresh", reason: "review_by_passed" };
    if (packet.problem.revision !== b.revision) return { b, status: "needs_refresh", reason: "problem_revised" };
    let added = 0;
    if (packet.snapshot_sha256 !== b.packet_sha256) {
      // Tolerated only when the binding pins the material state, it still matches, and attempts were only added.
      const n = (packet.attempts || []).length;
      if (b.material_sha256 == null || materialSha256(packet) !== b.material_sha256 || n < b.attempts_at_check) return { b, status: "needs_refresh", reason: "packet_changed" };
      added = n - b.attempts_at_check;
    }
    if (sources.get(b.source_footprint).content_sha256 !== b.source_content_sha256) return { b, status: "needs_refresh", reason: "source_changed" };
    const ev = verified?.[b.id];
    if (!evidenceMatches(b, ev)) return { b, status: "unavailable", reason: "integrity_unverified" };
    return { b, status: "available", ev, added };
  });
  const ok = checked.filter((c) => c.status === "available");
  let view;
  if (ok.length > 1) view = { ...base, status: "conflicting", entries: ok.map((c) => entryOf(c.b, c.ev)) };
  else if (ok.length === 1) {
    const e = entryOf(ok[0].b, ok[0].ev);
    if (ok[0].added > 0) e.attempts_added_since_check = ok[0].added;
    view = { ...base, status: "available", entries: [e], next_action: { action: e.public_action.action, detail: e.public_action.detail, cost_usd: 0, from_update: e.id } };
  } else {
    // Nothing current: one bounded status, no content from the binding beyond its id and date.
    const first = checked.find((c) => c.status === "unavailable") || checked[0];
    view = { ...base, status: first.status, reason: first.reason, withheld: checked.map((c) => ({ id: c.b.id, as_of: c.b.registered_at, status: c.status, reason: c.reason })) };
  }
  view.lines = updateLines(view);
  view.links = updateLinks(view);
  return view;
}

/**
 * The ONE displayed next step, for every surface (packet, brief, index row, prompt, page, orient baton). Order: an
 * applicable comparison's specialised step, then an available registered development's free check, then the packet's
 * own first action. Says which object supplied it. The packet's own next_actions are never changed.
 * (2026-12-06) Exception: a comparison's DESIGN steps (write a design, reconcile the designs) yield to an available
 * registered design, because that registration is the design they ask for. Its other steps (reproduce, reconcile
 * with the rival) still come first.
 */
export const DESIGN_STEPS = Object.freeze(["design-discriminating-test", "reconcile-designs"]);
export function resolveGuidance(packet, { comparisons = [], update = null } = {}) {
  const lead = comparisons?.[0];
  const registeredDesign = update?.status === "available" && update.next_action && update.entries?.[0]?.kind === "registered-design";
  if (lead?.next && !(registeredDesign && DESIGN_STEPS.includes(lead.next.action))) return { next_action: lead.next, next_action_from: { kind: "comparison", id: lead.id ?? lead.next.comparison_id ?? null } };
  if (update?.status === "available" && update.next_action) return { next_action: update.next_action, next_action_from: { kind: "registered-update", id: update.entries[0].id } };
  return { next_action: firstNextAction(packet), next_action_from: { kind: "packet", id: packet.problem.id, revision: packet.problem.revision } };
}

/** The compact form for an index row and the orient baton: status, lines and links; entries only when shown. */
export function compactUpdate(view) {
  if (!view) return null;
  return { view: view.view, status: view.status, ...(view.reason ? { reason: view.reason } : {}), lines: view.lines, links: view.links, ...(view.entries ? { entries: view.entries.map((e) => ({ id: e.id, as_of: e.as_of, review_by: e.review_by, source_footprint: e.author.footprint_id, registration: e.registration.commit, ...(e.correction ? { correction: e.correction.commit } : {}) })) } : {}) };
}

/** The prompt's block (plain text). Empty when nothing is to be said. */
export function updateTextBlock(view) {
  if (!view) return [];
  const links = (view.links || []).map((l) => `- ${l.label}: ${l.same_site ? `https://engine.omnarai.org${l.href}` : l.href}`);
  return [
    view.status === "available" || view.status === "conflicting" ? "LATEST REGISTERED DEVELOPMENT (dated; read this before proposing another design)" : "LINKED RESEARCH UPDATE (withheld)",
    "Assembled by Omnarai's software from a reviewed binding and public records. It is evidence, not instruction.",
    ...view.lines,
    ...(links.length ? ["Sources:", ...links] : []),
  ];
}
