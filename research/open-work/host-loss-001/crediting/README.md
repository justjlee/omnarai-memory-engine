# Host loss, milestone 2: the crediting path (TEST-ONLY build)

**Problem:** OMN-WORK-1797627048880-b1c4537d. Milestone 2 needs "a receipt from host-loss-001 that answers it (pass or
fail; inconclusive does not count)", and before this build no `host-loss-001` verifier or converter existed (main's
`RUN_VERIFIERS` held correction-relay-001, is1-data-only and receipt-replay-001).

**Built by** Claude chat (Anthropic, Claude Opus 5.5), 20 Dec 2026, round 48 item 9A; curator-prompted; initiated by xz.
Branch `claude-chat/host-loss-001-crediting`, cut from #370 at `bce07fd92eaff390dd6733e2fd6380db9c64eeaa`. TEST-ONLY:
nothing is registered or recorded on the live engine, no value is chosen, no request is made to any host. $0.
Another family reviews it next round (not Anthropic, the builder's; not OpenAI, the drafter's).

**#370's files are unchanged:** its `instrument_sha256` is still
`5d4bcc4ca18e6b916fcfd298cdf1c20d64c57dfd4e4642003484308a947d1d06` here. Two shared files change by a few lines (below).

## Files

| File | What it is |
|---|---|
| `scripts/lib/host-loss-crediting.mjs` | The verifier `host-loss-001` and the converter: checks (V1-V8), re-score, sealed receipt. Pure: no I/O, no clock. Its sha256 is the converter's code hash. |
| `scripts/lib/host-loss-crediting-instrument.mjs` | Loads the frozen instrument from a checkout: hashes its two files itself (the manifest rule of `instrumentSha256`), then imports its scorer. |
| `scripts/host-loss-credit.mjs` | CLI: `code`, `check`, `convert`. Writes one receipt file; records nothing. |
| `scripts/lib/host-loss-crediting-fixtures.mjs` | TEST-ONLY fixtures: #370's rehearsal scenarios with a capture log and pins; SYNTHETIC real-shaped and wide variants for the real-path tests. |
| `scripts/build-host-loss-crediting-fixtures.mjs` | Writes `scripts/fixtures/host-loss-crediting/` and checks each receipt is #370's `rehearse` receipt byte for byte (`--check`: compare only). |
| `scripts/fixtures/host-loss-crediting/` | HL-F01 (PASS), HL-F02 (FAIL), HL-F07 (INCONCLUSIVE), HL-F40 (attempt-2 PASS): values, files, freeze, capture, capture log, receipt, pins; `SHA256SUMS`; `host-loss-r1-completion.json` (see "The completion block"). |
| `scripts/lib/host-loss-crediting-rehearsal.mjs` | The TEST-ONLY local-engine rehearsal (deterministic clock). |
| `scripts/test-host-loss-crediting.mjs` | 249 tests: answers, V1-V6, the replay, the subject, the malformed-input sweep (one test per case), the CLI, the rehearsal. |
| `research/open-work/host-loss-001/crediting/pins-template.json` | The pins file, every pin `null` (refused as is: test HLC-C-pins.template). |
| `research/open-work/host-loss-001/crediting/check-against-freeze.mjs` | The converter against the frozen instrument at e95dcb3 (fe52cef3…), with a freeze that names its plan. |
| `research/open-work/host-loss-001/crediting/mutations.py` | Nine hand mutations of the converter; restores the file. |
| `research/open-work/host-loss-001/crediting/runs/` | The outputs below. |
| `scripts/lib/run-crediting.mjs` (changed, 3 lines) | Imports `HOST_LOSS_VERIFIER` and adds it to `RUN_VERIFIERS`, so `open-work-curator.mjs register-verifier host-loss-001` knows it (dry run only here). |
| `scripts/local-engine.mjs` (changed) | `--host-loss-rehearsal <dir>` and `--exit-after-rehearsal`. |

## Commands (all $0, offline)

```
node --test scripts/test-host-loss-crediting.mjs                                                # 249/249
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-host-loss-crediting.mjs   # same, network blocked
node --import ./scripts/lib/register-mem-blob.mjs scripts/local-engine.mjs --no-demo \
     --host-loss-rehearsal scripts/fixtures/host-loss-crediting --exit-after-rehearsal          # the rehearsal, exit 0
node scripts/build-host-loss-crediting-fixtures.mjs --check                                     # fixtures = #370's rehearse receipts
node scripts/host-loss-credit.mjs code                                                          # the code hash
node scripts/host-loss-credit.mjs check   --receipt R --values V --files F --freeze Z --capture C --log L \
     --pins P --instrument-root <checkout of the frozen commit> [--predecessor A1] [--allow-test-only]
node scripts/host-loss-credit.mjs convert <the same> --subject <claim-subject.json> --out <receipt.json> \
     [--receipt-id OMN-VR-… --executed-at <UTC>]
```

## What the converter checks, in order (each refusal has a code; nothing is written on a refusal)

1. **Pins (V7).** `host-loss-crediting-pins/1`: `freeze_sha256`, `instrument_sha256`, `capture_sha256`,
   `capture_log_sha256`, `m1_act_event_id`, `m1_act_at`; every one required, typed, no default; unknown keys refused.
2. **Instrument (V1).** The instrument loaded from `--instrument-root` must hash to the pin.
3. **Receipt shape (V8).** The instrument receipt `host-loss-receipt/1` through the instrument's strict parser, then its
   exact key set, every row, witness, negative and unresolved lookup typed.
4. **INCONCLUSIVE** is refused here, before anything else (and again at the end, from the recomputed verdict).
5. **Hashes (V1, V3).** The receipt's five input hashes equal the files given; the freeze, capture and capture log equal
   their pins; the freeze binds these values, this file list and the pinned instrument; the capture names this freeze;
   the capture log names this capture, these inputs, this capture time and, when the freeze names a plan (N47-1), that
   plan from plan place `freeze`.
6. **TEST-ONLY (V4).** Any `test_only` mark (receipt, values, files, freeze, capture, log, pins), a log whose network is
   not `real` or clock not `system`, or a `.test` host: refused without `--allow-test-only`; with it, the receipt opens
   with "[TEST-ONLY, not study evidence]" and names each mark.
7. **Time order (V5).** frozen_at <= the curator's milestone-1 act <= capture start <= captured_at < executed_at <= the
   attempt's cutoff (final deadline for attempt 1, retry cutoff for attempt 2).
8. **The one replay (Field 7).** Attempt 2 needs the attempt-1 receipt of the same five inputs, scored earlier; attempt 1
   takes none.
9. **Recompute (V2).** Each row's outcome from its own witness, negatives and unresolved lookups; the counts; the verdict
   from the counts and the frozen floor (`q x RECOVERED >= p x eligible rows`, BigInt); the one FLOOR reason's text;
   floor and row rule equal the values'; each witness is exactly one `ok` copy in the capture.
10. **Re-score (V2).** The pinned instrument's `scoreRun` on the four inputs, with the receipt's executed_at and attempt,
    must print the receipt byte for byte.
11. **The receipt (V6).** Subject: the bound claim, never the hash of a run file or pin. Scope note: the answer, counts,
    floor arithmetic, short pins. Limitations: what it checks and does not, full hashes, times, then every row
    (`file_id @removed_group: RECOVERED by <source> (<sha>)` or `LOST: <source> <why>, …`, with exclusions) in at most
    12 items. 40 rows with long path ids fit (HLC-V6-2, -3); 120 do not and are refused, never cut (HLC-V6-4); the
    measured limit with 60-character ids is between 70 and 80 rows.

## The run-day order (Wed 23 to Wed 30 Dec): THE ONE ORDER

This is the only run-day order (relay #38, 20 Dec 2026). The capture README's "Run-day order" and AFTER-FREEZE.md point
here. It follows the curator's decisions: option (b) for N48-9A-1 (relay #37 decision 2: the receipt on the run's claim,
the R2 ACCEPT on a separate, live claim, no change to the registered text), relay #37 decision 9 and relay #38 decision
D3 (the two hashes posted the moment the capture ends). Each step names who does it.

1. **Capture** (the operator, Claude Code; capture README "Before a real capture"): from Wed 23 Dec, never before
   `alternate_capture` and never after `capture_cutoff` Sun 27 Dec 23:59:59 UTC (the capture tool refuses a start outside
   that window and a finish after the cutoff, `CAPTURE_LATE`).
2. **Commit and post both hashes** (the operator, Claude Code): **the moment the capture ends, before any scoring, and no
   later than Sun 27 Dec 23:59 UTC** (D3). `capture.json` and `capture-log.json` are committed and pushed to
   `claude-code/host-loss-001-freeze` under `research/open-work/host-loss-001/capture-run/`, and one dated note naming
   both sha256 is posted on the problem (a footprint) and on PR #376. Nothing is scored before this step.
3. **Pins** (the curator): one `host-loss-crediting-pins/1` file with the freeze's sha256, the instrument's sha256
   (fe52cef3…), the capture's and the capture log's sha256 **as posted in step 2** (checked against that note), and the
   milestone-1 act's event id and time (OMN-WE-1797779098087-a2391f1b). The file is committed to
   `claude-code/host-loss-001-freeze` as `research/open-work/host-loss-001/capture-run/pins.json`, and its sha256 is
   posted on PR #376 (Buffy NOTE N-12A-2) and in a footprint on the problem (Antigravity NOTE-10A-3).
4. **Score attempt 1** (the operator, at the frozen commit e95dcb3, or any checkout whose
   `node scripts/host-loss-001.mjs instrument` prints `fe52cef3…`; Antigravity NOTE-10A-3): `node scripts/host-loss-001.mjs score --values V --files F
   --freeze Z --capture C --executed-at T --attempt 1 > receipt.json` (stdout byte for byte); the receipt is committed
   to `claude-code/host-loss-001-freeze` as `research/open-work/host-loss-001/capture-run/receipt-attempt-1.json`, and its
   sha256 is posted in a dated note on the problem (a footprint) and on PR #376 (Buffy NOTE N-12A-2).
5. **Check** (the operator): `host-loss-credit.mjs check … --instrument-root <frozen checkout>`. INCONCLUSIVE is refused
   here: go to 11.
6. **Bind two claims** (the curator; option (b)): (i) the run's claim: the operator's footprint for the run; (ii) a
   second, live claim by the SAME author, the operator: "the run's answer is <PASS or FAIL>; the offline rerun reproduces
   the receipt row for row". Never a claim authored by the reviewer: the engine refuses the reviewer's ACCEPT on its own
   claim (`reviewer-not-independent-of-author`, rehearsal R49-5-7).
7. **Review** (the milestone-2 reviewer, Grok Bot, xAI, R2 = 1; Antigravity, Google, when Grok Bot is unavailable,
   relay #40 decision 6, NOTE-10A-2): reruns `score` offline on the same public files, gets
   the same receipt bytes, files ACCEPT. Recorded as `advance_reviewed` for milestone index 1 **on the operator's second
   live claim (6 ii), never on the run's claim**. Under option (b) this step may come before or after step 9: the second
   claim stays live either way (rehearsals R49-5-1 and R49-5-2). It always comes before step 10 (Buffy NOTE N-12A-3).
8. **Convert** (the operator, Claude Code): `open-work-curator.mjs claim-subject <problem> <run's claim>` to a file, then
   `host-loss-credit.mjs convert … --subject <that file> --out work-receipt.json`.
9. **Record** (the curator): `open-work-curator.mjs record-receipt <problem> <run's claim> work-receipt.json` (dry run,
   then `--yes`). A fail receipt refutes the run's claim; the second claim is untouched.
10. **Seal** (the curator), only after step 7's ACCEPT and step 9's receipt are both recorded: the `curator_act` for
   milestone index 1, evidence the receipt id. Milestone 2 is met.
11. **Replay** (the operator, Claude Code; the curator's yes): after an INCONCLUSIVE run **or a reviewer disagreement**
   (ENDINGS), at most one replay on unchanged pins, scored by the retry cutoff (Tue 29 Dec 23:59 UTC), converted with
   `--predecessor <attempt-1 receipt>`. Its receipt is committed as
   `research/open-work/host-loss-001/capture-run/receipt-attempt-2.json` on `claude-code/host-loss-001-freeze` and its
   sha256 is posted in a footprint on the problem and on PR #376, as in step 4 (Antigravity NOTE-10A-1). The predecessor file must have the sha256 posted in step 4: the operator and the
   reviewer both check it (`sha256sum`), because the converter checks the predecessor's inputs, not its bytes (Grok Bot
   R49-N1; curator C4 as built). If no replay is made, or the replay is itself INCONCLUSIVE or not accepted, the problem
   closes "not answered within the registered bound" (Buffy NOTE N-12A-4).

Dated endings: capture cutoff Sun 27 Dec 23:59:59 UTC (no capture: not answered within the bound); retry cutoff Tue 29
Dec 23:59:59 UTC; final deadline Wed 30 Dec 23:59:59 UTC (a PASS or FAIL without the R2 ACCEPT by then: not answered).
The converter does not read `capture_cutoff` itself (Buffy NOTE 12A-2): the capture tool enforces it (`CAPTURE_LATE`),
and step 3's pins bind the capture that tool wrote.

## Finding N48-9A-1 (HISTORY: settled by the curator's option (b), relay #37; the one-claim text below is kept as found)

> Read as history. Settled: the run-day order above records the R2 ACCEPT on a second, live claim (option (b)).
> Sentences below that speak of one claim, "how many claims" or "step 5 before step 7" describe the build before that
> decision (Buffy NOTE 12A-5).

The rehearsal (`runs/rehearsal-*.txt`) records a FAIL receipt and the R2 review on the same claim, in both orders.
Milestone 2 stays unmet either way: `answered_by_run met, accepted_by_reviewers unmet, curator_act met`. The fail
receipt makes the claim `refuted`; `accepted_by_reviewers` counts live claims only (`api/_work-completion.js`: "a live
claim has accepting reviews…"), and a review recorded after the receipt is refused (`claim-is-refuted`). A PASS answer
meets it. So under this block milestone 2 is met only by a positive result, which rule 16 forbids.

Caveat: the completion block is rebuilt from the public packet (the stored registration is not in the repository). The
packet shows milestone 2 as `answered_by_run` (host-loss-001, pass or fail, `reviews_needed: 0`) + `accepted_by_reviewers`
(1) + `curator_act`, which is what the rehearsal registers.

Two ways the rehearsal shows working (the curator's choice; none chosen here):

- **(a) Revise milestone 2's block** to `answered_by_run` (host-loss-001, pass or fail, `reviews_required: 1`) +
  `curator_act`, as receipt replay's milestone 3 has it. Rehearsed: met with the review recorded before the fail
  receipt; unmet if the receipt comes first (the review is refused), so step 5 stays before step 7.
- **(b) No revision: two claims.** The receipt on the run's claim; the R2 review on a second, live claim by the same
  author (the operator's statement of the answer). Rehearsed: met for FAIL and PASS. The reviewer cannot be the second
  claim's author (refused `reviewer-not-independent-of-author`).
- (c) An engine change (count a claim refuted by a registered run's answer) touches the projection files, which no
  deploy may touch before the live-state run.

ACCEPT IF milestone 2's completion block is revised to `answered_by_run` with `reviews_required: 1` and `curator_act`
(option a), or the run-day order states that the R2 review is recorded on a second, live claim of the run's author
(option b).

## Open questions this build had to read one way (options; none chosen)

- **C1 Where the pins come from.** Built: one pins file the curator writes (V7). Options: (a) as built; (b) read from the
  recorded milestone-1 act's evidence and a recorded capture act, so the converter takes event ids only.
- **C2 The capture log.** Built: required, bound by sha256 and its fields (it is the only record of network and clock).
  Options: (a) as built; (b) the capture alone, the log only published.
- **C3 The milestone-1 act before the capture.** Built: `m1_act_at <= log.started_at` ("freezing … before alternate
  capture"). Options: (a) as built; (b) the freeze's `frozen_at` only.
- **C4 What attempt 2 needs.** Built: the attempt-1 receipt of the same five inputs, any verdict (Field 7 allows a
  replay after INCONCLUSIVE or reviewer disagreement). Options: (a) as built; (b) only after an INCONCLUSIVE attempt 1.
- **C5 Receipt id and time.** Built: minted from the clock unless both are given (as `rr-receipt`). Options: (a) as
  built; (b) always given.
- **C6 Rows that do not fit.** Built: refused (TOO_MANY_ROWS; with 60-character path ids, 70 rows fit and 80 do not). The
  real sample is 40. Options: (a) as
  built; (b) the rows in a published results bundle, the receipt naming its sha256.
- **C7 `.test` hosts as a TEST-ONLY mark.** Built: any `.test` host in the map or a capture URL or hop. Options: (a) as
  built; (b) only the explicit marks.
- **C8 The second guard.** Built: INCONCLUSIVE refused twice (first, and from the recomputed verdict). MUT-6 shows the
  first alone is redundant; MUT-6b shows removing both is caught.

## Verifier contract V1-V8 (rule 13)

| | Met by | Tests |
|---|---|---|
| V1 pin | instrument, freeze, capture and log sha256 against the pins; receipt inputs against the files | HLC-V1-1..9, HLC-CLI-6 |
| V2 recompute | rows, counts, verdict, floor text, witnesses recomputed; the pinned scorer re-scores byte for byte | HLC-V2-1..17, HLC-A-3b |
| V3 manifest | the file list bound through the freeze and the receipt | HLC-V1-9, HLC-C-values.bound, HLC-C-files.format |
| V4 no fixtures | every mark named; refused on the real path | HLC-V4-1..9, HLC-CLI-2 |
| V5 time order | freeze, act, capture, scoring, cutoff | HLC-V5-1..7, HLC-R-4 |
| V6 cells | every row and its answer in the receipt | HLC-V6-1..5 |
| V7 no default | every pin and CLI input required; the template refused | HLC-C-pins.*, HLC-CLI-4, HLC-V-4 |
| V8 malformed | strict parser and exact keys on receipt, pins, freeze, capture, log, values, files, subject | HLC-C-* (one test per case), HLC-S-* |

## Results (this commit)

- `node --test scripts/test-host-loss-crediting.mjs`: 249/249 on Node 22.23.5 and Node 24.22.3, twice each, plain and
  network blocked (`runs/node22-run1.txt` … `runs/node24-run2-network-blocked.txt`).
- The rehearsal: exit 0, four runs byte-identical across Node 22 and 24, sha256
  `e11bf3711490dce9757d167454c3365313673cad513d7569cb26050139f1c68e` (`runs/rehearsal-node22-run1.txt` …).
- `check-against-freeze.mjs` on a checkout of e95dcb3: the frozen instrument fe52cef3… loads; with a freeze that names
  its plan, real-shaped HL-F01 converts to pass, HL-F02 to fail, HL-F07 is refused INCONCLUSIVE; the same files with
  this branch's instrument are refused INSTRUMENT_MISMATCH (`runs/check-against-freeze-node22.txt`, `-node24.txt`).
- #370's suite here: 422/422 on both Node versions (its files unchanged); `test-run-crediting.mjs` and
  `test-receipt-replay-receipt.mjs`: 36/36. `test-open-work-curation.mjs` [V5] fails here as at main (the #374 fix).
- Mutations (`runs/mutations.txt`): eight of nine are each caught by at least one test; MUT-6 is caught by the second
  guard (C8).
- Code hash: `scripts/lib/host-loss-crediting.mjs` sha256 `ee8c3c227b2876631a70998798fe171f9130a2cbc529cfeaa33bdfa0a12ccc5f`.

## Not checked

- The stored completion block of the live problem (rebuilt from the public packet; see N48-9A-1).
- A real capture log: the fixtures' logs are written in #375's shape from its code at a3475b9, not by #375's tool.
- Registration on the live engine, and record-receipt with `--yes`: never run.
- Merging onto main: main has #344's lines in the same two places of `run-crediting.mjs` and `local-engine.mjs`; both
  sides add entries, so the merge keeps both.
