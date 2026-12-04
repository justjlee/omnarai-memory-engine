// FRESHNESS 001 — how often the F:new_vs_old sign test would reject at p × 8 < 0.05, by simulation ($0, no calls).
// A POWER description only (r4; labels r5). Error control does not come from this simulation: every confirmatory claim is an
// exact one-sided sign test, and Holm controls the familywise error of the eight at 0.05 whatever the dependence
// between cells (registration §3). r3's simulation-calibrated "no meaningful advantage" test was withdrawn in r4.
//
//   node scripts/freshness-001-oc.mjs [--runs 20000] [--json]
//
// Model: for each of 24 questions a latent question effect u_q ~ Normal(0, tau) on the log-odds that the first arm
// wins a decided instance; each consumer's instance is a tie with probability `tie`, otherwise first wins with
// probability logistic(base + u_q). r6: `base` is solved numerically so that the MARGINAL expected instance score,
// (1 − tie) · (2 · E[logistic(base + tau·Z)] − 1), equals the labelled score `s` for every tau (r2–r5 set it only for
// tau = 0, so their tau > 0 rows were mislabelled). Judges are not simulated: each instance verdict is drawn directly,
// so judge noise is folded into these probabilities.
// What this estimates (r5; wording r6): the probability that this one cell's Bonferroni-adjusted sign test rejects
// (p × 8 < 0.05), under this model. Holm is never stricter than Bonferroni, so the TRUE Bonferroni rejection
// probability is a lower bound on the cell's true Holm rejection probability under the same model. The printed
// figures are Monte Carlo ESTIMATES of the Bonferroni probability, each with its 95% simulation half-width; an estimate
// is not itself a bound. Nothing here bounds the full "Re-elicited answers better" verdict, which also needs the
// agreement gate, the failed-instance check and a complete run (registration §3–§4).
import { cellStats, CONSUMERS, N_QUESTIONS, FAMILY_SIZE } from "./lib/freshness-001-core.mjs";

const argv = process.argv.slice(2);
const RUNS = Number(argv[argv.indexOf("--runs") + 1]) || 20000;
let seed = 20261213;
const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) / 4294967296); };
const randn = () => { const u = rand() || 1e-12, v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const logistic = (x) => 1 / (1 + Math.exp(-x));
// E[logistic(base + tau·Z)], Z ~ Normal(0, 1), by the trapezoid rule on [−10, 10] (error far below 1e-9 here).
function meanLogistic(base, tau) {
  if (tau === 0) return logistic(base);
  const N = 4000, a = -10, h = 20 / N; let sum = 0;
  for (let i = 0; i <= N; i++) { const z = a + i * h, w = (i === 0 || i === N ? 0.5 : 1) * Math.exp(-z * z / 2); sum += w * logistic(base + tau * z); }
  return sum * h / Math.sqrt(2 * Math.PI);
}
// Solve for base so that (1 − tie)(2 · E[logistic(base + tau·Z)] − 1) = s.
export function solveBase(s, tau, tie) {
  const target = (1 + s / (1 - tie)) / 2;
  let lo = -20, hi = 20;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (meanLogistic(mid, tau) < target) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
const marginalScore = (base, tau, tie) => (1 - tie) * (2 * meanLogistic(base, tau) - 1);

function simulate({ s, tau, tie, tier }) {
  const models = CONSUMERS.filter((c) => c.tier === tier);
  const base = solveBase(s, tau, tie);                       // marginal E[score] = s (r6)
  let better = 0;
  for (let r = 0; r < RUNS; r++) {
    const inst = [];
    for (let q = 0; q < N_QUESTIONS; q++) {
      const pq = logistic(base + tau * randn());
      for (const m of models) {
        const v = rand() < tie ? "tie" : rand() < pq ? "first" : "second";
        inst.push({ comparison: "F:new_vs_old", qid: `Q${q}`, model_id: m.model_id, tier, status: "ok", verdict: v, overalls: [v, v, v] });
      }
    }
    const c = cellStats(inst, "F:new_vs_old", tier);
    c.p_holm = Math.min(1, FAMILY_SIZE * c.p_one_sided);
    if (c.p_holm < 0.05) better++;
  }
  return +(better / RUNS).toFixed(3);
}

const rows = [];
const half = (p) => 1.96 * Math.sqrt(p * (1 - p) / RUNS);
for (const tier of ["flagship", "small"]) for (const tau of [0, 0.5, 1.0]) for (const s of [0, 0.10, 0.20, 0.40]) { const p = simulate({ s, tau, tie: 0.02, tier }); const resid = marginalScore(solveBase(s, tau, 0.02), tau, 0.02) - s; rows.push({ tier, tau, tie: 0.02, true_score: s, calibration_residual: resid, reject: p, mc_half_width_95: +half(p).toFixed(4) }); }
// The largest calibration residual, computed BEFORE any rounding (round-6 suggestion, GPT-6.1 Sol).
const worstLabel = Math.max(...rows.map((r) => Math.abs(r.calibration_residual)));
console.log(`F:new_vs_old: Monte Carlo ESTIMATES of P(sign-test p × ${FAMILY_SIZE} < 0.05), ${RUNS} simulated runs per row (± 95% simulation half-width), instance tie rate 0.02 (Utility v2: 1 tie in 359 B-flagship votes). "s" is the marginal expected instance score (largest unrounded calibration residual ${worstLabel.toExponential(2)}, numerical). The true Bonferroni probability is a lower bound on the cell's Holm rejection probability under this model; these estimates are not bounds, and nothing here bounds the full verdict.`);
console.log("tier      tau | s=0.00          s=0.10          s=0.20          s=0.40");
for (const tier of ["flagship", "small"]) for (const tau of [0, 0.5, 1.0]) console.log(`${tier.padEnd(9)} ${tau.toFixed(1)} | ${rows.filter((r) => r.tier === tier && r.tau === tau).map((r) => `${r.reject.toFixed(3)} ±${r.mc_half_width_95.toFixed(3)}`.padEnd(14)).join("  ")}`);
if (argv.includes("--json")) console.log(JSON.stringify(rows));
