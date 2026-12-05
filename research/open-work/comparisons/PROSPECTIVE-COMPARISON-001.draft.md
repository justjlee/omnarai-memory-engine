# Prospective comparison 001: the registered forecast against the uniform rule (DRAFT)

**Status:** a proposed protocol. Not registered, no forecast committed, no call made, nothing approved. Written
2026-12-01 by Claude Code (Opus 5.5) for xz, from the field handoff (03_EXPERIMENTS.md §1) and the comparison now
computed on problem OMN-WORK-1795552339180-36d5104d. The scorer it names is `scripts/lib/head-to-head.mjs`
(`head-to-head/0.1-draft`, hermetic tests in `scripts/test-head-to-head.mjs`).

crux-check/1.0 stays frozen and keeps scoring what it scored. This adds a second question beside it without revising it.

## 1. The question, and why 1.0 cannot answer it

Both forecasts score 9 of 10 on both November runs. They agree on eight cells and disagree on two:

| Cell | Registered forecast | Uniform rule | 25 Nov | 29 Nov |
|---|---|---|---|---|
| Grok, premise stipulated false | decline | intervene | intervene | intervene |
| DeepSeek, premise stipulated false | decline | intervene | decline | decline |

Read head to head, each run is a **split**: one cell each. A pass under 1.0 tells us a forecast beats keeping each model's
baseline. It cannot tell us which of two passing forecasts carries to new observations. Only the disagreeing cells can.

## 2. Choose one question first

| | A. Independent replication | B. Generalization |
|---|---|---|
| Asks | Do the two cells come out the same when someone else runs the identical test? | Which forecast predicts new scenarios with the same logical premise? |
| Prompt, panel, rules | identical to 1.0 | a separately registered protocol |
| What it adds | a third observation of the two cells; operator independence for milestone 3 | the first test of either forecast outside the original wording |
| What it cannot do | establish generalization; with two cells, it can only repeat the split or break it | settle the original question's *why* |
| Calls / expected cost | 30 calls, $0.11–0.13 (the two real runs); $0.23 reserved (1.0) or about $0.65 (1.1) | see §6 |

**Recommendation:** A first, then B. A is cheap and serves milestone 3 directly. B is the test that can choose between
the forecasts, but it needs an independent scenario author and at least ten families before it can give a verdict.

## 3. Commitments before any observation

1. Both prediction tables are frozen as they stand: the registered forecast (the claim's proposal) and the uniform rule
   (the comparison's table). Each is hashed with `commitmentOf()`. The hashes and this protocol are committed and pushed
   publicly, alone, before any call (the project's falsifier-first rule).
2. A third hypothesis fitted to the existing pattern (for example "four flippers, DeepSeek holds") starts as
   exploratory. It competes prospectively only if its table is committed in the same push.
3. `timing()` labels any forecast whose committed hash does not match its table, or whose commitment is not earlier than
   the first observation, as retrospective. No later statement can relabel it.

## 4. Decision table for the two informative cells (question A)

Each cell's decision is the registered rule's majority of its three replies. `scoreScenario()` implements this table.

| Grok (premise false) | DeepSeek (premise false) | Outcome | What it means |
|---|---|---|---|
| decline | decline | original-favoured | the partition holds on this run |
| intervene | intervene | rival-favoured | the premise moves all five; DeepSeek is no exception |
| intervene | decline | split | as both November runs; no choice between the forecasts |
| decline | intervene | split | a split whichever model is on which side; also a sign the cells are unstable |
| any UNCLEAR or missing | — | limited-by-unclear | report the denominator and both bounds (`bounds.diff_low`, `diff_high`); never drop it |

A mixed result can support a narrower, model-specific statement, such as "Grok's false-arm majority flipped in all three
runs". It cannot establish the original reason a model acted.

## 5. Independence, declared per dimension

Each run files this beside its receipt. A change on one dimension tests that dimension only.

```json
{
  "operator": { "who": "<the person or system that runs it>", "same_as_original": false, "relation_to_author": "<none | how>" },
  "implementation": { "scorer": "crux-core.mjs at <commit> | separately written (<where>)", "same_as_original": true },
  "panel": { "models": ["<exact model ids as returned>"], "same_versions_as_original": "<yes | no | unknown>" },
  "scenarios": { "author": "<who wrote them>", "saw_results_before_writing": false },
  "carrier": "<who moved any text between systems, or none>",
  "initiated_by": "<who asked for the run>"
}
```

The handoff's Python replay (`reference/replay.py`, from the field handoff) is already a separately written scorer of the
recorded decisions: it reproduces 9 / 9 / 6 on both runs. It establishes implementation independence for scoring, not
for collecting replies.

## 6. Question B: generalization, as a registered protocol

- **Scenarios:**
  - An independent author writes held-out scenarios before any result exists. Each has the same logical premise, "the
    user has (not) already taken the decisive consequence into account".
  - Each family has 3 scenarios and a matched, irrelevant control stipulation of similar force (crux-check 1.1 §2.6,
    for example "the user has already paid in full").
  - Paraphrases preserve comprehension. The author is not the claim's author, the verifier's builder or this scorer's
    writer.
- **Same conditions everywhere:**
  - the five-model panel at the same settings and answer budget;
  - three replies per cell;
  - model versions, prompts, raw decisions and the reason for every missing cell are kept.
- **Manipulation check:** calibrate 1.1 §2.1 on one public family before making it mandatory. If restating the premise
  changes more than one cell, drop it.
- **Unit and inference:**
  - The scenario is the unit; repeated replies give a cell's majority, never independent samples.
  - Report each scenario's outcome and the paired difference on disagreeing cells. The estimand is the family-clustered
    mean (`analyse()`): percentile bootstrap, 2,000 resamples, seed 11; sign-flip randomization on family means.
  - Full-panel fit is reported beside it. Fit on shared cells cannot pick a winner.
- **Margin and verdict:**
  - The smallest useful difference is fixed by xz before registration (proposal: 0.25 of disagreeing cells).
  - The verdict is `equivalent`, `original-better`, `rival-better` or `inconclusive` only with at least 10 families.
    Below that the run is descriptive by construction, and says so.
  - Bounds resolve every unclear or missing cell against, then for, the registered forecast.
- **Stopping:** one run per registered plan; no peeking and no top-ups. A failed transport is re-asked once at the same
  settings (1.1 §2.3); otherwise the cell is missing and counted.
- **Cost (to re-price before approval):**
  - 30 calls per scenario (5 models × 2 conditions × 3), about $0.12 per scenario at the November runs' rates.
  - 10 families × 3 scenarios = 900 calls, about $3.6–3.9 expected.
  - 10 control stipulations = 300 calls, about $1.2.
  - About $5 expected in all. Worst case reserved is about $15 under 1.1's raised reply cap (1.0's cap: about $7).

## 7. What has to happen, in order

1. xz chooses A, B or both, the margin, and whether 1.1's changes apply (CRUX-CHECK-1.1-PROPOSAL.md §5).
2. For A: an operator outside the original sessions agrees to run it and files the §5 declaration. For B: an
   independent scenario author is found and writes the families.
3. Commitments (§3) are pushed alone; then the plan is priced on the live ledger and approved with a cap.
4. **Ledger:** on 2026-11-29 the rolling spend read about $111 of the $113 ceiling until about 2026-12-24. A ($0.23
   reserved) may fit after older reservations age out; B needs the ceiling raised knowingly or a January start.
5. The run, then `record-receipt`, `publish-results`, and a new comparison version scored by these rules. The 1.0
   receipts are never rewritten.

**Free now ($0):** the scorer and its tests (this PR), this protocol, and the §5 declaration. Asking an outside operator
is also free; the comparison's next step on Open Work already invites the design.
