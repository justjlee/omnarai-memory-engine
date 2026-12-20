#!/usr/bin/env node
// Withdrawn evidence, milestone 1: checks on the frozen case package (round 49 item 8A, check list (e)).
// Claude Duet (Anthropic, Claude), curator-prompted; initiated by xz. $0, no network. Run from the repository root:
//   node research/open-work/withdrawn-evidence/m1/scripts/check-cases.mjs
// Exit 0 only if every check passes. It reads files and git objects; it writes nothing.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { validate } from "../../../../../scripts/lib/json-schema-lite.mjs";
import { strictParseJSON, checkTestOnlyIsolation, validateValues, sha256 } from "../../../../../scripts/withdrawn-evidence.mjs";

const D = "research/open-work/withdrawn-evidence";
const M1 = `${D}/m1`;
let failed = 0;
const row = (ok, name, detail = "") => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  " + detail : ""}`); };

const casesBytes = fs.readFileSync(`${M1}/cases.json`);
const schema = JSON.parse(fs.readFileSync(`${D}/schemas/case.schema.json`, "utf8"));
console.log(`cases.json sha256 ${sha256(casesBytes)} (${casesBytes.length} bytes)`);

// 1. Strict parse: one JSON value, no duplicate keys at any depth (the instrument's own parser, V8).
const parsed = strictParseJSON(casesBytes, "cases");
row(parsed.ok === true, "strict parse (one value, no duplicate keys; the instrument's strictParseJSON)", parsed.ok ? "" : `${parsed.code}: ${parsed.message}`);
if (!parsed.ok) process.exit(1);
const cases = parsed.value;

// 2. Schema: schemas/case.schema.json with scripts/lib/json-schema-lite.mjs.
const errs = validate(schema, cases);
row(errs.length === 0, "schema case.schema.json (json-schema-lite)", errs.slice(0, 5).join("; "));

// 3. Real path: test_only false and no TEST-ONLY refs or zero commits (the instrument's V4 check).
row(cases.test_only === false, "test_only is false");
try { checkTestOnlyIsolation(cases, "cases", false); row(true, "V4 real-path isolation (checkTestOnlyIsolation)"); }
catch (e) { row(false, "V4 real-path isolation", e.message); }

// 4. rubric_sha256 is the sha256 of rubric.md.
const rubricSha = sha256(fs.readFileSync(`${M1}/rubric.md`));
row(cases.rubric_sha256 === rubricSha, "rubric_sha256 = sha256(rubric.md)", rubricSha);

// 5. Unique ids; every withdrawn id is a claim of its case; roots and targets as declared.
const ids = cases.cases.map((c) => c.case_id);
row(new Set(ids).size === ids.length, "case_id unique");
for (const c of cases.cases) {
  const cl = c.claims.map((x) => x.claim_id);
  row(new Set(cl).size === cl.length, `${c.case_id}: claim_id unique`);
  row(c.withdrawn.length > 0 && c.withdrawn.every((w) => cl.includes(w)) && new Set(c.withdrawn).size === c.withdrawn.length, `${c.case_id}: withdrawn ids exist, no repeats`);
}

// 6. Disjoint, non-empty evidence sets on every case (WE-CL15), and every ref pinned and present at its commit.
const gitHas = (commit, file) => { try { execFileSync("git", ["cat-file", "-e", `${commit}:${file}`], { stdio: "ignore" }); return true; } catch { return false; } };
const key = (r) => `${r.kind}\u0000${r.ref}`;
for (const c of cases.cases) {
  const m = c.manifest_evidence_refs.map(key), k = c.key_evidence_refs.map(key);
  const overlap = m.filter((x) => k.includes(x));
  row(m.length > 0 && k.length > 0 && overlap.length === 0, `${c.case_id}: manifest and key refs non-empty and disjoint`, `manifest ${m.length}, key ${k.length}, overlap ${overlap.length}`);
  for (const r of [...c.manifest_evidence_refs, ...c.key_evidence_refs]) {
    const pinned = typeof r.commit === "string" && /^[0-9a-f]{40}$/.test(r.commit);
    row(pinned && gitHas(r.commit, r.ref), `${c.case_id}: ${r.kind} ${r.ref} present at ${String(r.commit).slice(0, 7)}`);
  }
  if (c.origin === "constructed") row(/^[0-9a-f]{40}$/.test(c.constructed_commit) && c.constructed_author_family === "anthropic", `${c.case_id}: constructed_commit pinned, author family named`);
  row(c.excluded_at_m1 === false && c.exclusion_reason === null, `${c.case_id}: included at M1`);
}

// 7. Snapshot pin: the committed claims.json bytes.
const snapSha = sha256(fs.readFileSync(`${M1}/source/claims.json`));
row(snapSha === "646029dd3eb7212736925c1d51aeb8961720f7fc30937b391de0848afae52921", "source/claims.json sha256", snapSha);

// 8. No labels, support-set markup or outcome words in the case package (cases.json and the constructed records).
const banned = /\b(RECHECK|KEEP|support[_ -]?sets?|citation[_ -]only|sufficient|unresolvable|intact|previously supported|expected[_ ]label)\b/i;
const pkgFiles = [`${M1}/cases.json`, ...fs.readdirSync(`${M1}/constructed`).flatMap((d) => [`${M1}/constructed/${d}/record-1.md`, `${M1}/constructed/${d}/record-2.md`])];
for (const f of pkgFiles) {
  const text = fs.readFileSync(f, "utf8").replace(/"stratum": "(citation_only|independent_support|multi_hop|mixed)"/g, "");
  const hit = text.match(banned);
  row(!hit, `no label or markup words in ${f.slice(M1.length + 1)}`, hit ? `found "${hit[0]}"` : "");
}

// 9. Counts per kind and per origin, and the constructed share, against the curator's values (decision 5).
const { values, values_sha256 } = validateValues(fs.readFileSync(`${D}/values-m1-2026-12-20.json`), { testOnly: false });
row(values_sha256 === "08477abead49e3bd25b8e87383cb63e50e2918b6912e27efc34350880d9a9730", "values file accepted by validateValues, sha256 08477abe...9730");
const included = cases.cases.filter((c) => !c.excluded_at_m1);
const byKind = { multi_hop: 0, independent_support: 0, citation_only: 0, mixed: 0 };
const byKindOrigin = {};
for (const c of included) { byKind[c.stratum]++; byKindOrigin[`${c.stratum}/${c.origin}`] = (byKindOrigin[`${c.stratum}/${c.origin}`] || 0) + 1; }
const nCon = cases.cases.filter((c) => c.origin === "constructed").length, nPub = cases.cases.length - nCon;
const share = nCon / cases.cases.length;
const pairs = (c) => c.claims.filter((x) => x.role === "target" && !c.withdrawn.includes(x.claim_id)).length;
const pubPairs = cases.cases.filter((c) => c.origin === "public_record").reduce((a, c) => a + pairs(c), 0);
const conPairs = cases.cases.filter((c) => c.origin === "constructed").reduce((a, c) => a + pairs(c), 0);
console.log(`counts: cases ${cases.cases.length} (public_record ${nPub}, constructed ${nCon}); included ${included.length}`);
console.log(`counts per kind (included): ${JSON.stringify(byKind)}`);
console.log(`counts per kind/origin: ${JSON.stringify(byKindOrigin)}`);
console.log(`constructed share ${nCon}/${cases.cases.length} = ${share.toFixed(4)} (curator max ${values.case_source_policy.max_constructed_share})`);
console.log(`target pairs (non-withdrawn targets): public ${pubPairs}, constructed ${conPairs}, total ${pubPairs + conPairs}`);
row(share <= values.case_source_policy.max_constructed_share + 1e-12, "constructed share at most the curator's max");
for (const [k, need] of Object.entries(values.min_stratum_counts)) row((byKind[k] || 0) >= need, `kind ${k}: ${byKind[k]} included, curator minimum ${need}`);

console.log(failed === 0 ? "ALL CHECKS PASS" : `${failed} CHECK(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
