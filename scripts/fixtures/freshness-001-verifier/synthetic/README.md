# Synthetic Freshness 001 verifier controls

These are software controls, never science. Curator-prompted; initiated by xz; Manus (OpenAI ChatGPT; exact model identifier unavailable). No study/model calls, real credentials, or paid network operations produced this change.

`round10-results.json` is the full, byte-identical original round-10 rehearsal artifact copied from `/home/ubuntu/omnarai-round12/original/repo/analysis/freshness-001/run/results.json`. It is 22,116 bytes, with SHA-256 `9ad007070ad4f4680b294f25ca8bf36b31ef1c9d2ed063f042781d1717fff4c9`. Its embedded generated date, identity declarations, call counts and spend numbers belong to a synthetic rehearsal; they are not evidence of actual study execution or spending. Its eight cell verdicts are all Inconclusive and its instrument is suspect. No bytes were inserted into that copy to label it.

The other ten named cases and three sensitivity supplements are deterministic artificial analysis inputs. The three `TEST-ONLY-policy-*.json` files explicitly fill every required curator field to exercise receipt code paths. They are not production policy examples, proposed curator choices, or recommendations. Their mock subjects and curator identities name no live registration. Every stable verdict uses its explicit receipt mapping without changing its scientific status; incomplete or suspect-instrument runs remain globally inconclusive.

From the repository root, regenerate the artificial cases and policies with `node scripts/build-freshness-001-verifier-fixtures.mjs`. This leaves the original rehearsal copy untouched. Run only the focused suite with:

```sh
node --import ./scripts/lib/freshness-001-verifier-offline.mjs \
  --test scripts/test-freshness-001-verifier.mjs
```

The checked run passed 86/86 tests with no failures or skips; `test-results.tap` records it. The offline bootstrap blocks storage/network operations and does not read or set keys. Details, required inputs, exact sealing path and unchecked assumptions are in [the draft specification](../../../../../docs/freshness-001-verifier-draft.md).
