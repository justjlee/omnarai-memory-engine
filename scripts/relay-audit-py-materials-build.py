#!/usr/bin/env python3
"""Relay audit, milestone 1: build the selection materials for the Python rows (round 29 item 9A, Claude chat). $0.

  python3 -I scripts/relay-audit-py-materials-build.py            write the files below
  python3 -I scripts/relay-audit-py-materials-build.py --check    exit 1 unless the files equal what the build gives
  python3 -I scripts/relay-audit-py-materials-build.py --preview <out file> [--materials-js <file>]
        write a PREVIEW materials file: this part, plus STUB rows for every id not in it (or, with --materials-js,
        Claude Duet's rows from that file and stubs for the rest). A preview is NOT the selection.

Writes research/open-work/relay-audit/materials/MATERIALS-PART-PY.json (schema omnarai-relay-audit-selection-materials/0.1)
and copies into materials/py/ the files its rows name:
  - C07, C08, C09: the published scripted extractions (#274 dc87a58, scripts/relay-audit-py-build-fixtures.py;
    DL-0107's one exception to "no adapters"), byte for byte from scripts/fixtures/relay-audit/instrument-check-py/,
    and the rule readings: EITC = the integer port of #279's reading (materials/py/C07-reading-eitc.py, written by
    hand, NOT generated here), ChildDepTaxCredit and StdDed = #279's readings byte for byte (5a3300c).
  - C05, C06, C18, C23, C24, C25, C26: no file. Each runs only as named (DL-0107), so the selection script reads the
    module from the candidate's clone at the listed commit; E3 is decided there, by script.
Nothing here fetches, runs a candidate, or chooses a value (K, share, census numbers are the curator's, DL-0106/0107).
"""
import hashlib
import json
import os
import shutil
import sys

ROOT = os.path.realpath(os.path.join(os.path.dirname(os.path.realpath(__file__)), ".."))
LIST = os.path.join(ROOT, "research/open-work/relay-audit/CANDIDATE-LIST-2026-12-12.json")
LIST_SHA256 = "f34a43996574d7737f800017a4d3e8457f21cb7d366513329b830a77cdb3c8c9"
MAT = os.path.join(ROOT, "research/open-work/relay-audit/materials")
OUT = os.path.join(MAT, "MATERIALS-PART-PY.json")
FIX = os.path.join(ROOT, "scripts/fixtures/relay-audit/instrument-check-py")
READ = os.path.join(ROOT, "scripts/fixtures/relay-audit/rule-readings-py")
EXTRACT_SCRIPT = "scripts/relay-audit-py-build-fixtures.py"
BY = "Claude chat (Anthropic, Claude Opus 5.5), round 29 item 9A"
STATUS = ["single", "married_joint", "married_separate", "head_of_household", "widow"]
PY_IDS = ["C05", "C06", "C07", "C08", "C09", "C18", "C23", "C24", "C25", "C26"]


def sha(path):
    with open(path, "rb") as fh:
        return hashlib.sha256(fh.read()).hexdigest()


def rec(verdict, reason, **extra):
    return {"verdict": verdict, "reason": reason, "by": BY, **extra}


def integer(name, lo, hi, hints, source):
    return {"name": name, "type": "integer", "min": lo, "max": hi, "hints": hints, "source": source}


def boolean(name, source):
    return {"name": name, "type": "boolean", "source": source}


def enum(name, values, source):
    return {"name": name, "type": "enum", "values": values, "source": source}


FILING = enum("filing_status", STATUS, "the five filing statuses of Form 1040 (2024); the extraction's MARS 1-5")

# ------------------------------------------------------------------ C07, C08, C09: the extractions (decision 5 ranges)
EITC_AMOUNTS = sorted({8260, 12390, 17400,                                  # earned income amounts, 0/1/2/3+ children
                       10330, 22720, 17250, 29640,                          # phaseout thresholds, other / joint
                       18591, 49084, 55768, 59899, 25511, 56004, 62688, 66819})   # completed phaseout amounts
EITC_SRC = ("Rev. Proc. 2023-34 section 3.06(1) (tax year 2024): earned income amounts, threshold phaseout amounts and "
            "completed phaseout amounts for 0, 1, 2 and 3+ children, other and joint; max is one step beyond the last "
            "(66,819) with room to 70,000")
EXTRACTIONS = {
    "C07": {
        "fixture": "taxcalc-eitc", "file": "py/C07-extraction-eitc.py",
        "reading": {"path": "py/C07-reading-eitc.py", "function": "calc_table", "hand": True,
                    "by": BY + "; integer port of #279's EITC reading (5a3300c), table method by DL-0106"},
        "citation": ("Earned income credit, tax year 2024: 26 U.S.C. 32 (a), (b), (c)(1), (d), (f)(1), (i); "
                     "Rev. Proc. 2023-34 section 3.06; IRS Publication 596 (2024), Rules 1-15, EIC Worksheet A and the EIC Table"),
        "schema": {"ranges_from": "decision 5 (DL-0107): every threshold 26 U.S.C. 32 and Rev. Proc. 2023-34 section 3.06 name, plus one step beyond the last; hints are those thresholds",
                   "fields": [FILING,
                              boolean("dependent", "26 U.S.C. 32(c)(1)(A)(ii)(III): not a dependent of another taxpayer"),
                              integer("qualifying_children", 0, 4, [1, 2, 3], "26 U.S.C. 32(b)(1): columns for 1, 2, 3 or more and no children; 4 is one step beyond '3 or more'"),
                              integer("earned_income", 0, 70000, EITC_AMOUNTS, EITC_SRC),
                              integer("agi", 0, 70000, EITC_AMOUNTS, EITC_SRC),
                              integer("investment_income", 0, 15000, [11600], "26 U.S.C. 32(i)(1) as indexed by Rev. Proc. 2023-34 section 3.06(2): $11,600; one step beyond is 11,601"),
                              integer("age_head", 14, 90, [25, 65], "26 U.S.C. 32(c)(1)(A)(ii)(II): attained age 25 but not age 65 (no qualifying child)"),
                              integer("age_spouse", 14, 90, [25, 65], "26 U.S.C. 32(c)(1)(A)(ii)(II), either spouse on a joint return")]},
    },
    "C08": {
        "fixture": "taxcalc-childdeptaxcredit", "file": "py/C08-extraction-childdeptaxcredit.py",
        "reading": {"path": "py/C08-reading-childdeptaxcredit.py", "function": "calc", "src": "childdeptaxcredit.py",
                    "by": BY + "; #279's ChildDepTaxCredit reading (5a3300c), byte for byte"},
        "citation": ("Child tax credit and credit for other dependents, tax year 2024: 26 U.S.C. 24 (a), (b)(1)-(3), "
                     "(h)(2)-(4); Schedule 8812 (2024) lines 1-14 and Credit Limit Worksheet A"),
        "schema": {"ranges_from": "decision 5 (DL-0107): every threshold 26 U.S.C. 24 names for tax year 2024, plus one step beyond the last; hints are those thresholds",
                   "fields": [FILING,
                              integer("qualifying_children", 0, 4, [], "26 U.S.C. 24(a), (h)(2): $2,000 per qualifying child; no count threshold"),
                              integer("other_dependents", 0, 3, [], "26 U.S.C. 24(h)(4): $500 per other dependent; no count threshold"),
                              integer("agi", 0, 500000, [200000, 400000], "26 U.S.C. 24(b)(2) as modified by (h)(3): $400,000 joint, $200,000 otherwise; reduced $50 per $1,000 or fraction above (b)(1); max is beyond the last threshold"),
                              integer("tax_before_credits", 0, 12000, [500, 2000], "26 U.S.C. 24(b)(3) limit (tax liability); the per-person amounts $500 and $2,000 of (h)(2), (h)(4); max is beyond the largest credit these inputs allow (4 x $2,000 + 3 x $500 = $9,500)"),
                              boolean("exact", "the extraction's own rounding switch (Tax-Calculator 'exact'); not a rule input")]},
    },
    "C09": {
        "fixture": "taxcalc-stdded", "file": "py/C09-extraction-stdded.py",
        "reading": {"path": "py/C09-reading-stdded.py", "function": "calc", "src": "stdded.py",
                    "by": BY + "; #279's StdDed reading (5a3300c), byte for byte"},
        "citation": ("Standard deduction, tax year 2024: 26 U.S.C. 63(c) and (f); Rev. Proc. 2023-34 section 3.15; "
                     "Form 1040 (2024) instructions, line 12 chart and Standard Deduction Worksheet for Dependents"),
        "schema": {"ranges_from": "decision 5 (DL-0107): every threshold 26 U.S.C. 63(c), (f) and Rev. Proc. 2023-34 section 3.15 name, plus one step beyond the last; hints are those thresholds",
                   "fields": [FILING,
                              boolean("dependent", "26 U.S.C. 63(c)(5): limit for an individual another taxpayer may claim"),
                              integer("earned_income", 0, 40000, [450, 850, 1300, 14600, 21900, 29200], "26 U.S.C. 63(c)(5) as indexed: greater of $1,300 or earned income + $450, not above the basic amount ($14,600 / $21,900 / $29,200, Rev. Proc. 2023-34 section 3.15); the Standard Deduction Worksheet for Dependents (2024) line 2 test, earned income more than $850; max is beyond the last"),
                              integer("age_head", 14, 90, [65], "26 U.S.C. 63(f)(1): attained age 65 before the close of the year"),
                              integer("age_spouse", 14, 90, [65], "26 U.S.C. 63(f)(1)(B): the spouse's age 65"),
                              boolean("blind_head", "26 U.S.C. 63(f)(2)"),
                              boolean("blind_spouse", "26 U.S.C. 63(f)(2)(B)"),
                              boolean("spouse_itemizes", "26 U.S.C. 63(c)(6)(A): married filing separately, spouse itemizes")]},
    },
}

# ------------------------------------------------------------------ the seven repository rows (run as named)
NOT_RUN_RANGES = ("ranges from the module's own documented parameters, NOT from the rule text (decision 5 not applied): "
                  "this row fails E3 by script before any input is sampled (the locked runner allows only 'import math' "
                  "and calls entry(one dict)), so the ranges decide nothing; checked 2026-12-12 against the module at the "
                  "listed commit")
SNAP_TWIN = "the JavaScript twin's ranges (#260 snap-shelter fixture, as in the mock materials)"
REPO_ROWS = {
    "C05": {"entry": "ExcessShelterDeduction",
            "shape": "a class: ExcessShelterDeduction(adjusted_income, rent_or_mortgage, homeowners_insurance_and_taxes, household_includes_elderly_or_disabled, state_or_territory, household_size, max_shelter_deductions, utility_costs, utility_allowance, mandatory_standard_utility_allowances, standard_utility_allowances).calculate() returning a DeductionResult object; imports typing and two local modules",
            "e4": ("pass", "7 CFR 273.9(d)(6)(ii) is a federal regulation published by USDA FNS in the eCFR, public domain, stable citation", "7 CFR 273.9(d)(6)(ii)"),
            "e7": ("fail", "two of its eleven inputs are open dictionaries (max_shelter_deductions, standard_utility_allowances: per-state program tables passed in), so the inputs are not a closed, typed list"),
            "fields": [integer("adjusted_income", 0, 6000, [], SNAP_TWIN), integer("rent_or_mortgage", 0, 3000, [], SNAP_TWIN),
                       integer("homeowners_insurance_and_taxes", 0, 1000, [], SNAP_TWIN),
                       boolean("household_includes_elderly_or_disabled", "constructor argument"),
                       enum("state_or_territory", ["IL", "VA"], SNAP_TWIN), integer("household_size", 1, 20, [4], SNAP_TWIN),
                       integer("utility_costs", 0, 1000, [], "constructor argument; module's own parameter"),
                       enum("utility_allowance", ["NONE", "HEATING_AND_COOLING"], SNAP_TWIN),
                       boolean("mandatory_standard_utility_allowances", "constructor argument")]},
    "C06": {"entry": "NetIncome",
            "shape": "a class: NetIncome(input_data: InputData, gross_income, standard_deductions: Dict, max_shelter_deductions: Dict, child_support_payments_treatment, mandatory_standard_utility_allowances, standard_utility_allowances: Dict, standard_medical_deduction, standard_medical_deduction_amount).calculate(); imports typing and eight local modules",
            "e4": ("pass", "7 CFR 273.9 and 273.10 are federal regulations published by USDA FNS in the eCFR, public domain, stable citations", "7 CFR 273.9(c)-(d) and 273.10(e)(1)"),
            "e7": ("fail", "its first input is an InputData object and three others are open dictionaries (per-state program tables), so the inputs are not a closed, typed list"),
            "fields": [integer("gross_income", 0, 6000, [], SNAP_TWIN),
                       boolean("mandatory_standard_utility_allowances", "constructor argument"),
                       boolean("standard_medical_deduction", "constructor argument"),
                       integer("standard_medical_deduction_amount", 0, 1000, [], "constructor argument; module's own parameter")]},
    "C18": {"entry": "NewZealand",
            "shape": "a class: NewZealand(*args, **kwargs) built on ObservedHolidayBase and three mixins; holidays are populated into a dict of datetime.date keys; imports datetime and four local modules",
            "e4": ("pass", "Holidays Act 2003 (NZ) ss. 44-45A, published by the New Zealand Parliament at legislation.govt.nz; no copyright in Acts (Copyright Act 1994 (NZ) s. 27); stable citation. Not checked: the Matariki dates, which sit in a schedule of a later Act", "Holidays Act 2003 (NZ), ss. 44, 45, 45A"),
            "e7": ("fail", "the constructor takes *args and **kwargs (years, subdiv, observed, language, categories, ...), so the inputs are not a closed, typed list"),
            "fields": [integer("year", 1894, 2100, [], "the module's start_year 1894; upper bound the module's own year range"),
                       boolean("observed", "constructor keyword")]},
    "C23": {"entry": "IncomeTaxCalculator",
            "shape": "a class: IncomeTaxCalculator.calculate(income, province) (classmethod) returning an IncomeTaxEstimate of Decimals; prints to stdout; imports decimal and six local modules",
            "e4": ("fail", "the listed rule, 'CRA federal and provincial tax rates and brackets', is a CRA web page of rates, not one written rule with a stable citation; the brackets come from the Income Tax Act s. 117 and thirteen provincial and territorial statutes, and the module also computes CPP, EI and QPIP contributions under other Acts", "none: the list names a web page of rates"),
            "e7": ("pass", "two inputs: income (a number) and province (one of the 13 codes), a closed, typed list"),
            "fields": [integer("income", 0, 300000, [], "the classmethod's income argument; module's own parameter"),
                       enum("province", ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"], "ProvinceOrTerritory enum in the module's package")]},
    "C24": {"entry": "calc_income_tax",
            "shape": "a function calc_income_tax(taxable_income: float, config: TaxConfig | None = None) -> float; imports math, dataclasses and three local modules (netto.config, netto.data_loader)",
            "e4": ("pass", "§ 32a EStG is federal law published at gesetze-im-internet.de; laws carry no copyright (§ 5 UrhG); stable citation", "§ 32a EStG"),
            "e7": ("pass", "taxable_income (a number) and an optional TaxConfig whose fields the module checks by type, a closed, typed list"),
            "fields": [integer("taxable_income", 0, 300000, [], "the function's taxable_income argument; module's own parameter")]},
    "C25": {"entry": "berechne_lohnsteuer_pap",
            "shape": "a function berechne_lohnsteuer_pap(brutto_jahr, steuerklasse, bundesland, mit_kirchensteuer, kinder, geburtsjahr, kv_zusatzbeitrag, ist_sachsen, jahr=2026, *, pkv, pkpv_monat_cent, pkpvagz_monat_cent, alv_pflichtversichert, rv_pflichtversichert) -> dict of floats; from-imports of three local modules",
            "e4": ("pass", "the BMF publishes the Programmablaufplan for wage-tax withholding 2026 as an official document; official works carry no copyright (§ 5 UrhG). Not checked: the date and reference number of the BMF letter that publishes it", "BMF Programmablaufplan für den Lohnsteuerabzug 2026"),
            "e7": ("pass", "fourteen typed parameters (numbers, booleans, one Bundesland text), a closed, typed list"),
            "fields": [integer("brutto_jahr", 0, 300000, [], "documented parameter: annual gross wage in EUR"),
                       integer("steuerklasse", 1, 6, [], "documented parameter: Steuerklasse 1-6"),
                       boolean("mit_kirchensteuer", "documented parameter"), integer("kinder", 0, 10, [], "documented parameter"),
                       integer("geburtsjahr", 1940, 2010, [], "documented parameter"), boolean("ist_sachsen", "documented parameter")]},
    "C26": {"entry": "Lohnsteuer2026Big",
            "shape": "a class: Lohnsteuer2026Big() with set(name, value) for about 40 PAP inputs, calculate(), and get(name); Decimal arithmetic through taxpy.big.Big; 686 lines; imports __future__, decimal and one local module",
            "e4": ("pass", "the BMF Programmablaufplan for wage-tax withholding 2026, as for C25. Not checked: the BMF letter's date and reference number", "BMF Programmablaufplan für den Lohnsteuerabzug 2026"),
            "e7": ("pass", "the inputs are the PAP's named input list (type_directory), each typed, a closed list"),
            "fields": [integer("re4", 0, 30000000, [], "PAP input RE4 (cents); module's own parameter"),
                       integer("stkl", 1, 6, [], "PAP input STKL"), integer("lzz", 1, 4, [], "PAP input LZZ")]},
}
E8_REPO = ("pass", "a harmless domain (a tax, benefit or holiday computation) with synthetic inputs only")


def build():
    raw = open(LIST, "rb").read()
    if hashlib.sha256(raw).hexdigest() != LIST_SHA256:
        sys.exit(f"candidate list sha256 is not {LIST_SHA256}")
    cands = {c["id"]: c for c in json.loads(raw)["candidates"]}
    files, rows = {}, []
    script_sha = sha(os.path.join(ROOT, EXTRACT_SCRIPT))
    for cid in PY_IDS:
        c = cands[cid]
        if cid in EXTRACTIONS:
            x = EXTRACTIONS[cid]
            files[x["file"]] = os.path.join(FIX, x["fixture"], "module.py")
            man = json.load(open(os.path.join(FIX, x["fixture"], "manifest.json")))
            rd = x["reading"]
            if not rd.get("hand"):
                files[rd["path"]] = os.path.join(READ, rd["src"])
            row = {
                "id": cid, "entry": man["entry"], "schema": x["schema"],
                "runnable": {"kind": "extraction", "language": "python", "path": x["file"], "sha256": None,
                             "made_from": sorted(man["extraction"]["file_sha256"]),
                             "recipe": (f"python3 -I {EXTRACT_SCRIPT} <Tax-Calculator at {c['commit']}> <out dir>: function "
                                        f"{man['extraction']['function']} extracted by #260's extractor (docstrings kept), tax year "
                                        f"{man['extraction']['policy_year']} parameters written as one POLICY table, adapter below "
                                        "'# ---- adapter' (DL-0107's published extraction, fixed before the seed). Re-run with --check "
                                        "on 2026-12-12 from the fetched clone: byte for byte the same"),
                             "script": EXTRACT_SCRIPT, "script_sha256": script_sha},
                "reading": {"path": rd["path"], "sha256": None, "function": rd["function"], "by": rd["by"],
                            "spec": {"path": f"py/{cid}-SPEC.md", "sha256": sha(os.path.join(MAT, f"py/{cid}-SPEC.md")),
                                     "built_by": "python3 -I scripts/relay-audit-py-spec-excerpts.py <sources dir>"}},
                "e4": rec("pass", "26 U.S.C. and IRS revenue procedures and publications are works of the US Government, "
                                  "free to quote, published by the rule-making body with stable citations", citation=x["citation"]),
                "e7": rec("pass", "the extraction's adapter takes one closed, typed input (the schema below; every other "
                                  "taxpayer argument fixed at 0 by the published adapter)"),
                "e8": rec("pass", "a harmless domain (a US federal tax computation) with synthetic inputs only"),
            }
        else:
            r = REPO_ROWS[cid]
            row = {
                "id": cid, "entry": r["entry"],
                "schema": {"ranges_from": NOT_RUN_RANGES, "fields": r["fields"]},
                "e4": rec(r["e4"][0], r["e4"][1], citation=r["e4"][2]),
                "e7": rec(r["e7"][0], r["e7"][1] + ". The module as named: " + r["shape"]),
                "e8": rec(*E8_REPO),
                "note": ("runs only as named (DL-0107): the locked Python runner allows no import but 'math', no from-import, "
                         "and calls entry(one dict); this module is " + r["shape"].split(";")[0] + ", so E3 fails by script. "
                         "No reading is written for it (option (a): it cannot pass phase 1)."),
            }
        rows.append(row)
    return rows, files


def materialise(rows, files, write):
    out = {}
    for rel, src in files.items():
        out[rel] = open(src, "rb").read()
    hand = os.path.join(MAT, "py/C07-reading-eitc.py")
    shas = {rel: hashlib.sha256(b).hexdigest() for rel, b in out.items()}
    shas["py/C07-reading-eitc.py"] = sha(hand)
    for r in rows:
        for k in ("runnable", "reading"):
            if k in r:
                r[k]["sha256"] = shas[r[k]["path"]]
    doc = {"schema": "omnarai-relay-audit-selection-materials/0.1", "list_sha256": LIST_SHA256,
           "part": "Python rows (C05, C06, C07, C08, C09, C18, C23, C24, C25, C26), round 29 item 9A",
           "built_by": "python3 -I scripts/relay-audit-py-materials-build.py", "rows": rows}
    text = json.dumps(doc, indent=1, ensure_ascii=False) + "\n"
    if write:
        os.makedirs(os.path.join(MAT, "py"), exist_ok=True)
        for rel, b in out.items():
            open(os.path.join(MAT, rel), "wb").write(b)
        open(OUT, "w", encoding="utf-8").write(text)
        return True
    same = os.path.exists(OUT) and open(OUT, encoding="utf-8").read() == text
    for rel, b in out.items():
        p = os.path.join(MAT, rel)
        same = same and os.path.exists(p) and open(p, "rb").read() == b
    return same


def preview(out_path, js_path=None):
    part = json.load(open(OUT, encoding="utf-8"))
    ids = [c["id"] for c in json.load(open(LIST, encoding="utf-8"))["candidates"]]
    have = {r["id"]: r for r in part["rows"]}
    if js_path:
        for r in json.load(open(js_path, encoding="utf-8"))["rows"]:
            have.setdefault(r["id"], r)
    stub = lambda i: {"id": i, "entry": "preview_stub", "schema": {"fields": [{"name": "preview_stub", "type": "boolean"}]},
                      "e4": {"verdict": "fail", "reason": "PREVIEW stub: Claude Duet's row", "by": "PREVIEW stub", "citation": "none"},
                      "e7": {"verdict": "fail", "reason": "PREVIEW stub: Claude Duet's row", "by": "PREVIEW stub"},
                      "e8": {"verdict": "fail", "reason": "PREVIEW stub: Claude Duet's row", "by": "PREVIEW stub"}}
    doc = {"schema": part["schema"], "list_sha256": part["list_sha256"],
           "label": "PREVIEW, NOT THE SELECTION: the Python part with stub rows for every other id",
           "rows": [have.get(i) or stub(i) for i in ids]}
    open(out_path, "w", encoding="utf-8").write(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["--preview"]:
        preview(a[1], a[3] if a[2:3] == ["--materials-js"] else None)
        sys.exit(0)
    rows, files = build()
    if a == ["--check"]:
        ok = materialise(rows, files, write=False)
        print("materials: same" if ok else "materials: DIFFER from the build")
        sys.exit(0 if ok else 1)
    materialise(rows, files, write=True)
    print(f"wrote {os.path.relpath(OUT, ROOT)} ({len(rows)} rows) and {len(files)} files under materials/py/")
