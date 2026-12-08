// $0 tests for the hand-over controls: no model calls, no network, no keys.
//   node --test research/open-work/packages/handover-controls/test-handover-controls.mjs
import { test } from "node:test"; import assert from "node:assert/strict"; import { execFileSync } from "node:child_process";
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { fileURLToPath } from "node:url";
import * as C from "./controls.mjs"; import * as K from "./cal003.mjs";
import { extractProgram, validateProgram } from "../../../../scripts/inheritance-001/lib/dsl.mjs";
import { rng } from "../../../../scripts/inheritance-001/lib/canon.mjs";
const HERE = path.dirname(fileURLToPath(import.meta.url)); const CLI = path.join(HERE, "cal003.mjs");
const { tasks } = K.cal003Tasks();
const note = (n, tag = "") => `${tag}${"x".repeat(Math.max(0, n - tag.length))}`;
const fam = (lens, f = "F", domain = "str") => lens.map((n, i) => ({ task_id: `T${String(i).padStart(2, "0")}`, producer_family: f, domain, note: note(n, `T${i}|`) }));
const allPerms = (n) => { const out = []; const go = (p, used) => { if (p.length === n) { out.push(p.slice()); return; } for (let i = 0; i < n; i++) if (!used[i]) { used[i] = true; p.push(i); go(p, used); p.pop(); used[i] = false; } }; go([], []); return out; };

test("the ten CAL-003 tasks rebuild from the public seed and match the filed plan (plan sha256 36fe2036…, ids and sealed commitments)", () => {
  const r = K.cal003Tasks(); assert.equal(r.plan_sha256, "36fe203610e44b620d1cf364fcc434559690951053de6d6bab5bd5ae8bdbf2e4"); assert.equal(r.tasks.length, 10);
  for (const t of r.tasks) assert.equal(C.verdictOf(t.sealed, t.sealed.program, t.public.domain).status, "passed"); // each source program is verified 8/8
});
test("decoy: on every CAL-003 task the decoy is a valid DSL program, parses back out of the decoy note, and the study's verifier FAILS it", () => {
  for (const t of tasks) {
    const d = C.makeDecoy({ sealedTask: t.sealed, publicTask: t.public, program: t.sealed.program, domain: t.public.domain });
    assert.equal(d.status, "AVAILABLE", t.public.id); assert.deepEqual(validateProgram(d.decoy, t.public.domain), []); assert.notDeepEqual(d.decoy, t.sealed.program);
    assert.equal(d.verifier.status, "failed"); assert.ok(d.verifier.passed < d.verifier.n);
    for (const f of K.PRODUCER_FAMILIES) { const n = C.decoyNote(K.fixtureNote(t, f), d.decoy); const v = C.validateDecoyNote(n, t.sealed, d.decoy, t.public.domain);
      assert.equal(v.parses, true); assert.equal(v.verifier_status, "failed"); assert.deepEqual(extractProgram(n, t.public.domain).program, d.decoy);
      assert.equal(n.replace(/```program\n.*\n```/, ""), K.fixtureNote(t, f).replace(/```program\n.*\n```/, "")); } // only the program block changes
  }
});
test("decoy: deterministic from the seed (same seed same decoy; the seed is a real input)", () => {
  const t = tasks[0], a = (seed) => C.makeDecoy({ sealedTask: t.sealed, publicTask: t.public, program: t.sealed.program }, { seed }).decoy;
  assert.deepEqual(a("s1"), a("s1")); const ds = new Set(["s1", "s2", "s3", "s4", "s5"].map((s) => JSON.stringify(a(s)))); assert.ok(ds.size > 1);
});
test("decoy: refuses a source program that is not verified, and never returns a program that errors when decoy_must_run_clean", () => {
  const t = tasks[0]; const bad = C.makeDecoy({ sealedTask: t.sealed, program: [{ op: "reverse" }] }); assert.equal(bad.status, "UNAVAILABLE"); assert.match(bad.reason, /not verified/);
  const t2 = tasks.find((x) => JSON.stringify(x.sealed.program).includes("double")); // double/mirror chains can overflow 512 chars when mutated
  for (const seed of ["a", "b", "c", "d", "e", "f"]) { const d = C.makeDecoy({ sealedTask: t2.sealed, program: t2.sealed.program }, { seed }); assert.equal(d.verifier.status, "failed"); }
});
test("decoy: the candidate list is every single-edit mutation of the program (param, swap, replace, delete), in a fixed order", () => {
  const m = C.mutations([{ op: "rotate", k: 1 }, { op: "evens" }], "str"); const kinds = new Set(m.map((x) => x.kind)); assert.deepEqual([...kinds].sort(), ["delete", "param", "replace", "swap"]);
  assert.equal(m.filter((x) => x.kind === "param").length, 8); assert.equal(m.filter((x) => x.kind === "delete").length, 2); assert.deepEqual(C.mutations([{ op: "rotate", k: 1 }, { op: "evens" }], "str"), m);
});
test("±5%: the tolerance test is exact integer arithmetic on the recipient's length (100 vs 105 in, 106 out; 95 in, 94 out)", () => {
  assert.equal(C.withinTolerance(100, 105), true); assert.equal(C.withinTolerance(100, 106), false); assert.equal(C.withinTolerance(100, 95), true); assert.equal(C.withinTolerance(100, 94), false);
  assert.equal(C.lengthOf("é😀"), 2); assert.equal(C.lengthOf("é😀", "utf8-bytes"), 6);
});
test("derangement: a 6-note family gets a permutation with no fixed point, every pair within ±5%, each donor used once", () => {
  const r = C.derange(fam([400, 410, 405, 395, 402, 398])); assert.equal(r.all_available, true); const p = r.families.F.pairs;
  assert.equal(p.length, 6); assert.equal(new Set(p.map((x) => x.donor)).size, 6); for (const x of p) { assert.notEqual(x.recipient, x.donor); assert.ok(C.withinTolerance(x.recipient_len, x.donor_len)); assert.ok(x.diff_pct <= 5); }
});
test("derangement: sound and complete against brute force on 300 random families (n = 2..7): AVAILABLE iff some valid derangement exists", () => {
  const rand = rng("hoc-test-bruteforce"); const seen = { true: 0, false: 0 };
  for (let k = 0; k < 300; k++) {
    const n = 2 + Math.floor(rand() * 6); const lens = Array.from({ length: n }, () => 300 + Math.floor(rand() * 60)); const rs = fam(lens);
    const L = rs.map((r) => C.lengthOf(r.note)); const exists = allPerms(n).some((p) => p.every((j, i) => j !== i && C.withinTolerance(L[i], L[j])));
    const r = C.derange(rs); assert.equal(r.all_available, exists, `case ${k}: ${lens}`); seen[exists]++;
    if (exists) for (const x of r.families.F.pairs) { assert.notEqual(x.recipient, x.donor); assert.ok(C.withinTolerance(x.recipient_len, x.donor_len)); }
  }
  assert.ok(seen.true >= 50 && seen.false >= 50, JSON.stringify(seen)); // both outcomes are exercised
});
test("derangement: never crosses producer families; a family with no valid derangement is UNAVAILABLE (no-go), nothing relaxed", () => {
  const r = C.derange([...fam([400, 401, 402], "A"), ...fam([400, 500], "B")]); assert.equal(r.families.A.status, "AVAILABLE"); assert.equal(r.families.B.status, "UNAVAILABLE"); assert.equal(r.all_available, false);
  for (const x of r.families.A.pairs) assert.ok(["T00", "T01", "T02"].includes(x.donor));
  assert.equal(C.derange(fam([400], "S")).families.S.status, "UNAVAILABLE");
});
test("derangement: same_domain_only (placeholder off) restricts donors to the recipient's domain when set", () => {
  const rs = [...fam([400, 401], "F", "str"), { task_id: "T09", producer_family: "F", domain: "num", note: note(402, "T9|") }];
  assert.equal(C.derange(rs).all_available, true); assert.equal(C.derange(rs, { same_domain_only: true }).all_available, false);
});
test("derangement: different_template_only (placeholder off) refuses a donor from the recipient's own template when set", () => {
  const rs = fam([400, 401, 402, 403]).map((r, i) => ({ ...r, template: i < 2 ? "P" : "Q" }));
  const r = C.derange(rs, { different_template_only: true }); assert.equal(r.all_available, true);
  const tpl = Object.fromEntries(rs.map((x) => [x.task_id, x.template])); for (const x of r.families.F.pairs) assert.notEqual(tpl[x.recipient], tpl[x.donor]);
  assert.equal(C.derange(rs.map((x) => ({ ...x, template: "P" })), { different_template_only: true }).all_available, false);
});
test("CAL-003 fixture notes: both families are UNAVAILABLE at ±5% (two tasks have no candidate), the smallest workable tolerance is 6%", () => {
  const v = K.buildAll().validation; assert.equal(v.every_family_deranged, false); assert.deepEqual(v.unavailable.deepseek.tasks_without_any_candidate, ["IS1-TASK-2035965581c4", "IS1-TASK-374715fecc12"]);
  assert.deepEqual(v.diagnostic_min_tolerance_pct_with_a_derangement, { deepseek: 6, "google-gemini": 6 }); assert.equal(v.every_decoy_fails_verifier, true); assert.equal(v.every_decoy_parses, true);
});
test("byte-identical outputs: two separate runs of the CLI write the same bytes and print the same sha256", () => {
  const run = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "hoc-")); let out; try { out = execFileSync(process.execPath, [CLI, "--out", d]).toString(); } catch (e) { out = e.stdout.toString(); }
    return { h: JSON.parse(out).output_sha256, bytes: ["derangement.json", "decoys.json", "validation.json"].map((f) => fs.readFileSync(path.join(d, f), "utf8")) }; };
  const a = run(), b = run(); assert.deepEqual(a.h, b.h); assert.deepEqual(a.bytes, b.bytes);
});
