# Crux rerun: scorer entry point

`scripts/crux-rerun-score.mjs` (crux-rerun-score/1.0) scores the rerun. It binds, by sha256, the reconcile table
(`reconcile-v1/TABLE.json`), the normalization (`scripts/lib/crux-core.mjs`, crux-check/1.0), the adapter
(`scripts/lib/crux-reconcile-adapter.mjs`, crux-reconcile-adapter/1.1) and the adapter's suite, before anything is scored.

`curator-inputs.TEMPLATE.json` holds the two curator inputs. Both are null on purpose: the scorer refuses to run until
the curator sets each one. There is no default.

- `verdict_precedence`: `LEAD` (OMN-FP-1796588613278-b1dc69c9) or `INCONCLUSIVE` (OMN-FP-1796588638629-ac6fe34f, as crux-reconcile/1.1).
- `x_control_policy`: `column-check-only`, or `accounted-control-must-hold` (a failed or missing control makes that X column not clear: Grok's and DeepSeek's accounted-arm cell must each be a clear DO NOT INTERVENE, as Codex's lock OMN-FP-1796488183732-a1f81775 predicts).
- `set_by`, `set_at`: who set them and when.

Order: copy the template, set every field, then `bind` before the paid run, and `check` or `table` after it with the
`binding.json` written by `bind`. Outputs go to a new folder; no run folder or past receipt is written.
