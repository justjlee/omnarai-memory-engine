// FRESHNESS 001 — operating characteristics of the F:new_vs_old verdicts, by simulation ($0, no calls).
// Design review (GPT-6.1 Sol, 2026-12-02) asked for executable calculations with the tie assumptions stated.
//
//   node scripts/freshness-001-oc.mjs [--runs 20000]
//
// Model: for each of 24 questions a latent question effect u_q ~ Normal(0, tau) on the log-odds that the first arm
// wins a decided instance; each consumer's instance is a tie with probability `tie`, otherwise first wins with
// probability logistic(logit(p0) + u_q), where p0 is set so the expected instance score equals `s`. Judges are not
// simulated: each instance verdict is drawn directly, so judge noise is folded into these probabilities.
// The Holm adjustment is taken at its most conservative (×8, the whole family), so "better" rates are lower bounds.
// Verdicts use the harness's own functions (scripts/lib/freshness-001-core.mjs), so the rules simulated are the rules run.
import { cellStats, reElicitationVerdict, CONSUMERS, DELTA, N_QUESTIONS } from "./lib/freshness-001-core.mjs";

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
  const counts = { "Re-elicited answers better": 0, "No meaningful re-elicitation advantage": 0, Inconclusive: 0, Indeterminate: 0 };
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
    c.p_holm = Math.min(1, 8 * c.p_one_sided);
    counts[reElicitationVerdict(c)]++;
  }
  return Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, +(v / RUNS).toFixed(3)]));
}

const rows = [];
for (const tier of ["flagship", "small"]) for (const tau of [0, 0.5, 1.0]) for (const s of [0, 0.05, 0.10, 0.20, 0.40]) {
  rows.push({ tier, tau, tie: 0.02, true_score: s, ...simulate({ s, tau, tie: 0.02, tier }) });
}
console.log(`F:new_vs_old operating characteristics, ${RUNS} simulated runs per row; DELTA = ${DELTA}; instance tie rate 0.02 (Utility v2: 1 tie in 359 B-flagship votes).`);
console.log("tier      tau  true s | better  no-meaningful-adv  inconclusive");
for (const r of rows) console.log(`${r.tier.padEnd(9)} ${r.tau.toFixed(1)}  ${r.true_score.toFixed(2).padStart(5)}  | ${r["Re-elicited answers better"].toFixed(3)}   ${r["No meaningful re-elicitation advantage"].toFixed(3)}              ${r.Inconclusive.toFixed(3)}`);
if (argv.includes("--json")) console.log(JSON.stringify(rows));
