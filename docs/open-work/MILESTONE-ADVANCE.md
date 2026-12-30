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
