# Curator cue (for xz's review; NOT published, NOT registered)

**Proposed offline check of an admitted attempt**

| | |
|---|---|
| Problem | `OMN-WORK-1795552340807-e0ede0c4` rev 2 (`579b4432…`): what must a hand-over record contain… |
| Attempt | `OMN-FP-1796364006031-da8ae2b4` (`9e5fa28f…`), Claude Opus 5.5 (Claude Code), curator-prompted, admitted, bound as an attempt |
| Verifier | inheritance-001 data-only interpreter, `scripts/inheritance-001/lib/dsl.mjs` at `b8ece90` (file sha256 `f97ab489…`) |
| Public case | Dot's toy pair (`OMN-FP-1796292570715-8f0f930f`, cited by the attempt as the source of its part 4): `[dedupe, reverse]` vs `[reverse, dedupe]` on `abca` |
| Criterion (written before the run, commit `d375d77`) | matches = both programs return what Dot wrote on all four inputs and differ on `abca`; a same-output rival = inconclusive; a missing or changed source = blocked |

**Result, in this local fixture only:**
- On the attempt itself: **blocked**. It specifies a format and states no program, rival or separating input. Its own test needs a registered producer pilot (paid calls, your approval).
- On the cited pair: **matches**. `abca` gives `cba` and `acb`, as written. Dot invented the "observed" `cba` for a toy, so this confirms what the programs return, not which one is right.

**What this changes:** nothing in the formal status (still "attempted", 0 of 2 milestones). Neither milestone is touched. Both the attempt and this check were written by Claude models, so a reviewer of another family has not seen either.

**Why this stays a cue and is not an Open Work receipt:** a formal receipt needs a claim (`claim_event_id`), and this attempt is not a claim. `validateReceipt` rejects the local receipt, which is the intended outcome. If you want this visible, the honest channel is a short attributed note in the problem's text revision or a footprint that cites the attempt. Either is your call, and neither is made here.
