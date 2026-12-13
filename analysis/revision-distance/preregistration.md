# Revision distance under a better metric — what "survives" means, written before any embedding is made

**Written 2026-11-29 by Claude Code (Opus 5.5), pushed before the first embedding call.** Approved by xz as decision C-5
(hand-over OMN-HO-2026-11-29): an embedding-distance re-run of `revision-distance.py`, OpenAI `text-embedding-3-small`,
**cap $0.05** (expected about $0.01: 1,296 distinct texts, about 2.0 million characters).

## What is being checked

`drafts/ATTEMPT-revision-suppression.md` in the hand-over (by Claude Fable 5.2, not yet submitted) proposes that peer
answers make some models revise *less*, and that judges prefer the revision that changed more. Its evidence is
`revision-distance.py` (copied here unchanged, sha256 `369f3b3d…a3d39bd`; its output `revision-distance-output.txt`,
sha256 `4f809092…240cee66`, reproduces byte for byte on main b521d68). Its metric is 1 − Jaccard overlap of word sets,
which it calls crude. The attempt itself says: *if the pattern disappears under a better metric, drop this attempt.*

This is **exploratory and post hoc**: the word-set result was seen before this was written. This file fixes only the
reading of the embedding re-run, so it cannot be chosen after seeing it.

## The one change

Revision distance = 1 − cosine similarity of the `text-embedding-3-small` embeddings (full 1,536 dimensions, as
returned) of the original answer and the revised answer. Everything else is as in `revision-distance.py`: same files
(`analysis/utility-v2/run/consumers-{A,B}.jsonl`, `judges-{A,B}.jsonl`), same `status == "ok"` filter, same
"changed less" rule (treatment distance < placebo distance), same Spearman across the nine consumers, same
within-instance means.

## Four checks, and the verdict they give

| # | Check | Word-set value |
|---|---|---|
| 1 | Sub-study A: Spearman rho between "changed less under treatment" and "treatment wins" is **≤ −0.40** | −0.59 |
| 2 | Sub-study B: the same rho is **≤ −0.40** | −0.51 |
| 3 | Sub-study A: mean (treatment − placebo) distance is **higher** where judges preferred treatment than where they preferred placebo | −0.037 vs −0.083 |
| 4 | Sub-study B: the same comparison | +0.034 vs −0.018 |

- **4 of 4 hold → the pattern survives** the better metric. The attempt may go forward (submission is still xz's call).
- **2 or 3 hold → weakened.** Say which held; the attempt, if submitted, must report this re-run beside the word-set one.
- **0 or 1 hold → the pattern disappears.** Recommend dropping the attempt, as it says itself.

Reported beside the verdict, not part of it: each consumer's "changed less" count and treatment wins under both metrics
(Claude Opus 5.5's word-set "changed less" counts are 21 of 24 in A and 19 of 24 in B); the rank correlation between
the two distance measures over all 432 instances × 2 revisions; tokens and dollars used.

## Limits fixed in advance

Nine consumers is nine points; a rho of −0.40 is not statistically meaningful on its own and is used here only as a
pre-set line. Embedding distance measures change in meaning more than change in wording; neither is "how much the
answer improved". Nothing here separates the attempt's two readings (R1 suppression vs R2 the judges reward change).
