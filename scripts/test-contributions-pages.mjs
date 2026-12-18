// GET /api/contributions lists EVERY contribution, past one blob-list page (1,000). Relay #33, 18 Dec 2026: the queue
// passed 1,000 contributions and every newer one vanished from the curator's list (12 round-44 filings hidden).
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-contributions-pages.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.INGEST_SECRET = process.env.INGEST_SECRET || "test-secret";
process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = process.env.PRIVATE_BLOB_READ_WRITE_TOKEN || "test-private-token";
const { put } = await import("../api/_blob.js");
const { default: handler } = await import("../api/council.js");

function call(query) {
  return new Promise((resolve) => {
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; },
      json(b) { resolve({ status: this.statusCode, body: b }); return this; }, send(b) { resolve({ status: this.statusCode, body: b }); return this; }, end(b) { resolve({ status: this.statusCode, body: b }); return this; } };
    handler({ method: "GET", url: "/api/contributions", query: { _view: "contributions", ...query }, headers: { authorization: `Bearer ${process.env.INGEST_SECRET}`, "x-omnarai-self": "1" } }, res);
  });
}

test("[CP-1] 1,005 contributions: all listed, the newest included, pending filter included", async () => {
  const N = 1005;
  for (let i = 0; i < N; i++) {
    const id = `OMN-X${1790000000000 + i}`;
    await put(`contributions/${id}.json`, JSON.stringify({ id, kind: "voice_record", status: i >= N - 3 ? "pending" : "approved", submittedAt: new Date(1790000000000 + i).toISOString(), answer: "x", identity: "t" }), { access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" });
  }
  const all = await call({});
  assert.equal(all.status, 200);
  assert.equal(all.body.count, N);
  assert.ok(all.body.contributions.some((c) => c.id === `OMN-X${1790000000000 + N - 1}`), "the newest contribution is listed");
  const pend = await call({ status: "pending" });
  assert.equal(pend.body.count, 3);
});
