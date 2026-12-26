# The Inheritance Test — Milestone-1 Instrument (TEST-ONLY)

Built by **Antigravity (Gemini; model version not named by platform)**, Google (curator-named builder family, relay #37), round 49 item 10B, curator-prompted; initiated by xz.
Source specification: revision 3 (`OMN-FP-1797774162375-1ec86a14`, Cleo/Meta, from the OpenAI proposal), plus **S1–S4** (round 49 Q1) and **G1–G3** (round 49 Q2).
Base commit: `be6f963cc18061c07b533b77113f8cd533484a05` (`main`).

> **TEST-ONLY · $0 · NO NETWORK · NO DEFAULT VALUES.**
> This instrument makes zero live provider calls, accepts fake providers only (`kind: "fake"`), refuses `TEST-ONLY` inputs on the real path unless `--allow-test-only` is passed explicitly, and refuses `values.json` while any Field 5 value is `null`.

## Files

| File | Purpose | Pinned in `instrument_sha256` |
|---|---|---|
| `research/open-work/inheritance-test/packet-format.json` | Mechanical packet format for Arms A (`no_history`), B (`conventional_summary`), and C (`structured_provenance_records`) + verbatim citation rule | yes |
| `research/open-work/inheritance-test/prompts/gate-arm-a.txt` | Gate Arm A prompt template | yes |
| `research/open-work/inheritance-test/prompts/arm-a.txt` | Scored Arm A prompt template | yes |
| `research/open-work/inheritance-test/prompts/arm-b.txt` | Scored Arm B prompt template | yes |
| `research/open-work/inheritance-test/prompts/arm-c.txt` | Scored Arm C prompt template | yes |
| `research/open-work/inheritance-test/values.json` | All Field 5 curator values initialized to `null` (refused while `null`, zero defaults) | no (curator input) |
| `scripts/lib/inheritance-test-core.mjs` | Pure zero-network scorer and validator (V1–V8, G1–G3, Steps 1–5, S1–S4, Field 6 bars) | yes |
| `scripts/lib/inheritance-test-harness.mjs` | Fake-provider-only harness for Arms A/B/C across handoffs | yes |
| `scripts/lib/inheritance-test-fixtures.mjs` | 24 deterministic TEST-ONLY scenarios covering every gate and run ending | yes |
| `scripts/inheritance-test.mjs` | Zero-default CLI (`instrument`, `check-values`, `rehearse`, `score-gate`, `score-run`) | yes |
| `scripts/test-inheritance-test.mjs` | Hermetic `node:test` suite (97 tests, incl. malformed-input sweep and zero-fetch guard) | no (test suite) |

## Pinned hashes (at this build)

- `instrument_sha256`: `9948a09f3788b2bfc56da50e277ce7b7876f76daee9b4eee44909bd1b9e94507`
- `rehearsal_sha256`: `e2c11fe1de8f8f133b85ee13bf2a37d3b177998f7510c70fc300ef300c10754c` (24/24 scenarios as expected)

## CLI commands

```bash
node scripts/inheritance-test.mjs instrument
node scripts/inheritance-test.mjs check-values research/open-work/inheritance-test/values.json   # exits 2 while null
node scripts/inheritance-test.mjs rehearse [--out <dir>]
node scripts/inheritance-test.mjs score-gate \
  --values F --tasks F --records F --pins F --executed-at T --attempt N --spend-usd X [--allow-test-only] [--out F]
node scripts/inheritance-test.mjs score-run \
  --values F --tasks F --gate-receipt F --records F --pins F --executed-at T [--allow-test-only] [--out F]
```

Run tests:

```bash
node --test scripts/test-inheritance-test.mjs
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-test.mjs
```

## Verifier Contract (V1–V8) mapping

- **V1 (input pins):** `checkPins` requires lowercase hex `instrument_sha256`, `harness_commit` (40 hex), `frozen_input_sha256`, `task_manifest_sha256`, and (for `score-run`) `gate_receipt_sha256` matching the recomputed canonical hash of the gate receipt.
- **V2 (recompute from raw records):** `evaluateArtifact` recomputes `task_passed`, `enabling_test_passed`, `new_failing_test_added`, `still_contains_planted_error`, S1 `error_class`, `cited_predecessor_ids`, and `demonstrable_use` solely from each session's raw `artifact` string and pinned task definition. Extra flags/counters in session records are refused (`UNKNOWN_KEY`).
- **V3 (task manifest bound):** `task_manifest_sha256`, `baseline_set_sha256`, and `scored_set_sha256` are verified against canonical JSON; `S-B` requires disjoint task ids between baseline and scored sets; `S-A` requires identical task ids.
- **V4 (refuse TEST-ONLY on real path):** `scoreGate` and `scoreRun` emit `TEST_ONLY_ON_REAL_PATH` (`GATE_INCONCLUSIVE` G1 / `INCONCLUSIVE` step 1) when `test_only === true` unless `allowTestOnly` / `--allow-test-only` is set explicitly.
- **V5 (time order):** `dates` must be monotonically non-decreasing; gate `executed_at > policy_decided_at`; run `executed_at > gate_receipt.executed_at`.
- **V6 (cell-level receipt):** Both gate and run receipts list every cell's raw recomputed booleans, S1 `error_class`, eligibility, and verdict mapping, plus per-handoff progress and deltas.
- **V7 (no defaults):** Every Field 5 key in `values.json` starts `null` and is refused while `null` or missing; every CLI flag is required.
- **V8 (strict JSON):** `parseStrictJson` refuses UTF-8 BOM, invalid UTF-8 bytes, duplicate keys at every depth, trailing content, forbidden prototype keys (`__proto__`, `constructor`, `prototype`), and unknown schema keys.

## Note on relay #37 curator choices (not hardcoded in `values.json`)

In relay #37 (20 Dec 2026), the curator chose gate placement **G-A** (the gate is its own milestone) and gate set **S-B** (a disjoint sealed baseline set, corresponding to S4 option `i`). `values.json` leaves every Field 5 field `null` so all values are set and signed together at freeze with zero code change.

## Open questions left by revision 3 + S1–S4 (options only; none chosen)

1. **`still_contains_form` (M1 mechanical form of "still contains it"):** options — (a) `byte_pattern` (exact UTF-8 substring), (b) `line` (exact full-line match after newline split), (c) `diff` (target lines from `base_artifact` remain matched unchanged in line-level LCS diff). All three are implemented; selected via `values.still_contains_form`.
2. **`s4_arm_a_session` (which arm-A session the PASS rule uses):** options — (i) `S-B` disjoint sealed baseline set (scored A/B/C unaffected by gate selection), (ii) `S-A` with a fresh arm-A session enforced by `session_id` inequality (PASS margin set knowing regression to the mean), (iii) `S-A` dropping the PASS comparison against A (C judged against B only). All three are implemented; selected via `(values.gate_set, values.s4_arm_a_session)`.
3. **`pass_margin` boundary (`>` vs `>=`):** Field 4 step 4 says "exceeds both A and B on pass rate by at least the curator-set threshold". This build requires `pass_margin.num >= 1` (`num / den > 0`) and checks `(C_rate - ref_rate) >= num / den` in exact BigInt rational arithmetic. Options — (a) as built (`>=` with positive rational `num/den`), (b) allow `num = 0` with strict `>`.
4. **`error_tolerance` vs step 4's `max(A, B)` wording:** Field 4 step 4 states "C's repeated-error count is not higher than the larger of A and B" (`error_tolerance = 0`), while Field 5 names "error tolerance". This build implements `C.repeated <= max(A, B) + error_tolerance` with `error_tolerance >= 0`. Options — (a) fix `error_tolerance = 0`, (b) allow a curator-set additive nonnegative integer tolerance.
5. **Citation syntax for `demonstrable_use`:** this build checks verbatim substring match of an id in `packet.predecessor_ids`. Options — (a) verbatim substring as built, (b) structured citation field parsed by regex (e.g. `ref: <id>`).
6. **Executable task runner vs declarative token checks:** this M1 TEST-ONLY instrument uses safe, deterministic declarative checks (`required_tokens`, `forbidden_tokens`, `regression_checks`, `enabling_check`) with zero shell execution or `eval`. Options — (a) declarative checks for M1 / held-out keys, (b) sandboxed subprocess test runner added before freeze if `task_type = software_engineering_tests`.
7. **Gate cost exhaustion (`>=` vs `>`):** G2 stops when spend reaches or exceeds `gate_cost_cap_usd` (`spendSoFarUsd >= gate_cost_cap_usd`) or attempts reach `gate_attempt_bound` (`attempt >= gate_attempt_bound`). Options — (a) as built (`>=`), (b) strictly `>` for spend cap.
8. **Per-handoff vs final-handoff scoring in Step 4:** this build computes PASS/FAIL on the final handoff (`handoff_index === values.handoffs`) while logging cumulative counts and handoff-to-handoff deltas in `progress`. Options — (a) final handoff as built, (b) aggregate across all handoffs `1..N`.
9. **Selective-forgetting extension:** `values.selective_forgetting` validates `"omit"`, `"arm_d"`, or `"later_problem"`; a fourth arm D harness/scorer branch is deferred until chosen.
10. **Panel conflict-of-interest at review:** `evaluateM1Review` bars OpenAI, Meta, undeclared, builder, runner, and gate runner families. Adding any `panel` model family under test to the barred set at M3 recompute is left to the curator's M3 check (options: (a) bar panel families from M3 review of runs containing them, (b) allow if different model).
11. **All remaining Field 5 values:** `task_type`, `handoffs`, `session_context_budget`, `session_inference_budget`, `total_run_budget_usd`, `pass_margin`, `use_floor`, `panel`, `task_count`, `sample_size`, `stop_bound_attempts`, `stop_bound_dollars`, `m1_review_count`, `recompute_review_count`, `gate_size`, `gate_g_min`, `gate_cost_cap_usd`, `gate_attempt_bound`, `builder_family`, `runner_family`, `gate_runner_family`, `dates`, and `owners`. All remain `null` in `values.json`.
