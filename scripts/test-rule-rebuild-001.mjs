// Tests for the rule-rebuild-001 kit (scripts/lib/rule-rebuild-001.mjs, scripts/rule-rebuild-001.mjs). Hermetic: no
// network, no key, no model call; the two implementers are TEST-ONLY fakes (scripts/fixtures/rule-rebuild-001/).
//   node --test scripts/test-rule-rebuild-001.mjs
// C1-C6 are the six fake-network controls round 37 item 8A names, each with its one expected outcome; P are the packet
// checks; S the runner's sandbox; V1-V8 the verifier contract.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as R from "./lib/rule-rebuild-001.mjs";
import * as F from "./fixtures/rule-rebuild-001/fake-network.mjs";
import { packetsIndex } from "./rule-rebuild-001.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(ROOT, "scripts/rule-rebuild-001.mjs");
const FX = path.join(ROOT, "scripts/fixtures/rule-rebuild-001");
const KIT = path.join(ROOT, "research/open-work/rule-rebuild-001");
const K = R.loadKit();
const TEST_VALUES = JSON.parse(fs.readFileSync(path.join(FX, "values.TEST-ONLY.json"), "utf8"));
const vals = (over = {}) => ({ ...structuredClone(TEST_VALUES), ...over });
const packetsFor = (v) => R.buildPackets(K, { ruleFiles: v.rule_files, comparedFieldsValue: v.compared_fields });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rr001-test-"));
const WRAP = F.asReply(F.wrapCodeProgram(K));
const program = (body) => F.asReply(`import fs from "node:fs";\nconst inp = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));\n${body}`);
const PRINT_NULLS = `process.stdout.write(JSON.stringify(Object.fromEntries(inp.output_fields.map((f) => [f, null]))));`;
function runWith({ values = vals(), programFor = () => WRAP, edit = null } = {}) {
  const packets = packetsFor(values);
  const replies = F.allReplies(packets, programFor);
  if (edit) edit(replies);
  const dir = F.writeReplies(tmp(), { packets, replies });
  return { table: R.runAll(K, { values, repliesDir: dir, testOnly: true }), dir };
}
const rowsOf = (t, vid) => t.rows.filter((r) => r.verifier_id === vid).map((r) => r.row);
const writeJSON = (f, v) => { fs.writeFileSync(f, `${JSON.stringify(v, null, 1)}\n`); return f; };
const cli = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
const CRUX = 7, LEG = 2;

// ── The six controls ───────────────────────────────────────────────────────────────────────────────────────────────
test("C1 a fake wrapping the verifier's code gives TEXT SUFFICES on all 9 rows", () => {
  const { table } = runWith();
  assert.equal(table.rows.length, 9);
  assert.deepEqual(table.rows.map((r) => r.receipt_id), K.sample.map((s) => s.receipt_id));
  assert.ok(table.rows.every((r) => r.row === "TEXT SUFFICES"), JSON.stringify(table.counts));
  assert.equal(table.result, "PASS");
  assert.ok(table.rows.every((r) => r.cells.length > 0 && r.cells.every((c) => c.A_equals_record && c.B_equals_record && c.A_equals_B)));
});

test("C2 a value flipped in both fakes gives CODE DEPARTS on that verifier only", () => {
  const flipped = F.asReply(F.wrapCodeProgram(K, { flip: { verifier_id: "crux-reask", field: "result" } }));
  const { table } = runWith({ programFor: () => flipped });
  assert.deepEqual(rowsOf(table, "crux-reask"), Array(CRUX).fill("CODE DEPARTS"));
  assert.deepEqual([...rowsOf(table, "legibility-001"), ...rowsOf(table, "legibility-001-rerun")], Array(LEG).fill("TEXT SUFFICES"));
  assert.equal(table.result, "FAIL");
  // and on a legibility verifier alone
  const f2 = F.asReply(F.wrapCodeProgram(K, { flip: { verifier_id: "legibility-001", field: "score.Claude" } }));
  const t2 = runWith({ programFor: () => f2 }).table;
  assert.deepEqual(t2.rows.map((r) => r.row), t2.rows.map((r) => (r.verifier_id === "legibility-001" ? "CODE DEPARTS" : "TEXT SUFFICES")));
});

test("C3 a value flipped in one fake gives TEXT AMBIGUOUS on that verifier only", () => {
  const flipped = F.asReply(F.wrapCodeProgram(K, { flip: { verifier_id: "crux-reask", field: "result" } }));
  const { table } = runWith({ programFor: (imp) => (imp === "B" ? flipped : WRAP) });
  assert.deepEqual(rowsOf(table, "crux-reask"), Array(CRUX).fill("TEXT AMBIGUOUS"));
  assert.deepEqual([...rowsOf(table, "legibility-001"), ...rowsOf(table, "legibility-001-rerun")], Array(LEG).fill("TEXT SUFFICES"));
  assert.equal(table.result, "FAIL");
});

test("C4 an empty reply gives NOT REBUILT", () => {
  const { table } = runWith({ programFor: (imp, vid) => (imp === "A" && vid === "legibility-001-rerun" ? "" : WRAP) });
  const row = table.rows.find((r) => r.verifier_id === "legibility-001-rerun");
  assert.equal(row.row, "NOT REBUILT");
  assert.deepEqual(row.why, { A: "empty reply", B: null });
  assert.equal(table.rows.filter((r) => r.row === "TEXT SUFFICES").length, 8);
  assert.equal(table.result, "INCONCLUSIVE"); // 1 of 9 NOT REBUILT > L = 0
  const atL = runWith({ values: vals({ not_rebuilt_limit: 0.2 }), programFor: (imp, vid) => (imp === "A" && vid === "legibility-001-rerun" ? "" : WRAP) }).table;
  assert.equal(atL.result, "PASS");
});

test("C5 a leaked line is refused", () => {
  const codeLine = K.at("611dee567fc7b776e8775d20a61517ee991fe3de", "scripts/lib/crux-core.mjs").bytes.toString("utf8").split("\n").find((l) => l.trim().length >= 60 && /scoreAdvance/.test(l));
  assert.ok(codeLine);
  const target = K.kit.verifiers["crux-reask"].rule_files["named-registrations"][0];
  const leakyK = { ...K, at: (c, p) => (p === target.path ? { ...K.at(c, p), bytes: Buffer.concat([K.at(c, p).bytes, Buffer.from(`\n${codeLine}\n`)]) } : K.at(c, p)) };
  assert.throws(() => R.buildPacket(leakyK, "crux-reask", { ruleFiles: "named-registrations", comparedFieldsValue: "all" }), /holds 1 line\(s\) of its verifier's code/);
  // the scan reads every string in the packet, a first record included, and only lines of 40+ characters count
  const p = R.buildPacket(K, "crux-reask", { ruleFiles: "named-registrations", comparedFieldsValue: "all" }).packet;
  const q = structuredClone(p); q.cases[0].inputs[0].first_record.text += `\n   ${codeLine.trim()}   `;
  assert.equal(R.leakScan(K, "crux-reask", q).length, 1);
  const short = structuredClone(p); short.cases[0].inputs[0].first_record.text += "\nconst X = 1;";
  assert.equal(R.leakScan(K, "crux-reask", short).length, 0);
});

test("C6 two runs are byte-identical (CLI, fresh process each)", () => {
  const values = vals();
  const packets = packetsFor(values);
  const dir = F.writeReplies(tmp(), { packets, replies: F.allReplies(packets, () => WRAP) });
  const vf = writeJSON(path.join(tmp(), "values.json"), values);
  const a = cli(["run", "--values", vf, "--replies", dir, "--test-only"]);
  const b = cli(["run", "--values", vf, "--replies", dir, "--test-only"]);
  assert.equal(a.status, 0, a.stderr);
  assert.equal(b.status, 0, b.stderr);
  assert.equal(a.stdout, b.stdout);
  const t = JSON.parse(a.stdout);
  assert.equal(t.result, "PASS");
  assert.doesNotMatch(a.stdout, /rr001-|\/tmp\/|T\d\d:\d\d:\d\d\.\d{3}Z"(?!,\n "decided)/);
  process.stdout.write(`# C6 two-run table sha256 ${R.sha256(a.stdout)} ${R.sha256(b.stdout)}\n`);
});

// ── Packets ────────────────────────────────────────────────────────────────────────────────────────────────────────
test("P1 the committed packets and index are what the builder builds, and every one passes the leak scan", () => {
  const { index, files } = packetsIndex(K);
  assert.equal(fs.readFileSync(path.join(KIT, "packets/index.json"), "utf8"), `${JSON.stringify(index, null, 1)}\n`);
  for (const [f, text] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(KIT, "packets", f), "utf8"), text, f);
  assert.deepEqual(fs.readdirSync(path.join(KIT, "packets")).sort(), [...Object.keys(files), "index.json"].sort());
  for (const opt of Object.values(index.options)) for (const [vid, p] of Object.entries(opt)) if (!p.no_written_rule) assert.equal(R.leakScan(K, vid, JSON.parse(files[p.file])).length, 0);
});

test("P2 a packet holds no code, receipt, result, scope note, record role or computed field", () => {
  const { files } = packetsIndex(K);
  const receiptIds = K.receipts.map((r) => r.receipt_id);
  for (const [f, text] of Object.entries(files)) {
    for (const id of receiptIds) assert.ok(!text.includes(id), `${f} names ${id}`);
    for (const s of K.sample) assert.ok(!text.includes(s.receipt_sha256), `${f} holds a receipt hash`);
    assert.ok(!/"scope_note"|"receipt_sha256"|"verdict"/.test(text), f);
    const p = JSON.parse(text);
    for (const c of p.cases) for (const x of c.inputs) {
      assert.ok(!["core", "adapter", "results", "score", "cells", "binding"].includes(x.role), `${f}: role ${x.role}`);
      const removed = K.kit.input_fields_removed[p.verifier_id]?.[x.role] || [];
      for (const k of removed) assert.ok(!x.fields.some((fl) => fl.startsWith(`[].${k}:`) || fl.startsWith(`[].${k}[`)) && !Object.hasOwn(x.first_record, k), `${f}: ${x.role}.${k}`);
    }
    for (const rf of p.rule_files) assert.ok(!/\.mjs$/.test(rf.path), `${f}: ${rf.path} is code`);
  }
});

test("P5 a rule-file paragraph that names a compared receipt is withheld, and a packet still naming one is refused", () => {
  const id = K.sample[3].receipt_id;
  const w = R.withhold(K, `keep this\n\nthe run reproduces receipt ${id}.\nsecond line\n\nkeep that`);
  assert.equal(w.text, "keep this\n\n[paragraph withheld by the kit: it names a receipt this run compares (lines 3-4)]\n\nkeep that");
  assert.deepEqual(w.withheld, [{ lines: "3-4", why: "names a receipt this run compares" }]);
  assert.equal(R.withhold(K, "nothing here").withheld, undefined);
  const crux = R.buildPacket(K, "crux-reask", { ruleFiles: "named-registrations", comparedFieldsValue: "all" }).packet;
  const r3 = crux.rule_files.find((f) => f.path.includes("relay001-p1-r3/preregistration.md"));
  assert.deepEqual(r3.withheld, [{ lines: "28-30", why: "names a receipt this run compares" }]);
  assert.equal(r3.sha256, K.at(r3.commit, r3.path).sha256); // the original file's sha256 is kept
  assert.deepEqual(R.receiptScan(K, JSON.stringify(crux)), []);
  assert.deepEqual(R.receiptScan(K, `x ${K.sample[0].receipt_sha256} y ${id}`).length, 2);
});

test("P3 registration-only: crux-reask has no written rule, so no packet, no call, its 7 rows NOT REBUILT", () => {
  const values = vals({ rule_files: "registration-only", not_rebuilt_limit: 0.5 });
  const packets = packetsFor(values);
  assert.equal(packets["crux-reask"].no_written_rule, true);
  const { table } = runWith({ values });
  assert.deepEqual(rowsOf(table, "crux-reask"), Array(CRUX).fill("NOT REBUILT"));
  assert.ok(table.rows.filter((r) => r.verifier_id === "crux-reask").every((r) => r.why.A === "no written rule (no call)"));
  assert.equal(table.result, "INCONCLUSIVE"); // 7/9 > 0.5
  assert.equal(table.packets["crux-reask"], "no-written-rule");
  // a reply for a verifier with no written rule is refused: no call may be made for it
  const dir = F.writeReplies(tmp(), { packets: { ...packets, "crux-reask": { sha256: "0".repeat(64) } }, replies: { A: { "crux-reask": WRAP }, B: {} } });
  assert.throws(() => R.runAll(K, { values, repliesDir: dir, testOnly: true }), /has no written rule, so no call may be made/);
});

test("P4 rule-outcomes drops the code-hash and checker-diagnostic fields, and nothing else", () => {
  const all = R.buildPacket(K, "crux-reask", { ruleFiles: "named-registrations", comparedFieldsValue: "all" }).packet;
  const ro = R.buildPacket(K, "crux-reask", { ruleFiles: "named-registrations", comparedFieldsValue: "rule-outcomes" }).packet;
  const dropped = new Set(all.cases.flatMap((c) => c.output_fields).filter((f) => !ro.cases.flatMap((x) => x.output_fields).includes(f)));
  assert.deepEqual([...dropped].sort(), ["adapter_file_sha256", "adapter_sha256", "core_file_sha256", "replies_reparsed_differ", "rules_sha256"]);
  const { table } = runWith({ values: vals({ compared_fields: "rule-outcomes" }) });
  assert.ok(table.rows.every((r) => r.row === "TEXT SUFFICES"));
});

// ── The runner's sandbox ───────────────────────────────────────────────────────────────────────────────────────────
const oneVerifier = (reply) => runWith({ programFor: (imp, vid) => (vid === "legibility-001-rerun" ? reply : WRAP) }).table.rows.find((r) => r.verifier_id === "legibility-001-rerun");
test("S1 a program that reaches for the network, a child process or a file outside its folder is NOT REBUILT", () => {
  for (const body of [
    `await fetch("https://example.com"); ${PRINT_NULLS}`,
    `await import("node:net"); ${PRINT_NULLS}`,
    `await import("node:https"); ${PRINT_NULLS}`,
    `const { createRequire } = await import("node:module"); createRequire(import.meta.url)("http"); ${PRINT_NULLS}`,
    `await import("node:child_process"); ${PRINT_NULLS}`,
    `fs.readFileSync("/etc/hostname"); ${PRINT_NULLS}`,
    `fs.writeFileSync("/tmp/rr001-escape", "x"); ${PRINT_NULLS}`,
    `process.binding("tcp_wrap"); ${PRINT_NULLS}`,
  ]) {
    const r = oneVerifier(program(body));
    assert.equal(r.row, "NOT REBUILT", body);
    assert.match(r.why.A, /^crashed \(exit code \d+\)$/, body);
  }
  assert.ok(!fs.existsSync("/tmp/rr001-escape"));
});
test("S2 time limit, output cap, malformed output and missing fields are NOT REBUILT with a fixed reason", () => {
  const cases = [
    [`for (;;) {}`, "timed out", { time_limit_ms: 1500 }],
    [`process.stdout.write("x".repeat(2000));`, "output over the cap", { output_cap_bytes: 1000 }],
    [`process.stdout.write("not json");`, "output is not one JSON value"],
    [`process.stdout.write('{"result":"fail","result":"pass"}');`, "output has a duplicate key"],
    [`process.stdout.write("[1,2]");`, "output is not a JSON object"],
    [`process.stdout.write(JSON.stringify({ result: "fail" }));`, /^output lacks field\(s\): complete_families, /],
    [`process.exit(3);`, "crashed (exit code 3)"],
  ];
  for (const [body, why, over] of cases) {
    const values = vals(over || {});
    const r = runWith({ values, programFor: (imp, vid) => (vid === "legibility-001-rerun" && imp === "A" ? program(body) : WRAP) }).table.rows.find((x) => x.verifier_id === "legibility-001-rerun");
    assert.equal(r.row, "NOT REBUILT", body);
    if (why instanceof RegExp) assert.match(r.why.A, why); else assert.equal(r.why.A, why);
  }
});
test("S3 a reply must hold exactly one js block", () => {
  assert.deepEqual(R.extractProgram("no code here"), { ok: false, reason: "no js code block in the reply" });
  assert.equal(R.extractProgram("```js\na\n```\n```js\nb\n```").ok, false);
  assert.equal(R.extractProgram("```python\nprint(1)\n```").ok, false);
  assert.deepEqual(R.extractProgram("text\n```javascript\nconsole.log(1)\n```\nmore"), { ok: true, program: "console.log(1)\n" });
  const r = runWith({ programFor: (imp, vid) => (vid === "crux-reask" && imp === "B" ? "Here are two:\n```js\n1\n```\n```js\n2\n```" : WRAP) }).table;
  assert.deepEqual(rowsOf(r, "crux-reask"), Array(CRUX).fill("NOT REBUILT"));
});
test("S4 no reply at all is NOT REBUILT, not a refusal", () => {
  const t = runWith({ edit: (r) => { delete r.A["legibility-001"]; } }).table;
  assert.deepEqual(t.rows.find((x) => x.verifier_id === "legibility-001").why, { A: "no reply", B: null });
});

// ── The verifier contract, V1-V8 ───────────────────────────────────────────────────────────────────────────────────
test("V1 the real path refuses unless the built packets and the kit's files equal the curator's pins", () => {
  const real = vals({ pins: { packets: {}, kit_files: {} } }); delete real.test_only;
  const dir = F.writeReplies(tmp(), { packets: packetsFor(real), replies: { A: {}, B: {} }, testOnly: false });
  assert.throws(() => R.runAll(K, { values: real, repliesDir: dir }), /pins\.packets\.crux-reask is null; the built packet is [0-9a-f]{64} \(V1\)/);
  const packets = packetsFor(real);
  real.pins.packets = Object.fromEntries(Object.entries(packets).map(([k, p]) => [k, p.sha256]));
  assert.throws(() => R.runAll(K, { values: real, repliesDir: dir }), /pins\.kit_files\["scripts\/lib\/rule-rebuild-001\.mjs"\] is not [0-9a-f]{64} \(V1\)/);
  // a reply to another packet is refused, and a frozen file that no longer matches the lock stops the kit
  const v = vals();
  const d2 = F.writeReplies(tmp(), { packets: { ...packetsFor(v), "crux-reask": { sha256: "f".repeat(64) } }, replies: { A: { "crux-reask": WRAP }, B: {} } });
  assert.throws(() => R.runAll(K, { values: v, repliesDir: d2, testOnly: true }), /answers packet f{64}, not the built packet/);
  const copy = tmp(); fs.cpSync(KIT, copy, { recursive: true });
  fs.appendFileSync(path.join(copy, "frozen/reference/rows.jsonl"), " ");
  assert.throws(() => R.loadKit(copy), /frozen\/reference\/rows\.jsonl hashes [0-9a-f]{64}, the lock says/);
});
test("V2 the table's rows and result are recomputed from its own cells; a changed label or result is refused", () => {
  const { table } = runWith();
  assert.equal(R.verifyTable(table).result, "PASS");
  const t1 = structuredClone(table); t1.rows[0].cells[0].A_equals_record = false; t1.rows[0].cells[0].A_equals_B = false;
  assert.throws(() => R.verifyTable(t1), /row says TEXT SUFFICES, its cells give TEXT AMBIGUOUS/);
  const t2 = structuredClone(table); t2.result = "FAIL";
  assert.throws(() => R.verifyTable(t2), /table says FAIL, its rows give PASS/);
});
test("V3 the kit runs on exactly the sample's 9 receipts, in order, each with one REPRODUCED reference row", () => {
  assert.deepEqual(K.receipts.map((r) => r.receipt_id), K.sample.map((s) => s.receipt_id));
  const copy = tmp(); fs.cpSync(KIT, copy, { recursive: true });
  const rf = path.join(copy, "frozen/receipts.json");
  const rec = JSON.parse(fs.readFileSync(rf, "utf8")); rec.pop(); fs.writeFileSync(rf, `${JSON.stringify(rec, null, 1)}\n`);
  const lf = path.join(copy, "frozen/lock.json"); const lock = JSON.parse(fs.readFileSync(lf, "utf8"));
  lock.files.find((x) => x.file === "receipts.json").sha256 = R.sha256(fs.readFileSync(rf)); fs.writeFileSync(lf, JSON.stringify(lock));
  assert.throws(() => R.loadKit(copy), /not the sample's 9 receipts in order \(V3\)/);
});
test("V4 TEST-ONLY values and fake replies are refused on the real path; real files are refused under --test-only", () => {
  const dir = F.writeReplies(tmp(), { packets: packetsFor(vals()), replies: { A: {}, B: {} } });
  assert.throws(() => R.runAll(K, { values: vals(), repliesDir: dir }), /TEST-ONLY values file is refused on the real path \(V4\)/);
  const real = vals(); delete real.test_only;
  assert.throws(() => R.runAll(K, { values: real, repliesDir: dir, testOnly: true }), /runs only with a values file marked test_only/);
  const v = vals(); const packets = packetsFor(v);
  real.pins = { packets: Object.fromEntries(Object.entries(packets).map(([k, p]) => [k, p.sha256])), kit_files: Object.fromEntries(R.KIT_FILES.map((f) => [f, R.sha256(fs.readFileSync(path.join(ROOT, f)))])) };
  assert.throws(() => R.runAll(K, { values: real, repliesDir: dir }), /TEST-ONLY \(fake\) replies are refused on the real path \(V4\)/);
});
test("V5 a reply received before the curator set the values is refused", () => {
  const v = vals();
  const packets = packetsFor(v);
  const dir = F.writeReplies(tmp(), { packets, replies: F.allReplies(packets, () => WRAP), receivedAt: "2026-12-31T23:59:59.000Z" });
  assert.throws(() => R.runAll(K, { values: v, repliesDir: dir, testOnly: true }), /is not after the curator's decided_at 2027-01-01T00:00:00.000Z \(V5\)/);
});
test("V6 every row carries each compared field's record and both programs' values, and the table carries every hash it ran on", () => {
  const { table } = runWith();
  for (const r of table.rows) {
    const rec = K.receipts.find((x) => x.receipt_id === r.receipt_id);
    assert.deepEqual(r.cells.map((c) => c.field), R.comparedFields(K, rec, "all").map((f) => f.name));
    for (const c of r.cells) for (const k of ["record", "A", "B", "A_equals_record", "B_equals_record", "A_equals_B"]) assert.ok(Object.hasOwn(c, k));
  }
  assert.ok(/^[0-9a-f]{64}$/.test(table.replies_manifest_sha256) && /^[0-9a-f]{64}$/.test(table.values_sha256));
  assert.deepEqual(Object.keys(table.programs).sort(), ["A|crux-reask", "A|legibility-001", "A|legibility-001-rerun", "B|crux-reask", "B|legibility-001", "B|legibility-001-rerun"]);
  assert.ok(Object.values(table.packets).every((h) => /^[0-9a-f]{64}$/.test(h)));
});
test("V7 the committed values.json has every curator value null, and the real path refuses it, naming each", () => {
  const v = JSON.parse(fs.readFileSync(path.join(KIT, "values.json"), "utf8"));
  for (const k of Object.keys(R.VALUE_KEYS)) assert.equal(v[k], null, k);
  const r = cli(["check-values", "--values", path.join(KIT, "values.json")]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, new RegExp(`curator values not set \\(they have no default; V7\\): ${Object.keys(R.VALUE_KEYS).join(", ")}`));
  const run = cli(["run", "--values", path.join(KIT, "values.json"), "--replies", tmp()]);
  assert.equal(run.status, 2);
  assert.match(cli(["run", "--values", path.join(KIT, "values.json")]).stderr, /--replies is required; it has no default \(V7\)/);
  for (const [k, bad, re] of [["route", "free", /values\.route = "free" is not one of/], ["implementer_families", ["FAKE-A", "FAKE-A"], /two different families/], ["implementer_families", ["FAKE-A", "Anthropic"], /Anthropic may not write the programs/], ["implementer_families", ["FAKE-A", "FAKE-BUILDER"], /FAKE-BUILDER may not write the programs/], ["not_rebuilt_limit", 2, /share from 0 to 1/], ["time_limit_ms", 0, /positive integer/]]) {
    assert.throws(() => R.checkValues(vals({ [k]: bad }), { testOnly: true }), re, k);
  }
  assert.throws(() => R.checkValues({ ...vals(), extra: 1 }, { testOnly: true }), /unknown field "extra"/);
});
test("V8 malformed JSON and duplicate keys are refused in values, manifests and kit files", () => {
  const f = path.join(tmp(), "v.json");
  fs.writeFileSync(f, fs.readFileSync(path.join(FX, "values.TEST-ONLY.json"), "utf8").replace('"route": "team-seats",', '"route": "team-seats",\n "route": "api-paid",'));
  const r = cli(["check-values", "--values", f, "--test-only"]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /duplicate key "route"/);
  const dir = F.writeReplies(tmp(), { packets: packetsFor(vals()), replies: { A: {}, B: {} } });
  fs.writeFileSync(path.join(dir, "manifest.json"), fs.readFileSync(path.join(dir, "manifest.json"), "utf8").replace('"schema"', '"schema": "x",\n "schema"'));
  assert.throws(() => R.runAll(K, { values: vals(), repliesDir: dir, testOnly: true }), /duplicate key "schema"/);
  assert.equal(cli(["verify-frozen", "--bogus"]).status, 2);
});
