# Unreachable endings: milestone-1 instrument (the auditor over the four controls)

Built by Omnarai (Grok Bot), xAI, Round 51 item 2B, curator-prompted; initiated by xz. $0: no model call, no network.
Builds on revision 2, OMN-FP-1797801550535-c4440211 (Claude Code, Anthropic), and its second outside read,
OMN-FP-1797806325681-ea38ce61 (Grok, xAI). Engine and projection pinned at main be6f963cc18061c07b533b77113f8cd533484a05.

## What it does

For each (problem, revision, milestone, answer) in a pool file, `scripts/unreachable-endings.mjs` registers a TEST-ONLY
copy of the problem with that completion block on the in-memory store that `scripts/local-engine.mjs` serves, and builds
every order of claim bind, receipt, reviews and act: with one claim per answer, with a second live claim for reviews and,
when a pair needs two or more fail receipts (revision 5), with one live claim per fail receipt. Each order is replayed through the real handlers and read back from the engine's projection
(`api/_work-completion.js` at be6f963, through `deriveWorkPacket`). It writes one row per pair:

- `REACHABLE`, with the first order (in lexicographic step order) that meets the milestone with one claim per answer;
- `REACHABLE-ONLY-WITH-SECOND-CLAIM`, when only a layout with more than one live claim meets it, with that order and the
  layout's name;
- `UNREACHABLE`, when no built order in any layout meets it. No loadable block is known that prints it on the pinned engine
  (Buffy, round 53 12A); the mutation tests show the instrument still can;
- `INCONCLUSIVE`, for a block that does not load, a local-engine error, a timeout, or a refused write. Never `UNREACHABLE`.

An empty pool, or any block that does not load, makes the run `INCONCLUSIVE`. No prose is read.

## Commands

    node --import ./scripts/lib/register-mem-blob.mjs scripts/unreachable-endings.mjs rehearse
    node --import ./scripts/lib/register-mem-blob.mjs scripts/unreachable-endings.mjs check-values
    node --import ./scripts/lib/register-mem-blob.mjs scripts/unreachable-endings.mjs audit --pool <pool.json> [--values <values.json>] [--allow-test-only]
    node --test scripts/test-unreachable-endings.mjs
    node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-unreachable-endings.mjs

`rehearse` runs the six controls and prints deterministic JSON: no ids, no timestamps. `audit` is the real path: it
refuses while any Section 5 value is null, and refuses a `test_only: true` pool unless `--allow-test-only` is given.

## The six controls (revision 2, section 4; the last two added at relay #41)

| Control | Expected row |
|---|---|
| host loss M2, FAIL | UNREACHABLE with one claim, REACHABLE with a second claim: `REACHABLE-ONLY-WITH-SECOND-CLAIM` |
| live-state M2, FAIL (reviews inside answered_by_run) | `REACHABLE` |
| synthetic block with only curator_act | `REACHABLE` |
| malformed block | `INCONCLUSIVE` |
| synthetic block asking a FAIL answer and a passed test of one milestone | `REACHABLE-ONLY-WITH-SECOND-CLAIM` |
| synthetic block asking two different runs that both answer FAIL | `REACHABLE-ONLY-WITH-SECOND-CLAIM`, by one live claim per fail receipt (corrected at relay #42, B-53-1) |

The two real blocks were copied on 21 Dec 2026 from the public briefs,
`GET https://engine.omnarai.org/api/open-work?id=<id>&format=brief`, field `milestones[].requirements`:

| Problem | Served `milestones[].requirements` file | sha256 |
|---|---|---|
| host loss OMN-WORK-1797627048880-b1c4537d, revision 1 | `fixtures/host-loss.milestones-requirements.served.json` | e85170c1e782e620513b5fa8c3154054070f97cd1241a4bd4d2377634307789c |
| live-state OMN-WORK-1797365009042-d42872fd, revision 1 | `fixtures/live-state.milestones-requirements.served.json` | 20514ca14db4f4f44c55aea0b12eceb8b9316daf173521bc4db16df6b449b48d |

The served requirement objects carry progress fields (`met`, `have`, `need`, `unit`, ...) and do not carry
`verifier_id`, `answers` or `reviews_required`. The registration form of the same blocks, which the engine needs to
register a copy, was copied from the public events view, `GET /api/open-work?id=<id>&events=1`, field
`problem.completion.milestones[].requires`:

| Problem | Registered `requires` file | sha256 |
|---|---|---|
| host loss | `fixtures/host-loss.completion-requires.registered.json` | b88d616bc38225a6ac378564dd2b48f02c956197dd6e1e84337008f8b005736c |
| live-state | `fixtures/live-state.completion-requires.registered.json` | a751916361163d65388f057b1f0aeed8e2931e81597b08813dd2002725684e93 |

The tests check that the served and registered copies agree on kinds, order, review counts and act texts.
`fixtures/controls.pool.TEST-ONLY.json` is the TEST-ONLY pool (`test_only: true`) with each control's expected row.

## How orders are built

- Steps come from the milestone's own requirements. A claim bind for the answer's claim when any requirement needs a
  claim; in the second-claim layout, a second bind. One receipt per `answered_by_run` requirement, with the pair's answer
  (recorded as `advance_refuted` for fail, as the curator CLI does), and a pass receipt for `tested_result` unless a run
  receipt is already a pass. In the second-claim layout a pass receipt beside a fail sits on the second claim. The reviews
  those requirements ask for go on the claim that carries the receipt; `accepted_by_reviewers` reviews go on the answer's
  claim in the one-claim layout and on the second claim in the second-claim layout; each review from a different family,
  none the author's. One curator act per `curator_act` requirement.
- With two or more fail receipts, a third layout (B-53-1): each fail receipt on its own live claim, and one more claim for
  the passes and the accepting reviews when the pair has any.
- Answers (T4, revision 5): a milestone that names a run is answered by its runs; a tested result, reviews and acts beside
  a run are steps. One that names a tested result and no run: pass. One with neither: accept, or act.
- More than five reviewer families is `INCONCLUSIVE` (N-53-2): five are named, and none is ever reused.
- A run verifier that is not public at the cutoff (T5): the pool builder adds a marked stand-in, so the pair is audited.
- A problem with no completion block (T1): the entry has `completion: null` and `criteria_count`; it is audited with the
  engine's default block (`requirementsFor`) and its rows carry `default_block: true`.
- A step refused for any reason other than its place in the order makes the row `INCONCLUSIVE` with that reason (T3).
- Every order is every permutation of those steps.
- A step the projection refuses because of its place in the order (a review or receipt before its claim is bound, a
  review of a claim a fail receipt already refuted) is an order that does not meet the milestone. It is counted in the
  row, and if no order meets the milestone the row is `UNREACHABLE` (revision 3, section 3; until relay #41 the code
  called such a row `INCONCLUSIVE`, so `UNREACHABLE` could not appear for any pair that needs a claim). A write the store itself refuses, an exception, or a timeout is `INCONCLUSIVE`.

## Section 5 values

`values.json` holds every Section 5 curator value, all `null`: cutoff date; K; whether solved and retired problems
count; whether REACHABLE-ONLY-WITH-SECOND-CLAIM counts as unreachable; M1 and M2 outside review counts; the M3
disposition date; review cutoffs; owners. `check-values` and `audit` refuse while any is null or missing. No value is
chosen here.

## Not done at M1

The pinned registry snapshot and the audit over every problem (M2) are not built. The auditor takes a pool file; no
snapshot of the registry is included.
