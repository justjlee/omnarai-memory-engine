// Tests for scripts/receive-001-count.mjs (RECEIVE-001 counting script). TEST-ONLY synthetic inputs, fake network,
// no key, no spend. Built by Claude (Claude chat, Claude Opus 5.5), round 32 item 9A.
// Run: node --test scripts/test-receive-001-count.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { main, Refusal, Halt, parseSeatReport, assertPublicUrl, canonicalJSON, sha256, listingUrl, statusUrl } from "./receive-001-count.mjs";
import { buildCase, CASES, FETCHED_AT, WINDOW_START } from "./lib/receive-001-fixtures.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(HERE, "fixtures", "receive-001");
const SCRIPT = path.join(HERE, "receive-001-count.mjs");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "r001-"));

// Materialise a case (optionally edited) in a temp dir.
function stage(name, edit = (f) => f) {
  const files = edit({ ...buildCase(name).files });
  const dir = tmp();
  for (const [rel, text] of Object.entries(files)) { if (text == null) continue; fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); }
  fs.mkdirSync(path.join(dir, "reports"), { recursive: true });
  return dir;
}
const J = (t) => JSON.parse(t);
const S = (o) => JSON.stringify(o, null, 1) + "\n";
const fetchArgs = (d, extra = []) => ["fetch", "--roster", `${d}/roster.TEST-ONLY.json`, "--trial", `${d}/trial.TEST-ONLY.json`, "--reports", `${d}/reports`, "--out", `${d}/snap.json`, "--test-only", "--fake-record", `${d}/record.TEST-ONLY.json`, "--fetched-at", FETCHED_AT, ...extra];
const countArgs = (d, out = "out", extra = []) => ["count", "--roster", `${d}/roster.TEST-ONLY.json`, "--trial", `${d}/trial.TEST-ONLY.json`, "--reports", `${d}/reports`, "--snapshot", `${d}/snap.json`, "--out", `${d}/${out}`, "--test-only", ...extra];
async function run(d) { await main(fetchArgs(d)); await main(countArgs(d)); return J(fs.readFileSync(`${d}/out/table.json`, "utf8")); }
const refused = (p, re) => assert.rejects(p, (e) => e instanceof Refusal && (!re || re.test(e.message)));
const halted = (p, re) => assert.rejects(p, (e) => e instanceof Halt && (!re || re.test(e.message)));
// Re-seal a fake record after editing it (rosters must also be re-bound in the trial file).
const rebindTrial = (f) => { const t = J(f["trial.TEST-ONLY.json"]); t.roster_sha256 = sha256(f["roster.TEST-ONLY.json"]); f["trial.TEST-ONLY.json"] = S(t); return f; };

// ── The three synthetic logs the draft's milestone 1 names, plus the never-tried seat ─────────────────────────────
test("RC-1 clean trial: pass, zero errors, every seat recovers its id", async () => {
  const t = await run(stage("clean"));
  assert.equal(t.verdict, "pass");
  assert.deepEqual([t.totals.silent_loss, t.totals.false_receipt, t.totals.duplicate, t.totals.unrecovered], [0, 0, 0, 0]);
  assert.deepEqual(t.seats.map((s) => s.receipt_recovered), ["yes", "yes", "yes"]);
  assert.equal(t.by_route.MCP.failures, 1); // a timeout then a success: counted as one failure, descriptively
  assert.equal(t.seats.find((s) => s.seat === "seat-c").human_actions, 1); // a link the curator taps is a human action
});
test("RC-2 one silent loss: fail, naming the seat (and the false receipt it was shown)", async () => {
  const t = await run(stage("silent-loss"));
  assert.equal(t.verdict, "fail");
  const b = t.seats.find((s) => s.seat === "seat-b");
  assert.deepEqual([b.silent_loss, b.false_receipt, b.receipt_recovered], [1, 1, "no"]);
  assert.ok(t.fail_reasons.includes("seat-b: silent loss (1)"));
  assert.equal(t.totals.silent_loss, 1);
});
test("RC-3 one duplicate: fail, naming the seat and both ids", async () => {
  const t = await run(stage("duplicate"));
  assert.equal(t.verdict, "fail");
  const c = t.seats.find((s) => s.seat === "seat-c");
  assert.equal(c.duplicate, 1);
  assert.equal(c.stored_ids.length, 2);
  assert.ok(t.fail_reasons.includes("seat-c: duplicate (1)"));
});
test("RC-4 a seat that never tried is counted, never as no failure (not_tried = fail → fail; = incomplete → incomplete, never pass)", async () => {
  const f = await run(stage("never-tried-fail"));
  const i = await run(stage("never-tried-incomplete"));
  for (const t of [f, i]) {
    const d = t.seats.find((s) => s.seat === "seat-d");
    assert.equal(d.outcome, "NOT_TRIED (no report)");
    assert.equal(t.totals.not_tried, 1);
    assert.notEqual(t.verdict, "pass");
  }
  assert.equal(f.verdict, "fail");
  assert.equal(i.verdict, "incomplete");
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
test("RC-6 two separate fetches give the same table (the comparable output), even if fetched_at differs", async () => {
  const d1 = stage("silent-loss"); const d2 = stage("silent-loss");
  await main(fetchArgs(d1));
  await main(fetchArgs(d2).map((x) => (x === FETCHED_AT ? "2026-12-22T09:00:00.000Z" : x)));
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
  const h = stage("clean", (f) => { const r = J(f["record.TEST-ONLY.json"]); r[listingUrl({ window_start: WINDOW_START })].status = 500; f["record.TEST-ONLY.json"] = S(r); return f; });
  assert.equal(code(fetchArgs(h)), 3);
  assert.equal(fs.existsSync(`${h}/snap.json`), false);
});

// ── V7 / V8 / V4 / V1 / V5: inputs it cannot read are refused, nothing written ────────────────────────────────────
test("RC-F1 a missing curator value is refused (V7, no default)", async () => {
  const d = stage("clean", (f) => { const r = J(f["roster.TEST-ONLY.json"]); delete r.values.not_tried; f["roster.TEST-ONLY.json"] = S(r); return rebindTrial(f); });
  await refused(main(fetchArgs(d)), /values: missing not_tried/);
});
test("RC-F2 a curator value outside its options is refused (V7)", async () => {
  const d = stage("clean", (f) => { const r = J(f["roster.TEST-ONLY.json"]); r.values.undelivered = "pass"; f["roster.TEST-ONLY.json"] = S(r); return rebindTrial(f); });
  await refused(main(fetchArgs(d)), /values\.undelivered/);
});
test("RC-F3 a duplicate key in the roster is refused (V8)", async () => {
  const d = stage("clean", (f) => { f["roster.TEST-ONLY.json"] = f["roster.TEST-ONLY.json"].replace('"frozen_at"', '"frozen_at": "2026-12-01T00:00:00.000Z",\n "frozen_at"'); return rebindTrial(f); });
  await refused(main(fetchArgs(d)), /duplicate key "frozen_at"/);
});
test("RC-F4 TEST-ONLY inputs are refused on the real path; --test-only is refused on real inputs (V4)", async () => {
  const d = stage("clean");
  await refused(main(fetchArgs(d).filter((x) => x !== "--test-only").filter((x, i, a) => !(x === "--fake-record" || a[i - 1] === "--fake-record") && !(x === "--fetched-at" || a[i - 1] === "--fetched-at"))), /TEST-ONLY input is refused on the real path/);
  await refused(main(fetchArgs(d).filter((x) => x !== "--test-only")), /--fake-record requires --test-only/);
  const r = stage("clean", (f) => { const o = J(f["roster.TEST-ONLY.json"]); delete o.test_only; f["roster.TEST-ONLY.json"] = S(o); return rebindTrial(f); });
  await refused(main(fetchArgs(r)), /only on inputs marked test_only/);
});
test("RC-F5 a roster that does not hash to the trial file's roster_sha256 is refused (V1, V3)", async () => {
  const d = stage("clean");
  await main(fetchArgs(d));
  fs.writeFileSync(`${d}/roster.TEST-ONLY.json`, fs.readFileSync(`${d}/roster.TEST-ONLY.json`, "utf8").replace("TEST-ONLY synthetic roster", "TEST-ONLY synthetic roster, edited"));
  await refused(main(countArgs(d)), /roster_sha256/);
});
test("RC-F6 a protocol file that does not hash to protocol_sha256 is refused when given (V1)", async () => {
  const d = stage("clean");
  await main(fetchArgs(d));
  fs.writeFileSync(`${d}/PROTOCOL.md`, "not the frozen protocol\n");
  await refused(main(countArgs(d, "out", ["--protocol", `${d}/PROTOCOL.md`])), /protocol_sha256/);
});
test("RC-F7 time order: roster frozen after the window opens, or a snapshot fetched before it closes, is refused (V5)", async () => {
  const late = stage("clean", (f) => { const r = J(f["roster.TEST-ONLY.json"]); r.frozen_at = "2026-12-21T15:30:00.000Z"; f["roster.TEST-ONLY.json"] = S(r); return rebindTrial(f); });
  await main(fetchArgs(late));
  await refused(main(countArgs(late)), /frozen before the trial window opens/);
  const early = stage("clean");
  await main(fetchArgs(early).map((x) => (x === FETCHED_AT ? "2026-12-21T16:00:00.000Z" : x)));
  await refused(main(countArgs(early)), /after the trial window closes/);
});

// ── V2: recompute from raw records; a tampered or incomplete record cannot pass ───────────────────────────────────
test("RC-F8 a footprint whose text was changed after sealing does not re-hash: refused (V2)", async () => {
  const d = stage("clean", (f) => { f["record.TEST-ONLY.json"] = f["record.TEST-ONLY.json"].replace("Prepared RECEIVE-001 delivery-trial contribution (TEST-ONLY).", "Prepared RECEIVE-001 delivery-trial contribution (TEST-ONLY)!"); return f; });
  await main(fetchArgs(d));
  await refused(main(countArgs(d)), /does not re-hash/);
});
test("RC-F9 a snapshot body edited after the fetch is refused (V2)", async () => {
  const d = stage("clean");
  await main(fetchArgs(d));
  const s = J(fs.readFileSync(`${d}/snap.json`, "utf8"));
  const k = Object.keys(s.statuses)[0];
  s.statuses[k].body = s.statuses[k].body.replace("admitted", "pending");
  fs.writeFileSync(`${d}/snap.json`, S(s));
  await refused(main(countArgs(d)), /does not hash to body_sha256/);
});
test("RC-F10 a truncated listing (more matched than returned) is refused: a short page loses work", async () => {
  const d = stage("clean", (f) => { const r = J(f["record.TEST-ONLY.json"]); r[listingUrl({ window_start: WINDOW_START })].body.matched = 150; f["record.TEST-ONLY.json"] = S(r); return f; });
  await main(fetchArgs(d));
  await refused(main(countArgs(d)), /truncated/);
});
test("RC-F11 an intake id that is not an admitted trial filing (e.g. rejected as a duplicate) is refused: it would hide work", async () => {
  const hidden = `OMN-FP-${Date.parse("2026-12-21T15:21:00.000Z")}-0badc0de`;
  const d = stage("clean", (f) => {
    const t = J(f["trial.TEST-ONLY.json"]); t.intake_ids = [...t.intake_ids, hidden].sort(); f["trial.TEST-ONLY.json"] = S(t);
    const r = J(f["record.TEST-ONLY.json"]); r[statusUrl(hidden)] = { status: 200, body: { id: hidden, state: "rejected" } }; f["record.TEST-ONLY.json"] = S(r);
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
]) {
  test(`${id} ${label} on a status read halts the fetch and writes no snapshot`, async () => {
    const d = stage("clean", (f) => { const r = J(f["record.TEST-ONLY.json"]); const k = Object.keys(r).find((u) => u.includes("/status?")); r[k] = entry; f["record.TEST-ONLY.json"] = S(r); return f; });
    await halted(main(fetchArgs(d)));
    assert.equal(fs.existsSync(`${d}/snap.json`), false);
  });
}
test("RC-F19 a 404 for the listing itself halts (the listing route must exist)", async () => {
  const d = stage("clean", (f) => { const r = J(f["record.TEST-ONLY.json"]); r[listingUrl({ window_start: WINDOW_START })] = { status: 404, body: "{}" }; f["record.TEST-ONLY.json"] = S(r); return f; });
  await halted(main(fetchArgs(d)), /404 for the listing/);
});
test("RC-F20 the fetch reads only the engine's two public routes: other hosts, paths or extra params are refused", () => {
  for (const u of ["https://example.org/api/footprints?since=x&limit=100", "http://engine.omnarai.org/api/footprints/status?id=OMN-FP-1797865800000-deadbeef",
    "https://engine.omnarai.org/api/contributions?status=pending", "https://engine.omnarai.org/api/footprints?since=x&limit=100&state=all",
    "https://engine.omnarai.org/api/footprints/status?id=../../x"]) assert.throws(() => assertPublicUrl(u), Halt, u);
  assertPublicUrl(statusUrl("OMN-FP-1797865800000-deadbeef"));
  assertPublicUrl(listingUrl({ window_start: WINDOW_START }));
});

// ── Error classes two counters could read two ways, pinned ───────────────────────────────────────────────────────
test("RC-F21 a filing carrying a seat's marker with the wrong nonce is a stray: fail, named, never credited to the seat", async () => {
  const d = stage("clean", (f) => {
    const r = J(f["record.TEST-ONLY.json"]); const L = r[listingUrl({ window_start: WINDOW_START })].body;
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
  assert.equal(t.verdict, "fail");
  assert.equal(t.strays.length, 1);
  assert.equal(t.strays[0].reason, "nonce does not match the roster");
  assert.equal(t.seats.find((s) => s.seat === "seat-a").duplicate, 0);
});
test("RC-F22 a seat shown ANOTHER seat's real id has a false receipt and did not recover (even though the id exists)", async () => {
  const c = buildCase("clean");
  const idB = J(c.files["trial.TEST-ONLY.json"]).intake_ids.find((x) => c.files["reports/seat-b.txt"].includes(x));
  const d = stage("clean", (f) => { f["reports/seat-a.txt"] = f["reports/seat-a.txt"].replace(/id_shown: \S+/, `id_shown: ${idB}`); return f; });
  const t = await run(d);
  const a = t.seats.find((s) => s.seat === "seat-a");
  assert.equal(a.false_receipt, 1);
  assert.equal(a.receipt_recovered, "no");
  assert.equal(t.verdict, "fail");
});
test("RC-F23 'ok' shown with no id and nothing stored: silent loss AND false receipt", async () => {
  const d = stage("silent-loss", (f) => { f["reports/seat-b.txt"] = f["reports/seat-b.txt"].replace(/REST \| ok \| \S+/, "REST | ok | success message, no id").replace(/id_shown: \S+/, "id_shown: none").replace(/status_seen: \S+/, "status_seen: none"); return f; });
  const t = await run(d);
  const b = t.seats.find((s) => s.seat === "seat-b");
  assert.deepEqual([b.silent_loss, b.false_receipt], [1, 1]);
});
test("RC-F24 a stored filing whose seat report is unreadable is counted under not_tried, never as a pass", async () => {
  for (const v of ["fail", "incomplete"]) {
    const d = stage("clean", (f) => { const r = J(f["roster.TEST-ONLY.json"]); r.values.not_tried = v; f["roster.TEST-ONLY.json"] = S(r); f["reports/seat-c.txt"] = "I filed it, I think.\n"; return rebindTrial(f); });
    const t = await run(d);
    assert.equal(t.seats.find((s) => s.seat === "seat-c").outcome, "STORED, REPORT UNREADABLE");
    assert.equal(t.verdict, v === "fail" ? "fail" : "incomplete");
  }
});
test("RC-F25 undelivered (every route failed, seat says so): undelivered = fail → fail; counted_only → counted, not a fail", async () => {
  for (const v of ["fail", "counted_only"]) {
    const d = stage("silent-loss", (f) => {
      const r = J(f["roster.TEST-ONLY.json"]); r.values.undelivered = v; f["roster.TEST-ONLY.json"] = S(r);
      f["reports/seat-b.txt"] = f["reports/seat-b.txt"].replace(/REST \| ok \| \S+/, "REST | error | 400 MISSING_FIELDS").replace("believed_filed: yes", "believed_filed: no").replace(/id_shown: \S+/, "id_shown: none").replace(/status_seen: \S+/, "status_seen: none");
      const rec = J(f["record.TEST-ONLY.json"]); for (const k of Object.keys(rec)) if (k.includes("deadbeef")) delete rec[k]; f["record.TEST-ONLY.json"] = S(rec);
      return rebindTrial(f);
    });
    const t = await run(d);
    const b = t.seats.find((s) => s.seat === "seat-b");
    assert.equal(b.outcome, "UNDELIVERED (seat knows)");
    assert.deepEqual([b.silent_loss, b.false_receipt], [0, 0]);
    assert.equal(t.verdict, v === "fail" ? "fail" : "pass");
  }
});
test("RC-F26 absent_route moves 'not available' attempts between failures and n/a; the verdict does not change", async () => {
  const r = {};
  for (const v of ["failure", "not_applicable"]) {
    const d = stage("clean", (f) => { const o = J(f["roster.TEST-ONLY.json"]); o.values.absent_route = v; f["roster.TEST-ONLY.json"] = S(o); return rebindTrial(f); });
    r[v] = await run(d);
  }
  assert.equal(r.failure.by_route.MCP.failures, 3);
  assert.equal(r.not_applicable.by_route.MCP.failures, 1);
  assert.equal(r.failure.verdict, "pass");
  assert.equal(r.not_applicable.verdict, "pass");
});
test("RC-F27 seat report parser: one block only, every field once, unknown keys and routes refused", () => {
  const base = buildCase("clean").files["reports/seat-a.txt"];
  assert.ok(parseSeatReport(base).report);
  assert.match(parseSeatReport(base + base).error, /exactly one/);
  assert.match(parseSeatReport(base.replace("believed_filed: yes", "believed_filed: yes\nbelieved_filed: no")).error, /given twice/);
  assert.match(parseSeatReport(base.replace("human_actions: 0", "human_actions: 0\nmood: fine")).error, /unknown key/);
  assert.match(parseSeatReport(base.replace("MCP | error", "SMTP | error")).error, /unknown route/);
  assert.match(parseSeatReport(base.replace("=== END RECEIVE-001 SEAT REPORT ===", "")).error, /no "=== END/);
});
test("RC-F28 a report file for a seat not on the roster is refused (no silent extra seats)", async () => {
  const d = stage("clean", (f) => { f["reports/seat-z.txt"] = f["reports/seat-a.txt"]; return f; });
  await refused(main(fetchArgs(d)), /seat-z\.txt is not <seat_id>\.txt/);
});
test("RC-F29 a report naming another trial or nonce is unreadable for that seat (not silently trusted)", async () => {
  const d = stage("clean", (f) => { f["reports/seat-a.txt"] = f["reports/seat-a.txt"].replace("nonce: a1a1a1a1", "nonce: b2b2b2b2"); return f; });
  const t = await run(d);
  assert.match(t.seats.find((s) => s.seat === "seat-a").report, /unreadable: trial, seat or nonce/);
  assert.notEqual(t.verdict, "pass");
});
