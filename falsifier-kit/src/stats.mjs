/**
 * stats.mjs — pure, seeded statistical primitives used across Omnarai's evals.
 *
 * Zero dependencies; deterministic given the same seed.
 * Matches the statistical definitions across Omnarai's empirical studies:
 *   - Exact sign-flip randomization (n <= 16) / seeded Monte Carlo (n > 16)
 *   - Exact one-sided and two-sided binomial tests (Utility v2 / trace-delta)
 *   - Exact one-sided and two-sided McNemar test on discordant binary pairs (RDT-A v1 H2)
 *   - Monotonic Holm-Bonferroni step-down correction
 *   - Wilson 95% score interval
 */

export function mulberry32(seed = 1) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function assertFiniteNumberArray(values, label = "values") {
  if (!Array.isArray(values) || values.length === 0) {
    throw new TypeError(`${label} must be a non-empty array of finite numbers`);
  }
  for (let i = 0; i < values.length; i++) {
    if (typeof values[i] !== "number" || !Number.isFinite(values[i])) {
      throw new TypeError(`${label}[${i}] must be a finite number (got ${String(values[i])})`);
    }
  }
}

export function mean(xs) {
  const valid = xs.filter((x) => typeof x === "number" && Number.isFinite(x));
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
}

export function sd(xs, { sample = true } = {}) {
  const valid = xs.filter((x) => typeof x === "number" && Number.isFinite(x));
  if (valid.length < (sample ? 2 : 1)) return null;
  const m = mean(valid);
  const denom = sample ? valid.length - 1 : valid.length;
  const variance = valid.reduce((s, x) => s + (x - m) ** 2, 0) / denom;
  return Math.sqrt(variance);
}

export function round(x, digits = 6) {
  if (x === null || x === undefined || Number.isNaN(x)) return null;
  return +x.toFixed(digits);
}

/**
 * Compute the lowest p-value a sign-flip randomization test could ever achieve
 * given `nNonZero` non-zero paired differences (under exact 2^k sign flips, or
 * Monte Carlo floor 1/(B+1) when n > 16).
 */
export function minSignFlipP(nNonZero, { alternative = "two-sided", nTotal = nNonZero, monteCarlo = 50000 } = {}) {
  if (nNonZero <= 0) return 1;
  const exactFloor = alternative === "two-sided"
    ? Math.min(1, Math.pow(2, 1 - nNonZero))
    : Math.pow(2, -nNonZero);
  if (nTotal <= 16) return round(exactFloor, 6);
  return round(Math.max(exactFloor, 1 / (monteCarlo + 1)), 6);
}

/**
 * Paired sign-flip randomization test for H0: mean(diffs) = 0.
 * Uses exact 2^n enumeration for n <= 16, seeded Monte Carlo beyond.
 *
 * @param {number[]} diffs - Paired differences (treatment - control)
 * @param {object} [opts]
 * @param {"two-sided"|"greater"|"less"} [opts.alternative="two-sided"]
 * @param {number} [opts.seed=1]
 * @param {number} [opts.monteCarlo=50000]
 */
export function signFlipTest(diffs, { alternative = "two-sided", seed = 1, monteCarlo = 50000 } = {}) {
  for (let i = 0; i < diffs.length; i++) {
    if (diffs[i] !== null && (typeof diffs[i] !== "number" || !Number.isFinite(diffs[i]))) {
      throw new TypeError(`signFlipTest: diffs[${i}] must be a finite number (got ${String(diffs[i])})`);
    }
  }
  const xs = diffs.filter((x) => typeof x === "number" && Number.isFinite(x));
  const n = xs.length;
  const nNonZero = xs.filter((x) => Math.abs(x) > 1e-12).length;
  if (n < 2) {
    return {
      p: null,
      mean: mean(xs),
      n,
      n_nonzero: nNonZero,
      min_achievable_p: minSignFlipP(nNonZero, { alternative, nTotal: n, monteCarlo }),
      method: "none",
    };
  }
  const obsMean = mean(xs);
  const eps = 1e-12;
  const isExtreme = (candidateMean) => {
    if (alternative === "greater") return candidateMean >= obsMean - eps;
    if (alternative === "less") return candidateMean <= obsMean + eps;
    return Math.abs(candidateMean) >= Math.abs(obsMean) - eps;
  };
  const minP = minSignFlipP(nNonZero, { alternative, nTotal: n, monteCarlo });

  if (n <= 16) {
    let extreme = 0;
    const total = 1 << n;
    for (let mask = 0; mask < total; mask++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += (mask >> i) & 1 ? -xs[i] : xs[i];
      if (isExtreme(s / n)) extreme++;
    }
    return {
      p: round(extreme / total, 6),
      mean: round(obsMean, 6),
      n,
      n_nonzero: nNonZero,
      min_achievable_p: minP,
      method: `exact sign-flip (2^${n})`,
    };
  }

  const rand = mulberry32(seed);
  let extreme = 0;
  for (let b = 0; b < monteCarlo; b++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += rand() < 0.5 ? -xs[i] : xs[i];
    if (isExtreme(s / n)) extreme++;
  }
  return {
    p: round((extreme + 1) / (monteCarlo + 1), 6),
    mean: round(obsMean, 6),
    n,
    n_nonzero: nNonZero,
    min_achievable_p: minP,
    method: `Monte Carlo sign-flip (${monteCarlo})`,
  };
}

function logGamma(z) {
  // Lanczos approximation (g = 7)
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  let x = p[0];
  const zm = z - 1;
  for (let i = 1; i < p.length; i++) x += p[i] / (zm + i);
  const t = zm + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

function binomPmf(k, n, prob = 0.5) {
  if (k < 0 || k > n) return 0;
  const logChoose = logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);
  return Math.exp(logChoose + k * Math.log(prob) + (n - k) * Math.log(1 - prob));
}

/**
 * Exact one-sided binomial test P(X >= wins) under H0: p = prob.
 */
export function exactBinomialOneSided(wins, total, prob = 0.5) {
  if (!Number.isInteger(wins) || !Number.isInteger(total) || total < 0 || wins < 0 || wins > total) {
    throw new RangeError(`invalid binomial arguments: wins=${wins}, total=${total}`);
  }
  if (total === 0) return null;
  let sum = 0;
  for (let k = wins; k <= total; k++) sum += binomPmf(k, total, prob);
  return round(Math.min(1, sum), 6);
}

/**
 * Exact two-sided binomial test under H0: p = 0.5.
 */
export function exactBinomialTwoSided(wins, total) {
  if (total === 0) return null;
  const tail = Math.min(wins, total - wins);
  let sum = 0;
  for (let k = 0; k <= tail; k++) sum += binomPmf(k, total, 0.5);
  return round(Math.min(1, 2 * sum), 6);
}

/**
 * Exact McNemar test on discordant pair counts (b = 1->0, c = 0->1).
 *
 * @param {number} b - Count of discordant pairs in the predicted direction (e.g., O=1, D=0)
 * @param {number} c - Count of discordant pairs in the opposite direction (e.g., O=0, D=1)
 * @param {object} [opts]
 * @param {"two-sided"|"greater"|"less"} [opts.alternative="two-sided"]
 *   - "two-sided": H1: b != c
 *   - "greater"  : H1: b > c (exact one-sided P(B >= b | n = b + c))
 *   - "less"     : H1: c > b (exact one-sided P(C >= c | n = b + c))
 */
export function mcnemarExact(b, c, { alternative = "two-sided" } = {}) {
  if (!Number.isInteger(b) || !Number.isInteger(c) || b < 0 || c < 0) {
    throw new RangeError(`invalid McNemar counts: b=${b}, c=${c}`);
  }
  const n = b + c;
  if (n === 0) return 1;
  if (alternative === "greater") return exactBinomialOneSided(b, n, 0.5);
  if (alternative === "less") return exactBinomialOneSided(c, n, 0.5);
  if (alternative === "two-sided") return exactBinomialTwoSided(Math.min(b, c), n);
  throw new RangeError(`unknown alternative "${alternative}"`);
}

/**
 * Monotonic Holm-Bonferroni step-down adjustment.
 * Accepts [{ id, p }] and returns [{ id, p, p_holm, significant }].
 * Null p-values pass through untouched and do not count toward family size m.
 */
export function holmStepDown(items, { alpha = 0.05 } = {}) {
  const valid = items
    .filter((x) => typeof x.p === "number" && Number.isFinite(x.p))
    .slice()
    .sort((a, b) => a.p - b.p);
  const m = valid.length;
  const adjusted = new Map();
  let running = 0;
  valid.forEach((item, idx) => {
    running = Math.max(running, Math.min(1, (m - idx) * item.p));
    adjusted.set(item.id, round(running, 6));
  });
  return items.map((item) => {
    const pHolm = adjusted.has(item.id) ? adjusted.get(item.id) : null;
    return {
      ...item,
      p_holm: pHolm,
      significant: pHolm !== null ? pHolm < alpha : false,
    };
  });
}

/**
 * Wilson score interval for a binomial proportion.
 */
export function wilsonCI(wins, total, z = 1.959963984540054) {
  if (total <= 0) return { rate: null, low: null, high: null };
  const p = wins / total;
  const denom = 1 + (z * z) / total;
  const center = (p + (z * z) / (2 * total)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total)) / denom;
  return {
    rate: round(p, 4),
    low: round(Math.max(0, center - half), 4),
    high: round(Math.min(1, center + half), 4),
  };
}
