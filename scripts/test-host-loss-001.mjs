// Host loss instrument tests (round 45 item 9A). Hermetic: no network, no key, no clock in any assertion.
// Claude chat (Anthropic, Claude Opus 5.5), 18 Dec 2026; curator-prompted; initiated by xz.
// Run: node --test scripts/test-host-loss-001.mjs   (also passes under --import ./scripts/lib/register-mem-blob.mjs)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { scoreRun, checkValues, parseStrictJson, canonicalJson, instrumentSha256, Refused, VALUE_KEYS, SERIALIZERS, sha256, INSTRUMENT_FILES, freezeRecord } from "./lib/host-loss-core.mjs";
import { SCENARIOS, buildScenario, check, rehearse, REQUIRED_BRANCHES, TEST_SERIALIZERS } from "./lib/host-loss-fake-network.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const INS = instrumentSha256();
const run = (edit) => {
  const { inputs, meta } = buildScenario({ edit }, INS);
  return scoreRun(inputs, meta, { instrument: INS, serializers: TEST_SERIALIZERS });
};
const refusedCode = (fn) => {
  try { fn(); } catch (e) { if (e instanceof Refused) return e.code; throw e; }
  return null;
};

// ── (f) the fake network: one test per scenario, each with its one expected verdict ──
for (const s of SCENARIOS) {
  test(`${s.id} ${s.title} -> ${s.expect.verdict}`, () => {
    const { inputs, meta } = buildScenario(s, INS);
    const r = scoreRun(inputs, meta, { instrument: INS, serializers: TEST_SERIALIZERS });
    assert.deepEqual(check(s, r), []);
  });
}
test("rehearsal reaches every required branch of the first-fit order", () => {
  const r = rehearse(INS);
  assert.deepEqual(r.missing, []);
  for (const b of REQUIRED_BRANCHES) assert.ok(r.reached.includes(b), b);
});
test("rehearsal: two runs are byte-identical (same rehearsal hash)", () => {
  assert.equal(rehearse(INS).hash, rehearse(INS).hash);
});
test("scenario ids are unique and each names one expected verdict", () => {
  assert.equal(new Set(SCENARIOS.map((s) => s.id)).size, SCENARIOS.length);
  for (const s of SCENARIOS) assert.ok(["PASS", "FAIL", "INCONCLUSIVE"].includes(s.expect.verdict), s.id);
});

// ── (a) values template: every Field 9 value present and null; the real path refuses ──
const TEMPLATE = join(ROOT, "research/open-work/host-loss-001/values-template.json");
test("values template: every Field 9 value is present and null, nothing else", () => {
  const v = parseStrictJson(readFileSync(TEMPLATE), "template");
  assert.deepEqual(Object.keys(v).filter((k) => k !== "format").sort(), [...VALUE_KEYS].sort());
  for (const k of VALUE_KEYS) assert.equal(v[k], null, k);
  const errs = checkValues(v);
  assert.equal(errs.filter((e) => e.code === "NULL_VALUE").length, VALUE_KEYS.length);
});
test("real path refuses the template (NULL_VALUE) before reading anything else", () => {
  const { inputs } = buildScenario({ edit() {} }, INS);
  const code = refusedCode(() => scoreRun({ ...inputs, values: readFileSync(TEMPLATE) }, { executed_at: "2027-01-10T00:00:00Z", attempt: 1, real_path: true }, { instrument: INS }));
  assert.equal(code, "NULL_VALUE");
});
for (const k of VALUE_KEYS) {
  test(`template with only ${k} null is still refused`, () => {
    assert.equal(refusedCode(() => run((c) => { c.values[k] = null; })), "NULL_VALUE");
  });
}

// ── (f2) malformed-input sweep: values (each refused) ──
const WRONG = { slice: "s", file_classes: "data", census: "all", eligible_sources: "gh", row_rule: 7, groups: [], origin_redirect_map: "map", pin_policy: true, byte_rule: [], proof_per_source: "x", floor: 1, owners: "o", r1: "1", r2: "1", cutoffs: [], capture_owner: "c", capture_permission_builder_family: "yes", capture_permission_runner_family: "no" };
const EMPTY = { slice: {}, file_classes: [], census: {}, eligible_sources: [], row_rule: "", groups: {}, origin_redirect_map: {}, pin_policy: "", byte_rule: {}, proof_per_source: {}, floor: {}, owners: {}, r1: 0, r2: 0, cutoffs: {}, capture_owner: {}, capture_permission_builder_family: "", capture_permission_runner_family: "" };
test("the malformed sweep has a wrong and an empty case for every Field 9 value", () => {
  for (const k of VALUE_KEYS) { assert.ok(Object.hasOwn(WRONG, k), `WRONG.${k}`); assert.ok(Object.hasOwn(EMPTY, k), `EMPTY.${k}`); }
});
for (const k of VALUE_KEYS) {
  test(`values.${k} missing -> refused MISSING_VALUE`, () => assert.equal(refusedCode(() => run((c) => { delete c.values[k]; })), "MISSING_VALUE"));
  test(`values.${k} empty -> refused`, () => assert.ok(refusedCode(() => run((c) => { c.values[k] = EMPTY[k]; }))));
  test(`values.${k} wrong type -> refused`, () => assert.ok(refusedCode(() => run((c) => { c.values[k] = WRONG[k]; }))));
}
const RANGE = [
  ["floor p = 0 (would make PASS certain)", (c) => { c.values.floor = { p: 0, q: 1 }; }],
  ["floor p > q", (c) => { c.values.floor = { p: 3, q: 2 }; }],
  ["floor q = 0", (c) => { c.values.floor = { p: 1, q: 0 }; }],
  ["floor p negative", (c) => { c.values.floor = { p: -1, q: 2 }; }],
  ["floor p fractional", (c) => { c.values.floor = { p: 0.5, q: 1 }; }],
  ["floor extra field", (c) => { c.values.floor = { p: 1, q: 1, r: 1 }; }],
  ["r1 = 0", (c) => { c.values.r1 = 0; }], ["r1 negative", (c) => { c.values.r1 = -1; }], ["r1 fractional", (c) => { c.values.r1 = 1.5; }],
  ["r2 = 0", (c) => { c.values.r2 = 0; }], ["r2 fractional", (c) => { c.values.r2 = 2.5; }],
  ["census cap 0", (c) => { c.values.census = { mode: "capped_sample", cap: 0, seed: "s" }; }],
  ["census cap fractional", (c) => { c.values.census = { mode: "capped_sample", cap: 1.5, seed: "s" }; }],
  ["census seed empty", (c) => { c.values.census = { mode: "capped_sample", cap: 1, seed: "" }; }],
  ["census unknown mode", (c) => { c.values.census = { mode: "half" }; }],
  ["file class outside code|data|worksheets", (c) => { c.values.file_classes = ["data", "images"]; }],
  ["file class repeated", (c) => { c.values.file_classes = ["data", "data", "worksheets"]; }],
  ["eligible source repeated", (c) => { c.values.eligible_sources = ["gh", "gh", "hf", "ia"]; }],
  ["proof kind unknown", (c) => { c.values.proof_per_source.ia = "screenshot"; }],
  ["proof missing for an eligible source", (c) => { delete c.values.proof_per_source.ia; }],
  ["proof for a source that is not eligible", (c) => { c.values.proof_per_source.extra = "archive_capture"; }],
  ["byte rule missing for a class", (c) => { delete c.values.byte_rule.data; }],
  ["byte rule for a class not chosen", (c) => { c.values.byte_rule.code = { mode: "static_raw" }; }],
  ["byte rule serializer unknown", (c) => { c.values.byte_rule.data = { mode: "serializer", name: "yaml", version: "9" }; }],
  ["byte rule serializer without version", (c) => { c.values.byte_rule.data = { mode: "serializer", name: "json-sorted-keys" }; }],
  ["map host not a host name", (c) => { c.values.origin_redirect_map.hosts["Not A Host"] = "engine"; }],
  ["map host with empty group", (c) => { c.values.origin_redirect_map.hosts["x.example.test"] = ""; }],
  ["map vercel host unmapped", (c) => { c.values.origin_redirect_map.vercel_hosts.push("ghost.example.test"); }],
  ["map one_group but two groups", (c) => { c.values.origin_redirect_map.vercel_github = "one_group"; }],
  ["map two_groups but shared group", (c) => { c.values.origin_redirect_map.hosts["github.example.test"] = "engine"; }],
  ["map unknown vercel_github option", (c) => { c.values.origin_redirect_map.vercel_github = "maybe"; }],
  ["group entry not an object", (c) => { c.values.groups.per_file.d1 = "engine"; }],
  ["group entry hosting not a list", (c) => { c.values.groups.per_file.d1.hosting = "engine"; }],
  ["group entry canonical empty", (c) => { c.values.groups.per_file.d1.canonical = ""; }],
  ["grouping evidence unknown", (c) => { c.values.groups.grouping_evidence = "vibes"; }],
  ["slice kind unknown", (c) => { c.values.slice.kind = "open_study"; }],
  ["owners operator as a bare name (no family)", (c) => { c.values.owners.operator = "TEST-ONLY operator"; }],
  ["owners builder as a bare name (no family)", (c) => { c.values.owners.builder = "TEST-ONLY builder"; }],
  ["owners builder family missing", (c) => { delete c.values.owners.builder.family; }],
  ["owners builder family empty", (c) => { c.values.owners.builder.family = ""; }],
  ["owners operator family wrong type", (c) => { c.values.owners.operator.family = 7; }],
  ["owners operator name empty", (c) => { c.values.owners.operator.name = ""; }],
  ["owners operator extra field", (c) => { c.values.owners.operator.role = "runner"; }],
  ["owners extra owner", (c) => { c.values.owners.capturer = { name: "x", family: "y" }; }],
  ["capture owner family missing", (c) => { delete c.values.capture_owner.family; }],
  ["unknown top-level value", (c) => { c.values.tolerance = 1; }],
  ["format wrong", (c) => { c.values.format = "host-loss-values/2"; }],
  ["test_only false", (c) => { c.values.test_only = false; }],
  ...["freeze", "alternate_capture", "capture_cutoff", "retry_cutoff", "final_deadline"].flatMap((k) => [
    [`cutoff ${k} not UTC (date only)`, (c) => { c.values.cutoffs[k] = "2027-01-05"; }],
    [`cutoff ${k} with an offset`, (c) => { c.values.cutoffs[k] = "2027-01-05T00:00:00+01:00"; }],
    [`cutoff ${k} impossible date`, (c) => { c.values.cutoffs[k] = "2027-02-30T00:00:00Z"; }],
    [`cutoff ${k} missing`, (c) => { delete c.values.cutoffs[k]; }],
  ]),
  ["cutoffs freeze not before alternate capture", (c) => { c.values.cutoffs.alternate_capture = c.values.cutoffs.freeze; }],
  ["cutoffs alternate capture after capture cutoff", (c) => { c.values.cutoffs.alternate_capture = "2027-01-09T00:00:00Z"; }],
  ["cutoffs capture cutoff not before retry", (c) => { c.values.cutoffs.retry_cutoff = c.values.cutoffs.capture_cutoff; }],
  ["cutoffs retry not before final", (c) => { c.values.cutoffs.final_deadline = c.values.cutoffs.retry_cutoff; }],
  ["cutoffs unknown key", (c) => { c.values.cutoffs.soft = "2027-01-05T00:00:00Z"; }],
];
for (const [name, edit] of RANGE) test(`values: ${name} -> refused`, () => assert.ok(refusedCode(() => run(edit))));

// ── (f2) file-list rows and pins (each sent to INCONCLUSIVE as Field 6 says) ──
const FILE_FIELDS = { file_id: [123, ""], path: [123, ""], class: [7, ""], private: ["no", null], sealed: [0, null] };
for (const [f, [wrong, empty]] of Object.entries(FILE_FIELDS)) {
  test(`file row ${f} missing -> INCONCLUSIVE INCOMPLETE_ROW`, () => { const r = run((c) => { delete c.files.files[1][f]; }); assert.equal(r.verdict, "INCONCLUSIVE"); assert.ok(r.reasons.some((x) => x.code === "INCOMPLETE_ROW")); });
  test(`file row ${f} null -> INCONCLUSIVE`, () => { const r = run((c) => { c.files.files[1][f] = null; }); assert.equal(r.verdict, "INCONCLUSIVE"); });
  test(`file row ${f} empty -> INCONCLUSIVE`, () => { const r = run((c) => { c.files.files[1][f] = empty; }); assert.equal(r.verdict, "INCONCLUSIVE"); });
  test(`file row ${f} wrong type -> INCONCLUSIVE`, () => { const r = run((c) => { c.files.files[1][f] = wrong; }); assert.equal(r.verdict, "INCONCLUSIVE"); });
}
test("file row unknown field -> INCONCLUSIVE INCOMPLETE_ROW", () => { const r = run((c) => { c.files.files[1].extra = 1; }); assert.equal(r.reasons[0].code, "INCOMPLETE_ROW"); });
test("file row not an object -> INCONCLUSIVE INCOMPLETE_ROW", () => { const r = run((c) => { c.files.files[1] = "d1"; }); assert.equal(r.verdict, "INCONCLUSIVE"); assert.ok(r.reasons.some((x) => x.code === "INCOMPLETE_ROW")); });
test("file list files not a list -> INCONCLUSIVE", () => { const r = run((c) => { c.files.files = {}; }); assert.equal(r.verdict, "INCONCLUSIVE"); });
test("file list unknown field -> INCONCLUSIVE", () => { const r = run((c) => { c.files.note = "x"; }); assert.equal(r.verdict, "INCONCLUSIVE"); });
const PINS = { "missing (null)": null, "empty string": "", "wrong length": "ab".repeat(31), "upper case": "AB".repeat(32), "not hex": "zz".repeat(32), "number": 12345, "object": { sha256: "x" } };
for (const field of ["published_pin_sha256", "m1_original_sha256"]) for (const [name, val] of Object.entries(PINS)) {
  if (field === "m1_original_sha256" && val === null) continue; // a null M1 hash is allowed under pre_published_only
  test(`pin ${field} ${name} -> INCONCLUSIVE INVALID_PIN`, () => {
    const r = run((c) => { c.files.files[1][field] = val; });
    assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "INVALID_PIN");
  });
}
test("pin m1_original_sha256 null under pre_published_only with a published pin -> scored (no mismatch check possible)", () => {
  assert.equal(run((c) => { c.files.files[1].m1_original_sha256 = null; }).verdict, "PASS");
});

// ── (f2) groups (per-file entries pointing outside the map -> AMBIGUOUS_GROUP) ──
test("group entry hosting names an unmapped group -> INCONCLUSIVE AMBIGUOUS_GROUP", () => { const r = run((c) => { c.values.groups.per_file.w1.hosting = ["engine", "nowhere"]; }); assert.equal(r.reasons[0].code, "AMBIGUOUS_GROUP"); });
test("group entry hosting repeats a group (each-hosting rule) -> INCONCLUSIVE DUPLICATE_ROW", () => {
  const r = run((c) => { c.values.row_rule = "each_hosting_group_per_file"; c.values.groups.per_file.w1.hosting = ["engine", "engine"]; });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.ok(r.reasons.some((x) => x.code === "DUPLICATE_ROW"));
});

// ── (f2) capture record (each sent to INCONCLUSIVE) ──
const CAP_TOP = { freeze_sha256: [123, ""], captured_at: [20270107, ""], capturer: ["TEST-ONLY capturer", {}], copies: [{}, null] };
for (const [f, [wrong, empty]] of Object.entries(CAP_TOP)) {
  test(`capture ${f} missing -> INCONCLUSIVE`, () => assert.equal(run((c) => { c.captureEdit = (cap) => { delete cap[f]; }; }).verdict, "INCONCLUSIVE"));
  test(`capture ${f} null -> INCONCLUSIVE`, () => assert.equal(run((c) => { c.captureEdit = (cap) => { cap[f] = null; }; }).verdict, "INCONCLUSIVE"));
  test(`capture ${f} empty -> INCONCLUSIVE`, () => assert.equal(run((c) => { c.captureEdit = (cap) => { cap[f] = empty; }; }).verdict, "INCONCLUSIVE"));
  test(`capture ${f} wrong type -> INCONCLUSIVE`, () => assert.equal(run((c) => { c.captureEdit = (cap) => { cap[f] = wrong; }; }).verdict, "INCONCLUSIVE"));
}
test("capture copies empty list -> INCONCLUSIVE (missing required capture)", () => {
  const r = run((c) => { c.captureEdit = (cap) => { cap.copies = []; }; });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.ok(r.rows.every((x) => x.unresolved.some((u) => u.why === "MISSING_REQUIRED_CAPTURE")));
});
test("capture format wrong -> INCONCLUSIVE MALFORMED_CAPTURE", () => assert.equal(run((c) => { c.captureEdit = (cap) => { cap.format = "x"; }; }).reasons[0].code, "MALFORMED_CAPTURE"));
test("capture unknown field -> INCONCLUSIVE MALFORMED_CAPTURE", () => assert.equal(run((c) => { c.captureEdit = (cap) => { cap.note = "x"; }; }).reasons[0].code, "MALFORMED_CAPTURE"));
test("capture dated after the capture cutoff -> INCONCLUSIVE CAPTURE_OUTSIDE_WINDOW", () => assert.equal(run((c) => { c.capturedAt = "2027-01-09T00:00:00Z"; }).reasons[0].code, "CAPTURE_OUTSIDE_WINDOW"));
test("capture dated before the alternate-capture start -> INCONCLUSIVE CAPTURE_OUTSIDE_WINDOW", () => assert.ok(run((c) => { c.capturedAt = "2027-01-05T12:00:00Z"; }).reasons.some((x) => x.code === "CAPTURE_OUTSIDE_WINDOW")));
const COPY_FIELDS = { file_id: [5, ""], source_id: [5, ""], url: [5, ""], redirect_chain: ["https://a.example.test/", {}], status: [200, ""], proof: ["yes", {}], body_b64: [5, "!!!"], body_sha256: [5, ""] };
for (const [f, [wrong, empty]] of Object.entries(COPY_FIELDS)) {
  const ok = (r) => { assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "MALFORMED_CAPTURE"); };
  test(`capture copy ${f} missing -> INCONCLUSIVE MALFORMED_CAPTURE`, () => ok(run((c) => { c.captureEdit = (cap) => { delete cap.copies[1][f]; }; })));
  if (!["proof", "body_sha256"].includes(f)) test(`capture copy ${f} null -> INCONCLUSIVE MALFORMED_CAPTURE`, () => ok(run((c) => { c.captureEdit = (cap) => { cap.copies[1][f] = null; }; })));
  test(`capture copy ${f} empty -> INCONCLUSIVE MALFORMED_CAPTURE`, () => ok(run((c) => { c.captureEdit = (cap) => { cap.copies[1][f] = empty; }; })));
  test(`capture copy ${f} wrong type -> INCONCLUSIVE MALFORMED_CAPTURE`, () => ok(run((c) => { c.captureEdit = (cap) => { cap.copies[1][f] = wrong; }; })));
}
test("capture copy body_sha256 that does not match its body -> INCONCLUSIVE MALFORMED_CAPTURE (recomputed, never trusted)", () =>
  assert.equal(run((c) => { c.captureEdit = (cap) => { cap.copies[1].body_sha256 = sha256("lie"); }; }).reasons[0].code, "MALFORMED_CAPTURE"));
test("capture copy with a body but a negative status -> INCONCLUSIVE MALFORMED_CAPTURE", () =>
  assert.equal(run((c) => { c.captureEdit = (cap) => { cap.copies[1].status = "http_404"; }; }).reasons[0].code, "MALFORMED_CAPTURE"));
test("capture copy proof dated after the capture cutoff -> that copy is unproven (ignored)", () => {
  const r = run((c) => { for (const l of c.lookups) if (l.file_id === "d1" && l.source_id !== "origin") l.proof = { ...l.proof, date: "2027-01-08T00:00:01Z" }; });
  assert.equal(r.rows.find((x) => x.file_id === "d1").excluded.unproven, 3);
});
test("capture copy proof of the wrong kind for its source -> unproven", () => {
  const r = run((c) => { for (const l of c.lookups) if (l.file_id === "d1" && l.source_id === "ia") l.proof = { kind: "git_hf_commit", date: "2027-01-04T00:00:00Z" }; });
  assert.equal(r.rows.find((x) => x.file_id === "d1").excluded.unproven, 1);
});
test("capture copy redirect chain too long -> INCONCLUSIVE MALFORMED_CAPTURE", () =>
  assert.equal(run((c) => { c.captureEdit = (cap) => { cap.copies[1].redirect_chain = Array(11).fill("https://hf.example.test/x"); }; }).reasons[0].code, "MALFORMED_CAPTURE"));

// ── freeze record ──
for (const f of ["frozen_at", "values_sha256", "file_list_sha256", "instrument_sha256", "format"]) {
  test(`freeze ${f} missing -> INCONCLUSIVE`, () => {
    const { inputs, meta } = buildScenario({ edit() {} }, INS);
    const fz = parseStrictJson(inputs.freeze, "freeze"); delete fz[f];
    const r = scoreRun({ ...inputs, freeze: canonicalJson(fz) }, meta, { instrument: INS });
    assert.equal(r.verdict, "INCONCLUSIVE");
  });
}
test("freeze after the freeze cutoff -> INCONCLUSIVE TIME_ORDER", () => {
  const { inputs, meta } = buildScenario({ edit() {} }, INS);
  const fz = parseStrictJson(inputs.freeze, "freeze"); fz.frozen_at = "2027-01-05T00:00:01Z";
  const fzBytes = canonicalJson(fz);
  const cap = parseStrictJson(inputs.capture, "capture"); cap.freeze_sha256 = sha256(fzBytes);
  const r = scoreRun({ ...inputs, freeze: fzBytes, capture: canonicalJson(cap) }, meta, { instrument: INS });
  assert.ok(r.reasons.some((x) => x.code === "TIME_ORDER"));
});

// ── run meta and the instrument pin (refused) ──
const META = [
  ["executed_at missing", { attempt: 1, real_path: false }], ["executed_at null", { executed_at: null, attempt: 1, real_path: false }],
  ["executed_at not UTC", { executed_at: "2027-01-10", attempt: 1, real_path: false }], ["attempt 0", { executed_at: "2027-01-10T00:00:00Z", attempt: 0, real_path: false }],
  ["attempt 3", { executed_at: "2027-01-10T00:00:00Z", attempt: 3, real_path: false }], ["attempt fractional", { executed_at: "2027-01-10T00:00:00Z", attempt: 1.5, real_path: false }],
  ["attempt as text", { executed_at: "2027-01-10T00:00:00Z", attempt: "1", real_path: false }], ["real_path missing", { executed_at: "2027-01-10T00:00:00Z", attempt: 1 }],
  ["unknown meta field", { executed_at: "2027-01-10T00:00:00Z", attempt: 1, real_path: false, fast: true }],
];
for (const [name, meta] of META) test(`run meta ${name} -> refused`, () => {
  const { inputs } = buildScenario({ edit() {} }, INS);
  assert.ok(refusedCode(() => scoreRun(inputs, meta, { instrument: INS })));
});
test("running instrument sha256 missing -> refused", () => {
  const { inputs, meta } = buildScenario({ edit() {} }, INS);
  assert.equal(refusedCode(() => scoreRun(inputs, meta, {})), "MISSING_VALUE");
});
for (const k of ["values", "files", "freeze", "capture"]) test(`input ${k} missing -> refused MISSING_INPUT`, () => {
  const { inputs, meta } = buildScenario({ edit() {} }, INS);
  assert.equal(refusedCode(() => scoreRun({ ...inputs, [k]: undefined }, meta, { instrument: INS })), "MISSING_INPUT");
});

// ── V8: duplicate keys at any depth, malformed JSON (refused) ──
for (const k of ["values", "files", "freeze", "capture"]) {
  test(`${k} with a duplicate key at depth -> refused DUPLICATE_KEY`, () => {
    const { inputs, meta } = buildScenario({ edit() {} }, INS);
    const text = Buffer.from(inputs[k]).toString("utf8").replace(/"format": /, '"format": "x",\n  "format": ');
    assert.equal(refusedCode(() => scoreRun({ ...inputs, [k]: text }, meta, { instrument: INS })), "DUPLICATE_KEY");
  });
  test(`${k} that is not JSON -> refused MALFORMED_JSON`, () => {
    const { inputs, meta } = buildScenario({ edit() {} }, INS);
    assert.equal(refusedCode(() => scoreRun({ ...inputs, [k]: Buffer.from(inputs[k]).toString("utf8") + "}" }, meta, { instrument: INS })), "MALFORMED_JSON");
  });
}
test("strict parser: nested duplicate key, __proto__, BOM, bad UTF-8 are all refused", () => {
  assert.equal(refusedCode(() => parseStrictJson('{"a":{"b":1,"b":2}}', "x")), "DUPLICATE_KEY");
  assert.equal(refusedCode(() => parseStrictJson('{"__proto__":{}}', "x")), "MALFORMED_JSON");
  assert.equal(refusedCode(() => parseStrictJson("\ufeff{}", "x")), "MALFORMED_JSON");
  assert.equal(refusedCode(() => parseStrictJson(Buffer.from([0x7b, 0xff, 0x7d]), "x")), "MALFORMED_JSON");
  assert.deepEqual(parseStrictJson('{"a":[1,-2.5e3,"\\u00e9",true,null]}', "x"), { a: [1, -2500, "é", true, null] });
});

// ── V4 and the no-network rule ──
test("real path refuses a TEST-ONLY serializer name (UNKNOWN_SERIALIZER)", () => {
  const { inputs } = buildScenario({ edit(c) { c.values.byte_rule.data = { mode: "serializer", name: "explode", version: "1" }; } }, INS);
  assert.equal(refusedCode(() => scoreRun(inputs, { executed_at: "2027-01-10T00:00:00Z", attempt: 1, real_path: true }, { instrument: INS })), "UNKNOWN_SERIALIZER");
  assert.ok(!Object.hasOwn(SERIALIZERS, "explode@1"));
});
test("the instrument imports nothing that can reach a network, and calls no fetch", () => {
  for (const p of INSTRUMENT_FILES) {
    const src = readFileSync(join(ROOT, p), "utf8");
    const imports = [...src.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
    for (const i of imports) assert.ok(["node:crypto", "node:fs", "node:url", "node:path", "./lib/host-loss-core.mjs"].includes(i), `${p} imports ${i}`);
    assert.ok(!/\bfetch\s*\(|node:https?|node:net|node:dns|child_process/.test(src), `${p} has a network or process call`);
  }
});
test("the instrument manifest names exactly the scorer and its CLI, with their sha256", () => {
  const lines = INS.manifest.trim().split("\n");
  assert.equal(lines.length, 2);
  for (const [n, p] of INSTRUMENT_FILES.entries()) assert.equal(lines[n], `${sha256(readFileSync(join(ROOT, p)))}  ${p}`);
});

// ── V6: the receipt shows each cell's verdict and what it maps to ──
test("receipt rows carry outcome, removed group, witness or reasons, and the floor arithmetic", () => {
  const r = run((c) => { allLost(c); });
  assert.equal(r.verdict, "FAIL");
  assert.match(r.reasons[0].detail, /q\*RECOVERED = 1\*1 = 1 < p\*eligible = 1\*2 = 2/);
  const d1 = r.rows.find((x) => x.file_id === "d1");
  assert.equal(d1.outcome, "LOST"); assert.equal(d1.witness, null); assert.equal(d1.negatives.length, 3);
  const w1 = r.rows.find((x) => x.file_id === "w1");
  assert.equal(w1.outcome, "RECOVERED"); assert.equal(w1.witness.sha256, parseStrictJson(buildScenario({ edit() {} }, INS).inputs.files, "f").files[0].published_pin_sha256);
});
function allLost(c) { for (const s of ["gh", "hf", "ia"]) c.network[`https://${{ gh: "raw.github.example.test", hf: "hf.example.test", ia: "archive.example.test" }[s]}/data/d1.json`] = { status: 404 }; }
test("capped sample chooses the same file whatever the list order", () => {
  const a = run((c) => { c.values.census = { mode: "capped_sample", cap: 1, seed: "TEST-ONLY seed" }; });
  const b = run((c) => { c.values.census = { mode: "capped_sample", cap: 1, seed: "TEST-ONLY seed" }; c.files.files.reverse(); });
  assert.deepEqual(a.rows.map((x) => x.file_id), b.rows.map((x) => x.file_id));
});

// ── the CLI ──
const CLI = join(ROOT, "scripts/host-loss-001.mjs");
const cli = (...a) => spawnSync(process.execPath, [CLI, ...a], { cwd: ROOT, encoding: "utf8" });
test("CLI check-values on the template exits 2 and lists every null value", () => {
  const r = cli("check-values", TEMPLATE);
  assert.equal(r.status, 2); assert.equal(r.stdout.trim().split("\n").filter((l) => l.startsWith("NULL_VALUE")).length, VALUE_KEYS.length);
});
test("CLI score: every flag is required (no default)", () => {
  const r = cli("score", "--values", TEMPLATE);
  assert.equal(r.status, 2); assert.match(r.stderr, /REFUSED MISSING_VALUE: --files is required/);
});
test("CLI score on the real path with the template refuses NULL_VALUE", () => {
  const dir = mkdtempSync(join(tmpdir(), "hl-"));
  const { inputs } = buildScenario({ edit() {} }, INS);
  for (const k of ["files", "freeze", "capture"]) writeFileSync(join(dir, `${k}.json`), inputs[k]);
  const r = cli("score", "--values", TEMPLATE, "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"), "--capture", join(dir, "capture.json"), "--executed-at", "2027-01-10T00:00:00Z", "--attempt", "1");
  assert.equal(r.status, 2); assert.match(r.stderr, /REFUSED NULL_VALUE/);
});
test("CLI score on the real path with fixture inputs gives INCONCLUSIVE FIXTURE_ON_REAL_PATH", () => {
  const dir = mkdtempSync(join(tmpdir(), "hl-"));
  const { inputs } = buildScenario({ edit() {} }, INS);
  for (const k of ["values", "files", "freeze", "capture"]) writeFileSync(join(dir, `${k}.json`), inputs[k]);
  const r = cli("score", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"), "--capture", join(dir, "capture.json"), "--executed-at", "2027-01-10T00:00:00Z", "--attempt", "1");
  assert.equal(r.status, 0, r.stderr);
  const rec = JSON.parse(r.stdout);
  assert.equal(rec.verdict, "INCONCLUSIVE"); assert.equal(rec.reasons[0].code, "FIXTURE_ON_REAL_PATH"); assert.equal(rec.test_only, false);
});
// a stand-in capture plan for the freeze CLI (its bytes are only hashed by the instrument; N47-1)
const PLAN_BYTES = Buffer.from('{"format":"host-loss-capture-plan/1","test_only":true}', "utf8");
// README Q20 option (b) (curator, 19 Dec 2026, DL-0135): an inconsistent capture owner is refused at check-values and
// at freeze too (scoring still reports CAPTURER_MISMATCH: HL-F52 is unchanged).
const q20Values = (edit) => {
  const { inputs } = buildScenario({ edit() {} }, INS);
  const v = JSON.parse(Buffer.from(inputs.values).toString("utf8"));
  edit(v);
  return { v, inputs };
};
const q20Write = (v, inputs) => {
  const dir = mkdtempSync(join(tmpdir(), "hl-q20-"));
  writeFileSync(join(dir, "values.json"), canonicalJson(v)); writeFileSync(join(dir, "files.json"), inputs.files);
  writeFileSync(join(dir, "plan.json"), PLAN_BYTES); // freeze --capture-plan is required since N47-1
  return dir;
};
for (const [id, title, edit, need] of [
  ["Q20-01", "capture owner of the builder's family, builder permission no", (v) => { v.capture_owner = { name: "cap", family: v.owners.builder.family }; v.capture_permission_builder_family = false; v.capture_permission_runner_family = true; }, ["capture_permission_builder_family"]],
  ["Q20-02", "capture owner of the runner's family, runner permission no", (v) => { v.capture_owner = { name: "cap", family: v.owners.operator.family }; v.capture_permission_runner_family = false; v.capture_permission_builder_family = true; }, ["capture_permission_runner_family"]],
  ["Q20-03", "one family for builder, operator and capture owner, both no", (v) => { v.owners.operator.family = v.owners.builder.family; v.capture_owner = { name: "cap", family: v.owners.builder.family }; v.capture_permission_builder_family = false; v.capture_permission_runner_family = false; }, ["capture_permission_builder_family", "capture_permission_runner_family"]],
]) {
  test(`${id} check-values refuses ${title} (README Q20 (b))`, () => {
    const { v, inputs } = q20Values(edit);
    assert.deepEqual(checkValues(v), []);
    const r = cli("check-values", join(q20Write(v, inputs), "values.json"));
    assert.equal(r.status, 2, r.stdout + r.stderr);
    const lines = r.stdout.trim().split("\n");
    assert.equal(lines.length, need.length);
    for (const [i, k] of need.entries()) { assert.match(lines[i], /^CAPTURE_OWNER_LACKS_PERMISSION\tcapture_owner\t/); assert.ok(lines[i].includes(k)); }
  });
  test(`${id} freeze refuses ${title} and writes nothing (README Q20 (b))`, () => {
    const { v, inputs } = q20Values(edit);
    const dir = q20Write(v, inputs);
    const r = cli("freeze", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--frozen-at", "2027-01-01T00:00:00Z", "--capture-plan", join(dir, "plan.json"), "--out", join(dir, "freeze.json"));
    assert.equal(r.status, 2); assert.match(r.stderr, /REFUSED CAPTURE_OWNER_LACKS_PERMISSION/);
    assert.throws(() => readFileSync(join(dir, "freeze.json")));
  });
}
test("Q20-04 check-values and freeze accept a capture owner with every permission it needs (both yes)", () => {
  const { v, inputs } = q20Values((x) => { x.owners.operator.family = x.owners.builder.family; x.capture_owner = { name: "cap", family: x.owners.builder.family }; x.capture_permission_builder_family = true; x.capture_permission_runner_family = true; });
  const dir = q20Write(v, inputs);
  assert.equal(cli("check-values", join(dir, "values.json")).status, 0);
  const r = cli("freeze", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--frozen-at", "2027-01-01T00:00:00Z", "--capture-plan", join(dir, "plan.json"), "--out", join(dir, "freeze.json"));
  assert.equal(r.status, 0, r.stderr);
});
test("Q20-05 a capture owner matching neither family needs no permission (both no is accepted)", () => {
  const { v, inputs } = q20Values((x) => { x.capture_owner = { name: "cap", family: "Neither-TEST" }; x.capture_permission_builder_family = false; x.capture_permission_runner_family = false; });
  assert.equal(cli("check-values", join(q20Write(v, inputs), "values.json")).status, 0);
});
test("CLI rehearse exits 0 with every scenario as expected and no branch missing", () => {
  const r = cli("rehearse");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, new RegExp(`scenarios ${SCENARIOS.length}, as expected ${SCENARIOS.length}, mismatched 0`));
  assert.match(r.stdout, /required not reached: none/);
});

// ── round 46 item 9A: revision 3 Field 9's two capture permissions and Field 10's capture check ──
// Field 9: "permission to share the builder family (yes or no) and the runner family (yes or no)".
// Field 10: "M1 capture owner needs all applicable Field 9 permissions, including both if families coincide. Runner
// family means operator family or xz personally if operating."
const PERMS = ["capture_permission_builder_family", "capture_permission_runner_family"];
for (const k of PERMS) {
  test(`HLP ${k} missing -> refused MISSING_VALUE`, () => assert.equal(refusedCode(() => run((c) => { delete c.values[k]; })), "MISSING_VALUE"));
  test(`HLP ${k} null -> refused NULL_VALUE`, () => assert.equal(refusedCode(() => run((c) => { c.values[k] = null; })), "NULL_VALUE"));
  for (const [name, val] of [["the string yes", "yes"], ["the string no", "no"], ["the number 1", 1], ["the number 0", 0], ["an object", { yes: true }], ["a list", [true]], ["an empty string", ""]])
    test(`HLP ${k} as ${name} -> refused WRONG_TYPE`, () => assert.equal(refusedCode(() => run((c) => { c.values[k] = val; })), "WRONG_TYPE"));
  test(`HLP check-values names ${k} as NULL_VALUE in the template`, () => {
    const errs = checkValues(parseStrictJson(readFileSync(TEMPLATE), "template"));
    assert.ok(errs.some((e) => e.path === k && e.code === "NULL_VALUE"));
  });
}
// cases: [id, title, edit of values (the capturer is the capture owner), expected verdict]
const B_FAM = "TEST-ONLY builder family", R_FAM = "TEST-ONLY operator family";
const setPerm = (c, b, r) => { c.values.capture_permission_builder_family = b; c.values.capture_permission_runner_family = r; };
const owner = (c, name, family) => { c.values.capture_owner = { name, family }; };
const CAPTURE_CASES = [
  ["HLP-01", "capturer of the builder's family, builder permission yes", (c) => { owner(c, "cap", B_FAM); setPerm(c, true, false); }, "PASS"],
  ["HLP-02", "capturer of the builder's family, builder permission no", (c) => { owner(c, "cap", B_FAM); setPerm(c, false, true); }, "INCONCLUSIVE"],
  ["HLP-03", "capturer of the runner's family, runner permission yes", (c) => { owner(c, "cap", R_FAM); setPerm(c, false, true); }, "PASS"],
  ["HLP-04", "capturer of the runner's family, runner permission no", (c) => { owner(c, "cap", R_FAM); setPerm(c, true, false); }, "INCONCLUSIVE"],
  ["HLP-05", "families coincide, builder yes and runner no", (c) => { c.values.owners.operator.family = B_FAM; owner(c, "cap", B_FAM); setPerm(c, true, false); }, "INCONCLUSIVE"],
  ["HLP-06", "families coincide, builder no and runner yes", (c) => { c.values.owners.operator.family = B_FAM; owner(c, "cap", B_FAM); setPerm(c, false, true); }, "INCONCLUSIVE"],
  ["HLP-07", "families coincide, both yes", (c) => { c.values.owners.operator.family = B_FAM; owner(c, "cap", B_FAM); setPerm(c, true, true); }, "PASS"],
  ["HLP-08", "families coincide, both no", (c) => { c.values.owners.operator.family = B_FAM; owner(c, "cap", B_FAM); setPerm(c, false, false); }, "INCONCLUSIVE"],
  ["HLP-09", "the decided case (decision 5): Anthropic builder and operator, capture owner Claude Code (Anthropic), both yes", (c) => {
    c.values.owners = { builder: { name: "Claude chat", family: "Anthropic" }, operator: { name: "Claude Code", family: "Anthropic" } };
    owner(c, "Claude Code", "Anthropic"); setPerm(c, true, true); }, "PASS"],
  ["HLP-10", "the decided shape with the runner permission no", (c) => {
    c.values.owners = { builder: { name: "Claude chat", family: "Anthropic" }, operator: { name: "Claude Code", family: "Anthropic" } };
    owner(c, "Claude Code", "Anthropic"); setPerm(c, true, false); }, "INCONCLUSIVE"],
  ["HLP-11", "xz operating, xz captures, runner permission yes", (c) => { c.values.owners.operator = { name: "xz", family: "xz" }; owner(c, "xz", "xz"); setPerm(c, false, true); }, "PASS"],
  ["HLP-12", "xz operating, xz captures, runner permission no", (c) => { c.values.owners.operator = { name: "xz", family: "xz" }; owner(c, "xz", "xz"); setPerm(c, false, false); }, "INCONCLUSIVE"],
  ["HLP-13", "xz operating: a capturer sharing the operator entry's family string is not xz personally", (c) => {
    c.values.owners.operator = { name: "xz", family: R_FAM }; owner(c, "cap", R_FAM); setPerm(c, false, false); }, "PASS"],
  ["HLP-14", "xz operating, capturer of the builder's family, builder yes, runner no", (c) => { c.values.owners.operator = { name: "xz", family: "xz" }; owner(c, "cap", B_FAM); setPerm(c, true, false); }, "PASS"],
  ["HLP-15", "capturer of neither family, both permissions no", (c) => { owner(c, "cap", "TEST-ONLY third family"); setPerm(c, false, false); }, "PASS"],
  ["HLP-16", "families compare exactly: a case-different family is another family", (c) => { owner(c, "cap", B_FAM.toUpperCase()); setPerm(c, false, false); }, "PASS"],
  ["HLP-17", "xz captures while not operating, xz is not the builder's family, both no", (c) => { owner(c, "xz", "xz"); setPerm(c, false, false); }, "PASS"],
];
for (const [id, title, edit, verdict] of CAPTURE_CASES) test(`${id} ${title} -> ${verdict}`, () => {
  const r = run(edit);
  assert.equal(r.verdict, verdict, JSON.stringify(r.reasons));
  if (verdict === "INCONCLUSIVE") { assert.equal(r.reasons.length, r.reasons.filter((x) => x.code === "CAPTURER_MISMATCH").length); assert.match(r.reasons[0].detail, /capture_permission_/); }
});
test("HLP-18 families coincide, both no: both missing permissions are named", () => {
  const r = run((c) => { c.values.owners.operator.family = B_FAM; owner(c, "cap", B_FAM); setPerm(c, false, false); });
  assert.deepEqual(r.reasons.map((x) => x.detail.match(/capture_permission_\w+/)[0]).sort(), [...PERMS].sort());
});
test("HLP-19 a capturer who is not the capture owner is CAPTURER_MISMATCH once, whatever the permissions", () => {
  const r = run((c) => { owner(c, "cap", B_FAM); setPerm(c, false, false); c.capturer = { name: "someone else", family: B_FAM }; });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.deepEqual(r.reasons.map((x) => x.code), ["CAPTURER_MISMATCH"]);
  assert.match(r.reasons[0].detail, /not the named capture owner/);
});
test("HLP-20 the permission check runs on the real path too (CLI score)", () => {
  const dir = mkdtempSync(join(tmpdir(), "hl-"));
  const { inputs } = buildScenario({ edit(c) { owner(c, "cap", B_FAM); setPerm(c, false, false); } }, INS);
  for (const k of ["values", "files", "freeze", "capture"]) writeFileSync(join(dir, `${k}.json`), inputs[k]);
  const r = cli("score", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--freeze", join(dir, "freeze.json"), "--capture", join(dir, "capture.json"), "--executed-at", "2027-01-10T00:00:00Z", "--attempt", "1");
  assert.equal(r.status, 0, r.stderr);
  const codes = JSON.parse(r.stdout).reasons.map((x) => x.code);
  assert.ok(codes.includes("FIXTURE_ON_REAL_PATH") && codes.includes("CAPTURER_MISMATCH"), String(codes));
});

// ── relay #35 freeze candidate: review NOTEs, one test per finding (each fails at 0e4709c and passes here) ──
// Grok Bot OMN-X1797680744331 N2-N4; Kimi OMN-X1797681424991 N2-N3; Claude Duet OMN-X1797687862178 HLC-N1.
const WS = "   ";
// Grok Bot N2 (HL-G09): isStr() trims, so a whitespace-only string is refused wherever a non-empty string is required.
for (const [name, edit] of [
  ["values.owners.builder.name", (c) => { c.values.owners.builder.name = WS; }],
  ["values.owners.builder.family", (c) => { c.values.owners.builder.family = WS; }],
  ["values.owners.operator.name", (c) => { c.values.owners.operator.name = WS; }],
  ["values.capture_owner.name", (c) => { c.values.capture_owner.name = WS; }],
  ["values.capture_owner.family", (c) => { c.values.capture_owner.family = WS; }],
  ["values.slice.id", (c) => { c.values.slice.id = WS; c.files.slice_id = WS; }],
  ["values.census.seed", (c) => { c.values.census = { mode: "capped_sample", cap: 1, seed: WS }; }],
  ["values.groups.per_file.d1.canonical", (c) => { c.values.groups.per_file.d1.canonical = WS; }],
]) test(`HL-G09 (Grok Bot N2) ${name} whitespace-only -> refused WRONG_TYPE`, () => assert.equal(refusedCode(() => run(edit)), "WRONG_TYPE"));
test("HL-G09 (Grok Bot N2) file row path whitespace-only -> INCONCLUSIVE INCOMPLETE_ROW", () => {
  const r = run((c) => { c.files.files[1].path = WS; });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "INCOMPLETE_ROW");
});
test("HL-G09 (Grok Bot N2) capture copy source_id whitespace-only -> INCONCLUSIVE MALFORMED_CAPTURE", () => {
  const r = run((c) => { c.captureEdit = (cap) => { cap.copies[5].source_id = WS; }; });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "MALFORMED_CAPTURE");
});

// Grok Bot N3 (HL-G10) and Kimi N3 (K-F2, K-C4, K-Z1): test_only is absent or exactly true on every input.
const rebindFreeze = (edit) => {
  const { inputs, meta } = buildScenario({ edit() {} }, INS);
  const fz = parseStrictJson(inputs.freeze, "freeze"); edit(fz);
  const fzBytes = canonicalJson(fz);
  const cap = parseStrictJson(inputs.capture, "capture"); cap.freeze_sha256 = sha256(fzBytes);
  return scoreRun({ ...inputs, freeze: fzBytes, capture: canonicalJson(cap) }, meta, { instrument: INS, serializers: TEST_SERIALIZERS });
};
for (const [label, val] of [["false", false], ["1", 1]]) {
  const id = val === false ? "HL-G10" : "K-F2";
  test(`${id} (Grok Bot N3, Kimi N3) files.test_only = ${label} -> INCONCLUSIVE INCOMPLETE_ROW`, () => {
    const r = run((c) => { c.files.test_only = val; });
    assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "INCOMPLETE_ROW"); assert.match(r.reasons[0].detail, /test_only/);
  });
  test(`${val === false ? "HL-G10" : "K-C4"} (Grok Bot N3, Kimi N3) capture.test_only = ${label} -> INCONCLUSIVE MALFORMED_CAPTURE`, () => {
    const r = run((c) => { c.captureEdit = (cap) => { cap.test_only = val; }; });
    assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "MALFORMED_CAPTURE");
  });
  test(`${val === false ? "HL-G10" : "K-Z1"} (Grok Bot N3, Kimi N3) freeze.test_only = ${label}, capture rebound -> INCONCLUSIVE FREEZE_MISMATCH`, () => {
    const r = rebindFreeze((fz) => { fz.test_only = val; });
    assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "FREEZE_MISMATCH");
  });
}
test("HL-G10 (Grok Bot N3) Grok's probe as filed: values unmarked, files.test_only = false, capture unmarked -> not scored", () => {
  const r = run((c) => { delete c.values.test_only; c.files.test_only = false; c.captureEdit = (cap) => { delete cap.test_only; }; });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "INCOMPLETE_ROW");
});
test("Kimi N3: values.test_only = 1 -> refused WRONG_TYPE (the same rule as files, freeze and capture)", () =>
  assert.equal(refusedCode(() => run((c) => { c.values.test_only = 1; })), "WRONG_TYPE"));
test("Kimi N3: test_only true on the real path stays FIXTURE_ON_REAL_PATH for each marked input", () => {
  const { inputs } = buildScenario({ edit() {} }, INS);
  const r = scoreRun(inputs, { executed_at: "2027-01-10T00:00:00Z", attempt: 1, real_path: true }, { instrument: INS });
  assert.equal(r.verdict, "INCONCLUSIVE");
  assert.deepEqual(r.reasons.filter((x) => x.code === "FIXTURE_ON_REAL_PATH").map((x) => x.detail.split(" ")[0]).sort(), ["capture", "files", "freeze", "values"]);
});

// Grok Bot N4: the stale "proven" comment, and redirect_chain hops checked in checkCopy (so ignored copies too).
test("Grok Bot N4: the hop-mapping comment no longer says only proven copies are mapped", () => {
  const src = readFileSync(join(ROOT, "scripts/lib/host-loss-core.mjs"), "utf8");
  assert.ok(!/every hop of every eligible, proven copy/.test(src));
});
for (const [id, hop] of [["HL-G07", "ftp://bad.example.test/x"], ["K-C1", null], ["N4-num", 5], ["N4-empty", ""]]) {
  test(`${id} (Grok Bot N4) redirect hop ${JSON.stringify(hop)} on a copy from an ineligible source (ignored) -> INCONCLUSIVE MALFORMED_CAPTURE`, () => {
    const r = run((c) => {
      c.lookups.push({ file_id: "d1", source_id: "new-mirror", url: "https://mirror.example.test/d1.json", proof: null });
      c.network["https://mirror.example.test/d1.json"] = { status: 404 };
      c.captureEdit = (cap) => { cap.copies.find((x) => x.source_id === "new-mirror").redirect_chain = [hop]; };
    });
    assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "MALFORMED_CAPTURE");
  });
}
test("HL-G07 (Grok Bot N4) redirect hop not http(s) on a copy of a file outside the list (ignored) -> INCONCLUSIVE MALFORMED_CAPTURE", () => {
  const r = run((c) => {
    c.lookups.push({ file_id: "z9", source_id: "gh", url: "https://raw.github.example.test/z9", proof: null });
    c.network["https://raw.github.example.test/z9"] = { status: 404 };
    c.captureEdit = (cap) => { cap.copies.find((x) => x.file_id === "z9").redirect_chain = ["ftp://bad.example.test/x"]; };
  });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "MALFORMED_CAPTURE");
});
test("HL-G07 (Grok Bot N4) redirect hop not http(s) on an eligible copy -> INCONCLUSIVE MALFORMED_CAPTURE (was AMBIGUOUS_GROUP)", () => {
  const r = run((c) => { c.captureEdit = (cap) => { cap.copies.find((x) => x.file_id === "d1" && x.source_id === "gh").redirect_chain = ["ftp://bad.example.test/x"]; }; });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.deepEqual(r.reasons.map((x) => x.code), ["MALFORMED_CAPTURE"]);
});

// Kimi N2 (K-C3): one copy per (file_id, source_id).
test("K-C3 (Kimi N2) a duplicate (file_id, source_id) copy pair -> INCONCLUSIVE MALFORMED_CAPTURE", () => {
  const r = run((c) => { c.captureEdit = (cap) => { cap.copies.push({ ...cap.copies[5] }); }; });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "MALFORMED_CAPTURE"); assert.match(r.reasons[0].detail, /appears twice/);
});
test("K-C3 (Kimi N2) the same pair at two URLs is still a duplicate -> INCONCLUSIVE MALFORMED_CAPTURE", () => {
  const r = run((c) => { c.lookups.push({ file_id: "d1", source_id: "hf", url: "https://hf.example.test/data/d1.json?again", proof: { kind: "git_hf_commit", date: "2027-01-04T00:00:00Z" } });
    c.network["https://hf.example.test/data/d1.json?again"] = { status: 404 }; });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "MALFORMED_CAPTURE");
});
test("K-C3 (Kimi N2) a duplicate pair from an ineligible source (ignored copies) -> INCONCLUSIVE MALFORMED_CAPTURE", () => {
  const r = run((c) => { for (let n = 0; n < 2; n++) c.lookups.push({ file_id: "d1", source_id: "new-mirror", url: "https://mirror.example.test/d1.json", proof: null });
    c.network["https://mirror.example.test/d1.json"] = { status: 404 }; });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "MALFORMED_CAPTURE");
});

// Claude Duet HLC-N1: a leading UTF-8 byte-order mark given as BYTES is refused (TextDecoder would drop it).
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
test("HLC-N1 (Claude Duet) parseStrictJson refuses EF BB BF given as bytes", () => {
  assert.equal(refusedCode(() => parseStrictJson(Buffer.concat([BOM, Buffer.from("{}")]), "x")), "MALFORMED_JSON");
  assert.equal(refusedCode(() => parseStrictJson(new Uint8Array([0xef, 0xbb, 0xbf, 0x7b, 0x7d]), "x")), "MALFORMED_JSON");
});
for (const k of ["values", "files", "freeze", "capture"]) test(`HLC-N1 (Claude Duet) ${k} bytes with a leading BOM -> refused MALFORMED_JSON`, () => {
  const { inputs, meta } = buildScenario({ edit() {} }, INS);
  assert.equal(refusedCode(() => scoreRun({ ...inputs, [k]: Buffer.concat([BOM, Buffer.from(inputs[k])]) }, meta, { instrument: INS, serializers: TEST_SERIALIZERS })), "MALFORMED_JSON");
});
test("HLC-N1 (Claude Duet) Duet's case: BOM values, a freeze over those bytes, a matching capture, real path -> refused (was PASS)", () => {
  const { inputs } = buildScenario({ edit(c) { delete c.values.test_only; delete c.files.test_only; } }, INS);
  const valuesBytes = Buffer.concat([BOM, Buffer.from(inputs.values)]);
  const freezeBytes = Buffer.from(freezeRecord({ valuesBytes, filesBytes: inputs.files, frozenAt: "2027-01-04T00:00:00Z", instrument: INS, testOnly: false }));
  const cap = parseStrictJson(inputs.capture, "capture"); delete cap.test_only; cap.freeze_sha256 = sha256(freezeBytes);
  assert.equal(refusedCode(() => scoreRun({ values: valuesBytes, files: inputs.files, freeze: freezeBytes, capture: canonicalJson(cap) }, { executed_at: "2027-01-10T00:00:00Z", attempt: 1, real_path: true }, { instrument: INS })), "MALFORMED_JSON");
});

// ── N47-1 (Claude Duet, round 47; applied relay #35 milestone-1 freeze): the freeze names its capture plan ──
// host-loss-freeze/1 carries capture_plan_sha256 (the sha256 of the plan file, required by freeze --capture-plan), and
// score accepts that key when it is 64 lower-case hex. N47-01..04 fail on bce07fd and pass here; N47-05..07 are guards
// that pass on both. The Q20 freeze tests above now pass --capture-plan (their expectations are unchanged).
const n47Dir = () => {
  const { inputs } = buildScenario({ edit(c) { delete c.values.test_only; delete c.files.test_only; } }, INS);
  const dir = mkdtempSync(join(tmpdir(), "hl-n47-"));
  writeFileSync(join(dir, "values.json"), inputs.values); writeFileSync(join(dir, "files.json"), inputs.files); writeFileSync(join(dir, "plan.json"), PLAN_BYTES);
  return dir;
};
test("N47-01 CLI freeze without --capture-plan is refused MISSING_VALUE and writes nothing", () => {
  const dir = n47Dir();
  const r = cli("freeze", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--frozen-at", "2027-01-01T00:00:00Z", "--out", join(dir, "freeze.json"));
  assert.equal(r.status, 2); assert.match(r.stderr, /REFUSED MISSING_VALUE: --capture-plan is required/);
  assert.throws(() => readFileSync(join(dir, "freeze.json")));
});
test("N47-02 CLI freeze --capture-plan writes capture_plan_sha256 = sha256 of the plan file's bytes", () => {
  const dir = n47Dir();
  const r = cli("freeze", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--frozen-at", "2027-01-01T00:00:00Z", "--capture-plan", join(dir, "plan.json"), "--out", join(dir, "freeze.json"));
  assert.equal(r.status, 0, r.stderr);
  const fz = parseStrictJson(readFileSync(join(dir, "freeze.json")), "freeze");
  assert.equal(fz.capture_plan_sha256, sha256(PLAN_BYTES));
  assert.deepEqual(Object.keys(fz).sort(), ["capture_plan_sha256", "file_list_sha256", "format", "frozen_at", "instrument_sha256", "values_sha256"]);
  assert.equal(fz.values_sha256, sha256(readFileSync(join(dir, "values.json")))); assert.equal(fz.file_list_sha256, sha256(readFileSync(join(dir, "files.json"))));
});
test("N47-03 freezeRecord with capturePlanBytes carries capture_plan_sha256", () => {
  const { inputs } = buildScenario({ edit() {} }, INS);
  const fz = JSON.parse(freezeRecord({ valuesBytes: inputs.values, filesBytes: inputs.files, frozenAt: "2027-01-04T00:00:00Z", instrument: INS, testOnly: true, capturePlanBytes: PLAN_BYTES }));
  assert.equal(fz.capture_plan_sha256, sha256(PLAN_BYTES));
});
test("N47-04 score accepts a freeze naming its plan (64 lower-case hex): same receipt verdict, reasons and rows as without", () => {
  const base = rebindFreeze(() => {});
  const named = rebindFreeze((fz) => { fz.capture_plan_sha256 = sha256(PLAN_BYTES); });
  assert.equal(named.verdict, base.verdict); assert.notEqual(named.verdict, "INCONCLUSIVE");
  assert.deepEqual(named.reasons, base.reasons); assert.deepEqual(named.rows, base.rows);
});
for (const [label, val] of [["upper-case hex", sha256(PLAN_BYTES).toUpperCase()], ["63 hex", sha256(PLAN_BYTES).slice(1)], ["65 hex", sha256(PLAN_BYTES) + "0"], ["null", null], ["a number", 1], ["empty", ""], ["an object", {}]]) {
  test(`N47-05 (guard) score: freeze capture_plan_sha256 ${label} -> INCONCLUSIVE FREEZE_MISMATCH`, () => {
    const r = rebindFreeze((fz) => { fz.capture_plan_sha256 = val; });
    assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "FREEZE_MISMATCH");
  });
}
test("N47-06 (guard) score: any other unknown freeze key is still FREEZE_MISMATCH", () => {
  const r = rebindFreeze((fz) => { fz.capture_plan = sha256(PLAN_BYTES); });
  assert.equal(r.verdict, "INCONCLUSIVE"); assert.equal(r.reasons[0].code, "FREEZE_MISMATCH");
});
test("N47-07 CLI freeze --capture-plan on a missing file is refused and writes nothing", () => {
  const dir = n47Dir();
  const r = cli("freeze", "--values", join(dir, "values.json"), "--files", join(dir, "files.json"), "--frozen-at", "2027-01-01T00:00:00Z", "--capture-plan", join(dir, "no-such-plan.json"), "--out", join(dir, "freeze.json"));
  assert.equal(r.status, 2);
  assert.throws(() => readFileSync(join(dir, "freeze.json")));
});
