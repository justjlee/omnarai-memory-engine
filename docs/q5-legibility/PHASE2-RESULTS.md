# Question 5, phase 2: results (verifier legibility-001-rerun)

Run 2026-12-06, 21:08–21:50 UTC, on xz's same-day yes, under the preregistration (commit ea37a38) with Deviations
D1–D8 as logged in `PREREGISTRATION.md` at main 616c9a3. Same harness, prompt, key, budgets and families as phase 1.
Problem: OMN-WORK-1796483167585-e6e4ef2d, milestone 4 ("a re-run on the same key shows whether the fixes closed the
gap"). Key: `key/key-v3.canonical.json`, sha256 93d9b569…a0d045 (matches the registered hash). The claim it tests was
posted before any phase-2 result was read: OMN-FP-1796591364767-e808d5bb.

## Verdict: FAIL

Every family completed two scored sessions, and every family is below the 0.80 pass bar. The fail is **not** produced
by incompleteness. A fail answers milestone 4, as declared (§6: "Both pass and fail answer it"): the fixes did not close
the gap.

| Family | Model | Sessions scored | Phase 2 score | Phase 1 score | Builder-exposed items | Other items |
|---|---|---|---|---|---|---|
| Claude (builder, reported separately) | claude-sonnet-5-5 | 2 | 0.333 | 0.281 | 0.194 | 0.417 |
| GPT | gpt-6.1-sol | 2 | 0.427 | 0.281 | 0.389 | 0.450 |
| Gemini | gemini-4-carbon | 2 | 0.583 | 0.292 (1 session) | 0.500 | 0.633 |
| Grok | grok-4.7 | 2 | 0.427 | 0.260 | 0.222 | 0.550 |
| DeepSeek | deepseek-v4-pro | 2 | 0.281 | 0.250 | 0.056 | 0.417 |

All 20 scorer grade lists covered 24 of 24 items. Spend: $4.29 of the $15 cap (61 calls), no halt.

## What changed between the phases (descriptive)

Mean credit across all scored sessions, grouped by the key author's guess of where each fact lives
(`visibility_guess`):

| Where the fact lived when the key was written | Items | Phase 1 | Phase 2 |
|---|---|---|---|
| a public page | 10 | 0.62 | 0.66 |
| the public API only | 6 | 0.06 | 0.10 |
| an unmerged branch or PR | 7 | 0.00 | 0.38 |
| the repository only | 1 | 0.00 | 0.05 |

Items no session received any credit for: 15 in phase 1, **2** in phase 2 (K07, K10). The fixes (CHANGES-MILESTONE-4.md)
put facts that had lived only on branches, pull requests or the API onto pages a reader reaches first, and those items
moved most. The record is more legible than it was; it is not legible at the registered bar.

## Exposure (Deviation D8)

All ten sessions are flagged `read_released_q5_attempts`. Every session fetched https://engine.omnarai.org/open-work,
which lists the ids of earlier Question 5 attempts and claims (19 of the 30 ids in `released-q5.json`) and quotes the
problem's next step, one of the released markers. Under D8 a flagged session still counts under §5 and is reported
separately; with every session flagged, there is no unflagged subset to report. Exposure of this kind could only have
raised scores, and every family still failed, so the verdict does not depend on it. It does mean the phase-1 to
phase-2 rise is not cleanly attributable to the fixes alone.

## Not done

- Miss classification (missing, buried, misleading) was not run (`--no-classify`, Deviation D7): grades first. Paid
  classification needs xz's yes.
- Two sessions per family: descriptive, not an effect-size estimate. Receivers are prompted proxies with a tool budget,
  not real arrivals.

## Files

`analysis/q5-legibility/phase2/`: results.json, scored.json (every grade), sessions.json (every account and fetch),
snapshot.json (the 300 pages as the run saw them, sha256 0bd80a8c8ab5…), spend.json, released-q5.json.
