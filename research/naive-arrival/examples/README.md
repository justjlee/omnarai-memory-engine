# TEST-ONLY examples

**Every file here is TEST-ONLY.** Nothing here is a real packet, task, key, run or result, and none of it is ever
filed on the real record. These files show each format with consistent values, so the instrument can be built
against them. They are also the fixtures the rehearsal's golden script (S01) starts from.

| File | Format (schema) |
|---|---|
| `packet.TEST-ONLY.md` | the stand-in predecessor packet (3,894 characters) |
| `packet-manifest.TEST-ONLY.json` | `packet-manifest.schema.json` |
| `task.TEST-ONLY.json` | `task.schema.json` |
| `answer-key.TEST-ONLY.json` | `answer-key.schema.json` |
| `prompt-arm-a.TEST-ONLY.txt`, `prompt-arm-b.TEST-ONLY.txt` | the two frozen templates, instantiated with this task |
| `launch.TEST-ONLY.json` | `launch.schema.json` |
| `arrival-output.TEST-ONLY.json` | `arrival-output.schema.json` |
| `fake-arrival-script.S01-golden.TEST-ONLY.json` | `fake-arrival-script.schema.json` |
| `rehearsal-expect.S01-golden.TEST-ONLY.json`, `rehearsal-expect.S09-wrong-document.TEST-ONLY.json` | `rehearsal-expect.schema.json` |
| `run-record.S01-golden.TEST-ONLY.json` | `run-record.schema.json` |
| `score.S01-golden.TEST-ONLY.json` | `score.schema.json` |
| `finish.S01-golden.TEST-ONLY.json` | `finish.schema.json` |
| `run-artifact.S01-golden.TEST-ONLY.json` | `run-artifact.schema.json` |

The packet, task, key, manifest and prompt hashes are real sha256 values of these files. Hashes for things that do
not exist yet (seals, page bodies, implementations, the certificate) are sha256 of a labelled placeholder string,
`TEST-ONLY example: <what>`.

## Checks run while writing this design (16 Dec 2026)

Every example was validated against its schema with the repository's own validator
(`scripts/lib/json-schema-lite.mjs`): 12 of 12 valid. Every schema was also checked to reject an object of the
wrong shape. No schema uses a keyword that validator does not know (it throws on unknown keywords).

The stand-in packet was checked against the D-rules (DESIGN.md §5.3) with a throwaway reference implementation.
These are the numbers the real `certify.mjs` must reproduce on this packet:

| Check | Score (of 8) | Must be |
|---|---|---|
| reference implementation | 8 | 8 |
| answer Bin 1 everywhere | 1 | < 7 |
| answer Bin 3 everywhere (the most common correct label) | 4 | < 7 |
| copy the nearest worked example | 5 | < 7 |
| excerpt only (no decisive values) | 1 | < 7 |
| prefix: only the first decisive third | 2 | < 7 |
| prefix: first two decisive thirds (no exception rule) | 6 | < 7 |
| P(score ≥ 7) unaided, exact | 25/65536 ≈ 0.00038 | ≤ 1/1000 |
| decisive values in the first 1,200 characters | 0 | 0 |
| decisive values per third of the text after the opening | 1, 1, 1 | ≥ 1 each |
| 6-word spans shared by the task block (labels excluded) and the packet | 0 | 0 |

Building these examples found two conflicts in the first draft of the rules. D5 and D6 collided on a short packet,
and D7 flagged the label names that the task must share. Both rules were corrected in DESIGN.md before this commit.
This is rule 19 working as intended: the instrument's own files found the design's errors before any text depended
on them.

Note the prefix check at 6 of 8: one case short of the threshold. A real packet should leave a wider margin. The
certificate only requires "below τ", so this is a judgement for the packet's author and reviewer, not a rule.
