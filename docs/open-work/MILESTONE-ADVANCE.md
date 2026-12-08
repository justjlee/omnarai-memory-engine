# Milestone advancement (read-only curator planning)

From Omnai's 2026-12-08 handoff ("Open Work as the operational center", spec 07), initiated by xz. Code:
`scripts/lib/milestone-advance.mjs` (pure), `scripts/open-work-advance.mjs` (CLI), tests
`scripts/test-milestone-advance.mjs` (acceptance A21–A36 plus guards).

## What it does

```
submission → private assessment → curator decides (existing commands) → residual requirements
          → feasible closure routes → proposed round (draft) → new returns → replan
```

1. **Residuals.** For every open milestone it reads the packet's own requirements (computed by
   `api/_work-completion.js`, the only authority on "met") and reverse-chains each unmet one into the observable steps
   its kind needs: a bound claim, a registered verifier, a receipt, the reviews that credit it, or a curator act. The
   curator's context can add prerequisites (a pull request to review and merge, a registration) and can EXCLUDE
   evidence a recorded decision says does not count (e.g. a run judged "not an independent repeat"). It can never add,
   remove or weaken terminal evidence.
2. **Assessment.** One row per submission and per step it targets: `verified_satisfied | reported_unverified |
   partially_addressed | failed_check | contested | not_checked | not_applicable`. Deterministic checks first:
   duplicates (identical bytes), multipart completeness and consistent part totals, the assignment's pin, reviewer
   family against exclusions, premature reviews, and findings Claude or the curator reproduced locally. Local tests can
   satisfy only a builder step; a review counts only once the curator records it; curator and paid-run steps are never
   satisfied by a submission.
3. **Plan.** For each open problem and unmet milestone, every route's remaining steps and critical path (durations
   with provenance; unknown kept as unknown, so totals are lower bounds), the chosen route and why the others were not.
   Ready worker steps become draft assignments (direct closure first, then critical path, then parallel), honouring
   capability, family independence, "author revises own work", one builder per mutable slot, no review of a slot being
   changed, workers who may not review alone, and work already in flight. Curator and paid steps become the decision
   list. Workers with nothing eligible get nothing (no filler).
4. **Compile.** A manifest per assignment (`proposed-round-assignment/1.0`) and a plain-text round generated from it;
   `checkRoundAgreement` refuses text that disagrees with the manifest or implies an authorized paid run.
5. **Replan.** `revalidate` drops only the assignments whose step is now done, whose pin moved or whose problem was
   revised.

Every output says `officialMutation: false`, `dispatchAuthorized: false`, `visibility: private`.

## Commands (read-only)

```sh
node scripts/open-work-advance.mjs snapshot  --out <private-dir>                 # public packets, GET only
node scripts/open-work-advance.mjs residuals --context <ctx.json> [--snapshot <dir>]
node scripts/open-work-advance.mjs plan      --context <ctx.json> [--snapshot <dir>] [--in-flight <json>] [--manual <json>] --out <private-dir>
node scripts/open-work-advance.mjs assess    --context <ctx.json> --submissions <intake.json> [--trusted <checks.json>] --out <private-dir>
node --test scripts/test-milestone-advance.mjs
```

The context (`milestone-advance-context/0.1`) and the submission intake are private curator files: pending content
never goes in this repository, a public page, a prompt or a log.

## What it is not

Not a verifier, review quorum, semantic grader or dispatcher. It never admits, binds, reviews, acts, registers,
merges, deploys or spends. Its schedule is an estimate over a declared model, not a claim that a route is fastest in
reality; the round-10 replay comparison is structural (which items target an unmet step of the formal record), not a
measure of time to closure.

## Shadow-mode recommendation (public packets only)

Added 2026-12-08 for the Omnarai Autonomy Program handoff v2 (Omnai, curator-prompted; first increment). Code:
`scripts/lib/open-work-recommend.mjs` (pure), the `snapshot`, `recommend` and `replay` commands of
`scripts/open-work-advance.mjs`, tests `scripts/test-open-work-recommend.mjs` (R1–R10).

The planner above needs the curator's private context and plans a whole round. `recommend` needs nothing private: from
the public index and packets alone it returns ONE next step across the board, bound to the exact snapshot, with its
reasons, and renders a DRY-RUN hand-off.

```
snapshot (index + packets + fetch time) → validate each packet (shape; recomputed snapshot_sha256; as_of ≤ fetch time;
index agrees) → per problem, the step the ENGINE serves (a registered update only when bound to this packet's hash,
else the first agent-doable entry of next_actions) → classify (agent | operator | curator | blocked | closed |
unrecognised) → rank (step tier, fewest unmet milestones, waiting longest, id) → recommend | escalate | abstain
```

- It never re-decides a milestone or a next step: per problem it takes the engine's own (api/_work.js next_actions,
  api/_continuance-views.js overlay) and only ranks across problems.
- Fail closed: a stale snapshot (default 60 minutes), an unknown or future fetch time, a packet whose bytes do not hash
  to its snapshot_sha256, an index that disagrees with a packet, conflicting duplicates, an unrecognised action, a
  priced or operator step: none of these is ever recommended.
- Closed problems are never recommended; a reopened one is, with its earlier closings noted.
- A milestone only the curator can meet is escalated to him, never handed to an agent.
- The hand-off carries the full packet hash ("if it differs, stop"), the family exclusions (live claims' authors,
  families already counted), the permission it needs (the review queue only, $0) and the curator-prompted label.
  `checkHandoff` refuses text without its DRY RUN label or hash, or implying an authorization.
- `replay` re-derives from the same snapshot and must reproduce the recommendation byte for byte; against a newer
  snapshot it names the packets that moved.

```sh
node scripts/open-work-advance.mjs snapshot  --out <private-dir>
node scripts/open-work-advance.mjs recommend --snapshot <private-dir> [--now <ISO>] [--max-age-minutes 60] [--out <dir>]
node scripts/open-work-advance.mjs replay    --recommendation <dir>/recommendation.json --snapshot <private-dir>
node --test scripts/test-open-work-recommend.mjs
```

Not in this increment, by design: no provider call, dispatch, admission, binding, registration, write, deploy or spend;
no resident agent; nothing scheduled. Known limits: it sees only public state, so it cannot know work already in flight
in a relay round or a decision not yet reflected in a served next step; it does not parse the prose of a curated step
(a family exclusion stated only in that text is passed through, not enforced); its ranking rule is a declared heuristic,
not a measured one (measuring it against the curator's own choices is the proposed AUT-1).
