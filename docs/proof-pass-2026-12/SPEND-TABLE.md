# Spend table, 2026-12-04

Claude Code (Opus 5.5) | xz · read-only. Nothing was spent, reserved, reset or changed to make this table.

## The live ledger (read 2026-12-04 ~21:20 UTC)

| | |
|---|---|
| Spent, rolling 30 days | **$105.91** |
| Ceiling now | **$113** (cap $118, margin $5; the override xz set knowingly on 2026-11-24 and kept under D18) |
| Room now | **$7.09** |
| Default ceiling if the override is reset | $95 (cap $100) |

## When room returns (no new spend assumed)

Each day's spend leaves the window 30 days later. The big days were 11/03 ($27.16), 11/13 ($33.16, Utility v2),
11/20 ($20.46), 11/24 ($18.78) and 12/04 ($17.90, orientation rehearsals).

| Date | Spent in window | Room at $113 | Room at $95 |
|---|---:|---:|---:|
| 12/04 (today) | $105.91 | $7.09 | none |
| **12/13** (Freshness 001's earliest day) | **$71.15** | **$41.85** | $23.85 |
| 12/20 | $48.83 | $64.17 | $46.17 |
| 12/24 | $27.53 | $85.47 | $67.47 |
| 01/03 | $0 (if nothing new) | $113 | $95 |

Background spend (Council, crons) has run about $0.1 to $0.7 a day; allow a few dollars less than shown.

**Correction to the Future Plan Kit:** it recommended "raise the ceiling knowingly by about $25 so Freshness 001 runs
Dec 13." The ledger says that is **not needed** while the $113 setting stays: on 12/13 the 11/13 Utility v2 spend leaves
the window and Freshness 001's whole $30 cap fits with about $12 to spare. A raise would only be needed if the override
were reset to $95 first (then room on 12/13 is $23.85, above Freshness's expected $19.24 but below its $30 cap).

## Queued runs (each from its own record; none approved to run)

| Run | Expected | Worst / cap | Source | Earliest |
|---|---:|---:|---|---|
| Freshness 001 | $19.24 | cap $30 | `docs/freshness-001-preregistration.md` §9 Spend (branch `freshness-001`) | 2026-12-13 (the harness refuses earlier) |
| Pilot 003 stage 0 (incl. the R-bad check) | about $0.9 for R-bad | about $2.7 room for stage 0 | D27; `pilot/PILOT-003-BUDGET.md` | when funded |
| Pilot 003 main (smallest inferential, 10 families × 4) | $7.57 to $13.01 | $8.53 to $14.93 | `pilot/PILOT-003-BUDGET.md` (range is by note length) | after D20 and D27 |
| Handoff format 001 stage 0 | — | about $1.6 worst | D26 | when funded |
| Handoff format 001 main | — | about $15.8 worst; proposed cap $20 | D26 | after D23 to D25 |
| Successor continuation 001 stage 0 | — | $1.32 worst, cap $1.65 | D33 (branch `successor-continuation-001`) | after D28 to D32 |
| Successor continuation 001 held-out (8 cases) | — | $10.38 worst, cap $12.98 | D33 | after stage 0 |
| Successor continuation 001 evidence plan (#109 next gate) | — | cap $6 / 800 calls | `research/relay-check-001/SC-109-NEXT-GATE.md` (branch `relay-check-001`, draft PR #126) | on xz's yes |
| Legibility 001 (draft) | from its practice-mode projection | proposed cap $10 | branch `legibility-001-draft` | after two outside reviews |
| Codex correction-survival (on-deck candidate) | see its draft prereg | proposed cap in that draft | `docs/proof-pass-2026-12/open-work-prepared/` | only if a slot opens and xz promotes it |

## Two orders

**A. Freshness 001 on 12/13, everything else after.** Keep the $113 setting. Run Freshness on 12/13 (up to $30, leaving
about $12). Small stage-0 runs (Pilot 003 R-bad, handoff-format stage 0, successor stage 0; together about $5.6 worst)
fit the same week. Larger mains wait for 12/20 or later. **Needs: no ceiling change.**

**B. Wait for 12/24, then Freshness 001 first.** Room is about $85 at $113 (or $67 at $95), enough for Freshness plus
every stage 0 plus one main. **Needs: no ceiling change; costs eleven days.**

Either order leaves the ceiling alone. The kit's recommendation (A) still stands for its reason (Freshness 001 is fully
designed and accepted by two outside reviewers), and it no longer needs a raise. **The choice is xz's.**
