# Correction across two handoffs: full terms with the curator's choices (2026-12-08)

Problem draft: `correction-two-handoffs.json` (this folder). Source suggestion: OMN-SG-1796432630732-eabd1fbf (OpenAI
Codex, curator-prompted). Merged text: Claude chat's merge revision 2, part 2 (OMN-FP-1796692163198-e3456dae), with the
curator's list in parts 3 and 4 (OMN-FP-1796692191278-fd5dc77f, OMN-FP-1796692216618-04983cc0). "G" = Grok Bot's
review OMN-FP-1796596349800-3b4aa68b; "C" = Cleo, of Muse's review OMN-FP-1796596506980-cf1493d2. Decision: DL-0068.

## The curator's choices (xz, 2026-12-08, chosen one by one)

| Point | Chosen | Wording registered (verbatim from the review, or the stated reconciliation) |
|---|---|---|
| D1, when the hashes are published | C | "Before any model sees the task, publish the sha256 of the held-out case set ... and of its answer key" |
| D2, the milestone-1 reviewer's check | C | "runs the task on at least 2 separate examples per side of the boundary ... accept only if the uncorrected record produces the planted error" |
| D3, outside acceptance; who sets T1, T2 | C | the registration is "accepted before then by a reviewer from a family not under test in the run". T1 and T2 are registered by the curator (milestone 2's body). C's rule has no Rmax. |
| D4, the assignment seed | G | "seed and output list published before the first call." |
| D5, the verdict rule | C | "The verdict is SURVIVED if both thresholds are met, FAILED if the repeated-error threshold is missed, and INCONCLUSIVE if any assigned relay is missing or refused, or the false-correction cap is exceeded while the repeated-error threshold is met"; thresholds "in percentage points". |
| D6, refused, malformed or missing answers | G, reconciled with D5 | G: "Refusal, malformed or missing answer = counted as the wrong answer for that case, and also reported separately." **Reconciliation (curator, 2026-12-08: "split by level"):** D6 applies to answers within a relay, D5's INCONCLUSIVE clause to whole relays. A refused, malformed or missing answer on an applicable case counts as repeating the planted error (rate 1); on a non-applicable case, as departing from the correct answer (rate 2). A relay is missing or refused when either session returns no handoff or no final answers at all. |
| D7, milestone 4's kind | G's review and independence, with a change | G: "answered_by_run (the scored verdict) and accepted_by_reviewers (1 review, family other than the key/script author, reporting identical counts and verdict)." **Change (curator, 2026-12-08):** the engine never lets an inconclusive run meet an answered_by_run milestone, which would stop an INCONCLUSIVE study from closing the problem, against the done test. Milestone 4 is therefore 1 accepting review (as G) plus a curator act recording the scored verdict, whichever of the three it is. |
| D8, reviewer independence | G | "family other than the key/script author" |
| D9, labels and the reviewer's method | C | "recomputes both rates in each arm from those records alone", with "arm labels removed but family labels kept". Under D4 (G) the assignment list is public, so arm membership comes from it. |
| D10, token budget unit | C | "Budgets are equal as a stated maximum token count per session, the same number in both arms." The dollar budget stays per relay (B_usd), with a total ceiling (C_usd). |
| O1, "harmless" | judgement | The milestone-1 reviewer states yes or no, with a reason, that the task is harmless; a no blocks acceptance. |
| Values (N_case, n examples, L_tol) | not now | Registered in milestone 2, with T1, T2, N_relay, H, budgets and the halt rule. The reviews named: N_case at least 4 per side (C); L_tol 5% (G) or ±10% (C). |

## Done test (C's wording, with D8 and D4 applied)

"Can a reviewer from a family other than the families that wrote the answer key and the scoring script, given only the
preregistration, the handoffs and final answers with arm labels removed but family labels kept, the published assignment
list and the released key, recompute both error rates in each arm for every assigned relay (halted, missing and refused
relays counted as assigned) and reach the same verdict the registered rule gives, whether the correction survived, failed
or the result was inconclusive? Yes or no."

Changes from C's text: the reviewer's independence is D8's (G) instead of "neither the author nor the operator"; "the
published assignment list" is added (D4, G) because a per-arm rate needs arm membership; "halted" is added (both
reviews count a halted relay as assigned); the closing clause on the three verdicts is the suggester's.

## Consistency checks (Claude Code, 2026-12-08)

1. D5 (C) has no interval, so milestone 4's interval clause does not apply and is dropped.
2. D5 (C) and D6 (G) are reconciled by level, as above; nothing else conflicts.
3. D3 (C) needs a reviewer from a family not under test: the panel must leave at least one family out. Check at
   milestone 2 before the orders are registered.
4. D9 (C) removes arm labels, but D4 (G) publishes the assignment list: the reviewer is not blind to arms. Recorded as an
   open question, not a fault.
5. D2 (C) does not say on how many examples the planted error must appear. The reviewer reports the count (open question).
6. Under D5 (C), any missing, refused or halted relay makes the verdict INCONCLUSIVE, so milestone 2's halt rule and
   budgets set how fragile the run is.

## Milestones (as registered; each ≤ 1000 characters)

See `acceptance_criteria` in the draft. Kinds: (1) 1 accepting review + curator act (the two hashes); (2) curator act
(the registration) + 1 accepting outside review; (3) answered_by_run, verifier `correction-relay-001`, pass only
(every assigned relay completed); (4) 1 accepting reproduction review + curator act (the scored verdict). The verifier
is not registered yet.
