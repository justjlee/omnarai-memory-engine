# Design review by gpt-6.1-sol (OpenAI)

Received 2026-12-02T19:40:04.439Z. Request: REQUEST-r1.md (sha256 d2a3c2f145163c69…). Verbatim reply below; nothing edited.

---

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
