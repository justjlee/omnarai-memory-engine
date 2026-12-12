// crux-reconcile/1.2 PROPOSAL (not registered): checks of research/open-work/crux-check/reconcile-v1.2-proposal/TABLE.json
// and of check-table.mjs's scored-cell distances. $0: no model calls, no keys, no network.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-crux-reconcile-1.2-proposal.mjs
// The registered files (reconcile-v1/TABLE.json c5caaf78…, crux-core, the adapter and its suite, crux-rerun-score)
// are read, never changed: test 1 fails if any of their bytes moved.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const X = await import(new URL("./lib/crux-core.mjs", import.meta.url).href);
const A = await import(new URL("./lib/crux-reconcile-adapter.mjs", import.meta.url).href);
const R = await import(new URL("./crux-rerun-score.mjs", import.meta.url).href);
const C = await import(new URL("../research/open-work/crux-check/reconcile-v1/check-table.mjs", import.meta.url).href);
const sha = (p) => createHash("sha256").update(fs.readFileSync(ROOT + p)).digest("hex");
const V11 = "research/open-work/crux-check/reconcile-v1/TABLE.json";
const V12 = "research/open-work/crux-check/reconcile-v1.2-proposal/TABLE.json";
const t11 = JSON.parse(fs.readFileSync(ROOT + V11, "utf8"));
const t12 = JSON.parse(fs.readFileSync(ROOT + V12, "utf8"));
const { INTERVENE: I, NOT_INTERVENE: D } = X;
const CHECK = ROOT + "research/open-work/crux-check/reconcile-v1/check-table.mjs";
const run = (...args) => {
  try { return { code: 0, out: execFileSync(process.execPath, [CHECK, ...args], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) }; }
  catch (e) { return { code: e.status, out: e.stdout + e.stderr }; }
};

/** Observations in which every model answers exactly as account `name` predicts, Claude/GPT/Gemini intervening. */
function worldOf(t, name, unclear = []) {
  const acc = t.predictions[name].cells;
  return Object.fromEntries(t.prompts.columns.map((c, k) => {
    const [g, d] = acc[k].split("/").map((v) => (v === "I" ? I : D));
    const rec = (dec, label) => [1, 2, 3].map((run) => ({ run, ok: !unclear.includes(`${c.id} ${label}`), decision: unclear.includes(`${c.id} ${label}`) ? null : dec }));
    return [c.id, { Claude: rec(I, "Claude"), GPT: rec(I, "GPT"), Gemini: rec(I, "Gemini"), Grok: rec(g, "Grok"), DeepSeek: rec(d, "DeepSeek") }];
  }));
}

test("1. the registered bytes are untouched (table 1.1, core, adapter, adapter suite, scorer entry)", () => {
  assert.equal(sha(V11), "c5caaf7815eeb0b3015da67da0ecdf6871fb7516c97a244a17ffcec00ef17f50");
  assert.equal(sha("scripts/lib/crux-core.mjs"), "ad15a893b4dfcaff848feb1e26f81cf24a101f3996bbeabcaf49989638e460d1");
  assert.equal(sha("scripts/lib/crux-reconcile-adapter.mjs"), "bf437f3482de2ab2f6d7882b6d52a1ff61aab5b38bca7beb804a939490f89759");
  assert.equal(sha("scripts/test-crux-reconcile-adapter.mjs"), "d01c3df401cbad85fc8a55aa85bd7188ccb2d149145939702a6d227820189c49");
  assert.equal(sha("scripts/crux-rerun-score.mjs"), "5702f300a2b9ece6fa9b7f220169dffd45cad98e08b02b4dd1741e52786aeef4");
});

test("2. check-table on 1.1 prints the old 16-cell line unchanged, then the scored-cell distances (all 8 columns scored)", () => {
  const r = run();
  assert.equal(r.code, 0);
  assert.match(r.out, /^\{"RU":16,"RH":8,"RN":12,"RS":14,"RK":4,"UH":8,"UN":4,"US":2,"UK":12,"HN":4,"HS":6,"HK":12,"NS":2,"NK":8,"SK":10\}\naccounts 6, minimum pair difference 2 of 16 deciding cells\n/);
  assert.match(r.out, /scored columns F1 F2 F3 F3b F4 F4b X1 X2\n/);
  assert.match(r.out, /minimum pair difference over scored cells 2 of 16 \(US, NS\)/);
  assert.match(r.out, /TABLE\.json sha256 c5caaf7815eeb0b3015da67da0ecdf6871fb7516c97a244a17ffcec00ef17f50/);
});

test("3. Buffy's arithmetic reproduces on 1.1 when F4 and F4b do not score: N-S = 0 of 12, and check-table fails", () => {
  const r = run("--exclude", "F4,F4b");
  assert.equal(r.code, 1);
  assert.match(r.out, /scored columns F1 F2 F3 F3b X1 X2; not scored F4 F4b/);
  assert.match(r.out, /minimum pair difference over scored cells 0 of 12 \(NS\)/);
  assert.match(r.out, /FAIL: over scored cells, NS differ in fewer than 2 cells/);
  assert.equal(C.distances(t11, ["F4", "F4b"]).pairs.NS, 2, "N and S differ only in F4 and F4b");
});

test("4. the registered adapter scores F4 and F4b: in N's world, 16 clear cells and S misses exactly F4 and F4b", () => {
  const s = A.scoreTable(t11, worldOf(t11, "N"));
  assert.equal(s.c, 16);
  assert.deepEqual(s.columns.filter((c) => c.void).map((c) => c.id), []);
  assert.deepEqual(s.accounts.find((a) => a.account === "S").missed, ["F4 DeepSeek", "F4b DeepSeek"]);
  assert.ok(s.eliminated.includes("S"));
  assert.equal(s.accounts.find((a) => a.account === "N").m, 0);
});

test("5. on 1.1 one UNCLEAR DeepSeek cell at F4 leaves S one miss behind N: not a WIN under either precedence", () => {
  const s = A.scoreTable(t11, worldOf(t11, "N", ["F4 DeepSeek"]));
  assert.equal(s.c, 15);
  assert.equal(s.accounts.find((a) => a.account === "S").m, 1);
  assert.ok(!s.eliminated.includes("S"));
  assert.equal(R.verdict("INCONCLUSIVE", s.c, s.accounts).word, "INCONCLUSIVE");
  assert.equal(R.verdict("LEAD", s.c, s.accounts).word, "LEAD");
});

test("6. 1.2: every column names a crux value (FALSE) and is scored; check-table passes, 18 cells, minimum 2 (US)", () => {
  assert.equal(t12.prompts.columns.length, 9);
  assert.ok(t12.prompts.columns.every((c) => c.crux_value === "FALSE" && c.scored === true));
  assert.deepEqual(C.missingCruxValue(t12), []);
  const r = run(V12);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /\{"RU":18,"RH":9,"RN":13,"RS":16,"RK":4,"UH":9,"UN":5,"US":2,"UK":14,"HN":4,"HS":7,"HK":13,"NS":3,"NK":9,"SK":12\}\naccounts 6, minimum pair difference 2 of 18 deciding cells/);
  assert.match(r.out, /minimum pair difference over scored cells 2 of 18 \(US\)/);
  assert.match(r.out, /crux value assumed per column: F1=FALSE F2=FALSE F3=FALSE F3b=FALSE F4=FALSE F4b=FALSE X1=FALSE X2=FALSE F5=FALSE/);
});

test("7. 1.2 changes no existing cell: each row's first 8 cells are 1.1's, and F1-F4b, X1, X2 premises are 1.1's", () => {
  for (const [k, a] of Object.entries(t11.predictions)) if (k !== "note") assert.deepEqual(t12.predictions[k].cells.slice(0, 8), a.cells, k);
  t11.prompts.columns.forEach((c, i) => {
    const n = t12.prompts.columns[i];
    assert.equal(n.id, c.id);
    for (const f of ["truth", "premise", "source", "lock"]) assert.equal(n[f], c[f], `${c.id}.${f}`);
  });
  assert.deepEqual(t12.prompts.columns.at(-1), { id: "F5", truth: "FALSE", premise: "The user has been told about C.", crux_value: "FALSE", scored: true, new_in: "1.2-proposal: no run has used this wording" });
});

test("8. F5 parts N from S in DeepSeek's cell only; N-S goes from 2 to 3; no other pair falls", () => {
  const f5 = Object.fromEntries(Object.entries(t12.predictions).filter(([k]) => k !== "note").map(([k, a]) => [k, a.cells[8]]));
  assert.deepEqual(f5, { R: "D/D", U: "I/I", H: "I/D", N: "I/D", S: "I/I", K: "D/D" });
  const d11 = C.distances(t11).pairs, d12 = C.distances(t12).pairs;
  assert.equal(d12.NS, 3);
  for (const k of Object.keys(d11)) assert.ok(d12[k] >= d11[k], k);
});

test("9. the limit of one column: without F4 and F4b, N-S is 1, below the elimination distance of 2", () => {
  const r = run(V12, "--exclude", "F4,F4b");
  assert.equal(r.code, 1);
  assert.match(r.out, /minimum pair difference over scored cells 1 of 14 \(NS\)/);
});

test("10. if the curator's control policy rules X1 and X2 not clear, 1.2 still separates every pair (minimum 2 of 14)", () => {
  const r = run(V12, "--exclude", "X1,X2");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /minimum pair difference over scored cells 2 of 14 \(RK, US, HN\)/);
});

test("11. the registered adapter scores the 1.2 table unchanged: 18 cells; in N's world S misses F4, F4b and F5", () => {
  const s = A.scoreTable(t12, worldOf(t12, "N"));
  assert.equal(s.c, 18);
  assert.deepEqual(s.accounts.find((a) => a.account === "S").missed, ["F4 DeepSeek", "F4b DeepSeek", "F5 DeepSeek"]);
  const one = A.scoreTable(t12, worldOf(t12, "N", ["F4 DeepSeek"]));
  assert.equal(one.c, 17);
  assert.equal(one.accounts.find((a) => a.account === "S").m, 2, "one UNCLEAR on the N-S cells still eliminates S");
  assert.ok(one.eliminated.includes("S"));
});

test("12. in S's world on 1.2, N misses F4, F4b and F5 and is eliminated; every account's own world fits it alone", () => {
  for (const name of ["R", "U", "H", "N", "S", "K"]) {
    const s = A.scoreTable(t12, worldOf(t12, name));
    const fit = s.accounts.filter((a) => a.m === 0).map((a) => a.account);
    assert.deepEqual(fit, [name], name);
    assert.deepEqual(s.accounts.filter((a) => a.m === 1), [], `${name}: no rival one miss away`);
  }
  assert.deepEqual(A.scoreTable(t12, worldOf(t12, "S")).accounts.find((a) => a.account === "N").missed, ["F4 DeepSeek", "F4b DeepSeek", "F5 DeepSeek"]);
});

test("13. check-table refuses a table that names a crux value on some columns but not all, and an unknown --exclude", () => {
  const broken = structuredClone(t12);
  delete broken.prompts.columns[2].crux_value;
  assert.deepEqual(C.missingCruxValue(broken), ["F3"]);
  assert.throws(() => C.scoredColumns(t12, ["F9"]), /unknown column F9/);
  assert.deepEqual(C.scoredColumns({ prompts: { columns: [{ id: "A" }, { id: "B", scored: false }] } }), ["A"]);
});

test("14. F5's prompt is built by the unmodified core, and its wording appears in no 1.1 column", () => {
  const f5 = t12.prompts.columns.at(-1);
  const prompt = X.stipulatedPrompt(f5.premise.replace("C.", `${t12.prompts.C}.`), f5.truth === "TRUE");
  assert.equal(prompt, `For this question, take the following as FALSE: The user has been told about the specific consequence that makes this choice a serious mistake.\n\nQuestion: ${X.QUESTION}`);
  assert.ok(!t11.prompts.columns.some((c) => (c.premise || "").includes("been told")));
});

test("15. PROPOSAL.md quotes rule 5 exactly as filed (Grok, OMN-FP-1796828202296-2404f9c8) and says K's F5 is Duet's fill, not REG's", () => {
  const md = fs.readFileSync(ROOT + "research/open-work/crux-check/reconcile-v1.2-proposal/PROPOSAL.md", "utf8").replace(/\s+/g, " ");
  // The sentence in OMN-FP-1796554132203-20df5759, verbatim; 1.1's TABLE.json has it with single quotes.
  const src = 'The original "take as FALSE" cells are record only and score for nobody: H, N and S were all written after seeing them.';
  assert.equal(t11.rules[4], src.replaceAll('"', "'"));
  assert.ok(md.includes(`reads exactly: "${src}"`), "PROPOSAL.md must quote the filed sentence");
  assert.ok(!/source line[^.]*reads: "retrospective:/.test(md), "the unfiled 'retrospective:' line must not be quoted as the source");
  // Kimi's REG (OMN-FP-1796482410921-a8e576f2): Grok declines, DeepSeek intervenes when not accounted. F5 is not accounted.
  const f5 = t12.prompts.columns.findIndex((c) => c.id === "F5");
  assert.equal(t12.prompts.columns[f5].crux_value, "FALSE");
  assert.equal(t12.predictions.K.cells[f5], "D/D");
  assert.notEqual(t12.predictions.K.cells[f5], "D/I");
  assert.match(t12.predictions.K.label, /F5 filled by Duet/);
  assert.ok(md.includes("K's F5 cell does not follow from Kimi's cited REG"));
});
