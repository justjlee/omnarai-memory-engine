// $0: the crux gate's call counts and worst-case cost for the live roster (Claude Sonnet 5.5, DeepSeek V4 Pro, Kimi K3.1 Pro via
// OpenRouter), at list prices and an input allowance of 0.5 tokens per character. Run: node scripts/crux-gate-cost.mjs "$PWD"
const dir = process.argv[2];
const g = await import(`${dir}/research/open-work/packages/crux-elim-gate/gate-core.mjs`);
const { priceFor } = await import(`${dir}/scripts/inheritance-001/lib/prices.mjs`);
const { openRouterPrice } = await import(`${dir}/scripts/lib/live-caller-openrouter.mjs`);
const m = g.loadDefaultFixtures();
const P = new Set(m.arms.map((a) => a.pair_id)).size;
const longest = Math.max(...[...m.sentinels.map((s) => s.text), ...m.arms.map((a) => a.suffix)].map((t) => g.renderUserPrompt("X".repeat(40), t, m.preamble).length)) + g.CODER_SYSTEM_PROMPT.length;
const price = { "claude-sonnet-5-5": priceFor("claude-sonnet-5-5", "2026-12-09"), "deepseek-v4-pro": priceFor("deepseek-v4-pro", "2026-12-09"), "moonshotai/kimi-k3.1-pro": openRouterPrice("moonshotai/kimi-k3.1-pro", "2026-12-09") };
const worst = (p) => (Math.ceil(longest * 0.5) * p.in + 4096 * p.out) / 1e6;
const per = Object.fromEntries(Object.entries(price).map(([k, p]) => [k, +worst(p).toFixed(4)]));
const nominal = g.plannedNominalCalls(P), cap = g.hardApiCallCap(P);
const maxPer = Math.max(...Object.values(per)), avgPer = Object.values(per).reduce((a, b) => a + b) / 3;
const typical = Object.values(price).reduce((t, p) => t + (Math.ceil(longest * 0.25) * p.in + 60 * p.out) / 1e6, 0) / 3;
console.log(JSON.stringify({ pairs: P, longest_prompt_chars: longest, worst_per_call_usd: per, nominal_calls: nominal, hard_call_cap: cap,
  nominal_worst_usd: +(nominal * avgPer).toFixed(2), hard_cap_worst_usd: +(cap * maxPer).toFixed(2), nominal_typical_usd: +(nominal * typical).toFixed(3) }, null, 1));
