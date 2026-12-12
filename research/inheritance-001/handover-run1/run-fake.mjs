#!/usr/bin/env node
// Hand-over Run 1, end to end on a FAKE network: harness -> raw bundle -> open-work-verifier.mjs (dryRun) -> receipt.
// Claude Duet (Anthropic, Claude), round 22 item 8A; round 23 item 8A. curator-prompted; initiated by xz. $0: no key, no
// provider, no socket.
//   node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-fake.mjs \
//        --harness-commit <40-hex> [--scenario E2E-1|FC-IF1|FC-U1|FC-U2|FC-C1|FC-X1|all] [--out <dir>]
// Every curator value below is a DRY-RUN PLACEHOLDER so the pipe can run; none is proposed for the registration.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { canonicalJSON } from "../../../api/_footprints.js";
import { PRICES } from "../../../scripts/inheritance-001/lib/prices.mjs";
import { controlsFor } from "../../../scripts/inheritance-001/lib/caps.mjs";
import { verifyAndBuildStageAReceipt, mintReceiptId, IS1_INTERPRETER_SHA256, IS1_VERIFIER_SELF_SHA256 } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { buildArms } from "./prompts.mjs";
import { runStageA, buildRawRun, manifestForVerifier, V3 } from "./harness.mjs";
import { makeFakeSend, SCENARIOS } from "./fake-network.mjs";

const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
export const FAKE_TIMES = { decided: "2026-12-12T11:00:00.000Z", start: Date.parse("2026-12-12T12:00:00.000Z"), executed: "2026-12-12T13:00:00.000Z" };
export const fakeClock = () => { let t = FAKE_TIMES.start; return () => new Date((t += 1000)).toISOString(); };
const dec = (m) => PRICES[m].filter((x) => x.from <= "2026-12-12").at(-1);

export function dryRunConfig({ harnessCommit, manifestSha }) {
  const fams = [["gemini-4-carbon", "gemini"], ["deepseek-v4-pro", "deepseek"]];
  return {
    study_id: "IS1-HANDOVER-RUN1-dry-run",
    run_id: "IS1-HANDOVER-RUN1-FAKE-dry-run",
    harness_commit: harnessCommit,
    task_manifest_sha256: manifestSha,
    pairing_seed: "dry-run-placeholder-seed",
    timeout_ms: 600000,
    families: fams.map(([m, p]) => ({ family: m, model_id: m, provider: p, controls: controlsFor(m) })),
    price_sheet: { sheet_id: "dry-run placeholder: copy of prices.mjs December rows, not the frozen sheet", prices: Object.fromEntries(fams.map(([m]) => [m, { in_per_m: dec(m).in, out_per_m: dec(m).out }])), non_token_fees: [] },
    input_token_rule: { "gemini-4-carbon": { chars_per_token: 4, scale: 1.6 }, "deepseek-v4-pro": { chars_per_token: 4, scale: 1.6 } },
    prior_billed: { input_tokens: 0, output_tokens: 0, usd: 0 },
    // DRY-RUN PLACEHOLDERS: v3 item 5's input figure, DL-0091's arithmetic for output (20 x 12,000 + 20 x 6,000),
    // v3's US$5.00. The registered values are the curator's, written at signing.
    ceilings: { input_tokens: 446464, output_tokens: 360000, usd: 5.0 },
  };
}

export function dryRunCuratorInputs({ manifest, harnessCommit, runId }) {
  const base = (verified) => ({ verified, assigned: manifest.tasks.length, source: "dry-run placeholder carrying v3's reported CAL-003 baseline", task_manifest_sha256: manifest.manifest_sha256 });
  return {
    policy_decided_at: FAKE_TIMES.decided,
    run_pin: { run_id: runId, expected_interpreter_sha256: IS1_INTERPRETER_SHA256, expected_verifier_sha256: IS1_VERIFIER_SELF_SHA256, harness_commit: harnessCommit },
    task_manifest: manifest,
    expected_tasks_per_family: manifest.tasks.length,
    locked_baselines: { "gemini-4-carbon": base(9), "deepseek-v4-pro": base(0) }, // v3 / Cleo correction 2 values
    min_families_beating_baseline: 2,
    outcome_baseline_pass_control_not_beaten: "inconclusive", // placeholder
    outcome_partial_family_pass: "inconclusive", // placeholder
    outcome_instrument_fault: "inconclusive", // placeholder
    outcome_api_errors_decisive: "inconclusive", // placeholder
    ruled_out_min_supported: 6, // v3 U4 floor
  };
}

export async function runScenario(name, { harnessCommit }) {
  const arms = buildArms();
  const { manifest, sealedIndex } = manifestForVerifier(arms); // Antigravity NOTE-1: the verifier's four keys only
  const config = dryRunConfig({ harnessCommit, manifestSha: manifest.manifest_sha256 });
  const fake = makeFakeSend({ arms, scenario: SCENARIOS[name] });
  const log = await runStageA({ config, send: fake.send, clock: fakeClock() });
  const out = { scenario: name, sends: fake.sent.length, calls: log.calls.length, planned: log.planned_calls, billed: log.billed, stopped: log.stopped };
  let built;
  try { built = buildRawRun(log); } catch (e) { return { ...out, log, bundle_error: { code: e.code, message: e.message } }; }
  const ev = verifyAndBuildStageAReceipt({
    rawRunBytes: built.rawRunBytes, sealedIndex, curatorInputs: dryRunCuratorInputs({ manifest, harnessCommit, runId: config.run_id }), dryRun: true,
    receiptMeta: { receiptId: mintReceiptId(Date.parse(FAKE_TIMES.executed), Buffer.from("0d0e0a0d", "hex")), claimEventId: "OMN-WE-1797040000000-0d0e0a0d", footprintId: "OMN-FP-1797040000000-0d0e0a0d", contentSha256: built.raw_run_sha256, executedAt: FAKE_TIMES.executed, runId: config.run_id, cost: { usd: 0 }, formatName: "Handover/0.3" },
  });
  const fam = ev.evaluation.per_family.map((f) => ({ family: f.family, control: `${f.control.verified}/${f.control.assigned} ${f.control.cell_verdict}`, treatment: `${f.treatment.verified}/${f.treatment.assigned} ${f.treatment.cell_verdict}`, control_counts: f.control.counts, treatment_counts: f.treatment.counts, ruled_out: `${f.ruled_out.supported}/${f.ruled_out.assigned} ${f.ruled_out.claim_scope}` }));
  return { ...out, log, built, evaluation: ev.evaluation, receipt: ev.receipt,
    summary: { result: ev.evaluation.result, reason_code: ev.evaluation.reason_code, spend_gate_passed: ev.evaluation.spend_gate_passed, raw_run_sha256: built.raw_run_sha256, per_family: fam, cap_breaches: built.sidecar.cap_breaches, scope_note: ev.receipt.scope_note ?? ev.receipt?.body?.scope_note ?? null } };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
  const harnessCommit = arg("--harness-commit");
  if (!/^[0-9a-f]{40}$/.test(harnessCommit || "")) { console.error("--harness-commit <40-hex> is required (no default)"); process.exit(2); }
  const which = arg("--scenario") || "all";
  const names = which === "all" ? Object.keys(SCENARIOS) : [which];
  const outDir = arg("--out");
  const report = {};
  for (const n of names) {
    const r = await runScenario(n, { harnessCommit });
    report[n] = r.bundle_error ? { sends: r.sends, calls: r.calls, bundle_error: r.bundle_error } : { sends: r.sends, calls: r.calls, stopped: r.stopped, billed: r.billed, ...r.summary };
    if (outDir) {
      const d = join(outDir, n); mkdirSync(d, { recursive: true });
      writeFileSync(join(d, "call-log.json"), canonicalJSON(r.log) + "\n");
      if (r.built) { writeFileSync(join(d, "raw-run.json"), r.built.rawRunBytes); writeFileSync(join(d, "sidecar.json"), canonicalJSON(r.built.sidecar) + "\n"); writeFileSync(join(d, "evaluation.json"), canonicalJSON(r.evaluation) + "\n"); writeFileSync(join(d, "receipt.json"), canonicalJSON(r.receipt) + "\n"); }
    }
  }
  console.log(JSON.stringify({ harness_commit: harnessCommit, v3: V3, scenarios: report }, null, 2));
}
