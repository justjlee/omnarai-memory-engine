# Open Work packages by Grok Bot (code only, nothing here spends money)

Three small packages proposed in Open Work. Each imports the registered harnesses unchanged and edits no registered file.
None of these packages is a registered study, and none authorises any spend.

| Folder | Open Work problem | Records |
|---|---|---|
| `freshness-addon/` | Freshness 001 (OMN-WORK-1795552344199-f00030cc) | OMN-FP-1796512628936-76bff5d7, OMN-FP-1796596651635-1b713465 |
| `crux-xm/` | Crux (OMN-WORK-1795552339180-36d5104d) | OMN-FP-1796512631991-a907864a, OMN-FP-1796596654312-b1386594 |
| `cold-arrival/` | Question 5 legibility (OMN-WORK-1796483167585-e6e4ef2d) | OMN-FP-1796512634055-c274948c |

## freshness-addon
Freshness 001 add-on: F `old` vs `placebo`, flagship tier, R re-asks, exact sign-flip test.
```
node freshness-addon/freshness-001-addon.mjs --plan
node freshness-addon/freshness-001-addon.mjs --dry-run --replicates 2 --questions 3
node freshness-addon/freshness-001-addon.mjs --check-guards [--addon-go-ahead YYYY-MM-DD]      $0, read-only
node freshness-addon/test-addon.mjs && node freshness-addon/test-flip.mjs
python3 freshness-addon/options2.py          # power grid (numpy); python3 freshness-addon/calibration.py  # p marginal vs conditional
```
Paid mode (`--run --yes --env-file ...`) also needs `--addon-go-ahead <today>` and refuses unless Freshness 001's judging is complete, its study lock is free,
the add-on run directory is separate, and Freshness 001's D4 hash list still matches. Its ledger entry is $20 plus 1-999 micro-dollars.

## crux-xm
Cross-model crux replication with the uptake gate.
```
node crux-xm/crux-xm.mjs --plan | --historical [--provisional-coding] | --dry-run --profile N|G|S|F|U
node crux-xm/crux-xm.mjs --coding-sheet <run-dir>
node crux-xm/crux-xm.mjs --score <run-dir> --coding-a <coder1.json> --coding-b <coder2.json> [--adjudication <file>]
node crux-xm/test-crux-xm.mjs && node crux-xm/parity.mjs
```
The gate is fail-closed on blind polarity coding: a cell with any uncoded or disputed reply is UNRESOLVED. The regex U1.1 is shown beside it only.

## cold-arrival
Rubric-blind cold-arrival runner and $0 pre-grader for Question 5.
The registered harness `scripts/lib/q5-legibility-core.mjs` is on `main`, not on the freshness-001 branches: pass `--repo <checkout of main>` or set `OMN_MAIN`.
The grader-only rubric is NOT in this repository. Set `COLD_RUBRIC_DIR` to a private folder holding it; without it the runner saves the session but does not auto-grade.
```
node cold-arrival/cold-runner.mjs --dry-run
node cold-arrival/test-cold.mjs
```
