// TEST-ONLY fixtures for the design-uptake-001 scorer. Placeholder ids only (lessons L1.., drafts D0..): no real lesson,
// draft or curator value. Every number here (N, thresholds, floor, times) is a test placeholder, never a suggestion.
// Omnarai (Grok Bot), xAI, round 43 item 2A, curator-prompted; initiated by xz.
//   node scripts/fixtures/design-uptake-001/build.mjs                 writes cases.bundle.json here (committed; the tests
//                                                                     rebuild it and require it byte-identical)
//   node scripts/fixtures/design-uptake-001/build.mjs --bundle <file>  writes the bundle elsewhere
//   node scripts/fixtures/design-uptake-001/build.mjs --out <dir>      writes one folder per case (the CLI's five input
//                                                                     files and expected.json), from the committed bundle
import fs from "node:fs"; import path from "node:path"; import { createHash } from "node:crypto"; import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const J = (v) => `${JSON.stringify(v, null, 1)}\n`;
const sha = (s) => createHash("sha256").update(s).digest("hex");
const NA = "NOT APPLICABLE", AB = "ABSENT", ENC = "EMBODIED NOT CITED", EAC = "EMBODIED AND CITED";

const lessonsDoc = (K) => ({ schema: "design-uptake-001-lessons/0.1", test_only: true, lessons: Array.from({ length: K }, (_, i) => ({ id: `L${i + 1}`, source: `SRC-${i + 1} (TEST-ONLY placeholder source)`, precondition: `TEST-ONLY placeholder precondition ${i + 1}`, signature: `TEST-ONLY placeholder signature ${i + 1}` })) });
// Round 47 item 2A (decision 3, README Q9 (b)): each entry pins the draft's revision and content_sha256 (TEST-ONLY
// placeholder hashes of placeholder bytes), and each checker's labels file gives the hash of each draft it fetched.
const draftHash = (d) => sha(`TEST-ONLY placeholder bytes of draft ${d}`);
// D0 first filed before the freeze act and D4 after the bound: ineligible. D2 and D3 share a registration time (id tiebreak).
const DRAFTS = {
  schema: "design-uptake-001-drafts/0.1", test_only: true, revision: "TEST-REV-1", cutoff: "2027-02-01T00:00:00Z", fetch: "whole",
  drafts: [
    { id: "D3", registered_at: "2027-01-12T00:00:00Z", first_filed_at: "2027-01-11T00:00:00Z", revision: "TEST-D3-REV-1", content_sha256: draftHash("D3") },
    { id: "D0", registered_at: "2027-01-02T00:00:00Z", first_filed_at: "2026-12-30T00:00:00Z", revision: "TEST-D0-REV-1", content_sha256: draftHash("D0") },
    { id: "D2", registered_at: "2027-01-12T00:00:00Z", first_filed_at: "2027-01-10T00:00:00Z", revision: "TEST-D2-REV-1", content_sha256: draftHash("D2") },
    { id: "D1", registered_at: "2027-01-05T00:00:00Z", first_filed_at: "2027-01-04T00:00:00Z", revision: "TEST-D1-REV-1", content_sha256: draftHash("D1") },
    { id: "D4", registered_at: "2027-01-25T00:00:00Z", first_filed_at: "2027-01-21T00:00:00Z", revision: "TEST-D4-REV-1", content_sha256: draftHash("D4") },
  ],
};
const valuesDoc = (lessonsText, over = {}) => ({
  schema: "design-uptake-001-values/0.1", test_only: true, decided_at: "2027-01-01T00:00:00Z", N: 2,
  embodied_threshold: 0.5, cited_threshold: 0.5, agreement_floor: 0.8, agreement_below_floor_rule: "a",
  designer_family: "TEST-DESIGNER-FAMILY", list_maker_family: "TEST-LIST-MAKER-FAMILY",
  m1_freeze_act_at: "2027-01-01T12:00:00Z", m2_bound_at: "2027-01-20T00:00:00Z", lessons_sha256: sha(lessonsText),
  pinned_list: { revision: "TEST-REV-1", cutoff: "2027-02-01T00:00:00Z" }, barred_families: ["TEST-BARRED-FAMILY"], ...over,
});
// grid: {L1: [label for each draft in order]}; drafts: {D1: "whole"|"failed"}
const labelsDoc = (who, lessonsText, drafts, grid, over = {}) => {
  const ids = Object.keys(drafts);
  return { schema: "design-uptake-001-labels/0.1", test_only: true, checker: `CHECKER-${who}`, family: `TEST-FAMILY-${who}`, labelled_at: "2027-01-25T00:00:00Z", lessons_sha256: sha(lessonsText), lessons_list_fetch: "whole", drafts, content_sha256: Object.fromEntries(ids.map((d) => [d, drafts[d] === "whole" ? draftHash(d) : null])), labels: Object.fromEntries(Object.entries(grid).map(([l, row]) => [l, Object.fromEntries(ids.map((d, i) => [d, row[i]]))])), ...over };
};
const W2 = { D1: "whole", D2: "whole" };
const cases = [];
// c(name, sentence, expected, {K, values, drafts, A, B} builders)
function c(name, sentence, expected, { K = 3, values = {}, drafts = DRAFTS, a, b = a, raw = null }) {
  const lt = J(lessonsDoc(K));
  const files = { "lessons.json": lt, "drafts.json": J(drafts), "values.json": J(valuesDoc(lt, values)), "labels-A.json": J(a("A", lt)), "labels-B.json": J(b("B", lt)) };
  if (raw) raw(files);
  cases.push({ name, files, expected: { case: name, sentence, ...expected } });
}
const g = (drafts, grid, over) => (who, lt) => labelsDoc(who, lt, drafts, grid, over);
const PASS_GRID = { L1: [EAC, EAC], L2: [ENC, EAC], L3: [NA, NA] };

// ── one per ending ──
c("pass", "DU-CL10: both pooled shares meet the thresholds", { exit: 0, answer: "PASS", decided_by: ["DU-CL10"] }, { a: g(W2, PASS_GRID) });
c("fail-embodied-share", "DU-CL10: embodied share 1/4 is below the embodied threshold", { exit: 0, answer: "FAIL", decided_by: ["DU-CL10"] }, { a: g(W2, { L1: [AB, AB], L2: [AB, EAC], L3: [NA, NA] }) });
c("fail-cited-share", "DU-CL10: an EMBODIED NOT CITED pair counts as embodied, never cited; cited share 1/4", { exit: 0, answer: "FAIL", decided_by: ["DU-CL10"] }, { a: g(W2, { L1: [ENC, ENC], L2: [ENC, EAC], L3: [NA, NA] }) });
c("fail-zero-embodied", "DU-CL8: applicable pairs, zero embodied: embodied share 0, cited gate failed", { exit: 0, answer: "FAIL", decided_by: ["DU-CL8", "DU-CL10"] }, { a: g(W2, { L1: [AB, AB], L2: [AB, AB], L3: [NA, NA] }) });
c("pass-at-threshold", "DU-CL10: a share equal to its threshold meets it (2/4 and 1/2 at 0.5)", { exit: 0, answer: "PASS", decided_by: ["DU-CL10"] }, { a: g(W2, { L1: [EAC, AB], L2: [ENC, AB], L3: [NA, NA] }) });
c("pass-stray-citation-note", "DU-CL4, DU-CL14: a wrong citation is EMBODIED NOT CITED, the stray citation a note credited to no lesson", { exit: 0, answer: "PASS", decided_by: ["DU-CL10"], notes: 2 }, { a: g(W2, PASS_GRID, { notes: [{ lesson: "L2", draft: "D1", stray_citation: "TEST-ONLY: names SRC-9, not SRC-2" }] }) });
c("agreement-at-floor-scored", "DU-CL13, DU-CL18: 8/10 equals the floor 0.8, not below it: scored", { exit: 0, answer: "FAIL", decided_by: ["DU-CL10"], agreement: "8/10" }, {
  K: 5, a: g(W2, { L1: [EAC, EAC], L2: [AB, AB], L3: [AB, AB], L4: [EAC, AB], L5: [NA, ENC] }), b: g(W2, { L1: [EAC, EAC], L2: [AB, AB], L3: [AB, AB], L4: [EAC, EAC], L5: [NA, NA] }) });
// DU-CL18's own worked figures (K=10, N=3, floor 0.80, 26/30 = 0.867, scored), on placeholder labels
{
  const W3 = { D1: "whole", D2: "whole", D3: "whole" };
  const A = {}, B = {};
  for (let i = 1; i <= 10; i++) { A[`L${i}`] = [EAC, EAC, i <= 2 ? NA : EAC]; B[`L${i}`] = [EAC, EAC, i <= 2 ? NA : EAC]; }
  for (const i of [3, 4]) B[`L${i}`] = [EAC, EAC, AB];
  B.L5 = [ENC, EAC, EAC]; B.L6 = [EAC, AB, EAC];
  c("du-cl18-worked-figures", "DU-CL18: denominator all K x N = 30 pairs; 26/30 = 0.867 >= 0.80: scored", { exit: 0, answer: "PASS", decided_by: ["DU-CL10"], agreement: "26/30" }, { K: 10, values: { N: 3 }, a: g(W3, A), b: g(W3, B) });
}
// ── one per INCONCLUSIVE cause ──
c("inconclusive-fetch-draft", "DU-CL4: a draft in the scored set not fetched whole", { exit: 0, answer: "INCONCLUSIVE", causes: ["fetch failure"] }, { a: g({ D1: "whole", D2: "failed" }, { L1: [EAC, null], L2: [EAC, null], L3: [NA, null] }), b: g(W2, PASS_GRID) });
c("inconclusive-fetch-lessons", "DU-CL4: the frozen list not fetched whole", { exit: 0, answer: "INCONCLUSIVE", causes: ["fetch failure"] }, { a: g(W2, PASS_GRID), b: g(W2, { L1: [null, null], L2: [null, null], L3: [null, null] }, { lessons_list_fetch: "failed" }) });
c("inconclusive-fetch-complete-list", "DU-CL21: the complete list cannot be fetched", { exit: 0, answer: "INCONCLUSIVE", causes: ["fetch failure"] }, { drafts: { ...DRAFTS, fetch: "failed", drafts: [] }, a: g(W2, PASS_GRID) });
c("inconclusive-completeness-missing", "DU-CL15, DU-CL21: an eligible draft (D2) missing from both fetched sets", { exit: 0, answer: "INCONCLUSIVE", causes: ["completeness miss"] }, { a: g({ D1: "whole", D3: "whole" }, PASS_GRID) });
c("inconclusive-completeness-extra-ineligible", "DU-CL21: an extra, ineligible draft (D0) in both fetched sets", { exit: 0, answer: "INCONCLUSIVE", causes: ["completeness miss"] }, { a: g({ D0: "whole", D1: "whole", D2: "whole" }, { L1: [EAC, EAC, EAC], L2: [ENC, ENC, EAC], L3: [NA, NA, NA] }) });
c("inconclusive-checker-sets-differ", "DU-CL21: the two checkers' fetched sets differ", { exit: 0, answer: "INCONCLUSIVE", causes: ["completeness miss"] }, { a: g(W2, PASS_GRID), b: g({ D1: "whole", D3: "whole" }, PASS_GRID) });
c("inconclusive-agreement-below-floor", "DU-CL13: 4/6 below the floor 0.8; DU-CL19: the follow-up is the curator value V1", { exit: 0, answer: "INCONCLUSIVE", causes: ["agreement below floor"] }, { a: g(W2, PASS_GRID), b: g(W2, { L1: [EAC, ENC], L2: [ENC, ENC], L3: [NA, NA] }) });
c("inconclusive-zero-applicable", "DU-CL4: no (lesson, draft) pair is applicable", { exit: 0, answer: "INCONCLUSIVE", causes: ["zero credited applicable pairs"] }, { a: g(W2, { L1: [NA, NA], L2: [NA, NA], L3: [NA, NA] }) });
c("inconclusive-zero-credited-applicable", "DU-CL17, DU-CL19: the only applicable pair is disputed, so zero credited applicable pairs (5/6 >= floor)", { exit: 0, answer: "INCONCLUSIVE", causes: ["zero credited applicable pairs"] }, { a: g(W2, { L1: [EAC, NA], L2: [NA, NA], L3: [NA, NA] }), b: g(W2, { L1: [AB, NA], L2: [NA, NA], L3: [NA, NA] }) });
c("inconclusive-two-causes", "DU-CL19 names different follow-ups for agreement below floor and zero credited applicable pairs; README Q1 (c), decision 3: both follow-ups, in DU-CL19's order", { exit: 0, answer: "INCONCLUSIVE", causes: ["agreement below floor", "zero credited applicable pairs"], follow_up_both: true }, { a: g(W2, { L1: [EAC, EAC], L2: [NA, NA], L3: [NA, NA] }), b: g(W2, { L1: [AB, AB], L2: [NA, NA], L3: [NA, NA] }) });
c("inconclusive-precedes-fail", "DU-CL8, DU-CL17: zero embodied would be FAIL, but a fetch failure holds: INCONCLUSIVE", { exit: 0, answer: "INCONCLUSIVE", causes: ["fetch failure"] }, { a: g({ D1: "whole", D2: "failed" }, { L1: [AB, null], L2: [AB, null], L3: [NA, null] }), b: g(W2, { L1: [AB, AB], L2: [AB, AB], L3: [NA, NA] }) });
// ── not enough eligible drafts ──
c("no-answer-under-n", "milestone 2 text and sentence (1): 3 eligible drafts, N = 4: nothing scored", { exit: 3, answer: "NO ANSWER" }, { values: { N: 4 }, a: g(W2, PASS_GRID) });
// ── malformed or refused (exit 2) ──
const bad = (name, sentence, refusal, opts) => c(name, sentence, { exit: 2, refusal }, { a: g(W2, PASS_GRID), ...opts });
bad("refuse-duplicate-key-raw", "V8: a duplicate key in the raw JSON", 'duplicate key "L1"', { raw: (f) => { f["labels-A.json"] = f["labels-A.json"].replace('"labels": {', '"labels": {\n  "L1": {"D1": "ABSENT", "D2": "ABSENT"},'); } });
bad("refuse-duplicate-key-values", "V8: a duplicate curator value", 'duplicate key "N"', { raw: (f) => { f["values.json"] = f["values.json"].replace('"N": 2,', '"N": 2,\n "N": 3,'); } });
bad("refuse-unknown-label", "DU-CL18: the 4-state label set", "unknown label", { a: g(W2, { ...PASS_GRID, L2: [ENC, "EMBODIED"] }) });
bad("refuse-missing-pair", "README Q2: a missing pair inside a checker's own set", "missing pair (L2, D2)", { a: g(W2, PASS_GRID), raw: (f) => { const o = JSON.parse(f["labels-A.json"]); delete o.labels.L2.D2; f["labels-A.json"] = J(o); } });
bad("refuse-extra-pair-lesson", "an extra pair: a lesson not in the frozen list", "extra pair: lesson L9", { raw: (f) => { const o = JSON.parse(f["labels-A.json"]); o.labels.L9 = { D1: AB, D2: AB }; f["labels-A.json"] = J(o); } });
bad("refuse-extra-pair-draft", "an extra pair: a draft outside the checker's own fetched set", "extra pair: draft D3", { raw: (f) => { const o = JSON.parse(f["labels-A.json"]); o.labels.L1.D3 = AB; f["labels-A.json"] = J(o); } });
bad("refuse-null-curator-value", "V7: a null curator value", "curator values not set (no default; V7): agreement_floor", { values: { agreement_floor: null } });
bad("refuse-missing-curator-value", "V7: a missing curator value", "curator values not set (no default; V7): N", { raw: (f) => { const o = JSON.parse(f["values.json"]); delete o.N; f["values.json"] = J(o); } });
bad("refuse-supplied-counter", "V2/V8: a supplied share is never read: unknown key refused", 'unknown key "agreement_share"', { a: g(W2, PASS_GRID, { agreement_share: 1 }) });
bad("refuse-wrong-list", "V1: a checker scored a list other than the frozen list", "scored a list other than the frozen list", { a: g(W2, PASS_GRID, { lessons_sha256: "0".repeat(64) }) });
bad("refuse-pinned-revision", "V1, DU-CL15: the complete list at another revision", "pinned revision and cutoff", { drafts: { ...DRAFTS, revision: "TEST-REV-2" } });
bad("refuse-same-family", "DU-CL13: two checkers from distinct families", "distinct families", { a: g(W2, PASS_GRID, { family: "TEST-FAMILY-X" }), b: g(W2, PASS_GRID, { family: "test-family-x" }) });
bad("refuse-designer-family", "DU-CL13: no checker of the designer's family", "designer's family", { a: g(W2, PASS_GRID, { family: "TEST-DESIGNER-FAMILY" }), b: g(W2, PASS_GRID) });
bad("refuse-list-maker-family", "DU-CL13: no checker of the list-maker's family", "list-maker's family", { a: g(W2, PASS_GRID), b: g(W2, PASS_GRID, { family: "TEST-LIST-MAKER-FAMILY" }) });
bad("refuse-labelled-before-values", "V5: labels made before the values were decided", "before the values were decided", { a: g(W2, PASS_GRID, { labelled_at: "2026-12-31T00:00:00Z" }) });
bad("refuse-trailing-content", "V8: nothing after the JSON value", "trailing content", { raw: (f) => { f["drafts.json"] += "{}\n"; } });

const bundle = Object.fromEntries(cases.map((k) => [k.name, { expected: k.expected, files: k.files }]));
/** One folder per case from a bundle (the CLI's five input files and expected.json); returns the case names in order. */
export function materialize(b, dir) {
  for (const [name, k] of Object.entries(b)) {
    const d = path.join(dir, name); fs.mkdirSync(d, { recursive: true });
    for (const [f, t] of Object.entries(k.files)) fs.writeFileSync(path.join(d, f), t);
    fs.writeFileSync(path.join(d, "expected.json"), J(k.expected));
  }
  return Object.keys(b);
}
export const BUNDLE_PATH = path.join(HERE, "cases.bundle.json");
export const buildBundleText = () => J(bundle);
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [opt, arg] = process.argv.slice(2);
  if (opt === "--out") {
    const names = materialize(JSON.parse(fs.readFileSync(BUNDLE_PATH, "utf8")), path.resolve(arg));
    console.log(`${names.length} TEST-ONLY case folders written to ${arg}`);
  } else {
    const out = opt === "--bundle" ? path.resolve(arg) : BUNDLE_PATH;
    fs.writeFileSync(out, buildBundleText());
    console.log(`${cases.length} TEST-ONLY cases written to ${path.relative(process.cwd(), out)}`);
  }
}
