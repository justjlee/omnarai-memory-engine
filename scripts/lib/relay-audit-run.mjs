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
import { tokenizeJs, canonical, applyFaults, sampleInputs, seededRandom, planFaults, buildKey, schemaProblems, inputProblems, sha256 } from "./relay-audit-core.mjs";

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

/** Plant K faults in one module and build its key and delivered file. Every number is a required argument (V7). */
export function plantModule({ module_id, source, entry, schema, seed, K, sampleSize, maxExposureRate, timeoutMs, test_only }) {
  for (const [name, v] of [["module_id", module_id], ["seed", seed], ["entry", entry], ["source", source]]) if (typeof v !== "string" || !v) throw new Error(`plantModule: ${name} is required (non-empty text)`);
  const sp = schemaProblems(schema);
  if (sp.length) throw new Error(`plantModule: ${sp[0]}`);
  if (!Number.isInteger(sampleSize) || sampleSize < 1) throw new Error("plantModule: sampleSize is required");
  const inputs = sampleInputs(schema, seededRandom(`${seed}|inputs|${module_id}`), sampleSize);
  const rp = referenceProblems({ source, entry, inputs, timeoutMs });
  if (rp.length) throw new Error(`plantModule: reference not usable: ${rp[0]}`);
  const ref = evaluate({ source, entry, inputs, timeoutMs });
  const exposure = (site) => {
    const version = applyFaults(source, [site]);
    if (purityProblems(version).length) return { exposed: 0, sampled: inputs.length, reason: "the fault makes the module impure" };
    const out = evaluate({ source: version, entry, inputs, timeoutMs });
    // A fault that breaks loading, throws, hangs or returns an inexact value anywhere is not a rule fault: reject it.
    if (out.some((x) => x.includes('"__failed"'))) return { exposed: 0, sampled: inputs.length, reason: "the fault breaks the module (throws, hangs or inexact output) on a sampled input" };
    const hit = out.map((x, j) => (x !== ref[j] ? j : -1)).filter((j) => j >= 0);
    return { exposed: hit.length, sampled: inputs.length, witness: hit.length ? inputs[hit[0]] : null };
  };
  const { faults, rejected } = planFaults({ source, seed, K, maxExposureRate, exposure });
  const delivered = applyFaults(source, faults);
  const { key, key_sha256 } = buildKey({ module_id, source, seed, faults, test_only });
  const singles = Object.fromEntries(faults.map((f) => [f.id, applyFaults(source, [f])]));
  // How often faults hide each other in the delivered file, on the same sample (terms, consistency check 3).
  const del = evaluate({ source: delivered, entry, inputs, timeoutMs });
  const single = Object.fromEntries(faults.map((f) => [f.id, evaluate({ source: singles[f.id], entry, inputs, timeoutMs })]));
  let masked = 0, exposing = 0;
  inputs.forEach((_, j) => { const any = faults.some((f) => single[f.id][j] !== ref[j]); if (any) { exposing++; if (del[j] === ref[j]) masked++; } });
  return { key, key_sha256, delivered, delivered_sha256: sha256(delivered), singles, rejected, masking: { inputs_exposing_a_single_fault: exposing, of_which_delivered_equals_reference: masked, sampled: inputs.length } };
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
