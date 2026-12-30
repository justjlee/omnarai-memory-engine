// Tests for scripts/unreachable-endings-pool.mjs (Round 53 item 2B, Omnarai (Grok Bot), xAI;
// curator-prompted; initiated by xz). All fixtures are synthetic and TEST-ONLY. $0, offline.
//
//   node --test scripts/test-unreachable-endings-pool.mjs
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-unreachable-endings-pool.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

await import("./lib/register-mem-blob.mjs");
const UE = await import("./unreachable-endings.mjs");
const PB = await import("./unreachable-endings-pool.mjs");
const W = await import("../api/_work.js");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(ROOT, "scripts/unreachable-endings-pool.mjs");
const CUTOFF = "2026-01-10T12:00:00.000Z";
const A = "OMN-WORK-0000000000101-aaaaaaa1";
const B = "OMN-WORK-0000000000102-bbbbbbb2";
const C = "OMN-WORK-0000000000103-ccccccc3";

const verifier = (id = "test-run-one", registered_at = "2026-01-01T00:00:00.000Z") => W.seal({
  schema: "work-verifier/1.0", id, kind: "deterministic-test", description: "TEST-ONLY verifier",
  method: { name: "TEST-ONLY", version: "1" }, lineage_id: null,
  registered_by: { kind: "curator", id: "TEST-ONLY" }, registered_at,
});

function view(id, blocks, { revision = 1, registered_at = "2026-01-02T00:00:00.000Z", verifiers = [verifier()], criteria = null } = {}) {
  const n = criteria ?? (Array.isArray(blocks) ? blocks.length : 1);
  const p = {
    schema: "work-problem/1.0", id, revision, supersedes_revision: revision === 1 ? null : revision - 1,
    title: "TEST-ONLY pool builder problem", objective: "TEST-ONLY objective prose",
    acceptance_criteria: Array.from({ length: n }, (_, i) => "TEST-ONLY criterion " + (i + 1)),
    exclusions: [], open_questions: [], known_failures: [], evidence_refs: [],
    registered_by: { kind: "curator", id: "TEST-ONLY" }, registered_at,
  };
  if (blocks !== undefined) p.completion = Array.isArray(blocks) ? { milestones: blocks.map((requires) => ({ requires })) } : blocks;
  return { schema: "open-work-events/1.0", test_only: true, problem: W.seal(p), events: [], verifiers };
}
const ordinary = () => view(A, [
  [
    { kind: "answered_by_run", verifier_id: "test-run-one", answers: ["pass", "fail"], reviews_required: 0 },
    { kind: "curator_act", act: "TEST-ONLY act" },
  ],
  [{ kind: "accepted_by_reviewers", reviews_required: 1 }],
  [{ kind: "curator_act", act: "TEST-ONLY act" }],
], { revision: 2, verifiers: [verifier(), verifier("test-unrelated")] });
const noBlock = () => view(B, undefined, { criteria: 2 });
const malformed = () => view(C, { milestones: [{ requires: [{ kind: "no-such-kind" }] }] });

const input = (v, label = "TEST-ONLY view") => ({ label, text: typeof v === "string" ? v : JSON.stringify(v) });
const build = (vs, opts = {}) => PB.buildPool(vs.map((v) => input(v)), { cutoff: CUTOFF, ...opts });
const pairs = (pool, id) => pool.entries.filter((e) => e.problem_id === id).map((e) => [e.revision, e.milestone, e.answer]);
function change(v, fn) {
  const c = structuredClone(v);
  const { integrity, ...p } = c.problem;
  fn(p, c);
  c.problem = W.seal(p);
  return c;
}

let dir;
before(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "ue-pool-")); });
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
const run = (args, extra = []) => spawnSync(process.execPath, [...extra, SCRIPT, ...args], { cwd: ROOT, encoding: "utf8" });

test("ordinary problem: one entry per milestone and answer, with only the verifiers it needs", () => {
  const v = ordinary();
  const p = build([v, noBlock(), malformed()]);
  assert.equal(p.schema, "unreachable-endings-pool/1");
  assert.equal(p.test_only, true);
  assert.equal(p.cutoff, CUTOFF);
  assert.deepEqual(pairs(p, A), [[2, 0, "pass"], [2, 0, "fail"], [2, 1, "accept"], [2, 2, "act"]]);
  for (const e of p.entries.filter((x) => x.problem_id === A)) {
    assert.deepEqual(e.completion, v.problem.completion);
    assert.equal(Object.hasOwn(e, "criteria_count"), false);
    assert.deepEqual(e.verifiers.map((x) => x.id), e.milestone === 0 ? ["test-run-one"] : []);
  }
  assert.deepEqual(p.entries[0].verifiers[0], { id: "test-run-one", kind: "deterministic-test", method: { name: "TEST-ONLY", version: "1" }, lineage_id: null });
  assert.equal(JSON.stringify(p).includes("TEST-ONLY objective prose"), false);
});

test("T1: no completion block becomes completion null plus criteria_count, with a registered test verifier", () => {
  for (const v of [noBlock(), view(B, undefined, { criteria: 2, verifiers: [] }), change(noBlock(), (p) => { p.completion = null; })]) {
    const p = build([ordinary(), v]);
    assert.deepEqual(pairs(p, B), [[1, 0, "pass"], [1, 1, "pass"]]);
    for (const e of p.entries.filter((x) => x.problem_id === B)) {
      assert.equal(e.completion, null);
      assert.equal(e.criteria_count, 2);
      assert.equal(e.verifiers.length, 1);
      assert.equal(e.verifiers[0].id, "test-run-one");
    }
    assert.equal(PB.countPool(p).default_block_pairs, 2);
  }
});

test("T2: every supplied revision is kept; a revision not served is listed as not audited", () => {
  const p = build([ordinary()]);
  assert.deepEqual(p.not_audited.map((x) => [x.problem_id, x.revision, x.status]), [[A, 1, "not audited"]]);
  const first = view(A, [[{ kind: "curator_act", act: "TEST-ONLY earlier act" }]]);
  const both = build([ordinary(), first]);
  assert.deepEqual(both.not_audited, []);
  assert.deepEqual(pairs(both, A)[0], [1, 0, "act"]);
  assert.equal(pairs(both, A).length, 5);
});

test("T4: answers follow the requirements; reviews and acts beside results add no answer", () => {
  const run1 = (answers) => ({ kind: "answered_by_run", verifier_id: "test-run-one", ...(answers ? { answers } : {}) });
  const review = { kind: "accepted_by_reviewers", reviews_required: 1 };
  const act = { kind: "curator_act", act: "TEST-ONLY act" };
  const tested = { kind: "tested_result", reviews_required: 1 };
  const cases = [
    [[run1(["fail"]), review, act], ["fail"]],
    [[run1()], ["pass", "fail"]],
    [[tested, review], ["pass"]],
    [[tested, run1(["fail", "pass"])], ["fail", "pass"]],
    [[tested, run1(["fail"])], ["fail"]], // revision 5 (N-53-1): the run governs
    [[act, review], ["accept"]],
    [[act], ["act"]],
  ];
  for (const [reqs, expected] of cases) {
    const p = build([view(A, [reqs])]);
    assert.deepEqual(p.entries.map((e) => e.answer), expected);
    assert.equal(p.entries.some((e) => /inconclusive/i.test(String(e.answer))), false);
  }
  const bad = build([view(A, [[run1(["inconclusive"])]])]);
  assert.equal(bad.malformed.length, 1);
  assert.equal(bad.entries[0].answer, null);
});

test("malformed block is kept as an unloadable entry, never dropped or turned into a default", () => {
  const p = build([ordinary(), noBlock(), malformed()]);
  const c = PB.countPool(p);
  assert.equal(c.problems, 3);
  assert.equal(c.malformed_revisions, 1);
  assert.equal(c.revisions_served, 3);
  assert.equal(c.pairs, 6);
  assert.equal(c.milestones, 6);
  const e = p.entries.find((x) => x.problem_id === C);
  assert.deepEqual(e.completion, malformed().problem.completion);

  for (const v of [
    view(C, false),
    change(ordinary(), (x) => { x.acceptance_criteria = ["TEST-ONLY one criterion"]; }),
    change(noBlock(), (x) => { delete x.acceptance_criteria; }),
  ]) {
    const q = build([v]);
    assert.equal(q.malformed.length, 1);
    assert.equal(q.entries.length, 1);
  }
});

test("cutoff is inclusive; revisions and verifiers registered after it are not used", () => {
  const v = view(A, [[{ kind: "answered_by_run", verifier_id: "test-run-one" }]], { registered_at: CUTOFF });
  assert.equal(build([v]).entries.length, 2);
  const earlier = build([v], { cutoff: "2026-01-10T11:59:59.999Z" });
  assert.equal(earlier.entries.length, 0);
  assert.deepEqual(earlier.after_cutoff, [{ problem_id: A, revision: 1 }]);
  assert.equal(build([v], { cutoff: "2026-01-10" }).entries.length, 2);
  assert.equal(build([v], { cutoff: "2026-01-09" }).entries.length, 0);

  const late = view(A, [[{ kind: "answered_by_run", verifier_id: "test-run-one" }]], { verifiers: [verifier("test-run-one", "2026-01-11T00:00:00.000Z")] });
  const p = build([late]);
  assert.deepEqual(p.entries[0].verifiers, [PB.standInVerifier("test-run-one")]); // T5: registered late, so a stand-in
  assert.equal(p.missing_verifiers.length, 2);
});

test("a named verifier that is not served stays missing; no other verifier replaces it", () => {
  const v = view(A, [[{ kind: "answered_by_run", verifier_id: "test-absent" }]]);
  const p = build([v]);
  assert.equal(p.entries.length, 2);
  assert.deepEqual(p.entries[0].verifiers, [PB.standInVerifier("test-absent")]); // T5: its own id, marked, never another verifier
  assert.equal(PB.countPool(p).pairs_with_missing_verifiers, 2);

  const shared = build([
    view(A, [[{ kind: "answered_by_run", verifier_id: "test-run-one" }]], { verifiers: [] }),
    noBlock(),
  ]);
  assert.deepEqual(shared.missing_verifiers, []);
  assert.equal(shared.entries[0].verifiers[0].id, "test-run-one");
});

test("counts flag more than 8 steps in either layout and more than 5 reviews, without dropping pairs", () => {
  const v = view(A, [
    [{ kind: "tested_result", reviews_required: 1 }],
    [{ kind: "tested_result", reviews_required: 5 }, { kind: "accepted_by_reviewers", reviews_required: 1 }],
    [{ kind: "curator_act", act: "TEST-ONLY 1" }, { kind: "curator_act", act: "TEST-ONLY 2" }, { kind: "curator_act", act: "TEST-ONLY 3" }, { kind: "curator_act", act: "TEST-ONLY 4" }],
  ]);
  const p = build([v]);
  const c = PB.countPool(p);
  assert.equal(p.entries.length, 3);
  assert.equal(c.pairs_over_limit.length, 1);
  assert.deepEqual(c.pairs_over_limit[0], {
    problem_id: A, revision: 1, milestone: 1, answer: "pass", more_than_8_steps: true, more_than_5_reviews: true,
    layouts: { one: { steps: 8, reviews: 6 }, second: { steps: 9, reviews: 6 } },
  });
});

test("refuses missing or invalid cutoffs, duplicate views, duplicate keys, altered records and incomplete indexes", () => {
  for (const cutoff of [undefined, null, ""]) assert.throws(() => PB.buildPool([input(ordinary())], { cutoff }), /--cutoff is required/);
  for (const cutoff of ["now", "2026-02-30", "2026-01-10T12:00:00", "2026-01-10T25:00:00Z"]) assert.throws(() => build([ordinary()], { cutoff }), /invalid UTC/);
  assert.throws(() => PB.buildPool([], { cutoff: CUTOFF }), /no saved views/);
  assert.throws(() => build([ordinary(), ordinary()]), /duplicate view/);
  assert.throws(() => build(["{"]), /not strict JSON/);
  assert.throws(() => build([JSON.stringify(ordinary()).replace('"test_only":true', '"test_only":true,"test_only":true')]), /duplicate key/);
  assert.throws(() => build([{ schema: "other" }]), /expected an open-work-events/);
  const altered = ordinary();
  altered.problem.completion.milestones[1].requires[0].reviews_required = 2;
  assert.throws(() => build([altered]), /integrity check failed/);
  const conflict = view(B, undefined, { criteria: 1, verifiers: [verifier("test-run-one", "2026-01-01T00:00:01.000Z")] });
  assert.throws(() => build([ordinary(), conflict]), /conflicting copies/);
  const index = { schema: "open-work-index/1.0", count: 2, problems: [{ id: A, revision: 2 }, { id: B, revision: 1 }] };
  assert.throws(() => build([ordinary()], { index }), /saved views missing/);
  assert.equal(build([ordinary(), noBlock()], { index }).problems.length, 2);
});

test("TEST-ONLY marking: explicit flag, unmarked views, and refused mixing", () => {
  const plain = (v) => {
    const c = change(v, (p) => { p.title = "Synthetic unmarked problem"; });
    delete c.test_only;
    return c;
  };
  assert.equal(build([plain(ordinary())]).test_only, false);
  assert.equal(build([plain(ordinary())], { testOnly: true }).test_only, true);
  assert.throws(() => build([plain(ordinary()), noBlock()]), /mixed/);
  assert.throws(() => build([plain(ordinary()), noBlock()], { testOnly: true }), /mixed/);
});

test("CLI: same bytes across runs and input orders, with network blocked; no overwrite", () => {
  const sub = path.join(dir, "views");
  fs.mkdirSync(sub);
  const files = [ordinary(), noBlock(), malformed()].map((v, i) => {
    const f = path.join(sub, "view-" + i + ".json");
    fs.writeFileSync(f, JSON.stringify(v));
    return f;
  });
  const guard = path.join(dir, "guard.mjs");
  fs.writeFileSync(guard, [
    'import net from "node:net";',
    'import dgram from "node:dgram";',
    'import { syncBuiltinESMExports } from "node:module";',
    'const no = () => { process.stderr.write("NETWORK ATTEMPT\\n"); process.exit(99); };',
    'globalThis.fetch = no; net.Socket.prototype.connect = no; dgram.Socket.prototype.send = no;',
    'syncBuiltinESMExports();',
    '',
  ].join("\n"));
  const pre = ["--import", guard];
  const one = run(["build", "--cutoff", CUTOFF, ...files], pre);
  const two = run(["build", "--cutoff", CUTOFF, sub], pre);
  const three = run(["build", "--cutoff", CUTOFF, ...files.slice().reverse()], pre);
  for (const r of [one, two, three]) assert.equal(r.status, 0, r.stderr);
  assert.equal(one.stdout, two.stdout);
  assert.equal(one.stdout, three.stdout);
  assert.deepEqual(JSON.parse(one.stdout), build([ordinary(), noBlock(), malformed()]));

  const out = path.join(dir, "pool.json");
  assert.equal(run(["build", "--cutoff", CUTOFF, "--out", out, sub]).status, 0);
  assert.equal(fs.readFileSync(out, "utf8"), one.stdout);
  assert.equal(run(["build", "--cutoff", CUTOFF, "--out", out, sub]).status, 2);
  assert.equal(fs.readFileSync(out, "utf8"), one.stdout);

  const missing = run(["build", ...files]);
  assert.equal(missing.status, 2);
  assert.equal(missing.stdout, "");
  assert.match(missing.stderr, /--cutoff is required/);
  assert.equal(run(["build", "--cutoff", CUTOFF, "--cutoff", CUTOFF, ...files]).status, 2);
  assert.equal(run(["build", "--cutoff", CUTOFF, "https://example.invalid/view.json"]).status, 2);

  const count = run(["count", "--cutoff", CUTOFF, sub], pre);
  assert.equal(count.status, 0, count.stderr);
  assert.equal(JSON.parse(count.stdout).pairs, 6);
});

test("the auditor reads the built TEST-ONLY pool: default block marked, malformed block INCONCLUSIVE", async () => {
  const first = change(ordinary(), (x) => { x.revision = 1; x.supersedes_revision = null; });
  const p = build([first, noBlock(), malformed()]);
  assert.equal(p.test_only, true);
  const res = await UE.auditPool(p);
  const rows = Object.fromEntries(res.rows.map((r) => [r.control_id, r]));
  assert.equal(res.rows.length, p.entries.length);
  assert.equal(rows[A + "@r1/m1/pass"].row, "REACHABLE");
  assert.equal(rows[A + "@r1/m1/fail"].row, "REACHABLE");
  assert.equal(rows[A + "@r1/m2/accept"].row, "REACHABLE");
  assert.equal(rows[A + "@r1/m3/act"].row, "REACHABLE");
  for (const m of [1, 2]) {
    assert.equal(rows[B + "@r1/m" + m + "/pass"].row, "REACHABLE");
    assert.equal(rows[B + "@r1/m" + m + "/pass"].default_block, true);
  }
  assert.equal(rows[A + "@r1/m1/pass"].default_block, undefined);
  assert.equal(rows[C + "@r1/malformed"].row, "INCONCLUSIVE");
  assert.equal(res.run, "INCONCLUSIVE");
  assert.deepEqual(res.reasons, [C + "@r1/malformed: block does not load"]);

  const unservedOnly = build([ordinary()]);
  assert.equal(unservedOnly.not_audited.length, 1);
  const small = { ...unservedOnly, entries: build([first]).entries.filter((e) => e.milestone === 2) };
  assert.equal((await UE.auditPool(small)).run, "OK");
});

test("other malformed shapes are INCONCLUSIVE in the auditor, and so is an entry whose verifier is not supplied", async () => {
  const p = build([
    change(ordinary(), (x) => { x.acceptance_criteria = ["TEST-ONLY one criterion"]; }),
    change(noBlock(), (x) => { delete x.acceptance_criteria; }),
    view(C, [[{ kind: "answered_by_run", verifier_id: "test-absent", answers: ["pass"] }]], { verifiers: [] }),
  ]);
  assert.equal(p.test_only, true);
  const bare = p.entries.find((e) => e.problem_id === C); // T5 gives this one a stand-in; without it the auditor refuses
  assert.deepEqual(bare.stand_in_verifiers, ["test-absent"]);
  bare.verifiers = [];
  const res = await UE.auditPool(p);
  assert.deepEqual(res.rows.map((r) => r.row), ["INCONCLUSIVE", "INCONCLUSIVE", "INCONCLUSIVE"]);
  assert.match(res.rows[2].reason, /verifier test-absent not supplied/);
});

// UE-P1: the auditor at 694bc3f5 registers a later revision before its earlier revisions.
test("later revision keeps its number in the pool", () => {
  const p = build([ordinary()]);
  assert.deepEqual([...new Set(p.entries.map((e) => e.revision))], [2]);
});

test("T5: a run verifier that is not public is audited with a marked stand-in, so the pair is answered", async () => {
  const p = build([view(A, [[{ kind: "answered_by_run", verifier_id: "not-public-001", answers: ["pass", "fail"], reviews_required: 1 }]])]);
  assert.deepEqual(p.entries.map((e) => e.stand_in_verifiers), [["not-public-001"], ["not-public-001"]]);
  assert.equal(p.missing_verifiers.length, 2);
  const res = await UE.auditPool({ test_only: true, entries: p.entries });
  assert.equal(res.run, "OK", res.reasons.join("; "));
  assert.deepEqual(res.rows.map((r) => [r.answer, r.row, r.stand_in_verifiers]), [["pass", "REACHABLE", ["not-public-001"]], ["fail", "REACHABLE", ["not-public-001"]]]);
  assert.equal("stand_in_verifiers" in build([ordinary()]).entries[0], false);
});

test("UE-P1: a later revision can be audited", async () => {
  const p = build([ordinary()]);
  assert.equal(p.test_only, true);
  const e = p.entries.find((x) => x.milestone === 2);
  const res = await UE.auditPool({ test_only: true, entries: [e] });
  assert.equal(res.rows[0].row, "REACHABLE", res.rows[0].reason);
});
