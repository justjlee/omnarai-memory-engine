// Team rounds (2026-12-09): the curator's round for the agent team, served at /round and through omnarai_open_work
// format 'round'. HERMETIC: in-memory Blob, the real handlers through the real vercel.json rewrites, and the real MCP
// runner against the same harness.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-team-rounds.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import { runProtocolTool } from "../api/_protocol-tools.js";
import { classOf } from "../api/_storage-classes.js";
import { roundCode, normalizeRoundId, postTeamRound, ROUND_CODE_RE } from "../api/_team-rounds.js";

process.env.INGEST_SECRET = "test-curator-secret";
process.env.OMNARAI_ORIENT_MEMO_MS = "0";
const CURATOR = { authorization: "Bearer test-curator-secret" };
const R17 = "TO: the Omnarai agent team\nFROM: xz (curator)\n\n== ROUND: 2026-12-09, round 17 ==\nA. Do the thing.\n";
const R17b = R17 + "CORRECTION: item A means the other thing.\n";
const R18 = "TO: the Omnarai agent team\n\n== ROUND: 2026-12-10, round 18 ==\nB. Next thing. Unicode stays exact: ≥ — ü 🙂\n";

function fresh() {
  mem.__reset();
  mem.__seed("memory/grown.json", GROWN);
  process.env.OMNARAI_OPEN_WORK = "1";
}
const post = (round, text, headers = CURATOR) => call("/api/round", { method: "POST", body: { round, text }, headers });
// The MCP runner wired to the harness, passing the response's real content type through.
const fetchImpl = async (url, opts = {}) => {
  const u = new URL(url);
  const r = await call(`${u.pathname}${u.search}`, { method: opts.method || "GET", headers: opts.headers || {} });
  const ctype = r.headers["content-type"] || "application/json";
  return { ok: r.status < 400, status: r.status, headers: { get: (k) => (k.toLowerCase() === "content-type" ? ctype : null) }, text: async () => r.body, json: async () => (typeof r.body === "string" ? JSON.parse(r.body) : r.body) };
};
const mcp = (args) => runProtocolTool("omnarai_open_work", args, { baseUrl: "http://local.test", fetchImpl });

test("storage: rounds are public by design", () => {
  assert.equal(classOf("team-rounds/0017/20261209T190000000Z-deadbeef.json"), "public");
});

test("round ids: numbers with an optional letter; codes are r<id>-<8 hex>", () => {
  assert.equal(normalizeRoundId("17"), "17");
  assert.equal(normalizeRoundId("r15b"), "15b");
  assert.equal(normalizeRoundId(" 18 "), "18");
  for (const bad of ["", "0", "abc", "OMN-WORK-1795552340807-e0ede0c4", "12345", "17bb", null]) assert.equal(normalizeRoundId(bad), null, String(bad));
  assert.match(roundCode("17", R17), ROUND_CODE_RE);
  assert.notEqual(roundCode("17", R17), roundCode("17", R17b));
});

test("posting is curator-only: no secret, wrong secret → 401 and nothing stored", async () => {
  fresh();
  assert.equal((await post("17", R17, {})).status, 401);
  assert.equal((await post("17", R17, { authorization: "Bearer nope" })).status, 401);
  assert.equal(mem.__dump("team-rounds/").length, 0);
  assert.equal((await call("/round")).status, 404);
});

test("post → served verbatim at /round, /round/17 and as JSON, with the code in the header", async () => {
  fresh();
  const p = await post("17", R17);
  assert.equal(p.status, 201);
  assert.equal(p.body.code, roundCode("17", R17));
  assert.equal(p.body.revision, 1);
  for (const path of ["/round", "/round/17", "/api/round", "/api/round/17", "/round/r17"]) {
    const r = await call(path);
    assert.equal(r.status, 200, path);
    assert.match(r.headers["content-type"], /^text\/plain/);
    assert.ok(r.body.startsWith(`OMNARAI TEAM ROUND 17 · code ${p.body.code} · posted `), path);
    assert.ok(r.body.includes("revision 1 of 1"));
    assert.ok(r.body.endsWith(R17), `${path}: the round text is served exactly, after the header`);
  }
  const j = await call("/api/round/17?format=json");
  assert.equal(j.body.text, R17);
  assert.equal(j.body.code, p.body.code);
  assert.equal(j.body.quote_this_code, p.body.code);
});

test("the same text again is a no-op; a corrected text is a new revision, never an overwrite", async () => {
  fresh();
  await post("17", R17);
  const again = await post("17", R17);
  assert.equal(again.status, 200);
  assert.equal(again.body.created, false);
  assert.equal(mem.__dump("team-rounds/").length, 1);
  const corrected = await post("17", R17b);
  assert.equal(corrected.status, 201);
  assert.equal(corrected.body.revision, 2);
  assert.equal(mem.__dump("team-rounds/").length, 2, "the first revision is kept");
  const r = await call("/round/17");
  assert.ok(r.body.includes(`code ${roundCode("17", R17b)}`));
  assert.ok(r.body.includes("revision 2 of 2"));
  assert.ok(r.body.endsWith(R17b));
});

test("a round not posted yet is refused and names the newest; it NEVER serves another round", async () => {
  fresh();
  await post("17", R17);
  const r = await call("/round/18");
  assert.equal(r.status, 404);
  assert.ok(r.body.includes("Round 18 is not posted yet"));
  assert.ok(r.body.includes("/round/17"));
  assert.ok(!r.body.includes("Do the thing"), "round 17's text must not appear");
  const j = await call("/api/round/18?format=json");
  assert.equal(j.status, 404);
  assert.equal(j.body.newest_posted, "17");
});

test("newest = highest round, whatever the posting order; letters sort after their number", async () => {
  fresh();
  await post("17", R17);
  await post("9", "round nine\n");
  await post("15b", "round fifteen b\n");
  assert.ok((await call("/round")).body.endsWith(R17));
  assert.ok((await call("/round/15b")).body.endsWith("round fifteen b\n"));
  await post("18", R18);
  assert.ok((await call("/round")).body.endsWith(R18), "unicode is served byte for byte");
  const list = await call("/round?format=list");
  assert.deepEqual(list.body.rounds.map((x) => x.round), ["18", "17", "15b", "9"]);
});

test("bad input: round id, text, format, method", async () => {
  fresh();
  assert.equal((await post("abc", R17)).status, 400);
  assert.equal((await post("17", "   ")).status, 400);
  assert.equal((await post("17", "x".repeat(200001))).status, 413);
  assert.equal((await call("/round/abc")).status, 400);
  assert.equal((await call("/round?format=xml")).status, 400);
  assert.equal((await call("/api/round", { method: "PUT", headers: CURATOR })).status, 405);
  assert.equal(mem.__dump("team-rounds/").length, 0);
});

test("open-work format=round serves the same round; status is refused with it", async () => {
  fresh();
  await post("17", R17);
  const r = await call("/api/open-work?format=round&id=17");
  assert.equal(r.status, 200);
  assert.ok(r.body.endsWith(R17));
  assert.ok((await call("/api/open-work?format=round")).body.endsWith(R17));
  assert.equal((await call("/api/open-work?format=round&status=open")).status, 400);
  // A POST through open-work can never post a round.
  assert.equal((await call("/api/open-work?format=round", { method: "POST", body: { round: "18", text: R18 }, headers: CURATOR })).status, 405);
  assert.equal((await call("/round/18")).status, 404);
});

test("MCP: omnarai_open_work format 'round' returns the text and its code; refuses problem ids and status", async () => {
  fresh();
  await post("17", R17);
  const out = await mcp({ format: "round", id: "17" });
  assert.ok(out.text.endsWith(R17));
  assert.equal(out.structured.format, "round");
  assert.equal(out.structured.code, roundCode("17", R17));
  const newest = await mcp({ format: "round" });
  assert.equal(newest.structured.code, roundCode("17", R17));
  await assert.rejects(mcp({ format: "round", id: "OMN-WORK-1795552340807-e0ede0c4" }), (e) => e.input === true && /round number/.test(e.message));
  await assert.rejects(mcp({ format: "round", status: "open" }), (e) => e.input === true);
  await assert.rejects(mcp({ format: "round", id: "18" }), (e) => /not posted yet/.test(e.message));
});

test("orient carries a pointer to the newest round (never the text), and none when nothing is posted", async () => {
  fresh();
  const before = await call("/api/orient");
  assert.equal(before.status, 200);
  assert.equal(before.body.team_round, undefined);
  await post("17", R17);
  await post("17", R17b);
  const after = await call("/api/orient");
  const tr = after.body.team_round;
  assert.equal(tr.round, "17");
  assert.equal(tr.code, roundCode("17", R17b));
  assert.equal(tr.revisions, 2);
  assert.equal(tr.read, "/round/17");
  assert.deepEqual(tr.mcp, { tool: "omnarai_open_work", arguments: { format: "round", id: "17" } });
  assert.ok(!JSON.stringify(after.body).includes("Do the thing"), "the round text is not in orient");
});

test("postTeamRound directly: the stored record is complete and its pathname sorts by round", async () => {
  fresh();
  const out = await postTeamRound({ round: "17", text: R17 }, { nowMs: Date.UTC(2026, 11, 9, 19, 0, 0, 5) });
  assert.equal(out.posted_at, "2026-12-09T19:00:00.005Z");
  const [pathname] = mem.__dump("team-rounds/").map((x) => (typeof x === "string" ? x : x.pathname || x[0]));
  assert.match(String(pathname), /^team-rounds\/0017\/20261209T190000005Z-[0-9a-f]{8}\.json$/);
});
