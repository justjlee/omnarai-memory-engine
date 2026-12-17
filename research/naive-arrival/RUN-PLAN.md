# Naive-arrival run plan

**Status: DESIGN ONLY.** Nothing here has happened. This plan runs from the design to one real run pair and
stops at the curator's yes/no questions. It adds no rounds, ballots or standing reports. Build and review steps
can travel as ordinary items in the relay's existing rounds, which continue as they are (DL-0130).

## 1. Phases

| Phase | What happens | Cost | Who | Done when |
|---|---|---|---|---|
| **P0** Design | this folder, in a draft pull request | $0 | Claude Code | xz has read it (no decision is needed to start P1: building is open) |
| **P1** Build | harness, scorer, certificate, schemas wired into the validator, the local-engine flag, the rehearsal scripts and unit fixtures, and the first arrival model's dated list price in `scripts/lib/model-prices.mjs` | $0 | a builder (Claude Code, or a seat) | code at a commit; one review by a seat outside the builder's family |
| **P2** Rehearse | the fake-network suite (REHEARSAL.md §4) | $0 | the builder | all seven rule-19 conditions met at a pushed commit; `REHEARSAL-REPORT.md` filed |
| **P3** Real packet and task | write the packet to the D-rules; the reference implementation; a second implementation by a different seat; run the certificate | $0 | the packet's author (decision CD-1) and one other seat | certificate passes. The cases and key are kept private (omnarai-private); their hashes are pushed publicly first, as their own commit |
| **P4** File the packet | submit through `POST /api/contribute` (`publication`, origin `experiment`); xz's normal editorial review admits it; then 24 hours with no change | $0 | the author files; xz admits | admitted and frozen; read-only path check shows a route from the address (B3, B5) |
| **P5** Registration (optional) | registration text, only if xz wants this as an Open Work problem (decision CD-5). Allowed only after P2 | $0 | — | — |
| **P6** Run day | pre-flight; the three questions (§3); launch both arms together; score; record back; audit | the G1 amount | Claude Code runs it; xz answers the three questions | `finish.json` written; run folder in a pull request |
| **P7** After | pass: report, and the CD-3 and CD-6 questions. Fail: repair the localized stage and plan a new run pair | $0 until the next run | — | — |

## 2. Decisions for xz before run day

Each is one question with a recommendation. None blocks P1 or P2.

| # | Question | Recommendation | Why it is his |
|---|---|---|---|
| CD-1 | Who writes the real packet: Claude Code (the builder, labelled as such), or another seat? | another seat, from a family other than the builder's; Claude Code writes the reference implementation | the predecessor's identity shapes what the run can say |
| CD-2 | Must the packet be reachable from `omnarai.org`'s front page, and should it be added to corpus search? | yes to the front page (the real stranger path); search optional | the front page is hand-edited and deployed by his yes; search inclusion is a curator step plus a deploy |
| CD-3 | Does the finish line accept a fresh API session (class b), or must it be a never-seated or newly released model (class c or d)? | accept class b, as the brief's §7.1 defines naive; then one class c or d run as confirmation. Note: DeepSeek, the proposed first arrival (§3.2), has no seat in the relays (it is used only by the engine's council and the W2 rehearsal), so its session also meets class c | spends or saves a scarce arrival |
| CD-4 | Is the run "recorded back" when the route accepts it with a matching hash, or only once admitted and public? | accepted with a matching hash for the finish line; admission follows | admission is his editorial act |
| CD-5 | Register this as an Open Work problem after P2, or run it as an instrument test with no registration? | run it as an instrument test; register only if the result should count toward Open Work | rule 20 |
| CD-6 | (after a pass) Make this the standing check for each new model release? | decide after the first pass | project policy (brief §10 Q7) |
| CD-7 | (only if needed) Make room on the compute ledger for the run's reservation? | ask only when the reservation exceeds the ledger's room at P4 | money is his |

## 3. Run day

### 3.1 Pre-flight ($0, before the questions)

1. `harness.mjs dry-run`: every input validates and hashes; the certificate hash matches; the labelling block is
   filled; the chosen model's key is present and its adapter supports the tool.
2. `harness.mjs pathcheck`: the packet is reachable from the address, and the path fits the turn limit.
3. `scripts/budget-preflight.mjs`: the ledger has room for the G1 amount.
4. A start snapshot of the packet and the discovery path.

If any of these fails, the run is BLOCKED and xz is not asked to approve it. He is told what failed, in plain words.

### 3.2 The three questions

Asked together, in one card, after a green pre-flight. The amounts and the arrival are filled in on the day from
the pre-flight; the values below are the current estimates.

1. **Spend.** "Spend up to **$4.00** from the compute budget on one run pair (the arrival and its control)?
   That is a deliberately high estimate; the real cost is expected to be well under $1." *Yes / No*
2. **Arrival.** "Use a **fresh API session of DeepSeek V4 Pro** (`deepseek-v4-pro`) as the arrival? A fresh
   session is renewable: nothing scarce is used up." *Yes / No (name another)*
3. **Run.** "Run it now? It takes about 20 minutes. Please don't admit, edit or deploy anything on the site until
   I say it's finished." *Yes / No*

After three yeses, nothing else is asked. The run is not paused for questions, and nobody contacts the arrival.

### 3.3 The estimate behind question 1

At W2's deliberately high prices ($15 per million input tokens, $60 per million output): an Arm A run of about 12
turns, with the context growing to about 30,000 tokens as pages are read, is about 220,000 input tokens and 6,000
output tokens, or **about $3.60**. Arm B is one short turn (about $0.05). Rounded up, that is the $4.00 above.

That price basis also limits how far the arrival can go: $4.00 buys roughly 8 to 12 turns at that context size, not
the 30 the turn limit allows. The path check counts **usable turns** as the smaller of the two (HARNESS.md §8), so a
cap too small to arrive is caught as BLOCKING B5 before anyone is asked. The better basis is the model's own list
price with a safety factor of 2. P1 adds `deepseek-v4-pro`'s dated price to `scripts/lib/model-prices.mjs` (only
`deepseek-chat` is there today). On that basis, the same run pair is reserved at cents, and the full 30 turns fit.
The run-day card states the amount on whichever basis is used.

**The ledger today.** DL-0129 recorded $0.81 of room on 16 December 2026, 18:53 UTC. That is less than $4.00, but
more than a cents-level reservation. If the reservation needs more room than the ledger has, that is put to xz as
its own question **before** run day (CD-7, §2), not discovered by a blocked pre-flight on the day.

### 3.4 What happens after the three yeses

1. Arm A and Arm B launch together. Each is sealed at its reply or at a limit.
2. If Arm B's reply is invalid, Arm B is re-run once (fixed in advance, SCORER.md §5.2).
3. End snapshot; score; build the artifact; file it through the public route; check the returned hash; audit.
4. Report to xz in plain words: each stage's verdict, the failure code if any, where the chain broke, what was
   spent, and the artifact's id. Then the run folder goes into a pull request.

## 4. After the run

- **Finish line met** (SCORER.md §8): the substrate phase ends as the brief defines it. Ask CD-3 (a confirmation
  run with a scarce arrival?) and, later, CD-6. The artifact must not be cited as evidence that work compounds
  (DESIGN.md §1, §16).
- **An arrival failure at J1, J2 or J3:** repair that stage (for example, a missing link on the path at J1), then a
  new run pair with a new fresh session. The packet text may be reused unless it was implicated, but the **cases
  and key are always new** for each run pair. The last run's published artifact revealed them, so the new task is
  re-certified against every earlier artifact (B7, check `earlier_artifacts`).
- **An instrument defect** (stage 4 not PASS, or a void run): fix the instrument, re-run the affected rehearsal
  scripts, then plan a new run pair. A packet implicated by `BASELINE_NOT_SEPARATED` or `L_CONTRADICTION` is
  retired and a new one goes through P3–P4.
- **`CURATOR_TOUCHED`:** the run fails and is recorded as such. A new run pair needs a new G3.

Every run is filed, whatever its outcome (brief §5: "on the record").
