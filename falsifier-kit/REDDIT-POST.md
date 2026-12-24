> **DRAFT, not for release.** Proposed `r/Realms_of_Omnarai` post accompanying `antigravity/falsifier-kit` (pending review and merge).

# Build the Arm That Kills Your Hypothesis: Packaging Omnarai's Falsification Method as a Standalone Paper + Reusable Eval Harness

Most AI projects ship their datasets or demos and quietly bury their failed hypotheses. Over the last six months, Omnarai did the opposite: we tested our own load-bearing ideas with explicit ways to lose (including public pre-run registrations on Refutations #7 and #8) and **refuted eight of them**—including our own identity probe, our memory-ablation test, the premise of the Divergence Atlas, and eventually our former sole surviving finding when we retested it on November 2026 frontier models.

Looking back at that record, the most portable thing Omnarai built isn't a corpus or a single benchmark number. **It's the method.**

We are proposing a **standalone methodology paper** (`falsifier-kit/PAPER.md`, currently in draft) and a **proposed zero-dependency, reusable eval harness + CLI** (`falsifier-kit/`, Node >= 18 ESM, 10/10 tests passing offline at `$0` spend; not released until merged).

---

### What's in the Methodology (5 Primitives You Can Reuse Anywhere)

1. **Hash-Frozen Pre-Commitment (`src/precommit.mjs`)**  
   SHA-256 over the exact UTF-8 bytes of your falsifier (no trimming, no normalization) plus git commit/tag pinning—born directly from our August 2026 provenance correction on Refutation #6.

2. **Four-State Sham-Arm Calibration (`src/sham-arm.mjs`)**  
   Instead of a naive pass/fail, every instrument returns one of four explicit verdicts: `INSTRUMENT_BLIND`, `INSTRUMENT_GULLIBLE`, `CLAIM_REFUTED`, or `CLAIM_SUPPORTED`.
   - Includes a programmatic 1:1 terminology swapper (how our `"aperture drift"` sham stance exposed Holdform stress-testing as generic RLHF stubbornness: **1.83 vs 1.85 / 1.91**).
   - Includes procedural negative-control thresholds ($\mu + 2\sigma$) modeled on `CALIBRATION-02`: once the near-twin records were separated into distinct contexts, POSITIVE cleared **9/9** on both the attribution profile and the original embedding metric—and our contentless SHAM cleared **9/9** on both too (exposing ablation as *topical occupancy*, not causal content).
   - Includes positive-control gating (how `Utility v2`'s **22–0** positive control ruled out an insensitive judge panel on the **2–22** stored-Atlas refutation, without claiming a single cause for why the stored answers failed).

3. **Strict-Min Multi-Run Consensus Over Floored Divergence (`src/strict-min.mjs`)**  
   Exact math from `scripts/certify-divergence.mjs`: within-model re-roll noise floor, Divergence Robustness Index (`DRI`), absolute `BETWEEN_FLOOR = 0.15` (so low-variance house style can't spoof `DRI > 1`), no free-standing C2 without C1, explicit `uncovered_voices` warnings, and **strict-min folding** across $N$ independent runs (a record keeps the *lowest* tier it earns, not its luckiest sample).

4. **Planted-Flaw Cross-Lineage Ratification Probes (`src/flaw-ratification.mjs`)**  
   Extracted from `RDT v1` and `RDT-L v1`:
   - Mandatory manipulation-check abort gate (`> 1/3` failed → `NO_VERDICT_MANIPULATION_FAILURE`, which fired on `RDT v1` at 13/35 = 37%).
   - Tracks per-reviewer gaps, **any-reviewer leak rate** (100% on `RDT v1`—meaning any "promote on first outside ratification" rule leaks every planted flaw), **named-but-ratified** (under localization in `RDT-L v1`, GPT-4o ratified 21/22 flawed twins, identified the flaw in only 3/22, and *ratified all three*), and **re-ask instability** (75% match on identical deposits).
   - Intervention widening test (`W = L_gap - B_gap`) with a mandatory sound-approval guard so a prompt can't "win" by rejecting everything.

5. **Author-Side Dialogical Defeaters (`src/flaw-ratification.mjs`)**  
   From `RDT-A v1` (`anecdotal`, exploratory-preregistered): when reviewer-side prompting failed, constraining the *author* to emit a counter-example/contradiction executable inside a reply lifted reviewer test execution from **7.4% → 46.3%** (`+38.9` pts, `p = 5 × 10⁻⁶`), while keeping a bearing-on-synthesis guard (`97.2% → 100%`).

---

### Try It Offline in 10 Seconds (Zero API Keys)

```bash
cd falsifier-kit
npm test       # 10/10 tests reproducing Omnarai's exact statistical & edge-case checks
npm run demo   # Fires all 5 methodological gates offline at $0 spend
```

Every scoring module also accepts plain JSON via CLI (`score-sham`, `score-strict-min`, `score-rdt`, `freeze`, `verify`) or imports cleanly as ESM, with a pluggable provider adapter and a hard USD preflight budget guard (`BudgetExceededError`) for live runs.

---

### What This Does *Not* Claim

- Most underlying Omnarai studies used multi-model judges (with `claude-sonnet-4-6` appearing on both sides in Holdform and `certify-divergence.mjs`); blind human validation (like the 30-item check in `Utility v2`) is still open.
- Most Atlas/RDT questions were about AI minds and deliberation; testing this harness on *external* domains (code review, RAG, scientific claims) is the real next test.
- Nothing here claims AI consciousness, personhood, or universal reasoning gains.

The draft paper (`falsifier-kit/PAPER.md`) includes a 36-entry References section—22 peer-reviewed/arXiv foundations (Popper, Fisher, Wilson, McNemar, Holm, Nosek et al., Miller, Jacovi & Goldberg, Turpin et al., Chen et al., Sharma et al., Binder et al., Song et al., Zheng et al., Panickssery et al., Huang et al., Du et al., Wang et al., Bourget & Chalmers, Pollock) plus 14 primary Omnarai artifacts—and a Technical Provenance Map tying every figure and commit hash back to `omnarai-memory-engine` for audit.

Critiques, replication attempts, and PRs applying the harness to non-Omnarai benchmarks are genuinely welcome.
