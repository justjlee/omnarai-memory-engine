#!/usr/bin/env python3
"""Exploratory, post hoc. The checks that decide the reading are in preregistration.md (pushed before any call).

Same analysis as revision-distance.py, with ONE change: revision distance = 1 - cosine similarity of the
text-embedding-3-small embeddings of the original and revised answers (in place of 1 - Jaccard of word sets).

  python3 -I revision-distance-embed.py <engine-repo> --cache <vectors.json> [--embed] [--out <distances.json>]

Without --embed it only reads the cache and spends nothing. With --embed it fetches the missing vectors from OpenAI
(key in the environment as OPENAI_API_KEY), refusing to start if the estimate exceeds the cap, and stopping if the
tokens actually billed would take it past the cap. Vectors are cached by the sha256 of each text.
"""
import hashlib, json, os, sys, time, urllib.request, statistics as st
from pathlib import Path

CAP_USD = 0.05
PRICE_PER_M = 0.02  # scripts/lib/model-prices.mjs: "text-embedding-3-small": [0.02, 0]
MODEL = "text-embedding-3-small"

args = sys.argv[1:]
def opt(name):
    return args[args.index(name) + 1] if name in args else None
repo = Path(args[0] if args and not args[0].startswith("--") else ".")
cache_path = Path(opt("--cache") or "embeddings-cache.json")
out_path = opt("--out")
run = repo / "analysis" / "utility-v2" / "run"

def load(p):
    return [json.loads(l) for l in open(p, encoding="utf-8") if l.strip()]

def h(t):
    return hashlib.sha256(t.encode("utf-8")).hexdigest()

def jaccard_dist(a, b):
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

# ── Data (exactly as revision-distance.py selects it) ──────────────────────────────────────────────
data = {}
for sub in ("A", "B"):
    cons = {(r["qid"], r["model_id"]): r for r in load(run / f"consumers-{sub}.jsonl") if r["status"] == "ok"}
    jud = {(r["qid"], r["model_id"]): r for r in load(run / f"judges-{sub}.jsonl") if r["status"] == "ok"}
    data[sub] = (cons, jud)
texts = {}
for cons, _ in data.values():
    for r in cons.values():
        for k in ("original", "placebo", "treatment"):
            texts[h(r[k])] = r[k]

# ── Embeddings ─────────────────────────────────────────────────────────────────────────────────────
cache = json.loads(cache_path.read_text()) if cache_path.exists() else {}
missing = [k for k in texts if k not in cache]
spend = {"model": MODEL, "texts": len(texts), "fetched": 0, "tokens": 0, "usd": 0.0}
if missing:
    if "--embed" not in args:
        sys.exit(f"{len(missing)} of {len(texts)} texts have no cached vector; add --embed to fetch them (paid, cap ${CAP_USD})")
    key = os.environ.get("OPENAI_API_KEY", "").strip().strip('"')
    if key.endswith("\\n"):
        key = key[:-2]
    if not key:
        sys.exit("OPENAI_API_KEY is not set")
    est_tokens = sum(len(texts[k]) for k in missing) / 3  # deliberately high: English runs about 4 characters a token
    est_usd = est_tokens / 1e6 * PRICE_PER_M
    print(f"Estimate (high): {est_tokens:,.0f} tokens, ${est_usd:.4f} for {len(missing)} texts; cap ${CAP_USD}")
    if est_usd > CAP_USD:
        sys.exit("estimate exceeds the cap: nothing called")
    for i in range(0, len(missing), 100):
        batch = missing[i:i + 100]
        body = json.dumps({"model": MODEL, "input": [texts[k] for k in batch]}).encode()
        req = urllib.request.Request("https://api.openai.com/v1/embeddings", data=body, headers={"authorization": f"Bearer {key}", "content-type": "application/json"})
        for attempt in range(4):
            try:
                with urllib.request.urlopen(req, timeout=60) as resp:
                    res = json.loads(resp.read())
                break
            except Exception as e:  # transport retry only; a 4xx other than 429 will repeat and then stop
                if attempt == 3:
                    raise
                time.sleep(2 * (attempt + 1))
        for item in res["data"]:
            cache[batch[item["index"]]] = [round(x, 7) for x in item["embedding"]]
        spend["fetched"] += len(batch)
        spend["tokens"] += res["usage"]["total_tokens"]
        spend["usd"] = spend["tokens"] / 1e6 * PRICE_PER_M
        cache_path.write_text(json.dumps(cache))
        if spend["usd"] > CAP_USD:
            sys.exit(f"stopped: billed tokens reached ${spend['usd']:.4f}, over the cap")
    print(f"Fetched {spend['fetched']} vectors: {spend['tokens']:,} tokens, ${spend['usd']:.5f}")

def cos_dist(a, b):
    va, vb = cache[h(a)], cache[h(b)]
    dot = sum(x * y for x, y in zip(va, vb))
    na = sum(x * x for x in va) ** 0.5
    nb = sum(y * y for y in vb) ** 0.5
    return 1 - dot / (na * nb)

# ── The analysis, under both metrics ───────────────────────────────────────────────────────────────
rows, checks = [], {}
for sub in ("A", "B"):
    cons, jud = data[sub]
    keys_all = [k for k in cons if k in jud]
    D = {}
    for k in keys_all:
        r = cons[k]
        D[k] = {"jp": jaccard_dist(r["original"], r["placebo"]), "jt": jaccard_dist(r["original"], r["treatment"]),
                "ep": cos_dist(r["original"], r["placebo"]), "et": cos_dist(r["original"], r["treatment"])}
        rows.append({"substudy": sub, "qid": k[0], "model_id": k[1], "tier": r["tier"], "verdict": jud[k]["verdict"],
                     "jaccard_placebo": round(D[k]["jp"], 6), "jaccard_treatment": round(D[k]["jt"], 6),
                     "cosine_placebo": round(D[k]["ep"], 6), "cosine_treatment": round(D[k]["et"], 6)})
    models = sorted({m for (_, m) in cons}, key=lambda m: (cons[next(k for k in cons if k[1] == m)]["tier"], m))
    print(f"\n== Sub-study {sub} ({'stored Atlas answers' if sub == 'A' else 'fresh answers from current flagships'}) ==")
    print(f"{'model':24s} {'tier':9s} {'n':>3s} {'trt wins':>8s} {'less (words)':>13s} {'less (embed)':>13s} {'cos plc':>8s} {'cos trt':>8s}")
    less_w, less_e, wins = [], [], []
    for m in models:
        keys = [k for k in keys_all if k[1] == m]
        lw = sum(1 for k in keys if D[k]["jt"] < D[k]["jp"])
        le = sum(1 for k in keys if D[k]["et"] < D[k]["ep"])
        w = sum(1 for k in keys if jud[k]["verdict"] == "treatment")
        print(f"{m:24s} {cons[keys[0]]['tier']:9s} {len(keys):3d} {w:8d} {lw:13d} {le:13d} {st.mean(D[k]['ep'] for k in keys):8.3f} {st.mean(D[k]['et'] for k in keys):8.3f}")
        less_w.append(lw); less_e.append(le); wins.append(w)
    rho_w, rho_e = spearman(less_w, wins), spearman(less_e, wins)
    print(f"Spearman rho across the {len(models)} consumers, 'changed less under treatment' vs 'treatment wins': words {rho_w:+.2f} · embeddings {rho_e:+.2f}")
    diff = lambda k, a, b: D[k][b] - D[k][a]
    pt = [k for k in keys_all if jud[k]["verdict"] == "treatment"]
    pp = [k for k in keys_all if jud[k]["verdict"] == "placebo"]
    gw_t, gw_p = st.mean(diff(k, "jp", "jt") for k in pt), st.mean(diff(k, "jp", "jt") for k in pp)
    ge_t, ge_p = st.mean(diff(k, "ep", "et") for k in pt), st.mean(diff(k, "ep", "et") for k in pp)
    print(f"Mean (treatment - placebo) distance, judges preferred treatment (n={len(pt)}) vs placebo (n={len(pp)}): words {gw_t:+.3f} vs {gw_p:+.3f} · embeddings {ge_t:+.4f} vs {ge_p:+.4f}")
    checks[f"rho_{sub}"] = (rho_e, rho_e <= -0.40)
    checks[f"gap_{sub}"] = ((ge_t, ge_p), ge_t > ge_p)

allj = [x for r in rows for x in (r["jaccard_placebo"], r["jaccard_treatment"])]
alle = [x for r in rows for x in (r["cosine_placebo"], r["cosine_treatment"])]
print(f"\nRank correlation of the two distance measures over {len(allj)} revisions: {spearman(allj, alle):+.2f}")

held = [n for n, (_, ok) in checks.items() if ok]
order = ["rho_A", "rho_B", "gap_A", "gap_B"]
print("\nPreregistered checks (preregistration.md):")
for i, n in enumerate(order, 1):
    v, ok = checks[n]
    shown = f"{v:+.2f}" if n.startswith("rho") else f"{v[0]:+.4f} vs {v[1]:+.4f}"
    print(f"  {i}. {n}: {shown} → {'holds' if ok else 'does not hold'}")
k = len(held)
print(f"Verdict: {k} of 4 hold → " + ("the pattern SURVIVES the better metric" if k == 4 else "WEAKENED" if k >= 2 else "the pattern DISAPPEARS"))

if out_path:
    Path(out_path).write_text(json.dumps({"metric": f"1 - cosine({MODEL}, full dimensions)", "spend": spend if missing else "all vectors from cache",
                                          "checks": {n: {"value": checks[n][0], "holds": checks[n][1]} for n in order},
                                          "verdict_checks_held": k, "instances": rows}, indent=1) + "\n")
