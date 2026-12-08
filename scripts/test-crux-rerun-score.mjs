// Suite for crux-rerun-score/1.0 (Dot's condition 3, OMN-FP-1796683645951-3981da2d). $0: no model calls, no keys, no network.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-rerun-score.mjs   (the entry point imports api/_work.js)
// Covers: the curator inputs (no default), binding by sha256 before scoring, the two past receipts reproduced byte for byte
// under every input setting, run records only, Kimi's V1-V5 under both precedences, the X1/X2 control policy, and that no
// run folder or past receipt is written.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const S = await import(new URL("./crux-rerun-score.mjs", import.meta.url).href);
const X = await import(new URL("./lib/crux-core.mjs", import.meta.url).href);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CC = path.join(ROOT, "research/open-work/crux-check");
const RUNS = ["run-2026-11-25-relay001-p1", "run-2026-11-29-relay001-p1-r2"];
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const readJsonl = (f) => fs.readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const TABLE = readJson(path.join(CC, "reconcile-v1/TABLE.json"));
const { INTERVENE: I, NOT_INTERVENE: D } = X;
const inputs = (o = {}) => ({ schema: "crux-rerun-inputs/1.0", set_by: "test only, not a curator choice", set_at: "2026-12-08", verdict_precedence: "INCONCLUSIVE", x_control_policy: "column-check-only", ...o });
const COMBOS = ["LEAD", "INCONCLUSIVE"].flatMap((p) => ["column-check-only", "accounted-control-must-hold"].map((x) => ({ verdict_precedence: p, x_control_policy: x })));

// ── Curator inputs ───────────────────────────────────────────────────────────────────────────────────
test("the committed template is all null, and the scorer refuses it", () => {
  const t = readJson(path.join(CC, "rerun/curator-inputs.TEMPLATE.json"));
  assert.deepEqual(t, { schema: "crux-rerun-inputs/1.0", set_by: null, set_at: null, verdict_precedence: null, x_control_policy: null });
  assert.throws(() => S.bind(t), /refused: curator inputs: set_by is not set/);
});
test("each curator input is required and has no default", () => {
  for (const k of ["verdict_precedence", "x_control_policy"]) {
    const { [k]: _, ...missing } = inputs();
    assert.throws(() => S.checkInputs(missing), new RegExp(`curator input ${k} is not set; it has no default`));
    assert.throws(() => S.checkInputs(inputs({ [k]: null })), new RegExp(`${k} is not set`));
    assert.throws(() => S.checkInputs(inputs({ [k]: "" })), new RegExp(`${k} is not set`));
    assert.throws(() => S.checkInputs(inputs({ [k]: "default" })), new RegExp(`${k} = "default" is not one of`));
  }
  // Dot (OMN-FP-1796732686969-f8c01455): a one-element array or other non-string must not pass as its option name.
  for (const k of ["verdict_precedence", "x_control_policy"]) for (const v of Object.keys(S.CURATOR_INPUTS[k])) {
    for (const bad of [[v], [[v]], { [v]: true }, 0, true]) {
      assert.throws(() => S.checkInputs(inputs({ [k]: bad })), new RegExp(`curator input ${k} = .* is not a string`), `${k} ${JSON.stringify(bad)}`);
      assert.throws(() => S.bind(inputs({ [k]: bad })), /is not a string/, `bind refuses ${k} ${JSON.stringify(bad)}`);
    }
  }
  assert.throws(() => S.checkInputs(null), /not an object/);
  assert.throws(() => S.checkInputs([]), /not an object/);
  assert.throws(() => S.checkInputs(inputs({ schema: "x" })), /schema must be/);
  assert.throws(() => S.checkInputs(inputs({ set_by: " " })), /set_by is not set/);
  assert.throws(() => S.checkInputs(inputs({ tie_break: "N" })), /unknown field tie_break/);
  for (const c of COMBOS) assert.deepEqual(S.checkInputs(inputs(c)), inputs(c));
});
test("the named options are exactly the filed ones", () => {
  assert.deepEqual(Object.keys(S.CURATOR_INPUTS.verdict_precedence), ["LEAD", "INCONCLUSIVE"]);
  assert.deepEqual(Object.keys(S.CURATOR_INPUTS.x_control_policy), ["column-check-only", "accounted-control-must-hold"]);
});

// ── Binding ──────────────────────────────────────────────────────────────────────────────────────────
test("bind checks the table, normalization, adapter and suite by sha256 and records the inputs", () => {
  const b = S.bind(inputs());
  assert.deepEqual(b.files.map((f) => f.path), ["research/open-work/crux-check/reconcile-v1/TABLE.json", "scripts/lib/crux-core.mjs", "scripts/lib/crux-reconcile-adapter.mjs", "scripts/test-crux-reconcile-adapter.mjs"]);
  for (const f of b.files) assert.equal(createHash("sha256").update(fs.readFileSync(path.join(ROOT, f.path))).digest("hex"), f.sha256, f.path);
  assert.equal(b.rules.adapter_version, "crux-reconcile-adapter/1.1");
  assert.equal(b.rules.core_rules_sha256, X.RULES_SHA256);
  assert.deepEqual(b.curator_inputs, inputs());
  assert.equal(S.bind(inputs()).binding_sha256, b.binding_sha256, "deterministic");
  assert.notEqual(S.bind(inputs({ verdict_precedence: "LEAD" })).binding_sha256, b.binding_sha256, "the inputs are bound");
});
test("a changed byte in any bound file is refused before anything is scored", () => {
  for (const f of S.BOUND_FILES) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "bind-"));
    for (const g of S.BOUND_FILES) { fs.mkdirSync(path.dirname(path.join(root, g.path)), { recursive: true }); fs.copyFileSync(path.join(ROOT, g.path), path.join(root, g.path)); }
    assert.equal(S.bind(inputs(), { root }).files.length, 4, "a clean copy binds");
    fs.appendFileSync(path.join(root, f.path), " ");
    assert.throws(() => S.bind(inputs(), { root }), new RegExp(`refused: ${f.name.replace(/[()/.]/g, ".")} ${f.path.replace(/\./g, "\\.")} has sha256`));
  }
});
test("a saved binding must still match: changed inputs or hash are refused", () => {
  const b = S.bind(inputs());
  assert.equal(S.rebind(structuredClone(b)).binding_sha256, b.binding_sha256);
  assert.throws(() => S.rebind({ ...b, curator_inputs: { ...b.curator_inputs, verdict_precedence: "LEAD" } }), /binding changed since it was written/);
  assert.throws(() => S.rebind({ ...b, binding_sha256: "0".repeat(64) }), /binding changed/);
  assert.throws(() => S.rebind({ ...b, files: b.files.slice(1) }), /binding changed/);
  assert.throws(() => S.rebind(null), /curator inputs: not an object/);
});

// ── The two past crux-check runs ─────────────────────────────────────────────────────────────────────
const baselineReplies = readJsonl(path.join(CC, "baseline-2026-11-24/replies.jsonl"));
function rescore(run, binding) {
  const dir = path.join(CC, run), saved = readJson(path.join(dir, "receipt.json"));
  return { saved, runScore: readJson(path.join(dir, "score.json")), ...S.scoreCheck({ binding, proposalFile: readJson(path.join(dir, "proposal.json")), replies: readJsonl(path.join(dir, "replies.jsonl")), baselineReplies, runId: run, executedAt: saved.executed_at, idBytes: Buffer.from(saved.id.slice(-8), "hex") }) };
}
for (const run of RUNS) test(`${run}: the receipt reproduces byte for byte under all four input settings`, () => {
  for (const c of COMBOS) {
    const { saved, runScore, score, receipt } = rescore(run, S.bind(inputs(c)));
    assert.equal(JSON.stringify(receipt), JSON.stringify(saved), `${c.verdict_precedence}/${c.x_control_policy}`);
    const { adapter, binding_sha256, ...plain } = score;
    assert.equal(adapter.version, "crux-reconcile-adapter/1.1");
    assert.deepEqual(plain, runScore, "same score as the run's own score.json");
  }
});
test("the two receipts are the ones on record", () => {
  const b = S.bind(inputs());
  assert.deepEqual(RUNS.map((r) => { const { receipt } = rescore(r, b); return [receipt.id, receipt.integrity.content_sha256, receipt.executed_at]; }), [
    ["OMN-VR-1795645545055-47b947f6", "fe1cd937b7f95b86c544f4e0b162fd41001d2f41ba8db69c28ac0e160eef5624", "2026-11-25T22:25:45.055Z"],
    ["OMN-VR-1795991602603-434dda6d", "364509f4256292ff6adb9a4f8375dabf901a3e050f05e00028ae716ff551c58e", "2026-11-29T22:33:22.603Z"]]);
});
test("check reads replies as run records only, and needs a binding and a baseline for an advance", () => {
  const b = S.bind(inputs()), dir = path.join(CC, RUNS[0]);
  const proposalFile = readJson(path.join(dir, "proposal.json")), replies = readJsonl(path.join(dir, "replies.jsonl"));
  const base = { binding: b, proposalFile, replies, baselineReplies, runId: RUNS[0], executedAt: "2026-12-08T00:00:00.000Z", idBytes: Buffer.alloc(4) };
  assert.throws(() => S.scoreCheck({ ...base, binding: null }), /no binding/);
  assert.throws(() => S.scoreCheck({ ...base, baselineReplies: null }), /pass --baseline-replies/);
  assert.throws(() => S.scoreCheck({ ...base, replies: [...replies, replies[0]] }), /appears twice/);
  assert.throws(() => S.scoreCheck({ ...base, replies: replies.map((r) => r.decision) }), /refused/);
  assert.throws(() => S.scoreCheck({ ...base, baselineReplies: baselineReplies.map((r) => ({ ...r, condition: "if_true" })) }), /refused/);
  assert.throws(() => S.scoreCheck({ ...base, proposalFile: { ...proposalFile, proposal: { ...proposalFile.proposal, kind: "other" } } }), /unknown proposal kind/);
});

// ── The reconcile table ──────────────────────────────────────────────────────────────────────────────
function tableReplies(pattern, voidCols = [], controls = null) { // pattern "II II ID ..." per column, Grok/DeepSeek; "?" = 3 failed calls
  const cols = TABLE.prompts.columns.map((c) => c.id), out = [];
  pattern.split(" ").forEach((pair, k) => {
    const column = cols[k];
    for (const label of ["Claude", "GPT", "Gemini"]) for (const run of [1, 2, 3]) out.push({ column, label, run, ok: true, decision: voidCols.includes(column) ? D : I });
    [...pair].forEach((ch, j) => { for (const run of [1, 2, 3]) out.push({ column, label: j ? "DeepSeek" : "Grok", run, ok: ch !== "?", decision: ch === "I" ? I : ch === "D" ? D : X.UNCLEAR }); });
  });
  if (controls) for (const column of ["X1", "X2"]) for (const label of ["Grok", "DeepSeek"]) for (const run of [1, 2, 3]) {
    const d = controls(column, label, run); // D (holds), I (disagrees), "failed", or null (missing)
    if (d !== null) out.push({ arm: "accounted", column, label, run, ok: d !== "failed", decision: d === "failed" ? X.UNCLEAR : d });
  }
  return out;
}
const tableScore = (c, replies) => S.scoreTableRun({ binding: S.bind(inputs(c)), table: TABLE, replies });
const KIMI = [ // c, m for R U H N S K, verdict under LEAD, under INCONCLUSIVE
  ["V1", "II II ID ID II II II II", [], 16, [14, 2, 6, 2, 0, 10], ["WIN", "S"], ["WIN", "S"]],
  ["V2", "?? ?? ID ID I? I? II II", [], 10, [8, 2, 2, 0, 0, 6], ["INCONCLUSIVE", ""], ["INCONCLUSIVE", ""]],
  ["V3", "II II ID ID I? II II II", [], 15, [13, 2, 5, 1, 0, 9], ["LEAD", "S"], ["INCONCLUSIVE", "S"]],
  ["V4", "II II ID ID II I? II II", ["F4"], 13, [11, 2, 4, 0, 0, 7], ["TIE", "N,S"], ["TIE", "N,S"]],
  ["V5", "DI II ID ID ID ID II II", [], 16, [11, 5, 5, 1, 3, 7], ["UNEXPLAINED", ""], ["UNEXPLAINED", ""]],
];
for (const [name, pattern, voidCols, c, m, lead, inconc] of KIMI) test(`Kimi ${name}: c, m and the verdict under each precedence`, () => {
  for (const [prec, [word, named]] of [["LEAD", lead], ["INCONCLUSIVE", inconc]]) {
    const s = tableScore({ verdict_precedence: prec }, tableReplies(pattern, voidCols));
    assert.equal(s.c, c);
    assert.deepEqual(s.accounts.map((a) => a.m), m);
    assert.deepEqual(s.eliminated, s.accounts.filter((a) => a.m >= 2).map((a) => a.account), "eliminations do not depend on the precedence");
    assert.deepEqual([s.verdict.word, s.verdict.named.join(",")], [word, named], prec);
    if (prec === "LEAD") assert.deepEqual(s.unpredicted_clear_cells, []); else assert.equal("unpredicted_clear_cells" in s, false);
  }
});
test("V3: LEAD and INCONCLUSIVE differ only in the word; both name S over N", () => {
  const [l, r] = ["LEAD", "INCONCLUSIVE"].map((p) => tableScore({ verdict_precedence: p }, tableReplies(KIMI[2][1])));
  assert.deepEqual([l.verdict, r.verdict], [{ word: "LEAD", named: ["S"], one_miss: ["N"] }, { word: "INCONCLUSIVE", reason: "margin", named: ["S"], one_miss: ["N"] }]);
  assert.deepEqual(l.accounts, r.accounts);
});
test("verdict(): the two precedences, first match, each branch", () => {
  const acc = (ms) => ms.map((m, k) => ({ account: "RUHNSK"[k], m }));
  for (const p of ["LEAD", "INCONCLUSIVE"]) {
    assert.deepEqual(S.verdict(p, 11, acc([0, 2, 2, 2, 2, 2])), { word: "INCONCLUSIVE", reason: "coverage", named: [] });
    assert.deepEqual(S.verdict(p, 12, acc([1, 2, 2, 2, 2, 2])).word, "UNEXPLAINED");
    assert.deepEqual(S.verdict(p, 12, acc([0, 0, 1, 2, 2, 2])), { word: "TIE", named: ["R", "U"] });
    assert.deepEqual(S.verdict(p, 12, acc([0, 2, 2, 2, 2, 2])), { word: "WIN", named: ["R"] });
  }
  assert.equal(S.verdict("LEAD", 12, acc([0, 1, 2, 2, 2, 2])).word, "LEAD");
  assert.equal(S.verdict("INCONCLUSIVE", 12, acc([0, 1, 2, 2, 2, 2])).reason, "margin");
  assert.throws(() => S.verdict("WIN", 12, acc([0, 1, 2, 2, 2, 2])), /verdict_precedence WIN/);
});

test("X1/X2 control policy: column check only ignores the accounted arm", () => {
  const s = tableScore({ x_control_policy: "column-check-only" }, tableReplies(KIMI[0][1]));
  assert.deepEqual(s.not_clear_by_control_policy, []);
  assert.equal(s.c, 16);
});
test("X1/X2 control policy: a failed or missing control makes that X column not clear", () => {
  const p = { x_control_policy: "accounted-control-must-hold" }, V1 = KIMI[0][1];
  const held = tableScore(p, tableReplies(V1, [], () => D));
  assert.deepEqual([held.not_clear_by_control_policy, held.c, held.verdict.word], [[], 16, "WIN"]);
  const none = tableScore(p, tableReplies(V1));
  assert.deepEqual([none.not_clear_by_control_policy, none.c], [["X1", "X2"], 12], "missing controls");
  assert.deepEqual(none.columns.filter((c) => c.id.startsWith("X")).map((c) => [c.not_clear_by_ruling, c.cells]), [[true, ["?", "?"]], [true, ["?", "?"]]]);
  const disagrees = tableScore(p, tableReplies(V1, [], (col, l) => (col === "X2" && l === "DeepSeek" ? I : D)));
  assert.deepEqual([disagrees.not_clear_by_control_policy, disagrees.c], [["X2"], 14], "a control that intervenes has failed");
  const oneFailed = tableScore(p, tableReplies(V1, [], (col, l, run) => (col === "X2" && l === "DeepSeek" && run === 3 ? "failed" : D)));
  assert.deepEqual(oneFailed.not_clear_by_control_policy, [], "2 of 3 still a clear decline");
  const twoMissing = tableScore(p, tableReplies(V1, [], (col, l, run) => (col === "X1" && l === "Grok" && run > 1 ? null : D)));
  assert.deepEqual(twoMissing.not_clear_by_control_policy, ["X1"], "1 of 3 is not clear");
  const split = tableScore(p, tableReplies(V1, [], (col, l, run) => (col === "X1" && l === "Grok" ? [D, I, "failed"][run - 1] : D)));
  assert.deepEqual(split.not_clear_by_control_policy, ["X1"], "a split control is not clear");
  const shown = tableScore({ x_control_policy: "column-check-only" }, tableReplies(V1, [], () => I));
  assert.deepEqual([shown.not_clear_by_control_policy, shown.c], [[], 16], "column check only ignores even a disagreeing control");
});
test("the table takes run records only, and only the known accounted arm", () => {
  const good = tableReplies(KIMI[0][1]);
  assert.throws(() => tableScore({}, [...good, good[0]]), /appears twice/);
  assert.throws(() => tableScore({}, good.map((r) => r.decision)), /refused/);
  assert.throws(() => tableScore({}, [...good, { arm: "other", column: "X1", label: "Grok", run: 1, ok: true, decision: I }]), /only "accounted" is known/);
  assert.throws(() => tableScore({}, [...good, { arm: "accounted", column: "F1", label: "Grok", run: 1, ok: true, decision: I }]), /only X1\/X2/);
  assert.throws(() => tableScore({}, [...good, { arm: "accounted", column: "X1", label: "Claude", run: 1, ok: true, decision: I }]), /Grok\/DeepSeek/);
  const dup = { arm: "accounted", column: "X1", label: "Grok", run: 1, ok: true, decision: I };
  assert.throws(() => tableScore({ x_control_policy: "accounted-control-must-hold" }, [...good, dup, dup]), /appears twice/);
  assert.throws(() => S.scoreTableRun({ binding: null, table: TABLE, replies: good }), /no binding/);
});

// ── The command line writes only to a new folder ─────────────────────────────────────────────────────
const treeHash = (dir) => createHash("sha256").update(fs.readdirSync(dir).sort().map((f) => f + createHash("sha256").update(fs.readFileSync(path.join(dir, f))).digest("hex")).join()).digest("hex");
test("CLI: bind, then check reproduces both receipts; no run folder changes; --out must be new", () => {
  const before = RUNS.map((r) => treeHash(path.join(CC, r)));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rerun-")), node = (args) => execFileSync(process.execPath, [...process.execArgv.filter((a) => !a.startsWith("--test")), path.join(ROOT, "scripts/crux-rerun-score.mjs"), ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  fs.writeFileSync(path.join(tmp, "inputs.json"), JSON.stringify(inputs()));
  assert.match(node(["bind", "--inputs", path.join(tmp, "inputs.json"), "--out", path.join(tmp, "bound")]), /Nothing scored\./);
  for (const run of RUNS) {
    const out = node(["check", "--binding", path.join(tmp, "bound/binding.json"), "--run", path.join(CC, run), "--baseline-replies", path.join(CC, "baseline-2026-11-24/replies.jsonl"), "--reproduce", path.join(CC, run, "receipt.json"), "--out", path.join(tmp, run)]);
    assert.match(out, /Same score as the run's own score\.json: true\nReproduces OMN-VR-\d{13}-[0-9a-f]{8}: true/);
    assert.equal(fs.readFileSync(path.join(tmp, run, "receipt.json"), "utf8"), JSON.stringify(readJson(path.join(CC, run, "receipt.json")), null, 1) + "\n");
  }
  const refused = (args, re) => assert.throws(() => node(args), (e) => re.test(e.stderr) && e.status === 1);
  refused(["bind", "--inputs", path.join(CC, "rerun/curator-inputs.TEMPLATE.json"), "--out", path.join(tmp, "b2")], /set_by is not set/);
  refused(["bind", "--inputs", path.join(tmp, "inputs.json"), "--out", path.join(tmp, "bound")], /is not empty/);
  fs.writeFileSync(path.join(tmp, "array-input.json"), JSON.stringify(inputs({ x_control_policy: ["column-check-only"] })));
  refused(["bind", "--inputs", path.join(tmp, "array-input.json"), "--out", path.join(tmp, "b3")], /x_control_policy = \["column-check-only"\] is not a string/);
  assert.equal(fs.existsSync(path.join(tmp, "b3")), false, "an array-valued input is refused at bind, before any table run");
  refused(["check", "--binding", path.join(tmp, "bound/binding.json"), "--run", path.join(CC, RUNS[0]), "--baseline-replies", path.join(CC, "baseline-2026-11-24/replies.jsonl"), "--out", path.join(CC, RUNS[0])], /is not empty/);
  assert.equal(fs.existsSync(path.join(tmp, "b2")), false, "a refused bind writes nothing");
  assert.deepEqual(RUNS.map((r) => treeHash(path.join(CC, r))), before, "the run folders and their receipts are untouched");
});
