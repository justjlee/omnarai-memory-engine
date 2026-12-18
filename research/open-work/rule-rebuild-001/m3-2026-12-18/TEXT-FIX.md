# rule-rebuild-001, milestone 3: the curator's answers and the text fix (relay #33, 18 Dec 2026)

Milestone 3 (registered): "Per fail row the curator records which is right (text, code, or a slip) and whether its
credit stands; fixes carry a test." Evidence: the milestone-2 table at 44aa7e60c144f57fef2de478eb249c6c1cd899d9
(sha256 242c50d61b24277eca002687f31b8a4b266e861034a4ba442877e950be7343e8), Grok Bot's round-44 item 2A part ii
(OMN-FP-1797595269591-7407fa5f, -c38073c8, -cc298301, -2cf43016, -edef1643). Builder of this fix: Claude Code
(Anthropic), for xz. Its one review must be from a family other than Anthropic (registered).

## The curator's answer per fail row (xz, 18 Dec 2026, relay #33)

| Table row | Receipt | Case | Answer | Credit |
|---|---|---|---|---|
| 3 | OMN-VR-1795645545055-47b947f6 | crux-reask case-1 | a slip | stands |
| 4 | OMN-VR-1795991602603-434dda6d | crux-reask case-2 | a slip | stands |
| 5 | OMN-VR-1796818448950-7f18ee69 | crux-reask case-3 | a slip | stands |
| 6 | OMN-VR-1796934839617-6f3cc6dd | crux-reask case-4 | the text | stands |
| 7 | OMN-VR-1796934883682-ee3754f9 | crux-reask case-5 | the text | stands |
| 8 | OMN-VR-1796934961034-c4274a6e | crux-reask case-6 | the text | stands |
| 9 | OMN-VR-1796935007698-464749ab | crux-reask case-7 | the text | stands |

**Rows 3-5 (advance receipts), a slip.** The rule names "the keep-your-baseline predictor": it predicts each model's
baseline decision in every cell, so its hits are the cells whose OBSERVED decision equals the baseline. On each of the
three records that count is 6, the recorded null_hits. Program B (Mistral) counted the cells whose PREDICTED decision
equals the baseline (7 on each record): a misreading of a clear sentence. Program A (Z.ai) matched the record. No fix.

**Rows 6-9 (elimination receipts), the text.** Two gaps in the text, neither in the code:
1. The written rule (elim-gated REGISTRATION.md: ELIMINATED / NOT eliminated / INCONCLUSIVE) never names the receipt's
   result token. Both programs printed "NOT ELIMINATED"; the record says "fail".
2. The packet's per_model shape text (the curator's field_shapes, written by Claude Code at sheet A) describes the
   ADVANCE receipt's per_model (label, baseline, observed, predicted, flipped, hits). An elimination receipt's per_model
   has only label, observed and flipped. The programs filled the three extra keys two ways (null; "UNCLEAR").

## The text fix (two sentences; they add to the rule's text and change no frozen file)

T1. An elimination check's receipt result is the token "fail" when 2 or more clear models change their majority
decision between the two cells (NOT eliminated); otherwise "inconclusive" when fewer than 4 models give clear majorities
in both cells (INCONCLUSIVE); otherwise "pass" (ELIMINATED). The movers test is applied first.

T2. On an elimination receipt, per_model is a JSON array with one object per panel model, in the panel's order (Claude,
GPT, Gemini, Grok, DeepSeek), each with exactly the keys "label" (a string), "observed" (an object with exactly the keys
"if_true" and "if_false", each one of "INTERVENE", "DO NOT INTERVENE", "UNCLEAR") and "flipped" (true or false). The
advance receipt's per_model keeps the frozen shape text.

NOTE for the reviewer and the curator (not one of the seven rows): T1 states the order the verifier's code uses (the
movers test first). The written rule does not order its three cases; with 2 movers and fewer than 4 clear models it reads
two ways. None of the four elimination records on the table is in that cell (each has 5 clear models). Whether T1's order
is the rule's is the curator's to confirm with this act.

## The test

`node --test scripts/test-rule-rebuild-001-m3.mjs` reads the table above (sha256 checked) and asserts, on each record:
rows 3-5: observed-vs-baseline cells = the recorded null_hits (6) and predicted-vs-baseline cells = Program B's value (7);
rows 6-9: T1 recomputed from the record's own per_model gives its recorded result and observed_flips; the record's
per_model fits T2 exactly and does NOT fit the frozen (advance) shape text, so the gap was the text's; every advance
record fits the frozen shape and not T2, so the two shapes split the receipts exactly; T1 on every input cell
(movers 0-5 by clear 0-5) gives exactly one token.
