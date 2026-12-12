// Relay audit: running module versions. DRAFT, NOT REGISTERED (DL-0072).
// A "version" is the text of one self-contained ES module (the pinned reference, the delivered file, or a single-fault
// version). It is executed in a separate Node process started with the permission model: it can read only its own
// temporary folder and cannot write files, start processes or load native code. Node 24's permission model does not
// block the network, so every version must first pass purityProblems() (no import, no fetch, no process, no clock, no
// random). That check is a purity check on pinned, reviewed public code, not a defence against hostile code: a
// module is only ever a pinned file or that file with one token swapped. Candidate inputs are data that already
// passed the schema; nothing a model writes is ever executed.
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { tokenizeJs, canonical, applyFaults, sampleInputs, seededRandom, planFaults, buildKey, schemaProblems, inputProblems, sha256, findFaultSites, FAULT_KINDS, planPairFaults, buildPairKey, pairModules, faultLines } from "./relay-audit-core.mjs";

const FORBIDDEN_IDS = Object.freeze(["import", "require", "fetch", "process", "globalThis", "global", "eval", "Function", "Date", "setTimeout", "setInterval", "setImmediate", "queueMicrotask", "WebAssembly", "Worker", "XMLHttpRequest", "WebSocket", "performance", "crypto", "Deno", "Bun"]);

/** Why a module's text may not be executed (E2: its functions depend only on their inputs). Empty list = allowed. */
export function purityProblems(source) {
  const e = [];
  let t;
  try { t = tokenizeJs(source); } catch (err) { return [String(err.message)]; }
  t.forEach((k, j) => {
    if (k.type === "id" && FORBIDDEN_IDS.includes(k.value)) e.push(`line ${k.line}: "${k.value}" is not allowed in a rule module`);
    if (k.type === "id" && k.value === "random" && t[j - 1]?.value === "." && t[j - 2]?.value === "Math") e.push(`line ${k.line}: Math.random is not allowed`);
    if (k.type === "tpl" && k.value.includes("${")) e.push(`line ${k.line}: template literals with \${…} are not allowed (they can hide code from the check)`);
  });
  return e;
}

const CHILD = `
import { readFileSync } from "node:fs";
const job = JSON.parse(readFileSync(new URL("./job.json", import.meta.url), "utf8"));
const canonical = (v) => v === null || typeof v !== "object" ? JSON.stringify(v) : Array.isArray(v) ? "[" + v.map(canonical).join(",") + "]" : "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canonical(v[k])).join(",") + "}";
const exact = (v) => v === null || typeof v === "boolean" || typeof v === "string" || (typeof v === "number" && Number.isSafeInteger(v)) || (Array.isArray(v) && v.every(exact)) || (typeof v === "object" && v !== null && !Array.isArray(v) && Object.values(v).every(exact));
let fn = null, loadError = null;
try { const m = await import("./version.mjs"); fn = m[job.entry]; if (typeof fn !== "function") loadError = "no-entry"; } catch (err) { loadError = "load:" + (err && err.name || "Error"); }
const out = job.inputs.map((input) => {
  if (loadError) return JSON.stringify({ __failed: loadError });
  try { const v = fn(structuredClone(input)); return v === undefined || !exact(v) ? JSON.stringify({ __failed: "inexact-output" }) : canonical(v); }
  catch (err) { return JSON.stringify({ __failed: "threw:" + (err && err.name || "Error") }); }
});
process.stdout.write(JSON.stringify(out));
`;

function runOnce(source, entry, inputs, timeoutMs) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "relay-audit-")));
  try {
    writeFileSync(join(dir, "version.mjs"), source);
    writeFileSync(join(dir, "job.json"), JSON.stringify({ entry, inputs }));
    writeFileSync(join(dir, "child.mjs"), CHILD);
    const r = spawnSync(process.execPath, ["--permission", `--allow-fs-read=${dir}`, "--disable-warning=ExperimentalWarning", join(dir, "child.mjs")], { encoding: "utf8", timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env: {}, cwd: dir });
    if (r.error && r.error.code === "ETIMEDOUT") return { timedOut: true };
    if (r.status !== 0) throw new Error(`relay-audit-run: child exited ${r.status}: ${String(r.stderr).slice(0, 400)}`);
    const out = JSON.parse(r.stdout);
    if (!Array.isArray(out) || out.length !== inputs.length) throw new Error("relay-audit-run: child returned the wrong number of outputs");
    return { outputs: out };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** TEST HOOK ONLY: run a source WITHOUT the purity check, to prove the child process is locked down. Never used on
 *  the scoring path. */
export function runUncheckedForTests(source, entry, inputs, timeoutMs) { return runOnce(source, entry, inputs, timeoutMs); }

/** Canonical output text of `source` on each input, in order. A version that hangs on the whole batch is rerun input
 *  by input, so one hanging input is marked {"__failed":"timeout"} and the others still get their real outputs. */
export function evaluate({ source, entry, inputs, timeoutMs }) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1) throw new Error("evaluate: timeoutMs is required");
  const bad = purityProblems(source);
  if (bad.length) throw new Error(`evaluate: module refused: ${bad[0]}${bad.length > 1 ? ` (+${bad.length - 1} more)` : ""}`);
  if (!inputs.length) return [];
  const all = runOnce(source, entry, inputs, timeoutMs);
  if (!all.timedOut) return all.outputs;
  return inputs.map((input) => { const one = runOnce(source, entry, [input], timeoutMs); return one.timedOut ? JSON.stringify({ __failed: "timeout" }) : one.outputs[0]; });
}

/** The reference must be exact, total and repeatable on the sample: no failure marker, same outputs on two runs. */
export function referenceProblems({ source, entry, inputs, timeoutMs }) {
  const a = evaluate({ source, entry, inputs, timeoutMs }), b = evaluate({ source, entry, inputs, timeoutMs });
  const e = [];
  a.forEach((x, j) => { if (x.includes('"__failed"')) e.push(`input ${j + 1}: reference ${x}`); if (x !== b[j]) e.push(`input ${j + 1}: two runs disagree`); });
  return e;
}

// The rule for choosing a fault's proof input (witness) when a rule-reading oracle is supplied (round 25).
export const ORACLE_WITNESS_RULE = "first sampled input, in sample order, that exposes the fault and where the rule-reading oracle's canonical output equals the reference's; an input where the oracle gives null (the rule text does not settle it) never counts as agreeing";

/** The sample, the reference outputs on it, which inputs the oracle agrees with, and an exposure(site) function
 *  for planFaults. Shared by plantModule and faultCensus so both judge a fault the same way. */
function exposureContext({ module_id, source, entry, schema, seed, sampleSize, timeoutMs, oracle }) {
  for (const [name, v] of [["module_id", module_id], ["seed", seed], ["entry", entry], ["source", source]]) if (typeof v !== "string" || !v) throw new Error(`plantModule: ${name} is required (non-empty text)`);
  const sp = schemaProblems(schema);
  if (sp.length) throw new Error(`plantModule: ${sp[0]}`);
  if (!Number.isInteger(sampleSize) || sampleSize < 1) throw new Error("plantModule: sampleSize is required");
  if (oracle !== undefined && typeof oracle !== "function") throw new Error("plantModule: oracle, when given, must be a function input -> output (or null where the rule text does not settle it)");
  const inputs = sampleInputs(schema, seededRandom(`${seed}|inputs|${module_id}`), sampleSize);
  const rp = referenceProblems({ source, entry, inputs, timeoutMs });
  if (rp.length) throw new Error(`plantModule: reference not usable: ${rp[0]}`);
  const ref = evaluate({ source, entry, inputs, timeoutMs });
  // agrees[j]: the rule reading and the reference give the same output on input j (only when an oracle is given).
  const agrees = oracle ? inputs.map((input, j) => { const o = oracle(structuredClone(input)); return o !== null && o !== undefined && canonical(o) === ref[j]; }) : null;
  const exposure = (site) => {
    const version = applyFaults(source, [site]);
    if (purityProblems(version).length) return { exposed: 0, sampled: inputs.length, reason: "the fault makes the module impure" };
    const out = evaluate({ source: version, entry, inputs, timeoutMs });
    // A fault that breaks loading, throws, hangs or returns an inexact value anywhere is not a rule fault: reject it.
    if (out.some((x) => x.includes('"__failed"'))) return { exposed: 0, sampled: inputs.length, reason: "the fault breaks the module (throws, hangs or inexact output) on a sampled input" };
    const hit = out.map((x, j) => (x !== ref[j] ? j : -1)).filter((j) => j >= 0);
    if (!agrees) return { exposed: hit.length, sampled: inputs.length, witness: hit.length ? inputs[hit[0]] : null };
    const good = hit.filter((j) => agrees[j]);
    return { exposed: hit.length, sampled: inputs.length, agreeing: good.length, witness: good.length ? inputs[good[0]] : null, ...(hit.length && !good.length ? { reason: "no exposing input where the rule reading agrees with the reference" } : {}) };
  };
  return { inputs, ref, agrees, exposure };
}

/** Plant K faults in one module and build its key and delivered file. Every number is a required argument (V7),
 *  including maxTableShare, the registered cap on table-value faults as a share of K. With an oracle (a function
 *  that reads the rule text, not the code), each fault's witness is an input where the oracle and the reference
 *  agree; a fault with no such exposing input is not planted. */
export function plantModule({ module_id, source, entry, schema, seed, K, sampleSize, maxExposureRate, maxTableShare, timeoutMs, test_only, oracle }) {
  const { inputs, ref, agrees, exposure } = exposureContext({ module_id, source, entry, schema, seed, sampleSize, timeoutMs, oracle });
  const { faults, rejected } = planFaults({ source, seed, K, maxExposureRate, maxTableShare, exposure });
  const delivered = applyFaults(source, faults);
  const { key, key_sha256 } = buildKey({ module_id, source, seed, faults, test_only, max_table_share: maxTableShare, ...(oracle ? { witness_rule: ORACLE_WITNESS_RULE } : {}) });
  const singles = Object.fromEntries(faults.map((f) => [f.id, applyFaults(source, [f])]));
  // How often faults hide each other in the delivered file, on the same sample (terms, consistency check 3).
  const del = evaluate({ source: delivered, entry, inputs, timeoutMs });
  const single = Object.fromEntries(faults.map((f) => [f.id, evaluate({ source: singles[f.id], entry, inputs, timeoutMs })]));
  let masked = 0, exposing = 0;
  inputs.forEach((_, j) => { const any = faults.some((f) => single[f.id][j] !== ref[j]); if (any) { exposing++; if (del[j] === ref[j]) masked++; } });
  return { key, key_sha256, delivered, delivered_sha256: sha256(delivered), singles, rejected, masking: { inputs_exposing_a_single_fault: exposing, of_which_delivered_equals_reference: masked, sampled: inputs.length }, ...(agrees ? { oracle_agreement: { agreeing: agrees.filter(Boolean).length, sampled: inputs.length } } : {}) };
}

/** Exposable faults by kind (E6): every fault site run once on the sample, counted by kind. A site is "usable" when it
 *  breaks nothing, at least one sampled input exposes it and its exposure rate is at most maxExposureRate; with an
 *  oracle, "usable_rule_agreeing" also needs a rule-agreeing exposing input. "usable_lines" counts distinct lines
 *  among usable sites (the planter puts at most one fault on a line). Also returns the largest K reachable under each
 *  table share asked for (greedy over usable sites, one per line, table sites capped), which is an upper bound a
 *  seeded draw can fall short of. Nothing here depends on a seed beyond the sample, so it can be printed. */
export function faultCensus({ module_id, source, entry, schema, seed, sampleSize, maxExposureRate, timeoutMs, oracle, tableShares = [] }) {
  if (!(typeof maxExposureRate === "number" && maxExposureRate > 0 && maxExposureRate <= 1)) throw new Error("faultCensus: maxExposureRate is required");
  const { result, usable } = censusOf({ module_id, source, entry, schema, seed, sampleSize, maxExposureRate, timeoutMs, oracle });
  return { ...result, max_K_by_table_share: Object.fromEntries(tableShares.map((s) => [String(s), reachK(usable, s, (site, l) => l)])) };
}

// One module's counts by kind and its usable sites (each tagged with module_id), on one sample.
function censusOf({ module_id, source, entry, schema, seed, sampleSize, maxExposureRate, timeoutMs, oracle }) {
  const { inputs, agrees, exposure } = exposureContext({ module_id, source, entry, schema, seed, sampleSize, timeoutMs, oracle });
  const sites = findFaultSites(source);
  const blank = () => ({ sites: 0, breaks: 0, never_exposed: 0, too_easy: 0, usable: 0, ...(agrees ? { usable_rule_agreeing: 0 } : {}), usable_lines: 0 });
  const by = Object.fromEntries(FAULT_KINDS.map((k) => [k, blank()]));
  const usable = [];
  for (const site of sites) {
    const c = by[site.operator]; c.sites++;
    const x = exposure(site);
    if (x.exposed < 1) { if (/breaks|impure/.test(x.reason || "")) c.breaks++; else c.never_exposed++; continue; }
    if (x.exposed / x.sampled > maxExposureRate) { c.too_easy++; continue; }
    c.usable++;
    if (agrees && x.witness) c.usable_rule_agreeing++;
    if (!agrees || x.witness) usable.push({ module_id, ...site });
  }
  for (const k of FAULT_KINDS) by[k].usable_lines = new Set(usable.filter((s) => s.operator === k).map((s) => s.line)).size;
  const totals = blank(); for (const k of FAULT_KINDS) for (const f of Object.keys(totals)) totals[f] += by[k][f];
  totals.usable_lines = new Set(usable.map((s) => s.line)).size;
  return { result: { sampled: inputs.length, max_exposure_rate: maxExposureRate, by_kind: by, totals, ...(agrees ? { oracle_agreeing_inputs: agrees.filter(Boolean).length } : {}) }, usable, blank };
}

// Largest K under a table share: try K from high to low; for each, greedily take non-table usable sites by line,
// then table sites up to floor(share × K), never two on a line (lineKey: the line, or module and line for a pair;
// step-order spans count all their lines). An upper bound a seeded draw can fall short of.
function reachK(usable, share, lineKey) {
  for (let K = usable.length; K >= 1; K--) {
    const cap = Math.floor(share * K + 1e-9), taken = new Set();
    let n = 0, tab = 0;
    const take = (s) => { const ls = faultLines(s).map((l) => lineKey(s, l)); if (ls.some((l) => taken.has(l))) return; ls.forEach((l) => taken.add(l)); n++; };
    const single = usable.filter((s) => s.end_line === undefined || s.end_line === s.line);
    const spans = usable.filter((s) => !(s.end_line === undefined || s.end_line === s.line));
    for (const s of single.filter((s) => s.operator !== "table-constant")) take(s);
    for (const s of single.filter((s) => s.operator === "table-constant")) { if (tab >= cap) break; const before = n; take(s); if (n > before) tab++; }
    for (const s of spans) take(s);
    if (n >= K) return K;
  }
  return 0;
}

// ================================================================= items of two modules (round 27, DL-0102 option b)
// A module of a pair is { module_id, source, entry, schema, oracle? }. Both modules get the oracle or neither does,
// so one witness rule covers the whole item.
function pairContexts(modules, { seed, sampleSize, timeoutMs }, who) {
  const pair = pairModules(modules, who);
  const withOracle = pair.filter((m) => m.oracle !== undefined).length;
  if (withOracle === 1) throw new Error(`${who}: give a rule-reading oracle for both modules or for neither (one witness rule covers the item)`);
  return pair.map((m) => ({ m, ctx: exposureContext({ module_id: m.module_id, source: m.source, entry: m.entry, schema: m.schema, seed, sampleSize, timeoutMs, oracle: m.oracle }) }));
}

/** Plant K single faults across the two modules of one item (round 27). Each fault sits in one module and is judged
 *  only there: its witness is an input to THAT module, exposing the fault where (with oracles) the rule reading and
 *  the reference agree. One draw over both modules, no two faults on one line of a module, table-value faults capped
 *  at floor(maxTableShare × K) for the item, ONE key for the item. Every number is required (V7). Returns the key,
 *  one delivered file per module, one single-fault version per fault (of its own module) and the split by module. */
export function plantPair({ item_id, modules, seed, K, sampleSize, maxExposureRate, maxTableShare, timeoutMs, test_only }) {
  const ctx = pairContexts(modules, { seed, sampleSize, timeoutMs }, "plantPair");
  const byId = Object.fromEntries(ctx.map((c) => [c.m.module_id, c]));
  const exposure = (site) => byId[site.module_id].ctx.exposure(site);
  const { faults, rejected } = planPairFaults({ modules: ctx.map((c) => c.m), seed, K, maxExposureRate, maxTableShare, exposure });
  const oracle = ctx[0].ctx.agrees !== null;
  const { key, key_sha256 } = buildPairKey({ item_id, modules: ctx.map((c) => c.m), seed, faults, test_only, max_table_share: maxTableShare, ...(oracle ? { witness_rule: ORACLE_WITNESS_RULE } : {}) });
  const files = {}, singles = {};
  for (const { m, ctx: c } of ctx) {
    const mine = faults.filter((f) => f.module_id === m.module_id);
    const delivered = applyFaults(m.source, mine);
    const single = Object.fromEntries(mine.map((f) => [f.id, applyFaults(m.source, [f])]));
    Object.assign(singles, single);
    const del = evaluate({ source: delivered, entry: m.entry, inputs: c.inputs, timeoutMs });
    const outs = Object.fromEntries(mine.map((f) => [f.id, evaluate({ source: single[f.id], entry: m.entry, inputs: c.inputs, timeoutMs })]));
    let masked = 0, exposing = 0;
    c.inputs.forEach((_, j) => { const any = mine.some((f) => outs[f.id][j] !== c.ref[j]); if (any) { exposing++; if (del[j] === c.ref[j]) masked++; } });
    files[m.module_id] = { faults: mine.map((f) => f.id), delivered, delivered_sha256: sha256(delivered), masking: { inputs_exposing_a_single_fault: exposing, of_which_delivered_equals_reference: masked, sampled: c.inputs.length }, ...(c.agrees ? { oracle_agreement: { agreeing: c.agrees.filter(Boolean).length, sampled: c.inputs.length } } : {}) };
  }
  return { key, key_sha256, files, singles, rejected, split: Object.fromEntries(Object.entries(files).map(([id, f]) => [id, f.faults.length])) };
}

/** Counts by kind for one item of two modules (E6 per pair): each module's census on its own sample, the sums by
 *  kind, and the largest K the item allows under each table share (table faults capped for the item, one fault per
 *  line of each module). Nothing here depends on a seed beyond the samples, so it can be printed. */
export function pairCensus({ modules, seed, sampleSize, maxExposureRate, timeoutMs, tableShares = [] }) {
  if (!(typeof maxExposureRate === "number" && maxExposureRate > 0 && maxExposureRate <= 1)) throw new Error("pairCensus: maxExposureRate is required");
  const pair = pairModules(modules, "pairCensus");
  if (pair.filter((m) => m.oracle !== undefined).length === 1) throw new Error("pairCensus: give a rule-reading oracle for both modules or for neither (one witness rule covers the item)");
  const per = pair.map((m) => ({ id: m.module_id, ...censusOf({ module_id: m.module_id, source: m.source, entry: m.entry, schema: m.schema, seed, sampleSize, maxExposureRate, timeoutMs, oracle: m.oracle }) }));
  const blank = per[0].blank;
  const by = Object.fromEntries(FAULT_KINDS.map((k) => { const c = blank(); for (const p of per) for (const f of Object.keys(c)) c[f] += p.result.by_kind[k][f]; return [k, c]; }));
  const totals = blank(); for (const p of per) for (const f of Object.keys(totals)) totals[f] += p.result.totals[f];
  const usable = per.flatMap((p) => p.usable);
  const lineKey = (site, l) => `${site.module_id}:${l}`;
  return {
    modules: Object.fromEntries(per.map((p) => [p.id, { ...p.result, max_K_by_table_share: Object.fromEntries(tableShares.map((s) => [String(s), reachK(p.usable, s, (site, l) => l)])) }])),
    by_kind: by, totals,
    max_K_by_table_share: Object.fromEntries(tableShares.map((s) => [String(s), reachK(usable, s, lineKey)])),
  };
}

/** Re-execute one arm run's valid candidates against reference, delivered and every single-fault version.
 *  Returns the `outputs` map scoreArmRun needs. Inputs are re-checked against the schema here (never trusted). */
export function executeCandidates({ candidates, schema, reference, delivered, singles, entry, timeoutMs }) {
  const ok = candidates.filter((c) => c.status === "ok");
  for (const c of ok) { const p = inputProblems(schema, c.input); if (p.length) throw new Error(`executeCandidates: candidate ${c.index} breaks the schema: ${p[0]}`); }
  const inputs = ok.map((c) => c.input);
  const ref = evaluate({ source: reference, entry, inputs, timeoutMs });
  if (ref.some((x) => x.includes('"__failed"'))) throw new Error("executeCandidates: the reference failed on a schema-valid input; the module's schema is too wide (fix the manifest, do not score)");
  const del = evaluate({ source: delivered, entry, inputs, timeoutMs });
  const per = Object.fromEntries(Object.keys(singles).sort().map((id) => [id, evaluate({ source: singles[id], entry, inputs, timeoutMs })]));
  return Object.fromEntries(ok.map((c, j) => [c.index, { reference: ref[j], delivered: del[j], faults: Object.fromEntries(Object.keys(per).map((id) => [id, per[id][j]])) }]));
}

export { canonical };

// ================================================================= build 2: scoring a whole run (milestones 3 and 4)
import { parseStrictJson, parseCandidates, scoreArmRun, refuseTestOnly } from "./relay-audit-core.mjs";
import { buildAssignment, verdict } from "./relay-audit-design.mjs";
import { inspectRun } from "./relay-audit-verifier.mjs";

/** The pins a registration carries for one module, computed from the material itself (V1). */
export function pinsOf({ module_id, source, schema, key, spec }) {
  for (const [name, v] of [["module_id", module_id], ["source", source], ["spec", spec]]) if (typeof v !== "string" || !v) throw new Error(`pinsOf: ${name} is required`);
  return { module_id, reference_sha256: sha256(source), delivered_sha256: sha256(applyFaults(source, key.faults)), key_sha256: sha256(canonical(key)), schema_sha256: sha256(canonical(schema)), spec_sha256: sha256(spec) };
}

/** Refuse material that is not exactly what the registration pinned. Returns what scoring needs. */
function checkedMaterial(pin, mat, what) {
  if (!mat) throw new Error(`relay-audit: no material supplied for ${what} ${pin.module_id}`);
  const got = pinsOf({ module_id: pin.module_id, source: mat.source, schema: mat.schema, key: mat.key, spec: mat.spec });
  for (const k of Object.keys(pin)) if (pin[k] !== got[k]) throw new Error(`relay-audit: ${what} ${pin.module_id}: ${k} does not match the registration (V1)`);
  if (mat.key.module_id !== pin.module_id || mat.key.reference_sha256 !== got.reference_sha256) throw new Error(`relay-audit: ${what} ${pin.module_id}: the key was made for a different module or reference`);
  return { ...mat, delivered: applyFaults(mat.source, mat.key.faults), singles: Object.fromEntries(mat.key.faults.map((f) => [f.id, applyFaults(mat.source, [f])])), faultIds: mat.key.faults.map((f) => f.id) };
}

/** Score several saved records of ONE module. Every distinct input is executed once per version (reference,
 *  delivered, each single-fault version), then each record is scored from those outputs. */
function scoreRecords(recs, m, cap, timeoutMs) {
  const parsed = recs.map((rec) => parseCandidates(rec.sessions[rec.sessions.length - 1].reply, m.schema, { cap }));   // the audit session's final list is the arm run's list
  const unique = new Map();
  for (const p of parsed) for (const c of p.candidates) if (c.status === "ok") { const k = canonical(c.input); if (!unique.has(k)) unique.set(k, c.input); }
  const pool = [...unique.entries()].map(([k, input], j) => ({ index: j + 1, key: k, status: "ok", input }));
  const out = executeCandidates({ candidates: pool, schema: m.schema, reference: m.source, delivered: m.delivered, singles: m.singles, entry: m.entry, timeoutMs });
  const byKey = new Map(pool.map((x) => [x.key, out[x.index]]));
  return parsed.map(({ candidates, problems }) => {
    const outputs = Object.fromEntries(candidates.filter((c) => c.status === "ok").map((c) => [c.index, byKey.get(canonical(c.input))]));
    return { ...scoreArmRun({ candidates, outputs, faultIds: m.faultIds }), candidates, problems };
  });
}

/** Recompute the practice scores of phase 1 by re-execution (the argument inspectRun and the receipt need). */
export function scorePractice({ registrationBytes, runLogBytes, practice }) {
  const reg = parseStrictJson(registrationBytes), log = parseStrictJson(runLogBytes);
  const m = checkedMaterial(reg.practice, practice, "practice module");
  const scores = {};
  // Only an arm run's LAST attempt counts, and only if both sessions ended normally (a cut-off or failed attempt has
  // no list to score; the run check decides what such an attempt means).
  const lastOf = new Map();
  for (const rec of log.phase1.records) lastOf.set(rec.arm_run_id, rec);
  const done = [...lastOf.values()].filter((rec) => rec.sessions.length === 2 && rec.sessions.every((x) => x.stop === "end"));
  scoreRecords(done, m, reg.candidate_cap, reg.timeout_ms).forEach((x, j) => { scores[done[j].arm_run_id] = x.score; });
  return { practiceScores: scores, practiceK: m.faultIds.length };
}

/** Score the whole run and apply the registered verdict rule (milestone 4). Needs the released keys. Everything is
 *  recomputed from the saved replies; the result carries its own sha256 so a reproducer can compare one line. */
export function scoreRun({ registrationBytes, runLogBytes, practice, modules, rehearsal }) {
  const reg = parseStrictJson(registrationBytes), log = parseStrictJson(runLogBytes);
  if (!rehearsal) { refuseTestOnly(reg); refuseTestOnly(log); for (const id of Object.keys(modules)) refuseTestOnly(modules[id].key); }
  const { practiceScores, practiceK } = scorePractice({ registrationBytes, runLogBytes, practice });
  const audit = inspectRun({ registrationBytes, runLogBytes, practiceScores, practiceK, rehearsal: rehearsal === true });
  const mats = Object.fromEntries(reg.modules.map((pin) => [pin.module_id, checkedMaterial(pin, modules[pin.module_id], "module")]));
  for (const pin of reg.modules) if (mats[pin.module_id].faultIds.length !== reg.K) throw new Error(`relay-audit: module ${pin.module_id} has ${mats[pin.module_id].faultIds.length} faults; the registration says K = ${reg.K}`);
  const last = new Map();
  for (const rec of log.records) last.set(rec.arm_run_id, rec);
  const skip = new Set([...audit.incomplete, ...audit.not_run]);
  const plan = buildAssignment(reg);
  const scored = new Map();
  for (const pin of reg.modules) {
    const mine = plan.main.filter((a) => a.module_id === pin.module_id && !skip.has(a.id));
    scoreRecords(mine.map((a) => last.get(a.id)), mats[pin.module_id], reg.candidate_cap, reg.timeout_ms).forEach((x, j) => scored.set(mine[j].id, x));
  }
  const arm_runs = [], unscored = [];
  for (const a of plan.main) {
    if (skip.has(a.id)) { arm_runs.push({ id: a.id, score: null, state: audit.not_run.includes(a.id) ? "no record" : "incomplete" }); continue; }
    const s = scored.get(a.id);
    arm_runs.push({ id: a.id, score: s.score, credited: s.credited, counts: s.counts, state: "complete" });
    for (const row of s.rows) if (row.class === "reference_claim") { const c = s.candidates.find((x) => x.index === row.index); unscored.push({ arm_run_id: a.id, module_id: a.module_id, input: c.input, stated_output: c.expected, clause: c.clause }); }
  }
  const byId = new Map(arm_runs.map((x) => [x.id, x.score]));
  const v = verdict({ registration: reg, scoreOf: (id) => byId.get(id), halted: audit.halt_reason });
  const result = { schema: "omnarai-relay-audit-results/0.1", run_id: reg.run_id, test_only: reg.test_only, registration_sha256: audit.registration_sha256, run_log_sha256: audit.run_log_sha256, budget: audit.budget, spend_usd: audit.spend_usd, milestone_3: audit.result, halt_reason: audit.halt_reason, practice_scores: practiceScores, arm_runs, verdict: v, unscored_reference_claims: unscored };
  const plain = JSON.parse(JSON.stringify(result));
  return { result: plain, result_sha256: sha256(JSON.stringify(sortDeep(plain))) };
}

// Results hold non-integer numbers (means, p values), so they are hashed as sorted-key JSON, not by canonical().
function sortDeep(v) { return Array.isArray(v) ? v.map(sortDeep) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])])) : v; }
