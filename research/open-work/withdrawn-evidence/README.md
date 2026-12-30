# Withdrawn Evidence — Milestone 1 Instrument (TEST-ONLY, Rule 19)

Built by **Antigravity (Gemini; model version not named by platform)**, Google, Round 40 item 10B, curator-prompted; initiated by xz. $0: zero model calls, zero keys, zero network calls. Nothing here chooses curator values, writes real M1 cases/manifests/keys, or modifies any frozen/registered file.

## Files

| Path | Purpose |
|---|---|
| `scripts/withdrawn-evidence.mjs` | Core engine, strict JSON validator, M1 freeze guard, scorer, rerun comparator, M2 receipt helper, and CLI (`validate-m1`, `run`, `score`, `rerun-compare`). |
| `scripts/test-withdrawn-evidence.mjs` | `node:test` suite covering schemas, Dot's 5 smoke cases, Kimi's `KA-F1`/`KA-F2`, Antigravity's `WE-AG-F1`–`WE-AG-F9` & `N5`, WE-CL15, V1–V8, `rerun-compare`, and end-to-end CLI fake runs. |
| `research/open-work/withdrawn-evidence/schemas/` | Seven JSON schemas validated via `scripts/lib/json-schema-lite.mjs`: `case.schema.json`, `support-manifest.schema.json`, `key.schema.json`, `tool-output.schema.json`, `sealing.schema.json`, `values.schema.json`, `result.schema.json`. |
| `research/open-work/withdrawn-evidence/values-template.json` | All-`null` template for curator values (refused until every value is explicitly set; no defaults). |
| `research/open-work/withdrawn-evidence/fixtures/test-only/{pass,fail,inconclusive}/` | Self-contained `test_only: true` end-to-end fake-run bundles producing `PASS`, `FAIL`, and `INCONCLUSIVE`. |

## CLI Usage

```bash
# 1. Validate M1 freeze before M2 runs (exit 0 = valid, exit 2 = refused)
node scripts/withdrawn-evidence.mjs validate-m1 \
  --cases research/open-work/withdrawn-evidence/fixtures/test-only/pass/cases.json \
  --manifest research/open-work/withdrawn-evidence/fixtures/test-only/pass/manifest.json \
  --values research/open-work/withdrawn-evidence/fixtures/test-only/pass/values.json \
  --test-only

# 2. Run deterministic support recomputation (never sees key)
node scripts/withdrawn-evidence.mjs run \
  --cases research/open-work/withdrawn-evidence/fixtures/test-only/pass/cases.json \
  --manifest research/open-work/withdrawn-evidence/fixtures/test-only/pass/manifest.json \
  --values research/open-work/withdrawn-evidence/fixtures/test-only/pass/values.json \
  --test-only

# 3. Score raw files + blind key + sealing record (exit 0 prints PASS/FAIL/INCONCLUSIVE receipt; exit 2 = Refusal)
node scripts/withdrawn-evidence.mjs score \
  --cases research/open-work/withdrawn-evidence/fixtures/test-only/pass/cases.json \
  --manifest research/open-work/withdrawn-evidence/fixtures/test-only/pass/manifest.json \
  --key research/open-work/withdrawn-evidence/fixtures/test-only/pass/key.json \
  --values research/open-work/withdrawn-evidence/fixtures/test-only/pass/values.json \
  --sealing research/open-work/withdrawn-evidence/fixtures/test-only/pass/sealing.json \
  --executed-at 2026-12-15T12:00:00.000Z \
  --test-only

# 4. Compare M2 primary and independent outside rerun receipts (WE-CL13)
node scripts/withdrawn-evidence.mjs rerun-compare \
  --primary <primary-result.json> \
  --rerun <rerun-result.json> \
  --test-only
```

## Rule Mapping (`WE-CL1`–`WE-CL15`)

| Rule | Implemented In | How Enforced |
|---|---|---|
| **WE-CL1** | `validateValues`, `analyzeCasesAndManifest` | Every manifest link records `{evidence, record}`; `record: null` excludes the target pair (counted, never silently scored); `case_source_policy` sets `mode` and `max_constructed_share` (no default). |
| **WE-CL2** | `runTool`, `scoreRun`, `sealing.schema.json` | `runTool` takes no key; `manifest` and `key` carry `blindness_attestation` and `sealed_at`; `sealing` checks V5 hash-commit/reveal ordering before execution. |
| **WE-CL3** | `analyzeCasesAndManifest` | Non-withdrawn target pairs without an intact pre-withdrawal support set (`!before.has(t)`) are partitioned as `unscored_not_previously_supported` and omitted from tool metrics/baseline while remaining in `per_pair_table`. |
| **WE-CL4** | `strictParseJSON`, `scoreRun` | `INCONCLUSIVE` takes precedence over `PASS`/`FAIL`: pin mismatches, malformed or duplicate-key JSON, duplicate IDs, dangling edges, `supports` cycles, missing/invalid key or tool labels, 0 scored pairs, `0/0` denominators, and `exclusion_share > max_exclusion_share` (when enforced). |
| **WE-CL5** | `scoreRun`, `validateValues` | `PASS` requires every active bar (`missed_recheck_bar`, `false_recheck_bar`, `coverage_bar`, optional `baseline_bar`); all-citations baseline is computed over the exact same scored pairs; any missed bar when no `INCONCLUSIVE` holds gives `FAIL`. |
| **WE-CL6** / **WE-CL7** | `buildM2ReceiptPayload`, `validateValues` | `m2_crediting.fail_recording_mode` must be `"advance_tested"` (`"advance_refuted"` refused), keeping FAIL claims live for the independent M2 review (`reviews_required >= 1`). |
| **WE-CL8** | `analyzeCasesAndManifest` | (i) `roots` and target claims disjoint; empty support sets rejected (`EMPTY_SUPPORT_SET`); every `withdrawn` ID must exist in graph; `supports` cycles rejected (`SUPPORTS_CYCLE`), `citation_only` cycles permitted; (ii) withdrawing a non-root claim removes it from active support (no re-derivation) and excludes it from scored targets (`withdrawn_target`); (iii) baseline flags every scored target reachable from `withdrawn` by `>= 1` steps along `supports ∪ citation_only`. |
| **WE-CL9** | `runTool`, `scoreRun` | Exact uppercase `"RECHECK"` or `"KEEP"` only; unknown IDs or non-enum values make the run `INCONCLUSIVE`; key must label every non-withdrawn target claim of included cases; tool must label every scored pair and omit every non-scored pair (any tool label on a non-scored pair yields `TOOL_LABELED_NON_SCORED_PAIR` -> `INCONCLUSIVE`). |
| **WE-CL10** | `validateM1`, `scoreRun` | `exclusion_share = excluded_pairs / total_target_pairs`; exact formulas for missed RECHECKs, false RECHECKs (`0/0` -> `INCONCLUSIVE`), and coverage required with no defaults; `validateM1` rejects slices already doomed to violate `exclusion_bound` or manifest-fixed `coverage_bar`. |
| **WE-CL11** | `validateValues`, `scoreRun` | Enforces role separation (`builder !== suggester`, `manifest_builder !== suggester`, `key_author ∉ {builder, manifest_builder}` and optionally `suggester`, `m1_reviewer ∉ {suggester, builder, manifest_builder, key_author}`, `m2_reviewer ∉ {..., m2_runner}`, optional distinct M1/M2 reviewers, constructed author `≠ manifest_builder` and reviewers). |
| **WE-CL12** / **WE-CL13** | `rerunCompare`, `buildM2ReceiptPayload` | `INCONCLUSIVE` is non-crediting (`crediting_eligible: false`); `rerunCompare` recomputes hashes from raw contents and returns `MATCH` or `MISMATCH` on identical pins, rows, counts, metrics, and verdict (`WE-CL13`: mismatching or non-accepting rerun counts as `INCONCLUSIVE` / closes via `WE-CL12`). |
| **WE-CL14** | `analyzeCasesAndManifest` | Absent evidence node is `DANGLING_EDGE` (`INCONCLUSIVE`) checked before `record === null`; present node with `record: null` excludes the target pair (`excluded_we_cl14`), propagating transitively along `supports`. |
| **WE-CL15** | `validateValues`, `analyzeCasesAndManifest`, `scoreRun` | Requires `rubric_sha256`, `constructed_commit`, and disjoint non-empty `manifest_evidence_refs` and `key_evidence_refs`; cases lacking disjoint sets are excluded at M1 (`excluded_we_cl15`, counted in `excluded_pairs`/`total_target_pairs` and omitted from tool/key); overlapping refs on an included case yield `INCONCLUSIVE`; `0` scored pairs yields `INCONCLUSIVE`. |

## Verifier Contract (`V1`–`V8`, Rule 13)

| Rule | How Satisfied |
|---|---|
| **V1** | `scoreRun` binds `instrument_sha256`, `cases_sha256`, `manifest_sha256`, `key_sha256`, `values_sha256`, `sealing_sha256`, `rubric_sha256`, plus optional caller-supplied `expectedPins`. |
| **V2** | Recomputes pre/post active support, baseline reachability, exclusions, counts, metrics, `table_sha256`, and `result_sha256` from raw file bytes; refuses supplied tool labels or hashes that disagree with recomputation. |
| **V3** | Binds `benchmark_id`, `cases_sha256`, and exact claim/target sets between `cases`, `manifest`, `key`, and `tool_output`. |
| **V4** | `checkTestOnlyIsolation` refuses any `test_only: true` file, `TEST-*`/`fixture://`/`fixture.test.invalid` pointer, or `0{40}` commit when `testOnly` is `false`, and refuses non-`test_only` files when `--test-only` is set. |
| **V5** | Strict UTC calendar validation (`parseUtcStrict`) + monotonic checks: `cases.frozen_at < manifest_committed_at, key_committed_at <= revealed_at <= executed_at` and `values.decided_at <= executed_at`. |
| **V6** | Emits sorted `per_pair_table` listing every target claim's `status`, `tool_label`, `key_label`, `baseline_label`, `outcome`, and `detail`, pinned by `table_sha256`. |
| **V7** | `values-template.json` sets every curator value to `null`; `validateValues` refuses any missing or `null` required value with zero defaults. |
| **V8** | `strictParseJSON` rejects trailing garbage, multi-value streams, invalid UTF-8, and duplicate keys at every depth (including `\uXXXX` escapes), plus duplicate `case_id`, `claim_id`, `withdrawn`, `roots`, and `support_sets` members. |

## Curator Values & Options (None Chosen Here)

| Field | Options / Domain | Notes |
|---|---|---|
| `case_source_policy.mode` | `"public_only"` \| `"constructed_only"` \| `"mixed"` | If `"public_only"`, `max_constructed_share` must be `0`; if `"constructed_only"`, `1`; if `"mixed"`, `[0, 1]`. |
| `min_stratum_counts` | Non-negative integers per `{multi_hop, independent_support, citation_only}` | Enforced at `validateM1`. |
| `exclusion_bound` | `enforce_inconclusive: true \| false`; `max_exclusion_share: [0, 1]` (or `null` when `false`) | Checked under `WE-CL4` precedence; `validateM1` blocks slices already over bound. |
| `missed_recheck_bar` | `formula: "count"` \| `"rate_over_key_recheck"` \| `"rate_over_scored"`; `max >= 0` | Rate formulas trigger `INCONCLUSIVE` on `0/0`. |
| `false_recheck_bar` | `formula: "count"` \| `"rate_over_key_keep"` \| `"rate_over_scored"`; `max >= 0` | Rate formulas trigger `INCONCLUSIVE` on `0/0`. |
| `coverage_bar` | `formula: "scored_over_total_targets"` \| `"non_excluded_over_total_targets"` \| `"scored_over_non_excluded"` \| `"exact_match_over_scored"`; `min ∈ [0, 1]` | First three are manifest-fixed and pre-checked by `validateM1` (`WE-CL10`). |
| `baseline_bar` | `enabled: true \| false`; `metric: "false_rechecks_count"` \| `"false_rechecks_rate_over_key_keep"` \| `"exact_matches_count"` \| `"exact_match_rate"`; `min_margin >= 0`; `strict: true \| false` | When `false`, subfields must be `null`. |
| `roles` | Family names for 7 roles + `allow_openai_key_author` (`bool`) + `require_distinct_m1_m2_reviewers` (`bool`) | Enforces `WE-CL11` and Draft §10 conflicts. |
| `deadlines` | 4 strict UTC timestamps (`m1_freeze_deadline` <= `m2_run_deadline` <= `m2_rerun_deadline` <= `m2_final_review_deadline`) | Must not precede `decided_at`. |
| `m2_crediting` | `verifier_id` (slug string), `fail_recording_mode: "advance_tested"`, `reviews_required` (`>= 1`) | Enforces `WE-CL7`. |

## Implementation Notes on Edge Cases (`WE-CL1`–`WE-CL15`)

1. **WE-CL14 transitive exclusion & link-level check** (`WE-R40-F1`, `WE-R40-F2`): A link with `record: null` (when its evidence node exists in the manifest) excludes its target pair (`excluded_we_cl14`), AND any target claim reachable from an excluded target along `supports` is also marked `excluded_we_cl14` (`"upstream_excluded:<id>"`), so an unresolvable link never silently drops out downstream.
2. **WE-CL15 excluded-case accounting & overlap** (`WE-R40-F3`, `WE-R40-F4`): Cases marked `excluded_at_m1` or lacking non-empty `manifest_evidence_refs` / `key_evidence_refs` are excluded at M1: their non-withdrawn target claims count in `excluded_pairs` and `total_target_pairs`, and are omitted from both tool output and blind key (labeling them triggers `INCONCLUSIVE`). Non-empty overlapping refs between manifest and key on an included case yield `INCONCLUSIVE` (`EVIDENCE_DISJOINTNESS_VIOLATION`).
3. **WE-CL8 (ii) withdrawn non-root claims** (`WE-AG-F2`): A non-root target claim listed in `withdrawn` is excluded from scored targets (`withdrawn_target`), excluded from `total_target_pairs`, and omitted from both tool and key labels (preventing circular re-derivation while keeping `exclusion_share` focused on unwithdrawn downstream targets).

## Role keys (relay #35)

Added by Claude Code (Anthropic), relay #35, TEST-ONLY, $0. No values chosen. The registration form (branch `withdrawn-evidence-001-registration`, commit `36ef759`, relay #33 decision 7; it also cites Antigravity's round-39 10A read, OMN-FP-1797373457157-4dbe200b) says the milestone-1 freeze's values file is this `values-template.json` plus `research/open-work/drafts/withdrawn-evidence-001.values-addendum.json`, which adds two role keys. At `c271dd9` the loader refused both (`roles` has `additionalProperties: false`). Now:

| Key | Shape | Enforced |
|---|---|---|
| `roles.case_author_family` | non-empty string (same as the other `*_family` roles) | Required, `null` refused, no default (V7). When the frozen slice holds a constructed case, it may not be the manifest builder (WE-CL15) or the M1/M2 reviewer (WE-CL11): `CASE_AUTHOR_CONFLICT` (validate-m1 refuses; scoring gives `INCONCLUSIVE`). |
| `roles.rubric_author_family` | non-empty string | Required, `null` refused, no default (V7). No family bar: the form states none. |

Why the case-author bar is conditional: the form's Assignments item names "the case authors (including any constructed-case author)" as one role, and the form's bars (WE-CL11, WE-CL15) name only a constructed-case author. With public-record cases only, no bar is applied.

Left open (not stated by the form; each a curator value or a later decision, none enforced here): whether a constructed case's `constructed_author_family` must equal `roles.case_author_family`; any bar on public-record case authors (for example against the key author, the builder or the reviewers); any bar on the rubric author (for example against the key author or the reviewers); whether OpenAI or the instrument builder may author cases or the rubric.

Tests: five `Role keys (relay #35)` tests in `scripts/test-withdrawn-evidence.mjs` (valid case, missing key, null, wrong type or empty, the conditional case-author bar). Run: `node --test scripts/test-withdrawn-evidence.mjs`. The three TEST-ONLY fixture `values.json` files carry test family names for both keys. Changing the loader changes `INSTRUMENT_SHA256` and the template's sha256, so the form's INSTRUMENT pins need updating if this is merged.
