"""Rule reading (oracle) for the taxcalc-stdded fixture: the standard deduction, tax year 2024.

Written from the rule text alone, without reading the extracted Tax-Calculator function body. Sources consulted:
  26 U.S.C. 63(c)(1)-(3), (5)-(7) and (f)(1)-(3)                      https://www.law.cornell.edu/uscode/text/26/63
  Rev. Proc. 2023-34 section 3.15 (2024 amounts)                       https://www.irs.gov/pub/irs-drop/rp-23-34.pdf
  Form 1040 instructions (2024), line 12: the chart for people born
  before January 2, 1960, or blind; the Standard Deduction Worksheet
  for Dependents; the spouse box rule for married filing separately;
  "spouse itemizes"; when a person is considered age 65                https://www.irs.gov/pub/irs-prior/i1040gi--2024.pdf
Besides the rule text: the fixture's manifest.json input_schema and the adapter below "# ---- adapter" in module.py.
Nothing else from module.py was read.

Output: {"standard_deduction_cents": int}, or None where the rule text and these inputs do not settle it.
Assumptions the inputs cannot express: no nonresident alien, no short-period return (63(c)(6)(B)-(C)); age_head and
age_spouse are ages at the end of 2024 (the "day before the 65th birthday" rule moves only a 1 January 1960 birthday,
which an integer age cannot show).
"""

BASIC = {"single": 14600, "married_separate": 14600, "married_joint": 29200, "widow": 29200,
         "head_of_household": 21900}                     # Rev. Proc. 2023-34 3.15(1); 63(c)(2), (7)
DEPENDENT_FLOOR, DEPENDENT_ADD = 1300, 450               # 3.15(2); 63(c)(5); Worksheet for Dependents line 2
ADDITIONAL_MARRIED, ADDITIONAL_UNMARRIED = 1550, 1950    # 3.15(3); 63(f)(1)-(3)


def calc(inp):
    fs = inp["filing_status"]
    if fs == "married_separate" and inp["spouse_itemizes"]:
        return {"standard_deduction_cents": 0}             # 63(c)(6)(A); 1040 instructions "Spouse itemizes"
    basic = BASIC[fs]
    if inp["dependent"]:                                   # 63(c)(5); Worksheet for Dependents lines 2-4a
        basic = min(basic, max(DEPENDENT_FLOOR, inp["earned_income"] + DEPENDENT_ADD))
    boxes = (inp["age_head"] >= 65) + inp["blind_head"]    # 63(f)(1)(A), (f)(2)(A)
    spouse_boxes = (inp["age_spouse"] >= 65) + inp["blind_spouse"]
    if fs == "married_joint":
        boxes += spouse_boxes                              # 63(f)(1)(B), (f)(2)(B); chart counts spouse on a joint return
    elif fs == "married_separate" and spouse_boxes:
        return None                                        # spouse box counts only if the spouse had no income, files no
                                                           # return and is no one's dependent: not in the inputs
    per_box = ADDITIONAL_UNMARRIED if fs in ("single", "head_of_household") else ADDITIONAL_MARRIED   # 63(f)(3)
    return {"standard_deduction_cents": (basic + boxes * per_box) * 100}
