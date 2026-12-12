// Tests for the relay audit's selection script (round 28 item 8A). DRAFT, not registered. $0, no network.
// Run: node --test scripts/test-relay-audit-select.mjs
// Everything here is TEST-ONLY: the mock list holds #260's six fixtures only (three SNAP JavaScript modules, three
// Tax-Calculator extractions) in local mock repositories, plus small synthetic modules made for the fault cases. No
// candidate on the frozen list is fetched, opened, examined, ranked or line-counted; the frozen list's FILE FORMAT is
// read at a85f973 (when that commit is in the clone), and its candidates are not ordered.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256 } from "./lib/relay-audit-core.mjs";
import { select, seededOrder, loadList, loadMaterials, classifyLicence, closureOf, repoSlug, fetchCommands, LIST_SCHEMA, MATERIALS_SCHEMA, GIT_OFFLINE_ARGS } from "./lib/relay-audit-select.mjs";
import { buildMockRepos, makeRepo, MOCK_DIR } from "./relay-audit-select-mock.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MOCK_LIST = readFileSync(join(MOCK_DIR, "MOCK-LIST.json"));
const MOCK_MATERIALS = readFileSync(join(MOCK_DIR, "MOCK-MATERIALS.json"));
const MOCK_LIST_SHA = sha256(MOCK_LIST.toString("utf8"));
const tmp = () => mkdtempSync(join(tmpdir(), "relay-audit-select-test-"));
// The census numbers below are TEST values for the mock, not the curator's values.
const CENSUS = { K: 4, tableShare: 1, censusSeed: "census-test-1", sample: 30, maxExposureRate: 0.25, timeoutMs: 8000 };

// ------------------------------------------------------------------ synthetic fault fixtures (TEST-ONLY)
const TINY_SCHEMA = { fields: [{ name: "a", type: "integer", min: 0, max: 9 }, { name: "b", type: "integer", min: 0, max: 9 }] };
const TINY_JS = "export function calc(i) {\n  if (i.a > 3) return { y: i.a * 2 + 1 };\n  return { y: i.b - 1 };\n}\n";
const TINY_PY = "def calc(i):\n    if i['a'] > 3:\n        return {'y': i['a'] * 2 + 1}\n    return {'y': i['b'] - 1}\n";
const TINY_READING_JS = "export function reading(i) { return i.a > 3 ? { y: i.a * 2 + 1 } : { y: i.b - 1 }; }\nexport function nothing(i) { return null; }\n";
const MIT = "The MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software.\n";
const rec = { verdict: "pass", reason: "TEST-ONLY recorded value", by: "test" };
/** A synthetic world: repos (owner/name -> { files }), candidates (partial rows), materials rows; returns select args. */
function world({ repos, candidates, rows, readings = {} }) {
  const dir = tmp(), reposDir = join(dir, "repos"), matDir = join(dir, "materials"), commits = {};
  for (const [slug, files] of Object.entries(repos)) { const [o, n] = slug.split("/"); commits[slug] = makeRepo(reposDir, o, n, { files }); }
  const list = { schema: LIST_SCHEMA, test_only: true, problem_id: "relay-audit-rule-systems", frozen_at: "2026-12-12", frozen_by: "test", rule: "test", how_assembled: "TEST-ONLY",
    candidates: candidates.map((c) => ({ language: "JavaScript", licence_as_stated: "MIT", rule: `rule of ${c.id}`, rule_making_body: "Body A", source: "TEST-ONLY", ...c, commit: c.commit ?? commits[c.repository] })) };
  const listText = JSON.stringify(list, null, 2);
  mkdirSync(matDir, { recursive: true });
  for (const [p, text] of Object.entries(readings)) writeFileSync(join(matDir, p), text);
  const mat = { schema: MATERIALS_SCHEMA, test_only: true, list_sha256: sha256(listText), rows: rows.map((r) => ({ entry: "calc", schema: TINY_SCHEMA, e4: { ...rec, citation: "cite" }, e7: rec, e8: rec, ...r })) };
  return { dir, args: { listBytes: Buffer.from(listText), listSha256: sha256(listText), seed: "fault-seed", materialsBytes: Buffer.from(JSON.stringify(mat)), materialsDir: matDir, reposDir, testOnly: true, K: 1, tableShare: 1, censusSeed: "c", sample: 20, maxExposureRate: 0.5, timeoutMs: 8000 }, commits };
}
const rowsOf = (res, id) => Object.fromEntries(res.result.checks.filter((c) => c.candidate === id).map((c) => [c.check, c]));

// ------------------------------------------------------------------ the seeded order
test("seeded order: same list and seed give the same order; row order does not matter; another seed differs; pinned vector", () => {
  const ids = Array.from({ length: 26 }, (_, j) => `C${String(j + 1).padStart(2, "0")}`);
  const a = seededOrder(ids, "seed-x"), b = seededOrder([...ids].reverse(), "seed-x");
  assert.deepEqual(a, b);
  assert.deepEqual([...a].sort(), ids);
  assert.notDeepEqual(seededOrder(ids, "seed-y"), a);
  assert.deepEqual(seededOrder(["C01", "C02", "C03", "C04", "C05"], "pin"), PINNED_ORDER);
  assert.throws(() => seededOrder(["C01", "C01"], "s"), /distinct/);
  assert.throws(() => seededOrder(ids, ""), /seed is required/);
});
const PINNED_ORDER = ["C05", "C02", "C03", "C01", "C04"];   // regression pin, recorded on 12 Dec 2026

test("the frozen list's file format (a85f973) parses on the real path: 26 rows, pinned sha256; it is not ordered here", (t) => {
  const r = spawnSync("git", [...GIT_OFFLINE_ARGS, "-C", ROOT, "show", "a85f973:research/open-work/relay-audit/CANDIDATE-LIST-2026-12-12.json"]);
  if (r.status !== 0) { t.skip("commit a85f973 is not in this clone (fetch #209's branch to run this test)"); return; }
  const { list, sha256: h } = loadList(r.stdout, { pin: "f34a43996574d7737f800017a4d3e8457f21cb7d366513329b830a77cdb3c8c9", testOnly: false });
  assert.equal(h, "f34a43996574d7737f800017a4d3e8457f21cb7d366513329b830a77cdb3c8c9");
  assert.equal(list.candidates.length, 26);
  assert.ok(list.candidates.every((c) => repoSlug(c.repository)));
  assert.throws(() => loadList(r.stdout, { pin: "f34a43996574d7737f800017a4d3e8457f21cb7d366513329b830a77cdb3c8c9", testOnly: true }), /test_only: true/);
});

// ------------------------------------------------------------------ the TEST-ONLY mock on #260's six fixtures
test("mock repositories are built byte-identically and match the commits pinned in MOCK-LIST.json", () => {
  const a = tmp(), b = tmp();
  try {
    const ca = buildMockRepos(a), cb = buildMockRepos(b);
    assert.deepEqual(ca, cb);
    const list = JSON.parse(MOCK_LIST);
    for (const c of list.candidates) assert.equal(c.commit, ca[c.repository], c.id);
    assert.equal(list.test_only, true);
  } finally { rmSync(a, { recursive: true, force: true }); rmSync(b, { recursive: true, force: true }); }
});

test("mock selection on #260's six fixtures: three chosen from two bodies, every check published, same sha256 twice", async () => {
  const d = tmp();
  try {
    buildMockRepos(d);
    const args = { listBytes: MOCK_LIST, listSha256: MOCK_LIST_SHA, seed: "test-seed-1", materialsBytes: MOCK_MATERIALS, materialsDir: MOCK_DIR, reposDir: d, testOnly: true, ...CENSUS };
    const r1 = await select(args), r2 = await select(args);
    assert.equal(r1.sha256, r2.sha256);
    assert.equal(r1.sha256, sha256(r1.text));
    const r = r1.result;
    assert.equal(r.test_only, true);
    assert.equal(r.status, "selected");
    assert.equal(r.chosen.length, 3);
    assert.ok(new Set(r.chosen_bodies).size >= 2);
    for (const id of ["M01", "M02", "M03", "M04", "M05", "M06"]) for (const k of ["E1", "E2", "E3", "E4", "E5", "E6", "E7", "E8"]) assert.equal(rowsOf(r1, id)[k]?.verdict, "pass", `${id} ${k}`);
    // E6 with the rule reading only for the candidates the walk reached
    const reached = r.walk.filter((w) => w.outcome === "chosen" || /reading/.test(w.reason)).map((w) => w.id).sort();
    assert.deepEqual(r.checks.filter((c) => c.check === "E6R").map((c) => c.candidate).sort(), reached);
    assert.deepEqual(r.seeded_order, seededOrder(["M01", "M02", "M03", "M04", "M05", "M06"], "test-seed-1"));
    assert.equal(rowsOf(r1, "M01").E2.evidence.lines, 369);
    assert.equal(rowsOf(r1, "M04").E2.evidence.lines, 324);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("needs_reading: the walk stops at the first candidate reached with no rule reading, and names it", async () => {
  const d = tmp();
  try {
    buildMockRepos(d);
    const order = seededOrder(["M01", "M02", "M03", "M04", "M05", "M06"], "test-seed-1");
    const mat = JSON.parse(MOCK_MATERIALS);
    for (const row of mat.rows) if (row.id === order[0]) delete row.reading;
    const r = await select({ listBytes: MOCK_LIST, listSha256: MOCK_LIST_SHA, seed: "test-seed-1", materialsBytes: Buffer.from(JSON.stringify(mat)), materialsDir: MOCK_DIR, reposDir: d, testOnly: true, ...CENSUS, sample: 10 });
    assert.equal(r.result.status, "needs_reading");
    assert.equal(r.result.next_reading_needed_for, order[0]);
    assert.deepEqual(r.result.chosen, []);
    assert.equal(r.result.checks.filter((c) => c.check === "E6R").length, 0);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// ------------------------------------------------------------------ the fault cases
test("F1 licence outside the list: a GPL licence file fails E1; the classifier", async () => {
  const w = world({ repos: { "o/gpl": { "LICENSE": "GNU GENERAL PUBLIC LICENSE\nVersion 3\n", "m.mjs": TINY_JS }, "o/none": { "m.mjs": TINY_JS }, "o/mit": { "LICENSE": MIT, "m.mjs": TINY_JS } },
    candidates: [{ id: "A1", repository: "o/gpl", module: "m.mjs" }, { id: "A2", repository: "o/none", module: "m.mjs" }, { id: "A3", repository: "o/mit", module: "m.mjs" }],
    rows: [{ id: "A1" }, { id: "A2" }, { id: "A3" }] });
  try {
    const r = await select(w.args);
    assert.equal(rowsOf(r, "A1").E1.verdict, "fail"); assert.match(rowsOf(r, "A1").E1.reason, /GPL family/);
    assert.equal(rowsOf(r, "A2").E1.verdict, "fail"); assert.match(rowsOf(r, "A2").E1.reason, /no licence file/);
    assert.equal(rowsOf(r, "A3").E1.verdict, "pass");
    assert.match(r.result.walk.find((x) => x.id === "A1").reason, /fails E1/);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
  assert.deepEqual(classifyLicence("Apache License\nVersion 2.0, January 2004").allowed, ["Apache-2.0"]);
  assert.deepEqual(classifyLicence("Redistribution and use in source and binary forms, with or without modification, are permitted provided").allowed, ["BSD"]);
  assert.deepEqual(classifyLicence("Mozilla Public License Version 2.0").refused, ["MPL"]);
  assert.deepEqual(classifyLicence("Creative Commons Attribution-NonCommercial 4.0").refused, ["CC BY-NC/ND/SA"]);
  assert.deepEqual(classifyLicence("All rights reserved.").allowed, []);
});

test("F2 501 lines: the module plus its local closure over 500 lines fails E2; exactly 500 passes (JS and Python closures)", () => {
  const lines = (n, head = "") => head + Array.from({ length: n - head.split("\n").length + 1 }, (_, j) => `// ${j}`).join("\n") + "\n";
  const d = tmp();
  try {
    const main = lines(300, 'import { h } from "./lib/helper.mjs";\n');
    const c501 = makeRepo(d, "o", "js501", { files: { "main.mjs": main, "lib/helper.mjs": lines(201) } });
    const c500 = makeRepo(d, "o", "js500", { files: { "main.mjs": main, "lib/helper.mjs": lines(200) } });
    const r501 = closureOf(join(d, "o", "js501"), c501, "main.mjs", "javascript"), r500 = closureOf(join(d, "o", "js500"), c500, "main.mjs", "javascript");
    assert.equal(r501.lines, 501); assert.equal(r500.lines, 500);
    assert.deepEqual(r501.files.map((f) => f.path), ["lib/helper.mjs", "main.mjs"]);
    const pyMain = "from .util import f\nimport math\n" + "x = 1\n".repeat(198);
    const cp = makeRepo(d, "o", "py", { files: { "pkg/__init__.py": "", "pkg/main.py": pyMain, "pkg/util.py": "def f():\n    return 1\n" + "y = 2\n".repeat(299) } });
    const rp = closureOf(join(d, "o", "py"), cp, "pkg/main.py", "python");
    assert.deepEqual(rp.files.map((f) => f.path), ["pkg/main.py", "pkg/util.py"]);
    assert.equal(rp.lines, 200 + 301); assert.deepEqual(rp.external, ["math"]);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("F2 through select: a 501-line closure fails E2 with the count and the files as evidence", async () => {
  const body = Array.from({ length: 497 }, (_, j) => `// ${j}`).join("\n") + "\n";
  const w = world({ repos: { "o/big": { "LICENSE": MIT, "m.mjs": TINY_JS + body } }, candidates: [{ id: "B1", repository: "o/big", module: "m.mjs" }], rows: [{ id: "B1" }] });
  try {
    const e2 = rowsOf(await select(w.args), "B1").E2;
    assert.equal(e2.verdict, "fail"); assert.equal(e2.evidence.lines, 501); assert.match(e2.reason, /501 lines/);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test("F3 missing commit: E5 fails, E1-E3 and E6 are reported not run; a missing clone fails E5 too", async () => {
  const w = world({ repos: { "o/mit": { "LICENSE": MIT, "m.mjs": TINY_JS } },
    candidates: [{ id: "C1", repository: "o/mit", module: "m.mjs", commit: "0123456789abcdef0123456789abcdef01234567" }, { id: "C2", repository: "o/absent", module: "m.mjs", commit: "0123456789abcdef0123456789abcdef01234567" }, { id: "C3", repository: "o/mit", module: "m.mjs", commit: "abc" }],
    rows: [{ id: "C1" }, { id: "C2" }, { id: "C3" }] });
  try {
    const r = await select(w.args);
    const c1 = rowsOf(r, "C1");
    assert.equal(c1.E5.verdict, "fail"); assert.match(c1.E5.reason, /does not exist/);
    for (const k of ["E1", "E2", "E3", "E6"]) assert.match(c1[k].reason, /^not run: /, k);
    assert.match(rowsOf(r, "C2").E5.reason, /no local clone/);
    assert.match(rowsOf(r, "C3").E5.reason, /40-character/);
    assert.equal(r.result.status, "fewer_than_three");
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test("F4 network attempt: a JS module calling fetch and a Python module importing socket fail E3; the script itself never reaches the network", async () => {
  const w = world({ repos: { "o/net": { "LICENSE": MIT, "n.mjs": 'export function calc(i) { fetch("https://example.invalid/"); return { y: 1 }; }\n', "n.py": "import socket\ndef calc(i):\n    return {'y': 1}\n" } },
    candidates: [{ id: "D1", repository: "o/net", module: "n.mjs" }, { id: "D2", repository: "o/net", module: "n.py", language: "Python" }], rows: [{ id: "D1" }, { id: "D2" }] });
  try {
    const r = await select(w.args);
    assert.equal(rowsOf(r, "D1").E3.verdict, "fail"); assert.match(rowsOf(r, "D1").E3.reason, /"fetch" is not allowed/);
    assert.equal(rowsOf(r, "D2").E3.verdict, "fail"); assert.match(rowsOf(r, "D2").E3.reason, /import of "socket" is not allowed/);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
  // static: no network module, no fetch, and every git call goes through GIT_OFFLINE_ARGS (protocol.allow=never)
  for (const f of ["lib/relay-audit-select.mjs", "relay-audit-select.mjs", "relay-audit-select-py.py"]) {
    const src = readFileSync(join(ROOT, "scripts", f), "utf8");
    assert.doesNotMatch(src, /node:(http|https|net|dns|tls|dgram)|\bfetch\(|import (socket|urllib|http)|from (socket|urllib|http)/, f);
  }
  const lib = readFileSync(join(ROOT, "scripts/lib/relay-audit-select.mjs"), "utf8");
  assert.equal(lib.match(/spawnSync\("git"/g).length, 1);
  assert.match(lib, /spawnSync\("git", \[\.\.\.GIT_OFFLINE_ARGS,/);
  assert.ok(GIT_OFFLINE_ARGS.includes("protocol.allow=never"));
  assert.ok(fetchCommands({ candidates: [{ repository: "o/r", commit: "a".repeat(40) }] }, "/x")[0].startsWith("git init"));
});

test("F5 missing required value: E4/E7/E8 left empty, a list field missing, or a required flag absent are refused", async () => {
  const base = { repos: { "o/mit": { "LICENSE": MIT, "m.mjs": TINY_JS } }, candidates: [{ id: "E1", repository: "o/mit", module: "m.mjs" }] };
  for (const [row, re] of [[{ id: "E1", e8: undefined }, /e8 is required/], [{ id: "E1", e7: { ...rec, reason: " " } }, /e7.reason is required/], [{ id: "E1", e4: rec }, /e4.citation is required/], [{ id: "E1", entry: "" }, /entry is required/]]) {
    const w = world({ ...base, rows: [row] });
    try { await assert.rejects(select(w.args), re); } finally { rmSync(w.dir, { recursive: true, force: true }); }
  }
  const w = world({ ...base, rows: [{ id: "E1" }] });
  try {
    for (const k of ["K", "tableShare", "censusSeed", "sample", "maxExposureRate", "timeoutMs", "reposDir"]) await assert.rejects(select({ ...w.args, [k]: undefined }), /is required/, k);
    const list = JSON.parse(w.args.listBytes); delete list.candidates[0].rule_making_body; const t = JSON.stringify(list);
    await assert.rejects(select({ ...w.args, listBytes: Buffer.from(t), listSha256: sha256(t) }), /rule_making_body is required/);
    const mat = JSON.parse(w.args.materialsBytes); mat.rows = [];
    await assert.rejects(select({ ...w.args, materialsBytes: Buffer.from(JSON.stringify(mat)) }), /no row for candidate "E1"/);
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
  const cli = spawnSync(process.execPath, [join(ROOT, "scripts/relay-audit-select.mjs"), "select", "--test-only", "--list", join(MOCK_DIR, "MOCK-LIST.json")], { encoding: "utf8" });
  assert.equal(cli.status, 2); assert.match(cli.stderr, /--list-sha256 is required \(no default\)/);
  const noK = spawnSync(process.execPath, [join(ROOT, "scripts/relay-audit-select.mjs"), "select", "--test-only", "--list", "x", "--list-sha256", "x", "--seed", "s", "--materials", join(MOCK_DIR, "MOCK-MATERIALS.json"), "--materials-dir", "x", "--repos", "x", "--census-seed", "c", "--out", "/tmp/never-written.json"], { encoding: "utf8" });
  assert.equal(noK.status, 2); assert.match(noK.stderr, /--K is required/);
});

test("F6 two bodies not met: three eligible from one body stop at two, the third is passed over with the reason", async () => {
  const w = world({ repos: { "o/mit": { "LICENSE": MIT, "m.mjs": TINY_JS } },
    candidates: ["F1", "F2", "F3", "F4"].map((id) => ({ id, repository: "o/mit", module: "m.mjs" })),
    rows: ["F1", "F2", "F3", "F4"].map((id) => ({ id, reading: { path: "r.mjs", sha256: sha256(TINY_READING_JS), function: "reading", by: "test" } })),
    readings: { "r.mjs": TINY_READING_JS } });
  try {
    const r = await select(w.args);
    assert.equal(r.result.status, "fewer_than_three");
    assert.equal(r.result.chosen.length, 2);
    const skipped = r.result.walk.filter((x) => x.outcome === "skip");
    assert.equal(skipped.length, 2);
    for (const s of skipped) assert.match(s.reason, /two-body rule/);
    assert.match(r.result.note, /\(A\) or \(B\)/);
    // a candidate from a second body completes the three
    const list = JSON.parse(w.args.listBytes); list.candidates[3].rule_making_body = "Body B"; const t = JSON.stringify(list);
    const mat = JSON.parse(w.args.materialsBytes); mat.list_sha256 = sha256(t);
    const r2 = await select({ ...w.args, listBytes: Buffer.from(t), listSha256: sha256(t), materialsBytes: Buffer.from(JSON.stringify(mat)) });
    assert.equal(r2.result.status, "selected"); assert.ok(r2.result.chosen.includes("F4"));
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test("a rule reading below K skips the candidate (E6R); Ruby is refused at E3 under D9 A; an adapter's made_from must be the closure", async () => {
  const w = world({ repos: { "o/mit": { "LICENSE": MIT, "m.mjs": TINY_JS, "x.rb": "def calc(i) 1 end\n", "p.py": TINY_PY } },
    candidates: [{ id: "G1", repository: "o/mit", module: "m.mjs" }, { id: "G2", repository: "o/mit", module: "x.rb", language: "Ruby" }, { id: "G3", repository: "o/mit", module: "p.py", language: "Python" }],
    rows: [{ id: "G1", reading: { path: "r.mjs", sha256: sha256(TINY_READING_JS), function: "nothing", by: "test" } }, { id: "G2" }, { id: "G3", runnable: { kind: "adapter", language: "python", path: "a.py", sha256: sha256(TINY_PY), made_from: ["other.py"], recipe: "test" } }],
    readings: { "r.mjs": TINY_READING_JS, "a.py": TINY_PY } });
  try {
    const r = await select(w.args);
    const g1 = r.result.checks.find((c) => c.candidate === "G1" && c.check === "E6R");
    assert.equal(g1.verdict, "fail"); assert.equal(g1.evidence.largest_K, 0);
    assert.match(r.result.walk.find((x) => x.id === "G1").reason, /below K/);
    assert.match(rowsOf(r, "G2").E3.reason, /no registered runtime for language "Ruby"/);
    assert.match(rowsOf(r, "G3").E2.reason, /made_from list is not the module's local closure/);
    assert.equal(rowsOf(r, "G3").E3.verdict, "pass");
  } finally { rmSync(w.dir, { recursive: true, force: true }); }
});

test("V4 and pins: a TEST-ONLY list on the real path, a real list on the test path, a wrong list pin, a duplicate key and a wrong file pin are refused", async () => {
  assert.throws(() => loadList(MOCK_LIST, { pin: MOCK_LIST_SHA, testOnly: false }), /V4/);
  assert.throws(() => loadList(MOCK_LIST, { pin: "0".repeat(64), testOnly: true }), /is not the pinned/);
  const real = JSON.parse(MOCK_LIST); delete real.test_only; const rt = JSON.stringify(real);
  assert.throws(() => loadList(rt, { pin: sha256(rt), testOnly: true }), /test_only: true/);
  const dup = MOCK_LIST.toString().replace('"schema": "omnarai-relay-audit-candidate-list/1.0",', '"schema": "omnarai-relay-audit-candidate-list/1.0", "schema": "x",');
  assert.throws(() => loadList(dup, { pin: sha256(dup), testOnly: true }), /duplicate|Duplicate/);
  const mat = JSON.parse(MOCK_MATERIALS); mat.rows[0].reading.sha256 = "0".repeat(64);
  assert.throws(() => loadMaterials(JSON.stringify(mat), { listSha256: MOCK_LIST_SHA, ids: ["M01", "M02", "M03", "M04", "M05", "M06"], testOnly: true, dir: MOCK_DIR }), /is not the pinned/);
  await assert.rejects(select({ listBytes: MOCK_LIST, listSha256: MOCK_LIST_SHA, seed: "short", materialsBytes: MOCK_MATERIALS, materialsDir: MOCK_DIR, reposDir: "/x", testOnly: false, ...CENSUS }), /V4/);
});
