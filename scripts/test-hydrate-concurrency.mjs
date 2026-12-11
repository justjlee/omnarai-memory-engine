// Regression (2026-12-10): hydrate read ~1,100 private-store records in one Promise.all; the store reset most
// connections and admitted footprints silently dropped out of the public set (every work-bind refused). Reads are now
// pooled (HYDRATE_CONCURRENCY) and retried. Run: node --test scripts/test-hydrate-concurrency.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { hydrate, mapPool, HYDRATE_CONCURRENCY } from "../api/_footprints.js";

test("H1 mapPool keeps order and never exceeds its limit", async () => {
  let live = 0, peak = 0;
  const out = await mapPool([...Array(200).keys()], 7, async (x) => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 1)); live--; return x * 2; });
  assert.deepEqual(out, [...Array(200).keys()].map((x) => x * 2));
  assert.ok(peak <= 7, `peak ${peak}`);
});

test("H2 hydrate over 1,200 entries never has more than 2 x HYDRATE_CONCURRENCY reads in flight", async () => {
  let live = 0, peak = 0;
  const store = { readJson: async (url) => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 1)); live--; return null; } };
  const entries = Array.from({ length: 1200 }, (_, i) => ({ id: `OMN-FP-${i}`, url: `u${i}`, decision: { url: `d${i}`, action: "admit" } }));
  const out = await hydrate(entries, store);
  assert.equal(out.length, 1200);
  assert.ok(peak <= 2 * HYDRATE_CONCURRENCY, `peak ${peak} reads in flight`);
});
