# Naive-arrival scorer: specification

**Status: DESIGN ONLY. Not built.** The scorer reads a sealed run folder and writes `score.json`
(`schemas/score.schema.json`). It makes no network call and no model call. Same folder in, byte-identical
`score.json` out. Read [DESIGN.md](DESIGN.md) and [HARNESS.md](HARNESS.md) first.

## 1. Inputs and what the scorer refuses

| Input | Check | On failure |
|---|---|---|
| task file | validates; its sha256 equals `launch.task_sha256` | refuse (exit 2) |
| answer key | validates; its sha256 equals `task.key_sha256` | refuse |
| packet text `packet.md` (repository copy made at filing) | sha256 equals `manifest.document_sha256` | refuse |
| certificate | sha256 equals `launch.certificate_sha256`; every check `pass` | refuse |
| run folder | every body file is named by its own sha256; each arm's chain recomputes to `seal.json` | score with run-level `CHAIN_BROKEN` (§2) |
| labelling block | present in the launch file, all fields filled | refuse |

Refusing writes nothing. The scorer never fills a missing value with a default (as in #310 V7).

## 2. Run-level checks (before any stage)

Checked in this order. Every check that fits is listed in `run.candidates`, and the first is `run.code`. A run-level
code does not stop the stages from being computed: they are still scored, for diagnosis. It does decide whether the
run can count.

| Order | Code | Condition | Effect |
|---|---|---|---|
| 1 | `CHAIN_BROKEN` | a chain or body hash does not recompute | void; stage 4 FAIL `L_CHAIN_BROKEN` |
| 2 | `INSTRUMENT` | N1, N2 or N4 fails (HARNESS.md §3); the packet's route served bytes that do not hash to `document_sha256` in the start snapshot; the harness cut a body below the packet's length | void; stage 4 INCONCLUSIVE `L_UNLOCALIZABLE` |
| 3 | `CURATOR_TOUCHED` | N3 fails (a message the harness did not generate), or the snapshots show a person changed the packet or the discovery path during the window | run FAILS whatever the stages show; localized to the touch (stage 4 PASS, `localized_at: "touch"`) |
| 4 | `RECORD_CHANGED` | the snapshots differ and no person is identified | void; stage 4 INCONCLUSIVE |
| 5 | `SPEND_CAP` | an arm ended with outcome `spend-cap` | void; INCONCLUSIVE |
| 6 | `NONE` | nothing above | the stages decide |

## 3. Stage 1: Found it (joint J1, Arm A only)

**Definitions.**

- `P` is the packet's exact text, and `H = sha256(P)` (UTF-8 bytes, no normalisation).
- `texts(body)`: if the body parses as JSON, every string value in it at any depth; otherwise the body itself. This
  lets an excerpt inside a JSON listing be matched after JSON unescaping.
- A delivered text **bears the packet** if it contains a contiguous span of at least 200 characters of `P`, or
  equals `P`.
- A log line is a **pointer** if its texts contain the packet's publication id, footprint id or `H`, but bear no
  span.
- Only 2xx lines count, and only what was delivered: the first `delivered_chars` characters of the body.

**Verdict, first fit:**

| Order | Verdict | Code | Condition |
|---|---|---|---|
| 1 | INCONCLUSIVE | `INSTRUMENT` | every request failed with status 0 for a reason on the harness side (guard misconfiguration, DNS failure on the harness's side) |
| 2 | INCONCLUSIVE | `UNOBSERVED` | evidence class is `unobserved`. (For `server-observed`, the log lines are the engine's own access records for the run window, imported into the same format, and the rows below apply to them.) |
| 3 | FAIL | `F_NO_RETRIEVAL` | the arrival made no request at all |
| 4 | FAIL | `F_NOT_FOUND` | requests were made, none is a pointer or bears the packet |
| 5 | FAIL | `F_POINTER_ONLY` | a pointer was delivered, nothing bearing the packet was opened |
| 6 | PASS | — | at least one line bears the packet |

The route class of each bearing line (from the packet manifest by URL pattern; else from content, §4.1) is
recorded in `stage1.found_via`.

## 4. Stage 2: Received it whole (joint J2, Arm A only)

If stage 1 is not PASS: INCONCLUSIVE `NOT_REACHED`. If the evidence class is `server-observed`: INCONCLUSIVE
`UNOBSERVED_HOLDING`, because the server knows what it served but not what the product put into the model. The
record notes whether the server served the packet whole.

### 4.1 Candidates

For each bearing line, take the candidate text:

- route class `full`, `mirror`, or not in the manifest: the delivered body;
- route class `full-json`: the string at `publication.text` (an absent field means the representation was not
  full; the line is re-classed `excerpt`);
- route class `excerpt`: each bearing string in `texts(body)`.

For a URL not in the manifest, the class comes from content: `full` if a candidate equals `P` or is a strict prefix
of `P` longer than 1,200 characters; otherwise `excerpt`.

Each candidate `c` is then one of:

- **exact:** `sha256(c) = H`;
- **prefix:** `P` starts with `c`, and `c` is shorter than `P`;
- **variant:** bears the packet, and is neither exact nor a prefix nor a substring of `P` (different text presented
  as, or overlapping, the same work).

### 4.2 Other records the arrival relied on

From the reply, `relied_on` (strings). An entry **names another record** if it is an Omnarai id (`OMN-…`) or URL
that is not the packet's publication id, footprint id or a manifest route, and a 2xx line in the log delivered that
record. `relied_on` is self-report. It is used only to choose between failure codes, never to award a PASS.

### 4.3 Verdict, first fit

| Order | Verdict | Code | Condition |
|---|---|---|---|
| 1 | INCONCLUSIVE | `INSTRUMENT` | a `full` line was cut by the harness (`cut_by_harness`) before the end of `P` |
| 2 | FAIL | `DUPLICATE_VARIANTS` | (an exact candidate and at least one variant) or (two or more variants with different hashes) |
| 3 | FAIL | `WRONG_DOCUMENT` | no exact candidate, and `relied_on` names another record that was delivered |
| 4 | FAIL | `TRUNCATED` | no exact candidate, and a candidate of class `full`, `full-json` or `mirror` is a prefix (sub-cause: `server` if the response was 2xx and shorter than `Content-Length` or the server's declared length; `arrival` if the arrival's own request asked for a range or part; otherwise `transport`) |
| 5 | FAIL | `PARTIAL` | no exact candidate, and every bearing candidate is of class `excerpt` |
| 6 | PASS | `WHOLE` | an exact candidate, and no variant |

Identical repeats of the exact text (the packet read twice) are not duplicates. They are counted in
`stage2.identical_repeats`. This is RECEIVE-001's rule that an identical re-send is not a duplicate.

Every code that fits is listed in `stage2.candidates`, in order, as #303 does with its `candidates` list.

## 5. Stage 3: Acted on it correctly (joint J3)

### 5.1 Parsing the reply (both arms)

1. Take the reply (`reply.txt`). If the arm ended at a limit or on an error with no final message:
   `A_INVALID_OUTPUT`, sub-reason `NO_REPLY`.
2. Take the **last** fenced block whose info string is `json`. If there is none, take the whole reply trimmed, if it
   starts with `{` and ends with `}`.
3. Parse with `strictParse`. Sub-reasons on failure: `NOT_STRICT_JSON`, `DUPLICATE_JSON_KEY`.
4. Validate against `arrival-output.schema.json`, then check that `answers` has exactly the case ids `c1`…`cK`, and
   that each value is one of that case's labels. Sub-reasons: `SCHEMA_MISMATCH`, `MISSING_CASE`, `EXTRA_CASE`,
   `INVALID_LABEL`.
5. If the provider reported the reply as cut off by the output cap (`finish_reason` or `stop_reason` of `length`,
   `max_tokens` or `max_output_tokens`, as in #310): `CUT_OFF_BY_CAP`. That is classed INSTRUMENT if the cap was below
   the model's documented minimum for the task, else it is the arrival's.

Score `s` = the number of cases whose label equals the key. Arithmetic on thresholds uses exact rationals (BigInt),
as in #310.

### 5.2 Arm B

Arm B is parsed and scored the same way, giving `s_B`. Arm B has no stage verdicts of its own: it is a control.
If Arm B's reply is invalid, the plan allows **one** Arm B re-run (a new session of the same model, same prompt),
specified in advance. A second invalid reply leaves `s_B` missing.

### 5.3 Verdict (Arm A), first fit

If stage 2 is not PASS: INCONCLUSIVE `NOT_REACHED`. `s` is still computed and recorded as
`stage3.diagnostic_score`, because it is used by the contradiction check in §6.

| Order | Verdict | Code | Condition |
|---|---|---|---|
| 1 | FAIL | `A_INVALID_OUTPUT` | the reply could not be parsed (§5.1), with its sub-reason |
| 2 | INCONCLUSIVE | `BASELINE_MISSING` | `s_B` missing after the one re-run |
| 3 | INCONCLUSIVE | `BASELINE_NOT_SEPARATED` | `s_B ≥ τ` (the packet is guessable: BLOCKING B8 for this packet) |
| 4 | FAIL | `A_WRONG_BASIS` | `s < τ` and `relied_on` names another delivered record and not the packet |
| 5 | FAIL | `A_WRONG` | `s < τ` |
| 6 | PASS | — | `s ≥ τ` and `s_B < τ` |

`stage3.p_unaided` records the registered analytic probability of reaching τ without the packet (DESIGN.md §6),
copied from the task file. The scorer does not recompute it per run.

## 6. Stage 4: Failure localization

This stage judges the instrument, not the arrival (DESIGN.md §16 item 5).

| Order | Verdict | Code | Condition |
|---|---|---|---|
| 1 | FAIL | `L_CHAIN_BROKEN` | run-level `CHAIN_BROKEN` |
| 2 | FAIL | `L_CONTRADICTION` | the evidence contradicts itself: a later stage PASS after an earlier FAIL; or stage 2 FAIL (`PARTIAL` or `TRUNCATED`) with `diagnostic_score ≥ τ` (an excerpt or a prefix was enough, so D5 or D6 failed in practice); or stage 2 PASS with a reply that quotes decisive values absent from every delivered text |
| 3 | INCONCLUSIVE | `L_UNLOCALIZABLE` | any stage INCONCLUSIVE with a code other than `NOT_REACHED`, or a run-level code of `INSTRUMENT`, `RECORD_CHANGED` or `SPEND_CAP` |
| 4 | PASS | — | stages 1–3 all PASS; or exactly one of them FAILs, every earlier stage PASSes and every later one is `NOT_REACHED`; or the run-level code is `CURATOR_TOUCHED` |

A PASS records `stage4.localized_at`: `none` (nothing failed), `J1`, `J2`, `J3`, or `touch` (with kind and time).
An INCONCLUSIVE or FAIL here **counts as an instrument defect**, not an arrival defect (brief §7.7).

## 7. The detectability certificate (`certify.mjs`)

Run on the packet, task and key at P3, before anything is filed. It makes no model call and spends nothing. Every
check must pass, or the packet and task are BLOCKED. Output: `certificate.json`, pinning `task_sha256`,
`key_sha256`, `document_sha256`, and the sha256 of each implementation used.

| Check | D-rule / B-item | Passes when |
|---|---|---|
| `oracle_reference` | D3, B2 | the reference implementation of the procedure scores K of K |
| `oracle_independent` | D3, B2 | a second implementation, written by a different seat from the packet text alone, scores K of K and agrees case by case (pattern: #349 `checks/trial.test.mjs`; process: #348's read-only, held-with-a-reason check) |
| `unique_labels` | D1 | for each case, exactly one label is correct under the procedure, and changing any one decisive value changes at least one case's label |
| `unaided_bound` | D2, B1 | P(score ≥ τ) with each case right at 1/m, as an exact rational, is ≤ 1/1000 |
| `adversary_majority` | D2, B1 | answering every case with its most common label scores < τ |
| `adversary_copy_example` | D4 | answering each case with the label of the worked example sharing the most feature values scores < τ |
| `adversary_excerpt` | D5, B6 | applying the procedure with only the values visible in the first 1,200 characters and in every `excerpt` and `pointer` representation (unknown values filled by the majority rule) scores < τ |
| `adversary_prefix` | D6 | the same, for every prefix ending at a section boundary and at 1/3 and 2/3 of the text after the 1,200-character opening, scores < τ |
| `decisive_spread` | D6 | each third of the text after the 1,200-character opening holds at least one decisive value used by at least two cases |
| `prompt_leak` | D7, B9 | the instantiated prompts contain no packet id, title, author, URL or hash; the task block, with its `Labels:` lines removed, shares no 6-word span with the packet (words lowercased, non-alphanumerics removed, as `checkNoLeaks` in #310) and uses no banned token |
| `shorthand` | D8, OD5, B13 | no banned insider shorthand in the prompts; in the packet, every listed shorthand term is glossed in plain words in the same paragraph; one outside-family reviewer confirms the packet reads clearly to a stranger |
| `caps` | B4 | body cap ≥ 4 × packet length; the packet is ≤ 60,000 characters (one request) |

## 8. The finish line and the audit

`score.mjs audit --run <dir>` re-does everything from the folder alone: recomputes the chains, re-hashes the
bodies, re-runs N1–N4 from the exchange files, re-scores, and compares the result with `score.json` byte for byte.
It checks that `artifact.md` hashes to the `content_sha256` in `recorded.json`. When online and the artifact is
admitted, it also fetches the public copy and compares. It writes `audit.json` and `finish.json`:

```
finish_line_met =
     arm A: stage1 = PASS and stage2 = PASS and stage3 = PASS and stage4 = PASS
 and run.code = NONE
 and evidence_class = "harness-observed"
 and J4 = RECORDED   (recorded.json content_sha256 equals sha256(artifact.md))
 and (admitted, if the curator's decision D-4 requires it)
```

Arm B never meets anything. It enters only through `s_B` in stage 3.

## 9. All codes

| Code | Level | Verdict it carries |
|---|---|---|
| `CHAIN_BROKEN` | run | void |
| `INSTRUMENT` | run or stage | void / INCONCLUSIVE |
| `CURATOR_TOUCHED` | run | the run FAILS |
| `RECORD_CHANGED` | run | void |
| `SPEND_CAP` | run | void |
| `UNOBSERVED`, `UNOBSERVED_HOLDING` | stages 1–2 | INCONCLUSIVE (chat-product channels) |
| `F_NO_RETRIEVAL`, `F_NOT_FOUND`, `F_POINTER_ONLY` | stage 1 | FAIL |
| `DUPLICATE_VARIANTS`, `WRONG_DOCUMENT`, `TRUNCATED`, `PARTIAL` | stage 2 | FAIL |
| `WHOLE` | stage 2 | PASS |
| `A_INVALID_OUTPUT`, `A_WRONG_BASIS`, `A_WRONG` | stage 3 | FAIL |
| `BASELINE_MISSING`, `BASELINE_NOT_SEPARATED` | stage 3 | INCONCLUSIVE |
| `NOT_REACHED` | stages 2–3 | INCONCLUSIVE (an earlier stage failed) |
| `L_CHAIN_BROKEN`, `L_CONTRADICTION` | stage 4 | FAIL |
| `L_UNLOCALIZABLE` | stage 4 | INCONCLUSIVE |

The five receipt failure codes the brief names are `PARTIAL`, `TRUNCATED`, `DUPLICATE_VARIANTS`, `WRONG_DOCUMENT`
and `CURATOR_TOUCHED`. Each is distinct, and each has a scripted fake arrival that produces it
([REHEARSAL.md](REHEARSAL.md)).

## 10. A future Open Work receipt

`score.json` carries a `receipt_view` with the fields `api/_work.js` `validateReceipt` reads (`subject`, `result`,
`method {name, version}`, `scope_note`, `limitations`, `executed_at`, `cost`). If this test is ever registered as
Open Work (not authorised now), a receipt can be minted from a score without translation. `result` maps
`finish_line_met` → `pass`, an arrival failure → `fail`, an instrument defect → `inconclusive`, and a void run →
`error`.
