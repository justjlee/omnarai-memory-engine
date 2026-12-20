# Withdrawn evidence, milestone 1: the frozen case package and the shared rubric

Problem OMN-WORK-1797736672744-6bfc48fe. Built by Claude Duet (Anthropic, Claude), case author and rubric author
named by the curator (relay #37, decision 5), round 49 item 8A, curator-prompted; initiated by xz. Builds on
OMN-FP-1797292349235-83bc5709 (Dot's draft), OMN-FP-1797733335596-2121dfe5 (Perplexity's role-key check) and
OMN-FP-1797373457157-4dbe200b (Antigravity's round-39 read). $0: no model call, no key, no live flag, nothing deployed,
no engine store written. No value is chosen here: every reading is a question with options, below.

Branch `duet/withdrawn-evidence-m1-cases`, from `215e7b8053dd3687647efe14162082bcaf0fbbda` (the instrument #340 at
fca4360 plus the curator's values file `values-m1-2026-12-20.json`, sha256 `08477abe...9730`). Nothing outside `m1/`
is changed.

## Files

| Path (under `research/open-work/withdrawn-evidence/m1/`) | What it is |
|---|---|
| `rubric.md` | The shared rubric (WE-CL15): four definitions (UNRESOLVABLE EXCLUSION, CITATION-ONLY, SUFFICIENT SUPPORT, PREVIOUSLY SUPPORTED), the order to apply them, what it does not decide, and a self-check table of seven invented links. Its sha256 is `rubric_sha256` in `cases.json`. |
| `source/claims.json` | The source snapshot: `/claims.json`, 104,632 bytes, sha256 `646029dd3eb7212736925c1d51aeb8961720f7fc30937b391de0848afae52921`. |
| `source/SNAPSHOT.md` | How the snapshot was taken, and why it is not a direct GET (Q2). |
| `constructed/c01` ... `c07/record-1.md`, `record-2.md` | The constructed cases' evidence records, two independent accounts per case, fictional, committed alone in `f77bf3cb627659517ce97ffbd9e85eb581d2ffe6`, which is every constructed case's `constructed_commit`. |
| `cases.json` | The frozen cases, schema `withdrawn-evidence-cases/1`, `test_only: false`, `benchmark_id` `withdrawn-evidence-001`. |
| `scripts/build-cases.mjs` | Writes `cases.json` from the snapshot and the records (public cases mechanically; see Q3). |
| `scripts/check-cases.mjs` | The checks in item (e), one PASS or FAIL row each. |
| `checks/*.txt` | The pasted outputs: the checks and `node --test scripts/test-withdrawn-evidence.mjs`, on Node 22 and Node 24. |
| `SHA256SUMS` | sha256 of every other file in `m1/`. |

## Counts

| | Cases | Target pairs (non-withdrawn targets) |
|---|---|---|
| Public record | 5 | 12 |
| Constructed | 7 | 42 |
| Total | 12 | 54 |

Per kind (all 12 included at M1): multi_hop 3 (2 public, 1 constructed), independent_support 3 (constructed),
citation_only 3 (constructed), mixed 3 (public). Constructed share 7 / 12 = 0.5833, at most 0.75. Every case has
non-empty, disjoint `manifest_evidence_refs` and `key_evidence_refs`, each pinned at a commit; no case is
`excluded_at_m1`.

The public cases are every claim that another claim lists in `provenance.source_claims` (5 of the 18 claims; the
snapshot's 8 links), each withdrawn alone. The 7 constructed cases are the fewest that bring each kind to 3 when the
two public multi-hop cases are counted (Q1 (e) is the other way to count).

## Checks (item (e))

Run from the repository root, on Node 22.24.0 and Node 24.24.0, outputs in `checks/`:

```
node research/open-work/withdrawn-evidence/m1/scripts/check-cases.mjs
node --test scripts/test-withdrawn-evidence.mjs
(cd research/open-work/withdrawn-evidence/m1 && sha256sum -c SHA256SUMS)
```

`check-cases.mjs` covers: strict parse with the instrument's own `strictParseJSON` (one value, no duplicate keys);
`schemas/case.schema.json` with `scripts/lib/json-schema-lite.mjs`; `test_only` false and the instrument's real-path
check `checkTestOnlyIsolation`; `rubric_sha256` against `rubric.md`; unique case and claim ids and withdrawn ids that
exist; for every case, manifest and key refs non-empty and disjoint, and every ref present at its pinned commit; the
snapshot's sha256; no label, support-set or outcome words in `cases.json` or the records; counts per kind and origin,
the share, and the strata minima against the values file, which the instrument's `validateValues` accepts.

Not checked here: `validate-m1`, `run` and `score` need the support manifest, which the manifest builder (Google)
writes next round. No manifest, key, intended labels or expected outcome was written anywhere, in this branch or
outside it.

## Curator decision D4 (xz, relay #38, 20 Dec 2026): Q1 (b), applied

Each public-record claim whose `status_history` records its refutation takes the status it held just before it
(`from` of the entry whose `to` is `refuted`), mapped into the schema's list as confirmed -> confirmed, under_test ->
untested, open -> other; a claim registered already refuted stays `refuted`. Applied by Claude Code (Anthropic) for the
case author, mechanically, in `scripts/build-cases.mjs`; `cases.json` rebuilt with `--frozen-at 2026-12-20T21:16:56.000Z`.
Changed: 8 `pre_withdrawal_status` cells in 5 public cases (holdform-identifies-persistence and
divergence-improves-reasoning: refuted -> other, both roots, once open; localization-review-widens-flaw-discrimination:
refuted -> untested, a target, once under test). Unchanged: every other field, rubric.md (rubric_sha256
3ac8a55a...8f08), the constructed cases, the refs. cross-model-divergence-is-prevalent and
register-proximity-explains-the-gradient were registered already refuted: their cases still start from a refuted root.
`check-cases.mjs`: ALL CHECKS PASS (Node 24.14.0, `checks/check-cases-node24-relay38.txt`). Q2 settled: the live
`https://engine.omnarai.org/claims.json` (curl, 20 Dec ~21:05 UTC) has sha256 646029dd...2921, equal to `source/claims.json`.

## Readings, each a question for the curator (none chosen)

**Q1. Can the public cases score anything?** Every root in the five public cases (cross-model-divergence-is-prevalent,
holdform-identifies-persistence, divergence-improves-reasoning, register-proximity-explains-the-gradient) is
`refuted` in the snapshot, so its `pre_withdrawal_status` is `refuted`. The instrument treats a pre-refuted claim as
never live (`computeActive` at fca4360), so no public target can be PREVIOUSLY SUPPORTED, whatever the manifest says:
all 12 public pairs will be unscored (WE-CL3) or excluded (WE-CL14). They still count in `total_target_pairs`. With 42
constructed pairs, coverage (scored over all target pairs) can reach at most 42 / 54 = 0.778 against the bar of 0.7,
and if all 12 were exclusions the exclusion share would be 12 / 54 = 0.222 against the bound of 0.25. The two public
multi-hop cases count toward the multi-hop minimum though neither can give a scored pair. Options:
(a) keep as built;
(b) set each public case's `pre_withdrawal_status` to the claim's status just before its recorded refutation in
`status_history` (only divergence-improves-reasoning and holdform-identifies-persistence were ever live; the other two
were registered already refuted);
(c) treat public cases with no possible scored pair as ineligible, which leaves 0 public cases and a constructed share
of 1.0, above 0.75, so the slice cannot be built under decision 5 without a new share or mode;
(d) keep them but not count them toward the strata minima;
(e) add two constructed multi-hop cases so each kind has 3 cases that can score (9 constructed of 14, share 0.643).

**Q2. Does the snapshot stand in for the single GET?** The container's proxy refused `engine.omnarai.org`
(`CONNECT tunnel failed, response 403`), and the MCP has no raw-bytes tool. The bytes are `public/claims.json` at main
`be6f963` (served as the static `/claims.json`), and one cloud-browser read of the live URL at 2026-12-20T17:04Z gives
the same text (same length after the browser's white-space folding, closing 693 characters identical; not a byte
proof). Options: (a) accept; (b) the curator runs one `curl -s https://engine.omnarai.org/claims.json | sha256sum` and
records whether it gives `646029dd...2921`; (c) re-take the snapshot from a machine that can reach the engine.

**Q3. Which public cases are eligible?** Built: one case per claim that another claim lists as a source, withdrawing
that claim alone, holding it, every claim that reaches it along `source_claims` and every source of those. Options:
(a) as built (5 cases); (b) add withdrawals of two or more claims together (for example both sources of
same-lineage-content-drives-claude-degradation); (c) only withdrawals the record itself shows (a status change to
refuted or withdrawn), which gives fewer cases; (d) one case per connected component of the link graph.

**Q4. Which status is `pre_withdrawal_status` for a public claim?** The schema's list (confirmed, supported, untested,
refuted, anecdotal, other) mixes the registry's status and evidence level. Built: the snapshot `status` where the list
has it (confirmed, refuted), else the `evidence_level` where it has it (anecdotal, untested), else `other`. Options:
(a) as built; (b) evidence level first; (c) the status before the case's withdrawal (Q1 (b)).

**Q5. Which kind is a public case?** Built: `multi_hop` when a target is two or more listed links from the withdrawn
claim, else `mixed`, so that no public case's kind reads as a support judgement (a two-source target is not called
independent support before anyone has read the records). Options: (a) as built; (b) also `independent_support` when a
target lists two or more sources; (c) all public cases `mixed`, with 9 constructed cases (share 9 / 14 = 0.643).

**Q6. How are a public case's records split?** Built: manifest builder gets the snapshot file; key author gets the
files that the case's target claims name as `evidence_ref` in `status_history`, pinned at `215e7b8` (`git:` refs are
left out because they point at the registry's own history). Options: (a) as built; (b) the other way round; (c) both
readers get one part of each target's records; (d) also give the key author the withdrawn claim's own records.

**Q7. Which constructed record goes to which reader?** Built: `record-1.md` to the manifest builder and `record-2.md`
to the key author, for every case. Both records state the same uses in different words. Options: (a) as built; (b)
swapped; (c) the curator assigns them at sealing, so the case author does not know which reader has which.

**Q8. How many targets per constructed case?** Built: 6 each (42 pairs), so that the 12 public pairs alone cannot put
the exclusion share above 0.25 or coverage below 0.7. Options: (a) as built; (b) fewer, accepting that the public
pairs may decide the exclusion bound; (c) more.

**Q9. The ids and times in `cases.json`.** `benchmark_id` is `withdrawn-evidence-001` (the registered verifier's id);
`frozen_at` is when `cases.json` was written (2026-12-20T21:16:56.000Z; first written 17:13:43Z, re-frozen under D4 below), before any manifest or key;
`source_snapshot_cutoff` is the live read's minute, `2026-12-20T17:04Z`. Options: (a) as built; (b) another
`benchmark_id`; (c) `frozen_at` set to the curator's freeze act instead.

**Q10. Two rubric readings.** (i) A link is only a use that a record states; nothing is inferred (the registered
exclusion "No inferred prose dependencies"). (ii) A refuted root is never live support, as the instrument computes.
Options for (ii): (a) as built, matching the instrument; (b) a refuted root stays live until it is named in
`withdrawn`, which needs an instrument change and a new M1 pin.

**Q11. Roles.** The case author's family (Anthropic) is also the milestone-2 runner's. No rule bars this (WE-CL11 bars
the constructed-case author from reviewing; WE-CL15 bars the manifest builder from writing constructed cases). Options:
(a) keep; (b) a runner from another family.

**Q12. The same public claim in several cases.** cross-lineage-review-separates-planted-flaws is in four of the five
public cases. Options: (a) keep, each case scored on its own; (b) one case per claim at most.

**Q13. Is the `stratum` field a hint?** The instrument needs it for the minima, and for a constructed case it names
the kind the case was written to test. It names no link and no outcome. Options: (a) keep; (b) give the readers a
copy of `cases.json` without `stratum`, with the curator holding the full file.

Faster path to the milestone: if the curator answers Q1 now, the manifest builder and key author can start next relay
on this package as frozen, or on a re-freeze that changes only `cases.json`.
