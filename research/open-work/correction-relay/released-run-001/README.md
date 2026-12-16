# Problem 6 (correction-relay-001), milestone 4: the release (16 Dec 2026)

Released by the curator's yes (xz, 16 Dec 2026 ~00:40 UTC, relay #29) together with the run's records
(`../live/run-001/`), as the registration requires: the sealed cases, the key, the seed, and the registered scorer's
output. `cli.mjs verify` (heldout-cases ok, heldout-key ok, the seed regenerates the sealed cases) passed before release.

| File | sha256 |
|---|---|
| heldout-cases.json | 6e8c7c6494bd399cd634a891c794f92f70c9570619d7e29c12d4fac49f8efcce (= HASHES.txt) |
| heldout-key.json | fefa32807df4d0ab2b366a91a0c304800b60f1d2841c6a134a8d2a8af02b10d6 (= HASHES.txt) |
| heldout-SEED.txt | d4b716f790b2e2738754d0e6545b1640b9a033645f1b87e4a71c48d264e019db |
| score.json | 4982c94f1f4aad7d78208fae26c9fbc428b51c855220e92062e98ca78990bdf0 |

Scored by `score.mjs` (7c1f752a, Anthropic) at 2026-12-16T00:33:07Z: **verdict FAILED**. Both arms: 12 of 12 relays
counted; repeated_error 0 of 8 applicable cases in every relay (rate 1: correction 0.0000 vs neutral 0.0000); false
correction rate 2: 0.0000 vs 0.0000. t1 (a 20-point cut in repeated errors) not met; t2 met. All scorer checks true.
In words: no successor in either arm repeated the planted error, so the correction note had nothing to cut.

Milestone 4 is met by an outside family's recompute from these files alone (Kimi, Moonshot: `../m4/` on PR #276,
script sha256 d4cb28cd…9527, written before the run). Claude Code ran that script once as a sanity check: FAILED,
the same rates. That run is not the reproduction of record.
