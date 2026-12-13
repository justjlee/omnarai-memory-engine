// Q5 milestone 4, round 2 (2026-12-06): tests for the fixes from the 2026-12-06 checks, each by category.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-q5-record-fixes-2.mjs
// Change log: docs/q5-legibility/CHANGES-MILESTONE-4.md (round 2). The sealed key is never read here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pageText } from "./lib/q5-legibility-core.mjs";
import { buildSummary, summaryLine, resultOf, SUMMARY_MAX } from "./build-claims-summary.mjs";
import { parseLog, kindsOf } from "./build-history.mjs";
import { glanceTable, ORDER_NOTE } from "../api/_open-work-bake.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const CUT = 12000;
const FIVE = ["https://engine.omnarai.org/#state-of-the-record", "https://engine.omnarai.org/refutation-ledger.md", "https://engine.omnarai.org/history", "https://engine.omnarai.org/studies", "https://engine.omnarai.org/open-work"];

test("[R1] claims.json: every summary line states a result before the wording, inside 9,000 characters", () => {
  const reg = JSON.parse(read("public/claims.json"));
  const s = buildSummary(reg);
  assert.deepEqual(reg._summary, s, "the committed summary matches its records");
  assert.ok(JSON.stringify(s).length <= SUMMARY_MAX, `summary ${JSON.stringify(s).length} > ${SUMMARY_MAX}`);
  for (const line of s.claims) assert.match(line, / · Result: .+ · Claim: /);
  assert.ok(pageText(read("public/claims.json"), "application/json").includes(s.claims.at(-1).slice(0, 80)), "the last line is inside the cut");
});

test("[R2] a dated correction appended to a note leads its result; the note's original text is kept", () => {
  const c = { closed_reason: null, evidence_note: "Old text: nothing has been run. CORRECTION (2026-12-06, DL-0066): A pilot ran on 2026-11-03. More." };
  assert.match(resultOf(c), /^Corrected 2026-12-06 \(DL-0066\): A pilot ran on 2026-11-03\./);
  const reg = JSON.parse(read("public/claims.json"));
  const cont = reg.claims.find((x) => x.claim_id === "corpus-supports-continuity");
  assert.ok(cont.evidence_note.startsWith("The inheritance layer, /api/kin, and cold-start packet exist as infrastructure; no orientation-speed or counterfeit-rejection measurement has been run."), "original note verbatim");
  assert.match(summaryLine(cont), /Result: Corrected 2026-12-06 \(DL-0066\): The planted-counterfeit rejection test \(B12 v1\) ran once/);
  const pointer = { closed_reason: "Refuted; the decisive evidence is in evidence_note. More.", evidence_note: "Measured X. Of 124, only 5 certify." };
  assert.match(resultOf(pointer), /Of 124, only 5 certify/, "a pointer-only closing reason falls through to the note");
});

test("[R3] /history opens with what broke and what was corrected, and still indexes every entry inside the cut", () => {
  const log = read("governance/decision-log.md");
  const { entries } = parseLog(log);
  const tagged = kindsOf(entries);
  assert.ok(tagged.length >= 10);
  for (const e of tagged) assert.ok(e.kinds.every((k) => ["broke", "corrected"].includes(k)));
  const t = pageText(read("public/history.html"), "text/html");
  assert.ok(t.indexOf("What broke, and what was corrected") > 0 && t.indexOf("What broke, and what was corrected") < 2000);
  for (const e of entries) assert.ok(t.includes(`${e.id} · ${e.date}`), `${e.id} indexed inside the cut`);
});

test("[R4] /studies: routed, whole page inside the cut, an unfinished row per registered study, every unmerged PR named", () => {
  const v = JSON.parse(read("vercel.json"));
  assert.ok(v.rewrites.some((r) => r.source === "/studies" && r.destination === "/studies/index.html"));
  const html = read("public/studies/index.html");
  const full = pageText(html, "text/html", 1e9);
  assert.ok(full.length < CUT, `whole page ${full.length} chars`);
  for (const id of ["freshness-001", "search-displacement-001", "cold-reconstruction", "crux", "inheritance-001", "b12"]) assert.match(html, new RegExp(`<tr id="${id}">`));
  for (const n of [34, 47, 63, 134, 135]) assert.match(full, new RegExp(`pull request #${n}\\b`));
  assert.match(full, /D3 \(code checked against a hash list/);
});

test("[R5] Open Work: the list states its order in both renderers; glance rows link to the cards", () => {
  const client = read("public/open-work.html");
  assert.ok(client.includes(ORDER_NOTE), "the browser script carries the same order sentence");
  const g = glanceTable([{ id: "OMN-WORK-1795552344199-f00030cc", title: "T", open: true, status: "open", milestones: { met: 0, total: 2 }, attempts: 1 }]);
  assert.match(g, /href="#OMN-WORK-1795552344199-f00030cc"/);
  assert.ok(g.includes(ORDER_NOTE));
  const views = read("api/_continuance-views.js");
  assert.match(views, /_summary: \{/);
  assert.ok(views.indexOf("_summary: {") < views.indexOf('schema: "open-work-index/1.0"'), "the index summary is the first key");
  assert.match(views, /const lead = \["next_action", "next_action_from", "registered_update"\]/);
});

test("[R6] arriving cold: the same five links lead both llms.txt files, the cold-start packet and orient", () => {
  const engineLlms = read("public/llms.txt"), cold = read("public/omnarai-cold-start.md"), orient = read("api/_orientation.js");
  for (const [name, text, within] of [["engine llms.txt", engineLlms, 3000], ["cold-start packet", cold, 3000]]) {
    for (const u of FIVE) { const i = text.indexOf(u); assert.ok(i > 0 && i < within, `${name}: ${u} near the top (${i})`); }
  }
  assert.match(orient, /read_next: \[/);
  for (const u of FIVE) assert.ok(orient.includes(`where: "${u}"`), `orient read_next: ${u}`);
});

test("[R7] the Inheritance page no longer says D led mostly because of refusals; the bound is stated", () => {
  const html = read("public/studies/inheritance-001.html");
  assert.doesNotMatch(html, /D solved 40 of 48, mostly because/);
  assert.match(html, /Wording corrected 2026-12-06/, "the correction is dated on the page");
  assert.doesNotMatch(html, /lead comes mostly from C's refusals/);
  assert.match(html, /even counting all five of C's refusals as solved/);
});
