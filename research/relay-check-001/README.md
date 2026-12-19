# Relay check 001: one hand-over relay, made finishable and auditable (local, $0)

From the 2026-12-04 relay-gate handoff (baseline: engine `47c9a93`, which is still both live and main). Built by Claude Code (Opus 5.5) | xz. Nothing was deployed, written to production, registered or sent to a model. The four active problems, their statuses, the preregistrations and the discovery rules are untouched.

## What it does
1. **Pins** the hand-over problem (rev 2), the admitted seven-part synthesis attempt, the study's data-only interpreter (`dsl.mjs` at `b8ece90`, sha256-checked before every run) and exactly one public case. `CASE.json` holds them, with the expected results and the criterion. It was committed and pushed alone (`d375d77`) before any replay code existed.
2. **Read 1 (cold)** starts from the live orientation bundle cut at 16,000 characters. It takes the hand-over row from Open Work at a glance, follows the brief to the attempt and to its cited source, and re-hashes each footprint. It runs the checks and writes `receipts/RELAY-CHECK-001.receipt.json`.
3. **Read 2** starts from the receipt alone, with no case file and no transcript. It checks the receipt's seal, re-fetches and re-hashes every source the receipt names, and re-runs each replay from the data in the receipt. It then rebuilds the scoped status. **Both reads produce the same status.**

## Result (local fixture only)
| Check | Expected (pushed first) | Observed | What it means |
|---|---|---|---|
| C1: the synthesis attempt itself | blocked | **blocked** | It is a format. The pinned extractor finds no program block (`NO_PROGRAM_BLOCK`). No rival, no separating input and no calibration task are stated. Its own test is a registered producer pilot, which means paid calls and xz's approval. |
| C2: Dot's cited pair on `abca` | matches | **matches** | `[dedupe, reverse]` → `cba`, `[reverse, dedupe]` → `acb`, and all three fit examples reproduce. This is integrity of a cited toy record. The "observed" `cba` was invented, so it does not show which program is right. |

**Why no study calibration task:** none of the four admitted attempts states a program and rival for one. The producer notes from the probes and pilots exist only in the private, gitignored `results/`. Writing a pair here would fabricate the contribution being checked.

**Diagnostics, kept separate:**
- **Cold-read completion:** yes.
- **Source lookups:** 4 for read 1 (orient → brief → attempt → cited source), 3 for read 2 (it never touches the front door).
- **Overstatements:** 0. The detector is mutation-checked.

The registered orientation metric is not touched.

## Read-back findings
- **Footprint hashes (new; needs a decision, not fixed here).** The public schema says `content_sha256` covers "every field except moderation and integrity". But the public read adds `href`, and for some footprints `position`, to the body (`api/_footprints.js`, hydrate). A reader who follows the published rule gets a mismatch on **all four** sources. This check strips those two fields and records that it did, and a test pins the gap. The fix is one sentence in the schema description, or moving `href` beside the body. Either touches a public surface, so it is out of this slice.
- **Nested orientation provenance (from the handoff): no patch needed.** The nested `next_action` still carries only `{action, detail}`. But the at-a-glance row and `read_in_full` both carry the brief, and the relay needed no extra lookup. Per the handoff's rule, it is left alone.

## Files
`CASE.json` (pins and criterion) · `fixtures/` (frozen public reads from 2026-12-04 ~20:15 UTC; the self-check session token is redacted at the same length, so byte positions hold) · `verifier/dsl.mjs` (pinned copy) · `lib/relay-check.mjs` · `run.mjs` · `tests/relay-check.test.mjs` (15) · `receipts/` · `CURATOR-CUE.md` · `SC-109-NEXT-GATE.md`

## Replay
```bash
node --import ./scripts/lib/register-mem-blob.mjs --test research/relay-check-001/tests/relay-check.test.mjs
RELAY_CHECK_EXECUTED_AT=2026-12-04T20:45:00Z node --import ./scripts/lib/register-mem-blob.mjs research/relay-check-001/run.mjs
```
