// Tests for scripts/receipt-replay-save.mjs and scripts/receipt-replay-run.mjs (round 31 item 9A). Hermetic: every
// fetch is a fake (a function, or the TEST-ONLY record in scripts/fixtures/receipt-replay-run/), no key, no model call.
// No test runs the real sample against the network (that is milestone 3's registered run).
//   node --test scripts/test-receipt-replay-run.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { sha256, Refusal } from "./receipt-replay-check.mjs";
import { runReplay, fakeRecordFetch } from "./receipt-replay-run.mjs";
import { parseSampleLine, planInputs, saveBundle, getPublic } from "./receipt-replay-save.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FX = path.join(ROOT, "scripts/fixtures/receipt-replay-run");
const RECORD = path.join(FX, "record.json");
const T = { sampleFile: path.join(FX, "sample.TEST-ONLY.jsonl"), rulesFile: path.join(ROOT, "scripts/fixtures/receipt-replay/comparison-rule.TEST-ONLY.json"), freezeFile: path.join(FX, "freeze.TEST-ONLY.json"), testOnly: true, engine: "https://engine.test-only.invalid", timeoutMs: 200 };
const REAL = { sampleFile: path.join(ROOT, "research/open-work/receipt-replay/sample-2026-12-12.jsonl"), rulesFile: path.join(ROOT, "research/open-work/receipt-replay/comparison-rule.json"), freezeFile: path.join(ROOT, "research/open-work/receipt-replay/freeze-DL-0114.json") };
const FROZEN = {
  "scripts/receipt-replay-check.mjs": "a21c97792b1a7a2f3224cf4601fcba9d6d77251500062c00c098185126b96465",
  "research/open-work/receipt-replay/sample-2026-12-12.jsonl": "6388288d1596a37e698d8a74828d13ce5a83d50ce816f20388cb3eed3fb0d139",
  "research/open-work/receipt-replay/comparison-rule.json": "c2770dcd927783285698cfaa61a38abee9a3bf65b3bc3ca86ebf610b95214385",
};
const RUN = path.join(ROOT, "scripts/receipt-replay-run.mjs");
const SAVE = path.join(ROOT, "scripts/receipt-replay-save.mjs");
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rrrun-")), "out");
const read = (d, f) => fs.readFileSync(path.join(d, f), "utf8");
const rowsOf = (d) => read(d, "rows.jsonl").trim().split("\n").map((l) => JSON.parse(l));
const RAW = "https://raw.githubusercontent.com/justjlee/omnarai-memory-engine/" + "0".repeat(40) + "/research/open-work/receipt-replay/test-only/";
const PACKET_URL = "https://engine.test-only.invalid/api/open-work?id=OMN-WORK-1790000000000-eeeeeeee";
/** The fake record with some URLs overridden: {url: {status} | {timeout: true} | {network_error: true}}. */
function variantFile(overrides) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrrec-"));
  fs.cpSync(FX, dir, { recursive: true });
  const f = path.join(dir, "record.json");
  const rec = JSON.parse(fs.readFileSync(f, "utf8"));
  Object.assign(rec.urls, overrides);
  fs.writeFileSync(f, JSON.stringify(rec, null, 1));
  return f;
}
const variant = (overrides) => fakeRecordFetch(variantFile(overrides));
const assertHalted = (r, out, step, errRe) => {
  assert.ok(r.halted, "the run halted");
  assert.equal(r.halted.step, step);
  assert.match(r.halted.error, errRe);
  const h = JSON.parse(read(out, "HALTED.json"));
  assert.deepEqual(Object.keys(h), ["schema", "receipt_id", "step", "url_or_command", "error"]);
  assert.equal(h.schema, "receipt-replay-halt/1");
  assert.ok(!fs.existsSync(path.join(out, "rows.jsonl")), "no rows.jsonl on a halt");
  assert.ok(!fs.existsSync(path.join(out, "run.json")), "no run.json on a halt");
};

test("RS-01 fake run: three rows in sample order (REPRODUCED, CANNOT REPRODUCE naming data, MISMATCH total 41/42), result fail, run.json in THE RUN FILES FORMAT", async () => {
  const out = tmp();
  const r = await runReplay({ ...T, outDir: out, fetchImpl: fakeRecordFetch(RECORD) });
  assert.deepEqual(r.rows, ["REPRODUCED", "CANNOT REPRODUCE", "MISMATCH"]);
  assert.equal(r.result, "fail");
  const rows = rowsOf(out);
  assert.deepEqual(rows.map((x) => x.receipt_id), ["OMN-VR-1790000000001-aaaaaaa1", "OMN-VR-1790000000002-bbbbbbb2", "OMN-VR-1790000000003-ccccccc3"]);
  assert.ok(rows.every((x) => x.schema === "receipt-replay-row/1" && x.checker_sha256 === FROZEN["scripts/receipt-replay-check.mjs"]));
  assert.match(rows[1].missing.input, /^data: research\/open-work\/receipt-replay\/test-only\/run-b\/data\.json at 0{40}$/);
  assert.deepEqual(rows[1].missing.looked_for, [`${RAW}run-b/data.json`]);
  assert.deepEqual(rows[2].mismatch, [{ field: "total[results.json]", recorded: 41, recomputed: 42 }]);
  const run = JSON.parse(read(out, "run.json"));
  assert.deepEqual(Object.keys(run), ["schema", "test_only", "sample_sha256", "rule_sha256", "checker_commit", "checker_sha256", "bundles", "rows_sha256", "started_at", "finished_at", "result"]);
  assert.equal(run.rows_sha256, sha256(fs.readFileSync(path.join(out, "rows.jsonl"))));
  assert.equal(run.checker_commit, "4d45e1f3b6cc288bab922ff565e56830a7a80720");
  for (const [i, b] of run.bundles.entries()) assert.equal(b.manifest_sha256, sha256(fs.readFileSync(path.join(out, "bundles", `${String(i + 1).padStart(2, "0")}-${b.receipt_id}`, "bundle.json"))));
});

test("RS-02 HTTP 404 -> the input is declared missing with every URL tried -> CANNOT REPRODUCE row (never a halt)", async () => {
  const out = tmp();
  const r = await runReplay({ ...T, outDir: out, fetchImpl: variant({ [`${RAW}run-a/results.json`]: { status: 404 } }) });
  assert.equal(r.rows[0], "CANNOT REPRODUCE");
  const b = JSON.parse(read(path.join(out, "bundles/01-OMN-VR-1790000000001-aaaaaaa1"), "bundle.json"));
  const x = b.inputs.find((i) => i.role === "results");
  assert.deepEqual(x, { role: "results", path: "research/open-work/receipt-replay/test-only/run-a/results.json", commit: "0".repeat(40), missing: true, looked_at: [`${RAW}run-a/results.json`] });
  assert.match(rowsOf(out)[0].missing.input, /^results: /);
});

test("RS-03 a server error (HTTP 503) on an input -> HALTED.json, no rows.jsonl, even after earlier rows", async () => {
  const out = tmp();
  const r = await runReplay({ ...T, outDir: out, fetchImpl: variant({ [`${RAW}run-c/results.json`]: { status: 503 } }) });
  assertHalted(r, out, "save:input:results", /^server error: HTTP 503$/);
  assert.equal(r.halted.receipt_id, "OMN-VR-1790000000003-ccccccc3");
  assert.equal(r.halted.url_or_command, `${RAW}run-c/results.json`);
});

test("RS-04 a timeout -> HALTED.json (not declared missing), no rows.jsonl", async () => {
  const out = tmp();
  const r = await runReplay({ ...T, outDir: out, timeoutMs: 50, fetchImpl: variant({ [`${RAW}run-a/data.json`]: { timeout: true } }) });
  assertHalted(r, out, "save:input:data", /^timeout after 50 ms$/);
});

test("RS-05 a network failure -> HALTED.json", async () => {
  const out = tmp();
  const r = await runReplay({ ...T, outDir: out, fetchImpl: variant({ [`${RAW}run-b/results.json`]: { network_error: true } }) });
  assertHalted(r, out, "save:input:results", /^network failure: fetch failed/);
});

test("RS-06 the engine packet: 503 halts at save:packet (its 404 also halts: RS-23)", async () => {
  const out = tmp();
  assertHalted(await runReplay({ ...T, outDir: out, fetchImpl: variant({ [PACKET_URL]: { status: 503 } }) }), out, "save:packet", /HTTP 503/);
});

test("RS-07 a status that is neither 200 nor 404 (403, 429, 301 left unfollowed) halts; it is not evidence the file is missing", async () => {
  for (const status of [403, 429, 301]) {
    const out = tmp();
    assertHalted(await runReplay({ ...T, outDir: out, fetchImpl: variant({ [`${RAW}run-a/data.json`]: { status } }) }), out, "save:input:data", new RegExp(`HTTP ${status} \\(neither 200 nor 404`));
  }
});

test("RS-08 two runs on the same fake record: byte-identical rows.jsonl and run.json except started_at and finished_at", async () => {
  const o1 = tmp(), o2 = tmp();
  await runReplay({ ...T, outDir: o1, fetchImpl: fakeRecordFetch(RECORD), now: () => "2026-12-13T00:00:01.000Z" });
  await runReplay({ ...T, outDir: o2, fetchImpl: fakeRecordFetch(RECORD), now: () => "2026-12-14T09:09:09.999Z" });
  assert.equal(read(o1, "rows.jsonl"), read(o2, "rows.jsonl"));
  const strip = (d) => { const j = JSON.parse(read(d, "run.json")); delete j.started_at; delete j.finished_at; return JSON.stringify(j); };
  assert.equal(strip(o1), strip(o2));
  assert.notEqual(read(o1, "run.json"), read(o2, "run.json"));
  for (const b of fs.readdirSync(path.join(o1, "bundles"))) assert.equal(read(path.join(o1, "bundles", b), "bundle.json"), read(path.join(o2, "bundles", b), "bundle.json"));
});

test("RS-09 a sample, rule or checker whose sha256 differs from the freeze is refused before anything is written", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rrfz-"));
  const s = path.join(d, "sample.jsonl"); fs.writeFileSync(s, `${read(FX, "sample.TEST-ONLY.jsonl")}\n`);
  const r = path.join(d, "rule.json"); fs.writeFileSync(r, `${fs.readFileSync(T.rulesFile, "utf8")} `);
  const f = path.join(d, "freeze.json"); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(read(FX, "freeze.TEST-ONLY.json")), checker_sha256: "f".repeat(64) }));
  for (const [args, re] of [[{ sampleFile: s }, /sample_sha256 is/], [{ rulesFile: r }, /rule_sha256 is/], [{ freezeFile: f }, /checker_sha256 is/]]) {
    const out = tmp();
    await assert.rejects(runReplay({ ...T, ...args, outDir: out, fetchImpl: fakeRecordFetch(RECORD) }), (e) => e instanceof Refusal && re.test(e.message));
    assert.ok(!fs.existsSync(out), "nothing written");
  }
  // The real sample and rule against a freeze that names other hashes: refused the same way.
  const rf = path.join(d, "real-freeze.json"); fs.writeFileSync(rf, JSON.stringify({ ...JSON.parse(fs.readFileSync(REAL.freezeFile, "utf8")), sample_sha256: "0".repeat(64) }));
  await assert.rejects(runReplay({ ...REAL, freezeFile: rf, outDir: tmp(), fetchImpl: async () => { throw new Error("network"); } }), /sample_sha256 is 6388288d/);
});

test("RS-10 the frozen set as of DL-0114 (rule key back to open_values, 16ff45a): preflight passes and the run reaches the network (the DL-0113 refusal, 9A B1, is gone)", async () => {
  const urls = [];
  const out = tmp();
  const r = await runReplay({ ...REAL, outDir: out, fetchImpl: async (u) => { urls.push(u); return { status: 503, arrayBuffer: async () => new ArrayBuffer(0) }; } });
  assertHalted(r, out, "save:packet", /HTTP 503/);
  assert.deepEqual(urls, ["https://engine.omnarai.org/api/open-work?id=OMN-WORK-1796483167585-e6e4ef2d"]);
});

test("RS-11 with the one key renamed back (option A, on a COPY with its own freeze), preflight passes and the run reaches the network", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rrA-"));
  const rule = JSON.parse(fs.readFileSync(REAL.rulesFile, "utf8"));
  const fixed = Object.fromEntries(Object.entries(rule).map(([k, v]) => [k === "curator_values" ? "open_values" : k, v]));
  const rf = path.join(d, "comparison-rule.json"); fs.writeFileSync(rf, `${JSON.stringify(fixed, null, 1)}\n`);
  const ff = path.join(d, "freeze.json"); fs.writeFileSync(ff, JSON.stringify({ ...JSON.parse(fs.readFileSync(REAL.freezeFile, "utf8")), rule_sha256: sha256(fs.readFileSync(rf)) }));
  const urls = [];
  const out = tmp();
  const r = await runReplay({ ...REAL, rulesFile: rf, freezeFile: ff, outDir: out, fetchImpl: async (u) => { urls.push(u); return { status: 503, arrayBuffer: async () => new ArrayBuffer(0) }; } });
  assertHalted(r, out, "save:packet", /HTTP 503/);
  assert.deepEqual(urls, ["https://engine.omnarai.org/api/open-work?id=OMN-WORK-1796483167585-e6e4ef2d"]);
});

test("RS-12 every real sample line's inputs derive (all 9), each role the checker requires is planned, every path pinned to a 40-hex commit", () => {
  const rules = JSON.parse(fs.readFileSync(REAL.rulesFile, "utf8"));
  const lines = fs.readFileSync(REAL.sampleFile, "utf8").trim().split("\n").map((l, i) => parseSampleLine(l, `line ${i + 1}`));
  assert.equal(lines.length, 9);
  const counts = lines.map((l) => { const p = planInputs(l, rules, { testOnly: false }); assert.ok(p.inputs.every((x) => /^[0-9a-f]{40}$/.test(x.commit))); return p.inputs.length; });
  assert.deepEqual(counts, [5, 4, 6, 6, 7, 5, 5, 5, 5]);
  const p5 = planInputs(lines[4], rules, { testOnly: false });
  assert.equal(p5.profile, "bound-advance");
  assert.deepEqual(p5.inputs.find((x) => x.role === "score"), { role: "score", path: "research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/rerun-score/score.json", commit: "b669b4e097079357d625cdf271bf48325ff977f1" });
  assert.equal(planInputs(lines[5], rules, { testOnly: false }).inputs.find((x) => x.role === "replies").commit, "25f90e5032f02f41ff691c0eecee1ad9de326322");
});

test("RS-13 V4: TEST-ONLY inputs are refused on the real path and real ones under --test-only", async () => {
  await assert.rejects(runReplay({ ...T, testOnly: false, outDir: tmp() }), /TEST-ONLY freeze is refused on the real path/);
  await assert.rejects(runReplay({ ...REAL, testOnly: true, outDir: tmp() }), /--test-only runs only with a freeze marked test_only/);
  const rules = JSON.parse(fs.readFileSync(T.rulesFile, "utf8"));
  const tl = parseSampleLine(read(FX, "sample.TEST-ONLY.jsonl").split("\n")[0], "t");
  assert.throws(() => planInputs(tl, rules, { testOnly: false }), /TEST-ONLY and is refused on the real path/);
  const cli = spawnSync(process.execPath, [RUN, "--sample", REAL.sampleFile, "--rules", REAL.rulesFile, "--freeze", REAL.freezeFile, "--out", tmp(), "--fake-record", RECORD], { encoding: "utf8" });
  assert.equal(cli.status, 2);
  assert.match(cli.stderr, /--fake-record is TEST-ONLY/);
});

test("RS-14 V8: a duplicate key, a repeated receipt or a commit that is not 40-hex in the sample is refused", async () => {
  assert.throws(() => parseSampleLine('{"receipt_id":"OMN-VR-1790000000001-aaaaaaa1","receipt_id":"OMN-VR-1790000000001-aaaaaaa1"}', "dup"), /duplicate key "receipt_id"/);
  const l = JSON.parse(read(FX, "sample.TEST-ONLY.jsonl").split("\n")[0]);
  assert.throws(() => parseSampleLine(JSON.stringify({ ...l, run_files: { ...l.run_files, commit: "main" } }), "main"), /40-hex/);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rrdup-"));
  const s = path.join(d, "s.jsonl"); const text = `${JSON.stringify(l)}\n${JSON.stringify(l)}\n`; fs.writeFileSync(s, text);
  const f = path.join(d, "f.json"); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(read(FX, "freeze.TEST-ONLY.json")), sample_sha256: sha256(text) }));
  await assert.rejects(runReplay({ ...T, sampleFile: s, freezeFile: f, outDir: tmp() }), /appears twice/);
});

test("RS-15 V7: every curator input is required (no --freeze, no --sample) and --out must be new or empty", async () => {
  for (const drop of ["--freeze", "--sample", "--rules", "--out"]) {
    const args = { "--sample": T.sampleFile, "--rules": T.rulesFile, "--freeze": T.freezeFile, "--out": tmp() };
    delete args[drop];
    const cli = spawnSync(process.execPath, [RUN, ...Object.entries(args).flat(), "--test-only", "--fake-record", RECORD], { encoding: "utf8" });
    assert.equal(cli.status, 2, drop);
    assert.match(cli.stderr, /is required; it has no default/);
  }
  const out = tmp(); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, "x"), "");
  await assert.rejects(runReplay({ ...T, outDir: out, fetchImpl: fakeRecordFetch(RECORD) }), /is not empty/);
});

test("RS-16 a checker refusal (exit 2) halts the run at step check, naming the command", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrbad-"));
  fs.cpSync(FX, dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "record/packet.json"), "<html>not json</html>");
  const out = tmp();
  const r = await runReplay({ ...T, outDir: out, fetchImpl: fakeRecordFetch(path.join(dir, "record.json")) });
  assertHalted(r, out, "check", /^exit 2: packet\.json: not JSON/);
  assert.match(r.halted.url_or_command, /^node scripts\/receipt-replay-check\.mjs --bundle /);
});

test("RS-17 getPublic: 200 bytes, 404 missing, a body that fails mid-read halts; it never throws", async () => {
  const ok = await getPublic(async () => ({ status: 200, arrayBuffer: async () => new TextEncoder().encode("hi").buffer }), "u", { timeoutMs: 100 });
  assert.equal(Buffer.from(ok.bytes).toString(), "hi");
  assert.deepEqual(await getPublic(async () => ({ status: 404 }), "u", { timeoutMs: 100 }), { missing: true });
  const cut = await getPublic(async () => ({ status: 200, arrayBuffer: async () => { throw new TypeError("terminated"); } }), "u", { timeoutMs: 100 });
  assert.match(cut.halt, /^network failure reading the body: terminated/);
});

test("RS-18 CLI: the fake run exits 0 and prints its rows; the saver CLI refuses with no --out (V7) and a TEST-ONLY line on the real path (V4), fetching nothing", () => {
  const out = tmp();
  const a = execFileSync(process.execPath, [RUN, "--sample", T.sampleFile, "--rules", T.rulesFile, "--freeze", T.freezeFile, "--out", out, "--test-only", "--fake-record", RECORD], { encoding: "utf8" });
  assert.match(a, /"result":"fail","rows":\["REPRODUCED","CANNOT REPRODUCE","MISMATCH"\]/);
  const s1 = spawnSync(process.execPath, [SAVE, "--sample", T.sampleFile, "--line", "1", "--rules", T.rulesFile], { encoding: "utf8" });
  assert.equal(s1.status, 2); assert.match(s1.stderr, /--out is required/);
  const o2 = tmp();
  const s2 = spawnSync(process.execPath, [SAVE, "--sample", T.sampleFile, "--line", "1", "--rules", T.rulesFile, "--out", o2], { encoding: "utf8" });
  assert.equal(s2.status, 2); assert.match(s2.stderr, /refused on the real path/); assert.ok(!fs.existsSync(o2));
});

test("RS-19 rebuilding the fake record changes no file (deterministic builder)", () => {
  const hashes = () => { const out = {}; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else out[path.relative(FX, f)] = sha256(fs.readFileSync(f)); } }; walk(FX); return out; };
  const before = hashes();
  execFileSync(process.execPath, [path.join(ROOT, "scripts/build-receipt-replay-run-fixtures.mjs")]);
  assert.deepEqual(hashes(), before);
});

test("RS-20 saveBundle refuses a non-https engine and a non-empty folder", async () => {
  const rules = JSON.parse(fs.readFileSync(T.rulesFile, "utf8"));
  const line = parseSampleLine(read(FX, "sample.TEST-ONLY.jsonl").split("\n")[0], "t");
  await assert.rejects(saveBundle({ line, rules, outDir: tmp(), engine: "http://x", testOnly: true }), /https/);
  const out = tmp(); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, "x"), "");
  await assert.rejects(saveBundle({ line, rules, outDir: out, engine: "https://e.invalid", testOnly: true, fetchImpl: fakeRecordFetch(RECORD) }), /not empty/);
});

test("RS-22 Dot 5A B1: redirects are not followed; a 3xx or a redirected 404/200 halts before the 404/200 rules", async () => {
  // The fetch option itself: never "follow".
  const seen = [];
  await getPublic(async (u, o) => { seen.push(o); return { status: 200, arrayBuffer: async () => new ArrayBuffer(0) }; }, "u", { timeoutMs: 100 });
  assert.ok(["manual", "error"].includes(seen[0].redirect), `redirect option is ${seen[0].redirect}`);
  // Fault case 1: {status: 404, redirected: true} is NOT a declared-missing file.
  const r404 = await getPublic(async () => ({ status: 404, redirected: true, url: "https://elsewhere.invalid/x", arrayBuffer: async () => new ArrayBuffer(0) }), "u", { timeoutMs: 100 });
  assert.equal(r404.missing, undefined); assert.match(r404.halt, /^redirected answer \(final HTTP 404 from https:\/\/elsewhere\.invalid\/x\)/);
  // Fault case 2: {status: 200, redirected: true} is NOT the pinned bytes.
  const r200 = await getPublic(async () => ({ status: 200, redirected: true, url: "https://elsewhere.invalid/y", arrayBuffer: async () => new TextEncoder().encode("other bytes").buffer }), "u", { timeoutMs: 100 });
  assert.equal(r200.bytes, undefined); assert.match(r200.halt, /^redirected answer \(final HTTP 200 /);
  // A bare 302 (what "manual" hands back) halts too.
  assert.match((await getPublic(async () => ({ status: 302 }), "u", { timeoutMs: 100 })).halt, /^HTTP 302 \(neither 200 nor 404: a redirect, not followed/);
  // Through the run: a redirected 404 on run-b/data.json (otherwise a CANNOT REPRODUCE row) and a redirected 200 on
  // run-a/data.json (otherwise REPRODUCED) both halt with HALTED.json and no rows.
  const o1 = tmp();
  assertHalted(await runReplay({ ...T, outDir: o1, fetchImpl: variant({ [`${RAW}run-b/data.json`]: { status: 404, redirected: true } }) }), o1, "save:input:data", /^redirected answer \(final HTTP 404 /);
  const o2 = tmp();
  assertHalted(await runReplay({ ...T, outDir: o2, fetchImpl: variant({ [`${RAW}run-a/data.json`]: { status: 200, redirected: true, file: "record/research/open-work/receipt-replay/test-only/run-a/data.json" } }) }), o2, "save:input:data", /^redirected answer \(final HTTP 200 /);
});

test("RS-23 Buffy 12A B1: a 404 from the ENGINE PACKET route halts at save:packet (exit 3, HALTED.json, no rows.jsonl or run.json); it is not a declared-missing input", async () => {
  const out = tmp();
  const r = await runReplay({ ...T, outDir: out, fetchImpl: variant({ [PACKET_URL]: { status: 404 } }) });
  assertHalted(r, out, "save:packet", /^HTTP 404 for the engine packet: the packet is not an input file/);
  assert.equal(r.halted.receipt_id, "OMN-VR-1790000000001-aaaaaaa1");
  assert.equal(r.halted.url_or_command, PACKET_URL);
  assert.ok(!fs.existsSync(path.join(out, "bundles/01-OMN-VR-1790000000001-aaaaaaa1/bundle.json")), "no bundle with a missing packet");
  // The CLI: exit 3, not an answer.
  const o2 = tmp();
  const cli = spawnSync(process.execPath, [RUN, "--sample", T.sampleFile, "--rules", T.rulesFile, "--freeze", T.freezeFile, "--out", o2, "--test-only", "--fake-record", variantFile({ [PACKET_URL]: { status: 404 } })], { encoding: "utf8" });
  assert.equal(cli.status, 3, cli.stderr);
  assert.equal(cli.stdout, "");
  assert.equal(JSON.parse(read(o2, "HALTED.json")).step, "save:packet");
  assert.ok(!fs.existsSync(path.join(o2, "rows.jsonl")) && !fs.existsSync(path.join(o2, "run.json")));
  // Input files keep revision 2's rule: 404 = declared missing (RS-02), anything else non-200 = halt (RS-03, RS-07).
});

test("RS-24 Buffy 12A B2: an error after --out exists is a crash (exit 4, HALTED.json step crash with a time), never 'refused' (exit 2); rows.jsonl never stands without run.json", async () => {
  // Fault case: a TEST-ONLY sample line whose run folder is the rule FILE's path (".../test-sum-rule.mjs/"), so saving
  // its data.json must make a folder where test-sum-rule.mjs was just written: an fs error (EEXIST/ENOTDIR) after files exist.
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "rrcrash-"));
  const l = JSON.parse(read(FX, "sample.TEST-ONLY.jsonl").split("\n")[0]);
  const runDir = "research/open-work/receipt-replay/test-only/test-sum-rule.mjs/";
  const text = `${JSON.stringify({ ...l, run_files: { ...l.run_files, paths: [runDir] } })}\n`;
  const s = path.join(d, "sample.jsonl"); fs.writeFileSync(s, text);
  const f = path.join(d, "freeze.json"); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(read(FX, "freeze.TEST-ONLY.json")), sample_sha256: sha256(text) }));
  const rec = variantFile({ [`${RAW}test-sum-rule.mjs/data.json`]: { status: 200, file: "record/research/open-work/receipt-replay/test-only/run-a/data.json" } });
  const crashed = (out, cli) => {
    assert.equal(cli.status, 4, cli.stderr);
    assert.doesNotMatch(cli.stderr, /refused/);
    assert.match(cli.stderr, /STOPPED \(crash\) after files were written; not an answer/);
    const h = JSON.parse(read(out, "HALTED.json"));
    assert.deepEqual(Object.keys(h), ["schema", "receipt_id", "step", "url_or_command", "error", "at"]);
    assert.equal(h.schema, "receipt-replay-halt/1"); assert.equal(h.step, "crash"); assert.equal(h.receipt_id, l.receipt_id);
    assert.match(h.error, /EEXIST|ENOTDIR/); assert.match(h.at, /^\d{4}-\d\d-\d\dT/);
    assert.ok(!fs.existsSync(path.join(out, "rows.jsonl")) && !fs.existsSync(path.join(out, "run.json")));
  };
  const o1 = tmp();
  crashed(o1, spawnSync(process.execPath, [RUN, "--sample", s, "--rules", T.rulesFile, "--freeze", f, "--out", o1, "--test-only", "--fake-record", rec], { encoding: "utf8" }));
  // saveBundle on the same line marks the error filesWritten (the saver CLI then exits 4, not 2). The saver CLI itself
  // has no fake record, so it is not run here (it would read the network).
  const rules = JSON.parse(fs.readFileSync(T.rulesFile, "utf8"));
  const bd = tmp();
  await assert.rejects(saveBundle({ line: parseSampleLine(text, "crash"), rules, outDir: bd, engine: T.engine, testOnly: true, timeoutMs: 200, fetchImpl: fakeRecordFetch(rec) }), (e) => e.filesWritten === bd && /EEXIST|ENOTDIR/.test(e.message));
  assert.ok(!fs.existsSync(path.join(bd, "bundle.json")));
  // In-process: rows.jsonl and run.json are renamed into place only at the end, run.json last. A crash at that last
  // step (now() throws when finished_at is taken) leaves neither, and no temp file: only HALTED.json and the bundles.
  let calls = 0;
  const o2 = tmp();
  const r = await runReplay({ ...T, outDir: o2, fetchImpl: fakeRecordFetch(RECORD), now: () => { calls += 1; if (calls === 2) throw new Error("TEST-ONLY clock failure"); return "2026-12-13T00:00:00.000Z"; } });
  assert.ok(r.crashed, "the run reports a crash");
  assert.equal(r.crashed.step, "crash"); assert.equal(r.crashed.url_or_command, "write rows.jsonl and run.json"); assert.match(r.crashed.error, /TEST-ONLY clock failure/);
  assert.deepEqual(fs.readdirSync(o2).sort(), ["HALTED.json", "bundles"]);
  // A refusal before anything is written is still exit 2 and writes nothing into a non-empty --out.
  const o3 = tmp(); fs.mkdirSync(o3, { recursive: true }); fs.writeFileSync(path.join(o3, "x"), "");
  const ref = spawnSync(process.execPath, [RUN, "--sample", T.sampleFile, "--rules", T.rulesFile, "--freeze", T.freezeFile, "--out", o3, "--test-only", "--fake-record", RECORD], { encoding: "utf8" });
  assert.equal(ref.status, 2); assert.match(ref.stderr, /is not empty/); assert.deepEqual(fs.readdirSync(o3), ["x"]);
});

after(() => {
  // RS-21 no frozen file is changed by anything above (checked after every test has run).
  for (const [f, h] of Object.entries(FROZEN)) assert.equal(sha256(fs.readFileSync(path.join(ROOT, f))), h, `${f} changed`);
});
test("RS-21 no frozen file is changed: checker, sample and comparison rule hash to DL-0113 (checked here and again after all tests)", () => {
  for (const [f, h] of Object.entries(FROZEN)) assert.equal(sha256(fs.readFileSync(path.join(ROOT, f))), h, f);
});
