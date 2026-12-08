// Curator-prompted; initiated by xz; Manus (OpenAI ChatGPT; exact model identifier unavailable).
// TEST-ONLY synthetic fixtures, never science. No model imports/calls, keys, clock or paid operations.
// node --import ./scripts/lib/freshness-001-verifier-offline.mjs --test scripts/test-freshness-001-verifier.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { FRESHNESS_VERIFIER, CELLS, VERDICTS, NOT_SUPPORTED, UNSTABLE, INCOMPLETE, inspectResults, draftReceiptBody, sha256, signTest, holm, registeredVerdict } from "./lib/freshness-001-verifier.mjs";
import { sealedFreshnessReceipt } from "./lib/freshness-001-verifier-receipt.mjs";
import { seal, isIntact, validateReceipt, validateVerifier, CANONICALIZATION } from "../api/_work.js";
const dir = new URL("./fixtures/freshness-001-verifier/synthetic/", import.meta.url);
const read = name => fs.readFileSync(new URL(name, dir));
const json = name => JSON.parse(read(name));
const encode = x => Buffer.from(JSON.stringify(x));
const target = "G:current_vs_placebo|flagship";
const cell = (r, id = target) => r.cells.find(c => c.cell === id);
const getSensitivity = (name, resultsBytes) => {
  const raw = read(`${name}.sensitivity.json`);
  if (resultsBytes === undefined) return raw;
  return encode({ ...JSON.parse(raw), results_sha256: sha256(resultsBytes) });
};
// TEST-ONLY construction of fresh synthetic objects for the strict receipt API.
// Raw fixture files and their markers remain unchanged; no production bypass exists.
function bindSyntheticResults(o) {
  const p = JSON.parse(o.policyBytes);
  o.runBindingBytes = encode({ schema: "freshness-001-run-binding/1",
    results_sha256: sha256(o.resultsBytes), pin: p.run_pin });
  o.runBindingArchive = { sha256: sha256(o.runBindingBytes), reference: "TEST-ONLY-synthetic-binding" };
  return o;
}
const options = (fixture = "supported", outcome = "pass") => {
  const policy = json(`TEST-ONLY-policy-${outcome}.json`);
  policy.policy_id = `unit-test-${outcome}`;
  policy.curator.id = "unit-test-declared-curator";
  policy.run_pin = { kind: "run-log-sha256", value: "1".repeat(64) };
  policy.decision_timing = "before-study-day";
  const policyBytes = encode(policy), r = json(`${fixture}.json`);
  delete r.fixture_provenance;
  r.spend = { ...r.spend, ceiling_usd: 30, spent_usd: 0 };
  r.run_day = { run_day: "2026-12-13", off_day: false };
  r.d3 = { audit: [] }; r.identity = {};
  return bindSyntheticResults({ resultsBytes: encode(r), policyBytes,
    policyArchive: { sha256: sha256(policyBytes), reference: `TEST-ONLY-policy-${outcome}.json` },
    subject: policy.subject, id: "OMN-VR-1796730000000-00000003", executedAt: "2026-12-13T18:00:00.000Z" });
};
function changedResults(fixture, change) {
  const o = options(fixture), r = JSON.parse(o.resultsBytes); change(r); o.resultsBytes = encode(r); return bindSyntheticResults(o);
}
function changedPolicy(change) {
  const o = options(), p = JSON.parse(o.policyBytes); change(p); o.policyBytes = encode(p);
  o.policyArchive.sha256 = sha256(o.policyBytes); return o;
}
function changePolicyOn(o, change) {
  const p = JSON.parse(o.policyBytes); change(p); o.policyBytes = encode(p); o.policyArchive.sha256 = sha256(o.policyBytes); return o;
}

// Fixture provenance is pinned independently of implementation-generated fixtures.
test("original round-10 rehearsal is byte-identical, complete, all Inconclusive and suspect; never science", () => {
  const raw = read("round10-results.json");
  assert.equal(raw.length, 22116);
  assert.equal(sha256(raw), "9ad007070ad4f4680b294f25ca8bf36b31ef1c9d2ed063f042781d1717fff4c9");
  const audit = inspectResults(raw);
  assert.equal(audit.complete, true); assert.equal(audit.instrument_suspect, true);
  assert.equal(audit.cells.length, 8);
  assert.ok(audit.cells.every(c => c.final === "Inconclusive"));
  for (const outcome of ["pass", "fail", "inconclusive"]) {
    const o = options("round10-results", outcome), { receipt } = sealedFreshnessReceipt(o);
    assert.equal(receipt.result, "inconclusive"); assert.deepEqual(validateReceipt(receipt), []);
  }
});
for (const [name, expected, id] of [
  ["supported", "Supported", target], ["not-supported", NOT_SUPPORTED, target],
  ["reelicited-better", "Re-elicited answers better", "F:new_vs_old|flagship"],
  ["inconclusive", "Inconclusive", target], ["indeterminate", "Indeterminate", target],
]) test(`§4 fixture ${name}: registered verdict recomputed`, () => {
  const a = inspectResults(read(`${name}.json`));
  assert.equal(a.cells.find(c => c.cell === id).final, expected);
  if (name === "reelicited-better") {
    assert.equal(read(`${name}.json`).equals(read("supported.json")), false);
    assert.equal(a.cells.find(c => c.cell === "G:current_vs_stored|small").final, NOT_SUPPORTED);
  }
});
test("all tied is Inconclusive, not Not supported, with p=1", () => {
  const c = cell(json("inconclusive.json"));
  assert.equal(c.firstQs + c.secondQs, 0); assert.equal(c.p_one_sided, 1); assert.equal(c.verdict, "Inconclusive");
});
test("no nonfailed instances has null agreement and Indeterminate even after imputation", () => {
  const a = inspectResults(read("no-ok.json"), { sensitivityBytes: getSensitivity("no-ok") });
  assert.equal(a.cells.find(c => c.cell === target).final, "Indeterminate");
  assert.equal(cell(json("no-ok.json")).agreement, null);
});
test("failed-instance instability is recomputed from two full Holm families", () => {
  const a = inspectResults(read("unstable.json"), { sensitivityBytes: getSensitivity("unstable") });
  assert.equal(a.cells.find(c => c.cell === target).final, UNSTABLE);
  const o = options("unstable"); o.sensitivityBytes = getSensitivity("unstable", o.resultsBytes);
  const { receipt, audit } = sealedFreshnessReceipt(o);
  assert.equal(receipt.result, "inconclusive"); assert.ok(audit.gates.includes(`unstable:${target}`));
});
test("stable failed instance accepts explicitly bound sensitivity evidence", () => {
  const o = options("stable-failed"); o.sensitivityBytes = getSensitivity("stable-failed", o.resultsBytes);
  const { receipt, audit } = sealedFreshnessReceipt(o);
  assert.equal(receipt.result, "pass"); assert.equal(audit.sensitivity_sha256, sha256(o.sensitivityBytes));
  assert.ok(JSON.stringify(receipt).includes(sha256(o.sensitivityBytes)));
});
test("incomplete run forces inconclusive before policy semantics", () => {
  const { receipt, audit } = sealedFreshnessReceipt(options("incomplete"));
  assert.equal(receipt.result, "inconclusive"); assert.ok(audit.gates.includes("incomplete"));
  assert.ok(audit.cells.every(c => c.final === INCOMPLETE));
});
test("instrument failure blocks an otherwise Supported selection", () => {
  const { receipt, audit } = sealedFreshnessReceipt(options("instrument-blocked"));
  assert.equal(audit.cells.find(c => c.cell === target).final, "Supported");
  assert.equal(receipt.result, "inconclusive"); assert.ok(audit.gates.includes("suspect-instrument"));
});
for (const outcome of ["pass", "fail", "inconclusive"]) test(`TEST-ONLY explicit policy reaches sealed ${outcome} receipt`, () => {
  const o = options("supported", outcome), { receipt, audit } = sealedFreshnessReceipt(o);
  assert.equal(receipt.result, outcome); assert.equal(audit.result, outcome);
  assert.deepEqual(validateReceipt(receipt), []); assert.ok(isIntact(receipt));
  assert.equal(receipt.integrity.canonicalization, CANONICALIZATION);
  assert.equal(receipt.id, o.id); assert.deepEqual(receipt.subject, o.subject); assert.equal(receipt.executed_at, o.executedAt);
  assert.deepEqual(receipt.cost, { usd: 0, model_tokens: 0 });
  assert.ok(receipt.scope_note.includes(sha256(o.resultsBytes)) && receipt.scope_note.includes(sha256(o.policyBytes)));
  assert.ok(receipt.scope_note.length <= 1000); assert.ok(receipt.limitations.length <= 12);
  const tampered = structuredClone(receipt); tampered.result = outcome === "pass" ? "fail" : "pass"; assert.equal(isIntact(tampered), false);
});
test("definition plus mock curator registration metadata validates and seals; it is not a live registration", () => {
  const mock = seal({ schema: "work-verifier/1.0", ...FRESHNESS_VERIFIER,
    registered_by: { kind: "curator", id: "TEST-ONLY-mock-curator" }, registered_at: "2026-12-08T18:00:00.000Z" });
  assert.equal(mock.id, "freshness-001"); assert.equal(mock.kind, "deterministic-test");
  assert.deepEqual(validateVerifier(mock), []); assert.ok(isIntact(mock));
  assert.deepEqual(sealedFreshnessReceipt(options()).receipt.method, mock.method);
});
test("body+wrapper follows precisely seal(body), without extra fields", () => {
  const o = options(), { body } = draftReceiptBody(o);
  assert.deepEqual(validateReceipt(body), []);
  assert.deepEqual(sealedFreshnessReceipt(o).receipt, seal(body));
  assert.equal(body.integrity, undefined);
});
for (const kind of ["not-supported", "inconclusive", "indeterminate"]) test(`${kind} honors each explicit curator mapping without upgrading its scientific verdict`, () => {
  for (const outcome of ["pass", "fail", "inconclusive"]) {
    const { receipt, audit } = sealedFreshnessReceipt(options(kind, outcome));
    assert.equal(receipt.result, outcome);
    assert.equal(audit.cells.find(c => c.cell === target).affirmative, false);
    assert.match(receipt.limitations.join(" "), /scientifically confirmatory/);
  }
});
test("re-elicitation selection and tiers are explicit, with no dependency on old/placebo flagship", () => {
  const o = changePolicyOn(options("reelicited-better"), p => { p.comparisons[0].comparison = "F:new_vs_old"; p.comparisons[0].tiers = ["small"]; });
  const { receipt, audit } = sealedFreshnessReceipt(o);
  assert.equal(receipt.result, "pass"); assert.deepEqual(audit.selected, ["F:new_vs_old|small"]);
});
test("explicit tier thresholds, conflict outcome and comparison thresholds change receipt semantics", () => {
  const o = changedPolicy(p => {
    p.verdict_results["Supported"] = "pass"; p.verdict_results["Re-elicited answers better"] = "fail";
    p.comparisons[0].tiers = ["flagship", "small"];
    p.comparisons[0].aggregation.pass_min = 2;
    p.comparisons.push({ comparison: "F:new_vs_old", tiers: ["flagship"], aggregation: { pass_min: 1, fail_min: 1, if_both: "inconclusive", if_neither: "inconclusive" } });
    p.aggregation = { pass_min: 1, fail_min: 1, if_both: "fail", if_neither: "inconclusive" };
  });
  assert.equal(sealedFreshnessReceipt(o).receipt.result, "fail");
  changePolicyOn(o, p => { p.aggregation.if_both = "pass"; });
  assert.equal(sealedFreshnessReceipt(o).receipt.result, "pass");
  changePolicyOn(o, p => { p.aggregation.pass_min = 2; p.aggregation.fail_min = 2; p.aggregation.if_neither = "inconclusive"; });
  assert.equal(sealedFreshnessReceipt(o).receipt.result, "inconclusive");
});
test("a descriptive tier uses its explicit mapping; curator chooses conflict and tier thresholds", () => {
  const o = changePolicyOn(options("not-supported"), p => {
    p.comparisons[0].tiers = ["flagship", "small"];
    p.verdict_results[NOT_SUPPORTED] = "fail";
    p.comparisons[0].aggregation.pass_min = 1;
  });
  const one = sealedFreshnessReceipt(o);
  assert.equal(one.receipt.result, "inconclusive");
  assert.deepEqual(one.audit.per_comparison[0].inputs.map(x => x.result), ["fail", "pass"]);
  changePolicyOn(o, p => { p.comparisons[0].aggregation.if_both = "pass"; });
  assert.equal(sealedFreshnessReceipt(o).receipt.result, "pass");
  changePolicyOn(o, p => { p.comparisons[0].aggregation.pass_min = 2; });
  assert.equal(sealedFreshnessReceipt(o).receipt.result, "fail");
});
test("explicit descriptive mapping controls receipt predicate rather than a built-in inconclusive default", () => {
  const o = changePolicyOn(options("not-supported"), p => {
    p.verdict_results[NOT_SUPPORTED] = "fail";
  });
  assert.equal(sealedFreshnessReceipt(o).receipt.result, "fail");
  changePolicyOn(o, p => { p.verdict_results[NOT_SUPPORTED] = "inconclusive"; });
  assert.equal(sealedFreshnessReceipt(o).receipt.result, "inconclusive");
});
test("positive evidence does not certify a cause, fixed weights, no benefit, operations or M1", () => {
  const { receipt } = sealedFreshnessReceipt(options());
  const notes = receipt.limitations.join(" ");
  for (const pattern of [/resampling/, /silent provider/, /elapsed time/, /unchanged weights/, /elicitation prompt/, /unique cause/, /live-relay/, /scientific refutation/, /M1 determination/]) assert.match(notes, pattern);
  assert.match(receipt.scope_note, /not causes, absence of benefit, M1 sufficiency, completion or live registration/);
});
test("exact sign test and eight-cell Holm arithmetic agree with independent pinned values", () => {
  assert.equal(signTest(0, 0), 1); assert.equal(signTest(24, 0), 1 / 16777216);
  assert.equal(signTest(0, 24), 1); assert.equal(signTest(1, 1), 0.75);
  assert.deepEqual(holm([0.001, 0.01, 0.2, 0.01, 1, 1, 1, 1]), [0.008, 0.07, 1, 0.07, 1, 1, 1, 1]);
});
test("thresholds are strict and agreement is checked first", () => {
  const c = { comparison: "G:current_vs_stored", firstQs: 24, secondQs: 0, agreement: 0.60, p_holm: 0.05 };
  assert.equal(registeredVerdict(c), "Inconclusive");
  assert.equal(registeredVerdict({ ...c, p_holm: 0.049 }), "Supported");
  assert.equal(registeredVerdict({ ...c, p_holm: 0.001, agreement: 0.599 }), "Indeterminate");
  assert.equal(registeredVerdict({ ...c, comparison: "F:new_vs_old", firstQs: 0, secondQs: 24, p_holm: 1 }), "Inconclusive");
});

const resultFaults = [
  ["missing cell", r => r.cells.pop()], ["extra cell", r => r.cells.push(r.cells[0])],
  ["duplicate cell", r => { r.cells[1] = r.cells[0]; }], ["unknown cell", r => { r.cells[0].cell = "F:unregistered|small"; }],
  ["identity mismatch", r => { r.cells[0].tier = "small"; }], ["fractional count", r => { r.cells[0].firstQs = 23.5; }],
  ["question total", r => { r.cells[0].tiedQs++; }], ["instance count", r => { r.cells[0].instances--; }],
  ["failed exceeds instances", r => { r.cells[0].failed = 121; }], ["instance tally", r => { r.cells[0].instance_verdicts.first--; }],
  ["null agreement with data", r => { r.cells[0].agreement = null; }], ["agreement range", r => { r.cells[0].agreement = 2; }],
  ["forged raw p", r => { r.cells[0].p_one_sided = 0.04; }], ["forged Holm p", r => { r.cells[0].p_holm = 0.03; }],
  ["forged observed verdict", r => { r.cells[0].verdict = "Inconclusive"; }],
  ["forged sensitivity label", r => { r.cells[0].verdict_if_failed_first = "Inconclusive"; }],
  ["stale summary", r => { r.tiers.flagship["F:old_vs_placebo"] = "Inconclusive"; }],
  ["missing summary", r => { delete r.tiers; }], ["complete string", r => { r.complete = "true"; }],
  ["completeness disagreement", r => { r.completeness.complete = false; }],
  ["complete but missing", r => { r.completeness.missing = ["unjudged"]; }],
  ["spend halt mismatch", r => { r.spend.halted = true; }], ["overrun without halt", r => { r.spend.overruns = [{}]; }],
  ["instances_total mismatch", r => { r.instances_total--; }],
  ["instrument flag mismatch", r => { r.instrument_check.suspect = true; }],
  ["instrument verdict mismatch", r => { r.instrument_check.verdict = "Inconclusive"; }],
  ["unexpected observed override", r => { r.cells[0].verdict_observed = "Supported"; }],
];
for (const [name, change] of resultFaults) test(`refuses results input fault: ${name}`, () => assert.throws(() => sealedFreshnessReceipt(changedResults("supported", change)), /FRESHNESS_INPUT/));
const policyFaults = [
  ["unknown field", p => { p.default = "pass"; }], ["missing meanings", p => { delete p.meanings; }],
  ["missing fail meaning", p => { delete p.meanings.fail; }], ["missing Not supported interpretation", p => { delete p.not_supported_interpretation; }],
  ["missing claim scope", p => { delete p.claim_scope; }], ["causal interpretation", p => { p.claim_scope = "elapsed-time-cause-separated"; }],
  ["missing M1 basis", p => { delete p.m1_comparison_basis; }], ["missing verdict mapping", p => { delete p.verdict_results[NOT_SUPPORTED]; }],
  ["bad result", p => { p.verdict_results.Supported = "error"; }], ["no comparisons", p => { p.comparisons = []; }],
  ["unknown comparison", p => { p.comparisons[0].comparison = "F:fake"; }],
  ["duplicate comparison", p => { p.comparisons.push(p.comparisons[0]); }], ["duplicate tier", p => { p.comparisons[0].tiers = ["small", "small"]; }],
  ["empty tier", p => { p.comparisons[0].tiers = []; }], ["unknown tier", p => { p.comparisons[0].tiers = ["medium"]; }],
  ["missing tier aggregation", p => { delete p.comparisons[0].aggregation; }], ["missing global aggregation", p => { delete p.aggregation; }],
  ["missing conflict mapping", p => { delete p.aggregation.if_both; }], ["impossible threshold", p => { p.aggregation.pass_min = 0; }],
  ["subject mismatch", p => { p.subject.content_sha256 = "b".repeat(64); }], ["missing curator", p => { delete p.curator; }],
];
for (const [name, change] of policyFaults) test(`refuses policy input fault: ${name}`, () => assert.throws(() => sealedFreshnessReceipt(changedPolicy(change)), /FRESHNESS_INPUT/));
test("missing policy refuses receipt even when fixed scientific gates would force inconclusive", () => {
  const o = options("round10-results"); delete o.policyBytes;
  assert.throws(() => sealedFreshnessReceipt(o), /policyBytes required/);
});
test("policy bytes, archive reference and digest are required, not silently substituted", () => {
  const o = options(); o.policyArchive.sha256 = "0".repeat(64); assert.throws(() => sealedFreshnessReceipt(o), /digest mismatch/);
  o.policyArchive.sha256 = sha256(o.policyBytes); o.policyArchive.reference = ""; assert.throws(() => sealedFreshnessReceipt(o), /archive reference/);
});
test("malformed or invalid UTF-8 JSON refuses receipt", () => {
  for (const resultsBytes of ["{", "null", "[]", Buffer.from([0xff])]) assert.throws(() => sealedFreshnessReceipt({ ...options(), resultsBytes }), /FRESHNESS_INPUT/);
});
test("caller id, subject and timestamp are never generated or defaulted", () => {
  for (const k of ["id", "subject", "executedAt"]) { const o = options(); delete o[k]; assert.throws(() => sealedFreshnessReceipt(o), /FRESHNESS_INPUT/); }
});
test("any failed-instance analysis needs sensitivity counts, not trusted verdict strings", () => {
  assert.throws(() => sealedFreshnessReceipt(options("unstable")), /require sensitivityBytes/);
  assert.throws(() => sealedFreshnessReceipt(options("stable-failed")), /require sensitivityBytes/);
});
test("sensitivity must bind exact results bytes and contain both complete families", () => {
  const o = options("unstable"), s = JSON.parse(getSensitivity("unstable"));
  s.results_sha256 = "0".repeat(64); o.sensitivityBytes = encode(s); assert.throws(() => sealedFreshnessReceipt(o), /bind exact results/);
  s.results_sha256 = sha256(o.resultsBytes); s.failed_first.pop(); o.sensitivityBytes = encode(s); assert.throws(() => sealedFreshnessReceipt(o), /eight cells/);
});
test("forged or nonmonotone extreme counts are refused", () => {
  const o = options("stable-failed"), s = JSON.parse(getSensitivity("stable-failed", o.resultsBytes));
  s.failed_first[0].firstQs--; s.failed_first[0].secondQs++;
  o.sensitivityBytes = encode(s); assert.throws(() => sealedFreshnessReceipt(o), /no-failure sensitivity changed/);
  const unstable = options("unstable"), u = JSON.parse(getSensitivity("unstable", unstable.resultsBytes));
  const c = u.failed_first.find(c => c.cell === target); c.firstQs = 0; c.secondQs = 24;
  unstable.sensitivityBytes = encode(u); assert.throws(() => sealedFreshnessReceipt(unstable), /nonmonotone first/);
});
test("incomplete summaries and statements cannot retain affirmative labels", () => {
  assert.throws(() => sealedFreshnessReceipt(changedResults("incomplete", r => { r.tiers.small["F:old_vs_placebo"] = "Supported"; })), /summary|verdict mismatch/);
  assert.throws(() => sealedFreshnessReceipt(changedResults("incomplete", r => { r.statements = {}; })), /statements must be null/);
});
test("ordering of the eight cells is not a hidden aggregation policy", () => {
  const o = changedResults("supported", r => { r.cells.reverse(); });
  assert.equal(sealedFreshnessReceipt(o).receipt.result, "pass");
  assert.deepEqual(inspectResults(o.resultsBytes).cells.map(c => c.cell), CELLS);
});
test("conversion is deterministic, does not mutate inputs and needs no model modules", () => {
  const o = options(), before = encode(o);
  assert.deepEqual(sealedFreshnessReceipt(o), sealedFreshnessReceipt(o)); assert.deepEqual(encode(o), before);
  for (const name of ["freshness-001-verifier.mjs", "freshness-001-verifier-receipt.mjs"]) {
    const source = fs.readFileSync(new URL(`./lib/${name}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /(?:import.*(?:provider-chat|freshness-001-run|invoke|first-call)|process\.env|Date\.now|Math\.random|fetch\s*\()/);
  }
});
test("offline bootstrap blocks network rather than relying on missing credentials", async () => {
  await assert.rejects(async () => fetch("https://example.invalid"), /FRESHNESS_OFFLINE/);
});
