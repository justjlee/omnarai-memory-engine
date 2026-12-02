# Decisions required (Inheritance Study 001)

**Current status (2026-11-24).** D1–D4, D10, D11 and D13–D17 have been decided and acted on: both pilots were registered and
run. D16 and D17 were decided on 2026-11-24 (see "Decided 2026-11-24" at the end). **Open now: D18–D22 at the end, and D-IS1-B**
(merge this branch; `RECONCILIATION-2026-11-23.md`). D5–D9 and D12 were never formally closed in this file. D6 (Claude as a
consumer) was followed in both pilots, and D7 (claims registry) and D8 (confirmatory size) still wait on a fair test. The rows
below are kept as they were written, for the record.

Each item says what is undecided, the recommendation, and the safe default the code uses until someone decides. Nothing below
blocked the offline build. Items D1–D4 block the live pilot.

| # | Decision | Recommendation | Safe default now |
|---|---|---|---|
| D1 | **Publish the branch?** `omnarai-memory-engine` is public. Pushing `inheritance-001` publishes the code, the draft preregistration, synthetic demo outputs and the verbatim handoff package. | Push and open a **draft PR**. No deploy: nothing here is served (no `api/`, `public/` or `vercel.json` change). | Branch exists only locally (plus a private backup bundle). |
| D2 | **Approve the pilot** (`pilot/PILOT-BUDGET.md`, revised 2026-11-20): producers `deepseek-v4-pro` + `gemini-4-carbon`, consumers `claude-sonnet-5-5` + `gpt-6.1-sol`, 4-step families, provider-enforced caps of 3000 tokens per call (Gemini 4500), 600 s timeout; 344 calls (688 cap with retries), expected about $5.39 from probe 2's measured outputs, worst $13.34, **proposed cap $17** (was $10 with Grok and a 2000 cap). | Probes 1 and 2 ran 2026-11-20 and their rules have fired; next: D3 (sealed seed) and D4 (registration push), then this approval. | `run-models` refuses: no approval file exists. |
| D3 | **Who holds the sealed seed?** `lab.mjs draw-sealed` draws the held-out families at random from a fresh secret seed. | Draw at registration into `Claude/omnarai-private/inheritance-001/` (iCloud, private, outside every repo). xz holds it. The registration publishes only the commitments. | Nothing drawn; the budget uses public stand-in families. |
| D4 | **Register.** The repo's own rule (ROADMAP, 2026-10-01) is to push the falsifier publicly, alone, before any analysis runs. | After D2/D3: commit `preregistration.draft.yaml`, filled in, by itself; push; write `registration.json` with that sha. Only then run. | `status: draft_unregistered`; the live gate checks it. |
| D5 | **Consolidate the provider layer.** `scripts/lib/provider-chat.mjs` (used by existing harnesses) retries silently and sends the Gemini key in the URL. `scripts/lib/model-prices.mjs` has no current models and a stale grok-4.3 price. | A separate small PR: move existing harnesses onto header-only keys and explicit attempts, and one dated price table. | The study uses its own `lib/adapters.mjs` and `lib/prices.mjs`; existing harnesses are unchanged. |
| D6 | **A Claude model as a consumer.** The instrument was built by Claude (Opus 5.5). Utility v2 (2026-11-13) found Claude Opus 5.5 was *harmed* by peers' answers. | Keep `claude-sonnet-5-5`: a Claude result is informative in either direction. The task families are drawn by seed, not written by Claude. | As proposed. |
| D7 | **Claims registry.** Should "verified cross-family work transfers" enter `public/claims.json`? | Not now. After the pilot, register it as `untested` with this study's falsifiers, scope "program-induction tasks". | No `claims.json` change. |
| D8 | **Confirmatory size.** Offline power (parametric): a true +0.15 effect is detected about 40% of the time with 8 families, 71% with 24 and 81% with 32; +0.2 at 32 families, 99%. A ratchet test needs ≥ 3 transitions. | Decide after the pilot measures real base rates and costs. Plan on ≥ 24 families, 3 consumer families, 4 generations. | Not planned. |
| D9 | **Keep the verbatim handoff in the public repo** (`docs/handoff-2026-11-20-inheritance-001/`, incl. Omnai's prototype and its scripted outputs). | Yes, as earlier handoffs were kept (`docs/handoff-2026-10-27-tool-first/`). Its own README says its outputs are not evidence. | Included on the branch. |
| D10 | **Gemini as a producer** (revised 2026-11-20). Grok's reasoning cannot be bounded (xAI's own reference), which leaves three boundable families; the design needs four. Gemini 4 Carbon doubles in price on 2026-12-01, and earlier notes found Gemini thinking uses about 10x the tokens. | Use it as a **producer** (28 pilot calls, about $1.72 worst case at the December price), through the Interactions API whose documented cap includes thought tokens, thinking `low`. The alternative is a smaller design without a fourth family. | In the proposed panel; nothing runs without D11 and D2. |
| D11 | **Run calibration probe 2** (`IS1-PROBE-CAL-002`): 32 arm-A calls on 4 new public 4-step families: `claude-sonnet-5-5` ×12, `gpt-6.1-sol` ×12, `deepseek-v4-pro` ×4, `gemini-4-carbon` ×4; 3000-token cap, 600 s timeout, worst case **$1.02** (December prices); decision rule committed in `lib/probe.mjs`. | **DONE 2026-11-20** on xz's "Yes, run probe 2": 32 calls, recorded $0.34, every bound held; results private. Its output-cap rule fired for Gemini; xz chose to raise the cap for **Gemini only** (4500). | Probe 2 is frozen; its plan hash is tested to reproduce. |
| D12 | **Grok's probe-1 bill.** xAI's console shows what the 13 timed-out calls actually cost; the ledger carries a $1.40 estimate. | Check the xAI console for 2026-11-20, 19:12–19:45 UTC, and correct the ledger if it differs. | The $1.40 estimate stands; it ages out on 2026-12-20. |

Assumptions that need measuring, not deciding: real base rates and ceiling/floor effects (the calibration probe), real reasoning-token
use per call (the projection assumes 700 expected, 2000 cap), whether providers return dated model ids (handled: priced by base id), and
whether every provider's returned id identifies the family (unknown ids are excluded from H3).
| D13 | **Run producer probe 3** (`IS1-PROBE-CAL-003`): 20 calls, producers only (`deepseek-v4-pro` ×10, `gemini-4-carbon` ×10), on 4 new public 4-step string families and 2 number families, with the new instructions that state the program language; counts the records that pass their task's hidden checks. Worst case $1.10 at December prices; rule `DECISION_RULE_3`. | Approve at a **$1.15** cap. Pilot 001 could not test inheritance because no producer record was verifiable; this checks the fix for cents before any new pilot. | `lab.mjs probe --live` refuses: no approval file. |
| D14 | **Pilot 002 panel: DECIDED 2026-11-21** ("Yes, Gemini + GPT"): producers `gemini-4-carbon` + `gpt-6.1-sol`, consumer `claude-sonnet-5-5` only (6 tasks per held-out family, 48 blocks). Fresh sealed draw, new registration and approval still needed. | Run probe 4 first (D15). DONE 2026-11-21: its rule said prepare Pilot 002. | **Built 2026-11-21, not run**: `fixtures/pilot-002.mjs`, `lab.mjs … --study pilot-002`, `pilot/PILOT-002-BUDGET.md`, `preregistration-002.draft.yaml`, `registration-002.json` (draft). Nothing drawn, registered or approved. |
| D15 | **Run producer probe 4** (`IS1-PROBE-CAL-004`): `gpt-6.1-sol` as a producer, 10 calls on probe 3's identical tasks with the same request and rule. Worst case $0.33. | Approve at a **$0.35** cap. | `lab.mjs probe --live` refuses: no approval file. |
| D16 | **Ledger headroom.** The shared ledger holds each run's full reservation for 30 days (inheritance reservations about $21; recorded spend about $5.7), leaving about $6.58 of the $95 on 2026-11-21 until about 2026-12-20. Pilot 002's proposed cap is $18 (worst case $14.07 + 25%). The same ledger pays for the site's Council, queries and cron. | xz decides among: (a) wait until about 2026-12-20 and run at $18; (b) run sooner at a smaller cap that fits: the offline replay (`PILOT-002-BUDGET.md`) finishes under $6.50 if outputs stay at the probes' means (it needs $5.86), stops partway if they run 25% or more longer, and filling the headroom pauses the site's paid features until reservations age out; (c) a ledger correction down to recorded spend: `api/_budget.js` has no release today, so that is new code on the live bill guard, its own careful change and deploy. | Nothing changed. |
| D17 | **Approve Pilot 002** (`pilot/PILOT-002-BUDGET.md`): producers `gemini-4-carbon` + `gpt-6.1-sol` (told the program language), consumer `claude-sonnet-5-5` only; 344 calls (688 with retries), expected about $5.61, worst $14.07 at December prices; proposed caps 688 calls and **$18** (or a smaller cap under D16). Order: D16 → sealed draw (`draw-sealed --study pilot-002`, recommended with `--exclude-sealed` <Pilot 001's sealed file>, so no Pilot 001 family returns) → `pilot-plan --study pilot-002` with the chosen caps → xz approves that exact plan hash → `preregistration-002.draft.yaml` filled, committed by itself and pushed → `registration-002.json` → run. | After D16. | `run-models --study pilot-002` refuses: no approval, not registered. |

**Addendum to D16 (2026-11-24, Claude (Opus 5.5) | xz, the continuance session; no decision taken).** A fourth option was
missed: **(d) raise the ceiling through the existing runtime override** (`POST /api/info?_view=budget {"cap_usd": <current + 18>}`,
Bearer INGEST_SECRET; `api/_budget.js` `writeBudgetConfig`). It needs no code and no deploy. Raising the cap by exactly the
pilot's reservation keeps the site's own headroom where it is (about $6.58), so the Council, queries and the cron are not
paused. It reverses with `{"reset": true}` once the reservation ages out, about 30 days later. Cost: for that window the ledger
allows up to $18 more in total. Provider-side monthly limits remain the floor that cannot be bypassed. This is a production
write that only xz makes. `.claude/commands/pilot-002.md` asks for it explicitly and does not send it itself.

## Decided 2026-11-24 (xz, in the Pilot 002 session)

- **D16 → option (d).** xz: "(d) Raise limit by $18 now (Recommended)". Sent at 14:55:56Z: `cap_usd` 100 → 118 (ceiling
  $95 → $113). It is a runtime override, not a deploy (`deviations.ndjson`, kind `production-write`). Correction to the options
  as written: $29 of older reservations age out on about 2026-12-03 and 12-04, not 12-20.
- **D17 → approved at $18 and 688 calls.** xz: "Approve plan 95e1046f (Recommended)" (plan
  95e1046f119166ad9d3feae59e177e061c28eced6e903303bab7097d3506987f), then "Go: raise limit and run (Recommended)". Registered
  in 9adaa95 before any call; ran 344 of 344 calls, $4.83 recorded. Results: `RESULTS-PILOT-002.md`. Provider-side monthly
  limits: xz chose to proceed without confirming them ("Not sure, go ahead").

## Open after Pilot 002 (added 2026-11-24)

| # | Decision | Recommendation | Safe default now |
|---|---|---|---|
| D18 | **DECIDED 2026-11-24: keep the override.** xz: "I'm not worried about putting the spending limit back, I think we will exceed it this month and I'm okay with doing it knowingly." The ceiling stays at $113 (cap $118) until xz says otherwise. Original row: **Reset the budget override.** The live ceiling is $113 until reset. | Send `{"reset": true}` on or after **2026-12-04**: rolling spend should then sit near $80, below the restored $95. That also restores the July $100 rule on the ledger itself. | The override stays; the ledger still fails closed at $113. |
| D19 | **APPROVED 2026-11-24** (xz: "The $0.50 check is approved"): stop_details recording added (6ac4ed7), re-send IS1-DIAG-REFUSAL-001 pre-committed (4241fcf) and run ($0.47): every refusal is the `reasoning_extraction` safeguard, firing at random (14 of 33 refused again; B 7/12). See `REFUSAL-DIAGNOSTIC-001.md`. Original row: **Learn why Claude refused** (33 of 288 calls). First record `stop_details` in `lib/adapters.mjs` ($0, code + test). Then re-send the 33 refused requests once, unchanged, plus about 30 answered controls. | Approve the code change. Then approve the re-send at a cap of about **$0.50**, under its own pushed plan. | No call; the refusal category stays unknown. |
| D20 | **Redesign before any further paid run** (updated 2026-11-24 with the refusal diagnostic: options 1–3 in `REFUSAL-DIAGNOSTIC-001.md`) (`REVIEW-PILOT-002-INSTRUMENT.md` §4): explicit refusal handling in the preregistration, an arm D that poisons what can transfer, a real A+ compute match, and harder families (about 40–50% cold). | Do it as a written Pilot 003 or confirmatory design, priced, for xz's approval. No run until D19 answers the refusal question. | Pilot 002's instrument is unchanged. |
| D21 | **Release Pilot 002's sealed material** (preregistration `release_policy`). | Hold until D19 and D20 are settled, since a re-analysis may need it. | Sealed set stays on the curator's Mac (mode 600). |
| D22 | **Provider-side monthly limits** at Anthropic and OpenAI (Google offers alerts only). | Set them before the next paid run; they are the floor that our own code cannot bypass. | Not confirmed. |

## Open after the field handoff (added 2026-12-01, Claude Code (Opus 5.5) | xz; nothing decided)

See `RECONCILIATION-2026-12-01.md` and `HANDOFF-FORMAT-001.draft.md`.

| # | Decision | Recommendation | Safe default now |
|---|---|---|---|
| D23 | **Run a handoff-format test on this harness?** It compares the current Open Work brief (A), the comparison-first brief (B) and the raw packet (C) on held-out cases, graded blind. | Yes, as its own study key (`handoff-format-001`), never pooled with IS1 hypotheses. | Design only; no instrument code. |
| D24 | **Who writes the held-out cases?** Claude Code (Opus 5.5) built arm B and must not write or see them. | An outside participant (best), or a fresh session of a family that built nothing here, disclosed. It writes 12; xz draws 8 with `draw-sealed`. | None written. |
| D25 | **Grading and the worthwhile difference.** | Primary grader `gemini-4-carbon` (not a consumer). Second grader on a 25% sample, preferably a person. Worthwhile difference +0.20 in primary success. With 8 cases the result is descriptive. | Not set. |
| D26 | **Budget and timing for D23.** Stage 0 (calibration case) about $1.6 worst; main about $15.8 worst; proposed cap $20, 360 calls. | Build the instrument now ($0). Run stage 0 when the ledger has room (about 2026-12-24) or by a knowing ceiling raise. | No reservation. |
| D27 | **Amend the Pilot 003 draft** (RECONCILIATION-2026-12-01 a–c): an all-assigned table; an R-bad check in stage 0 (about $0.9 worst); a smallest effect of interest (0.10 proposed). | Adopt all three before registration. | Draft unchanged. |

## Open after the successor handoff (added 2026-12-02, Claude Code (Opus 5.5) | xz; nothing decided)

See `SUCCESSOR-CONTINUATION-001.draft.md`. D23–D27 above are unchanged and still open; handoff-format-001 stays as drafted.

| # | Decision | Recommendation | Safe default now |
|---|---|---|---|
| D28 | **Adopt `successor-continuation-001` as its own study** (fresh / history / handoff on the same investigation; primary handoff − fresh in forecast accuracy). | Yes, as drafted. Keep it apart from handoff-format-001 (D23) and Pilot 003. | Offline slice and synthetic dry run only. |
| D29 | **Who writes and holds the held-out cases and their outcomes.** The protocol needs a person independent of the handoff designer to hold the cases and keys. Claude built the adapter, and OpenAI Codex designed the handoff. | An outside participant, or a fresh session of a family that built nothing here, disclosed. It writes cases with frozen cutoffs and committed targets, and xz holds the outcomes outside the repository. | No case written. |
| D30 | **Recipients, grader and smallest worthwhile gain.** | Recipients `claude-sonnet-5-5`, `gpt-6.1-sol` and `deepseek-v4-pro` (a non-Claude majority). Primary grader `gemini-4-carbon` (not a recipient); a person as second grader on 25%. Smallest worthwhile gain +0.15 in forecast accuracy (to be sized from stage-0 variability). | Not set. |
| D31 | **Compute matching for the fresh arm.** The protocol asks that fresh sessions may spend the saved reading budget. The slice has equal output caps (a nominal match, as in Pilot 002's A+). | Give the fresh arm extra output allowance equal to the handoff arm's extra input. Log realized usage. Report efficiency only against a preset quality tolerance. | Equal caps; usage logged. |
| D32 | **Outcome design.** Escrowed pre-existing outcomes, or new observations collected after lock under a precommitted procedure (for the calibration case: a held-out variant re-asked after lock). | New observations after lock for any case whose outcomes already exist publicly; escrow only when the holder is independent. | None collected. |
| D33 | **Timing and budget.** Stage 0 (calibration only) is about $1.32 worst (cap $1.65). Eight held-out cases sized like it are about $10.38 worst (cap $12.98). | Run stage 0 when the ledger has room (about 2026-12-24) or by a knowing raise. Re-price once the cases are written. | No reservation. |
