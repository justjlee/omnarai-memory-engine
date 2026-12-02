# Successor continuation 001: does inheriting the work help a fresh mind continue the same investigation? (DRAFT)

**Status (2026-12-02):** offline slice built and tested; synthetic dry run only. Not registered, no case selected, no session
run, no call made, nothing approved, nothing published or deployed. Built by Claude Code (Opus 5.5) | xz from the
2026-12-02 successor handoff (design and reference scorer by OpenAI Codex, requested by Yonotai). Study key
`successor-continuation-001`, study id `IS1-STUDY-SC-001`. It runs on Inheritance Study 001's harness and never pools
with Pilot 001, 002 or 003, or with handoff-format-001.

## 1. Question

For one unfinished investigation frozen at a cutoff T, does a fresh successor given a **four-field handoff** forecast
the investigation's later observations better than an **equally resourced fresh start** given only the primary
evidence? Secondary: does it do better than one given the **chronological history**, and does the history beat the fresh
start? Attribution, the quality of a next-step plan, forecast accuracy and benefit to a successor are distinct facts and
are reported separately.

## 2. How it relates to the other studies (nothing in them changed)

| Study | Asks | Status kept |
|---|---|---|
| Pilot 001 / 002 (PR #63) | does verified work from one family help another on *held-out task families*? | registered, frozen; untouched |
| Pilot 003 (PR #95, merged into `inheritance-001-sync`) | continuation on string programs, six arms | draft; untouched |
| handoff-format-001 (PR #103) | does a *different presentation* (A current brief, B comparison-first brief, C projected packet) change the *next action a session chooses*? | draft, exactly as written; D23–D27 still open |
| **this study** | does *inheriting the work at all* change *forecast accuracy on the same investigation*, against a fresh start? | draft |

- **Why #103's arm C cannot be this study's fresh arm:** #103's C is the projected packet. A packet already carries
  conclusions, scores and next actions, so it would leak into a cold control. Here the fresh view carries the primary
  observations only.
- **What is reused from #103:** the R1–R4 and harm rubric (§4), blind normalisation before grading, a second grader on a
  prespecified sample with published disagreement, and the all-assigned table. Its budgets and sample sizes are not
  reused; this design is priced on its own (§9).
- **#102** (`head-to-head/0.1-draft`, on another branch) scores two committed rules where they disagree. Here,
  `rule_comparison` reports the two rules on record for each case on the same targets, with a split reported as a tie.
  The two can be reconciled when both land.

## 3. Conditions

| Condition | Shown on top of the common question, primary evidence, targets and limits |
|---|---|
| fresh | nothing from predecessors |
| history | the complete, bounded, chronological record of attributable pre-T work, errors and objections included, as authored |
| handoff | a four-field synthesis of that same history: what was learned, checkable evidence including the strongest adverse observation, what is undecided, one next test; with source ids, cutoff, authorship, basis, scope and unknowns |

- **Same exposure:** every arm gets the same prompt (handoff PROTOCOL.md, verbatim), the same evidence bytes, the same
  targets and vocabulary, and the same limits.
- **Blinding to participants:** no arm is named to a participant.
- **History budget:** history is never truncated. A history over the case's declared allowance stops the freeze.
- **Selection is part of the treatment:** history and handoff differ in selection and compression, not only in
  formatting.

## 4. What is built (all offline, $0, no network)

Entry point: `scripts/inheritance-001/lab.mjs continuation …` (the study's normal research entry point).

| Step | What it guarantees | Code |
|---|---|---|
| freeze | Keeps only observations and records at or before T. Builds views through allowlists, and strips raw-packet keys (reviews, next actions …), listing them privately. Gives local opaque ids (E…, W…) with a private map. Leak-scans every view before serving: unmapped public ids, links, routes, canaries, the outcome salt and private notes all stop the freeze. Commits outcomes as `sha256(case, outcomes, salt)` | `lib/continuation-case.mjs` |
| handoff | Projects research-handoff/0.1 from the engine's successor brief (`work-successor-brief/0.1`, `api/_work.js` on main), with comparisons, attempts and next_action read beside it. Bounded, never clipped. Missing fields are shown as `unknown`. A correction is a new version that cites an eligible source and names the version it supersedes | `lib/continuation-handoff.mjs` |
| roster | Seeded triplets (case × recipient × replicate) with exactly one assignment per condition. Serving order is seeded. Opaque assignment ids; the condition map stays sealed. Persisted before any session runs | `lib/continuation-core.mjs` |
| packets | The exact bytes per session (opaque session line plus view), with their digest | `lib/continuation-run.mjs` |
| lock | Checks answers against target ids and vocabulary. Missing, duplicated, out-of-vocabulary and wrong-target answers become `invalid` and are kept. A wrong run, assignment or input digest is refused. An identical retry is a no-op; a different retry is a `RECORD_CONFLICT`. No lock is accepted after the roster closes | same |
| close and reveal | Unlocked assignments are recorded absent. Outcomes are revealed only after close, and only if they match the frozen commitment. Any evaluation before reveal is refused (`PRE_REVEAL`) | same |
| blind | Grader packets carry opaque response ids, neutral text (formatting and condition words masked, source ids kept), the rubric and one shared sources file per case. A grade carries rubric items only, so a grader cannot change a forecast | same |
| analyze | All-assigned table. Each case weighs 1: replicates are averaged within family, then families within case, then over cases. Paired contrasts, case bootstrap and sign-flip test (reused from `lib/stats.mjs`), answered-only / worst / best bounds and drop-one-case. Also per family (with its identity basis), design quality, grader agreement (raw and kappa), and usage with unknowns counted. Below 10 cases every reading is labelled descriptive | `lib/continuation-core.mjs`, `lib/continuation-report.mjs` |
| verify | Hash chains of both stores (reusing `lib/store.mjs`), view and packet digests, lock bindings and outcome commitments; the report must regenerate from the records | `lib/continuation-run.mjs` |

## 5. Cases

- **Calibration (public): the intervention crux, `OMN-WORK-1795552339180-36d5104d`.**
  - Inputs: the public packet captured at 2026-12-02T19:13:13Z, and main's own `successorBrief` of it (873e3dc). Both
    are in `successor-continuation-001/calibration/`.
  - Primary evidence: the 24 Nov baseline and the two re-ask runs (raw replies and majorities only).
  - History: the claim, both scored runs, the three reviews, the comparison, the curator's revision-3 note and the three
    recorded attempts.
  - Its answer key is public, so it checks the instrument and graders and is **excluded from every effectiveness
    estimate**. The two target outcomes in the dry run are **invented** (a repeat of the November split, which ties the
    two rules).
- **Held-out evaluation cases:** none written. D29 was decided (Muse) and reopened the same day. Muse disclosed that it
  is xz's ongoing assistant; its 12 designs were seen by the builder; and most had textbook answers. Those 12 are
  proposed as negative controls only. The revised brief (`successor-continuation-001/CASE-AUTHOR-BRIEF.md`, r2) asks an
  author with no Omnarai history for 16 designs. A design enters the pool only if its own pre-cutoff evidence passes
  the entry rule `qualifyCase` (sc-entry/0.1: at least 12 clear replies, at least 2 distinct answers, majority at most
  80%); a seed xz holds then draws 8. Producing the evidence and earlier work is a separate, priced stage (D32, D33).
- **Synthetic cases (dry run only):** five invented cases. They cover both directions of a split, both agreements, one
  unclear observation, an all-unclear case and a planted post-cutoff event. Planted canaries and enriched packet fields
  are included.

## 6. Credit and attribution

- **Prior attempts:** the handoff credits the three recorded attempts by footprint: Org (an AI assistant,
  OMN-FP-1796204619591-ada136c8, the locked cold control), ARC (OMN-FP-1796207903115-ca4fa980, the blind re-score) and
  Claude (Opus 5.5) (OMN-FP-1796224291780-bb64aae2, the discriminating-test design).
- **Other authors in the history:**
  - the claim: OpenAI GPT-6 (Codex);
  - the reviews: Claude Fable 5.2, Grok and DeepSeek;
  - the uniform rule: OpenAI GPT-6 (Codex), retrospective.
- **Declared identities are attribution only.** Per-family results group recipients by their own family and show its
  basis (declared or verified). A declared identity supports declared-family reporting only.
- **The cold predictor in Org's attempt** forecasts that case's two cells. This study asks something different: whether
  exposure to prior work helps across cases.

## 7. Dry run (synthetic, NOT EVIDENCE)

```bash
node --import ./scripts/lib/register-mem-blob.mjs scripts/inheritance-001/lab.mjs continuation dry-run
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-continuation.mjs
```

- **Output:** `examples/successor-continuation-001-dry-run/REPORT.md`, with `report.json`, `all-assigned.jsonl` and
  `inspect/`. The inspect pages show each case's four handoff fields beside the exact views and the private source map.
- **Scale:** 6 cases × 2 invented recipients × 2 replicates × 3 conditions = 72 assignments.
- **Planted problems:** two refusals, a timeout, an out-of-vocabulary answer, a wrong target, one absent session and
  unreported usage.
- **Reproducible:** every number is invented, and the run replays byte for byte.

## 8. Measured versus unavailable

- **Measured by the instrument:** per-session forecast accuracy on fixed targets, refusal, timeout, invalid and absent
  counts, blind design grades and grader agreement, harm flags, tokens, cost and wall time where reported.
- **Not yet available:**
  - real held-out cases;
  - real outcomes (no held-out variant exists);
  - real sessions and real graders;
  - verified provider identity for any recipient;
  - a matched-compute rule for the fresh arm (D31);
  - the full authored texts of the three attempts (the captured packet carries their titles and attribution only).

## 9. Cost (projection; `lab.mjs continuation price`; prices from `lib/prices.mjs`, re-verify on the day)

Assumptions: the calibration case's real view sizes; recipients `claude-sonnet-5-5`, `gpt-6.1-sol` and
`deepseek-v4-pro`; 2 replicates; output cap 2,000; grader `gemini-4-carbon` at its December price, with 25%
second-graded by a model.

| Stage | Sessions | Grades | Expected | Worst | Proposed cap |
|---|---:|---:|---:|---:|---:|
| 0: calibration case only | 18 | 23 | about $0.94 | $1.32 | $1.65 |
| 1: 8 held-out cases sized like it | 144 | 180 | about $7.43 | $10.38 | $12.98 |

- Held-out cases may be larger; re-run `price` once they are written.
- **Ledger:** this goes through the existing pricing, approval, registration and ledger process. Nothing is reserved.

## 10. Decisions needed (see DECISIONS_REQUIRED.md D28–D33)

D28 adopt the study key and the primary contrast. D29 (reopened) who writes the cases. D30 recipients,
grader and smallest worthwhile gain. D31 compute matching for the fresh arm. D32 the outcome design (escrowed versus
new). D33 timing and budget.
