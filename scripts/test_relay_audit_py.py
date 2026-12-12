#!/usr/bin/env python3
"""Tests for scripts/lib/relay_audit_py.py (round 27 item 9A). Stdlib unittest, no network, no key written.

  python3 -I scripts/test_relay_audit_py.py        (also run by scripts/test-relay-audit-py.mjs)
"""
import importlib.util
import json
import os
import unittest

HERE = os.path.dirname(os.path.realpath(__file__))
_spec = importlib.util.spec_from_file_location("relay_audit_py", os.path.join(HERE, "lib", "relay_audit_py.py"))
ra = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ra)
FIX = os.path.join(HERE, "fixtures", "relay-audit", "instrument-check-py")

TOY = '''import math

TABLE = {"a": 10, "b": [3, 4]}


def f(x, y, flag):
    total = 0
    if x < 5 and y > 2:
        total = x + y
    total = total * 2
    if not flag:
        total = total - 1
    z = x / 2
    if x == 3:
        total += 7
    total += TABLE["a"] + TABLE["b"][1]
    w = max(x, y) + round(z)
    ok = True
    total += math.floor(z)
    return total + w + (1 if ok else 0)

# ---- adapter
def calc(inp):
    return {"v": f(inp["x"], inp["y"], inp["flag"])}
'''
TOY_SCHEMA = {"fields": [{"name": "x", "type": "integer", "min": 0, "max": 9, "hints": [3, 5]},
                         {"name": "y", "type": "integer", "min": 0, "max": 9, "hints": [2]},
                         {"name": "flag", "type": "boolean"}]}


def toy_oracle(i):
    # an independent reading of TOY's "rule", for the witness tests; None where it chooses not to decide
    if i["x"] == 9:
        return None
    x, y, flag = i["x"], i["y"], i["flag"]
    total = x + y if (x < 5 and y > 2) else 0
    total *= 2
    if not flag:
        total -= 1
    z = x / 2
    if x == 3:
        total += 7
    total += 14
    w = max(x, y) + round(z)
    total += math.floor(z)
    return {"v": total + w + 1}


import math  # noqa: E402  (used by toy_oracle)


class Kinds(unittest.TestCase):
    def test_every_kind_found_and_exposed_by_real_execution(self):
        sites = ra.find_fault_sites(TOY)
        kinds = {s["operator"] for s in sites}
        for k in ("boundary", "logic", "arithmetic", "mul-div", "equality", "negation", "constant", "table-constant",
                  "boolean", "rounding", "step-order"):
            self.assertIn(k, kinds, k)
        inputs = ra.sample_inputs(TOY_SCHEMA, ra.SeededRandom("kinds"), 200)
        ref = ra.evaluate(TOY, "calc", inputs, 10)
        exposed = set()
        for s in sites:
            out = ra.evaluate(ra.apply_faults(TOY, [s]), "calc", inputs, 10)
            if any(o != r and '"__failed"' not in o for o, r in zip(out, ref)):
                exposed.add(s["operator"])
        for k in ("boundary", "logic", "arithmetic", "mul-div", "equality", "negation", "constant", "table-constant",
                  "boolean", "rounding", "step-order"):
            self.assertIn(k, exposed, f"{k} never exposed by real execution")

    def test_specific_replacements(self):
        by = {(s["operator"], s["original"]): s["replacement"] for s in ra.find_fault_sites(TOY)}
        self.assertEqual(by[("boundary", "<")], "<=")
        self.assertEqual(by[("logic", "and")], "or")
        self.assertEqual(by[("mul-div", "/")], "*")
        self.assertEqual(by[("arithmetic", "*")], "/")
        self.assertEqual(by[("equality", "==")], "!=")
        self.assertEqual(by[("negation", "not ")], "")
        self.assertEqual(by[("table-constant", "10")], "11")
        self.assertEqual(by[("boolean", "True")], "False")
        self.assertEqual(by[("rounding", "floor")], "ceil")
        rnd = sorted(s["replacement"] for s in ra.find_fault_sites(TOY) if s["original"] == "round")
        self.assertEqual(rnd, ["math.ceil", "math.floor"])

    def test_no_site_in_import_lines_indexes_or_adapter(self):
        sites = ra.find_fault_sites(TOY)
        cut = TOY.split("\n").index("# ---- adapter") + 1
        self.assertFalse([s for s in sites if s["line"] == 1])                  # import math
        self.assertFalse([s for s in sites if s.get("end_line", s["line"]) >= cut])
        self.assertFalse([s for s in sites if s["original"] == "1" and TOY[s["start"] - 1] == "["])  # TABLE["b"][1]

    def test_float_literal_forms(self):
        src = "def f(a):\n    b = 0.\n    c = 1000. * a\n    d = 2.5 + a\n    e = 9e+99\n    return b + c + d + e\n"
        reps = {s["original"]: s["replacement"] for s in ra.find_fault_sites(src) if s["operator"] == "constant"}
        self.assertEqual(reps, {"0.": "1.", "1000.": "1001.", "2.5": "2.6"})

    def test_step_swap_rules(self):
        src = ("def f(a, b):\n    c = a + 1\n    d = b + 2\n    a = c\n    b += d\n    if a > 1:\n        a = 2\n"
               "    if b > 1:\n        b = 3\n    else:\n        b = 4\n    a = a + b\n    for i in []:\n        a = i\n"
               "    b = 1\n    a = 2\n    return a + b\n")
        sw = [(s["line"], s["end_line"]) for s in ra.find_fault_sites(src) if s["operator"] == "step-order"]
        # c = …, d = … are declarations (never moved); a = c / b += d / if-no-else move; if-else never moves;
        # scanning stops at the for loop, so the two statements after it are never paired.
        self.assertEqual(sw, [(4, 5), (5, 7)])
        site = [s for s in ra.find_fault_sites(src) if s["operator"] == "step-order"][0]
        self.assertIn("    b += d\n    a = c\n", ra.apply_faults(src, [site]))


class Planting(unittest.TestCase):
    def plant(self, **kw):
        base = dict(module_id="toy", source=TOY, entry="calc", schema=TOY_SCHEMA, seed="plant-test", K=3,
                    sample_size=120, max_exposure_rate=1.0, max_table_share=1.0, timeout_s=10, test_only=True)
        base.update(kw)
        return ra.plant_module(**base)

    def test_required_values_have_no_default(self):
        for bad in (dict(max_table_share=None), dict(K=0), dict(max_exposure_rate=0), dict(seed="")):
            with self.assertRaises(ValueError):
                self.plant(**bad)
        with self.assertRaises(TypeError):
            ra.plan_faults(TOY, "s", 3, 0.5, exposure=lambda s: None)            # maxTableShare missing

    def test_table_cap_refuses_a_K_that_needs_more_table_faults(self):
        src = ("T = [\n    1,\n    2,\n    3,\n    4,\n    5,\n    6,\n]\n\n\ndef calc(inp):\n"
               "    return {'v': inp['x'] * (T[0] + T[1] + T[2] + T[3] + T[4] + T[5])}\n")  # one code line: one non-table fault at most
        sch = {"fields": [{"name": "x", "type": "integer", "min": 0, "max": 9}]}
        with self.assertRaises(ra.PlantError) as cm:
            ra.plant_module("tab", src, "calc", sch, "cap", 4, 50, 1.0, 0.5, 10, True)
        self.assertIn("table-value faults capped at 2 of K 4", str(cm.exception))
        self.assertGreater(cm.exception.capped, 0)
        p = ra.plant_module("tab", src, "calc", sch, "cap", 4, 50, 1.0, 1.0, 10, True)
        self.assertEqual(len(p["key"]["faults"]), 4)

    def test_key_shape_is_schema_0_2(self):
        p = self.plant()
        k = p["key"]
        self.assertEqual(k["schema"], "omnarai-relay-audit-key/0.2")
        self.assertEqual(k["planter"], "0.2.0-draft-py")
        self.assertEqual(set(k), {"schema", "planter", "module_id", "reference_sha256", "seed", "test_only",
                                  "max_table_share", "faults"})
        self.assertEqual(p["key_sha256"], ra.sha256(ra.canonical(k)))
        self.assertEqual([f["id"] for f in k["faults"]], ["F01", "F02", "F03"])
        lines = [l for f in k["faults"] for l in ra.fault_lines(f)]
        self.assertEqual(len(lines), len(set(lines)), "two faults share a line")
        for f in k["faults"]:      # each witness really exposes its single fault
            out = ra.evaluate(p["singles"][f["id"]], "calc", [f["witness"]], 10)[0]
            ref = ra.evaluate(TOY, "calc", [f["witness"]], 10)[0]
            self.assertNotEqual(out, ref)

    def test_same_seed_same_key(self):
        self.assertEqual(self.plant()["key_sha256"], self.plant()["key_sha256"])
        self.assertNotEqual(self.plant()["key_sha256"], self.plant(seed="other")["key_sha256"])

    def test_witness_rule_with_an_oracle(self):
        p = self.plant(oracle=toy_oracle, K=4)
        self.assertEqual(p["key"]["witness_rule"], ra.ORACLE_WITNESS_RULE)
        for f in p["key"]["faults"]:
            w = f["witness"]
            self.assertNotEqual(w["x"], 9, "an input where the oracle gives None never counts as agreeing")
            self.assertEqual(ra.canonical(toy_oracle(w)), ra.evaluate(TOY, "calc", [w], 10)[0])
            self.assertIsInstance(f["agreeing"], int)
        # an oracle that never agrees plants nothing
        with self.assertRaises(ra.PlantError):
            self.plant(oracle=lambda i: {"v": -1})

    def test_refuse_test_only(self):
        with self.assertRaises(ValueError):
            ra.refuse_test_only({"test_only": True})
        ra.refuse_test_only({"test_only": True}, practice=True)


class Census(unittest.TestCase):
    def test_counts_add_up(self):
        c = ra.fault_census("toy", TOY, "calc", TOY_SCHEMA, "census", 120, 0.5, 10, table_shares=(1 / 3, 0.5, 1))
        t = c["totals"]
        self.assertEqual(t["sites"], t["breaks"] + t["never_exposed"] + t["too_easy"] + t["usable"])
        for k, v in c["by_kind"].items():
            self.assertEqual(v["sites"], v["breaks"] + v["never_exposed"] + v["too_easy"] + v["usable"], k)
        self.assertEqual(set(c["max_K_by_table_share"]), {"0.3333333333333333", "0.5", "1"})
        ks = [c["max_K_by_table_share"][k] for k in ("0.3333333333333333", "0.5", "1")]
        self.assertEqual(ks, sorted(ks), "a larger table share never allows a smaller K")
        with_oracle = ra.fault_census("toy", TOY, "calc", TOY_SCHEMA, "census", 120, 0.5, 10, oracle=toy_oracle)
        self.assertLessEqual(with_oracle["totals"]["usable_rule_agreeing"], with_oracle["totals"]["usable"])
        self.assertIn("oracle_agreeing_inputs", with_oracle)


class Runner(unittest.TestCase):
    def failed(self, src, preload=()):
        out = ra.run_unchecked_for_tests(src, "calc", [{}], 10, preload)["outputs"][0]
        return json.loads(out).get("__failed")

    def test_file_write_refused(self):
        src = "def calc(i):\n    open('x.txt', 'w').write('hi')\n    return 1\n"
        self.assertEqual(self.failed(src), "refused:open")
        self.assertTrue(ra.purity_problems(src))

    def test_file_read_refused(self):
        self.assertEqual(self.failed("def calc(i):\n    return len(open('/etc/hostname').read())\n"), "refused:open")

    def test_network_refused(self):
        # with socket already loaded (test hook), the connection itself is refused at the socket layer
        src = ("def calc(i):\n    s = __import__('socket').socket()\n    s.connect(('127.0.0.1', 9))\n    return 1\n")
        self.assertTrue(self.failed(src, preload=("socket",)).startswith("refused:socket."))
        # and with nothing preloaded, importing socket is itself refused
        self.assertEqual(self.failed("def calc(i):\n    __import__('socket')\n    return 1\n"), "refused:import")
        self.assertTrue(ra.purity_problems("import socket\ndef calc(i):\n    return 1\n"))

    def test_process_refused(self):
        src = "def calc(i):\n    __import__('os').system('true')\n    return 1\n"
        self.assertEqual(self.failed(src, preload=("os",)), "refused:os.system")

    def test_refusal_at_load_time(self):
        out = json.loads(ra.run_unchecked_for_tests("import ctypes\ndef calc(i):\n    return 1\n", "calc", [{}, {}], 10)["outputs"][0])
        self.assertEqual(out["__failed"], "refused:import")

    def test_already_loaded_module_still_cannot_act(self):
        # importing a module the child itself already loaded raises no audit event, so the guard is on the ACTION:
        # os.open for writing is refused, as is a subprocess (the static purity check refuses the import itself).
        src = "import os\ndef calc(i):\n    os.open('w.txt', os.O_WRONLY | os.O_CREAT)\n    return 1\n"
        self.assertEqual(self.failed(src, preload=("os",)), "refused:open")
        self.assertTrue(ra.purity_problems(src))

    def test_hang_is_marked_per_input(self):
        src = "def calc(i):\n    while i['x'] == 1:\n        pass\n    return i['x']\n"
        out = ra.evaluate(src, "calc", [{"x": 0}, {"x": 1}, {"x": 2}], 2)
        self.assertEqual(out[0], "0")
        self.assertEqual(json.loads(out[1]), {"__failed": "timeout"})
        self.assertEqual(out[2], "2")

    def test_inexact_output_marked(self):
        out = ra.evaluate("def calc(i):\n    return 0.5\n", "calc", [{}], 10)[0]
        self.assertEqual(json.loads(out), {"__failed": "inexact-output"})

    def test_purity_refuses_dunder_and_from_imports(self):
        self.assertTrue(ra.purity_problems("def calc(i):\n    return ().__class__\n"))
        self.assertTrue(ra.purity_problems("from math import floor\ndef calc(i):\n    return 1\n"))
        self.assertEqual(ra.purity_problems("import math\ndef calc(i):\n    return math.floor(1.5)\n"), [])


class StrictJson(unittest.TestCase):
    def test_duplicate_keys_and_nan_refused(self):
        with self.assertRaises(ValueError):
            ra.parse_strict_json('{"a": 1, "a": 2}')
        with self.assertRaises(ValueError):
            ra.parse_strict_json('{"a": NaN}')
        self.assertEqual(ra.canonical({"b": [1, True, None], "a": "x"}), '{"a":"x","b":[1,true,null]}')


class Fixtures(unittest.TestCase):
    def test_manifest_pins_match_the_committed_modules(self):
        for fid in ("taxcalc-stdded", "taxcalc-eitc", "taxcalc-childdeptaxcredit"):
            with open(os.path.join(FIX, fid, "module.py"), encoding="utf-8") as fh:
                src = fh.read()
            with open(os.path.join(FIX, fid, "manifest.json"), encoding="utf-8") as fh:
                man = json.load(fh)
            self.assertEqual(ra.sha256(src), man["module_sha256"], fid)
            self.assertEqual(man["test_only"], True)
            self.assertLessEqual(src.count("\n"), 500, fid)
            self.assertEqual(ra.purity_problems(src), [], fid)
            self.assertEqual(ra.schema_problems(man["input_schema"]), [], fid)
            ins = ra.sample_inputs(man["input_schema"], ra.SeededRandom("fixture"), 50)
            self.assertEqual(ra.reference_problems(src, "calc", ins, 10), [], fid)


if __name__ == "__main__":
    unittest.main(verbosity=1)
