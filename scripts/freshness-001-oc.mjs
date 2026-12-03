// FRESHNESS 001 — operating characteristics of the F:new_vs_old decision, by simulation ($0, no calls).
// Design review (GPT-6.1 Sol, 2026-12-02 and its re-check 2026-12-03) asked for executable calculations, a calibrated
// bounded-advantage test, and simulation of the complete final decision procedure.
//
//   node scripts/freshness-001-oc.mjs [--runs 20000]           the decision's error rates (registration §4)
//   node scripts/freshness-001-oc.mjs --calibrate [--runs 40000] how KAPPA (freshness-001-core.mjs) was chosen
//
// Model: for each of 24 questions a latent question effect u_q ~ Normal(0, tau) on the log-odds that the first arm
// wins a decided instance; each consumer's instance is a tie with probability `tie`, otherwise first wins with
// probability logistic(logit(p0) + u_q), where p0 is set so the expected instance score equals `s`. Judges are not
// simulated: each instance verdict is drawn directly, so judge noise is folded into these probabilities.
// The decision is the harness's own (cellStats, boundTest, reElicitationVerdict), with Holm taken at its most
// conservative for this cell (×10, the whole family), so both "better" and "no meaningful advantage" rates are lower
// bounds on declarations and the error rates are upper bounds.
import { cellStats, reElicitationVerdict, CONSUMERS, DELTA, N_QUESTIONS, KAPPA, FAMILY_SIZE, ALPHA } from "./lib/freshness-001-core.mjs";

const argv = process.argv.slice(2);
const CAL = argv.includes("--calibrate");
const RUNS = Number(argv[argv.indexOf("--runs") + 1]) || (CAL ? 40000 : 20000);
let seed = 20261213;
const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) / 4294967296); };
const randn = () => { const u = rand() || 1e-12, v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const logistic = (x) => 1 / (1 + Math.exp(-x));

function draws({ s, tau, tie, tier }, onRun) {
  const models = CONSUMERS.filter((c) => c.tier === tier);
  const pDecidedFirst = (1 + s / (1 - tie)) / 2;             // E[score] = (1 − tie)(2p − 1) = s
  const base = Math.log(pDecidedFirst / (1 - pDecidedFirst));
  for (let r = 0; r < RUNS; r++) {
    const inst = [];
    for (let q = 0; q < N_QUESTIONS; q++) {
      const pq = logistic(base + tau * randn());
      for (const m of models) {
        const v = rand() < tie ? "tie" : rand() < pq ? "first" : "second";
        inst.push({ comparison: "F:new_vs_old", qid: `Q${q}`, model_id: m.model_id, tier, status: "ok", verdict: v, overalls: [v, v, v] });
      }
    }
    onRun(cellStats(inst, "F:new_vs_old", tier));
  }
}

const TIERS = ["flagship", "small"], TAUS = [0, 0.5, 1.0, 1.5], TIES = [0.02, 0.10, 0.25];

if (CAL) {
  // At the boundary (true score = DELTA) the bounded-advantage claim is false; P(KAPPA × p_t ≤ a) must not exceed a
  // at any Holm threshold a = ALPHA/10 … ALPHA, in any configuration. To keep Monte Carlo noise from deciding it, a
  // value passes only if the simulated rate's upper 95% limit (rate + 1.96 × its standard error) is ≤ a everywhere.
  // KAPPA is the smallest grid value that passes.
  const thresholds = Array.from({ length: FAMILY_SIZE }, (_, i) => ALPHA / (FAMILY_SIZE - i));
  const grid = [1, 1.25, 1.5, 2, 2.5, 3];
  const ps = [];
  for (const tier of TIERS) for (const tau of TAUS) for (const tie of TIES) { const xs = []; draws({ s: DELTA, tau, tie, tier }, (c) => xs.push(c.p_bound_raw)); ps.push({ tier, tau, tie, xs }); }
  console.log(`Calibration at the boundary (score = ${DELTA}), ${RUNS} runs per configuration, ${ps.length} configurations; thresholds ${thresholds.map((a) => a.toFixed(4)).join(" ")}`);
  let chosen = null;
  for (const k of grid) {
    let worst = 0, where = null;
    for (const cfg of ps) for (const a of thresholds) {
      const rate = cfg.xs.filter((p) => Math.min(1, k * p) <= a).length / RUNS;
      const upper = rate + 1.96 * Math.sqrt(rate * (1 - rate) / RUNS);
      if (upper / a > worst) { worst = upper / a; where = `${cfg.tier} tau=${cfg.tau} tie=${cfg.tie} a=${a.toFixed(4)} rate=${rate.toFixed(4)} (upper ${upper.toFixed(4)})`; }
    }
    console.log(`KAPPA ${k.toFixed(2)}: worst (rate's upper 95% limit / threshold) ${worst.toFixed(3)} at ${where}`);
    if (chosen == null && worst <= 1) chosen = k;
  }
  console.log(`smallest passing KAPPA on the grid: ${chosen}; registered KAPPA: ${KAPPA}${chosen === KAPPA ? " (matches)" : " (DOES NOT MATCH)"}`);
  process.exit(0);
}

const rows = [];
for (const tier of TIERS) for (const tau of [0, 0.5, 1.0]) for (const s of [0, 0.05, 0.10, 0.20, 0.40]) {
  const counts = { "Re-elicited answers better": 0, "No meaningful re-elicitation advantage": 0, Inconclusive: 0, Indeterminate: 0 };
  draws({ s, tau, tie: 0.02, tier }, (c) => { c.p_holm = Math.min(1, FAMILY_SIZE * c.p_one_sided); c.p_bound_holm = Math.min(1, FAMILY_SIZE * c.p_bound); counts[reElicitationVerdict(c)]++; });
  rows.push({ tier, tau, tie: 0.02, true_score: s, ...Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, +(v / RUNS).toFixed(3)])) });
}
console.log(`F:new_vs_old decision, ${RUNS} simulated runs per row; DELTA = ${DELTA}; KAPPA = ${KAPPA}; Holm at ×${FAMILY_SIZE}; instance tie rate 0.02 (Utility v2: 1 tie in 359 B-flagship votes).`);
console.log("tier      tau  true s | better  no-meaningful-adv  inconclusive");
for (const r of rows) console.log(`${r.tier.padEnd(9)} ${r.tau.toFixed(1)}  ${r.true_score.toFixed(2).padStart(5)}  | ${r["Re-elicited answers better"].toFixed(3)}   ${r["No meaningful re-elicitation advantage"].toFixed(3)}              ${r.Inconclusive.toFixed(3)}`);
if (argv.includes("--json")) console.log(JSON.stringify(rows));
