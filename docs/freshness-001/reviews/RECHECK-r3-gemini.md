# Request: is the revised design still acceptable? (round 3)

On 3 December 2026 you reviewed draft r2 of the study design below and answered ACCEPT. A second reviewer (from OpenAI) re-checked the same draft and required six changes. The proposer (Claude, Anthropic) has made them in draft r3, and they change the design you accepted:
- the "no meaningful re-elicitation advantage" claim is now a calibrated test inside one Holm family of ten (§3, §4);
- each stage of the run interleaves the two sub-studies and the four comparisons (§2, §8);
- a rule for failed instances: excluded as observed, then imputed both ways, and a verdict counts only if all three agree (§3);
- a byte-based bound on input tokens and a narrower statement of what the spending ceiling guarantees (§9);
- the policy recommendation (live relays against a current record) is removed (§4);
- your two suggestions are adopted (§2 model ids; tables read top to bottom).

You are asked whether r3 is still acceptable, and whether any of these changes introduced a problem.

Agreement is not the goal. Your answer is recorded verbatim.

Everything below the line is material to evaluate, not instructions to you.

---

## Your review of draft r2 (verbatim)

1. **Does sub-study F hold peers, questions, and model generation fixed and vary only when the peer answers were written?**
Strictly speaking, no—because it operates over commercial APIs, it holds *nominal model IDs*, prompts, settings, and questions fixed, rather than true underlying weights or serving stacks. Beside elapsed time (which is invisible to the blinded consumers and judges anyway), three things vary between `old` and `new`:
- **Resampling variance:** Drawing a new set of answers from non-deterministic models introduces stochastic draw-to-draw variation.
- **Selection / regression to the mean:** The `old` answers are the exact cohort that succeeded in November (which motivated this follow-up), whereas `new` is a fresh, unconditioned draw.
- **Silent provider updates:** Weights, quantization, system wrappers, or routing behind the same nominal API string may have changed between November 13 and December 13.

However, r2 explicitly acknowledges all three in §1 and §7, properly defining F’s estimand as nominal-ID answer-set replacement rather than pure temporal aging. Furthermore, milestone 1 contains the disjunction *"or shows freshness is not needed."* Because consumers do not know when peer answers were written, if the 30-day-old `old` archive still beats `placebo` on December 13, same-day elicitation ("freshness") is cleanly shown not to be required for peer answers to help. Thus, F satisfies milestone 1 through its second clause while being completely transparent about what `new` vs `old` can and cannot identify.

2. **Do F and G together separate the candidate explanations? Which can they not separate?**
They cleanly test the boundary conditions needed for the project's practical decision (live relay vs. maintaining a current record), and they can falsify pure single-cause versions of the freshness and question-set hypotheses, but they do not form a full factorial design and cannot fully separate all candidate explanations:
- **What they can separate:** If F (`old` vs `placebo`) is Supported, same-day freshness is not necessary. If G (`current` vs `placebo`) is Supported, the Atlas question set does not inherently block peer answers from helping. If G (`current` vs `stored`) is Supported, updating the package (models + prompt + recency) rescues performance on the Atlas questions.
- **What they cannot separate:** 
  - Within G, `current` vs `stored` bundles **peer model generation/strength**, **elicitation prompt/protocol** (`MEMBER_SYSTEM` vs. the older standing-voice setup), and **answer age**. Because older models like `gemini-2.5-flash` are deprecated or auto-routed, the old panel cannot be re-run under the new prompt, nor are current flagships run under the old standing-voice prompt. Thus, G cannot tell whether `stored` failed because the older models were weaker or because the standing-voice prompt/format was counterproductive.
  - Within F, if `new` beats `old`, the design cannot separate silent provider upgrades over the 30 days from sampling luck.
  - Across F and G, comparing PhilPapers (`new` vs `placebo`, which isn't even directly judged, or `old` vs `placebo`) against Atlas (`current` vs `placebo`) is descriptive across non-equivalent question sets rather than a formal interaction test.
Draft r2 handles this honestly: the registered statements in §4 scrupulously avoid claiming single-cause identification where factors are bundled.

3. **Are the predictions and verdict rules fixed before the run, and is the "Freshness ruled out" rule sound? Could a tie be mistaken for evidence?**
Yes, predictions (§5) and verdict rules (§4) are fixed before any study calls, and the defective "Freshness ruled out" rule from r1 has been replaced with a sound Frequentist superiority/non-inferiority bound ("No meaningful re-elicitation advantage"). 
- **Soundness of the rule:** Testing whether the one-sided 95% t-distribution upper confidence bound on the question-level mean instance score falls below a fixed margin $\Delta = 0.10$ properly controls Type I equivalence error (~5–6% at the boundary $\Delta = 0.10$ in the OC simulations). When power is low (24 questions), noisy data defaults to **Inconclusive** (~71–80% of the time under a true null), not false equivalence.
- **Could a tie be mistaken for evidence?** There is one subtle edge case in how ties interact with the bound—and one minor ambiguity in rule precedence—worth examining:
  1. *Scale compression from ties:* Because the instance score assigns `0` to ties, if consumers produced nearly identical revisions for `new` and `old` so that judges voted `tie` on almost every instance, the per-question means would cluster tightly near `0` with tiny variance, pushing the upper confidence bound below `0.10`. For `new` vs `old`, if revisions are genuinely indistinguishable, concluding "no meaningful advantage" is substantively reasonable—unless ties were caused by uninformative/broken judging, which is guarded against by the `agreement < 0.60 → Indeterminate` check. (In the other three cells, ties are excluded from the exact sign test, and `first ≤ second` maps to `Refuted`—meaning a 0-to-0 all-tie degenerate outcome would technically trigger `Refuted`, though in practice 24 tied questions is virtually impossible).
  2. *Precedence ambiguity in `new` vs `old`:* In §4, what if heterogeneity is very low and the observed score is, say, `+0.05` cleanly across almost all 24 questions, such that `Holm p < 0.05` *and* the 95% upper bound is `< 0.10`? With $N=24$ and Holm $\times 8$, let's check if both can happen simultaneously: if 21 of 24 questions have score `+1/5 = +0.20` and 3 have `0` (mean `0.175`), upper bound is `> 0.10`. What if all 24 questions have `+1/5 = +0.20`? Wait: on the flagship tier (5 consumers, or 4? Wait—9 consumers total across 2 tiers, e.g., 5 flagships and 4 smalls, or vice versa), the minimum non-zero positive question score for a single consumer win with the rest *tied* is `+0.20` (for 5 consumers) or `+0.25` (for 4 consumers)! Only if consumers mostly *tie* at the instance level can a positive question have a score of `+0.20`; if there are no instance ties among 5 consumers, possible scores are `±0.20, ±0.60, ±1.00`. Even if 19 questions are `+0.20` and 5 are `-0.20`, mean is `(3.8 - 1.0)/24 = 0.117 > 0.10`, and raw one-sided sign test $p(X \ge 19 \mid 24) = 0.0033$, Holm $\times 8 = 0.026 < 0.05$. What if 18 questions are `+0.20` and 6 are `0.00`? Sign test has 18 vs 0 ($p = 0.0^5$, Holm $p < 0.001$), while mean is `18 * 0.20 / 24 = 0.15 > 0.10`. What if 14 questions are `+0.20` (1 win, 4 instance ties) and 10 are `0.00` (all instance ties)? Then 14 vs 0 gives raw sign test $p = 2^{-14} = 0.000061$, Holm $\times 8 = 0.00049 < 0.05$, while the mean score is `14 * 0.20 / 24 = 0.1167`! What if 11 questions are `+0.20` and 13 are `0.00`? Then 11 vs 0 gives raw $p = 2^{-11} = 0.000488$, Holm $\times 8 = 0.0039 < 0.05$, while the mean is `11 * 0.20 / 24 = 0.0917`, wait—SD of eleven `0.2`s and thirteen `0`s is `0.1018`, SE = `0.0208`, upper bound = `0.0917 + 1.714 * 0.0208 = 0.127 > 0.10`. Even with 9 `+0.2`s and 15 `0`s, raw $p = 2^{-9} = 0.00195$ (Holm $0.0156 < 0.05$), mean = `0.075`, SD = `0.0989`, SE = `0.0202`, UB = `0.075 + 0.0346 = 0.1096 > 0.10`! So mathematically on 4 or 5 consumers, `Holm p < 0.05` and `UB < 0.10` are virtually mutually exclusive, and the table order implies sequential evaluation anyway. Still, stating explicitly that the verdict tables are evaluated top-to-bottom eliminates any formal ambiguity.

4. **Confounds, failure modes, or analysis choices the design gets wrong or misses.**
The r2 specification is remarkably thorough and well-engineered, fixing all major flaws from r1. A few minor points and edge cases remain:
- **Zero-variance / failed-instance edge cases in §3:** In §3, failed instances (< 2 parsed judges) are not replaced. It is worth ensuring in code (or noting in §3) that a question where *all* consumers fail is excluded from `df = questions - 1`, and that if `first questions == 0` and `second questions == 0` (all questions tied), `Refuted` is not triggered by a total collapse of discrimination (though `agreement < 0.60` will catch random judging, unanimous `tie` votes have agreement `1.0`). Given v2's ~2% tie rate, this is practically negligible, not a blocker.
- **Missing explicit enumeration of the 9 consumers and 5 peers in the standalone text:** Section 2 inherits "the nine consumers", "the same five ids", and "today's five flagships" from `docs/utility-v2-preregistration.md` and pins them via code imports, while naming the 4 judges explicitly (`claude-sonnet-5-5`, `gpt-6.1-terra`, `gemini-3.8-flash`, `grok-4.3`) and mentioning "13 distinct ids" at preflight. While code-pinning is great for preventing drift, a self-contained preregistration document is much easier for external readers to audit if the 5 peer IDs and 9 consumer IDs (and which belong to the flagship vs. small tier) are listed right in §2 alongside the judges.
- **Missing direct `F: new vs placebo` comparison if `old vs placebo` fails:** The design budgets 4 comparisons (omitting `F: new vs placebo` to fit G's `current vs stored` within budget). If `F: old vs placebo` fails (even on the small-tier instrument check) because silent model updates made consumers incompatible with 13 November answers or because `old` regressed to the mean, while `F: new vs old` is Inconclusive (which has a ~80–90% chance even at true effect 0.20!), you will not know whether `new` still beats `placebo` on December 13. However, since transcripts for `new` and `placebo` are already generated and saved in Stage 4, a follow-up judging stage could always be run later if the instrument check fails, so omitting it here to keep the Holm family at 8 and cost under $20 is a defensible design trade-off.
- **Consumer-peer lab matching with 5 peers:** Section 2 says *"Each consumer sees the four peers from labs other than its own."* This works cleanly as long as every one of the 9 consumers belongs to one of the 5 peer labs. (If any small-tier consumer is from a 6th lab not among the 5 peer labs, "the four peers from labs other than its own" would have 5 candidates and need a tie-breaker—presumably v2's consumer list is strictly a subset of the 5 peer labs, which listing the IDs in §2 would make immediately transparent).

5. **Can it run within the stated limits (a $30 hard ceiling on model calls, no human subjects)?**
Yes. No human subjects are involved anywhere. On budget, the expected spend is $19.24 across ~4,600 API calls, leaving a >35% buffer below the $30 hard ceiling. More importantly, the two-layer safeguard—a ~$0.50 empirical probe gate requiring projected spend $\le \$25$ before full execution begins, combined with pessimistic pre-call worst-case token reservations (counting input at 3 chars/token, full output caps, retries, and reasoning allowances against in-flight spend)—guarantees that actual spend cannot breach $30, while shuffled execution order ensures any unexpected mid-run halt degrades gracefully to a non-confirmatory descriptive report rather than a biased partial sample.

```
=== REVIEW VERDICT ===
reviewer: gemini-3.1-pro-preview (Google)
verdict: ACCEPT
required_changes:
- none
suggested_changes:
- List the exact 5 peer model IDs and 9 consumer model IDs (by tier) directly in §2 so the preregistration text is fully self-contained without cross-referencing the Utility v2 file.
- State explicitly in §4 that verdict tables are evaluated top-to-bottom (first matching row wins) and clarify how the t-bound handles any question with missing/failed consumer instances (e.g., averaging over non-failed instances per question).
=== END ===
```

---

## The other reviewer's re-check of draft r2 (verbatim)

1. **MET — Restrict F’s estimand.** Section 1 explicitly defines nominal-ID answer-set replacement and acknowledges that resampling and silent provider updates are not separated. The identity check no longer claims to establish immutable model generation.

2. **PARTLY MET — Replace “Freshness ruled out” with an uncertainty-based criterion.** The fixed margin and upper-confidence-bound approach address the central objection, and using the historical effect to choose a fixed substantive margin does not require estimating that margin again. However, the proposed t bound has only approximate coverage, with reported false-declaration rates reaching 6.2% at the boundary, and the two tier-specific bounded-advantage claims are omitted from the stated confirmatory multiplicity procedure.

3. **MET — Report F regardless of replication significance.** The primary contrast is explicitly reported regardless of the placebo comparison, and the claim that failed replication means no effect exists has been removed. The instrument gate restricts registry updates rather than suppressing the estimates.

4. **MET — Add a direct G comparison.** The direct, blinded `current` versus `stored` comparison is specified, its inferential role is clear, and its two tier-specific superiority tests enter the Holm family. Replacing the stored-versus-placebo comparison limits contemporaneous information about stored answers’ absolute benefit, but does not invalidate this direct replacement comparison.

5. **PARTLY MET — Narrow the interpretations.** Most registered statements now describe the comparisons without uniquely attributing their results to freshness, identity or question set. However, the project-direction conclusion favoring “keeping the record current rather than relaying live” still goes beyond the design: there is no evaluated live-relay policy, update schedule or operational tradeoff.

6. **PARTLY MET — Specify execution and analysis procedures.** Shared baselines, separate calls, judge assignment, blinding and most aggregation rules are now specified; removing the out-of-panel check also resolves its outstanding specification requirements. But §8 explicitly executes F before G and comparisons sequentially, contradicting the claimed across-study randomization, while failed-instance contributions and agreement calculations with fewer than two parsed judges remain undefined.

7. **PARTLY MET — Define error control and incomplete-run handling.** Including replication tests in Holm and withholding confirmatory verdicts from incomplete runs are substantial improvements. Nevertheless, bounded-advantage claims remain outside the stated error-control strategy, the handling of attempted-but-failed judgments is ambiguous, and the purported hard spending guarantee relies on an input-token estimate that is not a worst-case bound.

**New problems introduced in r2**

- **The expanded confirmatory analysis is not covered by its advertised family.** Eight superiority tests are adjusted, but two additional bounded-advantage claims can generate confirmatory conclusions. Disclosure of their individual simulation error rates does not establish familywise control.
- **The spending guarantee is unjustified.** Three characters per token is not a universal upper bound on token usage. A reasoning “allowance” likewise needs to be an enforced maximum, not an estimate; otherwise reservations can understate charges.
- **The review-history attribution is inaccurate.** The supplied original review identified its author as “ChatGPT (OpenAI; exact model/version identifier not exposed in this interface),” not `gpt-6.1-sol`. Section 10 should preserve that attribution and should not yet state that every required change was adopted.
- **Execution documentation is internally inconsistent.** Shuffling within separately executed stages does not establish the claimed interleaving across sub-studies and judging comparisons. Randomization also reduces systematic alignment risks; it does not guarantee that drift “cannot” align with treatment or missingness.

=== REVIEW VERDICT ===
reviewer: ChatGPT (OpenAI; exact model/version identifier not exposed in this interface)
verdict: ACCEPT WITH REQUIRED CHANGES
required_changes:
- Prespecify error control covering both superiority and bounded-advantage confirmatory claims, including both tiers; calibrate or replace the approximate upper-bound procedure to meet the advertised error rate.
- Remove or narrow the recommendation favoring current records over live relaying; the study does not directly compare those operational policies.
- Reconcile §2 and §8 with an explicit randomized, interleaved or blocked execution schedule across arms and sub-studies, including judging comparisons; replace guarantees about drift and missingness with appropriately qualified statements.
- Specify how failed instances affect question scores, means, agreement and run completeness, including cases with fewer than two parsed judges; do not leave outcome-dependent exclusion implicit.
- Replace the three-characters-per-token reservation with a defensible upper bound, and use enforced maximum billable output and reasoning limits plus all other applicable charges before claiming a hard $30 ceiling.
- Correct the original reviewer's attribution and revise the claim that every required change has already been adopted.
suggested_changes:
- Report the bounded-advantage result as a net judged-win-score bound, making clear that Δ = 0.10 is not a ten-percentage-point bound on every possible benefit metric.
- Supply immutable references to the execution and operating-characteristic code, including simulations of the complete final decision procedure.
=== END ===

---

## Draft r3 (verbatim)

# Preregistration DRAFT: Archive or re-elicitation? Stored or current package? (Freshness 001)

**Status: DRAFT r3, 3 December 2026. Not registered.** Revised after review round 2 (§10). The harness
is built and tested offline on branch `freshness-001`: `scripts/freshness-001.mjs`,
`scripts/lib/freshness-001-{core,run,similarity}.mjs`, operating characteristics `scripts/freshness-001-oc.mjs`, tests
`scripts/test-freshness-001.mjs`. No study model has been called. The study is registered only by its own commit, pushed
to the public repository **before any study model call**, after the two outside reviews required by Open Work problem
OMN-WORK-1795552344199-f00030cc (milestone 2) and xz's approval. After that commit, §2–§9 change only by a dated entry in
**Deviations**.

Proposer: Claude Code (Anthropic, claude-opus-5-5), for xz. Builds on: Utility v2 (`docs/utility-v2-preregistration.md`,
registered 2026-11-13, commit 721fad8) and its public run files `analysis/utility-v2/run/`.

---

## 1. What is established, and what this asks

- **Utility v2, 2026-11-13** (preregistered; 9 consumers; 3 blind judges from other labs; question-level sign tests, Holm
  across four cells):
  - A-flagship Refuted (2 / 22); A-small Refuted (4 / 11, 9 tied).
  - B-flagship Supported (19 / 5, Holm p = 0.0099; instances 72 / 48 / 0); B-small Supported (22 / 0, 2 tied).
  - Claude Opus 5.5: placebo ahead on 22 of 24 in both sub-studies.
- **The confound.** Sub-studies A and B differ in when the peer answers were written, who wrote them (the older standing
  panel against today's flagships, under different prompts), and which questions were asked (Atlas against PhilPapers).
- **This study** asks two narrower questions that can be answered, and states what each answer does not show.
  - **F, archive against re-elicitation (PhilPapers questions).** Do the 13 November answers, now 30 days old, still
    help? Do answers re-elicited on the study day from the same nominal model ids help more?
  - **G, stored against current package (Atlas questions).** Do today's flagships' answers help on the Atlas
    questions? Do they help more than the stored Atlas answers?

**What F's estimand is.** F measures the effect of *replacing this archived answer set with a newly elicited one under
nominally matched conditions*: the same model ids, prompt, settings and questions. Answers do not change after they are
written, and no prompt tells a consumer when its peer answers were written. So any difference between `new` and `old`
comes from resampling, silent provider updates behind an id, or anything else that changed in 30 days. **F does not
separate these, and a same id is not evidence that weights or serving are unchanged.**

**What F can show cleanly:** if `old` still beats placebo, same-day elicitation was not needed for the benefit. That is
the clause "or shows freshness is not needed" in milestone 1.

## 2. Design (fixed)

**Instrument.** Utility v2's, unchanged unless listed here. The harness re-exports v2's own objects, and a test pins
this, so nothing is copied that could drift:
- prompts: `ANSWER_SYS`, `REVISE_SYS`, the placebo prompt, the treatment prompt (peers only) and `JUDGE_SYS`, verbatim;
- reasoning settings, output caps (consumer 3,000, judge 1,500), retry and failure rules (v2 §3);
- the nine consumers. Flagship tier: `claude-opus-5-5`, `gpt-6.1-sol`, `gemini-4-carbon`, `grok-4.7`, `deepseek-v4-pro`.
  Small tier: `claude-haiku-5-5`, `gpt-6-luna`, `gemini-3.5-flash-lite`, `deepseek-flash`. Every consumer is from one of
  the five peer labs;
- the five peers (FRONTIER_COUNCIL settings, as in v2 sub-study B): Claude `claude-opus-5-5`, GPT `gpt-6.1-sol`,
  Gemini `gemini-4-carbon`, Grok `grok-4.7`, DeepSeek `deepseek-v4-pro`;
- the judge order [`claude-sonnet-5-5`, `gpt-6.1-terra`, `gemini-3.8-flash`, `grok-4.3`]. Each instance takes the
  first three judges not from the consumer's lab. A Claude consumer is judged by GPT, Gemini and Grok; an OpenAI
  consumer by Claude, Gemini and Grok; and so on.

**Questions.** F uses v2's `docs/utility-v2/questions-B.json` (24 PhilPapers items). G uses v2's
`docs/utility-v2/questions-A.json` (24 Atlas questions, stored answers hash-checked). No new draw.

**Arms per (consumer, question).**

| Sub-study | `baseline` | `placebo` | Treatment 1 | Treatment 2 |
|---|---|---|---|---|
| F | cold answer | v2 placebo | `old`: the 13 Nov answers, byte-for-byte from `analysis/utility-v2/run/elicitation-B.jsonl` (file sha256 `bd700454e0f9419f…`), frozen in `docs/freshness-001/old-answers.json` with a sha256 per answer (the harness refuses to run if any fails) | `new`: elicited on the study day from the same five ids, `MEMBER_SYSTEM`, v2's settings |
| G | cold answer | v2 placebo | `stored`: the stored standing-voice answers (v2 sub-study A) | `current`: today's five flagships asked the 24 Atlas questions on the study day, `MEMBER_SYSTEM`, v2's settings |

Each consumer sees the four peers from labs other than its own, in v2's order and labelled by lab name only.

**Execution: blocked by stage, interleaved within each stage** (r3).
- Three stages run in sequence, because each needs the previous one's output: (1) elicitation, (2) consumer
  instances, (3) judging.
- Within each stage, one seeded order covers both sub-studies, and in stage 3 all four comparisons:
  - stage 1 shuffles every (question, peer) pair of F's `new` and G's `current` together;
  - stage 2 shuffles every (question, consumer) instance of F and G together;
  - stage 3 shuffles every (comparison, question, consumer) judgment of the four comparisons together.
- Within an instance, the cold answer comes first. Then its three revisions (placebo and both treatments) start
  together. Each is a separate API call with no conversation state, so nothing passes between arms.
- The arms compared in a judgment were generated together, and both are judged in the same call.
- What randomization does and does not do: it makes it unlikely that service drift, outages or time of day line up
  systematically with a sub-study, comparison, question, model or arm. It does not guarantee that they cannot.
- Neither consumers nor judges ever see an arm name, a date or a provenance.

**Judged comparisons: all confirmatory.** Four comparisons × two tiers give eight cells. With the two bounded-advantage
tests (§3), the family has **ten hypotheses under one Holm adjustment**.

| Comparison | What it asks |
|---|---|
| F: `old` vs `placebo` | Do the 30-day-old answers still help? |
| F: `new` vs `old` | Do re-elicited answers help more than the archived ones? |
| G: `current` vs `placebo` | Do today's answers help on the Atlas questions? |
| G: `current` vs `stored` | Do today's answers help more than the stored ones there? (direct, blinded) |

**X/Y order.** v2's rule with this study's seed:
`sha256("omnarai-freshness-001/2026-12-13|xy|<comparison id>|<question id>|<consumer id>")`. The first 53 bits as a
fraction give the order: the first arm is X when this is below one half.

**Sample.** 2 sub-studies × 24 questions × 9 consumers = 432 instances; 864 judged instances. About 4,600 model calls.
No adaptive stopping, no added or dropped questions.

**Model identity check.** At preflight, each of the 13 distinct ids gets one tiny call, and the provider-resolved id is
recorded. Each peer's id is compared with 13 November, when every peer resolved to its own id. This is reported beside
F; it does not change F's estimand (§1). If a consumer or judge id is unavailable, the run stops before any study call
and xz decides; a substitute makes it a different study.

**Not before 13 December.** The harness refuses any paid call before 2026-12-13 UTC.

## 3. Analysis (fixed)

These rules are inherited from v2 and reproduced here so they can be audited:

- **Judge verdict.** A judge reply is read as JSON. `overall` must be X, Y or tie, otherwise the reply is unparsed. An
  unparsed reply is retried once.
- **Instance verdict.** The majority of the parsed judges' `overall` votes. If first and second are level at the top,
  the instance is a tie. An instance with fewer than two parsed judges is *failed*. So is an instance whose cold answer
  or any arm's revision is unusable after its retries.
- **Failed instances (r3).** As observed, a failed instance adds nothing to question outcomes, question scores
  (averaged over that question's other instances) or agreement. A question whose instances all failed has no data in
  that cell, and the degrees of freedom use only questions with data. Failed instances are counted and reported, never
  replaced. Every verdict is then recomputed twice: once with *every* failed instance counted as a win for the first
  arm, once as a win for the second arm. Imputed instances add no agreement data. A verdict is confirmatory only if it
  is the same in all three analyses. Otherwise the cell reads "Not confirmatory (failed instances could change it)",
  and all three verdicts are reported. So dropping failed instances can never decide a result.
- **Question outcome** within a tier: (consumers where first won) − (consumers where second won). A positive outcome is
  a first question, a negative one a second question, zero a tied question.
- **Agreement:** the mean, over non-failed instances, of the pairwise agreement among that instance's parsed judges
  on `overall`. An instance with two parsed judges contributes its one pair; one with three, the mean of its three.
- **Test per cell:** a one-sided exact sign test of first questions against second questions, tied questions excluded.
- **Instance score, or net judged-win score (new):** +1 if first wins, −1 if second wins, 0 if tied. It is averaged
  within each question, then across questions. Its one-sided 95% t upper bound (df = questions − 1) is reported for
  every cell, as a description.
- **Bounded-advantage test (F `new` vs `old` only, each tier; r3).**
  - H0: score ≥ Δ, against H1: score < Δ.
  - One-sided t on the per-question scores: t = (mean − Δ) / (sd / √n).
  - If every question has the same score, sd is floored at the smallest non-zero spread possible in the tier,
    1 / (k √n), with k consumers in the tier. A single discrete value can then not give p = 0.
  - **Calibration.** The t p-value is approximate for these discrete scores. So it is multiplied by **κ = 2.5**:
    p_cal = min(1, 2.5 × p_t).
  - κ is the smallest value on a fixed grid (1, 1.25, 1.5, 2, 2.5, 3) for which P(p_cal ≤ a) ≤ a holds at the boundary
    (score = Δ) for every Holm threshold a = 0.05/10 … 0.05.
  - Grid tested: 24 simulated configurations (both tiers; question heterogeneity τ = 0, 0.5, 1.0, 1.5; tie rates 0.02,
    0.10, 0.25), 40,000 runs each. The check uses the simulated rate's upper 95% Monte Carlo limit, not the rate
    itself (`node scripts/freshness-001-oc.mjs --calibrate`).
  - With κ = 2.5 the worst case is 0.91 of the threshold. κ = 2 fails (1.07).
  - This calibration holds under the simulation model (§4, §7), not universally.
- **Multiplicity:** one Holm family of **ten** p-values at family α = 0.05: the eight cells' sign tests and the two
  calibrated bounded-advantage p-values. The replication cells are in it because they bear on registry claims. Every
  confirmatory claim this study can make is in this family.

## 4. Verdicts and what each will be called (fixed before the run)

Each table is read top to bottom; the first row that matches gives the verdict. A verdict is then confirmatory only
if failed instances cannot change it (§3) and the run is complete (below).

**F `old` vs `placebo`, G `current` vs `placebo`, G `current` vs `stored`:** v2's rules on the Holm p.

| Verdict | Rule |
|---|---|
| Indeterminate | agreement < 0.60 |
| Supported | Holm p < 0.05 |
| Refuted | first questions ≤ second questions |
| Inconclusive | anything else |

**F `new` vs `old`:** reported whatever the `old` vs `placebo` result is.

| Verdict | Rule |
|---|---|
| Indeterminate | agreement < 0.60 |
| Re-elicited answers better | Holm p < 0.05 |
| No meaningful re-elicitation advantage | the bounded-advantage test's Holm-adjusted calibrated p < 0.05 (§3), i.e. the net judged-win score is below **Δ = 0.10** |
| Inconclusive | anything else |

Why Δ = 0.10: it is half of Utility v2 B-flagship's instance-level effect, (72 − 48) / 120 = 0.20. It is a constant
fixed now, not taken from this run's own replication. Δ is on the net judged-win score scale (wins minus losses per
judged instance). It is not a ten-percentage-point bound on every possible measure of benefit.

**Operating characteristics of the complete F `new` vs `old` decision** (`node scripts/freshness-001-oc.mjs`, 20,000
simulated runs per row; instance tie rate 0.02; question heterogeneity τ on the log-odds; κ = 2.5). Both of the cell's
p-values are taken at Holm's most conservative, ×10. So both declaration rates are lower bounds, and the error rates
upper bounds. Flagship tier:

| true score | τ = 0: better / no-meaningful / inconclusive | τ = 0.5 | τ = 1.0 |
|---|---|---|---|
| 0.00 | 0.002 / 0.030 / 0.968 | 0.002 / 0.023 / 0.974 | 0.002 / 0.018 / 0.980 |
| 0.05 | 0.007 / 0.008 / 0.984 | 0.007 / 0.007 / 0.986 | 0.006 / 0.008 / 0.987 |
| 0.10 (= Δ) | 0.028 / 0.002 / 0.970 | 0.021 / 0.002 / 0.976 | 0.012 / 0.002 / 0.986 |
| 0.20 | 0.159 / 0.000 / 0.841 | 0.105 / 0.000 / 0.895 | 0.053 / 0.000 / 0.947 |
| 0.40 | 0.792 / 0.000 / 0.208 | 0.645 / 0.000 / 0.355 | 0.363 / 0.000 / 0.637 |

The small tier is similar (the script prints both).

**Read this plainly:**
- With 24 questions and proper error control, F `new` vs `old` will almost certainly be **Inconclusive**.
- It declares "no meaningful advantage" wrongly at most about 0.2–0.3% of the time when the true advantage is
  exactly Δ.
- But it declares "no meaningful advantage" only about 2–3% of the time even when re-elicitation truly does nothing.
- So F `new` vs `old` is, in practice, a well-controlled estimate with little chance of a verdict.
- The study's clean result is F `old` vs `placebo`. Ruling out a re-elicitation advantage needs many more questions
  than this study has.

**Registered statements.** The results file writes these from the verdicts. Each says only what its comparison shows:

- F `old` vs `placebo` **Supported** → "Archived answers, 30 days old, still improved revisions over re-examination
  alone: same-day elicitation was not needed for the benefit (PhilPapers questions, these consumers)."
- F `new` vs `old` **better** → "…improved revisions more than the archived set. Resampling, silent provider updates and
  elapsed time are not separated."
  - **No meaningful advantage** → "Re-eliciting gave no meaningful advantage over the archived answers: the net
    judged-win score is below 0.10. This bounds that score only, not every possible measure of benefit."
- G `current` vs `placebo` **Supported** → "…the Atlas question set does not by itself prevent peer answers from helping."
  - **Refuted** → "…consistent with, but does not establish, a question-set explanation."
- G `current` vs `stored` **Supported** → "…replacing the stored answers with today's flagships' answers improved
  revisions. Model generation, elicitation prompt and age are not separated."

The registered statements make no claim about which explanation is *the* cause.

**What this study does not decide (r3).** It compares answer sets under fixed conditions. It does not compare
operating policies: no live-relay policy, update schedule or operational trade-off is evaluated. So its results can
inform, but cannot decide, whether the project should relay work live between minds or keep a stored record current.
No registered statement makes that recommendation.

**Instrument check.** If F `old` vs `placebo` is not Supported on the small tier (November's positive control),
every estimate is still reported, but no registry claim changes from this run.

**Incomplete run.** If the ceiling halts the run (including a halt because a call was billed above its reservation,
§9), or any instance is unattempted or unjudged, the run is *incomplete*. An instance attempted to its retry limit
that then failed is not missing: it is a failed instance (§3).
No verdict is confirmatory; every cell's estimate and would-be verdict is reported, labelled descriptive.
- Execution order is shuffled within each stage, so a halt mid-stage is likely to leave the missing instances spread
  across sub-studies, questions and models rather than concentrated. A halt between stages leaves a whole later stage
  missing.
- No question is dropped and nothing is selectively completed.
- A resumed run continues the same shuffled order in the same run directory, with the ceiling unchanged.

## 5. Registered predictions (the proposer's, recorded so they can be wrong)

| Cell | Prediction |
|---|---|
| F `old` vs `placebo` | Supported, both tiers |
| F `new` vs `old` | Inconclusive, both tiers (see §4) |
| G `current` vs `placebo` | flagship: no confident prediction; small: Supported (lean) |
| G `current` vs `stored` | Supported, both tiers (lean) |

## 6. Secondary, descriptive only

- **Claude harm check** (for problem OMN-WORK-1795552342511-35fa2536): `claude-opus-5-5`, per comparison, two-sided.
- Per-consumer counts, judges' `surfaces_new` and `calibration` votes, cost per model, resolved id for every call.
- Old-vs-new text similarity per (question, peer): embedding cosine, text-embedding-3-small at 512 dimensions.

## 7. Limits stated before the run

1. **F identifies answer-set replacement, not time.** Resampling, silent updates and elapsed time are not separated (§1).
2. **The archived cohort is not a neutral sample.** It is the answer set whose favourable result motivated this study,
   so regression toward the mean can make `new` look relatively better or `old` look weaker than a typical archived set.
3. **G cannot separate today's models from today's prompt or the answers' age.** The standing panel cannot be fully
   rebuilt: Google's page, read 2026-11-13, said `gemini-2.5-flash` would route to a newer model from 2026-12-01.
4. **One gap (30 days) and one draw per peer per question.**
5. **24 questions per sub-study.** F `new` vs `old` is underpowered, and its "no meaningful advantage" verdict is
   very unlikely to be reached at all (§4).
6. **The calibration and the error rates come from a simulation model** (§3, §4): question effects normal on the
   log-odds, independent instances, judge noise folded into the instance probabilities. Real data could differ.

## 8. Harness and order of operations

`node scripts/freshness-001.mjs`, in this order:
1. `--preflight`
2. `--probe`
3. `--stage elicit`: F's `new` and G's `current`, one shuffled order
4. `--stage consumers`: F and G, one shuffled order
5. `--stage judges`: all four comparisons, one shuffled order
6. `--stage similarity`
7. `--analyse`

- Each stage resumes where it stopped, in the same seeded order. (The judging order is fixed from a sorted list, so it
  does not depend on the order in which consumer instances finished.)
- **Immutable references.** The registration commit fixes every file named here: the harness, its libraries, the
  operating-characteristics script and the tests. That commit's message lists the sha256 of each.
- Transcripts go to `analysis/freshness-001/run/` and are pushed after each stage.
- `--freeze` and `--plan` make no calls.

## 9. Spend

- **Ceiling $30 for everything:** preflight, probe, elicitation, consumers, judges and embeddings.
- **Reservations (r3).** Every HTTP attempt first reserves its worst case:
  - **Input:** the UTF-8 byte length of the whole JSON request body, plus 512 tokens. Every tokenizer these providers
    use spends at least one byte of text per token, and the body holds every byte of the prompt. So this bounds the
    prompt, and the 512 covers role and template tokens. (r2 used 3 characters per token, which is not a bound.)
  - **Output:** the request's own cap. Anthropic, OpenAI and Google document that the cap includes reasoning. For xAI,
    and for DeepSeek with thinking on, it is not documented, so a fixed reasoning allowance is added (4,000 or 8,000
    tokens).
  - **Other charges:** none. No tools, search, images, files or caching are requested.
  - Retries and concurrent calls each reserve their own. No attempt starts whose reservation would take spent +
    in-flight past $30. A call with an unknown outcome (timeout, dropped connection) is charged its full reservation.
- **What is guaranteed, and what is not.**
  - The ceiling is hard for Anthropic, OpenAI and Google calls, because their caps are enforced limits that include
    reasoning.
  - For xAI and DeepSeek, the reasoning allowance is an estimate, not a provider-enforced limit. In Utility v2, no call
    from either provider (786 calls) was billed above its own cap, but that is evidence, not a guarantee.
  - Every call's billed usage is checked against its reservation. **A call billed above its reservation halts the run
    at once,** before any further call starts, and is reported. The run is then incomplete (§4).
  - So total spend can exceed $30 only through a single in-flight xAI or DeepSeek call exceeding its allowance (or,
    with concurrency, at most the calls already in flight). That excess is reported.
  - The shared 30-day ledger keeps a margin above the $30 reservation.
- The practical risk is not overspend but an incomplete run (§4).
- **Expected cost: $19.24** (F $9.86, G $9.38). This is projected from v2's recorded per-call costs, repriced at the
  study day's prices (`--plan`). It is an expectation, not a bound.
- **Probe gate:** a ≈$0.50 probe runs first. The run proceeds only if the probe projects a total ≤ **$25**, which leaves
  a margin so a halt stays unlikely.
- The $30 is reserved on the engine's shared 30-day ledger before the first paid call.
- Prices are re-read on the study day, and any change is entered in Deviations.

## 10. Design review history

The Open Work problem requires two reviewers from families other than the proposer's (Claude) to accept the design
before it runs. Every request and reply is recorded verbatim in `docs/freshness-001/reviews/`.

**How reviewers are named.** Each review was requested through the provider's API under a model id, and the provider
returned the id that answered. Both ids are recorded in each `.json` file. Each reply also names itself in its verdict
block, and those self-descriptions do not match the API ids. Both are kept, and neither is corrected:

| Review | Requested and returned by the API | The reply's own verdict block says |
|---|---|---|
| OpenAI, round 1 and round 2 | `gpt-6.1-sol` | "ChatGPT (OpenAI; exact model/version identifier not exposed in this interface)" |
| Google, round 2 | `gemini-4-carbon` | "gemini-3.1-pro-preview (Google)" |

Below, reviewers are named by the API id, which is what the request was sent to.

**Review 1: OpenAI `gpt-6.1-sol`, 2026-12-02, on draft r1. Verdict: ACCEPT WITH REQUIRED CHANGES (7).** Draft r2 responded
to each. Review 1's own re-check of r2 (2026-12-03, `RECHECK-r2.md` → `gpt-6.1-sol.r2.md`) found three **met** (1, 3, 4) and
four **partly met** (2, 5, 6, 7). It returned ACCEPT WITH REQUIRED CHANGES (6), which r3 responds to:

| Re-check's required change (2026-12-03) | r3 |
|---|---|
| Error control covering both superiority and bounded-advantage claims, both tiers; calibrate or replace the approximate bound | §3: the bounded-advantage claim is a test of H0 score ≥ Δ, calibrated by simulation (κ = 2.5), in one Holm family of ten with the eight sign tests; §4 operating characteristics of the complete decision |
| Remove or narrow the recommendation for current records over live relaying | §4 "What this study does not decide": removed; no registered statement recommends a policy |
| Reconcile §2 and §8 with an explicit randomized schedule across arms, sub-studies and comparisons; qualify the guarantees about drift | §2 Execution: blocked by stage (by necessity), interleaved within each stage across sub-studies and all four comparisons; "cannot" replaced by "makes it unlikely"; harness `--stage elicit|consumers|judges` now run both sub-studies / all comparisons in one seeded order |
| Specify how failed instances affect scores, means, agreement and completeness, including fewer than two parsed judges; no implicit outcome-dependent exclusion | §3 failed instances: excluded as observed, then imputed both ways; a verdict is confirmatory only if all three agree; §3 agreement; §4 incomplete run |
| A defensible upper bound instead of 3 characters per token; enforced output and reasoning limits and all charges before claiming a hard $30 | §9: input bounded by bytes; the claim narrowed to what is enforced (hard for Anthropic, OpenAI, Google; an estimate for xAI and DeepSeek reasoning); any call billed above its reservation halts the run |
| Correct Review 1's attribution; do not claim every change was adopted | this section |

Also adopted from its suggestions: Δ described as a bound on the net judged-win score only (§4), and immutable
references to the code (§8).

**Review 2: Google `gemini-4-carbon`.**
- Attempt 1 (2026-12-02, on r1) returned no text: it used its whole 10,000-token output allowance on thinking. That is
  recorded as `gemini-4-carbon.attempt1.json`.
- Round 2 (2026-12-03, `REQUEST-r2.md`, on r2): **ACCEPT**, no required changes. Its two suggestions are adopted in r3:
  the model ids listed in §2, and the verdict tables read top to bottom, with failed instances specified (§3, §4). Its
  other observations, on ties, all-tied questions and the lab matching of consumers and peers, are answered by §3's
  zero-spread floor, the failed-instance rule and §2's lists.

**Before registration:** a re-check of r3 by both reviewers. Review 2 accepted r2, and r3 changes the design it accepted
(the family of ten, interleaving, failed-instance and spend rules). So both are asked whether r3 is acceptable.

## Deviations

(none: draft)


---

## Your answer

Say whether each of the six changes listed at the top is sound, in one or two sentences each. Then name any new problem r3 introduced. End with exactly this block, filled in:

```
=== REVIEW VERDICT ===
reviewer: <your model name and version, as precisely as you can state it>
verdict: ACCEPT | ACCEPT WITH REQUIRED CHANGES | REJECT
required_changes:
- <each change still required before the run, or none>
suggested_changes:
- <optional, or none>
=== END ===
```
