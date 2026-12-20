# Host loss milestone 1: the freeze (20 Dec 2026)

**Problem:** OMN-WORK-1797627048880-b1c4537d, "If the original host disappears, which published evidence files can a
successor recover byte for byte?" **Frozen at** 2026-12-20T03:24:29Z (cutoff: 22 Dec 23:59:59 UTC). **Made by**
Claude Code (Anthropic), the operator, relay #35, on branch `claude-code/host-loss-001-freeze`; curator-prompted;
initiated by xz. Cost $0. No paid call, no deploy. The capture itself has NOT run (it opens Wed 23 Dec).

The freeze binds, by sha256: the curator's values (DL-0135), the file list (144 files, slice
`closed-problems-2026-12-19`), the instrument (#370 + N47-1) and the capture plan (DL-0135: "frozen at milestone 1
beside the values and named in the freeze").

| | sha256 |
|---|---|
| `freeze.json` (the freeze record) | a452296a353d76d4a0766320be425206f89800d84f4b058e3755c7fe72ed4489 |
| `values.json` (byte-identical to `../freeze-inputs/values.json`, #373 7bd8347) | cffccb3dd5df04e651b94407818c74d6d91cc13708f643adf0ef1bd786f755a4 |
| `files.json` (byte-identical to `../freeze-inputs/files.json`) | 0406aa70b482644ba06bb2b323b24e7bb509b69481cb7ae1cf5c17ed49fdda54 |
| `capture-plan.json` (written by `host-loss-capture.mjs plan --place freeze`) | 14868739f76e9d2c0e502a55b62b146fdb1b867254784f57a9dae4baad993830 |
| `sources.json` (the source sheet the plan was written from) | 1ce1849ad60c29823fcf11c8edde2fb51270413cb7aea8e21ab0e2600002fa4c |
| instrument_sha256 (`instrument.txt`; core + CLI) | fe52cef39ae6ddf554b47f1d0c3bb49cc48b42384af7c6fc16116238a6b57561 |
| capture_step_sha256 (`capture-step.txt`; NOT bound by the freeze, see "Read before the capture") | 09f22c65c2db1f14cf5b28390b7afbf0e04d8e57a0f0bd132de244e900bf6b7c |

`SHA256SUMS` lists every file in this folder (except itself). Check: `shasum -a 256 -c SHA256SUMS` from this folder.

## Files

| File | What it is |
|---|---|
| `freeze.json` | `host-loss-freeze/1`: frozen_at, values_sha256, file_list_sha256, instrument_sha256, capture_plan_sha256. |
| `values.json`, `files.json` | The curator's values and the population file list, copied from #373 unchanged. |
| `sources.json` | `host-loss-capture-sources/1`: where each eligible source keeps the slice (facts below). |
| `capture-plan.json` | `host-loss-capture-plan/1`, place `freeze`: for each of the 40 sampled files, its location, index and proof route at gh, hf and ia. |
| `check-values.txt` | `check-values values.json`: exit 0. |
| `instrument.txt`, `capture-step.txt` | The two manifests and their hashes, as printed by each tool's `instrument` command. |
| `source-facts.json` | What the reads below found, per source and per sampled file. |
| `network-log.json`, `network-2026-12-20/` | Every request made to build this freeze, and each response body. |

## Commands run (in order)

```
node scripts/host-loss-capture.mjs plan --values values.json --files files.json --sources sources.json --place freeze --out capture-plan.json
node scripts/host-loss-001.mjs check-values values.json                                  # exit 0
node scripts/host-loss-001.mjs freeze --values values.json --files files.json --frozen-at 2026-12-20T03:24:29Z \
     --capture-plan capture-plan.json --out freeze.json                                   # exit 0
```

Two local, $0 checks (scripts kept outside the repository; nothing committed from them):
- The capture step's own input checks 1-5 (parse, values, freeze, census, plan) on these exact files, stopped at the
  network guard with a transport that fails if called: all five pass; it stops at FAKE_NETWORK_REAL_HOST; 0 requests.
- #370's `score` (real path) with an EMPTY capture bound to this freeze: INCONCLUSIVE with only INCONCLUSIVE_ROW
  reasons (40 rows, every one MISSING_REQUIRED_CAPTURE): no FREEZE_MISMATCH and no INSTRUMENT_MISMATCH, so the score
  accepts this freeze record and this instrument.

## The source sheet: facts, and the readings it needed

The curator decided the sources (GitHub, Hugging Face including its storage hosts, the Internet Archive) and the pin
rule (the published hash, else the hash read at the freeze). Reads made 20 Dec 03:18-03:23 UTC, listed in
`network-log.json` (14 public GETs, no authentication).

| Source | Field | Value | From |
|---|---|---|---|
| gh | owner / repo | justjlee / omnarai-memory-engine (public, default branch main) | G1 |
| gh | commit | 3f8f1ab86cfd58bf7bc36a43d6e29306129eabeb (head of main, committed 2026-12-19T16:24:43Z) | G2 |
| gh | api_base / raw_base | https://api.github.com / https://raw.githubusercontent.com (the readers' documented hosts) | reader |
| hf | repo_type / repo_id | dataset / TheRealmsOfOmnarai/realms-of-omnarai | H1 |
| hf | revision | 7a8e7a7d1587530d307e97153fa8feb4755e6bf7 (head of main; no tags) | H1, H3 |
| hf | base | https://huggingface.co | reader |
| ia | cdx_base / web_base | https://web.archive.org/cdx/search/cdx / https://web.archive.org/web | reader |
| ia | original_url_template | https://raw.githubusercontent.com/justjlee/omnarai-memory-engine/3f8f1ab86cfd58bf7bc36a43d6e29306129eabeb/{path} | population.json, G2 |

No field is null. Where the facts did not settle a field by themselves, the sheet uses the reading below; each is a
one-field change in `sources.json` (then `plan` and `freeze` again, before the cutoff).

1. **GitHub commit: the hash read at the freeze.** No published repository-wide pin exists for this slice: the three
   tags (G3) are pins of other, older work and there are no releases (G4).
2. **content_ref and content_revision = the pinned commit** (capture README C16 option (c)), the pin rule applied to the
   content location too; one request then serves content and proof. The curator has since decided exactly this (see
   "Curator decisions of 20 Dec" below), so this field is now a decision, not a reading. Effect on the rows as of the freeze: none. Every gh
   copy touches the removed group (Vercel and GitHub are one group) and is excluded, and the Hub index is read at the
   pinned revision whatever content_revision says.
3. **Hugging Face repository: realms-of-omnarai**, the organisation's general mirror (it mirrors the repository's
   `huggingface/` folder; `huggingface/README.md`: "a periodically-pushed mirror"). omnarai-divergence-atlas mirrors
   `atlas/` (the Atlas versions only). The sheet holds one repository per source. Neither dataset holds any of the 40
   sampled files under any path (no basename matches either), so the choice changes no row as of the freeze.
4. **path_prefix "" for gh and hf.** gh: the file list's paths are repository paths. hf: the mirror strips the
   repository's `huggingface/` folder, and no sampled file is under it, so no prefix reaches a sampled file.
5. **Internet Archive original URL form: the canonical origin form** of every sampled file (population.json:
   `https://raw.githubusercontent.com/justjlee/omnarai-memory-engine/<commit>/<path>`), with the commit fixed at the gh
   pin, because the sheet's template takes `{path}` only (freeze-inputs O4 (a), as built). The Archive holds no URL at
   all under `raw.githubusercontent.com/justjlee/omnarai-memory-engine/` (I1) or `github.com/justjlee/omnarai-memory-engine/`
   (I2), and on engine.omnarai.org only `/api/mcp` (I3), so every form gives documented absence as of the freeze.

Per sampled file (`source-facts.json`): 19 of 40 are in the tree at the gh pin with bytes equal to their pin; 0 of 40
are on Hugging Face; 0 of 40 are in the Archive under the repository's raw or github URLs.

## Curator decisions of 20 Dec 2026 (xz, relay #36, ~03:55 UTC; DL-0136, to be written)

> SUPERSEDED in part (relay #38 note, Buffy 12A-6): the C20 (a) lines in this section were replaced by the curator's
> later decision of ~04:20 UTC 20 Dec (DL-0136, merged be6f963): a Hugging Face folder answering 404/410 inside a
> repository and revision shown to exist is documented absence. See AFTER-FREEZE.md. The sentence below that "the M2
> run cannot end PASS or FAIL" no longer holds.

Relayed to the operator by the coordinator after the freeze record was written; neither changes a frozen input.
- **Capture README C15-C22: all as built**, with C16 = (a) the committer date and (c) the content at the pinned commit
  (one request serves content and proof). So `content_ref` = `commit` and `content_revision` = `revision` in
  `sources.json` and `capture-plan.json`, as frozen. This includes **C20 (a): a missing listing is indeterminate**;
  see the first point of the next section.
- **The host-loss milestone-2 reviewer is Grok Bot (xAI).**

## Read before the capture (Wed 23 Dec)

- **[SUPERSEDED by DL-0136 (relay #37, 20 Dec 2026): see AFTER-FREEZE.md, "What it changes for this plan". With the
  changed C20 the listings predict FAIL, 0 of 40; this bullet is kept as found, read it as history (Buffy NOTE
  N-12A-1).]** **As built, this plan makes the run INCONCLUSIVE.** The Hub answers a tree listing of a directory the dataset does
  not have with 404 EntryNotFound (H5). The capture step reads a missing listing as indeterminate (capture README C20
  (a), as built) and writes `http_5xx`. No sampled file's directory exists on the dataset, so every hf copy is
  unresolved and every one of the 40 rows is INCONCLUSIVE. This holds for either Hugging Face dataset and any
  path_prefix. The curator's 20 Dec decision keeps C20 (a) as built, so as decided the M2 run cannot end PASS or FAIL.
  The other option, C20 (b) (documented absence for every file the missing listing would hold), would change the
  capture step only, not this freeze (the freeze does not bind capture_step_sha256). Raised for the curator.
- With C20 (b), the facts above predict no witness for any sampled file (gh excluded, hf and ia absent): FAIL, 0 of
  40 recovered. That is a prediction from listings, not a result.
- The Internet Archive lookup is by exact URL and takes captures up to the capture's clock: anyone archiving the
  planned URLs before the capture would change what it finds.
- The capture command and limits are in `../capture/README.md` ("Before a real capture"), with `--plan-place freeze`,
  `--plan capture-plan.json`, `--freeze freeze.json`.

## Suite runs (at a0af97c, the code this freeze names)

`HL_NODE22=… HL_NODE24=… sh research/open-work/host-loss-001/capture/run-suites.sh`, outputs in
`../capture/results/node{22,24}-run{1,2}.txt` (Node 22.24.0 and Node 24.14.0, twice each). Every run: capture suite
616/616 plain and 616/616 with the network blocked (`--import ./scripts/lib/register-mem-blob.mjs`); instrument suite
435/435 plain and 435/435 network blocked; capture rehearse 54/54, nothing unreached, capture_rehearsal_sha256
e012b1a66287c39729bcb7c54e66b62cd2e34bda5150f20e767155db0200e0b8; instrument rehearse 53/53, 45 branches,
rehearsal_sha256 dd6d0f37c75e56840095e5bfb1b1aca1a191d937c11450ae2ab89a7dfbc3640a. All four runs identical.
