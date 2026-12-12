"""Rule reading (oracle) for the taxcalc-childdeptaxcredit fixture: child tax credit and credit for other dependents,
tax year 2024 (the nonrefundable part, Schedule 8812 Part I, and the amount left for Part II-A).

Written from the rule text alone, without reading the extracted Tax-Calculator function body. Sources consulted:
  26 U.S.C. 24 (a), (b)(1), (h)(2)-(4) as in force for 2024                https://www.law.cornell.edu/uscode/text/26/24
  Schedule 8812 (Form 1040) 2024, Part I lines 1-14 and Part II-A line 16a https://www.irs.gov/pub/irs-prior/f1040s8--2024.pdf
  Instructions for Schedule 8812 (2024), Credit Limit Worksheet A          https://www.irs.gov/pub/irs-prior/i1040s8--2024.pdf
Note: the Cornell page now shows the 2025 amendment ($2,200, no 2025 sunset); for 2024 the amount was $2,000, as the
2024 Schedule 8812 line 5 prints. Besides the rule text: the fixture's manifest.json input_schema, the adapter below
"# ---- adapter" in module.py, and the docstring's "Returns" section of ChildDepTaxCredit (to learn what the three
outputs mean: c07220 the child tax credit, odc the credit for other dependents, codtc_limited "Sch 8812 line 12 minus
the nonrefundable amount"). Nothing else from module.py was read.

The adapter makes every qualifying child under 17 (n24 = nu18 = children; no child under 6), gives no other credit
(Schedule 3 lines all zero, so Credit Limit Worksheet A line 1 = tax_before_credits and Worksheet B = 0) and treats
tax_before_credits as Form 1040 line 18. The "exact" input is a modelling switch, not a rule input: the rule always
rounds the excess up to the next $1,000 (Schedule 8812 line 10; 24(b)(1) "for each $1,000 (or fraction thereof)").

Output: {"ctc_cents", "odc_cents", "limited_cents"}, or None where the rule text does not settle it. Schedule 8812
gives ONE nonrefundable figure, line 14, "your child tax credit and credit for other dependents", and never splits it.
So the split is settled only when one of the two credits is zero, or when nothing reduced line 8 (line 11 = 0 and
line 14 = line 12, each credit then being its own line 5 or line 7 amount). Otherwise the reading returns None.
"""

CTC_PER_CHILD = 2000        # 24(h)(2) for 2024; Schedule 8812 (2024) line 5
ODC_PER_DEPENDENT = 500     # 24(h)(4)(A); line 7
THRESHOLD_JOINT, THRESHOLD_OTHER = 400000, 200000   # 24(h)(3); line 9
RATE_PER_1000 = 50          # 24(b)(1) "$50 for each $1,000 (or fraction thereof)"; line 11 "x 5%"


def calc(inp):
    kids, others = inp["qualifying_children"], inp["other_dependents"]
    line5 = kids * CTC_PER_CHILD
    line7 = others * ODC_PER_DEPENDENT
    line8 = line5 + line7
    line9 = THRESHOLD_JOINT if inp["filing_status"] == "married_joint" else THRESHOLD_OTHER
    excess = max(0, inp["agi"] - line9)
    line10 = -(-excess // 1000) * 1000                 # "not a multiple of $1,000, enter the next multiple of $1,000"
    line11 = line10 // 1000 * RATE_PER_1000
    line12 = line8 - line11 if line8 > line11 else 0   # line 12: "Is line 8 more than line 11?" If no, no credits
    line13 = max(0, inp["tax_before_credits"])         # Credit Limit Worksheet A: line 18, less zero Sch. 3 credits
    line14 = min(line12, line13)                       # "smaller of line 12 or line 13"
    limited = line12 - line14                          # Part II-A line 16a: "Subtract line 14 from line 12"
    if line7 == 0:
        ctc, odc = line14, 0
    elif line5 == 0:
        ctc, odc = 0, line14
    elif line11 == 0 and line14 == line12:
        ctc, odc = line5, line7
    else:
        return None                                    # both credits, reduced: the form never splits line 14
    return {"ctc_cents": ctc * 100, "odc_cents": odc * 100, "limited_cents": limited * 100}
