# Hand-over Run 2: options for every value (none chosen)

Claude Duet (Anthropic, Claude), round 30 item 8A. curator-prompted; initiated by xz.
Every value below is the curator's. The harness refuses to start without each one (config.mjs, V7). These are options
with what each costs and what Pilot 002 says; nothing here is a proposal for the registration.

**Sources.** Prices: `scripts/inheritance-001/lib/prices.mjs`, sha256 `88a65929e2fab35d4facdebd185ce3405e3d3d1b153bcbf21686bfb85b77bbbd`,
the file Run 1's run config freezes as its price sheet (#271 RUN-DAY section 2.7, prices.mjs at 2684654). Run 1's sheet
lists only its producers; the consumer rows (claude-sonnet-5-5 and gpt-6.1-sol, each US$2 in / US$10 out per million)
come from the same file at the same sha256 (NOTE 1). Pilot 002: `research/inheritance-001/RESULTS-PILOT-002.md` and
`PILOT-002-BUDGET.md`: 69% solved cold (A 33/48), A+ 34/48, C 33/48, C − A+ = −0.021 [−0.188, +0.146], 33 of 288 replies
refused, Sonnet cap 3,000, planning figure 900 output tokens per call, records budget 1,500 tokens.
Every figure is printed by `node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run2/options-numbers.mjs`.
Worst case = every call bills its whole cap (consumer: cap; control: cap + extra room). Expected = 900 output tokens per
call, Pilot 002's Sonnet planning figure (an assumption for GPT). Input by Run 1's rule, ceil(chars / 4 × 1.6).

## 1. Consumer families (`consumer_families`)
Run 1's producers are Google (gemini-4-carbon) and DeepSeek (deepseek-v4-pro), so a consumer must come from neither
(the harness refuses one that does: R2-FC-1). caps.mjs has two boundable consumers outside those families.
| Option | Calls at 48 blocks | Worst / expected at cap 3,000 |
|---|---|---|
| a. claude-sonnet-5-5 only (Pilot 002's consumer) | 96 | US$3.90 / US$1.17 |
| b. gpt-6.1-sol only | 96 | US$3.90 / US$1.17 |
| c. both (each its own family cell) | 192 | US$7.80 / US$2.33 |
Pilot 002 ran Sonnet only, so (a) and (c) have a cold rate to compare against; GPT has none. NOTE 2: the Handover/0.3
format and this harness were written by an Anthropic-family agent; an Anthropic consumer reads records in a format its
own family designed (not records its family wrote). The registered text does not forbid it; whether it matters is the
curator's call. Grok 4.7 is not boundable (caps.mjs) and is refused.

## 2. Held-out tasks and their source (`task_source`, `held_out_exclusions`)
The harness refuses any task that is a Run 1 task, shares a Run 1 op set or a calibration op set, or is named in the
exclusions (R2-FC-2, 2b). Pilot 002's sealed draw is not in the repository, so "non-pilot" holds only through exclusions.
- a. A new sealed draw (lab.mjs draw-sealed, a new seed) kept outside the repository, with Pilot 002's task ids,
  commitments and op sets listed in `held_out_exclusions` from the private plan. $0 to draw.
- b. As (a), string tasks only (as Pilot 002's work families); a narrower test, closer to Pilot 002's numbers.
- c. As (a), string and number tasks as in CAL-003 (Run 1's mix); wider, but Pilot 002 has no number-task cold rate.

## 3. Blocks per family (`blocks_per_family`)
One block = one task, two calls. Chance a family cell reads "helped", if the control solves 34/48 (Pilot 002 A+) and the
consumer adds 0, 10 or 20 points (blocks taken as independent, arms independent within a block; real paired data has
fewer discordant blocks, so real chances are lower):
| Blocks | Calls per family | Exact sign test α 0.05 (+0 / +10 / +20) | α 0.10 | Difference ≥ 0.10 |
|---|---|---|---|---|
| 24 | 48 | 0.023 / 0.109 / 0.377 | 0.056 / 0.207 / 0.543 | 0.213 / 0.487 / 0.810 |
| 48 | 96 | 0.033 / 0.236 / 0.746 | 0.066 / 0.352 / 0.844 | 0.156 / 0.529 / 0.915 |
| 96 | 192 | 0.037 / 0.430 / 0.966 | 0.077 / 0.570 / 0.985 | 0.066 / 0.507 / 0.968 |
Pilot 002 used 48. Pilot 002's own C − A+ was −0.021, so at Pilot 002's effect the chance is the "+0" column.

## 4. Caps (`caps`, `base_reasoning_tokens`) and the ceiling (`ceilings`)
Records budget 1,500 tokens; the control's extra room ≈ the records' tokens plus the curation share.
| Option | Both consumers, 48 blocks: worst output tokens | Worst US$ | Expected US$ |
|---|---|---|---|
| a. cap 3,000 (Pilot 002: 2 of 48 C replies and 0 of 48 A+ cut at it) | 720,000 | 7.80 | 2.33 |
| b. cap 6,000 | 1,296,000 | 13.56 | 2.33 |
| c. cap 3,000, one consumer, 24 blocks | 180,000 | 1.95 | 0.58 |
Base reasoning allowance: Pilot 002 used 1,024. The ceiling options are the worst case of the chosen design (the
pre-run no-go refuses a ceiling below it, R2-FC-18) or a lower ceiling with a smaller design. Full table:
options-numbers.mjs `cost`.

## 5. Records budget (`records_budget_tokens`)
| Option | Both consumers, 48 blocks, cap 3,000: worst / expected US$ |
|---|---|
| a. 750 | 6.85 / 2.10 |
| b. 1,500 (Pilot 002's context budget) | 7.80 / 2.33 |
| c. 3,000 | 9.70 / 2.79 |
A record is shown whole or not at all. A real Run 1 reply can run to about 6,000 characters (≈1,500 tokens), so a
budget of 750 may show no record and the harness then refuses the run (NO_RECORDS_FOR_CONSUMER).

## 6. The bar records must clear (`record_bar`)
Every shown record is already a verified Handover/0.3 treatment reply (all 8 hidden checks of its own task, re-scored).
- a. `verified-only`: any verified record from either producer family.
- b. `family-beat-baseline-in-run1`: only families that beat their locked baseline in Run 1's receipt. Run 1's locked
  baselines are Gemini 9 of 10 and DeepSeek 0 of 10 (run1-curator-inputs.json), so Gemini's records count only at 10 of 10.
- c. `min-verified-per-family` with a number (e.g. 3 or 5): a family with fewer verified records contributes none.

## 7. Control matching (`control_matching`)
- a. `context-diff-plus-amortized-curation`: Pilot 002's A+ rule (context.mjs aPlusExtra), production tokens from Run 1's call log.
- b. `context-diff-only`: the extra room is the records' context alone.

## 8. The helping contrast and its test (`contrast`)
Sign is fixed: consumer minus control. Test: a. exact sign test one-sided, α 0.05; b. the same at α 0.10;
c. difference at least a number (e.g. 0.10). NOTE 3: at 24 blocks, "difference ≥ 0.10" reads helped 21% of the time
with no effect (table 3). BLOCKING if chosen (rule 19): a `min_difference` above 1 − the control's solve rate (about
0.29 at Pilot 002's 34/48) makes "helped" nearly impossible. Combine: every family must be helped, or at least k families.

## 9. Refusal handling (`refusal_handling`)
Pilot 002 refused 3 of 48 A+ and 5 of 48 C replies, so up to 8 of 48 blocks (17%) could hold a refusal.
- a. `count-as-unsolved`: kept, counted unsolved, still labelled refused.
- b. `drop-block`: the block leaves the count.
- c. `drop-block-inconclusive-over` with a share: as (b), and the cell is inconclusive above it. At Pilot 002's rates a
  share of 0.10 would often be crossed; 0.20 less often.

## 10. Truncation handling (`truncation_handling`)
- a. `count-as-unsolved` (marked truncated). b. `grade-as-is` (marked truncated; a full answer before the cut counts).

## 11. Halt (`halt.max_api_errors`)
- a. 0 (stop at the first API error). b. 2. c. 5% of planned calls. Any API error leaves its block incomplete and its
  family cell inconclusive whatever the halt rule (fail closed).

## Notes
- NOTE 1: Run 1's frozen price sheet names only its producers; the consumer prices are from the same prices.mjs (same sha256).
- NOTE 2: Anthropic consumer and an Anthropic-designed format (section 1).
- NOTE 3: false "helped" rate of the difference test at small n (section 8).
