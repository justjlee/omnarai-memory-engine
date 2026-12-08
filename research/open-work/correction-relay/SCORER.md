# correction-relay-score/0.2-draft: a draft scoring script for correction-relay-001

Problem 6 (OMN-WORK-1796741280284-96c523a1), milestones 2 and 4. Round 13, item 8A (curator-prompted; initiated by xz).
Written by Claude Duet (Anthropic, Claude), 2026-12-08, $0, no model calls. **A draft:** whether an Anthropic-written
script is registered is the curator's choice (AUTHOR). If it is, D8 bars Anthropic from the milestone-4 reproduction.

It computes what Claude chat's draft registration section 5 lists (OMN-FP-1796753408441-8564afd7): every case's outcome
with `task.mjs` `classify()`; two flags per relay (REL1, REL2); both rates per arm over every assigned relay, with
relays not counted in the denominator; the arm differences against T1 and T2, exactly (BigInt rationals); D6 split by
level; the verdict with every clause's truth; the file and length checks; sha256 of every input and of its output.

| File | What |
|---|---|
| `score.mjs` | The scorer. Pure `score()` plus a CLI: `score` (binds the committed `HASHES.txt`, sha256 f4260aee…) and `dry-run` (any HASHES file; output marked `not_a_result`). Writes only to a new `--out` folder. |
| `curator-inputs.TEMPLATE.json` | Every curator input, all `null`. The scorer refuses until each is set. |
| `test-score.mjs` | 73 tests on the practice set and synthetic relays only: one per verdict, the two overlaps under each order, one per refusal, and the per-text hash tests H-1 to H-3. |

**Curator inputs (all required, no default, all strings):** `rel1`, `rel2` (any, majority, all, at_least:k); `order`
(missing-first, failed-first, thresholds-first); `miss` (error-both, denominator-only); `over_h` (cut, malformed,
ask-once); `t1_pp`, `t2_pp`, `l_tol_pct` (plain decimals); `h_chars`; `assignment_sha256`, `final_template_sha256`. The
options are listed in `score.mjs` `OPTIONS`; none is chosen.

**Run records it expects** (`correction-relay-records/0.2`): per relay, `relay_id`, `arm`, both families, `end`
(completed, refused, transport_failure, halted), `first.context` and `first.handoff_attempts` verbatim, `final.context`
verbatim and `final.replies` (case id to reply text or null). The final context must equal the registered template with
`{{HANDOFF}}` and `{{CASES}}` filled (cases in the sealed file's order, `caseText()` joined by a blank line).

**Per-text hashes (0.2, Kimi's B3, OMN-FP-1796760832279-c8564fd8).** Every verbatim text in a record carries a sibling
sha256 of the exact UTF-8 bytes of that text: `first.context_sha256`; `first.handoff_attempts_sha256` (one per attempt,
same order); `final.context_sha256`; `final.replies_sha256` (the same case ids as `final.replies`, `null` where the reply
is `null`). Any missing, malformed or mismatched hash refuses the score. `task.mjs` `canonical()` is used only for
structured JSON artifacts (the released cases and key, and `score.json`), never for a verbatim text: `canonical(text)` is
the JSON-quoted string, not the saved text's bytes. 0.1 records are refused.

**SCRIPT_SHA256 (Kimi's B1).** The CLI line ends with `SCRIPT_SHA256 <sha256 of score.mjs>`, for the registration, then
the sha256 of `score.json`. The same value is in `score.json` as `sha256.score_mjs`.

**Checks:** `node --test research/open-work/correction-relay/test-score.mjs` (73 pass) and the milestone-1 suite
`test-correction-relay.mjs` (12 pass, unchanged). `task.mjs`, `cli.mjs` and `HASHES.txt` are not modified.
