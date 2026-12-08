// Hermetic drift-gate test for public record sync and cold-arrival legibility ($0, offline).
//   node scripts/test-record-sync.mjs
// Verifies that generated and hand-maintained cold-arrival surfaces stay in sync with
// governance/decision-log.md, public/claims.json, public/batches.json, and the 12,000-character
// cold-arrival fetch cut (BUDGET.page_chars).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BUDGET, pageText } from "./lib/q5-legibility-core.mjs";
import { buildSummary, SUMMARY_MAX } from "./build-claims-summary.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const CUT = BUDGET.page_chars; // 12,000

test("[SYNC-1] public/studies/index.html fits strictly under 12,000 rendered characters with no truncation", () => {
  const html = read("public/studies/index.html");
  const full = pageText(html, "text/html", 1e9);
  assert.ok(full.length < CUT, `public/studies/index.html rendered length ${full.length} >= ${CUT} (exceeds cold-arrival cut)`);
  const cutView = pageText(html, "text/html", CUT);
  assert.ok(!cutView.includes("[cut at"), "public/studies/index.html must not be cut at 12,000 characters");
});

test("[SYNC-2] public/studies/index.html reflects DL-0067 (Q5 Phase 2 complete / Solved #2) and keeps index.html date sync", () => {
  const log = read("governance/decision-log.md");
  const hasDl67 = /^## DL-0067\b/m.test(log);
  assert.equal(hasDl67, true, "governance/decision-log.md includes DL-0067");

  const studiesHtml = read("public/studies/index.html");
  const studiesText = pageText(studiesHtml, "text/html", 1e9);

  // Q5 row sits under #finished, not #unfinished, and reflects DL-0067 Phase 2 completion
  const unfinishedIdx = studiesHtml.indexOf('<h2 id="unfinished">');
  const finishedIdx = studiesHtml.indexOf('<h2 id="finished">');
  const q5Idx = studiesHtml.indexOf('<tr id="cold-reconstruction">');
  assert.ok(unfinishedIdx > 0 && finishedIdx > unfinishedIdx, "unfinished and finished sections present");
  assert.ok(q5Idx > finishedIdx, "cold-reconstruction row moved to #finished after DL-0067");
  assert.match(studiesText, /DL-0067/);
  assert.match(studiesText, /Solved #2/);
  assert.match(studiesText, /Phase 2/i);
  assert.match(studiesText, /legibility-001-rerun/);
  assert.doesNotMatch(studiesText, /Cold reconstruction.*3 of 4 milestones/);

  // Date sync with index.html state-of-the-record
  const home = read("index.html");
  const m = /<section id="state-of-the-record" data-as-of="(\d{4}-\d{2}-\d{2})">/.exec(home);
  assert.ok(m, "index.html carries state-of-the-record data-as-of date");
  assert.match(studiesHtml, new RegExp(`Every study, as of ${m[1]}`), "studies page as-of date matches index.html");
  assert.match(
    studiesHtml,
    new RegExp(`<h2 id="operational-record">Operational &amp; API record \\(as of ${m[1]}\\)<\\/h2>`),
    "Operational & API record section carries as-of date synced with index.html"
  );
});

test("[SYNC-3] public/studies/index.html carries the dated Operational & API record and C1-C6 verbatim wording inside the 12,000-char cut", () => {
  const html = read("public/studies/index.html");
  const home = read("index.html");
  const m = /<section id="state-of-the-record" data-as-of="(\d{4}-\d{2}-\d{2})">/.exec(home);
  assert.ok(m, "index.html carries state-of-the-record data-as-of date");
  const asOf = m[1];

  const text = pageText(html, "text/html", CUT);
  const plainHtml = html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&");
  const required = [
    `Operational & API record (as of ${asOf})`,
    "DL-0041",
    "DL-0042",
    "elicit-001",
    "elicit-002",
    "cert-001",
    "DL-0044",
    "/limitations.md",
    "pull request #47",
    "pull request #136",
    "MULTIPLE_PROGRAM_BLOCKS",
    "automated-test",
    "model_resolved",
  ];
  for (const token of required) {
    assert.ok(text.includes(token), `public/studies/index.html missing "${token}" within the first ${CUT} chars`);
  }

  // C1-C6 verbatim wording (exact match in rendered HTML, and present inside the 12,000-char pageText cut)
  const verbatimConditions = [
    // C1 (Q7)
    "Answer: the fixes did not close the gap. Scores rose, but with every session flagged under D8 the rise is not cleanly attributable to the fixes alone.",
    // C2 (B5, B2)
    "none cleared a certification tier (all C0)",
    "the literal \\n",
    // C3 (G2, G3)
    "gave up after six attempts",
    "the run returned 200 with committed:false",
    // C4 (O2, O8)
    "(automated-test added by PR #64)",
    "prefer the x-omnarai-receipt header; ?receipt= still works, with a notice",
    // C5 (L3, finding 2)
    "results 1e02ba5, preregistered in ca60368; wording, not position; no decision recorded",
    // C6 (I3)
    "all 376 stored producer outputs that contain a program block",
  ];
  const cutTight = text.replace(/\(\s+/g, "(").replace(/\s+([,;:.)])/g, "$1");
  for (const phrase of verbatimConditions) {
    assert.ok(plainHtml.includes(phrase), `public/studies/index.html missing verbatim condition phrase "${phrase}"`);
    assert.ok(cutTight.includes(phrase), `public/studies/index.html missing "${phrase}" within the first ${CUT} chars`);
  }

  // Every completed batch in public/batches.json is surfaced on /studies
  const batches = JSON.parse(read("public/batches.json")).batches;
  for (const b of batches.filter((x) => x.status === "run")) {
    assert.ok(text.includes(b.id), `run batch ${b.id} missing from /studies within the first ${CUT} chars`);
  }
});

test("[SYNC-4] public/claims.json _summary and public/refutation-ledger.md stay in sync and inside the 12,000-char cut", () => {
  const claimsRaw = read("public/claims.json");
  const reg = JSON.parse(claimsRaw);
  assert.equal(Object.keys(reg)[0], "_summary");
  const { _summary, ...rest } = reg;
  assert.deepEqual(_summary, buildSummary(rest), "public/claims.json _summary drifted from claims records");
  assert.ok(JSON.stringify(_summary).length <= SUMMARY_MAX, `_summary exceeds ${SUMMARY_MAX} chars`);

  const ledgerText = pageText(read("public/refutation-ledger.md"), "text/markdown", CUT);
  for (const c of reg.claims.filter((x) => x.evidence_level === "refuted")) {
    assert.ok(ledgerText.includes(`\`${c.claim_id}\``), `refuted claim ${c.claim_id} missing from refutation-ledger.md first ${CUT} chars`);
  }
});
