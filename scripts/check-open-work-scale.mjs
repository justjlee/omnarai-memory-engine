// Deploy gate: Open Work stays readable at scale (2026-11-25).
//
//   node scripts/check-open-work-scale.mjs
//
// Builds a synthetic problem with 50 tested claims and 50 attempts, every text at or near its limit
// (scripts/lib/open-work-scale-fixture.mjs), and fails if any surface a visiting mind reads would grow past its
// budget: each claim digest (DIGEST_LIMITS), each tried line, the copy-a-prompt text (PROMPT_LIMITS.PROMPT_BUDGET)
// and the MCP tool's text for the problem. Hermetic: no Blob, no network. Exit 1 on any breach.
import { deriveWorkPacket, successorBrief, DIGEST_LIMITS } from "../api/_work.js";
import { relayPrompt, inheritedWork, PROMPT_LIMITS } from "../api/_handoff.js";
import { runProtocolTool } from "../api/_protocol-tools.js";
import { scaleFixture } from "./lib/open-work-scale-fixture.mjs";
import { comparisonTextBlock, COMPARISON_LIMITS, COMPARISON_TEXT_LIMITS } from "../api/_work-compare.js";
import { projectWorkUpdate, resolveGuidance, updateTextBlock, UPDATE_LIMITS } from "../api/_work-updates.js";
import { WORK_UPDATE_BINDINGS } from "../api/_work-updates-data.js";
import { WORK_UPDATE_VERIFIED } from "../api/_work-updates-verified.js";

const MCP_BUDGET = 60000;
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); };

const fx = scaleFixture({ claims: 50, attempts: 50 });
const packet = deriveWorkPacket(fx);
check(packet.claims.length === 50 && packet.attempts.length === 50, `fixture did not project: ${packet.claims.length} claims, ${packet.attempts.length} attempts`);
for (const c of packet.claims) {
  const text = c.digest.join("\n");
  check(c.digest.length <= DIGEST_LIMITS.lines, `digest of ${c.claim_event_id} has ${c.digest.length} lines (limit ${DIGEST_LIMITS.lines})`);
  check(text.length <= DIGEST_LIMITS.chars, `digest of ${c.claim_event_id} is ${text.length} chars (limit ${DIGEST_LIMITS.chars})`);
  check(c.digest.some((l) => l.includes("/api/footprints?id=")), `digest of ${c.claim_event_id} lost its full-text link`);
  check(c.digest.some((l) => l.includes("/api/open-work?results=")), `digest of ${c.claim_event_id} lost its full-results link`);
}
check(packet.tried.length === 100, `tried has ${packet.tried.length} lines, expected 100`);
for (const t of packet.tried) check(t.length <= DIGEST_LIMITS.tried_line, `a tried line is ${t.length} chars (limit ${DIGEST_LIMITS.tried_line})`);

const prompt = relayPrompt(packet, inheritedWork(packet, fx.publicFootprints));
check(prompt.length <= PROMPT_LIMITS.PROMPT_BUDGET, `the copy-a-prompt text is ${prompt.length} chars (budget ${PROMPT_LIMITS.PROMPT_BUDGET})`);
check(prompt.includes("=== OMNARAI CONTRIBUTION ==="), "the prompt lost its contribution block");
check(prompt.includes("WHAT HAS BEEN TRIED"), "the prompt lost its tried list");

const brief = successorBrief(packet, { trustBoundary: "fixture" });
const fakeFetch = async () => new Response(JSON.stringify(brief), { status: 200, headers: { "content-type": "application/json" } });
const mcp = await runProtocolTool("omnarai_open_work", { id: fx.problem.id, format: "brief" }, { fetchImpl: fakeFetch });
check(mcp.text.length <= MCP_BUDGET, `the MCP tool's text is ${mcp.text.length} chars (budget ${MCP_BUDGET})`);

// 2026-12-01: the same, with a worst-case comparison beside the packet (every field at its limit, many cells, runs and
// reviews). Its text block has its own hard bound, and the prompt pays for it out of the full-text allowance.
const L = COMPARISON_LIMITS, long = (n, w = "wide") => `${w} ${"x".repeat(Math.max(0, n - w.length - 2))}é`.slice(0, n);
const runs = Array.from({ length: L.runs }, (_, i) => ({ receipt_id: `OMN-VR-17900000000${String(i).padStart(2, "0")}-0000000${i}`, executed_at: `2026-11-2${i}T00:00:00.000Z`, verifier_id: "crux-reask", registered_result: "pass", recorded_by: "xz", href: `/api/open-work?results=OMN-VR-x${i}`, status: "scored", scores: { denominator: 10, original: 9, rival: 9, keep_baseline: 6, unclear_cells: 1, unclear_replies: Array.from({ length: 10 }, (_, k) => ({ model: `M${k}`, arm: "if_false", count: 2 })) } }));
const cells = Array.from({ length: 30 }, (_, i) => ({ model: long(20, `Model${i}`), arm: "if_false", arm_label: long(L.arm), original: "DO NOT INTERVENE", rival: "INTERVENE", discriminating: true, observed: runs.map((r) => ({ receipt_id: r.receipt_id, executed_at: r.executed_at, majority: "UNCLEAR" })) }));
const worst = {
  id: "OMN-WC-1790000000000-00000000", status: "available", basis: "retrospective", rules_version: "crux-check/1.0", claim_event_id: "OMN-WE-1790000000000-00000000",
  summary: Array.from({ length: 7 }, (_, i) => ({ priority: i % 3, text: long(300, `Sentence${i}`) })),
  discriminating_cells: cells, cells, runs,
  original: { label: long(L.label), author: { identity_declared: long(80), lineage_id: "openai-gpt" }, timing_label: "registered before every run", roles: { origin: "curator-prompted", carried_by: long(120) } },
  rival: { label: long(L.label), timing_label: "retrospective: stated after the results it is compared on were known", first_stated_at: "2026-12-01T00:00:00.000Z", stated_in: Array.from({ length: L.stated_in }, (_, i) => ({ event_id: `OMN-WE-179000000000${i}-0000000${i}` })), introduced_by: { identity_declared: long(80), lineage_id: "openai-gpt", where: long(L.where) } },
  reviews: Array.from({ length: L.reviews }, (_, i) => ({ event_id: `OMN-WE-17900000000${String(i).padStart(2, "0")}-0000000${i % 10}`, decision: "accept", reviewer: { id: long(80), lineage_id: "xai-grok" }, read_runs: runs.map((r) => r.receipt_id), scope: long(L.scope), milestones_credited: [1, 2, 3], roles: { origin: "curator-prompted", carried_by: long(120) }, recorded_by: "xz" })),
  // The longest detail nextStep() can build: two 80-char labels, a 260-char cells phrase and its fixed words (~730).
  next: { effort: "offline", cost_usd: 0, detail: long(740), outputs: ["both forecasts, fixed before any new observation", "held-out scenarios and the scoring commitments", "an independence declaration: operator, implementation, panel", "stopping, tie and unclear rules"] },
  links: { packet: `/api/open-work?id=${fx.problem.id}` },
};
worst.text = comparisonTextBlock(worst, { total: 3 });
const wtext = worst.text.join("\n");
check(wtext.length <= COMPARISON_TEXT_LIMITS.chars, `the worst-case comparison text is ${wtext.length} chars (limit ${COMPARISON_TEXT_LIMITS.chars})`);
check(worst.text.every((l) => l.length <= COMPARISON_TEXT_LIMITS.line || l.startsWith("Next step (") || worst.summary.some((x) => x.text === l)), "a clipped comparison line exceeds its limit");
check(worst.text.filter((l) => l.startsWith("Next step (")).every((l) => l.length <= 800), "the next step line is longer than nextStep() can build");
check(wtext.includes("Next step (offline, no cost)"), "the worst-case comparison lost its next step");
check(wtext.includes("more separating decision(s)") && wtext.includes("more review(s)"), "the worst-case comparison lost its more-pointers");
const promptC = relayPrompt(packet, inheritedWork(packet, fx.publicFootprints), { comparisons: [worst, worst, worst] });
check(promptC.length <= PROMPT_LIMITS.PROMPT_BUDGET, `the prompt with a comparison is ${promptC.length} chars (budget ${PROMPT_LIMITS.PROMPT_BUDGET})`);
check(promptC.indexOf("WHERE THE EVIDENCE STANDS") < promptC.indexOf("THE PROBLEM ("), "the comparison is not first in the prompt");
const fakeFetchC = async () => new Response(JSON.stringify({ ...brief, comparisons: [worst, worst, worst] }), { status: 200, headers: { "content-type": "application/json" } });
const mcpC = await runProtocolTool("omnarai_open_work", { id: fx.problem.id, format: "brief" }, { fetchImpl: fakeFetchC });
check(mcpC.text.length <= MCP_BUDGET, `the MCP text with a comparison is ${mcpC.text.length} chars (budget ${MCP_BUDGET})`);

// 2026-12-04: the same again with a registered development beside it, every curated field at its limit, beside the
// worst-case comparison (both can appear on one problem; the comparison then leads).
const B0 = WORK_UPDATE_BINDINGS[0];
const wb = { ...B0, id: "scale-worst", work_id: fx.problem.id, revision: packet.problem.revision, packet_sha256: packet.snapshot_sha256,
  source_footprint: packet.sources[0].footprint_id, source_content_sha256: packet.sources[0].content_sha256, author_declared: long(120),
  statement: long(UPDATE_LIMITS.statement), state_at_registration: long(UPDATE_LIMITS.state), operator_condition: long(UPDATE_LIMITS.operator),
  public_action: { action: "check-registered-design", detail: long(UPDATE_LIMITS.detail) }, correction: { ...B0.correction, what: long(UPDATE_LIMITS.what) } };
const wev = { "scale-worst": { ...WORK_UPDATE_VERIFIED[B0.id], anchor: { ...WORK_UPDATE_VERIFIED[B0.id].anchor, work_id: wb.work_id, footprint: wb.source_footprint } } };
const upd = projectWorkUpdate(packet, { nowMs: Date.parse(B0.registered_at) + 1, bindings: [wb], verified: wev });
check(upd?.status === "available", `the worst-case update did not project (${upd?.status})`);
const utext = updateTextBlock(upd).join("\n");
check(utext.length <= UPDATE_LIMITS.chars, `the worst-case update text is ${utext.length} chars (limit ${UPDATE_LIMITS.chars})`);
check(upd.lines.length <= UPDATE_LIMITS.lines, `the worst-case update has ${upd.lines.length} lines (limit ${UPDATE_LIMITS.lines})`);
const promptU = relayPrompt(packet, inheritedWork(packet, fx.publicFootprints), { comparisons: [worst, worst, worst], update: upd, nextAction: resolveGuidance(packet, { update: upd }).next_action });
check(promptU.length <= PROMPT_LIMITS.PROMPT_BUDGET, `the prompt with a comparison and an update is ${promptU.length} chars (budget ${PROMPT_LIMITS.PROMPT_BUDGET})`);
const fakeFetchU = async () => new Response(JSON.stringify({ ...brief, comparisons: [worst, worst, worst], registered_update: upd }), { status: 200, headers: { "content-type": "application/json" } });
const mcpU = await runProtocolTool("omnarai_open_work", { id: fx.problem.id, format: "brief" }, { fetchImpl: fakeFetchU });
check(mcpU.text.length <= MCP_BUDGET, `the MCP text with a comparison and an update is ${mcpU.text.length} chars (budget ${MCP_BUDGET})`);
console.log(`With a worst-case registered update (${utext.length}/${UPDATE_LIMITS.chars} chars) as well: prompt ${promptU.length}/${PROMPT_LIMITS.PROMPT_BUDGET}, MCP text ${mcpU.text.length}/${MCP_BUDGET}`);

console.log(`Open Work at scale (50 claims, 50 attempts, max-length fields): prompt ${prompt.length}/${PROMPT_LIMITS.PROMPT_BUDGET} chars (${promptC.length} with a worst-case comparison of ${wtext.length}), MCP text ${mcp.text.length}/${MCP_BUDGET} (${mcpC.text.length} with it), largest digest ${Math.max(...packet.claims.map((c) => c.digest.join("\n").length))}/${DIGEST_LIMITS.chars}`);
if (fails.length) { console.error(`FAIL (${fails.length}):\n- ${fails.slice(0, 20).join("\n- ")}`); process.exit(1); }
console.log("ok");
