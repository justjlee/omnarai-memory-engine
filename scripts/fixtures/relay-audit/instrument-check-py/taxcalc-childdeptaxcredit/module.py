"""Standalone extraction of Tax-Calculator `ChildDepTaxCredit` (stdlib only).
Source: PSLmodels/Tax-Calculator taxcalc/calcfunctions.py
Source sha256: 779514bc59518b7cee96e8c79d73965e3d7226568a8cffe5e39a7d3b64a49f2e
Licence: public domain (US) + CC0 1.0 (see repo LICENSE).
Functions (def-line..end-line in source): ChildDepTaxCredit 3290-3441
Decorators removed; callees inlined above the target.
Docstrings kept.
"""
import math


def ChildDepTaxCredit(age_head, age_spouse, nu18, n24, MARS, c00100, XTOT, num,
                      c05800, e07260, CR_ResidentialEnergy_hc,
                      e07300, CR_ForeignTax_hc,
                      c07180,
                      c07230,
                      e07240, CR_RetirementSavings_hc,
                      c07200,
                      CTC_c, CTC_ps, CTC_prt, exact, ODC_c,
                      CTC_c_under6_bonus, nu06,
                      CTC_is_refundable, CTC_include17, ODC_is_refundable,
                      c07220, odc, codtc_limited):
    """
    Computes nonrefundable Child Tax Credit and Credit for Other Dependents
    on Schedule 8812 Part I (and Credit Limit Worksheet A).
    https://www.irs.gov/pub/irs-pdf/f1040s8.pdf

    Parameters
    ----------
    n24: int
        Number of children who are Child-Tax-Credit eligible, one condition
        for which is being under age 17
    MARS: int
        Filing (marital) status. (1=single, 2=joint, 3=separate,
                                  4=household-head, 5=widow(er))
    c00100: float
        Adjusted Gross Income (AGI)
    XTOT: int
        Total number of exemptions for filing unit
    num: int
        2 when MARS is 2 (married filing jointly), otherwise 1
    c05800: float
        Total (regular + AMT) income tax liability before credits
    e07260: float
        Residential energy credit from Form 5695
    CR_ResidentialEnergy_hc: float
        Credit for residential energy haircut
    e07300: float
        Foreign tax credit from Form 1116
    CR_ForeignTax_hc: float
        Credit for foreign tax credit
    c07180: float
        Credit for child and dependent care expenses from Form 2441
    c07230: float
        Education tax credits non-refundable amount from Form 8863
    e07240: float
        Retirement savings contributions credit from Form 8880
    CR_RetirementSavings_hc: float
        Credit for retirement savings haircut
    c07200: float
        Schedule R credit for the elderly and the disabled
    CTC_c: float
        Maximum nonrefundable child tax credit per child
    CTC_ps: list
        Child tax credit phaseout MAGI start
    CTC_prt: float
        Child and dependent tax credit phaseout rate
    exact: int
        Whether or not to do rounding of phaseout fraction
    ODC_c: float
        Maximum nonrefundable other-dependent credit
    CTC_c_under6_bonus: float
        Bonus child tax credit maximum for qualifying children under six
    nu06: int
        Number of dependents under 6 years old
    CTC_is_refundable: bool
        Reform-only switch: line 12 is not limited by tax liability
    CTC_include17: bool
        Reform-only switch: qualifying children are those under 18
    ODC_is_refundable: bool
        Reform-only switch: ODC share of line 12 is not limited by tax
        liability (it is refunded in IITAX)
    c07220: float
        Child tax credit (adjusted) from Form 8812
    odc: float
        Other Dependent Credit
    codtc_limited: float
        Tentative credit not yet absorbed by tax liability (Sch 8812 line 12
        minus the nonrefundable amount); used by AdditionalCTC.

    Returns
    -------
    c07220: float
        Child tax credit (adjusted) from Form 8812
    odc: float
        Other Dependent Credit
    codtc_limited: float
        Tentative credit not yet absorbed by tax liability (Sch 8812 line 12
        minus the nonrefundable amount); used by AdditionalCTC.
    """
    # Sch 8812 lines 1-3: modified AGI (no foreign earned income exclusion)
    modAGI = c00100
    # reform-only: redefine "qualifying child" as under 18 instead of under 17
    if CTC_include17:
        tu18 = int(age_head < 18)   # taxpayer is under age 18
        su18 = int(MARS == 2 and age_spouse < 18)  # spouse is under age 18
        childnum = n24 + max(0, nu18 - tu18 - su18 - n24)
    else:
        childnum = n24
    # Sch 8812 lines 4-5: tentative CTC (plus reform under-6 bonus)
    line5 = CTC_c * childnum + CTC_c_under6_bonus * nu06
    # Sch 8812 lines 6-7: tentative ODC
    line7 = ODC_c * max(0, XTOT - childnum - num)
    # Sch 8812 line 8: sum of tentative CTC and ODC
    line8 = line5 + line7
    # Sch 8812 lines 9-12: phase out using CTC_ps threshold and CTC_prt rate
    if line8 > 0. and modAGI > CTC_ps[MARS - 1]:
        excess = modAGI - CTC_ps[MARS - 1]
        if exact == 1:  # exact calculation as on tax forms
            excess = 1000. * math.ceil(excess / 1000.)
        line12 = max(0., line8 - CTC_prt * excess)
    else:
        line12 = line8
    if line12 > 0.:
        # Credit Limit Worksheet A: cap by c05800 minus other nonrefundable
        # credits already used (Sch 3 lines 1, 2, 3, 4, 5a, 6d)
        clwA_other = (e07300 * (1. - CR_ForeignTax_hc) +         # foreign tax
                      c07180 +                                   # CDCC
                      c07230 +                                   # education
                      e07240 * (1. - CR_RetirementSavings_hc) +  # ret savings
                      e07260 * (1. - CR_ResidentialEnergy_hc) +  # res energy
                      c07200)                                    # Schedule R
        clwA_limit = max(0., c05800 - clwA_other)
        if CTC_is_refundable:  # skip tax-liability cap (as in 2021)
            # 2021 Sch 8812 line 14a: ODC portion comes first; ODC is
            # then limited by tax liability in NonrefundableCredits
            odc = min(line7, line12)
            # 2021 Sch 8812 line 14b: refundable CTC is the remainder
            c07220 = line12 - odc
            codtc_limited = 0.
        elif ODC_is_refundable:  # reform-only: ODC not limited by tax
            # ODC gets its line 7 share of line 12 (the same split as
            # below when line 12 is not tax limited); ODC is then
            # routed to the refundable side in IITAX
            odc = line12 * line7 / line8
            # Sch 8812 line 14 applies only to the CTC share of line 12
            ctc_share = line12 - odc
            c07220 = min(ctc_share, clwA_limit)
            # tentative CTC not absorbed by tax — passed to AdditionalCTC
            codtc_limited = max(0., ctc_share - c07220)
        else:
            # Sch 8812 line 14: smaller of line 12 or Credit Limit Worksheet A
            line14 = min(line12, clwA_limit)
            # split line 14 into CTC portion and ODC portion
            c07220 = line14 * line5 / line8
            odc = max(0., line14 - c07220)
            # tentative credit not absorbed by tax — passed to AdditionalCTC
            codtc_limited = max(0., line12 - line14)
    else:
        c07220 = 0.
        odc = 0.
        codtc_limited = 0.
    return (c07220, odc, codtc_limited)


# Tax year 2024 policy parameters, read from Tax-Calculator's policy_current_law.json at 2361a7c
# with #260's loader (carry-forward rule); whole-dollar values written as integers.
POLICY = {
    "CR_ResidentialEnergy_hc": 0,
    "CR_ForeignTax_hc": 0,
    "CR_RetirementSavings_hc": 0,
    "CTC_c": 2000,
    "CTC_ps": [200000, 400000, 200000, 200000, 200000],
    "CTC_prt": 0.05,
    "ODC_c": 500,
    "CTC_c_under6_bonus": 0,
    "CTC_is_refundable": False,
    "CTC_include17": False,
    "ODC_is_refundable": False,
}

# ---- adapter (written for this check; not Tax-Calculator code): typed input in, the rule's result out in integer cents
STATUS = ["single", "married_joint", "married_separate", "head_of_household", "widow"]

def calc(inp):
    mars = STATUS.index(inp['filing_status']) + 1
    num = 2 if mars == 2 else 1
    kids = inp['qualifying_children']
    out = ChildDepTaxCredit(age_head=40, age_spouse=40 if mars == 2 else 0, nu18=kids, n24=kids, MARS=mars,
                            c00100=float(inp['agi']), XTOT=num + kids + inp['other_dependents'], num=num,
                            c05800=float(inp['tax_before_credits']), e07260=0.0, e07300=0.0, c07180=0.0,
                            c07230=0.0, e07240=0.0, c07200=0.0, exact=int(inp['exact']), nu06=0,
                            c07220=0.0, odc=0.0, codtc_limited=0.0, **POLICY)
    return {'ctc_cents': int(round(out[0] * 100)), 'odc_cents': int(round(out[1] * 100)),
            'limited_cents': int(round(out[2] * 100))}
