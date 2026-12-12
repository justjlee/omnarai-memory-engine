// Hand-over Run 2: the scorer. Claude Duet (Anthropic, Claude), round 30 item 8A. curator-prompted; initiated by xz.
// Draft for curator review. Rule 13: V1 pins, V2 re-score from raw text, V4 refuses TEST-ONLY on the real path,
// V5 policy before run, V6 a verdict for every family cell, V8 strict JSON. Every rule it applies comes from the run config.
//
// Per call: finish API_ERROR -> api_error; REFUSED -> refused (never a miss); TRUNCATED -> truncated (marked; scored by
// truncation_handling); NORMAL -> the exact-match oracle (pass / fail / abstain). A record whose provider ran another
// family -> family_mismatch. A planned call with no record (the run stopped) -> missing.
// Per block (one consumer family x one task, both arms): any api_error, missing or family_mismatch arm makes the block
// incomplete, and a family cell with an incomplete block is inconclusive (fail closed: no call is replaced or retried).
import { createHash } from "node:crypto";
import { parseStrictJson, parseStrictUtcMs, exactOneSidedSignP } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { scoreOutput } from "../../../scripts/inheritance-001/lib/oracle.mjs";
import { RAW2_SCHEMA } from "./harness.mjs";
import { ARMS } from "./prompts.mjs";

export const SCORER2_VERSION = "handover-run2-score/0.1-draft";
// Every ending the run can reach. Milestone 3 asks for "what follows every ending": that text is the curator's; the
// scorer only guarantees that the run ends in exactly one of these.
export const ENDINGS = Object.freeze({
  helped: "the consumer arm beat the control under the registered contrast, combined as registered",
  not_helped: "the registered contrast was not met (consumer arm no better than the control, as registered)",
  inconclusive: "at least one family cell could not be judged (incomplete blocks, too many refusals, or no blocks) and the combine rule cannot decide",
  halted: "the run stopped before every planned call (reserve check or the halt rule); no contrast is read",
});
const sha = (b) => createHash("sha256").update(b).digest("hex");
const FAKE_MARK = /TEST-ONLY|FAKE|dry-run/i;
class ScoreError extends Error { constructor(code, d) { super(`${code}: ${d}`); this.code = code; } }

export function scoreRun2({ rawRunBytes, config, configBytes, heldOut, source, realPath }) {
  const raw = parseStrictJson(rawRunBytes, "raw-run (Run 2)");
  if (raw.schema !== RAW2_SCHEMA) throw new ScoreError("RAW_SCHEMA", `schema ${raw.schema}`);
  // V1: the raw run is about this config, this harness commit, these tasks and this record source.
  const cfgSha = sha(Buffer.isBuffer(configBytes) ? configBytes : Buffer.from(configBytes, "utf8"));
  if (raw.config_sha256 !== cfgSha) throw new ScoreError("V1_CONFIG", "raw run was made under another config");
  if (raw.harness_commit !== config.harness_commit) throw new ScoreError("V1_HARNESS", "harness commit differs from the config's pin");
  if (raw.task_manifest_sha256 !== config.task_source.manifest_sha256 || heldOut.manifest.manifest_sha256 !== config.task_source.manifest_sha256) throw new ScoreError("V1_MANIFEST", "task manifest differs from the config's pin (V3)");
  if (raw.record_source_raw_run_sha256 !== config.record_source.raw_run_sha256 || source.raw_run_sha256 !== config.record_source.raw_run_sha256) throw new ScoreError("V1_RECORD_SOURCE", "record source differs from the config's pin");
  if (raw.study_id !== config.study_id || raw.run_id !== config.run_id) throw new ScoreError("V1_IDS", "study_id or run_id differs from the config");
  // V4: nothing made for tests reaches a real verdict.
  if (realPath) {
    const why = [];
    if (heldOut.test_only || config.task_source.kind !== "sealed-file") why.push("TEST-ONLY tasks");
    if (source.dry_run) why.push("record source is a dry run");
    for (const k of ["study_id", "run_id"]) if (FAKE_MARK.test(config[k])) why.push(`${k} carries a test marker`);
    if (FAKE_MARK.test(source.run_id) || FAKE_MARK.test(source.study_id)) why.push("record source carries a test marker");
    if (why.length) throw new ScoreError("V4_TEST_ON_REAL_PATH", why.join("; "));
  }
  // V5: the policy was decided before the first call.
  if (!(parseStrictUtcMs(config.policy_decided_at, "policy_decided_at") < parseStrictUtcMs(raw.run_started_at, "run_started_at"))) throw new ScoreError("V5_TIME_ORDER", "policy_decided_at is not before run_started_at");

  const fams = config.consumer_families.map((f) => f.family);
  const byKey = new Map();
  for (const r of raw.records) {
    const k = `${r.family}|${r.task_id}|${r.arm}`;
    if (byKey.has(k)) throw new ScoreError("DUPLICATE_RECORD", k);
    if (!fams.includes(r.family) || !raw.chosen_task_ids.includes(r.task_id) || !ARMS.includes(r.arm)) throw new ScoreError("UNPLANNED_RECORD", k);
    byKey.set(k, r);
  }
  const scoreArm = (family, task_id, arm) => {
    const r = byKey.get(`${family}|${task_id}|${arm}`);
    if (!r) return { outcome: "missing", solved: null };
    if (r.raw_text_sha256 !== null && r.raw_text_sha256 !== sha(Buffer.from(r.raw_text, "utf8"))) throw new ScoreError("V2_TEXT_HASH", `${family}/${task_id}/${arm}`);
    if (r.family_mismatch) return { outcome: "family_mismatch", solved: null, finish: r.finish_code };
    if (r.finish_code === "API_ERROR") return { outcome: "api_error", solved: null, finish: r.finish_code };
    if (r.finish_code === "REFUSED") return { outcome: "refused", solved: 0, finish: r.finish_code, refusal_category: r.refusal_category };
    const sealed = heldOut.sealedIndex.get(task_id);
    if (!sealed) throw new ScoreError("V2_UNKNOWN_TASK", task_id);
    const o = scoreOutput(sealed, r.raw_text ?? "", sealed.domain ?? r.domain);
    if (r.finish_code === "TRUNCATED") {
      if (config.truncation_handling === "count-as-unsolved") return { outcome: "truncated", solved: 0, finish: r.finish_code, oracle: o.outcome };
      return { outcome: "truncated", solved: o.score, finish: r.finish_code, oracle: o.outcome };
    }
    if (r.finish_code !== "NORMAL") throw new ScoreError("UNKNOWN_FINISH", `${r.finish_code}`);
    return { outcome: o.outcome, solved: o.score, finish: r.finish_code, oracle_receipt_sha256: o.receipt_sha256 };
  };

  const cells = [];
  for (const family of fams) {
    const blocks = raw.chosen_task_ids.map((task_id) => {
      const arms = Object.fromEntries(ARMS.map((a) => [a, scoreArm(family, task_id, a)]));
      const incomplete = ARMS.some((a) => ["api_error", "missing", "family_mismatch"].includes(arms[a].outcome));
      const refused = ARMS.some((a) => arms[a].outcome === "refused");
      return { task_id, ...arms, incomplete, refused };
    });
    const reasons = [];
    const incomplete = blocks.filter((b) => b.incomplete).length;
    if (incomplete) reasons.push(`INCOMPLETE_BLOCKS: ${incomplete} of ${blocks.length}`);
    const rf = config.refusal_handling;
    const refusedBlocks = blocks.filter((b) => !b.incomplete && b.refused);
    let kept = blocks.filter((b) => !b.incomplete);
    if (rf.rule !== "count-as-unsolved") kept = kept.filter((b) => !b.refused);
    const droppedShare = blocks.length ? (rf.rule === "count-as-unsolved" ? 0 : refusedBlocks.length / blocks.length) : 0;
    if (rf.rule === "drop-block-inconclusive-over" && droppedShare > rf.max_dropped_share) reasons.push(`REFUSALS_OVER_SHARE: ${refusedBlocks.length} of ${blocks.length} blocks dropped > ${rf.max_dropped_share}`);
    if (kept.length === 0) reasons.push("NO_BLOCKS");
    const consumerSolved = kept.reduce((s, b) => s + b.consumer.solved, 0), controlSolved = kept.reduce((s, b) => s + b.control.solved, 0);
    const b = kept.filter((x) => x.consumer.solved === 1 && x.control.solved === 0).length;
    const c = kept.filter((x) => x.consumer.solved === 0 && x.control.solved === 1).length;
    const n = kept.length, diff = n ? (consumerSolved - controlSolved) / n : null;
    const ct = config.contrast;
    let verdict, stat;
    if (reasons.length) { verdict = "inconclusive"; stat = null; }
    else if (ct.test === "exact-sign-one-sided") { const p = exactOneSidedSignP(b, c); stat = { p_one_sided: p, alpha: ct.alpha }; verdict = b > c && p <= ct.alpha ? "helped" : "not_helped"; }
    else { stat = { difference: diff, min_difference: ct.min_difference }; verdict = diff >= ct.min_difference ? "helped" : "not_helped"; }
    const count = (arm, o) => blocks.filter((x) => x[arm].outcome === o).length;
    cells.push({
      family, verdict, reasons, n_planned: blocks.length, n_kept: n, consumer_solved: consumerSolved, control_solved: controlSolved, b_consumer_only: b, c_control_only: c,
      difference: diff, stat, refused_blocks: refusedBlocks.length,
      outcome_counts: Object.fromEntries(ARMS.map((a) => [a, Object.fromEntries(["pass", "fail", "abstain", "refused", "truncated", "api_error", "missing", "family_mismatch"].map((o) => [o, count(a, o)]))])),
      blocks,
    });
  }
  const ct = config.contrast;
  const helped = cells.filter((x) => x.verdict === "helped").length, inconc = cells.filter((x) => x.verdict === "inconclusive").length;
  const need = ct.combine === "every-family" ? cells.length : ct.k;
  let combined;
  if (helped >= need) combined = "helped";
  else if (helped + inconc < need) combined = "not_helped";
  else combined = "inconclusive";
  const ending = raw.stopped ? "halted" : combined;
  return {
    schema: "handover-run2-score/0.1-draft", scorer_version: SCORER2_VERSION, study_id: raw.study_id, run_id: raw.run_id, test_only: heldOut.test_only || source.dry_run,
    config_sha256: cfgSha, raw_run_sha256: sha(Buffer.isBuffer(rawRunBytes) ? rawRunBytes : Buffer.from(rawRunBytes, "utf8")), task_manifest_sha256: raw.task_manifest_sha256,
    record_source_raw_run_sha256: raw.record_source_raw_run_sha256, stopped: raw.stopped, combine: { rule: ct.combine, need, helped_cells: helped, inconclusive_cells: inconc, combined },
    ending, ending_meaning: ENDINGS[ending], cells,
  };
}
