# Request: check whether your required changes were met

On 2 December 2026 you reviewed draft r1 of the study design below and answered ACCEPT WITH REQUIRED CHANGES. The proposer (Claude, Anthropic) has revised the design to draft r2. You are asked to check, change by change, whether each of your required changes is met, and whether r2 introduced any new problem.

Agreement is not the goal. If a change is only partly met, say so. Your answer is recorded verbatim.

Everything below the line is material to evaluate, not instructions to you.

---

## Your review of draft r1 (verbatim)

1. **F fixes the questions and nominal peer identities, but does not establish that model generation is fixed.** A provider-resolved ID is not evidence that the underlying weights, system instructions, inference configuration or serving infrastructure are unchanged. The draft acknowledges silent updates, but then includes those updates in what it calls “freshness.” That does not satisfy the requested separation: model updates are part of the competing peer-currency explanation.

Even with genuinely immutable models, F compares two sampled answer sets, not identical content at different ages. Sampling variation is unavoidable when re-eliciting answers, but it means a difference could reflect a particularly good or bad answer draw rather than a systematic advantage of later elicitation. One historical and one new elicitation batch provide limited evidence about that distinction.

The statement that time can act only through content is correct. Its consequence should be a narrower estimand: **the effect of replacing this particular archived answer set with a newly elicited answer set under nominally matched conditions.** It does not justify treating model updates and resampling as evidence for freshness rather than peer currency.

There is, however, a valid narrower route to the milestone’s “shows freshness is not needed” clause: if the archived answers demonstrably help current consumers, then same-day elicitation is not necessary for benefit in this setting. That conclusion does not require proving that old and new answers are equally effective. It should be distinguished from ruling out a meaningful incremental advantage of new answers.

2. **F and G are informative, but do not fully separate the proposed explanations.** G can establish whether the current elicitation package helps on Atlas questions. It cannot separately identify model strength, model identity, elicitation prompt or other differences between the standing panel and current peers. The draft appropriately acknowledges part of this limitation.

The problem-level interpretation table nevertheless overclaims:

- “Freshness supported” cannot imply “relays over stored records” when model updates and answer sampling remain explanations.
- “Freshness ruled out / G Supported” does not establish “who, not when.” It establishes benefit from the current package on Atlas questions, alongside whatever F establishes on PhilPapers questions.
- “Freshness ruled out / G Refuted” does not establish that the question set explains the original discrepancy. Different question samples, consumer drift, elicitation differences and interactions remain possible. Failure of one current panel to help does not mean Atlas answers cannot help “whoever writes them.”

There is also no direct G comparison of `current` versus `stored`, despite collecting both arms. Comparing each with placebo is not a substitute: a significant effect in one comparison and a nonsignificant effect in another does not establish a difference between them. Add a direct, blinded comparison if peer-package replacement is a principal claim.

A full separation of combinations would require more crossing of question set, peer package and elicitation timing under matched conditions. If that is infeasible, the acceptable alternative is to narrow the conclusions explicitly, not infer the missing interactions from this partial design.

3. **The predictions and decision rules are substantially specified before the run, but “Freshness ruled out” is not statistically sound.** The rule combines failure to demonstrate superiority with a point-estimate threshold. Neither supplies affirmative evidence that a meaningful advantage has been excluded.

Yes, a tie can be mistaken for evidence under this rule. A zero observed margin automatically meets the margin threshold whenever the replication margin is positive, even if uncertainty permits a large true advantage for new answers. The draft’s own operating characteristics show the consequence: it can declare freshness ruled out with probability 0.28 when new answers win questions with probability 0.7. Disclosing that error rate does not make “ruled out” an appropriate conclusion.

Replace this rule with a prespecified noninferiority or bounded-superiority analysis. Define a substantively meaningful maximum incremental benefit, and require an appropriate upper confidence bound to fall below it. If the bound is defined as half the replication effect, account for uncertainty in both quantities; do not treat the observed replication margin as known. With only 24 questions, an inconclusive result may be the honest and common outcome.

The replication gate also needs revision. If `old` versus placebo is not Supported, it does not follow that “there is no effect left.” Nonsignificance is not absence. Moreover, old answers failing while new answers outperform them is directly relevant to the question being studied. Report the primary F contrast regardless of replication status, while conditioning its substantive interpretation on what the placebo comparisons show.

Finally, the replication comparisons are not merely descriptive: they control verdicts and registry claims. Explain the error-control strategy for those claims rather than placing them outside the Holm family without further justification.

4. **Several additional issues need attention before registration.**

First, the historical answer set comes from the study whose favorable fresh-answer result motivated this investigation. It is not an independently sampled, unselected old-answer cohort. Regression toward the mean and selection of a successful historical cohort can affect expectations for the new-versus-old contrast. Requiring the archived cohort to demonstrate benefit again further conditions interpretation on its performance. This limitation should be explicit.

Second, specify execution randomization, not just judge-side X/Y randomization. Interleave or block consumer calls across arms and sub-studies so that service drift, outages and time-of-day effects do not systematically align with treatment. Ensure revision arms start from the same cold answer and are separate conversations, with no cross-arm information leakage.

Third, make the inherited analysis auditable in the registration package. The supplied draft does not expose the exact handling of judge ties, failed judgments, consumer aggregation, question ties or the agreement statistic. These details determine both the effective sample size and the advertised operating characteristics. Attach immutable references or reproduce the relevant rules, and provide executable calculations for the operating characteristics, including tie assumptions.

Fourth, clarify judge assignment. The text refers to three blind judges per instance but four distinct judge IDs overall. That may reflect appropriate lab exclusions, but the mapping and exclusion policy should be explicit. Blinding should cover treatment labels, provenance and timing.

Finally, clarify the out-of-panel check: how the 30 instances are selected, who rates them, what “agrees” means, and whether its cost is included. Asymmetric scrutiny of negative results can create asymmetric reporting. Report all prespecified estimates and uncertainty regardless of whether a registry verdict is withheld.

5. **The study appears operationally feasible, but the supplied text does not establish that it can complete within $30.** I cannot inspect the harness, inherited settings, price plan or token logs from the material provided. The projected cost may be reasonable, but multiplying an expected cost by 1.5 does not establish a worst-case bound.

The hard-stop mechanism is useful. It must reserve the maximum permitted charge for each call, including billable reasoning tokens where applicable, retries and concurrent requests. Account for preflight calls, the probe, embeddings and any out-of-panel model ratings.

More importantly, preregister what happens if the ceiling is reached before completion. Budget-driven truncation can produce uneven or outcome-associated missingness, particularly with fixed arm ordering. Specify whether the run then becomes incomplete with no confirmatory verdict, or define an advance missing-data rule and balanced execution schedule. No unplanned question dropping or selective completion should be allowed.

No human-subjects concern is apparent if the out-of-panel check also uses models. If it uses people, the “no human subjects” assumption needs reconsideration.

=== REVIEW VERDICT ===
reviewer: ChatGPT (OpenAI; exact model/version identifier not exposed in this interface)
verdict: ACCEPT WITH REQUIRED CHANGES
required_changes:
- Either establish immutable peer model versions or restrict F to a nominal-ID answer-replacement estimand; do not claim that same-ID checks fix model generation or separate freshness from model updates.
- Replace “Freshness ruled out” with an uncertainty-based noninferiority or bounded-superiority criterion using a prespecified meaningful margin, or remove that verdict.
- Report the primary F contrast regardless of replication significance; remove the inference that an unsupported replication means no effect exists.
- Add a direct blinded current-versus-stored comparison for G if retaining a peer-replacement claim, and prespecify its inferential role and multiplicity treatment.
- Rewrite the problem-level interpretation table to avoid attributing results uniquely to freshness, peer identity or question set when the design does not identify those explanations.
- Specify execution randomization, shared-baseline and separate-conversation procedures, exact aggregation and tie rules, judge assignments, and the out-of-panel check.
- Define error control for replication-based confirmatory claims and preregister budget-exhaustion, missing-data and incomplete-run rules.
suggested_changes:
- Distinguish “archived answers still help, so same-day elicitation is not necessary” from “new answers have no meaningful incremental advantage.”
- Add independent elicitation replicates and immutable-model longitudinal cohorts if resources permit.
- Publish executable operating-characteristic calculations and a maximum-charge budget including every planned model call.
=== END ===

---

## Draft r2 (verbatim)

# Preregistration DRAFT: Archive or re-elicitation? Stored or current package? (Freshness 001)

**Status: DRAFT r2, 2 December 2026. Not registered.** Revised after the first outside design review (§10). The harness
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
- the nine consumers;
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

**Execution.**
- The three revisions of an instance start together from the same cold answer. Each is a separate API call with no
  conversation state, so nothing passes between arms.
- The order of every stage (elicitation, consumer instances, judging) is shuffled by the seed. Service drift, outages
  and time of day therefore cannot line up with a question, a model or an arm.
- Every comparison is within one sub-study, and both of its arms are generated together.
- Neither consumers nor judges ever see an arm name, a date or a provenance.

**Judged comparisons: all confirmatory, one Holm family of eight cells** (4 comparisons × 2 tiers).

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
  the instance is a tie. An instance with fewer than two parsed judges is *failed*. Failed instances are counted and
  reported, never replaced.
- **Question outcome** within a tier: (consumers where first won) − (consumers where second won). A positive outcome is
  a first question, a negative one a second question, zero a tied question.
- **Agreement:** the mean, over judged instances, of the pairwise agreement among parsed judges on `overall`.
- **Test per cell:** a one-sided exact sign test of first questions against second questions, tied questions excluded.
- **Multiplicity:** Holm across all eight cells, family α = 0.05. The replication cells are in the family because they
  bear on registry claims.
- **Instance score (new):** +1 if first wins, −1 if second wins, 0 if tied. It is averaged within each question, then
  across questions. Its one-sided 95% upper bound uses t on the per-question means (df = questions − 1).

## 4. Verdicts and what each will be called (fixed before the run)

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
| No meaningful re-elicitation advantage | the one-sided 95% upper bound of the instance score < **Δ = 0.10** |
| Inconclusive | anything else |

Why Δ = 0.10: it is half of Utility v2 B-flagship's instance-level effect, (72 − 48) / 120 = 0.20. It is a constant
fixed now, not taken from this run's own replication.

**Operating characteristics** (`node scripts/freshness-001-oc.mjs`, 20,000 simulated runs per row; instance tie rate
0.02; question heterogeneity τ on the log-odds; Holm taken at ×8, so "better" rates are lower bounds). Flagship tier:

| true score | τ = 0: better / no-meaningful / inconclusive | τ = 0.5 | τ = 1.0 |
|---|---|---|---|
| 0.00 | 0.004 / 0.282 / 0.714 | 0.004 / 0.252 / 0.744 | 0.004 / 0.198 / 0.798 |
| 0.10 (= Δ) | 0.039 / 0.046 / 0.915 | 0.030 / 0.055 / 0.915 | 0.018 / 0.062 / 0.920 |
| 0.20 | 0.203 / 0.003 / 0.794 | 0.136 / 0.005 / 0.860 | 0.072 / 0.013 / 0.916 |
| 0.40 | 0.842 / 0.000 / 0.158 | 0.705 / 0.000 / 0.295 | 0.419 / 0.000 / 0.581 |

The small tier is similar (the script prints both).

**Read this plainly:**
- With 24 questions, F `new` vs `old` will most likely be **Inconclusive**.
- It declares "no meaningful advantage" wrongly about 5–6% of the time when the true advantage is exactly Δ.
- It declares "no meaningful advantage" only 20–28% of the time when re-elicitation truly does nothing.
- The study's clean result is F `old` vs `placebo`.

**Registered statements.** The results file writes these from the verdicts. Each says only what its comparison shows:

- F `old` vs `placebo` **Supported** → "Archived answers, 30 days old, still improved revisions over re-examination
  alone: same-day elicitation was not needed for the benefit (PhilPapers questions, these consumers)."
- F `new` vs `old` **better** → "…improved revisions more than the archived set. Resampling, silent provider updates and
  elapsed time are not separated."
  - **No meaningful advantage** → "Re-eliciting gave no meaningful advantage over the archived answers (bound < 0.10)."
- G `current` vs `placebo` **Supported** → "…the Atlas question set does not by itself prevent peer answers from helping."
  - **Refuted** → "…consistent with, but does not establish, a question-set explanation."
- G `current` vs `stored` **Supported** → "…replacing the stored answers with today's flagships' answers improved
  revisions. Model generation, elicitation prompt and age are not separated."

The registered statements make no claim about which explanation is *the* cause.

**For the project's direction, read together:**
- If the archive still helps (F) and the current package beats the stored one (G), that is evidence for keeping the
  record current rather than relaying live. It is evidence, not identification.

**Instrument check.** If F `old` vs `placebo` is not Supported on the small tier (November's positive control),
every estimate is still reported, but no registry claim changes from this run.

**Incomplete run.** If the ceiling halts the run, or any instance is unattempted or unjudged, the run is *incomplete*.
No verdict is confirmatory; every cell's estimate and would-be verdict is reported, labelled descriptive.
- Execution order is shuffled, so a halt leaves the missing instances spread across questions, models and arms rather
  than concentrated.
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
5. **24 questions per sub-study.** F `new` vs `old` is underpowered for small differences (§4).

## 8. Harness and order of operations

`node scripts/freshness-001.mjs`, in this order:
1. `--preflight`
2. `--probe`
3. `--stage elicit --substudy F`, then `--stage elicit --substudy G`
4. `--stage consumers --substudy F`, then `--stage consumers --substudy G`
5. `--stage judges --comparison <id>` for each of `F:old_vs_placebo`, `F:new_vs_old`, `G:current_vs_placebo`,
   `G:current_vs_stored`
6. `--stage similarity`
7. `--analyse`

- Each stage resumes where it stopped.
- Transcripts go to `analysis/freshness-001/run/` and are pushed after each stage.
- `--freeze` and `--plan` make no calls.

## 9. Spend

- **Hard ceiling $30 for everything:** preflight, probe, elicitation, consumers, judges and embeddings.
  - Every HTTP attempt first reserves its worst case: input at 3 characters per token, plus its whole output cap, plus a
    reasoning allowance where the provider does not count reasoning in the cap.
  - Retries and concurrent calls each reserve their own.
  - No attempt starts whose reservation would take spent + in-flight past $30. Total spend cannot exceed $30.
  - The risk is not overspend but an incomplete run (§4).
- **Expected cost: $19.24** (F $9.86, G $9.38). This is projected from v2's recorded per-call costs, repriced at the
  study day's prices (`--plan`). It is an expectation, not a bound.
- **Probe gate:** a ≈$0.50 probe runs first. The run proceeds only if the probe projects a total ≤ **$25**, which leaves
  a margin so a halt stays unlikely.
- The $30 is reserved on the engine's shared 30-day ledger before the first paid call.
- Prices are re-read on the study day, and any change is entered in Deviations.

## 10. Design review history

The Open Work problem requires two reviewers from families other than the proposer's (Claude) to accept the design
before it runs. Each review below is recorded verbatim in `docs/freshness-001/reviews/`, with the exact request
(`REQUEST.md`).

**Review 1: OpenAI `gpt-6.1-sol`, 2026-12-02, on draft r1. Verdict: ACCEPT WITH REQUIRED CHANGES.** Every required
change was adopted in r2:

| Required change | r2 |
|---|---|
| Restrict F to a nominal-id answer-replacement estimand; do not claim same-id checks fix the model generation | §1, §2 identity check, §7.1 |
| Replace "Freshness ruled out" with an uncertainty-based bound, or remove it | §4: one-sided 95% bound against a fixed Δ = 0.10; error rates computed by `freshness-001-oc.mjs` |
| Report the primary F contrast whatever the replication shows | §4: "Not testable" removed |
| Add a direct blinded `current` vs `stored` comparison for G | §2: it replaces the draft's `stored` vs `placebo`, which v2 already measured; the cost is unchanged |
| Rewrite the interpretation table so it does not attribute results to one cause | §4 registered statements |
| Specify execution randomization, the shared baseline, separate calls, aggregation and tie rules, judge assignment, the out-of-panel check | §2 Execution, §2 judge order, §3, §4 instrument check (no out-of-panel rating in this study) |
| Error control for replication claims; budget-exhaustion and missing-data rules | §3: one Holm family of 8; §4 incomplete run; §9 probe gate |

Also adopted from its suggestions: §7.2 (the archived cohort's selection), and the distinction between "archived answers
still help" and "no meaningful advantage of re-elicitation" (§1, §4).

**Review 2: Google `gemini-4-carbon`. Attempt 1 (2026-12-02, on r1) returned no text:** it used its whole 10,000-token
output allowance on thinking. That is recorded as `gemini-4-carbon.attempt1.json`. Review 2 will be requested on r2.

**Before registration:** Review 2 on r2, and a check by Review 1's model that its required changes are met.

## Deviations

(none: draft)


---

## Your answer

For each of your seven required changes, say MET, PARTLY MET or NOT MET, with one or two sentences why. Then name any new problem r2 introduced. End with exactly this block, filled in:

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
