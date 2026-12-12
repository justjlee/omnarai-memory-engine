#!/usr/bin/env python3
"""
Load Tax-Calculator policy parameters for one tax year with plain `json`
(no pandas/numpy/paramtools), classify each argument of an extracted
function as POLICY / RECORD(type) / OTHER, and call the extracted
stdlib-only modules on hand-written scalar inputs.

Usage (python3 -I, run from py-check/, never from inside the repo):
  python3 -I run_taxcalc_extracted.py <repo/taxcalc dir> <extracted-dir> <year>

Parameter-year rule used here: for each label combination take the entry
with the largest year <= requested year (carry-forward).  This matches the
JSON for 2013-2026, where every indexed parameter is listed every year;
for years past the last listed year, Tax-Calculator itself inflates
indexed parameters using growfactors (NOT reproduced here).
"""
import importlib.util
import inspect
import json
import os
import sys

LABEL_ORDER = {
    "MARS": ["single", "mjoint", "mseparate", "headhh", "widow"],
    "EIC": ["0kids", "1kid", "2kids", "3+kids"],
}


def load_params(path, year):
    raw = json.load(open(path, encoding="utf-8"))
    params = {}
    for name, spec in raw.items():
        if name == "schema" or not isinstance(spec, dict) or "value" not in spec:
            continue
        best = {}
        for v in spec["value"]:
            if v["year"] > year:
                continue
            key = tuple((k, v[k]) for k in sorted(v) if k not in ("year", "value"))
            if key not in best or v["year"] > best[key][0]:
                best[key] = (v["year"], v["value"])
        if not best:
            continue
        keys = list(best)
        if keys == [()]:
            params[name] = best[()][1]
            continue
        label = keys[0][0][0]
        vec = [best[((label, lab),)][1] for lab in LABEL_ORDER[label]]
        if label == "EIC":
            vec.append(vec[-1])  # Tax-Calculator clones index 3 into index 4
        params[name] = vec
    return params, raw


def load_module(path):
    spec = importlib.util.spec_from_file_location(
        os.path.splitext(os.path.basename(path))[0], path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def classify(fn, params, recvars):
    rows = []
    for a in inspect.signature(fn).parameters:
        if a in params:
            rows.append((a, "POLICY", type(params[a]).__name__))
        elif a in recvars:
            rows.append((a, "RECORD", recvars[a]["type"]))
        else:
            rows.append((a, "OTHER", "?"))
    return rows


def call(fn, params, inputs):
    kw = {}
    for a in inspect.signature(fn).parameters:
        kw[a] = inputs[a] if a in inputs else params[a]
    return fn(**kw)


def main():
    tc_dir, ex_dir, year = sys.argv[1], sys.argv[2], int(sys.argv[3])
    params, raw = load_params(os.path.join(tc_dir, "policy_current_law.json"), year)
    rv = json.load(open(os.path.join(tc_dir, "records_variables.json"), encoding="utf-8"))
    recvars = {**rv["read"], **rv["calc"]}
    print(f"Tax year {year}: loaded {len(params)} policy parameters with plain json")
    for p in ("STD", "EITC_c", "EITC_ps", "CTC_c", "CTC_ps", "ODC_c", "STD_Dep",
              "STD_Aged", "EITC_InvestIncome_c", "EITC_sep_filers_elig"):
        print(f"  {p} = {params[p]}")

    zero = dict(e00300=0, e00400=0, e00600=0, c01000=0, e01100=0, e02000=0,
                e26270=0, earned_p=0, earned_s=0, c59660=0,
                credit_claim_urn=0.0)
    cases = {
        "EITC": [
            dict(zero, MARS=1, DSI=0, EIC=0, c00100=9000, earned=9000, age_head=30, age_spouse=0),
            dict(zero, MARS=4, DSI=0, EIC=1, c00100=20000, earned=20000, age_head=30, age_spouse=0),
            dict(zero, MARS=2, DSI=0, EIC=2, c00100=40000, earned=40000, age_head=40, age_spouse=38),
            dict(zero, MARS=1, DSI=0, EIC=0, c00100=9000, earned=9000, age_head=22, age_spouse=0),
            dict(zero, MARS=4, DSI=0, EIC=1, c00100=20000, earned=20000, age_head=30, age_spouse=0, e00300=20000),
        ],
        "ChildDepTaxCredit": [
            dict(age_head=35, age_spouse=33, nu18=2, n24=2, MARS=2, c00100=80000, XTOT=4, num=2,
                 c05800=6000, e07260=0, e07300=0, c07180=0, c07230=0, e07240=0, c07200=0,
                 exact=0, nu06=0, c07220=0, odc=0, codtc_limited=0),
            dict(age_head=35, age_spouse=0, nu18=1, n24=1, MARS=4, c00100=30000, XTOT=2, num=1,
                 c05800=500, e07260=0, e07300=0, c07180=0, c07230=0, e07240=0, c07200=0,
                 exact=0, nu06=0, c07220=0, odc=0, codtc_limited=0),
            dict(age_head=45, age_spouse=44, nu18=3, n24=3, MARS=2, c00100=412345, XTOT=5, num=2,
                 c05800=90000, e07260=0, e07300=0, c07180=0, c07230=0, e07240=0, c07200=0,
                 exact=1, nu06=0, c07220=0, odc=0, codtc_limited=0),
            dict(age_head=45, age_spouse=44, nu18=3, n24=3, MARS=2, c00100=412345, XTOT=5, num=2,
                 c05800=90000, e07260=0, e07300=0, c07180=0, c07230=0, e07240=0, c07200=0,
                 exact=0, nu06=0, c07220=0, odc=0, codtc_limited=0),
        ],
        "StdDed": [
            dict(DSI=0, earned=50000, age_head=40, age_spouse=0, MARS=1, MIDR=0, blind_head=0, blind_spouse=0, standard=0, e19800=0),
            dict(DSI=0, earned=50000, age_head=70, age_spouse=66, MARS=2, MIDR=0, blind_head=1, blind_spouse=0, standard=0, e19800=0),
            dict(DSI=1, earned=3000, age_head=17, age_spouse=0, MARS=1, MIDR=0, blind_head=0, blind_spouse=0, standard=0, e19800=0),
            dict(DSI=0, earned=50000, age_head=40, age_spouse=0, MARS=3, MIDR=1, blind_head=0, blind_spouse=0, standard=0, e19800=0),
        ],
    }
    for fname, clist in cases.items():
        mod = load_module(os.path.join(ex_dir, fname + ".py"))
        fn = getattr(mod, fname)
        rows = classify(fn, params, recvars)
        n = {k: sum(1 for r in rows if r[1] == k) for k in ("POLICY", "RECORD", "OTHER")}
        print(f"\n== {fname}: {len(rows)} args -> {n}")
        print("   POLICY:", [r[0] for r in rows if r[1] == "POLICY"])
        print("   RECORD:", [f"{r[0]}:{r[2]}" for r in rows if r[1] == "RECORD"])
        if n["OTHER"]:
            print("   OTHER:", [r[0] for r in rows if r[1] == "OTHER"])
        for c in clist:
            shown = {k: v for k, v in c.items() if not (k in zero and v == zero[k]) or k in ("MARS",)}
            out = call(fn, params, c)
            outs = out if isinstance(out, tuple) else (out,)
            print(f"   in={shown}\n     -> {out!r}  types={[type(o).__name__ for o in outs]}")


if __name__ == "__main__":
    main()
