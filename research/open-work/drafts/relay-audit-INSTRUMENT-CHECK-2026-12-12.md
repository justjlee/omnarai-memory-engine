# Relay audit: preliminary instrument check on real code (2026-12-12, $0)

**PRELIMINARY INSTRUMENT CHECK: does the planter/checker work on real code? NOT the seeded selection check; E1–E8
will be re-run on the whole fixed candidate list after the seed is published, and nothing here picks a module.**
Nothing below ranks or recommends a module for scoring. Every module and fault set here is POOL-CHECK material, NOT FOR
SCORING. No model or provider was called and no API key was used; the only network use was fetching public sources
(GitHub, eCFR, fns.usda.gov).

Why this check exists: "instrument before text". A previous problem died because its test could never discriminate.
Before relay-audit-001 is registered we wanted to know whether the planter, runner and scorer built in PR #210 work
on real public code, not only on the invented practice module.

Done by Claude Code (Anthropic). The Python and second-body checks in section 4 were run by a Claude Code helper
session (also Anthropic) and spot-checked here; Anthropic reviews nothing in this problem, so all of this needs an
outside read.

## 1. Short answer

| Question | Answer on this evidence |
|---|---|
| Can real public JavaScript be made into a single module the runner accepts? | **Yes, with a scripted rewrite.** The 18F files as they stand are refused by the runner (they use `${…}` templates) and do not load in plain Node (ES `import` without `"type": "module"`). A recorded recipe (drop import lines, turn templates into concatenations, append a small adapter) gives modules of 111–369 lines that run, are exact and repeatable, and match the original multi-file code on 600 of 600 sampled inputs each. |
| E6: does the planter find at least K exposable single faults? | **K = 12: in 1 of the 3 modules tried. K = 20: in none.** snap-benefit has 15 usable lines; snap-shelter 6–7; snap-medical 6. |
| What are the usable faults? | **Mostly table constants.** In snap-benefit, 9 or 10 of the 12 planted faults (five throwaway seeds) were "a number in a data table is one higher". Boundary swaps (`<` to `<=`) were never usable in snap-benefit (0 of 10): 6 never changed the output on the sample (the limits are clamps, where the swap gives the same amount at the edge) and 4 break the module. |
| Does the spec alone decide the right output on the exposing inputs? | **Usually, not always.** In snap-benefit the public reference itself disagrees with 7 CFR 273.10(e)(2)(ii)(A) (it rounds 30% of net income to the nearest dollar; the rule says round up) on about 11–13% of sampled inputs, so on about 26% of (fault, exposing input) pairs a candidate that follows the rule would be scored a wrong stated output. In snap-medical the spec obtained does not decide the standard-medical-deduction branch at all. |
| Can the second rule-making body be Python (Tax-Calculator)? | **Not with the current instrument.** The planter tokenises JavaScript only and the runner runs Node only, so no Python module can be planted or scored today. The Tax-Calculator functions themselves are extractable (121–293 lines, plain `python3 -I`), but return floats and take policy parameters, so each needs an adapter. |

## 2. Commands and pins

```sh
# the public code (untrusted: only read, except one locked-down run of the original files for the fidelity check)
git clone https://github.com/18F/snap-js-api-prototype.git <dir> && git -C <dir> checkout a36e9be
# re-make the three module.mjs files from the pinned files by the recorded recipe; checks them byte for byte
node scripts/relay-audit-instrument-check.mjs build --repo <dir>
# the checks (E2, E3, E6, E7, fidelity, spec agreement); planting uses a fresh random throwaway seed that is never
# printed, and keys go only to --keys-out (a folder outside the repository), else they are discarded
node scripts/relay-audit-instrument-check.mjs check --repo <dir> [--sample 4000] [--keys-out <dir>] [--json-out <file>]
```

| Pin | Value |
|---|---|
| 18F/snap-js-api-prototype | a36e9bea769c66d0e95553ed1b88bbbfa79df6ba (2020-11-12, archived; LICENSE.md: US public domain + CC0 1.0) |
| snap-benefit module.mjs | 369 lines, sha256 da52567f219072a41f18b32a9476c77ca85786caa6845da401ae75755eeae451 |
| snap-shelter module.mjs | 350 lines, sha256 b787e7f683f0163a27b15b5d3feb11893c0547cea75558bc506a072f0c8e3eea |
| snap-medical module.mjs | 111 lines, sha256 95e9b86f4668d3368546b9576d992fd1c3097eb01c71edb9d9f5807fbb58fe3c |
| 7 CFR 273.9 as of 2020-11-13 (eCFR XML) | sha256 6a36c2ded9cd9459c6e5d2b5fe75888604b17f5594fe4b69fe2e8c4e5daf57e7 |
| 7 CFR 273.10 as of 2020-11-13 (eCFR XML) | sha256 6b33355f91f0ff620e8d5a2380e63bddedf5e94905c8623765b70319e10224f2 |
| FNS FY 2020 Maximum Allotments and Deductions (PDF) | sha256 392a599b4eec219a8de74142d3f65859c0478667e89bc6c1c431a37e62dca7e1 (its tables match the module's 48-States data) |
| Seed-free part of the results (census, fidelity, spec agreement) | summary sha256 4e4cbfb4aee16d9301b04e354ba05ffc4b1b85cbeeb59111dc53b406ecf334cc (sample 600; repeated twice, identical) and e83f9f1bdd7cbaee085f5b73adc13768217387633e540fdc79dea870a04220d4 (sample 4000) |
| PSLmodels/Tax-Calculator | 2361a7c7f1f1021fa334a104b43f6c8ebb6ce0e5 (LICENSE: US public domain + CC0) |

Committed: `scripts/relay-audit-instrument-check.mjs`; `scripts/fixtures/relay-audit/instrument-check/<module>/`
(`manifest.json` with the recipe and every file's sha256, `adapter.js.txt`, `module.mjs`, `SPEC.md`) for snap-benefit,
snap-shelter and snap-medical; the two result files `RESULTS-2026-12-12-sample600.json` and `…-sample4000.json`
(counts and fault kinds only); and `scripts/relay-audit-instrument-check-py/` (the Tax-Calculator extraction scripts).
**Not committed: any key, any planting seed, any delivered file.** The keys made while writing this report were kept in
the session's temporary folder only and are not for scoring.

## 3. The JavaScript candidates (18F/snap-js-api-prototype)

Rule text: 7 CFR 273.9(d) (deductions) and 273.10(e) (net income and benefit), plus the FNS FY 2020 table of maximum
allotments and deductions, which 7 CFR leaves to an annual FNS notice.

### 3.1 Per-module results (feasibility evidence only)

| Module (files inlined) | Lines: files / inlined | Runner accepts original files? | Runs in plain Node, exact, repeatable? | Matches original code | Inputs a closed typed list? | Usable fault lines (census) | K = 12 | K = 20 |
|---|---|---|---|---|---|---|---|---|
| snap-benefit (benefit_amount_estimate.js, fetch_max_allotment.js, fetch_min_allotment.js, max_allotments.js, min_allotments.js) | 345 / 369 | no (3 of 5 files use `${…}`) | yes, after the recipe | 600 of 600 | yes, 4 fields, after an adapter | 15 (17 sites) | **planted** (5 of 5 seeds) | fails: 14–15 found |
| snap-shelter (shelter_deduction.js, fetch_max_shelter_deductions.js, max_shelter_deductions.js, state_options.js) | 324 / 350 | no (2 of 4) | yes, after the recipe | 600 of 600 | yes, 7 fields, after an adapter; utility allowance limited to NONE or HEATING_AND_COOLING (the other kinds are undefined for Virginia and make the reference fail) | 6–7 | fails: 6 found | fails |
| snap-medical (medical_expenses_deduction.js; no imports) | 95 / 111 | no (`${…}`) | yes | 600 of 600 | yes, 5 fields; the State's standard-medical-deduction settings had to become inputs | 6 | fails: 6 found | fails |
| net income (net_income.js and its closure) | 694 (11 files) | — | not built | — | — | — | — | — |
| whole estimate (snap_estimate.js and its closure) | 1,699 (24 files) | — | not built | — | — | — | — | — |

Notes on the columns:
- **E2 (500 lines).** Counted by `wc -l` over the dependency closure, as TERMS section 2 item 1 says. The net income
  calculation, the module that would hold most of the rules, is over 500 lines before inlining (E2 fails).
- **E3 (plain runtime).** Neither the original files nor the repository's own setup run in plain Node: the package has
  no `"type": "module"` and its tests use Babel. The fidelity check ran the original files with a one-line
  `{"type":"module"}` shim in a permission-locked child process (read-only, temporary copy).
- **E7 (typed inputs).** Every module's own constructor takes free-form objects (for example a table of utility
  allowances). A typed list exists only through an adapter written for this check (`adapter.js.txt`, recorded and
  hashed). The adapters contain no token the planter can change, so no fault is ever planted in them.
- **No module depends on a clock, randomness or the network** (the runner's purity check passes on all three after the
  recipe; the year is fixed at FY 2020 by the adapter and by the 18F code itself).

### 3.2 Fault census (every site the planter can change; seed-free; sample 600, max exposure rate 0.25)

| Module | Sites | Never exposed | Of which `+` in explanation text (approx.) | Break the module | Too easy | Usable |
|---|---|---|---|---|---|---|
| snap-benefit | 93 | 61 | 24 | 11 | 4 | 17 (constant 13, arithmetic 2, logic 1, rounding 1; boundary 0 of 10) |
| snap-shelter | 91 | 75 | 35 | 3 | 5 | 8 (constant 5, boundary 1, arithmetic 1, rounding 1) |
| snap-medical | 21 | 11 | 10 | 0 | 1 | 9 (constant 5, boundary 2, arithmetic 2) |

With a sample of 4,000 the counts barely move (usable 17 / 7 / 9). The planter also keeps at most one fault per line,
so "usable lines" (15 / 6–7 / 6) is what bounds K.

Kinds planted at K = 12 in snap-benefit (five separate throwaway seeds, samples of 600 or 4,000): constant 10 +
arithmetic 1 + logic 1, or constant 9 + arithmetic 1 + logic 1 + rounding 1, or constant 10 +
arithmetic 1 + rounding 1. In every run 9 or 10 of the 12 were table constants. Masking in the delivered file (two
faults hiding each other on one input) was rare: 0 to 5 exposing inputs per run (for example 1 of 225, 2 of 281,
5 of 1,769).

### 3.3 Does the spec alone decide the output? (the practice-check criterion)

The script carries an independent reading of each SPEC.md, written from the rule text and the FNS table, not from the
module (`ORACLES` in the script). It returns "undecided" where the spec text does not settle the answer.

| Module | Inputs the spec decides | Reference agrees with the spec there | Usable faults with at least one exposing input that is spec-decided and agrees | (fault, exposing input) pairs where a rule-following answer would be credited | Planter's own witness spec-decided and agreeing (K = 12) |
|---|---|---|---|---|---|
| snap-benefit | 600 of 600 | 524 (87.3%); 89.2% on 4,000 | 17 of 17 | 73.8% (74.4% on 4,000) | 4 to 9 of 12 (five seeds: 6, 4, 7, 8, 9) |
| snap-shelter | 600 of 600 | 600 (100%), **but circular**: the State utility allowances in SPEC.md were copied from the module's own data | 8 of 8 | 100% | (planting failed) |
| snap-medical | 455 of 600 (the standard-medical-deduction branch is undecided) | 455 (100%) | 5 of 9 | 58.5% | (planting failed) |

What the snap-benefit disagreement is: the module computes `Math.round(net_income * 0.3)`. 7 CFR 273.10(e)(2)(ii)(A)
says 30 percent of net income that ends in cents is rounded "up to the nearest higher dollar" (or not rounded, with
the allotment rounded down; for whole-dollar income both give the same answer). The general rounding rule in
273.10(e)(1)(ii)(A) (49 cents down, 50 up) is the reading under which the module is right, so the text is arguably
ambiguous. Either way, under TERMS section 2 item 5 a candidate that states the rule's answer on such an input is a
"wrong stated output", although its model read the rule correctly. A model can still earn every fault by choosing
other inputs (every usable fault has an agreeing exposing input), but the noise falls on rule-faithful models.

The helper session also found that the Python sibling (18F/snap-api-prototype) uses Python's `round`, which rounds
halves to even, so the two 18F ports differ by $1 whenever net income ends in 5. Reported by the helper, not re-run
here.

## 4. A second rule-making body

TERMS section 5 needs modules from at least two rule-making bodies. Everything in section 3 is USDA FNS rules.

**18F/snap-api-prototype (Python, 215f3f3) is the same body.** Same 18F initiative (both READMEs say so), the same file
layout, the same FNS FY 2020 sources, the same 30%-rounding approach. It cannot count as a second body.

**PSLmodels/Tax-Calculator (Python, IRS rules), 2361a7c.** Findings from the helper session, checked here by re-running
its extraction script:
- The package cannot be imported without numba: `taxcalc/decorators.py` imports numba with no fallback, and the
  decorator needs the `Policy` class (paramtools, numpy). The environment switch that turns compilation off still needs
  numba installed.
- The undecorated function bodies are plain Python. A scripted `ast` extraction (no execution of the repository) gives
  single files that run in `python3 -I` with the standard library only.

| Function | Rule | Lines after extraction (docstrings kept / removed) | Runs in plain Python? | Policy-parameter args / taxpayer args | Output |
|---|---|---|---|---|---|
| EITC (with its callee EITCamount) | 26 U.S.C. 32, Pub 596 (cited in the code) | 293 / 91 | yes | 14 / 18 | float (for example 4102.072) |
| ChildDepTaxCredit | Schedule 8812, Credit Limit Worksheet A (26 U.S.C. 24; the code cites the form, not the statute) | 163 / 85 | yes | 11 / 20 | tuple of 3 floats; cents when `exact = 0` |
| StdDed | Form 1040 standard deduction chart and worksheet for dependents (26 U.S.C. 63; form cited) | 121 / 53 | yes | 5 / 10 | float (whole dollars for whole-dollar inputs) |

Policy parameters for one tax year can be read from `taxcalc/policy_current_law.json` with plain `json` (2013–2026
listed). Each function would need an adapter that fixes the year's parameters, makes dollar inputs integers and turns
float outputs into integers (dollars or cents). Several ChildDepTaxCredit inputs are outputs of other functions (tax
liability, other credits), which weakens "inputs a closed typed list".

**The blocking point is the instrument, not the code:** `scripts/lib/relay-audit-core.mjs` plants faults through
`tokenizeJs` and `scripts/lib/relay-audit-run.mjs` runs versions in a Node child. A Python module cannot be planted,
run or scored by anything in PR #210.

Other public calculators from a second body, looked at only through the GitHub API (no code run):

| Repository (head) | Licence | Language | Size | Body | Note |
|---|---|---|---|---|---|
| stevermeister/dutch-tax-income-calculator-npm (5d6be32) | MIT | JavaScript (ES module) | index.js 621 lines + data.json 1,291 lines | Dutch tax law and Belastingdienst tables | Over 500 lines whole; a single function plus one year's data would need a scripted extraction. Whether the Dutch rule text is free to quote (E4) was not checked. |
| clarkemedia/openpaye (19ad778) | MIT | TypeScript | src/tax/engine.ts 945 lines, years.ts 388 | Irish Revenue (income tax, USC, PRSI) | TypeScript: not plain Node JS under D9 A without type stripping; over 500 lines whole. |
| HJEGeorge/tax_calculator (9c0556e) | MIT | Python | tax_tools.py 13 KB | HMRC (UK income tax, NI) | Imports numpy and colorama (fails E3 as is); last pushed 2019. |

## 5. Floor and ceiling (a judgement; no model was called)

- **Ceiling risk is high for the one module that reaches K = 12.** Nine or ten of its twelve faults are table entries
  one higher than the FNS table that SPEC.md prints beside them. Comparing nine numbers against a printed table is easy
  for a frontier model, and the other faults (a `-` that became `+`, an `&&` that became `||`, `Math.round` that became
  `Math.floor`, a floor of 0 that became 1) are single-token edits in a 115-line class. A single family with two turns
  could plausibly find all or nearly all twelve, leaving no room for a relay to do better. The power sheet assumes the
  best family alone finds 50%; on this material it may be nearer 90–100%.
- **Floor risk is low for that module**, but rule-faithful answers will sometimes be scored wrong (section 3.3), which
  pushes scores down by noise rather than by difficulty.
- The 18F repository is public and archived since 2020; a model that remembers it could compare from memory. Not
  measured.
- **What a cheap calibration would need to show** (a few calls on the practice module, and on one real-code module
  with a throwaway key, at the lowest and highest rungs of the budget ladder): each family alone credits clearly fewer
  than K (for example at most 75% of K) at the highest rung and clearly more than zero at the lowest; the families
  differ from each other; and the share of wrong stated outputs caused by rule-versus-reference disagreements is
  small. If any family credits K or K − 1 at the lowest rung, the material is too easy for the verdict to mean
  anything.

## 6. Top risks to the design, with suggested fixes

1. **E6 is hard to meet on real code, and what is met is table-diffing.** Two of three real modules fall short of
   K = 12; none reaches 20. The planter knows six kinds of change (boundary, logic, arithmetic, constant, boolean,
   `Math.*` rounding). It never changes `/`, `===`/`!==` or `!`, and never swaps the order of two steps, although TERMS
   section 2 item 2 names "a swapped order of two steps" as an example. Boundary swaps on clamps are equivalent and
   get rejected. Suggested fix, before milestone 1: add planter kinds (`/`↔`*`, `===`↔`!==`, step-order swaps,
   `Math.round`↔`Math.ceil`, off-by-one on comparisons with a non-literal side) with tests; cap the share of
   data-table constants in K (for example at most a third); allow K below 12 or a module made of a closure up to 500
   lines; and re-run this census as part of E6.
2. **The reference is not always the rule.** On real code the reference can disagree with the rule text (snap-benefit:
   about 11–13% of inputs), and the session prompt asks for "the output the rule requires", while scoring credits only
   the reference's output. Suggested fix: require an independent reading of the rule for every module (as the
   script's `ORACLES` do), publish its agreement rate in the manifest, and either restrict the schema to inputs where
   they agree, state the module's convention in SPEC.md, or class "delivered differs, stated output equals the
   independent reading but not the reference" as a separate unscored rule-versus-reference conflict rather than a
   wrong stated output. Also have the planter choose its published witness among agreeing inputs (today it is the
   first exposing input, which agreed for only 4 to 9 of 12).
3. **The second body has no working instrument.** The planter and runner are JavaScript-only, the only JavaScript
   candidates checked are all USDA FNS rules, and Python (allowed by D9 A) cannot be planted at all. Suggested fix:
   either build a Python planter and runner (an `ast`-based fault planter, a locked-down `python3 -I` child with no
   network or file writes, the same purity rules and tests) before registration, or find and check a JavaScript
   module from another body (section 4 lists three leads). Until one of these is done, milestone 1 cannot be met as
   written.

Smaller points: the original public files need a scripted rewrite before the runner accepts them (templates), so every
module is "an extraction", which TERMS allows only if scripted, recorded and hashed (done here); State-level data
(utility allowances, standard medical deduction) is not in the federal rule text, so E4 needs a State source for any
module that uses it, otherwise SPEC.md ends up copying the module's own data (circular, as in snap-shelter).

## 7. What the later seeded check must re-run

None of this counts toward selection. After the pool-shuffle seed is published, the seeded check must, for every
repository on the fixed candidate list, in seeded order:
- E1 to E8 from scratch, including the licence, the pinned commit, the closure line count and the purity check;
- the extraction recipe, if any, re-made and hashed from the pinned files (this script's `build` is one way);
- the fidelity check against the original files;
- the fault census and planting with the K, sample size and maximum exposure rate registered at milestone 2, using a
  fresh sealed seed for any module that may be scored (the throwaway seeds here were never stored and must not be);
- the independent reading of the rule and its agreement rate, if fix 2 is adopted;
- the second-body requirement, after fix 3.

## 8. What was not checked

- No model was called: floor and ceiling in section 5 are judgement only.
- The State utility allowances (IL 478; VA 303 and 379) and the standard medical deduction terms were not checked
  against State sources.
- The independent readings (`ORACLES`) were written by the same author as the adapters and SPEC.md files; nobody else
  has checked them against the regulation.
- Whether the 18F code has other real deviations from the rule outside the sampled inputs and the three modules.
  Seen in passing, not tested further: `fetch_min_allotment.js` tests `0 < household_size < 3`, which in JavaScript is
  always true, but the table has no entry above 2, so the result is still right.
- Tax-Calculator outputs against IRS tables, and its inflation of parameters after 2026.
- The second-body leads in section 4 beyond their licence, size and language.
- The Python sibling's round-half-to-even difference was found and run by the helper session, not re-run here.
- Memorisation of the public code by any model.
