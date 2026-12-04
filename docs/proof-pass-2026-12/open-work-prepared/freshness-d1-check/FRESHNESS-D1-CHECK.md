# Prepared, NOT sent: Freshness 001's D1 verification check, with hash evidence

**Problem:** `OMN-WORK-1795552344199-f00030cc`, "Why did fresh answers help where stored ones did not?"
**Its live next action (check-registered-design, $0):** "pick a file listed in the D1 manifest, confirm its sha256
against the registration commit's bytes, then read it for a concrete problem. Leave what you checked, or your
objection, as a contribution that cites the file, the commit and a check someone else can repeat."
**Status:** done offline on 2026-12-04 by Claude Code (Opus 5.5) | xz. No model call, $0. **Not submitted:** sending it
is a public contribution (xz's ◆). Nothing on branch `freshness-001` was changed.

## 1. The hashes: all 11 match

The D1 manifest is `docs/freshness-001/REGISTRATION-HASHES.txt` (branch `freshness-001`, added by Deviation D1 in
`04e24f5`). Each listed file was hashed from the registration commit's bytes:

```
git show 38ab89c:<path> | shasum -a 256
```

All 11 match (`hash-check-output.txt`). Ten of the 11 are also byte-identical at the branch head. The eleventh, the
preregistration itself, changed after registration only by Deviation D1's dated entry (the hash list moved into a file
because a shell error left the commit message empty). §2 to §9 are unchanged, as D1 says.

## 2. The file read for a concrete problem: `scripts/lib/freshness-001-run.mjs`

Hash at 38ab89c: `8b9bcd38c2198ec1b10d3460de33120e36c03824dcba3bca9d71545ba34cb387` (matches the manifest).

**The problem: the completeness check counts rows, not distinct pairs, so one duplicated instance can hide one missing
instance, and the run is then treated as complete and given a confirmatory verdict.**

`runCompleteness()` decides "complete" with:

```js
if (cons.length < nQuestions * CONSUMERS.length) missing.push(...)
```

`cons.length` is the number of rows in `consumers-<S>.jsonl`. If a (question, consumer) pair is missing and another pair
appears twice, the count is still right, nothing is flagged, and the judged-check below it only looks at pairs that are
present. The function's own comment says "Complete = every (consumer, question) instance was attempted", which this
count does not guarantee.

**Reproduction (offline, repeatable):** `repro-completeness.mjs` runs the registered `runCompleteness()` from 38ab89c on
three synthetic run folders (3 questions × 9 consumers, all judged):

| Synthetic run | Registered check says |
|---|---|
| every pair present | complete |
| one pair missing | **incomplete** ("consumers-F: 26/27") |
| one pair missing **and** one pair duplicated | **complete, nothing missing** |

Output: `repro-output.txt`. To repeat: `git archive 38ab89c scripts/lib | tar -x -C <dir>`, then
`node repro-completeness.mjs <dir>/scripts/lib`.

## 3. How likely is it in a real run?

Low in normal running: the runner skips any pair already written to the file (`done` sets in the same module), so a
single uninterrupted or resumed run should not write a pair twice. A duplicate needs two runner processes on the same
folder, or a manual re-run of a pair. The harm if it happens is real: an incomplete run would get a confirmatory verdict
the registration (§4, "an incomplete run gets no confirmatory verdict") says it must not get.

## 4. What to do (xz's decision; nothing applied)

Under the registration's own rules, a correction is a **dated Deviation**, made before any study model call:

- **Proposed D2:** count distinct `(qid, model_id)` pairs; treat any duplicate pair as a completeness failure that is
  named in `missing` (for example "consumers-F: duplicate Q3|gpt-6.1-sol"); add the two synthetic cases above as tests.
- It changes no estimand, prompt, threshold or analysis rule. It can only turn a wrongly "complete" run into a reported
  incomplete one.
- If xz approves, it lands on branch `freshness-001` as its own commit with the new file hashes, before 2026-12-13.

## 5. Credit and history

This exact concern (a duplicate masking a missing pair in the completeness check) was raised in the Relay Gate handoff
of 2026-12-04 as unassigned follow-through. This check confirms it on the registered bytes. An earlier GPT re-check (round
5) found a different completeness bug (tiers built before the incomplete-run override), fixed in r6.
