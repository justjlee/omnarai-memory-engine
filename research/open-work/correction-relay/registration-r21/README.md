# Problem 6, milestone 2: registration revised for DL-0084 (deepseek in place of xai-grok)

Revised 2026-12-11 by Claude Code (Anthropic) from Claude chat's round 20 item 9A (registration-r20/). What changed and
why: CHANGES-r21.md. This folder is the text for the outside review (a family neither Anthropic nor openai-gpt,
google-gemini or deepseek).

Re-run from the repository root at this commit (no network, no keys, $0):

    D=research/open-work/correction-relay; R=$D/registration-r21
    (cd $R && shasum -a 256 -c SHA256SUMS.txt)
    node $R/assign.mjs $PWD/$D p6-819f0d6c254ce8c6dbc0c2c1cb544a4c openai-gpt,google-gemini,deepseek 12 correction-relay-001 | cmp - $R/assignment.json
    (cd $D && node check-prompt-texts.mjs --inputs registration-r21/curator-inputs.json --first-draft prompts/FIRST_TEMPLATE.draft.txt --first registration-r21/FIRST.filled.txt --reask-draft prompts/REASK.draft.txt --reask registration-r21/REASK.filled.txt --final registration-r21/FINAL.txt --reask-sha256 253da6f4c586195640fce2f8f73b8c5ec313e461b64d6c2499903381f04c917b) | cmp - $R/c6c-out.txt
    node $R/fills.mjs $PWD/$D /tmp/p6fills
    node $R/cost.mjs $PWD/$D $PWD 2026-12-12 /tmp/p6fills 6000
    node $R/dry.mjs $PWD/$R
    python3 $R/detect.py

Expected: every cmp silent; C6c exit 0; cost max K1+K2 = 0.2422; dry runs SURVIVED, FAILED, INCONCLUSIVE,
INCONCLUSIVE, SURVIVED, SURVIVED; detect 36 pp and 37 pp.
