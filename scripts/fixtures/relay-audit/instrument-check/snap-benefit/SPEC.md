# SNAP monthly benefit amount, fiscal year 2020 (48 States and DC)

**POOL-CHECK, NOT FOR SCORING.** Material for the relay audit's PRELIMINARY INSTRUMENT CHECK (does the planter/checker
work on real code?). It is NOT the seeded selection check and picks no module. Paraphrased by Claude Code (Anthropic)
on 2026-12-12 from the sources below; short quotations are marked. All amounts are whole dollars per month.

Sources (US federal government works, public domain):
- 7 CFR 273.10, as in force on 2020-11-13 (eCFR point-in-time API, `title-7.xml?part=273&section=273.10`, sha256
  6b33355f91f0ff620e8d5a2380e63bddedf5e94905c8623765b70319e10224f2).
- USDA FNS, "SNAP Fiscal Year (FY) 2020 Maximum Allotments and Deductions", updated 10/1/2019, Table 1
  (fns.usda.gov `FY20-Maximum-Allotments-Deductions.pdf`, sha256 392a599b4eec219a8de74142d3f65859c0478667e89bc6c1c431a37e62dca7e1).

1. **Not eligible.** A household that is not eligible receives 0. (Eligibility is given as an input here.)
2. **Maximum allotment** (FNS FY 2020 Table 1, 48 States and DC): household of 1: 194; 2: 355; 3: 509; 4: 646;
   5: 768; 6: 921; 7: 1,018; 8: 1,164; each additional member beyond 8: +146.
3. **Benefit.** The allotment is the maximum allotment for the household's size reduced by 30 percent of the
   household's net monthly income (7 CFR 273.10(e)(2)(ii)(A)). If 30 percent of net income "ends in cents", the State
   agency rounds it "up to the nearest higher dollar" (option (1)), or does not round it and rounds the allotment down
   to the nearest lower dollar (option (2)); for whole-dollar net income both options give the same result.
4. **Minimum benefit.** Eligible one-person and two-person households receive at least the minimum benefit
   (7 CFR 273.10(e)(2)(ii)(C)): 8 percent of the maximum allotment for a household of one, rounded to the nearest whole
   dollar. For FY 2020 that is 16 (8 percent of 194 is 15.52). The initial-month exception does not apply here.
5. **Never negative.** An eligible household of three or more whose computed benefit is below zero receives 0.

Inputs: `state_or_territory` (IL or VA; both use the 48 States and DC column), `household_size` (1 to 20),
`is_eligible`, `net_income` (whole dollars, 0 to 6,000). Result: `benefit` (whole dollars).
