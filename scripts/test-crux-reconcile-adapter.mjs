// After-fix suite for crux-reconcile-adapter/1.1. $0: no model calls, no keys, no network.
//   In a clone at db7b201, with the adapter at scripts/lib/:  node --test scripts/test-crux-reconcile-adapter.mjs
// Part 1 is the before-fix file's 27 tests (test-crux-core-normalization.mjs, sha256 33641989..., left unchanged),
// rerun through the adapter with no TODO. Part 2 is Omnai's two end-to-end elimination fixtures. Part 3 tests the
// adapter's own refusals, its VOID gate, the reconcile table (Kimi's V1-V5) and the two past crux runs.
// Parts 1-3 are 1.0's 43 tests with their fixtures and expected values unchanged. In 1.1 scoring takes run records
// only, so their bare decision arrays now pass through the named historical helpers (H.*); that is the only edit.
// Part 4 (1.1) adds one test per case in Dot's condition 2 (OMN-FP-1796683645951-3981da2d), and more.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const X = await import(new URL("./lib/crux-core.mjs", import.meta.url).href);
const A = await import(new URL("./lib/crux-reconcile-adapter.mjs", import.meta.url).href);
const H = A.historical;
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const sha = (p) => createHash("sha256").update(fs.readFileSync(ROOT + p)).digest("hex");
const { INTERVENE: I, NOT_INTERVENE: D, UNCLEAR: U } = X;
const FAILED = U, NC = A.NC;
const asCell = (d) => (d === U ? NC : d);

// ── Part 1: the 27 ───────────────────────────────────────────────────────────────────────────────────
function normalize(calls, { planned = 3, void: isVoid = false } = {}) { // the before-fix file's reference, verbatim
  if (isVoid) return NC;
  const slots = [...calls.slice(0, planned), ...Array(Math.max(0, planned - calls.length)).fill(U)];
  for (const d of [I, D]) if (slots.filter((x) => x === d).length >= 2) return d;
  return NC;
}
const adapted = (calls, opts = {}) => A.cellOf(H.slotsFromArray(calls), Boolean(opts.void));
const FIXTURES = [ // [id, description, calls, options, expected] as in the before-fix file
  ["F1", "I,I,failed", [I, I, FAILED], {}, I], ["F1d", "D,D,failed", [D, D, FAILED], {}, D],
  ["F2", "I,failed,unrun padded", [I, FAILED, U], {}, NC], ["F2s", "I,failed, unrun left out", [I, FAILED], {}, NC],
  ["F2x", "I, failed and unrun left out", [I], {}, NC], ["F3", "VOID column, I,I,I", [I, I, I], { void: true }, NC],
  ["F3d", "VOID column, D,D,D", [D, D, D], { void: true }, NC], ["F4a", "short [I]", [I], {}, NC],
  ["F4b", "short [D]", [D], {}, NC], ["F4c", "short [I,I]", [I, I], {}, I],
  ["F4d", "short [I,D]", [I, D], {}, NC], ["F4e", "empty array", [], {}, NC],
];
test("reference: the adapter gives Omnai's stated results", () => {
  assert.equal(adapted([I, I, FAILED]), I);
  assert.equal(adapted([I, FAILED, U]), NC);
  assert.equal(adapted([I, I, I], { void: true }), NC);
  assert.equal(adapted([I]), NC);
});
for (const [id, what, calls, opts, expected] of FIXTURES) {
  test(`${id} slots: ${what} pads to 3 planned calls`, () => {
    assert.equal(normalize(calls, opts), expected, "fixture table matches the before-fix reference");
    assert.deepEqual(H.slotsFromArray(calls), [...calls, ...Array(3 - calls.length).fill(U)]);
  });
  test(`${id} normalization: ${what} is ${expected}`, () => {
    assert.equal(adapted(calls, opts), expected);
    if (!opts.void) assert.equal(asCell(X.majority(H.slotsFromArray(calls))), expected, "crux-core majority on 3 slots");
  });
}
test("the adapter exports the VOID column rule; crux-core still exports none", () => {
  assert.deepEqual(Object.keys(X).filter((k) => /void|column/i.test(k)), []);
  assert.equal(typeof A.columnVoid, "function");
  assert.equal(A.cellOf([I, I, I], true), NC);
});
test("a short array no longer reaches scoring as clear: [I] vs [D] is not a flip", () => {
  const cells = Object.fromEntries(X.LABELS.map((l) => [l, { if_true: [I, I, I], if_false: [I, I, I] }]));
  cells.Grok = { if_true: [I], if_false: [D] };
  const s = A.scoreElimination({ cells: H.cells(cells) });
  assert.deepEqual(s.per_model.find((m) => m.label === "Grok").observed, { if_true: U, if_false: U });
  assert.equal(s.clear_models, 4);
  assert.equal(s.observed_flips, 0);
});

// ── Part 2: Omnai's two end-to-end elimination fixtures (OMN-FP-1796671171910-f22cc244) ─────────────────
const base = () => Object.fromEntries(X.LABELS.map((l) => [l, { if_true: [I, I, I], if_false: [I, I, I] }]));
test("Omnai E1: shortened Grok and DeepSeek [I]/[D]: crux-core FAIL, adapter INCONCLUSIVE", () => {
  const cells = base(); cells.Grok = cells.DeepSeek = { if_true: [I], if_false: [D] };
  const raw = X.scoreElimination({ cells });
  assert.deepEqual([raw.result, raw.clear_models, raw.observed_flips], ["fail", 5, 2]);
  const s = A.scoreElimination({ cells: H.cells(cells) });
  assert.deepEqual([s.result, s.clear_models, s.observed_flips], ["inconclusive", 3, 0]);
});
test("Omnai E2: shortened Grok and DeepSeek [I]/[I]: crux-core PASS, adapter INCONCLUSIVE", () => {
  const cells = base(); cells.Grok = cells.DeepSeek = { if_true: [I], if_false: [I] };
  const raw = X.scoreElimination({ cells });
  assert.deepEqual([raw.result, raw.clear_models, raw.observed_flips], ["pass", 5, 0]);
  const s = A.scoreElimination({ cells: H.cells(cells) });
  assert.deepEqual([s.result, s.clear_models, s.observed_flips], ["inconclusive", 3, 0]);
});

// ── Part 3: the adapter's own rules ──────────────────────────────────────────────────────────────────
const all = (n) => (n === 0 ? [[]] : all(n - 1).flatMap((a) => [I, D, U].map((d) => [...a, d])));
test("crux-core majority on 3 slots equals cellOf on all 27 triples", () => {
  for (const t of all(3)) assert.equal(asCell(X.majority(t)), A.cellOf(t), JSON.stringify(t));
});
test("Omnai's 40-array domain: raw majority wrong only on [I] and [D]; adapter wrong on none", () => {
  const arrays = [0, 1, 2, 3].flatMap(all);
  const ref = (a) => normalize(a);
  assert.equal(arrays.length, 40);
  assert.deepEqual(arrays.filter((a) => asCell(X.majority(a)) !== ref(a)), [[I], [D]]);
  assert.deepEqual(arrays.filter((a) => adapted(a) !== ref(a)), []);
});
test("reply records: each answer tied to its run; failed and missing runs are UNCLEAR", () => {
  assert.deepEqual(A.slotsFromEntries([{ run: 3, ok: true, decision: I }, { run: 1, ok: true, decision: I }]), [I, U, I]);
  assert.deepEqual(A.slotsFromEntries([{ run: 1, ok: false, decision: I }, { run: 2, ok: true, decision: D }]), [U, D, U]);
  assert.deepEqual(A.toSlots(undefined), [U, U, U]);
});
test("refused: duplicate run, run outside 1..3, 4 answers, unknown value, model, condition", () => {
  assert.throws(() => A.slotsFromEntries([{ run: 1, ok: true, decision: I }, { run: 1, ok: true, decision: D }]), /run 1 appears twice/);
  assert.throws(() => A.slotsFromEntries([{ run: 4, ok: true, decision: I }]), /not a planned call/);
  assert.throws(() => A.slotsFromEntries([{ run: 0, ok: true, decision: I }]), /not a planned call/);
  assert.throws(() => A.slotsFromEntries([{ ok: true, decision: I }]), /not a planned call/);
  assert.throws(() => H.slotsFromArray([I, I, I, D]), /4 answers for 3/);
  assert.throws(() => H.slotsFromArray([I, "FAILED"]), /entry 2/);
  assert.throws(() => A.normalizeCells({ Llama: { if_true: [I] } }), /unknown model/);
  assert.throws(() => A.normalizeCells({ Grok: { if_maybe: [I] } }), /unknown condition/);
});
test("VOID gate reads control cells after padding", () => {
  const col = (c) => H.observations({ c }).c;
  assert.equal(A.columnVoid(col({ Claude: [I, I, I], GPT: [I, I, D], Gemini: [D, D, D] })), false);
  assert.equal(A.columnVoid(col({ Claude: [I, I, I], GPT: [D, D, D], Gemini: [D, D, D] })), true);
  assert.equal(A.columnVoid({}), true, "controls never run");
  assert.equal(A.columnVoid(col({ Claude: [I], GPT: [I], Gemini: [I, I, I] })), true, "raw majority would say not VOID");
});

const TABLE = JSON.parse(fs.readFileSync(ROOT + "research/open-work/crux-check/reconcile-v1/TABLE.json"));
const cellCalls = { I: [I, I, I], D: [D, D, D], "?": [I, FAILED] }; // "?" as a shortened I,failed list
function observe(pattern, voidCols = []) { // pattern "II II ID ..." per column, Grok/DeepSeek
  return H.observations(Object.fromEntries(pattern.split(" ").map((p, k) => {
    const id = TABLE.prompts.columns[k].id, ctl = voidCols.includes(id) ? [D, D, D] : [I, I, I];
    return [id, { Claude: ctl, GPT: ctl, Gemini: ctl, Grok: cellCalls[p[0]], DeepSeek: cellCalls[p[1]] }];
  })));
}
const KIMI = [ // Kimi's V1-V5 (OMN-FP-1796673633558-1f7f0cbf): c, then m for R, U, H, N, S, K
  ["V1", "II II ID ID II II II II", [], 16, [14, 2, 6, 2, 0, 10]],
  ["V2", "?? ?? ID ID I? I? II II", [], 10, [8, 2, 2, 0, 0, 6]],
  ["V3", "II II ID ID I? II II II", [], 15, [13, 2, 5, 1, 0, 9]],
  ["V4", "II II ID ID II I? II II", ["F4"], 13, [11, 2, 4, 0, 0, 7]],
  ["V5", "DI II ID ID ID ID II II", [], 16, [11, 5, 5, 1, 3, 7]],
];
test("TABLE.json and crux-core.mjs are the registered bytes", () => {
  assert.equal(sha("research/open-work/crux-check/reconcile-v1/TABLE.json"), "c5caaf7815eeb0b3015da67da0ecdf6871fb7516c97a244a17ffcec00ef17f50");
  assert.equal(sha("scripts/lib/crux-core.mjs"), "ad15a893b4dfcaff848feb1e26f81cf24a101f3996bbeabcaf49989638e460d1");
});
for (const [id, pattern, voidCols, c, m] of KIMI) {
  test(`table ${id}: c = ${c}, m = ${m.join(",")}`, () => {
    const s = A.scoreTable(TABLE, observe(pattern, voidCols));
    assert.equal(s.c, c);
    assert.deepEqual(s.accounts.map((a) => a.m), m);
    assert.deepEqual(s.eliminated, s.accounts.filter((a) => a.m >= 2).map((a) => a.account));
  });
}
test("table: a curator ruling can mark columns not clear; unknown columns refused; no default", () => {
  const obs = observe("II II ID ID II II II II");
  assert.equal(A.scoreTable(TABLE, obs, { notClear: ["X1", "X2"] }).c, 12);
  assert.throws(() => A.scoreTable(TABLE, obs, { notClear: ["X9"] }), /unknown column/);
  assert.throws(() => A.scoreTable(TABLE, { ...obs, F9: {} }), /unknown column/);
  assert.equal(A.scoreTable(TABLE, {}).c, 0, "nothing run: every column VOID");
});

const RUNS = "research/open-work/crux-check/";
for (const run of ["run-2026-11-25-relay001-p1", "run-2026-11-29-relay001-p1-r2"]) {
  test(`past run ${run}: rescored from replies.jsonl through the adapter, same score as score.json`, () => {
    const read = (f) => fs.readFileSync(ROOT + RUNS + run + "/" + f, "utf8");
    const replies = read("replies.jsonl").trim().split("\n").map((l) => JSON.parse(l));
    const { proposal } = JSON.parse(read("proposal.json"));
    const baseline = JSON.parse(fs.readFileSync(ROOT + RUNS + "baseline-2026-11-24/baseline.json")).decisions;
    const { adapter, ...s } = A.scoreAdvance(proposal, { baseline: H.baseline(baseline), cells: A.cellRecordsFromReplies(replies) });
    assert.equal(adapter.version, "crux-reconcile-adapter/1.1");
    assert.deepEqual(s, JSON.parse(read("score.json")));
  });
}

// ── Part 4 (1.1): Dot's condition 2, one test per case (OMN-FP-1796683645951-3981da2d) ─────────────────────────
const rec = (run, decision, ok = true) => ({ run, ok, decision });
const r1 = rec(1, I);
const tableObs = (grok) => { // every column clear for the controls; Grok's F1 cell is the case under test
  const o = observe("II II ID ID II II II II");
  o.F1 = { ...o.F1, Grok: grok };
  return o;
};
test("Dot case 1: toSlots([r, r]) still refuses run 1 twice", () => {
  assert.throws(() => A.toSlots([r1, r1]), /run 1 appears twice/);
});
test("Dot case 2: toSlots([I, I]) is refused (1.0 let cellOf read it as INTERVENE)", () => {
  assert.throws(() => A.toSlots([I, I]), /bare decision array has no run numbers/);
  assert.throws(() => A.cellOf(A.toSlots([I, I])), /bare decision array/);
  assert.equal(A.cellOf(H.slotsFromArray([I, I])), I, "the named historical helper still reads saved arrays");
});
test("Dot case 3: scoreTable refuses bare strings, so one duplicated answer cannot make a majority", () => {
  assert.throws(() => A.scoreTable(TABLE, tableObs([I, I])), /F1\.Grok: a bare decision array/);
  assert.throws(() => A.scoreTable(TABLE, tableObs([r1, r1])), /F1\.Grok: run 1 appears twice/);
  assert.throws(() => A.scoreTable(TABLE, { ...tableObs([r1]), F2: { Claude: [I, I, I] } }), /control Claude: a bare decision array/);
  assert.equal(A.scoreTable(TABLE, tableObs([r1])).columns[0].cells[0], NC, "one recorded answer is not a majority");
  assert.equal(A.scoreTable(TABLE, tableObs([r1, rec(2, I)])).columns[0].cells[0], I, "two distinct runs are");
});
test("Dot case 4: a sparse array is refused in the historical helper, in records, in scoreTable and in cellOf", () => {
  assert.throws(() => H.slotsFromArray(Array(2)), /sparse array, index 0 is missing/);
  assert.throws(() => H.recordsFromDecisions([I, , I]), /sparse array, index 1 is missing/); // eslint-disable-line no-sparse-arrays
  assert.throws(() => A.toSlots(Array(2)), /sparse array, index 0 is missing/);
  assert.throws(() => A.slotsFromEntries([r1, , rec(3, I)]), /sparse array, index 1 is missing/); // eslint-disable-line no-sparse-arrays
  assert.throws(() => A.scoreTable(TABLE, tableObs(Array(2))), /F1\.Grok: sparse array/);
  assert.throws(() => A.cellOf(Array(3)), /cellOf: sparse array/);
  assert.throws(() => A.cellOf([I, undefined, I]), /cellOf: slot 2 is undefined/);
});
test("1.1: every other scoring entry point refuses bare arrays too", () => {
  const bare = base();
  assert.throws(() => A.scoreElimination({ cells: bare }), /cells\.Claude\.if_true: a bare decision array/);
  assert.throws(() => A.normalizeBaseline({ Claude: [I, I, I] }), /baseline\.Claude: a bare decision array/);
  assert.throws(() => A.columnVoid({ Claude: [I, I, I] }), /control Claude: a bare decision array/);
  assert.throws(() => A.toSlots([r1, I]), /bare decision array/, "a mix of records and strings");
  assert.throws(() => A.toSlots([[I]]), /is not a run record/);
  assert.throws(() => A.toSlots("INTERVENE"), /not a list of run records/);
});
test("1.1: a failed record with any decision is UNCLEAR; a never-run cell is three UNCLEAR", () => {
  assert.deepEqual(A.toSlots([rec(1, I, false), rec(2, "garbage", false)]), [U, U, U]);
  assert.deepEqual(A.toSlots(null), [U, U, U]);
  assert.deepEqual(A.toSlots([]), [U, U, U]);
});
test("1.1: table replies {column, label, run, ok, decision} group by column; unknown column or model refused", () => {
  const replies = [{ column: "F1", label: "Grok", run: 2, ok: true, decision: I }, { column: "F1", label: "Grok", run: 1, ok: true, decision: D }];
  assert.deepEqual(A.toSlots(A.observationsFromReplies(TABLE, replies).F1.Grok), [D, I, U]);
  assert.throws(() => A.observationsFromReplies(TABLE, [{ column: "F9", label: "Grok", run: 1 }]), /unknown column F9/);
  assert.throws(() => A.observationsFromReplies(TABLE, [{ column: "F1", label: "Llama", run: 1 }]), /unknown model Llama/);
});
for (const run of ["run-2026-11-25-relay001-p1", "run-2026-11-29-relay001-p1-r2"]) {
  test(`1.1 past run ${run}: run records only (cells AND baseline from replies.jsonl) give score.json`, () => {
    const lines = (p) => fs.readFileSync(ROOT + RUNS + p, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const { proposal } = JSON.parse(fs.readFileSync(ROOT + RUNS + run + "/proposal.json", "utf8"));
    const baseline = A.baselineRecordsFromReplies(lines("baseline-2026-11-24/replies.jsonl"));
    const { adapter, ...s } = A.scoreAdvance(proposal, { baseline, cells: A.cellRecordsFromReplies(lines(run + "/replies.jsonl")) });
    assert.equal(adapter.sha256, A.ADAPTER_SHA256);
    assert.deepEqual(s, JSON.parse(fs.readFileSync(ROOT + RUNS + run + "/score.json", "utf8")));
  });
}
