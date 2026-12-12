# Problem 6 (correction-relay-001), milestone 3: run-day checklist (DRAFT, revision 3)

_Revision 3 written 2026-12-12 by Claude chat (Anthropic, Claude Opus 5.5), round 23 item 9A, curator-prompted;
initiated by xz. Revision 1 (105bd05, round 21) was written for the runner at #242 (85ac174); revision 2 (573e3f8,
round 22) for the guarded runner #247 (p6-run-guards, ed05719). This revision is written for draft PR #250
(branch p6-marker-states, ea5c422, stacked on #247), which gives the start marker two states: "pre-reservation" until
the ledger confirms the $15, then "started" for good. A ledger refusal that wrote nothing (budget-preflight exit 1 or
2) moves the marker aside as `REFUSED-correction-relay-001-<stamp>.json`, so the corrected command may run again; any
other failure at the reservation (exit 3 "write not confirmed", a signal, any other error, a crash) keeps it, and the
next start is refused, naming the marker's sha256, until the operator passes `--resolve-pre-reservation <that sha256>`
(the old marker is then kept as `ABANDONED-…json`). Inputs read: the registration (registration-r21 at 85c0fd8,
DL-0088), #242, #247 at ed05719 and #250 at ea5c422 (the diff ed05719..ea5c422 in full), DL-0087, Kimi's REJECT of #247
(OMN-FP-1797039441130-226a2888), Buffy's round-22 evidence (OMN-FP-1797037886430-239f3402, -1797037874801-3dcaa802) and
my round-22 filings (OMN-FP-1797037379044-b5d5181e, -1797037407720-81eefb38). Nothing here changes the registered
design or the runner. It lists the order of operations, what each command prints when it is right, and the one next
step after every way the run can stop. What changed from revision 2 is listed in section 12._

**This page assumes #242, #247 and #250 are all in the code at X** (the curator's merge order: #250 → #247 → #242).
If X holds #247 without #250, revision 2 (573e3f8) is the checklist; without #247, revision 1 (105bd05).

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
after every check and before the ledger reservation, with `"state": "pre-reservation"`, and rewrites it with
`"state": "started"` and `reserved_at` as soon as the ledger confirms the $15. It holds `study_id`, `state`, `out`,
`written_at`, `approved_at`, `run_sheet_sha256` (and `reserved_at` once started). A marker with no `state` (written by
#247) counts as started. While MARKER exists in a checkout, run mode in that checkout refuses to start this study
again, with one exception the runner itself controls (section 4b, path 2). **No person deletes, moves, renames or
edits MARKER, or any `REFUSED-…` or `ABANDONED-…` file beside it.** Only the runner moves a marker aside, and it never
deletes the copy: `REFUSED-correction-relay-001-<stamp>.json` (the ledger refused and wrote nothing) or
`ABANDONED-correction-relay-001-<stamp>.json` (an earlier pre-reservation marker freed by
`--resolve-pre-reservation`). All of them are committed with the run's outputs (section 6).

**What "started" means on this page.** The run has started when the runner has sent its first paid call. A refusal
before that (including a refused ledger reservation) is not a start, even though a marker or a `REFUSED-…` file may
then exist. DL-0087 does not define the word; this is the page's reading until the curator says otherwise. **The
marker's state "started" is a different thing:** it means the ledger confirmed the $15, a few seconds before the first
call. The one ending where the two readings differ is B-R23-1 (section 10).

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
   run-day guards in #247 and the marker states in #250. Kimi REJECTED #247 at ed05719 in round 22 (one BLOCKING: the
   stranded pre-reservation start); #250 is the fix, and **Kimi's re-check of #250 (round 23, Kimi A) must be on the
   record and accepting** before #250 → #247 → #242 are merged and X is cut. The curator's act or yes names the code
   commit (section 11).
3. **The run sheet is re-pinned and committed** _(curator's act; operator checks)_. In
   `research/open-work/correction-relay/live/RUN-SHEET-001.json`:
   - `status` no longer contains the word `DRAFT` **(runner)**;
   - `registration_dir` names the registered folder (registration-r21) and every `registration_sha256` entry equals the
     registered file's sha256 (`plan` checks this);
   - `price_date` is the run day (YYYY-MM-DD, UTC);
   - the sheet is committed and pushed on a branch that holds #242 + #247 + #250. Call that commit **X**. A commit cannot name
     itself, so X is given in the curator's yes, not on this page.
   If the run day moves, `price_date` changes, so the sheet gets a new commit X′ and a new approval.
4. **The curator's yes, dated the run day, in his own words** _(curator)_. It names the UTC date, the branch and
   commit X, and the limits ($15, 144 calls). Suggested shape (the words are the curator's):
   _"Yes, run correction-relay-001 today, \<date\> UTC, at commit X on branch \<branch\>: one run, at most $15 and 144
   calls. This yes covers that one run until it ends, even past midnight UTC."_
   No yes dated the run day: stop.
5. **Ledger room is at least $15.00, with margin** _(curator)_. `GET https://engine.omnarai.org/api/info?_view=budget`
   with the curator key: `remaining` ≥ **15.00**. Record the figure and the time. A ledger refusal that wrote nothing
   no longer strands the study (P6-RD-5 fixed at #250: retry the same day). An **ambiguous** failure at the reservation
   still stops the study until the curator's act (P6-RD-7, section 4b path 2), and the retry then reserves another
   $15: if the first $15 did land, the ledger holds $30 for 30 days, so the room check for the retry is again ≥ $15
   (N-R23-1). Freshness's contingent re-run (revision 3, up to $30 within 14 days of 13 Dec) draws on the same ledger.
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
   - **(runner)** In this checkout, run mode refuses when MARKER exists (unless section 4b, path 2 applies) or when
     `--out` exists in any form.
   - **Still manual, because a fresh clone or another machine has no marker** (N-R22-2, Buffy N1 and A3): MARKER is
     an untracked file in one checkout until it is pushed (section 6, step 3). So: `git fetch origin`, then
     `git log --all --name-only --format=%h -- 'research/open-work/correction-relay/live/*correction-relay-001*' research/open-work/correction-relay/live/run-001`
     must list no `STARTED-…` file and nothing under `run-001/`. A `REFUSED-…` or `ABANDONED-…` file in the list is an
     earlier attempt that never started: allowed, if the decision log records it (an `ABANDONED-…` must be the one
     named by the curator's act of section 4b, path 2). Anything else: stop, tell the curator.
   - **Still manual: one machine, one checkout.** The yes names the machine. After any attempt that left a
     `pre-reservation` MARKER, the retry is made only in that same checkout (never in a fresh clone, which has no
     marker and would reserve without the act).
   **`run` is typed only when this page allows a start**, and only on the one machine named in the yes.
10. **The override is off. (runner)** Run mode refuses when `I_ACCEPT_SPEND` is set at all, even empty, and the ledger
    step is spawned without it. If step 5 is refused for it: `unset I_ACCEPT_SPEND` and type step 5 again.
11. **The clock is right.** `date -u` and the `date:` line of `curl -sI https://engine.omnarai.org/` agree within 60
    seconds. The runner compares the approval's time with commit X's time, with the clock, and with the UTC day.
12. **The machine stays awake and the terminal stays open.** On a Mac, start under `caffeinate -i`. Do not run it in a
    remote session that may drop. A death now keeps every finished relay, but it still ends the run (section 5).
13. **Nothing cleans the checkout.** Never run `git clean`, `git stash -u`, `git checkout -- .` or anything that deletes
    untracked files in this checkout from step 5 until the outputs are pushed: MARKER, any `REFUSED-…` or
    `ABANDONED-…` file, the approval file and the output folder are untracked until then. (The runner's dirty-tree
    guard reads tracked files only, so these untracked files never block a start.)
14. **The $0 checks pass at X, on the run day** (section 3, steps 1 to 3).

## 3. The commands, in order

Run from the checkout's top folder, one terminal, one step at a time. Each must end as shown before the next.

**Step 1. Tests and fault cases ($0).**

    node --test scripts/test-correction-relay-runner.mjs
    node --test scripts/test-live-caller.mjs
    node research/open-work/correction-relay/live/run-day-faults.mjs

Right: the first prints `# tests 27`, `# pass 27`, `# fail 0` (P6-RUN-1 … P6-RUN-27); the second `# tests 31`,
`# pass 29`, `# fail 0`, `# skipped 2`. The third (this page's fault cases, section 9) prints `fixed` on every case,
P6-RD-1 to P6-RD-7 (RD-4 says `fixed (in part)`, as designed). Any `as found`, any `OPEN`, any failing test or anything
else: stop. (As printed at ea5c422 on 2026-12-12, section 9.)

**Step 2. Plan ($0).**

    node scripts/correction-relay-live.mjs plan

Right (as printed at ed05719 and again at ea5c422 on 2026-12-12, unchanged; after the re-pin the sheet's sha256 is the re-pinned sheet's, and the K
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
Then nothing until the run ends. At that point MARKER exists with `"state": "started"` and a `reserved_at` time, and
`run-001/journal/` holds two files that grow as relays finish. **Record `sha256sum` of MARKER now**, from the second
terminal (read-only); it goes into the run's record (section 6). Buffy N1: a fresh clone has no marker, so this hash
is what ties the run to the one checkout that holds it.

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
does not exist before typing step 5 again; if it does, you are in 4b, not 4a. (`REFUSED-…` files beside it are fine:
they are 4b path 1, and a retry is allowed.)

### 4b. Refused at or after the marker, before the first call

What a start does here (#250): it writes MARKER (`pre-reservation`), runs the ledger step
(`scripts/budget-preflight.mjs --reserve 15`) and reads its exit status. **Exit 0:** MARKER becomes `started` and the
run goes on. **Exit 1** (`[budget] BLOCKED: …` or `[budget] ledger unreadable …`, both printed before any write) **or 2**
(usage): nothing was written, so the runner moves MARKER aside as `REFUSED-…` (**path 1**). **Exit 3** (`[budget] the
reservation marker was not confirmed written …`), **a signal**, **any other error**, or **the runner itself dying**
between writing MARKER and the ledger's answer: the $15 may or may not be on the ledger, so MARKER stays
`pre-reservation` (**path 2**).

| Printed | What is true | Next step |
|---|---|---|
| `refused before any reservation or call: this study has already been started (<MARKER> exists, state started). Never type run twice; tell the curator` | an earlier start had its reservation confirmed (state `started`, or a #247 marker with no state) | **Stop. Never pass `--resolve-pre-reservation`** (the runner refuses it for a started marker, P6-RD-7a). `cat` MARKER (it names `out`, `written_at`, `reserved_at`), `sha256sum` it, tell the curator. If there is no `run-001/` folder or it is empty, this is B-R23-1 (section 10). |
| **Path 1.** The ledger's own line (`[budget] BLOCKED: …` or `[budget] ledger unreadable …`), then `error: the budget ledger refused the reservation: nothing spent` | MARKER is gone; beside the run sheet is `REFUSED-correction-relay-001-<stamp>.json` (`state` `refused-before-reservation`, `reason` the message). Nothing was written to the ledger, no call sent, `--out` not created | **Keep the `REFUSED-…` file** (untracked; committed with the next outputs, section 6, step 3; never deleted or edited). Tell the curator the ledger line and the time. Fix the cause: BLOCKED means the room is short (item 5: the curator reads `remaining`); unreadable means the ledger could not be read (try again later the same UTC day). Then **step 5 again, unchanged, under the same dated yes and approval, the same UTC day.** Each refused try leaves one more `REFUSED-…` file. Another UTC day: section 7. |
| **Path 2.** `[budget] the reservation marker was not confirmed written …` then `error: the budget ledger step ended with status 3: the reservation may or may not have landed; read the ledger before any retry` (or `status null`: a signal); or any other `error:` at the reservation; or the process died between writing MARKER and the ledger's answer (Ctrl-C, crash, closed terminal) | MARKER exists, `state` `pre-reservation`. `--out` was not created; no provider call was made, so the run has not started. The ledger **may** hold $15 | **Stop. Do not delete or edit MARKER.** Record the ledger line (if any), the time, `cat` MARKER and `sha256sum` MARKER: call that hash **S**. Step 5 typed now is refused with `… an earlier start of this study stopped before its reservation was confirmed (…, sha256 S) …` (P6-RD-7), on this day and every later day, until: (1) _curator:_ reads the ledger (`remaining`, and whether a `study` reservation of $15 was written near MARKER's `written_at`) and records a **dated act** that names S, says whether the $15 landed, and allows one retry; (2) _operator_, under a dated yes for the retry's UTC day (a new day needs a new approval, and a new `price_date` means a new X′, section 7), in **the same checkout**: item 5 again (room ≥ $15 for the new reservation), then step 5 with `--resolve-pre-reservation S` added. The runner keeps the old marker as `ABANDONED-correction-relay-001-<stamp>.json` (with `resolved_marker_sha256` S), writes a new MARKER and reserves $15 again. |
| `refused before any reservation or call: --resolve-pre-reservation <h> does not name the marker on disk (sha256 S); nothing changed` | the hash given is not MARKER's (a typo, or MARKER is not the file the act read) | `sha256sum` MARKER again. If it is not the S named in the curator's act, **stop and tell the curator**. |

The runner checks only that S is MARKER's sha256; **it cannot see the curator's act** (N-R23-2). On this page the act
is what allows `--resolve-pre-reservation`: never pass it without one.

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

**What is true then (P6-RD-1, at ed05719 and at ea5c422):** MARKER says `started` (a death before the ledger's
answer leaves it `pre-reservation`: that is section 4b, path 2, not this section). `run-001/journal/records.jsonl` holds one line per relay that finished
before the death, and `journal/runlog.jsonl` every RUNLOG line written before it, each appended and fsync'd as it
happened. A process killed on its 11th call left 5 relay records (R01–R05, completed) and 21 RUNLOG lines, 10 of them
calls; no `records.json`, `runlog.jsonl` or `summary.json`. What is **not** on disk: the record of the relay in progress
(its calls and start event are in the runlog, its record is not), and a call that was in flight at the death (charged
by the provider, no line; N-R22-3). The ledger holds the $15 reservation. A death after the reservation and before the first call
leaves no `run-001/`, or one whose journal files are empty: no relay, no call (B-R23-1, section 10).

**The one next step: stop, keep everything, tell the curator.** Do not type `run` again: it is refused by MARKER and
by `--out` (P6-RD-3), and a second run is not allowed by the registration anyway. Do not delete or edit anything in
`run-001/` or MARKER. Note the start time, the time it died, the last lines the terminal printed, and `ls -la` of the
output folder, and `sha256sum` of MARKER. Then push MARKER, any `REFUSED-…` / `ABANDONED-…` files, `run-001/`
(journal only) and the approval file to a new branch from X as a draft pull request (as in section 6, step 3), and give
the curator these figures from the journal:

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
3. **Push** the output folder (with `journal/`), **MARKER**, every `REFUSED-correction-relay-001-…` and
   `ABANDONED-correction-relay-001-…` file beside it, the approval file(s) and the terminal copy to a new branch from X,
   as a draft pull request (round rule 17), with the sha256 of `records.json`, `runlog.jsonl`, `summary.json`, MARKER
   and each `REFUSED-…` / `ABANDONED-…` file in its description. MARKER's sha256 must equal the one recorded at step 5
   (Buffy N1); if it does not, stop and tell the curator. MARKER stays committed from then on: it is the record that this study started, and
   any later checkout that holds it refuses another start. Check the file list before committing. Never commit `$KEYS`,
   `<PRIVATE>` or anything from it. If the push fails, stop and tell the curator.
4. **The milestone-3 act** _(curator)_: a dated decision-log entry naming the commit that holds the outputs, the
   records' and RUNLOG's sha256, MARKER's sha256 (and each `REFUSED-…` / `ABANDONED-…` file's), the spend, the
   calls, `ends` and `run stop`, and which registered ending it was:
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
`price_date`, so the sheet gets a new commit and a new approval (section 2, item 3). **A 4b path 1 stop** (the ledger
refused and wrote nothing) is the same: the `REFUSED-…` files stay, and a later day may start. **A 4b path 2 stop is
different:** MARKER is `pre-reservation`, so no later day can start until the curator's act and
`--resolve-pre-reservation` (section 4b). The DL-0087 clock keeps running while it waits.

## 8. The 23 Dec cutoff (DL-0087)

If the run has not started by **23 Dec 2026 23:59 UTC**, milestone 3 stays unmet, and within 72 hours (by 26 Dec 23:59
UTC) the curator records one of: (A) one new start window of at most 14 days under the same registration, or (B) close
Problem 6 as "not answered within its registered bound". No act within the 72 hours means (B). The window bounds the
start: a run started on 23 Dec under that day's yes may end after 23:59 UTC (section 1; the code checks the approval's
day only at the start). DL-0087 supplies the date that registration §G leaves open ("Date: not set by DL-0082";
Kimi N2, section 11).

## 9. Run-path files at #250 (ea5c422), sha256, and the fault cases

Item 7 checks these at X. They are the runner's `CODE_FILES` (summary.json records them) plus the files the run mode,
the ledger step and the scorer load. From #247 (ed05719) only two lines changed: `scripts/correction-relay-live.mjs`
and `scripts/budget-preflight.mjs` (the diff ed05719..ea5c422 touches nothing else on this list). If #250 changes again
before X, these lines change with it.

| File | sha256 |
|---|---|
| scripts/correction-relay-live.mjs | 5a4e4a36bcebb671b26ef7fc7d0fb1add0d5381e039c86296418d7aef5bb866e |
| scripts/lib/correction-relay-runner.mjs | d5480b65056ffadb8f1af312896a6bd9a1591da271db01399bea28eec6a9226b |
| scripts/lib/live-caller.mjs | 0c7b74701c8202f819964a4fd8bf995e7d7a84d76bc29c7e913e28b9e5de7539 |
| scripts/lib/live-caller-effort.mjs | bf8c90a6c8cae39354d923dc4f93e7eafb6c045ec130b824b41fdc7f00f775ea |
| scripts/lib/live-caller-thinking.mjs | 5280c8da9938ef666136a017fa6b1782968d5592d7e17b25acf27c76f77908aa |
| scripts/lib/live-caller-openrouter.mjs | c647897eb444ad1704eb3dc6fed803e0e824b94689ac87cead49d1a3c2391744 |
| scripts/inheritance-001/lib/caps.mjs | 371397447e4707346d60c493cb3e47e3db1e86d86953ca625f460834fa44001f |
| scripts/inheritance-001/lib/prices.mjs | 88a65929e2fab35d4facdebd185ce3405e3d3d1b153bcbf21686bfb85b77bbbd |
| scripts/inheritance-001/lib/adapters.mjs | 2a1c92ccb414197c881fa9471ba33dff1a990fe90c545787e665b80f6a45e47e |
| scripts/crux-gate-live.mjs | af75166c14581e5f57804d066edfa8d4ae9c35bfb08c6189cc3a03acf1456925 |
| scripts/budget-preflight.mjs | 6ad336d4d28c4a455e66ea78b754cb7f96cc0d5f5aea1af3d9b715dbb4974b28 |
| api/_budget.js | 7d0c0a2997f2582008abe17b1e74dc8a464866d81111b052543fa4934ad53734 |
| research/open-work/correction-relay/score.mjs | 7c1f752a79530c9dfdd91dfa173404199b9a821f4faa7300f62170558321abb2 |
| research/open-work/correction-relay/task.mjs | 47c6cc16b0a5301fd18119f4d6c4d0ecfa45796253ef55225e4986acc45aa9c3 |
| research/open-work/correction-relay/cli.mjs | 77d19b1128ce73ad5591189c5ce76b2f4ff1668f7a63382832e4e9b16990a4ab |
| research/open-work/correction-relay/HASHES.txt | f4260aee1aa038644479980d82b5d6a1d7884a5e3bd45e23bf24cd6f645cf4fa |

**Fault cases** (`live/run-day-faults.mjs`, $0: fake network, TEST-ONLY set, stub reservation, markers in a temporary
folder). Revision 3 of the script changes RD-5's stub to throw what the real ledger wrapper throws for a refusal that
wrote nothing (`ledgerRefusal(1)`, exported by `scripts/correction-relay-live.mjs`; on a runner without that export,
the plain Error #247's wrapper threw) and adds RD-7. To run it against a head, copy it into that checkout at this path
and run `node research/open-work/correction-relay/live/run-day-faults.mjs` from the top folder.

| Case | Inputs | At #247 (ed05719) | At #250 (ea5c422) |
|---|---|---|---|
| P6-RD-1 | dry run, process SIGKILLs itself on call 11 | fixed: 5 relay records, 21 RUNLOG lines (10 calls) in journal/ | fixed (same) |
| P6-RD-2 | approval 2026-12-16T09:00Z, start 2026-12-20T09:00Z, X time 2026-12-15T20:00Z | fixed: refused; also 23:30Z 15 Dec → 00:30Z 16 Dec refused | fixed (same) |
| P6-RD-3 | two live-path starts, same marker path, stub reserve | fixed: second refused, one $15 reservation, 48 calls | fixed (same) |
| P6-RD-4 | dry run, call 48 replies "C01: Gate 1\nTEST-ONLY-OPENAI_API_KEY" | fixed in part: journal kept (24 records, 96 RUNLOG lines, 2 withheld); key not in journal; end-of-run files not written | fixed in part (same counts) |
| P6-RD-5 | live-path start whose reserve throws the ledger's "wrote nothing" refusal (exit 1), then a retry with a working reserve, same marker | **OPEN**: marker left; retry refused; reservations [] | **fixed**: MARKER moved aside as `REFUSED-correction-relay-001-<stamp>.json`; retry ran; reservations [15]; marker now `started` |
| P6-RD-6 | live-path start with env `{}` (no OMNARAI_LAB_LIVE) | fixed: SPEND_REFUSED before the marker; no marker | fixed (same) |
| P6-RD-7 (new) | four ambiguous failures at the reservation: (a) `ledgerRefusal(3)`, (b) `ledgerRefusal(null)` (signal), (c) a plain Error, (d) the runner process SIGKILLed inside the reservation; each followed by a plain retry and a retry with `--resolve-pre-reservation` of 64 zeros; then for (a) a retry with the marker's own sha256, and a fourth start naming the new (started) marker's sha256 | as found (no states) | **fixed**: (a)–(d) each leave MARKER `pre-reservation`; the plain retry is refused and names its sha256; the wrong hash is refused; MARKER unchanged; no reservation. (a) with its own sha256: 48 calls, `ABANDONED-correction-relay-001-<stamp>.json` kept, MARKER `started`, one $15 reservation; naming the started marker's sha256: refused |

## 10. What the runner does not guard, and this page does

Round-21 findings (OMN-FP-1797031008814-98334c52), now:

| Id | Level | Status at #250 (ea5c422) |
|---|---|---|
| B1 | BLOCKING | **Code fixed** (journal, P6-RD-1, P6-RUN-17). **Wording still the curator's** (before the curator in round 23; Omnai 1A reads it): "A run whose process ends before its last relay ends there: relays with a saved record stand, the rest are not counted, and milestone 3 is met as fail." Until it, or another sentence, is recorded, a death has no registered next step (section 5). |
| B2 | BLOCKING | **Fixed in this checkout** (marker and `--out`, P6-RD-3, P6-RUN-18), and no longer strands a refused start (P6-RD-5, P6-RD-7). Other checkouts: item 9, manual. |
| B3 | BLOCKING | **Fixed** (`checkRunDay`, P6-RD-2, P6-RUN-19). |
| B5 | BLOCKING (wording) | **Open, the curator's** (before the curator in round 23). The code already behaves as the sentence says (the day is checked only at the start). |
| B6 | BLOCKING | **Fixed** (refused when set, dropped from the ledger spawn; P6-RUN-20). |
| N1 | NOTE | Partly answered: the journal can be watched read-only (section 3, step 5). Still no progress output. |
| N3 | NOTE | Unchanged: the ledger keeps the flat $15 for 30 days whatever the run spends. |
| N4 | NOTE | Now B-R23-1 below: the marker's `started` state gives "started" a second meaning. |
| N5 | NOTE | Unchanged: the price re-check is manual (item 6). |
| N6 | NOTE | **Fixed** (dirty tree and HEAD refused). The file-hash check of section 9 stays manual. |

Round-22 findings (OMN-FP-1797037407720-81eefb38), now:

| Id | Level | Status at #250 (ea5c422) |
|---|---|---|
| B-R22-1 | BLOCKING | **Code fixed** by #250, option (a) extended: a refusal that wrote nothing frees the study (P6-RD-5 `fixed`); an ambiguous one keeps MARKER until `--resolve-pre-reservation` names its sha256 (P6-RD-7 `fixed`). The curator's dated act before that flag (option b) is now a page rule only (section 4b path 2; N-R23-2). Pending Kimi's re-check (round 23 Kimi A). |
| N-R22-1 | NOTE | Unchanged (P6-RD-4). #250 makes a withheld line say which journal, line number, relay and kind it replaced (Buffy N3): read in the diff, not checked by RD-4 beyond the count. |
| N-R22-2 | NOTE | Unchanged in code; item 9 now says why (a fresh clone has no marker, Buffy N1/A3) and records MARKER's sha256 in the run's record (section 3 step 5, section 6). |
| N-R22-3, N-R22-4 | NOTE | Unchanged. |

New in round 23:

- **B-R23-1 BLOCKING (rule 16: an ending whose next step two careful people would read differently; wording only).**
  The process dies or throws **after the ledger confirmed the $15 and before the first paid call** (the marker is
  rewritten `started`, then the journal folder is made and opened, then the first call). Then MARKER says `started`
  and the code never frees it; `run-001/` is missing or its journal is empty; $15 is held; nothing was sent. Under
  this page's reading of "started" (the first paid call) the run has not started, so at the 23 Dec cutoff DL-0087's
  (A) or (B) applies, but (A)'s new window cannot be used: every later start is refused by the `started` marker.
  Under the marker's reading it is a started run that died, and the B1 sentence (if recorded) makes milestone 3 met
  as fail with no relay. One reader waits for the cutoff; another records milestone 3 as fail. The window is short
  (the few file operations between the ledger's answer and the first send), and no test covers it. Options (the
  curator's; none chosen here): (i) _text:_ a dated act saying "a run has started when the ledger has confirmed its
  reservation (the start marker reads `started`)": then the B1 sentence covers this ending and no code changes;
  (ii) _text plus code:_ keep "the first paid call", and the builder adds a way for a `started` marker with an empty
  journal to be resolved under an act, with its own review; (iii) leave both: this page then says "stop, tell the
  curator", and the ending has no registered next step.
- **N-R23-1 NOTE. A resolved retry can hold $30 on the ledger.** After path 2, if the first $15 did land (exit 3 after
  a write that reached the store, or a death after the write), `--resolve-pre-reservation` reserves a second $15. Both
  stay in the rolling 30-day window. Nothing is overspent (the ledger over-counts), but room for Freshness's contingent
  re-run (up to $30) shrinks by $15 more. Page: the curator's act says whether the $15 landed; item 5 checks room again
  before the retry.
- **N-R23-2 NOTE. The runner cannot see the curator's act.** `--resolve-pre-reservation` is gated only by MARKER's
  sha256, which anyone at the keyboard can compute. The act is a rule on this page (section 4b). Option for the
  builder, not needed for the run: a required `--resolve-act <DL id>` copied into the `ABANDONED-…` file, so the record
  shows which act freed it.
- **N-R23-3 NOTE. A fresh clone after a path 2 stop has no marker.** It would start cleanly and reserve again with no
  act (the Buffy A3 shape, now with the $15 of N-R23-1). Page: item 9 (same checkout, and the decision log names S
  once the act exists). Not testable here: it is a property of where the file lives.

## 11. The registration read with later decisions (Kimi N1, N2)

- **C2's known gaps are historical.** At registration (85c0fd8) C2 said: (G1) gpt-6.1-sol at `low` needs a dated caller
  entry; (G2) the caller refuses a second turn to Gemini; (G3) "no runner for this study exists yet". Now: G1 and G2 are
  built in #242 (9d79572); G3 is the runner of #242 (85ac174, accepted by Vibe in round 20) plus #247's run-day guards
  (ed05719, REJECTED by Kimi in round 22) and #250's marker states (ea5c422, Kimi's re-check in round 23). C2 still
  governs: "if one does not close, no first call is made". On the run day, "closed" means the code at X contains #242,
  #247 and #250 and their outside reviews on the record accept them (section 2, item 2).
- **§G's date comes from DL-0087.** §G ends "Date: not set by DL-0082". DL-0087 (11 Dec) sets it: planned 16 Dec, start
  window to 23 Dec 23:59 UTC, the curator's (A)/(B) act within 72 hours if no start (section 8). Neither text is edited;
  they are read together.

## 12. What changed from revision 2 (573e3f8)

Header: written for #250 (ea5c422); the page needs #242 + #247 + #250 at X. MARKER: its two states, the `REFUSED-…`
and `ABANDONED-…` copies, and that no person moves any of them; "started" on this page vs the marker's `started`.
Section 2: item 2 names Kimi's re-check of #250; item 5 says a "wrote nothing" refusal no longer strands the study and
an ambiguous one may hold $30; item 9 explains the fresh-clone gap (Buffy N1/A3), lists `REFUSED-…`/`ABANDONED-…` in the
remote check, and keeps "one machine, one checkout" manual; item 13 lists the new untracked files. Section 3: 27
tests; every fault case prints `fixed`; step 5 records MARKER's sha256 (Buffy N1). Section 4a: `REFUSED-…` files do
not block a retry. Section 4b rewritten: what each ledger exit means, path 1 (retry the same day) and path 2 (curator's
act, then `--resolve-pre-reservation S`), and the wrong-hash refusal. Section 5: MARKER's state; a death before the
first call. Section 6: the new files and MARKER's sha256 are pushed and named in the milestone-3 act. Section 7: path 1
vs path 2. Section 9: hashes at ea5c422 (two changed), RD-5's stub, RD-7, a column per head. Section 10: status of every
round-21 and round-22 finding; B-R23-1, N-R23-1..3. Section 11: #250 in C2's reading.
