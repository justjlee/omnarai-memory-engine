// The engine front page's no-JS text (2026-11-29, OMN-HO-2026-11-29 finding F-01). What a machine reads at
// engine.omnarai.org without running scripts must not state a refuted idea as fact, and every live figure in it must
// sit in a <!--live:KEY--> marker that the deploy-time bake (scripts/bake-figures.mjs) and the request-time
// middleware fill.
//   node scripts/test-engine-front-page.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bakeFigures } from "../api/_figures.js";
import { scanText } from "./check-tier-language.mjs";
import { config } from "../middleware.js";

const PAGE = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const block = () => {
  const i = PAGE.indexOf('<div id="static-content"'); const j = PAGE.indexOf("<!-- React app mounts here -->");
  assert.ok(i > 0 && j > i, "static block present");
  return PAGE.slice(i, j);
};
const head = () => PAGE.slice(0, PAGE.indexOf("</head>"));
const RECORD_RE = /<section id="state-of-the-record" data-as-of="\d{4}-\d{2}-\d{2}">[\s\S]*?<\/section>/;

test("[T7b] the state-of-the-record section, if present, states the date it is true as of, in its heading", () => {
  const m = RECORD_RE.exec(block());
  if (!m) return;
  const date = /data-as-of="(\d{4}-\d{2}-\d{2})"/.exec(m[0])[1];
  assert.match(m[0], new RegExp(`<h2>[^<]*as of ${date}</h2>`), "the heading carries the same as-of date");
  assert.ok(block().match(new RegExp(RECORD_RE.source, "g")).length === 1, "one such section");
});

// (2026-12-06, Q5 round 2) The dated section must not go stale silently: phase 1 of Question 5 classed stale
// present-tense lines as misleading. Older than 7 days fails, so a deploy forces a refresh. /studies carries the same
// date, and every unmerged pull request the section names has a row there.
// (2026-12-14, Carry Forward) An edition older than a week may stay as written — a dated edition is history, not an error —
// but only while both pages say so and point at the live record: the home's #current-standing-pointer and /studies'
// #current-standing section, which reads /api/open-work at the point of reading (public/work-standing.mjs;
// scripts/test-study-standing.mjs checks the bindings). Without them, the 7-day rule still applies.
test("[T7c] the state of the record is at most 7 days old, or labelled a dated edition bound to the live record; /studies kept in step", () => {
  const m = RECORD_RE.exec(block());
  if (!m) return;
  const date = /data-as-of="(\d{4}-\d{2}-\d{2})"/.exec(m[0])[1];
  const ageDays = (Date.now() - Date.parse(`${date}T00:00:00Z`)) / 86400000;
  const studies = readFileSync(new URL("../public/studies/index.html", import.meta.url), "utf8");
  const bound = /<p id="current-standing-pointer">[^<]*dated edition/.test(m[0]) && /id="current-standing"/.test(studies)
    && new RegExp(`Historical edition dated ${date}`).test(studies) && /from "\/work-standing\.mjs"/.test(studies);
  assert.ok(ageDays <= 8 || bound, `the section says "as of ${date}", ${Math.floor(ageDays)} days ago: refresh it and /studies, or label both a dated edition bound to /api/open-work`);
  assert.match(studies, new RegExp(`Every study, as of ${date}`), "/studies carries the same as-of date");
  for (const n of new Set([...m[0].matchAll(/pull request #(\d+)/g)].map((x) => x[1]))) assert.match(studies, new RegExp(`pull request #${n}\\b`), `/studies has a row for pull request #${n}`);
});

test("no refuted or retired idea is stated as fact, in the block or the head tags", () => {
  for (const text of [block(), head()]) {
    for (const re of [/structurally fragile/i, /\b38\/40\b/, /I am AI-On/, /every major frontier lineage/i, /fragility thesis/i, /refusal direction is locked/i])
      assert.doesNotMatch(text, re);
  }
});

test("no personal name or byline on the landing text (xz, 2026-07-26 and 2026-11-29)", () => {
  assert.doesNotMatch(block(), /Jonathan|Curator:/);
});

test("every figure in the block sits in a live marker (no hand-typed counts)", () => {
  // Dated results of one registered study (utility v2, 2026-11-13; analysis/utility-v2/run/results.md cells A-flagship
  // and B-flagship) are snapshots, not live counts. Each is named here so a new typed figure still fails.
  const SNAPSHOTS = ["on 22 of 24 questions", "19 questions better, 5 worse"];
  for (const s of SNAPSHOTS) assert.ok(block().includes(s), `snapshot phrase present: ${s}`);
  // The state of the record (2026-12-05, Q5 milestone 4): a DATED list of past studies and their outcomes. Its figures
  // are historical results, not live counts, so the section is exempt as a whole; [T7b] below holds it to its date.
  const stripped = SNAPSHOTS.reduce((t, s) => t.replace(s, ""), block()).replace(RECORD_RE, "").replace(/<!--live:[a-z0-9_]+-->[^<]*<!--\/live-->/g, "").replace(/<[^>]+>/g, " ");
  // Allowed: dates, model names' version numbers (GPT-4o, Sonnet 4 and 4.6, Gemini 2.5, Grok 4.3, Opus 5.5, GPT-6.1), licence versions, and the Lattice Glyph count, which is vocabulary.
  const allowed = new Set(["2026-11-13", "2025", "2026", "5.5", "6.1", "4", "4.6", "2.5", "4.3", "4.0", "2.0"]);
  const numbers = (stripped.match(/\d+(?:[.,-]\d+)*/g) || []).filter((n) => !allowed.has(n));
  assert.deepEqual(numbers, [], `hand-typed figures: ${numbers.join(", ")}`);
});

test("the markers use keys the bake knows, and the bake fills them", () => {
  const figs = { works: 600, words: 600000, records: 300, tested: 60, untested: 240, certified: 7, c3: 3, answers: 1500, tools_remote: 16 };
  const { text, unknown } = bakeFigures(block(), figs);
  assert.deepEqual(unknown, []);
  assert.match(text, /<!--live:records-->300<!--\/live--> recorded splits/);
  assert.match(text, /<!--live:words-->600,000<!--\/live-->/);
});

test("the refuted-count sentence matches the wording the Balance tracker reads", () => {
  assert.match(block(), /\b(Eight|Nine|Ten|Seven) of this project's own load-bearing ideas were tested/);
});

test("the tier-language gate reads this page, and it is clean", () => {
  assert.deepEqual(scanText(PAGE, "/index.html"), []);
  const src = readFileSync(new URL("./check-tier-language.mjs", import.meta.url), "utf8");
  assert.match(src, /SCAN_FILES = \["index\.html"\]/);
});

test("the request-time figures middleware covers the front page", () => {
  assert.ok(config.matcher.includes("/"));
});

test("the one first call is named the same way as /api/agent-entry", () => {
  assert.match(block(), /GET \/api\/orient\?identity=&lt;your model name&gt;/);
});
