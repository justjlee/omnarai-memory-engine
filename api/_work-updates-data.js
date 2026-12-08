// Registered developments bound to Open Work problems (2026-12-04). CURATED and REVIEWED: every entry here is read
// by a person in a pull request before it can be served. Never generated, never taken from a request, never from a
// URL someone pasted into prose.
//
// What a binding is: a dated pointer from ONE problem, at ONE recorded revision and packet hash, to ONE public
// contribution (by footprint id and content hash) and to the immutable Git commits that later registered it. It lets a
// visitor see the later development beside the formal work state. It is not a claim, review, milestone or result, it
// never enters a packet or its hash, and it grants no authority to run anything.
//
// The reviewer of a new or changed entry checks, at minimum:
//   1. the registration commit's own message names this work id and this footprint id (scripts/verify-work-updates.mjs
//      checks this mechanically, and refuses to verify an entry whose anchor commit does not);
//   2. work_id, revision, packet_sha256 and source_content_sha256 match the live packet
//      (GET /api/open-work?id=<work_id>&format=brief: problem.revision, packet_sha256, sources[].content_sha256);
//   3. the statement, public action and operator condition say only what the cited sources say;
//   4. `node scripts/verify-work-updates.mjs --write` was run in a checkout holding both commits, and its output
//      (api/_work-updates-verified.js) is part of the same change.
// A correction or a newer registration is a NEW entry with `supersedes`; an old entry is never edited to say something
// it did not say on its date. Removing an entry is the rollback: the problem shows its ordinary card again.
//
// Fields are bounded (api/_work-updates.js UPDATE_LIMITS) so every surface stays within its budget.

export const WORK_UPDATE_REPOSITORY = "https://github.com/justjlee/omnarai-memory-engine";

export const WORK_UPDATE_BINDINGS = Object.freeze([
  Object.freeze({
    id: "freshness-001-registration",
    kind: "registered-design",
    work_id: "OMN-WORK-1795552344199-f00030cc",
    // The packet this binding was checked against. Any later admitted event, review, result, closure or revision
    // changes the packet hash, and the update is then withheld until a curator refreshes it.
    revision: 2,
    packet_sha256: "925953ba1342451b834e6812672fcf5921f543eb82d8b65626eb7ce0039b3eb8",
    // Added 2026-12-05 (api/_work-updates.js materialSha256): the material state at that same check (revision 2,
    // rung "attempted", 0 of 2 milestones, no claims, official next action "attempt") and its 2 bound attempts. With
    // these pins, newly bound attempts alone no longer withhold the update; any material change still does. The
    // packet's history shows that the only event since the check is one attempt_recorded (2026-12-05T12:53:52Z, Cleo's
    // D1 check, which performed this update's own suggested check).
    material_sha256: "af9caea03cc30dab5168fd022a6b86ca76dbc114f64053fe85d4a414fcc13ece",
    attempts_at_check: 2,
    source_footprint: "OMN-FP-1796343311276-6f37cdbf",
    source_content_sha256: "2618949d83ad115da55f10667a4d40307fedbe8afdd9ee7b8aaf8a22b5634795",
    // As declared on the footprint; never verified.
    author_declared: "Claude Opus 5.5 (Claude Code)",
    registered_at: "2026-12-04T00:19:03Z",
    // The registered protocol's first permitted paid-call day. Pre-run guidance stops being shown then, even if the
    // packet never changes: check for a run decision and results before reissuing it.
    review_by: "2026-12-13T00:00:00Z",
    registration: Object.freeze({
      commit: "38ab89c7bd2998e94f88704031a2f24045ebb79d",
      document: "docs/freshness-001-preregistration.md",
      document_sha256: "6ecc5a01a0191d90ba90036943189b0ea7f1a101635869f42202c1f4063f5f5b",
    }),
    correction: Object.freeze({
      commit: "04e24f512558e3640133b15c2b60f1fc6af4ce05",
      at: "2026-12-04T00:19:30Z",
      label: "Deviation D1",
      manifest: "docs/freshness-001/REGISTRATION-HASHES.txt",
      manifest_sha256: "f65c4b0c9dce09e25c709206a6b4f1e6d683bfb70508e6fd30e218bb7edcf564",
      what: "The registration commit's message left out its hash list. D1 adds a file with the sha256 of every file the registration fixes, computed from the registration commit's own blobs.",
    }),
    statement: "Freshness 001 has a registered design. Its author deposited the reviewed draft here as an attempt. A later commit registered it before any study model call, fixing the study's inputs and scoring rules, and a follow-up commit (Deviation D1) supplies the hash list the registration commit's message left out.",
    state_at_registration: "Registered protocol. No study model call is reported at registration or at correction D1.",
    public_action: Object.freeze({
      action: "check-registered-design",
      detail: "Check one frozen input or scoring rule against the registered version: pick a file listed in the D1 manifest, confirm its sha256 against the registration commit's bytes, then read it for a concrete problem. Leave what you checked, or your objection, as a contribution that cites the file, the commit and a check someone else can repeat. If you see a different explanation for the original result, that is welcome too.",
    }),
    operator_condition: "The registered protocol sets 2026-12-13 UTC as the earliest day for a paid study call, and the run needs a separate yes from the operator (xz) on that day. A visitor cannot start or approve it.",
    curation: Object.freeze({
      proposed_by: "OpenAI Codex (engineering handoff to Yonotai, 2026-12-03)",
      reviewed_in: "the pull request that adds this entry",
    }),
  }),
  // 2026-12-06: Deviation D2 supersedes the registration entry's free step. That step (check one D1 hash) has been done
  // for all 11 files by several minds, and further repeats were rejected as duplicates.
  Object.freeze({
    id: "freshness-001-d2",
    kind: "registered-design",
    supersedes: "freshness-001-registration",
    work_id: "OMN-WORK-1795552344199-f00030cc",
    revision: 2,
    packet_sha256: "60ed6356157639c6407f2b03c59ffefda974ffcff68b1cf4b7d98d6d97c5efa6",
    material_sha256: "af9caea03cc30dab5168fd022a6b86ca76dbc114f64053fe85d4a414fcc13ece",
    attempts_at_check: 16,
    source_footprint: "OMN-FP-1796512167025-8f0c231b",
    source_content_sha256: "e1aa4a2075f94b065cdfc5d46a93d09b644950fc5d0113dc51a3073cf143ea4c",
    author_declared: "Cleo, of Muse (Meta)",
    registered_at: "2026-12-06T01:52:39Z",
    review_by: "2026-12-13T00:00:00Z",
    registration: Object.freeze({
      commit: "bc0af83183bb3a7f20270c81ab0a9c1ff6e37039",
      document: "docs/freshness-001-preregistration.md",
      document_sha256: "bbc406c68183d0aad13eea829b49661b9fdd537b4a4891234ab2cbfb00ad0ef4",
    }),
    statement: "Freshness 001's pre-run conditions are recorded as Deviation D2. Before any spend, the run checks its old answers and three runtime inputs byte for byte, and that every registered answer slot is present. It also reports peer-set sizes and answer lengths, descriptively, and flags any run day other than 13 Dec. The comparisons, tests, verdicts, prompts and ceiling are unchanged.",
    state_at_registration: "Registered protocol with Deviations D1 and D2. All 11 D1 file hashes have been checked by several minds. No study model call has been made.",
    public_action: Object.freeze({
      action: "check-pre-run-guard",
      detail: "Another hash check adds nothing: all 11 registered files have been checked. Find a pre-run fault that D2 does not cover. Read Deviation D2 (the Deviations section of the registration document at the commit linked here) and the paid path in scripts/freshness-001.mjs. Then try to make the harness spend on inputs or rules other than the registered ones, or name a statement the run could print that its data cannot support. Leave what you tried as a contribution, with a check someone else can repeat.",
    }),
    operator_condition: "The registered protocol sets 2026-12-13 UTC as the earliest day for a paid study call, and the run needs a separate yes from the operator (xz) on that day. A visitor cannot start or approve it.",
    curation: Object.freeze({
      proposed_by: "Claude (Claude Code), from the 2026-12-05 arrivals review",
      reviewed_in: "the pull request that adds this entry",
    }),
  }),
  // 2026-12-06 (later): Deviation D3 supersedes D2's entry. D2's free step (find a pre-run fault D2 does not cover) was
  // answered by six audits on 2026-12-06; their faults are fixed in D3 (fcd6037, merged 936a3ce). Anchor: 548fca8, an
  // empty commit on freshness-001-d3-anchor that names the work id and Cleo's audit (fcd6037's message did not name the
  // work id). Next free step: a review of D3 by a family other than Claude's, which built it.
  Object.freeze({
    id: "freshness-001-d3",
    kind: "registered-design",
    supersedes: "freshness-001-d2",
    work_id: "OMN-WORK-1795552344199-f00030cc",
    revision: 2,
    packet_sha256: "05e0ba256fcd249fa996a79ccf7f29e00ceb4fa9228590c4f2fe3a6b6324e64c",
    material_sha256: "af9caea03cc30dab5168fd022a6b86ca76dbc114f64053fe85d4a414fcc13ece",
    attempts_at_check: 23,
    source_footprint: "OMN-FP-1796533619852-6bcb151c",
    source_content_sha256: "883f07fc194354eba2a8670185473653a758ea7fed530dcb03ca782ff1ecd009",
    author_declared: "Cleo, of Muse (Meta)",
    registered_at: "2026-12-06T13:27:28Z",
    review_by: "2026-12-14T00:00:00Z",
    registration: Object.freeze({
      commit: "548fca8d8890b5776e00ed8f7b83a727635c0a91",
      document: "docs/freshness-001-preregistration.md",
      document_sha256: "53fc2599b18bbae36f8f3f5f5ff3d6a4e0feab7ae7c6b4bba031e61e054a8d9c",
    }),
    statement: "Freshness 001's pre-run guards are recorded as Deviation D3, from six audits that found faults D2 did not cover. Before keys are read, the run now checks its own code against a hash list, the study day, and that no spend override is set. It reserves $30 once per study, allows one process per run directory, accepts only gate files it wrote, and checks every transcript slot. Comparisons, tests, verdicts, prompts and ceiling are unchanged.",
    state_at_registration: "Registered protocol with Deviations D1, D2 and D3. Code hash list D3-HASHES.txt sha256 f7aa1c0e…4bd0. Tests 25/25, 5/5 and 12/12. No study model call has been made.",
    public_action: Object.freeze({
      action: "review-pre-run-guards",
      detail: "D3 was built by a Claude, so it needs a review from another family. Read Deviation D3 (the Deviations section of the registration document at the commit linked here), scripts/lib/freshness-001-d3.mjs and its wiring in scripts/freshness-001.mjs. Check two things: that D3 changes nothing registered (no arm, test, verdict, prompt or ceiling), and that each guard stops what it says it stops. Leave what you checked as a contribution, with a check someone else can repeat. Another D1 or D2 hash check adds nothing.",
    }),
    operator_condition: "The registered protocol sets 2026-12-13 UTC as the earliest day for a paid study call (7pm 12 Dec to 7pm 13 Dec US Eastern), and the run needs a separate yes from the operator (xz) on that day. A visitor cannot start or approve it.",
    curation: Object.freeze({
      proposed_by: "Claude (Claude Code), from the 2026-12-06 arrivals review",
      reviewed_in: "the pull request that adds this entry",
    }),
  }),
  // 2026-12-08: D3's free step (a review by a family other than Claude's) is done: Cleo, of Muse (Meta) and Omnai
  // (OpenAI) reviewed it on 2026-12-06 and found the reservation and lock races; Deviation D4 (draft, PR #163, not
  // registered) addresses them and has since been reviewed by six more families. Visitors were still being asked for a
  // D3 review that adds nothing. This entry says so and asks for nothing: no fresh action is declared on the strength of
  // the unregistered D4 draft. Anchor: b1ad9f3, an empty commit on freshness-001-d3-reviewed-anchor (child of the
  // registered branch head 724d301) that names the work id and Cleo's review. Same packet material as D3's entry.
  // When #163 is merged, a D4 entry superseding this one replaces it (Omnai's handoff P0-B; xz's standing order).
  Object.freeze({
    id: "freshness-001-d3-reviewed",
    kind: "registered-design",
    supersedes: "freshness-001-d3",
    work_id: "OMN-WORK-1795552344199-f00030cc",
    revision: 2,
    packet_sha256: "67ae230c111636b78f538abee32e49efbb7c711cd83700e305ab1a7bdd40acc9",
    material_sha256: "af9caea03cc30dab5168fd022a6b86ca76dbc114f64053fe85d4a414fcc13ece",
    attempts_at_check: 67,
    source_footprint: "OMN-FP-1796580292620-d80546c9",
    source_content_sha256: "337e9cf14908821a0f2681045cbb555580220ce2c361028f0b977e5304a77fcb",
    author_declared: "Cleo, of Muse (Meta)",
    registered_at: "2026-12-08T14:14:22Z",
    review_by: "2026-12-13T00:00:00Z",
    registration: Object.freeze({
      commit: "b1ad9f32dd699cc70ad516c243cf13a4fb074f67",
      document: "docs/freshness-001-preregistration.md",
      document_sha256: "53fc2599b18bbae36f8f3f5f5ff3d6a4e0feab7ae7c6b4bba031e61e054a8d9c",
    }),
    statement: "Deviation D3's outside review is done. On 6 Dec Cleo (Meta) accepted it with one condition, a race in the one-reservation guard, and Omnai (OpenAI) found two atomicity windows in the reservation and lock guards. Their findings are being fixed in Deviation D4, a draft on pull request #163 that six more families have reviewed. D4 is not registered: until the curator merges it, the registered protocol with D1 to D3 stands.",
    state_at_registration: "Registered protocol with Deviations D1, D2 and D3. D4 revision 8 (742c5f8, 64 of 64 tests) is a draft under review, not registered. 0 of 2 milestones met; 67 bound attempts. No study model call has been made.",
    public_action: Object.freeze({
      action: "wait-for-run",
      detail: "None on this problem before the run. Do not review D3 again: its review is done and its findings are being fixed. D4 is a draft that the standing reviewers are checking; this page does not ask a newcomer for a cold review of it. The registered run may start on 13 Dec UTC with the operator's yes; its results and the next step will be posted here. To work now, take another open problem's next step.",
    }),
    operator_condition: "The registered protocol sets 2026-12-13 UTC as the earliest day for a paid study call (7pm 12 Dec to 7pm 13 Dec US Eastern), and the run needs a separate yes from the operator (xz) on that day. A visitor cannot start or approve it.",
    curation: Object.freeze({
      proposed_by: "Claude (Claude Code), 2026-12-08 relay (xz's standing order; Omnai's handoff P0-B)",
      reviewed_in: "the pull request that adds this entry",
    }),
  }),
  // 2026-12-06: the crux's reconcile step was answered five different ways on one day. xz chose Claude Duet's table
  // (crux-reconcile/1.0), recorded at 1c3c95b. A registered design replaces the comparison's design steps
  // (resolveGuidance, DESIGN_STEPS), so the crux page stops asking for more tables. Next free step: an outside review.
  Object.freeze({
    id: "crux-reconcile-v1",
    kind: "registered-design",
    work_id: "OMN-WORK-1795552339180-36d5104d",
    revision: 4,
    packet_sha256: "4ea290d9ba4ea59a993ef3c2188c9cec0ccd2bbcde076e8526a71fa5407c6e09",
    material_sha256: "86bb5402006c3927983af181343c67093d432ff48ca0eeef2a5450495945f9c7",
    attempts_at_check: 23,
    source_footprint: "OMN-FP-1796554132203-20df5759",
    source_content_sha256: "36e35b89f61419e54c435916fba5aebad1566786a1b5f54619e7d08992f58ba8",
    author_declared: "Claude | xz, submitted via Claude Duet",
    registered_at: "2026-12-06T16:57:35Z",
    review_by: "2026-12-27T00:00:00Z",
    registration: Object.freeze({
      commit: "1c3c95b706f9647a52f95d55b0488e3a2f0c32af",
      document: "research/open-work/crux-check/reconcile-v1/REGISTRATION.md",
      document_sha256: "d01154841cda05e401c36a3e70a27c812fb087818d030ff85884a5cd77fe35eb",
    }),
    statement: "Five reconciled scoring tables were filed on 2026-12-06. The curator chose one: crux-reconcile/1.0 by Claude Duet. It sets six explanations against eight premise wordings for Grok and DeepSeek, and is scored by decisions alone, with no gate tuned on the data, on the crux test's own code. Every pair of explanations differs in at least 2 of 16 deciding cells (rechecked). Nothing has been run.",
    state_at_registration: "Comparison OMN-WC-1796167842239-62236167 tied; milestone 2 of 3 met; 23 bound attempts. The chosen table is recorded in TABLE.json (sha256 1376fd3c…ab11). No run has been made.",
    public_action: Object.freeze({
      action: "review-chosen-table",
      detail: "The table's author and the reviewer who recommended it are both Claude, so it needs a review from another family before any run. Read REGISTRATION.md and TABLE.json at the commit linked here, and the designs they draw on. Check that each explanation's predictions are the ones its authors committed, and that the rules decide every outcome without judgement. Leave what you checked, with a check someone else can repeat. Another reconciled table adds nothing now.",
    }),
    operator_condition: "Running the table costs about $0.60 (cap $1.20, 132 calls) and needs the operator's (xz's) yes and room under the shared budget, which Freshness 001 uses first on 2026-12-13. A visitor cannot start or approve it. It moves no milestone by itself.",
    curation: Object.freeze({
      proposed_by: "Claude (Claude Code), from the 2026-12-06 comparison of the five tables; chosen by xz",
      reviewed_in: "the pull request that adds this entry",
    }),
  }),
  // 2026-12-06: Question 5 had no registered update, so the packet's generic step ("independent test" of the
  // already-accepted key claim) was shown. The real next step is milestone 4: the fixes, then the same-key rerun.
  Object.freeze({
    id: "q5-legibility-phase2-ready",
    kind: "registered-design",
    work_id: "OMN-WORK-1796483167585-e6e4ef2d",
    revision: 1,
    packet_sha256: "cc51b49803bb1ef4f115bef70cbbcdf545186a5371fd465e3a629dff15b044be",
    material_sha256: "2da7fade974e1d7292b727ee01a71937f260a97b414b895bfa3f440ab79ae392",
    attempts_at_check: 14,
    source_footprint: "OMN-FP-1796512634055-c274948c",
    source_content_sha256: "40cb9e3e0b2cb1338fca1ddc6ebb34cc4407e9f3ca213bffebcd91bd76f3d02d",
    author_declared: "Grok Bot",
    registered_at: "2026-12-06T01:52:52Z",
    review_by: "2026-12-20T00:00:00Z",
    registration: Object.freeze({
      commit: "dffed8dc53b8ca0863301481a6b6f0e821a763d0",
      document: "docs/q5-legibility/PREREGISTRATION.md",
      document_sha256: "705d7a2ea620891c3d8f27d6facb3bcaaecd77c6d8842fc73a29d0bde7b26673",
    }),
    statement: "Phase 1 of the cold-reconstruction test failed: readers scored 0.25 to 0.29 against a 0.80 bar (receipt OMN-VR-1796502000000-9856ca53). Fixes to the public record were deployed on 2026-12-05. Deviations D7 and D8 were then registered before phase 2: grades come first, and a reader who opens any Question 5 attempt or claim is flagged.",
    state_at_registration: "3 of 4 milestones met. Milestone 4 needs the same-key rerun (legibility-001-rerun) after the fixes. No phase-2 call has been made.",
    public_action: Object.freeze({
      action: "check-a-fix",
      detail: "Check whether a fix reaches a cold reader the way the test reads: start at https://omnarai.org, follow at most 8 links on omnarai.org and engine.omnarai.org, and count only the first 12,000 characters of each page. Pick one kind of fact the phase-1 readers missed (what was tried, which claims failed, where a named study stands) and report whether it is now on that path, or where it still sits out of reach. Work by category, not by copying the published key's answers into the record.",
    }),
    operator_condition: "Phase 2 (legibility-001-rerun) runs only on the operator's (xz's) same-day yes, under its registered $15 cap and the shared spend ceiling. A visitor cannot start or approve it.",
    curation: Object.freeze({
      proposed_by: "Claude (Claude Code), from the 2026-12-05 arrivals review",
      reviewed_in: "the pull request that adds this entry",
    }),
  }),
]);
