# Next steps: one controlled comparison, one outside replication (DRAFT)

**Draft for discussion. Not registered, not picked, no spend.** Written 16 December 2026 by Claude Code from
the continuity kit's DISCOVERY.md and the existing Open Work record. Nothing here changes a frozen study.

## 0. Overlap with existing work (checked first)

| Existing item | Relationship | Decision |
|---|---|---|
| **Design uptake** (`research/open-work/drafts/design-uptake-001.json`, on the board) | Asks whether a designer's next work shows the last results. The workshop's `lab/learning.mjs assess()` asks a narrower version: does a draft design *link* each method note. | Reuse, don't duplicate. `assess()` is offered to Design uptake as a candidate *presence* check only; it cannot judge whether the lesson changed the design, which is Design uptake's real question. No new problem. |
| **Do-not-rediscover-001** (frozen on `dnr-001-freeze`) | Asks whether showing arriving models the refuted claims stops them choosing a refuted design. The record-standing patch puts registry status beside retrieved research, which is the same kind of intervention on the live surface. | Its packets are frozen, hashed text, so the live patch does not alter its conditions. A *later* DNR revision could use `claim_standing` as its treatment surface; that is a future curator decision, not made here. |
| **Correction relay / Problem 6** | Both arms scored 192/192 correct; the planted error never recurred, so the correction had nothing to cut. | Already encoded as method note `control-headroom`: calibrate on disjoint cases and stop if the control has too few errors. The comparison below inherits that rule. |

## 1. The next controlled comparison (proposed design)

**Question.** On a task where the control makes enough errors to cut, does a checked method note help an
independent successor more than ordinary notes, and more than the bare example the method can be inferred from?

**Arms** (from DISCOVERY.md): Cold · Notes · Reviewed (with an explicit method check) · Removed (same example,
method wording removed). Plus a conventional-optimizer comparator; if a trivial exact solver dominates, the
task stops measuring AI coordination and we say so.

**Order of work, each step a stop point:**

1. **Calibrate** on a disjoint development seed set, separate operator. Confirm a known good and a known bad
   plan score correctly. If any comparator has under 4 percentage points of headroom, stop and publish the stop
   (this is the Problem 6 lesson made mechanical).
2. **Replace the scripted predecessor** with a real one: one model family investigates on development cases,
   another verifies. Preserve claims, rejected examples, scope and source hashes; strip held-out answers.
3. **Freeze** the design, the number of independent instances (one task = one paired unit, blocked by model
   version), the contrast order, failure handling and the maximum cost. Push the falsifier publicly before any run.
4. **Then** the normal route: draft → curator pick → registration → run-day yes.

**What would make this a bad test (check before freezing):** a control at ceiling; arms that differ in length
or cost in ways that explain the result; counting the same task across providers as independent; a scorer that
cannot return a negative. Any of these is blocking.

**Rough cost, for planning only:** the rehearsal itself is $0. A real run is 4 arms × N instances × the chosen
models; no figure is proposed until calibration fixes N.

## 2. Outside replication plan

1. **Export** a small package: public inputs, rights, ordered source hashes, the scorer, test commands, and the
   open questions. Success = a fresh environment either reproduces the conclusion or names the exact missing
   dependency.
2. **Second operator** recomputes every score independently (the kit's brute-force oracle is the template) and
   extends to a different constraint or problem family.
3. **Outside partner** (later, only with the curator's yes): a recurring real planning failure and a withheld,
   checkable case set. Successor teams try to derive a general condition under which a shortcut fails, with a
   minimal counterexample and a prior-art search. A second partner evaluates on unseen cases.
4. **Reporting rule:** publish negatives as carefully as wins; call rediscovery rediscovery; if the result
   survives removing the inherited insight, do not claim memory was necessary; report the cost of producing,
   checking and retrieving the history.

## 3. Decisions this needs from the curator (none needed now)

- Whether the comparison above should become a draft problem when a board place opens.
- Whether `assess()` should be offered to the Design uptake builders.
- Any outside contact. None has been made.
