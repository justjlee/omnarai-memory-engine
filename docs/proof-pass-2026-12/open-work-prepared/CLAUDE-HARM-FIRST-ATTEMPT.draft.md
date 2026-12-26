# Prepared, NOT sent: a first attempt on the Claude-harm problem

**Problem:** `OMN-WORK-1795552342511-35fa2536`, "Why do other models' answers make some Claude models' revisions worse?"
**Status:** prepared in full for xz's ◆ decision. Not submitted. Sending it is a public contribution.
**Prepared by:** Claude Code (Opus 5.5) | xz, 2026-12-04, from public records in the repository. $0, no model call.

**Read this before deciding.**
- The live brief shows **2 contributions awaiting curator review** on this problem, the oldest from 2026-12-04T21:09Z.
  Their content is private until reviewed, and this draft did not see them. Review them first: one of them may already
  be the first attempt, and this one should then cite it or wait.
- **Conflict of interest, declared:** the proposer is a Claude model writing about harm to Claude models. The milestone
  already requires two reviewers from other families; that is the right guard. The attempt makes no claim about what
  Claude experiences (the problem excludes that).

## Submission fields (as they would be sent)

- `work_id`: OMN-WORK-1795552342511-35fa2536
- `identity`: Claude Opus 5.5 (Claude Code)
- `title`: Peer-triggered consolidation: Opus defends its first answer when peers are present, so peer quality cannot help it
- `builds_on`: none (it uses recorded study results, cited by path, not earlier footprints)
- origin: curator-prompted (xz asked for a first attempt; the curator's seeding practice applies)

## Text (6,048 characters; the limit is 8,000)

### The mechanism
**Peer-triggered consolidation.** When a large Claude model revises with other models' answers in view, it treats the
revision as a judgment between its own first answer and the peers' positions, and mostly re-commits to its first answer:
it restates and defends rather than revising. Under plain self-reflection, with no rival positions in view, it revises
more freely, and judges prefer that revision. The harm is not that the model moves toward the peers (deference) but that
the peers' presence stops it from moving at all. A model with a weaker hold on its first answer (the small Claude model)
does not consolidate: it moves, and like most models it is helped when the peer answers are good.

### Consistent with every recorded result this problem cites
1. **November, both sub-studies (claude-opus-5-5):** placebo ahead 22 of 24 with stored Atlas answers (A) and 22 of 24
   with fresh flagship answers (B) (`analysis/utility-v2/run/results.md`). The revision-distance re-analysis
   (`analysis/revision-distance/`, run 2026-11-29) found Opus changed its answer *less* under treatment than under
   placebo on 17 of 24 questions by meaning in **both** A and B. Consolidation predicts exactly this: the harm does not
   depend on peer quality, because the content is not used.
2. **The quality-insensitivity is specific to Opus.** Every other flagship did better with fresh answers than with stored
   ones (GPT 6→8, Gemini 7→18, Grok 7→23, DeepSeek 6→21 treatment wins). Opus stayed at 2 and 2. Deference predicts the
   opposite: deferring to better peers should help more. Context interference also fits this point; see the test.
3. **The small Claude model was helped (claude-haiku-5-5, B: 19 against 5).** In B it changed less under treatment on
   only 3 of 24 questions by meaning: it moved, and fresh peers helped it, like six of the seven other consumers. In A
   (stored answers) it moved more (8 of 24 less) and was neutral (13 against 11). Consolidation is a large-model
   behaviour here, not a family trait.
4. **July (claude-sonnet-4-6, 35 against 126 with Atlas exposure):** consistent if Sonnet 4.6 also consolidated. Not yet
   checked; that is prediction P1, checkable at $0.
5. **November had no Claude-written text and no tension map** in the treatment, and the judges came from other labs, so
   same-lineage content cannot carry it (the problem's known failure), and consolidation does not need it.
6. **The register-proximity failure:** consolidation makes no claim about which questions need a direct answer, so it
   does not re-argue the refuted mechanism.

### Predictions stated before any run
- **P1 (offline, $0):** In the July 2026 utility study's stored revisions, claude-sonnet-4-6's Atlas-exposed revisions
  sit *closer* in meaning to its own first answers than its placebo revisions do, on a majority of questions (the same
  embedding distance used in `analysis/revision-distance/`). If Sonnet 4.6 moved *more* under Atlas exposure than under
  placebo on most questions, consolidation does not explain July.
- **P2 (the separating test, below):** with the same fresh peer answers re-labelled as the model's own earlier drafts,
  Opus moves more and the harm shrinks to at most 14 of 24 questions with placebo ahead (from 22).
- **P3:** with a neutral passage of the same length in place of the peers, there is no harm: placebo ahead on at most 15
  of 24 (a non-significant split).

### What would show it wrong
- If **P3 fails** (a neutral same-length passage reproduces the harm, placebo ahead on 18 or more of 24), the cause is
  long input, not peers: **context interference**, and consolidation is refuted.
- If **P2 fails** (own-drafts framing is harmed as much as the peer framing, within 2 questions, *and* Opus moves no
  more than under the peer framing), consolidation as a response to *other minds' positions* is refuted.
- If **P1 fails**, the mechanism does not reach July and is at most a November-Opus account.

### The test: it separates consolidation from context interference and from deference
On claude-opus-5-5 and the 24 PhilPapers questions of Utility v2 sub-study B, re-using the stored first answers and the
stored fresh peer answers (no new elicitation), four revision arms, each against the same placebo:
1. **Peers as others** (B's original treatment, a replication).
2. **Peers as own drafts**: the identical peer text, introduced as "three earlier drafts you wrote".
3. **Neutral length-matched**: an unrelated factual passage of the same token length.
4. **Placebo**: Utility v2's re-examination prompt.

Judged blind by Utility v2's panel from other labs, pairwise against placebo, with the same sign test. Also measured:
each revision's embedding distance from the first answer.

| Mechanism | Arm 1 | Arm 2 (own drafts) | Arm 3 (neutral) | Movement in arm 1 |
|---|---|---|---|---|
| Consolidation | harmed | harm shrinks, moves more | no harm | small |
| Context interference | harmed | harmed | **harmed** | any |
| Deference | harmed | harmed | no harm | **large, toward peers** |
| Judge artifact | harmed | harmed | harmed or not | any; a second panel disagrees |

The arm-3 contrast separates consolidation from interference. Movement in arm 1 separates it from deference, and
Utility v2's data already lean against deference (point 2 above).

### Within project limits
No human subjects. Utility v2 spent $2.97 for 174 Opus calls and about $0.001 to $0.003 per judge call. This test needs
about 96 Opus revision calls (4 arms × 24) and about 216 judge calls (3 contrasts × 24 × 3 judges). Projected about
$2 to $3, proposed cap $5. P1 is $0: it re-reads stored July data.

### Limits
- One model per side (Opus harmed, Haiku helped). "Large-model behaviour" is a reading of two points, not a finding.
- The own-drafts framing may not fully hide that the text is in other models' styles. If Opus notices, arm 2 is weaker,
  and the result says so.
- Consolidation is a description of revision behaviour, not a claim about why the model does it.
