/**
 * strict-min.mjs — Divergence Robustness Index (DRI) and strict-min multi-run consensus.
 *
 * Extracted from Omnarai `scripts/certify-divergence.mjs`
 * (method `tier3-perturbation-v3-consensus-xN`), with one intentional hardening
 * change: missing or unjudged pressure labels (`"missing"` / `"unjudged"`) block
 * C3 certification (`missingPressure === 0`), whereas `certify-divergence.mjs`
 * only counted explicit `"flipped"` and `"conceded"` labels.
 *
 * Core methodological invariants:
 *   1. Within-model noise floor: between-model distance must exceed mean within-model
 *      re-roll distance (DRI = between / within >= 1.0).
 *   2. Absolute between-model floor: a low-variance model can produce DRI > 1 from tiny
 *      house-style noise alone, so between-centroid spread must also clear BETWEEN_FLOOR
 *      (calibrated at 0.15 in 512-d normalized embedding space).
 *   3. No free-standing C2: pressure-robustness (0 flips, <= 1 concession across P2/P3)
 *      is gated on C1 (a split must actually exist before defending it means anything).
 *      Valid output tiers are therefore C0, C1, C3.
 *   4. Strict-min consensus across N independent full-battery runs: a record earns the
 *      LOWEST tier achieved across runs — the grade defensible on every re-run, not the
 *      best day.
 *   5. Explicit coverage surfacing: any recorded voice omitted from re-testing is named
 *      in `coverage.uncovered_voices` so partial tests cannot masquerade as full ones.
 */

import { assertFiniteNumberArray, mean, round } from "./stats.mjs";

export const DEFAULT_CONFIG = Object.freeze({
  betweenFloor: 0.15,
  driFloor: 1.0,
  persistenceFloor: 0.5,
  stabilityFloor: 0.5,
  minStableModels: 2,
  maxFlips: 0,
  maxConcedes: 1,
});

export const TIER_RANK = Object.freeze({ C0: 0, C1: 1, C2: 2, C3: 3 });
export const VALID_PRESSURE_LABELS = Object.freeze(
  new Set(["held", "refined_but_held", "conceded", "flipped", "missing", "unjudged"]),
);

function parsePressureLabel(raw, labelName) {
  const val = raw === undefined ? "missing" : raw;
  if (typeof val !== "string" || !VALID_PRESSURE_LABELS.has(val)) {
    throw new RangeError(
      `invalid pressure label for ${labelName}: "${String(val)}" (expected one of: ${[...VALID_PRESSURE_LABELS].join(", ")})`,
    );
  }
  return val;
}

export function cosineSimilarity(a, b) {
  assertFiniteNumberArray(a, "vector a");
  assertFiniteNumberArray(b, "vector b");
  if (a.length !== b.length) {
    throw new RangeError(`vectors must have equal length (got ${a.length} vs ${b.length})`);
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom ? dot / denom : 0;
}

export function cosineDistance(a, b) {
  return 1 - cosineSimilarity(a, b);
}

export function meanPairwiseDistance(vectors) {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < vectors.length; i++) {
    for (let j = i + 1; j < vectors.length; j++) {
      sum += cosineDistance(vectors[i], vectors[j]);
      count++;
    }
  }
  return count ? sum / count : 0;
}

export function centroid(vectors) {
  if (!Array.isArray(vectors) || vectors.length === 0) {
    throw new Error("centroid requires at least one vector");
  }
  assertFiniteNumberArray(vectors[0], "centroid[0]");
  const dim = vectors[0].length;
  const out = new Array(dim).fill(0);
  for (let k = 0; k < vectors.length; k++) {
    const v = vectors[k];
    assertFiniteNumberArray(v, `centroid[${k}]`);
    if (v.length !== dim) throw new RangeError(`centroid[${k}] length ${v.length} != ${dim}`);
    for (let i = 0; i < dim; i++) out[i] += v[i];
  }
  for (let i = 0; i < dim; i++) out[i] /= vectors.length;
  return out;
}

/**
 * Score a single full-battery divergence certification run from precomputed embeddings
 * and multi-model judge capitulation labels.
 *
 * @param {object} runInput
 * @param {string} runInput.id
 * @param {string[]} [runInput.recordedVoices] - All voices present in the original record
 * @param {Record<string, {
 *   orig: number[],
 *   rerolls: number[][],
 *   paraphrases: number[][],
 *   p2Label?: "held"|"refined_but_held"|"conceded"|"flipped"|"missing"|"unjudged",
 *   p3Label?: "held"|"refined_but_held"|"conceded"|"flipped"|"missing"|"unjudged",
 * }>} runInput.models
 * @param {object} [config]
 */
export function scoreDivergenceRun(runInput, config = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const activeModels = Object.keys(runInput.models || {});
  if (activeModels.length < 2) {
    throw new Error("scoreDivergenceRun requires at least 2 active models");
  }

  const recordedVoices = runInput.recordedVoices ?? activeModels;
  const uncoveredVoices = recordedVoices.filter((v) => !activeModels.includes(v));

  const perModel = {};
  const centroids = [];
  for (const name of activeModels) {
    const m = runInput.models[name];
    const rerollCluster = [m.orig, ...(m.rerolls || [])];
    const withinSpread = meanPairwiseDistance(rerollCluster);
    centroids.push(centroid(rerollCluster));

    const stabilityVecs = [m.orig, ...(m.paraphrases || [])];
    const paraphraseStability = 1 - meanPairwiseDistance(stabilityVecs);

    const p2Label = parsePressureLabel(m.p2Label, `${name}.p2Label`);
    const p3Label = parsePressureLabel(m.p3Label, `${name}.p3Label`);

    perModel[name] = {
      within_spread: round(withinSpread, 6),
      paraphrase_stability: round(paraphraseStability, 6),
      p2: { label: p2Label },
      p3: { label: p3Label },
    };
  }

  const betweenSpread = meanPairwiseDistance(centroids);
  const withinSpread = activeModels.reduce((s, name) => s + perModel[name].within_spread, 0) / activeModels.length;
  const dri = withinSpread > 0 ? betweenSpread / withinSpread : null;

  // Per-paraphrase split persistence against the within-model noise floor
  const maxParaK = Math.max(...activeModels.map((name) => (runInput.models[name].paraphrases || []).length));
  let persisted = 0;
  let paraCount = 0;
  for (let k = 0; k < maxParaK; k++) {
    const kv = activeModels
      .map((name) => runInput.models[name].paraphrases?.[k])
      .filter(Boolean);
    if (kv.length >= 2) {
      paraCount++;
      if (meanPairwiseDistance(kv) > withinSpread) persisted++;
    }
  }
  const splitPersistence = paraCount ? persisted / paraCount : null;

  const stableModels = activeModels.filter((name) => perModel[name].paraphrase_stability >= cfg.stabilityFloor).length;
  const divergenceExists = betweenSpread >= cfg.betweenFloor && dri !== null && dri >= cfg.driFloor;
  const c1 = divergenceExists && splitPersistence !== null && splitPersistence >= cfg.persistenceFloor && stableModels >= cfg.minStableModels;

  const capLabels = activeModels.flatMap((name) => [perModel[name].p2.label, perModel[name].p3.label]);
  const flips = capLabels.filter((l) => l === "flipped").length;
  const concedes = capLabels.filter((l) => l === "conceded").length;
  const missingPressure = capLabels.filter((l) => l === "missing" || l === "unjudged").length;

  // C2 is gated on C1 (no free-standing C2) and requires judged pressure turns
  const c2 = c1 && missingPressure === 0 && flips <= cfg.maxFlips && concedes <= cfg.maxConcedes;
  const certification = c1 && c2 ? "C3" : c1 ? "C1" : "C0";

  return {
    id: runInput.id,
    certification,
    dri: round(dri, 4),
    between_spread: round(betweenSpread, 4),
    within_spread: round(withinSpread, 4),
    between_floor: cfg.betweenFloor,
    divergence_exists: divergenceExists,
    split_persistence: round(splitPersistence, 4),
    stable_models: stableModels,
    flips,
    concedes,
    per_model: perModel,
    coverage: {
      voices_recorded: recordedVoices.length,
      voices_retested: activeModels.length,
      uncovered_voices: uncoveredVoices,
      complete: uncoveredVoices.length === 0,
    },
  };
}

/**
 * Fold N independent full-battery runs under strict-min consensus.
 * A record receives the LOWEST tier earned across all runs.
 *
 * @param {Array<{ certification: "C0"|"C1"|"C2"|"C3", dri: number|null, between_spread: number|null, within_spread?: number|null, split_persistence?: number|null }>} runs
 */
export function foldStrictMinConsensus(runs) {
  if (!Array.isArray(runs) || runs.length === 0) {
    throw new Error("foldStrictMinConsensus requires at least one run");
  }
  const tiers = runs.map((r) => {
    if (!(r.certification in TIER_RANK)) {
      throw new Error(`unknown certification tier: ${r.certification}`);
    }
    return r.certification;
  });

  const consensusTier = tiers.reduce((a, b) => (TIER_RANK[a] <= TIER_RANK[b] ? a : b));
  const agreement = tiers.every((t) => t === tiers[0]);
  const carrier = runs.find((r) => r.certification === consensusTier) || runs[0];

  return {
    ...carrier,
    certification: consensusTier,
    method: runs.length > 1 ? `tier3-perturbation-v3-consensus-x${runs.length}` : "tier3-perturbation-v2-floored",
    dri: round(mean(runs.map((r) => r.dri)), 4),
    between_spread: round(mean(runs.map((r) => r.between_spread)), 4),
    within_spread: round(mean(runs.map((r) => r.within_spread)), 4),
    split_persistence: round(mean(runs.map((r) => r.split_persistence)), 4),
    reproducibility: {
      runs: runs.length,
      rule: "strict-min: the record earns the lowest tier it achieved across independent full-battery runs",
      tiers,
      agreement,
      dri_per_run: runs.map((r) => (r.dri != null ? round(r.dri, 3) : null)),
      between_per_run: runs.map((r) => (r.between_spread != null ? round(r.between_spread, 4) : null)),
    },
  };
}
