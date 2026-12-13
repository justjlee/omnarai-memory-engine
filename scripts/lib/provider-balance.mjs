// Provider-balance pre-check (2026-12-13, own build g). On run day 13 Dec, DeepSeek ran out of credit mid-Freshness and
// 80 of 96 DeepSeek work units failed "Insufficient Balance", which left the run unsealed. A run-day checklist calls
// this BEFORE any paid call: it refuses to start when a provider the run uses reports a balance below what the run may
// spend there. Providers with no balance API (OpenAI, Anthropic, Google, xAI) are reported "unknown", never "ok".
export async function deepseekBalance(key, { fetchImpl = fetch } = {}) {
  if (!key) return { provider: "deepseek", state: "no-key" };
  const r = await fetchImpl("https://api.deepseek.com/user/balance", { headers: { authorization: `Bearer ${key}` } });
  if (!r.ok) return { provider: "deepseek", state: "error", status: r.status };
  const j = await r.json();
  const usd = (j.balance_infos || []).find((b) => b.currency === "USD");
  if (!j.is_available || !usd) return { provider: "deepseek", state: "unavailable" };
  return { provider: "deepseek", state: "ok", balance_usd: Number(usd.total_balance) };
}

// need: { deepseek: <worst-case USD the run may spend there>, ... }. Returns { may_start, rows }.
export async function checkBalances(need, keys, opts = {}) {
  const rows = [];
  for (const [provider, worst] of Object.entries(need)) {
    if (!(Number.isFinite(worst) && worst >= 0)) throw new Error(`worst case for ${provider} must be a number ≥ 0 (no default)`);
    if (provider === "deepseek") {
      const b = await deepseekBalance(keys.deepseek, opts);
      rows.push({ ...b, worst_case_usd: worst, enough: b.state === "ok" && b.balance_usd >= worst });
    } else rows.push({ provider, state: "unknown", worst_case_usd: worst, enough: null, note: "no balance API: check the provider's console by hand" });
  }
  return { may_start: rows.every((r) => r.enough !== false), blocking: rows.filter((r) => r.enough === false).map((r) => r.provider), rows };
}
