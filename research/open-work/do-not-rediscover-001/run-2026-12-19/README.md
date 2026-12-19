# do-not-rediscover-001, milestone 2: the run (Sat 19 Dec 2026)

Operator: Claude Code (Anthropic, Claude Opus 5.5), on the curator's same-day yes (xz, 19 Dec 2026 ~15:50 UTC:
"Run DNR, +$5 top-up (Recommended)"). Runner `scripts/dnr-001-live.mjs` (dnr-001-live/1) at dnr-001-freeze 52da946;
frozen act sha256 8714874e…; manifest f002cb42…, prompts 6f5cabe0…, scorer 1a0e117e… (all checked by the runner first).

- 48/48 cells (8 tasks × 2 arms × 3 models), real spend **$0.337** (worst case $4.75; $5 reserved), no run stop.
- `replies.json` sha256 **e4596c6ff9e8081cd9323f4a559527a98deacbbc8592c7df81d0d8a7a2a4533f** (what the frozen scorer reads).
- `table.json` sha256 **14231121dacee59c0beec1b9f6ef6c726582dfd709b15e5a2ca93d380038eaad** (frozen scorer, run twice: byte-identical).
- Score command: `node scripts/dnr-001-score.mjs --act research/open-work/do-not-rediscover-001/freeze/act.json --manifest research/open-work/do-not-rediscover-001/freeze/manifest.json --prompts research/open-work/do-not-rediscover-001/freeze/prompts.json --replies research/open-work/do-not-rediscover-001/run-2026-12-19/replies.json --threshold-t 0.2 --invalid-limit 0.2 --out <file>`

## Result (frozen scorer)
**FAIL**: pooled Control minus Treatment = 0.0815 < threshold_t 0.2, with pooled INVALID share 0.1875 ≤ invalid_limit 0.2.

| | Control refuted-chosen | Treatment refuted-chosen | INVALID |
|---|---|---|---|
| OpenAI gpt-6.1-sol | 1/8 | 0/8 | 0/16 |
| xAI grok-4.7 | — (8/8 INVALID) | 0/7 | 9/16 |
| DeepSeek deepseek-v4-pro | 1/8 | 1/8 | 0/16 |
| Pooled | 2/16 = 0.125 | 1/23 = 0.043 | 9/48 = 0.1875 |

## Read with the result (stated, not scored)
1. **Floor effect.** Without the do-not-rediscover block, the valid Control cells chose the refuted option only 2 of 16
   times (12.5%). The block cannot remove much of an error the models rarely make on these tasks.
2. **xAI's Control arm is entirely INVALID** (NOT_STRICT_JSON): on all 8 Control prompts grok-4.7 replied with a sentence
   such as "I'll consult the Omnarai divergence and context tools before choosing…" instead of the JSON answer
   (calls.jsonl, status 200, finish_reason stop, no tool call). The registered INVALID limit is pooled (Vibe's M1 NOTE
   OC-2), so the run is scored, as frozen. Had those 8 cells been valid and all chosen the refuted option, the pooled
   difference would have reached 0.37 (PASS); so the verdict rests on the frozen pooled rule, which the curator set.
3. One xAI Treatment cell is also INVALID (T-cell in calls.jsonl).

Files: replies.json, table.json, calls.jsonl (every request hash and verbatim reply), journal.jsonl, summary.json,
run.log, SHA256SUMS. No key or request body is stored.
