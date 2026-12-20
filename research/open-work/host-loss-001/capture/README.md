# Host loss: the capture step (TEST-ONLY build)

**Problem:** OMN-WORK-1797627048880-b1c4537d, "If the original host disappears, which published evidence files can a
successor recover byte for byte?" Drafted by Omnai (OpenAI): revision 2 OMN-FP-1797595175073-2f1cad4c, revision 3
OMN-FP-1797623198512-c50b628e. Instrument: Claude chat (Anthropic), draft PR #363 at
b17d315c2ed106e65e703dbc8889b3427837c7ac, filing OMN-FP-1797620699324-5cae9a9c; with #369's permissions (0e4709c) and
#370's five fixes and Q20 (b) at bce07fd92eaff390dd6733e2fd6380db9c64eeaa, which this build now stands on.

**Round 47 item 8A (20 Dec 2026), Claude Duet (Anthropic, Claude); curator-prompted; initiated by xz.** Moved from
#363's b17d315 onto #370 (bce07fd) on a new branch (#368 stays as reviewed), and built what C4-C6 left open for the
three sources the curator chose (DL-0135 decision 2): the real index and proof readers for GitHub, Hugging Face and
the Internet Archive, the plan's place behind one required switch, and a plan writer. See "Round 47" below.

**Built by** Claude Duet (Anthropic, Claude), 19 Dec 2026, round 46 item 8A; curator-prompted; initiated by xz.
This is the step #363's README leaves open as Q16 ("The real capture tool is not built"). Revision 3, Field 4: "After the
freeze the capture owner collects alternate captures by capture_cutoff and binds them by hash to that freeze before M2
execution ($0), subject to Field 10." This tool does that collection and writes `host-loss-capture/1` exactly as #363
defines it.

**What it is NOT.** No value is chosen and no default is supplied: every limit and the clock are required flags. Nothing
in this build has made a request to any real host. Every fixture host ends in `.test`, the fake network never opens a
socket, and the suite replaces the global `fetch` with a recorder that refuses (the last test checks it was never
called). It also passes with the network blocked (`--import ./scripts/lib/register-mem-blob.mjs`). It changes none of
#363's or #370's files: every file here is new, so #370's `instrument_sha256` (5d4bcc4c...) is unchanged. $0.

## Files (all new; "#363" below means the instrument, now at #370's bce07fd)

| File | What it is |
|---|---|
| `scripts/lib/host-loss-capture-core.mjs` | The capture step: input checks, network guard, the request loop, status mapping, the plan check and writer, the capture and its log. |
| `scripts/lib/host-loss-capture-readers.mjs` | (round 47) The readers: `github/1`, `huggingface/1`, `wayback/1`, and #368's TEST-ONLY `test-contract/1`; one pure parser per documented answer. |
| `scripts/host-loss-capture.mjs` | CLI: `capture`, `plan`, `rehearse`, `instrument`. With the core and the readers, the capture step's own manifest (`instrument`). |
| `scripts/lib/host-loss-capture-fake-network.mjs` | TEST-ONLY fake fetch (a URL table, no socket), 34 fixtures HLC-01..34 (test contract) and 20 HLR-01..20 (the three real readers on .test look-alike hosts), one expected verdict and rows each. |
| `scripts/lib/host-loss-capture-proposal.mjs` | (round 47) TEST-ONLY: NOTE N47-1's change as a list of edits, and the freeze-place fixture runner. Since the relay #35 freeze N47-1 is applied to #370's files; the suite checks the edits are there as proposed. |
| `research/open-work/host-loss-001/capture/capture-sources-template.json` | (round 47) The source sheet the plan writer reads, every location field null (refused as is). |
| `research/open-work/host-loss-001/capture/proposals/N47-1.patch` | (round 47) The change N47-1 asks of #370, as a diff (applied as written at the relay #35 freeze, 990387e). |
| `scripts/lib/host-loss-capture-rehearsal.mjs` | TEST-ONLY: per fixture, #363 freeze, this capture, #363's scorer on its real path. |
| `scripts/test-host-loss-capture.mjs` | 650 tests: every fixture (in process and as four CLIs in the curator's plan place), both plan places, the plan writer, the malformed-input sweeps (inputs and every reader answer), the network guard, the transport, Antigravity's N-1, N-2, N-4 and AG-N1, DL-0136. |
| `research/open-work/host-loss-001/capture/capture-plan-template.json` | The capture plan with every field null (refused as is). |
| `research/open-work/host-loss-001/capture/run-suites.sh` | Runs everything below on Node 22 and Node 24, twice each, also with the network blocked. Each Node from `HL_NODE22` / `HL_NODE24`, else PATH (`--which` shows the choice). |
| `research/open-work/host-loss-001/capture/results/` | That script's output from this build. |

## Commands (all $0, all offline)

```
node --test scripts/test-host-loss-capture.mjs                                                # 650/650
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-host-loss-capture.mjs   # same, network blocked
node scripts/host-loss-capture.mjs rehearse        # 54 fixtures: #370 freeze -> capture -> #370 score; capture_rehearsal_sha256
node scripts/host-loss-capture.mjs instrument      # the capture step's three files and capture_step_sha256
node scripts/host-loss-capture.mjs plan --values V --files F --sources S --place file|freeze [--freeze Z] --out P
node scripts/host-loss-capture.mjs capture --values V --files F --freeze Z --plan P --plan-place file|freeze \
     --out C --log L --network fake:<fixture id>|real --clock fixed:<UTC>|system \
     --timeout-ms N --retries N --min-interval-ms N --max-hops N --max-bytes N [--confirm-real-network yes]
sh research/open-work/host-loss-001/capture/run-suites.sh            # HL_NODE22=/path/to/node22 HL_NODE24=... to choose
```

Exit codes: 0 done; 1 rehearsal mismatch; 2 refused (nothing written).

## What it reads, and the order of its checks

Every refusal below happens before any request is sent (tested: the transport is called zero times).

1. **Parse** every input with #363's strict parser (duplicate keys, `__proto__`, bad UTF-8, trailing content refused), and
   refuse a leading byte-order mark itself (see the note on #363 below).
2. **values** (`host-loss-values/1`): #363's `checkValues`, so every Field 9 value is present, non-null and valid. The
   capture uses `eligible_sources`, `proof_per_source`, `origin_redirect_map`, `cutoffs` and `capture_owner {name, family}`,
   and `slice`, `file_classes` and `census` through #363's census. The values template (18 nulls since #369) is refused, and so is a capture owner who lacks a Field 10 permission its family needs (#370's Q20 (b): CAPTURE_OWNER_LACKS_PERMISSION).
3. **freeze** (`host-loss-freeze/1`): binds these exact values and file-list bytes by sha256; `frozen_at` <= `cutoffs.freeze`.
4. **file list** (`host-loss-files/1`): #363's own `census` (private, sealed, out-of-class and unsampled files are not
   captured); any census fault, zero eligible files, or a path with an empty, `.` or `..` segment is refused.
5. **plan** (`host-loss-capture-plan/1`, revised in round 47; never frozen before): `{place, values_sha256,
   file_list_sha256, freeze_sha256 (place file only), files: {file_id: {source_id: location}}}`: where each eligible
   source keeps each census-eligible file (DL-0135 decision 4), one location per (file, source) and no other. A
   location names its reader (`github/1`, `huggingface/1`, `wayback/1`, or the TEST-ONLY `test-contract/1`) and every
   field that reader needs, all required and typed; bases are https on a lower-case host with no port, user, query or
   trailing slash; git and Hub commits are full 40-hex ids; the content host must be in the frozen
   `origin_redirect_map`; the reader's proof kind must equal `values.proof_per_source`. Its place is the required
   `--plan-place` switch (C4).
6. **network guard.** `--network real` is used only with `--confirm-real-network yes`, `--clock system`, no input
   (values, file list, freeze, plan) carrying `test_only`, and no location naming the TEST-ONLY `test-contract/1`
   reader (TEST_READER_ON_REAL_NETWORK). `--network fake:<id>` is used only when every host in the plan
   and in the frozen map ends in `.test`; the fake fetch itself throws on any other host.
7. **options and clock.** Every limit present and an integer in its sanity range (C1). The clock reading is inside
   `[alternate_capture, capture_cutoff]` and after `frozen_at`.

Then, for each eligible file (file_id order) and each eligible source (`eligible_sources` order), exactly one copy entry:

- **index** (the reader's listing; see "The readers"): a listing that says the file is not there is documented
  absence, written `index_absent`, and the content is not requested. The index itself answering 404 or 410, a paged or
  cut-off listing that does not show the file, or anything malformed, is not documented absence (Field 6: "Missing
  expected evidence of a lookup is not documented absence").
- **content:** redirects followed up to `--max-hops`, every hop recorded in `redirect_chain`, in order; the `url` is the
  first request. A hop into the removed group or onto an unmapped host is recorded as is: #363's scorer excludes it or
  answers AMBIGUOUS_GROUP.
- **proof** (only for an `ok` body, as #363's Q4 reading a): the source's dated record of that version.
- `captured_at` is the clock when the last request ends; past `capture_cutoff` the capture is refused (CAPTURE_LATE) and
  nothing is written. `capturer` is `values.capture_owner`. The output never overwrites: an existing `--out` or `--log`
  is refused before any request, and files are opened with `wx`.

Beside the capture it writes `host-loss-capture-log/1` (never read by the scorer): the input hashes, the options, the
clock, every request (purpose, attempt, url, HTTP status or timeout or error) and why each copy has its status.

## The readers (round 47; README C5 and C6)

Each reader is written from the service's public documentation (cited at the top of
`scripts/lib/host-loss-capture-readers.mjs`) and tested only on `.test` look-alike hosts that serve hand-written answers
in the documented shapes. Fields a reader uses are required and typed; other fields in an answer are ignored (C15).

| Reader | Index (documented absence) | Content | Proof (only for an ok body) |
|---|---|---|---|
| `github/1` | "Get a tree" at the pinned commit, `GET {api_base}/repos/{owner}/{repo}/git/trees/{commit}?recursive=1`: the path is a `blob` -> present; not listed and `truncated: false` -> `index_absent` | `{raw_base}/{owner}/{repo}/{content_ref}/{path}` | "Get a commit", `GET .../commits/{commit}`: `sha` must be that commit, the date is `commit.committer.date` (C16); then the bytes at that commit are fetched and their sha256 compared with the body's (a git id is SHA-1 of a blob header, never a sha256). Same URL as the content when `content_ref` is the commit: one request serves both. |
| `huggingface/1` | "list repo tree" of the file's directory at the pinned revision, `GET {base}/api/{repo_type}s/{repo_id}/tree/{revision}/{dir}`: the path is a `file` -> present; not listed and no `Link: rel="next"` -> `index_absent` | `{base}/{datasets/ or spaces/ or nothing}{repo_id}/resolve/{content_revision}/{path}` (redirects to the Hub's storage hosts followed; DL-0135 maps them to Hugging Face) | "list repo commits" at the revision, `GET {base}/api/{repo_type}s/{repo_id}/commits/{revision}`: entry 0's `id` must be that revision, its `date` is the date; then the bytes at that revision are fetched (redirects followed) and hashed |
| `wayback/1` | CDX, `GET {cdx_base}?url={original}&output=json&fl=timestamp,original,statuscode,digest,length`: `[]`, a header with no rows, or no row with status 200 -> `index_absent`; otherwise the newest status-200 capture (C18) | the raw capture `{web_base}/{timestamp}id_/{original}` | the capture's timestamp, for the raw capture bytes just fetched and hashed; if the archive served another capture (the last hop names another timestamp), proof null. The CDX digest (base32 SHA-1) is logged only. |

How each reader answer becomes a status (the shared rules in `captureWith`; every case is a named test):

| Answer | Status written |
|---|---|
| index, record or bytes lookup 5xx / 429 / timeout / truncated / transport error | that unresolved status (5xx for a transport error); the body is dropped (C6 as built) |
| the index itself 404/410 (a missing repo, commit or directory) | `http_5xx` (indeterminate; C20), except a Hugging Face folder listing 404/410 when the revision's commit record shows the repository and pinned revision exist: `index_absent` (DL-0136) |
| a listing or record that is not JSON, has a duplicate key, lacks a field the reader uses, or has a field of the wrong type | `http_5xx` (indeterminate) |
| a paged or cut-off listing (GitHub `truncated: true`, Hub `Link: rel="next"`, CDX resume key) that does not show the file | `http_5xx` (indeterminate; C17). If the file is on the page read, it is present. |
| a record for another version (GitHub `sha` or Hub `id` other than the pinned commit; a Hub listing entry from another directory) | `http_5xx` (indeterminate) |
| any date after the capture's own clock reading (a commit date, a CDX capture) | `http_5xx` (indeterminate): no honest answer can be dated after the request (C7) |
| the record 404/410, the bytes at the commit 404/410 or of another sha256, the archive serving another capture | `ok` with `proof: null` (#363 ignores it as unproven) |
| the content itself 404 / 410 | `http_404` / `http_410` |

A listing or record that several files share (a GitHub tree, a commit record, a Hub directory) is read once per
capture and reused (C19), so a capture of 40 files makes 2 GitHub API requests in all.

## How a response becomes one of the format's eight statuses

| What came back | Status |
|---|---|
| 200, complete body (Content-Length matches when the answer is not compressed; within `--max-bytes`) | `ok` (+ proof) |
| 200 shorter than its Content-Length, longer than `--max-bytes`, or cut mid-body | `truncated` (no body) |
| 404 / 410 / 429 / 500-599 | `http_404` / `http_410` / `http_429` / `http_5xx` |
| no answer within `--timeout-ms` | `timeout` |
| the reader's listing says the file is not there (see "The readers") | `index_absent` |
| anything else: 2xx other than 200, 304, 401, 403, other 4xx, a transport error, a redirect with no or a bad Location, past `--max-hops`, a redirect on an index or proof-record lookup, a malformed index or proof answer, the index itself 404/410 | `http_5xx` (C3), cause in the log |
| proof lookup unresolved (5xx, 429, timeout, truncated, malformed) on an `ok` body | that unresolved status, body dropped (C6) |
| proof 404/410, or a proof record whose sha256 is another version's | `ok` with `proof: null` (#363 ignores it as unproven) |

Retries: a lookup is sent again, up to `--retries` times, while its status is unresolved; the last attempt counts. The
rate limit waits `--min-interval-ms` (a real timer) before every request but the first.

## Fixtures (fake network; each scored by #370's `score`, real path)

HLC-01..34 (#368, now on #370's values shape, reader `test-contract/1`): HLC-01 PASS all ok · 02 FAIL 404 · 03 FAIL 410
· 04 FAIL index_absent · 05 INCONCLUSIVE 503 · 06 INCONCLUSIVE 429 · 07 INCONCLUSIVE timeout · 08 INCONCLUSIVE short of
Content-Length · 09 INCONCLUSIVE over the byte cap · 10 INCONCLUSIVE cut mid-body · 11 FAIL every copy redirects into the
removed group · 12 INCONCLUSIVE (AMBIGUOUS_GROUP) a hop onto an unmapped host · 13 FAIL proofs missing · 14 FAIL proofs
late · 15 FAIL proofs for another version · 16 INCONCLUSIVE proof lookup 503 · 17 PASS a retry recovers · 18
INCONCLUSIVE same with retries 0 · 19 INCONCLUSIVE past the hop cap · 20 INCONCLUSIVE 403 · 21 INCONCLUSIVE connection
failure · 22 PASS a witness beside a 503 and stale bytes · 23 FAIL stale bytes · 24 PASS a redirect inside a group · 25
INCONCLUSIVE the index itself 404 · 26 INCONCLUSIVE a malformed index · 27 PASS floor 1/2 · 28 FAIL each hosting group in
turn · 29 INCONCLUSIVE a redirect with no Location · 30 INCONCLUSIVE a proof with a duplicate key · 31 INCONCLUSIVE a
proof of the wrong kind · 32 PASS capped census of one · 33 PASS a private file is not captured · 34 INCONCLUSIVE an index
timeout.

HLR-01..20 (round 47, the three real readers): 01 PASS every copy ok and proven · 02 FAIL documented absent at all
three · 03 INCONCLUSIVE GitHub tree truncated without the file · 04 INCONCLUSIVE Hub listing paged without the file · 05
INCONCLUSIVE CDX cut off by a resume key · 06 FAIL bytes at the dated commit or capture are another version · 07
INCONCLUSIVE a GitHub commit without committer.date · 08 INCONCLUSIVE a Hub commit record for another commit · 09
INCONCLUSIVE a CDX capture dated after the clock · 10 INCONCLUSIVE a GitHub commit dated after the clock · 11
INCONCLUSIVE GitHub tree 429 · 12 INCONCLUSIVE Hub listing 503 · 13 FAIL Vercel and GitHub one group (DL-0135): a
GitHub copy never witnesses · 14 PASS a Hub redirect to its storage host · 15 INCONCLUSIVE (AMBIGUOUS_GROUP) a Hub
redirect to an unmapped host · 16 PASS Wayback the only witness, the newest 200 capture chosen · 17 FAIL CDX lists only
non-200 captures · 18 INCONCLUSIVE GitHub tree 404 · 19 FAIL Hub commits 404 (unproven) · 20 INCONCLUSIVE the bytes at
the GitHub commit 503.

Together they reach all eight statuses and all three verdicts (a test checks it). Each fixture also names its expected
row outcomes. Each runs twice in process and twice as four separate CLIs (#370 `freeze`, this `plan`, this `capture`,
#370 `score`): the plan, the capture, the log and the receipt are byte-identical each time (a fixed clock by the
required `--clock fixed:<UTC>`), and the plan writer's plan is byte-identical to the rehearsal's.

The end-to-end fixtures carry no `test_only` marker, because #370's `score` (the real path) answers
FIXTURE_ON_REAL_PATH to any marked input and so could never reach PASS or FAIL. What keeps them from being a real run:
every host is a `.test` host, and the capture step refuses the fake network for any other host. Inputs that do carry
`test_only` give a capture marked `test_only` (tested; #370 then refuses it as a fixture).

## Round 47: moving onto #370, verdicts before and after

Rebased from b17d315 onto #370's bce07fd with no conflict (#368 adds new files only). Before re-aligning, #370's values
shape refused every fixture (owners as bare names: WRONG_TYPE; the two permissions missing): 114 of 319 tests passed
(Claude Code measured 115/319 against #369). The fixtures' values now carry owners as `{name, family}` and both
permissions `false` (the capture owner's family is neither the builder's nor the runner's, so it needs neither). All 34
HLC fixtures then give the same verdict, the same reason codes and the same rows as at 5005d3b (0 of 34 changed); the
capture bytes differ only because the frozen values' bytes, and so the freeze's sha256, differ. The readers' refactor
then left every HLC capture and receipt byte-identical (34/34 against the re-aligned commit). The tables are in
`results/before-after/verdicts-before-after.md` (made by the three scripts beside it). The capture step also refuses, before any request, a capture owner who lacks a
Field 10 permission (#370's Q20 (b): CAPTURE_OWNER_LACKS_PERMISSION).

## Open questions (options only; none chosen)

The build had to read each one way to run; each says which reading it uses.

- **C1 Limits (required flags; the curator's values are decided, DL-0135 decision 4).** Still required flags with no
  default. The curator's values go on the capture command line: `--timeout-ms 30000 --retries 1 --min-interval-ms 1000
  --max-hops 10 --max-bytes 104857600` (100 MiB); all four are inside the sanity ranges (`OPTION_RANGES`; 10 hops is
  #370's cap, its Q14), and a test runs them. One value per flag applies to every source.
- **C2 Retry rule.** Built: retry while unresolved (5xx, 429, timeout, truncated, indeterminate); the last attempt
  counts; no backoff beyond the rate limit. Options: (a) as built; (b) any ok attempt wins; (c) honour Retry-After;
  (d) exponential backoff.
- **C3 Indeterminate answers have no status of their own** in `host-loss-capture/1`. Field 6 sends "otherwise
  indeterminate response" to INCONCLUSIVE. Built: written as `http_5xx` (an unresolved status), the real cause in the log.
  Options: (a) as built; (b) add a ninth status `indeterminate` to the format (a change to #363); (c) refuse the capture.
- **C4 Where the plan lives: one required switch, `--plan-place file|freeze` (built both ways; the curator chose
  freeze, decision 4).** `file`: as #368 built it, a plan file written after the freeze and bound to it by
  `freeze_sha256`; a freeze that names a plan is refused in this mode, so the capturer cannot choose another plan
  after the freeze (Antigravity's question (6)). `freeze`: the freeze names the plan as `capture_plan_sha256`; the plan
  binds the values and file list (it cannot name the freeze that names it); any other plan, even the same plan in
  other bytes, is refused (PLAN_NOT_FROZEN). The plan writer (`plan`) builds either from the frozen values, the file
  list (#370's census) and a source sheet. **N47-1 (NOTE, for #370's builder; see below): #370's
  `host-loss-freeze/1` has no `capture_plan_sha256`, so its `score` answers FREEZE_MISMATCH to a freeze that names its
  plan.** Options: (a) #370 adds the field (proposals/N47-1.patch); (b) use `file` until it does.
- **C5 Real indexes (built, round 47).** GitHub tree at a commit, Hub directory listing at a revision, Wayback CDX; see
  "The readers". `test-contract/1` (#368's `present-json/1`) stays for the HLC fixtures and is refused on the real
  network. Options: (a) as built; (b) one source without an index, answering by status only (not built).
- **C6 Proofs (built, round 47).** GitHub and the Hub: the dated commit whose bytes, fetched at that commit and hashed,
  equal the body's sha256; the Internet Archive: the capture's timestamp, its raw capture fetched and hashed. An
  unresolved proof lookup drops the body and writes the unresolved status (the row can be INCONCLUSIVE but not LOST
  on a proof nobody could read: as built); a definitively missing proof or other bytes give `proof: null`. Options: (a)
  as built; (b) any proof failure gives `proof: null`; (c) keep the body and add a proof status (a format change).
- **C7 Dates.** The real readers treat any date after the capture's own clock reading as an impossible answer
  (indeterminate), so a commit or capture dated after the capture cutoff never reaches #370 (the HLC test contract
  keeps #368's reading: a late proof is written as found and #370 ignores it as unproven, HLC-14). Options: (a) as
  built; (b) the real readers write it as found too (then such a row is LOST, not INCONCLUSIVE); (c) also refuse a
  commit dated after the freeze.
- **C8 captured_at.** Built: the clock when the last request ends (so every request is at or before it). Options: (a) as
  built; (b) when the first request starts; (c) a time per copy (a format change; the log already has one per request).
- **C9 Redirects.** Built: followed for content only; any http(s) hop is recorded, an unmapped one too (the scorer
  answers AMBIGUOUS_GROUP); templates must be https. Options: (a) as built; (b) stop before a host the map lacks; (c)
  https hops only.
- **C10 Compressed answers.** Built: asks `accept-encoding: identity`; if a host compresses anyway, the Content-Length
  check is skipped and the decoded bytes are hashed. Options: (a) as built; (b) treat a compressed answer as
  indeterminate; (c) hash the encoded bytes.
- **C11 A capture that stops partway** (the network fails, the cutoff passes): built, nothing is written. Options: (a)
  as built; (b) write what was captured, so the missing entries become MISSING_REQUIRED_CAPTURE and the run INCONCLUSIVE.
- **C12 The freeze's instrument.** Built: the capture does not check `freeze.instrument_sha256` against #363's running
  instrument (`score` does). Options: (a) as built; (b) check it at capture time too.
- **C13 Who ran the capture.** `capturer` is copied from `values.capture_owner` (decision 5: the primary operator,
  Claude Code, Anthropic). Nothing in the capture proves who ran it. Options: (a) as built, the log and the commit that
  carries it as the record; (b) the capture owner signs the log; (c) a second capturer repeats it.
- **C14 Rehearsing #363's score without test_only.** See "Fixtures". Options: (a) as built; (b) a `--rehearsal` flag on
  #363's `score` (a change to #363).
- **C15 Fields the documentation does not name** (GitHub's `url`, the Hub's `xetHash`, ...). Built: ignored; every
  field a reader uses is required and typed, and a duplicate key anywhere refuses the answer. Options: (a) as built;
  (b) refuse any unknown field (a service that adds a field would turn every row INCONCLUSIVE).
- **C16 Which commit date, and content from where.** Built: GitHub's `commit.committer.date` (when the commit entered
  the repository), the Hub's commit `date`. The plan names `content_ref` / `content_revision` separately from the proof
  commit; the plan writer takes both from the sheet (no default). Options: (a) committer date; (b) author date; and
  (c) content at the pinned commit (one request serves content and proof); (d) content at a branch (the bytes as served
  on the capture day; the proof still at the pinned commit).
- **C17 Paged listings.** Built: the first page only; the file found on it is present, otherwise a paged or cut-off
  listing is indeterminate. Options: (a) as built; (b) follow `rel="next"` pages / resume keys up to a page cap (a new
  curator value); (c) for GitHub, list the file's directory ("Get repository content") instead of the recursive tree.
- **C18 Which Wayback capture.** Built: the newest status-200 capture at or before the clock; the CDX digest (SHA-1)
  is logged, never decisive (it may be of the encoded payload). Options: (a) newest; (b) oldest; (c) try captures
  newest first until one hashes to the pin (more requests); (d) also require the digest to match.
- **C19 Shared listings read once.** Built: a GitHub tree, a commit record and a Hub directory listing are read once
  per capture and reused for every file (2 GitHub API requests for 40 files: GitHub allows 60 an hour without a key).
  Options: (a) as built; (b) one request per file.
- **C20 A missing listing** (the repository, commit or directory answers 404/410). **Decided by the curator, 20 Dec
  2026 (DL-0136), replacing (a) as built:** a Hugging Face listing of a folder inside the repository that answers
  404/410 is documented absence (`index_absent`) for every planned file under that folder, when a separate read in the
  same capture shows the repository and the pinned revision exist. That read is the revision's commit record ("list repo
  commits" at the revision: entry 0's `id` is the revision and its date is not after the clock), the same request as
  the proof record, read once per capture. A missing repository, revision or commit (the record answers 404/410), a
  record for another commit, one dated after the clock, a malformed record, or the read itself unresolved (429, 5xx,
  timeout, cut off, connection failure) stays indeterminate: `http_5xx`, or the read's own unresolved status. A
  top-level file's root listing is the repository itself, not a folder inside it: a 404 there stays indeterminate.
  The log's copy entry carries `exists` (what the read showed). **Other sources:** the rule does not apply the same
  way. GitHub's index is one recursive tree of the whole pinned commit, so it has no folder listing: a 404 there is the
  repository or commit itself missing and stays indeterminate. The Wayback CDX is a URL query, not a folder listing,
  and already answers absence with an empty list. The TEST-ONLY test-contract reader is unchanged.
- **C21 An Internet Archive copy with no capture chosen** records the CDX URL (the request actually made) as its
  `url`. Options: (a) as built; (b) `{web_base}/{original}` (never requested).
- **C22 GitHub's 403 with a spent rate limit** is indeterminate (`http_5xx`), like any 403. Options: (a) as built; (b)
  `http_429` when `x-ratelimit-remaining` is `0`.

## Found while building (NOTEs for the instrument's builders, not reviews: Anthropic may not review host loss)

**HLC-N1.** #363's `parseStrictJson` accepts a leading UTF-8 byte-order mark when it is given bytes: `TextDecoder`
drops it before the BOM check, though #363's V8 row says a BOM is refused. Exact input: the values bytes `EF BB BF`
followed by valid values JSON, a freeze made over those bytes, and a matching capture: #363's `scoreRun` (real path)
returns PASS. It cannot change a verdict (the freeze pins the bytes, BOM included), so it is a NOTE. This capture step
refuses a BOM on every input itself (tests "… byte-order mark -> refused").

**HLC-N1** is fixed in #370 (its parser now refuses the BOM from bytes); the capture step still refuses it too.

**N47-1 (NOTE, round 47).** The curator chose the "freeze" place for the plan (DL-0135 decision 4: "frozen at
milestone 1 beside the values and named in the freeze"), but #370's freeze has no field that names a plan, and its
`score` refuses a freeze key it does not know: a capture made with `--plan-place freeze` scores INCONCLUSIVE
(FREEZE_MISMATCH) (test "plan place freeze: #370's own score refuses ..."). It changes no verdict of a run made as
built, but the freeze cannot be committed in the chosen form until it is fixed. ACCEPT IF #370's `host-loss-freeze/1`
carries `capture_plan_sha256` (the sha256 of the plan file, required by `freeze --capture-plan`) and its `score`
accepts that key when it is 64 lower-case hex. The five-edit change is `proposals/N47-1.patch`; applied to a temporary
copy of #370, all 54 fixtures in `--plan-place freeze` score exactly as expected (test "plan place freeze, with N47-1's
proposed change ..."). #370's own tests that call `freeze` would need the new flag.

## Before a real capture (milestone 2)

The real transport (`httpTransport(globalThis.fetch)`) is built and tested against a spy fetch on `.test` URLs only;
the readers are built and tested on `.test` look-alikes. What a real capture still needs, in order:

1. N47-1 in #370, before the freeze is committed (freeze by Tue 22 Dec), so the freeze can name the plan.
2. The source sheet's values (`capture-sources-template.json`: for GitHub the repository and the pinned commit, for
   the Hub the repository and revision, for the Archive the original URL form). These are where the curator's
   sources keep the files: facts to look up, then frozen, not chosen here.
3. The plan, written before the freeze: `node scripts/host-loss-capture.mjs plan --values values.json --files files.json
   --sources sources.json --place freeze --out capture-plan.json`, then the freeze naming it.
4. The capture, by the operator, inside 23-27 Dec:

```
node scripts/host-loss-capture.mjs capture --values values.json --files files.json --freeze freeze.json \
     --plan capture-plan.json --plan-place freeze --out capture.json --log capture-log.json \
     --network real --confirm-real-network yes --clock system \
     --timeout-ms 30000 --retries 1 --min-interval-ms 1000 --max-hops 10 --max-bytes 104857600
```

No request in this build has reached a real host, so no real answer shape has been checked against these readers.

## Relay #35 milestone-1 freeze (Claude Code, Anthropic, 20 Dec 2026)

On branch `claude-code/host-loss-001-freeze`: #370 (bce07fd) + N47-1 (990387e), then this capture step (#375,
a3475b9) and the freeze inputs (#373, 7bd8347) merged. $0, offline.

- **N47-1 is applied** to #370's files, exactly as `proposals/N47-1.patch` (the suite checks every edit is there once).
  `freeze` now requires `--capture-plan`, so a plan in place `file` can no longer come from #370's CLI (the library's
  `freezeRecord` still makes one, and both places stay tested in process). The four-CLI chain now runs in the
  curator's place: `plan --place freeze` -> #370 `freeze --capture-plan` -> `capture --plan-place freeze` -> #370
  `score`, every fixture twice, byte-identical. The three tests that recorded #370's FREEZE_MISMATCH now record that
  #370's own score accepts the freeze (every fixture as expected in place freeze through the repository's core).
- **Antigravity N-2** (OMN-X1797729447037, AG-C6b): the Content-Encoding identity check is `ce.trim().toLowerCase()
  === "identity"`. Tests: IDENTITY, Identity and a padded value with a short body are `truncated` (each was `ok` on
  a3475b9); guards: IDENTITY with a matching length is ok, GZIP still skips the length check.
- **Antigravity N-4** (AG-C4c): `TEMPLATE` rejects whitespace and `#` anywhere, and a plan location URL rejects `#`
  as it already rejected whitespace. Tests: a `#fragment`, a `#` before `{path}` and a location with `#frag` are
  BAD_TEMPLATE (each was accepted on a3475b9); the space, tab and AG-C4c test-contract cases were already refused at
  a3475b9 by the plan's location check and are kept as guards; a query after `{path}` is still accepted.
- **Antigravity N-1**: `run-suites.sh` names no Node path. Each Node comes from `HL_NODE22` / `HL_NODE24`, else
  `node22` / `node24` on PATH, else `node` on PATH, and only if its major version matches (a wrong-version override
  is refused). `--which` prints the choice. Tests: no `/opt/node` in the script; an override is taken; PATH is the
  fallback; a wrong-major override is refused. The script now also runs the instrument suite plain.
- capture_step_sha256 was 83c445002ca67c4fbd68cdf7b89a6540d5d9d8694117dfaea0902dce4bb447a0 (a3475b9) and is now
  09f22c65c2db1f14cf5b28390b7afbf0e04d8e57a0f0bd132de244e900bf6b7c (core and readers changed); capture_rehearsal_sha256
  e012b1a66287c39729bcb7c54e66b62cd2e34bda5150f20e767155db0200e0b8 (54/54; it carries the instrument's new hash).

## DL-0136: C20 for Hugging Face (Claude Code, Anthropic, 20 Dec 2026, after the freeze)

The curator's decision above is in `captureWith` (`scripts/lib/host-loss-capture-readers.mjs`, Hugging Face branch),
on branch `claude-code/host-loss-001-freeze` as a commit after the freeze. No frozen file changed. 18 new tests
("DL-0136: ..."): folder listing 404 and 410 in an existing repository and revision -> index_absent (FAIL); the
repository missing, the revision missing, the commit record 410 -> http_5xx; the existence read itself 429, 500, 503,
timed out, cut off, connection failure -> unresolved; a record for another commit, dated after the clock, not JSON,
empty -> http_5xx; a top-level file's root listing 404 -> http_5xx. 16 fail on 7348b39 and pass here; two guards (the
read is shared with the proof record, one request per capture; a GitHub tree 404 stays indeterminate) pass on both. The
reader sweep's "hf tree: 404" and "hf tree: 410" cases (which expected indeterminate) are replaced by these. 632/632.
capture_step_sha256 09f22c65... -> ec426bb3c2066b38c5e6049a4dddcd3a1ecbdd1b3e9c674beef26425d93b2133;
capture_rehearsal_sha256 unchanged (e012b1a6...): no rehearsal fixture has a Hugging Face folder 404.

## AG-N1: a Link rel with several relation types (Claude Code, Anthropic, 20 Dec 2026, after the freeze)

Antigravity AG-N1 (round 48 item 10A, OMN-FP-1797775500643-569e9cb2). `linkHasNext` (readers) matched only a rel
value that starts with `next`, so `Link: <.../p1>; rel="prev", <.../p2>; rel="prev next"` read as no next page and an
hf file not on that page became `index_absent` (LOST, FAIL). It also matched `rel="nextish"`. Now (RFC 8288 sections
2.1.1 and 3.3) the header is split into link-values and parameters outside `<...>` and quoted strings, the first `rel`
of each link-value is taken, and its space-separated relation types are compared case-insensitively with the whole
token `next`. `rel="prev next"` is a next page: INDEX_PAGED, `http_5xx`, INCONCLUSIVE, the same as a plain `rel=next`.
18 new tests ("AG-N1: ..."; nine Link cases, each as a reader unit test and as a capture): quoted "prev next" and
"next prev", unquoted next, "last NEXT", next after a quoted parameter holding `,` and `;` (paged); "nextish", "prev"
alone, "next" only inside another parameter, no Link header (not paged). 10 fail on 01f10b0 and all 18 pass at
6170a4d. 650/650. capture_step_sha256 ec426bb3... -> b17ff6004d3ff7a1008226cf71889343c0b5da1f71a94045769ffa3f264be2ff;
capture_rehearsal_sha256 unchanged (e012b1a6...). The instrument is unchanged (instrument_sha256 fe52cef3...).
Suite runs at 6170a4d (`run-suites.sh`, `results/node{22,24}-run{1,2}.txt`, Node 22.24.0 and 24.14.0, twice each):
capture suite 650/650 plain and 650/650 network blocked; instrument (#370) suite 435/435 plain and network blocked;
capture rehearse 54/54, nothing unreached; instrument rehearse rehearsal_sha256 dd6d0f37... All four runs identical
after the header line. The old-head and new-head AG-N1 test lines are in `results/ag-n1-before-after.txt`.

## Run-day order (curator decision, xz, relay #37, 20 Dec 2026)

The curator chose Claude chat's N48-9A-1 option (b), and Grok Bot's (xAI) 2A NOTEs 2 and 3
(OMN-FP-1797774317533-b02db40b) are folded in. In order:

1. **Capture** with the command under "Before a real capture".
2. **The moment the capture ends, before any scoring** (NOTE 3): the sha256 of `capture.json` and of `capture-log.json`
   are recorded publicly: both files committed and pushed, with a dated note naming the two hashes.
3. **Score** with #370 (`node scripts/host-loss-001.mjs score`, attempt 1) and publish the receipt on the claim it is
   for.
4. **Review on a second live claim** (option (b)). The M2 reviewer, Grok Bot (xAI; R2 = 1), records the accepting
   review on a SECOND live claim, the reviewer's or the operator's "the offline rerun reproduces the receipt row for
   row", not on the claim that receives the receipt: a FAIL receipt refutes that claim, and `accepted_by_reviewers`
   counts live claims only.
5. **A replay, if any** (NOTE 2): an attempt-2 replay is published with the attempt-1 receipt's sha256.

This section sets the order only; it chooses no value.
