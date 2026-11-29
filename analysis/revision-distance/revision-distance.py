#!/usr/bin/env python3
"""Exploratory, post hoc, NOT preregistered. Zero spend: reads only files already public in the engine repo.

Question: in utility v2 (analysis/utility-v2/run/), does the judged outcome track HOW MUCH a consumer
changed its answer under treatment (peer answers shown) versus placebo ("think again")?

Metric (deliberately crude, stated so it can be replaced): revision distance = 1 - Jaccard overlap of the
lower-cased word SETS of the original answer and the revised answer. "Revised less" = treatment distance
< placebo distance on that question.

Usage:  python3 -I revision-distance.py <path-to-engine-repo>
"""
import json, sys, statistics as st
from pathlib import Path

repo = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
run = repo / "analysis" / "utility-v2" / "run"

def load(p):
    return [json.loads(l) for l in open(p, encoding="utf-8") if l.strip()]

def dist(a, b):
    A, B = set(a.lower().split()), set(b.lower().split())
    return 1 - len(A & B) / len(A | B)

def spearman(xs, ys):
    def rank(v):
        order = sorted(range(len(v)), key=lambda i: v[i])
        r = [0.0] * len(v)
        i = 0
        while i < len(order):
            j = i
            while j + 1 < len(order) and v[order[j + 1]] == v[order[i]]:
                j += 1
            for k in range(i, j + 1):
                r[order[k]] = (i + j) / 2 + 1
            i = j + 1
        return r
    rx, ry = rank(xs), rank(ys)
    mx, my = st.mean(rx), st.mean(ry)
    num = sum((a - mx) * (b - my) for a, b in zip(rx, ry))
    den = (sum((a - mx) ** 2 for a in rx) * sum((b - my) ** 2 for b in ry)) ** 0.5
    return num / den if den else float("nan")

for sub in ("A", "B"):
    cons = {(r["qid"], r["model_id"]): r for r in load(run / f"consumers-{sub}.jsonl") if r["status"] == "ok"}
    jud = {(r["qid"], r["model_id"]): r for r in load(run / f"judges-{sub}.jsonl") if r["status"] == "ok"}
    models = sorted({m for (_, m) in cons}, key=lambda m: (cons[next(k for k in cons if k[1] == m)]["tier"], m))
    print(f"\n== Sub-study {sub} ({'stored Atlas answers' if sub == 'A' else 'fresh answers from current flagships'}) ==")
    print(f"{'model':24s} {'tier':9s} {'n':>3s} {'trt wins':>8s} {'revised LESS under trt':>23s} {'mean dist plc':>14s} {'mean dist trt':>14s}")
    less_counts, wins = [], []
    for m in models:
        keys = [k for k in cons if k[1] == m and k in jud]
        less = sum(1 for k in keys if dist(cons[k]["original"], cons[k]["treatment"]) < dist(cons[k]["original"], cons[k]["placebo"]))
        w = sum(1 for k in keys if jud[k]["verdict"] == "treatment")
        dp = st.mean(dist(cons[k]["original"], cons[k]["placebo"]) for k in keys)
        dt = st.mean(dist(cons[k]["original"], cons[k]["treatment"]) for k in keys)
        tier = cons[keys[0]]["tier"]
        print(f"{m:24s} {tier:9s} {len(keys):3d} {w:8d} {less:23d} {dp:14.3f} {dt:14.3f}")
        less_counts.append(less); wins.append(w)
    print(f"Spearman rho, across the {len(models)} consumers, between 'revised LESS under treatment' and 'treatment wins': {spearman(less_counts, wins):+.2f}")
    # within-instance: did the preferred revision change more?
    pref_t = [dist(cons[k]["original"], cons[k]["treatment"]) - dist(cons[k]["original"], cons[k]["placebo"]) for k in cons if k in jud and jud[k]["verdict"] == "treatment"]
    pref_p = [dist(cons[k]["original"], cons[k]["treatment"]) - dist(cons[k]["original"], cons[k]["placebo"]) for k in cons if k in jud and jud[k]["verdict"] == "placebo"]
    print(f"All consumers, mean (treatment - placebo) revision distance: when judges preferred treatment {st.mean(pref_t):+.3f} (n={len(pref_t)}); when they preferred placebo {st.mean(pref_p):+.3f} (n={len(pref_p)})")
