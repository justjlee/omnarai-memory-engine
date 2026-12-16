# Live-state rebuild: the milestone-1 instrument (TEST-ONLY draft)

Problem OMN-WORK-1797365009042-d42872fd, **registered** 15 Dec 2026 (relay #27): Grok's draft with the dated
clarifications CL1–CL9, `research/open-work/drafts/live-state-rebuild-001.json` at
daf278aaee3080b1438412525816c4ca01eb8a08 (sha256 7e0e84e3…997c). **Nothing here is a result** until milestone 1's act
freezes it. Built by Claude chat (Claude Opus 5.5, Anthropic) for Round 37 item 9A, aligned to CL4–CL8 in Round 38 and
to CL9 and #316's next-step order in Round 39 item 9A, and to CL10 (option (b)) and CL11-CL13 in Round 41 item 9A.
Its milestone-1 reviewer is Dot (OpenAI), not Anthropic.

## Files

| File | What it is |
|---|---|
| `scripts/lsr-001.mjs` | the instrument: fetch (CL4), instrument-rule/3 (CL3), seal (CL7), snapshot with the CL9 check, comparator (CL5); CLI `demo`, `live-test`, `run` |
| `scripts/test-lsr-001.mjs` | 33 tests: the 18 demos, every CL5 cell, CL7 order and seal, CL9 (LSR-F5, LSR-F6, six more ways the snapshot can differ), CL10 (LSR-F7 and seven more states of the second read, a late one included), CL11 (Dot's F7), CL12 (Dot's F9, the refreeze, the deadline), CL13 (Dot's F8, a packet without its values, a problem absent from the index), every curator value's every option (Q1, Q2, Q5, Q7, Q8, Q11), V1/V4/V5/V7/V8, the one engine pin, [X1] rule/3 against the engine at #316 on 1400 generated histories over seven shapes (and the packet's values against the index row's), and [Q5] on 700 histories with invalid records |
| `research/open-work/live-state-rebuild/x1-mutations.py` | TEST-ONLY: eight one-line errors in rule/3's new code, each run against [X1]; all eight caught |
| `scripts/lib/lsr-engine-at.mjs` | TESTS ONLY: loads the engine at #316's commit (`git archive <commit> api scripts/lib` into `node_modules/.cache/lsr-engine/`, fetched from the public repository if missing). The commit is the instrument's `RULE_ENGINE_COMMIT`, read from `scripts/lsr-001.mjs`: ONE pin. The instrument never imports this file |
| `research/open-work/live-state-rebuild/values.json` | every curator value, all `null` (CL8, round 39 (c)); `run` refuses until each is set, and refuses any value outside its options |
| `research/open-work/live-state-rebuild/demos/build-demos.mjs` | builds the 18 TEST-ONLY cases. Records are sealed by the engine's `seal()`; each live row AND each snapshot packet comes from the engine's own `deriveWorkPacket` + `openWorkRow` at #316's commit, so every EQUAL case is also a cross-check |
| `research/open-work/live-state-rebuild/demos/D*.TEST-ONLY.json` | the cases (below) |
| `research/open-work/live-state-rebuild/live-test/local-engine.TEST-ONLY.mjs` | serves a given engine checkout's real handlers over HTTP on a TEST-ONLY in-memory store, seeded through the real write paths |
| `research/open-work/live-state-rebuild/live-test/*.TEST-ONLY.json` | the TEST-ONLY probe values and results (local engine #325 + #316; public engine) |

Run: `node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-lsr-001.mjs` (the loader is needed by
[X1], [Q5] and [rule/3], which load the engine at #316 to cross-check). One demo: `node scripts/lsr-001.mjs demo
research/open-work/live-state-rebuild/demos/D1-match.TEST-ONLY.json --out /tmp/d1.json` (it also writes
`/tmp/d1.json.derived.json`). Rebuild the cases: `node --import ./scripts/lib/register-mem-blob.mjs
research/open-work/live-state-rebuild/demos/build-demos.mjs`.

## What changed in round 41 (CL10 option (b), CL11-CL13, 16 Dec 2026)

| Item | In the instrument | Test |
|---|---|---|
| (a) CL10 (b) | After the derived file is sealed, inside the snapshot window and after every packet, each sampled problem's events view is read again (`GET /api/open-work?id=<id>&events=1`), through the same checks as the first read (one JSON value, no duplicate key, schema, every record re-hashes). It must serve exactly the same event ids with the same seals as the derived file records (`event_list[].sha256`); otherwise INCONCLUSIVE under CL1. A read that ends outside the registered minute is INCONCLUSIVE (the snapshot's "ended" time is taken after it). The result lists each problem's `events_reread_check`. | [CL10] ×2, D17 = LSR-F7, [CL7a] |
| (b) CL11 | A 404 on any footprint an event names is INCONCLUSIVE before comparison: the problem is never scored. `footprint_not_public` is no longer a value; `run` refuses it by name. D10 is now INCONCLUSIVE; Dot's F7 is INCONCLUSIVE. | [CL11], D10 |
| (c) CL12 | `rerun_bound.attempts` must be 1 (any other refused; Dot's F9b/F9c values are refused). Any INCONCLUSIVE, a `refreeze` one included, leaves exactly one re-run, by `rerun_deadline_utc` = the first run's minute + `days`. The result carries `rerun_bound` and `rerun_deadline_utc`; a re-run must carry the same `rerun_bound` and inherits the deadline (never reset). An INCONCLUSIVE result says what follows (`rerun`): attempt 1 → one re-run by the deadline, else "CL12: milestones 2 and 3 close unmet by curator act (expiry)"; attempt 2 → that ending "(the second INCONCLUSIVE)". A third run, or a re-run past the deadline, is refused with the ending. The CLI prints the line. | [CL12] ×4, [CL5 re-run] |
| (d) CL13 | **Option taken: the compared fields are read from the CL9-checked packet**, never from the index row. The live per-problem packet carries `milestones`, `claims`, `next_action` and `next_action_from` (the engine serves `{...packet, next_action, next_action_from}`, `api/_continuance-views.js` at 8d3040b); the instrument reads met/total from `milestones`, live claims (state neither refuted nor superseded) from `claims`, and the served `next_action`. So the values and the history CL9 checks come from one read. A packet without one of these is INCONCLUSIVE (a missing binding). Dot's F8 (only the index row stale) is PASS. `absent_from_snapshot` is no longer a value: a sampled problem the index does not list is INCONCLUSIVE; `run` refuses the value by name. [X1] now also checks, on all 1400 histories, that the packet's three values equal the engine's index row. | [CL13] ×2, D13, D18 = F8, [X1] |
| (e) one pin | `RULE_ENGINE_COMMIT` in `scripts/lsr-001.mjs` is the only engine commit; `scripts/lib/lsr-engine-at.mjs` (tests only) imports it. Nothing from `api/` or test code is on the real path ([CL7c]). | [pin], [CL7c] |
| probes | `probes/probe41.mjs`: Dot's round-40 `probe40.mjs` (sha256 0c3e3486…8b7f) with two changes only: F7 no longer sets the removed `footprint_not_public`, and a refusal is printed instead of ending the script. Run from the parent of a checkout named `repo`, in a fresh directory. At this commit: F5, F6 INCONCLUSIVE; zero PASS; F7 INCONCLUSIVE (CL11); F8 PASS (CL13); F9a INCONCLUSIVE; F9b, F9c refused (CL12). `probe40.mjs` as written stops at F7: its `footprint_not_public` is refused by name. | — |
| (g) rule/3 | Not re-aligned: #316 is not live (not on `main`) when this commit was built, so rule/3 stays at 8d3040b, as the card says. | — |

Every new rule was also checked by mutation: each of eight one-line reversals (the CL10 diff ignored, the CL10 read
skipped, the index row compared, a 404 refusing the event, attempts 2 allowed, the deadline reset, the bound changed on
a re-run, an absent problem ignored) fails at least one test.

## Every read the verdict uses, and what binds it

| # | Read | When | What it gives the verdict | What binds it |
|---|---|---|---|---|
| 1 | `GET /api/open-work` (sample index) | before the seal, only with `sample` "open-at-minute" | the ids (and, with `open_set_source` "index-status", the status) of the problems sampled | the sample is written into the sealed derived file; the snapshot index (5) is compared to it for `open_set_changed` |
| 2 | `GET /api/open-work?id=<id>&events=1` (events view) | before the seal | the problem, every event and verifier the triple is derived from | each record re-hashes to its seal (CL4); ids and seals are written into the sealed derived file |
| 3 | `GET /api/footprints?id=<fp>` | before the seal | each footprint an event names (author, lineage) | re-hashed by H1 to its integrity; its sha256 must equal the event's `source.content_sha256`; a 404 is INCONCLUSIVE (CL11) |
| 4 | `git-commit:<sha>` (git against the public repository) | before the seal, only as `fetch_event_commits` says | whether a named commit is public (recorded; with "require", missing is INCONCLUSIVE) | nothing is derived from it |
| 5 | `GET /api/health` | after the seal, in the snapshot window | the engine version (for `engine_change_rule`) | compared to `frozen_engine_version` |
| 6 | `GET /api/open-work` (snapshot index) | after the seal | whether each sampled problem is listed (absent → INCONCLUSIVE, CL13); the open set for `open_set_changed` | never compared field by field (CL13); the listing and status only |
| 7 | `GET /api/open-work?id=<id>` (snapshot packet) | after the seal | **the compared live values** (CL13) and the history CL9 checks | CL9: the packet's problem revision and seal equal the derived ones, and its history lists exactly the derived event ids with the same kind, time and revision. Values and history are the same read |
| 8 | `GET /api/open-work?id=<id>&events=1` (CL10 second read) | after the seal, last, inside the minute | nothing scored; it confirms the events behind (2) did not change | the same event ids with the same seals as the sealed derived file (CL10); every record re-hashes |

A compared value from an unbound read would be a bug: since CL13 every compared value comes from read 7, bound by CL9,
with read 8 binding the events behind both.

## What changed in round 39

| Item | In the instrument |
|---|---|
| (a) CL9 | After the derived file is sealed, the snapshot reads `/api/health`, the index, then for each sampled problem the packet `GET /api/open-work?id=<id>`. The packet's `problem.revision` and `problem.content_sha256` must equal the ones derived, and its `history` must list exactly the event ids the events view served, each with the same `kind`, `occurred_at` and `problem_revision`; a duplicate id, another schema or a failed read count too. Any difference is INCONCLUSIVE under CL1, never a derived zero and never a mismatch (D15 = LSR-F5, D16 = LSR-F6). The rows are still listed. From the packet only those record fields are read, never a computed one (`effect`, `reason`, milestones, steps, claims). The packet's history carries no per-event seal: each event's seal is checked against the events view itself (CL4), the problem's seal is checked against the packet. A clean history with no crediting event derives 0 and is compared (D7: the packet lists 0 events, PASS). |
| (b) Q6: rule/3 | The derivation follows #316's next-step order at 8d3040ba0e3dd105a9a47b6088e3bb029eb3ed09 (`RULE_ENGINE_COMMIT`): `wait-for-run` leads for the earliest unmet milestone while its run has not answered; a milestone whose first unmet requirement (declaration order) is a curator act shows `wait-for-curator` and nothing else, with or without claims (H, I); after a run answers, its outstanding review is offered (G). [X1] checks rule/3 against the engine AT THAT COMMIT on 1400 generated histories over seven shapes (H: run, act and review in one milestone; two acts in one; review then act; review-then-act first; a run whose answer needs a review); 4200 of 4200 fields equal, and every step but compare-claims leads in some history. `x1-mutations.py` applies eight one-line errors to rule/3's new code; [X1] catches all eight (two needed the last two shapes, added for that). If #316 changes again before it goes live, rule/3 is re-aligned to the deployed commit before milestone 1 freezes it. The demos changed with it: problem A (Problem 6's shape) now leads with `wait-for-run 3`, not `review-for-milestone 4`. |
| (c) every open question a value | Q1–Q5, Q7–Q9 and Q11 are curator values in `values.json` (below), null, no default, refused until set, every option implemented and tested. Q10 is settled by CL9. |
| (d) Node | the suite on Node 22.23.5 and Node 24.24.0, twice each |
| (e) demos | two-run hashes in the round-39 filing |

## The curator values (each null, no default; `run` refuses until set)

| Value | Q | Options (none chosen) |
|---|---|---|
| `sample` | CL3 | named OMN-WORK ids, or `"open-at-minute"` |
| `fields` | §9 | a non-empty subset of `milestones`, `next_action`, `live_claims` |
| `snapshot_minute_utc` | CL3 | the registered minute |
| `decided_at` | V5 | before the minute |
| `open_set_source` | Q1 | `"index-status"`: with open-at-minute, the open set is the index rows whose `status` is open (id and status read before the seal) · `"derived-status"`: the index gives ids only; every listed problem's records are fetched and the open set is the problems whose status the rule derives as open (more fetches; any failure is INCONCLUSIVE) |
| `open_set_change` | Q1 | `"record"`: a different open set at the snapshot is recorded (`open_set_changed`), not judged · `"inconclusive"`: it makes the run INCONCLUSIVE |
| `minute_mode` | Q2 | `"start-in-minute"`: `run` starts in the registered minute, derives, seals and snapshots; a snapshot that starts or ends outside the minute is INCONCLUSIVE · `"seal-then-wait"`: `run` starts before the minute, seals, waits for the minute, then snapshots (CL9 catches anything admitted while it waits) |
| `schema_validation` | Q5 | `"not-repeated"`: served records were validated when written · `"repeated"`: the rule re-applies the engine's `validateEvent` / `validateReceipt` / `validateVerifier` (rewritten in the instrument) and refuses what they refuse, as the engine does. [Q5]: on 700 histories with 240 invalid events, `"repeated"` equals the engine on every field; `"not-repeated"` differs on 50 of them. Neither option repeats `validateProblem` (a problem that fails it is not served at all: Q4) or `validateClosingRecord` (changes no triple field) |
| `next_action_from_outside` | Q7 | `"compare"`: a live `next_action` taken from a comparison or a registered update (the packet's `next_action_from.kind` ≠ `packet`) is compared and differs (FAIL) · `"out-of-scope"`: that row is listed as OUT-OF-SCOPE and not compared |
| `engine_change_rule` | Q8, CL3 | `"fail"`: a mismatch on an engine other than `frozen_engine_version` is a FAIL, the disposition recorded · `"refreeze"`: it makes the run INCONCLUSIVE with the reason "re-freeze" (milestone 1 is re-frozen). A PASS stays a PASS under both |
| `frozen_engine_version` | Q8 | the `/api/health` version milestone 1's act records |
| `rerun_bound` | Q9, CL8, CL12 | `{attempts: 1, days}`: `attempts` must be 1 (CL12; any other refused); `days` is the curator's deadline, counted from the first run's minute, carried unchanged by the re-run |
| `fetch_event_commits` | Q11, CL4 | `"no"`: commits an event names are recorded unchecked · `"record"`: each is checked with git against the public repository and recorded found / not-in-public-repository · `"require"`: as record, and one not in the public repository makes the run INCONCLUSIVE. Under every option nothing is derived from a commit |
| `instrument_sha256` | V1 | the sha256 of `scripts/lsr-001.mjs` frozen at milestone 1 |

Settled by registered text, no longer values: Q10 by CL9 (the packet's history must list exactly what the events view
served); Q3 `footprint_not_public` by CL11 (a 404 is INCONCLUSIVE); Q4 `absent_from_snapshot` by CL13 (INCONCLUSIVE).
`run` refuses the two retired values by name, so an old values file cannot carry a removed option. An empty sample, or
a run in which no field was compared, is INCONCLUSIVE (no PASS or FAIL rests on zero compared fields). Not covered
(NOTE): an event withdrawn and re-admitted byte for byte between the reads is the same record (CL10 sees the same
seal); a problem outside the sample is never packet-checked.

## The demonstrations (TEST-ONLY; fictional ids; fake network)

| Case | Outcome | What it shows |
|---|---|---|
| D1 two problems equal | PASS | the live rows and packets are the engine's own at #316: A 2/4, `wait-for-run 3`, 3; B 1/2, `wait-for-curator 2`, 1; both packets list the same events |
| D2 one field differs | FAIL | B's `live_claims` 1 vs 2 in the snapshot packet (CL13), listed |
| D3 LSR-F1 | INCONCLUSIVE | A's events view answers 503 while B differs; the difference is still listed |
| D4 not one JSON value | INCONCLUSIVE | trailing `{}` after the view |
| D5 duplicate key | INCONCLUSIVE | `"schema"` twice |
| D6 does not re-hash | INCONCLUSIVE | an admitted review's `criteria_met` changed after sealing |
| D7 LSR-F2, equal | PASS | no crediting event; derived 0/2, `attempt`, 0; the packet lists 0 events; compared and equal |
| D8 LSR-F2, differs | FAIL | the same records; the live row says 1/2 |
| D9 LSR-F3 | FAIL | the only event names a footprint whose text points at a commit file holding a cached 1/2; the file is never requested and the triple comes from the events (0/2) |
| D10 footprint not public | INCONCLUSIVE | CL11: an event names a footprint the engine does not show (404); INCONCLUSIVE before comparison (at 0925368 the event was refused and the run PASSED) |
| D11 snapshot fails | INCONCLUSIVE | records sealed, then the live index answers 503 |
| D12 open-at-minute | PASS | ids and status from the sample read, the triple from the snapshot read |
| D13 absent from the snapshot | INCONCLUSIVE | CL13: a sampled problem missing from the live index (its packet still answers) |
| D14 engine changed | FAIL | D2's difference, served by a version other than `frozen_engine_version`; `engine_change_disposition` records the curator's rule |
| D15 LSR-F5 | INCONCLUSIVE | B's events view omits its curator_act, every served record re-hashing; the packet lists it. The rows show what would have been reported without CL9: derived 0/2 vs live 1/2 |
| D16 LSR-F6 | INCONCLUSIVE | B's events view is the 2-event prefix (claim, act); the review is admitted between the seal and the snapshot |
| D17 LSR-F7 | INCONCLUSIVE | CL10: B's review changes content between the two events reads, re-sealed, its id, kind, time and revision unchanged; CL9 sees the same history; the second read's seal differs |
| D18 Dot's F8 | PASS | CL13: B's index row is stale (0/2) while the checked packet says 1/2; the compared values come from the packet |

LSR-F4 is a test: the same inputs with the packet's live claims swapped from 1 to 2 give a byte-identical derived file,
PASS then FAIL. In D2, D3, D8, D9 and D14 the difference is in the snapshot packet (CL13); the index row shows the same.

## The verifier contract (rule 13)

| | How it is met | Test |
|---|---|---|
| V1 pin | `values.instrument_sha256` must equal the running script's sha256; the result names `rule_engine_commit` | [V1] |
| V2 recompute | the triple comes from re-hashed sealed records and footprints only; no computed field of the brief, packet or index is read before the seal (the sample read takes id and status, or id only); after the seal, the live values compared are the CL9-checked packet's (CL13), and the events behind them are re-read (CL10) | [CL7a], D9, [X1], [CL9], [CL10], [CL13] |
| V3 manifest | the sample is a curator value; each problem's sealed `problem_sha256`, revision, event list (id, kind, time, revision, seal) and view hash are in the derived file; the result carries each packet's `snapshot_sha256` | D1 result |
| V4 TEST-ONLY | `run` refuses a TEST-ONLY values file (name and flag); the TEST-ONLY paths refuse real values; a TEST-ONLY result never chains into a real re-run; the real path cannot switch the minute check off | [V4], [CL5 re-run], [Q2] |
| V5 time order | `decided_at` before the minute; `run` starts in or before the minute as `minute_mode` says; the derived file is sealed before the snapshot; a snapshot outside the minute is INCONCLUSIVE | [V5], [CL7a], [Q2] |
| V6 cells | each row: problem, field, derived, live, verdict (EQUAL, DIFFERS, OUT-OF-SCOPE), and `live_from` for next_action; each packet check with its differences; every failure with its problem and reason | [CL5], [CL9] |
| V7 no defaults | every value null in the committed file; each null refused by name; each option accepted and any other refused; the retired values refused as unknown | [V7] |
| V8 malformed | a curator input with a duplicate key or malformed JSON is refused; a network body is INCONCLUSIVE (CL5) | [V8], D4, D5 |

## The TEST-ONLY live probes (15 Dec 2026)

**Local engine: draft PR #325 (`4194e774761c738fc982f3663b8b969cecbe03a3`) merged locally with #316
(`8d3040ba0e3dd105a9a47b6088e3bb029eb3ed09`)**, clean merge, tree `e6b76233b850976a1e07f1d8ac16d1599e6442e3`, never
pushed; both PRs' own tests pass on it (11/11, 4/4). Real handlers, TEST-ONLY in-memory store, three problems seeded
through the real write paths. Values: `values.TEST-ONLY.json` (builder-chosen, TEST-ONLY; `schema_validation`
"repeated"). Result **PASS**, 9 of 9 fields equal, and CL9 same state on all three:

| Problem (local) | milestones | next_action | live_claims | packet history |
|---|---|---|---|---|
| A (Problem 6 shape) | 2/4 = 2/4 | wait-for-run 3 = wait-for-run 3 | 3 = 3 | 9 events, same |
| B (do-not-rediscover shape) | 1/2 = 1/2 | wait-for-curator 2 = wait-for-curator 2 | 1 = 1 | 3 events, same |
| C (no event) | 0/2 = 0/2 | attempt = attempt | 0 = 0 | 0 events, same |

This is the first check of CL9 against the real packet handler: its `history` and `problem.content_sha256` are served
as the check reads them. Two runs wrote byte-identical derived files; the result files differ only in the four clock
fields.

**Public engine** (2026.12.15+e5cfa23), the two open problems named in `values-public.TEST-ONLY.json`:
**INCONCLUSIVE**. #325 is not deployed: the public engine ignores `&events=1` and serves the plain packet
(`work-packet/1.0`); the schema check stops there, so no computed field is read.

## Questions the rules still do not word

- **N1 (NOTE) Per-event seals in the packet.** CL9 says "validating the fetched event IDs and seals against the complete
  list". The packet's `history` carries no event seal, so the check compares ids, kinds, times and revisions there, and
  each event's seal against the events view. A packet field with each event's `content_sha256` would let CL9 check
  seals too; that is an engine change, not the instrument's.
- N2 and N3 (re-freeze and CL1's one re-run; `rerun_bound.attempts`) are settled by CL12 (16 Dec).
