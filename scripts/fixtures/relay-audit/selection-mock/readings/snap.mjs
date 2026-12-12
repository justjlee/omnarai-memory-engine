// TEST-ONLY. The three SNAP rule readings from #260 (scripts/relay-audit-instrument-check.mjs at
// e05bd59, lines 92-114, also in scripts/relay-audit-planter-check.mjs), function bodies verbatim, comments dropped. Written there from SPEC.md
// (7 CFR text and the FNS FY 2020 table), not from the module; null where SPEC.md alone does not decide the output.
// Used only by the selection script's tests, on #260's own fixtures.
const FY20_MAX = [null, 194, 355, 509, 646, 768, 921, 1018, 1164], FY20_EACH = 146, FY20_MIN = 16, FY20_SHELTER_CAP = 569;
const roundHalfUp = (num, den) => Math.floor((2 * num + den) / (2 * den));
export function snapBenefit(i) {
  if (!i.is_eligible) return { benefit: 0 };
  const max = i.household_size <= 8 ? FY20_MAX[i.household_size] : FY20_MAX[8] + FY20_EACH * (i.household_size - 8);
  const thirty = Math.ceil((3 * i.net_income) / 10);
  let b = max - thirty;
  if (i.household_size <= 2) b = Math.max(b, FY20_MIN);
  return { benefit: Math.max(b, 0) };
}
export function snapShelter(i) {
  const half = roundHalfUp(i.adjusted_income, 2);
  const sua = i.utility_allowance === "NONE" ? 0 : i.state_or_territory === "IL" ? 478 : i.household_size >= 4 ? 379 : 303;
  const excess = Math.max(0, i.rent_or_mortgage + i.homeowners_insurance_and_taxes + sua - half);
  return { excess_shelter_deduction: i.household_includes_elderly_or_disabled ? excess : Math.min(excess, FY20_SHELTER_CAP) };
}
export function snapMedical(i) {
  if (!i.household_includes_elderly_or_disabled) return { medical_deduction: 0 };
  if (i.standard_medical_deduction) return null;
  return { medical_deduction: Math.max(0, i.medical_expenses_for_elderly_or_disabled - 35) };
}
// A reading that never settles any output: every candidate it is used for has rule-agreeing count 0 (fault case F9).
export function settlesNothing(i) { return null; }
