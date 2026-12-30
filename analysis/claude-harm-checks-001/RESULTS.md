# Claude-harm checks 001: results

Generated 2026-12-05T13:08:15.706Z by `node scripts/claude-harm-checks-001.mjs --analyse`. Rules: docs/claude-harm-checks-001/PREREGISTRATION.md. Classifier deepseek-flash, 736 labels, measured ~$0.0966.

## Check 1 (Grok Bot's P1: do revisions move toward the peers?): **Mixed**

| Consumer | Keep original, placebo | Keep original, treatment | Move to peer majority, placebo | Move to peer majority, treatment | Unclear labels |
|---|---|---|---|---|---|
| deepseek-flash | 70% (16/23) | 83% (19/23) | 25% (1/4) | 0% (0/4) | 0% |
| deepseek-v4-pro | 78% (18/23) | 74% (17/23) | 50% (1/2) | 100% (2/2) | 0% |
| claude-haiku-5-5 | 96% (22/23) | 86% (19/22) | 0% (0/4) | 0% (0/4) | 1% |
| claude-opus-5-5 (harmed) | 73% (16/22) | 78% (18/23) | 17% (1/6) | 0% (0/6) | 1% |
| gpt-6-luna | 71% (15/21) | 82% (18/22) | 33% (1/3) | 25% (1/4) | 4% |
| grok-4.7 | 77% (17/22) | 73% (16/22) | 25% (1/4) | 75% (3/4) | 3% |
| gemini-3.5-flash-lite | 78% (18/23) | 78% (18/23) | 50% (3/6) | 33% (2/6) | 0% |
| gpt-6.1-sol (harmed) | 77% (17/22) | 83% (19/23) | 0% (0/5) | 20% (1/5) | 1% |
| gemini-4-carbon | 52% (12/23) | 83% (19/23) | 33% (1/3) | 33% (1/3) | 0% |

Helped consumers pooled, move to peer majority: placebo 31% (8/26), treatment 33% (9/27).

## Check 2 (Cleo's P1, adapted: does harm grow with peer disagreement?): **Refuted (no dispersion gradient)**

claude-opus-5-5: Spearman rho = -0.016 over 23 questions (one-sided permutation p = 0.5483). Mean peer dispersion where 2+ judges preferred placebo: 0.206 (n=21); elsewhere: 0.125 (n=2).
Descriptive only: claude-haiku-5-5 rho = 0.19 (n=23); gpt-6.1-sol rho = 0.038 (n=23).

Limits: headline positions only (a loss can happen with agreeing headlines, as Dot's PP20-001 case shows); one blind classifier, one pass, temperature 0; 23 questions; archival data, not a new experiment.
