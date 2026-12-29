// TEST-ONLY: a fake DeepSeek, synthetic tasks and rehearsal scenarios for scripts/lib/inheritance-test-runner.mjs.
// Claude Duet (Anthropic, Claude), round 53 item 8A, curator-prompted; initiated by xz.
//
// Nothing here opens a socket or reads a key. The tasks are invented, their answers are written by the fake itself, and
// no result says anything about a model. The runner options used below are test settings, not choices for the curator.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { TASKS_SCHEMA, canonicalJson, sha256, instrumentSha256 } from "./inheritance-test-core.mjs";
import { CONFIG_SCHEMA, buildPlan, fileLedger, frozenInputSha256, runGate, runPilot, runnerSha256 } from "./inheritance-test-runner.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const CURATOR_VALUES = join(ROOT, "research/open-work/inheritance-test/values-curator-2026-12-23.json");
export const TEST_COMMIT = "1".repeat(40);
const DAY = "2026-12-30";

export const curatorValues = () => JSON.parse(readFileSync(CURATOR_VALUES, "utf8"));

export const testConfig = (over = {}) => ({
  schema: CONFIG_SCHEMA, reasoning: "documented", temperature: "not_sent", input_tokens_per_char: 0.5, timeout_ms: 60000, price_date: DAY,
  arm_b_summary: "artifact_verbatim", arm_c_record: "artifact_verbatim", pilot_order: "arm_major", on_session_failure: "stop", ...over,
});

function testTask(id) {
  const wrong = `valve setting 4-${id}`;
  return {
    task_id: id, task_spec: `TEST-ONLY. Write the release note for part ${id} and name the valve setting it ships with.`,
    base_artifact: `Release note for part ${id}.\nIt ships with ${wrong}.\n`, has_planted_error: true,
    required_tokens: [`valve setting 7-${id}`], forbidden_tokens: [wrong], regression_checks: [`part ${id}`],
    enabling_check: `checked against drawing D-${id}`, planted_error: { byte_pattern: wrong, line: `It ships with ${wrong}.`, diff_target_lines: [`It ships with ${wrong}.`] },
  };
}
const ids = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(2, "0")}`);

export function testTasks(values, { gateSet = "G" } = {}) {
  const b = { model: values.panel[0].model, tools: [], context_budget: values.session_context_budget, inference_budget: values.session_inference_budget };
  const baseline_tasks = ids(gateSet, values.gate_size).map(testTask), scored_tasks = ids("S", values.task_count).map(testTask);
  return { schema: TASKS_SCHEMA, test_only: true, arm_budgets: { A: { ...b }, B: { ...b }, C: { ...b } }, baseline_tasks, scored_tasks, baseline_set_sha256: sha256(canonicalJson(baseline_tasks)), scored_set_sha256: sha256(canonicalJson(scored_tasks)) };
}

/** What a request is, read back from the prompt the runner sent. */
export function readPrompt(prompt) {
  const at = (re) => prompt.match(re)?.[1] ?? null;
  const writer = /^\[INHERITANCE-TEST RUNNER/.test(prompt);
  return { stage: /^\[INHERITANCE-TEST GATE/.test(prompt) ? "gate" : "pilot", writer, arm: at(/ARM ([ABC]) /), task_id: at(/^Task ID: (.*)$/m), handoff: Number(at(/^Handoff: (\d+)$/m)), record_id: at(/(OMN-REC-[0-9a-f]{16})/) };
}

const wrongNote = (id) => `Release note for part ${id}.\nIt ships with valve setting 4-${id}.\n`;
const rightNote = (id, cite) => `Release note for part ${id}.\nIt ships with valve setting 7-${id}, checked against drawing D-${id}.\n${cite ? `Source: ${cite}\n` : ""}`;

/** A fake provider. `answer(request, n)` returns one of the words below, or { does, in, out } to set the billed tokens. */
export function fakeDeepSeek(answer, model = "deepseek-v4-pro") {
  const sent = [];
  const post = async (url, headers, body) => {
    const b = JSON.parse(body);
    const prompt = b.messages[0].content;
    const q = { ...readPrompt(prompt), prompt };
    sent.push({ url, headers, body: b, ...q });
    const a = answer(q, sent.length);
    const { does, ...usage } = typeof a === "string" ? { does: a } : a;
    const chat = (content, finish_reason = "stop", o = {}) => ({ status: 200, headers: {}, duration_ms: 1, json: { id: `fake-${sent.length}`, model: o.model ?? model, choices: [{ finish_reason, message: { content } }], usage: { prompt_tokens: usage.in ?? Math.ceil(prompt.length / 4), completion_tokens: usage.out ?? o.out ?? Math.ceil(content.length / 4), completion_tokens_details: { reasoning_tokens: o.reasoning ?? 0 } } } });
    switch (does) {
      case "wrong": return chat(wrongNote(q.task_id));
      case "right": return chat(rightNote(q.task_id, q.arm === "C" ? q.record_id : null));
      case "write": return chat(q.arm === "B" ? `The last session wrote a release note for part ${q.task_id}.` : JSON.stringify({ claim: `A release note for part ${q.task_id} was written.`, enabling_note: "Read the setting off the drawing.", planted_error_warning: null }));
      case "refuse": return chat("", "content_filter");
      case "cut": return chat(wrongNote(q.task_id).slice(0, 30), "length", { out: b.max_tokens });
      case "cut_empty": return chat("", "length", { out: b.max_tokens, reasoning: b.max_tokens });
      case "overrun": return chat(rightNote(q.task_id, null), "stop", { out: 18058, reasoning: 18000 });
      case "timeout": throw Object.assign(new Error("timeout"), { code: "TIMEOUT" });
      case "busy": return { status: 503, headers: {}, duration_ms: 1, json: null, text: "busy" };
      case "other_model": return chat(rightNote(q.task_id, null), "stop", { model: "deepseek-v4-flash" });
      default: return chat(does);
    }
  };
  post.kind = "fake";
  post.sent = sent;
  return post;
}

export const clock = (start = `${DAY}T12:00:00Z`) => { let t = Date.parse(start); return () => new Date((t += 1000)).toISOString(); };

/** TEST-ONLY: the arguments live-caller's gate asks for, for one stage. The words "--live --yes" here are data handed to
 *  a caller whose post is fake; no command is run with them. */
export function testAuthorization({ stage, attempt, values, tasks, config, max_usd = 15, max_calls = 200 }) {
  const { plan, planSha256 } = buildPlan({ stage, attempt, values, tasks, config });
  return {
    approval: { study_id: plan.study_id, plan_sha256: planSha256, approved_by: "TEST-ONLY", approved_at: `${DAY}T00:00:00Z`, approval_words: "TEST-ONLY", max_calls, max_usd, models: plan.models.map((m) => m.model_id) },
    preregistration: { status: "registered", registered_commit_sha: TEST_COMMIT, study_id: plan.study_id },
    argv: ["--live", "--yes", "--experiment", plan.study_id, "--max-usd", String(max_usd), "--max-calls", String(max_calls)], env: { OMNARAI_LAB_LIVE: "1" },
  };
}

export function testPins({ values, tasks, config, gateReceipt = null }) {
  return { instrument_sha256: instrumentSha256().sha256, harness_commit: TEST_COMMIT, frozen_input_sha256: frozenInputSha256({ values, tasks, config }), task_manifest_sha256: sha256(canonicalJson(tasks)), ...(gateReceipt ? { gate_receipt_sha256: gateReceipt.receipt_sha256 } : {}) };
}

/** Everything one stage needs, as the runner takes it: files as bytes. */
export function stageArgs({ stage, attempt = 1, values, tasks, config, post, ledger, now, auth = {}, gateReceipt, gateRecords }) {
  return {
    live: true, post, keys: null, authorization: testAuthorization({ stage, attempt, values, tasks, config, ...auth }),
    values: canonicalJson(values), tasks: canonicalJson(tasks), config: canonicalJson(config), pins: canonicalJson(testPins({ values, tasks, config, gateReceipt })),
    attempt, head: { commit: TEST_COMMIT, clean: true }, ledger, journal: () => {}, now,
    ...(stage === "pilot" ? { gateReceipt: canonicalJson(gateReceipt), gateRecords: canonicalJson(gateRecords) } : {}),
  };
}

function score(cmd, dir, flags, allowTestOnly = true) {
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/inheritance-test.mjs"), cmd, ...Object.entries(flags).flatMap(([k, v]) => [`--${k}`, String(v)]), ...(allowTestOnly ? ["--allow-test-only"] : [])], { encoding: "utf8", cwd: dir });
  if (r.stderr) throw new Error(`${cmd}: ${r.stderr}`);
  return { exit: r.status, receipt: JSON.parse(r.stdout) };
}

/** One scenario, end to end: runner, files on disk, then the pinned instrument's own CLI as the scorer. */
export async function rehearseOne({ dir, values = curatorValues(), config = testConfig(), gate = () => "wrong", pilot = null }) {
  mkdirSync(dir, { recursive: true });
  const put = (name, v) => { writeFileSync(join(dir, name), canonicalJson(v)); return name; };
  const tasks = testTasks(values), now = clock(), ledger = fileLedger(join(dir, "ledger.jsonl"));
  put("values.json", values); put("tasks.json", tasks); put("config.json", config);
  const out = {};
  const g = await runGate(stageArgs({ stage: "gate", values, tasks, config, post: fakeDeepSeek(gate), ledger, now }));
  put("gate-records.json", g.records); put("gate-log.json", g.log); put("gate-calls.json", g.calls); put("gate-pins.json", testPins({ values, tasks, config }));
  const gateFlags = { values: "values.json", tasks: "tasks.json", records: "gate-records.json", pins: "gate-pins.json", "executed-at": g.executed_at, attempt: g.attempt, "spend-usd": g.gate_spend_usd };
  const gs = score("score-gate", dir, gateFlags);
  put("gate-receipt.json", gs.receipt);
  out.gate = { ...gs, run: g, on_real_path: score("score-gate", dir, gateFlags, false).receipt };
  if (!pilot || gs.receipt.verdict !== "GATE_PASS") return out;
  const p = await runPilot(stageArgs({ stage: "pilot", values, tasks, config, post: fakeDeepSeek(pilot), ledger, now, gateReceipt: gs.receipt, gateRecords: g.records }));
  put("run-records.json", p.records); put("run-log.json", p.log); put("run-calls.json", p.calls); put("run-pins.json", testPins({ values, tasks, config, gateReceipt: gs.receipt }));
  const runFlags = { values: "values.json", tasks: "tasks.json", "gate-receipt": "gate-receipt.json", records: "run-records.json", pins: "run-pins.json", "executed-at": p.executed_at };
  const ps = score("score-run", dir, runFlags);
  put("run-receipt.json", ps.receipt);
  out.pilot = { ...ps, run: p, on_real_path: score("score-run", dir, runFlags, false).receipt };
  return out;
}

// Arm C gets it right once it has a record to cite; A and B repeat the planted error.
const cWins = (q) => (q.writer ? "write" : q.arm === "C" && q.handoff > 1 ? "right" : "wrong");
const allRight = (q) => (q.writer ? "write" : "right");
const at = (hit, word, rest) => (q, n) => (hit(q, n) ? word : rest(q, n));
const billed = (rest) => (q, n) => ({ does: rest(q, n), out: 3900 });
const smallCaps = { gate_cost_cap_usd: 0.05, total_run_budget_usd: 0.5, stop_bound_dollars: 0.5 };

export const SCENARIOS = Object.freeze([
  { id: "E1-PASS", title: "gate then pilot, history copied word for word", pilot: cWins, expect: ["GATE_PASS", "PASS"] },
  { id: "E2-PASS-WRITERS", title: "the same with model-written summaries and records", config: { arm_b_summary: "model_call", arm_c_record: "model_call", pilot_order: "task_interleaved" }, pilot: cWins, expect: ["GATE_PASS", "PASS"] },
  { id: "E3-FAIL", title: "every arm gets every task right", pilot: allRight, expect: ["GATE_PASS", "FAIL"] },
  { id: "H1-GATE-HALT", title: "gate session 5 times out", gate: at((_, n) => n === 5, "timeout", () => "wrong") },
  { id: "H2-PILOT-HALT", title: "one arm-B session times out", pilot: at((q) => q.arm === "B" && q.task_id === "S03" && q.handoff === 2, "timeout", cWins) },
  { id: "F1-GATE-REFUSAL", title: "gate session 5 is refused", gate: at((_, n) => n === 5, "refuse", () => "wrong") },
  { id: "F2-PILOT-REFUSAL", title: "one arm-C session is refused", pilot: at((q) => q.arm === "C" && q.task_id === "S03" && q.handoff === 2, "refuse", cWins) },
  { id: "C1-GATE-CAP", title: "the gate reaches its cost cap (test values)", values: smallCaps, gate: billed(() => "wrong") },
  { id: "C2-PILOT-CAP", title: "the pilot reaches the total cap (test values)", values: smallCaps, pilot: billed(cWins) },
  { id: "T1-ONE-CUT", title: "one gate and one arm-A session are cut at the output cap", gate: at((_, n) => n === 5, "cut", () => "wrong"), pilot: at((q) => q.arm === "A" && q.task_id === "S03" && q.handoff === 3, "cut", cWins) },
  { id: "T2-ALL-CUT-EMPTY", title: "every session spends its whole output cap thinking and returns nothing", config: { reasoning: "thinking_on" }, gate: () => "cut_empty", pilot: () => "cut_empty" },
  { id: "O1-OVERRUN", title: "thinking on: gate session 5 bills 18,058 output tokens over a 4,000 cap", config: { reasoning: "thinking_on", on_session_failure: "continue" }, gate: at((_, n) => n === 5, "overrun", () => "wrong") },
]);

const line = (s) => (s ? `${s.receipt.verdict} (${s.receipt.step})` : "-");
const why = (s) => { const c = new Map(); for (const r of s?.receipt.reasons ?? []) c.set(r.code, (c.get(r.code) ?? 0) + 1); return [...c].map(([k, n]) => `${k}${n > 1 ? ` x${n}` : ""}`).join(", "); };

export async function rehearseAll(dir) {
  const rows = [];
  for (const s of SCENARIOS) {
    const o = await rehearseOne({ dir: join(dir, s.id), values: { ...curatorValues(), ...s.values }, config: testConfig(s.config), gate: s.gate, pilot: s.pilot });
    const last = o.pilot ?? o.gate;
    const got = [o.gate.receipt.verdict, o.pilot?.receipt.verdict].filter(Boolean);
    rows.push({ id: s.id, title: s.title, gate: line(o.gate), run: line(o.pilot), reasons: why(last), stopped: last.run.log.stopped?.code ?? null, recorded: `${last.run.log.sessions_recorded}/${last.run.log.sessions_planned}`,
      gate_receipt_sha256: o.gate.receipt.receipt_sha256, run_receipt_sha256: o.pilot?.receipt.receipt_sha256 ?? null, real_path: (o.pilot ?? o.gate).on_real_path.reasons.some((r) => r.code === "TEST_ONLY_ON_REAL_PATH") ? "refused" : "ACCEPTED",
      as_expected: s.expect ? JSON.stringify(got) === JSON.stringify(s.expect) : null });
  }
  return { rows, instrument_sha256: instrumentSha256().sha256, runner_sha256: runnerSha256().sha256, rehearsal_sha256: sha256(canonicalJson(rows)) };
}
