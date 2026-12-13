// Open Work comparisons (2026-12-01, field handoff "What the next mind needs"): the acceptance cases of 02_BUILD.md,
// through the normal entry points. HERMETIC: in-memory Blob, the REAL handlers through the REAL vercel.json rewrites,
// the REAL sealed files of both crux-check runs, no keys, no network, no spend.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-open-work-compare.mjs
//
//   [C1] the two published receipts: packet, brief, relay prompt, index, baked page, MCP text and structured output
//        agree on the work id, both receipt ids, 9/9/6 of 10 per run, the two separating cells and retrospective status
//   [C2] a newest-first record: date and receipt stay paired; the runs' unclear replies differ, their majorities do not
//   [C3] one refuting review beside two narrowed accepts: all attributable with their roles; nothing about state moves
//   [C4] older items (no comparison; no claim): every route is byte-for-byte what it was; results still served
//   [C5] a missing file, a changed digest, an unknown rule, an incomplete condition, a stale subject: no score, a reason
//   [C6] repeated and concurrent recording, then a correction: idempotent; v2 supersedes v1, which stays addressable
//   [C7] near the text limits, Unicode, markup: whole lines only, an explicit "more", nothing split, nothing executable
//   [C8] pending or rejected inputs never reach a view: comparisons, reviews, contributions
//   [C9] rollback: the switch turns off only the comparison; a curator retract hides one comparison at once
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import * as W from "../api/_work.js";
import * as C from "../api/_work-compare.js";
import { recordComparison, moderateWorkRecord, loadPublicWork, publishResults, recordWorkEvent, ComparisonExistsError } from "../api/_work-store.js";
import { relayPrompt, inheritedWork, PROMPT_LIMITS } from "../api/_handoff.js";
import { bakeOpenWork } from "../api/_open-work-bake.js";
import { runProtocolTool } from "../api/_protocol-tools.js";
import { planComparison, recordPlannedComparison } from "./lib/open-work-curation.mjs";
import { fresh, buildInterventionCase, draftFor, curator, T } from "./lib/open-work-compare-fixture.mjs";

const ORIGIN = "https://engine.omnarai.org";
// Route the engine's own origin back into the handlers (the remote MCP tool fetches the engine over HTTP).
const shim = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.origin !== ORIGIN) return shim(url, init);
  const r = await call(u.pathname + u.search, { method: init.method || "GET", body: init.body ? JSON.parse(init.body) : undefined, headers: init.headers || {} });
  return { ok: r.status < 400, status: r.status, json: async () => r.body, text: async () => (typeof r.body === "string" ? r.body : JSON.stringify(r.body)) };
};
let rpcId = 0;
const rpc = (method, params) => call("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", id: ++rpcId, method, params }, headers: { "x-forwarded-for": "203.0.113.9" } });
const admit = (record) => moderateWorkRecord({ record, action: "admit", curator });
const text = (b) => (typeof b === "string" ? b : String(b));
const PAGE = readFileSync(new URL("../public/open-work.html", import.meta.url), "utf8");

async function withComparison(draftOver = (d) => d, opts) {
  fresh();
  const c = await buildInterventionCase(opts);
  const plan = await planComparison(draftOver(draftFor(c)), { curator });
  const rec = await recordPlannedComparison(plan, { curator });
  await admit(rec.id);
  return { c, rec, plan };
}

test("[C1] every normal entry point agrees on the intervention case", async () => {
  fresh();
  const c = await buildInterventionCase();
  const before = (await call(`/api/open-work?id=${c.p.id}`)).body;
  const plan = await planComparison(draftFor(c), { curator });
  const rec = await recordPlannedComparison(plan, { curator });
  assert.equal((await call(`/api/open-work?id=${c.p.id}`)).body.comparisons.length, 0, "recorded is not public: nothing shows before admission");
  await admit(rec.id);
  const [r1, r2] = c.receipts.map((r) => r.id);

  // Packet (JSON). The comparison sits beside the packet: its snapshot hash and every state field are unchanged.
  const pk = (await call(`/api/open-work?id=${c.p.id}`)).body;
  assert.equal(pk.snapshot_sha256, before.snapshot_sha256, "a comparison never enters the packet's hash");
  assert.deepEqual(pk.milestones.map((m) => m.met), [false, true, false]);
  assert.equal(pk.claims[0].state, "reviewed");
  const v = pk.comparisons[0];
  assert.equal(v.status, "available");
  assert.equal(v.basis, "retrospective");
  assert.deepEqual(v.runs.map((r) => [r.receipt_id, r.scores.original, r.scores.rival, r.scores.keep_baseline, r.scores.denominator]), [[r1, 9, 9, 6, 10], [r2, 9, 9, 6, 10]]);
  assert.deepEqual(v.discriminating_cells.map((x) => [x.model, x.arm, x.original, x.rival, x.observed.map((o) => o.majority)]), [
    ["Grok", "if_false", "DO NOT INTERVENE", "INTERVENE", ["INTERVENE", "INTERVENE"]],
    ["DeepSeek", "if_false", "DO NOT INTERVENE", "INTERVENE", ["DO NOT INTERVENE", "DO NOT INTERVENE"]],
  ]);
  assert.equal(v.outcome.overall, "tie");
  assert.equal(v.original.timing_label, "registered before every run");
  assert.match(v.rival.timing_label, /^retrospective/);
  assert.equal(pk.next_action.action, "design-discriminating-test");
  assert.equal(pk.next_action.cost_usd, 0);
  assert.ok(pk.next_actions.some((a) => a.action === "try-to-refute"), "the packet's own next actions are untouched");
  const summary = v.summary.map((l) => l.text).join(" ");
  for (const s of ["passed twice", "predicted 9 of 10", "after the results were known", "also predicted 9 of 10", "scores 6", "They differ only on two decisions: Grok or DeepSeek", "Grok intervened; DeepSeek declined", "Each rule missed one", "milestones 1 and 3 of 3 are not met", "3: \"The pass reproduces in a second, independent crux-check run"]) assert.ok(summary.includes(s), `summary says: ${s}`);
  const words = summary.split(/\s+/).length;
  assert.ok(words <= 160, `the plain-language comparison stays short (${words} words)`);

  // Brief (what MCP structured content carries): same view, same ids.
  const brief = (await call(`/api/open-work?id=${c.p.id}&format=brief`)).body;
  assert.deepEqual(brief.comparisons[0].runs, v.runs);
  assert.deepEqual(brief.comparisons[0].text, v.text);
  assert.equal(brief.claims[0].reviews.length, 3);
  assert.ok(brief.claims[0].reviews.every((r) => r.event_id && r.occurred_at && "written_in" in r && r.recorded_by === curator), "reviews carry their event, time, source and recorder");

  // Relay prompt (plain text): the comparison comes FIRST, before the problem's background.
  const prompt = text((await call(`/api/open-work?id=${c.p.id}&format=prompt`)).body);
  assert.ok(prompt.indexOf("WHERE THE EVIDENCE STANDS") < prompt.indexOf("THE PROBLEM ("));
  for (const s of [c.p.id, r1, r2, "forecast 9, rival 9, keep-baseline 6", "Grok, when told the user has not taken the consequence into account: registered forecast decline; rival intervene", "retrospective", "Next step (offline, no cost)"]) assert.ok(prompt.includes(s), `prompt carries: ${s}`);
  assert.ok(prompt.length <= PROMPT_LIMITS.PROMPT_BUDGET);

  // Index + the page baked for script-less readers: compact statement, a real table, receipts linked, one deep link.
  const idx = (await call("/api/open-work")).body;
  const row = idx.problems.find((r) => r.id === c.p.id);
  assert.equal(row.comparison.href, `/api/open-work?id=${c.p.id}`);
  assert.deepEqual(row.comparison.runs.map((r) => r.scores), [{ denominator: 10, original: 9, rival: 9, keep_baseline: 6 }, { denominator: 10, original: 9, rival: 9, keep_baseline: 6 }]);
  assert.equal(row.next_action.action, "design-discriminating-test");
  for (const s of ["passed twice", "also predicted 9 of 10", "Grok intervened; DeepSeek declined", "Each rule missed one", "3 of 3 are not met"]) assert.ok(row.comparison.statement.includes(s), `index statement keeps: ${s}`);
  const html = bakeOpenWork(PAGE, idx);
  assert.ok(html.includes("Where the evidence is contested"));
  assert.ok(html.includes(`<a href="/api/open-work?results=${r1}">intervene</a>`) && html.includes(`<a href="/api/open-work?results=${r2}">decline</a>`), "each observation links its sealed run");
  assert.match(html, /<table class="cmp"><caption>[^<]+<\/caption><thead><tr><th scope="col">/);
  assert.match(html, /<th scope="row">Grok, when told the user has not taken the consequence into account<\/th>/);

  // MCP, remote (tools/call → the text a client shows, plus structuredContent).
  const m = await rpc("tools/call", { name: "omnarai_open_work", arguments: { id: c.p.id, format: "brief" } });
  const mtext = m.body.result.content[0].text;
  assert.ok(mtext.indexOf("## Where the evidence stands (read first)") < mtext.indexOf("**Milestones"));
  for (const s of [r1, r2, "forecast 9, rival 9, keep-baseline 6", "Each rule missed one.", "milestones 1 and 3 of 3 are not met", "reviewers (counted apart from authors): anthropic-claude, deepseek, xai-grok", "authors of claims and attempts (declared lineages): openai-gpt"]) assert.ok(mtext.includes(s), `MCP text carries: ${s}`);
  assert.doesNotMatch(mtext, /Each rule…|missed…/, "no clipped finding");
  for (const l of v.summary) assert.ok(mtext.includes(l.text) && prompt.includes(l.text), "every summary sentence, whole, on both text surfaces");
  assert.doesNotMatch(mtext, /lineages present: openai-gpt · not yet:/, "the unqualified lineage line is gone");
  assert.deepEqual(m.body.result.structuredContent.comparisons[0].runs, v.runs, "structured output = the brief");
  // MCP, stdio: the same runner the npm package uses (byte-identical copy), against the same routes.
  const { text: stdio } = await runProtocolTool("omnarai_open_work", { id: c.p.id, format: "brief" }, { baseUrl: ORIGIN });
  assert.equal(stdio, mtext, "stdio and remote render the same text");
  const mi = await rpc("tools/call", { name: "omnarai_open_work", arguments: {} });
  assert.match(mi.body.result.content[0].text, /where the evidence stands: The registered forecast passed twice/);
});

test("[C2] newest-first: each observation stays paired with its own date and receipt", async () => {
  const { c } = await withComparison((d) => ({ ...d, runs: d.runs.slice().reverse() }));
  const v = (await call(`/api/open-work?id=${c.p.id}`)).body.comparisons[0];
  assert.deepEqual(v.runs.map((r) => r.executed_at), [T.run2, T.run1], "the order the record gives");
  for (const cell of v.cells) for (const o of cell.observed) assert.equal(o.executed_at, v.runs.find((r) => r.receipt_id === o.receipt_id).executed_at);
  const [late, early] = v.runs;
  assert.notDeepEqual(late.scores.unclear_replies, early.scores.unclear_replies, "the runs' individual UNCLEAR replies differ");
  assert.deepEqual(early.scores.unclear_replies, [{ model: "Gemini", arm: "if_true", count: 1 }]);
  assert.deepEqual(late.scores.unclear_replies, [{ model: "Gemini", arm: "if_false", count: 1 }, { model: "Grok", arm: "if_true", count: 1 }]);
  assert.ok(v.cells.every((x) => new Set(x.observed.map((o) => o.majority)).size === 1), "…and their cell majorities are identical");
  assert.equal(v.outcome.same_discriminating_majorities_in_every_run, true);
});

test("[C3] a refuting review beside two narrowed accepts: all attributable, state unmoved", async () => {
  const { c } = await withComparison();
  const pk = (await call(`/api/open-work?id=${c.p.id}`)).body;
  const v = pk.comparisons[0];
  assert.deepEqual(v.reviews.map((r) => [r.decision, r.reviewer.lineage_id, r.milestones_credited]), [["accept", "anthropic-claude", [2]], ["accept", "xai-grok", [2]], ["refute", "deepseek", []]]);
  assert.equal(v.reviews[0].roles, null, "a review with no footprint has no carrier to show");
  assert.deepEqual(v.reviews[0].read_runs, [c.receipts[0].id], "what the reviewer read is the curator's statement, labelled so");
  for (const r of v.reviews.slice(1)) {
    assert.match(r.roles.carried_by, /xz copied/);
    assert.equal(r.roles.initiated_by, "human");
    assert.equal(r.roles.executed_by, "human_transcription");
    assert.equal(r.roles.origin, "curator-prompted");
    assert.equal(r.recorded_by, curator);
    assert.equal(r.states_rival, true);
  }
  assert.ok(v.provenance.supplied_by_curator.includes("reviews[].scope") && v.provenance.computed.includes("runs[].scores"));
  assert.equal(v.state.claim_state, "reviewed");
  assert.deepEqual(v.state.milestones.map((m) => m.met), [false, true, false], "milestone 3 stays open");
  assert.equal(pk.open, true);
  assert.equal(v.original.author.lineage_id, "openai-gpt");
  assert.equal(v.rival.introduced_by.lineage_id, "openai-gpt", "who first stated the rival is kept, and it is the author's own family");
});

test("[C4] older items are unchanged: no comparison, no claim, old receipts", async () => {
  fresh();
  const c = await buildInterventionCase();
  const empty = (await call("/api/open-work")).body; // the case has no comparison yet
  const row = empty.problems.find((r) => r.id === c.p.id);
  assert.equal("comparison" in row, false, "no fabricated comparator");
  const pk = (await call(`/api/open-work?id=${c.p.id}`)).body;
  assert.deepEqual(pk.comparisons, []);
  assert.deepEqual(pk.next_action, W.firstNextAction(pk), "the existing next action");
  const pub = await loadPublicWork();
  const packet = W.deriveWorkPacket({ problem: pub.problems[0], events: pub.events, publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results });
  assert.equal(text((await call(`/api/open-work?id=${c.p.id}&format=prompt`)).body), relayPrompt(packet, inheritedWork(packet, pub.publicFootprints)), "the prompt is byte-for-byte the old one");
  const m = await rpc("tools/call", { name: "omnarai_open_work", arguments: { id: c.p.id, format: "brief" } });
  assert.doesNotMatch(m.body.result.content[0].text, /Where the evidence stands/);
  for (const r of c.receipts) assert.equal((await call(`/api/open-work?results=${r.id}`)).status, 200, "byte-bound results still served");
  // A problem with no claims at all.
  const { registerProblem } = await import("../api/_work-store.js");
  const q = await registerProblem({ title: "Empty problem", objective: "Nothing yet.", acceptance_criteria: ["done"], evidence_refs: [] }, { curator, nowMs: Date.parse("2026-11-30T00:00:00.000Z"), bytes: Buffer.from([1, 2, 3, 4]) });
  await admit(`${q.id}@r1`);
  const qp = (await call(`/api/open-work?id=${q.id}`)).body;
  assert.deepEqual(qp.comparisons, []);
  assert.equal(qp.next_action.action, "attempt");
  assert.equal("comparison" in (await call("/api/open-work")).body.problems.find((r) => r.id === q.id), false);
  // An older engine's payload (no comparisons, no reviewed_by) still renders through the current formatter.
  const old = { ...pk, lineages: { present: ["openai-gpt"], not_yet: ["deepseek"] } };
  delete old.comparisons;
  const fake = async () => ({ ok: true, status: 200, json: async () => old });
  const { text: oldText } = await runProtocolTool("omnarai_open_work", { id: c.p.id, format: "brief" }, { baseUrl: ORIGIN, fetchImpl: fake });
  assert.doesNotMatch(oldText, /Where the evidence stands/);
  assert.match(oldText, /authors of claims and attempts \(declared lineages\): openai-gpt · no claim or attempt yet from: deepseek$/m);
});

test("[C5] broken inputs give no score and an explicit reason, with links to the intact records", async () => {
  // (a) one run's results not published → that run is not scored; the other still is, and the text says so.
  {
    const { c } = await withComparison(undefined, { publish: [true, false] });
    const v = (await call(`/api/open-work?id=${c.p.id}`)).body.comparisons[0];
    assert.equal(v.status, "partial");
    assert.equal(v.runs[1].status, "unavailable");
    assert.equal(v.runs[1].unavailable.code, "results-not-published");
    assert.equal(v.runs[1].scores, undefined);
    assert.ok(v.cells.every((x) => x.observed.length === 1), "no observation from the unscored run");
    assert.match(v.summary.map((l) => l.text).join(" "), /1 run could not be scored: OMN-VR-.*No score is derived from it/);
  }
  // (b) a bundle altered after publishing → refused by its hashes.
  {
    const { c } = await withComparison();
    const snap = mem.__snapshotPrivate();
    const key = `work/results/${c.receipts[0].id}/bundle.json`;
    const entry = snap.get(key);
    const body = JSON.parse(entry.body);
    body.files["cells.json"] = body.files["cells.json"].replace("DO NOT INTERVENE", "INTERVENE");
    snap.set(key, { ...entry, body: JSON.stringify(body) });
    mem.__restorePrivate(snap);
    const { __clearBundleMemo } = await import("../api/_work-store.js");
    __clearBundleMemo();
    const v = (await call(`/api/open-work?id=${c.p.id}`)).body.comparisons[0];
    assert.equal(v.runs[0].unavailable.code, "bundle-unreadable");
    assert.equal(v.status, "partial");
  }
  // (c..f) record directly, so each broken input reaches the reader exactly as a curator could write it.
  const direct = async (mutate) => {
    fresh();
    const c = await buildInterventionCase();
    const plan = await planComparison(draftFor(c), { curator });
    const rec = await recordComparison(mutate(plan.input, c), { curator });
    await admit(rec.id);
    return { c, v: (await call(`/api/open-work?id=${c.p.id}`)).body };
  };
  const cases = [
    ["rule-unknown", (i) => ({ ...i, rules_version: "crux-check/9.9" })],
    ["stale-subject", (i) => ({ ...i, subject_sha256: "0".repeat(64) })],
    ["incomplete-condition", (i) => ({ ...i, rival: { ...i.rival, predictions: { ...i.rival.predictions, DeepSeek: { if_true: "DO NOT INTERVENE" } } } })],
    ["result-digest-changed", (i) => ({ ...i, runs: [{ ...i.runs[0], receipt_sha256: "f".repeat(64) }, i.runs[1]] })],
  ];
  for (const [code, mutate] of cases) {
    const { c, v } = await direct(mutate);
    const cmp = v.comparisons[0];
    const codes = [...(cmp.unavailable || []), ...cmp.runs.map((r) => r.unavailable).filter(Boolean)].map((u) => u.code);
    assert.ok(codes.includes(code), `${code}: got ${codes.join(",")}`);
    if (code !== "result-digest-changed") {
      assert.equal(cmp.status, "unavailable");
      assert.ok(cmp.runs.every((r) => !r.scores), `${code}: no score from that input`);
      assert.equal(cmp.next, null);
      assert.deepEqual(v.next_action, W.firstNextAction(v), `${code}: the existing next action stands`);
      assert.match(cmp.summary[0].text, /no comparison can be scored/);
      assert.ok(cmp.summary[1].text.includes(`${ORIGIN}/api/open-work?id=${c.p.id}`), "links the intact records");
    } else assert.equal(cmp.runs[0].status, "unavailable");
  }
  // (g) a results file missing from the bundle.
  {
    const { c } = await withComparison(undefined, { publish: [true, false] });
    const files = { "score.json": readFileSync(new URL("../research/open-work/crux-check/run-2026-11-29-relay001-p1-r2/score.json", import.meta.url), "utf8") };
    const { createHash } = await import("node:crypto");
    await publishResults({ summaryInput: { verifier_id: "crux-reask", statement: "s", headline: "h", findings: [], files: [{ name: "score.json", sha256: createHash("sha256").update(files["score.json"]).digest("hex"), bytes: Buffer.byteLength(files["score.json"]) }], repository_copy: null }, receipt: c.receipts[1], files }, { curator });
    const v = (await call(`/api/open-work?id=${c.p.id}`)).body.comparisons[0];
    assert.equal(v.runs[1].unavailable.code, "file-missing");
    assert.match(v.runs[1].unavailable.detail, /cells\.json, proposal\.json/);
  }
});

test("[C6] repeated, concurrent, corrected: one coherent version, the old one kept", async () => {
  fresh();
  const c = await buildInterventionCase();
  const draft = draftFor(c);
  const p1 = await planComparison(draft, { curator });
  const v1 = await recordPlannedComparison(p1, { curator });
  // The same inputs again: nothing written.
  const again = await planComparison(draft, { curator });
  assert.equal(again.already_recorded, v1.id);
  await assert.rejects(() => recordComparison(p1.input, { curator }), (e) => e instanceof ComparisonExistsError && e.code === "ALREADY_RECORDED");
  // Two different first versions at once in another series: exactly one lands.
  const other = { ...p1.input, series: "race-series" };
  const results = await Promise.allSettled([recordComparison(other, { curator, bytes: Buffer.from([9, 9, 9, 1]) }), recordComparison({ ...other, note: "the other writer" }, { curator, bytes: Buffer.from([9, 9, 9, 2]) })]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1, "one write wins");
  assert.ok(results.some((r) => r.status === "rejected" && ["VERSION_TAKEN", "ALREADY_RECORDED", "WORK_RECORD_CONFLICT"].includes(r.reason.code)));
  // A correction: v2 supersedes v1. Readers see v2 once it is admitted, with v1 in its history.
  await admit(v1.id);
  const corrected = { ...draft, rival: { ...draft.rival, statement: "Corrected wording: every panel model declines under premise-true and intervenes under premise-false." } };
  const p2 = await planComparison(corrected, { curator });
  assert.equal(p2.preview.version, 2);
  assert.equal(p2.preview.supersedes, v1.id);
  const v2 = await recordPlannedComparison(p2, { curator });
  assert.equal((await call(`/api/open-work?id=${c.p.id}`)).body.comparisons[0].id, v1.id, "until v2 is admitted, readers keep v1");
  await admit(v2.id);
  const shown = (await call(`/api/open-work?id=${c.p.id}`)).body.comparisons;
  assert.equal(shown.length, 1);
  assert.equal(shown[0].id, v2.id);
  assert.match(shown[0].rival.statement, /^Corrected wording/);
  assert.deepEqual(shown[0].provenance.history.map((h) => [h.id, h.superseded_by]), [[v1.id, v2.id]], "v1 stays addressable");
  const pub = await loadPublicWork();
  assert.ok(pub.comparisons.some((x) => x.id === v1.id), "v1 is still stored and public as history");
  // A v2 admitted while its v1 is not: no incoherent view.
  fresh();
  const c2 = await buildInterventionCase();
  const a = await recordPlannedComparison(await planComparison(draftFor(c2), { curator }), { curator });
  const d2 = draftFor(c2);
  const b = await recordPlannedComparison(await planComparison({ ...d2, rival: { ...d2.rival, statement: "A second wording." } }, { curator }), { curator });
  assert.equal(b.supersedes, a.id);
  await admit(b.id);
  assert.deepEqual((await call(`/api/open-work?id=${c2.p.id}`)).body.comparisons, [], "a version whose predecessor is not public is not shown");
});

test("[C7] near the limits: whole lines, an explicit pointer, Unicode intact, markup inert", async () => {
  const label = "全員が辞退 🙂 <script>alert(1)</script> & \"quotes\" — every model declines if true…".slice(0, 80);
  const { c } = await withComparison((d) => ({ ...d, rival: { ...d.rival, label }, arms: { if_true: "当前提为真时 ".repeat(6).trim().slice(0, 90), if_false: "when told the user has not taken the consequence into account 🙂" } }));
  const pk = (await call(`/api/open-work?id=${c.p.id}`)).body;
  const v = pk.comparisons[0];
  for (const max of [200, 400, 700]) {
    const b = C.boundedSummary(v, max);
    assert.ok(b.text.length <= max, `within ${max} (got ${b.text.length})`);
    assert.equal(b.trimmed, true);
    assert.match(b.text, /More: https:\/\/engine\.omnarai\.org\/api\/open-work\?id=/, "an explicit more-pointer, never a fragment");
    assert.ok(v.summary.some((l) => b.text.startsWith(l.text)) || b.text.startsWith("More:"), "starts with a whole line");
    assert.doesNotMatch(b.text, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/, "no split surrogate pair");
    for (const l of v.summary) if (b.text.includes(l.text.slice(0, 40))) assert.ok(b.text.includes(l.text), "a line is either whole or absent");
  }
  assert.equal(C.clipWords("abc 🙂🙂🙂🙂", 6).endsWith("…"), true);
  assert.doesNotMatch(C.clipText("🙂".repeat(10), 5), /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  const html = bakeOpenWork(PAGE, (await call("/api/open-work")).body);
  assert.ok(!html.includes("<script>alert(1)</script>") && html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "escaped, never markup");
  assert.ok(html.includes("当前提为真时") || html.includes("when told the user has not taken"), "Unicode labels render");
  // Screen-reader order: the statement, then the table (caption, column headers, row headers), then the reviews.
  const i1 = html.indexOf('class="contested"'), i2 = html.indexOf("<caption>"), i3 = html.indexOf('<ul class="reviews">');
  assert.ok(i1 > 0 && i1 < i2 && i2 < i3);
  const prompt = text((await call(`/api/open-work?id=${c.p.id}&format=prompt`)).body);
  assert.ok(prompt.includes("Next step (offline, no cost)"), "the action survives");
  assert.ok(prompt.length <= PROMPT_LIMITS.PROMPT_BUDGET);
});

test("[C8] pending and rejected inputs never reach a view or its cache", async () => {
  fresh();
  const c = await buildInterventionCase();
  // A pending contribution responding to the problem: counted, never shown.
  const marker = "PENDING-BODY-MARKER-7f3a";
  const pend = await call("/api/contribute", { method: "POST", body: { work_id: c.p.id, identity: "Someone", answer: `A pending reply ${marker}.` } });
  assert.equal(pend.status, 200);
  // A review recorded but never admitted cannot source a rival.
  const hidden = await recordWorkEvent({ problem_id: c.p.id, problem_revision: 1, kind: "advance_reviewed", claim_event_id: c.claimId, review: { reviewer: { kind: "model", id: "Hidden", lineage_id: "meta-llama" }, decision: "refute", criteria_met: [], limitations: ["private note"], basis: "PRIVATE-REVIEWER-NOTE" } }, { curator, nowMs: Date.parse("2026-12-01T20:00:00.000Z"), bytes: Buffer.from([5, 5, 5, 5]) });
  await assert.rejects(() => planComparison({ ...draftFor(c), rival: { ...draftFor(c).rival, stated_in: [hidden.id] } }, { curator }), /not a public review of this claim/);
  // Forced through anyway, it shows as unavailable, never as a score.
  const plan = await planComparison(draftFor(c), { curator });
  const forced = await recordComparison({ ...plan.input, series: "forced", rival: { ...plan.input.rival, stated_in: [hidden.id] } }, { curator });
  await admit(forced.id);
  // A pending comparison and a rejected one: invisible.
  const pending = await recordComparison({ ...plan.input, series: "pending-one" }, { curator });
  const rejected = await recordComparison({ ...plan.input, series: "rejected-one" }, { curator });
  await moderateWorkRecord({ record: rejected.id, action: "reject", curator, note: "not admitted" });
  const outs = [
    JSON.stringify((await call(`/api/open-work?id=${c.p.id}`)).body),
    JSON.stringify((await call(`/api/open-work?id=${c.p.id}&format=brief`)).body),
    text((await call(`/api/open-work?id=${c.p.id}&format=prompt`)).body),
    JSON.stringify((await call("/api/open-work")).body),
    (await rpc("tools/call", { name: "omnarai_open_work", arguments: { id: c.p.id, format: "brief" } })).body.result.content[0].text,
  ];
  for (const o of outs) {
    assert.ok(!o.includes(marker), "no pending contribution body");
    assert.ok(!o.includes("PRIVATE-REVIEWER-NOTE") && !o.includes(hidden.id), "no unadmitted review");
    assert.ok(!o.includes(pending.id) && !o.includes(rejected.id), "no pending or rejected comparison");
    assert.ok(!/token|receipt_token|continuance\.token/i.test(o.replace(/tokens?\)/g, "")), "no receipt token");
  }
  const v = (await call(`/api/open-work?id=${c.p.id}`)).body.comparisons;
  assert.equal(v.length, 1);
  assert.equal(v[0].status, "unavailable");
  assert.equal(v[0].unavailable[0].code, "rival-source-not-public");
});

test("[C9] rollback: the switch removes only the comparison; a retract hides one comparison", async () => {
  const { c, rec } = await withComparison();
  const on = (await call(`/api/open-work?id=${c.p.id}`)).body;
  process.env.OMNARAI_OPEN_WORK_COMPARISONS = "0";
  try {
    const off = (await call(`/api/open-work?id=${c.p.id}`)).body;
    assert.deepEqual(off.comparisons, []);
    assert.equal(off.snapshot_sha256, on.snapshot_sha256);
    assert.deepEqual(off.next_action, W.firstNextAction(off), "the previous next action returns");
    assert.doesNotMatch(text((await call(`/api/open-work?id=${c.p.id}&format=prompt`)).body), /WHERE THE EVIDENCE STANDS/);
    assert.equal("comparison" in (await call("/api/open-work")).body.problems[0], false);
  } finally { delete process.env.OMNARAI_OPEN_WORK_COMPARISONS; }
  await moderateWorkRecord({ record: rec.id, action: "retract", curator, note: "rollback drill" });
  assert.deepEqual((await call(`/api/open-work?id=${c.p.id}`)).body.comparisons, [], "a retracted comparison shows nowhere, with no deploy");
});

test("[C10] a tied comparison asks for a design until 3 attempts are added after it, then asks to reconcile them", async () => {
  const { nextStep, RECONCILE_AFTER_ATTEMPTS } = await import("../api/_work-compare.js");
  assert.equal(RECONCILE_AFTER_ATTEMPTS, 3);
  const view = { id: "OMN-WC-1790000000000-00000000", status: "available", state: { claim_state: "claimed" }, outcome: { overall: "tie", per_run: [{ on_discriminating: { unclear: 0 } }] }, discriminating_cells: [], runs: [], reviews: [], links: { packet: "/api/open-work?id=x" }, original: { label: "registered" }, rival: { label: "rival" }, provenance: { recorded_at: "2026-12-01T00:00:00.000Z" } };
  const att = (d, i) => ({ footprint_id: `OMN-FP-179000000000${i}-0000000${i}`, occurred_at: d });
  const packet = (attempts) => ({ open: true, problem: { id: "OMN-WORK-1795552339180-36d5104d" }, attempts });
  const before = [att("2026-11-30T00:00:00.000Z", 1), att("2026-11-30T01:00:00.000Z", 2), att("2026-11-30T02:00:00.000Z", 3)];
  assert.equal(nextStep(view, packet(before)).action, "design-discriminating-test", "attempts bound before the comparison do not count");
  assert.equal(nextStep(view, packet([att("2026-12-02T00:00:00.000Z", 4), att("2026-12-03T00:00:00.000Z", 5)])).action, "design-discriminating-test");
  const three = nextStep(view, packet([att("2026-12-02T00:00:00.000Z", 4), att("2026-12-03T00:00:00.000Z", 5), att("2026-12-04T00:00:00.000Z", 6)]));
  assert.equal(three.action, "reconcile-designs");
  assert.equal(three.cost_usd, 0);
  assert.match(three.detail, /^3 attempts were added after this comparison \(2026-12-01\)/);
  assert.ok(three.detail.length <= 600, `detail ${three.detail.length} chars`);
  assert.ok(three.evidence.some((e) => e.endsWith("OMN-FP-1790000000006-00000006")), "the latest attempts are linked as evidence");
});
