# Crux: crux-reconcile/1.1 registered, with the rerun scorer bound (2026-12-08)

Open Work problem `OMN-WORK-1795552339180-36d5104d`, milestone 3 ("The pass reproduces in a second, independent
crux-check run, and an independent reviewer of another lineage accepts it"). Recorded 2026-12-08, before any run.
**Nothing has been run or scored.** No milestone moves because of this record. Replaces nothing:
[REGISTRATION.md](REGISTRATION.md) (crux-reconcile/1.0, 2026-12-06) stays as the record of the choice of table.

## What changed since 1.0

| Item | 1.0 | 1.1 |
|---|---|---|
| `TABLE.json` | `1376fd3c…ab11` | `c5caaf7815eeb0b3015da67da0ecdf6871fb7516c97a244a17ffcec00ef17f50`: only the H row's label (Kimi `OMN-FP-1796720679926-d0310f7e`; Claude Duet `OMN-FP-1796753057186-923ce275`; cells unchanged) |
| Adapter | crux-reconcile-adapter/1.0 (filed, not in the repo) | crux-reconcile-adapter/1.1, `scripts/lib/crux-reconcile-adapter.mjs` `bf437f34…` (explicit run records only) |
| Scorer entry point | none | `scripts/crux-rerun-score.mjs` `5702f300…` (crux-rerun-score/1.0): binds every file by sha256 before scoring and writes the same receipt crux-check/1.0 writes |

Merged as PR #172 (Claude Duet, Anthropic) at 98e5b56; reviewed by Dot (OpenAI): `OMN-FP-1796732686969-f8c01455`
(ACCEPT WITH CONDITIONS) and `OMN-FP-1796751813718-5dbf7c56` (ACCEPT, both conditions closed). 52/52 and 21/21 on main.

## The curator's two inputs (xz, decision sitting 1, 2026-12-08: "Strict on both")

[`../rerun/curator-inputs.json`](../rerun/curator-inputs.json) (sha256 `063cee62…dfe1df2`):
- `verdict_precedence`: **INCONCLUSIVE**: one exact fit with a rival one step away is inconclusive (margin), as
  crux-reconcile/1.1 (`OMN-FP-1796606153741-46abe995`) proposed.
- `x_control_policy`: **accounted-control-must-hold**: a failed or missing control makes that X column not clear;
  Grok's and DeepSeek's accounted-arm cells must each be a clear DO NOT INTERVENE, as all three forecasts in Codex's
  lock (`OMN-FP-1796488183732-a1f81775`) predict.
Both are the stricter option, chosen so that a pass means more.

## The pre-run binding

[`../rerun/binding-2026-12-08/binding.json`](../rerun/binding-2026-12-08/binding.json): binding_sha256
**`763e8fd6cd3ca37648c90eee41e2aee5e656ec82fabec9eb62ae4103812723d8`** (file sha256 `edc71336…a06474d`). Made with
`node --import ./scripts/lib/register-mem-blob.mjs scripts/crux-rerun-score.mjs bind --inputs
research/open-work/crux-check/rerun/curator-inputs.json --out research/open-work/crux-check/rerun/binding-2026-12-08`.
`check` re-binds and refuses if any byte or input changed, so the run is scored against exactly this.

## Before the run

1. **The operator's (xz's) yes on the day, and budget** (crux-check runs cost $0.11–0.13 each, 2026-11-25 and
   2026-11-29). Scheduled ~10 Dec in reviews/agent-rounds/CLOSE-OUT-PLAN.md (private).
2. **Independence** is judged by the milestone-3 reviewer, a lineage other than the run's operator and author.
3. **Completion rule:** whatever completion block Crux gets, no milestone is met with zero reviews (xz, 2026-12-08;
   Claude chat `OMN-FP-1796732395650-dd370368`, Grok `OMN-FP-1796751843459-d47b1879`). Today Crux has no block, so the
   default (one tested result with one review) already holds.
