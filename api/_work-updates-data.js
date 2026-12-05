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
]);
