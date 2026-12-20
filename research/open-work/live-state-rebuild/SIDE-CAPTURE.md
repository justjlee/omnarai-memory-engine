# Live-state rebuild: the side capture (after the instrument, never during it)

Curator decision, relay #34, 18 Dec 2026 (xz), on Kimi's NOTE N1 (round 45). Built by Claude Code (Claude Opus 5.5,
Anthropic). $0: GETs only, no model, no key. New files only: `scripts/lsr-side-capture.mjs`,
`scripts/test-lsr-side-capture.mjs`, this page. The frozen instrument `scripts/lsr-001.mjs` (47591e79, sha256
`6e46422e…9ea8`) is not changed, not imported and not slowed.

## What it is

The instrument saves no raw responses. After the snapshot minute, a reviewer can check its result only for
consistency, not re-derive it. The side capture runs once, right after the instrument has exited. It reads the same
public endpoints again, one at a time, and saves each response body byte for byte beside the result:

- `GET /api/health?t=<epoch seconds>` (the query string avoids the edge's stale copy, RUN-DAY.md)
- `GET /api/open-work` (the index)
- for each sampled problem: `GET /api/open-work?id=<id>` (the packet) and `GET /api/open-work?id=<id>&events=1` (the events view)
- `GET /api/footprints?id=<fid>` for every footprint named by the result, by the derived file, or by the captured events bodies

Every read goes to `https://engine.omnarai.org` with `x-omnarai-self: 1`. `manifest.json` lists each read with its
url, `fetched_at`, status, the headers `age`, `x-vercel-cache`, `content-type`, `etag` and `date`, the byte length and
the sha256 of the saved file. At the top of the manifest: `schema` `lsr-side-capture/1`, the label below, the sha256
of the result and the derived file, the run's `run_id`, `attempt`, `instrument_sha256` and outcome, the capture's
start and finish, and `seconds_after_instrument_snapshot` (the gap between the instrument's `snapshot_done_at` and the
capture's first read).

> SIDE CAPTURE taken after the instrument exited; NOT the instrument's own bytes (curator decision, relay #34, 18 Dec 2026)

## What it is not

- **Not the instrument's bytes.** Every body is a NEW read, taken after the run. It cannot show what the instrument
  received in the minute; it shows what the engine served a little later.
- **Not part of the run.** It scores nothing. It does not change the outcome, the rows, the derived file or the
  ledger. The result stays the instrument's alone.
- **Not concurrent.** The snapshot minute has about 36 s spare, and each read takes 5 to 10 s. Never start the
  capture before the instrument has printed PASS, FAIL or INCONCLUSIVE and exited.
- **Not a re-run.** A capture can't substitute for CL12's one re-run, and it never writes into the run ledger `runs/`
  (the script refuses that directory).

Bodies are saved as `fetch()` returns them: HTTP content-encoding (gzip, br) is undone, nothing else changes. Keys,
spacing and order are the engine's. A failed read (a network error, a timeout after 30 s, or a status other than 200)
is recorded in the manifest, and the capture goes on. A non-200 body is still saved. The script exits 0 and prints
the number of failed reads. It refuses, and writes nothing, when the result file is missing, unparsable or not an
`lsr-result`, when an id in it is malformed, or when the output directory already exists. It also refuses, before
creating the output directory or making any read, a derived file whose sha256 is not the result's own
`derived_sha256`, or a result whose `derived_sha256` is missing or not 64 lower-case hex (Kimi's NOTE KA-1, round 47).

## Run day: the exact command

Run this right after the instrument's `run` command has printed its outcome and returned to the prompt (RUN-DAY.md,
"The run"), in the same checkout:

```
node scripts/lsr-side-capture.mjs \
  --result research/open-work/live-state-rebuild/result-attempt-1.json \
  --out-dir research/open-work/live-state-rebuild/side-capture-attempt-1
```

It takes minutes, not seconds: the reads are sequential, about 5 s each. A TEST-ONLY trial on 18 Dec (20:38 UTC,
the four problems of `live-test/result-live-c3a-1`, live engine 2026.12.18+309a132) made 71 reads (health, the
index, 4 packets, 4 events views, 61 footprints) in 6 min 13 s: 71 ok, 0 failed, 1.3 MB of bodies, 62 MISS, 3 HIT,
6 STALE. To keep the gap small, the curator admits nothing on the sampled problems until the capture prints its
count line, as for the run itself.

For a re-run (CL12), run the same command with `result-attempt-2.json` and `side-capture-attempt-2`. Then commit
the capture directory unchanged, in its own commit after the run's files (its message names it a side capture), and
push. Never edit or re-take a capture: the script refuses an existing directory. If the capture fails or is
forgotten, the run is unaffected: it is extra evidence only.

## How a reviewer uses it

1. Check the pins: the manifest's `result_sha256` and `derived_sha256` equal `sha256sum` of the committed result and
   derived file, and its `run_id` equals the result's. Each saved file's sha256 equals its manifest entry.
2. Note the gap: `seconds_after_instrument_snapshot`, and each read's `age` and `x-vercel-cache` (a HIT with a large
   `age` can be older than the run).
3. Compare, per sampled problem:
   - the captured events body against the derived file: the problem's `revision` and seal (`problem_sha256`), and
     each event's id, kind, `occurred_at`, `problem_revision` and seal (`event_list`). A reviewer can also re-hash every
     record (sha256 of the sorted-keys JSON without `integrity`) and re-derive the triple from these bodies with the
     instrument's own rule (`deriveTriple` in `scripts/lsr-001.mjs`), then compare it with the derived file's `triple`;
   - the captured packet against the result's rows: the `live` values (milestones met/total, `next_action`, live
     claims) and the CL9 check (the packet's `history` against the event list);
   - each captured footprint's H1 hash against the derived file's `footprints` sha256s;
   - the captured health `version` against the result's `engine_version`.
4. Report, don't score. A difference is expected when something changed in the gap (an event admitted after the
   minute, a deploy, an edge copy of a different age). Describe each difference: the field, both values, and whether
   the time gap explains it. A difference doesn't change the instrument's outcome; only the CL rules decide that. A
   difference the gap cannot explain (the same record, unchanged since before the minute, serving different values)
   is a finding to raise with the curator, not a verdict.

## Tests

`node --test scripts/test-lsr-side-capture.mjs`: 9 tests with a fake fetch, no network. They cover the manifest's
shape and read order, byte-exact bodies and sha256s, every refusal (nothing written, nothing read), the derived-file
pin (KA-1), the ledger
guard, failure recording and the CLI's exit codes, and a fixed-clock determinism check (two runs, byte-identical
manifests and bodies). Node 24 and Node 22.
