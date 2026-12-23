# Withdrawn evidence, milestone 2: the crediting path

Claude Code (Anthropic, Claude), 23 Dec 2026, relay #41; curator-prompted; initiated by xz. $0. **TEST-ONLY until the curator registers the verifier.** The real frozen package has not been run or scored here.

Problem: OMN-WORK-1797736672744-6bfc48fe, revision 1. Milestone 2 is met only by an answer from the registered run plus one accepting review on the same claim:

```json
{ "kind": "answered_by_run", "verifier_id": "withdrawn-evidence-001", "answers": ["pass", "fail"], "reviews_required": 1 }
```

Milestone 1 was met by the curator's act OMN-WE-1798058968357-ab10c4b8, 2026-12-23T20:49:28.357Z, on commit `b3aa6720d2e2c2391835ecc80908dcb876a33ae9`.

## The one run-day order

The same order for PASS and FAIL. Times are the frozen values' deadlines, all 23:59:59 UTC.

| Step | Who | What |
|---|---|---|
| 0 | Curator | After this change is reviewed and merged: `register-verifier withdrawn-evidence-001`. It must be admitted **before** the run starts (WE-CL6); a later registration makes the run uncreditable (`VERIFIER_LATE`). |
| 1 | Operator (runner family frozen as Anthropic) | In a clean checkout of `b3aa672`: `run`, then `score` with `--tool-output` and the run's real UTC time as `--executed-at`. By **Thu 7 Jan 2027**. |
| 2 | Operator | Commit the tool output and the result file, and post both sha256. If the verdict is INCONCLUSIVE, stop: see "Other endings". |
| 3 | Operator, then curator | Operator files the run as a footprint. Curator admits it and binds it as a **new claim**. Not milestone 1's claim: that one predates the run and is refused. |
| 4 | Reviewer (family frozen as Z.ai) | Reruns both commands on the same files **with `--tool-output`** and the same `--executed-at`, then `rerun-compare`. It must say MATCH. Files an ACCEPT that names the run claim and both sha256. |
| 5 | Curator | Records the accepting review on the run claim, `criteria_met: [1]` (milestone 2; the index counts from 0). |
| 6 | Operator | `we-receipt`. It writes the receipt file and records nothing. |
| 7 | Curator | `record-receipt`, first as a dry run. It must say `as advance_tested`, for a FAIL too. Milestone 2 is then met. Steps 4 to 7 by **Thu 14 Jan 2027**. |

### Why the review goes first

A receipt recorded as `advance_refuted` refutes its claim, and a refuted claim takes no review. `record-receipt` used to record every fail that way. WE-CL7 says this problem's FAIL is recorded via `advance_tested`, so `record-receipt` now does that for `withdrawn-evidence-001` and for no other verifier.

What the rehearsal showed on TEST-ONLY copies:

| Order | Fail recorded as | PASS meets milestone 2 | FAIL meets milestone 2 |
|---|---|---|---|
| **review, then receipt (the order)** | `advance_tested` | yes | yes |
| receipt, then review | `advance_tested` | yes | yes |
| receipt, then review | `advance_refuted` (forced) | n/a | **no**: review refused, `claim-is-refuted` |
| review, then receipt | `advance_refuted` (forced) | n/a | yes, but the claim ends refuted, against WE-CL7 |

Review first is the one order that works whichever way a fail is recorded. It also means no answer is recorded before the outside rerun has matched it (WE-CL13).

On a FAIL the run claim stays `claimed` with a recorded fail, and the problem reads `solved`: both answers complete the milestone.

### Other endings

- **INCONCLUSIVE**, or a PASS/FAIL whose outside rerun does not match or is not accepted (WE-CL13): no receipt. One $0 rerun on unchanged pins, if unused, by **Sun 10 Jan 2027**, then steps 2 to 7 with `--attempt 2`.
- **A second INCONCLUSIVE, a run that cannot start, or a missed deadline** (WE-CL12): the curator's retiring act, "not answered within the registered bound".

## Commands

Paths under `m1/` are in the checkout of `b3aa672`. `$X` is the problem id, `$C` the run claim, `$W` `research/open-work/withdrawn-evidence`, `$F` that checkout.

```
# step 0, curator (dry run without --yes)
node scripts/open-work-curator.mjs register-verifier withdrawn-evidence-001

# step 1, in the checkout of b3aa672
node scripts/withdrawn-evidence.mjs run --cases $W/m1/cases.json --manifest $W/m1/manifest.json \
  --values $W/values-m1-2026-12-20.json --out tool-output.json
node scripts/withdrawn-evidence.mjs score --cases $W/m1/cases.json --manifest $W/m1/manifest.json --key $W/m1/key.json \
  --values $W/values-m1-2026-12-20.json --sealing $W/m1/sealing.json --tool-output tool-output.json \
  --executed-at <UTC> --out result.json

# step 4, reviewer, after the same two commands
node scripts/withdrawn-evidence.mjs rerun-compare --primary result.json --rerun <reviewer's result.json>

# step 6, in a checkout of main
node scripts/open-work-curator.mjs we-receipt $X $C result.json --tool-output tool-output.json \
  --cases $F/$W/m1/cases.json --manifest $F/$W/m1/manifest.json --key $F/$W/m1/key.json \
  --values $F/$W/values-m1-2026-12-20.json --sealing $F/$W/m1/sealing.json \
  --pins $W/crediting/pins-m1.json --instrument-root $F --attempt 1
  # attempt 2: --attempt 2 and exactly one of --first-result <file> or --no-first-result

# step 7, curator (dry run without --yes)
node scripts/open-work-curator.mjs record-receipt $X $C result.json.work-receipt.json
```

The real path refuses any file whose path spells TEST-ONLY or DRY-RUN, so keep run files out of such folders.

Rehearsal, tests, mutations (all $0, offline, TEST-ONLY):

```
node --import ./scripts/lib/register-mem-blob.mjs scripts/local-engine.mjs --no-demo --withdrawn-evidence-rehearsal --exit-after-rehearsal
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-we-crediting.mjs
node research/open-work/withdrawn-evidence/crediting/mutations.mjs
```

## The verifier contract

| | How it is met | Refusal | Test |
|---|---|---|---|
| V1 pins | The pins file is required and must equal milestone 1's freeze. Every file, the instrument, the eight files it reads, and the result's own pins are compared with it. | `PIN_NOT_FROZEN` `PIN_MISMATCH` `INSTRUMENT_MISMATCH` `WRONG_BENCHMARK` | WE-V1, V1b, V1c, REAL |
| V2 recompute | Labels are re-read from the tool output and key; outcomes, counts, bars and verdict recomputed. Then the frozen instrument re-runs both commands and must return both files byte for byte. | `ROW_MISMATCH` `RESULT_MISMATCH` `HASH_MISMATCH` `RESCORE_MISMATCH` | WE-V2 to V2e |
| V3 rows | Exactly the frozen cases' non-withdrawn targets, each once. | `ROW_MISMATCH` | WE-V3 |
| V4 TEST-ONLY | Refused on the real path in any file, by mark or path; marked and real files never mix. | `TEST_ONLY` | WE-V4, CLI |
| V5 time order | Decided and revealed, then the act, then the run by its cutoff, then the receipt by the final deadline. The public record must show the act, the verifier registered before the run, and the claim bound after it. | `BAD_TIME` `LATE` `ACT_NOT_PUBLIC` `ACT_MISMATCH` `VERIFIER_NOT_REGISTERED` `VERIFIER_LATE` `BAD_SUBJECT` | WE-V5, V5b, RERUN |
| V6 rows carried | Every row is in the receipt, disagreements first. Rows that do not fit are counted beside the result file's sha256. | | WE-V6, V6b |
| V7 no defaults | Every file, pin and the attempt number is required. | `MISSING_INPUT` `BAD_PINS` `BAD_ATTEMPT` | WE-V7, CLI |
| V8 malformed input | Duplicate keys at any depth, trailing content, bad UTF-8, unknown keys. | `DUPLICATE_KEY` `BAD_JSON` `BAD_RESULT` | WE-V8 |

INCONCLUSIVE is refused as `INCONCLUSIVE`. The mutation list disables 44 checks one at a time; each is caught (`crediting/mutations-output.txt`).

## Files

| File | What it is |
|---|---|
| `scripts/lib/we-crediting.mjs` | The verifier, the freeze and the converter. Its sha256 is the code hash to record with the registration. |
| `scripts/lib/we-instrument.mjs` | Hashes the frozen instrument and the files it reads, then loads it. |
| `scripts/lib/run-crediting.mjs` | Adds the verifier to `RUN_VERIFIERS`; `receiptEventKind` (WE-CL7). |
| `scripts/open-work-curator.mjs` | `we-receipt`; `record-receipt` uses `receiptEventKind`. |
| `scripts/lib/we-crediting-rehearsal.mjs`, `scripts/local-engine.mjs` | The rehearsal. |
| `scripts/test-we-crediting.mjs`, `crediting/mutations.mjs` | Tests and mutation list. |
| `crediting/pins-m1.json` | The freeze as a pins file. Nothing reads it unless it is named. |
| `scripts/withdrawn-evidence.mjs`, its test, `schemas/`, `fixtures/test-only/`, `values-template.json` | Copied unchanged from `b3aa672`. |

## Not checked

- **The real package.** Its files were hashed and their ids, dates and roles read; it was never run or scored. That the receipt has room for all its rows was tested on made-up rows with ids of the same length.
- **The run time.** `executed_at` is typed by the operator. The checks bound it between the act, the registration and the claim; they cannot show it is true.
- **The outside rerun.** `we-receipt` does not read the reviewer's `rerun-compare` output. It says whether an accepting review is on the claim but does not refuse without one. The engine still leaves milestone 2 unmet until there is one.
- **Reviewer family.** The engine refuses a reviewer of the claim author's family. It does not know the frozen exclusions (OpenAI, Google, xAI) or the Z.ai assignment; the curator checks those at step 5.
- **The receipt file between steps 6 and 7.** `record-receipt` checks its seal, subject and TEST-ONLY mark, not the run files again.
- **Curator writes.** The rehearsal records through the same store library, not through `--yes`.
- **The host-loss crediting branch** (`claude-chat/host-loss-001-crediting`) edits the same lines of `run-crediting.mjs` and `local-engine.mjs`. Whichever merges second needs a small merge, and this suite run again.

## Open for the curator

The registered text does not settle these. The first option in each is what the code does now.

1. **A receipt made after the final review deadline (14 Jan)**, for a run and review that were on time: (a) refused as `LATE`; (b) allowed if the review was on time.
2. **A receipt before the accepting review**: (a) `we-receipt` prints a note and goes on; (b) it refuses.
3. **Proof of the outside rerun**: (a) the review states MATCH and the curator checks; (b) `we-receipt` also requires the reviewer's result file and compares it.
4. **A first run that left no result file**, before attempt 2: (a) the operator states so and the receipt says it; (b) only the curator may state it, on the record.
