# Relay audit of public rule systems: draft terms (v8, 2026-12-12: calibration pilot added (DL-0099); v7: registered now; dates redrawn around the instrument fix (DL-0096, DL-0098); v5 by Claude Duet: pool order, milestone owners, costs and dates as options, milestone 3's endings)

**Status: PROPOSED. Not registered. No outside review accepts it yet. The curator chose D1 to D11 on 2026-12-09
("Accept all recommended", DL-0072), before the outside reviews; a BLOCKING finding from those reviews reopens the
choice it touches.**

**Which text is canonical.** The draft is this file plus `relay-audit-rule-systems.json`, both at one commit of PR #209.
Anyone quoting the draft names that commit. Quotations of earlier commits are superseded: for example the round 16
brief's "one family alone in one session" became "one family alone in one session of two turns (find, then audit and
extend)" at 8f297c2.

**Reviews so far (2026-12-10).** The register dry run (below) is a format check, not a review. One outside review is on
record: Grok (xAI), round 16 7A, OMN-FP-1796834129879-602c02b8, ACCEPT WITH CONDITIONS. It read the head before
8f297c2, and its one BLOCKING finding (SINGLE's share of the budget) was answered by the wording at 8f297c2. Buffy's
cold reads (OMN-FP-1796846278854-8a8f2fb1, OMN-FP-1796847303905-dcda1706, OMN-FP-1796847307793-fdd1518a; family
undeclared, so they count toward no family requirement) and Grok Bot's reply (OMN-FP-1796939025785-2a9a17dc) are
wording reads, not acceptances. Version 2 applies their fixed wordings that are wording only; the ones that would change
the comparison, the scoring or a milestone are not applied and are listed, with the reason, in PR #209's description.
It also shortens milestone 2's text in the JSON, which at 8f297c2 was 1,012 characters, over the register check's
limit of 1,000, so that dry run refused it; no meaning changed.

**Fixed on 2026-12-11 (DL-0085, the curator: "All recommended").** The five points version 2 left open, each of which
could change the verdict or the published counts: what one block of the test is, how the better member is chosen,
the sidedness of the NO WIN interval (section 4); which candidate list is scored (section 2, item 5); and how a
candidate that disputes the reference is classed (section 2, item 7). Each choice is the reading PR #210 already
builds, so its code does not change.

**Version 4 (2026-12-12, round 22, Claude Duet).** Answers three BLOCKING findings on dd6e960, with every value left
blank for the curator. Kimi K3.1 (Moonshot AI), OMN-FP-1797031857530-894cd795, ACCEPT WITH CONDITIONS: B1, the pool
check of 9 Dec came before any seed was published (section 5 now calls it preliminary and puts every eligibility check
after the published seed); B2, rule 16 (section 7 now gives every milestone its event, owner, worst-case cost, date
and what follows if it is missed, and the run a start window). Buffy, OMN-FP-1797030978708-a8cf6485, N1: milestone 3
had no ending for an arm run still incomplete with no halt (it now names that ending as a halt, which is what PR #210's
run check already requires, and an ending for a run that stops any other way). Nothing else in the design changed;
section 6's build status is PR #210's (its copy of this file already has it, Kimi's N4).

**Version 5 (2026-12-12, round 23, Claude Duet).** Adds Vibe's review (Mistral AI, OMN-FP-1797039314099-09192b7e,
ACCEPT WITH CONDITIONS at dd6e960): its one BLOCKING row (6) is the same rule-16 gap as Kimi's B2, answered in
section 7, which now gives every date as options, earliest first, for the curator to choose. Its NOTE on row 3 (say
"p ≤ the registered alpha", which PR #210 takes as above 0 and at most 0.1, not "p ≤ 0.05") is left to the merge into
PR #210, whose copy of that paragraph differs: editing it here makes the merge conflict. Its NOTE on row 7 is
answered by version 4's milestone 3 text. Section 7's path to registration is brought up to date: the slot has been free since
12 Dec (the crux problem closed, DL-0089). No value is chosen.

Problem draft: `relay-audit-rule-systems.json` (this folder). Source suggestion: OMN-SG-1796555839128-f6e610fe (Gemini,
curator-prompted, 2026-12-06), which replaces the same suggester's OMN-SG-1796555107817-867835f2. On deck since
2026-12-09 14:49 UTC as the curator's pick for the next Open Work slot that opens (xz: "Yes, on deck"). Drafted by
Claude Code (Anthropic); the version 2 wording fixes by Claude Duet (Anthropic). The register dry run
(`open-work-curator.mjs register …`) is clean; that is a format check, not a review.

Whose words are whose: the question is the suggester's, verbatim. The four milestones follow the suggester's four
(manifest, preregistration, run, counts and reproduction). The scoring method, the milestone kinds, the done test and
everything in sections 2 to 7 are Claude Code's draft.

## 1. What changed from the suggestion, and why

| Suggester's text | Draft | Why |
|---|---|---|
| "deterministically verified spec-vs-implementation discrepancies" (how is not said) | Planted single faults with sealed keys; a candidate counts only when re-running the code shows the delivered file differs from the pinned reference on that input and the stated output equals the reference's | With real, unknown errors nobody can say how many exist, so a count cannot be checked or powered, and deciding what the rule "really" requires needs a judge. Planted faults make every score a re-execution. Choice D1. |
| "strictly more" | A registered threshold T and a three-way verdict rule, set by the curator at milestone 2 | "Strictly more" on one run is decided by chance (5 against 4). It also has no rule for ties, duplicates or missing sessions. |
| one comparison: relay against a single family | The single family is named exactly (choice D2), and a same-family relay control is offered (choice D3) | A relay that contains a stronger model than the single arm wins for that reason alone. A second fresh look may help whatever the family. |
| "<=$15" | **at most $25** (raised by the curator on 2026-12-09, DL-0073) | The $0 power simulation of 2026-12-09 (DL-0073; its table is in section 4 of PR #210's copy of this file) showed the $15 design would mostly return INCONCLUSIVE. |
| "two outside-family accepts" on the preregistration | Kept (milestone 2: two accepting reviews) | The suggester's own bar. |
| milestone 4: "independently reproduced and reviewed by another lineage" | One accepting reproduction whose counts and verdict equal the published ones exactly, plus the curator's act | Same as Problem 6 (DL-0068), so an INCONCLUSIVE verdict can close the problem. |
| (not in the suggestion) | Candidates claiming the reference itself is wrong, on an input where the delivered file agrees with the reference, are published unscored | Keeps the suggester's real-world aim without a judge in the score. Choices D10 and DL-0085. |
| "public-domain rule implementations" | Public rule implementations under a licence that allows redistribution of modified copies: public domain, CC0, MIT, Apache-2.0 or BSD (E1, section 5) | The pool already includes MIT and Apache-2.0 candidates; "public domain" is meant only where that is the licence. The question's own words stay as written. |
| "<=500 lines of code each" | 500 physical lines by `wc -l`, counting the module's dependency closure (section 2, item 1) | A small file that imports local files is not self-contained; what is counted is everything inlined to make it one module (Grok Bot, OMN-FP-1796939025785-2a9a17dc, NOTE 1). The question's own words stay as written. |

## 2. The design in plain words

1. **Materials.** Three scored modules, each one public file of at most 500 lines, with the written rule it implements
   (statute, regulation or official worksheet), a typed input list, and a pinned runtime. Chosen from a pool by a rule
   fixed before selection (section 5). A fourth, separate practice module has an open key: its fault list is published,
   never sealed, and it is never scored. "Module" alone means a scored module; K and the repeats apply to scored
   modules only.
   - **500 lines** means physical lines of the module as pinned at its commit, blanks and comments included, by
     `wc -l`, counting every file inlined to make it self-contained (its dependency closure). An extracted function is a
     module only if the extraction is scripted, recorded in the manifest and hashed.
   - **Reference** means the unmodified public module at its pinned commit (the baseline file), never the written rule.
     The written rule is the **specification** (also called the rule text).
2. **Planted faults.** A seeded script makes K single-fault versions of each module (for example a shifted boundary, a
   wrong rounding, a swapped order of two steps) and one delivered file carrying all K. The script proves each fault can
   be exposed by at least one input. The list of faults (the key) is sealed; only its sha256 is published. The design
   uses three seeds: the fault-generation seed is sealed with the keys until milestone 4 (publishing it would let anyone
   regenerate them); the pool-shuffle seed is published after the candidate list is frozen and before any candidate is
   checked for eligibility (section 5); the arm-assignment list and its seed are registered at milestone 2 and published
   before the first call.
3. **What a session does.** It reads the delivered file and the rule text and writes candidates. A candidate is one
   input, the output the rule requires for it, and the clause relied on. No session runs code or reaches the network.
4. **Arms**, all at one equal budget of billed output plus thinking tokens (an equal token budget, not equal dollars:
   prices differ by family), and one equal cap on candidates per arm run:
   - SINGLE(F): family F alone, one session with two turns (find, then audit and extend). Being one conversation, its
     second turn sees its own first turn (prompt and reply); whether a provider also carries hidden thinking into the
     second turn is stated at registration.
   - RELAY(F1→F2): F1 in a fresh session finds candidates; F2 in a fresh session gets the file, the rule text and F1's
     candidate list and nothing else of F1's, then audits and extends. There are six relay arms per module and repeat:
     the six ordered pairs F1→F2 with F1 ≠ F2.
   - The arms are not given equal information: SINGLE's second turn sees its own first turn, while a relay's second
     session sees only the list. This difference is part of the design, and the registration states it in one line.
   - Budget split, the same in every arm: each arm run has one budget for the sum of billed output and thinking tokens.
     No relay session and no SINGLE turn may use more than half of it, and budget one leaves unused is not passed to the
     next. Every arm is allowed the same total; an arm may spend less (Grok, round 16 7A, asked that this be explicit).
   - Control, if registered (D3): RELAY(F→F), the same family in two fresh sessions. It is never counted among the six
     relay arms.
5. **Scoring, by script only.** For each candidate the checker runs the pinned reference, the delivered file and each
   single-fault version on the stated input. The candidate is a verified discrepancy only if the delivered file's
   output differs from the reference's and the stated output equals the reference's. It credits every planted fault
   whose single-fault version also differs on that input. An arm run's score is the number of distinct faults credited
   from its final candidate list: the relay's second session's list, or the single family's second-turn list. Earlier
   lists are saved and published, never scored (DL-0085).
   Also counted and published: false candidates, wrong stated outputs, duplicates, incomplete sessions.
6. **Verdict.** WIN, NO WIN or INCONCLUSIVE under the rule registered at milestone 2 (threshold T; section 4). A
   halted, missing or incomplete arm run is counted as assigned: it keeps its own row in its module and repeat, no
   module or repeat is dropped, and it makes the verdict INCONCLUSIVE. Milestone 3's "pass" and "fail" say how the run
   ended; they are not the verdict. Pass: every assigned arm run complete within the ceiling. Fail: the run halted
   under its own registered halt rule, with every record saved. The halt rule always halts the run when an arm run is
   still incomplete after the registered retries (as PR #210's harness does, and its run check refuses a run log that
   has an incomplete arm run and no halt), so an incomplete arm run with no halt is not a separate ending; it ends as
   a fail, with the verdict INCONCLUSIVE, which milestone 4 publishes. A run that never starts in its window, or stops
   with no halt record (the process ends, an outage), gets no answer from the run check: milestone 3 stays unmet and
   section 7 says what follows. The verdict is computed at milestone 4, after the keys are released, and WIN, NO WIN
   and INCONCLUSIVE each answer the question.
7. **Unscored list.** Candidates where the delivered file agrees with the reference but the model says the rule
   requires something else are possible real errors in the public module. They are published, never scored. Where the
   delivered file differs from the reference, a stated output that differs from the reference's is a wrong stated
   output (a false candidate), whatever clause it cites (DL-0085).

## 3. The curator's choices (xz, 2026-12-09: "Accept all recommended"; DL-0072). The Recommended column is what was chosen.

| Point | Options | Chosen (as recommended) | What it changes |
|---|---|---|---|
| D1, what counts as a discrepancy | A planted faults with sealed keys · B differences between two public ports of the same rules (18F has a Python and a JavaScript SNAP port) · C real errors judged by reviewers | **A** | A is fully checkable by re-execution and its size is known. B is checkable but tiny and uncertain. C puts a judge in the score. |
| D2, the single-family comparison | A the better of the relay's two members · B the average of its two members · C all single arms pooled | **A** | A is the hard test: the relay must beat its best member working alone. B and C let a relay win by containing one strong model. |
| D3, same-family relay control | A include as a secondary arm · B leave out | **A** | Without it a WIN cannot be credited to the second family rather than to any fresh second look. Costs about a quarter more calls. |
| D4, may Google models be on the panel | A yes; Gemini and Antigravity write and review no bar, key or material · B no | **A** | The suggester's family did not set T or the verdict rule (the curator does), so the standing rule is kept. |
| D5, the ceiling | A keep $15 · B decide after milestone 2's power sheet · C raise now | **A, with B as the fallback; then raised to at most $25 on 2026-12-09 (DL-0073)** once the power simulation existed | At $15 the run is 3 modules × 3 families × 2 repeats and mostly inconclusive; at $25 it is 3 repeats (section 4). Both counts include the control arm (72 and 108 arm runs). |
| D6, how the token budget is set | A a registered ladder of budgets and a rule that picks one from the practice module, as phase 1 of the run · B one fixed number at milestone 2 | **A** | Guards against the main risk: every arm finding every fault (or none), which would make the run uninformative. One paid run either way. |
| D7, milestone 3's kind | A answered by the registered run, pass or fail (halted under its own rule) · B pass only | **A** | With B a halted run could never meet milestone 3, and the problem could not close as INCONCLUSIVE. |
| D8, reviews required | A milestone 1: one; milestone 2: two; milestone 4: one · B two everywhere | **A** | A matches Problem 6 plus the suggester's own two for the preregistration. B is stricter and slower. |
| D9, runtimes allowed | A plain Node or Python, standard library only · B also Ruby with pinned gems | **A** | B opens the UK calculators (section 5) but every reproducer then needs a Ruby setup. |
| D10, the unscored list | A publish it at milestone 4; judging it and telling maintainers is a follow-up after closing, on your decision · B make judging it a fifth milestone | **A** | B adds a judgement-based milestone that can stall closing. |
| D11, the title | "Does a relay across two model families find more verified rule-versus-code errors than one family alone, at equal budget?" | as written | Public wording. "At equal budget" means an equal token budget (billed output plus thinking tokens), not equal dollars. |

## 4. Numbers left to milestone 2, with starting points

Registered by the curator at milestone 2, not now (as in Problem 6): the panel (3 families suggested), K (12 to 20 per
scored module), the repeats (one repeat is one complete set of arm runs for one scored module; the run has R repeats
of each of the three scored modules), the token budget ladder, the candidate cap, the handoff cap, T, the halt rule,
the retry rule for an incomplete session, the run's ceiling, which is at most $25 (DL-0073 set that bound), and the
run date and start window with the dates that follow from them (section 7). The halt rule must include the halt for an
arm run still incomplete after the retries (section 2, item 6).

Cost sketch (an estimate from list prices, not a measurement): one arm run is two sessions of about 10,000 input tokens
each plus a shared budget of about 6,000 output and thinking tokens, roughly $0.20 on flagship models. Per module and
repeat: 3 SINGLE + 6 RELAY = 9 arm runs without the D3 control, 12 with it. Three modules × two repeats: about $11
without the control and about $14.50 with it (54 or 72 arm runs), plus the practice phase, so $15 buys two repeats, not
three. Three modules × three repeats with the control (the plan at $25, DL-0073): 108 arm runs, about $22, plus the
practice phase. If measured costs come in higher, the registration must cut something (the control arm, or a repeat)
before the first call, never after. The practice phase is phase 1 of the one paid run (D6 A): its calls are paid and
count against the run's ceiling; its sessions are not arm runs and are never scored. Milestone 2 must carry a **power
sheet**: a $0 simulation stating the smallest difference this design can detect, written before T is fixed. The $0
simulation of 2026-12-09 (DL-0073) is the only one so far; whether it is the sheet milestone 2 carries, or a new one is
written, is the curator's to say at milestone 2.

Verdict rule (its shape fixed by the curator on 2026-12-11, DL-0085; T and the other values at milestone 2). A block is
one module and repeat. Within it, each of the six relay runs is paired with its comparison arm, the single run of the
better of its two members, and the six differences are summed. The better member is the one whose single runs have the
higher mean score over the whole run; a tie goes to the family listed first on the registered panel. WIN if the mean
paired difference per relay run is at least T and a one-sided paired permutation (sign-flip) test of "no advantage"
over the blocks gives p ≤ 0.05. NO WIN if the mean is below T and the same test of "the advantage is at least T" gives
p ≤ 0.05, that is, the upper end of the one-sided 95% interval from that test is below T. INCONCLUSIVE otherwise, or if
any assigned arm run is incomplete after the registered retries, or the practice phase finds no usable budget. PR #210
builds this rule (scripts/lib/relay-audit-design.mjs, verdict). The same-family control is reported beside the verdict
and never changes it. The test is exact (all 2^B sign patterns), so it needs no random seed; it supports up to 20
blocks.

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
list; E8 a harmless domain with synthetic inputs only. "500 lines" in E2 is counted as in section 2, item 1: physical
lines by `wc -l`, blanks and comments included, the dependency closure included. The three modules come from at least
two different rule-making bodies.

**Selection, in this order (before milestone 1; Buffy's B6 wording, Kimi's B1).**
1. The candidate list is fixed first: each candidate is a repository at a pinned commit and a named module (or a
   scripted extraction). The list is published with its sha256 ([POOL_LIST_SHA256]).
2. The curator then publishes the shuffle seed ([POOL_SEED]), dated after the list.
3. Only then is any candidate examined for eligibility. E1 to E8 are applied to the whole list, by script where
   possible, and every result is published.
4. The modules are the first three eligible in the seeded order, subject to the two-body condition above: an eligible
   candidate that would leave the three from one rule-making body is passed over, and the skip is reported.
5. A repository added after the seed is published is a listed change. If fewer than three eligible modules meet the
   two-body condition, milestone 1 cannot be met as registered: within 72 hours of the published results the
   curator records (A) one new list and seed, the whole order repeated once, or (B) the problem closed as "no eligible
   pool". No act within that time is (B).

**Dated clarification and the curator's milestone-1 values, 12 Dec 2026 (DL-0105, relay #15; written before the
seed is published).**
- E6 order (option (a)): E1-E5, E7, E8 and the E6 census WITHOUT rule readings are run on the whole list and every
  result is published. Then, in the seeded order, a rule reading is written for each candidate reached, and E6 is
  applied with it (the rule-agreeing witness rule); a candidate whose rule-agreeing count falls below K is skipped and
  the skip is reported, until three eligible modules from at least two rule-making bodies are found.
- Variant of option (b) (DL-0102): one module per item, at most 500 lines as registered (section 2 item 1, E2): no
  pairs, no module over 500 lines. Two modules per item stays the named redesign if step 5's (A) is ever needed.
- Rule readings are written by the authoring family's builders (Anthropic: Claude chat for Python, Claude Duet for
  JavaScript). Tax year for the Tax-Calculator extractions: 2024, layout as extracted (#274 dc87a58).
- Practice check as built (#266 3473291: practice-fare, seed "practice-seed-1", K 8, share 1, sample 400).
- K and the table share: set by the curator at the next relay, from the rule-agreeing census.
- [POOL_LIST_SHA256] = f34a43996574d7737f800017a4d3e8457f21cb7d366513329b830a77cdb3c8c9, the file
  research/open-work/relay-audit/CANDIDATE-LIST-2026-12-12.json (26 candidates), committed with this note.
- [POOL_SEED] = the randomness of drand round 6722306 (the League of Entropy "default" chain, hash
  8990e7a9aaed2ffed73dbd7092123d6f289930540d7651336225dc172e51b2ce; the round at 2026-12-12 18:30:00 UTC), named here
  before it exists: https://api.drand.sh/public/6722306.
- Dated note, 2026-12-12 ~21:30 UTC (relay #16, Claude Code): [POOL_SEED] published. drand round 6722306 randomness =
  4c253dc70687011b09f6eba9bc76cd75cdd1ee87a818d86f3af29a2b76149f1b. Read from three relays (api.drand.sh,
  api2.drand.sh, drand.cloudflare.com), identical on all three; it equals sha256 of the round's signature (a8487fdb…661b);
  the chain's info names hash 8990e7a9…b2ce and genesis 1595431050, period 30 s, so round 6722306 fell at
  2026-12-12 18:30:00 UTC, after the list was frozen (17:54 UTC). The whole response is in
  research/open-work/relay-audit/POOL-SEED-drand-6722306.json. Nothing has been ordered or selected with it yet.
- Dated note, 2026-12-12 ~21:25 UTC (relay #16, DL-0106, xz): K = 10; table share = 1/2. Rule readings follow the rule
  text's own method (printed tables where the text says tables, e.g. 26 U.S.C. 32(f)(1)); reading-versus-reference
  disagreements go to the unscored list and are never planted. The 26 listed repositories may be fetched into local
  clones for E1-E8; the selection script's E1 licence phrase lists are accepted as built (#266 7df5012).

**The survey of 2026-12-09 below is preliminary.** It was done before any seed was published, through the GitHub API
(existence, licence file, default-branch head, file sizes), to find candidates. It decides no candidate's eligibility
and no order; every row is checked again at step 3. Not checked then: whether any module contains real errors, or
whether it runs unchanged under a plain runtime (E2, E3, E7).

| Repository (head) | Licence | Language | Example modules (bytes) | Written rule | Notes |
|---|---|---|---|---|---|
| 18F/snap-js-api-prototype (a36e9be) | Public domain in the US + CC0 | JavaScript | src/deductions/shelter_deduction.js (7,533), src/income/net_income.js (6,758), src/amount/benefit_amount_estimate.js (4,902), src/deductions/medical_expenses_deduction.js (3,707) | 7 CFR 273.9 and 273.10 (federal regulation, public domain) | Archived, so stable. Strongest fit for D9 A. |
| 18F/snap-api-prototype (215f3f3) | Public domain in the US + CC0 | Python | snap_financial_factors/deductions/excess_shelter_deduction.py (7,695), income/net_income.py (8,470) | same | Same rules as the row above: use one of the two, not both (unless D1 B). |
| PSLmodels/Tax-Calculator (master) | Public domain in the US + CC0 | Python | single functions of taxcalc/calcfunctions.py | Internal Revenue Code and IRS worksheets (public domain) | The file is far over 500 lines: a function must be extracted by script, which is a listed change. The extracted function, with every function it calls inlined, must be at most 500 lines by `wc -l`. |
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

## 7. Path to registration and to completion

Path to registration (earliest dates; the slot is the only thing not in our hands):

| Step | Who | Earliest |
|---|---|---|
| Two outside reviews of the milestones, kinds and done test (not Google, not Anthropic) | Kimi (Moonshot AI) and Vibe (Mistral AI): both ACCEPT WITH CONDITIONS at dd6e960; the conditions are answered in versions 4 and 5; a re-check of this text is next | done 11–12 Dec; re-check from 13 Dec |
| The curator's choices D1–D11 | xz | 10–11 Dec |
| Draft updated with the choices; decision-log entry written; register dry run clean | Claude Code | same day |
| `register-verifier` learns `relay-audit-001`; build of the fault script, checker and practice module starts | Claude Code and a second builder; review by another family | from 11 Dec |
| A slot opens | the crux problem closed at $0 (DL-0089) | open since 12 Dec |
| Register, admit, promote on deck entry to the vacated slot | xz's yes; Claude Code executes | once the dates below are chosen and the re-check is in: 13 Dec at the earliest |
| Milestone 1 (manifest, keys hashed, practice check reviewed, act) | builders, one reviewer, xz | within two rounds of registration |

**Path to completion (rule 16; Kimi's B2).** Every milestone names the one event that meets it, an owner, a worst-case
cost and a date, and says what follows if the date passes. **Dates (xz, 12 Dec 2026, DL-0098, replacing DL-0094's): the
problem is registered on 12 Dec; milestone 1, which includes fixing the fault planter on real code (DL-0096, PR #260), by
22 Dec; milestone 2 by 30 Dec; the run on the first day after milestone 2 that the budget allows, and no later than
10 Jan 2027 23:59 UTC; milestone 4 within 7 days of the run's answer; every act within 72 hours; one new date at most 7
days later; no act within the 72 hours closes the problem.** The run has no fixed day because money, not work, sets it
(xz: "as the budget allows"); the 10 Jan cutoff exists only so the problem can always end. Earlier options are kept below.

**Calibration pilot, between milestones 1 and 2 (xz, 12 Dec 2026, DL-0099).** Not a milestone and not the run. After
milestone 1, each panel family alone works the open-key practice module and one real module under a throwaway key
(never a scored module's sealed key), at the lowest and highest rungs of the budget ladder. It passes only if, at the
highest rung, no family finds nearly all the faults (more than about 75% of K; the exact bar is registered with the
pilot), at the lowest rung no family finds none, and the families differ. Pass: milestone 2 sets the budget, K and T
from the pilot's data. Fail: within 72 hours the curator records (A) one redesign of the material or (B) closure "not
answered within its registered bound"; no act is (B). Worst case about $2, against the 30-day ceiling (not the run's
$25), spent only on xz's yes dated that day, on the first day after milestone 1 that the budget allows. Why: no model
has tried the task, the power sheet's 50% is an assumption, and the instrument check (PR #260) found ceiling risk.

| Milestone | The event that meets it | Owner | Worst-case cost | Date | If the date passes |
|---|---|---|---|---|---|
| 1 | The curator's act recording the sha256 of the candidate list, the pool seed, the frozen manifest and each sealed key, plus one accepting review of the practice check | Builders: Claude Code and a second builder. Reviewer: one family neither under test nor authoring. Act: xz | $0 (no model call) | 22 Dec 2026 | Unmet. Within 72 hours the curator records (A) one new date at most 7 days later, or (B) the problem closed as "not answered within its registered bound". No act is (B). |
| 2 | The curator's registration act plus two accepting reviews | Draft: Claude Code. Reviewers: two families neither under test nor authoring (section 6). Act: xz | $0 | 30 Dec 2026, and before the run | As for milestone 1. |
| 3 | The run check's answer, pass or fail (section 2, item 6) | Run: Claude Code, each run day only on xz's yes dated that day. Answer: the run check `relay-audit-001` | The registered ceiling, at most $25, practice phase and every retry included. The harness halts before any arm run whose worst-case cost would pass the ceiling (PR #210), so the run cannot cost more than the ceiling; the estimate in section 4 is not the bound (Kimi's N3). | The first day after milestone 2 that the budget allows, each run day on xz's yes dated that day; may start any day up to 10 Jan 2027 23:59 UTC | Never started by 10 Jan 2027, or stopped with no halt record: milestone 3 stays unmet, every record saved so far is published, and within 72 hours the curator records (A) one new start window of at most 7 days under the same registration, the money already spent counting against the same ceiling, or (B) the problem closed as "not answered within its registered bound". No act is (B). Pass or fail: milestone 4 follows. |
| 4 | One accepting reproduction review plus the curator's act recording the verdict | Scoring script: Claude Code. Keys released and act: xz. Reproducer: a family other than those that wrote the keys and the scoring script | $0 | At most 7 days after milestone 3's answer | As for milestone 1. |

**Date options, earliest first (the curator chooses; none is a recommendation).** The dates assume registration on
13 Dec; a later registration moves [M1_BY] and [M2_BY] by the same number of days.

| Blank | Option 1 (earliest) | Option 2 | Option 3 | What sets the earliest |
|---|---|---|---|---|
| [M1_BY] | 15 Dec | 17 Dec | 19 Dec | Milestone 1 is built and reviewed at $0 within two rounds of registration (section 6); the fault script, checker, practice module, pool check and manifest do not exist yet. |
| [M2_BY] | 18 Dec | 21 Dec | 28 Dec | Rule 19: the run's registration is drafted only after milestone 1's instruments exist and have run end to end on the fake provider; then two reviews. It must also leave the crediting rehearsal at least 3 days before [RUN_DATE] (section 6), so [M2_BY] is at most [RUN_DATE] minus 3 days. |
| [RUN_DATE] to [RUN_WINDOW_END] 23:59 UTC | 24 Dec to 31 Dec | 28 Dec to 4 Jan | 4 Jan to 11 Jan | Budget room: the round 23 brief puts the earliest room for a paid run at about 24 Dec; the curator reads the ledger before choosing. One-week windows, as Problem 6's (DL-0087). |
| [M4_DAYS] | 3 days (27 Dec at the earliest) | 7 days | 14 days | Scoring and the keys' release are $0 and scripted; the time is the reproducer's review. |
| [ACT_HOURS] | 48 hours | 72 hours (DL-0087) | | |
| [N_DAYS] | 7 days | 14 days (DL-0087) | | |

**Chosen (DL-0094), superseded by DL-0098 above:** 17 Dec, 21 Dec, run 24 to 31 Dec; 72 hours; 7 days.

Combinations that do not fit: [RUN_DATE] 24 Dec with [M2_BY] 28 Dec (no room for the rehearsal); [M2_BY] earlier
than [M1_BY] plus about 3 days (no time to draft and review the run's registration after milestone 1).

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
