#!/usr/bin/env python3
"""Relay audit selection script, Python side (round 28 item 8A). DRAFT, NOT REGISTERED. $0, no network.

Called by scripts/lib/relay-audit-select.mjs with one job as JSON on stdin; prints one JSON answer on stdout.
  python3 -I -S -B scripts/relay-audit-select-py.py imports   job {"source": text}
      -> the module's import statements, read with ast (nothing is executed): [{"module", "level", "names", "line"}]
  python3 -I -S -B scripts/relay-audit-select-py.py census    job {"module_id", "source", "entry", "schema", "seed",
      "sample", "max_exposure_rate", "timeout_s", "table_shares", "reading": null | {"source", "function"}}
      -> E3 (purity and the reference on the sample, through #274's locked runner) and E6 (#274's fault_census,
         without a rule reading, or with the reading supplied).

The module under test only ever runs in #274's locked child (python3 -I -S -B, audit hook, no files, no network,
no processes). A rule reading runs in this process, after the same purity check as a module.
"""
import ast
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.realpath(__file__))
_spec = importlib.util.spec_from_file_location("relay_audit_py", os.path.join(HERE, "lib", "relay_audit_py.py"))
ra = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ra)


def imports(job):
    tree = ast.parse(job["source"])
    out = []
    for n in ast.walk(tree):
        if isinstance(n, ast.Import):
            for a in n.names:
                out.append({"module": a.name, "level": 0, "names": [], "line": n.lineno})
        elif isinstance(n, ast.ImportFrom):
            out.append({"module": n.module or "", "level": n.level, "names": [a.name for a in n.names], "line": n.lineno})
    out.sort(key=lambda x: (x["line"], x["module"]))
    return out


def load_reading(reading):
    bad = ra.purity_problems(reading["source"])
    if bad:
        raise ValueError("rule reading refused: " + bad[0])
    g = {"__name__": "reading"}
    exec(compile(reading["source"], "reading.py", "exec"), g)
    fn = g.get(reading["function"])
    if not callable(fn):
        raise ValueError(f'rule reading has no function "{reading["function"]}"')
    return fn


def census(job):
    src, entry, schema = job["source"], job["entry"], job["schema"]
    purity = ra.purity_problems(src)
    if purity:
        return {"purity": purity, "reference_problems": None, "census": None}
    sp = ra.schema_problems(schema)
    if sp:
        return {"purity": [], "schema_problems": sp, "reference_problems": None, "census": None}
    inputs = ra.sample_inputs(schema, ra.SeededRandom(f'{job["seed"]}|inputs|{job["module_id"]}'), job["sample"])
    rp = ra.reference_problems(src, entry, inputs, job["timeout_s"])
    if rp:
        return {"purity": [], "reference_problems": rp[:5], "reference_problem_count": len(rp), "census": None}
    oracle = load_reading(job["reading"]) if job.get("reading") else None
    c = ra.fault_census(job["module_id"], src, entry, schema, job["seed"], job["sample"], job["max_exposure_rate"],
                        job["timeout_s"], oracle=oracle, table_shares=tuple(job["table_shares"]))
    return {"purity": [], "reference_problems": [], "census": c}


def main(argv):
    if len(argv) != 1 or argv[0] not in ("imports", "census"):
        print("usage: relay-audit-select-py.py imports|census  (job as JSON on stdin)", file=sys.stderr)
        return 2
    job = ra.parse_strict_json(sys.stdin.read())
    try:
        ans = imports(job) if argv[0] == "imports" else census(job)
    except SyntaxError as err:
        ans = {"error": f"syntax error: {err.msg} on line {err.lineno}"}
    except (ValueError, RuntimeError) as err:
        ans = {"error": str(err)}
    sys.stdout.write(json.dumps(ans, separators=(",", ":"), sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
