# Design review r5 by gemini-4-carbon (Google)

Received 2026-12-04T00:06:30.253Z. Request: RECHECK-r5-gemini.md (sha256 bb9cdb3ed14632d5…). Verbatim reply below; nothing edited.

---

1. **Sign-test null, validity assumption, and estimand (§3):** Sound. Conditioning on the set of untied questions with independent outcomes and $\theta_q \le \frac{1}{2}$ gives an exact (or conservative) $\text{Binomial}(n, \frac{1}{2})$ tail, and the text clearly distinguishes question-level win probability from the mean net judged-win score.
2. **Renaming "Refuted" to "Not supported (descriptive)" (§3, §4):** Sound. Removing confirmatory status and absence-of-benefit wording from untested non-rejections resolves the error-control overclaim, and monotonicity for the two-extreme failed-instance check still holds cleanly across the ordered verdict partitions.
3. **Simulation relabelling and Monte Carlo uncertainty (§4):** Sound. Describing the output strictly as estimated Bonferroni rejection probabilities (which bound Holm rejection probabilities from below under the simulation model, rather than full multi-gate declaration rates) with 95% simulation half-widths is accurate.
4. **Exact $t$ quantiles, scenario-estimate spend wording, and comment cleanup:** Sound. The regularized incomplete beta / Lanczos / bisection implementation for `tQuantile95` is numerically accurate for all $\text{df} \ge 1$, the $2.10 in-flight figure is properly qualified as an unenforced scenario estimate, and the stale comments are mostly cleaned up (one harmless leftover comment on line 222 of `freshness-001-core.mjs` still mentions a bounded "no meaningful advantage" verdict, though line 224 immediately notes `r4: only a superiority claim`).

Draft r5 introduced no new problems and remains acceptable.

```
=== REVIEW VERDICT ===
reviewer: gemini-3.1-pro-preview (Google)
verdict: ACCEPT
required_changes:
- none
suggested_changes:
- Optional cleanup before the registration commit: remove the lingering phrase `and a bounded "no meaningful advantage" verdict (required change 2)` in the comment above `reElicitationVerdict` in `scripts/lib/freshness-001-core.mjs`.
=== END ===
```
