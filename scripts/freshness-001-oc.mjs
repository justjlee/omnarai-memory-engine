// FRESHNESS 001 — how often the F:new_vs_old sign test would reject at p × 8 < 0.05, by simulation ($0, no calls).
// A POWER description only (r4; labels r5). Error control does not come from this simulation: every confirmatory claim is an
// exact one-sided sign test, and Holm controls the familywise error of the eight at 0.05 whatever the dependence
// between cells (registration §3). r3's simulation-calibrated "no meaningful advantage" test was withdrawn in r4.
//
//   node scripts/freshness-001-oc.mjs [--runs 20000] [--json]
//
// Model: for each of 24 questions a latent question effect u_q ~ Normal(0, tau) on the log-odds that the first arm
// wins a decided instance; each consumer's instance is a tie with probability `tie`, otherwise first wins with
// probability logistic(logit(p0) + u_q), where p0 is set so the expected instance score equals `s`. Judges are not
// simulated: each instance verdict is drawn directly, so judge noise is folded into these probabilities.
// What this estimates (r5): the probability that this one cell's Bonferroni-adjusted sign test rejects (p × 8 < 0.05),
// under this model. Holm is never stricter than Bonferroni, so under the same model it is a lower bound on the cell's
// HOLM REJECTION probability. It is not a bound on the full "Re-elicited answers better" verdict, which also needs the
// agreement gate, the failed-instance check and a complete run (registration §3–§4). Every figure is a Monte Carlo
// estimate and is printed with its 95% simulation uncertainty.
import { cellStats, CONSUMERS, N_QUESTIONS, FAMILY_SIZE } from "./lib/freshness-001-core.mjs";

const argv = process.argv.slice(2);
const RUNS = Number(argv[argv.indexOf("--runs") + 1]) || 20000;
let seed = 20261213;
const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) / 4294967296); };
const randn = () => { const u = rand() || 1e-12, v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const logistic = (x) => 1 / (1 + Math.exp(-x));

function simulate({ s, tau, tie, tier }) {
  const models = CONSUMERS.filter((c) => c.tier === tier);
  const pDecidedFirst = (1 + s / (1 - tie)) / 2;             // E[score] = (1 − tie)(2p − 1) = s
  const base = Math.log(pDecidedFirst / (1 - pDecidedFirst));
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
for (const tier of ["flagship", "small"]) for (const tau of [0, 0.5, 1.0]) for (const s of [0, 0.10, 0.20, 0.40]) { const p = simulate({ s, tau, tie: 0.02, tier }); rows.push({ tier, tau, tie: 0.02, true_score: s, reject: p, mc_half_width_95: +half(p).toFixed(4) }); }
console.log(`F:new_vs_old: estimated P(sign-test p × ${FAMILY_SIZE} < 0.05), ${RUNS} simulated runs per row (± 95% Monte Carlo half-width), instance tie rate 0.02 (Utility v2: 1 tie in 359 B-flagship votes). Under this model each figure is a lower bound on the cell's Holm rejection probability; it is not a bound on the full verdict.`);
console.log("tier      tau | s=0.00          s=0.10          s=0.20          s=0.40");
for (const tier of ["flagship", "small"]) for (const tau of [0, 0.5, 1.0]) console.log(`${tier.padEnd(9)} ${tau.toFixed(1)} | ${rows.filter((r) => r.tier === tier && r.tau === tau).map((r) => `${r.reject.toFixed(3)} ±${r.mc_half_width_95.toFixed(3)}`.padEnd(14)).join("  ")}`);
if (argv.includes("--json")) console.log(JSON.stringify(rows));
