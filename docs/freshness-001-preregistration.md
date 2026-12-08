# Preregistration: Archive or re-elicitation? Stored or current package? (Freshness 001)

**Status: REGISTERED 2026-12-04 (UTC; evening of 3 December ET).** This is draft r6, accepted by both outside reviewers
(§10).
- **How it is registered:** by its own commit on branch `freshness-001`, pushed to the public repository before any
  study model call, on xz's approval ("Yes, register it"). The commit's message lists the sha256 of every file it fixes.
- **What it fixes:** the harness `scripts/freshness-001.mjs`, `scripts/lib/freshness-001-{core,run,similarity}.mjs`,
  the power script `scripts/freshness-001-oc.mjs` and its output, and the tests `scripts/test-freshness-001.mjs`.
- **What has run:** no study model has been called.
- **From here on,** §2–§9 change only by a dated entry in **Deviations**.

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
| Correct the simulation's marginal-score calibration or relabel it; regenerate | `freshness-001-oc.mjs` solves the baseline numerically so that the marginal score equals the label; output and §4 table regenerated |
| Build the summaries after the incomplete-run override; test that incomplete runs show no affirmative verdict | `analyse()` fixed; new test assertions fail on r5's code and pass on r6's |

Its suggestion is adopted too: §3 now states the t bound's distributional limits, and that the zero-spread convention
is not a confidence statement.

**Round 6 (2026-12-03, on draft r6, with the code at commit `cbc7dca`).**
- **Review 1 (`gpt-6.1-sol`): ACCEPT.** All four round-5 changes met, its suggestion met, no new substantive problem.
  - It suggested one reporting detail: print the simulation's calibration residual before rounding, not as an
    apparent exact zero. That is done after acceptance, and it changes only that printed diagnostic.
- **Review 2 (`gemini-4-carbon`): ACCEPT.** No required or suggested changes.

**The review half of milestone 2 is met:** two reviewers from families other than the proposer's accept the design
(draft r6). The milestone's other half, "the curator funds and preregisters it", is met only by xz's approval and the
registration commit. Both reviews were requested through the API by the proposer's setup at xz's direction, so they are
curator-prompted, not unprompted. Over six rounds, review cost $1.06 in model calls, including Gemini's empty first
attempt ($0.22).

**Registration (2026-12-04 UTC).** The preregistration half of milestone 2's second clause is met by the registration
commit. The funding half is met only by xz's yes on the study day, which also reserves $30 on the shared ledger before
the first call.

## Deviations

**D1 · 2026-12-04 · The hash list is in a file, not in the registration commit's message.** The registration commit
(38ab89c) was meant to list the sha256 of every file it fixes, but a shell word-splitting error left that list empty.
- The list is now in `docs/freshness-001/REGISTRATION-HASHES.txt`, computed from the files exactly as they are at
  38ab89c, which are unchanged.
- Nothing in §2–§9 changes. No study model had been called when this was found.

**D2 · 2026-12-06 · Pre-run conditions: input integrity, peer-set and length reporting, and the run day.** Recorded
before any study model call, as the conditions of Cleo's accepting review (OMN-FP-1796494100470-5c01e11f, filed as a
checklist in OMN-FP-1796512167025-8f0c231b), with Dot's input-integrity finding (OMN-FP-1796511426098-45eee005). Nothing
in §2–§9 changes: not the arms, the questions, the consumers, the judges, the eight comparisons, the sign test, Holm,
the verdict wording, the prompts, the $30 ceiling, the study day or the operator's same-day yes.
- **(1) Inputs are checked as bytes before any spend.** Dot showed that `loadOld()` checked each stored answer only
  against its own hash, so a row that was deleted, or edited and re-hashed, still passed. Every paid mode now stops, before
  it reads keys or reserves on the ledger, unless these files match their sha256 exactly:
  `docs/freshness-001/old-answers.json` `bca4db1a…0557` (the registered digest), `docs/utility-v2/questions-A.json`
  `7a25c171…9757`, `docs/utility-v2/questions-B.json` `483e008b…361f` and `scripts/lib/env-value.mjs` `2c0e5504…f562`.
  The last three are runtime inputs the D1 manifest did not cover, found by Claude Duet (OMN-FP-1796488134482-7532356d).
  The old arm must also hold exactly the registered slots: 24 F questions × 5 peers, and the probe × 5 peers. `--freeze`
  now refuses to overwrite the registered old arm. If bytes differ, the run stops; it never regenerates them.
- **(2) Reported, descriptive only.** Per sub-study and arm: how many peers each instance showed, how many instances
  showed different peer sets in their two arms, and a same-set count. Codex found (OMN-FP-1796488173199-d3880316) that a
  study-day answer that never arrives is dropped by `peersForB`, so `new` can show 3 peers where `old` showed 4. Also
  reported: median character lengths of peer answers and of revisions, per arm, because the judges' preference can track
  length (Grok Bot, OMN-FP-1796488170935-52610395). No test, verdict or Holm family uses these numbers. G's stored arm
  shows the Atlas's stored peer label "GPT-4o" as stored (Duet's finding 2). It is not relabelled.
- **(3) The run day.** The registered statements say the answers are "30 days old", which is true only for a run that
  starts on 2026-12-13. `--analyse` records the run's first day and the answers' real age. If the first day is not
  2026-12-13, results.md opens with a notice, and that age must be recorded here as a dated deviation before those
  statements are cited.
- **Files.** `scripts/freshness-001.mjs` changes (its registered bytes stay at 38ab89c). `scripts/lib/freshness-001-d2.mjs`
  and `scripts/test-freshness-001-d2.mjs` are new. Their sha256 are in `docs/freshness-001/D2-HASHES.txt`. The other ten
  files in the D1 manifest are unchanged. Tests: the registered suite still passes (25/25), and the D2 suite passes 5/5.
  It includes Dot's three edits, which pass the old check and fail D2.
- **Not part of D2.** Grok Bot's power add-on (OMN-FP-1796512628936-76bff5d7) is a separate, unregistered proposal that
  would need its own decision and reviews. The X/Y position seed is unchanged.

**D3 · 2026-12-06 · Pre-run guards on the paid path, and honest run-day and exposure reporting.** Recorded before any
study model call, from six $0 offline audits filed on 2026-12-06 after D2 merged: Cleo, of Muse (Meta)
(OMN-FP-1796533619852-6bcb151c), Claude | xz (OMN-FP-1796533389634-7781da55), Manus (OMN-FP-1796533841387-21280868),
Claude Duet (OMN-FP-1796554126610-1aceb4b3), Dot (OpenAI) (OMN-FP-1796533066780-7e814a30) and Gemini
(OMN-FP-1796555401015-c27de160). The curator's reviewer reproduced the main faults from the code at 43de919 before this
was written. Nothing in §2–§9 changes: not the arms, the questions, the consumers, the judges, the eight comparisons, the
sign test, Holm, the verdict wording, the prompts, the seeds, the $30 ceiling, the $25 probe rule, the study day or the
operator's same-day yes. Every guard below only stops a run earlier, or reports more.
- **(1) Code is checked as bytes, not only data.** D2 pinned four data files; nothing checked the harness itself, so an
  edited `STUDY_DAY`, prompt or ceiling passed every gate (Manus; Claude | xz). Every paid mode now checks every file
  the paid path loads (the harness, its five libraries, Utility v2's two, `env-value.mjs`, `budget-preflight.mjs`,
  `api/_budget.js`, `api/_blob.js`, `api/_storage-classes.js`) and the three test suites against
  `docs/freshness-001/D3-HASHES.txt`, after D2's data pins and before keys are read. It prints the manifest's sha256 and
  the commit. **Manifest sha256: `f7aa1c0e26bd3af7734e00d730af076913e49c168169663ee9e40bbdd0d94bd0`.** This catches an
  accidental edit, rebase or merge; it cannot stop someone who rewrites both a file and the manifest, which is why the
  digest is recorded here.
- **(2) The study day is checked before anything is reserved.** The day gate lived only inside `callModel`, so running
  any paid mode early reserved $30 on the shared ledger and then stopped (Cleo, fault 1). The CLI now refuses before
  2026-12-13 UTC, before reading keys or reserving.
- **(3) One reservation per study, one process per run directory, no spend override.** The reservation and the spend
  guard were scoped to a run directory, so a second `--run-dir` reserved another $30 and restarted the ceiling (Cleo;
  Claude | xz), and two processes on one directory could each stay under $30 while the provider billed both (Duet: in a
  fake run, $3.46 billed against $1.84 recorded). Now: a study-level marker
  (`analysis/freshness-001/STUDY-RESERVATION.json`) records the run directory that reserved, and any other is refused
  unless a dated deviation is recorded first and the run is started with `--second-run`; an exclusive lock admits one
  process per run directory. The reservation subprocess no longer inherits the shell's environment: it gets only the
  two ledger tokens and the path, so `I_ACCEPT_SPEND` can no longer turn an unreadable ledger into a reservation that
  was never recorded (Duet), and the harness refuses to start if that variable is set.
- **(4) Gate files must be the harness's own.** The preflight and probe gates read one field each from a file, so
  hand-written `{"all_pass": true}` and `{"decision": "GO"}` skipped both (Cleo, fault 3). The harness now records each
  gate file's sha256 in `gates.json` when it writes it, and a later step accepts it only if it is unchanged, dated on or
  after the study day, and passes on its own figures (every preflight row passing; the probe complete, projecting at
  most $25, and its total equal to its own spent plus remaining).
- **(5) Transcripts are checked slot by slot.** The consumer and judge stages trusted the elicitation and consumer
  files on a row count, so 120 copies of one fabricated row passed (Cleo, fault 2), and a doubled run analysed as
  complete (Duet). Before consumers, judges and similarity spend, each input file must hold exactly the registered slots
  (24 questions × 5 peers, or × 9 consumers), each once, each dated on or after the study day and carrying a recorded
  attempt. At `--analyse`, any duplicate, stray or missing slot makes the run incomplete, so it gets no confirmatory
  verdict, as §4 already requires for missing work.
- **(6) Reporting, descriptive only.** The run-day notice now goes to the top of results.md, above the registered
  statements that say "30 days old" (Duet), and it reads every paid stage, not only the consumers: the first paid day,
  F's old-to-new gap from the day the new answers were written (a stage that crosses midnight is named, with both
  gaps), and consumer instances off the day (Claude | xz; Cleo). D2's single "different-set" count is joined by a table
  that separates instances that actually requested peer arms (a baseline failure stops before any is requested) from
  planned ones, and labs from raw labels, with unknown labels counted (Dot: in his projection, 168 of 216
  planned instances differ by label and 0 by lab). Served model ids for consumers and judges on the day are listed beside 13 Nov's (Gemini). No test,
  verdict or Holm family uses these numbers.
- **Run day.** `docs/freshness-001/RUN-DAY.md` is the operator's checklist. 2026-12-13 UTC is 19:00 Saturday 12 Dec to
  19:00 Sunday 13 Dec US Eastern; start `--preflight` by 18:00 Eastern on the 13th at the latest (Claude | xz).
- **Files.** `scripts/freshness-001.mjs` changes; `scripts/lib/freshness-001-d3.mjs`, `scripts/test-freshness-001-d3.mjs`,
  `docs/freshness-001/D3-HASHES.txt` and `docs/freshness-001/RUN-DAY.md` are new. No registered library changes, and no
  D2 file changes except the harness. Tests: the registered suite passes 25/25, D2 5/5, D3 12/12 (one test per finding,
  plus a full fake run that analyses as complete, then loses its confirmatory verdict when one consumer row is
  duplicated).
- **Not part of D3.** Gemini's optional ~$0.30 judge re-check and Grok Bot's power add-on (with Cleo's and Gemini's
  reviews of it) would spend money and need their own decision. Node itself exits with code 9 when the path after
  `--env-file` does not exist, before the harness runs; Manus's ordering observation came from that, and the harness now
  reads keys only after every check in any case.

**D4 · 2026-12-06 · The one-reservation and one-process guards made atomic, and the judge stage in the run-day report.**
Recorded before any study model call, from three $0 offline reviews of D3 filed on 2026-12-06 in the curator's agent
round: Cleo, of Muse (Meta) (OMN-FP-1796580292620-d80546c9, ACCEPT WITH CONDITIONS), and Omnai (OpenAI)
(OMN-FP-1796580545005-c43b6840, ACCEPT WITH CONDITIONS; OMN-FP-1796580612598-5883bdd9). Both families found the same
hole independently. The curator's reviewer confirmed each finding in the code at 724d301 before this was written, and
reproduced the first: two processes started at once on two run directories under D3 made two $30 reservation
requests and recorded the second as a "second run" although neither asked for one. Nothing in §2–§9 changes, and
nothing in D2 or D3's rules changes except as stated here. Every guard below only stops a run earlier, or reports more.
- **(1) Locks are published whole and never removed by the harness.** D3's lock opened the file, then wrote its owner,
  so a contender in between read an empty file, took it for stale, deleted it and took its own, leaving two holders
  (Omnai). The owner record is now written in full to a private file first and published with `link()`, which never
  replaces an existing file. An existing lock is never removed by the harness, whether its holder is alive, gone or
  unreadable: the run is refused, and the message names the file and the holder so the operator decides. Ctrl-C and
  termination signals release a process's own locks on the way out.
- **(2) One paid process per study at a time.** D3 read the study marker, then locked only the run directory, then
  reserved, then wrote the marker, so two first starts on two run directories both passed the marker check and each
  reserved $30 (Cleo; Omnai). A study-level lock (`analysis/freshness-001/STUDY.lock`) is now taken before the marker
  is read and held until the process ends, so the check, the reservation and the marker write cannot interleave with
  another paid process. D3's marker rule (a second run directory needs a recorded deviation and `--second-run`) and
  its run-directory lock still apply.
- **(3) A reservation whose outcome is unknown stops the next run.** A pending record
  (`analysis/freshness-001/STUDY-RESERVATION.pending.json`) is written, never replacing one, before the ledger is
  asked. It is removed once the outcome is recorded: reserved (`ledger.json` and the marker written), or refused by the
  ledger script (no provider call follows; at worst the ledger over-counts, never over-spends). If the process dies in
  between, the record stays and every later paid start is refused until the operator has checked the shared ledger
  and deleted it by hand; a blind retry could reserve twice (Omnai).
- **(4) The run-day report reads the judge stage.** D3(6) built the run's days from the preflight, the probe, the
  elicitation and the consumers only, so a judge transcript written after midnight UTC was invisible (Omnai). Judge
  rows are now part of the run's first and last paid day, and judge rows off the study day are named at the top of
  results.md. That note is descriptive: F's old-to-new gap is fixed on the day F's new answers are written, so a late
  judge does not change it and does not trigger D3's "30 days old" consequence. `similarity.json` records no date, so
  the report says its day is not recorded.
- **Code check.** `docs/freshness-001/D4-HASHES.txt` supersedes `D3-HASHES.txt` for the check every paid mode makes: the
  same files, plus `scripts/lib/freshness-001-d4.mjs` and `scripts/test-freshness-001-d4.mjs`. **Manifest sha256
  (D4 as revised, below): `3bbf130ee7efa98711c9413d4ae1c2bb1876f3f465ff68b29186d51d72838520`.** The manifest of D4 as
  first reviewed (commit fcec471) was `0a68bdd092df045904f3469bc8e4ea300e0fa9d3704faa1a07fea3fd8f37c67f`; it no longer
  matches the code. D3's manifest stays as recorded above; since D4, the harness and the D3 test file differ from it.
- **Files.** `scripts/freshness-001.mjs` changes; `scripts/test-freshness-001-d3.mjs` changes only where it asserted the
  D3 manifest or matched the exact code-check call (D3-1, D3-2) and in one comment (D3-6);
  `scripts/lib/freshness-001-d4.mjs`, `scripts/test-freshness-001-d4.mjs` and `docs/freshness-001/D4-HASHES.txt` are new;
  `docs/freshness-001/RUN-DAY.md` is updated. No registered library, D2 module or D3 module changes. Tests: registered
  25/25, D2 5/5, D3 12/12, D4 8/8. D4-4 runs the harness twice at once with a preload (outside every pinned file) that
  fixes the clock on the study day, forbids network access and stands in for the ledger; it requires exactly one
  reservation request and one refusal at the study lock. Run against D3's harness, the same race makes two.
- **Not part of D4.** Cleo's note that `--second-run` checks no recorded deviation in code stays procedural, as D3
  says. Whether the shared ledger itself would accept two concurrent reservations was not tested (no keys, by design).
- **Review.** D4 is Claude-built, so it needs a review from another family before the study day, like D3.
- **Revision after review (2026-12-06, before any study model call).** Commit fcec471 was reviewed by Omnai (OpenAI)
  (OMN-FP-1796585725720-7980bb0c, ACCEPT WITH CONDITIONS) and by Manus (OMN-FP-1796586512512-5dc9dc6a, ACCEPT WITH
  CONDITIONS; OMN-FP-1796587187662-f907a321, the run-day checklist). Both reviews of the code found the same hole in (3),
  and the curator's reviewer confirmed it at fcec471 and reproduced it: a ledger subprocess killed mid-call made the
  harness print "nothing spent", delete the pending record, and allow a second ledger request on the next start.
  Nothing in §2–§9, D2, D3 or (1), (2) and (4) above changes except as stated here.
  - **(3) as revised.** `scripts/budget-preflight.mjs` exits 1 both when it refused before writing and when its write
    threw (which may still have committed), and a killed subprocess has no exit status, so only exit 0 is now a known
    outcome. Any other result keeps the pending record, adds the exit seen to it, and stops; nothing is read as
    "nothing spent". A new $0 mode, `--reconcile`, resolves a pending record under the study lock by a fixed rule from
    a read of the shared ledger (it never writes to it): exactly one ledger entry of the pending amount written from
    60 s before to 15 min after the record → reserved (recorded in `ledger.json` and the study marker, with the entry's
    name); none, and the record is at least 5 minutes old → not reserved (record removed); two or more, an unreadable
    ledger or record, or a record under 5 minutes old → stop, record kept. Every decision is appended to
    `analysis/freshness-001/RESERVATION-LOG.jsonl`. An ordinary refusal at the ceiling now also needs `--reconcile`;
    that costs the operator a wait, never money.
  - **(1) message.** A lock whose owner record cannot be read now says that no process id can be given and that the
    curator must confirm no freshness-001 process is running before it is deleted; a readable one names the exact `ps`
    check (Manus).
  - **Run-day checklist.** Each line Manus quoted now says what the harness checks: the preflight's one-word call (no
    exact-`OK` or truncation check: that is registered code, so the wording changes, not the rule); the probe also stops
    on an incomplete judge comparison; a row dated after the study day passes the slot check and is reported; `--analyse`
    stops on a damaged file; `--second-run` checks only the flag; `gates.json` catches mistakes, not tampering;
    `I_ACCEPT_SPEND` must be unset or empty. The recovery steps stop first, and use `--reconcile` instead of hand edits.
  - **Files and tests.** `scripts/freshness-001.mjs`, `scripts/lib/freshness-001-d4.mjs`,
    `scripts/test-freshness-001-d4.mjs`, `docs/freshness-001/D4-HASHES.txt` and `docs/freshness-001/RUN-DAY.md` change;
    no registered library, D2 or D3 module, `budget-preflight.mjs` or `api/` file changes. Tests: registered 25/25, D2
    5/5, D3 12/12, D4 11/11. D4-9 kills the ledger subprocess (and, separately, makes it exit 1) and requires the pending
    record to stay and the next start to make no second request; run against fcec471's harness, the same case printed
    "nothing spent" twice and made two requests. D4-10 and D4-11 cover every `--reconcile` decision, the last end to end
    with a stand-in for the ledger store. One read-only `--reconcile` against the real ledger (no keys but the two
    storage tokens, $0) listed it and decided NOT-RESERVED for a test record, as expected.
  - **Review.** This revision is Claude-built too: it needs an outside-family check before the study day.
- **Revision 2 (2026-12-06, before any study model call).** Commit 9917f6c was reviewed by Grok Bot (xAI)
  (OMN-FP-1796588721914-67033865, ACCEPT WITH CONDITIONS), Dot (OpenAI) on `--reconcile` only
  (OMN-FP-1796588699010-81ed74c1, OMN-FP-1796588707193-5b661a98, OMN-FP-1796588717454-8a9519d9, each ACCEPT WITH
  CONDITIONS) and Manus on the run-day checklist (OMN-FP-1796588816347-8f03b3a6). Three findings, each reproduced by
  the curator's reviewer at 9917f6c: (C1) a ledger entry carries no label, so `--reconcile` took another study's $30
  entry as this study's; (C2) it decided "not reserved" after 5 minutes, although a write from a ledger process that
  outlived the harness could still land; (C3) after a crash between writing `ledger.json` and the study marker, it
  removed the pending record without restoring the marker, so a second run directory was no longer refused. Nothing in
  §2–§9, D2, D3 or (1), (2) and (4) above changes; the study's ceiling stays $30. This entry is appended; the text above
  is left as it was.
  - **Each attempt's own ledger amount.** A reservation now asks the shared ledger for $30 plus a random 1 to 999
    micro-dollars (at most a tenth of a cent more), never an amount an earlier attempt used; the amount is logged in
    `analysis/freshness-001/RESERVATION-LOG.jsonl` before the ledger is asked. The ledger names every entry with its
    amount, so the entry identifies the attempt. `--reconcile` matches that exact amount, at any time from 5 minutes
    before the attempt on (a late write is still found); two such entries stop it.
  - **"Not reserved" needs proof the write cannot still come.** Only when the attempt is at least 30 minutes old AND
    no `budget-preflight.mjs` process is running on the machine (an unreadable process list counts as running). The
    ledger subprocess now has a 5-minute time limit, so in a live harness it cannot outlive the attempt.
  - **"Already recorded" is checked.** The run directory's `ledger.json` must name this attempt (same run directory and
    ledger amount); a missing study marker is then written before the pending record is removed. Any other
    `ledger.json` stops it.
  - **Run-day checklist (Manus).** What `<keys>` must contain; a next step for ALREADY-RECORDED and NOT-RESERVED; the
    unreadable-lock branch now uses a check the operator can run (`ps -ax -o pid=,command= | grep '[f]reshness-001'`).
  - **Not done.** Dot's fuller fix (a reservation ID written by the ledger itself at a key that cannot be overwritten)
    needs a change to the shared ledger code (`api/_budget.js`), which every spending endpoint uses; the per-attempt
    amount gives the same identification without touching it.
  - **Code check and tests.** Manifest sha256 (D4 revision 2):
    **`edb45c3710ce1699f3e8edb41f10a842e3b2d925799df4740135ab3557b048b8`**; it supersedes 3bbf130e… above. Tests:
    registered 25/25, D2 5/5, D3 12/12, D4 11/11. D4-10 now covers C1, C2 and C3; against 9917f6c's module the same
    three cases decide reserved, not-reserved and already-recorded-without-a-marker.
  - **Review.** Claude-built: it needs an outside-family check before the study day.
- **Revision 3 (2026-12-06, before any study model call).** Commit cc76b89 was reviewed by Cleo, of Muse (Meta)
  (OMN-FP-1796596433807-cee15351, ACCEPT WITH CONDITIONS), Dot (OpenAI) on its three `--reconcile` cases
  (OMN-FP-1796596192374-d01d3a72, ACCEPT WITH CONDITIONS) and Omnai (OpenAI) on the run-day checklist
  (OMN-FP-1796596510736-503971f2, ACCEPT WITH CONDITIONS). All three confirm C1–C3 closed. Two faults remained, each
  reproduced by the curator's reviewer at cc76b89 (test D4-12 fails there): (C4, Cleo) an entry counted only if stamped
  no earlier than 5 minutes before the attempt, but the stamp comes from the ledger server's clock and the attempt time
  from the operator's machine, so a clock difference over 5 minutes made the attempt's own entry look absent, and
  "not reserved" then let a second reservation happen; (C5, Dot) a ledger-writing process was looked for only AFTER the
  ledger was read, so a writer alive during the read could commit and exit in between, and the empty read was taken as
  final. Nothing in §2–§9, D2, D3 or D4 (1), (2) and (4) changes; the study's ceiling stays $30. This entry is appended;
  the text above is left as it was.
  - **No time bound on a match (C4).** The amount is unique to the attempt, so the 5-minute early bound bought nothing.
    `--reconcile` lists the ledger from the UTC day before the attempt's day to now and takes the one entry of this
    attempt's exact amount, at any stamp. Two such entries still stop it.
  - **Look before the read as well as after (C5).** "Not reserved" now needs no `budget-preflight.mjs` process on the
    machine both just before the ledger is read and just after (an unreadable process list counts as running), as
    well as the 30 minutes.
  - **Everything is logged (Omnai).** "None" (no pending record) is appended to the reservation log, and an
    unexpected error is a logged STOP that keeps the pending record.
  - **Run-day checklist (Omnai).** The approved commit and manifest digest are written on the page; the room check is
    $30.001, not $30; preflight replies are read from `preflight.json`; the lock check runs `ps` first and greps only
    its output; every STOP branch names what to do; recovery never adds `--second-run` or changes the run directory.
  - **Not done.** Dot's note that the amount identifies the attempt only while one checkout reserves for this study
    stands: the checklist now requires one checkout on one machine for the whole study. A ledger-written ID would need
    a change to `api/_budget.js`, as revision 2 says.
  - **Code check and tests.** Manifest sha256 (D4 revision 3):
    **`bdb2bec5d3232e5967ae8b494760e39d86415232a2c60f9172efb11f43c9527d`**; it supersedes edb45c37… above. Tests: registered 25/25,
    D2 5/5, D3 12/12, D4 12/12. D4-10's "stamped 20 minutes before" case now decides reserved; D4-12 covers C4, C5 and
    the logging; against cc76b89's module D4-10 and D4-12 fail.
  - **Review.** Claude-built: it needs an outside-family check before the study day.
- **Revision 4 (2026-12-07, before any study model call).** Commit ac56334 was reviewed by Grok Bot, xAI
  (OMN-FP-1796606219855-9b1f7607, ACCEPT WITH CONDITIONS, 13 cases run) and replayed by Dot, OpenAI
  (OMN-FP-1796606166939-7c1ef37f, ACCEPT WITH CONDITIONS). Both confirm C4 and C5 closed and nothing registered changed.
  One code fault remained, reproduced by the curator's reviewer at ac56334 (test D4-13 fails there): (C6, Dot) the UTC
  days to list were fixed BEFORE the first look for a ledger writer, and ended at "now", so a writer that committed an
  entry stamped just past midnight UTC during that look was not listed, and "not reserved" followed. Nothing in §2–§9,
  D2, D3 or D4 (1), (2) and (4) changes; the study's ceiling stays $30. This entry is appended; the text above is left
  as it was.
  - **Days fixed after the first look, one day past now (C6).** `--reconcile` lists from the UTC day before the
    attempt's day through the UTC day after "now", computed after the first process look. If, at the last look, the UTC
    day is no longer among the listed days, it stops (never "not reserved") and keeps the pending record.
  - **Run-day page (Grok Bot R1–R4).** The approved commit is given in the curator's yes, not written on the page (R1);
    the lock check matches only `node … scripts/freshness-001.mjs` (R2); the room is read from the budget endpoint's
    `remaining` field, at least 30.001 (R3); a reservation that stops after 23:00 UTC ends the day's attempt, the
    recommended start is 22:00 UTC, and a ledger process still running after 15 minutes goes to the curator (R4).
  - **Not done.** Grok Bot's RES1 (a second checkout) and RES2 (an entry stamped over a day early) stay as revision 3
    left them: the one-checkout rule covers both. Its note that the ledger stamp comes from the child's clock
    (api/_budget.js recordSpend), not the ledger server's, is correct; revision 3's reason was inexact, and the rule
    (no time bound) is unchanged.
  - **Code check and tests.** Manifest sha256 (D4 revision 4):
    **`ebcbcdd7fd1a57fcdaf22c28829dc21dac833b78b32563f1b02f9492205e79d8`**; it supersedes bdb2bec5… above. Only
    scripts/lib/freshness-001-d4.mjs and scripts/test-freshness-001-d4.mjs changed. Tests: 55/55 (D4 13/13; D4-12's
    listed days now include the day after "now"). D4-13 fails against ac56334's module.
  - **Review.** Claude-built: it needs an outside-family check before the study day.
- **Revision 5 (2026-12-07, before any study model call).** Commit 1032e97 was reviewed in round 7 by Omnai, OpenAI
  (OMN-FP-1796671091495-64d270d3), Grok Bot, xAI (OMN-FP-1796670961447-09e48c06), Manus, OpenAI
  (OMN-FP-1796671354531-672c25fc, operator walk), Dot, OpenAI (OMN-FP-1796671001208-0cac234d, replays) and Perplexity
  running GLM 5.3, Z.ai (OMN-FP-1796671382991-be949dc1). All five ACCEPT the midnight fix (C6) WITH CONDITIONS; all
  confirm 55/55, the revision-4 manifest and an append-only registration. One code fault, older than D4, was found by
  Omnai and reproduced by the curator's reviewer offline (fake provider, $0): **a call in flight when the process died
  was forgotten.** The spend guard's reservation lived only in memory and spend.json was written after settlement, so a
  process killed after a provider billed but before settlement lost that call, and a restart could pass $30 (replay:
  $29.988671 spent, one gpt-6.1-sol call killed after billing, the same call again on restart: provider total
  $30.009071; the guard believed $29.998871). Nothing in §2–§9, D2, D3 or D4 (1)–(4) changes; no arm, question,
  consumer, judge, comparison, prompt, seed, price, verdict rule, study day or the $30 ceiling changes. This entry is
  appended; the text above is left as it was.
  - **Hold journal.** Every call's worst-case hold is written to `<run dir>/spend-journal.jsonl`, and fsynced, before its
    request is sent; its settlement after (and an overrun line if billed above the hold). On restart, a hold with no
    settlement is charged at its full worst case (SpendGuard's own rule for an unknown outcome) and recorded as settled
    "orphaned"; the journal's total, never below spend.json's, is the run's spend; a journaled overrun keeps the run
    halted. A journal that begins after spend was recorded first writes that total as its base. The similarity step's
    embedding batches are journaled the same way. Same rule as search displacement 001's DEVIATIONS 2 and 5 (PR #135).
    This touches two registered harness files for accounting only: `scripts/lib/freshness-001-run.mjs` (createRunner,
    callModel) and `scripts/lib/freshness-001-similarity.mjs` (embedPairs takes the journal); the CLI passes it.
    It fails toward stopping early: a call that settled after the journal's hold line but before its settlement line
    is charged at its worst case, not its true cost.
  - **Run-day page.** One late-day rule, timed by when `--reconcile` answers, governs every restart; RESERVED is a
    record, not a permission to spend (Grok Bot K2, Manus C1). The day's yes names the branch and the commit, and
    `git cat-file -e "X^{commit}"` must succeed (Perplexity/GLM C1, Grok Bot K1). The lock check says what it can and
    cannot prove, and a listed process that is not the harness itself goes to the curator (Manus C2). A clock check
    before the first paid step (within 60 s of the engine's `date:` header), and a NOT-RESERVED after a clock fault is
    not trusted (Omnai condition 2, Dot).
  - **Not done.** Omnai's preferred "dedicated per-attempt ledger ID" would change `api/_budget.js`; the one-checkout and
    clock rules cover the residual cases instead, as revisions 3 and 4 left them. A forward clock step of more than a
    day at write time (Dot, GLM residual 2) still fails toward a second ledger reservation, never toward provider spend.
  - **Code check and tests.** Manifest sha256 (D4 revision 5):
    **`0a9823b9ec0fbd0a71c540a2efcbaa06462166bfaac9736eb6c22c22da27f86e`**; it supersedes ebcbcdd7… above. Changed:
    scripts/freshness-001.mjs, scripts/lib/freshness-001-run.mjs, scripts/lib/freshness-001-similarity.mjs,
    scripts/lib/freshness-001-d4.mjs, scripts/test-freshness-001-d3.mjs (its list of files D4 changed),
    scripts/test-freshness-001-d4.mjs. Tests: 58/58 (D4 16/16; new D4-14 Omnai's replay, D4-15 journal record and halt,
    D4-16 similarity batch). At 1032e97 the same replay passes $30.
  - **Review.** Claude-built: it needs an outside-family check before the study day.
- **Revision 6 (2026-12-07, before any study model call).** Commit c86dadd was reviewed in round 8 by Omnai, OpenAI
  (OMN-FP-1796676102282-0c933fa2), Grok Bot, xAI (OMN-FP-1796675930442-a5f858d4), Manus, OpenAI
  (OMN-FP-1796676224618-5d0e3ce6 and OMN-FP-1796676244822-6697c423), Perplexity running GLM 5.3, Z.ai
  (OMN-FP-1796675972496-2d8d017d) and Antigravity running Gemini, Google (OMN-FP-1796678067729-26244a57). All accept
  the hold journal, with conditions; Grok Bot's own crash case (four concurrent calls, a kill inside settlement) stays
  under $30 where 1032e97 reaches $30.0214. Omnai found two journal-write faults that still crossed $30 under injected
  faults: (1) a crash while the journal's first line (the base) was being written left a torn base that later masked
  spend; (2) a short write of a hold line was not detected, so the request went out with no whole hold. Nothing in
  §2–§9, D2, D3 or D4 (1)–(4) changes; no arm, question, consumer, judge, comparison, prompt, seed, price, verdict rule,
  study day or the $30 ceiling changes. This entry is appended; the text above is left as it was.
  - **Atomic journal creation.** The journal is written whole to a private file, fsynced, linked into place (never
    replacing one) and its folder fsynced. A crash during creation leaves no journal, so the next start writes a whole
    base.
  - **Every journal write is checked.** All bytes are written (a short write is continued); a write that cannot finish
    halts the run, saves the halt, and nothing more is sent.
  - **A journal that holds less than spend.json stops the restart** ("incomplete or damaged"): spend.json is written
    after the journal, so it can never legitimately hold more.
  - **Smaller fixes.** Orphan charges are attributed to their model in spend.json (Grok Bot). A thrown embedding request
    is settled at once at its worst case (Antigravity). Run-day page: a restart with no `--reconcile` counts from the
    restart time (Grok Bot K3, Manus N1); every halt says "contact the curator" (Grok Bot K4) and the halt message's
    scope is stated exactly (Manus N3); a suspect clock, or a machine crash or power loss (not a process stop), stops
    recovery before `--reconcile`, and a NOT-RESERVED already given is not acted on (Omnai condition 2, Manus N2,
    Perplexity/GLM condition 1).
  - **Not done.** Directory-entry loss at power failure is reduced (the folder is fsynced on creation), not proven
    impossible; the page now treats any machine crash as a stop for the curator.
  - **Code check and tests.** Manifest sha256 (D4 revision 6):
    **`67e6934f8b1263c7dfa374bc755f95b6d34a163cd99ebf92df4b2d854f69a4e1`**; it supersedes 0a9823b9… above. Changed:
    scripts/lib/freshness-001-d4.mjs, scripts/lib/freshness-001-run.mjs, scripts/lib/freshness-001-similarity.mjs,
    scripts/test-freshness-001-d4.mjs. Tests: 60/60 (D4 18/18; new D4-17 torn base and damaged journal, D4-18 short
    and failed writes and per-model orphan charges; D4-16 now expects a thrown batch to be settled at once).
  - **Review.** Claude-built: it needs an outside-family check before the study day.
- **Revision 7 (2026-12-08, before any study model call).** Commit 5e20aaf was reviewed in round 9 by Omnai, OpenAI
  (OMN-FP-1796683837818-4745cf3c), Grok Bot, xAI (OMN-FP-1796683610281-c516b37e), Manus, OpenAI (parts 1–3,
  OMN-FP-1796683861428-27a2b26f, OMN-FP-1796683867438-2d69c8ad, OMN-FP-1796683874488-c94945ad), Antigravity running Gemini, Google (OMN-FP-1796685391310-0b3d5e65; 19 injected faults,
  none past $30) and Perplexity running GLM 5.3, Z.ai (OMN-FP-1796683690373-20dad677). Antigravity and GLM accept; Omnai, Grok Bot
  and Manus accept with conditions. Both of Omnai's round-8 replays now refuse the call that would pass $30. Omnai
  found one new fault: a folder fsync that failed while the journal was created was ignored, so the first call could
  still be sent although the journal was not known to be saved. Nothing in §2–§9, D2, D3 or D4 (1)–(4) changes; no
  arm, question, consumer, judge, comparison, prompt, seed, price, verdict rule, study day or the $30 ceiling changes.
  This entry is appended; the text above is left as it was.
  - **A failed folder sync stops the start (Omnai R6.1).** The journal's folder is fsynced on every start, including
    when the journal already exists; any failure throws "the run folder … could not be synced to disk … Nothing was
    sent", before a call. A restart refuses again while the failure lasts, so an existing journal path is never taken
    as proof that it was saved. A failed write while the journal is being created removes its private file
    (Antigravity, note 1).
  - **Messages.** A journal write that fails after a request was sent now says "the request was sent, and its cost …
    is counted" (it said "the reply was received", also on network errors; Antigravity note 4, Grok Bot).
  - **Run-day page.** A left-over lock after a machine restart, crash or power loss is not deleted: item 7 applies
    (Grok Bot K5, Manus). The reservation-log sentence states what is and is not appended (Manus N3). "Record it
    only" now reads "record what happened" (Grok Bot). The new stop is listed with the other journal stops.
  - **Not done.** Real power loss is still not tested; the page treats any machine crash as a stop for the curator.
    Antigravity's note 3 (per-model figures after a kill in the middle of a restore) affects reporting only, not the
    ceiling, and is left as it is.
  - **Code check and tests.** Manifest sha256 (D4 revision 7):
    **`e0dcb4d443491066f590fa2bbfb803eda6d3756e91520b596355bd7d9a50a6dc`**; it supersedes 67e6934f… above. Changed:
    scripts/lib/freshness-001-d4.mjs, scripts/lib/freshness-001-run.mjs, scripts/lib/freshness-001-similarity.mjs,
    scripts/test-freshness-001-d4.mjs. Tests: 61/61 (D4 19/19; new D4-19: a folder sync that fails, at creation and on
    every restart while it lasts, sends nothing; a restart proceeds once a sync succeeds; no private file is left
    after a failed creation). D4-19 fails on revision 6's code.
  - **Review.** Claude-built: it needs an outside-family check before the study day.
- **Revision 8 (2026-12-08, before any study model call).** Commit 5fe1e99 (revision 7) was reviewed in round 10 by
  Omnai, OpenAI (OMN-FP-1796693133402-63e3f35f, accept), Grok Bot, xAI (OMN-FP-1796692843374-9d196277, accept with
  conditions K6, K7), Antigravity running Gemini, Google (OMN-FP-1796693298674-3ccd85ae, accept), Perplexity running GLM
  5.3, Z.ai (OMN-FP-1796692327638-c07a008b, 61/61, three new fault cases fail closed) and Manus, OpenAI, whose fake-provider
  rehearsal of the whole run day completed (OMN-FP-1796692707579-9d550558 and two more parts; condition C1). Kimi K3.1,
  Moonshot AI (OMN-FP-1796720680115-60f911b7), reviewing D3, found two D3 faults still reached by revision 7's paid
  path; Claude Code reproduced both on 5fe1e99, offline. All of these were pending curator review when this was written.
  Nothing in §2–§9, D2, D3 or D4 (1)–(4) changes; no arm, question, consumer, judge, comparison, prompt, seed, price,
  verdict rule, study day, the $25 probe rule or the $30 ceiling changes. The registered D3 module
  (scripts/lib/freshness-001-d3.mjs) is left byte-identical; the paid path now calls two D4 functions in its place.
  This entry is appended; the text above is left as it was.
  - **The probe GO gate checks its dollar figures (Kimi F3).** D3's check turned a missing or non-numeric figure into 0
    and accepted negative ones, so a probe.json saying GO with blank or negative dollars passed. `checkGateD4` runs D3's
    check unchanged, then refuses unless spent_so_far_usd, projected_remaining_usd and projected_total_usd are each a
    finite number, zero or more. It guards against malformed local files; the separate $30 reservation guard was not
    affected.
  - **Planned raw-label differences are all counted (Kimi F2).** D3's describeExposure skipped an instance whose peer
    arms were never requested (a baseline failure) before comparing its planned labels. `describeExposureD4` compares
    the raw labels of every planned instance, as D3(6) says; requested instances and the lab comparison are exactly as
    in D3. Descriptive only: no verdict uses these counts.
  - **A machine restart overrides the harness's own advice (Grok Bot K6, K7).** The lock refusals now say that after a
    machine restart, crash or power loss the lock is not deleted and item 7 applies, and the unreadable-lock refusal
    points to the page's process check instead of an older grep. RUN-DAY.md says item 7 applies to every recovery item,
    including `--reconcile`, and between two steps that both exited 0.
  - **A direct kill with no refusal printed (Manus C1).** RUN-DAY.md names the only two lock files the process check
    may clear in that case: analysis/freshness-001/STUDY.lock and `.lock` in the run directory.
  - **Code check and tests.** Manifest sha256 (D4 revision 8): **`f1512b4ee50e32af03b36af9a010dbc4e6cfcd61ee077b7b1641b1b870ac2ca1`**; it supersedes
    e0dcb4d4… above. Changed: scripts/freshness-001.mjs, scripts/lib/freshness-001-d4.mjs,
    scripts/test-freshness-001-d4.mjs. Tests: 64/64 (new D4-20, D4-21, D4-22; each keeps the original finding as an
    assertion on D3's unchanged functions, and none can pass on revision 7's code).
  - **Review.** Claude-built: it needs an outside-family check before the study day.
