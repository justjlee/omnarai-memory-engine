// Every public path that calls a model sits behind the hard compute ceiling, and
// the free retrieval layer makes no model call at all. Closes the three gaps the
// 2026-12-15 cost review found: tensions "crux" and "synthesis-drafted" (Sonnet,
// public, repeatable, never charged) and the Haiku query classifier on the free
// format=context / mode=retrieve layer (never charged).
//
//   node --import ./scripts/lib/register-mem-blob.mjs scripts/test-spend-gaps.mjs
import assert from "node:assert/strict";
import { __reset, __dump, __dumpPrivate } from "@vercel/blob";

// A fake key makes the model paths LIVE (they return early without one), so these
// tests prove the gate, not the missing key. The fetch shim still blocks network.
process.env.ANTHROPIC_API_KEY = "test-not-a-real-key";
process.env.OPENAI_API_KEY = "test-not-a-real-key";

const seen = [];
const shim = globalThis.fetch;
globalThis.fetch = (input, init) => {
  seen.push(typeof input === "string" ? input : input?.url || String(input));
  return shim(input, init);
};
const modelCalls = () => seen.filter((u) => /anthropic\.com/.test(u));

// Seed through the engine's own storage router, so each path lands in the store
// (public or private) the handlers read it from.
const { put } = await import("../api/_blob.js");
const { default: tensions } = await import("../api/tensions.js");
const { default: query } = await import("../api/query.js");

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log(`  ✅ ${name}`); };

function call(handler, req) {
  return new Promise((resolve) => {
    const res = {
      _status: 200, headers: {},
      setHeader(k, v) { this.headers[k] = v; return this; },
      status(s) { this._status = s; return this; },
      json(body) { resolve({ status: this._status, body }); return this; },
      end() { resolve({ status: this._status, body: null }); return this; },
      send(body) { resolve({ status: this._status, body }); return this; },
    };
    Promise.resolve(handler({ headers: {}, query: {}, ...req }, res)).catch((e) => resolve({ status: "threw", body: String(e) }));
  });
}

const KEY = "claude--grok__test-topic";
async function seedTension() {
  await put(`tensions/${KEY}.json`, JSON.stringify({
    key: KEY, topic: "test topic", voice_a: "Claude", voice_b: "Grok",
    claim_a: "A holds.", claim_b: "B holds.", status: "divergent", sources: [],
  }), { access: "public", addRandomSuffix: false, allowOverwrite: true });
}
async function setCap(cap_usd, margin_usd = 0) {
  await put("budget/config.json", JSON.stringify({ cap_usd, margin_usd }), { access: "public", addRandomSuffix: false, allowOverwrite: true });
}
const spendMarkers = () => [...__dump("budget/spend/"), ...__dumpPrivate("budget/spend/")];
const repair = (disposition) => call(tensions, { method: "POST", body: { action: "repair", key: KEY, disposition } });

for (const [disposition, kind, micros] of [["crux", "crux", 20000], ["synthesis-drafted", "synthesis", 30000]]) {
  console.log(`\n== tensions repair "${disposition}" ==`);

  await t("budget exhausted → 429 BUDGET_EXCEEDED, no model call, nothing charged", async () => {
    __reset(); seen.length = 0;
    await seedTension();
    await setCap(0.01); // ceiling below one call's estimate
    const r = await repair(disposition);
    assert.equal(r.status, 429, JSON.stringify(r.body));
    assert.equal(r.body.code, "BUDGET_EXCEEDED");
    assert.equal(modelCalls().length, 0, `model called: ${modelCalls()}`);
    assert.equal(spendMarkers().length, 0);
  });

  await t("ledger unreadable → refuses (fails closed), no model call", async () => {
    __reset(); seen.length = 0;
    await seedTension();
    const faults = globalThis.__MEM_BLOB__.faults;
    faults.list = (prefix) => String(prefix || "").startsWith("budget/spend/");
    try {
      const r = await repair(disposition);
      assert.equal(r.status, 429, JSON.stringify(r.body));
      assert.equal(r.body.code, "BUDGET_LEDGER_UNAVAILABLE");
      assert.equal(modelCalls().length, 0);
    } finally { delete faults.list; }
  });

  await t(`budget has room → charged $${micros / 1e6} under kind "${kind}" before the call is made`, async () => {
    __reset(); seen.length = 0;
    await seedTension();
    const r = await repair(disposition);
    // Network is blocked, so the model call itself fails (502); what matters is
    // that it was ATTEMPTED only after a marker for this kind was written.
    assert.equal(r.status, 502, JSON.stringify(r.body));
    const markers = spendMarkers();
    assert.equal(markers.length, 1, markers.join(","));
    assert.match(markers[0], new RegExp(`__${micros}\\.json$`));
    assert.ok(modelCalls().length >= 1, "expected the model call to be attempted");
  });

  await t("unknown tension → 404 and nothing charged", async () => {
    __reset(); seen.length = 0;
    const r = await call(tensions, { method: "POST", body: { action: "repair", key: "no-such-tension", disposition } });
    assert.equal(r.status, 404);
    assert.equal(spendMarkers().length, 0);
  });
}

console.log("\n== free retrieval layer (format=context / mode=retrieve) ==");
for (const q of [{ q: "what is holdform", format: "context" }, { q: "what is holdform", mode: "retrieve" }]) {
  await t(`GET ${JSON.stringify(q)} → no Anthropic call, nothing charged, keyword classifier`, async () => {
    __reset(); seen.length = 0;
    const r = await call(query, { method: "GET", query: q });
    assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 300));
    assert.equal(modelCalls().length, 0, `model called: ${modelCalls()}`);
    assert.equal(spendMarkers().length, 0);
  });
}

await t("control: a paid deliberation DOES reach the classifier/model (the fetch probe works)", async () => {
  __reset(); seen.length = 0;
  await call(query, { method: "GET", query: { q: "what is holdform", format: "si" } });
  assert.ok(modelCalls().length >= 1, "control saw no model call: the probe is blind");
  assert.equal(spendMarkers().length, 1, "the paid path charges the ledger once");
});

console.log(`\n${n} passed`);
