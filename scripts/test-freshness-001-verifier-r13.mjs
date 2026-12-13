// Round 13 item 3B: curator-prompted; initiated by xz.
// TEST CODE ONLY: all data below are synthetic controls, never study evidence or production policy.
// Existing fixture files remain untouched. The helper deliberately creates NEW in-memory objects,
// removes their fixture markers and supplies artificial metadata/labels to exercise receipt gates.
// It does NOT turn fixture data into a real run or select/recommend any production policy or pin.
// No study runner, model, network, keys, clock or paid operations.
// node --import ./scripts/lib/freshness-001-verifier-offline.mjs --test scripts/test-freshness-001-verifier-r13.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  VERSION, CELLS, COMPARISONS, TIERS, VERDICTS, NOT_SUPPORTED, UNSTABLE,
  inspectResults, draftReceiptBody, sha256,
} from "./lib/freshness-001-verifier.mjs";
import { sealedFreshnessReceipt } from "./lib/freshness-001-verifier-receipt.mjs";
import { validateReceipt, seal, isIntact } from "../api/_work.js";

const dir = new URL("./fixtures/freshness-001-verifier/synthetic/", import.meta.url);
const read = name => fs.readFileSync(new URL(name, dir));
const json = name => JSON.parse(read(name));
const encode = value => Buffer.from(JSON.stringify(value));
const reducer = () => ({ pass_min: 1, fail_min: 1, if_both: "inconclusive", if_neither: "inconclusive" });

// TEST-ONLY transformation, not a deployable policy or run-binding generator.
function options(name = "supported") {
  const r = json(`${name}.json`), p = json("TEST-ONLY-policy-pass.json");
  delete r.fixture_provenance;
  r.spend.ceiling_usd = 30;
  r.spend.spent_usd = 3.35;
  r.run_day = { run_day: "2026-12-13", off_day: false };
  r.d3 = { audit: [] };
  r.identity = { test_code_only: "synthetic; no origin authentication" };
  p.policy_id = "synthetic-policy-control";
  p.curator.id = "synthetic-curator-control";
  p.decided_at = "2026-12-12T18:00:00.000Z";
  p.decision_timing = "before-study-day";
  p.run_pin = { kind: "harness-commit", value: "b".repeat(40) };
  const o = {
    resultsBytes: encode(r), policyBytes: encode(p),
    policyArchive: { sha256: sha256(encode(p)), reference: "synthetic-policy-control" },
    subject: p.subject, id: "OMN-VR-1796730000000-00000003",
    executedAt: "2026-12-14T00:00:00.000Z",
  };
  if (["unstable", "stable-failed", "no-ok"].includes(name)) {
    const s = json(`${name}.sensitivity.json`);
    s.results_sha256 = sha256(o.resultsBytes);
    o.sensitivityBytes = encode(s);
  }
  return bind(o);
}
function bind(o) {
  const p = JSON.parse(o.policyBytes);
  o.runBindingBytes = encode({ schema: "freshness-001-run-binding/1", results_sha256: sha256(o.resultsBytes), pin: p.run_pin });
  o.runBindingArchive = { sha256: sha256(o.runBindingBytes), reference: "synthetic-run-binding-control" };
  return o;
}
function policy(o, change) {
  const p = JSON.parse(o.policyBytes); change(p); o.policyBytes = encode(p);
  o.policyArchive.sha256 = sha256(o.policyBytes);
  return o;
}
function results(o, change) {
  const r = JSON.parse(o.resultsBytes); change(r); o.resultsBytes = encode(r);
  if (o.sensitivityBytes) {
    const s = JSON.parse(o.sensitivityBytes); s.results_sha256 = sha256(o.resultsBytes); o.sensitivityBytes = encode(s);
  }
  return bind(o);
}
function binding(o, change) {
  const b = JSON.parse(o.runBindingBytes); change(b); o.runBindingBytes = encode(b);
  o.runBindingArchive.sha256 = sha256(o.runBindingBytes);
  return o;
}
const receipt = o => sealedFreshnessReceipt(o).receipt;
const refuses = (o, pattern = /FRESHNESS_INPUT/) => {
  assert.throws(() => draftReceiptBody(o), pattern);
  assert.throws(() => sealedFreshnessReceipt(o), pattern);
};
const allCells = o => policy(o, p => {
  p.comparisons = COMPARISONS.map(comparison => ({ comparison, tiers: [...TIERS], aggregation: reducer() }));
  p.aggregation = reducer();
});
const notes = r => `${r.scope_note}\n${r.limitations.join("\n")}`;

// B1: receipt eligibility is intentionally stricter than artifact inspection.
test("draft/0.2 and fixture inspection remain available, including raw rehearsal", () => {
  assert.equal(VERSION, "freshness-001-verifier-draft/0.2");
  assert.equal(inspectResults(read("supported.json")).cells.length, 8);
  const raw = read("round10-results.json");
  assert.equal(sha256(raw), "9ad007070ad4f4680b294f25ca8bf36b31ef1c9d2ed063f042781d1717fff4c9");
  assert.ok(inspectResults(raw).cells.every(c => c.final === "Inconclusive"));
});
test("FC1: ten-field hand-written artifact inspects but missing run metadata refuses a receipt", () => {
  const o = options(), source = JSON.parse(o.resultsBytes);
  const r = Object.fromEntries(["generated", "cells", "complete", "completeness", "spend", "statements", "tiers", "instrument_check", "instances_total"].map(k => [k, source[k]]));
  r.generated = "2026-11-01T00:00:00Z";
  r.synthetic_test_note = "FC1, not evidence";
  r.spend = { halted: false, overruns: [] };
  assert.equal(Object.keys(r).length, 10);
  o.resultsBytes = encode(r); bind(o);
  assert.equal(inspectResults(o.resultsBytes).cells.length, 8);
  refuses(o, /receipt spend/);
});
test("known raw round-10 rehearsal is refused even with a syntactically valid binding", () => {
  const o = options(); o.resultsBytes = read("round10-results.json"); bind(o);
  refuses(o, /known TEST-ONLY round-10 rehearsal/);
});
for (const [name, mutate, pattern] of [
  ["overspend", r => { r.spend.spent_usd = 45; }, /receipt spend/],
  ["off day", r => { r.run_day.off_day = true; }, /receipt run_day/],
  ["both FC1b faults", r => { r.spend.spent_usd = 45; r.run_day.off_day = true; }, /receipt spend/],
]) test(`FC1b rehearsal transformation refuses ${name}`, () => {
  const o = options(); o.resultsBytes = read("round10-results.json");
  results(o, mutate);
  assert.equal(inspectResults(o.resultsBytes).cells.length, 8);
  refuses(o, pattern);
});
for (const flag of [null, false, 0, "", { synthetic: true }]) test(`own fixture_provenance refuses even when ${JSON.stringify(flag)}`, () => {
  const o = results(options(), r => { r.fixture_provenance = flag; });
  assert.equal(inspectResults(o.resultsBytes).cells.length, 8);
  refuses(o, /fixture_provenance/);
});
for (const field of ["policy_id", "curator.id"]) for (const label of ["TEST-ONLY", "test-only-fixture", " \tTeSt-OnLy-curator\n"]) {
  test(`receipt rejects ${field} label ${JSON.stringify(label)}`, () => {
    const o = policy(options(), p => { if (field === "policy_id") p.policy_id = label; else p.curator.id = label; });
    refuses(o, /must not begin TEST-ONLY/);
  });
}
const metadataFaults = [
  ["missing ceiling", r => { delete r.spend.ceiling_usd; }, /receipt spend/],
  ["different ceiling", r => { r.spend.ceiling_usd = 31; }, /receipt spend/],
  ["string ceiling", r => { r.spend.ceiling_usd = "30"; }, /receipt spend/],
  ["negative spend", r => { r.spend.spent_usd = -0.01; }, /receipt spend/],
  ["overspend", r => { r.spend.spent_usd = 30.001; }, /receipt spend/],
  ["string spend", r => { r.spend.spent_usd = "3.35"; }, /receipt spend/],
  ["null spend", r => { r.spend.spent_usd = null; }, /receipt spend/],
  ["missing spend", r => { delete r.spend.spent_usd; }, /receipt spend/],
  ["missing run_day", r => { delete r.run_day; }, /receipt run_day/],
  ["wrong run day", r => { r.run_day.run_day = "2026-12-12"; }, /receipt run_day/],
  ["missing off_day", r => { delete r.run_day.off_day; }, /receipt run_day/],
  ["nonboolean off_day", r => { r.run_day.off_day = 0; }, /receipt run_day/],
  ["missing d3", r => { delete r.d3; }, /receipt d3.audit/],
  ["nonarray d3 audit", r => { r.d3.audit = {}; }, /receipt d3.audit/],
  ["nonempty audit on complete run", r => { r.d3.audit = ["synthetic warning"]; }, /receipt d3.audit/],
  ["missing identity", r => { delete r.identity; }, /receipt identity/],
  ["null identity", r => { r.identity = null; }, /receipt identity/],
  ["array identity", r => { r.identity = []; }, /receipt identity/],
  ["string identity", r => { r.identity = "synthetic"; }, /receipt identity/],
  ["missing generated", r => { delete r.generated; }, /results.generated/],
];
for (const [name, mutate, pattern] of metadataFaults) test(`B1 metadata: ${name}`, () => refuses(results(options(), mutate), pattern));
test("nonfinite JSON numeric spend is refused", () => {
  const o = options(); o.resultsBytes = Buffer.from(o.resultsBytes.toString().replace('"spent_usd":3.35', '"spent_usd":1e400')); bind(o);
  refuses(o, /receipt spend/);
});
for (const spent of [0, 30]) test(`spend boundary ${spent} is allowed without certification of provenance`, () => {
  assert.equal(receipt(results(options(), r => { r.spend.spent_usd = spent; r.identity = {}; })).result, "pass");
});
test("nonempty D3 audit is allowed for an incomplete run, which still forces inconclusive", () => {
  const o = results(options("incomplete"), r => { r.d3.audit = ["synthetic warning"]; });
  assert.equal(receipt(o).result, "inconclusive");
});

// B1c: the curator must explicitly select a pin and provide exact raw sidecar bytes/archive.
for (const [kind, length] of [
  ["d4-code-manifest-sha256", 64], ["frozen-old-answers-sha256", 64], ["harness-commit", 40], ["run-log-sha256", 64],
]) test(`explicit pin category ${kind} is supported without defaults`, () => {
  const o = bind(policy(options(), p => { p.run_pin = { kind, value: "A".repeat(length) }; }));
  const { receipt: r, audit } = sealedFreshnessReceipt(o);
  assert.equal(audit.run_binding_sha256, sha256(o.runBindingBytes));
  assert.match(notes(r), new RegExp(kind));
});
for (const [name, mutate] of [
  ["missing pin", p => { delete p.run_pin; }],
  ["unknown kind", p => { p.run_pin.kind = "choose-for-me"; }],
  ["missing value", p => { delete p.run_pin.value; }],
  ["extra pin key", p => { p.run_pin.extra = true; }],
  ["short commit", p => { p.run_pin.value = "a".repeat(39); }],
  ["long commit", p => { p.run_pin.value = "a".repeat(64); }],
  ["nonhex commit", p => { p.run_pin.value = "z".repeat(40); }],
  ["commit-sized digest", p => { p.run_pin.kind = "run-log-sha256"; }],
]) test(`policy pin refuses ${name}`, () => refuses(policy(options(), mutate)));
for (const key of ["runBindingBytes", "runBindingArchive"]) test(`required ${key} is not defaulted`, () => {
  const o = options(); delete o[key]; refuses(o, new RegExp(key));
});
for (const [name, mutate, pattern] of [
  ["wrong schema", b => { b.schema = "freshness-001-run-binding/2"; }, /bind exact results/],
  ["wrong results hash", b => { b.results_sha256 = "0".repeat(64); }, /bind exact results/],
  ["missing results hash", b => { delete b.results_sha256; }, /requires exactly/],
  ["different pin value", b => { b.pin.value = "c".repeat(40); }, /pin differs/],
  ["different pin kind", b => { b.pin = { kind: "run-log-sha256", value: "b".repeat(64) }; }, /pin differs/],
  ["pin value case differs", b => { b.pin.value = "B".repeat(40); }, /pin differs/],
  ["extra key", b => { b.extra = true; }, /requires exactly/],
  ["fixture flag", b => { b.fixture_provenance = null; }, /requires exactly/],
  ["extra pin key", b => { b.pin.extra = true; }, /requires exactly/],
]) test(`sidecar refuses ${name}`, () => refuses(binding(options(), mutate), pattern));
test("sidecar pin key order is irrelevant but pin values must match exactly", () => {
  const o = binding(options(), b => { b.pin = { value: b.pin.value, kind: b.pin.kind }; });
  assert.equal(receipt(o).result, "pass");
});
for (const [name, mutate, pattern] of [
  ["missing digest", a => { delete a.sha256; }, /requires exactly/],
  ["wrong digest", a => { a.sha256 = "0".repeat(64); }, /digest mismatch/],
  ["missing reference", a => { delete a.reference; }, /requires exactly/],
  ["empty reference", a => { a.reference = " "; }, /archive reference/],
  ["newline reference", a => { a.reference = "one\ntwo"; }, /archive reference/],
  ["oversized reference", a => { a.reference = "r".repeat(101); }, /archive reference/],
  ["extra key", a => { a.extra = true; }, /requires exactly/],
]) test(`sidecar archive refuses ${name}`, () => {
  const o = options(); mutate(o.runBindingArchive); refuses(o, pattern);
});
test("binding archive hashes raw bytes, not normalized JSON", () => {
  const o = options(); o.runBindingBytes = Buffer.concat([o.runBindingBytes, Buffer.from("\n")]);
  refuses(o, /digest mismatch/);
  o.runBindingArchive.sha256 = sha256(o.runBindingBytes);
  assert.equal(receipt(o).result, "pass");
});
test("binding results hash must match raw results bytes, not normalized JSON", () => {
  const o = options(); o.resultsBytes = Buffer.concat([o.resultsBytes, Buffer.from("\n")]);
  refuses(o, /bind exact results bytes/);
  bind(o); assert.equal(receipt(o).result, "pass");
});
for (const field of ["runBindingBytes", "policyBytes"]) test(`${field} must be exact UTF-8 JSON`, () => {
  for (const bytes of ["{", "null", "[]", Buffer.from([0xff])]) {
    const o = options(); o[field] = bytes;
    if (field === "policyBytes") o.policyArchive.sha256 = sha256(bytes);
    refuses(o);
  }
});

// B3: strict real UTC instants and all three explicit, nondefaulted curator timing modes.
for (const field of ["generated", "decided_at", "executedAt"]) {
  for (const invalid of ["2026-02-29T00:00:00Z", "2026-02-30T00:00:00Z", "2026-04-31T00:00:00Z", "2026-13-01T00:00:00Z", "2026-12-13T24:00:00Z", "2026-12-13T00:60:00Z", "2026-12-13T00:00:60Z", "2026-12-13T00:00:00+00:00", "2026-12-13", "2026-12-13T00:00:00.0000Z"]) {
    test(`strict UTC rejects ${field}=${invalid}`, () => {
      const o = options();
      if (field === "generated") results(o, r => { r.generated = invalid; });
      else if (field === "decided_at") policy(o, p => { p.decided_at = invalid; });
      else o.executedAt = invalid;
      refuses(o, /real UTC timestamp/);
    });
  }
}
for (const suffix of ["Z", ".1Z", ".12Z", ".123Z"]) test(`strict UTC accepts valid precision ${suffix}`, () => {
  const timestamp = `2026-12-13T12:00:00${suffix}`;
  const o = results(options(), r => { r.generated = timestamp; });
  policy(o, p => { p.decided_at = timestamp; p.decision_timing = "before-results-generated"; });
  o.executedAt = timestamp;
  assert.equal(receipt(o).result, "pass");
});
test("real leap-day timestamp is accepted, not a Date.parse-only calendar guess", () => {
  const timestamp = "2028-02-29T12:00:00Z";
  const o = results(options(), r => { r.generated = timestamp; });
  policy(o, p => { p.decided_at = timestamp; p.decision_timing = "before-results-generated"; });
  o.executedAt = timestamp;
  assert.equal(receipt(o).result, "pass");
});
for (const mode of ["before-study-day", "before-results-generated", "disclose-only"]) {
  test(`${mode}: explicit mode is accepted and both times are visible`, () => {
    const o = policy(options(), p => { p.decision_timing = mode; });
    const r = receipt(o), text = notes(r);
    assert.ok(r.scope_note.includes(`generated=${JSON.parse(o.resultsBytes).generated}`));
    assert.ok(r.scope_note.includes(`decided=${JSON.parse(o.policyBytes).decided_at}`));
    assert.ok(text.includes(`decision_timing=${mode}`));
  });
  test(`${mode}: execution before generated refuses`, () => {
    const o = policy(options(), p => { p.decision_timing = mode; });
    o.executedAt = "2026-12-13T11:59:59.999Z";
    refuses(o, /executedAt must be >=/);
  });
  test(`${mode}: execution before decided refuses even if after generated`, () => {
    const o = results(options(), r => { r.generated = "2026-12-11T00:00:00Z"; });
    policy(o, p => { p.decision_timing = mode; p.decided_at = "2026-12-12T18:00:00Z"; });
    o.executedAt = "2026-12-12T17:59:59Z";
    refuses(o, /executedAt must be >=/);
  });
}
test("before-study-day allows last millisecond before day and rejects exact day boundary", () => {
  const o = policy(options(), p => { p.decided_at = "2026-12-12T23:59:59.999Z"; });
  assert.equal(receipt(o).result, "pass");
  policy(o, p => { p.decided_at = "2026-12-13T00:00:00Z"; });
  refuses(o, /before-study-day requires/);
});
test("before-study-day does not silently impose before-results-generated", () => {
  const o = results(options(), r => { r.generated = "2026-12-11T00:00:00Z"; });
  assert.equal(receipt(o).result, "pass");
});
test("before-results-generated allows equality and rejects later decision by one millisecond", () => {
  const generated = "2026-12-13T12:00:00.000Z";
  const o = policy(options(), p => { p.decision_timing = "before-results-generated"; p.decided_at = generated; });
  o.executedAt = generated;
  assert.equal(receipt(o).result, "pass");
  policy(o, p => { p.decided_at = "2026-12-13T12:00:00.001Z"; });
  o.executedAt = "2026-12-14T00:00:00Z";
  refuses(o, /before-results-generated requires/);
});
test("disclose-only permits decision after generated, never execution before either (FC5)", () => {
  const o = policy(options(), p => { p.decision_timing = "disclose-only"; p.decided_at = "2027-03-01T00:00:00Z"; });
  o.executedAt = "2020-01-01T00:00:00Z";
  refuses(o, /executedAt must be >=/);
  o.executedAt = "2027-03-01T00:00:00Z";
  assert.equal(receipt(o).result, "pass");
});
for (const mode of [undefined, "", "before-run", null]) test(`no timing default for ${JSON.stringify(mode)}`, () => {
  const o = policy(options(), p => { if (mode === undefined) delete p.decision_timing; else p.decision_timing = mode; });
  refuses(o);
});
test("policy retains exact required fields and refuses omitted or unknown values", () => {
  for (const key of Object.keys(JSON.parse(options().policyBytes))) refuses(policy(options(), p => { delete p[key]; }));
  refuses(policy(options(), p => { p.unrecognized_production_choice = "pass"; }));
  refuses(policy(options(), p => { p.fixture_provenance = null; }));
});

// B2: literal observed verdicts and effective cell results are visible with unambiguous aliases.
test("FC2 Inconclusive mapped to pass is disclosed, not hidden behind receipt.result", () => {
  const { receipt: r, audit } = sealedFreshnessReceipt(options("inconclusive"));
  assert.equal(r.result, "pass");
  assert.match(r.scope_note, /C=G:current_vs_placebo/);
  assert.match(r.scope_note, /f=flagship,s=small/);
  assert.match(r.scope_note, /C\/f=Inconclusive>pass/);
  assert.equal(audit.per_comparison[0].inputs[0].observed, "Inconclusive");
});
for (const [name, observed] of [
  ["supported", "Supported"], ["not-supported", NOT_SUPPORTED],
  ["inconclusive", "Inconclusive"], ["indeterminate", "Indeterminate"],
]) test(`discloses ${observed} with each explicit mapped outcome`, () => {
  for (const outcome of ["pass", "fail", "inconclusive"]) {
    const o = policy(options(name), p => { p.verdict_results[observed] = outcome; });
    assert.ok(receipt(o).scope_note.includes(`C/f=${observed}>${outcome}`));
  }
});
test("re-elicitation comparison and small-tier identity stay unambiguous", () => {
  const o = policy(options(), p => { p.comparisons[0].comparison = "F:new_vs_old"; p.comparisons[0].tiers = ["small"]; });
  assert.ok(receipt(o).scope_note.includes("B/s=Re-elicited answers better>pass"));
});
test("unstable observed Inconclusive is effectively inconclusive even when policy maps it to pass", () => {
  const { receipt: r, audit } = sealedFreshnessReceipt(options("unstable"));
  const c = audit.cells.find(c => c.cell === "G:current_vs_placebo|flagship");
  assert.equal(c.final, UNSTABLE);
  assert.equal(r.result, "inconclusive");
  assert.match(r.scope_note, /C\/f=Inconclusive>inconclusive/);
  assert.match(r.scope_note, /gates=unstable/);
});
test("global gates and pre-global effective cell mapping are disclosed without changing arithmetic", () => {
  for (const name of ["incomplete", "instrument-blocked"]) {
    const r = receipt(options(name));
    assert.equal(r.result, "inconclusive");
    assert.match(r.scope_note, /C\/f=Supported>pass/);
    assert.match(r.scope_note, /gates=(incomplete|suspect-instrument)/);
  }
});
test("all eight selected cells fit scope<=1000 with long verdicts and 100-char archive references", () => {
  for (const name of ["supported", "not-supported", "unstable", "stable-failed", "incomplete"]) {
    const o = allCells(options(name));
    policy(o, p => { p.claim_scope = "answer-set-comparison"; for (const v of VERDICTS) p.verdict_results[v] = "inconclusive"; });
    o.policyArchive.reference = "p".repeat(100);
    o.runBindingArchive.reference = "b".repeat(100);
    const { body, audit } = draftReceiptBody(o), r = receipt(o), text = notes(r);
    assert.equal(audit.selected.length, 8);
    assert.equal(audit.cells.length, 8);
    assert.ok(r.scope_note.length <= 1000, `${name}: ${r.scope_note.length}`);
    for (const [i, comparison] of COMPARISONS.entries()) for (const tier of TIERS) {
      const alias = `${"ABCD"[i]}/${tier === "flagship" ? "f" : "s"}`;
      const cell = audit.cells.find(c => c.cell === `${comparison}|${tier}`);
      assert.ok(r.scope_note.includes(`${alias}=${cell.observed}>inconclusive`));
    }
    for (const digest of [sha256(o.resultsBytes), sha256(o.policyBytes), sha256(o.runBindingBytes), ...(o.sensitivityBytes ? [sha256(o.sensitivityBytes)] : [])]) assert.ok(text.includes(digest));
    for (const reference of [o.policyArchive.reference, o.runBindingArchive.reference]) assert.ok(text.includes(reference));
    assert.deepEqual(validateReceipt(body), []);
    assert.deepEqual(validateReceipt(r), []);
    assert.equal(isIntact(r), true);
    assert.ok(r.limitations.length <= 12);
    assert.ok(r.limitations.every(s => s.length <= 1000));
    assert.deepEqual(r, seal(body));
    const tampered = structuredClone(r); tampered.limitations[tampered.limitations.length - 2] += " changed";
    assert.equal(isIntact(tampered), false);
  }
});
test("receipt states binding is not origin authentication and needs an independent origin check", () => {
  const text = notes(receipt(options()));
  assert.match(text, /curator-supplied post-run sidecar/);
  assert.match(text, /syntactic\/hash binding/);
  assert.match(text, /not origin authentication/);
  assert.match(text, /independent run-origin checking is required/);
  assert.match(text, /does not alter runner output/);
  assert.match(text, /equality allowed/);
});
test("adapter remains deterministic and leaves synthetic inputs unchanged", () => {
  const o = options("stable-failed"), before = encode(o);
  assert.deepEqual(sealedFreshnessReceipt(o), sealedFreshnessReceipt(o));
  assert.deepEqual(encode(o), before);
  assert.deepEqual(inspectResults(o.resultsBytes, { sensitivityBytes: o.sensitivityBytes }).cells.map(c => c.cell), CELLS);
});
