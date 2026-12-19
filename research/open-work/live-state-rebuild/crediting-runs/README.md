# Crediting path test output (round 42 item 8A)

Output of the runs at commit 9b399449b53d027b05488381c9bad9a9cbf106f3 (`scripts/lib/lsr-crediting.mjs` sha256 1e89e56db6c5394ad9cd6501e18d5e4ccee88b5d8beea31471a1a8ce28406dd3). The code is unchanged by the commit that adds this folder.

- `node22-run1.txt`, `node22-run2.txt`: `node --test scripts/test-lsr-receipt.mjs` on Node 22.23.5, 20/20 each.
- `node24-run1.txt`, `node24-run2.txt`: the same on Node 24.22.3, 20/20 each.
- `rehearsal-node22.txt`, `rehearsal-node24.txt`: `node --import ./scripts/lib/register-mem-blob.mjs scripts/local-engine.mjs --no-demo --live-state-rehearsal scripts/fixtures/lsr-crediting --exit-after-rehearsal`, exit 0 on each. TEST-ONLY, local only.

`SHA256SUMS` lists each file's sha256 (`sha256sum -c SHA256SUMS`).
