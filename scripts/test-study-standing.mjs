// Studies and history: dated editions stay dated, current standing is read at the point of reading (2026-12-14,
// Carry Forward step 1). Hermetic: no network, no storage.
//
//   [S1] /studies binds exactly the confirmed study anchors to their Open Work IDs, each with a dated edition and the
//        canonical link; the engine home's dated section names the same three IDs.
//   [S2] the slots read back from a rendered page agree with the index they were filled from (work-display/1 audit).
//   [S3] REGRESSION: a page filled from an OLDER index is caught as stale against a newer one (status and counts).
//   [S4] a failed read, a malformed index and a missing record leave the dated text alone and never say "current".
//   [S5] solved, retired, waiting and a finding are worded differently.
//   [S6] history: the generated files match the log, and one appended decision makes the check fail.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fillStanding, standingOf, standingLabel, declarationOf, rowsOf } from "../public/work-standing.mjs";
import { auditDisplay } from "./lib/work-display.mjs";
import { renderHistory } from "./build-history.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => readFileSync(`${root}${p}`, "utf8");
const BINDINGS = {
  "freshness-001": "OMN-WORK-1795552344199-f00030cc",
  "cold-reconstruction": "OMN-WORK-1796483167585-e6e4ef2d",
  crux: "OMN-WORK-1795552339180-36d5104d",
};
const H = (c) => c.repeat(64);

// A minimal element: enough of the DOM for fillStanding (dataset, attributes, text, children).
class El {
  constructor(tag = "span", attrs = {}) { this.tagName = tag; this.children = []; this.attrs = { ...attrs }; this.dataset = {}; for (const [k, v] of Object.entries(attrs)) if (k.startsWith("data-")) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v; }
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return this.attrs[k]; }
  replaceChildren(...c) { this.children = c; }
  append(...c) { this.children.push(...c); }
  set textContent(t) { this.children = [String(t)]; }
  get textContent() { return this.children.map((c) => (typeof c === "string" ? c : c.textContent)).join(""); }
  links() { return this.children.filter((c) => c instanceof El && c.tagName === "a").map((a) => a.attrs.href); }
}
const ATTR_RE = /([\w-]+)(?:="([^"]*)")?/g;
/** The page's real bound slots, parsed from its HTML: every <span data-standing …>. */
function pageOf(html) {
  const slots = [...html.matchAll(/<span (data-standing[^>]*)>/g)].map((m) => {
    const attrs = {};
    for (const [, k, v] of m[1].matchAll(ATTR_RE)) attrs[k] = v ?? "";
    return new El("span", attrs);
  });
  return {
    slots,
    doc: { querySelectorAll: (sel) => (sel === "[data-standing][data-work-id]" ? slots.filter((s) => "data-work-id" in s.attrs) : []), createElement: (t) => new El(t), createTextNode: (t) => t },
  };
}
const row = (id, over = {}) => ({
  id, revision: 3, title: `Problem ${id}`, status: "open", open: true, stalled: false, snapshot_sha256: H("a"),
  milestones: { met: 0, total: 2 }, as_of: "2026-12-06T00:00:00.000Z",
  next_action: { action: "attempt", detail: "Do the next thing." }, next_action_from: { kind: "packet", id, revision: 3 }, latest_result: null, ...over,
});
const indexOf = (rows, extra = {}) => ({ schema: "open-work-index/1.0", count: rows.length, problems: rows, ...extra });
const OLD = indexOf(Object.values(BINDINGS).map((id) => row(id)));
const NOW = indexOf([
  row(BINDINGS["freshness-001"], { status: "solved", open: false, milestones: { met: 2, total: 2 }, snapshot_sha256: H("b"), as_of: "2026-12-13T17:28:28.318Z",
    next_action: { action: "read-closing-record", detail: "Solved." }, latest_result: { kind: "test", result: "pass", at: "2026-12-13T17:28:10.210Z", receipt_id: "OMN-VR-1797182890210-441e4fbc" } }),
  row(BINDINGS["cold-reconstruction"], { status: "solved", open: false, milestones: { met: 4, total: 4 }, snapshot_sha256: H("c"), next_action: { action: "read-closing-record", detail: "Solved." } }),
  row(BINDINGS.crux, { status: "retired", open: false, milestones: { met: 0, total: 3 }, snapshot_sha256: H("d"), next_action: { action: "read-closing-record", detail: "Retired." } }),
]);
const declare = (slots, surface = "/studies") => ({ schema: "work-display/1", rows: slots.map((s) => declarationOf(s, `${surface} #${slots.indexOf(s)}`)) });

test("[S1] /studies binds the confirmed anchors, each dated, each linked; the engine home names the same IDs", () => {
  const html = read("public/studies/index.html");
  const { slots } = pageOf(html);
  const ids = new Set(slots.map((s) => s.dataset.workId));
  assert.deepEqual([...ids].sort(), Object.values(BINDINGS).sort(), "exactly the three confirmed bindings");
  for (const [anchor, id] of Object.entries(BINDINGS)) {
    const tr = new RegExp(`<tr id="${anchor}"><td>[^]*?</td><td><p class="now"><span data-standing data-standing-state="static" data-work-id="${id}" data-as-of="2026-12-06" data-current-link="/open-work#${id}" data-dated-below="true">`).exec(html);
    assert.ok(tr, `${anchor}: the dated row opens with its edition date and the canonical link`);
    assert.equal(slots.filter((s) => s.dataset.workId === id).length, 2, `${anchor}: one line in the current list and one at the row`);
    assert.match(html, new RegExp(`<a href="#${anchor}">`), `${anchor}: the current list links to its dated row`);
  }
  for (const s of slots) {
    assert.equal(s.dataset.standingState, "static", "static until read: the HTML itself never claims a current status");
    assert.equal(s.dataset.currentLink, `/open-work#${s.dataset.workId}`);
  }
  assert.match(html, /Historical edition dated 2026-12-06/);
  assert.match(html, /<script type="module">\s*import \{ fillStanding \} from "\/work-standing\.mjs";/);
  // The static (no-JS) text never states a status for a bound problem.
  const section = html.slice(html.indexOf('id="current-standing"'), html.indexOf('<h2 id="unfinished">'));
  const staticText = section.slice(section.indexOf("<ul>"), section.indexOf("</ul>"));
  assert.doesNotMatch(staticText, /\b(solved|retired|not run|of \d+ milestones)\b/i);
  const home = read("index.html");
  const pointer = /<p id="current-standing-pointer">[\s\S]*?<\/p>/.exec(home)?.[0] || "";
  for (const id of Object.values(BINDINGS)) assert.match(pointer, new RegExp(`/open-work#${id}`), `home names ${id}`);
});

test("[S2] what the page rendered agrees with the index it read", async () => {
  const { slots, doc } = pageOf(read("public/studies/index.html"));
  const status = new El("p");
  const out = await fillStanding(doc, { surface: "/studies", index: NOW, status });
  assert.equal(out.state, "current");
  assert.equal(out.filled, 6);
  assert.equal(status.dataset.state, "current");
  const audit = auditDisplay(NOW, declare(slots));
  assert.deepEqual(audit.failures, []);
  const fresh = slots.find((s) => s.dataset.workId === BINDINGS["freshness-001"]);
  assert.match(fresh.textContent, /^Now: Solved: every milestone is met\. A solved problem is a closed record, not a scientific finding\. 2 of 2 milestones met\. Record as of 2026-12-13, revision 3\. Latest registered test: pass, 2026-12-13\./);
  assert.ok(fresh.links().includes("https://github.com/justjlee/omnarai-memory-engine/blob/8813f5386b9ca7fbd8ec4fca55881887fc77cbc4/analysis/freshness-001/run-2/results.json"), "published file at its pinned commit");
  assert.ok(!fresh.links().some(url => url.includes("?results=")), "no result bundle for this receipt");
  assert.ok(fresh.links().includes(`/open-work#${BINDINGS["freshness-001"]}`));
  const atRow = slots.filter((s) => s.dataset.workId === BINDINGS["freshness-001"]);
  assert.ok(atRow.some((s) => s.textContent.endsWith("Below, as written on 2026-12-06:")), "the row's Now line says the text under it is dated");
  assert.ok(atRow.some((s) => !s.textContent.includes("Below, as written")), "the list line does not");
  // A historical declaration is checked for its date and link only.
  const hist = { schema: "work-display/1", rows: Object.entries(BINDINGS).map(([a, id]) => ({ surface: `/studies#${a}`, id, mode: "historical", as_of: "2026-12-06", current_link: `/open-work#${id}` })) };
  assert.equal(auditDisplay(NOW, hist).failures.length, 0);
  assert.equal(auditDisplay(NOW, { ...hist, rows: [{ ...hist.rows[0], as_of: "6 Dec" }] }).failures.length, 1, "an undated historical row fails");
});

test("[S3] REGRESSION: output rendered from an older record is caught as stale", async () => {
  const { slots, doc } = pageOf(read("public/studies/index.html"));
  await fillStanding(doc, { surface: "/studies", index: OLD });
  const { failures } = auditDisplay(NOW, declare(slots));
  assert.ok(failures.some((f) => f.endsWith("differs on status")), failures.join("; "));
  assert.ok(failures.some((f) => f.endsWith("differs on met")));
  assert.ok(failures.some((f) => f.endsWith("differs on packet")));
  // The same check on the unfilled page: a static slot is historical, never current.
  const plain = pageOf(read("public/studies/index.html"));
  assert.ok(declare(plain.slots).rows.every((d) => d.mode === "historical"));
});

test("[S4] failures never read as current", async () => {
  for (const fetchImpl of [async () => ({ ok: false }), async () => { throw new Error("offline"); }, async () => ({ ok: true, json: async () => ({ schema: "nope" }) })]) {
    const { slots, doc } = pageOf(read("public/studies/index.html"));
    const status = new El("p");
    const out = await fillStanding(doc, { surface: "/studies", fetchImpl, status });
    assert.equal(out.state, "unavailable");
    assert.equal(status.dataset.state, "unavailable");
    assert.match(status.textContent, /nothing below is described as current/);
    assert.ok(slots.every((s) => s.dataset.standingState === "static"), "dated text is left exactly as it was");
  }
  const { slots, doc } = pageOf(read("public/studies/index.html"));
  const partial = indexOf(NOW.problems.slice(1), { unavailable: ["comparisons"] });
  const status = new El("p");
  const out = await fillStanding(doc, { index: partial, status });
  assert.equal(out.state, "partial");
  assert.match(status.textContent, /Some context could not be read \(comparisons\)/);
  assert.match(status.textContent, /not in the public list right now/);
  assert.ok(slots.filter((s) => s.dataset.workId === BINDINGS["freshness-001"]).every((s) => s.dataset.standingState === "missing"));
  assert.throws(() => rowsOf(indexOf([row("not-an-id")])));
  // The fetch is same-origin, credential-free and uncached.
  let seen;
  await fillStanding(pageOf(read("public/studies/index.html")).doc, { fetchImpl: async (u, o) => { seen = { u, o }; return { ok: true, json: async () => NOW }; } });
  assert.equal(seen.u, "/api/open-work");
  assert.equal(seen.o.credentials, "omit");
  assert.equal(seen.o.cache, "no-store");
});

test("[S5] solved, retired, waiting, stalled and a finding are different words", () => {
  const solved = standingLabel(NOW.problems[0]);
  const retired = standingLabel(NOW.problems[2]);
  const waiting = standingLabel(row(BINDINGS.crux, { next_action: { action: "wait-for-curator", detail: "x" } }));
  const stalled = standingLabel(row(BINDINGS.crux, { stalled: true }));
  assert.equal(new Set([solved, retired, waiting, stalled, standingLabel(row(BINDINGS.crux))]).size, 5);
  assert.match(solved, /not a scientific finding/);
  assert.doesNotMatch(retired, /^Solved/);
  assert.match(retired, /without being solved/);
  assert.equal(standingOf(row(BINDINGS.crux, { latest_result: { kind: "test", result: "pass", receipt_id: "../../etc" } })).latest.href, null, "a malformed receipt id is never linked");
});

test("[S6] history matches the log, and one new decision makes it stale", () => {
  const log = read("governance/decision-log.md");
  assert.equal(read("public/history.html"), renderHistory(log), "run: node scripts/build-history.mjs");
  assert.equal(read("public/history.md"), log);
  const next = `${log.trimEnd()}\n\n## DL-9999 · 2026-12-14 · A fixture decision\n\n- Decision: none (test only).\n`;
  assert.notEqual(renderHistory(next), read("public/history.html"), "an appended decision changes the rendered page, so --check fails");
  // The deploy gate runs the check (a stale history can no longer ship silently).
  assert.match(read("scripts/deploy.sh"), /node scripts\/build-history\.mjs --check/);
});

test("[S7] no guessed bundles, fallback pinned to a unique pair", async () => {
  const { latestResult } = await import("../api/_work.js");
  const receipt_id = "OMN-VR-1797182890210-441e4fbc";
  const base = {executed_at: "2026-12-13T17:28:10.210Z", result:"pass", receipt_id};
  const get = (fields={}, id=BINDINGS.crux) => standingOf(row(id,{latest_result:latestResult({claims:[{tests:[{...base,...fields}]}]})})).latest.href;
  assert.equal(get(),null);
  assert.equal(get({results:{headline:"Test bundle"}}),"/api/open-work?results="+receipt_id);
  assert.equal(get({receipt_id:receipt_id.slice(0,-1)+"d"},BINDINGS["freshness-001"]),null);
  assert.match(get({},BINDINGS["freshness-001"]),/^https:\/\/github.com\/justjlee\//);
});
