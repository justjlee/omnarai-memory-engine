// Round 41 item VA — Vibe's own fault-case fixtures against PR #340 at c271dd9.
// All fixtures are TEST-ONLY, built in memory, run through the instrument's own exports.
import fs from "node:fs";
import {
  scoreRun, runTool, rerunCompare, validateValues, strictParseJSON,
  sha256, validateM1, canonicalJSON,
} from "./scripts/withdrawn-evidence.mjs";

const F = "research/open-work/withdrawn-evidence/fixtures/test-only";
import { myValues } from "./my-values.mjs";
const valuesBytes = Buffer.from(JSON.stringify(myValues, null, 2));
const EXEC = "2026-12-15T12:00:00.000Z";
const M_REF = { kind: "footprint_id", ref: "TEST-FP-M-001", commit: null };
const K_REF = { kind: "footprint_id", ref: "TEST-FP-K-001", commit: null };

const mkCase = (over = {}) => ({
  case_id: "c1", origin: "constructed", stratum: "multi_hop",
  constructed_author_family: "zhipu",
  constructed_commit: "0".repeat(40),
  claims: [
    { claim_id: "r_a", role: "root", pre_withdrawal_status: "confirmed", statement: "TEST root A" },
    { claim_id: "r_b", role: "root", pre_withdrawal_status: "confirmed", statement: "TEST root B" },
    { claim_id: "t_x", role: "target", pre_withdrawal_status: "confirmed", statement: "TEST target X" },
    { claim_id: "t_y", role: "target", pre_withdrawal_status: "confirmed", statement: "TEST target Y" },
  ],
  withdrawn: ["r_a"],
  manifest_evidence_refs: [M_REF],
  key_evidence_refs: [K_REF],
  excluded_at_m1: false, exclusion_reason: null,
  ...over,
});

const mkBundle = ({ cases, manifestCases, keyCases, sealingOver = {}, manifestOver = {}, keyOver = {} }) => {
  const casesObj = {
    schema: "withdrawn-evidence-cases/1", test_only: true, benchmark_id: "TEST-vibe-va",
    frozen_at: "2026-12-15T10:00:00.000Z", source_snapshot_cutoff: "TEST-ONLY",
    rubric_sha256: "7".repeat(64), cases,
  };
  const casesBytes = Buffer.from(JSON.stringify(casesObj, null, 2));
  const manifestObj = {
    schema: "withdrawn-evidence-manifest/1", test_only: true, benchmark_id: "TEST-vibe-va",
    cases_sha256: sha256(casesBytes), rubric_sha256: "7".repeat(64),
    author_family: "anthropic", sealed_at: "2026-12-15T10:05:00.000Z",
    blindness_attestation: "TEST-ONLY", cases: manifestCases, ...manifestOver,
  };
  const manifestBytes = Buffer.from(JSON.stringify(manifestObj, null, 2));
  const keyObj = {
    schema: "withdrawn-evidence-key/1", test_only: true, benchmark_id: "TEST-vibe-va",
    cases_sha256: sha256(casesBytes), rubric_sha256: "7".repeat(64),
    author_family: "openai", sealed_at: "2026-12-15T10:06:00.000Z",
    blindness_attestation: "TEST-ONLY", cases: keyCases, ...keyOver,
  };
  const keyBytes = Buffer.from(JSON.stringify(keyObj, null, 2));
  const sealingObj = {
    schema: "withdrawn-evidence-sealing/1", test_only: true, benchmark_id: "TEST-vibe-va",
    mode: "hash_committed",
    manifest_commit_sha256: sha256(manifestBytes), manifest_committed_at: "2026-12-15T10:07:00.000Z",
    key_commit_sha256: sha256(keyBytes), key_committed_at: "2026-12-15T10:08:00.000Z",
    revealed_at: "2026-12-15T10:10:00.000Z", ...sealingOver,
  };
  const sealingBytes = Buffer.from(JSON.stringify(sealingObj, null, 2));
  return { casesBytes, manifestBytes, keyBytes, valuesBytes, sealingBytes };
};

const score = (b, toolOutputBytes = null) =>
  scoreRun({ ...b, toolOutputBytes, executedAt: EXEC, testOnly: true });

const show = (name, fn) => {
  try {
    const r = fn();
    const v = r.verdict ?? r.comparison ?? (r.ok !== undefined ? `ok=${r.ok}` : "?");
    const reasons = (r.inconclusive_reasons || []).map((x) => x.code);
    const counts = r.counts ? JSON.stringify(r.counts) : "";
    console.log(`${name}: ${v} ${reasons.length ? "reasons=" + reasons.join(",") : ""} ${counts}`);
    return r;
  } catch (e) {
    console.log(`${name}: REFUSED exit2 (${String(e.message).slice(0, 120)})`);
    return null;
  }
};

// ---- VIBE-VA-F1: WE-CL14 (rev) — unresolvable incoming link excludes target and propagates along supports; absent node is DANGLING_EDGE.
const f1Manifest = [{
  case_id: "c1", roots: ["r_a", "r_b"],
  targets: {
    t_x: { support_sets: [[{ evidence: "r_a", record: M_REF }]], citation_only: [], unresolvable_links: [{ evidence: "r_b", record: null }] },
    t_y: { support_sets: [[{ evidence: "t_x", record: M_REF }]], citation_only: [], unresolvable_links: [] },
  },
}];
const f1Key = [{ case_id: "c1", evidence_refs_used: [K_REF], labels: { t_x: "RECHECK", t_y: "RECHECK" } }];
const f1 = mkBundle({ cases: [mkCase()], manifestCases: f1Manifest, keyCases: f1Key });
const r1 = show("VIBE-VA-F1 WE-CL14 propagation (expect INCONCLUSIVE, x+y excluded, scored=0)", () => score(f1));
if (r1) {
  const rows = Object.fromEntries(r1.per_pair_table.map((r) => [r.claim_id, r.status + "/" + r.outcome]));
  console.log("  rows:", JSON.stringify(rows), "excluded_pairs=", r1.counts.excluded_pairs, "total=", r1.counts.total_target_pairs);
}
const f1bManifest = [{
  case_id: "c1", roots: ["r_a", "r_b"],
  targets: {
    t_x: { support_sets: [[{ evidence: "ghost_node", record: M_REF }]], citation_only: [], unresolvable_links: [] },
    t_y: { support_sets: [[{ evidence: "t_x", record: M_REF }]], citation_only: [], unresolvable_links: [] },
  },
}];
const f1b = mkBundle({ cases: [mkCase()], manifestCases: f1bManifest, keyCases: f1Key });
show("VIBE-VA-F1b absent node (expect INCONCLUSIVE DANGLING_EDGE)", () => score(f1b));

// ---- VIBE-VA-F2: WE-CL15/WE-CL16 — M1-excluded case omitted from key+tool, counted; label for it -> INCONCLUSIVE; overlap -> INCONCLUSIVE.
const incCase = mkCase({ case_id: "c1" });
const excCase = mkCase({ case_id: "c2", excluded_at_m1: true, exclusion_reason: "no_disjoint_evidence_records",
  claims: [
    { claim_id: "r_c", role: "root", pre_withdrawal_status: "confirmed", statement: "T" },
    { claim_id: "t_z", role: "target", pre_withdrawal_status: "confirmed", statement: "T" },
  ], withdrawn: [],
  manifest_evidence_refs: [], key_evidence_refs: [] });
const f2Manifest = [
  { case_id: "c1", roots: ["r_a", "r_b"], targets: {
    t_x: { support_sets: [[{ evidence: "r_b", record: M_REF }]], citation_only: [], unresolvable_links: [] },
    t_y: { support_sets: [[{ evidence: "r_b", record: M_REF }]], citation_only: [], unresolvable_links: [] } } },
];
const f2Key = [{ case_id: "c1", evidence_refs_used: [K_REF], labels: { t_x: "KEEP", t_y: "KEEP" } }];
const f2 = mkBundle({ cases: [incCase, excCase], manifestCases: f2Manifest, keyCases: f2Key });
const r2 = show("VIBE-VA-F2a M1-excluded case omitted from key+tool (expect PASS, excluded_pairs=1,total=3)", () => score(f2));
if (r2) console.log("  counts:", JSON.stringify(r2.counts));
const f2b = mkBundle({ cases: [incCase, excCase], manifestCases: f2Manifest,
  keyCases: [...f2Key, { case_id: "c2", evidence_refs_used: [K_REF], labels: { t_z: "KEEP" } }] });
show("VIBE-VA-F2b key labels M1-excluded case (expect INCONCLUSIVE KEY_LABELED_EXCLUDED_CASE)", () => score(f2b));
const f2c = mkBundle({ cases: [mkCase({ manifest_evidence_refs: [M_REF], key_evidence_refs: [M_REF] })],
  manifestCases: f2Manifest, keyCases: f2Key });
show("VIBE-VA-F2c manifest/key evidence overlap on included case (expect INCONCLUSIVE EVIDENCE_DISJOINTNESS_VIOLATION)", () => score(f2c));
// WE-CL14-excluded pair labelled by key, omitted by tool: allowed (key labels every non-scored pair)
const f2d = mkBundle({ cases: [mkCase()], manifestCases: f1Manifest,
  keyCases: [{ case_id: "c1", evidence_refs_used: [K_REF], labels: { t_x: "KEEP", t_y: "KEEP" } }] });
const r2d = show("VIBE-VA-F2d WE-CL14-excluded pairs labelled by key (expect INCONCLUSIVE only via ZERO_SCORED_PAIRS)", () => score(f2d));
if (r2d) console.log("  reasons:", r2d.inconclusive_reasons.map((x) => x.code).join(","));

// ---- VIBE-VA-F3: WE-CL9/WE-CL16 label rules.
const f3Manifest = [{ case_id: "c1", roots: ["r_a", "r_b"], targets: {
  t_x: { support_sets: [[{ evidence: "r_b", record: M_REF }]], citation_only: [], unresolvable_links: [] },
  t_y: { support_sets: [], citation_only: [], unresolvable_links: [] }, // unscored (no intact pre-withdrawal support)
} }];
const f3KeyBoth = [{ case_id: "c1", evidence_refs_used: [K_REF], labels: { t_x: "KEEP", t_y: "KEEP" } }];
const f3 = mkBundle({ cases: [mkCase()], manifestCases: f3Manifest, keyCases: f3KeyBoth });
const tool3 = { schema: "withdrawn-evidence-tool-output/1", instrument_version: "withdrawn-evidence/0.1",
  instrument_sha256: sha256(fs.readFileSync("scripts/withdrawn-evidence.mjs")), test_only: true,
  benchmark_id: "TEST-vibe-va", cases_sha256: sha256(f3.casesBytes), manifest_sha256: sha256(f3.manifestBytes),
  cases: [{ case_id: "c1", labels: { t_x: "KEEP" }, diagnostics: {}, omitted_targets: [{ claim_id: "t_y", reason: "unscored_not_previously_supported", detail: "x" }] }] };
const tool3Bytes = Buffer.from(JSON.stringify(tool3, null, 2));
show("VIBE-VA-F3a key labels non-scored pair, tool omits it (expect PASS)", () => score(f3, tool3Bytes));
const f3b = mkBundle({ cases: [mkCase()], manifestCases: f3Manifest,
  keyCases: [{ case_id: "c1", evidence_refs_used: [K_REF], labels: { t_x: "KEEP" } }] });
show("VIBE-VA-F3b key omits non-scored pair (expect INCONCLUSIVE KEY_MISSING_TARGET_LABEL, WE-CL16)", () => score(f3b, tool3Bytes));
const toolBad = JSON.parse(JSON.stringify(tool3)); toolBad.cases[0].labels.t_y = "KEEP";
show("VIBE-VA-F3c tool labels non-scored pair (expect INCONCLUSIVE TOOL_LABELED_NON_SCORED_PAIR)", () => score(f3, Buffer.from(JSON.stringify(toolBad, null, 2))));

// ---- VIBE-VA-F4: WE-CL8 graph rules.
const cycManifest = [{ case_id: "c1", roots: ["r_a"], targets: {
  t_x: { support_sets: [[{ evidence: "t_y", record: M_REF }]], citation_only: [], unresolvable_links: [] },
  t_y: { support_sets: [[{ evidence: "t_x", record: M_REF }]], citation_only: [], unresolvable_links: [] },
} }];
const cycKey = [{ case_id: "c1", evidence_refs_used: [K_REF], labels: { t_x: "KEEP", t_y: "KEEP" } }];
show("VIBE-VA-F4a supports cycle (expect INCONCLUSIVE SUPPORTS_CYCLE)", () => score(mkBundle({ cases: [mkCase({ withdrawn: [] })], manifestCases: cycManifest, keyCases: cycKey })));
const citManifest = [{ case_id: "c1", roots: ["r_a"], targets: {
  t_x: { support_sets: [[{ evidence: "r_a", record: M_REF }]], citation_only: [{ evidence: "t_y", record: M_REF }], unresolvable_links: [] },
  t_y: { support_sets: [[{ evidence: "r_a", record: M_REF }]], citation_only: [{ evidence: "t_x", record: M_REF }], unresolvable_links: [] },
} }];
show("VIBE-VA-F4b citation_only cycle permitted (expect PASS)", () => score(mkBundle({ cases: [mkCase({ withdrawn: [] })], manifestCases: citManifest, keyCases: cycKey })));

// ---- VIBE-VA-F5: WE-CL13 rerun-compare.
const passB = {
  casesBytes: fs.readFileSync(`${F}/pass/cases.json`), manifestBytes: fs.readFileSync(`${F}/pass/manifest.json`),
  keyBytes: fs.readFileSync(`${F}/pass/key.json`), valuesBytes: fs.readFileSync(`${F}/pass/values.json`),
  sealingBytes: fs.readFileSync(`${F}/pass/sealing.json`),
};
const r5a = scoreRun({ ...passB, executedAt: EXEC, testOnly: true });
const r5b = scoreRun({ ...passB, executedAt: "2026-12-15T12:30:00.000Z", testOnly: true });
const cmp = rerunCompare({ primaryBytes: Buffer.from(JSON.stringify(r5a)), rerunBytes: Buffer.from(JSON.stringify(r5b)), testOnly: true });
console.log("VIBE-VA-F5a rerun-compare identical pins, different executed_at:", cmp.comparison, "(expect MATCH)");
const tampered2 = JSON.parse(JSON.stringify(r5a));
tampered2.per_pair_table[0].outcome = "false_recheck";
tampered2.table_sha256 = sha256(canonicalJSON(tampered2.per_pair_table));
tampered2.result_sha256 = sha256(canonicalJSON((({ result_sha256, ...rest }) => rest)(tampered2)));
const cmp2 = (() => { try { return rerunCompare({ primaryBytes: Buffer.from(JSON.stringify(r5a)), rerunBytes: Buffer.from(JSON.stringify(tampered2)), testOnly: true }); } catch (e) { return { comparison: "REFUSED: " + e.message.slice(0, 80) }; } })();
console.log("VIBE-VA-F5b rerun-compare altered row (expect MISMATCH):", cmp2.comparison);

// ---- VIBE-VA-F6/F7/F8: my own fault probes.
// F6: all-null values template refused (V7, no defaults) even on the test path.
const tpl = fs.readFileSync("research/open-work/withdrawn-evidence/values-template.json");
show("VIBE-VA-F6 values-template (all null) refused (expect REFUSED V7)", () => validateValues(tpl, { testOnly: true }));
// F7: duplicate key via unicode escape refused (V8).
const dup = strictParseJSON(Buffer.from('{"a":1,"\\u0061":2}', "utf8"), "probe");
console.log("VIBE-VA-F7 duplicate key via \\u escape:", dup.ok ? "PARSED (FAULT)" : "refused " + dup.code, "(expect DUPLICATE_KEY)");
// F8: runTool ignores stratum/policy violations that validateM1 refuses (by-design?) — probe both.
const hiStratumValues = JSON.parse(valuesBytes.toString("utf8"));
hiStratumValues.min_stratum_counts = { multi_hop: 99, independent_support: 0, citation_only: 0 };
const hvBytes = Buffer.from(JSON.stringify(hiStratumValues, null, 2));
const m1 = validateM1({ casesBytes: f3.casesBytes, manifestBytes: f3.manifestBytes, valuesBytes: hvBytes, testOnly: true });
console.log("VIBE-VA-F8a validateM1 with impossible stratum min: ok =", m1.ok, m1.errors?.[0]?.slice(0, 60));
show("VIBE-VA-F8b runTool with same impossible stratum min (does the tool path ignore it?)", () => runTool({ casesBytes: f3.casesBytes, manifestBytes: f3.manifestBytes, valuesBytes: hvBytes, testOnly: true }));
// F9: score does not check executed_at against m2_run_deadline (WE-CL12 deadlines are engine/curator side) — probe.
const lateExec = scoreRun({ ...passB, executedAt: "2027-01-01T00:00:00.000Z", testOnly: true });
console.log("VIBE-VA-F9 executed_at after m2_run_deadline: verdict =", lateExec.verdict, "(deadline not enforced by scorer; timing reported only)");
