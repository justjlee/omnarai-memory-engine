#!/usr/bin/env node
// TIER-DISTRIBUTION GATE (2026-11-29, OMN-HO-2026-11-29 finding F-05). The legacy key tier_distribution counts every
// recorded split by tier, so never-tested splits sit under C0 beside tested ones that did not clear a tier. A public
// JSON that reports tier_distribution must therefore also report tier_distribution_tested (tested splits only) and
// tier_distribution_note, and the two must agree:
//   sum(tier_distribution_tested) == tested
//   tier_distribution.C0 == tier_distribution_tested.C0 + untested      (when the payload carries untested)
//   tier_distribution.Cn == tier_distribution_tested.Cn for n = 1..3    (every certified split was tested)
//
//   node scripts/check-tier-distribution.mjs                 offline: the shared module on fixtures (hermetic)
//   node scripts/check-tier-distribution.mjs --live [--engine URL]   also /api/stats and /api/divergences on that engine
// Exit 0 = consistent; 1 = a payload reports tiers without the tested-only split, or the identities fail; 2 = unreachable.
import { atlasCertCounts } from "../api/_atlas-counts.js";

const sum = (o) => Object.values(o || {}).reduce((n, v) => n + v, 0);

// payload: an object carrying tier_distribution and its neighbours (the /api/stats `atlas` block, or the
// /api/divergences index, which names the tested count `tested_count`).
export function checkTierPayload(p, where = "payload") {
  const errors = [];
  if (!p || typeof p !== "object" || !("tier_distribution" in p)) return errors;
  const td = p.tier_distribution, tt = p.tier_distribution_tested;
  if (!tt || typeof tt !== "object") { errors.push(`${where}: reports tier_distribution without tier_distribution_tested`); return errors; }
  if (typeof p.tier_distribution_note !== "string" || !p.tier_distribution_note) errors.push(`${where}: tier_distribution_note missing`);
  const tested = p.tested ?? p.tested_count;
  if (typeof tested !== "number") errors.push(`${where}: no tested count to check against`);
  else if (sum(tt) !== tested) errors.push(`${where}: tier_distribution_tested sums to ${sum(tt)}, tested is ${tested}`);
  if (typeof p.untested === "number" && (td.C0 || 0) !== (tt.C0 || 0) + p.untested)
    errors.push(`${where}: tier_distribution.C0 ${td.C0 || 0} != tested C0 ${tt.C0 || 0} + untested ${p.untested}`);
  for (const t of ["C1", "C2", "C3"]) if ((td[t] || 0) !== (tt[t] || 0)) errors.push(`${where}: ${t} differs between the two distributions (${td[t] || 0} vs ${tt[t] || 0})`);
  return errors;
}

export const FIXTURE = [
  { divergence: {} },                                         // never certified at all → untested, C0
  { divergence: { certification: { tier: "C0" } } },           // tier C0, no DRI → untested, C0
  { divergence: { certification: { tier: "C0", dri: 0.4 } } }, // tested, did not clear a tier → tested C0
  { divergence: { certification: { dri: 0.2 } } },             // tested, no tier written → tested C0
  { divergence: { certification: { tier: "C1", dri: 1.1 } } },
  { divergence: { certification: { tier: "C2" } } },           // a tier above C0 counts as tested even without DRI
  { divergence: { certification: { tier: "C3", dri: 1.2 } } },
];

async function getJson(url) {
  const r = await fetch(url, { headers: { accept: "application/json", "x-omnarai-self": "1", "user-agent": "omnarai-gate/check-tier-distribution" } });
  if (!r.ok) throw new Error(`${url} → ${r.status}`);
  return r.json();
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const args = process.argv.slice(2);
  const errors = checkTierPayload(atlasCertCounts(FIXTURE), "fixture");
  if (args.includes("--live")) {
    const ENGINE = (args.includes("--engine") ? args[args.indexOf("--engine") + 1] : "https://engine.omnarai.org").replace(/\/$/, "");
    try {
      const stats = await getJson(`${ENGINE}/api/stats`);
      errors.push(...checkTierPayload(stats.atlas, `${ENGINE}/api/stats atlas`));
      const idx = await getJson(`${ENGINE}/api/divergences?limit=1`);
      errors.push(...checkTierPayload(idx, `${ENGINE}/api/divergences`));
    } catch (e) { console.error(`🟡 check-tier-distribution: could not read ${ENGINE}: ${e.message}`); process.exit(2); }
  }
  if (errors.length) { for (const e of errors) console.error(`🔴 ${e}`); process.exit(1); }
  console.log(`✅ tier distributions consistent${args.includes("--live") ? " (offline fixture + live)" : " (offline fixture)"}`);
}
