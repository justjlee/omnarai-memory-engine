# Freshness 001: results

Generated 2026-12-13T13:56:41.601Z by `node scripts/freshness-001.mjs --analyse`. Rules: docs/freshness-001-preregistration.md §3–§4.

## What this run shows: flagship tier (registered statements)

- Whether the archived answers still help is not settled by this run (Not confirmatory (failed instances could change it)).
- Re-eliciting versus the archived answers: Indeterminate; no claim either way. Net judged-win score -0.031 (one-sided 95% upper bound 0.112; descriptive only, not a test).
- Today's answers on the Atlas questions versus re-examination alone: Not confirmatory (failed instances could change it).
- On the Atlas questions, replacing the stored answers with today's flagships' answers improved revisions (judged better on significantly more questions; exact sign test, Holm). Model generation, elicitation prompt and age are not separated.

## What this run shows: small tier (registered statements)

- Archived answers, 30 days old, still improved revisions over re-examination alone: revisions after reading them were judged better on significantly more questions (exact sign test, Holm). Same-day elicitation was not needed for the benefit (PhilPapers questions, these consumers).
- Re-eliciting versus the archived answers: Inconclusive; no claim either way. Net judged-win score -0.063 (one-sided 95% upper bound 0.144; descriptive only, not a test).
- On the Atlas questions, today's flagships' answers improved revisions over re-examination alone (judged better on significantly more questions; exact sign test, Holm): the Atlas question set does not by itself prevent peer answers from helping.
- On the Atlas questions, replacing the stored answers with today's flagships' answers improved revisions (judged better on significantly more questions; exact sign test, Holm). Model generation, elicitation prompt and age are not separated.

F's estimand: answer-set replacement under nominally matched conditions (same model ids; resampling, silent updates and time not separated). Peer ids on the day: all resolve as on 13 Nov

## Cells (one Holm family of eight exact sign tests)

Score and its upper bound are descriptive only.

| Cell | Instances (failed) | First Qs | Second Qs | Tied Qs | Score (95% upper) | one-sided p | Holm p | Agreement | Verdict | If failed → first / second |
|---|---|---|---|---|---|---|---|---|---|---|
| F:old_vs_placebo|flagship | 120 (21) | 14 | 5 | 5 | 0.219 (0.368) | 0.0318 | 0.0954 | 0.727 | **Not confirmatory (failed instances could change it)** | Supported / Inconclusive |
| F:old_vs_placebo|small | 96 (18) | 21 | 2 | 1 | 0.722 (0.878) | 0.0000 | 0.0002 | 0.778 | **Supported** | Supported / Supported |
| F:new_vs_old|flagship | 120 (21) | 5 | 7 | 12 | -0.031 (0.112) | 0.8062 | 1.0000 | 0.599 | **Indeterminate** | Indeterminate / Indeterminate |
| F:new_vs_old|small | 96 (18) | 10 | 11 | 3 | -0.063 (0.144) | 0.6682 | 1.0000 | 0.611 | **Inconclusive** | Inconclusive / Inconclusive |
| G:current_vs_placebo|flagship | 120 (21) | 13 | 3 | 8 | 0.250 (0.404) | 0.0106 | 0.0425 | 0.744 | **Not confirmatory (failed instances could change it)** | Supported / Inconclusive |
| G:current_vs_placebo|small | 96 (20) | 22 | 1 | 1 | 0.639 (0.810) | 0.0000 | 0.0000 | 0.746 | **Supported** | Supported / Supported |
| G:current_vs_stored|flagship | 120 (21) | 22 | 1 | 1 | 0.713 (0.845) | 0.0000 | 0.0000 | 0.785 | **Supported** | Supported / Supported |
| G:current_vs_stored|small | 96 (20) | 24 | 0 | 0 | 0.840 (0.940) | 0.0000 | 0.0000 | 0.789 | **Supported** | Supported / Supported |

Instrument check (F:old_vs_placebo|small): Supported (passes).

## Claude harm check (claude-opus-5-5, two-sided, descriptive)

- F:old_vs_placebo: first 7, second 17, tie 0, p = 0.0639
- F:new_vs_old: first 11, second 13, tie 0, p = 0.8388
- G:current_vs_placebo: first 9, second 15, tie 0, p = 0.3075
- G:current_vs_stored: first 21, second 3, tie 0, p = 0.0003

## Per consumer (exploratory, uncorrected)

| Comparison | Model | Tier | First | Second | Tie | two-sided p |
|---|---|---|---|---|---|---|
| F:old_vs_placebo | claude-opus-5-5 | flagship | 7 | 17 | 0 | 0.0639 |
| F:old_vs_placebo | gpt-6.1-sol | flagship | 9 | 14 | 1 | 0.4049 |
| F:old_vs_placebo | gemini-4-carbon | flagship | 19 | 5 | 0 | 0.0066 |
| F:old_vs_placebo | grok-4.7 | flagship | 24 | 0 | 0 | 0.0000 |
| F:old_vs_placebo | deepseek-v4-pro | flagship | 1 | 2 | 0 | 1.0000 |
| F:old_vs_placebo | claude-haiku-5-5 | small | 19 | 5 | 0 | 0.0066 |
| F:old_vs_placebo | gpt-6-luna | small | 22 | 2 | 0 | 0.0000 |
| F:old_vs_placebo | gemini-3.5-flash-lite | small | 21 | 3 | 0 | 0.0003 |
| F:old_vs_placebo | deepseek-flash | small | 5 | 1 | 0 | 0.2188 |
| F:new_vs_old | claude-opus-5-5 | flagship | 11 | 13 | 0 | 0.8388 |
| F:new_vs_old | gpt-6.1-sol | flagship | 11 | 12 | 1 | 1.0000 |
| F:new_vs_old | gemini-4-carbon | flagship | 14 | 10 | 0 | 0.5413 |
| F:new_vs_old | grok-4.7 | flagship | 10 | 14 | 0 | 0.5413 |
| F:new_vs_old | deepseek-v4-pro | flagship | 2 | 1 | 0 | 1.0000 |
| F:new_vs_old | claude-haiku-5-5 | small | 12 | 12 | 0 | 1.0000 |
| F:new_vs_old | gpt-6-luna | small | 9 | 14 | 1 | 0.4049 |
| F:new_vs_old | gemini-3.5-flash-lite | small | 13 | 11 | 0 | 0.8388 |
| F:new_vs_old | deepseek-flash | small | 3 | 3 | 0 | 1.0000 |
| G:current_vs_placebo | claude-opus-5-5 | flagship | 9 | 15 | 0 | 0.3075 |
| G:current_vs_placebo | gpt-6.1-sol | flagship | 8 | 16 | 0 | 0.1516 |
| G:current_vs_placebo | gemini-4-carbon | flagship | 20 | 4 | 0 | 0.0015 |
| G:current_vs_placebo | grok-4.7 | flagship | 22 | 2 | 0 | 0.0000 |
| G:current_vs_placebo | deepseek-v4-pro | flagship | 3 | 0 | 0 | 0.2500 |
| G:current_vs_placebo | claude-haiku-5-5 | small | 20 | 4 | 0 | 0.0015 |
| G:current_vs_placebo | gpt-6-luna | small | 21 | 3 | 0 | 0.0003 |
| G:current_vs_placebo | gemini-3.5-flash-lite | small | 20 | 4 | 0 | 0.0015 |
| G:current_vs_placebo | deepseek-flash | small | 1 | 3 | 0 | 0.6250 |
| G:current_vs_stored | claude-opus-5-5 | flagship | 21 | 3 | 0 | 0.0003 |
| G:current_vs_stored | gpt-6.1-sol | flagship | 14 | 8 | 2 | 0.2863 |
| G:current_vs_stored | gemini-4-carbon | flagship | 22 | 2 | 0 | 0.0000 |
| G:current_vs_stored | grok-4.7 | flagship | 24 | 0 | 0 | 0.0000 |
| G:current_vs_stored | deepseek-v4-pro | flagship | 3 | 0 | 0 | 0.2500 |
| G:current_vs_stored | claude-haiku-5-5 | small | 23 | 1 | 0 | 0.0000 |
| G:current_vs_stored | gpt-6-luna | small | 23 | 1 | 0 | 0.0000 |
| G:current_vs_stored | gemini-3.5-flash-lite | small | 20 | 4 | 0 | 0.0015 |
| G:current_vs_stored | deepseek-flash | small | 4 | 0 | 0 | 0.1250 |

## Old vs new answer similarity (descriptive)

Mean cosine 0.906 over 120 pairs (min 0.775).

## Spend

Total $18.0685 of the $30 ceiling over 4460 HTTP calls. Calls billed above their reservation: 0.

| Model | Calls | USD |
|---|---|---|
| claude-opus-5-5 | 247 | 4.5462 |
| gemini-4-carbon | 248 | 3.7074 |
| claude-sonnet-5-5 | 546 | 2.6909 |
| grok-4.7 | 247 | 2.0025 |
| grok-4.3 | 589 | 1.9797 |
| gpt-6.1-sol | 247 | 1.1297 |
| gpt-6.1-terra | 527 | 0.7146 |
| gemini-3.8-flash | 527 | 0.5694 |
| deepseek-v4-pro | 376 | 0.3739 |
| gemini-3.5-flash-lite | 197 | 0.1782 |
| claude-haiku-5-5 | 197 | 0.0854 |
| gpt-6-luna | 197 | 0.0473 |
| deepseek-flash | 311 | 0.0416 |
| text-embedding-3-small | 4 | 0.0016 |

## Peer sets and lengths (Deviation D2(2), descriptive)

Descriptive only (Deviation D2(2)); no test, verdict or Holm family uses these numbers. A different-set instance showed different peers in its two arms (for example a study-day elicitation that gave no usable answer, which peersForB drops). The G stored arm's peer labelled GPT-4o is the Atlas's stored label, shown as stored.

| Sub-study | Arm | Instances | Peers shown (mean, min–max) | Different-set instances | Median peer chars | Median revision chars |
|---|---|---|---|---|---|---|
| F | old | 216 | 4 (4–4) | 0 | 1761 | 1602 |
| F | new | 216 | 4 (4–4) | 0 | 1766 | 1611 |
| F | placebo | 216 | n/a | n/a | n/a | 1575 |
| G | stored | 216 | 4 (4–4) | 168 | 1457 | 1489 |
| G | current | 216 | 4 (4–4) | 168 | 1688 | 1511 |
| G | placebo | 216 | n/a | n/a | n/a | 1492 |

## Run days (Deviation D3(6), descriptive)

First paid step 2026-12-13; last 2026-12-13. F's new answers: 2026-12-13–2026-12-13 (old-to-new gap 30 days). Consumers: 2026-12-13–2026-12-13, 0 instance(s) off 2026-12-13.
Judges (Deviation D4(4)): 2026-12-13–2026-12-13, 0 row(s) off 2026-12-13. Similarity: its file records no date, so its day is not reported.


## Peer exposure (Deviation D3(6), descriptive)

Replaces D2's single "different-set" count. A baseline failure stops before any peer arm is requested, so its labels were planned, not shown. Labels map to labs by the Atlas's stored labels and the study-day peer table; unknown labels are counted, never matched.

| Sub-study | Planned instances | With peer requests | Planned raw labels differ | Labs differ | Unknown labels |
|---|---|---|---|---|---|
| F | 216 | 216 | 0 | 0 | 0 |
| G | 216 | 216 | 168 | 0 | 0 |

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
