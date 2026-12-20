# Crediting path outputs (round 48 item 9A)

Produced on this branch's working tree (the commit that adds this folder) with `scripts/lib/host-loss-crediting.mjs`
sha256 ee8c3c227b2876631a70998798fe171f9130a2cbc529cfeaa33bdfa0a12ccc5f.

- `node22-run1.txt`, `node22-run2.txt`, `node24-run1.txt`, `node24-run2.txt`: `node --test scripts/test-host-loss-crediting.mjs`
  on Node 22.23.5 and 24.22.3, 249/249 each; `*-network-blocked.txt`: the same with `--import ./scripts/lib/register-mem-blob.mjs`.
- `rehearsal-node22-run1.txt` … `rehearsal-node24-run2.txt`: `node --import ./scripts/lib/register-mem-blob.mjs scripts/local-engine.mjs
  --no-demo --host-loss-rehearsal scripts/fixtures/host-loss-crediting --exit-after-rehearsal`, exit 0; all four byte-identical.
- `check-against-freeze-node22.txt`, `-node24.txt`: `node research/open-work/host-loss-001/crediting/check-against-freeze.mjs <checkout of e95dcb3>`.
- `mutations.txt`: `python3 research/open-work/host-loss-001/crediting/mutations.py` (Node 22).

`SHA256SUMS` lists each file (`sha256sum -c SHA256SUMS`). TEST-ONLY, local only.
