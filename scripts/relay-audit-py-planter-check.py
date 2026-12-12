#!/usr/bin/env python3
"""Relay audit: the Python planter's census on #260's three Tax-Calculator extractions ONLY ($0; no model or provider
call; no network). Round 27 item 9A. POOL-CHECK material, NOT FOR SCORING: the three functions were already extracted
and examined in #260 (e05bd59); nothing here examines, ranks or picks a candidate module.

  python3 -I scripts/relay-audit-py-planter-check.py [--fixtures <dir>] [--shares 0.3333333333333333,0.5,1]
      [--seeds 5] [--sample 600] [--max-exposure-rate 0.25] [--json <file outside the repo>]

<dir> (default scripts/fixtures/relay-audit/instrument-check-py) holds taxcalc-stdded/, taxcalc-eitc/ and
taxcalc-childdeptaxcredit/ as built by scripts/relay-audit-py-build-fixtures.py; each module.py must match the pin below
or the run stops. For each module it prints (1) the fault census by kind (E6) and the largest K each table share allows,
and (2) planting at K = 12 and K = 20 under each table share, on --seeds fresh random seeds that are never printed and
never written. No key is written anywhere. No rule reading (oracle) exists for these fixtures yet, so there is no
rule-agreeing column and every K is an upper bound on what a rule-agreeing witness would allow. The table shares are
options for the curator, not a choice.
"""
import importlib.util
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.realpath(__file__))
_spec = importlib.util.spec_from_file_location("relay_audit_py", os.path.join(HERE, "lib", "relay_audit_py.py"))
ra = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ra)

PINS = {
    "taxcalc-stdded": "437c1ac87b3f22aa5cc6e40c2ea2a5658e4973ef85a657ad530e54bfd1afc897",
    "taxcalc-eitc": "b7346d98f040f44c1ca34e6ec4f56824afcd6c02c4f1541b4cda538ff104efe1",
    "taxcalc-childdeptaxcredit": "eedc386afbb73f56f162f47b599ec9fae7cd2dcf7c63d5709f6cb8e85f44597c",
}
KS, TIMEOUT = (12, 20), 20


def flag(args, name, default=None):
    return args[args.index("--" + name) + 1] if "--" + name in args else default


def share_name(s):
    return "1/3" if abs(s - 1 / 3) < 1e-6 else ra._share_key(s)


def rng_text(values):
    lo, hi = min(values), max(values)
    return str(lo) if lo == hi else f"{lo}-{hi}"


def main():
    args = sys.argv[1:]
    fx_dir = os.path.realpath(flag(args, "fixtures", os.path.join(HERE, "fixtures", "relay-audit", "instrument-check-py")))
    shares = [float(x) for x in flag(args, "shares", "0.3333333333333333,0.5,1").split(",")]
    seeds, sample, rate = int(flag(args, "seeds", "5")), int(flag(args, "sample", "600")), float(flag(args, "max-exposure-rate", "0.25"))
    if not all(0 <= s <= 1 for s in shares) or seeds < 1 or sample < 1 or not (0 < rate <= 1):
        print("bad flag value", file=sys.stderr)
        return 2
    json_out = flag(args, "json")
    repo = os.path.realpath(os.path.join(HERE, ".."))
    if json_out and os.path.realpath(json_out).startswith(repo + os.sep):
        print("--json must be outside the repository", file=sys.stderr)
        return 2
    print(f"PYTHON PLANTER {ra.PLANTER_VERSION} on #260's three Tax-Calculator extractions only. POOL-CHECK, NOT FOR SCORING. No candidate examined.")
    print(f"sample {sample} per seed · max exposure rate {rate} · table shares {', '.join(share_name(s) for s in shares)} (options, not a choice) · "
          f"{seeds} fresh random seeds per cell, never printed · no key written · no rule reading (oracle): no rule-agreeing column")
    report = {"planter": ra.PLANTER_VERSION, "sample": sample, "max_exposure_rate": rate, "shares": shares,
              "seeds_per_cell": seeds, "oracle": None, "modules": {}}
    for mid, pin in PINS.items():
        with open(os.path.join(fx_dir, mid, "module.py"), encoding="utf-8") as fh:
            source = fh.read()
        if ra.sha256(source) != pin:
            print(f"{mid}: module.py sha256 {ra.sha256(source)} is not the pinned {pin}; stopping", file=sys.stderr)
            return 1
        with open(os.path.join(fx_dir, mid, "manifest.json"), encoding="utf-8") as fh:
            manifest = ra.parse_strict_json(fh.read())
        base = dict(module_id=mid, source=source, entry="calc", schema=manifest["input_schema"], sample_size=sample,
                    timeout_s=TIMEOUT)
        out = {"module_sha256": pin, "lines": source.count("\n"), "census": [], "plants": {}}
        print(f"\n=== {mid} (sha256 {pin[:12]}…, {out['lines']} lines)")
        for _ in range(seeds):
            seed = "planter-check-" + os.urandom(16).hex()      # never printed
            out["census"].append(ra.fault_census(seed=seed, max_exposure_rate=rate, table_shares=shares, **base))
        cen = out["census"]
        print(f"E6 census by kind (range over {seeds} fresh samples): sites / breaks / never exposed / too easy / usable / usable lines")
        for k in ra.FAULT_KINDS:
            if not cen[0]["by_kind"][k]["sites"]:
                continue
            c = lambda f: rng_text([x["by_kind"][k][f] for x in cen])
            print(f"  {k:<15} {c('sites')} / {c('breaks')} / {c('never_exposed')} / {c('too_easy')} / {c('usable')} / {c('usable_lines')}")
        t = lambda f: rng_text([x["totals"][f] for x in cen])
        print(f"  {'all':<15} {t('sites')} / {t('breaks')} / {t('never_exposed')} / {t('too_easy')} / {t('usable')} / {t('usable_lines')}")
        print("  largest K that can be planted in full (greedy bound: one fault per line, table faults <= floor(share x K)): "
              + " · ".join(f"share {share_name(s)}: {rng_text([x['max_K_by_table_share'][ra._share_key(s)] for x in cen])}" for s in shares))
        for s in shares:
            for K in KS:
                cell = {"reached": 0, "tries": seeds, "kept_by_kind": [], "best_short": []}
                for _ in range(seeds):
                    seed = "planter-check-" + os.urandom(16).hex()  # never printed; the key is discarded
                    try:
                        p = ra.plant_module(seed=seed, K=K, max_exposure_rate=rate, max_table_share=s, test_only=True, **base)
                        cell["reached"] += 1
                        cell["kept_by_kind"].append({k: sum(1 for f in p["key"]["faults"] if f["operator"] == k) for k in ra.FAULT_KINDS
                                                     if any(f["operator"] == k for f in p["key"]["faults"])})
                    except ra.PlantError as e:
                        m = re.search(r"only (\d+) usable faults found", str(e))
                        cell["best_short"].append(int(m.group(1)))
                        cell["kept_by_kind"].append({"short_at": int(m.group(1)), **e.kept})
                out["plants"][f"share {share_name(s)} K {K}"] = cell
                kinds = " | ".join(", ".join(f"{'stopped at' if k == 'short_at' else k} {v}" for k, v in x.items()) for x in cell["kept_by_kind"])
                print(f"plant share {share_name(s):<4} K {K}: reached on {cell['reached']} of {seeds} seeds"
                      + (f", the others stopped at {', '.join(map(str, cell['best_short']))}" if cell["best_short"] else "")
                      + f" · by kind per seed: {kinds}")
        report["modules"][mid] = out
    if json_out:
        with open(json_out, "w", encoding="utf-8") as fh:
            fh.write(json.dumps(report, indent=2) + "\n")
        print(f"\nwrote {json_out} (no seed, no key)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
