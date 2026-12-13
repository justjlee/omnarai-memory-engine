# TEST-ONLY replay run folder (round 31 item 8A rehearsal)

Hand-written, never study evidence. `run/` is a replay run folder in THE RUN FILES FORMAT of round 31:

- `run/rows.jsonl`: the receipt checker's three demonstration rows, byte for byte as `scripts/receipt-replay-check.mjs`
  at 8e3387b printed them (sha256 a21c9779…, the same file the curator froze at 4d45e1f) for its TEST-ONLY bundles
  `complete`, `missing-input` and `altered-value`, run with
  `--rules scripts/fixtures/receipt-replay/comparison-rule.TEST-ONLY.json --test-only`: REPRODUCED, CANNOT REPRODUCE,
  MISMATCH. All three name the same synthetic receipt OMN-VR-1790000000000-cccccccc.
- `run/run.json`: receipt-replay-run/1 for those rows (bundle manifest sha256 are the three bundle.json files at 8e3387b).
- `sample.TEST-ONLY.jsonl`: a three-line TEST-ONLY sample naming that receipt three times, in the rows' order.
- `comparison-rule.TEST-ONLY.json`: the checker's TEST-ONLY rule at 8e3387b, byte for byte (sha256 3859cc70…).
- `freeze.TEST-ONLY.json`: a TEST-ONLY stand-in for the curator's milestone-2 act (fake act id and time).

The expected answer is `fail` (one MISMATCH, one CANNOT REPRODUCE). Nothing here is the frozen sample, rule or act.
