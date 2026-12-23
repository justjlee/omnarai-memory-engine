// Regression (2026-12-23): two admitted events fell out of a served Open Work packet when their stored bodies could
// not be read for a moment. The packet looked complete (28 of 30 events), and the live-state rebuild's snapshot was
// INCONCLUSIVE because of it. A failed read is now retried, and a record that still cannot be read stops the page.
// HERMETIC: in-memory stores, no keys, no network. Run: node --test scripts/test-work-read-complete.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createWorkStore, loadPublicWork } from "../api/_work-store.js";
import { scaleFixture } from "./lib/open-work-scale-fixture.mjs";

// The stored form: the fixture's in-memory `moderation` is folded state, never part of the sealed body.
const stored = ({ moderation, ...body }) => body;
const raw = scaleFixture({ claims: 3, attempts: 4 });
const fx = { problem: stored(raw.problem), events: raw.events.map(stored) };
const blobs = new Map();
const add = (path, body) => blobs.set(path, JSON.stringify(body));
const admit = (key) => add(`work/reviews/${key}/1790000000000__admit__00000001.json`, {});
const p = fx.problem;
add(`work/problems/${p.id}/r${p.revision}.json`, p); admit(`${p.id}@r${p.revision}`);
for (const e of fx.events) { add(`work/events/${p.id}/${e.id}.json`, e); admit(e.id); }
const target = `work/events/${p.id}/${fx.events[1].id}.json`;

const list = async ({ prefix }) => ({ blobs: [...blobs.keys()].filter((k) => k.startsWith(prefix)).map((k) => ({ pathname: k, url: `mem://${k}` })), hasMore: false });
// fail(path, nth) returns a Response, throws, or returns undefined to serve the stored body.
function store(fail = () => undefined, over = {}) {
  const reads = new Map();
  const s = createWorkStore({ list, put: async () => { throw new Error("read-only"); }, fetchImpl: async (url) => {
    const path = url.slice("mem://".length).split("?")[0];
    const n = (reads.get(path) || 0) + 1; reads.set(path, n);
    return fail(path, n) ?? new Response(over[path] ?? blobs.get(path), { status: 200 });
  } });
  return { s, reads };
}
const load = (s) => loadPublicWork({ store: s, includeFootprints: false });
const ids = (pub) => pub.events.map((e) => e.id).sort();
const ALL = fx.events.map((e) => e.id).sort();

test("[C0] control: every admitted event is served", async () => {
  const pub = await load(store().s);
  assert.equal(pub.problems.length, 1);
  assert.deepEqual(ids(pub), ALL);
});
for (const [name, blip] of [
  ["a 502", () => new Response("read failed", { status: 502 })],
  ["a 404 (what blobFetch returns for any private read that is not a 200)", () => new Response("not found", { status: 404 })],
  ["a dropped connection", () => { throw new Error("ECONNRESET"); }],
  ["a body cut short", () => new Response("{\"id\":", { status: 200 })],
]) test(`[C1] ${name}, once: retried, and no event is lost`, async () => {
  const { s, reads } = store((path, n) => (path === target && n === 1 ? blip() : undefined));
  assert.deepEqual(ids(await load(s)), ALL);
  assert.equal(reads.get(target), 2);
});
for (const [name, broken] of [
  ["a 502", () => new Response("read failed", { status: 502 })],
  ["a dropped connection", () => { throw new Error("ECONNRESET"); }],
]) test(`[C2] ${name}, every time: the load throws, never a shorter list`, async () => {
  const { s, reads } = store((path) => (path === target ? broken() : undefined));
  await assert.rejects(load(s), (e) => e.code === "WORK_READ_INCOMPLETE" && e.status === 503 && !e.message.includes(fx.events[1].id));
  assert.equal(reads.get(target), 3);
});
test("[C3] a body that arrives but fails its integrity check is left out, as before (non-public, not an outage)", async () => {
  const { s } = store(undefined, { [target]: JSON.stringify({ ...fx.events[1], note_added: "edited after sealing" }) });
  assert.deepEqual(ids(await load(s)), ALL.filter((x) => x !== fx.events[1].id));
});
test("[C4] an admitted footprint that cannot be read stops the load too", async () => {
  const id = "OMN-FP-1790000000001-00000001";
  const fps = { listEventBlobs: async () => [{ pathname: `footprints/events/${id}.json`, url: "u" }], listReviewBlobs: async () => [{ pathname: `footprints/reviews/${id}/1790000000002__admit__00000001.json`, url: "r" }], readJson: async () => null };
  const { loadFootprintIndex } = await import("../api/_footprints.js");
  const ix = await loadFootprintIndex(fps);
  assert.equal(ix.get(id)?.state, "admitted", "fixture: the footprint is admitted");
  await assert.rejects(loadPublicWork({ store: store().s, footprintStore: fps }), (e) => e.code === "WORK_READ_INCOMPLETE");
});
