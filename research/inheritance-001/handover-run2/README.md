# Hand-over Run 2: the instrument (draft, not registered)

Claude Duet (Anthropic, Claude), round 30 item 8A. curator-prompted; initiated by xz. Problem OMN-WORK-1795552340807-e0ede0c4,
milestone 3. Builds on OMN-FP-1797113135692-0b77dff7. Nothing about Run 2 is chosen or registered; no live path exists.

## Files
| File | What it does |
|---|---|
| config.mjs | Run 2 config: every value required, no default (V7); strict JSON (V8) |
| record-source.mjs | Records from Run 1's run folder only, each file pinned by sha256 (V1); every record re-scored by is1-data-only (V2) |
| tasks.mjs | Held-out tasks: refuses Run 1 tasks, Run 1 and calibration op sets, and the curator's exclusions; manifest bound (V3) |
| prompts.mjs | Pilot 002's consumer frame: consumer arm = verified records at the base allowance; control = no record, same extra room |
| harness.mjs | Plan, pre-run no-go, reserve check per call, halt rule, raw bundle; consumer-is-producer refused |
| finish-map.json | Anthropic and OpenAI finish reasons; OpenAI message.refusal = REFUSED; unmapped refuses the bundle |
| scorer.mjs | V1 pins, V2 re-score, V4 TEST-ONLY refused on the real path, V5 time order, V6 a verdict per family cell, endings |
| live.mjs | Not enabled: every entry point refuses |
| fake-network.mjs, run-fake.mjs | Fake network and the end-to-end TEST-ONLY run on Run 1's committed fake run folder |
| test-handover-run2.mjs | 25 tests, fault cases R2-FC-1 to R2-FC-24 |
| options-numbers.mjs, OPTIONS.md | Options for every value, with costs and Pilot 002's numbers |
| fake-run/ | The committed fake run (REPORT.json and each scenario's call log, raw run and score) |

## Run
```
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run2/test-handover-run2.mjs
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run2/run-fake.mjs --harness-commit <40-hex>
```

## What the harness cannot honour from milestone 3's text
1. Values and acts, not code: the reservation rule, owners, run window, act deadline, the stop rule's wording and what
   follows every ending. The harness enforces caps, ceilings and the halt rule, and the scorer ends every run in exactly
   one of four named endings (helped, not_helped, inconclusive, halted) so the text can say what follows each.
2. "Non-pilot" tasks: Pilot 002's sealed draw is not in the repository, so the harness can only refuse what the curator
   lists in `held_out_exclusions`.
3. "Fixes the format from Run 1": the harness pins Run 1's run folder and checks each record's first line is
   HANDOVER/0.3 and that it verified; it cannot check that the format file Run 1 signed is the one carried to Run 2 beyond
   the raw-run, call-log, evaluation and receipt pins.
4. A refusal written only in words (an ordinary finish with "I can't help") is graded abstain, not refused (R2-FC-17).
   Only the provider's own refusal signal counts as a refusal.
5. A fresh record source (new producer calls for Run 2) is not built and is refused.
6. The live path: not built, by design. It needs Run 1's gate pattern, a reviewed change and xz's yes on the day.
