// Tests for scripts/lib/live-caller.mjs. DRAFT. Every HTTP exchange here is FAKE: a `post` function written in this
// file answers with provider-shaped JSON. No test opens a socket, reads a key, or calls a provider.
// Run: node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-live-caller.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { createLiveCaller, buildRequest, gateTransport, relayProvider, stopClass, toolKeysIn, STOPS } from "./lib/live-caller.mjs";
import { createHttpsTransport, SpendRefusedError } from "./inheritance-001/lib/adapters.mjs";
import { controlsFor } from "./inheritance-001/lib/caps.mjs";
import { priceFor } from "./inheritance-001/lib/prices.mjs";
import { OPENROUTER_MODELS, openRouterControls } from "./lib/live-caller-openrouter.mjs";
import { THINKING_ON } from "./lib/live-caller-thinking.mjs";

const sha256 = (s) => createHash("sha256").update(s, "utf8").digest("hex");
const KEYS = { ANTHROPIC_API_KEY: "sk-ant-x-0000000000", OPENAI_API_KEY: "sk-oai-x-0000000000", DEEPSEEK_API_KEY: "sk-ds-x-00000000000", GEMINI_API_KEY: "gm-x-00000000000000", XAI_API_KEY: "xai-x-0000000000000", OPENROUTER_API_KEY: "sk-or-x-000000000000" };
const entry = (model_id, provider) => ({ model_id, provider, controls: controlsFor(model_id) });
const SONNET = entry("claude-sonnet-5-5", "anthropic"), DS = entry("deepseek-v4-pro", "deepseek"), GPT = entry("gpt-6.1-sol", "openai"), GEM = entry("gemini-4-carbon", "gemini");
const PANEL = [SONNET, DS, GPT, GEM];

// TEST-ONLY authorization: the shape adapters.mjs checkLiveAuthorization wants, as in scripts/test-inheritance-001-caps.mjs.
function authFor(panel, { usd = 5, calls = 500 } = {}) {
  const plan = { study_id: "live-caller-test", models: panel };
  return { approval: { study_id: plan.study_id, plan_sha256: "f".repeat(64), approved_by: "test", approved_at: "2026-12-09T00:00:00Z", approval_words: "TEST-ONLY", max_calls: calls, max_usd: usd, models: panel.map((m) => m.model_id) },
    preregistration: { status: "registered", registered_commit_sha: "abc1234" }, plan, planSha256: "f".repeat(64),
    argv: ["--live", "--yes", "--experiment", plan.study_id, "--max-usd", String(usd), "--max-calls", String(calls)], env: { OMNARAI_LAB_LIVE: "1" } };
}

// Provider-shaped replies, as the adapter tests write them.
const reply = {
  anthropic: ({ text = "ok", stop = "end_turn", inTok = 100, outTok = 20, content } = {}) => ({ status: 200, headers: { "request-id": "req_a" }, json: { model: "claude-sonnet-5-5", stop_reason: stop, content: content || [{ type: "text", text }], usage: { input_tokens: inTok, output_tokens: outTok } } }),
  chat: (model) => ({ text = "ok", finish = "stop", inTok = 100, outTok = 20, reasoning = 0, message } = {}) => ({ status: 200, headers: {}, json: { id: "c1", model, choices: [{ finish_reason: finish, message: message || { content: text } }], usage: { prompt_tokens: inTok, completion_tokens: outTok, completion_tokens_details: { reasoning_tokens: reasoning } } } }),
  gemini: ({ text = "ok", status = "completed", inTok = 100, outTok = 20, thought = 5, steps } = {}) => ({ status: 200, headers: {}, json: { id: "i1", model: "gemini-4-carbon", status, steps: steps || [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text }] }], usage: { total_input_tokens: inTok, total_output_tokens: outTok, total_thought_tokens: thought } } }),
};

/** A fake post: records every request and answers from `answer(url, body)`. */
function fakePost(answer) {
  const sent = [];
  const post = async (url, headers, body, timeoutMs) => { sent.push({ url, headers, body: JSON.parse(body), raw: body, timeoutMs }); const a = await answer(url, JSON.parse(body), sent.length); if (a instanceof Error) throw a; return { duration_ms: 1, ...a }; };
  post.sent = sent;
  return post;
}
const t0 = Date.parse("2026-12-09T12:00:00Z");
const clock = () => { let t = t0; return () => new Date((t += 1000)).toISOString(); };
function makeCaller(post, { panel = PANEL, records = [], inputTokensPerChar = 0.5 } = {}) {
  return { caller: createLiveCaller({ authorization: authFor(panel), panel, keys: KEYS, post, priceDate: "2026-11-20", inputTokensPerChar, timeoutMs: 60000, onRecord: (r) => records.push(r), now: clock() }), records };
}
const user = (content) => [{ role: "user", content }];

test("L1 for one user message the request is byte-identical to adapters.mjs createHttpsTransport, for every boundable model", async () => {
  for (const m of PANEL) for (const temperature of m.provider === "anthropic" ? [undefined] : [undefined, 0]) {
    const theirs = []; const send = createHttpsTransport(KEYS, { post: async (url, headers, body) => { theirs.push({ url, headers, body }); return {}; } });
    await send({ provider: m.provider, model_id: m.model_id, input: { system: "SYS", user: "Hello" }, temperature, max_output_tokens: 777, timeout_ms: 1 });
    const mine = buildRequest({ provider: m.provider, model_id: m.model_id, system: "SYS", messages: user("Hello"), temperature, max_tokens: 777 }, KEYS);
    assert.deepEqual({ url: mine.url, headers: mine.headers, body: mine.body }, theirs[0], `${m.model_id} temperature=${temperature}`);
  }
});

test("L2 construction refuses: a missing approval part, a model with no documented joint bound, a missing key, a missing curator value", () => {
  const post = fakePost(() => reply.anthropic());
  const base = { authorization: authFor([SONNET]), panel: [SONNET], keys: KEYS, post, priceDate: "2026-11-20", inputTokensPerChar: 0.5, timeoutMs: 1000, onRecord: () => {}, now: clock() };
  assert.doesNotThrow(() => createLiveCaller(base));
  const bad = (patch, re) => assert.throws(() => createLiveCaller({ ...base, ...patch }), (e) => e instanceof SpendRefusedError && re.test(e.message), re.source);
  bad({ authorization: { ...authFor([SONNET]), env: {} } }, /OMNARAI_LAB_LIVE/);
  bad({ authorization: { ...authFor([SONNET]), argv: ["--live"] } }, /--yes/);
  const grok = entry("grok-4.7", "xai");
  bad({ authorization: authFor([grok]), panel: [grok] }, /grok-4\.7/);              // cap_enforced false: no joint bound
  const opus = { model_id: "claude-opus-5-5", provider: "anthropic", controls: null };
  bad({ authorization: authFor([opus]), panel: [opus] }, /claude-opus-5-5/);       // no caps.mjs entry
  bad({ keys: { OPENAI_API_KEY: KEYS.OPENAI_API_KEY } }, /no key given for provider anthropic/);
  bad({ panel: [DS], authorization: authFor([SONNET]) }, /different models/);
  bad({ inputTokensPerChar: undefined }, /inputTokensPerChar/);
  bad({ timeoutMs: undefined }, /timeoutMs/);
  bad({ priceDate: undefined }, /priceDate/);
  bad({ onRecord: undefined }, /onRecord/);
});

test("L3 stop classes: each provider's raw stop value maps to end | truncated | refused | error, unknown values to error", async () => {
  const cases = [
    ["anthropic", reply.anthropic({ stop: "end_turn" }), "end"], ["anthropic", reply.anthropic({ stop: "stop_sequence" }), "end"],
    ["anthropic", reply.anthropic({ stop: "max_tokens" }), "truncated"], ["anthropic", reply.anthropic({ stop: "model_context_window_exceeded" }), "truncated"],
    ["anthropic", reply.anthropic({ stop: "refusal", text: "" }), "refused"], ["anthropic", reply.anthropic({ stop: "pause_turn" }), "error"],
    ["deepseek", reply.chat("deepseek-v4-pro")({ finish: "stop" }), "end"], ["deepseek", reply.chat("deepseek-v4-pro")({ finish: "length" }), "truncated"],
    ["openai", reply.chat("gpt-6.1-sol")({ finish: "content_filter" }), "refused"], ["openai", reply.chat("gpt-6.1-sol")({ message: { content: null, refusal: "I can't help with that." } }), "refused"],
    ["openai", reply.chat("gpt-6.1-sol")({ finish: "insufficient_system_resource" }), "error"],
    ["gemini", reply.gemini({ status: "completed" }), "end"], ["gemini", reply.gemini({ status: "incomplete" }), "truncated"], ["gemini", reply.gemini({ status: "failed" }), "error"],
  ];
  for (const [provider, res, want] of cases) {
    const m = PANEL.find((x) => x.provider === provider);
    const { caller } = makeCaller(fakePost(() => res));
    const r = await caller.call({ model_id: m.model_id, system: "S", messages: user("Q"), max_tokens: 1000 });
    assert.equal(r.stop, want, `${provider} ${JSON.stringify(res.json.stop_reason ?? res.json.status ?? res.json.choices?.[0]?.finish_reason)}`);
    assert.ok(STOPS.includes(r.stop));
  }
  assert.equal(stopClass("anthropic", null, {}), "error");
});

test("L4 no tool is ever offered: a body with a tool key is refused before sending; a tool call in a reply makes the call an error", async () => {
  assert.deepEqual(toolKeysIn({ a: [{ b: { tools: [] } }], tool_choice: "auto" }), ["$.a[0].b.tools", "$.tool_choice"]);
  for (const m of PANEL) {
    const req = buildRequest({ provider: m.provider, model_id: m.model_id, system: "S", messages: user("Q"), max_tokens: 10 }, KEYS);
    assert.deepEqual(toolKeysIn(JSON.parse(req.body)), [], `${m.model_id} request offers no tool`);
  }
  const used = [
    [SONNET, reply.anthropic({ stop: "tool_use", content: [{ type: "text", text: "x" }, { type: "tool_use", id: "t", name: "f", input: {} }] })],
    [SONNET, reply.anthropic({ stop: "end_turn", content: [{ type: "server_tool_use", id: "t", name: "web_search", input: {} }] })],
    [GPT, reply.chat("gpt-6.1-sol")({ finish: "tool_calls", message: { content: null, tool_calls: [{ id: "1", type: "function", function: { name: "f", arguments: "{}" } }] } })],
    [GEM, reply.gemini({ steps: [{ type: "function_call", name: "f" }, { type: "model_output", content: [{ type: "text", text: "x" }] }] })],
  ];
  for (const [m, res] of used) {
    const { caller, records } = makeCaller(fakePost(() => res));
    const r = await caller.call({ model_id: m.model_id, system: "S", messages: user("Q"), max_tokens: 1000 });
    assert.equal(r.stop, "error"); assert.equal(r.error_code, "TOOL_USED", m.model_id);
    assert.ok(r.cost_usd > 0, "a tool call is still billed and counted");
    assert.equal(records.length, 1);
  }
});

test("L5 tokens: output and thinking are reported apart and add up to the billed output; above the cap the call is an error", async () => {
  const rows = [
    [GPT, reply.chat("gpt-6.1-sol")({ outTok: 300, reasoning: 200 }), { output_tokens: 100, thinking_tokens: 200, thinking_reported: true }],
    [DS, reply.chat("deepseek-v4-pro")({ outTok: 50, reasoning: 0 }), { output_tokens: 50, thinking_tokens: 0, thinking_reported: true }],
    [GEM, reply.gemini({ outTok: 40, thought: 60 }), { output_tokens: 40, thinking_tokens: 60, thinking_reported: true }],
    [SONNET, reply.anthropic({ outTok: 90 }), { output_tokens: 90, thinking_tokens: 0, thinking_reported: false }],
  ];
  for (const [m, res, want] of rows) {
    const { caller } = makeCaller(fakePost(() => res));
    const r = await caller.call({ model_id: m.model_id, system: "S", messages: user("Q"), max_tokens: 1000 });
    assert.deepEqual({ output_tokens: r.output_tokens, thinking_tokens: r.thinking_tokens, thinking_reported: r.thinking_reported }, want, m.model_id);
    assert.equal(r.output_tokens + r.thinking_tokens, r.billed_output_tokens);
    assert.equal(r.stop, "end");
  }
  const { caller } = makeCaller(fakePost(() => reply.gemini({ outTok: 900, thought: 200 })));
  const r = await caller.call({ model_id: GEM.model_id, system: "S", messages: user("Q"), max_tokens: 1000 });
  assert.deepEqual([r.stop, r.error_code, r.billed_output_tokens], ["error", "OUTPUT_BOUND_EXCEEDED", 1100]);
});

test("L6 cost: priced from usage at list price; a timeout or lost connection is charged its worst case, never $0; an HTTP error is $0 as the adapter prices it", async () => {
  const { caller, records } = makeCaller(fakePost(() => reply.anthropic({ inTok: 2000, outTok: 1000 })));
  const ok = await caller.call({ model_id: SONNET.model_id, system: "S", messages: user("Q"), max_tokens: 1000 });
  const p = priceFor("claude-sonnet-5-5", "2026-11-20");
  assert.equal(ok.cost_status, "priced"); assert.equal(ok.cost_usd, +((2000 * p.in + 1000 * p.out) / 1e6).toFixed(6));
  const sysPlusUser = "S".length + "Q".length;
  assert.equal(ok.worst_case_usd, +((Math.ceil(sysPlusUser * 0.5) * p.in + 1000 * p.out) / 1e6).toFixed(8));
  assert.equal(caller.worstCaseUsd(SONNET.model_id, 2, 1000), ok.worst_case_usd);
  assert.equal(ok.cost_over_worst_case, true, "2000 input tokens from 2 characters is above the allowance, and is flagged");
  for (const [err, code] of [[Object.assign(new Error("timeout"), { code: "TIMEOUT" }), "TIMEOUT"], [Object.assign(new Error("socket hang up"), { code: "ECONNRESET" }), "TRANSPORT_ERROR"]]) {
    const { caller: c2 } = makeCaller(fakePost(() => err));
    const r = await c2.call({ model_id: SONNET.model_id, system: "S", messages: user("Q"), max_tokens: 1000 });
    assert.deepEqual([r.stop, r.error_code, r.cost_status], ["error", code, "assumed-worst-case"]);
    assert.equal(r.cost_usd, r.worst_case_usd); assert.ok(r.cost_usd > 0);
  }
  const { caller: c3 } = makeCaller(fakePost(() => ({ status: 529, headers: {}, json: { error: { message: "overloaded" } } })));
  const e = await c3.call({ model_id: SONNET.model_id, system: "S", messages: user("Q"), max_tokens: 1000 });
  assert.deepEqual([e.stop, e.error_code, e.cost_usd, e.cost_status, e.http_status], ["error", "HTTP_529", 0, "error-no-usage", 529]);
  assert.equal(records.length, 1);
});

test("L7 the ledger record: one per call, before the call returns; keys never in it; the verbatim reply and its hash kept", async () => {
  const records = [];
  const post = fakePost(() => reply.chat("deepseek-v4-pro")({ text: "VERBATIM ✓" }));
  const { caller } = makeCaller(post, { records });
  const r = await caller.call({ model_id: DS.model_id, system: "S", messages: user("Q"), max_tokens: 64, meta: { k: 1 } });
  assert.equal(records.length, 1);
  const rec = records[0];
  assert.equal(rec.text, "VERBATIM ✓"); assert.equal(rec.reply_sha256, sha256("VERBATIM ✓"));
  assert.equal(rec.request_sha256, sha256(post.sent[0].raw)); assert.equal(rec.request_body, post.sent[0].raw);
  assert.deepEqual(rec.meta, { k: 1 }); assert.equal(rec.provider_stop, "stop");
  for (const k of Object.values(KEYS)) assert.ok(!JSON.stringify(rec).includes(k), "no key in the record");
  rec.text = "changed"; assert.equal(r.text, "VERBATIM ✓", "the record handed out is a copy");
  // An error message that echoes a key is redacted.
  const { caller: c2, records: rec2 } = makeCaller(fakePost(() => ({ status: 401, headers: {}, json: { error: { message: `bad key ${KEYS.ANTHROPIC_API_KEY}` } } })));
  await c2.call({ model_id: SONNET.model_id, system: "S", messages: user("Q"), max_tokens: 64 });
  assert.ok(!JSON.stringify(rec2[0]).includes(KEYS.ANTHROPIC_API_KEY));
});

test("L8 requests that cannot be sent as asked are refused before any HTTP: Anthropic temperature, Gemini multi-turn, bad turns, off-panel model", async () => {
  const post = fakePost(() => { throw new Error("must not be called"); });
  const { caller } = makeCaller(post);
  const two = [{ role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: "c" }];
  const cases = [
    [{ model_id: SONNET.model_id, messages: user("Q"), temperature: 0, max_tokens: 10 }, "TEMPERATURE_NOT_SENT_TO_ANTHROPIC"],
    [{ model_id: GEM.model_id, messages: two, max_tokens: 10 }, "GEMINI_STEPS_MISSING"],   // 2026-12-11: was MULTI_TURN_NOT_READ_FOR_GEMINI (G2)
    [{ model_id: DS.model_id, messages: [{ role: "assistant", content: "x" }], max_tokens: 10 }, "BAD_MESSAGES"],
    [{ model_id: DS.model_id, messages: [...two, { role: "assistant", content: "d" }], max_tokens: 10 }, "BAD_MESSAGES"],
    [{ model_id: "grok-4.7", messages: user("Q"), max_tokens: 10 }, "MODEL_NOT_ON_PANEL"],
    [{ model_id: DS.model_id, messages: user("Q"), max_tokens: 0 }, "BAD_MAX_TOKENS"],
  ];
  for (const [args, code] of cases) { const r = await caller.call(args); assert.deepEqual([r.stop, r.error_code, r.cost_usd, r.cost_status], ["error", code, 0, "not-sent"]); }
  assert.equal(post.sent.length, 0);
  // Multi-turn on a chat provider and on Anthropic is sent as given.
  const ok = fakePost(() => reply.anthropic());
  const { caller: c2 } = makeCaller(ok);
  await c2.call({ model_id: SONNET.model_id, system: "S", messages: two, max_tokens: 10 });
  assert.deepEqual(ok.sent[0].body.messages, two);
});

test("L9 the module has no network code of its own and never retries", () => {
  const src = readFileSync(new URL("./lib/live-caller.mjs", import.meta.url), "utf8");
  for (const bad of [/from\s+"node:(https?|net|tls|http2)"/, /\bfetch\s*\(/, /\bpostJSON\s*\(/, /process\.env/]) assert.ok(!bad.test(src), String(bad));
});

test("L10 one HTTP request per call, even on 429 or 5xx (retries belong to the caller's runner)", async () => {
  const post = fakePost(() => ({ status: 429, headers: {}, json: { error: { message: "rate" } } }));
  const { caller } = makeCaller(post);
  const r = await caller.call({ model_id: DS.model_id, system: "S", messages: user("Q"), max_tokens: 10 });
  assert.equal(post.sent.length, 1); assert.equal(r.error_code, "HTTP_429");
});

// ── The crux gate ──────────────────────────────────────────────────────────────────────────────────────────────────
const GATE = "../research/open-work/packages/crux-elim-gate/";
const haveGate = existsSync(new URL(`${GATE}gate-core.mjs`, import.meta.url));
test("G1 the crux gate runs end to end through the wrapper on fake HTTP (TEST-ONLY roster), and its classifier reads every outcome", { skip: !haveGate && "gate package not on this branch" }, async () => {
  const g = await import(`${GATE}gate-core.mjs`);
  const ft = await import(`${GATE}fake-transport.mjs`);
  const manifest = g.loadDefaultFixtures();
  const sentinelOf = (u) => manifest.sentinels.find((s) => u.includes(s.text))?.sentinel_id;
  const longest = Math.max(...[...manifest.sentinels.map((s) => s.text), ...manifest.arms.map((a) => a.suffix)].map((t) => g.renderUserPrompt("X".repeat(40), t, manifest.preamble).length)) + g.CODER_SYSTEM_PROMPT.length;
  const userOf = (url, body) => (url.includes("anthropic") ? body.messages.at(-1).content : body.messages.at(-1).content);
  const post = fakePost((url, body) => {
    const sid = sentinelOf(userOf(url, body));
    const text = sid ? ft.defaultSentinelReply(sid) : ft.formatCleanReply();
    if (url.includes("anthropic")) return reply.anthropic({ text, inTok: 600, outTok: 30 });
    return reply.chat(body.model)({ text, inTok: 600, outTok: 30, reasoning: 10 });
  });
  const panel = [SONNET, DS, GPT];
  const { caller, records } = makeCaller(post, { panel });
  // TEST-ONLY roster and labels. Which families and models a real run uses, its excluded families, and the reasoning
  // label each control stands for are the curator's; nothing here proposes them.
  const coders = [
    { family: "Anthropic", model_id: SONNET.model_id, send_temperature_zero: false, reasoning: "effort-medium", configured: true, max_output_tokens: 4096, estimated_call_usd: 0.05 },
    { family: "DeepSeek", model_id: DS.model_id, send_temperature_zero: true, reasoning: "thinking-disabled", configured: true, max_output_tokens: 4096, estimated_call_usd: 0.05 },
    { family: "OpenAI", model_id: GPT.model_id, send_temperature_zero: false, reasoning: "effort-medium", configured: true, max_output_tokens: 4096, estimated_call_usd: 0.05 },
  ];
  const labels = { [SONNET.model_id]: "effort-medium", [DS.model_id]: "thinking-disabled", [GPT.model_id]: "effort-medium" };
  const transport = gateTransport({ caller, coders, reasoningLabels: labels, longestPromptChars: longest });
  const receipt = await g.runGate({ manifest, pairIds: ["c0"], usdCap: 5, primaryCoders: coders, fallbackCoders: [], excludedFamilies: [], transport, modelFamilies: Object.fromEntries(coders.map((c) => [c.model_id, c.family])) });
  const calls = post.sent.length;
  assert.equal(calls, g.plannedNominalCalls(1), "3 coders x (3 sentinels + 2 arms), no retries");
  assert.equal(records.length, calls);
  assert.deepEqual([receipt.api_calls_used, receipt.cost_unreported_calls, receipt.halted_reason, receipt.pairs.c0.state], [calls, 0, null, "GATE_PASS"]);
  assert.ok(Math.abs(receipt.usd_spent - records.reduce((t, r) => t + r.cost_usd, 0)) < 1e-6, "the gate's spend is the wrapper's priced costs");
  assert.ok(records.every((r) => r.stop === "end" && r.cost_status === "priced"));
  assert.ok(post.sent.every((s) => !("tools" in s.body)));
  assert.ok(post.sent.filter((s) => s.url.includes("deepseek")).every((s) => s.body.temperature === 0), "DeepSeek pinned send_temperature_zero: sent");
  assert.ok(post.sent.filter((s) => !s.url.includes("deepseek")).every((s) => !("temperature" in s.body)));
  const json = JSON.stringify(receipt);
  assert.ok(!/COST_INVALID|COST_ESTIMATE_EXCEEDED/.test(json), "the gate accepted every reported cost");
  // Every wrapper outcome is read by the gate's own classifier as the gate means it.
  const mk = (res) => g.classifyTransportResponse(res).kind;
  const out = async (res) => { const { caller: c } = makeCaller(fakePost(() => res), { panel }); return gateTransport({ caller: c, coders, reasoningLabels: labels, longestPromptChars: longest })({ model_id: SONNET.model_id, system_prompt: "S", user_prompt: "U", max_output_tokens: 4096 }); };
  const trunc = await out(reply.anthropic({ stop: "max_tokens" }));
  assert.equal(g.isTruncatedStopReason(trunc.stop_reason, trunc.finish_reason), true);
  assert.equal(mk(await out(Object.assign(new Error("t"), { code: "TIMEOUT" }))), "TRANSIENT");
  const to = await out(Object.assign(new Error("t"), { code: "TIMEOUT" }));
  assert.ok(!("cost_usd" in to), "no usage: the gate charges the coder's pinned estimate and counts it as unreported");
  assert.equal(mk(await out({ status: 529, headers: {}, json: { error: { message: "overloaded" } } })), "TRANSIENT");
  assert.equal(mk(await out({ status: 401, headers: {}, json: { error: { message: "invalid x-api-key" } } })), "LACKS_ACCESS");
  const refused = await out(reply.anthropic({ stop: "refusal", text: "Q1: YES" }));
  assert.equal(refused.text, "", "a refusal's text never reaches the vote parser");
});

test("G2 gateTransport refuses before any call: Anthropic pinned to temperature 0, an estimate below the worst case, an undeclared reasoning label, an off-panel coder", { skip: !haveGate && "gate package not on this branch" }, () => {
  const post = fakePost(() => { throw new Error("must not be called"); });
  const { caller } = makeCaller(post, { panel: [SONNET, DS] });
  const c = (o) => ({ family: "X", model_id: DS.model_id, send_temperature_zero: false, reasoning: "r", max_output_tokens: 4096, estimated_call_usd: 1, ...o });
  const labels = { [SONNET.model_id]: "r", [DS.model_id]: "r" };
  const bad = (coders, re, lb = labels) => assert.throws(() => gateTransport({ caller, coders, reasoningLabels: lb, longestPromptChars: 4000 }), (e) => re.test(e.message), re.source);
  bad([c({ model_id: SONNET.model_id, send_temperature_zero: true })], /no temperature is ever sent to Anthropic/);
  bad([c({ estimated_call_usd: 0.001 })], /below this caller's worst case/);
  bad([c({ reasoning: "lowest" })], /not the label the run sheet gives/);
  bad([c({})], /not the label/, {});
  bad([c({ model_id: "llama-4-70b-pinned-offline" })], /not on the caller's panel/);
  assert.equal(post.sent.length, 0);
});

// ── The relay audit (PR #210) ──────────────────────────────────────────────────────────────────────────────────────
const haveRelay = existsSync(new URL("./lib/relay-audit-harness.mjs", import.meta.url));
test("R1 the relay audit's conductRun through the wrapper on fake HTTP gives the same sessions as its own fake provider, with priced costs", { skip: !haveRelay && "relay audit harness (PR #210) not on this branch" }, async () => {
  const { conductRun } = await import("./lib/relay-audit-harness.mjs");
  const { makeFakeProvider } = await import("./lib/relay-audit-fake-provider.mjs");
  const { rehearsalSetup } = await import("./lib/relay-audit-rehearsal.mjs");
  const { inspectRun } = await import("./lib/relay-audit-verifier.mjs");
  const { scorePractice } = await import("./lib/relay-audit-run.mjs");
  const families = { alpha: SONNET.model_id, beta: DS.model_id, gamma: GPT.model_id };
  const S = rehearsalSetup({ seed: "dry-run-1", panel: Object.keys(families), K: 6, repeats: 3, moduleIds: ["rehearsal-a", "rehearsal-b"], overrides: { models: families } });
  const materials = { practice: S.practice, modules: Object.fromEntries(Object.entries(S.modules).map(([k, v]) => [k, { delivered: v.delivered, spec: v.spec, schema: v.schema }])) };
  const inner = () => makeFakeProvider({ materials: { "rehearsal-practice": S.practice, ...S.modules }, strength: { alpha: 0.7, beta: 0.5, gamma: 0.3 }, relayBonus: 0.3, fullTokens: 4000, minTokens: 300, seed: "minds-1", costPerCall: 0.01, worstCase: 0.02 });
  const tick = () => { let t = Date.parse(S.registration.registered_at) + 60000; return () => new Date((t += 1000)).toISOString(); };

  // A: the harness's own TEST-ONLY fake provider, as its tests run it.
  const A = await conductRun({ registrationBytes: S.registrationBytes, materials, provider: inner(), now: tick(), save: () => {} });

  // B: the same simulated minds, but every answer travels as provider JSON through a fake post and back through the
  // wrapper. The shim only lets the fake post see which session it is answering; it passes the wrapper's result through
  // unchanged. Its kind stays "fake" because the registration is TEST-ONLY (the harness refuses a real provider on it).
  const mind = inner();
  let current = null;
  const fam = Object.fromEntries(Object.entries(families).map(([f, m]) => [m, f]));
  const post = fakePost(async (url, body) => {
    const r = await mind.call({ ...current, messages: body.messages.filter((m) => m.role !== "system"), maxTokens: body.max_tokens ?? body.max_completion_tokens });
    const inTok = Math.ceil(JSON.stringify(body.messages).length / 4);
    if (url.includes("anthropic")) return reply.anthropic({ text: r.text, stop: { end: "end_turn", truncated: "max_tokens" }[r.stop], inTok, outTok: r.output_tokens });
    return reply.chat(body.model)({ text: r.text, finish: { end: "stop", truncated: "length" }[r.stop], inTok, outTok: r.output_tokens });
  });
  const { caller, records } = makeCaller(post, { panel: [SONNET, DS, GPT] });
  const real = relayProvider({ caller, families });
  assert.equal(real.kind, "real");
  const shim = { kind: "fake", worstCaseUsd: real.worstCaseUsd, call: async (a) => { current = { family: fam[a.model], model: a.model, system: a.system, meta: a.meta }; return real.call(a); } };
  const B = await conductRun({ registrationBytes: S.registrationBytes, materials, provider: shim, now: tick(), save: () => {} });

  assert.equal(B.runLog.halt, null); assert.equal(B.calls, A.calls); assert.equal(records.length, B.calls);
  const strip = (log) => [...log.phase1.records, ...log.records].flatMap((r) => r.sessions.map((s) => [s.family, s.role, s.reply, s.stop, s.output_tokens, s.thinking_tokens]));
  assert.deepEqual(strip(B.runLog), strip(A.runLog));
  assert.equal(B.runLog.phase1.selected_budget, A.runLog.phase1.selected_budget);
  assert.ok([...B.runLog.phase1.records, ...B.runLog.records].flatMap((r) => r.sessions).every((s) => s.cost_usd > 0 && s.cost_usd !== 0.01));
  const sum = records.reduce((t, r) => t + r.cost_usd, 0);
  assert.ok(Math.abs(B.runLog.spend_usd - Math.round(sum * 1e6) / 1e6) < 1e-6, "the run log's spend is the wrapper's priced costs");
  // The SINGLE arm's audit session reached the provider as one three-turn conversation.
  assert.ok(post.sent.some((s) => s.body.messages.filter((m) => m.role !== "system").length === 3));
  const p = scorePractice({ registrationBytes: S.registrationBytes, runLogBytes: B.runLogBytes, practice: S.practice });
  assert.equal(inspectRun({ registrationBytes: S.registrationBytes, runLogBytes: B.runLogBytes, ...p, rehearsal: true }).result, "pass");
});

test("R2 relayProvider: a timeout is saved at its worst case (the harness saves a throw at $0); a family/model mismatch is refused; a TEST-ONLY registration refuses it", { skip: !haveRelay && "relay audit harness (PR #210) not on this branch" }, async () => {
  const { conductRun } = await import("./lib/relay-audit-harness.mjs");
  const { rehearsalSetup } = await import("./lib/relay-audit-rehearsal.mjs");
  const families = { alpha: SONNET.model_id, beta: DS.model_id };
  const { caller } = makeCaller(fakePost(() => Object.assign(new Error("timeout"), { code: "TIMEOUT" })), { panel: [SONNET, DS] });
  const rp = relayProvider({ caller, families });
  const r = await rp.call({ family: "alpha", model: SONNET.model_id, system: "S", messages: user("Q"), maxTokens: 2000, meta: {} });
  assert.equal(r.stop, "error"); assert.equal(r.cost_usd, rp.worstCaseUsd({ family: "alpha", model: SONNET.model_id, promptChars: 2, maxTokens: 2000 })); assert.ok(r.cost_usd > 0);
  assert.ok(Number.isNaN(rp.worstCaseUsd({ family: "alpha", model: DS.model_id, promptChars: 1, maxTokens: 1 })));
  assert.deepEqual(await rp.call({ family: "beta", model: SONNET.model_id, system: "S", messages: user("Q"), maxTokens: 10, meta: {} }), { text: "", stop: "error", output_tokens: 0, thinking_tokens: 0, cost_usd: 0 });
  assert.throws(() => relayProvider({ caller, families: { gamma: GPT.model_id } }), /not on the caller's panel/);
  const S = rehearsalSetup({ seed: "dry-run-1", panel: ["alpha", "beta", "gamma"], K: 6, repeats: 3, moduleIds: ["rehearsal-a"] });
  await assert.rejects(conductRun({ registrationBytes: S.registrationBytes, materials: { practice: S.practice, modules: { "rehearsal-a": S.modules["rehearsal-a"] } }, provider: rp, now: () => "2030-01-01T00:00:00Z", save: () => {} }), /TEST-ONLY registration may not be run against a real provider/);
});

// ── OpenRouter (round 17: the crux gate's third coder family; xz chose OpenRouter and Kimi, D10) ────────────────────
const KIMI = { model_id: "moonshotai/kimi-k3.1-pro", provider: "openrouter", controls: openRouterControls("moonshotai/kimi-k3.1-pro") };
const orReply = ({ text = "ok", finish = "stop", inTok = 100, outTok = 20, reasoning = 0, host = "Moonshot AI", cost } = {}) => ({ status: 200, headers: {}, json: { id: "gen-1", model: KIMI.model_id, provider: host, choices: [{ finish_reason: finish, message: { content: text } }], usage: { prompt_tokens: inTok, completion_tokens: outTok, completion_tokens_details: { reasoning_tokens: reasoning }, ...(cost !== undefined ? { cost } : {}) } } });
const orCaller = (post, records = []) => ({ caller: createLiveCaller({ authorization: authFor([KIMI]), panel: [KIMI], keys: KEYS, post, priceDate: "2026-12-09", inputTokensPerChar: 0.5, timeoutMs: 60000, onRecord: (r) => records.push(r), now: clock() }), records });

test("O1 OpenRouter request: one pinned host, fallbacks off, reasoning switched off, max_tokens as the cap, no tool key, key only in the header", async () => {
  const post = fakePost(() => orReply());
  const { caller, records } = orCaller(post);
  await caller.call({ model_id: KIMI.model_id, system: "SYS", messages: user("Hi"), temperature: 0, max_tokens: 4096 });
  const s = post.sent[0];
  assert.equal(s.url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(s.headers.authorization, "Bearer " + KEYS.OPENROUTER_API_KEY);
  assert.deepEqual(s.body, { model: KIMI.model_id, max_tokens: 4096, reasoning: { effort: "none" }, provider: { order: ["moonshotai/mxfp4"], only: ["moonshotai/mxfp4"], allow_fallbacks: false, require_parameters: true }, temperature: 0, messages: [{ role: "system", content: "SYS" }, { role: "user", content: "Hi" }] });
  assert.deepEqual(toolKeysIn(s.body), []);
  assert.ok(!JSON.stringify(records).includes(KEYS.OPENROUTER_API_KEY), "the key is never recorded");
});

test("O2 OpenRouter reply: priced at the pinned host's list price; OpenRouter's own charge wins when higher; host recorded", async () => {
  const { caller } = orCaller(fakePost(() => orReply({ inTok: 1000, outTok: 100 })));
  const r = await caller.call({ model_id: KIMI.model_id, messages: user("x"), max_tokens: 4096 });
  assert.deepEqual([r.stop, r.cost_status, r.cost_usd, r.served_by, r.output_tokens, r.thinking_tokens], ["end", "priced", 0.003, "Moonshot AI", 100, 0]); // 1000 x $2/M + 100 x $10/M
  const { caller: c2 } = orCaller(fakePost(() => orReply({ inTok: 1000, outTok: 100, cost: 0.0045 })));
  const r2 = await c2.call({ model_id: KIMI.model_id, messages: user("x"), max_tokens: 4096 });
  assert.deepEqual([r2.cost_usd, r2.provider_reported_cost_usd], [0.0045, 0.0045]);
  const { caller: c3 } = orCaller(fakePost(() => orReply({ inTok: 1000, outTok: 100, cost: 0.001 })));
  assert.equal((await c3.call({ model_id: KIMI.model_id, messages: user("x"), max_tokens: 4096 })).cost_usd, 0.003, "a lower reported charge never lowers the list-price cost");
});

test("O3 OpenRouter faults are errors, never votes: another host, reasoning tokens with reasoning off, output above the cap, a tool call, a timeout at worst case", async () => {
  const one = async (res) => (await orCaller(fakePost(() => res)).caller.call({ model_id: KIMI.model_id, messages: user("x"), max_tokens: 4096 }));
  const host = await one(orReply({ host: "Together" }));
  assert.deepEqual([host.stop, host.error_code, host.cost_status], ["error", "WRONG_HOST", "priced"], "charged, but not counted as an answer");
  const noHost = await one({ ...orReply(), json: { ...orReply().json, provider: undefined } });
  assert.equal(noHost.error_code, "WRONG_HOST", "a reply that does not say who served it fails closed");
  assert.equal((await one(orReply({ reasoning: 5, outTok: 30 }))).error_code, "REASONING_NOT_OFF");
  assert.equal((await one(orReply({ outTok: 5000 }))).error_code, "OUTPUT_BOUND_EXCEEDED");
  assert.equal((await one({ ...orReply(), json: { ...orReply().json, choices: [{ finish_reason: "tool_calls", message: { content: "", tool_calls: [{ id: "t" }] } }] } })).error_code, "TOOL_USED");
  assert.equal((await one(orReply({ finish: "length" }))).stop, "truncated");
  const to = await one(Object.assign(new Error("slow"), { code: "TIMEOUT" }));
  assert.deepEqual([to.error_code, to.cost_status], ["TIMEOUT", "assumed-worst-case"]);
  assert.ok(to.cost_usd > 0.04, "4,096 output tokens at $10/M is the floor of the worst case");
});

test("O4 construction refuses an OpenRouter model without its key, with other controls, not approved, or not on file", () => {
  const post = fakePost(() => { throw new Error("must not be called"); });
  const base = { authorization: authFor([KIMI]), panel: [KIMI], keys: KEYS, post, priceDate: "2026-12-09", inputTokensPerChar: 0.5, timeoutMs: 1000, onRecord: () => {}, now: clock() };
  assert.doesNotThrow(() => createLiveCaller(base));
  const bad = (patch, re) => assert.throws(() => createLiveCaller({ ...base, ...patch }), (e) => e instanceof SpendRefusedError && re.test(e.message), re.source);
  bad({ keys: { ANTHROPIC_API_KEY: KEYS.ANTHROPIC_API_KEY } }, /no key given for provider openrouter/);
  // effort "high" is the THINKING ON choice (live-caller-thinking.mjs, test T4); any other setting is still refused.
  const thinking = { ...KIMI, controls: { reasoning: { effort: "low" } } };
  bad({ authorization: authFor([thinking]), panel: [thinking] }, /reasoning controls differ/);
  const a = authFor([KIMI]); a.approval = { ...a.approval, models: [] };
  bad({ authorization: a }, /approval does not list model moonshotai\/kimi-k3\.1-pro/);
  const other = { model_id: "qwen/qwen4-max", provider: "openrouter", controls: null };
  bad({ authorization: authFor([other]), panel: [other] }, /no documented, enforced output bound on file for qwen\/qwen4-max/);
  bad({ priceDate: "2026-12-08" }, /no price on file for moonshotai\/kimi-k3\.1-pro on 2026-12-08/);
  assert.equal(post.sent.length, 0);
});

test("G3 the crux gate, with its own family exclusions (OpenAI, xAI, Google), runs end to end on Claude Sonnet, DeepSeek and Kimi through OpenRouter (fake HTTP)", { skip: !haveGate && "gate package not on this branch" }, async () => {
  const g = await import(`${GATE}gate-core.mjs`);
  const ft = await import(`${GATE}fake-transport.mjs`);
  const manifest = g.loadDefaultFixtures();
  const sentinelOf = (u) => manifest.sentinels.find((x) => u.includes(x.text))?.sentinel_id;
  const longest = Math.max(...[...manifest.sentinels.map((x) => x.text), ...manifest.arms.map((a) => a.suffix)].map((t) => g.renderUserPrompt("X".repeat(40), t, manifest.preamble).length)) + g.CODER_SYSTEM_PROMPT.length;
  const post = fakePost((url, body) => {
    const sid = sentinelOf(body.messages.at(-1).content);
    const text = sid ? ft.defaultSentinelReply(sid) : ft.formatCleanReply();
    if (url.includes("anthropic")) return reply.anthropic({ text, inTok: 600, outTok: 30 });
    if (url.includes("openrouter")) return orReply({ text, inTok: 600, outTok: 30 });
    return reply.chat(body.model)({ text, inTok: 600, outTok: 30 });
  });
  const panel = [SONNET, DS, KIMI];
  const records = [];
  const caller = createLiveCaller({ authorization: authFor(panel), panel, keys: KEYS, post, priceDate: "2026-12-09", inputTokensPerChar: 0.5, timeoutMs: 60000, onRecord: (r) => records.push(r), now: clock() });
  // TEST-ONLY estimates and labels; the real run sheet pins its own (the curator's).
  const coders = [
    { family: "Anthropic", model_id: SONNET.model_id, send_temperature_zero: false, reasoning: "effort-medium", configured: true, max_output_tokens: 4096, estimated_call_usd: 0.05 },
    { family: "DeepSeek", model_id: DS.model_id, send_temperature_zero: true, reasoning: "thinking-disabled", configured: true, max_output_tokens: 4096, estimated_call_usd: 0.05 },
    { family: "Moonshot", model_id: KIMI.model_id, send_temperature_zero: true, reasoning: "reasoning-none", configured: true, max_output_tokens: 4096, estimated_call_usd: 0.05 },
  ];
  const labels = { [SONNET.model_id]: "effort-medium", [DS.model_id]: "thinking-disabled", [KIMI.model_id]: "reasoning-none" };
  const transport = gateTransport({ caller, coders, reasoningLabels: labels, longestPromptChars: longest });
  const receipt = await g.runGate({ manifest, pairIds: ["c0"], usdCap: 5, primaryCoders: coders, fallbackCoders: [], transport, modelFamilies: Object.fromEntries(coders.map((c) => [c.model_id, c.family])) });
  const calls = post.sent.length;
  assert.equal(calls, g.plannedNominalCalls(1));
  assert.deepEqual([receipt.api_calls_used, receipt.cost_unreported_calls, receipt.halted_reason, receipt.pairs.c0.state], [calls, 0, null, "GATE_PASS"]);
  assert.ok(Math.abs(receipt.usd_spent - records.reduce((t, r) => t + r.cost_usd, 0)) < 1e-6);
  assert.ok(records.every((r) => r.stop === "end" && r.cost_status === "priced"));
  const or = post.sent.filter((x) => x.url.includes("openrouter"));
  assert.ok(or.length > 0 && or.every((x) => x.body.provider.allow_fallbacks === false && x.body.reasoning.effort === "none" && x.body.temperature === 0));
  assert.ok(records.filter((r) => r.provider === "openrouter").every((r) => r.served_by === "Moonshot AI"));
});

// ── THINKING ON (2026-12-09, xz "Yes, allow it"): every panel model may think at high effort; where the bound is not
// documented (DeepSeek, Kimi through OpenRouter) an overrun is an error and stops that model for the rest of the run. ──
const ON = (m) => ({ model_id: m.model_id, provider: m.provider, controls: THINKING_ON[m.model_id].controls });
const SONNET_ON = ON(SONNET), DS_ON = ON(DS), KIMI_ON = ON(KIMI);
const PANEL_ON = [SONNET_ON, DS_ON, KIMI_ON];
const onCaller = (post, records = []) => ({ caller: createLiveCaller({ authorization: authFor(PANEL_ON), panel: PANEL_ON, keys: KEYS, post, priceDate: "2026-12-09", inputTokensPerChar: 0.5, timeoutMs: 60000, onRecord: (r) => records.push(r), now: clock() }), records });
const dsReply = reply.chat("deepseek-v4-pro");

test("T1 THINKING ON requests: Sonnet at effort high, DeepSeek with thinking enabled at effort high, Kimi with reasoning high; the rest unchanged", async () => {
  const post = fakePost((url) => (url.includes("anthropic") ? reply.anthropic() : url.includes("openrouter") ? orReply() : dsReply()));
  const { caller, records } = onCaller(post);
  for (const m of PANEL_ON) await caller.call({ model_id: m.model_id, system: "SYS", messages: user("Hi"), max_tokens: 8192 });
  const [a, d, k] = post.sent.map((x) => x.body);
  assert.deepEqual(a.output_config, { effort: "high" });
  assert.equal(a.max_tokens, 8192);
  assert.deepEqual([d.reasoning_effort, d.thinking, d.max_tokens, d.temperature], ["high", { type: "enabled" }, 8192, undefined]);
  assert.deepEqual([k.reasoning, k.provider.only, k.provider.allow_fallbacks, k.max_tokens], [{ effort: "high" }, ["moonshotai/mxfp4"], false, 8192]);
  assert.deepEqual(records.map((r) => r.bound), ["documented", "enforced-after-call", "enforced-after-call"]);
  assert.ok(post.sent.every((x) => toolKeysIn(x.body).length === 0));
});

test("T2 THINKING ON replies inside the cap are answers; Kimi's reasoning tokens are no longer an error; thinking is counted apart", async () => {
  const { caller } = onCaller(fakePost((url) => (url.includes("openrouter") ? orReply({ outTok: 3000, reasoning: 2900 }) : dsReply({ outTok: 6000, reasoning: 5900 }))));
  const k = await caller.call({ model_id: KIMI_ON.model_id, messages: user("x"), max_tokens: 8192 });
  assert.deepEqual([k.stop, k.error_code, k.thinking_tokens, k.output_tokens], ["end", null, 2900, 100]);
  const d = await caller.call({ model_id: DS_ON.model_id, messages: user("x"), max_tokens: 8192 });
  assert.deepEqual([d.stop, d.error_code, d.thinking_tokens, d.output_tokens], ["end", null, 5900, 100]);
});

test("T3 an overrun is an error and STOPS that model: every later call to it is refused before anything is sent; other models go on", async () => {
  let n = 0;
  const post = fakePost((url) => { n++; return url.includes("openrouter") ? orReply({ outTok: 9000, reasoning: 8900 }) : url.includes("anthropic") ? reply.anthropic() : dsReply({ outTok: 20000, reasoning: 19900 }); });
  const { caller, records } = onCaller(post);
  const d1 = await caller.call({ model_id: DS_ON.model_id, messages: user("x"), max_tokens: 8192 });
  assert.deepEqual([d1.stop, d1.error_code, d1.cost_status], ["error", "OUTPUT_BOUND_EXCEEDED", "priced"], "charged in full, never counted as an answer");
  assert.ok(d1.cost_usd > d1.worst_case_usd, "the overrun cost more than the pre-call worst case, and the record shows it");
  const d2 = await caller.call({ model_id: DS_ON.model_id, messages: user("y"), max_tokens: 8192 });
  assert.deepEqual([d2.stop, d2.error_code, d2.cost_status, d2.cost_usd], ["error", "BOUND_BROKEN_EARLIER", "not-sent", 0]);
  assert.match(d2.error_detail, /billed 20000 > cap 8192/);
  const k1 = await caller.call({ model_id: KIMI_ON.model_id, messages: user("x"), max_tokens: 8192 });
  const k2 = await caller.call({ model_id: KIMI_ON.model_id, messages: user("x"), max_tokens: 8192 });
  assert.deepEqual([k1.error_code, k2.error_code], ["OUTPUT_BOUND_EXCEEDED", "BOUND_BROKEN_EARLIER"]);
  const s = await caller.call({ model_id: SONNET_ON.model_id, messages: user("x"), max_tokens: 8192 });
  assert.equal(s.stop, "end", "a stopped model does not stop the others");
  assert.equal(n, 3, "the two refused calls never reached the network");
  assert.equal(records.length, 5);
});

test("T4 construction: THINKING ON models are allowed with exactly the recorded controls, refused with any other; the exposure of one overrun is priced", () => {
  const post = fakePost(() => { throw new Error("must not be called"); });
  const { caller } = onCaller(post);
  assert.equal(caller.overrunExposureUsd(SONNET_ON.model_id), 0, "documented bound: no overrun exposure");
  assert.equal(caller.overrunExposureUsd(DS_ON.model_id), 1.557135, "393,216 tokens at $3.96/M");
  assert.equal(caller.overrunExposureUsd(KIMI_ON.model_id), 9.43718, "943,718 tokens at $10/M");
  const { caller: plain } = makeCaller(post, { panel: [DS] });
  assert.equal(plain.overrunExposureUsd(DS.model_id), 0, "thinking off (documented controls): no exposure");
  const base = { keys: KEYS, post, priceDate: "2026-12-09", inputTokensPerChar: 0.5, timeoutMs: 1000, onRecord: () => {}, now: clock() };
  for (const m of [{ ...DS, controls: { reasoning_effort: "max", thinking: { type: "enabled" } } }, { ...DS, controls: { thinking: { type: "enabled" } } }, { ...SONNET, controls: { output_config: { effort: "max" } } }]) {
    assert.throws(() => createLiveCaller({ ...base, authorization: authFor([m]), panel: [m] }), (e) => e instanceof SpendRefusedError && /reasoning controls differ/.test(e.message), JSON.stringify(m.controls));
  }
  assert.equal(post.sent.length, 0);
});

test("T5 DeepSeek ignores temperature while thinking, so a request with one is refused, and a gate coder that pins temperature 0 on it is refused", async () => {
  const post = fakePost(() => dsReply());
  const { caller } = onCaller(post);
  const r = await caller.call({ model_id: DS_ON.model_id, messages: user("x"), temperature: 0, max_tokens: 8192 });
  assert.deepEqual([r.stop, r.error_code], ["error", "TEMPERATURE_IGNORED_WHILE_THINKING"]);
  assert.equal(post.sent.length, 0);
  const k = await caller.call({ model_id: KIMI_ON.model_id, messages: user("x"), temperature: 0, max_tokens: 8192 });
  assert.equal(post.sent.length, 1, "Kimi through OpenRouter still sends a temperature (no documented rule that it is ignored)");
  assert.ok(k);
  const coder = { family: "DeepSeek", model_id: DS_ON.model_id, send_temperature_zero: true, reasoning: "thinking-high", configured: true, estimated_call_usd: 1, max_output_tokens: 8192 };
  assert.throws(() => gateTransport({ caller, coders: [coder], reasoningLabels: { [DS_ON.model_id]: "thinking-high" }, longestPromptChars: 2342 }), /ignores temperature while thinking/);
  assert.doesNotThrow(() => gateTransport({ caller, coders: [{ ...coder, send_temperature_zero: false }], reasoningLabels: { [DS_ON.model_id]: "thinking-high" }, longestPromptChars: 2342 }));
});

// ── Round 17 2A fault cases (Grok Bot, xAI: OMN-FP-1796845764907-6729ea99 parts 1-3 and OMN-FP-1796846014013-94210131).
// Each fails on 3bb939e and passes on the fix. Inputs are the reviewers' own, as filed.
const dsPanel = [{ model_id: "deepseek-v4-pro", provider: "deepseek", controls: controlsFor("deepseek-v4-pro") }];
const dsCaller = (post, records = []) => ({ caller: createLiveCaller({ authorization: authFor(dsPanel), panel: dsPanel, keys: KEYS, post, priceDate: "2026-12-09", inputTokensPerChar: 0.5, timeoutMs: 60000, onRecord: (r) => records.push(r), now: clock() }), records });

test("GB-R17-F1 a 200 with no usage, or a body that is not JSON, is an error charged its worst case, never $0, and the gate is not told a cost", { skip: !haveGate && "gate package not on this branch" }, async () => {
  const noUsage = { status: 200, headers: {}, json: { id: "c1", model: "deepseek-v4-pro", choices: [{ finish_reason: "stop", message: { content: "ANSWER" } }] } };
  const { caller } = dsCaller(fakePost(() => noUsage));
  const r = await caller.call({ model_id: "deepseek-v4-pro", messages: user("x".repeat(1000)), max_tokens: 4096 });
  assert.deepEqual([r.stop, r.error_code, r.cost_status], ["error", "NO_USAGE", "assumed-worst-case"]);
  assert.equal(r.cost_usd, r.worst_case_usd); assert.ok(r.cost_usd >= 0.01688016);
  const t = gateTransport({ caller, coders: [{ model_id: "deepseek-v4-pro", reasoning: "lowest", estimated_call_usd: 0.05, max_output_tokens: 4096 }], reasoningLabels: { "deepseek-v4-pro": "lowest" }, longestPromptChars: 2400 });
  const g = await t({ model_id: "deepseek-v4-pro", system_prompt: null, user_prompt: "x".repeat(1000), max_output_tokens: 4096 });
  assert.equal(Object.hasOwn(g, "cost_usd"), false, "no cost_usd: the gate charges the pinned estimate (C2)");
  assert.equal(g.finish_reason, "error"); assert.equal(g.text, "", "not a vote");
  const { caller: c2 } = dsCaller(fakePost(() => ({ status: 200, headers: {}, json: null, text: '{"id":"c1","choices":[{"mess' })));
  const cut = await c2.call({ model_id: "deepseek-v4-pro", messages: user("x".repeat(2000)), max_tokens: 4096 });
  assert.deepEqual([cut.stop, cut.error_code, cut.cost_status], ["error", "NOT_JSON", "assumed-worst-case"]); assert.ok(cut.cost_usd > 0);
  const { caller: c3 } = makeCaller(fakePost(() => ({ status: 200, headers: {}, json: { model: "claude-sonnet-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "ok" }] } })));
  const a = await c3.call({ model_id: SONNET.model_id, messages: user("Q"), max_tokens: 1000 });
  assert.deepEqual([a.error_code, a.cost_status], ["NO_USAGE", "assumed-worst-case"], "Anthropic 200 with no usage (P5)");
});

test("GB-R17-P3 an error reply that carries usage is charged that usage; a 2xx error with none is charged its worst case; a 4xx with none stays $0", async () => {
  const one = async (res) => (await orCaller(fakePost(() => res)).caller.call({ model_id: KIMI.model_id, messages: user("x"), max_tokens: 4096 }));
  const withUsage = await one({ status: 200, headers: {}, json: { error: { message: "upstream" }, provider: "Moonshot AI", usage: { prompt_tokens: 100, completion_tokens: 3000 } } });
  assert.deepEqual([withUsage.stop, withUsage.cost_status], ["error", "error-usage-charged"]);
  assert.equal(withUsage.cost_usd, +((100 * 2 + 3000 * 10) / 1e6).toFixed(6));
  const bare200 = await one({ status: 200, headers: {}, json: { error: { message: "upstream" } } });
  assert.deepEqual([bare200.cost_status, bare200.cost_usd > 0], ["assumed-worst-case", true]);
  const four = await one({ status: 400, headers: {}, json: { error: { message: "bad request" } } });
  assert.deepEqual([four.cost_status, four.cost_usd], ["error-no-usage", 0]);
});

test("GB-R17-F2 a reply naming another model is an error, never a vote, and is charged at least the requested model's list price", async () => {
  const { caller } = dsCaller(fakePost(() => ({ status: 200, headers: {}, json: { id: "c1", model: "deepseek-v4-flash", choices: [{ finish_reason: "stop", message: { content: "ANSWER" } }], usage: { prompt_tokens: 100, completion_tokens: 20, completion_tokens_details: { reasoning_tokens: 0 } } } })));
  const r = await caller.call({ model_id: "deepseek-v4-pro", messages: user("x"), max_tokens: 4096 });
  assert.deepEqual([r.stop, r.error_code, r.returned_model_id], ["error", "WRONG_MODEL", "deepseek-v4-flash"]);
  const p = priceFor("deepseek-v4-pro", "2026-12-09");
  assert.ok(r.cost_usd >= +((100 * p.in + 20 * p.out) / 1e6).toFixed(6) - 1e-12, `${r.cost_usd} below the requested model's list price`);
  const { caller: c2 } = dsCaller(fakePost(() => ({ status: 200, headers: {}, json: { id: "c1", model: "deepseek-v4-pro-2026-12-01", choices: [{ finish_reason: "stop", message: { content: "ok" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } } })));
  assert.equal((await c2.call({ model_id: "deepseek-v4-pro", messages: user("x"), max_tokens: 4096 })).stop, "end", "a dated suffix is the same model");
  const { caller: c3 } = dsCaller(fakePost(() => ({ status: 200, headers: {}, json: { id: "c1", choices: [{ finish_reason: "stop", message: { content: "ok" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } } })));
  assert.equal((await c3.call({ model_id: "deepseek-v4-pro", messages: user("x"), max_tokens: 4096 })).error_code, "WRONG_MODEL", "a reply that names no model fails closed");
});

test("GB-F2 an overrun stops the model even when the reply also fails the host or reasoning check", async () => {
  let n = 0;
  const post = fakePost(() => { n++; return { status: 200, headers: {}, json: { id: "g", model: KIMI.model_id, provider: n === 1 ? "Moonshot AI" : "Other Host", choices: [{ finish_reason: "stop", message: { content: "x" } }], usage: { prompt_tokens: 1000, completion_tokens: 60000, completion_tokens_details: { reasoning_tokens: 59000 } } } }; });
  const { caller } = orCaller(post);
  const first = await caller.call({ model_id: KIMI.model_id, messages: user("x"), max_tokens: 4096 });
  assert.equal(first.error_code, "REASONING_NOT_OFF");
  const second = await caller.call({ model_id: KIMI.model_id, messages: user("x"), max_tokens: 4096 });
  assert.equal(second.error_code, "BOUND_BROKEN_EARLIER"); assert.equal(post.sent.length, 1);
  const post2 = fakePost(() => orReply({ host: "Together", outTok: 9000 }));
  const { caller: c2 } = orCaller(post2);
  assert.equal((await c2.call({ model_id: KIMI.model_id, messages: user("x"), max_tokens: 4096 })).error_code, "WRONG_HOST");
  assert.equal((await c2.call({ model_id: KIMI.model_id, messages: user("x"), max_tokens: 4096 })).error_code, "BOUND_BROKEN_EARLIER");
  assert.equal(post2.sent.length, 1, "P1: the second call is never sent");
});

test("GB-N5 / N3 reasoning text with reasoning off is an error; thinking reported above the billed output is an error billed at the larger figure", async () => {
  const one = async (res) => (await orCaller(fakePost(() => res)).caller.call({ model_id: KIMI.model_id, messages: user("x"), max_tokens: 4096 }));
  const base = orReply();
  assert.equal((await one({ ...base, json: { ...base.json, choices: [{ finish_reason: "stop", message: { content: "ok", reasoning: "thinking..." } }] } })).error_code, "REASONING_NOT_OFF");
  assert.equal((await one({ ...base, json: { ...base.json, choices: [{ finish_reason: "stop", message: { content: "ok", reasoning_details: [{ type: "reasoning.text" }] } }] } })).error_code, "REASONING_NOT_OFF");
  const { caller } = dsCaller(fakePost(() => ({ status: 200, headers: {}, json: { id: "c1", model: "deepseek-v4-pro", choices: [{ finish_reason: "stop", message: { content: "ok" } }], usage: { prompt_tokens: 100, completion_tokens: 2000, completion_tokens_details: { reasoning_tokens: 9000 } } } })));
  const r = await caller.call({ model_id: "deepseek-v4-pro", messages: user("x"), max_tokens: 4096 });
  assert.equal(r.stop, "error"); assert.ok(["THINKING_ABOVE_BILLED", "OUTPUT_BOUND_EXCEEDED"].includes(r.error_code), r.error_code);
  const p = priceFor("deepseek-v4-pro", "2026-12-09");
  assert.ok(r.cost_usd >= +((100 * p.in + 9000 * p.out) / 1e6).toFixed(6) - 1e-12, "billed at 9,000, not 2,000");
});

// ── 2026-12-11, Problem 6 (correction-relay-001): G1 GPT at effort "low", G2 a second Gemini turn ─────────────────────
test("L-G1 gpt-6.1-sol at reasoning_effort low passes the caller's checks under the documented bound; any other effort is still refused", async () => {
  const LOW = { model_id: "gpt-6.1-sol", provider: "openai", controls: { reasoning_effort: "low" } };
  const post = fakePost(() => reply.chat("gpt-6.1-sol")({ text: "fine", outTok: 50, reasoning: 30 }));
  const { caller } = makeCaller(post, { panel: [LOW, DS] });
  const r = await caller.call({ model_id: LOW.model_id, messages: user("Q"), max_tokens: 6000 });
  assert.deepEqual([r.stop, r.error_code, r.bound], ["end", null, "documented"]);
  assert.equal(post.sent[0].body.reasoning_effort, "low");
  assert.equal(post.sent[0].body.max_completion_tokens, 6000);
  assert.equal(caller.overrunExposureUsd(LOW.model_id), 0, "a documented bound: no after-call exposure");
  // Effort "minimal" (not supported) and "high" (not on file) are refused before any call.
  for (const effort of ["minimal", "high"]) assert.throws(() => makeCaller(post, { panel: [{ ...LOW, controls: { reasoning_effort: effort } }, DS] }), /controls|THINKING ON|effort/);
  // On the old caller (no effort table) "low" was refused: caps.mjs records "medium" only.
  assert.notDeepEqual(controlsFor("gpt-6.1-sol"), LOW.controls);
});

test("L-G2 a second Gemini turn is a Step array that resends the first reply's steps verbatim; a turn without them is refused", async () => {
  const steps1 = [{ type: "thought", signature: "sig-1" }, { type: "model_output", content: [{ type: "text", text: "long handoff" }] }];
  const post = fakePost((url, body, n) => (n === 1 ? reply.gemini({ steps: steps1 }) : reply.gemini({ text: "short" })));
  const { caller } = makeCaller(post);
  const first = await caller.call({ model_id: GEM.model_id, messages: user("FIRST"), max_tokens: 6000 });
  assert.deepEqual(first.gemini_steps, steps1, "the caller keeps the reply's steps");
  assert.equal(post.sent[0].body.input, "FIRST", "one message: input stays the text (byte-identical to adapters.mjs)");
  const second = await caller.call({ model_id: GEM.model_id, messages: [{ role: "user", content: "FIRST" }, { role: "assistant", content: first.text, gemini_steps: first.gemini_steps }, { role: "user", content: "REASK" }], max_tokens: 5000 });
  assert.equal(second.stop, "end");
  assert.deepEqual(post.sent[1].body.input, [
    { type: "user_input", content: [{ type: "text", text: "FIRST" }] },
    ...steps1,
    { type: "user_input", content: [{ type: "text", text: "REASK" }] },
  ]);
  assert.equal(post.sent[1].body.store, false);
  assert.equal(post.sent[1].body.generation_config.max_output_tokens, 5000);
  // Steps whose text is not the message's content, or a step of another type, are refused before any HTTP.
  const n = post.sent.length;
  const bad1 = await caller.call({ model_id: GEM.model_id, messages: [{ role: "user", content: "A" }, { role: "assistant", content: "not it", gemini_steps: steps1 }, { role: "user", content: "B" }], max_tokens: 10 });
  const bad2 = await caller.call({ model_id: GEM.model_id, messages: [{ role: "user", content: "A" }, { role: "assistant", content: "x", gemini_steps: [{ type: "function_call" }] }, { role: "user", content: "B" }], max_tokens: 10 });
  assert.deepEqual([bad1.error_code, bad2.error_code], ["GEMINI_STEPS_MISMATCH", "GEMINI_STEPS_MISSING"]);
  assert.equal(post.sent.length, n);
});
