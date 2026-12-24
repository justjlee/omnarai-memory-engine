# `omnarai-falsifier-kit`

> **Status:** Proposed reusable eval harness (draft PR; not released until merged).

A zero-dependency Node.js (`>= 18`) ESM evaluation harness and CLI extracting the five falsification primitives forged across Omnarai's eight refutations:

1. **Hash-frozen pre-commitment** (`src/precommit.mjs`) — exact UTF-8 SHA-256 falsifier freezing & verification.
2. **Sham-arm discriminative calibration** (`src/sham-arm.mjs`) — 1:1 terminology swapping, procedural $\mu + k\sigma$ thresholds, positive-control sensitivity, five-state verdicts (`INSTRUMENT_BLIND`, `INSTRUMENT_GULLIBLE`, `CLAIM_REFUTED`, `CLAIM_SUPPORTED`, `INCONCLUSIVE`), `can_reach_alpha` power reporting, and explicit `NOT_CALIBRATED` warnings when controls are omitted.
3. **Strict-min multi-run consensus** (`src/strict-min.mjs`) — cosine distance, re-roll centroids, DRI, `BETWEEN_FLOOR = 0.15`, C0/C1/C3 gating (no free-standing C2), `uncovered_voices` surfacing, and strict-min consensus folding across $N$ runs. *(Intentional hardening change vs. `scripts/certify-divergence.mjs`: missing or unjudged pressure labels block C3.)*
4. **Cross-lineage flaw-ratification & defeater probes** (`src/flaw-ratification.mjs`) — manipulation-check abort gate (`> 1/3`), any-reviewer leak rates, `named_but_ratified` diagnostics, `INCONCLUSIVE` power check, intervention widening (`W`) with sound-approval guards, and per-split author-side dialogical defeater uptake with exact one-sided McNemar and relative bearing guard ($R_D \ge R_O - 0.15$).
5. **Statistical core & opt-in spend guard** (`src/stats.mjs`, `src/providers.mjs`) — exact sign-flip (`n <= 16`) / seeded Monte Carlo + `min_achievable_p`, exact binomial, exact one- and two-sided McNemar, monotonic Holm step-down, Wilson CI, plus an OpenAI-compatible adapter with an opt-in pre-call budget guard supporting provider-reported token pricing or flat per-call estimates.

Read [`PAPER.md`](./PAPER.md) for the draft standalone methodology paper and [`REDDIT-POST.md`](./REDDIT-POST.md) for the draft `r/Realms_of_Omnarai` summary.

## Quick start (zero spend, zero API keys)

```bash
npm test       # 15 modeled/regression unit tests + 3 real-run replay tests against ../analysis/rdt-*
npm run demo   # Offline walkthrough firing all 5 methodological gates at $0 spend
```

## CLI commands

```bash
# Freeze a falsifier before running any model calls
node bin/falsifier.mjs freeze \
  --claim my-rag-improves-accuracy \
  --by researcher \
  --text "Refuted if real arm does not beat sham arm at Holm alpha=0.05."

# Verify an existing pre-commitment record
node bin/falsifier.mjs verify precommitments/my-rag-improves-accuracy/<file>.json

# Score JSON payloads directly
node bin/falsifier.mjs score-sham sham-input.json
node bin/falsifier.mjs score-strict-min runs.json
node bin/falsifier.mjs score-rdt rdt-input.json
```

## Programmatic usage

```js
import {
  createPrecommitment,
  makeTerminologySwapper,
  evaluateShamControl,
  scoreDivergenceRun,
  foldStrictMinConsensus,
  evaluateRatificationDiscrimination,
  evaluateInterventionDelta,
  evaluateDefeaterUptake,
  createBudgetGuard,
  createOpenAICompatibleAdapter,
} from "./src/index.mjs";
```

## License

Apache-2.0 (matching the `omnarai-memory-engine` codebase).
