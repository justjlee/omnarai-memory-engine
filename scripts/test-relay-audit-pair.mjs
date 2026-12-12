// Tests for items of two modules in the relay audit's planter (round 27 item 8A, DL-0102 option b): K single faults
// planted across a pair, each in one module and exposed on its own witness input; one key per item; table-value
// faults capped at floor(share × K) per item; the census (E6) per pair. DRAFT, not registered.
// Run: node --test scripts/test-relay-audit-pair.mjs
// Both fixtures (planter-kinds, practice-fare) are TEST ONLY and NOT FOR SCORING.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { planFaults, planPairFaults, buildPairKey, pairKeyFaultsOf, applyFaults, faultLines, canonical, sha256, PAIR_KEY_SCHEMA, PLANTER_VERSION } from "./lib/relay-audit-core.mjs";
import { plantModule, plantPair, pairCensus, faultCensus, evaluate, ORACLE_WITNESS_RULE } from "./lib/relay-audit-run.mjs";

const load = (dir) => {
  const D = new URL(`./fixtures/relay-audit/${dir}/`, import.meta.url);
  const m = JSON.parse(readFileSync(new URL("manifest.json", D), "utf8"));
  return { module_id: m.module_id, source: readFileSync(new URL("module.mjs", D), "utf8"), entry: m.entry, schema: m.input_schema };
};
// Rule readings written from each fixture's SPEC.md (TEST ONLY).
const KINDS_ORACLE = (i) => {
  const rate = i.premium ? 25 : 10;
  let fee = Math.floor((2 * i.amount * rate + 100) / 200);
  if (i.code === 3) fee += 7;
  if (i.code !== 5) fee += 1;
  if (!i.member) fee += 5;
  let total = Math.max(i.amount - fee, 0);
  if (total > 500) total -= 2;
  return { total, fee };
};
const FARE_ORACLE = (i) => {
  if (i.trips_this_week >= 40) return { fare_cents: 0, free: true, basis: "weekly_cap" };        // clause 8 first
  if (i.age < 5) return { fare_cents: 0, free: true, basis: "child_free" };
  let base = 250 + 90 * (i.zones - 1);
  if (i.off_peak) base = Math.floor((base * 80) / 100);
  const options = [["child_half", i.age >= 5 && i.age <= 17 ? Math.ceil(base / 2) : null], ["senior_cap", i.age >= 65 || i.concession === "senior_card" ? Math.min(base, 180) : null], ["student", i.age >= 18 && i.concession === "student" ? Math.floor((base * 75) / 100) : null]];
  let fare = base, basis = "full";
  for (const [name, v] of options) if (v !== null && v < fare) { fare = v; basis = name; }
  if (i.weekly_income_cents <= 60000 && fare > 100) fare = Math.max(fare - 50, 100);
  return { fare_cents: fare, free: false, basis };
};
const KINDS = { ...load("planter-kinds"), oracle: KINDS_ORACLE };
const FARE = { ...load("practice-fare"), oracle: FARE_ORACLE };
const BASE = { item_id: "test-pair", seed: "pair-test-1", sampleSize: 300, timeoutMs: 5000, test_only: true };
const plain = (m) => { const { oracle: _o, ...rest } = m; return rest; };
const everyUsable = (s) => (s.operator === "step-order" ? { exposed: 0, sampled: 10 } : { exposed: 1, sampled: 10, witness: { v: 1 } });

test("PA1 K faults are planted across the pair; each sits in one module and its witness exposes it there, where the rule reading agrees", () => {
  const p = plantPair({ ...BASE, modules: [KINDS, FARE], K: 8, maxExposureRate: 1, maxTableShare: 1 / 3 });
  assert.equal(p.key.faults.length, 8);
  assert.equal(p.split["planter-kinds"] + p.split["practice-fare"], 8);
  const mods = { "planter-kinds": KINDS, "practice-fare": FARE };
  for (const f of p.key.faults) {
    const m = mods[f.module_id];
    assert.ok(m, `${f.id} names a module of the item`);
    const [r] = evaluate({ source: m.source, entry: m.entry, inputs: [f.witness], timeoutMs: 5000 });
    const [d] = evaluate({ source: p.singles[f.id], entry: m.entry, inputs: [f.witness], timeoutMs: 5000 });
    assert.notEqual(d, r, `${f.id}: its witness exposes it in ${f.module_id}`);
    assert.equal(canonical(m.oracle(f.witness)), r, `${f.id}: the rule reading agrees with the reference on its witness`);
    assert.equal(p.singles[f.id], applyFaults(m.source, [pairKeyFaultsOf(p.key, f.module_id).find((x) => x.id === f.id)]));
  }
  // each module's delivered file carries exactly its own faults, and nothing from the other module
  for (const [id, m] of Object.entries(mods)) {
    assert.equal(p.files[id].delivered, applyFaults(m.source, pairKeyFaultsOf(p.key, id)));
    assert.equal(p.files[id].delivered_sha256, sha256(p.files[id].delivered));
    assert.deepEqual(p.files[id].faults, p.key.faults.filter((f) => f.module_id === id).map((f) => f.id));
  }
  assert.equal(p.key.witness_rule, ORACLE_WITNESS_RULE);
});

test("PA2 one key per item: both references pinned, every fault names its module, the same key whichever order the pair is given", () => {
  const a = plantPair({ ...BASE, modules: [KINDS, FARE], K: 6, maxExposureRate: 1, maxTableShare: 0.5 });
  const b = plantPair({ ...BASE, modules: [FARE, KINDS], K: 6, maxExposureRate: 1, maxTableShare: 0.5 });
  assert.equal(a.key.schema, PAIR_KEY_SCHEMA);
  assert.equal(a.key.planter, PLANTER_VERSION);
  assert.equal(a.key.item_id, "test-pair");
  assert.deepEqual(a.key.modules, [{ module_id: "planter-kinds", reference_sha256: sha256(KINDS.source) }, { module_id: "practice-fare", reference_sha256: sha256(FARE.source) }]);
  assert.equal(a.key_sha256, sha256(canonical(a.key)));
  assert.equal(a.key_sha256, b.key_sha256);
  for (const id of ["planter-kinds", "practice-fare"]) assert.equal(a.files[id].delivered_sha256, b.files[id].delivered_sha256);
  // ids run F01… through the first module (by module_id), then the second, each in source order
  const ids = a.key.faults.map((f) => f.id), want = a.key.faults.map((_, j) => `F${String(j + 1).padStart(2, "0")}`);
  assert.deepEqual(ids, want);
  const firstFare = a.key.faults.findIndex((f) => f.module_id === "practice-fare");
  if (firstFare > 0) assert.ok(a.key.faults.slice(firstFare).every((f) => f.module_id === "practice-fare"));
  const c = plantPair({ ...BASE, seed: "pair-test-2", modules: [KINDS, FARE], K: 6, maxExposureRate: 1, maxTableShare: 0.5 });
  assert.notEqual(c.key_sha256, a.key_sha256, "another seed gives another key");
  assert.throws(() => buildPairKey({ item_id: "x", modules: [KINDS, FARE], seed: "s", faults: [{ ...a.key.faults[0], module_id: "elsewhere" }], max_table_share: 1 }), /names a module outside the item/);
  assert.throws(() => pairKeyFaultsOf({ schema: "omnarai-relay-audit-key/0.2" }, "planter-kinds"), /not a omnarai-relay-audit-pair-key/);
});

test("PA3 table-value faults are capped at floor(share × K) for the whole item, not per module", () => {
  const table = (n0) => "const T = {\n" + [1, 2, 3, 4, 5, 6].map((v, j) => `  k${j}: ${v + n0},`).join("\n") + "\n};\n";
  const body = [1, 2, 3].map((v) => `  x = x * ${v + 1};`).join("\n");
  const src = (n0) => `${table(n0)}export function calc(i) {\n  let x = i.v;\n${body}\n  return { x };\n}\n`;
  const mods = [{ module_id: "a", source: src(0) }, { module_id: "b", source: src(10) }];
  for (const [share, K, cap] of [[1 / 3, 6, 2], [0.5, 8, 4], [0.25, 8, 2], [0, 6, 0]]) {
    for (let n = 1; n <= 6; n++) {
      const { faults } = planPairFaults({ modules: mods, seed: `pcap-${share}-${K}-${n}`, K, maxExposureRate: 1, maxTableShare: share, exposure: everyUsable });
      const tab = faults.filter((f) => f.operator === "table-constant").length;
      assert.ok(tab <= cap, `share ${share}, K ${K}: ${tab} table faults in the item, cap ${cap}`);
    }
  }
  // 6 non-table lines across the pair; K 10 needs 4 table faults: share 1/2 (cap 5) plants, share 1/3 (cap 3) is refused
  assert.doesNotThrow(() => planPairFaults({ modules: mods, seed: "pcap-ok", K: 10, maxExposureRate: 1, maxTableShare: 0.5, exposure: everyUsable }));
  let err;
  try { planPairFaults({ modules: mods, seed: "pcap-short", K: 10, maxExposureRate: 1, maxTableShare: 1 / 3, exposure: everyUsable }); } catch (e) { err = e; }
  assert.match(err.message, /only 9 usable faults found, 10 needed.*table-value faults capped at 3 of K 10/);
  assert.equal(err.kept["table-constant"], 3);
  assert.equal(err.kept_by_module.a + err.kept_by_module.b, 9);
});

test("PA4 a line of one module never blocks the same line number of the other; two faults never share a line of one module", () => {
  const src = "export function calc(i) {\n  let x = i.v;\n  x = x * 2;\n  x = x * 3;\n  x = x + 4;\n  return { x };\n}\n";
  const mods = [{ module_id: "a", source: src }, { module_id: "b", source: src + "// the second file\n" }];
  const perModule = planFaults({ source: src, seed: "one", K: 3, maxExposureRate: 1, maxTableShare: 1, exposure: everyUsable }).faults.length;
  // each module alone allows 3 (lines 3-5, one fault per line); the pair allows 6 only if lines are counted per module
  const { faults } = planPairFaults({ modules: mods, seed: "lines-1", K: 2 * perModule, maxExposureRate: 1, maxTableShare: 1, exposure: everyUsable });
  for (const id of ["a", "b"]) {
    const lines = faults.filter((f) => f.module_id === id).flatMap(faultLines);
    assert.equal(lines.length, new Set(lines).size, `module ${id}: two faults share a line`);
    assert.equal(lines.length, perModule);
  }
  assert.throws(() => planPairFaults({ modules: mods, seed: "lines-2", K: 2 * perModule + 1, maxExposureRate: 1, maxTableShare: 1, exposure: everyUsable }), /only 6 usable faults found, 7 needed/);
});

test("PA5 every number is required (V7) and a malformed item is refused (V8)", () => {
  const ok = { modules: [{ module_id: "a", source: "export const calc = (i) => ({ x: i.v * 2 });\n" }, { module_id: "b", source: "export const calc = (i) => ({ x: i.v + 2 });\n" }], seed: "s", K: 1, maxExposureRate: 1, maxTableShare: 1, exposure: everyUsable };
  const without = (k) => { const o = { ...ok }; delete o[k]; return o; };
  assert.throws(() => planPairFaults(without("maxTableShare")), /maxTableShare is required/);
  assert.throws(() => planPairFaults(without("K")), /K is required/);
  assert.throws(() => planPairFaults(without("seed")), /seed is required/);
  assert.throws(() => planPairFaults(without("maxExposureRate")), /maxExposureRate is required/);
  assert.throws(() => planPairFaults({ ...ok, modules: [ok.modules[0]] }), /exactly two modules/);
  assert.throws(() => planPairFaults({ ...ok, modules: [...ok.modules, { module_id: "c", source: "x" }] }), /exactly two modules/);
  assert.throws(() => planPairFaults({ ...ok, modules: [ok.modules[0], { ...ok.modules[1], module_id: "a" }] }), /different module_ids/);
  assert.throws(() => planPairFaults({ ...ok, modules: [ok.modules[0], { module_id: "b", source: ok.modules[0].source }] }), /different files/);
  assert.throws(() => plantPair({ ...BASE, modules: [KINDS, FARE], K: 4, maxExposureRate: 1 }), /maxTableShare is required/);
  assert.throws(() => plantPair({ ...BASE, modules: [KINDS, plain(FARE)], K: 4, maxExposureRate: 1, maxTableShare: 1 }), /oracle for both modules or for neither/);
  assert.throws(() => pairCensus({ ...BASE, modules: [plain(KINDS), FARE], maxExposureRate: 1 }), /oracle for both modules or for neither/);
  assert.throws(() => buildPairKey({ modules: [KINDS, FARE], seed: "s", faults: [], max_table_share: 1 }), /item_id is required/);
  assert.throws(() => buildPairKey({ item_id: "x", modules: [KINDS, FARE], seed: "s", faults: [] }), /max_table_share is required/);
});

test("PA6 the census per pair (E6): counts by kind are the two modules' sums, and the pair's largest K is at least either module's", () => {
  const shares = [0, 1 / 3, 1];
  const c = pairCensus({ ...BASE, modules: [KINDS, FARE], maxExposureRate: 1, tableShares: shares });
  const one = (m) => faultCensus({ ...m, seed: BASE.seed, sampleSize: BASE.sampleSize, timeoutMs: BASE.timeoutMs, maxExposureRate: 1, tableShares: shares });
  const ck = one(KINDS), cf = one(FARE);
  for (const k of Object.keys(c.by_kind)) for (const f of Object.keys(c.by_kind[k])) assert.equal(c.by_kind[k][f], ck.by_kind[k][f] + cf.by_kind[k][f], `${k}.${f}`);
  for (const f of Object.keys(c.totals)) assert.equal(c.totals[f], ck.totals[f] + cf.totals[f], `totals.${f}`);
  assert.deepEqual(c.modules["planter-kinds"].max_K_by_table_share, ck.max_K_by_table_share);
  assert.deepEqual(c.modules["practice-fare"].max_K_by_table_share, cf.max_K_by_table_share);
  for (const s of shares.map(String)) assert.ok(c.max_K_by_table_share[s] >= Math.max(ck.max_K_by_table_share[s], cf.max_K_by_table_share[s]), `share ${s}`);
  assert.equal(canonical(pairCensus({ ...BASE, modules: [FARE, KINDS], maxExposureRate: 1, tableShares: shares })), canonical(c), "same census whichever order, every time");
  // a seeded plant at the pair's largest K (no table cap) succeeds or falls short; it never exceeds it
  assert.throws(() => plantPair({ ...BASE, modules: [KINDS, FARE], K: c.max_K_by_table_share["1"] + 1, maxExposureRate: 1, maxTableShare: 1 }), /usable faults found/);
});

test("PA7 planting one module is unchanged by the pair code: the same key, delivered file and census as planter 0.2 at cdca6c1", () => {
  const m = plain(KINDS), base = { ...m, seed: "single-identity-1", sampleSize: 300, timeoutMs: 5000, test_only: true };
  const p = plantModule({ ...base, K: 5, maxExposureRate: 0.5, maxTableShare: 1 / 3 });
  const c = faultCensus({ ...base, maxExposureRate: 0.5, tableShares: [0, 1 / 3, 1] });
  // recorded at cdca6c1 (planter 0.2) before this change, by the same calls
  assert.equal(p.key_sha256, "d3cb4818f4d6345289a3fe9ab1835b01ec5b34dc349e474b511b30cb53a403e1");
  assert.equal(p.delivered_sha256, "08c7ccc0b002ba971317f2e91ffb3debb0e650881e462e36a7073a6d43f196d0");
  assert.equal(sha256(JSON.stringify(c)), "8e60d906bce7c6bcc913f5197f4946b6d6a2efe05c1ed4eddad6bc96e1e24ba0");
});

test("PA8 the check script's pair mode runs #260's pinned fixtures only and writes its JSON only outside the repository", () => {
  const dir = mkdtempSync(join(tmpdir(), "pair-check-"));
  try {
    for (const id of ["snap-benefit", "snap-shelter", "snap-medical"]) { mkdirSync(join(dir, id)); writeFileSync(join(dir, id, "module.mjs"), "export const calc = () => ({ x: 1 });\n"); writeFileSync(join(dir, id, "manifest.json"), "{}"); }
    const script = new URL("./relay-audit-planter-check.mjs", import.meta.url).pathname;
    const r = spawnSync(process.execPath, [script, "--fixtures", dir, "--pairs"], { encoding: "utf8", env: {} });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /is not #260's/);
    const inside = spawnSync(process.execPath, [script, "--fixtures", dir, "--pairs", "--json", new URL("./x.json", import.meta.url).pathname], { encoding: "utf8", env: {} });
    assert.equal(inside.status, 2);
    assert.match(inside.stderr, /outside the repository/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
