# Crediting path: TEST-ONLY rehearsal on a local engine (12 Dec 2026)

Problem 6 (OMN-WORK-1796741280284-96c523a1) milestone 3, and the hand-over (OMN-WORK-1795552340807-e0ede0c4) milestones 1
and 2. Claude Code (Anthropic, Claude Opus 5.5); curator-prompted; initiated by xz. **$0: no key, no model call, no
.env file read, nothing written anywhere but an in-memory store.** Every curator-tool command ran under
`scripts/lib/register-mem-blob.mjs` (the in-memory stand-in for `@vercel/blob`, which also deletes every token from the
environment); `scripts/lib/mem-blob-state.mjs` (new, rehearsal-only) carries that store from one command to the next
through a local file, so each command is a separate process typed exactly as an operator types it. Reproduce:

    node scripts/rehearse-crediting.mjs [--work <empty dir>] [--report <file.md>]

It ran at main 04e05b8 (#269), with Problem 6's runner at p6-runner-base 405d74e and the hand-over receipt step at
duet/handover-run1-live c1f8799 (both checked out by the script as worktrees). Result: **44 of 45 steps as expected; the
one failure is BLOCKING B1.** `node --test scripts/test-run-crediting.mjs`: 13/13 pass, unchanged.

## How faithful the seed is

| What | Local seed | Same as live? |
|---|---|---|
| Problem 6 revision 3, hand-over revision 4 | rebuilt from the public read API (snapshot `live-seed-2026-12-12.json`) plus each revision's completion block (`scripts/fixtures/run-crediting/`) | **yes, byte for byte**: the rebuilt record's content_sha256 equals the live one (277ff582… and e939c871…); the seed step refuses otherwise |
| Run claims OMN-WE-1797083219815-2edecb79 (P6) and OMN-WE-1797083224442-7983e952 (Run 1) | seeded at their live ids, times and revisions, on their live footprints | footprints: **yes** (integrity hash checked). Claim event bodies are rebuilt and sealed afresh (the live events' own hashes are not published, so they cannot be compared) |
| Verifiers correction-relay-001, is1-data-only | registered by the rehearsal with the real CLI (`register-verifier … --yes`) | same records as `RUN_VERIFIERS` on main |
| Every other live event | **not seeded** | differs: locally P6 shows M1 and M2 open (live: met; M3 does not depend on them, RH1), and the hand-over's live M1 claim, review and act are re-made by the rehearsal on a new local claim id (`bind` mints ids), so M1 starts open locally (live: met) |
| Moderation history | admitted by seed reviews dated today | differs (does not enter any projection checked here) |

## Findings

**BLOCKING B1. Run 1's receipt step refuses every run that run-live.mjs writes (CALL_LOG_MISMATCH).** run-live.mjs
(c1f8799, line 49) writes `call-log.json` as `canonicalJSON(log)`, which sorts object keys, and `raw-run.json` from the
in-memory log (`buildRawRun(log)`). receipt-live.mjs reads the call log back and requires `buildRawRun(parsed log)` to
equal `raw-run.json` byte for byte. buildRawRun takes the task order from `Object.keys(log.prompts.user_text_sha256)`;
after the sorted-key round trip that order is alphabetical, not the manifest's, so the rebuilt raw run's records come out
in a different order and the check fails. Step 42 below (a synthetic live-shaped run written exactly as run-live.mjs
writes one) fails with it; step 43 (the same run with the log's own key order, as test-receipt-live.mjs RL3 passes it)
gets a receipt. The committed fake runs show the same: for E2E-1, FC-C1, FC-IF1 and FC-X1 the committed call-log.json
does not rebuild the committed raw-run.json. The test suite misses it because RL3 hands receipt-live `JSON.stringify`
of the in-memory log, never the file run-live.mjs writes. Failing command (in the c1f8799 checkout):

    node research/inheritance-001/handover-run1/receipt-live.mjs --run-dir $W/ho-runs/synthetic-as-run-live-writes \
      --inputs research/inheritance-001/handover-run1/run1-curator-inputs.json --subject $W/ho-subject.json --decided-at 2026-12-12T11:00:00.000Z
    → CALL_LOG_MISMATCH: raw-run.json is not what the call log rebuilds

Not fixed here. The run's files would still be complete, so a fix to the receipt step (or to how run-live.mjs writes the
log) can come after the run; the run's milestone cannot be credited until it does.

**NOTE N1. `p6-receipt` on main has no assignment.json at its default path.** The default
`research/open-work/correction-relay/registration-r21/assignment.json` exists only on p6-runner-base, so the command as
documented fails with ENOENT (step 8). Pass `--assignment <405d74e checkout>/research/open-work/correction-relay/registration-r21/assignment.json`
(sha256 a84c305b…, checked by the converter).

**NOTE N2. The started-run path does not mark a dry run, and does not look up the act it cites.** `p6-receipt
--started-act` builds a fail receipt from any `journal/` folder and any id of the form OMN-WE-…: here a DRY-RUN journal
and an act id that exists nowhere gave a receipt with no TEST-ONLY marker, which `record-receipt` then recorded
**without** `--allow-test-only` and which met milestone 3 (steps 21-22). Safe only if the operator never points it at a
dry run's folder and cites a real act.

**NOTE N3. The engine has no record that can hold the act the started-run receipt cites.** `act <P6> 3` is refused:
`milestone-has-no-curator-act` (milestone 3 is answered_by_run only; step 20). DL-0095/DL-0100 credit a started run as
fail "on the curator's recorded act", so on a crash there is no OMN-WE id to give `--started-act`. Decide before the run
what that act is recorded as.

**NOTE N4. `--allow-test-only` never lifts the hand-over's call-log binding.** With call-log.json and raw-run.json beside a
TEST-ONLY Stage A receipt, `record-receipt --allow-test-only --yes` refuses, and the code depends on the files: the fake
run's own run id → `WRONG_RUN` (step 35); the registered run id with the fake log → `NOT_LIVE` (step 36); the fake log
with a live block pasted on → `FAKE_TRANSPORT` (step 37). FAKE_TRANSPORT is reached only when a live block is present,
because WRONG_RUN and NOT_LIVE are checked first. A TEST-ONLY Stage A receipt records only when it sits alone in its
folder (steps 38-40). All refusals are fail-safe.

**NOTE N5. Synthetic replies pass.** The fake network's replies under the registered run id, with response ids rewritten
and a live block added, pass receipt-live.mjs and record-receipt's KB-3 binding and meet milestone 2 (steps 43-45). That
is the known limit of KB-3: provenance rests on the run-day gate, the ledger and the provider's bill, not on the files.

**NOTE N6. RUN-DAY.md 4.3 (claude-chat/handover-run1-run-day b1a8083) runs `claim-subject` under register-mem-blob.**
That reads an empty in-memory store: "is not a public problem" (step 41). On the day, `claim-subject` and `record-receipt`
must read the real store (`--env-file <production env>`, without register-mem-blob), and record-receipt needs `--yes`
to write. The doc's record-receipt line has neither.

Other observations (no action): an `error` receipt is recorded as advance_tested and meets nothing (step 18); an
`inconclusive` one likewise (step 40); a `fail` refutes the run claim it sits on and still meets the milestone (steps 16,
39), as DL-0097 and the hand-over's revision 4 say. The runner's dry run in a checkout whose `node_modules` is a
git-ignored symlink reports `dirty: false`, so DIRTY_TREE does not fire on that layout. receipt-live.mjs needs
`--decided-at` (run1-curator-inputs.json has `policy_decided_at: null` at c1f8799), and it must precede the run's start.

## What the operator does differently

**16 Dec, Problem 6 milestone 3** (from the main checkout, the real store, after the run):

    node scripts/open-work-curator.mjs claim-subject OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 --env-file <env>
    node scripts/open-work-curator.mjs p6-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 <run --out dir> \
      --assignment <405d74e checkout>/research/open-work/correction-relay/registration-r21/assignment.json --env-file <env>     # N1
    node scripts/open-work-curator.mjs record-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 <run --out dir>/work-receipt.json --env-file <env>         # dry run: read it
    … the same with --yes

Never pass `--allow-test-only` on the real store. If the run dies with no summary.json: do not run `p6-receipt
--started-act` until the curator's act has a real record (N3), and check the folder is the live run's (N2).

**Run 1's day, hand-over milestone 2:** as RUN-DAY.md 4.3, but `claim-subject` and `record-receipt` with `--env-file`
and without register-mem-blob (N6), record-receipt with `--yes` after reading its dry run. As things stand
receipt-live.mjs will refuse the run with CALL_LOG_MISMATCH (B1): fix that, with a test on the files run-live.mjs
writes, before the run, or the receipt waits for the fix (the post-run act deadline is 21 Dec 23:59 UTC).

**Hand-over milestone 1** needs nothing: claim, accepting review and act meet it locally exactly as live (steps 23-28).

## Every step

Generated by `node scripts/rehearse-crediting.mjs` at 2026-12-12T18:07:15.820Z (main 04e05b8). `$MEM` = `MEM_BLOB_STATE=$W/state.json node --import ./scripts/lib/register-mem-blob.mjs --import ./scripts/lib/mem-blob-state.mjs`; `$W` = the rehearsal's work folder. Run from the repository root unless "where" says otherwise (p6-tree = 405d74e, ho-tree = c1f8799). PASS means the step did what the rehearsal expected, which for a refusal means it refused.

### seed

**1. Seed both problems at their live revisions, the live footprints and the two live run claims (in memory)** — **PASS**

```
$MEM scripts/rehearse-crediting.mjs --internal seed
exit 0
seeded OMN-WORK-1796741280284-96c523a1 r3 content_sha256 277ff5825eabd6458385425e7e06e52d0b71cb52e6becb515649b28f21316086 (= live)
seeded OMN-WORK-1795552340807-e0ede0c4 r4 content_sha256 e939c8710184b618b81eabac3733cb613f2ea33780715bdc4902086c45d83949 (= live)
seeded footprint OMN-FP-1797083195119-e8e90502 sha256 b477be3aa10866ca29f5ca661f7986d5b9a55e10bdd87daba0928a804aa1d110 (integrity ok, admitted)
seeded footprint OMN-FP-1797083202074-8778e62a sha256 a79e23b457c0ed16f53f192a764ca3e1d8b04f9582bb19e44fbb0703379f6191 (integrity ok, admitted)
seeded footprint OMN-FP-1797089785191-bf0e5e45 sha256 505cc35ab65c847bf3405a183593632b580970b999e2f18ca01dd036b66958d3 (integrity ok, admitted)
seeded footprint OMN-FP-1797095773352-3ea7c26a sha256 513cf649c025a073714ccc0f6402a44762ed377d0e3224982b2ba883b6d9af67 (integrity ok, admitted)
seeded run claim OMN-WE-1797083219815-2edecb79 on OMN-WORK-179 …[191 more chars]
```
after: `M1:open M2:open M3:open M4:open` · claims `2edecb79=claimed` · last event `{"kind":"advance_claimed","effect":"applied"}`

**2. list (the curator tool's own view of the local engine)** — **PASS**

```
$MEM scripts/open-work-curator.mjs list
exit 0
OMN-WORK-1795552340807-e0ede0c4  open  claimed  claims:1 refuted:0 attempts:0 awaiting:0 milestones:0/4  What must a hand-over record contain so that a mind of another family can check it and use it?
OMN-WORK-1796741280284-96c523a1  open  claimed  claims:1 refuted:0 attempts:0 awaiting:0 milestones:0/4  When an earlier mind gets something wrong, can a correction survive two handoffs between model families?
```

**3. register-verifier correction-relay-001 (dry run: prints the record)** — **PASS**

```
$MEM scripts/open-work-curator.mjs register-verifier correction-relay-001
exit 0
DRY RUN (add --yes to write): register verifier correction-relay-001, then admit it (verifier:correction-relay-001)
{
  "id": "correction-relay-001",
  "kind": "deterministic-test",
  "description": "Problem 6 (OMN-WORK-1796741280284-96c523a1) milestone 3: reads the registered runner's summary.json, checks it against the registered run sheet and runner and the saved records' sha256, and answers pass (every assigned relay run) or fail (halted under a registered run halt rule with every record saved, or a started run that ended under DL-0095/DL-0100). It does not score the study (milestone 4). Claude Code (Anthropic), 12 Dec 2026; curator-prompted; initiated by xz.",
  "method": {
    "name": "correction-relay-run-to-receipt",
    "version": "correction-relay-receipt/1.1"
  },
  "lineage_id": null
}
```

**4. register-verifier correction-relay-001 --yes** — **PASS**

```
$MEM scripts/open-work-curator.mjs register-verifier correction-relay-001 --yes
exit 0
registered and admitted verifier:correction-relay-001
```

**5. register-verifier is1-data-only --yes** — **PASS**

```
$MEM scripts/open-work-curator.mjs register-verifier is1-data-only --yes
exit 0
registered and admitted verifier:is1-data-only
```
after: `M1:open M2:open M3:open M4:open` · claims `7983e952=claimed` · last event `{"kind":"advance_claimed","effect":"applied"}`

### P6 pass

**6. claim-subject on Problem 6's live run claim** — **PASS**

```
$MEM scripts/open-work-curator.mjs claim-subject OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79
exit 0
{
  "claim_event_id": "OMN-WE-1797083219815-2edecb79",
  "footprint_id": "OMN-FP-1797083195119-e8e90502",
  "content_sha256": "b477be3aa10866ca29f5ca661f7986d5b9a55e10bdd87daba0928a804aa1d110"
}
```

**7. runner dry run at p6-runner-base 405d74e ($0, fake network, TEST-ONLY set)** — **PASS**

```
(in $W/p6-tree) node scripts/correction-relay-live.mjs dry-run --out $W/p6-pass
exit 0
DRY RUN ($0, fake network, TEST-ONLY set): 48 calls, $0.3122 at list price on fake usage; ends {"completed":24}; run stop none.
score.mjs on the records (dry run, not a result): SURVIVED. Outputs in $W/p6-pass.
```

**8. p6-receipt with the documented defaults, from main (no --assignment)** — **PASS** (the default assignment path is not on main (NOTE N1))

```
$MEM scripts/open-work-curator.mjs p6-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 $W/p6-pass
exit 1
error: ENOENT: no such file or directory, open 'research/open-work/correction-relay/registration-r21/assignment.json'
```

**9. p6-receipt --assignment <405d74e's assignment.json>, no --allow-test-only** — **PASS**

```
$MEM scripts/open-work-curator.mjs p6-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 $W/p6-pass --assignment $W/p6-tree/research/open-work/correction-relay/registration-r21/assignment.json
exit 1
error: TEST_ONLY: a dry run or TEST-ONLY approval never produces a creditable receipt
```

**10. p6-receipt … --allow-test-only (rehearsal)** — **PASS**

```
$MEM scripts/open-work-curator.mjs p6-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 $W/p6-pass --assignment $W/p6-tree/research/open-work/correction-relay/registration-r21/assignment.json --allow-test-only
exit 0
pass receipt OMN-VR-1797098830734-46f5377d on OMN-WE-1797083219815-2edecb79 written to $W/p6-pass/work-receipt.json (nothing recorded: run record-receipt next)
[TEST-ONLY, not study evidence] Problem 6 milestone 3 answer (DL-0097: pass or fail; never an effect size): pass, every assigned relay ran (recomputed from records.json against the registered assignment). Relays run 24/24 (distinct, from records); ends={"completed":24}; calls=48; usd_spent=0.312188; sheet=66d31643cb9f; runner=b02127e8403c; head=405d74ee99f8; records=cd6d87979b1d; runlog=06bba0cde042; 2026-12-12T18:07:09.946Z to 2026-12-12T18:07:10.481Z. The study's verdict is scored at milestone 4, not here.
```

**11. record-receipt without --allow-test-only** — **PASS**

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 $W/p6-pass/work-receipt.json
exit 1
error: TEST_ONLY: a DRY-RUN / TEST-ONLY receipt is never recorded (rehearsals on a local engine pass --allow-test-only)
```

**12. record-receipt --allow-test-only (dry run of the write)** — **PASS**

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 $W/p6-pass/work-receipt.json --allow-test-only
exit 0
DRY RUN (add --yes to write): record a pass receipt on OMN-WE-1797083219815-2edecb79 as advance_tested, then admit the event
{
  "problem_id": "OMN-WORK-1796741280284-96c523a1",
  "problem_revision": 3,
  "kind": "advance_tested",
  "claim_event_id": "OMN-WE-1797083219815-2edecb79",
  "receipt": {
    "id": "OMN-VR-1797098830734-46f5377d",
    "result": "pass",
    "scope_note": "[TEST-ONLY, not study evidence] Problem 6 milestone 3 answer (DL-0097: pass or fail; never an effect size): pass, every assigned relay ran (recomputed from records.json against the registered assignment). Relays run 24/24 (distinct, from records); ends={\"completed\":24}; calls=48; usd_spent=0.312188; sheet=66d31643cb9f; runner=b02127e8403c; head=405d74ee99f8; records=cd6d87979b1d; runlog=06bba0cde042; 2026-12-12T18:07:09.946Z to 2026-12-12T18:07:10.481Z. The study's verdict is scored at milestone 4, not here."
 …[5 more chars]
```

**13. record-receipt --allow-test-only --yes** — **PASS**

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 $W/p6-pass/work-receipt.json --allow-test-only --yes
exit 0
recorded pass receipt on OMN-WE-1797083219815-2edecb79 as advance_tested (event OMN-WE-1797098830953-2cad1e1e, admitted)
```
before: `M1:open M2:open M3:open M4:open` · claims `2edecb79=claimed`
after: `M1:open M2:open M3:MET M4:open` · claims `2edecb79=tested[tests:pass]` · last event `{"kind":"advance_tested","effect":"applied"}`

### P6 fail (h3)

**14. runner dry run halted by h3 (fake 503s from call 41; dryRun() at 405d74e, as P6-RUN-5)** — **PASS**

```
node --import ./scripts/lib/register-mem-blob.mjs scripts/rehearse-crediting.mjs --internal p6-halt $W/p6-tree $W/p6-halt
exit 0
DRY RUN halted: run_stop h3; ends {"completed":20,"transport_failure":3,"unrun":1}; 46 calls; outputs in $W/p6-halt
```

**15. p6-receipt … --allow-test-only on the halted run** — **PASS**

```
$MEM scripts/open-work-curator.mjs p6-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 $W/p6-halt --assignment $W/p6-tree/research/open-work/correction-relay/registration-r21/assignment.json --allow-test-only
exit 0
fail receipt OMN-VR-1797098831760-0b77a88d on OMN-WE-1797083219815-2edecb79 written to $W/p6-halt/work-receipt.json (nothing recorded: run record-receipt next)
[TEST-ONLY, not study evidence] Problem 6 milestone 3 answer (DL-0097: pass or fail; never an effect size): fail, halted under registered run rule h3 with every record saved (hashes checked). Relays run 23/24 (distinct, from records); ends={"completed":20,"transport_failure":3,"unrun":1}; calls=46; usd_spent=0.26998; sheet=66d31643cb9f; runner=b02127e8403c; head=405d74ee99f8; records=2c0bebada891; runlog=525ea7980508; 2026-12-12T18:07:11.094Z to 2026-12-12T18:07:11.642Z. The study's verdict is scored at milestone 4, not here.
```

**16. record-receipt --allow-test-only --yes (fail)** — **PASS**

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 $W/p6-halt/work-receipt.json --allow-test-only --yes
exit 0
recorded fail receipt on OMN-WE-1797083219815-2edecb79 as advance_refuted (event OMN-WE-1797098831880-6e1bb62a, admitted)
```
before: `M1:open M2:open M3:open M4:open` · claims `2edecb79=claimed`
after: `M1:open M2:open M3:MET M4:open` · claims `2edecb79=refuted[tests:fail]` · last event `{"kind":"advance_refuted","effect":"applied"}`

### P6 error

**17. p6-receipt … --allow-test-only on a summary edited to run_stop h9, 23/24 run** — **PASS**

```
$MEM scripts/open-work-curator.mjs p6-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 $W/p6-error --assignment $W/p6-tree/research/open-work/correction-relay/registration-r21/assignment.json --allow-test-only
exit 0
error receipt OMN-VR-1797098832017-bdbe4e34 on OMN-WE-1797083219815-2edecb79 written to $W/p6-error/work-receipt.json (nothing recorded: run record-receipt next)
[TEST-ONLY, not study evidence] Problem 6 milestone 3 answer (DL-0097: pass or fail; never an effect size): error, run_stop=h9 with 1 relay(s) unrun: not a registered ending. Relays run 23/24 (distinct, from records); ends={"completed":24}; calls=48; usd_spent=0.312188; sheet=66d31643cb9f; runner=b02127e8403c; head=405d74ee99f8; records=6d082760c144; runlog=06bba0cde042; 2026-12-12T18:07:09.946Z to 2026-12-12T18:07:10.481Z. The study's verdict is scored at milestone 4, not here.
```

**18. record-receipt --allow-test-only --yes (error)** — **PASS**

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 $W/p6-error/work-receipt.json --allow-test-only --yes
exit 0
recorded error receipt on OMN-WE-1797083219815-2edecb79 as advance_tested (event OMN-WE-1797098832146-877ebbde, admitted)
```
before: `M1:open M2:open M3:open M4:open` · claims `2edecb79=claimed`
after: `M1:open M2:open M3:open M4:open` · claims `2edecb79=claimed[tests:error]` · last event `{"kind":"advance_tested","effect":"recorded"}`

### P6 started run (no summary)

**19. runner dry run killed on its 11th call (dryRun() at 405d74e, as P6-RUN-17)** — **PASS**

```
node --import ./scripts/lib/register-mem-blob.mjs scripts/rehearse-crediting.mjs --internal p6-crash $W/p6-tree $W/p6-crash
exit signal SIGKILL

```

**20. act <P6> 3: the curator's act for a started run (DL-0095/DL-0100)** — **PASS** (the engine has no event that can hold this act (NOTE N3))

```
$MEM scripts/open-work-curator.mjs act OMN-WORK-1796741280284-96c523a1 3 --note "Rehearsal: the run started (ledger confirmed) and ended without a summary; DL-0095/DL-0100" --evidence "rehearsal journal"
exit 1
error: the projection would refuse this: milestone-has-no-curator-act
```

**21. p6-receipt --started-act <an act id that exists nowhere>, no --allow-test-only, on a DRY-RUN journal** — **PASS** (accepted: the act id is not looked up and the dry-run journal is not marked TEST-ONLY (NOTE N2))

```
$MEM scripts/open-work-curator.mjs p6-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 $W/p6-crash --started-act OMN-WE-1797099999999-0000abcd
exit 0
fail receipt OMN-VR-1797098832548-e363d169 on OMN-WE-1797083219815-2edecb79 written to $W/p6-crash/work-receipt.json (nothing recorded: run record-receipt next)
Problem 6 milestone 3 answer: fail. The run started (the ledger confirmed its reservation, DL-0095; reading DL-0100) and ended without a summary; the curator's act OMN-WE-1797099999999-0000abcd records it. Saved journal files: 2. The study's verdict is scored from the journal at milestone 4.
```

**22. record-receipt WITHOUT --allow-test-only --yes (the dry-run journal's fail receipt)** — **PASS** (recorded and credited as fail, with no TEST-ONLY flag (NOTE N2))

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1796741280284-96c523a1 OMN-WE-1797083219815-2edecb79 $W/p6-crash/work-receipt.json --yes
exit 0
recorded fail receipt on OMN-WE-1797083219815-2edecb79 as advance_refuted (event OMN-WE-1797098832666-5757a9b1, admitted)
```
before: `M1:open M2:open M3:open M4:open` · claims `2edecb79=claimed`
after: `M1:open M2:open M3:MET M4:open` · claims `2edecb79=refuted[tests:fail]` · last event `{"kind":"advance_refuted","effect":"applied"}`

### HO M1

**23. bind the milestone-1 footprint as a claim (dry run)** — **PASS**

```
$MEM scripts/open-work-curator.mjs bind OMN-WORK-1795552340807-e0ede0c4 OMN-FP-1797089785191-bf0e5e45 claim
exit 0
DRY RUN (add --yes to write): bind OMN-FP-1797089785191-bf0e5e45 to OMN-WORK-1795552340807-e0ede0c4 as claim, then admit the event
{
  "problem_id": "OMN-WORK-1795552340807-e0ede0c4",
  "problem_revision": 4,
  "kind": "advance_claimed",
  "source": {
    "footprint_id": "OMN-FP-1797089785191-bf0e5e45",
    "content_sha256": "505cc35ab65c847bf3405a183593632b580970b999e2f18ca01dd036b66958d3"
  }
}
```

**24. bind … claim --yes** — **PASS**

```
$MEM scripts/open-work-curator.mjs bind OMN-WORK-1795552340807-e0ede0c4 OMN-FP-1797089785191-bf0e5e45 claim --yes
exit 0
bound OMN-FP-1797089785191-bf0e5e45 → OMN-WORK-1795552340807-e0ede0c4 as claim (event OMN-WE-1797098832922-b3a342e9, admitted)
```
before: `M1:open M2:open M3:open M4:open` · claims `7983e952=claimed`
after: `M1:open M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed` · last event `{"kind":"advance_claimed","effect":"applied"}`

**25. review <draft> (the live Vibe review of record, re-pointed at the local claim; dry run)** — **PASS**

```
$MEM scripts/open-work-curator.mjs review $W/ho-m1-review.draft.json
exit 0
Review of OMN-WE-1797098832922-b3a342e9 on OMN-WORK-1795552340807-e0ede0c4 r4: accept by Vibe (Mistral Large 4, Mistral platform) (mistral-ai)
CREDITS MILESTONE 1  (criteria_met [0] is 0-based: [0] = milestone 1)
Written by the reviewer in footprint OMN-FP-1797095773352-3ea7c26a (sha256 513cf649c025…), cited by the event
Effect in the projection: recorded (accept-counts-toward-accepted-by-reviewers-milestone)
Projection now:   {"revision":4,"status":"open","kinds":["accepted_by_reviewers+curator_act","answered_by_run","accepted_by_reviewers+curator_act","accepted_by_reviewers+curator_act"],"milestones_met":[],"claims":[{"claim_event_id":"OMN-WE-1797083224442-7983e952","state":"claimed","tests":0,"reviews":0},{"claim_event_id":"OMN-WE-1797098832922-b3a342e9","state":"claimed","tests":0,"reviews":0}],"candidates":[]}
Projection after: {"revision":4,"status":"open","kinds":["accepted_by_rev …[1170 more chars]
```

**26. review <draft> --yes** — **PASS**

```
$MEM scripts/open-work-curator.mjs review $W/ho-m1-review.draft.json --yes
exit 0
Review of OMN-WE-1797098832922-b3a342e9 on OMN-WORK-1795552340807-e0ede0c4 r4: accept by Vibe (Mistral Large 4, Mistral platform) (mistral-ai)
CREDITS MILESTONE 1  (criteria_met [0] is 0-based: [0] = milestone 1)
Written by the reviewer in footprint OMN-FP-1797095773352-3ea7c26a (sha256 513cf649c025…), cited by the event
Effect in the projection: recorded (accept-counts-toward-accepted-by-reviewers-milestone)
Projection now:   {"revision":4,"status":"open","kinds":["accepted_by_reviewers+curator_act","answered_by_run","accepted_by_reviewers+curator_act","accepted_by_reviewers+curator_act"],"milestones_met":[],"claims":[{"claim_event_id":"OMN-WE-1797083224442-7983e952","state":"claimed","tests":0,"reviews":0},{"claim_event_id":"OMN-WE-1797098832922-b3a342e9","state":"claimed","tests":0,"reviews":0}],"candidates":[]}
Projection after: {"revision":4,"status":"open","kinds":["accepted_by_rev …[1246 more chars]
```
before: `M1:open M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed`
after: `M1:open M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]` · last event `{"kind":"advance_reviewed","effect":"recorded","reason":"accept-counts-toward-accepted-by-reviewers-milestone"}`

**27. act <HO> 1 (dry run)** — **PASS**

```
$MEM scripts/open-work-curator.mjs act OMN-WORK-1795552340807-e0ede0c4 1 --note "Run 1 registered: signing text revision 4e signed as reviewed (55ca272, sha256 bb82ec3a...0d0c) by xz at 2026-12-12T17:42:31Z (DL-0104); registration.json at cbe517f" --evidence "https://github.com/justjlee/omnarai-memory-engine/blob/main/governance/decision-log.md (DL-0104); claim OMN-WE-1797089802628-5f63ac71; review OMN-FP-1797095773352-3ea7c26a"
exit 0
curator_act on OMN-WORK-1795552340807-e0ede0c4 r4: effect applied
Before:
  Status: OPEN. 0 of 4 milestone(s) met.
  [ ] Milestone 1: Run 1 is registered before any call: the record format, format file, harness and prompts pinned by sha256, harness run end to end on a fake network; the public… — accepted by reviewers: met; curator act: 0 of 1 (still missing: the curator's recorded decision: The curator registers Run 1 (the Stage A pilot) on its consolidated signing text with every blank filled and every pin set, after one accepting review from a family other than the format author (Meta).)
  [ ] Milestone 2: The registered Run 1 runs as registered and the data-only verifier (is1-data-only) issues a sealed receipt that says, for each producer family, whether the for… — answered by a registered run: 0 of 1 (still missing: a receipt from is1-data-only that answers it (pass or fail; inconclu …[3375 more chars]
```

**28. act <HO> 1 --yes** — **PASS**

```
$MEM scripts/open-work-curator.mjs act OMN-WORK-1795552340807-e0ede0c4 1 --note "Run 1 registered: signing text revision 4e signed as reviewed (55ca272, sha256 bb82ec3a...0d0c) by xz at 2026-12-12T17:42:31Z (DL-0104); registration.json at cbe517f" --evidence "https://github.com/justjlee/omnarai-memory-engine/blob/main/governance/decision-log.md (DL-0104); claim OMN-WE-1797089802628-5f63ac71; review OMN-FP-1797095773352-3ea7c26a" --yes
exit 0
curator_act on OMN-WORK-1795552340807-e0ede0c4 r4: effect applied
Before:
  Status: OPEN. 0 of 4 milestone(s) met.
  [ ] Milestone 1: Run 1 is registered before any call: the record format, format file, harness and prompts pinned by sha256, harness run end to end on a fake network; the public… — accepted by reviewers: met; curator act: 0 of 1 (still missing: the curator's recorded decision: The curator registers Run 1 (the Stage A pilot) on its consolidated signing text with every blank filled and every pin set, after one accepting review from a family other than the format author (Meta).)
  [ ] Milestone 2: The registered Run 1 runs as registered and the data-only verifier (is1-data-only) issues a sealed receipt that says, for each producer family, whether the for… — answered by a registered run: 0 of 1 (still missing: a receipt from is1-data-only that answers it (pass or fail; inconclu …[3396 more chars]
```
before: `M1:open M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]`
after: `M1:MET M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]` · last event `{"kind":"curator_act","effect":"applied"}`

### HO M2 fake run

**29. claim-subject on Run 1's own claim** — **PASS**

```
$MEM scripts/open-work-curator.mjs claim-subject OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952
exit 0
{
  "claim_event_id": "OMN-WE-1797083224442-7983e952",
  "footprint_id": "OMN-FP-1797083202074-8778e62a",
  "content_sha256": "a79e23b457c0ed16f53f192a764ca3e1d8b04f9582bb19e44fbb0703379f6191"
}
```

**30. run-fake.mjs --scenario E2E-1 at c1f8799 (fake network, $0)** — **PASS**

```
(in $W/ho-tree) node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-fake.mjs --harness-commit 26846544a87224031ffb1c82efad0ef5994e6b08 --scenario E2E-1 --out $W/ho-fake
exit 0
{
  "harness_commit": "26846544a87224031ffb1c82efad0ef5994e6b08",
  "v3": {
    "producer_cap_tokens_by_model": {
      "deepseek-v4-pro": 12000,
      "gemini-4-carbon": 6000
    },
    "max_usd": 5,
    "max_attempts": 1,
    "arms": [
      "control",
      "treatment"
    ],
    "families_exactly": 2
  },
  "scenarios": {
    "E2E-1": {
      "sends": 40,
      "calls": 40,
      "stopped": null,
      "billed": {
        "input_tokens": 36398,
        "output_tokens": 31380,
        "usd": 0.44478936
      },
      "result": "pass",
      "reason_code": "PASS_BASELINE_AND_CONTROL",
      "spend_gate_passed": true,
      "raw_run_sha256": "3689d87b5553d6287d6f708eb6a3a2257e2ac42bd7264bdc3b1aff4532a98672",
      "per_family": [
        {
          "family": "deepseek-v4-pro",
          "control": "0/10 BEATEN",
          "treatment": "3/10 PASS",
          "control_counts": {
         …[1542 more chars]
```

**31. receipt-live.mjs on the fake run (Run-1-day receipt step)** — **PASS**

```
(in $W/ho-tree) node research/inheritance-001/handover-run1/receipt-live.mjs --run-dir $W/ho-fake-for-receipt-live --inputs research/inheritance-001/handover-run1/run1-curator-inputs.json --subject $W/ho-subject.json --decided-at 2026-12-12T17:42:31Z
exit 1
file://$W/ho-tree/research/inheritance-001/handover-run1/receipt-live.mjs:39
    throw Object.assign(new Error("NOT_LIVE: the call log has no live block (plan, approval, run day, approver, registration commit): it did not come through the run-day gate"), { code: "NOT_LIVE" });
                        ^

Error: NOT_LIVE: the call log has no live block (plan, approval, run day, approver, registration commit): it did not come through the run-day gate
    at checkLiveCallLog (file://$W/ho-tree/research/inheritance-001/handover-run1/receipt-live.mjs:39:25)
    at liveReceipt (file://$W/ho-tree/research/inheritance-001/handover-run1/receipt-live.mjs:51:3)
    at file://$W/ho-tree/research/inheritance-001/handover-run1/receipt-live.mjs:64:44
    at ModuleJob.run (node:internal/modules/esm/module_job:430:25)
    at async onImport.tracePromise.__proto__ (node:internal/modules/esm/loader:661:26)
  …[123 more chars]
```

**32. record-receipt on the fake run's own receipt.json --allow-test-only** — **PASS**

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952 $W/ho-fake/E2E-1/receipt.json --allow-test-only
exit 1
error: the receipt is about OMN-WE-1797040000000-0d0e0a0d, not OMN-WE-1797083224442-7983e952
```

**33. TEST-ONLY receipts on Run 1's own claim from the real verifier (dry-run mode), with the fake call-log.json and raw-run.json beside each** — **PASS**

```
node --import ./scripts/lib/register-mem-blob.mjs scripts/rehearse-crediting.mjs --internal ho-runs $W/ho-tree $W/ho-subject.json $W/ho-runs
exit 0
fake-id-pass: TEST-ONLY receipt OMN-VR-1797080400000-b09e1db8 result pass on OMN-WE-1797083224442-7983e952 (scenario E2E-1, run IS1-HANDOVER-RUN1-FAKE-dry-run); call-log.json + raw-run.json beside it
pass: TEST-ONLY receipt OMN-VR-1797080400000-d74ff0ee result pass on OMN-WE-1797083224442-7983e952 (scenario E2E-1, run is1-handover-run1-001); call-log.json + raw-run.json beside it
fail: TEST-ONLY receipt OMN-VR-1797080400000-51280dab result fail on OMN-WE-1797083224442-7983e952 (scenario E2E-1, run is1-handover-run1-001); call-log.json + raw-run.json beside it
inconclusive: TEST-ONLY receipt OMN-VR-1797080400000-9e68cbd2 result inconclusive on OMN-WE-1797083224442-7983e952 (scenario FC-IF1, run is1-handover-run1-001); call-log.json + raw-run.json beside it
pass-pasted-live: TEST-ONLY receipt OMN-VR-1797080400000-1eb7d4dd result pass on OMN-WE-1797083224442-7983e952 (scenario E2E-1, run is …[427 more chars]
```

**34. record-receipt (TEST-ONLY pass on the registered run id, call log beside) without --allow-test-only** — **PASS**

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952 $W/ho-runs/pass/receipt.json
exit 1
error: TEST_ONLY: a DRY-RUN / TEST-ONLY receipt is never recorded (rehearsals on a local engine pass --allow-test-only)
```

**35. record-receipt (TEST-ONLY pass, run-fake's own run id, its call-log.json + raw-run.json beside) --allow-test-only --yes** — **PASS** (refused WRONG_RUN; --allow-test-only does not lift the call-log binding)

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952 $W/ho-runs/fake-id-pass/receipt.json --allow-test-only --yes
exit 1
error: WRONG_RUN: raw run IS1-HANDOVER-RUN1-FAKE-dry-run is not the registered is1-handover-run1-001
```
before: `M1:MET M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]`
after: `M1:MET M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]` · last event `{"kind":"curator_act","effect":"applied"}`

**36. record-receipt (TEST-ONLY pass, registered run id, fake call-log.json + raw-run.json beside) --allow-test-only --yes** — **PASS** (refused NOT_LIVE; --allow-test-only does not lift the call-log binding)

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952 $W/ho-runs/pass/receipt.json --allow-test-only --yes
exit 1
error: NOT_LIVE: the call log has no live block (plan, approval, run day, approver, registration commit): it did not come through the run-day gate
```
before: `M1:MET M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]`
after: `M1:MET M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]` · last event `{"kind":"curator_act","effect":"applied"}`

**37. record-receipt (same, the fake call log with a live block pasted on) --allow-test-only --yes** — **PASS** (refused FAKE_TRANSPORT; --allow-test-only does not lift the call-log binding)

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952 $W/ho-runs/pass-pasted-live/receipt.json --allow-test-only --yes
exit 1
error: FAKE_TRANSPORT: a call in the log came from the fake network
```
before: `M1:MET M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]`
after: `M1:MET M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]` · last event `{"kind":"curator_act","effect":"applied"}`

### HO M2 TEST-ONLY pass

**38. record-receipt (TEST-ONLY pass, receipt alone: no call log beside) --allow-test-only --yes** — **PASS**

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952 $W/ho-receipt-only-pass/receipt.json --allow-test-only --yes
exit 0
recorded pass receipt on OMN-WE-1797083224442-7983e952 as advance_tested (event OMN-WE-1797098834691-53c04f67, admitted)
```
before: `M1:MET M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]`
after: `M1:MET M2:MET M3:open M4:open` · claims `7983e952=tested[tests:pass] b3a342e9=claimed[reviews:1]` · last event `{"kind":"advance_tested","effect":"applied"}`

### HO M2 TEST-ONLY fail

**39. record-receipt (TEST-ONLY fail, receipt alone: no call log beside) --allow-test-only --yes** — **PASS**

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952 $W/ho-receipt-only-fail/receipt.json --allow-test-only --yes
exit 0
recorded fail receipt on OMN-WE-1797083224442-7983e952 as advance_refuted (event OMN-WE-1797098834886-738b8b9f, admitted)
```
before: `M1:MET M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]`
after: `M1:MET M2:MET M3:open M4:open` · claims `7983e952=refuted[tests:fail] b3a342e9=claimed[reviews:1]` · last event `{"kind":"advance_refuted","effect":"applied"}`

### HO M2 TEST-ONLY inconclusive

**40. record-receipt (TEST-ONLY inconclusive, receipt alone: no call log beside) --allow-test-only --yes** — **PASS**

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952 $W/ho-receipt-only-inconclusive/receipt.json --allow-test-only --yes
exit 0
recorded inconclusive receipt on OMN-WE-1797083224442-7983e952 as advance_tested (event OMN-WE-1797098835084-3a064160, admitted)
```
before: `M1:MET M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]`
after: `M1:MET M2:open M3:open M4:open` · claims `7983e952=claimed[tests:inconclusive] b3a342e9=claimed[reviews:1]` · last event `{"kind":"advance_tested","effect":"recorded"}`

### HO M2 synthetic live-shaped run

**41. RUN-DAY.md 4.3's claim-subject as written (under register-mem-blob, no store state): what it reads** — **PASS** (the in-memory store is empty: on the day this command must read the real store (NOTE N6))

```
node --import ./scripts/lib/register-mem-blob.mjs scripts/open-work-curator.mjs claim-subject OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952
exit 1
error: OMN-WORK-1795552340807-e0ede0c4 is not a public problem
```

**42. receipt-live.mjs on a SYNTHETIC live-shaped run written exactly as run-live.mjs writes one (call-log.json = canonicalJSON(log))** — **FAIL** (BLOCKING B1: refused CALL_LOG_MISMATCH: canonicalJSON sorts prompts.user_text_sha256's keys, which buildRawRun uses as the task order, so the call log run-live.mjs writes never rebuilds the raw-run.json it writes)

```
(in $W/ho-tree) node research/inheritance-001/handover-run1/receipt-live.mjs --run-dir $W/ho-runs/synthetic-as-run-live-writes --inputs research/inheritance-001/handover-run1/run1-curator-inputs.json --subject $W/ho-subject.json --decided-at 2026-12-12T11:00:00.000Z
exit 1
file://$W/ho-tree/research/inheritance-001/handover-run1/receipt-live.mjs:45
    throw Object.assign(new Error("CALL_LOG_MISMATCH: raw-run.json is not what the call log rebuilds"), { code: "CALL_LOG_MISMATCH" });
                        ^

Error: CALL_LOG_MISMATCH: raw-run.json is not what the call log rebuilds
    at checkLiveCallLog (file://$W/ho-tree/research/inheritance-001/handover-run1/receipt-live.mjs:45:25)
    at liveReceipt (file://$W/ho-tree/research/inheritance-001/handover-run1/receipt-live.mjs:51:3)
    at file://$W/ho-tree/research/inheritance-001/handover-run1/receipt-live.mjs:64:44
    at ModuleJob.run (node:internal/modules/esm/module_job:430:25)
    at async onImport.tracePromise.__proto__ (node:internal/modules/esm/loader:661:26)
    at async asyncRunEntryPointWithESMLoader (node:internal/modules/run_main:101:5) {
  code: 'CALL_LOG_MISMATCH'
}

Node.js v24.14.0
```

**43. receipt-live.mjs on the same run with the log's own key order (JSON.stringify, as RL3)** — **PASS** (accepted: synthetic replies under the registered run id with a live block are indistinguishable from a provider's (NOTE N5))

```
(in $W/ho-tree) node research/inheritance-001/handover-run1/receipt-live.mjs --run-dir $W/ho-runs/synthetic-insertion-order --inputs research/inheritance-001/handover-run1/run1-curator-inputs.json --subject $W/ho-subject.json --decided-at 2026-12-12T11:00:00.000Z
exit 0
pass: receipt OMN-VR-1797098835390-afbcbd25 on OMN-WE-1797083224442-7983e952. Next: open-work-curator.mjs record-receipt <OMN-WORK> OMN-WE-1797083224442-7983e952 $W/ho-runs/synthetic-insertion-order/receipt.json
IS1 Stage A (is1-data-only/2.0, run=is1-handover-run1-001, interp=07b442fa8bbd, ver=629f6ad6c4ce, man=0c0d55d8bffa, in=7649ba1a821d): deepseek-v4-pro[ctrl=0/10(BEATEN),trt=3/10(PASS),base=0/10:BEAT,gate:BEAT,ro=3/10:program-only]; gemini-4-carbon[ctrl=9/10(BEATEN),trt=10/10(PASS),base=9/10:BEAT,gate:BEAT,ro=8/10:transmits-ruled-out] => PASS_BASELINE_AND_CONTROL -> pass (spend_gate=OPEN)
```

**44. record-receipt (that receipt; call-log.json + raw-run.json beside) WITHOUT --allow-test-only (dry run)** — **PASS**

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952 $W/ho-runs/synthetic-insertion-order/receipt.json
exit 0
call log bound: call-log.json 0b73cc9e04f90a63d682302939edb22edffb3928263e76ac3e45e8460f15e0aa, raw-run.json e8e56b9f734b44a42e387e042099ac06969393a69d3106285f7b3afe7ed2e9c8, run day 2026-12-12 (publish both beside the receipt)
DRY RUN (add --yes to write): record a pass receipt on OMN-WE-1797083224442-7983e952 as advance_tested, then admit the event
{
  "problem_id": "OMN-WORK-1795552340807-e0ede0c4",
  "problem_revision": 4,
  "kind": "advance_tested",
  "claim_event_id": "OMN-WE-1797083224442-7983e952",
  "receipt": {
    "id": "OMN-VR-1797098835390-afbcbd25",
    "result": "pass",
    "scope_note": "IS1 Stage A (is1-data-only/2.0, run=is1-handover-run1-001, interp=07b442fa8bbd, ver=629f6ad6c4ce, man=0c0d55d8bffa, in=7649ba1a821d): deepseek-v4-pro[ctrl=0/10(BEATEN),trt=3/10(PASS),base=0/10:BEAT,gate:BEAT,ro=3/10:program-only]; gemini-4-carbon[ctrl=9/10(BEATEN),trt=10/10(PASS),base=9/1 …[107 more chars]
```

**45. record-receipt … --yes** — **PASS**

```
$MEM scripts/open-work-curator.mjs record-receipt OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952 $W/ho-runs/synthetic-insertion-order/receipt.json --yes
exit 0
call log bound: call-log.json 0b73cc9e04f90a63d682302939edb22edffb3928263e76ac3e45e8460f15e0aa, raw-run.json e8e56b9f734b44a42e387e042099ac06969393a69d3106285f7b3afe7ed2e9c8, run day 2026-12-12 (publish both beside the receipt)
recorded pass receipt on OMN-WE-1797083224442-7983e952 as advance_tested (event OMN-WE-1797098835612-2abca228, admitted)
```
before: `M1:MET M2:open M3:open M4:open` · claims `7983e952=claimed b3a342e9=claimed[reviews:1]`
after: `M1:MET M2:MET M3:open M4:open` · claims `7983e952=tested[tests:pass] b3a342e9=claimed[reviews:1]` · last event `{"kind":"advance_tested","effect":"applied"}`

**44/45 steps as expected.**
