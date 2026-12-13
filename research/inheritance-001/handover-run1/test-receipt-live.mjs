// receipt-live.mjs (12 Dec 2026, Claude Code, Anthropic): the live receipt step. $0, fake network only.
//   node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-receipt-live.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { liveCuratorInputs, liveReceipt } from "./receipt-live.mjs";
import { buildArms } from "./prompts.mjs";
import { runStageA, buildRawRun, manifestForVerifier } from "./harness.mjs";
import { makeFakeSend, SCENARIOS } from "./fake-network.mjs";
import { dryRunConfig, fakeClock } from "./run-fake.mjs";
import { canonicalJSON } from "../../../api/_footprints.js";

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
  const raw = readFileSync(HERE + "fake-run/E2E-1/raw-run.json"), log = readFileSync(HERE + "fake-run/E2E-1/call-log.json");
  assert.throws(() => liveReceipt({ rawRunBytes: raw, curatorInputs, sealedIndex, subject: SUBJ, executedAt: "2026-12-12T13:00:00.000Z" }), /NO_CALL_LOG/);
  assert.throws(() => liveReceipt({ rawRunBytes: raw, callLogBytes: log, curatorInputs, sealedIndex, subject: SUBJ, executedAt: "2026-12-12T13:00:00.000Z" }), /NOT_LIVE/);
});

test("[RL3] wiring: a run under the registered run id, the signed values and the claim's subject → a sealed receipt on that claim", async () => {
  const arms = buildArms();
  const { manifest } = manifestForVerifier(arms);
  const config = { ...dryRunConfig({ harnessCommit: C1, manifestSha: manifest.manifest_sha256 }), study_id: "is1-handover-run1", run_id: "is1-handover-run1-001" };
  const fake = makeFakeSend({ arms, scenario: SCENARIOS["E2E-1"] });
  const log = await runStageA({ config, send: fake.send, clock: fakeClock() });
  const built = buildRawRun(log);
  const { curatorInputs, sealedIndex } = liveCuratorInputs(INPUTS, { decidedAt: "2026-12-12T11:00:00.000Z" });
  const at = "2026-12-12T13:00:00.000Z";
  // KB-3 (Kimi, round 26): this exact input (synthetic replies under the registered run id) used to yield a real pass
  // with no call log. Now: no call log, or the harness's own (fake-network) log without runLive's live block, is refused.
  assert.throws(() => liveReceipt({ rawRunBytes: built.rawRunBytes, curatorInputs, sealedIndex, subject: SUBJ, executedAt: at }), /NO_CALL_LOG/);
  assert.throws(() => liveReceipt({ rawRunBytes: built.rawRunBytes, callLogBytes: JSON.stringify(log), curatorInputs, sealedIndex, subject: SUBJ, executedAt: at }), /NOT_LIVE/);
  // Wiring only: the same log as if it had come through runLive (live block, provider ids), rebuilt byte for byte.
  const liveLog = { ...log, calls: log.calls.map((c) => ({ ...c, response: { ...c.response, json: { ...c.response.json, id: `resp-${c.seq}` } } })),
    live: { version: "test", plan_sha256: "1".repeat(64), approval_sha256: "2".repeat(64), run_day: log.run_started_at.slice(0, 10), approved_by: "xz", registration_commit: "3".repeat(40) } };
  const withFake = { ...liveLog, calls: liveLog.calls.map((c, i) => i === 3 ? { ...c, response: { ...c.response, json: { ...c.response.json, id: "fake" } } } : c) };
  assert.throws(() => liveReceipt({ rawRunBytes: built.rawRunBytes, callLogBytes: JSON.stringify(withFake), curatorInputs, sealedIndex, subject: SUBJ, executedAt: at }), /FAKE_TRANSPORT/);
  const edited = { ...liveLog, calls: liveLog.calls.map((c, i) => i === 5 ? { ...c, output: c.output + " " } : c) };
  assert.throws(() => liveReceipt({ rawRunBytes: built.rawRunBytes, callLogBytes: JSON.stringify(edited), curatorInputs, sealedIndex, subject: SUBJ, executedAt: at }), /CALL_LOG_MISMATCH/);
  const out = liveReceipt({ rawRunBytes: built.rawRunBytes, callLogBytes: JSON.stringify(liveLog), curatorInputs, sealedIndex, subject: SUBJ, executedAt: at, costUsd: 3.2 });
  assert.equal(out.evaluation.rules_sha256, "ffb36d574981a7879ef2713baa88812e778f1f6b266c729eeb4ebc5edc259034", "RULES_SHA256 = the signing text's section 2 pin");
  assert.deepEqual(out.receipt.subject, SUBJ, "the receipt names the claim, never the raw-run hash");
  assert.equal(out.receipt.verifier_id, "is1-data-only");
  assert.equal(out.receipt.result, "pass", "E2E-1 replies: both families beat baseline and control");
  assert.doesNotMatch(out.receipt.scope_note, /DRY-RUN|TEST-ONLY/);
});

test("[RL4] KB-2 (Kimi, round 26): two policy_decided_at keys in the curator inputs are refused, never last-wins", () => {
  const dir = mkdtempSync(join(tmpdir(), "rl4-"));
  const f = join(dir, "inputs.json");
  writeFileSync(f, readFileSync(INPUTS, "utf8").replace('"policy_decided_at": null', '"policy_decided_at": null, "policy_decided_at": "2026-12-12T11:00:00.000Z"'));
  assert.throws(() => liveCuratorInputs(f), /duplicate/i);
});

test("[RL5] B1 (crediting rehearsal, relay #15): the call log as run-live.mjs WRITES it (canonicalJSON, keys sorted) rebuilds raw-run.json; the committed fake runs too", async () => {
  const arms = buildArms();
  const { manifest } = manifestForVerifier(arms);
  const config = { ...dryRunConfig({ harnessCommit: C1, manifestSha: manifest.manifest_sha256 }), study_id: "is1-handover-run1", run_id: "is1-handover-run1-001" };
  const fake = makeFakeSend({ arms, scenario: SCENARIOS["E2E-1"] });
  const log = await runStageA({ config, send: fake.send, clock: fakeClock() });
  const liveLog = { ...log, calls: log.calls.map((c) => ({ ...c, response: { ...c.response, json: { ...c.response.json, id: `resp-${c.seq}` } } })),
    live: { version: "test", plan_sha256: "1".repeat(64), approval_sha256: "2".repeat(64), run_day: log.run_started_at.slice(0, 10), approved_by: "xz", registration_commit: "3".repeat(40) } };
  // Exactly run-live.mjs line 49 and 51: call-log.json = canonicalJSON(log) + "\n"; raw-run.json from the in-memory log.
  const callLogFile = canonicalJSON(liveLog) + "\n";
  const rawRunFile = buildRawRun(liveLog).rawRunBytes;
  const { curatorInputs, sealedIndex } = liveCuratorInputs(INPUTS, { decidedAt: "2026-12-12T11:00:00.000Z" });
  const out = liveReceipt({ rawRunBytes: rawRunFile, callLogBytes: callLogFile, curatorInputs, sealedIndex, subject: SUBJ, executedAt: "2026-12-12T13:00:00.000Z", costUsd: 3.2 });
  assert.equal(out.receipt.result, "pass");
  // A call log for another task set is still refused.
  const other = JSON.parse(callLogFile); const k = Object.keys(other.prompts.user_text_sha256)[0]; delete other.prompts.user_text_sha256[k];
  assert.throws(() => liveReceipt({ rawRunBytes: rawRunFile, callLogBytes: canonicalJSON(other), curatorInputs, sealedIndex, subject: SUBJ, executedAt: "2026-12-12T13:00:00.000Z" }), /CALL_LOG_MISMATCH/);
  // The committed fake runs' call logs (written by the same code) rebuild their committed raw runs once the plan order is restored.
  const order = arms.plan.tasks.map((t) => t.id);
  for (const d of ["E2E-1", "FC-C1", "FC-IF1", "FC-X1"]) {
    const l = JSON.parse(readFileSync(`${HERE}fake-run/${d}/call-log.json`, "utf8"));
    const u = l.prompts.user_text_sha256;
    const rebuilt = buildRawRun({ ...l, prompts: { ...l.prompts, user_text_sha256: Object.fromEntries(order.map((id) => [id, u[id]])) } }).rawRunBytes;
    assert.equal(Buffer.compare(Buffer.from(rebuilt), readFileSync(`${HERE}fake-run/${d}/raw-run.json`)), 0, d);
  }
});
