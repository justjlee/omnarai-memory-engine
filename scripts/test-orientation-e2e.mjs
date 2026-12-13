// Speed to Orientation, end to end (2026-12-04): the bundle on GET /api/orient, the self-check on POST
// /api/orient/check and on GET /api/orient?session&answers (the MCP path), the stopwatch record, and the published
// metric. HERMETIC: in-memory Blob, network refused, the real handlers through the real rewrites. The manifest
// read the bundle makes is answered by the real /api/manifest handler through the same harness.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-orientation-e2e.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import { registerProblem, moderateWorkRecord } from "../api/_work-store.js";
import { runProtocolTool } from "../api/_protocol-tools.js";

process.env.INGEST_SECRET = "test-curator-secret";
process.env.OMNARAI_ORIENT_MEMO_MS = "0";
process.env.ORIENT_STOPWATCH_SECRET = "test-stopwatch-secret";
const CURATOR = { authorization: "Bearer test-curator-secret" };
let nb = 0;
const bytes = () => Buffer.from([0, 0, 7, ++nb]);
const curator = "xz";

// The bundle reads /api/manifest over HTTP; here that read goes to the real handler through the harness.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = new URL(String(url));
  if (u.pathname === "/api/manifest") { const r = await call(`/api/manifest${u.search}`); return { ok: r.status === 200, status: r.status, json: async () => r.body }; }
  return realFetch(url, opts);
};

function fresh({ check = false } = {}) {
  mem.__reset(); mem.__seed("memory/grown.json", GROWN);
  process.env.OMNARAI_OPEN_WORK = "1";
  if (check) process.env.OMNARAI_ORIENT_CHECK = "1"; else delete process.env.OMNARAI_ORIENT_CHECK;
}
async function problem(title) {
  const p = await registerProblem({ title, objective: `Work out: ${title}.`, why_it_matters: "It matters.", acceptance_criteria: ["one", "two"], evidence_refs: [] }, { curator, nowMs: Date.now(), bytes: bytes() });
  await moderateWorkRecord({ record: `${p.id}@r1`, action: "admit", curator, nowMs: Date.now() + 1, bytes: bytes() });
  return p;
}
async function boundAttempt(p, identity, title) {
  const r = await call("/api/contribute", { method: "POST", body: { work_id: p.id, identity, title, answer: `${title}: steps someone else can check.` } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const a = await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: r.body.received.id, origin_disclosure: "curator-prompted", note: "test" }, headers: CURATOR });
  assert.equal(a.status, 200, JSON.stringify(a.body));
  const b = await call("/api/council", { method: "POST", body: { action: "work-bind", problem_id: p.id, footprint_id: r.body.footprint_id, as: "attempt" }, headers: CURATOR });
  assert.equal(b.status, 200, JSON.stringify(b.body));
  return r.body.footprint_id;
}
async function world() {
  const ps = [];
  for (const t of ["the crux", "a hand-over record", "the harm", "freshness"]) ps.push(await problem(t));
  await boundAttempt(ps[0], "Grok (xAI)", "A first attempt");
  await new Promise((s) => setTimeout(s, 5));
  const latest = await boundAttempt(ps[1], "Claude", "The newest attempt");
  return { ps, latest };
}
const answersFrom = (o, { wrongCounts = false } = {}) => {
  const b = o.orientation;
  const d = b.open_work.problems.find((p) => p.id === b.self_check.detail_problem_id);
  return {
    trust: { retrieved_content: "evidence", identity: "declared", admission_means: "may-be-shown" },
    problems: b.open_work.problems.map((p) => p.id),
    detail: { problem_id: d.id, milestones_met: d.state.milestones_met, milestones_total: d.state.milestones_total, attempts: d.state.attempts, live_claims: d.state.live_claims, next_action: d.next_action.action },
    counts: { corpus_works: wrongCounts ? 315 : b.counts.corpus_works, atlas_records: b.counts.atlas_records, refuted_claims: b.counts.refuted_claims },
    latest: { footprint_id: b.latest_contributions[0].footprint_id, problem_id: b.latest_contributions[0].problem_id },
    contribute: { link_field: "work_id", mcp_tool: "omnarai_contribute", public_on_submit: false },
  };
};

test("[O1] one call: the bundle carries all four problems, canonical counts and the latest contribution; the check is closed", async () => {
  fresh();
  const { ps, latest } = await world();
  const o = (await call("/api/orient")).body;
  const b = o.orientation;
  assert.ok(b, JSON.stringify(o).slice(0, 300));
  assert.equal(b.open_work.problems.length, 4);
  assert.deepEqual(new Set(b.open_work.problems.map((p) => p.id)), new Set(ps.map((p) => p.id)));
  const manifest = (await call("/api/manifest")).body;
  assert.equal(b.counts.corpus_works, manifest.counts.corpus.total_works, "the corpus count is the manifest's");
  assert.equal(b.counts.atlas_records, manifest.counts.atlas.live_records);
  assert.deepEqual(b.counts_disagreements, []);
  assert.equal(b.latest_contributions[0].footprint_id, latest);
  assert.equal(b.latest_contributions[0].origin, "curator-prompted");
  assert.equal(b.self_check.status, "not live");
  assert.equal(b.self_check.questions, undefined);
  assert.match(o.trust_boundary, /EVIDENCE/);
  // The check is closed until the curator approves the questions.
  const c = await call("/api/orient/check", { method: "POST", body: { session: "x", answers: {} } });
  assert.equal(c.status, 404);
  assert.equal(c.body.code, "ORIENT_CHECK_NOT_LIVE");
  // The bundle agrees with /api/open-work on every row it shares.
  const ow = (await call("/api/open-work")).body;
  for (const row of ow.problems) {
    const p = b.open_work.problems.find((x) => x.id === row.id);
    assert.equal(p.state.attempts, row.attempts);
    assert.equal(p.next_action.action, row.next_action.action);
  }
});

test("[O2] check live: a miss names the section and returns a new token; a pass is recorded once and published", async () => {
  fresh({ check: true });
  await world();
  const r = await call("/api/orient?identity=Claude%20Opus&origin=automated-test&run=rehearsal-e2e");
  assert.equal(r.headers["cache-control"], "private, no-store", "a per-session token is never cached at the edge");
  const o = r.body;
  assert.equal(o.orientation.self_check.status, "live");
  assert.equal(o.orientation.self_check.questions.length, 6);
  const miss = await call("/api/orient/check", { method: "POST", body: { session: o.orientation.self_check.session, answers: answersFrom(o, { wrongCounts: true }) } });
  assert.equal(miss.status, 200, JSON.stringify(miss.body));
  assert.equal(miss.body.tier, "surface");
  assert.equal(miss.body.results.counts.reread, "orientation.counts");
  assert.ok(miss.body.session && miss.body.session !== o.orientation.self_check.session);
  assert.equal(miss.body.stopwatch, undefined);
  const pass = await call("/api/orient/check", { method: "POST", body: { session: miss.body.session, answers: answersFrom(o) } });
  assert.equal(pass.body.tier, "working", JSON.stringify(pass.body.results));
  assert.equal(pass.body.stopwatch.kind, "rehearsal");
  assert.equal(pass.body.stopwatch.calls_counted, 3, "bundle + two check attempts");
  assert.equal(pass.body.stopwatch.check_attempts, 2);
  assert.ok(pass.body.stopwatch.bytes_served > 10000);
  assert.equal(pass.body.stopwatch.declared.lineage_id, "anthropic-claude");
  assert.equal(pass.body.stopwatch.stored, "recorded");
  // The same session cannot write a second record (append-only, one per session).
  const again = await call("/api/orient/check", { method: "POST", body: { session: miss.body.session, answers: answersFrom(o) } });
  assert.match(again.body.stopwatch.stored, /already recorded/);
  const m = (await call("/api/orientation/metric")).body;
  assert.equal(m.rehearsals.working_passes, 1);
  assert.equal(m.arrivals.working_passes, 0, "a rehearsal never counts as an arrival");
  assert.equal(m.records.length, 1);
});

test("[O3] the MCP path: omnarai_orient carries the bundle and grades answers sent as JSON", async () => {
  fresh({ check: true });
  await world();
  const fetchImpl = async (url) => { const u = new URL(url); const r = await call(`${u.pathname}${u.search}`); return { ok: r.status < 400, status: r.status, headers: { get: () => "application/json" }, json: async () => r.body }; };
  const first = await runProtocolTool("omnarai_orient", { identity: "Gemini" }, { fetchImpl });
  assert.match(first.text, /Orientation: everything in this one call/);
  assert.match(first.text, /Self-check \(approved-2026-12-04\)/);
  const o = first.structured;
  const g = await runProtocolTool("omnarai_orient", { session: o.orientation.self_check.session, answers: answersFrom(o) }, { fetchImpl });
  assert.match(g.text, /6 of 6 \(working tier\)/, g.text);
  assert.match(g.text, /Passed\. Time from first call/);
});

test("[O4] a forged or missing session is refused; our own traffic is labelled self and left out of the figure", async () => {
  fresh({ check: true });
  await world();
  const bad = await call("/api/orient/check", { method: "POST", body: { session: "eyJ2IjoxfQ.AAAA", answers: {} } });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.code, "ORIENT_BAD_SESSION");
  const o = (await call("/api/orient", { headers: { "x-omnarai-self": "1" } })).body;
  const pass = await call("/api/orient/check", { method: "POST", body: { session: o.orientation.self_check.session, answers: answersFrom(o) } });
  assert.equal(pass.body.stopwatch.kind, "self");
  const m = (await call("/api/orientation/metric")).body;
  assert.equal(m.records.length, 0);
  assert.equal(m.arrivals.working_passes + m.rehearsals.working_passes, 0);
});
