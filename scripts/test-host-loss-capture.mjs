// Host loss capture step tests (round 46 item 8A). Hermetic: every host is a .test host, no socket is opened, and
// globalThis.fetch is replaced by a recorder that refuses (checked at the end: zero calls).
// Claude Duet (Anthropic, Claude), 19 Dec 2026; curator-prompted; initiated by xz.
// Run: node --test scripts/test-host-loss-capture.mjs
//      node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-host-loss-capture.mjs   (network blocked)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { canonicalJson, freezeRecord, instrumentSha256, scoreRun, checkCopy, sha256, Refused, VALUE_KEYS, INSTRUMENT_FILES } from "./lib/host-loss-core.mjs";
import { runCapture, httpTransport, checkOptions, encodePath, STATUSES, OPTION_RANGES, CAPTURE_FILES } from "./lib/host-loss-capture-core.mjs";
import { FIXTURES, ROWS, world, fixtureById, basePlan, fakeFetch, urlFor, proofBody, D1, CLOCK, FROZEN_AT, EXECUTED_AT } from "./lib/host-loss-capture-fake-network.mjs";
import { rehearse, runFixture, checkFixture, fixedEnv } from "./lib/host-loss-capture-rehearsal.mjs";

// Any use of the global fetch in this process is recorded and refused.
const GLOBAL_FETCH_CALLS = [];
globalThis.fetch = async (u) => { GLOBAL_FETCH_CALLS.push(String(u)); throw new Error("test: global fetch is never used"); };

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const INS = instrumentSha256();
const B = (s) => Buffer.from(s, "utf8");
const clone = (x) => JSON.parse(JSON.stringify(x));
const UNRESOLVED = ["http_5xx", "http_429", "timeout", "truncated"];

// ── helpers: build HLC-01's world with edits, capture it with a counting fake transport ──
function build({ ev, ef, ez, ep, net, testOnly } = {}) {
  const c = world(fixtureById("HLC-01"));
  if (testOnly) { c.values.test_only = true; c.files.test_only = true; }
  if (ev) ev(c.values);
  if (ef) ef(c.files);
  if (net) net(c.network);
  const values = B(canonicalJson(c.values)), files = B(canonicalJson(c.files));
  const fz = JSON.parse(freezeRecord({ valuesBytes: values, filesBytes: files, frozenAt: FROZEN_AT, instrument: INS, testOnly: !!testOnly }));
  if (ez) ez(fz);
  const freeze = B(canonicalJson(fz));
  const pl = basePlan(sha256(freeze));
  if (testOnly) pl.test_only = true;
  if (ep) ep(pl);
  return { c, inputs: { values, files, freeze, plan: B(canonicalJson(pl)) } };
}
const opts = (c, over = {}) => ({ ...c.options, clock: { kind: "fixed", at: CLOCK }, network: { kind: "fake", fixture: "HLC-01" }, ...over });
async function cap(b, { over = {}, env = fixedEnv(CLOCK), raw } = {}) {
  const ff = fakeFetch(b.c.network);
  const inputs = { ...b.inputs, ...(raw || {}) };
  try {
    const r = await runCapture(inputs, opts(b.c, over), httpTransport(ff.fn, "fake"), env);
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
  const b = build();
  const ff = fakeFetch(b.c.network);
  const r = await runCapture(b.inputs, { ...b.c.options, clock: { kind: "system" }, network: { kind: "real", confirmed: true } }, httpTransport(ff.fn, "real"), fixedEnv(CLOCK));
  assert.equal(r.log.network, "real");
  assert.ok(ff.calls.length > 0 && ff.calls.every((u) => new URL(u).hostname.endsWith(".test")));
});
test("fake network refuses any non-.test host in the plan or the frozen map (FAKE_NETWORK_REAL_HOST)", async () => {
  await refusedBeforeAnyRequest(build({ ep: (p) => { p.sources.gh.proof_url_template = "https://api.github.com/proof/{path}"; } }), "FAKE_NETWORK_REAL_HOST");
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
  ["the plan template (all null)", null, "NULL_VALUE", { raw: { plan: null }, tpl: true }],
  ["the wrong format", (p) => { p.format = "host-loss-capture-plan/2"; }, "WRONG_FORMAT"],
  ["an unknown key", (p) => { p.extra = 1; }, "UNKNOWN_KEY"],
  ["freeze_sha256 null", (p) => { p.freeze_sha256 = null; }, "NULL_VALUE"],
  ["freeze_sha256 missing", (p) => { delete p.freeze_sha256; }, "MISSING_VALUE"],
  ["freeze_sha256 of another freeze", (p) => { p.freeze_sha256 = sha256(B("another freeze")); }, "PLAN_NOT_BOUND"],
  ["sources null", (p) => { p.sources = null; }, "NULL_VALUE"],
  ["sources a list", (p) => { p.sources = []; }, "WRONG_TYPE"],
  ["an eligible source missing", (p) => { delete p.sources.ia; }, "MISSING_VALUE"],
  ["a source that is not eligible", (p) => { p.sources.mirror = clone(p.sources.gh); }, "UNKNOWN_KEY"],
  ["a source entry null", (p) => { p.sources.hf = null; }, "NULL_VALUE"],
  ["a source entry with an unknown key", (p) => { p.sources.hf.note = "x"; }, "UNKNOWN_KEY"],
  ["content template null", (p) => { p.sources.gh.content_url_template = null; }, "NULL_VALUE"],
  ["content template missing", (p) => { delete p.sources.gh.content_url_template; }, "MISSING_VALUE"],
  ["content template empty", (p) => { p.sources.gh.content_url_template = ""; }, "WRONG_TYPE"],
  ["content template over http", (p) => { p.sources.gh.content_url_template = "http://raw.github.example.test/{path}"; }, "BAD_TEMPLATE"],
  ["content template without {path}", (p) => { p.sources.gh.content_url_template = "https://raw.github.example.test/x"; }, "BAD_TEMPLATE"],
  ["content template with {path} twice", (p) => { p.sources.gh.content_url_template = "https://raw.github.example.test/{path}/{path}"; }, "BAD_TEMPLATE"],
  ["content template with a port", (p) => { p.sources.gh.content_url_template = "https://raw.github.example.test:8443/{path}"; }, "BAD_TEMPLATE"],
  ["content template with {path} in the host", (p) => { p.sources.gh.content_url_template = "https://{path}.example.test/x"; }, "BAD_TEMPLATE"],
  ["content template on a host the frozen map lacks", (p) => { p.sources.gh.content_url_template = "https://cdn.unmapped.example.test/{path}"; }, "PLAN_HOST_UNMAPPED"],
  ["proof template of the wrong type", (p) => { p.sources.gh.proof_url_template = 7; }, "WRONG_TYPE"],
  ["index null", (p) => { p.sources.ia.index = null; }, "NULL_VALUE"],
  ["index of an unknown mode", (p) => { p.sources.ia.index = { mode: "sitemap" }; }, "WRONG_TYPE"],
  ["index none with a template", (p) => { p.sources.gh.index = { mode: "none", url_template: "https://x.test/{path}" }; }, "UNKNOWN_KEY"],
  ["index present-json/1 without a template", (p) => { p.sources.ia.index = { mode: "present-json/1" }; }, "WRONG_TYPE"],
  ["index template null", (p) => { p.sources.ia.index.url_template = null; }, "NULL_VALUE"],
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

// ── the CLIs end to end: #363 freeze -> capture (fake network) -> #363 score, every fixture, twice ──
const node = (args) => spawnSync(process.execPath, [...process.execArgv.filter((a) => !a.startsWith("--test")), ...args], { cwd: ROOT, encoding: "utf8" });
function cliChain(fx, dir) {
  const c = world(fx);
  writeFileSync(join(dir, "values.json"), canonicalJson(c.values));
  writeFileSync(join(dir, "files.json"), canonicalJson(c.files));
  const fz = node(["scripts/host-loss-001.mjs", "freeze", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--frozen-at", FROZEN_AT, "--out", join(dir, "freeze.json")]);
  assert.equal(fz.status, 0, fz.stderr);
  writeFileSync(join(dir, "plan.json"), canonicalJson(basePlan(sha256(readFileSync(join(dir, "freeze.json"))))));
  const o = c.options;
  const cp = node(["scripts/host-loss-capture.mjs", "capture", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"),
    "--plan", join(dir, "plan.json"), "--out", join(dir, "capture.json"), "--log", join(dir, "capture-log.json"), "--network", `fake:${fx.id}`, "--clock", `fixed:${CLOCK}`,
    "--timeout-ms", String(o.timeout_ms), "--retries", String(o.retries), "--min-interval-ms", String(o.min_interval_ms), "--max-hops", String(o.max_hops), "--max-bytes", String(o.max_bytes)]);
  assert.equal(cp.status, 0, cp.stderr);
  const sc = node(["scripts/host-loss-001.mjs", "score", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"),
    "--capture", join(dir, "capture.json"), "--executed-at", EXECUTED_AT, "--attempt", "1"]);
  assert.equal(sc.status, 0, sc.stderr);
  return { receipt: JSON.parse(sc.stdout), capture: readFileSync(join(dir, "capture.json")), log: readFileSync(join(dir, "capture-log.json")), receiptText: sc.stdout };
}
for (const fx of FIXTURES) {
  test(`CLI ${fx.id}: #363 freeze -> capture --network fake:${fx.id} -> #363 score gives ${fx.verdict}, twice byte-identical`, () => {
    const a = cliChain(fx, mkdtempSync(join(tmpdir(), "hlc-a-"))), b = cliChain(fx, mkdtempSync(join(tmpdir(), "hlc-b-")));
    assert.equal(a.receipt.verdict, fx.verdict);
    assert.ok(a.capture.equals(b.capture)); assert.ok(a.log.equals(b.log)); assert.equal(a.receiptText, b.receiptText);
  });
}
test("CLI: the same capture in process and by the CLI is byte-identical", async () => {
  const fx = fixtureById("HLC-22");
  const r = await runFixture(fx, INS);
  const a = cliChain(fx, mkdtempSync(join(tmpdir(), "hlc-c-")));
  assert.ok(a.capture.equals(r.cap.captureBytes));
});
test("CLI: never overwrites an existing capture or log (CAPTURE_EXISTS), and the old bytes stay", () => {
  const dir = mkdtempSync(join(tmpdir(), "hlc-o-"));
  const first = cliChain(fixtureById("HLC-01"), dir);
  for (const target of ["capture.json", "capture-log.json"]) {
    const args = ["scripts/host-loss-capture.mjs", "capture", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"),
      "--plan", join(dir, "plan.json"), "--out", join(dir, target === "capture.json" ? "capture.json" : "new.json"), "--log", join(dir, target === "capture-log.json" ? "capture-log.json" : "new-log.json"),
      "--network", "fake:HLC-02", "--clock", `fixed:${CLOCK}`, "--timeout-ms", "100", "--retries", "0", "--min-interval-ms", "0", "--max-hops", "3", "--max-bytes", "4096"];
    const r = node(args);
    assert.equal(r.status, 2); assert.match(r.stderr, /CAPTURE_EXISTS/);
  }
  assert.ok(readFileSync(join(dir, "capture.json")).equals(first.capture));
  assert.ok(!existsSync(join(dir, "new.json")) && !existsSync(join(dir, "new-log.json")));
});
test("CLI: every capture flag is required (no default)", () => {
  const full = ["--values", "v", "--files", "f", "--freeze", "z", "--plan", "p", "--out", "o", "--log", "l", "--network", "fake:HLC-01", "--clock", `fixed:${CLOCK}`,
    "--timeout-ms", "1", "--retries", "0", "--min-interval-ms", "0", "--max-hops", "0", "--max-bytes", "1"];
  for (let i = 0; i < full.length; i += 2) {
    const r = node(["scripts/host-loss-capture.mjs", "capture", ...full.slice(0, i), ...full.slice(i + 2)]);
    assert.equal(r.status, 2, full[i]); assert.match(r.stderr, /MISSING_VALUE/, full[i]);
  }
});
test("CLI: bad flag values are refused (negative, decimal, unknown network, unknown fixture, bad clock, same out and log)", () => {
  const dir = mkdtempSync(join(tmpdir(), "hlc-f-"));
  const base = (over) => {
    const m = { values: "v", files: "f", freeze: "z", plan: "p", out: join(dir, "o"), log: join(dir, "l"), network: "fake:HLC-01", clock: `fixed:${CLOCK}`, "timeout-ms": "1", retries: "0", "min-interval-ms": "0", "max-hops": "0", "max-bytes": "1", ...over };
    return ["scripts/host-loss-capture.mjs", "capture", ...Object.entries(m).flatMap(([k, v]) => [`--${k}`, v])];
  };
  for (const [over, code] of [[{ retries: "-1" }, "WRONG_TYPE"], [{ "timeout-ms": "1.5" }, "WRONG_TYPE"], [{ "max-hops": "x" }, "WRONG_TYPE"], [{ network: "tor" }, "WRONG_TYPE"],
    [{ network: "fake:HLC-99" }, "BAD_ARGUMENT"], [{ clock: "fixed:soon" }, "WRONG_TYPE"], [{ clock: "now" }, "WRONG_TYPE"], [{ log: join(dir, "o") }, "BAD_ARGUMENT"],
    [{ network: "real" }, "REAL_NETWORK_NOT_CONFIRMED"], [{ "confirm-real-network": "yes" }, "BAD_ARGUMENT"], [{ values: join(dir, "absent.json") }, "MISSING_INPUT"]]) {
    const r = node(base(over));
    assert.equal(r.status, 2, JSON.stringify(over)); assert.match(r.stderr, new RegExp(code), `${JSON.stringify(over)}: ${r.stderr}`);
  }
});
test("CLI: --network real with a test_only freeze is refused before any request (and this suite opens no socket)", () => {
  const dir = mkdtempSync(join(tmpdir(), "hlc-r-"));
  const b = build({ testOnly: true });
  for (const k of ["values", "files", "freeze", "plan"]) writeFileSync(join(dir, `${k}.json`), b.inputs[k]);
  const r = node(["scripts/host-loss-capture.mjs", "capture", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"), "--plan", join(dir, "plan.json"),
    "--out", join(dir, "c.json"), "--log", join(dir, "l.json"), "--network", "real", "--confirm-real-network", "yes", "--clock", "system",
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
test("CLI instrument: names exactly the capture step's two files", () => {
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

// Last: nothing in this process touched the global fetch.
test("no request left this process: the global fetch was never called", () => {
  assert.deepEqual(GLOBAL_FETCH_CALLS, []);
});
