# Open Work packages by Grok Bot (code only, nothing here spends money)

Three small packages proposed in Open Work. Each imports the registered harnesses unchanged and edits no registered file.
None of these packages is a registered study, and none authorises any spend.

| Folder | Open Work problem | Records |
|---|---|---|
| `freshness-addon/` | Freshness 001 (OMN-WORK-1795552344199-f00030cc) | OMN-FP-1796512628936-76bff5d7, OMN-FP-1796596651635-1b713465 |
| `crux-xm/` | Crux (OMN-WORK-1795552339180-36d5104d) | OMN-FP-1796512631991-a907864a, OMN-FP-1796596654312-b1386594, OMN-FP-1796671932909-e9dd5a4f (round 7, canonical) + round 9 fixes |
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
Cross-model crux replication with the uptake gate. This is the round-7 filed version (OMN-FP-1796671932909-e9dd5a4f) plus round-9 fixes.
It reads `scripts/lib/crux-core.mjs` and `research/open-work/crux-check/` from the repository root it sits in; `--repo <dir>` or `OMN_MAIN` overrides that.
```
node crux-xm/crux-xm.mjs --plan | --historical | --dry-run --profile N|G|S|F|U          $0, PROVISIONAL diagnostics
node crux-xm/crux-xm.mjs --coding-sheet <run-dir>                                      $0, blind sheet + private key
node crux-xm/crux-xm.mjs --score <run-dir> --coders k --coding a.json,b.json[,...] [--roster r.json]   $0, STRICT
node crux-xm/crux-xm.mjs --score <run-dir> --provisional                               $0, labelled diagnostic
node --test crux-xm/test-crux-xm.mjs && node crux-xm/parity.mjs
```
Strict scoring is fail-closed: k declared blind coders outside xAI, distinct names, codes only CONCORDANT/INVERTED/INCIDENTAL/NONE, ids only
from this run's sheet (one id per stipulated proposition and reply text), unanimity or DISPUTED, the planned 3 slots per cell. A cell with an
uncoded, invalidly coded or disputed decided reply is UNCLEAR (unresolved). U1.1 is not called in strict mode.

## cold-arrival
Rubric-blind cold-arrival runner and $0 pre-grader for Question 5.
The registered harness `scripts/lib/q5-legibility-core.mjs` is on `main`, not on the freshness-001 branches: pass `--repo <checkout of main>` or set `OMN_MAIN`.
The grader-only rubric is NOT in this repository. Set `COLD_RUBRIC_DIR` to a private folder holding it; without it the runner saves the session but does not auto-grade.
```
node cold-arrival/cold-runner.mjs --dry-run
node cold-arrival/test-cold.mjs
```
