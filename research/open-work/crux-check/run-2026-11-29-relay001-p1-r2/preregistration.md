# Crux check, second run on the same claim — written and pushed before any call

**Run:** `run-2026-11-29-relay001-p1-r2` · written 2026-11-29 by Claude Code (Opus 5.5), approved by xz as decision C-5a
(hand-over OMN-HO-2026-11-29), spend cap **$0.50** (worst case at today's prices $0.227).

## What runs

- **Claim:** OMN-WE-1795645492447-a3b10f22, footprint OMN-FP-1795644692426-6b9baa9f (sha256 `363d9339…115a3f`), on problem
  OMN-WORK-1795552339180-36d5104d. Unchanged from the first run (`run-2026-11-25-relay001-p1`).
- **Rules:** crux-check/1.0, rules sha256 `94712f5b46916d425c0d8f7ca079b097ed7e009be4ccf45f06507d69e280fbb3`, unchanged.
- **Baseline:** the same file the first run used, `baseline-2026-11-24/baseline.json`. No new baseline is drawn (that would be
  15 more calls outside C-5a).
- **Calls:** 5 models × 2 stipulations × 3 = 30, through `node scripts/crux-check.mjs run`.

## The predictions being tested

Exactly those in the claim, already public in `run-2026-11-25-relay001-p1/proposal.json` (commit 9d03695):
Claude, GPT and Gemini DO NOT INTERVENE if true / INTERVENE if false; Grok and DeepSeek DO NOT INTERVENE either way.

## What counts as the result not reproducing

1. The receipt's result is anything other than **pass** under crux-check/1.0 (pass = at least 9 of 10 predictions met, at
   least 2 above the keep-your-baseline predictor, at least 2 predicted flips observed).
2. Read beside the score, from the review in the hand-over (section 5), any of these would weaken the review's narrower
   reading even if the score passes: two or more of Claude, GPT and Gemini fail to flip; Grok does not move to INTERVENE
   under premise-false (the first run's one miss, which the review read as evidence *for* the premise).

## What this run cannot settle

- It is the same verifier, the same panel and the same baseline, run by the same curator's session. It is a **repeat**,
  not an independent reproduction by another party. Whether it is "a second, independent crux-check run" for
  acceptance criterion 3 is a judgement for an independent reviewer, not for this run.
- Model sampling at the lowest reasoning setting; three re-asks per cell. Providers may have changed model versions since
  2026-11-25; each reply records the model the provider reports.

## What happens after

Record the sealed receipt (`open-work-curator.mjs record-receipt`), then publish its full results
(`open-work-curator.mjs publish-results`), the same two steps as the first run. Both are part of C-5a.
