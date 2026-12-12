// receipt-live.mjs (12 Dec 2026, Claude Code, Anthropic): the live receipt step. $0, fake network only.
//   node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-receipt-live.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { liveCuratorInputs, liveReceipt } from "./receipt-live.mjs";
import { buildArms } from "./prompts.mjs";
import { runStageA, buildRawRun, manifestForVerifier } from "./harness.mjs";
import { makeFakeSend, SCENARIOS } from "./fake-network.mjs";
import { dryRunConfig, fakeClock } from "./run-fake.mjs";

const HERE = "research/inheritance-001/handover-run1/";
const INPUTS = HERE + "run1-curator-inputs.json";
const SUBJ = { claim_event_id: "OMN-WE-1797090000030-12345678", footprint_id: "OMN-FP-1797090000030-12345678", content_sha256: "c".repeat(64) };
const C1 = "26846544a87224031ffb1c82efad0ef5994e6b08";

test("[RL1] the signed values: manifest matches the pin; DECIDED_AT is required (written at signing)", () => {
  assert.throws(() => liveCuratorInputs(INPUTS), /DECIDED_AT/);
  const { curatorInputs } = liveCuratorInputs(INPUTS, { decidedAt: "2026-12-12T11:00:00.000Z" });
  assert.equal(curatorInputs.task_manifest.manifest_sha256, "0c0d55d8bffa342d7bac15b1d182aba128dbb121558f5cbdfc28ee8e0301a71f");
  assert.equal(curatorInputs.outcome_baseline_pass_control_not_beaten, "fail");
  assert.equal(curatorInputs.run_pin.harness_commit, C1);
});

test("[RL2] the live path refuses the committed fake run (its run id is a test id): no receipt", () => {
  const { curatorInputs, sealedIndex } = liveCuratorInputs(INPUTS, { decidedAt: "2026-12-12T11:00:00.000Z" });
  const raw = readFileSync(HERE + "fake-run/E2E-1/raw-run.json");
  assert.throws(() => liveReceipt({ rawRunBytes: raw, curatorInputs, sealedIndex, subject: SUBJ, executedAt: "2026-12-12T13:00:00.000Z" }), /RUN_ID_MISMATCH/);
});

test("[RL3] wiring: a run under the registered run id, the signed values and the claim's subject → a sealed receipt on that claim", async () => {
  const arms = buildArms();
  const { manifest } = manifestForVerifier(arms);
  const config = { ...dryRunConfig({ harnessCommit: C1, manifestSha: manifest.manifest_sha256 }), study_id: "is1-handover-run1", run_id: "is1-handover-run1-001" };
  const fake = makeFakeSend({ arms, scenario: SCENARIOS["E2E-1"] });
  const log = await runStageA({ config, send: fake.send, clock: fakeClock() });
  const built = buildRawRun(log);
  const { curatorInputs, sealedIndex } = liveCuratorInputs(INPUTS, { decidedAt: "2026-12-12T11:00:00.000Z" });
  const out = liveReceipt({ rawRunBytes: built.rawRunBytes, curatorInputs, sealedIndex, subject: SUBJ, executedAt: "2026-12-12T13:00:00.000Z", costUsd: 3.2 });
  assert.equal(out.evaluation.rules_sha256, "ffb36d574981a7879ef2713baa88812e778f1f6b266c729eeb4ebc5edc259034", "RULES_SHA256 = the signing text's section 2 pin");
  // NOTE (for the reviewer): with the registered run id, synthetic replies pass this step like real ones. Provenance
  // of a live raw-run rests on run-live.mjs's run-day gate and its call log, not on this step.
  assert.deepEqual(out.receipt.subject, SUBJ, "the receipt names the claim, never the raw-run hash");
  assert.equal(out.receipt.verifier_id, "is1-data-only");
  assert.equal(out.receipt.result, "pass", "E2E-1 replies: both families beat baseline and control");
  assert.doesNotMatch(out.receipt.scope_note, /DRY-RUN|TEST-ONLY/);
});
