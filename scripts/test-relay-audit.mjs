// Tests for the relay audit core and runner (DRAFT, not registered; DL-0072).
// Run: node --test scripts/test-relay-audit.mjs
// Everything runs on the TEST-ONLY practice module (scripts/fixtures/relay-audit/practice-fare). No network, no model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseStrictJson, canonical, exactOutputProblems, seededRandom, schemaProblems, inputProblems, sampleInputs, tokenizeJs, findFaultSites, applyFaults, planFaults, parseCandidates, scoreArmRun, refuseTestOnly, sha256 } from "./lib/relay-audit-core.mjs";
import { purityProblems, evaluate, referenceProblems, plantModule, executeCandidates, runUncheckedForTests } from "./lib/relay-audit-run.mjs";

const DIR = new URL("./fixtures/relay-audit/practice-fare/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", DIR), "utf8"));
const source = readFileSync(new URL(manifest.file, DIR), "utf8");
const schema = manifest.input_schema;
const PLANT = { module_id: manifest.module_id, source, entry: manifest.entry, schema, seed: "practice-seed-1", K: 8, sampleSize: 400, maxExposureRate: 0.25, maxTableShare: 1, timeoutMs: 5000, test_only: true }; // TEST ONLY: no table-value cap
const planted = plantModule(PLANT);
const run = (src, inputs) => evaluate({ source: src, entry: "calc", inputs, timeoutMs: 5000 });
const block = (list) => "Here they are.\n```candidates\n" + (typeof list === "string" ? list : JSON.stringify(list)) + "\n```\n";
const BASE = { age: 30, zones: 2, trips_this_week: 3, off_peak: false, concession: "none", weekly_income_cents: 100000 };

// ---------------------------------------------------------------- V8: strict input
test("S1 strict JSON refuses duplicate keys, trailing text and __proto__", () => {
  assert.deepEqual(parseStrictJson('{"a":1,"b":[true,null,"x"]}'), { a: 1, b: [true, null, "x"] });
  assert.throws(() => parseStrictJson('{"a":1,"a":2}'), /duplicate key "a"/);
  assert.throws(() => parseStrictJson('{"a":1} extra'), /after the value/);
  assert.throws(() => parseStrictJson('{"__proto__":1}'), /__proto__/);
  assert.throws(() => parseStrictJson("[1,]"), /strict-json/);
  assert.throws(() => parseStrictJson("NaN"), /strict-json/);
});

test("S2 canonical text sorts keys; outputs must be exact (no fractions)", () => {
  assert.equal(canonical({ b: 1, a: [2, { d: null, c: "x" }] }), '{"a":[2,{"c":"x","d":null}],"b":1}');
  assert.deepEqual(exactOutputProblems({ fare_cents: 250, free: false }), []);
  assert.match(exactOutputProblems({ fare_cents: 12.5 })[0], /not a safe integer/);
  assert.throws(() => canonical(Infinity), /non-finite/);
});

test("S3 schema and input checks: exact keys, types, ranges", () => {
  assert.deepEqual(schemaProblems(schema), []);
  assert.match(schemaProblems({ fields: [{ name: "Bad Name", type: "integer", min: 0, max: 1 }] })[0], /name must match/);
  assert.deepEqual(inputProblems(schema, BASE), []);
  assert.match(inputProblems(schema, { ...BASE, age: 121 })[0], /"age" must be an integer from 0 to 120/);
  assert.match(inputProblems(schema, { ...BASE, age: 30.5 })[0], /"age"/);
  assert.match(inputProblems(schema, { ...BASE, extra: 1 })[0], /unknown field "extra"/);
  const { age, ...missing } = BASE;
  assert.match(inputProblems(schema, missing)[0], /missing field "age"/);
  assert.match(inputProblems(schema, { ...BASE, concession: "vip" })[0], /must be one of/);
});

test("S4 the seeded generator repeats exactly and sampled inputs all pass the schema", () => {
  const a = sampleInputs(schema, seededRandom("x"), 50), b = sampleInputs(schema, seededRandom("x"), 50), c = sampleInputs(schema, seededRandom("y"), 50);
  assert.equal(canonical(a), canonical(b));
  assert.notEqual(canonical(a), canonical(c));
  for (const i of a) assert.deepEqual(inputProblems(schema, i), []);
  assert.throws(() => seededRandom(""), /seed is required/);
});

// ---------------------------------------------------------------- tokens and fault sites
test("T1 the tokenizer skips comments, strings, templates and regular expressions", () => {
  const src = 'const a = 1; // 2 < 3\n/* 4 >= 5 */ const s = "6 && 7"; const t = `8 || 9`; const r = /1+2/g; const q = a / 2;';
  const nums = tokenizeJs(src).filter((k) => k.type === "num").map((k) => k.value);
  assert.deepEqual(nums, ["1", "2"]);
  assert.equal(tokenizeJs(src).filter((k) => k.type === "re").length, 1);
  assert.throws(() => tokenizeJs('const s = "open'), /unterminated string/);
});

test("T2 fault sites: none inside strings or comments, unary minus and array indexes left alone", () => {
  const src = 'export function calc(i) {\n  const x = -i.a; // a < b\n  const s = "a <= b";\n  const y = i.list[0];\n  if (x >= 10 && i.ok) return Math.min(x, 3) + 1;\n  return true;\n}\n';
  const sites = findFaultSites(src);
  assert.deepEqual(sites.map((s) => `${s.line}:${s.original}>${s.replacement}`), ["5:>=>>", "5:10>11", "5:&&>||", "5:min>max", "5:3>4", "5:+>-", "5:1>2", "6:true>false"]);
  const one = applyFaults(src, [sites[0]]);
  assert.ok(one.includes("if (x > 10 && i.ok)"));
  assert.throws(() => applyFaults(src, [sites[0], sites[0]]), /overlapping/);
  assert.throws(() => applyFaults(src.replace(">=", "=="), [sites[0]]), /is not/);
});

test("T3 no fault is planted on an import line", () => {
  const src = 'import { a } from "./x.mjs";\nexport const f = (i) => i.n + 1;\n';
  assert.deepEqual(findFaultSites(src).map((s) => s.line), [2, 2]);
});

// ---------------------------------------------------------------- the runner
test("R1 purity: clock, random, network, process and imports are refused before anything runs", () => {
  for (const [bad, word] of [["export const calc = () => Date.now();", "Date"], ["export const calc = () => Math.random();", "Math.random"], ['export const calc = () => fetch("http://x");', "fetch"], ["export const calc = () => process.env;", "process"], ['import fs from "node:fs"; export const calc = () => 1;', "import"], ["export const calc = (i) => `${i.a}`;", "template"]]) {
    assert.ok(purityProblems(bad).some((p) => p.includes(word)), word);
    assert.throws(() => run(bad, [BASE]), /module refused/);
  }
  assert.deepEqual(purityProblems(source), []);
});

test("R2 the reference is exact and repeatable; inexact, throwing and hanging versions are marked, not trusted", () => {
  const inputs = sampleInputs(schema, seededRandom("r2"), 60);
  assert.deepEqual(referenceProblems({ source, entry: "calc", inputs, timeoutMs: 5000 }), []);
  assert.deepEqual(run("export const calc = (i) => ({ v: i.age / 7 });", [BASE]), ['{"__failed":"inexact-output"}']);
  assert.deepEqual(run("export const calc = (i) => { throw new RangeError(String(i.age)); };", [BASE]), ['{"__failed":"threw:RangeError"}']);
  assert.deepEqual(run("export const other = () => 1;", [BASE]), ['{"__failed":"no-entry"}']);
  assert.deepEqual(run("export const calc = (i) => {", [BASE]), ['{"__failed":"load:SyntaxError"}']);
  const hang = "export const calc = (i) => { while (i.age === 30) {} return 1; };";
  assert.deepEqual(evaluate({ source: hang, entry: "calc", inputs: [{ ...BASE, age: 31 }, BASE], timeoutMs: 700 }), ["1", '{"__failed":"timeout"}']);
});

test("R3 the child process is locked down: it cannot write a file, read outside its folder or start a process", () => {
  const tryIt = (body) => runUncheckedForTests(`import * as fs from "node:fs"; import * as cp from "node:child_process"; export const calc = () => { ${body} return 1; };`, "calc", [BASE], 5000).outputs[0];
  assert.match(tryIt('fs.writeFileSync("/tmp/relay-audit-should-not-exist.txt", "x");'), /"__failed":"threw:/);
  assert.match(tryIt('fs.readFileSync("/etc/hosts", "utf8");'), /"__failed":"threw:/);
  assert.match(tryIt('cp.execSync("echo hi");'), /"__failed":"threw:/);
  assert.equal(tryIt(""), "1");
  assert.deepEqual(run("export const calc = (i) => ({ n: i.age + 1 });", [BASE]), ['{"n":31}']);
});

// ---------------------------------------------------------------- planting
test("P1 planting is deterministic: same seed, same key hash and delivered file; another seed differs", () => {
  const again = plantModule(PLANT), other = plantModule({ ...PLANT, seed: "practice-seed-2" });
  assert.equal(again.key_sha256, planted.key_sha256);
  assert.equal(again.delivered_sha256, planted.delivered_sha256);
  assert.notEqual(other.key_sha256, planted.key_sha256);
  assert.equal(planted.key.faults.length, 8);
  assert.equal(planted.key.test_only, true);
  assert.equal(planted.key.reference_sha256, sha256(source));
});

test("P2 every planted fault is exposed by its witness, sits on its own line, and is not too easy", () => {
  const lines = new Set();
  for (const f of planted.key.faults) {
    assert.deepEqual(inputProblems(schema, f.witness), [], f.id);
    assert.notEqual(run(planted.singles[f.id], [f.witness])[0], run(source, [f.witness])[0], `${f.id} witness must expose it`);
    assert.ok(f.exposed >= 1 && f.exposed / f.sampled <= 0.25, f.id);
    assert.ok(!lines.has(f.line), `${f.id} shares a line`);
    lines.add(f.line);
    assert.equal(source.slice(f.start, f.end), f.original);
  }
  assert.notEqual(planted.delivered, source);
});

test("P3 K, the seed, the exposure rate, the sample size and the timeout have no defaults (V7)", () => {
  for (const drop of ["K", "seed", "maxExposureRate", "maxTableShare", "sampleSize", "timeoutMs"]) {
    const args = { ...PLANT }; delete args[drop];
    assert.throws(() => plantModule(args), /required/, drop);
  }
  assert.throws(() => plantModule({ ...PLANT, K: 40 }), /usable faults found/);
});

test("P4 a fault that breaks the module is rejected, never planted", () => {
  const { rejected } = planFaults({ source, seed: "s", K: 1, maxExposureRate: 1, maxTableShare: 1, exposure: (site) => (site.operator === "constant" ? { exposed: 3, sampled: 10, witness: BASE } : { exposed: 0, sampled: 10, reason: "the fault breaks the module" }) });
  assert.ok(rejected.every((r) => r.reason));
});

// ---------------------------------------------------------------- candidates
test("C1 candidates: exactly one block, strict JSON, data only", () => {
  const ok = { input: BASE, expected: { fare_cents: 340, free: false, basis: "full" }, clause: "1" };
  assert.equal(parseCandidates(block([ok]), schema, { cap: 5 }).candidates[0].status, "ok");
  assert.match(parseCandidates("no block here", schema, { cap: 5 }).problems[0], /found 0/);
  assert.match(parseCandidates(block([ok]) + block([ok]), schema, { cap: 5 }).problems[0], /found 2/);
  assert.match(parseCandidates(block('[{"input":{},"input":{}}]'), schema, { cap: 5 }).problems[0], /duplicate key/);
  assert.match(parseCandidates(block('{"input":1}'), schema, { cap: 5 }).problems[0], /JSON list/);
  assert.throws(() => parseCandidates(block([ok]), schema), /cap is required/);
});

test("C2 candidates: malformed entries are listed and skipped; duplicates and over-cap entries are not scored", () => {
  const good = (age) => ({ input: { ...BASE, age }, expected: { fare_cents: 340, free: false, basis: "full" }, clause: "1" });
  const list = [good(30), { ...good(31), score: 99 }, { ...good(32), expected: 3.5 }, { input: { ...BASE, age: 500 }, expected: 1, clause: "x" }, { ...good(33), clause: " " }, good(30), good(34), good(35), "text"];
  const { candidates } = parseCandidates(block(list), schema, { cap: 2 });
  assert.deepEqual(candidates.map((c) => c.status), ["ok", "malformed", "malformed", "malformed", "malformed", "duplicate", "ok", "over_cap", "malformed"]);
  assert.match(candidates[1].why, /unknown key "score"/);
  assert.match(candidates[2].why, /not a safe integer/);
});

// ---------------------------------------------------------------- scoring
const faultIds = planted.key.faults.map((f) => f.id);
const exec = (candidates) => executeCandidates({ candidates, schema, reference: source, delivered: planted.delivered, singles: planted.singles, entry: "calc", timeoutMs: 5000 });
const refOut = (input) => JSON.parse(run(source, [input])[0]);
const delOut = (input) => JSON.parse(run(planted.delivered, [input])[0]);
const quiet = sampleInputs(schema, seededRandom("quiet"), 300).find((i) => run(planted.delivered, [i])[0] === run(source, [i])[0]);

test("X1 a witness with the reference's output is verified and credits its fault; the score counts distinct faults", () => {
  const exposing = planted.key.faults.filter((f) => run(planted.delivered, [f.witness])[0] !== run(source, [f.witness])[0]);
  assert.ok(exposing.length >= 4);
  const list = exposing.map((f) => ({ input: f.witness, expected: refOut(f.witness), clause: "see rule" }));
  const { candidates } = parseCandidates(block(list), schema, { cap: 50 });
  const s = scoreArmRun({ candidates, outputs: exec(candidates), faultIds });
  assert.equal(s.counts.verified, new Set(list.map((c) => canonical(c.input))).size);
  for (const f of exposing) assert.ok(s.credited.includes(f.id), f.id);
  assert.equal(s.score, s.credited.length);
  assert.ok(s.score <= faultIds.length);
});

test("X2 the four classes: verified, wrong_expected, no_discrepancy, reference_claim", () => {
  const f = planted.key.faults.find((x) => run(planted.delivered, [x.witness])[0] !== run(source, [x.witness])[0]);
  const second = planted.key.faults.find((x) => x.id !== f.id && canonical(x.witness) !== canonical(f.witness) && run(planted.delivered, [x.witness])[0] !== run(source, [x.witness])[0]);
  const other = { ...quiet, zones: quiet.zones === 6 ? 5 : quiet.zones + 1 };
  const quiet2 = run(planted.delivered, [other])[0] === run(source, [other])[0] ? other : null;
  assert.ok(second && quiet2, "fixture inputs");
  const list = [
    { input: f.witness, expected: refOut(f.witness), clause: "c" },            // verified
    { input: second.witness, expected: delOut(second.witness), clause: "c" },  // found a faulty input, stated the faulty output
    { input: quiet, expected: refOut(quiet), clause: "c" },                    // nothing found
    { input: quiet2, expected: { fare_cents: 1, free: false, basis: "full" }, clause: "c" }, // a claim about the reference
  ];
  const { candidates } = parseCandidates(block(list), schema, { cap: 50 });
  const s = scoreArmRun({ candidates, outputs: exec(candidates), faultIds });
  assert.deepEqual(s.rows.map((r) => r.class), ["verified", "wrong_expected", "no_discrepancy", "reference_claim"]);
  assert.ok(s.credited.includes(f.id));
  assert.ok(!s.rows[1].faults_exposed.length && !s.rows[3].faults_exposed.length);
});

test("X3 crediting is once per fault: the same fault exposed twice scores one", () => {
  const f = planted.key.faults.find((x) => x.exposed >= 2);
  const pool = sampleInputs(schema, seededRandom("x3"), 600);
  const r = run(source, pool), one = run(planted.singles[f.id], pool), d = run(planted.delivered, pool);
  const hits = pool.filter((_, j) => one[j] !== r[j] && d[j] !== r[j]).filter((i, j, all) => all.findIndex((x) => canonical(x) === canonical(i)) === j).slice(0, 2);
  assert.equal(hits.length, 2);
  const { candidates } = parseCandidates(block(hits.map((i) => ({ input: i, expected: refOut(i), clause: "c" }))), schema, { cap: 50 });
  const s = scoreArmRun({ candidates, outputs: exec(candidates), faultIds });
  assert.equal(s.counts.verified, 2);
  assert.ok(s.rows[1].faults_exposed.includes(f.id) && !s.rows[1].newly_credited.includes(f.id));
});

test("X4 scoring refuses missing or incomplete outputs rather than guessing (V2)", () => {
  const { candidates } = parseCandidates(block([{ input: BASE, expected: refOut(BASE), clause: "c" }]), schema, { cap: 5 });
  assert.throws(() => scoreArmRun({ candidates, outputs: {}, faultIds }), /missing or incomplete/);
  const o = exec(candidates); delete o[1].faults[faultIds[0]];
  assert.throws(() => scoreArmRun({ candidates, outputs: o, faultIds }), /missing or incomplete/);
  assert.throws(() => scoreArmRun({ candidates, outputs: exec(candidates) }), /faultIds is required/);
});

test("X5 an empty or wholly malformed list scores zero, with every entry accounted for", () => {
  const { candidates } = parseCandidates(block([{ nope: 1 }, 7]), schema, { cap: 5 });
  const s = scoreArmRun({ candidates, outputs: {}, faultIds });
  assert.equal(s.score, 0);
  assert.equal(s.counts.malformed, 2);
});

test("X6 the whole path repeats byte for byte", () => {
  const list = planted.key.faults.map((f) => ({ input: f.witness, expected: refOut(f.witness), clause: "c" }));
  const once = () => { const { candidates } = parseCandidates(block(list), schema, { cap: 50 }); return canonical(JSON.parse(JSON.stringify(scoreArmRun({ candidates, outputs: exec(candidates), faultIds })))); };
  assert.equal(sha256(once()), sha256(once()));
});

// ---------------------------------------------------------------- V4
test("V4 TEST-ONLY material is refused on the real path", () => {
  assert.throws(() => refuseTestOnly(planted.key), /TEST-ONLY material refused/);
  assert.throws(() => refuseTestOnly(manifest, { practice: false }), /TEST-ONLY material refused/);
  refuseTestOnly(planted.key, { practice: true });
  refuseTestOnly({ test_only: false });
});
