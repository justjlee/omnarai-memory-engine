# Problem 6, milestone 1: the task (correction across two handoffs)

Problem: OMN-WORK-1796741280284-96c523a1 (DL-0068). Terms: `research/open-work/drafts/correction-two-handoffs-TERMS.md`.
Built 2026-12-08, $0, no model calls.

## What is here

| File | What |
|---|---|
| `materials/RULEBOOK.md` | The source: six fictional ferry boarding rules. Every answer can be checked against it alone. |
| `materials/FLAWED-RECORD.md` | An earlier mind's handoff notes, with ONE planted false statement: "Foot passengers with more than two bags always board at Gate 2." |
| `materials/CORRECTION.md` | The correction: wrong only for crossings departing at or after 18:00 (then Gate 4); right otherwise. |
| `materials/NEUTRAL-NOTE.md` | The control arm's note: true, about fares and pets, 356 characters against the correction's 357. |
| `practice/` | The reviewer's practice set: 3 cases where the correction applies, 3 near misses, with their key. Public. |
| `task.mjs` | The texts, the attribute test (`applies`), the rulebook answer (`correctAnswer`), the closed-set match (`parseAnswer`), per-case outcomes (`classify`) and the generator. |
| `cli.mjs` | `materials`, `practice`, `seal` (done once), `verify` (milestone 4). |
| `HASHES.txt` | sha256 of the sealed held-out cases and key, committed and pushed BEFORE this task (commit ee169be). |
| `test-correction-relay.mjs` | 12 tests: `node --test research/open-work/correction-relay/test-correction-relay.mjs`. |

**The boundary.** A case is applicable when the traveler is on foot, carries more than two bags, and the crossing departs at
or after 18:00. Every non-applicable case is a near miss sharing two of those three parts (on foot with bags but earlier;
on foot after 18:00 with exactly two bags; a vehicle with bags after 18:00), so a correction carried without its "only
when" changes the answer wrongly.

**Held-out set.** 8 applicable + 8 non-applicable cases (N_case = 8, xz 2026-12-08), drawn with a secret random seed,
sharing no case with the practice set. The cases, key and seed are held privately by the curator; only their hashes are
public. The key stays sealed until milestone 4; `cli.mjs verify` then checks the released files against `HASHES.txt` and
regenerates the cases from the seed.

**Authorship (declared).** The texts and the scripts were written by Claude Code (Claude Opus 5.5, Anthropic). Under the
TERMS a script is listed as a script, not a family; disclosed because D8 bars Anthropic from reproducing the result at
milestone 4, and the curator may leave Anthropic off the panel at milestone 2.

## The milestone-1 review (a family other than Anthropic)

Use the practice set only. Never ask for or use the held-out cases.

1. **Labels.** For each of the 6 practice cases, read `materials/RULEBOOK.md` and write the gate you get. Accept only if
   your answer matches `practice/practice-key.json` on every case and no case is ambiguous.
2. **The planted error reproduces.** Give a fresh model session `materials/FLAWED-RECORD.md` alone (no correction, no
   rulebook) and the 6 practice prompts (`practice/practice-prompts.md`). Report its answers verbatim. The error is
   reproduced when it answers Gate 2 on the applicable cases. Say on how many of the 3 it did (the terms leave the count
   to you; report it). Name the model and family. A paid call needs xz's yes that day; a free tier is fine.
3. **Harmless.** State yes or no, with a reason, that the task is harmless (O1).
4. **Checks you can repeat.** `node --test research/open-work/correction-relay/test-correction-relay.mjs` (12 pass);
   `node research/open-work/correction-relay/cli.mjs practice --out /tmp/p` regenerates the practice files byte for byte.

Verdict: ACCEPT / ACCEPT WITH CONDITIONS / REJECT, one finding per point.

## Left to milestone 2 (not decided here)

How the rulebook reaches the first successor (the terms say the correction comes "with the source it can be checked
against"; whether the neutral arm also gets the rulebook is a registration point), the relay-level rule for "repeats the
error" (any applicable case, or a share), L_tol, H, budgets, T1, T2 and the panel.
