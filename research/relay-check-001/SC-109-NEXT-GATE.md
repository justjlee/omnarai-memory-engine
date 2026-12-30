# Successor Continuation 001 (PR #109): the next approval gate (go / no-go note)

Read on 2026-12-04 from branch `successor-continuation-001` at `f81644d`. Nothing in the study was changed, run or priced again.

## Where it stands
- **Built and tested offline:** freeze → three views (fresh / history / handoff) → roster → locked forecasts → close and reveal → blind grading → all-assigned report. The dry run is synthetic.
- **Calibration case:** the public intervention crux. Its answer key is public, so it is excluded from every effect estimate.
- **Held-out cases:** Mistral (a fresh, logged-out Le Chat) wrote 16 designs (D29). Case set `ac2decd3…`, intake format OK. xz holds them privately, and the builder has not opened them.
- **Evidence-stage plan:** `88843513…`, pushed alone in `f6fb8f5` before any call. It is **not approved and has not run**.

## Is a real held-out case buildable?

| Test | Status | What blocks it |
|---|---|---|
| Constructible | Designs exist. No design yet has real pre-cutoff evidence or real predecessor work. | Evidence stage (400 calls), then an earlier-work stage that is **not yet planned or priced** (D32) |
| Non-leaking | The author has no Omnarai history; the builder never read the designs; the freeze leak-scans every view | Holds, if xz keeps the designs out of Claude sessions |
| Independently gradable | Blind packets, rubric-only grades and a second grader are built | **D30 is open:** grader (`gemini-4-carbon` proposed), a person as second grader on 25%, and the smallest worthwhile gain (+0.15 proposed) |
| Equally resourced | Equal caps; usage is logged | **D31 is open:** whether the fresh arm gets extra output equal to the handoff arm's extra input |

## Costs (projections; re-price on the day)
| Stage | Expected | Worst | Proposed cap |
|---|---:|---:|---:|
| Evidence (entry rule on 16 designs) | $2.56 | $13.59 | **$6 and 800 calls** |
| Earlier-work stage | not priced | not priced | not priced |
| Stage 0 (calibration only) | $0.94 | $1.32 | $1.65 |
| Stage 1 (8 held-out cases, sized like calibration) | $7.43 | $10.38 | $12.98 |

The study shares the $113 ledger with the site and with Freshness 001 (13 Dec, about $28 worst). This read could not check headroom: the budget view is operator-only.

## The exact approvals the next gate needs (all xz's, in his own words)
1. The evidence plan hash `888435139f87e6566a034144f3d0284cc7b4cc9e43b4309515235fee2ce78968`, at commit `f6fb8f5`.
2. A cap ($6 and 800 calls recommended) and the 2,000-token output cap.
3. **Exception 1:** Grok 4.7 runs with an assumed worst case of 10,000 output tokens per call (no enforced cap exists). The alternative is dropping Grok, which removes the targets of 6 designs.
4. **Exception 2:** Opus 5.5 runs bounded by `max_tokens`. The docs were re-read on 12/02; read them again on the day.
5. Ledger room, or a knowing raise.

D30–D33 do not block the evidence stage, but they must be settled before any successor session runs.

## No-go conditions (stop and rework before anything more is spent)
- **Fewer than 8 of the 16 designs pass the entry rule** (`qualifyCase`: at least 12 clear replies, at least 2 distinct answers, majority at most 80%) on their own evidence.
- The **earlier-work stage cannot be priced within the ledger**, or cannot produce real predecessor work without an author who has seen the outcomes.
- **No grader independent of the recipients and the handoff designer** can be named (D30).
- **Any leak:** a design's text reaches a Claude session, or the freeze's leak scan fires on a real case.
- **The fresh arm cannot be resourced equally** in a way a reviewer would accept (D31). Report efficiency only against a preset tolerance.

Even on a go, the first paid step decides only **how many cases exist**. It says nothing about whether a handoff helps. This relay check is product calibration and never enters #109's estimates.
