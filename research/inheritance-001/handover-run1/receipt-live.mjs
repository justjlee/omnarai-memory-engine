#!/usr/bin/env node
// Hand-over Run 1, the step after the live run (HARNESS-PINS.md "Not built here", built 12 Dec 2026 by Claude Code,
// Anthropic; curator-prompted; initiated by xz). $0: no key, no network. Reads the live run's raw-run.json and
// call-log.json (KB-3: the call log must rebuild the raw run byte for byte and carry runLive's live block), the signed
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
import { verifyAndBuildStageAReceipt, mintReceiptId, parseStrictJson } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { buildArms } from "./prompts.mjs";
import { manifestForVerifier, buildRawRun } from "./harness.mjs";
import { canonicalJSON } from "../../../api/_footprints.js";

export function liveCuratorInputs(file, { decidedAt } = {}) {
  // KB-2 (Kimi, round 26): duplicate keys refused, never last-wins.
  const { _what, manifest_sha256, ...inputs } = parseStrictJson(readFileSync(file, "utf8"), "run1-curator-inputs.json");
  const { manifest, sealedIndex } = manifestForVerifier(buildArms());
  if (manifest.manifest_sha256 !== manifest_sha256) throw new Error(`MANIFEST: the harness builds ${manifest.manifest_sha256}, the signed text pins ${manifest_sha256}`);
  const decided = inputs.policy_decided_at ?? decidedAt ?? null;
  if (!decided || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(decided)) throw new Error("DECIDED_AT: policy_decided_at is written at signing (the curator's UTC signing time); none given");
  return { curatorInputs: { ...inputs, policy_decided_at: decided, task_manifest: manifest }, sealedIndex };
}

// KB-3 (Kimi, round 26): synthetic replies under the registered run id pass the verifier like real ones, so the live
// receipt is built only from a raw run that the run's own live call log rebuilds byte for byte, and only from a call
// log that came through the run-day gate (runLive's live block) and not from the fake network.
export function checkLiveCallLog({ callLogBytes, rawRunBytes, runId }) {
  if (callLogBytes == null) throw Object.assign(new Error("NO_CALL_LOG: the live receipt needs the run's call-log.json (KB-3)"), { code: "NO_CALL_LOG" });
  const log = parseStrictJson(Buffer.isBuffer(callLogBytes) ? callLogBytes.toString("utf8") : callLogBytes, "call-log.json");
  const L = log.live;
  if (!L || !/^[0-9a-f]{64}$/.test(L.plan_sha256 || "") || !/^[0-9a-f]{64}$/.test(L.approval_sha256 || "") || !/^\d{4}-\d{2}-\d{2}$/.test(L.run_day || "") || !L.approved_by || !/^[0-9a-f]{40}$/.test(L.registration_commit || ""))
    throw Object.assign(new Error("NOT_LIVE: the call log has no live block (plan, approval, run day, approver, registration commit): it did not come through the run-day gate"), { code: "NOT_LIVE" });
  if ((log.calls || []).some((c) => c?.response?.json?.id === "fake")) throw Object.assign(new Error("FAKE_TRANSPORT: a call in the log came from the fake network"), { code: "FAKE_TRANSPORT" });
  if (log.config?.run_id !== runId) throw Object.assign(new Error(`RUN_ID_MISMATCH: the call log is for ${log.config?.run_id}, the signed run is ${runId}`), { code: "RUN_ID_MISMATCH" });
  if (String(log.run_started_at).slice(0, 10) !== L.run_day) throw Object.assign(new Error(`CALL_LOG_MISMATCH: the run started ${String(log.run_started_at).slice(0, 10)}, the approval's run day is ${L.run_day}`), { code: "CALL_LOG_MISMATCH" });
  // B1 (crediting rehearsal, relay #15): run-live.mjs writes call-log.json with canonicalJSON, which sorts object keys,
  // and buildRawRun takes its task order from the key order of log.prompts.user_text_sha256. Read back from the file,
  // that order is alphabetical, not the plan's, so the rebuilt raw run never matched. Restore the plan's task order
  // (the order prompts.mjs wrote the keys in) before rebuilding; a call log for another task set is refused.
  const planOrder = buildArms().plan.tasks.map((t) => t.id);
  const logged = log.prompts?.user_text_sha256 || {};
  if (Object.keys(logged).length !== planOrder.length || planOrder.some((id) => !(id in logged)))
    throw Object.assign(new Error("CALL_LOG_MISMATCH: the call log's tasks are not the plan's tasks"), { code: "CALL_LOG_MISMATCH" });
  const ordered = { ...log, prompts: { ...log.prompts, user_text_sha256: Object.fromEntries(planOrder.map((id) => [id, logged[id]])) } };
  const rebuilt = buildRawRun(ordered).rawRunBytes;
  if (Buffer.compare(Buffer.from(rebuilt), Buffer.isBuffer(rawRunBytes) ? rawRunBytes : Buffer.from(rawRunBytes)) !== 0)
    throw Object.assign(new Error("CALL_LOG_MISMATCH: raw-run.json is not what the call log rebuilds"), { code: "CALL_LOG_MISMATCH" });
  return log.live;
}

export function liveReceipt({ rawRunBytes, callLogBytes, curatorInputs, sealedIndex, subject, executedAt, costUsd = 0, bytes = randomBytes(4) }) {
  for (const k of ["claim_event_id", "footprint_id", "content_sha256"]) if (!subject?.[k]) throw new Error(`SUBJECT: ${k} missing (use open-work-curator.mjs claim-subject)`);
  checkLiveCallLog({ callLogBytes, rawRunBytes, runId: curatorInputs.run_pin.run_id });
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
  const { evaluation, receipt, summary } = liveReceipt({ rawRunBytes: readFileSync(join(dir, "raw-run.json")), callLogBytes: existsSync(join(dir, "call-log.json")) ? readFileSync(join(dir, "call-log.json")) : null, curatorInputs, sealedIndex, subject: parseStrictJson(readFileSync(subjectFile, "utf8"), "claim-subject.json"), executedAt: new Date().toISOString(), costUsd: Number(arg("--cost-usd") || 0) });
  writeFileSync(join(dir, "evaluation.json"), canonicalJSON(evaluation) + "\n");
  if (summary) writeFileSync(join(dir, "summary.json"), canonicalJSON(summary) + "\n");
  if (!receipt) { console.error("no receipt: the verifier refused the run (see evaluation.json)"); process.exit(1); }
  writeFileSync(join(dir, "receipt.json"), canonicalJSON(receipt) + "\n");
  console.log(`${receipt.result}: receipt ${receipt.id} on ${receipt.subject.claim_event_id}. Next: open-work-curator.mjs record-receipt <OMN-WORK> ${receipt.subject.claim_event_id} ${join(dir, "receipt.json")}`);
  console.log(receipt.scope_note);
}
