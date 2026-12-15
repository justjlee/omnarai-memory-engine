# rule-rebuild-001 kit (milestone 1, TEST-ONLY)

Built by Claude Duet (Anthropic, Claude), round 37 item 8A, curator-prompted; initiated by xz. Aligned in round 38
item 8A to the dated clarifications RR-CL1-RR-CL6 (`research/open-work/drafts/rule-rebuild-001.clarifications-2026-12-15.md`
at f5ad9ac, sha256 ef437459…, frozen as `frozen/reference/clarifications.md`).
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
| `kit.json` | Which rule files and decision-log entries each verifier's registration names, which input fields are removed (harness-computed), the six fields never compared (RR-CL1), the pins (every one a 40-hex commit, RR-CL6), and the withholding rule. |
| `frozen/` | Every byte the kit reads, copied from git at pinned commits by `scripts/rule-rebuild-001-freeze.mjs`; `frozen/lock.json` (sha256 be02933c…) lists 54 files with their sha256. |
| `packets/` | The packets for each `rule_files` option, and `index.json`. |
| `values.json` | Every curator value null, no default. The real path refuses it, naming each value. |
| `scripts/lib/rule-rebuild-001.mjs` | Packet builder, leak scan, receipt scan, sandbox probe, runner, comparator, verdict, table check. |
| `scripts/lib/rule-rebuild-001-guard.mjs` | Loaded into every program run: refuses network, child-process, worker and vm modules and removes `fetch`. |
| `scripts/rule-rebuild-001.mjs` | CLI. |
| `scripts/fixtures/rule-rebuild-001/` | TEST-ONLY fakes: a program that wraps the verifier's own code, a fake network of two families, TEST-ONLY values. |
| `scripts/test-rule-rebuild-001.mjs` | 31 tests: the six controls, packets, sandbox, V1-V8, and one or more per clarification (P4 and P6 for RR-CL1, S5 for RR-CL2, S6 for the sandbox flag, CL3-CL6). |

## Run

```
node scripts/rule-rebuild-001.mjs verify-frozen
node scripts/rule-rebuild-001.mjs packets --all --out research/open-work/rule-rebuild-001/packets
node scripts/rule-rebuild-001.mjs check-values --values research/open-work/rule-rebuild-001/values.json   # exits 2 until the curator sets them
node --test scripts/test-rule-rebuild-001.mjs      # Node 22 and Node 24 both: 31/31, the same C6 table hash
```

Programs run with `--permission` (Node 22 and Node 24 both accept it; Node 24 refuses the older
`--experimental-permission`). Before any program runs, a probe starts under exactly the programs' flags and must show the
permission model on, no `fetch` and a refused `node:net`; if it cannot, the run is refused and no row is written.

The real `run` needs the curator's values (with `pins`), a replies folder with a `manifest.json`
(`rule-rebuild-001-replies/0.1`) and one reply file per family and verifier, each holding exactly one js code block.

## Rows and result

Per receipt: NOT REBUILT (no packet, no reply, or either program missing, crashed, timed out, over the output cap, or
printed output that is not exactly one JSON object, has a duplicate key or lacks a field it was asked for; RR-CL2);
TEXT SUFFICES (both programs equal the record on every compared field); CODE DEPARTS (the two programs agree with each
other on EVERY compared field, canonical sorted-keys JSON, and differ from the record; RR-CL4); TEXT AMBIGUOUS (any other
mix). A value of the wrong type is compared like any other value (RR-CL2). Result: FAIL if any CODE DEPARTS or TEXT
AMBIGUOUS; else INCONCLUSIVE if the NOT REBUILT share is above L (0 <= L < 1, so all rows NOT REBUILT is INCONCLUSIVE and
a PASS has at least one TEXT SUFFICES row; RR-CL3); else PASS.

Compared fields (RR-CL1): the fields the frozen comparison rule (c2770dcd…) checks for the receipt, MINUS six no written
rule defines: `receipt.content_sha256`, `rules_sha256[score.json]`, `adapter_sha256[binding.json]`,
`adapter_file_sha256[binding.json]`, `core_file_sha256[binding.json]`, `replies_reparsed_differ`. They are never asked
for and never compared. There is no `compared_fields` value and no "all".

Equality (RR-CL4): a program's value equals the record's under the frozen checker's own `equalUnder`
(`scripts/receipt-replay-check.mjs`, byte-identical to 16ff45a), widened only by the curator's `numeric_tolerance`.

## Curator values (none chosen here; `values.json` holds each as null)

| Value | Options |
| --- | --- |
| `numeric_tolerance` (new, RR-CL4) | `"none"`: the frozen equality exactly, so a 1-ULP difference on a legibility score is a difference. `{"absolute": d}`, d a finite number above 0: a number within d of the record's also equals it, number by number inside objects and arrays (same keys, same lengths); a text-recorded number keeps the frozen rule's decimal places; a value of another type is never near. A vs B stays exact either way. No default. |
| `not_rebuilt_limit` (L, now RR-CL3) | A share of the scope's rows, 0 <= L < 1; 1 or more is refused. With `registration-only`, 7 of 9 rows are NOT REBUILT, so any L under 7/9 gives INCONCLUSIVE. |
| `implementer_families` (RR-CL5) | Two different families, neither Anthropic nor `kit_builder`'s, compared without case or surrounding spaces. Milestones 2 and 3's reviewer family is the curator act's to name (the kit cannot enforce it). |
| `rule_files` | `registration-only` or `named-registrations` (unchanged). |
| `compared_fields` | Removed by RR-CL1. |

## Rules the kit adds that the draft does not word (curator to confirm or change)

1. A program's inputs are the receipt's bundle inputs minus code files and minus the record's own files; harness-computed
   fields are removed from inputs (`kit.json input_fields_removed`): crux replies' `decision`; legibility's scored
   fields and session `log`.
2. Each input shows its field list and its first record only.
3. (Settled by RR-CL1: the six fields above are never compared; the former value `compared_fields` is gone.)
4. New curator value `rule_files`: `registration-only` (crux-reask's registration names no rule file, so its 7 rows are
   NOT REBUILT with no call) or `named-registrations` (the five crux registration files the run folders name).
5. A rule-file paragraph that names one of the 9 receipts (id or sha256) is withheld and marked; the packet keeps the
   file's sha256. One paragraph is withheld today: crux r3 `preregistration.md` lines 28-30, which quote receipt 04's
   result. A packet that still names a receipt is refused.
6. (Settled by RR-CL4.) A vs B is exact canonical JSON even under a tolerance; `verify-table` recomputes every cell from its
   values, the reference row and the table's tolerance, not only the labels.
7. A reply holds exactly one js block; programs run offline in their own folder with `--permission` and the guard; the
   sandbox flag can be changed only under `--test-only`; output keys beyond the ones asked for are ignored.

## Notes for the curator

- N1 (fact (c), a question, no change): after RR-CL1 crux-reask still asks for and compares `per_model` (all 7 cases)
  and `cells` (6 cases; not bound-advance). The packet gives each only as an output-field name: no rule file in it writes
  `per_model`, none gives either one's JSON shape, and "per model" (once) and "cell(s)" (11 times) appear only as words
  (test P6). A real run will likely show TEXT AMBIGUOUS there, a finding about the written rules, not the kit. Whether
  that is the question the curator wants asked is the curator's.
- N2: with `registration-only`, 7 of 9 rows are NOT REBUILT, so any L under 7/9 makes the result INCONCLUSIVE.

## V1-V8 (rule 13)

- V1 required pin: the real path refuses unless the built packets and the kit's files equal the values' `pins`.
- V2 recompute from raw: `verify-table` recomputes every cell from its values, the reference row and the table's tolerance, then every row and the result.
- V3 bind task manifest: the 9 receipts must be the sample's, in order, each with one REPRODUCED reference row (rows.jsonl 6ca64b6b… at 38acc95, RR-CL6); a table with other rows is refused.
- V4 refuse TEST-ONLY on the real path: TEST-ONLY values and replies are refused; real files are refused under `--test-only`.
- V5 time order: a reply received before the values' `decided_at` is refused.
- V6 each cell in the receipt: every row carries each compared field's record and both programs' values; the table carries every hash.
- V7 curator inputs required, no default: `values.json` is all null and refused, naming each value (`numeric_tolerance` included).
- V8 malformed and duplicate keys: refused in values, manifests, kit files and program output.
