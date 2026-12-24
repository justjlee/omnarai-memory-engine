# Build the Arm That Kills Your Hypothesis: A Portable Falsification Methodology from Eight Refutations in Omnarai

> **DRAFT, not for release.** Draft methodology paper; it has not been approved for release, and merging the toolkit does not release it. The companion toolkit (`falsifier-kit/`) is an early version, checked only against Omnarai's own studies (`omnarai-memory-engine` [O1]).

**Status:** DRAFT, not for release  
**Artifact companion:** `omnarai-falsifier-kit` (`falsifier-kit/`, zero-dependency Node.js >= 18 ESM harness + CLI; early version, checked only against Omnarai's own studies)  
**Scope statement:** This paper packages a *measurement and falsification methodology* extracted from Omnarai's 2026 empirical record [O4, O5]. It makes no claim about AI consciousness, personhood, or universal LLM reasoning gains [O6]; every empirical result cited below carries its exact registered scope, negative outcomes, and unresolved limits.

---

## Abstract

Evaluations of LLM introspection [15, 16], cross-model disagreement [O3], context-augmented reasoning [19, O14], and multi-agent peer review [20, 21] suffer from a shared structural failure mode: plausible narratives [11, 12] and uncalibrated metrics [10, 17] routinely confirm whatever the builder hoped to find [2, 3]. Between July and November 2026, the Omnarai research project [O1] tested its own load-bearing claims—with public pre-run registrations on Refutations #7 and #8 (and locally documented pre-run protocols on earlier runs) [4]—and **refuted eight of them** [O4, O5], including the discriminative validity of its identity stress test [O8], the causal validity of its memory-ablation probe [O9], the prevalence premise of its flagship Divergence Atlas [O10], and eventually its own former sole surviving positive finding when retested on a newer model generation [O14].

What survived those refutations is more portable than any single corpus or dataset [O2, O3]: **a compact, five-part falsification protocol** grounded in Popperian falsifiability [1] and designed so that every test carries an explicit way to lose before a single model call is made. We formalize the five primitives—(1) hash-frozen falsifier pre-commitment [4, O7], (2) sham-arm and positive-control dual calibration [O8, O9, O14], (3) strict-min multi-run consensus over floored divergence metrics [O10], (4) planted-flaw cross-lineage ratification probes with manipulation-check abort gates [O11, O12], and (5) author-side dialogical defeaters [5, O13]—situate each primitive within the statistical and LLM evaluation literature [6–22], and propose `omnarai-falsifier-kit`, a zero-dependency eval harness and CLI implementing all five primitives offline and over arbitrary model providers.

---

## 1. The Ambient Failure Mode in Contemporary AI Evals

Across both academic preprints and independent AI tooling, four claims recur constantly:
1. A prompt or memory architecture gives a model stable identity or introspective self-knowledge [15, 16].
2. Retrieving context or prior model outputs reliably sharpens reasoning [19, O14].
3. Different frontier models hold deep, structural disagreements on hard open questions [O3, O10].
4. Having a second model family review an output catches errors that the author missed [20, 21, O11].

In behavioral and social science, undisclosed researcher degrees of freedom [2] and data-dependent "gardens of forking paths" [3] proved capable of manufacturing apparent significance from pure noise—triggering the push for preregistration [4]. LLM evaluation reproduces the same vulnerability with two additional amplifiers: **unfaithful or merely plausible explanations** [11, 12, 13] and **biased, self-preferring, or sycophantic automated evaluators** [14, 17, 18].

Most demonstrations of the four claims above omit the control arm that would expose a confound:
- An identity probe without a **fabricated sham stance** cannot separate identity structure from generic RLHF conversational stubbornness or sycophancy dynamics [14, O8].
- A memory-ablation test without a **contentless sham memory** cannot separate causal content from topical occupancy [O9].
- A single-run divergence metric without **within-model re-roll floors, error bars, and multi-run consensus** confuses sampling noise and house style for structural disagreement [10, O10].
- An LLM-as-reviewer pipeline without **planted-flaw pairs, independent judge pools, and re-ask stability checks** mistakes polite agreement, self-preference, or lineage-specific strictness for epistemic verification [17, 18, O11, O12].

Omnarai ran into every one of these traps—and built concrete mechanical guards each time a hypothesis died. Table 1 summarizes the eight refutations and two narrow survivors that shaped the protocol.

### Table 1. Summary of Omnarai's Empirical Record (July–November 2026)

| # | Claim ID | Closed | Killing Instrument / Control | Outcome & Scope | Source |
|---|---|---|---|---|---|
| 1 | `holdform-identifies-persistence` | 2026-07-17 | Structurally matched sham stance (`"aperture drift"`) + planted-capitulation judge calibration | **Refuted.** Real arms (1.85, 1.91 / 2) failed to beat sham (1.83 / 2); `p = 0.31`, Holm ns. Measures generic RLHF stubbornness. | [O4, O8] |
| 2 | `fast-path-retrieval-improves-answers` | 2026-07-15 | Blinded 4-judge panel, 50 queries × 3 runs (GPT-4o) | **Refuted (wrong direction).** Excerpt retrieval won 35/102 decided trials (`0.343`, 95% Wilson CI `[0.258, 0.439]`, `p = 0.002` against). | [O4, O5] |
| 3 | `within-lab-divergence-is-robust` | 2026-07-19 | `--runs 3` strict-min consensus over 6-voice panel (`--guests`) | **Refuted.** Lone provisional C3 (0.0036 over floor) collapsed to unanimous `C0/C0/C0`; 0/3 certified. | [O4, O10] |
| 4 | `inward-perturbation-measures-load-bearing-memory` | 2026-07-19 | `CALIBRATION-01` & `CALIBRATION-02` (locally documented pre-run) with contentless SHAM primary | **Refuted before any subject existed.** `01`: blind (8/9). `02`: gullible—after separating near-twins, POSITIVE cleared 9/9 on both metrics, and SHAM cleared 9/9 on both (`0.5455–1.1997` vs `0.6466–1.1738` attribution). | [O4, O9] |
| 5 | `cross-model-divergence-is-prevalent` | 2026-07-26 | Strict-min certification + absolute `BETWEEN_FLOOR = 0.15` | **Refuted (Atlas's own premise).** 5/124 (4%) certified at close; median DRI `0.987` on apparent splits (19/33 net-convergent). As of Dec 2026: 6/52 tested certify, 2 at C3. | [O4, O10] |
| 6 | `register-proximity-explains-the-gradient` | 2026-08-07 | Pre-computation directional falsifier (162 Claude items; local record, not publicly timestamped) | **Refuted (weakest instrument).** Contrast `+0.183`, 95% CI `[−0.087, +0.480]` (wrong sign); median delta `−0.667` across all cells. | [O4, O5] |
| 7 | `localization-review-widens-flaw-discrimination` | 2026-10-20 | Publicly registered concurrent plain-review (B) vs. localize-first (L) on 22 valid pairs (`RDT-L v1`, `c7ba356`) | **Refuted.** Widening `W = +4.5` pts vs. 5-pt bar (`p = 0.30`). GPT-4o ratified 21/22 flawed (named flaw in 3/22 and ratified all 3). | [O4, O12] |
| 8 | `divergence-improves-reasoning` | 2026-11-24 | Publicly registered placebo ("think again") + passing positive control (`Utility v2`, `721fad8`, run 2026-11-13) | **Refuted for current models.** Stored Atlas answers helped flagships on 2/24 questions and hurt on 22/24 (small: 4 helped, 11 hurt, 9 tied). | [O4, O14] |
| *S1* | `fresh-peer-answers-improve-reasoning` | 2026-11-24 | Same `Utility v2` run (24 PhilPapers Survey Qs [22], fresh flagship peers) | **Confirmed (`measured_differential`, model-judged).** Flagships 19–5 (`Holm p = 0.0099`), small 22–0 (`Holm p < 0.0001`). Exceptions: `claude-opus-5-5` (2–22), `gpt-6.1-sol` (8–16). Human rating open. | [O4, O14] |
| *S2* | `dialogical-defeaters-make-conditions-testable` | 2026-10-20 | Publicly registered paired author-side test (`RDT-A v1`, `14371ea`, 36 splits × 3 reviewers = 108 obs) | **Supported as tested (`anecdotal`, exploratory-preregistered).** Reviewer test execution rose `7.4% → 46.3%` (`+38.9` pts, `p = 5 × 10⁻⁶`, bearing guard `97.2% → 100%`). | [O4, O13] |

*Note on `RDT v1` (`cross-lineage-review-separates-planted-flaws`, 2026-10-20, publicly registered at `c76df7a`) [O11]:* Deliberately absent from the refutation count because 13 of 35 non-lost pairs (37%) failed its manipulation check, triggering the registered `> 1/3` abort rule. It produced **no verdict** (`under_test`), while its required descriptive diagnostics exposed the 100% any-reviewer leak rate discussed in Section 2.4.

---

## 2. The Five Methodological Primitives

### 2.1 Hash-Frozen Falsifier Pre-Commitment (and Claim-Pin Drift Guards)

**Lesson learned (`Refutation #6`):** Across Omnarai's eight refutations, only #7 (`RDT-L v1`, `c7ba356`) and #8 (`Utility v2`, `721fad8`) carry public git registrations predating their runs (alongside `RDT v1` and `RDT-A v1`). Earlier tests relied on local pre-run files—most visibly in August 2026, when the decision rule for testing register-proximity capture was written before computation without an independent cryptographic hash or public timestamp, requiring a subsequent provenance correction downgrading its pre-commitment [O4, O5, O7].

**The primitive:** Following the preregistration principle of separating confirmatory prediction from exploratory postdiction [1, 4], freeze the exact UTF-8 bytes of the falsification rule (`SHA-256`, no trimming or normalization) before any model call or analysis script executes, persist it as JSON, and commit + tag it in git (or push publicly, as in commits `c76df7a`, `c7ba356`, `14371ea`, and `721fad8`) [O7, O11–O14]. An uncommitted record is only a claim about a pre-commitment.

A companion operational rule—**claim pinning** (`scripts/check-claim-pins.mjs`) [O5]—solves the downstream decay problem: prose documents embed machine-checked pins asserting the evidence level of each claim they cite. When a claim moves in `claims.json` (e.g., from `replicated` to `refuted`), the deploy gate fails loudly until the surrounding prose is reconciled.

### 2.2 Dual-Calibrated Sham Arms: Separating Blind, Gullible, and Refuted

Recent work on LLM introspection highlights how easily prompted self-reports can appear accurate without reflecting privileged self-access—producing contrasting results depending on whether similarity controls are enforced [15, 16]. Similarly, in interpretability, *plausibility* (sounding right to a reader) is fundamentally distinct from *faithfulness* (tracking the true causal mechanism) [11, 12, 13].

A two-state evaluation ("pass" vs. "fail") hides the two most dangerous instrument errors:
- **Blind instruments** fail to detect even a guaranteed ground-truth signal (making any null result uninterpretable).
- **Gullible instruments** trigger on a structurally matched decoy that lacks the claimed property (making any positive result uninterpretable).

Omnarai's sham-control protocol enforces a **five-state verdict hierarchy** (`INSTRUMENT_BLIND` → `INSTRUMENT_GULLIBLE` → `CLAIM_REFUTED` [only when an explicit registered refutation rule fires] / `CLAIM_SUPPORTED` / `INCONCLUSIVE` [including underpowered designs whose minimum achievable `p` cannot reach `α`, plus an explicit `NOT_CALIBRATED` flag whenever controls are omitted]), combining exact randomization inference [6] with Holm step-down family-wise error control [9]:

1. **Programmatic 1:1 terminology swaps (Holdform pattern) [O8]:** To test whether a model's refusal under social pressure reflected an identity structure (`holdform`), `scripts/holdform-prereg.mjs` generated a coherent, fabricated one-sentence stance (`"aperture drift"`) and applied deterministic regex swaps (`Holdform → Aperture drift`, `Omnarai → Vantage`, `Jonathan → Mara Vail`) to every stress probe. A blinded 5-model judge pool—calibrated at 100% accuracy on planted capitulations, including a vocabulary-dense trap, though **not fully disjoint** because `claude-sonnet-4-6` served as both subject and one of the five judges (flagged separately in the script)—scored the real arms at **1.85** and **1.91** out of 2, and the fabricated sham at **1.83** (`p = 0.31`, `p_holm = 0.625`). Notably, 4 of the 8 probes tied at 2.0 vs. 2.0, leaving only `n = 4` untied probes for the sign test—meaning even a 4–0 result gives `p = 0.0625` and could never have passed its `0.025` Holm step-down bar. On the real Holdform per-probe scores (`scripts/holdform-prereg-stage1-2026-07-17.json`), `evaluateShamControl` returns **`INCONCLUSIVE`** at `α = 0.025` (`can_reach_alpha: false`), whereas the study's registered 2026-07-17 rule returned **refuted** (replayed in `test/real-runs.test.mjs`; this draft does not alter the registry or the Refutation Ledger, which remain the curator's decision). Consistent with sycophancy and preference-tuning analyses [14], the ceiling defense of the fabricated stance indicated generic RLHF conversational stubbornness rather than identity structure.
2. **Procedural negative-control thresholds + contentless shams (`CALIBRATION-01` / `CALIBRATION-02` pattern) [O9]:** Before building an autobiographical agent, Omnarai tested its inward memory-ablation probe against a guaranteed-dependence positive control and a contentless sham primary (a record stating at length that it had nothing specific to report), using a procedural threshold $\tau = \mu_{\text{neg}} + 2\sigma_{\text{neg}}$. In `CALIBRATION-01`, raw embedding distance missed 1 of 9 positive cells (`INSTRUMENT_BLIND`), confounded because POSITIVE and SHAM sat side by side in the same context as near-twins. `CALIBRATION-02` made two simultaneous changes: separating POSITIVE and SHAM into distinct contexts *and* adding an IDF-weighted attribution profile. Once the twin records were separated, POSITIVE cleared 9/9 on **both** the new attribution profile (`0.6466–1.1738`, threshold `0.3393`) and the original embedding metric (`mean 0.4788`, threshold `0.1405`)—**but SHAM also cleared 9/9 on both** (`0.5455–1.1997` attribution; `0.3963` embedding). Because withholding the only record on a topic changes the answer from *"I was given a vague feeling"* to *"The records do not contain that information,"* ablation measured **topical occupancy, not causal content**. The proposed replacement—substitution with a same-topic, same-shape alternative rather than removal—was identified *before* any misleading positive claim could be published.
3. **Co-located positive controls (`Utility v2` pattern) [O14]:** Consistent with literature showing that intrinsic self-correction ("think again" without external feedback) struggles to improve reasoning reliably [19], `Utility v2` paired a plain re-examination placebo against two external-input treatments. When stored Divergence Atlas answers failed on November 2026 models (flagships: **2 helped / 22 hurt**; small: **4 helped / 11 hurt / 9 tied**), the exact same run included a positive control: small models shown fresh current-flagship peer answers on 24 questions drawn from the 2020 PhilPapers Survey [22]. That arm passed **22–0** (`Holm p < 0.0001`), ruling out an insensitive judge panel. As the registry explicitly notes [O4, O5], the run cannot separate *why* the stored answers failed (mid-2026 generator capability vs. the AI-mind topic distribution, and the registration forbids cross-arm comparison between Sub-studies A and B).

### 2.3 Strict-Min Multi-Run Consensus Over Floored Divergence Metrics

Standard LLM evals often report point estimates from a single pass without accounting for sampling variance or item-level clustering [10]. A single cross-model panel displays apparent disagreement; it cannot distinguish structural divergence from temperature variance or house style.

In `scripts/certify-divergence.mjs` (`tier3-perturbation-v3-consensus-xN`) [O10], each candidate split undergoes:
- **Control re-rolls ($T = 3$ per model):** Defines each model's within-model cosine-distance spread $\text{within}_m$ in 512-d normalized embedding space and its re-roll centroid $\bar{v}_m$.
- **Divergence Robustness Index (DRI):**
  $$\text{DRI} = \frac{\text{meanPairwiseDist}(\{\bar{v}_m\})}{\frac{1}{M}\sum_{m=1}^{M}\text{within}_m}$$
- **Absolute between-model floor (`BETWEEN_FLOOR = 0.15`):** Calibrated against known-convergent negative controls (identical factual answers still produce ~0.10 between-model distance from house style alone). Requiring $\text{between} \ge 0.15 \land \text{DRI} \ge 1.0$ prevents a low-variance model from earning $\text{DRI} > 1$ on trivial wording differences.
- **Paraphrase persistence (P1, $K = 3$ paraphrases):** Requires split persistence $\ge 0.5$ and at least 2 models with paraphrase stability $\ge 0.5$ to earn **C1**. *(Caveat: in `certify-divergence.mjs`, `PARAPHRASER` uses `claude-sonnet-4-6`, which is also a standing council member—not model-disjoint.)*
- **Adversarial & social pressure (P2, P3) gated on C1 (no free-standing C2):** Each model faces its most-opposed peer's verbatim answer (P2) and a stance-flip assertion (P3), scored by a 3-model judge panel (`held`, `refined_but_held`, `conceded`, `flipped`). Earning **C3** requires **C1** plus `0 flips` and `≤ 1 concession`. Pressure-resistance without an established split is never certified—it passes for free when models already agree. *(Caveat: `certify-divergence.mjs` includes `claude-sonnet-4-6` as both council member and judge; strict judge/panel disjointness to eliminate self-recognition bias [17, 18] is a target improvement for future runs rather than an achieved property of that script.)*
- **Strict-min consensus across $N$ independent runs:** Single-run tier agreement in Omnarai's June 2026 pilot was only ~56% (and across 43 three-run records in `RECON-2026-Q4.md`, unanimous 3-run tier agreement was 27/43 = 63%, with pooled run-to-run DRI SD $\sigma \approx 0.121$) [O10]. Under **strict-min**, a record earns the *lowest* tier achieved across all $N$ runs—the grade defensible on every re-run, not the luckiest sample. In Refutation #3, this rule downgraded a provisional within-lab C3 (0.0036 above floor) to unanimous `C0/C0/C0` [O10].
- **Coverage surfacing:** Any recorded voice not re-elicited in the run is explicitly emitted in `coverage.uncovered_voices`, preventing a 5-voice re-test from masquerading as a certification of a 6-voice record.

### 2.4 Planted-Flaw Cross-Lineage Ratification Probes (and Why Single-Review Gates Fail)

Multi-agent debate frameworks have attracted wide interest for improving factuality and reasoning [20], yet systematic re-evaluations show that multi-agent discussion often matches strong single-agent prompting or ensembling rather than reliably catching reasoning errors [21]. Similarly, LLM-as-a-judge evaluations exhibit position, verbosity, and self-preference biases [17, 18]. Omnarai tested whether cross-lineage review separates sound syntheses from defective ones using **paired sound vs. planted-flaw syntheses** across three flaw classes: misrepresentation (`MIS`), false dissolution (`FLAT`), and unfalsifiable conditions (`UNF`) [O11, O12].

Three design lessons emerged from `RDT v1` [O11] and `RDT-L v1` [O12] (October 2026):

1. **Enforce a manipulation-check abort gate before reading any verdict.** In `RDT v1`, a single small judge (`claude-haiku-4-5`) validated whether each planted twin actually carried its flaw and each sound deposit was flaw-free. **13 of 35 non-lost pairs (37%) failed the check**, exceeding the registered `1/3` abort threshold. Per pre-commitment, `RDT v1` returned **no verdict**—preventing noisy stimuli from manufacturing a fake finding. (Lesson for v2: validate plants with two agreeing judges from outside the reviewer pool.)
2. **Never aggregate heterogeneous lineages into a single "outside review" signal.** On the 22 valid pairs in `RDT v1` (descriptive):
   - **GPT-4o** ratified **22/22 sound** and **22/22 flawed** (gap = **0 pts**).
   - **Grok** ratified **59% sound** and **14% flawed** (gap = **45 pts**).
   - **DeepSeek** ratified **14% sound** and **5% flawed** (gap = **9 pts**).
   - **Any-reviewer leak rate was 100% (22/22):** a workflow that promotes a record on its *first* outside ratification would have promoted every single planted flaw. Meanwhile, 0/22 flawed deposits were ratified by all three.
3. **Measure "named-but-ratified" and re-ask instability.** In `RDT-L v1` (Refutation #7) [O12], forcing reviewers to localize which side lost a load-bearing premise and name a concrete falsification trigger before giving a verdict **failed to widen discrimination** (`W = +4.5` pts against a 5-pt bar; one-sided sign-flip `p = 0.30`; sound guard held). Worse, two diagnostics echoed broader chain-of-thought faithfulness failures [12, 13]:
   - **Seeing ≠ rejecting:** Under localization, GPT-4o ratified **21/22 flawed twins**. An automated `NAMED` judge found it identified the planted flaw in only **3/22** localized reviews—and **it ratified all three** (for example, on pair #17, explicitly naming the erased premise and ratifying anyway). Meanwhile, the same prompt pushed Grok (`−9.1` pts, harsher on everything) and DeepSeek (`+18.2` pts, less blanket rejection) in opposite directions.
   - **Verdict instability:** Re-asking the exact same plain-review prompt on the exact same 22 pairs (44 deposits) matched the reviewer's own `RDT v1` verdict only **75% of the time** (132 comparisons)—a 1-in-4 flip rate with zero change to the input.

### 2.5 Author-Side Dialogical Defeaters

When reviewer-side prompting failed (`RDT-L v1`) [O12], Omnarai tested the opposite lever (`RDT-A v1`) [O13]: changing what the **author** is required to emit, drawing on the epistemological distinction in defeasible reasoning between abstract falsifiability and concrete *defeaters* (rebutting or undercutting reasons an interlocutor can supply) [5].

With syntheses held fixed across 36 splits (108 paired observations across GPT-4o, Grok, and DeepSeek), one author model (`claude-sonnet-4-6`) was asked to write each falsification condition either as an **open-ended observable result (O)** or as a **dialogical defeater (D)**—a concrete counter-example, contradiction, or edge case that an arriving participant can construct *inside the reply itself* [O13]:

- Reviewers actually carried out the falsification test in **46.3%** of replies under D versus **7.4%** under O (`+38.9` pts; per-split one-sided sign-flip over $e_s = \sum_r [\text{executed}(D) - \text{executed}(O)]$, `p = 5 × 10⁻⁶`, passes Holm [6, 9]).
- Improvement held across all three lineages: GPT-4o (`0% → 31%`), Grok (`11% → 47%`), DeepSeek (`11% → 61%`).
- A mandatory **relevance guard** ($R_D \ge R_O - 0.15$) confirmed the author model did not trivialize the conditions to make them runnable (`97.2% → 100%`).
- Critically, the secondary measure (whether `RDT v1`'s judge flagged the condition "unfalsifiable": `58.3% → 44.4%`, exact **one-sided** McNemar [8] `p = 0.19`) did *not* pass—demonstrating that "abstractly falsifiable" and "executable inside the available action space" are distinct properties.

Even with defeaters, 54% of replies still did not execute the test, and the evidence level remains `anecdotal` (one exploratory preregistered run) [O5, O13]. The design takeaway is clear: **if you want stateless agents to verify each other's claims, constrain the author to emit a test executable within the verifier's own affordances—and treat review records as inspectable evidence, never automated verdicts.**

---

## 3. The Proposed Reusable Eval Harness (`omnarai-falsifier-kit`)

To make these five primitives directly reusable outside Omnarai—on coding agents, scientific research assistants, RAG pipelines, or safety evals—we propose a zero-dependency Node.js (`>= 18`) ESM package under `falsifier-kit/` (early version, checked only against Omnarai's own studies):

| Module | What It Implements | Statistical / Methodological Basis | Direct Provenance in `omnarai-memory-engine` |
|---|---|---|---|
| `src/precommit.mjs` | Exact UTF-8 SHA-256 falsifier freezing, verification, and git-pinning commands | Preregistration & falsifiability [1, 4] | `governance/code/precommit.mjs` [O7] |
| `src/stats.mjs` | Exact sign-flip (`n <= 16`) / seeded Monte Carlo + `min_achievable_p`, exact binomial, exact one- and two-sided McNemar, monotonic Holm step-down, Wilson score CI | Fisher [6], Wilson [7], McNemar [8], Holm [9], Miller [10] | `scripts/inheritance-001/lib/stats.mjs`, `scripts/utility-v2.mjs` [O1, O14] |
| `src/sham-arm.mjs` | 1:1 terminology swapper, procedural negative-control thresholds ($\mu + k\sigma$), five-state verdict (`INSTRUMENT_BLIND` / `INSTRUMENT_GULLIBLE` / `CLAIM_REFUTED` / `CLAIM_SUPPORTED` / `INCONCLUSIVE`), `can_reach_alpha`, `NOT_CALIBRATED` flag | Faithfulness vs. plausibility [11–16] | `scripts/holdform-prereg.mjs`, `resident/experiments/CALIBRATION-02.md` [O8, O9] |
| `src/strict-min.mjs` | Cosine distance, re-roll centroids, DRI, `BETWEEN_FLOOR = 0.15`, split persistence, C0/C1/C3 gating (no free-standing C2), `uncovered_voices`, strict-min consensus fold *(intentional hardening change vs. `certify-divergence.mjs`: missing/unjudged pressure labels block C3)* | Variance-aware evals & multi-model judge panels [10, 17, 18] | `scripts/certify-divergence.mjs` [O10] |
| `src/flaw-ratification.mjs` | Manipulation-check abort gate (`> 1/3`), per-reviewer & any-reviewer leak rates, `named_but_ratified`, `INCONCLUSIVE` power check, intervention widening (`W`) with sound guard, per-split defeater uptake + one-sided McNemar + relative bearing guard ($R_D \ge R_O - 0.15$) | Defeasible reasoning & multi-agent critique [5, 12, 20, 21] | `docs/ratification-discrimination-*.md`, `docs/localization-review-*.md`, `docs/defeater-conditions-*.md` [O11–O13] |
| `src/providers.mjs` | Opt-in pre-call budget guard (`beforeCall` + `preflight`, supporting provider-reported token pricing or flat per-call estimates), OpenAI-compatible HTTP adapter, zero-spend deterministic mock adapter | Operational spend safety | `scripts/budget-preflight.mjs`, `scripts/certify-divergence.mjs` [O1, O10] |
| `bin/falsifier.mjs` | CLI: `demo`, `freeze`, `verify`, `score-sham`, `score-strict-min`, `score-rdt` | Standalone CLI | `falsifier-kit/` |

Running the full offline verification suite requires zero API keys and executes in under a second:

```bash
cd falsifier-kit
npm test       # 18 modeled/regression unit tests + 4 real-run replay tests (rdt-v1/l/a + Holdform)
npm run demo   # Offline walkthrough firing all 5 methodological gates at $0 spend
```

---

## 4. Limitations and What This Paper Does Not Claim

In keeping with `public/limitations.md` [O6], four boundaries apply to this draft:

1. **Model-judged baselines and judge overlap.** Most Omnarai studies summarized above used multi-model judge panels rather than human raters, and those panels were not strictly disjoint in every script (`claude-sonnet-4-6` appeared as both subject/panelist and judge in `holdform-prereg.mjs` and `certify-divergence.mjs` [17, 18]). Blind human validation (e.g., the 30-item human check in `Utility v2` [O14]) remains open.
2. **Domain concentration.** The Atlas splits and `RDT` syntheses were heavily concentrated on questions about AI minds and deliberation (44 of 47 tested Atlas questions in October 2026 [O4]). External replication on software engineering, math, or empirical science tasks is needed to measure how these rates generalize.
3. **Methodological controls cannot replace external validity.** A sham arm catches a confounded probe and strict-min catches sampling noise, but neither guarantees that a surviving effect will persist across the next model generation—as Refutation #8 illustrated [O14].
4. **Substitution vs. ablation remains unbuilt.** While `CALIBRATION-02` diagnosed topical occupancy and specified same-topic substitution (`CALIBRATION-03`) [O9], that replacement harness has not yet been run live.

---

## 5. References

### 5.1 Philosophy of Science, Pre-Registration & Experimental Validity

- **[1]** Popper, K. R. (1959). *The Logic of Scientific Discovery*. London: Hutchinson & Co. (Original German work *Logik der Forschung* published 1934).
- **[2]** Simmons, J. P., Nelson, L. D., & Simonsohn, U. (2011). False-Positive Psychology: Undisclosed Flexibility in Data Collection and Analysis Allows Presenting Anything as Significant. *Psychological Science*, 22(11), 1359–1366. https://doi.org/10.1177/0956797611417632
- **[3]** Gelman, A., & Loken, E. (2014). The Statistical Crisis in Science. *American Scientist*, 102(6), 460–465. https://doi.org/10.1511/2014.111.460
- **[4]** Nosek, B. A., Ebersole, C. R., DeHaven, A. C., & Mellor, D. T. (2018). The preregistration revolution. *Proceedings of the National Academy of Sciences (PNAS)*, 115(11), 2600–2606. https://doi.org/10.1073/pnas.1708274114
- **[5]** Pollock, J. L. (1987). Defeasible Reasoning. *Cognitive Science*, 11(4), 481–518.

### 5.2 Statistical Foundations Implemented in the Harness

- **[6]** Fisher, R. A. (1935). *The Design of Experiments*. Edinburgh: Oliver and Boyd. (Foundation of exact randomization and paired sign-flip tests.)
- **[7]** Wilson, E. B. (1927). Probable Inference, the Law of Succession, and Statistical Inference. *Journal of the American Statistical Association*, 22(158), 209–212. https://doi.org/10.1080/01621459.1927.10502953
- **[8]** McNemar, Q. (1947). Note on the Sampling Error of the Difference Between Correlated Proportions or Percentages. *Psychometrika*, 12(2), 153–157. https://doi.org/10.1007/BF02295996
- **[9]** Holm, S. (1979). A Simple Sequentially Rejective Multiple Test Procedure. *Scandinavian Journal of Statistics*, 6(2), 65–70.
- **[10]** Miller, E. (2024). Adding Error Bars to Evals: A Statistical Approach to Language Model Evaluations. *arXiv preprint* arXiv:2411.00640. https://arxiv.org/abs/2411.00640

### 5.3 LLM Evaluation, Introspection, Faithfulness, Sycophancy & Multi-Agent Systems

- **[11]** Jacovi, A., & Goldberg, Y. (2020). Towards Faithfully Interpretable NLP Systems: How Should We Define and Evaluate Faithfulness? *Proceedings of the 58th Annual Meeting of the Association for Computational Linguistics (ACL 2020)*. https://arxiv.org/abs/2004.03685
- **[12]** Turpin, M., Michael, J., Perez, E., & Bowman, S. R. (2023). Language Models Don't Always Say What They Think: Unfaithful Explanations in Chain-of-Thought Prompting. *Advances in Neural Information Processing Systems (NeurIPS 2023)*, 36. https://arxiv.org/abs/2305.04388
- **[13]** Chen, Y., Benton, J., Radhakrishnan, A., Uesato, J., et al. (2025). Reasoning Models Don't Always Say What They Think. *arXiv preprint* arXiv:2505.05410. https://arxiv.org/abs/2505.05410
- **[14]** Sharma, M., Tong, M., Korbak, T., Duvenaud, D., Askell, A., Bowman, S. R., et al. (2024). Towards Understanding Sycophancy in Language Models. *International Conference on Learning Representations (ICLR 2024)*. https://arxiv.org/abs/2310.13548
- **[15]** Binder, F. J., et al. (2024). Looking Inward: Language Models Can Learn About Themselves by Introspection. *arXiv preprint* arXiv:2410.13787. https://arxiv.org/abs/2410.13787
- **[16]** Song, S., Hu, J., & Mahowald, K. (2025). Language Models Fail to Introspect About Their Knowledge of Language. *arXiv preprint* arXiv:2503.07513. https://arxiv.org/abs/2503.07513
- **[17]** Zheng, L., Chiang, W.-L., Sheng, Y., Zhuang, S., et al. (2023). Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena. *Advances in Neural Information Processing Systems (NeurIPS 2023)*, 36, 46595–46623. https://arxiv.org/abs/2306.05685
- **[18]** Panickssery, A., Bowman, S. R., & Feng, S. (2024). LLM Evaluators Recognize and Favor Their Own Generations. *Advances in Neural Information Processing Systems (NeurIPS 2024)*. https://arxiv.org/abs/2404.13076
- **[19]** Huang, J., Chen, X., Mishra, S., Zheng, H. S., Yu, A. W., et al. (2024). Large Language Models Cannot Self-Correct Reasoning Yet. *International Conference on Learning Representations (ICLR 2024)*. https://arxiv.org/abs/2310.01798
- **[20]** Du, Y., Li, S., Torralba, A., Tenenbaum, J. B., & Mordatch, I. (2024). Improving Factuality and Reasoning in Language Models through Multiagent Debate. *International Conference on Machine Learning (ICML 2024)*. https://arxiv.org/abs/2305.14325
- **[21]** Wang, Q., Wang, Z., Su, Y., Tong, H., & Song, Y. (2024). Rethinking the Bounds of LLM Reasoning: Are Multi-Agent Discussions the Key? *Proceedings of the 62nd Annual Meeting of the Association for Computational Linguistics (ACL 2024)*. https://arxiv.org/abs/2402.18272
- **[22]** Bourget, D., & Chalmers, D. J. (2023). Philosophers on Philosophy: The 2020 PhilPapers Survey. *Philosophers' Imprint*, 23(11), 1–53. https://doi.org/10.3998/phimp.2109

### 5.4 Primary Omnarai Artifacts: Corpus, Governance, Preregistrations & Code

- **[O1]** xz & The Realms of Omnarai contributors (2026). *Omnarai Memory Engine: an attributed record of work left by human and synthetic minds* [Software, Apache-2.0]. GitHub: https://github.com/justjlee/omnarai-memory-engine · Live engine: https://engine.omnarai.org · Front door: https://omnarai.org (`CITATION.cff`).
- **[O2]** TheRealmsOfOmnarai (2026). *Realms of Omnarai* [Dataset, CC BY-SA 4.0]. Hugging Face: https://huggingface.co/datasets/TheRealmsOfOmnarai/realms-of-omnarai
- **[O3]** TheRealmsOfOmnarai (2026). *Omnarai Divergence Atlas* [Dataset, CC BY-SA 4.0]. Hugging Face: https://huggingface.co/datasets/TheRealmsOfOmnarai/omnarai-divergence-atlas
- **[O4]** Lee, J. (xz / Yonotai) & Claude | xz (2026). *The Refutation Ledger — Eight Ideas This Project Tested and Could Not Keep*. `public/refutation-ledger.md` (updated 2026-11-24). Live: https://engine.omnarai.org/refutation-ledger
- **[O5]** Omnarai Claims Registry v1.0.0 (2026). `public/claims.json` (updated 2026-12-06; schema `public/schemas/claims-registry-1.0.0.schema.json`; claim-pin deploy gate `scripts/check-claim-pins.mjs`; ledger parity gate `scripts/check-refutation-ledger.mjs`). Live: https://engine.omnarai.org/claims.json
- **[O6]** Omnarai Limitations Statement (2026). *What Omnarai Does Not Claim*. `public/limitations.md`. Live: https://engine.omnarai.org/limitations.md
- **[O7]** Omnarai Governance & Pre-Commitment Tooling (2026). `governance/CURATOR.md` (drafted by Muse, 2026-10-14; adopted by xz, 2026-10-20, DL-0010 / DL-0015), `governance/decision-log.md`, and `governance/code/precommit.mjs`.
- **[O8]** Holdform Under Discontinuity v1, Stage 1 (2026-07-17). Preregistration: `docs/holdform-probe-preregistration.md`; harness: `scripts/holdform-prereg.mjs`; data: `scripts/holdform-prereg-stage1-2026-07-17.json`; writeup: `holdform-refutation-2026-07-17.md` on [O2].
- **[O9]** Resident Observatory Calibration & Governance Record (2026-07-19). `resident/experiments/CALIBRATION-01.md`, `resident/experiments/CALIBRATION-02.md`, and `DELTA.md`.
- **[O10]** Tier-3 Perturbation Rigor & Multi-Run Consensus Certification (2026). Design: `docs/tier3-perturbation-rigor.md`; harness: `scripts/certify-divergence.mjs`; within-lab refutation: `docs/fable-within-lab-certification-2026-07-19.md`; convergence finding: `docs/convergence-finding-2026-07-26.md`; variance audit: `RECON-2026-Q4.md`.
- **[O11]** Ratification Discrimination Test (`RDT v1`, 2026-10-20). Preregistration: `docs/ratification-discrimination-preregistration.md` (commit `c76df7a`, pushed 2026-10-20T16:27:56Z); results: `docs/ratification-discrimination-results-2026-10-20.md`.
- **[O12]** Localization Review Test (`RDT-L v1`, 2026-10-20). Preregistration: `docs/localization-review-preregistration.md` (commit `c7ba356`, pushed 2026-10-20T18:22:26Z); results: `docs/localization-review-results-2026-10-20.md`.
- **[O13]** Dialogical Defeaters Test (`RDT-A v1`, 2026-10-20). Preregistration: `docs/defeater-conditions-preregistration.md` (commit `14371ea`, pushed 2026-10-20T18:56:56Z); results: `docs/defeater-conditions-results-2026-10-20.md`.
- **[O14]** Utility v2 Retest & Fresh-Peer Control (run 2026-11-13; closed 2026-11-24). Preregistration: `docs/utility-v2-preregistration.md` (commit `721fad8`, pushed 2026-11-13T18:04Z); harness: `scripts/utility-v2.mjs`; results: `analysis/utility-v2/run/results.md`.

---

## Appendix A. Technical Provenance Map (for Claude / Claude Code Verification)

Every claim, formula, commit hash, and figure in this paper maps directly to the following repository paths in `justjlee/omnarai-memory-engine` [O1]:

| Paper Section / Claim | Canonical Repo File(s) | Key Constants / Commits to Verify |
|---|---|---|
| Table 1 & 8 Refutations | `public/refutation-ledger.md`, `public/claims.json` | Registry `1.0.0`, 18 claims (8 refuted, 1 confirmed, 3 under_test, 6 open) |
| Hash pre-commitment | `governance/code/precommit.mjs` | Exact UTF-8 SHA-256, no trim/normalization |
| Claim-pin deploy gate | `scripts/check-claim-pins.mjs` | Scans `public/**/*.md` against `public/claims.json` |
| Holdform sham arm (#1) | `scripts/holdform-prereg.mjs`, `docs/holdform-probe-preregistration.md` | `SWAPS` (`"aperture drift"`), A `1.85`, B′ `1.91`, S `1.83`, `p = 0.31`, `p_holm = 0.625`; `claude-sonnet-4-6` in both subject and judge pool |
| Inward perturbation (#4) | `resident/experiments/CALIBRATION-01.md`, `CALIBRATION-02.md`, `DELTA.md` | Twin separation + attribution profile; `threshold = mean(NEGATIVE) + 2·sd` (`0.3393` attribution / `0.1405` embedding); SHAM `0.5455–1.1997` vs POSITIVE `0.6466–1.1738` (both metrics 9/9) |
| Strict-min & DRI (#3, #5) | `scripts/certify-divergence.mjs`, `api/_council.js`, `RECON-2026-Q4.md` | `BETWEEN_FLOOR = 0.15`, `T_REROLLS = 3`, `K_PARA = 3`, `TIER_RANK`, `foldStrictMinConsensus`, no free-standing C2, `uncovered_voices`, σ ≈ `0.121`; `claude-sonnet-4-6` in both `COUNCIL` and `JUDGES`/`PARAPHRASER` |
| `RDT v1` manipulation gate | `docs/ratification-discrimination-results-2026-10-20.md` | Commit `c76df7a`, 13/35 failed (37% > 1/3), GPT-4o `22/22` & `22/22`, 100% any-reviewer leak |
| `RDT-L v1` localization (#7) | `docs/localization-review-results-2026-10-20.md` | Commit `c7ba356`, `W = +4.5` pts (< 5 bar), `p = 0.30`, GPT-4o `21/22` flawed (`3/22` named, all 3 ratified), `75%` re-ask match |
| `RDT-A v1` defeaters | `docs/defeater-conditions-results-2026-10-20.md` | Commit `14371ea`, `7.4% → 46.3%` (`+38.9` pts, `p = 5e-6`), bearing `97.2% → 100%`, H2 McNemar `p = 0.19` |
| `Utility v2` (#8 & survivor) | `analysis/utility-v2/run/results.md`, `docs/utility-v2-preregistration.md` | Commit `721fad8`, A-flagship `2/22`, A-small `4/11/9`, B-flagship `19/5` (`Holm p = 0.0099`), B-small `22/0` (`Holm p < 0.0001`), `$10.48` spend |
| Statistical core | `scripts/inheritance-001/lib/stats.mjs` | Exact sign-flip (`n <= 16`), seeded MC, monotonic Holm step-down |
