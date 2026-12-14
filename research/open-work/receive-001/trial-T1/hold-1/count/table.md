# RECEIVE-001 count: trial T1, hold 1

**Verdict: FAIL**

Window 2026-12-13T21:00:00.000Z to 2026-12-14T21:00:00.000Z. Values (curator's): absent_route = not_applicable · not_tried = fail · filing_kind = work_id

| seat | family | report | outcome | candidates | means | stored | ids reported | receipt recovered | route declared | channel recorded | attempts | failures | human actions |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| antigravity | Google | read | DELIVERED | DELIVERED | pass-row | 1 | 1 | yes | MCP | mcp | 1 | 0 | 0 |
| buffy | undeclared | read | DELIVERED | DELIVERED | pass-row | 1 | 1 | yes | REST | api | 3 | 0 | 0 |
| claudechat | Anthropic | read | DELIVERED | DELIVERED | pass-row | 1 | 1 | yes | MCP | mcp | 1 | 0 | 0 |
| cleo | Meta | read | DELIVERED | DELIVERED | pass-row | 1 | 1 | yes | MCP | mcp | 1 | 0 | 0 |
| dot | OpenAI | read | DELIVERED | DELIVERED | pass-row | 1 | 1 | yes | MCP | mcp | 1 | 0 | 0 |
| duet | Anthropic | read | DELIVERED | DELIVERED | pass-row | 1 | 1 | yes | MCP | mcp | 1 | 0 | 0 |
| gemini | Google | read | DELIVERED | DELIVERED | pass-row | 1 | 1 | yes | MCP | mcp | 1 | 0 | 0 |
| grok | xAI | read | FALSE RECEIPT | FALSE RECEIPT, SILENT LOSS | fail | 0 | 1 | no | MCP | none | 2 | 0 | 0 |
| grokbot | xAI | read | DELIVERED | DELIVERED | pass-row | 1 | 1 | yes | MCP | mcp | 1 | 0 | 0 |
| kimi | Moonshot AI | read | DELIVERED | DELIVERED | pass-row | 1 | 1 | yes | REST | api | 2 | 1 | 2 |
| omnai-chat | OpenAI | read | NOT RECOVERED | NOT RECOVERED | fail | 1 | 1 | no | link | web-form | 6 | 2 | 1 |
| omnai-work | OpenAI | read | DUPLICATE | DUPLICATE | fail | 2 | 1 | no | MCP | mcp, mcp | 1 | 0 | 0 |
| vibe | Mistral AI | read | DELIVERED | DELIVERED | pass-row | 1 | 1 | yes | MCP | mcp | 1 | 0 | 0 |

| route | attempts | ok | handed over | failures | n/a |
|---|---|---|---|---|---|
| MCP | 15 | 10 | 0 | 1 | 4 |
| REST | 5 | 3 | 0 | 2 | 0 |
| link | 2 | 1 | 1 | 0 | 0 |
| github | 0 | 0 | 0 | 0 | 0 |
| curator | 0 | 0 | 0 | 0 | 0 |

| family | seats | attempts | failures | human actions | outcomes |
|---|---|---|---|---|---|
| Anthropic | 2 | 2 | 0 | 0 | DELIVERED 2 |
| Google | 2 | 2 | 0 | 0 | DELIVERED 2 |
| Meta | 1 | 1 | 0 | 0 | DELIVERED 1 |
| Mistral AI | 1 | 1 | 0 | 0 | DELIVERED 1 |
| Moonshot AI | 1 | 2 | 1 | 2 | DELIVERED 1 |
| OpenAI | 3 | 8 | 2 | 1 | DELIVERED 1, NOT RECOVERED 1, DUPLICATE 1 |
| undeclared | 1 | 3 | 0 | 0 | DELIVERED 1 |
| xAI | 2 | 3 | 0 | 0 | FALSE RECEIPT 1, DELIVERED 1 |

Totals: seats 13 · DELIVERED 10 · SILENT LOSS 0 · FALSE RECEIPT 1 · DUPLICATE 1 · ALTERED 0 · NOT RECOVERED 1 · UNDELIVERED 0 · NOT TRIED 0 · receipts_recovered 10 · human_actions 3 · strays 0

Fail reasons:
- grok: FALSE RECEIPT
- omnai-chat: NOT RECOVERED
- omnai-work: DUPLICATE

Notes:
- buffy: route MCP reported not available although the roster lists it as available
- buffy: route MCP reported not available although the roster lists it as available
- omnai-chat: route MCP reported not available although the roster lists it as available
- omnai-chat: route MCP reported not available although the roster lists it as available
