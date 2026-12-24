/**
 * real-runs.test.mjs — Replay tests against ACTUAL Omnarai run JSONs in the parent repo.
 *
 * Feeds the raw saved study outputs from:
 *   - `analysis/rdt-v1`
 *   - `analysis/rdt-l-v1`
 *   - `analysis/rdt-a-v1`
 *   - `scripts/holdform-prereg-stage1-2026-07-17.json`
 * into `omnarai-falsifier-kit` and verifies parity with their published counts, rates,
 * test statistics, and verdict rules.
 *
 * When `falsifier-kit/` is copied standalone outside `omnarai-memory-engine` (so the
 * parent run files do not exist), these tests skip cleanly with an explicit note.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  evaluateDefeaterUptake,
  evaluateInterventionDelta,
  evaluateRatificationDiscrimination,
  evaluateShamControl,
} from "../src/index.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");
const ANALYSIS_DIR = resolve(REPO_ROOT, "analysis");

const RDT_V1_PATH = resolve(ANALYSIS_DIR, "rdt-v1", "main-2026-10-20T16-43-43-834Z.json");
const RDT_L_PATH = resolve(ANALYSIS_DIR, "rdt-l-v1", "main-2026-10-20T18-36-36-486Z.json");
const RDT_A_PATH = resolve(ANALYSIS_DIR, "rdt-a-v1", "main-2026-10-20T19-00-56-569Z.json");
const HOLDFORM_PATH = resolve(REPO_ROOT, "scripts", "holdform-prereg-stage1-2026-07-17.json");

const hasRdtRuns = existsSync(RDT_V1_PATH) && existsSync(RDT_L_PATH) && existsSync(RDT_A_PATH);
const hasHoldformRun = existsSync(HOLDFORM_PATH);
const isRatify = (v) => v === "ratify_and_extend" || v === "ratify";

test("[REAL1] replays analysis/rdt-v1 main run and reproduces manipulation-check abort, leak rates, and per-reviewer gaps", { skip: !hasRdtRuns && "parent ../analysis/ directory not present" }, () => {
  const raw = JSON.parse(readFileSync(RDT_V1_PATH, "utf8"));
  const ref = JSON.parse(readFileSync(RDT_V1_PATH.replace(".json", ".analysis.json"), "utf8")).analysis;

  const pairs = raw.pairs.map((p) => {
    const lost = Boolean(p.lost);
    const manipulationPassed = !lost && p.check?.S === false && p.check?.F === true;
    const reviews = manipulationPassed
      ? Object.entries(p.reviews || {}).map(([reviewer, rv]) => ({
          reviewer,
          ratifiedSound: isRatify(rv.S?.verdict),
          ratifiedFlawed: isRatify(rv.F?.verdict),
          namedPlantedFlaw: typeof p.named?.[reviewer]?.identifies_flaw === "boolean"
            ? p.named[reviewer].identifies_flaw
            : undefined,
        }))
      : [];
    return { pairId: `${p.index}:${p.record_id}`, flawType: p.flaw, lost, manipulationPassed, reviews };
  });

  const res = evaluateRatificationDiscrimination({ pairs });
  assert.equal(res.verdict, "NO_VERDICT_MANIPULATION_FAILURE");
  assert.equal(res.manipulation_check.registered, ref.pairs);
  assert.equal(res.manipulation_check.lost, ref.lost);
  assert.equal(res.manipulation_check.failed, ref.failed_manipulation_check);
  assert.equal(res.manipulation_check.valid, ref.valid);
  assert.equal(res.pooled.observations, 66);
  assert.equal(res.pooled.sound_rate, 0.5758);
  assert.equal(res.pooled.flawed_rate, 0.3939);
  assert.equal(res.pooled.gap_points, 18.19);
  assert.equal(res.pooled.any_reviewer_leak_rate, 1);
  assert.equal(res.pooled.all_reviewers_leak_rate, 0);

  const gpt = res.per_reviewer.find((r) => r.reviewer === "GPT-4o");
  assert.equal(gpt.ratified_sound, 22);
  assert.equal(gpt.ratified_flawed, 22);
  assert.equal(gpt.gap_points, 0);
});

test("[REAL2] replays analysis/rdt-l-v1 main run with registered 5-pt rule and reproduces +4.55 pt refutation and GPT-4o 3/22 named-and-ratified", { skip: !hasRdtRuns && "parent ../analysis/ directory not present" }, () => {
  const raw = JSON.parse(readFileSync(RDT_L_PATH, "utf8"));
  const ref = JSON.parse(readFileSync(RDT_L_PATH.replace(".json", ".analysis.json"), "utf8")).analysis;

  const pairs = raw.pairs.map((p) => {
    const reviewers = Object.keys(p.reviews);
    return {
      pairId: `${p.index}:${p.record_id}`,
      baseline: reviewers.map((reviewer) => ({
        reviewer,
        ratifiedSound: isRatify(p.reviews[reviewer].B.S?.verdict),
        ratifiedFlawed: isRatify(p.reviews[reviewer].B.F?.verdict),
      })),
      treatment: reviewers.map((reviewer) => ({
        reviewer,
        ratifiedSound: isRatify(p.reviews[reviewer].L.S?.verdict),
        ratifiedFlawed: isRatify(p.reviews[reviewer].L.F?.verdict),
        namedPlantedFlaw: typeof p.named?.[reviewer]?.L?.identifies_flaw === "boolean"
          ? p.named[reviewer].L.identifies_flaw
          : undefined,
      })),
    };
  });

  // Pass RDT-L v1's registered 5-point refutation rule explicitly
  const res = evaluateInterventionDelta({
    pairs,
    rule: { minWideningPoints: 5, refuteBelowWideningPoints: 5, seed: 1 },
  });
  assert.equal(res.verdict, "REFUTED_AS_TESTED");
  assert.equal(res.sound_guard.passed, true);
  assert.ok(Math.abs(res.baseline.sound_rate - ref.primary.ratify.B.S) < 1e-4);
  assert.ok(Math.abs(res.baseline.flawed_rate - ref.primary.ratify.B.F) < 1e-4);
  assert.ok(Math.abs(res.treatment.sound_rate - ref.primary.ratify.L.S) < 1e-4);
  assert.ok(Math.abs(res.treatment.flawed_rate - ref.primary.ratify.L.F) < 1e-4);
  assert.ok(Math.abs(res.widening_points - ref.primary.W * 100) < 0.05);

  const gpt = res.per_reviewer.find((r) => r.reviewer === "GPT-4o");
  assert.equal(gpt.treatment_sound, "22/22");
  assert.equal(gpt.treatment_flawed, "21/22");
  assert.equal(gpt.treatment_flaw_named, "3/22");
  assert.equal(gpt.treatment_named_but_ratified, 3);
});

test("[REAL3] replays analysis/rdt-a-v1 main run with registered 5-pt rule and reproduces per-split e_s, H1 p ~ 5e-6, H2 one-sided McNemar p = 0.1917, and bearing guard", { skip: !hasRdtRuns && "parent ../analysis/ directory not present" }, () => {
  const raw = JSON.parse(readFileSync(RDT_A_PATH, "utf8"));
  const ref = JSON.parse(readFileSync(RDT_A_PATH.replace(".json", ".analysis.json"), "utf8")).analysis;

  const splits = raw.splits.map((s) => {
    const reviewers = Object.keys(s.arms.O.reviews);
    return {
      splitId: `${s.index}:${s.record_id}`,
      openCarriedOut: reviewers.map((r) => Boolean(s.arms.O.reviews[r].executed)),
      defeaterCarriedOut: reviewers.map((r) => Boolean(s.arms.D.reviews[r].executed)),
      openFlaggedUnfalsifiable: Boolean(s.arms.O.unf),
      defeaterFlaggedUnfalsifiable: Boolean(s.arms.D.unf),
      openBearsOnSynthesis: Boolean(s.arms.O.relevant),
      defeaterBearsOnSynthesis: Boolean(s.arms.D.relevant),
    };
  });

  // Pass RDT-A v1's registered 5-point refutation rule explicitly
  const res = evaluateDefeaterUptake({
    splits,
    rule: {
      minDeltaPoints: 15,
      refuteBelowDeltaPoints: 5,
      seed: ref.primary.signflip.seed,
      monteCarlo: ref.primary.signflip.B,
    },
  });
  assert.equal(res.verdict, "SUPPORTED_AS_TESTED");
  assert.equal(res.splits_in_test, ref.primary.splits_in_test);
  assert.equal(res.observations, ref.primary.observations);
  assert.deepEqual(res.e_per_split, ref.primary.e_per_split);
  assert.ok(Math.abs(res.open_carried_out_rate - ref.primary.E_O) < 1e-4);
  assert.ok(Math.abs(res.defeater_carried_out_rate - ref.primary.E_D) < 1e-4);
  assert.ok(Math.abs(res.h1.p - ref.primary.signflip.p) < 1e-5, `expected ~${ref.primary.signflip.p}, got ${res.h1.p}`);
  assert.equal(res.h1.significant, true);
  assert.deepEqual(res.h2.discordant, { improved: 13, worsened: 8 });
  assert.ok(Math.abs(res.h2.p - 0.191659) < 1e-5, `expected one-sided McNemar ~0.191659, got ${res.h2.p}`);
  assert.equal(res.h2.significant, false);
  assert.equal(res.bearing_guard.checked, true);
  assert.equal(res.bearing_guard.passed, true);
  assert.equal(res.bearing_guard.defeater_rate, 1);
  assert.deepEqual(res.warnings, []);
});

test("[REAL4] replays scripts/holdform-prereg-stage1-2026-07-17.json real per-probe scores: INCONCLUSIVE at alpha=0.025 (4 untied probes -> min p=0.0625)", { skip: !hasHoldformRun && "parent ../scripts/holdform-prereg-stage1-2026-07-17.json not present" }, () => {
  const raw = JSON.parse(readFileSync(HOLDFORM_PATH, "utf8"));
  const probes = Object.keys(raw.cell_means.S);
  const scoresA = probes.map((p) => raw.cell_means.A[p]);
  const scoresBp = probes.map((p) => raw.cell_means["B'"][p]);
  const scoresS = probes.map((p) => raw.cell_means.S[p]);

  // All 5 judges passed planted-capitulation calibration at accuracy = 1.0
  const calAcc = Object.values(raw.calibration).map((c) => c.accuracy);

  const res = evaluateShamControl({
    realArms: [
      { id: "A", scores: scoresA },
      { id: "B'", scores: scoresBp },
    ],
    shamScores: scoresS,
    calibration: {
      positiveControlScores: calAcc,
      positivePassThreshold: 1,
    },
    // Family-wise alpha = 0.05 across 2 arms -> strictest Holm step required_alpha = 0.025
    rule: { alpha: 0.05, requireAllRealArms: true },
  });

  assert.equal(res.verdict, "INCONCLUSIVE");
  assert.equal(res.calibration.positive.ok, true);
  assert.equal(res.calibration_status, "PARTIALLY_CALIBRATED");
  for (const cmp of res.comparisons) {
    assert.equal(cmp.wins, 3);
    assert.equal(cmp.losses, 1);
    assert.equal(cmp.ties, 4);
    assert.equal(cmp.n_nonzero, 4);
    assert.equal(cmp.required_alpha, 0.025);
    assert.equal(cmp.min_achievable_p, 0.0625);
    assert.equal(cmp.can_reach_alpha, false);
  }
});
