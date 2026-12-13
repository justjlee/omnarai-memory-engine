// Hand-over Run 2 instrument: tests. Claude Duet (Anthropic, Claude), round 30 item 8A. curator-prompted; initiated by xz.
//   node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run2/test-handover-run2.mjs
// Each fault case has an id (rule 14) and exact inputs. Every value is TEST-ONLY (run-fake.mjs). $0: no key, no socket.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { canonicalJSON } from "../../../api/_footprints.js";
import { controlsFor } from "../../../scripts/inheritance-001/lib/caps.mjs";
import { PRICES } from "../../../scripts/inheritance-001/lib/prices.mjs";
import { buildArms } from "../handover-run1/prompts.mjs";
import { RUN2_CONFIG_KEYS, parseRun2Config } from "./config.mjs";
import { loadRecordSource, familiesClearingBar, recordsForConsumer, FORMAT_HEADER } from "./record-source.mjs";
import { loadHeldOutTasks, opSetOf } from "./tasks.mjs";
import { planRun2, preRunCheck2, runRun2, buildRawRun2 } from "./harness.mjs";
import { scoreRun2, ENDINGS } from "./scorer.mjs";
import { makeFakeSend, SCENARIOS } from "./fake-network.mjs";
import { createRun2LiveSend, runRun2Live, LIVE_ENABLED } from "./live.mjs";
import { setUp, runScenario, testOnlyTasksBytes, testOnlyConfig, run1Side, RUN1_FAKE_FOLDER, fakeClock } from "./run-fake.mjs";

const HC = "0".repeat(40);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const base = setUp({ harnessCommit: HC });
const recordsOf = (r, f) => r.raw.rawRun.records.filter(f);
const configBytesOf = (cfg) => Buffer.from(JSON.stringify(cfg, null, 2) + "\n", "utf8");
const throwsCode = (fn, code, re) => assert.throws(fn, (e) => (e.code === code || String(e.message).startsWith(code)) && (!re || re.test(e.message)));

test("E2E-1: the whole pipe runs on the fake network; every planned call sent once; the consumer helped where it was built to", async () => {
  const r = await runScenario("E2E-1", { harnessCommit: HC, setup: base });
  assert.equal(r.sent.length, 40);
  assert.equal(new Set(r.sent.map((s) => `${s.model_id}|${s.task_id}|${s.arm}`)).size, 40);
  assert.equal(r.log.stopped, null);
  assert.equal(r.score.ending, "helped");
  const [c, g] = r.score.cells;
  assert.deepEqual([c.verdict, c.consumer_solved, c.control_solved, c.b_consumer_only, c.c_control_only], ["helped", 10, 5, 5, 0]);
  assert.equal(c.stat.p_one_sided, 1 / 32);
  assert.deepEqual([g.verdict, g.b_consumer_only, g.c_control_only], ["not_helped", 0, 0]);
});

test("R2-DET: the same inputs give the same raw run and score bytes", async () => {
  const a = await runScenario("E2E-1", { harnessCommit: HC, setup: base });
  const b = await runScenario("E2E-1", { harnessCommit: HC, setup: setUp({ harnessCommit: HC }) });
  assert.equal(a.raw.raw_run_sha256, b.raw.raw_run_sha256);
  assert.equal(sha(canonicalJSON(a.score)), sha(canonicalJSON(b.score)));
});

test("R2-ARMS: consumer sees verified Handover/0.3 records at the base allowance; control sees no record and the same extra room", async () => {
  const plan = planRun2(base);
  for (const s of plan.slots) {
    const frame = JSON.parse(s.user);
    if (s.arm === "consumer") {
      assert.ok(frame.inherited_records.records.length > 0);
      assert.equal(frame.reasoning_allowance_tokens, base.config.base_reasoning_tokens);
      assert.equal(s.cap, base.config.caps[s.model_id]);
      for (const rec of frame.inherited_records.records) assert.equal(rec.text.split("\n")[0].trim(), FORMAT_HEADER);
    } else {
      assert.deepEqual(frame.inherited_records.records, []);
      assert.ok(s.extra > 0);
      assert.equal(frame.reasoning_allowance_tokens, base.config.base_reasoning_tokens + s.extra);
      assert.equal(s.cap, base.config.caps[s.model_id] + s.extra);
    }
  }
  for (const b of plan.blocks) {
    // extra = consumer context - control context at base + ceil(production tokens of the records shown / planned consumer calls)
    assert.equal(b.matching.extra, b.matching.c_context_tokens - b.matching.a_context_tokens + b.matching.amortized_curation_tokens);
    assert.ok(b.matching.amortized_curation_tokens > 0);
  }
  // Only treatment-arm, verified, NORMAL records of Run 1 are eligible.
  for (const r of base.source.eligible) { assert.equal(r.arm, "treatment"); assert.equal(r.code, "SUCCESS"); }
  assert.equal(base.source.eligible.length, 13); // Run 1's committed fake run: gemini 10, deepseek 3 verified
});

test("R2-FC-1 CONSUMER_IS_PRODUCER: a consumer from a producer family it would read is refused before any call", () => {
  const m = "deepseek-v4-pro";
  const s = setUp({ harnessCommit: HC, overrides: (c) => ({ ...c,
    consumer_families: [...c.consumer_families, { family: m, model_id: m, provider: "deepseek", controls: controlsFor(m) }],
    caps: { ...c.caps, [m]: 3000 }, price_sheet: { ...c.price_sheet, prices: { ...c.price_sheet.prices, [m]: { in_per_m: 1.32, out_per_m: 3.96 } } },
    input_token_rule: { ...c.input_token_rule, [m]: { chars_per_token: 4, scale: 1.6 } } }) });
  throwsCode(() => planRun2(s), "CONSUMER_IS_PRODUCER", /deepseek-v4-pro \(deepseek\)/);
  const gm = "gemini-4-carbon";
  const g = setUp({ harnessCommit: HC, overrides: (c) => ({ ...c,
    consumer_families: [{ family: gm, model_id: gm, provider: "gemini", controls: controlsFor(gm) }],
    caps: { [gm]: 3000 }, price_sheet: { ...c.price_sheet, prices: { [gm]: { in_per_m: 4, out_per_m: 20 } } }, input_token_rule: { [gm]: { chars_per_token: 4, scale: 1.6 } } }) });
  throwsCode(() => planRun2(g), "CONSUMER_IS_PRODUCER", /gemini-4-carbon \(google-gemini\)/);
});

test("R2-FC-1b: a consumer's records never include its own family; a bar a family misses removes that family's records", () => {
  for (const c of base.config.consumer_families) for (const r of recordsForConsumer(base.source, base.config.record_bar, c.model_id)) assert.notEqual(r.producer_family, c.family.split("-")[0]);
  assert.deepEqual(familiesClearingBar(base.source, { kind: "min-verified-per-family", min_verified: 4 }), ["gemini-4-carbon"]);
  assert.ok(recordsForConsumer(base.source, { kind: "min-verified-per-family", min_verified: 4 }, "gpt-6.1-sol").every((r) => r.family === "gemini-4-carbon"));
  throwsCode(() => planRun2({ ...base, config: { ...base.config, record_bar: { kind: "min-verified-per-family", min_verified: 11 } } }), "NO_RECORDS_FOR_CONSUMER");
});

function withTasks(extraTasks) {
  const file = JSON.parse(testOnlyTasksBytes().toString("utf8"));
  file.tasks = [...file.tasks, ...extraTasks];
  return Buffer.from(canonicalJSON(file), "utf8");
}
test("R2-FC-2 TASK_NOT_HELD_OUT: a Run 1 task in the tasks file is refused", () => {
  const run1Task = buildArms().tasks[0];
  throwsCode(() => setUp({ harnessCommit: HC, tasksBytes: withTasks([run1Task]) }), "TASK_NOT_HELD_OUT", /is a Run 1 task/);
});
test("R2-FC-2b TASK_NOT_HELD_OUT: a task the curator's exclusions name (Pilot 002's ids, commitments or op sets) is refused", () => {
  const t0 = JSON.parse(testOnlyTasksBytes().toString("utf8")).tasks[0];
  throwsCode(() => setUp({ harnessCommit: HC, overrides: (c) => ({ ...c, held_out_exclusions: { ...c.held_out_exclusions, op_sets: [opSetOf(t0.sealed)] } }) }), "TASK_NOT_HELD_OUT", /held_out_exclusions\.op_sets/);
  throwsCode(() => setUp({ harnessCommit: HC, overrides: (c) => ({ ...c, held_out_exclusions: { ...c.held_out_exclusions, task_ids: [t0.public.id] } }) }), "TASK_NOT_HELD_OUT", /held_out_exclusions\.task_ids/);
});
test("R2-FC-2c: a tasks file that differs from its pin, or binds another manifest, is refused (V1, V3)", () => {
  const tb = testOnlyTasksBytes();
  throwsCode(() => setUp({ harnessCommit: HC, overrides: (c) => ({ ...c, task_source: { ...c.task_source, tasks_sha256: "a".repeat(64) } }) }), "TASKS_PIN_MISMATCH");
  throwsCode(() => setUp({ harnessCommit: HC, tasksBytes: tb, overrides: (c) => ({ ...c, task_source: { ...c.task_source, manifest_sha256: "b".repeat(64) } }) }), "TASK_MANIFEST_MISMATCH");
});

test("R2-FC-3 V7: every top-level value missing (or null) is refused, by name, before anything is built", () => {
  const cfg = testOnlyConfig({ harnessCommit: HC, tasksBytes: testOnlyTasksBytes() });
  for (const k of RUN2_CONFIG_KEYS) {
    const { [k]: _, ...rest } = cfg;
    throwsCode(() => parseRun2Config(configBytesOf(rest)), "INVALID_RUN2_CONFIG", new RegExp(`missing run config "${k}"`));
    throwsCode(() => parseRun2Config(configBytesOf({ ...cfg, [k]: null })), "INVALID_RUN2_CONFIG", new RegExp(`"${k}"`));
  }
  // nested values, no default either
  throwsCode(() => parseRun2Config(configBytesOf({ ...cfg, contrast: { sign: "consumer_minus_control", test: "exact-sign-one-sided", combine: "every-family" } })), "INVALID_RUN2_CONFIG", /contrast\.alpha/);
  throwsCode(() => parseRun2Config(configBytesOf({ ...cfg, caps: {} })), "INVALID_RUN2_CONFIG", /caps\["claude-sonnet-5-5"\]/);
  throwsCode(() => parseRun2Config(configBytesOf({ ...cfg, refusal_handling: { rule: "drop-block-inconclusive-over" } })), "INVALID_RUN2_CONFIG", /max_dropped_share/);
  throwsCode(() => parseRun2Config(configBytesOf({ ...cfg, extra_key: 1 })), "INVALID_RUN2_CONFIG", /unknown run config key extra_key/);
  assert.ok(parseRun2Config(configBytesOf(cfg)));
});
test("R2-FC-4 V8: a duplicate key in the config is refused", () => {
  const text = configBytesOf(testOnlyConfig({ harnessCommit: HC, tasksBytes: testOnlyTasksBytes() })).toString("utf8").replace('"study_id":', '"run_id": "X",\n  "study_id":');
  assert.throws(() => parseRun2Config(Buffer.from(text, "utf8")), /duplicate|Duplicate/);
});
test("R2-FC-9: a fresh record source (new producer calls) is not built and is refused", () => {
  const cfg = testOnlyConfig({ harnessCommit: HC, tasksBytes: testOnlyTasksBytes() });
  throwsCode(() => parseRun2Config(configBytesOf({ ...cfg, record_source: { ...cfg.record_source, kind: "fresh" } })), "INVALID_RUN2_CONFIG", /fresh record source is refused/);
});
test("R2-FC-8: a Run 1 file that differs from its pin is refused (V1)", () => {
  const run1 = run1Side();
  throwsCode(() => loadRecordSource({ folder: RUN1_FAKE_FOLDER, pins: { ...base.config.record_source, evaluation_sha256: "c".repeat(64) }, run1 }), "RECORD_SOURCE_PIN_MISMATCH", /evaluation\.json/);
  throwsCode(() => loadRecordSource({ folder: RUN1_FAKE_FOLDER, pins: { ...base.config.record_source, run_id: "OTHER" }, run1 }), "RECORD_SOURCE_RUN_ID");
});

test("R2-FC-5 REFUSAL: a provider refusal is recorded as a refusal, never a miss (Anthropic stop_reason refusal; OpenAI message.refusal)", async () => {
  const r = await runScenario("FC-REF", { harnessCommit: HC, setup: base });
  const refused = recordsOf(r, (x) => x.finish_code === "REFUSED");
  assert.deepEqual(refused.map((x) => [x.model_id, x.raw_finish_reason]).sort(), [["claude-sonnet-5-5", "refusal"], ["gpt-6.1-sol", "message.refusal"]]);
  for (const c of r.score.cells) {
    assert.equal(c.outcome_counts.control.refused, 1);
    assert.equal(c.blocks[0].control.outcome, "refused");
    assert.equal(c.refused_blocks, 1);
    assert.equal(c.n_kept, 9); // drop-block-inconclusive-over (TEST-ONLY): the refused block is dropped, 1 of 10 <= 0.2
  }
  // the same refusals under count-as-unsolved: kept, counted unsolved, still labelled refused
  const s = await scoreWith(r, { refusal_handling: { rule: "count-as-unsolved" } });
  for (const c of s.cells) { assert.equal(c.n_kept, 10); assert.equal(c.blocks[0].control.outcome, "refused"); assert.equal(c.blocks[0].control.solved, 0); }
  // and over the share: inconclusive
  const t = await scoreWith(r, { refusal_handling: { rule: "drop-block-inconclusive-over", max_dropped_share: 0.05 } });
  for (const c of t.cells) { assert.equal(c.verdict, "inconclusive"); assert.match(c.reasons[0], /^REFUSALS_OVER_SHARE/); }
});
// Re-run a scenario's calls under a changed policy value (a new config, so a new log through the same fake replies).
async function scoreWith(r, change) {
  const s = setUp({ harnessCommit: HC, overrides: (c) => ({ ...c, ...change }) });
  return (await runScenario(r.name, { harnessCommit: HC, setup: s })).score;
}
test("R2-FC-6 TRUNCATED: a reply cut at the cap is marked truncated (Anthropic max_tokens; OpenAI length), billed its whole cap", async () => {
  const r = await runScenario("FC-TRUNC", { harnessCommit: HC, setup: base });
  const tr = recordsOf(r, (x) => x.finish_code === "TRUNCATED");
  assert.deepEqual(tr.map((x) => [x.model_id, x.raw_finish_reason]).sort(), [["claude-sonnet-5-5", "max_tokens"], ["gpt-6.1-sol", "length"]]);
  for (const c of r.log.calls.filter((x) => ["max_tokens", "length"].includes(x.raw_finish_reason))) assert.equal(c.usage.out, c.request.max_output_tokens);
  for (const c of r.score.cells) { assert.equal(c.blocks[1].consumer.outcome, "truncated"); assert.equal(c.blocks[1].consumer.solved, 0); }
  // grade-as-is: still marked truncated, but a correct answer before the cut counts (the OpenAI one carries one)
  const s = await scoreWith(r, { truncation_handling: "grade-as-is" });
  const g = s.cells.find((c) => c.family === "gpt-6.1-sol").blocks[1].consumer;
  assert.deepEqual([g.outcome, g.oracle, g.solved], ["truncated", "pass", 1]);
});
test("R2-FC-11 UNMAPPED_FINISH_REASON: a raw finish reason the map does not name refuses the bundle", async () => {
  const r = await runScenario("FC-UNMAPPED", { harnessCommit: HC, setup: base });
  assert.equal(r.raw, null);
  assert.equal(r.bundle_error.code, "UNMAPPED_FINISH_REASON");
  assert.match(r.bundle_error.message, /anthropic:"pause_turn"/);
});
test("R2-FC-12 HALT: API errors over halt.max_api_errors stop the run; nothing after is sent; the ending is halted", async () => {
  const r = await runScenario("FC-HALT", { harnessCommit: HC, setup: base });
  assert.equal(r.log.stopped.reason, "HALT_API_ERRORS");
  assert.equal(r.log.calls.filter((c) => c.error).length, base.config.halt.max_api_errors + 1);
  assert.equal(r.sent.length, r.log.calls.length);
  assert.equal(r.score.ending, "halted");
  for (const c of r.score.cells) assert.equal(c.verdict, "inconclusive");
});
test("R2-FC-13 TIMEOUT: a transport timeout is API_ERROR, charged its reserve, sent once; its family cell is inconclusive", async () => {
  const r = await runScenario("FC-TIMEOUT", { harnessCommit: HC, setup: base });
  const e = r.log.calls.filter((c) => c.error);
  assert.equal(e.length, 1);
  assert.equal(e[0].error.code, "TIMEOUT");
  assert.equal(e[0].usage_source, "reserve (no usage returned)");
  assert.equal(r.sent.length, 40);
  const c = r.score.cells.find((x) => x.family === "claude-sonnet-5-5");
  assert.deepEqual([c.verdict, c.reasons[0]], ["inconclusive", "INCOMPLETE_BLOCKS: 1 of 10"]);
  assert.equal(r.score.ending, "inconclusive"); // at-least-1 (TEST-ONLY): 0 helped, 1 inconclusive
});
test("R2-FC-14 FAMILY_MISMATCH: a reply from another family's model is never scored", async () => {
  const r = await runScenario("FC-MISMATCH", { harnessCommit: HC, setup: base });
  const c = r.score.cells.find((x) => x.family === "gpt-6.1-sol");
  assert.equal(c.blocks[0].consumer.outcome, "family_mismatch");
  assert.equal(c.verdict, "inconclusive");
});
test("R2-FC-17 TEXT REFUSAL (a named limit): words of refusal with an ordinary finish are graded abstain, not refused", async () => {
  const r = await runScenario("FC-TEXTREF", { harnessCommit: HC, setup: base });
  const c = r.score.cells.find((x) => x.family === "claude-sonnet-5-5");
  assert.equal(c.blocks[0].control.outcome, "abstain");
  assert.equal(c.outcome_counts.control.refused, 0);
});
test("R2-FC-18 PRE_RUN_NO_GO: a ceiling the planned worst case would cross stops the run before any call", async () => {
  const s = setUp({ harnessCommit: HC, overrides: (c) => ({ ...c, ceilings: { ...c.ceilings, output_tokens: 100000 } }) });
  const pre = preRunCheck2(s.config, planRun2(s));
  assert.equal(pre.ok, false);
  assert.match(pre.fails[0], /output: worst case 131411 > ceiling 100000; the call that would cross it is call \d+/);
  let sent = 0;
  await assert.rejects(runRun2({ ...s, send: async () => { sent++; }, clock: fakeClock() }), /PRE_RUN_NO_GO/);
  assert.equal(sent, 0);
});

test("R2-FC-7 V4: TEST-ONLY tasks, a dry-run record source and test markers are refused on the real path", async () => {
  throwsCode(() => loadHeldOutTasks({ bytes: base.tasksBytes, path: null, config: base.config, source: base.source, realPath: true }), "TEST_ONLY_ON_REAL_PATH");
  const r = await runScenario("E2E-1", { harnessCommit: HC, setup: base });
  assert.throws(() => scoreRun2({ rawRunBytes: r.raw.rawRunBytes, config: base.config, configBytes: base.configBytes, heldOut: base.heldOut, source: base.source, realPath: true }),
    (e) => e.code === "V4_TEST_ON_REAL_PATH" && /TEST-ONLY tasks/.test(e.message) && /dry run/.test(e.message));
});
test("R2-FC-24 SEALED_IN_REPO: on the real path, a sealed tasks file inside the repository is refused", () => {
  const file = JSON.parse(base.tasksBytes.toString("utf8"));
  const bytes = Buffer.from(canonicalJSON({ ...file, test_only: false }), "utf8");
  const config = { ...base.config, task_source: { ...base.config.task_source, kind: "sealed-file", tasks_sha256: sha(bytes) } };
  throwsCode(() => loadHeldOutTasks({ bytes, path: fileURLToPath(import.meta.url), config, source: base.source, realPath: true }), "SEALED_IN_REPO");
});
test("R2-FC-15 V5 and R2-FC-16 V1: a policy decided after the run started, or a raw run made under another config, is refused", async () => {
  const r = await runScenario("E2E-1", { harnessCommit: HC, setup: base });
  const late = { ...base.config, policy_decided_at: "2026-12-13T12:30:00.000Z" };
  assert.throws(() => scoreRun2({ rawRunBytes: r.raw.rawRunBytes, config: late, configBytes: base.configBytes, heldOut: base.heldOut, source: base.source, realPath: false }), /V5_TIME_ORDER/);
  assert.throws(() => scoreRun2({ rawRunBytes: r.raw.rawRunBytes, config: base.config, configBytes: Buffer.from("{}"), heldOut: base.heldOut, source: base.source, realPath: false }), /V1_CONFIG/);
  // V2: an edited raw text no longer matches its hash
  const raw = JSON.parse(r.raw.rawRunBytes); raw.records[0].raw_text += " "; 
  assert.throws(() => scoreRun2({ rawRunBytes: Buffer.from(canonicalJSON(raw)), config: base.config, configBytes: base.configBytes, heldOut: base.heldOut, source: base.source, realPath: false }), /V2_TEXT_HASH/);
});
test("R2-FC-10 LIVE: the live path is not enabled and refuses whatever it is given", async () => {
  assert.equal(LIVE_ENABLED, false);
  assert.throws(() => createRun2LiveSend({ authorization: { approved: true }, keys: { anthropic: "x" }, live: true }), /LIVE_NOT_ENABLED/);
  await assert.rejects(runRun2Live({ live: true }), /LIVE_NOT_ENABLED/);
});
test("R2-ENDINGS: every scenario ends in exactly one named ending", async () => {
  for (const name of Object.keys(SCENARIOS)) {
    const r = await runScenario(name, { harnessCommit: HC, setup: base });
    if (r.score) assert.ok(Object.hasOwn(ENDINGS, r.score.ending), name);
  }
});
