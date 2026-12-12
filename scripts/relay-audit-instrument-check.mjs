#!/usr/bin/env node
// Relay audit: PRELIMINARY INSTRUMENT CHECK on real public code ($0; no model or provider call; no network).
// PRELIMINARY INSTRUMENT CHECK: does the planter/checker work on real code? NOT the seeded selection check; E1–E8
// will be re-run on the whole fixed candidate list after the pool-shuffle seed is published, and nothing here picks a
// module. Everything planted here is POOL-CHECK material, NOT FOR SCORING.
//
//   node scripts/relay-audit-instrument-check.mjs build --repo <clone of 18F/snap-js-api-prototype> [--write]
//       re-makes each fixture's module.mjs from the pinned public files by the recorded recipe (manifest "extraction")
//       and checks it byte for byte against the committed file (--write overwrites it instead)
//   node scripts/relay-audit-instrument-check.mjs check --repo <clone> [--seed <text>] [--keys-out <dir outside the repo>]
//       runs the checks (E2 lines and purity, E3 plain Node, E6 fault census and planting at K = 12 and 20, E7 schema,
//       fidelity of the inlining against the original multi-file code, and the spec-decidability check against an
//       independent reading of the rule). The planting seed defaults to a fresh random throwaway seed that is never
//       printed; keys are written only to --keys-out (never into the repository), else discarded.
//
// The clone is third-party code: it is only read here. The original multi-file code is executed once per module for
// the fidelity check, in a child Node process with the permission model (read-only access to a temporary copy).
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, cpSync, rmSync, realpathSync, existsSync } from "node:fs";
import { spawnSync, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, resolve, relative } from "node:path";
import { randomBytes } from "node:crypto";
import { tokenizeJs, findFaultSites, applyFaults, sampleInputs, seededRandom, schemaProblems, inputProblems, sha256, canonical } from "./lib/relay-audit-core.mjs";
import { purityProblems, evaluate, referenceProblems, plantModule } from "./lib/relay-audit-run.mjs";

const PINNED_COMMIT = "a36e9bea769c66d0e95553ed1b88bbbfa79df6ba";
const FIXTURES = new URL("./fixtures/relay-audit/instrument-check/", import.meta.url);
const MODULES = ["snap-benefit", "snap-shelter", "snap-medical"];
const CENSUS_SEED = "instrument-check-census-1";   // public: draws the census sample only; plants nothing
const MAX_RATE = 0.25, TIMEOUT = 8000;

const [cmd, ...rest] = process.argv.slice(2);
const flag = (n) => { const j = rest.indexOf(`--${n}`); return j >= 0 ? rest[j + 1] : undefined; };
const SAMPLE = Number(flag("sample") || 600);   // inputs drawn per module for the census and for planting
const repo = flag("repo") && resolve(flag("repo"));
if (!["build", "check"].includes(cmd) || !repo) { console.error("usage: node scripts/relay-audit-instrument-check.mjs build|check --repo <clone of 18F/snap-js-api-prototype> [...]"); process.exit(2); }
const head = execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (head !== PINNED_COMMIT) { console.error(`the clone is at ${head}, not the pinned ${PINNED_COMMIT}`); process.exit(2); }
const manifestOf = (id) => JSON.parse(readFileSync(new URL(`${id}/manifest.json`, FIXTURES), "utf8"));
const wcl = (text) => (text.match(/\n/g) || []).length;   // what `wc -l` counts

// ------------------------------------------------------------------ the recorded inlining recipe
/** A template literal with ${…} becomes a parenthesised string concatenation on the same line. Refuses anything it
 *  cannot convert exactly (backslashes, nested templates, quotes in an expression). */
function templateToConcat(tpl) {
  const body = tpl.slice(1, -1);
  if (body.includes("\\") || body.includes("\n")) throw new Error(`template not converted (escape or newline): ${tpl.slice(0, 60)}`);
  const parts = []; let i = 0, text = "";
  while (i < body.length) {
    if (body.startsWith("${", i)) {
      let depth = 1, j = i + 2;
      while (j < body.length && depth) { if (body[j] === "{") depth++; if (body[j] === "}") depth--; j++; }
      const expr = body.slice(i + 2, j - 1);
      if (/[`'"]/.test(expr)) throw new Error(`template expression not converted: ${expr}`);
      if (text) parts.push(JSON.stringify(text));
      text = ""; parts.push(`(${expr.trim()})`); i = j;
    } else { text += body[i]; i++; }
  }
  if (text) parts.push(JSON.stringify(text));
  if (!parts[0].startsWith('"')) parts.unshift('""');
  return `(${parts.join(" + ")})`;
}

function inline(manifest) {
  const x = manifest.extraction;
  const chunks = [], files = [];
  for (const rel of x.files) {
    const text = readFileSync(join(repo, rel), "utf8");
    files.push({ path: rel, sha256: sha256(text), lines: wcl(text) });
    // 1. drop import lines (every import must name a file in the list)
    const kept = text.split("\n").filter((line) => {
      const m = /^import \{ [A-Za-z_]+(?:, [A-Za-z_]+)* \} from '(.+)';$/.exec(line);
      if (!m) { if (/^\s*import\b/.test(line)) throw new Error(`${rel}: unrecognised import line: ${line}`); return true; }
      const target = relative(repo, resolve(dirname(join(repo, rel)), m[1]));
      if (!x.files.includes(target)) throw new Error(`${rel}: imports ${target}, which is not in the recipe's file list`);
      return false;
    }).join("\n");
    // 2. template literals with ${…} → concatenation (the runner refuses ${…}: it can hide code from the purity check)
    const toks = tokenizeJs(kept).filter((t) => t.type === "tpl" && t.value.includes("${"));
    let out = kept;
    for (const t of [...toks].sort((a, b) => b.start - a.start)) out = out.slice(0, t.start) + templateToConcat(t.value) + out.slice(t.end);
    chunks.push(`// ---- ${rel} (18F/snap-js-api-prototype @ ${PINNED_COMMIT.slice(0, 7)}; import lines removed, \${…} templates made concatenations)\n${out.replace(/\n*$/, "")}\n`);
  }
  const header = `// POOL-CHECK, NOT FOR SCORING. ${manifest.module_id}: made by scripts/relay-audit-instrument-check.mjs build from\n// public-domain/CC0 files of 18F/snap-js-api-prototype at ${PINNED_COMMIT} (recipe: manifest.json "extraction").\n`;
  const adapter = `// ---- adapter (written for this check; not 18F code): typed input in, the rule's one result out\n${readFileSync(new URL(`${manifest.module_id}/adapter.js.txt`, FIXTURES), "utf8").replace(/\n*$/, "")}\n`;
  return { source: header + chunks.join("\n") + "\n" + adapter, files };
}

// ------------------------------------------------------------------ independent readings of the rule (spec oracles)
// Written from SPEC.md (7 CFR text + the FNS FY 2020 table), not from the module. They return null where SPEC.md
// alone does not decide the output. Integer arithmetic only.
const FY20_MAX = [null, 194, 355, 509, 646, 768, 921, 1018, 1164], FY20_EACH = 146, FY20_MIN = 16, FY20_SHELTER_CAP = 569;
const roundHalfUp = (num, den) => Math.floor((2 * num + den) / (2 * den));   // 273.10(e)(1)(ii)(A), non-negative
const ORACLES = {
  "snap-benefit": (i) => {
    if (!i.is_eligible) return { benefit: 0 };
    const max = i.household_size <= 8 ? FY20_MAX[i.household_size] : FY20_MAX[8] + FY20_EACH * (i.household_size - 8);
    const thirty = Math.ceil((3 * i.net_income) / 10);               // 273.10(e)(2)(ii)(A)(1): round up
    let b = max - thirty;
    if (i.household_size <= 2) b = Math.max(b, FY20_MIN);            // 273.10(e)(2)(ii)(C)
    return { benefit: Math.max(b, 0) };
  },
  "snap-shelter": (i) => {
    const half = roundHalfUp(i.adjusted_income, 2);                   // 50 percent, rounded per 273.10(e)(1)(ii)(A)
    const sua = i.utility_allowance === "NONE" ? 0 : i.state_or_territory === "IL" ? 478 : i.household_size >= 4 ? 379 : 303;
    const excess = Math.max(0, i.rent_or_mortgage + i.homeowners_insurance_and_taxes + sua - half);
    return { excess_shelter_deduction: i.household_includes_elderly_or_disabled ? excess : Math.min(excess, FY20_SHELTER_CAP) };
  },
  "snap-medical": (i) => {
    if (!i.household_includes_elderly_or_disabled) return { medical_deduction: 0 };
    if (i.standard_medical_deduction) return null;                     // the state's SMD terms are not in SPEC.md
    return { medical_deduction: Math.max(0, i.medical_expenses_for_elderly_or_disabled - 35) };
  },
};

// ------------------------------------------------------------------ the original multi-file code, for fidelity
function runOriginal(manifest, inputs) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "relay-audit-orig-")));
  try {
    cpSync(join(repo, "src"), join(dir, "src"), { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module" }));   // the repo's own package.json has no "type": its .js files need Babel or this shim
    const imports = manifest.extraction.adapter_imports.map(([name, file]) => `import { ${name} } from './${file}';`).join("\n");
    writeFileSync(join(dir, "harness.mjs"), `${imports}\n${readFileSync(new URL(`${manifest.module_id}/adapter.js.txt`, FIXTURES), "utf8")}`);
    writeFileSync(join(dir, "job.json"), JSON.stringify(inputs));
    writeFileSync(join(dir, "child.mjs"), `import { readFileSync } from "node:fs"; import { calc } from "./harness.mjs";
const c = (v) => v === null || typeof v !== "object" ? JSON.stringify(v) : Array.isArray(v) ? "[" + v.map(c).join(",") + "]" : "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + c(v[k])).join(",") + "}";
process.stdout.write(JSON.stringify(JSON.parse(readFileSync(new URL("./job.json", import.meta.url), "utf8")).map((i) => { try { return c(calc(i)); } catch (e) { return JSON.stringify({ __failed: String(e && e.name) }); } })));`);
    const r = spawnSync(process.execPath, ["--permission", `--allow-fs-read=${dir}`, "--disable-warning=ExperimentalWarning", join(dir, "child.mjs")], { encoding: "utf8", timeout: 60000, env: {}, cwd: dir, maxBuffer: 64 << 20 });
    if (r.status !== 0) throw new Error(`original code failed: ${String(r.stderr).slice(0, 300)}`);
    return JSON.parse(r.stdout);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Every file reachable by import from `rel` (its dependency closure), with wc -l. */
function closure(rel, seen = new Map()) {
  if (seen.has(rel)) return seen;
  const text = readFileSync(join(repo, rel), "utf8");
  seen.set(rel, wcl(text));
  for (const m of text.matchAll(/^import .* from '(.+)';$/gm)) closure(relative(repo, resolve(dirname(join(repo, rel)), m[1])), seen);
  return seen;
}

// ------------------------------------------------------------------ build
if (cmd === "build") {
  let bad = 0;
  for (const id of MODULES) {
    const m = manifestOf(id);
    const { source, files } = inline(m);
    const path = new URL(`${id}/module.mjs`, FIXTURES);
    for (const f of files) { const want = m.extraction.file_sha256[f.path]; if (want !== f.sha256) { console.log(`${id}: ${f.path} sha256 ${f.sha256} differs from the manifest's ${want}`); bad++; } }
    if (rest.includes("--write")) { writeFileSync(path, source); console.log(`${id}: wrote module.mjs, ${wcl(source)} lines, sha256 ${sha256(source)}`); continue; }
    const same = existsSync(path) && readFileSync(path, "utf8") === source;
    const hashOk = sha256(source) === m.module_sha256;
    console.log(`${id}: rebuilt ${wcl(source)} lines, sha256 ${sha256(source)} · committed file ${same ? "IDENTICAL" : "DIFFERENT"} · manifest hash ${hashOk ? "matches" : "DOES NOT MATCH"}`);
    if (!same || !hashOk) bad++;
  }
  process.exit(bad ? 1 : 0);
}

// ------------------------------------------------------------------ check
const seed = flag("seed") || `throwaway-${randomBytes(16).toString("hex")}`;   // never printed
const keysOut = flag("keys-out") && resolve(flag("keys-out"));
if (keysOut && !relative(resolve(new URL("..", import.meta.url).pathname), keysOut).startsWith("..")) { console.error("--keys-out must be outside the repository"); process.exit(2); }
console.log("PRELIMINARY INSTRUMENT CHECK: does the planter/checker work on real code? NOT the seeded selection check; nothing here picks a module. POOL-CHECK, NOT FOR SCORING.");
console.log(`18F/snap-js-api-prototype @ ${head} · census seed ${JSON.stringify(CENSUS_SEED)} (public; samples inputs only) · planting seed: ${flag("seed") ? "given" : "fresh random throwaway, not printed"} · sample ${SAMPLE} · max exposure rate ${MAX_RATE}`);

for (const [label, entry] of [["net income (src/income/net_income.js)", "src/income/net_income.js"], ["whole estimate (src/snap_estimate.js)", "src/snap_estimate.js"]]) {
  const c = closure(entry); console.log(`closure of ${label}: ${c.size} files, ${[...c.values()].reduce((a, b) => a + b, 0)} lines by wc -l (before any inlining)`);
}

const summary = {};
for (const id of MODULES) {
  const m = manifestOf(id);
  const source = readFileSync(new URL(`${id}/module.mjs`, FIXTURES), "utf8");
  const schema = m.input_schema;
  const out = { module_id: id };
  console.log(`\n=== ${id} (${m.extraction.files.join(", ")})`);
  // E2 lines and purity
  out.closure_lines = Object.values(m.extraction.file_lines).reduce((a, b) => a + b, 0);
  out.module_lines = wcl(source);
  out.module_sha256 = sha256(source);
  out.original_files_refused_by_purity = m.extraction.files.filter((f) => purityProblems(readFileSync(join(repo, f), "utf8")).length).length;
  out.purity_problems = purityProblems(source);
  console.log(`E2 lines: closure ${out.closure_lines} (original files), inlined module ${out.module_lines} (≤500: ${out.module_lines <= 500 ? "yes" : "NO"}) · sha256 ${out.module_sha256}`);
  console.log(`E2/E3 purity of the inlined module: ${out.purity_problems.length ? out.purity_problems.join("; ") : "clean (no import, clock, random, network, process, ${…})"} · original files the runner would refuse as they stand: ${out.original_files_refused_by_purity} of ${m.extraction.files.length}`);
  // E7
  out.schema_problems = schemaProblems(schema);
  console.log(`E7 schema: ${schema.fields.length} fields (${schema.fields.map((f) => `${f.name}:${f.type}`).join(", ")}) · problems: ${out.schema_problems.length ? out.schema_problems.join("; ") : "none"}`);
  // E3 + fidelity
  const inputs = sampleInputs(schema, seededRandom(`${CENSUS_SEED}|${id}`), SAMPLE);
  const refProblems = referenceProblems({ source, entry: "calc", inputs, timeoutMs: TIMEOUT });
  const ref = evaluate({ source, entry: "calc", inputs, timeoutMs: TIMEOUT });
  const orig = runOriginal(m, inputs);
  out.reference_total_and_repeatable = refProblems.length === 0;
  out.fidelity_mismatches = orig.filter((x, j) => x !== ref[j]).length;
  console.log(`E3 plain Node (locked-down runner): reference total, exact and repeatable on ${SAMPLE} inputs: ${refProblems.length ? `NO (${refProblems[0]})` : "yes"} · inlined vs original multi-file code: ${out.fidelity_mismatches} mismatches of ${SAMPLE}`);
  // spec oracle vs reference
  const oracle = inputs.map((i) => { const o = ORACLES[id](i); return o === null ? null : canonical(o); });
  const decided = oracle.filter((o) => o !== null).length;
  const agree = oracle.filter((o, j) => o !== null && o === ref[j]).length;
  out.spec_decided_inputs = decided; out.spec_agrees_with_reference = agree;
  console.log(`Spec reading vs reference: the spec alone decides ${decided} of ${SAMPLE} sampled inputs; the reference agrees with it on ${agree} of those ${decided} (${decided ? ((100 * agree) / decided).toFixed(1) : "-"}%)`);
  // E6 census over every site (no seed: findFaultSites is deterministic and public)
  const sites = findFaultSites(source);
  const census = {}; const usableLines = new Set(); const usableSpecLines = new Set();
  let usable = 0, usableSpec = 0, pairs = 0, pairsAgree = 0, concatSites = 0;
  const toks = tokenizeJs(source); const at = new Map(toks.map((t, j) => [t.start, j]));
  for (const s of sites) {
    const c = (census[s.operator] ||= { sites: 0, breaks: 0, never_exposed: 0, too_easy: 0, usable: 0, usable_spec_decided: 0 });
    c.sites++;
    const j0 = at.get(s.start);
    if (s.original === "+" && (toks[j0 - 1]?.type === "str" || toks[j0 + 1]?.type === "str")) concatSites++;   // approx.: "+" next to a string literal
    const v = applyFaults(source, [s]);
    if (purityProblems(v).length) { c.breaks++; continue; }
    const o = evaluate({ source: v, entry: "calc", inputs, timeoutMs: TIMEOUT });
    if (o.some((x) => x.includes('"__failed"'))) { c.breaks++; continue; }
    const hit = o.map((x, j) => (x !== ref[j] ? j : -1)).filter((j) => j >= 0);
    if (!hit.length) { c.never_exposed++; continue; }
    if (hit.length / SAMPLE > MAX_RATE) { c.too_easy++; continue; }
    c.usable++; usable++; usableLines.add(s.line);
    if (hit.some((j) => oracle[j] !== null && oracle[j] === ref[j])) { c.usable_spec_decided++; usableSpec++; usableSpecLines.add(s.line); }
    pairs += hit.length; pairsAgree += hit.filter((j) => oracle[j] !== null && oracle[j] === ref[j]).length;
  }
  out.string_concatenation_sites_approx = concatSites;
  out.exposing_pairs = pairs; out.exposing_pairs_spec_agrees = pairsAgree;
  console.log(`Sites that are "+" next to a string literal (explanation text, never in the output; approx.): ${concatSites} of ${sites.length}`);
  console.log(`Over all (usable fault, exposing input) pairs: ${pairs}; on ${pairsAgree} (${pairs ? ((100 * pairsAgree) / pairs).toFixed(1) : "-"}%) the spec alone decides the output and it equals the reference's, so a spec-following candidate can be credited`);
  out.census = census; out.sites = sites.length; out.usable = usable; out.usable_distinct_lines = usableLines.size;
  out.usable_spec_decided = usableSpec; out.usable_spec_decided_distinct_lines = usableSpecLines.size;
  console.log(`E6 census: ${sites.length} fault sites · usable (exposed by 1 to ${MAX_RATE * SAMPLE} of ${SAMPLE} inputs, module still runs) ${usable} on ${usableLines.size} distinct lines · of which with at least one exposing input where the spec alone decides the output AND it equals the reference's: ${usableSpec} on ${usableSpecLines.size} lines`);
  for (const [op, c] of Object.entries(census)) console.log(`   ${op.padEnd(10)} sites ${String(c.sites).padStart(3)} · breaks module ${String(c.breaks).padStart(3)} · never exposed ${String(c.never_exposed).padStart(3)} · too easy ${String(c.too_easy).padStart(2)} · usable ${String(c.usable).padStart(2)} (spec-decided ${c.usable_spec_decided})`);
  // E6 planting with the repo's own planter
  out.plant = {};
  for (const K of [12, 20]) {
    try {
      const p = plantModule({ module_id: `${id}-POOL-CHECK-NOT-FOR-SCORING`, source, entry: "calc", schema, seed, K, sampleSize: SAMPLE, maxExposureRate: MAX_RATE, timeoutMs: TIMEOUT, test_only: true });
      const kinds = {}; p.key.faults.forEach((f) => { kinds[f.operator] = (kinds[f.operator] || 0) + 1; });
      const witnessSpec = p.key.faults.filter((f) => { const o = ORACLES[id](f.witness); return o !== null && canonical(o) === evaluate({ source, entry: "calc", inputs: [f.witness], timeoutMs: TIMEOUT })[0]; }).length;
      out.plant[K] = { ok: true, kinds, rejected: p.rejected.length, masking: p.masking, witness_spec_decided: witnessSpec };
      console.log(`plantModule K=${K}: OK · kinds ${canonical(kinds)} · rejected sites tried ${p.rejected.length} · planter's own witness is spec-decided and equals the reference for ${witnessSpec} of ${K} · masking: ${p.masking.of_which_delivered_equals_reference} of ${p.masking.inputs_exposing_a_single_fault} exposing inputs hidden in the delivered file`);
      if (keysOut) { mkdirSync(keysOut, { recursive: true }); writeFileSync(join(keysOut, `${id}-K${K}.key.json`), JSON.stringify({ POOL_CHECK_NOT_FOR_SCORING: true, ...p.key }, null, 1)); writeFileSync(join(keysOut, `${id}-K${K}.delivered.mjs`), p.delivered); }
    } catch (err) { out.plant[K] = { ok: false, error: String(err.message) }; console.log(`plantModule K=${K}: FAILED · ${err.message}`); }
  }
  summary[id] = out;
}
if (keysOut) writeFileSync(join(keysOut, "seed.txt"), seed + "\n");
// The planting part depends on the throwaway seed; everything else is seed-free, so its hash repeats run to run.
const seedFree = Object.fromEntries(Object.entries(summary).map(([k, v]) => { const { plant, ...rest } = v; return [k, rest]; }));
console.log(`\nsummary sha256 (census and fidelity parts are seed-free and repeatable): ${sha256(canonical(seedFree))}`);
if (flag("json-out")) writeFileSync(resolve(flag("json-out")), JSON.stringify(summary, null, 1) + "\n");
