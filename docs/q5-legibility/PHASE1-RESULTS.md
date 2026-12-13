# Question 5, phase 1: results (verifier legibility-001)

Run 2026-12-05 under the preregistration (commit ea37a38) with Deviations D1–D6, each pushed before the calls it covers.
Problem: OMN-WORK-1796483167585-e6e4ef2d. Key: `key/key-v3.canonical.json`, sha256 93d9b569…a0d045 (matches the registered hash).

## Verdict: FAIL

All four complete families fall far below the 0.80 pass bar. The fail is **not** produced by incompleteness: every complete family is below the bar. A fail answers milestone 3, as declared.

| Family | Model | Sessions scored | Score | Builder-exposed items | Other items |
|---|---|---|---|---|---|
| Claude (builder, reported separately) | claude-sonnet-5-5 | 2 | 0.281 | 0.028 | 0.433 |
| GPT | gpt-6.1-sol | 2 (re-run, D4) | 0.281 | 0.083 | 0.400 |
| Gemini | gemini-4-carbon | 1 of 2 (re-run, D4) | 0.292 | 0.000 | 0.467 |
| Grok | grok-4.7 | 2 | 0.260 | 0.056 | 0.383 |
| DeepSeek | deepseek-v4-pro | 2 | 0.250 | 0.000 | 0.400 |

Gemini's second session is **unscored**: gpt-6.1-sol's grade list failed to parse twice (stop reason `stop`, not the D6 cap), so under D3 it stays unscored and Gemini is not a complete family.

## Where the record failed a cold reader

Grouped by the key author's own guess of where each fact lives (`visibility_guess`), the mean credit across the 9 scored sessions:

| Where the fact lives | Items | Mean credit |
|---|---|---|
| a public page | 10 | 0.62 |
| the public API only | 6 | 0.06 |
| an unmerged branch or PR | 7 | 0.00 |
| the repository only | 1 | 0.00 |

15 of 24 items received no credit in any session. Facts that exist only in the API were almost never reached within 8 fetches cut at 12,000 characters, and facts off the public surface could not be reached by design. Scores are nearly identical across five families, which points at the record, not at the readers.

## Measurement notes

- Grade coverage: every scored session was graded on all 24 items by both scorers, with no duplicate or unknown labels.
- No receiver session read the three Q5 attempts that were released before the re-run (D4 flag: 0 of 10).
- Miss classification (missing / buried / misleading) is **deferred** (D5): it costs about $1 per session. Only GPT #1, GPT #2 and Gemini #1 are partly classified, and Dot's finding (the classifier sees only the first 60,000 of up to 96,000 fetched characters) applies to those classes.
- Word limit: some accounts exceeded 1,500 words (Claude #2 2,079; Grok ~1,840; Gemini #2 1,595). The harness does not enforce the limit, and scoring did not penalise it.
- The instrument needed six deviations. D4 (GPT receivers failed on the chat API; Gemini accounts were cut by an output cap) and D6 (scorer replies cut by an output cap) were instrument failures caught and repaired before re-running only the affected parts.
- Spend: about $10 for the phase, under the registered $15 cap.

## Next: milestone 4

Fix the public record where it failed (bring API-only and branch-only facts onto pages a newcomer reaches first, within the 12,000-character cut), log every change with its date, then run `legibility-001-rerun` with the same key, prompt and families.
