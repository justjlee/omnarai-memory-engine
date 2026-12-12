// Tests for the relay audit's fault planter 0.2 (round 25, answering risk 1 of instrument check #260): the new
// single-fault kinds, the registered cap on table-value faults, the rule-agreeing witness and the counts by kind (E6).
// DRAFT, not registered. Run: node --test scripts/test-relay-audit-planter.mjs
// The fixture scripts/fixtures/relay-audit/planter-kinds is TEST ONLY and NOT FOR SCORING.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findFaultSites, planFaults, applyFaults, buildKey, faultLines, canonical, FAULT_KINDS, PLANTER_VERSION } from "./lib/relay-audit-core.mjs";
import { plantModule, faultCensus, evaluate, ORACLE_WITNESS_RULE } from "./lib/relay-audit-run.mjs";

const DIR = new URL("./fixtures/relay-audit/planter-kinds/", import.meta.url);
const source = readFileSync(new URL("module.mjs", DIR), "utf8");
const manifest = JSON.parse(readFileSync(new URL("manifest.json", DIR), "utf8"));
const BASE = { module_id: manifest.module_id, source, entry: manifest.entry, schema: manifest.input_schema, seed: "planter-test-1", sampleSize: 300, timeoutMs: 5000, test_only: true };
const NEW_KINDS = ["mul-div", "equality", "negation", "rounding", "step-order", "table-constant"];
// The fixture's own rule, read from its SPEC.md and written without looking at module.mjs's arithmetic (TEST ONLY).
const SPEC_ORACLE = (i) => {
  const rate = i.premium ? 25 : 10;
  let fee = Math.floor((2 * i.amount * rate + 100) / 200);           // nearest, halves up
  if (i.code === 3) fee += 7;
  if (i.code !== 5) fee += 1;
  if (!i.member) fee += 5;
  let total = Math.max(i.amount - fee, 0);
  if (total > 500) total -= 2;
  return { total, fee };
};
const census = faultCensus({ ...BASE, maxExposureRate: 1, tableShares: [0, 1 / 3, 1] });

// ---------------------------------------------------------------- the new kinds
test("K1 each new kind is found where it should be, with the right replacement", () => {
  const sites = findFaultSites(source);
  const one = (op, original, replacement) => assert.ok(sites.some((s) => s.operator === op && s.original === original && s.replacement === replacement), `${op} ${original} -> ${replacement}`);
  one("mul-div", "/", "*");
  one("equality", "===", "!==");
  one("equality", "!==", "===");
  one("negation", "!", "");
  one("rounding", "round", "ceil");
  one("rounding", "round", "floor");
  one("table-constant", "25", "26");
  one("table-constant", "500", "501");
  // a constant outside a data table is not a table value; an array index is never a site
  assert.ok(sites.some((s) => s.operator === "constant" && s.original === "100" && s.line === 9));
  assert.ok(!sites.some((s) => s.line === 15 && s.original === "1"));
  // two adjacent steps: total = total - fee; and total = Math.max(total, 0); swapped, spanning lines 13-14
  const swap = sites.find((s) => s.operator === "step-order" && s.line === 13);
  assert.equal(swap.end_line, 14);
  assert.equal(swap.replacement, "total = Math.max(total, 0);\n  total = total - fee;");
  // declarations are never moved
  assert.ok(!sites.some((s) => s.operator === "step-order" && /^(let|const)\b/.test(s.original)));
  for (const k of new Set(sites.map((s) => s.operator))) assert.ok(FAULT_KINDS.includes(k), k);
});

test("K2 each new kind is exposed on the fixture by real execution (counts by kind, E6)", () => {
  for (const k of NEW_KINDS) assert.ok(census.by_kind[k].usable >= 1, `${k}: ${JSON.stringify(census.by_kind[k])}`);
  // and each exposure is real: the single-fault version differs from the reference on the sample
  const inputs = [{ amount: 41, premium: false, code: 3, member: false }, { amount: 2, premium: false, code: 0, member: true }, { amount: 900, premium: true, code: 5, member: true }];
  const ref = evaluate({ source, entry: "calc", inputs, timeoutMs: 5000 });
  for (const k of NEW_KINDS) {
    const exposedSomewhere = findFaultSites(source).filter((s) => s.operator === k).some((s) => {
      const out = evaluate({ source: applyFaults(source, [s]), entry: "calc", inputs, timeoutMs: 5000 });
      return out.some((x, j) => x !== ref[j]);
    });
    assert.ok(exposedSomewhere, k);
  }
});

test("K3 the census adds up and is the same twice", () => {
  const t = census.totals;
  assert.equal(t.sites, findFaultSites(source).length);
  assert.equal(t.sites, t.breaks + t.never_exposed + t.too_easy + t.usable);
  for (const k of FAULT_KINDS) { const c = census.by_kind[k]; assert.equal(c.sites, c.breaks + c.never_exposed + c.too_easy + c.usable, k); }
  assert.deepEqual(faultCensus({ ...BASE, maxExposureRate: 1, tableShares: [0, 1 / 3, 1] }), census);
});

// ---------------------------------------------------------------- the table-value cap
test("C1 maxTableShare is required, with no default", () => {
  const { maxTableShare, ...noShare } = { ...BASE, K: 3, maxExposureRate: 1, maxTableShare: 1 };
  assert.throws(() => plantModule(noShare), /maxTableShare is required/);
  for (const bad of [-0.1, 1.5, "1/3", NaN]) assert.throws(() => plantModule({ ...noShare, maxTableShare: bad }), /maxTableShare is required/, String(bad));
  assert.throws(() => planFaults({ source, seed: "s", K: 1, maxExposureRate: 1, exposure: () => ({ exposed: 1, sampled: 2, witness: {} }) }), /maxTableShare is required/);
});

test("C2 the cap refuses a K that needs more table-value faults than it allows", () => {
  const without = census.max_K_by_table_share["0"], open = census.max_K_by_table_share["1"];
  assert.ok(open > without, `fixture must need table faults to reach its top K (${without} vs ${open})`);
  let err;
  try { plantModule({ ...BASE, K: open, maxExposureRate: 1, maxTableShare: 0 }); } catch (e) { err = e; }
  assert.ok(err, "share 0 must refuse");
  assert.match(err.message, /only \d+ usable faults found, \d+ needed/);
  assert.match(err.message, /table-value faults capped at 0 of K \d+/);
  assert.ok(err.capped >= 1);
  assert.equal(err.kept["table-constant"] ?? 0, 0);
  // below the cap-free top, the same module plants; with no cap the table faults may be used
  const ok = plantModule({ ...BASE, K: without, maxExposureRate: 1, maxTableShare: 0 });
  assert.equal(ok.key.faults.length, without);
  assert.ok(ok.key.faults.every((f) => f.operator !== "table-constant"));
});

test("C3 the cap is floor(share × K) and is never passed, whatever the exposure says", () => {
  // synthetic exposure: everything is usable, so only the cap and the one-per-line rule bind
  const table = "const T = {\n" + [1, 2, 3, 4, 5, 6].map((v, j) => `  k${j}: ${v},`).join("\n") + "\n};\n";
  const body = [1, 2, 3, 4, 5, 6].map((v) => `  x = x * ${v + 1};`).join("\n");
  const src = `${table}export function calc(i) {\n  let x = i.v;\n${body}\n  return { x };\n}\n`;
  // swaps of two steps are switched off here so the line count is plain: 6 table lines, 6 multiplying lines
  const all = (s) => (s.operator === "step-order" ? { exposed: 0, sampled: 10 } : { exposed: 1, sampled: 10, witness: { v: 1 } });
  for (const [share, K, cap] of [[1 / 3, 6, 2], [0.5, 6, 3], [0.25, 6, 1], [1 / 3, 9, 3], [0, 6, 0]]) {
    for (let n = 1; n <= 5; n++) {
      const { faults } = planFaults({ source: src, seed: `cap-${share}-${K}-${n}`, K, maxExposureRate: 1, maxTableShare: share, exposure: all });
      const tab = faults.filter((f) => f.operator === "table-constant").length;
      assert.ok(tab <= cap, `share ${share}, K ${K}: ${tab} table faults, cap ${cap}`);
    }
  }
  // K 12 needs all 6 table lines: share 1/2 allows 6, share 1/3 allows 4 and is refused
  assert.doesNotThrow(() => { for (let n = 1; n <= 3; n++) planFaults({ source: src, seed: `cap-full-${n}`, K: 12, maxExposureRate: 1, maxTableShare: 0.5, exposure: all }); });
  assert.throws(() => planFaults({ source: src, seed: "cap-short", K: 12, maxExposureRate: 1, maxTableShare: 1 / 3, exposure: all }), /only 10 usable faults found, 12 needed.*table-value faults capped at 4 of K 12/);
});

// ---------------------------------------------------------------- the rule-agreeing witness
test("W1 with an oracle, every witness is an input where the rule reading and the reference agree", () => {
  const p = plantModule({ ...BASE, K: 5, maxExposureRate: 1, maxTableShare: 1 / 3, oracle: SPEC_ORACLE });
  assert.equal(p.key.witness_rule, ORACLE_WITNESS_RULE);
  assert.equal(p.key.planter, PLANTER_VERSION);
  assert.equal(p.key.max_table_share, 1 / 3);
  assert.ok(p.oracle_agreement.agreeing >= 1);
  for (const f of p.key.faults) {
    const [r] = evaluate({ source, entry: "calc", inputs: [f.witness], timeoutMs: 5000 });
    assert.equal(canonical(SPEC_ORACLE(f.witness)), r, f.id);
    const [d] = evaluate({ source: applyFaults(source, [f]), entry: "calc", inputs: [f.witness], timeoutMs: 5000 });
    assert.notEqual(d, r, `${f.id} witness exposes it`);
    assert.ok(Number.isInteger(f.agreeing) && f.agreeing >= 1 && f.agreeing <= f.exposed);
  }
});

test("W2 an oracle that disagrees on some inputs moves the witness to an agreeing one; one that never agrees plants nothing", () => {
  // rule reading that rounds halves down (disagrees with the reference wherever amount × rate ends in 50)
  const halvesDown = (i) => { const o = SPEC_ORACLE(i); const raw = i.amount * (i.premium ? 25 : 10); if (raw % 100 === 50) { o.fee -= 1; o.total = Math.max(i.amount - o.fee, 0); if (o.total > 500) o.total -= 2; } return o; };
  const p = plantModule({ ...BASE, K: 4, maxExposureRate: 1, maxTableShare: 1, oracle: halvesDown });
  assert.ok(p.oracle_agreement.agreeing < p.oracle_agreement.sampled, "the oracle must disagree somewhere for this test to mean anything");
  for (const f of p.key.faults) { const [r] = evaluate({ source, entry: "calc", inputs: [f.witness], timeoutMs: 5000 }); assert.equal(canonical(halvesDown(f.witness)), r, f.id); }
  assert.throws(() => plantModule({ ...BASE, K: 1, maxExposureRate: 1, maxTableShare: 1, oracle: () => null }), /usable faults found/);
  const c = faultCensus({ ...BASE, maxExposureRate: 1, oracle: () => null });
  assert.equal(c.totals.usable_rule_agreeing, 0);
  assert.equal(c.oracle_agreeing_inputs, 0);
  assert.throws(() => plantModule({ ...BASE, K: 1, maxExposureRate: 1, maxTableShare: 1, oracle: "spec" }), /oracle, when given, must be a function/);
});

test("W3 without an oracle the witness rule is unchanged (first exposing input) and the key says no witness rule", () => {
  const p = plantModule({ ...BASE, K: 3, maxExposureRate: 1, maxTableShare: 1 });
  assert.equal(p.key.witness_rule, undefined);
  assert.equal(p.oracle_agreement, undefined);
});

// ---------------------------------------------------------------- spans and keys
test("S1 a swap of two steps occupies both lines: no other fault is planted on either", () => {
  const all = () => ({ exposed: 1, sampled: 10, witness: { amount: 1 } });
  for (let n = 1; n <= 12; n++) {
    const { faults } = planFaults({ source, seed: `span-${n}`, K: 6, maxExposureRate: 1, maxTableShare: 1, exposure: all });
    const lines = faults.flatMap(faultLines);
    assert.equal(lines.length, new Set(lines).size, `seed span-${n}: two faults share a line`);
    assert.doesNotThrow(() => applyFaults(source, faults));
  }
});

test("S2 the key carries the planter version, the share and each span's end line; it needs the share", () => {
  const all = () => ({ exposed: 1, sampled: 10, witness: { amount: 1 } });
  let faults;
  for (let n = 1; !faults; n++) { const r = planFaults({ source, seed: `key-${n}`, K: 5, maxExposureRate: 1, maxTableShare: 1, exposure: all }); if (r.faults.some((f) => f.operator === "step-order")) faults = r.faults; }
  const { key } = buildKey({ module_id: "planter-kinds", source, seed: "k", faults, test_only: true, max_table_share: 0.5 });
  assert.equal(key.schema, "omnarai-relay-audit-key/0.2");
  assert.equal(key.planter, PLANTER_VERSION);
  assert.equal(key.max_table_share, 0.5);
  const s = key.faults.find((f) => f.operator === "step-order");
  assert.equal(s.end_line, s.line + 1);
  assert.throws(() => buildKey({ module_id: "planter-kinds", source, seed: "k", faults, test_only: true }), /max_table_share is required/);
});
