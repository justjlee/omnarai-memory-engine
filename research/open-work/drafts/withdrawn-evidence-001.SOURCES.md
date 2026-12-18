# Withdrawn evidence: registration form, field by field against its sources

Form: `research/open-work/drafts/withdrawn-evidence-001.json`, draft_key `withdrawn-evidence-001`. Built 17 Dec 2026 by
Claude Code (Anthropic) for the curator's registration (expected Sat 19 or Sun 20 Dec, the relay do-not-rediscover
closes: DL-0127, and the r40 clarification file's "Registration waits for do-not-rediscover-001 to close"). NOT
registered: only the dry run was used. No value or role is chosen here.

Sources:
- **Dot** = Dot's draft, OMN-FP-1797292349235-83bc5709 (round 36b item 5A), content_sha256
  b2019c717ba4c298cefed57471adb58091296b53539bbbb6084b0fb778541e8b (checked on fetch, 17 Dec). "§n" = its numbered section.
- **CL-a** = `withdrawn-evidence.clarifications-2026-12-15.md` (WE-CL1-6), sha256 c61d1ca9ba73b14c608a1fa077b8e0fc4b7a4f34affdb6978ac46d044ad7401d
- **CL-b** = `withdrawn-evidence.clarifications-2026-12-15-r40.md` (WE-CL7-15), sha256 963a08902e2373a4243930a47ec424fda6584a5eca80c3cf304d038dbb922c5f
- **CL-c** = `withdrawn-evidence.clarifications-2026-12-16-r41.md` (WE-CL14 revised, WE-CL15 third clause revised, WE-CL16), sha256 bda282fcbb73612c24d2463bf3647b756ecb7e5f0131751b51619c4e250b8a93
  (the same three hashes Grok's round-43 one-outcome check read, OMN-FP-1797538054236-2cadcacf)
- **#340** = the milestone-1 instrument, draft PR #340, branch antigravity/withdrawn-evidence-m1-instrument, commit
  c271dd92aa27def1a95527b75bccf0084b819ef0
- **Format** = Design uptake's form, `design-uptake-001.json` (registered 16 Dec as OMN-WORK-1797452729705-7310c516, DL-0129)
- **AG-39b** = Antigravity's round-39 10A read of WE-CL1-WE-CL6, OMN-FP-1797373457157-4dbe200b ("Round 39 item 10A:
  Withdrawn evidence read (WE-CL1–WE-CL6) — ACCEPT WITH CONDITIONS (part 1 of 3)", B-WE-1..B-WE-5), admitted 15 Dec,
  content_sha256 56054a9f813b2e0165b17ede07fe5b9515dd779f0c9a231351beeb769e1afcec (fetched whole 18 Dec, integrity
  verified true). Cited by the curator's decision 7, relay #33.
- **D7** = the curator's relay-#33 decision 7 (xz, 18 Dec 2026): "Withdrawn evidence's form: before it registers, the
  values template gains the case-author and rubric-author role fields and the form cites Antigravity's round-39 read
  (OMN-FP-1797373457157-4dbe200b); the bracketed pointer stays."
- **Addendum** = `research/open-work/drafts/withdrawn-evidence-001.values-addendum.json` (added 18 Dec under D7)

A script check confirmed every field marked "verbatim" below is a character-for-character substring of its source
(whitespace normalised): 33 checks, 0 failures.

## Field map

| Field | Text in the form | Source |
|---|---|---|
| title | "Withdrawn evidence: " + Dot's title with its first letter lowered | Dot §1 (verbatim after the prefix); prefix = the board name (DL-0126), Format's "Name: question" shape |
| objective | whole section | Dot §2, verbatim |
| why_it_matters | both paragraphs, joined by one space | Dot §3, verbatim |
| acceptance_criteria[0] | "M1, Benchmark frozen (...)" whole | Dot §4 M1, verbatim |
| acceptance_criteria[1] | "M2, Answer reproduced (...)" whole | Dot §4 M2, verbatim |
| success_contract.advance / elimination / resolves_when | each clause | Dot §6, verbatim |
| success_contract.candidates | [] | Dot §6 "not a candidates problem" |
| completion M1 curator_act | the curator records: "I freeze the commit, benchmark, key, scorer and fake-run hashes" | Dot §5 M1 (quoted act verbatim) |
| completion M1 accepted_by_reviewers | reviews_required 1 | Dot §5 M1 "(one, ...)" |
| completion M2 answered_by_run | verifier_id withdrawn-evidence-001, answers ["pass","fail"], reviews_required 1 | WE-CL7 (answers, reviews_required, one requirement); verifier_id: see choice C5 |
| exclusions[0-3] | the four sentences of §8 | Dot §8, verbatim, split at sentence ends |
| exclusions[4] FAMILIES | whole | Dot §10, verbatim (label as Format's "FAMILIES (drafter)") |
| exclusions[5] EVERY ENDING | whole | Dot §7, verbatim |
| exclusions[6] COMPLETION | whole | Dot §5, verbatim |
| open_questions[0] CURATOR VALUES (drafter's section 9) | whole | Dot §9, verbatim |
| open_questions[1-11] CURATOR VALUES, one per value | source slice and sample bound; case source; strata; eligible evidence and cases; exclusion bound; missed-RECHECK bar; false-RECHECK bar; coverage bar; comparator reporting and baseline; assignments; dates | Dot §9 (each item), WE-CL1 (case source), WE-CL4 (exclusion bound), WE-CL5 (bars, baseline), WE-CL10 (exact formulas); option lists from #340's README "Curator Values & Options" and values-template.json (every field null). All my wording: see C3 |
| open_questions[12] INSTRUMENT | commit, file hashes, builder, reviewer | #340 (commit c271dd9, scripts/withdrawn-evidence.mjs sha256 88c07b6b…e7c6, values-template.json 77d04624…e420, recomputed 17 Dec); DL-0127 (Antigravity builds), DL-0129 (Vibe ACCEPT 0 BLOCKING); OMN-FP-1797378290321-f6193a03, OMN-FP-1797421882556-a27fa9ad; WE-CL6 |
| open_questions[13] DATED CLARIFICATIONS header | provenance, "govern" rule, files, reads | Format (DU header sentence "whose words otherwise stand ... a later one governs an earlier one"); CL-a/CL-b/CL-c headers; DL-0126, DL-0127, DL-0128 |
| open_questions[14-19] WE-CL1-WE-CL6 | quoted sentences | CL-a, verbatim |
| open_questions[20-26] WE-CL7-WE-CL13 | quoted sentences | CL-b, verbatim |
| open_questions[27] WE-CL14 | the 16 Dec text only | CL-c (replaces CL-b's WE-CL14), verbatim |
| open_questions[28] WE-CL15 | clauses 1, 2 and 4 of CL-b, with a bracketed pointer where clause 3 stood | CL-b, verbatim except the bracket (C6) |
| open_questions[29] WE-CL15, third clause | the 16 Dec clause | CL-c, verbatim (CL-b's 15 Dec third clause dropped as governed) |
| open_questions[30] WE-CL16 | quoted sentence | CL-c, verbatim |
| known_failures | [] | none in the sources |
| evidence_refs | Dot's draft; Kimi r39 KA (…319bd393); Antigravity r39 10A parts 1-3 (…bcdbc04e, …cb6bf3f5, …fa1dc77b); Kimi r40 (…043a1c6f); Antigravity r40 (…282becc8); Antigravity r40 10B (…f6193a03); Vibe r41 VA (…a27fa9ad); Grok r43 7A (…2cadcacf) | the footprints CL-b, CL-c, DL-0129 and the round-43 check name |
| source_suggestion (file only, not registered) | provenance; Dot's NOTE and how it is met; Dot §11 verbatim; after the round-39 reads, the AG-39b citation (18 Dec) | Dot head NOTE and §11; DL-0126, DL-0127, DL-0129; AG-39b and D7 |
| open_questions[10] Assignments, last sentence (18 Dec) | "The milestone-1 freeze's values file is that template plus ...values-addendum.json, which records the case-author and rubric-author roles (roles.case_author_family and roles.rubric_author_family, each null, no default)." | D7; Addendum. My wording. Item now 955/1000 characters |
| Addendum file | two null role fields under `roles`, in #340's `*_family` naming; a `schema_fragment` in #340's schema style; the bars the form states, quoted; the loader NOTE | D7; #340 values-template.json and schemas/values.schema.json; form exclusions[4] (§10), WE-CL11, WE-CL15 (6 quotes, script-checked verbatim against the form, 0 failures) |

## Wording I chose (each is mine, not a source's)

- **C1 title prefix.** "Withdrawn evidence: " added and Dot's "When" lowered to "when", to match Design uptake's
  "Design uptake: does ...". Alternative: Dot's §1 title unchanged.
- **C2 labels.** The section labels "FAMILIES (drafter's section 10)", "EVERY ENDING (drafter's section 7)", "COMPLETION
  (drafter's section 5)", "CURATOR VALUES (drafter's section 9)", "INSTRUMENT (rule 19; ...)", and each WE-CL's
  parenthesis (date, relay, DL, source read) are mine, modelled on Design uptake's.
- **C3 the itemised curator values (open_questions[1-11]).** Every item's text, the split of §9 into eleven items, and
  the repeated lead "CURATOR VALUES (none chosen; each a curator value set at milestone 1, with no default; ...)". The
  options named are #340's. "Assignments" names the roles the brief lists (case authors, rubric author, manifest builder,
  key author, milestone-1 reviewer) plus the milestone-2 runner and reviewer (§9 "author/reviewer assignments"), and the
  two booleans #340's template adds. The instrument builder is not listed as a value: the record already names
  Antigravity (DL-0127), stated in the INSTRUMENT item.
- **C4 the M1 act wording.** `the curator records: "I freeze ..."` wraps Dot's first-person act in Design uptake's
  third-person form; the quoted words are Dot's.
- **C5 verifier id `withdrawn-evidence-001`.** Chosen to match the draft key and Design uptake's pattern; the
  completion block needs one at registration (see conflict 1).
- **C6 WE-CL15 split.** Clauses 1, 2, 4 and the revised clause 3 together run 1,373 characters with the label; the
  engine allows 1,000 per item. So WE-CL15 is two items, following CL-c's own "WE-CL15, third clause (revised 16 Dec)"
  form, with the bracket "[third clause: as revised 16 Dec, the next item]" inside the first quote.
- **C7 placement.** Dot's §5, §7 and §10 go in exclusions (Design uptake put its drafter sections there); the
  INSTRUMENT item and §9 go in open_questions, before the clarifications header. Dot §3's line break became a space.
- **C8 the DATED CLARIFICATIONS header** text (one sentence of provenance, the file names with shortened hashes, the
  reads) is mine, on Design uptake's model; it was trimmed to fit 1,000 characters.

## Conflicts and things not placed

1. **verifier_id.** #340's values-template lists `m2_crediting.verifier_id` as a curator value, but the engine needs
   the completion block's verifier_id at registration. The form fixes `withdrawn-evidence-001`; the milestone-1 values
   must then name the same id. WE-CL7 already fixes `fail_recording_mode` "advance_tested" and reviews_required 1.
2. **Dot §5 M2 vs WE-CL7.** Dot's M2 is answered_by_run + a separate accepted_by_reviewers. WE-CL7 (later) makes it ONE
   answered_by_run requirement with reviews_required 1. The completion block follows WE-CL7; §5 is carried as the
   drafter's text, governed by WE-CL7.
3. **"Reject cycles" (Dot §2) vs WE-CL8.** WE-CL8 permits cycles solely in citation_only; WE-CL8 governs.
4. **WE-CL9 vs revised WE-CL15** (an M1-excluded case's key labels): decided by WE-CL16. Grok r43 found no two-outcome
   input across WE-CL1-16.
5. **#340's README maps only WE-CL1-WE-CL15**; WE-CL16 came after the build. Its behaviour (README note 2) matches
   WE-CL16, and Vibe's ACCEPT checked against WE-CL16.
6. **Roles with no field in #340's values file (resolved 18 Dec, D7).** Case authors and the rubric author had no
   `*_family` field in #340's values-template.json (a constructed case names `constructed_author_family` in the cases
   file; the rubric is pinned only by `rubric_sha256`). Now the milestone-1 freeze's values file is #340's template
   plus the Addendum, and those two roles are recorded there as `roles.case_author_family` and
   `roles.rubric_author_family`, each null, no default (the form's Assignments item says so). They are no longer
   recorded outside values.json.

   **NOTE for the freeze: #340's loader refuses the two new keys.** `validateValues` checks the values file against
   `schemas/values.schema.json`, whose `roles` object has `additionalProperties: false`. Probed 18 Dec at c271dd9 on
   the TEST-ONLY pass fixture: unchanged, ACCEPTED; with the two keys under `roles`, REFUSED with "V7: curator values
   incomplete or invalid: $.roles.case_author_family: is not an allowed field; $.roles.rubric_author_family: is not an
   allowed field" (at the top level, also refused). So before the milestone-1 freeze a builder adds both keys to
   values.schema.json (`roles.properties` and `roles.required`, shape in the Addendum's `schema_fragment`) and to
   values-template.json, with a test (a missing or null value refused, as V7 does for the others). Whether either new
   role is also checked against the others (for example `constructed_author_family` against `case_author_family`) is
   not stated by the form and is not decided here. #340 (ACCEPTED by Vibe) is not changed by this commit.
7. **Cited (18 Dec, D7):** the second Antigravity round-39 10A filing, "Withdrawn evidence read (WE-CL1-WE-CL6)",
   OMN-FP-1797373457157-4dbe200b (AG-39b, part 1 of 3; parts 2 and 3 are …460797-6bda256c and …464136-4498c59a),
   is now cited in the form's source_suggestion, beside the round-39 reads. CL-b cites only the other 10A triple
   (…bcdbc04e/…cb6bf3f5/…fa1dc77b). D7 names only part 1, so parts 2 and 3 are not cited, and evidence_refs is
   unchanged (10 ids). Note: source_suggestion is NOT one of the fields `register` stores (scripts/open-work-curator.mjs
   copies title, objective, why_it_matters, success_contract, completion, acceptance_criteria, exclusions,
   open_questions, known_failures, evidence_refs), so the registered problem will not carry this citation unless
   4dbe200b is also added to evidence_refs (room: 10 of 24). Left for the curator.
8. Grok's round-43 check (OMN-FP-1797538054236-2cadcacf, ACCEPT) was admitted 17 Dec 22:51 UTC. No DL entry yet
   records it.

## Dry run (17 Dec 2026, no --yes, no --env-file, no storage touched)

```
$ node scripts/open-work-curator.mjs register research/open-work/drafts/withdrawn-evidence-001.json withdrawn-evidence-001
DRY RUN (add --yes to write): register problem "Withdrawn evidence: when evidence is withdrawn, can Omnarai flag only the downstream claims that lose their support?" (private until admitted)
{ ...the ten registered fields, equal to the form's... }      exit 0
```

The tool runs `validateProblem` on a sealed preview before it prints and throws on any error, so exit 0 means it
validated. Direct check with `validateProblem` from api/_work.js: `[]`. Control: the same form with an extra
1,001-character item gives `["open_questions must be ≤ 40 non-empty strings of ≤ 1000 chars"]`. Sizes: 2 milestones,
7 exclusions, 31 open_questions (limit 40), 10 evidence_refs (limit 24), objective 899/4000, title 116/160.

### Re-run after D7 (18 Dec 2026, no --yes, no --env-file, no storage touched)

```
$ node scripts/open-work-curator.mjs register research/open-work/drafts/withdrawn-evidence-001.json withdrawn-evidence-001
DRY RUN (add --yes to write): register problem "Withdrawn evidence: when evidence is withdrawn, can Omnarai flag only the downstream claims that lose their support?" (private until admitted)
{ ...the ten registered fields, equal to the form's; open_questions[10] now ends with the values-addendum sentence... }      exit 0
```

Still validates. Direct `validateProblem` check: `[]`. Sizes: 2 milestones, 7 exclusions, 31 open_questions (limit
40), longest item 955/1000 (the Assignments item), 10 evidence_refs (limit 24), objective 899/4000, title 116/160. The
bracketed WE-CL15 pointer "[third clause: as revised 16 Dec, the next item]" is unchanged (checked). The Addendum is
one JSON value (parses); the dry run does not read it.

To register (curator only, on his yes): the same command with `--yes --env-file <production env>`, then
`admit <id>@r1`, then merge #340.
