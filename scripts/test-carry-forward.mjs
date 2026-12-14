// Carry Forward (2026-12-14): the projection, the page, the offline method, the build and the routes. Hermetic: no
// network, no storage. Ported from the Carry Forward kit's tests (core + client) and extended for the engine edition.
// The fixtures are the kit's FICTIONAL preview records (carry-forward/test-fixtures/), used here only.
//
//   node --test scripts/test-carry-forward.mjs
//
//   [P*] projection: lanes, holds, cautions, refusals of inconsistent records, guidance pins, privacy, deltas
//   [L*] the plain-language layer: every engine step and caution has plain words; changes never upgrade a claim
//   [U*] the installed page with a fake DOM: same-origin reads, no sample data, grouped list, deep link, one plain next
//        step, Check for changes, Save my place (this browser only), a saved file, the public status lookup, the practice
//   [M*] the offline method: pinned, self-contained, a table a person fills in, plain verdicts, the local report
//   [G*] the build gate, the fixture scan, the manifest, the machine route, the routes and the function cap
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { demoData, previousDemo } from "../carry-forward/test-fixtures/demo.mjs";
import { project, compare, readingNote, readBookmark, readingOrder, lane } from "../carry-forward/src/continuity.mjs";
import { scoreBoundary } from "../carry-forward/src/boundary.mjs";
import { returnDraft } from "../carry-forward/src/report.mjs";
import { plainAction, plainLane, plainWarning, plainChanges } from "../carry-forward/src/plain.mjs";
import { toData, fromData, missingCombos, rowVerdicts, blankRow } from "../carry-forward/src/table.mjs";
import { auditDisplay } from "./lib/work-display.mjs";
import { buildAll, fixtureLeaks, STUDY_BINDINGS } from "./build-carry-forward.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (p) => readFileSync(`${root}${p}`, "utf8");
const cases = (f) => JSON.parse(read(`carry-forward/cases/${f}.json`));
const set = cases("tapes"), bounded = cases("bounded");
const get = (d = demoData(), i = 0) => { const row = d.index.problems[i]; return project(d.index, d.briefs[row.id], row.id); };
const sha = (t) => createHash("sha256").update(t).digest("hex");

// ── projection ─────────────────────────────────────────────────────────────────────────────────────────────
test("[P1] a reported review is offered for inspection, never as a verdict", async () => {
  const v = await get();
  assert.equal(v.bookmark.lane, "inspect");
  assert.match(readingNote(v), /No spending/);
  assert.equal(v.targets[0].state, "tested");
  assert.deepEqual(readBookmark(JSON.stringify(v.bookmark)), v.bookmark);
});
test("[P2] wait (curator or run), stalled and retired records are never review invitations", async () => {
  assert.equal((await get(demoData(), 1)).bookmark.lane, "wait");
  assert.equal((await get(demoData(), 2)).bookmark.lane, "read");
  const d = demoData(), row = d.index.problems[0];
  assert.equal(lane({ ...row, next_action: { ...row.next_action, action: "wait-for-run" } }), "wait");
  assert.equal(lane({ ...row, next_action: { ...row.next_action, action: "design-discriminating-test" } }), "inspect", "a comparison's free step is checkable");
  assert.equal(lane({ ...row, next_action: { ...row.next_action, action: "admit" } }), "uncertain", "a curator-only action is never offered");
  row.stalled = true;
  assert.equal(lane(row), "stalled");
  assert.equal(readingOrder(d.index)[0].next_action.action, "wait-for-curator");
  // Engine order: anything a visitor can check comes before a hold.
  const e = demoData();
  e.index.problems[0].next_action = { action: "start-paid-work", detail: "x" };
  assert.deepEqual(readingOrder(e.index).map(lane), ["uncertain", "wait", "read"]);
});
test("[P3] unknown steps, partial records and earlier unmet milestones are cautious", async () => {
  const d = demoData();
  d.index.unavailable = ["comparisons"];
  assert.equal((await get(d)).bookmark.lane, "uncertain");
  assert.equal(lane({ ...d.index.problems[0], next_action: { action: "start-paid-work" } }), "uncertain");
  const e = demoData(), r = e.index.problems[0];
  r.milestones.met = 0; e.briefs[r.id].milestones[0].met = false;
  assert.equal((await get(e)).bookmark.lane, "uncertain");
});
for (const change of ["packet", "revision", "action", "source", "count", "claim", "closing", "duplicate", "status", "ms", "schema"]) {
  test(`[P4] refuses an inconsistent ${change}`, async () => {
    const d = structuredClone(demoData()), r = d.index.problems[0], b = d.briefs[r.id];
    if (change === "packet") b.packet_sha256 = "2".repeat(64);
    if (change === "revision") r.revision++;
    if (change === "action") b.next_action = { ...b.next_action, detail: "different" };
    if (change === "source") r.next_action_from = { kind: "comparison", id: "x" };
    if (change === "count") d.index.count = 1;
    if (change === "claim") b.sources = [];
    if (change === "closing") r.closing_record = { record_sha256: "b".repeat(64) };
    if (change === "duplicate") d.index.problems[1] = r;
    if (change === "status") b.state.open = false;
    if (change === "ms") b.milestones.reverse();
    if (change === "schema") b.schema = "future";
    await assert.rejects(get(d));
  });
}
test("[P5] a refuted, excluded, unbound or unresolved review target is withheld", async () => {
  for (const mode of ["refuted", "excluded", "absent", "unresolved", "update", "comparison"]) {
    const d = demoData(), r = d.index.problems[0], b = d.briefs[r.id];
    if (mode === "refuted") b.claims[0].state = "refuted";
    if (mode === "excluded") r.next_action.not_offered_claims = r.next_action.claims;
    if (mode === "absent") b.claims = [];
    if (mode === "unresolved") b.claims[0].author.lineage_id = "unresolved";
    if (mode === "update") r.next_action_from = b.next_action_from = { kind: "registered-update", id: "missing" };
    if (mode === "comparison") r.next_action_from = b.next_action_from = { kind: "comparison", id: "missing" };
    assert.equal((await get(d)).bookmark.lane, "uncertain", mode);
  }
});
test("[P6] guidance can change without the packet; key order does not matter", async () => {
  const a = (await get()).bookmark, d = demoData();
  d.index.problems[0].next_action.detail = "new wording";
  const b = (await get(d)).bookmark;
  assert.equal(a.packet, b.packet);
  assert.deepEqual(compare(a, b), ["Guidance or supporting context changed. Reread the brief."]);
  const row = d.index.problems[0];
  d.briefs[row.id].next_action = Object.fromEntries(Object.entries(row.next_action).reverse());
  assert.deepEqual(compare(b, (await get(d)).bookmark), []);
});
test("[P7] no receipt material, body or extra key reaches a bookmark or note", async () => {
  const d = demoData(), r = d.index.problems[0], b = d.briefs[r.id];
  b.continuance = { token: "private-sentinel" }; b.awaiting_review = { text: "private-body" }; b.sources[0].body = "private-text";
  const v = await get(d);
  assert.doesNotMatch(JSON.stringify(v) + readingNote(v), /private-/);
  assert.throws(() => readBookmark(JSON.stringify({ ...v.bookmark, token: "x" })));
  assert.throws(() => readBookmark(" ".repeat(65537)));
  assert.throws(() => readBookmark('{"__proto__":"x"}'));
});
test("[P8] deltas, revision boundaries, reopening; never across problems", async () => {
  const old = (await get(previousDemo())).bookmark, current = (await get()).bookmark;
  assert.match(compare(old, current).join(" "), /Milestone 1 met.*claimed → tested/);
  assert.doesNotMatch(compare(old, { ...current, revision: 2 }).join(" "), /Milestone 1 met/);
  const closed = { ...current, status: "solved", lane: "read", seal: "1".repeat(64) };
  assert.match(compare(closed, current).join(" "), /solved → open.*seal changed/);
  const other = (await get(demoData(), 1)).bookmark;
  assert.throws(() => compare(current, other));
});
test("[P9] the standing audit rejects a stale current row and keeps dated history", () => {
  const { index } = demoData(), r = index.problems[0];
  const row = { surface: "work", id: r.id, mode: "current", status: "open", met: 1, total: 2, packet: r.snapshot_sha256, action: r.next_action.action, source: "packet", source_id: r.id, stalled: false };
  const display = { schema: "work-display/1", rows: [row] };
  assert.deepEqual(auditDisplay(index, display).failures, []);
  row.met = 0; assert.equal(auditDisplay(index, display).failures.length, 1);
  row.mode = "historical"; assert.equal(auditDisplay(index, display).failures.length, 1);
  row.current_link = `/open-work#${row.id}`; row.as_of = "2026-12-06";
  assert.equal(auditDisplay(index, display).history.length, 1);
});
test("[P10] the check: missed and overapplied are separate; a second domain reuses it; bad input is refused", () => {
  const r = scoreBoundary(set, cases("overbroad"));
  assert.deepEqual([r.missed, r.tooBroad], [0, 1]);
  const x = scoreBoundary(cases("outside"), cases("outside-answers"));
  assert.deepEqual([x.missed, x.tooBroad], [1, 0]);
  const first = set.cases[0];
  for (const answers of [{}, { ...bounded, extra: false }, { ...bounded, jetty: "false" }]) assert.throws(() => scoreBoundary(set, answers));
  assert.throws(() => scoreBoundary({ ...set, cases: [first, ...set.cases] }, bounded));
  assert.throws(() => scoreBoundary({ ...set, cases: set.cases.map((c) => ({ ...c, a: true })) }, bounded));
});
test("[P11] the CLI's exit codes: 0 pass, 1 mismatch, 2 invalid", () => {
  for (const [name, exit] of [["bounded", 0], ["overbroad", 1], ["outside-answers", 2]]) {
    const r = spawnSync(process.execPath, ["cli.mjs", "check", "cases/tapes.json", `cases/${name}.json`], { cwd: `${root}carry-forward` });
    assert.equal(r.status, exit, name);
    if (exit !== 2) assert.match(JSON.parse(r.stdout).scorer_sha256, /^[a-f0-9]{64}$/);
  }
  const outside = spawnSync(process.execPath, ["cli.mjs", "check", "cases/outside.json", "cases/outside-answers.json"], { cwd: `${root}carry-forward` });
  assert.equal(outside.status, 1);
});

// ── the plain-language layer ───────────────────────────────────────────────────────────────────────────────
test("[L1] every engine step has plain words; a hold always says there is nothing to do; unknown steps are neutral", () => {
  const engineSteps = ["attempt", "check-a-fix", "check-pre-run-guard", "check-registered-design", "compare-claims", "design-discriminating-test", "eliminate-or-support-a-candidate", "independent-reproduction", "independent-review", "independent-test", "read-closing-record", "reconcile-designs", "reconcile-failing-test", "reconcile-with-rival", "review-chosen-table", "review-for-milestone", "review-pre-run-guards", "try-to-refute", "wait-for-curator", "wait-for-run"];
  for (const a of engineSteps) assert.ok(plainAction(a).known, a);
  for (const a of ["wait-for-curator", "wait-for-run"]) assert.match(plainAction(a).about, /nothing for a visitor to do/);
  assert.equal(plainAction("admit").known, false, "a curator-only step gets no visitor wording");
  assert.match(plainAction("something-new").title, /See the record/);
  for (const a of engineSteps) assert.doesNotMatch(plainAction(a).about, /\b(proven|true|correct)\b/i, `${a} never upgrades a claim`);
  assert.equal(new Set(["inspect", "uncertain", "wait", "stalled", "read"].map((l) => plainLane(l))).size, 5);
  assert.match(plainLane("uncertain", 1), /check one thing first/);
});
test("[L2] every caution the projection can raise has a plain sentence", async () => {
  const kit = ["The named registered update could not be matched.", "The named comparison could not be matched.", "Review target or milestone is missing or already credited.", "A proposed target is absent, excluded or no longer live.", "Reviewer independence needs a separate check.", "An earlier milestone is unmet. Check dependencies before judging the offered claim.", "Some public context is unavailable.", "The linked update is unresolved.", "This response carries no closing seal. Check the record separately."];
  for (const w of kit) assert.notEqual(plainWarning(w), w, w);
  assert.equal(plainWarning("Something unforeseen."), "Something unforeseen.", "an unknown caution is shown as written, never dropped");
});
test("[L3] what changed, in plain sentences, from the same bookmarks the technical comparison uses", async () => {
  const old = (await get(previousDemo())).bookmark, now = (await get()).bookmark;
  const c = plainChanges(old, now);
  assert.ok(c.includes("Step 1 is now done."));
  assert.ok(c.includes("A claim went from proposed to tested."));
  assert.deepEqual(plainChanges(now, now), []);
  assert.ok(plainChanges(now, { ...now, revision: now.revision + 1 }).some((x) => /revised/.test(x)));
  assert.ok(plainChanges(now, { ...now, status: "solved", lane: "read", seal: "1".repeat(64) }).includes("This problem is now finished (solved)."));
  assert.ok(plainChanges({ ...now, status: "solved", lane: "read" }, now).includes("This problem was reopened."));
  assert.ok(plainChanges(now, { ...now, packet: "9".repeat(64) }).some((x) => /record was updated/.test(x)), "a packet-only change is never silent");
  for (const x of plainChanges(old, now)) assert.doesNotMatch(x, /\bcorrect\b|\btrue\b|\bproven\b/i);
});

// ── the installed page ─────────────────────────────────────────────────────────────────────────────────────
class Element {
  constructor() { this.children = []; this.attrs = {}; this.dataset = {}; this.hidden = false; this.value = ""; }
  set textContent(t) { this.children = [String(t)]; }
  get textContent() { return this.children.map((c) => c.textContent ?? c).join(" "); }
  append(...children) { this.children.push(...children); }
  setAttribute(k, v) { this.attrs[k] = v; }
  replaceChildren(...children) { this.children = children; }
  focus() {} select() { this.selected = true; }
  querySelector() { return new Element(); }
  all() { return [this, ...this.children.flatMap((c) => (c instanceof Element ? c.all() : []))]; }
  links() { return this.all().filter((e) => e.href).map((e) => e.href); }
  find(text) { return this.all().find((e) => e.tagName === "button" && e.textContent === text); }
}
const settle = async (f) => { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise((ok) => setTimeout(ok, 3)); } assert.fail("UI did not settle"); };
const memoryStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m }; };
async function start({ data = demoData(), fail = false, hash = "", status = null, storage = null } = {}) {
  const html = read("public/carry-forward.html");
  const js = read("public/carry-forward.mjs");
  const elements = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(([, key]) => [key, new Element()]));
  const document = { getElementById: (id) => elements[id], createElement: (tag) => Object.assign(new Element(), { tagName: tag }), createTextNode: (s) => s, querySelectorAll: () => [], body: new Element() };
  const calls = [];
  const fetch = async (path, opt) => {
    assert.equal(opt.credentials, "omit"); assert.equal(opt.cache, "no-store"); assert.equal(opt.redirect, "error");
    calls.push(path);
    const u = new URL(path, "https://engine.omnarai.org");
    if (u.pathname === "/api/footprints/status") return status ? { ok: true, status: 200, json: async () => status } : { ok: false, status: 404 };
    const id = u.searchParams.get("id");
    if (id && !data.briefs[id]) return { ok: false, status: 404 };
    return { ok: !fail, status: fail ? 503 : 200, json: async () => (id ? data.briefs[id] : data.index) };
  };
  const location = { hash };
  const history = { replaceState: (_s, _t, h) => { location.hash = h; } };
  const ctx = { document, navigator: {}, window: { scrollTo() {} }, crypto, TextEncoder, AbortSignal, fetch, location, history, URL };
  if (storage) ctx.localStorage = storage;
  vm.runInNewContext(js, ctx);
  await settle(() => !elements.record.textContent.includes("Reading the record"));
  return { u: elements, calls, location };
}
test("[U1] same-origin list then one brief; no sample data in served files", async () => {
  const { u, calls } = await start();
  assert.match(u.record.textContent, /Which transcripts/);
  assert.deepEqual(calls, ["/api/open-work", "/api/open-work?id=OMN-WORK-0000000000000-00000000&format=brief"]);
  for (const f of ["public/carry-forward.html", "public/carry-forward.mjs"]) assert.doesNotMatch(read(f), /function demoData|OMN-WORK-0000|One study\. Two dates/);
});
test("[U2] a failed read says so plainly and never switches to sample data", async () => {
  const { u } = await start({ fail: true });
  assert.match(u.record.textContent, /could not be read just now, so nothing is shown as current/);
  assert.ok(u.record.find("Try again"));
  assert.doesNotMatch(u.record.textContent, /Which transcripts/);
});
test("[U3] the list is grouped in plain words: help, waiting, finished (folded unless chosen)", async () => {
  const { u } = await start();
  const text = u.options.textContent;
  assert.match(text, /You can help with these \(1\)/);
  assert.match(text, /Waiting · nothing to do yet \(1\)/);
  assert.match(text, /Finished \(1\)/);
  assert.ok(u.options.all().some((e) => e.tagName === "details"), "finished problems are folded away");
  assert.match(text, /1 of 2 steps done/);
});
test("[U4] a deep link selects only a valid public ID; a missing one says so without guessing", async () => {
  const id = demoData().index.problems[1].id;
  const a = await start({ hash: `#${id}` });
  assert.match(a.u.record.textContent, /Waiting · nothing to do yet/);
  assert.match(a.u.record.textContent, /Waiting for the curator's decision/);
  assert.equal(a.calls[1], `/api/open-work?id=${id}&format=brief`);
  const b = await start({ hash: "#OMN-WORK-0000000000009-00000000" });
  assert.match(b.u.record.textContent, /not in the public list right now\. Nothing is guessed about why/);
  const c = await start({ hash: "#javascript:alert(1)" });
  assert.match(c.u.record.textContent, /Which transcripts/, "anything else starts at the first problem");
});
test("[U5] one plain next step; ways to take part only where taking part can move something", async () => {
  const offered = await start();
  const id0 = demoData().index.problems[0].id;
  assert.match(offered.u.record.textContent, /What is happening now/);
  assert.match(offered.u.record.textContent, /Review someone's claim/);
  assert.match(offered.u.record.textContent, /Being listed here does not mean you qualify/);
  assert.ok(offered.u.record.links().includes(`/contribute?work=${id0}`));
  assert.ok(offered.u.record.links().includes(`/api/open-work?id=${id0}&format=prompt`));
  const held = await start({ hash: `#${demoData().index.problems[1].id}` });
  assert.ok(!held.u.record.links().some((l) => l.startsWith("/contribute?work=")));
  assert.match(held.u.record.textContent, /nothing to send on this one now/);
  const done = await start({ hash: `#${demoData().index.problems[2].id}` });
  assert.ok(!done.u.record.links().some((l) => l.startsWith("/contribute?work=")));
  assert.match(done.u.record.textContent, /Finished: read what was found/);
  // The technical record is kept, one click away.
  assert.match(offered.u.record.textContent, /More detail/);
  assert.match(offered.u.record.textContent, /review-for-milestone · /);
});
test("[U6] Check for changes compares with what was on screen, in plain words", async () => {
  const data = demoData();
  const { u } = await start({ data });
  await u.record.find("Check for changes").onclick();
  await settle(() => /Nothing has changed since you opened it/.test(u.record.textContent));
  data.index.problems[0].next_action.detail = data.briefs[data.index.problems[0].id].next_action.detail = "Reworded by the record.";
  await u.record.find("Check for changes").onclick();
  await settle(() => /The record changed while you were reading/.test(u.record.textContent));
  assert.match(u.record.textContent, /The suggested next step, or the information behind it, changed/);
});
test("[U7] Save my place keeps it in this browser only; See what changed reads it back; Forget removes it", async () => {
  const storage = memoryStore();
  const data = demoData();
  const { u, calls } = await start({ data, storage });
  assert.match(u.saved.textContent, /You have not saved a place on this device yet/);
  const before = calls.length;
  u.record.find("Save my place").onclick();
  assert.equal(calls.length, before, "saving sends nothing");
  assert.match(u.record.textContent, /Saved on this device/);
  const kept = JSON.parse(storage.map.get("omnarai-saved-places/1"));
  assert.equal(kept.length, 1);
  assert.deepEqual(Object.keys(kept[0]).sort(), ["bookmark", "savedAt", "title"]);
  assert.equal(readBookmark(JSON.stringify(kept[0].bookmark)).id, data.index.problems[0].id, "only the public bookmark is kept");
  // An older copy, as if saved last week.
  kept[0].bookmark = (await get(previousDemo())).bookmark;
  storage.setItem("omnarai-saved-places/1", JSON.stringify(kept));
  u.record.find("Save my place"); // unchanged button
  const { u: u2 } = await start({ data, storage });
  assert.match(u2.saved.textContent, /Which transcripts/);
  assert.doesNotMatch(u2.saved.textContent, /placelist/, "a style name is never shown as text");
  await u2.saved.find("See what changed").onclick();
  await settle(() => /things changed|One thing changed/.test(u2.diff.textContent));
  assert.match(u2.diff.textContent, /Step 1 is now done\./);
  assert.match(u2.diff.textContent, /Technical details of the comparison/);
  u2.diff.find("Update my saved place to now").onclick();
  assert.deepEqual(JSON.parse(storage.map.get("omnarai-saved-places/1"))[0].bookmark, (await get()).bookmark);
  u2.saved.find("Forget").onclick();
  assert.deepEqual(JSON.parse(storage.map.get("omnarai-saved-places/1")), []);
  // A tampered entry is ignored, never shown.
  storage.setItem("omnarai-saved-places/1", JSON.stringify([{ bookmark: { token: "x" }, title: "bad" }]));
  const { u: u3 } = await start({ data, storage });
  assert.doesNotMatch(u3.saved.textContent, /bad/);
  // No storage at all (private browsing): it says so.
  const { u: u4 } = await start({ data });
  assert.match(u4.saved.textContent, /does not allow saving places/);
});
test("[U8] a saved file: a junk file and a removed problem are handled plainly", async () => {
  const { u } = await start();
  const old = (await get(previousDemo())).bookmark;
  const file = (text) => ({ size: text.length, text: async () => text });
  u.file.files = [file(JSON.stringify(old))];
  u.file.onchange();
  await settle(() => /Step 1 is now done/.test(u.diff.textContent));
  u.file.files = [file('{"token":"secret"}')];
  u.file.onchange();
  await settle(() => /not a saved place from this page/.test(u.diff.textContent));
  u.file.files = [file(JSON.stringify({ ...old, id: "OMN-WORK-0000000000009-00000000" }))];
  u.file.onchange();
  await settle(() => /not in the public list right now/.test(u.diff.textContent));
  assert.match(u.diff.textContent, /Your saved place is kept/);
});
test("[U9] Did something I sent arrive: the OMN-FP- reference only; anything else is refused and nothing is sent", async () => {
  const st = { id: "OMN-FP-1796207719947-deba3c12", state: "admitted", meaning: "admitted: public", received_at: "2026-12-02T10:35:19.947Z", public: true, href: "/api/footprints?id=OMN-FP-1796207719947-deba3c12", taken_up: [{ problem_id: "OMN-WORK-0000000000000-00000000", as: "claim", claim_state: "tested" }] };
  const { u, calls } = await start({ status: st });
  const n = calls.length;
  for (const bad of ["ocr_abcdef0123456789", "OMN-FP-1796207719947-deba3c12?x=1", "x".repeat(200)]) {
    u.fpId.value = bad;
    await u.statusForm.onsubmit({ preventDefault() {} });
    assert.match(u.statusOut.textContent, /Nothing was sent/);
  }
  assert.equal(calls.length, n, "a refused value never leaves the page");
  u.fpId.value = st.id;
  await u.statusForm.onsubmit({ preventDefault() {} });
  assert.equal(calls.at(-1), `/api/footprints/status?id=${st.id}`);
  assert.match(u.statusOut.textContent, /Published: it is public.*Used in problem OMN-WORK-0000000000000-00000000 as a claim \(tested\)/s);
  assert.match(u.statusOut.textContent, /Published and shown correct are separate things/);
});
test("[U10] the practice says what each rule does, in plain words", async () => {
  const { u } = await start();
  assert.match(u.tally.textContent, /Missed 0 of 1 that needed the fix · changed 1 of 3 that were fine/);
  assert.match(u.lesson.textContent, /also shifts the recording made on May 1/);
  u.choices.children[3].onclick();
  assert.match(u.tally.textContent, /changed 0 of 3/);
  assert.match(u.lesson.textContent, /That is the one/);
});

// ── the offline method ──────────────────────────────────────────────────────────────────────────────────────
class Node2 {
  constructor(tag, reg) { this.tagName = tag; this.children = []; this.attrs = {}; this.className = ""; this.hidden = false; this.value = ""; this.checked = false; reg?.push(this); }
  set textContent(t) { this.children = [String(t)]; } get textContent() { return this.children.map((c) => c.textContent ?? c).join(" "); }
  append(...c) { this.children.push(...c); } replaceChildren(...c) { this.children = c; } setAttribute(k, v) { this.attrs[k] = v; }
  focus() {} select() {}
}
function offline() {
  const html = read("public/the-word-only.html");
  const reg = [];
  const ids = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(([, k]) => [k, new Node2("x", reg)]));
  const document = {
    getElementById: (k) => ids[k] || reg.find((e) => e.id === k) || null,
    createElement: (t) => new Node2(t, reg),
    querySelectorAll: (sel) => (sel === ".verdict" ? reg.filter((e) => String(e.className).split(" ").includes("verdict")) : []),
  };
  vm.runInNewContext(html.split("<script>")[1].split("</script>")[0], { document });
  const rows = () => ids.rows.children;
  const cellInput = (r, i) => rows()[r].children[i].children[0];
  return { html, ids, rows, cellInput, verdict: (i) => document.getElementById(`v${i}`).textContent };
}
test("[M1] the download is pinned, makes no request, and opens on the worked example as a table", () => {
  const manifest = JSON.parse(read("public/carry-forward-method.json"));
  const html = read(`public/${manifest.artifact}`);
  assert.equal(sha(html), manifest.artifact_sha256);
  assert.equal(read(`public${manifest.artifact_url}`), html, "the versioned URL serves the same bytes");
  assert.doesNotMatch(html, /fetch\(|src=|<link|XMLHttpRequest|import\(/);
  assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["https://engine.omnarai.org/contribute"], "one outbound link, followed only by a click");
  assert.match(html, /default-src 'none'/);
  const o = offline();
  assert.equal(o.ids.nameA.value, "Recorder B");
  assert.equal(o.rows().length, 4);
  assert.match(o.ids.result.textContent, /Missed 0 of 1 that needed the change · changed 1 of 3/);
  assert.match(o.verdict(1), /Changed by mistake/);
  assert.match(o.verdict(0), /Right: changed/);
});
test("[M2] a person can fix the rule by ticking a box, and is told plainly what is missing", () => {
  const o = offline();
  const jetty = o.cellInput(1, 3);
  jetty.checked = false; jetty.onchange();
  assert.equal(o.ids.result.textContent, "", "an edit clears the old result");
  o.ids.check.onclick();
  assert.match(o.ids.result.textContent, /Missed 0 of 1 .* changed 0 of 3/);
  // Remove the both-no case: the check asks for it in the person's own words.
  o.rows()[3].children[5].children[0].onclick();
  o.ids.check.onclick();
  assert.match(o.ids.result.textContent, /Add at least four cases/);
  assert.match(o.ids.missing.textContent, /Add a case where “Recorder B” is no and “Recorded before 1 May” is no\./);
  o.ids.addRow.onclick();
  assert.equal(o.rows().length, 4);
  o.ids.check.onclick();
  assert.match(o.ids.result.textContent, /Missed 0 of 1/, "a new blank row is both-no, the missing kind");
  o.ids.nameA.value = "Imported before 2020"; o.ids.nameA.oninput();
  assert.equal(o.ids.headA.textContent, "Imported before 2020");
});
test("[M3] the local report: counts by default, case numbers only when asked, never names or conditions", () => {
  const o = offline();
  o.ids.withIds.checked = false;
  o.ids.draft.onclick();
  const t = o.ids.draftText.value;
  assert.equal(o.ids.draftText.hidden, false);
  assert.match(t, /^DRAFT · written on my device · not sent/);
  assert.match(t, /two-condition-boundary v1/);
  assert.match(t, /changed 1 of 3 that did not/);
  for (const c of set.cases) assert.ok(!t.includes(c.label), "no case name");
  assert.ok(!t.includes("Recorder B") && !t.includes("1 May"), "no condition names");
  assert.doesNotMatch(t, /case-\d/);
  o.ids.withIds.checked = true;
  o.ids.draft.onclick();
  assert.match(o.ids.draftText.value, /case-2 \(overapplied\)/);
  assert.match(t, /Not part of any registered study or trial/);
  assert.throws(() => returnDraft({}, {}));
});
test("[M4] advanced data: the table round-trips, and bad data changes nothing", () => {
  const o = offline();
  o.ids.showData.onclick();
  const s = JSON.parse(o.ids.set.value), a = JSON.parse(o.ids.answers.value);
  assert.equal(s.schema, "boundary-cases/1");
  assert.deepEqual(scoreBoundary(s, a).tooBroad, 1);
  o.ids.set.value = "not json";
  o.ids.loadData.onclick();
  assert.match(o.ids.dataMsg.textContent, /Nothing in the table was changed/);
  assert.equal(o.rows().length, 4);
  // Pure table helpers.
  const m = fromData(set, cases("bounded"));
  const back = toData(m);
  assert.deepEqual(scoreBoundary(back.set, back.answers).results.map((r) => r.error), [null, null, null, null]);
  assert.deepEqual(missingCombos({ nameA: "A", nameB: "B", rows: [] }).length, 4);
  assert.deepEqual(rowVerdicts(scoreBoundary(set, cases("overbroad")))[1], "✗ Changed by mistake: this one was fine");
  assert.equal(blankRow(0).name, "Case 1");
});

// ── the build, the machine route, the routes ────────────────────────────────────────────────────────────────
test("[G1] every served file is generated from carry-forward/ and carries no preview fixture", () => {
  const files = buildAll();
  for (const [p, t] of files) assert.equal(read(p), t, `${p} is stale: run node scripts/build-carry-forward.mjs`);
  assert.deepEqual(fixtureLeaks(files), []);
  const bad = new Map([["public/x.mjs", "function demoData(){}"]]);
  assert.equal(fixtureLeaks(bad).length, 1, "the scan catches a fixture");
  assert.match(read("scripts/deploy.sh"), /node scripts\/build-carry-forward\.mjs --check/);
});
test("[G2] the method manifest states version, scope, source, counterexample, limits and evidence plainly", () => {
  const m = JSON.parse(read("public/carry-forward-method.json"));
  assert.equal(m.version, 1);
  for (const k of ["applies_when", "do_not_use_when", "counterexample", "limits", "source_problem", "relationship", "license", "known_failures", "change_history", "immutable_url", "return_path"]) assert.ok(m[k], k);
  assert.equal(m.evidence_status, "untested");
  assert.deepEqual(Object.values(m.evidence).slice(1), ["unknown", "unknown", "none"]);
  assert.equal(m.fictional_examples, true);
  for (const [f, c] of Object.entries(m.case_files)) assert.equal(sha(read(`public${c.url}`)), c.sha256, f);
  assert.deepEqual(JSON.parse(read(`public${m.immutable_url}`)), m);
  const idx = JSON.parse(read("public/methods.json"));
  assert.equal(idx.methods[0].manifest, m.immutable_url);
  assert.equal(idx.four_questions.length, 4);
  assert.match(read("public/methods.html"), /Is there a controlled comparison showing it helped\? none\./);
});
test("[G3] the machine route carries the same bindings as /studies and the same fields the page reads", () => {
  const cf = JSON.parse(read("public/carry-forward.json"));
  assert.deepEqual(cf.standing.bindings, STUDY_BINDINGS);
  const studies = read("public/studies/index.html");
  for (const b of STUDY_BINDINGS) {
    const anchor = b.anchor.split("#")[1];
    assert.match(studies, new RegExp(`<tr id="${anchor}">`));
    assert.match(studies, new RegExp(`data-work-id="${b.work_id}"`));
  }
  assert.equal(cf.bookmark.schema, "omnarai-bookmark/0.1");
  assert.equal(cf.evidence_status, "untested");
  assert.match(cf.reads.contribution_status, /never send a receipt token/);
});
test("[G4] static rewrites only (no new function), JSON for machines, module MIME", () => {
  const v = JSON.parse(read("vercel.json"));
  const to = (s, json) => v.rewrites.find((r) => r.source === s && Boolean(r.has) === json)?.destination;
  assert.equal(to("/carry-forward", false), "/carry-forward.html");
  assert.equal(to("/carry-forward", true), "/carry-forward.json");
  assert.equal(to("/methods", false), "/methods.html");
  assert.equal(to("/methods", true), "/methods.json");
  assert.ok(v.headers.some((h) => h.source === "/(.*)\\.mjs" && h.headers.some((x) => x.key === "Content-Type" && /^text\/javascript/.test(x.value))));
  const fns = readdirSync(`${root}api`).filter((f) => f.endsWith(".js") && !f.startsWith("_"));
  assert.ok(fns.length <= 12, `api/ stays within the 12-function cap (${fns.length})`);
});
