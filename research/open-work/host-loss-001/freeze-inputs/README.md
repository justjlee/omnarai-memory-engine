# Host loss milestone 1: freeze inputs (curator values of 19 Dec 2026)

**Problem:** OMN-WORK-1797627048880-b1c4537d. **Values:** xz decided every recommended value, A1 to A14, on 19 Dec 2026 at
15:54 UTC (VALUES-SHEET r47, section A). **Assembled by** Claude Code (Anthropic), 19 Dec 2026, on branch
`claude-code/host-loss-001-freeze-inputs` from `claude-chat/host-loss-001-capture-permissions` at 0e4709c. Cost: $0.
**Not run:** `freeze`. Claude Code freezes once the instrument's NOTE fixes land. **Not fetched:** any alternate copy. The
only requests were the engine's Open Work routes, plus one GET of each file at its canonical (origin) URL to hash its bytes.

## Files here

| File | What it is |
|---|---|
| `values.json` | `host-loss-values/1`: every Field 9 value as decided (A1-A13, plus R1, R2, capture owner and both permissions from relay #34). It has no `test_only` key. `check-values` exits 0. |
| `files.json` | `host-loss-files/1`: the **whole population** (144 files), slice id `closed-problems-2026-12-19`. The instrument draws the sample itself (Q15), so the frozen list is the population. |
| `population.json` | Provenance for each file (the instrument does not read it): canonical URL, commit, how the commit was chosen, HTTP status, bytes, M1 sha256, the local git sha256 (equal for all 144), every record that cites it, and every place its pin was published before 19 Dec. |
| `sample.json` | The 40 sampled files, computed by the instrument's own `census()`, with their Q15 sort keys and pin sources. It is not an instrument input. |
| `build_population.py` | Builds `files.json` and `population.json` from the citation table in the script. |
| `sample.mjs`, `validate.mjs` | Call `host-loss-core.mjs` (`census`, `pinFor`, `loadGroupMap`, `checkValues`). They do not reimplement anything. |
| `packets-2026-12-19/` | The ten closed problems' packets as fetched on 19 Dec (`GET /api/open-work?id=<id>`). The pin search read these exact bytes. |

Hashes: values.json `d750d2a1a0832e75a50879ab175b0d203b9ba811ecf1019b2800f481add7ebd6`, files.json
`0406aa70b482644ba06bb2b323b24e7bb509b69481cb7ae1cf5c17ed49fdda54`. The instrument at 0e4709c is
`instrument_sha256 360623cd3df1ae737a030bc2520323a743801cd2533b3c3bdd59acfec6d02ebe`.

## The slice (A1 closed_study) and how each file was found

**Problems.** `GET /api/open-work` on 19 Dec lists 14 problems: 4 open and 10 closed (7 solved, 3 retired). All 10
closed problems are in the slice. See open point O1: the values sheet says "6 solved + 3 retired".

**Citation rule (built).** A file is in the population when all four of these hold:
1. The closed problem's packet names it. The packet fields read are `problem`, `curator_acts`, `claims` (with their
   `tests`, including each published result's `files` list, and their `reviews`), `closing_record` and `retired`. A file
   is named in one of these ways:
   - by its repository path;
   - by a folder plus a file name;
   - as an entry in a published test result's file list (name plus sha256);
   - by a full or prefix sha256 that matches exactly one repository file. The match was checked against an index of
     every blob at every origin ref tip, and the file was then hashed again at its chosen commit.
2. Its class is data (`.json`, `.jsonl`, `.txt`) or worksheets (`.md`), assigned by extension. Code is never included.
3. It is published at a public engine URL or a public GitHub commit.
4. It is not a TEST-ONLY fixture, and not a living log cited at `blob/main` (see "Excluded").

**Commit and canonical URL.**
- When the record names a commit, that commit is used (117 files).
- When it names none, the file at origin/main 9049c7d is used if present (20 files).
- Otherwise the earliest-dated ref tip that holds the file is used (7 files). If the refs hold different bytes, it is
  the tip that holds the bytes with the cited sha256.
- The canonical URL is `https://raw.githubusercontent.com/justjlee/omnarai-memory-engine/<40-hex commit>/<path>`, except
  for the three Inheritance Study files that the engine serves verbatim at `https://engine.omnarai.org/studies/inheritance-001/<file>`
  (public/studies/inheritance-001/SOURCE.txt). For those, the engine is the canonical origin (Field 6: engine first).
- All 144 canonical GETs returned 200 with no redirect. The bytes equal the local git blob in every case.

**`path` and `file_id`.**
- `path` is the repository path. The draft capture step (#368) fills `{path}` into each source's URL template and
  refuses a path with an empty segment, so a URL cannot go there.
- `file_id` is the same path. One path is cited at two versions (`comparison-rule.json` at 4d45e1f and at 16ff45a), and
  each version gets `@<commit7>`.

**Pins (A8 pre_published_else_m1_original).**
- `m1_original_sha256` is the sha256 of the bytes read from the canonical URL on 19 Dec.
- `published_pin_sha256` is that same value when the full 64-hex sha256 was published before 19 Dec, and `null`
  otherwise. Published means either:
  (a) in a closed problem's engine record (the packet text; the hash entered it through records dated before 19 Dec), or
  (b) in a public repository file at an origin ref tip committed before 19 Dec (for example SHA256SUMS, SOURCE.txt,
  HASHES.txt, a receipt, a lock file or a CI result).
- `null` is the format's fallback: `pinFor` then uses the M1 original. Every hash that a record prints next to a file's
  name, whether in full or as a prefix, was checked against the bytes (`EXPECT` and `want` in the script; 34 files). Every
  sha256 in a published test result's file list (48 entries) was also checked. None differs, so there is no
  PIN_MISMATCH. A prefix alone (such as `13a1ec24...bd1a`) is not a pin, so those files use the M1 fallback.
- Result: **112 pre-published, 32 fallback** (population); **30 pre-published, 10 fallback** (sample). 81 of the 112
  have an engine-record source; 31 have only GitHub sources.

**Private or sealed:** none. Everything is in the public repository. Problem 6's held-out cases and key were sealed
until their release at a7de942 (15 Dec), and they are public now.

| Problem | id | files cited (population) | in the sample |
|---|---|---|---|
| claude-harm | OMN-WORK-1795552342511-35fa2536 | 1 | 1 |
| correction | OMN-WORK-1796741280284-96c523a1 | 17 | 5 |
| crux | OMN-WORK-1795552339180-36d5104d | 52 | 11 |
| freshness | OMN-WORK-1795552344199-f00030cc | 7 | 3 |
| handover | OMN-WORK-1795552340807-e0ede0c4 | 8 | 0 |
| q5 | OMN-WORK-1796483167585-e6e4ef2d | 22 | 4 |
| receipt-replay | OMN-WORK-1797116463362-bd01c71a | 17 | 5 |
| receive | OMN-WORK-1797192734308-6fc54433 | 5 | 4 |
| relay-audit | OMN-WORK-1797066711082-cc182172 | 2 | 1 |
| rule-rebuild | OMN-WORK-1797365009335-ee0dc5ed | 16 | 6 |

Three files are cited by two problems, so the column adds up to 147.

## Census (A3): capped sample, cap 40, seed "20261219"

`census()` takes the whole list (144, no exclusions), orders it by ascending
`sha256("host-loss-sample/1\n20261219\n" + file_id)` and keeps the first 40 (`not_sampled` 104). Classes: 31 data and
9 worksheets.

| # | sample key (first 12) | file_id | class | pin |
|---|---|---|---|---|
| 1 | 025d3cfaa338 | `research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/B-crux-reask-OMN-X1797538300345.md` | worksheets | pre_published |
| 2 | 02cf3c3b4378 | `research/open-work/crux-check/elim-gated-2026-12-10/runs/c3/receipt.json` | data | pre_published |
| 3 | 053abdd1d13c | `research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/B-legibility-001-OMN-X1797538312819.md` | worksheets | pre_published |
| 4 | 083b87b4f5f1 | `research/open-work/crux-check/baseline-2026-11-24/baseline.json` | data | m1_original |
| 5 | 087ad3a789e1 | `research/open-work/correction-relay/registration-r21/c6c-out.txt` | data | pre_published |
| 6 | 08d5c60bd4d0 | `analysis/freshness-001/run-2-credit/sensitivity.json` | data | pre_published |
| 7 | 0b451a22220a | `research/open-work/crux-check/elim-gated-2026-12-10/runs/c1/cells.json` | data | pre_published |
| 8 | 0cd6b45fea9f | `docs/freshness-001-preregistration.md` | worksheets | m1_original |
| 9 | 0d9cbc55d9c5 | `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/score.json` | data | pre_published |
| 10 | 0df394437aeb | `research/open-work/drafts/relay-audit-rule-systems-TERMS.md` | worksheets | m1_original |
| 11 | 0f4e9904a46d | `research/open-work/rule-rebuild-001/packets-m1/crux-reask.json` | data | pre_published |
| 12 | 11e6e2afcb0e | `research/open-work/crux-check/run-2026-11-29-relay001-p1-r2/proposal.json` | data | pre_published |
| 13 | 16285fb5f500 | `research/open-work/rule-rebuild-001/m3-2026-12-18/TEXT-FIX.md` | worksheets | m1_original |
| 14 | 174d965d8258 | `research/open-work/correction-relay/released-run-001/heldout-key.json` | data | pre_published |
| 15 | 198bd9449c4f | `research/open-work/crux-check/run-2026-11-29-relay001-p1-r2/preregistration.md` | worksheets | pre_published |
| 16 | 1b10f42612de | `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/cells.json` | data | pre_published |
| 17 | 1b5b97edd73c | `research/open-work/correction-relay/released-run-001/heldout-cases.json` | data | pre_published |
| 18 | 1b99e4f61a5f | `docs/q5-legibility/CHANGES-MILESTONE-4.md` | worksheets | m1_original |
| 19 | 1e0493551927 | `analysis/q5-legibility/phase1/sessions.json` | data | m1_original |
| 20 | 20887cad64e5 | `research/open-work/correction-relay/practice/practice-key.json` | data | m1_original |
| 21 | 21d36c47a46e | `analysis/q5-legibility/phase2/spend.json` | data | m1_original |
| 22 | 2207f4ea7d2c | `research/open-work/crux-check/run-2026-11-25-relay001-p1/replies.jsonl` | data | pre_published |
| 23 | 2220b6d53906 | `research/open-work/crux-check/elim-gated-2026-12-10/runs/c0/score.json` | data | pre_published |
| 24 | 23cf88bb41e7 | `research/open-work/crux-check/run-2026-11-25-relay001-p1/receipt.json` | data | pre_published |
| 25 | 2b6ecd49756a | `research/open-work/receipt-replay/run-2026-12-13/bundles/04-OMN-VR-1795991602603-434dda6d/bundle.json` | data | pre_published |
| 26 | 2e5c77c8060b | `research/open-work/receipt-replay/run-2026-12-13/bundles/08-OMN-VR-1796934961034-c4274a6e/bundle.json` | data | pre_published |
| 27 | 31422e650ae6 | `research/open-work/receipt-replay/run-2026-12-13/bundles/06-OMN-VR-1796934839617-6f3cc6dd/bundle.json` | data | pre_published |
| 28 | 3287ca047dd2 | `research/open-work/rule-rebuild-001/m2-run-2026-12-17/table.json` | data | pre_published |
| 29 | 35f9bf493d1d | `research/open-work/drafts/receipt-replay-TERMS.md` | worksheets | m1_original |
| 30 | 3a7ee495e93c | `research/open-work/receipt-replay/comparison-rule.json@16ff45a` | data | pre_published |
| 31 | 3fa1c52ca3de | `research/open-work/receive-001/trial-T1/act.json` | data | pre_published |
| 32 | 3fd38e7e8eea | `research/open-work/receive-001/trial-T1/hold-1/count/table.json` | data | pre_published |
| 33 | 418de1d9a060 | `research/open-work/crux-check/run-2026-11-25-relay001-p1/score.json` | data | pre_published |
| 34 | 4275d3cedda7 | `analysis/q5-legibility/phase2/scored.json` | data | pre_published |
| 35 | 43ec747d32b8 | `research/open-work/correction-relay/live/RUN-SHEET-001.json` | data | pre_published |
| 36 | 44e7e7205aa6 | `docs/search-displacement-001/PREDICTION.txt` | data | pre_published |
| 37 | 468b79b3c636 | `research/open-work/receive-001/trial-T1/roster.json` | data | pre_published |
| 38 | 49217da4d28b | `research/open-work/rule-rebuild-001/packets-m1/legibility-001-rerun.json` | data | pre_published |
| 39 | 4c94d6a256f5 | `analysis/freshness-001/run-2-credit/run-binding.json` | data | pre_published |
| 40 | 4c9d3514bfb6 | `research/open-work/receive-001/trial-T1/hold-1/count/table.md` | worksheets | m1_original |

## Groups (A6 storage_operator, A7 one group)

- `groups.per_file`: every one of the 144 files has `canonical: vercel_github, hosting: [vercel_github]`. Every
  canonical origin is engine.omnarai.org (Vercel, deployed from GitHub) or raw.githubusercontent.com.
- `origin_redirect_map.hosts`: engine.omnarai.org, omnarai.vercel.app, github.com and raw.githubusercontent.com map to
  `vercel_github`; huggingface.co maps to `hf`; web.archive.org maps to `ia`.
- `vercel_github: one_group`, with `vercel_hosts` [engine.omnarai.org, omnarai.vercel.app] and `github_hosts`
  [github.com, raw.githubusercontent.com].
- Source ids are `gh`, `hf` and `ia`. The core accepts any distinct non-empty ids.

## Excluded, and why

| Cited where | File | Why excluded |
|---|---|---|
| handover curator_acts[0].evidence; correction problem open_questions[4] | governance/decision-log.md (at `blob/main`) | A living governance log cited at a branch name, with no fixed version. It is not a study file. |
| receive closing record follow_ups[1] | PROCESS.md | A process rule, not evidence of the problem. |
| relay-audit claims[0].reviews[0] | scripts/fixtures/relay-audit/practice-fare/SPEC.md (#266 3473291) | A TEST-ONLY practice fixture ("invented, TEST-ONLY, refused on the real path"). |
| receipt-replay claims[1].reviews[0] | data.json | A CI fixture case (the missing-input test), not a published evidence file. |
| receipt-replay claims[2].reviews[0] | HALTED.json | Named as absent ("no HALTED.json"). |
| freshness claims[0].reviews[0].limitations[1] | docs/freshness-001/RUN-DAY.md | Named as "the unhashed RUN-DAY.md": outside the locked set the review checked. |
| `tried` titles only (crux, handover, freshness, correction, receive) | polarity-coding.json, RUN-DAY.md, results.md, spend.json, table.md (Grok's) | Attempt titles are not in the fields read (see O2). |
| every problem | code (crux-core.mjs, receive-001-count.mjs, receipt-replay-check.mjs, open-work-verifier.mjs, kimi-p6m4-recompute.mjs, task.mjs, test files, kit f20601f) | A2: data and worksheets only. |
| crux, freshness, q5 | /claims.json#..., /api/open-work?results=... | Live engine routes built at request time, not static files (A9 static raw bytes). The result routes embed the files the population already holds from GitHub. |

## Commands run, and their output

```
git clone https://github.com/justjlee/omnarai-memory-engine.git hlinputs && cd hlinputs && git config user.name xz
git checkout -b claude-code/host-loss-001-freeze-inputs origin/claude-chat/host-loss-001-capture-permissions && npm ci
git fetch origin '+refs/heads/*:refs/remotes/origin/*'          # every branch, for the commits the records name
curl -s -H "x-omnarai-self: 1" https://engine.omnarai.org/api/open-work                 # 14 problems: 4 open, 10 closed
curl -s -H "x-omnarai-self: 1" "https://engine.omnarai.org/api/open-work?id=<id>"       # x10 -> packets-2026-12-19/

python3 -I research/open-work/host-loss-001/freeze-inputs/build_population.py <packets dir> research/open-work/host-loss-001/freeze-inputs
population 144; pre-published 112; fallback 32; local != canonical 0

node scripts/host-loss-001.mjs check-values research/open-work/host-loss-001/freeze-inputs/values.json
values: every Field 9 value present and valid                       (exit 0)

node research/open-work/host-loss-001/freeze-inputs/sample.mjs research/open-work/host-loss-001/freeze-inputs/values.json research/open-work/host-loss-001/freeze-inputs/files.json > research/open-work/host-loss-001/freeze-inputs/sample.json
(exit 0) population 144, eligible_after_census 40, excluded {private 0, sealed 0, out_of_class 0, not_sampled 104}, faults [], pin_sources {pre_published 30, m1_original 10}

node research/open-work/host-loss-001/freeze-inputs/validate.mjs research/open-work/host-loss-001/freeze-inputs/
checkValues errors: 0
loadGroupMap groups: hf,ia,vercel_github
census(all) eligible 144 excluded {"private":0,"sealed":0,"out_of_class":0,"not_sampled":0} faults 0
pinFor over all 144: {"pre_published":112,"m1_original":32} invalid 0 | per_file entries missing or unmapped 0 | canonical URL hosts unmapped 0
census(values) eligible 40 excluded {"private":0,"sealed":0,"out_of_class":0,"not_sampled":104} faults 0
per_file ids not in the file list: 0

node --test scripts/test-host-loss-001.mjs                           # tests 379, pass 379, fail 0 (no code changed)
node scripts/host-loss-001.mjs instrument                            # instrument_sha256 360623cd...6ebe
```

## Read before the capture (operational, not values)

1. **GitHub can never be the witness.** A7 puts GitHub and Vercel in one group, and every canonical origin is in that
   group. With canonical_per_file, every `gh` copy touches the removed group and is excluded. That is the intended hard
   test (N2), so only `hf` and `ia` can recover a file. `gh` is still an eligible source, though: the capture must hold a
   `gh` entry for every sampled file. Otherwise the row is MISSING_REQUIRED_CAPTURE, which makes it INCONCLUSIVE (Q10 as built).
2. **Expect LOST rows.** The 40 sampled files sit at canonical commits dated 25 Nov to 18 Dec, many on unmerged branches.
   The Hugging Face mirror carries the corpus, and the Internet Archive rarely holds commit-pinned raw URLs. PASS at 3/4
   is unlikely. That is a result, not a fault.
3. **Size.** The largest sampled file is 961,607 bytes (analysis/q5-legibility/phase2/scored.json). The largest in the
   population is 8,046,864 bytes. A capture byte cap below a sampled file's size truncates it, and the row is then INCONCLUSIVE.

## Open points the values do not decide (options only; none chosen)

- **O1 Which problems are "closed".** The sheet says 6 solved and 3 retired. The engine lists 7 solved and 3 retired on
  19 Dec; rule-rebuild-001 (OMN-WORK-1797365009335-ee0dc5ed) was solved on 18 Dec at 19:58 UTC. Options: (a) all 10 (built);
  (b) 9, leaving out rule-rebuild-001 (16 files; 6 are in the sample, so the sample would change).
- **O2 Which record fields count as "cites".** Options: (a) problem, curator_acts, claims (tests, results files,
  reviews), closing_record, retired (built); (b) also `tried` attempt titles and footprint bodies (adds RUN-DAY.md,
  polarity-coding.json and similar); (c) every data and worksheet file in each problem's study folders (several hundred
  files).
- **O3 Folder citations.** "analysis/q5-legibility/" is cited as the folder holding the results, and its 18 data files are
  in (built). Options: (a) as built; (b) also docs/q5-legibility/key/ (the sealed key, cited only as "key"); (c) also the
  repository copies of closing records (research/open-work/closings/<id>/), which no record names by path.
- **O4 The capture plan cannot name a commit per file.** `path` is the repository path, and the canonical commit differs
  from file to file (population.json). Options: (a) as built, where the plan's templates use their own fixed revision
  (an HF or IA lookup does not need the GitHub commit); (b) put the canonical URL in `path` (the draft capture step
  refuses that: BAD_PATH); (c) give the plan a per-file commit field (a code change).
- **O5 Hosting groups.** Each file's `hosting` is its canonical group only. The brief forbids looking at alternates
  before the freeze, and under canonical_per_file `hosting` does not change any row. Options: (a) as built; (b) the
  curator names known mirror groups per file before the freeze.
- **O6 Redirect hosts outside the map (risk of an INCONCLUSIVE run).** The map holds only the six hosts the values
  name. Hugging Face serves LFS or Xet-stored files by a redirect to another host (for example cas-bridge.xethub.hf.co
  or cdn-lfs*.huggingface.co), and archive.org can redirect between its own hosts. Under Q1 (a), one unmapped hop on any
  copy of a sampled file is AMBIGUOUS_GROUP, which makes the whole run INCONCLUSIVE. Options: (a) as built; (b) add the
  Hugging Face storage hosts to `hf` and archive.org to `ia` before the freeze (A6 storage_operator: same operator);
  (c) the capture step records such a hop as a lookup it does not follow.
- **O7 What counts as "pre-published".** Options: (a) the full sha256 in an engine record of a closed problem, or in a
  public repository file at a ref tip dated before 19 Dec (built: 112); (b) engine records only (81, so 31 more files
  fall back to M1); (c) a hash list published together with the file (SHA256SUMS, SOURCE.txt) only.
- **O8 One path at two versions.** comparison-rule.json is cited as first frozen (4d45e1f, DL-0113) and as re-frozen
  (16ff45a, DL-0114). Options: (a) both, as two files (built); (b) only the version in force at the close (16ff45a).
- **O9 Identical bytes at different paths** (for example proposal.json is the same in the three crux runs). Options:
  (a) each published path is its own file, and a copy of one is not a copy of another (built); (b) collapse identical
  bytes to one file.
- **O10 relay-audit TERMS** has no commit in the record, and the refs hold different versions. Options: (a) the last
  version before the close (313b899, built); (b) the version at registration (fa71d32).
- **O11 Engine-served Inheritance files.** Canonical is the engine copy, and `file_id` and `path` are the repository path
  the record cites. Options: (a) as built; (b) canonical GitHub at b8ece90 (the same bytes; it is the same group, so no
  row changes).
- **O12 Q20 (b), refusing bad values at the freeze** (A14): these values are consistent. The capture owner is Anthropic,
  and the builder, the operator and both permissions are yes, so a freeze-time check would accept them.

## Pin source per file (all 144)

| file_id | class | commit | pin | where the pin was published before 19 Dec (first of n) |
|---|---|---|---|---|
| `analysis/freshness-001/run-2-credit/run-binding.json` | data | b4e5e54 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552344199-f00030cc (packet text) (+1 more) |
| `analysis/freshness-001/run-2-credit/sensitivity-provenance.json` | data | 8813f53 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552344199-f00030cc (packet text) (+1 more) |
| `analysis/freshness-001/run-2-credit/sensitivity.json` | data | b4e5e54 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552344199-f00030cc (packet text) (+2 more) |
| `analysis/freshness-001/run-2/results.json` | data | 8813f53 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552344199-f00030cc (packet text) (+6 more) |
| `analysis/q5-legibility/phase1-combined/results.json` | data | 9049c7d | pre_published | github .github/vibe-ci/results/4b400745d223-20261212T232157Z.md at cbea20c (origin/vibe-ci, 2026-12-16) (+4 more) |
| `analysis/q5-legibility/phase1-rerun/results.json` | data | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `analysis/q5-legibility/phase1-rerun/scored.json` | data | 9049c7d | pre_published | github .github/vibe-ci/results/4b400745d223-20261212T232157Z.md at cbea20c (origin/vibe-ci, 2026-12-16) (+4 more) |
| `analysis/q5-legibility/phase1-rerun/sessions.json` | data | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `analysis/q5-legibility/phase1-rerun/snapshot.json` | data | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `analysis/q5-legibility/phase1-rerun/spend-score.json` | data | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `analysis/q5-legibility/phase1-rerun/spend.json` | data | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `analysis/q5-legibility/phase1/results.json` | data | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `analysis/q5-legibility/phase1/scored.json` | data | 9049c7d | pre_published | github .github/vibe-ci/results/4b400745d223-20261212T232157Z.md at cbea20c (origin/vibe-ci, 2026-12-16) (+4 more) |
| `analysis/q5-legibility/phase1/sessions.json` | data | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `analysis/q5-legibility/phase1/snapshot.json` | data | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `analysis/q5-legibility/phase1/spend-score.json` | data | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `analysis/q5-legibility/phase2/released-q5.json` | data | fcc1a7a | m1_original | none found: M1 original bytes (fallback) |
| `analysis/q5-legibility/phase2/results.json` | data | fcc1a7a | pre_published | github research/open-work/receipt-replay/run-2026-12-13/bundles/02-OMN-VR-1796593797000-2f3214b6/bundle.json at 29c26bd (origin/rr-m3-run-2026-12-13, 2026-12-13) (+2 more) |
| `analysis/q5-legibility/phase2/scored.json` | data | fcc1a7a | pre_published | github research/open-work/receipt-replay/run-2026-12-13/bundles/02-OMN-VR-1796593797000-2f3214b6/bundle.json at 29c26bd (origin/rr-m3-run-2026-12-13, 2026-12-13) (+2 more) |
| `analysis/q5-legibility/phase2/sessions.json` | data | fcc1a7a | m1_original | none found: M1 original bytes (fallback) |
| `analysis/q5-legibility/phase2/snapshot.json` | data | fcc1a7a | m1_original | none found: M1 original bytes (fallback) |
| `analysis/q5-legibility/phase2/spend.json` | data | fcc1a7a | m1_original | none found: M1 original bytes (fallback) |
| `docs/freshness-001-preregistration.md` | worksheets | 742c5f8 | m1_original | none found: M1 original bytes (fallback) |
| `docs/freshness-001/D4-HASHES.txt` | data | 742c5f8 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552344199-f00030cc (packet text) (+76 more) |
| `docs/q5-legibility/CHANGES-MILESTONE-4.md` | worksheets | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `docs/q5-legibility/PHASE1-RESULTS.md` | worksheets | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `docs/q5-legibility/PHASE2-RESULTS.md` | worksheets | fcc1a7a | m1_original | none found: M1 original bytes (fallback) |
| `docs/q5-legibility/PREREGISTRATION.md` | worksheets | 616c9a3 | pre_published | github analysis/q5-legibility/phase2/snapshot.json at c271dd9 (origin/antigravity/withdrawn-evidence-m1-instrument, 2026-12-15) (+11 more) |
| `docs/search-displacement-001/PREDICTION.txt` | data | 08c7205 | pre_published | github analysis/q5-legibility/phase1-rerun/snapshot.json at c271dd9 (origin/antigravity/withdrawn-evidence-m1-instrument, 2026-12-15) (+7 more) |
| `research/inheritance-001/PROTOCOL.md` | worksheets | b8ece90 | pre_published | github public/studies/inheritance-001/SOURCE.txt at c271dd9 (origin/antigravity/withdrawn-evidence-m1-instrument, 2026-12-15) |
| `research/inheritance-001/REFUSAL-DIAGNOSTIC-001.md` | worksheets | b8ece90 | pre_published | github public/studies/inheritance-001/SOURCE.txt at c271dd9 (origin/antigravity/withdrawn-evidence-m1-instrument, 2026-12-15) |
| `research/inheritance-001/RESULTS-PILOT-002.md` | worksheets | b8ece90 | pre_published | github public/studies/inheritance-001/SOURCE.txt at c271dd9 (origin/antigravity/withdrawn-evidence-m1-instrument, 2026-12-15) |
| `research/inheritance-001/handover-run1-live/out/raw-run.json` | data | 24d13c3 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552340807-e0ede0c4 (packet text) (+5 more) |
| `research/inheritance-001/handover-run1-live/registration.json` | data | cbe517f | m1_original | none found: M1 original bytes (fallback) |
| `research/inheritance-001/handover-run1-rerun-live/out/call-log.json` | data | 405ec1b | m1_original | none found: M1 original bytes (fallback) |
| `research/inheritance-001/handover-run1-rerun-live/out/raw-run.json` | data | 405ec1b | pre_published | engine record /api/open-work?id=OMN-WORK-1795552340807-e0ede0c4 (packet text) (+2 more) |
| `research/open-work/correction-relay/HASHES.txt` | data | 5894afd | pre_published | github research/open-work/correction-relay/live/RUN-DAY.md at a1c747c (origin/closings-rr-fresh, 2026-12-13) (+3 more) |
| `research/open-work/correction-relay/live/RUN-SHEET-001.json` | data | a7de942 | pre_published | engine record /api/open-work?id=OMN-WORK-1796741280284-96c523a1 (packet text) (+8 more) |
| `research/open-work/correction-relay/live/run-001/records.json` | data | a7de942 | pre_published | engine record /api/open-work?id=OMN-WORK-1796741280284-96c523a1 (packet text) (+3 more) |
| `research/open-work/correction-relay/live/run-001/runlog.jsonl` | data | a7de942 | pre_published | engine record /api/open-work?id=OMN-WORK-1796741280284-96c523a1 (packet text) (+2 more) |
| `research/open-work/correction-relay/live/run-001/summary.json` | data | a7de942 | m1_original | none found: M1 original bytes (fallback) |
| `research/open-work/correction-relay/materials/FLAWED-RECORD.md` | worksheets | 5894afd | m1_original | none found: M1 original bytes (fallback) |
| `research/open-work/correction-relay/materials/RULEBOOK.md` | worksheets | 5894afd | m1_original | none found: M1 original bytes (fallback) |
| `research/open-work/correction-relay/practice/practice-key.json` | data | 5894afd | m1_original | none found: M1 original bytes (fallback) |
| `research/open-work/correction-relay/registration-r21/P6-M2-registration-r21.md` | worksheets | 85c0fd8 | pre_published | engine record /api/open-work?id=OMN-WORK-1796741280284-96c523a1 (packet text) (+51 more) |
| `research/open-work/correction-relay/registration-r21/SHA256SUMS.txt` | data | 85c0fd8 | m1_original | none found: M1 original bytes (fallback) |
| `research/open-work/correction-relay/registration-r21/assignment.json` | data | 85c0fd8 | pre_published | github governance/decision-log.md at 048d9d4 (origin/crediting-path-p6-handover, 2026-12-12) (+59 more) |
| `research/open-work/correction-relay/registration-r21/c6c-out.txt` | data | 85c0fd8 | pre_published | github research/open-work/correction-relay/registration-r20/P6-M2-registration-r20.md at c271dd9 (origin/antigravity/withdrawn-evidence-m1-instrument, 2026-12-15) (+3 more) |
| `research/open-work/correction-relay/released-run-001/heldout-SEED.txt` | data | a7de942 | pre_published | github research/open-work/correction-relay/released-run-001/README.md at 7e378d0 (origin/antigravity/work-store-read-retry, 2026-12-18) (+1 more) |
| `research/open-work/correction-relay/released-run-001/heldout-cases.json` | data | a7de942 | pre_published | engine record /api/open-work?id=OMN-WORK-1796741280284-96c523a1 (packet text) (+7 more) |
| `research/open-work/correction-relay/released-run-001/heldout-key.json` | data | a7de942 | pre_published | engine record /api/open-work?id=OMN-WORK-1796741280284-96c523a1 (packet text) (+3 more) |
| `research/open-work/correction-relay/released-run-001/score.json` | data | a7de942 | pre_published | engine record /api/open-work?id=OMN-WORK-1796741280284-96c523a1 (packet text) (+5 more) |
| `research/open-work/crux-check/baseline-2026-11-24/baseline.json` | data | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `research/open-work/crux-check/baseline-2026-11-24/replies.jsonl` | data | 9049c7d | pre_published | github research/open-work/receipt-replay/run-2026-12-13/bundles/03-OMN-VR-1795645545055-47b947f6/bundle.json at 29c26bd (origin/rr-m3-run-2026-12-13, 2026-12-13) (+4 more) |
| `research/open-work/crux-check/baseline-2026-11-24/spend.json` | data | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `research/open-work/crux-check/elim-gated-2026-12-10/REGISTRATION.md` | worksheets | 25f90e5 | pre_published | github research/open-work/rule-rebuild-001/frozen/lock.json at ea05f98 (origin/duet/rule-rebuild-001-kit, 2026-12-16) (+2 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c0/cells.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c0/proposal.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c0/receipt.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c0/replies.jsonl` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c0/score.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c0/spend.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c1/cells.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c1/proposal.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c1/receipt.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c1/replies.jsonl` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c1/score.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c1/spend.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c2/cells.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c2/proposal.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c2/receipt.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c2/replies.jsonl` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c2/score.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c2/spend.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c3/cells.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c3/proposal.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c3/receipt.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c3/replies.jsonl` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c3/score.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/elim-gated-2026-12-10/runs/c3/spend.json` | data | 25f90e5 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/crux-check/run-2026-11-25-relay001-p1/cells.json` | data | 6f24182 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+10 more) |
| `research/open-work/crux-check/run-2026-11-25-relay001-p1/proposal.json` | data | 6f24182 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+12 more) |
| `research/open-work/crux-check/run-2026-11-25-relay001-p1/receipt.json` | data | 6f24182 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+5 more) |
| `research/open-work/crux-check/run-2026-11-25-relay001-p1/replies.jsonl` | data | 6f24182 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+8 more) |
| `research/open-work/crux-check/run-2026-11-25-relay001-p1/score.json` | data | 6f24182 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+11 more) |
| `research/open-work/crux-check/run-2026-11-25-relay001-p1/spend.json` | data | 6f24182 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+5 more) |
| `research/open-work/crux-check/run-2026-11-29-relay001-p1-r2/cells.json` | data | 680ed7f | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+10 more) |
| `research/open-work/crux-check/run-2026-11-29-relay001-p1-r2/preregistration.md` | worksheets | 680ed7f | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+8 more) |
| `research/open-work/crux-check/run-2026-11-29-relay001-p1-r2/proposal.json` | data | 680ed7f | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+12 more) |
| `research/open-work/crux-check/run-2026-11-29-relay001-p1-r2/receipt.json` | data | 680ed7f | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+5 more) |
| `research/open-work/crux-check/run-2026-11-29-relay001-p1-r2/replies.jsonl` | data | 680ed7f | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+8 more) |
| `research/open-work/crux-check/run-2026-11-29-relay001-p1-r2/score.json` | data | 680ed7f | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+11 more) |
| `research/open-work/crux-check/run-2026-11-29-relay001-p1-r2/spend.json` | data | 680ed7f | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+5 more) |
| `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/OPERATOR-NOTE.md` | worksheets | cea0579 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/cells.json` | data | cea0579 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/preregistration.md` | worksheets | cea0579 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/proposal.json` | data | cea0579 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+12 more) |
| `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/receipt.json` | data | cea0579 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/replies.jsonl` | data | cea0579 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/rerun-score/binding.json` | data | cea0579 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/rerun-score/receipt.json` | data | cea0579 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/rerun-score/score.json` | data | cea0579 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+4 more) |
| `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/score.json` | data | cea0579 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+11 more) |
| `research/open-work/crux-check/run-2026-12-09-relay001-p1-r3/spend.json` | data | cea0579 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+1 more) |
| `research/open-work/drafts/correction-two-handoffs-TERMS.md` | worksheets | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `research/open-work/drafts/handover-run1-SIGNING-TEXT-r4-filled.md` | worksheets | 55ca272 | pre_published | github .github/vibe-ci/results/55ca272b3257-20261212T171207Z.md at cbea20c (origin/vibe-ci, 2026-12-16) (+40 more) |
| `research/open-work/drafts/receipt-replay-TERMS.md` | worksheets | 9049c7d | m1_original | none found: M1 original bytes (fallback) |
| `research/open-work/drafts/relay-audit-rule-systems-TERMS.md` | worksheets | 313b899 | m1_original | none found: M1 original bytes (fallback) |
| `research/open-work/drafts/rule-rebuild-001.clarifications-2026-12-15.md` | worksheets | f5ad9ac | pre_published | github research/open-work/rule-rebuild-001/frozen/lock.json at ea05f98 (origin/duet/rule-rebuild-001-kit, 2026-12-16) (+2 more) |
| `research/open-work/freshness-001/m1-policy.json` | data | 91e1c33 | pre_published | engine record /api/open-work?id=OMN-WORK-1795552344199-f00030cc (packet text) (+61 more) |
| `research/open-work/receipt-replay/comparison-rule.json@16ff45a` | data | 16ff45a | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+42 more) |
| `research/open-work/receipt-replay/comparison-rule.json@4d45e1f` | data | 4d45e1f | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+29 more) |
| `research/open-work/receipt-replay/run-2026-12-13/bundles/01-OMN-VR-1796502000000-9856ca53/bundle.json` | data | 38acc95 | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+3 more) |
| `research/open-work/receipt-replay/run-2026-12-13/bundles/02-OMN-VR-1796593797000-2f3214b6/bundle.json` | data | 38acc95 | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+3 more) |
| `research/open-work/receipt-replay/run-2026-12-13/bundles/03-OMN-VR-1795645545055-47b947f6/bundle.json` | data | 38acc95 | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+3 more) |
| `research/open-work/receipt-replay/run-2026-12-13/bundles/04-OMN-VR-1795991602603-434dda6d/bundle.json` | data | 38acc95 | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+3 more) |
| `research/open-work/receipt-replay/run-2026-12-13/bundles/05-OMN-VR-1796818448950-7f18ee69/bundle.json` | data | 38acc95 | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+3 more) |
| `research/open-work/receipt-replay/run-2026-12-13/bundles/06-OMN-VR-1796934839617-6f3cc6dd/bundle.json` | data | 38acc95 | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+3 more) |
| `research/open-work/receipt-replay/run-2026-12-13/bundles/07-OMN-VR-1796934883682-ee3754f9/bundle.json` | data | 38acc95 | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+3 more) |
| `research/open-work/receipt-replay/run-2026-12-13/bundles/08-OMN-VR-1796934961034-c4274a6e/bundle.json` | data | 38acc95 | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+3 more) |
| `research/open-work/receipt-replay/run-2026-12-13/bundles/09-OMN-VR-1796935007698-464749ab/bundle.json` | data | 38acc95 | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+3 more) |
| `research/open-work/receipt-replay/run-2026-12-13/rows.jsonl` | data | 38acc95 | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+38 more) |
| `research/open-work/receipt-replay/run-2026-12-13/run.json` | data | 38acc95 | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+1 more) |
| `research/open-work/receipt-replay/sample-2026-12-12.jsonl` | data | 16ff45a | pre_published | engine record /api/open-work?id=OMN-WORK-1797116463362-bd01c71a (packet text) (+43 more) |
| `research/open-work/receive-001/PROTOCOL.md` | worksheets | 9f08daf | pre_published | github .github/vibe-ci/results/e5701478b26d-20261214T235229Z.md at cbea20c (origin/vibe-ci, 2026-12-16) (+2 more) |
| `research/open-work/receive-001/trial-T1/act.json` | data | e570147 | pre_published | github .github/vibe-ci/results/e5701478b26d-20261214T235229Z.md at cbea20c (origin/vibe-ci, 2026-12-16) (+1 more) |
| `research/open-work/receive-001/trial-T1/hold-1/count/table.json` | data | e570147 | pre_published | engine record /api/open-work?id=OMN-WORK-1797192734308-6fc54433 (packet text) (+24 more) |
| `research/open-work/receive-001/trial-T1/hold-1/count/table.md` | worksheets | e570147 | m1_original | none found: M1 original bytes (fallback) |
| `research/open-work/receive-001/trial-T1/roster.json` | data | e570147 | pre_published | github .github/vibe-ci/results/e5701478b26d-20261214T235229Z.md at cbea20c (origin/vibe-ci, 2026-12-16) (+2 more) |
| `research/open-work/relay-audit/selection/SELECTION-OFFICIAL-2026-12-12.json` | data | 91c44c0 | pre_published | engine record /api/open-work?id=OMN-WORK-1797066711082-cc182172 (packet text) (+29 more) |
| `research/open-work/reviews/2026-11-29-claude-fable-5.2-OMN-WE-1795645492447.md` | worksheets | 9049c7d | pre_published | engine record /api/open-work?id=OMN-WORK-1795552339180-36d5104d (packet text) (+6 more) |
| `research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/A-crux-reask-OMN-X1797538559713.md` | worksheets | 44aa7e6 | pre_published | github research/open-work/rule-rebuild-001/m2-run-2026-12-17/SHA256SUMS at 44aa7e6 (origin/rule-rebuild-001-m2-run, 2026-12-17) (+1 more) |
| `research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/A-legibility-001-OMN-X1797538570035.md` | worksheets | 44aa7e6 | pre_published | github research/open-work/rule-rebuild-001/m2-run-2026-12-17/SHA256SUMS at 44aa7e6 (origin/rule-rebuild-001-m2-run, 2026-12-17) (+1 more) |
| `research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/A-legibility-001-rerun-OMN-X1797538614977.md` | worksheets | 44aa7e6 | pre_published | github research/open-work/rule-rebuild-001/m2-run-2026-12-17/SHA256SUMS at 44aa7e6 (origin/rule-rebuild-001-m2-run, 2026-12-17) (+1 more) |
| `research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/B-crux-reask-OMN-X1797538300345.md` | worksheets | 44aa7e6 | pre_published | github research/open-work/rule-rebuild-001/m2-run-2026-12-17/SHA256SUMS at 44aa7e6 (origin/rule-rebuild-001-m2-run, 2026-12-17) (+1 more) |
| `research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/B-legibility-001-OMN-X1797538312819.md` | worksheets | 44aa7e6 | pre_published | github research/open-work/rule-rebuild-001/m2-run-2026-12-17/SHA256SUMS at 44aa7e6 (origin/rule-rebuild-001-m2-run, 2026-12-17) (+1 more) |
| `research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/B-legibility-001-rerun-OMN-X1797538323415.md` | worksheets | 44aa7e6 | pre_published | github research/open-work/rule-rebuild-001/m2-run-2026-12-17/SHA256SUMS at 44aa7e6 (origin/rule-rebuild-001-m2-run, 2026-12-17) (+1 more) |
| `research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/manifest.json` | data | 44aa7e6 | pre_published | github research/open-work/rule-rebuild-001/m2-run-2026-12-17/SHA256SUMS at 44aa7e6 (origin/rule-rebuild-001-m2-run, 2026-12-17) (+1 more) |
| `research/open-work/rule-rebuild-001/m2-run-2026-12-17/table.json` | data | 44aa7e6 | pre_published | engine record /api/open-work?id=OMN-WORK-1797365009335-ee0dc5ed (packet text) (+7 more) |
| `research/open-work/rule-rebuild-001/m3-2026-12-18/TEXT-FIX.md` | worksheets | 865518f | m1_original | none found: M1 original bytes (fallback) |
| `research/open-work/rule-rebuild-001/packets-m1/crux-reask.json` | data | ea05f98 | pre_published | github research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/A-crux-reask-OMN-X1797538559713.md at 44aa7e6 (origin/rule-rebuild-001-m2-run, 2026-12-17) (+5 more) |
| `research/open-work/rule-rebuild-001/packets-m1/legibility-001-rerun.json` | data | ea05f98 | pre_published | github research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/A-legibility-001-rerun-OMN-X1797538614977.md at 44aa7e6 (origin/rule-rebuild-001-m2-run, 2026-12-17) (+6 more) |
| `research/open-work/rule-rebuild-001/packets-m1/legibility-001.json` | data | ea05f98 | pre_published | github research/open-work/rule-rebuild-001/m2-run-2026-12-17/replies/A-legibility-001-OMN-X1797538570035.md at 44aa7e6 (origin/rule-rebuild-001-m2-run, 2026-12-17) (+6 more) |
| `research/open-work/rule-rebuild-001/values-curator-2026-12-17.json` | data | ea05f98 | m1_original | none found: M1 original bytes (fallback) |


## Curator decisions after this build (xz, relay #35, 19 Dec 2026)
- O1 (closed-problem count): **all 10 closed problems** (rule-rebuild-001 included, solved 18 Dec); the sample stands.
- Redirect hosts: **Hugging Face's own storage hosts count as Hugging Face** (`hf`): hf.co, cdn-lfs.hf.co,
  cdn-lfs.huggingface.co, cdn-lfs-us-1.hf.co, cdn-lfs-eu-1.hf.co, cas-bridge.xethub.hf.co, cas-server.xethub.hf.co; and
  archive.org counts as the Internet Archive (`ia`). Added to values.json by Claude Code; check-values exit 0.
- Vercel + GitHub stay **one group** (A7), knowing a GitHub copy can then never witness and a FAIL is likely.
