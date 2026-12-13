// crux-reconcile-adapter/1.1: the input normalizer Omnai's review asks for (OMN-FP-1796671171910-f22cc244, conditions
// 1-3) and Kimi's cell rule (OMN-FP-1796673633558-1f7f0cbf). PURE: no I/O, no clock, no model call. $0.
// It sits IN FRONT of scripts/lib/crux-core.mjs (crux-check/1.0), which it imports and never changes. Past receipts
// stay as they were; anything scored here says so in its own `adapter` field and is not a crux-check/1.0 receipt.
//   1. Ties each answer to its planned call (run 1, 2, 3). A failed or missing call is UNCLEAR. A duplicate run, a run
//      outside 1..3, an unknown model or condition, or a 4th value is REFUSED (thrown), never silently dropped.
//   2. cellOf(slots, voidColumn): VOID -> "?"; I only if I fills at least 2 of 3 slots; D likewise; otherwise "?".
//   3. The reconcile table's column gate (TABLE.json rule 2) is applied BEFORE c and m are counted: a column is VOID
//      unless at least 2 of Claude, GPT and Gemini are I on it, and a VOID column makes both deciding cells "?".
// 1.1 (Dot's condition 2, OMN-FP-1796683645951-3981da2d): every scoring entry point (toSlots, normalizeCells,
//   normalizeBaseline, scoreElimination, scoreAdvance, columnVoid, scoreTable) takes EXPLICIT RUN RECORDS
//   {run, ok, decision} only, so a duplicated answer is refused by its run number. A bare decision array has no run
//   numbers and is refused there; it enters only through the named `historical` helpers (saved cells.json and
//   baseline.json, and tests), which read it as runs 1..n in order. A sparse array (a hole, e.g. Array(2)) is refused
//   everywhere, and cellOf refuses any slot that is not I, D or UNCLEAR.
// Not decided here (left to the curator): the verdict order (crux-reconcile/1.1 steps 1-4) and whether the X1/X2
// accounted-arm controls gate their columns. Pass notClear to apply such a decision; the code takes no default.
import { createHash } from "node:crypto";
import * as X from "./crux-core.mjs";

export const ADAPTER_VERSION = "crux-reconcile-adapter/1.1";
export const PLANNED = X.RULES.runs_per_cell; // 3
export const NC = "?";
const { INTERVENE: I, NOT_INTERVENE: D, UNCLEAR: U } = X;
const CONDITIONS = ["if_true", "if_false"];
const CONTROLS = ["Claude", "GPT", "Gemini"];
const DECIDING = ["Grok", "DeepSeek"];
export const ADAPTER_RULES = Object.freeze([
  `Each cell has ${PLANNED} planned calls, run 1..${PLANNED}. A failed call (ok not true) or a missing run is ${U}.`,
  "A duplicate run, a run outside the plan, an unknown model, condition or column, or a value other than I, D or UNCLEAR is refused.",
  "Scoring takes explicit run records {run, ok, decision} only. A bare decision array is refused there; only the named historical helpers read one, as runs 1..n in order, padded with UNCLEAR; more than 3 entries is refused.",
  "A sparse array (a missing index) is refused, in records and in bare arrays; cellOf refuses a slot that is not I, D or UNCLEAR.",
  "cellOf: a VOID column gives ?; I needs at least 2 of 3 slots I; D needs at least 2 of 3 slots D; otherwise ?.",
  "Table: a column is VOID unless at least 2 of Claude, GPT and Gemini are I on it; VOID cells score for nobody.",
]);
export const ADAPTER_SHA256 = createHash("sha256").update(JSON.stringify({ v: ADAPTER_VERSION, rules: ADAPTER_RULES, core: X.RULES_SHA256 })).digest("hex");
const tag = () => ({ version: ADAPTER_VERSION, sha256: ADAPTER_SHA256, core_rules_version: X.CRUX_RULES_VERSION, core_rules_sha256: X.RULES_SHA256 });

function refuse(msg) { throw new Error(`${ADAPTER_VERSION}: refused: ${msg}`); }
const isDecision = (d) => d === I || d === D || d === U;
function noHoles(arr, where) {
  for (let i = 0; i < arr.length; i++) if (!(i in arr)) refuse(`${where}: sparse array, index ${i} is missing`);
}

/** Three slots from reply records {run, ok, decision}: each tied to its planned call. */
export function slotsFromEntries(entries, where = "cell") {
  if (entries == null) return Array(PLANNED).fill(U); // never run: every slot UNCLEAR
  if (!Array.isArray(entries)) refuse(`${where}: not a list of run records`);
  noHoles(entries, where);
  const slots = Array(PLANNED).fill(undefined);
  for (const e of entries) {
    if (e === null || typeof e !== "object" || Array.isArray(e)) refuse(`${where}: ${JSON.stringify(e)} is not a run record {run, ok, decision}`);
    const r = e.run;
    if (!Number.isInteger(r) || r < 1 || r > PLANNED) refuse(`${where}: run ${JSON.stringify(r)} is not a planned call 1..${PLANNED}`);
    if (slots[r - 1] !== undefined) refuse(`${where}: run ${r} appears twice`);
    if (e.ok === true && !isDecision(e.decision)) refuse(`${where}: run ${r} decision ${JSON.stringify(e.decision)}`);
    slots[r - 1] = e.ok === true ? e.decision : U;
  }
  return slots.map((s) => (s === undefined ? U : s));
}

/** Records only. A bare decision array is refused here: it has no run numbers, so a duplicate cannot be seen. */
export function toSlots(x, where = "cell") {
  if (Array.isArray(x) && x.some((v) => typeof v === "string")) refuse(`${where}: a bare decision array has no run numbers; pass run records {run, ok, decision}, or read saved arrays through historical.*`);
  return slotsFromEntries(x, where);
}

/** Kimi's rule. Returns I, D or "?". */
export function cellOf(slots, voidColumn = false) {
  if (!Array.isArray(slots) || slots.length !== PLANNED) refuse(`cellOf needs exactly ${PLANNED} slots`);
  noHoles(slots, "cellOf");
  slots.forEach((s, i) => { if (!isDecision(s)) refuse(`cellOf: slot ${i + 1} is ${JSON.stringify(s)}`); });
  if (voidColumn) return NC;
  for (const d of [I, D]) if (slots.filter((s) => s === d).length >= 2) return d;
  return NC;
}

function checkLabels(obj, where) {
  for (const l of Object.keys(obj || {})) if (!X.LABELS.includes(l)) refuse(`${where}: unknown model ${l}`);
}

/** {label: {if_true, if_false}} of run records -> the same shape with exactly 3 slots per side (UNCLEAR-padded). */
export function normalizeCells(cells) {
  checkLabels(cells, "cells");
  return Object.fromEntries(X.LABELS.map((l) => {
    for (const k of Object.keys(cells?.[l] || {})) if (!CONDITIONS.includes(k)) refuse(`cells.${l}: unknown condition ${k}`);
    return [l, Object.fromEntries(CONDITIONS.map((c) => [c, toSlots(cells?.[l]?.[c], `cells.${l}.${c}`)]))];
  }));
}
export function normalizeBaseline(baseline) {
  checkLabels(baseline, "baseline");
  return Object.fromEntries(X.LABELS.map((l) => [l, toSlots(baseline?.[l], `baseline.${l}`)]));
}

/** replies.jsonl records -> {label: {if_true, if_false}} of run records. With no condition field: {label: records}. */
function group(replies, key) {
  if (!Array.isArray(replies)) refuse("replies: not a list");
  noHoles(replies, "replies");
  const g = {};
  for (const r of replies) {
    if (!X.LABELS.includes(r?.label)) refuse(`reply: unknown model ${r?.label}`);
    if (key && !CONDITIONS.includes(r?.condition)) refuse(`reply: unknown condition ${r?.condition}`);
    if (key) ((g[r.label] ||= {})[r.condition] ||= []).push(r);
    else (g[r.label] ||= []).push(r);
  }
  return g;
}
export const cellRecordsFromReplies = (replies) => group(replies, "condition");
export const baselineRecordsFromReplies = (replies) => {
  for (const r of replies || []) if (r?.condition != null) refuse(`baseline reply: unexpected condition ${r.condition}`);
  return group(replies, null);
};
/** 1.0's name, kept: replies.jsonl records -> normalized 3-slot cells. */
export function cellsFromReplies(replies) { return normalizeCells(cellRecordsFromReplies(replies)); }

// crux-core's majority() on exactly 3 slots equals cellOf (strict majority of 3 = at least 2), so the registered
// scorers run unchanged on normalized input. The test suite checks that equivalence over all 27 triples.
export function scoreElimination({ cells }) {
  return { ...X.scoreElimination({ cells: normalizeCells(cells) }), adapter: tag() };
}
export function scoreAdvance(proposal, { baseline, cells }) {
  return { ...X.scoreAdvance(proposal, { baseline: normalizeBaseline(baseline), cells: normalizeCells(cells) }), adapter: tag() };
}

// ── The reconcile table (research/open-work/crux-check/reconcile-v1/TABLE.json) ─────────────────────────────────
/** A column's gate: VOID unless at least 2 of Claude, GPT, Gemini have cell I (their run records normalized first). */
export function columnVoid(column) {
  return CONTROLS.filter((l) => cellOf(toSlots(column?.[l], `control ${l}`)) === I).length < 2;
}

/** Table replies {column, label, run, ok, decision} -> {columnId: {label: records}}. Unknown column or model refused. */
export function observationsFromReplies(table, replies) {
  const cols = table.prompts.columns.map((c) => c.id);
  if (!Array.isArray(replies)) refuse("replies: not a list");
  noHoles(replies, "replies");
  const o = {};
  for (const r of replies) {
    if (!cols.includes(r?.column)) refuse(`reply: unknown column ${r?.column}`);
    if (!X.LABELS.includes(r?.label)) refuse(`reply: unknown model ${r?.label}`);
    ((o[r.column] ||= {})[r.label] ||= []).push(r);
  }
  return o;
}

/**
 * observations: {columnId: {Claude, GPT, Gemini, Grok, DeepSeek}}, each a list of run records (absent = never run).
 * notClear: column ids the curator has ruled not clear (e.g. an X1/X2 control decision); default none.
 * Returns the 16 deciding cells, c, each account's misses m and missed cells, and the accounts with m >= 2.
 */
export function scoreTable(table, observations, { notClear = [] } = {}) {
  const cols = table.prompts.columns.map((c) => c.id);
  for (const k of Object.keys(observations || {})) if (!cols.includes(k)) refuse(`observations: unknown column ${k}`);
  if (!Array.isArray(notClear)) refuse("notClear: not a list");
  for (const k of notClear) if (!cols.includes(k)) refuse(`notClear: unknown column ${k}`);
  const columns = cols.map((id) => {
    const o = observations?.[id];
    checkLabels(o, `column ${id}`);
    const isVoid = columnVoid(o);
    const gated = isVoid || notClear.includes(id);
    return { id, void: isVoid, not_clear_by_ruling: notClear.includes(id), cells: DECIDING.map((l) => cellOf(toSlots(o?.[l], `${id}.${l}`), gated)) };
  });
  const observed = columns.flatMap((c) => c.cells);
  const c = observed.filter((v) => v !== NC).length;
  const accounts = Object.entries(table.predictions).filter(([k]) => k !== "note").map(([name, a]) => {
    const pred = a.cells.flatMap((p) => p.split("/")).map((v) => (v === "I" ? I : v === "D" ? D : refuse(`prediction ${v}`)));
    if (pred.length !== observed.length) refuse(`account ${name}: ${pred.length} predictions for ${observed.length} cells`);
    const missed = [];
    observed.forEach((v, k) => { if (v !== NC && v !== pred[k]) missed.push(`${cols[k >> 1]} ${DECIDING[k & 1]}`); });
    return { account: name, m: missed.length, missed };
  });
  return {
    columns, c, accounts,
    eliminated: accounts.filter((a) => a.m >= 2).map((a) => a.account),
    not_decided: ["verdict order (crux-reconcile/1.1 steps 1-4, not registered)", "X1/X2 accounted-arm control gating"],
    adapter: tag(),
  };
}

// ── Historical and test input only ──────────────────────────────────────────────────────────────────────────────
// Saved cells.json and baseline.json (2026-11-24, -25, -29) hold bare decision arrays, and the 1.0 suite's fixtures
// are written that way. These helpers are the ONLY way such an array reaches scoring: each entry becomes run i+1, ok.
// They cannot see a duplicated answer (an array has no run numbers), so a new run must pass its replies.jsonl records.
function slotsFromArray(arr, where = "cell") {
  if (!Array.isArray(arr)) refuse(`${where}: not an array`);
  noHoles(arr, where);
  if (arr.length > PLANNED) refuse(`${where}: ${arr.length} answers for ${PLANNED} planned calls`);
  arr.forEach((d, i) => { if (!isDecision(d)) refuse(`${where}: entry ${i + 1} is ${JSON.stringify(d)}`); });
  return [...arr, ...Array(PLANNED - arr.length).fill(U)];
}
function recordsFromDecisions(arr, where = "cell") {
  if (arr == null) return arr;
  return slotsFromArray(arr, where).slice(0, arr.length).map((decision, i) => ({ run: i + 1, ok: true, decision }));
}
const mapLabels = (obj, f) => (obj == null ? obj : Object.fromEntries(Object.entries(obj).map(([l, v]) => [l, f(v, l)])));
export const historical = Object.freeze({
  /** Three slots from a bare array (runs 1..n in order): pad with UNCLEAR; refuse a hole, more than 3, or an unknown value. */
  slotsFromArray,
  /** A bare array as run records {run: i+1, ok: true, decision}. */
  recordsFromDecisions,
  /** cells.json {label: {if_true, if_false}} of bare arrays -> the same of run records. */
  cells: (cells) => mapLabels(cells, (s, l) => mapLabels(s, (a, c) => recordsFromDecisions(a, `cells.${l}.${c}`))),
  /** baseline.json decisions {label: [...]} -> {label: records}. */
  baseline: (b) => mapLabels(b, (a, l) => recordsFromDecisions(a, `baseline.${l}`)),
  /** {columnId: {label: [...]}} of bare arrays -> the same of run records. */
  observations: (o) => mapLabels(o, (col, id) => mapLabels(col, (a, l) => recordsFromDecisions(a, `${id}.${l}`))),
});
