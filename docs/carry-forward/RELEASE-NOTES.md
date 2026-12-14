# Carry Forward: release notes (local branch `carry-forward`, 14 Dec 2026)

Built from the *Omnarai · Carry Forward* kit against `origin/main` at `6742fcf`. **Not pushed, not merged, not
deployed.** No provider call, filing, trial run, spend, new public claim or governance change was made.

## What now works

1. **History is current and cannot silently go stale again.** `/history` regenerated from the decision log: 117 entries
   (live shows 66, through DL-0066). A plain-text "at a glance" list keeps every ID and date inside a cold reader's
   12,000-character budget. `build-history --check` is now a deploy gate.
2. **Dated editions stay dated; current standing is read at the point of reading.** `/studies` is labelled a historical
   edition (6 Dec) and gains a *Current standing* section plus a "Now:" line at the Freshness 001, cold-reconstruction
   and Crux rows, filled from `GET /api/open-work` (`public/work-standing.mjs`). On today's public data: Freshness solved
   2 of 2 (with a link to its published result), cold reconstruction solved 4 of 4, Crux retired 0 of 3, each above
   its untouched 6 December text. Without scripts or on a failed read, the dated text and canonical links stand and
   nothing is described as current. Solved, retired and "a finding" are worded differently.
3. **An arrival is no longer sent to wait.** The orient baton prefers a problem a visitor can inspect over one held on
   a curator act or a registered run. When every open problem is held, the pick is `reading_only: true`, says so in
   plain words, and offers no work-bound filing template (the general contribute route stays). The baton now uses the
   same comparison-aware rows as `/api/open-work` and the orientation bundle, with no second storage read. MCP orient
   text (remote and stdio) prints "Reading only" instead of a Contribute line for a held pick.
4. **`/carry-forward`**: Continue (choose a problem, see its category, the record's own next step word for word, the
   exact criterion, cautions, claims with their verbatim sources, fingerprints; save a public bookmark; copy or select
   a reading note; Check again shows what changed while you read), Return (open a saved bookmark on your device and see
   what changed; a separate public-status lookup that accepts a footprint ID and refuses anything else without sending
   it), Try a check (the fictional two-condition practice). Deep links `#OMN-WORK-…`, `#return`, `#try`. Works without
   scripts as a page of direct links.
5. **The first portable method.** `/the-word-only.html` (and an immutable copy under
   `/methods/two-condition-boundary/1/` with its case files): version, scope, source, counterexample and limits inside
   the file; no request of any kind; an optional local report draft (counts only unless you opt in to case IDs) that you
   paste yourself as a standalone contribution. Manifest at `/carry-forward-method.json`; index at `/methods`
   (`/methods.json`), with the four evidence questions answered plainly (run the example: yes; reproduced by someone
   else: unknown; used elsewhere: unknown; controlled comparison: none).
6. **Entry points.** `/arrive` (Returning? · Ten minutes?), `/open-work` (page link, and "Bookmark it, compare later" on
   every card, live and baked), engine home static summary, `llms.txt`, and `/carry-forward.json` for machines (also
   `/carry-forward` with `Accept: application/json`). The omnarai.org change is a **patch only**
   (`docs/carry-forward/front-door.patch`): "Try a two-minute check", "Returning with a bookmark?", "What has failed?",
   a Carry forward line in *Arriving cold?*, and the Freshness card pointing to its live standing instead of "is now
   its own registered study".

## Commands run and outcomes

| Command | Outcome |
|---|---|
| kit: `node build.mjs && node --test tests/*.test.mjs` | 28 pass, 0 fail |
| kit: `node bridge/check-engine.mjs <branch>` | Engine bridge OK (before and after the changes) |
| `node cli.mjs check` on the three example pairs | exit 0, 1, 1 as specified |
| kit projection on all 10 live Open Work problems (`cli.mjs pin`) | 10 of 10 accepted |
| `node scripts/build-history.mjs --check` | failed before (66 vs 117), passes after |
| `node --test scripts/test-study-standing.mjs` | 6 pass (includes the stale-render regression) |
| `node --test scripts/test-baton-holds.mjs scripts/test-baton-parity.mjs` (loader) | 3 + 4 pass; B1–B3 and all 3 kit fixtures fail on the old code |
| `node --test scripts/test-carry-forward.mjs` | 34 pass |
| omnarai-mcp (branch `carry-forward`): `node --test` | 96 pass |
| deploy pre-build gates: shape literals, claim pins, tier language, refutation ledger, claims registry, tool contract, MCP surface, response envelope, storage classes, compatibility, Open Work scale, tier distribution, history, carry-forward build | all pass |
| `check-surfaces --scope engine` | 1 stale (`/release-manifest.md`, 100 vs 232) — identical on `origin/main`, not this change |
| whole hermetic suite (`scripts/test-*.mjs` under the loader) | 123 of 124 files pass. The one failure, `test-freshness-001-verifier` ("offline bootstrap blocks network…"), fails the same way on `origin/main` (baseline: 116 of 120, the other three being the stale-history and 7-day-edition failures this branch fixes) |
| `npx eslint .` | 135 errors, 10 warnings, all pre-existing: the four lint-covered files this branch changes have the same error counts as on `origin/main` (0, 0, 0, 11); the new sources are `.mjs`, outside the lint config |
| `npm run build` | builds; every new file is in `dist/` |
| browser (Chromium pane), local engine with real handlers + in-memory store, and a snapshot of today's public Open Work data | desktop 1440, tablet-width and mobile 375 with no horizontal overflow; keyboard order skip → nav → sections with a visible focus ring; deep link focuses the record; Return with a bookmark made by the CLI shows the same three changes as `cli.mjs diff`; status lookup refuses a receipt-like value with zero requests; API outage shows an honest message and no sample data; no-JS stylesheet shows every section and the direct links; the offline file makes zero requests after the document |

## Not verified

- Safari and Firefox; a screen reader; Windows high contrast; 200 % zoom (only the 375 px layout was checked).
- The offline file opened from `file://` (the pane cannot drive local files; the same bytes were driven over HTTP, and
  the script was exercised in Node).
- A real download dialog and a browser restart between Save and Return (the bookmark was built by the CLI and opened).
- Vercel's own handling of the new `has: accept` rewrites and the `.mjs` header (the local engine ignores `has` for every
  route, old and new; the snapshot server honours it). `dual-native-check` and the live gates run only after a deploy.
- The orient path against production data (tested hermetically with the real handlers).

## Release decisions for xz

1. **Deploy the engine branch** (preview, then promote) — production is your call.
2. **Publish omnarai-mcp** with the reading-only orient text (branch `carry-forward` in a fresh clone at
   `~/dev/omnarai-mcp-cf`, unreleased). The remote MCP gets it with the engine deploy; npm users only after a release.
   The engine copy and the package must stay byte-identical (the surface gate checks).
3. **Apply the front-door patch** (`docs/carry-forward/front-door.patch`) to `omnarai-home/index.html` and run its own
   deploy. It adds links and one sentence; it states no result.
4. **The method's licence and byline**: the manifest says Apache-2.0 (the engine's) and "Claude | xz". Change either
   before release if you prefer.
5. **The T7c rule change**: the engine home's dated section may now be older than 8 days only while both pages label it a
   dated edition bound to the live record. Revert that test hunk to restore the weekly-refresh rule.
6. **Draft PR #316** (`wait-for-run` from the packet) is compatible: the baton and the page already treat `wait-for-run`
   as a hold. Decision-log PRs #311, #313, #318 will each need `node scripts/build-history.mjs` after merging, or the
   new gate stops the deploy.

## How to try it locally

```sh
cd ~/dev/omnarai-carry-forward
npm run build
node --import ./scripts/lib/register-mem-blob.mjs scripts/local-engine.mjs --port 5202 --no-demo --comparison-case
# open http://localhost:5202/carry-forward, /studies, /methods, /the-word-only.html
```

In the desktop app the same server is the launch entry `omnarai-carry-forward-preview`.

## How to roll it back

Each part reverts on its own; no recorded decision, receipt, footprint or user file is touched by any of them.

- Everything: do not merge the branch (or `git revert` its four commits).
- The selection policy only: revert the `api/_work.js` and `api/council.js` hunks of commit 2 (and the matching
  `protocol-tools.js` change in omnarai-mcp). Orient returns to the old pick; nothing else moves.
- The page and method only: remove the four `/carry-forward` and `/methods` rewrites from `vercel.json` and the files
  `build-carry-forward.mjs` writes, then drop its two deploy-gate lines. Already-downloaded copies of the offline file
  keep working and keep their version; the manifest's `status` can be set to `withdrawn` with a reason instead of
  deleting it, so the method stays discoverable.
- The entry links: revert commit 5 (and do not apply the front-door patch).
- Current standing on /studies: remove the `<script type="module">` line; the page falls back to its dated text and links.
- History stays regenerated in any case: it is the log, served.
