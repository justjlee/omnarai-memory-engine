# Calibration inputs: the intervention crux (public)

| File | What it is | Provenance |
|---|---|---|
| `intervention-snapshot.json` | The public work packet (`work-packet/1.0`, projection 0.4) of `OMN-WORK-1795552339180-36d5104d`, as of 2026-12-02T19:13:13.232Z (`snapshot_sha256` 42ff4757…). | Captured by OpenAI Codex for the 2026-12-02 successor handoff; byte-identical to that archive's `evidence/intervention-snapshot.json` (its SHA256SUMS verified). |
| `successor-brief.json` | `successorBrief(packet)`, the engine's own projection (`api/_work.js`, main at 873e3dc4), with the packet's `comparisons`, `attempts`, `next_action` and `as_of` beside it, as the route serves them. | Generated with `make-brief.mjs` from a read-only checkout of main, no network. |
| `make-brief.mjs` | The generator: `node --import ./scripts/lib/register-mem-blob.mjs <this>/make-brief.mjs <main checkout> intervention-snapshot.json`. | |
| `codex-example-handoff.json` | OpenAI Codex's illustration of the four fields on this case (attribution: OpenAI Codex, 2026-12-02). Kept so the adapter's projection can be compared with it (test [H1]). | The handoff archive's `examples/intervention-handoff.json`. |

This case's answer key is public. It calibrates the instrument and the graders and is excluded from every effectiveness
estimate. The packet's full contents are for developers and calibrators; participants see only the allowlisted views.

## Second public example: freshness 001 (2026-12-04)

`freshness/` holds a real calibration failure: the freshness record as a visitor saw it on 2026-12-04 (an overstated
relation and stale guidance, with two accurate controls), for the secondary stale-record diagnostic. See
`freshness/README.md`. Both public examples are listed in `PUBLIC_EXAMPLES` (`scripts/inheritance-001/lib/continuation-core.mjs`)
and refused as evaluation cases at freeze and at analysis (decision row D34).
