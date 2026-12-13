#!/usr/bin/env node
// receipt-replay-save/1: the step that saves ONE receipt's public inputs as a receipt-replay-bundle/1 folder that the
// frozen checker (scripts/receipt-replay-check.mjs at 4d45e1f3b6cc288bab922ff565e56830a7a80720) reads.
// Open Work OMN-WORK-1797116463362-bd01c71a, milestone 3. Built by Claude (Anthropic, Claude chat; Claude Opus 5.5),
// round 31 item 9A, curator-prompted; initiated by xz. $0: no model call, no key. This file is NOT frozen (revision 2:
// the bundle saver is outside the freeze; every saved file is checked by sha256 against its public pin by the checker).
//
// It reads the PUBLIC RECORD ONLY:
//   the engine packet   GET <engine>/api/open-work?id=<problem>      header x-omnarai-self: 1
//   each input file     GET https://raw.githubusercontent.com/<repo>/<40-hex commit>/<path>
//
// What it does with each answer (Omnai's B1, revision 2: a halted replay is not a negative row):
//   HTTP 200             the bytes are saved as served; bundle.json records their sha256
//   HTTP 404             the file is declared missing, with every URL tried (the checker then writes CANNOT REPRODUCE)
//   anything else        a network failure, a timeout, a server error (5xx) or any other status: NOT declared missing.
//                        The save stops and returns a halt: {schema receipt-replay-halt/1, receipt_id, step,
//                        url_or_command, error}. A halt is not an answer and gets no receipt.
//
// Which files a receipt needs is not guessed. The roles come from the frozen comparison rule (verifiers.<id>.inputs, and
// the receipt's profile .require); the path of each role is derived below from the sample line's run_files.paths (a run
// file must sit in a folder or path the sample line lists) or, for verifier code, from the rule's rule_source (its
// commit). A role this file cannot derive is a refusal (exit 2), a fault in the saver, never a row.
//
// Usage (one sample line; the run script receipt-replay-run.mjs calls saveBundle() for every line):
//   node scripts/receipt-replay-save.mjs --sample <sample.jsonl> --line <n, 1-based> --rules <comparison-rule.json>
//        --out <new empty dir> [--test-only]
// Exit 0: a bundle was written. Exit 3: halted (HALTED.json written in --out). Exit 2: refused, nothing written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sha256, strictParse, Refusal } from "./receipt-replay-check.mjs";

export const SAVER_VERSION = "receipt-replay-save/1";
export const HALT_SCHEMA = "receipt-replay-halt/1";
export const PUBLIC_ENGINE = "https://engine.omnarai.org";
export const PUBLIC_REPO = "justjlee/omnarai-memory-engine";
export const DEFAULT_TIMEOUT_MS = 30000;

const HEX40 = /^[0-9a-f]{40}$/;
const RECEIPT_ID = /^OMN-VR-\d{13}-[0-9a-f]{8}$/;
const WORK_ID = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/;
const refuse = (msg) => { throw new Refusal(`${SAVER_VERSION}: refused: ${msg}`); };

// ── Where each role's file is, per verifier ─────────────────────────────────────────────────────────────────────────
// code(role, path):          verifier code; its commit is the rule's rule_source commit for that path (the rule's own
//                            pin), or the run commit when the rule names none (only the TEST-ONLY verifier).
// listed(role, path):        a file the sample line lists by name in run_files.paths, at the run commit.
// inFolder(role, dir, file): a file inside a folder the sample line lists in run_files.paths, at the run commit.
// run(role, file):           a file inside the receipt's run folder (run_files.paths[0], which must end with "/").
const code = (role, p) => ({ role, kind: "code", path: p });
const listed = (role, p) => ({ role, kind: "listed", path: p });
const inFolder = (role, dir, file) => ({ role, kind: "folder", dir, file });
const run = (role, file) => ({ role, kind: "run", file });
const BASELINE = "research/open-work/crux-check/baseline-2026-11-24/";

export const PLANS = {
  "legibility-001": () => [
    code("core", "scripts/lib/q5-legibility-core.mjs"),
    listed("key", "docs/q5-legibility/key/key-v3.canonical.json"),
    inFolder("scored_phase1", "analysis/q5-legibility/phase1/", "scored.json"),
    inFolder("scored_phase1_rerun", "analysis/q5-legibility/phase1-rerun/", "scored.json"),
    inFolder("results", "analysis/q5-legibility/phase1-combined/", "results.json"),
  ],
  "legibility-001-rerun": () => [
    code("core", "scripts/lib/q5-legibility-core.mjs"),
    listed("key", "docs/q5-legibility/key/key-v3.canonical.json"),
    inFolder("scored", "analysis/q5-legibility/phase2/", "scored.json"),
    inFolder("results", "analysis/q5-legibility/phase2/", "results.json"),
  ],
  "crux-reask": (profile) => {
    const common = [code("core", "scripts/lib/crux-core.mjs"), run("replies", "replies.jsonl"), run("proposal", "proposal.json")];
    if (profile === "direct-elimination") return [...common, run("score", "score.json"), run("cells", "cells.json")];
    if (profile === "direct-advance") return [...common, run("score", "score.json"), run("cells", "cells.json"), inFolder("baseline_replies", BASELINE, "replies.jsonl")];
    if (profile === "bound-advance") return [...common, run("score", "rerun-score/score.json"), run("binding", "rerun-score/binding.json"), code("adapter", "scripts/lib/crux-reconcile-adapter.mjs"), inFolder("baseline_replies", BASELINE, "replies.jsonl")];
    return null;
  },
  // TEST-ONLY synthetic verifier (scripts/fixtures/receipt-replay/comparison-rule.TEST-ONLY.json); refused on the real path.
  "test-sum-001": () => [code("rule", "research/open-work/receipt-replay/test-only/test-sum-rule.mjs"), run("data", "data.json"), run("results", "results.json")],
};
const TEST_ONLY_VERIFIERS = new Set(["test-sum-001"]);

/** The sample line, checked. A malformed line is refused (it is the frozen sample's fault or the caller's, never a row). */
export function parseSampleLine(text, where) {
  const l = strictParse(text, where);
  if (!l || typeof l !== "object" || Array.isArray(l)) refuse(`${where}: not an object`);
  if (!RECEIPT_ID.test(l.receipt_id || "")) refuse(`${where}: receipt_id must be an OMN-VR id`);
  if (!WORK_ID.test(l.problem_id || "")) refuse(`${where}: problem_id must be an OMN-WORK id`);
  if (typeof l.verifier_id !== "string" || !l.verifier_id) refuse(`${where}: verifier_id required`);
  if (!l.run_files || !HEX40.test(l.run_files.commit || "")) refuse(`${where}: run_files.commit must be a full 40-hex commit`);
  if (!Array.isArray(l.run_files.paths) || !l.run_files.paths.length || !l.run_files.paths.every((p) => typeof p === "string")) refuse(`${where}: run_files.paths must be a non-empty list`);
  return l;
}

/** Every input this receipt needs: [{role, path, commit}], in the order the plan lists them. Refuses what it cannot derive. */
export function planInputs(line, rules, { testOnly }) {
  const vid = line.verifier_id;
  if (TEST_ONLY_VERIFIERS.has(vid) && !testOnly) refuse(`verifier ${vid} is TEST-ONLY and is refused on the real path (V4)`);
  if (!testOnly && line.test_only) refuse(`a TEST-ONLY sample line is refused on the real path (V4)`);
  if (testOnly && !line.test_only) refuse(`--test-only runs only sample lines marked test_only`);
  const v = rules.verifiers?.[vid];
  if (!v) refuse(`the comparison rule has no entry for verifier ${vid}`);
  const profile = v.profiles ? v.receipts?.[line.receipt_id] : null;
  if (v.profiles && !profile) refuse(`the comparison rule names no profile for receipt ${line.receipt_id}`);
  const plan = PLANS[vid]?.(profile);
  if (!plan) refuse(`this saver has no plan for verifier ${vid}${profile ? ` profile ${profile}` : ""}`);
  const C = line.run_files.commit;
  const paths = line.run_files.paths;
  const runDir = paths[0];
  const out = plan.map((p) => {
    if (p.kind === "code") {
      const src = (v.rule_source || []).find((s) => s.path === p.path);
      if (!src) refuse(`${vid}: ${p.role} (${p.path}) is not named in the rule's rule_source`);
      if (src.commit !== undefined && !HEX40.test(src.commit)) refuse(`${vid}: rule_source commit for ${p.path} is not 40-hex`);
      return { role: p.role, path: p.path, commit: src.commit || C };
    }
    if (p.kind === "listed") { if (!paths.includes(p.path)) refuse(`${line.receipt_id}: ${p.role} (${p.path}) is not in the sample line's run_files.paths`); return { role: p.role, path: p.path, commit: C }; }
    if (p.kind === "folder") { if (!paths.includes(p.dir)) refuse(`${line.receipt_id}: ${p.role}'s folder ${p.dir} is not in the sample line's run_files.paths`); return { role: p.role, path: p.dir + p.file, commit: C }; }
    if (!runDir.endsWith("/")) refuse(`${line.receipt_id}: run_files.paths[0] (${runDir}) is not a run folder`);
    return { role: p.role, path: runDir + p.file, commit: C };
  });
  // Every role the checker will require must be planned: the rule's required inputs plus the profile's require.
  const required = [...v.inputs.filter((x) => x.required !== false).map((x) => x.role), ...((profile && v.profiles[profile].require) || [])];
  for (const r of required) if (!out.some((x) => x.role === r)) refuse(`${vid}: the rule requires input ${r}; this saver's plan has none`);
  return { profile, inputs: out };
}

export const packetUrl = (engine, problemId) => `${engine}/api/open-work?id=${problemId}`;
export const rawUrl = (repo, commit, p) => `https://raw.githubusercontent.com/${repo}/${commit}/${p}`;

/** One GET. Returns {bytes} on 200, {missing: true} on 404, {halt: "<cause>"} on anything else. Never throws. */
export async function getPublic(fetchImpl, url, { headers = {}, timeoutMs }) {
  // A plain (ref'd) timer, not AbortSignal.timeout(): the latter does not keep the process alive, so a stalled request
  // with nothing else pending would end the process with no HALTED.json instead of halting the run.
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new DOMException(`timeout after ${timeoutMs} ms`, "TimeoutError")), timeoutMs);
  const timedOut = () => ctl.signal.aborted;
  try {
    let res;
    try {
      res = await fetchImpl(url, { headers, redirect: "follow", signal: ctl.signal });
    } catch (e) {
      return { halt: timedOut() ? `timeout after ${timeoutMs} ms` : `network failure: ${e?.message || e}` };
    }
    if (res.status === 404) return { missing: true };
    if (res.status !== 200) return { halt: res.status >= 500 ? `server error: HTTP ${res.status}` : `HTTP ${res.status} (neither 200 nor 404: not evidence that the file is missing)` };
    try {
      return { bytes: Buffer.from(await res.arrayBuffer()) };
    } catch (e) {
      return { halt: timedOut() ? `timeout after ${timeoutMs} ms (reading the body)` : `network failure reading the body: ${e?.message || e}` };
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Saves one receipt's bundle into outDir (created; must not exist or be empty). Returns
 *   {bundle: <dir>, manifest_sha256}   when a bundle was written (inputs may be declared missing: that is a row, later)
 *   {halt: {schema, receipt_id, step, url_or_command, error}}   when the save stopped; nothing under outDir is a bundle
 * bundle.json holds no time, so two saves of the same record are byte-identical.
 */
export async function saveBundle({ line, rules, outDir, fetchImpl = globalThis.fetch, engine = PUBLIC_ENGINE, repo = PUBLIC_REPO, testOnly = false, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  if (!/^https:\/\//.test(engine)) refuse("engine must be an https URL");
  const { inputs: plan } = planInputs(line, rules, { testOnly });
  if (fs.existsSync(outDir) && fs.readdirSync(outDir).length) refuse(`${outDir} is not empty`);
  fs.mkdirSync(outDir, { recursive: true });
  const halt = (step, url, error) => ({ halt: { schema: HALT_SCHEMA, receipt_id: line.receipt_id, step, url_or_command: url, error } });

  const pUrl = packetUrl(engine, line.problem_id);
  const pk = await getPublic(fetchImpl, pUrl, { headers: { "x-omnarai-self": "1" }, timeoutMs });
  if (pk.halt) return halt("save:packet", pUrl, pk.halt);
  const packet = pk.missing ? { url: pUrl, missing: true, looked_at: [pUrl] } : { url: pUrl, file: "packet.json", sha256: sha256(pk.bytes) };
  if (!pk.missing) fs.writeFileSync(path.join(outDir, "packet.json"), pk.bytes);

  const inputs = [];
  for (const x of plan) {
    const url = rawUrl(repo, x.commit, x.path);
    const r = await getPublic(fetchImpl, url, { timeoutMs });
    if (r.halt) return halt(`save:input:${x.role}`, url, r.halt);
    if (r.missing) { inputs.push({ role: x.role, path: x.path, commit: x.commit, missing: true, looked_at: [url] }); continue; }
    const f = path.join(outDir, "files", x.path);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, r.bytes);
    inputs.push({ role: x.role, path: x.path, commit: x.commit, sha256: sha256(r.bytes), url });
  }
  const bundle = {
    schema: "receipt-replay-bundle/1", ...(testOnly ? { test_only: true } : {}), receipt_id: line.receipt_id,
    saved_by: SAVER_VERSION,
    note: `inputs derived from the frozen comparison rule and the sample line's run_files (commit ${line.run_files.commit}); HTTP 404 = declared missing`,
    packet, repository: { url: `https://github.com/${repo}`, commit: line.run_files.commit }, inputs,
  };
  const text = `${JSON.stringify(bundle, null, 1)}\n`;
  fs.writeFileSync(path.join(outDir, "bundle.json"), text);
  return { bundle: outDir, manifest_sha256: sha256(text) };
}

// ── CLI ────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function main(argv) {
  const known = ["--sample", "--line", "--rules", "--out", "--test-only"];
  for (const a of argv) if (a.startsWith("--") && !known.includes(a)) refuse(`unknown option ${a}`);
  const arg = (k) => { const i = argv.indexOf(k); return i > -1 ? argv[i + 1] : undefined; };
  for (const k of ["--sample", "--line", "--rules", "--out"]) if (!arg(k)) refuse(`${k} is required; it has no default (V7)`);
  const lines = fs.readFileSync(arg("--sample"), "utf8").split("\n").filter((s) => s.trim());
  const n = Number(arg("--line"));
  if (!Number.isInteger(n) || n < 1 || n > lines.length) refuse(`--line must be 1..${lines.length}`);
  const testOnly = argv.includes("--test-only");
  const line = parseSampleLine(lines[n - 1], `${arg("--sample")} line ${n}`);
  const rules = strictParse(fs.readFileSync(arg("--rules"), "utf8"), arg("--rules"));
  const r = await saveBundle({ line, rules, outDir: arg("--out"), testOnly });
  if (r.halt) { fs.writeFileSync(path.join(arg("--out"), "HALTED.json"), `${JSON.stringify(r.halt, null, 1)}\n`); process.stderr.write(`${SAVER_VERSION}: halted at ${r.halt.step}: ${r.halt.error}\n`); process.exit(3); }
  process.stdout.write(`${r.bundle} ${r.manifest_sha256}\n`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main(process.argv.slice(2)).catch((e) => { process.stderr.write(`${e instanceof Refusal ? e.message : `${SAVER_VERSION}: refused: ${e.stack || e}`}\n`); process.exit(2); });
}
