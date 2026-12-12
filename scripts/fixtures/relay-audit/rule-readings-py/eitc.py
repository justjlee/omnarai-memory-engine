"""Rule reading (oracle) for the taxcalc-eitc fixture: the earned income credit, tax year 2024.

Written from the rule text alone, without reading the extracted Tax-Calculator function body. Sources consulted:
  26 U.S.C. 32 (a), (b), (c)(1)(A)-(B), (d), (f)(1), (i)          https://www.law.cornell.edu/uscode/text/26/32
  Rev. Proc. 2023-34 section 3.06 (2024 amounts; $11,600)          https://www.irs.gov/pub/irs-drop/rp-23-34.pdf
  IRS Publication 596 (2024): Rules 3, 6, 10-13, Eligibility
  Checklist limits, EIC Worksheet A, and EIC Table rows used to
  confirm how the table is built (see TABLE_ROWS_CHECKED below)     https://www.irs.gov/pub/irs-prior/p596--2024.pdf
Besides the rule text: the fixture's manifest.json input_schema and the adapter below "# ---- adapter" in module.py
(to learn what each input and the output mean). Nothing else from module.py was read.

Input: the fixture's typed input. Output: {"eitc_cents": int}, or None where the rule text and these inputs do not
settle the answer (an input where the oracle gives None never counts as rule-agreeing).

Two readings are given, because the rule text itself offers two:
  calc_table   (default) - section 32(f)(1): "The amount of the credit allowed by this section shall be determined
                 under tables prescribed by the Secretary." The 2024 EIC Table, rebuilt from its construction.
  calc_formula (option)  - section 32(a)-(b) arithmetic with the Rev. Proc. 2023-34 amounts, no table, to the cent.
Assumptions the inputs cannot express (stated, not decided by the oracle): main home in the United States for more
than half the year, valid SSNs, citizen or resident alien all year, no Form 2555, the taxpayer is not a qualifying
child of another taxpayer (Pub 596 Rules 10 and 13) unless the "dependent" input says otherwise as below.
"""
from fractions import Fraction as F

STATUS = ["single", "married_joint", "married_separate", "head_of_household", "widow"]

# Rev. Proc. 2023-34 section 3.06(1), indexed by min(qualifying children, 3). Percentages: 26 U.S.C. 32(b)(1).
CREDIT_PCT = [F("0.0765"), F("0.34"), F("0.40"), F("0.45")]
PHASEOUT_PCT = [F("0.0765"), F("0.1598"), F("0.2106"), F("0.2106")]
EARNED_INCOME_AMOUNT = [8260, 12390, 17400, 17400]
MAX_CREDIT = [632, 4213, 6960, 7830]
THRESHOLD = {"other": [10330, 22720, 22720, 22720], "joint": [17250, 29640, 29640, 29640]}
COMPLETED = {"other": [18591, 49084, 55768, 59899], "joint": [25511, 56004, 62688, 66819]}
INVESTMENT_INCOME_LIMIT = 11600     # Rev. Proc. 2023-34 3.06(2); Pub 596 Rule 6: "more than $11,600" disqualifies

# Rows of the 2024 EIC Table (Pub 596) that the construction in table_amount reproduces exactly; checked by the tests.
# (at least, but less than, column "other"/"joint", children) -> dollars
TABLE_ROWS_CHECKED = {
    (0, 50, "other", 0): 2, (50, 100, "other", 0): 6, (100, 150, "other", 0): 10, (150, 200, "other", 0): 13,
    (0, 50, "other", 1): 9, (50, 100, "other", 1): 26, (100, 150, "other", 1): 43, (150, 200, "other", 1): 60,
    (8250, 8300, "other", 0): 632, (8250, 8300, "other", 1): 2814, (12350, 12400, "other", 1): 4213,
    (10300, 10350, "other", 0): 632, (10300, 10350, "other", 1): 3511, (10300, 10350, "other", 2): 4130,
    (10300, 10350, "other", 3): 4646, (10350, 10400, "other", 0): 629, (10350, 10400, "joint", 0): 632,
    (17200, 17250, "other", 0): 105, (17200, 17250, "joint", 0): 632, (17200, 17250, "other", 2): 6890,
    (17200, 17250, "other", 3): 7751, (17250, 17300, "other", 0): 101, (17250, 17300, "joint", 0): 630,
    (17300, 17350, "joint", 0): 626, (17350, 17400, "joint", 0): 622, (17350, 17400, "other", 2): 6950,
    (17350, 17400, "other", 3): 7819, (17400, 17450, "other", 0): 89, (17400, 17450, "other", 2): 6960,
    (17400, 17450, "other", 3): 7830, (17400, 17450, "joint", 0): 619,
    (18400, 18450, "other", 0): 13, (18450, 18500, "other", 0): 9, (18500, 18550, "other", 0): 5,
    (18550, 18591, "other", 0): 2,
    (22700, 22750, "other", 1): 4213, (22700, 22750, "joint", 0): 213, (22750, 22800, "other", 1): 4204,
    (22750, 22800, "other", 2): 6948, (22750, 22800, "other", 3): 7818, (22750, 22800, "joint", 0): 209,
    (29600, 29650, "other", 1): 3110, (29600, 29650, "other", 2): 5506, (29600, 29650, "other", 3): 6376,
    (29650, 29700, "other", 1): 3102, (29650, 29700, "joint", 1): 4207, (29650, 29700, "joint", 2): 6953,
    (29650, 29700, "joint", 3): 7823, (30000, 30050, "other", 1): 3046, (30000, 30050, "other", 2): 5422,
    (30000, 30050, "other", 3): 6292, (30000, 30050, "joint", 1): 4151, (30000, 30050, "joint", 2): 6879,
    (30000, 30050, "joint", 3): 7749,
    (49050, 49084, "other", 1): 3, (49050, 49100, "other", 2): 1410, (49050, 49100, "other", 3): 2280,
    (49050, 49100, "joint", 1): 1107, (49050, 49100, "joint", 2): 2867, (49050, 49100, "joint", 3): 3737,
    (59850, 59899, "other", 3): 5, (59850, 59900, "joint", 2): 593, (59850, 59900, "joint", 3): 1463,
    (62650, 62688, "joint", 2): 4, (66800, 66819, "joint", 3): 2,
}


def _half_up(x):
    """Round a Fraction to whole dollars, halves up (the table's rounding: one child, $75 x 34% = $25.50 -> $26)."""
    return int((x + F(1, 2)) // 1)


def _column(fs):
    return "joint" if fs == "married_joint" else "other"


def _gate(inp):
    """Eligibility before any amount. Returns (decided_zero, undecided, n) with n = min(children, 3)."""
    fs, kids = inp["filing_status"], inp["qualifying_children"]
    n = min(kids, 3)
    if inp["earned_income"] <= 0:
        return True, False, n                          # 32(a)(1): a percentage of earned income; none -> no credit
    if inp["investment_income"] > INVESTMENT_INCOME_LIMIT:
        return True, False, n                          # 32(i)(1) as indexed; Pub 596 Rule 6 "more than $11,600"
    if fs == "married_separate":
        if kids == 0:
            return True, False, n                      # 32(d)(1) joint return required; 32(d)(2)(B)(i) needs a child
        return False, True, n                          # 32(d)(2)(B): lived apart / separated? not in the inputs
    if kids == 0:
        if inp["dependent"]:
            return True, False, n                      # 32(c)(1)(A)(ii)(III): not a dependent of another taxpayer
        ages = [inp["age_head"]] + ([inp["age_spouse"]] if fs == "married_joint" else [])
        if not any(25 <= a < 65 for a in ages):
            return True, False, n                      # 32(c)(1)(A)(ii)(II); Pub 596 Rule 11 (either spouse if MFJ)
        return False, False, n
    if inp["dependent"]:
        return False, True, n                          # 32(c)(1)(B) bars a qualifying child of another taxpayer;
                                                       # being a dependent does not say whether one is (undecided)
    return False, False, n


def table_amount(x, column, n):
    """The 2024 EIC Table amount for an income x (whole dollars) - 32(f)(1)-(2) - rebuilt from its construction:
    $50 rows (the last row ends at the completed phaseout amount, as the table's footnotes give it), the credit figured
    at the row's midpoint and rounded to whole dollars, halves up; the row that contains the earned income amount, and
    every row above it, carries the maximum credit; the phaseout starts with the first row whose lower bound is at or
    above the threshold. Reproduces all 65 rows in TABLE_ROWS_CHECKED (the construction is inferred from those rows;
    Pub 596 does not state it)."""
    if x <= 0 or x >= COMPLETED[column][n]:
        return 0                                       # no row below $1; no credit at the completed phaseout or more
    lo = (x // 50) * 50
    hi = min(lo + 50, COMPLETED[column][n])
    mid = F(lo + hi, 2)
    phase_in = F(MAX_CREDIT[n]) if hi > EARNED_INCOME_AMOUNT[n] else min(CREDIT_PCT[n] * mid, F(MAX_CREDIT[n]))
    # 32(a)(2)(B): the phaseout starts in the first row at or above the threshold; the row that contains the threshold
    # still carries the maximum (Table: $22,700-$22,750, one child, $4,213).
    reduction = PHASEOUT_PCT[n] * (mid - THRESHOLD[column][n]) if lo >= THRESHOLD[column][n] else F(0)
    return max(0, _half_up(phase_in - reduction))


def calc_table(inp):
    zero, undecided, n = _gate(inp)
    if undecided:
        return None
    if zero:
        return {"eitc_cents": 0}
    col = _column(inp["filing_status"])
    earned, agi = inp["earned_income"], inp["agi"]
    line2 = table_amount(earned, col, n)               # Worksheet A line 2: the table amount for earned income
    if agi == earned or agi < THRESHOLD[col][n]:       # Worksheet A lines 3-4: same, or below the phaseout start
        return {"eitc_cents": line2 * 100}
    line5 = table_amount(agi, col, n)                  # line 5: the table amount for AGI
    return {"eitc_cents": min(line2, line5) * 100}     # line 6: the smaller; 32(a)(2)(B) "(or, if greater, ...)"


def calc_formula(inp):
    """Option: 32(a)(1)-(2) arithmetic with Rev. Proc. 2023-34 amounts, no table, rounded to the nearest cent;
    an amount exactly half a cent from two cents gives None (no rounding rule in the text).
    32(a)(2)(A) is the credit percentage of the earned income amount; Rev. Proc. 2023-34 prints it rounded as the
    maximum credit ($632, $4,213, $6,960, $7,830), and its completed phaseout amounts follow from the rounded figure."""
    zero, undecided, n = _gate(inp)
    if undecided:
        return None
    if zero:
        return {"eitc_cents": 0}
    col = _column(inp["filing_status"])
    earned, agi = inp["earned_income"], inp["agi"]
    if max(agi, earned) >= COMPLETED[col][n]:
        return {"eitc_cents": 0}                       # Rev. Proc. 2023-34 3.06(1): completed phaseout amount
    a1 = CREDIT_PCT[n] * earned                                                          # 32(a)(1)
    a2 = F(MAX_CREDIT[n]) - PHASEOUT_PCT[n] * max(F(0), F(max(agi, earned)) - THRESHOLD[col][n])   # 32(a)(2)(A)-(B)
    credit = min(a1, a2)                               # 32(a)(2): the (a)(1) amount "shall not exceed" the excess
    if credit <= 0:
        return {"eitc_cents": 0}
    cents = credit * 100
    if cents - (cents // 1) == F(1, 2):
        return None                                    # exactly half a cent: the rule text gives no cent rounding
    return {"eitc_cents": int((cents + F(1, 2)) // 1)}


calc = calc_table
