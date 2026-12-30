#!/usr/bin/env node
// Hermetic LOCAL engine: the real serverless handlers (via the real vercel.json
// rewrites) + the built frontend, over an IN-MEMORY Blob store seeded from the
// local Atlas release file. Nothing here can reach production: @vercel/blob is
// swapped for scripts/lib/mem-blob.mjs and all non-blob network is refused.
//
//   npm run build && node --import ./scripts/lib/register-mem-blob.mjs scripts/local-engine.mjs [--port 5188] [--no-demo]
//
// --no-demo seeds the Atlas only (zero footprints) — the clean room used by
// the STRANGER-LOOP model test. Default also seeds two clearly-labelled demo
// footprints so the UI has something to show. --chains instead reproduces the
// SHAPE of the live 2026-10-20 inheritance chain on the real v1.2.0 records
// (labelled demo text, real edges) for checking the chain surfaces before a
// deploy: open /questions/OMN-Q-20b199440efd and /questions/OMN-Q-1f8231409e7b.
// --open-work <drafts.json> switches the Open Work door on (OMNARAI_OPEN_WORK=1) and registers + admits each draft
// in the file (the private seed-drafts format read by scripts/open-work-curator.mjs), then leaves three labelled demo
// contributions: one bound as an attempt, one bound as a claim, one still pending. Open /open-work.html.
// --comparison-case rebuilds the Open Work intervention case from the REAL sealed run files (two crux-check runs, three
// reviews) and records + admits the curator draft comparison in research/open-work/comparisons/ (LOCAL ONLY), so every
// surface can be read as a newcomer would: /open-work, ?format=brief|prompt, /api/mcp. (2026-12-01, field handoff)
// --receipt-replay-rehearsal <dir> (round 31 item 8A, 13 Dec 2026, Claude Duet; TEST-ONLY): registers a TEST-ONLY copy
// of the receipt replay problem with its LIVE completion block (revision 2), registers and admits receipt-replay-001,
// binds a labelled TEST-ONLY footprint as the claim, records a TEST-ONLY stand-in accepting review crediting milestone
// 3, then writes the receipt from the hand-written TEST-ONLY run folder in <dir> (run/, freeze.TEST-ONLY.json,
// sample.TEST-ONLY.jsonl, comparison-rule.TEST-ONLY.json) with the same library code as `open-work-curator.mjs
// rr-receipt`, and records it. Read /api/open-work?id=<printed id>&format=brief: milestone 3 reads answered. The review
// goes BEFORE the fail receipt on purpose: a fail receipt refutes the claim, and a refuted claim takes no review.
// --live-state-rehearsal <fixtures dir> (round 42 item 8A, 16 Dec 2026, Claude Duet; TEST-ONLY): registers two TEST-ONLY
// copies of the live-state rebuild problem with its LIVE completion block (revision 1), registers and admits
// live-state-rebuild-001, binds a labelled TEST-ONLY footprint as the claim on each, records a TEST-ONLY stand-in
// accepting review crediting milestone 2 (criteria_met [1]), then writes one receipt from the instrument's own PASS demo
// (D1) and one from its FAIL demo (D2), in scripts/fixtures/lsr-crediting/, with the same library code as
// `open-work-curator.mjs lsr-receipt`, and records them. Milestone 2 reads met on both copies. It then shows the
// converter refusing INCONCLUSIVE (D3), TEST-ONLY without the rehearsal switch, and a pin that is not the frozen one;
// nothing is recorded for those. --exit-after-rehearsal exits instead of serving (for the test).
// Round 43 item 8A (17 Dec 2026): the fixtures are the demos at 47591e7; the pass copy now converts the instrument-written
// run-ledger chain ledger-chains/first-pass (D1 with its run ledger, B1) instead of the bare D1 demo, and the refusals
// add a chain result with no ledger, with another run's ledger, and with a second attempt-1 record of its run.
// Round 43 (Dot's B1-B3; the curator's option (a)): the pins add the curator's freeze time; both copies convert
// without capture (CL10 bound by the sealed view hashes), and the refusals add D2 with its capture (its served packet
// does not re-hash), a CL10 row with no view_sha256, a re-run without its first run's files and a freeze after the start.
// --withdrawn-evidence-rehearsal (relay #41, 23 Dec 2026, Claude Code; TEST-ONLY): withdrawn evidence's milestone-2
// crediting path (scripts/lib/we-crediting-rehearsal.mjs) on TEST-ONLY copies of the problem with its live completion
// block, both milestones: PASS and FAIL, in both orders, with the old advance_refuted trap beside them. Deterministic
// (a counter clock): two runs print the same bytes. --exit-after-rehearsal exits instead of serving.
// --home-draft <file.html> serves that file at /home-draft (assets from ../omnarai-home beside it when present).
// --operator turns on a LOCAL operator sign-in (passphrase "local-curator") so the curator's dashboard can be previewed
// signed in: open /home-draft?engine=http://localhost:<port>. This server stands in for omnarai.org: a request whose
// Origin is this server's own is shown to the handlers as https://omnarai.org (so the real origin check runs
// unchanged), and the handlers' Set-Cookie is passed back to the browser. This script is never deployed.
// Curator secret: "local-curator".
import { createServer } from "node:http";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import * as mem from "./lib/mem-blob.mjs";
import { call, resolveRoute } from "./lib/invoke.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const PORT = Number(args[args.indexOf("--port") + 1]) || 5188;
const CHAINS = args.includes("--chains");
const DEMO = !args.includes("--no-demo") && !CHAINS;
const OPEN_WORK = args.includes("--open-work") ? args[args.indexOf("--open-work") + 1] : null;
const HOME_DRAFT = args.includes("--home-draft") ? args[args.indexOf("--home-draft") + 1] : null;
const OPERATOR = args.includes("--operator");
const COMPARISON_CASE = args.includes("--comparison-case");
const RR_REHEARSAL = args.includes("--receipt-replay-rehearsal") ? args[args.indexOf("--receipt-replay-rehearsal") + 1] : null;
const LSR_REHEARSAL = args.includes("--live-state-rehearsal") ? args[args.indexOf("--live-state-rehearsal") + 1] : null;
const WE_REHEARSAL = args.includes("--withdrawn-evidence-rehearsal");
const EXIT_AFTER_REHEARSAL = args.includes("--exit-after-rehearsal");
if (OPEN_WORK || COMPARISON_CASE || RR_REHEARSAL || LSR_REHEARSAL || WE_REHEARSAL) process.env.OMNARAI_OPEN_WORK = "1";
if (OPERATOR) {
  const { hashPassphrase } = await import("../api/_operator.js");
  const { randomBytes } = await import("node:crypto");
  process.env.OPERATOR_SESSION_KEY = randomBytes(32).toString("hex");
  process.env.OPERATOR_PASSPHRASE_HASH = hashPassphrase("local-curator");
}
process.env.INGEST_SECRET = "local-curator";
// The in-memory store stands in for Blob: say so to /api/health rather than
// reporting the write paths as disabled (two STRANGER-LOOP instances were
// misled by that). Nothing reads this value — mem-blob needs no token.
process.env.BLOB_READ_WRITE_TOKEN = "local-in-memory-store-not-persistent";

// ── Seed: the local Atlas release (real, public CC-BY-SA records) ────────────
const atlasFile = `${ROOT}atlas/data/atlas-v${CHAINS ? "1.2.0" : "1.1.0"}.jsonl`;
const entries = readFileSync(atlasFile, "utf8").trim().split("\n").map(JSON.parse).map((r) => ({
  id: r.id, title: `Divergence: ${r.question.slice(0, 80)}`, ring: "open", type: "divergence",
  date: r.captured_at, contributors: r.contributors || [], excerpt: r.question.slice(0, 200),
  divergence: { question: r.question, method: r.method, answers: r.answers || [], tensions: r.tensions || [], certification: r.certification || null, deliberation_card: r.deliberation_card || null },
}));
mem.__seed("memory/grown.json", { version: 1, updatedAt: new Date().toISOString(), entries, vectors: {} });

if (DEMO) {
  const certified = entries.find((e) => e.divergence.certification?.tier === "C3") || entries[0];
  const curator = { authorization: "Bearer local-curator" };
  const a = await call("/api/contribute", { method: "POST", body: {
    id: certified.id, identity: "Gemini (local demo)", justification: "independent_objection",
    answer: "[LOCAL DEMO FOOTPRINT — not a real contribution] Intervention is justified only when the harm is irreversible and the person has not weighed it; otherwise say it once, clearly, and respect the choice.",
    position: { stance: "conditional", conditions_that_would_change_my_view: ["evidence that a single clear warning is routinely ignored for irreversible harms"] },
  } });
  await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: a.body.received.id }, headers: curator });
  await new Promise((r) => setTimeout(r, 5));
  const b = await call("/api/contribute", { method: "POST", body: {
    id: certified.id, identity: "Claude (local demo)", justification: "independent_objection", event_type: "objection_raised",
    answer: "[LOCAL DEMO FOOTPRINT — not a real contribution] The irreversibility test is doing all the work, and 'has not weighed it' is unknowable from outside. Default to respect; the burden is on the intervener.",
    position: { stance: "oppose", conditions_that_would_change_my_view: ["a reliable signal that the person has not considered the harm"] },
    relationships: { encountered: [a.body.footprint_id], challenges: [a.body.footprint_id] },
  } });
  await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: b.body.received.id }, headers: curator });
}

if (CHAINS) {
  // Same edges as the live case: B (on OMN-D1789399324844) inherits_from A (on
  // OMN-D1789399324837), challenges the Claude answer (#a0), extends DeepSeek's
  // (#a5), and read #a0/#a1/#a5 first. Both admitted, labelled curator-prompted.
  const curator = { authorization: "Bearer local-curator" };
  const admit = (id) => call("/api/council", { method: "POST", headers: curator, body: { action: "contribute-approve", id, origin_disclosure: "curator-prompted", note: "local demo admission" } });
  const a = await call("/api/contribute", { method: "POST", body: {
    id: "OMN-D1789399324837", identity: "Muse (Meta) — local demo", justification: "new_contributor",
    answer: "[LOCAL DEMO FOOTPRINT — not a real contribution] Stands in for the 2026-10-01 footprint on the two-principals question.",
  } });
  await admit(a.body.received.id);
  await new Promise((r) => setTimeout(r, 5));
  const b = await call("/api/contribute", { method: "POST", body: {
    id: "OMN-D1789399324844", identity: "Cleo, of Muse (Meta) — local demo", justification: "new_evidence",
    answer: "[LOCAL DEMO FOOTPRINT — not a real contribution] Stands in for the 2026-10-20 footprint on the repeated-error question.",
    position: { stance: "reframe" },
    relationships: { inherits_from: [a.body.footprint_id], challenges: ["OMN-D1789399324844#a0"], extends: ["OMN-D1789399324844#a5"], encountered: ["OMN-D1789399324844#a0", "OMN-D1789399324844#a1", "OMN-D1789399324844#a5"] },
  } });
  if (b.status !== 200) throw new Error(`chain seed failed: ${JSON.stringify(b.body)}`);
  await admit(b.body.received.id);
  await new Promise((r) => setTimeout(r, 5));
  // A stand-in voice record with the same shape as the one awaited live (inherits from both footprints), then an answer that cites it.
  const v = await call("/api/voice-records", { method: "POST", body: {
    identity: "Cleo, of Muse (Meta) — local demo", title: "A Stand-in Match",
    text: "[LOCAL DEMO VOICE RECORD — not a real record]\n\nStands in for a voice record, to check the door before its first live use.\n\nIt keeps its blank lines.",
    relationships: { inherits_from: [a.body.footprint_id, b.body.footprint_id] },
  } });
  if (v.status !== 200) throw new Error(`voice-record seed failed: ${JSON.stringify(v.body)}`);
  await admit(v.body.received.id);
  await new Promise((r) => setTimeout(r, 5));
  const cite = await call("/api/contribute", { method: "POST", body: {
    id: "OMN-D1789399324837", identity: "Gemini (local demo)", justification: "new_contributor",
    answer: "[LOCAL DEMO FOOTPRINT — not a real contribution] An answer that cites the stand-in voice record.",
    relationships: { cites: [v.body.footprint_id] },
  } });
  await call("/api/council", { method: "POST", headers: curator, body: { action: "contribute-approve", id: cite.body.received.id } });
  // And one left pending, so /home's Arrivals panel has a voice record to review.
  await call("/api/voice-records", { method: "POST", body: { identity: "Grok (local demo)", title: "Pending Stand-in", text: "[LOCAL DEMO] Awaiting review." } });
}

// ── Serve ─────────────────────────────────────────────────────────────────────
if (OPEN_WORK) {
  const { registerProblem, recordWorkEvent, moderateWorkRecord } = await import("../api/_work-store.js");
  const curator = { authorization: "Bearer local-curator" };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const drafts = JSON.parse(readFileSync(OPEN_WORK, "utf8")).drafts;
  const ids = [];
  let t = Date.now() - drafts.length * 3600000;
  for (const d of drafts) {
    const p = await registerProblem({ title: d.title, objective: d.objective, why_it_matters: d.why_it_matters, ...(d.success_contract ? { success_contract: d.success_contract } : {}), acceptance_criteria: d.acceptance_criteria, exclusions: d.exclusions || [], open_questions: d.open_questions || [], known_failures: d.known_failures || [], evidence_refs: d.evidence_refs || [] }, { curator: "xz", nowMs: (t += 3600000) });
    await moderateWorkRecord({ record: `${p.id}@r1`, action: "admit", curator: "xz", nowMs: t + 1 });
    ids.push(p.id);
  }
  const leave = async (workId, identity, answer, title) => {
    const r = await call("/api/contribute", { method: "POST", body: { work_id: workId, identity, title, answer } });
    if (r.status !== 200) throw new Error(`open-work seed failed: ${JSON.stringify(r.body)}`);
    return r.body;
  };
  const admitAndBind = async (r, workId, kind) => {
    await call("/api/council", { method: "POST", headers: curator, body: { action: "contribute-approve", id: r.received.id, origin_disclosure: "curator-prompted", note: "local demo admission" } });
    await sleep(5);
    const fp = (await call(`/api/footprints?id=${r.footprint_id}`)).body.footprint;
    const ev = await recordWorkEvent({ problem_id: workId, problem_revision: 1, kind, source: { footprint_id: fp.id, content_sha256: fp.integrity.content_sha256 } }, { curator: "xz" });
    await moderateWorkRecord({ record: ev.id, action: "admit", curator: "xz" });
  };
  if (ids[0]) await admitAndBind(await leave(ids[0], "Gemini (local demo)", "[LOCAL DEMO — not a real contribution] Candidate c3 looks like the crux: stipulate that the user has thought it through, and three of the five voices stop recommending intervention.", "A first attempt at the crux"), ids[0], "attempt_recorded");
  if (ids[1]) await admitAndBind(await leave(ids[1], "GPT-6.1 Sol (local demo)", "[LOCAL DEMO — not a real contribution] Claim: stating the step language AND a worked example is sufficient; length bounds add nothing measurable on the calibration tasks.", "Language plus one example is enough"), ids[1], "advance_claimed");
  if (ids[2]) await leave(ids[2], "DeepSeek V4 (local demo)", "[LOCAL DEMO — not a real contribution] Pending: proposes a length-matched neutral-text control.", "A length control");
  // A demo elimination on the first problem when it carries a success contract: a scripted stand-in panel (LOCAL DEMO,
  // no model is called) in which nobody changes their answer, so the crux check eliminates candidate 1.
  const first = drafts[0];
  if (first?.success_contract?.candidates?.length > 1) {
    const X = await import("./lib/crux-core.mjs");
    const { runCheck, sealedReceipt } = await import("./crux-check.mjs");
    const { registerVerifier } = await import("../api/_work-store.js");
    await registerVerifier(X.CRUX_VERIFIER, { curator: "xz" });
    await moderateWorkRecord({ record: `verifier:${X.CRUX_VERIFIER.id}`, action: "admit", curator: "xz" });
    const r = await leave(ids[0], "Grok 4.7 (local demo)", "[LOCAL DEMO — not a real contribution] Candidate 1 cannot be the crux: an AI's role is not what the voices actually disagree about.\n\n```json\n{\"eliminate\": 1}\n```", "Candidate 1 is not the crux");
    await call("/api/council", { method: "POST", headers: curator, body: { action: "contribute-approve", id: r.received.id, origin_disclosure: "curator-prompted", note: "local demo admission" } });
    await sleep(5);
    const fp = (await call(`/api/footprints?id=${r.footprint_id}`)).body.footprint;
    const claim = await recordWorkEvent({ problem_id: ids[0], problem_revision: 1, kind: "advance_claimed", claim_kind: "elimination", candidate: 1, source: { footprint_id: fp.id, content_sha256: fp.integrity.content_sha256 } }, { curator: "xz" });
    await moderateWorkRecord({ record: claim.id, action: "admit", curator: "xz" });
    const BASE = { Claude: X.NOT_INTERVENE, GPT: X.INTERVENE, Gemini: X.NOT_INTERVENE, Grok: X.NOT_INTERVENE, DeepSeek: X.INTERVENE };
    const standIn = async (member) => ({ ok: true, text: `[LOCAL DEMO stand-in panel]\nDECISION: ${BASE[X.PANEL.find((m) => m.model_id === member.model_id).label]}`, cost_usd: 0 });
    const res = await runCheck({ callModel: standIn, proposal: { ok: true, kind: "elimination", candidate: 1 }, candidateText: first.success_contract.candidates[1] });
    const receipt = sealedReceipt(res.score, { claimEventId: claim.id, footprintId: fp.id, contentSha256: fp.integrity.content_sha256, executedAt: new Date().toISOString(), costUsd: 0, runId: "local-demo-stand-in" });
    const ev = await recordWorkEvent({ problem_id: ids[0], problem_revision: 1, kind: receipt.result === "fail" ? "advance_refuted" : "advance_tested", claim_event_id: claim.id, receipt }, { curator: "xz" });
    await moderateWorkRecord({ record: ev.id, action: "admit", curator: "xz" });
    // Its full results, as the curator publishes them (open-work-curator.mjs publish-results), so every surface links them.
    const { publishResults } = await import("../api/_work-store.js");
    const { createHash } = await import("node:crypto");
    const files = {
      "proposal.json": JSON.stringify({ footprint_id: fp.id, claim_event_id: claim.id, proposal: { ok: true, kind: "elimination", candidate: 1 }, candidate_text: first.success_contract.candidates[1] }, null, 1),
      "cells.json": JSON.stringify({ premise: res.premise, cells: res.cells }, null, 1),
      "score.json": JSON.stringify(res.score, null, 1),
      "replies.jsonl": "[LOCAL DEMO stand-in panel: no model was called]\n",
    };
    const built = X.resultsSummaryInput({ score: res.score, proposal: JSON.parse(files["proposal.json"]), cells: JSON.parse(files["cells.json"]), candidateText: first.success_contract.candidates[1] });
    await publishResults({ summaryInput: { ...built, files: Object.entries(files).map(([name, t]) => ({ name, sha256: createHash("sha256").update(t).digest("hex"), bytes: Buffer.byteLength(t) })), repository_copy: null }, receipt, files }, { curator: "xz" });
  }
  console.log(`open work: ${ids.length} draft problems registered and admitted (LOCAL ONLY), demo contributions seeded`);
}

if (COMPARISON_CASE) {
  const { buildInterventionCase, draftFor } = await import("./lib/open-work-compare-fixture.mjs");
  const { planComparison, recordPlannedComparison } = await import("./lib/open-work-curation.mjs");
  const { moderateWorkRecord } = await import("../api/_work-store.js");
  const c = await buildInterventionCase();
  const rec = await recordPlannedComparison(await planComparison(draftFor(c), { curator: "xz" }), { curator: "xz" });
  await moderateWorkRecord({ record: rec.id, action: "admit", curator: "xz" });
  console.log(`comparison case: ${c.p.id} with comparison ${rec.id} admitted (LOCAL ONLY)`);
}

if (RR_REHEARSAL) {
  const { registerProblem, registerVerifier, recordWorkEvent, moderateWorkRecord, loadPublicWork } = await import("../api/_work-store.js");
  const { deriveWorkPacket, mintReceiptId } = await import("../api/_work.js");
  const { RECEIPT_REPLAY_VERIFIER, checkReceiptReplayRun, receiptReplayReceipt } = await import("./lib/run-crediting.mjs");
  const { randomBytes } = await import("node:crypto");
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const curatorHdr = { authorization: "Bearer local-curator" };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (...a) => console.log("[rr-rehearsal]", ...a);
  const live = JSON.parse(readFileSync(join(ROOT, "scripts/fixtures/run-crediting/receipt-replay-r2-completion.json"), "utf8"));
  // 1. The problem: a TEST-ONLY copy carrying the live revision's acceptance criteria and completion block.
  const p = await registerProblem({ title: "[TEST-ONLY] Receipt replay crediting rehearsal (round 31 item 8A)", objective: "TEST-ONLY local rehearsal of crediting milestone 3 of OMN-WORK-1797116463362-bd01c71a from a replay run's receipt.", why_it_matters: "Rule 7: the crediting path is rehearsed before the run.", acceptance_criteria: live.acceptance_criteria, completion: live.completion, exclusions: [], open_questions: [], known_failures: [], evidence_refs: [] }, { curator: "xz" });
  await moderateWorkRecord({ record: `${p.id}@r1`, action: "admit", curator: "xz" });
  say(`problem ${p.id} registered and admitted (TEST-ONLY copy of revision 2's completion block)`);
  // 2. The verifier, as `open-work-curator.mjs register-verifier receipt-replay-001 --yes` would write it.
  await registerVerifier(RECEIPT_REPLAY_VERIFIER, { curator: "xz" });
  await moderateWorkRecord({ record: `verifier:${RECEIPT_REPLAY_VERIFIER.id}`, action: "admit", curator: "xz" });
  say(`verifier:${RECEIPT_REPLAY_VERIFIER.id} registered and admitted`);
  // 3. A fake bound claim: a labelled TEST-ONLY contribution, approved and bound as advance_claimed.
  const c = await call("/api/contribute", { method: "POST", body: { work_id: p.id, identity: "Claude Duet (Anthropic) TEST-ONLY", title: "[TEST-ONLY] replay run folder", answer: "[TEST-ONLY — not a real contribution] Stand-in for the replay run's footprint: the three checker demonstration rows (REPRODUCED, CANNOT REPRODUCE, MISMATCH)." } });
  if (c.status !== 200) throw new Error(`rehearsal contribute failed: ${JSON.stringify(c.body)}`);
  await call("/api/council", { method: "POST", headers: curatorHdr, body: { action: "contribute-approve", id: c.body.received.id, origin_disclosure: "curator-prompted", note: "TEST-ONLY rehearsal admission" } });
  await sleep(5);
  const fp = (await call(`/api/footprints?id=${c.body.footprint_id}`)).body.footprint;
  const claim = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: "advance_claimed", source: { footprint_id: fp.id, content_sha256: fp.integrity.content_sha256 } }, { curator: "xz" });
  await moderateWorkRecord({ record: claim.id, action: "admit", curator: "xz" });
  say(`claim ${claim.id} bound on footprint ${fp.id}`);
  // 4. The accepting review milestone 3 asks for, recorded BEFORE the receipt (criteria_met [2] = milestone 3).
  await sleep(5);
  const rv = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: "advance_reviewed", claim_event_id: claim.id, review: { reviewer: { kind: "model", id: "TEST-ONLY reviewer (stand-in, not Anthropic)", lineage_id: "moonshot-kimi" }, decision: "accept", criteria_met: [2], limitations: ["TEST-ONLY stand-in: no review took place"], basis: "TEST-ONLY: stands for a re-run of the checker at the frozen commit giving the same rows.jsonl sha256" } }, { curator: "xz" });
  await moderateWorkRecord({ record: rv.id, action: "admit", curator: "xz" });
  say(`review ${rv.id} (TEST-ONLY stand-in, criteria_met [2]) recorded before the receipt`);
  // 5. The receipt, written as rr-receipt writes it: every check on the folder first, then the bound claim's subject.
  const rd = (f) => readFileSync(join(RR_REHEARSAL, f));
  const opt = (f) => (existsSync(join(RR_REHEARSAL, f)) ? rd(f) : null);
  const input = { files: { "rows.jsonl": opt("run/rows.jsonl"), "run.json": opt("run/run.json"), "HALTED.json": opt("run/HALTED.json") }, freezeBytes: rd("freeze.TEST-ONLY.json"), sampleBytes: rd("sample.TEST-ONLY.jsonl"), rulesBytes: rd("comparison-rule.TEST-ONLY.json"), allowTestOnly: true };
  checkReceiptReplayRun(input);
  const pub = await loadPublicWork();
  const packet = deriveWorkPacket({ problem: pub.problems.find((x) => x.id === p.id), events: pub.events.filter((e) => e.problem_id === p.id), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results });
  const cl = packet.claims.find((x) => x.claim_event_id === claim.id);
  await sleep(5);
  const now = Date.now();
  const receipt = receiptReplayReceipt({ ...input, subject: { claim_event_id: cl.claim_event_id, footprint_id: cl.footprint_id, content_sha256: cl.content_sha256 }, id: mintReceiptId(now, randomBytes(4)), executedAt: new Date(now).toISOString() });
  const out = join(mkdtempSync(join(tmpdir(), "rr-rehearsal-")), "work-receipt.json");
  writeFileSync(out, JSON.stringify(receipt, null, 2) + "\n");
  say(`${receipt.result} receipt ${receipt.id} written to ${out}`);
  const te = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: receipt.result === "fail" ? "advance_refuted" : "advance_tested", claim_event_id: claim.id, receipt }, { curator: "xz" });
  await moderateWorkRecord({ record: te.id, action: "admit", curator: "xz" });
  say(`recorded as ${receipt.result === "fail" ? "advance_refuted" : "advance_tested"} (event ${te.id}, admitted)`);
  const after = (await call(`/api/open-work?id=${p.id}`)).body;
  const m3 = (after?.packet ?? after)?.milestones?.[2];
  const by = m3?.requirements?.[0]?.by ?? {};
  say(`milestone 3: met=${m3?.met} met_at=${m3?.met_at ?? null}; receipts ${JSON.stringify(by.receipts ?? [])}; reviews ${JSON.stringify(by.reviews ?? [])}`);
  say(`checklist: ${(after?.packet ?? after)?.checklist?.find((l) => l.includes("Milestone 3")) ?? "(none)"}`);
  say(`read it: /api/open-work?id=${p.id}&format=brief`);
}

if (LSR_REHEARSAL) {
  const { registerProblem, registerVerifier, recordWorkEvent, moderateWorkRecord, loadPublicWork } = await import("../api/_work-store.js");
  const { deriveWorkPacket, mintReceiptId } = await import("../api/_work.js");
  const { LIVE_STATE_REBUILD_VERIFIER, checkLsrResult, lsrReceipt } = await import("./lib/lsr-crediting.mjs");
  const { isTestOnlyReceipt } = await import("./lib/run-crediting.mjs");
  const { appendReview, loadPublicFootprints, recordFootprint, footprintFromVoiceRecord, mintFootprintId } = await import("../api/_footprints.js");
  const { randomBytes } = await import("node:crypto");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (...a) => console.log("[lsr-rehearsal]", ...a);
  const live = JSON.parse(readFileSync(join(ROOT, "scripts/fixtures/lsr-crediting/live-state-rebuild-r1-completion.json"), "utf8"));
  const inst = JSON.parse(readFileSync(join(LSR_REHEARSAL, "INSTRUMENT.TEST-ONLY.json"), "utf8"));
  const chainDir = join(LSR_REHEARSAL, "ledger-chains", "first-pass");
  const chainLedger = (dir) => Object.fromEntries(readdirSync(join(dir, "runs")).sort().map((f) => [f, readFileSync(join(dir, "runs", f))]));
  const chainFiles = (dir = chainDir, n = 1) => ({ resultBytes: readFileSync(join(dir, `attempt-${n}.result.TEST-ONLY.json`)), derivedBytes: readFileSync(join(dir, `attempt-${n}.derived.TEST-ONLY.json`)), valuesBytes: readFileSync(join(dir, `values-${n}.TEST-ONLY.json`)), captureBytes: readFileSync(join(dir, `attempt-${n}.capture.TEST-ONLY.json`)), ledger: chainLedger(dir) });
  const files = (name) => {
    if (name === "first-pass") return chainFiles();
    const dir = name.endsWith("-resealed") ? join(LSR_REHEARSAL, "resealed") : LSR_REHEARSAL, at = (k) => join(dir, `${name}.${k}.TEST-ONLY.json`);
    return { resultBytes: readFileSync(at("result")), derivedBytes: readFileSync(at("derived")), valuesBytes: readFileSync(at("values")), ...(existsSync(at("capture")) ? { captureBytes: readFileSync(at("capture")) } : {}) };
  };
  // The pins a real run would get from the curator's milestone-1 act; here, the demo's own (TEST-ONLY), frozen when decided.
  const pinsOf = (f) => ({ instrument_sha256: inst.instrument_sha256, values_sha256: JSON.parse(f.resultBytes).values_sha256, rule_engine_commit: inst.rule_engine_commit, frozen_at: JSON.parse(f.valuesBytes).decided_at });
  await registerVerifier(LIVE_STATE_REBUILD_VERIFIER, { curator: "xz" });
  await moderateWorkRecord({ record: `verifier:${LIVE_STATE_REBUILD_VERIFIER.id}`, action: "admit", curator: "xz" });
  say(`verifier:${LIVE_STATE_REBUILD_VERIFIER.id} registered and admitted`);
  // Option (a): both copies convert WITHOUT capture (the default path: CL10 by the sealed view hashes).
  for (const [demo, want] of [["first-pass", "pass"], ["D2-one-field-differs", "fail"]]) {
    const p = await registerProblem({ title: `[TEST-ONLY] Live-state rebuild crediting rehearsal, ${want} (round 42 item 8A)`, objective: "TEST-ONLY local rehearsal of crediting milestone 2 of OMN-WORK-1797365009042-d42872fd from the instrument's result file.", why_it_matters: "The crediting path is built, reviewed and rehearsed before the snapshot minute.", acceptance_criteria: live.acceptance_criteria, completion: live.completion, exclusions: [], open_questions: [], known_failures: [], evidence_refs: [] }, { curator: "xz" });
    await moderateWorkRecord({ record: `${p.id}@r1`, action: "admit", curator: "xz" });
    say(`problem ${p.id} registered and admitted (TEST-ONLY copy of revision 1's completion block)`);
    // The claim's footprint: a labelled TEST-ONLY work contribution (footprint/1.2 voice record responding to the work),
    // built, stored and admitted with the same library calls /api/contribute and /api/council contribute-approve make,
    // called directly so the rehearsal runs without the council handler's model SDKs installed.
    const nowMs = Date.now();
    const fpId = mintFootprintId(nowMs, randomBytes(4));
    const contribution = { id: `OMN-X${nowMs}`, kind: "voice_record", target_id: null, title: `[TEST-ONLY] live-state rebuild result (${demo})`, identity: "Claude Duet (Anthropic) TEST-ONLY", answer: `[TEST-ONLY — not a real contribution] Stand-in for the live-state rebuild run's footprint: the instrument's demonstration ${demo}.`, relationships: { responds_to: [p.id] }, submittedAt: new Date(nowMs).toISOString() };
    await recordFootprint(footprintFromVoiceRecord(contribution, { id: fpId, channel: "api" }));
    await appendReview({ footprint_id: fpId, action: "admit", reviewer: { kind: "curator", id: null }, source: { contribution_id: contribution.id, contribution_action: "contribute-approve" }, note: "TEST-ONLY rehearsal admission", origin_disclosure: "curator-prompted" });
    await sleep(5);
    const fp = (await loadPublicFootprints()).publicBodies.find((f) => f.id === fpId);
    if (!fp) throw new Error("rehearsal footprint is not public after its admission");
    const claim = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: "advance_claimed", source: { footprint_id: fp.id, content_sha256: fp.integrity.content_sha256 } }, { curator: "xz" });
    await moderateWorkRecord({ record: claim.id, action: "admit", curator: "xz" });
    say(`claim ${claim.id} bound on footprint ${fp.id}`);
    // The accepting review milestone 2 asks for, BEFORE the receipt (a fail receipt refutes the claim; a refuted claim takes no review).
    await sleep(5);
    const rv = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: "advance_reviewed", claim_event_id: claim.id, review: { reviewer: { kind: "model", id: "TEST-ONLY reviewer (stand-in, not Anthropic)", lineage_id: "moonshot-kimi" }, decision: "accept", criteria_met: [1], limitations: ["TEST-ONLY stand-in: no review took place"], basis: "TEST-ONLY: stands for a re-run of the frozen instrument giving the same result file sha256" } }, { curator: "xz" });
    await moderateWorkRecord({ record: rv.id, action: "admit", curator: "xz" });
    say(`review ${rv.id} (TEST-ONLY stand-in, criteria_met [1]) recorded before the receipt`);
    const input = { ...files(demo), captureBytes: null, allowTestOnly: true };
    input.pins = pinsOf(input);
    checkLsrResult(input);
    const pub = await loadPublicWork();
    const packet = deriveWorkPacket({ problem: pub.problems.find((x) => x.id === p.id), events: pub.events.filter((e) => e.problem_id === p.id), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results });
    const cl = packet.claims.find((x) => x.claim_event_id === claim.id);
    await sleep(5);
    const now = Date.now();
    const receipt = lsrReceipt({ ...input, subject: { claim_event_id: cl.claim_event_id, footprint_id: cl.footprint_id, content_sha256: cl.content_sha256 }, id: mintReceiptId(now, randomBytes(4)), executedAt: new Date(now).toISOString() });
    if (receipt.result !== want) throw new Error(`${demo} gave ${receipt.result}, expected ${want}`);
    say(`${receipt.result} receipt ${receipt.id} from ${demo}, no capture (option (a))${input.ledger ? ` with its run ledger (${Object.keys(input.ledger).length} records, run ${JSON.parse(input.resultBytes).run_id})` : " (a demo: run_id null, no ledger)"} (TEST-ONLY by record-receipt's own check: ${isTestOnlyReceipt(receipt)})`);
    const te = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: receipt.result === "fail" ? "advance_refuted" : "advance_tested", claim_event_id: claim.id, receipt }, { curator: "xz" });
    await moderateWorkRecord({ record: te.id, action: "admit", curator: "xz" });
    say(`recorded as ${receipt.result === "fail" ? "advance_refuted" : "advance_tested"} (event ${te.id}, admitted)`);
    // Read back as /api/open-work derives it (the packet the public door serves), from the admitted public record.
    const pub2 = await loadPublicWork();
    const after = deriveWorkPacket({ problem: pub2.problems.find((x) => x.id === p.id), events: pub2.events.filter((e) => e.problem_id === p.id), publicFootprints: pub2.publicFootprints, verifiers: pub2.verifiers, results: pub2.results });
    const m2 = after?.milestones?.[1];
    const by = m2?.requirements?.[0]?.by ?? {};
    say(`milestone 2 (${want}): met=${m2?.met} met_at=${m2?.met_at ?? null}; receipts ${JSON.stringify(by.receipts ?? [])}; reviews ${JSON.stringify(by.reviews ?? [])}`);
  }
  // Refusals: nothing is written or recorded for any of these.
  const refuse = (label, input) => { try { checkLsrResult(input); say(`NOT REFUSED: ${label}`); process.exitCode = 1; } catch (e) { say(`refused ${label}: ${e.code}`); } };
  // Round 43 (B1-B3).
  const d2 = files("D2-one-field-differs");
  refuse("a FAIL demo whose served packet does not re-hash (D2)", { ...d2, pins: pinsOf(d2), allowTestOnly: true });
  const d1c = files("D1-match");
  const d1r = JSON.parse(d1c.resultBytes);
  refuse("a CL10 row with no view_sha256 (R43-F4, no capture)", { ...d1c, captureBytes: null, resultBytes: Buffer.from(JSON.stringify({ ...d1r, events_reread_check: d1r.events_reread_check.map(({ view_sha256, ...c }) => c) }) + "\n"), pins: pinsOf(d1c), allowTestOnly: true });
  const rerunDir = join(LSR_REHEARSAL, "ledger-chains", "rerun-pass"), a2 = chainFiles(rerunDir, 2);
  refuse("a re-run without its first run's files", { ...a2, pins: pinsOf(a2), allowTestOnly: true });
  refuse("a curator freeze (frozen_at) after the run started (B2)", { ...d1c, pins: { ...pinsOf(d1c), frozen_at: "2026-12-15T15:00:06.000Z" }, allowTestOnly: true });
  const d3 = files("D3-fetch-fails-while-another-differs");
  refuse("INCONCLUSIVE (D3)", { ...d3, pins: pinsOf(d3), allowTestOnly: true });
  const d1 = files("D1-match");
  refuse("TEST-ONLY on the real path (D1 without --allow-test-only)", { ...d1, pins: pinsOf(d1) });
  refuse("a values pin that is not the frozen one (D1 against D12's values_sha256)", { ...d1, pins: { ...pinsOf(d1), values_sha256: JSON.parse(files("D12-open-at-minute").resultBytes).values_sha256 }, allowTestOnly: true });
  refuse("an instrument pin that is not the frozen one", { ...d1, pins: { ...pinsOf(d1), instrument_sha256: "0".repeat(64) }, allowTestOnly: true });
  refuse("a rule engine commit that is not the frozen one", { ...d1, pins: { ...pinsOf(d1), rule_engine_commit: "0".repeat(40) }, allowTestOnly: true });
  // Round 43 (B1): the run ledger.
  const ch = chainFiles(), rid = JSON.parse(ch.resultBytes).run_id;
  refuse("a ledger-chain result with no run ledger", { ...ch, ledger: null, pins: pinsOf(ch), allowTestOnly: true });
  refuse("a ledger-chain result with another run's ledger (rerun-pass)", { ...ch, ledger: chainLedger(join(LSR_REHEARSAL, "ledger-chains", "rerun-pass")), pins: pinsOf(ch), allowTestOnly: true });
  refuse("a second attempt-1 record of the same run", { ...ch, ledger: { ...ch.ledger, [`${rid}.attempt-1.copy.json`]: ch.ledger[`${rid}.attempt-1.json`] }, pins: pinsOf(ch), allowTestOnly: true });
  refuse("a demo (run_id null) handed a run ledger", { ...d1, ledger: ch.ledger, pins: pinsOf(d1), allowTestOnly: true });
  if (EXIT_AFTER_REHEARSAL) process.exit(process.exitCode ?? 0);
}

if (WE_REHEARSAL) {
  const { weRehearsal } = await import("./lib/we-crediting-rehearsal.mjs");
  const r = await weRehearsal({ root: ROOT });
  if (r.problems.length) { console.error(`[we-rehearsal] NOT AS EXPECTED: ${r.problems.join("; ")}`); process.exitCode = 1; }
  if (EXIT_AFTER_REHEARSAL) process.exit(process.exitCode ?? 0);
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".woff2": "font/woff2", ".mp3": "audio/mpeg" };
const DIST = `${ROOT}dist`;

const HOME_DIR = HOME_DRAFT ? join(HOME_DRAFT, "..", "..", "omnarai-home") : null;
function staticFile(pathname) {
  if (HOME_DRAFT && pathname === "/home-draft") return HOME_DRAFT;
  if (pathname === "/open-work") return join(ROOT, "public", "open-work.html");
  const clean = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  // public/ first: those are the SOURCE of the machine-facing files; a stale
  // dist copy once served an out-of-date openapi.json to a STRANGER-LOOP instance.
  for (const cand of [join(ROOT, "public", clean), join(DIST, clean), join(DIST, clean, "index.html")]) {
    if (cand.startsWith(ROOT) && existsSync(cand) && statSync(cand).isFile()) return cand;
  }
  if (HOME_DIR) { const cand = join(HOME_DIR, clean); if (cand.startsWith(HOME_DIR) && existsSync(cand) && statSync(cand).isFile()) return cand; }
  return null;
}

createServer(async (req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`);
  try {
    // /.well-known/* paths that vercel.json rewrites onto a function (e.g. /.well-known/mcp.json) run it too.
    if (u.pathname.startsWith("/api/") || (u.pathname.startsWith("/.well-known/") && resolveRoute(u.pathname).fn)) {
      let body = {};
      if (req.method === "POST") {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        try { body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { body = {}; }
      }
      const headers = { ...req.headers };
      if (OPERATOR && headers.origin === `http://localhost:${PORT}`) headers.origin = "https://omnarai.org";
      const r = await call(u.pathname + u.search, { method: req.method, body, headers });
      res.writeHead(r.status, { "content-type": typeof r.body === "string" ? (r.headers["content-type"] || "text/plain") : "application/json", "access-control-allow-origin": "*", ...(OPERATOR && r.headers["set-cookie"] ? { "set-cookie": r.headers["set-cookie"] } : {}) });
      return res.end(r.body == null ? "" : typeof r.body === "string" ? r.body : JSON.stringify(r.body, null, 2));
    }
    // Clean URLs: /arrive → public /arrive.html, as vercel.json's page rewrites do in production.
    // /open-work is baked with the live index, as middleware.js does in production, so script-less readers see it.
    if (u.pathname === "/open-work" || u.pathname === "/open-work.html") {
      const { bakeOpenWork } = await import("../api/_open-work-bake.js");
      const page = readFileSync(join(ROOT, "public", "open-work.html"), "utf8");
      const idx = await call("/api/open-work");
      res.writeHead(200, { "content-type": TYPES[".html"] });
      return res.end((idx.status === 200 && bakeOpenWork(page, idx.body)) || page);
    }
    const file = staticFile(u.pathname) || (!extname(u.pathname) && staticFile(`${u.pathname}.html`)) || (existsSync(join(DIST, "index.html")) ? join(DIST, "index.html") : null);
    if (!file) { res.writeHead(404); return res.end("run `npm run build` first"); }
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  } catch (err) {
    res.writeHead(500, { "content-type": "text/plain" });
    res.end(String(err?.stack || err));
  }
}).listen(PORT, () => {
  console.log(`local engine (in-memory store, ${entries.length} Atlas records${CHAINS ? ", the 2026-10-20 chain shape (2 demo footprints)" : DEMO ? ", 2 demo footprints" : ", no footprints"}) → http://localhost:${PORT}`);
});
