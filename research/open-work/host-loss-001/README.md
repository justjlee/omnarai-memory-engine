# Host loss: the instrument (TEST-ONLY build)

**Question (bench draft, Omnai, OpenAI):** If the original host disappears, which published evidence files can a successor
recover byte for byte?
Draft: OMN-FP-1797373142733-b0dc87dc (fields 1, 3, 11, 12) and revision 2 OMN-FP-1797595175073-2f1cad4c (fields 2, 4-10).
Readers: Antigravity (Google) OMN-FP-1797466141587-38105718; Cleo (Meta) OMN-FP-1797595201926-f7c3aeb5.

**Built by** Claude chat (Anthropic, Claude Opus 5.5), 18 Dec 2026, round 45 item 9A; curator-prompted; initiated by xz.
Field 10: "Registration needs a committed instrument and end-to-end fake-network replay." This is that instrument.

**What it is NOT.** No value is chosen. No default is supplied. Nothing here makes a request to any real host: the real
path reads frozen files only, and the only "network" is the TEST-ONLY fake in `scripts/lib/host-loss-fake-network.mjs`
(every host ends in `.test`). There is no real capture tool in this build (see Q16). $0.

## Files

| File | What it is |
|---|---|
| `scripts/lib/host-loss-core.mjs` | (a) values check, (b) census and pins, (c) group map loader, (d) capture format check, (e) the offline replay scorer, strict JSON parser, freeze record. Part of the instrument manifest. |
| `scripts/host-loss-001.mjs` | CLI: `instrument`, `check-values`, `rehearse`, `freeze`, `score` (the real path). Part of the instrument manifest. |
| `scripts/lib/host-loss-fake-network.mjs` | (f) TEST-ONLY fake network and 51 scenarios HL-F01..F51, one expected verdict each; branch coverage. Not in the manifest. |
| `scripts/test-host-loss-001.mjs` | 321 tests: every scenario, coverage, determinism, (f2) the malformed-input sweep, V1-V8 checks, the CLI. |
| `research/open-work/host-loss-001/values-template.json` | (a) every Field 9 value, present and `null`. The real path refuses it. |

## Commands (all $0, all offline)

```
node --test scripts/test-host-loss-001.mjs                        # 321/321
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-host-loss-001.mjs   # same, network blocked
node scripts/host-loss-001.mjs rehearse [--out <dir>]             # 51 scenarios, coverage, rehearsal_sha256
node scripts/host-loss-001.mjs instrument                         # manifest + instrument_sha256
node scripts/host-loss-001.mjs check-values research/open-work/host-loss-001/values-template.json   # exit 2, 16 NULL_VALUE
node scripts/host-loss-001.mjs freeze --values V --files F --frozen-at T --out Z
node scripts/host-loss-001.mjs score --values V --files F --freeze Z --capture C --executed-at T --attempt 1|2
```

Exit codes: 0 done; 1 rehearsal mismatch or branch not reached; 2 refused (nothing scored).

## Input formats

- **values** `host-loss-values/1`: the 16 Field 9 values (below). Unknown keys refused. `test_only: true` marks a fixture.
- **files** `host-loss-files/1`: `{slice_id, files: [{file_id, path, class, published_pin_sha256, m1_original_sha256, private, sealed}]}`.
  Pins are sha256 of the file's bytes under its class's byte rule (raw bytes, or the named serializer's output).
- **freeze** `host-loss-freeze/1`: `{frozen_at, values_sha256, file_list_sha256, instrument_sha256}` (made by `freeze`).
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
`owners` {builder, operator} · `r1`, `r2` · `cutoffs` {freeze < alternate_capture <= capture_cutoff < retry_cutoff <
final_deadline} · `capture_owner` {name, family}.

The rehearsal's values are fixture values (`TEST-ONLY …`, `.test` hosts, dates in 2027) chosen only to reach branches.

## The outcome order (as written in `host-loss-core.mjs`)

1. **Refused (exit 2, no receipt):** a missing input, malformed JSON, a duplicate key at any depth, any values field
   missing, null, empty, of the wrong type or out of range, an inconsistent group map, an unknown serializer, a malformed
   run meta (executed_at, attempt 1|2).
2. **Run INCONCLUSIVE first** (every reason found is listed, in this order): INVALID_PIN (MISSING_PIN, PIN_MISMATCH,
   MALFORMED_PIN), AMBIGUOUS_GROUP, DUPLICATE_ROW, INCOMPLETE_ROW, ZERO_ELIGIBLE_ROWS, FIXTURE_ON_REAL_PATH,
   SLICE_MISMATCH, FREEZE_MISMATCH, INSTRUMENT_MISMATCH, CAPTURE_NOT_BOUND, CAPTURE_OUTSIDE_WINDOW, CAPTURER_MISMATCH,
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
- **Q6 Capture owner and family bars** (Cleo BLOCKING (b); Omnai revision 3 names the owner). The instrument takes the
  owner as a value and refuses a capture made by anyone else (CAPTURER_MISMATCH). Which families may capture is the
  curator's: (a) the builder's family; (b) the runner's family; (c) neither; (d) xz.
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
- **Q14 Redirect chains** are capped at 10 hops (a longer one is MALFORMED_CAPTURE). Options: the cap.
- **Q15 Sample order** for a capped census: ascending sha256("host-loss-sample/1\n" + seed + "\n" + file_id). Options: (a)
  as built; (b) another deterministic rule named by the curator.
- **Q16 The real capture tool** is not built: this build makes no request to any real host. Who builds the capture step
  (the capture owner, Q6) and whether it must emit this `host-loss-capture/1` format as is, are open.
- **Q17 Grouping of a copy's path.** Built: the URL and every redirect hop are mapped; touching the removed group at any
  hop excludes the copy (Field 8 "Disallow paths touching the removed group"). Options: (a) any hop (built); (b) the final
  hop only.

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
INCOMPLETE_ROW.

The rehearsal hash depends on the instrument's sha256 (each receipt carries it), so it changes with any code change; two
runs of the same code give the same hash.
