#!/usr/bin/env python3
"""Tests for the three rule readings (round 28 item 9A): a fixed input per branch with the value its clause gives,
worked by hand in the comment; the 2024 EIC Table rows and Form 1040 line 12 chart rows the readings must reproduce;
and one end-to-end plant with the reading as oracle (every witness rule-agreeing). $0, no network.

  python3 -I scripts/test_relay_audit_py_readings.py
"""
import importlib.util
import json
import os
import unittest

HERE = os.path.dirname(os.path.realpath(__file__))
RD = os.path.join(HERE, "fixtures", "relay-audit", "rule-readings-py")
FX = os.path.join(HERE, "fixtures", "relay-audit", "instrument-check-py")


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


eitc = _load("reading_eitc", os.path.join(RD, "eitc.py"))
ctc = _load("reading_ctc", os.path.join(RD, "childdeptaxcredit.py"))
std = _load("reading_std", os.path.join(RD, "stdded.py"))
ra = _load("relay_audit_py", os.path.join(HERE, "lib", "relay_audit_py.py"))


def E(fs="single", kids=1, earned=10000, agi=None, inv=0, dep=False, head=30, spouse=30):
    return {"filing_status": fs, "dependent": dep, "qualifying_children": kids, "earned_income": earned,
            "agi": earned if agi is None else agi, "investment_income": inv, "age_head": head, "age_spouse": spouse}


def C(fs="single", kids=1, others=0, agi=100000, tax=10000, exact=True):
    return {"filing_status": fs, "qualifying_children": kids, "other_dependents": others, "agi": agi,
            "tax_before_credits": tax, "exact": exact}


def S(fs="single", dep=False, earned=0, head=40, spouse=40, bh=False, bs=False, item=False):
    return {"filing_status": fs, "dependent": dep, "earned_income": earned, "age_head": head, "age_spouse": spouse,
            "blind_head": bh, "blind_spouse": bs, "spouse_itemizes": item}


class EitcTable(unittest.TestCase):
    def test_table_rows(self):
        # Pub 596 (2024) EIC Table: 65 rows across all eight columns, every whole dollar in each row
        for (lo, hi, col, n), want in eitc.TABLE_ROWS_CHECKED.items():
            for x in range(max(lo, 1), hi):
                self.assertEqual(eitc.table_amount(x, col, n), want, (lo, hi, col, n, x))

    def test_no_earned_income(self):            # 32(a)(1): a percentage of earned income
        self.assertEqual(eitc.calc(E(earned=0, agi=0)), {"eitc_cents": 0})

    def test_investment_income(self):           # Rev. Proc. 2023-34 3.06(2); Pub 596 Rule 6 "more than $11,600"
        self.assertEqual(eitc.calc(E(inv=11601)), {"eitc_cents": 0})
        self.assertEqual(eitc.calc(E(earned=10000, inv=11600)), {"eitc_cents": 340900})   # row 10,000-10,050: 34% x 10,025 = 3,408.50 -> $3,409

    def test_married_separate(self):            # 32(d)(1); 32(d)(2)(B) needs a child and facts the inputs lack
        self.assertEqual(eitc.calc(E(fs="married_separate", kids=0)), {"eitc_cents": 0})
        self.assertIsNone(eitc.calc(E(fs="married_separate", kids=1)))

    def test_no_child_dependent(self):          # 32(c)(1)(A)(ii)(III)
        self.assertEqual(eitc.calc(E(kids=0, earned=5000, dep=True)), {"eitc_cents": 0})

    def test_no_child_age(self):                # 32(c)(1)(A)(ii)(II); Pub 596 Rule 11 (either spouse on a joint return)
        self.assertEqual(eitc.calc(E(kids=0, earned=5000, head=24)), {"eitc_cents": 0})
        self.assertEqual(eitc.calc(E(kids=0, earned=5000, head=65)), {"eitc_cents": 0})
        # row 5,000-5,050, midpoint 5,025 x 7.65% = 384.41 -> $384
        self.assertEqual(eitc.calc(E(fs="married_joint", kids=0, earned=5000, head=70, spouse=30)), {"eitc_cents": 38400})
        self.assertEqual(eitc.calc(E(fs="head_of_household", kids=0, earned=5000, head=70, spouse=30)), {"eitc_cents": 0})

    def test_dependent_with_child_undecided(self):   # 32(c)(1)(B): the inputs do not say "qualifying child of another"
        self.assertIsNone(eitc.calc(E(dep=True)))

    def test_phase_in(self):                    # Worksheet A line 2: row 8,250-8,300, one child -> $2,814
        self.assertEqual(eitc.calc(E(earned=8275, agi=8275)), {"eitc_cents": 281400})

    def test_agi_below_threshold(self):         # Worksheet A line 4: AGI under $22,720 -> line 2 (row of 12,390 -> max)
        self.assertEqual(eitc.calc(E(earned=12390, agi=22000)), {"eitc_cents": 421300})

    def test_agi_phaseout_smaller(self):        # lines 5-6: AGI row 30,000-30,050 -> $3,046 < $4,213
        self.assertEqual(eitc.calc(E(earned=12390, agi=30025)), {"eitc_cents": 304600})

    def test_joint_column(self):                # 32(b)(2)(B): row 30,000-30,050 MFJ one child -> $4,151
        self.assertEqual(eitc.calc(E(fs="married_joint", earned=30010, agi=30010)), {"eitc_cents": 415100})

    def test_completed_phaseout(self):          # Rev. Proc. 3.06(1); Table footnote: $5 below $59,899, none at it
        self.assertEqual(eitc.calc(E(kids=3, earned=30000, agi=59899)), {"eitc_cents": 0})
        self.assertEqual(eitc.calc(E(kids=3, earned=30000, agi=59898)), {"eitc_cents": 500})


class EitcFormula(unittest.TestCase):
    def test_min_of_a1_and_a2(self):            # 32(a)(1)-(2): min(40% x 17,249, 6,960 - 21.06% x 12,028) = 4,426.9032
        self.assertEqual(eitc.calc_formula(E(fs="head_of_household", kids=2, earned=17249, agi=34748)), {"eitc_cents": 442690})

    def test_phase_in_only(self):               # 32(a)(1): 34% x 5,001 = 1,700.34
        self.assertEqual(eitc.calc_formula(E(earned=5001)), {"eitc_cents": 170034})

    def test_half_cent_undecided(self):         # 632 - 7.65% x 5,470 = 213.545: no cent rounding in the text
        self.assertIsNone(eitc.calc_formula(E(fs="married_joint", kids=0, earned=22720, agi=17820)))

    def test_completed(self):                   # Rev. Proc. 3.06(1): none at $59,899 or more
        self.assertEqual(eitc.calc_formula(E(kids=3, earned=53560, agi=59899)), {"eitc_cents": 0})

    def test_gate_shared(self):                 # the same eligibility gate as the table reading
        self.assertIsNone(eitc.calc_formula(E(dep=True)))
        self.assertEqual(eitc.calc_formula(E(inv=20000)), {"eitc_cents": 0})


class ChildDep(unittest.TestCase):
    def test_no_reduction(self):                # lines 5, 8, 14: 2 x $2,000, tax $10,000
        self.assertEqual(ctc.calc(C(kids=2)), {"ctc_cents": 400000, "odc_cents": 0, "limited_cents": 0})

    def test_round_up_to_1000(self):            # line 10: $1 over -> $1,000 -> line 11 $50 -> line 12 $1,950
        self.assertEqual(ctc.calc(C(agi=200001, tax=5000)), {"ctc_cents": 195000, "odc_cents": 0, "limited_cents": 0})

    def test_exact_flag_ignored(self):          # the rule always rounds up; "exact" is not a rule input
        self.assertEqual(ctc.calc(C(agi=200001, tax=5000, exact=False)), ctc.calc(C(agi=200001, tax=5000, exact=True)))

    def test_joint_threshold(self):             # line 9: $400,000 joint
        self.assertEqual(ctc.calc(C(fs="married_joint", agi=400000)), {"ctc_cents": 200000, "odc_cents": 0, "limited_cents": 0})
        self.assertEqual(ctc.calc(C(fs="married_joint", agi=400500)), {"ctc_cents": 195000, "odc_cents": 0, "limited_cents": 0})

    def test_tax_limit(self):                   # line 13-14 and 16a: 4,000 vs tax 1,500 -> 1,500 and 2,500 left
        self.assertEqual(ctc.calc(C(kids=2, tax=1500)), {"ctc_cents": 150000, "odc_cents": 0, "limited_cents": 250000})

    def test_line12_zero(self):                 # line 12: $60,000 over -> $3,000 >= $2,000 -> no credit
        self.assertEqual(ctc.calc(C(agi=260000)), {"ctc_cents": 0, "odc_cents": 0, "limited_cents": 0})

    def test_odc_only(self):                    # 24(h)(4); line 7: 2 x $500
        self.assertEqual(ctc.calc(C(kids=0, others=2)), {"ctc_cents": 0, "odc_cents": 100000, "limited_cents": 0})

    def test_both_unreduced(self):              # each credit is its own line 5 / line 7 amount
        self.assertEqual(ctc.calc(C(kids=1, others=1, agi=50000, tax=9000)), {"ctc_cents": 200000, "odc_cents": 50000, "limited_cents": 0})

    def test_both_reduced_undecided(self):      # the form never splits line 14
        self.assertIsNone(ctc.calc(C(kids=1, others=1, tax=1000)))
        self.assertIsNone(ctc.calc(C(kids=1, others=1, agi=210000)))


class StdDed(unittest.TestCase):
    CHART = [("single", 1, 16550), ("single", 2, 18500), ("married_joint", 1, 30750), ("married_joint", 2, 32300),
             ("married_joint", 3, 33850), ("married_joint", 4, 35400), ("widow", 1, 30750), ("widow", 2, 32300),
             ("head_of_household", 1, 23850), ("head_of_household", 2, 25800), ("married_separate", 1, 16150),
             ("married_separate", 2, 17700)]

    def test_basic(self):                       # Rev. Proc. 2023-34 3.15(1)
        for fs, want in (("single", 14600), ("married_separate", 14600), ("married_joint", 29200), ("widow", 29200),
                         ("head_of_household", 21900)):
            self.assertEqual(std.calc(S(fs=fs)), {"standard_deduction_cents": want * 100})

    def test_chart(self):                       # Form 1040 (2024) line 12 chart, boxes on the taxpayer (and spouse if joint)
        for fs, boxes, want in self.CHART:
            head_aged, head_blind = boxes >= 1, boxes >= 2
            sp_aged, sp_blind = boxes >= 3, boxes >= 4
            inp = S(fs=fs, head=70 if head_aged else 40, bh=head_blind, spouse=70 if sp_aged else 40, bs=sp_blind)
            self.assertEqual(std.calc(inp), {"standard_deduction_cents": want * 100}, (fs, boxes))

    def test_spouse_itemizes(self):             # 63(c)(6)(A): married filing separately only
        self.assertEqual(std.calc(S(fs="married_separate", item=True)), {"standard_deduction_cents": 0})
        self.assertEqual(std.calc(S(fs="single", item=True)), {"standard_deduction_cents": 1460000})

    def test_dependent(self):                   # 63(c)(5); Worksheet for Dependents lines 2-4a
        self.assertEqual(std.calc(S(dep=True, earned=400)), {"standard_deduction_cents": 130000})
        self.assertEqual(std.calc(S(dep=True, earned=1000)), {"standard_deduction_cents": 145000})
        self.assertEqual(std.calc(S(dep=True, earned=20000)), {"standard_deduction_cents": 1460000})

    def test_dependent_aged(self):              # Worksheet line 4b-4c: 1,450 + 1 x 1,950
        self.assertEqual(std.calc(S(dep=True, earned=1000, head=70)), {"standard_deduction_cents": 340000})

    def test_separate_spouse_box_undecided(self):   # spouse box on MFS needs facts the inputs lack
        self.assertIsNone(std.calc(S(fs="married_separate", spouse=70)))
        self.assertEqual(std.calc(S(fs="married_separate", head=70)), {"standard_deduction_cents": 1615000})

    def test_spouse_ignored_without_spouse(self):    # single/HoH/QSS: no spouse on the return
        self.assertEqual(std.calc(S(fs="head_of_household", spouse=80, bs=True)), {"standard_deduction_cents": 2190000})

    def test_age_65_boundary(self):             # 63(f)(1): "attained age 65 before the close of his taxable year"
        self.assertEqual(std.calc(S(head=64)), {"standard_deduction_cents": 1460000})
        self.assertEqual(std.calc(S(head=65)), {"standard_deduction_cents": 1655000})


class PlantWithReading(unittest.TestCase):
    def test_witnesses_agree(self):
        mid = "taxcalc-stdded"
        with open(os.path.join(FX, mid, "module.py"), encoding="utf-8") as fh:
            src = fh.read()
        with open(os.path.join(FX, mid, "manifest.json"), encoding="utf-8") as fh:
            schema = ra.parse_strict_json(fh.read())["input_schema"]
        p = ra.plant_module(module_id=mid, source=src, entry="calc", schema=schema, seed="readings-test-seed", K=6,
                            sample_size=200, max_exposure_rate=0.25, max_table_share=1, timeout_s=20, test_only=True,
                            oracle=std.calc)
        self.assertEqual(p["key"]["witness_rule"], ra.ORACLE_WITNESS_RULE)
        wits = [f["witness"] for f in p["key"]["faults"]]
        ref = ra.evaluate(src, "calc", wits, 20)
        for w, r in zip(wits, ref):
            self.assertEqual(ra.canonical(std.calc(json.loads(json.dumps(w)))), r)


if __name__ == "__main__":
    unittest.main()
