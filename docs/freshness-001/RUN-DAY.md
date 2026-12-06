# Freshness 001: run-day checklist (Deviations D3 and D4)

_Revised 2026-12-06 after Manus's audit (OMN-FP-1796587187662-f907a321): every "stops if" and "refuses" line below
now says what the harness actually checks, and the recovery steps stop first and use `--reconcile`. Revised again the
same day (D4 revision 2) after Grok Bot's, Dot's and Manus's reviews of 9917f6c: `--reconcile` identifies this study's
own ledger entry, waits 30 minutes before deciding "not reserved", and every recovery branch ends in a next step._

**What `<keys>` means.** The env file passed with `--env-file`: the five provider keys for paid steps, and
`BLOB_READ_WRITE_TOKEN` and `PRIVATE_BLOB_READ_WRITE_TOKEN` (the shared ledger) for both paid steps and `--reconcile`.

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
5. `I_ACCEPT_SPEND` must be unset (or empty) in the shell. The harness refuses to start if it holds any non-empty
   value; the ledger step never receives it in any case (Deviation D3(3)).
6. `node scripts/freshness-001.mjs --plan` ($0) for the projected cost at the day's prices. Any price change goes into
   Deviations.

## Order (registration §8)

| Step | Command (each paid step takes `--yes --env-file <keys>`) | Stops if |
|---|---|---|
| 1 | `--preflight` | any model is unlisted, or its one-word call errors, returns nothing or is refused. (It does not check that the reply is exactly `OK`, or stop on a cut-off reply: that rule is registered code and is not changed. Read the printed replies.) |
| 2 | `--probe` | the projected total is above $25, or any consumer instance or either judge comparison did not complete |
| 3 | `--stage elicit` | (resumable) |
| 4 | `--stage consumers` | either elicitation file is missing a slot, repeats one, holds an unattempted row, or holds a row dated *before* the study day. A row dated *after* it (a run that crossed midnight UTC) does not stop this step: it is named at the top of results.md, and a dated deviation is needed before "30 days old" is cited |
| 5 | `--stage judges` | either consumer file is missing a slot or repeats one |
| 6 | `--stage similarity` | F's elicitation file fails the same slot check |
| 7 | `--analyse` ($0) | spends nothing. A missing or repeated slot does not stop it: it removes the confirmatory verdict, as §4 requires. A damaged transcript file (one that cannot be read as JSON lines) does stop it with an error: do not repair it by hand; record it and decide with the curator |

Run one paid step at a time, in one terminal: the harness admits only one paid process per study (Deviation D4(2)).
Push the run directory's transcripts after each stage (registration §8).

## What the harness refuses (Deviations D3 and D4)

- Any paid mode before 2026-12-13 UTC, before reading keys or reserving anything.
- Any code file that differs from `D4-HASHES.txt`, or any pinned input that differs from D2's pins.
- A second paid process anywhere in the study while one is running (the study lock), and a second process on the
  same run directory.
- Any start while a lock file exists, even one left by a process that is gone: the harness never removes a lock.
- Any start while a ledger reservation's outcome is unrecorded (`STUDY-RESERVATION.pending.json` exists). Since the
  D4 revision this includes every ledger answer other than a clean "reserved" (exit 0), even an ordinary refusal at the
  ceiling, because the ledger script's other exits cannot tell "refused before writing" from "write failed after
  committing". `--reconcile` resolves it (below).
- A second run directory after the study's $30 is reserved, unless it is started with `--second-run`. **The harness
  checks only that flag.** Recording the dated deviation first is the operator's job, before typing it.
- A `preflight.json` or `probe.json` that does not match the digest the harness recorded for it in `gates.json` (a
  hand-written or edited file), is dated before the study day, or fails on its own figures. `gates.json` is an ordinary
  local file, so this catches mistakes, not deliberate tampering.

## If something stops the run

**First, stop.** Do not retry, and do not edit code, transcripts, locks or records to get past a guard. Note the time
and the exact message, then follow the matching step below. If none matches, or a step says to stop, decide with the
curator before anything else runs. A halt by the spend guard is permanent for the run directory (registration §9); an
incomplete run gets no confirmatory verdict (§4).

- **A lock file is left over** (`STUDY.lock`, or `.lock` in the run directory), for example after the machine
  restarted. Ctrl-C releases locks by itself; only a hard kill or a crash leaves one. On this machine, run:

  `ps -ax -o pid=,command= | grep '[f]reshness-001'`

  If it lists any process, a run is still going: wait for it, and do not delete the lock. If it prints nothing, note
  that in the run log, delete the lock file by hand, and start the same step again. If the command fails, leave the
  lock and contact the curator.
- **A reservation's outcome is unknown** (`STUDY-RESERVATION.pending.json` exists; the refusal says so). Do not delete
  or edit the file, and do not retry the paid step. Run, in the same checkout:

  `node scripts/freshness-001.mjs --reconcile --env-file <keys>`

  It spends nothing and writes nothing to the shared ledger. Each reservation asks the ledger for $30 plus a tiny
  amount of its own (under a tenth of a cent, for example $30.000137), so `--reconcile` can tell this attempt's entry
  from any other. It prints one of:
  - **RESERVED**: the ledger holds this attempt's reservation. It is now recorded. Start the same paid step again, with
    the same run directory; it will not reserve a second time.
  - **ALREADY-RECORDED**: the harness had recorded it and stopped before tidying up (any missing record is repaired).
    Start the same paid step again, with the same run directory; it will not reserve a second time.
  - **NOT-RESERVED**: at least 30 minutes have passed, no ledger process is still running on this machine, and the
    ledger holds no entry for this attempt, so nothing was reserved. Start the same paid step again only if you know
    the ledger has at least $30 of room (the curator can check it; the page that shows it needs the curator's
    sign-in). If you cannot confirm the room, stop and contact the curator: a refusal at the ceiling will repeat.
  - **STOP**: the ledger could not be read, the attempt is under 30 minutes old, a ledger process is still running,
    two entries carry this attempt's amount, or a record cannot be read. The file stays. The message says when to try
    again; for anything else, contact the curator.

  Every decision is appended to `analysis/freshness-001/RESERVATION-LOG.jsonl`. Push it with the transcripts.
