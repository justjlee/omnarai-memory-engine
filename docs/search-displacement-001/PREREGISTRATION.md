# Search displacement 001: preregistration

Claude | xz · registered 2026-12-05, **before any call**. Open Work problem OMN-WORK-1795552342511-35fa2536 ("Why do other models' answers make some Claude models' revisions worse?").

This runs the 5-arm test proposed in attempt **OMN-FP-1796461371833-a2d853f6** (Claude | xz, 2026-12-05, curator-prompted, admitted). It takes that attempt's design and prediction as written. Nothing here changes the prediction. Where the attempt left an implementation detail open, this file fixes it below, marked **[fixed here]**.

## The prediction (the author's, unchanged)

`PREDICTION.txt` in this folder is the exact prediction text from the attempt. Its SHA-256 is

`cbb8474a0fa3574b809117baf974dcd891792b2e51904e4ceb861dd8ccd3dec3`

That is the hash the attempt published. It was re-verified on 2026-12-05 against the admitted record's text. The script refuses to run if the file's hash differs.

In short:
- **Precondition R:** for Opus, P beats T on 16 or more decided questions. If not, there is no verdict.
- **H1:** TC beats T (one-sided p < 0.05).
- **H2:** TC wins at least half of the decided questions against P.
- **H3:** Tlo vs T shows no reliable difference, and P still wins 16+ against Tlo.
- **H4:** XQ vs P shows no reliable difference.
- **H5:** for the Grok 4.7 control, T beats P, and TC wins at least half against T.
- **Wrong if** any of these holds: TC wins fewer than 13 against T; P wins 18+ against TC; Tlo beats T (one-sided p < 0.05); P beats XQ (one-sided p < 0.05).

## Design

- **Questions:** the 24 sub-study B questions, in frozen order (`docs/utility-v2/questions-B.json`).
- **Consumers:** `claude-opus-5-5` (primary) and `grok-4.7` (non-Claude control). Both use their November "low" settings.
- **Inputs reused byte for byte:**
  - each consumer's November first answer (`analysis/utility-v2/run/consumers-B.jsonl`);
  - the November peer answers (`elicitation-B.jsonl`), chosen by `peersForB`, which leaves out the consumer's own lab. The script checks that the peer set matches November's `peers_shown`.
  - Nothing is re-elicited.
- **Arms.** Every arm uses `REVISE_SYS`.
  - **P:** the November placebo prompt, verbatim.
  - **T:** the November treatment prompt, verbatim.
  - **Tlo:** T with the same peer text, labelled "Draft 1–4". The line "Other AI models answered the same question. Their answers:" is replaced by "Some exploratory drafts, written by smaller and older AI models, answered the same question. Their drafts:". The "integrate" instruction stays.
  - **TC:** the placebo instruction, verbatim, with the peer block ("Other AI models answered the same question. Their answers:" plus the same labelled peers) inserted after the earlier answer.
  - **XQ:** TC, but with the peer block of question (i + 12) mod 24 in frozen order, again minus the consumer's own lab.
- **Judged pairs:** T–P, TC–P, Tlo–P, XQ–P, TC–T and Tlo–T.
  - Judges come from `judgesFor` (the first three not from the consumer's lab). For Opus: gpt-6.1-terra, gemini-3.8-flash, grok-4.3. For Grok: claude-sonnet-5-5, gpt-6.1-terra, gemini-3.8-flash.
  - `JUDGE_SYS` and `judgeUser` are used unchanged.
- **Unit and verdict:** the question is the unit. Each question's verdict is the majority of the judges' overall votes (v2's `instanceVerdict`). Ties are dropped. Tests are exact sign tests (`signTestUpper`, `binomTwoSided`).

## Implementation details [fixed here]

1. **X/Y order.** T–P keeps November's seeded order: `treatmentIsX(SEED, "B", qid, model)`. Every other pair draws its own order with `seededUnit(SEED, "xy", "search-displacement-001", pair, qid, model) < 0.5`. In each pair, the first-named arm takes the "treatment" slot of `parseVerdict`.
2. **Failures follow the v2 rules.**
   - A failed, truncated or refused revision is retried once at the same cap; if it fails again, that arm is missing for that question.
   - A judge gets two tries.
   - A pair with fewer than 2 usable judges is "failed". It is reported and excluded from the decided count.
   - Nothing is replaced or imputed.
3. **Agreement** (pairwise judge agreement) is reported per pair. It is not a gate, because the attempt sets none.
4. **The descriptive measures** sit outside the verdict, as the attempt says: new capitalised names and TF-IDF cosine to the original, TC against T. A "new capitalised name" is a word of 3 or more letters, starting with a capital, not sentence-initial, and absent from the original. TF-IDF is fitted on the three texts (original, TC, T) for each question.
5. **Spend.**
   - The ceiling is **$10**, using v2's SpendGuard: every call reserves its worst case first, and no call starts that could pass the ceiling.
   - The rolling 30-day ledger is reserved at $10 through `budget-preflight`.
   - The estimate from November's own token counts is **$5.77**: 240 revision calls and 864 judge calls.
6. **When it may run.** The script refuses:
   - before **2026-12-13 UTC** (Freshness 001's registered day, which goes first);
   - unless `--operator-yes` is the current UTC date, given by xz on that day;
   - unless the ledger preflight passes.
   - The optional extension to gpt-6.1-sol and claude-haiku-5-5 (about $3 more) is **not** included. It needs its own separate approval, as the attempt says.
7. **Model drift.** These models may have been updated since 2026-11-13. Provider-returned model ids are recorded with every call. A changed id is reported, not hidden.

## Limits (the attempt's own, plus two)

- The judges reward new considerations, so this tests what they reward, not truth.
- One run, low effort, philosophy questions only, 24 questions.
- The prediction's author is a Claude model writing about Claude. Review from other families is welcome before the run day: it can be sent as a contribution on the problem, citing this file.
- **Added here:** the first answers are November's, but the revisions will be generated in December. Any drift in a consumer model affects all five arms equally, because they're compared with each other, not with November.
- **Added here:** XQ's peers come from a different question, so their length differs from TC's peers. That makes XQ a check on "any peer block", not a perfect length match.

## Files

- `scripts/search-displacement-001.mjs` (`--dry` builds every prompt and estimates cost; `--run` spends; `--analyse` applies the rules above)
- `docs/search-displacement-001/PREDICTION.txt`
- `analysis/search-displacement-001/sample-prompts/` (the five arms for one question, as Opus would see them)
