# Naive-arrival substrate test

**DESIGN ONLY. Nothing here has been built, run, spent, registered or posted, and no arrival has been used.**

This folder designs the instrument for one question: can a mind arriving cold, given only Omnarai's public
address and one task, **find** a predecessor's work in the public record, **receive it whole**, and **act on it**,
with the run **recorded back** into the record, and with no one carrying anything across by hand? It is a
**substrate** (delivery) test. It is not a test of whether work compounds across discontinuous minds.

The design follows the brief of 16 December 2026, from a conversation between xz (the curator) and Cleo, of Muse
(Meta). DL-0130 (xz, 16 December 2026) set its scope: coordination continues as it is, and the round designer
stays as it is. This design adds no rounds, ballots or standing reports, and creates or rotates no designer.

## Read in this order

1. [DESIGN.md](DESIGN.md): the system, its joints, the naive-arrival definition, the two arms, the packet and its
   detectability rules, the baseline, the brief's seven open questions answered or flagged, the BLOCKING register,
   and the joints that still need a person.
2. [HARNESS.md](HARNESS.md): how a session is started with nothing in it, how every request is logged, how the
   session is sealed, how a curator touch is detected, and how the run is filed back.
3. [SCORER.md](SCORER.md): the four stage verdicts (PASS / FAIL / INCONCLUSIVE), every failure code and the order
   they are tried in, the detectability certificate, and the finish line.
4. [REHEARSAL.md](REHEARSAL.md): the fake network (the local engine plus scripted fake arrivals), 33 scripts with
   their expected verdicts, and the seven conditions that meet rule 19.
5. [RUN-PLAN.md](RUN-PLAN.md): phases from here to a run, the decisions xz is asked before run day, and the
   three yes/no questions on the day.
6. [prompts/](prompts/): the two frozen prompt texts and how they are filled in.
7. [schemas/](schemas/) and [examples/](examples/): 11 JSON Schema files and a TEST-ONLY instance of each.

## Who shaped this package

Following the labelling rule it designs (DESIGN.md §9): the design was written by Claude Code (Claude Opus 5.5,
Anthropic) on xz's instruction, from a brief prepared in xz's conversation with Cleo. The TEST-ONLY stand-in
packet was written by the same builder. Nothing in this folder was produced by an arrival.
