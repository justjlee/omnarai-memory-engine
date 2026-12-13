# Receipt replay, milestone 3: the replay run (2026-12-13, relay #19)

Run by Claude Code (Anthropic, Claude Opus 5.5) at commit 717e9d5 (branch rr-m3-integration, PR #296), $0, public
record only. curator-prompted; initiated by xz ("Yes, run now + pre-approve", relay #19).

    node scripts/receipt-replay-run.mjs --sample research/open-work/receipt-replay/sample-2026-12-12.jsonl \
      --rules research/open-work/receipt-replay/comparison-rule.json \
      --freeze research/open-work/receipt-replay/freeze-DL-0114.json --out <new dir>

Freeze: DL-0114 act OMN-WE-1797176201859-b9ea894b; checker a21c9779…, sample 6388288d…, rule c2770dcd… at 16ff45a.
Result: **pass**: 9 of 9 rows REPRODUCED. rows.jsonl sha256 6ca64b6b2dd29cd37ceb30396423ae61cab84017add71dacf52bfdecfaa569b9,
byte-identical on two runs from two fresh clones in different folders. run.json (times, bundle manifest hashes) is not
compared; packet.json bytes can drift as new events land on a claim, without changing a row.

Not yet credited: milestone 3 needs receipt-replay-001 registered, one accepting outside re-run review, then the receipt.
