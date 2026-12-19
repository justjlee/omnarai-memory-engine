# Live-state rebuild: the milestone-1 instrument (TEST-ONLY draft)

Problem OMN-WORK-1797365009042-d42872fd, **registered** 15 Dec 2026 (relay #27): Grok's draft with the dated
clarifications CL1–CL9, `research/open-work/drafts/live-state-rebuild-001.json` at
daf278aaee3080b1438412525816c4ca01eb8a08 (sha256 7e0e84e3…997c). **Nothing here is a result** until milestone 1's act
freezes it. Built by Claude chat (Claude Opus 5.5, Anthropic) for Round 37 item 9A, aligned to CL4–CL8 in Round 38 and
to CL9 and #316's next-step order in Round 39 item 9A, to CL10 (option (b)) and CL11-CL13 in Round 41 item 9A, and
re-aligned to the LIVE engine (d23d6ef45d5473827fe687f7595bf64c6f97d01c, 2026.12.16+d23d6ef) in Round 42 item 9A.
Its milestone-1 reviewer is Dot (OpenAI), not Anthropic.

## Files

| File | What it is |
|---|---|
| `scripts/lsr-001.mjs` | the instrument: fetch (CL4), instrument-rule/3 (CL3), seal (CL7), snapshot with the CL9 check, comparator (CL5); CLI `demo`, `live-test`, `run` |
| `scripts/test-lsr-001.mjs` | 38 tests: [C3a] (the concurrent snapshot, below), [F10-B1] and [F11-B2] (Dot's round-42 B1 and B2, below), the 18 demos, every CL5 cell, CL7 order and seal, CL9 (LSR-F5, LSR-F6, six more ways the snapshot can differ), CL10 (LSR-F7 and seven more states of the second read, a late one included), CL11 (Dot's F7), CL12 (Dot's F9, the refreeze, the deadline), CL13 (Dot's F8, a packet without its values, a problem absent from the index), every curator value's every option (Q1, Q2, Q5, Q7, Q8, Q11), V1/V4/V5/V7/V8, the one engine pin, [X1] rule/3 against the engine at the live commit on 1400 generated histories over nine shapes (and the packet's values against the index row's), [Q5] on 700 histories with invalid records, and #316's own N12 (J, K, N) and N14 (R40-ORDER) states, plus JA, on rule/3 and the live engine side by side |
| `research/open-work/live-state-rebuild/x1-mutations.py` | TEST-ONLY: seventeen one-line errors in rule/3's new code (M9-M17 for the round-42 carry), each run against [X1], [N12] and [N14]; fifteen caught, M13 and M16 equivalent for the triple (below) |
| `scripts/lib/lsr-engine-at.mjs` | TESTS ONLY: loads the engine at the pinned commit (the live engine, d23d6ef) (`git archive <commit> api scripts/lib` into `node_modules/.cache/lsr-engine/`, fetched from the public repository if missing). The commit is the instrument's `RULE_ENGINE_COMMIT`, read from `scripts/lsr-001.mjs`: ONE pin. The instrument never imports this file |
| `research/open-work/live-state-rebuild/runs/` | the real path's run ledger (B1): created by the first `run`, write-once records only; commit and push it with each result. Empty (absent) until the registered run |
| `research/open-work/live-state-rebuild/values.json` | every curator value, all `null` (CL8, round 39 (c)); `run` refuses until each is set, and refuses any value outside its options |
| `research/open-work/live-state-rebuild/demos/build-demos.mjs` | builds the 18 TEST-ONLY cases. Records are sealed by the engine's `seal()`; each live row AND each snapshot packet comes from the engine's own `deriveWorkPacket` + `openWorkRow` at the pinned commit, so every EQUAL case is also a cross-check |
| `research/open-work/live-state-rebuild/demos/D*.TEST-ONLY.json` | the cases (below) |
| `research/open-work/live-state-rebuild/live-test/local-engine.TEST-ONLY.mjs` | serves a given engine checkout's real handlers over HTTP on a TEST-ONLY in-memory store, seeded through the real write paths |
| `research/open-work/live-state-rebuild/live-test/*.TEST-ONLY.json` | the TEST-ONLY probe values and results (local engine #325 + #316; public engine; the live engine at d23d6ef, round 42; the live engine at 71277d3, C3 a timing) |

Run: `node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-lsr-001.mjs` (the loader is needed by
[X1], [Q5], [rule/3], [N12] and [N14], which load the engine at the pinned commit to cross-check). One demo: `node scripts/lsr-001.mjs demo
research/open-work/live-state-rebuild/demos/D1-match.TEST-ONLY.json --out /tmp/d1.json` (it also writes
`/tmp/d1.json.derived.json`). Rebuild the cases: `node --import ./scripts/lib/register-mem-blob.mjs
research/open-work/live-state-rebuild/demos/build-demos.mjs`.

## Concurrent snapshot (C3 a, relay #31)

The curator approved C3 option (a) (xz, relay #31): the snapshot's reads run concurrently in groups, keeping CL10's
order. No registered text changes: what is read, sealed and compared, and the minute, are as before. At 566bd6c the
packets and the CL10 re-reads were read one at a time. On the live engine with four open problems that took about
49-51 s of the 60 s minute (the round designer's measurement).

| Group | Reads (concurrent within the group) | Starts |
|---|---|---|
| 1 | `GET /api/health` and `GET /api/open-work` | after the seal |
| 2 | every sampled problem's packet `GET /api/open-work?id=<id>` | after group 1 has ended |
| 3 | every CL10 second events read `GET /api/open-work?id=<id>&events=1` | after EVERY packet has ended |

Results and failures are collected in a fixed order (health, index, then the sample's order), whichever read ends
first. A run's files do not depend on network timing. The 18 demos give the same outcomes. Their files differ from
566bd6c only in `instrument_sha256` and the two hashes that carry it (`probes/demo-hashes-c3a.txt`). The reads before
the seal (events views, footprints) are unchanged and still run one at a time.

Test [C3a] runs D1 on a virtual clock, with each read after the seal taking 12 s. One at a time, the six reads take
72 s, and 566bd6c gives INCONCLUSIVE ("the snapshot ended … at 2026-12-15T15:01:12.000Z, outside the registered
minute"). In three groups they take 36 s: PASS, ending 15:00:36. The test also checks three things. Each group's reads
start together. No packet starts before group 1 ends, and no re-read starts before the last packet ends. With the
completion order reversed and both packets failing, the result and the derived file equal those of an in-order run.

**Live timing** (TEST-ONLY builder values `live-test/values-live-c3a.TEST-ONLY.json`: the four open problems on the
live engine 2026.12.16+71277d3; three runs, all PASS 12/12 EQUAL, CL9 4/4, CL10 4/4, derived files byte-identical):

| Run | Snapshot phase | Before the seal |
|---|---|---|
| 1 (cold) | 15.5 s | 98.4 s |
| 2 (0.07 s after run 1) | 0.25 s | 1.3 s |
| 3 (~4 min after run 1) | 0.25 s | 43.6 s |

Details and the response headers: `probes/c3a-runs-and-live-timing.TEST-ONLY.txt`.

NOTE (the edge cache; observed, not changed). These GETs are answered by the edge cache: `cache-control: public,
max-age=0`, yet `x-vercel-cache: HIT` with `age` up to 36 s on events views and packets, and `/api/health` `STALE` at
age 172 s. Runs 2 and 3 read their snapshots in a quarter of a second, so their reads were served from the cache. In
run 3, the events views read before the seal had warmed the cache about 40 s earlier. So a CL10 second read inside
the cache's lifetime can be the same cached copy as the first read, and a change made in between would not show. The
engine version read from a STALE `/api/health` can also be minutes old. Both are questions for the registered text or
the engine, not for this change.

## What changed in round 42, item 5A (Dot's B1 and B2, 16 Dec 2026)

Dot (OpenAI) reviewed e786ee4 for round 42 item 5A (footprint OMN-FP-1797455020248-48d276a2) and found two blocking
gaps, each with a probe. One commit fixes both, TEST-ONLY like everything here; nothing in it is a result, no value was
chosen, rule/3 is unchanged.

### B1 (Dot, round 42)

Finding: after a refreeze INCONCLUSIVE (attempt 1) and a second INCONCLUSIVE (attempt 2), handing the instrument the
FIRST result again with a fresh minute and fixtures that pass gave `PASS attempt=2` (F10): the check incremented the
caller's chosen predecessor without consuming the re-run. ACCEPT IF: the re-run consumes the sole authorized attempt
against a durable registered run identity and authoritative history, rejecting reuse even with a new output/minute and
preserving the original deadline across refreeze.

Design (the smallest that meets it): **a run ledger of write-once records.** Every run writes itself into a ledger
directory; the predecessor file a caller names is checked against it and never trusted for the count, the bound or the
deadline.

| Record (in the ledger directory) | Written | Holds |
|---|---|---|
| `<run_id>.attempt-1.json` | by the first run, before any fetch | the registered run identity `run_id` (minted here, `lsr-run-<uuid>`), the minute, `rerun_bound` and the ORIGINAL `rerun_deadline_utc` |
| `<run_id>.attempt-1.result.json` | when the first run ends | the sha256 of its result (canonical JSON, as `run` writes it) and its outcome |
| `<run_id>.attempt-2.json` | by the re-run, exclusively (`wx`), before any fetch | the reservation that consumes the one re-run, with the predecessor's sha256 |
| `<run_id>.attempt-2.result.json` | when the re-run ends | as for attempt 1 |
| `lsr-registered-run.json` | real path only, by the first run, exclusively | the one registered run: a second first run in the real ledger is refused |

A re-run is accepted only when: the predecessor carries a `run_id`; the ledger holds that run's attempt-1 record and
result; the predecessor's sha256 equals the recorded result's (an edited deadline, outcome or attempt is refused); the
recorded outcome is INCONCLUSIVE; `rerun_bound` equals the first run's; the minute is later than the first run's and not
past the deadline **read from the ledger's attempt-1 record** (a refreeze's new values cannot move it); and no
attempt-2 record exists. The attempt-2 record is created with `wx`, so it is consumed at the moment the re-run starts,
whatever happens after: a reserved attempt that never writes a result is spent. Once it exists, every further re-run of
that run is refused, whatever predecessor, minute or output it names, with the CL12 ending. Records are never
rewritten.

Where the ledger is: `run` (the real path) always uses one fixed directory, `research/open-work/live-state-rebuild/runs/`
(`RUN_LEDGER_DIR`), not an option, holding one registered run; the ledger records are committed and pushed with each
result, like the result itself. `live-test` and a direct `runOnce` call keep it in the derived file's directory (a
TEST-ONLY path may hold several chains, keyed by `run_id`; `singleChain: true` gives the real path's one-run rule, which
[F10-B1] tests). The `demo` CLI keeps none (`run_id` null; a demo never chains, and such a result can never be re-run);
the real path refuses to run without a ledger. Every result now carries `run_id`, and a re-run's carries
`rerun_of_result_sha256`.

Dot's probe on this commit (`check.mjs`, unchanged): refreeze INCONCLUSIVE attempt=1; second-inc INCONCLUSIVE attempt=2,
the same 2026-12-17T15:00:00.000Z deadline and the closing-act line; third-using-latest refused; expiry refused with the
closing-act line; **F10-reuse-first refused** ("the one re-run of lsr-run-… was already used (attempt 2, minute
2026-12-15T15:01Z, INCONCLUSIVE); a further re-run is refused whatever predecessor, minute or output it names (CL12,
B1); CL12: milestones 2 and 3 close unmet by curator act (the second INCONCLUSIVE)").

NOTE (not decided here): a FIRST run that reserves attempt 1 and then never writes a result (a crash, or the CL7 refusal
when the derived file is changed after the seal) leaves nothing to re-run, and on the real path no second first run is
allowed. What follows then is the curator's call under CL12; the instrument only refuses and says why.

Tests changed with it: [CL5 re-run] and the two [CL12] chain tests now make each re-run against its first run's ledger
(one directory). Two lines in them re-ran a first result after its one re-run had been used (F10's shape, which passed
at e786ee4); each now uses a second chain of its own, and the reuse itself is [F10-B1].

### B2 (Dot, round 42)

Finding: changing only the packet's `next_action.milestone` to `{"index":1}` (history and re-reads unchanged) gave FAIL
(F11): `packetTriple` stringified the object and the comparison scored it. ACCEPT IF: selected projection fields are
validated against their engine schema, including an optional milestone index when present, and an unusable selected
field yields INCONCLUSIVE before comparison.

Fix: `packetTriple` checks every field the comparison reads against the shape the engine emits at `RULE_ENGINE_COMMIT`
(d23d6ef) before any value is built. A field that is missing (as before, CL13) or present but outside that shape makes
the run INCONCLUSIVE with the field and why ("CL13: the snapshot packet carries no usable next_action (B2, the engine's
shape at d23d6ef: next_action.milestone is {"index":1}; the engine's is absent or a milestone number, an integer
1..2) … INCONCLUSIVE before comparison"); nothing of that problem is compared.

| Field | The engine's shape at d23d6ef (where) |
|---|---|
| `milestones` | a list; entry k an object with `index` === k and a boolean `met` (`api/_work-completion.js` `deriveMilestones`) |
| `claims` | a list of objects whose `state` is one of claimed, tested, reviewed, refuted, superseded (`api/_work.js` `CLAIM_STATES`) |
| `next_action` | an object with a non-empty string `action`; `milestone` OPTIONAL: absent (packet steps without a milestone, a comparison's `next`, a registered update's `next_action`), or, when present, the milestone NUMBER, an integer from 1 to the number of milestones (`api/_work-completion.js` `reviewSteps`: `milestone: n`, n = index + 1). Never null, never an object |
| `next_action_from` | an object whose `kind` is packet, comparison or registered-update (`api/_work-updates.js` `resolveGuidance`); it decides Q7, so it is checked too |

All three compared fields and `next_action_from` are checked whichever `fields` are selected, as CL13's missing-field
check already did (the packet is one binding). A valid shape with a different value is still compared: a step served
without its milestone is a FAIL ("wait-for-curator 2" vs "wait-for-curator"), not unusable. [X1] (1400 engine packets)
and [N12]/[N14] pass the check unchanged.

### Runs, probes and hashes (5A)

`scripts/lsr-001.mjs` sha256 changed (B1, B2); `scripts/test-lsr-001.mjs` 37 tests. [F10-B1] and [F11-B2] fail on
e786ee4's instrument (F10: "Missing expected rejection"; F11: FAIL, expected INCONCLUSIVE) and pass on this one. The
suite, probe41 and the demo hashes for this commit are in `probes/r42-5a-runs.txt`; the demo table is
`probes/demo-hashes-r42-5a.txt` (script `probes/demo-hashes-r42-5a.py`: `demo-hashes-r42.py` with OLD = a worktree of
e786ee4 and `run_id` also set aside).

## What changed in round 42 (rule/3 re-aligned to the live engine, 16 Dec 2026)

#316 was merged to `main` at 38a54b52b6b413095d80a25f4628917281e4c39d and is live: `GET /api/health` answered
`"version":"2026.12.16+d23d6ef"` at 2026-12-16T20:59:04Z. 8d3040b is an ancestor of d23d6ef; six commits between them
touch the three files the projection reads (4194e77 #325, 5ab904d and ebc0924 Carry Forward, cecec1e and ed2b51b #316,
38a54b5 the merge). One commit on this branch, TEST-ONLY like everything here. Nothing in it is a result.

| Item | Change | Test |
|---|---|---|
| (a) the pin | `RULE_ENGINE_COMMIT = "d23d6ef45d5473827fe687f7595bf64c6f97d01c"`, still the only quoted commit in the instrument; the test loader reads it | [pin] |
| (b) the hunks | every hunk below, carried into rule/3 (written, never imported, CL7) or marked not used, with why | [X1], [N12], [N14], mutations |
| (c) X1 live | TEST-ONLY probe of the live engine, every problem it lists (open and closed): see "The live probe" below | — |
| (d) #316's N12 and N14 | each state of #316's own tests (`scripts/test-open-work-next-step.mjs` at d23d6ef) built once and derived by the live engine (packet as served, and index row) and by rule/3 from the same sealed records: J1-J3, K1-K4, N, N+review, N14's three states, plus JA (the attempt branch, below). N14: `wait-for-curator 1` leads `review-for-milestone 2` | [N12], [N14] |
| (e) runs | Node 22.23.5 and Node 24.24.0, twice each: 35/35; probe41 unchanged; demo hashes below | — |

### (b) Every hunk in api/_work.js, api/_work-completion.js and api/_continuance-views.js, 8d3040b → d23d6ef

| File, hunk (`git diff -U0`) | Commit | What it does | rule/3 |
|---|---|---|---|
| `_continuance-views.js` @@ -45,0 +46 | 4194e77 (#325) | a comment line naming the `&events=1` route | not used (a comment) |
| `_continuance-views.js` @@ -196,0 +198,20 | 4194e77 (#325) | serves `GET /api/open-work?id=…&events=1` (`open-work-events/1.0`) | not used by rule/3: it is the instrument's FETCH input (CL4), read since round 38; the live probe re-hashed every record it served |
| `_work-completion.js` @@ -178,0 +179,3 | ed2b51b | R40-ORDER's doc comment | carried into R5's wording |
| `_work-completion.js` @@ -211 +214 | ed2b51b | R40-ORDER: a first-unmet curator act of the EARLIEST unmet milestone goes in `lead` | **carried** |
| `_work-completion.js` @@ -217 +219,0, @@ -220,3 +221,0, @@ -223,0 +223 | cecec1e | G replaced by `creditableReviews(m, live)` when no accepted-by-reviewers requirement is unmet | **carried** |
| `_work-completion.js` @@ -234 +234 | ed2b51b | R40-ORDER: a gating act of the earliest unmet milestone goes in `lead` | **carried** |
| `_work-completion.js` @@ -238,0 +239 | cecec1e | open branch: `creditableReviews(m, live, open)` after the milestone's own review | **carried** (equivalent for the triple: M13, M16) |
| `_work-completion.js` @@ -240,0 +242 | cecec1e | attempt branch: `creditableReviews(m, live)` (reviews rank ahead of the attempt) | **carried** |
| `_work-completion.js` @@ -245,0 +248,27 | cecec1e | new `creditableReviews`: J (a live reviewed claim short of a tested_result's `need`), N (every answered run with reviews, not only the first) | **carried**; `evaluate()` now also keeps a tested_result's `need`, as `evaluateRequirement` does |
| `_work.js` @@ -561,0 +562,4 | cecec1e | K: open, claims exist, none live → the packet itself lists `attempt` | **carried** |
| `_work.js` @@ -792,3 +796,19 · -798,0 +819,2 · -800 +822 · -802,0 +825,4 · -806,0 +833 | 5ab904d, ebc0924 (Carry Forward) | `HOLD_ACTIONS`, `isHeld`, `pickBaton`: the arrival baton prefers problems not on hold | not used: `pickBaton` picks one problem for an arriving mind; it changes no packet, index row or `next_action` |

Other `api/` files changed in the range (`_protocol.js`, `_open-work-bake.js`, council, telemetry …) are not read by the
projection; `api/_work-updates-data.js` (registered updates, Q7) is unchanged. File hashes 8d3040b → d23d6ef:
`_work.js` 062fb164… → 449d4937…, `_work-completion.js` 6e0f3da3… → aa8019c5…, `_continuance-views.js` 5c5e3e58… → 9f3af2c7….

One consequence the coverage line had to follow: at d23d6ef `eliminate-or-support-a-candidate` can no longer lead an
open problem. With no live claim, K puts `attempt` first; every live claim has its own step before it. [X1] now asserts
it never leads (it led 18 of 1400 histories at 8d3040b; each was a K state by construction, since only an open problem with claims and none live has no earlier step).

**What the pin change alone did, before any code was carried:** [X1] failed at history 0 (`attempt` expected,
`eliminate-or-support-a-candidate` derived: K) and [Q5] at history 59 (`wait-for-curator 1` expected,
`review-for-milestone 2` derived: R40-ORDER). After the carry: [X1] 4200 of 4200 fields equal over nine shapes (two
added: two runs that each need a review, N; a two-review tested_result then an attempt-branch milestone, J), [Q5]
"repeated" equal on 700 of 700.

**Mutations** (`x1-mutations.py`, each one-line error run against [X1], [N12] and [N14]): M1-M8 (round 39) all caught;
M9 R40-ORDER off for a first-unmet act, M10 R40-ORDER off for a gating act, M11 J off, M12 J ignores `need`, M14 J/N off
in the attempt branch, M15 N offers the first answered run only, M17 K off: caught. M13 (J/N off in the open branch) and
M16 (`exclude` ignored) are not caught, and cannot be by the triple: in the open branch the milestone's own
`review-for-milestone n` is pushed first, and both only add or drop later steps for the same milestone. They are kept
in the file so a reader sees that. The harness's check changed from "`# fail 1`" to "not `# fail 0`": with three tests
run, a mutation can fail two of them.

### (e) The demos and probe41

The 18 cases rebuilt by `build-demos.mjs` from the engine at d23d6ef are **byte-identical** to the committed ones (no
live row or packet in any case changes). Each demo's result and derived files are byte-identical across two runs. Every
hash differs from 3bd0e8b's, and only by four fields: `instrument_sha256` (the instrument changed), `rule_engine_commit`
(the pin), `values_sha256` (a demo's values carry the instrument's hash) and `derived_sha256` (the derived file carries
the first three). With those four set aside, every result and derived file equals 3bd0e8b's: same outcomes, rows,
verdicts and failures. The table, with both instruments' hashes, is `probes/demo-hashes-r42.txt` (script
`probes/demo-hashes-r42.py`).

probe41 (sha256 a1a103b1…1456, unchanged): output byte-identical for the 3bd0e8b instrument and this one, on Node 22 and
Node 24, twice each, in a fresh directory each time (output sha256 20b350ef9538e73aadd7507d0855ac28d1729095defecf404928023a05205aec): F5, F6
INCONCLUSIVE; zero PASS; F7 INCONCLUSIVE (CL11); F8 PASS (CL13); F9a INCONCLUSIVE; F9b, F9c refused (CL12).

### (c) The live probe (16 Dec 2026, engine 2026.12.16+d23d6ef)

TEST-ONLY values `live-test/values-live-d23d6ef.TEST-ONLY.json` (builder-chosen, not the curator's): seven problems,
the four open ones, Problem 6 and one more solved, and one retired; `schema_validation` "repeated",
`fetch_event_commits` "no" (the rule derives nothing from commits). `node scripts/lsr-001.mjs live-test --values
<that file> --out <result>`, twice, then `live-test/x1-live-r42.TEST-ONLY.mjs <result>`, which reads the sealed
derived file (its sha256 checked against the result) and the live index once and prints rule/3 | packet | index row.

| Run | Started (UTC) | Outcome | Fields | rule/3 = packet = index row | CL9 same state | CL10 re-read same |
|---|---|---|---|---|---|---|
| 1 | 21:49:19, 4 min 7 s | **PASS** | 21 of 21 EQUAL | 21 of 21 | 7 of 7 | 7 of 7 |
| 2 | 21:53:26, 1 min 27 s | **INCONCLUSIVE** (CL13): `OMN-WORK-1797192734308-6fc54433` absent from that read of the live index | 21 of 21 EQUAL | 21 of 21 (index read again by the script) | 7 of 7 | 7 of 7 |

The two derived files are byte-identical (sha256 0278eded7903db182cb4a9b9b07b8c89ae265426d4ec5c4b813b27e3209a94e9).
Result files: run 1 447635dc…fa97, run 2 d33368f3…94e9. The live states are wait-for-curator (four open problems) and
read-closing-record (three closed); none of them is a J, K, N or R40-ORDER state, so the live probe checks the plumbing
and the common states, and [X1] and [N12]/[N14] check the carried rules.

Run 2 is CL13 working as registered. Six more reads of the index straight after listed all 13 problems. The engine's
`loadPublicWork` (`api/_work-store.js` at d23d6ef) treats a failed storage read as a non-public record
(`readIntact`: `catch { return null; }`) and the problem is then left out of that response without a word, so a
sampled problem can drop out of one read by chance. The result does not record the index read (no hash, no list of
ids), so afterwards the INCONCLUSIVE cannot be inspected beyond its reason line. Both are NOTEs for the values sheet and
for a later instrument or engine change, not changed here (this commit changes rule/3 only).

A full probe of all 13 problems was started first and stopped by me after 30 minutes: 13 events views and 700 footprint
reads, one after another, at 0.2 to 4 s each. Not a result; its values file was narrowed to the seven above.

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
| 7 | `GET /api/open-work?id=<id>` (snapshot packet) | after the seal | **the compared live values** (CL13) and the history CL9 checks | CL9: the packet's problem revision and seal equal the derived ones, and its history lists exactly the derived event ids with the same kind, time and revision. Values and history are the same read. B2: each compared field is in the engine's shape, else INCONCLUSIVE before comparison |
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
