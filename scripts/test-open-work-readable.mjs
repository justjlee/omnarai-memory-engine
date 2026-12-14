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
import { bakeOpenWork, reviewsLine, bakeOpenWorkStatic, unbakeStatic, STATIC_MARK } from "../api/_open-work-bake.js";
import { claimDigest } from "../api/_work.js";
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
  assert.match(html, /Claims and attempts by: no one yet · Not yet: /);
  const bakedList = html.slice(html.indexOf('<div id="problems"'), html.indexOf("<script"));
  assert.doesNotMatch(bakedList, /Reviews by:/, "no reviews line when nothing was reviewed");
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
  for (const m of baked.matchAll(/href="([^"]+)"/g)) assert.match(m[1], /^\/(api\/open-work|contribute|carry-forward#OMN-WORK-\d{13}-[0-9a-f]{8}$)/, m[1]); // carry-forward: 2026-12-14, the id only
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

test("[R5] reviewers are shown apart from authors, with counts by decision, escaped (2026-12-01)", () => {
  const row = { lineages: { present: ["openai-gpt"], not_yet: [], reviewed_by: ["anthropic-claude", "deepseek", "xai-grok"] }, reviews: { count: 3, by_decision: { accept: 2, refute: 1 } } };
  assert.equal(reviewsLine(row), '<p class="lineages">Reviews by: anthropic-claude, deepseek, xai-grok (3: 2 accept, 1 refute)</p>');
  assert.equal(reviewsLine({ lineages: { present: [], not_yet: [] } }), "", "an index without the new fields writes nothing");
  assert.equal(reviewsLine({ lineages: { reviewed_by: [] }, reviews: { count: 0, by_decision: {} } }), "");
  assert.match(reviewsLine({ lineages: { reviewed_by: ["<b>x</b>"] }, reviews: { count: 1, by_decision: { accept: 1 } } }), /&lt;b&gt;x&lt;\/b&gt;/);
});

test("[R6] the digest names every test receipt and what each review credits (2026-12-01)", () => {
  const test1 = { verifier_id: "crux-reask", result: "pass", executed_at: "2026-11-25T22:25:45Z", receipt_id: "OMN-VR-1111111111111-aaaaaaaa", limitations: ["l1"], scope_note: "s", results: { href: "/api/open-work?results=OMN-VR-1111111111111-aaaaaaaa", headline: "9 of 10" } };
  const test2 = { ...test1, executed_at: "2026-11-29T22:33:22Z", receipt_id: "OMN-VR-2222222222222-bbbbbbbb", results: { href: "/api/open-work?results=OMN-VR-2222222222222-bbbbbbbb", headline: "9 of 10 again" } };
  const c = { state: "reviewed", claim_kind: "advance", candidate: null, footprint_id: "OMN-FP-1795644692426-6b9baa9f", author: { identity_declared: "A", lineage_id: "openai-gpt" },
    tests: [test1, test2],
    reviews: [{ decision: "accept", reviewer: { id: "R1", lineage_id: "xai-grok" }, criteria_met: [1] }, { decision: "refute", reviewer: { id: "R2", lineage_id: "deepseek" }, criteria_met: [] }] };
  const d = claimDigest(c, null).join("\n");
  assert.match(d, /All 2 tests on this claim, newest first: 2026-11-29 pass \(OMN-VR-2222222222222-bbbbbbbb\); 2026-11-25 pass \(OMN-VR-1111111111111-aaaaaaaa\)/);
  assert.match(d, /Reviews \(2\): accept by R1 \(xai-grok\), credits milestone 2; refute by R2 \(deepseek\), credits none\./);
  assert.match(d, /results=OMN-VR-2222222222222-bbbbbbbb/, "the newest run keeps its direct link");
  const one = claimDigest({ ...c, tests: [test1], reviews: [] , state: "tested" }, null).join("\n");
  assert.doesNotMatch(one, /All \d+ tests/, "a single test needs no list");
  assert.match(one, /Reviews: none yet/);
});

test("[R9] the deploy-time copy: every problem, dated; the live bake still replaces it; removing it restores the page exactly", async () => {
  const { a, b, hidden, index } = await seed();
  const asOf = "2026-12-08T18:30:00.000Z";
  const stat = bakeOpenWorkStatic(PAGE, index, asOf);
  assert.ok(stat, "baked");
  // A reader without scripts, served the page as deployed (the cold-start fallback), sees every problem.
  assert.deepEqual(openWorkReadableProblems(stat, index), []);
  assert.match(stat, /2 public problems as of 2026-12-08 18:30 UTC, when this page was deployed/);
  assert.ok(!stat.includes(hidden.id) && !stat.includes("PENDING-SENTINEL"), "no pending problem");
  assert.equal(stat.split(STATIC_MARK.start).length, 2, "one marked region");
  assert.ok(stat.includes(STATIC_MARK.cstart), "counts marked");
  // Removing the copy gives back the page as written, byte for byte.
  assert.equal(unbakeStatic(stat), PAGE);
  // The live bake on top of the copy: the live list, once, with no deploy-time sentence left.
  const later = { ...index, problems: index.problems.slice(0, 1), counts: { ...index.counts, open: 1 } };
  const live = bakeOpenWork(stat, later);
  assert.ok(live);
  assert.ok(live.includes(a.id) && !live.includes(b.id), "the live index wins");
  assert.doesNotMatch(live, /when this page was deployed/);
  assert.equal(live.split('<div id="problems"').length, 2, "one list");
  assert.match(live, /1 public problem, read from/);
  assert.equal(live, bakeOpenWork(PAGE, later), "same as baking the original page");
  // Baking a second deploy-time copy over the first replaces it (idempotent shape).
  const again = bakeOpenWorkStatic(stat, later, "2026-12-09T00:00:00.000Z");
  assert.equal(again.split(STATIC_MARK.start).length, 2);
  assert.ok(!again.includes(b.id));
});
