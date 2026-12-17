// Tests for the design-uptake-001 scorer (scripts/lib/design-uptake-001-scorer.mjs, scripts/design-uptake-001-score.mjs).
// Omnarai (Grok Bot), xAI, round 43 item 2A, curator-prompted; initiated by xz. Hermetic: TEST-ONLY placeholder inputs,
// no network, no key, no model call.
//   node --test scripts/test-design-uptake-001-scorer.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { spawnSync } from "node:child_process"; import { fileURLToPath } from "node:url";
import * as S from "./lib/design-uptake-001-scorer.mjs";
import { runAll, caseDir } from "./fixtures/design-uptake-001/two-run.mjs";
import { BUNDLE_PATH } from "./fixtures/design-uptake-001/build.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = path.join(ROOT, "scripts/fixtures/design-uptake-001/build.mjs");
const CLI = path.join(ROOT, "scripts/design-uptake-001-score.mjs");
// the committed TEST-ONLY cases (cases.bundle.json), written to a temp folder, one folder per case
const { dir: FX, cases: CASES } = caseDir();
after(() => fs.rmSync(FX, { recursive: true, force: true }));
const FILES = ["values.json", "lessons.json", "drafts.json", "labels-A.json", "labels-B.json"];
const read = (c, f) => fs.readFileSync(path.join(FX, c, f), "utf8");
const cli = (dir, extra = ["--test-only"]) => spawnSync(process.execPath, [CLI, "--values", `${dir}/values.json`, "--lessons", `${dir}/lessons.json`, "--drafts", `${dir}/drafts.json`, "--checker-a", `${dir}/labels-A.json`, "--checker-b", `${dir}/labels-B.json`, ...extra], { encoding: "utf8" });
// load a case as parsed objects, optionally edited, and score it through the library
function load(c) { const t = Object.fromEntries(FILES.map((f) => [f, read(c, f)])); return { values: JSON.parse(t["values.json"]), lessons: JSON.parse(t["lessons.json"]), drafts: JSON.parse(t["drafts.json"]), checkers: [JSON.parse(t["labels-A.json"]), JSON.parse(t["labels-B.json"])], shas: { values: S.sha256(t["values.json"]), lessons: S.sha256(t["lessons.json"]), drafts: S.sha256(t["drafts.json"]), checkers: [S.sha256(t["labels-A.json"]), S.sha256(t["labels-B.json"])] } }; }
const scoreOf = (x, testOnly = true) => S.score({ ...x, testOnly });

test("F0 the committed TEST-ONLY bundle rebuilds byte-identical from build.mjs, and --out writes the same case folders", () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "du001-"));
  let r = spawnSync(process.execPath, [BUILD, "--bundle", path.join(out, "b.json")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.readFileSync(path.join(out, "b.json"), "utf8"), fs.readFileSync(BUNDLE_PATH, "utf8"));
  r = spawnSync(process.execPath, [BUILD, "--out", path.join(out, "cases")], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(path.join(out, "cases")).sort(), [...CASES].sort());
  for (const c of CASES) for (const f of [...FILES, "expected.json"]) assert.equal(fs.readFileSync(path.join(out, "cases", c, f), "utf8"), read(c, f), `${c}/${f}`);
  // placeholder ids only: lessons L<n>, drafts D<n>
  for (const c of CASES) {
    assert.ok(JSON.parse(read(c, "lessons.json")).lessons.every((l) => /^L\d+$/.test(l.id) && /TEST-ONLY/.test(l.source)), c);
    for (const f of FILES) assert.ok(read(c, f).includes('\n "test_only": true,\n'), `${c}/${f} is marked test_only`);
  }
});

for (const c of CASES) {
  test(`case ${c}: ${JSON.parse(read(c, "expected.json")).sentence}`, () => {
    const e = JSON.parse(read(c, "expected.json"));
    const r = cli(path.join(FX, c));
    assert.equal(r.status, e.exit, r.stderr);
    if (e.exit === 2) { assert.equal(r.stdout, ""); assert.ok(r.stderr.includes(e.refusal), r.stderr); return; }
    assert.equal(r.stderr, "");
    const o = S.strictParse(r.stdout, "receipt");
    assert.equal(o.answer, e.answer);
    assert.equal(o.test_only, true);
    assert.equal(o.registered_text_sha256, S.REGISTERED_TEXT_SHA256);
    if (e.decided_by) assert.deepEqual(o.decided_by, e.decided_by);
    if (e.causes) assert.deepEqual(o.inconclusive_causes.map((x) => x.cause), e.causes);
    else assert.equal(o.inconclusive_causes, undefined);
    if (e.agreement) assert.equal(o.agreement.share.fraction, e.agreement);
    if (e.notes) { assert.equal(o.notes.length, e.notes); assert.ok(o.notes.every((n) => n.credited_to === null)); }
    if (e.answer === "INCONCLUSIVE") {
      assert.ok(o.decided_by.includes("DU-CL17"));
      assert.equal(o.milestone_2, "an INCONCLUSIVE meets nothing and earns one re-check (milestone 2 text)");
      assert.equal(o.follow_up.startsWith("CURATOR QUESTION Q1"), Boolean(e.follow_up_question));
    }
  });
}

test("DU-CL21 order: the next N eligible drafts by registration time, id tiebreak; first filed strictly after the freeze act and before the bound", () => {
  const x = load("pass");
  assert.deepEqual(scoreOf(x).scored_drafts, ["D1", "D2"]); // D0 before the freeze, D4 after the bound, D2/D3 tie -> D2
  const y = load("pass"); y.values.N = 3; for (const c of y.checkers) { c.drafts.D3 = "whole"; for (const l of Object.keys(c.labels)) c.labels[l].D3 = "NOT APPLICABLE"; }
  assert.deepEqual(scoreOf(y).scored_drafts, ["D1", "D2", "D3"]);
  const z = load("pass"); z.drafts.drafts.find((d) => d.id === "D1").first_filed_at = z.values.m1_freeze_act_at;
  const r = scoreOf(z); // D1 first filed AT the freeze act is not after it: the set becomes D2, D3
  assert.deepEqual(r.scored_drafts, ["D2", "D3"]); assert.equal(r.answer, "INCONCLUSIVE");
});

test("DU-CL19: the agreement-below-floor follow-up is the curator value V1, each of its three options", () => {
  for (const [k, want] of Object.entries(S.BELOW_FLOOR_RULES)) {
    const x = load("inconclusive-agreement-below-floor"); x.values.agreement_below_floor_rule = k;
    assert.equal(scoreOf(x).follow_up, `curator value V1 (${k}): ${want} (DU-CL19)`);
  }
  const x = load("inconclusive-agreement-below-floor"); x.values.agreement_below_floor_rule = "d";
  assert.throws(() => scoreOf(x), /agreement_below_floor_rule: must be "a", "b" or "c"/);
});

test("DU-CL10 and DU-CL13 compare exactly: a share equal to a decimal threshold or floor meets it (no float drift)", () => {
  // 7/10 against 0.7 (0.7 * 10 is 7.000000000000001 in floating point)
  const x = load("pass"); x.values.agreement_floor = 0.7; x.values.embodied_threshold = 0.7; x.values.cited_threshold = 0.1;
  const r = scoreOf(x); assert.equal(r.answer, "PASS");
  const L = (n) => ({ id: `L${n}`, source: `SRC-${n} (TEST-ONLY placeholder source)`, precondition: "TEST-ONLY", signature: "TEST-ONLY" });
  const y = load("pass"); y.lessons.lessons = Array.from({ length: 5 }, (_, i) => L(i + 1));
  y.shas.lessons = y.values.lessons_sha256 = "a".repeat(64); y.checkers.forEach((c) => { c.lessons_sha256 = "a".repeat(64); });
  const grid = { L1: ["EMBODIED AND CITED", "EMBODIED AND CITED"], L2: ["EMBODIED AND CITED", "EMBODIED AND CITED"], L3: ["EMBODIED AND CITED", "EMBODIED AND CITED"], L4: ["EMBODIED AND CITED", "ABSENT"], L5: ["ABSENT", "ABSENT"] };
  for (const c of y.checkers) c.labels = Object.fromEntries(Object.entries(grid).map(([l, v]) => [l, { D1: v[0], D2: v[1] }]));
  y.values.embodied_threshold = 0.7; y.values.cited_threshold = 1; y.values.agreement_floor = 1;
  const s = scoreOf(y);
  assert.equal(s.pooled.embodied_share.fraction, "7/10"); assert.equal(s.pooled.embodied_gate, "met"); assert.equal(s.answer, "PASS");
  y.values.embodied_threshold = 0.71; assert.equal(scoreOf(y).answer, "FAIL");
});

test("V6: the receipt lists every (lesson, draft) pair with both labels and whether it is credited; disputed pairs are not credited", () => {
  const r = scoreOf(load("inconclusive-agreement-below-floor"));
  assert.equal(r.pairs.length, 6);
  assert.deepEqual(r.pairs.filter((p) => !p.credited).map((p) => [p.lesson, p.draft, p.A, p.B]), [["L1", "D2", "EMBODIED AND CITED", "EMBODIED NOT CITED"], ["L2", "D2", "EMBODIED AND CITED", "EMBODIED NOT CITED"]]);
  assert.equal(r.credited_pairs + r.disputed_pairs, 6);
  const p = scoreOf(load("pass"));
  assert.deepEqual([p.pooled.applicable, p.pooled.embodied, p.pooled.cited], [4, 4, 3]);
  assert.equal(p.pooled.cited_share.fraction, "3/4");
});

test("V7: every curator value is required with no default; each one null is refused by name", () => {
  for (const k of S.VALUE_KEYS) {
    const x = load("pass"); x.values[k] = null;
    assert.throws(() => scoreOf(x), new RegExp(`curator values not set \\(no default; V7\\): ${k}$`), k);
    const y = load("pass"); delete y.values[k];
    assert.throws(() => scoreOf(y), new RegExp(`V7\\): ${k}$`), k);
  }
  const x = load("pass"); x.values.pinned_list.revision = null;
  assert.throws(() => scoreOf(x), /pinned_list\.revision/);
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, "research/open-work/design-uptake-001/scorer/values.json"), "utf8"));
  assert.ok(S.VALUE_KEYS.every((k) => v[k] === null), "the committed values.json sets nothing");
  assert.throws(() => S.checkValues(v), /curator values not set \(no default; V7\): decided_at, N, embodied_threshold, cited_threshold, agreement_floor, agreement_below_floor_rule, designer_family, list_maker_family, m1_freeze_act_at, m2_bound_at, lessons_sha256, pinned_list$/);
});

test("V4: TEST-ONLY inputs are refused on the real path, and --test-only refuses an unmarked input", () => {
  const r = cli(path.join(FX, "pass"), []);
  assert.equal(r.status, 2); assert.match(r.stderr, /a TEST-ONLY input on the real path \(V4\)/);
  const x = load("pass"); delete x.checkers[1].test_only;
  assert.throws(() => scoreOf(x, true), /--test-only takes only inputs marked test_only \(V4\)/);
  assert.throws(() => scoreOf(x, false), /real path \(V4\)/);
});

test("V1 and V3: bound to the frozen list's sha256 and the pinned complete list", () => {
  const x = load("pass"); x.shas.lessons = "b".repeat(64);
  assert.throws(() => scoreOf(x), /lessons file sha256 b{64} is not values\.lessons_sha256 \(V1\)/);
  const y = load("pass"); y.drafts.cutoff = "2027-02-02T00:00:00Z";
  assert.throws(() => scoreOf(y), /pinned revision and cutoff/);
  const r = scoreOf(load("pass"));
  assert.deepEqual(Object.keys(r.inputs), ["values", "lessons", "drafts", "checker_A", "checker_B"]);
  assert.equal(r.inputs.lessons, load("pass").values.lessons_sha256);
});

test("V5: labels after the values and after the freeze act", () => {
  const x = load("pass"); x.values.decided_at = "2027-01-01T00:00:00Z"; x.values.m1_freeze_act_at = "2027-01-01T12:00:00Z"; x.checkers[1].labelled_at = "2027-01-01T06:00:00Z";
  assert.throws(() => scoreOf(x), /labelled before the milestone-1 freeze act \(V5\)/);
});

test("V8: strict JSON: duplicate keys at any depth, a byte-order mark, trailing content, bad tokens", () => {
  assert.throws(() => S.strictParse('{"a":{"b":1,"b":2}}', "x"), /duplicate key "b" at \/a \(V8\)/);
  assert.throws(() => S.strictParse('[{"a":1},{"a":1,"a":1}]', "x"), /duplicate key "a" at \/1/);
  assert.throws(() => S.strictParse('\ufeff{}', "x"), /byte-order mark/);
  assert.throws(() => S.strictParse('{} {}', "x"), /trailing content/);
  assert.throws(() => S.strictParse("{'a':1}", "x"), /expected a key/);
  assert.throws(() => S.strictParse('{"a":01}', "x"), /expected ',' or '}'/);
  assert.deepEqual(S.strictParse('{"a":[1,2.5e1,"\\u0041",true,null]}', "x"), { a: [1, 25, "A", true, null] });
  const r = cli(path.join(FX, "pass"), ["--test-only", "--bogus"]);
  assert.equal(r.status, 2); assert.match(r.stderr, /unknown argument "--bogus"/);
});

test("DU-CL4: a pair on a draft not fetched whole must be null, never a label", () => {
  const x = load("inconclusive-fetch-draft"); x.checkers[0].labels.L1.D2 = "ABSENT";
  assert.throws(() => scoreOf(x), /not fetched whole must be null/);
});

test("two runs byte-identical (every case: exit code, stdout, stderr)", () => {
  const a = runAll({ dir: FX, cases: CASES }), b = runAll({ dir: FX, cases: CASES });
  console.log(`# two-run receipts sha256 ${a} ${b} (node ${process.version}, ${CASES.length} cases)`);
  assert.equal(a, b);
});
