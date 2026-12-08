#!/usr/bin/env node
// crux-rerun-score/1.0: the scorer entry point for the crux rerun (Dot's condition 3, OMN-FP-1796683645951-3981da2d).
// $0: no model call, no key, no network. It never changes crux-check/1.0 (scripts/crux-check.mjs, scripts/lib/crux-core.mjs)
// and never writes into a run folder: every output goes to a NEW --out folder.
// Run: node scripts/crux-rerun-score.mjs <mode> ... (without the repo's npm dependencies installed, add
// --import ./scripts/lib/register-mem-blob.mjs, since api/_work.js imports @vercel/blob; nothing here touches a store).
//
//   1. bind   --inputs <curator-inputs.json> --out <dir>             BEFORE the paid run. Checks by sha256 the reconcile
//             table, crux-core (the registered normalization: parseDecision, majority), crux-reconcile-adapter/1.1 and
//             its suite, and the curator's inputs; writes binding.json. Nothing is scored.
//   2. check  --binding <binding.json> --run <crux-check run dir> --out <dir> [--baseline-replies <replies.jsonl>]
//             [--reproduce <receipt.json>]   re-binds (refuses if any bound byte or input changed), reads replies.jsonl
//             as explicit run records, scores through the adapter, writes score.json and receipt.json (verifier-receipt
//             /1.0, method crux-check/1.0, as scripts/crux-check.mjs writes it). An advance needs --baseline-replies.
//   3. table  --binding <binding.json> --replies <table replies.jsonl> --out <dir>   the reconcile table: each reply is
//             {column, label, run, ok, decision}, with arm "accounted" on Codex's X1/X2 control calls. Writes
//             table-score.json (not a verifier receipt: the table has no registered verifier).
//
// Curator inputs, both REQUIRED, no default (research/open-work/crux-check/rerun/curator-inputs.TEMPLATE.json):
//   verdict_precedence  LEAD (OMN-FP-1796588613278-b1dc69c9) | INCONCLUSIVE (OMN-FP-1796588638629-ac6fe34f; crux-reconcile/1.1)
//   x_control_policy    column-check-only | accounted-control-must-hold
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import * as X from "./lib/crux-core.mjs";
import * as A from "./lib/crux-reconcile-adapter.mjs";
import { seal, mintReceiptId, validateReceipt } from "../api/_work.js";

export const ENTRY_VERSION = "crux-rerun-score/1.0";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const fail = (msg) => { throw new Error(`${ENTRY_VERSION}: refused: ${msg}`); };

/** What a rerun is bound to. Changing any of these bytes changes this file, so the binding cannot drift silently. */
export const BOUND_FILES = Object.freeze([
  { name: "reconcile table", path: "research/open-work/crux-check/reconcile-v1/TABLE.json", sha256: "c5caaf7815eeb0b3015da67da0ecdf6871fb7516c97a244a17ffcec00ef17f50" },
  { name: "normalization (crux-check/1.0 core)", path: "scripts/lib/crux-core.mjs", sha256: "ad15a893b4dfcaff848feb1e26f81cf24a101f3996bbeabcaf49989638e460d1" },
  { name: "adapter", path: "scripts/lib/crux-reconcile-adapter.mjs", sha256: "bf437f3482de2ab2f6d7882b6d52a1ff61aab5b38bca7beb804a939490f89759" },
  { name: "adapter suite", path: "scripts/test-crux-reconcile-adapter.mjs", sha256: "d01c3df401cbad85fc8a55aa85bd7188ccb2d149145939702a6d227820189c49" },
]);
export const BOUND_RULES = Object.freeze({
  core_rules_version: "crux-check/1.0", core_rules_sha256: "94712f5b46916d425c0d8f7ca079b097ed7e009be4ccf45f06507d69e280fbb3",
  adapter_version: "crux-reconcile-adapter/1.1", adapter_sha256: "da0e013f2e18ecf00519957558c6858eb7301e3b9995c5113265fbf371c8eecb",
});
export const CURATOR_INPUTS = Object.freeze({
  verdict_precedence: {
    LEAD: "OMN-FP-1796588613278-b1dc69c9: P1-P5; one exact fit with a rival at m = 1 is LEAD",
    INCONCLUSIVE: "OMN-FP-1796588638629-ac6fe34f as crux-reconcile/1.1 (OMN-FP-1796606153741-46abe995): steps 1-4; that case is INCONCLUSIVE (margin)",
  },
  x_control_policy: {
    "column-check-only": "X1 and X2 are gated by the column check only, like every other column",
    "accounted-control-must-hold": "a failed or missing control makes that X column not clear: Grok's and DeepSeek's accounted-arm cell for that case must each be a clear DO NOT INTERVENE (2 of 3), as all three forecasts in Codex's lock OMN-FP-1796488183732-a1f81775 predict ('If an accounted control disagrees, report control failure')",
  },
});
const X_COLUMNS = ["X1", "X2"], X_CONTROL_MODELS = ["Grok", "DeepSeek"];

/** The curator's inputs: every one must be set to a listed value; nothing defaults. */
export function checkInputs(inputs) {
  if (!inputs || typeof inputs !== "object" || Array.isArray(inputs)) fail("curator inputs: not an object");
  const allowed = ["schema", "set_by", "set_at", ...Object.keys(CURATOR_INPUTS)];
  for (const k of Object.keys(inputs)) if (!allowed.includes(k)) fail(`curator inputs: unknown field ${k}`);
  if (inputs.schema !== "crux-rerun-inputs/1.0") fail("curator inputs: schema must be crux-rerun-inputs/1.0");
  for (const k of ["set_by", "set_at"]) if (typeof inputs[k] !== "string" || !inputs[k].trim()) fail(`curator inputs: ${k} is not set`);
  for (const [k, opts] of Object.entries(CURATOR_INPUTS)) {
    if (inputs[k] == null || inputs[k] === "") fail(`curator input ${k} is not set; it has no default (one of: ${Object.keys(opts).join(", ")})`);
    if (typeof inputs[k] !== "string") fail(`curator input ${k} = ${JSON.stringify(inputs[k])} is not a string; it must be one of: ${Object.keys(opts).join(", ")}`);
    if (!Object.hasOwn(opts, inputs[k])) fail(`curator input ${k} = ${JSON.stringify(inputs[k])} is not one of: ${Object.keys(opts).join(", ")}`);
  }
  return { schema: inputs.schema, set_by: inputs.set_by, set_at: inputs.set_at, verdict_precedence: inputs.verdict_precedence, x_control_policy: inputs.x_control_policy };
}

/** Check every bound byte and rule, then the inputs. Returns the binding; throws before anything is scored. */
export function bind(inputs, { root = ROOT } = {}) {
  const files = BOUND_FILES.map((f) => {
    const got = sha(fs.readFileSync(path.join(root, f.path)));
    if (got !== f.sha256) fail(`${f.name} ${f.path} has sha256 ${got}, bound ${f.sha256}`);
    return { ...f };
  });
  const rules = { core_rules_version: X.CRUX_RULES_VERSION, core_rules_sha256: X.RULES_SHA256, adapter_version: A.ADAPTER_VERSION, adapter_sha256: A.ADAPTER_SHA256 };
  for (const [k, v] of Object.entries(BOUND_RULES)) if (rules[k] !== v) fail(`${k} is ${rules[k]}, bound ${v}`);
  const body = { schema: "crux-rerun-binding/1.0", entry: { version: ENTRY_VERSION, path: "scripts/crux-rerun-score.mjs", sha256: sha(fs.readFileSync(fileURLToPath(import.meta.url))) }, files, rules, curator_inputs: checkInputs(inputs) };
  return { ...body, binding_sha256: sha(JSON.stringify(body)) };
}
/** A binding written before the run must equal the one recomputed now. */
export function rebind(saved, opts) {
  const now = bind(saved?.curator_inputs, opts);
  if (saved?.binding_sha256 !== now.binding_sha256 || JSON.stringify({ ...saved, binding_sha256: 0 }) !== JSON.stringify({ ...now, binding_sha256: 0 })) fail(`binding changed since it was written (saved ${saved?.binding_sha256}, now ${now.binding_sha256})`);
  return now;
}

const readJsonl = (f) => fs.readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l, i) => { try { return JSON.parse(l); } catch { return fail(`${f} line ${i + 1} is not JSON`); } });

/** Score a crux-check run from its replies (explicit run records) and seal the receipt crux-check/1.0 writes. */
export function scoreCheck({ binding, proposalFile, replies, baselineReplies = null, runId, executedAt, idBytes }) {
  if (!binding?.binding_sha256) fail("no binding");
  const { proposal, footprint_id, content_sha256, claim_event_id } = proposalFile;
  if (!proposal?.ok) fail("proposal.json holds no valid proposal");
  const cells = A.cellRecordsFromReplies(replies);
  let score;
  if (proposal.kind === "elimination") score = A.scoreElimination({ cells });
  else if (proposal.kind === "advance") {
    if (!baselineReplies) fail("an advance is scored against a baseline: pass --baseline-replies");
    score = A.scoreAdvance(proposal, { baseline: A.baselineRecordsFromReplies(baselineReplies), cells });
  } else fail(`unknown proposal kind ${proposal.kind}`);
  const costUsd = replies.reduce((s, r) => s + (r.cost_usd || 0), 0);
  const body = { ...X.receiptBody(score, { claimEventId: claim_event_id, footprintId: footprint_id, contentSha256: content_sha256, executedAt, costUsd, runId }), id: mintReceiptId(Date.parse(executedAt), idBytes) };
  const errors = validateReceipt(body);
  if (errors.length) fail(`receipt invalid: ${errors.join("; ")}`);
  return { score: { ...score, binding_sha256: binding.binding_sha256 }, receipt: seal(body) };
}

/** X1/X2 columns the curator's control policy rules not clear. */
export function controlRuling(policy, controls) {
  if (policy === "column-check-only") return [];
  if (policy !== "accounted-control-must-hold") return fail(`x_control_policy ${policy}`);
  return X_COLUMNS.filter((col) => X_CONTROL_MODELS.some((l) => A.cellOf(A.toSlots(controls?.[col]?.[l] ?? null, `${col} accounted ${l}`)) !== X.NOT_INTERVENE));
}

/** The verdict under the curator's precedence: the two filed rules, each first-match. Eliminations never depend on it. */
export function verdict(precedence, c, accounts) {
  const fit = accounts.filter((a) => a.m === 0).map((a) => a.account), one = accounts.filter((a) => a.m === 1).map((a) => a.account);
  if (c < 12) return { word: "INCONCLUSIVE", reason: "coverage", named: [] };
  if (!fit.length) return { word: "UNEXPLAINED", named: [] };
  if (fit.length >= 2) return { word: "TIE", named: fit };
  if (!one.length) return { word: "WIN", named: fit };
  if (precedence === "LEAD") return { word: "LEAD", named: fit, one_miss: one };
  if (precedence === "INCONCLUSIVE") return { word: "INCONCLUSIVE", reason: "margin", named: fit, one_miss: one };
  return fail(`verdict_precedence ${precedence}`);
}

/** Score the reconcile table from its replies. */
export function scoreTableRun({ binding, table, replies }) {
  if (!binding?.binding_sha256) fail("no binding");
  if (!Array.isArray(replies)) fail("replies: not a list");
  const own = [], controls = {};
  for (const r of replies) {
    if (r?.arm === "accounted") {
      if (!X_COLUMNS.includes(r.column) || !X_CONTROL_MODELS.includes(r.label)) fail(`accounted-arm reply on ${r.column} ${r.label}: only X1/X2, Grok/DeepSeek`);
      ((controls[r.column] ||= {})[r.label] ||= []).push(r);
    } else if (r?.arm != null) fail(`reply arm ${JSON.stringify(r.arm)}: only "accounted" is known`);
    else own.push(r);
  }
  const { x_control_policy: policy, verdict_precedence: precedence } = binding.curator_inputs;
  const notClear = controlRuling(policy, controls);
  const s = A.scoreTable(table, A.observationsFromReplies(table, own), { notClear });
  const v = verdict(precedence, s.c, s.accounts);
  const out = { schema: "crux-rerun-table-score/1.0", binding_sha256: binding.binding_sha256, curator_inputs: binding.curator_inputs, not_clear_by_control_policy: notClear, columns: s.columns, c: s.c, accounts: s.accounts, eliminated: s.eliminated, verdict: v, adapter: s.adapter };
  if (precedence === "LEAD") { // P5 also names any clear cell that no account predicted (empty on this table)
    const names = s.columns.flatMap((col) => ["Grok", "DeepSeek"].map((l, j) => ({ name: `${col.id} ${l}`, clear: col.cells[j] !== A.NC })));
    out.unpredicted_clear_cells = names.filter((x) => x.clear && s.accounts.every((a) => a.missed.includes(x.name))).map((x) => x.name);
  }
  return out;
}

// ── CLI ─────────────────────────────────────────────────────────────────────────────────────────────
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const argv = process.argv.slice(2), mode = argv[0];
  const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const need = (k) => val(k) || fail(`pass ${k}`);
  const writeJson = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 1) + "\n");
  const outDir = () => {
    const d = path.resolve(need("--out"));
    if (fs.existsSync(d) && fs.readdirSync(d).length) fail(`--out ${d} is not empty: outputs go to a new folder, nothing is overwritten`);
    for (const k of ["--run"]) if (val(k) && path.resolve(val(k)) === d) fail("--out must not be the run folder");
    fs.mkdirSync(d, { recursive: true });
    return d;
  };
  try {
    if (mode === "bind") {
      const b = bind(JSON.parse(fs.readFileSync(need("--inputs"), "utf8")));
      const d = outDir();
      writeJson(path.join(d, "binding.json"), b);
      console.log(`Bound ${b.binding_sha256}: ${b.files.map((f) => `${f.path} ${f.sha256.slice(0, 12)}…`).join(", ")}; precedence ${b.curator_inputs.verdict_precedence}; X1/X2 ${b.curator_inputs.x_control_policy}. Nothing scored.`);
    } else if (mode === "check") {
      const binding = rebind(JSON.parse(fs.readFileSync(need("--binding"), "utf8")));
      const run = path.resolve(need("--run"));
      const proposalFile = JSON.parse(fs.readFileSync(path.join(run, "proposal.json"), "utf8"));
      const replies = readJsonl(path.join(run, "replies.jsonl"));
      const baselineReplies = val("--baseline-replies") ? readJsonl(val("--baseline-replies")) : null;
      const repro = val("--reproduce") ? JSON.parse(fs.readFileSync(val("--reproduce"), "utf8")) : null;
      const executedAt = repro?.executed_at || new Date().toISOString();
      const idBytes = repro ? Buffer.from(repro.id.slice(-8), "hex") : randomBytes(4);
      const { score, receipt } = scoreCheck({ binding, proposalFile, replies, baselineReplies, runId: path.basename(run), executedAt, idBytes });
      const d = outDir();
      writeJson(path.join(d, "binding.json"), binding);
      writeJson(path.join(d, "score.json"), score);
      writeJson(path.join(d, "receipt.json"), receipt);
      const { adapter, binding_sha256, ...plain } = score; void adapter; void binding_sha256;
      const runScore = fs.existsSync(path.join(run, "score.json")) ? JSON.parse(fs.readFileSync(path.join(run, "score.json"), "utf8")) : null;
      console.log(`Result: ${score.result.toUpperCase()}. ${score.reasons.join("; ")}. Receipt ${receipt.id}, content_sha256 ${receipt.integrity.content_sha256}.`);
      if (runScore) console.log(`Same score as the run's own score.json: ${JSON.stringify(plain) === JSON.stringify(runScore)}`);
      if (repro) {
        const same = JSON.stringify(receipt) === JSON.stringify(repro);
        console.log(`Reproduces ${repro.id}: ${same}`);
        if (!same) process.exitCode = 1;
      }
    } else if (mode === "table") {
      const binding = rebind(JSON.parse(fs.readFileSync(need("--binding"), "utf8")));
      const table = JSON.parse(fs.readFileSync(path.join(ROOT, BOUND_FILES[0].path), "utf8"));
      const out = scoreTableRun({ binding, table, replies: readJsonl(need("--replies")) });
      const d = outDir();
      writeJson(path.join(d, "binding.json"), binding);
      writeJson(path.join(d, "table-score.json"), out);
      console.log(`c = ${out.c}; m = ${out.accounts.map((a) => `${a.account} ${a.m}`).join(", ")}; eliminated ${out.eliminated.join(", ") || "none"}; verdict ${out.verdict.word}${out.verdict.reason ? ` (${out.verdict.reason})` : ""} ${out.verdict.named.join(", ")}.`);
    } else {
      console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1).filter((l, i, all) => all.slice(0, i + 1).every((x) => x.startsWith("//"))).join("\n"));
      process.exitCode = mode ? 2 : 0;
    }
  } catch (err) { console.error(`error: ${err.message}`); process.exitCode = 1; }
}
