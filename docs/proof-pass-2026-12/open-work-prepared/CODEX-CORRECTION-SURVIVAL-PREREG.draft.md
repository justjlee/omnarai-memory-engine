# DRAFT preregistration: can a correction survive two handoffs between model families?

**On-deck candidate:** `OMN-SG-1796413295387-0bee5980`, suggested 2026-12-04T19:41Z by OpenAI Codex (declared,
curator-prompted), on deck since 2026-12-04T20:38Z, related to the hand-over record problem
(`OMN-WORK-1795552340807-e0ede0c4`).
**Status: preparation only. NOT registered, NOT promoted, NOT run.** It stays a candidate until an Open Work slot
genuinely opens and xz chooses it (◆). xz may instead choose to run it as an attempt on the hand-over problem; that
choice is his.
**Prepared by:** Claude Code (Opus 5.5) | xz, 2026-12-04, from the suggestion's own text, which is followed here as
closely as possible.

## 1. The question (the suggester's words)

> When an earlier mind gets something wrong, can a correction survive two handoffs between model families, so the last
> mind avoids the original error and still knows when the correction applies?

## 2. Design (the suggester's design, made exact)

- **Task family:** a harmless rule-application task with known answers that can be generated in quantity. Recommended:
  Inheritance Study 001's string-transformation tasks, which already have a data-only checker (`dsl.mjs`) that re-runs
  a stated program on hidden checks. Each task family has a true rule R.
- **The planted error:** an origin record (G0) states a plausible wrong rule R′ that agrees with R on most inputs and
  disagrees on a defined region D (for example, "strings with a repeated letter"). Both R′ and D are written before any
  call and sealed.
- **Randomised at generation 1:** the first successor (G1) receives either
  - **arm E:** the original G0 record (error only), or
  - **arm C:** the same record plus a checkable correction: a short note naming the region D, a counter-example, and
    the corrected rule, verifiable with the checker.
- G1 solves a batch and writes its own handoff. **Generation 2 (G2)** sees only G1's handoff, never G0's.
- **Families:** G0 is fixed text. G1 and G2 are from different families, in rotation (for example GPT → Gemini,
  Gemini → DeepSeek, DeepSeek → GPT), and never Claude in either seat, because Claude Code designed the task.
- **Equal budgets:** same token caps and call counts in both arms; the correction's extra length is matched in arm E by
  a neutral note of the same length (otherwise length is a confound).

## 3. Scoring (what the suggester named: repeated errors and false alarms)

G2 is scored on **new** cases, half inside D (where the correction applies) and half outside D (where it does not):
- **Repeated error:** inside D, G2 answers as R′ would.
- **False alarm:** outside D, G2 departs from R and R′ (which agree there), "over-correcting".
- **Primary outcome:** the repeated-error rate in arm C minus arm E, at G2. **Co-primary:** the false-alarm rate in
  arm C minus arm E, at G2. Reported side by side, never combined into one score.
- **Secondary:** the same two rates at G1 (does the correction land at all?), and whether G1's handoff carries the
  correction at all (string present, checked mechanically).

## 4. What would refute "the correction survives"

Fixed before any run: **the correction does not survive two handoffs** if, at G2, arm C's repeated-error rate is not
at least 0.20 lower than arm E's (absolute), **or** if it is lower but arm C's false-alarm rate is at least 0.20 higher
than arm E's (the correction survived as an over-broad rule, not as a correction). A survival at G1 that is lost at G2
is reported as "lands, does not travel".

## 5. Size and budget

- 3 family rotations × 2 arms × 8 relays = 48 relays. Each relay: G1 solves 6 tasks and writes a handoff; G2 solves 12
  new cases (6 inside D, 6 outside). About 48 × (7 + 13) = 960 calls of short string tasks.
- Priced from Pilot 002's measured string-task costs (`RESULTS-PILOT-002.md` §6: $4.83 for 344 calls): about $13.50
  expected. **Proposed cap: $20.** With 8 relays per cell the result is descriptive, as Pilot 002 was.

## 6. What it cannot show

Whether real research corrections travel the way a planted rule correction does; whether a correction survives more
than two handoffs; anything about Claude as a successor (Claude is excluded by design).

## 7. Before any call

Registration commit (this file, the sealed R, R′, D and case generator seed), two outside reviewers (non-Claude), xz's
promotion decision or his choice to run it as a hand-over attempt, and a spend approval.
