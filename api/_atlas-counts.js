// Atlas certification counts — ONE definition, shared by /api/divergences
// (council.js) and /api/stats (info.js ?_view=stats). Before this module the
// definition lived inline in council.js, and every other surface re-derived or
// hand-typed it; that is how the HF Atlas card came to say "41 tested" while the
// engine said 33. Underscore module ⇒ not a deployed function (12-fn Hobby cap).

export const CERTIFIED_TIERS = new Set(["C1", "C2", "C3"]);

export const tierOf = (e) => e.divergence.certification?.tier || "C0";

// "Tested" = actually put through perturbation: carries a scored DRI, or has
// earned a tier above C0. Distinct from certified (survived) and from the
// bare-C0 backlog (never run) — a record can be perturbed and NOT certify, so
// "untested" must never mean "everything but the certified ones".
export const isTested = (e) => {
  const c = e.divergence.certification;
  return !!c && (c.dri != null || (c.tier && c.tier !== "C0"));
};

// tier_distribution (the legacy key) counts every record by its tier, so a record
// that was never tested sits under C0 beside records that were tested and did not
// clear a tier. Its meaning stays as it is: the Atlas page, _figures.js,
// _surface-audit.js and the front door read it. tier_distribution_tested is the
// same count over tested records only, so its C0 means "tested, not certified".
// Identities (scripts/test-atlas-counts.mjs):
//   sum(tier_distribution_tested) == tested
//   tier_distribution.C0 == tier_distribution_tested.C0 + untested
export const TIER_DISTRIBUTION_NOTE =
  "tier_distribution counts every recorded split, so its C0 includes splits never put through perturbation " +
  "(C0 means not yet certified, never failed). tier_distribution_tested counts tested splits only: its C0 is " +
  "tested and did not clear a tier.";

const countTiers = (records) =>
  records.reduce((acc, e) => { const t = tierOf(e); acc[t] = (acc[t] || 0) + 1; return acc; }, {});

export function atlasCertCounts(records) {
  const tier_distribution = countTiers(records);
  const testedRecords = records.filter(isTested);
  const tested = testedRecords.length;
  return {
    recorded: records.length,
    tested,
    untested: records.length - tested,
    certified: records.filter((e) => CERTIFIED_TIERS.has(tierOf(e))).length,
    // C3 = paraphrase- AND pressure-robust: the only tier allowed unqualified
    // "genuine divergence" language. Reported on its own, never rounded up.
    certified_strongest: tier_distribution.C3 || 0,
    tier_distribution,
    tier_distribution_tested: countTiers(testedRecords),
    tier_distribution_note: TIER_DISTRIBUTION_NOTE,
  };
}
