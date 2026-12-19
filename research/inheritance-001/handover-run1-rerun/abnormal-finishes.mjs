#!/usr/bin/env node
// Hand-over Run 1: one row per call that finished other than normally, from the call log alone.
// Claude Duet (Anthropic, Claude), round 32 item 8A. curator-prompted; initiated by xz. Reads a file; sends nothing.
//   node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1-rerun/abnormal-finishes.mjs --call-log <path to call-log.json>
// Run 1's log is research/inheritance-001/handover-run1-live/out/call-log.json at 24d13c33776c1992d016b7940bfce6353995e94f
// (sha256 a0d35fb51cdfa091dba091bbbed3a9130ff1f37904b0e5bd6a290846af51e33f).
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseStrictJson } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { finishCodeOf, loadFinishMap } from "../handover-run1/harness.mjs";

export function abnormalFinishes(log, finishMap = loadFinishMap()) {
  return log.calls.map((c) => ({ c, f: finishCodeOf(c, finishMap) })).filter(({ f }) => f.code !== "NORMAL").map(({ c, f }) => {
    const u = c.response?.json?.usage || {};
    const visible = c.provider === "gemini" ? u.total_output_tokens ?? null : u.completion_tokens ?? null;
    const thought = c.provider === "gemini" ? u.total_thought_tokens ?? null : u.completion_tokens_details?.reasoning_tokens ?? null;
    return {
      seq: c.seq, model: c.model_id, arm: c.arm, task_id: c.task_id, raw_finish_reason: c.raw_finish_reason, finish_code: f.code,
      billed_output_tokens: c.usage?.out ?? null, visible_output_tokens: visible, thought_tokens: thought,
      thought_recorded: c.provider === "gemini" ? "total_thought_tokens" : "no reasoning field (thinking disabled)",
      output_chars: typeof c.output === "string" ? c.output.length : null, cap: c.request.max_output_tokens,
      reached_cap_by: c.usage?.out >= c.request.max_output_tokens ? (thought >= c.request.max_output_tokens ? "thinking" : visible >= c.request.max_output_tokens ? "visible text" : "both") : "neither",
    };
  });
}

// Every normal call's billed output, per family: the largest is the length the call log has measured below a cap.
export function normalMaxima(log, finishMap = loadFinishMap()) {
  const out = {};
  for (const c of log.calls) if (finishCodeOf(c, finishMap).code === "NORMAL") out[c.model_id] = Math.max(out[c.model_id] ?? 0, c.usage.out);
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const i = process.argv.indexOf("--call-log");
  if (i < 0) { console.error("--call-log <path> is required (no default)"); process.exit(2); }
  const bytes = readFileSync(process.argv[i + 1]);
  const log = parseStrictJson(bytes.toString("utf8"), "call-log.json");
  console.log(JSON.stringify({ call_log_sha256: createHash("sha256").update(bytes).digest("hex"), calls: log.calls.length, abnormal: abnormalFinishes(log), normal_max_billed_output: normalMaxima(log) }, null, 2));
}
