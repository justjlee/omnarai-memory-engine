# Receipt replay: the checker, its demonstrations, the sample and the comparison rule

Open Work OMN-WORK-1797116463362-bd01c71a, milestone 2 (registered date 16 Dec 2026). Built by Claude (Anthropic, Claude
chat; Claude Opus 5.5), round 30 item 9A, curator-prompted; initiated by xz. $0: nothing here calls a model, holds a key
or touches the network. Nothing here is frozen: the freeze, and the sha256 that goes on the record, is the curator's act.

| File | What it is |
|---|---|
| `scripts/receipt-replay-check.mjs` | The checker (receipt-replay-check/1). Reads one saved bundle, prints one row. Fetches nothing. |
| `scripts/build-receipt-replay-fixtures.mjs` | Writes the three TEST-ONLY demonstration bundles, deterministically. |
| `scripts/fixtures/receipt-replay/` | `complete/`, `missing-input/`, `altered-value/` and `comparison-rule.TEST-ONLY.json`. |
| `scripts/test-receipt-replay-check.mjs` | 18 tests (RR-01..RR-18). |
| `research/open-work/receipt-replay/sample-2026-12-12.jsonl` | Every admitted receipt on a public problem as read on 12 Dec 2026, one line each. Not frozen. |
| `research/open-work/receipt-replay/comparison-rule.json` | Per verifier: the fields a replay must equal, what is taken as recorded, what is never compared. Draft. |

## Run the three demonstrations (milestone 2's review)

```
node scripts/receipt-replay-check.mjs --bundle scripts/fixtures/receipt-replay/complete      --rules scripts/fixtures/receipt-replay/comparison-rule.TEST-ONLY.json --test-only
node scripts/receipt-replay-check.mjs --bundle scripts/fixtures/receipt-replay/missing-input --rules scripts/fixtures/receipt-replay/comparison-rule.TEST-ONLY.json --test-only
node scripts/receipt-replay-check.mjs --bundle scripts/fixtures/receipt-replay/altered-value --rules scripts/fixtures/receipt-replay/comparison-rule.TEST-ONLY.json --test-only
node --test scripts/test-receipt-replay-check.mjs
```

Expected rows: REPRODUCED; CANNOT REPRODUCE naming `data: research/open-work/receipt-replay/test-only/run/data.json`;
MISMATCH naming `total[results.json]` (recorded 41, recomputed 42). Node 22, no `npm install` needed.

## The bundle a replayer saves (receipt-replay-bundle/1)

```
<dir>/bundle.json        {schema, receipt_id, packet: {url, file: "packet.json", sha256}, repository: {url, commit},
                          inputs: [{role, path, commit, sha256} | {role, path, commit, missing: true, looked_at: [...]}]}
<dir>/packet.json        GET https://engine.omnarai.org/api/open-work?id=<problem> as served
<dir>/files/<repo path>  each input as it is in the public repository at its commit
```

Every commit is a full 40-hex commit (a bundle or input that names none is refused). The roles each verifier needs are
the `inputs` of its entry in the comparison rule, with `where_named` saying where the public record names each file.
A file the replayer could not find is declared `missing` with where it looked: that is a CANNOT REPRODUCE row, never a
refusal and never a guess (TERMS stop rule 2). A refusal (exit 2, no row) is a fault in the bundle or the checker.

## What the row compares (DL-0109, [COMPARE] = A)

1. `receipt.content_sha256`, rebuilt from the packet's test entry by the engine's own rule (api/_work.js at 611dee5).
2. The result, from the packet.
3. Every value the verifier's rule reads, recomputed by the verifier's own code (saved in the bundle at its commit) from
   the run files, and compared with the run's recorded score file and with the numbers the receipt's scope_note prints.
Model outputs are taken as recorded and never re-asked.

## Values and options for the curator (none chosen here)

| Open value | Options | Note |
|---|---|---|
| `legibility-001.combine` (which phase-1 sessions enter the verdict) | **last-listed-run-wins-per-family**: the harness's `combine()` at 4b40074 · **union-of-sessions** | Required before the freeze: the checker refuses legibility-001 until it is set (V7). Vibe's milestone 1 replay reports the rule it used and whether it is written anywhere public; that row is evidence for this choice. |
| Receipts that join before the freeze (Freshness M1 from 13 Dec, Problem 6 M3 from 16 Dec, hand-over Run 1 from 13 Dec) | **A** add each verifier (freshness-001, Problem 6's, is1-data-only) to the rule and an adapter to the checker before milestone 2's act · **B** freeze the sample as of a time before they land · **C** freeze them in and let the checker refuse them (no row) | Under A the checker changes before its hash is recorded (allowed: stop rule 4 binds only after the hashes). Under C those receipts have no row at milestone 3, which the resolve test needs. |
| The four elimination receipts' run files are public only on branch `crux-elim-gated-arms` (draft PR #232 at 25f90e5), not on main | **A** treat a commit on a public branch as public (as the bundle format does now) · **B** merge #232's run folders to main before the freeze · **C** leave them and accept CANNOT REPRODUCE if the branch goes | A branch can be deleted; a merge commit cannot. |
