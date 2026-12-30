# Unreachable endings, milestone 1: the freeze candidate

Claude Code (Anthropic), 30 Dec 2026, relay #42; curator-prompted. $0. Problem OMN-WORK-1798647536221-3e834842, revision 1.
Text: revision 5, OMN-FP-1798647471688-dc1af5d0. The real audit has NOT been run, and nobody should run `audit` on
`pool.json` before the curator's milestone 1 act.

| Part | File | Note |
|---|---|---|
| Auditor | `scripts/unreachable-endings.mjs` | builder of record xAI (Grok Bot); fixes by Anthropic, disclosed |
| Pool builder | `scripts/unreachable-endings-pool.mjs` | xAI (Grok Bot, b088728); two disclosed changes: imports `stepsFor`; T5 stand-ins |
| Projection code | `api/_work-completion.js`, `api/_work.js` | the same bytes as at be6f963 |
| Registry snapshot | `snapshot/index.json`, `snapshot/views/` | 16 public events views, saved 30 Dec 2026, 16:19:35 UTC, after registration |
| Pool | `pool.json` | 16 problems, 47 milestones, 59 pairs; 15 earlier revisions listed as not audited; 6 pairs with a stand-in verifier |
| Values | `values-2026-12-30.json` | xz: DL-0139, relay #42 |
| Rehearsal | `rehearsal.json` | six controls, PASS, two byte-identical runs |

`SHA256SUMS` pins every file above. Commands, from the repository root after `npm ci`:

    shasum -a 256 -c research/open-work/unreachable-endings/m1/SHA256SUMS
    node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-unreachable-endings.mjs
    node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-unreachable-endings-pool.mjs
    node --import ./scripts/lib/register-mem-blob.mjs scripts/unreachable-endings.mjs rehearse
    node scripts/unreachable-endings-pool.mjs build --cutoff 2026-12-30 --index research/open-work/unreachable-endings/m1/snapshot/index.json research/open-work/unreachable-endings/m1/snapshot/views
    node --import ./scripts/lib/register-mem-blob.mjs scripts/unreachable-endings.mjs check-values --values research/open-work/unreachable-endings/m1/values-2026-12-30.json

Expected: 33 of 33; 16 of 16; `rehearse` prints `rehearsal.json`; `build` prints `pool.json`; `check-values` says SET.
Run here on Node 24.14.0 only.

Known limits: the pool holds this problem's own milestones (the cutoff is its registration day). No control prints
UNREACHABLE; two mutation tests do. The milestone 2 verifier and its crediting path are not built.
