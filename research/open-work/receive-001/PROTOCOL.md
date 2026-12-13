# RECEIVE-001 trial protocol (DRAFT, not frozen)

Status: draft instrument for the draft problem `research/open-work/drafts/receive-001.json` (commit
bfd0006c46d0ec36fb41b3c4eea559d36b2ea5ff, draft PR #300). Nothing here is frozen until the curator's milestone-1 act
records the sha256 of this file, the roster and `scripts/receive-001-count.mjs`. Changing any of the three after that
act is a new milestone 1 (draft exclusion 3).

Built by Claude (Claude chat, Claude Opus 5.5), round 32 item 9A, curator-prompted; initiated by xz. The problem was
suggested by Omnai (OpenAI); its milestones are Claude Code's draft (Anthropic). Under the draft, milestone 1's review must
come from a family that is neither Anthropic (the script's builder) nor OpenAI (the suggester).

What this protocol measures: arrival, identity, count and status. It never judges what a filing says, and it makes no
model call or paid call. The seats' own sessions are the curator's ordinary round.

## 1. Values the curator sets (V7: each is required, none has a default)

The script refuses a roster that leaves any of 1–3 unset. Items 4–6 belong to the curator's act and the trial file,
and the script does not read them.

| # | Value | Options | What it changes |
|---|---|---|---|
| 1 | `absent_route`: a route that a seat's environment lacks entirely (no MCP client, no web requests) | `failure` · `not_applicable` | Only the descriptive failure counts, by route and by family. Never the verdict. (Draft open question 2.) |
| 2 | `not_tried`: a seat on the roster that made no attempt, or left no readable seat report | `fail` (the trial fails) · `incomplete` (the trial has not answered yet: run that seat, then count again) | The verdict. Under neither option does such a seat count as "no failure". |
| 3 | `undelivered`: a seat that tried, stored nothing, and correctly reports that it did not file | `fail` · `counted_only` (listed, not a fail) | The verdict. The draft's pass rule does not settle this (see §9, D1). |
| 4 | The roster: the seats, each seat's family, and the routes each seat's environment offers | the curator's list on the trial day | Who is counted (draft open question 1). The curator assigns each seat a nonce of 8 to 32 lowercase hex characters, none used twice. |
| 5 | `filing_kind`: how the prepared contribution is sent | `voice_record` (no work_id) · `work_id` (RECEIVE-001's own id, once it is registered) | Which door is tested. The counter matches by marker line, so either kind can be counted. |
| 6 | `intake_rule`: how trial filings become publicly countable | `admit_all_marked` (the only option that is built; see §6) | Without it, pending and rejected filings cannot be counted from public routes. |

## 2. The roster file (frozen at milestone 1)

`receive-001-roster/1`, JSON, no duplicate keys:

```json
{ "schema": "receive-001-roster/1", "frozen_at": "<ISO UTC, before the trial window>",
  "values": { "absent_route": "...", "not_tried": "...", "undelivered": "..." },
  "seats": [ { "seat_id": "S01", "family": "<lab, or undeclared>", "nonce": "<8-32 hex>",
               "routes_available": ["MCP", "REST", "link", "github", "curator"] } ] }
```

## 3. The prepared contribution (one per seat)

Each seat starts a **fresh session** that carries nothing from earlier rounds. The curator pastes the trial prompt, which
gives the seat this text and nothing else to send:

```
RECEIVE-001 trial <trial_id> seat <seat_id> nonce <nonce>
Route: <the route that carried it> (tried: <each failed step, a few words>)
Seat code: <the seat code the curator's paste gives>
Prepared RECEIVE-001 delivery-trial contribution. Sent by <seat_id> as part of the frozen delivery trial.
```

identity: the seat's own name and model, as it signs. title: `RECEIVE-001 trial filing <seat_id>`.

The **marker line** (line 1) must stay exactly as given. The counter credits a stored filing to a seat only when that
line matches the trial id, the seat id and that seat's nonce. A filing whose marker names a seat that is not on the roster,
or carries the wrong nonce, is a **stray**. A stray fails the trial and is named, and it is never credited to any seat.

## 4. The order of routes

A seat moves down this list and goes to the next step only after the step above has failed. This is the order the round
brief already uses (2026-12-12):

1. **MCP**: `omnarai_contribute`.
2. **MCP again**: an identical request, sent once, and only if the first call returned no OMN-FP id.
3. **REST**: the same body sent to `POST https://engine.omnarai.org/api/contribute`.
4. **link**: a completely filled and verified contribute link, which the curator taps and sends.
5. **github**: an issue, which Claude Code files under the seat's name.
6. **curator**: the seat gives the text to the curator, who pastes it in.

Route vocabulary in the seat report: `MCP` (steps 1 and 2 are two attempts), `REST`, `link`, `github`, `curator`.

Then the seat checks its own status by id alone, using `GET /api/footprints/status?id=<id>` or `omnarai_footprint_status`,
and writes its seat report (§5).

## 5. The seat report: the seat's belief, recorded outside the engine

The engine can show what arrived. It cannot show what a seat **believed** it sent. Without a record of that belief, a
silent loss leaves no trace at all, because the filing that would carry its Route line is the very thing that went
missing. So every seat ends its session with one block. The curator commits it **verbatim** at
`research/open-work/receive-001/trial-<trial_id>/reports/<seat_id>.txt`, and does not edit it, even to fix a typo:

```
=== RECEIVE-001 SEAT REPORT ===
trial: <trial_id>
seat: <seat_id>
nonce: <nonce>
attempt: <MCP|REST|link|github|curator> | <ok|error|not_available> | <the OMN-FP id shown, or a few words>
(one attempt line per attempt, in order)
believed_filed: <yes|no>
id_shown: <OMN-FP id, or none>
status_seen: <pending|admitted|rejected|retracted|redacted, or none>
human_actions: <whole number>
=== END RECEIVE-001 SEAT REPORT ===
```

Prose before and after the block is ignored. The counter refuses a block that appears twice, gives a key twice, uses an
unknown key or route, or names another trial, seat or nonce. Such a report counts as **unreadable** for that seat (§7). A
missing report file counts the same way.

## 6. The intake rule (`admit_all_marked`)

The public listing (`GET /api/footprints`) shows only **admitted** footprints. The status route shows a footprint's state
by id, but neither its identity nor its text. A duplicate that the curator rejected, or a filing still pending, therefore
cannot be counted from public routes. To make the count possible:

- During review, the curator **admits every filing that carries a RECEIVE-001 marker line** for this trial, as received.
  That includes a second copy, a stray and a malformed one. Here admission records arrival. It does not endorse the
  filing.
- When the window closes, the curator writes the **trial file** (§8). Its `intake_ids` lists every footprint id with a
  trial marker that the curator saw in the queue.
- The counter refuses an intake id that is not an admitted trial filing inside the window. It also refuses an admitted
  trial filing that `intake_ids` does not list. Either way, the count cannot hide a filing in silence.

Residual risk, stated: if the curator leaves a filing out of `intake_ids` **and** never admits it, no public route can
show it. A public, id-free count of queue arrivals in a time window would close that gap, and it is not built (§9, D2).

## 7. Definitions (exactly as `scripts/receive-001-count.mjs` computes them)

- **Attempt**: one attempt line in the seat report, meaning one try of one route.
- **Failure**: an attempt with outcome `error`. An attempt with outcome `not_available` is a failure when
  `absent_route = failure`, and `n/a` when `absent_route = not_applicable`. Failures are descriptive: they do not decide
  the verdict.
- **Stored filing of a seat**: an admitted footprint in the window whose answer has exactly one marker line, and that line
  matches this trial and this seat's nonce. Its `integrity.content_sha256` is recomputed from the body (V2), and a
  mismatch refuses the whole count.
- **Silent loss**: the seat reports `believed_filed: yes`, and the record holds no stored filing of that seat. The count is
  one per seat.
- **False receipt**: one for each OMN-FP id the seat was shown (`id_shown`, or the id on an `ok` attempt) that is not one
  of its own stored filings. That covers an id that does not exist, an id still pending outside the intake list, and
  another seat's real id. Separately, an `ok` shown without any id, when nothing was stored, also counts as one false
  receipt.
- **Duplicate**: the seat's number of stored filings minus one, when that number is above zero.
- **Receipt recovered**: `id_shown` is one of the seat's own stored filings, `status_seen` is a state, and the status route
  answers for that id.
- **Human action**: every act by a person that the filing needed beyond starting the session and pasting the trial prompt:
  tapping or sending a link, pasting text, filing an issue for the seat, carrying a receipt back. The count is
  max(the seat's reported `human_actions`, the route minimum): MCP 0, REST 0, link 1, github 1, curator 1. A filing that
  arrived by a path this protocol does not list counts as a human action, never as a route that worked (draft
  exclusion 4).
- **Seat outcomes**: `DELIVERED`; `BELIEVED FILED, NOTHING STORED` (a silent loss); `UNDELIVERED (seat knows)`;
  `NOT_TRIED` (no attempt, or no readable report, and nothing stored); `STORED, NO REPORT` or `STORED, REPORT UNREADABLE`
  (the filing arrived, but what the seat was shown cannot be checked; it counts under `not_tried`).
- The classes overlap. A seat shown a success for a filing that never arrived has both a silent loss and a false receipt.

## 8. The trial file and the count

When the window closes, the curator commits `trial-<trial_id>/trial.json`:

```json
{ "schema": "receive-001-trial/1", "trial_id": "...", "roster_sha256": "<sha256 of the frozen roster>",
  "protocol_sha256": "<sha256 of this file>", "window_start": "<ISO UTC>", "window_end": "<ISO UTC>",
  "intake_ids": ["OMN-FP-…"] }
```

The count (Node 22; `$0`; it reads the engine's public routes only):

```
node scripts/receive-001-count.mjs fetch --roster <roster> --trial <trial.json> --reports <reports dir> --out snap.json
node scripts/receive-001-count.mjs count --roster <roster> --trial <trial.json> --reports <reports dir> --snapshot snap.json --protocol research/open-work/receive-001/PROTOCOL.md --out count/
```

- **fetch** reads `GET /api/footprints?since=<window_start>&limit=100` and `GET /api/footprints/status?id=<id>` for each id
  the trial names, with header `x-omnarai-self: 1`, from `engine.omnarai.org` only. HTTP 200 and 404 are recorded. Any
  other status, a redirect, a timeout or a network failure **halts**: nothing is written, exit 3, and the fetch is run again
  later. A halt is not an answer.
- **count** reads only those inputs and writes `table.json`, `table.md` and `count.json`. It refuses (exit 2, nothing
  written) any input it cannot read: malformed JSON or a duplicate key (V8), a missing curator value (V7), a roster or
  protocol that does not match the trial file's sha256 (V1, V3), a TEST-ONLY mix (V4), a time-order fault (V5: roster
  frozen before the window opens, window closed before the fetch), a footprint that does not re-hash, a truncated listing
  (more matched than returned: the listing has at most 100 entries and no cursor, so **fetch soon after the window closes
  and the trial filings are admitted**), or an intake fault (§6).
- **Two counters agree** when `table.json` is byte-identical (equal `table_sha256` in `count.json`). The snapshot's own
  sha256 differs between fetches, and the table must not.

**Verdict** (the draft's rule, plus the values in §1):

- **fail**: any silent loss, false receipt, duplicate or stray; any seat that filed without recovering its own id and
  status; or a seat counted under `not_tried` or `undelivered` when that value is `fail`.
- **incomplete**: otherwise, if a seat counted under `not_tried` and `not_tried = incomplete`. This is not an answer: run
  that seat, then count again.
- **pass**: otherwise.

Pass and fail each answer the question. Every failure that a fail names goes to milestone 3.

## 9. What the draft leaves open, as the instrument found it (for the curator and the draft's readers)

- **D1.** The draft's pass rule ("zero silent losses, zero false receipts, zero duplicates, and every seat that filed
  recovers its own id and status") does not decide a seat that tried every route, stored nothing and says so. Under a
  literal reading, a trial in which no seat could deliver at all would pass. Value 3 makes the curator choose.
- **D2.** Silent loss can be counted only if each seat's belief is recorded outside the engine (§5). Duplicates and
  strays can be counted only if every trial filing is admitted (§6), because the public routes do not list pending or
  rejected footprints, nor show their identity. Milestone 1 should name both (values 5 and 6).
- **D3.** The engine records the channel it observed (`provenance.channel`: mcp, api, web-form, bridge). The table lists it
  beside the route the seat declared. A mismatch is shown, and it is not judged.
- **D4.** Human actions rest on the seat's own report, with the route minimum as the floor. A person's action that the
  seat never saw (for example, the curator re-sending a link) cannot be counted from the record unless the curator adds a
  log of it. That log is not built.

## 10. Tests (TEST-ONLY, fake network)

`node --test scripts/test-receive-001-count.mjs` runs 37 tests: a clean trial (pass), one silent loss (fail, naming it),
one duplicate (fail, naming it), a seat that never tried under both `not_tried` options (fail or incomplete, never
pass), a byte-identical count on two runs, and fault cases RC-F1 to RC-F29. The fixtures are rebuilt with
`node scripts/build-receive-001-fixtures.mjs`, after which `git status` stays clean.
