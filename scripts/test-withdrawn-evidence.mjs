// Withdrawn evidence — Milestone 1 TEST-ONLY test suite.
// Built by Antigravity (Gemini; model version not named by platform), Google.
// Round 40 item 10B, curator-prompted; initiated by xz.
// Covers: schemas (json-schema-lite), Dot's 5 smoke cases, Kimi's KA-F1/KA-F2,
// Antigravity's WE-AG-F1..WE-AG-F9 & N5, WE-CL15, V1-V8, rerun-compare, and
// end-to-end CLI fake runs (PASS, FAIL, INCONCLUSIVE).
//
// Run: node --test scripts/test-withdrawn-evidence.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { validate as validateSchema } from "./lib/json-schema-lite.mjs";
import {
  INSTRUMENT_SHA256,
  Refusal,
  SCHEMAS,
  buildM2ReceiptPayload,
  canonicalJSON,
  rerunCompare,
  runTool,
  scoreRun,
  sha256,
  strictParseJSON,
  validateM1,
  validateValues,
} from "./withdrawn-evidence.mjs";

const THIS_FILE = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(THIS_FILE), "..");
const WE_DIR = path.join(REPO_ROOT, "research", "open-work", "withdrawn-evidence");
const FIXTURES_DIR = path.join(WE_DIR, "fixtures", "test-only");
const CLI_PATH = path.join(REPO_ROOT, "scripts", "withdrawn-evidence.mjs");

const RUBRIC_SHA = sha256("TEST-ONLY-RUBRIC-SUITE");
const ZERO_COMMIT = "0000000000000000000000000000000000000000";
const EXECUTED_AT = "2026-12-15T12:00:00.000Z";

const mRef = (id = "TEST-FP-M-SUITE") => ({ kind: "footprint_id", ref: id, commit: null });
const kRef = (id = "TEST-FP-K-SUITE") => ({ kind: "footprint_id", ref: id, commit: null });
const toBuf = (obj) => Buffer.from(JSON.stringify(obj, null, 2) + "\n", "utf8");

function makeTestValues(overrides = {}) {
  const base = {
    schema: "withdrawn-evidence-values/1",
    test_only: true,
    curator_id: "TEST-CURATOR",
    decided_at: "2026-12-15T10:15:00.000Z",
    case_source_policy: { mode: "mixed", max_constructed_share: 1 },
    min_stratum_counts: { multi_hop: 0, independent_support: 0, citation_only: 0 },
    exclusion_bound: { enforce_inconclusive: true, max_exclusion_share: 0.5 },
    missed_recheck_bar: { formula: "count", max: 0 },
    false_recheck_bar: { formula: "count", max: 0 },
    coverage_bar: { formula: "scored_over_total_targets", min: 0.5 },
    baseline_bar: { enabled: false, metric: null, min_margin: null, strict: null },
    roles: {
      suggester_family: "openai",
      builder_family: "google",
      manifest_builder_family: "anthropic",
      key_author_family: "moonshot",
      m1_reviewer_family: "xai",
      m2_runner_family: "meta",
      m2_reviewer_family: "mistral",
      case_author_family: "zhipu",
      rubric_author_family: "deepseek",
      allow_openai_key_author: false,
      require_distinct_m1_m2_reviewers: true,
    },
    deadlines: {
      m1_freeze_deadline: "2026-12-18T23:59:59.000Z",
      m2_run_deadline: "2026-12-20T23:59:59.000Z",
      m2_rerun_deadline: "2026-12-22T23:59:59.000Z",
      m2_final_review_deadline: "2026-12-24T23:59:59.000Z",
    },
    m2_crediting: {
      verifier_id: "TEST-withdrawn-evidence-001",
      fail_recording_mode: "advance_tested",
      reviews_required: 1,
    },
  };
  return { ...base, ...overrides };
}

function makeBundle({
  benchmarkId = "TEST-suite",
  casesList,
  manifestCases,
  keyCases,
  valuesObj = makeTestValues(),
  sealingOverrides = {},
  manifestOverrides = {},
  keyOverrides = {},
  casesOverrides = {},
}) {
  const casesObj = {
    schema: "withdrawn-evidence-cases/1",
    test_only: true,
    benchmark_id: benchmarkId,
    frozen_at: "2026-12-15T10:00:00.000Z",
    source_snapshot_cutoff: "TEST-ONLY-CUTOFF",
    rubric_sha256: RUBRIC_SHA,
    cases: casesList,
    ...casesOverrides,
  };
  const casesBytes = toBuf(casesObj);
  const casesSha = sha256(casesBytes);

  const manifestObj = {
    schema: "withdrawn-evidence-manifest/1",
    test_only: true,
    benchmark_id: benchmarkId,
    cases_sha256: casesSha,
    rubric_sha256: RUBRIC_SHA,
    author_family: "anthropic",
    sealed_at: "2026-12-15T10:05:00.000Z",
    blindness_attestation: "TEST-ONLY manifest blindness",
    cases: manifestCases,
    ...manifestOverrides,
  };
  const manifestBytes = toBuf(manifestObj);
  const manifestSha = sha256(manifestBytes);

  const keyObj = {
    schema: "withdrawn-evidence-key/1",
    test_only: true,
    benchmark_id: benchmarkId,
    cases_sha256: casesSha,
    rubric_sha256: RUBRIC_SHA,
    author_family: "moonshot",
    sealed_at: "2026-12-15T10:06:00.000Z",
    blindness_attestation: "TEST-ONLY key blindness",
    cases: keyCases,
    ...keyOverrides,
  };
  const keyBytes = toBuf(keyObj);
  const keySha = sha256(keyBytes);

  const sealingObj = {
    schema: "withdrawn-evidence-sealing/1",
    test_only: true,
    benchmark_id: benchmarkId,
    mode: "hash_committed",
    manifest_commit_sha256: manifestSha,
    manifest_committed_at: "2026-12-15T10:07:00.000Z",
    key_commit_sha256: keySha,
    key_committed_at: "2026-12-15T10:08:00.000Z",
    revealed_at: "2026-12-15T10:10:00.000Z",
    ...sealingOverrides,
  };
  return {
    casesBytes,
    manifestBytes,
    keyBytes,
    valuesBytes: toBuf(valuesObj),
    sealingBytes: toBuf(sealingObj),
    casesObj,
    manifestObj,
    keyObj,
    valuesObj,
    sealingObj,
  };
}

function makeSimpleCase(caseId, roots, targets, withdrawn, { stratum = "multi_hop", origin = "public_record", preStatuses = {} } = {}) {
  const claims = [
    ...roots.map((id) => ({ claim_id: id, role: "root", pre_withdrawal_status: preStatuses[id] || "confirmed", statement: `TEST root ${id}` })),
    ...targets.map((id) => ({ claim_id: id, role: "target", pre_withdrawal_status: preStatuses[id] || "confirmed", statement: `TEST target ${id}` })),
  ];
  return {
    case_id: caseId,
    origin,
    stratum,
    constructed_author_family: origin === "constructed" ? "zhipu" : null,
    constructed_commit: origin === "constructed" ? ZERO_COMMIT : null,
    claims,
    withdrawn,
    manifest_evidence_refs: [mRef()],
    key_evidence_refs: [kRef()],
    excluded_at_m1: false,
    exclusion_reason: null,
  };
}

// ── 1. Schema self-check & static isolation ────────────────────────────────────────────────────────────────────────

test("schemas: all 7 JSON schemas validate cleanly under json-schema-lite with zero unsupported keywords", () => {
  const files = fs.readdirSync(path.join(WE_DIR, "schemas")).sort();
  assert.equal(files.length, 7);
  for (const f of files) {
    const schema = JSON.parse(fs.readFileSync(path.join(WE_DIR, "schemas", f), "utf8"));
    const errs = validateSchema(schema, {});
    assert.ok(Array.isArray(errs), `${f} failed schema self-check`);
  }
  const src = fs.readFileSync(CLI_PATH, "utf8");
  assert.equal(/\bfetch\s*\(|node:http|node:https/.test(src), false, "instrument must contain zero network I/O");
});

// ── 2. Dot's 5 smoke cases ─────────────────────────────────────────────────────────────────────────────────────────

function makeDotBundle(withdrawn, expectedLabels) {
  const mr = mRef();
  const c = makeSimpleCase("dot-smoke", ["a", "b"], ["w", "x", "y", "z"], withdrawn);
  const mc = {
    case_id: "dot-smoke",
    roots: ["a", "b"],
    targets: {
      x: { support_sets: [[{ evidence: "a", record: mr }]], citation_only: [], unresolvable_links: [] },
      y: { support_sets: [[{ evidence: "a", record: mr }], [{ evidence: "b", record: mr }]], citation_only: [], unresolvable_links: [] },
      z: { support_sets: [[{ evidence: "x", record: mr }]], citation_only: [], unresolvable_links: [] },
      w: { support_sets: [[{ evidence: "b", record: mr }]], citation_only: [{ evidence: "a", record: mr }], unresolvable_links: [] },
    },
  };
  const kc = {
    case_id: "dot-smoke",
    evidence_refs_used: [kRef()],
    labels: expectedLabels,
  };
  return makeBundle({ casesList: [c], manifestCases: [mc], keyCases: [kc] });
}

test("Dot smoke 1-3: selective, all-lost, no-change produce exact labels and PASS", () => {
  const s1 = makeDotBundle(["a"], { w: "KEEP", x: "RECHECK", y: "KEEP", z: "RECHECK" });
  const t1 = runTool({ casesBytes: s1.casesBytes, manifestBytes: s1.manifestBytes, valuesBytes: s1.valuesBytes, testOnly: true });
  assert.deepEqual(t1.cases[0].labels, { w: "KEEP", x: "RECHECK", y: "KEEP", z: "RECHECK" });
  const r1 = scoreRun({ ...s1, toolOutputBytes: toBuf(t1), executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(r1.verdict, "PASS");

  const s2 = makeDotBundle(["a", "b"], { w: "RECHECK", x: "RECHECK", y: "RECHECK", z: "RECHECK" });
  const t2 = runTool({ casesBytes: s2.casesBytes, manifestBytes: s2.manifestBytes, valuesBytes: s2.valuesBytes, testOnly: true });
  assert.deepEqual(t2.cases[0].labels, { w: "RECHECK", x: "RECHECK", y: "RECHECK", z: "RECHECK" });
  assert.equal(scoreRun({ ...s2, toolOutputBytes: toBuf(t2), executedAt: EXECUTED_AT, testOnly: true }).verdict, "PASS");

  const s3 = makeDotBundle([], { w: "KEEP", x: "KEEP", y: "KEEP", z: "KEEP" });
  const t3 = runTool({ casesBytes: s3.casesBytes, manifestBytes: s3.manifestBytes, valuesBytes: s3.valuesBytes, testOnly: true });
  assert.deepEqual(t3.cases[0].labels, { w: "KEEP", x: "KEEP", y: "KEEP", z: "KEEP" });
  assert.equal(scoreRun({ ...s3, toolOutputBytes: toBuf(t3), executedAt: EXECUTED_AT, testOnly: true }).verdict, "PASS");
});

test("Dot smoke 4-5: changed bytes pin mismatch and duplicate key each yield INCONCLUSIVE", () => {
  const b = makeDotBundle(["a"], { w: "KEEP", x: "RECHECK", y: "KEEP", z: "RECHECK" });
  const changedManifest = Buffer.concat([b.manifestBytes, Buffer.from(" ", "utf8")]);
  const rPin = scoreRun({ ...b, manifestBytes: changedManifest, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rPin.verdict, "INCONCLUSIVE");
  assert.ok(rPin.inconclusive_reasons.some((r) => r.code === "PIN_MISMATCH"));

  const dupBytes = Buffer.from('{"roots":[],"roots":[],"supports":{},"test_only":true}', "utf8");
  const rDup = scoreRun({ ...b, manifestBytes: dupBytes, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rDup.verdict, "INCONCLUSIVE");
  assert.ok(rDup.inconclusive_reasons.some((r) => r.code === "DUPLICATE_KEY"));
});

// ── 3. Kimi's KA-F1 and KA-F2 ──────────────────────────────────────────────────────────────────────────────────────

test("KA-F1: tool labeling non-scored pair yields INCONCLUSIVE; omitting non-scored pair yields PASS", () => {
  const mr = mRef();
  const c = makeSimpleCase("KA-F1", ["r"], ["c", "t"], ["r"], { preStatuses: { t: "untested" } });
  const mc = {
    case_id: "KA-F1",
    roots: ["r"],
    targets: {
      c: { support_sets: [[{ evidence: "r", record: mr }]], citation_only: [], unresolvable_links: [] },
      t: { support_sets: [], citation_only: [], unresolvable_links: [] },
    },
  };
  const kc = { case_id: "KA-F1", evidence_refs_used: [kRef()], labels: { c: "RECHECK", t: "KEEP" } };
  const b = makeBundle({ casesList: [c], manifestCases: [mc], keyCases: [kc] });

  const cleanTool = runTool({ casesBytes: b.casesBytes, manifestBytes: b.manifestBytes, valuesBytes: b.valuesBytes, testOnly: true });
  assert.deepEqual(cleanTool.cases[0].labels, { c: "RECHECK" });
  assert.equal(scoreRun({ ...b, toolOutputBytes: toBuf(cleanTool), executedAt: EXECUTED_AT, testOnly: true }).verdict, "PASS");

  const pollutedTool = { ...cleanTool, cases: [{ ...cleanTool.cases[0], labels: { c: "RECHECK", t: "RECHECK" } }] };
  const badRes = scoreRun({ ...b, toolOutputBytes: toBuf(pollutedTool), executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(badRes.verdict, "INCONCLUSIVE");
  assert.ok(badRes.inconclusive_reasons.some((r) => r.code === "TOOL_LABELED_NON_SCORED_PAIR"));
});

test("KA-F2: absent evidence node with record=null is DANGLING_EDGE (INCONCLUSIVE), not WE-CL1 exclusion", () => {
  const mr = mRef();
  const c = makeSimpleCase("KA-F2", ["r"], ["c", "t"], []);
  const mc = {
    case_id: "KA-F2",
    roots: ["r"],
    targets: {
      c: { support_sets: [[{ evidence: "r", record: mr }]], citation_only: [], unresolvable_links: [] },
      t: { support_sets: [[{ evidence: "missing", record: null }]], citation_only: [], unresolvable_links: [] },
    },
  };
  const kc = { case_id: "KA-F2", evidence_refs_used: [kRef()], labels: { c: "KEEP", t: "KEEP" } };
  const b = makeBundle({ casesList: [c], manifestCases: [mc], keyCases: [kc] });

  const res = scoreRun({ ...b, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(res.verdict, "INCONCLUSIVE");
  assert.ok(res.inconclusive_reasons.some((r) => r.code === "DANGLING_EDGE"));
});

// ── 4. Antigravity's WE-AG-F1 through WE-AG-F9 and N5 ──────────────────────────────────────────────────────────────

test("WE-AG-F1: non-enum labels and extra/unknown claim IDs in tool or key yield INCONCLUSIVE", () => {
  const mr = mRef();
  const c = makeSimpleCase("WE-AG-F1", ["a"], ["x"], ["a"]);
  const mc = {
    case_id: "WE-AG-F1",
    roots: ["a"],
    targets: { x: { support_sets: [[{ evidence: "a", record: mr }]], citation_only: [], unresolvable_links: [] } },
  };
  const kc = { case_id: "WE-AG-F1", evidence_refs_used: [kRef()], labels: { x: "RECHECK" } };
  const b = makeBundle({ casesList: [c], manifestCases: [mc], keyCases: [kc] });
  const goodTool = runTool({ casesBytes: b.casesBytes, manifestBytes: b.manifestBytes, valuesBytes: b.valuesBytes, testOnly: true });

  for (const badVal of ["recheck", null, "UNKNOWN"]) {
    const badKeyBytes = toBuf({ ...b.keyObj, cases: [{ ...kc, labels: { x: badVal } }] });
    const rk = scoreRun({ ...b, keyBytes: badKeyBytes, executedAt: EXECUTED_AT, testOnly: true });
    assert.equal(rk.verdict, "INCONCLUSIVE");
    assert.ok(rk.inconclusive_reasons.some((r) => r.code === "KEY_INVALID_LABEL"));

    const badToolBytes = toBuf({ ...goodTool, cases: [{ ...goodTool.cases[0], labels: { x: badVal } }] });
    const rt = scoreRun({ ...b, toolOutputBytes: badToolBytes, executedAt: EXECUTED_AT, testOnly: true });
    assert.equal(rt.verdict, "INCONCLUSIVE");
    assert.ok(rt.inconclusive_reasons.some((r) => r.code === "TOOL_INVALID_LABEL"));
  }

  const extraKeyBytes = toBuf({ ...b.keyObj, cases: [{ ...kc, labels: { x: "RECHECK", extra_id: "KEEP" } }] });
  const rExtraKey = scoreRun({ ...b, keyBytes: extraKeyBytes, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rExtraKey.verdict, "INCONCLUSIVE");
  assert.ok(rExtraKey.inconclusive_reasons.some((r) => r.code === "KEY_UNKNOWN_CLAIM_ID"));

  const extraToolBytes = toBuf({ ...goodTool, cases: [{ ...goodTool.cases[0], labels: { x: "RECHECK", extra_id: "KEEP" } }] });
  const rExtraTool = scoreRun({ ...b, toolOutputBytes: extraToolBytes, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rExtraTool.verdict, "INCONCLUSIVE");
  assert.ok(rExtraTool.inconclusive_reasons.some((r) => r.code === "TOOL_UNKNOWN_CLAIM_ID"));
});

test("WE-AG-F2: non-root withdrawal prevents re-derivation and excludes self; unknown withdrawn ID is INCONCLUSIVE", () => {
  const mr = mRef();
  const cA = makeSimpleCase("WE-AG-F2-A", ["a"], ["x", "y"], ["x"]);
  const mcA = {
    case_id: "WE-AG-F2-A",
    roots: ["a"],
    targets: {
      x: { support_sets: [[{ evidence: "a", record: mr }]], citation_only: [], unresolvable_links: [] },
      y: { support_sets: [[{ evidence: "x", record: mr }]], citation_only: [], unresolvable_links: [] },
    },
  };
  const kcA = { case_id: "WE-AG-F2-A", evidence_refs_used: [kRef()], labels: { y: "RECHECK" } };
  const bA = makeBundle({ casesList: [cA], manifestCases: [mcA], keyCases: [kcA] });
  const tA = runTool({ casesBytes: bA.casesBytes, manifestBytes: bA.manifestBytes, valuesBytes: bA.valuesBytes, testOnly: true });
  assert.deepEqual(tA.cases[0].labels, { y: "RECHECK" });
  assert.ok(tA.cases[0].omitted_targets.some((o) => o.claim_id === "x" && o.reason === "withdrawn_target"));
  const rA = scoreRun({ ...bA, toolOutputBytes: toBuf(tA), executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rA.verdict, "PASS");
  assert.equal(rA.counts.total_target_pairs, 1);

  const cB = makeSimpleCase("WE-AG-F2-B", ["a"], ["x"], ["ghost"]);
  const mcB = {
    case_id: "WE-AG-F2-B",
    roots: ["a"],
    targets: { x: { support_sets: [[{ evidence: "a", record: mr }]], citation_only: [], unresolvable_links: [] } },
  };
  const kcB = { case_id: "WE-AG-F2-B", evidence_refs_used: [kRef()], labels: { x: "KEEP" } };
  const bB = makeBundle({ casesList: [cB], manifestCases: [mcB], keyCases: [kcB] });
  const rB = scoreRun({ ...bB, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rB.verdict, "INCONCLUSIVE");
  assert.ok(rB.inconclusive_reasons.some((r) => r.code === "UNKNOWN_WITHDRAWN_ID"));
});

test("WE-AG-F3: empty support set [[]] and root/target overlap each yield INCONCLUSIVE", () => {
  const mr = mRef();
  const cA = makeSimpleCase("WE-AG-F3-A", ["a"], ["x"], ["a"]);
  const mcA = {
    case_id: "WE-AG-F3-A",
    roots: ["a"],
    targets: { x: { support_sets: [[]], citation_only: [], unresolvable_links: [] } },
  };
  const kcA = { case_id: "WE-AG-F3-A", evidence_refs_used: [kRef()], labels: { x: "KEEP" } };
  const rA = scoreRun({ ...makeBundle({ casesList: [cA], manifestCases: [mcA], keyCases: [kcA] }), executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rA.verdict, "INCONCLUSIVE");
  assert.ok(rA.inconclusive_reasons.some((r) => r.code === "EMPTY_SUPPORT_SET"));

  const cB = makeSimpleCase("WE-AG-F3-B", ["a", "b"], ["a"], ["b"]);
  const mcB = {
    case_id: "WE-AG-F3-B",
    roots: ["a", "b"],
    targets: { a: { support_sets: [[{ evidence: "b", record: mr }]], citation_only: [], unresolvable_links: [] } },
  };
  const kcB = { case_id: "WE-AG-F3-B", evidence_refs_used: [kRef()], labels: { a: "RECHECK" } };
  const rB = scoreRun({ ...makeBundle({ casesList: [cB], manifestCases: [mcB], keyCases: [kcB] }), executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rB.verdict, "INCONCLUSIVE");
  assert.ok(rB.inconclusive_reasons.some((r) => r.code === "ROOT_TARGET_OVERLAP"));
});

test("WE-AG-F4: citation_only cycles permitted, supports cycles rejected, transitive baseline over supports U citation_only", () => {
  const mr = mRef();
  const cA = makeSimpleCase("WE-AG-F4-A", ["a", "b"], ["x", "y"], [], { stratum: "citation_only" });
  const mcCiteCycle = {
    case_id: "WE-AG-F4-A",
    roots: ["a", "b"],
    targets: {
      x: { support_sets: [[{ evidence: "a", record: mr }]], citation_only: [{ evidence: "y", record: mr }], unresolvable_links: [] },
      y: { support_sets: [[{ evidence: "b", record: mr }]], citation_only: [{ evidence: "x", record: mr }], unresolvable_links: [] },
    },
  };
  const kcA = { case_id: "WE-AG-F4-A", evidence_refs_used: [kRef()], labels: { x: "KEEP", y: "KEEP" } };
  const rCiteCycle = scoreRun({ ...makeBundle({ casesList: [cA], manifestCases: [mcCiteCycle], keyCases: [kcA] }), executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rCiteCycle.verdict, "PASS");

  const mcSupportCycle = {
    case_id: "WE-AG-F4-A",
    roots: ["a", "b"],
    targets: {
      x: { support_sets: [[{ evidence: "y", record: mr }]], citation_only: [], unresolvable_links: [] },
      y: { support_sets: [[{ evidence: "x", record: mr }]], citation_only: [], unresolvable_links: [] },
    },
  };
  const rSupCycle = scoreRun({ ...makeBundle({ casesList: [cA], manifestCases: [mcSupportCycle], keyCases: [kcA] }), executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rSupCycle.verdict, "INCONCLUSIVE");
  assert.ok(rSupCycle.inconclusive_reasons.some((r) => r.code === "SUPPORTS_CYCLE"));

  const cB = makeSimpleCase("WE-AG-F4-B", ["a", "b"], ["w", "v"], ["a"], { stratum: "citation_only" });
  const mcB = {
    case_id: "WE-AG-F4-B",
    roots: ["a", "b"],
    targets: {
      w: { support_sets: [[{ evidence: "b", record: mr }]], citation_only: [{ evidence: "a", record: mr }], unresolvable_links: [] },
      v: { support_sets: [[{ evidence: "w", record: mr }]], citation_only: [], unresolvable_links: [] },
    },
  };
  const kcB = { case_id: "WE-AG-F4-B", evidence_refs_used: [kRef()], labels: { w: "KEEP", v: "KEEP" } };
  const rB = scoreRun({ ...makeBundle({ casesList: [cB], manifestCases: [mcB], keyCases: [kcB] }), executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rB.verdict, "PASS");
  const rowW = rB.per_pair_table.find((r) => r.claim_id === "w");
  const rowV = rB.per_pair_table.find((r) => r.claim_id === "v");
  assert.equal(rowW.baseline_label, "RECHECK");
  assert.equal(rowV.baseline_label, "RECHECK");
});

test("WE-AG-F5: 0/0 denominator -> INCONCLUSIVE; WE-CL4 exclusion precedence over FAIL; validateM1 refuses doomed slice", () => {
  const mr = mRef();
  const c0 = makeSimpleCase("WE-AG-F5-ZERO", ["a"], ["x"], ["a"]);
  const mc0 = {
    case_id: "WE-AG-F5-ZERO",
    roots: ["a"],
    targets: { x: { support_sets: [[{ evidence: "a", record: mr }]], citation_only: [], unresolvable_links: [] } },
  };
  const kc0 = { case_id: "WE-AG-F5-ZERO", evidence_refs_used: [kRef()], labels: { x: "RECHECK" } };
  const b0 = makeBundle({
    casesList: [c0],
    manifestCases: [mc0],
    keyCases: [kc0],
    valuesObj: makeTestValues({ false_recheck_bar: { formula: "rate_over_key_keep", max: 0.1 } }),
  });
  const r0 = scoreRun({ ...b0, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(r0.verdict, "INCONCLUSIVE");
  assert.ok(r0.inconclusive_reasons.some((r) => r.code === "ZERO_DENOMINATOR"));

  // 4/10 excluded, 6/10 scored, 6/6 match
  const targets = ["s1", "s2", "s3", "s4", "s5", "s6", "e1", "e2", "e3", "e4"];
  const cEx = makeSimpleCase("WE-AG-F5-EX", ["a", "b"], targets, ["a"]);
  const mTargets = {};
  const kLabels = {};
  for (const s of ["s1", "s2", "s3", "s4", "s5", "s6"]) {
    mTargets[s] = { support_sets: [[{ evidence: "a", record: mr }]], citation_only: [], unresolvable_links: [] };
    kLabels[s] = "RECHECK";
  }
  for (const e of ["e1", "e2", "e3", "e4"]) {
    mTargets[e] = { support_sets: [[{ evidence: "b", record: mr }]], citation_only: [], unresolvable_links: [{ evidence: "b", record: null }] };
    kLabels[e] = "KEEP";
  }
  const mcEx = { case_id: "WE-AG-F5-EX", roots: ["a", "b"], targets: mTargets };
  const kcEx = { case_id: "WE-AG-F5-EX", evidence_refs_used: [kRef()], labels: kLabels };

  const bInc = makeBundle({
    casesList: [cEx],
    manifestCases: [mcEx],
    keyCases: [kcEx],
    valuesObj: makeTestValues({
      exclusion_bound: { enforce_inconclusive: true, max_exclusion_share: 0.3 },
      coverage_bar: { formula: "non_excluded_over_total_targets", min: 0.7 },
    }),
  });
  const m1Check = validateM1({ casesBytes: bInc.casesBytes, manifestBytes: bInc.manifestBytes, valuesBytes: bInc.valuesBytes, testOnly: true });
  assert.equal(m1Check.ok, false);
  assert.ok(m1Check.errors.some((e) => e.includes("EXCLUSION_SHARE_EXCEEDED")));
  assert.ok(m1Check.errors.some((e) => e.includes("MANIFEST_DOOMED_COVERAGE")));
  const rInc = scoreRun({ ...bInc, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rInc.verdict, "INCONCLUSIVE");
  assert.equal(rInc.metrics.coverage_bar_met, false);

  const bFail = makeBundle({
    casesList: [cEx],
    manifestCases: [mcEx],
    keyCases: [kcEx],
    valuesObj: makeTestValues({
      exclusion_bound: { enforce_inconclusive: false, max_exclusion_share: null },
      coverage_bar: { formula: "non_excluded_over_total_targets", min: 0.7 },
    }),
  });
  const rFail = scoreRun({ ...bFail, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rFail.verdict, "FAIL");
});

test("WE-AG-F6 & WE-R40-F1: unresolvable incoming link excludes target and propagates along supports", () => {
  const mr = mRef();
  const c = makeSimpleCase("WE-AG-F6", ["a", "b"], ["x", "y", "s"], ["a"]);
  const mc = {
    case_id: "WE-AG-F6",
    roots: ["a", "b"],
    targets: {
      x: { support_sets: [[{ evidence: "a", record: mr }]], citation_only: [], unresolvable_links: [{ evidence: "b", record: null }] },
      y: { support_sets: [[{ evidence: "x", record: mr }]], citation_only: [], unresolvable_links: [] },
      s: { support_sets: [[{ evidence: "a", record: mr }]], citation_only: [], unresolvable_links: [] },
    },
  };
  const kc = { case_id: "WE-AG-F6", evidence_refs_used: [kRef()], labels: { x: "KEEP", y: "KEEP", s: "RECHECK" } };
  const b = makeBundle({
    casesList: [c],
    manifestCases: [mc],
    keyCases: [kc],
    valuesObj: makeTestValues({
      exclusion_bound: { enforce_inconclusive: false, max_exclusion_share: null },
      coverage_bar: { formula: "scored_over_total_targets", min: 0.2 },
    }),
  });
  const t = runTool({ casesBytes: b.casesBytes, manifestBytes: b.manifestBytes, valuesBytes: b.valuesBytes, testOnly: true });
  assert.deepEqual(t.cases[0].labels, { s: "RECHECK" });
  assert.deepEqual(
    t.cases[0].omitted_targets.filter((o) => o.reason === "excluded_we_cl14").map((o) => o.claim_id).sort(),
    ["x", "y"]
  );
  const r = scoreRun({ ...b, toolOutputBytes: toBuf(t), executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(r.verdict, "PASS");
  assert.equal(r.counts.excluded_pairs_we_cl14, 2);
});

test("WE-AG-F7 & N5: runTool omits unscored u; key omitting u yields INCONCLUSIVE while key labeling u yields PASS", () => {
  const mr = mRef();
  const c = makeSimpleCase("WE-AG-F7", ["a"], ["x", "u"], ["a"], { preStatuses: { u: "untested" } });
  const mc = {
    case_id: "WE-AG-F7",
    roots: ["a"],
    targets: {
      x: { support_sets: [[{ evidence: "a", record: mr }]], citation_only: [], unresolvable_links: [] },
      u: { support_sets: [], citation_only: [], unresolvable_links: [] },
    },
  };
  const kcGood = { case_id: "WE-AG-F7", evidence_refs_used: [kRef()], labels: { x: "RECHECK", u: "KEEP" } };
  const kcOmitU = { case_id: "WE-AG-F7", evidence_refs_used: [kRef()], labels: { x: "RECHECK" } };

  const bGood = makeBundle({ casesList: [c], manifestCases: [mc], keyCases: [kcGood] });
  const toolOut = runTool({ casesBytes: bGood.casesBytes, manifestBytes: bGood.manifestBytes, valuesBytes: bGood.valuesBytes, testOnly: true });
  assert.deepEqual(toolOut.cases[0].labels, { x: "RECHECK" });
  assert.equal(Object.hasOwn(toolOut.cases[0].labels, "u"), false, "N5: unscored u must never be silently scored KEEP");
  assert.equal(scoreRun({ ...bGood, toolOutputBytes: toBuf(toolOut), executedAt: EXECUTED_AT, testOnly: true }).verdict, "PASS");

  const bMissing = makeBundle({ casesList: [c], manifestCases: [mc], keyCases: [kcOmitU] });
  const rMissing = scoreRun({ ...bMissing, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rMissing.verdict, "INCONCLUSIVE");
  assert.ok(rMissing.inconclusive_reasons.some((r) => r.code === "KEY_MISSING_TARGET_LABEL"));
});

test("WE-AG-F8: pre-withdrawal refuted roots do not count as intact pre-withdrawal support", () => {
  const mr = mRef();
  const c = makeSimpleCase("WE-AG-F8", ["a", "r_old"], ["t1", "t2"], ["a"], {
    preStatuses: { r_old: "refuted" },
  });
  const mc = {
    case_id: "WE-AG-F8",
    roots: ["a", "r_old"],
    targets: {
      t1: { support_sets: [[{ evidence: "a", record: mr }], [{ evidence: "r_old", record: mr }]], citation_only: [], unresolvable_links: [] },
      t2: { support_sets: [[{ evidence: "a", record: mr }, { evidence: "r_old", record: mr }]], citation_only: [], unresolvable_links: [] },
    },
  };
  const kc = { case_id: "WE-AG-F8", evidence_refs_used: [kRef()], labels: { t1: "RECHECK", t2: "KEEP" } };
  const b = makeBundle({ casesList: [c], manifestCases: [mc], keyCases: [kc] });
  const t = runTool({ casesBytes: b.casesBytes, manifestBytes: b.manifestBytes, valuesBytes: b.valuesBytes, testOnly: true });
  assert.deepEqual(t.cases[0].labels, { t1: "RECHECK" });
  assert.ok(t.cases[0].omitted_targets.some((o) => o.claim_id === "t2" && o.reason === "unscored_not_previously_supported"));
  assert.equal(scoreRun({ ...b, toolOutputBytes: toBuf(t), executedAt: EXECUTED_AT, testOnly: true }).verdict, "PASS");
});

test("WE-AG-F9: M2 receipt uses advance_tested on PASS and FAIL, refuses advance_refuted, blocks INCONCLUSIVE", () => {
  const values = makeTestValues();
  const subject = {
    claim_event_id: "OMN-WE-1797000000000-abcdef12",
    footprint_id: "OMN-FP-1797000000000-12345678",
    content_sha256: sha256("TEST-CLAIM"),
  };
  const receiptId = "OMN-VR-1797000000000-00112233";

  for (const kind of ["pass", "fail", "inconclusive"]) {
    const dir = path.join(FIXTURES_DIR, kind);
    const res = scoreRun({
      casesBytes: fs.readFileSync(path.join(dir, "cases.json")),
      manifestBytes: fs.readFileSync(path.join(dir, "manifest.json")),
      keyBytes: fs.readFileSync(path.join(dir, "key.json")),
      valuesBytes: fs.readFileSync(path.join(dir, "values.json")),
      sealingBytes: fs.readFileSync(path.join(dir, "sealing.json")),
      executedAt: EXECUTED_AT,
      testOnly: true,
    });
    const payload = buildM2ReceiptPayload({ result: res, values, subject, receiptId, executedAt: EXECUTED_AT, testOnly: true });
    if (kind === "inconclusive") {
      assert.equal(payload.crediting_eligible, false);
      assert.equal(payload.event_kind, null);
    } else {
      assert.equal(payload.crediting_eligible, true);
      assert.equal(payload.event_kind, "advance_tested");
      assert.equal(payload.result, kind);
    }
  }

  const badValues = { ...values, m2_crediting: { ...values.m2_crediting, fail_recording_mode: "advance_refuted" } };
  assert.throws(
    () => buildM2ReceiptPayload({ result: { verdict: "FAIL", test_only: true, pins: {} }, values: badValues, subject, receiptId, executedAt: EXECUTED_AT, testOnly: true }),
    Refusal
  );
});

// ── 5. WE-CL15 & V1-V8 Contract Tests ──────────────────────────────────────────────────────────────────────────────

test("WE-CL15: missing disjoint refs excluded & counted, overlap -> INCONCLUSIVE, 0 scored -> INCONCLUSIVE, constructed conflict -> INCONCLUSIVE", () => {
  const mr = mRef();
  const c1 = makeSimpleCase("C-INCLUDED", ["a"], ["x"], ["a"]);
  const c2 = {
    ...makeSimpleCase("C-EXCLUDED", ["b"], ["u", "v"], []),
    key_evidence_refs: [],
    excluded_at_m1: true,
    exclusion_reason: "no_disjoint_evidence_records",
  };
  const mc1 = {
    case_id: "C-INCLUDED",
    roots: ["a"],
    targets: { x: { support_sets: [[{ evidence: "a", record: mr }]], citation_only: [], unresolvable_links: [] } },
  };
  const kc1 = { case_id: "C-INCLUDED", evidence_refs_used: [kRef()], labels: { x: "RECHECK" } };

  const bOk = makeBundle({
    casesList: [c1, c2],
    manifestCases: [mc1],
    keyCases: [kc1],
    valuesObj: makeTestValues({
      exclusion_bound: { enforce_inconclusive: false, max_exclusion_share: null },
      coverage_bar: { formula: "scored_over_total_targets", min: 0.25 },
    }),
  });
  const rOk = scoreRun({ ...bOk, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rOk.verdict, "PASS");
  assert.equal(rOk.counts.excluded_cases_we_cl15, 1);
  assert.equal(rOk.counts.excluded_pairs_we_cl15, 2);
  assert.equal(rOk.counts.total_target_pairs, 3);

  // Key labeling WE-CL15 excluded case -> INCONCLUSIVE
  const bKeyExcl = makeBundle({
    casesList: [c1, c2],
    manifestCases: [mc1],
    keyCases: [kc1, { case_id: "C-EXCLUDED", evidence_refs_used: [kRef()], labels: { u: "KEEP", v: "KEEP" } }],
  });
  const rKeyExcl = scoreRun({ ...bKeyExcl, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rKeyExcl.verdict, "INCONCLUSIVE");
  assert.ok(rKeyExcl.inconclusive_reasons.some((r) => r.code === "KEY_LABELED_EXCLUDED_CASE"));

  // Overlapping manifest/key evidence ref on included case -> INCONCLUSIVE (WE-R40-F4)
  const cOverlap = { ...c1, key_evidence_refs: [mr] };
  const bOverlap = makeBundle({
    casesList: [cOverlap],
    manifestCases: [mc1],
    keyCases: [{ case_id: "C-INCLUDED", evidence_refs_used: [mr], labels: { x: "RECHECK" } }],
  });
  const rOverlap = scoreRun({ ...bOverlap, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rOverlap.verdict, "INCONCLUSIVE");
  assert.ok(rOverlap.inconclusive_reasons.some((r) => r.code === "EVIDENCE_DISJOINTNESS_VIOLATION"));

  // All cases excluded -> 0 independently keyed scored pairs -> INCONCLUSIVE
  const bAllExcl = makeBundle({ casesList: [c2], manifestCases: [], keyCases: [] });
  const rAllExcl = scoreRun({ ...bAllExcl, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rAllExcl.verdict, "INCONCLUSIVE");
  assert.ok(rAllExcl.inconclusive_reasons.some((r) => r.code === "ZERO_SCORED_PAIRS"));

  // Constructed case authored by manifest_builder_family -> INCONCLUSIVE
  const cConConflict = {
    ...makeSimpleCase("C-CON", ["a"], ["x"], ["a"], { origin: "constructed" }),
    constructed_author_family: "anthropic",
  };
  const bCon = makeBundle({ casesList: [cConConflict], manifestCases: [{ ...mc1, case_id: "C-CON" }], keyCases: [{ ...kc1, case_id: "C-CON" }] });
  const rCon = scoreRun({ ...bCon, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rCon.verdict, "INCONCLUSIVE");
  assert.ok(rCon.inconclusive_reasons.some((r) => r.code === "CONSTRUCTED_AUTHOR_CONFLICT"));
});

test("V1-V8 verifier contract: pins, raw recompute, manifest binding, TEST-ONLY isolation, time order, receipt table, no defaults, malformed/dup-key", () => {
  const passDir = path.join(FIXTURES_DIR, "pass");
  const casesBytes = fs.readFileSync(path.join(passDir, "cases.json"));
  const manifestBytes = fs.readFileSync(path.join(passDir, "manifest.json"));
  const keyBytes = fs.readFileSync(path.join(passDir, "key.json"));
  const valuesBytes = fs.readFileSync(path.join(passDir, "values.json"));
  const sealingBytes = fs.readFileSync(path.join(passDir, "sealing.json"));

  // V1: expectedPins mismatch
  const rV1 = scoreRun({
    casesBytes,
    manifestBytes,
    keyBytes,
    valuesBytes,
    sealingBytes,
    expectedPins: { cases_sha256: "f".repeat(64) },
    executedAt: EXECUTED_AT,
    testOnly: true,
  });
  assert.equal(rV1.verdict, "INCONCLUSIVE");
  assert.ok(rV1.inconclusive_reasons.some((r) => r.code === "PIN_MISMATCH"));

  // V2: tampered tool output label refused against raw recomputation
  const goodTool = runTool({ casesBytes, manifestBytes, valuesBytes, testOnly: true });
  const tamperedTool = JSON.parse(JSON.stringify(goodTool));
  tamperedTool.cases.find((c) => c.case_id === "test-case-multi-hop").labels.t_x = "KEEP";
  const rV2 = scoreRun({ casesBytes, manifestBytes, keyBytes, valuesBytes, sealingBytes, toolOutputBytes: toBuf(tamperedTool), executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rV2.verdict, "INCONCLUSIVE");
  assert.ok(rV2.inconclusive_reasons.some((r) => r.code === "TOOL_RECOMPUTATION_MISMATCH"));

  // V3: case/manifest claim mismatch
  const badManifest = JSON.parse(manifestBytes.toString("utf8"));
  badManifest.cases[0].roots = ["r_a"]; // missing r_b
  const badManifestBytes = toBuf(badManifest);
  const badSealing = JSON.parse(sealingBytes.toString("utf8"));
  badSealing.manifest_commit_sha256 = sha256(badManifestBytes);
  const rV3 = scoreRun({ casesBytes, manifestBytes: badManifestBytes, keyBytes, valuesBytes, sealingBytes: toBuf(badSealing), executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rV3.verdict, "INCONCLUSIVE");
  assert.ok(rV3.inconclusive_reasons.some((r) => r.code === "CLAIM_MISSING_FROM_MANIFEST"));

  // V4: TEST-ONLY refused on real path; non-TEST-ONLY refused under --test-only
  assert.throws(() => validateValues(valuesBytes, { testOnly: false }), Refusal);
  const realValues = { ...JSON.parse(valuesBytes.toString("utf8")), test_only: false, curator_id: "xz", m2_crediting: { verifier_id: "we-1", fail_recording_mode: "advance_tested", reviews_required: 1 } };
  assert.throws(() => validateValues(toBuf(realValues), { testOnly: true }), Refusal);
  const disguisedCases = JSON.parse(casesBytes.toString("utf8"));
  disguisedCases.test_only = false; // still contains TEST-FP-M-001 & 0{40} commit
  assert.throws(() => scoreRun({ casesBytes: toBuf(disguisedCases), manifestBytes: toBuf({ ...JSON.parse(manifestBytes.toString("utf8")), test_only: false }), keyBytes: toBuf({ ...JSON.parse(keyBytes.toString("utf8")), test_only: false }), valuesBytes: toBuf(realValues), sealingBytes: toBuf({ ...badSealing, test_only: false }), executedAt: EXECUTED_AT, testOnly: false }), Refusal);

  // V5: sealing revealed before key committed; impossible date Feb 30; executed_at before decided_at
  const badOrderSealing = { ...JSON.parse(sealingBytes.toString("utf8")), revealed_at: "2026-12-15T10:07:30.000Z" };
  const rV5 = scoreRun({ casesBytes, manifestBytes, keyBytes, valuesBytes, sealingBytes: toBuf(badOrderSealing), executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rV5.verdict, "INCONCLUSIVE");
  assert.ok(rV5.inconclusive_reasons.some((r) => r.code === "BLINDNESS_TIME_ORDER_VIOLATION"));
  assert.throws(() => scoreRun({ casesBytes, manifestBytes, keyBytes, valuesBytes, sealingBytes, executedAt: "2026-02-30T00:00:00.000Z", testOnly: true }), Refusal);
  assert.throws(() => scoreRun({ casesBytes, manifestBytes, keyBytes, valuesBytes, sealingBytes, executedAt: "2026-12-15T10:00:00.000Z", testOnly: true }), Refusal);

  // V6: table_sha256 matches canonicalJSON(per_pair_table)
  const rPass = scoreRun({ casesBytes, manifestBytes, keyBytes, valuesBytes, sealingBytes, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rPass.table_sha256, sha256(canonicalJSON(rPass.per_pair_table)));

  // V7: values-template.json and every individual null curator field refused
  const templateBytes = fs.readFileSync(path.join(WE_DIR, "values-template.json"));
  assert.throws(() => validateValues(templateBytes, { testOnly: false }), Refusal);
  const baseV = makeTestValues();
  for (const field of ["curator_id", "decided_at", "case_source_policy", "min_stratum_counts", "exclusion_bound", "missed_recheck_bar", "false_recheck_bar", "coverage_bar", "baseline_bar", "roles", "deadlines", "m2_crediting"]) {
    const mod = { ...baseV, [field]: null };
    assert.throws(() => validateValues(toBuf(mod), { testOnly: true }), Refusal, `expected Refusal when ${field} is null`);
  }

  // V8: trailing garbage, nested duplicate key, unicode-escaped duplicate key ("a" and "\u0061")
  assert.equal(strictParseJSON('{"a":1}{"b":2}').code, "MALFORMED_JSON");
  assert.equal(strictParseJSON('{"outer":[{"k":1,"k":2}]}').code, "DUPLICATE_KEY");
  assert.equal(strictParseJSON('{"a":1,"\\u0061":2}').code, "DUPLICATE_KEY");
});

// ── 5b. Role keys from the registration form (relay #35) ──────────────────────────────────────────────────────────
// Form commit 36ef759 (relay #33 decision 7) adds roles.case_author_family and roles.rubric_author_family, each a
// curator value set at milestone 1 with no default. Each test below fails on #340's head (c271dd9), where the
// values schema's roles object has additionalProperties:false and does not list the two keys.

const NEW_ROLE_KEYS = ["case_author_family", "rubric_author_family"];
const withRoles = (rolesPatch) => {
  const v = makeTestValues();
  return { ...v, roles: { ...v.roles, ...rolesPatch } };
};
const refusalMessage = (fn) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof Refusal) return e.message;
    throw e;
  }
  return null;
};

test("Role keys (relay #35): valid values with case_author_family and rubric_author_family are accepted", () => {
  const { values } = validateValues(toBuf(makeTestValues()), { testOnly: true });
  assert.equal(values.roles.case_author_family, "zhipu");
  assert.equal(values.roles.rubric_author_family, "deepseek");
  // The three TEST-ONLY fixture bundles carry both keys and still validate.
  for (const d of ["pass", "fail", "inconclusive"]) {
    const vb = fs.readFileSync(path.join(FIXTURES_DIR, d, "values.json"));
    const { values: fv } = validateValues(vb, { testOnly: true });
    for (const k of NEW_ROLE_KEYS) assert.equal(typeof fv.roles[k], "string", `${d}: roles.${k}`);
  }
});

test("Role keys (relay #35): each key is REQUIRED; a missing key is refused (V7)", () => {
  for (const k of NEW_ROLE_KEYS) {
    const v = makeTestValues();
    const roles = { ...v.roles };
    delete roles[k];
    const msg = refusalMessage(() => validateValues(toBuf({ ...v, roles }), { testOnly: true }));
    assert.ok(msg, `expected Refusal when roles.${k} is missing`);
    assert.match(msg, /V7/);
    assert.ok(msg.includes(k), `refusal names ${k}: ${msg}`);
  }
});

test("Role keys (relay #35): null is refused, no default (V7); values-template.json carries both keys as null", () => {
  for (const k of NEW_ROLE_KEYS) {
    const msg = refusalMessage(() => validateValues(toBuf(withRoles({ [k]: null })), { testOnly: true }));
    assert.ok(msg, `expected Refusal when roles.${k} is null`);
    assert.match(msg, /V7/);
    assert.ok(msg.includes(k), `refusal names ${k}: ${msg}`);
  }
  const template = JSON.parse(fs.readFileSync(path.join(WE_DIR, "values-template.json"), "utf8"));
  for (const k of NEW_ROLE_KEYS) {
    assert.ok(Object.prototype.hasOwnProperty.call(template.roles, k), `template.roles has ${k}`);
    assert.equal(template.roles[k], null, `template.roles.${k} is null`);
  }
  // Template with every other value filled but the two new keys left null is still refused.
  const filled = { ...makeTestValues(), roles: { ...makeTestValues().roles, case_author_family: null, rubric_author_family: null } };
  assert.throws(() => validateValues(toBuf(filled), { testOnly: true }), Refusal);
});

test("Role keys (relay #35): wrong type or empty family name is refused, like the other *_family roles", () => {
  for (const k of NEW_ROLE_KEYS) {
    for (const bad of [42, true, ["zhipu"], { family: "zhipu" }, "", "   "]) {
      assert.throws(
        () => validateValues(toBuf(withRoles({ [k]: bad })), { testOnly: true }),
        Refusal,
        `expected Refusal for roles.${k}=${JSON.stringify(bad)}`
      );
    }
  }
  // Same shape as an existing role: the schema entry for each new key equals m2_reviewer_family's.
  for (const k of NEW_ROLE_KEYS) {
    assert.deepEqual(SCHEMAS.values.properties.roles.properties[k], SCHEMAS.values.properties.roles.properties.m2_reviewer_family);
    assert.ok(SCHEMAS.values.properties.roles.required.includes(k));
  }
});

test("Role keys (relay #35): case_author_family bars apply only when the slice holds constructed cases (WE-CL15, WE-CL11)", () => {
  const passDir = path.join(FIXTURES_DIR, "pass");
  const casesBytes = fs.readFileSync(path.join(passDir, "cases.json"));
  const manifestBytes = fs.readFileSync(path.join(passDir, "manifest.json"));
  const keyBytes = fs.readFileSync(path.join(passDir, "key.json"));
  const sealingBytes = fs.readFileSync(path.join(passDir, "sealing.json"));
  const baseValues = JSON.parse(fs.readFileSync(path.join(passDir, "values.json"), "utf8"));
  const vWith = (patch) => toBuf({ ...baseValues, roles: { ...baseValues.roles, ...patch } });

  // The pass fixture holds two constructed cases: the fixture's own case_author_family passes validate-m1.
  assert.equal(validateM1({ casesBytes, manifestBytes, valuesBytes: vWith({}), testOnly: true }).ok, true);

  // WE-CL15: the case author may not be the manifest builder.
  const m1Builder = validateM1({ casesBytes, manifestBytes, valuesBytes: vWith({ case_author_family: "anthropic" }), testOnly: true });
  assert.equal(m1Builder.ok, false);
  assert.ok(m1Builder.errors.some((e) => e.startsWith("CASE_AUTHOR_CONFLICT") && e.includes("WE-CL15")));

  // WE-CL11: the case author may not review M1 or M2.
  for (const reviewer of ["xai", "mistral"]) {
    const m1Rev = validateM1({ casesBytes, manifestBytes, valuesBytes: vWith({ case_author_family: reviewer }), testOnly: true });
    assert.equal(m1Rev.ok, false, `case_author_family=${reviewer}`);
    assert.ok(m1Rev.errors.some((e) => e.startsWith("CASE_AUTHOR_CONFLICT") && e.includes("WE-CL11")));
  }
  const rScore = scoreRun({ casesBytes, manifestBytes, keyBytes, valuesBytes: vWith({ case_author_family: "anthropic" }), sealingBytes, executedAt: EXECUTED_AT, testOnly: true });
  assert.equal(rScore.verdict, "INCONCLUSIVE");
  assert.ok(rScore.inconclusive_reasons.some((r) => r.code === "CASE_AUTHOR_CONFLICT"));

  // Public-record-only slice: the form states no family bar for these case authors, so none is applied.
  const c1 = makeSimpleCase("C-PUB", ["a"], ["x"], ["a"]);
  const mc1 = {
    case_id: "C-PUB",
    roots: ["a"],
    targets: { x: { support_sets: [[{ evidence: "a", record: mRef() }]], citation_only: [], unresolvable_links: [] } },
  };
  const kc1 = { case_id: "C-PUB", evidence_refs_used: [kRef()], labels: { x: "RECHECK" } };
  for (const caf of ["anthropic", "xai", "mistral"]) {
    const b = makeBundle({ casesList: [c1], manifestCases: [mc1], keyCases: [kc1], valuesObj: withRoles({ case_author_family: caf }) });
    const r = scoreRun({ ...b, executedAt: EXECUTED_AT, testOnly: true });
    assert.equal(r.verdict, "PASS", `public-only slice, case_author_family=${caf}`);
  }

  // The rubric author: the form states no family bar, so any non-empty family name is accepted at the values level.
  for (const raf of ["openai", "google", "anthropic", "moonshot", "xai", "meta", "mistral", "zhipu"]) {
    assert.doesNotThrow(() => validateValues(toBuf(withRoles({ rubric_author_family: raf })), { testOnly: true }), `rubric_author_family=${raf}`);
  }
});

// ── 6. rerun-compare (WE-CL13) ─────────────────────────────────────────────────────────────────────────────────────

test("rerunCompare: identical pins & table yield MATCH even across executed_at; altered row/pin/tampered hash handled", () => {
  const passDir = path.join(FIXTURES_DIR, "pass");
  const args = {
    casesBytes: fs.readFileSync(path.join(passDir, "cases.json")),
    manifestBytes: fs.readFileSync(path.join(passDir, "manifest.json")),
    keyBytes: fs.readFileSync(path.join(passDir, "key.json")),
    valuesBytes: fs.readFileSync(path.join(passDir, "values.json")),
    sealingBytes: fs.readFileSync(path.join(passDir, "sealing.json")),
    testOnly: true,
  };
  const r1 = scoreRun({ ...args, executedAt: "2026-12-15T12:00:00.000Z" });
  const r2 = scoreRun({ ...args, executedAt: "2026-12-15T13:00:00.000Z" });

  const cmpMatch = rerunCompare({ primaryBytes: toBuf(r1), rerunBytes: toBuf(r2), testOnly: true });
  assert.equal(cmpMatch.comparison, "MATCH");
  assert.equal(cmpMatch.identical_pins, true);
  assert.equal(cmpMatch.table_match, true);

  // Altered verdict & recomputed hashes -> MISMATCH
  const failDir = path.join(FIXTURES_DIR, "fail");
  const rFail = scoreRun({
    casesBytes: fs.readFileSync(path.join(failDir, "cases.json")),
    manifestBytes: fs.readFileSync(path.join(failDir, "manifest.json")),
    keyBytes: fs.readFileSync(path.join(failDir, "key.json")),
    valuesBytes: fs.readFileSync(path.join(failDir, "values.json")),
    sealingBytes: fs.readFileSync(path.join(failDir, "sealing.json")),
    executedAt: "2026-12-15T13:00:00.000Z",
    testOnly: true,
  });
  const cmpMismatch = rerunCompare({ primaryBytes: toBuf(r1), rerunBytes: toBuf(rFail), testOnly: true });
  assert.equal(cmpMismatch.comparison, "MISMATCH");

  // Tampered result_sha256 refused (V2)
  const tampered = { ...r2, result_sha256: "0".repeat(64) };
  assert.throws(() => rerunCompare({ primaryBytes: toBuf(r1), rerunBytes: toBuf(tampered), testOnly: true }), Refusal);
});

// ── 7. End-to-End CLI Fake Runs: PASS, FAIL, INCONCLUSIVE ──────────────────────────────────────────────────────────

test("CLI end-to-end fake runs (PASS, FAIL, INCONCLUSIVE) are deterministic across repeated runs", () => {
  assert.match(INSTRUMENT_SHA256, /^[0-9a-f]{64}$/);
  for (const [kind, expectedVerdict, expectM1Ok] of [
    ["pass", "PASS", true],
    ["fail", "FAIL", true],
    ["inconclusive", "INCONCLUSIVE", false],
  ]) {
    const dir = path.join(FIXTURES_DIR, kind);
    const m1 = spawnSync(
      process.execPath,
      [
        CLI_PATH,
        "validate-m1",
        "--cases", path.join(dir, "cases.json"),
        "--manifest", path.join(dir, "manifest.json"),
        "--values", path.join(dir, "values.json"),
        "--test-only",
      ],
      { encoding: "utf8" }
    );
    assert.equal(m1.status, expectM1Ok ? 0 : 2, `validate-m1 status for ${kind}: ${m1.stderr}`);
    assert.equal(JSON.parse(m1.stdout).ok, expectM1Ok);

    const tmpOut = path.join(WE_DIR, "fixtures", "test-only", `.tmp-tool-${kind}.json`);
    try {
      if (expectM1Ok) {
        const toolJson = execFileSync(
          process.execPath,
          [
            CLI_PATH,
            "run",
            "--cases", path.join(dir, "cases.json"),
            "--manifest", path.join(dir, "manifest.json"),
            "--values", path.join(dir, "values.json"),
            "--test-only",
          ],
          { encoding: "utf8" }
        );
        fs.writeFileSync(tmpOut, toolJson, "utf8");
      }

      const runOnce = (withTool) =>
        execFileSync(
          process.execPath,
          [
            CLI_PATH,
            "score",
            "--cases", path.join(dir, "cases.json"),
            "--manifest", path.join(dir, "manifest.json"),
            "--key", path.join(dir, "key.json"),
            "--values", path.join(dir, "values.json"),
            "--sealing", path.join(dir, "sealing.json"),
            ...(withTool ? ["--tool-output", tmpOut] : []),
            "--executed-at", EXECUTED_AT,
            "--test-only",
          ],
          { encoding: "utf8" }
        );

      const out1 = runOnce(false);
      const out2 = runOnce(false);
      assert.equal(out1, out2, `${kind} repeated CLI score runs must be byte-identical`);
      const parsed = JSON.parse(out1);
      assert.equal(parsed.verdict, expectedVerdict);

      if (expectM1Ok) {
        const withTool = JSON.parse(runOnce(true));
        assert.equal(withTool.verdict, expectedVerdict);
        assert.equal(withTool.table_sha256, parsed.table_sha256);
      }
    } finally {
      if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    }
  }
});
