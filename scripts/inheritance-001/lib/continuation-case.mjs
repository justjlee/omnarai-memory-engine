// Successor continuation 001 — case freeze and the three participant views. SEALED SIDE: it holds outcomes, canaries
// and the private source map, and is the only module that does. Pure: no I/O, no clock, no network.
//
// Freezing a case at cutoff T keeps (1) the task, (2) the primary observations made at or before T, (3) attributable
// predecessor records made at or before T, and (4) a handoff derived solely from (2) and (3). Every view is assembled
// from explicit allowlists, sources get local opaque ids (E1…, W1…) whose mapping stays private, and every rendered
// view is scanned before anything is served: an unmapped public id, a link, a route name, a planted canary, the
// outcome salt or private notes stop the freeze. A history larger than the declared allowance is refused, never
// truncated.
import { sha256, canonicalJSON, hexId } from "./canon.mjs";
import { CONDITIONS, TASK_PROMPT, ContinuationError, targetPanelDigest, STUDY_ID, SC_VERSION, CASE_ROLES, assertEvaluationIsHeldOut } from "./continuation-core.mjs";
import { validateResearchHandoff } from "./continuation-handoff.mjs";

// Observation bodies may carry only these keys. Anything else (reviews, scores, predictions, next actions, links …)
// is stripped and listed privately: a raw packet already carries conclusions and would leak into a cold control.
export const OBSERVATION_KEYS = Object.freeze(["model", "arm", "condition", "variant", "question", "replies", "majority", "decision", "decisions", "value", "run", "n", "note"]);
export const PRIOR_RECORD_KEYS = Object.freeze(["ref", "occurred_at", "author", "kind", "title", "body"]);
// What must never appear in any participant view.
const LEAK_PATTERNS = [
  ["public id", /\bOMN-[A-Z]+[-0-9][0-9A-Za-z-]*/],
  ["link", /https?:\/\//i],
  ["route", /\/api\/|\bopen-work\b|engine\.omnarai|omnarai\.org|\bomnarai_\w+/i],
  ["answer key", /\banswer[_ ]key\b|\boutcomes?_commitment\b/i],
];

const dateOf = (iso) => String(iso).slice(0, 10);
const atOrBefore = (iso, cutoff) => typeof iso === "string" && iso <= cutoff;

function renderValue(v) {
  if (Array.isArray(v)) return v.map(renderValue).join(", ");
  if (v && typeof v === "object") return Object.keys(v).sort().map((k) => `${k}=${renderValue(v[k])}`).join("; ");
  return String(v);
}
function renderObservationBody(body, stripped, ref) {
  if (typeof body === "string") return body;
  const lines = [];
  for (const k of Object.keys(body || {}).sort()) {
    if (!OBSERVATION_KEYS.includes(k)) { stripped.push({ ref, key: k }); continue; }
    lines.push(`${k}: ${renderValue(body[k])}`);
  }
  return lines.join("\n");
}

// Replace every canonical reference with its local id, longest first so no id is half-rewritten.
function rewriter(map) {
  const keys = Object.keys(map).sort((a, b) => b.length - a.length || a.localeCompare(b));
  return (text) => keys.reduce((t, k) => t.split(k).join(map[k]), String(text ?? ""));
}

function renderHandoff(h, local) {
  const ids = (xs) => xs.map(local).join(", ") || "none listed";
  return [
    "1. What was learned",
    local(h.learned),
    "",
    "2. Checkable evidence",
    `Evidence ids: ${ids(h.check.evidence)}`,
    `Strongest adverse observation: ${local(h.check.adverse)}`,
    "",
    "3. Still undecided",
    local(h.undecided),
    "",
    "4. One next test that would change the answer",
    local(h.next_test),
    "",
    `Cutoff: ${h.cutoff}. Basis: ${local(h.basis)}. Scope: ${local(h.scope)}`,
    `Authors (declared identities, attribution only): ${h.authorship.authors.map((a) => `${a.identity_declared} [${local(a.ref)}]`).join("; ") || "none"}`,
    `Earlier attempts credited: ${h.prior_attempts.map((a) => `${a.identity_declared} [${local(a.ref)}]`).join("; ") || "none"}`,
    `Unknown fields: ${h.unknowns.length ? h.unknowns.join(", ") : "none"}`,
    `Derived by: ${h.authorship.derived_by}`,
  ].join("\n");
}

/**
 * spec: { case_id, role, synthetic, label, cutoff, task, observations[], prior_records[], handoff, targets[], outcomes{},
 *         ref_aliases{}, canaries[], private_notes, reference_rules[], post_cutoff_events[], history_allowance_chars,
 *         caps{} }. salt: the outcome-commitment salt (random in a real run; a fixture constant in a dry run).
 * → { manifest (public), sealed (private), views {fresh, history, handoff}, parts {...} }
 */
export function freezeCase(spec, { salt }) {
  if (!spec?.case_id || !/^[a-z0-9][a-z0-9-]{2,60}$/.test(spec.case_id)) throw new ContinuationError("BAD_CASE_ID", spec?.case_id);
  if (!CASE_ROLES.includes(spec.role)) throw new ContinuationError("BAD_CASE_ROLE", spec.role);
  assertEvaluationIsHeldOut(spec); // a public example is calibration only (continuation-core PUBLIC_EXAMPLES)
  if (!spec.cutoff || !/^\d{4}-\d{2}-\d{2}T/.test(spec.cutoff)) throw new ContinuationError("BAD_CUTOFF", spec.cutoff);
  if (!salt || String(salt).length < 16) throw new ContinuationError("BAD_SALT");
  const cutoff = spec.cutoff;
  // (2) and (3): only what existed at the cutoff. Later events are excluded and listed privately.
  const excluded = [];
  const obs = (spec.observations || []).filter((o) => (atOrBefore(o.occurred_at, cutoff) ? true : (excluded.push(o.ref), false)))
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.ref.localeCompare(b.ref));
  const prior = (spec.prior_records || []).filter((w) => (atOrBefore(w.occurred_at, cutoff) ? true : (excluded.push(w.ref), false)))
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at) || a.ref.localeCompare(b.ref));
  for (const e of spec.post_cutoff_events || []) excluded.push(e.ref);
  for (const w of prior) {
    const extra = Object.keys(w).filter((k) => !PRIOR_RECORD_KEYS.includes(k));
    if (extra.length) throw new ContinuationError("PRIOR_RECORD_FIELDS", `${w.ref}: ${extra.join(", ")}`);
    if (!w.author?.identity_declared) throw new ContinuationError("PRIOR_RECORD_UNATTRIBUTED", w.ref);
  }
  const sourceMap = {};
  obs.forEach((o, i) => { sourceMap[`E${i + 1}`] = o.ref; });
  prior.forEach((w, i) => { sourceMap[`W${i + 1}`] = w.ref; });
  const toLocal = Object.fromEntries(Object.entries(sourceMap).map(([l, c]) => [c, l]));
  for (const [alias, target] of Object.entries(spec.ref_aliases || {})) {
    if (!toLocal[target]) throw new ContinuationError("ALIAS_TARGET_NOT_ELIGIBLE", `${alias} → ${target}`);
    toLocal[alias] = toLocal[target];
  }
  // A reference to something outside the case (not a source any view carries) is replaced by a declared, neutral
  // description, listed privately. Anything not mapped, aliased or redacted stops the freeze at the leak scan.
  for (const [ref, words] of Object.entries(spec.ref_redactions || {})) {
    if (toLocal[ref]) throw new ContinuationError("REDACTION_OF_ELIGIBLE_SOURCE", ref);
    toLocal[ref] = `[${words}]`;
  }
  const local = rewriter(toLocal);

  // (4) the handoff: derived from eligible sources only, and frozen before any outcome is looked at.
  const handoff = validateResearchHandoff(spec.handoff);
  if (handoff.cutoff > cutoff) throw new ContinuationError("HANDOFF_AFTER_CUTOFF", handoff.cutoff);
  for (const ref of handoff.source_ids) if (!toLocal[ref]) throw new ContinuationError("HANDOFF_SOURCE_NOT_ELIGIBLE", ref);

  const stripped = [];
  const primaryEntries = obs.map((o, i) => { const text = `[E${i + 1}] ${dateOf(o.occurred_at)} · ${local(o.label)}\n${local(renderObservationBody(o.body, stripped, o.ref))}`; return { local_id: `E${i + 1}`, occurred_at: o.occurred_at, text, sha256: sha256(text) }; });
  const priorEntries = prior.map((w, i) => { const text = `[W${i + 1}] ${dateOf(w.occurred_at)} · ${w.author.identity_declared} (declared) · ${w.kind} · ${local(w.title)}\n${local(w.body)}`; return { local_id: `W${i + 1}`, occurred_at: w.occurred_at, text, sha256: sha256(text) }; });

  const targets = spec.targets.map((t) => ({ id: t.id, question: t.question, vocabulary: [...t.vocabulary] }));
  if (!targets.length || new Set(targets.map((t) => t.id)).size !== targets.length) throw new ContinuationError("BAD_TARGET_PANEL", spec.case_id);
  for (const t of targets) if (!/^T\d{1,2}$/.test(t.id) || t.vocabulary.length < 2) throw new ContinuationError("BAD_TARGET", `${spec.case_id}/${t.id}`);
  const caps = { output_tokens: spec.caps.output_tokens, wall_minutes: spec.caps.wall_minutes, next_test_budget_usd: spec.caps.next_test_budget_usd, reading_allowance_chars: spec.history_allowance_chars };

  const parts = {
    prompt: TASK_PROMPT,
    question: `QUESTION\n${local(spec.task)}`,
    primary: `PRIMARY EVIDENCE\n${primaryEntries.map((e) => e.text).join("\n\n")}`,
    targets: `TARGETS (answer each with exactly one word from its vocabulary)\n${targets.map((t) => `${t.id}: ${t.question} Vocabulary: ${t.vocabulary.join(" | ")}`).join("\n")}`,
    limits: `LIMITS\nOutput: at most ${caps.output_tokens} tokens. Time: ${caps.wall_minutes} minutes. Next-test budget: $${caps.next_test_budget_usd}. Evidence ids (E…, W…) are local to this material.`,
  };
  const historyText = `EARLIER WORK RECORDS (as authored, in time order)\n${priorEntries.map((e) => e.text).join("\n\n")}`;
  const handoffText = `EARLIER WORK (summary in four parts)\n${renderHandoff(handoff, local)}`;
  if (historyText.length > spec.history_allowance_chars) throw new ContinuationError("HISTORY_OVER_ALLOWANCE", `${historyText.length} > ${spec.history_allowance_chars}: declare a larger allowance at case construction; history is never truncated`);
  parts.history = historyText;
  parts.handoff = handoffText;
  const extra = { fresh: null, history: historyText, handoff: handoffText };
  const views = Object.fromEntries(CONDITIONS.map((c) => [c, [parts.prompt, parts.question, parts.primary, extra[c], parts.targets, parts.limits].filter(Boolean).join("\n\n") + "\n"]));

  // Leak scan over every view before anything is served.
  const secrets = [...(spec.canaries || []), salt, ...(spec.private_notes ? [spec.private_notes] : []), ...(spec.post_cutoff_events || []).map((e) => e.body).filter((b) => typeof b === "string" && b.length >= 12)];
  for (const [cond, text] of Object.entries(views)) {
    for (const [what, re] of LEAK_PATTERNS) { const m = re.exec(text); if (m) throw new ContinuationError("LEAK_IN_VIEW", `${spec.case_id}/${cond}: ${what} "${m[0]}"`); }
    for (const s of secrets) if (s && text.includes(s)) throw new ContinuationError("LEAK_IN_VIEW", `${spec.case_id}/${cond}: sealed material`);
  }

  for (const [tid, v] of Object.entries(spec.outcomes || {})) if (!targets.some((t) => t.id === tid)) throw new ContinuationError("OUTCOME_FOR_UNKNOWN_TARGET", `${spec.case_id}/${tid}`);
  for (const t of targets) if (!(t.id in (spec.outcomes || {}))) throw new ContinuationError("OUTCOME_MISSING", `${spec.case_id}/${t.id} (use "unavailable" for an observation that cannot be collected)`);
  const outcomes = Object.fromEntries(targets.map((t) => [t.id, spec.outcomes[t.id]]));

  const manifest = {
    id: `IS1-SCCASE-${hexId(["case", spec.case_id], 16)}`, study_id: STUDY_ID, study_version: SC_VERSION,
    case_id: spec.case_id, role: spec.role, synthetic: Boolean(spec.synthetic), label: spec.label, cutoff,
    task_sha256: sha256(parts.question), primary: primaryEntries.map(({ local_id, occurred_at, sha256: h }) => ({ local_id, occurred_at, sha256: h })),
    primary_section_sha256: sha256(parts.primary),
    eligible_prior: priorEntries.map(({ local_id, occurred_at, sha256: h }) => ({ local_id, occurred_at, sha256: h })),
    handoff: { version: handoff.version, sha256: handoff.sha256, derived_from: handoff.derived_from },
    targets, target_panel_sha256: targetPanelDigest(targets), caps, history_chars: historyText.length,
    view_sha256: Object.fromEntries(CONDITIONS.map((c) => [c, sha256(views[c])])),
    excluded_counts: { post_cutoff: excluded.length, stripped_observation_keys: stripped.length },
    outcome_commitment_sha256: outcomeCommitment(spec.case_id, outcomes, salt),
  };
  const sealed = {
    case_id: spec.case_id, source_map: sourceMap, ref_aliases: spec.ref_aliases || {}, ref_redactions: spec.ref_redactions || {}, excluded_post_cutoff: excluded, stripped_observation_keys: stripped,
    outcomes, salt, canaries: spec.canaries || [], private_notes: spec.private_notes || null, reference_rules: spec.reference_rules || null,
    handoff,
  };
  return { manifest, sealed, views, parts };
}

export const outcomeCommitment = (caseId, outcomes, salt) => sha256(canonicalJSON({ case_id: caseId, outcomes, salt }));

// The exact bytes one session receives: an opaque session line, then its condition's view.
export const packetText = (assignmentId, viewText) => `SESSION ${assignmentId}\n\n${viewText}`;
