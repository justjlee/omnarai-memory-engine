#!/usr/bin/env node
// crux-reconcile-score/1.2-draft: a scorer path for the crux reconcile table that reads c_min, and every other curator
// input, from the curator's REGISTRATION file instead of a number in the code (Duet's NOTE N1 on the crux-reconcile/1.2
// PROPOSAL, OMN-FP-1796823120000-d98fa1b1 / -1796823155916-8a7dbb9e; round 15 item 8A). DRAFT, not registered.
// $0: no model call, no key, no network. It never changes a registered byte: crux-rerun-score/1.0
// (scripts/crux-rerun-score.mjs, which keeps `c < 12` for the 1.1 table), crux-core, the adapter and the 1.1 table are
// imported or read, never written. Every output goes to a NEW --out folder.
// Run (without the repo's npm dependencies, add --import ./scripts/lib/register-mem-blob.mjs: crux-rerun-score.mjs
// imports api/_work.js, which imports @vercel/blob; nothing here touches a store):
//
//   1. bind   --registration <registration.json> --out <dir>     BEFORE the paid run. Checks the registration (every
//             field required, no default), the table it names by path and sha256, and by sha256 crux-core, the adapter,
//             its suite, crux-rerun-score/1.0 and this file. Writes binding.json. Nothing is scored.
//   2. table  --binding <binding.json> --replies <replies.jsonl> --out <dir>   re-binds (refuses if any bound byte or
//             the registration changed), reads the replies as raw run records, recomputes every decision from its text,
//             and writes table-score.json: one row per deciding cell, the counts, each account's misses, the verdict.
//
// The registration (schema crux-reconcile-registration/1.2-draft; template beside the 1.2 proposal) holds:
//   registration_ref    where the curator set these values (a decision-log entry or footprint id)
//   registered_by, registered_at (an ISO date-time with Z: every reply must come after it, and after the binding)
//   table {path, sha256}  the table this registration scores; the bytes must hash to sha256
//   scored_columns       the columns whose two deciding cells score (the curator's reading of rule 5 for a 1.1 table;
//                        for a table that marks "scored" on its columns, it must list exactly the columns marked true)
//   c_min                the fewest clear scored cells a WIN needs: an integer from 1 to 2 x scored_columns
//   verdict_precedence   LEAD | INCONCLUSIVE, as crux-rerun-score/1.0 defines them
//   x_control_policy     column-check-only | accounted-control-must-hold, as crux-rerun-score/1.0 defines them
//   prompt_sha256        {<column id>: sha256, "X1:accounted": sha256, "X2:accounted": sha256}: the exact user prompt
//                        of every planned slot (round 16, Dot's D16-1). A column with a premise and a truth must hash
//                        to crux-core's stipulatedPrompt(premise, truth); X1/X2 come from Codex's lock, by the curator.
// No value is chosen here: the template holds null in every curator field, and null is refused.
//
// Custody (Dot's D16-1 and D16-2, round 16): every reply must carry model_id equal to the bound crux-core PANEL's
// model for its label, and prompt_sha256 equal to the registration's hash for its slot; registration_ref must name a
// record (DL-nnnn or an OMN-FP/OMN-WE id), never free text; scoring takes the time it scores at, and a reply dated
// after it is refused. NOT closed here: that the named record really holds these values, and that the replies are the
// run's whole archive. Those need the table runner (not built) to write a run manifest and an archive hash that the
// curator's act records before scoring.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import * as X from "./lib/crux-core.mjs";
import * as A from "./lib/crux-reconcile-adapter.mjs";
import * as R from "./crux-rerun-score.mjs";

export const ENTRY_VERSION = "crux-reconcile-score/1.2-draft";
export const REGISTRATION_SCHEMA = "crux-reconcile-registration/1.2-draft";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SELF = fileURLToPath(import.meta.url);
const TABLE_DIR = "research/open-work/crux-check/";
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const fail = (msg) => { throw new Error(`${ENTRY_VERSION}: refused: ${msg}`); };
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const X_COLUMNS = ["X1", "X2"], X_CONTROL_MODELS = ["Grok", "DeepSeek"], DECIDING = ["Grok", "DeepSeek"];
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

/** Bound besides the table: the registered code this path runs through, unchanged. */
export const BOUND_CODE = Object.freeze([
  ...R.BOUND_FILES.slice(1),
  { name: "crux-rerun-score/1.0 (verdict words, curator input options, control ruling)", path: "scripts/crux-rerun-score.mjs", sha256: "5702f300a2b9ece6fa9b7f220169dffd45cad98e08b02b4dd1741e52786aeef4" },
]);
export const REGISTRATION_FIELDS = Object.freeze(["schema", "registration_ref", "registered_by", "registered_at", "table", "scored_columns", "c_min", "verdict_precedence", "x_control_policy", "prompt_sha256"]);
/** A registration_ref must name a record a reader can open, never free text (D16-2). */
const RECORD_REF = /^(?:DL-\d{4}|OMN-(?:FP|WE)-\d{13}-[0-9a-f]{8})$/;
const HEX64 = /^[0-9a-f]{64}$/;
const PANEL_MODEL = Object.freeze(Object.fromEntries(X.PANEL.map((m) => [m.label, m.model_id])));
/** The prompt a column with a premise and truth must be asked, by the bound crux-core. */
export const columnPrompt = (c) => (typeof c.premise === "string" && (c.truth === "TRUE" || c.truth === "FALSE") ? X.stipulatedPrompt(c.premise, c.truth === "TRUE") : null);
export const slotKey = (column, arm) => (arm === "accounted" ? `${column}:accounted` : column);

// ── strict JSON (V8): a duplicate key is refused, never overwritten as JSON.parse does ─────────────────────────────
export function parseStrictJSON(text, what) {
  if (typeof text !== "string") fail(`${what}: not text`);
  let i = 0;
  const err = (m) => fail(`${what}: ${m} at character ${i}`);
  const STR = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
  const LIT = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null/y;
  const ws = () => { while (i < text.length && " \t\n\r".includes(text[i])) i++; };
  const tok = (re) => { re.lastIndex = i; const m = re.exec(text); if (!m) return null; i += m[0].length; return JSON.parse(m[0]); };
  const value = (depth) => {
    if (depth > 64) err("nested too deep");
    ws();
    const ch = text[i];
    if (ch === "{") {
      i++; const obj = {}; const seen = new Set(); ws();
      if (text[i] === "}") { i++; return obj; }
      for (;;) {
        ws(); if (text[i] !== "\"") err("expected a key");
        const k = tok(STR); if (k === null) err("bad string");
        if (seen.has(k)) fail(`${what}: duplicate key ${JSON.stringify(k)}`);
        seen.add(k); ws(); if (text[i] !== ":") err("expected ':'"); i++;
        Object.defineProperty(obj, k, { value: value(depth + 1), enumerable: true, writable: true, configurable: true });
        ws(); if (text[i] === ",") { i++; continue; } if (text[i] === "}") { i++; return obj; } err("expected ',' or '}'");
      }
    }
    if (ch === "[") {
      i++; const arr = []; ws();
      if (text[i] === "]") { i++; return arr; }
      for (;;) { arr.push(value(depth + 1)); ws(); if (text[i] === ",") { i++; continue; } if (text[i] === "]") { i++; return arr; } err("expected ',' or ']'"); }
    }
    if (ch === "\"") { const s = tok(STR); if (s === null) err("bad string"); return s; }
    const at = i, v = tok(LIT); if (i === at) err("not JSON");
    return v;
  };
  const v = value(0); ws();
  if (i !== text.length) err("trailing text");
  return v;
}
/** replies.jsonl, one strict JSON object per non-empty line. */
export function parseRepliesJsonl(text, what = "replies") {
  if (typeof text !== "string") fail(`${what}: not text`);
  return text.split("\n").map((l, k) => [l, k]).filter(([l]) => l.trim()).map(([l, k]) => parseStrictJSON(l, `${what} line ${k + 1}`));
}

const testOnly = (s) => typeof s === "string" && /^\s*test[-_ ]?only/i.test(s);

/** The registration: every field required, every curator field one of its allowed values, no default (V7, V8, V4). */
export function checkRegistration(reg, { root = ROOT } = {}) {
  if (!isObj(reg)) fail("registration: not an object");
  for (const k of Object.keys(reg)) if (!REGISTRATION_FIELDS.includes(k)) fail(`registration: unknown field ${k}`);
  for (const k of REGISTRATION_FIELDS) if (reg[k] == null || reg[k] === "") fail(`registration: ${k} is not set; it has no default`);
  if (reg.schema !== REGISTRATION_SCHEMA) fail(`registration: schema must be ${REGISTRATION_SCHEMA}`);
  for (const k of ["registration_ref", "registered_by", "registered_at"]) if (typeof reg[k] !== "string" || !reg[k].trim()) fail(`registration: ${k} must be a non-empty string`);
  for (const k of ["registration_ref", "registered_by"]) if (testOnly(reg[k])) fail(`registration: ${k} begins TEST-ONLY; a test registration cannot score a run`);
  if (!RECORD_REF.test(reg.registration_ref)) fail(`registration: registration_ref ${JSON.stringify(reg.registration_ref)} must name a record (DL-nnnn, or an OMN-FP or OMN-WE id), not free text`);
  if (!ISO_Z.test(reg.registered_at) || Number.isNaN(Date.parse(reg.registered_at))) fail(`registration: registered_at ${JSON.stringify(reg.registered_at)} is not an ISO date-time ending in Z (a date alone cannot be ordered against the run)`);

  // the table, pinned by path and bytes (V1, V3)
  if (!isObj(reg.table)) fail("registration: table must be {path, sha256}");
  for (const k of Object.keys(reg.table)) if (!["path", "sha256"].includes(k)) fail(`registration: table.${k} is unknown`);
  const tp = reg.table.path, ts = reg.table.sha256;
  if (typeof tp !== "string" || !tp.startsWith(TABLE_DIR) || !tp.endsWith("/TABLE.json") || tp.split("/").includes("..") || path.isAbsolute(tp)) fail(`registration: table.path ${JSON.stringify(tp)} must be a TABLE.json under ${TABLE_DIR}`);
  if (typeof ts !== "string" || !/^[0-9a-f]{64}$/.test(ts)) fail("registration: table.sha256 must be 64 lowercase hex");
  const bytes = fs.readFileSync(path.join(root, tp));
  if (sha(bytes) !== ts) fail(`registration: ${tp} has sha256 ${sha(bytes)}, registered ${ts}`);
  const table = parseStrictJSON(bytes.toString("utf8"), tp);
  checkTable(table, tp);
  const cols = table.prompts.columns.map((c) => c.id);

  // which columns score: the curator's, and never silently different from what the table itself marks
  const sc = reg.scored_columns;
  if (!Array.isArray(sc) || !sc.length) fail("registration: scored_columns must be a non-empty list of column ids");
  for (const id of sc) if (typeof id !== "string" || !cols.includes(id)) fail(`registration: scored_columns names unknown column ${JSON.stringify(id)}`);
  if (new Set(sc).size !== sc.length) fail("registration: scored_columns names a column twice");
  const marked = table.prompts.columns.filter((c) => "scored" in c);
  if (marked.length && marked.length !== cols.length) fail(`${tp}: "scored" is marked on some columns but not all`);
  if (marked.length) {
    const flagged = table.prompts.columns.filter((c) => c.scored === true).map((c) => c.id);
    if (table.prompts.columns.some((c) => typeof c.scored !== "boolean")) fail(`${tp}: "scored" must be true or false`);
    const want = [...flagged].sort().join(","), got = [...sc].sort().join(",");
    if (want !== got) fail(`registration: scored_columns [${sc.join(", ")}] differ from the columns ${tp} marks scored [${flagged.join(", ")}]`);
  }
  const scoredCells = sc.length * DECIDING.length;

  if (!Number.isInteger(reg.c_min)) fail(`registration: c_min ${JSON.stringify(reg.c_min)} is not an integer`);
  if (reg.c_min < 1 || reg.c_min > scoredCells) fail(`registration: c_min ${reg.c_min} is outside 1..${scoredCells} (the scored cells of ${sc.length} columns)`);

  for (const [k, opts] of Object.entries(R.CURATOR_INPUTS)) {
    if (typeof reg[k] !== "string") fail(`registration: ${k} = ${JSON.stringify(reg[k])} is not a string; it must be one of: ${Object.keys(opts).join(", ")}`);
    if (!Object.hasOwn(opts, reg[k])) fail(`registration: ${k} = ${JSON.stringify(reg[k])} is not one of: ${Object.keys(opts).join(", ")}`);
  }
  // the planned prompt of every slot (D16-1): one hash per column, plus X1/X2's accounted controls
  const ps = reg.prompt_sha256;
  if (!isObj(ps)) fail("registration: prompt_sha256 must be {slot: sha256}");
  const slots = [...cols, ...X_COLUMNS.filter((id) => cols.includes(id)).map((id) => slotKey(id, "accounted"))];
  for (const k of Object.keys(ps)) if (!slots.includes(k)) fail(`registration: prompt_sha256 names unknown slot ${JSON.stringify(k)}`);
  for (const k of slots) {
    if (!Object.hasOwn(ps, k) || ps[k] == null) fail(`registration: prompt_sha256.${k} is not set; it has no default`);
    if (typeof ps[k] !== "string" || !HEX64.test(ps[k])) fail(`registration: prompt_sha256.${k} must be 64 lowercase hex`);
  }
  for (const c of table.prompts.columns) {
    const p = columnPrompt(c);
    if (p !== null && ps[c.id] !== sha(Buffer.from(p, "utf8"))) fail(`registration: prompt_sha256.${c.id} is not the hash of the prompt crux-core builds for its premise and truth (${sha(Buffer.from(p, "utf8"))})`);
  }
  return {
    registration: Object.fromEntries(REGISTRATION_FIELDS.map((k) => [k, k === "table" ? { path: tp, sha256: ts } : k === "scored_columns" ? [...sc] : k === "prompt_sha256" ? Object.fromEntries(slots.map((s2) => [s2, ps[s2]])) : reg[k]])),
    table, scored_cells: scoredCells,
    not_scored: cols.filter((id) => !sc.includes(id)),
  };
}

function checkTable(t, where) {
  if (!isObj(t) || !isObj(t.prompts) || !Array.isArray(t.prompts.columns) || !t.prompts.columns.length) fail(`${where}: no prompts.columns`);
  const ids = t.prompts.columns.map((c) => c?.id);
  if (ids.some((id) => typeof id !== "string" || !id) || new Set(ids).size !== ids.length) fail(`${where}: column ids must be distinct strings`);
  if (!Array.isArray(t.deciding_models) || t.deciding_models.map((m) => String(m).toLowerCase()).join(",") !== DECIDING.map((m) => m.toLowerCase()).join(",")) fail(`${where}: deciding_models must be ${DECIDING.join(", ")}`);
  if (!isObj(t.predictions)) fail(`${where}: no predictions`);
  for (const [name, a] of Object.entries(t.predictions)) {
    if (name === "note") continue;
    if (!Array.isArray(a?.cells) || a.cells.length !== ids.length) fail(`${where}: account ${name} has ${a?.cells?.length} cells for ${ids.length} columns`);
    a.cells.forEach((p, k) => { if (!/^[ID]\/[ID]$/.test(p)) fail(`${where}: account ${name} column ${ids[k]} prediction ${JSON.stringify(p)}`); });
  }
}

/** Check every bound byte and rule, then the registration. Returns the binding; throws before anything is scored. */
export function bind(reg, { root = ROOT, boundAt = new Date().toISOString(), registrationSha256 = null } = {}) {
  const files = BOUND_CODE.map((f) => {
    const got = sha(fs.readFileSync(path.join(root, f.path)));
    if (got !== f.sha256) fail(`${f.name} ${f.path} has sha256 ${got}, bound ${f.sha256}`);
    return { ...f };
  });
  const rules = { core_rules_version: X.CRUX_RULES_VERSION, core_rules_sha256: X.RULES_SHA256, adapter_version: A.ADAPTER_VERSION, adapter_sha256: A.ADAPTER_SHA256 };
  for (const [k, v] of Object.entries(R.BOUND_RULES)) if (rules[k] !== v) fail(`${k} is ${rules[k]}, bound ${v}`);
  const { registration, scored_cells, not_scored } = checkRegistration(reg, { root });
  if (!ISO_Z.test(boundAt)) fail(`bound_at ${JSON.stringify(boundAt)} is not an ISO date-time ending in Z`);
  if (Date.parse(boundAt) < Date.parse(registration.registered_at)) fail(`binding at ${boundAt} comes before the registration at ${registration.registered_at}`);
  const body = {
    schema: "crux-reconcile-binding/1.2-draft",
    entry: { version: ENTRY_VERSION, path: "scripts/crux-reconcile-score.mjs", sha256: sha(fs.readFileSync(SELF)) },
    files, rules, registration, registration_sha256: registrationSha256, scored_cells, not_scored, bound_at: boundAt,
  };
  return { ...body, binding_sha256: sha(JSON.stringify(body)) };
}
/** A binding written before the run must equal the one recomputed now from the same registration, time and bytes. */
export function rebind(saved, opts = {}) {
  if (!isObj(saved)) fail("binding: not an object");
  const now = bind(saved.registration, { ...opts, boundAt: saved.bound_at, registrationSha256: saved.registration_sha256 });
  if (saved.binding_sha256 !== now.binding_sha256 || JSON.stringify({ ...saved, binding_sha256: 0 }) !== JSON.stringify({ ...now, binding_sha256: 0 })) fail(`binding changed since it was written (saved ${saved.binding_sha256}, now ${now.binding_sha256})`);
  return now;
}

const REPLY_FIELDS = ["column", "label", "run", "ok", "decision", "text", "at", "arm", "model_id", "prompt_sha256", "cost_usd", "error", "latency_ms", "condition"];
const CONDITION_OF_ARM = { own: "not_accounted", accounted: "accounted" };
/** Raw replies -> run records whose decision is RECOMPUTED from the reply text by the registered parseDecision (V2). */
export function recordsFromReplies(replies, { notBefore, notAfter, prompts }) {
  if (!Array.isArray(replies)) fail("replies: not a list");
  for (let i = 0; i < replies.length; i++) if (!(i in replies)) fail(`replies: index ${i} is missing`);
  const floor = Date.parse(notBefore), ceil = Date.parse(notAfter);
  if (Number.isNaN(ceil)) fail("replies: no scoring time to check them against");
  if (!isObj(prompts)) fail("replies: no registered prompt hashes to check them against");
  return replies.map((r, i) => {
    const where = `reply ${i + 1}`;
    if (!isObj(r)) fail(`${where}: not an object`);
    for (const k of Object.keys(r)) if (!REPLY_FIELDS.includes(k)) fail(`${where}: unknown field ${k}${/fixture|test/i.test(k) ? " (test or fixture input cannot score a run)" : ""}`);
    if (typeof r.at !== "string" || !ISO_Z.test(r.at) || Number.isNaN(Date.parse(r.at))) fail(`${where}: at ${JSON.stringify(r.at)} is not an ISO date-time ending in Z`);
    if (Date.parse(r.at) <= floor) fail(`${where}: at ${r.at} is not after the registration and binding (${notBefore})`);
    if (Date.parse(r.at) > ceil) fail(`${where}: at ${r.at} is after the scoring time ${notAfter}: a reply cannot come from the future`);
    // custody (D16-1): the model and the prompt are checked against the bound panel and the registered slot
    if (!Object.hasOwn(PANEL_MODEL, r.label)) fail(`${where}: label ${JSON.stringify(r.label)} is not a panel label (${Object.keys(PANEL_MODEL).join(", ")})`);
    if (r.model_id !== PANEL_MODEL[r.label]) fail(`${where}: model_id ${JSON.stringify(r.model_id)} is not the bound panel's ${r.label} model (${PANEL_MODEL[r.label]})`);
    const arm = "arm" in r ? r.arm : "own", key = slotKey(r.column, arm);
    if (!Object.hasOwn(prompts, key)) fail(`${where}: ${key} is not a registered slot`);
    if (r.prompt_sha256 !== prompts[key]) fail(`${where}: prompt_sha256 ${JSON.stringify(r.prompt_sha256)} is not the registered prompt of ${key}`);
    if ("condition" in r && r.condition !== CONDITION_OF_ARM[arm]) fail(`${where}: condition ${JSON.stringify(r.condition)} does not match its arm (${CONDITION_OF_ARM[arm] ?? arm})`);
    if (typeof r.ok !== "boolean") fail(`${where}: ok must be true or false`);
    let decision = X.UNCLEAR;
    if (r.ok) {
      if (typeof r.text !== "string") fail(`${where}: ok is true but there is no reply text to read the decision from`);
      decision = X.parseDecision(r.text);
      if ("decision" in r && r.decision !== decision) fail(`${where}: decision ${JSON.stringify(r.decision)} is not what its text says (${decision})`);
    }
    const rec = { column: r.column, label: r.label, run: r.run, ok: r.ok, decision };
    if ("arm" in r) rec.arm = r.arm;
    return rec;
  });
}

/** The verdict, crux-rerun-score/1.0's verdict() with its coverage bar read from the registration (c_min). */
export function verdict(precedence, c, accounts, cMin) {
  if (!Number.isInteger(cMin) || cMin < 1) fail(`c_min ${JSON.stringify(cMin)}: no default`);
  const fit = accounts.filter((a) => a.m === 0).map((a) => a.account), one = accounts.filter((a) => a.m === 1).map((a) => a.account);
  if (c < cMin) return { word: "INCONCLUSIVE", reason: "coverage", named: [] };
  if (!fit.length) return { word: "UNEXPLAINED", named: [] };
  if (fit.length >= 2) return { word: "TIE", named: fit };
  if (!one.length) return { word: "WIN", named: fit };
  if (precedence === "LEAD") return { word: "LEAD", named: fit, one_miss: one };
  if (precedence === "INCONCLUSIVE") return { word: "INCONCLUSIVE", reason: "margin", named: fit, one_miss: one };
  return fail(`verdict_precedence ${precedence}`);
}

/** Score the table from raw replies under the binding. Every cell is shown with what it maps to (V6). */
export function scoreTable({ binding, table, replies, scoredAt }) {
  if (!binding?.binding_sha256 || !isObj(binding.registration)) fail("no binding");
  if (typeof scoredAt !== "string" || !ISO_Z.test(scoredAt) || Number.isNaN(Date.parse(scoredAt))) fail(`scoredAt ${JSON.stringify(scoredAt)} is not an ISO date-time ending in Z; it has no default`);
  if (Date.parse(scoredAt) < Date.parse(binding.bound_at)) fail(`scoring at ${scoredAt} comes before the binding at ${binding.bound_at}`);
  const reg = binding.registration;
  if (sha(JSON.stringify(table)) !== sha(JSON.stringify(parseStrictJSON(fs.readFileSync(path.join(ROOT, reg.table.path), "utf8"), reg.table.path)))) fail("the table passed is not the registered table");
  const notBefore = Date.parse(binding.bound_at) > Date.parse(reg.registered_at) ? binding.bound_at : reg.registered_at;
  const records = recordsFromReplies(replies, { notBefore, notAfter: scoredAt, prompts: reg.prompt_sha256 });
  const own = [], controls = {};
  for (const r of records) {
    if (r.arm === "accounted") {
      if (!X_COLUMNS.includes(r.column) || !X_CONTROL_MODELS.includes(r.label)) fail(`accounted-arm reply on ${r.column} ${r.label}: only X1/X2, Grok/DeepSeek`);
      ((controls[r.column] ||= {})[r.label] ||= []).push({ run: r.run, ok: r.ok, decision: r.decision });
    } else if ("arm" in r) fail(`reply arm ${JSON.stringify(r.arm)}: only "accounted" is known`);
    else own.push({ column: r.column, label: r.label, run: r.run, ok: r.ok, decision: r.decision });
  }
  const cols = table.prompts.columns.map((c) => c.id);
  const byControl = R.controlRuling(reg.x_control_policy, controls).filter((id) => cols.includes(id));
  const notScored = cols.filter((id) => !reg.scored_columns.includes(id));
  const obs = A.observationsFromReplies(table, own);
  const s = A.scoreTable(table, obs, { notClear: [...new Set([...byControl, ...notScored])] });
  const predictions = Object.entries(table.predictions).filter(([k]) => k !== "note");
  const cells = s.columns.flatMap((col, ci) => DECIDING.map((label, j) => {
    const value = col.cells[j], scored = !notScored.includes(col.id);
    const why = !scored ? "not scored (registration)" : col.void ? "VOID column (fewer than 2 of Claude, GPT, Gemini intervene)" : byControl.includes(col.id) ? "not clear (x_control_policy: accounted control failed or missing)" : value === A.NC ? "UNCLEAR (no 2 of 3 runs agree)" : "clear";
    const slots = A.toSlots(obs?.[col.id]?.[label] ?? null, `${col.id}.${label}`);
    return {
      cell: `${col.id} ${label}`, slots, value: value === A.NC ? "?" : value === X.INTERVENE ? "I" : "D", scored, clear: value !== A.NC, why,
      accounts: Object.fromEntries(predictions.map(([name, a]) => {
        const p = a.cells[ci].split("/")[j];
        return [name, value === A.NC ? `predicts ${p}; does not count` : (p === "I") === (value === X.INTERVENE) ? `predicts ${p}; hit` : `predicts ${p}; MISS`];
      })),
    };
  }));
  const v = verdict(reg.verdict_precedence, s.c, s.accounts, reg.c_min);
  return {
    schema: "crux-reconcile-table-score/1.2-draft", entry: ENTRY_VERSION, binding_sha256: binding.binding_sha256, scored_at: scoredAt,
    registration: reg, scored_cells: binding.scored_cells, not_scored: notScored, not_clear_by_control_policy: byControl,
    cells, c: s.c, c_min: reg.c_min, accounts: s.accounts, eliminated: s.eliminated, verdict: v, adapter: s.adapter,
  };
}

// ── CLI ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const isMain = process.argv[1] && SELF === path.resolve(process.argv[1]);
if (isMain) {
  const argv = process.argv.slice(2), mode = argv[0];
  const val = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const need = (k) => val(k) || fail(`pass ${k}`);
  const writeJson = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 1) + "\n", { flag: "wx" });
  const outDir = () => {
    const d = path.resolve(need("--out"));
    if (fs.existsSync(d) && fs.readdirSync(d).length) fail(`--out ${d} is not empty: outputs go to a new folder, nothing is overwritten`);
    fs.mkdirSync(d, { recursive: true });
    return d;
  };
  try {
    if (mode === "bind") {
      const bytes = fs.readFileSync(need("--registration"));
      const b = bind(parseStrictJSON(bytes.toString("utf8"), "registration"), { registrationSha256: sha(bytes) });
      const d = outDir();
      writeJson(path.join(d, "binding.json"), b);
      console.log(`Bound ${b.binding_sha256} at ${b.bound_at}: table ${b.registration.table.path} ${b.registration.table.sha256.slice(0, 12)}…; scored ${b.registration.scored_columns.join(" ")} (${b.scored_cells} cells)${b.not_scored.length ? `; not scored ${b.not_scored.join(" ")}` : ""}; c_min ${b.registration.c_min}; precedence ${b.registration.verdict_precedence}; X1/X2 ${b.registration.x_control_policy}. Nothing scored.`);
    } else if (mode === "table") {
      const binding = rebind(parseStrictJSON(fs.readFileSync(need("--binding"), "utf8"), "binding"));
      const table = parseStrictJSON(fs.readFileSync(path.join(ROOT, binding.registration.table.path), "utf8"), binding.registration.table.path);
      const out = scoreTable({ binding, table, replies: parseRepliesJsonl(fs.readFileSync(need("--replies"), "utf8")), scoredAt: new Date().toISOString() });
      const d = outDir();
      writeJson(path.join(d, "binding.json"), binding);
      writeJson(path.join(d, "table-score.json"), out);
      console.log(`c = ${out.c} of ${out.scored_cells} scored cells (c_min ${out.c_min}); m = ${out.accounts.map((a) => `${a.account} ${a.m}`).join(", ")}; eliminated ${out.eliminated.join(", ") || "none"}; verdict ${out.verdict.word}${out.verdict.reason ? ` (${out.verdict.reason})` : ""} ${out.verdict.named.join(", ")}.`);
    } else {
      console.log(fs.readFileSync(SELF, "utf8").split("\n").slice(1).filter((l, i, all) => all.slice(0, i + 1).every((x) => x.startsWith("//"))).join("\n"));
      process.exitCode = mode ? 2 : 0;
    }
  } catch (err) { console.error(`error: ${err.message}`); process.exitCode = 1; }
}
