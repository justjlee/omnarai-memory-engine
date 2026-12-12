#!/usr/bin/env python3
"""Relay audit: the Python planter's census and planting on #260's three Tax-Calculator extractions WITH a rule reading
(oracle), so that only rule-agreeing witnesses count ($0; no model or provider call; no network). Round 28 item 9A.
POOL-CHECK material, NOT FOR SCORING: no candidate module is examined; the three functions were extracted in #260.

  python3 -I scripts/relay-audit-py-rule-census.py [--seeds 5] [--sample 600] [--max-exposure-rate 0.25]
      [--shares 0.3333333333333333,0.5,1] [--ks 8,10,12,16,20] [--json <file outside the repository>]

The readings are scripts/fixtures/relay-audit/rule-readings-py/{eitc,childdeptaxcredit,stdded}.py, each pinned below
by sha256 (EITC has two: the 2024 EIC Table, the default, and the section 32(a)-(b) formula as an option). For each
fixture and reading it prints (1) the E6 census with the rule-agreeing column (range over --seeds fresh samples) and
the largest K each table share allows, (2) planting at every K under every share on --seeds fresh seeds, each reached
or the count it stopped at, and (3) where the reading and the reference disagree on a fixed, named probe sample (count,
three examples, the clause), which a witness can never be. Seeds for (1) and (2) are fresh, never printed and never
written; every key is discarded (test_only=True). The shares and K values are options for the curator, not a choice.
"""
import importlib.util
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.realpath(__file__))


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


ra = _load("relay_audit_py", os.path.join(HERE, "lib", "relay_audit_py.py"))
FX = os.path.join(HERE, "fixtures", "relay-audit", "instrument-check-py")
RD = os.path.join(HERE, "fixtures", "relay-audit", "rule-readings-py")
MODULE_PINS = {
    "taxcalc-eitc": "b7346d98f040f44c1ca34e6ec4f56824afcd6c02c4f1541b4cda538ff104efe1",
    "taxcalc-childdeptaxcredit": "eedc386afbb73f56f162f47b599ec9fae7cd2dcf7c63d5709f6cb8e85f44597c",
    "taxcalc-stdded": "437c1ac87b3f22aa5cc6e40c2ea2a5658e4973ef85a657ad530e54bfd1afc897",
}
READING_FILES = {"taxcalc-eitc": "eitc.py", "taxcalc-childdeptaxcredit": "childdeptaxcredit.py",
                 "taxcalc-stdded": "stdded.py"}
PROBE_SEED = "rule-reading-disagreements-2026-12-12"   # a fixed, printed seed: the probe sample is not a planting sample
TIMEOUT = 20


def flag(args, name, default=None):
    return args[args.index("--" + name) + 1] if "--" + name in args else default


def share_name(s):
    return "1/3" if abs(s - 1 / 3) < 1e-6 else ra._share_key(s)


def rng_text(values):
    lo, hi = min(values), max(values)
    return str(lo) if lo == hi else f"{lo}-{hi}"


def readings():
    """(fixture, reading label, oracle function, reading file sha256) in the assignment's order."""
    out = []
    for mid in ("taxcalc-eitc", "taxcalc-childdeptaxcredit", "taxcalc-stdded"):
        path = os.path.join(RD, READING_FILES[mid])
        with open(path, encoding="utf-8") as fh:
            sha = ra.sha256(fh.read())
        mod = _load("reading_" + mid.replace("-", "_"), path)
        out.append((mid, "rule reading" + (" (2024 EIC Table, default)" if mid == "taxcalc-eitc" else ""), mod.calc, sha, mod))
        if mid == "taxcalc-eitc":
            out.append((mid, "rule reading, option: 32(a)-(b) formula, no table", mod.calc_formula, sha, mod))
    return out


def clause_of(mid, label, inp, mine, ref):
    """Name the clause behind a disagreement (for the report only; never used to plant or score)."""
    if mid == "taxcalc-eitc":
        if "formula" in label:
            if max(inp["agi"], inp["earned_income"]) >= 59899 and mine == {"eitc_cents": 0}:
                return "Rev. Proc. 2023-34 3.06(1) completed phaseout / Pub 596: no credit at the completed amount or more"
            return "32(a)(2): other"
        return "32(f)(1): the credit is the EIC Table amount ($50 rows, whole dollars); the reference is the exact formula"
    if mid == "taxcalc-childdeptaxcredit":
        excess = inp["agi"] - (400000 if inp["filing_status"] == "married_joint" else 200000)
        if excess > 0 and excess % 1000 and not inp["exact"]:
            return ("24(b)(1) \"for each $1,000 (or fraction thereof)\"; Schedule 8812 line 10 \"enter the next multiple "
                    "of $1,000\": the reference phases out continuously when exact is false")
        return "Schedule 8812 lines 8-16a: other"
    return "63: other"


def disagreements(mid, label, fn, source, schema, sample):
    inputs = ra.sample_inputs(schema, ra.SeededRandom(f"{PROBE_SEED}|{mid}"), sample)
    ref = ra.evaluate(source, "calc", inputs, TIMEOUT)
    agree = undecided = 0
    rows = []
    by_clause = {}
    for j, inp in enumerate(inputs):
        mine = fn(json.loads(json.dumps(inp)))
        if mine is None:
            undecided += 1
        elif ra.canonical(mine) == ref[j]:
            agree += 1
        else:
            c = clause_of(mid, label, inp, mine, json.loads(ref[j]))
            by_clause[c] = by_clause.get(c, 0) + 1
            rows.append({"input": inp, "reading": mine, "reference": json.loads(ref[j]), "clause": c})
    return {"probe_seed": PROBE_SEED, "sampled": len(inputs), "agree": agree, "undecided": undecided,
            "disagree": len(rows), "by_clause": by_clause, "examples": rows[:3]}


def main():
    args = sys.argv[1:]
    seeds, sample = int(flag(args, "seeds", "5")), int(flag(args, "sample", "600"))
    rate = float(flag(args, "max-exposure-rate", "0.25"))
    shares = [float(x) for x in flag(args, "shares", "0.3333333333333333,0.5,1").split(",")]
    ks = [int(x) for x in flag(args, "ks", "8,10,12,16,20").split(",")]
    if seeds < 1 or sample < 1 or not (0 < rate <= 1) or not all(0 <= s <= 1 for s in shares) or not all(k >= 1 for k in ks):
        print("bad flag value", file=sys.stderr)
        return 2
    json_out = flag(args, "json")
    repo = os.path.realpath(os.path.join(HERE, ".."))
    if json_out and os.path.realpath(json_out).startswith(repo + os.sep):
        print("--json must be outside the repository", file=sys.stderr)
        return 2
    print(f"PYTHON PLANTER {ra.PLANTER_VERSION} WITH RULE READINGS on #260's three Tax-Calculator extractions only. "
          "POOL-CHECK, NOT FOR SCORING. No candidate examined. Tax year 2024.")
    print(f"sample {sample} per seed · max exposure rate {rate} · table shares {', '.join(share_name(s) for s in shares)} · "
          f"K {', '.join(map(str, ks))} · {seeds} fresh random seeds per cell, never printed · no key written · "
          f"witness rule: {ra.ORACLE_WITNESS_RULE}")
    report = {"planter": ra.PLANTER_VERSION, "sample": sample, "max_exposure_rate": rate, "shares": shares, "ks": ks,
              "seeds_per_cell": seeds, "witness_rule": ra.ORACLE_WITNESS_RULE, "results": []}
    for mid, label, fn, rsha, _mod in readings():
        with open(os.path.join(FX, mid, "module.py"), encoding="utf-8") as fh:
            source = fh.read()
        if ra.sha256(source) != MODULE_PINS[mid]:
            print(f"{mid}: module.py sha256 is not the pinned {MODULE_PINS[mid]}; stopping", file=sys.stderr)
            return 1
        with open(os.path.join(FX, mid, "manifest.json"), encoding="utf-8") as fh:
            schema = ra.parse_strict_json(fh.read())["input_schema"]
        base = dict(module_id=mid, source=source, entry="calc", schema=schema, sample_size=sample, timeout_s=TIMEOUT,
                    oracle=fn)
        out = {"module": mid, "reading": label, "reading_file": "scripts/fixtures/relay-audit/rule-readings-py/" + READING_FILES[mid],
               "reading_sha256": rsha, "module_sha256": MODULE_PINS[mid], "census": [], "plants": {}}
        print(f"\n=== {mid} · {label} (reading sha256 {rsha[:12]}…)")
        for _ in range(seeds):
            seed = "rule-census-" + os.urandom(16).hex()       # never printed
            out["census"].append(ra.fault_census(seed=seed, max_exposure_rate=rate, table_shares=shares, **base))
        cen = out["census"]
        print(f"  inputs where the reading agrees with the reference: {rng_text([c['oracle_agreeing_inputs'] for c in cen])} of {sample}")
        print("  E6 by kind: sites / breaks / never exposed / too easy / usable / usable rule-agreeing / usable lines (rule-agreeing)")
        for k in ra.FAULT_KINDS:
            if not cen[0]["by_kind"][k]["sites"]:
                continue
            c = lambda f: rng_text([x["by_kind"][k][f] for x in cen])
            print(f"    {k:<15} {c('sites')} / {c('breaks')} / {c('never_exposed')} / {c('too_easy')} / {c('usable')} / "
                  f"{c('usable_rule_agreeing')} / {c('usable_lines')}")
        t = lambda f: rng_text([x["totals"][f] for x in cen])
        print(f"    {'all':<15} {t('sites')} / {t('breaks')} / {t('never_exposed')} / {t('too_easy')} / {t('usable')} / "
              f"{t('usable_rule_agreeing')} / {t('usable_lines')}")
        print("  largest K (greedy bound over rule-agreeing usable sites): "
              + " · ".join(f"share {share_name(s)}: {rng_text([x['max_K_by_table_share'][ra._share_key(s)] for x in cen])}" for s in shares))
        for s in shares:
            for K in ks:
                cell = {"reached": 0, "tries": seeds, "per_seed": []}
                for _ in range(seeds):
                    seed = "rule-plant-" + os.urandom(16).hex()  # never printed; the key is discarded
                    try:
                        p = ra.plant_module(seed=seed, K=K, max_exposure_rate=rate, max_table_share=s, test_only=True, **base)
                        cell["reached"] += 1
                        cell["per_seed"].append(K)
                        assert all(isinstance(f.get("agreeing"), int) and f["agreeing"] >= 1 for f in p["key"]["faults"])
                    except ra.PlantError as e:
                        m = re.search(r"only (\d+) usable faults found", str(e))
                        cell["per_seed"].append(int(m.group(1)))
                out["plants"][f"share {share_name(s)} K {K}"] = cell
                stopped = [x for x in cell["per_seed"] if x < K]
                print(f"  plant share {share_name(s):<4} K {K:>2}: reached on {cell['reached']} of {seeds}"
                      + (f", the others stopped at {', '.join(map(str, sorted(stopped)))}" if stopped else ""))
        d = disagreements(mid, label, fn, source, schema, sample)
        out["disagreements"] = d
        print(f"  reading vs reference on the probe sample (seed \"{PROBE_SEED}|{mid}\", {d['sampled']} inputs): "
              f"agree {d['agree']} · reading undecided (None) {d['undecided']} · disagree {d['disagree']} (never planted)")
        for c, n in d["by_clause"].items():
            print(f"    {n} × {c}")
        for e in d["examples"]:
            print(f"    e.g. {json.dumps(e['input'], sort_keys=True)} -> reading {json.dumps(e['reading'], sort_keys=True)}, "
                  f"reference {json.dumps(e['reference'], sort_keys=True)}")
        report["results"].append(out)
    if json_out:
        with open(json_out, "w", encoding="utf-8") as fh:
            fh.write(json.dumps(report, indent=2) + "\n")
        print(f"\nwrote {json_out} (no seed, no key)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
