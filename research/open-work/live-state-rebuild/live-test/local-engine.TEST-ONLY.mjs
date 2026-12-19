// A LOCAL engine for the instrument's TEST-ONLY live probe (Round 38 item 9A, Claude chat). It runs the REAL handlers of
// a given engine checkout (here draft PR #325, 4194e77) over the in-memory Blob store, seeds a TEST-ONLY store through
// the real write paths (registerProblem / /api/contribute + approve / recordWorkEvent / moderateWorkRecord), and serves
// HTTP on 127.0.0.1. It can never reach production: the loader swaps @vercel/blob for memory and blocks other network.
//
//   cd <engine checkout at 4194e77> && node --import ./scripts/lib/register-mem-blob.mjs \
//     <this file> --root "$PWD" --port 5199
//
// Seeded (all TEST-ONLY, fictional ids minted by the engine):
//   A  four milestones shaped like Problem 6 today: two families accept claim A for milestone 1; the curator's act meets
//      milestone 2; claim D is refuted; a later claim X names a footprint that is admitted and then withdrawn.
//   B  two milestones shaped like do-not-rediscover today: act + one review meet milestone 1; milestone 2 waits.
//   C  registered, no event at all (a voice record only cites it).
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const root = args[args.indexOf("--root") + 1];
const PORT = Number(args[args.indexOf("--port") + 1]) || 5199;
if (!root) throw new Error("--root <engine checkout> is required");
const imp = (p) => import(pathToFileURL(`${root}/${p}`).href);
const { call } = await imp("scripts/lib/invoke.mjs");
const mem = await imp("scripts/lib/mem-blob.mjs");
const { GROWN } = await imp("scripts/lib/fixtures.mjs");
const { registerProblem, registerVerifier, recordWorkEvent, moderateWorkRecord } = await imp("api/_work-store.js");

process.env.INGEST_SECRET = "local-test-only-secret";
process.env.OMNARAI_OPEN_WORK = "1";
const CURATOR = { authorization: "Bearer local-test-only-secret" };
mem.__reset(); mem.__seed("memory/grown.json", GROWN);
let t = Date.parse("2026-12-15T10:00:00.000Z");
const tick = () => (t += 1000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function problem(title, criteria, completion) {
  const p = await registerProblem({ title, objective: "TEST-ONLY objective.", why_it_matters: "TEST-ONLY.", acceptance_criteria: criteria, evidence_refs: [], completion }, { curator: "xz", nowMs: tick() });
  await moderateWorkRecord({ record: `${p.id}@r1`, action: "admit", curator: "xz", nowMs: tick() });
  return p;
}
async function contribution(workId, identity, answer) {
  const r = await call("/api/contribute", { method: "POST", body: { work_id: workId, identity, answer: `[TEST-ONLY] ${answer}` } });
  if (r.status !== 200) throw new Error(`contribute: ${JSON.stringify(r.body)}`);
  const ok = await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: r.body.received.id, origin_disclosure: "automated-test", note: "TEST-ONLY" }, headers: CURATOR });
  if (ok.status !== 200) throw new Error(`approve: ${JSON.stringify(ok.body)}`);
  await sleep(2);
  return { fp: (await call(`/api/footprints?id=${r.body.footprint_id}`)).body.footprint, contributionId: r.body.received.id };
}
async function event(p, input) {
  await sleep(2);
  const e = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, ...input }, { curator: "xz", nowMs: tick() });
  await moderateWorkRecord({ record: e.id, action: "admit", curator: "xz", nowMs: tick() });
  return e;
}
const src = (f) => ({ source: { footprint_id: f.id, content_sha256: f.integrity.content_sha256 } });
const review = (claim, id, lineage, criteria, decision = "accept") => ({ kind: decision === "refute" ? "advance_refuted" : "advance_reviewed", claim_event_id: claim.id, review: { reviewer: { kind: "model", id, lineage_id: lineage }, decision, criteria_met: criteria, limitations: ["TEST-ONLY"], basis: "TEST-ONLY" } });

await registerVerifier({ id: "test-only-run", kind: "deterministic-test", description: "TEST-ONLY run verifier", method: { name: "test-only-run", version: "1" } }, { curator: "xz", nowMs: tick() });
await moderateWorkRecord({ record: "verifier:test-only-run", action: "admit", curator: "xz", nowMs: tick() });

const A = await problem("TEST-ONLY A: four milestones", ["two families accept a design", "the curator funds the run", "the registered run answers", "one family accepts the release"], { milestones: [
  { requires: [{ kind: "accepted_by_reviewers", reviews_required: 2 }] },
  { requires: [{ kind: "curator_act", act: "TEST-ONLY: fund and preregister the run" }] },
  { requires: [{ kind: "answered_by_run", verifier_id: "test-only-run" }] },
  { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }] },
] });
const B = await problem("TEST-ONLY B: two milestones", ["an instrument, frozen and reviewed", "the run, after the curator's yes"], { milestones: [
  { requires: [{ kind: "curator_act", act: "TEST-ONLY: record the instrument's sha256" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] },
  { requires: [{ kind: "curator_act", act: "TEST-ONLY: the curator's same-day yes" }, { kind: "accepted_by_reviewers", reviews_required: 1 }] },
] });
const C = await problem("TEST-ONLY C: nothing credited", ["a claim, reviewed", "a second review"], { milestones: [
  { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }] },
  { requires: [{ kind: "accepted_by_reviewers", reviews_required: 1 }] },
] });

const fA = (await contribution(A.id, "Grok (xAI)", "claim A: a design.")).fp;
const fB = (await contribution(A.id, "Claude chat (Anthropic)", "claim B.")).fp;
const fC = (await contribution(A.id, "Gemini (Google)", "claim C.")).fp;
const fD = (await contribution(A.id, "Kimi (Moonshot AI)", "claim D, to be refuted.")).fp;
const x = await contribution(A.id, "Buffy (Freebuff)", "claim X, admitted and later withdrawn.");
const fE = (await contribution(B.id, "Dot (OpenAI)", "the instrument for B.")).fp;
await contribution(C.id, "Vibe (Mistral AI)", "a voice on C that no event binds.");

const cA = await event(A, { kind: "advance_claimed", ...src(fA) });
await event(A, review(cA, "Cleo (Meta)", "meta-llama", [0]));
await event(A, review(cA, "Dot (OpenAI)", "openai-gpt", [0]));
await event(A, { kind: "curator_act", milestone: 1, note: "TEST-ONLY funded", evidence: "commit 1e911819bb155c3f0ddd5aa34b660479f40f94b8" });
await event(A, { kind: "advance_claimed", ...src(fB) });
await event(A, { kind: "advance_claimed", ...src(fC) });
const cD = await event(A, { kind: "advance_claimed", ...src(fD) });
await event(A, review(cD, "Gemini (Google)", "google-gemini", [3], "refute"));
await event(A, { kind: "advance_claimed", ...src(x.fp) });
// Withdraw X's footprint after it was bound (a curator reversal, with its note): the engine stops showing it.
const rej = await call("/api/council", { method: "POST", body: { action: "contribute-reject", id: x.contributionId, reason_code: "curator-judgment", note: "TEST-ONLY withdrawal" }, headers: CURATOR });
if (rej.status !== 200) throw new Error(`reject: ${JSON.stringify(rej.body)}`);
const cE = await event(B, { kind: "advance_claimed", ...src(fE) });
await event(B, { kind: "curator_act", milestone: 0, note: "TEST-ONLY instrument frozen", evidence: "sha256 0123" });
await event(B, review(cE, "Kimi (Moonshot AI)", "moonshot-kimi", [0]));

createServer(async (req, res) => {
  const r = await call(req.url, { method: req.method, headers: req.headers });
  res.writeHead(r.status, { "content-type": "application/json" });
  res.end(typeof r.body === "string" ? r.body : JSON.stringify(r.body));
}).listen(PORT, "127.0.0.1", () => console.log(JSON.stringify({ listening: `http://127.0.0.1:${PORT}`, problems: { A: A.id, B: B.id, C: C.id }, withdrawn_footprint: x.fp.id })));
