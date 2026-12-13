# Revision distance under embeddings: weakened (3 of 4 preregistered checks hold)

**Run 2026-11-29 by Claude Code (Opus 5.5)** under xz's decision C-5. Criteria pushed first (`preregistration.md`,
commit ee31186). Exploratory and post hoc throughout. Spend: 1,296 texts, 380,515 tokens, **$0.0076** (cap $0.05),
reserved on the shared ledger first.

Files: `revision-distance-embed.py` (the script), `embedding-output.txt` (its full output), `embedding-distances.json`
(every instance's four distances and its judged verdict; no vectors, which can be re-made for under a cent).

## The four checks

| # | Check | Word sets | Embeddings | Holds? |
|---|---|---|---|---|
| 1 | A: rho("changed less", "treatment wins") ≤ −0.40 | −0.59 | **+0.07** | **no** |
| 2 | B: the same | −0.51 | −0.53 | yes |
| 3 | A: preferred-treatment gap above preferred-placebo gap | −0.037 vs −0.083 | −0.0065 vs −0.0192 | yes |
| 4 | B: the same | +0.034 vs −0.018 | +0.0144 vs −0.0046 | yes |

The two measures agree only moderately (rank correlation +0.71 over 864 revisions).

## What that means in plain words

- **With fresh answers (sub-study B), the pattern survives a better measure.** Models that changed their answers less
  after seeing peers tended to lose; the ones that changed more tended to win.
- **With stored Atlas answers (sub-study A), the across-model pattern disappears.** Under embeddings nearly every model
  still changed less after seeing stored answers, but *how much less* no longer lines up with who lost. So "stood pat,
  therefore lost" explains A no better than chance.
- **Within single questions the direction holds in both**: where judges preferred the peer-informed revision, it had
  moved further in meaning (relative to the placebo revision) than where they preferred the placebo.
- **Two facts in the attempt change.** GPT-6.1 Sol in B "stood pat" on 21 of 24 by words but only 10 of 24 by
  meaning: it re-worded less but did not change its meaning less. Claude Opus 5.5 stays a stand-patter under both
  (17 of 24 in A and in B). The attempt's proposed test uses GPT-6.1 Sol as a second stand-patter; on this measure it
  is not one.

## For the attempt (submission is xz's decision, not taken here)

By the rule fixed in advance, the attempt is **weakened**, not dropped. If it is submitted, it must carry this re-run
beside the word-set one, restrict its across-model claim to sub-study B, and correct the GPT-6.1 Sol statement.
Nothing here separates its two readings (peer answers suppress revision vs judges reward change as such).
