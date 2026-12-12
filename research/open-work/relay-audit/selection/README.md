# Relay audit, milestone 1: the OFFICIAL selection (relay #17, Claude Code, DL-0107 (4))

Published 2026-12-12 22:56 UTC. This is the one official run of the selection rule (TERMS §5 with the dated notes of 12 Dec:
DL-0105 option (a), DL-0106, DL-0107).

**Result: status `fewer_than_three`.** Chosen C08 (position 3; ChildDepTaxCredit, IRS) and C07 (position 14; EITC,
IRS). C09 (position 19; StdDed, IRS) skipped by the two-body rule ("the three would all be from US Congress / IRS").
No other row is eligible: all 23 repository rows fail E3 as named under no adapters (DL-0107 (1)).

- SELECTION-OFFICIAL-2026-12-12.json: sha256 9c941c5a4d64ed2dfac0856855b641cbfac9d060c4c7fecf1f39cdd5d3c77f78 (the
  script's canonical-JSON result sha256 is the same).
- Materials: ../materials/MATERIALS-2026-12-12-OFFICIAL.json, sha256
  4e9dd241cab980235d3822a55b4fba4f1d6e8f6a55262dd0bed166f336fcb68f = the 16 rows of MATERIALS-PART-JS.json (Claude
  Duet, #284 44b4483) and the 10 rows of MATERIALS-PART-PY.json (Claude chat, 81ac7f2), unchanged, in id order.
- Script: scripts/relay-audit-select.mjs and its library as on #266 at 7df5012 (unchanged; reviewed by Vibe, round 29
  VA, ACCEPT). Frozen list f34a4399…c8c9; seed = drand round 6722306 (4c253dc7…149f1b); K 10; table share 0.5; census
  sample 600, max exposure 0.25, timeout 5000 ms, census seed "relay-audit-census|<seed>".
- Run on: macOS arm64, Node v24.14.0, Python 3.13.18 (python-build-standalone 20261211, archive sha256
  137a78fa…f26f, matching its published SHA256SUMS); the 26 commits fetched by the script's own fetch-commands into
  clones outside the repository (17 distinct repositories; every commit present).

**A first attempt was void, and is published here for the record:** VOID-python39-run-2026-12-12.json (sha256
977e6836…e2e9). It ran under the Mac's system Python 3.9.6, where the Python helper crashes on import (`ast.Match`
does not exist before 3.10); the script recorded that crash as E3 "fail" for every Python row, C07-C09 included, and
ended fewer_than_three with nothing chosen. It is not a run of the rule (the instrument did not run), so the run above
is the official one. Fault found: the script does not refuse a Python older than 3.10; it turns a helper crash into
candidate verdicts. Hardening for any future run (fault case RA-PYVER: the helper exits with a version refusal and
`select` stops with a usage error, never a verdict).

**What follows (TERMS §5 step 5):** "milestone 1 cannot be met as registered: within 72 hours of the published results
the curator records (A) one new list and seed, the whole order repeated once, or (B) the problem closed as 'no
eligible pool'. No act within that time is (B)." The 72 hours run from this publication.
