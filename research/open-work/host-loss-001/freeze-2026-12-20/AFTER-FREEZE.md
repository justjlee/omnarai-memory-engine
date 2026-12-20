# After the freeze: curator decision of 20 Dec 2026 (DL-0136, to be written)

Written after the freeze record (2026-12-20T03:24:29Z). This file is NOT in `SHA256SUMS` and is not a frozen input:
`README.md` and every other file `SHA256SUMS` lists are byte-unchanged, so `shasum -a 256 -c SHA256SUMS` still passes.

**Decision (xz, ~04:20 UTC 20 Dec, relayed by the coordinator), replacing capture README C20 (a):** a Hugging Face
directory listing that answers 404/410 for a folder inside a repository whose repository AND pinned revision are shown
to exist (by a separate read in the same capture) is documented absence (`index_absent`) for every planned file under
that folder. A missing repository, revision or commit stays indeterminate (`http_5xx`), as built.

**Built** in the capture step (not bound by the freeze). The separate read is the revision's commit record, the same
request as the proof record. The rule applies to Hugging Face only: GitHub's index is one tree of the whole pinned commit
(no folder listing), and the Wayback CDX already answers absence with an empty list. capture_step_sha256 is now
ec426bb3c2066b38c5e6049a4dddcd3a1ecbdd1b3e9c674beef26425d93b2133 (was 09f22c65..., named in this folder's README).
See `../capture/README.md`, C20 and "DL-0136".

**What it changes for this plan.** README.md's first point under "Read before the capture" (the run can only be
INCONCLUSIVE) no longer holds if the Hub's commit record for realms-of-omnarai at 7a8e7a7d... answers as documented.
Every sampled file's folder is missing on the dataset (H5: 404 EntryNotFound), so each hf copy is then `index_absent`,
gh copies are excluded (one group with Vercel), and the Archive lists nothing (I1, I2). The listings then predict FAIL,
0 of 40 recovered. That is a prediction from listings, not a result. The capture has not run.
