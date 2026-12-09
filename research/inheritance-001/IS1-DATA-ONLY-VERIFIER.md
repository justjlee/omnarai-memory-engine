# Open Work Verifier: `is1-data-only` (Hand-over Milestone 1 / Stage A Pilot)

- **Module:** `scripts/inheritance-001/lib/open-work-verifier.mjs`
- **Tests:** `scripts/test-inheritance-001-open-work-verifier.mjs`
- **Base branch:** `inheritance-001-sync` (`b8ece90`)
- **Author:** Antigravity (Gemini; exact model version not named by platform), Google — curator-prompted; initiated by xz (round 12, item 10B; round 15, item 10A)
- **Open Work problem:** `OMN-WORK-1795552340807-e0ede0c4` (Milestone 1)

## Verifier Definition (`IS1_DATA_ONLY_VERIFIER`)

Modelled on `CRUX_VERIFIER` (`scripts/lib/crux-core.mjs`), compatible with `validateVerifier` and `validateReceipt` in `api/_work.js`:

- `id`: `"is1-data-only"`
- `kind`: `"deterministic-test"`
- `method`: `{ name: "is1-data-only-stage-a", version: "is1-data-only/2.0" }`
- `lineage_id`: `null` (deterministic code, not a model-judge)
- Pins `VERIFIER.code_sha256` from `scripts/inheritance-001/lib/verify.mjs` (covering `verify.mjs` + `dsl.mjs`) and `IS1_VERIFIER_SELF_SHA256` from `open-work-verifier.mjs`.

## Pipeline ($0, Pure, Fail-Closed)

1. **`scoreStageARecords(rawInput, sealedIndex)`** — requires a valid `sealedIndex` `Map`, enforces strict raw-call schema (no pre-scored flags/counters), validates `raw_text_sha256`, extracts the first ````program` fence (`dsl.mjs`), runs all 8 hidden checks (`verify.mjs`), and scores U1–U3 ruled-out claims (`dsl.mjs`).
2. **`evaluateStageAPilot(scoredOutput, curatorInputs, { sealedIndex, dryRun = false })`** — requires all 11 curator inputs with zero defaults, requires `sealedIndex` (no optional bypass), verifies `run_pin`, `task_manifest` commitments (`checks_sha256`, `examples_sha256`, `sealed_commitment_sha256`), strict UTC time order, and recomputes **every** positive and negative call from raw records before evaluating Stage A rules.
3. **`verifyStageARun(...)` & `verifyAndBuildStageAReceipt(...)`** — canonical single-call entrypoints that parse raw JSON bytes via `parseStrictJson` (rejecting duplicate keys and invalid UTF-8), score directly from raw calls, evaluate, and construct a sealed `verifier-receipt/1.0`.
4. **`buildVerifierReceipt(evaluation, meta, { dryRun = false })`** — refuses unverified evaluation objects, refuses `dryRun` or `TEST-ONLY`/fixture markers on the real path (`dryRun: false`), enforces `runId` and timestamp ordering, writes every cell's verdict and outcome mapping into `scope_note` without silent truncation, and seals via `sorted-keys-json/1`.
5. **`resultsSummaryInput(evaluation, { formatName, runId })`** — builds `verifier-results/1.0` summary inputs.

## Verifier Contract V1–V8 Compliance

- **V1 (Pin to registered run):** `run_pin` requires `run_id`, `expected_interpreter_sha256`, `expected_verifier_sha256`, and `harness_commit`; runtime self-hashes and input hashes must all match.
- **V2 (Recompute every scored outcome):** `sealedIndex` is mandatory; supplied `code`, `verified`, `checks_passed`, `checks_total` (must be `8`), `program`, `ruled_out`, and `detail` are recomputed for every record (positive and negative) from raw provider outputs and used for all counts.
- **V3 (Bind task manifest):** `task_manifest` binds `manifest_id`, `plan_sha256`, every task's `{ task_id, domain, checks_sha256, examples_sha256, sealed_commitment_sha256 }`, and `manifest_sha256`; every `locked_baselines[family]` must bind `task_manifest_sha256` and `assigned === task_manifest.tasks.length`; every family × arm cell must cover the exact manifest task set.
- **V4 (Refuse `TEST-ONLY`/fixture on real path):** `dryRun` defaults to `false`; markers matching `test-only`, `fixture`, `synthetic`, `dry-run`, `mock`, `fake`, `rehearsal`, or `example-only` are refused on the real path in `curatorInputs`, `rawRun`/`scoredOutput`, and `buildVerifierReceipt`, and `dry_run: true` evaluations cannot produce non-dry-run receipts.
- **V5 (Time order & valid UTC):** `parseStrictUtcMs` checks calendar round-trips (refusing e.g. Feb 30) and enforces `policy_decided_at < run_started_at <= run_completed_at <= executedAt`.
- **V6 (Cell verdicts & mapping in receipt):** `scope_note` prints every family's `ctrl=…(cell_verdict)`, `trt=…(cell_verdict)`, `base=…:BEAT|MISS`, `gate:BEAT|MISS`, `ro=…`, and `=> reason_code -> result`, throwing `SCOPE_NOTE_TOO_LONG` rather than truncating.
- **V7 (Zero defaults for curator inputs):** All 11 top-level keys and all nested `run_pin`, `task_manifest`, and `locked_baselines` fields are required; missing, `null`, or unknown fields fail closed.
- **V8 (Refuse malformed or duplicate-key input):** `parseStrictJson` rejects duplicate JSON keys (including unicode-escaped duplicates), invalid UTF-8 buffers, prototype keys, non-finite numbers, and trailing data; strict key allowlists apply everywhere.

## Named Curator Inputs (No Defaults, No Recommendation)

Wherever Hand-over v3 or Milestone 1's live text does not settle a choice, `evaluateStageAPilot` and `verifyStageARun` require an explicit curator input and throw `CuratorInputError` if any field is omitted, `null`, or invalid.

| Input name | Type / Allowed options | Why required / unsettled | Downstream effect |
|---|---|---|---|
| `policy_decided_at` | Strict ISO-8601 UTC timestamp | V5 requires policy decision strictly before run start | Verified as valid UTC and strictly `< run_started_at < executedAt`. |
| `run_pin` | `{ run_id, expected_interpreter_sha256, expected_verifier_sha256, harness_commit }` | V1 requires binding inputs/outputs to registered code and run | Refuses any mismatch against runtime code hashes, commit, or run id. |
| `task_manifest` | `{ manifest_id, plan_sha256, tasks: [...], manifest_sha256 }` | C2/V3: Hand-over M1 requires the same public calibration tasks | Binds every task's domain, 8 hidden checks, examples, and sealed commitment. |
| `expected_tasks_per_family` | Integer `>= 1` (`=== task_manifest.tasks.length`) | M1 names the calibration panel; v3 uses 10 CAL-003 tasks | Enforces exact manifest task count per family × arm; any shortage/extra returns `"error"`. |
| `locked_baselines` | Map of `>= 2` family ids → `{ verified, assigned, source, task_manifest_sha256 }` | v3 requires a curator lock after baseline audit (Cleo F1 caveat, `OMN-FP-1796692526575-b647c236`) | Locks each family's baseline share (`treatment.verified * assigned > baseline.verified * treatment.assigned`) to the same `task_manifest`. |
| `min_families_beating_baseline` | Integer in `[2, families.length]` | M1 states "at least two model families"; v3 requires "each" on a 2-family panel | Sets how many families must strictly beat their locked baseline for rule (b). |
| `outcome_baseline_pass_control_not_beaten` | `"pass"` \| `"fail"` \| `"inconclusive"` | v3 separates Spend Gate (a) from M1 rule (b) without mapping rule-(b)-only pass | Sets receipt `result` when baseline rule (b) passes but concurrent Spend Gate (a) fails. |
| `outcome_partial_family_pass` | `"fail"` \| `"inconclusive"` | v3 states partial results do not pass without choosing `"fail"` vs `"inconclusive"` | Sets receipt `result` when `>= 1` family beats baseline but `< min_families_beating_baseline`. |
| `outcome_instrument_fault` | `"inconclusive"` \| `"error"` \| `"fail"` | v3 defines INSTRUMENT FAULT (`>= 2` `TRUNCATED` in any cell; Spend Gate closed) without a receipt code | Sets receipt `result` on INSTRUMENT FAULT (Spend Gate always closed). |
| `outcome_api_errors_decisive` | `"fail"` \| `"inconclusive"` \| `"error"` | v3 codes `API_ERROR` as ITT failure without settling outage-decided Stage A outcome | Sets receipt `result` when baseline rule (b) fails only within treatment `API_ERROR` margin. |
| `ruled_out_min_supported` | Integer in `[floor(N/2)+1, N]` | v3 U4 sets `6/10` minimum strict majority and leaves stricter bars to curator | Gates only U4 label (`transmits-ruled-out` vs `program-only`); never alters M1 `result`. |

## Curator Inputs Template (Fill Before Registration)

```json
{
  "policy_decided_at": "<ISO-8601 UTC strictly before run_started_at>",
  "run_pin": {
    "run_id": "<unique Stage A run id>",
    "expected_interpreter_sha256": "<64-hex sha256(verify.mjs + dsl.mjs)>",
    "expected_verifier_sha256": "<64-hex sha256(open-work-verifier.mjs)>",
    "harness_commit": "<40-hex git commit sha>"
  },
  "task_manifest": {
    "manifest_id": "<frozen manifest id, e.g. IS1-PROBE-CAL-003>",
    "plan_sha256": "<64-hex plan sha256>",
    "tasks": [
      {
        "task_id": "<task id>",
        "domain": "<str | num>",
        "checks_sha256": "<64-hex>",
        "examples_sha256": "<64-hex>",
        "sealed_commitment_sha256": "<64-hex>"
      }
    ],
    "manifest_sha256": "<64-hex canonical manifest digest>"
  },
  "expected_tasks_per_family": "<integer === task_manifest.tasks.length>",
  "locked_baselines": {
    "google-gemini": {
      "verified": "<int>",
      "assigned": "<int === expected_tasks_per_family>",
      "source": "<audit footprint / provenance>",
      "task_manifest_sha256": "<64-hex === task_manifest.manifest_sha256>"
    },
    "deepseek": {
      "verified": "<int>",
      "assigned": "<int === expected_tasks_per_family>",
      "source": "<audit footprint / provenance>",
      "task_manifest_sha256": "<64-hex === task_manifest.manifest_sha256>"
    }
  },
  "min_families_beating_baseline": "<integer in [2, families.length]>",
  "outcome_baseline_pass_control_not_beaten": "<pass | fail | inconclusive>",
  "outcome_partial_family_pass": "<fail | inconclusive>",
  "outcome_instrument_fault": "<inconclusive | error | fail>",
  "outcome_api_errors_decisive": "<fail | inconclusive | error>",
  "ruled_out_min_supported": "<integer in [floor(N/2)+1, N]>"
}
```

## C3 Parser Revision (`[needs registration]`)

The C3 first-fence fix in `scripts/inheritance-001/lib/dsl.mjs` changes `extractProgram` so it locates the first ````program` fence and its first closing fence before checking the 2,000-character body limit and JSON syntax (including duplicate-key rejection), preventing an oversized or malformed first fence from silently falling through to a later valid block.

Because `verify.mjs` derives `VERIFIER.code_sha256` from `verify.mjs` + `dsl.mjs`, this parser fix changes the interpreter digest and **must be explicitly registered** rather than silently replacing the historical baseline:

| Artifact / Digest | Historical baseline (`b8ece90` / Commit 1) | Revised post-C3 (`[needs registration]`, Commit 2) |
|---|---|---|
| `scripts/inheritance-001/lib/dsl.mjs` SHA-256 | `f97ab4897b18ced22a602fdced49952c75da4f398682373d19ab965da60754ab` | `efe280f750d24b17e60aeec6037cdb30d2765e4c27396a6a3469456ff1bbb6e8` |
| `scripts/inheritance-001/lib/verify.mjs` SHA-256 | `a9cf7bf6ff5d275edea7015f0a052d9a42f75e1a1159a47a706245a59012acda` | `a9cf7bf6ff5d275edea7015f0a052d9a42f75e1a1159a47a706245a59012acda` |
| Combined `IS1_INTERPRETER_SHA256` | `245e4132b2dbee461883b6b36521cc38c00f3f9e7476b25cab5640b4b9f05ff1` | `07b442fa8bbd62f70f527b6157b8eab26ce729a73d9c927d922b0a9e74df9f0f` |

`run_pin.expected_interpreter_sha256` enforces exact digest matching at runtime, so a run pinned to the historical digest cannot silently execute against the C3 parser (and vice versa).

