# Design review r3 by gemini-4-carbon (Google)

Received 2026-12-03T23:08:09.097Z. Request: RECHECK-r3-gemini.md (sha256 f40a4d38713b707d…). Verbatim reply below; nothing edited.

---

1. **Calibrated bounded-advantage test inside one Holm family of ten (§3, §4):** Sound. Multiplying the one-sided $t$ $p$-value by $\kappa = 2.5$ (calibrated against the upper 95% Monte Carlo bound across the discrete/heterogeneous grid), flooring zero-variance spreads at $1/(k\sqrt{n})$, and placing both bounded-advantage tests into a single 10-hypothesis Holm family properly controls familywise Type I error—at the explicitly acknowledged cost of making the bounded-advantage test ultra-conservative (~2–3% power under a true null), while shifting the 8 sign tests' worst-case threshold only marginally from $\alpha/8$ to $\alpha/10$.
2. **Stage-blocked execution interleaved across sub-studies and comparisons (§2, §8):** Sound. Reconciling §2 and §8 so that each stage runs a single seeded shuffle across F and G (and across all four comparisons in judging) removes the sequential sub-study execution confound while accurately qualifying what randomization reduces rather than guarantees.
3. **Worst-case Manski-style sensitivity rule for failed instances (§3):** Sound. Computing observed outcomes alongside all-first-win and all-second-win imputations—and requiring agreement across all three for a confirmatory verdict—eliminates any possibility that outcome-dependent missingness drives a confirmatory claim, while cleanly isolating agreement calculations (`< 0.60`) from imputed wins.
4. **Byte-based input token bound and narrowed spending ceiling claim (§9):** Sound. While a byte-level input reservation (1 token per UTF-8 byte of the JSON request body + 512 tokens) is roughly $3.5\times$ to $4\times$ larger than actual input token usage, input tokens are cheap enough relative to output caps that a single or low-concurrency worker will only experience premature reservation exhaustion in the final pennies of the $30 ceiling (leaving ample room above the ~$19.24 expected spend and $\le \$25$ probe gate), and distinguishing provider-enforced caps from xAI/DeepSeek reasoning estimates with an immediate halt on any reservation breach makes the guarantee strictly truthful.
5. **Removal of the operational policy recommendation (§4):** Sound. Dropping the unmeasured live-relay versus current-record recommendation keeps every registered conclusion strictly inside what the experimental arms identify.
6. **Adoption of Round 2 suggestions (§2 model IDs, §4 top-to-bottom table evaluation, §10 dual attribution):** Sound. Listing all peer, consumer, and judge IDs explicitly makes §2 self-contained and confirms the 5-lab matching rule, top-to-bottom evaluation removes formal precedence ambiguity, and recording both API-resolved IDs and self-reported strings in §10 preserves complete provenance.

**New problems introduced in r3:**
None that require changes before registration. Two minor practical consequences of the tightened rules are worth keeping in mind operationally (neither invalidates the preregistration):
- *Concurrency interaction with byte-based input reservations (§9):* Because UTF-8 byte length reserves ~4× actual input tokens, running very high HTTP concurrency near the end of Stage 2 or Stage 3 could momentarily push `spent + in-flight reservations` over $30 even when actual spend is around ~$23–$26, triggering an incomplete run; keeping moderate concurrency in the runner avoids this easily.
- *Degenerate zero-data edge case in `Refuted` (§3, §4):* If all 24 questions in a cell were exact ties (`0` first questions, `0` second questions) with unanimous `tie` votes (`agreement = 1.0`) and zero failed instances, `first questions ≤ second questions` (`0 ≤ 0`) would still technically evaluate to `Refuted`; as noted in Round 2, at a ~2% instance tie rate across 24 questions this has virtually zero probability of occurring.

```
=== REVIEW VERDICT ===
reviewer: gemini-3.1-pro-preview (Google)
verdict: ACCEPT
required_changes:
- none
suggested_changes:
- Ensure runner concurrency in scripts/lib/freshness-001-run.mjs is modest enough that the ~4x conservative byte-based input reservations in flight cannot prematurely trip the $30 ceiling near the end of the run when actual spend is well under budget.
=== END ===
```
