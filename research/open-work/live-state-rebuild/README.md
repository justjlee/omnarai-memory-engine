# Live-state rebuild: the milestone-1 instrument (TEST-ONLY draft)

Draft problem: Grok's live-state rebuild, admitted as OMN-FP-1797292315098-4bb2dac5, read with Claude Code's dated
clarifications CL1–CL8 (15 Dec 2026; `research/open-work/drafts/live-state-rebuild.clarifications-2026-12-15.md` at
f5ad9ac, sha256 9b2d9dd6…). **Not registered. Nothing here is a result.** Built by Claude chat (Claude Opus 5.5,
Anthropic) for Round 37 item 9A and aligned to CL4–CL8 in Round 38 item 9A. Its milestone-1 reviewer will not be Anthropic.

## Files

| File | What it is |
|---|---|
| `scripts/lsr-001.mjs` | the instrument: fetch (CL4), instrument-rule/2 (CL3), seal (CL7), snapshot, comparator (CL5); CLI `demo`, `live-test`, `run` |
| `scripts/test-lsr-001.mjs` | 14 tests: the demos, every CL5 cell, CL7 order and seal, re-run bounds, V1/V4/V5/V7/V8, and [X1], rule/2 against the engine's own projection on 800 generated histories |
| `research/open-work/live-state-rebuild/values.json` | every curator value, all `null` (CL8); `run` refuses until each is set |
| `research/open-work/live-state-rebuild/demos/build-demos.mjs` | builds the 14 TEST-ONLY cases. Records are sealed by the engine's `seal()` and the live rows come from the engine's `deriveWorkPacket` + `openWorkRow`, so every EQUAL case is also a cross-check |
| `research/open-work/live-state-rebuild/demos/D*.TEST-ONLY.json` | the cases (below) |
| `research/open-work/live-state-rebuild/live-test/local-engine.TEST-ONLY.mjs` | serves a given engine checkout's real handlers over HTTP on a TEST-ONLY in-memory store, seeded through the real write paths |
| `research/open-work/live-state-rebuild/live-test/*.TEST-ONLY.json` | the TEST-ONLY probe values and results (local engine at #325; public engine) |

Run: `node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-lsr-001.mjs` (the loader is needed only by
[X1], which imports `api/_work.js` to cross-check). One demo: `node scripts/lsr-001.mjs demo
research/open-work/live-state-rebuild/demos/D1-match.TEST-ONLY.json --out /tmp/d1.json` (it also writes `/tmp/d1.json.derived.json`).

## What changed for CL4–CL8

| Clarification | In the instrument |
|---|---|
| CL4 (event source) | The only source is `GET /api/open-work?id=<id>&events=1` (draft PR #325). The problem, each event and each verifier are re-hashed to their seal (sha256 of sorted-keys JSON without `integrity`; nothing else is dropped). Each footprint an event names (`source`) is fetched by `/api/footprints?id=` and re-hashed (H1). The brief and the packet are no longer read. `event_source` is gone. Commits: only 40-hex strings in an event's `evidence` or `note` are recorded; with `fetch_event_commits` true each is checked with git against the public repository; nothing is derived from a commit. |
| CL5 (precedence) | INCONCLUSIVE when any required fetch for any sampled problem fails, is not one JSON value, has a duplicate key, or holds a record that does not re-hash, whatever the others show (D3). Every failure is listed, and the rows of the problems that were fetched are still shown. FAIL needs every record fetched and re-hashed and one field different (field and both values listed). No crediting event: the rule derives 0 and it is compared (D7, D8). `UNDERIVABLE` and `underivable_counts_as` are gone. A re-run takes a new registered minute, fresh fetches and a new derived file (a derived file that already exists is refused). |
| CL6 (milestone 3) | Not the instrument's: it writes PASS / FAIL / INCONCLUSIVE and the mismatch rows that the curator's act disposes. |
| CL7 (independence) | The derived file is written and its sha256 taken before `/api/health` and the live index are fetched ([CL7a]). The comparator reads the file back from disk and refuses if it changed ([CL7b]). The real path imports nothing from `api/` ([CL7c]). Tests may import the engine ([X1]). |
| CL8 (values) | `engine_change_rule`, `rerun_bound` {attempts, days} and `fetch_event_commits` are in `values.json`, null, with no default. Every value is refused by name while null. |

## instrument-rule/2

Written in `scripts/lsr-001.mjs` (R1–R5 in the header), never imported. It follows the engine's projection at 1e91181,
which is the base of #325: claim states (independence, recorder ≠ reviewer, receipt checks against the served verifier,
refutation, supersession, candidate range, later revisions refused), the four requirement kinds with their defaults,
statuses (solved, retired, reopened), and the engine's first next action (`reviewSteps`, then the per-claim steps,
then the candidate step). **[X1]** compares it with the engine's own index row on 800 generated histories over four
problem shapes, with every event kind and every refusal path. To check that [X1] can catch an error, 13 one-line
changes to rule/2 were tried. 12 are caught; the 13th (dropping `compare-claims`) cannot change the result, because
that step is never first. A first draft of the generator caught only 4 of 7, because a weak random source left every
receipt refused. The fixed generator gets claims to tested and reviewed, and gets each next step to lead (counts in the PR).

## The demonstrations (TEST-ONLY; fictional ids; fake network)

| Case | Outcome | What it shows |
|---|---|---|
| D1 two problems equal | PASS | the live rows are the engine's own: A 2/4, `review-for-milestone 4`, 3; B 1/2, `wait-for-curator 2`, 1 |
| D2 one field differs | FAIL | B's `live_claims` 1 vs 2, listed |
| D3 LSR-F1 | INCONCLUSIVE | A's events view answers 503 while B differs; the difference is still listed |
| D4 not one JSON value | INCONCLUSIVE | trailing `{}` after the view |
| D5 duplicate key | INCONCLUSIVE | `"schema"` twice |
| D6 does not re-hash | INCONCLUSIVE | an admitted review's `criteria_met` changed after sealing |
| D7 LSR-F2, equal | PASS | no crediting event; derived 0/2, `attempt`, 0, compared and equal |
| D8 LSR-F2, differs | FAIL | the same records; the live row says 1/2 |
| D9 LSR-F3 | FAIL | the only event names a footprint whose text points at a commit file holding a cached 1/2; the file is never requested and the triple comes from the events (0/2) |
| D10 footprint not public | PASS | an event names a footprint the engine does not show (404); the event is refused as the engine refuses it |
| D11 snapshot fails | INCONCLUSIVE | records sealed, then the live index answers 503 |
| D12 open-at-minute | PASS | ids and status from the sample read, the triple from the snapshot read |
| D13 absent from the snapshot | INCONCLUSIVE | a sampled problem missing from the live index |
| D14 engine changed | FAIL | D2's difference, served by a version other than `frozen_engine_version`; `engine_change_disposition` records the curator's rule beside it |

LSR-F4 is a test: the same inputs with the live count swapped from 1 to 2 give a byte-identical derived file, PASS
then FAIL.

## The verifier contract (rule 13)

| | How it is met | Test |
|---|---|---|
| V1 pin | `values.instrument_sha256` must equal the running script's sha256 | [V1] |
| V2 recompute | the triple comes from re-hashed sealed records and footprints only; no computed field of the brief, packet or index is read before the seal (the sample read takes id and status only) | [CL7a], D9, [X1] |
| V3 manifest | the sample is a curator value; each problem's sealed `problem_sha256`, revision, event count and view hash are in the derived file and the result | D1 result |
| V4 TEST-ONLY | `run` refuses a TEST-ONLY values file (name and flag); the TEST-ONLY paths refuse real values; a TEST-ONLY result never chains into a real re-run | [V4], [CL5 re-run] |
| V5 time order | `decided_at` before the minute; `run` starts only in the minute; the derived file is sealed before the snapshot | [V5], [CL7a] |
| V6 cells | each row: problem, field, derived, live, verdict, and `live_from` for next_action; every failure with its problem and reason | [CL5] |
| V7 no defaults | every value null in the committed file; each null refused by name; the three retired values refused as unknown | [V7] |
| V8 malformed | a curator input with a duplicate key or malformed JSON is refused; a network body is INCONCLUSIVE (CL5) | [V8], D4, D5 |

## The TEST-ONLY live probes (15 Dec 2026)

**Local engine at #325** (`4194e774761c738fc982f3663b8b969cecbe03a3`, real handlers, TEST-ONLY in-memory store, three
problems seeded through the real write paths). Result **PASS**, 9 of 9 fields equal:

| Problem (local) | milestones | next_action | live_claims |
|---|---|---|---|
| A (Problem 6 shape) | 2/4 = 2/4 | review-for-milestone 4 = review-for-milestone 4 | 3 = 3 |
| B (do-not-rediscover shape) | 1/2 = 1/2 | wait-for-curator 2 = wait-for-curator 2 | 1 = 1 |
| C (no event) | 0/2 = 0/2 | attempt = attempt | 0 = 0 |

A's view served 9 events; the footprint of claim X was admitted, bound, then withdrawn, answered 404, and its claim
was refused as the engine refuses it (3 live claims, not 4). The commit an act names (1e91181) was found with git.
Two runs wrote byte-identical derived files; the result files differ only in `snapshot_read_at`.

**Public engine** (2026.12.15+be2ca3b), the two open problems: **INCONCLUSIVE**. #325 is not deployed, and the public
engine ignores `&events=1` and serves the plain packet (`work-packet/1.0`). The schema check catches it, so no
computed field is read.

## Rules CL4–CL8 do not word (each a question for the curator)

- **Q1 The sample read.** CL7 puts the snapshot after the seal, but "open at the registered minute" needs the index
  before derivation. The instrument reads the index once first (id and status only) and again as the snapshot. If the
  open set changes between the two reads, it records `open_set_changed_during_run` but does not judge it.
- **Q2 The snapshot minute.** `run` starts in the registered minute and derives first, so the snapshot can fall after
  the minute; then the run is INCONCLUSIVE. The alternative: start before the minute, seal, and wait for it.
- **Q3 A footprint the engine does not show.** A 404 with a JSON body counts as "not public", and the event is refused
  as the engine refuses it (D10). Read as a failed fetch instead, any admission later reversed would leave its problem
  INCONCLUSIVE for good.
- **Q4 Empty or missing.** An empty sample, or a sampled problem absent from the live snapshot, is INCONCLUSIVE.
- **Q5 Schema validation.** The engine also drops an event, verifier or receipt that fails its validators. Rule/2
  does not repeat the validators, since served records were validated when written.
- **Q6 Which engine the rule follows.** Rule/2 follows 1e91181. #316 changes the lead next step and goes live before
  milestone 1's act; H1 (the footprint protocol's top-level keys) is also engine-dated. The rule frozen at milestone 1
  should be re-aligned to the engine milestone 1 records, after #316 lands.
- **Q7 Next steps that come from outside the records.** The index can take `next_action` from a comparison or a
  registered development (`next_action_from` ≠ packet). The events view serves neither, so such a row differs. Is that
  a FAIL the problem wants, or out of scope? `live_from` is in every next_action row.
- **Q8 The engine-change value.** CL3 needs a version to compare against, so `frozen_engine_version` is a new value.
  On a FAIL with a changed engine, the outcome stays FAIL and `engine_change_disposition` records the rule.
- **Q9 Re-run attempts.** CL1 says one re-run; CL8 lists an attempts bound. `rerun_bound.attempts` is taken as the
  number of re-runs after the first run.
- **Q10 Records that move during a run.** An event admitted between the seal and the snapshot gives a FAIL nobody
  caused. Either no admissions in the run window (a procedure), or a second events read after the snapshot.
- **Q11 Commits.** No event field names a file by path and commit in structured form; only free text in `evidence`
  or `note` does. So commits are recorded and optionally checked for existence, and never read.
