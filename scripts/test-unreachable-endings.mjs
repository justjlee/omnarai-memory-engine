// Tests for the "Unreachable endings" milestone-1 auditor (Round 51 item 2B, Omnarai (Grok Bot), xAI;
// curator-prompted; initiated by xz). $0, offline, in-memory store only.
//
//   node --test scripts/test-unreachable-endings.mjs
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-unreachable-endings.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// The in-memory Blob hook must be installed before the engine modules load.
await import("./lib/register-mem-blob.mjs");
const UE = await import("./unreachable-endings.mjs");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "research/open-work/unreachable-endings");
const POOL = path.join(ROOT, UE.CONTROLS_POOL);
const pool = () => UE.readStrictJSON(POOL, "controls pool");
const SCRIPT = path.join(ROOT, "scripts/unreachable-endings.mjs");
const run = (args) => spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", SCRIPT, ...args], { cwd: ROOT, encoding: "utf8" });
const tmp = (name, text) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "ue-")); const f = path.join(d, name); fs.writeFileSync(f, text); return f; };

let audit = null;
const audited = async () => (audit ||= await UE.auditPool(pool()));
const rowOf = (res, id) => res.rows.find((r) => r.control_id === id);

test("the controls pool is TEST-ONLY and holds the six controls", () => {
  const p = pool();
  assert.equal(p.test_only, true);
  assert.deepEqual(p.entries.map((e) => e.control_id), ["C1-host-loss-m2-fail", "C2-live-state-m2-fail", "C3-synthetic-curator-act-only", "C4-malformed-block", "C5-synthetic-fail-beside-a-pass", "C6-synthetic-two-fails"]);
});

test("the copied real blocks hash to the sha256 recorded in the pool", () => {
  const p = pool();
  const f = (n) => UE.sha256(fs.readFileSync(path.join(DIR, "fixtures", n)));
  assert.equal(f("host-loss.milestones-requirements.served.json"), p.real_blocks.host_loss.served_requirements_sha256);
  assert.equal(f("live-state.milestones-requirements.served.json"), p.real_blocks.live_state.served_requirements_sha256);
  assert.equal(f("host-loss.completion-requires.registered.json"), p.real_blocks.host_loss.registered_requires_sha256);
  assert.equal(f("live-state.completion-requires.registered.json"), p.real_blocks.live_state.registered_requires_sha256);
  // the registered blocks in the pool are the copied registered files, milestone by milestone
  const hl = UE.readStrictJSON(path.join(DIR, "fixtures/host-loss.completion-requires.registered.json"));
  const ls = UE.readStrictJSON(path.join(DIR, "fixtures/live-state.completion-requires.registered.json"));
  assert.deepEqual(p.entries[0].completion.milestones, hl.map((m) => ({ requires: m.requires })));
  assert.deepEqual(p.entries[1].completion.milestones, ls.map((m) => ({ requires: m.requires })));
  // and the served copies agree with them on kinds, order and counts
  for (const [served, reg] of [["host-loss.milestones-requirements.served.json", hl], ["live-state.milestones-requirements.served.json", ls]]) {
    const s = UE.readStrictJSON(path.join(DIR, "fixtures", served));
    assert.deepEqual(s.map((m) => m.requirements.map((q) => q.kind)), reg.map((m) => m.requires.map((q) => q.kind)));
    s.forEach((m, i) => m.requirements.forEach((q, j) => {
      const r = reg[i].requires[j];
      if (q.kind === "accepted_by_reviewers") assert.equal(q.need, r.reviews_required);
      if (q.kind === "answered_by_run") assert.equal(q.reviews_needed, r.reviews_required);
      if (q.kind === "curator_act") assert.equal(q.act, r.act);
    }));
  }
});

test("control 1: host loss M2 FAIL = UNREACHABLE with one claim, REACHABLE with a second claim", async () => {
  const r = rowOf(await audited(), "C1-host-loss-m2-fail");
  assert.equal(r.row, "REACHABLE-ONLY-WITH-SECOND-CLAIM");
  assert.equal(r.one_claim.orders_reaching, 0);
  assert.ok(r.one_claim.orders_built > 0);
  assert.ok(r.second_claim.orders_reaching > 0);
});

test("control 2: live-state M2 FAIL = REACHABLE, by a review recorded before the fail receipt", async () => {
  const r = rowOf(await audited(), "C2-live-state-m2-fail");
  assert.equal(r.row, "REACHABLE");
  assert.ok(r.one_claim.orders_reaching > 0);
  const o = r.order;
  assert.ok(o.indexOf("review 1 on A") < o.indexOf("receipt fail on A"), JSON.stringify(o));
});

test("control 3: synthetic block with only curator_act = REACHABLE", async () => {
  const r = rowOf(await audited(), "C3-synthetic-curator-act-only");
  assert.equal(r.row, "REACHABLE");
});

test("control 4: malformed block = INCONCLUSIVE, and the run is INCONCLUSIVE", async () => {
  const res = await audited();
  const r = rowOf(res, "C4-malformed-block");
  assert.equal(r.row, "INCONCLUSIVE");
  assert.match(r.reason, /block does not load/);
  assert.equal(res.run, "INCONCLUSIVE");
});

test("control 5: a FAIL beside a passed test needs a second claim, and both receipts are built (UE-N4)", async () => {
  const r = rowOf(await audited(), "C5-synthetic-fail-beside-a-pass");
  assert.equal(r.row, "REACHABLE-ONLY-WITH-SECOND-CLAIM");
  assert.equal(r.one_claim.orders_reaching, 0);
  assert.ok(r.order.includes("receipt fail on A") && r.order.includes("receipt pass on B"));
});

test("control 6: two runs that both answer FAIL need one live claim per fail receipt (Buffy B-53-1)", async () => {
  const r = rowOf(await audited(), "C6-synthetic-two-fails");
  assert.equal(r.row, "REACHABLE-ONLY-WITH-SECOND-CLAIM");
  assert.equal(r.layout, "one live claim per fail receipt");
  assert.equal(r.one_claim.orders_reaching + r.second_claim.orders_reaching, 0, "the first two layouts still never meet it");
  assert.ok(r.order.includes("receipt fail on A") && r.order.includes("receipt fail on B"));
});

const twoFails = (extra, reviews = 0) => {
  const e = structuredClone(pool().entries.find((x) => x.control_id === "C6-synthetic-two-fails"));
  const reqs = e.completion.milestones[0].requires;
  for (const r of reqs) r.reviews_required = reviews;
  reqs.push(...extra);
  return e;
};

test("B-53-1: Buffy's own pair, two fails with one review each, is reachable, each review before its fail receipt", async () => {
  const r = (await UE.auditPool({ test_only: true, entries: [twoFails([], 1)] })).rows[0];
  assert.equal(r.row, "REACHABLE-ONLY-WITH-SECOND-CLAIM", r.reason);
  const o = r.order;
  assert.ok(o.indexOf("review 1 on A") < o.indexOf("receipt fail on A") && o.indexOf("review 2 on B") < o.indexOf("receipt fail on B"), JSON.stringify(o));
});

test("B-53-1: accepting reviews beside two fails go on a third claim that no fail receipt sits on", async () => {
  const r = (await UE.auditPool({ test_only: true, entries: [twoFails([{ kind: "accepted_by_reviewers", reviews_required: 1 }])] })).rows[0];
  assert.equal(r.row, "REACHABLE-ONLY-WITH-SECOND-CLAIM", r.reason);
  assert.ok(r.order.includes("bind C") && r.order.includes("review 1 on C"));
});

test("the third layout is built only for pairs with two or more fail receipts", async () => {
  for (const r of (await audited()).rows) assert.equal("claim_per_fail" in r, r.control_id === "C6-synthetic-two-fails", r.control_id);
});

test("mutation: dropping the third layout's orders makes control 6 UNREACHABLE, so C6 depends on it", async () => {
  const r = rowOf(await UE.auditPool(pool(), { dropOrders: (_, layout) => layout === "per-fail" }), "C6-synthetic-two-fails");
  assert.equal(r.row, "UNREACHABLE");
});

test("a problem at revision 3 is audited, its earlier revisions registered first", async () => {
  const e = { ...structuredClone(pool().entries.find((x) => x.control_id === "C3-synthetic-curator-act-only")), revision: 3 };
  const r = (await UE.auditPool({ test_only: true, entries: [e] })).rows[0];
  assert.equal(r.row, "REACHABLE", r.reason);
});

test("N-53-1: a named run governs the answers; a tested_result beside it is a step", () => {
  const run = (answers) => ({ kind: "answered_by_run", verifier_id: "ue-run-one", answers });
  const tested = { kind: "tested_result", reviews_required: 1 };
  assert.deepEqual(UE.answersOf([run(["fail"]), tested]), ["fail"]);
  assert.deepEqual(UE.answersOf([tested, run(["fail"])]), ["fail"]);
  assert.deepEqual(UE.answersOf([tested]), ["pass"]);
});

test("N-53-2: a pair that needs more than five reviewer families is INCONCLUSIVE, never a reused family", async () => {
  const e = structuredClone(pool().entries.find((x) => x.control_id === "C6-synthetic-two-fails"));
  Object.assign(e, { answer: "pass", completion: { milestones: [{ requires: [{ kind: "answered_by_run", verifier_id: "ue-run-one", answers: ["pass"], reviews_required: 1 }, { kind: "accepted_by_reviewers", reviews_required: 5 }] }] } });
  const r = (await UE.auditPool({ test_only: true, entries: [e] }, { maxSteps: 99 })).rows[0];
  assert.equal(r.row, "INCONCLUSIVE");
  assert.match(r.reason, /too many reviewer families \(6 needed, 5 named\)/);
});

test("T1: a problem with no completion block is audited with the engine's own default block, and marked", async () => {
  const verifiers = pool().entries[0].verifiers;
  const res = await UE.auditPool({ test_only: true, entries: [{ control_id: "default", problem_id: "OMN-WORK-0000000000006-defa0170", revision: 1, milestone: 1, answer: "pass", completion: null, criteria_count: 2, verifiers }] });
  assert.equal(res.run, "OK");
  assert.equal(res.rows[0].row, "REACHABLE");
  assert.equal(res.rows[0].default_block, true);
  const none = await UE.auditPool({ test_only: true, entries: [{ control_id: "no-count", problem_id: "OMN-WORK-0000000000006-defa0170", revision: 1, milestone: 0, answer: "pass", completion: null, verifiers }] });
  assert.equal(none.rows[0].row, "INCONCLUSIVE");
});

test("T3: a step refused for a reason other than its place in the order is INCONCLUSIVE, with the reason", async () => {
  const e = structuredClone(pool().entries[0]);
  Object.assign(e.verifiers[0], { kind: "model-judge", lineage_id: "anthropic-claude" }); // the auditor's author family
  const res = await UE.auditPool({ test_only: true, entries: [e] });
  assert.equal(res.rows[0].row, "INCONCLUSIVE");
  assert.match(res.rows[0].reason, /^refused_step: .*verifier-not-independent-of-author$/);
});

test("T4: reviews and curator acts beside a run are steps, not separate answers", () => {
  const p = pool();
  assert.deepEqual(UE.answersOf(p.entries[0].completion.milestones[1].requires), ["pass", "fail"]);
  assert.deepEqual(UE.answersOf(p.entries[0].completion.milestones[0].requires), ["accept"]);
  assert.deepEqual(UE.answersOf(p.entries[2].completion.milestones[0].requires), ["act"]);
});

// No loadable block is known that the pinned engine can never meet with enough live claims (Buffy, round 53 12A), so no
// control prints UNREACHABLE. The two mutation tests that remove the reaching orders show the instrument still can.
test("the controls print every row value except UNREACHABLE, which only the mutations print", async () => {
  assert.deepEqual([...new Set((await audited()).rows.map((r) => r.row))].sort(), ["INCONCLUSIVE", "REACHABLE", "REACHABLE-ONLY-WITH-SECOND-CLAIM"]);
});

test("mutation: dropping the one order that reaches live-state M2 FAIL is caught by control 2", async () => {
  const mutated = await UE.auditPool(pool(), { dropOrders: (names) => names.indexOf("review 1 on A") >= 0 && names.indexOf("review 1 on A") < names.indexOf("receipt fail on A") });
  const r = rowOf(mutated, "C2-live-state-m2-fail");
  assert.notEqual(r.row, "REACHABLE");
  assert.equal(r.row, "UNREACHABLE", "no reaching order left; a step refused by its place only fails that order (revision 3)");
});

test("mutation: dropping every second-claim order that reaches host loss M2 FAIL is caught by control 1", async () => {
  const mutated = await UE.auditPool(pool(), { dropOrders: (names, layout) => layout === "second" });
  const r = rowOf(mutated, "C1-host-loss-m2-fail");
  assert.notEqual(r.row, "REACHABLE-ONLY-WITH-SECOND-CLAIM");
});

test("an empty pool makes the run INCONCLUSIVE", async () => {
  const res = await UE.auditPool({ schema: "unreachable-endings-pool/1", test_only: true, entries: [] });
  assert.equal(res.run, "INCONCLUSIVE");
  assert.deepEqual(res.reasons, ["empty pool"]);
});

const WORK_EVENT_KEY = /^work\/events\//; // api/_work-store.js EVENTS_PREFIX

// Buffy B-12B-1 (round 52 12B): the store itself refuses the write of a work event. Until relay #41 this test used a bad
// verifier kind, which fails earlier (registerVerifier) as an exception and never reached record()'s refused_write path.
test("a refused write is INCONCLUSIVE for that pair, never UNREACHABLE", async () => {
  const mem = await import("./lib/mem-blob.mjs");
  const entry = pool().entries[2]; // C3: curator act only, REACHABLE when nothing is refused
  let armed = false;
  const res0 = await UE.auditPool({ test_only: true, entries: [entry] });
  assert.equal(res0.rows[0].row, "REACHABLE", "without the fault this pair is reachable");
  const fault = (k) => { if (!WORK_EVENT_KEY.test(k)) return false; armed = true; return true; };
  // The auditor calls __reset() before each order, which sets faults.put to null; the accessor keeps the fault armed.
  Object.defineProperty(mem.__faults, "put", { configurable: true, enumerable: true, get: () => fault, set: () => {} });
  let res;
  try { res = await UE.auditPool({ test_only: true, entries: [entry] }); }
  finally { Object.defineProperty(mem.__faults, "put", { configurable: true, enumerable: true, writable: true, value: null }); }
  assert.ok(armed, "the fault hit the work-event path");
  assert.equal(res.rows[0].row, "INCONCLUSIVE");
  assert.match(res.rows[0].reason, /^refused_write:/);
  assert.equal(res.run, "INCONCLUSIVE");
});

test("a verifier record the store cannot validate is an exception: INCONCLUSIVE, never UNREACHABLE", async () => {
  const bad = structuredClone(pool().entries[2]);
  bad.control_id = "bad-verifier-kind";
  bad.note = undefined;
  bad.problem_id = "OMN-WORK-0000000000003-0badf00d";
  bad.completion = { milestones: [{ requires: [{ kind: "answered_by_run", verifier_id: "ue-bad-verifier", answers: ["fail"] }] }] };
  bad.answer = "fail";
  bad.verifiers = [{ id: "ue-bad-verifier", kind: "no-such-kind", method: { name: "x", version: "1" } }];
  const res = await UE.auditPool({ test_only: true, entries: [bad] });
  assert.equal(res.rows[0].row, "INCONCLUSIVE");
  assert.match(res.rows[0].reason, /^error:/);
  assert.equal(res.run, "INCONCLUSIVE");
});

test("a timeout is INCONCLUSIVE for that pair, never UNREACHABLE", async () => {
  const p = pool();
  const res = await UE.auditPool({ test_only: true, entries: [p.entries[1]] }, { timeoutMs: 0 });
  assert.equal(res.rows[0].row, "INCONCLUSIVE");
  assert.match(res.rows[0].reason, /timeout/);
});

test("every Section 5 value in values.json is null", () => {
  const v = UE.readStrictJSON(path.join(DIR, "values.json"), "values");
  assert.deepEqual(Object.keys(v.values).sort(), [...UE.SECTION5_VALUES].sort());
  for (const k of UE.SECTION5_VALUES) assert.equal(v.values[k], null, k);
  const cv = UE.checkValues(v);
  assert.equal(cv.ok, false);
  assert.equal(cv.problems.length, UE.SECTION5_VALUES.length);
});

test("check-values refuses while any value is null, and a missing value is refused too", () => {
  const r = run(["check-values"]);
  assert.equal(r.status, 2);
  const out = JSON.parse(r.stdout);
  assert.equal(out.values, "REFUSED");
  assert.equal(out.reasons.length, UE.SECTION5_VALUES.length);
  const v = UE.readStrictJSON(path.join(DIR, "values.json"));
  delete v.values.K;
  const r2 = run(["check-values", "--values", tmp("values.json", JSON.stringify(v))]);
  assert.equal(r2.status, 2);
  assert.ok(JSON.parse(r2.stdout).reasons.includes("K: missing"));
});

test("the real audit refuses while values are null", () => {
  const r = run(["audit", "--pool", POOL, "--allow-test-only"]);
  assert.equal(r.status, 2);
  assert.equal(JSON.parse(r.stdout).run, "REFUSED");
});

test("the verdict applies K and the second-claim value, and an INCONCLUSIVE run has none", () => {
  const rows = (...x) => ({ run: "OK", rows: x.map((row) => ({ row })) });
  const S = "REACHABLE-ONLY-WITH-SECOND-CLAIM", v = { K: 1, solved_and_retired_counted: true, second_claim_counted_as_unreachable: true };
  assert.equal(UE.verdictOf(rows("REACHABLE"), v).verdict, "PASS");
  assert.equal(UE.verdictOf(rows("REACHABLE", S), v).verdict, "PASS", "exactly K");
  assert.equal(UE.verdictOf(rows(S, S), v).verdict, "FAIL");
  assert.equal(UE.verdictOf(rows(S, "UNREACHABLE"), v).counted_unreachable, 2);
  assert.equal(UE.verdictOf(rows(S, S), { ...v, second_claim_counted_as_unreachable: false }).verdict, "PASS");
  assert.equal(UE.verdictOf({ run: "INCONCLUSIVE", rows: [] }, v).verdict, "INCONCLUSIVE");
  assert.equal(UE.verdictOf(rows("REACHABLE"), { ...v, solved_and_retired_counted: false }).verdict, "INCONCLUSIVE");
});

test("audit prints the verdict with the pool's and the values' sha256 (TEST-ONLY pool)", () => {
  const p = pool(), v = UE.readStrictJSON(path.join(DIR, "values.json"));
  p.entries = p.entries.filter((e) => /^C[23]-/.test(e.control_id));
  Object.assign(v.values, { cutoff_date: "TEST", K: 1, solved_and_retired_counted: true, second_claim_counted_as_unreachable: true, m1_outside_review_count: 1, m2_outside_review_count: 1, m3_disposition_date: "TEST", review_cutoffs: "TEST", owners: "TEST" });
  const pt = JSON.stringify(p), vt = JSON.stringify(v);
  const r = run(["audit", "--pool", tmp("two.TEST-ONLY.json", pt), "--values", tmp("values.json", vt), "--allow-test-only"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = JSON.parse(r.stdout);
  assert.deepEqual([out.verdict, out.counted_unreachable, out.pairs, out.run], ["PASS", 0, 2, "OK"]);
  assert.deepEqual([out.pool_sha256, out.values_sha256], [UE.sha256(pt), UE.sha256(vt)]);
});

test("V4: a TEST-ONLY pool is refused on the real path even when every value is set", () => {
  const v = UE.readStrictJSON(path.join(DIR, "values.json"));
  for (const k of UE.SECTION5_VALUES) v.values[k] = k === "K" ? 0 : k.includes("counted") ? true : k.includes("count") ? 1 : "TEST";
  const r = run(["audit", "--pool", POOL, "--values", tmp("values.json", JSON.stringify(v))]);
  assert.equal(r.status, 2);
  assert.match(JSON.parse(r.stdout).reasons[0], /TEST-ONLY/);
});

test("V8: duplicate keys are refused", () => {
  assert.throws(() => UE.strictParse('{"a":1,"a":2}'), /duplicate key/);
  assert.throws(() => UE.strictParse('{"a":1} x'), /trailing/);
  const r = run(["check-values", "--values", tmp("values.json", '{"values":{"K":null,"K":1}}')]);
  assert.equal(r.status, 2);
  assert.match(r.stdout, /duplicate key/);
});

test("rehearse is byte-identical across two runs and passes", () => {
  const a = run(["rehearse"]);
  const b = run(["rehearse"]);
  assert.equal(a.status, 0, a.stdout + a.stderr);
  assert.equal(a.stdout, b.stdout);
  const out = JSON.parse(a.stdout);
  assert.equal(out.rehearsal, "PASS");
  assert.ok(out.controls.every((c) => c.match));
  assert.doesNotMatch(a.stdout, /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
});
