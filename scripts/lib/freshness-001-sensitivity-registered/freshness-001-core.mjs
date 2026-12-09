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
export const CEILING_USD = 30;                             // no call starts whose worst-case reservation could take the study past this
export const N_QUESTIONS = v2.N_QUESTIONS;                 // 24 per sub-study, v2's frozen lists, no new draw
export const ALPHA = v2.ALPHA;
export const AGREEMENT_GATE = v2.AGREEMENT_GATE;
export const DELTA = 0.10;                                 // a DESCRIPTIVE reference only (r4): half of Utility v2 B-flagship's
                                                           // instance effect, (72−48)/120 = 0.20. No verdict uses it.
export const BOUND_LEVEL = 0.95;                           // the reported (descriptive) one-sided upper bound on the score
// r4 (round-3 re-check, GPT-6.1 Sol, 2026-12-03): r3's confirmatory "no meaningful re-elicitation advantage" claim is
// WITHDRAWN. Its error control rested on calibration over a finite simulation grid, which does not establish a valid
// p-value over the whole composite null; a provably valid test (e.g. Hoeffding) cannot reach a verdict with 24
// questions. Every confirmatory claim is now an exact sign test, in one Holm family of eight.
export const FAMILY_SIZE = 8;
export const PROBE_GO_USD = 25;                            // the probe says GO only if the projected total is ≤ $25, so a
                                                           // halt (and an incomplete, non-confirmatory run) stays unlikely
export const STUDY_DAY = "2026-12-13";                     // earliest day the run may start (UTC); the old answers are 2026-11-13
export const OLD_ANSWERS_DATE = "2026-11-13";

// Unchanged from Utility v2 (re-exported so the harness has one import and the tests can pin the identity).
export const { CONSUMERS, JUDGE_ORDER, B_PEERS, LOW, CAPS, ANSWER_SYS, REVISE_SYS, JUDGE_SYS, MEMBER_SYSTEM,
  placeboUser, treatmentUser, judgeUser, buildRequest, parseReply, reasoningAllowance, judgesFor, peersForA, peersForB,
  parseVerdict, instanceVerdict, pairwiseAgreement, signTestUpper, binomTwoSided, holm, HaltError, seededUnit, seededShuffle } = v2;

// ── sub-studies, arms, comparisons (registration §2) ─────────────────────────────
// F (archive vs re-elicitation): v2's 24 PhilPapers questions. `old` = the 13 Nov elicited answers, byte-for-byte;
//           `new` = the same five NOMINAL model ids asked the same way on the study day. The estimand is answer-set
//           replacement under nominally matched conditions: resampling, silent provider updates and time are not
//           separated (design review, GPT-6.1 Sol, 2026-12-02, required change 1).
// G (stored vs current package): v2's 24 Atlas questions. `stored` = the stored standing-voice answers (v2 sub-study A);
//           `current` = today's five flagships asked the Atlas questions with MEMBER_SYSTEM on the study day.
export const SUBSTUDIES = {
  F: { questions: "B", treatments: ["old", "new"] },
  G: { questions: "A", treatments: ["stored", "current"] },
};
// Each comparison: [first arm, second arm]. The one-sided test asks whether the FIRST arm's revisions win.
// All four are confirmatory. The eight (comparison, tier) cells share ONE Holm family of eight exact sign tests
// (required change 7; r3's two extra bounded-advantage tests were withdrawn in r4).
// G:current_vs_stored replaces the draft's stored-vs-placebo replication: the direct, blinded package comparison
// (required change 4); stored-vs-placebo was already measured on 2026-11-13.
export const COMPARISONS = [
  { id: "F:old_vs_placebo",     substudy: "F", first: "old",     second: "placebo" },
  { id: "F:new_vs_old",         substudy: "F", first: "new",     second: "old" },
  { id: "G:current_vs_placebo", substudy: "G", first: "current", second: "placebo" },
  { id: "G:current_vs_stored",  substudy: "G", first: "current", second: "stored" },
];
export const FAMILY = COMPARISONS.flatMap((c) => ["flagship", "small"].map((t) => `${c.id}|${t}`));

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
// Worst case for one HTTP attempt (r3, replacing v2's 3-characters-per-token estimate):
// - input: the UTF-8 BYTE length of the whole JSON request body, plus INPUT_OVERHEAD_TOKENS. Every tokenizer these
//   providers use (byte-level BPE; SentencePiece with byte fallback) spends at least one byte of text per token, and
//   the JSON body contains every byte of the prompt text (escaping only adds bytes), so this bounds the prompt;
//   the overhead covers role and template tokens;
// - output: the request's own cap, plus v2's reasoning allowance where a provider does not document that reasoning is
//   counted inside the cap (xAI; DeepSeek with thinking on). For Anthropic, OpenAI and Google the cap is documented to
//   include reasoning. For xAI and DeepSeek the allowance is an ESTIMATE, not a provider-enforced limit (registration §9);
//   in Utility v2 none of their 786 calls was billed above its own cap.
// No tools, search, images, files or caching are requested, so token charges are the only charges.
export const INPUT_OVERHEAD_TOKENS = 512;
export const inputTokenBound = (body) => Buffer.byteLength(JSON.stringify(body), "utf8") + INPUT_OVERHEAD_TOKENS;
export function worstCaseUsd(member, request, isoDate) {
  const b = request.body;
  const cap = b.max_tokens ?? b.max_completion_tokens ?? b.generationConfig?.maxOutputTokens ?? 4096;
  return costUsd(member.model_id, inputTokenBound(b), cap + reasoningAllowance(member.provider, b), isoDate);
}
// v2's SpendGuard, billing at this study's prices. r3: a call billed above its own reservation halts the run at once
// (no further call starts) and is recorded in `overruns`, so the ceiling's one assumption is checked on every call.
export class SpendGuard extends v2.SpendGuard {
  constructor(opts = {}) { super({ ceilingUsd: CEILING_USD, ...opts }); this.overruns = structuredClone(opts.overruns || []); }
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
    if (usd > reserved + 1e-12) { this.overruns.push({ model_id: modelId, reserved_usd: +reserved.toFixed(6), billed_usd: +usd.toFixed(6), usage }); this.halted = true; }
    return usd;
  }
  snapshot() { return { ...super.snapshot(), overruns: this.overruns }; }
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
// expected: { model_id: resolved id recorded on 13 Nov }. Recorded and reported. It does not change F's estimand, which
// is answer-set replacement under the same NOMINAL ids either way (required change 1): a same id is not evidence of
// unchanged weights or serving.
export function identityCheck(preflightRows, expected) {
  const peers = B_PEERS.map((p) => {
    const row = preflightRows.find((r) => r.model_id === p.model_id && r.role.startsWith("peer"));
    const resolved = row?.resolved ?? null;
    const was = expected[p.model_id] ?? null;
    return { model_id: p.model_id, resolved_then: was, resolved_now: resolved, same: Boolean(resolved && was && resolved === was) };
  });
  return { peers, all_same: peers.every((p) => p.same), consequence: peers.every((p) => p.same) ? null : "At least one peer id resolves differently from 13 Nov: reported beside F's results." };
}

// ── analysis (registration §3–§4) ─────────────────────────────────────────────
// Rules inherited from Utility v2 and reproduced in the registration §3 (required change 6):
// - instance verdict: the majority of the parsed judges' `overall` votes; first and second level at the top → tie;
//   an instance needs ≥ 2 parsed judges or it is failed (failed instances are counted, never replaced);
// - question outcome within a tier: (consumers where first won) − (consumers where second won); >0 first, <0 second, 0 tied;
// - agreement: mean over judged instances of the pairwise agreement among parsed judges on `overall`.
// New here: the instance score (+1 first wins, −1 second wins, 0 tie), averaged within each question, then across
// questions; and its one-sided upper bound (t on the per-question means, df = questions − 1).
// Student t CDF (regularized incomplete beta, Lentz continued fraction) and its 0.95 quantile by bisection (r5: exact
// to 1e-10 for every df ≥ 1, replacing r2–r4's Cornish–Fisher expansion, which was poor below df = 5).
function lgamma(x) {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1; let a = c[0]; const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
function betacf(a, b, x) {
  const TINY = 1e-300; let c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < TINY) d = TINY; d = 1 / d; let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY; c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d; h *= d * c;
    aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY; c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d;
    const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break;
  }
  return h;
}
function ibeta(x, a, b) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
}
export function tCdf(t, df) {
  const tail = 0.5 * ibeta(df / (df + t * t), df / 2, 0.5);
  return t > 0 ? 1 - tail : tail;
}
export function tQuantile95(df) {
  let lo = 0, hi = 1000;
  for (let i = 0; i < 200 && hi - lo > 1e-12; i++) { const mid = (lo + hi) / 2; if (tCdf(mid, df) < 0.95) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
export function cellStats(instances, comparison, tier) {
  const inCell = instances.filter((x) => x.comparison === comparison && x.tier === tier);
  const ok = inCell.filter((x) => x.status === "ok");
  const byQ = {};
  for (const x of ok) { const q = (byQ[x.qid] ||= { a: 0, b: 0, t: 0 }); if (x.verdict === "first") q.a++; else if (x.verdict === "second") q.b++; else q.t++; }
  let firstQs = 0, secondQs = 0, tiedQs = 0;
  for (const q of Object.values(byQ)) { const d = q.a - q.b; if (d > 0) firstQs++; else if (d < 0) secondQs++; else tiedQs++; }
  const qScores = Object.values(byQ).map((q) => (q.a - q.b) / (q.a + q.b + q.t));
  const n = qScores.length;
  const score = n ? qScores.reduce((s, x) => s + x, 0) / n : null;
  const sd = n > 1 ? Math.sqrt(qScores.reduce((s, x) => s + (x - score) ** 2, 0) / (n - 1)) : null;
  // Descriptive only. One question with data: no bound (null). Zero spread: the bound equals the score.
  const upper = n > 1 ? score + tQuantile95(n - 1) * sd / Math.sqrt(n) : null;
  const agr = ok.map((x) => pairwiseAgreement(x.overalls || [])).filter((a) => a != null);
  const tally = (k) => ok.reduce((m, x) => { for (const v of x.votes || []) if (v[k]) m[v[k]] = (m[v[k]] || 0) + 1; return m; }, {});
  return {
    cell: `${comparison}|${tier}`, comparison, tier, instances: inCell.length, failed: inCell.length - ok.length,
    questions_with_data: n, firstQs, secondQs, tiedQs,
    instance_verdicts: { first: ok.filter((x) => x.verdict === "first").length, second: ok.filter((x) => x.verdict === "second").length, tie: ok.filter((x) => x.verdict === "tie").length },
    score, score_upper_95: upper,
    p_one_sided: signTestUpper(firstQs, firstQs + secondQs),
    agreement: agr.length ? agr.reduce((s, a) => s + a, 0) / agr.length : null,
    judge_votes: { overall: tally("overall"), surfaces_new: tally("surfaces_new"), calibration: tally("calibration") },
  };
}
// v2's cell rule on the Holm-adjusted p.
// r5 (round-4 re-check): v2's "Refuted" (first questions ≤ second questions) has no test behind it, so it is renamed
// NOT_SUPPORTED and is DESCRIPTIVE: it records that the first arm did not win more questions on this run, and implies
// no absence of benefit. Only "Supported" (and F's "Re-elicited answers better") is a confirmatory claim.
// r4: it needs at least one untied question (with none, 0 ≤ 0 would otherwise match). A cell with no non-failed
// instance has no agreement value and reads Indeterminate.
export const NOT_SUPPORTED = "Not supported (descriptive)";
export function v2Verdict({ firstQs, secondQs, p, agreement }) {
  if (agreement == null || agreement < AGREEMENT_GATE) return "Indeterminate";
  if (p < ALPHA) return "Supported";
  if (firstQs <= secondQs && firstQs + secondQs > 0) return NOT_SUPPORTED;
  return "Inconclusive";
}
// F:new_vs_old gets its own wording and is reported whatever the replication shows (required change 3). Its only
// confirmatory verdict is superiority (r4 withdrew the bounded "no meaningful advantage" verdict).
// Rows are read top to bottom; the first that matches wins (r3, Gemini's suggestion).
export function reElicitationVerdict(c) {
  if (c.agreement == null || c.agreement < AGREEMENT_GATE) return "Indeterminate";
  if (c.p_holm < ALPHA) return "Re-elicited answers better";
  return "Inconclusive";
}
// The registered statements (required change 5): each says only what its own comparison can show.
export function statements(cells, tier) {
  const g = (id) => cells.find((c) => c.cell === `${id}|${tier}`);
  const out = [];
  const oldP = g("F:old_vs_placebo"), nvo = g("F:new_vs_old"), curP = g("G:current_vs_placebo"), cvs = g("G:current_vs_stored");
  // r5: "Supported" means the exact sign test (Holm) found revisions with the first arm judged better on more questions
  // than chance allows: a claim about which arm wins a question, not about the mean net judged-win score.
  if (oldP.verdict === "Supported") out.push("Archived answers, 30 days old, still improved revisions over re-examination alone: revisions after reading them were judged better on significantly more questions (exact sign test, Holm). Same-day elicitation was not needed for the benefit (PhilPapers questions, these consumers).");
  else if (oldP.verdict === NOT_SUPPORTED) out.push("Archived answers, 30 days old, did not win more questions than re-examination alone on this run. This is a description, not a finding that they do not help.");
  else out.push(`Whether the archived answers still help is not settled by this run (${oldP.verdict}).`);
  if (nvo.verdict === "Re-elicited answers better") out.push("Answers re-elicited from the same nominal models improved revisions more than the archived set: revisions after reading them were judged better on significantly more questions (exact sign test, Holm). Resampling, silent provider updates and elapsed time are not separated.");
  else out.push(`Re-eliciting versus the archived answers: ${nvo.verdict}; no claim either way. Net judged-win score ${nvo.score == null ? "n/a" : nvo.score.toFixed(3)} (one-sided 95% upper bound ${nvo.score_upper_95 == null ? "n/a" : nvo.score_upper_95.toFixed(3)}; descriptive only, not a test).`);
  if (curP.verdict === "Supported") out.push("On the Atlas questions, today's flagships' answers improved revisions over re-examination alone (judged better on significantly more questions; exact sign test, Holm): the Atlas question set does not by itself prevent peer answers from helping.");
  else if (curP.verdict === NOT_SUPPORTED) out.push("On the Atlas questions, today's flagships' answers did not win more questions than re-examination alone on this run. This is a description, not a finding that they do not help, and it does not establish a question-set explanation.");
  else out.push(`Today's answers on the Atlas questions versus re-examination alone: ${curP.verdict}.`);
  if (cvs.verdict === "Supported") out.push("On the Atlas questions, replacing the stored answers with today's flagships' answers improved revisions (judged better on significantly more questions; exact sign test, Holm). Model generation, elicitation prompt and age are not separated.");
  else if (cvs.verdict === NOT_SUPPORTED) out.push("On the Atlas questions, today's flagships' answers did not win more questions than the stored answers on this run. This is a description, not a finding that they are no better.");
  else out.push(`Today's answers versus the stored answers on the Atlas questions: ${cvs.verdict}.`);
  return out;
}

// One pass of the registered rules over a set of instances: eight exact sign tests, one Holm family, then each
// cell's verdict.
export function verdictCells(instances) {
  const cells = [];
  for (const c of COMPARISONS) for (const tier of ["flagship", "small"]) cells.push(cellStats(instances, c.id, tier));
  const adj = holm(cells.map((c) => c.p_one_sided));
  cells.forEach((c, i) => { c.p_holm = adj[i]; });
  for (const c of cells) c.verdict = c.comparison === "F:new_vs_old" ? reElicitationVerdict(c) : v2Verdict({ firstQs: c.firstQs, secondQs: c.secondQs, p: c.p_holm, agreement: c.agreement });
  return cells;
}
// Failed instances (r3, proof r4): an instance with fewer than two parsed judges, or whose consumer arm failed after
// its retries, contributes nothing to question outcomes, scores or agreement as observed. Every verdict is recomputed
// with ALL failed instances imputed as wins for the first arm, then all as wins for the second (imputed instances add
// no agreement data). A verdict is confirmatory only if it is the same in both; otherwise the cell reads
// "Not confirmatory (failed instances could change it)".
// Why two extremes cover EVERY assignment (registration §3): a question's outcome is the sign of (first wins − second
// wins), monotone in each failed instance's value (second < tie < first); excluding an instance equals imputing a tie.
// The one-sided exact sign-test p falls as any question moves second → tied → first; Holm-adjusted p-values are
// non-decreasing in every raw p; agreement uses observed judges only. So under any assignment, each cell's Holm p and
// (first − second) lie between their values at the two extremes, and each verdict rule is a threshold on them.
// scripts/test-freshness-001.mjs checks this against random mixed assignments.
export const imputeFailed = (instances, side) => instances.map((x) => (x.status === "ok" ? x : { ...x, status: "ok", verdict: side, overalls: [], votes: [], imputed: true }));
export function analyse(instances, { identity = null, complete = true } = {}) {
  const cells = verdictCells(instances);
  const asFirst = verdictCells(imputeFailed(instances, "first")), asSecond = verdictCells(imputeFailed(instances, "second"));
  cells.forEach((c, i) => {
    c.verdict_if_failed_first = asFirst[i].verdict; c.verdict_if_failed_second = asSecond[i].verdict;
    if (asFirst[i].verdict !== c.verdict || asSecond[i].verdict !== c.verdict) { c.verdict_observed = c.verdict; c.verdict = "Not confirmatory (failed instances could change it)"; }
  });
  // Budget exhaustion (required change 7): an incomplete run gets no confirmatory verdict; everything is reported descriptively.
  if (!complete) for (const c of cells) { c.verdict_if_complete = c.verdict; c.verdict = "Not confirmatory (incomplete run)"; }
  // r6 (round-5 re-check): every summary is built AFTER all gates (failed instances, completeness), never before.
  const tiers = Object.fromEntries(["flagship", "small"].map((t) => [t, Object.fromEntries(COMPARISONS.map((c) => [c.id, cells.find((x) => x.cell === `${c.id}|${t}`).verdict]))]));
  const instrumentSuspect = cells.find((c) => c.cell === "F:old_vs_placebo|small").verdict !== "Supported";
  const perConsumer = [];
  for (const c of COMPARISONS) for (const m of CONSUMERS) {
    const xs = instances.filter((x) => x.comparison === c.id && x.model_id === m.model_id);
    const ok = xs.filter((x) => x.status === "ok");
    const a = ok.filter((x) => x.verdict === "first").length, b = ok.filter((x) => x.verdict === "second").length;
    perConsumer.push({ comparison: c.id, model_id: m.model_id, tier: m.tier, instances: xs.length, failed: xs.length - ok.length, first: a, second: b, tie: ok.length - a - b, p_two_sided_uncorrected: binomTwoSided(Math.max(a, b), a + b) });
  }
  return {
    cells, tiers, complete,
    statements: complete ? { flagship: statements(cells, "flagship"), small: statements(cells, "small") } : null,
    identity, f_wording: "answer-set replacement under nominally matched conditions (same model ids; resampling, silent updates and time not separated)",
    instrument_check: { positive_control: "F:old_vs_placebo|small", verdict: cells.find((c) => c.cell === "F:old_vs_placebo|small").verdict, suspect: instrumentSuspect, consequence: instrumentSuspect ? "Every estimate is still reported, but no registry claim is changed from this run." : null },
    per_consumer_exploratory: perConsumer,
    claude_harm_check: perConsumer.filter((r) => r.model_id === "claude-opus-5-5"),
  };
}
