#!/usr/bin/env node
// Relay audit: planter 0.2 re-run on instrument check #260's three fixtures ONLY ($0; no model or provider call; no
// network). Round 25 item B. POOL-CHECK material, NOT FOR SCORING: the three fixtures were already examined in #260
// (e05bd59); nothing here examines, ranks or picks a candidate module.
//
//   node scripts/relay-audit-planter-check.mjs --fixtures <dir> [--pairs] [--shares 0.3333,0.5,1] [--seeds 5] [--sample 600]
//       [--max-exposure-rate 0.25] [--json <file outside the repo>]
//
// --pairs (round 27 item 8A, DL-0102 option b): the same three fixtures taken as items of two modules
// (benefit+shelter, benefit+medical, shelter+medical): the census per pair (E6) and planting K single faults across
// each pair at K = 12 and K = 20 under each table share, the table cap counted for the whole item. One table at the
// end says where each plant stopped, per pair, share and K. Same fresh unprinted seeds; no key written.
//
// <dir> holds snap-benefit/, snap-shelter/ and snap-medical/ exactly as committed on #260 at e05bd59
// (scripts/fixtures/relay-audit/instrument-check/); each module.mjs must match the pinned sha256 below or the run stops.
// For each module it prints (1) the fault census by kind (E6) with the rule-agreeing count and the largest K each
// table share allows, and (2) planting at K = 12 and K = 20 under each table share, with the rule-reading oracle
// supplying the proof inputs, on --seeds fresh random seeds that are never printed and never written. No key is
// written anywhere. The table shares are options for the curator, not a choice.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve, relative } from "node:path";
import { randomBytes } from "node:crypto";
import { sha256, FAULT_KINDS, PLANTER_VERSION } from "./lib/relay-audit-core.mjs";
import { plantModule, faultCensus, plantPair, pairCensus } from "./lib/relay-audit-run.mjs";

const PINS = {
  "snap-benefit": "da52567f219072a41f18b32a9476c77ca85786caa6845da401ae75755eeae451",
  "snap-shelter": "b787e7f683f0163a27b15b5d3feb11893c0547cea75558bc506a072f0c8e3eea",
  "snap-medical": "95e9b86f4668d3368546b9576d992fd1c3097eb01c71edb9d9f5807fbb58fe3c",
};
const KS = [12, 20], TIMEOUT = 8000;

// ---- the rule readings, copied verbatim from #260 (scripts/relay-audit-instrument-check.mjs at e05bd59, lines 92-114).
// Written there from SPEC.md (7 CFR text + the FNS FY 2020 table), not from the module; null where SPEC.md alone
// does not decide the output.
const FY20_MAX = [null, 194, 355, 509, 646, 768, 921, 1018, 1164], FY20_EACH = 146, FY20_MIN = 16, FY20_SHELTER_CAP = 569;
const roundHalfUp = (num, den) => Math.floor((2 * num + den) / (2 * den));   // 273.10(e)(1)(ii)(A), non-negative
const ORACLES = {
  "snap-benefit": (i) => {
    if (!i.is_eligible) return { benefit: 0 };
    const max = i.household_size <= 8 ? FY20_MAX[i.household_size] : FY20_MAX[8] + FY20_EACH * (i.household_size - 8);
    const thirty = Math.ceil((3 * i.net_income) / 10);               // 273.10(e)(2)(ii)(A)(1): round up
    let b = max - thirty;
    if (i.household_size <= 2) b = Math.max(b, FY20_MIN);            // 273.10(e)(2)(ii)(C)
    return { benefit: Math.max(b, 0) };
  },
  "snap-shelter": (i) => {
    const half = roundHalfUp(i.adjusted_income, 2);                   // 50 percent, rounded per 273.10(e)(1)(ii)(A)
    const sua = i.utility_allowance === "NONE" ? 0 : i.state_or_territory === "IL" ? 478 : i.household_size >= 4 ? 379 : 303;
    const excess = Math.max(0, i.rent_or_mortgage + i.homeowners_insurance_and_taxes + sua - half);
    return { excess_shelter_deduction: i.household_includes_elderly_or_disabled ? excess : Math.min(excess, FY20_SHELTER_CAP) };
  },
  "snap-medical": (i) => {
    if (!i.household_includes_elderly_or_disabled) return { medical_deduction: 0 };
    if (i.standard_medical_deduction) return null;                     // the state's SMD terms are not in SPEC.md
    return { medical_deduction: Math.max(0, i.medical_expenses_for_elderly_or_disabled - 35) };
  },
};

const args = process.argv.slice(2);
const flag = (n) => { const j = args.indexOf(`--${n}`); return j >= 0 ? args[j + 1] : undefined; };
const dir = flag("fixtures") && resolve(flag("fixtures"));
if (!dir) { console.error("usage: node scripts/relay-audit-planter-check.mjs --fixtures <dir with #260's three fixtures> [--pairs] [--shares 0.3333,0.5,1] [--seeds 5] [--sample 600] [--max-exposure-rate 0.25] [--json <file>]"); process.exit(2); }
const SHARES = (flag("shares") || "0.3333333333333333,0.5,1").split(",").map(Number);
const SEEDS = Number(flag("seeds") || 5), SAMPLE = Number(flag("sample") || 600), RATE = Number(flag("max-exposure-rate") || 0.25);
if (!SHARES.every((s) => s >= 0 && s <= 1) || !(SEEDS >= 1) || !(SAMPLE >= 1) || !(RATE > 0 && RATE <= 1)) { console.error("bad flag value"); process.exit(2); }
const jsonOut = flag("json") && resolve(flag("json"));
const repoRoot = resolve(new URL("..", import.meta.url).pathname);
if (jsonOut && !relative(repoRoot, jsonOut).startsWith("..")) { console.error("--json must be outside the repository"); process.exit(2); }
const shareName = (s) => (Math.abs(s - 1 / 3) < 1e-6 ? "1/3" : String(s));
const freshSeed = () => `planter-check-${randomBytes(16).toString("hex")}`;   // never printed, never written
function loadModule(id) {
  const source = readFileSync(join(dir, id, "module.mjs"), "utf8");
  if (sha256(source) !== PINS[id]) { console.error(`${id}: module.mjs sha256 ${sha256(source)} is not #260's ${PINS[id]}; stopping`); process.exit(1); }
  const manifest = JSON.parse(readFileSync(join(dir, id, "manifest.json"), "utf8"));
  return { module_id: id, source, entry: "calc", schema: manifest.input_schema, oracle: ORACLES[id] };
}
if (args.includes("--pairs")) { runPairs(); process.exit(0); }

console.log(`PLANTER ${PLANTER_VERSION} RE-RUN on #260's three instrument-check fixtures only. POOL-CHECK, NOT FOR SCORING. No candidate examined.`);
console.log(`sample ${SAMPLE} per seed · max exposure rate ${RATE} · table shares ${SHARES.map(shareName).join(", ")} (options, not a choice) · ${SEEDS} fresh random seeds per cell, never printed · no key written`);

const report = { planter: PLANTER_VERSION, sample: SAMPLE, max_exposure_rate: RATE, shares: SHARES, seeds_per_cell: SEEDS, modules: {} };
for (const id of Object.keys(PINS)) {
  const base = { ...loadModule(id), sampleSize: SAMPLE, timeoutMs: TIMEOUT };
  const out = { module_sha256: PINS[id], census: [], plants: {} };
  console.log(`\n=== ${id} (sha256 ${PINS[id].slice(0, 12)}…)`);
  // E6: census on one fresh sample per seed (so the counts show their spread); counts by kind
  for (let n = 0; n < SEEDS; n++) {
    const seed = `planter-check-${randomBytes(16).toString("hex")}`;   // never printed
    out.census.push(faultCensus({ ...base, seed, maxExposureRate: RATE, tableShares: SHARES }));
  }
  const range = (f) => { const v = out.census.map(f); const lo = Math.min(...v), hi = Math.max(...v); return lo === hi ? String(lo) : `${lo}-${hi}`; };
  console.log(`E6 census by kind (range over ${SEEDS} fresh samples): sites / breaks / never exposed / too easy / usable / usable with a rule-agreeing witness / usable lines`);
  for (const k of FAULT_KINDS) {
    if (!out.census[0].by_kind[k].sites) continue;
    const c = (f) => range((x) => x.by_kind[k][f]);
    console.log(`  ${k.padEnd(15)} ${c("sites")} / ${c("breaks")} / ${c("never_exposed")} / ${c("too_easy")} / ${c("usable")} / ${c("usable_rule_agreeing")} / ${c("usable_lines")}`);
  }
  console.log(`  ${"all".padEnd(15)} ${range((x) => x.totals.sites)} / ${range((x) => x.totals.breaks)} / ${range((x) => x.totals.never_exposed)} / ${range((x) => x.totals.too_easy)} / ${range((x) => x.totals.usable)} / ${range((x) => x.totals.usable_rule_agreeing)} / ${range((x) => x.totals.usable_lines)}`);
  console.log(`  rule reading agrees with the reference on ${range((x) => x.oracle_agreeing_inputs)} of ${SAMPLE} inputs`);
  console.log(`  largest K that can be planted in full (greedy bound: rule-agreeing witnesses, one fault per line, table faults ≤ floor(share × K)): ${SHARES.map((s) => `share ${shareName(s)}: ${range((x) => x.max_K_by_table_share[String(s)])}`).join(" · ")}`);
  // planting at K = 12 and K = 20
  for (const s of SHARES) for (const K of KS) {
    const cell = { reached: 0, tries: SEEDS, kept_by_kind: [], best_short: [] };
    for (let n = 0; n < SEEDS; n++) {
      const seed = `planter-check-${randomBytes(16).toString("hex")}`;   // never printed; the key is discarded
      try {
        const p = plantModule({ ...base, seed, K, maxExposureRate: RATE, maxTableShare: s, test_only: true });
        cell.reached++;
        cell.kept_by_kind.push(Object.fromEntries(FAULT_KINDS.map((k) => [k, p.key.faults.filter((f) => f.operator === k).length]).filter(([, v]) => v)));
      } catch (e) {
        const m = /only (\d+) usable faults found/.exec(e.message);
        if (!m) throw e;
        cell.best_short.push(Number(m[1]));
        cell.kept_by_kind.push({ short_at: Number(m[1]), ...(e.kept || {}) });
      }
    }
    out.plants[`share ${shareName(s)} K ${K}`] = cell;
    const kinds = cell.kept_by_kind.map((x) => Object.entries(x).map(([k, v]) => `${k === "short_at" ? "stopped at" : k} ${v}`).join(", ")).join(" | ");
    console.log(`plant share ${shareName(s).padEnd(4)} K ${K}: reached on ${cell.reached} of ${SEEDS} seeds${cell.best_short.length ? `, the others stopped at ${cell.best_short.join(", ")}` : ""} · by kind per seed: ${kinds}`);
  }
  report.modules[id] = out;
}
if (jsonOut) { writeFileSync(jsonOut, JSON.stringify(report, null, 2) + "\n"); console.log(`\nwrote ${jsonOut} (no seed, no key)`); }

// ---------------------------------------------------------------- --pairs: items of two modules (round 27 item 8A)
function runPairs() {
  const PAIRS = [["snap-benefit", "snap-shelter"], ["snap-benefit", "snap-medical"], ["snap-shelter", "snap-medical"]];
  const mods = Object.fromEntries(Object.keys(PINS).map((id) => [id, loadModule(id)]));
  const lines = (id) => mods[id].source.split("\n").length - (mods[id].source.endsWith("\n") ? 1 : 0);
  const short = (id) => id.replace("snap-", "");
  console.log(`PLANTER ${PLANTER_VERSION} PAIR RE-RUN (items of two modules) on #260's three instrument-check fixtures only. POOL-CHECK, NOT FOR SCORING. No candidate examined.`);
  console.log(`sample ${SAMPLE} per module per seed · max exposure rate ${RATE} · table shares ${SHARES.map(shareName).join(", ")} (options, not a choice), cap floor(share × K) for the whole item · ${SEEDS} fresh random seeds per cell, never printed · no key written`);
  const report = { planter: PLANTER_VERSION, mode: "pairs", sample: SAMPLE, max_exposure_rate: RATE, shares: SHARES, seeds_per_cell: SEEDS, module_sha256: PINS, pairs: {} };
  const rows = [];
  for (const [a, b] of PAIRS) {
    const name = `${short(a)}+${short(b)}`;
    const out = { modules: [a, b], lines: { [a]: lines(a), [b]: lines(b) }, census: [], plants: {} };
    console.log(`\n=== ${name} (${lines(a)} + ${lines(b)} = ${lines(a) + lines(b)} lines)`);
    for (let n = 0; n < SEEDS; n++) out.census.push(pairCensus({ modules: [mods[a], mods[b]], seed: freshSeed(), sampleSize: SAMPLE, maxExposureRate: RATE, timeoutMs: TIMEOUT, tableShares: SHARES }));
    const range = (f) => { const v = out.census.map(f); const lo = Math.min(...v), hi = Math.max(...v); return lo === hi ? String(lo) : `${lo}-${hi}`; };
    console.log(`E6 census per pair by kind (range over ${SEEDS} fresh samples): sites / breaks / never exposed / too easy / usable / usable with a rule-agreeing witness / usable lines`);
    for (const k of FAULT_KINDS) {
      if (!out.census[0].by_kind[k].sites) continue;
      const c = (f) => range((x) => x.by_kind[k][f]);
      console.log(`  ${k.padEnd(15)} ${c("sites")} / ${c("breaks")} / ${c("never_exposed")} / ${c("too_easy")} / ${c("usable")} / ${c("usable_rule_agreeing")} / ${c("usable_lines")}`);
    }
    const t = (f) => range((x) => x.totals[f]);
    console.log(`  ${"all".padEnd(15)} ${t("sites")} / ${t("breaks")} / ${t("never_exposed")} / ${t("too_easy")} / ${t("usable")} / ${t("usable_rule_agreeing")} / ${t("usable_lines")}`);
    console.log(`  largest K for the item (greedy bound: rule-agreeing witnesses, one fault per line of each module, table faults ≤ floor(share × K) for the item): ${SHARES.map((s) => `share ${shareName(s)}: ${range((x) => x.max_K_by_table_share[String(s)])} (${short(a)} alone ${range((x) => x.modules[a].max_K_by_table_share[String(s)])}, ${short(b)} alone ${range((x) => x.modules[b].max_K_by_table_share[String(s)])})`).join(" · ")}`);
    for (const s of SHARES) for (const K of KS) {
      const cell = { reached: 0, tries: SEEDS, stopped_at: [], split: [], table_faults: [], kept_by_kind: [] };
      for (let n = 0; n < SEEDS; n++) {
        try {
          const p = plantPair({ item_id: `planter-check-${name}`, modules: [mods[a], mods[b]], seed: freshSeed(), K, sampleSize: SAMPLE, maxExposureRate: RATE, maxTableShare: s, timeoutMs: TIMEOUT, test_only: true });
          cell.reached++;
          cell.split.push(p.split);
          cell.table_faults.push(p.key.faults.filter((f) => f.operator === "table-constant").length);
          cell.kept_by_kind.push(Object.fromEntries(FAULT_KINDS.map((k) => [k, p.key.faults.filter((f) => f.operator === k).length]).filter(([, v]) => v)));
        } catch (e) {
          const m = /only (\d+) usable faults found/.exec(e.message);
          if (!m) throw e;
          cell.stopped_at.push(Number(m[1]));
          cell.split.push(e.kept_by_module || {});
          cell.table_faults.push((e.kept || {})["table-constant"] || 0);
          cell.kept_by_kind.push({ short_at: Number(m[1]), ...(e.kept || {}) });
        }
      }
      out.plants[`share ${shareName(s)} K ${K}`] = cell;
      const splits = cell.split.map((x) => `${x[a] || 0}+${x[b] || 0}`).join(", ");
      console.log(`plant share ${shareName(s).padEnd(4)} K ${K}: reached on ${cell.reached} of ${SEEDS}${cell.stopped_at.length ? `, the others stopped at ${cell.stopped_at.join(", ")}` : ""} · split ${short(a)}+${short(b)} per seed: ${splits} · table faults per seed: ${cell.table_faults.join(", ")}`);
      rows.push([name, shareName(s), K, cell]);
    }
    report.pairs[name] = out;
  }
  console.log(`\nWHERE EACH PLANT STOPPED (per pair, share and K; ${SEEDS} fresh seeds per cell; "full" = K planted)`);
  console.log(`  ${"pair".padEnd(16)} ${"share".padEnd(5)} ${"K".padEnd(3)} ${"reached".padEnd(8)} stopped at`);
  for (const [name, sh, K, c] of rows) console.log(`  ${name.padEnd(16)} ${sh.padEnd(5)} ${String(K).padEnd(3)} ${`${c.reached}/${c.tries}`.padEnd(8)} ${c.stopped_at.length ? [...c.stopped_at].sort((x, y) => x - y).join(", ") : "-"}`);
  if (jsonOut) { writeFileSync(jsonOut, JSON.stringify(report, null, 2) + "\n"); console.log(`\nwrote ${jsonOut} (no seed, no key)`); }
}
