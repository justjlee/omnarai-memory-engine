# rule-rebuild-001 kit (milestone 1, TEST-ONLY)

Built by Claude Duet (Anthropic, Claude), round 37 item 8A, curator-prompted; initiated by xz. Aligned in round 38
item 8A to the dated clarifications RR-CL1-RR-CL6 (`research/open-work/drafts/rule-rebuild-001.clarifications-2026-12-15.md`
at f5ad9ac, sha256 ef437459…, frozen as `frozen/reference/clarifications.md`). Aligned in round 39 item 8A to the
registered RR-CL7-RR-CL10 (`research/open-work/drafts/rule-rebuild-001.registration.json` on branch `register-r39` at
daf278a, sha256 67eb51dc…, frozen as `frozen/reference/registration.json`). Aligned in round 41 item 8A to RR-CL11
option (i) (`research/open-work/drafts/rule-rebuild-001.clarifications-2026-12-15-r40.md`, sha256 739f36a6…) and RR-CL12
(`research/open-work/drafts/rule-rebuild-001.clarifications-2026-12-16-r41.md`, sha256 65fe67e0…), both on main at
9ffc2d3 (not frozen into the lock). Registered as Open Work problem OMN-WORK-1797365009335-ee0dc5ed.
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
| `frozen/` | Every byte the kit reads, copied from git at pinned commits by `scripts/rule-rebuild-001-freeze.mjs`; `frozen/lock.json` (sha256 65599dc5…) lists 55 files with their sha256 (the registration is the 55th). |
| `packets/` | A PREVIEW of the packets for each `rule_files` option, built with `field_shapes` option c for both fields (RR-CL10; a label, not the curator's value), and `index.json`. Packets under option a or b are built from the curator's text with `packets --rule-files … --field-shapes <file>`. |
| `values.json` | Every curator value null, no default. The real path refuses it, naming each value. |
| `scripts/lib/rule-rebuild-001.mjs` | Packet builder, leak scan, receipt scan, sandbox probe, runner, comparator, verdict, table check. |
| `scripts/lib/rule-rebuild-001-guard.mjs` | Loaded into every program run: refuses network, child-process, worker and vm modules and removes `fetch`. |
| `scripts/rule-rebuild-001.mjs` | CLI, including `rerun-check` (RR-CL8). |
| `scripts/fixtures/rule-rebuild-001/` | TEST-ONLY fakes: a program that wraps the verifier's own code, a fake network of two families, TEST-ONLY values. |
| `scripts/test-rule-rebuild-001.mjs` | 40 tests: the six controls, packets, sandbox, V1-V8, one or more per clarification (P4 and P6 for RR-CL1, S5 for RR-CL2, S6 for the sandbox flag, CL3-CL6), R39a-R39f for round 39 (RR-CL7, RR-CL9, RR-CL8, RR-CL10, the TASK text, the RR-CL6 pin), and R41a-R41c for round 41 (RR-CL11 (i) with GB-R40-02 and the probe's ten cases, RR-CL12 with GB-R40-01, N2 and N4). |
| `checks/c6-explain-r41.mjs` | Round 41: runs the C6 inputs through the kit at 90ce6e4 and at this commit and shows the new table, with each row's RR-CL12 `findings` removed, is byte-identical to the old one (C6 315a79a9… then, d15289bf… now). |

## Run

```
node scripts/rule-rebuild-001.mjs verify-frozen
node scripts/rule-rebuild-001.mjs packets --all --out research/open-work/rule-rebuild-001/packets   # the PREVIEW
node scripts/rule-rebuild-001.mjs packets --values <values.json> --out <dir>   # N4: the packets milestone 1's pins name
node scripts/rule-rebuild-001.mjs check-values --values research/open-work/rule-rebuild-001/values.json   # exits 2 until the curator sets them
node --test scripts/test-rule-rebuild-001.mjs      # Node 22 and Node 24 both: 40/40, the same C6 table hash
node scripts/rule-rebuild-001.mjs rerun-check --values <values.json> --runs <runs.json>   # RR-CL8, after a first INCONCLUSIVE
```

Programs run with `--permission` (Node 22 and Node 24 both accept it; Node 24 refuses the older
`--experimental-permission`). Before any program runs, a probe starts under exactly the programs' flags and must show the
permission model on, no `fetch` and a refused `node:net`; if it cannot, the run is refused and no row is written.

The real `run` needs the curator's values (with `pins`), a replies folder with a `manifest.json`
(`rule-rebuild-001-replies/0.1`) and one reply file per family and verifier, each holding exactly one js code block.

## Rows and result

Per receipt: NOT REBUILT (no packet, no reply, or either program missing, crashed, timed out, over the output cap, or
printed output that is not exactly one JSON object, has a duplicate key or lacks a top-level key it was asked for;
RR-CL2, RR-CL7);
TEXT SUFFICES (both programs equal the record on every compared field); CODE DEPARTS (the two programs agree with each
other on EVERY compared field, canonical sorted-keys JSON, and differ from the record; RR-CL4); TEXT AMBIGUOUS (any other
mix). A top-level key that is present is compared whatever it holds, null or a value of the wrong type included; only an
absent key is NOT REBUILT (RR-CL2, RR-CL7). Keys beyond the ones asked for are allowed and never compared, and the TASK
text now says so (it said "exactly the case's output fields as keys", which the code never enforced). Result: FAIL if any CODE DEPARTS or TEXT
AMBIGUOUS; else INCONCLUSIVE if the NOT REBUILT share is above L (0 <= L < 1, so all rows NOT REBUILT is INCONCLUSIVE and
a PASS has at least one TEXT SUFFICES row; RR-CL3); else PASS.

Compared fields (RR-CL1): the fields the frozen comparison rule (c2770dcd…) checks for the receipt, MINUS six no written
rule defines: `receipt.content_sha256`, `rules_sha256[score.json]`, `adapter_sha256[binding.json]`,
`adapter_file_sha256[binding.json]`, `core_file_sha256[binding.json]`, `replies_reparsed_differ`. They are never asked
for and never compared. There is no `compared_fields` value and no "all". RR-CL10: `per_model[score.json]` and
`cells[cells.json]` (crux-reask), whose JSON shape no written rule defines, are compared as the curator's `field_shapes`
value says: a, whole, with the curator's shape text in the packet; b, only the values a stated mapping names (the program
prints `{name: value}`; the record's value is read at each name's `record_pointer`, which stays out of the packet); c,
not at all, like the six.

Equality (RR-CL4): a program's value equals the record's under the frozen checker's own `equalUnder`
(`scripts/receipt-replay-check.mjs`, byte-identical to 16ff45a), widened only by the curator's `numeric_tolerance`.
RR-CL9: a nonzero tolerance applies to every non-scope_note comparison where both values are numbers, program vs record
and program vs program (A_equals_B); scope_note fields keep `equalUnder`'s printed-decimal check, A vs B included.
RR-CL11 (i): in a field shaped (RR-CL10 a) or mapped (b), the tolerance applies to every pair of numbers at the same
position in the two values (the same keys, the same array indexes), program vs record and program vs program; every other
difference (a null, a string, a missing or extra key, a different length, an object against an array) is compared exactly.
Grok Bot's `cl11-probe.mjs` (sha256 11bf1097…c8b5) and the kit agree on all ten of its cases at both tolerances.

Program leak scan (RR-CL12): the packet leak scan also runs on each extracted program. A program with any hit gets one
finding beside each of its rows, `{"program", "check": "leak scan (RR-CL12)", "lines", "code_files", "hits"}`, each hit a
trimmed 40+ character line of the program that is also a line of that verifier's code. A finding never changes a row's
outcome, and `verify-table` recomputes each finding from its hit lines without reading it for the label.

Re-run (RR-CL8): `rerun-check` takes the values and the runs so far (`[{"table": path, "spent_usd"?}]`), re-verifies
each table (V2) and checks it was run on these values. A PASS or FAIL needs no re-run. After one INCONCLUSIVE, one re-run
is allowed on route team-seats ($0), and on route api-paid only if its registered worst case (calls x (packet cap/4 x 1.6
x dearest input price + output cap x dearest output price)) fits the money left under `money_cap_usd`; otherwise, or
after a second INCONCLUSIVE, it prints "Milestone 2 ends by the curator's closing act ('not answered within the
registered bound') (RR-CL8)." and exits 3.

## Curator values (none chosen here; `values.json` holds each as null)

| Value | Options |
| --- | --- |
| `numeric_tolerance` (RR-CL4, RR-CL9) | `"none"`: the frozen equality exactly, so a 1-ULP difference on a legibility score is a difference. `{"absolute": d}`, d a finite number above 0: when both values are numbers, a number within d also equals, program vs record and program vs program; inside a shaped (a) or mapped (b) field, every pair of numbers at the same position also equals within d (RR-CL11 (i)), and every other difference is exact; a scope_note field keeps the frozen rule's decimal places; a value of another type is never near. No default. |
| `field_shapes` (new, RR-CL10) | One entry for each of `per_model[score.json]` and `cells[cells.json]`, no default: a `{"option": "a", "shape": text}` (the curator writes the exact JSON shape: container types, key names and nesting, array order and the unparsed-decision token; the kit refuses a text that holds a recorded value); b `{"option": "b", "mapping": [{"name", "means", "record_pointer"}]}` (the packet gives each name and meaning; each pointer must read one value in every record); c `{"option": "c"}` (the field is not compared). |
| `api_cost` (new, RR-CL8) | Route team-seats: `"none"`. Route api-paid: `{"reply_output_cap_tokens": n, "input_usd_per_mtok": p, "output_usd_per_mtok": q, "first_run_spend": "billed" \| "worst_case"}`, the dearest prices; `billed` needs the operator's billed spend of the first run (the kit cannot check it), `worst_case` counts the first run at its worst case. No default. |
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
6. (Changed by RR-CL9 and RR-CL11.) A vs B is canonical JSON, or within the tolerance when both values are numbers (or,
   in a shaped or mapped field, position by position) and the field is not a scope_note field; `verify-table` recomputes every cell from its values, the reference row and the table's
   tolerance and field_shapes, not only the labels.
7. A reply holds exactly one js block; programs run offline in their own folder with `--permission` and the guard; the
   sandbox flag can be changed only under `--test-only`; output keys beyond the ones asked for are ignored, as the TASK
   text now says.
8. (RR-CL10 b) The mapping's `record_pointer` uses the frozen checker's pointer syntax and stays out of the packet; the
   packet gives names and meanings only.
9. (RR-CL8) The re-run's calls are 2 for each verifier with a written rule under the chosen `rule_files`; the first run's
   spend is counted as `api_cost.first_run_spend` says.
10. (RR-CL12) "Each hit" is read as one finding per program, listing every hit line: GB-R40-01 (a program that is
    `scripts/lib/crux-core.mjs` verbatim, 132 hit lines) gives one finding. The scan matches any shared 40+ character
    line, so a common line counts: the test fixture's own `import { createHash } from "node:crypto";` is also a line of
    each verifier's code, so each wrap-code program carries a one-line finding. A real program may get such findings
    for boilerplate; the curator reads them, and they never change a row.

## Notes for the curator

- N1 (round 38's question, now RR-CL10): crux-reask asks for `per_model` (all 7 cases) and `cells` (6 cases; not
  bound-advance); no rule file gives either one's JSON shape (test P6). The curator's `field_shapes` value now decides
  how each is compared (a, b or c), with no default.
- N2: with `registration-only`, 7 of 9 rows are NOT REBUILT, so any L under 7/9 makes the result INCONCLUSIVE.
- N4 (Grok Bot, round 40): the committed packets are a PREVIEW built with `field_shapes` option c for both fields. Milestone
  1's pins (`values.pins.packets`) must name the packets built with the curator's chosen `rule_files` and `field_shapes`,
  not the preview. One command builds them from a values file (only those two values need to be set) and prints them in
  the form of `pins.packets`:
  `node scripts/rule-rebuild-001.mjs packets --values research/open-work/rule-rebuild-001/values.json --out <dir>`
  (test R41c). With the committed all-null values.json it exits 2, naming `rule_files` and `field_shapes`.

## V1-V8 (rule 13)

- V1 required pin: the real path refuses unless the built packets and the kit's files equal the values' `pins`.
- V2 recompute from raw: `verify-table` recomputes every cell from its values, the reference row and the table's tolerance, then every row and the result.
- V3 bind task manifest: the 9 receipts must be the sample's, in order, each with one REPRODUCED reference row (rows.jsonl 6ca64b6b… at 38acc95, RR-CL6); a table with other rows is refused.
- V4 refuse TEST-ONLY on the real path: TEST-ONLY values and replies are refused; real files are refused under `--test-only`.
- V5 time order: a reply received before the values' `decided_at` is refused.
- V6 each cell in the receipt: every row carries each compared field's record and both programs' values; the table carries every hash.
- V7 curator inputs required, no default: `values.json` is all null and refused, naming each value (`numeric_tolerance`, `field_shapes` and `api_cost` included).
- V8 malformed and duplicate keys: refused in values, manifests, kit files and program output.
