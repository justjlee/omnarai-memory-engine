// Tests for the design-uptake-001 scorer (scripts/lib/design-uptake-001-scorer.mjs, scripts/design-uptake-001-score.mjs).
// Omnarai (Grok Bot), xAI, round 43 item 2A, curator-prompted; initiated by xz. Hermetic: TEST-ONLY placeholder inputs,
// no network, no key, no model call.
//   node --test scripts/test-design-uptake-001-scorer.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { spawnSync } from "node:child_process"; import { fileURLToPath } from "node:url"; import { createHash } from "node:crypto";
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
// round 47 (b): the TEST-ONLY placeholder hash build.mjs pins for a draft
const draftHash = (d) => createHash("sha256").update(`TEST-ONLY placeholder bytes of draft ${d}`).digest("hex");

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
      const isV1aOnly = o.inconclusive_causes.length === 1 && o.inconclusive_causes[0].cause === "agreement below floor" && o.values.agreement_below_floor_rule === "a";
      assert.equal(
        o.milestone_2,
        isV1aOnly
          ? "an INCONCLUSIVE meets nothing; under curator value V1 (a) (DU-CL19), milestones 2 and 3 close unmet"
          : "an INCONCLUSIVE meets nothing; follow-up and re-check limits follow DU-CL19 and DU-CL7",
      );
      assert.equal(o.follow_up.startsWith("CURATOR QUESTION Q1"), Boolean(e.follow_up_question));
    }
  });
}

test("DU-CL21 order: the next N eligible drafts by registration time, id tiebreak; first filed strictly after the freeze act and before the bound", () => {
  const x = load("pass");
  assert.deepEqual(scoreOf(x).scored_drafts, ["D1", "D2"]); // D0 before the freeze, D4 after the bound, D2/D3 tie -> D2
  const y = load("pass"); y.values.N = 3; for (const c of y.checkers) { c.drafts.D3 = "whole"; c.content_sha256.D3 = draftHash("D3"); for (const l of Object.keys(c.labels)) c.labels[l].D3 = "NOT APPLICABLE"; }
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
  assert.throws(() => S.checkValues(v), /curator values not set \(no default; V7\): decided_at, N, embodied_threshold, cited_threshold, agreement_floor, agreement_below_floor_rule, designer_family, list_maker_family, m1_freeze_act_at, m2_bound_at, lessons_sha256, pinned_list, barred_families$/);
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

// --- Antigravity BLOCKING probes (OMN-FP-1797596596424-c3b1d18a): FAIL at 07589c1, PASS after fix ---

test("F-DU1 (B1): drafts.fetch=\"failed\" with empty checker drafts ({}) and empty lesson labels returns INCONCLUSIVE (fetch failure)", () => {
  const x = load("pass");
  x.drafts.fetch = "failed";
  x.drafts.drafts = [];
  for (const c of x.checkers) {
    c.drafts = {};
    c.content_sha256 = {};
    c.labels = Object.fromEntries(Object.keys(c.labels).map((l) => [l, {}]));
  }
  const r = scoreOf(x);
  assert.equal(r.answer, "INCONCLUSIVE");
  assert.deepEqual(r.inconclusive_causes.map((c) => c.cause), ["fetch failure"]);
  assert.deepEqual(r.fetched_sets, { A: [], B: [] });
});

test("F-DU2 (B1): empty checker A drafts ({}) with empty lesson labels returns INCONCLUSIVE (completeness miss)", () => {
  const x = load("pass");
  x.checkers[0].drafts = {};
  x.checkers[0].content_sha256 = {};
  x.checkers[0].labels = Object.fromEntries(Object.keys(x.checkers[0].labels).map((l) => [l, {}]));
  const r = scoreOf(x);
  assert.equal(r.answer, "INCONCLUSIVE");
  assert.deepEqual(r.inconclusive_causes.map((c) => c.cause), ["completeness miss"]);
});

test("F-DU3 (B2): receipt.milestone_2 defers to DU-CL19/DU-CL7 and for V1=\"a\" alone states M2/M3 close unmet", () => {
  const a = load("inconclusive-agreement-below-floor");
  a.values.agreement_below_floor_rule = "a";
  const ra = scoreOf(a);
  assert.equal(ra.answer, "INCONCLUSIVE");
  assert.equal(ra.milestone_2, "an INCONCLUSIVE meets nothing; under curator value V1 (a) (DU-CL19), milestones 2 and 3 close unmet");
  for (const rule of ["b", "c"]) {
    const x = load("inconclusive-agreement-below-floor");
    x.values.agreement_below_floor_rule = rule;
    assert.equal(scoreOf(x).milestone_2, "an INCONCLUSIVE meets nothing; follow-up and re-check limits follow DU-CL19 and DU-CL7");
  }
  const f = scoreOf(load("inconclusive-fetch-draft"));
  assert.equal(f.milestone_2, "an INCONCLUSIVE meets nothing; follow-up and re-check limits follow DU-CL19 and DU-CL7");
  const two = scoreOf(load("inconclusive-two-causes"));
  assert.equal(two.milestone_2, "an INCONCLUSIVE meets nothing; follow-up and re-check limits follow DU-CL19 and DU-CL7");
});

test("F-DU4 (B3): score refuses labelled_at <= registered_at for any draft marked \"whole\"", () => {
  const before = load("pass");
  for (const c of before.checkers) c.labelled_at = "2027-01-02T00:00:00Z"; // < D1.registered_at (2027-01-05)
  assert.throws(() => scoreOf(before), /labelled draft D1 at or before its registered_at/);
  const equal = load("pass");
  equal.checkers[0].labelled_at = "2027-01-12T00:00:00Z"; // === D2.registered_at
  assert.throws(() => scoreOf(equal), /labelled draft D2 at or before its registered_at/);
  // a draft marked "failed" is not fetched whole, so labelled_at <= registered_at is not refused for it
  const failedDraft = load("inconclusive-fetch-draft");
  failedDraft.checkers[0].labelled_at = "2027-01-10T00:00:00Z"; // > D1.registered_at (2027-01-05), < D2.registered_at (2027-01-12), D2 is "failed"
  assert.equal(scoreOf(failedDraft).answer, "INCONCLUSIVE");
});

test("F-DU5 (B3): checkDraftList refuses registered_at > cutoff and registered_at < first_filed_at", () => {
  const afterCutoff = load("pass");
  afterCutoff.drafts.drafts = afterCutoff.drafts.drafts.filter((d) => d.id !== "D3");
  afterCutoff.drafts.drafts.find((d) => d.id === "D2").registered_at = "2027-02-10T00:00:00Z"; // > cutoff (2027-02-01)
  assert.throws(() => scoreOf(afterCutoff), /registered_at .* is after cutoff/);
  const beforeFiled = load("pass");
  beforeFiled.drafts.drafts.find((d) => d.id === "D1").registered_at = "2027-01-03T00:00:00Z"; // < first_filed_at (2027-01-04)
  assert.throws(() => scoreOf(beforeFiled), /registered_at .* is before first_filed_at/);
});

// --- Adopted Antigravity NOTEs (N1, N2, N4, N7; no curator value chosen) ---

test("N1: agreement below floor (V1=\"b\") + zero credited applicable pairs deduplicates matching extensions without Q1", () => {
  const x = load("inconclusive-two-causes");
  x.values.agreement_below_floor_rule = "b";
  const r = scoreOf(x);
  assert.equal(r.answer, "INCONCLUSIVE");
  assert.deepEqual(r.inconclusive_causes.map((c) => c.cause), ["agreement below floor", "zero credited applicable pairs"]);
  assert.ok(!r.follow_up.startsWith("CURATOR QUESTION Q1"), r.follow_up);
  assert.match(r.follow_up, /extend once to the next eligible draft within the re-check bound/);
});

test("N2: extra draft outside expected marked \"failed\" triggers completeness miss only, not DU-CL4 fetch failure", () => {
  const x = load("pass");
  x.checkers[0].drafts.D3 = "failed";
  x.checkers[0].content_sha256.D3 = null;
  for (const l of Object.keys(x.checkers[0].labels)) x.checkers[0].labels[l].D3 = null;
  const r = scoreOf(x);
  assert.equal(r.answer, "INCONCLUSIVE");
  assert.deepEqual(r.inconclusive_causes.map((c) => c.cause), ["completeness miss"]);
});

test("N4: iso() refuses impossible UTC calendar date (2026-02-30T00:00:00Z) and checkValues refuses decided_at >= m2_bound_at", () => {
  const badDate = load("pass");
  badDate.values.decided_at = "2026-02-30T00:00:00Z";
  assert.throws(() => scoreOf(badDate), /invalid UTC calendar date/);
  const lateDecision = load("pass");
  lateDecision.values.decided_at = lateDecision.values.m2_bound_at;
  assert.throws(() => scoreOf(lateDecision), /decided_at must be before m2_bound_at/);
  const afterBound = load("pass");
  afterBound.values.decided_at = "2027-01-21T00:00:00Z";
  assert.throws(() => scoreOf(afterBound), /decided_at must be before m2_bound_at/);
});

test("N7: whitespace-only revision is refused in values and drafts; NO ANSWER with well-formed checker files (R47 (d): a malformed checker file is refused)", () => {
  const wsVal = load("pass");
  wsVal.values.pinned_list.revision = "   ";
  wsVal.drafts.revision = "   ";
  assert.throws(() => scoreOf(wsVal), /pinned_list.revision: must be a non-empty string/);
  const wsDraft = load("pass");
  wsDraft.drafts.revision = "   ";
  assert.throws(() => S.checkDraftList(wsDraft.drafts), /drafts.revision: must be a non-empty string/);
  const noAns = load("no-answer-under-n");
  const r = scoreOf(noAns);
  assert.equal(r.answer, "NO ANSWER");
  assert.deepEqual(r.eligible_drafts, ["D1", "D2", "D3"]);
});

// --- Malformed-input sweep (one test name per case, every credited/compared input) ---

test("malformed: values null is refused", () => {
  const x = load("pass"); x.values = null;
  assert.throws(() => scoreOf(x), /values: must be an object \(V8\)/);
});

test("malformed: values unknown extra key is refused", () => {
  const x = load("pass"); x.values.extra_key = 1;
  assert.throws(() => scoreOf(x), /values: unknown key "extra_key"/);
});

test("malformed: values wrong schema is refused", () => {
  const x = load("pass"); x.values.schema = "wrong/0.1";
  assert.throws(() => scoreOf(x), /values: schema must be/);
});

test("malformed: values N = 0 (out-of-range) is refused", () => {
  const x = load("pass"); x.values.N = 0;
  assert.throws(() => scoreOf(x), /values\.N: must be a whole number of drafts, 1 or more/);
});

test("malformed: values N = 1.5 (non-integer) is refused", () => {
  const x = load("pass"); x.values.N = 1.5;
  assert.throws(() => scoreOf(x), /values\.N: must be a whole number of drafts, 1 or more/);
});

test("malformed: values N wrong type (string) is refused", () => {
  const x = load("pass"); x.values.N = "2";
  assert.throws(() => scoreOf(x), /values\.N: must be a whole number of drafts, 1 or more/);
});

test("malformed: values embodied_threshold > 1 (out-of-range) is refused", () => {
  const x = load("pass"); x.values.embodied_threshold = 1.01;
  assert.throws(() => scoreOf(x), /embodied_threshold: must be a number from 0 to 1/);
});

test("malformed: values cited_threshold < 0 (out-of-range) is refused", () => {
  const x = load("pass"); x.values.cited_threshold = -0.1;
  assert.throws(() => scoreOf(x), /cited_threshold: must be a number from 0 to 1/);
});

test("malformed: values agreement_floor wrong type (string) is refused", () => {
  const x = load("pass"); x.values.agreement_floor = "0.8";
  assert.throws(() => scoreOf(x), /agreement_floor: must be a number from 0 to 1/);
});

test("malformed: values m1_freeze_act_at >= m2_bound_at is refused", () => {
  const x = load("pass"); x.values.m1_freeze_act_at = x.values.m2_bound_at;
  assert.throws(() => scoreOf(x), /m1_freeze_act_at must be before m2_bound_at/);
});

test("malformed: values lessons_sha256 wrong format is refused", () => {
  const x = load("pass"); x.values.lessons_sha256 = "not-a-sha";
  assert.throws(() => scoreOf(x), /values\.lessons_sha256: must be the frozen list's sha256 \(V1\)/);
});

test("malformed: values pinned_list empty map ({}) is refused", () => {
  const x = load("pass"); x.values.pinned_list = {};
  assert.throws(() => scoreOf(x), /pinned_list: missing revision/);
});

test("malformed: values designer_family empty string is refused", () => {
  const x = load("pass"); x.values.designer_family = "   ";
  assert.throws(() => scoreOf(x), /values.designer_family: must be a family name/);
});

test("malformed: lessons empty list ([]) is refused", () => {
  const x = load("pass"); x.lessons.lessons = [];
  assert.throws(() => scoreOf(x), /lessons: must list K >= 1 lessons/);
});

test("malformed: lessons missing signature text is refused", () => {
  const x = load("pass"); x.lessons.lessons[0].signature = "";
  assert.throws(() => scoreOf(x), /lessons\[0\]\.signature: must be text/);
});

test("malformed: lessons duplicate lesson id is refused", () => {
  const x = load("pass"); x.lessons.lessons.push({ ...x.lessons.lessons[0] });
  assert.throws(() => scoreOf(x), /duplicate lesson id L1/);
});

test("malformed: lessons wrong root type (array) is refused", () => {
  const x = load("pass"); x.lessons = [];
  assert.throws(() => scoreOf(x), /lessons: must be an object \(V8\)/);
});

test("malformed: drafts fetch wrong value (\"partial\") is refused", () => {
  const x = load("pass"); x.drafts.fetch = "partial";
  assert.throws(() => scoreOf(x), /drafts.fetch: must be "whole" or "failed"/);
});

test("malformed: drafts fetch=\"failed\" with non-empty drafts list is refused", () => {
  const x = load("pass"); x.drafts.fetch = "failed";
  assert.throws(() => scoreOf(x), /a list whose fetch "failed" holds no drafts/);
});

test("malformed: drafts drafts wrong type (empty map {}) is refused", () => {
  const x = load("pass"); x.drafts.drafts = {};
  assert.throws(() => scoreOf(x), /drafts.drafts: must be a list/);
});

test("malformed: drafts duplicate draft id is refused", () => {
  const x = load("pass"); x.drafts.drafts.push({ ...x.drafts.drafts[0] });
  assert.throws(() => scoreOf(x), /duplicate draft id/);
});

test("malformed: drafts registered_at after cutoff is refused", () => {
  const x = load("pass"); x.drafts.drafts[1].registered_at = "2027-02-02T00:00:00Z";
  assert.throws(() => scoreOf(x), /is after cutoff/);
});

test("malformed: drafts registered_at before first_filed_at is refused", () => {
  const x = load("pass"); x.drafts.drafts.find((d) => d.id === "D1").registered_at = "2027-01-01T00:00:00Z";
  assert.throws(() => scoreOf(x), /is before first_filed_at/);
});

test("malformed: drafts first_filed_at impossible calendar date is refused", () => {
  const x = load("pass"); x.drafts.drafts[1].first_filed_at = "2027-04-31T00:00:00Z";
  assert.throws(() => scoreOf(x), /invalid UTC calendar date/);
});

test("malformed: checkers missing second checker (length 1) is refused", () => {
  const x = load("pass"); x.checkers = [x.checkers[0]];
  assert.throws(() => scoreOf(x), /exactly two checkers' label maps/);
});

test("malformed: checker labels null is refused", () => {
  const x = load("pass"); x.checkers[0].labels = null;
  assert.throws(() => scoreOf(x), /checker A.labels: must be an object/);
});

test("malformed: checker labels empty map ({}) when lessons non-empty is refused", () => {
  const x = load("pass"); x.checkers[0].labels = {};
  assert.throws(() => scoreOf(x), /checker A.labels: missing pair: lesson L1 has no labels/);
});

test("malformed: checker drafts empty map ({}) on fetch=\"whole\" yields INCONCLUSIVE (completeness miss)", () => {
  const x = load("pass");
  x.checkers[1].drafts = {};
  x.checkers[1].content_sha256 = {};
  x.checkers[1].labels = Object.fromEntries(Object.keys(x.checkers[1].labels).map((l) => [l, {}]));
  const r = scoreOf(x);
  assert.equal(r.answer, "INCONCLUSIVE");
  assert.deepEqual(r.inconclusive_causes.map((c) => c.cause), ["completeness miss"]);
});

test("malformed: checker drafts status wrong value (\"ok\") is refused", () => {
  const x = load("pass"); x.checkers[0].drafts.D1 = "ok";
  assert.throws(() => scoreOf(x), /checker A.drafts.D1: must be "whole" or "failed"/);
});

test("malformed: checker label value wrong type (number) is refused", () => {
  const x = load("pass"); x.checkers[0].labels.L1.D1 = 123;
  assert.throws(() => scoreOf(x), /checker A\.labels\.L1\.D1: unknown label/);
});

test("malformed: checker label value unknown string is refused", () => {
  const x = load("pass"); x.checkers[0].labels.L1.D1 = "PRESENT";
  assert.throws(() => scoreOf(x), /checker A\.labels\.L1\.D1: unknown label/);
});

test("malformed: checker labelled_at before values.decided_at is refused", () => {
  const x = load("pass"); x.checkers[0].labelled_at = "2026-12-31T00:00:00Z";
  assert.throws(() => scoreOf(x), /labelled before the values were decided/);
});

test("malformed: checker labelled_at before draft.registered_at is refused", () => {
  const x = load("pass"); x.checkers[1].labelled_at = "2027-01-04T00:00:00Z";
  assert.throws(() => scoreOf(x), /labelled draft D1 at or before its registered_at/);
});

test("malformed: checker notes wrong type (string instead of array) is refused", () => {
  const x = load("pass"); x.checkers[0].notes = "free text";
  assert.throws(() => scoreOf(x), /checker A.notes: must be a list/);
});

test("malformed: checker same seat id for A and B is refused", () => {
  const x = load("pass"); x.checkers[1].checker = x.checkers[0].checker;
  assert.throws(() => scoreOf(x), /the two checkers must be two seats/);
});

// --- Round 47 item 2A: one test per change (a)-(d); each FAILS at 31d116ae and PASSES at this commit ---

test("R47-a (Q1 (c)): inconclusive-two-causes gives both DU-CL19 follow-ups, in DU-CL19's order, for V1 a, b and c", () => {
  const ZERO = "extend once to the next eligible draft within the re-check bound (DU-CL19)";
  for (const r of ["a", "b", "c"]) {
    const x = load("inconclusive-two-causes"); x.values.agreement_below_floor_rule = r;
    const o = scoreOf(x);
    assert.equal(o.answer, "INCONCLUSIVE");
    assert.deepEqual(o.inconclusive_causes.map((c) => c.cause), ["agreement below floor", "zero credited applicable pairs"]);
    assert.equal(o.follow_up, `(1) ${ZERO}; (2) curator value V1 (${r}): ${S.BELOW_FLOOR_RULES[r]} (DU-CL19)`);
  }
  // a single cause keeps its own follow-up unchanged
  assert.equal(scoreOf(load("inconclusive-fetch-draft")).follow_up, "re-run once on the same N eligible drafts (DU-CL19)");
  assert.equal(scoreOf(load("inconclusive-zero-credited-applicable")).follow_up, ZERO);
});

test("R47-b (Q9 (b)): a checker whose fetched hash for a scored draft differs from the pinned entry -> INCONCLUSIVE (fetch failure)", () => {
  const x = load("pass");
  x.checkers[1].content_sha256.D2 = "f".repeat(64);
  const r = scoreOf(x);
  assert.equal(r.answer, "INCONCLUSIVE");
  assert.deepEqual(r.inconclusive_causes.map((c) => c.cause), ["fetch failure"]);
  assert.match(r.inconclusive_causes[0].detail, /checker CHECKER-B's fetched hash for scored draft D2 differs from the pinned entry/);
  // the pinned entry's own hash changed instead: the same outcome
  const y = load("pass"); y.drafts.drafts.find((d) => d.id === "D1").content_sha256 = "e".repeat(64);
  assert.deepEqual(scoreOf(y).inconclusive_causes.map((c) => c.cause), ["fetch failure"]);
  // a draft outside the scored set (D3) with a different hash changes nothing (as N2 for fetch status)
  const z = load("pass");
  z.checkers[0].drafts.D3 = "whole"; z.checkers[0].content_sha256.D3 = "d".repeat(64);
  for (const l of Object.keys(z.checkers[0].labels)) z.checkers[0].labels[l].D3 = "ABSENT";
  const rz = scoreOf(z);
  assert.equal(rz.answer, "INCONCLUSIVE");
  assert.deepEqual(rz.inconclusive_causes.map((c) => c.cause), ["completeness miss"]);
  // matching hashes: PASS as before
  assert.equal(scoreOf(load("pass")).answer, "PASS");
});

test("R47-c (Q11 (b)): designer_family equal to list_maker_family is refused, and a checker of a barred family is refused", () => {
  const x = load("pass"); x.values.list_maker_family = "test-designer-family";
  assert.throws(() => scoreOf(x), /designer_family and list_maker_family must differ \(DU-CL9/);
  const y = load("pass"); y.values.barred_families = ["TEST-FAMILY-B"];
  assert.throws(() => scoreOf(y), /checker CHECKER-B is of a barred family/);
  const z = load("pass"); z.values.barred_families = ["  test-family-a  "];
  assert.throws(() => scoreOf(z), /checker CHECKER-A is of a barred family/);
  const w = load("pass"); w.values.barred_families = ["TEST-OTHER-FAMILY"];
  assert.equal(scoreOf(w).answer, "PASS");
});

test("R47-d (N-R46-1): with fewer than N eligible drafts, a malformed checker file is refused, not NO ANSWER", () => {
  const ok = load("no-answer-under-n");
  assert.equal(scoreOf(ok).answer, "NO ANSWER");
  const a = load("no-answer-under-n"); a.checkers[0].schema = "wrong";
  assert.throws(() => scoreOf(a), /checker A: schema must be design-uptake-001-labels\/0\.1/);
  const b = load("no-answer-under-n"); b.checkers[1].labels = {};
  assert.throws(() => scoreOf(b), /checker B\.labels: missing pair/);
  const c = load("no-answer-under-n"); c.checkers[1].labelled_at = "2026-12-31T00:00:00Z";
  assert.throws(() => scoreOf(c), /labelled before the values were decided/);
  const d = load("no-answer-under-n"); d.checkers[0].bogus = 1;
  assert.throws(() => scoreOf(d), /checker A: unknown key "bogus"/);
  const e = load("no-answer-under-n"); e.checkers = [{}, {}];
  assert.throws(() => scoreOf(e), /--test-only takes only inputs marked test_only \(V4\)/); // {} carries no test_only mark
  const g = load("no-answer-under-n"); g.checkers = [{}, {}]; for (const o of [g.values, g.lessons, g.drafts]) delete o.test_only;
  assert.throws(() => scoreOf(g, false), /checker A: missing schema/); // real path, nothing marked TEST-ONLY
  const f = load("no-answer-under-n"); f.checkers[0].family = f.checkers[1].family;
  assert.throws(() => scoreOf(f), /distinct families/);
});

// --- Round 47 item 2A (e): malformed-input sweep on every new input (one test name per case) ---
const d1 = (x) => x.drafts.drafts.find((d) => d.id === "D1");
const refused = (edit, re) => { const x = load("pass"); edit(x); assert.throws(() => scoreOf(x), re); };
const RAW_DUP = (file, from, to) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "du001-dup-"));
  for (const f of FILES) fs.copyFileSync(path.join(FX, "pass", f), path.join(dir, f));
  const t = fs.readFileSync(path.join(dir, file), "utf8");
  assert.ok(t.includes(from), `${file} contains ${from}`);
  fs.writeFileSync(path.join(dir, file), t.replace(from, to));
  const r = cli(dir); fs.rmSync(dir, { recursive: true, force: true });
  return r;
};

// drafts.drafts[].revision
test("sweep-r47: drafts.drafts[D1].revision missing is refused", () => refused((x) => { delete d1(x).revision; }, /drafts\.drafts\[\d\]: missing revision/));
test("sweep-r47: drafts.drafts[D1].revision null is refused", () => refused((x) => { d1(x).revision = null; }, /drafts\.drafts\[\d\]\.revision: must be a non-empty string/));
test("sweep-r47: drafts.drafts[D1].revision empty string is refused", () => refused((x) => { d1(x).revision = ""; }, /drafts\.drafts\[\d\]\.revision: must be a non-empty string/));
test("sweep-r47: drafts.drafts[D1].revision whitespace-only is refused", () => refused((x) => { d1(x).revision = "   "; }, /drafts\.drafts\[\d\]\.revision: must be a non-empty string/));
test("sweep-r47: drafts.drafts[D1].revision wrong type (number) is refused", () => refused((x) => { d1(x).revision = 7; }, /drafts\.drafts\[\d\]\.revision: must be a non-empty string/));
test("sweep-r47: drafts.drafts[D1].revision duplicate key is refused", () => {
  const r = RAW_DUP("drafts.json", '"revision": "TEST-D1-REV-1"', '"revision": "TEST-D1-REV-1",\n   "revision": "TEST-D1-REV-2"');
  assert.equal(r.status, 2); assert.match(r.stderr, /duplicate key "revision"/);
});

// drafts.drafts[].content_sha256
test("sweep-r47: drafts.drafts[D1].content_sha256 missing is refused", () => refused((x) => { delete d1(x).content_sha256; }, /drafts\.drafts\[\d\]: missing content_sha256/));
test("sweep-r47: drafts.drafts[D1].content_sha256 null is refused", () => refused((x) => { d1(x).content_sha256 = null; }, /drafts\.drafts\[\d\]\.content_sha256: must be a 64-hex sha256/));
test("sweep-r47: drafts.drafts[D1].content_sha256 empty string is refused", () => refused((x) => { d1(x).content_sha256 = ""; }, /drafts\.drafts\[\d\]\.content_sha256: must be a 64-hex sha256/));
test("sweep-r47: drafts.drafts[D1].content_sha256 wrong type (number) is refused", () => refused((x) => { d1(x).content_sha256 = 12345; }, /drafts\.drafts\[\d\]\.content_sha256: must be a 64-hex sha256/));
test("sweep-r47: drafts.drafts[D1].content_sha256 upper-case hex is refused", () => refused((x) => { d1(x).content_sha256 = d1(x).content_sha256.toUpperCase(); }, /drafts\.drafts\[\d\]\.content_sha256: must be a 64-hex sha256/));
test("sweep-r47: drafts.drafts[D1].content_sha256 wrong length is refused", () => refused((x) => { d1(x).content_sha256 = d1(x).content_sha256.slice(0, 63); }, /drafts\.drafts\[\d\]\.content_sha256: must be a 64-hex sha256/));
test("sweep-r47: drafts.drafts[D1].content_sha256 duplicate key is refused", () => {
  const h = draftHash("D1");
  const r = RAW_DUP("drafts.json", `"content_sha256": "${h}"`, `"content_sha256": "${h}",\n   "content_sha256": "${h}"`);
  assert.equal(r.status, 2); assert.match(r.stderr, /duplicate key "content_sha256"/);
});

// checker content_sha256
test("sweep-r47: checker content_sha256 missing is refused", () => refused((x) => { delete x.checkers[0].content_sha256; }, /checker A: missing content_sha256/));
test("sweep-r47: checker content_sha256 null is refused", () => refused((x) => { x.checkers[0].content_sha256 = null; }, /checker A\.content_sha256: must map/));
test("sweep-r47: checker content_sha256 empty map ({}) is refused", () => refused((x) => { x.checkers[0].content_sha256 = {}; }, /checker A\.content_sha256: missing hash for draft D1/));
test("sweep-r47: checker content_sha256 wrong type (list) is refused", () => refused((x) => { x.checkers[0].content_sha256 = []; }, /checker A\.content_sha256: must map/));
test("sweep-r47: checker content_sha256.D1 missing (only D2 given) is refused", () => refused((x) => { delete x.checkers[1].content_sha256.D1; }, /checker B\.content_sha256: missing hash for draft D1/));
test("sweep-r47: checker content_sha256.D1 null on a draft marked whole is refused", () => refused((x) => { x.checkers[0].content_sha256.D1 = null; }, /checker A\.content_sha256\.D1: must be a 64-hex sha256/));
test("sweep-r47: checker content_sha256.D1 empty string is refused", () => refused((x) => { x.checkers[0].content_sha256.D1 = ""; }, /checker A\.content_sha256\.D1: must be a 64-hex sha256/));
test("sweep-r47: checker content_sha256.D1 wrong type (number) is refused", () => refused((x) => { x.checkers[0].content_sha256.D1 = 1; }, /checker A\.content_sha256\.D1: must be a 64-hex sha256/));
test("sweep-r47: checker content_sha256.D1 malformed hex is refused", () => refused((x) => { x.checkers[0].content_sha256.D1 = "zz".repeat(32); }, /checker A\.content_sha256\.D1: must be a 64-hex sha256/));
test("sweep-r47: checker content_sha256 extra draft not in its drafts is refused", () => refused((x) => { x.checkers[0].content_sha256.D3 = draftHash("D3"); }, /checker A\.content_sha256: extra draft D3/));
test("sweep-r47: checker content_sha256.D2 non-null on a draft marked failed is refused", () => {
  const x = load("inconclusive-fetch-draft"); x.checkers[0].content_sha256.D2 = draftHash("D2");
  assert.throws(() => scoreOf(x), /checker A\.content_sha256\.D2: a draft not fetched whole carries null/);
});
test("sweep-r47: checker content_sha256.D2 missing on a draft marked failed is refused", () => {
  const x = load("inconclusive-fetch-draft"); delete x.checkers[0].content_sha256.D2;
  assert.throws(() => scoreOf(x), /checker A\.content_sha256: missing hash for draft D2/);
});
test("sweep-r47: checker content_sha256.D1 duplicate key is refused", () => {
  const h = draftHash("D1");
  const r = RAW_DUP("labels-A.json", `"D1": "${h}"`, `"D1": "${h}",\n  "D1": "${h}"`);
  assert.equal(r.status, 2); assert.match(r.stderr, /duplicate key "D1"/);
});

// values.barred_families
test("sweep-r47: values.barred_families missing is refused", () => refused((x) => { delete x.values.barred_families; }, /curator values not set \(no default; V7\): barred_families$/));
test("sweep-r47: values.barred_families null is refused", () => refused((x) => { x.values.barred_families = null; }, /curator values not set \(no default; V7\): barred_families$/));
test("sweep-r47: values.barred_families empty list ([]) is refused", () => refused((x) => { x.values.barred_families = []; }, /values\.barred_families: must be a non-empty list/));
test("sweep-r47: values.barred_families wrong type (string) is refused", () => refused((x) => { x.values.barred_families = "TEST-BARRED-FAMILY"; }, /values\.barred_families: must be a non-empty list/));
test("sweep-r47: values.barred_families wrong type (object) is refused", () => refused((x) => { x.values.barred_families = {}; }, /values\.barred_families: must be a non-empty list/));
test("sweep-r47: values.barred_families entry empty string is refused", () => refused((x) => { x.values.barred_families = ["TEST-BARRED-FAMILY", ""]; }, /values\.barred_families\[1\]: must be a family name/));
test("sweep-r47: values.barred_families entry wrong type (number) is refused", () => refused((x) => { x.values.barred_families = [3]; }, /values\.barred_families\[0\]: must be a family name/));
test("sweep-r47: values.barred_families entry null is refused", () => refused((x) => { x.values.barred_families = [null]; }, /values\.barred_families\[0\]: must be a family name/));
test("sweep-r47: values.barred_families duplicate key is refused", () => {
  const r = RAW_DUP("values.json", '"barred_families": [', '"barred_families": ["TEST-X"],\n "barred_families": [');
  assert.equal(r.status, 2); assert.match(r.stderr, /duplicate key "barred_families"/);
});
test("sweep-r47: the committed values.json has barred_families null and is refused", () => {
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, "research/open-work/design-uptake-001/scorer/values.json"), "utf8"));
  assert.ok(Object.hasOwn(v, "barred_families")); assert.equal(v.barred_families, null);
  assert.ok(Object.values(v).every((x, i) => Object.keys(v)[i] === "schema" || x === null));
  assert.throws(() => S.checkValues(v), /barred_families/);
});
