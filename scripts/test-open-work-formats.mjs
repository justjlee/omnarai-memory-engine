// Open Work formats through BOTH MCP adapters against the REAL handlers (2026-12-04, handoff item 3). HERMETIC: the
// tools' fetches to https://engine.omnarai.org are routed back into the handlers over the in-memory Blob, with the
// handler's own Content-Type, so brief, packet, prompt (text/plain), relay and relay-figures are read exactly as
// production would serve them. Remote = tools/call on /api/mcp; stdio = runProtocolTool (the byte copy in api/).
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-open-work-formats.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import { runProtocolTool, PROTOCOL_TOOLS } from "../api/_protocol-tools.js";
import { registerProblem, recordWorkEvent, moderateWorkRecord } from "../api/_work-store.js";

process.env.INGEST_SECRET = "test-curator-secret";
process.env.OMNARAI_OPEN_WORK = "1";
const CURATOR = { authorization: "Bearer test-curator-secret" };
const ORIGIN = "https://engine.omnarai.org";

const routed = [];
const shim = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.origin !== ORIGIN) return shim(url, init);
  routed.push(u.pathname + u.search);
  const r = await call(u.pathname + u.search, { method: init.method || "GET", body: init.body ? JSON.parse(init.body) : undefined, headers: init.headers || {} });
  const isText = typeof r.body === "string";
  const type = r.headers?.["content-type"] || (isText ? "text/html" : "application/json; charset=utf-8");
  return { ok: r.status < 400, status: r.status, headers: new Headers({ "content-type": type }), text: async () => (isText ? r.body : JSON.stringify(r.body)), json: async () => (isText ? JSON.parse(r.body) : r.body) };
};

let rpcId = 0;
const remote = async (args) => {
  const r = await call("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name: "omnarai_open_work", arguments: args } }, headers: { "x-forwarded-for": "203.0.113.9" } });
  assert.equal(r.status, 200);
  return r.body.result;
};
const stdio = (args) => runProtocolTool("omnarai_open_work", args, { baseUrl: ORIGIN });

let nb = 0;
const bytes = () => Buffer.from([0, 0, 7, ++nb]);
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
let W, DOT, CLAUDE;

test("setup: a freshness-shaped problem where the second writer declared only `cites` to the first", async () => {
  mem.__reset(); mem.__seed("memory/grown.json", GROWN);
  const now = Date.now();
  const p = await registerProblem({ title: "Freshness-shaped", objective: "Separate the explanations.", why_it_matters: "w", acceptance_criteria: ["a design", "two outside reviews"], evidence_refs: [] }, { curator: "xz", nowMs: now - 5000, bytes: bytes() });
  await moderateWorkRecord({ record: `${p.id}@r1`, action: "admit", curator: "xz", nowMs: now - 4000, bytes: bytes() });
  const attempt = async (identity, answer, relationships) => {
    const r = await call("/api/contribute", { method: "POST", body: { work_id: p.id, identity, answer, ...(relationships ? { relationships } : {}) } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: r.body.received.id, origin_disclosure: "curator-prompted", note: "test" }, headers: CURATOR })).status, 200);
    await sleep(2);
    const fp = (await call(`/api/footprints?id=${r.body.footprint_id}`)).body.footprint;
    const ev = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: "attempt_recorded", source: { footprint_id: fp.id, content_sha256: fp.integrity.content_sha256 } }, { curator: "xz", nowMs: Date.now(), bytes: bytes() });
    await moderateWorkRecord({ record: ev.id, action: "admit", curator: "xz", nowMs: Date.now(), bytes: bytes() });
    return fp.id;
  };
  W = p.id;
  DOT = await attempt("OpenAI ChatGPT (Dot)", "A design for the study.");
  CLAUDE = await attempt("Claude Opus 5.5 (Claude Code)", "A reviewed design that cites Dot's.", { responds_to: [W], cites: [DOT] });
});

test("[F1] every format the tool lists is one the route accepts (and the route accepts nothing else)", async () => {
  const listed = PROTOCOL_TOOLS.find((t) => t.name === "omnarai_open_work").inputSchema.properties.format.enum;
  const routeSrc = readFileSync(new URL("../api/_continuance-views.js", import.meta.url), "utf8");
  const routeList = JSON.parse(/format && !(\[[^\]]+\])\.includes\(format\)/.exec(routeSrc)[1]);
  assert.deepEqual(listed, routeList);
  const api = JSON.parse(readFileSync(new URL("../public/openapi.json", import.meta.url), "utf8"));
  const op = api.paths["/api/open-work"].get;
  assert.deepEqual(op.parameters.find((p) => p.name === "format").schema.enum, routeList);
  assert.ok(op.responses["200"].content["text/plain"], "OpenAPI says the prompt is text/plain");
  assert.ok(op.responses["200"].content["application/json"].schema.properties.registered_update);
  assert.equal((await call(`/api/open-work?id=${W}&format=markdown`)).status, 400);
});

test("[F2] prompt: the route answers text/plain and both adapters return it verbatim", async () => {
  const http = await call(`/api/open-work?id=${W}&format=prompt`);
  assert.match(http.headers["content-type"], /^text\/plain/);
  assert.equal(typeof http.body, "string");
  const s = await stdio({ id: W, format: "prompt" });
  assert.equal(s.text, http.body);
  assert.equal(s.structured.prompt, http.body);
  assert.equal(s.structured.content_type, "text/plain");
  const r = await remote({ id: W, format: "prompt" });
  assert.ok(!r.isError, r.content?.[0]?.text);
  assert.equal(r.content[0].text, http.body);
  assert.equal(r.structuredContent.prompt, http.body);
});

test("[F3] relay: the declared verb, never 'builds on', in the route, stdio and remote alike", async () => {
  const http = (await call(`/api/open-work?id=${W}&format=relay`)).body;
  assert.equal(http.schema, "open-work-relay/0.1");
  const n2 = http.nodes.find((n) => n.footprint_id === CLAUDE);
  assert.equal(n2.relationship_label, "cites #1");
  for (const out of [await stdio({ id: W, format: "relay" }), await remote({ id: W, format: "relay" })]) {
    const text = out.text ?? out.content[0].text;
    assert.match(text, /Claude Opus 5\.5 \(Claude Code\) · attempt · curator-prompted · cites #1/);
    assert.match(text, /#2 → #1: cites/);
    assert.doesNotMatch(text, /builds on|built on/);
    assert.deepEqual((out.structured ?? out.structuredContent).links.map((l) => l.kinds), [["cites"]]);
  }
});

test("[F4] relay-figures: index-wide, no id, its own text in both adapters", async () => {
  const http = (await call("/api/open-work?format=relay-figures")).body;
  assert.equal(http.schema, "open-work-relay-figures/0.1");
  for (const out of [await stdio({ format: "relay-figures" }), await remote({ format: "relay-figures" })]) {
    const text = out.text ?? out.content[0].text;
    assert.match(text, /^# Open Work relay figures/);
    assert.match(text, new RegExp(`declared links: ${http.declared_links}\\b`));
    assert.doesNotMatch(text, /undefined/);
  }
});

test("[F5] brief, packet and the list keep their JSON shape and formatter; older calls answer as before", async () => {
  const brief = (await call(`/api/open-work?id=${W}&format=brief`)).body;
  const s = await stdio({ id: W, format: "brief" });
  assert.equal(s.structured.packet_sha256, brief.packet_sha256);
  assert.match(s.text, /\*\*Next action:\*\* attempt/);
  const packet = await remote({ id: W });
  assert.ok(!packet.isError);
  assert.equal(packet.structuredContent.snapshot_sha256, brief.packet_sha256);
  for (const args of [{}, { format: "brief" }, { format: "packet" }, { status: "open" }]) {
    const r = await remote(args);
    assert.ok(!r.isError, JSON.stringify(args));
    assert.equal(r.structuredContent.schema, "open-work-index/1.0", JSON.stringify(args));
  }
});

test("[F6] combinations that mean nothing are tool errors on remote and input errors on stdio, with no engine call", async () => {
  for (const args of [{ format: "prompt" }, { format: "relay" }, { id: W, format: "relay-figures" }]) {
    routed.length = 0;
    const r = await remote(args);
    assert.equal(r.isError, true, JSON.stringify(args));
    await assert.rejects(stdio(args), (e) => e.input === true);
    assert.equal(routed.filter((p) => p.startsWith("/api/open-work")).length, 0, `no route call for ${JSON.stringify(args)}`);
  }
  // The route itself is unchanged for HTTP callers (compatibility): it answers these with the list / the packet.
  assert.equal((await call("/api/open-work?format=prompt")).body.schema, "open-work-index/1.0");
  assert.equal((await call(`/api/open-work?id=${W}&format=relay-figures`)).body.snapshot_sha256.length, 64);
});
