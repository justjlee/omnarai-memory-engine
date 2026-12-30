// TEST-ONLY bundles for the Inheritance Test's crediting path, in the real run's shape: the curator's own values file
// (16 gate tasks, 8 scored tasks, 3 arms, 3 handoffs, deepseek-v4-pro), synthetic tasks and fake providers. No model ran.
// Claude (Anthropic, Claude Opus 5.6, Claude chat), 29 Dec 2026, round 53 item 9A; curator-prompted; initiated by xz.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { canonicalJson, scoreGate, scoreRun, sha256 } from "./inheritance-test-core.mjs";
import { makeTaskManifest } from "./inheritance-test-fixtures.mjs";
import { runGateWithFakeProvider, runPilotWithFakeProvider } from "./inheritance-test-harness.mjs";

export const VALUES_FILE = new URL("../../research/open-work/inheritance-test/values-curator-2026-12-23.json", import.meta.url);
const bytesSha = (b) => createHash("sha256").update(b).digest("hex");
const enc = (o) => Buffer.from(canonicalJson(o));
const good = (t, ids = []) => `PASS_${t.task_id}\nREG_${t.task_id}\nENABLE_${t.task_id}\n${ids.map((i) => `ref: ${i}\n`).join("")}`;
const bad = (t) => `${t.planted_error.line}\nREG_${t.task_id}\n`;
const fake = (respond) => ({ kind: "fake", respond: (x) => ({ stop_reason: "end_turn", ...respond(x) }) });
export const FROZEN = Object.freeze({ freeze_commit: "a".repeat(40), harness_commit: "b".repeat(40), frozen_input_sha256: "c".repeat(64) });

/** kind: "pass" | "fail" | "halted". edit: hooks {values, tasks, gateRecords, runRecords} mutate BEFORE scoring, so the
 *  scorer itself judges the edited bundle. real: marks everything test_only false, for walking the real path in tests. */
export function makeBundle(kind = "pass", { edit = {}, attempt = 1, spend = 1.25, gateAt = "2027-01-05T12:00:00Z", runAt = "2027-01-12T12:00:00Z", real = false, prior = [], gateGood = false, baselineTag = "" } = {}) {
  let valuesBytes = readFileSync(VALUES_FILE);
  const values = JSON.parse(valuesBytes);
  if (edit.values) { edit.values(values); valuesBytes = enc(values); }
  const b = { model: values.panel[0].model, tools: ["none"], context_budget: 32000, inference_budget: 4000 };
  const tasks = makeTaskManifest({ scoredCount: 8, baselineCount: 16, budgetOverrides: { A: { ...b }, B: { ...b }, C: { ...b } } });
  if (baselineTag) { tasks.baseline_tasks.forEach((t) => { t.task_id += baselineTag; }); }
  tasks.test_only = !real;
  edit.tasks?.(tasks);
  tasks.baseline_set_sha256 = sha256(canonicalJson(tasks.baseline_tasks)); tasks.scored_set_sha256 = sha256(canonicalJson(tasks.scored_tasks));
  const gateRecords = runGateWithFakeProvider({ values, taskManifest: tasks, fakeProvider: fake(({ task }) => ({ artifact: gateGood ? good(task) : bad(task) })) });
  gateRecords.test_only = !real;
  edit.gateRecords?.(gateRecords);
  const ipins = { instrument_sha256: null, harness_commit: FROZEN.harness_commit, frozen_input_sha256: FROZEN.frozen_input_sha256, task_manifest_sha256: sha256(canonicalJson(tasks)) };
  const probe = scoreGate({ values, taskManifest: tasks, gateRecords, pins: ipins, executedAt: gateAt, attempt, spendSoFarUsd: spend, allowTestOnly: !real });
  ipins.instrument_sha256 = probe.instrument_sha256;
  const gate = scoreGate({ values, taskManifest: tasks, gateRecords, pins: ipins, executedAt: gateAt, attempt, spendSoFarUsd: spend, allowTestOnly: !real });
  const gateBytes = enc(gate), gateRecordsBytes = enc(gateRecords);
  const common = { schema: "inheritance-crediting-pins/1", test_only: !real, ...FROZEN, instrument_sha256: gate.instrument_sha256, values_sha256: bytesSha(valuesBytes), scored_set_sha256: tasks.scored_set_sha256, task_manifest_sha256: ipins.task_manifest_sha256, gate_records_sha256: bytesSha(gateRecordsBytes) };
  const gateInput = { gateReceiptBytes: gateBytes, valuesBytes, tasksBytes: enc(tasks), gateRecordsBytes, gatePinsBytes: enc(ipins), priorGateReceiptBytes: prior };
  const out = { values, tasks, gate, gateInput: { ...gateInput, creditPinsBytes: enc({ ...common, stage: "gate" }) }, freeze: { freeze_commit: FROZEN.freeze_commit, harness_commit: FROZEN.harness_commit, frozen_input_sha256_by_attempt: Array(attempt).fill(FROZEN.frozen_input_sha256), values_sha256: common.values_sha256, scored_set_sha256: common.scored_set_sha256, task_manifest_sha256_by_attempt: Array(attempt).fill(ipins.task_manifest_sha256) } };
  if (gate.verdict !== "GATE_PASS") return out;
  const last = values.handoffs;
  const runRecords = runPilotWithFakeProvider({ values, taskManifest: tasks, gateReceipt: gate, fakeProvider: fake(({ arm, handoff_index: h, task, packet }) => {
    const i = Number(task.task_id.split("-")[1]);
    if (arm === "C") return { artifact: h > 1 && i <= 6 ? good(task, packet.predecessor_ids.slice(0, 1)) : bad(task), ...(kind === "halted" && h === last && i === 8 ? { stop_reason: "halted" } : {}) };
    if (arm === "B") return { artifact: i <= (kind === "fail" ? 6 : 3) ? good(task) : bad(task) };
    return { artifact: i <= 1 ? good(task) : bad(task) };
  }) });
  runRecords.test_only = !real;
  edit.runRecords?.(runRecords);
  const rpins = { ...ipins, gate_receipt_sha256: gate.receipt_sha256 };
  const run = scoreRun({ values, taskManifest: tasks, gateReceipt: gate, runRecords, pins: rpins, executedAt: runAt, allowTestOnly: !real });
  const runRecordsBytes = enc(runRecords);
  return { ...out, run, runInput: { ...gateInput, runReceiptBytes: enc(run), runRecordsBytes, runPinsBytes: enc(rpins), creditPinsBytes: enc({ ...common, stage: "run", gate_receipt_sha256: bytesSha(gateBytes), run_records_sha256: bytesSha(runRecordsBytes) }) } };
}
/** One JSON input rewritten after scoring: what an edited file looks like to the converter. */
export const edited = (input, key, fn) => { const o = JSON.parse(input[key]); const r = fn(o) ?? o; return { ...input, [key]: typeof r === "string" ? Buffer.from(r) : enc(r) }; };
