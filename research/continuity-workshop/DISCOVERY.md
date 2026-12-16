# A first external problem

**Status — draft for discussion. No registration, approval, spend or empirical result.** Nothing here modifies an existing design or its decision rule.

## Research question

When earlier researchers find a flaw in a planning method, does a short, checked explanation help independent successors reach more people with the same number of library outreach stops?

This is a useful test bed because a concrete proposal can be checked without asking a language model to judge its own work. Real library routes would also require travel times, equity and accessibility constraints, privacy review and an appropriate partner. This first exercise represents none of those needs. All residents and stops here are synthetic.

## The example that makes the question concrete

A group may be reachable from more than one stop. A stop's apparent popularity can therefore be misleading. In the included practice instance, the greedy choice J, H, F, I covers 76 people. Substituting D for J covers 79. Those sets, their underlying group table and the integer weights are in examples/simulated-report.json. The explanation can be checked independently. The next planner sees a different instance.

A single swap can help on this instance. It need not help on any other. The implementation never asserts optimality on the strength of that swap.

## Run a rehearsal

```sh
node lab/run.mjs demo
node lab/run.mjs pack /tmp/omnarai-coverage-rehearsal trial-seed-01 8
```

Use a fresh, nonexistent destination. The second command creates an operator-only plan, an opaque job file per call, and prints a digest. Save the digest separately. The seed, manifest, allocation table, scorer, other jobs and simulated report stay with the operator. Job IDs are for routing. They do not ensure confidentiality. A worker sees one job in a fresh context. The single permitted reply is an array of four unique IDs such as ["A","C","F","K"]. Never evaluate submitted code.

An operator or mock adapter creates a JSON array of rows. For an ordinary successful row use the corresponding job's opaque id, end equal to ok, tokens equal to the actual output count and answer equal to the parsed array. Refusals have a different end, missing work is left missing. Preserve raw replies privately according to the approved study rules. Do not infer tokens from character counts. The demo uses fabricated counts.

```sh
node lab/run.mjs score /tmp/omnarai-coverage-rehearsal/operator.json "$PIN" replies.json
```

The digest covers parsed JSON serialized by JSON.stringify in generator key order. The scorer regenerates the plan from the seed. Unknown and duplicate jobs or changed assignments abort. Missing, refused, malformed and over-budget answers invalidate comparisons. A separate check enumerates all 495 four-stop subsets of each 12-stop example using a bit mask. The main oracle uses recursion. Scores are coverage divided by the maximum reachable coverage for the same instance. No outside service is contacted.

## Design to preregister after calibration

| Arm | Material supplied | Question answered |
|---|---|---|
| Cold | Target and an independent review instruction | Does any inheritance improve on starting fresh? |
| Notes | Target plus earlier raw work and the contributor's observation | Does a checked handoff improve on ordinary notes? |
| Reviewed | Target, prior case, scope limit and a precise swap check | Can the successor use a bounded method? |
| Removed | Same prior case and outcome, with the explicit method removed | Does stating the method help beyond the example it can be inferred from? |

The fourth arm removes wording. It cannot erase an inference a capable model can make. The cold prompt is shorter. The synthetic notes differ in several respects. Those differences prevent stronger causal claims. Count total input, output, tools and authoring work, including earlier labor. Preserve the raw-note baseline. For a genuine run, prepare matched-length controls and match resource ceilings across arms or add an equal-total-cost cold comparator. Maintain an additional comparison with a conventional optimizer. If tools are allowed and a trivial exact solver dominates, use the solver. Stop claiming this task measures the value of AI coordination.

1. **Calibrate on disjoint cases.** Use a separate development seed set and a separate operator. First confirm a known feasible plan and a deliberately bad plan are scored correctly. Measure each baseline's average gap to optimum. If any comparator has less than four percentage points of headroom, stop this design before confirmation. Publish the stop and change the task in a new version. Never choose the main instances for low baseline scores.
2. **Freeze the design.** A statistician or independent reviewer should assess power under observed tie rates, difficulty, model-family clustering and the chosen margin. Select the number of genuinely independent instances before scoring. One task is one paired unit. Block by model version. Do not count the same task repeated across providers as independent observations. Precommit a primary family or a single paired task aggregate. Keep exploratory strata descriptive.
3. **Obtain actual predecessors.** Replace the scripted history with a bounded development investigation by one family and a verification by another. Preserve claims, rejected examples, scope and source hashes. Remove private reasoning and all held-out answers. Freeze the editing procedure. Generate tests and held-out data independently of the author. A human reviewer checks that the removed arm omits only the intended method. The shipped code is intentionally the synthetic rehearsal, so implement this as a separately reviewed version.
4. **Register before running.** Publish the actual design, hash commitments, contrast order, handling of failures, stopping rule, model and prompt pins, scorer, maximum cost, token and tool caps, and independent review. Keep held-out cases and secrets out of public prompts. Use existing pricing, reservations, run-day authority, logging, and halt guards. This ZIP authorizes zero provider calls.
5. **Blind execution.** Keep workers isolated from each other. Randomize job order from a previously committed seed and use a separate assessor. Record exact tasks, messages, model versions, UTC times, token accounting, files and assignment hashes. Stop on changed inputs or budget uncertainty. No replacement of bad answers.
6. **Decide and release.** For the rehearsal require at least 0.02 mean normalized improvement against each comparator plus a one-sided paired sign-test tail at most 0.05/3 each. The exact tail uses wins among discordant pairs and tests direction. It does not prove a two-point population effect. Report wins, losses, ties, average effects and uncertainty. The included program flags a cold ceiling under 0.02. The stronger pre-run pilot condition is a separate requirement for a future study. Any revision to these rules requires a new precommitment.
7. **Replicate.** A second operator independently recomputes scores and extends the result to a different constraint or problem family. Report the costs of producing, checking and retrieving the history. A successful pilot would support a narrow transfer claim. Novelty and institutional dependence require further evidence.

## The next achievement

Ask an outside partner for a recurring planning failure and a withheld, checkable set of cases. Invite separate successor teams to derive a **general condition under which a proposed shortcut fails**. Require a minimal counterexample, a proof or bounded exhaustive verification, a practical remedy, and a search for known prior art. A second partner evaluates the remedy on previously unseen cases. Compare against the best practical baseline with the same total resources.

Publish negative evidence as carefully as a win. If the discovered condition was already known, call it rediscovery. If the outcome survives removing the inherited insight, withhold the claim that institutional memory was necessary. If ordinary software solves the problem better, publish that software and the limits of the AI workflow.
