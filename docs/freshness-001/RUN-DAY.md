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
`--reconcile` handles a midnight UTC crossing._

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
- **A stopped reservation late in the day ends the day's attempt.** `--reconcile` waits 30 minutes before it can say
  NOT-RESERVED, so if any paid step stops after 23:00 UTC (18:00 Eastern) with a reservation of unknown outcome, run
  `--reconcile` as below to record the outcome, but start no paid step that day. Contact the curator: a later day needs
  a dated deviation and a fresh yes. Starting by 22:00 UTC leaves room for one such wait.
- The operator's (xz's) yes is given on the study day itself, as the registration requires. If there is no yes dated
  13 Dec UTC, stop. If a stage crosses midnight UTC, note the dates and get a fresh yes before the next paid command.

## Before the first paid step

1. **One checkout, on one machine, for the whole study.** Use a clean checkout of branch `freshness-001` at the
   approved commit, which the curator gives in the day's yes (it is not written on this page: a commit cannot contain
   its own hash, and editing this page makes a new commit). Call it X. Before the first paid step,
   `git status --porcelain` must print nothing, and either `git rev-parse HEAD` prints X, or
   `git diff --name-only X HEAD` prints only `docs/freshness-001/RUN-DAY.md`; otherwise stop. Do not edit any file on the day, do not switch checkouts or machines between stages, and do not start a
   second checkout to get past a guard: each attempt's ledger amount is unique only within this checkout's log.
2. `shasum -a 256 docs/freshness-001/D4-HASHES.txt` must print
   **`ebcbcdd7fd1a57fcdaf22c28829dc21dac833b78b32563f1b02f9492205e79d8`** (D4 revision 4, recorded in the registration's
   "Revision 4" entry). Every paid mode also prints it, with the commit. If it differs, stop; never regenerate the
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
7. Set the keys file once, as an absolute path, without showing its contents: `KEYS=/absolute/path/to/keys.env`.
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
Every paid step must exit 0 before the next starts. Push the run directory's transcripts after each stage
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

- **A lock file is left over** (`STUDY.lock`, or `.lock` in the run directory), for example after the machine
  restarted. Ctrl-C releases locks by itself; only a hard kill or a crash leaves one. On this machine, run:

  `ps -ax -o pid=,command= > /tmp/fresh-ps.txt; echo "ps exit $?"; grep -E '[n]ode .*scripts/freshness-001\.mjs' /tmp/fresh-ps.txt; echo "grep exit $?"`

  It lists only a running harness (a `node` command running `scripts/freshness-001.mjs`), not a log viewer or an editor
  that has a freshness-001 file open.

  - `ps exit` is not 0, or `grep exit` is 2: the check failed. Leave the lock and contact the curator.
  - `grep exit 0` (it lists a process): a run is still going. Wait for it; do not delete the lock.
  - `ps exit 0` and `grep exit 1` (nothing listed): note that in the run log and delete only the lock file the
    refusal named. Then, if `STUDY-RESERVATION.pending.json` exists, go to the next item (`--reconcile`), not to a
    paid step. Otherwise start the same step again, in the same checkout, with the same run directory.
- **A reservation's outcome is unknown** (`STUDY-RESERVATION.pending.json` exists; the refusal says so). Do not delete
  or edit the file, and do not retry the paid step. Run, in the same checkout:

  `node scripts/freshness-001.mjs --reconcile --env-file <keys>`

  (no `--yes`). If it is refused because a lock exists, go back to the lock item above first. It spends nothing and
  writes nothing to the shared ledger. Note what it prints and its exit status. Each reservation asks the ledger for $30 plus a tiny
  amount of its own (under a tenth of a cent, for example $30.000137), so `--reconcile` can tell this attempt's entry
  from any other. It prints one of:
  - **RESERVED**: the ledger holds this attempt's reservation (matched by its exact amount, at any time stamp, since
    the ledger's clock may differ from this machine's). It is now recorded. Check that the run directory it names is
    the one you were using; if not, stop. Start the same paid step again, with the same run directory; it will not
    reserve a second time.
  - **ALREADY-RECORDED**: the harness had recorded it and stopped before tidying up (any missing record is repaired).
    Check the run directory as above, then start the same paid step again; it will not reserve a second time.
  - **NOT-RESERVED**: at least 30 minutes have passed, no ledger process was running on this machine just before the
    ledger was read nor just after, and the ledger holds no entry for this attempt, so nothing was reserved. Start the
    same paid step again only if the curator confirms at least $30.001 of room and the day's yes still stands. If the
    room cannot be confirmed, stop: a refusal at the ceiling will repeat.
  - **NONE**: there was nothing to reconcile. Do not start a paid step on that alone: read the original refusal again
    and ask the curator.
  - **STOP**: the file stays. Then:
    - the message gives a time ("after ..."): wait until then and run `--reconcile` again;
    - a ledger process is (or was) running: wait until `ps -ax -o pid=,command= | grep -E '[n]ode .*budget-preflight\.mjs'`
      lists nothing, then run `--reconcile` again. If it still lists one after 15 minutes, contact the curator. (An
      editor with budget-preflight.mjs open can also make `--reconcile` stop; close it.);
    - the UTC day changed during the check: run `--reconcile` again (and see "A stopped reservation late in the day");
    - the ledger could not be read: run `--reconcile` once more; if it stops again, contact the curator;
    - anything else (two entries with this amount, a record that cannot be read or names another attempt, "failed
      unexpectedly"), or the same STOP twice: contact the curator.

  Never add `--second-run` during recovery, never change the run directory, never edit or repair a JSON file by hand,
  and never treat a missing message as NOT-RESERVED. Every `--reconcile` result, including NONE and an unexpected
  error, is appended to `analysis/freshness-001/RESERVATION-LOG.jsonl`. Push it with the transcripts.
