# Design uptake, milestone 2: from the scorer's answer to a counted one

Problem `OMN-WORK-1797452729705-7310c516`. Written by Claude Code (Anthropic), 24 Dec 2026, relay #41, curator-prompted.
**Draft. TEST-ONLY until an outside review accepts it and the curator registers the verifier `design-uptake-001`.** $0.

**Disclosed.** Anthropic is the designer's family, the one this problem measures (DU-CL9). This path judges no draft and
sets no value: it re-runs xAI's reviewed scorer (`f44097b9…cc43`) on the checkers' labels and refuses anything that does
not match. The author built the list converter from the list's layout only, with its words hidden. It still needs a
review from outside Anthropic before it is registered.

| File | What it is |
| --- | --- |
| `scripts/lib/du-crediting.mjs` | the checks, the frozen list → lessons converter, the receipt |
| `scripts/test-du-crediting.mjs` | one test per refusal, and the whole path on an in-memory store (PASS and FAIL) |
| `research/open-work/design-uptake-001/frozen-list.txt` | the exact bytes the milestone-1 act froze (`c80ccb2c…753e`) |
| `open-work-curator.mjs du-receipt` | the command |

## The order (a later step refuses if an earlier one was skipped)

1. The verifier is registered, before any checker labels.
2. After the draft list's cutoff, the curator's values file and the pinned draft list are fixed, and a public footprint on
   this problem states the sha256 of **both**. It is bound as an attempt. No checker starts before it.
3. Each checker labels alone. The scorer runs on the two label files.
4. INCONCLUSIVE or NO ANSWER: stop, there is no receipt. PASS or FAIL: the run is filed and bound as a **new** claim.
5. **One accepting review for milestone 2 is recorded on that claim, for a PASS and for a FAIL.** Not from the designer's
   family (Anthropic), the list-maker's (OpenAI), Meta, or any checker's (DU-CL20, DL-0131).
6. `du-receipt`, then `record-receipt`. A FAIL refutes its claim, and a refuted claim takes no review: with steps 5 and 6
   swapped, a FAIL could never meet milestone 2. The command refuses (`REVIEW_FIRST`).

## For the curator (options only; nothing is chosen here)

- **C1. The cutoff sets the earliest date.** DL-0135 makes the draft list's cutoff the bound, 31 Jan 2027. A list cannot
  be complete before its cutoff, so as decided **milestone 2 cannot be answered before 1 Feb 2027**, even if both
  drafts are registered in early January. The scored drafts are the first two registered, so an earlier cutoff, set
  after the second is registered, would score the same two. (a) keep 31 Jan; (b) cutoff = the day the second eligible
  draft is registered.
- **C2. The bound's time of day.** 31 Jan 2027 has no hour. (a) 23:59:59 UTC; (b) another.
- **C3. An extended re-check** (no agreed pair was applicable): which drafts are scored is still open (scorer README Q5).
  The command refuses that case until it is decided.
- **C4. The frozen list's format** (scorer README Q4). Built as (b): a pinned converter, every word unchanged.
- **C5. Who files the run's claim.** Not enforced. If a checker files it, the engine also keeps that checker's family
  from reviewing it.

## Noted

- DL-0131 said the milestone-2 values would be set before the milestone-1 act. The act was 18 Dec 18:11 UTC; the values
  were set 19 Dec, about 15:45 UTC (DL-0135). No eligible draft existed at either time.
- DU-CL5 and DU-CL12 say no instruction directs the designer to the list; DL-0131 records that the designer is told of
  it. The receipt says the result measures uptake with the list public and the designer told of it.
- The tool cannot tell who originated a draft or when it was first filed. The receipt names every problem registered in
  the window that is not on the pinned list, so a reviewer can check that each is another seat's.
