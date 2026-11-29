// Untested is not C0-failed (OMN-HO-2026-11-29, F-05). tier_distribution keeps its meaning; tier_distribution_tested
// sits beside it, and the gate catches a payload that reports one without the other or lets them disagree.
//   node scripts/test-atlas-counts.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { atlasCertCounts, TIER_DISTRIBUTION_NOTE } from "../api/_atlas-counts.js";
import { checkTierPayload, FIXTURE } from "./check-tier-distribution.mjs";

const sum = (o) => Object.values(o).reduce((n, v) => n + v, 0);

test("legacy tier_distribution is unchanged: every record by tier", () => {
  const c = atlasCertCounts(FIXTURE);
  assert.deepEqual(c.tier_distribution, { C0: 4, C1: 1, C2: 1, C3: 1 });
  assert.equal(c.recorded, 7);
  assert.equal(c.tested, 5);
  assert.equal(c.untested, 2);
  assert.equal(c.certified, 3);
  assert.equal(c.certified_strongest, 1);
});

test("tier_distribution_tested counts tested records only", () => {
  const c = atlasCertCounts(FIXTURE);
  assert.deepEqual(c.tier_distribution_tested, { C0: 2, C1: 1, C2: 1, C3: 1 });
  assert.equal(c.tier_distribution_note, TIER_DISTRIBUTION_NOTE);
});

test("identity 1: the tested-only distribution sums to tested", () => {
  const c = atlasCertCounts(FIXTURE);
  assert.equal(sum(c.tier_distribution_tested), c.tested);
});

test("identity 2: legacy C0 = tested C0 + untested", () => {
  const c = atlasCertCounts(FIXTURE);
  assert.equal(c.tier_distribution.C0, c.tier_distribution_tested.C0 + c.untested);
});

test("identities hold at today's scale (206 recorded, 52 tested, 6 certified, 2 C3)", () => {
  const recs = [
    ...Array.from({ length: 154 }, () => ({ divergence: {} })),
    ...Array.from({ length: 46 }, () => ({ divergence: { certification: { tier: "C0", dri: 0.5 } } })),
    ...Array.from({ length: 4 }, () => ({ divergence: { certification: { tier: "C1", dri: 1.1 } } })),
    ...Array.from({ length: 2 }, () => ({ divergence: { certification: { tier: "C3", dri: 1.2 } } })),
  ];
  const c = atlasCertCounts(recs);
  assert.deepEqual(c.tier_distribution, { C0: 200, C1: 4, C3: 2 });
  assert.deepEqual(c.tier_distribution_tested, { C0: 46, C1: 4, C3: 2 });
  assert.deepEqual(checkTierPayload(c), []);
});

test("an empty Atlas reports empty distributions, not an error", () => {
  const c = atlasCertCounts([]);
  assert.deepEqual(c.tier_distribution_tested, {});
  assert.deepEqual(checkTierPayload(c), []);
});

test("gate: passes the shared module's output, and the divergences-index shape (tested_count)", () => {
  const c = atlasCertCounts(FIXTURE);
  assert.deepEqual(checkTierPayload(c), []);
  const idx = { tested_count: c.tested, tier_distribution: c.tier_distribution, tier_distribution_tested: c.tier_distribution_tested, tier_distribution_note: c.tier_distribution_note };
  assert.deepEqual(checkTierPayload(idx), []);
});

test("gate: catches a payload with tier_distribution but no tested-only split (production before this change)", () => {
  const live = { recorded: 206, tested: 52, untested: 154, tier_distribution: { C0: 200, C3: 2, C1: 4 } };
  assert.match(checkTierPayload(live).join(" "), /without tier_distribution_tested/);
});

test("gate: catches distributions that disagree", () => {
  const c = atlasCertCounts(FIXTURE);
  assert.match(checkTierPayload({ ...c, tier_distribution_tested: { ...c.tier_distribution_tested, C0: 3 } }).join(" "), /sums to 6, tested is 5/);
  assert.match(checkTierPayload({ ...c, tier_distribution_tested: { C0: 1, C1: 1, C2: 1, C3: 2 } }).join(" "), /C3 differs/);
  assert.match(checkTierPayload({ ...c, tier_distribution_note: "" }).join(" "), /note missing/);
});

test("gate: ignores payloads that report no tiers", () => {
  assert.deepEqual(checkTierPayload({ recorded: 3 }), []);
  assert.deepEqual(checkTierPayload(null), []);
});
