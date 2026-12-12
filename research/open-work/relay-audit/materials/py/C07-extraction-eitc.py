"""Standalone extraction of Tax-Calculator `EITC` (stdlib only).
Source: PSLmodels/Tax-Calculator taxcalc/calcfunctions.py
Source sha256: 779514bc59518b7cee96e8c79d73965e3d7226568a8cffe5e39a7d3b64a49f2e
Licence: public domain (US) + CC0 1.0 (see repo LICENSE).
Functions (def-line..end-line in source): EITCamount 3003-3053, EITC 3057-3286
Decorators removed; callees inlined above the target.
Docstrings kept.
"""


def EITCamount(basic_frac, phasein_rate, earnings, max_amount,
               phaseout_start, agi, phaseout_rate):
    """
    Returns the EIC Worksheet A (or B) line 6 amount: the smaller of
    the earned-income-based credit (line 2, an EIC-Table lookup keyed
    on earnings) and the AGI-based credit (line 5, the same lookup
    keyed on AGI when AGI exceeds the phaseout start).

    The trapezoidal credit schedule is:
      - phase-in:  phasein_rate * earnings
      - plateau:   max_amount
      - phase-out: max_amount - phaseout_rate * (max(earnings, AGI) - ps)

    English parameter names are used because the EIC Table is published
    rather than the algebraic formula; `basic_frac` is a reform-only
    knob (0 under current law) that shifts the schedule so a fraction
    of `max_amount` is paid at zero earnings.

    Parameters
    ----------
    basic_frac: float
        Fraction of maximum earned income credit paid at zero earnings
        (reform-only; 0 under current law)
    phasein_rate: float
        Earned income credit phasein rate (EIC Table phase-in slope)
    earnings: float
        Earned income for filing unit (EIC Worksheet A line 1)
    max_amount: float
        Maximum earned income credit (EIC Table plateau)
    phaseout_start: float
        Earned income credit phaseout start (EIC Worksheet A line 3
        threshold; AGI/earnings at which line 5 begins to bite)
    agi: float
        Adjusted Gross Income (Form 1040 line 11; EIC Worksheet A
        line 3) — the worksheet uses AGI rather than earnings to
        compute line 5 when AGI exceeds line 4
    phaseout_rate: float
        Earned income credit phaseout rate (EIC Table phase-out slope)

    Returns
    -------
    eitc: float
        Earned Income Credit (EIC Worksheet A line 6)
    """
    eitc = min((basic_frac * max_amount +
                (1.0 - basic_frac) * phasein_rate * earnings), max_amount)
    if earnings > phaseout_start or agi > phaseout_start:
        eitcx = max(0., (max_amount - phaseout_rate *
                         max(0., max(earnings, agi) - phaseout_start)))
        eitc = min(eitc, eitcx)
    return eitc


def EITC(eitc_claim_prob_min, eitc_claim_prob_scale, credit_claim_urn,
         MARS, DSI, c00100, e00300, e00400, e00600, c01000, e01100,
         e02000, e26270, age_head, age_spouse, earned, earned_p, earned_s, EIC,
         EITC_ps, EITC_MinEligAge, EITC_MaxEligAge, EITC_ps_addon_MarriedJ,
         EITC_rt, EITC_c, EITC_prt, EITC_basic_frac,
         EITC_InvestIncome_c, EITC_excess_InvestIncome_rt,
         EITC_indiv, EITC_sep_filers_elig, c59660):
    """
    Computes Earned Income Tax Credit (Form 1040 line 27a).

    Implements EIC Worksheet A (Form 1040 instructions) and the Pub 596
    "Rules If You Have a Qualifying Child" / "Rules If You Do Not Have
    a Qualifying Child" eligibility tests.  Schedule EIC supplies the
    qualifying-child count (the `EIC` Records variable); per-child
    EITC parameters (`EITC_rt`/`EITC_c`/`EITC_prt`/`EITC_ps`) are
    length-5 lists indexed by `EIC` ∈ {0, 1, 2, 3, 4} with index 4
    cloned from 3 to encode the "3 or more" plateau.

    EIC Worksheet B (for filers with self-employment income) is not
    represented separately because Tax-Calculator's `earned` input
    (built by `EI_PayrollTax`) already includes net SE earnings, so
    Worksheets A and B collapse to a single `EITCamount` call.

    Body sections (mirroring the worksheet + Pub 596):
      (A) EIC Worksheet A credit amount (filing-unit, or reform-only
          per-spouse under `EITC_indiv`).  MFJ adds
          `EITC_ps_addon_MarriedJ[EIC]` to the phaseout start.
      (B) Pub 596 Rule 11: childless filer must be age
          `EITC_MinEligAge`-`EITC_MaxEligAge` (current law 25-64;
          age == 0 in the data is treated as eligible).  Applies only
          when EIC == 0; for MFJ either spouse meeting the age test
          qualifies.
      (C) Pub 596 Rule 3 (MFS) and Rules 10 and 12 (dependents).
          MFS eligibility tracks IRC §32(d) as amended by ARPA 2021
          §9621 via `EITC_sep_filers_elig` (false 2013-2020, true
          2021+), which applies only to MFS filers with a qualifying
          child (EIC > 0); childless MFS filers are never eligible.
          The separated-spouse test is not modeled, so every MFS
          filer with a qualifying child is treated as meeting it when
          `EITC_sep_filers_elig` is true.  DSI==1 is treated as
          disqualifying.  For childless filers this is exact (Rule 12,
          IRC §32(c)(1)(A)(ii)(III): cannot be another's dependent).
          For filers with a qualifying child, the actual test is
          Rule 10 (cannot be a qualifying child of another taxpayer,
          IRC §32(c)(1)(B)), which the data cannot identify directly;
          DSI==1 approximates it (a filer claimed as a qualifying
          relative is not barred by Rule 10).
      (D) Pub 596 Rule 6: investment-income cliff (IRC §32(i)).
          Investment income = taxable interest (`e00300`) + tax-exempt
          interest (`e00400`) + ordinary dividends (`e00600`) + net
          capital gain (`max(0, c01000 + e01100)`, which is Form 1040
          line 7 if more than zero) + net non-passive rents and
          royalties (`max(0, e02000 - e26270)`, removing Sch E
          partnership/S-corp).  The form's hard cliff at
          `EITC_InvestIncome_c` ($11,950 for 2025) is modeled as a
          smooth phaseout at `EITC_excess_InvestIncome_rt` (default
          9e+99 → behaviorally identical to the cliff).
      (E) Model-specific claiming approximation: see details below.
          No form analogue.

    Downstream: `c59660` is the records-bound EITC amount consumed by
    `IITAX` (Form 1040 line 27a, refundable credit) and reported in
    `taxcalc/cli/input_data_tests/tests.sh` baseline `*.tables`.

    Parameters
    ----------
    eitc_claim_prob_min: float
        See Section E logic and comments (no form analogue)
    eitc_claim_prob_scale: float
        See Section E logic and comments (no form analogue)
    credit_claim_urn: float
        See Section E logic and comments (no form analogue)
    MARS: int
        Filing (marital) status (1=single, 2=joint, 3=separate,
                                 4=household-head, 5=widow(er))
    DSI: int
        1 if claimed as dependent on another return, otherwise 0
        (Pub 596 Rules 10 and 12)
    EIC: int
        Number of EIC qualifying children (from Schedule EIC,
        capped at 3 for parameter-lookup purposes; values up to 4
        are accepted but mapped to the index-4 entry which clones
        index 3)
    c00100: float
        Adjusted Gross Income (Form 1040 line 11; EIC Worksheet A
        line 3)
    e00300: float
        Taxable interest income (investment-income component)
    e00400: float
        Tax-exempt interest income (investment-income component;
        IRC §32(i)(2)(B))
    e00600: float
        Ordinary dividends included in AGI (investment-income
        component)
    c01000: float
        Capital-loss-limited Schedule D total (Sch D line 21;
        investment income uses `max(0, c01000 + e01100)` — only net
        gain per IRC §32(i)(2)(D))
    e01100: float
        Capital gain distributions reported directly on Form 1040
        line 7 by filers not required to file Sch D (investment-income
        component)
    e02000: float
        Schedule E total rental, royalty, partnership, S-corp,
        etc., income/loss
    e26270: float
        Schedule E combined partnership and S-corp net income/loss
        (subtracted from `e02000` to leave net rents and royalties)
    age_head: int
        Age in years of taxpayer (primary adult); 0 in the data
        means unknown and is treated as eligible
    age_spouse: int
        Age in years of spouse (secondary adult, if present); 0 means
        unknown / no spouse
    earned: float
        Earned income for filing unit (EIC Worksheet A/B line 1;
        already includes net SE earnings via `EI_PayrollTax`)
    earned_p: float
        Earned income for taxpayer (used only for reform-only
        `EITC_indiv` per-spouse EITC)
    earned_s: float
        Earned income for spouse (used only for reform-only
        `EITC_indiv` per-spouse EITC)
    EITC_ps: list
        EIC-indexed phaseout start (EIC Worksheet A line 3 threshold)
    EITC_MinEligAge: int
        Minimum age for childless EITC eligibility (Pub 596 Rule 11;
        25 under current law)
    EITC_MaxEligAge: int
        Maximum age for childless EITC eligibility (Pub 596 Rule 11;
        64 under current law)
    EITC_ps_addon_MarriedJ: list
        EIC-indexed addition to the phaseout start for MFJ filers
        (= EIC-Table MFJ threshold − single threshold)
    EITC_rt: list
        EIC-indexed phasein rate
    EITC_c: list
        EIC-indexed maximum credit (EIC Table plateau)
    EITC_prt: list
        EIC-indexed phaseout rate
    EITC_basic_frac: float
        Reform-only fraction of `EITC_c` paid at zero earnings;
        default 0 (inert under current law)
    EITC_InvestIncome_c: float
        Investment-income ceiling (IRC §32(i); $11,950 for 2025)
    EITC_excess_InvestIncome_rt: float
        Rate at which the EITC is reduced per dollar of investment
        income above `EITC_InvestIncome_c`; default 9e+99 makes the
        smooth phaseout behaviorally equivalent to the form's hard
        cliff
    EITC_indiv: bool
        Reform-only: if true, MFJ EITC is computed per spouse on
        individual earnings and summed; default false (filing-unit
        EITC per the form)
    EITC_sep_filers_elig: bool
        Eligibility of MFS filers with a qualifying child (Pub 596
        Rule 3 / IRC §32(d) as amended by ARPA 2021 §9621); false
        2013-2020, true 2021+; childless MFS filers are always
        ineligible regardless of this parameter
    c59660: float
        Records-bound EITC amount (input, overwritten)

    Returns
    -------
    c59660: float
        Earned Income Tax Credit (Form 1040 line 27a)
    """
    # pylint: disable=too-many-branches

    # ---------------- (A) EIC Worksheet A: credit amount -------------
    phasein_rate = EITC_rt[EIC]
    max_amount = EITC_c[EIC]
    phaseout_rate = EITC_prt[EIC]
    po_start = EITC_ps[EIC]
    if MARS == 2:
        po_start += EITC_ps_addon_MarriedJ[EIC]

    if MARS == 2 and EITC_indiv:
        # reform-only: per-spouse EITC instead of filing-unit EITC
        eitc_p = EITCamount(EITC_basic_frac, phasein_rate, earned_p,
                            max_amount, po_start, earned_p, phaseout_rate)
        eitc_s = EITCamount(EITC_basic_frac, phasein_rate, earned_s,
                            max_amount, po_start, earned_s, phaseout_rate)
        eitc = eitc_p + eitc_s
    else:
        eitc = EITCamount(EITC_basic_frac, phasein_rate, earned,
                          max_amount, po_start, c00100, phaseout_rate)

    # ---------------- (B) Pub 596 Rule 11: childless age test --------
    # Filer (or, for MFJ, either spouse) with no qualifying children
    # must be in [EITC_MinEligAge, EITC_MaxEligAge] (25-64 under
    # current law).  age == 0 in the data is treated as eligible.
    if EIC == 0:
        h_age_elig = EITC_MinEligAge <= age_head <= EITC_MaxEligAge
        h_ok = age_head == 0 or h_age_elig
        if MARS == 2:
            s_age_elig = EITC_MinEligAge <= age_spouse <= EITC_MaxEligAge
            s_ok = age_spouse == 0 or s_age_elig
            if not (h_ok or s_ok):
                eitc = 0.
        else:
            if not h_ok:
                eitc = 0.
    c59660 = eitc

    # ---------------- (C) Pub 596 Rules 3 (MFS) and 10/12 (dependent) -
    if (MARS == 3 and (EIC == 0 or not EITC_sep_filers_elig)) or DSI == 1:
        c59660 = 0.

    # ---------------- (D) Pub 596 Rule 6: investment-income cliff ----
    # IRC §32(i): no EITC if investment income exceeds the ceiling.
    # Modeled as a smooth phaseout; with EITC_excess_InvestIncome_rt
    # default 9e+99 the reduction immediately drives c59660 to 0.
    if c59660 > 0.:
        invinc = (e00400 + e00300 + e00600 +
                  max(0., c01000 + e01100) + max(0., (e02000 - e26270)))
        if invinc > EITC_InvestIncome_c:
            red = EITC_excess_InvestIncome_rt * (invinc - EITC_InvestIncome_c)
            c59660 = max(0., c59660 - red)

    # ---------------- (E) Credit claiming logic ----
    if c59660 > 0.:
        # Not on the form: credit claiming logic that uses claiming probability
        # (eitc_claim_prob_scale=9e99 implies always claim credit)
        unscaled_prob = max(eitc_claim_prob_min, c59660 / max_amount)
        prob = eitc_claim_prob_scale * unscaled_prob
        if credit_claim_urn >= prob:
            c59660 = 0.

    return c59660


# Tax year 2024 policy parameters, read from Tax-Calculator's policy_current_law.json at 2361a7c
# with #260's loader (carry-forward rule); whole-dollar values written as integers.
POLICY = {
    "eitc_claim_prob_min": 0.4,
    "eitc_claim_prob_scale": 1.03,
    "EITC_ps": [10330, 22720, 22720, 22720, 22720],
    "EITC_MinEligAge": 25,
    "EITC_MaxEligAge": 64,
    "EITC_ps_addon_MarriedJ": [6920, 6920, 6920, 6920, 6920],
    "EITC_rt": [0.0765, 0.34, 0.4, 0.45, 0.45],
    "EITC_c": [632, 4213, 6960, 7830, 7830],
    "EITC_prt": [0.0765, 0.1598, 0.2106, 0.2106, 0.2106],
    "EITC_basic_frac": 0,
    "EITC_InvestIncome_c": 11600,
    "EITC_excess_InvestIncome_rt": 9e+99,
    "EITC_indiv": False,
    "EITC_sep_filers_elig": True,
}

# ---- adapter (written for this check; not Tax-Calculator code): typed input in, the rule's result out in integer cents
STATUS = ["single", "married_joint", "married_separate", "head_of_household", "widow"]

def calc(inp):
    out = EITC(credit_claim_urn=0.0, MARS=STATUS.index(inp['filing_status']) + 1, DSI=int(inp['dependent']),
               c00100=float(inp['agi']), e00300=float(inp['investment_income']), e00400=0.0, e00600=0.0,
               c01000=0.0, e01100=0.0, e02000=0.0, e26270=0.0, age_head=inp['age_head'],
               age_spouse=inp['age_spouse'], earned=float(inp['earned_income']), earned_p=0.0, earned_s=0.0,
               EIC=inp['qualifying_children'], c59660=0.0, **POLICY)
    return {'eitc_cents': int(round(out * 100))}
