// Tests for the rule-rebuild-001 kit (scripts/lib/rule-rebuild-001.mjs, scripts/rule-rebuild-001.mjs). Hermetic: no
// network, no key, no model call; the two implementers are TEST-ONLY fakes (scripts/fixtures/rule-rebuild-001/).
//   node --test scripts/test-rule-rebuild-001.mjs
// C1-C6 are the six fake-network controls round 37 item 8A names, each with its one expected outcome; P are the packet
// checks; S the runner's sandbox; V1-V8 the verifier contract; CL3-CL6 (and P4, P6, S5, S6) the dated clarifications
// RR-CL1-RR-CL6 that round 38 item 8A aligns the kit to; R39a-R39f the registered RR-CL7-RR-CL10 and the two kit facts
// round 39 item 8A names: (a) RR-CL7, (b) RR-CL9, (c) RR-CL8, (d) RR-CL10, (e) the TASK text, (f) the RR-CL6 pin.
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
const SHAPES = TEST_VALUES.field_shapes; // TEST-ONLY: option a for both fields, with placeholder text
const packetsFor = (v) => R.buildPackets(K, { ruleFiles: v.rule_files, fieldShapes: v.field_shapes });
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
  assert.throws(() => R.buildPacket(leakyK, "crux-reask", { ruleFiles: "named-registrations", fieldShapes: SHAPES }), /holds 1 line\(s\) of its verifier's code/);
  // the scan reads every string in the packet, a first record included, and only lines of 40+ characters count
  const p = R.buildPacket(K, "crux-reask", { ruleFiles: "named-registrations", fieldShapes: SHAPES }).packet;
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
  const crux = R.buildPacket(K, "crux-reask", { ruleFiles: "named-registrations", fieldShapes: SHAPES }).packet;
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

test("P4 / CL1 the six fields no written rule defines are never asked for and never compared; there is no \"all\"", () => {
  const SIX = ["receipt.content_sha256", "rules_sha256[score.json]", "adapter_sha256[binding.json]", "adapter_file_sha256[binding.json]", "core_file_sha256[binding.json]", "replies_reparsed_differ"];
  assert.deepEqual([...R.NEVER_COMPARED], SIX);
  assert.deepEqual(K.kit.never_compared.fields, SIX);
  const outNames = ["content_sha256", "rules_sha256", "adapter_sha256", "adapter_file_sha256", "core_file_sha256", "replies_reparsed_differ"];
  // never asked for: no packet case under either rule_files option names one as an output field
  for (const rf of ["registration-only", "named-registrations"]) for (const p of Object.values(R.buildPackets(K, { ruleFiles: rf, fieldShapes: SHAPES }))) if (!p.no_written_rule) {
    for (const c of p.packet.cases) for (const f of c.output_fields) assert.ok(!outNames.includes(f), `${p.packet.verifier_id}: asks for ${f}`);
  }
  // never compared: no cell of any row names one, and every compared field is the comparison rule's, minus the six
  const { table } = runWith();
  for (const r of table.rows) {
    for (const c of r.cells) assert.ok(!SIX.includes(c.field), c.field);
    const rec = K.receipts.find((x) => x.receipt_id === r.receipt_id);
    const v = K.rule.verifiers[rec.verifier_id];
    const all = rec.profile ? v.profiles[rec.profile].fields : v.fields.map((f) => f.name);
    assert.deepEqual(r.cells.map((c) => c.field), all.filter((n) => !SIX.includes(n)));
  }
  assert.deepEqual(table.never_compared, SIX);
  assert.ok(table.rows.every((r) => r.row === "TEXT SUFFICES"));
  // the curator value compared_fields is gone: in values, on the CLI and in kit.json
  assert.ok(!Object.hasOwn(R.VALUE_KEYS, "compared_fields"));
  assert.throws(() => R.checkValues(vals({ compared_fields: "all" }), { testOnly: true }), /unknown field "compared_fields"/);
  assert.match(cli(["packets", "--rule-files", "named-registrations", "--compared-fields", "all"]).stderr, /unknown option --compared-fields/);
  const copy = tmp(); fs.cpSync(KIT, copy, { recursive: true });
  const kf = path.join(copy, "kit.json"); const kit = JSON.parse(fs.readFileSync(kf, "utf8"));
  kit.never_compared.fields.pop(); fs.writeFileSync(kf, `${JSON.stringify(kit, null, 1)}\n`);
  assert.throws(() => R.loadKit(copy), /never_compared is not the six fields RR-CL1 names/);
});

test("P6 / CL1 fact (c): what the crux packet tells a program about per_model's and cells' shape (a question for the curator)", () => {
  const p = R.buildPacket(K, "crux-reask", { ruleFiles: "named-registrations", fieldShapes: SHAPES }).packet;
  const asked = (f) => p.cases.filter((c) => c.output_fields.includes(f)).map((c) => c.case);
  // both are still asked for and compared after RR-CL1: per_model in all 7 crux cases, cells in 6 (not bound-advance)
  assert.equal(asked("per_model").length, 7);
  assert.equal(asked("cells").length, 6);
  // the rule files in the packet never write "per_model" or "cells" as a field and never give either one's JSON shape:
  // the names reach a program only as output-field names; "per model" and "cell(s)" appear only as words in the text
  const ruleText = p.rule_files.map((f) => f.text).join("\n");
  assert.equal((ruleText.match(/per_model/g) || []).length, 0);
  assert.equal((ruleText.match(/"cells"|cells\[|cells\./g) || []).length, 0);
  const words = { per_model: (ruleText.match(/per model/gi) || []).length, cells: (ruleText.match(/\bcells?\b/gi) || []).length };
  assert.ok(words.per_model >= 1 && words.cells >= 1);
  process.stdout.write(`# P6 crux packet: per_model asked in ${asked("per_model").length} cases, cells in ${asked("cells").length}; rule files name per_model 0 times; "per model" ${words.per_model} times, "cell(s)" ${words.cells} times as words; no JSON shape given for either\n`);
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
test("S5 / CL2 malformed, two-value, duplicate-key, array and missing-field output are NOT REBUILT; a wrong type is compared", () => {
  const nr = [
    [`process.stdout.write("{ not json");`, "output is not one JSON value"],
    [`process.stdout.write("{}{}");`, "output is not one JSON value"],
    [`process.stdout.write("");`, "output is not one JSON value"],
    [`const o = Object.fromEntries(inp.output_fields.map((f) => [f, 1])); process.stdout.write(JSON.stringify(o).replace("{", '{"result":"pass",'));`, "output has a duplicate key"],
    [`process.stdout.write(JSON.stringify([Object.fromEntries(inp.output_fields.map((f) => [f, 1]))]));`, "output is not a JSON object"],
    [`process.stdout.write("null");`, "output is not a JSON object"],
    [`process.stdout.write(JSON.stringify(Object.fromEntries(inp.output_fields.slice(1).map((f) => [f, 1]))));`, /^output lacks field\(s\): result$/],
  ];
  for (const [body, why] of nr) {
    const r = runWith({ programFor: (imp, vid) => (vid === "legibility-001-rerun" && imp === "B" ? program(body) : WRAP) }).table.rows.find((x) => x.verifier_id === "legibility-001-rerun");
    assert.equal(r.row, "NOT REBUILT", body);
    assert.deepEqual(r.cells, []);
    if (why instanceof RegExp) assert.match(r.why.B, why, body); else assert.equal(r.why.B, why, body);
  }
  // a value of the wrong type is a value: compared like any other, never NOT REBUILT
  const typed = F.asReply(F.wrapCodeProgram(K, { flip: { verifier_id: "legibility-001", field: "score.Claude", mode: "type" } }));
  const both = runWith({ programFor: () => typed }).table;
  const row = both.rows.find((x) => x.verifier_id === "legibility-001");
  assert.equal(row.row, "CODE DEPARTS");
  const cell = row.cells.find((c) => c.field === "score.Claude[results.json]");
  assert.equal(typeof cell.A, "string");
  assert.equal(cell.A_equals_record, false);
  const one = runWith({ programFor: (imp) => (imp === "A" ? typed : WRAP) }).table;
  assert.equal(one.rows.find((x) => x.verifier_id === "legibility-001").row, "TEXT AMBIGUOUS");
  // a text-recorded number given as a string is compared too (the frozen equality wants a number): not equal
  const scopeTyped = F.asReply(F.wrapCodeProgram(K, { flip: { verifier_id: "crux-reask", field: "hits", mode: "type" } }));
  const t3 = runWith({ programFor: () => scopeTyped }).table;
  const withHits = t3.rows.filter((r) => r.cells.some((c) => c.field === "hits[scope_note]"));
  assert.ok(withHits.length > 0 && withHits.every((r) => r.row === "CODE DEPARTS" && r.cells.find((c) => c.field === "hits[scope_note]").A_equals_record === false));
});
test("S6 / (c) programs run with --permission, which Node 22 and Node 24 both accept; a sandbox that cannot start refuses the run", () => {
  assert.equal(R.SANDBOX_FLAG, "--permission");
  assert.deepEqual(R.checkSandbox(), { flag: "--permission", ok: true });
  const { table } = runWith();
  assert.equal(table.sandbox, "--permission");
  // forced failures: a flag this Node refuses, and a flag that leaves the permission model off (Node then refuses the
  // --allow-fs-* flags), so the probe cannot start either way
  const values = vals(); const packets = packetsFor(values);
  const dir = F.writeReplies(tmp(), { packets, replies: F.allReplies(packets, () => WRAP) });
  assert.throws(() => R.runAll(K, { values, repliesDir: dir, testOnly: true, sandboxFlag: "--no-such-sandbox-flag" }), /the sandbox could not start with --no-such-sandbox-flag on Node [0-9.]+ \(node exited 9: .*\); the run is refused and no row is written/);
  assert.throws(() => R.runAll(K, { values, repliesDir: dir, testOnly: true, sandboxFlag: "--no-warnings" }), /the sandbox could not start with --no-warnings on Node [0-9.]+ \(node exited 1: .*\); the run is refused and no row is written/);
  // the old flag: Node 24 refuses it, so the probe refuses the run rather than marking every row NOT REBUILT
  if (Number(process.versions.node.split(".")[0]) >= 24) assert.throws(() => R.checkSandbox({ sandboxFlag: "--experimental-permission" }), /bad option: --experimental-permission/);
  // the flag cannot be changed on the real path
  const real = vals(); delete real.test_only;
  assert.throws(() => R.runAll(K, { values: real, repliesDir: dir, sandboxFlag: "--permission" }), /the sandbox flag cannot be changed on the real path/);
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
test("V2 the table's cells, rows and result are recomputed from its own values and the reference rows; a changed one is refused", () => {
  const { table } = runWith();
  assert.equal(R.verifyTable(K, table).result, "PASS");
  const t1 = structuredClone(table); t1.rows[0].cells[0].A_equals_record = false; t1.rows[0].cells[0].A_equals_B = false;
  assert.throws(() => R.verifyTable(K, t1), /the cell does not recompute from its values and the record/);
  const t2 = structuredClone(table); t2.result = "FAIL";
  assert.throws(() => R.verifyTable(K, t2), /table says FAIL, its rows give PASS/);
  const t3 = structuredClone(table); t3.rows[0].cells[0].A = "something else";
  assert.throws(() => R.verifyTable(K, t3), /does not recompute/);
  const t4 = structuredClone(table); t4.rows[0].cells[0].record = "something else";
  assert.throws(() => R.verifyTable(K, t4), /does not recompute/);
  const t5 = structuredClone(table); t5.rows[0].row = "CODE DEPARTS";
  assert.throws(() => R.verifyTable(K, t5), /row says CODE DEPARTS, its cells give TEXT SUFFICES/);
  const t6 = structuredClone(table); t6.numeric_tolerance = { absolute: 1 };
  assert.equal(R.verifyTable(K, t6).result, "PASS"); // every cell still equal: a tolerance only widens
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
    assert.deepEqual(r.cells.map((c) => c.field), R.comparedFields(K, rec, SHAPES).map((f) => f.name));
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
  for (const [k, bad, re] of [["route", "free", /values\.route = "free" is not one of/], ["implementer_families", ["FAKE-A", "FAKE-A"], /two different families/], ["implementer_families", ["FAKE-A", "Anthropic"], /Anthropic may not write the programs/], ["implementer_families", ["FAKE-A", "FAKE-BUILDER"], /FAKE-BUILDER may not write the programs/], ["not_rebuilt_limit", 2, /0 <= L < 1 \(RR-CL3\)/], ["not_rebuilt_limit", 1, /0 <= L < 1 \(RR-CL3\)/], ["time_limit_ms", 0, /positive integer/]]) {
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

// ── The dated clarifications RR-CL1-RR-CL6 (round 38 item 8A); CL1 is P4 and P6, CL2 is S5 ────────────────────────────
test("CL3 L is a share with 0 <= L < 1: L >= 1 is refused, and all rows NOT REBUILT is INCONCLUSIVE, never PASS", () => {
  for (const L of [1, 1.5, -0.1, Number.NaN, "0.5"]) assert.throws(() => R.checkValues(vals({ not_rebuilt_limit: L }), { testOnly: true }), /0 <= L < 1 \(RR-CL3\)/, String(L));
  assert.throws(() => R.checkValues(vals({ not_rebuilt_limit: null }), { testOnly: true }), /not_rebuilt_limit/);
  for (const L of [0, 0.5, 0.999]) R.checkValues(vals({ not_rebuilt_limit: L }), { testOnly: true });
  assert.throws(() => R.verdictOf([], 1), /0 <= L < 1/);
  const nr = { row: "NOT REBUILT" };
  assert.equal(R.verdictOf(Array(9).fill(nr), 0.999).result, "INCONCLUSIVE");
  assert.equal(R.verdictOf([], 0.5).result, "INCONCLUSIVE"); // no rows is a share of 1
  // every row NOT REBUILT through the runner, at the largest L tried
  const t = runWith({ values: vals({ not_rebuilt_limit: 0.999 }), programFor: () => "" }).table;
  assert.equal(t.counts["NOT REBUILT"], 9);
  assert.equal(t.result, "INCONCLUSIVE");
  // a PASS always has at least one TEXT SUFFICES row
  const pass = runWith({ values: vals({ not_rebuilt_limit: 0.9 }), programFor: (imp, vid) => (vid === "crux-reask" ? "" : WRAP) }).table;
  assert.equal(pass.result, "PASS");
  assert.ok(pass.counts["TEXT SUFFICES"] >= 1);
  const bad = structuredClone(pass); bad.L = 1;
  assert.throws(() => R.verifyTable(K, bad), /table\.L \(L\) must be a share with 0 <= L < 1/);
});

test("CL4 CODE DEPARTS needs the two programs to agree on EVERY compared field; any other mix is TEXT AMBIGUOUS", () => {
  const wrap = (flip) => F.asReply(F.wrapCodeProgram(K, { flip }));
  const legRow = (t) => t.rows.find((x) => x.verifier_id === "legibility-001");
  const RES = { verifier_id: "legibility-001", field: "result" };
  const SCORE = { verifier_id: "legibility-001", field: "score.Claude" };
  const GPT = { verifier_id: "legibility-001", field: "score.GPT" };
  // both change the same two fields the same way: they agree on every field, differ from the record: CODE DEPARTS
  assert.equal(legRow(runWith({ programFor: () => wrap([RES, SCORE]) }).table).row, "CODE DEPARTS");
  // they agree on the field that departs (result) but one also changes another field: TEXT AMBIGUOUS
  let t = runWith({ programFor: (imp) => (imp === "A" ? wrap([RES]) : wrap([RES, SCORE])) }).table;
  assert.equal(legRow(t).row, "TEXT AMBIGUOUS");
  assert.ok(legRow(t).cells.find((c) => c.field === "result").A_equals_B);
  // both depart on result, and each changes a different second field: TEXT AMBIGUOUS
  t = runWith({ programFor: (imp) => (imp === "A" ? wrap([RES, SCORE]) : wrap([RES, GPT])) }).table;
  assert.equal(legRow(t).row, "TEXT AMBIGUOUS");
  // both depart on the same field with different values (+1 and 1 ULP): TEXT AMBIGUOUS
  t = runWith({ programFor: (imp) => (imp === "A" ? wrap([SCORE]) : wrap([{ ...SCORE, mode: "ulp" }])) }).table;
  assert.equal(legRow(t).row, "TEXT AMBIGUOUS");
  // A vs B is canonical sorted-keys JSON: the same object with its keys in another order agrees
  const f = { name: "per_model[score.json]", recorded: {} };
  const c = R.cellOf(f, { value: { a: 1, b: 2 }, text: false }, { b: 3, a: 1 }, { a: 1, b: 3 }, "none");
  assert.equal(c.A_equals_B, true);
  assert.equal(R.labelOf([c]), "CODE DEPARTS");
});

test("CL4 equality is the frozen checker's equalUnder; numeric_tolerance has no default and both options work", () => {
  // no default: null is refused, and only "none" or {"absolute": d > 0} is taken
  assert.throws(() => R.checkValues(vals({ numeric_tolerance: null }), { testOnly: true }), /numeric_tolerance/);
  for (const bad of ["small", 0, { absolute: 0 }, { absolute: -1e-9 }, { absolute: Number.POSITIVE_INFINITY }, { relative: 1e-9 }, { absolute: 1e-9, relative: 1 }, ["none"]]) {
    assert.throws(() => R.checkValues(vals({ numeric_tolerance: bad }), { testOnly: true }), /numeric_tolerance/, JSON.stringify(bad));
  }
  R.checkValues(vals({ numeric_tolerance: { absolute: 1e-12 } }), { testOnly: true });
  const ulp = F.asReply(F.wrapCodeProgram(K, { flip: { verifier_id: "legibility-001", field: "score.Claude", mode: "ulp" } }));
  const legRow = (t) => t.rows.find((x) => x.verifier_id === "legibility-001");
  // "none": the frozen equality exactly, so 1 ULP on a legibility score is a difference
  let t = runWith({ values: vals({ numeric_tolerance: "none" }), programFor: () => ulp }).table;
  assert.equal(legRow(t).row, "CODE DEPARTS");
  assert.equal(t.numeric_tolerance, "none");
  t = runWith({ values: vals({ numeric_tolerance: "none" }), programFor: (imp) => (imp === "A" ? ulp : WRAP) }).table;
  assert.equal(legRow(t).row, "TEXT AMBIGUOUS");
  // {"absolute": 1e-12}: 1 ULP is within it, so both programs equal the record: TEXT SUFFICES, in one program or both
  const tol = { absolute: 1e-12 };
  for (const pf of [() => ulp, (imp) => (imp === "A" ? ulp : WRAP)]) {
    t = runWith({ values: vals({ numeric_tolerance: tol }), programFor: pf }).table;
    assert.equal(legRow(t).row, "TEXT SUFFICES");
    assert.equal(t.result, "PASS");
    assert.deepEqual(t.numeric_tolerance, tol);
    assert.equal(R.verifyTable(K, t).result, "PASS");
  }
  // the tolerance never hides a real difference (+1); RR-CL9: A vs B uses the same tolerance when both values are numbers
  const plus = F.asReply(F.wrapCodeProgram(K, { flip: { verifier_id: "legibility-001", field: "score.Claude" } }));
  assert.equal(legRow(runWith({ values: vals({ numeric_tolerance: tol }), programFor: () => plus }).table).row, "CODE DEPARTS");
  const f = K.rule.verifiers["legibility-001"].fields.find((x) => x.name === "score.Claude[results.json]");
  const c = R.cellOf(f, { value: 0.25, text: false }, 0.25, 0.25 + 2 ** -54, tol);
  assert.deepEqual([c.A_equals_record, c.B_equals_record, c.A_equals_B], [true, true, true]);
  // a text-recorded number (scope note) keeps the frozen rule's decimal places, with or without a tolerance
  const sf = K.rule.verifiers["crux-reask"].fields.find((x) => x.name === "hits[scope_note]");
  assert.equal(R.equalTo(sf, { value: "9", text: true }, 9.4, "none"), true);
  assert.equal(R.equalTo(sf, { value: "9", text: true }, 10, "none"), false);
  assert.equal(R.equalTo(sf, { value: "9", text: true }, 10, { absolute: 0.5 }), false);
  assert.equal(R.equalTo(sf, { value: "9", text: true }, "9", { absolute: 0.5 }), false); // a wrong type is never near
  // RR-CL11 (i): inside a shaped (a) or mapped (b) field, every pair of numbers at the same position is compared within
  // d; a missing or extra key, a different length or a non-number is compared exactly (round 39 compared nested numbers
  // exactly, which was option (ii), not chosen)
  const pf = { name: "per_model[score.json]", recorded: {} };
  assert.equal(R.equalTo(pf, { value: { m: [0.1, 2] }, text: false }, { m: [0.1 + 1e-15, 2] }, { absolute: 1e-12 }), true);
  assert.equal(R.equalTo(pf, { value: { m: [0.1, 2] }, text: false }, { m: [0.1 + 1e-15, 2] }, "none"), false);
  assert.equal(R.equalTo(pf, { value: { m: [0.1, 2] }, text: false }, { m: [0.1, 2] }, { absolute: 1e-12 }), true);
  assert.equal(R.equalTo(pf, { value: { m: [0.1, 2] }, text: false }, { m: [0.1, 2, 3] }, { absolute: 1 }), false);
  assert.equal(R.equalTo(pf, { value: { m: 1 }, text: false }, { m: 1, n: 1 }, { absolute: 1 }), false);
  // a field that is not shaped or mapped keeps RR-CL9: an object holding a number is not a number value
  const of = { name: "score.Claude[results.json]", recorded: {} };
  assert.equal(R.equalTo(of, { value: { m: 0.1 }, text: false }, { m: 0.1 + 1e-15 }, { absolute: 1e-12 }), false);
});

test("CL5 the kit refuses an implementer family equal to Anthropic or the kit builder's, in any case or spacing", () => {
  for (const fam of [["FAKE-A", "Anthropic"], ["anthropic", "FAKE-B"], ["FAKE-A", " ANTHROPIC "], ["FAKE-A", "FAKE-BUILDER"], ["fake-builder", "FAKE-B"], ["FAKE-A", " Fake-Builder"]]) {
    assert.throws(() => R.checkValues(vals({ implementer_families: fam }), { testOnly: true }), /may not write the programs \(the draft and RR-CL5 bar Anthropic and the kit builder's family\)/, JSON.stringify(fam));
  }
  // the kit builder's family is Anthropic itself on the real path: both bars then name the same family
  assert.throws(() => R.checkValues(vals({ kit_builder: "Anthropic", implementer_families: ["FAKE-A", "anthropic"] }), { testOnly: true }), /may not write the programs/);
  assert.throws(() => R.checkValues(vals({ implementer_families: ["fake-a", "FAKE-A "] }), { testOnly: true }), /two different families/);
  assert.throws(() => R.checkValues(vals({ implementer_families: ["FAKE-A"] }), { testOnly: true }), /two different families/);
  assert.throws(() => R.checkValues(vals({ kit_builder: " " }), { testOnly: true }), /kit_builder must name a family/);
  R.checkValues(vals({ kit_builder: "Anthropic", implementer_families: ["FAKE-A", "FAKE-B"] }), { testOnly: true });
});

test("CL6 every pin is a 40-hex commit; the reference rows are 6ca64b6b... at 38acc95 and the elimination rule file REGISTRATION.md at 25f90e5", () => {
  const hex40 = /^[0-9a-f]{40}$/;
  for (const c of R.pinnedCommits(K.kit)) assert.match(c.commit, hex40, c.where);
  for (const f of K.lock.files) if (f.origin.commit) assert.match(f.origin.commit, hex40, f.file);
  for (const v of Object.values(K.rule.verifiers)) for (const s of v.rule_source) assert.match(s.commit, hex40, s.path);
  assert.deepEqual(K.kit.sources.reference_rows, { path: "research/open-work/receipt-replay/run-2026-12-13/rows.jsonl", commit: "38acc95469ed9a6bf4524ce54f26ecb23e2d1941", sha256: "6ca64b6b2dd29cd37ceb30396423ae61cab84017add71dacf52bfdecfaa569b9", branch: "rr-m3-run-2026-12-13" });
  assert.equal(K.lock.files.find((x) => x.file === "reference/rows.jsonl").sha256, "6ca64b6b2dd29cd37ceb30396423ae61cab84017add71dacf52bfdecfaa569b9");
  const elim = K.kit.verifiers["crux-reask"].rule_files["named-registrations"].filter((f) => f.path === "research/open-work/crux-check/elim-gated-2026-12-10/REGISTRATION.md");
  assert.deepEqual(elim.map((f) => f.commit), ["25f90e5032f02f41ff691c0eecee1ad9de326322"]);
  assert.deepEqual(K.kit.clarifications, { path: "research/open-work/drafts/rule-rebuild-001.clarifications-2026-12-15.md", commit: "f5ad9ac4a58f7112c01af598bd9ac38bb2e837ba", sha256: "ef437459eddd441278d7e904330e07114773edd2a8e804019617127fbfc1ee88" });
  assert.equal(K.lock.files.find((x) => x.file === "reference/clarifications.md").sha256, K.kit.clarifications.sha256);
  // a short or symbolic pin is refused, and so is a frozen reference file from another commit than kit.json names
  for (const edit of [(k) => { k.sources.reference_rows.commit = "38acc95"; }, (k) => { k.verifiers["crux-reask"].rule_files["named-registrations"][0].commit = "HEAD"; }]) {
    const copy = tmp(); fs.cpSync(KIT, copy, { recursive: true });
    const kf = path.join(copy, "kit.json"); const kit = JSON.parse(fs.readFileSync(kf, "utf8")); edit(kit); fs.writeFileSync(kf, `${JSON.stringify(kit, null, 1)}\n`);
    assert.throws(() => R.loadKit(copy), /is not a 40-hex commit \(RR-CL6\)/);
  }
  const copy = tmp(); fs.cpSync(KIT, copy, { recursive: true });
  const kf = path.join(copy, "kit.json"); const kit = JSON.parse(fs.readFileSync(kf, "utf8")); kit.sources.reference_rows.commit = "29c26bd601db65bd922a1fde22eaa8bed517d4b7"; fs.writeFileSync(kf, `${JSON.stringify(kit, null, 1)}\n`);
  assert.throws(() => R.loadKit(copy), /frozen\/reference\/rows\.jsonl is not .* at 29c26bd6.* \(RR-CL6\)/);
});

// ── Round 39 item 8A: the registered RR-CL7-RR-CL10 and the kit facts (e) and (f) ────────────────────────────────────
const legRow = (t, vid = "legibility-001") => t.rows.find((x) => x.verifier_id === vid);
const wrapWith = (opts) => F.asReply(F.wrapCodeProgram(K, opts));

test("R39a RR-CL7: a present key holding null, or a value of the wrong type, is compared; only an absent key is NOT REBUILT", () => {
  const RES = { verifier_id: "legibility-001", field: "result" };
  // null in both programs: compared, both differ from the record and agree with each other: CODE DEPARTS
  let t = runWith({ programFor: () => wrapWith({ flip: { ...RES, mode: "null" } }) }).table;
  let cell = legRow(t).cells.find((c) => c.field === "result");
  assert.equal(legRow(t).row, "CODE DEPARTS");
  assert.deepEqual([cell.A, cell.B, cell.A_equals_record, cell.A_equals_B], [null, null, false, true]);
  // null in one program: compared, TEXT AMBIGUOUS (never NOT REBUILT)
  t = runWith({ programFor: (imp) => (imp === "A" ? wrapWith({ flip: { ...RES, mode: "null" } }) : WRAP) }).table;
  assert.equal(legRow(t).row, "TEXT AMBIGUOUS");
  assert.equal(legRow(t).cells.find((c) => c.field === "result").A, null);
  // a wrong type in both programs: compared (a string where the record has a number): CODE DEPARTS
  t = runWith({ programFor: () => wrapWith({ flip: { verifier_id: "legibility-001", field: "score.Claude", mode: "type" } }) }).table;
  cell = legRow(t).cells.find((c) => c.field === "score.Claude[results.json]");
  assert.equal(legRow(t).row, "CODE DEPARTS");
  assert.equal(typeof cell.A, "string");
  // the key absent in one program: NOT REBUILT, no cells, the reason names the key
  t = runWith({ programFor: (imp) => (imp === "B" ? wrapWith({ flip: { ...RES, mode: "absent" } }) : WRAP) }).table;
  assert.equal(legRow(t).row, "NOT REBUILT");
  assert.deepEqual(legRow(t).cells, []);
  assert.deepEqual(legRow(t).why, { A: null, B: "output lacks field(s): result" });
  // and the TASK tells the implementers so
  assert.match(R.TASK, /A key may hold any JSON value, null included; a missing key makes the case NOT REBUILT\./);
});

test("R39b RR-CL9: with {\"absolute\": d}, A_equals_B uses the same tolerance when both values are numbers; scope_note keeps the printed-decimal check (AG-R38-F1)", () => {
  // Antigravity's AG-R38-F1: 0.1 + 0.2 against 0.3, d = 1e-12
  const f = K.rule.verifiers["legibility-001"].fields.find((x) => x.name === "score.Claude[results.json]");
  const tol = { absolute: 1e-12 };
  assert.notEqual(0.1 + 0.2, 0.3);
  assert.equal(R.equalAB(f, 0.1 + 0.2, 0.3, tol), true);
  assert.equal(R.equalAB(f, 0.1 + 0.2, 0.3, "none"), false);
  assert.equal(R.equalTo(f, { value: 0.3, text: false }, 0.1 + 0.2, tol), true);
  // the whole cell: program A prints 0.1 + 0.2, program B prints 0.3, the record holds 0.3
  let c = R.cellOf(f, { value: 0.3, text: false }, 0.1 + 0.2, 0.3, tol);
  assert.deepEqual([c.A_equals_record, c.B_equals_record, c.A_equals_B], [true, true, true]);
  assert.equal(R.labelOf([c]), "TEXT SUFFICES");
  c = R.cellOf(f, { value: 0.3, text: false }, 0.1 + 0.2, 0.3, "none");
  assert.deepEqual([c.A_equals_record, c.B_equals_record, c.A_equals_B], [false, true, false]);
  assert.equal(R.labelOf([c]), "TEXT AMBIGUOUS");
  // a record of 0.25 with both programs off by the same amount from it, but 1 ULP apart from each other: they agree
  // under the tolerance (A vs B) and both depart from the record: CODE DEPARTS, not TEXT AMBIGUOUS
  c = R.cellOf(f, { value: 0.25, text: false }, 0.5, 0.5 + 2 ** -53, tol);
  assert.deepEqual([c.A_equals_record, c.B_equals_record, c.A_equals_B], [false, false, true]);
  assert.equal(R.labelOf([c]), "CODE DEPARTS");
  assert.equal(R.labelOf([R.cellOf(f, { value: 0.25, text: false }, 0.5, 0.5 + 2 ** -53, "none")]), "TEXT AMBIGUOUS");
  // not when one value is not a number, and the tolerance never covers a real difference
  assert.equal(R.equalAB(f, "0.3", 0.1 + 0.2, tol), false);
  assert.equal(R.equalAB(f, 0.3, 0.3 + 1e-9, tol), false);
  // scope_note fields keep equalUnder's printed-decimal check, for the record and for A vs B, under any tolerance
  const sf = K.rule.verifiers["crux-reask"].fields.find((x) => x.name === "hits[scope_note]");
  assert.equal(R.equalTo(sf, { value: "9", text: true }, 10, { absolute: 1 }), false);
  assert.equal(R.equalTo(sf, { value: "9", text: true }, 9.4, { absolute: 1e-12 }), true);
  assert.equal(R.equalAB(sf, 9, 9.4, { absolute: 1 }), false);
  assert.equal(R.equalAB(sf, 9, 9, { absolute: 1 }), true);
  // through the runner: program A 1 ULP off on a score, program B exact; the table's cell agrees A vs B under the
  // tolerance and not under "none", and verify-table recomputes both
  const ulp = wrapWith({ flip: { verifier_id: "legibility-001", field: "score.Claude", mode: "ulp" } });
  for (const [t0, want] of [[tol, true], ["none", false]]) {
    const t = runWith({ values: vals({ numeric_tolerance: t0 }), programFor: (imp) => (imp === "A" ? ulp : WRAP) }).table;
    assert.equal(legRow(t).cells.find((x) => x.field === "score.Claude[results.json]").A_equals_B, want);
    R.verifyTable(K, t);
  }
});

// RR-CL8 fixtures: the registered example's prices (6 calls, 60,000 characters, 12,000 tokens, $4/$20 per M: US$2.02)
const PAID = (over = {}) => vals({ route: "api-paid", packet_cap_chars: 60000, money_cap_usd: 4, api_cost: { reply_output_cap_tokens: 12000, input_usd_per_mtok: 4, output_usd_per_mtok: 20, first_run_spend: "worst_case" }, ...over });
const EMPTY_ONE = (imp, vid) => (imp === "A" && vid === "legibility-001-rerun" ? "" : WRAP); // 1 of 9 NOT REBUILT > L = 0
const runTable = (values, programFor = EMPTY_ONE) => runWith({ values, programFor }).table;

test("R39c RR-CL8: after a first INCONCLUSIVE, a re-run whose worst case exceeds the money left under money_cap_usd is refused, with the closing-act ending", () => {
  // the registered worst case at the registration's own example values: 6 calls, US$2.016 (the registration's US$2.02)
  const w = R.worstCase(K, PAID());
  assert.deepEqual([w.calls, w.per_call_usd, w.worst_case_usd], [6, 0.336, 2.016]);
  // first run INCONCLUSIVE; its spend counted at its worst case (2.016); cap 4.00 leaves 1.984 < 2.016: refused
  let v = PAID();
  let t = runTable(v);
  assert.equal(t.result, "INCONCLUSIVE");
  let d = R.rerunCheck(K, { values: v, runs: [{ table: t }], testOnly: true });
  assert.deepEqual([d.rerun, d.spent_usd, d.money_left_usd, d.rerun_worst_case_usd, d.ending], ["refused", 2.016, 1.984, 2.016, R.CLOSING_ACT]);
  assert.equal(R.CLOSING_ACT, "Milestone 2 ends by the curator's closing act ('not answered within the registered bound') (RR-CL8).");
  // cap 4.032 leaves exactly 2.016: allowed (the re-run fits); cap 5: allowed
  for (const cap of [4.032, 5]) {
    v = PAID({ money_cap_usd: cap }); t = runTable(v);
    d = R.rerunCheck(K, { values: v, runs: [{ table: t }], testOnly: true });
    assert.equal(d.rerun, "allowed", String(cap));
    assert.equal(d.ending, undefined);
  }
  // first_run_spend "billed": the operator's billed spend is required, and decides
  v = PAID({ money_cap_usd: 2.5, api_cost: { ...PAID().api_cost, first_run_spend: "billed" } }); t = runTable(v);
  assert.throws(() => R.rerunCheck(K, { values: v, runs: [{ table: t }], testOnly: true }), /the first run's billed spend is required/);
  assert.equal(R.rerunCheck(K, { values: v, runs: [{ table: t, spent_usd: 0.5 }], testOnly: true }).rerun, "refused"); // 2.0 left
  assert.equal(R.rerunCheck(K, { values: v, runs: [{ table: t, spent_usd: 0.4 }], testOnly: true }).rerun, "allowed"); // 2.1 left
  assert.throws(() => R.rerunCheck(K, { values: PAID(), runs: [{ table: runTable(PAID()), spent_usd: 1 }], testOnly: true }), /spent_usd is refused/);
  // a second INCONCLUSIVE: refused whatever the money, with the same ending
  v = PAID({ money_cap_usd: 100 }); t = runTable(v);
  d = R.rerunCheck(K, { values: v, runs: [{ table: t }, { table: t }], testOnly: true });
  assert.deepEqual([d.rerun, d.ending], ["refused", R.CLOSING_ACT]);
  // route team-seats is $0: a first INCONCLUSIVE may always re-run once
  v = vals(); t = runTable(v);
  assert.equal(R.rerunCheck(K, { values: v, runs: [{ table: t }], testOnly: true }).rerun, "allowed");
  // a PASS or a FAIL answers milestone 2: no re-run
  v = PAID(); t = runTable(v, () => WRAP);
  assert.equal(t.result, "PASS");
  assert.equal(R.rerunCheck(K, { values: v, runs: [{ table: t }], testOnly: true }).rerun, "not needed");
  // a table from other values, or one whose cells do not recompute, is refused (V2)
  assert.throws(() => R.rerunCheck(K, { values: PAID({ money_cap_usd: 9 }), runs: [{ table: runTable(PAID()) }], testOnly: true }), /not run on these values/);
  v = PAID(); t = structuredClone(runTable(v)); t.result = "PASS";
  assert.throws(() => R.rerunCheck(K, { values: v, runs: [{ table: t }], testOnly: true }), /table says PASS, its rows give INCONCLUSIVE/);
  // api_cost has no default, must be "none" on team-seats and complete on api-paid
  for (const [over, re] of [[{ api_cost: null }, /api_cost/], [{ api_cost: { reply_output_cap_tokens: 12000 } }, /input_usd_per_mtok must be a price/], [{ route: "team-seats" }, /must be "none" on route team-seats/], [{ api_cost: { ...PAID().api_cost, first_run_spend: "guess" } }, /first_run_spend/]]) {
    assert.throws(() => R.checkValues(PAID(over), { testOnly: true }), re, JSON.stringify(over));
  }
  // the CLI prints the decision and the closing-act ending, exit 3
  v = PAID(); t = runTable(v);
  const dir = tmp();
  writeJSON(path.join(dir, "table-1.json"), t);
  const rf = writeJSON(path.join(dir, "runs.json"), [{ table: "table-1.json" }]);
  const r = cli(["rerun-check", "--values", writeJSON(path.join(dir, "values.json"), v), "--runs", rf, "--test-only"]);
  assert.equal(r.status, 3, r.stderr);
  assert.ok(r.stdout.trimEnd().endsWith(R.CLOSING_ACT));
  assert.equal(JSON.parse(r.stdout.slice(0, r.stdout.lastIndexOf("\n", r.stdout.trimEnd().length - 1))).rerun, "refused");
});

const MAP_B = {
  "per_model[score.json]": { option: "b", mapping: [
    { name: "claude_flipped", means: "whether the Claude model's decision differs between its two conditions", record_pointer: "/[label=Claude]/flipped" },
    { name: "gpt_flipped", means: "whether the GPT model's decision differs between its two conditions", record_pointer: "/[label=GPT]/flipped" },
  ] },
  "cells[cells.json]": { option: "b", mapping: [
    { name: "claude_if_true", means: "the Claude model's decisions in the if_true condition, in run order", record_pointer: "/Claude/if_true" },
  ] },
};
const PROJECT_B = { per_model: MAP_B["per_model[score.json]"].mapping.map((m) => ({ name: m.name, pointer: m.record_pointer })), cells: MAP_B["cells[cells.json]"].mapping.map((m) => ({ name: m.name, pointer: m.record_pointer })) };
const C_BOTH = { "per_model[score.json]": { option: "c" }, "cells[cells.json]": { option: "c" } };

test("R39d RR-CL10: field_shapes per field (per_model, cells), no default, options a | b | c", () => {
  // no default: null, a missing field, an unknown option or a stray key is refused; without the value no crux case is built
  assert.throws(() => R.checkValues(vals({ field_shapes: null }), { testOnly: true }), /curator values not set .*field_shapes/);
  assert.throws(() => R.checkValues(vals({ field_shapes: { "per_model[score.json]": { option: "c" } } }), { testOnly: true }), /field_shapes\["cells\[cells\.json\]"\] is not set \(RR-CL10: options a \| b \| c, no default; V7\)/);
  assert.throws(() => R.checkValues(vals({ field_shapes: { ...C_BOTH, "cells[cells.json]": { option: "d" } } }), { testOnly: true }), /must be \{"option": "a" \| "b" \| "c"/);
  assert.throws(() => R.checkValues(vals({ field_shapes: { ...C_BOTH, "cells[cells.json]": { option: "c", shape: "x" } } }), { testOnly: true }), /unknown field "shape"/);
  assert.throws(() => R.checkValues(vals({ field_shapes: { ...C_BOTH, "cells[cells.json]": { option: "a", shape: " " } } }), { testOnly: true }), /option a needs the curator's shape text/);
  assert.throws(() => R.buildPacket(K, "crux-reask", { ruleFiles: "named-registrations" }), /field_shapes\["per_model\[score\.json\]"\] is not set \(RR-CL10; options a \| b \| c, no default; V7\)/);
  // a: the packet carries the curator's shape text for each field; the fields are compared whole
  const shapeA = { "per_model[score.json]": { option: "a", shape: "TEST-ONLY per_model shape text" }, "cells[cells.json]": { option: "a", shape: "TEST-ONLY cells shape text" } };
  let p = R.buildPacket(K, "crux-reask", { ruleFiles: "named-registrations", fieldShapes: shapeA }).packet;
  assert.deepEqual(p.field_shapes.map((x) => [x.field, x.option, x.shape]), [["per_model", "a", "TEST-ONLY per_model shape text"], ["cells", "a", "TEST-ONLY cells shape text"]]);
  assert.equal(p.cases.filter((c) => c.output_fields.includes("per_model")).length, 7);
  // a curator text that holds a recorded value is refused (the packet gives no recorded values)
  const rec = K.rows.find((r) => r.verifier_id === "crux-reask").checks.find((c) => c.field === "cells[cells.json]").recorded;
  assert.throws(() => R.buildPacket(K, "crux-reask", { ruleFiles: "named-registrations", fieldShapes: { ...shapeA, "cells[cells.json]": { option: "a", shape: `like ${R.canonicalJSON(rec.Claude)}` } } }), /holds a recorded value/);
  // b: the packet gives each name and its meaning, never the record pointer; only the mapped values are compared
  p = R.buildPacket(K, "crux-reask", { ruleFiles: "named-registrations", fieldShapes: MAP_B }).packet;
  assert.deepEqual(p.field_shapes.map((x) => [x.field, x.option, x.values.map((y) => y.name)]), [["per_model", "b", ["claude_flipped", "gpt_flipped"]], ["cells", "b", ["claude_if_true"]]]);
  const text = JSON.stringify(p);
  assert.ok(!text.includes("record_pointer") && !text.includes("/[label=Claude]/flipped") && !text.includes("/Claude/if_true"));
  const valuesB = vals({ field_shapes: MAP_B });
  let t = runWith({ values: valuesB, programFor: () => wrapWith({ project: PROJECT_B }) }).table;
  assert.ok(t.rows.every((r) => r.row === "TEXT SUFFICES"), JSON.stringify(t.counts));
  const crux0 = t.rows.find((r) => r.verifier_id === "crux-reask");
  const pm = crux0.cells.find((c) => c.field === "per_model[score.json]");
  assert.deepEqual(Object.keys(pm.record), ["claude_flipped", "gpt_flipped"]);
  assert.deepEqual(t.field_shapes, MAP_B);
  assert.equal(R.verifyTable(K, t).result, "PASS");
  // the whole value printed instead of the mapped values departs from the mapped record
  t = runWith({ values: valuesB }).table;
  assert.ok(t.rows.filter((r) => r.verifier_id === "crux-reask").every((r) => r.row === "CODE DEPARTS"));
  // a b pointer that reads no single value in a record is refused
  const badB = structuredClone(MAP_B); badB["per_model[score.json]"].mapping[0].record_pointer = "/[label=Nobody]/flipped";
  assert.throws(() => R.buildPackets(K, { ruleFiles: "named-registrations", fieldShapes: badB }), /reads no single value in the record of crux-reask \(RR-CL10 b\)/);
  // c: both fields leave the compared values: not asked for, no cell, and the packet has no field_shapes section
  p = R.buildPacket(K, "crux-reask", { ruleFiles: "named-registrations", fieldShapes: C_BOTH }).packet;
  assert.ok(p.cases.every((c) => !c.output_fields.includes("per_model") && !c.output_fields.includes("cells")));
  assert.equal(Object.hasOwn(p, "field_shapes"), false);
  t = runWith({ values: vals({ field_shapes: C_BOTH }) }).table;
  assert.ok(t.rows.every((r) => r.row === "TEXT SUFFICES"));
  assert.ok(t.rows.every((r) => r.cells.every((c) => !R.SHAPE_FIELDS.includes(c.field))));
  // a mix: per_model under c, cells under a
  t = runWith({ values: vals({ field_shapes: { "per_model[score.json]": { option: "c" }, "cells[cells.json]": shapeA["cells[cells.json]"] } }) }).table;
  assert.ok(t.rows.filter((r) => r.verifier_id === "crux-reask").every((r) => !r.cells.some((c) => c.field === "per_model[score.json]")));
  assert.equal(t.rows.filter((r) => r.cells.some((c) => c.field === "cells[cells.json]")).length, 6);
  // the CLI's packets command takes the curator's value from a file and refuses without one
  assert.match(cli(["packets", "--rule-files", "named-registrations"]).stderr, /--field-shapes is required; it has no default \(V7\)/);
  const ok = cli(["packets", "--rule-files", "named-registrations", "--field-shapes", writeJSON(path.join(tmp(), "fs.json"), C_BOTH)]);
  assert.equal(ok.status, 0, ok.stderr);
  // the committed packets are a labelled PREVIEW built with option c for both fields, never the curator's value
  const idx = JSON.parse(fs.readFileSync(path.join(KIT, "packets/index.json"), "utf8"));
  assert.deepEqual(idx.field_shapes, C_BOTH);
  assert.match(idx.preview, /PREVIEW, not the curator's value/);
  // values.json leaves the value null
  assert.equal(JSON.parse(fs.readFileSync(path.join(KIT, "values.json"), "utf8")).field_shapes, null);
});

test("R39e the TASK text matches the code on extra keys: other keys are allowed and never compared", () => {
  assert.match(R.TASK, /with every one of the case's output fields as a top-level key/);
  assert.match(R.TASK, /Other keys are allowed and are never compared\./);
  assert.doesNotMatch(R.TASK, /exactly the case's output fields as keys/);
  // and the code does what the text says: an extra key in both programs leaves every row TEXT SUFFICES, and no cell names it
  const t = runWith({ programFor: () => wrapWith({ extra: true }) }).table;
  assert.ok(t.rows.every((r) => r.row === "TEXT SUFFICES"));
  assert.ok(t.rows.every((r) => r.cells.every((c) => c.field !== "not_an_output_field")));
  // the committed packets carry this TASK text
  for (const f of fs.readdirSync(path.join(KIT, "packets")).filter((x) => x !== "index.json")) assert.equal(JSON.parse(fs.readFileSync(path.join(KIT, "packets", f), "utf8")).task, R.TASK, f);
});

test("R39f kit.json's reference-rows commit matches RR-CL6 (38acc95), and the kit pins the registration RR-CL6-RR-CL10 stand in", () => {
  assert.equal(K.kit.sources.reference_rows.commit, "38acc95469ed9a6bf4524ce54f26ecb23e2d1941");
  assert.equal(K.kit.sources.bundles.commit, "38acc95469ed9a6bf4524ce54f26ecb23e2d1941");
  const reg = JSON.parse(K.get("reference/registration.json").bytes.toString("utf8"));
  const text = JSON.stringify(reg);
  assert.match(text, /rows\.jsonl sha256 6ca64b6b2dd29cd37ceb30396423ae61cab84017add71dacf52bfdecfaa569b9 at commit 38acc95 /);
  assert.ok(K.kit.sources.reference_rows.commit.startsWith("38acc95"));
  assert.equal(K.kit.sources.reference_rows.sha256, "6ca64b6b2dd29cd37ceb30396423ae61cab84017add71dacf52bfdecfaa569b9");
  for (const id of ["RR-CL7 (", "RR-CL8 (", "RR-CL9 (", "RR-CL10 ("]) assert.ok(text.includes(id), id);
  assert.deepEqual(K.kit.registration, { path: "research/open-work/drafts/rule-rebuild-001.registration.json", commit: "daf278aaee3080b1438412525816c4ca01eb8a08", sha256: "67eb51dcad136e68475868c1f1796fdb073e87c9ecb314427727fd5172de74c2", branch: "register-r39" });
  assert.equal(K.lock.files.find((x) => x.file === "reference/registration.json").sha256, K.kit.registration.sha256);
  // no file of the kit names the earlier rows commit 29c26bd (the frozen copies of other files are not the kit's text)
  const kitText = [path.join(KIT, "kit.json"), path.join(KIT, "values.json"), path.join(KIT, "README.md"), path.join(KIT, "packets/index.json"), ...R.KIT_FILES.map((f) => path.join(ROOT, f))].map((f) => fs.readFileSync(f, "utf8"));
  assert.ok(kitText.every((x) => !x.includes("29c26bd")));
  // a registration pinned at another commit or hash stops the kit
  const copy = tmp(); fs.cpSync(KIT, copy, { recursive: true });
  const kf = path.join(copy, "kit.json"); const kit = JSON.parse(fs.readFileSync(kf, "utf8")); kit.registration.sha256 = "0".repeat(64); fs.writeFileSync(kf, `${JSON.stringify(kit, null, 1)}\n`);
  assert.throws(() => R.loadKit(copy), /frozen\/reference\/registration\.json is not .* \(RR-CL6\)/);
  delete kit.registration; fs.writeFileSync(kf, `${JSON.stringify(kit, null, 1)}\n`);
  assert.throws(() => R.loadKit(copy), /kit\.json does not pin reference\/registration\.json/);
});

// ── Round 41: RR-CL11 (i), RR-CL12, N2, N4 ─────────────────────────────────────────────────────────────────────────
test("R41a RR-CL11 (i): the tolerance reaches every pair of numbers at the same position in a shaped or mapped field (GB-R40-02)", () => {
  const tol = { absolute: 1e-12 };
  const pm = { name: "per_model[score.json]", recorded: { from: "input" } };
  // GB-R40-02: mapped (b) {"m": 0.30000000000000004} against the record {m: 0.3}
  const ulpB = JSON.parse('{"m": 0.30000000000000004}');
  assert.notEqual(ulpB.m, 0.3);
  let c = R.cellOf(pm, { value: { m: 0.3 }, text: false }, ulpB, { m: 0.3 }, tol);
  assert.deepEqual([c.A_equals_record, c.B_equals_record, c.A_equals_B], [true, true, true]);
  assert.equal(R.labelOf([c]), "TEXT SUFFICES");
  c = R.cellOf(pm, { value: { m: 0.3 }, text: false }, ulpB, { m: 0.3 }, "none");
  assert.deepEqual([c.A_equals_record, c.B_equals_record, c.A_equals_B], [false, true, false]);
  assert.equal(R.labelOf([c]), "TEXT AMBIGUOUS");
  // program vs program: two programs 1 ULP apart inside cells, both away from the record: they agree (CODE DEPARTS)
  const cf = { name: "cells[cells.json]", recorded: { from: "input" } };
  c = R.cellOf(cf, { value: { x: [1, 2] }, text: false }, { x: [0.5, 2] }, { x: [0.5 + 2 ** -53, 2] }, tol);
  assert.deepEqual([c.A_equals_record, c.B_equals_record, c.A_equals_B], [false, false, true]);
  assert.equal(R.labelOf([c]), "CODE DEPARTS");
  // the ten cases of Grok Bot's cl11-probe.mjs (sha256 11bf1097...c8b5), at both tolerances: [A, record, equal at d]
  const u = 0.1 + 0.2;
  const cases = [
    [{ m: u }, { m: 0.3 }, true], [[u], [0.3], true], [[{ score: u }], [{ score: 0.3 }], true],
    [{ m: "0.3" }, { m: 0.3 }, false], [{ m: null }, { m: 0.3 }, false], [{}, { m: 0.3 }, false],
    [[0.3], [0.3, 0.3], false], [{ m: 0.31 }, { m: 0.3 }, false], [{ 0: 0.3 }, [0.3], false], [{ 1: 0.3 }, { "1": 0.3 }, true],
  ];
  for (const [a, rec, atD] of cases) {
    assert.equal(R.cellOf(pm, { value: rec, text: false }, a, a, tol).A_equals_record, atD, JSON.stringify([a, rec]));
    assert.equal(R.cellOf(pm, { value: rec, text: false }, a, a, "none").A_equals_record, R.canonicalJSON(a) === R.canonicalJSON(rec), JSON.stringify([a, rec]));
  }
  // through the runner and verify-table: shape option a, program A prints per_model with one count 1 ULP up
  const fx = F.wrapCodeProgram(K);
  assert.ok(fx.includes("process.stdout.write(JSON.stringify(printed));"), "the wrap-code program prints its output as printed");
  const nudge = F.asReply(fx.replace("process.stdout.write(JSON.stringify(printed));", "const nudge = (v) => { if (Array.isArray(v) || (v && typeof v === \"object\")) { for (const k of Object.keys(v)) { if (typeof v[k] === \"number\") { v[k] += 2 ** -50; return true; } if (nudge(v[k])) return true; } } return false; }; printed.nudged = nudge(printed.per_model); process.stdout.write(JSON.stringify(printed));"));
  assert.notEqual(nudge, F.asReply(fx), "the nudge must change the program");
  for (const [t0, want] of [[tol, "TEXT SUFFICES"], ["none", "TEXT AMBIGUOUS"]]) {
    const t = runWith({ values: vals({ numeric_tolerance: t0 }), programFor: (imp, vid) => (imp === "A" && vid === "crux-reask" ? nudge : WRAP) }).table;
    // the 3 advance receipts' per_model holds numbers (hits); the 4 elimination receipts' holds none, so nothing moves there
    const holdsNumber = (v) => (typeof v === "number" ? true : v && typeof v === "object" ? Object.values(v).some(holdsNumber) : false);
    const crux = t.rows.filter((r) => r.verifier_id === "crux-reask");
    const moved = crux.filter((r) => holdsNumber(r.cells.find((c) => c.field === "per_model[score.json]").record));
    assert.equal(moved.length, 3);
    assert.ok(moved.every((r) => r.row === want), `${JSON.stringify(t0)}: ${crux.map((r) => r.row)}`);
    assert.ok(crux.filter((r) => !moved.includes(r)).every((r) => r.row === "TEXT SUFFICES"));
    R.verifyTable(K, t);
  }
});

test("R41b RR-CL12: the leak scan runs on each program; a hit is a finding beside the row and never changes its outcome (GB-R40-01)", () => {
  const src = K.rule.verifiers["crux-reask"].rule_source.find((s) => s.path === "scripts/lib/crux-core.mjs");
  const core = K.at(src.commit, src.path).bytes.toString("utf8");
  const verbatim = F.asReply(core);
  const clean = program(PRINT_NULLS);
  assert.deepEqual(R.leakScan(K, "crux-reask", { p: R.extractProgram(clean).program }), [], "the clean program shares no 40+ character line with the code");
  // GB-R40-01: program A is crux-core.mjs verbatim, B is clean: one finding (A) beside each crux-reask row, rows unchanged
  const pf = (a, b) => (imp, vid) => (vid === "crux-reask" ? (imp === "A" ? a : b) : WRAP);
  let t = runWith({ programFor: pf(verbatim, clean) }).table;
  const crux = t.rows.filter((r) => r.verifier_id === "crux-reask");
  assert.ok(crux.length > 0);
  for (const r of crux) {
    assert.equal(r.findings.length, 1);
    assert.equal(r.findings[0].program, "A");
    assert.equal(r.findings[0].check, "leak scan (RR-CL12)");
    assert.equal(r.findings[0].lines, R.leakScan(K, "crux-reask", { p: core }).length);
    assert.equal(r.findings[0].lines, 132); // Grok Bot counted 132 lines of 40+ characters (GB-R40-01)
    assert.deepEqual(r.findings[0].code_files, ["scripts/lib/crux-core.mjs"]);
  }
  const strip = (rows) => rows.map(({ findings, ...r }) => r);
  assert.ok(crux.every((r) => r.row === "NOT REBUILT"), "crux-core.mjs alone prints nothing, so its rows are NOT REBUILT, as without the scan");
  assert.equal(t.result, R.verifyTable(K, t).result);
  // a copied line in a program that rebuilds the verdict: the row stays TEXT SUFFICES, with one finding per program
  const copied = core.split("\n").find((l) => l.trim().length >= R.LEAK_MIN && !l.includes("*/"));
  const wrapPlus = F.asReply(`${F.wrapCodeProgram(K)}\n/*\n${copied}\n*/\n`);
  const base = runWith({ values: vals({ field_shapes: C_BOTH }) }).table;
  t = runWith({ values: vals({ field_shapes: C_BOTH }), programFor: (imp, vid) => (vid === "crux-reask" && imp === "B" ? wrapPlus : WRAP) }).table;
  assert.deepEqual(t.rows.map((r) => r.row), base.rows.map((r) => r.row));
  assert.deepEqual(strip(t.rows).map((r) => r.cells), strip(base.rows).map((r) => r.cells));
  assert.equal(t.result, base.result);
  const r0 = t.rows.find((r) => r.verifier_id === "crux-reask");
  assert.equal(r0.row, "TEXT SUFFICES");
  assert.ok(r0.findings.find((f) => f.program === "B").hits.some((h) => h.line === copied.trim()));
  // the wrap-code fixture's own first line (import { createHash } from "node:crypto";) is also a line of each verifier's
  // code, so each wrap-code program carries one finding of one line beside every row it runs on; the rows are unchanged
  for (const r of t.rows.filter((x) => x.verifier_id !== "crux-reask")) {
    assert.deepEqual(r.findings.map((f) => [f.program, f.lines, f.hits[0].line]), [["A", 1, 'import { createHash } from "node:crypto";'], ["B", 1, 'import { createHash } from "node:crypto";']]);
    assert.equal(r.row, "TEXT SUFFICES");
  }
  // a clean program on both sides: no finding at all
  t = runWith({ programFor: (imp, vid) => (vid === "crux-reask" ? clean : WRAP) }).table;
  assert.ok(t.rows.filter((r) => r.verifier_id === "crux-reask").every((r) => !Object.hasOwn(r, "findings")));
  // verify-table recomputes each finding from its hit lines and refuses one changed or made up; a finding never decides
  // a label
  t = runWith({ programFor: pf(verbatim, clean) }).table;
  R.verifyTable(K, t);
  const bad = structuredClone(t); bad.rows.find((r) => r.verifier_id === "crux-reask").findings[0].lines += 1;
  assert.throws(() => R.verifyTable(K, bad), /does not recompute from its hit lines \(RR-CL12\)/);
  const fake = structuredClone(t); fake.rows.find((r) => r.verifier_id === "crux-reask").findings[0].hits[0].line = "x".repeat(50);
  assert.throws(() => R.verifyTable(K, fake), /names a line that is not a line of .* \(RR-CL12\)/);
  const twice = structuredClone(t); const tr = twice.rows.find((r) => r.verifier_id === "crux-reask"); tr.findings.push(tr.findings[0]);
  assert.throws(() => R.verifyTable(K, twice), /program A or B, once each \(RR-CL12\)/);
  const empty = structuredClone(t); empty.rows.find((r) => r.verifier_id === "crux-reask").findings = [];
  assert.throws(() => R.verifyTable(K, empty), /findings must be a list of 1 or 2 \(RR-CL12\)/);
});

test("R41c N2 and N4: kit.json names the registered problem; the README says which packets milestone 1's pins name", () => {
  assert.match(K.kit.status, /OMN-WORK-1797365009335-ee0dc5ed/);
  assert.doesNotMatch(K.kit.status, /nothing is registered/);
  assert.match(K.kit.status, /TEST-ONLY/);
  const readme = fs.readFileSync(path.join(KIT, "README.md"), "utf8");
  assert.match(readme, /N4/);
  assert.match(readme, /node scripts\/rule-rebuild-001\.mjs packets --values /);
  // the one command in the N4 note builds the packets from a values file (its rule_files and field_shapes) and prints
  // them in the form of pins.packets; the real path's pin check accepts exactly that
  const dir = tmp();
  const vf = writeJSON(path.join(dir, "values.json"), vals({ field_shapes: MAP_B }));
  const r = cli(["packets", "--values", vf, "--out", path.join(dir, "packets")]);
  assert.equal(r.status, 0, r.stderr);
  const pins = JSON.parse(r.stdout);
  const built = R.buildPackets(K, { ruleFiles: "named-registrations", fieldShapes: MAP_B });
  assert.deepEqual(pins, Object.fromEntries(Object.entries(built).map(([vid, p]) => [vid, p.no_written_rule ? "no-written-rule" : p.sha256])));
  for (const [vid, h] of Object.entries(pins)) assert.equal(R.sha256(fs.readFileSync(path.join(dir, "packets", `${vid}.json`))), h, vid);
  // they differ from the committed preview (option c) for crux-reask, the verifier the shapes touch
  const idx = JSON.parse(fs.readFileSync(path.join(KIT, "packets/index.json"), "utf8"));
  assert.notEqual(pins["crux-reask"], idx.options["named-registrations"]["crux-reask"].sha256);
  assert.equal(pins["legibility-001"], idx.options["named-registrations"]["legibility-001"].sha256);
  // the committed values.json (every value null) is refused, naming the two values; and the two ways do not mix
  assert.match(cli(["packets", "--values", path.join(KIT, "values.json")]).stderr, /curator values not set: rule_files, field_shapes \(V7\)/);
  assert.match(cli(["packets", "--values", vf, "--rule-files", "named-registrations"]).stderr, /takes rule_files and field_shapes from the values file/);
});
