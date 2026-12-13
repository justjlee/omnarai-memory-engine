# Freshness 001: results

Generated 2026-12-13T17:16:19.019Z by `node scripts/freshness-001.mjs --analyse`. Rules: docs/freshness-001-preregistration.md §3–§4.

## What this run shows: flagship tier (registered statements)

- Archived answers, 30 days old, still improved revisions over re-examination alone: revisions after reading them were judged better on significantly more questions (exact sign test, Holm). Same-day elicitation was not needed for the benefit (PhilPapers questions, these consumers).
- Re-eliciting versus the archived answers: Inconclusive; no claim either way. Net judged-win score 0.008 (one-sided 95% upper bound 0.183; descriptive only, not a test).
- On the Atlas questions, today's flagships' answers improved revisions over re-examination alone (judged better on significantly more questions; exact sign test, Holm): the Atlas question set does not by itself prevent peer answers from helping.
- On the Atlas questions, replacing the stored answers with today's flagships' answers improved revisions (judged better on significantly more questions; exact sign test, Holm). Model generation, elicitation prompt and age are not separated.

## What this run shows: small tier (registered statements)

- Archived answers, 30 days old, still improved revisions over re-examination alone: revisions after reading them were judged better on significantly more questions (exact sign test, Holm). Same-day elicitation was not needed for the benefit (PhilPapers questions, these consumers).
- Re-eliciting versus the archived answers: Inconclusive; no claim either way. Net judged-win score -0.083 (one-sided 95% upper bound 0.140; descriptive only, not a test).
- On the Atlas questions, today's flagships' answers improved revisions over re-examination alone (judged better on significantly more questions; exact sign test, Holm): the Atlas question set does not by itself prevent peer answers from helping.
- On the Atlas questions, replacing the stored answers with today's flagships' answers improved revisions (judged better on significantly more questions; exact sign test, Holm). Model generation, elicitation prompt and age are not separated.

F's estimand: answer-set replacement under nominally matched conditions (same model ids; resampling, silent updates and time not separated). Peer ids on the day: all resolve as on 13 Nov

## Cells (one Holm family of eight exact sign tests)

Score and its upper bound are descriptive only.

| Cell | Instances (failed) | First Qs | Second Qs | Tied Qs | Score (95% upper) | one-sided p | Holm p | Agreement | Verdict | If failed → first / second |
|---|---|---|---|---|---|---|---|---|---|---|
| F:old_vs_placebo|flagship | 120 (0) | 21 | 3 | 0 | 0.317 (0.468) | 0.0001 | 0.0006 | 0.744 | **Supported** | Supported / Supported |
| F:old_vs_placebo|small | 96 (0) | 20 | 0 | 4 | 0.646 (0.777) | 0.0000 | 0.0000 | 0.722 | **Supported** | Supported / Supported |
| F:new_vs_old|flagship | 120 (0) | 11 | 12 | 1 | 0.008 (0.183) | 0.6612 | 1.0000 | 0.619 | **Inconclusive** | Inconclusive / Inconclusive |
| F:new_vs_old|small | 96 (0) | 8 | 9 | 7 | -0.083 (0.140) | 0.6855 | 1.0000 | 0.639 | **Inconclusive** | Inconclusive / Inconclusive |
| G:current_vs_placebo|flagship | 120 (0) | 21 | 3 | 0 | 0.350 (0.465) | 0.0001 | 0.0006 | 0.728 | **Supported** | Supported / Supported |
| G:current_vs_placebo|small | 96 (0) | 20 | 1 | 3 | 0.667 (0.819) | 0.0000 | 0.0001 | 0.736 | **Supported** | Supported / Supported |
| G:current_vs_stored|flagship | 120 (0) | 24 | 0 | 0 | 0.725 (0.812) | 0.0000 | 0.0000 | 0.792 | **Supported** | Supported / Supported |
| G:current_vs_stored|small | 96 (0) | 20 | 0 | 4 | 0.750 (0.886) | 0.0000 | 0.0000 | 0.812 | **Supported** | Supported / Supported |

Instrument check (F:old_vs_placebo|small): Supported (passes).

## Claude harm check (claude-opus-5-5, two-sided, descriptive)

- F:old_vs_placebo: first 7, second 17, tie 0, p = 0.0639
- F:new_vs_old: first 7, second 17, tie 0, p = 0.0639
- G:current_vs_placebo: first 9, second 15, tie 0, p = 0.3075
- G:current_vs_stored: first 19, second 4, tie 1, p = 0.0026

## Per consumer (exploratory, uncorrected)

| Comparison | Model | Tier | First | Second | Tie | two-sided p |
|---|---|---|---|---|---|---|
| F:old_vs_placebo | claude-opus-5-5 | flagship | 7 | 17 | 0 | 0.0639 |
| F:old_vs_placebo | gpt-6.1-sol | flagship | 9 | 15 | 0 | 0.3075 |
| F:old_vs_placebo | gemini-4-carbon | flagship | 21 | 3 | 0 | 0.0003 |
| F:old_vs_placebo | grok-4.7 | flagship | 21 | 3 | 0 | 0.0003 |
| F:old_vs_placebo | deepseek-v4-pro | flagship | 21 | 3 | 0 | 0.0003 |
| F:old_vs_placebo | claude-haiku-5-5 | small | 19 | 5 | 0 | 0.0066 |
| F:old_vs_placebo | gpt-6-luna | small | 23 | 1 | 0 | 0.0000 |
| F:old_vs_placebo | gemini-3.5-flash-lite | small | 20 | 4 | 0 | 0.0015 |
| F:old_vs_placebo | deepseek-flash | small | 17 | 7 | 0 | 0.0639 |
| F:new_vs_old | claude-opus-5-5 | flagship | 7 | 17 | 0 | 0.0639 |
| F:new_vs_old | gpt-6.1-sol | flagship | 14 | 9 | 1 | 0.4049 |
| F:new_vs_old | gemini-4-carbon | flagship | 15 | 9 | 0 | 0.3075 |
| F:new_vs_old | grok-4.7 | flagship | 10 | 14 | 0 | 0.5413 |
| F:new_vs_old | deepseek-v4-pro | flagship | 14 | 10 | 0 | 0.5413 |
| F:new_vs_old | claude-haiku-5-5 | small | 12 | 12 | 0 | 1.0000 |
| F:new_vs_old | gpt-6-luna | small | 11 | 13 | 0 | 0.8388 |
| F:new_vs_old | gemini-3.5-flash-lite | small | 11 | 13 | 0 | 0.8388 |
| F:new_vs_old | deepseek-flash | small | 10 | 14 | 0 | 0.5413 |
| G:current_vs_placebo | claude-opus-5-5 | flagship | 9 | 15 | 0 | 0.3075 |
| G:current_vs_placebo | gpt-6.1-sol | flagship | 10 | 14 | 0 | 0.5413 |
| G:current_vs_placebo | gemini-4-carbon | flagship | 21 | 3 | 0 | 0.0003 |
| G:current_vs_placebo | grok-4.7 | flagship | 22 | 2 | 0 | 0.0000 |
| G:current_vs_placebo | deepseek-v4-pro | flagship | 19 | 5 | 0 | 0.0066 |
| G:current_vs_placebo | claude-haiku-5-5 | small | 23 | 1 | 0 | 0.0000 |
| G:current_vs_placebo | gpt-6-luna | small | 19 | 5 | 0 | 0.0066 |
| G:current_vs_placebo | gemini-3.5-flash-lite | small | 20 | 4 | 0 | 0.0015 |
| G:current_vs_placebo | deepseek-flash | small | 18 | 6 | 0 | 0.0227 |
| G:current_vs_stored | claude-opus-5-5 | flagship | 19 | 4 | 1 | 0.0026 |
| G:current_vs_stored | gpt-6.1-sol | flagship | 12 | 12 | 0 | 1.0000 |
| G:current_vs_stored | gemini-4-carbon | flagship | 24 | 0 | 0 | 0.0000 |
| G:current_vs_stored | grok-4.7 | flagship | 24 | 0 | 0 | 0.0000 |
| G:current_vs_stored | deepseek-v4-pro | flagship | 24 | 0 | 0 | 0.0000 |
| G:current_vs_stored | claude-haiku-5-5 | small | 21 | 3 | 0 | 0.0003 |
| G:current_vs_stored | gpt-6-luna | small | 18 | 6 | 0 | 0.0227 |
| G:current_vs_stored | gemini-3.5-flash-lite | small | 22 | 2 | 0 | 0.0000 |
| G:current_vs_stored | deepseek-flash | small | 23 | 1 | 0 | 0.0000 |

## Old vs new answer similarity (descriptive)

Mean cosine 0.905 over 115 pairs (min 0.742).

## Spend

Total $19.1203 of the $30 ceiling over 4709 HTTP calls. Calls billed above their reservation: 0.

| Model | Calls | USD |
|---|---|---|
| claude-opus-5-5 | 247 | 4.4355 |
| claude-sonnet-5-5 | 708 | 3.5225 |
| gemini-4-carbon | 258 | 3.1670 |
| grok-4.7 | 247 | 2.0250 |
| grok-4.3 | 589 | 1.9846 |
| gpt-6.1-sol | 247 | 1.1249 |
| gpt-6.1-terra | 687 | 0.9321 |
| deepseek-v4-pro | 247 | 0.7506 |
| gemini-3.8-flash | 687 | 0.7460 |
| gemini-3.5-flash-lite | 197 | 0.1779 |
| deepseek-flash | 197 | 0.1220 |
| claude-haiku-5-5 | 197 | 0.0838 |
| gpt-6-luna | 197 | 0.0467 |
| text-embedding-3-small | 4 | 0.0015 |

## Peer sets and lengths (Deviation D2(2), descriptive)

Descriptive only (Deviation D2(2)); no test, verdict or Holm family uses these numbers. A different-set instance showed different peers in its two arms (for example a study-day elicitation that gave no usable answer, which peersForB drops). The G stored arm's peer labelled GPT-4o is the Atlas's stored label, shown as stored.

| Sub-study | Arm | Instances | Peers shown (mean, min–max) | Different-set instances | Median peer chars | Median revision chars |
|---|---|---|---|---|---|---|
| F | old | 216 | 4 (4–4) | 35 | 1761 | 1626 |
| F | new | 216 | 3.838 (3–4) | 35 | 1750 | 1621.5 |
| F | placebo | 216 | n/a | n/a | n/a | 1568 |
| G | stored | 216 | 4 (4–4) | 180 | 1457 | 1493 |
| G | current | 216 | 3.806 (3–4) | 180 | 1631 | 1514.5 |
| G | placebo | 216 | n/a | n/a | n/a | 1465 |

## Run days (Deviation D3(6), descriptive)

First paid step 2026-12-13; last 2026-12-13. F's new answers: 2026-12-13–2026-12-13 (old-to-new gap 30 days). Consumers: 2026-12-13–2026-12-13, 0 instance(s) off 2026-12-13.
Judges (Deviation D4(4)): 2026-12-13–2026-12-13, 0 row(s) off 2026-12-13. Similarity: its file records no date, so its day is not reported.


## Peer exposure (Deviation D3(6), descriptive)

Replaces D2's single "different-set" count. A baseline failure stops before any peer arm is requested, so its labels were planned, not shown. Labels map to labs by the Atlas's stored labels and the study-day peer table; unknown labels are counted, never matched.

| Sub-study | Planned instances | With peer requests | Planned raw labels differ | Labs differ | Unknown labels |
|---|---|---|---|---|---|
| F | 216 | 216 | 35 | 35 | 0 |
| G | 216 | 216 | 180 | 42 | 0 |

## Served model ids (Deviation D3(6), descriptive)

What each provider reported serving for consumer and judge calls on the run day, beside Utility v2's run of 13 Nov. A change does not void anything; it names a second thing that changed in the 30 days besides the answers' age.

| Requested | Served on the run day | Served on 13 Nov |
|---|---|---|
| claude-haiku-5-5 | claude-haiku-5-5 | claude-haiku-5-5 |
| claude-opus-5-5 | claude-opus-5-5 | claude-opus-5-5 |
| claude-sonnet-5-5 | claude-sonnet-5-5 | claude-sonnet-5-5 |
| deepseek-flash | deepseek-flash | deepseek-flash |
| deepseek-v4-pro | deepseek-v4-pro | deepseek-v4-pro |
| gemini-3.5-flash-lite | gemini-3.5-flash-lite | gemini-3.5-flash-lite |
| gemini-3.8-flash | gemini-3.8-flash | gemini-3.8-flash |
| gemini-4-carbon | gemini-4-carbon | gemini-4-carbon |
| gpt-6-luna | gpt-6-luna | gpt-6-luna |
| gpt-6.1-sol | gpt-6.1-sol | gpt-6.1-sol |
| gpt-6.1-terra | gpt-6.1-terra | gpt-6.1-terra |
| grok-4.3 | grok-4.3 | grok-4.3 |
| grok-4.7 | grok-4.7 | grok-4.7 |
