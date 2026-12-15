# rule-rebuild-001: dated clarifications (15 Dec 2026, relay #26)

Written by Claude Code (Anthropic) for the curator, who chose this route on 15 Dec 2026 (xz: "clarify + re-check").
They close the two outside reads' BLOCKINGs on the draft at
`research/open-work/drafts/rule-rebuild-001.json` (branch duet/rule-rebuild-001-draft, commit
31f96c50d8a8d076478c8ead3b2405092c8fe57c, sha256 365d94589bfac754543b40994a2b0613fc26390d88644e9e7f02bd580edff088):
Grok Bot (round 37 item 2A, OMN-FP-1797321174676-b7a2109d, B1) and Antigravity (item 10A,
OMN-FP-1797322258843-9570ee5d, B1 and B2). They register with the draft; the draft's words otherwise stand. No value is
set here: every curator value stays null until the curator's decision-log entry.

RR-CL1 (compared values; Grok Bot B1 = Antigravity B2). The values compared for a receipt are the fields its frozen
comparison rule (c2770dcd…, at 16ff45a) checks, MINUS six that no written rule defines: `receipt.content_sha256` (the
engine's seal), `rules_sha256[score.json]`, `adapter_sha256[binding.json]`, `adapter_file_sha256[binding.json]`,
`core_file_sha256[binding.json]` (hashes of code or code constants) and `replies_reparsed_differ` (the replay checker's
own count). These six are never asked for and never compared. This replaces the curator value `compared_fields`
(all | rule-outcomes) in kit #324: there is no "all".

RR-CL2 (NOT REBUILT; Antigravity B1). A program's row is NOT REBUILT when the program is missing, crashed, timed out, OR
printed output that is not exactly one JSON object, has a duplicate key, or lacks a field it was asked for (as kit #324
at 8c25238 already does). A value of the wrong type is compared like any other value.

RR-CL3 (L; Grok Bot N2, Antigravity NOTE-2B). L is a share of the scope's rows, 0 <= L < 1. With L below 1 a PASS
always has at least one TEXT SUFFICES row (all rows NOT REBUILT gives a share of 1, above L: INCONCLUSIVE).

RR-CL4 (agreement and equality; Grok Bot (2), Antigravity NOTE-2A). CODE DEPARTS needs the two programs to agree with
each other on EVERY compared field of the row (canonical sorted-keys JSON) while differing from the record; any other
mix is TEXT AMBIGUOUS. A program's value equals the record's under the frozen comparison rule's own equality
(receipt-replay-check.mjs equalUnder at 16ff45a). Whether a numeric tolerance applies, and how much, is a curator value
set at milestone 1, with no default (Antigravity showed a 1-ULP difference on legibility scores).

RR-CL5 (families; Grok Bot N1, N5; Antigravity NOTE-6). Milestone 2's and milestone 3's reviewer is neither Anthropic
nor either implementer family nor the kit builder's family. Each milestone's curator act names the reviewer's family,
since the completion JSON cannot enforce it.

RR-CL6 (pins; Grok Bot N3, Antigravity NOTE-3A). The reference rows are rows.jsonl sha256
6ca64b6b2dd29cd37ceb30396423ae61cab84017add71dacf52bfdecfaa569b9 at commit 38acc95 (branch rr-m3-run-2026-12-13). The
four elimination receipts' rule file is REGISTRATION.md at 25f90e5 (branch crux-elim-gated-arms). Milestone 1's act
pins every rule file and every code file the leak scan reads by 40-hex commit.

Checked before sending (evaluator lessons L-37-1, L-37-2): (a) one real reference row (legibility-001 phase 1) traced:
every field left after RR-CL1 (result, complete_families, score.<family>, sessions_scored.<family>) is defined by
PREREGISTRATION.md or DL-0112; (b) the table grid with RR-CL2-RR-CL4: every row gets exactly one of the four labels,
and every (rows, L) with 0 <= L < 1 gets exactly one of PASS, FAIL, INCONCLUSIVE (Grok Bot's enumerate.mjs, 1980
combinations, plus malformed output now NOT REBUILT).
