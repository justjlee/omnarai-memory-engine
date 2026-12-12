# SNAP excess shelter deduction, fiscal year 2020 (Illinois and Virginia)

**POOL-CHECK, NOT FOR SCORING.** Material for the relay audit's PRELIMINARY INSTRUMENT CHECK (does the planter/checker
work on real code?). It is NOT the seeded selection check and picks no module. Paraphrased by Claude Code (Anthropic)
on 2026-12-12 from the sources below; short quotations are marked. All amounts are whole dollars per month.

Sources:
- 7 CFR 273.9(d)(6)(ii) and (iii), and 7 CFR 273.10(e)(1)(ii)(A), as in force on 2020-11-13 (eCFR point-in-time API;
  273.9 sha256 6a36c2ded9cd9459c6e5d2b5fe75888604b17f5594fe4b69fe2e8c4e5daf57e7, 273.10 sha256
  6b33355f91f0ff620e8d5a2380e63bddedf5e94905c8623765b70319e10224f2). Public domain.
- USDA FNS, "SNAP FY 2020 Maximum Allotments and Deductions", Table 3 (sha256
  392a599b4eec219a8de74142d3f65859c0478667e89bc6c1c431a37e62dca7e1). Public domain.
- The State standard utility allowances in rule 3 are **taken from the module's own data file**
  (`src/program_data/state_options.js`) and were NOT checked against an Illinois or Virginia source. This makes rule 3
  circular for this check (see the report).

1. **Half of income.** Take 50 percent of the household's adjusted income (income after all other deductions). Per
   7 CFR 273.10(e)(1)(ii)(A) a calculation ending in 1 through 49 cents is rounded down and one ending in 50 through 99
   cents is rounded up.
2. **Shelter costs.** Rent or mortgage, plus property taxes and insurance on the structure (7 CFR 273.9(d)(6)(ii)(A)
   and (B)), plus the State's standard utility allowance when the household claims one (7 CFR 273.9(d)(6)(iii)).
3. **Standard utility allowance** (heating and cooling): Illinois 478; Virginia 303 for households of fewer than four
   members, 379 for four or more. A household claiming no allowance (`NONE`) adds 0.
4. **Deduction.** Shelter costs "in excess of 50 percent" of adjusted income (7 CFR 273.9(d)(6)(ii)); 0 when shelter
   costs do not exceed that half.
5. **Cap.** If the household does not contain an elderly or disabled member, the deduction cannot exceed the maximum
   shelter deduction for the area: FY 2020, 48 States and DC, 569 (FNS Table 3). Households with an elderly or disabled
   member have no cap.

Inputs: `state_or_territory` (IL or VA), `household_size` (1 to 20), `household_includes_elderly_or_disabled`,
`adjusted_income` (0 to 6,000), `rent_or_mortgage` (0 to 3,000), `homeowners_insurance_and_taxes` (0 to 1,000),
`utility_allowance` (`NONE` or `HEATING_AND_COOLING`). Result: `excess_shelter_deduction` (whole dollars).
