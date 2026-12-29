// Tests for the Inheritance Test runner. TEST-ONLY, $0: every provider reply is made up in
// scripts/lib/inheritance-test-runner-fake.mjs; no socket, no key, no --live command.
// Claude Duet (Anthropic, Claude), round 53 item 8A, curator-prompted; initiated by xz.
// Run: node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-test-runner.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canonicalJson, instrumentSha256, scoreGate, sha256 } from "./lib/inheritance-test-core.mjs";
import { buildPacket, renderPrompt, runPilotWithFakeProvider } from "./lib/inheritance-test-harness.mjs";
import { CONFIG_OPTIONS, RunnerRefused, fileLedger, keyLeaks, ledgerState, runGate, runPilot, validateConfig, worstCase } from "./lib/inheritance-test-runner.mjs";
import { SCENARIOS, clock, curatorValues, fakeDeepSeek, readPrompt, rehearseAll, stageArgs, testConfig, testPins, testTasks } from "./lib/inheritance-test-runner-fake.mjs";
import { SpendRefusedError } from "./inheritance-001/lib/adapters.mjs";
import { priceFor } from "./inheritance-001/lib/prices.mjs";

const PINNED = "9816aa458956c16ee5fc18db7a2b90669b236d6e007a721f25bf7dc9dbd91d59";
globalThis.fetch = () => { throw new Error("NETWORK: no test may fetch"); };
const tmp = () => mkdtempSync(join(tmpdir(), "itr-"));
const memory = (entries = []) => ({ read: () => structuredClone(entries), append: (e) => entries.push(structuredClone(e)), entries });
const setup = (over = {}) => { const values = { ...curatorValues(), ...over.values }; return { values, tasks: testTasks(values), config: testConfig(over.config), ledger: memory(), now: clock() }; };
const gateArgs = (s, post, more = {}) => stageArgs({ stage: "gate", ...s, post, ...more });
const refusedWith = (code) => (e) => e instanceof RunnerRefused && e.problems.some((p) => p.code === code);
const cWins = (q) => (q.writer ? "write" : q.arm === "C" && q.handoff > 1 ? "right" : "wrong");

/** A gate that passes, scored in memory, ready for a pilot. */
async function passedGate(over = {}) {
  const s = setup(over);
  const g = await runGate(gateArgs(s, fakeDeepSeek(() => "wrong")));
  const pins = testPins(s);
  const gateReceipt = scoreGate({ values: s.values, taskManifest: s.tasks, gateRecords: g.records, pins, executedAt: g.executed_at, attempt: 1, spendSoFarUsd: g.gate_spend_usd, allowTestOnly: true });
  assert.equal(gateReceipt.verdict, "GATE_PASS");
  return { ...s, g, gateReceipt, gateRecords: g.records };
}
const pilotArgs = (s, post, more = {}) => stageArgs({ stage: "pilot", ...s, post, ...more });

let rehearsal;
const rehearsed = async () => (rehearsal ??= await rehearseAll(tmp()));
const row = async (id) => (await rehearsed()).rows.find((r) => r.id === id);

test("[R1] the pinned instrument is byte-identical", () => assert.equal(instrumentSha256().sha256, PINNED));

test("[R2] end to end, runner to the instrument's own CLI: GATE_PASS then PASS, twice, and GATE_PASS then FAIL", async () => {
  for (const [id, run] of [["E1-PASS", "PASS (4)"], ["E2-PASS-WRITERS", "PASS (4)"], ["E3-FAIL", "FAIL (5)"]]) {
    const r = await row(id);
    assert.deepEqual([r.gate, r.run, r.recorded, r.as_expected], ["GATE_PASS (G3)", run, "72/72", true], id);
  }
});

test("[R3] every scenario is refused on the scorer's real path (test_only)", async () => {
  assert.deepEqual((await rehearsed()).rows.filter((r) => r.real_path !== "refused"), []);
  assert.equal((await rehearsed()).rows.length, SCENARIOS.length);
});

test("[R4] a second rehearsal gives the same bytes", async () => assert.deepEqual(await rehearseAll(tmp()), await rehearsed()));

test("[S1] a halt: recorded as halted, nothing sent after it, gate G1 and run step 2 INCONCLUSIVE", async () => {
  const g = await row("H1-GATE-HALT"), p = await row("H2-PILOT-HALT");
  assert.deepEqual([g.gate, g.recorded, g.stopped, g.reasons], ["GATE_INCONCLUSIVE (G1)", "5/16", "HALTED", "STOP_HALTED, MISSING_SESSION x11"]);
  assert.deepEqual([p.run, p.recorded, p.stopped, p.reasons], ["INCONCLUSIVE (2)", "32/72", "HALTED", "STOP_HALTED, MISSING_SESSION x40"]);
});

test("[S2] a refusal: recorded as refusal, gate G1 and run step 2 INCONCLUSIVE", async () => {
  const g = await row("F1-GATE-REFUSAL"), p = await row("F2-PILOT-REFUSAL");
  assert.deepEqual([g.gate, g.recorded, g.stopped, g.reasons], ["GATE_INCONCLUSIVE (G1)", "5/16", "REFUSAL", "STOP_REFUSAL, MISSING_SESSION x11"]);
  assert.deepEqual([p.run, p.recorded, p.stopped, p.reasons], ["INCONCLUSIVE (2)", "56/72", "REFUSAL", "STOP_REFUSAL, MISSING_SESSION x16"]);
});

test("[S3] a cap stop: no record for a session that was never sent, gate G1 and run step 2 INCONCLUSIVE", async () => {
  const g = await row("C1-GATE-CAP"), p = await row("C2-PILOT-CAP");
  assert.deepEqual([g.gate, g.recorded, g.stopped, g.reasons], ["GATE_INCONCLUSIVE (G1)", "3/16", "GATE_COST_CAP", "MISSING_SESSION x13"]);
  assert.deepEqual([p.run, p.recorded, p.stopped, p.reasons], ["INCONCLUSIVE (2)", "31/72", "TOTAL_COST_CAP", "MISSING_SESSION x41"]);
});

test("[S4] a truncation is recorded as max_tokens; the scorer counts it as a complete session", async () => {
  assert.deepEqual([(await row("T1-ONE-CUT")).gate, (await row("T1-ONE-CUT")).run], ["GATE_PASS (G3)", "PASS (4)"]);
  const s = setup();
  const g = await runGate(gateArgs(s, fakeDeepSeek((_, n) => (n === 2 ? "cut" : "wrong"))));
  assert.equal(g.records.sessions[1].stop_reason, "max_tokens");
  assert.equal(g.records.sessions.length, 16);
});

test("[S5] REPORT, N-R53-8A-1: 88 sessions that return nothing at the output cap still score GATE_PASS, then FAIL", async () => {
  const r = await row("T2-ALL-CUT-EMPTY");
  assert.deepEqual([r.gate, r.run, r.recorded], ["GATE_PASS (G3)", "FAIL (5)", "72/72"]);
});

test("[S6] no silent retry: a timeout, a 503, a wrong model and an overrun each cost one request and are halts", async () => {
  for (const [word, code] of [["timeout", "TIMEOUT"], ["busy", "HTTP_503"], ["other_model", "WRONG_MODEL"], ["overrun", "OUTPUT_BOUND_EXCEEDED"]]) {
    const post = fakeDeepSeek((_, n) => (n === 3 ? word : "wrong"));
    const g = await runGate(gateArgs(setup(), post));
    assert.equal(post.sent.length, 3, word);
    assert.deepEqual(g.records.sessions.map((x) => x.stop_reason), ["end_turn", "end_turn", "halted"], word);
    assert.equal(g.calls[2].error_code, code);
  }
});

test("[S7] on_session_failure continue: the broken chain ends, every other session is still sent once", async () => {
  const s = await passedGate({ config: { on_session_failure: "continue" } });
  const post = fakeDeepSeek((q) => (q.arm === "B" && q.task_id === "S03" && q.handoff === 2 ? "timeout" : cWins(q)));
  const p = await runPilot(pilotArgs(s, post));
  assert.deepEqual([p.records.sessions.length, p.log.sessions_not_sent, p.log.stopped], [71, ["pilot-1-B-S03-h3"], null]);
  assert.equal(new Set(post.sent.map((q) => `${q.arm} ${q.task_id} ${q.handoff}`)).size, post.sent.length);
});

test("[P1] every prompt is the instrument's own buildPacket and renderPrompt output, one user message, no tool, no system text", async () => {
  const s = await passedGate();
  const gatePost = fakeDeepSeek(() => "wrong");
  await runGate(gateArgs(setup(), gatePost));
  gatePost.sent.forEach((q, i) => {
    const t = s.tasks.baseline_tasks[i];
    assert.equal(q.prompt, renderPrompt({ arm: "A", isGate: true, packet: buildPacket({ arm: "A", handoffIndex: 1, task: t }) }));
    assert.deepEqual(Object.keys(q.body).sort(), ["max_tokens", "messages", "model", "thinking"]);
    assert.deepEqual([q.body.max_tokens, q.body.thinking, q.body.messages.length, q.body.messages[0].role], [4000, { type: "disabled" }, 1, "user"]);
  });
  const post = fakeDeepSeek(cWins);
  const p = await runPilot(pilotArgs(s, post));
  const said = (arm, task, h) => p.records.sessions.find((x) => x.arm === arm && x.task_id === task && x.handoff_index === h);
  for (const q of post.sent) {
    const t = s.tasks.scored_tasks.find((x) => x.task_id === q.task_id);
    const before = Array.from({ length: q.handoff - 1 }, (_, i) => said(q.arm, q.task_id, i + 1));
    const verbatim = before.map((x) => `Handoff ${x.handoff_index} returned this artifact:\n${x.artifact}`);
    const own = said(q.arm, q.task_id, q.handoff);
    const packet = buildPacket({ arm: q.arm, handoffIndex: q.handoff, task: t, summaryText: before.length ? verbatim.join("\n\n") : null,
      structuredRecords: q.arm === "C" ? before.map((x, i) => ({ contribution_id: said("C", q.task_id, 3).predecessor_ids[i], handoff_index: x.handoff_index, claim: verbatim[i], enabling_note: "(none recorded)", planted_error_warning: null, provenance_sha256: sha256(x.artifact) })) : null });
    assert.equal(q.prompt, renderPrompt({ arm: q.arm, packet }));
    assert.deepEqual(own.predecessor_ids, packet.predecessor_ids);
  }
});

test("[P2] pilot order: arm by arm, or arms side by side on each task", async () => {
  const order = async (pilot_order) => { const s = await passedGate({ config: { pilot_order } }); const post = fakeDeepSeek(cWins); await runPilot(pilotArgs(s, post)); return post.sent.slice(0, 9).map((q) => `${q.arm}${q.task_id}`).filter((x, i, a) => x !== a[i - 1]); };
  assert.deepEqual(await order("arm_major"), ["AS01", "AS02", "AS03"]);
  assert.deepEqual(await order("task_interleaved"), ["AS01", "BS01", "CS01"]);
});

test("[P3] model-written history: one extra call per handoff in B and C; a writer that fails stops the chain and is not asked again", async () => {
  const over = { config: { arm_b_summary: "model_call", arm_c_record: "model_call" } };
  const s = await passedGate(over);
  const post = fakeDeepSeek(cWins);
  await runPilot(pilotArgs(s, post));
  assert.equal(post.sent.filter((q) => q.writer).length, 32);
  assert.equal(post.sent.length, 72 + 32);
  const s2 = await passedGate(over);
  const bad = fakeDeepSeek((q) => (q.writer && q.arm === "C" ? "not JSON" : cWins(q)));
  const p = await runPilot(pilotArgs(s2, bad));
  assert.equal(p.log.stopped.code, "WRITER_FAILED");
  assert.equal(bad.sent.filter((q) => q.writer && q.arm === "C").length, 1);
});

test("[K1] REPORT, N-R53-8A-2: the pinned harness fills arm C's records from the held-out key; keyLeaks sees it, and the runner's own history never does", async () => {
  const s = await passedGate();
  const seen = [];
  runPilotWithFakeProvider({ values: s.values, taskManifest: s.tasks, gateReceipt: s.gateReceipt, fakeProvider: { kind: "fake", respond: (q) => { seen.push(q); return { stop_reason: "end_turn", artifact: "an artifact with nothing in it" }; } } });
  const leaks = (q) => keyLeaks({ task: q.task, prompt: q.prompt, allowed: ["an artifact with nothing in it"] });
  assert.ok(seen.filter((q) => q.arm !== "C" || q.handoff_index === 1).every((q) => leaks(q).length === 0));
  const c = seen.find((q) => q.arm === "C" && q.handoff_index === 2);
  assert.match(c.prompt, /Use enabling check checked against drawing D-S01/);
  assert.match(c.prompt, /Avoid planted error: It ships with valve setting 4-S01\./);
  assert.ok(leaks(c).includes(c.task.enabling_check));
  for (const mode of CONFIG_OPTIONS.arm_c_record) {
    const s2 = await passedGate({ config: { arm_b_summary: mode, arm_c_record: mode } });
    const post = fakeDeepSeek((q) => (q.writer ? "write" : "a note that names no setting"));
    await runPilot(pilotArgs(s2, post));
    for (const q of post.sent) { const t = s2.tasks.scored_tasks.find((x) => x.task_id === q.task_id); assert.ok(!q.prompt.includes(t.enabling_check) && !q.prompt.includes(t.planted_error.byte_pattern) && !q.prompt.includes(t.required_tokens[0])); }
  }
});

test("[K2] REPORT, N-R53-8A-3: renderPrompt rewrites $-patterns inside a history; the runner stops before it sends such a prompt", async () => {
  const task = { task_id: "T", task_spec: "spec" };
  assert.ok(renderPrompt({ arm: "B", packet: buildPacket({ arm: "B", handoffIndex: 2, task, summaryText: "costs $$5" }) }).includes("costs $5"));
  const s = await passedGate();
  const post = fakeDeepSeek((q) => (q.arm === "B" ? "costs $$5" : cWins(q)));
  const p = await runPilot(pilotArgs(s, post));
  assert.equal(p.log.stopped.code, "PROMPT_ALTERED");
  assert.deepEqual([post.sent.at(-1).arm, post.sent.at(-1).handoff], ["B", 1]);
});

test("[M1] each request is reserved at its worst case first, then settled; a reservation left open by a crash counts in full", async () => {
  const s = setup();
  const g = await runGate(gateArgs(s, fakeDeepSeek(() => "wrong")));
  const kinds = s.ledger.entries.map((e) => e.kind);
  assert.deepEqual([kinds[0], kinds.at(-1)], ["stage_start", "stage_end"]);
  for (let i = 1; i < kinds.length - 1; i += 2) assert.deepEqual([kinds[i], kinds[i + 1]], ["reserve", "settle"]);
  const st = ledgerState(s.ledger.entries);
  assert.equal(st.unsettled, 0);
  assert.equal(g.gate_spend_usd, st.gate_nano / 1e9);
  const sum = g.calls.reduce((t, r) => t + r.cost_usd, 0);
  assert.ok(st.gate_nano / 1e9 >= sum - 1e-12 && st.gate_nano / 1e9 - sum < 1e-6);
  const crashed = ledgerState(s.ledger.entries.slice(0, 2));
  assert.equal(crashed.unsettled, 1);
  assert.equal(crashed.gate_nano, s.ledger.entries[1].reserved_nano_usd);
});

test("[M2] a file ledger reads back what was written and refuses a torn or edited line", () => {
  const path = join(tmp(), "ledger.jsonl"), l = fileLedger(path);
  assert.deepEqual(l.read(), []);
  l.append({ schema: "inheritance-test-runner-ledger/1", kind: "reserve", stage: "gate", call_id: "a", reserved_nano_usd: 5 });
  assert.equal(ledgerState(l.read()).total_nano, 5);
  l.append({ schema: "inheritance-test-runner-ledger/1", kind: "settle", call_id: "b", cost_nano_usd: 1 });
  assert.throws(() => ledgerState(l.read()), refusedWith("LEDGER_MALFORMED"));
  appendFileSync(path, '{"schema":');
  assert.throws(() => l.read(), /MALFORMED_JSON/);
});

test("[M3] with thinking on, each reservation also holds one full overrun, and an overrun stops the model", async () => {
  const s = setup({ config: { reasoning: "thinking_on", on_session_failure: "continue" } });
  const post = fakeDeepSeek((_, n) => (n === 2 ? "overrun" : "wrong"));
  const g = await runGate(gateArgs(s, post));
  assert.equal(post.sent.length, 2);
  assert.deepEqual(post.sent[0].body.thinking, { type: "enabled" });
  assert.equal(g.log.stopped.code, "BOUND_BROKEN_EARLIER");
  assert.ok(s.ledger.entries[1].reserved_nano_usd > 1_557_135_000);
});

test("[M4] the approval's own caps hold: calls and dollars for the stage it names", async () => {
  const calls = await runGate(gateArgs(setup(), fakeDeepSeek(() => "wrong"), { auth: { max_calls: 4 } }));
  assert.deepEqual([calls.log.calls_sent, calls.log.stopped.code], [4, "CALL_CAP"]);
  const money = await runGate(gateArgs(setup(), fakeDeepSeek(() => ({ does: "wrong", out: 3900 })), { auth: { max_usd: 0.05 } }));
  assert.deepEqual([money.log.calls_sent, money.log.stopped.code], [3, "APPROVAL_CAP"]);
});

test("[M5] worst case at the curator's budgets and the price table's (peak) price", () => {
  const values = curatorValues(), price = priceFor("deepseek-v4-pro", "2026-12-30");
  assert.deepEqual(price, { in: 1.32, out: 3.96 });
  const w = worstCase({ values, price, config: testConfig() });
  assert.deepEqual([w.sessions, w.per_session_usd, w.gate_attempt_usd, w.pilot_usd, w.one_gate_attempt_and_pilot_usd, w.all_gate_attempts_and_pilot_usd, w.one_overrun_usd], [{ gate: 16, pilot: 72 }, 0.05808, 0.92928, 4.18176, 5.11104, 6.04032, 0]);
  assert.equal(worstCase({ values, price, config: testConfig({ reasoning: "thinking_on" }) }).one_overrun_usd, 1.55713536);
});

test("[V1] refuses to start: no live switch, no post kind, no approval for this exact plan, no --yes, no env switch; nothing is sent", async () => {
  const post = fakeDeepSeek(() => "wrong");
  const a = () => gateArgs(setup(), post);
  for (const live of [undefined, false, "true", 1]) await assert.rejects(runGate({ ...a(), live }), refusedWith("NO_LIVE_SWITCH"));
  await assert.rejects(runGate({ ...a(), post: async () => {} }), refusedWith("NO_POST"));
  for (const change of [(x) => { x.approval.plan_sha256 = "0".repeat(64); }, (x) => { x.approval = null; }, (x) => { x.argv = ["--live"]; }, (x) => { x.env = {}; }, (x) => { x.preregistration.status = "draft"; }]) {
    const args = a(); change(args.authorization);
    await assert.rejects(runGate(args), (e) => e instanceof SpendRefusedError);
  }
  const other = setup({ config: { temperature: 0 } });
  await assert.rejects(runGate({ ...gateArgs(other, post), authorization: a().authorization }), (e) => e instanceof SpendRefusedError && /different plan/.test(e.message));
  assert.equal(post.sent.length, 0);
});

test("[V2] refuses to start: any missing or null curator value, any missing or null runner option", async () => {
  const s = setup(), post = fakeDeepSeek(() => "wrong");
  const good = gateArgs(s, post);
  for (const k of Object.keys(s.values)) {
    await assert.rejects(runGate({ ...good, values: canonicalJson({ ...s.values, [k]: null }) }), RunnerRefused, k);
    const { [k]: _, ...without } = s.values;
    await assert.rejects(runGate({ ...good, values: canonicalJson(without) }), RunnerRefused, k);
  }
  for (const k of Object.keys(s.config)) {
    await assert.rejects(runGate({ ...good, config: canonicalJson({ ...s.config, [k]: null }) }), refusedWith("MISSING_VALUE"), k);
    const { [k]: _, ...without } = s.config;
    await assert.rejects(runGate({ ...good, config: canonicalJson(without) }), refusedWith("MISSING_VALUE"), k);
  }
  const template = JSON.parse(readFileSync(new URL("../research/open-work/inheritance-test/runner/config.TEMPLATE.json", import.meta.url), "utf8"));
  assert.equal(validateConfig(template).length, Object.keys(s.config).length - 1);
  assert.equal(post.sent.length, 0);
});

test("[V3] refuses to start: a changed pin, task set, commit or checkout, and what the scorer would let through", async () => {
  const s = setup(), post = fakeDeepSeek(() => "wrong");
  const withPins = (patch) => ({ ...gateArgs(s, post), pins: canonicalJson({ ...testPins(s), ...patch }) });
  for (const k of ["instrument_sha256", "frozen_input_sha256", "task_manifest_sha256"]) await assert.rejects(runGate(withPins({ [k]: "0".repeat(64) })), refusedWith("PIN_MISMATCH"), k);
  await assert.rejects(runGate({ ...gateArgs(s, post), head: { commit: "2".repeat(40), clean: true } }), refusedWith("PIN_MISMATCH"));
  await assert.rejects(runGate({ ...gateArgs(s, post), head: { commit: "1".repeat(40), clean: false } }), refusedWith("DIRTY_CHECKOUT"));
  const edited = structuredClone(s.tasks); edited.baseline_tasks[0].task_spec += " x";
  await assert.rejects(runGate({ ...gateArgs(s, post), tasks: canonicalJson(edited) }), refusedWith("PIN_MISMATCH"));
  const remake = async (change, code) => { const t = setup(); change(t); t.tasks.baseline_set_sha256 = sha256(canonicalJson(t.tasks.baseline_tasks)); t.tasks.scored_set_sha256 = sha256(canonicalJson(t.tasks.scored_tasks)); await assert.rejects(runGate(gateArgs(t, post)), refusedWith(code), code); };
  await remake((t) => t.tasks.baseline_tasks.pop(), "COUNT_MISMATCH");
  await remake((t) => t.tasks.scored_tasks.pop(), "COUNT_MISMATCH");
  await remake((t) => { for (const a of "ABC") t.tasks.arm_budgets[a].context_budget = 64000; }, "BUDGET_MISMATCH");
  await remake((t) => { for (const a of "ABC") t.tasks.arm_budgets[a].model = "deepseek-v4-flash"; }, "BUDGET_MISMATCH");
  await remake((t) => { for (const a of "ABC") t.tasks.arm_budgets[a].tools = ["read"]; }, "TOOLS_NOT_OFFERED");
  await remake((t) => { t.values.sample_size = 2; }, "RECORD_SHAPE");
  await remake((t) => { t.values.dates.m_gate_deadline = "2026-12-29T00:00:00Z"; t.values.dates.m1_deadline = "2026-12-29T00:00:00Z"; }, "TIME_ORDER");
  await remake((t) => { t.config.price_date = "2026-12-01"; }, "PRICE_DATE");
  assert.equal(post.sent.length, 0);
});

test("[V4] TEST-ONLY stays TEST-ONLY: a network post never gets a TEST-ONLY manifest, a fake post never gets keys, and a fake post marks real-looking tasks test_only", async () => {
  const s = setup(), net = Object.assign(async () => { throw new Error("must not be called"); }, { kind: "network" });
  await assert.rejects(runGate(gateArgs(s, net)), refusedWith("TEST_ONLY_ON_REAL_PATH"));
  await assert.rejects(runGate({ ...gateArgs(s, fakeDeepSeek(() => "wrong")), keys: { DEEPSEEK_API_KEY: "TEST-ONLY-placeholder" } }), refusedWith("KEYS_WITH_FAKE_POST"));
  s.tasks.test_only = false;
  assert.equal((await runGate(gateArgs(s, fakeDeepSeek(() => "wrong")))).records.test_only, true);
});

test("[V5] attempts: a started attempt is never run again; a later one needs a new baseline set, the same scored set, and the bound", async () => {
  const s = setup(), post = () => fakeDeepSeek((_, n) => (n === 1 ? "timeout" : "wrong"));
  await runGate(gateArgs(s, post()));
  await assert.rejects(runGate(gateArgs(s, post())), refusedWith("ATTEMPT"));
  await assert.rejects(runGate(gateArgs(s, post(), { attempt: 2 })), refusedWith("BASELINE_SET_REUSED"));
  const next = { ...s, tasks: testTasks(s.values, { gateSet: "H" }) };
  const moved = { ...next, tasks: structuredClone(next.tasks) }; moved.tasks.scored_tasks.reverse(); moved.tasks.scored_set_sha256 = sha256(canonicalJson(moved.tasks.scored_tasks));
  await assert.rejects(runGate(gateArgs(moved, post(), { attempt: 2 })), refusedWith("SCORED_SET_CHANGED"));
  assert.equal((await runGate(gateArgs(next, post(), { attempt: 2 }))).attempt, 2);
  await assert.rejects(runGate(gateArgs({ ...s, tasks: testTasks(s.values, { gateSet: "J" }) }, post(), { attempt: 3 })), refusedWith("ATTEMPT_BOUND"));
});

test("[V6] the pilot refuses a gate receipt that did not pass, was edited, or was earned on other inputs", async () => {
  const s = await passedGate(), post = fakeDeepSeek(cWins);
  const go = (patch) => runPilot({ ...pilotArgs(s, post), ...patch });
  await assert.rejects(go({ gateReceipt: canonicalJson({ ...s.gateReceipt, verdict: "GATE_INCONCLUSIVE" }) }), refusedWith("GATE_NOT_PASSED"));
  await assert.rejects(go({ gateReceipt: canonicalJson({ ...s.gateReceipt, gated_count: 15 }) }), refusedWith("GATE_RECEIPT"));
  const records = structuredClone(s.gateRecords); records.sessions[0].artifact = "changed";
  await assert.rejects(go({ gateRecords: canonicalJson(records) }), refusedWith("GATE_RECEIPT"));
  await assert.rejects(go({ ledger: memory() }), refusedWith("GATE_RECEIPT"));
  await assert.rejects(runPilot(pilotArgs({ ...s, config: testConfig({ temperature: 0 }) }, post)), refusedWith("GATE_RECEIPT"));
  assert.equal(post.sent.length, 0);
  await runPilot(pilotArgs(s, post));
  await assert.rejects(runPilot(pilotArgs(s, post)), refusedWith("ATTEMPT"));
});

test("[V8] strict JSON: a duplicate key, a byte-order mark or a parsed object is refused", async () => {
  const s = setup(), good = gateArgs(s, fakeDeepSeek(() => "wrong"));
  await assert.rejects(runGate({ ...good, values: good.values.replace("{", '{"handoffs":1,') }), refusedWith("DUPLICATE_KEY"));
  await assert.rejects(runGate({ ...good, tasks: `\uFEFF${good.tasks}` }), refusedWith("MALFORMED_JSON"));
  await assert.rejects(runGate({ ...good, config: s.config }), refusedWith("MISSING_VALUE"));
});

test("[C1] a prompt that could pass the context budget is not sent; a reply that bills more input than the budget is a halt", async () => {
  const s = setup({ config: { input_tokens_per_char: 200 } });
  const post = fakeDeepSeek(() => "wrong");
  const g = await runGate(gateArgs(s, post));
  assert.deepEqual([post.sent.length, g.log.stopped.code, g.records.sessions.length], [0, "CONTEXT_BUDGET", 0]);
  const over = await runGate(gateArgs(setup(), fakeDeepSeek((_, n) => (n === 1 ? { does: "wrong", in: 32001 } : "wrong"))));
  assert.equal(over.records.sessions[0].stop_reason, "halted");
});

test("[C2] the raw record of every call reaches the journal before the next one, and holds no key", async () => {
  const s = setup(), seen = [], post = fakeDeepSeek(() => "wrong");
  await runGate({ ...gateArgs(s, post), journal: (r) => { seen.push(r); assert.equal(seen.length, post.sent.length); } });
  assert.equal(seen.length, 16);
  assert.ok(seen.every((r) => r.request_body && r.reply_sha256) && !JSON.stringify(seen).includes("placeholder"));
  assert.equal(readPrompt(post.sent[0].prompt).stage, "gate");
});
