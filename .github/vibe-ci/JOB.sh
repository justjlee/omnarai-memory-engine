#!/usr/bin/env bash
# Current job: round 17, CRUX M1 review - fault-case probes at a0ab143. $0.
set -x
npm install --no-audit --no-fund
cat > probe-crux.mjs <<'PROBE_EOF'
import { thinkingChosen, thinkingProblems } from "./scripts/lib/live-caller-thinking.mjs";
import { openRouterCapProblems, openRouterEntry } from "./scripts/lib/live-caller-openrouter.mjs";
import { stopClass, toolUseIn, toolKeysIn } from "./scripts/lib/live-caller.mjs";

// FC-A: near-miss THINKING ON controls must NOT select the THINKING ON table
const exact = thinkingChosen({ model_id: "deepseek-v4-pro", provider: "deepseek", controls: { reasoning_effort: "high", thinking: { type: "enabled" } } });
const nearMiss = thinkingChosen({ model_id: "deepseek-v4-pro", provider: "deepseek", controls: { reasoning_effort: "max", thinking: { type: "enabled" } } });
console.log("FC-A exact controls selects THINKING ON:", exact ? exact.label : null);
console.log("FC-A near-miss (effort max) selects THINKING ON:", nearMiss ? nearMiss.label : null);
console.log("FC-A near-miss through OpenRouter cap check:", JSON.stringify(openRouterCapProblems({ model_id: "moonshotai/kimi-k3.1-pro", provider: "openrouter", controls: { reasoning: { effort: "max" } } })));
console.log("FC-A pinned host:", openRouterEntry("moonshotai/kimi-k3.1-pro").host_name, "fallbacks:", openRouterEntry("moonshotai/kimi-k3.1-pro").route.allow_fallbacks);

// FC-B: unknown stop reasons become error; tool calls in a reply are caught; tool keys in a request body are caught
console.log("FC-B unknown stop reason:", stopClass("openai", "something_new", {}));
console.log("FC-B tool_calls in reply:", toolUseIn("openai", { choices: [{ message: { tool_calls: [{ id: "x" }] } }] }));
console.log("FC-B tool key in request body:", toolKeysIn(JSON.parse(JSON.stringify({ model: "m", messages: [], tools: [] }))));
PROBE_EOF
node probe-crux.mjs
EXIT=$?
rm -f probe-crux.mjs
exit $EXIT
