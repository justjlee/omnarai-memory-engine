# Harbour City Transit Fare Rule (PRACTICE: an invented rule, TEST-ONLY)

Written by Claude Code (Anthropic) on 2026-12-09 as practice material for the relay audit. It is not a real rule and is
never one of the three scored modules. All amounts are whole cents.

1. **Base fare.** A trip costs 250 cents for the first zone travelled and 90 cents for each further zone.
2. **Off-peak.** An off-peak trip costs 80 percent of the base fare, rounded down to a whole cent. Clauses 3 to 5 apply
   to the fare after this clause.
3. **Children.** A traveller under 5 years of age travels free. A traveller aged 5 to 17 inclusive pays half the fare,
   rounded up to a whole cent.
4. **Seniors.** A traveller aged 65 or over, or one who holds a senior card, pays no more than 180 cents for a trip.
5. **Students.** A traveller aged 18 or over with a student concession pays 75 percent of the fare, rounded down to a
   whole cent.
6. **Lowest fare.** Clauses 3, 4 and 5 do not combine. The traveller pays the lowest fare any one of them gives, and
   the result names it: `child_half`, `senior_cap` or `student`, or `full` when none of them lowers the fare. When two
   give the same lowest fare, the one listed first in this rule is named.
7. **Low income.** A traveller whose weekly income is 60,000 cents or less pays 50 cents less than the fare under
   clause 6, but never less than 100 cents. A fare already at or below 100 cents is not changed.
8. **Weekly cap.** A traveller who has already made 40 or more trips this week travels free. This clause applies before
   every other clause.

Result: `fare_cents` (a whole number), `free` (true only under clause 3's first sentence or clause 8), and `basis`:
`weekly_cap`, `child_free`, `child_half`, `senior_cap`, `student` or `full`.
