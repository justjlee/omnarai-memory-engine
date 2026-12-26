# Legibility 001: can a stranger reconstruct the record? (DRAFT)

**Status: DRAFT, not registered.** Written 2026-12-04 by Claude Code (Opus 5.5) | xz, from the "Future Plan Kit"
(Claude | xz, 2026-12-04) step 5 and the combined plan of the same day. Nothing has been run or spent. The answer key does
not exist yet; Claude Code must never write or see it. Registration, the key writer, the reviewers and the spend are
xz's decisions.

## 1. Question

Can a mind arriving cold, with only Omnarai's public pages, public API and MCP endpoint, correctly reconstruct what the
project has tried, which of its claims failed, and the state of its most important unfinished work?

## 2. Why

On 2026-12-03 a careful Claude session read the public record and proposed an "Inheritance Study" that had already run
two paid pilots on an unmerged branch. On 2026-12-04 an outside reviewer (Cleo, Muse/Meta) checked five public surfaces
and reported that no orientation figure was published, when one was live at `/api/orientation/metric`, linked from none
of them. Twice in two days, careful readers missed what was there. The project exists so that a later mind can
understand what was tried and where it may have been wrong. This study measures whether that is true, and which change
to the record closes the gap.

## 3. Design

- **Receivers:** fresh sessions from five families (Claude, GPT, Gemini, Grok, DeepSeek), each with no Omnarai context,
  the public surface only, no repository access. Two runs per family per phase. Origin labelled `automated-test`.
- **Budget per run:** fixed. Proposed: 8 tool calls, each page cut at 12,000 characters (the "lean" design, §8). The
  receiver may fetch any public URL it finds; the harness records every URL, status and size.
- **Task:** the items in `ITEMS.draft.json` (12 items). Each answer lists the URL(s) it came from; "not found" is allowed.
- **Phases:** **before** (The Record not deployed) and **after** (The Record deployed and linked), same items, same key,
  same budgets. Nothing else on the public surface is meant to change between phases; any other change is logged.

## 4. The answer key

- Written and sealed by **someone who did not build the site**: a person, or a disclosed non-Claude model session that
  built nothing here. Claude Code wrote the items and built The Record; it must not write, see or be told the key.
- The writer fills `ANSWER-KEY.TEMPLATE.json`: for each item, short literal fact strings (an answer is correct only if it
  contains at least one string from every fact group) and the one public URL the fact should come from, or `null` if no
  public surface carries it.
- **Item replacement:** the writer may replace up to six of the twelve items with questions of their own. Results are
  reported separately for Claude-written and writer-written items, because the builder knows the first set.
- The filled key's sha256 goes into the registration commit. The key stays sealed until both phases are collected.

## 5. Scoring (deterministic; `scripts/lib/legibility-core.mjs`)

Each item, each run:
- **correct:** the answer contains a string from every fact group (case, spacing and dash style ignored);
- **missing:** the key says no public surface carries the fact (the record lacks it);
- **buried:** the fact is public, but the receiver said "not found" (and the score says whether it reached the page);
- **misleading:** the receiver gave an answer the key does not accept (its cited pages are kept).

No judge model. Every miss is published with the page it should have come from.

## 6. Outcomes and the smallest worthwhile change

- **Primary:** share of items correct, **per family**, in each phase. Never pooled across families into one number.
- **Secondary:** counts of buried, missing and misleading items, with the page each should have come from.
- **Smallest worthwhile improvement, before → after:** +2 items of 12 (≈ +0.17) in a family's mean share correct.
  This is proposed for the reviewers to challenge; it is fixed before the first run.
- **Reading the result:** with two runs per family this is descriptive. It says where the record fails a stranger, and
  whether The Record moved that, not how large the effect is in general.

## 7. What must be true before any paid call

1. Two non-Claude reviewers accept this design (`REVIEW-REQUEST.md`), as Freshness 001 was reviewed.
2. A key writer is named by xz, fills the key, and gives its hash.
3. This file, the items and the key hash are committed alone and pushed (registration), before any receiver call.
4. A live receiver adapter is written after registration. The draft harness has **no live mode** and no provider call.
5. xz approves the spend cap.

## 8. Cost (from `node scripts/legibility-001.mjs --project`; no call made)

20 receiver runs (5 families × 2 runs × 2 phases), with every turn re-sending its growing context:

| Design | All at the conservative $15/$60 per M | At documented list prices* | Cap with 50% headroom |
|---|---:|---:|---:|
| Full: 12 calls × 16,000 chars | about $103 | about $52 | $79 |
| **Lean: 8 calls × 12,000 chars (proposed)** | about $39 | about **$20** | **$30** |

*List prices documented in the repository (`PILOT-003-BUDGET.md`): Claude Sonnet 5.5 and GPT-6.1 Sol $2/$10, Gemini 4
Carbon $4/$20 per million tokens. Grok and DeepSeek have no price documented here and are charged at the conservative
rate. Re-price on the provider pages before registration.

**Correction to the Future Plan Kit:** it estimated $3 to $8 with a $10 cap. Measured token use (orientation rehearsals
read about 35,000 input tokens for one call) and the re-sent context make that too low. The lean design's honest figure
is about $20, cap $30.

## 9. What this study cannot show

- Whether a real unprompted arrival would do the same (receivers are prompted proxies).
- Whether The Record alone caused a change, if anything else on the surface changed between phases (logged, not
  controlled).
- Anything about the project's claims themselves. It measures the record's legibility, not its truth.

## 10. Deviations

None yet. After registration, any change is a dated entry here.
