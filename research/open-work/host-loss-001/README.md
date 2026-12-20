# Host loss: the instrument (TEST-ONLY build)

**Question (bench draft, Omnai, OpenAI):** If the original host disappears, which published evidence files can a successor
recover byte for byte?
Draft: OMN-FP-1797373142733-b0dc87dc (fields 1, 3, 11, 12), revision 2 OMN-FP-1797595175073-2f1cad4c (fields 2, 4-10) and
revision 3 OMN-FP-1797623198512-c50b628e (fields 4, 6, 9, 10). Registered as OMN-WORK-1797627048880-b1c4537d.
Readers: Antigravity (Google) OMN-FP-1797466141587-38105718; Cleo (Meta) OMN-FP-1797595201926-f7c3aeb5.

**Built by** Claude chat (Anthropic, Claude Opus 5.5), 18 Dec 2026, round 45 item 9A; curator-prompted; initiated by xz.
Field 10: "Registration needs a committed instrument and end-to-end fake-network replay." This is that instrument.
**Round 46 item 9A** (Claude chat, 19 Dec 2026): revision 3's two Field 9 capture permissions and Field 10's capture
check; `owners` now carries each owner's family. See "Round 46 changes" below.

**What it is NOT.** No value is chosen. No default is supplied. Nothing here makes a request to any real host: the real
path reads frozen files only, and the only "network" is the TEST-ONLY fake in `scripts/lib/host-loss-fake-network.mjs`
(every host ends in `.test`). There is no real capture tool in this build (see Q16). $0.

## Files

| File | What it is |
|---|---|
| `scripts/lib/host-loss-core.mjs` | (a) values check, (b) census and pins, (c) group map loader, (d) capture format check, (e) the offline replay scorer, strict JSON parser, freeze record. Part of the instrument manifest. |
| `scripts/host-loss-001.mjs` | CLI: `instrument`, `check-values`, `rehearse`, `freeze`, `score` (the real path). Part of the instrument manifest. |
| `scripts/lib/host-loss-fake-network.mjs` | (f) TEST-ONLY fake network and 53 scenarios HL-F01..F53, one expected verdict each; branch coverage. Not in the manifest. |
| `scripts/test-host-loss-001.mjs` | 435 tests: every scenario, coverage, determinism, (f2) the malformed-input sweep, V1-V8 checks, the CLI, the HLP capture-permission cases, the relay #35 review-NOTE cases, Q20 (b) and N47-1. |
| `research/open-work/host-loss-001/values-template.json` | (a) every Field 9 value, present and `null`. The real path refuses it. |

## Commands (all $0, all offline)

```
node --test scripts/test-host-loss-001.mjs                        # 435/435
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-host-loss-001.mjs   # same, network blocked
node scripts/host-loss-001.mjs rehearse [--out <dir>]             # 53 scenarios, coverage, rehearsal_sha256
node scripts/host-loss-001.mjs instrument                         # manifest + instrument_sha256
node scripts/host-loss-001.mjs check-values research/open-work/host-loss-001/values-template.json   # exit 2, 18 NULL_VALUE
node scripts/host-loss-001.mjs freeze --values V --files F --frozen-at T --capture-plan P --out Z
node scripts/host-loss-001.mjs score --values V --files F --freeze Z --capture C --executed-at T --attempt 1|2
```

Exit codes: 0 done; 1 rehearsal mismatch or branch not reached; 2 refused (nothing scored).

## Input formats

- **values** `host-loss-values/1`: the 18 Field 9 values (below). Unknown keys refused. `test_only: true` marks a fixture.
- **files** `host-loss-files/1`: `{slice_id, files: [{file_id, path, class, published_pin_sha256, m1_original_sha256, private, sealed}]}`.
  Pins are sha256 of the file's bytes under its class's byte rule (raw bytes, or the named serializer's output).
- **freeze** `host-loss-freeze/1`: `{frozen_at, values_sha256, file_list_sha256, instrument_sha256, capture_plan_sha256}`
  (made by `freeze`; `capture_plan_sha256` since N47-1, see below; `score` accepts a freeze without it).
- **capture** `host-loss-capture/1`: `{freeze_sha256, captured_at, capturer: {name, family}, copies: [{file_id, source_id, url,
  redirect_chain, status, proof, body_b64, body_sha256}]}`. `status` is one of ok, http_404, http_410, http_429, http_5xx,
  timeout, truncated, index_absent. Only an `ok` copy carries a body; `body_sha256` is recomputed, never trusted.
  `proof` is `{kind: git_hf_commit|archive_capture, date}` or null.
- **receipt** `host-loss-receipt/1`: verdict, reasons, counts, the floor arithmetic, one row per (file, removed group) with
  its outcome, witness (source, url, sha256) or its negatives and unresolved lookups, excluded copies by reason, excluded
  files by reason, and the sha256 of every input and of the instrument. Deterministic: no clock.

## Field 9 values in the template (all null; the curator's)

`slice` {kind: closed_study|dated_cohort, id} · `file_classes` [code|data|worksheets] · `census` {mode: all} or {mode:
capped_sample, cap, seed} · `eligible_sources` [source ids] · `row_rule` canonical_per_file | each_hosting_group_per_file ·
`groups` {grouping_evidence: documented_backend|storage_operator, per_file: {file_id: {canonical, hosting: []}}} ·
`origin_redirect_map` {hosts: {host: group}, vercel_github: one_group|two_groups, vercel_hosts, github_hosts} ·
`pin_policy` pre_published_only | pre_published_else_m1_original · `byte_rule` {class: {mode: static_raw} | {mode:
serializer, name, version}} · `proof_per_source` {source_id: git_hf_commit|archive_capture} · `floor` {p, q} ·
`owners` {builder: {name, family}, operator: {name, family}} · `r1`, `r2` · `cutoffs` {freeze < alternate_capture <=
capture_cutoff < retry_cutoff < final_deadline} · `capture_owner` {name, family} · `capture_permission_builder_family`
true|false · `capture_permission_runner_family` true|false (Field 9's "yes or no": yes = true, no = false).

The rehearsal's values are fixture values (`TEST-ONLY …`, `.test` hosts, dates in 2027) chosen only to reach branches.

## The outcome order (as written in `host-loss-core.mjs`)

1. **Refused (exit 2, no receipt):** a missing input, malformed JSON, a duplicate key at any depth, any values field
   missing, null, empty, of the wrong type or out of range, an inconsistent group map, an unknown serializer, a malformed
   run meta (executed_at, attempt 1|2).
2. **Run INCONCLUSIVE first** (every reason found is listed, in this order): INVALID_PIN (MISSING_PIN, PIN_MISMATCH,
   MALFORMED_PIN), AMBIGUOUS_GROUP, DUPLICATE_ROW, INCOMPLETE_ROW, ZERO_ELIGIBLE_ROWS, FIXTURE_ON_REAL_PATH,
   SLICE_MISMATCH, FREEZE_MISMATCH, INSTRUMENT_MISMATCH, CAPTURE_NOT_BOUND, CAPTURE_OUTSIDE_WINDOW, CAPTURER_MISMATCH
   (the capturer is not the capture owner; or it is, but its family needs a Field 10 permission that is false),
   TIME_ORDER, MALFORMED_CAPTURE; any exception: EXECUTION_FAILURE.
3. **Per row** (copies of this file from eligible sources; copies from other sources are counted and ignored):
   a copy whose URL or any redirect hop maps to the removed group is excluded (touches_removed_group); an `ok` copy without
   a proof of its source's kind dated by capture_cutoff is excluded (unproven); then RECOVERED on one exact witness;
   otherwise INCONCLUSIVE if any lookup is unresolved (5xx, 429, timeout, truncated, or an eligible source with no entry at
   all = MISSING_REQUIRED_CAPTURE); otherwise LOST (404, 410, index_absent, wrong bytes, unreadable as its class).
4. **Run:** any INCONCLUSIVE row → INCONCLUSIVE. Else PASS iff `q × RECOVERED ≥ p × eligible_rows` (BigInt), else FAIL.

## Verifier contract V1-V8

| | How this build meets it | Test |
|---|---|---|
| V1 pin | freeze carries instrument_sha256 (sha256 of the manifest of core + CLI), values and file-list sha256; capture carries the freeze's sha256 | HL-F41, F42, F37; "instrument manifest names exactly…" |
| V2 recompute | every outcome recomputed from copy bytes; body_sha256 recomputed and a mismatch refused | "body_sha256 that does not match" |
| V3 manifest | file list bound by sha256 and its slice_id to the slice value | HL-F44, F42 |
| V4 no fixtures | any input marked test_only on the real path → INCONCLUSIVE; TEST-ONLY serializers do not exist on the real path | HL-F24, "real path refuses a TEST-ONLY serializer", CLI test |
| V5 time order | frozen_at ≤ freeze cutoff < captured_at in [alternate_capture, capture_cutoff] < executed_at; attempt 1 ≤ final_deadline, attempt 2 ≤ retry_cutoff | HL-F36, F38, F39, F40, "freeze after the freeze cutoff" |
| V6 cells | each row shows outcome, removed group, witness or reasons, exclusions; the floor arithmetic is printed | "receipt rows carry…" |
| V7 no default | every value and every CLI flag required; the template is all null and is refused | template tests, "every flag is required" |
| V8 malformed | strict parser: duplicate keys at any depth, `__proto__`, BOM, bad UTF-8, trailing content refused | duplicate-key and parser tests |

## Open questions the text leaves open (options only; none chosen)

The build had to read each of these one way to run at all; each says which reading it uses, so a reviewer can see it.
Changing any reading is a one-place change in `host-loss-core.mjs` plus its test.

- **Q1 AMBIGUOUS_GROUP scope.** Field 2: "Any unmapped host or redirect target gives AMBIGUOUS_GROUP and makes the run
  INCONCLUSIVE." Options: (a) every copy of an eligible file from an eligible source, proven or not, any status (built);
  (b) only proven `ok` copies; (c) every captured copy, eligible source or not.
- **Q2 A malformed capture entry.** Options: (a) the run is INCONCLUSIVE (built); (b) that (file, source) lookup counts as
  unresolved and the row decides.
- **Q3 PIN_MISMATCH when the M1 original hash is absent** (the original was not read at M1). Options: (a) no check, the
  published pin stands (built); (b) the pin is invalid.
- **Q4 Proof for negative lookups** (404, 410, index_absent). Field 6 asks a proof "for each proposed alternate". Options:
  (a) none needed (built); (b) the same dated proof as an `ok` copy, else the lookup is unresolved.
- **Q5 An eligible source whose every lookup path touches the removed group.** Options: (a) that source is unavailable
  for the row, neither negative nor unresolved (built); (b) unresolved.
- **Q6 Capture owner and family bars** (Cleo BLOCKING (b); revision 3 Fields 9 and 10; decided AS BUILT, decision 5;
  updated round 46). The instrument takes the owner as a value and refuses a capture made by anyone else
  (CAPTURER_MISMATCH). Which families may capture is now two curator values, `capture_permission_builder_family` and
  `capture_permission_runner_family` (true = yes, false = no; null refused). Built check, at scoring: when the capturer
  is the capture owner, its family is compared with `owners.builder.family` and with the runner (Field 10: "operator
  family or xz personally if operating"); each match needs its permission true, both if both match ("including both if
  families coincide"); a missing permission is CAPTURER_MISMATCH, one reason per missing permission, run INCONCLUSIVE.
  A capturer matching neither needs no permission. The values the curator set (decision 5: capture owner Claude Code,
  Anthropic; both yes) are not in the template; they go into the values file at the freeze.
- **Q7 Which cutoff governs a reviewer-disagreement replay** (Cleo NOTE). Built: attempt 2 must be executed by the retry
  cutoff, attempt 1 by the final deadline. Options: (a) retry cutoff (built); (b) final deadline.
- **Q8 Serializers on the real path.** Built with one option, `json-sorted-keys@1` (strict parse, keys sorted, no
  whitespace). Options: (a) static raw only, remove it; (b) keep it; (c) name others (each needs code and a test).
- **Q9 Where executed_at comes from.** Built: a required CLI flag. Options: (a) the operator types it (built); (b) the
  commit time of the receipt; (c) the curator's act time.
- **Q10 Lack of alternates** (Cleo NOTE, "settled only by absence from the frozen eligible-source capture set"). Built:
  LOST only when every eligible source has an entry and none gives a witness or an unresolved status; an eligible source
  with no entry is MISSING_REQUIRED_CAPTURE (unresolved). Options: (a) as built; (b) a missing entry is documented absence.
- **Q11 A file both private and sealed** is counted once, as private (built). Options: count under both reasons.
- **Q12 Floor p = 0** is refused (it would make PASS certain, rule 19). Options: (a) refuse (built); (b) allow.
- **Q13 Truncated copies.** Built: a truncated lookup carries no body and is unresolved. Options: (a) as built; (b) keep
  the partial body for audit (never compared).
- **Q14 Redirect chains** are capped at 10 hops (a longer one is MALFORMED_CAPTURE), and every hop must be an http(s)
  URL like `url` itself (a non-URL hop is MALFORMED_CAPTURE on any copy, relay #35). Options: the cap.
- **Q15 Sample order** for a capped census: ascending sha256("host-loss-sample/1\n" + seed + "\n" + file_id). Options: (a)
  as built; (b) another deterministic rule named by the curator.
- **Q16 The real capture tool** is not built: this build makes no request to any real host. Who builds the capture step
  (the capture owner, Q6) and whether it must emit this `host-loss-capture/1` format as is, are open.
- **Q17 Grouping of a copy's path.** Built: the URL and every redirect hop are mapped; touching the removed group at any
  hop excludes the copy (Field 8 "Disallow paths touching the removed group"). Options: (a) any hop (built); (b) the final
  hop only.

- **Q18 How families are written and compared** (round 46). Built: exact string equality of `family` fields
  (`Anthropic` and `anthropic` are two families; test HLP-16). Options: (a) exact strings (built); (b) the curator writes
  one frozen list of family names and every `family` value must be one of them (refused otherwise).
- **Q19 "xz personally if operating"** (round 46). Built: xz operates when `owners.operator.name` is exactly `xz`; then
  the runner is xz personally, matched by a capturer whose `name` is exactly `xz`, and the operator entry's `family`
  string is not compared (HLP-11..14). Options: (a) as built; (b) a separate value `operator_is_xz` true|false; (c) xz
  operating also counts the operator entry's family as a runner family.
- **Q20 When an inconsistent capture owner is caught** (round 46). The values can name a capture owner whose family needs
  a permission set to no; every run would then end INCONCLUSIVE. Built: caught at scoring (CAPTURER_MISMATCH), as item
  9A asks. Options: (a) at scoring only (built); (b) also refuse such values at `check-values` and `freeze`, so the
  freeze cannot hold them.
- **Q21 xz capturing while not operating** (round 46). Built: xz's capture needs a permission only if the `family`
  written for xz equals the builder's family (HLP-17). Options: (a) as built; (b) xz never needs a permission; (c) xz
  always needs the runner permission.

## Round 46 changes (item 9A)

- `owners.builder` and `owners.operator` are `{name, family}` (were bare strings): Field 10's check needs both families,
  and b17d315 held neither. This changes the shape of an existing value; its template entry stays `null`.
- Two new values, present and `null` in the template; refused while null (NULL_VALUE), missing (MISSING_VALUE) or not a
  boolean (WRONG_TYPE).
- `missingCapturePermissions` in `host-loss-core.mjs`; the check runs inside the existing CAPTURER_MISMATCH step.
- Fixture permissions are both false; the base capturer's family matches neither owner, so every earlier scenario keeps
  its verdict. New scenarios HL-F52 (builder-family capture owner, permission no: INCONCLUSIVE) and HL-F53 (one family
  for builder, operator and capturer, both yes: PASS).
- Tests HLP-01..HLP-20 plus the per-permission sweep (missing, null, seven wrong types, template null). Three mutations
  of the new check (no check; no xz rule; either permission suffices when families coincide) each fail at least one test.
- instrument_sha256 360623cd3df1ae737a030bc2520323a743801cd2533b3c3bdd59acfec6d02ebe; rehearsal_sha256
  ec132e6a81a98adf9ad4552fece4ff8cbcaef2a3fdff53bca939d7adba463e06 (both changed because the instrument changed).

## Freeze candidate (relay #35)

Claude Code (Anthropic), 19 Dec 2026, on branch `claude-code/host-loss-001-freeze-candidate`, stacked on #369
(0e4709c). TEST-ONLY. $0. No values chosen: every value in the template stays `null`. Fixes the review NOTEs from round
46 (Grok Bot OMN-X1797680744331, Kimi OMN-X1797681424991, Claude Duet OMN-X1797687862178). Each fix has tests named
after the finding; each of those tests fails at 0e4709c and passes here (33 tests). Two guard tests pass at both
commits: values.test_only = 1 is still refused, and test_only true on the real path is still FIXTURE_ON_REAL_PATH.

| NOTE | Fix in `host-loss-core.mjs` | Tests |
|---|---|---|
| Grok Bot N2 | `isStr()` trims before the non-empty check, so a whitespace-only string is refused wherever a non-empty string is required (values: WRONG_TYPE; file row: INCOMPLETE_ROW; capture copy: MALFORMED_CAPTURE) | HL-G09 (10 tests) |
| Grok Bot N3, Kimi N3 | `test_only` on files, freeze and capture is either absent or exactly `true` (values already was): otherwise files gives INCOMPLETE_ROW, freeze FREEZE_MISMATCH, capture MALFORMED_CAPTURE. `true` on the real path stays FIXTURE_ON_REAL_PATH | HL-G10, K-F2, K-C4, K-Z1 (7 tests) |
| Grok Bot N4 | the stale "proven" in the hop-mapping comment is gone (any status, proven or not: Q1); `checkCopy()` requires every `redirect_chain` hop to be an http(s) URL, so a bad hop is caught on copies the scorer ignores (ineligible source, file not in the list) | Grok Bot N4 comment, HL-G07, K-C1, N4-num, N4-empty (7 tests) |
| Kimi N2 | a repeated (file_id, source_id) copy pair is MALFORMED_CAPTURE, whatever its URL or source | K-C3 (3 tests) |
| Claude Duet HLC-N1 | `parseStrictJson` refuses a leading UTF-8 byte-order mark given as bytes (EF BB BF) before TextDecoder drops it | HLC-N1 (6 tests) |

No outcome order, value key or Field 6 rule changed. All 53 rehearsal receipts are byte-identical to 0e4709c's apart
from the instrument hash and the freeze and capture hashes that carry it. No earlier test's expectation changed. One
reason changes outside the repo's tests: a non-http(s) redirect hop on an eligible copy (Grok Bot's HL-G07 probe,
Kimi's K-C1) was AMBIGUOUS_GROUP and is now MALFORMED_CAPTURE; the verdict stays INCONCLUSIVE.

- instrument_sha256 8b10c7d485ead7bd4c20de261e684f8b59829aa1ad11ab164ede6588bb2f728c
- rehearsal_sha256 035e7fa50819d6b16012f3c17b56d835a49016b16545dc1723e4816ba40b4a0a

## Scenario table (rehearsal)

HL-F01 PASS all recovered · F02 FAIL 404s · F03 PASS floor 1/2 · F04 FAIL stale bytes · F05 FAIL 410 · F06 FAIL index
absent · F07-F10 INCONCLUSIVE 5xx / 429 / timeout / truncated · F11 INCONCLUSIVE missing capture · F12 PASS witness beside
a 5xx · F13 MISSING_PIN · F14 PIN_MISMATCH · F15 PASS M1 fallback · F16 MISSING_PIN under fallback · F17 MALFORMED_PIN ·
F18-F19 AMBIGUOUS_GROUP host / redirect · F20 FAIL redirect into removed group · F21 FAIL alias · F22 DUPLICATE_ROW · F23
ZERO_ELIGIBLE_ROWS · F24 FIXTURE_ON_REAL_PATH · F25 EXECUTION_FAILURE · F26 FAIL unproven · F27 FAIL new mirror ignored ·
F28 FAIL / F29 PASS each hosting group · F30 FAIL one_group / F31 PASS two_groups · F32 PASS serializer / F33 FAIL static
raw / F34 FAIL unreadable · F35 INCOMPLETE_ROW · F36 CAPTURE_OUTSIDE_WINDOW · F37 CAPTURE_NOT_BOUND · F38-F39 TIME_ORDER
· F40 PASS replay in time · F41 INSTRUMENT_MISMATCH · F42 FREEZE_MISMATCH · F43 CAPTURER_MISMATCH · F44 SLICE_MISMATCH ·
F45 MALFORMED_CAPTURE · F46 PASS capped sample · F47 FAIL 3/4 boundary · F48-F50 AMBIGUOUS_GROUP group entries · F51
INCOMPLETE_ROW · F52 CAPTURER_MISMATCH (builder-family permission no) · F53 PASS one family, both permissions yes.

The rehearsal hash depends on the instrument's sha256 (each receipt carries it), so it changes with any code change; two
runs of the same code give the same hash.

## Q20 (b) (relay #35, curator decision DL-0135)

The curator chose README Q20 option (b): values whose capture owner lacks a Field 10 permission it needs are refused at
`check-values` (exit 2, one `CAPTURE_OWNER_LACKS_PERMISSION` line per missing permission) and at `freeze` (refused,
nothing written), as well as at scoring (CAPTURER_MISMATCH, unchanged; HL-F52 keeps its verdict). New export
`capturePermissionConflicts(values)` in `host-loss-core.mjs`. Tests Q20-01..Q20-03 (each at check-values and at freeze)
fail on 3b2194e and pass here; Q20-04 and Q20-05 are guards that pass on both. 422/422 on Node 24.14 (also network
blocked) and Node 22.24; rehearse 53/53, 45 branches. instrument_sha256 5d4bcc4ca18e6b916fcfd298cdf1c20d64c57dfd4e4642003484308a947d1d06;
rehearsal_sha256 07a14a73ac51272885b77ed7d6d32a539175a8a212e2eedf06c8876c96428ed2 (both change with any code change).

## N47-1 and KB-1 (relay #35, milestone-1 freeze)

Claude Code (Anthropic), 20 Dec 2026, on branch `claude-code/host-loss-001-freeze` from #370's bce07fd. $0.

- **N47-1 (Claude Duet, round 47; `capture/proposals/N47-1.patch`, applied as written).** The curator put the capture plan
  in the freeze (DL-0135: "frozen at milestone 1 beside the values and named in the freeze"). `freeze` now requires
  `--capture-plan P` and writes `capture_plan_sha256` = sha256 of P's bytes; `score` accepts that key when it is 64
  lower-case hex (any other value, or any other unknown key, stays FREEZE_MISMATCH). `freezeRecord` takes
  `capturePlanBytes`. Two comment lines name the new flag and field. Tests N47-01..04 fail on bce07fd and pass here;
  N47-05..07 are guards that pass on both. The four Q20 freeze tests now pass `--capture-plan` (expectations unchanged;
  without the flag they would stop at MISSING_VALUE). No outcome order, value key or Field 6 rule changed.
- **KB-1 (Kimi NOTE).** The test count in this README said 414; it is 435.
- instrument_sha256 was 5d4bcc4ca18e6b916fcfd298cdf1c20d64c57dfd4e4642003484308a947d1d06 (bce07fd, the one Kimi
  accepted) and is now fe52cef39ae6ddf554b47f1d0c3bb49cc48b42384af7c6fc16116238a6b57561; rehearsal_sha256 is now
  dd6d0f37c75e56840095e5bfb1b1aca1a191d937c11450ae2ab89a7dfbc3640a (rehearse 53/53, 45 branches). Both change with any
  code change.

**The milestone-1 freeze** (20 Dec 2026, frozen_at 2026-12-20T03:24:29Z) is in `freeze-2026-12-20/`: the curator's
values, the file list, the capture plan and the freeze record naming them and instrument_sha256 fe52cef3…; its
README lists every hash and what to read before the capture.
