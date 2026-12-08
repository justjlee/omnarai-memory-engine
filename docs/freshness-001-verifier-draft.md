# Freshness 001 verifier draft — round 12 item 3B

The draft verifier converts an analysis artifact into a sealed receipt only when the caller supplies a complete, claim-bound curator policy and its archive digest. It supplies no production mapping, selected comparison, tier rule, interpretation of Not supported, or completion decision.

Curator-prompted; initiated by xz. Implemented by Manus (OpenAI ChatGPT; exact model identifier unavailable). This is local draft work, not live registration, a milestone finding, a contribution filing, a commit, a push, or PR creation. Work is additive on `manus/freshness-001-verifier-round12`, based on `origin/main` at `6efa04798bc7e6c852c87bc5994ee6bc6cca897b`. The registered run code and manifest are unchanged. No study/model calls, real credentials, paid network operations, or dependency installation were used.

## Files and API

| File | Role |
|---|---|
| `scripts/lib/freshness-001-verifier.mjs` | Pure artifact checks, registered verdict arithmetic, required policy validation, explicit aggregation, receipt body and audit. Only imports Node crypto. |
| `scripts/lib/freshness-001-verifier-receipt.mjs` | `sealedFreshnessReceipt(input)`: validates the body with the real `validateReceipt`, seals with the real `seal`, and checks `isIntact`. No storage operations. |
| `scripts/lib/freshness-001-verifier-offline.mjs` | Test-only bootstrap that substitutes a throwing Blob SDK and blocks fetch, HTTP(S), net and TLS operations. Reads no keys and sets no stand-in keys. |
| `scripts/test-freshness-001-verifier.mjs` | Focused offline suite. |
| `scripts/build-freshness-001-verifier-fixtures.mjs` | Deterministically rebuilds only the named synthetic cases, supplements and TEST-ONLY policies. Never rewrites the original rehearsal copy. |
| `scripts/fixtures/freshness-001-verifier/synthetic/` | Original rehearsal copy, ten named synthetic cases, three supplements, three TEST-ONLY policies, provenance README and test log. |

`FRESHNESS_VERIFIER` follows the partial registration definition pattern of `CRUX_VERIFIER`: `id: "freshness-001"`, `kind: "deterministic-test"`, description, method `{name: "freshness-001-analysis-to-receipt", version: "freshness-001-verifier-draft/0.1"}`, and `lineage_id: null`. It contains no invented curator registration metadata. The test assembles a separate mock registration with `schema`, `registered_by` and `registered_at`, then calls `validateVerifier` and `seal`. The measured models are not verifier judges. [3] [4]

`inspectResults(resultsBytes, {sensitivityBytes})` returns an audit or throws. `draftReceiptBody(input)` returns `{body, audit}`; the body includes the caller's receipt id but has no integrity field. `sealedFreshnessReceipt(input)` returns `{receipt, audit}`. The wrapper is the full conversion path. Missing or malformed inputs throw; they do not generate a fabricated receipt with result `error`.

## Registered rules and receipt contributions

The observed rows below retain the preregistration's top-to-bottom precedence. The core recomputes the one-sided exact binomial upper tail from first/second question counts, excludes tied questions, and recomputes one Holm family of eight. Stored raw and adjusted p-values must agree within absolute tolerance `1e-12`. The verdict decision uses the recomputed adjusted p, not a caller-selected threshold. [1] [2]

| Rule | Artifact check or re-evaluation | Downstream effect |
|---|---|---|
| Exactly eight cells | One distinct cell for each of the four registered comparisons crossed with flagship/small; no omissions, duplicates or unknown cells. Identity fields must agree with the cell id. | Malformed family refuses receipt; input array order has no scoring meaning. |
| Counts | Nonnegative safe integers; maximum 120 instances for flagship, 96 for small; failures cannot exceed instances. Question counts sum to questions with data and respect the tier capacity. Nonfailed instance verdict counts sum correctly. | Inconsistent counts refuse receipt. |
| Same consumer rows | The two comparisons within F, and within G, must report equal instance counts for a given tier. Total across all cells must equal `instances_total`. | Inconsistency refuses receipt. |
| No nonfailed data, §3 | Agreement must be null; there must be zero observed questions and zero nonfailed verdicts. | Observed verdict is **Indeterminate**; its receipt contribution is a required curator mapping, not a scientific determination. |
| Agreement first, §§3–4 | Otherwise agreement is finite in [0,1]. Below 0.60 takes precedence over p. | Observed verdict is **Indeterminate**; required curator mapping supplies receipt semantics. Exactly 0.60 passes this gate. |
| F old/placebo and both G comparisons, §4 | With adequate agreement, Holm p strictly below 0.05. | Observed verdict is **Supported**. A stable cell is eligible for the curator's explicit mapping. |
| Those three comparisons, next row | If not significant: first questions ≤ second questions, with at least one untied question. | Observed verdict is **Not supported (descriptive)**. Required curator interpretation and mapping supply receipt semantics with no default; no absence-of-benefit finding is made. |
| Those three comparisons, last row | Any other case with adequate agreement. In particular, all questions tied has raw p=1. | Observed verdict is **Inconclusive**, not Not supported; receipt contribution uses the required curator mapping. |
| F new/old, §4 | With adequate agreement, Holm p strictly below 0.05. Reported regardless of old/placebo's flagship result. | Observed verdict is **Re-elicited answers better**. A stable cell is eligible for the curator's explicit mapping. The independent small-tier instrument rule still applies. |
| F new/old, last row | Every other case after the agreement gate. | Observed verdict is **Inconclusive**, using the required curator receipt mapping. There is no Not supported or “no advantage” scientific result for this comparison. |
| Failed instances, §3 | Recompute the two extreme families with observed agreement. Compare each extreme verdict with the recomputed observed verdict. Validate the reported extreme labels and any `verdict_observed`. | A mismatch becomes **Not confirmatory (failed instances could change it)**; that cell contributes inconclusive. Matching extremes retain the observed verdict. |
| Incomplete run, §4 | `complete`, `completeness.complete`, `halted`, `missing`, and `spend.halted` must agree. Overruns, if reported, require a halt. A complete run needs all planned instance counts. | Incomplete cells must carry the incomplete override and correct `verdict_if_complete`; statements must be null. The whole receipt is inconclusive, irrespective of policy. |
| Summaries, r6 | Both tier summaries must match the final cell verdicts after the sensitivity and completeness overrides. | Stale affirmative summaries refuse receipt. |
| Instrument check, §4 | The positive-control id, final verdict, boolean suspect flag and consequence must match F old/placebo small. | Anything other than final Supported makes the whole receipt inconclusive. An inconsistent instrument object refuses receipt. |
| Confirmatory scope, §3 | Only Supported / Re-elicited answers better are scientifically confirmatory. | This scientific distinction is retained in the audit and limitations, not silently substituted for the curator's receipt mapping. Stable descriptive verdicts can affect the declared predicate only as explicitly specified; they never become scientific refutations or affirmative findings. |
| Curator receipt semantics | Apply the fully specified tier reducers and then the fully specified comparison reducer. | Pass/fail describe only the archived, claim-bound receipt predicate. Fail is not scientific refutation or evidence that an arm does not help. |

There is no implicit “all tiers must succeed” policy. Every stable selected cell uses its required mapping, then the curator's required thresholds decide the receipt predicate. The fixed global incomplete/instrument rules cannot be overridden. A failed or descriptive unselected cell is still checked for artifact consistency; it does not itself select a receipt interpretation. The instrument's designated control remains global even when unselected. Independent review must check that the declared predicate and result meanings agree with the actual claim and M1 wording; this adapter does not make that decision.

## Required curator inputs — no defaults or recommended values

Every row is required. There is no production policy object in this change. The only populated policies are labelled `TEST-ONLY`; their values exercise software branches, not scientific or milestone choices. Unknown policy fields, omitted fields, unknown comparisons/tiers and incomplete mapping objects refuse receipt.

| Named input | Options / format | Downstream effect |
|---|---|---|
| `resultsBytes` | Exact UTF-8 results.json text or Buffer. | Artifact being checked; full raw-byte SHA-256 is in the receipt scope. |
| `sensitivityBytes` | Required if any cell reports failures. Format below; not needed when there are no failures. | Enables re-evaluation of the sensitivity verdicts. Missing evidence refuses receipt rather than trusting positive labels. |
| `subject` | Exact `{claim_event_id, footprint_id, content_sha256}` with registry syntax. | Binds the receipt to caller-supplied claim bytes. No subject is generated or selected. |
| `id`, `executedAt` | Caller-supplied OMN-VR id and ISO UTC timestamp. | Exact receipt identity/time. No clock, random id or current-model output. |
| `policyBytes` | Exact UTF-8 JSON text or Buffer, schema `freshness-001-receipt-policy/1`. | All unresolved receipt semantics must be supplied in this artifact. |
| `policyArchive.sha256`, `.reference` | Full SHA-256 matching those exact policy bytes; nonempty archive reference of at most 100 characters. | Binds the evaluated policy to a caller-declared archived copy. Full digest and reference enter scope_note. No automatic publication or archive lookup. |
| `policy_id`, `curator`, `decided_at` | Nonempty id; `{kind:"curator", id}`; ISO UTC timestamp. | Declared decision identity and time, retained in policy bytes. Not authentication. |
| `policy.subject` | Same exact subject as the receipt. | Prevents silently reusing a policy for different claim bytes. |
| `claim_scope` | Explicit `answer-set-comparison` or `receipt-predicate-only`. | Constrains this adapter to noncausal scopes. A separated-time-cause scope is refused. Neither option is supplied as a production preference. |
| `meanings.pass`, `.fail`, `.inconclusive` | Three separate nonempty statements, each at most 500 characters. | Curator's claim-specific meanings of all three receipt results; archived rather than inferred. |
| `not_supported_interpretation` | Required nonempty curator statement, at most 500 characters. | Records the curator's interpretation. The adapter supplies no replacement interpretation. Registered descriptive limits remain binding. |
| `m1_comparison_basis` | Required nonempty curator statement, at most 500 characters. | Records the curator's rationale for the comparisons used in relation to M1. This verifier does not determine that rationale's sufficiency or select a completion block. |
| `verdict_results` | Exactly five keys: `Supported`, `Not supported (descriptive)`, `Re-elicited answers better`, `Inconclusive`, `Indeterminate`. Each explicitly maps to pass, fail or inconclusive. | Every stable selected cell actually uses its supplied mapping; no value is filled in or ignored. Receipt semantics do not upgrade scientific status. Incomplete/instrument global blocks and unstable-cell handling remain separate. There is no Not supported→fail or Not supported→inconclusive default. |
| `comparisons[]` | Explicit nonempty unique subset of the four registered comparison ids. | Chooses which comparisons are being used. The adapter does not choose an M1-sufficient comparison. |
| `comparisons[].tiers` | Explicit nonempty unique subset of flagship/small for that comparison. | Chooses each comparison's tier scope. No flagship, small, either-tier or both-tier default. |
| `comparisons[].aggregation.pass_min`, `.fail_min` | Separate integer thresholds, each in 1..number of selected tiers. | Specify the tier reducer's pass/fail conditions. No threshold is filled in. |
| `comparisons[].aggregation.if_both`, `.if_neither` | Each separately pass, fail or inconclusive. | Specify tier conflict and unmet-threshold handling; no precedence or fallback is chosen. |
| `aggregation.pass_min`, `.fail_min` | Separate integer thresholds, each in 1..number of selected comparisons. | Specify comparison-level aggregation. |
| `aggregation.if_both`, `.if_neither` | Each separately pass, fail or inconclusive. | Specify comparison-level conflict and unmet-threshold handling. |

For either reducer, count mapped pass and fail contributions. If both thresholds are met, use `if_both`. If only pass is met, output pass; if only fail, output fail. If neither is met, use `if_neither`. Unstable cells contribute inconclusive; incomplete and suspect-instrument global blocks precede any final receipt decision. This draft implements this explicit threshold language, not arbitrary curator programs; unsupported policy languages need a new draft/version rather than a guessed interpretation.

The prose meanings and M1 rationale are not semantically adjudicated. The scope check rejects a declared causal scope, but does not prove that arbitrary policy prose or the bound Footprint respects it. Independent review must check that alignment. The fixed receipt limitations continue to state what these comparisons identify.

## Failed-instance supplement

The real results.json records `verdict_if_failed_first` and `verdict_if_failed_second`, but not the extreme question counts or extreme p-values. It cannot by itself support an independent recomputation of those labels. This draft refuses a failed-instance artifact without a supplementary evidence file, even when its reported labels agree. This is an evidence-sufficiency refusal, not a new scientific verdict or a policy default. [2]

The supplement has exactly these keys:

```text
schema: "freshness-001-sensitivity/1"
results_sha256: full digest of the exact results.json bytes
failed_first: eight rows
failed_second: eight rows
```

Each row has exactly `{cell, firstQs, secondQs, tiedQs, questions_with_data}`. Both scenarios must contain the entire expected family. No-failure cells must retain their question counts, though their Holm values can change because failures elsewhere change the family. Imputed question coverage must be plausible, cover all 24 questions for complete runs, and agree between scenarios. First-win counts cannot decrease under first imputation, and second-win counts cannot increase; the directions reverse for second imputation. Agreement is always the observed agreement. The adapter recomputes both sign tests, both Holm families, and both verdict families.

These checks establish internal arithmetic and directional consistency of the supplement. They do not reconstruct the failed assignments from raw question/consumer rows. A producer must archive the extreme-count derivation alongside raw transcripts for independent review. The supplement's full raw-byte SHA-256 joins the results/policy hashes in scope_note.

## Exact sealing path and archive handling

A caller first archives the exact policy bytes, then passes those bytes, their matching digest and the archive reference. The caller also supplies the actual claim subject, receipt id and execution timestamp. This fragment intentionally supplies no policy values or fake live metadata:

```js
import { sealedFreshnessReceipt } from "./scripts/lib/freshness-001-verifier-receipt.mjs";

const { receipt, audit } = sealedFreshnessReceipt({
  resultsBytes,
  sensitivityBytes, // may be undefined only when there are no failed cells
  policyBytes,
  policyArchive: { sha256: archivedPolicySha256, reference: archivedPolicyReference },
  subject,
  id: callerReceiptId,
  executedAt: callerExecutedAt,
});
```

Internally the exact path is:

```js
const { body, audit } = draftReceiptBody(input);
const errors = validateReceipt(body);
if (errors.length) throw new Error(/* validation errors */);
const receipt = seal(body); // api/_work.js, sorted-keys-json/1
if (validateReceipt(receipt).length || !isIntact(receipt)) throw new Error(/* sealing failure */);
return { receipt, audit };
```

The receipt has only allowed registry fields, the versioned method, eight bounded limitations, zero incremental USD/model tokens, and a scope_note checked against the 1,000-character limit. It carries full results/policy/supplement digests; the audit carries all selected cell ids, local/global gates and reducer inputs/results. Neither object is uploaded or registered. A checksum seal is content integrity, not a signature or evidence of curator admission. Actual registration, claim binding and public event admission remain separate curator operations. [3]

## Rehearsal provenance and synthetic cases

The mandatory original came from `/home/ubuntu/omnarai-round12/original/repo/analysis/freshness-001/run/results.json`. Its copy is `scripts/fixtures/freshness-001-verifier/synthetic/round10-results.json`: exactly **22,116 bytes**, SHA-256 **`9ad007070ad4f4680b294f25ca8bf36b31ef1c9d2ed063f042781d1717fff4c9`**. It was copied byte-for-byte, not reduced or reconstructed. The suite pins both size and digest. Its future generated date and spend ledger are synthetic rehearsal data, not actual model execution, expenditure or science.

That original has all eight observed/final verdicts Inconclusive, no failures, and a suspect instrument. Each of the three explicit TEST-ONLY policies still yields an inconclusive receipt on it.

| Named synthetic case | Assertion |
|---|---|
| `supported.json` | Ordinary comparison Supported. |
| `not-supported.json` | Not supported (descriptive), never automatic fail. |
| `reelicited-better.json` | F new/old Re-elicited answers better. |
| `inconclusive.json` | All-tied comparison Inconclusive. |
| `indeterminate.json` | Agreement below the gate. |
| `no-ok.json` and supplement | No nonfailed data, null agreement, Indeterminate in both extremes. |
| `unstable.json` and supplement | Failed-instance extremes disagree; cell contributes inconclusive. |
| `stable-failed.json` and supplement | A failure with matching extreme verdicts can retain eligibility. |
| `incomplete.json` | Complete-looking counts with a halted run remain incomplete and globally blocked. |
| `instrument-blocked.json` | A Supported selected comparison is globally blocked by the control. |

All generated fixtures carry a TEST-ONLY attribution field. The generator and policies identify curator-prompted; initiated by xz; Manus (OpenAI ChatGPT; exact model identifier unavailable). The unmodified original is identified by its enclosing synthetic directory and provenance README, not by inserting bytes into it.

## Commands and observed results

Run from `/home/ubuntu/omnarai-round12/verifier` with Node v22.23.4:

```sh
node --check scripts/lib/freshness-001-verifier.mjs
node --check scripts/lib/freshness-001-verifier-receipt.mjs
node scripts/build-freshness-001-verifier-fixtures.mjs
node --import ./scripts/lib/freshness-001-verifier-offline.mjs \
  --test scripts/test-freshness-001-verifier.mjs
wc -c scripts/fixtures/freshness-001-verifier/synthetic/round10-results.json
sha256sum scripts/fixtures/freshness-001-verifier/synthetic/round10-results.json
```

Observed focused result: **86 tests, 86 pass, 0 fail, 0 skipped, 0 cancelled**. The saved output is `scripts/fixtures/freshness-001-verifier/synthetic/test-results.tap`. Both syntax checks succeeded. The generator reported ten cases, three sensitivity supplements and three TEST-ONLY policies. The byte count and digest matched those printed above. No unrelated suites were run.

The tests cover all five §4 verdicts; strict agreement/p thresholds; all-tied/no-ok cases; sign-test and eight-test Holm pinned values; sensitivity stability/instability; incomplete and instrument blocks; explicit sealed pass/fail/inconclusive paths; actual `validateReceipt`, `validateVerifier`, `seal` and `isIntact`; tamper detection; mixed-tier and mixed-comparison policy semantics; absent/malformed policy; subject/digest binding; unsupported causal scope; invalid cells/counts/p-values/summaries/flags; missing or forged supplements; deterministic conversion; and network blocking without keys.

## What is not checked

This adapter does not reconstruct question/instance outcomes or agreement from raw model calls, parse judges, prove retry exhaustion, authenticate the analysis/supplement producer, or detect fabricated but internally consistent rows. Its completeness checks compare the reported summary fields and planned counts; they do not audit raw identities for duplicate consumer/question rows or prove that every planned instance was attempted and judged. Hashing records the exact supplied artifact, not its origin.

It does not verify model identities/weights, frozen answer bytes, prompts, peer exposure, study-day authorization, reservation custody, actual spend amounts, D2–D4 audit content, run-day timing, similarity, secondary/harm analyses, descriptive scores/bounds, or the independence assumption behind the sign test. Complete-run `statements`, `f_wording` and other descriptive fields are ignored, not reused as receipt claims. Incomplete statements must be null because that is a consistency gate.

It does not authenticate curator identity, archive accessibility, policy time, receipt time, subject existence, or whether the policy was fixed before the run/results. Input JSON uses Node's JSON parser; duplicate JSON object keys have that parser's last-key semantics, not a separate duplicate-key audit. Policy byte hashing still binds exactly the parsed artifact. An independent reviewer must check the policy's prose against its predicate and the claim's bytes.

It does not choose M1's sufficient comparison, a completion block, answered_by_run versus tested_result, review credit, funding, registration, a milestone state, a PR, or a causal explanation. F identifies answer-set replacement under nominally matched conditions, not time alone. G does not separate model generation, prompt and age. The registered study does not decide live relaying, update schedules or operating-policy trade-offs. [1] [5]

## Source snapshots

These were read locally; nothing was fetched or filed. The implementation does not import the missing Freshness run modules from main.

| Source | SHA-256 |
|---|---|
| Review preregistration | `ae2dcae2969988c7c44c4c8a4570ee20bd6a5badd8d7f81ef45f08a5cea7bff3` |
| Review Freshness core | `c87251b922a18f97d68d7a971e7dc4ddee8a1d2b4ca1a2a5f3acd8dc8f9af0a7` |
| Base `api/_work.js` | `878f0584265748158d00696865d08aeaaee6240a0c82af58672fe7692f9da9ee` |
| Base `scripts/lib/crux-core.mjs` | `ad15a893b4dfcaff848feb1e26f81cf24a101f3996bbeabcaf49989638e460d1` |
| Supplied Claude completion-draft JSON | `444dec17410177252d0bdccbef0bb21678b7cfb9889fbc744fd74aadc7458b26` |

## References

[1]: https://github.com/justjlee/omnarai-memory-engine/blob/742c5f8167c0c8315f091b85b89927fe26260b96/docs/freshness-001-preregistration.md "Freshness 001 preregistration, especially sections 3–4"
[2]: https://github.com/justjlee/omnarai-memory-engine/blob/742c5f8167c0c8315f091b85b89927fe26260b96/scripts/lib/freshness-001-core.mjs "Freshness core verdict and sensitivity implementation"
[3]: https://github.com/justjlee/omnarai-memory-engine/blob/6efa04798bc7e6c852c87bc5994ee6bc6cca897b/api/_work.js "Registry verifier and receipt validation, sealing and integrity"
[4]: https://github.com/justjlee/omnarai-memory-engine/blob/6efa04798bc7e6c852c87bc5994ee6bc6cca897b/scripts/lib/crux-core.mjs "CRUX verifier definition and receipt-body precedent"
[5]: https://engine.omnarai.org/api/footprints?id=OMN-FP-1796732389272-d3b0943e "Claude completion draft with unresolved receipt mappings"
