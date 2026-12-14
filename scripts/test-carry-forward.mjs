// Carry Forward (2026-12-14): the projection, the page, the offline method, the build and the routes. Hermetic: no
// network, no storage. Ported from the Carry Forward kit's tests (core + client) and extended for the engine edition.
// The fixtures are the kit's FICTIONAL preview records (carry-forward/test-fixtures/), used here only.
//
//   node --test scripts/test-carry-forward.mjs
//
//   [P*] projection: lanes, holds, cautions, refusals of inconsistent records, guidance pins, privacy, deltas
//   [U*] the installed page with a fake DOM: same-origin reads, no sample data, deep link, check again, filing links only
//        where filing can move something, Return from a file, a missing record, the public status lookup
//   [M*] the offline method: pinned, self-contained, the boundary caught, the local draft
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
}
const settle = async (f) => { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise((ok) => setTimeout(ok, 3)); } assert.fail("UI did not settle"); };
async function start({ data = demoData(), fail = false, hash = "", status = null } = {}) {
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
  vm.runInNewContext(js, { document, navigator: {}, window: { scrollTo() {} }, crypto, TextEncoder, AbortSignal, fetch, location, history, URL });
  await settle(() => !elements.record.textContent.includes("Reading the record"));
  return { u: elements, calls, location };
}
test("[U1] same-origin list then one brief; no sample data in served files", async () => {
  const { u, calls } = await start();
  assert.match(u.record.textContent, /Which transcripts/);
  assert.deepEqual(calls, ["/api/open-work", "/api/open-work?id=OMN-WORK-0000000000000-00000000&format=brief"]);
  for (const f of ["public/carry-forward.html", "public/carry-forward.mjs"]) assert.doesNotMatch(read(f), /function demoData|OMN-WORK-0000|One study\. Two dates/);
});
test("[U2] a failed read never switches to sample data", async () => {
  const { u } = await start({ fail: true });
  assert.match(u.record.textContent, /Could not match a complete public list and brief/);
  assert.doesNotMatch(u.record.textContent, /Which transcripts/);
});
test("[U3] a deep link selects only a valid public ID; a missing one says so without guessing", async () => {
  const id = demoData().index.problems[1].id;
  const a = await start({ hash: `#${id}` });
  assert.match(a.u.record.textContent, /Waiting on a recorded step/);
  assert.equal(a.calls[1], `/api/open-work?id=${id}&format=brief`);
  const b = await start({ hash: "#OMN-WORK-0000000000009-00000000" });
  assert.match(b.u.record.textContent, /not in the public list now\. Nothing is inferred about why/);
  const c = await start({ hash: "#javascript:alert(1)" });
  assert.match(c.u.record.textContent, /Which transcripts/, "anything else starts at the first row");
});
test("[U4] filing links appear only where filing can move something", async () => {
  const offered = await start();
  const id0 = demoData().index.problems[0].id;
  assert.ok(offered.u.record.links().includes(`/contribute?work=${id0}`));
  assert.ok(offered.u.record.links().includes(`/api/open-work?id=${id0}&format=prompt`));
  for (const i of [1, 2]) {
    const id = demoData().index.problems[i].id;
    const held = await start({ hash: `#${id}` });
    assert.ok(!held.u.record.links().some((l) => l.startsWith("/contribute?work=")), `no work-bound filing link on ${held.u.record.textContent.slice(0, 40)}`);
    assert.match(held.u.record.textContent, /nothing to file on this problem now/i);
  }
});
test("[U5] Check again compares with what was on screen", async () => {
  const data = demoData();
  const { u } = await start({ data });
  const again = () => u.record.all().find((e) => e.textContent === "Check again");
  await again().onclick();
  await settle(() => /No differences in the fields we checked/.test(u.record.textContent));
  data.index.problems[0].next_action.detail = data.briefs[data.index.problems[0].id].next_action.detail = "Reworded by the record.";
  await again().onclick();
  await settle(() => /The record changed while you were reading/.test(u.record.textContent));
  assert.match(u.record.textContent, /Guidance or supporting context changed/);
});
test("[U6] Return: an older bookmark shows what changed; a junk file and a removed problem are handled", async () => {
  const { u } = await start();
  const old = (await get(previousDemo())).bookmark;
  const file = (text) => ({ size: text.length, text: async () => text });
  u.file.files = [file(JSON.stringify(old))];
  u.file.onchange();
  await settle(() => /Milestone 1 met/.test(u.diff.textContent));
  assert.match(u.diff.textContent, /Recheck before continuing/);
  u.file.files = [file('{"token":"secret"}')];
  u.file.onchange();
  await settle(() => /not a public bookmark/.test(u.diff.textContent));
  const gone = { ...old, id: "OMN-WORK-0000000000009-00000000" };
  u.file.files = [file(JSON.stringify(gone))];
  u.file.onchange();
  await settle(() => /not in the public list now/.test(u.diff.textContent));
  assert.match(u.diff.textContent, /Your file is unchanged/);
});
test("[U7] public status: an ID only, a refusal sends nothing, a valid ID reads state", async () => {
  const st = { id: "OMN-FP-1796207719947-deba3c12", state: "admitted", meaning: "admitted: public", received_at: "2026-12-02T10:35:19.947Z", public: true, href: "/api/footprints?id=OMN-FP-1796207719947-deba3c12", taken_up: [{ problem_id: "OMN-WORK-0000000000000-00000000", as: "claim", claim_state: "tested" }] };
  const { u, calls } = await start({ status: st });
  const n = calls.length;
  for (const bad of ["ocr_abcdef0123456789", "OMN-FP-1796207719947-deba3c12?x=1", "x".repeat(200)]) {
    u.fpId.value = bad;
    await u.statusForm.onsubmit({ preventDefault() {} });
    assert.match(u.statusOut.textContent, /Nothing was sent\. Never paste a private receipt/);
  }
  assert.equal(calls.length, n, "a refused value never leaves the page");
  u.fpId.value = st.id;
  await u.statusForm.onsubmit({ preventDefault() {} });
  assert.equal(calls.at(-1), `/api/footprints/status?id=${st.id}`);
  assert.match(u.statusOut.textContent, /admitted.*Taken up by OMN-WORK-0000000000000-00000000 as claim · tested/s);
  assert.match(u.statusOut.textContent, /Publication and verification are separate decisions/);
});

// ── the offline method ──────────────────────────────────────────────────────────────────────────────────────
test("[M1] the download is pinned, makes no request, catches the boundary and clears stale results", () => {
  const manifest = JSON.parse(read("public/carry-forward-method.json"));
  const html = read(`public/${manifest.artifact}`);
  assert.equal(sha(html), manifest.artifact_sha256);
  assert.equal(read(`public${manifest.artifact_url}`), html, "the versioned URL serves the same bytes");
  assert.doesNotMatch(html, /fetch\(|src=|<link|XMLHttpRequest|import\(/);
  assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["https://engine.omnarai.org/contribute"], "one outbound link, followed only by a click");
  assert.match(html, /default-src 'none'/);
  const els = Object.fromEntries(["set", "answers", "result", "check", "reset", "draft", "draftText", "draftNext", "withIds"].map((k) => [k, { hidden: true }]));
  vm.runInNewContext(html.split("<script>")[1].split("</script>")[0], { document: { getElementById: (key) => els[key] } });
  assert.match(els.result.textContent, /jetty \(overapplied\)/);
  els.answers.value = read("carry-forward/cases/bounded.json");
  els.answers.oninput();
  assert.equal(els.result.textContent, "");
  els.check.onclick();
  assert.match(els.result.textContent, /0 \/ 3 overapplied/);
  els.set.value = "invalid"; els.check.onclick(); assert.match(els.result.textContent, /Invalid input/);
});
test("[M2] the local draft carries counts by default, IDs only when asked, never case bodies or file names", () => {
  const html = read("public/the-word-only.html");
  const els = Object.fromEntries(["set", "answers", "result", "check", "reset", "draft", "draftText", "draftNext", "withIds"].map((k) => [k, { hidden: true, focus() {}, select() {} }]));
  els.withIds.checked = false;
  vm.runInNewContext(html.split("<script>")[1].split("</script>")[0], { document: { getElementById: (key) => els[key] } });
  els.draft.onclick();
  const t = els.draftText.value;
  assert.equal(els.draftText.hidden, false);
  assert.match(t, /^DRAFT · written on my device · not sent/);
  assert.match(t, /two-condition-boundary v1/);
  assert.match(t, /changed 1 of 3 that did not/);
  for (const c of set.cases) { assert.ok(!t.includes(c.label), "no case label"); assert.ok(!t.includes(`${c.id} (`), "no case id by default"); }
  assert.doesNotMatch(t, /tapes\.json|overbroad|\.json/);
  els.withIds.checked = true;
  els.draft.onclick();
  assert.match(els.draftText.value, /jetty \(overapplied\)/);
  assert.match(t, /Not part of any registered study or trial/);
  assert.throws(() => returnDraft({}, {}));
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
