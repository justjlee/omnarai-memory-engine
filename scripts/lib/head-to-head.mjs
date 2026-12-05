// Head-to-head scoring of two committed forecasts on new observations (DRAFT rules, 2026-12-01; field handoff
// 03_EXPERIMENTS.md §1). PURE: no I/O, no clock, no model call. Nothing here has been registered or run on new data.
//
// crux-check/1.0 asks whether ONE forecast clears a threshold against keeping each model's baseline. It cannot choose
// between two forecasts that both clear it: on the two November runs the registered forecast and a uniform rule both
// score 9 of 10. This module asks the other question, on the cells where the two forecasts DISAGREE, and only there:
//   • which forecast predicted more of those cells' majorities (each cell's decision is the registered rule's majority);
//   • a split, an exact tie, a cell that is UNCLEAR, and "no disagreeing cell" are first-class outcomes, never dropped;
//   • every unclear cell is carried as a bound: the outcome if it had gone to one side, and to the other;
//   • a forecast whose commitment was made after the first observation is labelled retrospective, whatever it claims.
// For generalization across scenarios (several held-out scenarios, grouped into families), the unit is the scenario and
// inference is clustered by family: repeated calls in one cell give its majority, never independent samples.
import { createHash } from "node:crypto";

export const HEAD_TO_HEAD_VERSION = "head-to-head/0.1-draft";
const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}` : JSON.stringify(v));
export const sha256 = (s) => createHash("sha256").update(s).digest("hex");

/** The commitment a forecast is registered under: the hash of its canonical prediction table. */
export const commitmentOf = (table) => sha256(canonical(table));

/**
 * Timing, from the commitments themselves. A forecast is prospective only if its table hashes to the committed value and
 * its commitment predates the first observation. Anything else is retrospective, with the reason.
 */
export function timing(forecast, firstObservationAt) {
  if (!forecast?.commitment || forecast.commitment.sha256 !== commitmentOf(forecast.table)) return { label: "retrospective", reason: "no commitment matching its table" };
  if (!firstObservationAt || !forecast.commitment.at || !(forecast.commitment.at < firstObservationAt)) return { label: "retrospective", reason: "committed at or after the first observation" };
  return { label: "prospective", reason: `committed ${forecast.commitment.at}, before the first observation ${firstObservationAt}` };
}

/**
 * One scenario. rule: { models, arms, decisions, unclear, majority(votes) }. cells: {model: {arm: [votes]}}.
 * Returns the cells where the forecasts disagree, each forecast's hits there, unclear cells, bounds and an outcome.
 */
export function scoreScenario({ original, rival, cells, rule }) {
  const disagree = [];
  let fitO = 0, fitR = 0, fitN = 0;
  for (const m of rule.models) for (const a of rule.arms) {
    const o = original[m]?.[a], r = rival[m]?.[a];
    const votes = cells?.[m]?.[a];
    const observed = Array.isArray(votes) && votes.length ? rule.majority(votes) : null; // null = not observed (missing)
    if (observed && observed !== rule.unclear) { fitN += 1; fitO += Number(o === observed); fitR += Number(r === observed); }
    if (o !== r) disagree.push({ model: m, arm: a, original: o, rival: r, observed });
  }
  const clear = disagree.filter((c) => c.observed && c.observed !== rule.unclear);
  const unclear = disagree.filter((c) => c.observed === rule.unclear).length;
  const missing = disagree.filter((c) => c.observed === null).length;
  const o = clear.filter((c) => c.observed === c.original).length;
  const r = clear.filter((c) => c.observed === c.rival).length;
  // A clear cell matching neither forecast (possible only with more than two decisions) counts for neither.
  const open = unclear + missing;
  const bounds = { diff_low: o - (r + open), diff_high: (o + open) - r }; // original − rival, every open cell to one side
  let outcome;
  if (!disagree.length) outcome = "cannot-distinguish";
  else if (open && bounds.diff_low <= 0 && bounds.diff_high >= 0) outcome = "limited-by-unclear";
  else if (o > r) outcome = "original-favoured";
  else if (r > o) outcome = "rival-favoured";
  else outcome = clear.length >= 2 && o > 0 ? "split" : "tie";
  return { disagreeing_cells: disagree, original_hits: o, rival_hits: r, unclear, missing, of: disagree.length, bounds, outcome, full_panel: { original: fitO, rival: fitR, of: fitN } };
}

// Seeded PRNG (mulberry32), so every resample and permutation is reproducible from the registered seed.
function rng(seed) {
  let t = seed >>> 0;
  return () => { t = (t + 0x6D2B79F5) >>> 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Many held-out scenarios, grouped into families. The estimand is the mean over families of the mean per-scenario
 * difference (original hits − rival hits) on disagreeing cells, divided by those cells' count (so each scenario weighs 1).
 * Unclear and missing cells are open: the primary uses clear cells only; the bounds resolve every open cell against, then
 * for, the original. Verdicts need at least plan.min_families and compare the interval with plan.margin (the smallest
 * difference worth acting on, fixed before any data): equivalent, original-better, rival-better, or inconclusive.
 */
export function analyse({ original, rival, scenarios, rule, plan }) {
  const { min_families = 10, margin = 0.2, resamples = 2000, seed = 11, alpha = 0.05 } = plan || {};
  const per = scenarios.map((s) => ({ id: s.id, family: s.family, ...scoreScenario({ original: s.original || original, rival: s.rival || rival, cells: s.cells, rule }) }));
  const scorable = per.filter((p) => p.of > 0);
  const d = (p, how) => {
    const open = p.unclear + p.missing;
    if (how === "low") return (p.original_hits - p.rival_hits - open) / p.of;
    if (how === "high") return (p.original_hits - p.rival_hits + open) / p.of;
    const clearN = p.of - open;
    return clearN ? (p.original_hits - p.rival_hits) / clearN : null;
  };
  const families = [...new Set(scorable.map((p) => p.family))].sort();
  const famMean = (how) => families.map((f) => { const xs = scorable.filter((p) => p.family === f).map((p) => d(p, how)).filter((x) => x !== null); return xs.length ? mean(xs) : null; }).filter((x) => x !== null);
  const point = famMean("primary");
  const est = point.length ? mean(point) : null;
  // Family-cluster percentile bootstrap and a sign-flip randomization test on family means, both seeded.
  let ci = null, p = null;
  if (point.length >= 2) {
    const R = rng(seed);
    const boots = Array.from({ length: resamples }, () => mean(Array.from({ length: point.length }, () => point[Math.floor(R() * point.length)]))).sort((a, b) => a - b);
    ci = [boots[Math.floor((alpha / 2) * resamples)], boots[Math.min(resamples - 1, Math.ceil((1 - alpha / 2) * resamples) - 1)]];
    const obs = Math.abs(mean(point));
    const n = point.length;
    if (n <= 16) { // exact: every sign pattern
      let ge = 0;
      for (let mask = 0; mask < 1 << n; mask++) if (Math.abs(mean(point.map((x, i) => ((mask >> i) & 1 ? -x : x)))) >= obs - 1e-12) ge += 1;
      p = ge / (1 << n);
    } else {
      const R2 = rng(seed + 1);
      let ge = 0;
      for (let k = 0; k < resamples; k++) if (Math.abs(mean(point.map((x) => (R2() < 0.5 ? -x : x)))) >= obs - 1e-12) ge += 1;
      p = (ge + 1) / (resamples + 1);
    }
  }
  let verdict;
  if (!scorable.length) verdict = "cannot-distinguish";
  else if (point.length < min_families) verdict = "descriptive";
  else if (ci[0] > -margin && ci[1] < margin) verdict = "equivalent";
  else if (ci[0] > 0 && p < alpha) verdict = "original-better";
  else if (ci[1] < 0 && p < alpha) verdict = "rival-better";
  else verdict = "inconclusive";
  const tally = (k) => per.filter((x) => x.outcome === k).length;
  return {
    rules_version: HEAD_TO_HEAD_VERSION,
    scenarios: per,
    counts: { scenarios: per.length, scorable: scorable.length, families: families.length, by_outcome: Object.fromEntries(["original-favoured", "rival-favoured", "tie", "split", "limited-by-unclear", "cannot-distinguish"].map((k) => [k, tally(k)])), open_cells: per.reduce((n, x) => n + x.unclear + x.missing, 0) },
    estimate: est, interval: ci, p_value: p,
    bounds: { low: famMean("low").length ? mean(famMean("low")) : null, high: famMean("high").length ? mean(famMean("high")) : null },
    verdict,
    plan: { min_families, margin, resamples, seed, alpha },
    reading: verdict === "descriptive" ? `fewer than ${min_families} families: report every scenario and the bounds; no verdict` : null,
  };
}
