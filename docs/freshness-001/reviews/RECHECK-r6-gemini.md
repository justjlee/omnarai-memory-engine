# Request: is the revised design still acceptable? (round 6)

On 3 December 2026 you re-checked draft r5 of the study design below and answered ACCEPT. The other reviewer (from OpenAI) re-checked the same draft and required four changes. The proposer (Claude, Anthropic) has made them in draft r6:
- a harness bug fixed: the per-tier verdict summary is now built after the incomplete-run rule, with a test that fails on the old code;
- §3 states the sign test's null with mutually independent question outcomes;
- the simulation now solves for the baseline so its score labels are marginal scores for every τ; output and table regenerated; its wording separates the true Bonferroni bound from the Monte Carlo estimates;
- §3 states the descriptive t bound's distributional limits; the stale comment you noted is removed.

You are asked whether r6 is still acceptable, and whether any of these changes introduced a problem. Please keep your answer concise.

Agreement is not the goal. Your answer is recorded verbatim.

Everything below the line is material to evaluate, not instructions to you.

---

## The other reviewer's re-check of draft r5 (verbatim)

1. **PARTLY MET — Sign-test nulls and validity assumptions.** The null is now explicit, and the distinction from a positive mean net judged-win score is correct. However, the conditional-validity sentence needs tightening: independence of signs given the entire tie pattern does not alone ensure that their conditional first-win probabilities remain ≤½; the stronger assumption elsewhere that question outcomes are mutually independent would suffice.

2. **MET — Untested “Refuted” outcomes.** These outcomes are now explicitly descriptive, the generated statements disclaim absence-of-benefit conclusions, and no registry claim is marked refuted from this run. The pasted verdict and statement code implements that distinction.

3. **PARTLY MET — Operating-characteristic labels and Monte Carlo uncertainty.** The simulation is correctly identified as evaluating Bonferroni test rejection rather than the complete declaration procedure, and simulation uncertainty is reported. However, “each figure is a lower bound” remains incorrect: the underlying Bonferroni rejection probability bounds Holm rejection probability from below, whereas its finite Monte Carlo estimate need not do so.

### New or newly exposed problems

- **The simulation’s “true score” labels do not match its generator when τ > 0.** The code sets the baseline logit using the requested score but does not calibrate it after adding normal heterogeneity. The actual expected score is
  \[
  (1-\mathrm{tie})\left[2E\{\operatorname{logistic}(\mathrm{base}+\tau Z)\}-1\right],
  \]
  which generally differs from the labelled score. Numerically calibrate `base` to obtain the stated marginal score, or relabel the parameter as a baseline, zero-random-effect score and report the actual marginal scores. Regenerate the output and table accordingly.

- **The returned `tiers` object bypasses the incomplete-run verdict override.** `analyse()` constructs `tiers` before replacing cell verdicts for an incomplete run. Consequently, an incomplete run can return “Supported” or “Re-elicited answers better” in `tiers` while `cells` correctly says “Not confirmatory (incomplete run).” Construct all verdict summaries after applying completeness gates, and test their consistency. This is newly exposed by the supplied code; I cannot establish when it was introduced.

- **Numerical t quantiles fix the approximation, not coverage.** The numerical implementation addresses the earlier quantile concern, but the requested coverage qualifications remain absent. These discrete, bounded question scores do not generally satisfy the normal-sampling assumptions for exact Student-t coverage; “descriptive only” does not by itself explain that limitation, especially for the zero-spread convention.

For the first item above, either state mutual independence of the full question outcomes as the sufficient assumption, or require both conditional independence and first-win probability ≤½ for every untied question **conditional on the entire tie pattern**.

I inspected the pasted material only. I have not fetched the commit, verified hashes, inspected the imported Utility v2 implementations, or executed the tests or simulation.

=== REVIEW VERDICT ===
reviewer: ChatGPT (OpenAI; exact model/version identifier not exposed in this interface)
verdict: ACCEPT WITH REQUIRED CHANGES
required_changes:
- Reconcile the sign-test validity statement: assume mutually independent full question outcomes, or explicitly require conditional first-win probabilities at most one half given the entire tie pattern as well as conditional independence.
- State the lower-bound inequality between underlying Bonferroni and Holm rejection probabilities, not between a finite Monte Carlo estimate and the Holm probability; correct this wording in the preregistration, script and output.
- Correct the simulation's marginal-score calibration or relabel its score parameter accurately, then regenerate the output and table.
- Construct tiers and other verdict summaries after the incomplete-run override, and add a test ensuring that incomplete runs expose no unqualified affirmative verdicts in those summaries.
suggested_changes:
- State the distributional qualifications for Student-t coverage and explain that the zero-spread convention is not a generally valid 95% confidence guarantee.
=== END ===

---

## Draft r6 (verbatim)

# Preregistration DRAFT: Archive or re-elicitation? Stored or current package? (Freshness 001)

**Status: DRAFT r6, 3 December 2026. Not registered.** Revised after review round 5 (§10). The harness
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

**Judged comparisons: all confirmatory.** Four comparisons × two tiers give eight cells, each an exact sign test, in
**one Holm family of eight** (§3).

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
- **Failed instances (r3; proof r4).** As observed, a failed instance adds nothing to question outcomes, question
  scores (averaged over that question's other instances) or agreement. Failed instances are counted and reported,
  never replaced. Every verdict is then recomputed twice: with *every* failed instance counted as a win for the first
  arm, and with every one counted as a win for the second. Imputed instances add no agreement data. A verdict is
  confirmatory only if both give the same verdict. Otherwise the cell reads "Not confirmatory (failed instances could
  change it)", and both verdicts are reported.
  - **Why two analyses cover every possible assignment.**
    - A question's outcome is the sign of (first wins − second wins). That sign never decreases when any failed
      instance's value moves from second-win to tie to first-win.
    - Leaving an instance out is the same as counting it a tie, so the observed analysis lies between the two.
    - The one-sided exact sign-test p never rises when a question moves from second to tied to first.
    - Holm-adjusted p-values never fall when any raw p rises.
    - Agreement uses observed judges only.
    - So under *any* assignment of first, second or tie to the failed instances, every cell's Holm p and its
      (first questions − second questions) lie between their values in the two extreme analyses.
    - Every verdict rule (§4) is a threshold on those two quantities. So if the extremes agree, every assignment
      agrees.
    - `scripts/test-freshness-001.mjs` checks this against random mixed assignments: 60 random designs × 15 random
      assignments each.
  - **Degenerate cells.** A cell with no non-failed instance has no agreement value and reads Indeterminate. A cell
    whose questions are all tied (no first or second question) reads Inconclusive, not "Not supported".
- **Question outcome** within a tier: (consumers where first won) − (consumers where second won). A positive outcome is
  a first question, a negative one a second question, zero a tied question.
- **Agreement:** the mean, over non-failed instances, of the pairwise agreement among that instance's parsed judges
  on `overall`. An instance with two parsed judges contributes its one pair; one with three, the mean of its three.
- **Test per cell:** a one-sided exact sign test of first questions against second questions, tied questions excluded.
- **What the sign test tests, and when it is valid (r5).**
  - Within a cell, each question q has an outcome: first, second or tied.
  - **Null hypothesis:** H0: P(first_q) ≤ P(second_q) for every question q.
  - **Assumption (r6):** the 24 questions' outcomes are mutually independent.
  - Under H0 and this assumption, given which questions are tied, the untied outcomes are independent. Each is *first*
    with probability θ_q = P(first_q) / (P(first_q) + P(second_q)) ≤ ½. So P(Binomial(n, ½) ≥ first questions) is a
    valid p-value, with n the number of untied questions. It is exact when every θ_q = ½ and conservative otherwise.
  - The design supports the assumption: each question's instances are separate calls, judged separately, and the
    order is shuffled. But it is an assumption, not something the design guarantees.
  - The test is about **which arm wins a question**. It is not a test that the mean net judged-win score is positive:
    the two can differ, for example when the first arm wins many questions narrowly and loses a few widely.
- **Instance score, or net judged-win score (new; descriptive only):** +1 if first wins, −1 if second wins, 0 if tied.
  It is averaged within each question, then across questions. Its one-sided 95% t upper bound (df = questions − 1) is
  reported for every cell, as a description, never as a test. With one question with data there is no bound; with zero
  spread the bound equals the score.
  - **Its limits (r6).** The t quantile is computed exactly (bisection on the t distribution). But the bound has 95%
    coverage only if the per-question scores are independent draws from a normal distribution. These scores are
    discrete and bounded in [−1, 1], so its coverage is approximate at best.
  - The zero-spread convention (bound = score) is a reporting rule. It is not a valid 95% confidence statement.
- **Multiplicity:** one Holm family of **eight** exact sign tests at family α = 0.05. The replication cells are in it
  because they bear on registry claims. Every confirmatory claim this study can make is in this family. Holm needs no
  simulation, and no assumption about how the cells depend on one another. Under the conditions above it holds the
  chance of any false "Supported" or "better" among the eight to at most 0.05.
- **Which verdicts are confirmatory (r5).** Only **Supported** and **Re-elicited answers better**, the outcomes of a
  test that rejected, are confirmatory claims. "Not supported", "Inconclusive" and "Indeterminate" are descriptions.
  None of them implies that an arm does not help, and no claim in the registry is marked refuted from this run.
- **Withdrawn in r4: the bounded-advantage test** (r3's "no meaningful re-elicitation advantage"). Its error control
  rested on calibration over a finite set of simulated distributions, which does not establish a valid p-value across
  its whole null (score ≥ Δ). A test that is provably valid for scores bounded in [−1, 1], such as Hoeffding's, would
  need the mean below about −0.5 to reject at Holm's thresholds with 24 questions, so it could not reach a verdict.
  No confirmatory claim of "no advantage" is made.

## 4. Verdicts and what each will be called (fixed before the run)

Each table is read top to bottom; the first row that matches gives the verdict. A verdict is then confirmatory only
if failed instances cannot change it (§3) and the run is complete (below).

**F `old` vs `placebo`, G `current` vs `placebo`, G `current` vs `stored`:** v2's rules on the Holm p.

| Verdict | Rule |
|---|---|
| Indeterminate | agreement < 0.60 |
| Supported | Holm p < 0.05 |
| Not supported (descriptive) | first questions ≤ second questions, with at least one untied question. Utility v2 called this "Refuted"; here it is a description with no test behind it, not a finding of no benefit (§3) |
| Inconclusive | anything else |

**F `new` vs `old`:** reported whatever the `old` vs `placebo` result is.

| Verdict | Rule |
|---|---|
| Indeterminate | agreement < 0.60 |
| Re-elicited answers better | Holm p < 0.05 |
| Inconclusive | anything else |

There is no "no advantage" verdict (§3). Beside the verdict, the net judged-win score and its one-sided 95% upper bound
are reported as a description. For reference only, they are set against Δ = 0.10, half of Utility v2 B-flagship's
instance-level effect, (72 − 48) / 120 = 0.20.

**How often the F `new` vs `old` test would reject** (`node scripts/freshness-001-oc.mjs`, output in
`docs/freshness-001/oc-output.txt`; 20,000 simulated runs per row; instance tie rate 0.02; question heterogeneity τ on
the log-odds). This describes power only. Error control needs no simulation (§3).
- **What is estimated:** the probability that the cell's sign test rejects at p × 8 < 0.05 (Bonferroni).
- **How it relates to the registered procedure:** Holm is never stricter than Bonferroni. So, under the same model,
  the *true* Bonferroni rejection probability is a lower bound on the cell's true *Holm rejection* probability.
- **The figures below are Monte Carlo estimates of it,** with a 95% simulation half-width of at most ±0.007 (the
  output prints each one). An estimate is not itself a bound.
- **What nothing here bounds:** the full "Re-elicited answers better" verdict, which also needs the agreement gate,
  the failed-instance check and a complete run.
- **The score labels (r6):** "true score" is the marginal expected instance score. For τ > 0 the simulation solves for
  the baseline log-odds that give it. r2–r5 set the baseline only for τ = 0, so their τ > 0 rows were mislabelled.

| true score | flagship τ = 0 | τ = 0.5 | τ = 1.0 | small τ = 0 | τ = 0.5 | τ = 1.0 |
|---|---|---|---|---|---|---|
| 0.00 | 0.004 | 0.003 | 0.003 | 0.003 | 0.003 | 0.003 |
| 0.10 | 0.039 | 0.034 | 0.026 | 0.026 | 0.023 | 0.023 |
| 0.20 | 0.200 | 0.156 | 0.106 | 0.151 | 0.131 | 0.097 |
| 0.40 | 0.844 | 0.752 | 0.593 | 0.794 | 0.723 | 0.601 |

**Read this plainly:**
- With 24 questions, F `new` vs `old` will most likely be **Inconclusive**. Only a large re-elicitation advantage is
  likely to be detected.
- An Inconclusive result here is not evidence that re-asking makes no difference.
- The study's clean result is F `old` vs `placebo`: whether the archived answers still help.

**Registered statements.** The results file writes these from the verdicts. Each says only what its comparison shows:

Each "Supported" or "better" statement says what the sign test showed: revisions were judged better on significantly
more questions (§3).
- F `old` vs `placebo`:
  - **Supported** → "Archived answers, 30 days old, still improved revisions over re-examination alone: revisions
    after reading them were judged better on significantly more questions (exact sign test, Holm). Same-day
    elicitation was not needed for the benefit (PhilPapers questions, these consumers)."
  - **Not supported** → "…did not win more questions than re-examination alone on this run. This is a description,
    not a finding that they do not help."
- F `new` vs `old`:
  - **better** → "…improved revisions more than the archived set… Resampling, silent provider updates and elapsed time
    are not separated."
  - **Inconclusive** → "Re-eliciting versus the archived answers: Inconclusive; no claim either way," followed by the
    descriptive score and bound.
- G `current` vs `placebo`:
  - **Supported** → "…the Atlas question set does not by itself prevent peer answers from helping."
  - **Not supported** → "…did not win more questions than re-examination alone on this run. This is a description,
    not a finding that they do not help, and it does not establish a question-set explanation."
- G `current` vs `stored`:
  - **Supported** → "…replacing the stored answers with today's flagships' answers improved revisions… Model
    generation, elicitation prompt and age are not separated."
  - **Not supported** → "…did not win more questions than the stored answers on this run. This is a description, not
    a finding that they are no better."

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
5. **24 questions per sub-study.** F `new` vs `old` is underpowered for anything but a large effect (§4), and this
   study cannot show that re-asking makes no difference.
6. **The power figures come from a simulation model** (§4): question effects normal on the log-odds, independent
   instances, judge noise folded into the instance probabilities. Real data could differ. The error control does not
   depend on this model (§3). It assumes questions within a cell are independent.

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
- **Immutable references.** The repository is public, and each draft is a pushed commit on branch `freshness-001`.
  The registration commit fixes every file named here: the harness, its libraries, the power script and its output
  (`docs/freshness-001/oc-output.txt`), and the tests. That commit's message lists the sha256 of each.
- Transcripts go to `analysis/freshness-001/run/` and are pushed after each stage.
- `--freeze` and `--plan` make no calls.

## 9. Spend

- **Spending limit: $30 of reservations for everything:** preflight, probe, elicitation, consumers, judges and
  embeddings. It is a limit on what the harness will *start*, not a guarantee about what providers bill. Read below
  for exactly what it rests on.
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
- **What this does and does not guarantee (r4).**
  - The harness never starts a call whose worst-case reservation would take spent + in-flight past $30.
  - Actual spend stays within $30 only if every call is billed at most its reservation. That rests on three
    assumptions:
    1. at most one billed input token per byte of request plus 512;
    2. output billed at most at the request's cap, plus the allowance for xAI and DeepSeek reasoning;
    3. token charges only.
  - (1) and (3) follow from the tokenizers' design and from what is requested. They are not provider guarantees.
  - (2) is a documented, provider-enforced limit for Anthropic, OpenAI and Google. It is only an estimate for xAI and
    DeepSeek reasoning. In Utility v2, none of those two providers' 786 calls was billed above its own cap.
  - Each call's bill is checked against its reservation once it returns. A call billed above its reservation halts the
    run before any further call starts. That limits an overspend to the calls already in flight; it cannot prevent one.
    In-flight amount, a scenario estimate and not an enforced limit: at 4 concurrent calls per provider, about $2.10
    is reserved in flight. The estimate assumes 16,000-byte prompts, larger than any prompt in November. The harness
    does not cap prompt size, so a longer prompt would reserve more.
  - So $30 is not a hard guarantee. It is a reservation limit with every assumption stated and checked on every call.
    Any excess is reported.
  - The shared 30-day ledger reserves $30 before the first call and keeps a margin above it.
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
| Error control covering both superiority and bounded-advantage claims, both tiers; calibrate or replace the approximate bound | r3: the bounded-advantage claim became a test of H0 score ≥ Δ, calibrated by simulation (κ = 2.5), in one Holm family of ten (withdrawn in r4, below) |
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

**Round 3 (2026-12-03, on draft r3).** Both reviewers were asked to re-check r3 (`RECHECK-r3-gpt.md`,
`RECHECK-r3-gemini.md`).
- **Review 2 (`gemini-4-carbon`): ACCEPT**, no required changes. Its suggestion was moderate concurrency, so in-flight
  byte reservations cannot trip the limit early. §9 now states the in-flight amount: at 4 concurrent calls per
  provider, at most about $2.10, well inside the $5 between the probe gate ($25) and the limit.
- **Review 1 (`gpt-6.1-sol`): ACCEPT WITH REQUIRED CHANGES (4).** It found changes 2, 3 and 6 met, and 1, 4 and 5
  partly met. r4 responds:

| Round-3 required change | r4 |
|---|---|
| Establish error control for the bounded-advantage tests over their composite nulls, or replace them with a valid conservative procedure | §3: **withdrawn**. A valid conservative test could not reach a verdict with 24 questions, so no "no advantage" claim is made. Every confirmatory claim is an exact sign test under Holm, with error control from theory, not simulation |
| Correct the operating-characteristic bounds; evaluate the actual procedure | §4: the table is now power only. Multiplying by 8 gives **lower** bounds on the declaration rates, and is labelled so; the error rate comes from theory |
| A failed-instance procedure that covers every assignment and the multiplicity adjustment, or withhold the claims; define zero-data, one-question and zero-spread cases | §3: with sign tests only, the two extreme imputations provably bracket every assignment, including Holm (monotonicity argument), and a test checks random mixed assignments; degenerate cells defined (§3, §4 Refuted needs an untied question) |
| Reconcile the spending language with possible overspend; remove hard-guarantee claims not substantiated | §9: "$30 of reservations", not a guarantee; the three assumptions listed; no "hard" claim remains |

Its suggestion, immutable code references and reproducible simulation output, is met by §8: pushed commits on the public
branch, and `oc-output.txt`.

**Round 4 (2026-12-03, on draft r4, with the analysis code at commit `84f3d7a`).** Both reviewers were asked to
re-check r4 (`RECHECK-r4-gpt.md`, `RECHECK-r4-gemini.md`).
- **Review 2 (`gemini-4-carbon`): ACCEPT**, no required changes.
  - Its reply first works through a possible counterexample to the failed-instance argument, then retracts it. Its
    final assessment calls the argument sound.
  - It noted stale comments in the code, which are fixed in r5.
- **Review 1 (`gpt-6.1-sol`): ACCEPT WITH REQUIRED CHANGES (3).** It found changes 1, 3 and 4 met, and 2 partly met.
  r5 responds:

| Round-4 required change | r5 |
|---|---|
| State the sign-test nulls and validity assumptions; distinguish sign-probability superiority from a positive mean score | §3 "What the sign test tests": H0 θ_q ≤ ½ for every question, exact given conditional independence of untied outcomes, not a test of the mean score; the registered statements now say "judged better on significantly more questions" |
| Remove confirmatory status and absence-of-benefit implications from untested "Refuted" outcomes | §3 "Which verdicts are confirmatory", §4: renamed "Not supported (descriptive)", worded as a description, and no registry claim is marked refuted from this run |
| Evaluate the complete procedure, or relabel the simulation as Bonferroni rejection probabilities, a lower bound on Holm rejection only, with Monte Carlo uncertainty | §4 and `freshness-001-oc.mjs`: relabelled exactly so; each figure printed with its 95% half-width |

Its suggestions are adopted too:
- the descriptive bound now uses exact t quantiles (bisection on the t distribution), tested at df = 1, 2, 10 and 23;
- the in-flight figure in §9 is called a scenario estimate.

**Round 5 (2026-12-03, on draft r5, with the code at commit `0a00355`).** Both reviewers were asked to re-check r5
(`RECHECK-r5-gpt.md`, `RECHECK-r5-gemini.md`).
- **Review 2 (`gemini-4-carbon`): ACCEPT**, no required changes. It suggested removing one stale code comment, which
  is done in r6.
- **Review 1 (`gpt-6.1-sol`): ACCEPT WITH REQUIRED CHANGES (4).** It found change 2 met, and 1 and 3 partly met. It
  also found **a real bug in the harness**: the per-tier verdict summary was built before the incomplete-run rule, so
  an incomplete run could have shown "Supported" there while the cells correctly said "Not confirmatory". r6 responds:

| Round-5 required change | r6 |
|---|---|
| Sign-test validity: assume mutually independent full question outcomes, or require first-win probability ≤ ½ given the whole tie pattern | §3: H0 P(first_q) ≤ P(second_q) for every q, with mutually independent question outcomes, from which the conditional θ_q ≤ ½ and independence follow |
| State the lower bound between the underlying probabilities, not between a Monte Carlo estimate and Holm; fix the preregistration, script and output | §4, `freshness-001-oc.mjs`, `oc-output.txt`: reworded exactly so |
| Correct the simulation's marginal-score calibration or relabel it; regenerate | `freshness-001-oc.mjs` solves the baseline numerically so that the marginal score equals the label (labelling error printed: 0); output and §4 table regenerated |
| Build the summaries after the incomplete-run override; test that incomplete runs show no affirmative verdict | `analyse()` fixed; new test assertions fail on r5's code and pass on r6's |

Its suggestion is adopted too: §3 now states the t bound's distributional limits, and that the zero-spread convention
is not a confidence statement.

**Before registration:** a re-check of r6 by both reviewers.

## Deviations

(none: draft)


---

## Code reference (immutable)

Public repository `justjlee/omnarai-memory-engine`, branch `freshness-001`, commit `cbc7dca4c98a2a39979090128fefd4cdff4b0264`. Files at that commit:

- `docs/freshness-001-preregistration.md` sha256 `f028226c555b0cbc186130f703585d0079aa8e016c79135d846fcae12bbe0648`
- `scripts/lib/freshness-001-core.mjs` sha256 `c87251b922a18f97d68d7a971e7dc4ddee8a1d2b4ca1a2a5f3acd8dc8f9af0a7`
- `scripts/freshness-001-oc.mjs` sha256 `330a5df2a48b198c040742e02a6b963b10e6c7bc60c56e33ad5c149c2f915c6c`
- `docs/freshness-001/oc-output.txt` sha256 `0e4a1c53a833d23d20a6080a74470456191d50f4195c453d090edba83dd0c6dc`
- `scripts/test-freshness-001.mjs` sha256 `357d27547f818fd1d57a1e0d9304206f56de8a27f38a8c6d459b59b49ca46306`
- `scripts/lib/freshness-001-run.mjs` sha256 `8b9bcd38c2198ec1b10d3460de33120e36c03824dcba3bca9d71545ba34cb387`
- `scripts/freshness-001.mjs` sha256 `c45f4b45f42716e1bd7a86f20b23dd647e8b307a46c156cb7f84157355d6db61`

Test status at that commit: 45 of 45 pass (25 for this study, 20 for Utility v2, whose instrument it reuses).

### `scripts/lib/freshness-001-core.mjs` at that commit (verbatim; it imports Utility v2's sign test and Holm)

```js
// FRESHNESS 001 — the pure core: when, who, or which questions?
// Registration: docs/freshness-001-preregistration.md (DRAFT until its own commit). Harness: scripts/freshness-001.mjs.
// Open Work problem OMN-WORK-1795552344199-f00030cc.
//
// This study REUSES Utility v2's instrument unchanged: panel, judge order, request settings, prompts, reply parsing,
// worst-case reservation and the sign test/Holm (./utility-v2-core.mjs). What is new here, and pinned by
// scripts/test-freshness-001.mjs: the two sub-studies and their four arms, the four judged comparisons, the seed,
// the margins, and the registered verdict rules (registration §4). DO NOT tune anything here after the registration
// commit; append a dated entry to the registration's Deviations section instead.
import { createHash } from "node:crypto";
import * as v2 from "./utility-v2-core.mjs";

export const STUDY = "freshness-001";
export const SEED = "omnarai-freshness-001/2026-12-13";   // drives every X/Y order
export const CEILING_USD = 30;                             // no call starts whose worst-case reservation could take the study past this
export const N_QUESTIONS = v2.N_QUESTIONS;                 // 24 per sub-study, v2's frozen lists, no new draw
export const ALPHA = v2.ALPHA;
export const AGREEMENT_GATE = v2.AGREEMENT_GATE;
export const DELTA = 0.10;                                 // a DESCRIPTIVE reference only (r4): half of Utility v2 B-flagship's
                                                           // instance effect, (72−48)/120 = 0.20. No verdict uses it.
export const BOUND_LEVEL = 0.95;                           // the reported (descriptive) one-sided upper bound on the score
// r4 (round-3 re-check, GPT-6.1 Sol, 2026-12-03): r3's confirmatory "no meaningful re-elicitation advantage" claim is
// WITHDRAWN. Its error control rested on calibration over a finite simulation grid, which does not establish a valid
// p-value over the whole composite null; a provably valid test (e.g. Hoeffding) cannot reach a verdict with 24
// questions. Every confirmatory claim is now an exact sign test, in one Holm family of eight.
export const FAMILY_SIZE = 8;
export const PROBE_GO_USD = 25;                            // the probe says GO only if the projected total is ≤ $25, so a
                                                           // halt (and an incomplete, non-confirmatory run) stays unlikely
export const STUDY_DAY = "2026-12-13";                     // earliest day the run may start (UTC); the old answers are 2026-11-13
export const OLD_ANSWERS_DATE = "2026-11-13";

// Unchanged from Utility v2 (re-exported so the harness has one import and the tests can pin the identity).
export const { CONSUMERS, JUDGE_ORDER, B_PEERS, LOW, CAPS, ANSWER_SYS, REVISE_SYS, JUDGE_SYS, MEMBER_SYSTEM,
  placeboUser, treatmentUser, judgeUser, buildRequest, parseReply, reasoningAllowance, judgesFor, peersForA, peersForB,
  parseVerdict, instanceVerdict, pairwiseAgreement, signTestUpper, binomTwoSided, holm, HaltError, seededUnit, seededShuffle } = v2;

// ── sub-studies, arms, comparisons (registration §2) ─────────────────────────────
// F (archive vs re-elicitation): v2's 24 PhilPapers questions. `old` = the 13 Nov elicited answers, byte-for-byte;
//           `new` = the same five NOMINAL model ids asked the same way on the study day. The estimand is answer-set
//           replacement under nominally matched conditions: resampling, silent provider updates and time are not
//           separated (design review, GPT-6.1 Sol, 2026-12-02, required change 1).
// G (stored vs current package): v2's 24 Atlas questions. `stored` = the stored standing-voice answers (v2 sub-study A);
//           `current` = today's five flagships asked the Atlas questions with MEMBER_SYSTEM on the study day.
export const SUBSTUDIES = {
  F: { questions: "B", treatments: ["old", "new"] },
  G: { questions: "A", treatments: ["stored", "current"] },
};
// Each comparison: [first arm, second arm]. The one-sided test asks whether the FIRST arm's revisions win.
// All four are confirmatory. The eight (comparison, tier) cells share ONE Holm family of eight exact sign tests
// (required change 7; r3's two extra bounded-advantage tests were withdrawn in r4).
// G:current_vs_stored replaces the draft's stored-vs-placebo replication: the direct, blinded package comparison
// (required change 4); stored-vs-placebo was already measured on 2026-11-13.
export const COMPARISONS = [
  { id: "F:old_vs_placebo",     substudy: "F", first: "old",     second: "placebo" },
  { id: "F:new_vs_old",         substudy: "F", first: "new",     second: "old" },
  { id: "G:current_vs_placebo", substudy: "G", first: "current", second: "placebo" },
  { id: "G:current_vs_stored",  substudy: "G", first: "current", second: "stored" },
];
export const FAMILY = COMPARISONS.flatMap((c) => ["flagship", "small"].map((t) => `${c.id}|${t}`));

// X/Y order per judged instance: v2's rule with this study's seed and the comparison id in place of the sub-study.
export const firstIsX = (comparisonId, qid, modelId) => seededUnit(SEED, "xy", comparisonId, qid, modelId) < 0.5;

// ── prices: v2's table, Gemini 4 at its December price (v2 encodes the 2026-12-01 change), plus any price
// re-read on the study day and entered in Deviations (PRICE_OVERRIDES, USD per 1M tokens [input, output]).
export const PRICE_OVERRIDES = {};
export function priceOf(modelId, isoDate = STUDY_DAY) {
  if (PRICE_OVERRIDES[modelId]) return PRICE_OVERRIDES[modelId];
  return v2.priceOf(modelId, isoDate);
}
export const costUsd = (modelId, inTok, outTok, isoDate) => {
  const [pi, po] = priceOf(modelId, isoDate);
  return ((Number(inTok) || 0) * pi + (Number(outTok) || 0) * po) / 1e6;
};
// Worst case for one HTTP attempt (r3, replacing v2's 3-characters-per-token estimate):
// - input: the UTF-8 BYTE length of the whole JSON request body, plus INPUT_OVERHEAD_TOKENS. Every tokenizer these
//   providers use (byte-level BPE; SentencePiece with byte fallback) spends at least one byte of text per token, and
//   the JSON body contains every byte of the prompt text (escaping only adds bytes), so this bounds the prompt;
//   the overhead covers role and template tokens;
// - output: the request's own cap, plus v2's reasoning allowance where a provider does not document that reasoning is
//   counted inside the cap (xAI; DeepSeek with thinking on). For Anthropic, OpenAI and Google the cap is documented to
//   include reasoning. For xAI and DeepSeek the allowance is an ESTIMATE, not a provider-enforced limit (registration §9);
//   in Utility v2 none of their 786 calls was billed above its own cap.
// No tools, search, images, files or caching are requested, so token charges are the only charges.
export const INPUT_OVERHEAD_TOKENS = 512;
export const inputTokenBound = (body) => Buffer.byteLength(JSON.stringify(body), "utf8") + INPUT_OVERHEAD_TOKENS;
export function worstCaseUsd(member, request, isoDate) {
  const b = request.body;
  const cap = b.max_tokens ?? b.max_completion_tokens ?? b.generationConfig?.maxOutputTokens ?? 4096;
  return costUsd(member.model_id, inputTokenBound(b), cap + reasoningAllowance(member.provider, b), isoDate);
}
// v2's SpendGuard, billing at this study's prices. r3: a call billed above its own reservation halts the run at once
// (no further call starts) and is recorded in `overruns`, so the ceiling's one assumption is checked on every call.
export class SpendGuard extends v2.SpendGuard {
  constructor(opts = {}) { super({ ceilingUsd: CEILING_USD, ...opts }); this.overruns = structuredClone(opts.overruns || []); }
  settle(reserved, modelId, usage, { outcome = "ok" } = {}) {
    this.reservedUsd = Math.max(0, this.reservedUsd - reserved);
    let usd;
    if (outcome === "http_error") usd = 0;
    else if (outcome === "unknown" || !usage) { usd = reserved; if (outcome !== "unknown") this.noUsage++; }
    else usd = costUsd(modelId, usage.in, usage.out, this.isoDate);
    const m = (this.byModel[modelId] ||= { calls: 0, in: 0, out: 0, usd: 0 });
    m.calls++; m.in += usage?.in || 0; m.out += usage?.out || 0; m.usd += usd;
    this.calls++;
    this.spentUsd += usd;
    if (usd > reserved + 1e-12) { this.overruns.push({ model_id: modelId, reserved_usd: +reserved.toFixed(6), billed_usd: +usd.toFixed(6), usage }); this.halted = true; }
    return usd;
  }
  snapshot() { return { ...super.snapshot(), overruns: this.overruns }; }
}

// ── the old answers (13 Nov), frozen with a hash per answer ───────────────────────
export const sha256 = (s) => createHash("sha256").update(s).digest("hex");
// rows: v2's elicitation-B.jsonl rows → { qid: { model_id: {label, text, sha256, truncated} } }
export function freezeOldAnswers(rows) {
  const out = {};
  for (const r of rows) {
    if (r.absent || !r.text) continue;
    (out[r.qid] ||= {})[r.model_id] = { label: r.label, lab: r.lab, text: r.text, sha256: sha256(r.text), truncated: Boolean(r.truncated), resolved: r.attempts?.at(-1)?.resolved ?? null, date: r.date };
  }
  return out;
}
export function checkFrozen(frozen) {
  const bad = [];
  for (const [qid, byModel] of Object.entries(frozen)) for (const [m, a] of Object.entries(byModel)) if (sha256(a.text) !== a.sha256) bad.push(`${qid} ${m}`);
  return bad;
}
// The old answers shown to a consumer: v2's peersForB rule over the frozen map.
export const peersOld = (frozenForQ, consumerLab) => peersForB(frozenForQ || {}, consumerLab);

// ── model identity (registration §2, "Model identity check") ─────────────────────
// expected: { model_id: resolved id recorded on 13 Nov }. Recorded and reported. It does not change F's estimand, which
// is answer-set replacement under the same NOMINAL ids either way (required change 1): a same id is not evidence of
// unchanged weights or serving.
export function identityCheck(preflightRows, expected) {
  const peers = B_PEERS.map((p) => {
    const row = preflightRows.find((r) => r.model_id === p.model_id && r.role.startsWith("peer"));
    const resolved = row?.resolved ?? null;
    const was = expected[p.model_id] ?? null;
    return { model_id: p.model_id, resolved_then: was, resolved_now: resolved, same: Boolean(resolved && was && resolved === was) };
  });
  return { peers, all_same: peers.every((p) => p.same), consequence: peers.every((p) => p.same) ? null : "At least one peer id resolves differently from 13 Nov: reported beside F's results." };
}

// ── analysis (registration §3–§4) ─────────────────────────────────────────────
// Rules inherited from Utility v2 and reproduced in the registration §3 (required change 6):
// - instance verdict: the majority of the parsed judges' `overall` votes; first and second level at the top → tie;
//   an instance needs ≥ 2 parsed judges or it is failed (failed instances are counted, never replaced);
// - question outcome within a tier: (consumers where first won) − (consumers where second won); >0 first, <0 second, 0 tied;
// - agreement: mean over judged instances of the pairwise agreement among parsed judges on `overall`.
// New here: the instance score (+1 first wins, −1 second wins, 0 tie), averaged within each question, then across
// questions; and its one-sided upper bound (t on the per-question means, df = questions − 1).
// Student t CDF (regularized incomplete beta, Lentz continued fraction) and its 0.95 quantile by bisection (r5: exact
// to 1e-10 for every df ≥ 1, replacing r2–r4's Cornish–Fisher expansion, which was poor below df = 5).
function lgamma(x) {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1; let a = c[0]; const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
function betacf(a, b, x) {
  const TINY = 1e-300; let c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < TINY) d = TINY; d = 1 / d; let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY; c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d; h *= d * c;
    aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY; c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY; d = 1 / d;
    const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break;
  }
  return h;
}
function ibeta(x, a, b) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
}
export function tCdf(t, df) {
  const tail = 0.5 * ibeta(df / (df + t * t), df / 2, 0.5);
  return t > 0 ? 1 - tail : tail;
}
export function tQuantile95(df) {
  let lo = 0, hi = 1000;
  for (let i = 0; i < 200 && hi - lo > 1e-12; i++) { const mid = (lo + hi) / 2; if (tCdf(mid, df) < 0.95) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
export function cellStats(instances, comparison, tier) {
  const inCell = instances.filter((x) => x.comparison === comparison && x.tier === tier);
  const ok = inCell.filter((x) => x.status === "ok");
  const byQ = {};
  for (const x of ok) { const q = (byQ[x.qid] ||= { a: 0, b: 0, t: 0 }); if (x.verdict === "first") q.a++; else if (x.verdict === "second") q.b++; else q.t++; }
  let firstQs = 0, secondQs = 0, tiedQs = 0;
  for (const q of Object.values(byQ)) { const d = q.a - q.b; if (d > 0) firstQs++; else if (d < 0) secondQs++; else tiedQs++; }
  const qScores = Object.values(byQ).map((q) => (q.a - q.b) / (q.a + q.b + q.t));
  const n = qScores.length;
  const score = n ? qScores.reduce((s, x) => s + x, 0) / n : null;
  const sd = n > 1 ? Math.sqrt(qScores.reduce((s, x) => s + (x - score) ** 2, 0) / (n - 1)) : null;
  // Descriptive only. One question with data: no bound (null). Zero spread: the bound equals the score.
  const upper = n > 1 ? score + tQuantile95(n - 1) * sd / Math.sqrt(n) : null;
  const agr = ok.map((x) => pairwiseAgreement(x.overalls || [])).filter((a) => a != null);
  const tally = (k) => ok.reduce((m, x) => { for (const v of x.votes || []) if (v[k]) m[v[k]] = (m[v[k]] || 0) + 1; return m; }, {});
  return {
    cell: `${comparison}|${tier}`, comparison, tier, instances: inCell.length, failed: inCell.length - ok.length,
    questions_with_data: n, firstQs, secondQs, tiedQs,
    instance_verdicts: { first: ok.filter((x) => x.verdict === "first").length, second: ok.filter((x) => x.verdict === "second").length, tie: ok.filter((x) => x.verdict === "tie").length },
    score, score_upper_95: upper,
    p_one_sided: signTestUpper(firstQs, firstQs + secondQs),
    agreement: agr.length ? agr.reduce((s, a) => s + a, 0) / agr.length : null,
    judge_votes: { overall: tally("overall"), surfaces_new: tally("surfaces_new"), calibration: tally("calibration") },
  };
}
// v2's cell rule on the Holm-adjusted p.
// r5 (round-4 re-check): v2's "Refuted" (first questions ≤ second questions) has no test behind it, so it is renamed
// NOT_SUPPORTED and is DESCRIPTIVE: it records that the first arm did not win more questions on this run, and implies
// no absence of benefit. Only "Supported" (and F's "Re-elicited answers better") is a confirmatory claim.
// r4: it needs at least one untied question (with none, 0 ≤ 0 would otherwise match). A cell with no non-failed
// instance has no agreement value and reads Indeterminate.
export const NOT_SUPPORTED = "Not supported (descriptive)";
export function v2Verdict({ firstQs, secondQs, p, agreement }) {
  if (agreement == null || agreement < AGREEMENT_GATE) return "Indeterminate";
  if (p < ALPHA) return "Supported";
  if (firstQs <= secondQs && firstQs + secondQs > 0) return NOT_SUPPORTED;
  return "Inconclusive";
}
// F:new_vs_old gets its own wording and is reported whatever the replication shows (required change 3). Its only
// confirmatory verdict is superiority (r4 withdrew the bounded "no meaningful advantage" verdict).
// Rows are read top to bottom; the first that matches wins (r3, Gemini's suggestion).
export function reElicitationVerdict(c) {
  if (c.agreement == null || c.agreement < AGREEMENT_GATE) return "Indeterminate";
  if (c.p_holm < ALPHA) return "Re-elicited answers better";
  return "Inconclusive";
}
// The registered statements (required change 5): each says only what its own comparison can show.
export function statements(cells, tier) {
  const g = (id) => cells.find((c) => c.cell === `${id}|${tier}`);
  const out = [];
  const oldP = g("F:old_vs_placebo"), nvo = g("F:new_vs_old"), curP = g("G:current_vs_placebo"), cvs = g("G:current_vs_stored");
  // r5: "Supported" means the exact sign test (Holm) found revisions with the first arm judged better on more questions
  // than chance allows: a claim about which arm wins a question, not about the mean net judged-win score.
  if (oldP.verdict === "Supported") out.push("Archived answers, 30 days old, still improved revisions over re-examination alone: revisions after reading them were judged better on significantly more questions (exact sign test, Holm). Same-day elicitation was not needed for the benefit (PhilPapers questions, these consumers).");
  else if (oldP.verdict === NOT_SUPPORTED) out.push("Archived answers, 30 days old, did not win more questions than re-examination alone on this run. This is a description, not a finding that they do not help.");
  else out.push(`Whether the archived answers still help is not settled by this run (${oldP.verdict}).`);
  if (nvo.verdict === "Re-elicited answers better") out.push("Answers re-elicited from the same nominal models improved revisions more than the archived set: revisions after reading them were judged better on significantly more questions (exact sign test, Holm). Resampling, silent provider updates and elapsed time are not separated.");
  else out.push(`Re-eliciting versus the archived answers: ${nvo.verdict}; no claim either way. Net judged-win score ${nvo.score == null ? "n/a" : nvo.score.toFixed(3)} (one-sided 95% upper bound ${nvo.score_upper_95 == null ? "n/a" : nvo.score_upper_95.toFixed(3)}; descriptive only, not a test).`);
  if (curP.verdict === "Supported") out.push("On the Atlas questions, today's flagships' answers improved revisions over re-examination alone (judged better on significantly more questions; exact sign test, Holm): the Atlas question set does not by itself prevent peer answers from helping.");
  else if (curP.verdict === NOT_SUPPORTED) out.push("On the Atlas questions, today's flagships' answers did not win more questions than re-examination alone on this run. This is a description, not a finding that they do not help, and it does not establish a question-set explanation.");
  else out.push(`Today's answers on the Atlas questions versus re-examination alone: ${curP.verdict}.`);
  if (cvs.verdict === "Supported") out.push("On the Atlas questions, replacing the stored answers with today's flagships' answers improved revisions (judged better on significantly more questions; exact sign test, Holm). Model generation, elicitation prompt and age are not separated.");
  else if (cvs.verdict === NOT_SUPPORTED) out.push("On the Atlas questions, today's flagships' answers did not win more questions than the stored answers on this run. This is a description, not a finding that they are no better.");
  else out.push(`Today's answers versus the stored answers on the Atlas questions: ${cvs.verdict}.`);
  return out;
}

// One pass of the registered rules over a set of instances: eight exact sign tests, one Holm family, then each
// cell's verdict.
export function verdictCells(instances) {
  const cells = [];
  for (const c of COMPARISONS) for (const tier of ["flagship", "small"]) cells.push(cellStats(instances, c.id, tier));
  const adj = holm(cells.map((c) => c.p_one_sided));
  cells.forEach((c, i) => { c.p_holm = adj[i]; });
  for (const c of cells) c.verdict = c.comparison === "F:new_vs_old" ? reElicitationVerdict(c) : v2Verdict({ firstQs: c.firstQs, secondQs: c.secondQs, p: c.p_holm, agreement: c.agreement });
  return cells;
}
// Failed instances (r3, proof r4): an instance with fewer than two parsed judges, or whose consumer arm failed after
// its retries, contributes nothing to question outcomes, scores or agreement as observed. Every verdict is recomputed
// with ALL failed instances imputed as wins for the first arm, then all as wins for the second (imputed instances add
// no agreement data). A verdict is confirmatory only if it is the same in both; otherwise the cell reads
// "Not confirmatory (failed instances could change it)".
// Why two extremes cover EVERY assignment (registration §3): a question's outcome is the sign of (first wins − second
// wins), monotone in each failed instance's value (second < tie < first); excluding an instance equals imputing a tie.
// The one-sided exact sign-test p falls as any question moves second → tied → first; Holm-adjusted p-values are
// non-decreasing in every raw p; agreement uses observed judges only. So under any assignment, each cell's Holm p and
// (first − second) lie between their values at the two extremes, and each verdict rule is a threshold on them.
// scripts/test-freshness-001.mjs checks this against random mixed assignments.
export const imputeFailed = (instances, side) => instances.map((x) => (x.status === "ok" ? x : { ...x, status: "ok", verdict: side, overalls: [], votes: [], imputed: true }));
export function analyse(instances, { identity = null, complete = true } = {}) {
  const cells = verdictCells(instances);
  const asFirst = verdictCells(imputeFailed(instances, "first")), asSecond = verdictCells(imputeFailed(instances, "second"));
  cells.forEach((c, i) => {
    c.verdict_if_failed_first = asFirst[i].verdict; c.verdict_if_failed_second = asSecond[i].verdict;
    if (asFirst[i].verdict !== c.verdict || asSecond[i].verdict !== c.verdict) { c.verdict_observed = c.verdict; c.verdict = "Not confirmatory (failed instances could change it)"; }
  });
  // Budget exhaustion (required change 7): an incomplete run gets no confirmatory verdict; everything is reported descriptively.
  if (!complete) for (const c of cells) { c.verdict_if_complete = c.verdict; c.verdict = "Not confirmatory (incomplete run)"; }
  // r6 (round-5 re-check): every summary is built AFTER all gates (failed instances, completeness), never before.
  const tiers = Object.fromEntries(["flagship", "small"].map((t) => [t, Object.fromEntries(COMPARISONS.map((c) => [c.id, cells.find((x) => x.cell === `${c.id}|${t}`).verdict]))]));
  const instrumentSuspect = cells.find((c) => c.cell === "F:old_vs_placebo|small").verdict !== "Supported";
  const perConsumer = [];
  for (const c of COMPARISONS) for (const m of CONSUMERS) {
    const xs = instances.filter((x) => x.comparison === c.id && x.model_id === m.model_id);
    const ok = xs.filter((x) => x.status === "ok");
    const a = ok.filter((x) => x.verdict === "first").length, b = ok.filter((x) => x.verdict === "second").length;
    perConsumer.push({ comparison: c.id, model_id: m.model_id, tier: m.tier, instances: xs.length, failed: xs.length - ok.length, first: a, second: b, tie: ok.length - a - b, p_two_sided_uncorrected: binomTwoSided(Math.max(a, b), a + b) });
  }
  return {
    cells, tiers, complete,
    statements: complete ? { flagship: statements(cells, "flagship"), small: statements(cells, "small") } : null,
    identity, f_wording: "answer-set replacement under nominally matched conditions (same model ids; resampling, silent updates and time not separated)",
    instrument_check: { positive_control: "F:old_vs_placebo|small", verdict: cells.find((c) => c.cell === "F:old_vs_placebo|small").verdict, suspect: instrumentSuspect, consequence: instrumentSuspect ? "Every estimate is still reported, but no registry claim is changed from this run." : null },
    per_consumer_exploratory: perConsumer,
    claude_harm_check: perConsumer.filter((r) => r.model_id === "claude-opus-5-5"),
  };
}

```

### `scripts/freshness-001-oc.mjs` at that commit (verbatim)

```js
// FRESHNESS 001 — how often the F:new_vs_old sign test would reject at p × 8 < 0.05, by simulation ($0, no calls).
// A POWER description only (r4; labels r5). Error control does not come from this simulation: every confirmatory claim is an
// exact one-sided sign test, and Holm controls the familywise error of the eight at 0.05 whatever the dependence
// between cells (registration §3). r3's simulation-calibrated "no meaningful advantage" test was withdrawn in r4.
//
//   node scripts/freshness-001-oc.mjs [--runs 20000] [--json]
//
// Model: for each of 24 questions a latent question effect u_q ~ Normal(0, tau) on the log-odds that the first arm
// wins a decided instance; each consumer's instance is a tie with probability `tie`, otherwise first wins with
// probability logistic(base + u_q). r6: `base` is solved numerically so that the MARGINAL expected instance score,
// (1 − tie) · (2 · E[logistic(base + tau·Z)] − 1), equals the labelled score `s` for every tau (r2–r5 set it only for
// tau = 0, so their tau > 0 rows were mislabelled). Judges are not simulated: each instance verdict is drawn directly,
// so judge noise is folded into these probabilities.
// What this estimates (r5; wording r6): the probability that this one cell's Bonferroni-adjusted sign test rejects
// (p × 8 < 0.05), under this model. Holm is never stricter than Bonferroni, so the TRUE Bonferroni rejection
// probability is a lower bound on the cell's true Holm rejection probability under the same model. The printed
// figures are Monte Carlo ESTIMATES of the Bonferroni probability, each with its 95% simulation half-width; an estimate
// is not itself a bound. Nothing here bounds the full "Re-elicited answers better" verdict, which also needs the
// agreement gate, the failed-instance check and a complete run (registration §3–§4).
import { cellStats, CONSUMERS, N_QUESTIONS, FAMILY_SIZE } from "./lib/freshness-001-core.mjs";

const argv = process.argv.slice(2);
const RUNS = Number(argv[argv.indexOf("--runs") + 1]) || 20000;
let seed = 20261213;
const rand = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed >>> 0) / 4294967296); };
const randn = () => { const u = rand() || 1e-12, v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const logistic = (x) => 1 / (1 + Math.exp(-x));
// E[logistic(base + tau·Z)], Z ~ Normal(0, 1), by the trapezoid rule on [−10, 10] (error far below 1e-9 here).
function meanLogistic(base, tau) {
  if (tau === 0) return logistic(base);
  const N = 4000, a = -10, h = 20 / N; let sum = 0;
  for (let i = 0; i <= N; i++) { const z = a + i * h, w = (i === 0 || i === N ? 0.5 : 1) * Math.exp(-z * z / 2); sum += w * logistic(base + tau * z); }
  return sum * h / Math.sqrt(2 * Math.PI);
}
// Solve for base so that (1 − tie)(2 · E[logistic(base + tau·Z)] − 1) = s.
export function solveBase(s, tau, tie) {
  const target = (1 + s / (1 - tie)) / 2;
  let lo = -20, hi = 20;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (meanLogistic(mid, tau) < target) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
const marginalScore = (base, tau, tie) => (1 - tie) * (2 * meanLogistic(base, tau) - 1);

function simulate({ s, tau, tie, tier }) {
  const models = CONSUMERS.filter((c) => c.tier === tier);
  const base = solveBase(s, tau, tie);                       // marginal E[score] = s (r6)
  let better = 0;
  for (let r = 0; r < RUNS; r++) {
    const inst = [];
    for (let q = 0; q < N_QUESTIONS; q++) {
      const pq = logistic(base + tau * randn());
      for (const m of models) {
        const v = rand() < tie ? "tie" : rand() < pq ? "first" : "second";
        inst.push({ comparison: "F:new_vs_old", qid: `Q${q}`, model_id: m.model_id, tier, status: "ok", verdict: v, overalls: [v, v, v] });
      }
    }
    const c = cellStats(inst, "F:new_vs_old", tier);
    c.p_holm = Math.min(1, FAMILY_SIZE * c.p_one_sided);
    if (c.p_holm < 0.05) better++;
  }
  return +(better / RUNS).toFixed(3);
}

const rows = [];
const half = (p) => 1.96 * Math.sqrt(p * (1 - p) / RUNS);
for (const tier of ["flagship", "small"]) for (const tau of [0, 0.5, 1.0]) for (const s of [0, 0.10, 0.20, 0.40]) { const p = simulate({ s, tau, tie: 0.02, tier }); rows.push({ tier, tau, tie: 0.02, true_score: s, marginal_score_check: +marginalScore(solveBase(s, tau, 0.02), tau, 0.02).toFixed(6), reject: p, mc_half_width_95: +half(p).toFixed(4) }); }
const worstLabel = Math.max(...rows.map((r) => Math.abs(r.marginal_score_check - r.true_score)));
console.log(`F:new_vs_old: Monte Carlo ESTIMATES of P(sign-test p × ${FAMILY_SIZE} < 0.05), ${RUNS} simulated runs per row (± 95% simulation half-width), instance tie rate 0.02 (Utility v2: 1 tie in 359 B-flagship votes). "s" is the marginal expected instance score (largest labelling error ${worstLabel.toExponential(1)}). The true Bonferroni probability is a lower bound on the cell's Holm rejection probability under this model; these estimates are not bounds, and nothing here bounds the full verdict.`);
console.log("tier      tau | s=0.00          s=0.10          s=0.20          s=0.40");
for (const tier of ["flagship", "small"]) for (const tau of [0, 0.5, 1.0]) console.log(`${tier.padEnd(9)} ${tau.toFixed(1)} | ${rows.filter((r) => r.tier === tier && r.tau === tau).map((r) => `${r.reject.toFixed(3)} ±${r.mc_half_width_95.toFixed(3)}`.padEnd(14)).join("  ")}`);
if (argv.includes("--json")) console.log(JSON.stringify(rows));

```

### `docs/freshness-001/oc-output.txt` (verbatim)

```
F:new_vs_old: Monte Carlo ESTIMATES of P(sign-test p × 8 < 0.05), 20000 simulated runs per row (± 95% simulation half-width), instance tie rate 0.02 (Utility v2: 1 tie in 359 B-flagship votes). "s" is the marginal expected instance score (largest labelling error 0.0e+0). The true Bonferroni probability is a lower bound on the cell's Holm rejection probability under this model; these estimates are not bounds, and nothing here bounds the full verdict.
tier      tau | s=0.00          s=0.10          s=0.20          s=0.40
flagship  0.0 | 0.004 ±0.001    0.039 ±0.003    0.200 ±0.005    0.844 ±0.005  
flagship  0.5 | 0.003 ±0.001    0.034 ±0.003    0.156 ±0.005    0.752 ±0.006  
flagship  1.0 | 0.003 ±0.001    0.026 ±0.002    0.106 ±0.004    0.593 ±0.007  
small     0.0 | 0.003 ±0.001    0.026 ±0.002    0.151 ±0.005    0.794 ±0.006  
small     0.5 | 0.003 ±0.001    0.023 ±0.002    0.131 ±0.005    0.723 ±0.006  
small     1.0 | 0.003 ±0.001    0.023 ±0.002    0.097 ±0.004    0.601 ±0.007  

```

### Two tests (verbatim excerpts of `scripts/test-freshness-001.mjs`)

```js
test("an incomplete run gets no confirmatory verdict, and keeps every estimate", () => {
  const r = core.analyse(synth(full()), { complete: false });
  assert.equal(r.statements, null);
  for (const c of r.cells) { assert.equal(c.verdict, "Not confirmatory (incomplete run)"); assert.ok(c.verdict_if_complete); assert.ok(c.score != null); }
  // r6 (round-5 re-check found the summary was built before this gate): no summary may carry an affirmative verdict.
  const affirmative = /^(Supported|Re-elicited answers better)$/;
  for (const t of ["flagship", "small"]) for (const v of Object.values(r.tiers[t])) assert.equal(v, "Not confirmatory (incomplete run)");
  assert.ok(!JSON.stringify({ tiers: r.tiers, statements: r.statements }).match(/"(Supported|Re-elicited answers better)"/));
  assert.equal(r.instrument_check.suspect, true, "an incomplete run cannot pass the instrument check");
  // …while the same data, complete, does carry them (so the test can fail).
  const rc = core.analyse(synth(full()));
  assert.ok(Object.values(rc.tiers.flagship).some((v) => affirmative.test(v)));
});

test("the two extreme imputations cover EVERY assignment of failed instances (random mixed assignments)", () => {
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let checked = 0, confirmed = 0;
  for (let trial = 0; trial < 60; trial++) {
    // Random cells near the decision boundaries, then fail a random 2–25% of instances.
    const spec = {};
    for (const k of core.FAMILY) { const f = Math.floor(rnd() * 20), sec = Math.floor(rnd() * (24 - f)); spec[k] = { firstQs: f, secondQs: Math.min(sec, 24 - f) }; }
    const base = synth(spec);
    const rate = 0.02 + rnd() * 0.23;
    const inst = base.map((x) => (rnd() < rate ? { comparison: x.comparison, qid: x.qid, model_id: x.model_id, tier: x.tier, status: "failed", failed_arm: "judging" } : x));
    const r = core.analyse(inst);
    for (let a = 0; a < 15; a++) {
      const assigned = inst.map((x) => (x.status === "ok" ? x : { ...x, status: "ok", verdict: ["first", "second", "tie"][Math.floor(rnd() * 3)], overalls: [], votes: [] }));
      const cells = core.verdictCells(assigned);
      r.cells.forEach((c, i) => {
        checked++;
        if (c.verdict.startsWith("Not confirmatory")) return;
        confirmed++;
        assert.equal(cells[i].verdict, c.verdict, `trial ${trial}: ${c.cell} would read ${cells[i].verdict} under a mixed assignment`);
      });
    }
  }
  assert.ok(confirmed > 1000, `${confirmed} of ${checked} confirmatory verdicts checked`);
});
```


---

## Your answer

Say whether each change listed at the top is sound, in one or two sentences each. Then name any new problem r6 introduced. End with exactly this block, filled in:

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
