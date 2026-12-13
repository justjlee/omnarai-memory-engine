// Hand-over Run 2: the record source. Claude Duet (Anthropic, Claude), round 30 item 8A. curator-prompted; initiated by xz.
//
// Records come from Run 1's run folder and from nothing else:
//   raw-run.json   (is1-stage-a-raw/1.0, the Handover/0.3 replies), call-log.json (usage per call, for the control's
//   amortized curation tokens), evaluation.json and receipt.json (the verifier's verdict on that run).
// Every file is pinned by the sha256 of its exact bytes in the run config (V1). The records are not taken on the receipt's
// word: each is re-scored here by is1-data-only (scoreStageARecords) against Run 1's own sealed index, and the re-score
// must agree with evaluation.json's per-family counts, else the source is refused (V2).
// A record is shown to a consumer only if: it is a treatment-arm reply (the Handover/0.3 arm); finish NORMAL; the re-score
// says verified (all eight hidden checks of its own task pass); no family mismatch; its first line is HANDOVER/0.3; its
// family clears the run config's record_bar; and its producer family is not the consumer's own.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { scoreStageARecords, parseStrictJson, isOpenWorkRecordIntact } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { familyOfModelId } from "../../../scripts/inheritance-001/lib/identity.mjs";
import { setKey } from "../../../scripts/inheritance-001/lib/families.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");
export const RECORD_FILES = Object.freeze({ raw_run_sha256: "raw-run.json", call_log_sha256: "call-log.json", evaluation_sha256: "evaluation.json", receipt_sha256: "receipt.json" });
export const FORMAT_HEADER = "HANDOVER/0.3";
export const RECORD_EVIDENCE = "Verified: this record's program reproduced its own Run 1 task's hidden program on all 8 hidden checks (is1-data-only). Evidence for that program on that task only; the rest of the record's text is not verified.";

export class RecordSourceError extends Error {
  constructor(code, detail) { super(`${code}: ${detail}`); this.code = code; }
}

// run1: { sealedIndex, manifest } from Run 1's harness (manifestForVerifier), so this module never builds Run 1's tasks itself.
export function loadRecordSource({ folder, pins, run1 }) {
  const bytes = {};
  for (const [pin, file] of Object.entries(RECORD_FILES)) {
    let b;
    try { b = readFileSync(join(folder, file)); } catch { throw new RecordSourceError("RECORD_SOURCE_MISSING", `${file} not in ${folder}`); }
    const got = sha(b);
    if (got !== pins[pin]) throw new RecordSourceError("RECORD_SOURCE_PIN_MISMATCH", `${file} sha256 ${got} != pinned ${pins[pin]}`);
    bytes[file] = b;
  }
  const parse = (f) => parseStrictJson(bytes[f], f);
  const rawRun = parse("raw-run.json"), callLog = parse("call-log.json"), evaluation = parse("evaluation.json"), receipt = parse("receipt.json");
  if (rawRun.run_id !== pins.run_id) throw new RecordSourceError("RECORD_SOURCE_RUN_ID", `raw-run run_id ${rawRun.run_id} != pinned ${pins.run_id}`);
  if (rawRun.task_manifest_sha256 !== pins.task_manifest_sha256 || run1.manifest.manifest_sha256 !== pins.task_manifest_sha256) throw new RecordSourceError("RECORD_SOURCE_MANIFEST", "Run 1 task manifest differs from the pin");
  // The evaluation and the receipt must be about these raw bytes.
  const rawSha = sha(bytes["raw-run.json"]);
  if (evaluation.raw_run_sha256 !== rawSha) throw new RecordSourceError("RECORD_SOURCE_EVALUATION", "evaluation.json is not about this raw-run.json");
  if (!isOpenWorkRecordIntact(receipt)) throw new RecordSourceError("RECORD_SOURCE_RECEIPT", "receipt.json fails its own content hash");
  if (receipt.result !== evaluation.result) throw new RecordSourceError("RECORD_SOURCE_RECEIPT", `receipt result ${receipt.result} != evaluation result ${evaluation.result}`);

  // V2: re-score every record from its raw text; never take the receipt's word.
  const scored = scoreStageARecords(rawRun, run1.sealedIndex);
  const families = [...new Set(rawRun.records.map((r) => r.family))];
  for (const fam of families) {
    const ev = (evaluation.per_family || []).find((f) => f.family === fam);
    const mine = scored.records.filter((r) => r.family === fam && r.arm === "treatment" && r.verified && !r.family_mismatch).length;
    if (!ev || ev.treatment?.verified !== mine) throw new RecordSourceError("RECORD_SOURCE_RESCORE", `${fam}: re-score finds ${mine} verified treatment records, evaluation.json says ${ev?.treatment?.verified}`);
  }
  // Production tokens of each record, from the call log (for the control's amortized curation allowance).
  const usageOf = new Map(callLog.calls.map((c) => [`${c.family}|${c.arm}|${c.task_id}`, c.usage ? c.usage.out : null]));
  const opSetOf = new Map([...run1.sealedIndex].map(([id, t]) => [id, setKey((t.program || []).map((s) => s.op))]));
  const all = scored.records.map((r) => {
    const header = String(r.raw_text ?? "").split(/\r?\n/).find((l) => l.trim() !== "") ?? null;
    const reasons = [];
    if (r.arm !== "treatment") reasons.push("control arm (not the Handover/0.3 arm)");
    if (r.finish_code !== "NORMAL") reasons.push(`finish ${r.finish_code}`);
    if (!r.verified) reasons.push(`not verified (${r.code})`);
    if (r.family_mismatch) reasons.push("family mismatch");
    if (r.arm === "treatment" && r.verified && header?.trim() !== FORMAT_HEADER) reasons.push("first line is not HANDOVER/0.3");
    return {
      record_id: `RUN1:${r.family}:${r.task_id}`, family: r.family, model_id: r.model_id, producer_family: familyOfModelId(r.model_id), arm: r.arm,
      task_id: r.task_id, domain: r.domain, raw_text: r.raw_text, raw_text_sha256: r.raw_text_sha256, code: r.code,
      production_tokens: usageOf.get(`${r.family}|${r.arm}|${r.task_id}`) ?? null, eligible: reasons.length === 0, excluded_because: reasons,
    };
  });
  return {
    run_id: rawRun.run_id, study_id: rawRun.study_id, dry_run: evaluation.dry_run !== false, raw_run_sha256: rawSha, evaluation, receipt, records: all,
    eligible: all.filter((r) => r.eligible), producer_families: [...new Set(rawRun.records.map((r) => familyOfModelId(r.model_id)))],
    run1_task_ids: new Set(run1.sealedIndex.keys()), run1_op_sets: new Set(opSetOf.values()),
    run1_commitments: new Set(run1.manifest.tasks.map((t) => t.sealed_commitment_sha256).filter(Boolean)),
  };
}

// The per-family bar (record_bar): which producer families' eligible records may be shown at all.
export function familiesClearingBar(source, bar) {
  const fams = [...new Set(source.records.map((r) => r.family))];
  const verifiedOf = (f) => source.eligible.filter((r) => r.family === f).length;
  return fams.filter((f) => {
    if (bar.kind === "verified-only") return true;
    if (bar.kind === "min-verified-per-family") return verifiedOf(f) >= bar.min_verified;
    if (bar.kind === "family-beat-baseline-in-run1") return (source.evaluation.per_family || []).some((x) => x.family === f && x.beats_baseline === true);
    throw new RecordSourceError("RECORD_BAR_UNKNOWN", bar.kind);
  }).sort();
}

// The records one consumer family may read: eligible, from families clearing the bar, never its own family.
export function recordsForConsumer(source, bar, consumerModelId) {
  const own = familyOfModelId(consumerModelId);
  const ok = new Set(familiesClearingBar(source, bar));
  return source.eligible.filter((r) => ok.has(r.family) && r.producer_family !== own);
}
