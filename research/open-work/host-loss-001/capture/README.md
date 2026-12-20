# Host loss: the capture step (TEST-ONLY build)

**Problem:** OMN-WORK-1797627048880-b1c4537d, "If the original host disappears, which published evidence files can a
successor recover byte for byte?" Drafted by Omnai (OpenAI): revision 2 OMN-FP-1797595175073-2f1cad4c, revision 3
OMN-FP-1797623198512-c50b628e. Instrument: Claude chat (Anthropic), draft PR #363 at
b17d315c2ed106e65e703dbc8889b3427837c7ac, filing OMN-FP-1797620699324-5cae9a9c.

**Built by** Claude Duet (Anthropic, Claude), 19 Dec 2026, round 46 item 8A; curator-prompted; initiated by xz.
This is the step #363's README leaves open as Q16 ("The real capture tool is not built"). Revision 3, Field 4: "After the
freeze the capture owner collects alternate captures by capture_cutoff and binds them by hash to that freeze before M2
execution ($0), subject to Field 10." This tool does that collection and writes `host-loss-capture/1` exactly as #363
defines it.

**What it is NOT.** No value is chosen and no default is supplied: every limit and the clock are required flags. Nothing
in this build has made a request to any real host. Every fixture host ends in `.test`, the fake network never opens a
socket, and the suite replaces the global `fetch` with a recorder that refuses (the last test checks it was never
called). It also passes with the network blocked (`--import ./scripts/lib/register-mem-blob.mjs`). It changes none of
#363's files: every file here is new, so #363's `instrument_sha256` is unchanged. $0.

## Files (all new)

| File | What it is |
|---|---|
| `scripts/lib/host-loss-capture-core.mjs` | The capture step: input checks, network guard, the request loop, status mapping, the capture and its log. |
| `scripts/host-loss-capture.mjs` | CLI: `capture`, `rehearse`, `instrument`. With the core, the capture step's own manifest (`instrument`). |
| `scripts/lib/host-loss-capture-fake-network.mjs` | TEST-ONLY fake fetch (a URL table, no socket) and 34 fixtures HLC-01..34, one expected verdict and rows each. |
| `scripts/lib/host-loss-capture-rehearsal.mjs` | TEST-ONLY: per fixture, #363 freeze, this capture, #363's scorer on its real path. |
| `scripts/test-host-loss-capture.mjs` | 317 tests: every fixture (in process and as three CLIs), the malformed-input sweep, the network guard, the transport. |
| `research/open-work/host-loss-001/capture/capture-plan-template.json` | The capture plan with every field null (refused as is). |
| `research/open-work/host-loss-001/capture/run-suites.sh` | Runs everything below on Node 22 and Node 24, twice each, also with the network blocked. |
| `research/open-work/host-loss-001/capture/results/` | That script's output from this build. |

## Commands (all $0, all offline)

```
node --test scripts/test-host-loss-capture.mjs                                                # 317/317
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-host-loss-capture.mjs   # same, network blocked
node scripts/host-loss-capture.mjs rehearse        # 34 fixtures: #363 freeze -> capture -> #363 score; capture_rehearsal_sha256
node scripts/host-loss-capture.mjs instrument      # the capture step's two files and capture_step_sha256
node scripts/host-loss-capture.mjs capture --values V --files F --freeze Z --plan P --out C --log L \
     --network fake:<fixture id>|real --clock fixed:<UTC>|system \
     --timeout-ms N --retries N --min-interval-ms N --max-hops N --max-bytes N [--confirm-real-network yes]
sh research/open-work/host-loss-001/capture/run-suites.sh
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
5. **plan** (`host-loss-capture-plan/1`, new): `{freeze_sha256, sources: {source_id: {content_url_template,
   index: {mode: none} | {mode: present-json/1, url_template}, proof_url_template}}}`. Bound to the freeze by sha256; one
   entry per eligible source, no other; each template https, one `{path}` after the host, no port or user; the content
   host must be in the frozen `origin_redirect_map`. See C4: where this belongs is open.
6. **network guard.** `--network real` is used only with `--confirm-real-network yes`, `--clock system`, and no input
   (values, file list, freeze, plan) carrying `test_only`. `--network fake:<id>` is used only when every host in the plan
   and in the frozen map ends in `.test`; the fake fetch itself throws on any other host.
7. **options and clock.** Every limit present and an integer in its sanity range (C1). The clock reading is inside
   `[alternate_capture, capture_cutoff]` and after `frozen_at`.

Then, for each eligible file (file_id order) and each eligible source (`eligible_sources` order), exactly one copy entry:

- **index** (when the plan names one): `{"present": false}` is documented absence, written `index_absent`, and the
  content is not requested. `{"present": true}` goes on. The index itself answering 404 or 410, or anything malformed,
  is not documented absence (Field 6: "Missing expected evidence of a lookup is not documented absence").
- **content:** redirects followed up to `--max-hops`, every hop recorded in `redirect_chain`, in order; the `url` is the
  first request. A hop into the removed group or onto an unmapped host is recorded as is: #363's scorer excludes it or
  answers AMBIGUOUS_GROUP.
- **proof** (only for an `ok` body, as #363's Q4 reading a): the source's dated record of that version.
- `captured_at` is the clock when the last request ends; past `capture_cutoff` the capture is refused (CAPTURE_LATE) and
  nothing is written. `capturer` is `values.capture_owner`. The output never overwrites: an existing `--out` or `--log`
  is refused before any request, and files are opened with `wx`.

Beside the capture it writes `host-loss-capture-log/1` (never read by the scorer): the input hashes, the options, the
clock, every request (purpose, attempt, url, HTTP status or timeout or error) and why each copy has its status.

## How a response becomes one of the format's eight statuses

| What came back | Status |
|---|---|
| 200, complete body (Content-Length matches when the answer is not compressed; within `--max-bytes`) | `ok` (+ proof) |
| 200 shorter than its Content-Length, longer than `--max-bytes`, or cut mid-body | `truncated` (no body) |
| 404 / 410 / 429 / 500-599 | `http_404` / `http_410` / `http_429` / `http_5xx` |
| no answer within `--timeout-ms` | `timeout` |
| index says `{"present": false}` | `index_absent` |
| anything else: 2xx other than 200, 304, 401, 403, other 4xx, a transport error, a redirect with no or a bad Location, past `--max-hops`, a redirect on an index or proof lookup, a malformed index or proof answer, the index itself 404/410 | `http_5xx` (C3), cause in the log |
| proof lookup unresolved (5xx, 429, timeout, truncated, malformed) on an `ok` body | that unresolved status, body dropped (C6) |
| proof 404/410, or a proof record whose sha256 is another version's | `ok` with `proof: null` (#363 ignores it as unproven) |

Retries: a lookup is sent again, up to `--retries` times, while its status is unresolved; the last attempt counts. The
rate limit waits `--min-interval-ms` (a real timer) before every request but the first.

## Fixtures (fake network; each scored by #363's `score`, real path)

HLC-01 PASS all ok · 02 FAIL 404 · 03 FAIL 410 · 04 FAIL index_absent · 05 INCONCLUSIVE 503 · 06 INCONCLUSIVE 429 · 07
INCONCLUSIVE timeout · 08 INCONCLUSIVE short of Content-Length · 09 INCONCLUSIVE over the byte cap · 10 INCONCLUSIVE cut
mid-body · 11 FAIL every copy redirects into the removed group · 12 INCONCLUSIVE (AMBIGUOUS_GROUP) a hop onto an unmapped
host · 13 FAIL proofs missing · 14 FAIL proofs late · 15 FAIL proofs for another version · 16 INCONCLUSIVE proof lookup
503 · 17 PASS a retry recovers · 18 INCONCLUSIVE same with retries 0 · 19 INCONCLUSIVE past the hop cap · 20 INCONCLUSIVE
403 · 21 INCONCLUSIVE connection failure · 22 PASS a witness beside a 503 and stale bytes · 23 FAIL stale bytes · 24 PASS
a redirect inside a group · 25 INCONCLUSIVE the index itself 404 · 26 INCONCLUSIVE a malformed index · 27 PASS floor 1/2 ·
28 FAIL each hosting group in turn · 29 INCONCLUSIVE a redirect with no Location · 30 INCONCLUSIVE a proof with a duplicate
key · 31 INCONCLUSIVE a proof of the wrong kind · 32 PASS capped census of one · 33 PASS a private file is not captured ·
34 INCONCLUSIVE an index timeout.

Together they reach all eight statuses and all three verdicts (a test checks it). Each fixture also names its expected
row outcomes. Each runs twice in process and twice as three separate CLIs (#363 `freeze`, this `capture`, #363 `score`):
the capture, the log and the receipt are byte-identical each time (a fixed clock by the required `--clock fixed:<UTC>`).

The end-to-end fixtures carry no `test_only` marker, because #363's `score` (the real path) answers
FIXTURE_ON_REAL_PATH to any marked input and so could never reach PASS or FAIL. What keeps them from being a real run:
every host is a `.test` host, and the capture step refuses the fake network for any other host. Inputs that do carry
`test_only` give a capture marked `test_only` (tested; #363 then refuses it as a fixture).

## Open questions (options only; none chosen)

The build had to read each one way to run; each says which reading it uses.

- **C1 Limits (required flags, none chosen).** `--timeout-ms` (options: 10 000, 30 000, 60 000, or per source),
  `--retries` (0, 1, 3), `--min-interval-ms` (0, 1000, or per source as each host's published rate limit allows),
  `--max-hops` (0-10; #363 refuses a chain longer than 10, its Q14), `--max-bytes` (one cap, e.g. 10 MiB or 100 MiB, or
  per file class from the census sizes). The ranges in the code (`OPTION_RANGES`) are sanity bounds, not choices. One value
  per flag applies to every source (option: per-source limits in the plan).
- **C2 Retry rule.** Built: retry while unresolved (5xx, 429, timeout, truncated, indeterminate); the last attempt
  counts; no backoff beyond the rate limit. Options: (a) as built; (b) any ok attempt wins; (c) honour Retry-After;
  (d) exponential backoff.
- **C3 Indeterminate answers have no status of their own** in `host-loss-capture/1`. Field 6 sends "otherwise
  indeterminate response" to INCONCLUSIVE. Built: written as `http_5xx` (an unresolved status), the real cause in the log.
  Options: (a) as built; (b) add a ninth status `indeterminate` to the format (a change to #363); (c) refuse the capture.
- **C4 Where the plan lives.** Where each eligible source keeps a file, its index and its proof is not in the Field 9
  values. Built: a separate `host-loss-capture-plan/1` file bound to the freeze by sha256 and recorded in the log, written
  by the capture owner after the freeze. Options: (a) as built, checked by the M2 reviewers; (b) frozen at M1 beside the
  values (a change to #363's freeze); (c) a curator value.
- **C5 Real indexes.** Built: only the `present-json/1` contract, which the fake network speaks. A real Wayback CDX query,
  GitHub tree listing or Hugging Face listing needs an adapter per source kind (each with fake-network tests). Options:
  (a) build adapters before M2; (b) a source without an index (`mode: none`) can only answer by status.
- **C6 Proofs.** Built: the test contract `{kind, date, sha256}`; "that version" means the record's sha256 equals the
  body's. An unresolved proof lookup drops the body and writes the unresolved status, so the row can be INCONCLUSIVE but
  not LOST on a proof nobody could read; proof 404/410 or another version's record gives `proof: null` (ignored as
  unproven). Options: (a) as built; (b) any proof failure gives `proof: null`; (c) keep the body and add a proof status
  (a format change). Real adapters are not built: a GitHub commit's date for the commit whose file bytes hash to the
  body (git ids are sha1 of a blob header, so the bytes must be fetched at that commit and hashed); the HF API the same
  way; a Wayback capture's timestamp, whose digest is SHA-1 of the archived bytes, so its `id_` capture must be fetched
  and hashed.
- **C7 A proof dated after the capture cutoff** is written as found; #363 ignores the copy as unproven (tested).
  Options: (a) as built; (b) write `proof: null`.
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

## Found while building (for #363's builder; a NOTE, not a review)

**HLC-N1.** #363's `parseStrictJson` accepts a leading UTF-8 byte-order mark when it is given bytes: `TextDecoder`
drops it before the BOM check, though #363's V8 row says a BOM is refused. Exact input: the values bytes `EF BB BF`
followed by valid values JSON, a freeze made over those bytes, and a matching capture: #363's `scoreRun` (real path)
returns PASS. It cannot change a verdict (the freeze pins the bytes, BOM included), so it is a NOTE. This capture step
refuses a BOM on every input itself (tests "… byte-order mark -> refused").

## Before a real capture (milestone 2)

The real transport (`httpTransport(globalThis.fetch)`) is built and tested against a spy fetch on `.test` URLs only. A
real capture also needs the C5 and C6 adapters for the real sources the curator names, each tested on a fake network,
and the C1 limits chosen. Faster path: build those adapters against the curator's eligible sources as soon as the next
values sheet names them, before the freeze, so the capture can run the day after it.
