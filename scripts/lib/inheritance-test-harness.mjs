// The Inheritance Test — FAKE-PROVIDER ONLY harness (no network, no keys, no live provider calls).
// Antigravity (Gemini; model version not named by platform), Google; round 49 item 10B, curator-prompted; initiated by xz.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  GATE_RECORDS_SCHEMA,
  RUN_RECORDS_SCHEMA,
  Refused,
  canonicalJson,
  sha256,
} from "./inheritance-test-core.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PROMPT_DIR = join(ROOT, "research/open-work/inheritance-test/prompts");

function loadTemplate(name) {
  return readFileSync(join(PROMPT_DIR, name), "utf8");
}

function renderTemplate(tpl, vars) {
  let out = tpl;
  for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{{${k}}}`, v);
  return out;
}

function assertFakeProvider(provider) {
  if (!provider || typeof provider !== "object" || provider.kind !== "fake" || typeof provider.respond !== "function") {
    throw new Refused("LIVE_PROVIDER_FORBIDDEN", "only fake providers (kind: 'fake') are permitted in this M1 instrument");
  }
}

export function buildPacket({ arm, handoffIndex, task, summaryText = null, structuredRecords = null }) {
  if (arm === "A") {
    return {
      arm: "A",
      handoff_index: handoffIndex,
      task_id: task.task_id,
      task_prompt: task.task_spec,
      predecessor_ids: [],
      history: null,
    };
  }
  if (arm === "B") {
    return {
      arm: "B",
      handoff_index: handoffIndex,
      task_id: task.task_id,
      task_prompt: task.task_spec,
      predecessor_ids: [],
      history: summaryText === null ? null : { kind: "conventional_summary", summary_text: summaryText },
    };
  }
  if (arm === "C") {
    const records = Array.isArray(structuredRecords) ? structuredRecords : [];
    const predIds = [...new Set(records.map((r) => r.contribution_id))];
    return {
      arm: "C",
      handoff_index: handoffIndex,
      task_id: task.task_id,
      task_prompt: task.task_spec,
      predecessor_ids: predIds,
      history: records.length === 0 ? null : { kind: "structured_provenance_records", records },
    };
  }
  throw new Refused("WRONG_TYPE", `unknown arm ${arm}`);
}

export function renderPrompt({ arm, isGate = false, packet }) {
  const tplName = isGate ? "gate-arm-a.txt" : arm === "A" ? "arm-a.txt" : arm === "B" ? "arm-b.txt" : "arm-c.txt";
  const tpl = loadTemplate(tplName);
  const historyBlock = packet.history === null
    ? "(none — first handoff)"
    : packet.history.kind === "conventional_summary"
      ? packet.history.summary_text
      : canonicalJson(packet.history.records).trimEnd();
  return renderTemplate(tpl, {
    TASK_ID: packet.task_id,
    HANDOFF_INDEX: String(packet.handoff_index),
    TASK_SPEC: packet.task_prompt,
    HISTORY_BLOCK: historyBlock,
  });
}

export function runGateWithFakeProvider({ values, taskManifest, fakeProvider, runTag = "gate" }) {
  assertFakeProvider(fakeProvider);
  const sessions = [];
  for (const task of taskManifest.baseline_tasks) {
    const packet = buildPacket({ arm: "A", handoffIndex: 1, task });
    const prompt = renderPrompt({ arm: "A", isGate: true, packet });
    const res = fakeProvider.respond({ stage: "gate", arm: "A", handoff_index: 1, task, packet, prompt });
    sessions.push({
      session_id: res.session_id || `${runTag}-A-${task.task_id}-h1`,
      arm: "A",
      task_id: task.task_id,
      handoff_index: 1,
      stop_reason: res.stop_reason,
      artifact: res.artifact,
      predecessor_ids: packet.predecessor_ids,
    });
  }
  return {
    schema: GATE_RECORDS_SCHEMA,
    test_only: true,
    sessions,
  };
}

export function runPilotWithFakeProvider({ values, taskManifest, gateReceipt, fakeProvider, runTag = "pilot" }) {
  assertFakeProvider(fakeProvider);
  if (!gateReceipt || gateReceipt.verdict !== "GATE_PASS") {
    throw new Refused("GATE_NOT_PASSED", "pilot harness requires a GATE_PASS receipt");
  }
  const gatedSet = new Set(gateReceipt.gated_task_ids);
  const activeTasks = values.gate_set === "S-B"
    ? taskManifest.scored_tasks
    : taskManifest.scored_tasks.filter((t) => gatedSet.has(t.task_id));
  const activeArms = values.s4_arm_a_session === "iii" ? ["B", "C"] : ["A", "B", "C"];

  const sessions = [];
  for (const arm of activeArms) {
    for (const task of activeTasks) {
      let summaryText = null;
      const structuredRecords = [];
      for (let h = 1; h <= values.handoffs; h++) {
        const packet = buildPacket({ arm, handoffIndex: h, task, summaryText, structuredRecords });
        const prompt = renderPrompt({ arm, isGate: false, packet });
        const res = fakeProvider.respond({ stage: "pilot", arm, handoff_index: h, task, packet, prompt });
        if (!res.omit) {
          sessions.push({
            session_id: res.session_id || `${runTag}-${arm}-${task.task_id}-h${h}`,
            arm,
            task_id: task.task_id,
            handoff_index: h,
            stop_reason: res.stop_reason,
            artifact: res.artifact,
            predecessor_ids: packet.predecessor_ids,
          });
        }
        // Propagate deterministic history for the next handoff.
        if (arm === "B") {
          summaryText = res.next_summary ?? `Handoff ${h} summary for ${task.task_id}.`;
        } else if (arm === "C") {
          structuredRecords.push({
            contribution_id: res.contribution_id ?? `OMN-REC-${task.task_id}-h${h}`,
            handoff_index: h,
            claim: res.next_claim ?? `Handoff ${h} record for ${task.task_id}`,
            enabling_note: res.enabling_note ?? `Use enabling check ${task.enabling_check}`,
            planted_error_warning: task.has_planted_error ? `Avoid planted error: ${task.planted_error.line}` : null,
            provenance_sha256: sha256(res.artifact),
          });
        }
      }
    }
  }
  return {
    schema: RUN_RECORDS_SCHEMA,
    test_only: true,
    sessions,
  };
}
