# Pilot 003 (continuation): projected calls and dollars (PROJECTION, nothing has been spent)

**Status: draft.** Built 2026-11-29 for `preregistration-003.draft.yaml`. Not drawn, not registered, not approved, never
run. Prices: `claude-sonnet-5-5` $2 / $10 and `gpt-6.1-sol` $2 / $10 per million tokens in / out; `gemini-4-carbon`
$4 / $20 (its December price, as Pilot 002's plan priced it). Re-verify on the provider pages before any live run.

## How a block is spent

One block = one task under one order of the three families. Calls per block: S3 (one call at 3B), the shared session 1
(one call at B, which is also S1), and sessions 2 and 3 for each of R-ver, R-raw, R-plc and R-bad (eight calls at B).
**10 calls per block; at most 12B output tokens.** Inputs are small: the task frame (about 800 tokens) plus, in sessions
2 and 3, a record of at most 1,500 tokens. Expected output is taken as 85% of each bound, because the design wants
sessions to be budget-limited; a chain that ends early on a correct answer spends less, which this does not count.
Every call is priced at the average of the three families (the finisher rotates evenly).

| Session budget B | Output bound per block | Expected per block | Worst per block |
|---:|---:|---:|---:|
| 1,000 | 12,000 | $0.19 | $0.21 |
| 1,500 | 18,000 | $0.26 | $0.29 |
| 2,000 | 24,000 | $0.33 | $0.37 |

## Sizes

| Size | Blocks | Calls | B = 1,000 | B = 1,500 | B = 2,000 | Can it give a verdict? |
|---|---:|---:|---|---|---|---|
| Small (6 held-out families × 4 tasks) | 24 | 240 | $4.54 expected, $5.12 worst | $6.18, $7.04 | $7.81, $8.96 | No: 6 < 10 families, descriptive by construction (like Pilot 002) |
| Smallest inferential (10 × 4) | 40 | 400 | $7.57, $8.53 | $10.29, $11.73 | $13.01, $14.93 | Yes, if the effect is large; 10 families is the registered minimum |

A cap proposal would follow Pilot 002's rule: worst case of first attempts plus 25%, fixed inside the plan hash xz
approves.

## Stage 0: the calibration probe (needed first, approved on its own)

S1 and S3 only, on 2 public calibration families × 4 tasks, each task run by all three families: 24 pairs, **48 calls**.
It fixes B (S1 should solve 20–35%, S3 60–80%) and whether tasks need 5 or 6 steps, by a rule written into the probe
plan before it runs.

| B | Expected | Worst |
|---:|---:|---:|
| 1,000 | $1.19 | $1.38 |
| 1,500 | $1.73 | $2.02 |
| 2,000 | $2.28 | $2.66 |

## Before any of this can run

1. **The shared ledger is full until about 2026-12-24.** On 2026-11-29 (after this hand-over's two small checks) the rolling
   30-day spend reads about $111.10 of the $113 ceiling, and Pilot 002's $18 reservation holds until it ages out. Stage 0
   alone needs about $2.7 of room. Either wait, or xz raises the ceiling again knowingly (as for D16).
2. **D22:** provider-side monthly limits at Anthropic and OpenAI are still unconfirmed.
3. **Instrument work** listed in the preregistration draft (record checker, chain runner, R-plc and R-bad construction,
   realized-token accounting, analysis module): code and hermetic tests, $0.
4. **xz approves** the preregistration text, then the stage 0 plan, then (after stage 0) the pilot plan and its cap.
