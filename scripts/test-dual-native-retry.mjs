// The /open-work readability check retries a cold start, but still fails a page that never carries its list (2026-12-08).
// Runs scripts/dual-native-check.mjs against a local stand-in engine; no network.
//   node --test scripts/test-dual-native-retry.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const CHECK = fileURLToPath(new URL("./dual-native-check.mjs", import.meta.url));
const INDEX = { problems: [{ id: "OMN-WORK-1790000000000-0000abcd" }, { id: "OMN-WORK-1790000000001-0000abce" }] };
const FULL = `<html><body>${INDEX.problems.map((p) => `<article id="${p.id}"></article>`).join("")}</body></html>`;
const EMPTY = "<html><body><div id=\"problems\"></div></body></html>";

function stub(pages) {
  let n = 0;
  return createServer((req, res) => {
    if (req.url.startsWith("/api/open-work")) { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(INDEX)); }
    if (req.url.startsWith("/open-work")) { res.writeHead(200, { "content-type": "text/html" }); return res.end(pages[Math.min(n++, pages.length - 1)]); }
    res.writeHead(404); res.end("{}");
  });
}
async function openWorkResult(pages) {
  const srv = stub(pages);
  await new Promise((r) => srv.listen(0, r));
  const url = `http://127.0.0.1:${srv.address().port}`;
  const out = await new Promise((resolve) => execFile(process.execPath, [CHECK, "--scope", "engine", "--engine", url, "--json"], { env: { ...process.env, DUAL_NATIVE_RETRY_MS: "10" } }, (_e, stdout) => resolve(stdout)));
  srv.close();
  const results = JSON.parse(out.slice(out.indexOf("{"))).results;
  return results.find((r) => r.name === "/open-work lists every public problem without scripts");
}

test("a cold first fetch without the list passes on a retry, and says so", async () => {
  const r = await openWorkResult([EMPTY, FULL]);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.detail, /passed on fetch 2 of 3/);
});
test("a page that never carries the list still fails, after three fetches", async () => {
  const r = await openWorkResult([EMPTY]);
  assert.equal(r.ok, false);
  assert.match(r.detail, /2 of 2 problem ids are absent.*after 3 fetches/);
});
test("a warm page passes on the first fetch with no note", async () => {
  const r = await openWorkResult([FULL]);
  assert.equal(r.ok, true);
  assert.equal(r.detail, "");
});
