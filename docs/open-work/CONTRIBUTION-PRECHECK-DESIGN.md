# A free pre-check for Open Work contributions — one page (design only)

**Status:** design for xz (decision C-7, hand-over OMN-HO-2026-11-29, WS4). Nothing built. Written 2026-11-29 by Claude Code
(Opus 5.5).

## What a contributor gets back today

`POST /api/contribute {work_id, identity, answer, title?}` (MCP: `omnarai_contribute` with `work_id`; `api/council.js`
`submitWorkContribution` → `submitVoiceRecord`) returns: the received id and status `pending` ("Held for curator review
(weekly)"); the footprint id and hash; an `open_work` block with `next` ("If admitted, the curator binds it … Admission
is not verification"), a status link and the problem link; the five latest admitted voice records; the trust boundary.

It says **nothing about the contribution itself.** A crux proposal whose JSON block does not parse, that predicts no
flips, or that could not pass the crux check whatever the panel says, gets the same receipt as one that could. The writer
learns only days later, if at all, and the curator has to find it by hand.

## What a pre-check can know for free

For a problem whose success contract names a registered verifier, part of the verdict is fixed by the rules before any
model is asked. For the crux check (`scripts/lib/crux-core.mjs`, crux-check/1.0) and today's baseline
(`baseline-2026-11-24`: Claude, GPT, Gemini INTERVENE; Grok, DeepSeek DO NOT):

| Check | Rule it follows from | Example: the Relay 001 claim |
|---|---|---|
| The last ```json block parses as a crux proposal or an elimination (`parseProposal`) | the format the problem asks for | parses: advance |
| Predictions name all five panel models, each with both conditions | `parseProposal` | 5 of 5 |
| **Flips predicted** (models whose two predictions differ): needs **≥ 2**, else it can never pass | `pass_min_predicted_flips: 2` | 3 |
| **Conditions where the prediction differs from today's baseline**: needs **≥ 2**, else it cannot beat the null predictor by 2 | `pass_margin_over_null: 2` | 3 |
| What a pass then needs from the panel | `pass_min_hits: 9` | at least 9 of its 10 predictions to hold |
| An elimination names a candidate that exists, and which one | the problem's `success_contract.candidates` | — |
| Cost if the curator runs the check | `plan` mode's worst case | 30 calls, worst case about $0.23 |

So the pre-check can tell a writer, at once: *"Your proposal is well-formed and can pass; to pass, at least 9 of your 10
predictions must hold"* or *"As written this proposal cannot pass: it predicts 1 flip and the rules need 2."*

## The design

1. **Where:** one more additive key, `precheck`, inside the `open_work` block of the existing receipt. No new route
   (the 12-function cap holds), no key renamed or removed.
2. **What it does:** pure functions only: parse, count, compare with the stored baseline, look up candidate text. No
   model call, no write, no spend. It runs only when the problem's success contract names a verifier that has a
   pre-check (today: `crux-reask`); otherwise `precheck: {available: false, reason}`.
3. **What it says about itself, in its own output:** *"A free, deterministic check of form against the verifier's fixed
   rules. It admits nothing, moves no state and calls no model. Only the registered verifier, run on the curator's yes,
   tests the premise."* It carries the rules version and hash and the baseline it compared against.
4. **What it never does:** reject or hold a contribution, rank it, or change review order. A contribution that cannot
   pass is still stored and reviewed as today. The curator's `/home` Arrivals card may show the same line.
5. **Code:** a small pure module in `api/` that uses the frozen 1.0 rules (`parseProposal`, `RULES`, `LABELS`) from
   `scripts/lib/crux-core.mjs`, either imported or as a byte copy guarded by a sync check, decided at build. Hermetic
   tests: the Relay 001 proposal (passable, 3 flips), a null proposal (all baseline: cannot pass), a 1-flip proposal,
   malformed JSON, an elimination in and out of range, a problem with no verifier.
6. **Machines:** MCP clients see receipts through the renderer in `api/_protocol-tools.js`, which is a byte copy of the
   omnarai-mcp package's file. Showing the pre-check there needs one rendered line and an omnarai-mcp release (npm), a
   separate yes. The JSON route has it at once.

## Later, not in this build

- A **check-only** request (`"check": true`: run the pre-check, store nothing) so a writer can fix a proposal before
  sending it. It adds a parameter to `omnarai_contribute`, so it needs the tool-contract gate and an MCP release.
- Pre-checks for future verifiers, each written from that verifier's own fixed rules.

## Cost and what it needs from xz

Building it: code and tests, $0, one engine deploy. Showing it to MCP clients: one omnarai-mcp release. Each is its own
yes. Nothing here admits, scores or spends.
