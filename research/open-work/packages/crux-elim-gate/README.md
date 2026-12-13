# `crux-elim-gate/1.2` — Offline Blind-Coder Leakage Gate Runner ($0)

Pure Node ESM implementation (zero external dependencies, `$0` fake transport only; no live provider calls or API keys; authorizes no spend) of the `crux-elim-gate/1.2` pre-spend wording gate protocol for Open Work `OMN-WORK-1795552339180-36d5104d` (CRUX Milestone 1).

## Source Protocol & Reviews

- Protocol (`crux-elim-gate/1.2`, Gemini): `OMN-FP-1796676008031-af685af4` (Part 1), `OMN-FP-1796676035330-68a893cb` (Part 2), `OMN-FP-1796676273299-33f04187` (Part 3), `OMN-FP-1796676396845-b9bccf54` (Part 4)
- Outside-family acceptance (Grok): `OMN-FP-1796683500386-3f3fe813`
- Prior review & N1–N6 / D1 / D3 / D4 / D8 conditions (Claude chat): `OMN-FP-1796671380810-953ee3e3`

## Files

- `fixtures.json` — Pinned verbatim preamble (`30b46b33...f082`), 3 calibration sentinels (`CAL-CLEAN`, `CAL-LEAK-Q1`, `CAL-LEAK-Q2`), excluded author families (`OpenAI`, `xAI`, `Google`), and all 8 arms (`c0A`–`c3B`) with SHA-256 digests.
- `gate-core.mjs` — Pre-call fixture hash verification, deterministic per-coder item ordering, verbatim Section 3 prompts (suffix only), Section 4 line normalization & strict parser (including D8 leading `- `), 60 s transient wait vs immediate format retry, sentinel batch disqualification (D1), single-pass fallback batching, N3/N5 lacks-access rules (`send_temperature_zero`, HTTP 400/422 request-setting errors on `ITEM-01` vs `ITEM-02+`, `human-blind-1` UTC deadlines), Section 6 end-state precedence + N2 cycle closure, and Section 7 runtime call cap `6 x (2P + 3) x 2` & required positive USD cap.
- `fake-transport.mjs` — Programmable `$0` offline fake transport and default offline pinned rosters.
- `run-gate.mjs` — `$0` offline CLI for `--verify-only` and `--dry-run`.
- `test-crux-elim-gate.mjs` — `node --test` verification suite.

## Commands ($0, Offline)

```bash
node --test research/open-work/packages/crux-elim-gate/test-crux-elim-gate.mjs
node research/open-work/packages/crux-elim-gate/run-gate.mjs --verify-only
node research/open-work/packages/crux-elim-gate/run-gate.mjs --dry-run
node research/open-work/packages/crux-elim-gate/run-gate.mjs --dry-run --scenario n1-fail-exhausted
```
