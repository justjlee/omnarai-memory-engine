#!/usr/bin/env python3
"""Relay audit: build the three Python instrument-check fixtures from #260's Tax-Calculator extractions ($0, no network).

Round 27 item 9A (Claude chat, Anthropic). POOL-CHECK material, NOT FOR SCORING. The three functions are the ones
instrument check #260 (e05bd59) already extracted and examined: EITC (with its callee EITCamount), ChildDepTaxCredit and
StdDed. No other module is touched.

  python3 -I scripts/relay-audit-py-build-fixtures.py <Tax-Calculator checkout at 2361a7c> <out dir> [--check]

Steps, for each function:
  1. extract it with #260's own script (scripts/relay-audit-instrument-check-py/extract_taxcalc_fn.py, docstrings kept,
     run as python3 -I in a child), from taxcalc/calcfunctions.py whose sha256 must equal the pin below;
  2. read tax year 2024's policy parameters with #260's own loader (run_taxcalc_extracted.py, load_params: plain json,
     carry-forward rule) and write the ones the function takes into one literal table, POLICY = {...} (whole-dollar
     floats written as integers);
  3. append an adapter (written for this check, not Tax-Calculator code) below the line "# ---- adapter": it maps the
     typed input to the function's arguments (every other taxpayer argument 0) and returns integer cents.
The planter plants nothing at or after "# ---- adapter". With --check, the files in <out dir> must equal what the build
gives, byte for byte, or it exits 1.
"""
import hashlib
import importlib.util
import json
import os
import subprocess
import sys

TC_COMMIT = "2361a7c7f1f1021fa334a104b43f6c8ebb6ce0e5"
PINS = {
    "taxcalc/calcfunctions.py": "779514bc59518b7cee96e8c79d73965e3d7226568a8cffe5e39a7d3b64a49f2e",
    "taxcalc/policy_current_law.json": "f16dc044244017330bddb4d5850c55286fec1fd9c5604767fddad559593a4065",
}
HERE = os.path.dirname(os.path.realpath(__file__))
EXTRACTOR = os.path.join(HERE, "relay-audit-instrument-check-py", "extract_taxcalc_fn.py")
LOADER = os.path.join(HERE, "relay-audit-instrument-check-py", "run_taxcalc_extracted.py")
YEAR = 2024
STATUS = ["single", "married_joint", "married_separate", "head_of_household", "widow"]  # MARS 1..5

FIXTURES = {
    "taxcalc-stdded": {
        "function": "StdDed",
        "policy": ["STD", "STD_Aged", "STD_Dep", "STD_Dep_earned_add", "STD_charity_ded_nonitemizers_max"],
        "rule": "Standard deduction, tax year 2024: 26 U.S.C. 63(c) and (f); Form 1040 (2024) instructions, line 12 chart and Standard Deduction Worksheet for Dependents; Rev. Proc. 2023-34 section 3.15",
        "rule_urls": ["https://www.law.cornell.edu/uscode/text/26/63", "https://www.irs.gov/pub/irs-drop/rp-23-34.pdf",
                      "https://www.irs.gov/instructions/i1040gi"],
        "schema": [
            {"name": "filing_status", "type": "enum", "values": STATUS},
            {"name": "dependent", "type": "boolean"},
            {"name": "earned_income", "type": "integer", "min": 0, "max": 40000, "hints": [450, 1300, 14600, 21900, 29200]},
            {"name": "age_head", "type": "integer", "min": 14, "max": 90, "hints": [65]},
            {"name": "age_spouse", "type": "integer", "min": 14, "max": 90, "hints": [65]},
            {"name": "blind_head", "type": "boolean"},
            {"name": "blind_spouse", "type": "boolean"},
            {"name": "spouse_itemizes", "type": "boolean"},
        ],
        "adapter": [
            "def calc(inp):",
            "    out = StdDed(DSI=int(inp['dependent']), earned=float(inp['earned_income']),",
            "                 age_head=inp['age_head'], age_spouse=inp['age_spouse'],",
            "                 MARS=STATUS.index(inp['filing_status']) + 1, MIDR=int(inp['spouse_itemizes']),",
            "                 blind_head=int(inp['blind_head']), blind_spouse=int(inp['blind_spouse']),",
            "                 standard=0.0, e19800=0.0, **POLICY)",
            "    return {'standard_deduction_cents': int(round(out * 100))}",
        ],
    },
    "taxcalc-eitc": {
        "function": "EITC",
        "policy": ["eitc_claim_prob_min", "eitc_claim_prob_scale", "EITC_ps", "EITC_MinEligAge", "EITC_MaxEligAge",
                   "EITC_ps_addon_MarriedJ", "EITC_rt", "EITC_c", "EITC_prt", "EITC_basic_frac", "EITC_InvestIncome_c",
                   "EITC_excess_InvestIncome_rt", "EITC_indiv", "EITC_sep_filers_elig"],
        "rule": "Earned income credit, tax year 2024: 26 U.S.C. 32; IRS Publication 596 (2024), Rules 1-15 and EIC Worksheet A; Rev. Proc. 2023-34 section 3.06",
        "rule_urls": ["https://www.law.cornell.edu/uscode/text/26/32", "https://www.irs.gov/publications/p596",
                      "https://www.irs.gov/pub/irs-drop/rp-23-34.pdf"],
        "schema": [
            {"name": "filing_status", "type": "enum", "values": STATUS},
            {"name": "dependent", "type": "boolean"},
            {"name": "qualifying_children", "type": "integer", "min": 0, "max": 3, "hints": []},
            {"name": "earned_income", "type": "integer", "min": 0, "max": 70000, "hints": [8260, 10330, 12390, 17250, 17400, 22720, 29640]},
            {"name": "agi", "type": "integer", "min": 0, "max": 70000, "hints": [10330, 17250, 18591, 22720, 25511, 29640, 49084, 55768, 56004, 59899, 62688, 66819]},
            {"name": "investment_income", "type": "integer", "min": 0, "max": 15000, "hints": [11600]},
            {"name": "age_head", "type": "integer", "min": 14, "max": 90, "hints": [25, 64]},
            {"name": "age_spouse", "type": "integer", "min": 14, "max": 90, "hints": [25, 64]},
        ],
        "adapter": [
            "def calc(inp):",
            "    out = EITC(credit_claim_urn=0.0, MARS=STATUS.index(inp['filing_status']) + 1, DSI=int(inp['dependent']),",
            "               c00100=float(inp['agi']), e00300=float(inp['investment_income']), e00400=0.0, e00600=0.0,",
            "               c01000=0.0, e01100=0.0, e02000=0.0, e26270=0.0, age_head=inp['age_head'],",
            "               age_spouse=inp['age_spouse'], earned=float(inp['earned_income']), earned_p=0.0, earned_s=0.0,",
            "               EIC=inp['qualifying_children'], c59660=0.0, **POLICY)",
            "    return {'eitc_cents': int(round(out * 100))}",
        ],
    },
    "taxcalc-childdeptaxcredit": {
        "function": "ChildDepTaxCredit",
        "policy": ["CR_ResidentialEnergy_hc", "CR_ForeignTax_hc", "CR_RetirementSavings_hc", "CTC_c", "CTC_ps", "CTC_prt",
                   "ODC_c", "CTC_c_under6_bonus", "CTC_is_refundable", "CTC_include17", "ODC_is_refundable"],
        "rule": "Child tax credit and credit for other dependents, tax year 2024: 26 U.S.C. 24; Schedule 8812 (2024) lines 1-14 and Credit Limit Worksheet A (the code cites the form)",
        "rule_urls": ["https://www.law.cornell.edu/uscode/text/26/24", "https://www.irs.gov/instructions/i1040s8"],
        "schema": [
            {"name": "filing_status", "type": "enum", "values": STATUS},
            {"name": "qualifying_children", "type": "integer", "min": 0, "max": 4, "hints": []},
            {"name": "other_dependents", "type": "integer", "min": 0, "max": 3, "hints": []},
            {"name": "agi", "type": "integer", "min": 0, "max": 500000, "hints": [200000, 240000, 400000, 440000]},
            {"name": "tax_before_credits", "type": "integer", "min": 0, "max": 12000, "hints": [500, 2000, 4000]},
            {"name": "exact", "type": "boolean"},
        ],
        "adapter": [
            "def calc(inp):",
            "    mars = STATUS.index(inp['filing_status']) + 1",
            "    num = 2 if mars == 2 else 1",
            "    kids = inp['qualifying_children']",
            "    out = ChildDepTaxCredit(age_head=40, age_spouse=40 if mars == 2 else 0, nu18=kids, n24=kids, MARS=mars,",
            "                            c00100=float(inp['agi']), XTOT=num + kids + inp['other_dependents'], num=num,",
            "                            c05800=float(inp['tax_before_credits']), e07260=0.0, e07300=0.0, c07180=0.0,",
            "                            c07230=0.0, e07240=0.0, c07200=0.0, exact=int(inp['exact']), nu06=0,",
            "                            c07220=0.0, odc=0.0, codtc_limited=0.0, **POLICY)",
            "    return {'ctc_cents': int(round(out[0] * 100)), 'odc_cents': int(round(out[1] * 100)),",
            "            'limited_cents': int(round(out[2] * 100))}",
        ],
    },
}
ADAPTER_HEAD = "# ---- adapter (written for this check; not Tax-Calculator code): typed input in, the rule's result out in integer cents"


def sha_file(p):
    return hashlib.sha256(open(p, "rb").read()).hexdigest()


def literal(v):
    if isinstance(v, bool):
        return repr(v)
    if isinstance(v, float) and v.is_integer() and abs(v) < 1e15:
        return str(int(v))
    if isinstance(v, list):
        return "[" + ", ".join(literal(x) for x in v) + "]"
    return repr(v)


def load_loader():
    spec = importlib.util.spec_from_file_location("run_taxcalc_extracted", LOADER)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def build(tc_dir):
    for rel, pin in PINS.items():
        got = sha_file(os.path.join(tc_dir, rel))
        if got != pin:
            sys.exit(f"{rel}: sha256 {got} is not the pinned {pin} (Tax-Calculator {TC_COMMIT}); stopping")
    params, _raw = load_loader().load_params(os.path.join(tc_dir, "taxcalc/policy_current_law.json"), YEAR)
    out = {}
    import tempfile
    for fid, fx in FIXTURES.items():
        with tempfile.TemporaryDirectory() as d:
            ex = os.path.join(d, fx["function"] + ".py")
            r = subprocess.run([sys.executable, "-I", EXTRACTOR, os.path.join(tc_dir, "taxcalc/calcfunctions.py"), fx["function"], ex],
                               capture_output=True, text=True, cwd=d)
            if r.returncode != 0:
                sys.exit(f"{fid}: extraction failed: {r.stdout}{r.stderr}")
            extracted = open(ex, encoding="utf-8").read()
        table = ["", "", f"# Tax year {YEAR} policy parameters, read from Tax-Calculator's policy_current_law.json at {TC_COMMIT[:7]}",
                 "# with #260's loader (carry-forward rule); whole-dollar values written as integers.",
                 "POLICY = {"] + [f"    {json.dumps(k)}: {literal(params[k])}," for k in fx["policy"]] + ["}", ""]
        adapter = ["", ADAPTER_HEAD, f"STATUS = {json.dumps(STATUS)}", ""] + fx["adapter"]
        module = extracted + "\n".join(table) + "\n".join(adapter) + "\n"
        schema = {"fields": fx["schema"]}
        manifest = {
            "schema": "omnarai-relay-audit-module/0.1",
            "test_only": True,
            "label": "POOL-CHECK, NOT FOR SCORING. Round 27 item 9A: the Python planter's census on #260's Tax-Calculator extractions only. Nothing here picks a module.",
            "licence": "Tax-Calculator code and parameters: public domain in the US + CC0 1.0 (Tax-Calculator LICENSE); the adapter and recipe: Apache-2.0 (this repository)",
            "file": "module.py", "entry": "calc", "language": "python", "runtime": "python3 >= 3.10, standard library only (run as python3 -I -S -B)",
            "module_id": fid,
            "authors": ["PSLmodels Tax-Calculator contributors, original code and parameters", "Claude chat (Anthropic), adapter and policy table layout"],
            "module_sha256": hashlib.sha256(module.encode("utf-8")).hexdigest(),
            "lines": module.count("\n"),
            "rule": fx["rule"], "rule_urls": fx["rule_urls"],
            "rule_reading": None,
            "rule_reading_note": "No rule reading (oracle) is written for this fixture yet, so the census has no rule-agreeing column; the counts are upper bounds on what a rule-agreeing witness would allow.",
            "extraction": {
                "source_repo": "https://github.com/PSLmodels/Tax-Calculator", "commit": TC_COMMIT,
                "file_sha256": PINS, "function": fx["function"], "policy_year": YEAR, "policy_parameters": fx["policy"],
                "script": "python3 -I scripts/relay-audit-py-build-fixtures.py <Tax-Calculator checkout at the commit> <out dir>",
                "extractor": "scripts/relay-audit-instrument-check-py/extract_taxcalc_fn.py (#260, e05bd59), docstrings kept",
                "extracted_sha256": hashlib.sha256(extracted.encode("utf-8")).hexdigest(),
                "extracted_lines": extracted.count("\n"),
                "planting_stops_at": ADAPTER_HEAD.split(" (")[0],
            },
            "input_schema": schema,
        }
        out[fid] = {"module.py": module, "manifest.json": json.dumps(manifest, indent=2) + "\n"}
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 2:
        print(__doc__)
        return 2
    tc_dir, out_dir = args
    files = build(tc_dir)
    bad = 0
    for fid, fs in files.items():
        for name, text in fs.items():
            p = os.path.join(out_dir, fid, name)
            if "--check" in sys.argv:
                same = os.path.exists(p) and open(p, encoding="utf-8").read() == text
                print(f"{fid}/{name}: {'same' if same else 'DIFFERS'}")
                bad += 0 if same else 1
            else:
                os.makedirs(os.path.dirname(p), exist_ok=True)
                with open(p, "w", encoding="utf-8") as fh:
                    fh.write(text)
                print(f"wrote {p} sha256 {hashlib.sha256(text.encode('utf-8')).hexdigest()}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
