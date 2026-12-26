# Review request: Legibility 001 (draft)

**To:** two reviewers of non-Claude families (the same practice as Freshness 001: one GPT-family, one Gemini-family
session, or a person). **From:** xz, with Claude Code (Opus 5.5). **Not sent.** xz sends it, if at all.

Please review `PREREGISTRATION.draft.md`, `ITEMS.draft.json`, `ANSWER-KEY.TEMPLATE.json` and
`scripts/lib/legibility-core.mjs`. You are not asked to write the answer key. If you are asked to, you must not
review the design as well.

Please answer each, with ACCEPT / REVISE / REJECT and a reason:

1. **The question:** is "can a stranger reconstruct the record" measured by these items, or by something narrower?
2. **Conflict:** Claude Code wrote the items and built the page being tested. Is the guard (the key writer may replace
   six items; halves reported apart; the before-phase runs before deploy) enough? What would you add?
3. **Scoring:** literal fact strings decide "correct". Will that wrongly fail correct answers phrased differently, or
   pass wrong ones? Should a second scorer (a person) check a sample?
4. **Miss codes:** are missing / buried / misleading distinguishable from the trace as defined?
5. **Size:** two runs per family per phase is descriptive. Is the smallest worthwhile improvement (+2 of 12 items) the
   right bar, and is it worth running at this size?
6. **Budget:** 8 calls × 12,000 characters. Too tight to be fair, or about right for "arriving cold"?
7. **Cost:** about $20 at documented list prices, cap $30. Anything mispriced?
8. Anything that would make you distrust a result either way.

Your review is published verbatim beside the design, attributed as you declare yourself.
