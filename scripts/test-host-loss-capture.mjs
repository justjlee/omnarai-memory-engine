// Host loss capture step tests (round 46 item 8A). Hermetic: every host is a .test host, no socket is opened, and
// globalThis.fetch is replaced by a recorder that refuses (checked at the end: zero calls).
// Claude Duet (Anthropic, Claude), 19 Dec 2026; curator-prompted; initiated by xz.
// Run: node --test scripts/test-host-loss-capture.mjs
//      node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-host-loss-capture.mjs   (network blocked)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, existsSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { canonicalJson, freezeRecord, instrumentSha256, scoreRun, checkCopy, sha256, Refused, VALUE_KEYS, INSTRUMENT_FILES } from "./lib/host-loss-core.mjs";
import { runCapture, httpTransport, checkOptions, encodePath, writePlan, STATUSES, OPTION_RANGES, CAPTURE_FILES } from "./lib/host-loss-capture-core.mjs";
import { URLS as READER_URLS, GITHUB_HEADERS, SHEET_KEYS, LOCATION_KEYS, checkLocation, tsIso, gitBlobSha1, base32Sha1 } from "./lib/host-loss-capture-readers.mjs";
import { FIXTURES, ROWS, world, fixtureById, rawPlan, sheetOf, fakeFetch, urlFor, proofBody, D1, CLOCK, FROZEN_AT, EXECUTED_AT, loc as readerLoc, MAIN_SOURCES, C_GH, C_HF, CDX_TS, ghTree, ghCommit, hfTree, hfCommits, cdxRow } from "./lib/host-loss-capture-fake-network.mjs";
import { rehearse, runFixture, checkFixture, fixedEnv } from "./lib/host-loss-capture-rehearsal.mjs";
import * as CORE from "./lib/host-loss-core.mjs";
import { N47_1_EDITS, runFixtureFreezePlace } from "./lib/host-loss-capture-proposal.mjs";

// Any use of the global fetch in this process is recorded and refused.
const GLOBAL_FETCH_CALLS = [];
globalThis.fetch = async (u) => { GLOBAL_FETCH_CALLS.push(String(u)); throw new Error("test: global fetch is never used"); };

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const INS = instrumentSha256();
const B = (s) => Buffer.from(s, "utf8");
const clone = (x) => JSON.parse(JSON.stringify(x));
const UNRESOLVED = ["http_5xx", "http_429", "timeout", "truncated"];

// ── helpers: build HLC-01's world (or another fixture's) with edits, capture it with a counting fake transport ──
// place "file": the plan names the freeze (#368 as built); place "freeze": the freeze names the plan (DL-0135
// decision 4) as capture_plan_sha256, which this build adds to the freeze record (#370's freeze has no such field).
function build({ ev, ef, ez, ep, net, testOnly, place = "file", fixture = "HLC-01", sources } = {}) {
  const c = world(fixtureById(fixture));
  if (sources) sources(c.sources);
  if (testOnly) { c.values.test_only = true; c.files.test_only = true; }
  if (ev) ev(c.values);
  if (ef) ef(c.files);
  if (net) net(c.network);
  const values = B(canonicalJson(c.values)), files = B(canonicalJson(c.files));
  const fz = JSON.parse(freezeRecord({ valuesBytes: values, filesBytes: files, frozenAt: FROZEN_AT, instrument: INS, testOnly: !!testOnly }));
  let pl, freeze;
  if (place === "freeze") {
    pl = rawPlan(c, { values: sha256(values), files: sha256(files) }, "freeze");
    if (testOnly) pl.test_only = true;
    if (ep) ep(pl);
    fz.capture_plan_sha256 = sha256(B(canonicalJson(pl)));
    if (ez) ez(fz);
    freeze = B(canonicalJson(fz));
  } else {
    if (ez) ez(fz);
    freeze = B(canonicalJson(fz));
    pl = rawPlan(c, { values: sha256(values), files: sha256(files), freeze: sha256(freeze) }, place);
    if (testOnly) pl.test_only = true;
    if (ep) ep(pl);
  }
  return { c, place, inputs: { values, files, freeze, plan: B(canonicalJson(pl)) } };
}
const opts = (c, over = {}, place = "file") => ({ ...c.options, clock: { kind: "fixed", at: CLOCK }, network: { kind: "fake", fixture: "HLC-01" }, plan_place: place, ...over });
async function cap(b, { over = {}, env = fixedEnv(CLOCK), raw } = {}) {
  const ff = fakeFetch(b.c.network);
  const inputs = { ...b.inputs, ...(raw || {}) };
  try {
    const r = await runCapture(inputs, opts(b.c, over, b.place), httpTransport(ff.fn, "fake"), env);
    return { r, calls: ff.calls.length, inputs };
  } catch (e) {
    if (e instanceof Refused) return { code: e.code, detail: e.detail, calls: ff.calls.length };
    throw e;
  }
}
async function refusedBeforeAnyRequest(b, code, extra) {
  const x = await cap(b, extra);
  assert.ok(x.code, `expected a refusal, got a capture`);
  if (code) assert.equal(x.code, code, x.detail);
  assert.equal(x.calls, 0, "no request before the refusal");
  return x;
}
const scoreOf = (x) => scoreRun({ values: x.inputs.values, files: x.inputs.files, freeze: x.inputs.freeze, capture: x.r.captureBytes },
  { executed_at: EXECUTED_AT, attempt: 1, real_path: true }, { instrument: INS });
const d1gh = (x) => x.r.capture.copies.find((c) => c.file_id === "d1" && c.source_id === "gh");

// ── (d) every fixture, in process: capture on the fake network, scored on #363's real path ──
for (const fx of FIXTURES) {
  test(`${fx.id} ${fx.title} -> ${fx.verdict}`, async () => {
    const r = await runFixture(fx, INS);
    assert.deepEqual(checkFixture(fx, r), []);
  });
}
test("fixtures reach all eight statuses of host-loss-capture/1 and all three verdicts", async () => {
  const r = await rehearse(INS);
  assert.deepEqual(r.missing, []);
  assert.equal(r.results.filter((x) => x.problems.length).length, 0);
});
test("rehearsal: two runs are byte-identical (same capture_rehearsal_sha256)", async () => {
  const a = await rehearse(INS), b = await rehearse(INS);
  assert.equal(a.hash, b.hash);
  for (let i = 0; i < a.results.length; i++) assert.equal(a.results[i].capture_sha256, b.results[i].capture_sha256, a.results[i].id);
});
test("fixture ids are unique and each names one expected verdict and its rows", () => {
  assert.equal(new Set(FIXTURES.map((f) => f.id)).size, FIXTURES.length);
  for (const f of FIXTURES) { assert.ok(["PASS", "FAIL", "INCONCLUSIVE"].includes(f.verdict), f.id); assert.ok(ROWS[f.id], f.id); }
});

// ── (b, c) the capture's shape ──
test("one copy entry per (eligible file, eligible source), in file_id then eligible_sources order", async () => {
  const x = await cap(build());
  assert.deepEqual(x.r.capture.copies.map((c) => `${c.file_id}/${c.source_id}`), ["d1/gh", "d1/hf", "d1/ia", "w1/gh", "w1/hf", "w1/ia"]);
});
test("every copy passes #363's own checkCopy; only ok carries a body; body_sha256 is the body's", async () => {
  for (const fx of FIXTURES) {
    const r = await runFixture(fx, INS);
    for (const c of r.cap.capture.copies) {
      assert.equal(checkCopy(c), null, `${fx.id} ${c.file_id}/${c.source_id}`);
      assert.ok(STATUSES.includes(c.status));
      if (c.status === "ok") assert.equal(c.body_sha256, sha256(Buffer.from(c.body_b64, "base64")));
      else { assert.equal(c.body_b64, null); assert.equal(c.body_sha256, null); }
    }
  }
});
test("the capture has exactly the host-loss-capture/1 keys, bound to the freeze's sha256, capturer from the values", async () => {
  const x = await cap(build());
  assert.deepEqual(Object.keys(x.r.capture).sort(), ["captured_at", "capturer", "copies", "format", "freeze_sha256"]);
  assert.equal(x.r.capture.format, "host-loss-capture/1");
  assert.equal(x.r.capture.freeze_sha256, sha256(x.inputs.freeze));
  assert.deepEqual(x.r.capture.capturer, { name: "TEST-ONLY capturer", family: "TEST-ONLY family" });
  assert.equal(x.r.capture.captured_at, CLOCK);
  assert.equal(x.r.log.capture_sha256, sha256(x.r.captureBytes));
});
test("a proof comes from the source's dated record for that version, else null", async () => {
  const x = await cap(build());
  assert.deepEqual(d1gh(x).proof, { kind: "git_hf_commit", date: "2027-01-04T00:00:00Z" });
  assert.deepEqual(x.r.capture.copies.find((c) => c.file_id === "d1" && c.source_id === "ia").proof, { kind: "archive_capture", date: "2027-01-07T00:00:00Z" });
  const y = await cap(build({ net: (n) => { n[urlFor("gh", "proof", "data/d1.json")] = { status: 404 }; } }));
  assert.equal(d1gh(y).proof, null);
  assert.equal(d1gh(y).status, "ok");
});
test("negative lookups carry no proof and no body (#363 Q4 reading a)", async () => {
  const x = await cap(build({ net: (n) => { n[urlFor("gh", "content", "data/d1.json")] = { status: 404 }; } }));
  assert.deepEqual([d1gh(x).status, d1gh(x).proof, d1gh(x).body_b64], ["http_404", null, null]);
  assert.ok(!x.r.log.requests.some((q) => q.purpose === "proof" && q.file_id === "d1" && q.source_id === "gh"));
});
test("every redirect hop is recorded in order; the url stays the first request", async () => {
  const r = await runFixture(fixtureById("HLC-19"), INS);
  const c = r.cap.capture.copies.find((x) => x.file_id === "d1" && x.source_id === "gh");
  assert.deepEqual(c.redirect_chain, ["https://github.example.test/h1", "https://github.example.test/h2"]);
  assert.equal(c.url, urlFor("gh", "content", "data/d1.json"));
  const s = await runFixture(fixtureById("HLC-24"), INS);
  assert.deepEqual(s.cap.capture.copies.find((x) => x.file_id === "d1" && x.source_id === "gh").redirect_chain, ["https://github.example.test/blob/d1.json"]);
});
test("a relative Location is resolved against the hop it came from", async () => {
  const x = await cap(build({ net: (n) => { n[urlFor("gh", "content", "data/d1.json")] = { status: 301, headers: { location: "../moved/d1.json" } }; n["https://raw.github.example.test/repo/main/moved/d1.json"] = { status: 200, body: D1 }; } }));
  assert.deepEqual(d1gh(x).redirect_chain, ["https://raw.github.example.test/repo/main/moved/d1.json"]);
  assert.equal(d1gh(x).status, "ok");
});
test("retries: each attempt is logged; the last one counts; an answered lookup is not retried", async () => {
  const r = await runFixture(fixtureById("HLC-17"), INS);
  const tries = r.cap.log.requests.filter((q) => q.purpose === "content" && q.file_id === "d1" && q.source_id === "gh");
  assert.deepEqual(tries.map((q) => q.attempt), [1, 2]);
  const once = r.cap.log.requests.filter((q) => q.purpose === "content" && q.file_id === "d1" && q.source_id === "hf");
  assert.deepEqual(once.map((q) => q.attempt), [1]);
});
test("the rate limit waits min_interval_ms between requests (real timer; never between none)", async () => {
  const b = build();
  const waits = [];
  const env = { now: () => Date.parse(CLOCK), sleep: async (ms) => { waits.push(ms); } };
  const x = await cap(b, { env });
  assert.equal(waits.length, x.r.log.requests.length - 1);
  assert.ok(waits.every((w) => w === 5));
  const y = await cap(b, { env, over: { min_interval_ms: 0 } });
  assert.ok(y.r);
});
test("inputs marked test_only give a capture marked test_only, which #363's real path then refuses as a fixture", async () => {
  const x = await cap(build({ testOnly: true }));
  assert.equal(x.r.capture.test_only, true);
  assert.equal(scoreOf(x).reasons[0].code, "FIXTURE_ON_REAL_PATH");
});
test("captured_at is the clock at the end; a clock that passes capture_cutoff mid-capture writes nothing (CAPTURE_LATE)", async () => {
  const b = build();
  let n = 0;
  const env = { now: () => (n++ === 0 ? Date.parse("2027-01-07T23:59:59Z") : Date.parse("2027-01-08T00:00:01Z")), sleep: async () => {} };
  const x = await cap(b, { env });
  assert.equal(x.code, "CAPTURE_LATE");
});
test("a clock that goes backwards during the capture is refused (TIME_ORDER)", async () => {
  let n = 0;
  const env = { now: () => (n++ === 0 ? Date.parse("2027-01-07T12:00:00Z") : Date.parse("2027-01-07T11:00:00Z")), sleep: async () => {} };
  assert.equal((await cap(build(), { env })).code, "TIME_ORDER");
});
test("a clock reading with milliseconds is kept as a UTC time #363 accepts", async () => {
  const env = { now: () => Date.parse("2027-01-07T00:00:00.250Z"), sleep: async () => {} };
  const x = await cap(build(), { env });
  assert.equal(x.r.capture.captured_at, "2027-01-07T00:00:00.250Z");
  assert.equal(scoreOf(x).verdict, "PASS");
});

// ── the real-network guard: an explicit flag AND a non-test freeze; refused before any request ──
test("real network without confirmation is refused before any request", async () => {
  await refusedBeforeAnyRequest(build(), "REAL_NETWORK_NOT_CONFIRMED", { over: { network: { kind: "real" }, clock: { kind: "system" } } });
});
test("real network with a fixed clock is refused before any request", async () => {
  await refusedBeforeAnyRequest(build(), "FIXED_CLOCK_ON_REAL_NETWORK", { over: { network: { kind: "real", confirmed: true } } });
});
for (const which of ["values", "files", "freeze", "plan"]) {
  test(`real network refused while ${which} carries test_only (TEST_INPUT_ON_REAL_NETWORK), before any request`, async () => {
    const b = build({
      ev: which === "values" ? (v) => { v.test_only = true; } : null,
      ef: which === "files" ? (f) => { f.test_only = true; } : null,
      ez: which === "freeze" ? (z) => { z.test_only = true; } : null,
      ep: which === "plan" ? (p) => { p.test_only = true; } : null,
    });
    await refusedBeforeAnyRequest(b, "TEST_INPUT_ON_REAL_NETWORK", { over: { network: { kind: "real", confirmed: true }, clock: { kind: "system" } } });
  });
}
test("real network, confirmed, system clock, unmarked inputs: the real transport runs (here on a .test spy fetch)", async () => {
  const b = build({ fixture: "HLR-01" });
  const ff = fakeFetch(b.c.network);
  const r = await runCapture(b.inputs, { ...b.c.options, clock: { kind: "system" }, network: { kind: "real", confirmed: true }, plan_place: "file" }, httpTransport(ff.fn, "real"), fixedEnv(CLOCK));
  assert.equal(r.log.network, "real");
  assert.ok(ff.calls.length > 0 && ff.calls.every((u) => new URL(u).hostname.endsWith(".test")));
});
test("real network refused while the plan names the TEST-ONLY reader test-contract/1 (TEST_READER_ON_REAL_NETWORK), before any request", async () => {
  await refusedBeforeAnyRequest(build(), "TEST_READER_ON_REAL_NETWORK", { over: { network: { kind: "real", confirmed: true }, clock: { kind: "system" } } });
  await refusedBeforeAnyRequest(build({ fixture: "HLR-01", ep: (p) => { p.files.d1.ia = { reader: "test-contract/1", content_url: "https://web.archive.test/web/x", index_url: "none", proof_url: "https://web.archive.test/p/x" }; } }),
    "TEST_READER_ON_REAL_NETWORK", { over: { network: { kind: "real", confirmed: true }, clock: { kind: "system" } } });
});
test("fake network refuses any non-.test host in the plan or the frozen map (FAKE_NETWORK_REAL_HOST)", async () => {
  await refusedBeforeAnyRequest(build({ ep: (p) => { p.files.d1.gh.proof_url = "https://api.github.com/proof/data/d1.json"; } }), "FAKE_NETWORK_REAL_HOST");
  await refusedBeforeAnyRequest(build({ ev: (v) => { v.origin_redirect_map.hosts["raw.githubusercontent.com"] = "github"; } }), "FAKE_NETWORK_REAL_HOST");
});
test("the fake fetch itself refuses a non-.test URL (a redirect out of the fake world is a fixture bug)", async () => {
  const ff = fakeFetch({});
  await assert.rejects(ff.fn("https://example.com/x"), /non-\.test/);
});

// ── (e) malformed-input sweep: values (each Field 9 value the capture uses, and every other one) ──
const USED = ["eligible_sources", "proof_per_source", "origin_redirect_map", "cutoffs", "capture_owner", "slice", "file_classes", "census"];
const WRONG = {
  eligible_sources: { empty: [], wrong: "gh", range: ["gh", "gh"] },
  proof_per_source: { empty: {}, wrong: "git_hf_commit", range: { gh: "git_hf_commit", hf: "git_hf_commit", ia: "carbon_dating" } },
  origin_redirect_map: { empty: {}, wrong: ["engine.example.test"], range: null },
  cutoffs: { empty: {}, wrong: "2027-01-05", range: null },
  capture_owner: { empty: {}, wrong: "TEST-ONLY capturer", range: { name: "", family: "TEST-ONLY family" } },
  slice: { empty: {}, wrong: "TEST-ONLY-study", range: { kind: "open_study", id: "TEST-ONLY-study" } },
  file_classes: { empty: [], wrong: "data", range: ["data", "images"] },
  census: { empty: {}, wrong: "all", range: { mode: "capped_sample", cap: 0, seed: "s" } },
};
for (const k of USED) {
  test(`values.${k} missing -> refused before any request`, async () => { await refusedBeforeAnyRequest(build({ ev: (v) => { delete v[k]; } }), "MISSING_VALUE"); });
  test(`values.${k} null -> refused (NULL_VALUE) before any request`, async () => { await refusedBeforeAnyRequest(build({ ev: (v) => { v[k] = null; } }), "NULL_VALUE"); });
  test(`values.${k} empty -> refused before any request`, async () => { await refusedBeforeAnyRequest(build({ ev: (v) => { v[k] = clone(WRONG[k].empty); } })); });
  test(`values.${k} wrong type -> refused before any request`, async () => { await refusedBeforeAnyRequest(build({ ev: (v) => { v[k] = clone(WRONG[k].wrong); } })); });
  if (WRONG[k].range) test(`values.${k} out of range -> refused before any request`, async () => { await refusedBeforeAnyRequest(build({ ev: (v) => { v[k] = clone(WRONG[k].range); } })); });
}
test("values.origin_redirect_map out of range (an upper-case host) -> refused before any request", async () => {
  await refusedBeforeAnyRequest(build({ ev: (v) => { v.origin_redirect_map.hosts["HF.example.test"] = "hf"; } }), "WRONG_TYPE");
});
test("values.cutoffs out of range (capture_cutoff before alternate_capture) -> refused (OUT_OF_ORDER)", async () => {
  await refusedBeforeAnyRequest(build({ ev: (v) => { v.cutoffs.capture_cutoff = "2027-01-05T12:00:00Z"; } }), "OUT_OF_ORDER");
});
test("values.cutoffs: a cutoff that is not a UTC time -> refused", async () => {
  await refusedBeforeAnyRequest(build({ ev: (v) => { v.cutoffs.capture_cutoff = "2027-02-30T00:00:00Z"; } }), "WRONG_TYPE");
});
test("values.capture_owner without family -> refused", async () => {
  await refusedBeforeAnyRequest(build({ ev: (v) => { delete v.capture_owner.family; } }), "WRONG_TYPE");
});
test("values.proof_per_source missing an eligible source -> refused", async () => {
  await refusedBeforeAnyRequest(build({ ev: (v) => { delete v.proof_per_source.ia; } }), "MISSING_VALUE");
});
for (const k of VALUE_KEYS.filter((x) => !USED.includes(x))) {
  test(`values.${k} null -> refused (NULL_VALUE; every Field 9 value is required before a capture)`, async () => {
    await refusedBeforeAnyRequest(build({ ev: (v) => { v[k] = null; } }), "NULL_VALUE");
  });
}
test(`the values template (all null) -> refused, ${VALUE_KEYS.length} NULL_VALUE (#370: 18 Field 9 values)`, async () => {
  const tpl = readFileSync(join(ROOT, "research/open-work/host-loss-001/values-template.json"));
  const x = await refusedBeforeAnyRequest(build(), "NULL_VALUE", { raw: { values: tpl } });
  assert.equal(VALUE_KEYS.length, 18);
  assert.equal((x.detail.match(/NULL_VALUE/g) || []).length, VALUE_KEYS.length);
});
// #370 (README Q20 (b), DL-0135): a capture owner who lacks a Field 10 permission is refused at check-values and freeze;
// the capture step refuses the same values before any request (CAPTURE_OWNER_LACKS_PERMISSION).
test("values: capture owner of the builder's family, builder-family permission no -> refused (CAPTURE_OWNER_LACKS_PERMISSION) before any request", async () => {
  await refusedBeforeAnyRequest(build({ ev: (v) => { v.capture_owner.family = v.owners.builder.family; } }), "CAPTURE_OWNER_LACKS_PERMISSION");
});
test("values: capture owner of the runner's family, runner-family permission no -> refused (CAPTURE_OWNER_LACKS_PERMISSION) before any request", async () => {
  await refusedBeforeAnyRequest(build({ ev: (v) => { v.capture_owner.family = v.owners.operator.family; } }), "CAPTURE_OWNER_LACKS_PERMISSION");
});
test("values: operator xz and capture owner xz, runner permission no -> refused (Field 10: xz personally if operating)", async () => {
  await refusedBeforeAnyRequest(build({ ev: (v) => { v.owners.operator.name = "xz"; v.capture_owner.name = "xz"; } }), "CAPTURE_OWNER_LACKS_PERMISSION");
});
test("values: one family for builder, operator and capture owner, both permissions yes -> captured and scored PASS", async () => {
  const x = await cap(build({ ev: (v) => { v.owners.operator.family = v.owners.builder.family; v.capture_owner = { name: v.owners.operator.name, family: v.owners.builder.family }; v.capture_permission_builder_family = true; v.capture_permission_runner_family = true; } }));
  assert.ok(x.r, x.detail); assert.equal(scoreOf(x).verdict, "PASS");
});
test("values: owners as bare names (#363 b17d315's shape) -> refused (WRONG_TYPE)", async () => {
  await refusedBeforeAnyRequest(build({ ev: (v) => { v.owners = { builder: "TEST-ONLY builder", operator: "TEST-ONLY operator" }; } }), "WRONG_TYPE");
});
test("values not JSON / with a BOM / with a duplicate key / unknown key -> refused", async () => {
  await refusedBeforeAnyRequest(build(), "MALFORMED_JSON", { raw: { values: B("{nope") } });
  await refusedBeforeAnyRequest(build(), "MALFORMED_JSON", { raw: { values: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), build().inputs.values]) } });
  await refusedBeforeAnyRequest(build(), "DUPLICATE_KEY", { raw: { values: B('{"format":"host-loss-values/1","format":"host-loss-values/1"}') } });
  await refusedBeforeAnyRequest(build({ ev: (v) => { v.extra = 1; } }), "UNKNOWN_KEY");
});

for (const k of ["files", "freeze", "plan"]) {
  test(`${k} bytes starting with a UTF-8 byte-order mark -> refused (MALFORMED_JSON) before any request`, async () => {
    const b = build();
    await refusedBeforeAnyRequest(b, "MALFORMED_JSON", { raw: { [k]: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), b.inputs[k]]) } });
  });
}
test("values bytes that are not valid UTF-8 -> refused (MALFORMED_JSON)", async () => {
  await refusedBeforeAnyRequest(build(), "MALFORMED_JSON", { raw: { values: Buffer.from([0x7b, 0xff, 0x7d]) } });
});

// ── (e) the file list ──
const FILES_CASES = [
  ["missing", null, "MISSING_INPUT", { raw: { files: null } }],
  ["not JSON", null, "MALFORMED_JSON", { raw: { files: B("[") } }],
  ["a duplicate key", null, "DUPLICATE_KEY", { raw: { files: B('{"format":"host-loss-files/1","files":[],"files":[]}') } }],
  ["the wrong format", (f) => { f.format = "host-loss-files/2"; }, "INCOMPLETE_ROW"],
  ["files not a list", (f) => { f.files = {}; }, "INCOMPLETE_ROW"],
  ["an entry missing a field", (f) => { delete f.files[1].sealed; }, "INCOMPLETE_ROW"],
  ["an entry with a null field", (f) => { f.files[1].path = null; }, "INCOMPLETE_ROW"],
  ["an entry of the wrong type", (f) => { f.files[1].private = "no"; }, "INCOMPLETE_ROW"],
  ["an empty file_id", (f) => { f.files[1].file_id = ""; }, "INCOMPLETE_ROW"],
  ["an unknown entry field", (f) => { f.files[1].mirror = "x"; }, "INCOMPLETE_ROW"],
  ["a duplicate file_id", (f) => { f.files.push(clone(f.files[1])); }, "DUPLICATE_ROW"],
  ["another slice", (f) => { f.slice_id = "TEST-ONLY-other"; }, "SLICE_MISMATCH"],
  ["no eligible file (all private or sealed)", (f) => { f.files[0].private = true; f.files[1].sealed = true; }, "ZERO_ELIGIBLE_ROWS"],
  ["an empty list", (f) => { f.files = []; }, "ZERO_ELIGIBLE_ROWS"],
  ["a path with ..", (f) => { f.files[1].path = "data/../d1.json"; }, "BAD_PATH"],
  ["a path with an empty segment", (f) => { f.files[1].path = "data//d1.json"; }, "BAD_PATH"],
];
for (const [name, ef, code, extra] of FILES_CASES) {
  test(`file list: ${name} -> refused (${code}) before any request`, async () => { await refusedBeforeAnyRequest(build({ ef }), code, extra); });
}
test("file list changed after the freeze -> refused (FREEZE_MISMATCH)", async () => {
  const b = build();
  const f = JSON.parse(b.inputs.files); f.files[1].path = "data/d2.json";
  await refusedBeforeAnyRequest(b, "FREEZE_MISMATCH", { raw: { files: B(canonicalJson(f)) } });
});

// ── (e) the freeze ──
const FREEZE_CASES = [
  ["missing", null, "MISSING_INPUT", { raw: { freeze: null } }],
  ["not JSON", null, "MALFORMED_JSON", { raw: { freeze: B("") } }],
  ["the wrong format", (z) => { z.format = "host-loss-freeze/2"; }, "WRONG_FORMAT"],
  ["an unknown key", (z) => { z.note = "x"; }, "UNKNOWN_KEY"],
  ["values_sha256 missing", (z) => { delete z.values_sha256; }, "MISSING_VALUE"],
  ["values_sha256 null", (z) => { z.values_sha256 = null; }, "MISSING_VALUE"],
  ["values_sha256 upper-case", (z) => { z.values_sha256 = z.values_sha256.toUpperCase(); }, "WRONG_TYPE"],
  ["values_sha256 of other values", (z) => { z.values_sha256 = sha256(B("other")); }, "FREEZE_MISMATCH"],
  ["file_list_sha256 of another list", (z) => { z.file_list_sha256 = sha256(B("other")); }, "FREEZE_MISMATCH"],
  ["instrument_sha256 of the wrong type", (z) => { z.instrument_sha256 = 7; }, "WRONG_TYPE"],
  ["frozen_at null", (z) => { z.frozen_at = null; }, "MISSING_VALUE"],
  ["frozen_at not a UTC time", (z) => { z.frozen_at = "4 Jan 2027"; }, "WRONG_TYPE"],
  ["frozen_at after the freeze cutoff", (z) => { z.frozen_at = "2027-01-05T00:00:01Z"; }, "TIME_ORDER"],
  ["test_only false", (z) => { z.test_only = false; }, "WRONG_TYPE"],
];
for (const [name, ez, code, extra] of FREEZE_CASES) {
  test(`freeze: ${name} -> refused (${code}) before any request`, async () => { await refusedBeforeAnyRequest(build({ ez }), code, extra); });
}

// ── (e) the capture plan ──
const PLAN_CASES = [
  ["missing", null, "MISSING_INPUT", { raw: { plan: null } }],
  ["not JSON", null, "MALFORMED_JSON", { raw: { plan: B("{]") } }],
  ["the plan template (all null)", null, "NULL_VALUE", { tpl: true }],
  ["the wrong format", (p) => { p.format = "host-loss-capture-plan/2"; }, "WRONG_FORMAT"],
  ["an unknown key", (p) => { p.extra = 1; }, "UNKNOWN_KEY"],
  ["place missing", (p) => { delete p.place; }, "MISSING_VALUE"],
  ["place null", (p) => { p.place = null; }, "NULL_VALUE"],
  ["place unknown", (p) => { p.place = "memory"; }, "WRONG_TYPE"],
  ["place freeze under --plan-place file", (p) => { p.place = "freeze"; }, "PLAN_PLACE_MISMATCH"],
  ["freeze_sha256 null", (p) => { p.freeze_sha256 = null; }, "NULL_VALUE"],
  ["freeze_sha256 missing", (p) => { delete p.freeze_sha256; }, "MISSING_VALUE"],
  ["freeze_sha256 upper-case", (p) => { p.freeze_sha256 = p.freeze_sha256.toUpperCase(); }, "WRONG_TYPE"],
  ["freeze_sha256 of another freeze", (p) => { p.freeze_sha256 = sha256(B("another freeze")); }, "PLAN_NOT_BOUND"],
  ["values_sha256 of other values", (p) => { p.values_sha256 = sha256(B("other values")); }, "PLAN_NOT_BOUND"],
  ["file_list_sha256 of another list", (p) => { p.file_list_sha256 = sha256(B("other list")); }, "PLAN_NOT_BOUND"],
  ["files null", (p) => { p.files = null; }, "NULL_VALUE"],
  ["files a list", (p) => { p.files = []; }, "WRONG_TYPE"],
  ["an eligible file missing", (p) => { delete p.files.w1; }, "MISSING_VALUE"],
  ["a file the census does not keep", (p) => { p.files.x1 = clone(p.files.d1); }, "UNKNOWN_KEY"],
  ["a file entry null", (p) => { p.files.d1 = null; }, "NULL_VALUE"],
  ["an eligible source missing for a file", (p) => { delete p.files.d1.ia; }, "MISSING_VALUE"],
  ["a source that is not eligible", (p) => { p.files.d1.mirror = clone(p.files.d1.gh); }, "UNKNOWN_KEY"],
  ["a location null", (p) => { p.files.d1.hf = null; }, "NULL_VALUE"],
  ["a location with an unknown key", (p) => { p.files.d1.hf.note = "x"; }, "UNKNOWN_KEY"],
  ["a location without a reader", (p) => { delete p.files.d1.hf.reader; }, "MISSING_VALUE"],
  ["a location of an unknown reader", (p) => { p.files.d1.hf.reader = "sitemap/1"; }, "WRONG_TYPE"],
  ["content url null", (p) => { p.files.d1.gh.content_url = null; }, "NULL_VALUE"],
  ["content url missing", (p) => { delete p.files.d1.gh.content_url; }, "MISSING_VALUE"],
  ["content url empty", (p) => { p.files.d1.gh.content_url = ""; }, "BAD_TEMPLATE"],
  ["content url over http", (p) => { p.files.d1.gh.content_url = "http://raw.github.example.test/d1.json"; }, "BAD_TEMPLATE"],
  ["content url with a port", (p) => { p.files.d1.gh.content_url = "https://raw.github.example.test:8443/d1.json"; }, "BAD_TEMPLATE"],
  ["content url with a user", (p) => { p.files.d1.gh.content_url = "https://u@raw.github.example.test/d1.json"; }, "BAD_TEMPLATE"],
  ["content url on a host the frozen map lacks", (p) => { p.files.d1.gh.content_url = "https://cdn.unmapped.example.test/d1.json"; }, "PLAN_HOST_UNMAPPED"],
  ["proof url of the wrong type", (p) => { p.files.d1.gh.proof_url = 7; }, "WRONG_TYPE"],
  ["index url null", (p) => { p.files.d1.ia.index_url = null; }, "NULL_VALUE"],
  ["index url not a URL", (p) => { p.files.d1.ia.index_url = "sitemap"; }, "BAD_TEMPLATE"],
  ["test_only false", (p) => { p.test_only = false; }, "WRONG_TYPE"],
];
for (const [name, ep, code, extra] of PLAN_CASES) {
  test(`plan: ${name} -> refused (${code}) before any request`, async () => {
    const b = build({ ep });
    const raw = extra?.tpl ? { plan: readFileSync(join(ROOT, "research/open-work/host-loss-001/capture/capture-plan-template.json")) } : extra?.raw;
    await refusedBeforeAnyRequest(b, code, { raw });
  });
}

// ── (e) the options (each required flag) ──
for (const k of Object.keys(OPTION_RANGES)) {
  const [lo, hi] = OPTION_RANGES[k];
  test(`option ${k} missing -> refused (MISSING_VALUE) before any request`, async () => { const b = build(); const o = opts(b.c); delete o[k]; await refusedBeforeAnyRequest(b, "MISSING_VALUE", { over: { ...o, [k]: undefined } }); });
  test(`option ${k} null -> refused (MISSING_VALUE)`, async () => { await refusedBeforeAnyRequest(build(), "MISSING_VALUE", { over: { [k]: null } }); });
  test(`option ${k} a string -> refused (WRONG_TYPE)`, async () => { await refusedBeforeAnyRequest(build(), "WRONG_TYPE", { over: { [k]: "5" } }); });
  test(`option ${k} not an integer -> refused (WRONG_TYPE)`, async () => { await refusedBeforeAnyRequest(build(), "WRONG_TYPE", { over: { [k]: 1.5 } }); });
  test(`option ${k} below ${lo} -> refused (OUT_OF_RANGE)`, async () => { await refusedBeforeAnyRequest(build(), "OUT_OF_RANGE", { over: { [k]: lo - 1 } }); });
  test(`option ${k} above ${hi} -> refused (OUT_OF_RANGE)`, async () => { await refusedBeforeAnyRequest(build(), "OUT_OF_RANGE", { over: { [k]: hi + 1 } }); });
}
test("options: an unknown option -> refused (UNKNOWN_KEY)", async () => { await refusedBeforeAnyRequest(build(), "UNKNOWN_KEY", { over: { backoff_ms: 1 } }); });
test("options: clock missing -> refused", async () => { await refusedBeforeAnyRequest(build(), "MISSING_VALUE", { over: { clock: null } }); });
test("options: a fixed clock that is not a UTC time -> refused", async () => { await refusedBeforeAnyRequest(build(), "WRONG_TYPE", { over: { clock: { kind: "fixed", at: "tomorrow" } } }); });
test("options: network missing -> refused", async () => { await refusedBeforeAnyRequest(build(), "MISSING_VALUE", { over: { network: null } }); });
test("options: network of an unknown kind -> refused", async () => { await refusedBeforeAnyRequest(build(), "WRONG_TYPE", { over: { network: { kind: "proxy" } } }); });
test("options: the fake network with the real-network confirmation -> refused", async () => { await refusedBeforeAnyRequest(build(), "BAD_ARGUMENT", { over: { network: { kind: "fake", fixture: "HLC-01", confirmed: true } } }); });
test("clock before alternate_capture -> refused (CAPTURE_OUTSIDE_WINDOW) before any request", async () => {
  await refusedBeforeAnyRequest(build(), "CAPTURE_OUTSIDE_WINDOW", { env: fixedEnv("2027-01-05T23:59:59Z") });
});
test("clock after capture_cutoff -> refused (CAPTURE_OUTSIDE_WINDOW) before any request", async () => {
  await refusedBeforeAnyRequest(build(), "CAPTURE_OUTSIDE_WINDOW", { env: fixedEnv("2027-01-08T00:00:01Z") });
});
test("clock exactly at capture_cutoff is inside the window (alternate_capture <= captured_at <= capture_cutoff)", async () => {
  const x = await cap(build(), { env: fixedEnv("2027-01-08T00:00:00Z") });
  assert.equal(scoreOf(x).verdict, "PASS");
});
test("checkOptions refuses a non-object", () => { assert.throws(() => checkOptions(null), Refused); });
test("encodePath encodes each segment and refuses '.' segments", () => {
  assert.equal(encodePath("a b/c#d.md"), "a%20b/c%23d.md");
  assert.throws(() => encodePath("./x"), Refused);
});

// ── (e) each fake response: malformed or indeterminate answers are recorded as a status Field 6 sends to INCONCLUSIVE ──
// d1 is 404 at hf and ia, so the d1 row is decided by the gh copy alone.
const nf = (n) => { n[urlFor("hf", "content", "data/d1.json")] = { status: 404 }; n[urlFor("ia", "content", "data/d1.json")] = { status: 404 }; };
const GH = urlFor("gh", "content", "data/d1.json"), GHP = urlFor("gh", "proof", "data/d1.json"), IAI = urlFor("ia", "index", "data/d1.json");
const okGh = (n) => { n[GH] = { status: 200, body: D1 }; };
const RESPONSE_CASES = [
  ["content: status missing", (n) => { n[GH] = { body: D1 }; }, "http_5xx"],
  ["content: status null", (n) => { n[GH] = { status: null }; }, "http_5xx"],
  ["content: status a string", (n) => { n[GH] = { status: "200", body: D1 }; }, "http_5xx"],
  ["content: status out of range (600)", (n) => { n[GH] = { status: 600 }; }, "http_5xx"],
  ["content: status 204 (empty, not ok)", (n) => { n[GH] = { status: 204 }; }, "http_5xx"],
  ["content: status 304", (n) => { n[GH] = { status: 304 }; }, "http_5xx"],
  ["content: body of the wrong type", (n) => { n[GH] = { status: 200, body: 7 }; }, "http_5xx"],
  ["content: headers of the wrong type", (n) => { n[GH] = { status: 200, body: D1, headers: "x" }; }, "http_5xx"],
  ["content: an empty response object", (n) => { n[GH] = {}; }, "http_5xx"],
  ["content: null response", (n) => { n[GH] = null; }, "http_5xx"],
  ["content: Content-Length not a number", (n) => { n[GH] = { status: 200, body: D1, headers: { "content-length": "abc" } }; }, "truncated"],
  ["content: Content-Length empty", (n) => { n[GH] = { status: 200, body: D1, headers: { "content-length": "" } }; }, "truncated"],
  ["content: Content-Length longer than the body", (n) => { n[GH] = { status: 200, body: D1, headers: { "content-length": "999" } }; }, "truncated"],
  ["content: cut after 0 bytes", (n) => { n[GH] = { status: 200, body: D1, cut_after: 0 }; }, "truncated"],
  ["content: a transport error", (n) => { n[GH] = { error: "ECONNRESET" }; }, "http_5xx"],
  ["content: 502", (n) => { n[GH] = { status: 502 }; }, "http_5xx"],
  ["content: 401", (n) => { n[GH] = { status: 401 }; }, "http_5xx"],
  ["content: a redirect with an empty Location", (n) => { n[GH] = { status: 301, headers: { location: "" } }; }, "http_5xx"],
  ["content: a redirect to ftp", (n) => { n[GH] = { status: 301, headers: { location: "ftp://raw.github.example.test/d1.json" } }; }, "http_5xx"],
  ["content: a redirect loop (stopped by max_hops)", (n) => { n[GH] = { status: 301, headers: { location: GH } }; }, "http_5xx"],
  ["proof: missing (no entry: connection failure)", (n) => { okGh(n); delete n[GHP]; }, "http_5xx"],
  ["proof: 500", (n) => { okGh(n); n[GHP] = { status: 500 }; }, "http_5xx"],
  ["proof: 429", (n) => { okGh(n); n[GHP] = { status: 429 }; }, "http_429"],
  ["proof: a timeout", (n) => { okGh(n); n[GHP] = { status: 200, body: proofBody("gh", D1), delay_ms: 5000 }; }, "timeout"],
  ["proof: truncated", (n) => { okGh(n); n[GHP] = { status: 200, body: proofBody("gh", D1), cut_after: 3 }; }, "truncated"],
  ["proof: a redirect (never followed for a proof)", (n) => { okGh(n); n[GHP] = { status: 302, headers: { location: "https://api.github.example.test/elsewhere" } }; }, "http_5xx"],
  ["proof: not JSON", (n) => { okGh(n); n[GHP] = { status: 200, body: "<html>" }; }, "http_5xx"],
  ["proof: empty body", (n) => { okGh(n); n[GHP] = { status: 200, body: "" }; }, "http_5xx"],
  ["proof: an empty object", (n) => { okGh(n); n[GHP] = { status: 200, body: "{}" }; }, "http_5xx"],
  ["proof: date null", (n) => { okGh(n); n[GHP] = { status: 200, body: proofBody("gh", D1, { date: null }) }; }, "http_5xx"],
  ["proof: date not a UTC time", (n) => { okGh(n); n[GHP] = { status: 200, body: proofBody("gh", D1, { date: "2027-01-04" }) }; }, "http_5xx"],
  ["proof: date an impossible day", (n) => { okGh(n); n[GHP] = { status: 200, body: proofBody("gh", D1, { date: "2027-02-30T00:00:00Z" }) }; }, "http_5xx"],
  ["proof: sha256 missing", (n) => { okGh(n); n[GHP] = { status: 200, body: JSON.stringify({ kind: "git_hf_commit", date: "2027-01-04T00:00:00Z" }) }; }, "http_5xx"],
  ["proof: sha256 upper-case", (n) => { okGh(n); n[GHP] = { status: 200, body: proofBody("gh", D1, { sha256: sha256(B(D1)).toUpperCase() }) }; }, "http_5xx"],
  ["proof: an extra key", (n) => { okGh(n); n[GHP] = { status: 200, body: proofBody("gh", D1, { note: "x" }) }; }, "http_5xx"],
  ["proof: kind of the wrong type", (n) => { okGh(n); n[GHP] = { status: 200, body: proofBody("gh", D1, { kind: 1 }) }; }, "http_5xx"],
  ["proof: a list", (n) => { okGh(n); n[GHP] = { status: 200, body: "[]" }; }, "http_5xx"],
];
for (const [name, net, status] of RESPONSE_CASES) {
  test(`fake response, ${name} -> recorded as ${status}, row INCONCLUSIVE`, async () => {
    const x = await cap(build({ net: (n) => { nf(n); net(n); } }));
    assert.ok(x.r, x.code);
    assert.equal(d1gh(x).status, status);
    assert.ok(UNRESOLVED.includes(status));
    const s = scoreOf(x);
    assert.equal(s.verdict, "INCONCLUSIVE");
    assert.equal(s.rows.find((r) => r.file_id === "d1").outcome, "INCONCLUSIVE");
  });
}
const INDEX_CASES = [
  ["index: present null", { status: 200, body: '{"present":null}' }, "http_5xx"],
  ["index: present a string", { status: 200, body: '{"present":"no"}' }, "http_5xx"],
  ["index: an empty object", { status: 200, body: "{}" }, "http_5xx"],
  ["index: an extra key", { status: 200, body: '{"present":false,"why":"x"}' }, "http_5xx"],
  ["index: empty body", { status: 200, body: "" }, "http_5xx"],
  ["index: 410 (the index itself gone)", { status: 410 }, "http_5xx"],
  ["index: 503", { status: 503 }, "http_5xx"],
  ["index: 429", { status: 429 }, "http_429"],
  ["index: truncated", { status: 200, body: '{"present":false}', cut_after: 2 }, "truncated"],
  ["index: a redirect (never followed for an index)", { status: 301, headers: { location: "https://archive.example.test/elsewhere" } }, "http_5xx"],
];
for (const [name, resp, status] of INDEX_CASES) {
  test(`fake response, ${name} -> recorded as ${status}, row INCONCLUSIVE`, async () => {
    const x = await cap(build({ net: (n) => { n[GH] = { status: 404 }; n[urlFor("hf", "content", "data/d1.json")] = { status: 404 }; n[IAI] = resp; } }));
    const c = x.r.capture.copies.find((y) => y.file_id === "d1" && y.source_id === "ia");
    assert.equal(c.status, status);
    assert.equal(scoreOf(x).rows.find((r) => r.file_id === "d1").outcome, "INCONCLUSIVE");
  });
}
test("fake response, proof dated after the capture cutoff -> recorded as found; #363 ignores the copy as unproven (Field 6), not INCONCLUSIVE", async () => {
  const x = await cap(build({ net: (n) => { nf(n); n[GHP] = { status: 200, body: proofBody("gh", D1, { date: "2027-01-09T00:00:00Z" }) }; } }));
  assert.deepEqual(d1gh(x).proof, { kind: "git_hf_commit", date: "2027-01-09T00:00:00Z" });
  const row = scoreOf(x).rows.find((r) => r.file_id === "d1");
  assert.equal(row.outcome, "LOST"); assert.equal(row.excluded.unproven, 1);
});
test("fake response, proof 410 -> proof null, the copy kept (definitive absence of a proof)", async () => {
  const x = await cap(build({ net: (n) => { n[GHP] = { status: 410 }; } }));
  assert.equal(d1gh(x).status, "ok"); assert.equal(d1gh(x).proof, null);
});
test("index present: true -> the content is fetched; present: false -> index_absent with no content request", async () => {
  const x = await cap(build({ net: (n) => { n[IAI] = { status: 200, body: '{"present":false}' }; } }));
  assert.equal(x.r.capture.copies.find((y) => y.file_id === "d1" && y.source_id === "ia").status, "index_absent");
  assert.ok(!x.r.log.requests.some((q) => q.purpose === "content" && q.file_id === "d1" && q.source_id === "ia"));
});

// ── the transport (the code the real path uses) against a spy fetch ──
const spy = (fn) => { const calls = []; return { calls, fn: async (u, init) => { calls.push({ u, init }); return fn(u, init); } }; };
test("transport: sends GET with redirect manual and accept-encoding identity", async () => {
  const s = spy(() => new Response("x", { status: 200 }));
  await httpTransport(s.fn, "t").request("https://a.test/x", { timeoutMs: 100, maxBytes: 10 });
  assert.equal(s.calls[0].init.redirect, "manual"); assert.equal(s.calls[0].init.method, "GET");
  assert.equal(s.calls[0].init.headers["accept-encoding"], "identity");
});
test("transport: a compressed answer skips the Content-Length check (the length is of the encoded bytes)", async () => {
  const s = spy(() => new Response("abc", { status: 200, headers: { "content-length": "99", "content-encoding": "gzip" } }));
  const r = await httpTransport(s.fn, "t").request("https://a.test/x", { timeoutMs: 100, maxBytes: 10 });
  assert.equal(r.truncated, false); assert.equal(r.body.toString(), "abc");
});
test("transport: the byte cap cuts at max_bytes + 1", async () => {
  const s = spy(() => new Response("abcdef", { status: 200 }));
  const r = await httpTransport(s.fn, "t").request("https://a.test/x", { timeoutMs: 100, maxBytes: 5 });
  assert.equal(r.truncated, true); assert.equal(r.body, null);
  const y = await httpTransport(s.fn, "t").request("https://a.test/x", { timeoutMs: 100, maxBytes: 6 });
  assert.equal(y.truncated, false);
});
test("transport: a real timer timeout aborts the request", async () => {
  const s = spy((u, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new DOMException("a", "AbortError")))));
  const r = await httpTransport(s.fn, "t").request("https://a.test/x", { timeoutMs: 20, maxBytes: 5 });
  assert.equal(r.kind, "timeout");
});
test("transport: an error before the headers is a transport error with its code", async () => {
  const s = spy(() => { const e = new TypeError("fetch failed"); e.cause = { code: "ECONNREFUSED" }; throw e; });
  const r = await httpTransport(s.fn, "t").request("https://a.test/x", { timeoutMs: 20, maxBytes: 5 });
  assert.deepEqual(r, { kind: "error", code: "ECONNREFUSED" });
});
test("transport: refuses a non-function fetch", () => { assert.throws(() => httpTransport(null, "t"), Refused); });

// ── the CLIs end to end, in the curator's plan place (DL-0135 decision 4; #370 freeze --capture-plan since N47-1):
//    this plan (--place freeze) -> #370 freeze naming it -> capture (fake network) -> #370 score, every fixture, twice ──
const node = (args) => spawnSync(process.execPath, [...process.execArgv.filter((a) => !a.startsWith("--test")), ...args], { cwd: ROOT, encoding: "utf8" });
function cliChain(fx, dir) {
  const c = world(fx);
  writeFileSync(join(dir, "values.json"), canonicalJson(c.values));
  writeFileSync(join(dir, "files.json"), canonicalJson(c.files));
  writeFileSync(join(dir, "sources.json"), canonicalJson(sheetOf(c.sources)));
  const pw = node(["scripts/host-loss-capture.mjs", "plan", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--sources", join(dir, "sources.json"),
    "--place", "freeze", "--out", join(dir, "plan.json")]);
  assert.equal(pw.status, 0, pw.stderr);
  const fz = node(["scripts/host-loss-001.mjs", "freeze", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--frozen-at", FROZEN_AT,
    "--capture-plan", join(dir, "plan.json"), "--out", join(dir, "freeze.json")]);
  assert.equal(fz.status, 0, fz.stderr);
  const o = c.options;
  const cp = node(["scripts/host-loss-capture.mjs", "capture", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"),
    "--plan", join(dir, "plan.json"), "--plan-place", "freeze", "--out", join(dir, "capture.json"), "--log", join(dir, "capture-log.json"), "--network", `fake:${fx.id}`, "--clock", `fixed:${CLOCK}`,
    "--timeout-ms", String(o.timeout_ms), "--retries", String(o.retries), "--min-interval-ms", String(o.min_interval_ms), "--max-hops", String(o.max_hops), "--max-bytes", String(o.max_bytes)]);
  assert.equal(cp.status, 0, cp.stderr);
  const sc = node(["scripts/host-loss-001.mjs", "score", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"),
    "--capture", join(dir, "capture.json"), "--executed-at", EXECUTED_AT, "--attempt", "1"]);
  assert.equal(sc.status, 0, sc.stderr);
  return { receipt: JSON.parse(sc.stdout), capture: readFileSync(join(dir, "capture.json")), log: readFileSync(join(dir, "capture-log.json")), plan: readFileSync(join(dir, "plan.json")), receiptText: sc.stdout };
}
for (const fx of FIXTURES) {
  test(`CLI ${fx.id}: plan --place freeze -> #370 freeze --capture-plan -> capture --network fake:${fx.id} -> #370 score gives ${fx.verdict}, twice byte-identical`, () => {
    const a = cliChain(fx, mkdtempSync(join(tmpdir(), "hlc-a-"))), b = cliChain(fx, mkdtempSync(join(tmpdir(), "hlc-b-")));
    assert.equal(a.receipt.verdict, fx.verdict);
    assert.ok(a.capture.equals(b.capture)); assert.ok(a.log.equals(b.log)); assert.equal(a.receiptText, b.receiptText);
  });
}
test("CLI: the same capture in process and by the CLI is byte-identical (plan place freeze)", async () => {
  const fx = fixtureById("HLC-22");
  const r = await runFixtureFreezePlace(fx, { core: CORE, ins: INS });
  const a = cliChain(fx, mkdtempSync(join(tmpdir(), "hlc-c-")));
  assert.ok(a.capture.equals(r.cap.captureBytes));
  assert.ok(a.plan.equals(r.inputs.plan), "the plan writer's plan is byte-identical to the rehearsal's");
});
test("CLI: never overwrites an existing capture or log (CAPTURE_EXISTS), and the old bytes stay", () => {
  const dir = mkdtempSync(join(tmpdir(), "hlc-o-"));
  const first = cliChain(fixtureById("HLC-01"), dir);
  for (const target of ["capture.json", "capture-log.json"]) {
    const args = ["scripts/host-loss-capture.mjs", "capture", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"),
      "--plan", join(dir, "plan.json"), "--plan-place", "freeze", "--out", join(dir, target === "capture.json" ? "capture.json" : "new.json"), "--log", join(dir, target === "capture-log.json" ? "capture-log.json" : "new-log.json"),
      "--network", "fake:HLC-02", "--clock", `fixed:${CLOCK}`, "--timeout-ms", "100", "--retries", "0", "--min-interval-ms", "0", "--max-hops", "3", "--max-bytes", "4096"];
    const r = node(args);
    assert.equal(r.status, 2); assert.match(r.stderr, /CAPTURE_EXISTS/);
  }
  assert.ok(readFileSync(join(dir, "capture.json")).equals(first.capture));
  assert.ok(!existsSync(join(dir, "new.json")) && !existsSync(join(dir, "new-log.json")));
});
test("CLI: every capture flag is required (no default)", () => {
  const full = ["--values", "v", "--files", "f", "--freeze", "z", "--plan", "p", "--plan-place", "file", "--out", "o", "--log", "l", "--network", "fake:HLC-01", "--clock", `fixed:${CLOCK}`,
    "--timeout-ms", "1", "--retries", "0", "--min-interval-ms", "0", "--max-hops", "0", "--max-bytes", "1"];
  for (let i = 0; i < full.length; i += 2) {
    const r = node(["scripts/host-loss-capture.mjs", "capture", ...full.slice(0, i), ...full.slice(i + 2)]);
    assert.equal(r.status, 2, full[i]); assert.match(r.stderr, /MISSING_VALUE/, full[i]);
  }
});
test("CLI: bad flag values are refused (negative, decimal, unknown network, unknown fixture, bad clock, same out and log)", () => {
  const dir = mkdtempSync(join(tmpdir(), "hlc-f-"));
  const base = (over) => {
    const m = { values: "v", files: "f", freeze: "z", plan: "p", "plan-place": "file", out: join(dir, "o"), log: join(dir, "l"), network: "fake:HLC-01", clock: `fixed:${CLOCK}`, "timeout-ms": "1", retries: "0", "min-interval-ms": "0", "max-hops": "0", "max-bytes": "1", ...over };
    return ["scripts/host-loss-capture.mjs", "capture", ...Object.entries(m).flatMap(([k, v]) => [`--${k}`, v])];
  };
  for (const [over, code] of [[{ retries: "-1" }, "WRONG_TYPE"], [{ "timeout-ms": "1.5" }, "WRONG_TYPE"], [{ "max-hops": "x" }, "WRONG_TYPE"], [{ network: "tor" }, "WRONG_TYPE"],
    [{ network: "fake:HLC-99" }, "BAD_ARGUMENT"], [{ clock: "fixed:soon" }, "WRONG_TYPE"], [{ clock: "now" }, "WRONG_TYPE"], [{ log: join(dir, "o") }, "BAD_ARGUMENT"],
    [{ network: "real" }, "REAL_NETWORK_NOT_CONFIRMED"], [{ "confirm-real-network": "yes" }, "BAD_ARGUMENT"], [{ values: join(dir, "absent.json") }, "MISSING_INPUT"], [{ "plan-place": "memory" }, "WRONG_TYPE"]]) {
    const r = node(base(over));
    assert.equal(r.status, 2, JSON.stringify(over)); assert.match(r.stderr, new RegExp(code), `${JSON.stringify(over)}: ${r.stderr}`);
  }
});
test("CLI: --network real with a test_only freeze is refused before any request (and this suite opens no socket)", () => {
  const dir = mkdtempSync(join(tmpdir(), "hlc-r-"));
  const b = build({ testOnly: true });
  for (const k of ["values", "files", "freeze", "plan"]) writeFileSync(join(dir, `${k}.json`), b.inputs[k]);
  const r = node(["scripts/host-loss-capture.mjs", "capture", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"), "--plan", join(dir, "plan.json"),
    "--plan-place", "file", "--out", join(dir, "c.json"), "--log", join(dir, "l.json"), "--network", "real", "--confirm-real-network", "yes", "--clock", "system",
    "--timeout-ms", "100", "--retries", "0", "--min-interval-ms", "0", "--max-hops", "3", "--max-bytes", "4096"]);
  assert.equal(r.status, 2); assert.match(r.stderr, /TEST_INPUT_ON_REAL_NETWORK/);
  assert.ok(!existsSync(join(dir, "c.json")));
});
test("CLI rehearse: exit 0, every fixture as expected, nothing unreached, stable hash", () => {
  const a = node(["scripts/host-loss-capture.mjs", "rehearse"]), b = node(["scripts/host-loss-capture.mjs", "rehearse"]);
  assert.equal(a.status, 0, a.stdout + a.stderr);
  assert.match(a.stdout, new RegExp(`fixtures ${FIXTURES.length}, as expected ${FIXTURES.length}, mismatched 0`));
  assert.match(a.stdout, /not reached: none/);
  assert.equal(a.stdout.match(/capture_rehearsal_sha256 [0-9a-f]{64}/)[0], b.stdout.match(/capture_rehearsal_sha256 [0-9a-f]{64}/)[0]);
});
test("CLI instrument: names exactly the capture step's three files", () => {
  const r = node(["scripts/host-loss-capture.mjs", "instrument"]);
  assert.equal(r.status, 0);
  for (const p of CAPTURE_FILES) assert.match(r.stdout, new RegExp(p.replace(/[./]/g, "\\$&")));
  assert.match(r.stdout, /capture_step_sha256 [0-9a-f]{64}/);
});
test("this build changes none of #363's instrument files (the freeze's instrument_sha256 still matches)", async () => {
  for (const p of INSTRUMENT_FILES) assert.ok(!CAPTURE_FILES.includes(p));
  const r = await runFixture(fixtureById("HLC-01"), INS);
  assert.equal(r.receipt.inputs.instrument_sha256, INS.sha256);
  assert.ok(!r.receipt.reasons.some((x) => x.code === "INSTRUMENT_MISMATCH"));
});


// ══ round 47 item 8A: the plan's place (one required switch), the plan writer, the readers' malformed-input sweep ══
const R = (src, path = "data/d1.json", sources) => readerLoc(src, path, sources);
async function capFixture(b, over = {}) { return cap(b, { over: { network: { kind: "fake", fixture: "HLR-01" }, ...over } }); }

// ── (d) --plan-place: "file" (as built) and "freeze" (DL-0135 decision 4), tested both ways ──
test("plan place freeze: the freeze names the plan (capture_plan_sha256); the capture's copies equal the file-place capture's", async () => {
  for (const fixture of ["HLC-01", "HLR-01", "HLR-06"]) {
    const a = await cap(build({ fixture }), {}), z = await cap(build({ fixture, place: "freeze" }));
    assert.ok(a.r && z.r, `${fixture}: ${a.code} ${z.code}`);
    assert.deepEqual(z.r.capture.copies, a.r.capture.copies, fixture);
    assert.equal(z.r.capture.freeze_sha256, sha256(z.inputs.freeze));
    assert.equal(JSON.parse(z.inputs.freeze).capture_plan_sha256, sha256(z.inputs.plan));
    assert.equal(z.r.log.plan_place, "freeze"); assert.equal(a.r.log.plan_place, "file");
  }
});
test("plan place freeze: any other plan than the one the freeze names -> refused (PLAN_NOT_FROZEN) before any request", async () => {
  const b = build({ place: "freeze" });
  const other = JSON.parse(b.inputs.plan); other.files.d1.gh.content_url = "https://raw.github.example.test/repo/other/data/d1.json";
  await refusedBeforeAnyRequest(b, "PLAN_NOT_FROZEN", { raw: { plan: B(canonicalJson(other)) } });
  const reordered = B(JSON.stringify(JSON.parse(b.inputs.plan), null, 1)); // the same plan, other bytes
  await refusedBeforeAnyRequest(b, "PLAN_NOT_FROZEN", { raw: { plan: reordered } });
});
for (const [name, ez, code] of [
  ["capture_plan_sha256 missing", (z) => { delete z.capture_plan_sha256; }, "MISSING_VALUE"],
  ["capture_plan_sha256 null", (z) => { z.capture_plan_sha256 = null; }, "NULL_VALUE"],
  ["capture_plan_sha256 upper-case", (z) => { z.capture_plan_sha256 = z.capture_plan_sha256.toUpperCase(); }, "WRONG_TYPE"],
  ["capture_plan_sha256 a number", (z) => { z.capture_plan_sha256 = 7; }, "WRONG_TYPE"],
]) test(`plan place freeze: ${name} -> refused (${code}) before any request`, async () => { await refusedBeforeAnyRequest(build({ place: "freeze", ez }), code); });
test("plan place freeze: a plan written for place file -> refused (PLAN_PLACE_MISMATCH)", async () => {
  await refusedBeforeAnyRequest(build({ place: "freeze", ep: (p) => { p.place = "file"; } }), "PLAN_PLACE_MISMATCH");
});
test("plan place freeze: a plan that names the freeze -> refused (UNKNOWN_KEY: it cannot name the freeze that names it)", async () => {
  await refusedBeforeAnyRequest(build({ place: "freeze", ep: (p) => { p.freeze_sha256 = "0".repeat(64); } }), "UNKNOWN_KEY");
});
test("plan place file: a freeze that names its plan -> refused (PLAN_PLACE_MISMATCH): the capturer cannot choose another plan after the freeze", async () => {
  const z = build({ place: "freeze" });
  const f = build();
  const plan = B(canonicalJson(rawPlan(f.c, { values: sha256(z.inputs.values), files: sha256(z.inputs.files), freeze: sha256(z.inputs.freeze) }, "file")));
  await refusedBeforeAnyRequest(f, "PLAN_PLACE_MISMATCH", { raw: { freeze: z.inputs.freeze, plan } });
});
test("plan place: missing or unknown -> refused before any request (one required switch, no default)", async () => {
  await refusedBeforeAnyRequest(build(), "MISSING_VALUE", { over: { plan_place: undefined } });
  await refusedBeforeAnyRequest(build(), "MISSING_VALUE", { over: { plan_place: null } });
  await refusedBeforeAnyRequest(build(), "WRONG_TYPE", { over: { plan_place: "memory" } });
});
test("plan place freeze: #370's own score accepts a freeze that names its plan (N47-1 applied, relay #35 freeze)", async () => {
  const z = await cap(build({ place: "freeze" }));
  const s = scoreOf(z);
  assert.ok(!s.reasons.some((r) => r.code === "FREEZE_MISMATCH"), JSON.stringify(s.reasons));
  assert.equal(s.verdict, fixtureById("HLC-01").verdict);
});
test("plan place freeze, through #370's own score (N47-1 applied in this repository): every fixture scores as expected", async () => {
  for (const fx of FIXTURES) {
    const r = await runFixtureFreezePlace(fx, { core: CORE, ins: INS });
    assert.deepEqual(checkFixture(fx, r), [], fx.id);
  }
});
test("N47-1 is in #370's files exactly as proposed: every replacement is present once and no original text is left", () => {
  for (const [f, a, b] of N47_1_EDITS) {
    const t = readFileSync(join(ROOT, f), "utf8");
    assert.equal(t.split(b).length - 1, 1, `${f}: replacement present once`);
    if (!b.includes(a)) assert.equal(t.split(a).length - 1, 0, `${f}: original text gone`);
  }
});

// ── the plan writer (host-loss-capture-plan/1 from the frozen values and file list and a source sheet) ──
test("plan writer: its plan is byte-identical to the rehearsal's, for both places and every fixture world", async () => {
  for (const fx of FIXTURES) {
    const c = world(fx);
    const values = B(canonicalJson(c.values)), files = B(canonicalJson(c.files)), sheet = B(canonicalJson(sheetOf(c.sources)));
    const freeze = B(freezeRecord({ valuesBytes: values, filesBytes: files, frozenAt: FROZEN_AT, instrument: INS, testOnly: false }));
    const wf = writePlan({ valuesBytes: values, filesBytes: files, sourcesBytes: sheet, freezeBytes: freeze, place: "file" });
    assert.ok(wf.bytes.equals(B(canonicalJson(rawPlan(c, { values: sha256(values), files: sha256(files), freeze: sha256(freeze) }, "file")))), fx.id);
    const wz = writePlan({ valuesBytes: values, filesBytes: files, sourcesBytes: sheet, freezeBytes: null, place: "freeze" });
    assert.ok(wz.bytes.equals(B(canonicalJson(rawPlan(c, { values: sha256(values), files: sha256(files) }, "freeze")))), fx.id);
    assert.equal(wz.sha256, sha256(wz.bytes));
  }
});
test("plan writer: a capped census plans exactly the sampled files (#363's census)", () => {
  const c = world(fixtureById("HLC-32"));
  const values = B(canonicalJson(c.values)), files = B(canonicalJson(c.files));
  const w = writePlan({ valuesBytes: values, filesBytes: files, sourcesBytes: B(canonicalJson(sheetOf(c.sources))), freezeBytes: null, place: "freeze" });
  assert.deepEqual(Object.keys(w.plan.files), ["d1"]);
});
function writerInputs({ ev, ef, es, ez, place = "freeze", fixture = "HLR-01" } = {}) {
  const c = world(fixtureById(fixture));
  if (ev) ev(c.values); if (ef) ef(c.files);
  const sheet = sheetOf(c.sources); if (es) es(sheet);
  const values = B(canonicalJson(c.values)), files = B(canonicalJson(c.files));
  let freeze = null;
  if (place === "file") { const z = JSON.parse(freezeRecord({ valuesBytes: values, filesBytes: files, frozenAt: FROZEN_AT, instrument: INS, testOnly: false })); if (ez) ez(z); freeze = B(canonicalJson(z)); }
  return { valuesBytes: values, filesBytes: files, sourcesBytes: B(canonicalJson(sheet)), freezeBytes: freeze, place };
}
const writerRefuses = (inp, code) => { try { writePlan(inp); assert.fail("expected a refusal"); } catch (e) { assert.ok(e instanceof Refused, String(e)); if (code) assert.equal(e.code, code, e.detail); } };
const SHEET_CASES = [
  ["sheet not JSON", (i) => { i.sourcesBytes = B("{]"); }, "MALFORMED_JSON"],
  ["sheet the template (all null)", (i) => { i.sourcesBytes = readFileSync(join(ROOT, "research/open-work/host-loss-001/capture/capture-sources-template.json")); }, "NULL_VALUE"],
  ["sheet missing", (i) => { i.sourcesBytes = null; }, "MISSING_INPUT"],
  ["place missing", (i) => { i.place = undefined; }, "MISSING_VALUE"],
  ["place unknown", (i) => { i.place = "memory"; }, "WRONG_TYPE"],
  ["place freeze with a freeze given", (i) => { i.freezeBytes = B("{}"); }, "BAD_ARGUMENT"],
];
for (const [name, edit, code] of SHEET_CASES) test(`plan writer: ${name} -> refused (${code})`, () => { const i = writerInputs(); edit(i); writerRefuses(i, code); });
const SHEET_EDITS = [
  ["the wrong format", (s) => { s.format = "host-loss-capture-sources/2"; }, "WRONG_FORMAT"],
  ["an unknown key", (s) => { s.note = 1; }, "UNKNOWN_KEY"],
  ["test_only false", (s) => { s.test_only = false; }, "WRONG_TYPE"],
  ["sources null", (s) => { s.sources = null; }, "NULL_VALUE"],
  ["sources a list", (s) => { s.sources = []; }, "WRONG_TYPE"],
  ["an eligible source missing", (s) => { delete s.sources.hf; }, "MISSING_VALUE"],
  ["a source that is not eligible", (s) => { s.sources.mirror = clone(s.sources.gh); }, "UNKNOWN_KEY"],
  ["an entry null", (s) => { s.sources.gh = null; }, "NULL_VALUE"],
  ["an entry without a reader", (s) => { delete s.sources.gh.reader; }, "MISSING_VALUE"],
  ["an unknown reader", (s) => { s.sources.gh.reader = "gitlab/1"; }, "WRONG_TYPE"],
  ["github: a field missing", (s) => { delete s.sources.gh.commit; }, "MISSING_VALUE"],
  ["github: a field null", (s) => { s.sources.gh.owner = null; }, "NULL_VALUE"],
  ["github: an unknown field", (s) => { s.sources.gh.branch = "main"; }, "UNKNOWN_KEY"],
  ["github: commit a branch name", (s) => { s.sources.gh.commit = "main"; }, "WRONG_TYPE"],
  ["github: commit short", (s) => { s.sources.gh.commit = "1111111"; }, "WRONG_TYPE"],
  ["github: commit upper-case", (s) => { s.sources.gh.commit = "A".repeat(40); }, "WRONG_TYPE"],
  ["github: owner with a slash", (s) => { s.sources.gh.owner = "a/b"; }, "WRONG_TYPE"],
  ["github: content_ref with ..", (s) => { s.sources.gh.content_ref = "a/../b"; }, "WRONG_TYPE"],
  ["github: api_base over http", (s) => { s.sources.gh.api_base = "http://api.github.test"; }, "BAD_TEMPLATE"],
  ["github: api_base with a trailing slash", (s) => { s.sources.gh.api_base = "https://api.github.test/"; }, "BAD_TEMPLATE"],
  ["github: raw_base with a query", (s) => { s.sources.gh.raw_base = "https://raw.githubusercontent.test/?x=1"; }, "BAD_TEMPLATE"],
  ["github: raw_base with a port", (s) => { s.sources.gh.raw_base = "https://raw.githubusercontent.test:444"; }, "BAD_TEMPLATE"],
  ["github: path_prefix without a slash", (s) => { s.sources.gh.path_prefix = "evidence"; }, "WRONG_TYPE"],
  ["github: path_prefix with ..", (s) => { s.sources.gh.path_prefix = "../"; }, "WRONG_TYPE"],
  ["github: path_prefix a number", (s) => { s.sources.gh.path_prefix = 1; }, "WRONG_TYPE"],
  ["huggingface: repo_type unknown", (s) => { s.sources.hf.repo_type = "datasets"; }, "WRONG_TYPE"],
  ["huggingface: repo_id with three parts", (s) => { s.sources.hf.repo_id = "a/b/c"; }, "WRONG_TYPE"],
  ["huggingface: revision a branch name", (s) => { s.sources.hf.revision = "main"; }, "WRONG_TYPE"],
  ["huggingface: content_revision with a space", (s) => { s.sources.hf.content_revision = "my branch"; }, "WRONG_TYPE"],
  ["huggingface: base with a path slash at the end", (s) => { s.sources.hf.base = "https://huggingface.test/"; }, "BAD_TEMPLATE"],
  ["wayback: original_url_template without {path}", (s) => { s.sources.ia.original_url_template = "https://engine.example.test/x"; }, "BAD_TEMPLATE"],
  ["wayback: original_url_template over http", (s) => { s.sources.ia.original_url_template = "http://engine.example.test/{path}"; }, "BAD_TEMPLATE"],
  ["wayback: cdx_base not a URL", (s) => { s.sources.ia.cdx_base = "web.archive.test/cdx"; }, "BAD_TEMPLATE"],
  ["wayback: web_base a number", (s) => { s.sources.ia.web_base = 5; }, "WRONG_TYPE"],
  ["wayback: an extra field", (s) => { s.sources.ia.collapse = "digest"; }, "UNKNOWN_KEY"],
  ["a reader whose proof kind differs from proof_per_source (wayback for gh)", (s) => { s.sources.gh = clone(s.sources.ia); }, "PLAN_PROOF_KIND"],
  ["a content host the frozen map lacks", (s) => { s.sources.hf.base = "https://hf.unmapped.test"; }, "PLAN_HOST_UNMAPPED"],
];
for (const [name, es, code] of SHEET_EDITS) test(`plan writer: sheet ${name} -> refused (${code})`, () => { writerRefuses(writerInputs({ es }), code); });
test("plan writer: values with a null Field 9 value -> refused (NULL_VALUE)", () => { writerRefuses(writerInputs({ ev: (v) => { v.floor = null; } }), "NULL_VALUE"); });
test("plan writer: a census fault in the file list -> refused", () => { writerRefuses(writerInputs({ ef: (f) => { f.files.push(clone(f.files[0])); } })); });
test("plan writer: place file, a freeze of other values -> refused (FREEZE_MISMATCH)", () => { writerRefuses(writerInputs({ place: "file", ez: (z) => { z.values_sha256 = "0".repeat(64); } }), "FREEZE_MISMATCH"); });
test("plan writer: place file, a freeze that names a plan -> refused (PLAN_PLACE_MISMATCH)", () => { writerRefuses(writerInputs({ place: "file", ez: (z) => { z.capture_plan_sha256 = "0".repeat(64); } }), "PLAN_PLACE_MISMATCH"); });
test("plan writer: place file without a freeze -> refused (MISSING_INPUT)", () => { const i = writerInputs({ place: "file" }); i.freezeBytes = null; writerRefuses(i, "MISSING_INPUT"); });
test("plan writer: the sources template names every reader field and is refused as is", () => {
  const t = JSON.parse(readFileSync(join(ROOT, "research/open-work/host-loss-001/capture/capture-sources-template.json"), "utf8"));
  for (const [s, r] of [["gh", "github/1"], ["hf", "huggingface/1"], ["ia", "wayback/1"]]) {
    assert.equal(t.sources[s].reader, r);
    assert.deepEqual(Object.keys(t.sources[s]).sort(), [...SHEET_KEYS[r]].sort());
    for (const k of SHEET_KEYS[r]) if (k !== "reader") assert.equal(t.sources[s][k], null, `${s}.${k}`);
  }
});
test("CLI plan: writes the plan once (never overwrites), every flag required, --place file needs --freeze, freeze takes none", () => {
  const dir = mkdtempSync(join(tmpdir(), "hlp-"));
  const c = world(fixtureById("HLR-01"));
  writeFileSync(join(dir, "values.json"), canonicalJson(c.values)); writeFileSync(join(dir, "files.json"), canonicalJson(c.files));
  writeFileSync(join(dir, "sources.json"), canonicalJson(sheetOf(c.sources)));
  const base = ["scripts/host-loss-capture.mjs", "plan", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--sources", join(dir, "sources.json")];
  const a = node([...base, "--place", "freeze", "--out", join(dir, "plan.json")]);
  assert.equal(a.status, 0, a.stderr); assert.match(a.stdout, /capture_plan_sha256 [0-9a-f]{64}/);
  assert.equal(a.stdout.match(/capture_plan_sha256 ([0-9a-f]{64})/)[1], sha256(readFileSync(join(dir, "plan.json"))));
  const again = node([...base, "--place", "freeze", "--out", join(dir, "plan.json")]);
  assert.equal(again.status, 2); assert.match(again.stderr, /CAPTURE_EXISTS/);
  for (const [args, code] of [[["--place", "file", "--out", join(dir, "p2.json")], "MISSING_VALUE"], [["--place", "freeze", "--freeze", join(dir, "plan.json"), "--out", join(dir, "p3.json")], "BAD_ARGUMENT"],
    [["--place", "nowhere", "--out", join(dir, "p4.json")], "WRONG_TYPE"], [["--out", join(dir, "p5.json")], "MISSING_VALUE"]]) {
    const r = node([...base, ...args]); assert.equal(r.status, 2, args.join(" ")); assert.match(r.stderr, new RegExp(code), r.stderr);
  }
});
test("CLI capture --plan-place freeze: the freeze names the plan; the capture runs; #370's score scores it (N47-1 applied)", () => {
  const dir = mkdtempSync(join(tmpdir(), "hlz-"));
  const b = build({ fixture: "HLR-01", place: "freeze" });
  for (const k of ["values", "files", "freeze", "plan"]) writeFileSync(join(dir, `${k}.json`), b.inputs[k]);
  const r = node(["scripts/host-loss-capture.mjs", "capture", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"), "--plan", join(dir, "plan.json"),
    "--plan-place", "freeze", "--out", join(dir, "c.json"), "--log", join(dir, "l.json"), "--network", "fake:HLR-01", "--clock", `fixed:${CLOCK}`,
    "--timeout-ms", "100", "--retries", "0", "--min-interval-ms", "0", "--max-hops", "3", "--max-bytes", "4096"]);
  assert.equal(r.status, 0, r.stderr);
  const w = node(["scripts/host-loss-capture.mjs", "capture", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"), "--plan", join(dir, "plan.json"),
    "--plan-place", "file", "--out", join(dir, "c2.json"), "--log", join(dir, "l2.json"), "--network", "fake:HLR-01", "--clock", `fixed:${CLOCK}`,
    "--timeout-ms", "100", "--retries", "0", "--min-interval-ms", "0", "--max-hops", "3", "--max-bytes", "4096"]);
  assert.equal(w.status, 2); assert.match(w.stderr, /PLAN_PLACE_MISMATCH/);
  const sc = node(["scripts/host-loss-001.mjs", "score", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"),
    "--capture", join(dir, "c.json"), "--executed-at", EXECUTED_AT, "--attempt", "1"]);
  assert.equal(sc.status, 0, sc.stderr);
  assert.equal(JSON.parse(sc.stdout).verdict, fixtureById("HLR-01").verdict); assert.doesNotMatch(sc.stdout, /FREEZE_MISMATCH/);
});
test("CLI capture: the curator's limits (decision 4) are accepted as flags: 30000 ms, 1 retry, 1000 ms, 10 hops, 100 MiB", () => {
  const dir = mkdtempSync(join(tmpdir(), "hll-"));
  const b = build({ fixture: "HLR-01" });
  for (const k of ["values", "files", "freeze", "plan"]) writeFileSync(join(dir, `${k}.json`), b.inputs[k]);
  const env = { ...process.env };
  const r = spawnSync(process.execPath, [...process.execArgv.filter((a) => !a.startsWith("--test")), "scripts/host-loss-capture.mjs", "capture", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"), "--plan", join(dir, "plan.json"),
    "--plan-place", "file", "--out", join(dir, "c.json"), "--log", join(dir, "l.json"), "--network", "fake:HLR-01", "--clock", `fixed:${CLOCK}`,
    "--timeout-ms", "30000", "--retries", "1", "--min-interval-ms", "0", "--max-hops", "10", "--max-bytes", String(100 * 1024 * 1024)], { cwd: ROOT, encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  const log = JSON.parse(readFileSync(join(dir, "l.json"), "utf8"));
  assert.deepEqual(log.options, { timeout_ms: 30000, retries: 1, min_interval_ms: 0, max_hops: 10, max_bytes: 104857600 });
  assert.equal(checkOptions({ timeout_ms: 30000, retries: 1, min_interval_ms: 1000, max_hops: 10, max_bytes: 104857600, clock: { kind: "system" }, network: { kind: "real", confirmed: true }, plan_place: "freeze" }), undefined);
});

// ── (e) the readers' malformed-input sweep: every answer each reader reads ──
// Each case breaks ONE answer of ONE source for d1; d1 is documented absent at the other two, so that copy decides
// the d1 row. Expected: an unresolved status (#363 scores the row and the run INCONCLUSIVE), or, where the answer is a
// definitive one, the documented outcome named in the case.
const UNRES = (st = null) => ({ unresolved: st });
async function readerCase(src, net, { sources = "default" } = {}) {
  const b = build({ fixture: sources === "main" ? "HLR-06" : "HLR-01", net: (n) => {
    if (sources === "main") { for (const s of ["gh", "hf"]) { const l = R(s, "data/d1.json", MAIN_SOURCES); n[s === "gh" ? READER_URLS.githubRaw(l, l.commit) : READER_URLS.hfResolve(l, l.revision)] = { status: 200, body: D1 }; } n[READER_URLS.waybackRaw(R("ia"), CDX_TS)] = { status: 200, body: D1 }; }
    if (src !== "gh") n[READER_URLS.githubTree(R("gh"))] = { status: 200, body: ghTree(["worksheets/w1.md"]) };
    if (src !== "hf") n[READER_URLS.hfTree(R("hf"))] = { status: 200, body: "[]" };
    if (src !== "ia") n[READER_URLS.cdx(R("ia"))] = { status: 200, body: "[]" };
    net(n);
  } });
  const x = await capFixture(b);
  assert.ok(x.r, x.code);
  const c = x.r.capture.copies.find((y) => y.file_id === "d1" && y.source_id === src);
  assert.equal(checkCopy(c), null);
  return { c, s: scoreOf(x), x };
}
const TREE = () => READER_URLS.githubTree(R("gh")), GCOMMIT = () => READER_URLS.githubCommit(R("gh")), GRAW = () => READER_URLS.githubRaw(R("gh"), C_GH);
const HTREE = () => READER_URLS.hfTree(R("hf")), HCOMMITS = () => READER_URLS.hfCommits(R("hf")), HRAW = () => READER_URLS.hfResolve(R("hf"), C_HF);
const CDX = () => READER_URLS.cdx(R("ia")), WRAW = () => READER_URLS.waybackRaw(R("ia"), CDX_TS);
const J = (o) => ({ status: 200, body: typeof o === "string" ? o : JSON.stringify(o) });
const tree = () => JSON.parse(ghTree(["data/d1.json", "worksheets/w1.md"]));
const commitObj = () => JSON.parse(ghCommit());
const HTTP_CASES = [["404 (the listing or record itself missing)", { status: 404 }], ["410", { status: 410 }], ["429", { status: 429 }], ["500", { status: 500 }], ["503", { status: 503 }],
  ["a timeout", { status: 200, body: "[]", delay_ms: 5000 }], ["cut mid-body", { status: 200, body: "[1,2,3,4,5,6]", cut_after: 3 }], ["a redirect (never followed for an index or record)", { status: 302, headers: { location: "https://elsewhere.test/x" } }],
  ["a 403 (as GitHub answers a spent rate limit)", { status: 403, headers: { "x-ratelimit-remaining": "0" } }], ["a connection failure", { error: "ECONNRESET" }]];
const SWEEP = [];
// GitHub tree (index)
for (const [n, r] of HTTP_CASES) SWEEP.push(["gh", `github tree: ${n}`, (net) => { net[TREE()] = r; }, UNRES()]);
for (const [n, f] of [
  ["not JSON", () => "<html>"], ["a JSON list", () => []], ["tree missing", () => { const t = tree(); delete t.tree; return t; }], ["tree an object", () => ({ ...tree(), tree: {} })],
  ["truncated missing", () => { const t = tree(); delete t.truncated; return t; }], ["truncated a string", () => ({ ...tree(), truncated: "false" })], ["sha missing", () => { const t = tree(); delete t.sha; return t; }],
  ["sha not hex", () => ({ ...tree(), sha: "zz" })], ["an entry without path", () => { const t = tree(); delete t.tree[1].path; return t; }], ["an entry of an unknown type", () => { const t = tree(); t.tree[1].type = "symlink"; return t; }],
  ["an entry sha not hex", () => { const t = tree(); t.tree[1].sha = "x"; return t; }], ["an entry without mode", () => { const t = tree(); delete t.tree[1].mode; return t; }], ["a blob size negative", () => { const t = tree(); t.tree[1].size = -1; return t; }],
  ["a blob size a string", () => { const t = tree(); t.tree[1].size = "12"; return t; }], ["a path listed twice", () => { const t = tree(); t.tree.push(clone(t.tree[1])); return t; }],
  ["a duplicate key", () => ghTree(["data/d1.json", "worksheets/w1.md"]).replace('"truncated":false', '"truncated":false,"truncated":true')],
  ["truncated and the file not listed (a cut-off listing)", () => JSON.parse(ghTree(["worksheets/w1.md"], { truncated: true }))],
]) SWEEP.push(["gh", `github tree: ${n}`, (net) => { net[TREE()] = J(f()); }, UNRES("http_5xx")]);
SWEEP.push(["gh", "github tree: the path is a directory (documented: not a file there)", (net) => { const t = tree(); t.tree = t.tree.filter((e) => e.path !== "data/d1.json"); t.tree.push({ path: "data/d1.json", mode: "040000", type: "tree", sha: "6".repeat(40) }); net[TREE()] = J(t); }, { status: "index_absent", verdict: "FAIL" }]);
SWEEP.push(["gh", "github tree: truncated but the file listed (present)", (net) => { net[TREE()] = J({ ...tree(), truncated: true }); }, { status: "ok", verdict: "PASS" }]);
SWEEP.push(["gh", "github tree: an extra field the docs do not name (ignored)", (net) => { net[TREE()] = J({ ...tree(), note: "x" }); }, { status: "ok", verdict: "PASS" }]);
// GitHub raw content
for (const [n, r, want] of [["404", { status: 404 }, { status: "http_404", verdict: "FAIL" }], ["410", { status: 410 }, { status: "http_410", verdict: "FAIL" }], ["429", { status: 429 }, UNRES("http_429")], ["502", { status: 502 }, UNRES("http_5xx")],
  ["a timeout", { status: 200, body: D1, delay_ms: 5000 }, UNRES("timeout")], ["short of its Content-Length", { status: 200, body: D1.slice(0, 3), headers: { "content-length": "99" } }, UNRES("truncated")]])
  SWEEP.push(["gh", `github raw content: ${n}`, (net) => { net[GRAW()] = r; }, want]);
// GitHub commit (proof record)
for (const [n, r] of HTTP_CASES.filter(([n]) => !/^4(04|10)/.test(n))) SWEEP.push(["gh", `github commit: ${n}`, (net) => { net[GCOMMIT()] = r; }, UNRES()]);
for (const [n, r] of [["404", { status: 404 }], ["410", { status: 410 }]]) SWEEP.push(["gh", `github commit: ${n} (no dated record: proof null, unproven)`, (net) => { net[GCOMMIT()] = r; }, { status: "ok", proof: null, verdict: "FAIL" }]);
for (const [n, f] of [
  ["not JSON", () => "{"], ["a list", () => []], ["sha missing", () => { const c = commitObj(); delete c.sha; return c; }], ["sha of another commit (another version's record)", () => ({ ...commitObj(), sha: "7".repeat(40) })],
  ["commit missing", () => { const c = commitObj(); delete c.commit; return c; }], ["committer missing", () => { const c = commitObj(); delete c.commit.committer; return c; }],
  ["committer date missing", () => { const c = commitObj(); delete c.commit.committer.date; return c; }], ["committer date with an offset", () => { const c = commitObj(); c.commit.committer.date = "2027-01-04T01:00:00+01:00"; return c; }],
  ["committer date a number", () => { const c = commitObj(); c.commit.committer.date = 1798934400; return c; }], ["committer date an impossible day", () => { const c = commitObj(); c.commit.committer.date = "2027-02-30T00:00:00Z"; return c; }],
  ["committer date after the capture's clock", () => { const c = commitObj(); c.commit.committer.date = "2027-01-07T00:00:01Z"; return c; }],
  ["committer date after the capture cutoff", () => { const c = commitObj(); c.commit.committer.date = "2027-01-09T00:00:00Z"; return c; }],
]) SWEEP.push(["gh", `github commit: ${n}`, (net) => { net[GCOMMIT()] = J(f()); }, UNRES("http_5xx")]);
// GitHub bytes at the commit (content from a branch, proof at the pinned commit)
const GRAWC = () => READER_URLS.githubRaw(R("gh", "data/d1.json", MAIN_SOURCES), C_GH);
for (const [n, r, want] of [["404 (proof null, unproven)", { status: 404 }, { status: "ok", proof: null, verdict: "FAIL" }], ["429", { status: 429 }, UNRES("http_429")], ["503", { status: 503 }, UNRES("http_5xx")],
  ["a timeout", { status: 200, body: D1, delay_ms: 5000 }, UNRES("timeout")], ["cut mid-body", { status: 200, body: D1, cut_after: 2 }, UNRES("truncated")],
  ["other bytes (another version: proof null)", { status: 200, body: "other\n" }, { status: "ok", proof: null, verdict: "FAIL" }]])
  SWEEP.push(["gh", `github bytes at the commit: ${n}`, (net) => { net[GRAWC()] = r; }, want, "main"]);
// Hugging Face tree (index)
const htree = () => JSON.parse(hfTree("data", ["data/d1.json"]));
// (404 and 410 of the folder listing are DL-0136's rule: see the DL-0136 tests below)
for (const [n, r] of HTTP_CASES.filter(([n]) => !/^4(04|10)/.test(n))) SWEEP.push(["hf", `hf tree: ${n}`, (net) => { net[HTREE()] = r; }, UNRES()]);
for (const [n, f] of [
  ["not JSON", () => "]"], ["an object", () => ({ files: htree() })], ["an entry without type", () => { const t = htree(); delete t[0].type; return t; }], ["an entry of an unknown type", () => { const t = htree(); t[0].type = "blob"; return t; }],
  ["an entry without path", () => { const t = htree(); delete t[0].path; return t; }], ["an entry without oid", () => { const t = htree(); delete t[0].oid; return t; }], ["an entry size a string", () => { const t = htree(); t[0].size = "14"; return t; }],
  ["an entry size missing", () => { const t = htree(); delete t[0].size; return t; }], ["an entry from another directory (another listing's record)", () => { const t = htree(); t.push({ type: "file", oid: "8".repeat(40), size: 1, path: "other/x.json" }); return t; }],
  ["a path listed twice", () => { const t = htree(); t.push(clone(t[0])); return t; }], ["an lfs field malformed", () => { const t = htree(); t[0].lfs = { oid: "short", size: 1 }; return t; }],
  ["a duplicate key", () => hfTree("data", ["data/d1.json"]).replace('"type":"file"', '"type":"file","type":"file"')],
]) SWEEP.push(["hf", `hf tree: ${n}`, (net) => { net[HTREE()] = J(f()); }, UNRES("http_5xx")]);
SWEEP.push(["hf", "hf tree: paged (Link rel=next) and the file not on this page", (net) => { net[HTREE()] = { status: 200, body: "[]", headers: { link: '<https://huggingface.test/next>; rel="next"' } }; }, UNRES("http_5xx")]);
SWEEP.push(["hf", "hf tree: paged (Link rel=next) but the file on this page (present)", (net) => { net[HTREE()] = { status: 200, body: hfTree("data", ["data/d1.json"]), headers: { link: '<https://huggingface.test/next>; rel="next"' } }; }, { status: "ok", verdict: "PASS" }]);
SWEEP.push(["hf", "hf tree: an extra field the docs do not name (ignored: xetHash)", (net) => { const t = htree(); t[0].xetHash = "abc"; net[HTREE()] = J(t); }, { status: "ok", verdict: "PASS" }]);
SWEEP.push(["hf", "hf tree: the path is a directory (documented: not a file there)", (net) => { net[HTREE()] = J([{ type: "directory", oid: "9".repeat(40), size: 0, path: "data/d1.json" }]); }, { status: "index_absent", verdict: "FAIL" }]);
// Hugging Face commits (proof record)
const hcom = () => JSON.parse(hfCommits());
for (const [n, r] of HTTP_CASES.filter(([n]) => !/^4(04|10)/.test(n))) SWEEP.push(["hf", `hf commits: ${n}`, (net) => { net[HCOMMITS()] = r; }, UNRES()]);
for (const [n, r] of [["404", { status: 404 }], ["410", { status: 410 }]]) SWEEP.push(["hf", `hf commits: ${n} (no dated record: proof null, unproven)`, (net) => { net[HCOMMITS()] = r; }, { status: "ok", proof: null, verdict: "FAIL" }]);
for (const [n, f] of [
  ["not JSON", () => "x"], ["an object", () => hcom()[0]], ["an empty list", () => []], ["id missing", () => { const c = hcom(); delete c[0].id; return c; }], ["id another commit (another version's record)", () => { const c = hcom(); c[0].id = "a".repeat(40); return c; }],
  ["date missing", () => { const c = hcom(); delete c[0].date; return c; }], ["date not a UTC time", () => { const c = hcom(); c[0].date = "4 Jan 2027"; return c; }], ["date after the capture's clock", () => { const c = hcom(); c[0].date = "2027-01-07T00:00:00.001Z"; return c; }],
  ["date after the capture cutoff", () => { const c = hcom(); c[0].date = "2027-01-08T00:00:01.000Z"; return c; }], ["first entry null", () => [null]],
]) SWEEP.push(["hf", `hf commits: ${n}`, (net) => { net[HCOMMITS()] = J(f()); }, UNRES("http_5xx")]);
// Hugging Face raw content and bytes at the commit
for (const [n, r, want] of [["404", { status: 404 }, { status: "http_404", verdict: "FAIL" }], ["429", { status: 429 }, UNRES("http_429")], ["503", { status: 503 }, UNRES("http_5xx")], ["over the byte cap", { status: 200, body: "x".repeat(5000) }, UNRES("truncated")]])
  SWEEP.push(["hf", `hf resolve content: ${n}`, (net) => { net[HRAW()] = r; }, want]);
const HRAWC = () => READER_URLS.hfResolve(R("hf", "data/d1.json", MAIN_SOURCES), C_HF);
for (const [n, r, want] of [["404 (proof null, unproven)", { status: 404 }, { status: "ok", proof: null, verdict: "FAIL" }], ["429", { status: 429 }, UNRES("http_429")], ["500", { status: 500 }, UNRES("http_5xx")],
  ["other bytes (another version: proof null)", { status: 200, body: "other\n" }, { status: "ok", proof: null, verdict: "FAIL" }],
  ["a redirect to the Hub's storage host (followed)", { status: 302, headers: { location: "https://cdn-lfs.huggingface.test/c/d1" } }, { status: "ok", verdict: "PASS", extra: (net) => { net["https://cdn-lfs.huggingface.test/c/d1"] = { status: 200, body: D1 }; } }]])
  SWEEP.push(["hf", `hf bytes at the commit: ${n}`, (net) => { net[HRAWC()] = r; if (want.extra) want.extra(net); }, want, "main"]);
// Wayback CDX (index)
const H = ["timestamp", "original", "statuscode", "digest", "length"];
const row = () => cdxRow("data/d1.json");
for (const [n, r] of HTTP_CASES) SWEEP.push(["ia", `cdx: ${n}`, (net) => { net[CDX()] = r; }, UNRES()]);
for (const [n, f, also] of [
  ["not JSON", () => "timestamp original"], ["an object", () => ({ rows: [] })], ["the header in another order", () => [["original", "timestamp", "statuscode", "digest", "length"], row()]],
  ["the header missing a field", () => [H.slice(0, 4), row().slice(0, 4)]], ["a row too short", () => [H, row().slice(0, 4)]], ["a row with a number", () => [H, [...row().slice(0, 4), 14]]],
  ["a timestamp of 13 digits", () => [H, ["2027010612000", ...row().slice(1)]]], ["an impossible timestamp", () => [H, ["20271301000000", ...row().slice(1)]]], ["a status that is not 3 digits", () => [H, [row()[0], row()[1], "2000", ...row().slice(3)]]],
  ["a digest that is not base32", () => [H, [...row().slice(0, 3), "abc", row()[4]]]], ["an original that is not a URL", () => [H, [row()[0], "engine.example.test/data/d1.json", ...row().slice(2)]]],
  ["a capture after the capture's clock", () => [H, row(), ["20270107000001", ...row().slice(1)]], (net) => { net[READER_URLS.waybackRaw(R("ia"), "20270107000001")] = { status: 200, body: D1 }; }],
  ["a capture after the capture cutoff", () => [H, ["20270109000000", ...row().slice(1)]], (net) => { net[READER_URLS.waybackRaw(R("ia"), "20270109000000")] = { status: 200, body: D1 }; }],
  ["cut off by a resume key", () => [H, row(), [], ["resume"]]], ["an empty row in the middle", () => [H, [], row()]], ["a resume key row of two values", () => [H, row(), [], ["a", "b"]]],
  ["a header only and a null row", () => [H, null]],
]) SWEEP.push(["ia", `cdx: ${n}`, (net) => { net[CDX()] = J(f()); if (also) also(net); }, UNRES("http_5xx")]);
SWEEP.push(["ia", "cdx: a header with no rows (nothing captured: documented absence)", (net) => { net[CDX()] = J([H]); }, { status: "index_absent", verdict: "FAIL" }]);
SWEEP.push(["ia", "cdx: only a revisit row (status -: no 200 capture, documented absence)", (net) => { net[CDX()] = J([H, [row()[0], row()[1], "-", "-", "-"]]); }, { status: "index_absent", verdict: "FAIL" }]);
// Wayback raw capture (content; its fetch and hash is the proof)
const WALT = `https://web.archive.test/web/20270105000000id_/https://engine.example.test/data/d1.json`;
for (const [n, r, want] of [["404", { status: 404 }, { status: "http_404", verdict: "FAIL" }], ["429", { status: 429 }, UNRES("http_429")], ["504", { status: 504 }, UNRES("http_5xx")],
  ["a timeout", { status: 200, body: D1, delay_ms: 5000 }, UNRES("timeout")], ["cut mid-body", { status: 200, body: D1, cut_after: 1 }, UNRES("truncated")],
  ["served from another capture (redirect to another timestamp: proof null)", { status: 302, headers: { location: WALT } }, { status: "ok", proof: null, verdict: "FAIL", extra: (net) => { net[WALT] = { status: 200, body: D1 }; } }],
  ["a redirect inside the same capture (proof kept)", { status: 302, headers: { location: `https://web.archive.test/web/${CDX_TS}id_/https://engine.example.test/data/d1.json?x=1` } }, { status: "ok", verdict: "PASS", extra: (net) => { net[`https://web.archive.test/web/${CDX_TS}id_/https://engine.example.test/data/d1.json?x=1`] = { status: 200, body: D1 }; } }]])
  SWEEP.push(["ia", `wayback raw capture: ${n}`, (net) => { net[WRAW()] = r; if (want.extra) want.extra(net); }, want]);
const SWEEP_NAMES = new Set();
for (const [src, name, net, want, sources] of SWEEP) {
  assert.ok(!SWEEP_NAMES.has(name), `one test name per case: ${name}`); SWEEP_NAMES.add(name);
  const label = "unresolved" in want ? `-> unresolved${want.unresolved ? ` ${want.unresolved}` : ""}, #363 scores INCONCLUSIVE` : `-> ${want.status}${"proof" in want ? " with proof null" : ""}, #363 scores ${want.verdict}`;
  test(`reader sweep, ${name} ${label}`, async () => {
    const { c, s } = await readerCase(src, net, { sources });
    if ("unresolved" in want) {
      assert.ok(UNRESOLVED.includes(c.status), `status ${c.status}`);
      if (want.unresolved) assert.equal(c.status, want.unresolved);
      assert.equal(s.verdict, "INCONCLUSIVE"); assert.equal(s.rows.find((r) => r.file_id === "d1").outcome, "INCONCLUSIVE");
    } else {
      assert.equal(c.status, want.status);
      if ("proof" in want) assert.equal(c.proof, want.proof);
      assert.equal(s.verdict, want.verdict, JSON.stringify(s.reasons));
    }
  });
}
test("reader sweep: every reader answer kind is covered (tree, commit, raw, bytes at commit, HF tree, HF commits, resolve, CDX, raw capture)", () => {
  for (const k of ["github tree:", "github commit:", "github raw content:", "github bytes at the commit:", "hf tree:", "hf commits:", "hf resolve content:", "hf bytes at the commit:", "cdx:", "wayback raw capture:"])
    assert.ok([...SWEEP_NAMES].some((n) => n.startsWith(k)), k);
  for (const k of ["missing", "a string", "another", "after the capture cutoff", "paged", "404", "429", "50"]) assert.ok([...SWEEP_NAMES].some((n) => n.includes(k)), k);
});
test("reader parsers: a listing or record read once per capture is reused (one GitHub tree and one commit request for two files)", async () => {
  const x = await cap(build({ fixture: "HLR-01" }), { over: { network: { kind: "fake", fixture: "HLR-01" } } });
  assert.equal(x.r.log.requests.filter((q) => q.url === TREE()).length, 1);
  assert.equal(x.r.log.requests.filter((q) => q.url === GCOMMIT()).length, 1);
  assert.equal(x.r.log.requests.filter((q) => q.url === HCOMMITS()).length, 1);
});
test("reader requests: GitHub API calls carry the documented media type, API version and a tool User-Agent (no person named); content requests carry none", async () => {
  const seen = [];
  const c = world(fixtureById("HLR-01"));
  const ff = fakeFetch(c.network);
  const fn = async (u, init) => { seen.push({ u, h: init.headers }); return ff.fn(u, init); };
  const b = build({ fixture: "HLR-01" });
  await runCapture(b.inputs, opts(b.c, { network: { kind: "fake", fixture: "HLR-01" } }), httpTransport(fn, "fake"), fixedEnv(CLOCK));
  const api = seen.filter((x) => new URL(x.u).hostname === "api.github.test");
  assert.ok(api.length >= 2);
  for (const x of api) assert.deepEqual(x.h, { ...GITHUB_HEADERS, "accept-encoding": "identity" });
  for (const x of seen.filter((y) => new URL(y.u).hostname !== "api.github.test")) assert.deepEqual(x.h, { "accept-encoding": "identity" });
  assert.ok(!/xz|lee|justjlee|@/i.test(GITHUB_HEADERS["user-agent"]));
});
test("transport: returns the Link header (Hugging Face paging) and passes extra headers", async () => {
  const s = spy(() => new Response("[]", { status: 200, headers: { link: '<https://h.test/n>; rel="next"' } }));
  const r = await httpTransport(s.fn, "t").request("https://a.test/x", { timeoutMs: 100, maxBytes: 10, headers: { accept: "application/json" } });
  assert.equal(r.link, '<https://h.test/n>; rel="next"');
  assert.equal(s.calls[0].init.headers.accept, "application/json");
});
test("reader helpers: Wayback timestamps, git blob ids and the CDX digest are computed as documented", () => {
  assert.equal(tsIso("20261223153000"), "2026-12-23T15:30:00Z");
  assert.equal(tsIso("20261232000000"), null);
  assert.equal(gitBlobSha1(B("hello\n")), "ce013625030ba8dba906f756967f9e9ca394464a"); // `git hash-object` of "hello\n"
  assert.equal(base32Sha1(B("")), "3I42H3S6NNFQ2MSVX7XZKYAYSCX5QBYJ"); // base32 of sha1("")
});
test("reader helpers: locations a plan may name are checked like sheet entries (every field required, typed)", () => {
  for (const r of ["github/1", "huggingface/1", "wayback/1", "test-contract/1"]) assert.ok(LOCATION_KEYS[r].includes("reader"));
  assert.throws(() => checkLocation({ ...R("gh"), commit: "main" }, "x"), Refused);
  assert.throws(() => checkLocation({ ...R("ia"), original_url: "https://engine.example.test/{path}" }, "x"), Refused);
});

// ══ relay #35 milestone-1 freeze: Antigravity's capture NOTEs (OMN-X1797729447037), one test group per NOTE ══
// N-2: the Content-Encoding identity check is case-insensitive and trimmed (AG-C6b: IDENTITY + a short body was ok).
const fakeRes = (body, hdrs) => ({ status: 200, headers: { get: (k) => (Object.hasOwn(hdrs, k) ? hdrs[k] : null) }, body: new Response(body).body });
for (const [label, ce] of [["IDENTITY", "IDENTITY"], ["Identity", "Identity"], [" identity\t (padded)", " identity\t"]]) {
  test(`Antigravity N-2: Content-Encoding ${label} and a body short of its Content-Length -> truncated (no body)`, async () => {
    const s = spy(() => fakeRes("abcde", { "content-length": "99", "content-encoding": ce }));
    const r = await httpTransport(s.fn, "t").request("https://a.test/x", { timeoutMs: 100, maxBytes: 1000 });
    assert.equal(r.truncated, true); assert.equal(r.body, null);
  });
}
test("Antigravity N-2 (guard): Content-Encoding IDENTITY with a matching Content-Length -> ok, body kept", async () => {
  const s = spy(() => fakeRes("abcde", { "content-length": "5", "content-encoding": "IDENTITY" }));
  const r = await httpTransport(s.fn, "t").request("https://a.test/x", { timeoutMs: 100, maxBytes: 1000 });
  assert.equal(r.truncated, false); assert.equal(r.body.toString(), "abcde");
});
test("Antigravity N-2 (guard): Content-Encoding GZIP still skips the Content-Length check", async () => {
  const s = spy(() => fakeRes("abc", { "content-length": "99", "content-encoding": "GZIP" }));
  const r = await httpTransport(s.fn, "t").request("https://a.test/x", { timeoutMs: 100, maxBytes: 1000 });
  assert.equal(r.truncated, false); assert.equal(r.body.toString(), "abc");
});
// N-4: a URL template (sheet) and a plan location URL reject whitespace and "#" (AG-C4c: "a b/{path}#frag" was accepted).
for (const [name, es] of [
  ["wayback: original_url_template with a space", (s) => { s.sources.ia.original_url_template = "https://engine.example.test/a b/{path}"; }],
  ["wayback: original_url_template with a #fragment", (s) => { s.sources.ia.original_url_template = "https://engine.example.test/a/{path}#frag"; }],
  ["wayback: original_url_template with a # before {path}", (s) => { s.sources.ia.original_url_template = "https://engine.example.test/#/{path}"; }],
  ["wayback: original_url_template with a tab", (s) => { s.sources.ia.original_url_template = "https://engine.example.test/a\t/{path}"; }],
]) test(`Antigravity N-4: plan writer: sheet ${name} -> refused (BAD_TEMPLATE)`, () => { writerRefuses(writerInputs({ es }), "BAD_TEMPLATE"); });
test("Antigravity N-4: AG-C4c's test-contract template (space and #frag) -> refused (BAD_TEMPLATE)", () => {
  writerRefuses(writerInputs({ fixture: "HLC-01", es: (s) => { s.sources.gh.content_url_template = "https://raw.github.example.test/a b/{path}#frag"; } }), "BAD_TEMPLATE");
});
test("Antigravity N-4: a plan location URL with a #fragment -> refused (BAD_TEMPLATE) before any request", async () => {
  await refusedBeforeAnyRequest(build({ ep: (p) => { p.files.d1.gh.content_url += "#frag"; } }), "BAD_TEMPLATE");
  assert.throws(() => checkLocation({ ...R("ia"), original_url: R("ia").original_url + "#frag" }, "x"), Refused);
});
test("Antigravity N-4 (guard): a template with a query after {path} is still accepted", () => {
  const w = writePlan(writerInputs({ es: (s) => { s.sources.ia.original_url_template = s.sources.ia.original_url_template + "?raw=1"; } }));
  assert.ok(Object.keys(w.plan.files).length > 0);
});
// N-1: run-suites.sh finds each Node by an environment override, then PATH; never a hard-coded path.
const SUITES = join(ROOT, "research/open-work/host-loss-001/capture/run-suites.sh");
const MAJOR = process.versions.node.split(".")[0], OTHER = MAJOR === "22" ? "24" : "22";
const which = (env) => spawnSync("/bin/sh", [SUITES, "--which"], { encoding: "utf8", env: { ...env } });
test("Antigravity N-1: run-suites.sh names no /opt/node path", () => {
  assert.doesNotMatch(readFileSync(SUITES, "utf8").split("\n").filter((l) => !l.startsWith("#")).join("\n"), /\/opt\/node/);
});
test("Antigravity N-1: run-suites.sh --which takes HL_NODE<major> from the environment", () => {
  const empty = mkdtempSync(join(tmpdir(), "hl-path-"));
  const r = which({ PATH: empty, [`HL_NODE${MAJOR}`]: process.execPath });
  assert.match(r.stdout, new RegExp(`^node${MAJOR} ${process.execPath.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}$`, "m"));
  assert.match(r.stdout, new RegExp(`^node${OTHER} NOT FOUND$`, "m")); assert.equal(r.status, 1);
});
test("Antigravity N-1: run-suites.sh --which falls back to node on PATH when its major matches", () => {
  const bin = mkdtempSync(join(tmpdir(), "hl-bin-"));
  symlinkSync(process.execPath, join(bin, "node"));
  const r = which({ PATH: bin });
  assert.match(r.stdout, new RegExp(`^node${MAJOR} ${join(bin, "node").replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}$`, "m"));
  assert.match(r.stdout, new RegExp(`^node${OTHER} NOT FOUND$`, "m"));
});
test("Antigravity N-1: run-suites.sh refuses an override of the wrong major (never relabels a run)", () => {
  const r = which({ PATH: mkdtempSync(join(tmpdir(), "hl-path-")), [`HL_NODE${OTHER}`]: process.execPath });
  assert.match(r.stdout, new RegExp(`^node${OTHER} NOT FOUND$`, "m")); assert.match(r.stderr, new RegExp(`is Node ${MAJOR}, not Node ${OTHER}`)); assert.equal(r.status, 1);
});

// ══ curator decision of 20 Dec 2026 (DL-0136), replacing README C20 (a) for Hugging Face: a folder listing 404/410 in a
// repository whose repository and pinned revision are shown to exist (the revision's commit record, read in the same
// capture) is documented absence; a missing repository, revision or commit, or a failed existence read, stays
// indeterminate. Each test below fails on 7348b39 and passes here, apart from the two marked (guard). ══
const hfD1Note = (x) => x.x.r.log.copies.find((y) => y.file_id === "d1" && y.source_id === "hf");
for (const [code, r] of [["404", { status: 404, headers: { "x-error-code": "EntryNotFound" } }], ["410", { status: 410 }]]) {
  test(`DL-0136: hf folder listing ${code} in an existing repository and revision -> index_absent (documented absence), #370 scores FAIL`, async () => {
    const x = await readerCase("hf", (net) => { net[HTREE()] = r; });
    assert.equal(x.c.status, "index_absent"); assert.equal(x.c.proof, null);
    assert.equal(x.s.verdict, "FAIL"); assert.equal(x.s.rows.find((y) => y.file_id === "d1").outcome, "LOST");
    assert.match(hfD1Note({ x: x.x }).exists, /^REVISION_EXISTS: /);
  });
}
for (const [name, tree, rec] of [
  ["the repository missing (listing and commit record 404 RepoNotFound)", { status: 404, headers: { "x-error-code": "RepoNotFound" } }, { status: 404, headers: { "x-error-code": "RepoNotFound" } }],
  ["the revision missing (listing and commit record 404 RevisionNotFound)", { status: 404, headers: { "x-error-code": "RevisionNotFound" } }, { status: 404, headers: { "x-error-code": "RevisionNotFound" } }],
  ["the commit record 410", { status: 404 }, { status: 410 }],
]) test(`DL-0136: hf folder listing 404 and ${name} -> indeterminate (http_5xx), #370 scores INCONCLUSIVE`, async () => {
  const x = await readerCase("hf", (net) => { net[HTREE()] = tree; net[HCOMMITS()] = rec; });
  assert.equal(x.c.status, "http_5xx"); assert.equal(x.s.verdict, "INCONCLUSIVE");
  assert.match(hfD1Note(x).exists, /^INDETERMINATE:RECORD_HTTP_4(04|10) /);
});
for (const [name, rec, want] of [
  ["429", { status: 429 }, "http_429"], ["500", { status: 500 }, "http_5xx"], ["503", { status: 503 }, "http_5xx"],
  ["a timeout", { status: 200, body: "[]", delay_ms: 5000 }, "timeout"], ["cut mid-body", { status: 200, body: "[1,2,3,4,5,6]", cut_after: 3 }, "truncated"],
  ["a connection failure", { error: "ECONNRESET" }, "http_5xx"],
]) test(`DL-0136: hf folder listing 404 and the existence read itself ${name} -> unresolved ${want}, #370 scores INCONCLUSIVE`, async () => {
  const x = await readerCase("hf", (net) => { net[HTREE()] = { status: 404 }; net[HCOMMITS()] = rec; });
  assert.equal(x.c.status, want); assert.equal(x.s.verdict, "INCONCLUSIVE");
  assert.match(hfD1Note(x).exists, /^UNRESOLVED:/);
});
for (const [name, f] of [
  ["a record for another commit", () => { const c = JSON.parse(hfCommits()); c[0].id = "a".repeat(40); return c; }],
  ["a record dated after the capture's clock", () => { const c = JSON.parse(hfCommits()); c[0].date = "2027-01-07T00:00:00.001Z"; return c; }],
  ["a record that is not JSON", () => "x"], ["an empty record list", () => []],
]) test(`DL-0136: hf folder listing 404 and the existence read gives ${name} -> indeterminate (http_5xx)`, async () => {
  const x = await readerCase("hf", (net) => { net[HTREE()] = { status: 404 }; net[HCOMMITS()] = J(f()); });
  assert.equal(x.c.status, "http_5xx"); assert.equal(x.s.verdict, "INCONCLUSIVE");
  assert.match(hfD1Note(x).exists, /^INDETERMINATE:/);
});
test("DL-0136: a top-level file whose root listing answers 404 -> indeterminate (the root is the repository, not a folder inside it)", async () => {
  const { captureWith } = await import("./lib/host-loss-capture-readers.mjs");
  const l = { ...R("hf"), path: "d1.json" };
  const calls = [];
  const h = { lookup: async (u) => { calls.push(u); return u === READER_URLS.hfTree(l) ? { status: "http_404", chain: [], body: null, cause: "HTTP_404" } : { status: "ok", chain: [], body: B(hfCommits()), cause: null }; },
    cached: (k, fn) => fn(), now: () => Date.parse(CLOCK), proofKind: "git_hf_commit" };
  const c = await captureWith(l, h);
  assert.equal(c.status, "http_5xx"); assert.match(c.note.exists, /^NOT_READ/); assert.deepEqual(calls, [READER_URLS.hfTree(l)]);
});
test("DL-0136 (guard): the existence read is the proof's commit record, read once per capture (no extra request when another file needs its proof)", async () => {
  const x = await readerCase("hf", (net) => { net[HTREE()] = { status: 404 }; });
  const n = x.x.r.log.requests.filter((q) => q.url === HCOMMITS()).length;
  assert.equal(n, 1);
});
test("DL-0136 (guard) applies to Hugging Face only: a GitHub tree 404 (the repository or commit itself) stays indeterminate", async () => {
  const x = await readerCase("gh", (net) => { net[TREE()] = { status: 404 }; });
  assert.equal(x.c.status, "http_5xx"); assert.equal(x.s.verdict, "INCONCLUSIVE");
});

// ══ Antigravity AG-N1 (round 48 item 10A, OMN-FP-1797775500643-569e9cb2): the Hugging Face listing's next page is a
// Link header (RFC 8288). A rel value is one or more space-separated relation types, compared case-insensitively
// (RFC 8288 sections 2.1.1 and 3.3), so rel="prev next" names a next page. Only a whole "next" token counts. ══
const AG_N1_LINKS = [
  ['quoted "prev next" in the second link-value', '<https://huggingface.test/p1>; rel="prev", <https://huggingface.test/p2>; rel="prev next"', true],
  ['quoted "next prev"', '<https://huggingface.test/p2>; rel="next prev"', true],
  ["unquoted next", "<https://huggingface.test/p2>; rel=next", true],
  ['upper-case "NEXT" among other tokens', '<https://huggingface.test/p2>; rel="last NEXT"', true],
  ["next after another parameter", '<https://huggingface.test/p2>; title="a, b; c"; rel="next"', true],
  ['rel="nextish" (not the token next)', '<https://huggingface.test/p2>; rel="nextish"', false],
  ['rel="prev" alone', '<https://huggingface.test/p1>; rel="prev"', false],
  ['"next" only inside another parameter', '<https://huggingface.test/p2>; title="rel=next"; rel="prev"', false],
  ["no Link header", null, false],
];
for (const [name, link, paged] of AG_N1_LINKS) {
  test(`AG-N1: hf tree Link ${name} -> ${paged ? "a next page (INDEX_PAGED)" : "no next page"}`, async () => {
    const { readHfTree } = await import("./lib/host-loss-capture-readers.mjs");
    const r = readHfTree(B("[]"), link, "data/d1.json");
    if (paged) assert.deepEqual(r, { ok: false, cause: "INDETERMINATE:INDEX_PAGED" });
    else assert.equal(r.ok && r.present === false, true);
  });
  test(`AG-N1: capture with hf tree Link ${name}, the file not on this page -> ${paged ? "http_5xx, #370 scores INCONCLUSIVE" : "index_absent"}`, async () => {
    const x = await readerCase("hf", (net) => { net[HTREE()] = { status: 200, body: "[]", headers: link === null ? {} : { link } }; });
    if (paged) { assert.equal(x.c.status, "http_5xx"); assert.equal(x.s.verdict, "INCONCLUSIVE"); }
    else assert.equal(x.c.status, "index_absent");
  });
}

// Last: nothing in this process touched the global fetch.
test("no request left this process: the global fetch was never called", () => {
  assert.deepEqual(GLOBAL_FETCH_CALLS, []);
});
