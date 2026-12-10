// Round 18 money-path fault cases (Claude Code, for Grok Bot's 2A N-B1 and N-N1, and Manus's 3A). TEST-ONLY: fake
// replies, no network, no key. Each GB-R18 / CC-R18 case fails on #225's head 49d3f3f and passes on this branch.
// Run: node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-r18-money.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createLiveCaller, gateTransport } from "./lib/live-caller.mjs";
import { controlsFor } from "./inheritance-001/lib/caps.mjs";
import { openRouterControls } from "./lib/live-caller-openrouter.mjs";
const D = "deepseek-v4-pro", K = "moonshotai/kimi-k3.1-pro";
const keys = { OPENROUTER_API_KEY: "TEST-ONLY-openrouter", DEEPSEEK_API_KEY: "TEST-ONLY-deepseek" };
function make(replies, id = D) {
  const provider = id === K ? "openrouter" : "deepseek";
  const panel = [{ model_id: id, provider, controls: id === K ? openRouterControls(id) : controlsFor(id) }];
  const plan = { study_id: "TEST-ONLY-R18", models: panel };
  const authorization = { plan, planSha256: "f".repeat(64), approval: { study_id: plan.study_id, plan_sha256: "f".repeat(64), approved_by: "TEST-ONLY", approved_at: "2026-12-09T00:00:00Z", approval_words: "TEST-ONLY", max_calls: 132, max_usd: 1.5, models: [id] }, preregistration: { status: "registered", registered_commit_sha: "abcdef0" }, argv: ["--live", "--yes", "--experiment", plan.study_id, "--max-usd", "1.5", "--max-calls", "132"], env: { OMNARAI_LAB_LIVE: "1" } };
  let sent = 0;
  const caller = createLiveCaller({ authorization, panel, keys, post: async () => structuredClone(replies[Math.min(sent++, replies.length - 1)]), priceDate: "2026-12-09", inputTokensPerChar: 0.5, timeoutMs: 60000, onRecord: () => {}, now: () => "2026-12-09T12:00:00Z" });
  return { caller, sent: () => sent };
}
// Grok Bot's exact input (OMN-FP-1796856597705-4e9f1976): a 200 carrying an error object and usage 100 / 60000.
const errorWithUsage = { status: 200, headers: {}, json: { id: "c1", model: D, error: { message: "upstream failed" }, usage: { prompt_tokens: 100, completion_tokens: 60000 } } };
const coder = { model_id: D, reasoning: "lowest", estimated_call_usd: 0.05, max_output_tokens: 4096 };

test("GB-R18-V1 an error reply that carries usage reaches the gate at its charged cost", async () => {
  const { caller } = make([errorWithUsage]);
  const transport = gateTransport({ caller, coders: [coder], reasoningLabels: { [D]: "lowest" }, longestPromptChars: 2400 });
  const out = await transport({ model_id: D, system_prompt: "S", user_prompt: "x".repeat(1000), max_output_tokens: 4096, reasoning: "lowest" });
  assert.equal(out.cost_usd, 0.237732, "the gate must be told the ledger's charge, so a cost above the 0.05 estimate halts it");
});

test("GB-R18-V2 a billed overrun on an error reply stops the model", async () => {
  const { caller, sent } = make([errorWithUsage]);
  const a = await caller.call({ model_id: D, messages: [{ role: "user", content: "x".repeat(1000) }], max_tokens: 4096 });
  assert.equal(a.cost_usd, 0.237732);
  const b = await caller.call({ model_id: D, messages: [{ role: "user", content: "x".repeat(1000) }], max_tokens: 4096 });
  assert.equal(b.error_code, "BOUND_BROKEN_EARLIER");
  assert.equal(sent(), 1, "the second call must not be sent");
});

test("CC-R18-N1 usage of 0 input tokens is no usage (Grok Bot N-N1): worst case, never $0", async () => {
  const { caller } = make([{ status: 200, headers: {}, json: { id: "c1", model: D, choices: [{ finish_reason: "stop", message: { content: "an answer" } }], usage: { prompt_tokens: 0, completion_tokens: 0 } } }]);
  const r = await caller.call({ model_id: D, messages: [{ role: "user", content: "x".repeat(1000) }], max_tokens: 4096 });
  assert.equal(r.error_code, "NO_USAGE");
  assert.ok(r.cost_usd > 0 && r.cost_usd === r.worst_case_usd);
});

test("CC-R18-M1 a provider charge with no token counts above the worst case reaches the gate (Manus M18-1b)", async () => {
  const reply = { status: 200, headers: {}, json: { model: K, provider: "Moonshot AI", choices: [{ finish_reason: "stop", message: { content: "x" } }], usage: { cost: 2 } } };
  const { caller } = make([reply], K);
  const kcoder = { model_id: K, reasoning: "lowest", estimated_call_usd: 0.05, max_output_tokens: 4096 };
  const transport = gateTransport({ caller, coders: [kcoder], reasoningLabels: { [K]: "lowest" }, longestPromptChars: 2400 });
  const out = await transport({ model_id: K, system_prompt: "S", user_prompt: "x".repeat(1000), max_output_tokens: 4096, reasoning: "lowest" });
  assert.equal(out.cost_usd, 2);
});

test("CC-R18-M3 a total above input + output is billed as hidden output and is not a vote (Manus M18-3)", async () => {
  const { caller } = make([{ status: 200, headers: {}, json: { id: "c1", model: D, choices: [{ finish_reason: "stop", message: { content: "an answer" } }], usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 60100 } } }]);
  const r = await caller.call({ model_id: D, messages: [{ role: "user", content: "x".repeat(1000) }], max_tokens: 4096 });
  assert.equal(r.billed_output_tokens, 60000);
  assert.equal(r.cost_usd, 0.237732);
  assert.equal(r.stop, "error");
});
