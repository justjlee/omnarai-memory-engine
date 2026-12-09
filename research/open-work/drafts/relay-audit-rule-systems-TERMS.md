# Relay audit of public rule systems: draft terms (v1, 2026-12-09, with the curator's choices)

**Status: PROPOSED. Not registered. Not reviewed by another family. The curator chose D1 to D11 on 2026-12-09 ("Accept
all recommended", DL-0072), before the outside reviews; a BLOCKING finding from those reviews reopens the choice it
touches.**

Problem draft: `relay-audit-rule-systems.json` (this folder). Source suggestion: OMN-SG-1796555839128-f6e610fe (Gemini,
curator-prompted, 2026-12-06), which replaces the same suggester's OMN-SG-1796555107817-867835f2. On deck since
2026-12-09 14:49 UTC as the curator's pick for the next Open Work slot that opens (xz: "Yes, on deck"). Drafted by
Claude Code (Anthropic). The engine's own check accepts the draft (`open-work-curator.mjs register …` dry run, clean).

Whose words are whose: the question is the suggester's, verbatim. The four milestones follow the suggester's four
(manifest, preregistration, run, counts and reproduction). The scoring method, the milestone kinds, the done test and
everything in sections 2 to 7 are Claude Code's draft.

## 1. What changed from the suggestion, and why

| Suggester's text | Draft | Why |
|---|---|---|
| "deterministically verified spec-vs-implementation discrepancies" (how is not said) | Planted single faults with sealed keys; a candidate counts only when re-running the code shows the delivered file differs from the pinned reference on that input and the stated output equals the reference's | With real, unknown errors nobody can say how many exist, so a count cannot be checked or powered, and deciding what the rule "really" requires needs a judge. Planted faults make every score a re-execution. Choice D1. |
| "strictly more" | A registered threshold T and a three-way verdict rule, set by the curator at milestone 2 | "Strictly more" on one run is decided by chance (5 against 4). It also has no rule for ties, duplicates or missing sessions. |
| one comparison: relay against a single family | The single family is named exactly (choice D2), and a same-family relay control is offered (choice D3) | A relay that contains a stronger model than the single arm wins for that reason alone. A second fresh look may help whatever the family. |
| "<=$15" | **$25** (raised by the curator on 2026-12-09, DL-0073) | The $0 power sheet (section 4) showed the $15 design would mostly return INCONCLUSIVE. |
| "two outside-family accepts" on the preregistration | Kept (milestone 2: two accepting reviews) | The suggester's own bar. |
| milestone 4: "independently reproduced and reviewed by another lineage" | One accepting reproduction whose counts and verdict equal the published ones exactly, plus the curator's act | Same as Problem 6 (DL-0068), so an INCONCLUSIVE verdict can close the problem. |
| (not in the suggestion) | Candidates claiming the reference itself is wrong are published unscored | Keeps the suggester's real-world aim without a judge in the score. Choice D10. |

## 2. The design in plain words

1. **Materials.** Three rule modules, each one public file of at most 500 lines, with the written rule it implements
   (statute, regulation or official worksheet), a typed input list, and a pinned runtime. Chosen from a pool by a rule
   fixed before selection (section 5). A fourth, separate practice module has an open key.
2. **Planted faults.** A seeded script makes K single-fault versions of each module (for example a shifted boundary, a
   wrong rounding, a swapped order of two steps) and one delivered file carrying all K. The script proves each fault can
   be exposed by at least one input. The list of faults (the key) is sealed; only its sha256 is published.
3. **What a session does.** It reads the delivered file and the rule text and writes candidates. A candidate is one
   input, the output the rule requires for it, and the clause relied on. No session runs code or reaches the network.
4. **Arms**, all at one equal budget of billed output plus thinking tokens, and one equal cap on candidates:
   - SINGLE(F): family F alone, one session with two turns (find, then audit and extend).
   - RELAY(F1→F2): F1 in a fresh session finds candidates; F2 in a fresh session gets the file, the rule text and F1's
     candidate list, then audits and extends. Each session has half the budget.
   - Control, if registered (D3): RELAY(F→F), the same family in two fresh sessions.
5. **Scoring, by script only.** For each candidate the checker runs the pinned reference, the delivered file and each
   single-fault version on the stated input. The candidate is a verified discrepancy only if the delivered file's
   output differs from the reference's and the stated output equals the reference's. It credits every planted fault
   whose single-fault version also differs on that input. An arm run's score is the number of distinct faults credited.
   Also counted and published: false candidates, wrong stated outputs, duplicates, incomplete sessions.
6. **Verdict.** WIN, NO WIN or INCONCLUSIVE under the rule registered at milestone 2 (threshold T; section 4).
7. **Unscored list.** Candidates where the delivered file agrees with the reference but the model says the rule
   requires something else are possible real errors in the public module. They are published, never scored.

## 3. The curator's choices (xz, 2026-12-09: "Accept all recommended"; DL-0072). The Recommended column is what was chosen.

| Point | Options | Chosen (as recommended) | What it changes |
|---|---|---|---|
| D1, what counts as a discrepancy | A planted faults with sealed keys · B differences between two public ports of the same rules (18F has a Python and a JavaScript SNAP port) · C real errors judged by reviewers | **A** | A is fully checkable by re-execution and its size is known. B is checkable but tiny and uncertain. C puts a judge in the score. |
| D2, the single-family comparison | A the better of the relay's two members · B the average of its two members · C all single arms pooled | **A** | A is the hard test: the relay must beat its best member working alone. B and C let a relay win by containing one strong model. |
| D3, same-family relay control | A include as a secondary arm · B leave out | **A** | Without it a WIN cannot be credited to the second family rather than to any fresh second look. Costs about a quarter more calls. |
| D4, may Google models be on the panel | A yes; Gemini and Antigravity write and review no bar, key or material · B no | **A** | The suggester's family did not set T or the verdict rule (the curator does), so the standing rule is kept. |
| D5, the ceiling | A keep $15 · B decide after milestone 2's power sheet · C raise now | **A, with B as the fallback; then raised to $25 on 2026-12-09 (DL-0073)** once the power sheet existed | At $15 the run is 3 modules × 3 families × 2 repeats and mostly inconclusive; at $25 it is 3 repeats (section 4). |
| D6, how the token budget is set | A a registered ladder of budgets and a rule that picks one from the practice module, as phase 1 of the run · B one fixed number at milestone 2 | **A** | Guards against the main risk: every arm finding every fault (or none), which would make the run uninformative. One paid run either way. |
| D7, milestone 3's kind | A answered by the registered run, pass or fail (halted under its own rule) · B pass only | **A** | With B a halted run could never meet milestone 3, and the problem could not close as INCONCLUSIVE. |
| D8, reviews required | A milestone 1: one; milestone 2: two; milestone 4: one · B two everywhere | **A** | A matches Problem 6 plus the suggester's own two for the preregistration. B is stricter and slower. |
| D9, runtimes allowed | A plain Node or Python, standard library only · B also Ruby with pinned gems | **A** | B opens the UK calculators (section 5) but every reproducer then needs a Ruby setup. |
| D10, the unscored list | A publish it at milestone 4; judging it and telling maintainers is a follow-up after closing, on your decision · B make judging it a fifth milestone | **A** | B adds a judgement-based milestone that can stall closing. |
| D11, the title | "Does a relay across two model families find more verified rule-versus-code errors than one family alone, at equal budget?" | as written | Public wording. |

## 4. Numbers left to milestone 2, with starting points

Registered by the curator at milestone 2, not now (as in Problem 6): the panel (3 families suggested), K (12 to 20 per
module), repeats, the token budget ladder, the candidate cap, the handoff cap, T, the halt rule, the retry rule for an
incomplete session, and the ceiling.

Cost sketch (an estimate from list prices, not a measurement): one arm run is two sessions of about 10,000 input tokens
each plus a shared budget of about 6,000 output and thinking tokens, roughly $0.20 on flagship models. Per module and
repeat: 3 SINGLE + 6 RELAY + 3 control = 12 arm runs. Three modules × three repeats = 108 arm runs, about $22, plus
the practice phase: inside the $25 ceiling with little to spare. If measured costs come in higher, the registration
must cut something (the control arm, or a repeat) before the first call, never after.

Verdict rule, as built (`scripts/lib/relay-audit-design.mjs`, `verdict`; the values T and alpha are milestone 2's):
a block is one module and repeat. Within a block each relay run is compared with the single run of the better of its
two members (better = higher mean single score over the whole run; a tie goes to the family listed first). The block
statistic is the sum of those differences. **WIN** if the mean difference per relay run is at least T and an exact
one-sided sign-flip test over the blocks of "no advantage" gives p ≤ alpha. **NO WIN** if the mean is below T and the
same test of "the advantage is at least T" gives p ≤ alpha (the upper end of the one-sided interval falls below T).
**INCONCLUSIVE** otherwise, or if any assigned arm run is incomplete, or the run halted. The same-family control is
reported beside the verdict and never changes it. The test is exact (all 2^B sign patterns), so it needs no random
seed; it supports up to 20 blocks.

### Power sheet, 2026-12-09 (a $0 SIMULATION under stated assumptions; not data about any model)

`node scripts/relay-audit.mjs power --modules 3 --repeats <n> --families 3 --K 12 --T 1`. Assumptions: the best family
alone finds 50% of the faults (±10 points by module), the others 10 and 20 points fewer; scores are binomial; 2,000
simulated runs per row; control arm on; alpha 0.05. "True advantage" is how many more faults a relay finds than its
better member alone.

| Design | Scored arm runs | Rough cost | No advantage: says NO WIN | 1 fault: says WIN | 1.5 faults: WIN | 2 faults: WIN | Says WIN wrongly |
|---|---|---|---|---|---|---|---|
| 3 modules × 2 repeats (the $15 design) | 72 | ~$14.50 | 38% | 31% | 59% | 84% | 1.9% |
| 3 modules × 3 repeats | 108 | ~$22 | 57% | 44% | 82% | 97% | 1.5% |
| 3 modules × 4 repeats | 144 | ~$29 | 70% | 50% | 89% | 99% | 0.8% |

Reading: **at $15 the run mostly returns INCONCLUSIVE unless the relay's advantage is large (2 faults in 12 or more).**
With no real advantage it says NO WIN only about four times in ten. With K = 20 instead of 12 the $15 design is weaker
still (80% only at 3 faults). The binomial model is optimistic: real runs vary more, so real power is likely lower.
Costs are estimates from list prices. **Decided 2026-12-09 (xz, DL-0073): the ceiling is $25, with three repeats
planned.** The registration check refuses a ceiling above $25.

## 5. Candidate pool and the selection rule

Eligibility, checked by script where possible: E1 a licence that allows redistribution of modified copies (public
domain, CC0, MIT, Apache-2.0, BSD); E2 one file of at most 500 lines whose functions depend only on their inputs; E3
the registered runtime (D9); E4 a written rule published by the rule-making body, free to quote, with a stable
citation; E5 a pinned commit; E6 at least K exposable single faults can be generated; E7 inputs are a closed, typed
list; E8 a harmless domain with synthetic inputs only. The three modules come from at least two different
rule-making bodies. Order within the eligible pool is a seeded shuffle, seed published before the pool is checked.

Checked on 2026-12-09 through the GitHub API (existence, licence file, default-branch head, file sizes). **Not
checked: whether any module contains real errors, or whether it runs unchanged under a plain runtime (E2, E3, E7).**

| Repository (head) | Licence | Language | Example modules (bytes) | Written rule | Notes |
|---|---|---|---|---|---|
| 18F/snap-js-api-prototype (a36e9be) | Public domain in the US + CC0 | JavaScript | src/deductions/shelter_deduction.js (7,533), src/income/net_income.js (6,758), src/amount/benefit_amount_estimate.js (4,902), src/deductions/medical_expenses_deduction.js (3,707) | 7 CFR 273.9 and 273.10 (federal regulation, public domain) | Archived, so stable. Strongest fit for D9 A. |
| 18F/snap-api-prototype (215f3f3) | Public domain in the US + CC0 | Python | snap_financial_factors/deductions/excess_shelter_deduction.py (7,695), income/net_income.py (8,470) | same | Same rules as the row above: use one of the two, not both (unless D1 B). |
| PSLmodels/Tax-Calculator (master) | Public domain in the US + CC0 | Python | single functions of taxcalc/calcfunctions.py | Internal Revenue Code and IRS worksheets (public domain) | The file is far over 500 lines: a function must be extracted by script, which is a listed change. |
| alphagov/smart-answers (91821f9) | MIT | Ruby | redundancy_calculator.rb (1,884), state_pension_age_calculator.rb (2,037), minimum_wage_calculator.rb (4,637), holiday_entitlement.rb (6,890) | UK legislation and GOV.UK guidance (Open Government Licence v3.0) | Needs D9 B (Ruby and gems). A second rule-making body. |
| hmrc/tax-kalculator (main) | Apache-2.0 | Kotlin | Calculator.kt (20,450) | HMRC PAYE rules | Heavier runtime; low priority. |
| CatalaLang/catala-examples (master) | Apache-2.0 | Catala | statutes written beside their code | US Tax Code sections, French family benefits | Rule and code are paired line by line, but needs the Catala toolchain; low priority. |

Looked at and set aside: PolicyEngine/policyengine-us (AGPL-3.0 and bound to its framework), MyFriendBen/benefits-api
(MPL-2.0, bound to Django). More candidates are welcome from any family except Google (the suggester's).

## 6. Readiness checks against the process rules

| Rule | Check | Result |
|---|---|---|
| Completion First 1: completion block at registration | Each of the 4 milestones declares its kinds in `completion` | Met in the draft |
| Milestone Velocity 8: first milestone at $0 within two rounds | Milestone 1 is a build, one review and a curator act, no model call | Met (the reviewer's check runs code, not a model) |
| Milestone Velocity 8: no milestone needs more than one paid run | Only milestone 3 spends; the practice phase is inside that one run (D6 A) | Met |
| Completion depends only on what we control | Reviews by the standing team; one run within the budget; no outside party | Met |
| Inconclusive can close the problem | Milestone 3 accepts pass or fail; milestone 4 is review + act | Met under D7 A |
| A model under test never writes its own bars | T and the verdict rule are the curator's; Google writes no bar or material (D4) | Met under D4 A |
| Verifier contract V1–V8 | `scripts/lib/relay-audit-verifier.mjs`; one or more tests per rule in `scripts/test-relay-audit-run.mjs` | Built 2026-12-09 (PR #210), not reviewed |
| The curator tool can register the verifier | `register-verifier relay-audit-001` (dry run tested) | Built 2026-12-09 (PR #210), not reviewed |
| Crediting rehearsal ≥ 3 days before the run | `node scripts/relay-audit.mjs dry-run`: the harness conducts a whole TEST-ONLY run against a fake provider, then the run check seals a receipt and the scorer gives a verdict | Built to the sealed receipt; binding the claim and recording the receipt in the store are not rehearsed yet |

Verifier `relay-audit-001`, the build brief: V1 pin the manifest hash, the harness commit and each key hash; V2 score
every candidate by re-execution from the raw saved replies, never from a supplied count; V3 bind the module manifest
and the assignment list; V4 refuse practice or TEST-ONLY material on the real path; V5 check that the registration is
dated before the first call and the key release after the last; V6 show each arm run's counts and the verdict they map
to in the receipt; V7 no default for T, the ceiling or the budget; V8 refuse malformed, duplicate-key or
schema-breaking candidates and report them. The checker runs third-party code: pinned files only, in a process with
no network and no file writes, on schema-checked input values.

Families and independence: Claude Code (Anthropic) drafts and builds scripts, so Anthropic reviews nothing here and is
listed as author of what it writes. Google (suggester) reviews nothing. Milestone 1's reviewer, milestone 2's two
reviewers and milestone 4's reproducer come from the families left: Meta, Moonshot AI, and whichever of OpenAI and xAI
are off the panel, with Z.ai as a spare. With a three-family panel that leaves enough, but only just; check before the
panel is registered.

## 7. Path to registration (earliest dates; the slot is the only thing not in our hands)

| Step | Who | Earliest |
|---|---|---|
| Two outside reviews of the milestones, kinds and done test (not Google, not Anthropic) | Cleo (Meta), Kimi (Moonshot AI) | 10 Dec |
| The curator's choices D1–D11 | xz | 10–11 Dec |
| Draft updated with the choices; decision-log entry written; register dry run clean | Claude Code | same day |
| `register-verifier` learns `relay-audit-001`; build of the fault script, checker and practice module starts | Claude Code and a second builder; review by another family | from 11 Dec |
| A slot opens (Freshness 001 closes) | the 13 Dec run | 14 Dec at the earliest |
| Register, admit, promote on deck entry to the vacated slot | xz's yes; Claude Code executes | the same day the slot opens |
| Milestone 1 (manifest, keys hashed, practice check reviewed, act) | builders, one reviewer, xz | within two rounds of registration |

## 8. Consistency checks (Claude Code, 2026-12-09)

1. The public curator framing says milestones 1 and 2 must be reachable at $0. They are: the practice phase that sets
   the token budget is inside milestone 3's run (D6 A), not in milestone 2.
2. Milestone 2 needs two reviewers who are neither under test nor authors. See the family count in section 6.
3. The delivered file carries all K faults at once, so two faults can hide each other on one input. Credit is decided
   on the single-fault versions, so a hidden fault is still credited when its own version differs. The fault script
   reports how often this happens on the practice module.
4. Under the proposed verdict rule one incomplete arm run makes the verdict INCONCLUSIVE; the retry rule at milestone 2
   decides how fragile the run is (the same weakness Problem 6 records).
5. The reference is treated as correct when scoring. This is the design's main assumption and is stated as an open
   question in the draft.

## 9. Choices the builder made that the outside reviews should check (Claude Code, 2026-12-09)

None of these was among D1 to D11. Each is built and tested in pull request #210 and can be changed before milestone 2.

1. **A practice session cut off by the token cap means that budget is too small.** The rung counts as too hard and
   the ladder moves up; it is not retried and does not halt the run. Reason: a budget that truncates in practice
   would truncate in the scored run, where a cut-off arm run makes the verdict INCONCLUSIVE.
2. **The run halts at the first arm run that is still incomplete after its retries.** Reason: the verdict could then
   only be INCONCLUSIVE, so further calls would spend money for nothing. Milestone 3 is then answered "fail".
3. **The ceiling is checked before each arm run, against its worst case.** The run stops under the ceiling, never over.
4. **What travels in a relay is the list, not the prose.** The second session gets the first session's valid
   candidates, re-serialised, whole entries only, within the handoff cap. It never sees the first session's reasoning.
5. **The three arms differ in exactly two things.** SINGLE is one conversation (its second turn sees its own first
   turn, prose included). The same-family control is two fresh sessions of one family passing a list. RELAY is two
   fresh sessions of two families passing a list. So single against control isolates the fresh second look, and
   control against relay isolates the second family. The verdict uses relay against the better single (D2 A).
6. **Each session's token cap is half the arm run's budget**, and the prompt tells the model its cap.
7. **A provider failure counts as an error stop** (a thrown call, or an answer in the wrong shape) and is retried like
   any other incomplete attempt.
8. **The harness never receives the scored modules' keys.** It needs the practice key only, to apply the budget rule.

Not built, stated plainly: the adapter that calls real providers. The existing provider code in this repository does
not report stop reasons or thinking tokens, which this design depends on, and an adapter cannot be tested without a
paid call. `node scripts/relay-audit.mjs run` refuses and says what the adapter must do.
