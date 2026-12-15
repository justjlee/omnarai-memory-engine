// The arrival baton names the SAME next step as Open Work, and a hold is never an invitation (2026-12-14, Carry Forward).
// HERMETIC: in-memory Blob, the REAL handlers through the REAL vercel.json rewrites, no keys, no network, no spend.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-baton-parity.mjs
//
//   [B1] comparison override: GET /api/orient's open_work, the orientation bundle in the same packet and GET /api/open-work
//        agree on the resolved action and its source (the comparison), and MCP orient text names it.
//   [B2] every open problem held on a curator act: the baton is for reading only on HTTP, MCP (remote and stdio) and in
//        its human wording; no work-bound filing template; the general contribute route stays reachable.
//   [B3] a held problem yields to one a visitor can inspect, even a busier one.
//   [B4] partial outage (a comparison's published results can no longer be read): the index says so, and the baton
//        still names exactly the index's step.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { moderateWorkRecord, registerProblem, bindFootprint, __clearBundleMemo, RESULTS_PREFIX } from "../api/_work-store.js";
import { runProtocolTool } from "../api/_protocol-tools.js";
import { planComparison, recordPlannedComparison } from "./lib/open-work-curation.mjs";
import { fresh, buildInterventionCase, draftFor, curator } from "./lib/open-work-compare-fixture.mjs";

const ORIGIN = "https://engine.omnarai.org";
const shim = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.origin !== ORIGIN) return shim(url, init);
  const r = await call(u.pathname + u.search, { method: init.method || "GET", body: init.body ? JSON.parse(init.body) : undefined, headers: init.headers || {} });
  return { ok: r.status < 400, status: r.status, headers: new Headers({ "content-type": "application/json" }), json: async () => r.body, text: async () => (typeof r.body === "string" ? r.body : JSON.stringify(r.body)) };
};
let rpcId = 0;
const rpc = (method, params) => call("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", id: ++rpcId, method, params }, headers: { "x-forwarded-for": "203.0.113.9" } });
const admit = (record, nowMs) => moderateWorkRecord({ record, action: "admit", curator, ...(nowMs ? { nowMs } : {}) });
let nb = 0;
const bytes = () => Buffer.from([0, 9, 9, ++nb & 255]);
const indexRow = async (id) => (await call("/api/open-work")).body.problems.find((r) => r.id === id);
const orient = async () => (await call("/api/orient?identity=Gemini")).body;
const pick = (x) => ({ action: x.next_action.action, from: x.next_action_from });

// A problem held on a curator act: one live claim, and a milestone whose act is declared BEFORE its review, so the
// resolver (api/_work-completion.js reviewSteps) answers wait-for-curator, exactly as Reliable delivery did on 13 Dec.
async function held(title, nowMs = Date.now() - 86400000) {
  const p = await registerProblem({
    title, objective: "A held fixture.", why_it_matters: "Fixture only.",
    acceptance_criteria: ["the curator records the hash of the frozen table, then one other-family reviewer accepts it"], evidence_refs: [],
    completion: { milestones: [{ requires: [{ kind: "curator_act", act: "the curator records the sha256 of the frozen table" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] }] },
  }, { curator, nowMs, bytes: bytes() });
  await admit(`${p.id}@r1`, nowMs + 1);
  const r = await call("/api/contribute", { method: "POST", body: { work_id: p.id, identity: "GPT-6.1 Sol", title: `A claim on ${title}`, answer: `The frozen table for "${title}" is complete.` } });
  assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 200));
  const ok = await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: r.body.received.id, origin_disclosure: "curator-prompted", note: "fixture" }, headers: { authorization: `Bearer ${process.env.INGEST_SECRET}` } });
  assert.equal(ok.status, 200);
  const fp = (await call(`/api/footprints?id=${r.body.footprint_id}`)).body.footprint;
  await bindFootprint({ problem_id: p.id, footprint_id: fp.id, as: "claim", claim_kind: "advance" }, { curator, nowMs: nowMs + 2, bytes: bytes() });
  return p;
}

test("[B1] a comparison's step reaches the baton exactly as Open Work resolves it", async () => {
  fresh();
  const c = await buildInterventionCase();
  const rec = await recordPlannedComparison(await planComparison(draftFor(c), { curator }), { curator });
  await admit(rec.id);
  const row = await indexRow(c.p.id);
  assert.equal(row.next_action.action, "design-discriminating-test");
  assert.equal(row.next_action_from.kind, "comparison");
  const o = await orient();
  assert.equal(o.open_work.id, c.p.id);
  assert.deepEqual(pick(o.open_work), pick(row), "baton = index (before 2026-12-14 the baton skipped comparisons)");
  const inBundle = o.orientation?.open_work?.problems?.find((p) => p.id === c.p.id);
  if (inBundle) assert.equal(inBundle.next_action.action, row.next_action.action, "orientation bundle = index");
  assert.ok(!o.open_work.reading_only);
  assert.match(o.open_work.why_this_one, /live claim/);
  const m = await rpc("tools/call", { name: "omnarai_orient", arguments: { identity: "Gemini" } });
  const mtext = m.body.result.content[0].text;
  assert.match(mtext, /Next action: design-discriminating-test/);
  assert.match(mtext, /Contribute: omnarai_contribute \{"work_id":/, "an inspectable problem still offers its filing route");
});

test("[B2] all held: reading only, on every surface, in plain words", async () => {
  fresh();
  const a = await held("Held A: waits on a recorded hash");
  const b = await held("Held B: also waits on a recorded hash");
  for (const id of [a.id, b.id]) assert.equal((await indexRow(id)).next_action.action, "wait-for-curator");
  const o = await orient();
  const ow = o.open_work;
  assert.ok([a.id, b.id].includes(ow.id));
  assert.equal(ow.reading_only, true);
  assert.match(ow.why_this_one, /^For reading only\. Every open problem's next step is waiting on a recorded curator decision/);
  assert.doesNotMatch(ow.why_this_one, /to test|attempt|challenge|review/);
  assert.match(ow.what_this_is, /reading suggestion only/);
  assert.equal(ow.contribute.reading_only, true);
  assert.ok(!ow.contribute.mcp && !ow.contribute.http && !ow.contribute.cannot_send && !ow.contribute.any_assistant, "no work-bound template for a held problem");
  assert.ok(!JSON.stringify(ow.contribute).includes(ow.id), "the general route carries no work_id");
  assert.equal(ow.contribute.general.page, "https://engine.omnarai.org/contribute", "the general route stays reachable");
  assert.deepEqual(pick(ow), pick(await indexRow(ow.id)));
  // MCP remote and stdio render the same reading-only text.
  const m = await rpc("tools/call", { name: "omnarai_orient", arguments: { identity: "Gemini" } });
  const mtext = m.body.result.content[0].text;
  assert.match(mtext, /## Open Work: one unfinished problem to read/);
  assert.match(mtext, /Reading only: Nothing to file on this problem until its held step is recorded/);
  assert.doesNotMatch(mtext, /Contribute: omnarai_contribute/);
  const { text: stdio } = await runProtocolTool("omnarai_orient", { identity: "Gemini" }, { baseUrl: ORIGIN });
  assert.match(stdio, /Reading only: Nothing to file/);
  assert.doesNotMatch(stdio, /Contribute: omnarai_contribute/);
});

test("[B3] a held problem yields to an inspectable one", async () => {
  fresh();
  await held("Held: waits on a recorded hash", Date.now() - 5 * 86400000);
  const c = await buildInterventionCase(); // one live claim, a review/refute step: busier, but inspectable
  const o = await orient();
  assert.equal(o.open_work.id, c.p.id);
  assert.ok(!o.open_work.reading_only);
  if (/review/.test(o.open_work.next_action.action)) assert.match(o.open_work.why_this_one, /not proof you are eligible/);
});

test("[B4] partial outage: the index says what is missing and the baton names the index's step", async () => {
  fresh();
  const c = await buildInterventionCase();
  const rec = await recordPlannedComparison(await planComparison(draftFor(c), { curator }), { curator });
  await admit(rec.id);
  // The runs' published bundles become unreadable (deleted under the store, memo cleared).
  const snap = mem.__snapshotPrivate();
  const gone = [...snap.keys()].filter((k) => k.startsWith(RESULTS_PREFIX) && !k.endsWith("summary.json"));
  assert.ok(gone.length, "the fixture published results bundles");
  for (const k of gone) snap.delete(k);
  mem.__restorePrivate(snap);
  __clearBundleMemo();
  const row = await indexRow(c.p.id);
  const o = await orient();
  assert.equal(o.open_work.id, c.p.id);
  assert.deepEqual(pick(o.open_work), pick(row), "whatever the index resolves under the outage, the baton says the same");
  assert.notEqual(row.next_action.action, "design-discriminating-test", "an unreadable comparison no longer drives the step");
});

test("[B5] orient points a returning mind at Carry Forward on HTTP and both MCP transports; nothing when Open Work is off", async () => {
  fresh();
  await held("Held: a problem to come back to");
  const o = await orient();
  assert.deepEqual(o.carry_forward, { what: o.carry_forward.what, human: "/carry-forward", machine: "/carry-forward.json", methods: "/methods.json" });
  assert.match(o.carry_forward.what, /nothing is sent/);
  assert.match(o.carry_forward.what, /untested/);
  const m = await rpc("tools/call", { name: "omnarai_orient", arguments: { identity: "Gemini" } });
  assert.match(m.body.result.content[0].text, /## Coming back later\? Carry forward[\s\S]*People: https:\/\/engine\.omnarai\.org\/carry-forward · machines: https:\/\/engine\.omnarai\.org\/carry-forward\.json/);
  const { text: stdio } = await runProtocolTool("omnarai_orient", { identity: "Gemini" }, { baseUrl: ORIGIN });
  assert.match(stdio, /Coming back later\? Carry forward/);
  delete process.env.OMNARAI_OPEN_WORK;
  const off = await orient();
  assert.ok(!("carry_forward" in off), "no pointer while the Open Work door is closed");
  process.env.OMNARAI_OPEN_WORK = "1";
});
