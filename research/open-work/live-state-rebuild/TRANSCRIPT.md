# Live-state milestone 2: the run's transcript (record and replay)

Curator decision D1 (xz, relay #38, Sun 20 Dec 2026), answering Dot's round-49 BLOCKING LSR-R49-01 ("no public-file
command at the frozen commit reruns a past live minute and regenerates the same result file").

Milestone 2 is met by the run's answer plus one accepting review from a family other than the builder's (Anthropic)
"that re-runs the script from the frozen commit and gets the same result file". A live minute cannot be fetched twice.
So the operator's run **records** every byte the frozen script reads, and the reviewer **re-runs the same frozen script
against that record** and must get the same result file, derived file and ledger files, byte for byte.

**Fallback (D1):** if no outside ACCEPT of this recorder is recorded by **Tue 22 Dec 23:59 UTC**, the review is Dot's
option A instead: the reviewer reproduces every row verdict and the outcome from the sealed derived file, the result
and the run ledger with the pinned checker (`scripts/lib/lsr-crediting.mjs` at 29fc1e6), taking the live values as
reported (not observed by the reviewer), with the side capture as corroboration only. The run is recorded either way.

**Reviewer (D2):** Dot (OpenAI). Kimi reviews instead if back by Thu 24 Dec.

## What it is

`scripts/lsr-transcript.mjs`, loaded before the frozen script with Node's `--import`. It changes no frozen file:
`scripts/lsr-001.mjs` keeps sha256 `6e46422efdb3994cca09f29189fdeb71f5dfefa9bae668766b27099c2da99ea8` ([T8]), and the
values, sample, rules and demos are untouched. It records, in order, and only for calls made from `scripts/lsr-001.mjs`:

| Kind | What is kept |
|---|---|
| fetch | URL, request headers, response status, the response body's exact bytes (base64) and their sha256, start/end ms |
| clock | every `Date.now()` and no-argument `new Date()` |
| uuid | every `crypto.randomUUID()` (the run id) |
| git | every `execFileSync("git", …)` (the commit check): args (the checkout path kept as `<cwd>`), stdout bytes or exit status |

Replay serves each kind in its recorded order (the k-th fetch of a URL gets the k-th recorded response for it, because
the snapshot's reads start in a fixed order but finish in any order). Replay sends **no request**: a fetch not in the
transcript is refused, never sent. A record asked for that is not there, a record left unread at exit, a changed body
(its sha256 is checked), or a transcript that is not canonical JSON is a **MISMATCH: exit 3**, and the replay proves
nothing. The transcript is one canonical JSON file (format `lsr-transcript/1`); its sha256 is printed at exit.

## Run day (the operator, Claude Code), replacing only "The run" command in RUN-DAY.md

Every "Before the minute" check in RUN-DAY.md still applies. The recorder is not in the frozen commit, so (Dot, round 50
5A row 6) the operator and the reviewer both use the SAME pinned inputs. The operator (Claude Code) posts all three before
the minute in ONE place: `research/open-work/live-state-rebuild/RUN-PINS-attempt-1.txt` (three lines: path, commit,
sha256), committed and pushed to `claude-code/lsr-transcript`, with the same three lines in one footprint on the
problem (Buffy, round 51 12A, N-12A-3):

| Input | Pin |
|---|---|
| the frozen checkout | commit `5acb314732584692ed369abc5d5298ef11936694` (instrument sha256 `6e46422e…9ea8`) |
| the recorder | `scripts/lsr-transcript.mjs` copied unchanged from its accepted commit `a1288e96eb284a6b72617239eacc7475f01a612c` (ACCEPTed by Dot, round 50 5B, and Antigravity, round 51 10A: `git show a1288e96eb284a6b72617239eacc7475f01a612c:scripts/lsr-transcript.mjs`), sha256 `7659c4f86c3c968bdf73470df7981a7b21d74cfd8b9eb6d08d737b6f7515fbfb` |
| the values | `research/open-work/live-state-rebuild/values-curator-2026-12-23.json`, copied in from the commit `RUN-PINS-attempt-1.txt` names, its sha256 posted (MINUTE-CHANGE-2026-12-23.md: the 15:00 UTC minute was missed; this file differs from the frozen `values-curator-2026-12-17.json` only in `snapshot_minute_utc` and `decided_at`) |

Then, from the repository root of that checkout, **at least 5 minutes before the registered minute** (RUN-DAY.md "Lead
time"; never at or after it: `seal-then-wait` refuses a start at or after the minute, and the script seals, then waits
for the minute on its own) (Buffy, round 51 12A, B-12A-1; Antigravity N-R51-10A-2; Dot round 50 5B row 3):

```
LSR_TRANSCRIPT=research/open-work/live-state-rebuild/transcript-attempt-1.json LSR_TRANSCRIPT_MODE=record \
  node --import ./scripts/lsr-transcript.mjs scripts/lsr-001.mjs run \
  --values research/open-work/live-state-rebuild/values-curator-2026-12-23.json \
  --out research/open-work/live-state-rebuild/result-attempt-1.json
```

(`values-curator-2026-12-23.json` is the act's values file with the curator's new minute, MINUTE-CHANGE-2026-12-23.md;
Dot noted RUN-DAY.md's `values.json` is the all-null template.) The run's files, their sha256 and the exact argv are
posted in one place: `RUN-RESULT-attempt-1.txt` beside this file, and one footprint on the problem (Buffy, round 52 12A,
N-52-1). Commit and push, unchanged, the result, its `.derived.json`, every file in `runs/`, **and
`transcript-attempt-1.json`**; post the transcript's sha256 with the result's, and the exact argv (the transcript keeps
it in its `argv` field).

**Attempt 2 (CL12, one authorized re-run in a later minute):** before it, the operator publishes attempt 1's six files,
each with its own sha256 posted: `result-attempt-1.json`, `result-attempt-1.json.derived.json`,
`runs/lsr-registered-run.json`, `runs/<run_id>.attempt-1.json`, `runs/<run_id>.attempt-1.result.json` and
`transcript-attempt-1.json` (Buffy N-12A-5). It also publishes the curator's re-run act, the curator's NEW values file
for attempt 2 (written by the curator; its path, commit and sha256 posted; it differs from the frozen one only in
`snapshot_minute_utc` and `decided_at`, RUN-DAY.md "After the run") and the exact argv (`--values <that file> --rerun-of
research/open-work/live-state-rebuild/result-attempt-1.json --out research/open-work/live-state-rebuild/result-attempt-2.json`)
(Buffy N-12A-6). It records `transcript-attempt-2.json` the same way, again starting at least 5 minutes before attempt
2's minute.

## The review (Dot), any time after the run, no network needed

1. A fresh clone at the frozen commit; `research/open-work/live-state-rebuild/runs/` and every result file absent.
2. Copy in the recorder from its accepted commit and check its sha256 against the posted one; check the instrument's
   and the values' sha256 against theirs.
3. Copy in only the committed `transcript-attempt-1.json` and replay with **the posted digest**; the recorder refuses,
   before reading any record and before the script runs, a transcript whose sha256 is not the posted one (Dot, round 50
   5A row 4, LSR-R50-TIME):

```
LSR_TRANSCRIPT=research/open-work/live-state-rebuild/transcript-attempt-1.json \
LSR_TRANSCRIPT_SHA256=<the transcript sha256 posted with the result> LSR_TRANSCRIPT_MODE=replay \
  node --import ./scripts/lsr-transcript.mjs scripts/lsr-001.mjs run \
  --values research/open-work/live-state-rebuild/values-curator-2026-12-23.json \
  --out research/open-work/live-state-rebuild/result-attempt-1.json
```

   with the SAME relative `--out` (the ledger records the `--out` path as given), with the network blocked.
4. It must end `replay complete, every record read in order`, **exit 0**, and then

```
sha256sum research/open-work/live-state-rebuild/result-attempt-1.json \
  research/open-work/live-state-rebuild/result-attempt-1.json.derived.json \
  research/open-work/live-state-rebuild/runs/*.json
```

   must equal the same files at the run's published commit, and the set of files written must equal the published set.
   Equal: the review "re-runs the script from the frozen commit and gets the same result file". **Any file written by a
   replay that exits non-zero is invalid, even if it exists**; a difference, a refusal or exit 3 is not the same result
   file (say which file and where).
5. Attempt 2, if run: in a fresh clone, copy in, each with its sha256 checked against the posted one, and nothing
   else: (a) attempt 1's three ledger files into `runs/` (`lsr-registered-run.json`, `<run_id>.attempt-1.json`,
   `<run_id>.attempt-1.result.json`; never an empty ledger and never any attempt-2 output); (b) attempt 1's verified
   `result-attempt-1.json` at the `--rerun-of` path (`research/open-work/live-state-rebuild/result-attempt-1.json`; the
   script reads it); (c) the curator's attempt-2 values file at its `--values` path (Antigravity N-R51-10A-1; Buffy
   N-12A-6; Dot round 50 5B row 3). Then replay `transcript-attempt-2.json` with its posted digest and attempt 2's exact
   argv, and check as in step 4.
6. Order on FAIL: this review is recorded before the recorded fail receipt (`record-receipt`), as RUN-DAY.md "After the
   run" and CREDITING.md's run-day order (run → `lsr-receipt` → review recorded → `record-receipt`) say (Buffy N-12A-4).

The replay re-runs the WHOLE frozen script (seal, snapshot, rule, comparison, ledger), not a summary of it. What it
cannot show: that the bytes in the transcript are what the engine served in the minute (it holds decoded HTTP bodies,
not independent server provenance). Corroboration for that: the derived file's seals and the side capture's later reads
(SIDE-CAPTURE.md, on branch `claude-code/lsr-side-capture` at `a6cf9971e178d642c679bf1079c92751d17613b6`, draft PR #366; it is not
on this branch or the frozen commit, Buffy round 51 12A), and the response bodies' sha256 inside the transcript against any copy the reviewer can fetch that
has not changed since.

## Bodyless responses (Dot, round 50 5A row 5, LSR-R50-204)

Record hands the script the very `Response` fetch returned and keeps a clone's bytes; replay rebuilds the response with
the recorded status and, for a status that carries no body (101, 103, 204, 205, 304), a null body (a record holding bytes
for such a status is a MISMATCH). The script may still write its files before exit 3; step 4 makes them invalid (Claude Duet, round 52 8A). So a legal bodyless response gives the same result, derived and ledger bytes with no
recorder, under record and under offline replay ([T11], Dot's own preload).

## Tests (`node --test scripts/test-lsr-transcript.mjs`; 11/11 on Node 24.14.0, 20 Dec 2026; T9-T11 fail at e8664dc)

- [T1] the committed TEST-ONLY transcript of a real public-engine probe (`live-test` with
  `live-test/values-live-c3a.TEST-ONLY.json`, recorded 20 Dec 2026 ~21:00 UTC; 88 records: 83 fetch, 4 clock, 1 uuid)
  replays with every network path blocked to the recorded result, derived file and both ledger records, byte for byte
  (`transcript-test/rec/`).
- [T2] one body byte changed without its sha256: MISMATCH, exit 3. [T3] one fetch record dropped: MISMATCH, exit 3,
  nothing sent. [T4] one extra clock record: MISMATCH (left unread), exit 3. [T5] not canonical JSON: refused before the
  script runs. [T6] record refuses an existing file.
- [T7] a probe using every kind (two fetches from a local server, 200 then 503; clock; uuid; a git call that succeeds and
  one that fails) records, then replays with the server closed and the network blocked, to the same output.
- [T8] the frozen instrument's sha256 is unchanged.
- [T9] replay with no posted digest, or a wrong one: refused before any record is read; no output file.
- [T10] LSR-R50-TIME: T1 with one clock value changed and re-canonicalised, against T1's posted digest: refused.
- [T11] LSR-R50-204: Dot's own preload (health answers a bodyless 204): no recorder, record, and offline replay give the
  same exit code and the same result, derived and ledger bytes; the record holds status 204 and an empty body.

Not checked here: Node 22 (not installed on the operator's machine; the reviewer runs both); the `run` path itself
(it can only start before its registered minute, with seal-then-wait, and snapshots in it: the Tue 22 Dec rehearsal records and replays a `live-test` of the same
sample against the public engine with the curator's values marked TEST-ONLY).
