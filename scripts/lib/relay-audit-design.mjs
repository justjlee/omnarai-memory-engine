// Relay audit: the registration format, the assignment list, the budget rule, the verdict rule and the power sheet.
// DRAFT, NOT REGISTERED (DL-0072). Pure: no file, network, clock or Math.random.
//
// The curator's choices this file implements (research/open-work/drafts/relay-audit-rule-systems-TERMS.md):
//   D2 A  the relay is compared with the better of its two members working alone
//   D3 A  a same-family relay is a secondary control arm (reported, never part of the verdict)
//   D6 A  the token budget is picked from a registered ladder by a rule on the practice module, as phase 1 of the run
//   D5    one ceiling in dollars (at most $25, DL-0073); the power sheet says what the design can detect before T is fixed
// Nothing here has a default for a registered value (verifier contract V7): a missing value is an error.
import { canonical, sha256, seededRandom } from "./relay-audit-core.mjs";

export const REGISTRATION_SCHEMA = "omnarai-relay-audit-registration/0.1";
// The problem's dollar ceiling. $15 in the suggestion; raised to $25 by the curator on 2026-12-09 (DL-0073) after the
// power sheet below showed the $15 design would mostly return INCONCLUSIVE. A registration may set less, never more.
export const CEILING_USD_MAX = 25;
export const HALT_REASONS = Object.freeze(["no-usable-budget", "ceiling-reached", "incomplete-after-retries"]);
export const VERDICTS = Object.freeze(["WIN", "NO WIN", "INCONCLUSIVE"]);
const HEX64 = /^[0-9a-f]{64}$/, HEX40 = /^[0-9a-f]{40}$/, SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const REG_KEYS = ["schema", "run_id", "test_only", "registered_at", "subject", "harness_commit", "manifest_sha256", "modules", "practice", "panel", "models", "control_arm", "repeats", "K", "budget_ladder", "budget_band", "candidate_cap", "handoff_cap_chars", "seed", "threshold_faults", "alpha", "ceiling_usd", "retry_limit", "timeout_ms", "assignment_sha256"];
const MODULE_KEYS = ["module_id", "reference_sha256", "delivered_sha256", "key_sha256", "schema_sha256", "spec_sha256"];
const posInt = (v) => Number.isSafeInteger(v) && v >= 1;
const onlyKeys = (e, o, keys, at) => { for (const k of Object.keys(o)) if (!keys.includes(k)) e.push(`${at}: unknown field "${k}"`); for (const k of keys) if (!Object.hasOwn(o, k)) e.push(`${at}: missing field "${k}"`); };

function modulePins(e, m, at) {
  if (!m || typeof m !== "object" || Array.isArray(m)) { e.push(`${at} must be an object`); return; }
  onlyKeys(e, m, MODULE_KEYS, at);
  if (!SLUG.test(m.module_id || "")) e.push(`${at}.module_id must be a slug`);
  for (const k of MODULE_KEYS.slice(1)) if (!HEX64.test(m[k] || "")) e.push(`${at}.${k} must be a sha256`);
}

/** Problems with a registration, except its assignment hash (checked by registrationProblems below). */
function shapeProblems(r) {
  const e = [];
  if (!r || typeof r !== "object" || Array.isArray(r)) return ["registration must be an object"];
  onlyKeys(e, r, REG_KEYS, "registration");
  if (e.length) return e;
  if (r.schema !== REGISTRATION_SCHEMA) e.push(`schema must be ${REGISTRATION_SCHEMA}`);
  if (!SLUG.test(r.run_id || "")) e.push("run_id must be a slug");
  if (typeof r.test_only !== "boolean") e.push("test_only must be true or false");
  if (!ISO.test(r.registered_at || "")) e.push("registered_at must be an ISO-8601 UTC time");
  const s = r.subject;
  if (!s || !/^OMN-WE-\d{13}-[0-9a-f]{8}$/.test(s.claim_event_id || "") || !/^OMN-FP-\d{13}-[0-9a-f]{8}$/.test(s.footprint_id || "") || !HEX64.test(s.content_sha256 || "") || Object.keys(s).length !== 3) e.push("subject must be exactly { claim_event_id, footprint_id, content_sha256 }");
  if (!HEX40.test(r.harness_commit || "")) e.push("harness_commit must be a full 40-character commit hash");
  if (!HEX64.test(r.manifest_sha256 || "")) e.push("manifest_sha256 must be a sha256");
  if (!Array.isArray(r.modules) || !r.modules.length) e.push("modules must be a non-empty list");
  else {
    r.modules.forEach((m, j) => modulePins(e, m, `modules[${j}]`));
    if (new Set(r.modules.map((m) => m && m.module_id)).size !== r.modules.length) e.push("modules: module_id repeated");
    if (r.test_only === false && r.modules.length !== 3) e.push("a real run registers exactly three modules");
  }
  modulePins(e, r.practice, "practice");
  if (Array.isArray(r.modules) && r.practice && r.modules.some((m) => m && m.module_id === r.practice.module_id)) e.push("the practice module may not be one of the scored modules");
  if (!Array.isArray(r.panel) || r.panel.length < 2 || !r.panel.every((f) => SLUG.test(f || "")) || new Set(r.panel).size !== r.panel.length) e.push("panel must list at least two distinct family slugs");
  else if (!r.models || typeof r.models !== "object" || Object.keys(r.models).sort().join() !== [...r.panel].sort().join() || !Object.values(r.models).every((m) => typeof m === "string" && m.trim())) e.push("models must name exactly one model for each family on the panel");
  if (typeof r.control_arm !== "boolean") e.push("control_arm must be true or false");
  for (const k of ["repeats", "K", "candidate_cap", "handoff_cap_chars", "timeout_ms"]) if (!posInt(r[k])) e.push(`${k} must be a positive integer`);
  if (!Number.isSafeInteger(r.retry_limit) || r.retry_limit < 0) e.push("retry_limit must be an integer ≥ 0");
  if (!Array.isArray(r.budget_ladder) || !r.budget_ladder.length || !r.budget_ladder.every(posInt) || r.budget_ladder.some((b, j) => j > 0 && b <= r.budget_ladder[j - 1])) e.push("budget_ladder must be a strictly rising list of token counts");
  const b = r.budget_band;
  if (!b || typeof b.low !== "number" || typeof b.high !== "number" || !(b.low > 0 && b.low < b.high && b.high < 1) || Object.keys(b).length !== 2) e.push("budget_band must be { low, high } with 0 < low < high < 1");
  if (typeof r.seed !== "string" || !r.seed) e.push("seed must be non-empty text");
  if (typeof r.threshold_faults !== "number" || !(r.threshold_faults > 0) || Math.abs(r.threshold_faults * 1000 - Math.round(r.threshold_faults * 1000)) > 1e-9) e.push("threshold_faults (T) must be a positive number with at most three decimals");
  if (typeof r.alpha !== "number" || !(r.alpha > 0 && r.alpha <= 0.1)) e.push("alpha must be a number in (0, 0.1]");
  if (typeof r.ceiling_usd !== "number" || !(r.ceiling_usd > 0 && r.ceiling_usd <= CEILING_USD_MAX)) e.push(`ceiling_usd must be a number in (0, ${CEILING_USD_MAX}] (the problem's ceiling is $${CEILING_USD_MAX}; DL-0073)`);
  if (!HEX64.test(r.assignment_sha256 || "")) e.push("assignment_sha256 must be a sha256");
  return e;
}

/** The assignment list a registration implies. Phase 1 (practice) first, in ladder order; then every scored arm run
 *  in an order shuffled by the registered seed. Ids are stable text, so two builders agree byte for byte. */
export function buildAssignment(r) {
  const practice = r.budget_ladder.flatMap((budget) => r.panel.map((f) => ({ id: `${r.practice.module_id}|b${budget}|single|${f}`, phase: 1, module_id: r.practice.module_id, budget, arm: "single", families: [f] })));
  const main = [];
  for (const m of r.modules) for (let rep = 1; rep <= r.repeats; rep++) {
    for (const f of r.panel) main.push({ arm: "single", families: [f] });
    for (const a of r.panel) for (const b2 of r.panel) if (a !== b2) main.push({ arm: "relay", families: [a, b2] });
    if (r.control_arm) for (const f of r.panel) main.push({ arm: "same", families: [f, f] });
    for (const x of main) if (!x.id) Object.assign(x, { id: `${m.module_id}|r${rep}|${x.arm}|${x.families.join(">")}`, phase: 2, module_id: m.module_id, repeat: rep });
  }
  const ordered = seededRandom(`${r.seed}|assignment`).shuffle(main).map(({ id, phase, module_id, repeat, arm, families }) => ({ id, phase, module_id, repeat, arm, families }));
  return { practice, main: ordered, sha256: sha256(canonical({ practice, main: ordered })) };
}

/** Every problem with a registration, including whether its assignment hash is the one its own values imply (V3). */
export function registrationProblems(r) {
  const e = shapeProblems(r);
  if (e.length) return e;
  if (buildAssignment(r).sha256 !== r.assignment_sha256) e.push("assignment_sha256 is not the hash of the assignment list these values imply");
  return e;
}

// ---------------------------------------------------------------- D6 A: the budget rule (phase 1)
/** Walk the ladder upward on the practice module. At each budget the share is the mean, over the panel's single arm
 *  runs, of faults credited divided by K_practice. A rung where any practice session was cut off by the token cap is
 *  too hard whatever its share (a budget that truncates in practice would truncate in the scored run). Too easy
 *  (share > high) at any step: halt. In the band: that budget is selected. Too hard: try the next. Ladder exhausted:
 *  halt. `stateOf(id)` returns, for a practice arm run id: { score } (complete; recomputed by re-execution),
 *  { truncated: true }, or undefined when that arm run has not finished (not run yet, or failed).
 *  Returns { selected, halt, steps, needed, pending } where `needed` lists the phase-1 ids the rule required. */
export function selectBudget({ registration: r, practiceK, stateOf }) {
  if (!posInt(practiceK)) throw new Error("selectBudget: practiceK is required");
  if (typeof stateOf !== "function") throw new Error("selectBudget: stateOf(id) is required");
  const steps = [], needed = [];
  for (const budget of r.budget_ladder) {
    const ids = r.panel.map((f) => `${r.practice.module_id}|b${budget}|single|${f}`);
    needed.push(...ids);
    const states = ids.map(stateOf);
    if (states.some((x) => !x || !(x.truncated === true || (Number.isSafeInteger(x.score) && x.score >= 0 && x.score <= practiceK)))) return { selected: null, halt: null, steps, needed, pending: budget };
    const truncated = states.filter((x) => x.truncated === true).length;
    const share = states.reduce((a, x) => a + (x.truncated === true ? 0 : x.score), 0) / (practiceK * ids.length);
    const where = truncated ? "too-hard" : share > r.budget_band.high ? "too-easy" : share >= r.budget_band.low ? "in-band" : "too-hard";
    steps.push({ budget, share, truncated, where });
    if (where === "in-band") return { selected: budget, halt: null, steps, needed };
    if (where === "too-easy") return { selected: null, halt: "no-usable-budget", steps, needed };
  }
  return { selected: null, halt: "no-usable-budget", steps, needed };
}

// ---------------------------------------------------------------- D2 A, D3 A: the verdict rule
/** Exact one-sided sign-flip test on integer block statistics: the share of the 2^B sign patterns whose sum is at
 *  least the observed sum. Exact (no sampling) for up to 20 blocks; more must register a different rule. */
export function signFlipP(values) {
  if (!values.length || values.length > 20 || !values.every(Number.isSafeInteger)) throw new Error("signFlipP: 1 to 20 integer block statistics are required");
  const observed = values.reduce((a, b2) => a + b2, 0);
  let atLeast = 0;
  const total = 2 ** values.length;
  for (let mask = 0; mask < total; mask++) { let s = 0; for (let j = 0; j < values.length; j++) s += (mask >> j) & 1 ? -values[j] : values[j]; if (s >= observed) atLeast++; }
  return atLeast / total;
}

/** The registered verdict. `scoreOf(id)` returns an arm run's recomputed score (an integer) or null if that arm run
 *  is incomplete. A block is one module and repeat. Within a block, each relay run is compared with the single run of
 *  the better of its two members (better = higher mean single score over the whole run; a tie goes to the family
 *  listed first on the panel). The block statistic is the sum of those differences; it is an integer.
 *    WIN           the mean difference per relay run is at least T, and the sign-flip test of "no advantage" gives
 *                  p ≤ alpha
 *    NO WIN        the mean difference is below T, and the sign-flip test of "the advantage is at least T" gives
 *                  p ≤ alpha (this is the upper end of the one-sided interval falling below T)
 *    INCONCLUSIVE  anything else, or any assigned arm run incomplete, or the run halted
 *  The same-family control is reported beside the verdict and never changes it. */
export function verdict({ registration: r, scoreOf, halted }) {
  const { main } = buildAssignment(r);
  const scores = new Map(main.map((a) => [a.id, scoreOf(a.id)]));
  const incomplete = main.filter((a) => !Number.isSafeInteger(scores.get(a.id))).map((a) => a.id);
  if (halted) return { verdict: "INCONCLUSIVE", reason: `the run halted: ${halted}`, incomplete };
  if (incomplete.length) return { verdict: "INCONCLUSIVE", reason: `${incomplete.length} assigned arm run(s) incomplete`, incomplete };
  for (const [id, s] of scores) if (s < 0 || s > r.K) throw new Error(`verdict: score ${s} for ${id} is outside 0..K`);
  const singles = main.filter((a) => a.arm === "single");
  const singleMean = Object.fromEntries(r.panel.map((f) => { const mine = singles.filter((a) => a.families[0] === f); return [f, mine.reduce((t, a) => t + scores.get(a.id), 0) / mine.length]; }));
  const better = (a, b2) => (singleMean[b2] > singleMean[a] ? b2 : singleMean[a] > singleMean[b2] ? a : r.panel.indexOf(a) <= r.panel.indexOf(b2) ? a : b2);
  const blocks = [];
  for (const m of r.modules) for (let rep = 1; rep <= r.repeats; rep++) {
    const at = (arm, fams) => scores.get(`${m.module_id}|r${rep}|${arm}|${fams.join(">")}`);
    const relays = main.filter((a) => a.arm === "relay" && a.module_id === m.module_id && a.repeat === rep);
    const sum = relays.reduce((t, a) => t + at("relay", a.families) - at("single", [better(a.families[0], a.families[1])]), 0);
    const same = r.control_arm ? r.panel.reduce((t, f) => t + at("same", [f, f]) - at("single", [f]), 0) : null;
    blocks.push({ module_id: m.module_id, repeat: rep, relays: relays.length, sum, same_minus_single_sum: same });
  }
  const n = blocks[0].relays, T1000 = Math.round(r.threshold_faults * 1000);
  const sums = blocks.map((b2) => b2.sum);
  const mean = sums.reduce((a, b2) => a + b2, 0) / (n * blocks.length);
  const pAdvantage = signFlipP(sums);                                  // null: no advantage
  const shifted = sums.map((s) => n * T1000 - s * 1000);               // null: the advantage is at least T
  const pBelowT = signFlipP(shifted);
  const v = mean >= r.threshold_faults && pAdvantage <= r.alpha ? "WIN" : mean < r.threshold_faults && pBelowT <= r.alpha ? "NO WIN" : "INCONCLUSIVE";
  return {
    verdict: v, reason: v === "WIN" ? "mean difference ≥ T and p ≤ alpha" : v === "NO WIN" ? "mean difference < T and the test of “advantage ≥ T” gives p ≤ alpha" : "neither registered test is met",
    mean_difference_per_relay_run: mean, threshold_faults: r.threshold_faults, alpha: r.alpha, p_no_advantage: pAdvantage, p_advantage_at_least_T: pBelowT,
    blocks, single_mean_by_family: singleMean, incomplete: [],
    control: r.control_arm ? { same_family_relay_minus_single_mean: blocks.reduce((t, b2) => t + b2.same_minus_single_sum, 0) / (r.panel.length * blocks.length), note: "reported only; never part of the verdict" } : null,
  };
}

// ---------------------------------------------------------------- D5: the power sheet ($0; a simulation, not data)
/** What the registered design can detect. For each assumed true advantage (in faults per relay run over its best
 *  member) it simulates `trials` whole runs and applies the real verdict rule. The model is stated, not hidden:
 *  a single run of family i on a module credits Binomial(K, p_module − gap_i) faults, where p_module is drawn evenly
 *  from pBest ± moduleSpread; a relay credits Binomial(K, best member's p + advantage / K); a same-family relay
 *  credits like a single run. These are assumptions for planning; they are not measurements of any model. */
export function powerSheet({ registration: r, assumptions, advantages, trials, seed }) {
  const a = assumptions || {};
  if (!posInt(trials) || typeof seed !== "string" || !seed || !Array.isArray(advantages) || !advantages.length) throw new Error("powerSheet: trials, seed and advantages are required");
  if (typeof a.pBest !== "number" || typeof a.moduleSpread !== "number" || !Array.isArray(a.familyGaps) || a.familyGaps.length !== r.panel.length || !a.familyGaps.every((g) => typeof g === "number" && g >= 0)) throw new Error("powerSheet: assumptions { pBest, moduleSpread, familyGaps[one per panel family] } are required");
  const rng = seededRandom(`${seed}|power`);
  const clamp = (p) => Math.min(0.98, Math.max(0.02, p));
  const binom = (p) => { let k = 0; for (let j = 0; j < r.K; j++) if (rng.next() < p) k++; return k; };
  const rows = advantages.map((adv) => {
    const tally = { WIN: 0, "NO WIN": 0, INCONCLUSIVE: 0 };
    for (let t = 0; t < trials; t++) {
      const scores = new Map();
      for (const m of r.modules) for (let rep = 1; rep <= r.repeats; rep++) {
        const pm = a.pBest + (rng.next() * 2 - 1) * a.moduleSpread;
        const p = Object.fromEntries(r.panel.map((f, j) => [f, clamp(pm - a.familyGaps[j])]));
        const id = (arm, fams) => `${m.module_id}|r${rep}|${arm}|${fams.join(">")}`;
        for (const f of r.panel) { scores.set(id("single", [f]), binom(p[f])); if (r.control_arm) scores.set(id("same", [f, f]), binom(p[f])); }
        for (const x of r.panel) for (const y of r.panel) if (x !== y) scores.set(id("relay", [x, y]), binom(clamp(Math.max(p[x], p[y]) + adv / r.K)));
      }
      tally[verdict({ registration: r, scoreOf: (k) => scores.get(k) }).verdict]++;
    }
    return { advantage: adv, win: tally.WIN / trials, no_win: tally["NO WIN"] / trials, inconclusive: tally.INCONCLUSIVE / trials };
  });
  const detectable = rows.filter((x) => x.win >= 0.8).map((x) => x.advantage);
  return { rows, smallest_advantage_detected_80: detectable.length ? Math.min(...detectable) : null, false_win_rate_at_zero: rows.find((x) => x.advantage === 0)?.win ?? null, blocks: r.modules.length * r.repeats, arm_runs: buildAssignment(r).main.length, assumptions: a, trials, seed };
}
