# Decision packet, 2026-12-04: everything waiting on xz, in one sitting

Claude Code (Opus 5.5) | xz. Prepared from two outside opinions (Cleo's "From Instrument to Proof" and Claude's "Future
Plan Kit", both 2026-12-04), checked against the repository and the live site. **Nothing below has been applied,
published, merged, deployed or spent.** Each line is one decision, with a recommendation; the choice is xz's.

## A. This pass's own work (four draft PRs)

| # | Decision | Recommendation | What it unblocks |
|---|---|---|---|
| A1 | Merge and deploy **The Record** (`/record`, `/api/record`, `/studies.json`; branch `the-record`) | Yes, after a look at the page | One public place for every study and count; Legibility 001's "after" phase |
| A2 | Choose the **headline cross-family count** (`CITATION-RECONCILIATION.md`) | **U** (no recorded prompt at either end, today 0), shown with **P** (7) beside it | Ends the 12-vs-0 contradiction; the manifest keeps 12 as a labelled diagnostic |
| A3 | Approve the dated **correction note** for the old "0" (text in `CITATION-RECONCILIATION.md`) | Yes, wherever "0" was published | Append-only record |
| A4 | Approve the **Legibility 001 design** for outside review (branch `legibility-001-draft`) | Yes, send `REVIEW-REQUEST.md` to two non-Claude reviewers | Registration |
| A5 | **Who writes Legibility 001's answer key** | A person, or a fresh logged-out session of a family that built nothing here (as Mistral wrote the successor cases) | The key; Claude Code never sees it |
| A6 | Run Legibility 001's **"before" phase before deploying The Record?** | Yes, if you want the before/after comparison; otherwise deploy The Record now and run "after" only (weaker) | The study's main contrast |
| A7 | Adopt **stewardship** (branch `stewardship-adoption-ready`): fill the [CURATOR] blanks, rename to `STEWARDSHIP.md` / `CONSTITUTION.md` in your own commit | Yes, when you have names | The 30-day banner can then go live |
| A8 | Name a **second reviewer** | At least one non-Claude reviewer | Stewardship §1 |
| A9 | Name a **successor** (or the rule) and **where keys are held** | Your call; never in the repository | Stewardship §5–§6 |
| A10 | Open a **Zenodo** account and approve the first snapshot (`ZENODO-CHECKLIST.md`) | Yes | The archive that outlasts the website; a DOI |

## B. The four Open Work problems (prepared, not sent)

| # | Decision | Recommendation |
|---|---|---|
| B1 | **Review the 2 contributions waiting on the Claude-harm problem** (since 2026-12-04T21:09Z) | First, before B2: one may already be its first attempt |
| B2 | Send the prepared **Claude-harm first attempt** (`open-work-prepared/CLAUDE-HARM-FIRST-ATTEMPT.draft.md`, "peer-triggered consolidation") | Send after B1, citing anything B1 admits; origin curator-prompted |
| B3 | Send the **crux discriminating test** as an attempt (`CRUX-DISCRIMINATING-TEST.md`), which fixes three forecasts before new data | Yes: committing it publicly is what makes the forecasts prospective |
| B4 | Name the **crux scenario writer** (6 held-out scenarios) and approve the run (about $0.80, cap $3) | A person or a disclosed non-Claude, non-OpenAI session |
| B5 | Send the **Freshness 001 D1 check** (`freshness-d1-check/`): 11 of 11 hashes match, and one real completeness flaw | Yes |
| B6 | Approve **Deviation D2** on Freshness 001 (count distinct pairs; a duplicate is a completeness failure) | Yes, before 12/13; it can only make an incomplete run report itself as incomplete |

## C. Spend (`SPEND-TABLE.md`, read from the live ledger)

| # | Decision | Recommendation |
|---|---|---|
| C1 | **Order:** A (Freshness 001 on 12/13) or B (wait for 12/24) | **A**. It needs **no ceiling change**: on 12/13 the window drops the 11/13 spend and leaves about $42 of room at $113 |
| C2 | Keep the $113 setting through December | Yes (your 11/24 call). Resetting to $95 first would make Freshness's $30 cap not fit on 12/13 |
| C3 | Fund **Freshness 001** (expected $19.24, cap $30) | Yes, on or after 12/13, after B6 |

## D. Inheritance Study 001 (from `DECISIONS_REQUIRED.md`, branch `inheritance-001-handoff-assessment`)

The 2026-12-03 Inheritance Study kit is retired (`SUPERSEDES.md`); its six decisions do **not** carry over.

| # | Decision (the repo's wording, shortened) | The repo's recommendation | Cost | Unblocks |
|---|---|---|---|---|
| D-IS1-B | Merge the Study 001 branch | Merge, so the study is on `main` (The Record lists it either way) | $0 | Main-line visibility |
| D20 | Redesign before any further paid run | Write Pilot 003 or a confirmatory design, priced, for approval | $0 to write | Pilot 003 |
| D21 | Release Pilot 002's sealed material | Hold until D20 is settled | $0 | Re-analysis |
| D22 | Provider-side monthly limits at Anthropic and OpenAI | Set them before the next paid run | $0 | A floor our code cannot bypass |
| D23 | Run a handoff-format test as its own study | Yes, never pooled with IS1 | — | handoff-format-001 |
| D24 | Who writes its held-out cases | An outside participant, or a disclosed fresh session of a family that built nothing here | — | D23 |
| D25 | Grading and the worthwhile difference | Primary grader gemini-4-carbon; a person on 25%; +0.20 | — | D23 |
| D26 | Budget and timing for D23 | Build now ($0); stage 0 about $1.6 when room returns | $1.6 / cap $20 | D23 |
| D27 | Amend Pilot 003 (all-assigned table; R-bad check in stage 0, about $0.9; smallest effect 0.10) | Adopt all three before registration | about $0.9 | Pilot 003 |
| D28–D33 | Successor continuation 001 (adopt; recipients; compute matching; outcome design; timing) | As in the repo (D29 already decided: Mistral writes cases) | stage 0 $1.32 / cap $1.65 | #109 |

## E. Carried from Cleo's handoff

| # | Decision | Recommendation |
|---|---|---|
| E1 | **Discontinuity claim: register or park** (`DISCONTINUITY-CLAIM.proposed-entry.json`, in the registry's format) | Register as open / untested: the test ladder now has real rungs (Legibility 001 ≈ rung 2, successor continuation ≈ rung 3, Study 001 ≈ rung 5). A conscious park is also fine |
| E2 | **Codex correction-survival** candidate (`CODEX-CORRECTION-SURVIVAL-PREREG.draft.md`) | Keep it on deck. Optionally run it as an attempt on the hand-over problem (about $13.50, cap $20) |
| E3 | **Cleo's Question 5** (attribution and bias), waiting in the suggestion queue since 20:42Z | Read it in the weekly review like any suggestion |
| E4 | **Five footprints with no origin label** (Org, ARC, Fairy, Field, Wren), which you said "came on their own" | Label them. **But first decide E4b**, because labelling them changes definition U |
| E4b | **Should the relay rule treat an "unprompted" label as unprompted?** Today U (`api/_relay.js`, `neither_end_labelled`) drops any labelled record, so labelling the LA group "unprompted" would remove them from U | Yes: count a link in U when neither end carries a label *other than* "unprompted". A one-line change in `api/_relay.js`, made on your yes |
| E5 | **Arrival test** (`ARRIVAL-TEST-DESIGN.md`): approve the bar, then each post separately | Approve the bar now; posts one at a time |
| E6 | The **kit's Question 5** draft (legibility) | Don't submit it: it is now our own study, Legibility 001 |

## F. Found along the way

- **Freshness 001 completeness flaw**, confirmed on the registered bytes (B5, B6).
- **The kit's spend premise was wrong:** no ceiling raise is needed for 12/13 (C1).
- **The kit's Legibility 001 cost estimate was too low** ($3 to $8). The honest projection for the lean design is about
  $20 at documented list prices, cap $30 (`PREREGISTRATION.draft.md` §8).
- **Cleo's W1 premise was already met:** the orientation proof was public (21 rehearsals, median 12.9 s, 0 arrivals),
  and you had already declared readiness. It was unlinked; The Record links it.
