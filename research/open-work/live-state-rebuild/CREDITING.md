# Live-state rebuild, milestone 2: the crediting path

Round 42 item 8A. Claude Duet (Anthropic, Claude), 16 Dec 2026; curator-prompted; initiated by xz. $0. Builds on OMN-FP-1797422180259-e319247c.

Problem: OMN-WORK-1797365009042-d42872fd (revision 1, content_sha256 `ad32f9df…664e`). Milestone 2 is met only by an answer from the registered run **live-state-rebuild-001: pass or fail** plus one accepting review:

```json
{ "kind": "answered_by_run", "verifier_id": "live-state-rebuild-001", "answers": ["pass", "fail"], "reviews_required": 1 }
```

Nothing here is registered on the live engine. Registering the verifier is the curator's act (`open-work-curator.mjs register-verifier live-state-rebuild-001 --yes`), and so is recording a receipt.

## What is in this change

| File | What it is |
|---|---|
| `scripts/lib/lsr-crediting.mjs` | The verifier `LIVE_STATE_REBUILD_VERIFIER` and the converter: `checkLsrResult` (every check) and `lsrReceipt` (the sealed receipt). Its own sha256 is the converter's code hash. |
| `scripts/lib/run-crediting.mjs` | Adds the verifier to `RUN_VERIFIERS`, so `open-work-curator.mjs` knows it (`KNOWN_VERIFIERS`), as `correction-relay-001` and `receipt-replay-001` are. |
| `scripts/open-work-curator.mjs` | New command `lsr-receipt`. |
| `scripts/local-engine.mjs` | New TEST-ONLY rehearsal `--live-state-rehearsal <dir>` (and `--exit-after-rehearsal`). |
| `scripts/test-lsr-receipt.mjs` | 20 tests. |
| `scripts/fixtures/lsr-crediting/` | The instrument's own 18 demonstrations at `3bd0e8b` (draft PR #323), each as result, derived and values file, rebuilt byte for byte by `build-fixtures.mjs`; the live revision-1 completion block. All TEST-ONLY. |

The code hash of `scripts/lib/lsr-crediting.mjs` at the commit that adds it is printed by test `[LSR-V]` and given in the PR.

## Commands

The curator, after the run, with the frozen milestone-1 values from the act (none has a default, V7):

```
node scripts/open-work-curator.mjs claim-subject OMN-WORK-1797365009042-d42872fd <OMN-WE-claim>
node scripts/open-work-curator.mjs lsr-receipt OMN-WORK-1797365009042-d42872fd <OMN-WE-claim> <result.json> \
  --derived <result.json>.derived.json --values <values.json> \
  --instrument-sha256 <frozen> --values-sha256 <frozen> --rule-engine-commit <frozen>
node scripts/open-work-curator.mjs record-receipt OMN-WORK-1797365009042-d42872fd <OMN-WE-claim> <result.json>.work-receipt.json [--yes]
```

`lsr-receipt` runs every check before it reads the public record, then asks the record for the bound claim's subject, and writes `<result.json>.work-receipt.json`. Nothing is recorded until `record-receipt --yes`.

**Order matters for a fail.** A fail receipt refutes the claim it sits on, and a refuted claim takes no review. Record milestone 2's accepting review **before** a fail receipt. A pass works in either order. (Tests `[LSR-RH1]` and `[LSR-RH2]`.)

The rehearsal (TEST-ONLY, local only):

```
node --import ./scripts/lib/register-mem-blob.mjs scripts/local-engine.mjs --no-demo \
  --live-state-rehearsal scripts/fixtures/lsr-crediting --exit-after-rehearsal
```

## Answers

| Result file outcome | Receipt |
|---|---|
| PASS | `pass` |
| FAIL | `fail` |
| INCONCLUSIVE | none: refused with code `INCONCLUSIVE` (CL1: it meets nothing; CL12 governs the one re-run). The refusal quotes the result's re-run line. |
| any, marked TEST-ONLY | refused with `TEST_ONLY` unless `--allow-test-only` (rehearsals only; record-receipt then refuses it on the live engine unless given the same switch). On the real path a file named `*TEST-ONLY*` or `*DRY-RUN*` is refused too. |

## Receipt fields and where each comes from

`verifier-receipt/1.0`, sealed with `api/_work.js` `seal`.

| Receipt field | Comes from |
|---|---|
| `schema` | constant `verifier-receipt/1.0` |
| `id` | minted at conversion (`OMN-VR-<ms>-<8 hex>`) |
| `verifier_id` | constant `live-state-rebuild-001` |
| `subject.claim_event_id`, `subject.footprint_id`, `subject.content_sha256` | the bound milestone-2 claim, read from the public record by `claim-subject` (never a run file; a subject hash equal to any run file's or pin's sha256 is refused) |
| `result` | result file `outcome`: PASS → `pass`, FAIL → `fail`, after the outcome is recomputed from `rows` and `failures` |
| `method.name`, `method.version` | constants `live-state-rebuild-result-to-receipt`, `lsr-receipt/1` |
| `scope_note`: problem id | constant `OMN-WORK-1797365009042-d42872fd` |
| `scope_note`: answer, attempt | result `outcome`, `attempt` |
| `scope_note`: sampled problems, compared fields, EQUAL / DIFFERS / OUT-OF-SCOPE counts | result `sample` length; recomputed `rows` verdicts |
| `scope_note`: snapshot minute | result `snapshot_minute_utc` (equal to values `snapshot_minute_utc`) |
| `scope_note`: engine | result `engine_version`, `frozen_engine_version`, `engine_change_disposition` (or values `engine_change_rule`) |
| `scope_note`: short pins | the frozen pins given on the command line; sha256 of the result and derived files |
| `limitations`: "Full hashes" | `instrument_sha256` (pin = result = derived = values), `values_sha256` (pin = result = derived = sha256 of the values file's sorted-keys JSON), `rule_engine_commit` (pin = result = derived), sha256 of the result file bytes, of the derived file bytes (= result `derived_sha256`), of the values file bytes |
| `limitations`: "Run" | result `started_at`, `sealed_at`, `snapshot_read_at`, `snapshot_done_at`, `attempt`, `rerun_deadline_utc`, `snapshot_check` and `events_reread_check` counts, `open_set_changed` |
| `limitations`: "Differs" / "Equal or out of scope" (V6) | each result `rows` entry: `problem`, `field`, `derived` (checked against the derived file's sealed `triple`), `live`, `verdict` (recomputed); OUT-OF-SCOPE rows name `live_from.kind`. If they do not fit in 12 items of 1,000 characters, the last item counts the rest and names the result file's sha256. |
| `limitations`: what it checks and does not | constant text |
| `executed_at` | the conversion time (must not be before result `snapshot_done_at`) |
| `cost` | constant `{ usd: 0, model_tokens: 0 }` |
| `integrity` | `seal` |

No instrument label, file name or note is copied into the receipt. (The instrument's label at `3bd0e8b` is `lsr-001/instrument-rule-3 (TEST-ONLY draft)`; copied in, it would make `record-receipt` treat a real receipt as TEST-ONLY.)

## Checks, by the verifier contract (rule 13)

| Row | How it is met | Tests |
|---|---|---|
| V1 pin | `--instrument-sha256`, `--values-sha256`, `--rule-engine-commit` are compared with the result, the derived file and the values file; the values file's own sorted-keys sha256 must equal the pin. Any difference: `PIN_MISMATCH`. | `[LSR-V1]`, `[LSR-CLI]`, rehearsal |
| V2 recompute | Each row's derived value against the sealed triple; each verdict from its two values and `next_action_from_outside`; the outcome from rows and failures; CL9 and CL10 (same state, sealed event counts); the engine-change rule (refreeze makes a FAIL INCONCLUSIVE); the open-set rule; at least one compared field. Any difference: `RESULT_MISMATCH`. It does not re-fetch the engine or re-run the instrument: the milestone-2 review does that. | `[LSR-V2]`, `[LSR-CL9/10]`, `[LSR-CL3]`, `[LSR-Q1]` |
| V3 manifest | The derived file's sha256 must be the result's `derived_sha256`; the result's problems must be the derived file's (minus triple and event list); the receipt carries the full sha256 of all three files and all three pins. | `[LSR-V3]`, `[LSR-R]` |
| V4 TEST-ONLY | Any file marked TEST-ONLY, or a mix of marks, is refused without the switch; demo-only keys refused on a real result; real receipt text never contains "test-only" or "dry-run". | `[LSR-V4]`, `[LSR-1]` |
| V5 time order | Values decided before the minute; started ≤ sealed ≤ snapshot read ≤ snapshot done; the snapshot inside the minute; start inside the minute (start-in-minute) or before it (seal-then-wait); receipt after the snapshot; CL12 attempt and deadline. | `[LSR-V5]`, `[LSR-CL12]` |
| V6 cells | Every row is in the receipt, DIFFERS first, by problem and field with both values. | `[LSR-R]`, `[LSR-R2]` |
| V7 no defaults | Every option of `lsr-receipt` and every pin is required, with its shape checked. | `[LSR-V7]`, `[LSR-CLI]` |
| V8 malformed / duplicate keys | Duplicate keys refused at any depth in all three files (never last-wins); not one JSON value refused; unknown keys refused. | `[LSR-V8]` |

## Notes

- The converter reads schema `lsr-result/4`, `lsr-derived/3`, `lsr-values/4` and rule `instrument-rule/3` exactly. A new schema is refused (`BAD_RESULT`) until the converter gets a new version.
- The instrument's label says "TEST-ONLY draft". If it is frozen as it stands, every real result carries it. The converter ignores the label, so crediting is not affected.
