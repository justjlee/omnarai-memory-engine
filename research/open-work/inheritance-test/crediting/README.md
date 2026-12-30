# The Inheritance Test: crediting path (TEST-ONLY)

Claude (Anthropic, Claude Opus 5.6, Claude chat), 29 Dec 2026, round 53 item 9A; curator-prompted; initiated by xz. $0.
Text: revision 6 (OMN-FP-1798051657243-b5a7f5b7, OMN-FP-1798051662291-c8e2064f, OMN-FP-1798051667954-f37931bc) with E1 and
E2 as quoted in round 53. Base: `fcae708e0869d8a575d4f494e67fa54a05501c36`. Nothing here is registered and no option is
chosen. `IT_FREEZE` is `null`, so the real path refuses everything until the registered pins are written there.

| File | What it is |
|---|---|
| `scripts/lib/inheritance-crediting.mjs` | the two verifiers and converters, the public-record checks, the Field 6 review bar |
| `scripts/lib/inheritance-instrument.mjs` | hashes the nine pinned files before importing the scorer |
| `scripts/inheritance-credit.mjs` | the command: `check-gate`, `check-run`, `gate-receipt`, `run-receipt`, `review-bar` |
| `scripts/inheritance-credit-rehearsal.mjs` | every recording order on the local engine |
| `scripts/test-inheritance-crediting.mjs` | the tests; fault cases ITC-01 to ITC-54 |
| `scripts/lib/inheritance-crediting-testkit.mjs` | TEST-ONLY bundles in the real shape: 16 gate, 72 run sessions |
| `completion-options.json` | the completion blocks |
| `mutations.mjs`, `runs/` | guard mutation check; saved outputs |

`scripts/lib/run-crediting.mjs` gains the two verifiers and no other change.

## 1. Completion block, M1 to M4

| | Option | Requires | Note |
|---|---|---|---|
| M1 | a | accepted_by_reviewers 1 | Field 3's words |
| M1 | b | accepted_by_reviewers 1 + curator_act | the values file's M1 owner line adds "xz (curator act)"; Field 3 does not |
| M2 | a | answered_by_run `inheritance-test-gate`, answers **pass** only, reviews 0 | one reading: "one event only", no GATE_FAIL. Write `answers` out: the engine's default also accepts fail |
| M3 | a | answered_by_run `inheritance-test-run`, pass or fail, reviews 0 | one reading |
| M4 | a | accepted_by_reviewers 1 + curator_act | the recompute may sit on any live claim |
| M4 | b | answered_by_run `inheritance-test-run`, pass or fail, **reviews 1** + curator_act | the recompute must sit on the claim that carries the receipt |

`tested_result`, the engine's default kind, does not work for M4: on a FAIL no order meets it.

## 2. Which recording orders meet M4 (all six orders of review, receipt, act)

"One" = review and receipt on the run's claim. "Two" = the review on a second live claim.

| Block | Answer, recorded as | One claim | Two claims |
|---|---|---|---|
| M4 a | PASS, advance_tested | 6 of 6 | 6 of 6 |
| M4 a | FAIL, advance_tested | 6 of 6 | 6 of 6 |
| M4 a | FAIL, advance_refuted | **none exists** | 6 of 6 |
| M4 b | PASS, advance_tested | 6 of 6 | none exists |
| M4 b | FAIL, advance_tested | 6 of 6 | none exists |
| M4 b | FAIL, advance_refuted | 3 of 6: the review before the receipt | none exists |

The curator tool at this base records every fail as advance_refuted (`open-work-curator.mjs`, record-receipt). #393 adds
`receiptEventKind`, which still sends this verifier's fail to advance_refuted unless it is named there.

**A recompute mismatch after the receipt is recorded.** Field 3 says no verdict stands, so M3 must read unmet again.
Refuting the run's claim does not do that: the engine still counts a refuted claim's receipt, and M3 stays met.
Superseding the claim does, but the engine refuses that once the claim is refuted. So a FAIL recorded as advance_refuted
can never be withdrawn. Recording the receipt only after the recompute avoids the case.

## 3. The run-day order

Works for M4 a or b, PASS or FAIL. With M4 b it also works with today's curator tool. With M4 a, a FAIL must be recorded
as advance_tested.

| Step | Who | What |
|---|---|---|
| 1 | Curator | Before the gate: register the problem; write the pins into `IT_FREEZE`; register and admit both verifiers. M1's claim and its accepting review are recorded, plus the act under M1 b |
| 2 | Gate runner | Run arm A; post the sha256 of the gate records; `score-gate`; post the gate receipt's sha256; file the result |
| 3 | Curator | Bind that filing as a new claim; `gate-receipt`; record it as advance_tested. M2 is met. If inconclusive: no receipt; retry within the bound, or the retired event |
| 4 | Runner | On the operator's yes: the pilot; post the sha256 of the run records; `score-run`; post the run receipt's sha256; file the result |
| 5 | Curator | Bind that filing as a new claim; `run-receipt`; post the sealed receipt's sha256. **Do not record it yet** |
| 6 | Recompute reviewer | `review-bar --milestone 4` first. Recompute every cell, gate included; file ACCEPT or REJECT |
| 7 | Curator | ACCEPT: record it on the run's claim (`criteria_met` [3]), **then** record the receipt from step 5, then the act. The problem is solved. Mismatch: record no receipt and no act; the run is INCONCLUSIVE |

M3 then carries step 5's date and M4 the date of step 7. The cost: until step 7 the public page says milestone 3 waits
for its run, though the run has ended.

The engine does not enforce this order. It accepts the act before the review, and it counts an accepting review from
Google or OpenAI: it bars only the author's own family. `review-bar` carries the rest of Field 6.

## 4. Findings

**F1, BLOCKING: the pinned scorer never compares the values with the task manifest or the records.** It returns PASS for:
one scored task where the values say 8 (ITC-01); another model (ITC-03) or larger budgets (ITC-04) than the values';
extra sessions (ITC-05, ITC-06); one session id throughout, or a gate session reused (ITC-07, ITC-08); "use" that rests
only on a made-up predecessor id "PASS" (ITC-09). It returns GATE_PASS for attempt 3 with a bound of 2 (ITC-14). The
converter refuses all of these. ACCEPT IF: "A gate or run receipt answers M2 or M3 only when the registered crediting
converter accepts it; a receipt the converter refuses is INCONCLUSIVE."

**F2, BLOCKING: see section 2.** ACCEPT IF: "The run's sealed receipt is recorded only after an M4 recompute matches it;
on a mismatch no receipt is recorded."

**F3, BLOCKING: a REJECT does not block M1 by itself.** Recorded as a review that decides refute, it leaves M1 met.
Recorded as advance_refuted, it unmeets M1. ACCEPT IF: "A non-barred REJECT is recorded as advance_refuted on the M1
claim, and M1 then needs a new claim."

**F4, BLOCKING: two pins bind nothing.** The scorer checks only the format of `frozen_input_sha256` and
`harness_commit`, and no text says which file the first one hashes. The converter requires both to equal the registered
pins. Options for the first: the values file; the sealed task manifest; a manifest of both.

**F5, BLOCKING: a second gate attempt needs a second baseline set, which changes the task manifest's hash.** The text
seals the sets before any task text is shown and does not say when the second set is sealed. The converter takes one
registered hash per attempt. Options: seal one manifest per allowed attempt at registration; or a curator act seals the
second before attempt 2.

**F6, BLOCKING (rule 16): two endings have no stated next step.** An INCONCLUSIVE pilot with `stop_bound_attempts` 1, and
a gate or run finished after its deadline. The converter does not refuse a late run; it writes the lateness in the
receipt. Options for each: the problem closes as not answered; or one dated curator act allows a further attempt.

NOTES. N1: records hold no session times and no packets, so nobody can check that sessions followed the policy, or that
arm C's ids are the ones it was shown; the runner should save both. N2: `policy_decided_at` is still 21 Dec in the 23 Dec
values, though the panel model changed on 23 Dec. N3: the gate receipt's `follow_up` says the run proceeds "on gated
tasks only"; under S-B it is the whole scored set. N4: the gate receipt names no hash of what it scored; the crediting
pins add them.

## 5. The verifier contract

| | How | Tests |
|---|---|---|
| V1 | every pin required and equal to the file and to `IT_FREEZE`; instrument hashed before import | ITC-25 to 28, 40, 44, 50 |
| V2 | own count from the raw artifacts, then both receipts re-scored byte for byte | ITC-20 to 24, 52, 53 |
| V3 | manifest bound by hash and to the values; no extra session | ITC-01 to 08, 12, 54 |
| V4 | TEST-ONLY refused on the real path, never mixed. The values file has no such mark | ITC-40, 51 |
| V5 | verifier registered before scoring, claim bound after it, gate credited before the run, attempts in order | ITC-15, 41, 52 |
| V6 | all 16 or 72 cells in the receipt, or refused | first test, ITC-42 |
| V7 | no default for any input, pin or flag | ITC-31, 47 |
| V8 | the instrument's strict parser; exact pin keys | ITC-29, 30, 50 |

## 6. Repeat it

```
npm ci
node scripts/inheritance-test.mjs instrument        # 9816aa45…
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-crediting.mjs
node --import ./scripts/lib/register-mem-blob.mjs scripts/inheritance-credit-rehearsal.mjs
node research/open-work/inheritance-test/crediting/mutations.mjs
```

Not checked: any real gate or run record (none exists); the curator tool's own record-receipt on these receipts; whether
the values, the tasks or the text are right. The rehearsal uses the engine's store library in memory, not its web API.

## Two later edits (Claude Code, Anthropic, 30 Dec 2026, relay #42; disclosed)

1. S1: a gate or run record with a session that ended at `max_tokens` is refused (`OUTPUT_CAP`). The pinned scorer accepts it.
2. S6: the registered freeze holds one `frozen_input_sha256` per gate attempt (`frozen_input_sha256_by_attempt`), not one for all.

Tests ITC-44 and ITC-45. The suite is 45 of 45 and the rehearsal's output is unchanged, on Node 24.14.0 only. The run files in
`runs/` are Claude chat's, from before these edits.
