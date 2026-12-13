# Problem 6, milestone 2: what changed from round 20 (registration-r20, 5583bcae…71ed) to this revision

Revised 2026-12-11 by Claude Code (Anthropic) for DL-0084 (xz, in chat: "Yes, swap to DeepSeek"). Claude chat's
round-20 filing (OMN-FP-1796943920081-ebfb095a … -6cc9019f) and registration-r20/ are left as they were; this folder
is the text to review. Anthropic-built either way: review by a family neither Anthropic nor in F (D3).

| Where | Round 20 | Now | Why |
|---|---|---|---|
| Header, C1, D3 | F = openai-gpt, google-gemini, xai-grok | F = openai-gpt, google-gemini, deepseek | DL-0084 |
| B7 | none | records DL-0084 and its reason | xAI documents no bound on grok-4.7 reasoning tokens (re-read 2026-12-11) |
| C1 reviewers | moonshot-kimi, meta-llama, zai-glm, deepseek, mistral-ai | xai-grok, moonshot-kimi, meta-llama, zai-glm, mistral-ai | deepseek is now on the panel |
| C2 Gemini | thinkingConfig.thinkingLevel "LOW" (generateContent field) | Interactions API, generation_config.thinking_level "low" | the caller uses the Interactions API, the one whose docs say the cap includes thought tokens |
| C2 third model | grok-4.7, reasoning_effort low | deepseek-v4-pro, thinking disabled | DL-0084 |
| C2 gap | grok joint-bound gap | token bound per family; caller gaps G1 (GPT "low" not in caps table), G2 (no Gemini second turn for REASK), G3 (no runner yet) | found 2026-12-11; code, not text |
| C4 | grok rows; cost.mjs 119e734a… | deepseek rows; cost.mjs e3bf9919… | max K1+K2 still 0.2422 (gemini>gpt), so T_TOK 6000, B_USD $0.49, C_USD $15, N_ARM 12 and the $11.76 worst case are unchanged |
| C5 | families openai-gpt,google-gemini,xai-grok; list ec695a05… | openai-gpt,google-gemini,deepseek; list a84c305b… | same seed and GEN; deepseek takes grok's places (same shuffle), 2 per order per arm |
| D1 inputs file | cb5e9e7f…; assignment_sha256 ec695a05…; set_at 2026-12-10T22:59:24Z | 0f315689…; a84c305b…; set_at as in the file | new list; set_at moved after DL-0084 |
| helpers.mjs | absolute /home/claude/repo paths | paths relative to this folder | runs from any checkout; computes the same |

Unchanged and re-checked: FIRST, REASK, FINAL (a99b43a2…, 253da6f4…, 4df65512…); C6c output byte-identical
(0fe57d40…afe7, exit 0); checkInputs and checkAssignment accept; dry runs D1–D6 give SURVIVED, FAILED, INCONCLUSIVE,
INCONCLUSIVE, SURVIVED, SURVIVED; detect.py 36 pp / 37 pp; score.mjs 7c1f752a…, check-prompt-texts.mjs 1a7d23b7….
Still open (the curator's): F1, milestone 3's date and its never-starts ending; F5, run order wording.
