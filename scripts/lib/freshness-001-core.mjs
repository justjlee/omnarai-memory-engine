// FRESHNESS 001 — the pure core: when, who, or which questions?
// Registration: docs/freshness-001-preregistration.md (DRAFT until its own commit). Harness: scripts/freshness-001.mjs.
// Open Work problem OMN-WORK-1795552344199-f00030cc.
//
// This study REUSES Utility v2's instrument unchanged: panel, judge order, request settings, prompts, reply parsing,
// worst-case reservation and the sign test/Holm (./utility-v2-core.mjs). What is new here, and pinned by
// scripts/test-freshness-001.mjs: the two sub-studies and their four arms, the four judged comparisons, the seed,
// the margins, and the registered verdict rules (registration §4). DO NOT tune anything here after the registration
// commit; append a dated entry to the registration's Deviations section instead.
import { createHash } from "node:crypto";
import * as v2 from "./utility-v2-core.mjs";

export const STUDY = "freshness-001";
export const SEED = "omnarai-freshness-001/2026-12-13";   // drives every X/Y order
export const CEILING_USD = 30;                             // hard: no call starts that could take the study past this
export const N_QUESTIONS = v2.N_QUESTIONS;                 // 24 per sub-study, v2's frozen lists, no new draw
export const ALPHA = v2.ALPHA;
export const AGREEMENT_GATE = v2.AGREEMENT_GATE;
export const RULED_OUT_FRACTION = 0.5;                     // freshness ruled out if new−old margin ≤ ½ of old−placebo margin
export const STUDY_DAY = "2026-12-13";                     // earliest day the run may start (UTC); the old answers are 2026-11-13
export const OLD_ANSWERS_DATE = "2026-11-13";

// Unchanged from Utility v2 (re-exported so the harness has one import and the tests can pin the identity).
export const { CONSUMERS, JUDGE_ORDER, B_PEERS, LOW, CAPS, ANSWER_SYS, REVISE_SYS, JUDGE_SYS, MEMBER_SYSTEM,
  placeboUser, treatmentUser, judgeUser, buildRequest, parseReply, reasoningAllowance, judgesFor, peersForA, peersForB,
  parseVerdict, instanceVerdict, pairwiseAgreement, signTestUpper, binomTwoSided, holm, HaltError, seededUnit } = v2;

// ── sub-studies, arms, comparisons (registration §2) ─────────────────────────────
// F (when): v2's 24 PhilPapers questions. `old` = the 13 Nov elicited answers, byte-for-byte; `new` = the same five
//           flagships asked the same way on the study day.
// G (who / which questions): v2's 24 Atlas questions. `stored` = the stored standing-voice answers (v2 sub-study A);
//           `current` = today's five flagships asked the Atlas questions on the study day.
export const SUBSTUDIES = {
  F: { questions: "B", treatments: ["old", "new"] },
  G: { questions: "A", treatments: ["stored", "current"] },
};
// Each comparison: [first arm, second arm]. The one-sided test asks whether the FIRST arm's revisions win.
export const COMPARISONS = [
  { id: "F:new_vs_old",        substudy: "F", first: "new",     second: "old",     role: "primary" },
  { id: "F:old_vs_placebo",    substudy: "F", first: "old",     second: "placebo", role: "replication" },
  { id: "G:current_vs_placebo", substudy: "G", first: "current", second: "placebo", role: "primary" },
  { id: "G:stored_vs_placebo",  substudy: "G", first: "stored",  second: "placebo", role: "replication" },
];
export const PRIMARY_CELLS = ["F:new_vs_old|flagship", "F:new_vs_old|small", "G:current_vs_placebo|flagship", "G:current_vs_placebo|small"];

// X/Y order per judged instance: v2's rule with this study's seed and the comparison id in place of the sub-study.
export const firstIsX = (comparisonId, qid, modelId) => seededUnit(SEED, "xy", comparisonId, qid, modelId) < 0.5;

// ── prices: v2's table, Gemini 4 at its December price (v2 encodes the 2026-12-01 change), plus any price
// re-read on the study day and entered in Deviations (PRICE_OVERRIDES, USD per 1M tokens [input, output]).
export const PRICE_OVERRIDES = {};
export function priceOf(modelId, isoDate = STUDY_DAY) {
  if (PRICE_OVERRIDES[modelId]) return PRICE_OVERRIDES[modelId];
  return v2.priceOf(modelId, isoDate);
}
export const costUsd = (modelId, inTok, outTok, isoDate) => {
  const [pi, po] = priceOf(modelId, isoDate);
  return ((Number(inTok) || 0) * pi + (Number(outTok) || 0) * po) / 1e6;
};
export function worstCaseUsd(member, request, isoDate) {
  const chars = JSON.stringify(request.body).length;
  const b = request.body;
  const cap = b.max_tokens ?? b.max_completion_tokens ?? b.generationConfig?.maxOutputTokens ?? 4096;
  return costUsd(member.model_id, Math.ceil(chars / 3), cap + reasoningAllowance(member.provider, b), isoDate);
}
// v2's SpendGuard, billing at this study's prices.
export class SpendGuard extends v2.SpendGuard {
  constructor(opts = {}) { super({ ceilingUsd: CEILING_USD, ...opts }); }
  settle(reserved, modelId, usage, { outcome = "ok" } = {}) {
    this.reservedUsd = Math.max(0, this.reservedUsd - reserved);
    let usd;
    if (outcome === "http_error") usd = 0;
    else if (outcome === "unknown" || !usage) { usd = reserved; if (outcome !== "unknown") this.noUsage++; }
    else usd = costUsd(modelId, usage.in, usage.out, this.isoDate);
    const m = (this.byModel[modelId] ||= { calls: 0, in: 0, out: 0, usd: 0 });
    m.calls++; m.in += usage?.in || 0; m.out += usage?.out || 0; m.usd += usd;
    this.calls++;
    this.spentUsd += usd;
    return usd;
  }
}

// ── the old answers (13 Nov), frozen with a hash per answer ───────────────────────
export const sha256 = (s) => createHash("sha256").update(s).digest("hex");
// rows: v2's elicitation-B.jsonl rows → { qid: { model_id: {label, text, sha256, truncated} } }
export function freezeOldAnswers(rows) {
  const out = {};
  for (const r of rows) {
    if (r.absent || !r.text) continue;
    (out[r.qid] ||= {})[r.model_id] = { label: r.label, lab: r.lab, text: r.text, sha256: sha256(r.text), truncated: Boolean(r.truncated), resolved: r.attempts?.at(-1)?.resolved ?? null, date: r.date };
  }
  return out;
}
export function checkFrozen(frozen) {
  const bad = [];
  for (const [qid, byModel] of Object.entries(frozen)) for (const [m, a] of Object.entries(byModel)) if (sha256(a.text) !== a.sha256) bad.push(`${qid} ${m}`);
  return bad;
}
// The old answers shown to a consumer: v2's peersForB rule over the frozen map.
export const peersOld = (frozenForQ, consumerLab) => peersForB(frozenForQ || {}, consumerLab);

// ── model identity (registration §2, "Model identity check") ─────────────────────
// expected: { model_id: resolved id recorded on 13 Nov }. A peer that resolves differently does not stop the run; it
// changes how F's verdict is worded ("time and model version together").
export function identityCheck(preflightRows, expected) {
  const peers = B_PEERS.map((p) => {
    const row = preflightRows.find((r) => r.model_id === p.model_id && r.role.startsWith("peer"));
    const resolved = row?.resolved ?? null;
    const was = expected[p.model_id] ?? null;
    return { model_id: p.model_id, resolved_then: was, resolved_now: resolved, same: Boolean(resolved && was && resolved === was) };
  });
  return { peers, all_same: peers.every((p) => p.same), consequence: peers.every((p) => p.same) ? null : "F is reported as time and model version together; milestone 1's 'model generation fixed' is not claimed." };
}

// ── analysis (registration §3–§4) ─────────────────────────────────────────────
// instances: [{comparison, qid, model_id, tier, status, verdict:"first"|"second"|"tie", overalls:[...], votes:[...]}]
// Verdicts from parseVerdict come back as "treatment"/"placebo"; the run maps them to first/second before this.
export function cellStats(instances, comparison, tier) {
  const inCell = instances.filter((x) => x.comparison === comparison && x.tier === tier);
  const ok = inCell.filter((x) => x.status === "ok");
  const byQ = {};
  for (const x of ok) { const q = (byQ[x.qid] ||= { a: 0, b: 0, t: 0 }); if (x.verdict === "first") q.a++; else if (x.verdict === "second") q.b++; else q.t++; }
  let firstQs = 0, secondQs = 0, tiedQs = 0;
  for (const q of Object.values(byQ)) { const d = q.a - q.b; if (d > 0) firstQs++; else if (d < 0) secondQs++; else tiedQs++; }
  const agr = ok.map((x) => pairwiseAgreement(x.overalls || [])).filter((a) => a != null);
  const tally = (k) => ok.reduce((m, x) => { for (const v of x.votes || []) if (v[k]) m[v[k]] = (m[v[k]] || 0) + 1; return m; }, {});
  return {
    cell: `${comparison}|${tier}`, comparison, tier, instances: inCell.length, failed: inCell.length - ok.length,
    questions_with_data: Object.keys(byQ).length, firstQs, secondQs, tiedQs,
    margin: (firstQs - secondQs) / N_QUESTIONS,
    p_one_sided: signTestUpper(firstQs, firstQs + secondQs),
    agreement: agr.length ? agr.reduce((s, a) => s + a, 0) / agr.length : null,
    judge_votes: { overall: tally("overall"), surfaces_new: tally("surfaces_new"), calibration: tally("calibration") },
  };
}
// v2's cell rule (Indeterminate / Supported / Refuted / Inconclusive) on a given p.
export function v2Verdict({ firstQs, secondQs, p, agreement }) {
  if (agreement == null || agreement < AGREEMENT_GATE) return "Indeterminate";
  if (p < ALPHA) return "Supported";
  if (firstQs <= secondQs) return "Refuted";
  return "Inconclusive";
}
// F per tier, in the registered order.
export function freshnessVerdict(primary, replication) {
  if ([primary.agreement, replication.agreement].some((a) => a == null || a < AGREEMENT_GATE)) return "Indeterminate";
  if (replication.verdict !== "Supported") return "Not testable";
  if (primary.p_holm < ALPHA) return "Freshness supported";
  if (primary.margin <= RULED_OUT_FRACTION * replication.margin) return "Freshness ruled out";
  return "Inconclusive";
}
// The problem-level reading (registration §4 table), on the flagship tier.
export function reading(F, G) {
  if (F === "Freshness supported") return "Time of writing matters: relays over stored records.";
  if (F === "Freshness ruled out" && G === "Supported") return "Who answered (today's flagships, asked today's way), not when.";
  if (F === "Freshness ruled out" && G === "Refuted") return "The question set: peer answers do not help on these Atlas questions, whoever writes them.";
  if (F === "Freshness ruled out") return "Not separated; no claim.";
  return "No reading on freshness.";
}

export function analyse(instances, { identity = null } = {}) {
  const cells = [];
  for (const c of COMPARISONS) for (const tier of ["flagship", "small"]) cells.push(cellStats(instances, c.id, tier));
  const get = (k) => cells.find((c) => c.cell === k);
  // Holm across the four primary cells only; replications are outside the family and use their unadjusted p.
  const prim = PRIMARY_CELLS.map(get);
  const adj = holm(prim.map((c) => c.p_one_sided));
  prim.forEach((c, i) => { c.p_holm = adj[i]; c.family = "primary"; });
  for (const c of cells) if (!c.family) { c.family = "replication"; c.p_holm = null; c.verdict = v2Verdict({ firstQs: c.firstQs, secondQs: c.secondQs, p: c.p_one_sided, agreement: c.agreement }); }
  for (const c of prim) if (c.comparison.startsWith("G:")) c.verdict = v2Verdict({ firstQs: c.firstQs, secondQs: c.secondQs, p: c.p_holm, agreement: c.agreement });
  const tiers = {};
  for (const tier of ["flagship", "small"]) {
    const p = get(`F:new_vs_old|${tier}`), r = get(`F:old_vs_placebo|${tier}`);
    p.verdict = freshnessVerdict(p, r);
    p.ruled_out_threshold = RULED_OUT_FRACTION * r.margin;
    tiers[tier] = { F: p.verdict, G: get(`G:current_vs_placebo|${tier}`).verdict };
  }
  const instrumentSuspect = get("F:old_vs_placebo|small").verdict !== "Supported";
  const perConsumer = [];
  for (const c of COMPARISONS) for (const m of CONSUMERS) {
    const xs = instances.filter((x) => x.comparison === c.id && x.model_id === m.model_id);
    const ok = xs.filter((x) => x.status === "ok");
    const a = ok.filter((x) => x.verdict === "first").length, b = ok.filter((x) => x.verdict === "second").length;
    perConsumer.push({ comparison: c.id, model_id: m.model_id, tier: m.tier, instances: xs.length, failed: xs.length - ok.length, first: a, second: b, tie: ok.length - a - b, p_two_sided_uncorrected: binomTwoSided(Math.max(a, b), a + b) });
  }
  return {
    cells, tiers,
    reading: { flagship: reading(tiers.flagship.F, tiers.flagship.G), small: reading(tiers.small.F, tiers.small.G), stated_on: "flagship" },
    identity, wording: identity && !identity.all_same ? "time and model version together" : "time of writing",
    instrument_check: { positive_control: "F:old_vs_placebo|small", verdict: get("F:old_vs_placebo|small").verdict, suspect: instrumentSuspect, consequence: instrumentSuspect ? "No refutation is entered from this run until a blind out-of-panel rating of a 30-instance subset agrees with the panel." : null },
    per_consumer_exploratory: perConsumer,
    claude_harm_check: perConsumer.filter((r) => r.model_id === "claude-opus-5-5"),
  };
}
