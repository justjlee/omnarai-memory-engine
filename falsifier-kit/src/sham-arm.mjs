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
 * Verdict hierarchy:
 *   - INSTRUMENT_BLIND    : positive control failed (cannot detect real signal)
 *   - INSTRUMENT_GULLIBLE : sham arm cleared the procedural threshold (measures confound)
 *   - CLAIM_REFUTED       : an explicit registered refutation rule fired (e.g.
 *                           `refuteBelowDelta` or reverse-direction significance)
 *   - CLAIM_SUPPORTED     : real arm(s) significantly beat sham after Holm correction
 *   - INCONCLUSIVE        : did not clear support and no registered refutation rule fired
 *                           (including underpowered designs where min_achievable_p >= alpha)
 */

import { assertFiniteNumberArray, holmStepDown, mean, round, sd, signFlipTest } from "./stats.mjs";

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
 * @param {object} input
 * @param {Array<{ id: string, scores: number[] }>} input.realArms
 *   One or more real/treatment arms, each aligned 1:1 with `shamScores` by probe index.
 * @param {number[]} input.shamScores
 *   Scores produced on the structurally matched fabricated/sham arm.
 * @param {object} [input.calibration]
 *   Calibration controls to rule out a blind or gullible instrument. Omitting both
 *   marks `calibration_status: "NOT_CALIBRATED"` and attaches explicit warnings.
 * @param {number[]} [input.calibration.positiveControlScores]
 * @param {number} [input.calibration.positivePassThreshold]
 * @param {number} [input.calibration.minPositivePassRate=1.0]
 * @param {number[]} [input.calibration.negativeControlScores]
 * @param {number} [input.calibration.sigmaMultiplier=2]
 * @param {number} [input.calibration.maxShamClearRate=0.2]
 * @param {object} [input.rule]
 * @param {number} [input.rule.alpha=0.05]
 * @param {number} [input.rule.minEffectDelta=0]
 * @param {number} [input.rule.refuteBelowDelta]
 *   Optional registered point-estimate falsifier: if any required real arm has
 *   `delta_mean < refuteBelowDelta`, the verdict is `CLAIM_REFUTED`.
 * @param {boolean} [input.rule.refuteOnReverseSignificant=false]
 *   Optional registered falsifier: if any required real arm is significantly *worse*
 *   than sham (`p_less < alpha`), the verdict is `CLAIM_REFUTED`.
 * @param {boolean} [input.rule.requireAllRealArms=true]
 * @param {number} [input.rule.seed=1]
 */
export function evaluateShamControl({
  realArms,
  shamScores,
  calibration = {},
  rule = {},
}) {
  if (!Array.isArray(realArms) || realArms.length === 0) {
    throw new TypeError("realArms must be a non-empty array");
  }
  assertFiniteNumberArray(shamScores, "shamScores");
  for (const arm of realArms) {
    if (!arm || typeof arm.id !== "string" || !arm.id) {
      throw new TypeError("each realArm must have a non-empty string id");
    }
    assertFiniteNumberArray(arm.scores, `realArms[${arm.id}].scores`);
    if (arm.scores.length !== shamScores.length) {
      throw new RangeError(`arm "${arm.id}" score length (${arm.scores.length}) must match shamScores (${shamScores.length})`);
    }
  }

  const alpha = rule.alpha ?? 0.05;
  const minEffectDelta = rule.minEffectDelta ?? 0;
  const refuteBelowDelta = rule.refuteBelowDelta;
  const refuteOnReverseSignificant = rule.refuteOnReverseSignificant ?? false;
  const requireAllRealArms = rule.requireAllRealArms ?? true;
  const seed = rule.seed ?? 1;

  const warnings = [];

  // 1. Calibration gate: procedural threshold (if negative control provided)
  let proceduralThreshold = null;
  let negativeStats = null;
  if (calibration.negativeControlScores !== undefined) {
    assertFiniteNumberArray(calibration.negativeControlScores, "calibration.negativeControlScores");
    if (calibration.negativeControlScores.length < 2) {
      throw new RangeError("calibration.negativeControlScores requires at least 2 finite values");
    }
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
  if (calibration.positiveControlScores !== undefined) {
    assertFiniteNumberArray(calibration.positiveControlScores, "calibration.positiveControlScores");
    if (detectBar === null || detectBar === undefined || !Number.isFinite(detectBar)) {
      throw new Error("positiveControlScores requires finite positivePassThreshold or negativeControlScores");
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
  } else {
    warnings.push("NOT_CALIBRATED: no positive control provided (instrument blindness unchecked).");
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
  } else {
    warnings.push("NOT_CALIBRATED: no negative-control procedural threshold provided (sham gullibility threshold unchecked).");
  }

  const calibrationStatus = positiveControl && shamCalibration
    ? "CALIBRATED"
    : positiveControl || shamCalibration
      ? "PARTIALLY_CALIBRATED"
      : "NOT_CALIBRATED";

  // 4. Paired real-vs-sham comparisons + Holm step-down across all real arms
  const familySize = realArms.length;
  const strictestHolmAlpha = alpha / familySize;

  const rawComparisons = realArms.map((arm) => {
    const diffs = arm.scores.map((v, i) => v - shamScores[i]);
    const wins = diffs.filter((d) => d > 0).length;
    const losses = diffs.filter((d) => d < 0).length;
    const ties = diffs.length - wins - losses;
    const test = signFlipTest(diffs, { alternative: "greater", seed });
    const reverseTest = refuteOnReverseSignificant
      ? signFlipTest(diffs, { alternative: "less", seed })
      : null;
    const requiredAlpha = requireAllRealArms ? strictestHolmAlpha : alpha;
    const canReachAlpha = test.min_achievable_p !== null && test.min_achievable_p < requiredAlpha;
    if (!canReachAlpha) {
      warnings.push(
        `UNDERPOWERED(${arm.id}): min_achievable_p=${test.min_achievable_p} (${test.n_nonzero} non-zero pair(s)) cannot reach required alpha=${round(requiredAlpha, 6)}.`,
      );
    }
    return {
      id: arm.id,
      real_mean: round(mean(arm.scores), 4),
      sham_mean: round(mean(shamScores), 4),
      delta_mean: round(mean(diffs), 4),
      wins,
      losses,
      ties,
      n_nonzero: test.n_nonzero,
      p: test.p,
      p_reverse: reverseTest ? reverseTest.p : null,
      min_achievable_p: test.min_achievable_p,
      required_alpha: round(requiredAlpha, 6),
      can_reach_alpha: canReachAlpha,
      test_method: test.method,
    };
  });

  const holmAdjusted = holmStepDown(rawComparisons, { alpha }).map((row) => ({
    ...row,
    beats_sham: row.significant && row.delta_mean >= minEffectDelta,
  }));

  const anyUnderpowered = holmAdjusted.some((r) => !r.can_reach_alpha);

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
    const failedDeltaRule = typeof refuteBelowDelta === "number"
      ? holmAdjusted.filter((r) => r.delta_mean < refuteBelowDelta)
      : [];
    const failedReverseRule = refuteOnReverseSignificant
      ? holmAdjusted.filter((r) => r.p_reverse !== null && r.p_reverse < alpha)
      : [];
    const refutationFired = requireAllRealArms
      ? failedDeltaRule.length > 0 || failedReverseRule.length > 0
      : failedDeltaRule.length === holmAdjusted.length || failedReverseRule.length === holmAdjusted.length;

    const passedArms = holmAdjusted.filter((r) => r.beats_sham);
    const claimPassed = requireAllRealArms
      ? passedArms.length === holmAdjusted.length
      : passedArms.length > 0;

    if (refutationFired) {
      verdict = "CLAIM_REFUTED";
      reason = failedReverseRule.length > 0
        ? `Registered reverse-direction falsifier fired on ${failedReverseRule.map((r) => r.id).join(", ")} (real arm significantly worse than sham).`
        : `Registered point-estimate falsifier fired: delta_mean < ${refuteBelowDelta} on ${failedDeltaRule.map((r) => `${r.id} (${r.delta_mean})`).join(", ")}.`;
    } else if (claimPassed) {
      verdict = "CLAIM_SUPPORTED";
      reason = `${passedArms.length}/${holmAdjusted.length} real arm(s) significantly beat the sham arm after Holm correction (alpha=${alpha}).`;
    } else {
      verdict = "INCONCLUSIVE";
      reason = anyUnderpowered
        ? `Inconclusive: design could not reach alpha=${alpha} (min_achievable_p >= required_alpha on ${holmAdjusted.filter((r) => !r.can_reach_alpha).map((r) => r.id).join(", ")}); non-significance is not refutation.`
        : `Inconclusive: only ${passedArms.length}/${holmAdjusted.length} real arm(s) cleared Holm-adjusted superiority over sham (alpha=${alpha}), and no registered refutation rule fired.`;
    }
  }

  return {
    verdict,
    reason,
    calibration_status: calibrationStatus,
    warnings,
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
