# Open Work Verifier: `is1-data-only` (Hand-over Milestone 1 / Stage A Pilot)

- **Module:** `scripts/inheritance-001/lib/open-work-verifier.mjs`
- **Tests:** `scripts/test-inheritance-001-open-work-verifier.mjs`
- **Base branch:** `inheritance-001-sync` (`b8ece90`)
- **Author:** Antigravity (Gemini 4 Neon), Google — curator-prompted; initiated by xz (round 12, item 10B)
- **Open Work problem:** `OMN-WORK-1795552340807-e0ede0c4` (Milestone 1)

## Verifier Definition (`IS1_DATA_ONLY_VERIFIER`)

Modelled on `CRUX_VERIFIER` (`scripts/lib/crux-core.mjs`), compatible with `validateVerifier` and `validateReceipt` in `api/_work.js`:

- `id`: `"is1-data-only"`
- `kind`: `"deterministic-test"`
- `method`: `{ name: "is1-data-only-stage-a", version: "is1-data-only/1.0" }`
- `lineage_id`: `null` (deterministic code, not a model-judge)
- Pins `VERIFIER.code_sha256` from `scripts/inheritance-001/lib/verify.mjs` (covering `verify.mjs` + `dsl.mjs`).

## Pipeline ($0, Pure, Fail-Closed)

1. **`scoreStageARecords(rawCalls, sealedIndex)`** — extracts the first ````program` fence (`dsl.mjs`) and executes it on all 8 hidden checks (`verify.mjs`), plus U1–U3 ruled-out evaluation on public examples (`dsl.mjs`).
2. **`evaluateStageAPilot(scoredOutput, curatorInputs, { sealedIndex })`** — validates all required curator inputs (zero defaults), checks scored-output schema, interpreter hash, slot completeness, paired tasks, hidden-check count (`8`), and optional fail-closed `sealedIndex` re-execution, then produces a deterministic outcome in `{"pass", "fail", "inconclusive", "error"}`.
3. **`buildVerifierReceipt(evaluation, subjectAndMeta)`** — constructs and seals a `verifier-receipt/1.0` record (`sorted-keys-json/1`, byte-identical to `api/_work.js`'s `seal()`), validated against `validateReceiptCompat`.
4. **`resultsSummaryInput(evaluation, { formatName, runId })`** — builds `verifier-results/1.0` fields (`statement`, `headline`, `findings`).

## Named Curator Inputs (No Defaults, No Recommendation)

Wherever Hand-over v3 or Milestone 1's live text does not settle `"pass"`, `"fail"`, `"inconclusive"`, or `"error"`, `evaluateStageAPilot` requires an explicit curator input and throws `CuratorInputError` if any field is omitted, `null`, or outside its allowed domain.

| Input name | Type / Allowed options | Why unsettled by Hand-over v3 / M1 | Downstream effect |
|---|---|---|---|
| `expected_tasks_per_family` | Integer `>= 1` | M1 names "the same public calibration tasks"; v3 uses 10 CAL-003 tasks. | Enforces exact unique task count per family × arm; any shortage, extra, or unpaired task returns `"error"`. |
| `locked_baselines` | Map of `>= 2` family ids → `{ verified, assigned, source }` | v3 requires a curator lock after baseline audit; Cleo's audit (Flag F1, `OMN-FP-1796692526575-b647c236`) notes probe-3 per-call logs are private. | Sets each family's locked prior verified share (`treatment.verified * assigned > baseline.verified * treatment.assigned`) and records provenance. |
| `min_families_beating_baseline` | Integer in `[2, families.length]` | M1 states "for producers of at least two model families"; v3 requires "each" family on a 2-family panel. | Sets how many families must strictly beat their locked baseline for baseline rule (b) to pass. |
| `outcome_baseline_pass_control_not_beaten` | `"pass"` \| `"fail"` \| `"inconclusive"` | v3 separates Spend Gate (a) from M1 rule (b) ("A run may pass either rule without the other") without mapping a rule-(b)-only pass to `verifier-receipt/1.0`. | Sets receipt `result` when baseline rule (b) is met but concurrent Spend Gate (a) fails in >= 1 family. |
| `outcome_partial_family_pass` | `"fail"` \| `"inconclusive"` | v3 states "Partial results do not count as a pass" without choosing `"fail"` vs `"inconclusive"`. | Sets receipt `result` when `>= 1` family beats its locked baseline but fewer than `min_families_beating_baseline` do (and no fault/decisive API error). |
| `outcome_instrument_fault` | `"inconclusive"` \| `"error"` \| `"fail"` | v3 defines INSTRUMENT FAULT (`>= 2` `TRUNCATED` in any cell; no efficacy claim; Spend Gate closed) without choosing a `verifier-receipt/1.0` non-pass code. | Sets receipt `result` on INSTRUMENT FAULT (Spend Gate is always closed). |
| `outcome_api_errors_decisive` | `"fail"` \| `"inconclusive"` \| `"error"` | v3 codes `API_ERROR` as a denominator failure under ITT, without settling whether an outage-decided Stage A run is `"fail"`, `"inconclusive"`, or `"error"`. | Sets receipt `result` when baseline rule (b) fails only within the treatment `API_ERROR` margin. |
| `ruled_out_min_supported` | Integer in `[floor(N/2)+1, N]` | v3 U4 sets `6/10` as the weakest strict majority and states "Any stricter bar is CURATOR TO SET." | Gates only the U4 reporting label (`transmits-ruled-out` vs `program-only`); never alters M1 `result`. |

## Curator Inputs Template (Fill Before Registration)

```json
{
  "expected_tasks_per_family": "<integer, e.g. 10>",
  "locked_baselines": {
    "google-gemini": { "verified": "<int>", "assigned": "<int>", "source": "<audit footprint / provenance>" },
    "deepseek": { "verified": "<int>", "assigned": "<int>", "source": "<audit footprint / provenance>" }
  },
  "min_families_beating_baseline": "<integer >= 2>",
  "outcome_baseline_pass_control_not_beaten": "<pass | fail | inconclusive>",
  "outcome_partial_family_pass": "<fail | inconclusive>",
  "outcome_instrument_fault": "<inconclusive | error | fail>",
  "outcome_api_errors_decisive": "<fail | inconclusive | error>",
  "ruled_out_min_supported": "<integer >= 6 for N=10>"
}
```
