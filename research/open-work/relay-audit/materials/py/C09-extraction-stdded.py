"""Standalone extraction of Tax-Calculator `StdDed` (stdlib only).
Source: PSLmodels/Tax-Calculator taxcalc/calcfunctions.py
Source sha256: 779514bc59518b7cee96e8c79d73965e3d7226568a8cffe5e39a7d3b64a49f2e
Licence: public domain (US) + CC0 1.0 (see repo LICENSE).
Functions (def-line..end-line in source): StdDed 1516-1626
Decorators removed; callees inlined above the target.
Docstrings kept.
"""


def StdDed(DSI, earned, STD, age_head, age_spouse, STD_Aged, STD_Dep,
           STD_Dep_earned_add, MARS, MIDR, blind_head, blind_spouse, standard,
           e19800, STD_charity_ded_nonitemizers_max):
    """
    Computes standard deduction (Form 1040 line 12).

    Mirrors the "Standard Deduction for—" chart on Form 1040 line 12 and
    the "Standard Deduction Worksheet for Dependents" in the 2025 Form
    1040 instructions. The body is split into four sections:

    1. MFS-and-spouse-itemizes override (line-12 chart bullet 3): if the
       filer files married-separately and the spouse itemizes, the
       standard deduction is zero (filer must itemize).
    2. Basic standard deduction: either the dependent-worksheet amount
       (if claimed as a dependent) or the line-12 chart's STD[MARS-1].
       The dependent worksheet caps the deduction at STD[MARS-1] but
       floors it at max(earned + STD_Dep_earned_add, STD_Dep).
    3. Aged/blind add-on: STD_Aged[MARS-1] per checked box (filer 65+,
       filer blind, spouse 65+, spouse blind). Spouse boxes only count
       for MFJ filers.
    4. Cash-charity-deduction add-on for nonitemizers active under
       CARES (2020-21) and OBBBA (2026-).

    The Records-bound output is `standard` (Form 1040 line 12);
    downstream `TaxInc` consumes it into Form 1040 line 14.

    Parameters
    -----
    DSI: int
        1 if claimed as dependent on another return; otherwise 0
        (selects the dependent worksheet branch)
    earned: float
        Earned income for filing unit (dependent worksheet line 1)
    STD: list
        Per-MARS basic standard deduction (Form 1040 line-12 chart;
        dependent worksheet line 6 / line-12 chart cap)
    age_head: int
        Age in years of taxpayer (≥65 → check filer aged box)
    age_spouse: int
        Age in years of spouse (≥65 → check spouse aged box; MFJ only)
    STD_Aged: list
        Per-MARS additional standard deduction per checked box
        (per-box amount on the line-12 chart for aged/blind)
    STD_Dep: float
        Minimum dependent standard deduction (worksheet line 4)
    STD_Dep_earned_add: float
        Earned-income additional amount in the dependent worksheet
        (worksheet line 2)
    MARS: int
        Filing (marital) status. (1=single, 2=joint, 3=separate,
                                  4=household-head, 5=widow(er))
    MIDR: int
        1 if separately filing spouse itemizes, 0 otherwise
        (only meaningful when MARS=3)
    blind_head: int
        1 if taxpayer is blind, 0 otherwise (filer blind box)
    blind_spouse: int
        1 if spouse is blind, 0 otherwise (spouse blind box; MFJ only)
    standard: float
        Records-bound output: standard deduction (zero for itemizers)
    e19800: float
        Schedule A line 11 cash charitable contributions
    STD_charity_ded_nonitemizers_max: list
        Per-MARS ceiling amount (in dollars) on the nonitemizer
        cash charitable contributions deduction

    Returns
    -------
    standard: float
        Standard deduction (zero for itemizers)
    """
    # ----------------------------------------------------------------
    # MFS-and-spouse-itemizes override (Form 1040 line-12 instructions:
    # "Married filing separately and your spouse itemizes deductions").
    # Implementation invariant: MIDR=1 only occurs when MARS=3.
    # ----------------------------------------------------------------
    if MARS == 3 and MIDR == 1:
        standard = 0.
        return standard
    # ----------------------------------------------------------------
    # Basic standard deduction: dependent worksheet if claimed as a
    # dependent, otherwise the Form 1040 line-12 chart value.
    # ----------------------------------------------------------------
    std_basic = STD[MARS - 1]                       # line-12 chart cap
    if DSI == 1:
        # Dependent Std Ded Worksheet:
        # line 3 = earned + STD_Dep_earned_add  (worksheet lines 1+2)
        # line 5 = max(line 3, STD_Dep)         (worksheet lines 4-5)
        # line 7 = min(line 5, STD[MARS-1])     (worksheet line 7)
        basic_stded = min(std_basic,
                          max(earned + STD_Dep_earned_add, STD_Dep))
    else:
        basic_stded = std_basic
    # ----------------------------------------------------------------
    # Aged/blind add-on (line-12 chart): one STD_Aged box per
    # 65+/blind condition on filer; spouse boxes only count for MFJ.
    # ----------------------------------------------------------------
    num_extra_stded = blind_head
    if age_head >= 65:
        num_extra_stded += 1
    if MARS == 2:
        num_extra_stded += blind_spouse
        if age_spouse >= 65:
            num_extra_stded += 1
    extra_stded = num_extra_stded * STD_Aged[MARS - 1]
    standard = basic_stded + extra_stded
    # ----------------------------------------------------------------
    # Cash-charity-deduction add-on for nonitemizers
    # ----------------------------------------------------------------
    standard += min(e19800, STD_charity_ded_nonitemizers_max[MARS - 1])
    return standard


# Tax year 2024 policy parameters, read from Tax-Calculator's policy_current_law.json at 2361a7c
# with #260's loader (carry-forward rule); whole-dollar values written as integers.
POLICY = {
    "STD": [14600, 29200, 14600, 21900, 29200],
    "STD_Aged": [1950, 1550, 1550, 1950, 1550],
    "STD_Dep": 1300,
    "STD_Dep_earned_add": 450,
    "STD_charity_ded_nonitemizers_max": [0, 0, 0, 0, 0],
}

# ---- adapter (written for this check; not Tax-Calculator code): typed input in, the rule's result out in integer cents
STATUS = ["single", "married_joint", "married_separate", "head_of_household", "widow"]

def calc(inp):
    out = StdDed(DSI=int(inp['dependent']), earned=float(inp['earned_income']),
                 age_head=inp['age_head'], age_spouse=inp['age_spouse'],
                 MARS=STATUS.index(inp['filing_status']) + 1, MIDR=int(inp['spouse_itemizes']),
                 blind_head=int(inp['blind_head']), blind_spouse=int(inp['blind_spouse']),
                 standard=0.0, e19800=0.0, **POLICY)
    return {'standard_deduction_cents': int(round(out * 100))}
