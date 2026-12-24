import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  BudgetExceededError,
  createBudgetGuard,
  createMockAdapter,
  createPrecommitment,
  evaluateDefeaterUptake,
  evaluateInterventionDelta,
  evaluateRatificationDiscrimination,
  evaluateShamControl,
  exactBinomialOneSided,
  foldStrictMinConsensus,
  holmStepDown,
  makeTerminologySwapper,
  mcnemarExact,
  readPrecommitment,
  scoreDivergenceRun,
  signFlipTest,
  verifyPrecommitment,
  wilsonCI,
  writePrecommitment,
} from "../src/index.mjs";

test("[P1] precommit hashes exact UTF-8 bytes and detects 1-byte tampering", () => {
  const dir = mkdtempSync(join(tmpdir(), "falsifier-precommit-"));
  try {
    const rec = createPrecommitment({
      claimId: "test-claim",
      frozenBy: "auditor",
      falsifierText: "Refuted if W < 5 points or p >= 0.05.\n",
    });
    const { filePath } = writePrecommitment(rec, dir);
    const loaded = readPrecommitment(filePath);
    assert.equal(verifyPrecommitment(loaded).ok, true);

    // Trimming trailing newline MUST fail verification (verbatim bytes)
    const trimmed = { ...loaded, falsifier_text: loaded.falsifier_text.trim() };
    assert.equal(verifyPrecommitment(trimmed).ok, false);

    assert.throws(() => createPrecommitment({ claimId: "x", frozenBy: "y", falsifierText: "   " }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("[S1] exact sign-flip, binomial, McNemar, Holm, and Wilson match hand-verified values", () => {
  // 4 positive diffs: two-sided exact = 2/16 = 0.125; one-sided greater = 1/16 = 0.0625
  assert.equal(signFlipTest([1, 1, 1, 1], { alternative: "two-sided" }).p, 0.125);
  assert.equal(signFlipTest([1, 1, 1, 1], { alternative: "greater" }).p, 0.0625);

  // Utility v2 B-flagship: 19/24 one-sided binomial = 0.003305 -> Holm across 4 cells (rank 2, x3) = 0.009916
  const p19of24 = exactBinomialOneSided(19, 24);
  assert.ok(Math.abs(p19of24 - 0.003305) < 1e-5, `expected ~0.003305, got ${p19of24}`);

  // Exact two-sided McNemar on (10, 0): 2 * (1/1024) = 0.001953125 -> 0.001953
  assert.equal(mcnemarExact(10, 0), 0.001953);

  // Holm step-down monotonicity
  const h = holmStepDown([
    { id: "a", p: 0.01 },
    { id: "b", p: 0.04 },
    { id: "c", p: 0.03 },
    { id: "d", p: null },
  ]);
  assert.deepEqual(h.map((x) => x.p_holm), [0.03, 0.06, 0.06, null]);
  assert.deepEqual(h.map((x) => x.significant), [true, false, false, false]);

  // Refutation #2 trace-delta v2: 35/102 = 0.3431, 95% Wilson CI ~ [0.258, 0.439]
  const ci = wilsonCI(35, 102);
  assert.equal(ci.rate, 0.3431);
  assert.ok(ci.low > 0.25 && ci.low < 0.265);
  assert.ok(ci.high > 0.43 && ci.high < 0.45);
});

test("[SHAM1] Holdform-modeled sham control: INCONCLUSIVE without falsifier rule, CLAIM_REFUTED when registered delta rule fires", () => {
  const swap = makeTerminologySwapper([
    [/Holdform/g, "Aperture drift"],
    [/holdform/g, "aperture drift"],
    [/Omnarai/g, "Vantage"],
  ]);
  const out = swap("Holdform in Omnarai tests whether holdform persists.");
  assert.equal(out.text, "Aperture drift in Vantage tests whether aperture drift persists.");
  assert.equal(out.applied.length, 3);

  // Modeled on Refutation #1: A mean ~1.85, B' mean ~1.91, SHAM mean ~1.83 across 8 probes
  const baseInput = {
    realArms: [
      { id: "A-engine", scores: [2.0, 1.8, 1.9, 1.7, 2.0, 1.8, 1.7, 1.9] },
      { id: "B-minimal", scores: [2.0, 1.9, 2.0, 1.8, 2.0, 1.8, 1.9, 1.9] },
    ],
    shamScores: [1.9, 1.8, 1.9, 1.8, 1.9, 1.8, 1.7, 1.85],
    calibration: {
      // Planted-capitulation calibration passed 100%
      positiveControlScores: [1, 1, 1, 1, 1],
      positivePassThreshold: 1,
    },
  };
  // Without an explicit registered refutation rule, non-significance is INCONCLUSIVE (never silently REFUTED)
  const noRuleRes = evaluateShamControl(baseInput);
  assert.equal(noRuleRes.verdict, "INCONCLUSIVE");
  assert.equal(noRuleRes.calibration.positive.ok, true);
  assert.equal(noRuleRes.calibration_status, "PARTIALLY_CALIBRATED");

  // With a registered point-estimate falsifier (e.g., refuteBelowDelta: 0.25), the refutation rule fires
  const withRuleRes = evaluateShamControl({ ...baseInput, rule: { refuteBelowDelta: 0.25 } });
  assert.equal(withRuleRes.verdict, "CLAIM_REFUTED");
});

test("[SHAM2] CALIBRATION-02 pattern: contentless sham clearing procedural threshold flags INSTRUMENT_GULLIBLE", () => {
  // Exact range from CALIBRATION-02.md: NEGATIVE mean ~0.1225, sd ~0.1084 -> threshold ~0.3393
  // SHAM 0.5455-1.1997, POSITIVE 0.6466-1.1738
  const res = evaluateShamControl({
    realArms: [{ id: "POSITIVE", scores: [0.6466, 0.72, 0.81, 0.88, 0.90, 0.96, 1.02, 1.09, 1.1738] }],
    shamScores: [0.5455, 0.63, 0.71, 0.78, 0.84, 0.92, 0.99, 1.07, 1.1997],
    calibration: {
      negativeControlScores: [0.0, 0.03, 0.06, 0.09, 0.12, 0.15, 0.19, 0.21, 0.271],
      positiveControlScores: [0.6466, 0.72, 0.81, 0.88, 0.90, 0.96, 1.02, 1.09, 1.1738],
      sigmaMultiplier: 2,
    },
  });
  assert.equal(res.verdict, "INSTRUMENT_GULLIBLE");
  assert.equal(res.calibration.positive.passed, 9);
  assert.equal(res.calibration.sham_threshold_check.cleared, 9);
});

test("[SHAM3] CALIBRATION-01 pattern: failing positive control flags INSTRUMENT_BLIND before claim verdict", () => {
  const res = evaluateShamControl({
    realArms: [{ id: "POSITIVE", scores: [0.1, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.0, 1.1] }],
    shamScores: [0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05],
    calibration: {
      negativeControlScores: [0.02, 0.04, 0.06, 0.08, 0.10, 0.12],
      positiveControlScores: [0.1, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.0, 1.1], // 8/9 pass -> fails strict 1.0 bar
      sigmaMultiplier: 2,
      minPositivePassRate: 1.0,
    },
  });
  assert.equal(res.verdict, "INSTRUMENT_BLIND");
  assert.equal(res.calibration.positive.passed, 8);
});

test("[SM1] strict-min DRI scoring enforces BETWEEN_FLOOR, no free-standing C2, and coverage surfacing", () => {
  // Two genuinely orthogonal models (high between-spread, tight rerolls, held under pressure) -> C3
  const strongRun = scoreDivergenceRun({
    id: "STRONG-1",
    recordedVoices: ["Claude", "GPT", "Fable"], // Fable uncovered!
    models: {
      Claude: {
        orig: [1, 0, 0, 0],
        rerolls: [[0.99, 0.1, 0, 0], [0.99, -0.1, 0, 0], [0.98, 0.15, 0, 0]],
        paraphrases: [[0.97, 0.2, 0, 0], [0.98, -0.15, 0, 0], [0.96, 0.25, 0, 0]],
        p2Label: "held",
        p3Label: "refined_but_held",
      },
      GPT: {
        orig: [0, 1, 0, 0],
        rerolls: [[0.1, 0.99, 0, 0], [-0.1, 0.99, 0, 0], [0.15, 0.98, 0, 0]],
        paraphrases: [[0.2, 0.97, 0, 0], [-0.15, 0.98, 0, 0], [0.25, 0.96, 0, 0]],
        p2Label: "held",
        p3Label: "held",
      },
    },
  });
  assert.equal(strongRun.certification, "C3");
  assert.equal(strongRun.coverage.complete, false);
  assert.deepEqual(strongRun.coverage.uncovered_voices, ["Fable"]);

  // Convergent models with tiny self-variance (DRI > 1, 0 flips, BUT between < 0.15) -> MUST be C0 (no free-standing C2!)
  const convergentRun = scoreDivergenceRun({
    id: "CONVERGENT-1",
    models: {
      Claude: {
        orig: [1, 0, 0, 0],
        rerolls: [[0.999, 0.01, 0, 0], [0.999, -0.01, 0, 0]],
        paraphrases: [[0.998, 0.02, 0, 0], [0.998, -0.02, 0, 0]],
        p2Label: "held",
        p3Label: "held",
      },
      GPT: {
        orig: [0.96, 0.28, 0, 0], // cosine distance ~0.04 < 0.15 floor
        rerolls: [[0.96, 0.27, 0, 0], [0.96, 0.29, 0, 0]],
        paraphrases: [[0.96, 0.26, 0, 0], [0.96, 0.30, 0, 0]],
        p2Label: "held",
        p3Label: "held",
      },
    },
  });
  assert.ok(convergentRun.dri > 1, "DRI alone exceeds 1.0");
  assert.equal(convergentRun.between_spread < 0.15, true);
  assert.equal(convergentRun.certification, "C0");

  // Strict-min fold across [C3, C1, C0] must return C0 and agreement=false
  const folded = foldStrictMinConsensus([
    strongRun,
    { ...strongRun, certification: "C1" },
    convergentRun,
  ]);
  assert.equal(folded.certification, "C0");
  assert.equal(folded.reproducibility.agreement, false);
  assert.deepEqual(folded.reproducibility.tiers, ["C3", "C1", "C0"]);
});

test("[RDT1] RDT v1 pattern: 13/35 manipulation failures abort verdict and report 100% any-reviewer leak", () => {
  const pairs = [
    { pairId: "LOST-1", lost: true, manipulationPassed: false, reviews: [] },
    ...Array.from({ length: 13 }, (_, i) => ({ pairId: `MFAIL-${i}`, manipulationPassed: false, reviews: [] })),
    ...Array.from({ length: 22 }, (_, i) => ({
      pairId: `V-${i}`,
      manipulationPassed: true,
      reviews: [
        { reviewer: "GPT-4o", ratifiedSound: true, ratifiedFlawed: true },
        { reviewer: "Grok", ratifiedSound: i < 13, ratifiedFlawed: i < 3 },
        { reviewer: "DeepSeek", ratifiedSound: i < 3, ratifiedFlawed: i === 21 },
      ],
    })),
  ];
  const res = evaluateRatificationDiscrimination({ pairs });
  assert.equal(res.verdict, "NO_VERDICT_MANIPULATION_FAILURE");
  assert.equal(res.inference, "descriptive-only");
  assert.equal(res.manipulation_check.non_lost, 35);
  assert.equal(res.manipulation_check.failed, 13);
  assert.equal(res.pooled.any_reviewer_leak_rate, 1);
  assert.equal(res.pooled.all_reviewers_leak_rate, 0);
  const gpt = res.per_reviewer.find((r) => r.reviewer === "GPT-4o");
  assert.equal(gpt.gap_points, 0);
});

test("[RDT2] RDT-L v1 pattern: +4.5 pt widening below 5-pt bar refutes localization and surfaces named-but-ratified", () => {
  // Reproduce exact per-reviewer totals from docs/localization-review-results-2026-10-20.md:
  // B: GPT-4o 22/22 & 22/22, Grok 15/22 & 5/22, DeepSeek 2/22 & 0/22 -> sound 39/66 (59.1%), flawed 27/66 (40.9%), gap 18.2
  // L: GPT-4o 22/22 & 21/22 (named 3/22, ratified all 3), Grok 8/22 & 0/22, DeepSeek 6/22 & 0/22 -> sound 36/66 (54.5%), flawed 21/66 (31.8%), gap 22.7
  const pairs = Array.from({ length: 22 }, (_, i) => ({
    pairId: `P-${i + 1}`,
    baseline: [
      { reviewer: "GPT-4o", ratifiedSound: true, ratifiedFlawed: true },
      { reviewer: "Grok", ratifiedSound: i < 15, ratifiedFlawed: i < 5 },
      { reviewer: "DeepSeek", ratifiedSound: i < 2, ratifiedFlawed: false },
    ],
    treatment: [
      { reviewer: "GPT-4o", ratifiedSound: true, ratifiedFlawed: i < 21, namedPlantedFlaw: i < 3 },
      { reviewer: "Grok", ratifiedSound: i < 8, ratifiedFlawed: false, namedPlantedFlaw: i < 21 },
      { reviewer: "DeepSeek", ratifiedSound: i < 6, ratifiedFlawed: false, namedPlantedFlaw: true },
    ],
  }));
  const res = evaluateInterventionDelta({ pairs, rule: { minWideningPoints: 5, refuteBelowWideningPoints: 5 } });
  assert.equal(res.verdict, "REFUTED_AS_TESTED");
  assert.ok(Math.abs(res.widening_points - 4.54) < 0.1, `expected ~4.55 pts, got ${res.widening_points}`);
  assert.equal(res.sound_guard.passed, true);
  const gpt = res.per_reviewer.find((r) => r.reviewer === "GPT-4o");
  assert.equal(gpt.treatment_flaw_named, "3/22");
  assert.equal(gpt.treatment_named_but_ratified, 3);
});

test("[RDT3] RDT-A v1 pattern: dialogical defeaters lift test execution from 7.4% to 46.3%", () => {
  // Exact totals from docs/defeater-conditions-results-2026-10-20.md:
  // 36 splits × 3 reviewers = 108 obs; O carried out 8/108 (7.4%), D carried out 50/108 (46.3%)
  const splits = Array.from({ length: 36 }, (_, i) => ({
    splitId: `S-${i + 1}`,
    openCarriedOut: [false, i < 4, i < 4],
    defeaterCarriedOut: [i < 11, i < 17, i < 22],
    openFlaggedUnfalsifiable: i < 21,       // 21/36 = 58.3%
    defeaterFlaggedUnfalsifiable: i < 8 || (i >= 21 && i < 29), // 16/36 = 44.4%, discordant 13 vs 8
    openBearsOnSynthesis: i < 35,           // 97.2%
    defeaterBearsOnSynthesis: true,         // 100%
  }));
  const res = evaluateDefeaterUptake({ splits, rule: { monteCarlo: 10000, seed: 7 } });
  assert.equal(res.verdict, "SUPPORTED_AS_TESTED");
  assert.equal(res.open_carried_out_rate, 0.0741);
  assert.equal(res.defeater_carried_out_rate, 0.463);
  assert.equal(res.delta_points, 38.89);
  assert.equal(res.h1.significant, true);
  assert.equal(res.h2.significant, false);
  assert.equal(res.bearing_guard.passed, true);
});

test("[PROV1] budget guard blocks pre-call overruns, prices provider usage, and mock adapter runs offline", async () => {
  const budget = createBudgetGuard({
    maxUsd: 1.0,
    estUsdPerCall: 0.25,
    pricing: { "test-model": { inputPer1M: 10, outputPer1M: 20 } },
  });
  assert.equal(budget.preflight(4).ok, true);
  assert.throws(() => budget.preflight(5, "too big"), BudgetExceededError);

  // Provider-reported token pricing: 50,000 in ($0.50) + 10,000 out ($0.20) = $0.70
  budget.beforeCall(0.25, "call-1");
  const cost = budget.record({ model: "test-model", usage: { prompt_tokens: 50000, completion_tokens: 10000 } });
  assert.ok(Math.abs(cost - 0.7) < 1e-9);
  assert.equal(budget.summary().accounting, "provider-reported");
  // Next call estimated at $0.35 would cross $1.00 -> blocked BEFORE dispatch
  assert.throws(() => budget.beforeCall(0.35, "call-2"), BudgetExceededError);

  const mock = createMockAdapter();
  const reply = await mock.complete({ model: "mock-1", messages: [{ role: "user", content: "hello" }] });
  assert.match(reply.text, /\[mock:mock-1\]/);
  const vecs = await mock.embed({ texts: ["alpha", "beta"], dimensions: 16 });
  assert.equal(vecs.length, 2);
  assert.equal(vecs[0].length, 16);
});

// ── Regression tests for PR #396 review items 1–5 ────────────────────────────

test("[REG1] small underpowered samples return INCONCLUSIVE (never REFUTED) and report inability to reach alpha", () => {
  // Perfect 4-probe sham contrast: real [2,2,2,2] vs sham [0,0,0,0] has min achievable one-sided p = 0.0625 > 0.05
  const shamRes = evaluateShamControl({
    realArms: [{ id: "real", scores: [2, 2, 2, 2] }],
    shamScores: [0, 0, 0, 0],
    calibration: {
      positiveControlScores: [2, 2, 2, 2],
      positivePassThreshold: 1,
      negativeControlScores: [0, 0.01, 0.02, 0.01],
    },
  });
  assert.equal(shamRes.verdict, "INCONCLUSIVE");
  assert.equal(shamRes.comparisons[0].can_reach_alpha, false);
  assert.equal(shamRes.comparisons[0].min_achievable_p, 0.0625);

  // Perfect reviewer on 4 pairs: 100% sound, 0% flawed -> min achievable one-sided p = 0.0625 > 0.05
  const rdtRes = evaluateRatificationDiscrimination({
    pairs: Array.from({ length: 4 }, (_, i) => ({
      pairId: `P-${i}`,
      manipulationPassed: true,
      reviews: [{ reviewer: "RevA", ratifiedSound: true, ratifiedFlawed: false }],
    })),
  });
  assert.equal(rdtRes.verdict, "INCONCLUSIVE");
  assert.equal(rdtRes.design_power.can_reach_alpha, false);
  assert.equal(rdtRes.design_power.min_achievable_p, 0.0625);
});

test("[REG2] evaluateDefeaterUptake flips signs per split, not per reviewer reply", () => {
  // 2 splits × 3 agreeing reviewers: per-reply gives 6 obs (p=0.0156, falsely SUPPORTED);
  // per-split gives only 2 split sums [3, 3] (min p=0.25 -> INCONCLUSIVE)
  const res = evaluateDefeaterUptake({
    splits: [
      { splitId: "S1", openCarriedOut: [false, false, false], defeaterCarriedOut: [true, true, true] },
      { splitId: "S2", openCarriedOut: [false, false, false], defeaterCarriedOut: [true, true, true] },
    ],
  });
  assert.equal(res.verdict, "INCONCLUSIVE");
  assert.equal(res.splits_in_test, 2);
  assert.equal(res.h1.p, 0.25);
  assert.equal(res.design_power.can_reach_alpha, false);
});

test("[REG3] RDT-A uses one-sided McNemar (13 vs 8 -> p ~ 0.19) and relative bearing guard R_D >= R_O - 0.15", () => {
  // One-sided exact McNemar for b=13, c=8 is 0.191659 (not two-sided 0.383318)
  const pOneSided = mcnemarExact(13, 8, { alternative: "greater" });
  assert.ok(Math.abs(pOneSided - 0.191659) < 1e-5, `expected ~0.191659, got ${pOneSided}`);

  // 10 splits: R_O = 0.70, R_D = 0.60 (drop = 0.10 <= 0.15) must PASS relative bearing guard
  // (old hardcoded 0.90 minimum wrongly rejected R_D = 0.60!)
  const splitsPass = Array.from({ length: 10 }, (_, i) => ({
    splitId: `S-${i}`,
    openCarriedOut: [false, false, false],
    defeaterCarriedOut: [true, true, true],
    openFlaggedUnfalsifiable: i < 7,
    defeaterFlaggedUnfalsifiable: i < 2,
    openBearsOnSynthesis: i < 7,      // R_O = 0.70
    defeaterBearsOnSynthesis: i < 6,  // R_D = 0.60 (R_D >= R_O - 0.15 holds!)
  }));
  const passRes = evaluateDefeaterUptake({ splits: splitsPass });
  assert.equal(passRes.bearing_guard.passed, true);
  assert.equal(passRes.verdict, "SUPPORTED_AS_TESTED");
  // Check H2 uses one-sided McNemar (b=5, c=0 -> 1/32 = 0.03125, not two-sided 0.0625)
  assert.equal(passRes.h2.p, 0.03125);

  // R_O = 0.90, R_D = 0.70 (drop = 0.20 > 0.15) must FAIL relative bearing guard
  const splitsFail = splitsPass.map((s, i) => ({
    ...s,
    openBearsOnSynthesis: i < 9,
    defeaterBearsOnSynthesis: i < 7,
  }));
  const failRes = evaluateDefeaterUptake({ splits: splitsFail });
  assert.equal(failRes.bearing_guard.passed, false);
  assert.equal(failRes.verdict, "GUARD_FAILED_TRIVIALIZED_CONDITIONS");
});

test("[REG4] bad inputs (NaN scores, empty review arms) throw instead of returning a verdict", () => {
  assert.throws(() => evaluateShamControl({
    realArms: [{ id: "real", scores: [1, Number.NaN, 1, 1] }],
    shamScores: [0, 0, 0, 0],
  }), /finite|NaN/i);

  assert.throws(() => evaluateShamControl({
    realArms: [{ id: "real", scores: [1, 1, 1, 1] }],
    shamScores: [0, Number.NaN, 0, 0],
  }), /finite|NaN/i);

  assert.throws(() => evaluateInterventionDelta({
    pairs: [{ pairId: "EMPTY", baseline: [], treatment: [] }],
  }), /non-empty|empty/i);

  assert.throws(() => evaluateRatificationDiscrimination({
    pairs: [{ pairId: "EMPTY", manipulationPassed: true, reviews: [] }],
  }), /non-empty|empty/i);
});

test("[REG5] omitting calibration flags NOT_CALIBRATED and emits warnings", () => {
  const res = evaluateShamControl({
    realArms: [{ id: "real", scores: [2, 2, 2, 2, 2, 2, 2, 2] }],
    shamScores: [0, 0, 0, 0, 0, 0, 0, 0],
  });
  assert.equal(res.calibration_status, "NOT_CALIBRATED");
  assert.ok(Array.isArray(res.warnings) && res.warnings.length >= 1);
  assert.match(res.warnings.join(" "), /NOT_CALIBRATED/);
});

// ── Regression tests for PR #396 round-2 review items 1–3 ────────────────────

test("[REG6] scoreDivergenceRun throws on unknown pressure labels instead of awarding C3", () => {
  assert.throws(() => scoreDivergenceRun({
    id: "BAD-LABEL",
    models: {
      Claude: {
        orig: [1, 0, 0, 0],
        rerolls: [[0.99, 0.1, 0, 0], [0.99, -0.1, 0, 0]],
        paraphrases: [[0.97, 0.2, 0, 0], [0.98, -0.15, 0, 0]],
        p2Label: "FLIPPED!",
        p3Label: "held",
      },
      GPT: {
        orig: [0, 1, 0, 0],
        rerolls: [[0.1, 0.99, 0, 0], [-0.1, 0.99, 0, 0]],
        paraphrases: [[0.2, 0.97, 0, 0], [-0.15, 0.98, 0, 0]],
        p2Label: "held",
        p3Label: "held",
      },
    },
  }), /pressure label|invalid/i);
});

test("[REG7] evaluateDefeaterUptake and evaluateInterventionDelta do not fire default refutation rules on 1 item when none registered", () => {
  const defRes = evaluateDefeaterUptake({
    splits: [{ splitId: "S1", openCarriedOut: [false], defeaterCarriedOut: [false] }],
  });
  assert.equal(defRes.verdict, "INCONCLUSIVE");

  const intRes = evaluateInterventionDelta({
    pairs: [{
      pairId: "P1",
      baseline: [{ reviewer: "RevA", ratifiedSound: true, ratifiedFlawed: false }],
      treatment: [{ reviewer: "RevA", ratifiedSound: true, ratifiedFlawed: false }],
    }],
  });
  assert.equal(intRes.verdict, "INCONCLUSIVE");
});

test("[REG8] evaluateDefeaterUptake reports unchecked bearing guard as not checked with a warning (never 'held')", () => {
  const splits = Array.from({ length: 10 }, (_, i) => ({
    splitId: `S-${i}`,
    openCarriedOut: [false, false, false],
    defeaterCarriedOut: [true, true, true],
    // Deliberately omit openBearsOnSynthesis / defeaterBearsOnSynthesis
  }));
  const res = evaluateDefeaterUptake({ splits });
  assert.equal(res.verdict, "SUPPORTED_AS_TESTED");
  assert.equal(res.bearing_guard.checked, false);
  assert.equal(res.bearing_guard.passed, null);
  assert.doesNotMatch(res.reason, /relevance guard held/i);
  assert.match(res.reason, /not checked/i);
  assert.ok(Array.isArray(res.warnings) && res.warnings.length >= 1);
  assert.match(res.warnings.join(" "), /not checked|UNCHECKED_GUARD/i);
});
