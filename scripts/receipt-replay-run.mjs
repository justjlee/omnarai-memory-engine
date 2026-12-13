#!/usr/bin/env node
// receipt-replay-run/1: milestone 3's replay run. For every line of the frozen sample, in the sample's order: save the
// receipt's public inputs (receipt-replay-save.mjs), then run the FROZEN checker on that bundle; write the run folder in
// THE RUN FILES FORMAT (round 31):
//   rows.jsonl   one line per sample line, in order: exactly the line the frozen checker prints (receipt-replay-row/1)
//   run.json     {schema receipt-replay-run/1, sample_sha256, rule_sha256, checker_commit, checker_sha256,
//                 bundles: [{receipt_id, manifest_sha256}], rows_sha256, started_at, finished_at, result}
//                 result: "pass" when every row is REPRODUCED, "fail" when at least one is MISMATCH or CANNOT REPRODUCE
//   HALTED.json  INSTEAD of rows.jsonl and run.json when the run stopped (network failure, timeout, server error, a
//                redirect, a non-200 engine packet, a checker refusal): {schema receipt-replay-halt/1, receipt_id, step,
//                url_or_command, error}. After a crash (an unexpected error once --out exists) it is {..., step "crash",
//                url_or_command (where), error, at (ISO time)}. A halted or crashed run is not an answer and gets no
//                receipt (revision 2; round 32 Buffy 12A B2).
//                rows.jsonl and run.json are written under temporary names in --out and renamed into place only at the
//                very end, run.json last, so a crash cannot leave a complete-looking rows.jsonl without run.json.
//   bundles/     the saved bundles (NN-<receipt id>/), kept in every case so the run can be checked.
// Open Work OMN-WORK-1797116463362-bd01c71a, milestone 3. Built by Claude (Anthropic, Claude chat; Claude Opus 5.5),
// round 31 item 9A, curator-prompted; initiated by xz. $0: no model call, no key.
//
// Before it fetches anything it refuses (exit 2, nothing written) when: the sample, the rule or the checker does not hash
// to the --freeze file's sha256 (the curator's act); --out is not new or empty; a TEST-ONLY freeze, sample or rule is
// used on the real path, or a real one under --test-only (V4); a sample line is malformed or repeats a receipt (V8); a
// line's inputs cannot be derived. It then runs a PREFLIGHT: the frozen checker's own validateRules() on the rule. A
// refusal there means the checker would refuse every bundle, so the run halts at step "preflight" before any fetch.
//
// Usage:
//   node scripts/receipt-replay-run.mjs --sample <frozen sample.jsonl> --rules <frozen comparison-rule.json>
//        --freeze <freeze.json> --out <new dir> [--test-only [--fake-record <record.json>]]
// Every option but the TEST-ONLY ones is required; none has a default (V7). --fake-record serves a TEST-ONLY record from
// local files instead of the network (allowed only with --test-only).
// Exit codes:
//   0  answered (pass or fail): rows.jsonl and run.json written
//   2  refused, nothing written: a refusal (or any error) raised before --out was created
//   3  halted: HALTED.json written (see above). Not an answer.
//   4  stopped, files written; not an answer: an unexpected error after --out was created (an fs error, an unparseable
//      checker line, a bug). HALTED.json has step "crash"; no rows.jsonl or run.json is left in place.
// DO NOT run it on the real sample before receipt-replay-001 is registered: that is milestone 3's registered run.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { sha256, strictParse, canonicalJSON, validateRules, Refusal } from "./receipt-replay-check.mjs";
import { parseSampleLine, planInputs, saveBundle, crashHalt, EXIT, HALT_SCHEMA, PUBLIC_ENGINE, PUBLIC_REPO, DEFAULT_TIMEOUT_MS } from "./receipt-replay-save.mjs";

export const RUN_VERSION = "receipt-replay-run/1";
export const RUN_SCHEMA = "receipt-replay-run/1";
export const FREEZE_SCHEMA = "receipt-replay-freeze/1";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const CHECKER = path.join(ROOT, "scripts/receipt-replay-check.mjs");
const HEX40 = /^[0-9a-f]{40}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const refuse = (msg) => { throw new Refusal(`${RUN_VERSION}: refused: ${msg}`); };

export function readFreeze(file, { testOnly }) {
  const f = strictParse(fs.readFileSync(file, "utf8"), file);
  // DL-0114 (relay #19): also the crediting writer's keys (act_event_id, act_at), so ONE freeze file serves the run and rr-receipt.
  const keys = ["schema", "test_only", "act", "decision", "act_event_id", "act_at", "checker_commit", "checker_sha256", "sample_sha256", "rule_sha256", "note"];
  for (const k of Object.keys(f)) if (!keys.includes(k)) refuse(`${file}: unknown field ${JSON.stringify(k)}`);
  if (f.schema !== FREEZE_SCHEMA) refuse(`${file}: schema must be ${FREEZE_SCHEMA}`);
  if (f.test_only !== undefined && f.test_only !== true) refuse(`${file}: test_only may only be true`);
  if (!testOnly && f.test_only) refuse(`${file}: a TEST-ONLY freeze is refused on the real path (V4)`);
  if (testOnly && !f.test_only) refuse(`${file}: --test-only runs only with a freeze marked test_only`);
  if (!HEX40.test(f.checker_commit || "")) refuse(`${file}: checker_commit must be 40-hex`);
  for (const k of ["checker_sha256", "sample_sha256", "rule_sha256"]) if (!HEX64.test(f[k] || "")) refuse(`${file}: ${k} must be 64-hex (no default, V7)`);
  return f;
}

/**
 * A fetch that serves a TEST-ONLY record from local files: {"<url>": {status, file, redirected?} | {status} | {timeout: true}
 * | {network_error: true}}. redirected: true marks the answer as one a redirect produced (the saver must halt on it).
 */
export function fakeRecordFetch(recordFile) {
  const rec = strictParse(fs.readFileSync(recordFile, "utf8"), recordFile);
  if (rec.test_only !== true) refuse(`${recordFile}: a fake record must be marked test_only`);
  const base = path.dirname(recordFile);
  return async (url, { signal } = {}) => {
    const e = rec.urls?.[url];
    if (!e) return { status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    if (e.timeout) return new Promise((_, rej) => { const fail = () => rej(signal.reason); if (signal.aborted) fail(); else signal.addEventListener("abort", fail); });
    if (e.network_error) throw new TypeError("fetch failed (TEST-ONLY network error)");
    return { status: e.status, redirected: e.redirected === true, url: e.redirected ? `${url}#TEST-ONLY-redirect-target` : url, arrayBuffer: async () => { const b = e.file ? fs.readFileSync(path.join(base, e.file)) : Buffer.alloc(0); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } };
  };
}

/**
 * The run. Returns {result, rows, dir} when answered, {halted} when it stopped, {crashed} (HALTED.json step "crash") on an
 * unexpected error once --out exists; throws Refusal when refused (nothing written). If even HALTED.json cannot be written
 * after a crash, the error is rethrown marked filesWritten (the CLI exits 4, never 2). `now` is injectable so tests can
 * show that only the two times differ between runs.
 */
export async function runReplay({ sampleFile, rulesFile, freezeFile, outDir, testOnly = false, fetchImpl = globalThis.fetch, engine = PUBLIC_ENGINE, repo = PUBLIC_REPO, timeoutMs = DEFAULT_TIMEOUT_MS, now = () => new Date().toISOString() }) {
  for (const [k, v] of Object.entries({ sampleFile, rulesFile, freezeFile, outDir })) if (!v) refuse(`${k} is required; it has no default (V7)`);
  const freeze = readFreeze(freezeFile, { testOnly });
  const sampleBytes = fs.readFileSync(sampleFile), ruleBytes = fs.readFileSync(rulesFile), checkerBytes = fs.readFileSync(CHECKER);
  const got = { sample_sha256: sha256(sampleBytes), rule_sha256: sha256(ruleBytes), checker_sha256: sha256(checkerBytes) };
  for (const [k, v] of Object.entries(got)) if (v !== freeze[k]) refuse(`${k} is ${v}; the freeze names ${freeze[k]} (a changed frozen file is a new milestone 2)`);
  const rules = strictParse(ruleBytes.toString("utf8"), rulesFile);
  if (!testOnly && rules.test_only) refuse("a TEST-ONLY rule is refused on the real path (V4)");
  if (testOnly && rules.test_only !== true) refuse("--test-only runs only with a rule file marked test_only");
  const lines = sampleBytes.toString("utf8").split("\n").filter((s) => s.trim()).map((s, i) => parseSampleLine(s, `${sampleFile} line ${i + 1}`));
  if (!lines.length) refuse("the sample is empty (the terms close the problem as 'nothing to replay'; there is no run)");
  const seen = new Set();
  for (const l of lines) { if (seen.has(l.receipt_id)) refuse(`receipt ${l.receipt_id} appears twice in the sample`); seen.add(l.receipt_id); }
  if (fs.existsSync(outDir) && fs.readdirSync(outDir).length) refuse(`${outDir} is not empty`);
  const started_at = now();

  // Preflight 1: every line's inputs derive (refusal, before anything is written). Preflight 2: the frozen checker's own
  // rule validation (a halt: the frozen pair cannot answer, which is a fact about the run, not about the receipts).
  for (const l of lines) planInputs(l, rules, { testOnly });
  fs.mkdirSync(outDir, { recursive: true });
  const ctx = { receipt_id: null, where: "preflight" };
  try {
    return await runInto({ outDir, rules, rulesFile, lines, freeze, got, testOnly, fetchImpl, engine, repo, timeoutMs, now, started_at, ctx });
  } catch (e) {
    // Buffy 12A B2: an error after --out exists is a crash (exit 4), never "refused". Nothing complete-looking stays.
    try {
      for (const f of [TMP_ROWS, TMP_RUN]) fs.rmSync(path.join(outDir, f), { force: true });
      if (!fs.existsSync(path.join(outDir, "run.json"))) fs.rmSync(path.join(outDir, "rows.jsonl"), { force: true });
    } catch { /* best effort; HALTED.json below still marks the folder as not an answer */ }
    let at; try { at = now(); } catch { at = new Date().toISOString(); }
    const h = crashHalt(ctx.receipt_id, ctx.where, e, at);
    try { fs.writeFileSync(path.join(outDir, "HALTED.json"), `${JSON.stringify(h, null, 1)}\n`); } catch (w) {
      const err = e instanceof Error ? e : new Error(String(e));
      err.message += ` (and HALTED.json could not be written: ${w?.message || w})`;
      err.filesWritten = outDir;
      throw err;
    }
    return { crashed: h, error: e, dir: outDir };
  }
}
const TMP_ROWS = ".rows.jsonl.tmp", TMP_RUN = ".run.json.tmp";

async function runInto({ outDir, rules, rulesFile, lines, freeze, got, testOnly, fetchImpl, engine, repo, timeoutMs, now, started_at, ctx }) {
  const writeHalt = (h) => { fs.writeFileSync(path.join(outDir, "HALTED.json"), `${JSON.stringify(h, null, 1)}\n`); return { halted: h, dir: outDir }; };
  try { validateRules(rules, { testOnly }); } catch (e) {
    return writeHalt({ schema: HALT_SCHEMA, receipt_id: null, step: "preflight", url_or_command: `validateRules(${path.relative(ROOT, rulesFile)}) in ${path.relative(ROOT, CHECKER)} (sha256 ${got.checker_sha256})`, error: e.message });
  }

  const rows = [], bundles = [];
  for (const [i, line] of lines.entries()) {
    ctx.receipt_id = line.receipt_id; ctx.where = `save bundle ${i + 1} of ${lines.length}`;
    const bdir = path.join(outDir, "bundles", `${String(i + 1).padStart(2, "0")}-${line.receipt_id}`);
    const s = await saveBundle({ line, rules, outDir: bdir, fetchImpl, engine, repo, testOnly, timeoutMs });
    if (s.halt) return writeHalt(s.halt);
    bundles.push({ receipt_id: line.receipt_id, manifest_sha256: s.manifest_sha256 });
    const args = [CHECKER, "--bundle", bdir, "--rules", rulesFile, ...(testOnly ? ["--test-only"] : [])];
    ctx.where = `node ${args.map((a) => path.relative(ROOT, a) || a).join(" ")}`;
    const c = spawnSync(process.execPath, args, { encoding: "utf8" });
    const out = c.stdout || "";
    if (c.status !== 0 || out.split("\n").filter(Boolean).length !== 1) {
      return writeHalt({ schema: HALT_SCHEMA, receipt_id: line.receipt_id, step: "check", url_or_command: `node ${args.map((a) => path.relative(ROOT, a) || a).join(" ")}`, error: `exit ${c.status}: ${(c.stderr || out).trim()}` });
    }
    const row = JSON.parse(out);
    if (row.receipt_id !== line.receipt_id) return writeHalt({ schema: HALT_SCHEMA, receipt_id: line.receipt_id, step: "check", url_or_command: "row receipt_id", error: `checker printed a row for ${row.receipt_id}` });
    rows.push({ text: out.endsWith("\n") ? out : `${out}\n`, row: row.row });
  }
  ctx.receipt_id = null; ctx.where = "write rows.jsonl and run.json";
  const rowsText = rows.map((r) => r.text).join("");
  fs.writeFileSync(path.join(outDir, TMP_ROWS), rowsText);
  const result = rows.every((r) => r.row === "REPRODUCED") ? "pass" : "fail";
  const runJson = {
    schema: RUN_SCHEMA, ...(testOnly ? { test_only: true } : {}),
    sample_sha256: got.sample_sha256, rule_sha256: got.rule_sha256, checker_commit: freeze.checker_commit, checker_sha256: got.checker_sha256,
    bundles, rows_sha256: sha256(rowsText), started_at, finished_at: now(), result,
  };
  fs.writeFileSync(path.join(outDir, TMP_RUN), `${JSON.stringify(runJson, null, 1)}\n`);
  // Both complete on disk: rename into place, run.json last (a crash between the two is cleaned up by the caller).
  fs.renameSync(path.join(outDir, TMP_ROWS), path.join(outDir, "rows.jsonl"));
  fs.renameSync(path.join(outDir, TMP_RUN), path.join(outDir, "run.json"));
  return { result, rows: rows.map((r) => r.row), dir: outDir, rows_sha256: runJson.rows_sha256 };
}

// ── CLI ────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function main(argv) {
  const known = ["--sample", "--rules", "--freeze", "--out", "--test-only", "--fake-record"];
  for (const a of argv) if (a.startsWith("--") && !known.includes(a)) refuse(`unknown option ${a}`);
  const arg = (k) => { const i = argv.indexOf(k); return i > -1 ? argv[i + 1] : undefined; };
  const testOnly = argv.includes("--test-only");
  const fake = arg("--fake-record");
  if (fake && !testOnly) refuse("--fake-record is TEST-ONLY: it needs --test-only");
  const r = await runReplay({
    sampleFile: arg("--sample"), rulesFile: arg("--rules"), freezeFile: arg("--freeze"), outDir: arg("--out"), testOnly,
    ...(fake ? { fetchImpl: fakeRecordFetch(fake), engine: "https://engine.test-only.invalid", timeoutMs: 200 } : {}),
  });
  if (r.halted) { process.stderr.write(`${RUN_VERSION}: HALTED at ${r.halted.step} (${r.halted.receipt_id ?? "before any receipt"}): ${r.halted.error}\n`); process.exit(EXIT.halted); }
  if (r.crashed) { process.stderr.write(`${RUN_VERSION}: STOPPED (crash) after files were written; not an answer (HALTED.json, step crash, at ${r.crashed.url_or_command}): ${r.crashed.error}\n${r.error?.stack || ""}\n`); process.exit(EXIT.crashed); }
  process.stdout.write(`${canonicalJSON({ result: r.result, rows: r.rows, rows_sha256: r.rows_sha256, dir: r.dir })}\n`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main(process.argv.slice(2)).catch((e) => {
    if (e?.filesWritten) { process.stderr.write(`${RUN_VERSION}: STOPPED (crash) after files were written; not an answer: ${e.stack || e}\n`); process.exit(EXIT.crashed); }
    process.stderr.write(`${e instanceof Refusal ? e.message : `${RUN_VERSION}: refused, nothing written: ${e.stack || e}`}\n`); process.exit(EXIT.refused);
  });
}
