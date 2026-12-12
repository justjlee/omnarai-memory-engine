#!/usr/bin/env node
// Hand-over Run 1, the step after the live run (HARNESS-PINS.md "Not built here", built 12 Dec 2026 by Claude Code,
// Anthropic; curator-prompted; initiated by xz). $0: no key, no network. Reads the live run's raw-run.json, the signed
// curator inputs and the bound claim's subject; runs the Stage A verifier with dryRun=false; writes receipt.json,
// evaluation.json and summary.json beside the run. Then: open-work-curator.mjs record-receipt.
//   node research/inheritance-001/handover-run1/receipt-live.mjs --run-dir <live --out dir> \
//        --inputs research/inheritance-001/handover-run1/run1-curator-inputs.json --subject <claim-subject.json> \
//        [--decided-at <ISO, if not in the inputs file>] [--cost-usd <billed>]
// <claim-subject.json> is what `open-work-curator.mjs claim-subject <OMN-WORK> <OMN-WE-claim>` prints for Run 1's OWN
// claim: never the raw-run hash (the engine refuses it: receipt-subject-mismatch), never the milestone-1 design claim
// (a fail receipt refutes the claim it sits on).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { verifyAndBuildStageAReceipt, mintReceiptId } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { buildArms } from "./prompts.mjs";
import { manifestForVerifier } from "./harness.mjs";
import { canonicalJSON } from "../../../api/_footprints.js";

export function liveCuratorInputs(file, { decidedAt } = {}) {
  const { _what, manifest_sha256, ...inputs } = JSON.parse(readFileSync(file, "utf8"));
  const { manifest, sealedIndex } = manifestForVerifier(buildArms());
  if (manifest.manifest_sha256 !== manifest_sha256) throw new Error(`MANIFEST: the harness builds ${manifest.manifest_sha256}, the signed text pins ${manifest_sha256}`);
  const decided = inputs.policy_decided_at ?? decidedAt ?? null;
  if (!decided || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(decided)) throw new Error("DECIDED_AT: policy_decided_at is written at signing (the curator's UTC signing time); none given");
  return { curatorInputs: { ...inputs, policy_decided_at: decided, task_manifest: manifest }, sealedIndex };
}

export function liveReceipt({ rawRunBytes, curatorInputs, sealedIndex, subject, executedAt, costUsd = 0, bytes = randomBytes(4) }) {
  for (const k of ["claim_event_id", "footprint_id", "content_sha256"]) if (!subject?.[k]) throw new Error(`SUBJECT: ${k} missing (use open-work-curator.mjs claim-subject)`);
  return verifyAndBuildStageAReceipt({
    rawRunBytes, sealedIndex, curatorInputs, dryRun: false,
    receiptMeta: { receiptId: mintReceiptId(Date.parse(executedAt), bytes), claimEventId: subject.claim_event_id, footprintId: subject.footprint_id, contentSha256: subject.content_sha256, executedAt, runId: curatorInputs.run_pin.run_id, cost: { usd: costUsd }, formatName: "Handover/0.3" },
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
  const dir = arg("--run-dir"), inputsFile = arg("--inputs"), subjectFile = arg("--subject");
  if (!dir || !inputsFile || !subjectFile) { console.error("usage: receipt-live.mjs --run-dir <dir> --inputs <run1-curator-inputs.json> --subject <claim-subject.json> [--decided-at <ISO>] [--cost-usd <n>]"); process.exit(2); }
  if (existsSync(join(dir, "receipt.json"))) { console.error(`${dir}/receipt.json exists: a receipt is never overwritten`); process.exit(2); }
  const { curatorInputs, sealedIndex } = liveCuratorInputs(inputsFile, { decidedAt: arg("--decided-at") });
  const { evaluation, receipt, summary } = liveReceipt({ rawRunBytes: readFileSync(join(dir, "raw-run.json")), curatorInputs, sealedIndex, subject: JSON.parse(readFileSync(subjectFile, "utf8")), executedAt: new Date().toISOString(), costUsd: Number(arg("--cost-usd") || 0) });
  writeFileSync(join(dir, "evaluation.json"), canonicalJSON(evaluation) + "\n");
  if (summary) writeFileSync(join(dir, "summary.json"), canonicalJSON(summary) + "\n");
  if (!receipt) { console.error("no receipt: the verifier refused the run (see evaluation.json)"); process.exit(1); }
  writeFileSync(join(dir, "receipt.json"), canonicalJSON(receipt) + "\n");
  console.log(`${receipt.result}: receipt ${receipt.id} on ${receipt.subject.claim_event_id}. Next: open-work-curator.mjs record-receipt <OMN-WORK> ${receipt.subject.claim_event_id} ${join(dir, "receipt.json")}`);
  console.log(receipt.scope_note);
}
