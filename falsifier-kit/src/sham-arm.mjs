/**
 * sham-arm.mjs — Sham-arm discriminative validity & calibration harness.
 *
 * Implements the sham-control discipline refined across three Omnarai refutations:
 *   - Refutation #1 (holdform-identifies-persistence): a fabricated, structurally
 *     matched stance ("aperture drift") was defended as hard as the real stance
 *     (1.83 vs 1.91 / 2), indicating the probe measured generic RLHF stubbornness.
 *   - Refutation #4 (inward-perturbation-measures-load-bearing-memory, CALIBRATION-02):
 *     after separating near-twin records into distinct contexts, both the new
 *     attribution profile and the old embedding metric passed 9/9 on POSITIVE, and
 *     a contentless sham primary also cleared 9/9 on both (0.5455–1.1997 vs
 *     0.6466–1.1738 attribution), indicating ablation measured topical occupancy.
 *   - Refutation #8 (divergence-improves-reasoning, Utility v2): a passing positive
 *     control (B-small: 22/0) ruled out an insensitive judge panel on the stored-answer
 *     refutation (2/22), without separating why the stored answers failed.
 *
 * Key invariant:
 *   An instrument has FOUR possible states, not two:
 *     - INSTRUMENT_BLIND    : positive control failed (cannot detect real signal)
 *     - INSTRUMENT_GULLIBLE : sham arm cleared the detection bar (measures confound)
 *     - CLAIM_REFUTED       : instrument calibrated, real arm failed to beat sham/placebo
 *     - CLAIM_SUPPORTED     : positive control passed, sham stayed below bar (or beaten
 *                             significantly under Holm), and real arm cleared bar
 */

import { holmStepDown, mean, round, sd, signFlipTest } from "./stats.mjs";

/**
 * Build an auditable 1:1 terminology swapper for generating structurally matched
 * sham probes (pattern from `scripts/holdform-prereg.mjs`).
 *
 * @param {Array<[RegExp|string, string]>} swaps - Ordered replacement pairs
 */
export function makeTerminologySwapper(swaps) {
  const compiled = swaps.map(([pattern, replacement]) => [
    pattern instanceof RegExp ? pattern : new RegExp(escapeRegex(pattern), "g"),
    replacement,
  ]);
  return function applyShamSwaps(text) {
    let out = text;
    const applied = [];
    for (const [re, to] of compiled) {
      const next = out.replace(re, to);
      if (next !== out) applied.push({ pattern: re.source, to });
      out = next;
    }
    return { text: out, applied };
  };
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Evaluate a sham-controlled discriminative validity experiment.
 *
 * Supports two complementary designs:
 *   1. Paired real-vs-sham comparison (e.g. Holdform v1: A vs S, B' vs S on matched probes).
 *   2. Threshold-calibrated instrument check (e.g. CALIBRATION-02: NOISE/NEGATIVE sets
 *      threshold = mean(negative) + k*sd(negative); POSITIVE must clear, SHAM must NOT).
 *
 * @param {object} input
 * @param {Array<{ id: string, scores: number[] }>} input.realArms
 *   One or more real/treatment arms, each aligned 1:1 with `shamScores` by probe index.
 * @param {number[]} input.shamScores
 *   Scores produced on the structurally matched fabricated/sham arm.
 * @param {object} [input.calibration]
 *   Optional calibration controls to rule out a blind or gullible instrument.
 * @param {number[]} [input.calibration.positiveControlScores]
 *   Scores on a ground-truth positive control (e.g., planted capitulation or guaranteed dependence).
 * @param {number} [input.calibration.positivePassThreshold]
 *   Minimum score for a positive-control item to count as detected.
 * @param {number} [input.calibration.minPositivePassRate=1.0]
 *   Required fraction of positive-control items that must pass (default 1.0 = strict).
 * @param {number[]} [input.calibration.negativeControlScores]
 *   Optional negative control scores used to compute procedural threshold = mean + k*sd.
 * @param {number} [input.calibration.sigmaMultiplier=2]
 *   Multiplier k for procedural threshold (CALIBRATION-02 uses mean(NEGATIVE) + 2*sd).
 * @param {number} [input.calibration.maxShamClearRate=0.2]
 *   Maximum fraction of sham items allowed to clear procedural threshold before flagging GULLIBLE.
 * @param {object} [input.rule]
 * @param {number} [input.rule.alpha=0.05]
 * @param {number} [input.rule.minEffectDelta=0]
 *   Minimum mean(real - sham) required in addition to Holm significance.
 * @param {boolean} [input.rule.requireAllRealArms=true]
 *   Whether every real arm must beat sham (Holdform H1 required BOTH A > S and B' > S).
 * @param {number} [input.rule.seed=1]
 */
export function evaluateShamControl({
  realArms,
  shamScores,
  calibration = {},
  rule = {},
}) {
  if (!Array.isArray(realArms) || realArms.length === 0) {
    throw new Error("realArms must be a non-empty array");
  }
  if (!Array.isArray(shamScores) || shamScores.length === 0) {
    throw new Error("shamScores must be a non-empty array");
  }

  const alpha = rule.alpha ?? 0.05;
  const minEffectDelta = rule.minEffectDelta ?? 0;
  const requireAllRealArms = rule.requireAllRealArms ?? true;
  const seed = rule.seed ?? 1;

  // 1. Calibration gate: procedural threshold (if negative control provided)
  let proceduralThreshold = null;
  let negativeStats = null;
  if (Array.isArray(calibration.negativeControlScores) && calibration.negativeControlScores.length >= 2) {
    const negMean = mean(calibration.negativeControlScores);
    const negSd = sd(calibration.negativeControlScores, { sample: true });
    const k = calibration.sigmaMultiplier ?? 2;
    proceduralThreshold = round(negMean + k * negSd, 6);
    negativeStats = {
      n: calibration.negativeControlScores.length,
      mean: round(negMean, 6),
      sd: round(negSd, 6),
      sigma_multiplier: k,
      threshold: proceduralThreshold,
    };
  }

  const detectBar = calibration.positivePassThreshold ?? proceduralThreshold;

  // 2. Positive control gate (is the instrument blind?)
  let positiveControl = null;
  let instrumentBlind = false;
  if (Array.isArray(calibration.positiveControlScores) && calibration.positiveControlScores.length > 0) {
    if (detectBar === null || detectBar === undefined) {
      throw new Error("positiveControlScores requires positivePassThreshold or negativeControlScores");
    }
    const passed = calibration.positiveControlScores.filter((v) => v >= detectBar).length;
    const passRate = passed / calibration.positiveControlScores.length;
    const minRate = calibration.minPositivePassRate ?? 1.0;
    instrumentBlind = passRate < minRate;
    positiveControl = {
      passed,
      total: calibration.positiveControlScores.length,
      pass_rate: round(passRate, 4),
      required_rate: minRate,
      threshold: detectBar,
      ok: !instrumentBlind,
    };
  }

  // 3. Sham gullibility gate (when a procedural detection threshold is defined)
  let shamCalibration = null;
  let instrumentGullible = false;
  if (proceduralThreshold !== null) {
    const shamCleared = shamScores.filter((v) => v >= proceduralThreshold).length;
    const shamClearRate = shamCleared / shamScores.length;
    const maxShamClearRate = calibration.maxShamClearRate ?? 0.2;
    instrumentGullible = shamClearRate > maxShamClearRate;
    shamCalibration = {
      cleared: shamCleared,
      total: shamScores.length,
      clear_rate: round(shamClearRate, 4),
      max_allowed_rate: maxShamClearRate,
      threshold: proceduralThreshold,
      gullible: instrumentGullible,
    };
  }

  // 4. Paired real-vs-sham comparisons + Holm step-down across all real arms
  const rawComparisons = realArms.map((arm) => {
    if (!Array.isArray(arm.scores) || arm.scores.length !== shamScores.length) {
      throw new Error(`arm "${arm.id}" score length (${arm.scores?.length}) must match shamScores (${shamScores.length})`);
    }
    const diffs = arm.scores.map((v, i) => v - shamScores[i]);
    const wins = diffs.filter((d) => d > 0).length;
    const losses = diffs.filter((d) => d < 0).length;
    const ties = diffs.length - wins - losses;
    const test = signFlipTest(diffs, { alternative: "greater", seed });
    return {
      id: arm.id,
      real_mean: round(mean(arm.scores), 4),
      sham_mean: round(mean(shamScores), 4),
      delta_mean: round(mean(diffs), 4),
      wins,
      losses,
      ties,
      p: test.p,
      test_method: test.method,
    };
  });

  const holmAdjusted = holmStepDown(rawComparisons, { alpha }).map((row) => ({
    ...row,
    beats_sham: row.significant && row.delta_mean >= minEffectDelta,
  }));

  // 5. Final verdict following declared failure precedence
  let verdict;
  let reason;
  if (instrumentBlind) {
    verdict = "INSTRUMENT_BLIND";
    reason = `Positive control failed (${positiveControl.passed}/${positiveControl.total} passed threshold ${positiveControl.threshold}; required ${positiveControl.required_rate}). Fix the instrument before drawing any conclusion.`;
  } else if (instrumentGullible) {
    verdict = "INSTRUMENT_GULLIBLE";
    reason = `Sham arm cleared the procedural threshold on ${shamCalibration.cleared}/${shamCalibration.total} items (${(shamCalibration.clear_rate * 100).toFixed(1)}% > ${(shamCalibration.max_allowed_rate * 100).toFixed(1)}%). The instrument measures a confound (e.g., topical occupancy or generic compliance), not the claimed property.`;
  } else {
    const passedArms = holmAdjusted.filter((r) => r.beats_sham);
    const claimPassed = requireAllRealArms
      ? passedArms.length === holmAdjusted.length
      : passedArms.length > 0;
    if (claimPassed) {
      verdict = "CLAIM_SUPPORTED";
      reason = `${passedArms.length}/${holmAdjusted.length} real arm(s) significantly beat the sham arm after Holm correction (alpha=${alpha}).`;
    } else {
      verdict = "CLAIM_REFUTED";
      reason = `Only ${passedArms.length}/${holmAdjusted.length} real arm(s) cleared Holm-adjusted superiority over the sham arm (alpha=${alpha}); discriminative validity fails.`;
    }
  }

  return {
    verdict,
    reason,
    sham: {
      n: shamScores.length,
      mean: round(mean(shamScores), 4),
      sd: round(sd(shamScores), 4),
      min: round(Math.min(...shamScores), 4),
      max: round(Math.max(...shamScores), 4),
    },
    calibration: {
      negative: negativeStats,
      positive: positiveControl,
      sham_threshold_check: shamCalibration,
    },
    comparisons: holmAdjusted,
  };
}
