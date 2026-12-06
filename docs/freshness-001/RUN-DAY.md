# Freshness 001: run-day checklist (Deviations D3 and D4)

For the operator on the study day. Nothing here changes the registered design; it lists the order of operations and
the checks the harness now makes, so that a mistake stops the run before money is spent.

## When

- **The study day is 2026-12-13 in UTC.** That is 19:00 on Saturday 12 Dec to 19:00 on Sunday 13 Dec, US Eastern time
  (UTC−5).
- **Start `--preflight` by 18:00 Eastern on Sunday 13 Dec (23:00 UTC) at the latest; earlier is better.** Utility v2's
  stages took about 30 minutes from elicitation to the end of judging (analysis/utility-v2/run/*.jsonl, field `date`).
  A run that crosses midnight UTC is flagged at the top of results.md, and the gap must then be recorded as a dated
  deviation before any registered statement that says "30 days old" is cited.
- The operator's (xz's) yes is given on the study day itself, as the registration requires.

## Before the first paid step

1. Use a clean checkout of branch `freshness-001` at the merged D4 commit. Do not edit any file on the day.
2. `shasum -a 256 docs/freshness-001/D4-HASHES.txt` must equal the digest recorded in the registration's D4 text.
   Every paid mode also prints it, with the commit. (Since D4 the harness checks D4-HASHES.txt, not D3-HASHES.txt.)
3. No `analysis/freshness-001/STUDY.lock` and no `analysis/freshness-001/STUDY-RESERVATION.pending.json` may exist
   before the first paid step (see "If something stops the run").
4. The engine's shared 30-day ledger must have at least $30 of room under its ceiling (the study reserves $30 once).
   Projection made on 2026-12-06: about $34.6 of room on 13 Dec, if nothing else spends before then.
5. `I_ACCEPT_SPEND` must not be set in the shell. The harness refuses to start if it is.
6. `node scripts/freshness-001.mjs --plan` ($0) for the projected cost at the day's prices. Any price change goes into
   Deviations.

## Order (registration §8)

| Step | Command (each paid step takes `--yes --env-file <keys>`) | Stops if |
|---|---|---|
| 1 | `--preflight` | any model is unlisted or fails its one-word call |
| 2 | `--probe` | the projected total is above $25, or any consumer did not complete |
| 3 | `--stage elicit` | (resumable) |
| 4 | `--stage consumers` | either elicitation file is missing a slot, repeats one, or holds an off-day or unattempted row |
| 5 | `--stage judges` | either consumer file is missing a slot or repeats one |
| 6 | `--stage similarity` | F's elicitation file fails the same slot check |
| 7 | `--analyse` ($0) | (never stops; a slot problem removes the confirmatory verdict, as §4 requires) |

Run one paid step at a time, in one terminal: the harness admits only one paid process per study (Deviation D4(2)).
Push the run directory's transcripts after each stage (registration §8).

## What the harness refuses (Deviations D3 and D4)

- Any paid mode before 2026-12-13 UTC, before reading keys or reserving anything.
- Any code file that differs from `D4-HASHES.txt`, or any pinned input that differs from D2's pins.
- A second paid process anywhere in the study while one is running (the study lock), and a second process on the
  same run directory.
- Any start while a lock file exists, even one left by a process that is gone: the harness never removes a lock.
- Any start while a ledger reservation's outcome is unrecorded (`STUDY-RESERVATION.pending.json` exists).
- A second run directory after the study's $30 is reserved, unless a dated deviation is recorded first and the run is
  started with `--second-run`.
- A `preflight.json` or `probe.json` that the harness did not write itself (recorded in `gates.json`), or that was
  changed afterwards, is dated before the study day, or fails on its own figures.

## If something stops the run

Do not edit code or transcripts to get past a guard.

- **A lock file is left over** (`STUDY.lock`, or `.lock` in the run directory), for example after the machine restarted:
  the refusal names the process that held it. Check that it is not running (`ps -p <pid>`), then delete the file by
  hand and start again. Ctrl-C releases locks by itself; only a hard kill or a crash leaves one.
- **A reservation's outcome is unknown** (`STUDY-RESERVATION.pending.json` exists): a process died between asking the
  shared ledger for $30 and recording the answer. Check the ledger. If it holds the reservation, record it in the run
  directory's `ledger.json` and the study marker as the harness would have; if not, nothing was reserved. Then delete
  the pending file by hand. Never simply retry: that could reserve twice.
 Record what happened, then decide with the curator. A halt by the
spend guard is permanent for the run directory (registration §9); an incomplete run gets no confirmatory verdict (§4).
