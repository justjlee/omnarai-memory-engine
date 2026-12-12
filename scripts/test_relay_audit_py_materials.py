#!/usr/bin/env python3
"""Tests for the Python selection materials (round 29 item 9A, Claude chat). $0, no network, no candidate code run.

  python3 -I -B scripts/test_relay_audit_py_materials.py

1. #279's EITC branch tests (one fixed input per branch, value worked by hand and cited in that file) run again with the
   integer port in materials/py/C07-reading-eitc.py swapped in, so every branch keeps its cited value.
2. The port equals #279's Fraction reading on every EIC table cell 0..70,000 (both columns, 0-3 children) and on a
   seeded sample of whole inputs (calc_table and calc_formula).
3. Every reading in the materials passes the runner's purity check (the selection script refuses one that does not:
   #279's eitc.py fails it, which is why the port exists; fault case MAT-1).
4. Every row's schema passes the runner's schema check (fault case MAT-2: C26's first draft used upper-case field
   names, which the script turned into an E7 fail).
5. Every file a row names exists under materials/ with the pinned sha256, and the builder's --check passes.
"""
import hashlib
import importlib.util
import json
import os
import random
import subprocess
import sys
import unittest

HERE = os.path.dirname(os.path.realpath(__file__))
ROOT = os.path.dirname(HERE)
MAT = os.path.join(ROOT, "research", "open-work", "relay-audit", "materials")
RD = os.path.join(HERE, "fixtures", "relay-audit", "rule-readings-py")


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


ra = _load("relay_audit_py_m", os.path.join(HERE, "lib", "relay_audit_py.py"))
old = _load("reading_eitc_fraction", os.path.join(RD, "eitc.py"))
port = _load("reading_eitc_port", os.path.join(MAT, "py", "C07-reading-eitc.py"))
earlier = _load("test_readings_279", os.path.join(HERE, "test_relay_audit_py_readings.py"))
with open(os.path.join(MAT, "MATERIALS-PART-PY.json"), encoding="utf-8") as fh:
    MATERIALS = ra.parse_strict_json(fh.read())


class EitcTablePort(earlier.EitcTable):
    """#279's table-reading branch tests, with the port in place of the Fraction reading."""
    def setUp(self):
        self._saved, earlier.eitc = earlier.eitc, port

    def tearDown(self):
        earlier.eitc = self._saved


class EitcFormulaPort(earlier.EitcFormula):
    """#279's formula-reading branch tests, with the port in place of the Fraction reading."""
    def setUp(self):
        self._saved, earlier.eitc = earlier.eitc, port

    def tearDown(self):
        earlier.eitc = self._saved


class PortEqualsFraction(unittest.TestCase):
    def test_every_table_cell(self):
        for col in ("other", "joint"):
            for n in range(4):
                diff = [x for x in range(0, 70001) if old.table_amount(x, col, n) != port.table_amount(x, col, n)]
                self.assertEqual(diff[:5], [], f"{col} {n} children")

    def test_whole_inputs_sample(self):
        r = random.Random("C07-port")
        for _ in range(40000):
            e = r.randint(0, 70000)
            inp = {"filing_status": r.choice(port.STATUS), "dependent": r.random() < 0.5,
                   "qualifying_children": r.randint(0, 4), "earned_income": e,
                   "agi": e if r.random() < 0.3 else r.randint(0, 70000),
                   "investment_income": r.choice([0, 11599, 11600, 11601, r.randint(0, 15000)]),
                   "age_head": r.choice([24, 25, 64, 65, r.randint(14, 90)]), "age_spouse": r.randint(14, 90)}
            self.assertEqual(old.calc_table(inp), port.calc_table(inp), inp)
            self.assertEqual(old.calc_formula(inp), port.calc_formula(inp), inp)

    def test_four_children_is_three_or_more(self):
        # 32(b)(1): "3 or more qualifying children"; decision 5's step beyond 3 is 4, which must read as 3.
        base = {"filing_status": "single", "dependent": False, "earned_income": 20000, "agi": 20000,
                "investment_income": 0, "age_head": 30, "age_spouse": 30}
        self.assertEqual(port.calc_table({**base, "qualifying_children": 4}), port.calc_table({**base, "qualifying_children": 3}))


class MaterialsRows(unittest.TestCase):
    def rows(self):
        return MATERIALS["rows"]

    def test_mat1_readings_pass_the_purity_check(self):
        for r in self.rows():
            if "reading" in r:
                with open(os.path.join(MAT, r["reading"]["path"]), encoding="utf-8") as fh:
                    self.assertEqual(ra.purity_problems(fh.read()), [], r["id"])
        with open(os.path.join(RD, "eitc.py"), encoding="utf-8") as fh:      # MAT-1: the reason for the port
            self.assertTrue(any("from-imports" in p for p in ra.purity_problems(fh.read())))

    def test_mat2_every_schema_passes_the_schema_check(self):
        for r in self.rows():
            self.assertEqual(ra.schema_problems(r["schema"]), [], r["id"])
        bad = {"fields": [{"name": "RE4", "type": "integer", "min": 0, "max": 1}]}   # MAT-2: C26's first draft
        self.assertNotEqual(ra.schema_problems(bad), [])

    def test_pinned_files(self):
        for r in self.rows():
            for k in ("runnable", "reading"):
                if k in r:
                    with open(os.path.join(MAT, r[k]["path"]), "rb") as fh:
                        self.assertEqual(hashlib.sha256(fh.read()).hexdigest(), r[k]["sha256"], f"{r['id']} {k}")
            if "reading" in r:
                with open(os.path.join(MAT, r["reading"]["spec"]["path"]), "rb") as fh:
                    self.assertEqual(hashlib.sha256(fh.read()).hexdigest(), r["reading"]["spec"]["sha256"])

    def test_list_pin_and_ids(self):
        self.assertEqual(MATERIALS["list_sha256"], "f34a43996574d7737f800017a4d3e8457f21cb7d366513329b830a77cdb3c8c9")
        self.assertNotIn("test_only", MATERIALS)
        self.assertEqual([r["id"] for r in self.rows()], ["C05", "C06", "C07", "C08", "C09", "C18", "C23", "C24", "C25", "C26"])

    def test_extractions_are_the_published_ones(self):
        fx = os.path.join(HERE, "fixtures", "relay-audit", "instrument-check-py")
        for cid, name in (("C07", "taxcalc-eitc"), ("C08", "taxcalc-childdeptaxcredit"), ("C09", "taxcalc-stdded")):
            row = next(r for r in self.rows() if r["id"] == cid)
            with open(os.path.join(fx, name, "module.py"), "rb") as a, open(os.path.join(MAT, row["runnable"]["path"]), "rb") as b:
                self.assertEqual(a.read(), b.read(), cid)

    def test_builder_check(self):
        r = subprocess.run([sys.executable, "-I", "-B", os.path.join(HERE, "relay-audit-py-materials-build.py"), "--check"],
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


if __name__ == "__main__":
    unittest.main()
