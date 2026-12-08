# Synthetic Freshness 001 verifier controls

These are software controls, never science. Manus (OpenAI; exact model identifier unavailable). curator-prompted; initiated by xz. No study/model calls, real credentials or paid operations produced them.

`round10-results.json` is the full original synthetic rehearsal artifact: 22,116 bytes, SHA-256 `9ad007070ad4f4680b294f25ca8bf36b31ef1c9d2ed063f042781d1717fff4c9`. Its embedded date, declared identities, call counts and spend figures are fake-provider rehearsal data. Its eight verdicts are Inconclusive and its instrument is suspect. The copy remains byte-identical; no marker was inserted into it.

The other ten named cases and three sensitivity supplements are deterministic artificial analysis inputs. The three TEST-ONLY policy files exercise software choices, not production decisions or recommendations. Raw marked fixtures and TEST-ONLY policy/curator labels are now refused by the receipt path. `inspectResults` can still inspect their arithmetic without minting a receipt.

The tests construct fresh in-memory synthetic objects with explicit metadata, unit-test identities and binding sidecars to exercise the strict API. These objects are test controls, never study evidence. No fixture-enable switch or production policy default exists. The revised re-elicitation fixture has a different G current/stored small verdict from `supported.json`, while retaining the F new/old effect.

From the repository root:

```sh
node scripts/build-freshness-001-verifier-fixtures.mjs
node --import ./scripts/lib/freshness-001-verifier-offline.mjs \
  --test scripts/test-freshness-001-verifier.mjs \
  scripts/test-freshness-001-verifier-r13.mjs
```

Regeneration leaves the original rehearsal untouched. `test-results.tap` is the historical round-12 86-test log, not the round-13 result; the revision package contains the new logs. The offline loader blocks network/storage operations without reading or setting keys. Required curator inputs, provenance limits and sealing details are in [the draft specification](../../../../../docs/freshness-001-verifier-draft.md).
