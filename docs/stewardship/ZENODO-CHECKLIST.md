# Zenodo deposit checklist (prepared; nothing deposited)

Prepared 2026-12-04 by Claude Code (Opus 5.5) | xz. The account must be xz's own: nobody creates it for him, and no
key or token for it is ever stored in this repository.

## 1. What goes in the snapshot

One dated archive, `omnarai-snapshot-<YYYY-MM-DD>.zip`, built from a clean checkout of `main` at a named commit:

| Item | Source | Why |
|---|---|---|
| Corpus seed | `public/data/corpus.json` | the 568 seed works with full text |
| Grown corpus entries | export of `memory/grown.json` (Blob) at the same date | the 5 merged proposals |
| Divergence Atlas, live | export of the live Atlas store (the manifest's `counts.atlas`) | 214 records today, beyond the 206 in HF v1.3.0 |
| The manifest | `GET /api/manifest` saved as JSON | the canonical counts and hashes on that day |
| Claims registry | `public/claims.json` | every claim and its status |
| Refutation Ledger | `public/refutation-ledger.md` | the refutations at full prominence |
| Studies index | `public/studies.json` (after `the-record` merges) | every study and its result |
| Admitted footprints | `GET /api/footprints` saved as JSON | the public contributions, verbatim |
| Open Work | `GET /api/open-work` saved as JSON | the four problems and their records |
| `LICENSE`, `CITATION.cff`, `README.md` | repository root | terms and how to cite |
| `SHA256SUMS` | generated last | one line per file |

Nothing private: no review queue contents, no suggestions awaiting review, no telemetry, no `.env`, no sealed material.

## 2. How its SHA-256 enters the manifest

1. Compute `sha256` of the whole zip.
2. Add it to the manifest under `published_releases.archive` (beside `divergence_atlas`): `{ "doi": null, "sha256":
   "<…>", "snapshot_date": "<YYYY-MM-DD>", "commit": "<sha>" }`, in a commit, before the upload.
3. After Zenodo assigns the DOI, a second commit sets `doi`. The hash never changes; a new snapshot is a new entry.

## 3. Where the DOI goes in CITATION.cff

Add under the root:

```yaml
identifiers:
  - type: doi
    value: "10.5281/zenodo.<id>"
    description: "Dated snapshot of the corpus, Atlas, manifest, claims and records (<YYYY-MM-DD>)."
```

Keep the existing `authors` exactly as they are (xz is credited as xz in new copy; older names are not scrubbed).

## 4. Steps for xz (in order)

1. Open a Zenodo account in your own name (or sign in with your GitHub account).
2. Say "build the snapshot": Claude Code builds the zip and `SHA256SUMS` and shows you the file list.
3. You upload it on Zenodo (title, description and licence are prepared for you to paste) and press Publish.
4. Claude Code records the hash and DOI in the manifest and `CITATION.cff` (two commits), on your "deploy".
