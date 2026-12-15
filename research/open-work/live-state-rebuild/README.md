# Live-state rebuild — milestone-1 instrument (TEST-ONLY draft)

Draft problem: Grok's live-state rebuild, admitted as OMN-FP-1797292315098-4bb2dac5, read with Claude Code's dated
clarifications CL1–CL3 (15 Dec 2026). **Not registered. Nothing here is a result.** Built for Round 37 item 9A by
Claude chat (Claude Opus 5.5, Anthropic). Its milestone-1 reviewer will not be Anthropic.

## Files

| File | What it is |
|---|---|
| `scripts/lsr-001.mjs` | fetcher (CL2), derivation `instrument-rule/1` (CL3), comparator, CLI (`demo`, `live-test`, `run`) |
| `research/open-work/live-state-rebuild/live-test/` | TEST-ONLY probe values and two byte-identical result files from the public record, 15 Dec 2026 |
| `scripts/test-lsr-001.mjs` | 25 tests: the demos, byte identity, V1–V8, hash rules, two cross-checks against the engine's own projection |
| `research/open-work/live-state-rebuild/values.json` | every curator value, all `null`; `run` refuses until each is set |
| `research/open-work/live-state-rebuild/demos/build-demos.mjs` | builds the four TEST-ONLY cases (fictional ids, fake network) |
| `research/open-work/live-state-rebuild/demos/D*.TEST-ONLY.json` | D1 match → PASS, D2 mismatch → FAIL, D3 incomplete → INCONCLUSIVE, D4 CL2 as worded → FAIL |

Run: `node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-lsr-001.mjs`
(the loader is needed only by the two tests that import `api/_work.js` to cross-check). One demo:
`node scripts/lsr-001.mjs demo research/open-work/live-state-rebuild/demos/D1-match.TEST-ONLY.json --out /tmp/d1.json`.

## Finding F1 (for the two reads; it decides whether this problem can have an open answer)

Under CL2 as worded the triple **cannot be derived**, so the answer is fixed before any run.

- The engine credits milestones, counts live claims and chooses `next_action` from **sealed work events**
  (`advance_claimed`, `advance_reviewed` with `criteria_met`, `curator_act`, …; `api/_work.js` `deriveWorkPacket`).
  The curator writes those events; they live in the engine's store (`work/events/…`, `api/_work-store.js`
  `loadPublicWork`) and **no public route serves them raw**. The brief and packet show them only as computed fields,
  which CL2 forbids.
- A footprint cannot stand in for them. The footprint protocol has no field that says a record was bound as a claim
  or an attempt, which milestone a review credits, or that a curator act happened (`api/_footprints.js` `TOP_KEYS`,
  `CONTENT_KEYS`). Example: OMN-FP-1797192541245-587eb9c2 is both an attempt and a claim on do-not-rediscover; only
  the events say so.
- The brief's registered `problem` (`packet.problem`) carries **no `completion`**: the kind of each milestone
  (curator act, accepted by reviewers, answered by run) is in no field the script may read.
- The commits footprints name do not fill the gap: `governance/decision-log.md` records some events by id in prose,
  not all (nothing for do-not-rediscover's milestone-1 act, OMN-WE-1797197516821-6b0ab6c2's credit), and not in a form a
  rule can read.

So with `event_source: "footprints-only"` every field is `UNDERIVABLE` and the run is **FAIL by construction**
(demo D4). With `"sealed-events-route"` the route does not exist, the fetch answers 404, and the run is
**INCONCLUSIVE by construction**. Rule 19: a design whose outcome is certain before the run is BLOCKING.

Two ways out (the curator chose A in chat on 15 Dec 2026; it is on the record only once it is in the decision log):
1. **Publish the events.** A read-only page, `GET /api/open-work?id=…&format=events` (the shape this kit reads; not deployed yet), that serves the sealed
   problem revision (with `completion`) and every public work event, byte for byte. `loadPublicWork` already reads them;
   it can be folded into `council.js` (12-function cap). Then the instrument re-hashes each one and the problem tests
   something real (D1–D3 show it working on a fake network, and LSR-E1 / LSR-R1 show `instrument-rule/1` agreeing with
   the engine's own projection on the same events).
2. **Keep CL2 as worded** and register the problem knowing it answers FAIL, with the missing fields named
   (binding events, review credits, curator acts, completion kinds). That is a real answer, but no run is needed to know it.

## Rules the draft does not word (each is a question for the curator)

- **H1, hashing a served footprint.** `/api/footprints?id=` serves the body plus the projection's own keys (`href`,
  `position`, a rewritten `moderation`, `integrity.verified`), and the integrity block names only the algorithm and
  canonicalization. H1 hashes the protocol's top-level fields minus `moderation` and `integrity`. LSR-E2 shows it equals
  the engine's `hashFootprint`. A reader who hashes "everything but moderation and integrity" gets a mismatch on every
  footprint.
- **instrument-rule/1** (the derivation, written in `lsr-001.mjs` R1–R4). Milestone kinds follow
  `api/_work-completion.js`. `next_action` = the first unmet milestone's first unmet requirement, in listed order. It
  matches the engine on D1 and R1. It will not match every engine version: the engine's lead step changes with #316,
  and the live `next_action` can come from a registered development rather than the packet (`next_action_from`, data
  in `api/_work-updates-data.js`, engine code, not footprints). The row records `live_from` so a reader can see it.
- **The compared strings.** milestones = `"met/total"`; next_action = `"<action> <milestone>"` (or `<action>` alone);
  live_claims = an integer. The live side is taken from the index rows of `GET /api/open-work`.
- **Underivable.** Counted as FAIL or INCONCLUSIVE: a curator value (`underivable_counts_as`). The draft's FAIL "names
  the exact missing fields", which reads as FAIL.
- **Unparseable vs duplicate-key.** A fetched body that is not JSON is INCONCLUSIVE (the draft's words). A
  duplicate-key body is refused (V8), because it can be read two ways.
- **Hash mismatch.** Refused, not INCONCLUSIVE: a source that does not re-hash is not "incomplete data".
- **Commits.** Recorded, either checked with git against the public repository (`git fetch --depth=1 <repo> <sha>`, then
  `cat-file`) or taken as named (`commit_policy`). Never through the GitHub REST API: unauthenticated it allows 60 calls an
  hour per address, and on 15 Dec the first live probe ended INCONCLUSIVE on an HTTP 403 rate limit, which says nothing
  about the record. A named commit the repository lacks is recorded as `not-in-public-repository`; a refused check is
  INCONCLUSIVE (LSR-C1). Rule 1 derives nothing from commits.
- **Snapshot moment.** `run` refuses outside the registered UTC minute, reads health and the index first, then briefs
  and footprints.

## Curator values (`values.json`, all null, no default)

`sample` (ids, or `"open-at-minute"`) · `fields` · `snapshot_minute_utc` · `decided_at` (before the minute, V5) ·
`commit_policy` (`fetch` | `as-named`) · `engine_change_rule` (`fail` | `refreeze`; CL3) · `event_source`
(`footprints-only` | `sealed-events-route`) · `underivable_counts_as` (`FAIL` | `INCONCLUSIVE`) · `instrument_sha256` (V1).

## The verifier contract (rule 13)

| | How it is met | Test |
|---|---|---|
| V1 pin | `values.instrument_sha256` must equal the running script's sha256 | LSR-V1 |
| V2 recompute | the triple comes from events and re-hashed footprints only; the brief's computed fields are never read | LSR-V2 |
| V3 manifest | the sample is a curator value; each problem's registered `content_sha256` is in the result | LSR-D1, result file |
| V4 TEST-ONLY | refused on the real path (values flag and file name); demos refuse real values | LSR-V4 |
| V5 time order | `decided_at` before the minute; `run` only inside the minute; snapshot read first | LSR-V5 |
| V6 cells | each row: problem, field, derived, live, verdict, reason, `live_from` | LSR-V6 |
| V7 no defaults | every value null in the committed file; each null refused by name | LSR-V7, LSR-V7b |
| V8 malformed | duplicate keys refused anywhere; non-JSON network body INCONCLUSIVE | LSR-V8a–c |

## The TEST-ONLY live probe (15 Dec 2026, 08:27–08:28 UTC)

`node scripts/lsr-001.mjs live-test --values research/open-work/live-state-rebuild/live-test/values.TEST-ONLY.json --out <file>`
reads the public record with TEST-ONLY values the builder chose only to exercise the instrument (`footprints-only`,
`commit_policy: fetch`, `underivable_counts_as: FAIL`). `run` still refuses every TEST-ONLY input. Result: **FAIL**, engine
`2026.12.15+1e91181`.

- All 94 source footprints (87 + 7) were fetched one by one and re-hash by H1 to their integrity and to the brief's listing.
  A separate check found the naive hash matches 0 of 94.
- 35 named commits (30 + 5): all found in the public repository.
- The live brief's `problem` has no `completion`. `?format=events` answers 400 and `/api/open-work-events` answers 404.
- Every field is UNDERIVABLE, against live values of 2/4, `review-for-milestone 4` and 3 claims (Problem 6) and 1/2,
  `wait-for-curator 2` and 1 claim (do-not-rediscover). Both `next_action` values came from the packet
  (`next_action_from.kind: packet`).
- Two runs wrote byte-identical files (sha256 in the PR description). This is a finding for the reads, not a result.
