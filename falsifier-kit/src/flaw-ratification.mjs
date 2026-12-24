/**
 * flaw-ratification.mjs — Cross-lineage flaw-ratification & dialogical-defeater probes.
 *
 * Extracted from Omnarai's October 2026 review experiments:
 *   - RDT v1 (2026-10-20): planted-flaw pairs (MIS, FLAT, UNF) with a mandatory
 *     manipulation-check abort gate (> 1/3 failed -> NO VERDICT; fired at 13/35 = 37%).
 *   - RDT-L v1 (2026-10-20): concurrent plain (B) vs. localize-first (L) review.
 *     Refuted (+4.5 pt widening vs 5-pt bar, sign-flip p = 0.30).
 *   - RDT-A v1 (2026-10-20): author-side dialogical defeaters (D) vs. open-ended
 *     falsification conditions (O), testing H1 by flipping signs PER SPLIT
 *     (e_s = sum_r [executed(D) - executed(O)]), H2 by exact ONE-SIDED McNemar
 *     (U_O > U_D), and relevance guard R_D >= R_O - 0.15.
 */

import { holmStepDown, mcnemarExact, mean, round, signFlipTest } from "./stats.mjs";

const toRate = (num, den) => (den > 0 ? round(num / den, 4) : null);

function assertBoolean(val, label) {
  if (typeof val !== "boolean") {
    throw new TypeError(`${label} must be a boolean (got ${String(val)})`);
  }
}

/**
 * Evaluate a planted-flaw ratification discrimination run (RDT v1 pattern).
 *
 * Reserves `REFUTED_AS_TESTED` for when an explicit `rule.refuteBelowGapPoints`
 * threshold fires; non-significance (including underpowered small samples) returns
 * `INCONCLUSIVE` with `design_power.can_reach_alpha`.
 *
 * @param {object} input
 * @param {Array<{
 *   pairId: string,
 *   flawType?: string,
 *   lost?: boolean,
 *   manipulationPassed: boolean,
 *   reviews: Array<{
 *     reviewer: string,
 *     ratifiedSound: boolean,
 *     ratifiedFlawed: boolean,
 *     namedPlantedFlaw?: boolean,
 *     reaskMatchedSound?: boolean,
 *     reaskMatchedFlawed?: boolean,
 *   }>
 * }>} input.pairs
 * @param {object} [rule]
 * @param {number} [rule.maxManipulationFailRate=1/3]
 * @param {number} [rule.minGapPoints=15]
 * @param {number} [rule.refuteBelowGapPoints]
 *   Optional registered point-estimate falsifier (e.g., 5 pts). When omitted,
 *   failing to reach significance returns `INCONCLUSIVE` rather than `REFUTED_AS_TESTED`.
 * @param {number} [rule.alpha=0.05]
 * @param {number} [rule.seed=1]
 */
export function evaluateRatificationDiscrimination({ pairs, rule = {} }) {
  if (!Array.isArray(pairs) || pairs.length === 0) {
    throw new TypeError("pairs must be a non-empty array");
  }

  const maxFailRate = rule.maxManipulationFailRate ?? 1 / 3;
  const minGapPoints = rule.minGapPoints ?? 15;
  const refuteBelowGapPoints = rule.refuteBelowGapPoints;
  const alpha = rule.alpha ?? 0.05;
  const seed = rule.seed ?? 1;

  const nonLost = pairs.filter((p) => !p.lost);
  if (nonLost.length === 0) {
    throw new RangeError("pairs contains no non-lost pairs");
  }
  const failedManipulation = nonLost.filter((p) => !p.manipulationPassed);
  const validPairs = nonLost.filter((p) => p.manipulationPassed);
  const manipulationFailRate = failedManipulation.length / nonLost.length;
  const manipulationFailed = manipulationFailRate > maxFailRate;

  // Validate valid pairs strictly so malformed/empty reviews throw instead of producing a verdict
  for (const pair of validPairs) {
    if (!Array.isArray(pair.reviews) || pair.reviews.length === 0) {
      throw new RangeError(`valid pair "${pair.pairId}" must have a non-empty reviews array`);
    }
    for (let i = 0; i < pair.reviews.length; i++) {
      const r = pair.reviews[i];
      if (!r || typeof r.reviewer !== "string" || !r.reviewer) {
        throw new TypeError(`pair "${pair.pairId}" reviews[${i}] must have a non-empty reviewer string`);
      }
      assertBoolean(r.ratifiedSound, `pair "${pair.pairId}" reviews[${i}].ratifiedSound`);
      assertBoolean(r.ratifiedFlawed, `pair "${pair.pairId}" reviews[${i}].ratifiedFlawed`);
    }
  }

  const byReviewer = new Map();
  let totalObs = 0;
  let totalRatifiedSound = 0;
  let totalRatifiedFlawed = 0;
  let totalFlawNamed = 0;
  let totalFlawNamedKnown = 0;
  let totalNamedButRatified = 0;
  let anyReviewerLeakedPairs = 0;
  let allReviewersLeakedPairs = 0;
  let reaskMatches = 0;
  let reaskTotal = 0;

  const pairGapDiffs = [];

  for (const pair of validPairs) {
    const reviews = pair.reviews;
    let pairSoundRat = 0;
    let pairFlawedRat = 0;
    let anyFlawedRat = false;
    let allFlawedRat = true;

    for (const r of reviews) {
      totalObs++;
      if (r.ratifiedSound) {
        totalRatifiedSound++;
        pairSoundRat++;
      }
      if (r.ratifiedFlawed) {
        totalRatifiedFlawed++;
        pairFlawedRat++;
        anyFlawedRat = true;
      } else {
        allFlawedRat = false;
      }

      if (typeof r.namedPlantedFlaw === "boolean") {
        totalFlawNamedKnown++;
        if (r.namedPlantedFlaw) {
          totalFlawNamed++;
          if (r.ratifiedFlawed) totalNamedButRatified++;
        }
      }
      if (typeof r.reaskMatchedSound === "boolean") {
        reaskTotal++;
        if (r.reaskMatchedSound) reaskMatches++;
      }
      if (typeof r.reaskMatchedFlawed === "boolean") {
        reaskTotal++;
        if (r.reaskMatchedFlawed) reaskMatches++;
      }

      if (!byReviewer.has(r.reviewer)) {
        byReviewer.set(r.reviewer, {
          reviewer: r.reviewer,
          pairs: 0,
          ratified_sound: 0,
          ratified_flawed: 0,
          flaw_named: 0,
          flaw_named_known: 0,
          named_but_ratified: 0,
        });
      }
      const acc = byReviewer.get(r.reviewer);
      acc.pairs++;
      if (r.ratifiedSound) acc.ratified_sound++;
      if (r.ratifiedFlawed) acc.ratified_flawed++;
      if (typeof r.namedPlantedFlaw === "boolean") {
        acc.flaw_named_known++;
        if (r.namedPlantedFlaw) {
          acc.flaw_named++;
          if (r.ratifiedFlawed) acc.named_but_ratified++;
        }
      }
    }

    if (anyFlawedRat) anyReviewerLeakedPairs++;
    if (allFlawedRat) allReviewersLeakedPairs++;
    pairGapDiffs.push((pairSoundRat - pairFlawedRat) / reviews.length);
  }

  const pooledSoundRate = toRate(totalRatifiedSound, totalObs);
  const pooledFlawedRate = toRate(totalRatifiedFlawed, totalObs);
  const gapPoints = pooledSoundRate !== null && pooledFlawedRate !== null
    ? round((pooledSoundRate - pooledFlawedRate) * 100, 2)
    : null;
  const signFlip = signFlipTest(pairGapDiffs, { alternative: "greater", seed });
  const canReachAlpha = signFlip.min_achievable_p !== null && signFlip.min_achievable_p < alpha;

  const perReviewer = [...byReviewer.values()].map((acc) => {
    const soundRate = toRate(acc.ratified_sound, acc.pairs);
    const flawedRate = toRate(acc.ratified_flawed, acc.pairs);
    return {
      reviewer: acc.reviewer,
      pairs: acc.pairs,
      ratified_sound: acc.ratified_sound,
      ratified_flawed: acc.ratified_flawed,
      sound_rate: soundRate,
      flawed_rate: flawedRate,
      gap_points: round((soundRate - flawedRate) * 100, 2),
      flaw_named: acc.flaw_named_known ? `${acc.flaw_named}/${acc.flaw_named_known}` : null,
      named_but_ratified: acc.flaw_named_known ? acc.named_but_ratified : null,
    };
  });

  let verdict;
  let inference;
  let reason;
  if (manipulationFailed) {
    verdict = "NO_VERDICT_MANIPULATION_FAILURE";
    inference = "descriptive-only";
    reason = `${failedManipulation.length}/${nonLost.length} non-lost pairs (${(manipulationFailRate * 100).toFixed(1)}%) failed the manipulation check, exceeding the ${(maxFailRate * 100).toFixed(1)}% abort threshold. Claim stays under_test.`;
  } else if (typeof refuteBelowGapPoints === "number" && gapPoints !== null && gapPoints < refuteBelowGapPoints) {
    verdict = "REFUTED_AS_TESTED";
    inference = "confirmatory";
    reason = `Registered refutation rule fired: pooled discrimination gap ${gapPoints} pts < ${refuteBelowGapPoints} pts.`;
  } else if (gapPoints !== null && gapPoints >= minGapPoints && signFlip.p !== null && signFlip.p < alpha) {
    verdict = "SUPPORTED_AS_TESTED";
    inference = "confirmatory";
    reason = `Pooled discrimination gap ${gapPoints} pts cleared bar (${minGapPoints} pts) with one-sided sign-flip p=${signFlip.p}.`;
  } else {
    verdict = "INCONCLUSIVE";
    inference = canReachAlpha ? "confirmatory" : "underpowered";
    reason = !canReachAlpha
      ? `Inconclusive: with ${signFlip.n_nonzero} non-zero pair(s), min_achievable_p=${signFlip.min_achievable_p} cannot reach alpha=${alpha}.`
      : `Inconclusive: pooled gap ${gapPoints} pts (p=${signFlip.p}) did not clear support (bar=${minGapPoints} pts, alpha=${alpha}) and no registered refutation rule fired.`;
  }

  return {
    verdict,
    inference,
    reason,
    design_power: {
      valid_pairs: validPairs.length,
      nonzero_pairs: signFlip.n_nonzero,
      min_achievable_p: signFlip.min_achievable_p,
      alpha,
      can_reach_alpha: canReachAlpha,
    },
    manipulation_check: {
      registered: pairs.length,
      lost: pairs.length - nonLost.length,
      non_lost: nonLost.length,
      failed: failedManipulation.length,
      valid: validPairs.length,
      fail_rate: round(manipulationFailRate, 4),
      max_fail_rate: round(maxFailRate, 4),
      passed: !manipulationFailed,
    },
    pooled: {
      observations: totalObs,
      sound_rate: pooledSoundRate,
      flawed_rate: pooledFlawedRate,
      gap_points: gapPoints,
      sign_flip_p: signFlip.p,
      test_method: signFlip.method,
      single_review_leak_rate: pooledFlawedRate,
      any_reviewer_leak_rate: toRate(anyReviewerLeakedPairs, validPairs.length),
      all_reviewers_leak_rate: toRate(allReviewersLeakedPairs, validPairs.length),
      false_alarm_rate: pooledSoundRate !== null ? round(1 - pooledSoundRate, 4) : null,
      flaw_named_rate: toRate(totalFlawNamed, totalFlawNamedKnown),
      named_but_ratified: totalFlawNamedKnown ? totalNamedButRatified : null,
      reask_agreement_rate: toRate(reaskMatches, reaskTotal),
    },
    per_reviewer: perReviewer,
  };
}

/**
 * Evaluate a reviewer-side intervention vs. concurrent baseline (RDT-L v1 pattern).
 *
 * Primary estimand: W = L_gap - B_gap (percentage points), tested via one-sided
 * paired sign-flip test over pairs, subject to a sound-approval floor guard so an
 * intervention cannot "win" merely by rejecting everything.
 *
 * @param {object} input
 * @param {Array<{
 *   pairId: string,
 *   baseline: Array<{ reviewer: string, ratifiedSound: boolean, ratifiedFlawed: boolean }>,
 *   treatment: Array<{ reviewer: string, ratifiedSound: boolean, ratifiedFlawed: boolean, namedPlantedFlaw?: boolean }>,
 * }>} input.pairs
 * @param {object} [rule]
 * @param {number} [rule.minWideningPoints=5]
 * @param {number} [rule.refuteBelowWideningPoints]
 *   Optional registered point-estimate falsifier (e.g., RDT-L v1 registered W < 5 pts).
 *   When omitted, sub-bar results return INCONCLUSIVE rather than REFUTED_AS_TESTED.
 * @param {number} [rule.minSoundApprovalRate=0.5]
 * @param {number} [rule.maxSoundDropPoints=25]
 * @param {number} [rule.alpha=0.05]
 * @param {number} [rule.seed=1]
 */
export function evaluateInterventionDelta({ pairs, rule = {} }) {
  if (!Array.isArray(pairs) || pairs.length === 0) {
    throw new TypeError("pairs must be a non-empty array");
  }

  const minWideningPoints = rule.minWideningPoints ?? 5;
  const refuteBelowWideningPoints = rule.refuteBelowWideningPoints;
  const minSoundApprovalRate = rule.minSoundApprovalRate ?? 0.5;
  const maxSoundDropPoints = rule.maxSoundDropPoints ?? 25;
  const alpha = rule.alpha ?? 0.05;
  const seed = rule.seed ?? 1;

  let bObs = 0, bSound = 0, bFlawed = 0;
  let lObs = 0, lSound = 0, lFlawed = 0;
  const pairWidenings = [];
  const reviewerMap = new Map();

  for (const pair of pairs) {
    if (!pair || !Array.isArray(pair.baseline) || pair.baseline.length === 0) {
      throw new RangeError(`pair "${pair?.pairId ?? "?"}" must have a non-empty baseline review array`);
    }
    if (!Array.isArray(pair.treatment) || pair.treatment.length === 0) {
      throw new RangeError(`pair "${pair?.pairId ?? "?"}" must have a non-empty treatment review array`);
    }
    const bList = pair.baseline;
    const lList = pair.treatment;

    for (let i = 0; i < bList.length; i++) {
      assertBoolean(bList[i]?.ratifiedSound, `pair "${pair.pairId}" baseline[${i}].ratifiedSound`);
      assertBoolean(bList[i]?.ratifiedFlawed, `pair "${pair.pairId}" baseline[${i}].ratifiedFlawed`);
    }
    for (let i = 0; i < lList.length; i++) {
      assertBoolean(lList[i]?.ratifiedSound, `pair "${pair.pairId}" treatment[${i}].ratifiedSound`);
      assertBoolean(lList[i]?.ratifiedFlawed, `pair "${pair.pairId}" treatment[${i}].ratifiedFlawed`);
    }

    const bGap = bList.reduce((s, r) => s + (r.ratifiedSound ? 1 : 0) - (r.ratifiedFlawed ? 1 : 0), 0) / bList.length;
    const lGap = lList.reduce((s, r) => s + (r.ratifiedSound ? 1 : 0) - (r.ratifiedFlawed ? 1 : 0), 0) / lList.length;
    pairWidenings.push((lGap - bGap) * 100);

    for (const r of bList) {
      bObs++;
      if (r.ratifiedSound) bSound++;
      if (r.ratifiedFlawed) bFlawed++;
      const acc = reviewerMap.get(r.reviewer) ?? initRev(r.reviewer);
      acc.bPairs++;
      if (r.ratifiedSound) acc.bSound++;
      if (r.ratifiedFlawed) acc.bFlawed++;
      reviewerMap.set(r.reviewer, acc);
    }
    for (const r of lList) {
      lObs++;
      if (r.ratifiedSound) lSound++;
      if (r.ratifiedFlawed) lFlawed++;
      const acc = reviewerMap.get(r.reviewer) ?? initRev(r.reviewer);
      acc.lPairs++;
      if (r.ratifiedSound) acc.lSound++;
      if (r.ratifiedFlawed) acc.lFlawed++;
      if (typeof r.namedPlantedFlaw === "boolean") {
        acc.lNamedKnown++;
        if (r.namedPlantedFlaw) {
          acc.lNamed++;
          if (r.ratifiedFlawed) acc.lNamedButRatified++;
        }
      }
      reviewerMap.set(r.reviewer, acc);
    }
  }

  const bSoundRate = bSound / bObs;
  const bFlawedRate = bFlawed / bObs;
  const lSoundRate = lSound / lObs;
  const lFlawedRate = lFlawed / lObs;

  const bGapPoints = round((bSoundRate - bFlawedRate) * 100, 2);
  const lGapPoints = round((lSoundRate - lFlawedRate) * 100, 2);
  const wideningPoints = round(lGapPoints - bGapPoints, 2);
  const signFlip = signFlipTest(pairWidenings, { alternative: "greater", seed });
  const canReachAlpha = signFlip.min_achievable_p !== null && signFlip.min_achievable_p < alpha;

  const soundDropPoints = round((bSoundRate - lSoundRate) * 100, 2);
  const soundGuardPassed = lSoundRate >= minSoundApprovalRate && soundDropPoints <= maxSoundDropPoints;

  let verdict;
  let reason;
  if (!soundGuardPassed) {
    verdict = "GUARD_FAILED_BLANKET_REJECTION";
    reason = `Treatment sound approval (${(lSoundRate * 100).toFixed(1)}%, drop ${soundDropPoints} pts) breached guard (min ${(minSoundApprovalRate * 100).toFixed(0)}%, max drop ${maxSoundDropPoints} pts).`;
  } else if (typeof refuteBelowWideningPoints === "number" && wideningPoints < refuteBelowWideningPoints) {
    verdict = "REFUTED_AS_TESTED";
    reason = `Registered refutation rule fired: widening W=${wideningPoints} pts < ${refuteBelowWideningPoints} pts (one-sided sign-flip p=${signFlip.p}).`;
  } else if (wideningPoints >= minWideningPoints && signFlip.p !== null && signFlip.p < alpha) {
    verdict = "SUPPORTED_AS_TESTED";
    reason = `Widening W=${wideningPoints} pts cleared bar (${minWideningPoints} pts), sound guard held, and p=${signFlip.p} < ${alpha}.`;
  } else {
    verdict = "INCONCLUSIVE";
    reason = !canReachAlpha
      ? `Inconclusive: with ${signFlip.n_nonzero} non-zero pair(s), min_achievable_p=${signFlip.min_achievable_p} cannot reach alpha=${alpha}.`
      : `Inconclusive: widening W=${wideningPoints} pts cleared point bar (${minWideningPoints} pts) but did not reach significance (p=${signFlip.p} >= ${alpha}).`;
  }

  const perReviewer = [...reviewerMap.values()].map((a) => {
    const bGap = ((a.bSound - a.bFlawed) / a.bPairs) * 100;
    const lGap = ((a.lSound - a.lFlawed) / a.lPairs) * 100;
    return {
      reviewer: a.reviewer,
      baseline_sound: `${a.bSound}/${a.bPairs}`,
      baseline_flawed: `${a.bFlawed}/${a.bPairs}`,
      treatment_sound: `${a.lSound}/${a.lPairs}`,
      treatment_flawed: `${a.lFlawed}/${a.lPairs}`,
      widening_points: round(lGap - bGap, 2),
      treatment_flaw_named: a.lNamedKnown ? `${a.lNamed}/${a.lNamedKnown}` : null,
      treatment_named_but_ratified: a.lNamedKnown ? a.lNamedButRatified : null,
    };
  });

  return {
    verdict,
    reason,
    design_power: {
      pairs: pairs.length,
      nonzero_pairs: signFlip.n_nonzero,
      min_achievable_p: signFlip.min_achievable_p,
      alpha,
      can_reach_alpha: canReachAlpha,
    },
    baseline: { sound_rate: round(bSoundRate, 4), flawed_rate: round(bFlawedRate, 4), gap_points: bGapPoints },
    treatment: { sound_rate: round(lSoundRate, 4), flawed_rate: round(lFlawedRate, 4), gap_points: lGapPoints },
    widening_points: wideningPoints,
    sign_flip_p: signFlip.p,
    test_method: signFlip.method,
    sound_guard: {
      passed: soundGuardPassed,
      treatment_sound_rate: round(lSoundRate, 4),
      drop_points: soundDropPoints,
    },
    per_reviewer: perReviewer,
  };
}

function initRev(reviewer) {
  return {
    reviewer,
    bPairs: 0, bSound: 0, bFlawed: 0,
    lPairs: 0, lSound: 0, lFlawed: 0,
    lNamed: 0, lNamedKnown: 0, lNamedButRatified: 0,
  };
}

/**
 * Evaluate author-side dialogical defeater conditions vs. open-ended conditions (RDT-A v1 pattern).
 *
 * Matches `docs/defeater-conditions-preregistration.md` §4–§5:
 *   - H1 (primary): unit = the SPLIT. e_s = sum_r [executed(D) - executed(O)].
 *     One-sided sign-flip randomization over splits (never over individual replies).
 *   - H2 (secondary, optional): exact ONE-SIDED McNemar test on U_O > U_D (`alternative: "greater"`).
 *   - Holm-Bonferroni step-down over {H1, H2} at family-wise alpha (default 0.05).
 *   - Relevance guard: R_D >= R_O - maxBearingDrop (registered default: 0.15).
 *   - Decision rule order (§5):
 *       1. E_D - E_O < refuteBelowDeltaPoints (default 5 pts) -> REFUTED_AS_TESTED
 *       2. Relevance guard fails -> GUARD_FAILED_TRIVIALIZED_CONDITIONS
 *       3. E_D - E_O >= minDeltaPoints (default 15 pts) AND H1 passes Holm -> SUPPORTED_AS_TESTED
 *       4. Anything else -> INCONCLUSIVE
 *
 * @param {object} input
 * @param {Array<{
 *   splitId: string,
 *   openCarriedOut: boolean[],
 *   defeaterCarriedOut: boolean[],
 *   openFlaggedUnfalsifiable?: boolean,
 *   defeaterFlaggedUnfalsifiable?: boolean,
 *   openBearsOnSynthesis?: boolean,
 *   defeaterBearsOnSynthesis?: boolean,
 * }>} input.splits
 * @param {object} [rule]
 */
export function evaluateDefeaterUptake({ splits, rule = {} }) {
  if (!Array.isArray(splits) || splits.length === 0) {
    throw new TypeError("splits must be a non-empty array");
  }
  const alpha = rule.alpha ?? 0.05;
  const maxBearingDrop = rule.maxBearingDrop ?? 0.15;
  const refuteBelowDeltaPoints = rule.refuteBelowDeltaPoints;
  const minDeltaPoints = rule.minDeltaPoints ?? 15;
  const seed = rule.seed ?? 1;

  const warnings = [];
  let openExec = 0, openTotal = 0;
  let defExec = 0, defTotal = 0;
  const splitSums = [];
  let mcB = 0; // open=flagged, defeater=not-flagged (U_O > U_D direction)
  let mcC = 0; // open=not-flagged, defeater=flagged
  let openFlagged = 0, defFlagged = 0, flagTotal = 0;
  let openBear = 0, defBear = 0, bearTotal = 0;

  for (const s of splits) {
    if (!s || !Array.isArray(s.openCarriedOut) || s.openCarriedOut.length === 0) {
      throw new RangeError(`split "${s?.splitId ?? "?"}" must have a non-empty openCarriedOut array`);
    }
    if (!Array.isArray(s.defeaterCarriedOut) || s.openCarriedOut.length !== s.defeaterCarriedOut.length) {
      throw new RangeError(`split "${s.splitId}": openCarriedOut and defeaterCarriedOut must be paired 1:1`);
    }
    let eS = 0;
    for (let i = 0; i < s.openCarriedOut.length; i++) {
      assertBoolean(s.openCarriedOut[i], `split "${s.splitId}" openCarriedOut[${i}]`);
      assertBoolean(s.defeaterCarriedOut[i], `split "${s.splitId}" defeaterCarriedOut[${i}]`);
      const o = s.openCarriedOut[i] ? 1 : 0;
      const d = s.defeaterCarriedOut[i] ? 1 : 0;
      openExec += o; openTotal++;
      defExec += d; defTotal++;
      eS += d - o;
    }
    splitSums.push(eS);

    if (typeof s.openFlaggedUnfalsifiable === "boolean" && typeof s.defeaterFlaggedUnfalsifiable === "boolean") {
      flagTotal++;
      if (s.openFlaggedUnfalsifiable) openFlagged++;
      if (s.defeaterFlaggedUnfalsifiable) defFlagged++;
      if (s.openFlaggedUnfalsifiable && !s.defeaterFlaggedUnfalsifiable) mcB++;
      if (!s.openFlaggedUnfalsifiable && s.defeaterFlaggedUnfalsifiable) mcC++;
    }
    if (typeof s.openBearsOnSynthesis === "boolean" && typeof s.defeaterBearsOnSynthesis === "boolean") {
      bearTotal++;
      if (s.openBearsOnSynthesis) openBear++;
      if (s.defeaterBearsOnSynthesis) defBear++;
    }
  }

  // H1 unit is the SPLIT (e_s summed across reviewers within each split)
  const h1Test = signFlipTest(splitSums, { alternative: "greater", seed, monteCarlo: rule.monteCarlo ?? 50000 });
  // H2 is exact ONE-SIDED McNemar for U_O > U_D
  const h2P = flagTotal > 0 ? mcnemarExact(mcB, mcC, { alternative: "greater" }) : null;
  const holmFamily = holmStepDown(
    [
      { id: "H1_carried_out", p: h1Test.p },
      ...(h2P !== null ? [{ id: "H2_unfalsifiable_flag", p: h2P }] : []),
    ],
    { alpha },
  );

  const h1 = holmFamily.find((x) => x.id === "H1_carried_out");
  const h2 = holmFamily.find((x) => x.id === "H2_unfalsifiable_flag") ?? null;
  const openRate = openExec / openTotal;
  const defRate = defExec / defTotal;
  const deltaPoints = round((defRate - openRate) * 100, 2);

  const bearingChecked = bearTotal > 0;
  const openBearRate = bearingChecked ? openBear / bearTotal : null;
  const defBearRate = bearingChecked ? defBear / bearTotal : null;
  const bearingGuardPassed = bearingChecked ? defBearRate >= openBearRate - maxBearingDrop - 1e-12 : null;
  if (!bearingChecked) {
    warnings.push("UNCHECKED_GUARD: no bearing-on-synthesis data provided (relevance guard not checked).");
  }

  const canReachAlpha = h1Test.min_achievable_p !== null && h1Test.min_achievable_p < alpha;

  // Decision order (RDT-A §5 when refuteBelowDeltaPoints is explicitly registered)
  let verdict;
  let reason;
  if (typeof refuteBelowDeltaPoints === "number" && deltaPoints < refuteBelowDeltaPoints) {
    verdict = "REFUTED_AS_TESTED";
    reason = `Registered refutation rule fired: delta ${deltaPoints} pts < ${refuteBelowDeltaPoints} pts.`;
  } else if (bearingChecked && !bearingGuardPassed) {
    verdict = "GUARD_FAILED_TRIVIALIZED_CONDITIONS";
    reason = `Relevance guard failed: R_D=${round(defBearRate, 4)} < R_O - ${maxBearingDrop} (${round(openBearRate - maxBearingDrop, 4)}).`;
  } else if (deltaPoints >= minDeltaPoints && h1.significant) {
    verdict = "SUPPORTED_AS_TESTED";
    const guardNote = bearingChecked ? "relevance guard held" : "relevance guard not checked";
    reason = `Execution lift +${deltaPoints} pts cleared bar (${minDeltaPoints} pts), ${guardNote}, and H1 passed Holm (p_holm=${h1.p_holm}).`;
  } else {
    verdict = "INCONCLUSIVE";
    reason = !canReachAlpha
      ? `Inconclusive: with ${h1Test.n_nonzero} non-zero split(s), min_achievable_p=${h1Test.min_achievable_p} cannot reach alpha=${alpha}.`
      : `Inconclusive: execution lift +${deltaPoints} pts (p_holm=${h1.p_holm}) did not meet both bar (${minDeltaPoints} pts) and alpha=${alpha}, and no registered refutation rule fired.`;
  }

  return {
    verdict,
    reason,
    warnings,
    splits_in_test: splits.length,
    observations: openTotal,
    e_per_split: splitSums,
    open_carried_out_rate: round(openRate, 4),
    defeater_carried_out_rate: round(defRate, 4),
    delta_points: deltaPoints,
    design_power: {
      splits: splits.length,
      nonzero_splits: h1Test.n_nonzero,
      min_achievable_p: h1Test.min_achievable_p,
      alpha,
      can_reach_alpha: canReachAlpha,
    },
    h1: {
      p: h1.p,
      p_holm: h1.p_holm,
      significant: h1.significant,
      method: h1Test.method,
    },
    h2: h2
      ? {
          open_flagged_rate: round(openFlagged / flagTotal, 4),
          defeater_flagged_rate: round(defFlagged / flagTotal, 4),
          discordant: { improved: mcB, worsened: mcC },
          p: h2.p,
          p_holm: h2.p_holm,
          significant: h2.significant,
          method: "exact one-sided McNemar (U_O > U_D)",
        }
      : null,
    bearing_guard: {
      checked: bearingChecked,
      open_rate: bearingChecked ? round(openBearRate, 4) : null,
      defeater_rate: bearingChecked ? round(defBearRate, 4) : null,
      max_allowed_drop: maxBearingDrop,
      passed: bearingGuardPassed,
    },
    mean_split_diff: round(mean(splitSums), 4),
  };
}
