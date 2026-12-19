# Crediting path test output (round 43 item 8A)

Output of the runs on the round 43 working tree, aligned to the instrument at #323 commit 47591e79ef02c58f715e9be3af8e6690d01b9f93 (`scripts/lsr-001.mjs` sha256 6e46422efdb3994cca09f29189fdeb71f5dfefa9bae668766b27099c2da99ea8). Code hash: `scripts/lib/lsr-crediting.mjs` sha256 71636f539a74c24dcd4055492ad388785855ebed2b7948a81f105e600bc15690, the same file as in the commit that adds this folder.

- `node22-run1.txt`, `node22-run2.txt`: `node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-lsr-receipt.mjs` on Node 22.23.5, 25/25 each.
- `node24-run1.txt`, `node24-run2.txt`: the same on Node 24.24.0, 25/25 each.
- `rehearsal-node22-run1.txt`, `rehearsal-node22-run2.txt`, `rehearsal-node24-run1.txt`, `rehearsal-node24-run2.txt`: `node --import ./scripts/lib/register-mem-blob.mjs scripts/local-engine.mjs --no-demo --live-state-rehearsal scripts/fixtures/lsr-crediting --exit-after-rehearsal`, exit 0 on each; the four differ only in ids and times. TEST-ONLY, local only.

The round 42 output in the folder above is kept as it was.

`SHA256SUMS` lists each file's sha256 (`sha256sum -c SHA256SUMS`).
