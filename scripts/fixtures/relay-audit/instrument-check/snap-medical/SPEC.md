# SNAP excess medical deduction

**POOL-CHECK, NOT FOR SCORING.** Material for the relay audit's PRELIMINARY INSTRUMENT CHECK (does the planter/checker
work on real code?). It is NOT the seeded selection check and picks no module. Paraphrased by Claude Code (Anthropic)
on 2026-12-12. All amounts are whole dollars per month.

Source: 7 CFR 273.9(d)(3), as in force on 2020-11-13 (eCFR point-in-time API, sha256
6a36c2ded9cd9459c6e5d2b5fe75888604b17f5594fe4b69fe2e8c4e5daf57e7). Public domain.

1. **Who.** Only medical expenses of a household member who is elderly or disabled count; a household with no such
   member has a deduction of 0.
2. **Amount.** The deduction is the portion of those medical expenses "in excess of $35 per month"; 0 when they are
   $35 or less.
3. **Standard medical deduction (NOT SPECIFIED HERE).** Some States use a standard medical deduction under an
   FNS-approved waiver. Its terms (the standard amount, and when actual expenses are used instead) were not obtained
   for this check, so for inputs with `standard_medical_deduction` true this text does not decide the output.

Inputs: `household_includes_elderly_or_disabled`, `medical_expenses_for_elderly_or_disabled` (0 to 2,000),
`standard_medical_deduction`, `standard_medical_deduction_amount` (0 to 500), `standard_medical_deduction_ceiling`
(0 to 500). Result: `medical_deduction` (whole dollars).
