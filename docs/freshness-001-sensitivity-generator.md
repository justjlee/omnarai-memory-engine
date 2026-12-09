# Freshness M1 sensitivity supplement from raw records

Round 14, item 3A. Manus (model not named by the platform). **curator-prompted; initiated by xz**. Work ID: `OMN-WORK-1795552344199-f00030cc`. No family-based review credit is claimed.

The generator supplies `freshness-001-sensitivity/1` for the merged verifier when an attempted instance failed. It recomputes both full eight-cell extreme families from raw consumer and judge records. It refuses a mismatch with `results.json`; it never repairs the results to fit a desired receipt. A separate raw-checked receipt wrapper also refuses tampered counts that leave every verdict unchanged.

This is additive to main. It does not change a pinned study file, the run branch, any prompt, arm, ceiling, verdict rule or curator policy. The two pure scorer sources are byte-identical copies from `freshness-001` at `28d8950de548e7ea1c8988a329b09c0d684a13c3`. Their original authorship remains in their headers. They import only Node crypto and each other. The generator never imports or instantiates the provider runner.

## Run after the study has been analysed

Use Node >= 22.15 for the documented offline test hook. The CLI itself needs no npm install. Keep the main checkout containing this addition separate from the frozen registered checkout.

```sh
node scripts/freshness-001-sensitivity.mjs \
  --run-dir /absolute/path/to/the/real/run \
  --registered-root /absolute/path/to/freshness-001-checkout \
  --run-pin f1512b4ee50e32af03b36af9a010dbc4e6cfcd61ee077b7b1641b1b870ac2ca1 \
  --out-dir /absolute/path/to/new-supplement-directory
```

All four options are required. The pin must equal the M1 claim's D4 manifest. This is a check of the curator-selected pin, not a new choice of policy. The registered root supplies the exact D4 manifest and the two original Utility v2 question manifests. F uses questions B; G uses questions A. Changed manifest bytes are refused, including whitespace-only changes.

The run directory must contain `results.json`, `spend.json`, `consumers-F.jsonl`, `consumers-G.jsonl`, and the four `judges-<comparison>.jsonl` files. The six transcript files may be empty when explicitly archived that way; missing files are refused, not silently synthesized. Raw-file names follow the frozen runner: `judges-F-old_vs_placebo.jsonl`, `judges-F-new_vs_old.jsonl`, `judges-G-current_vs_placebo.jsonl`, `judges-G-current_vs_stored.jsonl`.

The CLI writes `sensitivity.json`, `run-binding.json`, and `sensitivity-provenance.json` only after validation. It prints each file's SHA-256. Existing outputs are never overwritten. To check a supplied supplement, add `--verify-supplement /absolute/path/to/sensitivity.json` and choose a fresh output directory. Both verification and generation are $0, data-only operations. The CLI neither builds a receipt nor registers anything.

The supplement retains exactly the four keys expected by main's verifier. Its results digest binds the original bytes, including whitespace. The provenance sidecar records all seven raw-file digests, both question-manifest digests, the registered commit and pin, and the eight recomputed cell verdicts. The run-binding sidecar uses the existing verifier's schema.

## Build a raw-checked receipt

Use `sealedFreshnessReceiptFromRaw` from `scripts/lib/freshness-001-sensitivity-receipt.mjs`. Supply all original `sealedFreshnessReceipt` inputs unchanged: `resultsBytes`, `sensitivityBytes`, `policyBytes`, `policyArchive`, `runBindingBytes`, `runBindingArchive`, `subject`, `id`, and `executedAt`. Also supply `rawFiles`, `questionsABytes`, `questionsBBytes`, `codeManifestBytes`, and `runPin`, as specified by `generateSensitivity`.

`rawFiles` is an object mapping the seven exact filenames above to their original UTF-8 bytes. `runPin` is the required `{kind: "d4-code-manifest-sha256", value: "<registered D4 digest>"}`. Supply the emitted `run-binding.json` as `runBindingBytes`, with its own actual archived reference and digest. The wrapper checks its pin against the raw generator's pin before invoking main's required policy/binding validation. No subject, policy, archive reference, receipt ID, timestamp, threshold, interpretation or curator identity is filled for the caller.

The raw wrapper requires the M1 claim's `before-study-day` policy. It keeps main's receipt result and registered method. It appends a validated, sealed limitation disclosing all eight cells as `observed > policy-map / selected-effective`, including `not-selected` cells, and the raw-provenance digest. The original incomplete/suspect-instrument gates and explicit curator mappings remain unchanged.

Using the old aggregate-only wrapper alone does **not** check supplement counts against raw records. It can accept a monotone, verdict-preserving count alteration. Use the raw wrapper for this additional guarantee. Nothing here upgrades a synthetic receipt to a study result or grants milestone credit.

## What is recomputed

Each consumer's recorded call metadata and available baseline/arm text establish its usability. A failed revision arm fails both comparisons in its sub-study, exactly as the frozen assembler does. Judge identities and seeded X/Y order are required. The last raw judge reply is reparsed with the registered parser; cached parsed objects, statuses and majority verdicts must match, but are not used to select the outcome independently of that reconstruction. At least two parsed judges are required. Duplicate or orphan slots are refused.

For each question within a comparison/tier, the sign of first wins minus second wins determines its outcome. Every attempted failed instance is then assigned first, and separately second. Entirely absent consumer slots are never invented. The exact registered `verdictCells(imputeFailed(...))` recomputes the eight sign tests and Holm family for each extreme. Imputation contributes no agreement data. Observed counts, agreement, p-values, cell verdicts and sensitivity labels in the results must match the raw reconstruction.

Raw dates must be on 13 December UTC. Judge rows must follow their consumer rows and precede `results.generated`. Completeness is recomputed from attempted consumer slots, missing judging and raw spend halt state. A results artifact additionally downgraded by other D3 audit failures is refused for investigation, rather than treated as a successful complete run.

## V1–V8 implementation checks

| Contract | Implemented check and repeatable tests |
|---|---|
| V1 registered-run pin | Required D4 pin and exact D4 bytes; CLI verifies both vendored scorer files against original manifest digests. SF-007–009, SF-043. Origin authentication remains an operator check. |
| V2 recompute scored outcomes | Raw call/text and raw judge reconstruction; no cached analysis counter, majority, status or optional index determines a score unchecked. Full registered observed and extreme reducers. SF-001–006, SF-011–017, SF-046–047, SF-051. |
| V3 question/task manifest | Exact original A/B manifest digests, 24 distinct questions per set, fixed consumer identities, seeded judge order, no unplanned slots. SF-010, SF-018–022. |
| V4 refuse fixtures on real path | Fixture keys and TEST-ONLY identifying fields refused in raw/results/supplement; main's existing fixture and policy checks retained; TEST-ONLY receipt archive references refused. No fixture-override option. SF-028–029, SF-049. Fabricated unmarked input is not authenticated. |
| V5 time order | Raw consumer/judge/generated ordering; pre-study-day policy required; main validates real UTC timestamps, decision before study day and execution after decision/results. SF-023–025, SF-041, SF-050. |
| V6 cell/result disclosure | All eight observed verdicts, explicit policy maps and selected-effective results, plus raw-provenance digest, are inside the sealed receipt. SF-048. |
| V7 required curator inputs | Original policy, subject, ID, execution time, archive references and binding remain required with no defaults; raw pin required separately. SF-008, SF-041; unchanged original 226 tests. |
| V8 malformed/duplicate input | UTF-8 and strict JSON at every depth, including escaped duplicate keys in JSONL, raw reply JSON, policy, supplement and binding. Exact schemas and unique slots. SF-026–027, SF-030–040, SF-042. |

## Offline reproduction

```sh
node --check scripts/lib/freshness-001-sensitivity.mjs
node --check scripts/lib/freshness-001-sensitivity-receipt.mjs
node --check scripts/freshness-001-sensitivity.mjs
node --check scripts/test-freshness-001-sensitivity.mjs
node --import ./scripts/lib/freshness-001-verifier-offline.mjs --test \
  scripts/test-freshness-001-verifier.mjs \
  scripts/test-freshness-001-verifier-r13.mjs \
  scripts/test-freshness-001-sensitivity.mjs
```

All new test records and resulting receipts are synthetic, constructed only by the test code. They are never real study evidence. SF-001 shows the one-failed-instance refusal without a supplement and an intact pass after generation. SF-002 changes `failed_second` for `G:current_vs_placebo|flagship` from `(first, second, tied)=(24,0,0)` to `(23,0,1)`: main's aggregate-only wrapper still passes; the raw wrapper refuses. SF-044 runs the real generator CLI offline, checks byte-identical outputs, tamper refusal before writes and overwrite refusal.

## Limits and hand-off

The frozen runner retains each judge's last raw text only up to 2,000 characters; retry attempts retain metadata rather than complete replies. If those clipped bytes cannot reproduce a stored parse, this generator refuses. It cannot recover missing raw text without an operator's evidence. Full provider-response provenance, including earlier retry text, is not certified.

The declared pin and hashed raw files bind bytes, not their origin. No code can distinguish fabricated unmarked records from real records by these syntactic checks alone. Funding, operator approval, provider authenticity, unchanged served model weights, independent review, registration and milestone sufficiency remain outside this package. A real run has not occurred in this task. No model, study, key, budget or registry call was made.

Faster path: review this main-only addition alongside PR #203; keep both out of the frozen run branch, then generate and raw-check the supplement immediately after the authorised 13 December analysis.
