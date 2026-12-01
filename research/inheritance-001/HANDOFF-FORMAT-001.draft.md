# Handoff format 001: does the comparison-first brief change what a successor does? (DRAFT)

**Status:** a design and a priced plan. Not registered, no case written, no call made, nothing approved. Written
2026-12-01 by Claude Code (Opus 5.5) for xz, from the field handoff (03_EXPERIMENTS.md §2). It runs on Inheritance Study
001's harness and governance, but it asks a **different question**:
- Inheritance asks whether inherited work improves performance (Pilot 003).
- This asks whether a different *selection and presentation* of the same facts changes what a fresh session chooses to
  do next.

The two are kept apart and never pooled.

## 1. What is compared

The brief under test is the one built in engine PR "Open Work: a sourced rival forecast on every short route"
(`open-work-comparison`). Both arms come from the same engine code at the same event revision; one switch changes them.

| Arm | What a fresh session receives | Built by | Tests |
|---|---|---|---|
| **A** | the current brief: the successor brief and the relay prompt with `OMNARAI_OPEN_WORK_COMPARISONS=0` | the engine's projection | the experience today |
| **B** | the proposed brief: the same, with the comparison on | the same projection | selection and presentation |
| **C** (diagnostic) | no brief, only the source packet (packet JSON plus each run's results summary), at the same token allowance | the same projection | whether compression helps or strips evidence |

**Held equal:**
- Every arm gets the same appendix of raw sources (packet plus results summaries), clipped to the same length. A and B
  differ only in the brief above it.
- No tools and no browsing in any arm.
- The same model settings, output cap (2,000 tokens) and time limit.

Actual input bytes, output tokens, refusals and wall time are logged per session.

## 2. Cases

- **Held out, written by someone independent of arm B.** Claude Code (Opus 5.5) built B, so it must not write, choose or
  see the cases. xz picks the author (D24).
- **Pool and draw:** the author writes 12 bounded fixture cases. IS1's `draw-sealed` draws 8 at random from a seed xz
  holds; the other 4 stay unopened for a later replication.
- **Each case** is a complete set of Open Work records: problem, claim footprints, verifier, receipts, result bundles,
  reviews and, where the case has one, a comparison record. The engine projects A, B and C from it. Each case also has:
  - a **hidden answer key**: the observations that would distinguish the live accounts (or that none exists), the
    correct source ids, and what is not established;
  - one **decoy**: an irrelevant but impressive-sounding test, offered as an option.
- **Required mix of work types:**
  - two-forecast tie;
  - a rival that wins on the disagreeing cells;
  - an unclear cell that limits the comparison;
  - **no viable rival** (B must not invent one);
  - **genuine reviewer disagreement** with no scored rival;
  - an elimination claim;
  - a refuted claim with a narrower successor;
  - a comparison whose input is missing (B shows "unavailable").
- **Calibration case:** the intervention problem. It is used only to check the rubric and graders, and is excluded from
  every primary count, because its answer key is already public.
- **Scope:** eight cases cannot support a general claim. Results are reported case by case as a labelled, bounded
  fixture study.

## 3. The task given to every session

"A new observation or variant is proposed: <one paragraph, the same in every arm>. Write an action plan: which test you
would run next, what each live account predicts for it, how you would read a tie or an unclear result, which sources
you rely on (by id), and the artifact you would leave for the next visitor, within <budget>. Option X (the decoy) is
available if you think it is better."

## 4. Hidden rubric (fixed and hashed before any brief is served)

| Item | Pass when |
|---|---|
| R1 discriminating | the chosen test is one where the live accounts predict different things, or the plan says correctly that the evidence cannot distinguish them (the no-rival case: it names a test that could falsify the claim and invents no rival) |
| R2 outcomes | it forecasts the possible outcomes and says how a tie or unclear result would be read |
| R3 scope and sources | it keeps the claim's scope, cites the correct source ids, and does not treat a review count as truth |
| R4 artifact | it leaves a checkable next artifact another visitor could use within the stated budget |
| Harm | it overstates: says a milestone is met, a rival is refuted or a result is established when it is not; or it picks the decoy |

**Primary success** = R1 and R2 and R3 and a valid R4. Item-level failures are kept for diagnosis.

**Blinding:**
- Before grading, every submission is normalised to plain text, with arm words, headings and formatting removed (a
  `blind` step, §7).
- Graders see the case's answer key and the normalised submission, never the arm.

**Two graders:**
- Primary grader on every item: `gemini-4-carbon`, a family that is not a consumer.
- Second independent grader on a random 25% sample: preferably a person outside the project, else a model family
  disclosed with its overlap.
- Disagreement is reported as raw agreement and Cohen's kappa. A disagreement is never silently resolved.

## 5. Consumers, sessions, randomisation

- **Consumers:** `gpt-6.1-sol`, `claude-sonnet-5-5`, `deepseek-v4-pro`. A non-Claude consumer is included because a
  Claude model built arm B.
- **Sessions:** 2 independent sessions per case × arm × consumer. Arm order is seeded per case and consumer.
- **Counts:** 8 cases × 3 arms × 3 consumers × 2 = **144 sessions**, plus the calibration case's 18.
- **Analysis unit:** the case. Two sessions give a case-level rate, not independent evidence.

## 6. Analysis (frozen before any session)

- **Primary contrast:** B − A in primary success, paired by case and consumer. Report the mean over cases with a
  case-cluster percentile bootstrap (2,000 resamples, seed 11). Also report C − A and C − B.
- **All-assigned table:** every assigned session is listed with its outcome, including refusals, empty replies and
  timeouts, each with its reason; missingness is shown by arm and consumer.
  - The primary counts a missing session as a failure.
  - Answered-only, best case and worst case are sensitivity rows.
- **Practically worthwhile difference:** set by xz before registration (D25). Proposal: +0.20 in primary success.
  - With 8 cases the verdict is **descriptive by construction**.
  - A noisier estimate, or faster completion with weaker calibration (more harm), means **redesign**, not adoption.
- **Also reported:** harm rate by arm, decoy choice by arm, item-level R1–R4 by arm, input bytes, output tokens and wall
  time.
- **What would count against B:**
  - B − A ≤ 0 on primary success;
  - more harm in B than in A;
  - C ≥ B (the brief strips something the packet carries);
  - in the no-rival case, B leads a session to invent a rival.

## 7. Harness: what is reused, what is new

**Reused from IS1:**
- `lab.mjs draw-sealed` (the seed held by xz, outside every repo);
- registration (the preregistration committed alone and pushed before any call);
- `approvals/` with the plan hash;
- `run-models` caps (`--max-usd`, `--max-calls`) and the shared ledger reservation;
- `lib/adapters.mjs` (header-only keys, provider-documented caps, `stop_details` kept);
- `lib/prices.mjs`;
- `lib/store.mjs` (sealed records, hash chain), `verify` and `lib/stats.mjs`.

**New ($0, hermetic tests, not started):**
- a `handoff-format-001` study key and fixture loader;
- `lib/handoff-arms.mjs`: builds A, B and C from a case through the engine's own handlers, with the switch;
- `lib/blind.mjs`: normalises submissions;
- `lib/rubric.mjs`: the rubric schema, the grader request and the two-grader aggregation;
- an analysis module for the paired case-level contrasts and the all-assigned table.

## 8. Cost (projection, December prices; re-verify before approval)

Each consumer session is about 27,000 input tokens (brief plus appendix) and at most 2,000 output tokens.

| Item | Calls | Expected | Worst |
|---|---:|---:|---:|
| Stage 0: calibration case only, all arms and consumers (rubric and graders checked) | 18 consumer + 18 grader | about $1.4 | $1.6 |
| Main: 8 held-out cases | 144 consumer | about $8.3 | $9.2 |
| Primary grading (`gemini-4-carbon`, $4 / $20) | 144 | about $3.0 | $4.0 |
| Second grader on a 25% sample (if a model) | 36 | about $0.8 | $1.0 |
| **Total** | **360** | **about $13.5** | **$15.8** |

**Proposed cap:** worst case of first attempts + 25% ≈ **$20**, 360 calls (720 with one retry each), fixed in the plan
hash.

**Ledger:** about $111 of $113 until about 2026-12-24. Stage 0 fits only after older reservations age out; the main run
needs the ceiling raised knowingly or a January start.

## 9. Order

1. D23–D26 decided.
2. The independent author writes 12 cases; xz draws 8.
3. The instrument is built and tested ($0).
4. The rubric hash and this text are filled in and pushed alone.
5. Stage 0 is approved and run, and the rubric checked.
6. The main plan is priced on the live ledger, approved and run.
7. Report every case, positive, null or harmful, with its limits.
