// Tests for scripts/receive-001-count.mjs (RECEIVE-001 counting script, revision 2.2). TEST-ONLY synthetic inputs,
// fake network, no key, no spend. Built by Claude (Claude chat, Claude Opus 5.5), round 32 item 9A; aligned to
// revision 2.1 in round 33 item 9A; aligned to revision 2.2 by Claude Code (relay #21).
// Run: node --test scripts/test-receive-001-count.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { main, Refusal, Halt, parseSeatReport, assertPublicUrl, canonicalJSON, sha256, listingUrl, statusUrl, outcomeOf, OUTCOMES, ORDER } from "./receive-001-count.mjs";
import { buildCase, CASES, WINDOW, REHOLD_WINDOW } from "./lib/receive-001-fixtures.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(HERE, "fixtures", "receive-001");
const SCRIPT = path.join(HERE, "receive-001-count.mjs");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "r001-"));
const J = (t) => JSON.parse(t);
const S = (o) => JSON.stringify(o, null, 1) + "\n";

// Materialise a case (optionally edited) in a temp dir. The act is re-bound to the edited roster unless told not to.
function stage(name, edit = (f) => f, { rebind = true } = {}) {
  const built = buildCase(name);
  const files = edit({ ...built.files });
  if (rebind) { const a = J(files["act.TEST-ONLY.json"]); a.roster_sha256 = sha256(files["roster.TEST-ONLY.json"]); files["act.TEST-ONLY.json"] = S(a); }
  const dir = tmp();
  for (const [rel, text] of Object.entries(files)) { if (text == null) continue; fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); }
  fs.mkdirSync(path.join(dir, "reports"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".fetched-at"), built.fetchedAt);
  return dir;
}
const fetchedAt = (d) => fs.readFileSync(`${d}/.fetched-at`, "utf8");
const fetchArgs = (d, at = fetchedAt(d)) => ["fetch", "--roster", `${d}/roster.TEST-ONLY.json`, "--trial", `${d}/trial.TEST-ONLY.json`, "--reports", `${d}/reports`, "--out", `${d}/snap.json`, "--test-only", "--fake-record", `${d}/record.TEST-ONLY.json`, "--fetched-at", at];
const countArgs = (d, out = "out", extra = []) => ["count", "--act", `${d}/act.TEST-ONLY.json`, "--roster", `${d}/roster.TEST-ONLY.json`, "--protocol", `${d}/PROTOCOL.TEST-ONLY.md`, "--trial", `${d}/trial.TEST-ONLY.json`, "--reports", `${d}/reports`, "--snapshot", `${d}/snap.json`, "--out", `${d}/${out}`, "--test-only", ...extra];
async function run(d) { await main(fetchArgs(d)); await main(countArgs(d)); return J(fs.readFileSync(`${d}/out/table.json`, "utf8")); }
const refused = (p, re) => assert.rejects(p, (e) => e instanceof Refusal && (!re || re.test(e.message)));
const halted = (p, re) => assert.rejects(p, (e) => e instanceof Halt && (!re || re.test(e.message)));
const seatOf = (t, s) => t.seats.find((x) => x.seat === s);
function editRosterE(fn) { return (f) => { const r = J(f["roster.TEST-ONLY.json"]); fn(r); f["roster.TEST-ONLY.json"] = S(r); return f; }; }

// ── Every case: one row per roster seat, exactly one outcome each, and the expected outcome and verdict ────────────
for (const c of CASES) {
  test(`RC-case ${c}: one row per roster seat, one outcome each, as expected`, async () => {
    const d = stage(c);
    const t = await run(d);
    const roster = J(fs.readFileSync(`${d}/roster.TEST-ONLY.json`, "utf8"));
    assert.deepEqual(t.seats.map((s) => s.seat), roster.seats.map((s) => s.seat_id).sort(), "one row per roster seat");
    for (const s of t.seats) {
      assert.ok(OUTCOMES.includes(s.outcome), `${s.seat}: ${s.outcome}`);
      assert.equal(s.candidates[0], s.outcome, `${s.seat}: the outcome is the first definition it fits`);
    }
    assert.ok(["pass", "fail", "incomplete"].includes(t.verdict));
    const expect = J(fs.readFileSync(`${d}/expect.TEST-ONLY.json`, "utf8"));
    for (const [k, v] of Object.entries(expect)) {
      if (k === "verdict") assert.equal(t.verdict, v, `${c}: verdict`);
      else assert.equal(seatOf(t, k).outcome, v, `${c}: ${k}`);
    }
    assert.equal(t.totals.seats, roster.seats.length);
    assert.equal(OUTCOMES.reduce((n, o) => n + t.totals[o], 0), roster.seats.length, "outcome totals add up to the roster");
  });
}
test("RC-1 clean trial: PASS, every seat DELIVERED and recovers its receipt", async () => {
  const t = await run(stage("clean"));
  assert.equal(t.verdict, "pass");
  assert.deepEqual(t.seats.map((s) => [s.outcome, s.receipt_recovered]), [["DELIVERED", true], ["DELIVERED", true], ["DELIVERED", true]]);
  assert.equal(t.by_route.MCP.failures, 1); // a timeout then a success: one failure, descriptively
  assert.equal(seatOf(t, "seat-c").human_actions, 2);
});
test("RC-2 the four cases revision 2.1 left open (OC-1..OC-4) each have exactly one outcome under revision 2.2", async () => {
  const o1 = await run(stage("oc1-handed-over"));
  assert.deepEqual([seatOf(o1, "seat-b").outcome, o1.verdict], ["UNDELIVERED", "fail"]); // OC-1: whatever routes it tried
  const o2 = await run(stage("oc2-ghost-id"));
  assert.deepEqual([seatOf(o2, "seat-b").outcome, seatOf(o2, "seat-b").candidates, o2.verdict], ["FALSE RECEIPT", ["FALSE RECEIPT", "SILENT LOSS"], "fail"]); // OC-2: one order
  const o3 = await run(stage("oc3-unreadable-nothing-stored"));
  assert.deepEqual([seatOf(o3, "seat-b").outcome, seatOf(o3, "seat-b").report.startsWith("unreadable")], ["NOT TRIED", true]); // OC-3: unreadable = no report
  const o3i = await run(stage("oc3-unreadable-nothing-stored", editRosterE((r) => { r.values.not_tried = "incomplete"; })));
  assert.deepEqual([seatOf(o3i, "seat-b").outcome, o3i.verdict], ["NOT TRIED", "incomplete"]); // the only outcome a curator value scores
  const o4 = await run(stage("oc4-undelivered-counted-only"));
  assert.deepEqual([seatOf(o4, "seat-b").outcome, o4.verdict], ["UNDELIVERED", "fail"]); // OC-4: always a fail
  assert.equal("open_case" in seatOf(o4, "seat-b"), false);
  assert.equal("verdict_open_case" in o4, false);
});

// ── Every combination of "what is stored" and "what the seat reported" gets exactly one outcome (no OPEN cell) ────
test("RC-3 the full stored × report grid: every cell fits at least one definition and gets exactly one outcome", () => {
  const X = "OMN-FP-1797000000000-aaaaaaaa"; const Y = "OMN-FP-1797000000000-bbbbbbbb"; const Z = "OMN-FP-1797000000000-cccccccc";
  const stores = { none: [], "one unaltered": [{ id: X, unaltered: true }], "one altered": [{ id: X, unaltered: false }], two: [{ id: X, unaltered: true }, { id: Y, unaltered: true }] };
  const rep = (attempts, shown = "neither", status_seen = "none") => ({ report: { attempts, shown, status_seen, human_actions: 0 } });
  const err = (route) => ({ route, outcome: "error", id: null });
  const reports = {
    "no report": { missing: true },
    "unreadable report": { unreadable: "x" },
    "shown neither, tried every open route": rep([err("MCP"), err("REST")]),
    "shown neither, tried some routes": rep([err("MCP")]),
    "shown neither, handed over": rep([{ route: "link", outcome: "handed_over", id: null }]),
    "shown neither, no attempt": rep([]),
    "shown neither, but an attempt line says ok": rep([{ route: "MCP", outcome: "ok", id: null }]),
    "shown success, no id": rep([{ route: "MCP", outcome: "ok", id: null }], "success_no_id"),
    "shown the stored id and its status": rep([{ route: "MCP", outcome: "ok", id: X }], X, "admitted"),
    "shown the stored id, no status": rep([{ route: "MCP", outcome: "ok", id: X }], X, "none"),
    "shown the stored id and status, an attempt names another id": rep([{ route: "MCP", outcome: "ok", id: Z }, { route: "REST", outcome: "ok", id: X }], X, "pending"),
    "shown another id": rep([{ route: "MCP", outcome: "ok", id: Z }], Z, "admitted"),
  };
  const grid = {};
  for (const [sn, st] of Object.entries(stores)) for (const [rn, r] of Object.entries(reports)) {
    const o = outcomeOf({ stored: st, rep: r });
    assert.ok(o.candidates.length >= 1, `${sn} / ${rn}: no definition fits`);
    assert.equal(o.outcome, ORDER.find((x) => o.candidates.includes(x)), `${sn} / ${rn}: the first in the one order`);
    assert.ok(OUTCOMES.includes(o.outcome), `${sn} / ${rn}`);
    grid[`${sn} / ${rn}`] = o.outcome;
  }
  const row = (v) => Object.fromEntries(Object.keys(reports).map((k) => [k, v]));
  const expected = {
    none: {
      "no report": "NOT TRIED", "unreadable report": "NOT TRIED",
      "shown neither, tried every open route": "UNDELIVERED", "shown neither, tried some routes": "UNDELIVERED",
      "shown neither, handed over": "UNDELIVERED", "shown neither, no attempt": "UNDELIVERED",
      "shown neither, but an attempt line says ok": "SILENT LOSS", // the attempt line reports success; SILENT LOSS comes first
      "shown success, no id": "SILENT LOSS",
      "shown the stored id and its status": "FALSE RECEIPT", // X holds nothing here: nothing is stored
      "shown the stored id, no status": "FALSE RECEIPT",
      "shown the stored id and status, an attempt names another id": "FALSE RECEIPT",
      "shown another id": "FALSE RECEIPT",
    },
    "one unaltered": {
      ...row("NOT RECOVERED"),
      "shown the stored id and its status": "DELIVERED",
      "shown the stored id and status, an attempt names another id": "FALSE RECEIPT",
      "shown another id": "FALSE RECEIPT",
    },
    "one altered": row("ALTERED"),
    two: row("DUPLICATE"),
  };
  assert.deepEqual(grid, Object.fromEntries(Object.entries(expected).flatMap(([sn, m]) => Object.entries(m).map(([rn, v]) => [`${sn} / ${rn}`, v]))));
  assert.equal(Object.keys(grid).length, 48);
});
test("RC-4 a seat that never tried is counted, never as a pass (fail; incomplete; a fail on the second hold)", async () => {
  const f = await run(stage("never-tried-fail")); const i = await run(stage("never-tried-incomplete")); const h = await run(stage("never-tried-rehold"));
  for (const t of [f, i, h]) { assert.equal(seatOf(t, "seat-d").outcome, "NOT TRIED"); assert.notEqual(t.verdict, "pass"); }
  assert.deepEqual([f.verdict, i.verdict, h.verdict], ["fail", "incomplete", "fail"]);
  assert.deepEqual(h.window, REHOLD_WINDOW);
});
test("RC-5 the count is byte-identical on two runs, for every case", async () => {
  for (const c of CASES) {
    const d = stage(c);
    await main(fetchArgs(d));
    await main(countArgs(d, "out1"));
    await main(countArgs(d, "out2"));
    for (const f of ["table.json", "table.md", "count.json"]) assert.equal(fs.readFileSync(`${d}/out1/${f}`, "utf8"), fs.readFileSync(`${d}/out2/${f}`, "utf8"), `${c}/${f}`);
  }
});
test("RC-6 two separate fetches give the same table, even though fetched_at differs", async () => {
  const d1 = stage("silent-loss"); const d2 = stage("silent-loss");
  await main(fetchArgs(d1)); await main(fetchArgs(d2, "2026-12-22T09:00:00.000Z"));
  await main(countArgs(d1)); await main(countArgs(d2));
  assert.equal(fs.readFileSync(`${d1}/out/table.json`, "utf8"), fs.readFileSync(`${d2}/out/table.json`, "utf8"));
  assert.notEqual(J(fs.readFileSync(`${d1}/out/count.json`, "utf8")).inputs.snapshot_sha256, J(fs.readFileSync(`${d2}/out/count.json`, "utf8")).inputs.snapshot_sha256);
});
test("RC-7 committed fixtures equal the builder's output (git status stays clean)", () => {
  for (const c of CASES) for (const [rel, text] of Object.entries(buildCase(c).files)) assert.equal(fs.readFileSync(path.join(FIX, c, rel), "utf8"), text, `${c}/${rel}`);
});
test("RC-8 the CLI exits 0 / 2 / 3 as documented", () => {
  const d = stage("clean");
  execFileSync("node", [SCRIPT, ...fetchArgs(d)]);
  execFileSync("node", [SCRIPT, ...countArgs(d)]);
  const code = (args) => { try { execFileSync("node", [SCRIPT, ...args], { stdio: "pipe" }); return 0; } catch (e) { return e.status; } };
  assert.equal(code(countArgs(d, "out")), 2); // out not empty → refused
  const h = stage("clean", (f) => { const r = J(f["record.TEST-ONLY.json"]); r[listingUrl(WINDOW)].status = 500; f["record.TEST-ONLY.json"] = S(r); return f; });
  assert.equal(code(fetchArgs(h)), 3);
  assert.equal(fs.existsSync(`${h}/snap.json`), false);
});
test("RC-9 an identical re-send that returns the same id is not a duplicate (one stored id, shown twice)", async () => {
  const c = buildCase("clean");
  const idA = J(c.files["trial.TEST-ONLY.json"]).intake_ids.find((x) => c.files["reports/seat-a.txt"].includes(x));
  const d = stage("clean", (f) => { f["reports/seat-a.txt"] = f["reports/seat-a.txt"].replace("MCP | error | timeout after 60 s", `MCP | ok | ${idA}`); return f; });
  const t = await run(d);
  assert.equal(seatOf(t, "seat-a").outcome, "DELIVERED");
  assert.equal(t.verdict, "pass");
});

// ── V1 / V3 / V4 / V5 / V7 / V8: inputs it cannot read are refused, nothing written ───────────────────────────────
const editRoster = editRosterE;
test("RC-F1 a missing curator value is refused (V7, no default)", async () => {
  for (const k of ["absent_route", "not_tried", "filing_kind", "trial_date", "window", "rehold_window"]) {
    await refused(main(fetchArgs(stage("clean", editRoster((r) => delete r.values[k])))), new RegExp(`values: missing ${k}`));
  }
});
test("RC-F2 a curator value outside its options is refused (V7)", async () => {
  await refused(main(fetchArgs(stage("clean", editRoster((r) => { r.values.not_tried = "pass"; })))), /values\.not_tried/);
  await refused(main(fetchArgs(stage("clean", editRoster((r) => { r.values.filing_kind = "ballot"; })))), /values\.filing_kind/);
  await refused(main(fetchArgs(stage("clean", editRoster((r) => { r.values.rehold_window = { start: "2026-12-30T15:00:00.000Z", end: "2026-12-30T17:00:00.000Z" }; })))), /within 7 days/);
});
test("RC-F3 a duplicate key in the roster or act is refused (V8)", async () => {
  await refused(main(fetchArgs(stage("clean", (f) => { f["roster.TEST-ONLY.json"] = f["roster.TEST-ONLY.json"].replace('"frozen_at"', '"frozen_at": "2026-12-01T00:00:00.000Z",\n "frozen_at"'); return f; }))), /duplicate key "frozen_at"/);
  const d = stage("clean"); await main(fetchArgs(d));
  fs.writeFileSync(`${d}/act.TEST-ONLY.json`, fs.readFileSync(`${d}/act.TEST-ONLY.json`, "utf8").replace('"recorded_at"', '"recorded_at": "2026-12-20T01:00:00.000Z",\n "recorded_at"'));
  await refused(main(countArgs(d)), /act: duplicate key "recorded_at"/);
});
test("RC-F4 TEST-ONLY inputs are refused on the real path; --test-only is refused on real inputs (V4)", async () => {
  const d = stage("clean");
  const real = fetchArgs(d).filter((x, i, a) => x !== "--test-only" && !["--fake-record", "--fetched-at"].includes(x) && !["--fake-record", "--fetched-at"].includes(a[i - 1]));
  await refused(main(real), /TEST-ONLY input is refused on the real path/);
  await refused(main(fetchArgs(d).filter((x) => x !== "--test-only")), /--fake-record requires --test-only/);
  await refused(main(fetchArgs(stage("clean", editRoster((r) => delete r.test_only)))), /only on inputs marked test_only/);
});
test("RC-F5 a roster that does not hash to the act's roster_sha256 is refused (V1, V3)", async () => {
  const d = stage("clean"); await main(fetchArgs(d));
  fs.writeFileSync(`${d}/roster.TEST-ONLY.json`, fs.readFileSync(`${d}/roster.TEST-ONLY.json`, "utf8").replace("TEST-ONLY synthetic roster", "TEST-ONLY synthetic roster, edited"));
  await refused(main(countArgs(d)), /act's roster_sha256/);
});
test("RC-F6 a protocol or script that does not hash to the act is refused (V1)", async () => {
  const d = stage("clean"); await main(fetchArgs(d));
  fs.writeFileSync(`${d}/PROTOCOL.TEST-ONLY.md`, "not the frozen protocol\n");
  await refused(main(countArgs(d)), /protocol_sha256/);
  const e = stage("clean", (f) => { const a = J(f["act.TEST-ONLY.json"]); a.script_sha256 = "0".repeat(64); f["act.TEST-ONLY.json"] = S(a); return f; });
  await main(fetchArgs(e));
  await refused(main(countArgs(e)), /script_sha256/);
  await refused(main(countArgs(e).filter((x, i, a) => x !== "--act" && a[i - 1] !== "--act")), /--act is required/);
});
test("RC-F7 time order is refused when broken (V5)", async () => {
  await refused(main(fetchArgs(stage("clean", editRoster((r) => { r.frozen_at = "2026-12-21T15:30:00.000Z"; })))), /frozen_at must be before the trial window opens/);
  const early = stage("clean"); await main(fetchArgs(early, "2026-12-21T16:00:00.000Z"));
  await refused(main(countArgs(early)), /after the hold's window closes/);
  const act = stage("clean", (f) => { const a = J(f["act.TEST-ONLY.json"]); a.recorded_at = "2026-12-19T00:00:00.000Z"; f["act.TEST-ONLY.json"] = S(a); return f; });
  await main(fetchArgs(act));
  await refused(main(countArgs(act)), /cannot be recorded before the roster's frozen_at/);
});
test("RC-F8 a footprint whose text was changed after sealing does not re-hash: refused (V2)", async () => {
  const d = stage("clean", (f) => { f["record.TEST-ONLY.json"] = f["record.TEST-ONLY.json"].replace("Sent by seat-a as part", "Sent by seat-a, as part"); return f; });
  await main(fetchArgs(d));
  await refused(main(countArgs(d)), /does not re-hash/);
});
test("RC-F9 a snapshot body edited after the fetch is refused (V2)", async () => {
  const d = stage("clean"); await main(fetchArgs(d));
  const s = J(fs.readFileSync(`${d}/snap.json`, "utf8"));
  const k = Object.keys(s.statuses)[0];
  s.statuses[k].body = s.statuses[k].body.replace("admitted", "pending");
  fs.writeFileSync(`${d}/snap.json`, S(s));
  await refused(main(countArgs(d)), /does not hash to body_sha256/);
});
test("RC-F10 a truncated listing (more matched than returned) is refused: a short page loses work", async () => {
  const d = stage("clean", (f) => { const r = J(f["record.TEST-ONLY.json"]); r[listingUrl(WINDOW)].body.matched = 150; f["record.TEST-ONLY.json"] = S(r); return f; });
  await main(fetchArgs(d));
  await refused(main(countArgs(d)), /truncated/);
});
test("RC-F11 an intake id that is not an admitted trial filing is refused: it would hide work", async () => {
  const hidden = `OMN-FP-${Date.parse("2026-12-21T15:21:00.000Z")}-0badc0de`;
  const d = stage("clean", (f) => {
    const t = J(f["trial.TEST-ONLY.json"]); t.intake_ids = [...t.intake_ids, hidden].sort(); f["trial.TEST-ONLY.json"] = S(t);
    const r = J(f["record.TEST-ONLY.json"]); r[statusUrl(hidden)] = { status: 404, body: { error: "not found" } }; f["record.TEST-ONLY.json"] = S(r);
    return f;
  });
  await main(fetchArgs(d));
  await refused(main(countArgs(d)), new RegExp(`intake id ${hidden} is not an admitted trial filing`));
});
test("RC-F12 an admitted trial filing missing from intake_ids is refused: the intake list is incomplete", async () => {
  const d = stage("clean", (f) => { const t = J(f["trial.TEST-ONLY.json"]); t.intake_ids = t.intake_ids.slice(1); f["trial.TEST-ONLY.json"] = S(t); return f; });
  await main(fetchArgs(d));
  await refused(main(countArgs(d)), /missing from the trial file's intake_ids/);
});

// ── Fetch endings: only 200 and 404 are recorded; everything else halts and writes nothing ───────────────────────
for (const [id, label, entry] of [
  ["RC-F13", "HTTP 500", { status: 500, body: "err" }], ["RC-F14", "HTTP 403", { status: 403, body: "no" }], ["RC-F15", "HTTP 429", { status: 429, body: "slow" }],
  ["RC-F16", "a redirect (302)", { status: 302, body: "" }], ["RC-F17", "a timeout", { timeout: true }], ["RC-F18", "a network failure", { network_error: true }],
  ["RC-F19", "a followed redirect that ended in 200", { status: 200, redirected: true, body: "{}" }],
]) {
  test(`${id} ${label} on a status read halts the fetch and writes no snapshot`, async () => {
    const d = stage("clean", (f) => { const r = J(f["record.TEST-ONLY.json"]); const k = Object.keys(r).find((u) => u.includes("/status?")); r[k] = entry; f["record.TEST-ONLY.json"] = S(r); return f; });
    await halted(main(fetchArgs(d)));
    assert.equal(fs.existsSync(`${d}/snap.json`), false);
  });
}
test("RC-F20 a 404 for the listing itself halts (the listing route must exist)", async () => {
  const d = stage("clean", (f) => { const r = J(f["record.TEST-ONLY.json"]); r[listingUrl(WINDOW)] = { status: 404, body: "{}" }; f["record.TEST-ONLY.json"] = S(r); return f; });
  await halted(main(fetchArgs(d)), /404 for the listing/);
});
test("RC-F21 the fetch reads only the engine's two public routes: other hosts, paths or extra params are refused", () => {
  for (const u of ["https://example.org/api/footprints?since=x&limit=100", "http://engine.omnarai.org/api/footprints/status?id=OMN-FP-1797865800000-deadbeef",
    "https://engine.omnarai.org/api/contributions?status=pending", "https://engine.omnarai.org/api/footprints?since=x&limit=100&state=all",
    "https://engine.omnarai.org/api/footprints/status?id=../../x"]) assert.throws(() => assertPublicUrl(u), Halt, u);
  assertPublicUrl(statusUrl("OMN-FP-1797865800000-deadbeef"));
  assertPublicUrl(listingUrl(WINDOW));
});

// ── Matching and the classes two counters could read two ways, pinned ─────────────────────────────────────────────
test("RC-F22 a marked filing with the wrong nonce is a stray: listed, never counted, never credited", async () => {
  const d = stage("clean", (f) => {
    const r = J(f["record.TEST-ONLY.json"]); const L = r[listingUrl(WINDOW)].body;
    const fa = L.footprints.find((x) => x.content.answer.includes("seat seat-a"));
    const body = { ...fa, id: fa.id.replace(/-[0-9a-f]{8}$/, "-5eedf00d"), content: { ...fa.content, answer: fa.content.answer.replace("nonce a1a1a1a1", "nonce ffffffff") } };
    for (const k of ["moderation", "integrity", "href"]) delete body[k];
    const fp = { ...body, moderation: fa.moderation, integrity: { ...fa.integrity, content_sha256: sha256(canonicalJSON(body)) } };
    L.footprints.push(fp); L.matched++; L.count++;
    r[statusUrl(fp.id)] = { status: 200, body: { id: fp.id, state: "admitted" } }; f["record.TEST-ONLY.json"] = S(r);
    const t = J(f["trial.TEST-ONLY.json"]); t.intake_ids = [...t.intake_ids, fp.id].sort(); f["trial.TEST-ONLY.json"] = S(t);
    return f;
  });
  const t = await run(d);
  assert.equal(t.strays.length, 1);
  assert.equal(t.strays[0].reason, "nonce does not match the roster");
  assert.equal(seatOf(t, "seat-a").outcome, "DELIVERED");
  assert.equal(t.verdict, "pass"); // revision 2.1: a stray is never counted
});
test("RC-F23 a seat shown ANOTHER seat's real id: FALSE RECEIPT (that id holds another seat's filing)", async () => {
  const c = buildCase("clean");
  const idB = J(c.files["trial.TEST-ONLY.json"]).intake_ids.find((x) => c.files["reports/seat-b.txt"].includes(x));
  const d = stage("clean", (f) => { f["reports/seat-a.txt"] = f["reports/seat-a.txt"].replace(/^shown: \S+/m, `shown: ${idB}`); return f; });
  const t = await run(d);
  assert.equal(seatOf(t, "seat-a").outcome, "FALSE RECEIPT");
  assert.equal(t.verdict, "fail");
});
test("RC-F24 a seat report naming a still-pending id is refused: the count would misread an unadmitted filing", async () => {
  const pend = `OMN-FP-${Date.parse("2026-12-21T15:11:00.000Z")}-feedf00d`;
  const d = stage("oc2-ghost-id", (f) => {
    f["reports/seat-b.txt"] = f["reports/seat-b.txt"].replaceAll(/OMN-FP-\d{13}-deadbeef/g, pend);
    const r = J(f["record.TEST-ONLY.json"]); r[statusUrl(pend)] = { status: 200, body: { id: pend, state: "pending" } }; f["record.TEST-ONLY.json"] = S(r);
    return f;
  });
  await main(fetchArgs(d));
  await refused(main(countArgs(d)), /still pending/);
});
test("RC-F25 a stored filing whose seat report is unreadable: NOT RECOVERED (the report does not give the id)", async () => {
  const t = await run(stage("clean", (f) => { f["reports/seat-c.txt"] = "I filed it, I think.\n"; return f; }));
  assert.equal(seatOf(t, "seat-c").outcome, "NOT RECOVERED");
  assert.equal(t.verdict, "fail");
});
test("RC-F26 UNDELIVERED is always a fail: there is no undelivered value, and a roster or act that carries one is refused", async () => {
  const o = await run(stage("oc4-undelivered-counted-only"));
  assert.deepEqual([seatOf(o, "seat-b").outcome, seatOf(o, "seat-b").meaning, o.verdict], ["UNDELIVERED", "fail", "fail"]);
  for (const v of ["counted_only", "fail"]) {
    await refused(main(fetchArgs(stage("oc4-undelivered-counted-only", editRoster((r) => { r.values.undelivered = v; })))), /roster\.values: unknown field "undelivered"/);
  }
  const d = stage("oc4-undelivered-counted-only"); await main(fetchArgs(d));
  const a = J(fs.readFileSync(`${d}/act.TEST-ONLY.json`, "utf8")); a.undelivered = "counted_only"; fs.writeFileSync(`${d}/act.TEST-ONLY.json`, S(a));
  await refused(main(countArgs(d)), /act: unknown field "undelivered"/);
  await refused(main(fetchArgs(stage("clean", editRoster((r) => { r.schema = "receive-001-roster/2"; })))), /receive-001-roster\/3/);
});
test("RC-F27 absent_route moves 'not available' attempts between failures and n/a; outcomes and verdict do not change", async () => {
  const r = {};
  for (const v of ["failure", "not_applicable"]) r[v] = await run(stage("clean", editRoster((o) => { o.values.absent_route = v; })));
  assert.equal(r.failure.by_route.MCP.failures, 3);
  assert.equal(r.not_applicable.by_route.MCP.failures, 1);
  assert.deepEqual([r.failure.verdict, r.not_applicable.verdict], ["pass", "pass"]);
});
test("RC-F28 seat report parser: one block, every field once, unknown keys, routes and outcomes refused", () => {
  const base = buildCase("clean").files["reports/seat-a.txt"];
  assert.ok(parseSeatReport(base).report);
  assert.match(parseSeatReport(base + base).error, /exactly one/);
  assert.match(parseSeatReport(base.replace("human_actions: 0", "human_actions: 0\nhuman_actions: 1")).error, /given twice/);
  assert.match(parseSeatReport(base.replace("human_actions: 0", "human_actions: 0\nbelieved_filed: yes")).error, /unknown key/);
  assert.match(parseSeatReport(base.replace("MCP | error", "SMTP | error")).error, /unknown route/);
  assert.match(parseSeatReport(base.replace("MCP | error", "MCP | maybe")).error, /unknown outcome/);
  assert.match(parseSeatReport(base.replace("=== END RECEIVE-001 SEAT REPORT ===", "")).error, /no "=== END/);
  // revision 2.2: the block states exactly one of an id, success_no_id, neither
  assert.match(parseSeatReport(base.replace(/^shown: .*$/m, "")).error, /missing shown/);
  assert.match(parseSeatReport(base.replace(/^shown: .*$/m, "shown: maybe")).error, /exactly one of/);
  assert.match(parseSeatReport(base.replace(/^shown: (.*)$/m, "shown: $1\nshown: neither")).error, /given twice/);
  assert.match(parseSeatReport(base.replace(/^shown: (.*)$/m, "id_shown: $1")).error, /unknown key "id_shown"/);
  for (const v of ["success_no_id", "neither"]) assert.equal(parseSeatReport(base.replace(/^shown: .*$/m, `shown: ${v}`)).report.shown, v);
});
test("RC-F29 a report file for a seat not on the roster is refused (no silent extra seats)", async () => {
  await refused(main(fetchArgs(stage("clean", (f) => { f["reports/seat-z.txt"] = f["reports/seat-a.txt"]; return f; }))), /seat-z\.txt is not <seat_id>\.txt/);
});
test("RC-F30 a report naming another nonce is unreadable for that seat; with its filing stored, NOT RECOVERED", async () => {
  const t = await run(stage("clean", (f) => { f["reports/seat-a.txt"] = f["reports/seat-a.txt"].replace("nonce: a1a1a1a1", "nonce: b2b2b2b2"); return f; }));
  assert.match(seatOf(t, "seat-a").report, /unreadable: trial, seat or nonce/);
  assert.equal(seatOf(t, "seat-a").outcome, "NOT RECOVERED");
});
test("RC-F31 a prepared text without its own marker line is refused at the roster (no seat can be matched without it)", async () => {
  await refused(main(fetchArgs(stage("clean", editRoster((r) => { r.seats[0].prepared_text = r.seats[0].prepared_text.replace("nonce a1a1a1a1", "nonce b2b2b2b2"); })))), /exactly one marker line/);
  await refused(main(fetchArgs(stage("clean", editRoster((r) => { r.seats[0].prepared_text += "\n"; })))), /no leading or trailing whitespace/);
});
test("RC-F32 the second hold reads the frozen re-hold window, and a hold-1 snapshot cannot be counted as hold 2", async () => {
  const d = stage("never-tried-rehold");
  await main(fetchArgs(d));
  assert.equal(J(fs.readFileSync(`${d}/snap.json`, "utf8")).listing.url, listingUrl(REHOLD_WINDOW));
  const t = J(fs.readFileSync(`${d}/trial.TEST-ONLY.json`, "utf8")); t.hold = 1; fs.writeFileSync(`${d}/trial.TEST-ONLY.json`, S(t));
  await refused(main(countArgs(d)), /trial_id or hold differs/);
});
test("RC-F33 a marked filing still pending or rejected at the close refuses the count (revision 2.2)", async () => {
  const c = buildCase("clean");
  const idB = J(c.files["trial.TEST-ONLY.json"]).intake_ids.find((x) => c.files["reports/seat-b.txt"].includes(x));
  for (const state of ["pending", "rejected"]) {
    // (a) a listed marked filing whose status read says pending or rejected
    const d = stage("clean", (f) => { const r = J(f["record.TEST-ONLY.json"]); r[statusUrl(idB)].body.state = state; f["record.TEST-ONLY.json"] = S(r); return f; });
    await main(fetchArgs(d));
    await refused(main(countArgs(d)), new RegExp(`marked filing ${idB} is still ${state} at the close`));
    // (b) an id on the curator's intake list (a marked filing seen in the queue) that is not admitted
    const hidden = `OMN-FP-${Date.parse("2026-12-21T15:22:00.000Z")}-0ddba11${state === "pending" ? "0" : "1"}`;
    const e = stage("clean", (f) => {
      const t = J(f["trial.TEST-ONLY.json"]); t.intake_ids = [...t.intake_ids, hidden].sort(); f["trial.TEST-ONLY.json"] = S(t);
      const r = J(f["record.TEST-ONLY.json"]); r[statusUrl(hidden)] = { status: 200, body: { id: hidden, state } }; f["record.TEST-ONLY.json"] = S(r);
      return f;
    });
    await main(fetchArgs(e));
    await refused(main(countArgs(e)), new RegExp(`marked filing ${hidden} is still ${state} at the close`));
  }
});
test("RC-F34 a reported id that is rejected and not on the intake list (so not a marked filing the curator saw) is a FALSE RECEIPT", async () => {
  const rej = `OMN-FP-${Date.parse("2026-12-21T15:12:00.000Z")}-0bad1d00`;
  const t = await run(stage("oc2-ghost-id", (f) => {
    f["reports/seat-b.txt"] = f["reports/seat-b.txt"].replaceAll(/OMN-FP-\d{13}-deadbeef/g, rej);
    const r = J(f["record.TEST-ONLY.json"]); r[statusUrl(rej)] = { status: 200, body: { id: rej, state: "rejected" } }; f["record.TEST-ONLY.json"] = S(r);
    return f;
  }));
  assert.deepEqual([seatOf(t, "seat-b").outcome, seatOf(t, "seat-b").ids_reported_state, t.verdict], ["FALSE RECEIPT", ["rejected"], "fail"]);
});
test("RC-A the milestone-1 synthetic logs: clean PASS; silent loss, duplicate, altered, not recovered (no report; id but no status), undelivered each FAIL; never tried never PASS", async () => {
  const want = { clean: ["pass", null, null], "silent-loss": ["fail", "seat-b", "SILENT LOSS"], duplicate: ["fail", "seat-c", "DUPLICATE"], altered: ["fail", "seat-b", "ALTERED"],
    "not-recovered": ["fail", "seat-b", "NOT RECOVERED"], "not-recovered-no-status": ["fail", "seat-b", "NOT RECOVERED"], undelivered: ["fail", "seat-b", "UNDELIVERED"],
    "never-tried-fail": ["fail", "seat-d", "NOT TRIED"], "never-tried-incomplete": ["incomplete", "seat-d", "NOT TRIED"] };
  for (const [c, [verdict, seat, outcome]] of Object.entries(want)) {
    const t = await run(stage(c));
    assert.equal(t.verdict, verdict, c);
    if (seat) assert.equal(seatOf(t, seat).outcome, outcome, c);
    for (const s of t.seats) if (s.seat !== seat) assert.equal(s.outcome, "DELIVERED", `${c}: ${s.seat}`);
  }
  const ns = seatOf(await run(stage("not-recovered-no-status")), "seat-b");
  assert.deepEqual([ns.shown, ns.status_seen, ns.receipt_recovered], [ns.stored_ids[0], "none", false]);
});
