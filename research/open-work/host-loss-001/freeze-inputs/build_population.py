#!/usr/bin/env python3
"""Host loss milestone 1: build the file list (population) from the closed problems' cited evidence files.

Claude Code (Anthropic), 19 Dec 2026, for the curator's values of 19 Dec 15:54 UTC (A1 closed_study, A2 data +
worksheets, A8 pre_published_else_m1_original). $0. Read-only: it reads the local git objects of a clone of
justjlee/omnarai-memory-engine (all origin refs fetched), the closed problems' packets saved from the engine, and
fetches each file ONCE from its canonical (origin) URL to hash the bytes. It fetches no alternate copy.

Usage (from the repository root, with every origin ref fetched):
  python3 -I research/open-work/host-loss-001/freeze-inputs/build_population.py <packets-dir> <out-dir>
<packets-dir> holds <work-id>.json for each closed problem (GET /api/open-work?id=<id>).
Writes <out-dir>/files.json (host-loss-files/1) and <out-dir>/population.json (provenance per file).
`path` in files.json is the repository-relative path (the capture step fills it into each source's URL template, so it
must not be a URL); the canonical (origin) URL, its commit and every pin source are in population.json.
"""
import hashlib, json, os, re, subprocess, sys, urllib.request

REPO = "justjlee/omnarai-memory-engine"
TODAY = "2026-12-19"  # a pin counts as pre-published only if published before this date (UTC)
SLICE_ID = "closed-problems-2026-12-19"
ENGINE = "https://engine.omnarai.org"

P = {  # the ten problems closed (solved or retired) on the engine's Open Work list, 19 Dec 2026
    "crux": "OMN-WORK-1795552339180-36d5104d", "handover": "OMN-WORK-1795552340807-e0ede0c4",
    "claude-harm": "OMN-WORK-1795552342511-35fa2536", "freshness": "OMN-WORK-1795552344199-f00030cc",
    "q5": "OMN-WORK-1796483167585-e6e4ef2d", "correction": "OMN-WORK-1796741280284-96c523a1",
    "relay-audit": "OMN-WORK-1797066711082-cc182172", "receipt-replay": "OMN-WORK-1797116463362-bd01c71a",
    "receive": "OMN-WORK-1797192734308-6fc54433", "rule-rebuild": "OMN-WORK-1797365009335-ee0dc5ed",
}

# (problem key, repository path, commit named by the record or None, where the record cites it, engine path or None)
# commit None = the record names no commit: origin/main if the file is there, else the branch tip that holds it.
C = []
def add(pk, path, commit, cite, engine=None, want=None): C.append((pk, path, commit, cite, engine, want))

# 1. crux (retired): the files each published test result lists, with its sha256 (claims[].tests[].results.files)
for sub, c, vr in [("run-2026-11-25-relay001-p1", "6f24182", "OMN-VR-1795645545055-47b947f6"),
                   ("run-2026-11-29-relay001-p1-r2", "680ed7f", "OMN-VR-1795991602603-434dda6d")]:
    names = ["cells.json", "proposal.json", "receipt.json", "replies.jsonl", "score.json", "spend.json"]
    if sub.endswith("r2"): names.insert(1, "preregistration.md")
    for n in names: add("crux", f"research/open-work/crux-check/{sub}/{n}", c, f"results file list of {vr} (repository_copy names the folder and commit)")
r3 = "research/open-work/crux-check/run-2026-12-09-relay001-p1-r3"
for n in ["cells.json", "OPERATOR-NOTE.md", "preregistration.md", "proposal.json", "rerun-score/receipt.json", "replies.jsonl",
          "rerun-score/binding.json", "rerun-score/score.json", "receipt.json", "score.json", "spend.json"]:
    add("crux", f"{r3}/{n}", "cea0579", "results file list of OMN-VR-1796818448950-7f18ee69 (listed name mapped to the repository file by its sha256)")
for k, vr in enumerate(["OMN-VR-1796934839617-6f3cc6dd", "OMN-VR-1796934883682-ee3754f9", "OMN-VR-1796934961034-c4274a6e", "OMN-VR-1796935007698-464749ab"]):
    for n in ["cells.json", "proposal.json", "receipt.json", "replies.jsonl", "score.json", "spend.json"]:
        add("crux", f"research/open-work/crux-check/elim-gated-2026-12-10/runs/c{k}/{n}", "25f90e5",
            f"results file list of {vr} (repository_copy null; the folder is on branch crux-elim-gated-arms, commit 25f90e5, named by rule-rebuild RR-CL6)")
for n in ["baseline.json", "replies.jsonl", "spend.json"]:
    add("crux", f"research/open-work/crux-check/baseline-2026-11-24/{n}", None, "problem and closing record cite research/open-work/crux-check/baseline-2026-11-24/")
add("crux", "research/open-work/reviews/2026-11-29-claude-fable-5.2-OMN-WE-1795645492447.md", None, "claims[0].reviews[0].basis, with its sha256")

# 2. handover (retired)
for n in ["PROTOCOL.md", "RESULTS-PILOT-002.md", "REFUSAL-DIAGNOSTIC-001.md"]:
    add("handover", f"research/inheritance-001/{n}", "b8ece90", "problem objective / known_failures and closing record; served verbatim by the engine (SOURCE.txt)", f"/studies/inheritance-001/{n}")
add("handover", "research/inheritance-001/handover-run1-live/registration.json", "cbe517f", "curator_acts[0]: registration.json at cbe517f")
add("handover", "research/open-work/drafts/handover-run1-SIGNING-TEXT-r4-filled.md", "55ca272", "curator_acts[0]: signing text revision 4e (55ca272, sha256 bb82ec3a...0d0c)")
add("handover", "research/inheritance-001/handover-run1-rerun-live/out/call-log.json", None, "closing record follow_ups[1]: call-log.json (sha256 461897f6...)")
add("handover", "research/inheritance-001/handover-run1-rerun-live/out/raw-run.json", None, "closing record follow_ups[1]: raw-run.json (sha256 0efa7652...)")

add("handover", "research/inheritance-001/handover-run1-live/out/raw-run.json", None, "claims[1].tests[0].limitations[4]: raw-run sha256 fd0d6533... (file found by that hash)", want="fd0d65339a8b6b859e15a01823d23b33201ffe53cf07ec41f41404655660ea0c")

# 3. claude-harm (solved)
add("claude-harm", "docs/search-displacement-001/PREDICTION.txt", None, "claims[0].reviews[1].limitations[2]: PREDICTION.txt (the accepted proposal's locked prediction)")

# 4. freshness (solved)
add("freshness", "research/open-work/freshness-001/m1-policy.json", "91e1c33", "claims[1].tests[0].limitations[8]: policy archive omnarai-memory-engine@91e1c33")
add("freshness", "analysis/freshness-001/run-2-credit/run-binding.json", "b4e5e54", "claims[1].tests[0].limitations[8]: run binding archive @b4e5e54, sha256 b065138a...")
add("freshness", "analysis/freshness-001/run-2-credit/sensitivity.json", "b4e5e54", "claims[1].tests[0].limitations[8]: sensitivity sha256 24ed4bb9... (file found by that hash)")
add("freshness", "analysis/freshness-001/run-2/results.json", None, "claims[1].tests[0].scope_note: results sha256 63852fb6... (file found by that hash)", want="63852fb6d8cac50ef41c5319efb9e32b6b4695fa0ba87d01c76fd1f25f58df7c")
add("freshness", "analysis/freshness-001/run-2-credit/sensitivity-provenance.json", None, "claims[1].tests[0].limitations[10]: sha256 245d255e... (file found by that hash)", want="245d255e1ad78aab01b01d4b87a1358dc41dc334ad12b63bee9f98523dc592d1")
add("freshness", "docs/freshness-001/D4-HASHES.txt", None, "claims[1].tests[0].limitations[8]: run pin d4-code-manifest-sha256 f1512b4e... (file found by that hash)", want="f1512b4ee50e32af03b36af9a010dbc4e6cfcd61ee077b7b1641b1b870ac2ca1")
add("freshness", "docs/freshness-001-preregistration.md", "742c5f8", "claims[0].reviews[0]: docs/freshness-001-preregistration.md at 742c5f8")

# 5. q5 legibility (solved)
add("q5", "docs/q5-legibility/PREREGISTRATION.md", "616c9a3", "curator_acts[0]; claims[2].tests[0].limitations[3] (at main 616c9a3)")
add("q5", "docs/q5-legibility/PHASE1-RESULTS.md", None, "claims[1].tests[0].limitations[5] (PR #148)")
add("q5", "docs/q5-legibility/PHASE2-RESULTS.md", "fcc1a7a", "claims[2].tests[0].limitations[4] (PR #164, merge fcc1a7a)")
add("q5", "docs/q5-legibility/CHANGES-MILESTONE-4.md", None, "closing record what_we_now_know")
Q5 = {"phase1": None, "phase1-rerun": None, "phase1-combined": None, "phase2": "fcc1a7a"}
Q5FILES = {"phase1": ["sessions.json", "results.json", "snapshot.json", "scored.json", "spend-score.json"],
           "phase1-rerun": ["sessions.json", "results.json", "snapshot.json", "scored.json", "spend.json", "spend-score.json"],
           "phase1-combined": ["results.json"],
           "phase2": ["sessions.json", "released-q5.json", "results.json", "snapshot.json", "scored.json", "spend.json"]}
for d, c in Q5.items():
    for n in Q5FILES[d]:
        cite = "claims[1].tests[0].limitations[5]: analysis/q5-legibility/ (PR #148)" if c is None else "claims[2].tests[0].limitations[4]: analysis/q5-legibility/phase2 (merge fcc1a7a)"
        add("q5", f"analysis/q5-legibility/{d}/{n}", c, cite)

# 6. correction relay (solved)
add("correction", "research/open-work/drafts/correction-two-handoffs-TERMS.md", None, "problem objective: Full terms")
for n in ["score.json", "heldout-cases.json", "heldout-key.json", "heldout-SEED.txt"]:
    add("correction", f"research/open-work/correction-relay/released-run-001/{n}", "a7de942", "curator_acts[1..2] and claims[2].reviews[0]: released key, cases, seed and score on PR #341 at a7de942")
for n in ["records.json", "summary.json"]:
    add("correction", f"research/open-work/correction-relay/live/run-001/{n}", "a7de942", "claims[2].tests[0] (records.json; verifier reads summary.json); released with the records at a7de942")
for n in ["HASHES.txt", "materials/RULEBOOK.md", "materials/FLAWED-RECORD.md", "practice/practice-key.json"]:
    add("correction", f"research/open-work/correction-relay/{n}", "5894afd", "claims[0].reviews[0] (checked at 5894afd)")
for n in ["assignment.json", "c6c-out.txt", "SHA256SUMS.txt"]:
    add("correction", f"research/open-work/correction-relay/registration-r21/{n}", "85c0fd8", "claims[1].reviews[0] (ran at 85c0fd8: SHA256SUMS 13/13, assignment.json, c6c-out.txt)")

add("correction", "research/open-work/correction-relay/registration-r21/P6-M2-registration-r21.md", "85c0fd8", "curator_acts[1]: REG_SHA256 bb35ac25... of registration-r21 at 85c0fd8", want="bb35ac250a766ba05c5ea1080dadfb67e1dad98b381462c9dcbce65354b34e1b")
add("correction", "research/open-work/correction-relay/live/RUN-SHEET-001.json", "a7de942", "claims[2].tests[0].limitations[2]: run sheet sha256 8a4b0daf... (file found by that hash)", want="8a4b0daf0d4f2f1ae75e9cc0abb1ea5ef29903d2a1f15168b23053cb4979418c")
add("correction", "research/open-work/correction-relay/live/run-001/runlog.jsonl", "a7de942", "claims[2].tests[0].limitations[2]: run log sha256 cdf653ca... (file found by that hash)", want="cdf653ca0447a3bd5bc72652b846cf87d5c98c56308454f9fd4880b1e4bf2b31")

# 7. relay audit (retired)
add("relay-audit", "research/open-work/drafts/relay-audit-rule-systems-TERMS.md", "313b899", "problem objective: Full terms (no commit named; the refs hold different versions, so the last version before the closure at 2026-12-12T23:01Z: 313b899)")
add("relay-audit", "research/open-work/relay-audit/selection/SELECTION-OFFICIAL-2026-12-12.json", "91c44c0", "retired.reason: the official selection (draft PR #285 91c44c0, result sha256 9c941c5a...)", want="9c941c5a4d64ed2dfac0856855b641cbfac9d060c4c7fecf1f39cdd5d3c77f78")

# 8. receipt replay (solved)
add("receipt-replay", "research/open-work/drafts/receipt-replay-TERMS.md", None, "problem objective: Full terms")
add("receipt-replay", "research/open-work/receipt-replay/run-2026-12-13/rows.jsonl", "38acc95", "curator_acts[2], claims[2].tests[0]: rows.jsonl sha256 6ca64b6b... (branch rr-m3-run-2026-12-13, 38acc95)")
add("receipt-replay", "research/open-work/receipt-replay/run-2026-12-13/run.json", "38acc95", "claims[2].tests[0].limitations[1]: run.json sha256 4eb87513...")
add("receipt-replay", "research/open-work/receipt-replay/sample-2026-12-12.jsonl", "16ff45a", "claims[2].tests[0].limitations[1]: sample 6388288d... (checker commit 16ff45a)")
add("receipt-replay", "research/open-work/receipt-replay/comparison-rule.json", "16ff45a", "claims[2].tests[0].limitations[1]: rule c2770dcd... (checker commit 16ff45a)", want="c2770dcd927783285698cfaa61a38abee9a3bf65b3bc3ca86ebf610b95214385")
add("receipt-replay", "research/open-work/receipt-replay/comparison-rule.json", "4d45e1f", "curator_acts[0].evidence: the rule as first frozen (DL-0113, 4d45e1f), sha256 85496e8b...", want="85496e8bb1392f468258233606f44246f53899adba72be67cc15af9b510877f4")
for n in ["01-OMN-VR-1796502000000-9856ca53", "02-OMN-VR-1796593797000-2f3214b6", "03-OMN-VR-1795645545055-47b947f6",
          "04-OMN-VR-1795991602603-434dda6d", "05-OMN-VR-1796818448950-7f18ee69", "06-OMN-VR-1796934839617-6f3cc6dd",
          "07-OMN-VR-1796934883682-ee3754f9", "08-OMN-VR-1796934961034-c4274a6e", "09-OMN-VR-1796935007698-464749ab"]:
    add("receipt-replay", f"research/open-work/receipt-replay/run-2026-12-13/bundles/{n}/bundle.json", "38acc95", "claims[2].tests[0].limitations[2]: each bundle.json sha256")
for d in ["phase1", "phase1-rerun"]:
    add("receipt-replay", f"analysis/q5-legibility/{d}/scored.json", None, "problem open_questions[3]: analysis/q5-legibility (phase1 plus phase1-rerun scored.json)")

# 9. reliable delivery (solved)
add("receive", "research/open-work/receive-001/PROTOCOL.md", "9f08daf", "curator_acts[0] and closing record: PROTOCOL.md 6f918b59 (9f08daf)")
add("receive", "research/open-work/receive-001/trial-T1/roster.json", "e5701478", "curator_acts[0]: roster+values trial-T1/roster.json a444ab06")
add("receive", "research/open-work/receive-001/trial-T1/act.json", "e5701478", "curator_acts[0]: act file trial-T1/act.json")
for n in ["table.json", "table.md"]:
    add("receive", f"research/open-work/receive-001/trial-T1/hold-1/count/{n}", "e5701478", "claims[1].reviews[0] and closing record: table.json and table.md (commit e5701478)")

# 10. rule rebuild (solved)
add("rule-rebuild", "research/open-work/drafts/rule-rebuild-001.clarifications-2026-12-15.md", "f5ad9ac", "problem open_questions[3]: RR-CL1-RR-CL6 at commit f5ad9ac")
add("rule-rebuild", "research/open-work/rule-rebuild-001/values-curator-2026-12-17.json", "ea05f98", "curator_acts[0]: values-curator-2026-12-17.json sha256 13a1ec24...bd1a at ea05f98")
for n in ["crux-reask.json", "legibility-001.json", "legibility-001-rerun.json"]:
    add("rule-rebuild", f"research/open-work/rule-rebuild-001/packets-m1/{n}", "ea05f98", "curator_acts[0]: Packets crux-reask 576a44d4, legibility-001 8d72b740, legibility-001-rerun f8a8ab2d")
add("rule-rebuild", "research/open-work/rule-rebuild-001/m2-run-2026-12-17/table.json", "44aa7e6", "curator_acts[1]: table 242c50d6... (frozen kit at 44aa7e6)")
add("rule-rebuild", "research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/manifest.json", "44aa7e6", "curator_acts[1]: replies manifest 31a328bc")
for n in ["A-crux-reask-OMN-X1797538559713.md", "A-legibility-001-OMN-X1797538570035.md", "A-legibility-001-rerun-OMN-X1797538614977.md",
          "B-crux-reask-OMN-X1797538300345.md", "B-legibility-001-OMN-X1797538312819.md", "B-legibility-001-rerun-OMN-X1797538323415.md"]:
    add("rule-rebuild", f"research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/{n}", "44aa7e6", "curator_acts[1]: the 6 programs listed in the replies manifest")
add("rule-rebuild", "research/open-work/rule-rebuild-001/m3-2026-12-18/TEXT-FIX.md", "865518f", "claims[3].reviews[0]: m3-2026-12-18/TEXT-FIX.md (#358 at 865518f)")
add("rule-rebuild", "research/open-work/receipt-replay/run-2026-12-13/rows.jsonl", "38acc95", "problem open_questions[9] RR-CL6: reference rows.jsonl at 38acc95")
add("rule-rebuild", "research/open-work/crux-check/elim-gated-2026-12-10/REGISTRATION.md", "25f90e5", "problem open_questions[9] RR-CL6: REGISTRATION.md at 25f90e5")


# Hashes the records publish NEXT TO a file's name (full or a prefix). Each must agree with the bytes read at the
# canonical URL; a disagreement is reported (it would be PIN_MISMATCH), never silently replaced.
EXPECT = {
    "research/open-work/reviews/2026-11-29-claude-fable-5.2-OMN-WE-1795645492447.md": "fc251ae25a09263167166bc3abb7a32c8e847da99ac0c7dfd8e",
    "research/open-work/drafts/handover-run1-SIGNING-TEXT-r4-filled.md": "bb82ec3a",
    "research/inheritance-001/handover-run1-rerun-live/out/call-log.json": "461897f6",
    "research/inheritance-001/handover-run1-rerun-live/out/raw-run.json": "0efa7652",
    "analysis/freshness-001/run-2-credit/run-binding.json": "b065138a05ec44802c9d6d6c5f840fc2453c77a5e3226ee75918ef4f0931ea82",
    "analysis/freshness-001/run-2-credit/sensitivity.json": "24ed4bb9183328f9e38db0a8727bc121009a9918807ead9a84e829d288bd6bf0",
    "research/open-work/correction-relay/released-run-001/score.json": "4982c94f1f4aad7d78208fae26c9fbc428b51c855220e92062e98ca78990bdf0",
    "research/open-work/correction-relay/released-run-001/heldout-cases.json": "6e8c7c6494bd399cd634a891c794f92f70c9570619d7e29c12d4fac49f8efcce",
    "research/open-work/correction-relay/live/run-001/records.json": "1635c98663d50bd26deae1d000901a06420cc163b0279e75f4cb8c26cc1e7d08",
    "research/open-work/freshness-001/m1-policy.json": "4c38219ab8e527270bb88cb745316a5d896270f8e8d111afc68266789f5d04a1",
    "research/open-work/receipt-replay/run-2026-12-13/bundles/01-OMN-VR-1796502000000-9856ca53/bundle.json": "825ae2f1711e3b0a777e45a97efeca81ca5f81ee89418ea9bcc79c75fef19bed",
    "research/open-work/correction-relay/released-run-001/heldout-key.json": "fefa32807df4d0ab2b366a91a0c304800b60f1d2841c6a134a8d2a8af02b10d6",
    "research/open-work/receipt-replay/run-2026-12-13/rows.jsonl": "6ca64b6b2dd29cd37ceb30396423ae61cab84017add71dacf52bfdecfaa569b9",
    "research/open-work/receipt-replay/run-2026-12-13/run.json": "4eb87513400e002f15d7f8fec9ded013d23e5b2a2096b8198703b5a7c83cdb43",
    "research/open-work/receipt-replay/sample-2026-12-12.jsonl": "6388288d1596a37e698d8a74828d13ce5a83d50ce816f20388cb3eed3fb0d139",
    "research/open-work/receive-001/PROTOCOL.md": "6f918b59",
    "research/open-work/receive-001/trial-T1/roster.json": "a444ab06",
    "research/open-work/receive-001/trial-T1/hold-1/count/table.json": "45d5503e5d44296a9dfe11e834f8213cd38f3bd52b062fe58c561b5300bf68c9",
    "research/open-work/rule-rebuild-001/values-curator-2026-12-17.json": "13a1ec24",
    "research/open-work/rule-rebuild-001/packets-m1/crux-reask.json": "576a44d4",
    "research/open-work/rule-rebuild-001/packets-m1/legibility-001.json": "8d72b740",
    "research/open-work/rule-rebuild-001/packets-m1/legibility-001-rerun.json": "f8a8ab2d",
    "research/open-work/rule-rebuild-001/m2-run-2026-12-17/table.json": "242c50d61b24277eca002687f31b8a4b266e861034a4ba442877e950be7343e8",
    "research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/manifest.json": "31a328bc",
}


def results_pins(pkdir):
    """Every (name, sha256) a published test result lists for a closed problem (claims[].tests[].results.files)."""
    out = []
    for v in P.values():
        d = json.load(open(os.path.join(pkdir, f"{v}.json"), encoding="utf-8"))
        for c in d.get("claims", []):
            for t in c.get("tests", []):
                for f in ((t.get("results") or {}).get("files") or []):
                    out.append((v, t.get("receipt_id"), f["name"], f["sha256"]))
    return out


def git(*a, binary=False):
    out = subprocess.check_output(["git", *a])
    return out if binary else out.decode()

def refs():
    rows = []
    for line in git("for-each-ref", "--format=%(refname:short) %(objectname) %(committerdate:iso-strict)", "refs/remotes/origin").splitlines():
        r, o, d = line.split(" ", 2)
        rows.append((r, o, d))
    return rows

def blob_at(commit, path):
    r = subprocess.run(["git", "rev-parse", "--verify", "-q", f"{commit}:{path}"], capture_output=True)
    return r.stdout.decode().strip() if r.returncode == 0 else None

def sha_of(commit, path):
    return hashlib.sha256(git("show", f"{commit}:{path}", binary=True)).hexdigest()

def resolve(path, commit, want=None):
    if commit:
        full = git("rev-parse", f"{commit}^{{commit}}").strip()
        if blob_at(full, path) is None: raise SystemExit(f"{path} is not at {commit}")
        return full, f"commit named by the record ({commit})"
    main = git("rev-parse", "origin/main").strip()
    if blob_at(main, path) and (want is None or sha_of(main, path) == want): return main, "origin/main (the record names no commit)"
    hits = sorted((d, r, o) for r, o, d in refs() if r != "origin/HEAD" and blob_at(o, path))
    hits = [h for h in hits if h[0][:10] < TODAY and (want is None or sha_of(h[2], path) == want)]
    if not hits: raise SystemExit(f"{path} found on no ref")
    blobs = {blob_at(o, path) for d, r, o in hits}
    if len(blobs) != 1: raise SystemExit(f"{path} differs between refs {[(r) for d, r, o in hits]}")
    d, r, o = hits[0]
    why = "the record names no commit; the earliest-dated ref tip holding " + ("the bytes with the cited sha256" if want else "it (every ref holding it holds the same bytes)")
    return o, f"tip of {r} ({why})"

def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "omnarai-host-loss-freeze-inputs/1", "x-omnarai-self": "1"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.status, r.geturl(), r.read()

def main(pkdir, outdir):
    packets = {k: open(os.path.join(pkdir, f"{v}.json"), encoding="utf-8").read() for k, v in P.items()}
    # hash-publication corpus 1: every blob at a ref tip committed before TODAY, by content
    pub = {}
    for r, o, d in refs():
        if r == "origin/HEAD" or d[:10] >= TODAY: continue
        for line in git("ls-tree", "-r", o).splitlines():
            meta, path = line.split("\t", 1)
            if meta.split()[1] != "blob": continue
            pub.setdefault(meta.split()[2], (r, o, d, path))
    blobtext = {}
    proc = subprocess.Popen(["git", "cat-file", "--batch"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    for b in pub:
        proc.stdin.write((b + "\n").encode()); proc.stdin.flush()
        size = int(proc.stdout.readline().split()[2]); data = proc.stdout.read(size); proc.stdout.read(1)
        if size < 20_000_000: blobtext[b] = data
    proc.stdin.close()

    entries = {}
    for pk, path, commit, cite, engine, want in C:
        full, how = resolve(path, commit, want)
        local = git("show", f"{full}:{path}", binary=True)
        key = (path, hashlib.sha256(local).hexdigest())
        if key in entries:
            entries[key]["cited_by"].append({"problem": P[pk], "where": cite}); continue
        if engine:
            url = ENGINE + engine
        else:
            url = f"https://raw.githubusercontent.com/{REPO}/{full}/{path}"
        status, final, body = fetch(url)
        m1 = hashlib.sha256(body).hexdigest()
        entries[key] = {"want": want, "path": path, "commit": full, "commit_choice": how, "canonical_url": url, "final_url": final,
                        "http_status": status, "bytes": len(body), "m1_original_sha256": m1,
                        "local_git_sha256": key[1], "local_equals_canonical": m1 == key[1],
                        "cited_by": [{"problem": P[pk], "where": cite}]}
    # ids: the repository path; a path cited at two versions gets @<commit7>
    count = {}
    for (path, _), e in entries.items(): count[path] = count.get(path, 0) + 1
    out = []
    for (path, _), e in sorted(entries.items(), key=lambda kv: (kv[0][0], kv[1]["commit"])):
        fid = path if count[path] == 1 else f"{path}@{e['commit'][:7]}"
        cls = "worksheets" if path.endswith(".md") else "data"
        h = e["m1_original_sha256"]
        # pre-published pin: the file's full sha256 published before TODAY, (a) in an engine record of a closed
        # problem, or (b) in a public repository file at a ref tip committed before TODAY (not the file itself)
        where = []
        for pk, txt in packets.items():
            if h in txt: where.append(f"engine record /api/open-work?id={P[pk]} (packet text)")
        for b, data in blobtext.items():
            if h.encode() in data:
                r, o, d, p = pub[b]
                if p != path: where.append(f"github {p} at {o[:7]} ({r}, {d[:10]})")
        e.update({"file_id": fid, "class": cls, "pre_published_pin_sources": sorted(set(where))[:6],
                  "pre_published_pin_source_count": len(set(where))})
        out.append(e)
    problems = []
    for e in out:
        x = e.pop("want") or EXPECT.get(e["path"])
        if x is not None:
            e["named_hash_in_record"] = x
            if not e["m1_original_sha256"].startswith(x): problems.append(f"NAMED HASH DIFFERS {e['file_id']}: record {x}, bytes {e['m1_original_sha256']}")
    m1s = {e["m1_original_sha256"] for e in out}
    rp = results_pins(pkdir)
    for v, vr, name, h in rp:
        if h not in m1s: problems.append(f"RESULTS PIN NOT MATCHED {v} {vr} {name} {h}")
    for e in out:
        e["results_file_lists"] = sorted({f"{vr} lists {name}" for v, vr, name, h in rp if h == e["m1_original_sha256"]})
    for p in problems: print(p)
    files = {"format": "host-loss-files/1", "slice_id": SLICE_ID, "files": [
        {"file_id": e["file_id"], "path": e["path"], "class": e["class"],
         "published_pin_sha256": e["m1_original_sha256"] if e["pre_published_pin_source_count"] else None,
         "m1_original_sha256": e["m1_original_sha256"], "private": False, "sealed": False} for e in out]}
    os.makedirs(outdir, exist_ok=True)
    with open(os.path.join(outdir, "files.json"), "w", encoding="utf-8") as f: f.write(json.dumps(files, indent=2, sort_keys=True) + "\n")
    with open(os.path.join(outdir, "population.json"), "w", encoding="utf-8") as f:
        f.write(json.dumps({"format": "host-loss-population/1 (provenance; not read by the instrument)", "slice_id": SLICE_ID,
                            "built_from": {"problems": P, "today": TODAY}, "files": out}, indent=2, sort_keys=True) + "\n")
    print(f"population {len(out)}; pre-published {sum(1 for e in out if e['pre_published_pin_source_count'])}; "
          f"fallback {sum(1 for e in out if not e['pre_published_pin_source_count'])}; "
          f"local != canonical {sum(1 for e in out if not e['local_equals_canonical'])}")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
