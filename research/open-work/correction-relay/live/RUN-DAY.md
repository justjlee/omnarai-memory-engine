# Problem 6 (correction-relay-001), milestone 3: run-day checklist (DRAFT)

_Written 2026-12-11 by Claude chat (Anthropic, Claude Opus 5.5), round 21 item 9A, curator-prompted; initiated by xz.
Modelled on docs/freshness-001/RUN-DAY.md (branch freshness-001). Inputs read: the registration
(research/open-work/correction-relay/registration-r21/, draft PR #241, 85c0fd8), the runner and its README (draft PR
#242, 85ac174), live/RUN-SHEET-001.json (DRAFT, sha256 66d31643…d796 at 85ac174), and DL-0087 (main ec254cd,
governance/decision-log.md). Nothing here changes the registered design or the runner. It lists the order of
operations, what each command prints when it is right, and the one next step after every way the run can stop._

**Who does what.** The **curator** (xz) gives the dated yes, records the acts and reads the ledger. The **operator** is
whoever types the commands (Claude Code on xz's machine, unless the curator names someone else). Every step marked
_curator_ is not the operator's to decide.

**What `$KEYS` means.** One env file, passed with `--env-file`, holding `OPENAI_API_KEY`, `GEMINI_API_KEY`,
`DEEPSEEK_API_KEY`, `BLOB_READ_WRITE_TOKEN` and `PRIVATE_BLOB_READ_WRITE_TOKEN` (the last two for the budget ledger).
It is never printed, committed, copied into the repository or pasted anywhere.

**What `<PRIVATE>` means.** The folder `cli.mjs seal --private` wrote on 2026-12-08 (cases, key and seed of the sealed
held-out set). It is never in the repository and never pushed until the curator releases it at milestone 4.

**What "started" means on this page.** The run has started when the runner has sent its first paid call. A refusal
before that (including a refused ledger reservation) is not a start. DL-0087 does not define the word; this is the
page's reading until the curator says otherwise (finding N4 below).

---

## 1. When

- **The run day is a UTC day.** 16 Dec 2026 UTC is **19:00 Tue 15 Dec to 19:00 Wed 16 Dec, US Eastern** (UTC−5).
- **Start window (DL-0087):** any UTC day from 16 Dec up to **23 Dec 2026 23:59 UTC (18:59 Wed 23 Dec Eastern)**, each
  run day with its own dated yes. If no run has started by then, see section 8.
- **How long it takes is not known.** The runner makes 48 calls when nothing goes wrong (24 relays × one first session
  and one final session) and at most 144. Calls run one at a time; each has a 300-second deadline, so the bound is
  144 × 300 s = 12 hours. The real time depends on the providers and has never been measured on this panel.
- **Start the run in the first half of the UTC day** (by 12:00 UTC = 07:00 Eastern on the run day). Starting between
  00:00 and 03:00 UTC (19:00 to 22:00 Eastern the evening before) leaves the most room.
- **Midnight UTC.** The runner cannot pause: stopping it mid-run loses every record (finding B1). So the curator's yes
  should say that it covers the one run until it ends, even past midnight UTC (wording in section 2, item 3). Without
  those words, a run still going at midnight leaves the operator with no safe action: do not stop it; record the time
  and tell the curator (finding B5).

## 2. What must be true before the first paid call

Each item says how it is checked. Any item not met: **stop, spend nothing, tell the curator.** Never edit code, the
run sheet, the registration or any hash to get past an item.

1. **The registration act is recorded** _(curator)_. A dated decision-log entry gives REG_SHA256 of the completed
   registration's exact bytes and REG_TIME (registration D2), after an accepting outside review from a family neither
   Anthropic nor in F (D3; Kimi, round 21 item K-A), with C6c repeated in the act (C6c). If the entry does not exist,
   there is no run.
2. **The run sheet is re-pinned and committed** _(curator's act; operator checks)_. In
   `research/open-work/correction-relay/live/RUN-SHEET-001.json`:
   - `status` no longer contains the word `DRAFT` (run mode refuses a sheet whose status does);
   - `registration_dir` names the registered folder and every `registration_sha256` entry equals the registered file's
     sha256 (`plan` checks this);
   - `price_date` is the run day (YYYY-MM-DD, UTC);
   - the sheet is committed and pushed. Call that commit **X**. A commit cannot name itself, so X is given in the
     curator's yes, not on this page.
   If the run day moves, `price_date` changes, so the sheet gets a new commit X′ and a new approval (section 3, step 4).
3. **The curator's yes, dated the run day, in his own words** _(curator)_. It names the UTC date, the branch and
   commit X, and the limits ($15, 144 calls). Suggested shape (the words are the curator's):
   _"Yes, run correction-relay-001 today, \<date\> UTC, at commit X on branch \<branch\>: one run, at most $15 and 144
   calls. This yes covers that one run until it ends, even past midnight UTC."_
   No yes dated the run day: stop.
4. **Ledger room is at least $15.00** _(curator)_. `GET https://engine.omnarai.org/api/info?_view=budget` with the
   curator key: `remaining` ≥ **15.00**. The run reserves $15 once, before its first call, and the ledger refuses if
   the 30-day spend plus $15 would pass its ceiling. Record the figure and the time in the act or the run log.
   Freshness's contingent re-run (revision 3, up to $30 within 14 days of 13 Dec) draws on the same ledger: if it
   runs first, there may be no room for this run until spend ages out.
5. **Prices are the pinned ones** _(operator, curator decides)_. The run's worst case rests on
   `scripts/inheritance-001/lib/prices.mjs` (USD per 1M tokens, input/output): gpt-6.1-sol **2 / 10**,
   gemini-4-carbon **4 / 20**, deepseek-v4-pro **1.32 / 3.96** (the same for every date 16–23 Dec). Compare them with
   each provider's published price page on the run day. If any differs, stop: registration C4 says no first call is
   made if any order's K1+K2 then exceeds B_USD, and a change to the pinned prices is a code change the curator
   decides.
6. **One clean checkout at X, on one machine.** In the repository's top folder:
   - `git fetch origin` (so the runner can see X on a pushed branch: it refuses a commit no remote branch contains);
   - `git checkout X` then `git rev-parse HEAD` prints X;
   - `git status --porcelain --untracked-files=no` prints nothing;
   - `npm ci` has been run in this checkout (the runner imports `@vercel/blob`);
   - the run-path files have the sha256 in section 9 (`sha256sum` each, or `shasum -a 256` on a Mac). A file that
     differs is a stop, unless the curator's act names the reviewed fix that changed it.
   The runner does not itself refuse a dirty tree or a HEAD other than X (it records both in summary.json; finding N6),
   so this item is the guard. Do not switch checkouts or machines once the run has started.
7. **The sealed cases are at hand.** `sha256sum <PRIVATE>/heldout-cases.json` prints
   `6e8c7c6494bd399cd634a891c794f92f70c9570619d7e29c12d4fac49f8efcce` (HASHES.txt, committed before the task;
   HASHES.txt itself has sha256 `f4260aee1aa038644479980d82b5d6a1d7884a5e3bd45e23bf24cd6f645cf4fa`). Never copy
   `<PRIVATE>` into the repository.
8. **No earlier start of this run** _(operator and curator)_. The decision log and the curator's acts hold no record
   of a started correction-relay-001 run, and the folder `research/open-work/correction-relay/live/run-001` does not
   exist on any branch. The runner does not refuse a second start (finding B2): a second `run` reserves another $15 and
   runs all 24 relays again. **`run` is typed once per study, never twice.**
9. **The override is off.** `unset I_ACCEPT_SPEND`, then `printenv I_ACCEPT_SPEND` prints nothing. The ledger step
   inherits the runner's environment; with that variable set it would reserve past the ceiling, or proceed unrecorded
   when the ledger cannot be read (finding B6).
10. **The clock is right.** `date -u` and the `date:` line of `curl -sI https://engine.omnarai.org/` agree within 60
    seconds. The runner compares the approval's time with commit X's time and with the clock.
11. **The machine stays awake and the terminal stays open.** On a Mac, start the run under `caffeinate -i` (section 3,
    step 5). Do not run it in a remote session that may drop. A closed terminal or a killed process loses every record
    (finding B1).
12. **The $0 checks pass at X, on the run day** (section 3, steps 1 to 3).

## 3. The commands, in order

Run from the checkout's top folder, one terminal, one step at a time. Each must end as shown before the next.

**Step 1. Tests ($0).**

    node --test scripts/test-correction-relay-runner.mjs

Right: `# tests 16`, `# pass 16`, `# fail 0` (P6-RUN-1 … P6-RUN-16). Also `node --test scripts/test-live-caller.mjs`:
`# tests 31`, `# pass 29`, `# fail 0` (two skipped). Anything else: stop.

**Step 2. Plan ($0).**

    node scripts/correction-relay-live.mjs plan

Right (as printed at 85ac174 on 2026-12-11; after the re-pin the sheet's sha256 is the re-pinned sheet's, and the K
figures are unchanged while the prices are):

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
the sha256 of the sheet at X (`git show X:research/open-work/correction-relay/live/RUN-SHEET-001.json | sha256sum`).

**Step 3. Dry run ($0: fake network, TEST-ONLY synthetic set, no key read).**

    node scripts/correction-relay-live.mjs dry-run --out /tmp/p6-dry-<date>

Right:

    DRY RUN ($0, fake network, TEST-ONLY set): 48 calls, $0.3122 at list price on fake usage; ends {"completed":24}; run stop none.
    score.mjs on the records (dry run, not a result): SURVIVED. Outputs in /tmp/p6-dry-<date>.

Exit 0. Use a folder outside the repository; it is not part of the record. Anything else: stop.

**Step 4. Approve (spends nothing; on the run day, after the curator's yes and after commit X).**

    node scripts/correction-relay-live.mjs approve --words "<the curator's words, verbatim>" \
      --out-file research/open-work/correction-relay/live/APPROVAL-<YYYY-MM-DD>.json

Right: `Approval written for run sheet <first 12 hex of the sheet's sha256>…: $15, 144 calls, words "<the words>".`
The file is bound to the sheet's exact bytes and stamped with the time it was written. The runner checks that this
time is after commit X and not in the future, **but not that it is the run day** (finding B3): write it on the run
day, and never use an approval file written on another day.

**Step 5. Run (PAID).**

    unset I_ACCEPT_SPEND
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
Then **nothing at all until the run ends** (finding N1: the runner prints no progress; silence is normal). At the end:

    RELAY RUN: <calls> calls, $<spend>; ends {"completed":24}; run stop none. Outputs in research/open-work/correction-relay/live/run-001.

and exit 0. A clean run makes 48 calls (more if a REASK or a retry happened, never more than 144) and spends at most
$11.76. **A run that ends with halted or refused relays also prints `RELAY RUN:` and exits 0**: read `ends` and
`run stop`. Each of those relays is recorded, not counted, and makes the verdict INCONCLUSIVE (registration C10); the
run is still a registered ending. Do nothing about it during the run.

## 4. Every stop, and the one next step

### 4a. Refused before the reservation (nothing reserved, nothing spent)

Printed as `error: <message>`, exit 1. Order in the code: sheet, approval, commit, authority, registration files,
cases, keys, caller authorization, output folder, then the reservation.

| Message begins | Cause | Next step |
|---|---|---|
| `the run sheet is still a DRAFT` | item 2 not done | Stop. The curator's act re-pins the sheet; then section 3 from step 2 with a new X and a new approval. |
| `approval: …`, or `ENOENT … open ''` | the approval file is malformed, has other keys, or `--approval` / `--cases` was not given (an empty path) | Write it again with step 4 (to a new file name, the same day). Never edit it by hand. |
| `--registered-commit must be a commit sha` / `commit … does not hold …` / `the run sheet differs from the one in commit …` / `commit … is not on any pushed branch` | X is wrong, not fetched, or the sheet in the checkout is not X's | Check item 6 (`git fetch origin`, `git checkout X`). If X is the curator's X and it still refuses, stop and tell the curator. |
| `refused before any reservation or call: …` | the approval says TEST-ONLY, X is all zeros, or the approval time is in the future or before X | A clock problem: item 10. An approval older than X: step 4 again. Anything else: stop, tell the curator. |
| `registration: …` | a registered file, score.mjs, task.mjs or HASHES.txt differs from the sheet, or the inputs file's set_at is not before now (V5) | Stop. Never edit a file or a hash. Tell the curator. |
| `--cases is not the sealed heldout-cases.json` | wrong file | Item 7. Never regenerate the set. |
| `pass --env-file` / `BLOB_READ_WRITE_TOKEN is needed …` | keys file not given or incomplete | Fix the keys file (never print it); run step 5 again. |
| `SPEND_REFUSED: …` (from the live caller) | a key missing, a cap or a price not on file, `OMNARAI_LAB_LIVE=1` not set, a flag not repeating the approval | Read the list it prints. A missing flag or variable: correct the command and run step 5 again. A cap or price problem: stop, tell the curator. |
| `--out … is not empty` | the output folder exists with files in it | Item 8: this may mean a run already started. Stop and tell the curator; never choose another folder to get past it. |

A refusal before the reservation may be followed by step 5 again on the same day, under the same yes and approval,
once the cause is fixed: nothing was reserved or sent.

### 4b. The ledger refuses the reservation

Printed: the ledger's own line (`BLOCKED: …` or `ledger unreadable …` or `the reservation marker was not written`),
then `error: the budget ledger refused the reservation: nothing spent`. No provider call was made, so the run has not
started. But "the marker was not written" can also follow a write that landed, so the ledger may hold $15 for this
attempt. **Next step:** the curator reads `remaining` again (item 4) and compares it with the figure recorded before
step 5. If room is still at least $15 and the yes stands, step 5 may run once more the same day into the same empty
folder. Otherwise the run day ends here; a later day in the window needs a new yes.

### 4c. Stops inside a relay (the run goes on by itself)

These end one relay; the runner records it (end label from registration C4), moves to the next relay, and prints
nothing. **Next step for every row: none during the run. Let it finish.** After the run, each appears in
`summary.json` (`relays[].end`, `relays[].cause`) and in `runlog.jsonl`.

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
| **h3**: 3 relays in a row end transport_failure | the run stops; later relays are unrun (no record) | Section 6. A registered ending: milestone 3 is met as "fail", the verdict will be INCONCLUSIVE. No restart. |
| **h1**: the next relay's B_USD would take the run past C_USD $15 | the run stops; later relays unrun | Cannot happen while every relay stays within B_USD (24 × $0.49 = $11.76). If it prints, section 6, and tell the curator. |
| **a key in the outputs** (`error: a key appeared in the outputs; nothing written`) | the run ends after its calls, and **records.json, runlog.jsonl and summary.json are not written** (fault case P6-RD-4) | Section 5: the records are lost exactly as if the process had died. |
| any other `error:` after the reservation line | the runner threw after spending; nothing is written | Section 5. |

## 5. A process that dies mid-run

Ctrl-C, a closed terminal, a dropped session, a crash, a sleep that kills the process, a machine that loses power, or
any `error:` printed after the ledger's lines.

**What is true then (fault case P6-RD-1, run on 85ac174):** the runner keeps the records and the RUNLOG in memory and
writes them only at the end. A process killed after 10 calls left the output folder **empty**: the calls were sent and
charged, the ledger holds the $15 reservation, and no record, RUNLOG line or summary exists. The registration has no
ending for this (registration §G: milestone 3 is met by every relay run, or by a registered halt "with every record
saved"), and DL-0087 sends every ending of a started run to the registration (finding B1).

**The one next step: stop, keep everything, tell the curator.** Do not type `run` again: the runner would not refuse
it, it would reserve another $15 and run all 24 relays again (fault case P6-RD-3), which is a second run the
registration does not allow and could spend past C_USD. Note the start time, the time it died, the last lines the
terminal printed, and `ls -la` of the output folder. Do not delete the empty folder. The curator records an act; the
options are the curator's (finding B1 lists them).

If the run is still printing nothing after **12 hours 30 minutes** (the 144 × 300 s bound plus margin), it is probably
hung. Killing it loses everything (above), so do not kill it on your own: tell the curator first.

## 6. After the run

1. **Note** the final line, the exit status and the end time (UTC). Copy the terminal output (it holds no key) to
   `research/open-work/correction-relay/live/run-001-terminal.txt`.
2. **Check the three files.** `ls research/open-work/correction-relay/live/run-001` shows `records.json`,
   `runlog.jsonl`, `summary.json`. `sha256sum` the first two: they equal `records_sha256` and `runlog_sha256` in
   summary.json. In summary.json: `code.git_head` is X, `code.dirty` is `false`, `run_sheet_sha256` is the sheet's,
   `usd_spent` is at most 15, `ends` adds up to 24 (with `unrun` for relays after an h1 or h3 stop).
3. **Push** the output folder, the approval file and the terminal copy to a new branch from X, as a draft pull
   request (round rule 17), with the three sha256 in its description. Check the file list before committing. Never
   commit `$KEYS`, `<PRIVATE>` or anything from it. If the push fails, stop and tell the curator.
4. **The milestone-3 act** _(curator)_: a dated decision-log entry naming the commit that holds the outputs, the
   records' and RUNLOG's sha256, the spend, the calls, `ends` and `run stop`, and which registered ending it was:
   every relay run (pass), or halted under h1, h2 or h3 with every record saved (fail). Either meets milestone 3
   (registration §G). The ledger still holds the full $15 reservation whatever was spent (finding N3); the act states
   the real spend from summary.json.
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

A run day ends without a start when any item of section 2 is not met, or 4a or 4b stops it. Nothing was spent (4b:
the ledger may hold $15; the curator's room reading says). The next attempt is another UTC day in the window with its
own yes; a new day means a new `price_date`, so the sheet gets a new commit and a new approval (section 2, item 2).

## 8. The 23 Dec cutoff (DL-0087)

If the run has not started by **23 Dec 2026 23:59 UTC**, milestone 3 stays unmet, and within 72 hours (by 26 Dec 23:59
UTC) the curator records one of: (A) one new start window of at most 14 days under the same registration, or (B) close
Problem 6 as "not answered within its registered bound". No act within the 72 hours means (B). The window bounds the
start: a run started on 23 Dec under that day's yes may end after 23:59 UTC (under the reading of section 1 and the
yes wording of section 2, item 3).

## 9. Run-path files at #242 (85ac174), sha256

Item 6 checks these at X. They are the runner's `CODE_FILES` (summary.json records them) plus the files the run mode,
the ledger step and the scorer load.

| File | sha256 |
|---|---|
| scripts/correction-relay-live.mjs | b25549c6aa9bf84c3b41bba8a8007eb7c6aa595bd435362ae47dba6800f62d43 |
| scripts/lib/correction-relay-runner.mjs | a329b7cd9014b02135766f47b25099c3560c7d4db5a33384af8dc7b2827b601e |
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

## 10. What the runner does not guard, and this page does

Found while writing this page; the fault cases are in `live/run-day-faults.mjs` (run it with
`node research/open-work/correction-relay/live/run-day-faults.mjs`: $0, fake network, stub reservation). Each is
BLOCKING or a NOTE under round rule 12. The fixes are code (the runner's builder) or wording (the curator's); this page
only says what the operator does meanwhile.

- **B1 BLOCKING. A process that dies after the first call leaves no record** (P6-RD-1; also P6-RD-4 and any error
  after the reservation). Money is spent, milestone 3 cannot be met, and no registered ending says what follows.
  Options (the curator's): (a) code: write each relay's record and each RUNLOG line to disk as they happen (append and
  fsync), so a death leaves every record up to it, and add one sentence: "a run whose process ends before its last
  relay ends there: relays with a saved record stand, the rest are not counted, and milestone 3 is met as fail"; (b)
  text only: such a run is treated like one that never started, and DL-0087's (A)/(B) act follows within 72 hours,
  with the spent money counting against a single C_USD; (c) both.
- **B2 BLOCKING. A second `run` is not refused** (P6-RD-3: two starts reserved $15 twice and made 96 calls). Interim:
  section 2, item 8. Fix: the runner refuses to start when this study's run folder exists in any form, or when a
  start marker (written and pushed before the reservation) exists.
- **B3 BLOCKING. The approval is not tied to the run day** (P6-RD-2: an approval stamped 16 Dec passes the run-mode
  check on 20 Dec), so money could be spent on a day with no dated yes. Interim: section 3, step 4. Fix: refuse unless
  the approval's UTC date equals the run's UTC date.
- **B5 BLOCKING (wording). Midnight UTC.** DL-0087's "each run day with its own dated yes" lets two careful operators
  act differently on a run still going at 00:00 UTC; one of them would stop it and lose every record (B1). Replacement
  wording for the curator: "A run started under a dated yes may continue past midnight UTC until it ends; the calls of
  that one run need no further yes."
- **B6 BLOCKING. `I_ACCEPT_SPEND` reaches the ledger step**: the reservation is spawned with the runner's whole
  environment, so the variable would reserve past the shared ceiling, or go on unrecorded if the ledger cannot be
  read. Interim: section 2, item 9. Fix: run mode refuses when the variable is set (as Freshness does), or the spawn
  drops it.
- **N1 NOTE.** No progress output during the run; silence for an unknown time is normal (section 3, step 5).
- **N3 NOTE.** The ledger keeps the flat $15 reservation for 30 days whatever the run spends, so DL-0087's "unless the
  Problem 6 run spends under its ceiling" cannot free room for the hand-over pilot through the ledger; it frees room
  only if the curator adjusts the ledger or reads the real spend from summary.json.
- **N4 NOTE.** "Started" is undefined in DL-0087; this page reads it as the first paid call sent.
- **N5 NOTE.** The price re-check of registration C4 is manual: the runner uses prices.mjs as pinned and does not
  compare `price_date` with the run day.
- **N6 NOTE.** Run mode does not refuse a dirty tree or a HEAD other than X; it records both. Section 2, item 6 is the
  guard.
