// TEST-ONLY practice module for the relay audit (invented rule; see SPEC.md beside this file). Written by Claude Code
// (Anthropic), 2026-12-09. It is never one of the three scored modules. Amounts are whole cents.
export function calc(input) {
  const { age, zones, trips_this_week, off_peak, concession, weekly_income_cents } = input;

  // Clause 7: the weekly cap comes first.
  if (trips_this_week >= 40) return { fare_cents: 0, free: true, basis: "weekly_cap" };
  // Clause 3: children under 5 travel free.
  if (age < 5) return { fare_cents: 0, free: true, basis: "child_free" };

  // Clause 1: base fare.
  let base = 250 + 90 * (zones - 1);
  // Clause 2: off-peak reduction, rounded down.
  if (off_peak) base = Math.floor((base * 80) / 100);

  // Clauses 3 to 5: the lowest fare the traveller qualifies for.
  let fare = base;
  let basis = "full";
  if (age >= 5 && age <= 17) {
    const half = Math.ceil(base / 2);
    if (half < fare) { fare = half; basis = "child_half"; }
  }
  if (age >= 65 || concession === "senior_card") {
    const capped = Math.min(base, 180);
    if (capped < fare) { fare = capped; basis = "senior_cap"; }
  }
  if (concession === "student" && age >= 18) {
    const reduced = Math.floor((base * 75) / 100);
    if (reduced < fare) { fare = reduced; basis = "student"; }
  }

  // Clause 6: low-income reduction, never below the floor.
  if (weekly_income_cents <= 60000) {
    const lowered = Math.max(fare - 50, 100);
    if (lowered < fare) fare = lowered;
  }

  return { fare_cents: fare, free: false, basis };
}
