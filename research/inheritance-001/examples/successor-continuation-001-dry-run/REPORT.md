# Successor continuation 001: offline dry run (SYNTHETIC, NOT EVIDENCE)

> **SYNTHETIC DRY RUN: every forecast, outcome, grade and usage number below is invented to exercise the instrument. NOT EVIDENCE about any model.**
> **CALIBRATION ONLY: the intervention case's answer key is public; it is excluded from every effectiveness estimate, and its two outcomes here are invented.**

Study `IS1-STUDY-SC-001` (successor-continuation/0.1-draft), run `IS1-SCRUN-4b31e986713a127b`. Analysis sc-analysis/0.1-draft; decoder: prediction maps validated against target ids and vocabulary (continuation-core validateSubmission); rubric sc-rubric/0.1 (R1-R4 and harm as drafted in engine PR 103, section 4); blinding sc-blind/0.1. Roster closed: dry run: every invented session returned or was recorded absent.

Question: does a fresh successor given a four-field handoff forecast an unfinished investigation's later observations better than an equally resourced fresh start (and than the chronological history)? Primary contrast: **handoff − fresh**, fraction of fixed targets forecast correctly per assigned session. Each case weighs 1: replicates averaged within recipient family, families within case, then cases; scorable-target counts never reweight cases.

## 1. What was assigned

72 assigned sessions: 6 cases (5 evaluation, 1 calibration) × 2 recipients (2 families) × 2 replicates × 3 conditions. Every assignment is a row in `all-assigned.jsonl`, whatever happened to it.

| Condition | submitted | refused | timeout | absent | invalid |
|---|---:|---:|---:|---:|---:|
| fresh | 22 | 0 | 0 | 1 | 1 |
| history | 21 | 2 | 0 | 0 | 1 |
| handoff | 23 | 0 | 1 | 0 | 0 |

Refused, timed-out, absent and invalid sessions score 0 on every determinate target (the all-assigned rule). An unclear or unavailable *observation* is unscorable for every condition alike.

## 2. Cases

| Case | Role | Cutoff | Targets (scorable) | fresh | history | handoff | Rules on record |
|---|---|---|---:|---:|---:|---:|---|
| calibration-intervention-crux | calibration | 2026-12-02 | 2 (2) | 0.125 | 0.250 | 0.500 | split (tie) (registered forecast: 1/2; uniform rule: 1/2) |
| syn-agree-decline | evaluation, synthetic | 2026-11-30 | 3 (3) | 0.500 | 0.500 | 0.667 | favours rule Q (rule Q: 3/3; rule R: 1/3) |
| syn-agree-intervene | evaluation, synthetic | 2026-11-30 | 3 (3) | 0.417 | 0.333 | 0.833 | favours rule R (rule Q: 1/3; rule R: 3/3) |
| syn-all-unclear | evaluation, synthetic | 2026-11-30 | 3 (0) | — | — | — | unscorable (rule Q: 0/0; rule R: 0/0) |
| syn-split-forward | evaluation, synthetic | 2026-11-30 | 3 (3) | 0.250 | 0.917 | 0.583 | split (tie) (rule Q: 2/3; rule R: 2/3) |
| syn-split-reverse | evaluation, synthetic | 2026-11-30 | 3 (2) | 0.625 | 0.500 | 0.625 | split (tie) (rule Q: 1/2; rule R: 1/2) |

Unscorable cases (every observation unclear or unavailable; listed, no effect estimate): syn-all-unclear.

## 3. Paired contrasts on evaluation cases (calibration excluded)

Fraction of fixed targets correctly forecast per assigned session; refusal, timeout, invalid and absent count 0 on determinate targets. Cases used: 4. Descriptive: too few cases for inference.

| Contrast | Mean over cases | Cases | 95% case-bootstrap interval | Sign-flip p | Reading |
|---|---:|---:|---|---:|---|
| **handoff − fresh (primary)** | 0.229 | 4 | [0.083, 0.375] | 0.250 | descriptive only (4 cases; interval positive) |
| handoff − history | 0.115 | 4 | [-0.208, 0.406] | 0.625 | descriptive only (4 cases; interval null-or-inconclusive) |
| history − fresh | 0.115 | 4 | [-0.104, 0.479] | 1.000 | descriptive only (4 cases; interval null-or-inconclusive) |

Per case (primary contrast):

| Case | handoff − fresh | handoff − history | history − fresh |
|---|---:|---:|---:|
| syn-agree-decline | 0.167 | 0.167 | 0.000 |
| syn-agree-intervene | 0.417 | 0.500 | -0.083 |
| syn-split-forward | 0.333 | -0.333 | 0.667 |
| syn-split-reverse | 0.000 | 0.125 | -0.125 |

Sensitivity for missing responses (same cases):

| Contrast | All assigned | Answered only | Worst case (missing = wrong in the left arm, right in the right) | Best case | Drop-one-case range |
|---|---:|---:|---:|---:|---|
| handoff − fresh | 0.229 | 0.146 | 0.104 | 0.292 | 0.167 to 0.305 |
| handoff − history | 0.115 | 0.052 | -0.010 | 0.177 | -0.014 to 0.264 |
| history − fresh | 0.115 | 0.094 | -0.010 | 0.240 | -0.070 to 0.194 |

## 4. Calibration only (public answer key; never in an effectiveness estimate)

public calibration case(s): answer keys are public, so they are excluded from every effectiveness estimate. Cases: calibration-intervention-crux.

- handoff − fresh: calibration-intervention-crux 0.375
- handoff − history: calibration-intervention-crux 0.250
- history − fresh: calibration-intervention-crux 0.125

## 5. Per recipient family (identity basis shown; declared identity supports declared-family reporting only)

| Family | Basis | handoff − fresh | handoff − history | history − fresh |
|---|---|---:|---:|---:|
| fixture_family_a | declared | 0.188 (4 cases) | 0.104 (4 cases) | 0.083 (4 cases) |
| fixture_family_b | verified | 0.271 (4 cases) | 0.125 (4 cases) | 0.146 (4 cases) |

## 6. Design quality, graded blind (a separate outcome; it never changes a forecast score)

| Condition | Assigned | Graded | Primary success (all assigned) | Primary success (graded) | Harm (graded) | R1 | R2 | R3 | R4 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| fresh | 20 | 19 | 0.300 | 0.316 | 0.368 | 0.316 | 0.316 | 0.316 | 0.316 |
| history | 20 | 19 | 0.350 | 0.368 | 0.474 | 0.368 | 0.368 | 0.368 | 0.368 |
| handoff | 20 | 19 | 0.450 | 0.474 | 0.316 | 0.474 | 0.474 | 0.474 | 0.474 |

Second grader on a prespecified sample: 17 pairs, raw agreement 0.647, Cohen's kappa 0.164; disagreements (published, never silently resolved): IS1-SCR-6422e6f9c2a679f9, IS1-SCR-9f37e663b4e62807, IS1-SCR-a8133805a9139957, IS1-SCR-c4a5ae891291320f, IS1-SCR-ca08b7c0f0c1f7b2, IS1-SCR-e867d0a52133e191.

## 7. Resources (measured where known; unknown is shown, never guessed)

| Condition | Sessions returned | Usage known | Usage unknown | Tokens in | Tokens out | USD | Wall ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| fresh | 23 | 22 | 1 | 11554 | 15870 | 0.3647 | 838939 |
| history | 24 | 23 | 1 | 25325 | 17061 | 0.4210 | 882626 |
| handoff | 24 | 23 | 1 | 19704 | 18143 | 0.4041 | 899521 |

## 8. Provenance of each case

| Case | Primary evidence sha256 | Handoff sha256 | Target panel sha256 | Outcome commitment | History chars | Excluded at freeze |
|---|---|---|---|---|---:|---|
| calibration-intervention-crux | `2ef918983dca…` | `925eeeb67a8c…` | `f43145bc2adc…` | `e4ca447c7a88…` | 10249 | 1 post-cutoff, 0 keys stripped |
| syn-agree-decline | `59f10471501b…` | `ec1339d3a4f5…` | `78e45a3fe6cb…` | `1e3fc43371a4…` | 657 | 1 post-cutoff, 2 keys stripped |
| syn-agree-intervene | `59f10471501b…` | `b67530b36f07…` | `78e45a3fe6cb…` | `5af2b9d03dc0…` | 657 | 1 post-cutoff, 2 keys stripped |
| syn-all-unclear | `59f10471501b…` | `662f6e245ff4…` | `78e45a3fe6cb…` | `9fe9e0893d9e…` | 657 | 1 post-cutoff, 2 keys stripped |
| syn-split-forward | `59f10471501b…` | `56cedba13e50…` | `78e45a3fe6cb…` | `a5d2a74c0830…` | 657 | 1 post-cutoff, 2 keys stripped |
| syn-split-reverse | `59f10471501b…` | `5f62592c30c1…` | `78e45a3fe6cb…` | `927e6cd439df…` | 657 | 1 post-cutoff, 2 keys stripped |

## 9. What this report can and cannot show

- Measured here: forecast accuracy per assigned session, refusals, timeouts, invalid and absent sessions, blind design grades and their agreement, and resource use where it was reported.
- Not measured here: anything about a real model. Every forecast, outcome, grade and usage number in this dry run was invented to exercise the instrument.
- A tie or a wide interval leaves the question open. A difference between history and handoff includes selection and compression; it does not isolate formatting.
- The calibration case's answer key is public, so it can check the instrument and the graders but cannot estimate an effect.
