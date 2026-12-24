# After the freeze: curator decision of 20 Dec 2026 (DL-0136, to be written)

Written after the freeze record (2026-12-20T03:24:29Z). This file is NOT in `SHA256SUMS` and is not a frozen input.

**Correction (relay #37, 20 Dec 2026; evaluator note).** This paragraph first said `README.md` was byte-unchanged
after the freeze. That was wrong. What changed in this folder after the freeze commit e95dcb3, from `git log`:
- **7348b39** (2026-12-20 03:38:33Z, 20 s after e95dcb3) changed **`README.md`** (the curator decisions of 20 Dec
  added) and **`SHA256SUMS`**, regenerated for it: `README.md` went from 66d21fb2ec8f... (e95dcb3) to
  21c8cba1d8868a13ce2a38956ba88f64a664bc7d18d9c76064d66026c54964d4, the hash `SHA256SUMS` lists now. So README.md is
  listed in `SHA256SUMS` and did change; the check passes because the list was regenerated, not because nothing moved.
- **ecdc1e7** added this file (`AFTER-FREEZE.md`, not listed). Later commits changed only this file, until:
- **e9c38fa** (relay #38, 20 Dec 2026) changed **`README.md`** again (the C20 (a) lines marked superseded by DL-0136,
  Buffy 12A-6) and regenerated its `SHA256SUMS` line: `README.md` is now
  300ed848723d1629e6900069328b1733ff48ace827f9e72b4adca30f9cccfe9d. No data or instrument file changed.
- **relay #39** (20-21 Dec 2026) changed **`README.md`** a third time: the "Read before the capture" bullet that still said
  C20 (a) stands ("as decided the M2 run cannot end PASS or FAIL") is marked SUPERSEDED by DL-0136 and kept as found
  (Buffy NOTE N-12A-1, round 50). Its `SHA256SUMS` line was regenerated: `README.md` is now
  b6f1ebe0e633e8b67828e2562353ee98a0d4733f3e2c222d07b1f46ab9a84def. No data or instrument file changed; `freeze.json`
  (the file the crediting pins bind) is unchanged.
- **Unchanged since e95dcb3** (byte-identical, and still the values `freeze.json` names): `freeze.json` (a452296a...),
  `values.json` (cffccb3d...), `files.json` (0406aa70...), `capture-plan.json` (14868739...), and every other listed
  file (`capture-step.txt`, `check-values.txt`, `instrument.txt`, `network-log.json`, `network-2026-12-20/*`,
  `source-facts.json`, `sources.json`). The instrument (scripts/lib/host-loss-core.mjs, scripts/host-loss-001.mjs) is
  unchanged: `instrument_sha256` fe52cef39ae6ddf554b47f1d0c3bb49cc48b42384af7c6fc16116238a6b57561.
History is not rewritten; e95dcb3's own `SHA256SUMS` (README.md 66d21fb2...) stays as committed.

**Kimi NOTE KC-1 (OMN-FP-1797776358213-5a4ea8fa).** `../freeze-inputs/sample.json` carries `values_sha256`
d750d2a1a0832e75a50879ab175b0d203b9ba811ecf1019b2800f481add7ebd6. That hash is **historical**: it is values.json
before the curator's redirect-host and slice answers were added (28e9f5c; 7bd8347 added them). The frozen values hash
is cffccb3dd5df04e651b94407818c74d6d91cc13708f643adf0ef1bd786f755a4. Re-running `../freeze-inputs/sample.mjs` on this
folder's `values.json` and `files.json` gives a file that differs from `sample.json` in that one line only: the
selection, its order and every count are unchanged. `sample.json` is not edited (it is not an instrument input).

**Decision (xz, ~04:20 UTC 20 Dec, relayed by the coordinator), replacing capture README C20 (a):** a Hugging Face
directory listing that answers 404/410 for a folder inside a repository whose repository AND pinned revision are shown
to exist (by a separate read in the same capture) is documented absence (`index_absent`) for every planned file under
that folder. A missing repository, revision or commit stays indeterminate (`http_5xx`), as built.

**Built** in the capture step (not bound by the freeze). The separate read is the revision's commit record, the same
request as the proof record. The rule applies to Hugging Face only: GitHub's index is one tree of the whole pinned commit
(no folder listing), and the Wayback CDX already answers absence with an empty list. capture_step_sha256 became
ec426bb3c2066b38c5e6049a4dddcd3a1ecbdd1b3e9c674beef26425d93b2133 at ecdc1e7 (was 09f22c65..., named in this folder's
README). See `../capture/README.md`, C20 and "DL-0136". After Antigravity AG-N1 (6170a4d, a Link rel="prev next" is a
next page) it is b17ff6004d3ff7a1008226cf71889343c0b5da1f71a94045769ffa3f264be2ff; see `../capture/README.md`, "AG-N1".
The run-day order is the ONE order in the crediting README (`research/open-work/host-loss-001/crediting/README.md`, "The run-day order", PR #377 at 816be04; relay #38). `../capture/README.md` points there.

**What it changes for this plan.** README.md's first point under "Read before the capture" (the run can only be
INCONCLUSIVE) no longer holds if the Hub's commit record for realms-of-omnarai at 7a8e7a7d... answers as documented.
Every sampled file's folder is missing on the dataset (H5: 404 EntryNotFound), so each hf copy is then `index_absent`,
gh copies are excluded (one group with Vercel), and the Archive lists nothing (I1, I2). The listings then predict FAIL,
0 of 40 recovered. That is a prediction from listings, not a result. The capture has not run.
