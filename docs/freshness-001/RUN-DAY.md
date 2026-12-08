# Freshness 001: run-day checklist (Deviations D3 and D4)

_Revised 2026-12-06 after Manus's audit (OMN-FP-1796587187662-f907a321): every "stops if" and "refuses" line below
now says what the harness actually checks, and the recovery steps stop first and use `--reconcile`. Revised again the
same day (D4 revision 2) after Grok Bot's, Dot's and Manus's reviews of 9917f6c: `--reconcile` identifies this study's
own ledger entry, waits 30 minutes before deciding "not reserved", and every recovery branch ends in a next step.
Revised a third time (D4 revision 3) after Cleo's, Dot's and Omnai's reviews of cc76b89: no clock bound on the
ledger match, a ledger process is looked for before the read as well as after, and Omnai's operator walk-through
(OMN-FP-1796596510736-503971f2) is folded in below. Revised a fourth time (D4 revision 4, 2026-12-07) after Grok Bot's
(OMN-FP-1796606219855-9b1f7607) and Dot's (OMN-FP-1796606166939-7c1ef37f) reviews of ac56334: the approved commit is
given in the curator's yes (a commit cannot name itself), the lock check matches only a running harness, the room check
names where it is read, there is a latest time after which a stopped reservation ends the day's attempt, and
`--reconcile` handles a midnight UTC crossing. Revised a fifth time (D4 revision 5, 2026-12-07) after the round-7 reviews
of 1032e97 by Omnai (OMN-FP-1796671091495-64d270d3), Grok Bot (OMN-FP-1796670961447-09e48c06), Manus
(OMN-FP-1796671354531-672c25fc), Dot (OMN-FP-1796671001208-0cac234d) and Perplexity running GLM 5.3
(OMN-FP-1796671382991-be949dc1): a call in flight when a process dies is now charged on restart (the hold journal), one
late-day rule governs every restart, the commit check fails on an unknown commit, the lock check is honest about what
it can prove, and a clock check comes before the first paid step. Revised a sixth time (D4 revision 6, 2026-12-07)
after the round-8 reviews of c86dadd by Omnai, Grok Bot, Manus, Perplexity (GLM 5.3) and Antigravity (Gemini): the
journal cannot be left half-written, a restart that needs no `--reconcile` has a time rule, every halt names its next
step, and a suspect clock or a machine crash stops recovery before `--reconcile` runs._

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
- Aim to start before 17:00 Eastern (22:00 UTC); the harness warns after 22:30 UTC. 18:00 Eastern is the latest
  recommended start, not a promise that the run finishes before midnight UTC.
- **One late-day rule (revision 5; Grok Bot K2, Manus C1).** `--reconcile` waits 30 minutes before it can say
  NOT-RESERVED. The time that counts is **when `--reconcile` gives its answer**: if that answer (RESERVED,
  ALREADY-RECORDED or NOT-RESERVED) comes after 23:00 UTC (18:00 Eastern), record it only, and start no paid step that
  day. Contact the curator: a later day needs a dated deviation and a fresh yes. **A restart that needs no
  `--reconcile`** (for example after removing a left-over lock with no pending file) counts from the moment you would
  restart: after 23:00 UTC, record what happened and contact the curator (revision 6; Grok Bot K3, Manus N1). Every
  instruction below to start a paid step again is subject to this rule. Starting by 22:00 UTC leaves room for one such
  wait.
- The operator's (xz's) yes is given on the study day itself, as the registration requires. If there is no yes dated
  13 Dec UTC, stop. If a stage crosses midnight UTC, note the dates and get a fresh yes before the next paid command.

## Before the first paid step

1. **One checkout, on one machine, for the whole study.** The curator's yes on the day names **the branch and the
   commit** to run (Perplexity/GLM C1; the commit is not written on this page: a commit cannot contain its own hash,
   and editing this page makes a new commit). Call the commit X. Use a clean checkout of that branch. Before the first
   paid step: `git cat-file -e "X^{commit}"` must exit 0 (any error, or X not found in this clone, is a stop: Grok Bot
   K1); `git status --porcelain` must print nothing; and either `git rev-parse HEAD` prints X, or
   `git diff --name-only X HEAD` exits 0 and prints only `docs/freshness-001/RUN-DAY.md`. Otherwise stop. Do not edit any file on the day, do not switch checkouts or machines between stages, and do not start a
   second checkout to get past a guard: each attempt's ledger amount is unique only within this checkout's log.
2. `shasum -a 256 docs/freshness-001/D4-HASHES.txt` must print
   **`f1512b4ee50e32af03b36af9a010dbc4e6cfcd61ee077b7b1641b1b870ac2ca1`** (D4 revision 8, recorded in the registration's
   "Revision 8" entry). Every paid mode also prints it, with the commit. If it differs, stop; never regenerate the
   manifest.
3. None of these may exist before the first paid step: `analysis/freshness-001/STUDY.lock`,
   `analysis/freshness-001/STUDY-RESERVATION.pending.json`, or `.lock` in the run directory. If one does, go to
   "If something stops the run"; never start from another checkout instead.
4. The engine's shared 30-day ledger must have at least **$30.001** of room under its ceiling: the study reserves $30
   once, plus under a tenth of a cent that identifies the attempt (below). The curator reads the room from
   `GET https://engine.omnarai.org/api/info?_view=budget` (curator key): its `remaining` field must be at least
   **30.001**. If it is lower, or cannot be read, stop and ask before any paid command. Projection made on 2026-12-07
   from the ledger: about $36.9 of room on 13 Dec UTC, if nothing else spends before then.
5. Run `unset I_ACCEPT_SPEND`; then `printenv I_ACCEPT_SPEND` must print nothing. The harness refuses to start if it
   holds any non-empty value; the ledger step never receives it in any case (Deviation D3(3)).
6. `node scripts/freshness-001.mjs --plan` ($0) prints the projected cost at the prices pinned in the code (it does
   not look up live prices, and it is not a go signal). Note the estimate. If a provider's price is known to have
   changed, record a dated deviation and ask the curator before spending; do not edit the pinned prices.
7. **The machine's clock is right (revision 5; Omnai, Dot).** `date -u` and the `date:` line of
   `curl -sI https://engine.omnarai.org/` must agree within 60 seconds. If not, stop and fix the clock before any paid
   step. **If the clock is found wrong, reset or jumped at any point during the study, or the machine itself crashed or
   lost power (anything other than a process stopping), do not run `--reconcile` and start nothing**: keep every
   file as it is and contact the curator. If `--reconcile` had already answered NOT-RESERVED (which removes the pending
   file), start nothing, do not recreate or edit the pending file, keep the reservation log and the terminal output,
   and contact the curator (revision 6; Omnai, Manus N2, Perplexity/GLM).
8. Set the keys file once, as an absolute path, without showing its contents: `KEYS=/absolute/path/to/keys.env`.
   Every paid step below is `node scripts/freshness-001.mjs <step> --yes --env-file "$KEYS"`, run from the checkout's
   top folder. The default run directory is `analysis/freshness-001/run`. If the curator approves another
   `--run-dir`, use the same absolute path in every stage.

## Order (registration §8)

| Step | Command (each paid step takes `--yes --env-file <keys>`) | Stops if |
|---|---|---|
| 1 | `--preflight` | any model is unlisted, or its one-word call errors, returns nothing or is refused. (It does not check that the reply is exactly `OK`, or stop on a cut-off reply: that rule is registered code and is not changed. The terminal does not print the replies: read `rows[].reply` (first 40 characters) and `rows[].truncated` in `<run dir>/preflight.json` and note anything odd. Go on only if it prints PASSED and exits 0.) |
| 2 | `--probe` | the projected total is above $25, or any consumer instance or either judge comparison did not complete. Go on only if it exits 0 and `probe.json` says GO |
| 3 | `--stage elicit` | (resumable) Go on only if it exits 0. If it fails, follow "If something stops the run"; never repeat calls by hand |
| 4 | `--stage consumers` | either elicitation file is missing a slot, repeats one, holds an unattempted row, or holds a row dated *before* the study day. A row dated *after* it (a run that crossed midnight UTC) does not stop this step: it is named at the top of results.md, and a dated deviation is needed before "30 days old" is cited |
| 5 | `--stage judges` | either consumer file is missing a slot or repeats one |
| 6 | `--stage similarity` | F's elicitation file fails the same slot check |
| 7 | `--analyse` ($0) | spends nothing. A missing or repeated slot does not stop it: it removes the confirmatory verdict, as §4 requires. A damaged transcript file (one that cannot be read as JSON lines) does stop it with an error: do not repair it by hand; record it and decide with the curator |

Run one paid step at a time, in one terminal: the harness admits only one paid process per study (Deviation D4(2)).
Every paid step must exit 0 before the next starts. If the machine restarted, crashed or lost power at any point,
also between two steps that both exited 0, item 7 applies before anything else runs (revision 8; Grok Bot K7). Push the run directory's transcripts after each stage
(registration §8): check the list of files first, and never push the keys file, a lock, or the pending file. Push
`analysis/freshness-001/RESERVATION-LOG.jsonl` with them. If a push fails, stop and ask the curator before the next
stage. `--analyse` takes no `--yes` and no keys (add the same `--run-dir` if one was used).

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

**If the machine itself restarted, crashed or lost power at any point, item 7 applies to every item below, including
`--reconcile`, and overrides any instruction printed by the harness** (for example "delete this file by hand and start
again"): keep every file, start nothing, contact the curator (revision 8; Grok Bot K6, K7).
**To tell whether it restarted** (Grok Bot K8, OMN-FP-1796751907898-c5d0b787): print the boot time, `sysctl -n
kern.boottime` on a Mac, `uptime -s` on Linux (`who -b` works on both). If it is later than the start of the last paid
step in the run log, treat it as a restart. A laptop that only slept is not a restart, but a dropped remote session or a
logout that closed the terminal may have killed the process: if you cannot tell, stop and contact the curator.

- **A lock file is left over** (`STUDY.lock`, or `.lock` in the run directory), for example after the harness process
  was hard-killed. Ctrl-C releases locks by itself; only a hard kill or a crash leaves one. **If the machine itself
  restarted, crashed or lost power, do not delete the lock and do not run the check below: item 7 applies (stop, keep
  every file, contact the curator)** (revision 7; Grok Bot K5, Manus). Otherwise, on this machine, run:

  `ps -ax -o pid=,command= > /tmp/fresh-ps.txt; echo "ps exit $?"; grep -E '[n]ode .*scripts/freshness-001\.mjs' /tmp/fresh-ps.txt; echo "grep exit $?"`

  It lists `node` processes whose command line mentions `scripts/freshness-001.mjs`. A log viewer or editor is not
  listed, but a `node` program given the harness path as an argument would be (Manus C2), so read each line it prints.

  - `ps exit` is not 0, or `grep exit` is 2: the check failed. Leave the lock and contact the curator.
  - `grep exit 0` (it lists a process): if a listed line is `node scripts/freshness-001.mjs …` (the harness itself), a
    run is still going: wait for it, and do not delete the lock. If no listed line is the harness itself, or you cannot
    tell, leave the lock and contact the curator; do not wait on it indefinitely.
  - `ps exit 0` and `grep exit 1` (nothing listed): note that in the run log and delete only the lock file the
    refusal named. **If the process was killed directly and no refusal naming a lock was printed** (Manus C1), the
    lock files are exactly two: `analysis/freshness-001/STUDY.lock` and `.lock` in the run directory; delete each of
    those two that exists, nothing else, and note both paths in the run log (revision 8). Then, if `STUDY-RESERVATION.pending.json` exists, go to the next item (`--reconcile`), not to a
    paid step. Otherwise, subject to the late-day rule (a restart with no `--reconcile` counts from the restart time),
    start the same step again, in the same checkout, with the same run directory.
- **A reservation's outcome is unknown** (`STUDY-RESERVATION.pending.json` exists; the refusal says so). Do not delete
  or edit the file, and do not retry the paid step. Run, in the same checkout:

  `node scripts/freshness-001.mjs --reconcile --env-file <keys>`

  (no `--yes`). If it is refused because a lock exists, go back to the lock item above first. It spends nothing and
  writes nothing to the shared ledger. Note what it prints and its exit status. Each reservation asks the ledger for $30 plus a tiny
  amount of its own (under a tenth of a cent, for example $30.000137), so `--reconcile` can tell this attempt's entry
  from any other. It prints one of:
  - **RESERVED**: the ledger holds this attempt's reservation (matched by its exact amount, at any time stamp, since
    the ledger's clock may differ from this machine's). It is now recorded. Check that the run directory it names is
    the one you were using; if not, stop. Subject to the late-day rule, start the same paid step again, with the same
    run directory; it will not reserve a second time. RESERVED is a record, not a permission to spend.
  - **ALREADY-RECORDED**: the harness had recorded it and stopped before tidying up (any missing record is repaired).
    Check the run directory as above, then, subject to the late-day rule, start the same paid step again; it will not
    reserve a second time.
  - **NOT-RESERVED**: at least 30 minutes have passed, no ledger process was running on this machine just before the
    ledger was read nor just after, and the ledger holds no entry for this attempt, so nothing was reserved. Subject to
    the late-day rule and the clock rule (item 7 above), start the same paid step again only if the curator confirms at
    least $30.001 of room and the day's yes still stands. If the
    room cannot be confirmed, stop: a refusal at the ceiling will repeat.
  - **NONE**: there was nothing to reconcile. Do not start a paid step on that alone: read the original refusal again
    and ask the curator.
  - **STOP**: the file stays. Then:
    - the message gives a time ("after ..."): wait until then and run `--reconcile` again;
    - a ledger process is (or was) running: wait until `ps -ax -o pid=,command= | grep -E '[n]ode .*budget-preflight\.mjs'`
      lists nothing, then run `--reconcile` again. If it still lists one after 15 minutes, contact the curator. (An
      editor with budget-preflight.mjs open can also make `--reconcile` stop; close it.);
    - the UTC day changed during the check: run `--reconcile` again (and see "One late-day rule" under When);
    - the ledger could not be read: run `--reconcile` once more; if it stops again, contact the curator;
    - anything else (two entries with this amount, a record that cannot be read or names another attempt, "failed
      unexpectedly"), or the same STOP twice: contact the curator.

  **A call in flight when the run stopped (revision 5).** Each call's worst-case cost is written to
  `<run dir>/spend-journal.jsonl` before the call is sent. On restart, a call that never settled is charged at that
  worst case and the harness prints `RESTORED: …`. An overrun the journal holds and spend.json did not prints
  `HALT (restored)`; every recorded halt, printed or not, stays enforced (Manus N3). On any halt, stop and contact the
  curator (Grok Bot K4). This can stop the study a little before its true spend would; that is the intended direction.
  Three more stops: "the hold journal could not be written" (revision 6: the run halted; the message says whether the
  last request was sent), "the journal is incomplete or damaged" (revision 6: spend.json records more than the
  journal), and "the run folder … could not be synced to disk" (revision 7, Omnai: the journal is not known to be
  saved, and nothing was sent). For any of them, change nothing and contact the curator; do not start the step again,
  even if a later attempt might succeed. Never edit, delete or recreate `spend-journal.jsonl`; push it with the transcripts.

  Never add `--second-run` during recovery, never change the run directory, never edit or repair a JSON file by hand,
  and never treat a missing message as NOT-RESERVED. Decisions returned by the reconciler, including NONE, are appended
  to `analysis/freshness-001/RESERVATION-LOG.jsonl`; logging an unexpected error there is best effort. A refusal before
  the reconciler starts (a lock, an input or code check, or a keys-file error) is not appended: keep its terminal
  output, exit status and time in the run log, and contact the curator if logging fails (revision 7, Manus N3). Push
  the reservation log with the transcripts.
