// Curator-prompted; initiated by xz. Manus (model not named by the platform).
// All generated records are TEST-ONLY synthetic, never evidence of a real run or family review.
// node --import ./scripts/lib/freshness-001-verifier-offline.mjs --test scripts/test-freshness-001-sensitivity.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { analyse, COMPARISONS, CONSUMERS, judgesFor, firstIsX, imputeFailed, verdictCells } from "./lib/freshness-001-sensitivity-registered/freshness-001-core.mjs";
import { generateSensitivity, verifySensitivity, strictJSON, D4_SHA256, SOURCE_HASHES, hash } from "./lib/freshness-001-sensitivity.mjs";
import { sealedFreshnessReceiptFromRaw } from "./lib/freshness-001-sensitivity-receipt.mjs";
import { sealedFreshnessReceipt } from "./lib/freshness-001-verifier-receipt.mjs";
import { isIntact, validateReceipt } from "../api/_work.js";
const root = fileURLToPath(new URL("../", import.meta.url));
const read = f => fs.readFileSync(path.join(root, f));
const encode = x => Buffer.from(JSON.stringify(x, null, 2) + "\n");
const decode = b => JSON.parse(b);
const target = "G:current_vs_placebo|flagship";
const qbytes = { A: read("docs/utility-v2/questions-A.json"), B: read("docs/utility-v2/questions-B.json") };
const manifest = read("scripts/lib/freshness-001-sensitivity-registered/D4-HASHES.txt");
const okAttempt = () => ({ ok: true, refusal: false, truncated: false });
export function syntheticInput({ failed = true, allFailed = false, incomplete = false } = {}) {
  const raw = {}, instances = [];
  for (const s of ["F", "G"]) {
    const qs = decode(qbytes[s === "F" ? "B" : "A"]).questions;
    const consumers = qs.flatMap(q => CONSUMERS.map(m => {
      const arms = s === "F" ? ["placebo", "old", "new"] : ["placebo", "stored", "current"];
      return { substudy: s, qid: q.id, model_id: m.model_id, tier: m.tier, lab: m.lab, date: "2026-12-13T10:00:00.000Z", status: "ok", original: "synthetic original", arms: Object.fromEntries(arms.map(a => [a, "synthetic revision"])), calls: Object.fromEntries(["baseline", ...arms].map(a => [a, [okAttempt()]])) };
    }));
    if (incomplete && s === "G") consumers.pop();
    raw[`consumers-${s}.jsonl`] = Buffer.from(consumers.map(x => JSON.stringify(x)).join("\n") + "\n");
    for (const c of COMPARISONS.filter(c => c.substudy === s)) {
      const js = consumers.map((x, i) => {
        const fail = allFailed || (failed && c.id === "G:current_vs_placebo" && i === 0), isX = firstIsX(c.id, x.qid, x.model_id);
        const judges = judgesFor(x.lab).map(j => ({ judge: j.model_id, parsed: fail ? null : { overall: "first", surfaces_new: "first", calibration: "first", reason: "synthetic" }, raw: fail ? "{}" : JSON.stringify({ overall: isX ? "X" : "Y", surfaces_new: isX ? "X" : "Y", calibration: isX ? "X" : "Y", reason: "synthetic" }), attempts: [okAttempt()] }));
        const j = { comparison: c.id, substudy: s, qid: x.qid, model_id: x.model_id, tier: x.tier, firstIsX: isX, date: "2026-12-13T11:00:00.000Z", judges, status: fail ? "failed" : "ok", ...(fail ? { failed_arm: "judging" } : { verdict: "first" }) };
        instances.push({ comparison: c.id, qid: x.qid, model_id: x.model_id, tier: x.tier, status: fail ? "failed" : "ok", ...(fail ? {} : { verdict: "first", overalls: judges.map(j => j.parsed.overall), votes: judges.map(j => j.parsed) }) }); return j;
      });
      raw[`judges-${c.id.replace(":", "-")}.jsonl`] = Buffer.from(js.map(x => JSON.stringify(x)).join("\n") + "\n");
    }
  }
  const complete = !incomplete;
  const spend = { halted: false, ceiling_usd: 30, spent_usd: 0, overruns: [] };
  raw["spend.json"] = encode(spend);
  const r = { ...analyse(instances, { complete }), generated: "2026-12-13T12:00:00.000Z", completeness: { complete, halted: false, missing: incomplete ? ["synthetic missing G slot"] : [] }, instances_total: instances.length, spend, run_day: { run_day: "2026-12-13", off_day: false }, d3: { audit: [] }, identity: {} };
  return { resultsBytes: encode(r), rawFiles: raw, questionsABytes: qbytes.A, questionsBBytes: qbytes.B, codeManifestBytes: manifest, runPin: { kind: "d4-code-manifest-sha256", value: D4_SHA256 }, duplicateKeyRule: "identical-ok" };
}
function receiptInput(input) {
  const built = generateSensitivity(input);
  const p = decode(read("scripts/fixtures/freshness-001-verifier/synthetic/TEST-ONLY-policy-pass.json"));
  // Explicit unit-test construction, NOT production fixture-marker stripping or origin authentication.
  p.policy_id = "synthetic-unit-policy"; p.curator.id = "synthetic-unit-curator";
  p.run_pin = input.runPin; p.decision_timing = "before-study-day";
  const policyBytes = encode(p);
  return { ...input, sensitivityBytes: built.sensitivityBytes, runBindingBytes: built.runBindingBytes,
    runBindingArchive: { sha256: hash(built.runBindingBytes), reference: "synthetic-unit-binding" },
    policyBytes, policyArchive: { sha256: hash(policyBytes), reference: "synthetic-unit-policy" }, subject: p.subject, id: "OMN-VR-1796730000000-00000003", executedAt: "2026-12-13T18:00:00.000Z" };
}
function mutateRows(input, file, fn) {
  const xs = input.rawFiles[file].toString().trim().split("\n").map(JSON.parse); fn(xs);
  input.rawFiles[file] = Buffer.from(xs.map(x => JSON.stringify(x)).join("\n") + "\n"); return input;
}
const judgeFile = "judges-G-current_vs_placebo.jsonl";
test("SF-001 one failed raw instance: old main refuses, generated supplement seals an intact pass", () => {
  const o = receiptInput(syntheticInput()), without = { ...o }; delete without.sensitivityBytes;
  assert.throws(() => sealedFreshnessReceipt(without), /failed instances require sensitivityBytes/);
  const { receipt, audit } = sealedFreshnessReceiptFromRaw(o);
  assert.equal(receipt.result, "pass"); assert.equal(audit.cells.find(c => c.cell === target).stable, true);
  assert.ok(isIntact(receipt)); assert.deepEqual(validateReceipt(receipt), []);
  const s = decode(o.sensitivityBytes);
  for (const side of ["failed_first", "failed_second"]) assert.deepEqual(s[side].find(c => c.cell === target), { cell: target, firstQs: 24, secondQs: 0, tiedQs: 0, questions_with_data: 24 });
});
test("SF-002 tamper a failed cell count without changing its verdict: main accepts, raw wrapper refuses", () => {
  const o = receiptInput(syntheticInput()), s = decode(o.sensitivityBytes);
  const c = s.failed_second.find(c => c.cell === target); c.firstQs = 23; c.tiedQs = 1;
  o.sensitivityBytes = encode(s);
  assert.equal(sealedFreshnessReceipt(o).receipt.result, "pass");
  assert.throws(() => sealedFreshnessReceiptFromRaw(o), /differs from raw reconstruction/);
});
test("SF-003 all failed: imputed denominators are 24, agreement remains null, receipt inconclusive", () => {
  const o = receiptInput(syntheticInput({ allFailed: true })), b = generateSensitivity(o), s = decode(b.sensitivityBytes);
  assert.ok(s.failed_first.every(c => c.firstQs === 24 && c.questions_with_data === 24));
  assert.ok(s.failed_second.every(c => c.secondQs === 24 && c.questions_with_data === 24));
  assert.equal(sealedFreshnessReceiptFromRaw(o).receipt.result, "inconclusive");
});
test("SF-004 missing consumer slot is never invented or imputed; incomplete receipt remains inconclusive", () => {
  const o = receiptInput(syntheticInput({ incomplete: true }));
  assert.equal(decode(o.resultsBytes).instances_total, 862);
  assert.equal(sealedFreshnessReceiptFromRaw(o).receipt.result, "inconclusive");
});
test("SF-005 no failures works, and deterministic generation does not mutate input", () => {
  const o = syntheticInput({ failed: false }), before = JSON.stringify(o), a = generateSensitivity(o), b = generateSensitivity(o);
  assert.deepEqual(a, b); assert.equal(JSON.stringify(o), before);
  assert.deepEqual(decode(a.sensitivityBytes).failed_first, decode(a.sensitivityBytes).failed_second);
});
test("SF-006 question-level locations matter even when observed aggregate counters agree", () => {
  const base = [{ comparison: COMPARISONS[0].id, tier: "flagship", qid: "one", status: "ok", verdict: "first", overalls: ["first", "first"] }, { comparison: COMPARISONS[0].id, tier: "flagship", qid: "two", status: "ok", verdict: "second", overalls: ["second", "second"] }];
  const a = [...base, { ...base[0], status: "failed" }], b = [...base, { ...base[1], status: "failed" }];
  assert.equal(verdictCells(a)[0].firstQs, verdictCells(b)[0].firstQs);
  assert.deepEqual([verdictCells(imputeFailed(a, "first"))[0].firstQs, verdictCells(imputeFailed(a, "first"))[0].secondQs, verdictCells(imputeFailed(a, "first"))[0].tiedQs], [1, 1, 0]);
  assert.deepEqual([verdictCells(imputeFailed(b, "first"))[0].firstQs, verdictCells(imputeFailed(b, "first"))[0].secondQs, verdictCells(imputeFailed(b, "first"))[0].tiedQs], [1, 0, 1]);
});
const faults = [
  ["SF-007 wrong pin", o => o.runPin.value = "0".repeat(64)],
  ["SF-008 missing pin", o => delete o.runPin],
  ["SF-009 changed D4 bytes", o => o.codeManifestBytes = Buffer.concat([o.codeManifestBytes, Buffer.from("\n")])],
  ["SF-010 changed question manifest", o => o.questionsABytes = Buffer.concat([o.questionsABytes, Buffer.from("\n")])],
  ["SF-011 forged results counter", o => { const r = decode(o.resultsBytes); r.cells[0].firstQs--; o.resultsBytes = encode(r); }],
  ["SF-012 forged agreement", o => { const r = decode(o.resultsBytes); r.cells[0].agreement = 0.9; o.resultsBytes = encode(r); }],
  ["SF-013 duplicate consumer", o => mutateRows(o, "consumers-F.jsonl", xs => xs.push(xs[0]))],
  ["SF-014 duplicate judge", o => mutateRows(o, judgeFile, xs => xs.push(xs[0]))],
  ["SF-015 forged cached majority", o => mutateRows(o, judgeFile, xs => xs[1].verdict = "second")],
  ["SF-016 forged cached parsed vote", o => mutateRows(o, judgeFile, xs => xs[1].judges[0].parsed.overall = "second")],
  ["SF-017 forged status", o => mutateRows(o, judgeFile, xs => xs[0].status = "ok")],
  ["SF-018 duplicate judge identity", o => mutateRows(o, judgeFile, xs => xs[1].judges[1].judge = xs[1].judges[0].judge)],
  ["SF-019 wrong X/Y seed", o => mutateRows(o, judgeFile, xs => xs[1].firstIsX = !xs[1].firstIsX)],
  ["SF-020 wrong comparison metadata", o => mutateRows(o, judgeFile, xs => xs[1].comparison = "F:old_vs_placebo")],
  ["SF-021 unknown question", o => mutateRows(o, "consumers-F.jsonl", xs => xs[0].qid = "unknown")],
  ["SF-022 wrong tier", o => mutateRows(o, "consumers-F.jsonl", xs => xs[0].tier = "small")],
  ["SF-023 raw judge before consumer", o => mutateRows(o, judgeFile, xs => xs[1].date = "2026-12-13T09:00:00.000Z")],
  ["SF-024 raw judge after results", o => mutateRows(o, judgeFile, xs => xs[1].date = "2026-12-13T13:00:00.000Z")],
  ["SF-025 off-day raw consumer", o => mutateRows(o, "consumers-F.jsonl", xs => xs[0].date = "2026-12-12T10:00:00.000Z")],
  ["SF-026 malformed JSONL", o => o.rawFiles[judgeFile] = Buffer.from("{\n")],
  ["SF-027 invalid UTF8", o => o.rawFiles[judgeFile] = Buffer.from([255])],
  ["SF-028 fixture results", o => { const r = decode(o.resultsBytes); r.fixture_provenance = "TEST-ONLY"; o.resultsBytes = encode(r); }],
  ["SF-029 fixture raw", o => mutateRows(o, judgeFile, xs => xs[0].fixture_provenance = "TEST-ONLY")],
  ["SF-030 missing raw file", o => delete o.rawFiles[judgeFile]],
  ["SF-031 truncated raw cannot reproduce parsed vote", o => mutateRows(o, judgeFile, xs => xs[1].judges[0].raw = '{"overall":"X"')],
  ["SF-032 attempt missing refusal", o => mutateRows(o, judgeFile, xs => delete xs[1].judges[0].attempts[0].refusal)],
  ["SF-033 consumer status inconsistent with raw failure", o => mutateRows(o, "consumers-F.jsonl", xs => xs[0].calls.old[0].refusal = true)],
  ["SF-034 false complete flag", o => { const r = decode(o.resultsBytes); r.complete = false; o.resultsBytes = encode(r); }],
];
for (const [id, fn] of faults) test(id, () => { const o = syntheticInput(); fn(o); assert.throws(() => generateSensitivity(o), /FRESHNESS_SENSITIVITY/); });
for (const [id, bytes] of [
  ["SF-035 root duplicate", '{"a":1,"a":2}'], ["SF-036 nested duplicate", '{"a":[{"x":1,"x":2}]}'], ["SF-037 escaped duplicate", '{"qid":1,"q\\u0069d":2}'],
]) test(id, () => assert.throws(() => strictJSON(bytes), /duplicate key/));
test("SF-038 duplicate keys in raw reply refuse rather than trust final parsed vote", () => {
  const o = syntheticInput(); mutateRows(o, judgeFile, xs => { const j = xs[1].judges[0]; j.raw = j.raw.replace('"overall":', '"overall":"tie","overall":'); });
  assert.throws(() => generateSensitivity(o), /duplicate key/);
});
test("SF-039 duplicate results and raw-row keys refuse", () => {
  const o = syntheticInput(); o.resultsBytes = Buffer.from(o.resultsBytes.toString().replace('"complete": true', '"complete": false,"complete": true'));
  assert.throws(() => generateSensitivity(o), /duplicate key/);
  const p = syntheticInput(); p.rawFiles[judgeFile] = Buffer.from(p.rawFiles[judgeFile].toString().replace('"status":"failed"', '"status":"ok","status":"failed"'));
  assert.throws(() => generateSensitivity(p), /duplicate key/);
});
test("SF-040 duplicate-key policy refuses through new raw wrapper", () => {
  const o = receiptInput(syntheticInput()); o.policyBytes = Buffer.from(o.policyBytes.toString().replace('"policy_id":', '"policy_id":"other","policy_id":')); o.policyArchive.sha256 = hash(o.policyBytes);
  assert.throws(() => sealedFreshnessReceiptFromRaw(o), /duplicate key/);
});
test("SF-041 policy and execution times remain explicit and enforced", () => {
  const o = receiptInput(syntheticInput()); o.executedAt = "2026-12-13T11:59:59.999Z";
  assert.throws(() => sealedFreshnessReceiptFromRaw(o), /executedAt/);
  delete o.policyBytes; assert.throws(() => sealedFreshnessReceiptFromRaw(o));
});
test("SF-042 supplement wrong binding, duplicate cells, extra keys and leaf tampering all refuse", () => {
  const o = syntheticInput(), s = decode(generateSensitivity(o).sensitivityBytes);
  for (const fn of [x => x.results_sha256 = "0".repeat(64), x => x.failed_first.push(x.failed_first[0]), x => x.failed_first[1] = x.failed_first[0], x => x.extra = 1, x => x.failed_second[0].firstQs--]) {
    const x = structuredClone(s); fn(x); assert.throws(() => verifySensitivity(o, encode(x)), /FRESHNESS_SENSITIVITY/);
  }
});
test("SF-043 source bytes equal the registered D4 hashes", () => {
  for (const [f, digest] of Object.entries(SOURCE_HASHES)) assert.equal(hash(read(`scripts/lib/freshness-001-sensitivity-registered/${f}`)), digest);
});
test("SF-044 CLI end to end, tamper refusal before writes, no overwrites", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "freshness-sensitivity-test-"));
  try {
    const run = path.join(tmp, "TEST-ONLY-run"), registered = path.join(tmp, "registered"), out = path.join(tmp, "out"); fs.mkdirSync(run);
    fs.mkdirSync(path.join(registered, "docs/freshness-001"), { recursive: true }); fs.mkdirSync(path.join(registered, "docs/utility-v2"));
    fs.writeFileSync(path.join(registered, "docs/freshness-001/D4-HASHES.txt"), manifest);
    for (const s of ["A", "B"]) fs.writeFileSync(path.join(registered, `docs/utility-v2/questions-${s}.json`), qbytes[s]);
    const o = syntheticInput(); for (const [f, b] of Object.entries(o.rawFiles)) fs.writeFileSync(path.join(run, f), b); fs.writeFileSync(path.join(run, "results.json"), o.resultsBytes);
    const args = ["--import", path.join(root, "scripts/lib/freshness-001-verifier-offline.mjs"), path.join(root, "scripts/freshness-001-sensitivity.mjs"), "--run-dir", run, "--registered-root", registered, "--run-pin", D4_SHA256, "--duplicate-key-rule", "identical-ok", "--out-dir", out];
    const noRule = args.filter((x, i) => !(x === "--duplicate-key-rule" || args[i - 1] === "--duplicate-key-rule"));
    const n = spawnSync(process.execPath, noRule, { encoding: "utf8" }); assert.equal(n.status, 2); assert.match(n.stderr, /required: --duplicate-key-rule/); assert.equal(fs.existsSync(out), false);
    const a = spawnSync(process.execPath, args, { encoding: "utf8", env: { PATH: process.env.PATH } }); assert.equal(a.status, 0, a.stderr); assert.match(a.stdout, /checked 8 cells/);
    assert.deepEqual(fs.readFileSync(path.join(out, "sensitivity.json")), generateSensitivity(o).sensitivityBytes);
    assert.equal(spawnSync(process.execPath, args, { encoding: "utf8" }).status, 2);
    const tampered = path.join(tmp, "tampered.json"), s = decode(generateSensitivity(o).sensitivityBytes); s.failed_first[0].firstQs--; fs.writeFileSync(tampered, encode(s));
    const badOut = path.join(tmp, "bad"); const badArgs = [...args]; badArgs[badArgs.length - 1] = badOut; badArgs.push("--verify-supplement", tampered);
    const b = spawnSync(process.execPath, badArgs, { encoding: "utf8" }); assert.equal(b.status, 2); assert.match(b.stderr, /differs from raw reconstruction/); assert.equal(fs.existsSync(badOut), false);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
test("SF-045 CLI refuses missing options", () => {
  const x = spawnSync(process.execPath, [path.join(root, "scripts/freshness-001-sensitivity.mjs")], { encoding: "utf8" }); assert.equal(x.status, 2); assert.match(x.stderr, /required/);
});

// Independent TEST-ONLY replica of the registered raw assembler, used only to build expected results.
function reanalyseSynthetic(o, complete = true) {
  const rs = f => o.rawFiles[f].toString().trim().split("\n").filter(Boolean).map(JSON.parse);
  const xs = COMPARISONS.flatMap(c => {
    const js = new Map(rs(`judges-${c.id.replace(":", "-")}.jsonl`).map(j => [`${j.qid}/${j.model_id}`, j]));
    return rs(`consumers-${c.substudy}.jsonl`).map(x => {
      const j = js.get(`${x.qid}/${x.model_id}`), base = { comparison: c.id, qid: x.qid, model_id: x.model_id, tier: x.tier };
      if (x.status !== "ok" || !j || j.status !== "ok") return { ...base, status: "failed" };
      const votes = j.judges.filter(j => j.parsed).map(j => j.parsed);
      return { ...base, status: "ok", verdict: j.verdict, overalls: votes.map(v => v.overall), votes };
    });
  });
  const r = decode(o.resultsBytes);
  Object.assign(r, analyse(xs, { complete, identity: r.identity }), { instances_total: xs.length, completeness: { complete, halted: false, missing: complete ? [] : ["synthetic unjudged slot"] } });
  o.resultsBytes = encode(r); return o;
}
test("SF-046 failed raw consumer arm fails BOTH comparisons, not merely its own contrast", () => {
  const o = syntheticInput({ failed: false }); let qid, model;
  mutateRows(o, "consumers-F.jsonl", xs => { const x = xs[0]; qid = x.qid; model = x.model_id; x.calls.new[0].refusal = true; x.status = "failed"; x.failed_arm = "new"; });
  for (const c of COMPARISONS.filter(c => c.substudy === "F")) mutateRows(o, `judges-${c.id.replace(":", "-")}.jsonl`, xs => { const i = xs.findIndex(x => x.qid === qid && x.model_id === model); xs.splice(i, 1); });
  reanalyseSynthetic(o);
  const b = generateSensitivity(o); assert.equal(b.audit.complete, true);
  assert.equal(decode(o.resultsBytes).cells.find(c => c.cell === "F:old_vs_placebo|flagship").failed, 1);
  assert.equal(decode(o.resultsBytes).cells.find(c => c.cell === "F:new_vs_old|flagship").failed, 1);
  assert.equal(sealedFreshnessReceiptFromRaw(receiptInput(o)).receipt.result, "pass");
});
test("SF-047 missing usable judge slot downgrades raw completeness; attempted instance still imputed", () => {
  const o = syntheticInput({ failed: false }); mutateRows(o, judgeFile, xs => xs.shift()); reanalyseSynthetic(o, false);
  assert.equal(generateSensitivity(o).audit.complete, false);
  assert.equal(sealedFreshnessReceiptFromRaw(receiptInput(o)).receipt.result, "inconclusive");
});
test("SF-048 all eight cell verdicts, policy maps and selection effects are inside the sealed receipt", () => {
  const o = receiptInput(syntheticInput()); const { receipt, sensitivityProvenanceBytes } = sealedFreshnessReceiptFromRaw(o);
  const text = receipt.limitations.join(" ");
  for (const c of decode(o.resultsBytes).cells) assert.ok(text.includes(c.cell));
  assert.ok(text.includes(hash(sensitivityProvenanceBytes))); assert.match(text, /not-selected/); assert.ok(isIntact(receipt));
});
test("SF-049 TEST-ONLY receipt archive and policy refuse; no fixture override exists", () => {
  for (const field of ["policyArchive", "runBindingArchive"]) {
    const o = receiptInput(syntheticInput()); o[field].reference = " TEST-ONLY-rehearsal";
    assert.throws(() => sealedFreshnessReceiptFromRaw(o), /TEST-ONLY/);
  }
  const o = receiptInput(syntheticInput()), p = decode(o.policyBytes); p.policy_id = "TEST-ONLY-pass"; o.policyBytes = encode(p); o.policyArchive.sha256 = hash(o.policyBytes);
  assert.throws(() => sealedFreshnessReceiptFromRaw(o), /TEST-ONLY/);
});
test("SF-050 raw receipt insists on the registered M1 pre-study policy rather than disclose-only", () => {
  const o = receiptInput(syntheticInput()), p = decode(o.policyBytes); p.decision_timing = "disclose-only"; o.policyBytes = encode(p); o.policyArchive.sha256 = hash(o.policyBytes);
  assert.throws(() => sealedFreshnessReceiptFromRaw(o), /before-study-day/);
});

test("SF-051 empty baseline with successful HTTP metadata is still a raw consumer failure", () => {
  const o = syntheticInput({ failed: false }); let qid, model;
  mutateRows(o, "consumers-F.jsonl", xs => { const x = xs[0]; qid = x.qid; model = x.model_id; delete x.original; delete x.arms; x.calls = { baseline: [okAttempt(), okAttempt()] }; x.status = "failed"; x.failed_arm = "baseline"; });
  for (const c of COMPARISONS.filter(c => c.substudy === "F")) mutateRows(o, `judges-${c.id.replace(":", "-")}.jsonl`, xs => { const i = xs.findIndex(x => x.qid === qid && x.model_id === model); xs.splice(i, 1); });
  reanalyseSynthetic(o);
  assert.equal(generateSensitivity(o).audit.complete, true);
  assert.equal(sealedFreshnessReceiptFromRaw(receiptInput(o)).receipt.result, "pass");
});
// Grok Bot, round 18 re-test of #212 (OMN-FP-1796938846365-9284b476), B1: results.spend was compared with raw spend.json
// only on `halted`, while the receipt's one ceiling check reads results.spend.spent_usd. Cases F1, F1b, F1e (refused) and
// F1d (control). Each fault case fails on main 76b0cdf (the wrapper sealed a pass) and passes with the one-line check.
test("SF-052 results.spend must equal raw spend.json byte-for-value; the $30 ceiling is checked on what was really spent", () => {
  const edit = (o, fn) => { const r = decode(o.resultsBytes); fn(r); o.resultsBytes = encode(r); return o; };
  const rawSpend = (o, fn) => { const s = decode(o.rawFiles["spend.json"]); fn(s); o.rawFiles["spend.json"] = encode(s); return o; };
  // F1: results understates the spend the raw file records.
  const f1 = rawSpend(syntheticInput(), s => { s.spent_usd = 3.35; }); edit(f1, r => { r.spend.spent_usd = 1.0; });
  assert.throws(() => generateSensitivity(f1), /results\.spend differs from raw spend\.json/);
  // F1b/F1e: raw spend.json is over the $30 ceiling (halted false) while results claims 3.35: never sealed.
  const f1b = rawSpend(syntheticInput(), s => { s.spent_usd = 31.5; }); edit(f1b, r => { r.spend.spent_usd = 3.35; });
  assert.throws(() => generateSensitivity(f1b), /results\.spend differs from raw spend\.json/);
  // F1e: a receipt input built while the files agreed, then raw spend.json shows $31.50 over the ceiling: never sealed.
  const f1e = receiptInput(rawSpend(edit(syntheticInput(), r => { r.spend.spent_usd = 3.35; }), s => { s.spent_usd = 3.35; }));
  rawSpend(f1e, s => { s.spent_usd = 31.5; });
  assert.throws(() => sealedFreshnessReceiptFromRaw(f1e), /results\.spend differs from raw spend\.json/);
  // An overrun list that differs is refused the same way.
  const f1c = edit(syntheticInput(), r => { r.spend.overruns = [{ usd: 0.5 }]; });
  assert.throws(() => generateSensitivity(f1c), /results\.spend differs from raw spend\.json/);
  // F1d control: both say 31 → generation agrees with raw, the receipt's own ceiling check refuses.
  const f1d = rawSpend(syntheticInput(), s => { s.spent_usd = 31; }); edit(f1d, r => { r.spend.spent_usd = 31; });
  assert.throws(() => sealedFreshnessReceiptFromRaw(receiptInput(f1d)), /spent_usd in 0\.\.30/);
  // Equal, under the ceiling: still seals the intact pass (SF-001's case).
  const ok = rawSpend(syntheticInput(), s => { s.spent_usd = 3.35; }); edit(ok, r => { r.spend.spent_usd = 3.35; });
  assert.equal(sealedFreshnessReceiptFromRaw(receiptInput(ok)).receipt.result, "pass");
});

// DL-0116 (xz, 13 Dec 2026): rule (a) "identical-ok". The 13 Dec run's sealer refused five judge replies that repeated a
// key with the SAME value (claude-sonnet-5-5, "calibration"); each test below fails on main before this change.
test("SF-DK1 a judge reply repeating a key with the SAME value is accepted under identical-ok and listed (provenance, receipt)", () => {
  const o = syntheticInput(); mutateRows(o, judgeFile, xs => { const j = xs[1].judges[0]; j.raw = j.raw.replace(/"calibration":("[XY]")/, '"calibration":$1,"calibration":$1'); });
  const b = generateSensitivity(o);
  assert.equal(b.duplicateKeyReplies.length, 1);
  assert.equal(b.duplicateKeyReplies[0].key, "calibration");
  const prov = decode(b.provenanceBytes);
  assert.equal(prov.duplicate_key_rule, "identical-ok");
  assert.equal(prov.duplicate_key_replies.length, 1);
  const r = sealedFreshnessReceiptFromRaw(receiptInput(o)).receipt;
  assert.ok(r.limitations.some(l => /Duplicate-key rule identical-ok \(DL-0116\): 1 repeated key with an identical value, in 1 judge reply, accepted: .*"calibration"/.test(l)), JSON.stringify(r.limitations));
});
test("SF-DK2 the rule is required, with no default, and only identical-ok is accepted", () => {
  for (const v of [undefined, null, "", "any-fails", "last-wins"]) { const o = syntheticInput(); o.duplicateKeyRule = v; assert.throws(() => generateSensitivity(o), /duplicateKeyRule is required/); }
});
test("SF-DK3 a repeated key with DIFFERENT values is still refused under identical-ok, at any depth", () => {
  const o = syntheticInput(); mutateRows(o, judgeFile, xs => { const j = xs[1].judges[0]; j.raw = j.raw.replace(/"calibration":("[XY]")/, '"calibration":"tie","calibration":$1'); });
  assert.throws(() => generateSensitivity(o), /DIFFERENT values/);
  assert.throws(() => strictJSON('{"a":{"x":1,"x":2}}', "n", { identical: [] }), /DIFFERENT values/);
  const seen = []; assert.deepEqual(strictJSON('{"a":{"x":[1,{"y":2}],"x":[1, {"y":2}]}}', "n", { identical: seen }), { a: { x: [1, { y: 2 }] } }); assert.deepEqual(seen, ["x"]);
});
test("SF-DK4 every other strict read is unchanged: results, raw rows and policy still refuse ANY duplicate", () => {
  assert.throws(() => strictJSON('{"a":1,"a":1}'), /duplicate key a$/);
  const o = syntheticInput(); o.resultsBytes = Buffer.from(o.resultsBytes.toString().replace('"complete": true', '"complete": true,"complete": true'));
  assert.throws(() => generateSensitivity(o), /results duplicate key/);
});

test("SF-DK5 (Grok Bot 2B, BLOCKING e) different numbers are never 'identical': values compare by exact token text", () => {
  for (const [a, b] of [["1e400", "1e401"], ["12345678901234567890", "12345678901234567891"], ["1", "1.0"], ["0", "-0"], ["0.1", "0.10"]])
    assert.throws(() => strictJSON(`{"k":${a},"k":${b}}`, "n", { identical: [] }), /DIFFERENT values/, `${a} vs ${b}`);
  const seen = []; strictJSON('{"k":1e400,"k":1e400,"s":"tie","s":"t\\u0069e"}', "n", { identical: seen }); assert.deepEqual(seen, ["k", "s"]);
});
