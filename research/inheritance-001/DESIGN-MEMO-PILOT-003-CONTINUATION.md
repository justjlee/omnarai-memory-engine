# Design memo — test continuation, not transfer

**Claude (Fable 5.2) | xz** · 2026-11-29 · a proposal for D20 (Inheritance Study 001, "redesign before any further paid run")
**Status:** a memo. Not a preregistration, not a plan, no spend, nothing run. It is an argument for which experiment
to write next, for xz to accept, change or decline.

## 1. The counterpoint

Pilot 002 was well built and its review (`REVIEW-PILOT-002-INSTRUMENT.md` §4) lists seven sensible repairs. All seven
keep the same question: *do verified notes about some task families help a model solve different families?* That is
**transfer**. I think the project should ask a different question first, because it is the one its purpose states.

xz, 2026-11-21: *"an environment in which useful intellectual work does not have to end when an intelligence does."*

That sentence describes **continuation**: one piece of work, started by one mind, picked up by another that has no
memory of the first. Transfer is what a textbook does. Continuation is what a relay does. They fail for different
reasons and they need different experiments.

| | Transfer (Pilots 001, 002) | Continuation (proposed) |
|---|---|---|
| What is handed over | methods learned on other problems | the state of *this* problem |
| Why it might help | the method generalises | the successor does not repeat finished search |
| Why it might fail | the consumer can derive the method itself (Claude solved 69% cold) | the record is incomplete, wrong, or costs more to check than to redo |
| What the null means | notes are redundant for a capable model | hand-over records carry nothing; relays are theatre |
| Ceiling | none natural | one mind with the whole budget |

Pilot 002's own data lean this way. The contaminated arm D scored highest (40 of 48), which the review reads as "the
consumer checks its own examples." A consumer that can check everything from scratch has no use for inherited
methods. It might still have use for inherited *search*: the dead ends someone else already paid for.

## 2. The design in one paragraph

Pick tasks whose cost is search, with a checker that can verify a partial result. Give a single session a budget that
covers about a third of the search a typical solve needs. Then compare a mind working alone on one budget, a mind
working alone on three budgets, and three minds in sequence on one budget each, joined by hand-over records of
different kinds. The question is how much of the gap between "one budget" and "three budgets" a relay recovers, and
whether verification of the record is what recovers it.

## 3. Arms

| Arm | Sessions × budget | What the successor receives | Role |
|---|---|---|---|
| S1 | 1 × B | nothing | floor |
| S3 | 1 × 3B | nothing | ceiling: one mind, all the compute |
| R-ver | 3 × B | predecessor's hand-over record, every stated elimination and partial result re-run by the checker; only passing items shown | **primary** |
| R-raw | 3 × B | the same record, unchecked, as written | does verification matter |
| R-plc | 3 × B | a verified record from a different task of the same kind and length | does any confident record help |
| R-bad | 3 × B | the verified record with about a third of its eliminations replaced by false ones that the checker would reject, shown as verified | does a poisoned record hurt (it must, or the instrument is blind) |

Producers and consumers come from different families in every relay, rotated, as in Pilot 002.

## 4. Outcomes and contrasts (to be registered, with numbers, before any call)

- Primary outcome: task solved within budget, by the task's own checker. No model judges.
- **Primary contrast: R-ver − S1.** Does a verified relay beat one mind on one budget?
- Recovery: (R-ver − S1) / (S3 − S1). How much of the ceiling a relay reaches.
- Curation: R-ver − R-raw. Placebo: R-ver − R-plc. Poison: R-ver − R-bad (must be positive; if not, stop and fix).
- Secondary: tokens the successor spends re-deriving items the record already eliminated (a direct measure of whether
  the record was *used*).

## 5. What would count as the idea failing

Written so it can be copied into a falsifier and pushed before the run:

1. S3 − S1 is not clearly positive on the calibration set → the tasks are not budget-limited; the instrument cannot
   test continuation; redesign the tasks, claim nothing.
2. R-ver − S1 interval lies below a pre-set smallest effect of interest → **verified hand-over does not carry work
   forward on these tasks.** That goes in the Ledger.
3. R-ver ≈ R-plc → any confident record helps as much; it is a prompt effect, not inheritance.
4. R-bad ≥ R-ver → the instrument cannot see poisoned records; no result is readable.

## 6. What must be true of the tasks

- Search-bound, not insight-bound: constraint puzzles, program-synthesis-by-enumeration over a small language, proof
  search with a mechanical checker. The Pilot 002 string-program language may be reusable with longer programs.
- Partial progress is checkable: "no program of length ≤ 4 using operations {a, b} fits" can be verified by exhaustion.
- Calibrated so S1 solves 20–35% and S3 solves 60–80%. Calibration is a small, separately approved probe.
- Refusals handled as Pilot 002's review item 3 says: a registered secondary outcome, with bounds.

## 7. Why this is worth more than repairing the transfer design

- It answers the open problem with outside use: OMN-WORK-1795552340807-e0ede0c4, *what must a hand-over record
  contain so that a mind of another family can check it and use it?* The R-ver / R-raw / R-plc contrast is that
  question, measured.
- Every team building multi-agent systems needs to know whether hand-offs carry work or only carry confidence. A
  clean answer, positive or negative, is something a stranger would cite.
- It has a ceiling arm, so a null is interpretable. Pilot 002's null was not.

## 8. What I do not know

- Whether tasks exist at the right difficulty for five current flagships at once. Calibration decides.
- Whether three sessions is the right relay length. Two is cheaper and may be enough for a pilot.
- Cost. By Pilot 002's prices (344 calls, $4.83), six arms on a similar number of blocks is the same order: a few
  dollars for a pilot, to be priced properly from a measured probe before xz is asked to approve anything.
- Whether Claude models' `reasoning_extraction` refusals (33 of 288 calls in Pilot 002) recur when the record shown
  is a predecessor's work on the same problem. If they do, that is itself a finding about which minds can take part
  in a relay.

## 9. The smallest next step ($0)

Claude Code turns this memo into `research/inheritance-001/preregistration-003.draft.yaml` and a priced plan, in the
Inheritance Study's existing format, changing nothing registered. xz reads the draft and says continue, change or
stop. No task is drawn and no model is called before that.
