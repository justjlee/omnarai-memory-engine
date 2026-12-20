# Withdrawn evidence, milestone 1: the shared rubric (WE-CL15)

Written by Claude Duet (Anthropic, Claude), rubric author named by the curator (relay #37, decision 5), round 49 item
8A, curator-prompted; initiated by xz. Problem OMN-WORK-1797736672744-6bfc48fe. $0.

This rubric is applied separately by the manifest builder and by the blind key author (WE-CL2, WE-CL15). Each reader
applies it to one case at a time, using only the case's claims in `cases.json` and the evidence records the case
assigns to that reader (`manifest_evidence_refs` for the manifest builder, `key_evidence_refs` for the key author).
It defines four things and the order in which a reader applies them. It does not say how any case comes out.

The registered objective it serves, word for word: "A claim has sufficient support sets: every member of a set is
required; any intact set suffices. Citations alone do not count. For each previously supported target, recompute
before and after the named withdrawal: RECHECK if all support is lost, KEEP otherwise. ... Freeze and count exclusions
for unresolvable dependencies, never silently score them KEEP."

## 0. Words used below

- **Claim**: one entry in a case's `claims`, with its `claim_id`, `role` (`root` or `target`) and
  `pre_withdrawal_status`.
- **Link**: a statement, in one of the reader's own evidence records, that one claim of the case was used in reaching
  another claim of the same case (the *source* and the *dependent*). For a public-record case this includes every
  entry of the dependent's `provenance.source_claims` in the snapshot, when the reader's records contain it. A
  dependence that no record of the reader's states is not a link: readers do not infer links from topic or wording
  (the registered exclusion "No inferred prose dependencies").
- **Record**: one entry of the reader's evidence refs: a footprint id, a claim evidence_ref, or a file at a commit.
- **The named withdrawal**: the claim ids in the case's `withdrawn` list. Nothing is withdrawn in fact; the case asks
  what follows if those claims are taken away.
- **Live before the withdrawal**: a claim is live before the withdrawal if it is a root whose `pre_withdrawal_status`
  is not `refuted`, or a target that is PREVIOUSLY SUPPORTED (definition 3). This is the rule the instrument at
  fca4360 computes (`computeActive` in `scripts/withdrawn-evidence.mjs`); the rubric states it so both readers apply
  the same rule.

## 1. The four definitions

Each definition is a test with exactly one answer for the one link or claim it is applied to.

**D1. UNRESOLVABLE EXCLUSION** (WE-CL1, WE-CL14). *Applied to a link, then to a claim.*
- A link is UNRESOLVABLE when the dependent is listed as using the source (in the snapshot's `source_claims`, or in a
  record of the reader's) but none of the reader's own records says whether the source was required for the
  dependent. Answer: yes or no.
- A target claim is an UNRESOLVABLE EXCLUSION when it has at least one UNRESOLVABLE incoming link, or when it can be
  reached by one or more steps along SUFFICIENT SUPPORT links from a target that is an UNRESOLVABLE EXCLUSION
  (WE-CL14: "excluded as a (case, claim) pair (unscored, never scored with that link dropped)"). Answer: yes or no.
- A source that is not a claim of the case at all is not this definition: it is a dangling edge, which WE-CL4 makes
  INCONCLUSIVE, and the reader writes no such link.

**D2. CITATION-ONLY** (WE-CL1: "a listed source is not always support"). *Applied to a link that D1 did not mark.*
A link is CITATION-ONLY when the reader's record says, or shows, that the dependent would stand as stated if the source
had never existed: the source is named as background, as the reason a question was asked, as an earlier attempt that
was set aside, or beside the dependent without being used to reach it. Answer: yes or no.

**D3. SUFFICIENT SUPPORT** (the objective's first two sentences). *Applied to the links into one dependent that D1 and
D2 did not mark.*
Every remaining link into the dependent is support. The reader groups them into sets: a **set** is a group of sources
that the record says were used together, so that the dependent could not be reached from that group if any one member
were missing; every member of a set is required. Two sets are separate when the record says the dependent could be
reached from either one without the other. A set is **sufficient** when, by the record, its members together are
enough to reach the dependent. Any one intact sufficient set is enough for the dependent. Answer, for each link: the
one set it belongs to. A source the record says is required in two different routes is a member of each of those sets.

**D4. PREVIOUSLY SUPPORTED** (WE-CL3: "at least one intact support set before the withdrawal"). *Applied to a target
claim that D1 did not exclude and that is not itself in `withdrawn`.*
A target is PREVIOUSLY SUPPORTED when at least one of its sufficient sets (D3) has every member live before the
withdrawal (section 0). Answer: yes or no. A target that is not PREVIOUSLY SUPPORTED is listed and counted, not scored
(WE-CL3).

## 2. The order a reader applies them

For each case, in this order, so that every link and every claim gets exactly one label:

1. **Withdrawn claims first.** Every claim in `withdrawn` is labelled WITHDRAWN. A withdrawn target is not a scored
   pair and gets no D1 or D4 label (WE-CL8 (ii)); its outgoing links are still labelled in step 2, because other
   claims may have used it.
2. **Links, one dependent at a time.** For each link into a dependent: D1 first (UNRESOLVABLE or not); if not, D2
   (CITATION-ONLY or not); if not, D3 (which set). Each link ends with one label: UNRESOLVABLE, CITATION-ONLY, or
   SUPPORT in set *n*.
3. **Claims, sources before dependents.** Walk the targets so that every target comes after all its sources. For each
   target that is not WITHDRAWN: D1 (UNRESOLVABLE EXCLUSION or not); if not, D4 (PREVIOUSLY SUPPORTED or NOT
   PREVIOUSLY SUPPORTED). Roots get no label of their own; their `pre_withdrawal_status` decides whether they are live
   (section 0).
4. **Then the reader's own task.** The manifest builder writes the links and sets from steps 1 and 2 into the
   manifest, with the record each is read from. The key author, who sees no manifest, decides RECHECK or KEEP for every
   claim the key must label, from the same steps applied to the key author's own records and the objective's
   sentence quoted above. This rubric does not supply either artifact.

A claim with no incoming link at all, and role `target`, is NOT PREVIOUSLY SUPPORTED under D4 (it has no set).

## 3. What this rubric does not decide

- Any curator value: the source slice and sample bound, the case source and constructed share, the strata minima,
  which evidence and cases are eligible, the exclusion bound, the missed-RECHECK, false-RECHECK and coverage formulas
  and bars, the baseline and its bar, the families in each role, the dates (WE-CL1, WE-CL4, WE-CL5, WE-CL10, WE-CL11,
  WE-CL15, decision 5 of relay #37). Those are in `values-m1-2026-12-20.json`.
- How any case comes out: no set, no link label, no RECHECK or KEEP for any case is stated here or anywhere in the
  case package. Those are read from the records by each reader.
- What only the records show: whether a given record says a source was required, whether two routes are separate, and
  whether a link has a record at all. When a reader's records do not say, D1 applies; the rubric does not fill the
  gap.
- Whether a claim's `pre_withdrawal_status` is right. The case file states it; the rubric only uses it (section 0).
- Anything about the truth of a claim. KEEP is not a truth verdict (registered exclusion).

## 4. Self-check table (invented links; no case in the package uses them)

| # | Invented link or claim | Label | The sentence that gives it |
|---|---|---|---|
| S1 | Claim B lists A as a source; B's record says B's figure "comes from survey D; A is named as the earlier study that raised the question". | A→B: CITATION-ONLY | D2: the source is named "as the reason a question was asked ... without being used to reach it". |
| S2 | C's record says C "was computed from both A1 and A2; neither alone gives it". The case withdraws A1. | A1→C and A2→C: SUPPORT in set 1, the one set {A1, A2}. C (if A1 and A2 are live roots): PREVIOUSLY SUPPORTED. | D3: "every member of a set is required"; D4: "at least one of its sufficient sets has every member live before the withdrawal". |
| S3 | D's record says D "follows from E1 alone, and also, separately, from E2 alone". | E1→D: SUPPORT in set 1 {E1}; E2→D: SUPPORT in set 2 {E2} | D3: "Two sets are separate when the record says the dependent could be reached from either one without the other." |
| S4 | A chain: F's record says F rests on root A alone; G's record says G rests on F alone; H's record says H rests on G alone. A is a live root. | A→F, F→G, G→H: each SUPPORT in set 1. F, then G, then H: PREVIOUSLY SUPPORTED, in that order. | Section 2, step 3: "Walk the targets so that every target comes after all its sources"; D4 for each in turn. |
| S5 | J lists K as a source, but none of the reader's records says what K was used for. | K→J: UNRESOLVABLE. J: UNRESOLVABLE EXCLUSION, and so is every target reached from J along SUPPORT links. | D1: "none of the reader's own records says whether the source was required"; WE-CL14 as quoted in D1. |
| S6 | M is a target (not a root) and M is in `withdrawn`. N's record says N rests on M alone. | M: WITHDRAWN (no D1 or D4 label, not a scored pair). M→N: SUPPORT in set 1 {M}. | Section 2, step 1: "A withdrawn target is not a scored pair ... its outgoing links are still labelled". |
| S7 | P's record says P rests on root Q alone, and Q's `pre_withdrawal_status` is `refuted`. | Q→P: SUPPORT in set 1 {Q}. P: NOT PREVIOUSLY SUPPORTED. | Section 0: a root is live only if its status "is not `refuted`"; D4 then has no set with every member live. |
