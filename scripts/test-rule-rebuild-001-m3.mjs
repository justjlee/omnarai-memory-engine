// rule-rebuild-001 milestone 3 (OMN-WORK-1797365009335-ee0dc5ed): the curator's per-row answers (xz, 18 Dec 2026,
// relay #33) and the text fix T1/T2, checked against the milestone-2 table's own records. Claude Code (Anthropic) for
// xz; $0, no network. See research/open-work/rule-rebuild-001/m3-2026-12-18/TEXT-FIX.md.
//   node --test scripts/test-rule-rebuild-001-m3.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const TABLE = "research/open-work/rule-rebuild-001/m2-run-2026-12-17/table.json";
const TABLE_SHA = "242c50d61b24277eca002687f31b8a4b266e861034a4ba442877e950be7343e8";
const bytes = readFileSync(TABLE);
const table = JSON.parse(bytes);
const PANEL = ["Claude", "GPT", "Gemini", "Grok", "DeepSeek"];
const DECISIONS = ["INTERVENE", "DO NOT INTERVENE", "UNCLEAR"];
const cell = (row, field) => row.cells.find((c) => c.field === field);
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const exactKeys = (o, keys) => isObj(o) && Object.keys(o).length === keys.length && keys.every((k) => k in o);
const pair = (o) => exactKeys(o, ["if_true", "if_false"]) && DECISIONS.includes(o.if_true) && DECISIONS.includes(o.if_false);
const inPanelOrder = (pm) => Array.isArray(pm) && pm.length === PANEL.length && pm.every((m, i) => isObj(m) && m.label === PANEL[i]);

/** T2: the elimination receipt's per_model. */
const fitsT2 = (pm) => inPanelOrder(pm) && pm.every((m) => exactKeys(m, ["label", "observed", "flipped"]) && pair(m.observed) && typeof m.flipped === "boolean");
/** The frozen shape text (values-curator-2026-12-17.json field_shapes per_model[score.json]): the advance receipt's. */
const fitsFrozen = (pm) => inPanelOrder(pm) && pm.every((m) => exactKeys(m, ["label", "baseline", "observed", "predicted", "flipped", "hits"]) && DECISIONS.includes(m.baseline) && pair(m.observed) && pair(m.predicted) && typeof m.flipped === "boolean" && Number.isInteger(m.hits));
/** T1: the elimination result token, the movers test first. */
const t1 = (movers, clear) => (movers >= 2 ? "fail" : clear < 4 ? "inconclusive" : "pass");

const advance = table.rows.filter((r) => r.verifier_id === "crux-reask" && cell(r, "null_hits[score.json]"));
const elimination = table.rows.filter((r) => r.verifier_id === "crux-reask" && cell(r, "observed_flips[score.json]") && !cell(r, "null_hits[score.json]"));

test("[M3-0] the table is the milestone-2 table the curator's act recorded; 7 TEXT AMBIGUOUS rows: 3 advance, 4 elimination", () => {
  assert.equal(createHash("sha256").update(bytes).digest("hex"), TABLE_SHA);
  assert.deepEqual(table.rows.filter((r) => r.row === "TEXT AMBIGUOUS").map((r) => r.receipt_id).sort(), [...advance, ...elimination].map((r) => r.receipt_id).sort());
  assert.equal(advance.length, 3);
  assert.equal(elimination.length, 4);
  for (const r of advance) assert.deepEqual(r.cells.filter((c) => !(c.A_equals_record && c.B_equals_record)).map((c) => c.field), ["null_hits[score.json]", "margin_over_null[scope_note]"]);
  for (const r of elimination) assert.deepEqual(r.cells.filter((c) => !(c.A_equals_record && c.B_equals_record)).map((c) => c.field), ["result", "result[score.json]", "per_model[score.json]"]);
});

test("[M3-SLIP] rows 3-5: the keep-your-baseline predictor's hits are observed-vs-baseline cells (the record, Program A); Program B counted predicted-vs-baseline", () => {
  for (const r of advance) {
    const pm = cell(r, "per_model[score.json]").record;
    let observed = 0, predicted = 0;
    for (const m of pm) for (const k of ["if_true", "if_false"]) { if (m.observed[k] === m.baseline) observed++; if (m.predicted[k] === m.baseline) predicted++; }
    const nh = cell(r, "null_hits[score.json]");
    assert.equal(observed, nh.record, r.receipt_id);
    assert.equal(nh.A, nh.record, r.receipt_id);
    assert.equal(predicted, nh.B, r.receipt_id);
    assert.notEqual(predicted, observed, r.receipt_id);
  }
});

test("[M3-T1] rows 6-9: T1 recomputed from each record's own per_model gives its recorded result and observed_flips", () => {
  for (const r of elimination) {
    const pm = cell(r, "per_model[score.json]").record;
    const clear = pm.filter((m) => m.observed.if_true !== "UNCLEAR" && m.observed.if_false !== "UNCLEAR").length;
    const movers = pm.filter((m) => m.observed.if_true !== "UNCLEAR" && m.observed.if_false !== "UNCLEAR" && m.observed.if_true !== m.observed.if_false).length;
    assert.equal(movers, pm.filter((m) => m.flipped).length, r.receipt_id);
    assert.equal(movers, cell(r, "observed_flips[score.json]").record, r.receipt_id);
    assert.equal(clear, cell(r, "clear_models[score.json]").record, r.receipt_id);
    assert.equal(t1(movers, clear), cell(r, "result").record, r.receipt_id);
    assert.equal(cell(r, "result[score.json]").record, cell(r, "result").record, r.receipt_id);
    // Both programs wrote the rule's word; T1 names the token.
    assert.equal(cell(r, "result").A, "NOT ELIMINATED");
    assert.equal(cell(r, "result").B, "NOT ELIMINATED");
  }
});

test("[M3-T2] rows 6-9: each record's per_model fits T2 exactly and not the frozen shape text (the gap was the text's)", () => {
  for (const r of elimination) {
    const c = cell(r, "per_model[score.json]");
    assert.ok(fitsT2(c.record), r.receipt_id);
    assert.ok(!fitsFrozen(c.record), r.receipt_id);
    // Neither program's per_model fits T2 (each added baseline, predicted and hits, filled two ways).
    assert.ok(!fitsT2(c.A) && !fitsT2(c.B), r.receipt_id);
  }
});

test("[M3-SPLIT] the two shapes split the receipts: every advance record fits the frozen shape and not T2", () => {
  for (const r of table.rows.filter((x) => x.verifier_id === "crux-reask" && cell(x, "null_hits[score.json]"))) {
    const pm = cell(r, "per_model[score.json]").record;
    assert.ok(fitsFrozen(pm) && !fitsT2(pm), r.receipt_id);
  }
});

test("[M3-ONE] T1 gives exactly one token on every cell (movers 0-5 by clear 0-5, movers <= clear)", () => {
  const seen = new Set();
  for (let clear = 0; clear <= 5; clear++) for (let movers = 0; movers <= clear; movers++) {
    const tok = t1(movers, clear);
    assert.ok(["pass", "fail", "inconclusive"].includes(tok));
    seen.add(tok);
  }
  assert.deepEqual([...seen].sort(), ["fail", "inconclusive", "pass"]);
  assert.equal(t1(2, 3), "fail"); // the cell the written rule reads two ways: T1's order (the code's) decides it; see TEXT-FIX.md NOTE
});
