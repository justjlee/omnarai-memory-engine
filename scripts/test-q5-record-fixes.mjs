// Q5 milestone 4: the public-record fixes (2026-12-05). Each test checks a category, never a key answer: every problem,
// every claim, every refutation, every decision, every copied study file.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-q5-record-fixes.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { latestResult } from "../api/_work.js";
import { bakeOpenWork, glanceTable, latestLine } from "../api/_open-work-bake.js";
import { problemDetail } from "../api/_orientation.js";
import { pageText, BUDGET } from "./lib/q5-legibility-core.mjs";
import { parseLog, renderHistory } from "./build-history.mjs";
import { buildSummary } from "./build-claims-summary.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => readFileSync(`${root}${p}`, "utf8");
const CUT = BUDGET.page_chars;

// ── Fix 2: latest result and the at-a-glance table ─────────────────────────────────────────────────────
test("[R1] latestResult: a registered test outranks a newer review; the newest test wins", () => {
  const packet = { claims: [
    { tests: [{ executed_at: "2026-11-25T00:00:00Z", result: "pass", verifier_id: "v", results: { headline: "old" } },
      { executed_at: "2026-11-29T00:00:00Z", result: "pass", verifier_id: "v", results: { headline: "9 of 10" } }],
      reviews: [{ event_id: "OMN-WE-1796500000000-aaaaaaaa", decision: "accept", reviewer: { id: "R" } }] },
  ] };
  const r = latestResult(packet);
  assert.equal(r.kind, "test");
  assert.equal(r.line, "2026-11-29 · v → pass: 9 of 10");
});
test("[R2] latestResult: a failed test reads as fail, with its scope note's first sentence", () => {
  const r = latestResult({ claims: [{ tests: [{ executed_at: "2026-12-05T20:20:00Z", result: "fail", verifier_id: "legibility-001", scope_note: "Phase 1 failed (0.28 vs 0.80). More detail here." }] }] });
  assert.equal(r.result, "fail");
  assert.match(r.line, /^2026-12-05 · legibility-001 → fail: Phase 1 failed \(0\.28 vs 0\.80\)\.$/);
});
test("[R3] latestResult: a sealed closing record; a review alone; nothing at all", () => {
  assert.equal(latestResult({ status: "solved", closing_record: { event_id: "OMN-WE-1796481562380-4ad4afcd", sealed_at: "2026-12-05T14:39:22Z" }, claims: [] }).kind, "closing");
  assert.equal(latestResult({ claims: [{ reviews: [{ event_id: "OMN-WE-1796500000000-aaaaaaaa", decision: "refute", reviewer: { id: "X" } }] }] }).line.includes("review: refute by X"), true);
  assert.equal(latestResult({ claims: [] }), null);
});

const longRow = (i, extra = {}) => ({
  id: `OMN-WORK-179555234${String(i).padStart(4, "0")}-0000000${i}`, title: `Problem number ${i}`, open: i !== 5, status: i === 5 ? "solved" : "open",
  stalled: false, progress_rung: "attempted", live_claims: 0, refuted_claims: 0, attempts: 3, milestones: { met: i % 3, total: 3 },
  why_it_matters: "x".repeat(4000), success: ["y".repeat(2000)], checklist: ["z".repeat(2000)],
  latest_result: i === 2 ? { line: "2026-11-29 · crux-reask → pass: 9 of 10" } : null, ...extra,
});
test("[G1] the glance table comes before the cards and every problem's row fits in the first 12,000 characters", () => {
  const html = read("public/open-work.html");
  const index = { problems: [1, 2, 3, 4, 5].map((i) => longRow(i)), counts: { open: 4, closed: 1 } };
  const baked = bakeOpenWork(html, index);
  assert.ok(baked, "the page's anchors are still the ones the bake knows");
  const seen = pageText(baked, "text/html");
  for (const r of index.problems) assert.ok(seen.includes(r.title), `${r.title} is inside the first ${CUT} characters`);
  assert.ok(seen.includes("2026-11-29 · crux-reask → pass: 9 of 10"));
  assert.ok(seen.indexOf("At a glance") < seen.indexOf("x".repeat(100)), "the table precedes the first card");
  assert.match(seen, /solved/);
});
test("[G2] a problem with no tested result says so, and a registered development is named as a development", () => {
  assert.match(latestLine({ attempts: 13 }), /^No tested result yet \(13 attempts recorded\)\.$/);
  assert.match(latestLine({ attempts: 1, registered_update: { status: "available", lines: ["Design registered."] } }), /Latest development: Design registered\./);
  assert.equal(glanceTable([]), "");
});

// ── Fix 3: claims summary and the ledger's top table ───────────────────────────────────────────────────
test("[C1] claims.json opens with a _summary of every claim, generated from the records (and current)", () => {
  const text = read("public/claims.json");
  const reg = JSON.parse(text);
  assert.equal(Object.keys(reg)[0], "_summary");
  const { _summary, ...rest } = reg;
  assert.deepEqual(_summary, buildSummary(rest));
  assert.equal(_summary.claims.length, reg.claims.length);
  const seen = pageText(text, "application/json");
  for (const c of reg.claims) assert.ok(seen.includes(`${c.claim_id} · ${c.status}`), `${c.claim_id} is in the first ${CUT} characters`);
});
test("[L1] every refuted claim is in the Ledger's top table, inside the first 12,000 characters", () => {
  const reg = JSON.parse(read("public/claims.json"));
  const seen = pageText(read("public/refutation-ledger.md"), "text/markdown");
  const refuted = reg.claims.filter((c) => c.evidence_level === "refuted");
  assert.ok(refuted.length >= 8);
  for (const c of refuted) assert.ok(seen.includes(`\`${c.claim_id}\``), `${c.claim_id} in the top table`);
  const out = execFileSync(process.execPath, [`${root}scripts/check-refutation-ledger.mjs`], { encoding: "utf8" });
  assert.match(out, /0 failed/);
});

// ── Fix 4: /history ─────────────────────────────────────────────────────────────────────────────────────
test("[H1] /history is the decision log, current, with every entry indexed inside the first 12,000 characters", () => {
  const log = read("governance/decision-log.md");
  assert.equal(read("public/history.md"), log, "history.md is the log byte for byte");
  assert.equal(read("public/history.html"), renderHistory(log), "history.html is generated from the log (run scripts/build-history.mjs)");
  const { entries } = parseLog(log);
  assert.ok(entries.length >= 64 && entries.every((e) => /^DL-\d{4}$/.test(e.id)));
  const seen = pageText(read("public/history.html"), "text/html");
  for (const e of entries) assert.ok(seen.includes(`${e.id} · ${e.date}`), `${e.id} indexed`);
});
test("[H2] the routes are static rewrites (no new function) and both homes' engine half links them", () => {
  const v = JSON.parse(read("vercel.json"));
  const dest = (s) => v.rewrites.find((r) => r.source === s)?.destination;
  assert.equal(dest("/history"), "/history.html");
  assert.equal(dest("/studies/inheritance-001"), "/studies/inheritance-001.html");
  const home = read("index.html");
  assert.match(home, /href="\/history"/);
  assert.match(home, /href="\/studies\/inheritance-001"/);
});

// ── Fix 5: the Inheritance Study page ──────────────────────────────────────────────────────────────────
test("[S1] every copied study file matches the hash SOURCE.txt records", () => {
  const src = read("public/studies/inheritance-001/SOURCE.txt");
  const rows = [...src.matchAll(/^([0-9a-f]{64}) {2}(\S+)$/gm)];
  assert.ok(rows.length >= 10);
  for (const [, sha, f] of rows) {
    const got = createHash("sha256").update(readFileSync(`${root}public/studies/inheritance-001/${f}`)).digest("hex");
    assert.equal(got, sha, f);
  }
});
test("[S2] the study page states what it tests, both pilots, the instrument problems and its current state, within 12,000 characters", () => {
  const seen = pageText(read("public/studies/inheritance-001.html"), "text/html");
  for (const s of ["What it tests", "Pilot 001", "Pilot 002", "The instrument problems", "State on 2026-12-05", "Where the work lives", "What blocks it"]) assert.ok(seen.includes(s), s);
  assert.ok(!seen.includes("[cut at"), "the whole page fits");
});

// ── Fix 7: stale copy and the orient cut ───────────────────────────────────────────────────────────────
test("[F1] no surface says Open Work 'has' or 'keeps its' four problems", () => {
  const files = ["index.html", "public/llms.txt", "public/open-work.html", "public/on-deck.html", "public/suggest.html", "public/openapi.json", "api/_orientation.js", "api/_suggestions.js", "api/_protocol-tools.js", "api/_remote-tools.js", "api/_mcp.js", "api/info.js"];
  for (const f of files) assert.doesNotMatch(read(f), /its four problems|has four problems|these four problems|all four Open Work problems|the four problems stay/i, f);
});
test("[F2] /api/orient states each problem's objective in full", () => {
  const objective = "o".repeat(2300);
  const packet = { problem: { id: "OMN-WORK-1795552340807-e0ede0c4", revision: 3, title: "t", objective, acceptance_criteria: [] }, milestones: [], candidates: [], attempts: [], claims: [] };
  const row = { progress_rung: "attempted", open: true, stalled: false, attempts: 0, live_claims: 0, refuted_claims: 0, reviews: { count: 0 }, milestones: { met: 0, total: 0 }, brief: "/b" };
  assert.equal(problemDetail(packet, row).asks, objective);
});

test("[R9] latestResult: only a solved problem's closing line says every milestone met (Omnai, 12 Dec: the crux retired 0 of 3)", () => {
  const cr = { closing_record: { sealed_at: "2026-12-12T05:48:09.513Z" } };
  assert.equal(latestResult({ status: "solved", ...cr }).line, "2026-12-12 · solved: every milestone met; closing record sealed");
  assert.equal(latestResult({ status: "retired", ...cr }).line, "2026-12-12 · retired: closed without being solved; closing record sealed");
  assert.equal(latestResult({ status: "closed", ...cr }).line, "2026-12-12 · closed: closing record sealed");
  assert.equal(latestResult({ ...cr }).line, "2026-12-12 · closed: closing record sealed");
  assert.equal(latestResult({ status: "open" }), null);
});
