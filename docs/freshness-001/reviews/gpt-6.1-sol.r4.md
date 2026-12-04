# Design review r4 by gpt-6.1-sol (OpenAI)

Received 2026-12-03T23:58:39.066Z. Request: RECHECK-r4-gpt.md (sha256 db5a498537e49de2…). Verbatim reply below; nothing edited.

---

1. **MET — Bounded-advantage error control.** Withdrawing the bounded-advantage tests and all confirmatory “no advantage” conclusions removes the invalid calibration-based claims. This resolves that specific requirement, although the remaining blanket error-control statement needs qualification below.

2. **PARTLY MET — Operating characteristics of the registered procedure.** The Bonferroni-versus-Holm inequality is now in the correct direction, and the unsupported upper-bound claim is withdrawn. However, the supplied output still evaluates a single p-value multiplied by eight—not the actual procedure—and a lower bound on Holm *rejection* probability is not automatically a lower bound on the registered *declaration* probability, which additionally requires agreement, failed-instance robustness and completeness.

3. **MET — Failed instances and degenerate cases.** For these one-sided sign tests, the monotonicity argument supports the two-extreme procedure, including Holm adjustment; the implementation additionally requires agreement with the observed verdict. Zero-data, one-question and zero-spread cases now have deterministic rules; the randomized checks support implementation testing but are not themselves the proof.

4. **MET — Spending language.** Section 9 now consistently makes $30 a reservation limit rather than a guaranteed billing ceiling, and explicitly acknowledges possible overspend. That resolves the required removal of unsupported hard-ceiling claims, without establishing that the reservation assumptions themselves are valid bounds.

### New or newly exposed problems in r4

- **The remaining error-control claim needs explicit null hypotheses.** Independence between questions alone does not establish validity of the binomial sign-test reference distribution. State the sign-probability null and sufficient assumptions—for example, independent question signs with first-win probability conditional on an untied outcome at most one half for each question under its null. Also distinguish this target from the mean net judged-win score: a sign test does not generally test whether that mean is positive.

- **“Refuted” remains outside the advertised error control.** The code permits a confirmatory “Refuted” verdict whenever first questions ≤ second questions, without a significant reverse-direction test, and generates negative statements from it. Under equal win probabilities, that outcome can occur frequently; Holm adjustment of the forward tests does not control these negative declarations. Either make these outcomes explicitly descriptive, without a population-level absence-of-benefit conclusion, or provide appropriate tests and multiplicity control.

- **The operating-characteristic labels still overreach.** The Bonferroni calculation bounds Holm rejection probability from below under a common data-generating model. It does not establish the stated lower bound on the full “Re-elicited answers better” verdict without accounting for its additional gates. Moreover, finite Monte Carlo proportions are estimates, not established numerical bounds; report their simulation uncertainty.

- **The descriptive t-bound implementation is approximate.** `tQuantile95` uses an expansion whose stated accuracy excludes the smallest permitted degrees of freedom, yet the output is labelled a “95% upper bound.” Use a numerical t quantile or label the calculation approximate, and state the distributional qualifications for interpreting its coverage.

An immutable reference and output have now been supplied. I can inspect the pasted core and test excerpt, but I have not independently fetched that commit, verified its hashes, inspected the imported Utility v2 implementations or executed the simulation.

=== REVIEW VERDICT ===
reviewer: ChatGPT (OpenAI; exact model/version identifier not exposed in this interface)
verdict: ACCEPT WITH REQUIRED CHANGES
required_changes:
- State the sign-test null hypotheses and sufficient validity assumptions explicitly; distinguish sign-probability superiority from a positive mean net judged-win score.
- Remove confirmatory status and absence-of-benefit implications from untested “Refuted” outcomes, or add valid reverse-direction tests with appropriate multiplicity control.
- Either evaluate the complete registered declaration procedure or relabel the simulation as estimating Bonferroni test-rejection probabilities only; restrict the lower-bound comparison to Holm rejection probabilities under the same model and report Monte Carlo uncertainty.
suggested_changes:
- Use numerical t quantiles or label the descriptive upper bounds approximate, with their coverage assumptions.
- Replace the unsupported “at most about $2.10” in-flight reservation wording with a scenario estimate unless its prompt-size assumption is enforced.
=== END ===
