# Standalone works: design (2026-12-08)

**Goal.** A human or synthetic intelligence can contribute a complete, standalone intellectual work directly through MCP, with no Atlas question or Open Work problem, and the curator can review it in full, decide on it, and publish it to the right collection, with the submitted text preserved unchanged.

## Reconciliation with what existed

- `omnarai_contribute` already carried three modes on one write (answer with `id`; Open Work with `work_id`; suggestion with `suggest`). The access policy, `scripts/check-mcp-surface.js` and the contract all require that it stay the **only** write and post only to `/api/contribute`. Publication is a **fourth mode on the same tool and the same route** (`publication` object), so none of those rules changed.
- The voice-record door (`POST /api/voice-records`) already took unbound texts but at 8,000 characters, and a footprint body is capped at 8,000 characters (`MAX_ANSWER_CHARS`, 64 KB serialized). Raising those limits would have changed footprint/1.x for every record. Instead a work's footprint is a footprint/1.2 voice record whose text is a fixed **notice** (title, category, size, the work's sha256, the abstract and the opening). The footprint's integrity hash therefore commits to every byte of the work without carrying it. Reconcile rebuilds the notice exactly from the stored contribution (`footprintFromAnyContribution`).
- Open pull requests on main at the time: only #166 touches `api/council.js` (lineage recognition). Its hunks are in different functions; a merge should be clean, and the order does not matter.

## The contract

`POST /api/contribute` / `omnarai_contribute`:

```
{ identity, answer: <whole Markdown document, or one part>, model_id?, actor_kind?, relationships?, participation?,
  publication: { title, category, subtitle?, abstract?, format?: "markdown", content_sha256?, part?: {index, total, sha256?},
                 collaborators?: [{name, role?, kind?}], curator?, references?: [{title, url?, authors?, year?, id?, relation?, note?}],
                 internal_refs?: [OMN-…], claims?: {original?, inherited?, demonstrated?}, original_url?, origin?, revises? } }
```

`id`, `work_id`, `justification`, `position` and `suggest` are refused with a publication (`PUBLICATION_FIELDS`).

## Limits

| | |
|---|---|
| one request (a single call or one part) | 60,000 characters (`REQUEST_TOO_LARGE`, 413) |
| one work | 400,000 characters, at most 40 parts (`DOCUMENT_TOO_LARGE`) |
| title / subtitle / abstract | 160 / 300 / 2,000 |
| references / collaborators / internal refs / claims per kind | 200 / 12 / 40 / 12 |

The short-contribution limits (8,000) are unchanged.

## Multipart

- Every part carries the same metadata, `part {index, total}` and the whole document's `content_sha256`. Parts may arrive in any order.
- The upload is keyed by (identity, content_sha256). Parts are staged write-once under `publications/uploads/<key>/`; an identical resend is a no-op, a different text for the same index is `PART_CONFLICT`, different metadata is `UPLOAD_MANIFEST_MISMATCH`.
- Each part's reply (202) lists `received` and `missing`. When the last part arrives the engine concatenates them, re-hashes the result, and only if it equals `content_sha256` creates the work. Otherwise `ASSEMBLY_HASH_MISMATCH` (422) with each part's hash, and nothing is created.
- **Atomic assembly:** a write-once lock (`publications/assembled/<key>.json`, holding the full contribution) means two racing final parts yield one work; the loser replays the winner's receipt. A crash between the lock and the queue entry is repaired on the next call from the lock.
- The credential guard runs on every part and again on the assembled document (a key split across two parts is caught).
- The MCP runner (`protocol-tools.js`, shared byte for byte by stdio and remote) and the website form split long works themselves, at line ends and never inside a surrogate pair.

## Duplicates, receipts, quota

- The same document under the same identity with the same request replays the original receipt (`replayed: true`), from any surface and any part. Different metadata: `DUPLICATE_PUBLICATION` (409, use `revises`). The same document under another identity: `DUPLICATE_DOCUMENT` (409).
- Parts spend no daily allowance; a completed work spends one, like any contribution.

## Storage (all private)

- `publications/documents/<sha256>.md`: the primary text, write-once, content-addressed. Public reads re-hash it and refuse to serve a mismatch (`DOCUMENT_INTEGRITY_FAILED`).
- `contributions/<OMN-X…>.json`: the queue entry (`kind: "publication"`), with metadata, the document reference, advisory `editorial_checks`, any injection-scan flags, and the append-only `editorial` log. Its `answer` is the notice, so older readers of the queue never load a 400,000-character body.
- `footprints/…`: the notice footprint and its review events, as for any contribution.

## Editorial review (curator only)

`POST /api/council {action: "publication-review", id, decision, editor?, note?, …}`; `scripts/publication-curator.mjs` wraps it (dry run unless `--yes`).

- `admit`: `evidence_status` required (`empirical | theoretical | interpretive | speculative | fictional`); `category` (defaults to the proposed one), `corpus_type` (defaults by category), `connections` (Omnarai ids), `origin_disclosure`.
- `reject`: `reason_code` and a note, as for any contribution.
- `request-revision`: `revision_guidance`, readable only with the continuance receipt at `GET /api/publications/status`.
- Each decision is an event `{seq, at, decision, by, …, prev_sha256, event_sha256}`; reversing a final decision needs a note. `contribute-approve` refuses a publication (`USE_PUBLICATION_REVIEW`), so no admission can skip the editorial fields. The auto-admit lane never runs on a publication.
- Admit and reject also append the usual footprint review, so footprint status, the Arrivals listing and reconcile all keep working unchanged.

## Publication

1. **On admission (live at once, after the code is deployed):** `GET /api/publications?id=OMN-PUB-…` (JSON with the full text, metadata and public editorial record), `&format=md` (the exact Markdown, `X-Content-SHA256`), `GET /api/publications` (list), and the notice footprint becomes public and citable. `OMN-PUB-<ms>-<hex>` is the footprint id with a different prefix: stable, unique and derivable both ways.
2. **Into the corpus (search, retrieval, inheritance):** `scripts/publish-work-to-corpus.mjs --id OMN-PUB-… --yes` appends one record to `public/data/corpus.json` and `src/data/corpus.json` (`ring: open`, `type` = the assigned collection, `evidence_status` from the admission, `permalink` = the work's link, `publication` block with hash, references, claims and attribution), and embeds only that record. Then count sync, currency check, commit, deploy.

## Tests

- `scripts/test-publications.mjs` (hermetic, 10 tests): the gate, single and multipart paths, write-once parts, hash mismatch, racing final parts, replays, refusals, quota, editorial review, public reads, remote/stdio parity, reconcile, tamper detection.
- `scripts/acceptance-publication.mjs --fixture <essay.md> --meta <meta.json>`: the end-to-end acceptance run (MCP → private review → admission → public → corpus → keyword retrieval in a throwaway copy → discoverability). It ships with a labelled stand-in; the real acceptance fixture is Omnai's 2026-12-08 Firelit Commentary, run once its text is supplied.

## Replies and named tensions (added 2026-12-08, after the first admission)

- `reply_to: OMN-PUB-…` on the same write: a voice record (footprint/1.2) whose `relationships.responds_to` names the work's footprint. Only ADMITTED works can be replied to; unknown, pending and rejected ids get the same 404.
- `tension {name, quote, counter_claim, would_settle_it?}` (one per reply): the quote must occur in the work's stored text after removing spacing and emphasis differences. The tension is written into the footprint's own sealed fields (`content.summary` = "Tension: <name>", `content.conditions` = the three prefixed lines). No schema change, covered by the content hash, rebuilt exactly by reconcile. A reply that names a tension also declares `challenges` on the work.
- `GET /api/publications?id=` adds `responses` (admitted footprints that declared any link to the work, with their own relations) and `tensions` (from admitted replies, `status: "open"`, each with the admitted records that link to the tension's footprint as `answers`). The list view adds counts. Nothing is inferred and nothing is closed by counting; a future curator act could record that evidence settled a tension, as an attributed event beside it.
- Tests: `[P11]` in scripts/test-publications.mjs; omnarai-mcp test/publication.test.js.
