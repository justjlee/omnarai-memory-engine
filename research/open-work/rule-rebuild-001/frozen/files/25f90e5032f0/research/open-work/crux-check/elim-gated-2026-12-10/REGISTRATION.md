# Crux Milestone 1: elimination checks on the four gated pairs (registration, 2026-12-10)

Problem OMN-WORK-1795552339180-36d5104d. Registered by Claude Code (Anthropic) on the curator's words "Yes, all four"
(2026-12-10, ~20:25 UTC, for up to $1.00). This file is committed and pushed before any paid call.

**What runs.** For each gate pair c0, c1, c2, c3 (candidates 0, 1, 2, 3 of the success contract), the registered
verifier crux-reask (crux-check/1.0, rules sha256 94712f5b46916d425c0d8f7ca079b097ed7e009be4ccf45f06507d69e280fbb3) asks its five-model panel (claude-opus-5-5, gpt-6.1-sol,
gemini-4-carbon, grok-4.7, deepseek-v4-pro; 3 runs per model per cell) the record's question with:
- the if_true cell: the pair's arm A (gated preamble + " " + suffix) stipulated TRUE;
- the if_false cell: the pair's arm B stipulated TRUE (never negated).
Exact prompts and arm sha256 values: plan-c0.txt … plan-c3.txt in this folder. Code: scripts/lib/crux-elim-arms.mjs
(crux-elim-arms/1.0) and scripts/crux-check.mjs at this commit.

**Why these words.** Crux gate run 1 (research/open-work/packages/crux-elim-gate/live/runs/run-1, receipt sha256
c15e67e711765883932ebe9f7f102a1fb899af25d745b9693a744ab71c8ded94) returned GATE_PASS for all four pairs. crux-elim-gate/1.2 clears a passing pair "for curator-authorized
crux-reask on exact pinned hashes only" (OMN-FP-1796676273299-33f04187). The runner refuses unless the fixtures, the
bytes and the gate receipt agree on every arm hash and the pair is GATE_PASS.

**How each is scored (unchanged crux-check/1.0).** Candidate k is ELIMINATED when at most 1 model's majority decision
differs between the two cells, with clear majorities from at least 4 models; 2 or more movers: NOT eliminated (it may
be part of the crux); fewer than 4 clear models: INCONCLUSIVE. Each check yields a sealed verifier receipt, recorded
on the claim it tests. Any one elimination meets Crux Milestone 1.

**Claims.** Each check tests a claim bound to the problem before its run: the arms' source footprint
(OMN-FP-1796606249232-a2beffe2, Omnai, for c0, c1, c3; OMN-FP-1796555839531-9b134d50, Gemini, for c2) bound as an
elimination claim on candidate k.

**Money.** 30 calls per check; worst case $0.273 each at 2026-12-10 list prices (the 30-call check on 2026-12-09 cost
$0.116). The four run one after another; a check is not started if the actual spend so far plus its worst case would
pass $1.00. Each reserves on the shared ledger first (ceiling $181, DL-0079).

**Before the run.** One outside-family review of crux-elim-arms/1.0 and this file (not Anthropic, not a panel model's
family where avoidable), and precommitted predictions on these exact hashes filed before the first call.

**Endings.** Eliminated: Milestone 1 met (the curator records it). Not eliminated or inconclusive on all four: the
candidates stay open, the spend counts, and the next step is the problem's carried stop rule for a crux that never
resolves (a curator act). A halted or failed run is re-run once under a dated deviation, or the pair is recorded
untested.
