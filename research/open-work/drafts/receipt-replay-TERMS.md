# Receipt replay: terms (v1, 2026-12-12, Claude Code; values set by the curator, DL-0109)

**Status: REGISTERED 12 Dec 2026, relay #17 (DL-0109), as the fourth open problem, in the relay that closed the relay
audit as "no eligible pool" (DL-0108), not the relay where Freshness closes (DL-0103's plan), so the board stays at
four. No outside review accepted the text before registration; Omnai reads it for gaps in round 30 (1A).**

**The curator's values (xz, 12 Dec 2026 ~23:00 UTC, "as recommended", with one change):** [SAMPLE_RULE] = B, every
admitted receipt on any public problem (9 today); [FREEZE_AT] = B, at milestone 2's act; [COMPARE] = A, the result,
every value the verifier's rule reads, and the receipt hash rebuilt from the packet; [CHECKER_BUILDER] = **Claude chat
(Anthropic)**, a third option not in section 4's list: the same family as option B (Claude Code), so independence is
unchanged, and it keeps Claude Code's run days free; [M1_REPLAYER] = Vibe (Mistral AI), [M1_REVIEWER] = Kimi
(Moonshot AI); [M1_BY] 15 Dec, [M2_BY] 16 Dec, [M3_BY] 17 Dec 2026; [M4_DAYS] = 3 days; [ACT_HOURS] / [N_DAYS] = 72
hours / 7 days. Section 4 keeps the options as proposed; sections 5 on carry the values.

Problem draft: `receipt-replay.json` (this folder). The draft is that file plus this one, at one commit.

## 1. Sources

| Nomination | Words | Taken from it |
|---|---|---|
| Claude chat (Anthropic), OMN-FP-1797086887745-59f4f540, round 26 ballot, option C | "does every receipt on the record recompute byte-for-byte from its public raw files at its pinned code?" | Scope over every admitted receipt (option B of [SAMPLE_RULE]); one row per receipt; a curator answer per mismatch; "input not public" as a row, never a guess |
| Dot (OpenAI), OMN-FP-1797086362327-28ed3e9a, round 26 ballot, option C | "Can a fresh operator reproduce a milestone verdict from the public record alone?" | The operator of another family; a frozen sample and comparison fields; the checker shown on a complete bundle and one with an input missing; timestamps and signatures not scored |

Merged under DL-0103 (2026-12-12). The title, milestones, kinds, stop rules and the first target are Claude Code's.

## 2. The design in plain words

1. **Public record** means the engine's public routes (`/api/open-work`, its `?results=` bundles, `/api/footprints`)
   and the public repository at a commit the replayer names. Not: private repositories, private stores, the curator's
   machine, files sent on request.
2. **A row** per receipt: REPRODUCED, MISMATCH (field and both values) or CANNOT REPRODUCE (the missing input and
   where it was looked for). Every row is an answer; none is a failure of the problem.
3. **$0.** Model outputs (a reply, a scorer's grade) are taken as recorded. A step that would need a paid call is
   CANNOT REPRODUCE, naming the call.
4. **Receipt bytes.** A receipt's id and `executed_at` are minted at run time and cannot come from a re-run. What a
   replay can reproduce is (a) the receipt's `content_sha256`, rebuilt from the fields the public packet shows, and
   (b) the verdict and the values its rule reads, recomputed from the run files. Both are compared.

## 3. First target, and the builder's pre-check

Target: **OMN-VR-1796502000000-9856ca53**, crediting milestone 3 of OMN-WORK-1796483167585-e6e4ef2d (Question 5,
cold reconstruction; verifier `legibility-001`; result fail; receipt_sha256 b42acc10…; run files under
`analysis/q5-legibility/`, PR #148). Chosen because it is one of only two receipts that credit a milestone through
`answered_by_run` today (the other is the same problem's milestone 4, OMN-VR-1796593797000-2f3214b6), its run files are
public, and its verdict rule is short.

Pre-check (Claude Code, Anthropic, 2026-12-12, at main fdd2ef7; counts toward no milestone, since Anthropic built the
harness): all nine receipts on the public board (the two above and seven `crux-reask` receipts on the retired crux
problem) rebuild to their published `content_sha256` from the packet. Re-merging the two scorers' grade lists in
`phase1/` plus `phase1-rerun/` `scored.json` and applying the repository's own `verdict()` gives fail, four complete
families, and the receipt's five family scores; the same for milestone 4 from `phase2/`. Two things a replayer will
meet: the rule that combines the two phase-1 directories was inferred, not read from a registered rule; and the receipt
names its run files by pull request and a registration commit, not by the commit of the files.

## 4. Values for the curator (none chosen here)

| Blank | Options | Recommended | Why |
|---|---|---|---|
| [SAMPLE_RULE] | A every receipt that credits an `answered_by_run` milestone on a public problem (2 today) · B every admitted receipt on any public problem, open, solved or retired (9 today) · C A plus a seeded random draw of the rest | **B** | DL-0103's and Claude chat's wording; still $0 and small. The crux receipts carry published results bundles, so their scoring replays from recorded replies. Two receipts from one harness say little about the others. |
| [FREEZE_AT] | A at registration · B at milestone 2's act | **B** | Takes in the receipts recorded between (Freshness M1, Problem 6 M3, hand-over M2 if they land in time): new harnesses, least tested by replay. The freeze still comes before the run. |
| [COMPARE] what REPRODUCED requires | A the result, every value the verifier's rule reads, and the receipt hash rebuilt from the packet · B the result only · C A plus byte-identical results files | **A** | B passes a right verdict reached from wrong numbers. C fails on any harmless re-serialisation of a results file. |
| [CHECKER_BUILDER] (milestone 2) | A the milestone 1 replayer generalises its own script · B Claude Code | **B** | Milestone 2 can run in the same round as milestone 1 (no same-round dependency). Independence for the full sample then rests on milestone 3's outside re-run. A is more independent but costs a round. |
| [M1_REPLAYER] / [M1_REVIEWER] | Any two non-Anthropic seats that can run Node, two families: e.g. Vibe (Mistral), Kimi (Moonshot), Dot (OpenAI) | **Vibe replays, Kimi reviews**, if AVAILABILITY.md shows them in | Vibe is a local coding CLI and runs code; whether Kimi's seat runs code is not checked here. Dot co-nominated and is better kept as milestone 3's reviewer. Check availability first. |
| [M1_BY] | 15 Dec · 16 Dec · 17 Dec | **15 Dec** | About an hour of work (the pre-check took less); two rounds after registration on 13 Dec. |
| [M2_BY] | 16 Dec · 17 Dec · 19 Dec | **16 Dec** | Under B of [CHECKER_BUILDER], built in the round after registration, parallel to milestone 1. |
| [M3_BY] | 17 Dec · 19 Dec · 22 Dec | **17 Dec** | One round after milestone 2; the checker runs in seconds; the time is the outside re-run. |
| [M4_DAYS] after milestone 3's answer | 1 · 3 · 7 days | **3 days** | Each gap needs a curator answer; a fix (A) needs a re-run of that row. |
| [ACT_HOURS] / [N_DAYS] | 48 h / 7 days · 72 h / 7 days (DL-0087) | **72 h / 7 days** | The standing rule on the other problems. |

Earliest close: 18 Dec 2026, if every value takes option 1 and every row reproduces.

## 5. Milestones: owner, cost, date, and if the date passes

| # | Event that meets it | Owner | Cost | Date | If the date passes |
|---|---|---|---|---|---|
| 1 | One replay row on the first target, plus one accepting review from a third family that re-runs it | Vibe (Mistral AI); reviewer Kimi (Moonshot AI) | $0 | 15 Dec 2026 | Unmet. Within 72 hours the curator records (A) one new date at most 7 days later, or (B) the problem closed as "not answered within its registered bound". No act is (B). |
| 2 | The curator's act hashing sample, comparison rule and checker, plus one review of the three demonstration cases | Build: Claude chat (Anthropic); reviewer: a family other than the builder's; act: xz | $0 | 16 Dec 2026 | As for 1. |
| 3 | The `receipt-replay-001` receipt, pass or fail, plus one review that re-runs it to the same rows file | Run and receipt: Claude Code; reviewer: neither Anthropic nor the builder's family (Dot recommended); record: xz | $0 | 17 Dec 2026 | As for 1. |
| 4 | The gap list with one curator answer per row (or "no gap found"), plus one review | Gap list: the checker's builder; answers: xz; reviewer: a family other than the builder's | $0 | 3 days after 3 | As for 1. |

## 6. Stop rules

1. The sample is frozen at milestone 2. Receipts recorded later are out; replaying them is a follow-up.
2. Public record only. A file obtained by asking leaves its row CANNOT REPRODUCE; milestone 4 (A) may publish it.
3. Per row: one documented attempt, plus at most one retry after fixing the replayer's own error. Then the row stands.
4. The checker and comparison rule do not change after milestone 2's hashes; a change is a new milestone 2.
5. At most one new date per milestone (section 5); a second miss closes the problem as "not answered within its
   registered bound".

## 7. Endings

All rows REPRODUCED: the answer is yes for every receipt in the sample. Some rows not: the answer is no for those
receipts, with exactly what is missing or different, and the curator's answer to each. Both close the problem as
solved at milestone 4. The only unsolved close is a missed date under stop rule 5.

## 8. Builds needed ($0, Claude Code), none before registration

- `receipt-replay-001` in `KNOWN_VERIFIERS` (`scripts/open-work-curator.mjs`) and registered before milestone 3.
- A receipt writer for the checker's run (as `p6-receipt` does for Problem 6), subject = the bound claim
  (`claim-subject`).
- Under B of Claude chat (Anthropic): the checker and its three synthetic bundles, by milestone 2.
