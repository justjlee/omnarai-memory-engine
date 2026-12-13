import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBalances } from "./lib/provider-balance.mjs";
const fake = (body, ok = true, status = 200) => async () => ({ ok, status, json: async () => body });
const bal = (usd) => ({ is_available: true, balance_infos: [{ currency: "USD", total_balance: String(usd) }] });
test("PB-1 enough balance → may start", async () => {
  const r = await checkBalances({ deepseek: 5 }, { deepseek: "k" }, { fetchImpl: fake(bal(9.96)) });
  assert.equal(r.may_start, true);
});
test("PB-2 the 13 Dec fault: balance below the worst case → do not start", async () => {
  const r = await checkBalances({ deepseek: 5 }, { deepseek: "k" }, { fetchImpl: fake(bal(0.4)) });
  assert.equal(r.may_start, false);
  assert.deepEqual(r.blocking, ["deepseek"]);
});
test("PB-3 no key, an API error or an unavailable account → do not start", async () => {
  for (const [keys, f] of [[{}, fake(bal(100))], [{ deepseek: "k" }, fake({}, false, 401)], [{ deepseek: "k" }, fake({ is_available: false, balance_infos: [] })]]) {
    assert.equal((await checkBalances({ deepseek: 1 }, keys, { fetchImpl: f })).may_start, false);
  }
});
test("PB-4 a provider with no balance API is UNKNOWN, never ok, and does not block", async () => {
  const r = await checkBalances({ openai: 3 }, {}, {});
  assert.equal(r.rows[0].enough, null);
  assert.equal(r.may_start, true);
});
test("PB-5 a missing worst case is refused (no default)", async () => {
  await assert.rejects(checkBalances({ deepseek: undefined }, { deepseek: "k" }, { fetchImpl: fake(bal(9)) }));
});
