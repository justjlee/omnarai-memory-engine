# Problem 6 (correction-relay-001), milestone 3: run-day checklist (DRAFT, revision 2)

_Revision 2 written 2026-12-12 by Claude chat (Anthropic, Claude Opus 5.5), round 22 item 9A, curator-prompted;
initiated by xz. Revision 1 (105bd05, round 21) was written for the runner at #242 (85ac174). This revision is written
for the guarded runner, draft PR #247 (branch p6-run-guards, ed05719, stacked on #242), which writes a journal as the
run goes, writes a start marker before the reservation and refuses a second start, refuses an approval from another
UTC day, refuses `I_ACCEPT_SPEND`, and refuses a dirty tree or a HEAD other than the registered commit. Inputs read:
the registration (registration-r21 at 85c0fd8, registered by DL-0088), #242 and #247 at ed05719, DL-0087, Kimi's
review of the registration (OMN-FP-1797031566785-89935999, N1 and N2 folded in at section 11) and my round-21 findings
(OMN-FP-1797031008814-98334c52). Nothing here changes the registered design or the runner. It lists the order of
operations, what each command prints when it is right, and the one next step after every way the run can stop.
What changed from revision 1 is listed in section 12._

**This page assumes #247 is in the code at X.** If the curator runs the #242 code without #247, revision 1 (105bd05)
is the checklist, not this one.

**Who does what.** The **curator** (xz) gives the dated yes, records the acts and reads the ledger. The **operator** is
whoever types the commands (Claude Code on xz's machine, unless the curator names someone else). Every step marked
_curator_ is not the operator's to decide.

**What `$KEYS` means.** One env file, passed with `--env-file`, holding `OPENAI_API_KEY`, `GEMINI_API_KEY`,
`DEEPSEEK_API_KEY`, `BLOB_READ_WRITE_TOKEN` and `PRIVATE_BLOB_READ_WRITE_TOKEN` (the last two for the budget ledger).
It is never printed, committed, copied into the repository or pasted anywhere.

**What `<PRIVATE>` means.** The folder `cli.mjs seal --private` wrote on 2026-12-08 (cases, key and seed of the sealed
held-out set). It is never in the repository and never pushed until the curator releases it at milestone 4.

**What `MARKER` means.** The start marker,
`research/open-work/correction-relay/live/STARTED-correction-relay-001.json`, beside the run sheet. Run mode writes it
after every check and before the ledger reservation, and never removes it. While it exists in a checkout, run mode in
that checkout refuses to start this study again. **It is never deleted, moved or renamed to "retry"** (section 4b says
what happens instead). It holds `study_id`, `out`, `written_at`, `approved_at` and `run_sheet_sha256`.

**What "started" means on this page.** The run has started when the runner has sent its first paid call. A refusal
before that (including a refused ledger reservation) is not a start, even though the marker may then exist. DL-0087
does not define the word; this is the page's reading until the curator says otherwise (N4, section 10).

---

## 1. When

- **The run day is a UTC day.** 16 Dec 2026 UTC is **19:00 Tue 15 Dec to 19:00 Wed 16 Dec, US Eastern** (UTC−5).
- **Start window (DL-0087):** any UTC day from 16 Dec up to **23 Dec 2026 23:59 UTC (18:59 Wed 23 Dec Eastern)**, each
  run day with its own dated yes. If no run has started by then, see section 8.
- **The approval file must be written on the run's UTC day** (run mode refuses otherwise, P6-RD-2). On the US East
  Coast that means **after 19:00 Eastern the evening before**: an approval written at 18:30 Eastern on 15 Dec is dated
  15 Dec UTC and is refused at 19:30 Eastern the same evening (checked, section 9). Write it, and start, in the same
  UTC day.
- **How long it takes is not known.** The runner makes 48 calls when nothing goes wrong (24 relays × one first session
  and one final session) and at most 144. Calls run one at a time; each has a 300-second deadline, so the bound is
  144 × 300 s = 12 hours. The real time depends on the providers and has never been measured on this panel.
- **Start in the first half of the UTC day** (by 12:00 UTC = 07:00 Eastern). Starting between 00:00 and 03:00 UTC
  (19:00 to 22:00 Eastern the evening before) leaves the most room.
- **Midnight UTC.** The approval is checked once, at the start; a run that is still going at 00:00 UTC is not stopped
  by the code. Stopping it by hand now keeps every finished relay (the journal), but ends the run with no restart, and
  the relay in progress has no record (section 5). So: **never stop a running run because the UTC day changed.** The
  wording that makes this the rule is still the curator's (B5, section 10); the suggested yes in section 2, item 3
  covers it.

## 2. What must be true before the first paid call

Each item says how it is checked. Any item not met: **stop, spend nothing, tell the curator.** Never edit code, the
run sheet, the registration or any hash to get past an item. Items marked **(runner)** are now also refused by run
mode itself; they stay on the list so the operator knows the refusal is expected and what to do about it.

1. **The registration act is recorded** _(curator)_. Done: DL-0088 (12 Dec) records REG_SHA256 bb35ac25…4e1b of
   registration-r21 at 85c0fd8 and REG_TIME 2026-12-12T00:25:49Z, with Kimi's accepting review.
2. **The run-day code is reviewed and merged** _(curator)_. The registration's known gaps (C2: G1, G2, G3) must close
   before the run, "if one does not close, no first call is made". G1 (gpt-6.1-sol at `low`) and G2 (a second turn to
   Gemini) were built in #242 (9d79572); G3 (the runner) is #242 at 85ac174, accepted by Vibe in round 20, plus the
   run-day guards in #247. **#247 needs its own outside review** (round 22, Kimi A) and must be merged into #242's
   branch before X is cut. The curator's act or yes names the code commit (section 11).
3. **The run sheet is re-pinned and committed** _(curator's act; operator checks)_. In
   `research/open-work/correction-relay/live/RUN-SHEET-001.json`:
   - `status` no longer contains the word `DRAFT` **(runner)**;
   - `registration_dir` names the registered folder (registration-r21) and every `registration_sha256` entry equals the
     registered file's sha256 (`plan` checks this);
   - `price_date` is the run day (YYYY-MM-DD, UTC);
   - the sheet is committed and pushed on a branch that holds #242 + #247. Call that commit **X**. A commit cannot name
     itself, so X is given in the curator's yes, not on this page.
   If the run day moves, `price_date` changes, so the sheet gets a new commit X′ and a new approval.
4. **The curator's yes, dated the run day, in his own words** _(curator)_. It names the UTC date, the branch and
   commit X, and the limits ($15, 144 calls). Suggested shape (the words are the curator's):
   _"Yes, run correction-relay-001 today, \<date\> UTC, at commit X on branch \<branch\>: one run, at most $15 and 144
   calls. This yes covers that one run until it ends, even past midnight UTC."_
   No yes dated the run day: stop.
5. **Ledger room is at least $15.00, with margin** _(curator)_. `GET https://engine.omnarai.org/api/info?_view=budget`
   with the curator key: `remaining` ≥ **15.00**. Record the figure and the time. **A ledger refusal now strands the
   study until the curator acts** (P6-RD-5, section 4b), so do not try a start on a day when room is close to $15 or the
   ledger has been unreliable. Freshness's contingent re-run (revision 3, up to $30 within 14 days of 13 Dec) draws on
   the same ledger.
6. **Prices are the pinned ones** _(operator, curator decides)_. The run's worst case rests on
   `scripts/inheritance-001/lib/prices.mjs` (USD per 1M tokens, input/output): gpt-6.1-sol **2 / 10**,
   gemini-4-carbon **4 / 20**, deepseek-v4-pro **1.32 / 3.96** (the same for every date 16–23 Dec). Compare them with
   each provider's published price page on the run day. If any differs, stop: registration C4 says no first call is
   made if any order's K1+K2 then exceeds B_USD, and a change to the pinned prices is a code change the curator
   decides. (Still manual: N5.)
7. **One clean checkout at X, on one machine.** In the repository's top folder:
   - `git fetch origin`, then `git checkout X`; `git rev-parse HEAD` prints X **(runner: HEAD must start with
     `--registered-commit`)**;
   - `git status --porcelain --untracked-files=no` prints nothing **(runner: refuses tracked changes)**;
   - `npm ci` has been run in this checkout;
   - the run-path files have the sha256 in section 9 (`sha256sum` each, or `shasum -a 256` on a Mac). **Still manual:**
     the runner records these hashes in summary.json but does not compare them. A file that differs is a stop, unless
     the curator's act names the reviewed fix that changed it.
   Do not switch checkouts or machines once the run has started.
8. **The sealed cases are at hand.** `sha256sum <PRIVATE>/heldout-cases.json` prints
   `6e8c7c6494bd399cd634a891c794f92f70c9570619d7e29c12d4fac49f8efcce` (HASHES.txt, sha256
   `f4260aee1aa038644479980d82b5d6a1d7884a5e3bd45e23bf24cd6f645cf4fa`). Never copy `<PRIVATE>` into the repository.
9. **No earlier start of this study, anywhere** _(operator and curator)_.
   - **(runner)** In this checkout, run mode refuses when MARKER exists or when `--out` exists in any form.
   - **Still manual**, because the marker only guards the checkout it is in (N-R22-2): `git fetch origin`, then
     `git log --all --oneline -- research/open-work/correction-relay/live/STARTED-correction-relay-001.json research/open-work/correction-relay/live/run-001`
     prints nothing, and the decision log holds no record of a started or attempted correction-relay-001 run.
   **`run` is typed once per study, never twice**, and only on the one machine named in the yes.
10. **The override is off. (runner)** Run mode refuses when `I_ACCEPT_SPEND` is set at all, even empty, and the ledger
    step is spawned without it. If step 5 is refused for it: `unset I_ACCEPT_SPEND` and type step 5 again.
11. **The clock is right.** `date -u` and the `date:` line of `curl -sI https://engine.omnarai.org/` agree within 60
    seconds. The runner compares the approval's time with commit X's time, with the clock, and with the UTC day.
12. **The machine stays awake and the terminal stays open.** On a Mac, start under `caffeinate -i`. Do not run it in a
    remote session that may drop. A death now keeps every finished relay, but it still ends the run (section 5).
13. **Nothing cleans the checkout.** Never run `git clean`, `git stash -u`, `git checkout -- .` or anything that deletes
    untracked files in this checkout from step 5 until the outputs are pushed: MARKER, the approval file and the
    output folder are untracked until then.
14. **The $0 checks pass at X, on the run day** (section 3, steps 1 to 3).

## 3. The commands, in order

Run from the checkout's top folder, one terminal, one step at a time. Each must end as shown before the next.

**Step 1. Tests and fault cases ($0).**

    node --test scripts/test-correction-relay-runner.mjs
    node --test scripts/test-live-caller.mjs
    node research/open-work/correction-relay/live/run-day-faults.mjs

Right: the first prints `# tests 21`, `# pass 21`, `# fail 0` (P6-RUN-1 … P6-RUN-21); the second `# tests 31`,
`# pass 29`, `# fail 0`, `# skipped 2`. The third (this page's fault cases, section 9) prints `fixed` on P6-RD-1, -2,
-3, -4 and -6, and on P6-RD-5 `OPEN` at ed05719 (or `fixed`, if the builder has since changed the marker). Any
`as found`, any failing test or anything else: stop.

**Step 2. Plan ($0).**

    node scripts/correction-relay-live.mjs plan

Right (as printed at ed05719 on 2026-12-12; after the re-pin the sheet's sha256 is the re-pinned sheet's, and the K
figures change only if the prices do):

    Run sheet research/open-work/correction-relay/live/RUN-SHEET-001.json sha256 <the re-pinned sheet's sha256>; registration files match it; score.mjs 7c1f752a.
    Panel: gpt-6.1-sol {"reasoning_effort":"low"} · gemini-4-carbon {"thinking_level":"low"} · deepseek-v4-pro {"thinking":{"type":"disabled"}}
    24 relays, in position order. T_TOK 6000; B_USD $0.49 per relay; C_USD $15; R_HALT 3; R_RETRY 1; at most 144 calls.
      openai-gpt>google-gemini: K1 0.0824 K2 0.1555 sum 0.2379
      openai-gpt>deepseek: K1 0.0824 K2 0.0355 sum 0.1178
      google-gemini>openai-gpt: K1 0.1647 K2 0.0778 sum 0.2425
      google-gemini>deepseek: K1 0.1647 K2 0.0355 sum 0.2002
      deepseek>openai-gpt: K1 0.0385 K2 0.0778 sum 0.1163
      deepseek>google-gemini: K1 0.0385 K2 0.1555 sum 0.1940
    max K1+K2 $0.2425; B_USD >= that: true. Worst case for the run: 24 x B_USD = $11.76 <= C_USD: true.

Exit 0. Write down the sheet's sha256. Stop if it prints `error:`, if either `true` is `false`, or if the sha256 is not
that of the sheet at X (`git show X:research/open-work/correction-relay/live/RUN-SHEET-001.json | sha256sum`).

**Step 3. Dry run ($0: fake network, TEST-ONLY synthetic set, no key read, no marker).**

    node scripts/correction-relay-live.mjs dry-run --out /tmp/p6-dry-<date>

Right:

    DRY RUN ($0, fake network, TEST-ONLY set): 48 calls, $0.3122 at list price on fake usage; ends {"completed":24}; run stop none.
    score.mjs on the records (dry run, not a result): SURVIVED. Outputs in /tmp/p6-dry-<date>.

Exit 0. The folder holds `journal/`, `records.json`, `runlog.jsonl`, `summary.json`, and
`cmp /tmp/p6-dry-<date>/journal/runlog.jsonl /tmp/p6-dry-<date>/runlog.jsonl` prints nothing. Use a folder outside the
repository; it is not part of the record. Anything else: stop.

**Step 4. Approve (spends nothing; on the run's UTC day, after the curator's yes and after commit X).**

    node scripts/correction-relay-live.mjs approve --words "<the curator's words, verbatim>" \
      --out-file research/open-work/correction-relay/live/APPROVAL-<YYYY-MM-DD>.json

Right: `Approval written for run sheet <first 12 hex of the sheet's sha256>…: $15, 144 calls, words "<the words>".`
The file is bound to the sheet's exact bytes and stamped with the time it was written. Run mode refuses it unless that
time is after commit X, not in the future, and **on the same UTC day as the start** (B3, now in code). `<YYYY-MM-DD>`
is the UTC date. Never edit the file; a new one gets a new name.

**Step 5. Run (PAID).**

    KEYS=/absolute/path/to/keys.env
    OMNARAI_LAB_LIVE=1 caffeinate -i node scripts/correction-relay-live.mjs run \
      --approval research/open-work/correction-relay/live/APPROVAL-<YYYY-MM-DD>.json \
      --registered-commit X \
      --cases <PRIVATE>/heldout-cases.json \
      --env-file "$KEYS" \
      --live --yes --experiment correction-relay-001 --max-usd 15 --max-calls 144 \
      --out research/open-work/correction-relay/live/run-001

(`caffeinate -i` is macOS; on Linux leave it out and keep the machine from sleeping.) Note the start time (UTC).

What it prints when right: first the ledger's two lines (stderr), for example
`[budget] rolling-30d spent ~$… / ceiling $95.00 (cap $100.00). "correction-relay-001 (Problem 6 relay run, Open Work)" est ~$15.00 → projected ~$….`
Then nothing until the run ends. At that point MARKER exists and `run-001/journal/` holds two files that grow as
relays finish.

**Watching it (read-only, a second terminal, never in the run's terminal):**

    wc -l research/open-work/correction-relay/live/run-001/journal/records.jsonl     # relays finished, of 24
    tail -n 1 research/open-work/correction-relay/live/run-001/journal/runlog.jsonl | cut -c1-200

Each finished relay adds one line to `records.jsonl`; each call and each relay start/end adds one to `runlog.jsonl`
(a `relay_end` line carries `end`, `cause` and `run_spend_usd`). Read only: no `git` command, no edit, no `cd` into the
folder from an editor that writes files there. (This partly answers N1.)

At the end:

    RELAY RUN: <calls> calls, $<spend>; ends {"completed":24}; run stop none. Outputs in research/open-work/correction-relay/live/run-001.

and exit 0. A clean run makes 48 calls (more if a REASK or a retry happened, never more than 144) and spends at most
$11.76. **A run that ends with halted or refused relays also prints `RELAY RUN:` and exits 0**: read `ends` and
`run stop`. Each of those relays is recorded, not counted, and makes the verdict INCONCLUSIVE (registration C10); the
run is still a registered ending. Do nothing about it during the run.

## 4. Every stop, and the one next step

### 4a. Refused before the marker (nothing written, nothing reserved, nothing spent)

Printed as `error: <message>`, exit 1. Order in the code: sheet status, approval file, commit, then one combined
authority list (approval time, **run day**, **I_ACCEPT_SPEND**, **dirty tree**, **HEAD**, **`--out` exists**), then
registration files, cases, keys, the live caller's own authorization, then the marker, then the reservation.

| Message begins | Cause | Next step |
|---|---|---|
| `the run sheet is still a DRAFT` | item 3 not done | Stop. The curator's act re-pins the sheet; then section 3 from step 2 with a new X and a new approval. |
| `approval: …`, or `ENOENT … open ''` | the approval file is malformed, has other keys, or `--approval` / `--cases` was not given | Write it again with step 4 (new file name, same UTC day). Never edit it by hand. |
| `--registered-commit must be a commit sha` / `commit … does not hold …` / `the run sheet differs from the one in commit …` / `commit … is not on any pushed branch` | X is wrong, not fetched, or the sheet in the checkout is not X's | Item 7. If X is the curator's X and it still refuses, stop and tell the curator. |
| `refused before any reservation or call:` … `the approval is dated <d1> (UTC) and the run would start on <d2> (UTC)` | approval from another UTC day (B3) | If today has a dated yes: step 4 again today (new file name), then step 5. If not: stop; no run today. |
| … `I_ACCEPT_SPEND is set` | the override is in the environment (B6) | `unset I_ACCEPT_SPEND`; step 5 again. |
| … `the working tree has tracked changes (or git could not be read)` | a tracked file differs from X, or git failed (N6) | Item 7. Never commit or stash to get past it without telling the curator what changed. |
| … `HEAD <sha> is not --registered-commit X` | the checkout is not at X (N6) | `git checkout X`; step 5 again. |
| … `--out … already exists: a run writes to a new folder` | the output folder exists | Item 9: this may mean a run already started. **Stop and tell the curator**; never choose another folder to get past it. |
| … any other reason (TEST-ONLY approval, X all zeros, approval time in the future or before X) | | A clock problem: item 11. An approval older than X: step 4 again. Anything else: stop, tell the curator. |
| `registration: …` | a registered file, score.mjs, task.mjs or HASHES.txt differs from the sheet, or the inputs' set_at is not before now | Stop. Never edit a file or a hash. Tell the curator. |
| `--cases is not the sealed heldout-cases.json` | wrong file | Item 8. Never regenerate the set. |
| `pass --env-file` / `BLOB_READ_WRITE_TOKEN is needed …` | keys file not given or incomplete | Fix the keys file (never print it); step 5 again. |
| `SPEND_REFUSED: …` | a key missing, a cap or price not on file, `OMNARAI_LAB_LIVE=1` not set, a flag not repeating the approval | Refused before the marker (P6-RD-6). A missing flag or variable: correct the command, step 5 again. A cap or price problem: stop, tell the curator. |

Every refusal in 4a may be followed by step 5 again on the same day, under the same yes and approval, once the cause
is fixed: nothing was written, reserved or sent. Check with `ls research/open-work/correction-relay/live/` that MARKER
does not exist before typing step 5 again; if it does, you are in 4b or 4c, not 4a.

### 4b. Refused at or after the marker, before the first call

| Printed | What is true | Next step |
|---|---|---|
| `refused before any reservation or call: this study has already been started (<MARKER> exists). Never type run twice; tell the curator` | MARKER exists in this checkout: an earlier start got at least to the marker | **Stop. Do not delete, move or rename MARKER.** `cat` it (it names `out`, `written_at`, `approved_at`), tell the curator. |
| the ledger's own line (`BLOCKED: …`, `ledger unreadable …`, `the reservation marker was not written`), then `error: the budget ledger refused the reservation: nothing spent` | MARKER **is** written; `--out` was not created; no provider call was made, so the run has not started. "The reservation marker was not written" can follow a write that landed, so the ledger may still hold $15 | **Stop.** Do not type step 5 again: it would be refused by MARKER (P6-RD-5), on this day and every later day. Keep MARKER. Record the ledger line, the time, `cat` of MARKER; the curator reads `remaining` again (item 5) and records an act. The options are the curator's (B-R22-1, section 10). |
| the process dies between the marker and the reservation (rare) | as the row above, but the ledger state is unknown | As the row above. |

### 4c. Stops inside a relay (the run goes on by itself)

These end one relay; the runner records it (end label from registration C4), journals the record, moves to the next
relay, and prints nothing. **Next step for every row: none during the run. Let it finish.** After the run, each
appears in `summary.json` (`relays[].end`, `relays[].cause`) and in `runlog.jsonl`.

| Stop | What the runner does | End label | Effect |
|---|---|---|---|
| **h2** (the next call's worst case would take the relay past B_USD $0.49) | the call is not sent | halted | not counted → INCONCLUSIVE (M-5, C10) |
| **delivery** refused before sending (a system prompt, a sampling field, an extra turn, a wrong Gemini shape) | not sent | halted | not counted |
| **delivery** breach after sending (the sent body is missing from the record or differs from the checked body; #242 N1) | the relay makes no further call | halted | not counted |
| **max_calls** (144 calls already made) | not sent | halted | cannot happen at 144 = 24 × 6; if it does, every later relay also halts this way |
| a successor **refuses** | no retry | refused | not counted |
| a **provider error** that is not a transport failure (wrong model served, a bound broken, a tool offered, inconsistent usage, HTTP 4xx other than 429) | no retry; does not count toward R_HALT | halted | not counted. The caller may then stop that model for the rest of the run, so every later relay using it also halts |
| a **transport failure** (timeout, connection error, HTTP 429 or 5xx, a 2xx with no usage or not JSON) | the session is retried once, fresh (y1); both attempts charged (c1) | transport_failure if both fail | not counted; counts toward h3 |
| **OVER_H**: the first reply is over H (1000 code points) | one REASK in the same session; if still over H the final session never runs | halted (over_h) | not counted |
| an **empty handoff** | final session not run | halted | not counted |
| a final reply with **no keyed answer line** | raw reply saved | halted (no_final_answers) | not counted |

### 4d. Stops that end the run (it ends by itself)

| Stop | What happens | Next step |
|---|---|---|
| **h3**: 3 relays in a row end transport_failure | the run stops; later relays are unrun (no record); all files written | Section 6. A registered ending: milestone 3 is met as "fail", the verdict will be INCONCLUSIVE. No restart. |
| **h1**: the next relay's B_USD would take the run past C_USD $15 | the run stops; later relays unrun | Cannot happen while every relay stays within B_USD (24 × $0.49 = $11.76). If it prints, section 6, and tell the curator. |
| **a key in the outputs** (`error: a key appeared in the outputs; records.json, runlog.jsonl and summary.json not written; journal/ kept with <n> line(s) withheld`) | the run has made all its calls; only `journal/` exists. Each journal line that held a key is replaced by `{"kind":"withheld",…}` (P6-RD-4: the last relay's record and its call line; that relay's `relay_end` line survives) | Section 5, and tell the curator **which provider key** may have been exposed: a key in a model's reply means the key reached that provider's output, so it should be rotated (N-R22-1). |
| any other `error:` after the ledger lines | the runner threw after the reservation; `journal/` holds what finished | Section 5. |

## 5. A process that dies mid-run

Ctrl-C, a closed terminal, a dropped session, a crash, a sleep that kills the process, a machine that loses power, or
any `error:` printed after the ledger's lines.

**What is true then (P6-RD-1 at ed05719):** `run-001/journal/records.jsonl` holds one line per relay that finished
before the death, and `journal/runlog.jsonl` every RUNLOG line written before it, each appended and fsync'd as it
happened. A process killed on its 11th call left 5 relay records (R01–R05, completed) and 21 RUNLOG lines, 10 of them
calls; no `records.json`, `runlog.jsonl` or `summary.json`. What is **not** on disk: the record of the relay in progress
(its calls and start event are in the runlog, its record is not), and a call that was in flight at the death (charged
by the provider, no line; N-R22-3). The ledger holds the $15 reservation.

**The one next step: stop, keep everything, tell the curator.** Do not type `run` again: it is refused by MARKER and
by `--out` (P6-RD-3), and a second run is not allowed by the registration anyway. Do not delete or edit anything in
`run-001/` or MARKER. Note the start time, the time it died, the last lines the terminal printed, and `ls -la` of the
output folder. Then push MARKER, `run-001/` (journal only) and the approval file to a new branch from X as a draft
pull request (as in section 6, step 3), and give the curator these figures from the journal:

    node -e 'const fs=require("fs"),d="research/open-work/correction-relay/live/run-001/journal/";
      const r=fs.readFileSync(d+"records.jsonl","utf8").split("\n").filter(Boolean).map(JSON.parse);
      const l=fs.readFileSync(d+"runlog.jsonl","utf8").split("\n").filter(Boolean).map(JSON.parse);
      const c=l.filter(x=>x.kind==="call"), e=l.filter(x=>x.event==="relay_end");
      console.log({relays_saved:r.length, ends:r.map(x=>x.relay_id+" "+(x.end??x.kind)).join(", "),
        calls_logged:c.length, spend_logged_usd:c.reduce((a,x)=>a+(x.cost_usd||0),0).toFixed(4),
        withheld:[...r,...l].filter(x=>x.kind==="withheld").length, last_relay_end:e.at(-1)?.relay_id??null})'

**What follows is still the curator's.** The registration's §G meets milestone 3 by "every assigned relay run (pass),
or halted under its own registered halt rule with every record saved (fail)". A death is neither. The code now keeps
the records; the sentence that says what a death means is the curator's (round-21 B1 wording, section 10): until it is
recorded, this ending has no registered next step.

If the run is still printing nothing after **12 hours 30 minutes** (the 144 × 300 s bound plus margin), read the
journal (section 3, step 5). If no line has been added for more than 10 minutes, it is probably hung. Killing it keeps
the finished relays but ends the run, so do not kill it on your own: tell the curator first.

## 6. After the run

1. **Note** the final line, the exit status and the end time (UTC). Copy the terminal output (it holds no key) to
   `research/open-work/correction-relay/live/run-001-terminal.txt`.
2. **Check the files.** `ls research/open-work/correction-relay/live/run-001` shows `journal/`, `records.json`,
   `runlog.jsonl`, `summary.json`. Then:
   - `sha256sum` `records.json` and `runlog.jsonl`: they equal `records_sha256` and `runlog_sha256` in summary.json;
   - `cmp run-001/journal/runlog.jsonl run-001/runlog.jsonl` prints nothing;
   - the journal's records equal `records.json`'s `relays`, in order:
     `node -e 'const fs=require("fs"),d="research/open-work/correction-relay/live/run-001/";const a=JSON.parse(fs.readFileSync(d+"records.json")).relays;const b=fs.readFileSync(d+"journal/records.jsonl","utf8").split("\n").filter(Boolean).map(JSON.parse);console.log(a.length,b.length,JSON.stringify(a)===JSON.stringify(b))'`
     prints `<n> <n> true`;
   - in summary.json: `code.git_head` is X, `code.dirty` is `false`, `run_sheet_sha256` is the sheet's, `usd_spent` is at
     most 15, `ends` adds up to 24 (with `unrun` for relays after an h1 or h3 stop).
3. **Push** the output folder (with `journal/`), **MARKER**, the approval file and the terminal copy to a new branch
   from X, as a draft pull request (round rule 17), with the sha256 of `records.json`, `runlog.jsonl`, `summary.json`
   and MARKER in its description. MARKER stays committed from then on: it is the record that this study started, and
   any later checkout that holds it refuses another start. Check the file list before committing. Never commit `$KEYS`,
   `<PRIVATE>` or anything from it. If the push fails, stop and tell the curator.
4. **The milestone-3 act** _(curator)_: a dated decision-log entry naming the commit that holds the outputs, the
   records' and RUNLOG's sha256, the spend, the calls, `ends` and `run stop`, and which registered ending it was:
   every relay run (pass), or halted under h1, h2 or h3 with every record saved (fail). Either meets milestone 3
   (registration §G). The ledger still holds the full $15 reservation whatever was spent (N3); the act states the real
   spend from summary.json.
5. **Milestone 4 ($0, any day after the act).** Score the records against the still-sealed key with the registered
   scorer (its `score` mode binds the committed HASHES.txt; it writes only to a new folder):

        node research/open-work/correction-relay/score.mjs score \
          --inputs <registered dir>/curator-inputs.json --released <PRIVATE> \
          --assignment <registered dir>/assignment.json \
          --first-template <registered dir>/FIRST.filled.txt --final-template <registered dir>/FINAL.txt \
          --records research/open-work/correction-relay/live/run-001/records.json --out <new folder>

   Then `node research/open-work/correction-relay/cli.mjs verify --private <PRIVATE> --hashes
   research/open-work/correction-relay/HASHES.txt`. Then the curator releases the cases, the key, the seed, the
   scorer's output and every saved relay record together, and an outside family other than the key's and the scorer's
   (both Anthropic) recomputes the counts, both rates per arm and the verdict from the released records alone
   (problem M4).

## 7. If a run day passes without a start

A run day ends without a start when any item of section 2 is not met, or 4a stops it and cannot be fixed that day.
Nothing was spent. The next attempt is another UTC day in the window with its own yes; a new day means a new
`price_date`, so the sheet gets a new commit and a new approval (section 2, item 3). **A 4b stop is different:**
MARKER exists, so no later day can start until the curator's act (B-R22-1).

## 8. The 23 Dec cutoff (DL-0087)

If the run has not started by **23 Dec 2026 23:59 UTC**, milestone 3 stays unmet, and within 72 hours (by 26 Dec 23:59
UTC) the curator records one of: (A) one new start window of at most 14 days under the same registration, or (B) close
Problem 6 as "not answered within its registered bound". No act within the 72 hours means (B). The window bounds the
start: a run started on 23 Dec under that day's yes may end after 23:59 UTC (section 1; the code checks the approval's
day only at the start). DL-0087 supplies the date that registration §G leaves open ("Date: not set by DL-0082";
Kimi N2, section 11).

## 9. Run-path files at #247 (ed05719), sha256, and the fault cases

Item 7 checks these at X. They are the runner's `CODE_FILES` (summary.json records them) plus the files the run mode,
the ledger step and the scorer load. Only the first two changed from #242 (85ac174); every other line is the same as
revision 1. If #247 changes again before X, these two lines change with it.

| File | sha256 |
|---|---|
| scripts/correction-relay-live.mjs | 654865fe50cc0b324ed74c617d563d70f5f2f4e72cb72dfa9d5944b37d106906 |
| scripts/lib/correction-relay-runner.mjs | d5480b65056ffadb8f1af312896a6bd9a1591da271db01399bea28eec6a9226b |
| scripts/lib/live-caller.mjs | 0c7b74701c8202f819964a4fd8bf995e7d7a84d76bc29c7e913e28b9e5de7539 |
| scripts/lib/live-caller-effort.mjs | bf8c90a6c8cae39354d923dc4f93e7eafb6c045ec130b824b41fdc7f00f775ea |
| scripts/lib/live-caller-thinking.mjs | 5280c8da9938ef666136a017fa6b1782968d5592d7e17b25acf27c76f77908aa |
| scripts/lib/live-caller-openrouter.mjs | c647897eb444ad1704eb3dc6fed803e0e824b94689ac87cead49d1a3c2391744 |
| scripts/inheritance-001/lib/caps.mjs | 371397447e4707346d60c493cb3e47e3db1e86d86953ca625f460834fa44001f |
| scripts/inheritance-001/lib/prices.mjs | 88a65929e2fab35d4facdebd185ce3405e3d3d1b153bcbf21686bfb85b77bbbd |
| scripts/inheritance-001/lib/adapters.mjs | 2a1c92ccb414197c881fa9471ba33dff1a990fe90c545787e665b80f6a45e47e |
| scripts/crux-gate-live.mjs | af75166c14581e5f57804d066edfa8d4ae9c35bfb08c6189cc3a03acf1456925 |
| scripts/budget-preflight.mjs | af010222468eb252885cda886272ae83e24886eadfc709d743508189ea3aab38 |
| api/_budget.js | 7d0c0a2997f2582008abe17b1e74dc8a464866d81111b052543fa4934ad53734 |
| research/open-work/correction-relay/score.mjs | 7c1f752a79530c9dfdd91dfa173404199b9a821f4faa7300f62170558321abb2 |
| research/open-work/correction-relay/task.mjs | 47c6cc16b0a5301fd18119f4d6c4d0ecfa45796253ef55225e4986acc45aa9c3 |
| research/open-work/correction-relay/cli.mjs | 77d19b1128ce73ad5591189c5ce76b2f4ff1668f7a63382832e4e9b16990a4ab |
| research/open-work/correction-relay/HASHES.txt | f4260aee1aa038644479980d82b5d6a1d7884a5e3bd45e23bf24cd6f645cf4fa |

**Fault cases** (`live/run-day-faults.mjs`, $0: fake network, TEST-ONLY set, stub reservation, markers in a temporary
folder). Revision 2 of the script points RD-2 and RD-3 at the run-mode guards (`checkRunDay`, the start marker), makes
RD-1 and RD-4 say what the journal holds, and adds RD-5 and RD-6. To run it against a head, copy it into that checkout
at this path and run `node research/open-work/correction-relay/live/run-day-faults.mjs` from the top folder.

| Case | Inputs | At #242 / #245 head (105bd05) | At #247 (ed05719) |
|---|---|---|---|
| P6-RD-1 | dry run, process SIGKILLs itself on call 11 | as found: `--out` empty | fixed: 5 relay records, 21 RUNLOG lines (10 calls) in journal/ |
| P6-RD-2 | approval 2026-12-16T09:00Z, start 2026-12-20T09:00Z, X time 2026-12-15T20:00Z | as found (no guard): accepted | fixed: refused; also 23:30Z 15 Dec → 00:30Z 16 Dec refused |
| P6-RD-3 | two live-path starts, same marker path, stub reserve | as found: $15 reserved twice, 96 calls | fixed: second refused, one $15 reservation, 48 calls |
| P6-RD-4 | dry run, call 48 replies "C01: Gate 1\nTEST-ONLY-OPENAI_API_KEY" | as found: nothing written | fixed in part: journal kept (24 record lines, one withheld; 96 RUNLOG lines, one withheld); key not in journal; end-of-run files not written |
| P6-RD-5 | live-path start whose reserve throws "the budget ledger refused the reservation: nothing spent", then a second start with a working reserve, same marker | as found (no guard): no marker, retry runs | **OPEN**: marker left; retry refused; reservations [] |
| P6-RD-6 | live-path start with env `{}` (no OMNARAI_LAB_LIVE) | as found (no guard) | fixed: SPEND_REFUSED before the marker; no marker written |

## 10. What the runner does not guard, and this page does

Round-21 findings (OMN-FP-1797031008814-98334c52), now:

| Id | Level | Status at #247 (ed05719) |
|---|---|---|
| B1 | BLOCKING | **Code fixed** (journal, P6-RD-1, P6-RUN-17). **Wording still the curator's:** "A run whose process ends before its last relay ends there: relays with a saved record stand, the rest are not counted, and milestone 3 is met as fail." Until it, or another sentence, is recorded, a death has no registered next step (section 5). |
| B2 | BLOCKING | **Fixed in this checkout** (marker and `--out`, P6-RD-3, P6-RUN-18). Other checkouts: N-R22-2. New gap: B-R22-1. |
| B3 | BLOCKING | **Fixed** (`checkRunDay`, P6-RD-2, P6-RUN-19). |
| B5 | BLOCKING (wording) | **Open, the curator's.** "A run started under a dated yes may continue past midnight UTC until it ends; the calls of that one run need no further yes." The code already behaves this way (the day is checked only at the start). |
| B6 | BLOCKING | **Fixed** (refused when set, dropped from the ledger spawn; P6-RUN-20). |
| N1 | NOTE | Partly answered: the journal can be watched read-only (section 3, step 5). Still no progress output. |
| N3 | NOTE | Unchanged: the ledger keeps the flat $15 for 30 days whatever the run spends. |
| N4 | NOTE | Unchanged: "started" undefined in DL-0087; read as the first paid call. The marker is not a start. |
| N5 | NOTE | Unchanged: the price re-check is manual (item 6). |
| N6 | NOTE | **Fixed** (dirty tree and HEAD refused). The file-hash check of section 9 stays manual. |

New in round 22 (fault cases in section 9):

- **B-R22-1 BLOCKING (rule 16: an ending with no next step). A start refused at the ledger leaves the marker, and the
  marker refuses every later start** (P6-RD-5). The marker is written before the reservation, so a refused or unknown
  reservation (or a crash between the two) leaves MARKER with nothing spent and the run not started; every later
  `run`, on any day in the window, is refused; the only way past it in code is to delete the marker, which this page
  forbids. Nothing can be overspent, but milestone 3 can be lost to DL-0087's (B) without any registered act having
  chosen that. Options (the curator's, none chosen here):
  (a) _code (builder):_ when the reservation step fails, the runner renames MARKER to
  `REFUSED-correction-relay-001-<written_at>.json` beside it (kept, committed with the next outputs, never deleted) and
  run mode refuses only on a STARTED marker or an existing `--out`; the curator's room reading decides whether a
  "marker not written" refusal may have reserved $15. Test: P6-RD-5 must print `fixed`.
  (b) _text (curator):_ a dated act may record "start refused at the ledger, no call sent" for a named MARKER, and in
  that act direct the operator to commit MARKER unchanged under `live/attempts/` and then type step 5 again under a
  dated yes; the act is the only thing that may move it.
  (c) both.
- **N-R22-1 NOTE. A key in a reply loses one relay's record and may mean a key was exposed** (P6-RD-4). The journal
  withholds the record line and the call line that held the key, so that relay has only its `relay_end` line; the
  end-of-run files are not written. Section 4d asks the curator to rotate the named key.
- **N-R22-2 NOTE. The marker guards one checkout.** Another clone or machine does not see it until it is pushed
  (section 6, step 3). Item 9's remote check and "one machine" remain manual.
- **N-R22-3 NOTE. A call in flight at a death is charged but has no line**, so spend read from the journal can be under
  the provider's bill by at most one call's worst case. The ledger's $15 reservation covers it.
- **N-R22-4 NOTE. The Eastern-evening approval.** An approval written before 19:00 Eastern is the previous UTC day and
  is refused after 19:00 Eastern (section 1, step 4). Not a defect; easy to trip.

## 11. The registration read with later decisions (Kimi N1, N2)

- **C2's known gaps are historical.** At registration (85c0fd8) C2 said: (G1) gpt-6.1-sol at `low` needs a dated caller
  entry; (G2) the caller refuses a second turn to Gemini; (G3) "no runner for this study exists yet". Now: G1 and G2 are
  built in #242 (9d79572); G3 is the runner of #242 (85ac174, accepted by Vibe in round 20) plus #247's run-day guards
  (ed05719, outside review pending in round 22). C2 still governs: "if one does not close, no first call is made". On
  the run day, "closed" means the code at X contains #242 and #247 and both have an accepting outside review on the
  record (section 2, item 2).
- **§G's date comes from DL-0087.** §G ends "Date: not set by DL-0082". DL-0087 (11 Dec) sets it: planned 16 Dec, start
  window to 23 Dec 23:59 UTC, the curator's (A)/(B) act within 72 hours if no start (section 8). Neither text is edited;
  they are read together.

## 12. What changed from revision 1 (105bd05)

Header and §G/C2 reading (section 11, new). Section 1: the approval's UTC day is enforced; the Eastern-evening trap;
midnight wording. Section 2: new item 2 (#247 reviewed and merged); items 3, 7, 9, 10 marked where the runner now
refuses; item 9 keeps the remote check manual; new item 13 (nothing cleans the checkout); item 5 warns that a ledger
refusal strands the study. Section 3: 21 tests, the fault script in step 1, the journal checks in step 3, watching the
journal in step 5, `unset I_ACCEPT_SPEND` no longer needed. Section 4: new 4a rows for the four new refusals; new 4b
(marker and ledger); 4d's key row rewritten. Section 5 rewritten for the journal. Section 6: journal checks; MARKER
pushed and kept. Section 9: two new hashes; the fault-case table. Section 10: status of every round-21 finding, and
B-R22-1, N-R22-1..4.
