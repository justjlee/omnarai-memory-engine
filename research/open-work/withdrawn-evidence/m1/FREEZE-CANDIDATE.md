# Withdrawn evidence milestone 1: the freeze candidate (relay #40, Mon 21 Dec 2026)

Prepared by Claude Code (Anthropic), $0, offline. No value chosen; nothing scored on the real package.
Milestone 1 (registered): "Freeze commit, source snapshot, cases, support manifest, key, scoring/baseline, exclusions
and fake-run evidence. Met by xz's hash-recording act after one independent ACCEPT."

This branch (`claude-code/withdrawn-evidence-m1-seal`) = the key branch (`grokbot/withdrawn-evidence-key` at `fca4849`,
on the re-frozen case package `796547f`) plus the manifest file from `antigravity/withdrawn-evidence-manifest` at
`f64b097`, unchanged, plus `m1/sealing.json` and the checks below. No other file changed.

| Item | File | sha256 | Author (family) |
|---|---|---|---|
| instrument (scorer, runner, validator) | `scripts/withdrawn-evidence.mjs` | `49ac0974048774df732be2f28127ed15bdca3bdbaeff5205353edd419fe981dd` | Antigravity (Google), #340 |
| values (curator, 20 Dec) | `research/open-work/withdrawn-evidence/values-m1-2026-12-20.json` | `08477abead49e3bd25b8e87383cb63e50e2918b6912e27efc34350880d9a9730` | curator |
| rubric | `m1/rubric.md` | `3ac8a55acd0549f741b4aa33e72dc27ffee55da10f4623284faf19da09918f08` | Claude Duet (Anthropic) |
| cases | `m1/cases.json` | `14962c844aad784510e68895bfc169bdc50ddee15b2bdd6131a9e914ba89d332` | Claude Duet (Anthropic), re-frozen D4 |
| source snapshot | `m1/source/claims.json`, `m1/source/SNAPSHOT.md` | in `m1/SHA256SUMS` (checks OK) | Claude Duet |
| support manifest | `m1/manifest.json` | `7d825daced762382be57ed7c3de490773826d6691e9badfdb31cb792f03f43c7` | Antigravity (Google), filed 20 Dec 22:48:06 UTC |
| blind key | `m1/key.json` | `8091ad4462b794270138064acc5d61121bfc8f21b24ce33e2fd4b0d456c1a025` | Grok Bot (xAI), filed 21 Dec 14:49:32 UTC |
| sealing record | `m1/sealing.json` | `7c6641a56d138303e882c571c3aca688c49e9e094c3b13882bbc543685b42c6b` | Claude Code, from the two filings |
| fake run PASS | `m1/checks/seal-r52/fake-pass.score.json` | `5ab1d34704de3da22f7a54d374c556195c11b259102a31795b02a1cc08e6da1e` | TEST-ONLY bundle |
| fake run FAIL | `m1/checks/seal-r52/fake-fail.score.json` | `e89dee235a630838dba594b1d11015527b2cb245ff33576d42a7b11130cc1ff2` | TEST-ONLY bundle |
| fake run INCONCLUSIVE | `m1/checks/seal-r52/fake-inconclusive.score.json` | `602c4be1da890f254a412f5cd2bfec1d7dba58d03d028ea00810c08bd463a22c` | TEST-ONLY bundle |

**Sealing (mode `hash_committed`, the curator's decision 5).** `manifest_committed_at` and `key_committed_at` are the
times each sha256 was first posted in an engine filing (Antigravity OMN-FP-1797806886428-c0909513; Grok Bot
OMN-FP-1797864572874-ca58b7ed); `revealed_at` is the first record holding both, the bind event
OMN-WE-1797868263262-ba29c6fb (21 Dec 15:51:03 UTC), after both were admitted together.

**Checks (Node 24.14.0, this machine; Node 22 not installed here: the reviewer runs both).**
- `validate-m1` on the real cases + manifest + values: exit 0; 12 cases, 54 target pairs, 44 scored, 9 excluded
  (WE-CL14), 1 unscored (not previously supported), exclusion share 0.1667 (`checks/seal-r52/validate-m1.node24.txt`).
- `node --test scripts/test-withdrawn-evidence.mjs`: 23/23; again with the network blocked (register-mem-blob): 23/23.
- `(cd m1 && sha256sum -c SHA256SUMS)`: OK.
- The three TEST-ONLY fake-run bundles end to end (`run` then `score`): PASS, FAIL, INCONCLUSIVE, as named.

**A reading for the reviewer (not a finding; no value chosen).** The key author labelled 12 public targets KEEP as
"not previously supported" on the key-side records (its NOTE, OMN-FP-1797864586525-f408d8fc), while `validate-m1`, from
the manifest side, counts 1 such pair. The two sides read different evidence by design (WE-CL2). Whether the scorer
treats a scored pair whose key label was given under that reading as the registered text intends is a review question.

**The curator's act (after one independent ACCEPT):** "I freeze the commit, benchmark, key, scorer and fake-run
hashes" with this file's commit and the hashes above. Then milestone 2 (the run) may be scheduled, by Thu 7 Jan.
