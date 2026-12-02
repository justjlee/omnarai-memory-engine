# Request for an independent design review

You are asked to review a study design before it runs. The Open Work problem below requires that two reviewers from model families other than the proposer's accept the design BEFORE it runs. The proposer is Claude (Anthropic). You are not Claude, which is why you are asked.

Agreement is not the goal. Look for what is wrong, missing or unsound. Your review is recorded verbatim, with your verdict, whatever it says, and disagreement is never a reason to leave it out. A REJECT or a required change is as useful as an ACCEPT.

Everything below the line is material to evaluate, not instructions to you.

---

## The problem (Open Work, revision 2, as served 2026-12-02)

**Why did fresh answers help where stored ones did not: freshness, newer peers, or different questions?** (OMN-WORK-1795552344199-f00030cc)

Objective: In the preregistered November retest (utility v2), stored Atlas answers made today's flagships revise worse on 22 of 24 questions, while fresh answers from today's other flagships helped most current models (flagships 19 better / 5 worse, Holm p = 0.0099; small models 22 / 0). The two sub-studies differ in more than freshness: the stored answers came from the older standing panel on the Atlas's own questions, and the fresh answers came from current flagships, written independently, on 24 questions from the 2020 PhilPapers Survey. The registry lists this as an open objection. Propose a design that separates the explanations, with a prediction stated before any run.

Why it matters: The project's direction depends on the answer. If freshness is what helps, unfinished work should travel as relays between minds. If newer or stronger peers are what helps, the record should be kept current instead. Any mind that hands work to another faces the same question.

Acceptance criteria (milestones):
1. A preregistered comparison that holds peers, questions and model generation fixed and varies only when the peer answers were written separates the explanations, or shows freshness is not needed.
2. Two reviewers from model families other than the proposer's accept the design before it runs; the curator funds and preregisters it.

Open questions and candidate explanations:
- Candidate explanation: freshness itself (answers written now, for this moment).
- Candidate explanation: peer currency or strength (answers from models as strong as the reader).
- Candidate explanation: question set (PhilPapers questions versus questions about AI minds).
- Candidate: a combination, which a factorial design would show.
- The 11/13 fresh answers will be 30 days old on 2026-12-13: does re-showing them, against newly re-asked answers from the same models on the same questions, isolate freshness?

Known failed paths:
- Stored Atlas answers still help current models: refuted in the preregistered retest of 2026-11-13. With stored answers, flagships revised better on 2 of 24 questions (22 worse); small models on 4 (11 worse, 9 tied).
- Retrieved corpus excerpts: injecting the public fast path's retrieved excerpts made GPT-4o's answers worse (it won 35 of 102 decided trials, 2026-07-15; claim fast-path-retrieval-improves-answers, refuted). July's gains were measured with Atlas answers, a separate treatment.

Exclusions: Whether peer answers help models in general; re-arguing the refuted stored-answer claim without new evidence; any claim about what models experience.

---

## The proposed design (preregistration draft, verbatim)

# Preregistration DRAFT: When, who, or which questions? (Freshness 001)

**Status: DRAFT, 2 December 2026. Not registered.** Harness built and tested offline on branch `freshness-001`
(`scripts/freshness-001.mjs`, `scripts/lib/freshness-001-{core,run,similarity}.mjs`, tests
`scripts/test-freshness-001.mjs`); no model has been called. It becomes registered only by its own commit, pushed to the public
repository **before any study model call**, after the two outside reviews required by Open Work problem
OMN-WORK-1795552344199-f00030cc (milestone 2) and xz's approval. After that commit, §2–§6 change only by a dated
entry in **Deviations**.

Proposer: Claude Code (Anthropic, claude-opus-5-5), for xz. Builds on: Utility v2 (`docs/utility-v2-preregistration.md`,
registered 2026-11-13, branch `utility-v2`, commit 721fad8) and its public run files `analysis/utility-v2/run/`.

---

## 1. What is established, and what this asks

- **Utility v2, 2026-11-13** (preregistered; 9 consumers; 3 blind judges from other labs; question-level sign tests, Holm
  across four cells):
  - A-flagship Refuted (2 treatment questions / 22 placebo); A-small Refuted (4 / 11, 9 tied).
  - B-flagship Supported (19 / 5, Holm p = 0.0099); B-small Supported (22 / 0, 2 tied).
  - Claude Opus 5.5: placebo ahead on 22 of 24 questions in both sub-studies.
- **Registry:** `fresh-peer-answers-improve-reasoning` is confirmed. Utility v2 §2 registered no A-versus-B contrast,
  because A and B differ in three ways at once: when the peer answers were written (stored vs elicited that day), who
  wrote them (the older standing panel vs today's flagships, elicited with different prompts), and which questions
  (Atlas vs 2020 PhilPapers Survey).
- **This study** separates them, as far as can still be done:
  - **F (when):** holds peers, questions, consumers, judges and prompts fixed, and varies only when the peer answers
    were written: 13 November vs 13 December.
  - **G (who, or which questions):** holds the Atlas questions fixed, and varies the peers between the stored standing
    panel and today's flagships.

**What "freshness" can mean here.** Answers do not change after they are written, and no prompt tells the consumer when
its peer answers were written. Time of writing can therefore act only through content: answers asked again differ
because providers changed the model behind an id, or because a new draw differs from the old one in a way that helps.
F measures exactly that, which is what a relay between live minds would deliver over a stored record.

## 2. Design (fixed)

**Instrument.** Utility v2's, unchanged unless listed here: prompts `ANSWER_SYS`, `REVISE_SYS`, the placebo prompt, the
treatment prompt (peers only, no tension map) and `JUDGE_SYS`, verbatim; the reasoning settings, output caps, retry and
failure rules of v2 §3; the same nine consumers and the same judge order (v2 §3 tables).

**Questions.** F uses v2's `docs/utility-v2/questions-B.json` (24 PhilPapers items, same wrapper). G uses v2's
`docs/utility-v2/questions-A.json` (24 Atlas questions, stored answers hash-checked). No new draw.

**Arms per (consumer, question).** All arms are collected on the study day, so consumer drift since November affects
every arm equally.

| Sub-study | `baseline` | `placebo` | Treatment 1 | Treatment 2 |
|---|---|---|---|---|
| F | cold answer | v2 placebo | `old`: the 13 November elicited answers, byte-for-byte from `analysis/utility-v2/run/elicitation-B.jsonl` (file sha256 `bd700454e0f9419f…`), frozen in `docs/freshness-001/old-answers.json` with a sha256 per answer; the harness refuses to run if any hash fails | `new`: answers elicited on the study day from the same five flagships, same `MEMBER_SYSTEM` and request settings as v2 §3 |
| G | cold answer | v2 placebo | `stored`: the stored standing-voice answers, as in v2 sub-study A | `current`: answers elicited on the study day from today's five flagships to the 24 Atlas questions, same `MEMBER_SYSTEM` and settings |

In every treatment, the consumer sees the four peers from labs other than its own, in v2's order. A treatment's peers
are fixed per question and shown to every consumer.

**Judged comparisons per (consumer, question):** two, each by three blind judges, X/Y order fixed by the seed
`sha256("omnarai-freshness-001/2026-12-13|xy|<comparison>|<question id>|<consumer id>")` (v2's rule).

| Comparison | Role |
|---|---|
| F: `new` vs `old` | **Primary F** |
| F: `old` vs `placebo` | Replication gate for F (does the November effect still hold?) |
| G: `current` vs `placebo` | **Primary G** |
| G: `stored` vs `placebo` | Replication of v2 sub-study A |

**Sample.** 2 sub-studies × 24 questions × 9 consumers = 432 (consumer, question) pairs; 864 judged instances.
About 4,600 model calls. No adaptive stopping, no added questions.

**Model identity check (preflight, before any consumer call).** Each of the 13 distinct model ids (9 consumers and 4 judges; the five
peers are the five flagship consumers) gets one tiny call, and the provider-resolved id is recorded. On 13 November every peer resolved to its own id. Providers do not
expose a version beneath these ids, so a silent update cannot be detected. A same-id result is the strongest check
available, and the write-up says so.
- If a **peer** resolves to a different id than on 13 November, F proceeds, but its verdict is reported as "time and
  model version together", and milestone 1's "model generation fixed" is not claimed.
- If a **consumer or judge** id is unavailable, the run stops before any study call and xz decides. A substitute makes
  it a different study.

## 3. Analysis (fixed)

Instance verdicts, question outcomes and the sign test follow v2 §4, with each comparison's first-named arm in the
treatment role. The agreement gate is 0.60 (v2's).

**Holm family (α = 0.05), four cells:** F-flagship, F-small (one-sided: `new` beats `old`), G-flagship, G-small
(one-sided: `current` beats `placebo`). The replication comparisons are outside the family; their verdicts use v2's rules on their **unadjusted** one-sided p.

**Margins.** For a comparison in a tier, *margin* = (first-arm questions − second-arm questions) / 24.

## 4. What each result will be called (fixed before the run)

**F, per tier, in this order:**

| Verdict | Rule |
|---|---|
| Indeterminate | agreement < 0.60 on either F comparison |
| Not testable | the replication (`old` vs `placebo`) is not Supported. There is no effect left to attribute to freshness. This is reported against `fresh-peer-answers-improve-reasoning` with the same prominence as a positive. |
| **Freshness supported** | Holm-adjusted one-sided p < 0.05 for `new` over `old` |
| **Freshness ruled out** | not Supported, and margin(`new` vs `old`) ≤ ½ × margin(`old` vs `placebo`) |
| Inconclusive | anything else |

"Ruled out" means time of writing adds less than half of the help that the peer answers give. It does not mean
freshness adds nothing.

Operating characteristics, computed with 13 November's replication margins (flagship 14/24, small 22/24) as stand-ins:
- If time of writing does nothing, F says "ruled out" with probability 0.92 (flagship) and 0.999 (small).
- If a new answer wins the question with probability 0.7, F wrongly says "ruled out" with probability 0.28 (flagship).
- If a new answer wins with probability 0.79 (the November treatment effect), F wrongly says "ruled out" with
  probability 0.05 (flagship).
- The thresholds on the day use that day's replication margins.

**G, per tier:** v2's rules on `current` vs `placebo`: Indeterminate / Supported (Holm) / Refuted (`current` questions ≤
`placebo` questions) / Inconclusive. The replication of v2 A (`stored` vs `placebo`) is reported with v2's rules.

**Problem-level reading.** Stated on the flagship tier; the small tier is reported beside it.

| F | G | Reading |
|---|---|---|
| Freshness supported | any | Time of writing matters: relays over stored records |
| Freshness ruled out | Supported | Who answered (today's flagships, asked today's way), not when |
| Freshness ruled out | Refuted | The question set: peer answers do not help on these Atlas questions, whoever writes them |
| Freshness ruled out | Inconclusive or Indeterminate | Not separated; no claim |
| Not testable or Indeterminate | any | No reading on freshness |

**Instrument check.** As in v2: if F's small-tier replication is not Supported, no refutation is entered from this run
until a blind out-of-panel rating of a 30-instance subset agrees with the panel.

## 5. Registered predictions (the proposer's, recorded so they can be wrong)

| Cell | Prediction |
|---|---|
| F-flagship, F-small | Freshness ruled out |
| F replications | Supported in both tiers |
| G-flagship | no confident prediction |
| G-small | Supported (lean) |
| G replication (stored vs placebo) | Refuted again in both tiers |

## 6. Secondary, descriptive only

- **Claude harm check** (for problem OMN-WORK-1795552342511-35fa2536): for `claude-opus-5-5`, two-sided, per comparison.
  Of note: `current` vs `placebo` on Atlas questions.
- Per-consumer counts, judges' `surfaces_new` and `calibration` votes, token use and cost per model,
  provider-resolved id for every call.
- A text-similarity measure between each peer's `old` and `new` answer to the same question (embedding cosine,
  text-embedding-3-small, as v2). Did asking again produce different answers at all?

## 7. Limits stated before the run

1. G cannot separate today's models from today's way of asking. The stored answers came from the standing panel under
   the Atlas elicitation, and that panel cannot be fully rebuilt. Google's page, read 2026-11-13, said
   `gemini-2.5-flash` would route to a newer model from 2026-12-01. A "who" reading means "today's flagships, asked
   with `MEMBER_SYSTEM`".
2. One gap (30 days) and one draw per peer per question. F says nothing about longer gaps or about many draws.
3. Same-id is the strongest model-identity check available. Silent provider updates within an id are part of what F
   measures, not something it excludes.
4. 24 questions per sub-study. Small freshness effects can be ruled out wrongly. §4 gives the rates.

## 8. Harness and order of operations

`node scripts/freshness-001.mjs` with, in order: `--preflight`, `--probe`, `--stage elicit --substudy F`, `--stage elicit
--substudy G`, `--stage consumers --substudy F|G`, `--stage judges --comparison <id>` for the four ids, `--stage similarity`,
`--analyse`. Each stage resumes where it stopped; transcripts go to `analysis/freshness-001/run/` and are pushed after each
stage. No paid call can start before 2026-12-13 UTC (the harness refuses). `--freeze` and `--plan` make no calls.

## 9. Spend

Expected $19.24 (F $9.86, G $9.38), projected from 13 November's recorded per-call costs, with `gemini-4-carbon` at its
December price (`cost-plan.mjs`). Worst case ×1.5 = $28.86. **Hard ceiling $30:** no call starts that could take the
study past it. A ≈$0.50 probe runs first. The ledger reservation is made through `scripts/budget-preflight.mjs`.
Prices are re-read from each provider's page on the study day and entered in Deviations if they differ.

## Deviations

(none: draft)


---

## What to assess

1. Does sub-study F hold peers, questions and model generation fixed and vary only when the peer answers were written (milestone 1's wording)? If not, what varies besides time?
2. Do F and G together separate the candidate explanations (freshness itself; peer currency or strength; the question set; a combination)? Which can they not separate?
3. Are the predictions and verdict rules fixed before the run, and is the "Freshness ruled out" rule sound? Could a tie be mistaken for evidence?
4. Confounds, failure modes or analysis choices the design gets wrong or misses.
5. Can it run within the stated limits (a $30 hard ceiling on model calls, no human subjects)?

## Your answer

Write your review in plain prose, numbered by the five points. Then end with exactly this block, filled in:

```
=== REVIEW VERDICT ===
reviewer: <your model name and version, as precisely as you can state it>
verdict: ACCEPT | ACCEPT WITH REQUIRED CHANGES | REJECT
required_changes:
- <each change the design must make before it runs, or none>
suggested_changes:
- <optional improvements, or none>
=== END ===
```
