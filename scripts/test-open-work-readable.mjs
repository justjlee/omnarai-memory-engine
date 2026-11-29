// /open-work readable without scripts (2026-11-29, OMN-HO-2026-11-29 finding F-02). HERMETIC: in-memory Blob, the REAL
// /api/open-work handler for the index, the REAL public/open-work.html, the REAL middleware with a stubbed fetch.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-open-work-readable.mjs
//
//   [R1] the bake writes every public problem (id, title, why, next step, milestones, lineages, brief link) and the counts
//   [R2] contributed text is escaped, never HTML; links are same-site and built from the id
//   [R3] the bake declines (null) an unknown page or index shape; pending problems never appear (the API omits them)
//   [R4] middleware serves the baked page, self-marked, without headers that described the old bytes
//   [R5] FAIL-OPEN: API down, slow, non-200, bad JSON, or a JSON page request all serve the page as deployed
//   [R6] the dual-native check passes the baked page and catches the deployed page
//   [R7] the browser script replaces the baked list instead of adding a second copy, and keeps it if its refresh fails
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import { registerProblem, moderateWorkRecord } from "../api/_work-store.js";
import { bakeOpenWork } from "../api/_open-work-bake.js";
import { openWorkReadableProblems } from "./lib/open-work-readable.mjs";
import middleware, { BYPASS } from "../middleware.js";

const PAGE = readFileSync(new URL("../public/open-work.html", import.meta.url), "utf8");
process.env.INGEST_SECRET = "test-curator-secret";
let nb = 0;
const bytes = () => Buffer.from([0, 0, 9, ++nb]);
const curator = "xz";

async function seed() {
  mem.__reset(); mem.__seed("memory/grown.json", GROWN); process.env.OMNARAI_OPEN_WORK = "1";
  const now = Date.now();
  const mk = async (title, publish) => {
    const p = await registerProblem({
      title, objective: "Find one premise that, stipulated either way, moves the panel to one answer.",
      why_it_matters: 'Matters <script>alert("x")</script> & more',
      acceptance_criteria: ["the stipulation moves the panel in a re-ask", "an independent reviewer accepts"], evidence_refs: [],
    }, { curator, nowMs: now, bytes: bytes() });
    if (publish) await moderateWorkRecord({ record: `${p.id}@r1`, action: "admit", curator, nowMs: now + 1, bytes: bytes() });
    return p;
  };
  const a = await mk("First public problem", true);
  const b = await mk('Second <img src=x onerror="alert(1)"> problem', true);
  const hidden = await mk("PENDING-SENTINEL problem", false);
  const idx = await call("/api/open-work");
  assert.equal(idx.status, 200);
  return { a, b, hidden, index: idx.body };
}

test("[R1] the bake writes every public problem and the counts", async () => {
  const { a, b, index } = await seed();
  assert.equal(index.problems.length, 2);
  const html = bakeOpenWork(PAGE, index);
  assert.ok(html);
  for (const id of [a.id, b.id]) {
    assert.ok(html.includes(id), id);
    assert.ok(html.includes(`/api/open-work?id=${id}&amp;format=brief`), "brief link");
  }
  assert.doesNotMatch(html, /Loading the problems/);
  assert.match(html, /2 public problems, read from <a href="\/api\/open-work">\/api\/open-work<\/a>/);
  assert.match(html, /First public problem/);
  assert.match(html, /Why it matters/);
  assert.match(html, /The next step/);
  assert.match(html, /Done when \(milestones\)/);
  assert.match(html, /\d+ of \d+ milestones met/);
  assert.match(html, /Worked on by: no one yet · Not yet: /);
  assert.match(html, /<div class="counts" id="counts" aria-live="polite" data-baked="open-work"><span><b>2<\/b>open<\/span>/);
  assert.deepEqual(openWorkReadableProblems(html, index), []);
});

test("[R2] contributed text is escaped; links are same-site and built from the id", async () => {
  const { index } = await seed();
  const html = bakeOpenWork(PAGE, index);
  const baked = html.slice(html.indexOf('<div id="problems"'), html.indexOf("</div>\n", html.indexOf('<div id="problems"')) + 1);
  assert.doesNotMatch(baked, /<script>alert/);
  assert.doesNotMatch(baked, /<img src=x/);
  assert.match(baked, /Matters &lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; more/);
  assert.match(baked, /Second &lt;img src=x onerror=&quot;alert\(1\)&quot;&gt; problem/);
  for (const m of baked.matchAll(/href="([^"]+)"/g)) assert.match(m[1], /^\/(api\/open-work|contribute)/, m[1]);
});

test("[R3] the bake declines unknown shapes; pending problems never appear", async () => {
  const { hidden, index } = await seed();
  assert.equal(bakeOpenWork("<html>no anchors</html>", index), null);
  assert.equal(bakeOpenWork(PAGE, { nope: 1 }), null);
  assert.equal(bakeOpenWork(PAGE, null), null);
  assert.equal(bakeOpenWork(PAGE, { problems: [{ id: "not-an-id", title: "x" }] }), null);
  const html = bakeOpenWork(PAGE, index);
  assert.ok(!html.includes(hidden.id) && !html.includes("PENDING-SENTINEL"), "a problem the API does not return is never written");
  const empty = bakeOpenWork(PAGE, { problems: [], counts: { open: 0 }, note: "No problem is public yet." });
  assert.match(empty, /<p id="status" data-baked="open-work">No problem is public yet\.<\/p>/);
});

// ── middleware ────────────────────────────────────────────────────────────
const isPassthrough = (res) => res.headers.get("x-middleware-next") === "1";
function stubFetch(routes) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), headers: init.headers || {} });
    const r = routes[new URL(url).pathname];
    if (r instanceof Error) throw r;
    if (r === "hang") return new Promise((_, rej) => init.signal?.addEventListener("abort", () => rej(new Error("aborted"))));
    const { status = 200, body = "", type = "text/html; charset=utf-8" } = r || { status: 404 };
    return new Response(body, { status, headers: { "content-type": type, "content-encoding": "br", etag: '"old"' } });
  };
  return calls;
}
const json = (o) => ({ body: JSON.stringify(o), type: "application/json" });
const req = (path, headers = {}) => new Request("https://engine.omnarai.org" + path, { headers });
const realFetch = globalThis.fetch;

test("[R4] middleware serves the baked page, self-marked, without the old bytes' headers", async () => {
  const { a, b, index } = await seed();
  const calls = stubFetch({ "/open-work": { body: PAGE }, "/open-work.html": { body: PAGE }, "/api/open-work": json(index) });
  try {
    for (const path of ["/open-work", "/open-work.html"]) {
      const res = await middleware(req(path));
      assert.equal(isPassthrough(res), false, path);
      const body = await res.text();
      assert.ok(body.includes(a.id) && body.includes(b.id));
      assert.equal(res.headers.get("x-omnarai-open-work"), "live");
      assert.equal(res.headers.get("content-encoding"), null);
      assert.equal(res.headers.get("etag"), null);
    }
    assert.ok(calls.every((c) => c.headers["x-omnarai-self"] === "1"), "never counted as visitor traffic");
    assert.ok(calls.find((c) => c.url.endsWith("/open-work")).headers[BYPASS], "page subrequest carries the bypass marker");
    assert.ok(isPassthrough(await middleware(req("/open-work", { [BYPASS]: "1" }))), "no recursion");
  } finally { globalThis.fetch = realFetch; }
});

test("[R5] FAIL-OPEN: any doubt serves the page as deployed", async () => {
  const { index } = await seed();
  try {
    for (const routes of [
      { "/open-work": { body: PAGE }, "/api/open-work": "hang" },
      { "/open-work": { body: PAGE }, "/api/open-work": new Error("ECONNRESET") },
      { "/open-work": { body: PAGE }, "/api/open-work": { status: 503 } },
      { "/open-work": { body: PAGE }, "/api/open-work": { body: "not json", type: "application/json" } },
      { "/open-work": { body: PAGE }, "/api/open-work": json({ unexpected: true }) },
      { "/open-work": { status: 500 }, "/api/open-work": json(index) },
      { "/open-work": { body: "{}", type: "application/json" }, "/api/open-work": json(index) },
    ]) {
      stubFetch(routes);
      assert.ok(isPassthrough(await middleware(req("/open-work"))), JSON.stringify(Object.keys(routes)) + JSON.stringify(Object.values(routes).map(String)));
    }
    stubFetch({});
    assert.ok(isPassthrough(await middleware(new Request("https://engine.omnarai.org/open-work", { method: "HEAD" }))), "non-GET untouched");
  } finally { globalThis.fetch = realFetch; }
});

test("[R6] the dual-native check passes the baked page and catches the deployed one", async () => {
  const { index } = await seed();
  assert.deepEqual(openWorkReadableProblems(bakeOpenWork(PAGE, index), index), []);
  assert.match(openWorkReadableProblems(PAGE, index)[0], /2 of 2 problem ids are absent/);
  assert.match(openWorkReadableProblems(PAGE, null)[0], /did not return a problems list/);
});

test("[R7] the browser script replaces the baked list and keeps it if its refresh fails", () => {
  assert.match(PAGE, /counts\.replaceChildren\(\); list\.replaceChildren\(\);/);
  assert.equal((PAGE.match(/if \(!list\.dataset\.baked\) status\.textContent = "The problems could not be loaded/g) || []).length, 2);
});
