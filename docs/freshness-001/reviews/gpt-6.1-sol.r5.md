# Design review r5 by gpt-6.1-sol (OpenAI)

Received 2026-12-04T00:07:07.356Z. Request: RECHECK-r5-gpt.md (sha256 593033f974c2465e…). Verbatim reply below; nothing edited.

---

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
