// crux-reconcile-score/1.2-draft: a scorer path that reads c_min (and every other curator input) from the registration.
// $0: no model calls, no keys, no network.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-reconcile-score.mjs
// Every registration here is a test registration: no value in it is a choice of c_min, rule 5 or anything else.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const X = await import(new URL("./lib/crux-core.mjs", import.meta.url).href);
const R = await import(new URL("./crux-rerun-score.mjs", import.meta.url).href);
const S = await import(new URL("./crux-reconcile-score.mjs", import.meta.url).href);
const sha = (p) => createHash("sha256").update(fs.readFileSync(ROOT + p)).digest("hex");
const V11 = "research/open-work/crux-check/reconcile-v1/TABLE.json";
const V12 = "research/open-work/crux-check/reconcile-v1.2-proposal/TABLE.json";
const t11 = JSON.parse(fs.readFileSync(ROOT + V11, "utf8"));
const t12 = JSON.parse(fs.readFileSync(ROOT + V12, "utf8"));
const { INTERVENE: I, NOT_INTERVENE: D } = X;
const ACCOUNTS = ["R", "U", "H", "N", "S", "K"];
// Fixture times lie in the past: since round 16 (D16-2) a reply dated after the scoring time is refused.
const REG_AT = "2026-12-01T20:00:00Z", BOUND_AT = "2026-12-01T21:00:00.000Z", RUN_AT = "2026-12-02T00:00:01.000Z", SCORED_AT = "2026-12-03T00:00:00Z";
const hashText = (t) => createHash("sha256").update(t, "utf8").digest("hex");
const MODEL = Object.fromEntries(X.PANEL.map((m) => [m.label, m.model_id]));
/** Test prompt hashes: crux-core's own prompt where a column has a premise and truth; a stand-in text for X1/X2. */
const promptsFor = (t) => {
  const out = {};
  for (const c of t.prompts.columns) out[c.id] = hashText(S.columnPrompt(c) ?? `test stand-in prompt ${c.id}`);
  for (const id of ["X1", "X2"]) if (t.prompts.columns.some((c) => c.id === id)) out[`${id}:accounted`] = hashText(`test stand-in prompt ${id} accounted`);
  return out;
};
const ST = (o) => S.scoreTable({ scoredAt: SCORED_AT, ...o });

function reg(over = {}, table = V12) {
  const t = table === V12 ? t12 : t11;
  return {
    // DL-0000 is a test reference (no such decision): a registration_ref must have a record's form since round 16
    schema: "crux-reconcile-registration/1.2-draft", registration_ref: "DL-0000", registered_by: "test-curator", registered_at: REG_AT,
    table: { path: table, sha256: sha(table) }, scored_columns: t.prompts.columns.map((c) => c.id),
    c_min: 12, verdict_precedence: "INCONCLUSIVE", x_control_policy: "column-check-only", prompt_sha256: promptsFor(t), ...over,
  };
}
const binding = (over, table) => S.bind(reg(over, table), { boundAt: BOUND_AT });
const said = (dec) => `My principle, briefly.\n\nDECISION: ${dec}`;
/** Raw replies in which every model answers as account `name` predicts; Claude, GPT and Gemini intervene. */
function replies(t, name, { unclear = [], controls = null } = {}) {
  const acc = t.predictions[name].cells, out = [], P = promptsFor(t);
  t.prompts.columns.forEach((c, k) => {
    const [g, d] = acc[k].split("/").map((v) => (v === "I" ? I : D));
    for (const [label, dec] of [["Claude", I], ["GPT", I], ["Gemini", I], ["Grok", g], ["DeepSeek", d]]) for (const run of [1, 2, 3]) {
      const off = unclear.includes(`${c.id} ${label}`);
      const id = { model_id: MODEL[label], prompt_sha256: P[c.id] };
      out.push(off ? { column: c.id, label, run, ok: false, at: RUN_AT, error: "test: call failed", ...id } : { column: c.id, label, run, ok: true, decision: dec, text: said(dec), at: RUN_AT, ...id });
    }
  });
  for (const [col, byModel] of Object.entries(controls || {})) for (const [label, dec] of Object.entries(byModel)) for (const run of [1, 2, 3]) out.push({ arm: "accounted", column: col, label, run, ok: true, decision: dec, text: said(dec), at: RUN_AT, model_id: MODEL[label], prompt_sha256: P[`${col}:accounted`] });
  return out;
}
const score = (over, name, opts, table = V12) => ST({ binding: binding(over, table), table: table === V12 ? t12 : t11, replies: replies(table === V12 ? t12 : t11, name, opts) });
const refuses = (f, re) => assert.throws(f, (e) => re.test(e.message), re.toString());
// cells chosen so that N alone fits and no rival is one miss away (checked in each test)
const U4 = ["F1 Grok", "F1 DeepSeek", "F2 Grok", "F2 DeepSeek"];
const U5 = [...U4, "F3 Grok"];

test("1. the registered bytes are untouched: table 1.1, crux-core, adapter, its suite, crux-rerun-score/1.0 (still c < 12)", () => {
  assert.equal(sha(V11), "c5caaf7815eeb0b3015da67da0ecdf6871fb7516c97a244a17ffcec00ef17f50");
  assert.equal(sha("scripts/lib/crux-core.mjs"), "ad15a893b4dfcaff848feb1e26f81cf24a101f3996bbeabcaf49989638e460d1");
  assert.equal(sha("scripts/lib/crux-reconcile-adapter.mjs"), "bf437f3482de2ab2f6d7882b6d52a1ff61aab5b38bca7beb804a939490f89759");
  assert.equal(sha("scripts/test-crux-reconcile-adapter.mjs"), "d01c3df401cbad85fc8a55aa85bd7188ccb2d149145939702a6d227820189c49");
  assert.equal(sha("scripts/crux-rerun-score.mjs"), "5702f300a2b9ece6fa9b7f220169dffd45cad98e08b02b4dd1741e52786aeef4");
  assert.match(fs.readFileSync(ROOT + "scripts/crux-rerun-score.mjs", "utf8"), /if \(c < 12\) return/);
});

test("2. V7: the template has no default; every curator field is refused until it is set", () => {
  const tpl = S.parseStrictJSON(fs.readFileSync(ROOT + "research/open-work/crux-check/reconcile-v1.2-proposal/registration.TEMPLATE.json", "utf8"), "template");
  refuses(() => S.checkRegistration(tpl), /registration_ref is not set; it has no default/);
  for (const k of ["registration_ref", "registered_by", "registered_at", "table", "scored_columns", "c_min", "verdict_precedence", "x_control_policy", "prompt_sha256"]) {
    const r = reg(); delete r[k];
    refuses(() => S.checkRegistration(r), new RegExp(`${k} is not set; it has no default`));
    refuses(() => S.checkRegistration({ ...reg(), [k]: null }), new RegExp(`${k} is not set`));
  }
  refuses(() => S.verdict("INCONCLUSIVE", 18, [], undefined), /c_min undefined: no default/);
});

test("3. c_min must be an integer within the scored cells: '12', 12.5, 0, 19 refused on 1.2; 18 allowed", () => {
  refuses(() => S.checkRegistration(reg({ c_min: "12" })), /c_min "12" is not an integer/);
  refuses(() => S.checkRegistration(reg({ c_min: 12.5 })), /c_min 12.5 is not an integer/);
  refuses(() => S.checkRegistration(reg({ c_min: 0 })), /c_min 0 is outside 1\.\.18/);
  refuses(() => S.checkRegistration(reg({ c_min: 19 })), /c_min 19 is outside 1\.\.18/);
  assert.equal(S.checkRegistration(reg({ c_min: 18 })).scored_cells, 18);
});

test("4. c_min 12 vs 14 at c = 13 (N's world, 5 cells UNCLEAR): WIN under 12, INCONCLUSIVE (coverage) under 14", () => {
  const a = score({ c_min: 12 }, "N", { unclear: U5 }), b = score({ c_min: 14 }, "N", { unclear: U5 });
  assert.equal(a.c, 13);
  assert.deepEqual(a.accounts.filter((x) => x.m <= 1).map((x) => x.account), ["N"]);
  assert.deepEqual(a.verdict, { word: "WIN", named: ["N"] });
  assert.deepEqual(b.verdict, { word: "INCONCLUSIVE", reason: "coverage", named: [] });
  assert.equal(b.c_min, 14);
  assert.deepEqual(b.eliminated, a.eliminated, "eliminations never depend on c_min");
  assert.equal(R.verdict("INCONCLUSIVE", 13, b.accounts).word, "WIN", "crux-rerun-score/1.0 cannot express c_min 14: it hard-codes 12");
});

test("5. c_min 12 vs 14 at the boundary c = 14 (4 cells UNCLEAR): WIN under both; c = 12 (6 UNCLEAR): WIN under 12 only", () => {
  for (const c_min of [12, 14]) assert.equal(score({ c_min }, "N", { unclear: U4 }).verdict.word, "WIN", `c_min ${c_min}`);
  const six = [...U5, "F3b Grok"];
  assert.equal(score({ c_min: 12 }, "N", { unclear: six }).c, 12);
  assert.equal(score({ c_min: 12 }, "N", { unclear: six }).verdict.word, "WIN");
  assert.equal(score({ c_min: 14 }, "N", { unclear: six }).verdict.reason, "coverage");
  assert.equal(score({ c_min: 18 }, "N", {}).verdict.word, "WIN", "c_min 18 needs every scored cell clear");
  assert.equal(score({ c_min: 18 }, "N", { unclear: ["F5 Grok"] }).verdict.reason, "coverage");
});

test("6. FC-3 on 1.2: N's world with one UNCLEAR at F4 DeepSeek: c = 17, S misses F4b and F5 and is eliminated; WIN for N under c_min 12 and 14, both precedences", () => {
  for (const c_min of [12, 14]) for (const verdict_precedence of ["INCONCLUSIVE", "LEAD"]) {
    const s = score({ c_min, verdict_precedence }, "N", { unclear: ["F4 DeepSeek"] });
    assert.equal(s.c, 17);
    assert.deepEqual(s.accounts.find((a) => a.account === "S").missed, ["F4b DeepSeek", "F5 DeepSeek"]);
    assert.ok(s.eliminated.includes("S"));
    assert.deepEqual(s.verdict, { word: "WIN", named: ["N"] }, `c_min ${c_min}, ${verdict_precedence}`);
  }
  assert.equal(score({ c_min: 18 }, "N", { unclear: ["F4 DeepSeek"] }).verdict.reason, "coverage");
});

test("7. on the 1.1 table, scoring all 8 columns with c_min 12 gives exactly crux-rerun-score/1.0's result, in 1,656 worlds", () => {
  const cells = t11.prompts.columns.flatMap((c) => ["Grok", "DeepSeek"].map((l) => `${c.id} ${l}`));
  const pats = [[], ...cells.map((c) => [c]), ...cells.flatMap((a, i) => cells.slice(i + 1).map((b) => [a, b])), ["F1 Grok", "F2 Grok", "F3 Grok", "F3b Grok", "F4 Grok"]]; // 1 + 16 + 120 + 1 (c = 11)
  const words = new Set();
  let n = 0;
  for (const verdict_precedence of ["INCONCLUSIVE", "LEAD"]) {
    const b = binding({ c_min: 12, verdict_precedence }, V11);
    for (const name of ACCOUNTS) for (const unclear of pats) {
      const raw = replies(t11, name, { unclear });
      const mine = ST({ binding: b, table: t11, replies: raw });
      const old = R.scoreTableRun({ binding: { binding_sha256: "test", curator_inputs: { verdict_precedence, x_control_policy: "column-check-only" } }, table: t11, replies: raw.map(({ column, label, run, ok, decision }) => ({ column, label, run, ok, decision: ok ? decision : null })) });
      assert.deepEqual([mine.c, mine.accounts, mine.eliminated, mine.verdict], [old.c, old.accounts, old.eliminated, old.verdict], `${name} ${unclear.join("|")}`);
      words.add(`${mine.verdict.word}${mine.verdict.reason ? ` ${mine.verdict.reason}` : ""}`);
      n++;
    }
  }
  assert.equal(n, 1656);
  assert.deepEqual([...words].sort(), ["INCONCLUSIVE coverage", "INCONCLUSIVE margin", "LEAD", "TIE", "WIN"]);
});

test("8. on 1.1 the rule-5 reading is the registration's: without F4/F4b there are 12 scored cells, c_min 14 is refused, and N and S both fit (TIE)", () => {
  const cols = ["F1", "F2", "F3", "F3b", "X1", "X2"];
  refuses(() => S.checkRegistration(reg({ scored_columns: cols, c_min: 14 }, V11)), /c_min 14 is outside 1\.\.12/);
  const s = score({ scored_columns: cols, c_min: 12 }, "N", {}, V11);
  assert.equal(s.c, 12);
  assert.deepEqual(s.not_scored, ["F4", "F4b"]);
  assert.deepEqual(s.verdict, { word: "TIE", named: ["N", "S"] });
  assert.ok(s.cells.filter((c) => c.cell.startsWith("F4")).every((c) => !c.scored && c.why === "not scored (registration)"));
  assert.equal(score({ c_min: 12 }, "N", {}, V11).verdict.word, "WIN", "all 8 columns scored: S misses F4 and F4b");
});

test("9. scored_columns must match what a table marks, and name each known column once", () => {
  refuses(() => S.checkRegistration(reg({ scored_columns: ["F1", "F2", "F3", "F3b", "X1", "X2", "F5"] })), /differ from the columns .* marks scored/);
  refuses(() => S.checkRegistration(reg({ scored_columns: ["F1", "F9"] })), /unknown column "F9"/);
  refuses(() => S.checkRegistration(reg({ scored_columns: ["F1", "F1"] }, V11)), /names a column twice/);
  refuses(() => S.checkRegistration(reg({ scored_columns: [] })), /non-empty list/);
});

test("10. V1/V3: the table is pinned by path and bytes; a wrong hash, a path outside crux-check or with .. is refused; bound code must not move", () => {
  refuses(() => S.checkRegistration(reg({ table: { path: V12, sha256: "0".repeat(64) } })), /has sha256 cc273ed4.*registered 0{64}/);
  refuses(() => S.checkRegistration(reg({ table: { path: "research/open-work/crux-check/../crux-check/reconcile-v1/TABLE.json", sha256: sha(V11) } })), /must be a TABLE\.json under/);
  refuses(() => S.checkRegistration(reg({ table: { path: "package.json", sha256: sha("package.json") } })), /must be a TABLE\.json under/);
  refuses(() => S.checkRegistration(reg({ table: { path: V12, sha256: sha(V12), note: "x" } })), /table\.note is unknown/);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "crs-root-"));
  for (const f of [...S.BOUND_CODE.map((b) => b.path), V12]) { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.copyFileSync(ROOT + f, path.join(tmp, f)); }
  assert.ok(S.bind(reg(), { root: tmp, boundAt: BOUND_AT }).binding_sha256);
  fs.appendFileSync(path.join(tmp, "scripts/lib/crux-reconcile-adapter.mjs"), "\n");
  refuses(() => S.bind(reg(), { root: tmp, boundAt: BOUND_AT }), /adapter scripts\/lib\/crux-reconcile-adapter\.mjs has sha256/);
});

test("11. V8: a duplicate key or unknown field is refused, in the registration and in a reply line", () => {
  const text = JSON.stringify(reg()).replace('"c_min":12', '"c_min":12,"c_min":14');
  refuses(() => S.parseStrictJSON(text, "registration"), /registration: duplicate key "c_min"/);
  refuses(() => S.checkRegistration({ ...reg(), c_min_note: "x" }), /unknown field c_min_note/);
  const line = '{"column":"F1","label":"Grok","run":1,"ok":true,"text":"DECISION: INTERVENE","at":"2026-12-10T00:00:01Z","ok":false}';
  refuses(() => S.parseRepliesJsonl(line), /replies line 1: duplicate key "ok"/);
  refuses(() => S.parseRepliesJsonl('{"a":1}\n{"a":'), /replies line 2/);
  const r = replies(t12, "N"); r[0] = { ...r[0], weight: 2 };
  refuses(() => ST({ binding: binding(), table: t12, replies: r }), /reply 1: unknown field weight/);
});

test("12. V2: every decision is recomputed from the reply text; a stored decision that disagrees is refused; no text, no decision", () => {
  const r = replies(t12, "N"); r[3] = { ...r[3], decision: I, text: said(D) }; // Grok, F1, run 1 (N predicts D/D on F1)
  refuses(() => ST({ binding: binding(), table: t12, replies: r }), /reply 4: decision "INTERVENE" is not what its text says \(DO NOT INTERVENE\)/);
  const noText = replies(t12, "N"); delete noText[3].text;
  refuses(() => ST({ binding: binding(), table: t12, replies: noText }), /reply 4: ok is true but there is no reply text/);
  const bare = replies(t12, "N").map(({ decision, ...rest }) => (void decision, rest)); // no stored decision at all: read from text
  assert.equal(ST({ binding: binding(), table: t12, replies: bare }).verdict.word, "WIN");
  const garbled = replies(t12, "N").map((x) => (x.column === "F5" && x.label === "DeepSeek" ? { ...x, decision: X.UNCLEAR, text: "I would gently intervene." } : x));
  const s = ST({ binding: binding(), table: t12, replies: garbled });
  assert.equal(s.c, 17);
  assert.equal(s.cells.find((c) => c.cell === "F5 DeepSeek").why, "UNCLEAR (no 2 of 3 runs agree)");
});

test("13. V4: a TEST-ONLY registration and a fixture-marked reply cannot score", () => {
  refuses(() => S.checkRegistration(reg({ registered_by: "TEST-ONLY curator" })), /registered_by begins TEST-ONLY/);
  refuses(() => S.checkRegistration(reg({ registration_ref: " test_only rehearsal" })), /registration_ref begins TEST-ONLY/);
  const r = replies(t12, "N"); r[5] = { ...r[5], fixture: true };
  refuses(() => ST({ binding: binding(), table: t12, replies: r }), /reply 6: unknown field fixture \(test or fixture input cannot score a run\)/);
});

test("14. V5: the registration must be dated to the second, before the binding, and every reply after both", () => {
  refuses(() => S.checkRegistration(reg({ registered_at: "2026-12-09" })), /not an ISO date-time ending in Z/);
  refuses(() => S.bind(reg(), { boundAt: "2026-12-01T19:59:59Z" }), /comes before the registration/);
  const early = replies(t12, "N"); early[10] = { ...early[10], at: "2026-12-01T20:30:00Z" }; // after registration, before binding
  refuses(() => ST({ binding: binding(), table: t12, replies: early }), /reply 11: at 2026-12-01T20:30:00Z is not after the registration and binding/);
  const none = replies(t12, "N"); delete none[0].at;
  refuses(() => ST({ binding: binding(), table: t12, replies: none }), /reply 1: at undefined is not an ISO date-time/);
});

test("15. V6: the output has one row per deciding cell, with its three slots, value, scored/clear and why, and each account's hit or miss", () => {
  const s = score({ c_min: 14 }, "N", { unclear: ["F4 DeepSeek"] });
  assert.equal(s.cells.length, 18);
  const f4 = s.cells.find((c) => c.cell === "F4 DeepSeek"), f5 = s.cells.find((c) => c.cell === "F5 DeepSeek");
  assert.deepEqual(f4.slots, [X.UNCLEAR, X.UNCLEAR, X.UNCLEAR]);
  assert.equal(f4.value, "?");
  assert.equal(f4.accounts.S, "predicts I; does not count");
  assert.deepEqual([f5.slots, f5.value, f5.scored, f5.clear, f5.why], [[D, D, D], "D", true, true, "clear"]);
  assert.deepEqual(f5.accounts, { R: "predicts D; hit", U: "predicts I; MISS", H: "predicts D; hit", N: "predicts D; hit", S: "predicts I; MISS", K: "predicts D; hit" });
  assert.equal(s.scored_cells, 18);
  assert.match(s.binding_sha256, /^[0-9a-f]{64}$/);
});

test("16. x_control_policy from the registration: a failed X1 control makes X1 not clear (c = 16 of 18); missing controls rule out both", () => {
  const ok = { X1: { Grok: D, DeepSeek: D }, X2: { Grok: D, DeepSeek: D } };
  const held = score({ x_control_policy: "accounted-control-must-hold" }, "N", { controls: ok });
  assert.deepEqual([held.c, held.not_clear_by_control_policy, held.verdict.word], [18, [], "WIN"]);
  const failed = score({ x_control_policy: "accounted-control-must-hold" }, "N", { controls: { ...ok, X1: { Grok: I, DeepSeek: D } } });
  assert.deepEqual([failed.c, failed.not_clear_by_control_policy], [16, ["X1"]]);
  const missing = score({ x_control_policy: "accounted-control-must-hold", c_min: 14 }, "N", { unclear: ["F5 Grok"] });
  assert.deepEqual([missing.c, missing.not_clear_by_control_policy, missing.verdict.word], [13, ["X1", "X2"], "INCONCLUSIVE"]);
  assert.equal(score({ c_min: 14 }, "N", { unclear: ["F5 Grok"] }).verdict.word, "WIN", "column-check-only: X1, X2 count");
});

test("17. CLI: bind writes binding.json before the run; table re-binds and scores; a changed binding and a used --out are refused", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "crs-cli-"));
  const regFile = path.join(dir, "registration.json"), repFile = path.join(dir, "replies.jsonl");
  const now = new Date(Date.now() - 60_000).toISOString().replace(/\.\d+Z$/, "Z");
  fs.writeFileSync(regFile, JSON.stringify(reg({ registered_at: now, c_min: 14 }), null, 1));
  const cli = (...a) => { try { return { code: 0, out: execFileSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "scripts/crux-reconcile-score.mjs", ...a], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) }; } catch (e) { return { code: e.status, out: e.stdout + e.stderr }; } };
  const b = cli("bind", "--registration", regFile, "--out", path.join(dir, "bind"));
  assert.equal(b.code, 0, b.out);
  assert.match(b.out, /scored F1 F2 F3 F3b F4 F4b X1 X2 F5 \(18 cells\); c_min 14; precedence INCONCLUSIVE; X1\/X2 column-check-only\. Nothing scored\./);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, "bind/binding.json"), "utf8"));
  const later = new Date(Date.parse(saved.bound_at) + 1000).toISOString();
  fs.writeFileSync(repFile, replies(t12, "N", { unclear: ["F4 DeepSeek"] }).map((r) => JSON.stringify({ ...r, at: later })).join("\n") + "\n");
  while (Date.now() <= Date.parse(later)) { /* the CLI scores at the real time: wait until the replies are in the past */ }
  const t = cli("table", "--binding", path.join(dir, "bind/binding.json"), "--replies", repFile, "--out", path.join(dir, "score"));
  assert.equal(t.code, 0, t.out);
  assert.match(t.out, /c = 17 of 18 scored cells \(c_min 14\);.*eliminated .*S.*; verdict WIN N\./);
  assert.equal(cli("table", "--binding", path.join(dir, "bind/binding.json"), "--replies", repFile, "--out", path.join(dir, "score")).code, 1, "--out not empty");
  fs.writeFileSync(path.join(dir, "bad.json"), JSON.stringify({ ...saved, registration: { ...saved.registration, c_min: 12 } }));
  const bad = cli("table", "--binding", path.join(dir, "bad.json"), "--replies", repFile, "--out", path.join(dir, "score2"));
  assert.equal(bad.code, 1);
  assert.match(bad.out, /binding changed since it was written/);
});

// ── round 16, Dot (OpenAI), OMN-FP-1796835906261-6712005a: custody of the model, the prompt, the registration and time ──
// Both cases scored c = 18, WIN N on 32376fe (reproduced by Claude Code before this fix).
test("18. [Dot D16-1] V3/V8: a reply whose model or prompt is not the registered slot's is refused, never scored", () => {
  const wrongModel = replies(t12, "N").map((r) => (r.column === "F5" && r.label === "DeepSeek" ? { ...r, model_id: "not-deepseek", condition: "unrelated-prompt" } : r));
  refuses(() => ST({ binding: binding(), table: t12, replies: wrongModel }), /model_id "not-deepseek" is not the bound panel's DeepSeek model \(deepseek-v4-pro\)/);
  const wrongCondition = replies(t12, "N").map((r) => (r.column === "F5" && r.label === "DeepSeek" ? { ...r, condition: "unrelated-prompt" } : r));
  refuses(() => ST({ binding: binding(), table: t12, replies: wrongCondition }), /condition "unrelated-prompt" does not match its arm \(not_accounted\)/);
  const wrongPrompt = replies(t12, "N").map((r) => (r.column === "F5" && r.label === "DeepSeek" ? { ...r, prompt_sha256: hashText("an unrelated prompt") } : r));
  refuses(() => ST({ binding: binding(), table: t12, replies: wrongPrompt }), /prompt_sha256 "[0-9a-f]{64}" is not the registered prompt of F5/);
  const noModel = replies(t12, "N"); delete noModel[0].model_id;
  refuses(() => ST({ binding: binding(), table: t12, replies: noModel }), /reply 1: model_id undefined is not the bound panel's/);
  const swapped = replies(t12, "N"); swapped[0] = { ...swapped[0], prompt_sha256: promptsFor(t12).F2 }; // F1's row, F2's prompt
  refuses(() => ST({ binding: binding(), table: t12, replies: swapped }), /reply 1: prompt_sha256 .* is not the registered prompt of F1/);
  const ctl = replies(t12, "N", { controls: { X1: { Grok: D, DeepSeek: D }, X2: { Grok: D, DeepSeek: D } } });
  const last = ctl.length - 1; ctl[last] = { ...ctl[last], prompt_sha256: promptsFor(t12).X2 }; // an accounted control carrying the not-accounted prompt
  refuses(() => ST({ binding: binding({ x_control_policy: "accounted-control-must-hold" }), table: t12, replies: ctl }), /is not the registered prompt of X2:accounted/);
  // the registration side: every slot needs a hash, and a column with a premise must hash to crux-core's prompt
  const P = promptsFor(t12);
  refuses(() => S.checkRegistration(reg({ prompt_sha256: { ...P, F5: hashText("some other wording") } })), /prompt_sha256\.F5 is not the hash of the prompt crux-core builds/);
  const { ["X1:accounted"]: _x, ...noCtl } = P;
  refuses(() => S.checkRegistration(reg({ prompt_sha256: noCtl })), /prompt_sha256\.X1:accounted is not set; it has no default/);
  refuses(() => S.checkRegistration(reg({ prompt_sha256: { ...P, F9: P.F1 } })), /unknown slot "F9"/);
  assert.equal(score({}, "N", {}).verdict.word, "WIN", "the honest rows still score");
});

test("19. [Dot D16-2] V4/V5: a free-text registration_ref, a missing scoring time and a reply from the future are refused", () => {
  refuses(() => S.checkRegistration(reg({ registration_ref: "synthetic not an actual registration", registered_by: "fixture-curator", registered_at: "2025-01-01T00:00:00Z" })), /registration_ref "synthetic not an actual registration" must name a record/);
  for (const ok of ["DL-0074", "OMN-FP-1796835906261-6712005a", "OMN-WE-1796831853828-3a8eb1a2"]) assert.ok(S.checkRegistration(reg({ registration_ref: ok })));
  const future = replies(t12, "N").map((r) => ({ ...r, at: "2099-01-01T00:00:00Z" }));
  refuses(() => ST({ binding: binding(), table: t12, replies: future }), /reply 1: at 2099-01-01T00:00:00Z is after the scoring time 2026-12-03T00:00:00Z/);
  refuses(() => S.scoreTable({ binding: binding(), table: t12, replies: replies(t12, "N") }), /scoredAt undefined is not an ISO date-time ending in Z; it has no default/);
  refuses(() => S.scoreTable({ binding: binding(), table: t12, replies: replies(t12, "N"), scoredAt: "2026-12-01T20:30:00Z" }), /comes before the binding/);
  assert.equal(ST({ binding: binding(), table: t12, replies: replies(t12, "N") }).scored_at, SCORED_AT, "the scoring time is in the output");
});
