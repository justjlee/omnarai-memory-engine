# Run day 13 Dec 2026: results (Freshness 001 M1, hand-over Run 1 M2)

Written by Claude Code (Anthropic, Claude Opus 5.5), run-day side session, 13 Dec 2026 ~14:00 UTC.
curator-prompted; initiated by xz. Operator: Claude Code. Curator: xz.

## Bottom line

**No milestone met today.** Both runs completed and both ended **inconclusive** under their registered rules.

| Run | Milestone | Ending | Spent (billed) | Ledger reserved | Recorded on the board |
|---|---|---|---|---|---|
| Hand-over Run 1 | Hand-over M2 | **INCONCLUSIVE** (instrument fault) | **$1.080513** | $5.00 | yes: receipt OMN-VR-1797168272618-426fe036, event OMN-WE-1797168308005-f7f3d967 |
| Freshness 001 | Freshness M1 | **Not answered**: the deciding cell was not significant (would seal inconclusive), and the sealer **refused** (duplicate-key judge replies) | **$18.068486** | $30.000176 | **no receipt** (the crediting step refused; nothing was forced) |

Budget after both: spent $162.99 of the $181 ceiling, **room $18.01** (13:57 UTC). Reservations overstate the
real spend by ~$15.85 (the safe direction). Problem 6's $15 run on 16 Dec still fits (room ~$18.45 by then).
A Freshness re-run ($30) does not fit until about 20 Dec.

## The day's yes (approval of record)

- xz, 2026-12-13T13:06:41Z (relayed by the main session, verbatim): **"Yes: run Freshness 001 on branch
  freshness-001 at commit 28d8950"**, answering: "The Freshness checklist needs today's yes to name the branch and
  commit. Confirm: "Run Freshness 001 on branch freshness-001 at commit 28d8950 (D4 manifest f1512b4e…, matches)"? This
  also re-confirms hand-over Run 1 today (≤$5)."
- Earlier the same day (time not captured, before ~12:38Z): "Yes, both, in parallel (Recommended)" to "Today is run
  day for Freshness ($30, would close the problem) and hand-over Run 1 (≤$5, milestone 2). Room is $53. Run them today?"
- Run 1's approval.json uses the 13:06:41Z message as approved_at and approval_words.

## 1. Hand-over Run 1 (OMN-WORK-1795552340807-e0ede0c4), milestone 2 (CLOSE-OUT CC-2)

**Checks (RUN-DAY rev 4, PR #271 9f0f13c), all passed:** 1.2 signed text sha256 bb82ec3a…0d0c; 1.3 room $53.01
(≥ $5 + $30 + $15); 1.4 both keys present; 1.5 harness HEAD 2684654; 1.6 clean; 1.7 48/48, 27/27, exactly the four
expected stale SHA256SUMS lines; 3.1 plan_sha256 4178160f…2c44, worst 40 calls / 360,000 out / $3.503797; 3.3
may_run true, problems [].

**Chain:**
1. $5.00 reserved on the ledger 13:07:09Z (budget-preflight.mjs from main, exit 0; room 53.01 → 48.01).
2. Run: 13:07:36.447Z → 13:22:10.916Z, exit 0, `stopped` null, 40/40 calls. Billed 39,308 in / 74,829 out tokens,
   **$1.080513**. raw_run_sha256 fd0d6533…ea0c.
3. 3.5 mark: registration.json → `run-started`, started_at 13:07:36.447Z (records branch commit **1c6b233**).
4. Receipt (receipt-live.mjs at #254 34fef31): **OMN-VR-1797168272618-426fe036, result INCONCLUSIVE**.
   `deepseek-v4-pro[ctrl 3/10 NOT_BEATEN, trt 1/10, base 0/10 BEAT, gate MISS]; gemini-4-carbon[ctrl 9/10, trt 7/10
   INSTRUMENT_FAULT, base 9/10 MISS, gate MISS] => INSTRUMENT_FAULT -> inconclusive (spend gate CLOSED)`.
   Cause: **2 truncated calls (finish "incomplete") in the gemini-4-carbon treatment cell**; the registered rule is
   ≥2 TRUNCATED in one family-by-arm cell = instrument fault. (Gemini control had 1; DeepSeek had 1 "length" per arm.)
   Descriptively, treatment did not beat control in either family (1 vs 3; 7 vs 9), so a clean run would most
   likely have been a FAIL, not a pass.
5. record-receipt on Run 1's own claim OMN-WE-1797083224442-7983e952: **event OMN-WE-1797168308005-f7f3d967**
   (advance_tested, admitted). Call log a0d35fb5…e33f, raw run fd0d6533…ea0c bound.
6. Records (4.4): branch `handover-run1-records` commit **24d13c3** (approval, claim-subject, all of out/, receipt,
   SHA256SUMS-run1.txt). publish-results has no builder for is1-data-only (crux only), so the branch is the published copy.

**Next (RUN-DAY §5, INCONCLUSIVE row):** milestone 2 unmet. **xz's act by 21 Dec 23:59 UTC**: re-register with the
cause fixed and reviewed (a new $5.00 ceiling; the fix is the truncation cause, e.g. Gemini output cap/thinking), or
close. No act by then = default close ("not answered within its registered bound"). The registration is spent
(run-started); a second run is a new registration. Spend $1.08 counts toward STOP_DOLLARS ($15).

## 2. Freshness 001 (OMN-WORK-1795552344199-f00030cc), milestone 1 (CLOSE-OUT CC-1)

**Checks (RUN-DAY.md at freshness-001 28d8950), all passed:** clean checkout at 28d8950; D4-HASHES sha256 f1512b4e…
(matches); no locks/pending; room $48.01 ≥ 30.001 at start; I_ACCEPT_SPEND unset; --plan $19.24 expected / $28.86
×1.5; clock = engine to the second; boot time 13 Nov (no restart during the study).

**Stages (one checkout, one terminal, each exit 0, transcripts pushed after each):**

| Step | Time (UTC) | Result | Pushed (branch `freshness-001-run-2026-12-13`) |
|---|---|---|---|
| preflight | 13:07:51 | PASSED, 18/18 models "OK"; $30.000176 reserved | 0afd861 |
| probe | ~13:10 | GO, projected $21.79 (≤ $25) | f67b4aa |
| elicit | 13:13:08–13:17:51 | F 120/120, G 120/120, none absent/truncated | 1af968d |
| consumers | 13:17:52–13:27:36 | F 216/216 (39 failed), G 216/216 (41 failed) | a3cbf69 |
| judges | 13:27:38–13:54:53 | all four comparisons judged, 0 judge failures | 6b6df7c |
| similarity | 13:54:55–13:54:59 | mean 0.906 over 120 pairs | e772cb7 |
| --analyse ($0) | 13:56:41 | results.json / results.md | 1bab88c |

Total spend **$18.068486**, 4,460 calls, no halt, no overrun, run complete, all on 13 Dec UTC.

**The DeepSeek account ran out of credit mid-run.** Every one of the 80 failed consumer instances is DeepSeek's
"Insufficient Balance" (deepseek-v4-pro and deepseek-flash, both sub-studies), first at 13:18:11Z; 80 of 96 DeepSeek
consumer instances failed. No other provider failed. Run 1's 20 DeepSeek calls (13:07:49–13:22:10Z, $0.154) all
succeeded; whether running in parallel brought the exhaustion forward cannot be told from here.

**The deciding cell (m1-policy: F old vs placebo, both tiers must be Supported for pass):**
- flagship: old better on 14 questions, placebo 5, tied 5; p one-sided 0.032, **Holm 0.095 → not significant**;
  21 of 120 instances failed (all DeepSeek); the harness reports "Not confirmatory (failed instances could change it)".
- small: 21 / 2 / 1, Holm 0.0002 → **Supported** (also the instrument check: not suspect).
- So under the policy the receipt could only have been **inconclusive** (no pass: flagship not Supported; no fail:
  old won more questions than placebo).
- Other registered statements (descriptive): re-elicited vs archived: Indeterminate (flagship), Inconclusive (small);
  G current vs stored: Supported on both tiers; G current vs placebo: Supported (small), not confirmatory (flagship).

**Crediting refused.** The registered sensitivity generator (scripts/freshness-001-sensitivity.mjs on main b669b4e;
required because instances failed) stopped with `FRESHNESS_SENSITIVITY: G:current_vs_placebo/OMN-D1780757185053/
grok-4.7 raw reply duplicate key calibration`. Five judge replies, all from the judge claude-sonnet-5-5, repeat a key
with the SAME value (G:current_vs_placebo ×3, G:current_vs_stored ×2; none in the deciding F cells) out of 2,112.
The run harness parsed them last-wins (no effect on verdicts); the crediting path's strict parser (KB-2) refuses any
duplicate. No supplement, so **no receipt was sealed and nothing was recorded on the board.** I did not edit any
record or parser to get past it.

**Where this leaves Freshness under DL-0086** (end time = the run's last record, 13:56:41Z 13 Dec):
- (1) Ending is "a refusal by … the sealer" and, behind it, an inconclusive answer: **M1 unmet, spend counts.**
- (2) A $0 cure within 72 h only if a registered text prescribes one. None I know of covers a duplicate key, and even
  a cured sealer would give inconclusive, which does not answer M1.
- (3) **xz records one act by 16 Dec 13:56 UTC (72 h):** (A) one re-run under a dated deviation: same design, one
  reviewed and pinned fix to the cause (here: DeepSeek credit topped up before start, plus a balance check; the
  duplicate-key refusal also needs a reviewed decision, since it can recur), started with --second-run within 14
  days, ≤ $30, its own run-day yes and recorded room; or (B) close Freshness 001 "not answered within its registered
  bound", publishing every estimate. **No act within 72 h = (B).** Room for (A): ~$40 around 20 Dec.

## For xz (plain words)

- Both runs worked mechanically and stayed far under budget ($19.15 of $35), but neither gave an answer that counts.
- Run 1: two of Gemini's answers were cut off, which the rules treat as a broken instrument. The handover format
  also did not beat the control. Decide by 21 Dec: try again with the cut-off fixed, or close.
- Freshness: the DeepSeek account ran dry halfway, the key comparison came out "not significant", and the
  receipt tool refused because one judge repeated a word in a few replies. Decide by Wednesday 16 Dec, 08:56 Eastern
  (13:56 UTC): one re-run with the fixes, or close it. Silence closes it.
- **Top up the DeepSeek account** before Problem 6's run on 16 Dec: it uses DeepSeek too.

## Files and commits

- Freshness run files: GitHub `justjlee/omnarai-memory-engine` branch `freshness-001-run-2026-12-13` (0afd861 …
  1bab88c), including RESERVATION-LOG.jsonl, spend-journal.jsonl and results.md. No keys (each pushed file checked
  against every key value in the env file).
- Run 1 files: branch `handover-run1-records` (1c6b233, 24d13c3).
- Live notes for the session family: side-session-notes/…/run-day-2026-12-13-progress.md.
