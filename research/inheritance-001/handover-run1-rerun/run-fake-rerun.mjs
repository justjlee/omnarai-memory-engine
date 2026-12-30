#!/usr/bin/env node
// Hand-over Run 1 re-registration (DL-0116): the whole re-run on a FAKE network, from a re-run config file. Claude Code
// (Anthropic), relay #20, 13 Dec 2026. curator-prompted; initiated by xz. $0: no key, no provider, no socket.
//   node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1-rerun/run-fake-rerun.mjs \
//        --config <re-run config, e.g. run-config.T4.draft.json>
// It prints (1) the worst case from the harness's own pre-run plan for the config exactly as given (the figure the run-day
// gate prints), and (2) five fake runs of all 40 calls through runStageARerun -> buildRawRun -> the Stage A verifier
// (dryRun), each sending the config's own caps. Only study_id and run_id are swapped for dry-run markers, so no fake
// record can carry the registered run id (KB-3); every other value is the config's. The curator values are the signed
// ones (../handover-run1/run1-curator-inputs.json: baselines, outcomes, floors); policy_decided_at is a fake time.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseStrictJson, verifyAndBuildStageAReceipt, mintReceiptId } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { buildArms } from "../handover-run1/prompts.mjs";
import { buildRawRun, manifestForVerifier } from "../handover-run1/harness.mjs";
import { fakeClock, FAKE_TIMES } from "../handover-run1/run-fake.mjs";
import { validateRerunConfig, preRunCheckRerun, runStageARerun, loadOptions } from "./rerun.mjs";
import { makeFakeSendForCaps, RERUN_SCENARIOS } from "./fake-rerun.mjs";

const SIGNED_INPUTS = fileURLToPath(new URL("../handover-run1/run1-curator-inputs.json", import.meta.url));
export const DRY = Object.freeze({ study_id: "IS1-HANDOVER-RUN1-RERUN-dry-run", run_id: "IS1-HANDOVER-RUN1-RERUN-FAKE-dry-run" });

export function signedCuratorInputs({ manifest, harnessCommit, runId }) {
  const { _what, manifest_sha256, policy_decided_at, run_pin, ...rest } = parseStrictJson(readFileSync(SIGNED_INPUTS, "utf8"), "run1-curator-inputs.json");
  if (manifest_sha256 !== manifest.manifest_sha256) throw new Error(`MANIFEST: inputs pin ${manifest_sha256}, harness builds ${manifest.manifest_sha256}`);
  return { ...rest, policy_decided_at: FAKE_TIMES.decided, run_pin: { ...run_pin, run_id: runId, harness_commit: harnessCommit }, task_manifest: manifest };
}

export async function fakeRerun(config, scenario, { arms = buildArms(), options = loadOptions() } = {}) {
  const v = validateRerunConfig(config, options);
  if (v.errors.length) throw new Error(`INVALID_RERUN_CONFIG: ${v.errors.join("; ")}`);
  const { manifest, sealedIndex } = manifestForVerifier(arms);
  const dry = { ...config, ...DRY };
  const fake = makeFakeSendForCaps({ arms, scenario: RERUN_SCENARIOS[scenario], caps: v.capTable });
  const log = await runStageARerun({ config: dry, send: fake.send, clock: fakeClock(), options });
  const built = buildRawRun(log);
  const ev = verifyAndBuildStageAReceipt({
    rawRunBytes: built.rawRunBytes, sealedIndex, curatorInputs: signedCuratorInputs({ manifest, harnessCommit: dry.harness_commit, runId: dry.run_id }), dryRun: true,
    receiptMeta: { receiptId: mintReceiptId(Date.parse(FAKE_TIMES.executed), Buffer.from("0d0e0a20", "hex")), claimEventId: "OMN-WE-1797040000000-0d0e0a20", footprintId: "OMN-FP-1797040000000-0d0e0a20", contentSha256: built.raw_run_sha256, executedAt: FAKE_TIMES.executed, runId: dry.run_id, cost: { usd: 0 }, formatName: "Handover/0.3" },
  });
  const truncatedByCell = {};
  for (const r of built.rawRun.records) if (r.finish_code === "TRUNCATED") truncatedByCell[`${r.family}/${r.arm}`] = (truncatedByCell[`${r.family}/${r.arm}`] || 0) + 1;
  const capsSent = {};
  for (const s of fake.sent) (capsSent[s.model_id] ??= new Set()).add(s.max_output_tokens);
  return {
    sends: fake.sent.length, calls: log.calls.length, stopped: log.stopped, billed_fake: { ...log.billed, usd: +log.billed.usd.toFixed(6) },
    caps_sent: Object.fromEntries(Object.entries(capsSent).map(([m, s]) => [m, [...s]])), truncation_fix: log.truncation_fix, prior_billed_basis: log.prior_billed_basis,
    truncated_by_cell: truncatedByCell, cap_breaches: built.sidecar.cap_breaches.length,
    result: ev.evaluation.result, reason_code: ev.evaluation.reason_code, spend_gate_passed: ev.evaluation.spend_gate_passed, raw_run_sha256: built.raw_run_sha256,
  };
}

export function worstCaseLine(config, { options = loadOptions() } = {}) {
  const pre = preRunCheckRerun(config, { options });
  const fam = Object.entries(pre.worst_usd_by_family).map(([f, u]) => `${f} US$${u.toFixed(6)}`).join(" + ");
  return { option_id: pre.option_id, caps: pre.caps, prior_billed: config.prior_billed, prior_billed_basis: config.prior_billed_basis, ok: pre.ok, fails: pre.fails, worst: pre.worst, worst_output_sum: pre.worst_output_sum, worst_usd_by_family: pre.worst_usd_by_family, ceilings: pre.ceilings,
    line: `${pre.option_id}: ${pre.worst.calls} calls, ${pre.worst.output_tokens} output tokens (${pre.worst_output_sum}), ${pre.worst.input_tokens} input tokens, worst case US$${pre.worst.usd.toFixed(6)} (${fam}) with prior billed US$${config.prior_billed.usd} (${config.prior_billed_basis}); ceiling US$${pre.ceilings.usd.toFixed(2)}: ${pre.ok ? "fits" : "DOES NOT START"}` };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const i = process.argv.indexOf("--config");
  const path = i > 0 ? process.argv[i + 1] : null;
  if (!path) { console.error("--config <re-run config> is required (no default)"); process.exit(2); }
  const config = parseStrictJson(readFileSync(path, "utf8"), "run config");
  const scenarios = {};
  for (const n of ["R32-CLEAN", "R32-IF-G", "R32-IF-D", "R32-IF-MIX", "R32-ONE-PER-CELL"]) scenarios[n] = await fakeRerun(config, n);
  console.log(JSON.stringify({ synthetic: "FAKE network: every reply is synthetic; nothing here is a run of any model", harness_commit: config.harness_commit, worst_case: worstCaseLine(config), scenarios }, null, 2));
}
