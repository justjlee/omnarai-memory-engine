# Live-state rebuild: run-day checklist (milestone 2, live-state-rebuild-001)

Round 43 item 9A. Claude chat (Claude Opus 5.5, Anthropic), 17 Dec 2026; curator-prompted; initiated by xz. $0.
Evidence and checklist only: no instrument file changed, no value chosen. The minute, the lead time, the re-run
deadline and every value are the curator's; the numbers below are measured, and the margin is a suggestion.
Instrument #323 at 47591e79ef02c58f715e9be3af8e6690d01b9f93; crediting path #344 at a1d935387accfc43661a08f71d13d671010055a2.

## Measured (TEST-ONLY, live engine 2026.12.16+71277d3, four open problems, minute_mode "seal-then-wait")

| Run (17 Dec, UTC) | Start | `fetch_event_commits` | Before the seal | Wait | Snapshot (10 reads) | Outcome |
|---|---|---|---|---|---|---|
| a1 | 20:07:56 | no | 123.7 s (2 of 33 reads edge HIT) | 120.2 s | 22.6 s, 0 HIT | PASS 12/12, CL9 4/4, CL10 4/4 |
| b1 | 20:12:39 | record, empty git dir | 8.1 s, of which the commit check 5.9 s | 252.7 s | 20.5 s, 0 HIT | PASS, same |
| a2 | 21:08:02 | no | 101.5 s (0 HIT) | 196.6 s | 21.0 s, 0 HIT | PASS, same |
| b2 | 21:13:29 | record, empty git dir | 6.7 s, of which the commit check 4.9 s | 204.7 s | 20.0 s, 0 HIT | PASS, same |
| a3 | 22:07:31 | no | 97.2 s (0 HIT) | 111.3 s | 23.4 s, 0 HIT | PASS, same |
| b3 | 22:11:33 | record, the full checkout | 2.4 s, of which the commit check 0.03 s | 204.9 s | 22.5 s, 0 HIT | PASS, same |
| a3b | 22:15:26 | no | 1.5 s (warm: read 4 min after b3) | 212.6 s | 21.9 s, 0 HIT | PASS, same |

a1, a2 and a3b are the three runs at least an hour apart (a3 started 29 s short of the hour, so a3b repeats it).
The b runs read right after an a run, so their pre-seal totals are warm; only their commit-check times are measured
like for like. Per-read times and cache headers: `probes/r43-9a-timing.TEST-ONLY.txt`.

- Before the seal (events views, 28 footprints, the sample index, one by one): 97.2 to 123.7 s with a cold cache (1.5 to 8.1 s warm).
- `fetch_event_commits` "record" adds one git check per commit the events name (today 1, `f1532ac`, not on `main`):
  4.9 to 5.9 s when it must be fetched from GitHub, 0.03 s when the checkout already holds it.
- The snapshot (health + index, 4 packets, 4 CL10 re-reads, three concurrent groups): 20.0 to 23.4 s, every read a
  MISS. Per read, over the 7 runs: the index 5.7 to 6.4 s, each packet 5.2 to 10.4 s, each CL10 re-read 4.8 to
  7.5 s (each group's reads run in parallel, so the groups add up to about 20 to 23 s). The minute has 60 s.
- `/api/health` is edge-cached: the instrument's own snapshot read of it was STALE in 4 of 7 runs (age 239 to 300 s),
  and a plain `curl` once got a copy 668 s old. With a query string it was a MISS. So the result's `engine_version`
  can be minutes old (a NOTE for the curator: a deploy just before the minute would not show).

## Lead time

Suggested (the curator's value): start at least 5 minutes before the minute. Margin: twice the slowest pre-seal
phase (2 x 123.7 s) plus one commit fetch (5.9 s) = 253 s, rounded up. `seal-then-wait` refuses a start at or after the
minute, and a seal after the minute starts leaves no wait. Do not start much earlier than needed: anything admitted on
a sampled problem between the start and the minute makes CL9 or CL10 INCONCLUSIVE, so the curator admits nothing on
the sampled problems from the start until the snapshot ends. The snapshot leaves about 36 s spare of the minute.
If the sample grows past four problems, or the curator picks `open_set_source` "derived-status" (every listed problem
fetched before the seal), re-time with a TEST-ONLY run first.

## Before the minute (pins first; stop on any mismatch)

1. A machine with Node 22 and git; its clock within 1 s of UTC (`date -u` against an NTP source).
2. Fresh clone; `git checkout <frozen commit from the milestone-1 act>`; `git rev-parse HEAD` equals it.
3. `sha256sum scripts/lsr-001.mjs` equals the act's instrument sha256 and `values-curator-2026-12-17.json`'s `instrument_sha256` (the act's
   values file; `values.json` is the all-null template, Dot round 49 and the designer's CC1, relay #39).
4. `grep -c 'RULE_ENGINE_COMMIT = "d23d6ef45d5473827fe687f7595bf64c6f97d01c"' scripts/lsr-001.mjs` prints 1.
5. The values file is the act's: `node -e 'import("./scripts/lsr-001.mjs").then(I=>console.log(I.sha256(I.canonicalJSON(JSON.parse(require("fs").readFileSync("research/open-work/live-state-rebuild/values-curator-2026-12-17.json","utf8"))))))'`
   equals the act's values sha256; `snapshot_minute_utc` is the registered minute; `decided_at` is before it.
6. `curl -s "https://engine.omnarai.org/api/health?t=$(date +%s)"`: `version` equals `frozen_engine_version`
   (the query string avoids a stale cached copy). No deploy touching the projection files since the
   milestone-1 act (curator decision 4).
7. First run only: `research/open-work/live-state-rebuild/runs/` does not exist (the real ledger holds one
   registered run).
8. The output name carries neither `TEST-ONLY` nor `DRY-RUN` (the converter refuses both on the real path).

## The run

**Superseded by TRANSCRIPT.md (curator decision D1, relay #38):** the run is recorded with the recorder, from the pinned
inputs in TRANSCRIPT.md's "Run day" table (the frozen commit, the recorder copied from its accepted commit, and
`values-curator-2026-12-17.json`). The command is TRANSCRIPT.md's record command; the bare command below is kept as found and is NOT
the run-day command:

```
node scripts/lsr-001.mjs run --values research/open-work/live-state-rebuild/values.json \
  --out research/open-work/live-state-rebuild/result-attempt-1.json
```

Leave it alone until it prints PASS, FAIL or INCONCLUSIVE (it waits after the seal on its own). Then commit and push,
unchanged: the result, `result-attempt-1.json.derived.json`, every file in `runs/` (`lsr-registered-run.json`,
`<run_id>.attempt-1.json`, `<run_id>.attempt-1.result.json`), and `transcript-attempt-1.json` (TRANSCRIPT.md "Run day";
Buffy round 51 12A, N-12A-1). Never edit or delete a ledger file. Start the recorded run at least 5 minutes BEFORE the
minute ("Lead time"), never in it.

## After the run

- **PASS or FAIL.** Milestone 2 needs the run's answer plus one accepting review (a family other than Anthropic) that
  re-runs from the frozen commit: under D1, by replaying the recorded transcript (TRANSCRIPT.md "The review", steps 1-5),
  or under option A if no outside ACCEPT of the recorder is recorded by Tue 22 Dec 23:59 UTC. Order (Duet's NOTE-3, `[LSR-RH1]`/`[LSR-RH2]`): on FAIL, milestone 2's accepting
  review is recorded BEFORE the recorded fail receipt (`record-receipt`; a fail receipt refutes its claim, and a refuted
  claim takes no review); on PASS either order works. The order, as CREDITING.md's run-day order: the curator's
  `claim-subject`, then `lsr-receipt` with the three frozen pins, then milestone 2's accepting review recorded, then
  `record-receipt` (commands in `CREDITING.md`; Buffy round 51 12A, N-12A-7). A FAIL also opens milestone 3 (CL6).
- **INCONCLUSIVE (CL1, CL5, CL12).** It meets nothing. Do not re-run on your own. The operator posts the result and ledger (Buffy N-12A-2); the
  result's `rerun` line names the deadline (first minute + `rerun_bound.days`). The curator sets a new minute, later
  than the first and not past the deadline. The re-run takes a NEW values file, written by the curator (never edit the frozen
  `values-curator-2026-12-17.json`) that differs from the frozen one ONLY in `snapshot_minute_utc` and `decided_at` (check with `diff`:
  the code compares only `rerun_bound` and the minute with the first run's, not the other values); its sha256 is the pin `lsr-receipt` then needs. Re-run
  with `run --values <the new file> --out research/open-work/live-state-rebuild/result-attempt-2.json --rerun-of
  research/open-work/live-state-rebuild/result-attempt-1.json`, in the same checkout (its `runs/` ledger must hold
  attempt 1), recorded with the recorder as TRANSCRIPT.md's "Attempt 2" says, then push the attempt-2 files the same way. A second INCONCLUSIVE, or no re-run by the
  deadline, closes milestones 2 and 3 unmet by the curator's act (CL12). A first run that reserved its attempt and
  wrote no result (a crash) cannot be re-run: the curator's call (known, README NOTE).
