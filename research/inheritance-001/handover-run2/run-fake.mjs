#!/usr/bin/env node
// Hand-over Run 2, end to end on a FAKE network: Run 1's committed fake run folder (records) -> held-out TEST-ONLY tasks
// -> harness -> raw bundle -> scorer. Claude Duet (Anthropic, Claude), round 30 item 8A. curator-prompted; initiated by xz.
// $0: no key, no provider, no socket.
//   node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run2/run-fake.mjs \
//        --harness-commit <40-hex> [--scenario E2E-1|FC-REF|...|all] [--out <dir>]
// EVERY value below is a TEST-ONLY PLACEHOLDER so the pipe can run. None is proposed: the options are in OPTIONS.md and
// every choice is the curator's. The two consumer models are placeholders too (the two boundable consumers in caps.mjs
// outside Run 1's producer families), not a proposed panel.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { canonicalJSON } from "../../../api/_footprints.js";
import { PRICES } from "../../../scripts/inheritance-001/lib/prices.mjs";
import { controlsFor } from "../../../scripts/inheritance-001/lib/caps.mjs";
import { drawFamilySet, setKey } from "../../../scripts/inheritance-001/lib/families.mjs";
import { familyRecord, generateTasks } from "../../../scripts/inheritance-001/lib/tasks.mjs";
import { calibrationOpSets } from "../../../scripts/inheritance-001/lib/probe.mjs";
import { buildTaskManifestFromPlan } from "../../../scripts/inheritance-001/lib/open-work-verifier.mjs";
import { manifestForVerifier } from "../handover-run1/harness.mjs";
import { parseRun2Config } from "./config.mjs";
import { loadRecordSource } from "./record-source.mjs";
import { loadHeldOutTasks, TASKS_SCHEMA } from "./tasks.mjs";
import { planRun2, runRun2, buildRawRun2 } from "./harness.mjs";
import { scoreRun2 } from "./scorer.mjs";
import { makeFakeSend, SCENARIOS } from "./fake-network.mjs";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const sha = (b) => createHash("sha256").update(b).digest("hex");
export const RUN1_FAKE_FOLDER = join(HERE, "../handover-run1/fake-run/E2E-1");
// The committed Run 1 fake run (#254 at 34fef31), pinned by the sha256 of each file's bytes.
export const RUN1_FAKE_PINS = Object.freeze({
  run_id: "IS1-HANDOVER-RUN1-FAKE-dry-run",
  raw_run_sha256: "3689d87b5553d6287d6f708eb6a3a2257e2ac42bd7264bdc3b1aff4532a98672",
  call_log_sha256: "28b051cc726d844c76262cadf25f35723f71ca56e83eccdaf643a80c5d65c8ec",
  evaluation_sha256: "8c12c850fa4ec8c48807af7b4a6c5368647a24acff2f92da240922d7b2f7d927",
  receipt_sha256: "be42bc501029418a4ea713b5994441d5197ca5e7f536b6322007100144bf75ea",
});
export const FAKE_TIMES = { decided: "2026-12-13T11:00:00.000Z", start: Date.parse("2026-12-13T12:00:00.000Z") };
export const fakeClock = () => { let t = FAKE_TIMES.start; return () => new Date((t += 1000)).toISOString(); };
const dec = (m) => PRICES[m].filter((x) => x.from <= "2026-12-12").at(-1);
export const TEST_ONLY_CONSUMERS = [["claude-sonnet-5-5", "anthropic"], ["gpt-6.1-sol", "openai"]];

export function run1Side() { return manifestForVerifier(); }

// TEST-ONLY held-out tasks: 4 string families drawn away from every calibration and Run 1 op set, 3 tasks each.
export function testOnlyTasksBytes(run1 = run1Side()) {
  const run1Ops = [...run1.sealedIndex.values()].map((t) => setKey(t.program.map((s) => s.op)));
  const exclude = new Set([...calibrationOpSets(), ...run1Ops]);
  const specs = drawFamilySet({ seed: "IS1-HANDOVER-RUN2-TEST-ONLY", nWork: 4, nAnchor: 0, nPlacebo: 0, steps: 3, exclude });
  const drawId = "IS1-HANDOVER-RUN2-TEST-ONLY-draw";
  const tasks = specs.flatMap((spec) => generateTasks(spec, familyRecord(spec, { studyId: drawId, salt: "TEST-ONLY" }), { seed: "IS1-HANDOVER-RUN2-TEST-ONLY", count: 3, examples: 3, checks: 8 }));
  const file = { schema: TASKS_SCHEMA, test_only: true, draw_id: drawId, draw_sha256: sha(canonicalJSON(specs)), tasks };
  return Buffer.from(canonicalJSON(file), "utf8");
}

export function testOnlyConfig({ harnessCommit, tasksBytes, run1 = run1Side() }) {
  const file = JSON.parse(tasksBytes.toString("utf8"));
  const { manifest } = buildTaskManifestFromPlan({ study_id: file.draw_id, plan_sha256: file.draw_sha256 }, file.tasks);
  return {
    schema: "handover-run2-config/0.1-draft",
    study_id: "IS1-HANDOVER-RUN2-TEST-ONLY",
    run_id: "IS1-HANDOVER-RUN2-FAKE-TEST-ONLY",
    harness_commit: harnessCommit,
    policy_decided_at: FAKE_TIMES.decided,
    pairing_seed: "TEST-ONLY-seed",
    timeout_ms: 600000,
    record_source: { kind: "run1-folder", ...RUN1_FAKE_PINS, task_manifest_sha256: run1.manifest.manifest_sha256 },
    record_bar: { kind: "verified-only" },
    records_budget_tokens: 600,
    consumer_families: TEST_ONLY_CONSUMERS.map(([m, p]) => ({ family: m, model_id: m, provider: p, controls: controlsFor(m) })),
    task_source: { kind: "test-only-generated", tasks_sha256: sha(tasksBytes), manifest_sha256: manifest.manifest_sha256 },
    held_out_exclusions: { source: "TEST-ONLY: none (Pilot 002's sealed draw is not in the repository)", task_ids: [], sealed_commitments: [], op_sets: [] },
    blocks_per_family: 10,
    caps: Object.fromEntries(TEST_ONLY_CONSUMERS.map(([m]) => [m, 3000])),
    base_reasoning_tokens: 1024,
    control_matching: "context-diff-plus-amortized-curation",
    price_sheet: { sheet_id: "TEST-ONLY: prices.mjs December rows, not a frozen sheet", prices: Object.fromEntries(TEST_ONLY_CONSUMERS.map(([m]) => [m, { in_per_m: dec(m).in, out_per_m: dec(m).out }])), non_token_fees: [] },
    input_token_rule: Object.fromEntries(TEST_ONLY_CONSUMERS.map(([m]) => [m, { chars_per_token: 4, scale: 1.6 }])),
    prior_billed: { input_tokens: 0, output_tokens: 0, usd: 0 },
    ceilings: { input_tokens: 200000, output_tokens: 200000, usd: 5 },
    contrast: { sign: "consumer_minus_control", test: "exact-sign-one-sided", alpha: 0.05, combine: "at-least-k-families", k: 1 },
    refusal_handling: { rule: "drop-block-inconclusive-over", max_dropped_share: 0.2 },
    truncation_handling: "count-as-unsolved",
    halt: { max_api_errors: 2 },
  };
}

// Everything the harness reads, built the way a real run would read it (config and tasks from bytes, records from files).
export function setUp({ harnessCommit, overrides = (c) => c, tasksBytes = testOnlyTasksBytes() } = {}) {
  const run1 = run1Side();
  const config0 = overrides(testOnlyConfig({ harnessCommit, tasksBytes, run1 }));
  const configBytes = Buffer.from(JSON.stringify(config0, null, 2) + "\n", "utf8");
  const config = parseRun2Config(configBytes);
  const source = loadRecordSource({ folder: RUN1_FAKE_FOLDER, pins: config.record_source, run1 });
  const heldOut = loadHeldOutTasks({ bytes: tasksBytes, path: null, config, source, realPath: false });
  return { run1, config, configBytes, source, heldOut, tasksBytes };
}

export async function runScenario(name, { harnessCommit, setup = setUp({ harnessCommit }) }) {
  const { config, configBytes, source, heldOut } = setup;
  const plan = planRun2({ config, source, heldOut });
  const { send, sent } = makeFakeSend({ plan, heldOut, config, scenario: SCENARIOS[name] });
  const log = await runRun2({ config, configBytes, source, heldOut, send, clock: fakeClock() });
  let raw = null, score = null, bundle_error = null;
  try { raw = buildRawRun2(log); } catch (e) { bundle_error = { code: e.code, message: e.message }; }
  if (raw) score = scoreRun2({ rawRunBytes: raw.rawRunBytes, config, configBytes, heldOut, source, realPath: false });
  return { name, plan, sent, log, raw, score, bundle_error };
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
  const harnessCommit = arg("--harness-commit");
  if (!/^[0-9a-f]{40}$/.test(harnessCommit || "")) { console.error("--harness-commit <40-hex> is required (no default)"); process.exit(2); }
  const out = arg("--out", join(HERE, "fake-run"));
  const which = arg("--scenario", "all");
  const names = which === "all" ? Object.keys(SCENARIOS) : [which];
  const setup = setUp({ harnessCommit });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "run2-config.TEST-ONLY.json"), setup.configBytes);
  writeFileSync(join(out, "tasks.TEST-ONLY.json"), setup.tasksBytes);
  const report = { test_only: true, harness_commit: harnessCommit, config_sha256: sha(setup.configBytes), tasks_sha256: sha(setup.tasksBytes), scenarios: {} };
  for (const name of names) {
    const r = await runScenario(name, { harnessCommit, setup });
    const dir = join(out, name);
    mkdirSync(dir, { recursive: true });
    const logBytes = canonicalJSON(r.log);
    writeFileSync(join(dir, "call-log.json"), logBytes);
    const row = { calls_sent: r.sent.length, planned: r.log.planned_calls, stopped: r.log.stopped?.reason ?? null, call_log_sha256: sha(logBytes) };
    if (r.raw) {
      writeFileSync(join(dir, "raw-run.json"), r.raw.rawRunBytes);
      const scoreBytes = canonicalJSON(r.score);
      writeFileSync(join(dir, "score.json"), scoreBytes);
      Object.assign(row, { raw_run_sha256: r.raw.raw_run_sha256, score_sha256: sha(scoreBytes), ending: r.score.ending,
        cells: r.score.cells.map((c) => ({ family: c.family, verdict: c.verdict, n_kept: c.n_kept, consumer_solved: c.consumer_solved, control_solved: c.control_solved, b: c.b_consumer_only, c: c.c_control_only, reasons: c.reasons, consumer: c.outcome_counts.consumer, control: c.outcome_counts.control })) });
    } else row.bundle_error = r.bundle_error;
    report.scenarios[name] = row;
  }
  const reportBytes = JSON.stringify(report, null, 2) + "\n";
  writeFileSync(join(out, "REPORT.json"), reportBytes);
  console.log(reportBytes);
  console.log(`REPORT.json sha256 ${sha(reportBytes)}`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e); process.exit(1); });
