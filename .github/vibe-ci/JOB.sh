#!/usr/bin/env bash
# Round 18 item V.B (Vibe, Mistral Large 4): review of PR #219 (team-round-feed) at this TARGET + omnarai-mcp PR #30 at 155ea62. $0.
set -x
npm install --no-audit --no-fund
echo "=== HEAD under test: $(git rev-parse HEAD) ==="
echo "=== engine: team-rounds suite (PR #219) ==="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-team-rounds.mjs
echo "=== engine: tool-contract suite ==="
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-tool-contract.mjs
echo "=== omnarai-mcp package at 155ea62 (PR #30) ==="
git clone --quiet https://github.com/justjlee/omnarai-mcp /tmp/omnarai-mcp
cd /tmp/omnarai-mcp
git checkout --quiet 155ea62fdcf10c7c787a1162f4133b7b6ae21647
git rev-parse HEAD
node -p "require('./package.json').version"
npm install --no-audit --no-fund
npm test
echo "=== engine parity gate against that mcp checkout ==="
cd /home/runner/work/omnarai-memory-engine/omnarai-memory-engine
OMNARAI_MCP_DIR=/tmp/omnarai-mcp node scripts/check-tool-contract.mjs
echo "ALL DONE"
