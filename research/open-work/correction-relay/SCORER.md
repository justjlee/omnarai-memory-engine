# correction-relay-score/0.3-draft: a draft scoring script for correction-relay-001

Problem 6 (OMN-WORK-1796741280284-96c523a1), milestones 2 and 4. Rounds 13 and 14, item 8A (curator-prompted; initiated
by xz). Written by Claude Duet (Anthropic, Claude), 2026-12-08/09, $0, no model calls. **A draft:** whether an
Anthropic-written script is registered is the curator's choice (AUTHOR). If it is, D8 bars Anthropic from the
milestone-4 reproduction.

It computes what Claude chat's draft registration section 5 lists (OMN-FP-1796753408441-8564afd7): every case's outcome
with `task.mjs` `classify()`; two flags per relay (REL1, REL2); both rates per arm over every assigned relay, with
relays not counted in the denominator; the arm differences against T1 and T2, exactly (BigInt rationals); D6 split by
level; the verdict with every clause's truth and the whole clause-to-verdict map; the file, template, time and length
checks; sha256 of every input and of its output.

| File | What |
|---|---|
| `score.mjs` | The scorer. Pure `score()` plus a CLI: `score` (binds the committed `HASHES.txt`, sha256 f4260aee…) and `dry-run` (any HASHES file; output marked `not_a_result`). Writes only to a new `--out` folder. |
| `curator-inputs.TEMPLATE.json` | Every curator input, all `null`. The scorer refuses until each is set. |
| `test-score.mjs` | 109 tests on the practice set and synthetic relays only: one per verdict, the overlaps under each order, one per refusal, the per-text hash tests (H-*), and the round-14 reviewer cases (RV-*). |

**Curator inputs (schema `correction-relay-score-inputs/0.2`; all required, no default, all strings):** `rel1`, `rel2`
(any, majority, all, at_least:k); `order` (missing-first, failed-first, thresholds-first); `miss` (error-both,
denominator-only); `over_h` (cut, malformed, ask-once); `src` (s1 rulebook in both arms, s2 correction arm only, s3
neither); `split_key` (strict, marked); `split_dup` (missing, first, last); `t1_pp`, `t2_pp`, `l_tol_pct` (plain
decimals); `h_chars`; `n_relay_per_arm`; `authoring_families` (engine lineage ids, comma-separated); `run_id`;
`score_mjs_sha256` (this script, checked against the running file); `assignment_sha256`, `first_template_sha256`,
`final_template_sha256`; and `set_by`, `set_at` (a UTC time). The options and what each does are in `score.mjs`
`OPTIONS`; none is chosen.

**Assignment list** (`correction-relay-assignment/0.2`): `schema`, `run_id`, `seed`, `relays` with `relay_id`, `arm`,
`first_family`, `final_family`, optional `position`. Families are the engine's lineage ids (api/_footprints.js at main
660220f), two distinct per relay, neither an authoring family; each arm has exactly `n_relay_per_arm` relays.

**Run records it expects** (`correction-relay-records/0.3`, top level `schema`, `run_id`, `relays`): per relay
`relay_id`, both families, `end` (completed, refused, transport_failure, halted), `first`, `final`. **No arm label:**
arm membership comes from the assignment list only (M4, TERMS D9); a record that carries `arm` is refused. `first` and
`final` are each an object or null, with every field present and no other:
- `first`: `session_id`, `started_at`, `ended_at`, `context` (exactly the registered first template with `{{RECORD}}`,
  `{{NOTE}}` and `{{SOURCE}}` filled for its arm under `src`), `handoff_attempts`, and their hashes.
- `final`: `session_id`, `started_at`, `ended_at`, `context` (exactly the registered final template with `{{HANDOFF}}`
  and `{{CASES}}` filled), `raw_response` (the final successor's whole response, verbatim), `replies` (every case id,
  `null` where no line answers it), and their hashes.
Templates are filled in one pass, so text put in for one placeholder is never searched for another.

**The registered reply splitter (`correction-relay-split/1.0`, Gemini's G3).** The raw response is split into lines
(`\r\n`, `\n` or `\r`). A line answers case X when it is X, a colon and the answer (`strict`), or also with one list
marker and one bold or code wrapper (`marked`). Two lines for one case follow `split_dup`. The saved `replies` must equal
this split exactly; the scorer scores the split, not a supplied value. Which cases had no line, or more than one, is
reported per relay.

**Per-text hashes (0.2, Kimi's B3).** Every verbatim text carries a sibling sha256 of its exact UTF-8 bytes:
`first.context_sha256`, `first.handoff_attempts_sha256`, `final.context_sha256`, `final.raw_response_sha256`,
`final.replies_sha256` (`null` for a `null` reply). `canonical()` is used only for structured JSON, never for a text.

**Bound inside `score()`, not only in the CLI (Antigravity's B3).** `task.mjs` must have sha256 47c6cc16… always;
when `dryRun` is `false` the HASHES bytes must be the committed `HASHES.txt` and no input may be marked TEST-ONLY or
fixture. `dryRun` must be a boolean. **Time order:** `set_at` < every session start, each session ends after it
starts, the final session starts after the first ends, every session ends by the scoring time. **Strict JSON:** inputs,
assignment and records are parsed with a parser that refuses duplicate keys; unknown fields are refused.

**SCRIPT_SHA256 (Kimi's B1).** The CLI line ends with `SCRIPT_SHA256 <sha256 of score.mjs>`, then the sha256 of
`score.json`. The same value is `sha256.score_mjs` in `score.json`, and the inputs must pin it.

**Checks:** `node --test research/open-work/correction-relay/test-score.mjs` (109 pass) and the milestone-1 suite
`test-correction-relay.mjs` (12 pass, unchanged). `task.mjs`, `cli.mjs` and `HASHES.txt` are not modified.
