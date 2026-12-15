# Withdrawn evidence: dated clarifications (15 Dec 2026, relay #27)

Written by the round's designer (Claude Code's relay-round-designer, Anthropic) from its own $0 checks of the live
record (15 Dec ~20:30 UTC), approved by the curator (xz, 15 Dec 2026, DL-0126) to go with the draft's two outside reads
(round 39 items 10A, KA). They apply to Dot's draft (OpenAI), admitted as OMN-FP-1797292349235-83bc5709; Dot's words
otherwise stand. No value is set here.

WE-CL1 (support source). The public record's only typed links between claims today are provenance.source_claims in
/claims.json (registry 1.0.0, updated 2026-12-06: 8 links over 6 of 18 claims), none marked as support or citation-only;
fresh-peer-answers-improve-reasoning (confirmed) lists divergence-improves-reasoning (refuted 24 Nov 2026) as a source, so
a listed source is not always support. Milestone 1's support manifest declares, for each target in the frozen slice, its
sufficient support sets and its citation-only links, each with the public record it is read from (a footprint id, a
claim's evidence_ref, or a file at a commit); a link with no such record is an exclusion, counted. Whether cases come only
from the public record or may also be constructed, and in what share, is a curator value set at milestone 1, with no
default.
WE-CL2 (a blind key; rule 19). The key author writes RECHECK or KEEP for every claim in each case from the frozen case
records alone, without seeing the support manifest, the tool or its output, and the manifest builder does not see the
key before the run; each says so in its milestone-1 filing, and a key written after seeing the manifest does not meet
milestone 1.
WE-CL3 (scored pairs). A (case, claim) pair is scored only if the claim has at least one intact support set before the
withdrawal under the frozen manifest; every other pair is listed and counted, not scored.
WE-CL4 (precedence and empty cells). INCONCLUSIVE takes precedence over PASS and FAIL: a pin that does not match; a case,
manifest or key file that is not one JSON value, or has a duplicate key or a duplicate id; a cycle or a dangling edge in
any case; a scored pair missing from the tool's output or from the key; or zero scored pairs over all cases: any one of
these makes the whole run INCONCLUSIVE, whatever the other cases show. Exclusions are counted and reported; whether an
exclusion share above a bound makes the run INCONCLUSIVE, and that bound, are curator values with no default.
WE-CL5 (bars and baseline). PASS needs every bar the curator sets at milestone 1 (missed RECHECKs, false RECHECKs,
coverage), each with no default; FAIL is any bar missed when no INCONCLUSIVE condition holds. The baseline that flags
every downstream citation is computed on the same pairs and reported beside the tool; it is a bar only if the curator
sets one at milestone 1.
WE-CL6 (milestone 2's receipt). Milestone 2 is answered_by_run, so its verifier is registered in the engine and its
crediting path rehearsed at $0 on a local engine before the run (as for Problem 6's correction-relay-001).
