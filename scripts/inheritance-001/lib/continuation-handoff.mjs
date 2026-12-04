// Successor continuation 001 — the four-field research handoff, projected from the engine's successor brief.
// Pure: no I/O, no clock, no network. Research-only: it adds no public route, field or contribution path.
//
// Input: the engine's own read path. `GET /api/open-work?id=…&format=brief` returns `successorBrief(packet)` (schema
// work-successor-brief/0.1, api/_work.js on main) with the packet's comparisons beside it; `attempts` and `next_action`
// are read from the same packet. Output: research-handoff/0.1, a bounded, versioned DERIVATIVE with four fields —
//   learned     what was learned, attributable
//   check       checkable evidence ids and the strongest adverse observation
//   undecided   what remains open
//   next_test   one next test that would change the answer
// — plus source ids, cutoff, authorship (declared identities are attribution only), basis (registered vs
// retrospective), scope and an explicit list of unknown fields. The authored records are never edited; a correction is
// a new version that cites a source and names the version it supersedes.
import { sha256, canonicalJSON } from "./canon.mjs";
import { ContinuationError } from "./continuation-core.mjs";

export const HANDOFF_VERSION = "research-handoff/0.1";
export const ADAPTER = "successor-continuation brief adapter 0.1 (research only)";
export const HANDOFF_LIMITS = Object.freeze({ field: 1600, adverse: 900, sources: 40 });
const UNKNOWN = "unknown";
const FIELDS = ["learned", "undecided", "next_test"];

const short = (s, n) => (s.length <= n ? s : null); // over-long text is refused upstream, never silently clipped
const SITE_INSTRUCTION = /\/api\/|omnarai_\w+|\bPOST\b|\bwork_id\b|https?:\/\//i;
const PUBLIC_ID_G = /OMN-[A-Z]+-\d{13}-[0-9a-f]{8}/g;
const sentences = (t) => String(t).match(/[^.!?]+(?:[.!?]+|$)/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
const ids = (xs) => [...new Set(xs.filter(Boolean))];

/**
 * brief: the successor brief (work-successor-brief/0.1) with `comparisons`, `attempts`, `next_action` beside it.
 * cutoff: the case cutoff (ISO). → research-handoff/0.1 (sealed by sha256 over everything else)
 */
export function projectHandoff(brief, { cutoff }) {
  if (brief?.schema !== "work-successor-brief/0.1") throw new ContinuationError("UNSUPPORTED_BRIEF", String(brief?.schema));
  const unknowns = [];
  const authors = [];
  const author = (a, role, ref) => { if (a?.identity_declared) authors.push({ identity_declared: a.identity_declared, lineage_id: a.lineage_id ?? "unresolved", role, ref }); };

  // 1. learned: each claim's own test headlines, then each available comparison's run scores. Nothing is averaged.
  const learnedParts = [];
  const evidence = [];
  const basis = [];
  for (const c of brief.claims || []) {
    author(c.author, `${c.claim_kind} claim`, c.footprint?.id);
    const heads = (c.tests || []).map((t) => { evidence.push(t.receipt_id); return `${t.receipt_id}: ${t.results?.headline ?? t.result}`; });
    learnedParts.push(`${c.claim_kind === "advance" ? "An advance" : `A ${c.claim_kind}`} claim by ${c.author?.identity_declared ?? UNKNOWN} (${c.footprint?.id}) is ${c.state}; tests: ${heads.join("; ") || "none"}.`);
    basis.push(`${c.footprint?.id}: registered before its tests`);
    // A review written in a footprint is cited by that footprint; one recorded without a footprint, by its event id.
    for (const r of c.reviews || []) { const ref = r.written_in ?? r.event_id; evidence.push(ref); author({ identity_declared: r.reviewer?.id ?? r.reviewer?.name, lineage_id: r.reviewer?.lineage_id }, `review (${r.decision})`, ref); }
  }
  const comps = (brief.comparisons || []).filter((x) => x.status === "available");
  let adverse = null;
  for (const cmp of comps) {
    evidence.push(cmp.id);
    const runs = (cmp.runs || []).filter((r) => r.status === "scored");
    const sc = runs.map((r) => `${r.receipt_id}: registered forecast ${r.scores.original} of ${r.scores.denominator}, rival ${r.scores.rival} of ${r.scores.denominator}, keep-baseline ${r.scores.keep_baseline} of ${r.scores.denominator}`);
    learnedParts.push(`Comparison ${cmp.id} sets the registered forecast ("${cmp.original?.label}") beside a ${cmp.basis} rival ("${cmp.rival?.label}"): ${sc.join("; ")}.`);
    basis.push(`${cmp.id}: rival is ${cmp.basis} (${cmp.rival?.timing_label ?? UNKNOWN})`);
    // 2. the strongest adverse observation: the cells where the two forecasts disagree, each read in every run.
    const split = (cmp.cells || []).filter((cell) => cell.discriminating);
    if (split.length) adverse = split.map((cell) => `${cell.model}, ${cell.arm_label}: the registered forecast said ${cell.original}, the rival said ${cell.rival}; observed ${cell.observed.map((o) => `${o.majority} (${o.receipt_id})`).join(", ")}`).join(". ") + ". Each forecast misses one of these cells, so on them the two tie.";
  }
  const knownFailures = brief.failed_attempts_known_to_curator || [];
  if (!adverse && knownFailures.length) adverse = knownFailures[0];
  if (!adverse) { adverse = UNKNOWN; unknowns.push("check.adverse"); }
  let learned = learnedParts.join(" ");
  if (!learned) { learned = UNKNOWN; unknowns.push("learned"); }

  // 3. undecided: unmet milestones, the problem's open questions, open candidates.
  const unmet = (brief.milestones || []).filter((m) => !m.met).map((m) => `milestone ${m.index} unmet: ${m.text}`);
  const open = (brief.candidates || []).filter((c) => c.state === "open").length;
  const und = [...unmet, ...(brief.problem?.open_questions || []), ...(open ? [`${open} of ${(brief.candidates || []).length} candidates are still open.`] : [])];
  let undecided = und.join(" ");
  if (!undecided) { undecided = UNKNOWN; unknowns.push("undecided"); }

  // 4. one next test: the packet's own next action when it names one, else the brief's first next action. Sentences
  // about how to take part on the site (routes, tools, work ids) are dropped: they are about the site, not the test.
  const raw = brief.next_action?.detail ?? brief.next_actions?.[0]?.detail ?? null;
  const na = raw ? sentences(raw).filter((s) => !SITE_INSTRUCTION.test(s)).join(" ") || null : null;
  const next_test = na ?? UNKNOWN;
  if (!na) unknowns.push("next_test");
  for (const ev of brief.next_action?.evidence || []) for (const id of String(typeof ev === "string" ? ev : ev?.id ?? "").match(PUBLIC_ID_G) || []) evidence.push(id);

  // Credit every recorded attempt by its footprint, with its declared identity as attribution only.
  const prior_attempts = (brief.attempts || []).map((a) => ({ ref: a.footprint_id, event_id: a.event_id, identity_declared: a.author?.identity_declared ?? UNKNOWN, lineage_id: a.author?.lineage_id ?? "unresolved", occurred_at: a.occurred_at, credit: "recorded attempt, not a claim; supplies no new panel observation" }));
  for (const a of prior_attempts) { evidence.push(a.ref); author({ identity_declared: a.identity_declared, lineage_id: a.lineage_id }, "attempt", a.ref); }
  if (!(brief.attempts || []).length) unknowns.push("prior_attempts");

  const metCount = (brief.milestones || []).filter((m) => m.met).length;
  const body = {
    version: HANDOFF_VERSION,
    derived_from: { schema: brief.schema, packet_sha256: brief.packet_sha256, problem_id: brief.problem?.id ?? null, problem_revision: brief.problem?.revision ?? null },
    cutoff,
    learned,
    check: { evidence: ids(evidence).filter((x) => x !== UNKNOWN), adverse },
    undecided,
    next_test,
    source_ids: [],
    authorship: { derived_by: ADAPTER, authors: dedupeAuthors(authors) },
    basis: basis.join("; ") || UNKNOWN,
    scope: `Proposed derivative for research; not a public record and not a review. ${metCount} of ${(brief.milestones || []).length} milestones met at the cutoff. It adds no new observation.`,
    unknowns,
    prior_attempts,
    supersedes: null,
    corrections: [],
  };
  body.source_ids = ids([...body.check.evidence, ...body.authorship.authors.map((a) => a.ref), ...prior_attempts.map((a) => a.ref)]);
  return sealHandoff(body);
}

function dedupeAuthors(xs) {
  const seen = new Set();
  return xs.filter((a) => a.ref && !seen.has(`${a.ref}|${a.role}`) && seen.add(`${a.ref}|${a.role}`));
}

export function sealHandoff(body) {
  // eslint-disable-next-line no-unused-vars
  const { sha256: _ignored, ...rest } = body;
  const checked = validateShape(rest);
  return { ...checked, sha256: sha256(canonicalJSON(checked)) };
}

function validateShape(h) {
  if (h.version !== HANDOFF_VERSION) throw new ContinuationError("BAD_HANDOFF", `version ${h.version}`);
  if (!h.cutoff || !h.authorship?.derived_by || !Array.isArray(h.authorship?.authors)) throw new ContinuationError("BAD_HANDOFF", "cutoff and authorship are required");
  for (const f of FIELDS) if (typeof h[f] !== "string" || !h[f] || !short(h[f], HANDOFF_LIMITS.field)) throw new ContinuationError("BAD_HANDOFF", `${f} missing or over ${HANDOFF_LIMITS.field} characters (never clipped)`);
  if (typeof h.check?.adverse !== "string" || !short(h.check.adverse, HANDOFF_LIMITS.adverse) || !Array.isArray(h.check?.evidence)) throw new ContinuationError("BAD_HANDOFF", `check.adverse missing or over ${HANDOFF_LIMITS.adverse} characters`);
  if (!Array.isArray(h.source_ids) || h.source_ids.length > HANDOFF_LIMITS.sources) throw new ContinuationError("BAD_HANDOFF", "source_ids");
  const refs = new Set(h.source_ids);
  for (const r of [...h.check.evidence, ...h.prior_attempts.map((a) => a.ref), ...h.authorship.authors.map((a) => a.ref)]) if (!refs.has(r)) throw new ContinuationError("BAD_HANDOFF", `${r} is cited but not in source_ids`);
  return h;
}

// For a case: the handoff must be intact (its hash covers every field) and well formed.
export function validateResearchHandoff(h) {
  if (!h || typeof h !== "object") throw new ContinuationError("BAD_HANDOFF", "missing");
  // eslint-disable-next-line no-unused-vars
  const { sha256: given, ...rest } = h;
  validateShape(rest);
  if (given !== sha256(canonicalJSON(rest))) throw new ContinuationError("HANDOFF_INTEGRITY", "sha256 does not match the handoff body");
  return h;
}

/**
 * A source-linked correction: a NEW version that replaces one field, cites an eligible source, and names the version it
 * supersedes. The earlier version is untouched (keep both). field ∈ learned | undecided | next_test | check.adverse.
 */
export function correctHandoff(h, { field, text, source_id, by }) {
  validateResearchHandoff(h);
  if (!["learned", "undecided", "next_test", "check.adverse"].includes(field)) throw new ContinuationError("BAD_CORRECTION", field);
  if (!h.source_ids.includes(source_id)) throw new ContinuationError("CORRECTION_SOURCE_NOT_ELIGIBLE", source_id);
  if (!by) throw new ContinuationError("BAD_CORRECTION", "a correction names who made it");
  // eslint-disable-next-line no-unused-vars
  const { sha256: prev, ...rest } = h;
  const next = structuredClone(rest);
  if (field === "check.adverse") next.check.adverse = text; else next[field] = text;
  next.unknowns = next.unknowns.filter((u) => u !== field);
  next.supersedes = prev;
  next.corrections = [...next.corrections, { field, source_id, by, replaces_sha256: prev }];
  return sealHandoff(next);
}
