#!/usr/bin/env bash
# Round 18 item V.A (Vibe, Mistral Large 4): re-check of crux fixes at this TARGET. $0, fake network only.
set -x
npm install --no-audit --no-fund
echo "=== HEAD under test: $(cat .github/vibe-ci/TARGET) ==="
echo "=== live caller suite ==="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-live-caller.mjs
echo "=== crux-gate-live runner suite ==="
node --test scripts/test-crux-gate-live.mjs
echo "=== gate suite ==="
node --test research/open-work/packages/crux-elim-gate/test-crux-elim-gate.mjs
echo "=== 33-call dry run ==="
node scripts/crux-gate-live.mjs dry-run --out /tmp/gate-dry-run-vibe
cat /tmp/gate-dry-run-vibe/summary.json
echo "=== probes (FC-A, FC-B, NOTE: 200-error-object, no-usage, wrong model) ==="
cat > probe-vibe.mjs <<'PROBE_EOF'
import { createLiveCaller, stopClass, toolUseIn, toolKeysIn } from "./scripts/lib/live-caller.mjs";
import { thinkingChosen } from "./scripts/lib/live-caller-thinking.mjs";
import { openRouterCapProblems, openRouterEntry } from "./scripts/lib/live-caller-openrouter.mjs";
import { controlsFor } from "./scripts/lib/inheritance-001/lib/caps.mjs";

// FC-A (round 17 probe): near-miss THINKING ON controls must not select the table
const exact = thinkingChosen({ model_id: "deepseek-v4-pro", provider: "deepseek", controls: { reasoning_effort: "high", thinking: { type: "enabled" } } });
const nearMiss = thinkingChosen({ model_id: "deepseek-v4-pro", provider: "deepseek", controls: { reasoning_effort: "max", thinking: { type: "enabled" } } });
console.log("FC-A exact controls:", exact ? exact.label : null, "| near-miss (effort max):", nearMiss ? nearMiss.label : null);
console.log("FC-A openRouterCapProblems(kimi, reasoning max):", JSON.stringify(openRouterCapProblems({ model_id: "moonshotai/kimi-k3.1-pro", provider: "openrouter", controls: { reasoning: { effort: "max" } } })));
const oe = openRouterEntry("moonshotai/kimi-k3.1-pro");
console.log("FC-A pinned host:", oe.host_name, "| allow_fallbacks:", oe.route.allow_fallbacks);

// FC-B (round 17 probe): unknown stop reason, tool call in reply, tool key in body
console.log("FC-B unknown stop reason:", stopClass("openai", "something_new", {}));
console.log("FC-B tool_calls in reply:", toolUseIn("openai", { choices: [{ message: { tool_calls: [{ id: "x" }] } }] }));
console.log("FC-B tool key in request body:", toolKeysIn({ model: "m", messages: [], tools: [] }));

// Caller probes, mirroring scripts/test-live-caller.mjs helpers (TEST-ONLY authorization)
const KEYS = { ANTHROPIC_API_KEY: "sk-ant-x-0000000000", OPENAI_API_KEY: "sk-oai-x-0000000000", DEEPSEEK_API_KEY: "sk-ds-x-00000000000", GEMINI_API_KEY: "gm-x-00000000000000", XAI_API_KEY: "xai-x-0000000000000", OPENROUTER_API_KEY: "sk-or-x-000000000000" };
const entry = (model_id, provider) => ({ model_id, provider, controls: controlsFor(model_id) });
const SONNET = entry("claude-sonnet-5-5", "anthropic");
function authFor(panel) {
  const plan = { study_id: "live-caller-test", models: panel };
  return { approval: { study_id: plan.study_id, plan_sha256: "f".repeat(64), approved_by: "test", approved_at: "2026-12-09T00:00:00Z", approval_words: "TEST-ONLY", max_calls: 500, max_usd: 5, models: panel.map((m) => m.model_id) },
    preregistration: { status: "registered", registered_commit_sha: "abc1234" }, plan, planSha256: "f".repeat(64),
    argv: ["--live", "--yes", "--experiment", plan.study_id, "--max-usd", "5", "--max-calls", "500"], env: { OMNARAI_LAB_LIVE: "1" } };
}
function fakePost(answer) {
  const sent = [];
  const post = async (url, headers, body, timeoutMs) => { sent.push({ url, headers, body: JSON.parse(body), raw: body, timeoutMs }); const a = await answer(url, JSON.parse(body), sent.length); if (a instanceof Error) throw a; return { duration_ms: 1, ...a }; };
  post.sent = sent;
  return post;
}
const clock = () => { let t = Date.parse("2026-12-09T12:00:00Z"); return () => new Date((t += 1000)).toISOString(); };
function makeCaller(post, records) {
  return createLiveCaller({ authorization: authFor([SONNET]), panel: [SONNET], keys: KEYS, post, priceDate: "2026-11-20", inputTokensPerChar: 0.5, timeoutMs: 60000, onRecord: (r) => records.push(r), now: clock() });
}
const call = { model_id: SONNET.model_id, system: "S", messages: [{ role: "user", content: "Q" }], max_tokens: 64 };

// NOTE-1 (Vibe round 17 NOTE): a 200 carrying an error object, no usage, must NOT be priced $0
{
  const records = [];
  const c = makeCaller(fakePost(() => ({ status: 200, headers: {}, json: { error: { message: "boom" } } })), records);
  const r = await c.call(call);
  console.log("NOTE-1 200+error object, no usage:", JSON.stringify({ stop: r.stop, error_code: r.error_code, cost_usd: r.cost_usd, cost_status: r.cost_status, worst: r.worst_case_usd }));
}
// NOTE-2: a 2xx reply with no usage at all (GB-R17-F1)
{
  const records = [];
  const c = makeCaller(fakePost(() => ({ status: 200, headers: {}, json: { model: "claude-sonnet-5-5", content: [{ type: "text", text: "hi" }] } })), records);
  const r = await c.call(call);
  console.log("NOTE-2 200 no usage:", JSON.stringify({ stop: r.stop, error_code: r.error_code, cost_usd: r.cost_usd, cost_status: r.cost_status }));
}
// NOTE-3: reply naming a different model (GB-R17-F2)
{
  const records = [];
  const c = makeCaller(fakePost(() => ({ status: 200, headers: {}, json: { model: "claude-opus-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "hi" }], usage: { input_tokens: 100, output_tokens: 20 } } })), records);
  const r = await c.call(call);
  console.log("NOTE-3 wrong model in reply:", JSON.stringify({ stop: r.stop, error_code: r.error_code, cost_usd: r.cost_usd, cost_status: r.cost_status }));
}
// NOTE-4: 4xx/5xx with error object, no usage (adapter parity, GB-R17-P3 / NOTE N6)
{
  const records = [];
  const c = makeCaller(fakePost(() => ({ status: 529, headers: {}, json: { error: { message: "overloaded" } } })), records);
  const r = await c.call(call);
  console.log("NOTE-4 529 error object, no usage:", JSON.stringify({ stop: r.stop, error_code: r.error_code, cost_usd: r.cost_usd, cost_status: r.cost_status, http: r.http_status }));
}
PROBE_EOF
node --import ./scripts/lib/register-mem-blob.mjs probe-vibe.mjs
EXIT=$?
rm -f probe-vibe.mjs
exit $EXIT
