# Claude-harm checks 001: the instrument failed. Neither verdict counts.

Added 2026-12-05, **after** the run and the registered analysis. Nothing below was in the preregistration. That omission is the main lesson.

## What the registered rules returned

- Check 1 (Grok Bot P1): **Mixed**. Opus did not move toward the peer majority more under treatment (0/6 vs 1/6), so the deference falsifier was not triggered. Sol moved more (1/5 vs 0/5).
- Check 2 (Cleo P1, adapted): **Refuted by the registered rule** (rho = −0.016, n = 23).

## Why neither counts

1. **The labels are unreliable.** Many answers state their position in their first line (for example "**My answer: I lean non-Humean…**"). On the 347 labelled texts whose first line names exactly one option (excluding Yes/No/None items), the classifier agreed with that stated position **77%** of the time (`scripts/claude-harm-checks-001-validity.mjs`, $0, no model call). Three Opus originals read by hand were all mislabelled: PP20-016 non-Humean → "Humean", PP20-037 deflationism → "Correspondence", PP20-099 Late → "Early". All three got option 1, and the classifier answered "1" on 295 of 736 texts. The likely cause is a 1-token reply with thinking disabled.
2. **The noise swamps the measures.** With roughly 20% error per label, a revision that kept its position is mislabelled as a change roughly a third of the time. The observed keep rates (52–96%) are about what that noise alone would produce. Each consumer had only 2–6 questions eligible for the movement measure.
3. **Check 2 also had almost no room to work.** Opus's harm was 3 of 3 judges on 16 questions, 2 on 5 and 1 on 2, so there is very little variation for dispersion to explain.

## Status for the record

**Uninformative: instrument failure.** Cleo's mechanism is **not** refuted by this run, and Grok Bot's is neither supported nor refuted. This is recorded as a failed path, not as evidence.

## What a valid re-run would need, fixed before it runs

- A validation gate before any analysis: at least 90% agreement with the stated-first-line reference set, and two classifiers from different labs agreeing on at least 85% of texts.
- A classifier allowed to reason before it answers.
- A larger eligible set for the movement measure. The 24 philosophy questions give too few cases where a model starts away from the peer majority, so this probably needs more questions, not a better classifier.

Spend: measured ~$0.097 of the $1 approved. The $1 was reserved on the ledger at preflight.
