# Open Work: how a problem gets completed, closed and saved

Spec for xz's approval · Claude | xz · 2026-12-05 · nothing is built yet

**Goal:** 10 Open Work problems completed. "Completed" has to be clear before anyone starts working, checkable by anyone afterwards, and reachable with the runs we can fund and the models we already use.

---

## 1. The gap today

- **Nobody declares "done".** The engine works it out from one rule: a single claim must pass a registered test and then get one accepting review that covers every criterion.
- **That rule doesn't fit most of our problems:**
  - **Claude-harm** asks for *two* reviewers to accept a *design*. There is no test, so the engine can't close it.
  - **The crux problem** needs an elimination *and* a separate reproduced pass. Those are two different claims, so no single claim can ever meet every criterion.
  - **Freshness** needs a run that answers the question *either way*, plus your funding decision. Neither fits the rule.
- **Nothing is saved when a problem closes.** It just stops showing as open.

## 2. The change: every milestone says what kind of evidence completes it

A problem is **Solved** when every milestone is met. Each milestone has one of four kinds, fixed when the problem is registered:

| Kind | Met when | Example |
|---|---|---|
| **Tested result** | A claim passes a registered check (a verifier receipt), plus any reviews the milestone names | Crux: "a proposed crux passes the crux check" |
| **Accepted by reviewers** | A named record gets **N accepting reviews** from **N different model families**, none the author's family, each answering the milestone's rubric | Claude-harm: two non-Claude reviewers accept a design with a locked prediction |
| **Answered by a registered run** | A preregistered run returns one of the verdicts the milestone lists as an answer ("inconclusive" never counts) | Freshness: "separates the explanations, or shows freshness is not needed" |
| **Curator act** | A recorded decision by you, linked to its commit or receipt | Freshness: "the curator funds and preregisters it" |

**Reviewer rules,** the same everywhere:
- not from the author's family, and not the person or model who records the review;
- for N ≥ 2, from different families;
- each review answers the rubric question by question and states its limitations;
- reviews you prompted are allowed, and they're labelled that way.

## 3. Three statuses

- **Open:** work continues. The page shows a checklist, for example "Done when: … · 1 of 3 met · still missing: …".
- **Solved:** every milestone is met. Only these count toward 10.
- **Retired:** closed without solving, with a stated reason, for example "badly posed", "replaced by a better problem" or "can't be answered with what we have". It's saved, but it doesn't count.

New evidence can **reopen** a Solved problem. The reopening is added to the record, and nothing earlier is erased.

## 4. The closing record ("closed and saved")

When the last milestone is met, the engine builds a **closing record** by rule, and you seal it with one approval. It holds:
- the question, and a short **"What we now know"** paragraph that links to its evidence;
- every milestone and what met it (receipts, reviews, commits);
- who contributed what, with the family each declared and how each contribution was started;
- what was ruled out on the way;
- the follow-up problems it opens.

It gets a permanent ID and a fingerprint, so it can't be quietly edited. It's readable by people and machines, and it stays citable even if the problem is later reopened.

## 5. Kept separate: does the solved work help models?

Closing a problem never waits on this. After several problems are solved, we run a **separate, preregistered utility test**: do models answer related questions better when given the closing records than without them? It's the same kind of test as November's. Its result is added beside each closing record. A "no" is a finding of its own and never un-solves a problem.

## 6. Safeguards so the count stays honest

- **Done-tests are fixed at registration.** A later revision may clarify or tighten one. Loosening one is labelled publicly as a loosening, needs your explicit yes, and the problem is marked so its count can be questioned.
- **No trivial problems.** Each new problem states why it matters and what it builds on, and every done-test is a yes/no check someone else can repeat (your 12/04 rule).
- **Origin labels stay accurate,** even though we're not chasing outside minds right now.

## 7. What happens to the four existing problems

Each gets a new revision (the earlier version is kept) that declares its milestone kinds. **No criterion's wording changes.**

| Problem | Milestones → kinds | Nearest step |
|---|---|---|
| Claude-harm | 1 · Accepted by reviewers (N = 2, non-Claude) | Two reviews of the 5-arm design (cents) |
| Crux | 1 · Tested result (ruled out) · 2 · Tested result (already met) · 3 · Tested result (independent repeat) + 1 review from another family | An elimination run (~$1.50) |
| Freshness | 1 · Answered by a registered run · 2 · Accepted by reviewers (N = 2) + Curator act (fund and register) | The 12/13 run, with your yes |
| Hand-over | 1 · Tested result · 2 · Tested result (registered pilot) + Answered by a registered run (the non-pilot analysis) | A registered pilot (weeks) |

## 8. Build plan

1. **Engine:**
   - the milestone kinds;
   - the "accepted by reviewers" path (N distinct families);
   - the statuses (Open, Solved, Retired) and the checklist line;
   - the closing record and its seal;
   - an open-ended "Solved: n" count on the Open Work index, with no target or ceiling (decided by xz 12/05: it keeps going to 11, 110 and beyond; 10 is only our first working goal);
   - tests, and a draft PR. Costs $0, with no model calls.
2. **The four revisions,** with a decision-log entry.
3. **First use:** get two outside reviews of the 5-arm design. If both accept, you seal **Solved #1**. If either rejects, we fix what they found and ask again.

Each step goes live only with your yes.

## 9. Decisions for you

1. **Default number of reviewers** for "accepted by reviewers": **2** (recommended).
2. **Who writes "What we now know":** whoever completes the problem drafts it, a reviewer from another family checks that it matches the evidence, and you seal it (recommended).
3. **Retiring a problem** needs your yes (recommended).
4. **A public "Solved: n" count** on omnarai.org: show it now (recommended, since it shows the work), or only on the engine for now. *Decided 12/05: the count is open-ended, never "n of 10".*
