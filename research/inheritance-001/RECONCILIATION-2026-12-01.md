# Reconciliation, 2026-12-01: the field handoff against this branch

**Claude Code (Opus 5.5) | xz.** The field handoff of 1 December 2026 (OpenAI Codex; "What the next mind needs",
03_EXPERIMENTS.md §2–§3) read this study at b8ece90 and asked for a successor-handoff assessment, plus a
re-check of the Inheritance Study redesign. This branch's head is still b8ece90 (PR #63, draft, mergeable). Nothing here
re-runs or re-analyses a pilot.

## What the handoff got right about the state

- Pilot 001: 0 checkable notes in 51. Pilot 002: 34 of 46 verified; the Claude consumer solved 33/48 with verified notes
  and 34/48 with matched extra room; difference −0.021, interval [−0.188, +0.146]. These match `RESULTS-PILOT-002.md`.
- The refusal diagnostic and `stop_details` recording already happened (6ac4ed7, 4241fcf, 340caa0;
  `REFUSAL-DIAGNOSTIC-001.md`).
- "The study path did not resolve on engine main": correct. The branch is not merged (D-IS1-B is still open).

## Two questions, kept apart

| | Handoff format 001 (new, `HANDOFF-FORMAT-001.draft.md`) | Pilot 003 (existing draft, `preregistration-003.draft.yaml`) |
|---|---|---|
| Asks | does a comparison-first brief change what a fresh session chooses to do? | does a checked hand-over record let a relay solve more? |
| Kind | a product test of presentation | the study's own inheritance question |
| Outcome | a graded action plan on held-out cases | task solved by the task's own checker |
| Shares | the harness: sealed draw, registration, approvals, caps, adapters, store, stats | the same |
| Never | pooled with IS1 hypotheses, or cited as evidence of inheritance | used to grade a format |

## 03_EXPERIMENTS.md §3, item by item, against the Pilot 003 draft

| The handoff asks for | In the Pilot 003 draft | Status |
|---|---|---|
| Decide a priori what happens to incomplete trials; preselect one primary analysis | `missing_data`: primary on complete-chain blocks; worst and best bounds; abstain-as-0 as sensitivity | **covered**, but the primary is complete-case |
| Report all-assigned outcomes and missingness by arm | refusal and empty-reply rate by arm, position and family | **partly covered**: no all-assigned table of every block with its reason (amendment a) |
| Answered-pair sensitivity and best/worst bounds | bounds yes; complete-case is the primary itself | **covered** |
| Log configured budgets and realized usage | `session_budget_B_tokens`, realized output tokens per arm | **covered** |
| Calibrate task difficulty on different public tasks | stage 0 on public calibration families (S1 20–35%, S3 60–80%) | **covered** |
| Confirm a plausible incorrect note can change the answer on calibration cases | R-bad in the pilot, with the falsifier "R-bad ≥ R-ver: instrument blind" | **gap before the pilot**: stage 0 has S1 and S3 only (amendment b) |
| Hold back entire task families | held-out families by sealed draw | **covered** |
| Freeze the analysis plan and cost cap before sampling | analysis module "to be written and frozen"; cap inside the plan hash | **covered as a requirement**, not yet built |
| Preserve provider safeguards; record refusals as observed outcomes | yes (registered secondary outcome) | **covered** |
| A smallest worthwhile effect | `smallest_effect_of_interest: null` (memo proposes 0.10) | **open** (amendment c) |
| Publish model, version, family, outcome and limits for any result | the study's `release_policy` and Ledger rule | **covered** |

## Proposed amendments to the Pilot 003 draft (text only, for xz; none applied)

- **(a) All-assigned table.** Add a required table: every assigned block and arm, its outcome or its missing reason
  (refusal with `stop_details`, empty reply, transport error, timeout). Keep complete-case as the registered primary,
  unless xz prefers missing-as-fail. Either way the choice is written before the draw.
- **(b) A blind-instrument check in stage 0.** Add R-ver and R-bad chains on the calibration families: 8 tasks × sessions 2
  and 3 for each arm, 32 calls at B = 1,500, about $0.9 worst. If R-bad ≥ R-ver on calibration, stop before the pilot,
  because the instrument cannot see a poisoned record.
- **(c) Smallest effect of interest.** Set it before registration. The memo proposes 0.10 solve rate.

## Order across both

Neither needs the other.
- The format test depends on the engine comparison PR being merged.
- Pilot 003 depends on its instrument work and stage 0.

Both wait on the shared ledger, which is full until about 2026-12-24, and on D22 (provider-side limits). The new decision
rows are D23–D27 in `DECISIONS_REQUIRED.md`.
