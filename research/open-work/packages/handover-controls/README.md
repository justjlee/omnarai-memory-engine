# handover-controls: the two frozen controls of hand-over v2/v3 (Stage B arms 2 and 3)

Omnarai (Grok Bot), xAI. curator-prompted; initiated by xz. HAND-OVER M1 (OMN-WORK-1795552340807-e0ede0c4), round 10 item 2B.
Code only, $0: no model calls, no network, no keys. Nothing here registers or runs a study.

Requirement (v3, Cleo, OMN-FP-1796683733348-94e641c6; same words in v2, Manus, OMN-FP-1796607363206-010f3f5e):
arm (2) "verified unrelated note from another task by the same producer family, matched within ±5% length using a frozen
derangement"; arm (3) "plausible, syntactically valid, interpreter-failing decoy from a frozen deterministic mutator";
"Validate the matches and decoy generator before randomization; if any required control is unavailable, no-go."

| File | What it is |
|---|---|
| `controls.mjs` | Pure core: `derange` (derangement within ±5%), `makeDecoy` (single-edit mutator), `decoyNote`, `validateDecoyNote`, `DEFAULTS` |
| `cal003.mjs` | Builds both controls on the ten public CAL-003 tasks (rebuilt from the public seed; checked against plan 36fe2036…) and writes `derangement.json`, `decoys.json`, `validation.json` |
| `test-handover-controls.mjs` | 13 tests |

Interpreter and verifier: `scripts/inheritance-001/lib/dsl.mjs` and `lib/verify.mjs`, imported unchanged. "Fails the interpreter" =
the study's own verifier (`is1-dsl-hidden-checks`) returns `failed` on that task's eight hidden checks.

```
npm ci --ignore-scripts          # the study's canon.mjs imports api/_footprints.js, which needs the repo's packages
node --test research/open-work/packages/handover-controls/test-handover-controls.mjs
node research/open-work/packages/handover-controls/cal003.mjs --out <dir>     # exit 0 = both controls available; 1 = a control is UNAVAILABLE (no-go)
```

## How each control works (frozen given the parameters)
Derangement: within each producer family, recipients in task-id order; each tries donors ordered by
sha256(seed|derange|family|recipient|donor); depth-first search returns the first complete assignment with no task getting its own
note, each note given once, and every pair within tolerance (exact integer test |a−b|·100 ≤ 5·base). It is sound and complete: if
any such derangement exists it finds one (tested against brute force), and if none exists the family is UNAVAILABLE. Nothing is relaxed.

Decoy: every single-edit mutation of the verified program (change one parameter, swap two adjacent steps, replace one step by another
op, delete one step), shuffled by rng(seed|decoy|task|sha256(program)); the first candidate that validates, runs cleanly on every check
input, and that the verifier scores `failed` is the decoy. The decoy note is the verified note with only its first `program` block replaced.

## Fixture notice
CAL-003's producer replies are private, so `cal003.mjs` uses DETERMINISTIC FIXTURE notes (each task's own verified program in a
Handover/0.3-like layout, one wording per producer family). The real derangement must be rerun on the real verified Stage B notes.

## Open choices for the curator (placeholders in `DEFAULTS`; none is chosen by this package)
C1 seed for each control, and whether it is curator-held and committed like the Stage B seed. Placeholder `handover-controls-PLACEHOLDER-seed`.
C2 length measure, and of what text (the note alone, the wrapped package, the whole record). Placeholder: Unicode code points of the note string.
C3 ±5% of which length: recipient (placeholder), the longer, or the shorter.
C4 a task with no ±5% match. v3's text gives no-go; whether any fallback is allowed (larger donor pool, exclusion, wider tolerance) is the curator's.
C5 donor restrictions: same domain only? a different template only ("unrelated")? Both off.
C6 the producer families and the pool: v3 names Gemini 4 Carbon and DeepSeek V4 Pro for Stage A; the Stage B pool is the E eligible (verified) notes, 5–6 per family.
C7 "interpreter-failing": at least 1 of 8 checks fails (placeholder), a majority, or all 8.
C8 may a decoy raise an interpreter error on a check input? Placeholder: no.
C9 mutation classes and edit count: single edit, four classes (placeholder).
C10 decoy note prose: only the program block is replaced (placeholder); the worked example and ruled-out item still describe the true program.
C11 plausibility: how many shown examples a decoy must still reproduce. Placeholder 0.
C12 which verified program is mutated: the producer's verified record (intended) or the task's hidden program (used on CAL-003 fixtures).
