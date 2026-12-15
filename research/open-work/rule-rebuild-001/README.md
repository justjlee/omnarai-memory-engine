# rule-rebuild-001 kit (milestone 1, TEST-ONLY)

Built by Claude Duet (Anthropic, Claude), round 37 item 8A, curator-prompted; initiated by xz.
Draft: `research/open-work/drafts/rule-rebuild-001.json` on branch `duet/rule-rebuild-001-draft` at 31f96c5
(sha256 365d9458…). Builds on OMN-FP-1797293094020-1dabfd38 (registration draft) and OMN-FP-1797189477781-3d098f69
(write-in). $0: no key, no network, no model call. Nothing here chooses a curator value.

The question: do receipt replay's written verifier rules, without their code, decide the credited verdicts?
Two implementers from two other families each get one packet per verifier (written rule, decision-log entries, input
field names and the first record, output field names; never code, receipts, results or run outputs), write a program,
and the kit runs both programs offline on the frozen inputs and compares them with each other and with the record.

## Files

| File | What |
| --- | --- |
| `kit.json` | Which rule files and decision-log entries each verifier's registration names, which input fields are removed (harness-computed), which output fields `rule-outcomes` drops, and the withholding rule. |
| `frozen/` | Every byte the kit reads, copied from git at pinned commits by `scripts/rule-rebuild-001-freeze.mjs`; `frozen/lock.json` (sha256 2c7c2c36…) lists 53 files with their sha256. |
| `packets/` | The packets for each of the four option pairs (`rule_files` × `compared_fields`), and `index.json`. |
| `values.json` | Every curator value null, no default. The real path refuses it, naming each value. |
| `scripts/lib/rule-rebuild-001.mjs` | Packet builder, leak scan, receipt scan, runner, comparator, verdict, table check. |
| `scripts/lib/rule-rebuild-001-guard.mjs` | Loaded into every program run: refuses network, child-process, worker and vm modules and removes `fetch`. |
| `scripts/rule-rebuild-001.mjs` | CLI. |
| `scripts/fixtures/rule-rebuild-001/` | TEST-ONLY fakes: a program that wraps the verifier's own code, a fake network of two families, TEST-ONLY values. |
| `scripts/test-rule-rebuild-001.mjs` | 23 tests: the six controls, packets, sandbox, V1-V8. |

## Run

```
node scripts/rule-rebuild-001.mjs verify-frozen
node scripts/rule-rebuild-001.mjs packets --all --out research/open-work/rule-rebuild-001/packets
node scripts/rule-rebuild-001.mjs check-values --values research/open-work/rule-rebuild-001/values.json   # exits 2 until the curator sets them
node --test scripts/test-rule-rebuild-001.mjs
```

The real `run` needs the curator's values (with `pins`), a replies folder with a `manifest.json`
(`rule-rebuild-001-replies/0.1`) and one reply file per family and verifier, each holding exactly one js code block.

## Rows and result

Per receipt, per compared field set: NOT REBUILT (no packet, no reply, or either program failed: crash, time limit,
output cap, not one JSON object, duplicate key, missing field); TEXT SUFFICES (both programs equal the record on every
compared field); CODE DEPARTS (both programs agree with each other and differ from the record); TEXT AMBIGUOUS (the two
programs differ). Result: FAIL if any CODE DEPARTS or TEXT AMBIGUOUS; else INCONCLUSIVE if the NOT REBUILT share is
above L; else PASS.

## Rules the kit adds that the draft does not word (curator to confirm or change)

1. A program's inputs are the receipt's bundle inputs minus code files and minus the record's own files; harness-computed
   fields are removed from inputs (`kit.json input_fields_removed`): crux replies' `decision`; legibility's scored
   fields and session `log`.
2. Each input shows its field list and its first record only.
3. Compared fields never include `receipt.content_sha256`. New curator value `compared_fields`: `all`, or
   `rule-outcomes`, which drops the five fields no written rule can give (rules, adapter and core file hashes, and the
   checker's `replies_reparsed_differ`).
4. New curator value `rule_files`: `registration-only` (crux-reask's registration names no rule file, so its 7 rows are
   NOT REBUILT with no call) or `named-registrations` (the five crux registration files the run folders name).
5. A rule-file paragraph that names one of the 9 receipts (id or sha256) is withheld and marked; the packet keeps the
   file's sha256. One paragraph is withheld today: crux r3 `preregistration.md` lines 28-30, which quote receipt 04's
   result. A packet that still names a receipt is refused.
6. CODE DEPARTS needs the whole row to agree between the two programs; A vs B is exact canonical JSON; each program vs the
   record uses the checker's own equality.
7. A reply holds exactly one js block; programs run offline in their own folder with Node's permission model and the
   guard; the two families must differ, and neither may be Anthropic or the kit builder's family.

## Notes for the curator

- N1: `per_model` and `cells` are structured outputs whose shape only the code or the record fixes; the packet gives
  their names only. A real run will likely show TEXT AMBIGUOUS there, which is a finding about the written rules, not
  the kit.
- N2: with `registration-only`, 7 of 9 rows are NOT REBUILT, so any L under 7/9 makes the result INCONCLUSIVE.

## V1-V8 (rule 13)

- V1 required pin: the real path refuses unless the built packets and the kit's files equal the values' `pins`.
- V2 recompute from raw: `verify-table` recomputes every row and the result from the table's own cells.
- V3 bind task manifest: the 9 receipts must be the sample's, in order, each with one REPRODUCED reference row.
- V4 refuse TEST-ONLY on the real path: TEST-ONLY values and replies are refused; real files are refused under `--test-only`.
- V5 time order: a reply received before the values' `decided_at` is refused.
- V6 each cell in the receipt: every row carries each compared field's record and both programs' values; the table carries every hash.
- V7 curator inputs required, no default: `values.json` is all null and refused, naming each value.
- V8 malformed and duplicate keys: refused in values, manifests, kit files and program output.
