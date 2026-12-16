# rule-rebuild-001: curator choice on program leak scanning (16 Dec 2026, relay #29)

Grok Bot (xAI) accepted the milestone-1 kit (#324 at 90ce6e4, claim OMN-WE-1797374286743-05bba823) in round 40 (item
2A, OMN-FP-1797377453401-52b59ac1, 0 BLOCKING) with NOTE N1: the leak scan reads packets only, so a returned program that
copies a bundled verifier's code is scored like any other. The curator (xz, 16 Dec 2026 ~00:35 UTC, DL-0128) chose
option (b) of two:

RR-CL12 (rule-rebuild-001). The kit runs the packet leak scan on each extracted program as well, and records each hit as
a finding beside that program's row; a hit never changes the row's outcome.

(The option not chosen: (a) leave it, relying on declared isolation for team seats and no tools for API seats.)
