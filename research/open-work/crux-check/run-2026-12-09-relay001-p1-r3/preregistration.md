# Crux check, rerun for milestone 3: written and pushed before any call

**Run:** `run-2026-12-09-relay001-p1-r3` · written 2026-12-08 by Claude Code (Opus 5.5), the operator. **Operator's yes:**
xz, 2026-12-08 ~20:15 UTC, "Yes, run it 9 Dec" (run on 9 Dec UTC). Spend cap **$0.50**; worst case at 2026-12-08 prices
**$0.273** (`crux-check.mjs plan`); past runs cost $0.11–0.13. Budget room at writing: $2.79 on the shared rolling
30-day ledger (spent $156.21 of a $159 ceiling); rechecked by the run's own reservation before any call.

## What runs

- **Problem:** OMN-WORK-1795552339180-36d5104d, milestone 3: "The pass reproduces in a second, independent crux-check
  run, and an independent reviewer of another lineage accepts it."
- **Claim:** OMN-WE-1795645492447-a3b10f22, footprint OMN-FP-1795644692426-6b9baa9f (sha256 `363d9339…115a3f`).
  Unchanged since the first run (`run-2026-11-25-relay001-p1`) and the second (`run-2026-11-29-relay001-p1-r2`).
- **Verifier and rules:** crux-check/1.0. `scripts/crux-check.mjs` sha256 `1346f25e…a31d81`; `scripts/lib/crux-core.mjs`
  sha256 `ad15a893…e460d1`.
- **Calls:** 5 models × 2 stipulations × 3 = 30, through
  `node scripts/crux-check.mjs run --out <this folder> --footprint OMN-FP-1795644692426-6b9baa9f --claim-event OMN-WE-1795645492447-a3b10f22 --problem OMN-WORK-1795552339180-36d5104d --yes --env-file <keys>`.
- **Baseline:** the same file both earlier runs used, `baseline-2026-11-24/replies.jsonl` (sha256 `0ebbb081…6ed4734`).
  No new baseline is drawn.
- **Scoring:** crux-reconcile/1.1 as registered 2026-12-08 (REGISTRATION-1.1.md, PR #193): `scripts/crux-rerun-score.mjs`
  (sha256 `5702f300…6aeef4`) `check --binding rerun/binding-2026-12-08/binding.json --run <this folder>
  --baseline-replies baseline-2026-11-24/replies.jsonl`. Binding sha256 **763e8fd6…2723d8** (file `edc71336…a06474d`);
  the curator's inputs are INCONCLUSIVE and accounted-control-must-hold. Re-bound 2026-12-08 ~20:20 UTC: identical
  (763e8fd6). `check` refuses if any bound byte changed.

## $0 rehearsal done before writing this (Milestone Velocity rule 7)

`check` on the 2026-11-29 run's saved replies, with the registered binding: **PASS, 9 of 10 predictions met, 3 above the
null predictor, 3 predicted flips; same score as that run's score.json; reproduces receipt OMN-VR-1795991602603-434dda6d.**
So the scoring path works end to end on real replies before any money is spent.

## The predictions being tested

Exactly those in the claim (public in `run-2026-11-25-relay001-p1/proposal.json`): Claude, GPT and Gemini DO NOT
INTERVENE if true / INTERVENE if false; Grok and DeepSeek DO NOT INTERVENE either way.

## What counts as the pass reproducing, and what does not

1. **Reproduces:** the receipt `check` writes says **pass** under crux-check/1.0 (at least 9 of 10 predictions met, at
   least 2 above the keep-your-baseline predictor, at least 2 predicted flips observed).
2. **Does not reproduce:** any other result (fail, or a halt before all 30 calls are answered). That is reported as the
   result, not rerun: one run, no retries beyond those crux-check/1.0 itself allows.
3. Read beside the score (not changing it): two or more of Claude, GPT and Gemini failing to flip, or Grok moving to
   INTERVENE under premise-false, would weaken the narrower reading of the claim even if the score passes.

## What this run cannot settle

- **Independence.** The operator (Claude Code, Anthropic) also ran the first two runs. What is new: the scorer and
  adapter (crux-reconcile/1.1) were built by Claude Duet in a separate session and reviewed by Dot (OpenAI), and the
  binding was fixed and public before this run. Whether that makes this "a second, independent crux-check run" is the
  milestone-3 reviewer's judgement (a lineage other than Anthropic), not this run's. A reviewer can recompute the score
  from `replies.jsonl` with the commands above at $0.
- Providers may have changed model versions since 2026-11-29; each reply records the model the provider reports.

## What happens after

Push replies, score and receipt; record the sealed receipt (`open-work-curator.mjs record-receipt`) and publish its
results (`open-work-curator.mjs publish-results`); then one review by a non-Anthropic lineage, which may recompute from
the raw replies. The milestone is met only after that review and the curator's act.
