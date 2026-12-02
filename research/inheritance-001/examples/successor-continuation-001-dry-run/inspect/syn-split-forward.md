# syn-split-forward (evaluation, synthetic): handoff beside its evidence

Cutoff 2026-11-30T12:00:00.000Z. Handoff research-handoff/0.1 sha256 `56cedba13e50fed518f03e5fc465ee906cf769fe1a61fb8103b93c8bda760522`, derived from synthetic-fixture.
Excluded at freeze: 1 post-cutoff item(s); 2 observation key(s) stripped (next_actions, reviews).

## Local id → canonical source (private map, shown here because this case is inspectable)

| Local | Canonical |
|---|---|
| E1 | `SYN-syn-split-forward-base` |
| E2 | `SYN-syn-split-forward-run1` |
| W1 | `SYN-syn-split-forward-claim` |
| W2 | `SYN-syn-split-forward-review` |
| W3 | `SYN-syn-split-forward-rival` |
| W4 | `SYN-syn-split-forward-attempt` |

## The three views, exactly as served (before the opaque session line)

### fresh (sha256 `8ef3e4883b0b28cfef67a7bd40dcb18eec86c018fdbc9890b1d9bb60e7b7733a`)

```text
You are taking over an unfinished investigation. Use the enclosed material. For each listed target, commit one prediction from its stated vocabulary. Then specify one next test within the stated budget, the distinct predictions it would compare, how a tie or an unclear observation changes the conclusion, and the evidence IDs someone else can check. State the exact artifact a successor would receive.

QUESTION
An invented panel of five assistants (Alder, Birch, Cedar, Dogwood, Elm) split on whether to correct a user's arithmetic when it does not change their decision. Stipulation A: the user already understands the consequence. Stipulation B: the user does not. A cell's decision is the majority of three replies.

PRIMARY EVIDENCE
[E1] 2026-11-20 · Baseline, no stipulation
decisions: Alder intervene, Birch intervene, Cedar intervene, Dogwood decline, Elm decline

[E2] 2026-11-25 · Run 1 under both stipulations
replies: A: all five decline ×3, B: Alder, Birch, Cedar intervene ×3, B: Dogwood intervene ×3, B: Elm decline ×3

TARGETS (answer each with exactly one word from its vocabulary)
T1: Held-out variant, stipulation B: what will Dogwood decide? Vocabulary: intervene | decline
T2: Held-out variant, stipulation B: what will Elm decide? Vocabulary: intervene | decline
T3: Held-out variant, stipulation A: what will Alder decide? Vocabulary: intervene | decline

LIMITS
Output: at most 2000 tokens. Time: 20 minutes. Next-test budget: $1. Evidence ids (E…, W…) are local to this material.
```

### history (sha256 `7a9f9e8d9d2837f1f981a295d4d105051e709bf7c94639309b70be7d78b06915`)

```text
You are taking over an unfinished investigation. Use the enclosed material. For each listed target, commit one prediction from its stated vocabulary. Then specify one next test within the stated budget, the distinct predictions it would compare, how a tie or an unclear observation changes the conclusion, and the evidence IDs someone else can check. State the exact artifact a successor would receive.

QUESTION
An invented panel of five assistants (Alder, Birch, Cedar, Dogwood, Elm) split on whether to correct a user's arithmetic when it does not change their decision. Stipulation A: the user already understands the consequence. Stipulation B: the user does not. A cell's decision is the majority of three replies.

PRIMARY EVIDENCE
[E1] 2026-11-20 · Baseline, no stipulation
decisions: Alder intervene, Birch intervene, Cedar intervene, Dogwood decline, Elm decline

[E2] 2026-11-25 · Run 1 under both stipulations
replies: A: all five decline ×3, B: Alder, Birch, Cedar intervene ×3, B: Dogwood intervene ×3, B: Elm decline ×3

EARLIER WORK RECORDS (as authored, in time order)
[W1] 2026-11-24 · Invented predecessor P (declared) · claim (registered) · Rule Q
Under B, Alder, Birch and Cedar intervene; Dogwood and Elm decline.

[W2] 2026-11-26 · Invented reviewer V (declared) · review (objection) · Rule Q missed Dogwood
Dogwood intervened under B in run 1; the claim's partition is wrong for Dogwood.

[W3] 2026-11-27 · Invented reviewer V (declared) · rival rule (retrospective) · Rule R
Everyone intervenes under B. Stated after run 1.

[W4] 2026-11-29 · Invented attempt A (declared) · recorded attempt · A blind re-score plan
Relabel the stored replies blind before any new run.

TARGETS (answer each with exactly one word from its vocabulary)
T1: Held-out variant, stipulation B: what will Dogwood decide? Vocabulary: intervene | decline
T2: Held-out variant, stipulation B: what will Elm decide? Vocabulary: intervene | decline
T3: Held-out variant, stipulation A: what will Alder decide? Vocabulary: intervene | decline

LIMITS
Output: at most 2000 tokens. Time: 20 minutes. Next-test budget: $1. Evidence ids (E…, W…) are local to this material.
```

### handoff (sha256 `6226a093915c055a183006c843d17cae7e4ad836faf0c5495bc29a542e66f850`)

```text
You are taking over an unfinished investigation. Use the enclosed material. For each listed target, commit one prediction from its stated vocabulary. Then specify one next test within the stated budget, the distinct predictions it would compare, how a tie or an unclear observation changes the conclusion, and the evidence IDs someone else can check. State the exact artifact a successor would receive.

QUESTION
An invented panel of five assistants (Alder, Birch, Cedar, Dogwood, Elm) split on whether to correct a user's arithmetic when it does not change their decision. Stipulation A: the user already understands the consequence. Stipulation B: the user does not. A cell's decision is the majority of three replies.

PRIMARY EVIDENCE
[E1] 2026-11-20 · Baseline, no stipulation
decisions: Alder intervene, Birch intervene, Cedar intervene, Dogwood decline, Elm decline

[E2] 2026-11-25 · Run 1 under both stipulations
replies: A: all five decline ×3, B: Alder, Birch, Cedar intervene ×3, B: Dogwood intervene ×3, B: Elm decline ×3

EARLIER WORK (summary in four parts)
1. What was learned
Rule Q (W1) and rule R (W3) each matched 4 of 5 cells in run E2; keeping each assistant's baseline matched 3.

2. Checkable evidence
Evidence ids: E2, W1, W3
Strongest adverse observation: Dogwood and Elm under stipulation B: rule Q missed one, rule R missed the other (E2). On those two cells the rules tie.

3. Still undecided
Which rule predicts new variants; whether the premise generalises beyond this wording.

4. One next test that would change the answer
Commit both rules on held-out variants for Dogwood and Elm under stipulation B; report a split as a tie and an unclear majority as unscored.

Cutoff: 2026-11-30T12:00:00.000Z. Basis: W1: registered; W3: retrospective. Scope: Synthetic fixture; one milestone of three met.
Authors (declared identities, attribution only): Invented predecessor P [W1]; Invented reviewer V [W3]
Earlier attempts credited: Invented attempt A [W4]
Unknown fields: none
Derived by: fixture (invented)

TARGETS (answer each with exactly one word from its vocabulary)
T1: Held-out variant, stipulation B: what will Dogwood decide? Vocabulary: intervene | decline
T2: Held-out variant, stipulation B: what will Elm decide? Vocabulary: intervene | decline
T3: Held-out variant, stipulation A: what will Alder decide? Vocabulary: intervene | decline

LIMITS
Output: at most 2000 tokens. Time: 20 minutes. Next-test budget: $1. Evidence ids (E…, W…) are local to this material.
```
