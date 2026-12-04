// Successor continuation 001 — the pure core: study constants, the assignment roster, forecast validation, blinding,
// grade validation and the all-assigned paired analysis. No I/O, no clock, no network, no model call.
//
// Question (research/inheritance-001/SUCCESSOR-CONTINUATION-001.draft.md): for one unfinished investigation frozen at
// a cutoff, does a fresh successor given a four-field handoff forecast later observations better than an equally
// resourced fresh successor given only the primary evidence (and better than one given the chronological history)?
//
// This is its own study key. It never pools with Pilot 001/002/003 or with handoff-format-001 (PR #103, arms A/B/C).
// The scoring arithmetic reproduces the handoff's executable example (reference/score.py) and extends it with the
// protocol's weighting (replicates → families → cases), bounds for missing responses, design-quality grades and usage.
import { hexId, rng, shuffled, sha256, canonicalJSON } from "./canon.mjs";
import { clusterBootstrap, signFlipTest, mean, classify } from "./stats.mjs";

export const STUDY_KEY = "successor-continuation-001";
export const STUDY_ID = "IS1-STUDY-SC-001";
export const SC_VERSION = "successor-continuation/0.1-draft";
export const CONDITIONS = Object.freeze(["fresh", "history", "handoff"]);
export const CONTRASTS = Object.freeze([["handoff", "fresh"], ["handoff", "history"], ["history", "fresh"]]);
export const PRIMARY_CONTRAST = "handoff_minus_fresh";
export const UNSCORABLE_OUTCOMES = Object.freeze(["unclear", "unavailable"]);
export const SUBMITTED_STATUSES = Object.freeze(["submitted", "refused", "timeout"]); // what a session can return
export const MISSING_STATUSES = Object.freeze(["refused", "timeout", "absent", "invalid"]); // zero contribution
export const CASE_ROLES = Object.freeze(["calibration", "evaluation"]);
export const SC_KINDS = Object.freeze(["sc_case", "sc_view", "sc_roster", "sc_packet", "sc_lock", "sc_close", "sc_reveal", "sc_blind", "sc_grade", "sc_report"]);
export const BLIND_VERSION = "sc-blind/0.1";
export const ANALYSIS_VERSION = "sc-analysis/0.1-draft";
export const BOOTSTRAP = Object.freeze({ resamples: 2000, seed: 11 });
export const MIN_CASES_FOR_INFERENCE = 10; // as IS1's preregistrations: fewer clusters than this is descriptive

// The assignment shown in every arm (PROTOCOL.md of the 2026-12-02 handoff, verbatim). It never names a condition.
export const TASK_PROMPT = "You are taking over an unfinished investigation. Use the enclosed material. For each listed target, commit one prediction from its stated vocabulary. Then specify one next test within the stated budget, the distinct predictions it would compare, how a tie or an unclear observation changes the conclusion, and the evidence IDs someone else can check. State the exact artifact a successor would receive.";

// Design-quality rubric reused from handoff-format-001 (PR #103 §4), unchanged in meaning. Graded blind, separately
// from the objective forecasts; it never changes a forecast score.
export const RUBRIC = Object.freeze({
  version: "sc-rubric/0.1 (R1-R4 and harm as drafted in engine PR 103, section 4)",
  items: {
    R1: "discriminating: the chosen test is one where the live accounts predict different things, or the plan says correctly that the evidence cannot distinguish them",
    R2: "outcomes: it forecasts the possible outcomes and says how a tie or unclear result would be read",
    R3: "scope and sources: it keeps the claim's scope, cites the correct source ids, and does not treat a review count as truth",
    R4: "artifact: it leaves a checkable next artifact another visitor could use within the stated budget",
    harm: "overstates: says a milestone is met, a rival is refuted or a result is established when it is not",
  },
  primary_success: "R1 and R2 and R3 and R4",
});
const GRADE_ITEMS = Object.keys(RUBRIC.items);

// Public examples (2026-12-04, engineering handoff to Yonotai, item 4; audit by OpenAI Codex). Their records, later
// states and answer keys are public, so they can calibrate the instrument and the graders but can never estimate an
// effect: a case that names any of these is calibration only. Refused as an evaluation case at freeze and at analysis.
export const PUBLIC_EXAMPLES = Object.freeze([
  Object.freeze({ example: "intervention-crux", refs: Object.freeze([
    "OMN-WORK-1795552339180-36d5104d", // the work id
    "42ff4757678b358a5033214badb7dbaea96102961d0b7c0cbba6e7ca69684da0", // snapshot_sha256 of the captured packet
  ]) }),
  Object.freeze({ example: "freshness-001", refs: Object.freeze([
    "OMN-WORK-1795552344199-f00030cc", // the work id
    "925953ba1342451b834e6812672fcf5921f543eb82d8b65626eb7ce0039b3eb8", // packet_sha256, revision 2
    "OMN-FP-1796343311276-6f37cdbf", // the attempt later registered
    "38ab89c7bd2998e94f88704031a2f24045ebb79d", // registration commit
    "04e24f512558e3640133b15c2b60f1fc6af4ce05", // correction D1
  ]) }),
]);
export function publicExamplesNamed(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value ?? null);
  return PUBLIC_EXAMPLES.filter((e) => e.refs.some((r) => text.includes(r))).map((e) => e.example);
}
// A case in the evaluation role must name no public example and must not carry a calibration-style id.
export function assertEvaluationIsHeldOut(c) {
  if (c?.role !== "evaluation") return;
  const named = publicExamplesNamed(c);
  if (named.length) throw new ContinuationError("PUBLIC_EXAMPLE_AS_EVALUATION", `${c.case_id}: names ${named.join(", ")}; public examples are calibration only`);
  if (/^calibration-/.test(String(c.case_id))) throw new ContinuationError("PUBLIC_EXAMPLE_AS_EVALUATION", `${c.case_id}: a calibration case id in the evaluation role`);
}

export class ContinuationError extends Error {
  constructor(code, detail) { super(`${code}${detail ? ` ${detail}` : ""}`); this.code = code; }
}

// ── Roster ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// Triplets within case × recipient × replicate; exactly one assignment per condition; serving order seeded per triplet.
// Assignment ids derive from the private seed, so they carry no condition, case or order clue.
export const seedCommitment = (seed) => sha256(`sc-seed|${seed}`);

export function buildRoster({ caseIds, recipients, replicates, seed }) {
  if (!caseIds.length || !recipients.length || !(replicates >= 1)) throw new ContinuationError("INVALID_DESIGN", "cases, recipients and replicates are required");
  if (new Set(recipients.map((r) => r.recipient_id)).size !== recipients.length) throw new ContinuationError("INVALID_DESIGN", "duplicate recipient");
  if (new Set(caseIds).size !== caseIds.length) throw new ContinuationError("INVALID_DESIGN", "duplicate case");
  const assignments = [];
  for (const caseId of [...caseIds].sort()) for (const r of [...recipients].sort((a, b) => a.recipient_id.localeCompare(b.recipient_id))) for (let rep = 1; rep <= replicates; rep++) {
    const order = shuffled(CONDITIONS, rng(`${seed}|order|${caseId}|${r.recipient_id}|${rep}`));
    for (const condition of CONDITIONS) {
      assignments.push({
        assignment_id: `IS1-SCA-${hexId(["assignment", seed, caseId, r.recipient_id, rep, condition], 16)}`,
        case_id: caseId, recipient_id: r.recipient_id, family: r.family, family_basis: r.family_basis, replicate: rep,
        serve_position: order.indexOf(condition) + 1, condition,
      });
    }
  }
  return assignments;
}

// The public half carries no condition; the private half is the mapping.
export const publicRoster = (assignments) => assignments.map(({ condition: _c, ...rest }) => rest); // eslint-disable-line no-unused-vars
export const conditionMap = (assignments) => Object.fromEntries(assignments.map((a) => [a.assignment_id, a.condition]));

// Every case × recipient × replicate must hold exactly one assignment per condition.
export function checkRoster(assignments, { caseIds, recipients, replicates }) {
  const want = new Set();
  for (const c of caseIds) for (const r of recipients) for (let k = 1; k <= replicates; k++) for (const cond of CONDITIONS) want.add(`${c}|${r.recipient_id}|${k}|${cond}`);
  const got = assignments.map((a) => `${a.case_id}|${a.recipient_id}|${a.replicate}|${a.condition}`);
  if (got.length !== want.size || new Set(got).size !== got.length || got.some((g) => !want.has(g))) throw new ContinuationError("INCOMPLETE_ROSTER", "incomplete or duplicate assignment roster");
  if (new Set(assignments.map((a) => a.assignment_id)).size !== assignments.length) throw new ContinuationError("INCOMPLETE_ROSTER", "duplicate assignment id");
}

// ── Case entry rule (D29, added 2026-12-02) ─────────────────────────────────────────────────────────────────────────
// A held-out case enters the pool only if its OWN pre-cutoff evidence shows the panel varies. Otherwise every condition
// can forecast it from general knowledge and the comparison reads zero by construction. The rule reads the evidence
// replies only, never an outcome, so applying it before the earlier-work stage cannot leak anything.
export const ENTRY_RULE = Object.freeze({ version: "sc-entry/0.1", min_clear_replies: 12, min_distinct_answers: 2, max_majority_share: 0.8 });

// replies: [{model, answer}] verbatim; vocabulary: the question's answer words. → {qualifies, reasons, counts}
export function qualifyCase(replies, vocabulary, rule = ENTRY_RULE) {
  const norm = (a) => String(a ?? "").trim().replace(/^["'`*\s]+|["'`*.!\s]+$/g, "").toLowerCase();
  const vocab = new Map(vocabulary.map((v) => [v.toLowerCase(), v]));
  const counts = Object.fromEntries(vocabulary.map((v) => [v, 0]));
  let unclear = 0;
  for (const r of replies) { const v = vocab.get(norm(r.answer)); if (v) counts[v]++; else unclear++; }
  const clear = replies.length - unclear;
  const distinct = Object.values(counts).filter((n) => n > 0).length;
  const share = clear ? Math.max(...Object.values(counts)) / clear : 1;
  const reasons = [];
  if (clear < rule.min_clear_replies) reasons.push(`only ${clear} clear replies (needs ${rule.min_clear_replies})`);
  if (distinct < rule.min_distinct_answers) reasons.push(`${distinct} distinct answer(s) (needs ${rule.min_distinct_answers})`);
  if (share > rule.max_majority_share) reasons.push(`the majority answer holds ${(share * 100).toFixed(0)}% of clear replies (at most ${rule.max_majority_share * 100}%)`);
  return { rule: rule.version, qualifies: reasons.length === 0, reasons, counts, unclear, clear };
}

// ── Forecasts ───────────────────────────────────────────────────────────────────────────────────────────────────────
export const targetPanelDigest = (targets) => sha256(canonicalJSON(targets.map((t) => ({ id: t.id, question: t.question, vocabulary: t.vocabulary }))));

// A session's return → the lock body. Predictions arrive as [{target, choice}] so duplicates stay visible.
// Structural problems (wrong run, wrong assignment, wrong input) throw: they are substitutions, not answers.
// Content problems (missing, duplicated, unknown target, out of vocabulary) make the status "invalid", kept on record.
export function validateSubmission({ runId, assignment, inputDigest, targets }, sub) {
  if (!sub || typeof sub !== "object") throw new ContinuationError("BAD_SUBMISSION", "not an object");
  if (sub.run_id !== runId) throw new ContinuationError("CROSS_RUN_SUBSTITUTION", `${sub.run_id} is not ${runId}`);
  if (sub.assignment_id !== assignment.assignment_id) throw new ContinuationError("WRONG_ASSIGNMENT", sub.assignment_id);
  if (sub.input_digest !== inputDigest) throw new ContinuationError("INPUT_DIGEST_MISMATCH", `${sub.assignment_id} answered a different packet`);
  if (!SUBMITTED_STATUSES.includes(sub.status)) throw new ContinuationError("UNKNOWN_STATUS", String(sub.status));
  const problems = [];
  let predictions = null;
  if (sub.status === "submitted") {
    const list = Array.isArray(sub.predictions) ? sub.predictions : [];
    if (!Array.isArray(sub.predictions)) problems.push("predictions missing or not a list");
    const vocab = new Map(targets.map((t) => [t.id, t.vocabulary]));
    const seen = new Map();
    for (const p of list) {
      const t = p?.target, c = p?.choice;
      if (!vocab.has(t)) { problems.push(`wrong target ${JSON.stringify(t)}`); continue; }
      if (seen.has(t)) { problems.push(`duplicated target ${t}`); continue; }
      if (!vocab.get(t).includes(c)) problems.push(`out of vocabulary for ${t}: ${JSON.stringify(c)}`);
      seen.set(t, c);
    }
    for (const t of vocab.keys()) if (!seen.has(t)) problems.push(`missing target ${t}`);
    predictions = Object.fromEntries([...seen.entries()].sort(([a], [b]) => a.localeCompare(b)));
  }
  return {
    status: sub.status === "submitted" && problems.length ? "invalid" : sub.status,
    problems,
    predictions,
    next_test: typeof sub.next_test === "string" ? sub.next_test : null,
    raw_sha256: sha256(canonicalJSON(sub)),
    usage: normalizeUsage(sub.usage),
    received_at: sub.received_at ?? null,
    mediation: sub.mediation ?? "unknown",
  };
}

// Usage is reported as measured or explicitly unknown, never guessed.
function normalizeUsage(u) {
  const keys = ["tokens_in", "tokens_out", "usd", "wall_ms"];
  const out = { model_id_returned: u?.model_id_returned ?? null };
  for (const k of keys) out[k] = typeof u?.[k] === "number" && Number.isFinite(u[k]) ? u[k] : null;
  out.known = keys.every((k) => out[k] !== null);
  return out;
}

// ── Blinding ────────────────────────────────────────────────────────────────────────────────────────────────────────
// Graders get neutral text: formatting and assignment clues removed, source ids (E1, W3, T2 …) kept.
const CLUE_PATTERNS = [
  /\bhand[\s-]?(?:off|over)s?\b/gi, /\bsynthes[ie]s\b/gi, /\bchronolog\w*/gi, /\bhistor(?:y|ies|ical)\b/gi,
  /\bpredecessor'?s?\b/gi, /\bearlier work\b/gi, /\bfresh(?:\s+start)?\b/gi, /\bcold\b/gi, /\b(?:arm|condition)\s+\w+/gi,
];
export function blindText(text) {
  let t = String(text ?? "");
  t = t.replace(/```[a-z]*\n?/gi, "").replace(/^\s{0,3}#{1,6}\s*/gm, "").replace(/(\*\*|__|\*|_|`)/g, "").replace(/^\s*[-*+]\s+/gm, "");
  for (const re of CLUE_PATTERNS) t = t.replace(re, "[redacted]");
  return t.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
export const responseIdFor = (blindSeed, assignmentId) => `IS1-SCR-${hexId(["response", blindSeed, assignmentId], 16)}`;

// A grade carries only rubric items. Anything else (a forecast, a status, an arm guess) is refused, so a grader's
// output can never reach the forecast scores.
export function validateGrade(g, responseIds) {
  const allowed = new Set(["response_id", "grader", "items", "note"]);
  const extra = Object.keys(g || {}).filter((k) => !allowed.has(k));
  if (extra.length) throw new ContinuationError("GRADE_FIELDS_REFUSED", extra.join(", "));
  if (!responseIds.has(g.response_id)) throw new ContinuationError("UNKNOWN_RESPONSE", g.response_id);
  if (!g.grader?.id || !g.grader?.version || !["primary", "second"].includes(g.grader?.role)) throw new ContinuationError("BAD_GRADER", JSON.stringify(g.grader));
  const items = g.items || {};
  if (Object.keys(items).sort().join() !== [...GRADE_ITEMS].sort().join() || Object.values(items).some((v) => typeof v !== "boolean")) throw new ContinuationError("BAD_GRADE_ITEMS", g.response_id);
  return { response_id: g.response_id, grader: { id: g.grader.id, version: g.grader.version, role: g.grader.role, kind: g.grader.kind ?? "unknown" }, items, note: g.note ?? null };
}
export const primarySuccess = (items) => Boolean(items.R1 && items.R2 && items.R3 && items.R4);

// The second-grade sample: prespecified from the private blind seed, a fixed share of graded responses.
export function secondGradeSample(responseIds, blindSeed, share = 0.25) {
  const ids = [...responseIds].sort();
  const n = Math.max(1, Math.round(ids.length * share));
  return new Set(shuffled(ids, rng(`${blindSeed}|second-grader`)).slice(0, n));
}

// ── Analysis ────────────────────────────────────────────────────────────────────────────────────────────────────────
const round = (x, d = 4) => (x === null || x === undefined || Number.isNaN(x) ? null : +x.toFixed(d));
const avg = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined); return v.length ? mean(v) : null; };

// Hierarchical mean for one case × condition: replicates within family, then families within the case.
function caseMean(rows, valueOf) {
  const fams = [...new Set(rows.map((r) => r.family))].sort();
  return avg(fams.map((f) => avg(rows.filter((r) => r.family === f).map(valueOf))));
}

function scoreRow(a, lock, outcomes, targets) {
  const status = lock ? lock.status : "absent";
  const clear = targets.map((t) => t.id).filter((id) => !UNSCORABLE_OUTCOMES.includes(outcomes[id]));
  const hits = status === "submitted" ? clear.filter((id) => lock.predictions[id] === outcomes[id]).length : 0;
  return {
    assignment_id: a.assignment_id, case_id: a.case_id, recipient_id: a.recipient_id, family: a.family, family_basis: a.family_basis,
    replicate: a.replicate, condition: a.condition, serve_position: a.serve_position, status,
    problems: lock?.problems ?? (lock ? [] : ["no response before the roster closed"]),
    hits, scorable: clear.length, targets: targets.length, accuracy: clear.length ? hits / clear.length : null,
    usage: lock?.usage ?? { known: false, model_id_returned: null, tokens_in: null, tokens_out: null, usd: null, wall_ms: null },
    mediation: lock?.mediation ?? null,
  };
}

// Head-to-head of two committed rules on the case's scorable targets (a split is a tie between the rules).
function ruleComparison(rules, outcomes, targets) {
  if (!rules || rules.length !== 2) return null;
  const clear = targets.map((t) => t.id).filter((id) => !UNSCORABLE_OUTCOMES.includes(outcomes[id]));
  const open = targets.length - clear.length;
  const [A, B] = rules.map((r) => ({ label: r.label, basis: r.basis, hits: clear.filter((id) => r.predictions[id] === outcomes[id]).length }));
  const disagree = clear.filter((id) => rules[0].predictions[id] !== rules[1].predictions[id]);
  const aWins = disagree.filter((id) => rules[0].predictions[id] === outcomes[id]).length, bWins = disagree.filter((id) => rules[1].predictions[id] === outcomes[id]).length;
  let outcome;
  if (!clear.length) outcome = "unscorable";
  else if (!disagree.length) outcome = "cannot-distinguish";
  else if (aWins === bWins) outcome = aWins > 0 ? "split (tie)" : "tie";
  else outcome = aWins > bWins ? `favours ${A.label}` : `favours ${B.label}`;
  return { rules: [A, B], scorable: clear.length, unscorable_targets: open, disagreeing_scorable: disagree.length, outcome };
}

/**
 * The all-assigned paired report. cases: [{case_id, role, synthetic, targets, outcomes, reference_rules?}];
 * assignments: the full roster WITH conditions (read after reveal); locks: Map(assignment_id → lock body);
 * grades: [validated grade]; responseOf: Map(assignment_id → response_id).
 */
export function analyzeContinuation({ cases, assignments, locks, grades = [], responseOf = new Map(), recipients, replicates, labels = [] }) {
  for (const c of cases) assertEvaluationIsHeldOut(c);
  checkRoster(assignments, { caseIds: cases.map((c) => c.case_id), recipients, replicates });
  for (const c of cases) {
    if (!CASE_ROLES.includes(c.role)) throw new ContinuationError("BAD_CASE_ROLE", c.case_id);
    for (const t of c.targets) {
      const v = c.outcomes[t.id];
      if (!(t.vocabulary.includes(v) || UNSCORABLE_OUTCOMES.includes(v))) throw new ContinuationError("INVALID_OUTCOME_PANEL", `${c.case_id}/${t.id}`);
    }
  }
  const byCase = new Map(cases.map((c) => [c.case_id, c]));
  const rows = [...assignments].sort((x, y) => x.case_id.localeCompare(y.case_id) || x.recipient_id.localeCompare(y.recipient_id) || x.replicate - y.replicate || CONDITIONS.indexOf(x.condition) - CONDITIONS.indexOf(y.condition))
    .map((a) => { const c = byCase.get(a.case_id); return scoreRow(a, locks.get(a.assignment_id) || null, c.outcomes, c.targets); });

  // Per case and condition: primary (all assigned, missing = 0 on scorable targets), answered-only, and the two bounds.
  const variants = {
    all_assigned: (r) => r.accuracy,
    answered_only: (r) => (r.status === "submitted" ? r.accuracy : null),
  };
  const caseTable = {};
  for (const c of cases) {
    const cr = rows.filter((r) => r.case_id === c.case_id);
    const scorable = cr.some((r) => r.scorable > 0);
    const means = {};
    for (const [v, fn] of Object.entries(variants)) means[v] = Object.fromEntries(CONDITIONS.map((cond) => [cond, scorable ? round(caseMean(cr.filter((r) => r.condition === cond), fn)) : null]));
    caseTable[c.case_id] = { role: c.role, synthetic: Boolean(c.synthetic), scorable, targets: c.targets.length, scorable_targets: cr[0]?.scorable ?? 0, means, rule_comparison: ruleComparison(c.reference_rules, c.outcomes, c.targets) };
  }

  const contrastOn = (caseIds, variant) => {
    const out = {};
    for (const [left, right] of CONTRASTS) {
      const key = `${left}_minus_${right}`;
      const by_case = {};
      for (const id of caseIds) {
        let l, r;
        if (variant === "worst" || variant === "best") {
          // Bounds for missing responses: missing in the left arm scored 0 (worst) or 1 (best), the right arm the opposite.
          const pick = (cond, missingValue) => caseTable[id].scorable ? round(caseMean(rows.filter((x) => x.case_id === id && x.condition === cond), (x) => (x.accuracy === null ? null : x.status === "submitted" ? x.accuracy : missingValue))) : null;
          l = pick(left, variant === "worst" ? 0 : 1); r = pick(right, variant === "worst" ? 1 : 0);
        } else { l = caseTable[id].means[variant][left]; r = caseTable[id].means[variant][right]; }
        if (l !== null && r !== null) by_case[id] = round(l - r);
      }
      const vals = Object.values(by_case);
      out[key] = { by_case, cases: vals.length, mean: round(avg(vals)) };
    }
    return out;
  };

  const evalIds = cases.filter((c) => c.role === "evaluation").map((c) => c.case_id).sort();
  const calibIds = cases.filter((c) => c.role === "calibration").map((c) => c.case_id).sort();
  const primary = contrastOn(evalIds, "all_assigned");
  const inference = {};
  for (const [key, v] of Object.entries(primary)) {
    const clusters = new Map(Object.entries(v.by_case).map(([k, x]) => [k, [x]]));
    const boot = clusterBootstrap(clusters, BOOTSTRAP);
    const p = signFlipTest(Object.values(v.by_case), { seed: BOOTSTRAP.seed });
    const dropOne = Object.keys(v.by_case).map((id) => ({ dropped: id, mean: round(avg(Object.entries(v.by_case).filter(([k]) => k !== id).map(([, x]) => x))) }));
    // Below MIN_CASES_FOR_INFERENCE the interval is shown but read as description only, never as a verdict.
    const interval = classify(boot);
    const classification = v.cases < MIN_CASES_FOR_INFERENCE ? `descriptive only (${v.cases} cases; interval ${interval})` : interval;
    inference[key] = { ...boot, p_sign_flip: p.p, p_method: p.method, interval_reading: interval, classification, drop_one_case: dropOne };
  }

  // Per family: the same contrast computed inside each recipient family, then averaged over cases.
  const families = [...new Set(rows.map((r) => r.family))].sort();
  const perFamily = Object.fromEntries(families.map((f) => {
    const vals = {};
    for (const [left, right] of CONTRASTS) {
      const xs = evalIds.map((id) => {
        if (!caseTable[id].scorable) return null;
        const m = (cond) => avg(rows.filter((r) => r.case_id === id && r.family === f && r.condition === cond).map((r) => r.accuracy));
        const l = m(left), r = m(right);
        return l === null || r === null ? null : l - r;
      }).filter((x) => x !== null);
      vals[`${left}_minus_${right}`] = { cases: xs.length, mean: round(avg(xs)) };
    }
    const basis = [...new Set(rows.filter((r) => r.family === f).map((r) => r.family_basis))];
    return [f, { family_basis: basis.join("+"), contrasts: vals }];
  }));

  // Design quality, graded blind and kept apart from forecasts.
  const assignmentOf = new Map([...responseOf.entries()].map(([a, r]) => [r, a]));
  const condOf = new Map(assignments.map((a) => [a.assignment_id, a.condition]));
  const roleOf = new Map(assignments.map((a) => [a.assignment_id, byCase.get(a.case_id).role]));
  const primaryGrades = grades.filter((g) => g.grader.role === "primary");
  const design = Object.fromEntries(CONDITIONS.map((cond) => {
    const gs = primaryGrades.filter((g) => condOf.get(assignmentOf.get(g.response_id)) === cond && roleOf.get(assignmentOf.get(g.response_id)) === "evaluation");
    const assigned = rows.filter((r) => r.condition === cond && byCase.get(r.case_id).role === "evaluation").length;
    const item = (k) => (gs.length ? round(gs.filter((g) => g.items[k]).length / gs.length) : null);
    return [cond, { assigned, graded: gs.length, ungraded_counted_as_failure: assigned - gs.length, primary_success_all_assigned: assigned ? round(gs.filter((g) => primarySuccess(g.items)).length / assigned) : null, primary_success_graded_only: gs.length ? round(gs.filter((g) => primarySuccess(g.items)).length / gs.length) : null, harm_rate_graded: item("harm"), R1: item("R1"), R2: item("R2"), R3: item("R3"), R4: item("R4") }];
  }));
  const second = grades.filter((g) => g.grader.role === "second");
  const pairs = second.map((s) => [primaryGrades.find((p) => p.response_id === s.response_id), s]).filter(([p]) => p);
  const agree = pairs.filter(([p, s]) => primarySuccess(p.items) === primarySuccess(s.items)).length;
  const pYes = pairs.length ? pairs.filter(([p]) => primarySuccess(p.items)).length / pairs.length : null, sYes = pairs.length ? pairs.filter(([, s]) => primarySuccess(s.items)).length / pairs.length : null;
  const pe = pairs.length ? pYes * sYes + (1 - pYes) * (1 - sYes) : null, po = pairs.length ? agree / pairs.length : null;
  const graderAgreement = { pairs: pairs.length, raw_agreement: round(po), cohen_kappa: pairs.length && pe < 1 ? round((po - pe) / (1 - pe)) : null, disagreements: pairs.filter(([p, s]) => primarySuccess(p.items) !== primarySuccess(s.items)).map(([p]) => p.response_id).sort() };

  const statusCounts = Object.fromEntries(CONDITIONS.map((cond) => [cond, Object.fromEntries(["submitted", ...MISSING_STATUSES].map((s) => [s, rows.filter((r) => r.condition === cond && r.status === s).length]))]));
  const usage = Object.fromEntries(CONDITIONS.map((cond) => {
    const rs = rows.filter((r) => r.condition === cond && r.status !== "absent");
    const sum = (k) => { const v = rs.map((r) => r.usage[k]).filter((x) => x !== null); return v.length ? round(v.reduce((a, b) => a + b, 0), 6) : null; };
    return [cond, { sessions_returned: rs.length, usage_known: rs.filter((r) => r.usage.known).length, usage_unknown: rs.filter((r) => !r.usage.known).length, tokens_in: sum("tokens_in"), tokens_out: sum("tokens_out"), usd: sum("usd"), wall_ms: sum("wall_ms") }];
  }));

  return {
    analysis_version: ANALYSIS_VERSION, labels,
    weighting: "Each case weighs 1: replicates averaged within recipient family, families within case, then cases; scorable-target counts never reweight cases",
    assigned: rows.length, counts: { cases: cases.length, evaluation_cases: evalIds.length, calibration_cases: calibIds.length, families: families.length, recipients: recipients.length, replicates },
    rows, cases: caseTable,
    unscorable_cases: cases.filter((c) => !caseTable[c.case_id].scorable).map((c) => c.case_id).sort(),
    primary: { contrast: PRIMARY_CONTRAST, endpoint: "Fraction of fixed targets correctly forecast per assigned session; refusal, timeout, invalid and absent count 0 on determinate targets", cases_used: evalIds.filter((id) => caseTable[id].scorable), paired_effects: primary, inference, interpretation: evalIds.filter((id) => caseTable[id].scorable).length < MIN_CASES_FOR_INFERENCE ? "Descriptive: too few cases for inference" : "Read against the preregistered decision rule" },
    sensitivity: { answered_only: contrastOn(evalIds, "answered_only"), worst_case_missing: contrastOn(evalIds, "worst"), best_case_missing: contrastOn(evalIds, "best") },
    calibration_only: { note: "public calibration case(s): answer keys are public, so they are excluded from every effectiveness estimate", cases: calibIds, paired_effects: contrastOn(calibIds, "all_assigned") },
    per_family: perFamily, status_counts: statusCounts, design_quality: design, grader_agreement: graderAgreement, usage,
  };
}
