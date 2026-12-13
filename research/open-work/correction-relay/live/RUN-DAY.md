# Problem 6 (correction-relay-001), milestone 3: run-day checklist (DRAFT, revision 11)

_Revision 5 written 2026-12-12 by Claude chat (Anthropic, Claude Opus 5.5), round 25 item 9A, curator-prompted;
initiated by xz. Revision 1 (105bd05, round 21) was written for the runner at #242 (85ac174); revision 2 (573e3f8,
round 22) for the guarded runner #247 (ed05719); revision 3 (b5976cf, round 23) for the marker states #250 (ea5c422);
revision 4 (5c0bc1b, round 24) for the torn marker #255 at 8bdce97. This revision is written for draft PR #255 at
**61db8b3** (branch p6-marker-torn, stacked on #250 at ea5c422). The diff 8bdce97..61db8b3 is one message line in
`scripts/correction-relay-live.mjs` (the "already been started" refusal now names the marker's sha256) and one new test,
P6-RUN-35; nothing else on the run path changed. The curator's decisions of 12 Dec are applied: DL-0092 (B5, B1 and
STARTED) and **DL-0095** (B-R24-1 option (ii): a temp file holding "started" beside a "pre-reservation" marker, or a
confirmed reservation on the ledger for that attempt, is a started run, milestone 3 met as fail, and the marker is never
resolved; and the closure if no run starts by the end of DL-0087's single extended window). DL-0095 also moves the
merge yes of DL-0093 to Kimi's ACCEPT of 61db8b3. Inputs read: the diff 8bdce97..61db8b3 in full, DL-0087, DL-0092,
DL-0095 as quoted on Problem 6's record (dated clarifications, parts 1 to 3), Kimi's REJECT of 8bdce97, Buffy's round-24
evidence and my round-24 filings (OMN-FP-1797058924681-01951261, B-R24-1 and N-R24-2..5; OMN-FP-1797058958704-9a79252e, N-R24-1). Nothing here changes the registered design or the runner. What
changed from revision 4 is listed in section 12._

**This page assumes #242, #247, #250 and #255 (at 61db8b3) are all in the code at X** (merge order #255 → #250 → #247
→ #242, DL-0093 with DL-0095). If X holds #255 at 8bdce97, revision 4 (5c0bc1b) is the checklist; if it holds #250
without #255, revision 3 (b5976cf); without #250, revision 2 (573e3f8).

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
`written_at`, `approved_at`, `run_sheet_sha256` (and `reserved_at` once started). The runner reads it in one of three
ways: **pre-reservation**; **started** (also a marker that parses but has no `state`, as #247 wrote them); or **torn**
(its bytes are not JSON at all: an empty or truncated file; since #255 the first write is atomic, so a torn marker
should only come from a file system without hard links, where the runner falls back to a plain write, or from a hand
edit). While MARKER exists in a checkout, run mode in that checkout refuses to start this study again, with one
exception the runner itself controls (section 4b: a pre-reservation or torn marker freed by its own sha256). **No
person deletes, moves, renames or edits MARKER, or any `REFUSED-…`, `ABANDONED-…` or `STARTED-…json.tmp-…` file beside
it.** Only the runner moves a marker aside, and it never deletes the copy: `REFUSED-correction-relay-001-<stamp>.json`
(the ledger refused and wrote nothing) or `ABANDONED-correction-relay-001-<stamp>.json` (an earlier pre-reservation or
torn marker freed by `--resolve-pre-reservation`; for a torn one it holds the raw bytes as `torn_marker_base64`). A
`STARTED-correction-relay-001.json.tmp-<pid>-<random>` file is what a crash inside one of the marker's two writes
leaves. Holding `"state": "pre-reservation"`: a crash inside the first write (temp written, link not made); no
reservation was attempted, and it blocks nothing (P6-RD-8d). Holding `"state": "started"`: a crash inside the rewrite
after the ledger had confirmed the $15 (temp written, rename not made); MARKER still reads `pre-reservation`, and under
**DL-0095** this is a started run that ended: section 5, milestone 3 met as fail, MARKER never resolved (P6-RD-9 makes
this state on disk).
All of them are committed with the run's outputs (section 6).

**What "started" means (DL-0092, adopted 12 Dec).** _"For correction-relay-001, a run has started when the budget
ledger has confirmed its $15 reservation, which the start marker records as "state": "started". A start that ends
before that is not a run."_ So the marker's `started` state and "the run has started" are the same thing, except in one narrow window: the
ledger has confirmed and the process dies before the marker's rewrite lands. **DL-0095 (adopted 12 Dec) settles that
window:** _"If the runner's process ends after the budget ledger confirmed the $15 reservation and before the start
marker reads "state": "started", the run has started: a temp file holding "started" beside a "pre-reservation" marker,
or a confirmed reservation on the ledger for that attempt, means milestone 3 is met as fail under DL-0092's B1, and the
marker is never resolved."_ So a death after the ledger's confirmation, even before the marker says so and even before
the first paid call, is a started run that ended (section 5). A refusal before the ledger's confirmation (section 4a,
4b path 1) is not a run. **B-R25-1 is decided (DL-0100, xz, 12 Dec, option (i)):** _"any US$15 study entry on the ledger
written between the attempt's marker time and its end is a confirmed reservation for that attempt (the run started;
milestone 3 met as fail; the marker is never resolved)"_, whatever the ledger step printed. So after an ambiguous
failure (4b path 2: ledger exit 3, a signal, a death during the ledger step), a $15 found for the attempt is a started
run (section 5); no $15 found is not a run, and one retry is allowed.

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
- **Midnight UTC (DL-0092, B5, adopted).** _"A run started under a dated yes may continue past midnight UTC until it
  ends; the calls of that one run need no further yes."_ The code checks the approval's day once, at the start. So:
  **never stop a running run because the UTC day changed.** (Stopping it by hand ends the run: section 5.)

## 2. What must be true before the first paid call

Each item says how it is checked. Any item not met: **stop, spend nothing, tell the curator.** Never edit code, the
run sheet, the registration or any hash to get past an item. Items marked **(runner)** are now also refused by run
mode itself; they stay on the list so the operator knows the refusal is expected and what to do about it.

1. **The registration act is recorded** _(curator)_. Done: DL-0088 (12 Dec) records REG_SHA256 bb35ac25…4e1b of
   registration-r21 at 85c0fd8 and REG_TIME 2026-12-12T00:25:49Z, with Kimi's accepting review.
2. **The run-day code is reviewed and merged** _(curator)_. The registration's known gaps (C2: G1, G2, G3) must close
   before the run, "if one does not close, no first call is made". G1 (gpt-6.1-sol at `low`) and G2 (a second turn to
   Gemini) were built in #242 (9d79572); G3 (the runner) is #242 at 85ac174, accepted by Vibe in round 20, plus the
   run-day guards in #247 and the marker states in #250. Kimi REJECTED #247 at ed05719 in round 22; #250 is the fix and
   Kimi ACCEPTED it in round 23 (OMN-FP-1797056778659-8687f6dc). #255 (8bdce97) fixes Buffy's round-23 A9, A5c and A2;
   Kimi REJECTED 8bdce97 in round 24 for P6-RUN-33 alone, and 61db8b3 is the fix (P6-RUN-35 new). **Kimi's re-check of
   #255 at 61db8b3 (round 25, Kimi A) must be on the record and accepting**; on it, the merge yes (DL-0093, moved to
   that ACCEPT by DL-0095) takes effect: #255 → #250 → #247 → #242 are merged and X is cut. The curator's act or yes names the code commit (section 11).
3. **The run sheet is re-pinned and committed** _(curator's act; operator checks)_. In
   `research/open-work/correction-relay/live/RUN-SHEET-001.json`:
   - `status` no longer contains the word `DRAFT` **(runner)**;
   - `registration_dir` names the registered folder (registration-r21) and every `registration_sha256` entry equals the
     registered file's sha256 (`plan` checks this);
   - `price_date` is the run day (YYYY-MM-DD, UTC);
   - the sheet is committed and pushed on a branch that holds #242 + #247 + #250 + #255. Call that commit **X**. A commit cannot name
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
   still stops the study until the curator's act (P6-RD-7, section 4b path 2), and that act decides: a $15 study entry
   written for the attempt is a started run (DL-0100), milestone 3 met as fail, never resolved, no retry; only an act
   that finds none allows one retry, and the retry reserves a new $15, so the room check before it is again ≥ $15.
   Never read remaining ≥ 30 as permission to retry: $30 means the first $15 landed. (Buffy 12A row 1, round 26.) Freshness's contingent re-run (revision 3, up to $30 within 14 days of 13 Dec) draws on the same ledger.
5a. **Every provider the run calls can cover its share of the worst case** _(operator; revision 11, 13 Dec, relay #20)_.
   On 13 Dec DeepSeek ran out of credit mid-Freshness and 80 of 96 DeepSeek work units failed. Before the first paid call:
   `node --env-file=<keys> scripts/provider-balance-check.mjs deepseek=4 openai=0 anthropic=0 google=0 xai=0` (DeepSeek's
   share of the $11.76 worst case is under $4, DL-0117; give each provider the run calls its own share). It prints one
   line per provider and MAY START or DO NOT START. Exit 1 (a provider cannot cover its share): do not start; top up,
   re-check. Providers with no balance API print UNKNOWN: check each console by hand and record the figure. DeepSeek:
   $14.96 on 13 Dec ~15:54 UTC.
   Duplicate keys (the Freshness 13 Dec fault): not a risk to this run's receipt. Model replies are kept as text
   (scripts/lib/correction-relay-runner.mjs), never parsed as JSON; the receipt step parses strictly only files the
   runner itself writes (assignment.json, records.json, summary.json). Milestone 4's scoring is checked separately.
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
   - **Still manual: Buffy A3 and A4** (a fresh clone, a deleted marker) start twice at 61db8b3 as at ea5c422: the
     runner sees only the checkout it runs in. The two bullets above are the guard.
   **`run` is typed only when this page allows a start**, and only on the one machine named in the yes.
10. **The override is off. (runner)** Run mode refuses when `I_ACCEPT_SPEND` is set at all, even empty, and the ledger
    step is spawned without it. If step 5 is refused for it: `unset I_ACCEPT_SPEND` and type step 5 again.
11. **The clock is right.** `date -u` and the `date:` line of `curl -sI https://engine.omnarai.org/` agree within 60
    seconds. The runner compares the approval's time with commit X's time, with the clock, and with the UTC day.
12. **The machine stays awake and the terminal stays open.** On a Mac, start under `caffeinate -i`. Do not run it in a
    remote session that may drop. A death now keeps every finished relay, but it still ends the run (section 5).
13. **Nothing cleans the checkout.** Never run `git clean`, `git stash -u`, `git checkout -- .` or anything that deletes
    untracked files in this checkout from step 5 until the outputs are pushed: MARKER, any `REFUSED-…`, `ABANDONED-…`
    or `STARTED-…json.tmp-…` file, the approval file and the output folder are untracked until then. (The runner's dirty-tree
    guard reads tracked files only, so these untracked files never block a start.)
14. **The $0 checks pass at X, on the run day** (section 3, steps 1 to 3).

## 3. The commands, in order

Run from the checkout's top folder, one terminal, one step at a time. Each must end as shown before the next.

**Step 1. Tests and fault cases ($0).**

    node --test scripts/test-correction-relay-runner.mjs
    node --test scripts/test-live-caller.mjs
    node research/open-work/correction-relay/live/run-day-faults.mjs

Right: the first prints `# tests 35`, `# pass 35`, `# fail 0` (P6-RUN-1 … P6-RUN-35); the second `# tests 31`,
`# pass 29`, `# fail 0`, `# skipped 2`. The third (this page's fault cases, section 9) prints `fixed` on P6-RD-1 to
P6-RD-8 (RD-4 says `fixed (in part)`, as designed; RD-3 adds `the refusal names the marker's sha256: true`) and, on
P6-RD-9, **`as found (the page is the guard)`**: that line is expected at 61db8b3 (N-R25-1, section 10; the guard is the
resolve procedure of section 4b). Any other `as found`, any `OPEN`, any failing test or anything else: stop. (All three
printed exactly this at 61db8b3 on 2026-12-12 on a 2-core Linux machine: the first three times in a row, and P6-RUN-33
alone 20 times in 20; section 9.)

**Step 2. Plan ($0).**

    node scripts/correction-relay-live.mjs plan

Right (as printed at ed05719, at ea5c422, at 8bdce97 and again at 61db8b3 on 2026-12-12, unchanged; after the re-pin the sheet's sha256 is the re-pinned sheet's, and the K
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
Then nothing until the run ends. **From the ledger's confirmation on, the run has started (DL-0092, DL-0095):**
whatever happens next is section 4c, 4d or 5, never 4a or 4b, even if MARKER has not yet been rewritten. At that point MARKER exists with `"state": "started"` and a `reserved_at` time, and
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

### 4b. Refused at or after the marker, before the ledger confirms the $15

What a start does here (#250 + #255): it writes MARKER (`pre-reservation`, atomically), runs the ledger step
(`scripts/budget-preflight.mjs --reserve 15`) and reads its exit status. **Exit 0:** MARKER becomes `started`, the run
has started (DL-0092) and goes on. **Exit 1** (`[budget] BLOCKED: …` or `[budget] ledger unreadable …`, both printed
before any write) **or 2** (usage): nothing was written, so the runner moves MARKER aside as `REFUSED-…` (**path 1**).
**Exit 3** (`[budget] the reservation marker was not confirmed written …`), **a signal**, **any other error**, or **the
runner itself dying** between writing MARKER and the ledger's answer: the $15 may or may not be on the ledger, so MARKER
stays `pre-reservation` (**path 2**). If the curator's ledger read finds no $15 for the attempt, it is not a run. If it
finds one, it is a run (DL-0100's reading of DL-0095's "a confirmed reservation on the ledger for that attempt"): section
5, never resolved. **A death after exit 0 and before the marker's rewrite** also leaves MARKER
`pre-reservation`, usually with a temp file holding `started` beside it: under DL-0095 that **is** a run (section 5),
and the runner cannot tell it from path 2 (it frees it like path 2, P6-RD-9), so the resolve procedure checks for it
first.

**Path 2 and the torn marker have one procedure** (the curator's act, then `--resolve-pre-reservation S`); it is written
once, below the table, as **the resolve procedure**.

| Printed | What is true | Next step |
|---|---|---|
| `refused before any reservation or call: this study has already been started (<MARKER> exists, state started, sha256 <h>). Never type run twice; tell the curator` | an earlier start had its reservation confirmed (state `started`, or a #247 marker with no state): under DL-0092 **a run has started** in this checkout | **Stop. Never pass `--resolve-pre-reservation`** (the runner refuses it for a started marker, P6-RD-7a). `cat` MARKER (it names `out`, `written_at`, `reserved_at`), check that `sha256sum` MARKER equals the printed `<h>` (since 61db8b3 the message names it, P6-RUN-35, P6-RD-3), `ls -la` its `out` folder, tell the curator. That run ended or is still running somewhere: section 5 (if it ended), never a new start. |
| `refused before any reservation or call: another start of this study wrote its start marker first (<MARKER>, state …, sha256 …). Only one start runs; tell the curator` | two `run` commands raced in this checkout; the other one won and is going on (or stopped) under its own marker | **Stop. Type nothing more.** Leave the other terminal alone. Tell the curator; which section follows depends on how the winning start ends (this table, 4c, 4d or 5). |
| **Path 1.** The ledger's own line (`[budget] BLOCKED: …` or `[budget] ledger unreadable …`), then `error: the budget ledger refused the reservation: nothing spent` | MARKER is gone; beside the run sheet is `REFUSED-correction-relay-001-<stamp>.json` (`state` `refused-before-reservation`, `reason` the message). Nothing was written to the ledger, no call sent, `--out` not created | **Keep the `REFUSED-…` file** (untracked; committed with the next outputs, section 6, step 3; never deleted or edited). Tell the curator the ledger line and the time. Fix the cause: BLOCKED means the room is short (item 5: the curator reads `remaining`); unreadable means the ledger could not be read (try again later the same UTC day). Then **step 5 again, unchanged, under the same dated yes and approval, the same UTC day.** Each refused try leaves one more `REFUSED-…` file. Another UTC day: section 7. |
| **Path 2.** `[budget] the reservation marker was not confirmed written …` then `error: the budget ledger step ended with status 3: the reservation may or may not have landed; read the ledger before any retry. The start marker is kept: <MARKER>, state pre-reservation, sha256 S. Do not delete it. The curator reads the ledger and records a dated act; only then run again with --resolve-pre-reservation S` (or `status null`: a signal; or any other error at the reservation, with the same tail after its own message, P6-RD-7c) | MARKER exists, `state` `pre-reservation`. `--out` was not created; no provider call was made. The ledger **may** hold $15: if the curator's read finds none for this attempt, not a run; if it finds one, it is a run (DL-0100: any $15 study entry written between the attempt's marker time and its end): section 5, never resolved | **The resolve procedure** below, with S as printed. The first error now names S; nobody needs to type step 5 again to learn it. |
| **Path 2, no message.** The process died between writing MARKER and the ledger's answer (Ctrl-C, crash, closed terminal), **or after the ledger's exit 0 and before the marker's rewrite** (the terminal shows the ledger's line and nothing else; DL-0095) | as path 2, unless a temp file beside MARKER holds `started`: then a started run (section 5) | `sha256sum` MARKER: that is S. **The resolve procedure**, step 1 first. (Typing step 5 again would also print S, harmlessly, but is not needed.) |
| **Torn.** `refused before any reservation or call: the start marker <MARKER> cannot be read (state torn: its bytes are not JSON, sha256 S). Most likely an earlier start crashed while writing it, before any reservation; but read the ledger first. Do not delete the file. The curator reads the ledger and records a dated act; only then run again with --resolve-pre-reservation S` | MARKER exists and is not JSON (empty or cut short). Either a start crashed inside the marker's first write, **before** its reservation (the reservation comes after the write), or someone damaged a marker by hand. The runner cannot tell which: a started marker damaged by hand reads the same way (N-R24-2) | **The resolve procedure** below, with the torn checks (c) and (d). Never "repair" the file. |
| `refused before any reservation or call: --resolve-pre-reservation <h> does not name the marker on disk (sha256 S); nothing changed` | the hash given is not MARKER's (a typo, or MARKER is not the file the act read) | `sha256sum` MARKER again. If it is not the S named in the curator's act, **stop and tell the curator**. |

**The resolve procedure (path 2 and torn).** **Stop. Do not delete, edit or "repair" MARKER.** Then:

1. _Operator:_ record the time, the printed lines, `cat MARKER` (for a torn marker, `xxd MARKER | head` instead: it may
   be empty or binary), `sha256sum MARKER` (it must equal S as printed), `ls -la` of the live folder and of
   `research/open-work/correction-relay/live/run-001` (expect "No such file or directory"), and `cat` every
   `STARTED-correction-relay-001.json.tmp-…` file beside MARKER. Tell the curator. **If a temp file holds
   `"state": "started"`, say so first, and type nothing more:** under DL-0095 the ledger confirmed this attempt, the run
   has started, milestone 3 is met as fail and MARKER is **never resolved**. Go to section 5. (The runner would accept
   `--resolve-pre-reservation S` here and start a second $15 run, P6-RD-9: this step is the guard.) The runner's own
   message in this state says the start "stopped before its reservation was confirmed"; that is wrong here (N-R25-1).
2. _Curator:_ reads the ledger. `remaining` (item 5) is a total and cannot show one reservation, so list the $15 entries
   of the attempt's UTC day, and of the next day too if the attempt crossed midnight UTC (read-only, $0; the ledger is in the private store, so `$KEYS` must hold
   `PRIVATE_BLOB_READ_WRITE_TOKEN`; run from the top folder of the checkout at X after `npm ci`; it lists through the
   engine's own `api/_blob.js`, as the ledger's own total does):

        node --env-file "$KEYS" --input-type=module -e 'import {list} from "./api/_blob.js"; let c; do { const p = await list({ prefix: `budget/spend/${process.argv[1]}/`, cursor: c, limit: 1000 }); for (const b of p.blobs) if (b.pathname.endsWith("__15000000.json")) console.log(b.pathname, new Date(b.uploadedAt).toISOString()); c = p.hasMore ? p.cursor : null; } while (c)' <YYYY-MM-DD>

   Each line is one $15 entry; the stamp in its name is the time the ledger step wrote it. (Checked on the in-memory
   store on 2026-12-12: with a $15 and a $2 entry written, it prints the $15 one only.) An entry carries no study id
   (`{at, kind, usd}`), so "for this attempt" means a $15 entry written between MARKER's `written_at` and the failed
   start's end (for a torn marker, the failed start's time), with no other $15 study started in that window (N-R25-2).
   Then the curator records a **dated act** that names S and says (a) whether a $15 reservation for this attempt is on
   the ledger, and (b) which follows:
   - **No reservation for this attempt:** not a run; one retry is allowed (step 3).
   - **A reservation for this attempt, and a temp file holding `started`:** a started run (DL-0095). Section 5; never
     resolved.
   - **A reservation for this attempt, no such temp file** (exit 3, a signal, or a death with no message): **a started
     run** under DL-0100 (B-R25-1 option (i)): any $15 study entry written between the attempt's marker time and its end
     is a confirmed reservation for that attempt. Section 5; never resolved; no retry.
   **For a torn marker, two more checks:** (c) `run-001/` does not exist (if it does, a run started: section 5, never
   resolve; the runner refuses the retry anyway, `--out … already exists`, P6-RD-8c), and (d) the ledger read above. A
   torn marker is written before any reservation, so a reservation for this attempt means the marker was damaged after
   the ledger confirmed it: a started run that ended (DL-0092, DL-0095), section 5, not a retry. Only an act that says
   "no reservation for this attempt" allows resolving a torn marker.
   **When:** the curator records that dated act within 72 hours of the stop, and before 23 Dec 2026 23:59 UTC; until it
   is recorded, no later day can start (Buffy 12A row 5, round 26; the same 72 hours as section 8).
3. _Operator,_ only under an act that allows one retry, and under a dated yes for the retry's UTC day (a new day needs a
   new approval, and a new `price_date` means a new X′, section 7), in **the same checkout**: item 5 again (room ≥ $15
   for the new reservation), then step 5 with `--resolve-pre-reservation S` added. The runner keeps the old marker as
   `ABANDONED-correction-relay-001-<stamp>.json` (`resolved_marker_sha256` S; `state` `abandoned-before-reservation`,
   or `abandoned-torn-marker` with the raw bytes in `torn_marker_base64`), writes a new MARKER and reserves $15 again.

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

### 4e. Which section applies to each ending (rule 16)

Every way a start can end, with the section that says what happens next. "Run" is DL-0092's: the ledger confirmed the $15.

| Ending | A run? | Section | What it meets |
|---|---|---|---|
| a 4a refusal (before MARKER) | no | 4a, then step 5 again the same day, or section 7 | nothing; the DL-0087 window keeps running (section 8) |
| ledger refused, wrote nothing (path 1) | no | 4b path 1, then step 5 again the same day, or section 7 | nothing (as above) |
| ledger ambiguous, or a death before its answer (path 2), and the curator's ledger read finds no $15 for the attempt | no | 4b, the resolve procedure | nothing (as above); no later day can start until the act |
| path 2, and the ledger read finds a $15 for the attempt (no temp file holding `started`) | **yes** (DL-0100: B-R25-1 option (i)) | 4b step 2, then 5 | milestone 3 met as fail (B1, DL-0095), never resolved; no retry |
| the ledger confirmed (exit 0), then a death before the marker's rewrite (MARKER `pre-reservation`, a temp file holding `started`) | **yes** (DL-0095) | 4b step 1, then 5 | milestone 3 met as fail (B1); MARKER never resolved |
| torn marker | no, if the curator's act finds no reservation for the attempt | 4b, the resolve procedure | nothing (as above) |
| torn marker, and a reservation for the attempt is on the ledger, or `run-001/` exists | yes | section 5 | milestone 3 met as fail (B1) |
| the losing one of two starts at once | the loser is not; the winner is followed on its own | 4b | as the winning start's ending |
| every relay ran to its end, `RELAY RUN:` with `ends {"completed":24}` | yes | 6 | milestone 3 met as pass |
| the run ended by itself (`RELAY RUN:`, `run stop none`) but one or more relays halted (h2, delivery, OVER_H, no answer line) or were refused | yes | 6 | milestone 3 met either way; the label (pass or fail) has two readings (N-R24-4). Each such relay is not counted, so the verdict is INCONCLUSIVE (C10) whichever label |
| h3 or h1 stop | yes | 4d, then 6 | milestone 3 met as fail (halted under its own rule, every record saved) |
| death, Ctrl-C, crash, any other `error:` after the ledger lines, **even before the first paid call** | yes | 5 | milestone 3 met as fail (B1) |
| the key-in-outputs error (4d): every relay ran, the journal holds every record, one or more lines withheld | yes | 4d, then 5's steps | milestone 3 met; the label has two readings, because B1 names a process that ends **before** its last relay and this one ends after it (N-R24-5). The withheld relay is not counted, so the verdict is INCONCLUSIVE (C10) either way |
| `already been started` on a later try | (an earlier run) | 4b row 1, then 5 or 6 for that run | as that run's ending |
| no run by 23 Dec 23:59 UTC | no | 8 | the curator's (A) or (B) within 72 hours; no act = (B) |
| (A) recorded, and no run by the end of that one extended window | no | 8 | Problem 6 closes "not answered within its registered bound" (DL-0095); no further extension |

## 5. A process that dies mid-run

Ctrl-C, a closed terminal, a dropped session, a crash, a sleep that kills the process, a machine that loses power, or
any `error:` printed after the ledger's lines.

**What is true then (P6-RD-1, at ed05719, ea5c422, 8bdce97 and 61db8b3):** MARKER says `started`: under DL-0092 the run has
started (a death before the ledger's answer leaves it `pre-reservation`, or torn: that is section 4b, unless the curator's act
finds a reservation for the attempt, which makes it a started run that this section covers; Buffy 12A row 4). `run-001/journal/records.jsonl` holds one line per relay that finished
before the death, and `journal/runlog.jsonl` every RUNLOG line written before it, each appended and fsync'd as it
happened. A process killed on its 11th call left 5 relay records (R01–R05, completed) and 21 RUNLOG lines, 10 of them
calls; no `records.json`, `runlog.jsonl` or `summary.json`. What is **not** on disk: the record of the relay in progress
(its calls and start event are in the runlog, its record is not), and a call that was in flight at the death (charged
by the provider, no line; N-R22-3). The ledger holds the $15 reservation. A death after the reservation and before the first call
leaves no `run-001/`, or one whose journal files are empty: no relay, no call. **That is still a started run that
ended (DL-0092), and this section applies to it as to any other death** (revision 3's B-R23-1, now closed). **The same
holds when the death came before the marker's rewrite** (MARKER `pre-reservation`, a temp file holding `started`
beside it, or a $15 entry for the attempt that the curator's act reads as confirmed): under DL-0095 milestone 3 is met as
fail and MARKER is **never resolved**: it stays as it is, the temp file beside it, and both are pushed with the rest.
P6-RD-9 shows this state on disk: no `run-001/` at all.

**The one next step: stop, keep everything, tell the curator.** Do not type `run` again: it is refused by MARKER and
by `--out` (P6-RD-3), and a second run is not allowed by the registration anyway. Do not delete or edit anything in
`run-001/` or MARKER. Note the start time, the time it died, the last lines the terminal printed, and `ls -la` of the
output folder, and `sha256sum` of MARKER. Then push MARKER, any `REFUSED-…` / `ABANDONED-…` / `STARTED-…json.tmp-…` files,
`run-001/` (journal only, if it exists) and the approval file to a new branch from X as a draft pull request (as in section 6, step 3), and give
the curator these figures from the journal:

    node -e 'const fs=require("fs"),d="research/open-work/correction-relay/live/run-001/journal/";
      const r=fs.readFileSync(d+"records.jsonl","utf8").split("\n").filter(Boolean).map(JSON.parse);
      const l=fs.readFileSync(d+"runlog.jsonl","utf8").split("\n").filter(Boolean).map(JSON.parse);
      const c=l.filter(x=>x.kind==="call"), e=l.filter(x=>x.event==="relay_end");
      console.log({relays_saved:r.length, ends:r.map(x=>x.relay_id+" "+(x.end??x.kind)).join(", "),
        calls_logged:c.length, spend_logged_usd:c.reduce((a,x)=>a+(x.cost_usd||0),0).toFixed(4),
        withheld:[...r,...l].filter(x=>x.kind==="withheld").length, last_relay_end:e.at(-1)?.relay_id??null})'

**What follows (DL-0092, B1, adopted 12 Dec):** _"A run whose process ends before its last relay ends there: relays
with a saved record stand, the rest are not counted, and milestone 3 is met as fail."_ So the curator records the
milestone-3 act of section 6, step 4, as fail, naming the saved relays (zero if it died before its first relay). No
restart. If the journal command above fails because `run-001/journal/` does not exist (a death before the folder was
made), the figures are all zero; say so in the act.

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
3. **Push** the output folder (with `journal/`), **MARKER**, every `REFUSED-correction-relay-001-…`,
   `ABANDONED-correction-relay-001-…` and `STARTED-correction-relay-001.json.tmp-…` file beside it, the approval file(s) and the terminal copy to a new branch from X,
   as a draft pull request (round rule 17), with the sha256 of `records.json`, `runlog.jsonl`, `summary.json`, MARKER
   and each `REFUSED-…` / `ABANDONED-…` file in its description. MARKER's sha256 must equal the one recorded at step 5
   (Buffy N1); if it does not, stop and tell the curator. MARKER stays committed from then on: it is the record that this study started, and
   any later checkout that holds it refuses another start. Check the file list before committing. Never commit `$KEYS`,
   `<PRIVATE>` or anything from it. If the push fails, stop and tell the curator.
4. **The milestone-3 act** _(curator)_: a dated decision-log entry naming the commit that holds the outputs, the
   records' and RUNLOG's sha256, MARKER's sha256 (and each `REFUSED-…` / `ABANDONED-…` file's), the spend, the
   calls, `ends` and `run stop`, and which registered ending it was:
   every relay run (pass), or halted under h1 or h3 with every record saved (fail), or a process that ended before
   its last relay (fail, DL-0092 B1). A run with relays halted inside it (h2 and the rest of 4c) is met either way;
   its label is the curator's (N-R24-4). Each meets milestone 3 (registration §G with DL-0092). The ledger still holds the full $15 reservation whatever was spent (N3); the act states the real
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
refused and wrote nothing) is the same: the `REFUSED-…` files stay, and a later day may start. **A 4b path 2 or torn stop is
different:** MARKER is `pre-reservation` or torn, so no later day can start until the curator's act and
`--resolve-pre-reservation` (section 4b, the resolve procedure), and only if the act allows a retry: an act that reads
the attempt as a started run (DL-0095) sends it to section 5 instead, and milestone 3 is answered. The DL-0087 clock
keeps running while it waits.

## 8. The 23 Dec cutoff (DL-0087)

If the run has not started by **23 Dec 2026 23:59 UTC**, milestone 3 stays unmet, and within 72 hours (by 26 Dec 23:59
UTC) the curator records one of: (A) one new start window of at most 14 days under the same registration, or (B) close
Problem 6 as "not answered within its registered bound". No act within the 72 hours means (B). The window bounds the
start: a run started on 23 Dec under that day's yes may end after 23:59 UTC (DL-0092 B5, section 1). A run that started
(the ledger confirmed its $15, DL-0092) and then died has answered milestone 3 as fail (section 5); the cutoff act is
then not needed. DL-0087 supplies the date that registration §G leaves open ("Date: not set by DL-0082";
Kimi N2, section 11).

**After (A): DL-0095 (adopted 12 Dec).** _"If no run starts by the end of DL-0087's single extended window, Problem 6
closes as not answered within its registered bound. No further extension."_ So (A) can be recorded once; its window
(at most 14 days, each run day with its own dated yes, the same registration and a new X′ for each new `price_date`) is
the last one. A start inside it follows this page unchanged. A 4b path-2 stop still waiting for its act when the window
ends has not started a run unless the act finds that it did (section 4b); otherwise the problem closes. **N-R25-3 is
decided (DL-0100):** _"DL-0095's closure event is "23 Dec 2026 23:59 UTC passes with no run started"; the curator
records the closure within 72 hours; no act within the 72 hours is that closure."_

## 9. Run-path files at #255 (61db8b3), sha256, and the fault cases

Item 7 checks these at X. They are the runner's `CODE_FILES` (summary.json records them) plus the files the run mode,
the ledger step and the scorer load. From 8bdce97 only one file changed: `scripts/correction-relay-live.mjs` (the diff
8bdce97..61db8b3 touches that file and its test file, nothing else on this list; the hash below equals the one round 25
names). Every other line was recomputed at 61db8b3 and equals revision 4's. If #255 changes again before X, these lines
change with it.

| File | sha256 |
|---|---|
| scripts/correction-relay-live.mjs | b02127e8403ce1b668bf82010bcfea1c0786a60a85793bc1b2212e4c3525f810 |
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

**Tests at 61db8b3** (2-core Linux, Node 22.23.5, after `npm ci`, 2026-12-12): `node --test
scripts/test-correction-relay-runner.mjs` three times, `# tests 35 # pass 35 # fail 0` each time; `node --test
--test-name-pattern 'P6-RUN-33' scripts/test-correction-relay-runner.mjs` 20 times, 20 passed (at 8bdce97 it failed 17
in 20, N-R24-1); `scripts/test-live-caller.mjs` `# tests 31 # pass 29 # fail 0 # skipped 2`; plan as in step 2 (exit 0,
sheet 66d31643…d796, $0.2425, $11.76); dry run `48 calls, $0.3122 … ends {"completed":24}; run stop none … SURVIVED`, the
two RUNLOG copies byte-equal. 61db8b3's test file run against 8bdce97's runner fails P6-RUN-35 (`# pass 0 # fail 1`).

**Fault cases** (`live/run-day-faults.mjs`, $0: fake network, TEST-ONLY set, stub reservation, markers in a temporary
folder). Revision 5 of the script makes RD-3 also print whether the "already been started" refusal names the marker's
sha256, and adds RD-9 (B-R24-1's state made real: the ledger stub confirms, then the child is SIGKILLed inside the
marker's rename, after its temp file is written). To run it against a head, copy it into that checkout at this path
and run `node research/open-work/correction-relay/live/run-day-faults.mjs` from the top folder. Both columns were
printed on 2026-12-12 by the same script file (sha256 in the filing); each run exits 0.

| Case | Inputs | At #255 (8bdce97) | At #255 (61db8b3) |
|---|---|---|---|
| P6-RD-1 | dry run, process SIGKILLs itself on call 11 | fixed: 5 relay records, 21 RUNLOG lines (10 calls) in journal/ | fixed (same) |
| P6-RD-2 | approval 2026-12-16T09:00Z, start 2026-12-20T09:00Z, X time 2026-12-15T20:00Z | fixed: refused; also 23:30Z 15 Dec → 00:30Z 16 Dec refused | fixed (same) |
| P6-RD-3 | two live-path starts, same marker path, stub reserve | fixed: second refused, one $15 reservation, 48 calls; the refusal names the marker's sha256: **false** | fixed (same); the refusal names the marker's sha256: **true** |
| P6-RD-4 | dry run, call 48 replies "C01: Gate 1\nTEST-ONLY-OPENAI_API_KEY" | fixed in part: journal kept (24 records, 96 RUNLOG lines, 2 withheld); key not in journal; end-of-run files not written | fixed in part (same counts) |
| P6-RD-5 | live-path start whose reserve throws `ledgerRefusal(1)`, then a retry with a working reserve, same marker | fixed: `REFUSED-…` kept; retry ran; reservations [15]; marker `started` | fixed (same) |
| P6-RD-6 | live-path start with env `{}` (no OMNARAI_LAB_LIVE) | fixed: SPEND_REFUSED before the marker; no marker | fixed (same) |
| P6-RD-7 | four ambiguous failures at the reservation, (a)-(d) as in revision 4, each with a plain retry and a retry naming 64 zeros; (a) then resolved by its own sha256 | fixed, and the first error of (a), (b), (c) ends `… --resolve-pre-reservation <its sha256>` | fixed (same) |
| P6-RD-8 | a torn MARKER (a) 37 bytes, (b) empty; (c) a started marker overwritten by hand into its own folder; (d) a stray temp file and no marker | fixed (as in revision 4) | fixed (same) |
| P6-RD-9 (new) | a child start: the stub reserve appends `15` to a ledger file (the ledger confirmed) and replaces `fs.renameSync` so the rename onto MARKER SIGKILLs the process (temp file written and fsync'd, rename not made). Then a plain start, then a start with `--resolve-pre-reservation <MARKER's sha256>` | **as found (the page is the guard)**: child SIGKILL; ledger 1 line; MARKER `pre-reservation`; one temp file, `"state": "started"`; `--out` not created. Plain start refused naming the sha256, with the message "an earlier start of this study stopped before its reservation was confirmed"; the resolve **runs** (48 calls, a new $15: $30 held) | as found (same) |

RD-8c uses `runLive`'s own check (a non-empty `--out`); run mode's check is stricter (`--out` exists at all) and comes
earlier (section 4a). RD-8 does not cover a torn marker whose `run-001/` does not exist but whose reservation is on the
ledger: that is the curator's check (d) in the resolve procedure (N-R24-2). RD-9 is the state DL-0095 names; the
runner does not read temp files, so its line stays `as found` until a builder adds option (iii) of B-R24-1 (N-R25-1).

## 10. What the runner does not guard, and this page does

Round-21 findings (OMN-FP-1797031008814-98334c52), now:

| Id | Level | Status at #255 (61db8b3) |
|---|---|---|
| B1 | BLOCKING | **Closed.** Code fixed (journal, P6-RD-1, P6-RUN-17); wording adopted by DL-0092 (section 5). |
| B2 | BLOCKING | **Fixed in this checkout** (marker and `--out`, P6-RD-3, P6-RUN-18); a refused, ambiguous or torn start no longer strands the study without a way out (P6-RD-5, -7, -8). Other checkouts: item 9, manual. |
| B3 | BLOCKING | **Fixed** (`checkRunDay`, P6-RD-2, P6-RUN-19). |
| B5 | BLOCKING (wording) | **Closed.** Adopted by DL-0092 (section 1). |
| B6 | BLOCKING | **Fixed** (refused when set, dropped from the ledger spawn; P6-RUN-20). |
| N1 | NOTE | Partly answered: the journal can be watched read-only (section 3, step 5). Still no progress output. |
| N3 | NOTE | Unchanged: the ledger keeps the flat $15 for 30 days whatever the run spends. |
| N4 | NOTE | **Closed** by DL-0092's STARTED sentence. |
| N5 | NOTE | Unchanged: the price re-check is manual (item 6). |
| N6 | NOTE | **Fixed** (dirty tree and HEAD refused). The file-hash check of section 9 stays manual. |

Round-22 and round-23 findings (OMN-FP-1797037407720-81eefb38; OMN-FP-1797055752205-ed60013e), now:

| Id | Level | Status at #255 (61db8b3) |
|---|---|---|
| B-R22-1 | BLOCKING | **Code fixed** (#250, accepted by Kimi in round 23). |
| B-R23-1 | BLOCKING | **Closed** by DL-0092 (option i): a death after the ledger's confirmation is a started run; section 5 and B1 apply. |
| N-R22-1 | NOTE | Unchanged (P6-RD-4). |
| N-R22-2, N-R23-3 | NOTE | Unchanged in code (Buffy A3/A4 at 61db8b3 as before); item 9 is the guard. |
| N-R22-3, N-R22-4 | NOTE | Unchanged. |
| N-R23-1 | NOTE | **Closed** by DL-0100: a retry runs only after an act that finds no $15 for the attempt; a $15 for the attempt is a started run (section 5), never resolved. Item 5 checks room for the retry's own $15. (Buffy 12A row 2, round 26.) |
| N-R23-2 | NOTE | Unchanged: the runner cannot see the curator's act. It now matters for torn markers too (N-R24-2). |
| Buffy A9, A5c, A2 (round 23) | evidence | **Code fixed** by #255: P6-RD-8 (A9), P6-RD-7's first-message check (A5c), the concurrent-start row of 4b (A2, P6-RUN-33). |

Round-24 findings (OMN-FP-1797058924681-01951261, OMN-FP-1797058958704-9a79252e; Kimi's REJECT of 8bdce97), now:

| Id | Level | Status at #255 (61db8b3) |
|---|---|---|
| B-R24-1 | BLOCKING (wording) | **Closed** by DL-0095, option (ii): a temp file holding `started` beside a `pre-reservation` marker is a started run, milestone 3 met as fail, never resolved (definitions, 4b step 1, 4e, section 5). Option (iii), the code guard, was not chosen: P6-RD-9 shows the runner still frees that marker (N-R25-1). DL-0095's second clause opens B-R25-1. |
| N-R24-1 | NOTE | **Fixed** at 61db8b3: the "already been started" refusal names `sha256 <prior.sha256>` (option (a)); P6-RUN-35 fails at 8bdce97 and passes at 61db8b3; P6-RUN-33 20/20 here (section 9). Kimi's REJECT had this one cause. |
| N-R24-2 | NOTE | Unchanged; the ledger read of 4b step 2 is now spelled out (N-R25-2). |
| N-R24-3 | NOTE | Unchanged. |
| N-R24-4, N-R24-5 | NOTE (wording, the curator's) | Unchanged: no act yet; either label meets milestone 3 and the verdict is INCONCLUSIVE either way. |

The round-24 text of B-R24-1 and N-R24-1 is in revision 4 (5c0bc1b) and on the record; N-R24-2..5 stay below as written.

- **N-R24-2 NOTE. A torn marker does not say whether it held a reservation.** The runner frees a torn marker by its
  sha256 alone. A torn first write cannot follow a reservation (the reservation comes after it), so a torn marker with
  a reservation for the same attempt on the ledger means someone damaged a `pre-reservation` or `started` marker by
  hand. If `run-001/` exists, run mode refuses the retry before reading the marker (P6-RD-8c). If it does not (a death
  after the ledger confirmed and before the journal folder was made, then a hand edit), only the curator's ledger read
  stops a second run. Page: the resolve procedure's checks (c) and (d). Builder option, not needed for the run: the
  ledger step could write the study's reservation id into a file beside MARKER, so a torn marker could be checked
  against it.
- **N-R24-3 NOTE. Stray temp files.** A crash between the first write's temp file and its link leaves
  `STARTED-correction-relay-001.json.tmp-<pid>-<random>` holding `pre-reservation` (no marker, no reservation). It
  blocks nothing (P6-RD-8d). The page keeps it and pushes it with the outputs (item 13 and section 6) so the record shows
  the crashed attempt. (A temp file holding `started` is B-R24-1, now a started run under DL-0095.)
- **N-R24-4 NOTE (wording, the curator's). A run that ends by itself with relays halted inside it.** §G: "Met when the
  run ends as registered: every assigned relay run (pass), or halted under its own registered halt rule with every
  record saved (fail)." A run whose 24 relays all ran but one ended h2-halted (or by delivery, OVER_H, no answer line,
  refused) can be read as "every assigned relay run" (pass) or as "halted under its own registered halt rule" (fail).
  Revision 3 listed h2 with the fails; this revision lists only h1 and h3 and leaves the label to the curator. Either
  label meets milestone 3, and C10 makes the verdict INCONCLUSIVE either way, so nothing waits on it. Options: (i) "pass
  means every relay completed; any relay halted, refused or not counted makes it fail"; (ii) "pass means the run itself
  reached its last relay without h1 or h3; the relays' own ends are what M4 scores".

- **N-R24-5 NOTE (wording, the curator's). The key-in-outputs ending.** The runner throws after its last call when a
  key string is in a reply (P6-RD-4): every relay ran, the journal keeps every record with the key-bearing lines
  withheld, and the end-of-run files are not written. B1 covers a process that "ends before its last relay"; this one
  ends after it. Either label meets milestone 3, and the withheld relay is not counted (INCONCLUSIVE). Option: one act
  saying "a run that ends with the key-in-outputs error is scored from its journal as it stands, and milestone 3 is met
  as fail".

New in round 25 (one BLOCKING, three NOTE):

- **B-R25-1 BLOCKING (rule 16: an ending two careful people read differently; it can change whether milestone 3 is met
  as fail or a second $15 run is started; wording only).** DL-0095 counts "a confirmed reservation on the ledger for that
  attempt" as a started run. The ledger cannot show confirmation: an entry is `{at, kind: "study", usd: 15}` under
  `budget/spend/<day>/<stamp>__<rand>__15000000.json` (`recordSpend`, `api/_budget.js` lines 258-276 at 61db8b3), the
  same bytes whether the ledger step then exited 0, exited 3 (`put` threw after the write landed; `budget-preflight.mjs`
  line 77: "not confirmed written (it may or may not have landed)"), was killed by a signal, or the runner died during
  it. So after any 4b path-2 stop whose write landed, the curator's ledger read finds "a reservation on the ledger for
  that attempt". Reader A: that is DL-0095's confirmed reservation; the run has started, milestone 3 is met as fail with
  no relay, never resolved. Reader B: "confirmed" is DL-0092's word for the ledger step's exit 0 (and the ledger step's
  own word for it); exit 3 says "not confirmed", so this is path 2, one retry, $30 held (revision 4's N-R23-1). Reader B
  cannot be applied to a death after exit 0 that left no temp file (it reads the same on the ledger), which is the case
  DL-0095's second clause exists for. Options (the curator's; none chosen here): (i) _text:_ "any $15 study entry on the
  ledger written between the attempt's marker time and its end counts as a confirmed reservation for that attempt,
  whatever the ledger step printed"; (ii) _text:_ "confirmed means the ledger step exited 0; an entry after exit 3, a
  signal or a death with no temp file is recorded in the act and allows one retry"; (iii) _code:_ the runner writes
  the ledger step's exit status to a file beside MARKER before the rewrite (so the act can tell exit 0 from the rest),
  with its own review. Until one is recorded, 4b step 2 makes the act name its reading before any resolve.
- **N-R25-1 NOTE (P6-RD-9, for a builder; the page guards it).** In DL-0095's state (MARKER `pre-reservation`, a temp
  file holding `started`, the ledger confirmed), the runner at 61db8b3 (i) refuses a plain start with "an earlier start
  of this study stopped before its reservation was confirmed. Money may or may not be held", which is false here, and
  (ii) accepts `--resolve-pre-reservation <MARKER's sha256>` and starts a second $15 run. DL-0095 chose the text option,
  so nothing in code must change before the run; the resolve procedure's step 1 and the curator's act are the guard.
  Builder option (B-R24-1's (iii)): refuse the resolve, and say "the ledger confirmed: a run started" in the refusal,
  when a temp file beside MARKER holds `started`. RD-9 then prints `fixed`.
- **N-R25-2 NOTE. The ledger read the act needs was not on the page.** `GET /api/info?_view=budget` returns totals
  (`spent`, `remaining`), not entries, so it cannot show whether a $15 reservation for one attempt landed. 4b step 2 now
  gives a read-only listing of the day's $15 entries, through `api/_blob.js` (the ledger's prefix `budget/` is in the
  private store, `api/_storage-classes.js` line 30; a plain `@vercel/blob` list with the public token would print
  nothing and look like "no reservation"). An entry names no study, so "for that attempt" rests on time and
  amount; another $15 study reserved in the same minutes would be indistinguishable (none is planned: Freshness reserves
  $30, the hand-over ~$3.50, the relay audit at most $25).
- **N-R25-3 NOTE (wording, the curator's; rule 16).** DL-0095's closure ("Problem 6 closes as not answered within its
  registered bound") names no event that records it and no date for that act, where DL-0087's (B) has "within 72 hours".
  Two careful people could differ on whether the problem is closed at the window's end or at the curator's act. Nothing
  is spent either way. Options: (i) "closes at the window's end; the curator records it within 72 hours"; (ii) "the
  curator's act closes it, within 72 hours of the window's end; no act is the same closure".

## 11. The registration read with later decisions (Kimi N1, N2)

- **C2's known gaps are historical.** At registration (85c0fd8) C2 said: (G1) gpt-6.1-sol at `low` needs a dated caller
  entry; (G2) the caller refuses a second turn to Gemini; (G3) "no runner for this study exists yet". Now: G1 and G2 are
  built in #242 (9d79572); G3 is the runner of #242 (85ac174, accepted by Vibe in round 20) plus #247's run-day guards
  (ed05719, REJECTED by Kimi in round 22), #250's marker states (ea5c422, ACCEPTED by Kimi in round 23) and #255's torn
  marker (8bdce97 REJECTED by Kimi in round 24 for P6-RUN-33; 61db8b3, Kimi's re-check in round 25). C2 still governs: "if one does not close, no first call is made". On
  the run day, "closed" means the code at X contains #242, #247, #250 and #255 and their outside reviews on the record
  accept them (section 2, item 2).
- **§G's date comes from DL-0087.** §G ends "Date: not set by DL-0082". DL-0087 (11 Dec) sets it: planned 16 Dec, start
  window to 23 Dec 23:59 UTC, the curator's (A)/(B) act within 72 hours if no start (section 8). Neither text is edited;
  they are read together.
- **DL-0092 adds three sentences** (B5, B1, STARTED), quoted in sections 1, 5 and the definitions at the top. They are
  read with §G, not edited into it.
- **DL-0095 adds two** (the started-before-the-rewrite sentence and the single-extension closure), quoted in the
  definitions and section 8. Problem 6's record carries DL-0087, DL-0092 and DL-0095 as dated clarifications to
  revision 1 ("no value changes"); this page reads them the same way. DL-0095 also moves the merge yes to Kimi's ACCEPT
  of 61db8b3 (section 2, item 2).

## 11a. Crediting milestone 3 (revision 7; Claude Code, 12 Dec, relay #13; PR #269; N1-N3 added in revision 9)

Milestone 3 is `answered_by_run` by verifier `correction-relay-001`: it is met only when a receipt from that REGISTERED
verifier sits on a bound claim. Until PR #269 the verifier could not be registered, so no ending of this run could be
credited. Steps (every write is a curator act; dry run first, then `--yes`):

1. **Before the run day:** `node scripts/open-work-curator.mjs register-verifier correction-relay-001 --env-file <keys>`
   (after #269's outside review), then `--yes`. The run's own claim is filed and bound (DL-0101):
   **OMN-WE-1797083219815-2edecb79** (footprint OMN-FP-1797083195119-e8e90502, content sha256 b477be3a…d110). Use
   this claim id in steps 2-4. Never put the run's receipt on another claim: a fail
   receipt refutes the claim it sits on.
2. **After a run that wrote summary.json** (completed, or stopped by h1/h3):
   `node scripts/open-work-curator.mjs p6-receipt OMN-WORK-1796741280284-96c523a1 <run claim OMN-WE-…> <--out dir> --assignment <405d74e checkout>/research/open-work/correction-relay/registration-r21/assignment.json --env-file <keys>`
   writes `<--out dir>/work-receipt.json`: **pass** if every assigned relay ran, **fail** if the run halted under h1 or
   h3 with every record saved, **error** otherwise (error does not answer milestone 3). It refuses a dry run, a
   TEST-ONLY approval, a dirty tree, another run sheet or runner, and records or a run log whose sha256 differs.
   Since #269 at 048d9d4 (Kimi KB-1, KB-2, round 26) it also recomputes which relays ran from records.json against the
   registered assignment.json (sha256 a84c305b…; distinct relay ids, assigned families, position order) and refuses
   any file with a duplicate JSON key. Run it from main after #269 merges **and after #282 merges** (Buffy, round 29
   12B NOTE c: the N2 guard below, which refuses a journal carrying the fake network's reply ids, is in #282 at b67b3c6
   and not on main 4b40074; if #282 has not merged, do not run step 3 or step 4: the operator's checks (a)-(d) alone
   are not enough). **Always pass `--assignment` as above (N1):
   main has no `research/open-work/correction-relay/registration-r21/assignment.json`, so without it p6-receipt stops
   with ENOENT; take the file from a checkout of 405d74e, where it exists (sha256 a84c305b…, which p6-receipt checks).**
3. **After a started run that left no summary** (section 5; DL-0095, DL-0100): the curator records the act first, then
   `p6-receipt … <--out dir> --started-act <that act's OMN-WE-…>` writes a **fail** receipt citing it and the journal
   files' sha256.
   - **N2: p6-receipt checks neither input, so the operator does.** It accepts any `journal/` folder and any id shaped
     OMN-WE-…: in the 12 Dec rehearsal a dry run's journal and an act id that exists nowhere gave a fail receipt with no
     TEST-ONLY mark, which record-receipt recorded and which met milestone 3. Nothing inside `journal/` marks a run as
     live (a dry run writes the same lines); MARKER does: run mode writes
     `research/open-work/correction-relay/live/STARTED-correction-relay-001.json` with the run's folder in its `out`
     field, and `dry-run` never writes a marker. **Use `--started-act` only with the live run's own `--out` folder,
     `run-001/` from the branch pushed under section 5, and check before typing it:** (a) MARKER's `out` (or, under
     DL-0095, the `out` of the temp file holding `started` beside it) ends in
     `research/open-work/correction-relay/live/run-001`, and MARKER's sha256 is the one recorded at section 3, step 5
     (a torn MARKER has no `out`: then the folder is the `run-001/` that step 5's command named, and the curator's act
     says so); (b) never a `/tmp/p6-dry-…` folder or any other folder `dry-run` wrote; (c) the `call` lines in
     `journal/runlog.jsonl`, if any, carry the providers' own `request_id`s, not the fake network's `c1`, `i2`, …;
     (d) the `--started-act` id is the recorded curator act for this run (N3 below), copied from its record, never typed
     from memory or made up.
   - **N3: today no engine record can hold that act.** `act OMN-WORK-1796741280284-96c523a1 3` is refused
     (`milestone-has-no-curator-act`: milestone 3 is answered by a run receipt only), so a crashed run has no OMN-WE id
     to give `--started-act`. **If the run dies after the ledger confirmed its $15:** the curator records the
     milestone-3 act as fail in the decision log (a dated DL entry, section 6 step 4, with section 5's figures, naming
     the saved relays, zero if none), within 72 hours of the death (the same 72 hours as section 4b's act and section 8).
     That DL act is the answer section 4e gives ("milestone 3 met as fail (B1)"); it is never re-decided. The
     started-run receipt waits until the engine has a record that holds that act and gives it an OMN-WE id; until then
     do not run step 3 or step 4 for it, and the engine shows milestone 3 open. Do not file a stand-in event to get an
     id.
4. Then `node scripts/open-work-curator.mjs record-receipt OMN-WORK-1796741280284-96c523a1 <run claim> <--out dir>/work-receipt.json --env-file <keys>`
   (dry run, then `--yes`). Milestone 3 shows met on a pass or a fail. Milestone 4 (the score) follows.

## 12. What changed from revision 5 (52b2d37)

Revision 10 (Claude Code, 12 Dec, relay #17; wording only, no code, value, hash, date or money changes): Buffy's
round-29 12B NOTE (c) (OMN-FP-1797112612131-1c409eda) applied: section 11a step 2 says #282 (the N2 guard) must be
merged before steps 3-4 are used. NOTEs (a) (an all-withheld journal passes the guard) and (b) (an all-refused dry run
passes the guard; MARKER check (a) still refuses its folder) are recorded here as NOTEs; the operator's checks (a)-(d)
cover both.

Revision 9 (Claude Code, 12 Dec, relay #16; wording only, no code, value, hash, date or money changes): the crediting
rehearsal's NOTEs N1-N3 (CREDITING-REHEARSAL-2026-12-12.md, draft PR #278) written into section 11a: N1, step 2's
command passes `--assignment` from a 405d74e checkout; N2, `--started-act` only with the live run's own folder (checked
against MARKER's `out` and sha256) and the recorded act's id; N3, the crash ending: the DL act within 72 hours, the
started-run receipt waits for an engine record that holds the act. The title's revision label, which revision 8 left
at 7, now reads 9.

Revision 8 (Claude Code, 12 Dec, relay #14; wording only, no code or hash changes): Buffy's round-26 cold read (12A,
OMN-FP-1797084123155-3d29520d) applied with Buffy's words: row 1 BLOCKING (section 2 item 5 no longer offers a retry
after a $15 for the attempt landed), rows 2-5 (section 10's N-R23-1 row closed; 4b path 2's outcome names DL-0100;
section 5's first paragraph no longer loops back to 4b; the resolve act's date). Row 6 (a fault case P6-RD-10) is a
test, queued. Section 11a: p6-receipt's new checks (#269 048d9d4, Kimi KB-1/KB-2) and its --assignment argument.

Revision 7 (Claude Code, 12 Dec, relay #13): new section 11a, crediting milestone 3 (register the verifier, file and
bind the run's own claim, p6-receipt, record-receipt; PR #269). Nothing else changed.

Revision 6 (Claude Code, 12 Dec, relay #13; wording only, no code or hash changes): the curator's two decisions of
DL-0100 written in. B-R25-1, option (i): the definitions, 4b's path-2 paragraph, the resolve procedure's step 2 (a
reservation for the attempt with no temp file is now a started run: section 5, never resolved, no retry) and section
4e's row. N-R25-3: section 8 names the closure event (23 Dec 2026 23:59 UTC with no start) and the 72-hour act. Section
10's B-R25-1 and N-R25-3 rows are kept as filed, as the record of the question.

## 12a. What changed from revision 4 (5c0bc1b)

Header: written for #255 at 61db8b3; DL-0095 applied; revision 4 named as the checklist for 8bdce97. Definitions: the
temp file holding `started` is a started run (DL-0095, quoted); B-R25-1 named. Section 2: item 2 names Kimi's REJECT of
8bdce97 and the re-check of 61db8b3 that the merge yes (DL-0095) waits on; Buffy A3/A4 at 61db8b3. Section 3: step 1
expects 35/35 and RD-9 `as found (the page is the guard)`, N-R24-1's caveat removed; step 2 printed at 61db8b3; step 5:
the run has started at the ledger's confirmation even before the rewrite. Section 4b: the intro and the path-2 rows say
what a $15 found on the ledger means; row 1's message names the sha256; the resolve procedure's step 1 sends a temp file
holding `started` to section 5 (never resolved), step 2 gives the ledger listing and the act's three outcomes (B-R25-1),
step 3 runs only under an act that allows a retry. Section 4e: the B-R24-1 row is now a run; B-R25-1's row; DL-0095's
closure row. Section 5: the death before the rewrite. Section 7: an act may answer milestone 3 instead of allowing a
retry. Section 8: DL-0095's closure. Section 9: hashes at 61db8b3 (one changed: `scripts/correction-relay-live.mjs`
b02127e8…f810), the test counts, RD-3's sha256 check, RD-9, columns 8bdce97 and 61db8b3. Section 10: B-R24-1 closed
(DL-0095), N-R24-1 fixed; B-R25-1, N-R25-1..3. Section 11: DL-0095.

Revision 4's own change list (from revision 3, b5976cf) is in revision 4 at 5c0bc1b.
