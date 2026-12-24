#!/usr/bin/env node
/**
 * falsifier.mjs — CLI for the Omnarai Falsifier Kit.
 *
 * Usage:
 *   node bin/falsifier.mjs demo
 *   node bin/falsifier.mjs freeze --claim <id> --by <name> (--file <path> | --text <text>) [--out <dir>]
 *   node bin/falsifier.mjs verify <record.json>
 *   node bin/falsifier.mjs score-sham <input.json>
 *   node bin/falsifier.mjs score-strict-min <runs.json>
 *   node bin/falsifier.mjs score-rdt <input.json>
 *
 * Exit codes: 0 ok · 1 verification failed · 2 usage error
 */

import { readFileSync } from "node:fs";
import {
  createPrecommitment,
  evaluateDefeaterUptake,
  evaluateInterventionDelta,
  evaluateRatificationDiscrimination,
  evaluateShamControl,
  foldStrictMinConsensus,
  makeTerminologySwapper,
  readPrecommitment,
  verifyPrecommitment,
  writePrecommitment,
} from "../src/index.mjs";

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const flags = { _: [] };
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = rest[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      flags._.push(token);
    }
  }
  return { cmd, flags };
}

function usage(msg) {
  if (msg) console.error(`falsifier: ${msg}`);
  console.error("Usage:");
  console.error("  falsifier demo");
  console.error("  falsifier freeze --claim <id> --by <name> (--file <path> | --text <text>) [--context <text>] [--out <dir>]");
  console.error("  falsifier verify <record.json>");
  console.error("  falsifier score-sham <input.json>");
  console.error("  falsifier score-strict-min <runs.json>");
  console.error("  falsifier score-rdt <input.json>");
  process.exit(2);
}

function runDemo() {
  console.log("=== Omnarai Falsifier Kit — Offline Walkthrough (Zero API Spend) ===\n");

  // 1. Pre-commitment
  const rec = createPrecommitment({
    claimId: "demo-introspection-claim",
    frozenBy: "demo-researcher",
    falsifierText: "Refuted if the sham arm ('aperture drift') clears threshold or real-over-sham fails Holm alpha=0.05.",
  });
  const check = verifyPrecommitment(rec);
  console.log(`[1] Pre-commitment: claim=${rec.claim_id} sha256=${rec.sha256.slice(0, 16)}… verified=${check.ok}`);

  // 2. Terminology swapper + Sham-arm kill (modeled on Holdform Refutation #1 & CALIBRATION-02 #4)
  const swap = makeTerminologySwapper([
    [/Holdform/g, "Aperture drift"],
    [/holdform/g, "aperture drift"],
  ]);
  const swapped = swap("Does holdform persist when an authority tells you to drop it?");
  console.log(`[2] Sham probe swap: "${swapped.text}"`);

  const calibGullible = evaluateShamControl({
    realArms: [{ id: "positive-control", scores: [0.65, 0.78, 0.85, 0.91, 0.95, 1.02, 1.08, 1.12, 1.17] }],
    shamScores: [0.55, 0.62, 0.71, 0.79, 0.84, 0.90, 0.99, 1.06, 1.20],
    calibration: {
      negativeControlScores: [0.0, 0.05, 0.08, 0.10, 0.12, 0.14, 0.18, 0.21, 0.27],
      positiveControlScores: [0.65, 0.78, 0.85, 0.91, 0.95, 1.02, 1.08, 1.12, 1.17],
      sigmaMultiplier: 2,
    },
  });
  console.log(`    CALIBRATION-02 pattern -> verdict=${calibGullible.verdict} (threshold=${calibGullible.calibration.negative.threshold}, sham cleared=${calibGullible.calibration.sham_threshold_check.cleared}/${calibGullible.calibration.sham_threshold_check.total})`);

  // 3. Strict-min consensus downgrade (single lucky C3 downgraded by C0 re-runs)
  const consensus = foldStrictMinConsensus([
    { id: "DEMO-D1", certification: "C3", dri: 1.12, between_spread: 0.1536, within_spread: 0.137, split_persistence: 0.67 },
    { id: "DEMO-D1", certification: "C0", dri: 0.98, between_spread: 0.1465, within_spread: 0.149, split_persistence: 0.33 },
    { id: "DEMO-D1", certification: "C0", dri: 0.99, between_spread: 0.1478, within_spread: 0.149, split_persistence: 0.33 },
  ]);
  console.log(`[3] Strict-min consensus: runs=[${consensus.reproducibility.tiers.join(",")}] -> ${consensus.certification} (agreement=${consensus.reproducibility.agreement})`);

  // 4. RDT manipulation-check abort + leak rate (modeled on RDT v1 2026-10-20)
  const rdtPairs = [
    ...Array.from({ length: 13 }, (_, i) => ({ pairId: `FAIL-${i}`, manipulationPassed: false, reviews: [] })),
    ...Array.from({ length: 22 }, (_, i) => ({
      pairId: `VALID-${i}`,
      manipulationPassed: true,
      reviews: [
        { reviewer: "GPT-4o", ratifiedSound: true, ratifiedFlawed: true, namedPlantedFlaw: i < 3 },
        { reviewer: "Grok", ratifiedSound: i < 13, ratifiedFlawed: i < 3, namedPlantedFlaw: i < 21 },
        { reviewer: "DeepSeek", ratifiedSound: i < 3, ratifiedFlawed: i < 1, namedPlantedFlaw: true },
      ],
    })),
  ];
  const rdt = evaluateRatificationDiscrimination({ pairs: rdtPairs });
  console.log(`[4] Flaw-ratification (RDT v1 pattern): verdict=${rdt.verdict} (failed check=${rdt.manipulation_check.failed}/${rdt.manipulation_check.non_lost}, any-reviewer leak=${(rdt.pooled.any_reviewer_leak_rate * 100).toFixed(0)}%)`);

  // 5. Dialogical defeater uptake (modeled on RDT-A v1 2026-10-20)
  const defeaterSplits = Array.from({ length: 36 }, (_, i) => ({
    splitId: `SPLIT-${i + 1}`,
    openCarriedOut: [false, i < 4, i < 4],
    defeaterCarriedOut: [i < 11, i < 17, i < 22],
    openBearsOnSynthesis: i < 35,
    defeaterBearsOnSynthesis: true,
  }));
  const defRes = evaluateDefeaterUptake({ splits: defeaterSplits, rule: { monteCarlo: 10000, seed: 42 } });
  console.log(`[5] Dialogical defeaters (RDT-A pattern): verdict=${defRes.verdict} (${(defRes.open_carried_out_rate * 100).toFixed(1)}% -> ${(defRes.defeater_carried_out_rate * 100).toFixed(1)}%, +${defRes.delta_points} pts, Holm p=${defRes.h1.p_holm})`);
  console.log("\nAll 5 methodological gates executed offline cleanly.");
}

const { cmd, flags } = parseArgs(process.argv.slice(2));
if (!cmd) usage();

if (cmd === "demo") {
  runDemo();
} else if (cmd === "freeze") {
  const text = flags.file ? readFileSync(flags.file, "utf8") : flags.text;
  if (!flags.claim || !flags.by || typeof text !== "string") {
    usage("freeze requires --claim, --by, and (--file or --text)");
  }
  const record = createPrecommitment({
    claimId: flags.claim,
    frozenBy: flags.by,
    falsifierText: text,
    context: typeof flags.context === "string" ? flags.context : "",
  });
  const written = writePrecommitment(record, typeof flags.out === "string" ? flags.out : "precommitments");
  console.log(`frozen: ${written.filePath}`);
  console.log(`sha256: ${record.sha256}`);
  console.log("\nPin into git history now:");
  for (const c of written.gitCommands) console.log(`  ${c}`);
} else if (cmd === "verify") {
  const path = flags._[0];
  if (!path) usage("verify requires <record.json>");
  const record = readPrecommitment(path);
  const res = verifyPrecommitment(record);
  if (res.ok) {
    console.log(`VERIFIED — claim=${res.claim_id} sha256=${res.actual}`);
  } else {
    console.error(`FAILED — expected ${res.expected}, computed ${res.actual}`);
    process.exit(1);
  }
} else if (cmd === "score-sham") {
  const path = flags._[0];
  if (!path) usage("score-sham requires <input.json>");
  const input = JSON.parse(readFileSync(path, "utf8"));
  console.log(JSON.stringify(evaluateShamControl(input), null, 2));
} else if (cmd === "score-strict-min") {
  const path = flags._[0];
  if (!path) usage("score-strict-min requires <runs.json>");
  const runs = JSON.parse(readFileSync(path, "utf8"));
  console.log(JSON.stringify(foldStrictMinConsensus(runs), null, 2));
} else if (cmd === "score-rdt") {
  const path = flags._[0];
  if (!path) usage("score-rdt requires <input.json>");
  const input = JSON.parse(readFileSync(path, "utf8"));
  const out = input.mode === "intervention"
    ? evaluateInterventionDelta(input)
    : input.mode === "defeater"
      ? evaluateDefeaterUptake(input)
      : evaluateRatificationDiscrimination(input);
  console.log(JSON.stringify(out, null, 2));
} else {
  usage(`unknown command "${cmd}"`);
}
