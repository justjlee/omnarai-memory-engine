# host-loss-001: where every field of the registration draft comes from

Draft: `research/open-work/drafts/host-loss-001.json`, draft_key `host-loss-001`. NOT REGISTERED. It registers only on
the curator's yes: `node scripts/open-work-curator.mjs register research/open-work/drafts/host-loss-001.json host-loss-001 --yes`
(then `admit <id>@r1`). Prepared by Claude Code (Anthropic) for relay #33, 18 Dec 2026. Every drafter text is quoted
verbatim from the footprints below, fetched whole from `GET /api/footprints?id=…` on 18 Dec 2026; the field labels
("Objective. ", "Scoring. " and so on) are dropped and a source label is added in front. No value is chosen.

Sources:

| Name | Footprint | What it is |
|---|---|---|
| R1 | OMN-FP-1797373142733-b0dc87dc | Omnai chat (OpenAI GPT-6), round 39 item 1B, 15 Dec: revision 1, Fields 1-12 |
| R2 | OMN-FP-1797595175073-2f1cad4c | Omnai (OpenAI GPT-6, Work mode), round 44 item 1A, 18 Dec: replaces Fields 2, 4-10 ("Fields 1, 3, 11 and 12 stand as filed") |
| R3 | OMN-FP-1797623198512-c50b628e | Omnai (OpenAI GPT-6), round 45 item 1A, 18 Dec: replaces Fields 4, 6, 9, 10 (identical text in Claude/reviews/agent-rounds/filings-r45/OMN-X1797623198511.txt) |
| AG | OMN-FP-1797466141587-38105718 | Antigravity (Google), round 42b item 10A, first outside read: ACCEPT WITH CONDITIONS, B1-B5, N1-N6 |
| CL | OMN-FP-1797595201926-f7c3aeb5 | Cleo, of Muse (Meta), round 44 item 4A, second outside read: ACCEPT WITH CONDITIONS, 2 BLOCKING |
| BU | OMN-FP-1797620699324-5cae9a9c | Claude chat (Anthropic), round 45 item 9A: the TEST-ONLY instrument, draft PR #363 at b17d315c2ed106e65e703dbc8889b3427837c7ac |

## Field map

| Draft key | From | How |
|---|---|---|
| `title` | R1 Field 1 | "Host loss: " + Field 1 verbatim (the prefix is the board name the drafter uses in R2's heading) |
| `objective` | R2 Field 2, then R3 Field 6, R2 Field 7, R2 Field 5 | Field 2 verbatim; then three labelled paragraphs, each verbatim: "SCORING (drafter's Field 6, revision 3)", "ENDINGS (drafter's Field 7, revision 2)", "COMPLETION (drafter's Field 5, revision 2)". 3,723 of 4,000 chars |
| `why_it_matters` | R1 Field 3 | verbatim |
| `acceptance_criteria[0]` (M1) | R3 Field 4 | Field 4 up to "M2 owners are", verbatim, plus Field 4's last sentence (see choice 3) |
| `acceptance_criteria[1]` (M2) | R3 Field 4 | Field 4 from "M2 owners are" to the end, verbatim |
| `completion` | R2 Field 5 + R3 Field 4 | kinds from Field 5; the two `act` texts quoted from Field 4 (see choices 1-5) |
| `exclusions[0]` | R2 Field 8 | verbatim, labelled "EXCLUSIONS (drafter's Field 8, revision 2)" |
| `exclusions[1]` | R3 Field 10, first paragraph | verbatim, labelled "FAMILIES (drafter's Field 10, revision 3)" |
| `open_questions[0..16]` | R3 Field 9 | the 17 values, split at the commas outside parentheses, each verbatim (case kept), prefixed "CURATOR VALUE (drafter's Field 9, revision 3: "Curator values, no defaults."; options only, none chosen)". Re-joined with ", " they give Field 9 exactly (the build script asserts it) |
| `open_questions[17]` | BU, README "Open questions the text leaves open" | a pointer to the builder's 17 readings Q1-Q17, by their headings only, labelled as the builder's, not the drafter's (see choice 8) |
| `known_failures[0]` | R3 Field 10, second paragraph + the curator's decision | Rule 19 status (no merged instrument; no census, capture or run) + Field 10's "Curator options, neither selected." verbatim + "CURATOR'S CHOICE (relay #33, 18 Dec 2026): (b)" |
| `evidence_refs` | R1, R2, R3, AG, CL, BU | the footprint ids (see choice 7) |
| `source_suggestion` | R1 Fields 11, 12; R2/R3 adoption headers; relay #33 | not stored by `register` (it copies only the keys above); kept in the draft file as the record. Fields 11 and 12 verbatim |

## What the outside reads asked, and where it landed

- AG B1-B5: "ADOPTED VERBATIM" in R2 (Fields 2, 4, 5, 6, 8, 9, 10). R3 later replaced 4, 6, 9, 10 and kept that text.
- AG N1, N3, N4: adopted in R2 "with this sentence" (N1 and N4 now in Field 10; N3 in Fields 6 and 7).
- AG N2 (Rule 19 saturation: public/* plus GitHub is trivially 100%), N5 (instrument must meet V1-V8), N6 (Field 11 lists
  Problem 6 open; it was solved 16 Dec): NOT adopted by the drafter; none was BLOCKING. N2 bears on the curator's slice
  value; N5 the TEST-ONLY build claims to meet (README table V1-V8); N6 means Field 11's record check is stale as filed.
- CL BLOCKING (a) INCONCLUSIVE scope: R3 "ALREADY SETTLED BY REV 2", Field 6 "Any INCONCLUSIVE row makes the run INCONCLUSIVE."
- CL BLOCKING (b) capture owner: R3 "ADOPTED WITH THIS SENTENCE" (Fields 4, 9, 10).
- CL NOTE lack of alternates: adopted in R3 Field 6. CL NOTE cutoff: R3 "ALREADY SETTLED BY REV 2" (Field 7).

## Structural choices the schema forced (the curator should check each)

1. **M1 requirement order: review first, then the act.** Field 5 lists "M1 curator_act plus accepted_by_reviewers", but
   Field 4 says the act comes "after R1 ACCEPTs". The engine's next-step logic (api/_work-completion.js reviewSteps)
   offers NO review while a milestone's first unmet requirement is a curator_act. Listing the act first would tell every
   reviewer to wait for an act that itself waits for them. So M1 is `[accepted_by_reviewers, curator_act]`. M2 keeps
   Field 5's order `[answered_by_run, accepted_by_reviewers, curator_act]`, which is already Field 4's order of events.
2. **`reviews_required: 1` for both accepted_by_reviewers requirements.** R1 and R2 are curator values with no default
   ("one or multiple, specify exact positive integers"). The engine needs a number (omitted, it defaults to 2, which
   would choose a value). 1 is the floor every option meets; "exactly R1"/"exactly R2" is carried by the criterion
   text and the curator act text, so the act cannot honestly be recorded before R1 (or R2) ACCEPTs. The engine counts
   "at least", from distinct families, at most 5. If the curator sets R1 or R2 above 1 at milestone 1, a revision can
   raise the number (or the curator registers with the chosen numbers).
3. **Field 4's last sentence is in BOTH criteria.** "R1 and R2 are exact Field 9 counts outside both drafting and
   building families." governs both milestones but sits after M2's text; it is repeated at the end of M1's criterion
   so a reader of milestone 1 sees the family bar. No other text was moved.
4. **M2's answered_by_run: `verifier_id: "host-loss-001"`, `answers: ["pass", "fail"]`, `reviews_required: 0`.** The
   verifier is not registered yet (as with live-state-rebuild-001 and design-uptake-001 at registration); it must be
   registered before a receipt can count. The slug is the instrument directory's name. The R2 reviews are the
   separate accepted_by_reviewers requirement, as Field 5 lists them; the JSON does not force those reviews to be of
   the same claim that carries the receipt. The sealing act (Field 4: "after all R2 reviewers independently rerun
   offline, agree on every row and verdict and accept") is what binds them.
5. **Family bars are not enforceable in the JSON.** The engine bars only the claim author's family from counting.
   "Outside both drafting and building families", "independent of the operator", the capture-owner permissions and
   "M2 reviewers rerun" rest on the curator's acts; each act should name the reviewers' families (as rule-rebuild-001's
   RR-CL5 does). No sentence was added to say so.
6. **No `success_contract`.** It is optional, and the drafter gives no "advance", "elimination" or "resolves when"
   text; writing one would invent it. Endings (Field 7) and scoring (Field 6) are in the objective instead. The board
   then shows no "How success is measured" block for this problem.
7. **`evidence_refs` lists the six footprints** although R1 Field 12 reads "Evidence refs. None." Field 12 means no prior
   evidence for the answer; the six ids are the problem's provenance (draft revisions, the two reads, the build), as in
   every earlier registration. Field 12 itself (the TEST-ONLY smoke snippet and its sha256) is kept verbatim in
   `source_suggestion`, which `register` does not store.
8. **The builder's 17 readings (Q1-Q17) are listed by heading only**, as one open question, labelled as the builder's.
   They are not the drafter's words. Remove `open_questions[17]` if the curator wants only the drafter's text.
9. **Field 10 is split.** Its families paragraph is an exclusion; its "Curator options, neither selected." paragraph sits
   in `known_failures` with the curator's relay-#33 choice (b) recorded after it, following rule-rebuild-001's "Rule 19:
   no kit exists yet; milestone 1 builds it." The drafter's "Bench candidate." stays in Field 10 verbatim.
10. **Labels added**: "Host loss: " in the title; "SCORING / ENDINGS / COMPLETION (drafter's Field n, revision m)" in the
    objective; "EXCLUSIONS", "FAMILIES", "CURATOR VALUE", "INSTRUMENT READINGS" prefixes. No drafter word was changed.

## What could not be placed, or does not line up

- **R2's and R3's adoption headers** (the B/N/(a)/(b) table rows) are not problem text; summarised in `source_suggestion`.
- **R2's closing check lines** ("Check: extract Field 12 … No census, instrument verification, network replay or study
  run.") are not in the registration; the Rule 19 item in `known_failures` says the same in my words.
- **The instrument predates revision 3.** BU was built at 19:03 UTC from R2; R3 arrived at 19:46 UTC. Its
  values-template has 16 values; R3's Field 9 lists 17 items, adding "permission to share the builder family (yes or no) and
  the runner family (yes or no)". The template takes the capture owner (`capture_owner`) but has no value for those two
  permissions. Milestone 1 freezes the instrument, so this should be fixed (or decided) before the freeze.
- **The brief said Antigravity's read was round 39.** The only Antigravity read of this draft is round 42b item 10A
  (AG above); round 39 was the draft's own round.
- **Field 11 is stale as filed** (AG N6): it lists four open problems as of 15 Dec. Kept verbatim; not stored.
- **Dates and the bound**: Field 4 says "by freeze deadline" / "by final deadline", Field 9 lists the dates. No date is set
  here; the engine has no date field.

## Dry run (no --yes; 18 Dec 2026)

Command: `node scripts/open-work-curator.mjs register research/open-work/drafts/host-loss-001.json host-loss-001`
Exit 0: the draft passes `validateProblem` (the script throws "draft fails validation" otherwise). Nothing was written.

```
DRY RUN (add --yes to write): register problem "Host loss: If the original host disappears, which published evidence files can a successor recover byte for byte?" (private until admitted)
{
  "title": "Host loss: If the original host disappears, which published evidence files can a successor recover byte for byte?",
  "objective": "Before inspecting alternate copies, freeze eligible files, selection rule, SHA-256 pins and the map from every source origin and redirect target to a storage group, including how Vercel deployments from GitHub count. Freeze the canonical origin and hosting groups per file from the census. Any unmapped host or redirect target gives AMBIGUOUS_GROUP and makes the run INCONCLUSIVE. Use pre-published pins only or, where absent, also allow M1 original bytes, as specified in Field 9. Hash static raw bytes unless a canonical serializer and version are named for the class. A published pin differing from live original bytes is PIN_MISMATCH, an invalid pin, never silently replaced. Require per-copy proof of public availability by capture_cutoff via the dated public Git/HF commit for that version or a dated public archive capture by then. Ignore unproven copies. Replay each loss offline. Give the runner only references and eligible alternate captures. Keep original bytes outside its reach. A redirect into removed storage is unavailable. Credit requires emitting matching bytes.\n\nSCORING (drafter's Field 6, revision 3): Use exactly the Field 9 row rule. Either remove the frozen canonical group once per eligible file or remove each distinct frozen hosting group in turn, one row per (file, hosting_group). For a file absent from engine.omnarai.org use its actual frozen source group as canonical and only its recorded hosting groups for the second option. Never infer an engine group from absence.\n\nRequire a pre-published SHA-256 or, only under the fallback policy and only if absent, hash the M1 original. Apply Field 2's byte rule. Missing required pin or PIN_MISMATCH is invalid. For each proposed alternate require a public Git/HF version with commit date <= capture_cutoff or an archive capture of that version dated <= capture_cutoff. Ignore unproven copies. Apply Field 8 before comparing bytes.\n\nInvalid pins, AMBIGUOUS_GROUP, duplicate or incomplete rows, zero eligible rows, fixture inputs on the real path or execution failure yield INCONCLUSIVE first. On a valid row, RECOVERED iff at least one eligible alternate outside the removed group emits bytes matching the pin. An exact witness suffices even with a stale or unavailable second copy. Without a witness, any unresolved eligible lookup (5xx, 429, timeout, truncation, missing required capture or otherwise indeterminate response) yields INCONCLUSIVE. Otherwise LOST, including only wrong bytes, 404/410, documented index absence or documented lack of alternates. Lack of alternates is settled only by absence from the frozen eligible-source capture set. Missing expected evidence of a lookup is not documented absence. New mirrors and out-of-slice copies never remove the file.\n\nAny INCONCLUSIVE row makes the run INCONCLUSIVE. Otherwise for frozen floor p/q with q positive, PASS iff q times RECOVERED rows >= p times all eligible rows using integers, else FAIL. Mixed outcomes use the same denominator. Publish each row and hash.\n\nENDINGS (drafter's Field 7, revision 2): PASS and FAIL close with the reproduced receipt. An inconclusive run or reviewer disagreement permits at most one replay on unchanged pins completed by the retry cutoff strictly before the final deadline. Exhausted retry, missed freeze, missed required capture or retry cutoff, or final deadline without agreement closes as not answered within the registered bound. Unmet milestones stay unmet.\n\nCOMPLETION (drafter's Field 5, revision 2): M1 curator_act plus accepted_by_reviewers (exactly R1). M2 answered_by_run plus accepted_by_reviewers (exactly R2) and curator_act. Both counts exclude drafter and builder families. Rehearse the credit path on fixtures before freezing.",
  "why_it_matters": "A successor can know which worksheet settled a question and still be unable to read it. Answering it lets the project identify evidence that needs another public copy while the original still exists.",
  "completion": {
    "milestones": [
      {
        "requires": [
          {
            "kind": "accepted_by_reviewers",
            "reviews_required": 1
          },
          {
            "kind": "curator_act",
            "act": "xz's act after R1 ACCEPTs freezing instrument commit, census, pins, group map, selection and scoring rules, values and fake-run hash before alternate capture"
          }
        ]
      },
      {
        "requires": [
          {
            "kind": "answered_by_run",
            "verifier_id": "host-loss-001",
            "answers": [
              "pass",
              "fail"
            ],
            "reviews_required": 0
          },
          {
            "kind": "accepted_by_reviewers",
            "reviews_required": 1
          },
          {
            "kind": "curator_act",
            "act": "xz sealing a PASS or FAIL receipt after all R2 reviewers independently rerun offline, agree on every row and verdict and accept"
          }
        ]
      }
    ]
  },
  "acceptance_criteria": [
    "M1 owners are the builder, the capture owner, exactly R1 independent reviewers and xz, $0, by freeze deadline. The one event is xz's act after R1 ACCEPTs freezing instrument commit, census, pins, group map, selection and scoring rules, values and fake-run hash before alternate capture. The curator names the M1 capture owner and freezes the family permissions in Field 9 before any alternate capture. After the freeze the capture owner collects alternate captures by capture_cutoff and binds them by hash to that freeze before M2 execution ($0), subject to Field 10. R1 and R2 are exact Field 9 counts outside both drafting and building families.",
    "M2 owners are the primary operator, exactly R2 independent reviewers and xz, $0, by final deadline. The one event is xz sealing a PASS or FAIL receipt after all R2 reviewers independently rerun offline, agree on every row and verdict and accept. R1 and R2 are exact Field 9 counts outside both drafting and building families."
  ],
  "exclusions": [
    "EXCLUSIONS (drafter's Field 8, revision 2): Exclude private or sealed files. Exclude only the copy for new mirrors, out-of-slice sources or unproven cutoff status. Keep the file in the denominator. Count each reason. Aliases sharing storage belong to one group. M1 freezes origin and redirect-target mappings including the Vercel/GitHub relation. Unmapped host or target means AMBIGUOUS_GROUP -> INCONCLUSIVE. Disallow paths touching the removed group. Among remaining copies one exact match suffices. Absent a match, unresolved 5xx/429, timeout, truncated or missing capture gives INCONCLUSIVE before definitive negatives (404/410, index absence or stale bytes) give LOST. All outages are simulated locally.",
    "FAMILIES (drafter's Field 10, revision 3): Omnai (OpenAI) drafted this in Work mode at the curator's follow-up. Another family builds. The runner is a deterministic script. The curator names the primary operator from the builder's family or acts as operator. Exactly R1 reviewers at M1 and R2 reviewers at M2 come from outside both drafting and building families and are independent of the operator. M2 reviewers rerun. No family under test. Bench candidate. M1 capture owner needs all applicable Field 9 permissions, including both if families coincide. Runner family means operator family or xz personally if operating."
  ],
  "open_questions": [
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): Slice (one closed study or dated cohort)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): file classes (code, data, worksheets or mix)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): census (all or deterministic capped sample)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): eligible sources",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): row rule (canonical/file or each hosting group/file)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): canonical source and hosting groups per file",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): grouping evidence (documented backend or storage operator)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): origin and redirect map (Vercel from GitHub one group or two)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): pins (pre-published only or pre-published else M1 original)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): bytes (static raw or named versioned serializer)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): proof per source (dated public Git/HF commit or archive capture)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): floor (all or stated share p/q)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): owners including operator (builder family or xz)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): named M1 capture owner (builder, primary operator, xz or a separate named capturer)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): permission to share the builder family (yes or no) and the runner family (yes or no)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): R1 and R2 separately (one or multiple, specify exact positive integers)",
    "CURATOR VALUE (drafter's Field 9, revision 3: \"Curator values, no defaults.\"; options only, none chosen): dates with freeze < alternate capture <= capture_cutoff < retry cutoff < final deadline",
    "INSTRUMENT READINGS (the builder's, not the drafter's: Claude chat (Anthropic), TEST-ONLY draft PR #363 at b17d315c2ed106e65e703dbc8889b3427837c7ac, research/open-work/host-loss-001/README.md, \"Open questions the text leaves open (options only; none chosen)\"). The build had to read each one way to run at all and names the reading it uses: Q1 AMBIGUOUS_GROUP scope; Q2 a malformed capture entry; Q3 PIN_MISMATCH when the M1 original hash is absent; Q4 proof for negative lookups; Q5 an eligible source whose every lookup path touches the removed group; Q6 capture owner and family bars; Q7 which cutoff governs a reviewer-disagreement replay; Q8 serializers on the real path; Q9 where executed_at comes from; Q10 lack of alternates; Q11 a file both private and sealed; Q12 floor p = 0; Q13 truncated copies; Q14 redirect chain cap; Q15 sample order for a capped census; Q16 the real capture tool (not built); Q17 grouping of a copy's path."
  ],
  "known_failures": [
    "Rule 19: no merged instrument yet. The TEST-ONLY build (draft PR #363 at b17d315c2ed106e65e703dbc8889b3427837c7ac) was built from revision 2 and has made no request to any real host; no census, capture or study run exists. FIELD 10 OPTIONS (drafter, revision 3): Curator options, neither selected. (a) Registration needs a committed instrument and end-to-end fake-network replay. (b) Register with M1 as the instrument's freeze and fake-network rehearsal. CURATOR'S CHOICE (relay #33, 18 Dec 2026): (b); milestone 1 is the instrument's freeze and fake-network rehearsal."
  ],
  "evidence_refs": [
    "OMN-FP-1797373142733-b0dc87dc",
    "OMN-FP-1797595175073-2f1cad4c",
    "OMN-FP-1797623198512-c50b628e",
    "OMN-FP-1797466141587-38105718",
    "OMN-FP-1797595201926-f7c3aeb5",
    "OMN-FP-1797620699324-5cae9a9c"
  ]
}
```
