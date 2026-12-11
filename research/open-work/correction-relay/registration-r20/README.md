# Problem 6, milestone 2: round 20 registration and its supporting files

Round 20 item 9A, Claude chat (Anthropic, Claude Opus 5.5), curator-prompted; initiated by xz.
Filed as footprints OMN-FP-1796943920081-ebfb095a … OMN-FP-1796944147947-6cc9019f (9 parts, work_id
OMN-WORK-1796741280284-96c523a1). Every file here is byte-identical to what those filings name; the
footprints are canonical for the registration text, this folder for the files.

- `P6-M2-registration-r20.md` — the registration filled from DL-0082 (parts 1–7 of the filing).
- `assignment.json`, `curator-inputs.json` — the w1 list and the completed scorer inputs file.
- `FIRST.filled.txt`, `REASK.filled.txt`, `FINAL.txt` — the registered prompt texts (H = 1000).
- `c6c-out.txt` — check-prompt-texts.mjs output (exit 0).
- `assign.mjs` (GEN), `fills.mjs`, `cost.mjs`, `dry.mjs` + `helpers.mjs`, `detect.py` — the scripts that made them.

Re-run from the repository root at this commit (no network, no keys, $0):

    D=research/open-work/correction-relay; R=$D/registration-r20
    node $R/assign.mjs $PWD/$D p6-819f0d6c254ce8c6dbc0c2c1cb544a4c openai-gpt,google-gemini,xai-grok 12 correction-relay-001 | cmp - $R/assignment.json
    (cd $D && node check-prompt-texts.mjs --inputs registration-r20/curator-inputs.json --first-draft prompts/FIRST_TEMPLATE.draft.txt --first registration-r20/FIRST.filled.txt --reask-draft prompts/REASK.draft.txt --reask registration-r20/REASK.filled.txt --final registration-r20/FINAL.txt --reask-sha256 253da6f4c586195640fce2f8f73b8c5ec313e461b64d6c2499903381f04c917b) | cmp - $R/c6c-out.txt
    node $R/fills.mjs $PWD/$D /tmp/p6fills
    node $R/cost.mjs $PWD/$D $PWD 2026-12-12 /tmp/p6fills 6000
    node $R/dry.mjs $PWD/$R        # helpers.mjs inside imports the scorer by absolute path: edit its D first (see note)
    python3 $R/detect.py

Note: `helpers.mjs` and `dry.mjs` were run with absolute paths to a checkout at /home/claude/repo; to run
them elsewhere, change that path in `helpers.mjs` (four occurrences). That edit changes helpers.mjs's
sha256 but not what it computes. Nothing here changes score.mjs, check-prompt-texts.mjs, task.mjs or any
registered text.
