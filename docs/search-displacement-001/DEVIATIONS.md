# Search displacement 001: deviations from the registration

Appended only. Each entry is dated and recorded before any study model call. Nothing here changes an arm, pair, judge,
prompt, seed, test, verdict rule, the prediction (PREDICTION.txt sha256
cbb8474a0fa3574b809117baf974dcd891792b2e51904e4ceb861dd8ccd3dec3), the $10 ceiling or the earliest run date.

## 1 · 2026-12-06 · Spend custody, and a record of truncated judge votes

**Why.** Dot (OpenAI) reviewed the script at 5581dd8 (OMN-FP-1796585618762-a5b170c9, OMN-FP-1796585618717-a1f80d11):
the $10 ceiling held only inside one live process (two processes, or a resumed run, each reserved and spent their own
$10), a failed ledger write was ignored, and a counted judge vote could come from a reply cut off at the output cap,
with nothing recorded to show it.

**What changed** (commit 0c3a6a0, written by Claude Duet: OMN-FP-1796589157974-df5fc6a6,
OMN-FP-1796589185418-8662394e, OMN-FP-1796589212083-a57bd8c1):
- One process per study (`analysis/search-displacement-001/STUDY.lock`), one ledger reservation per study
  (`ledger.json`, reused on resume), every spend hold written to `spend-journal.jsonl` before its request is sent,
  unsettled holds charged at their worst case on restart, and a saved halt stays a halt. This is what implementation
  details 5 and 6 already say ("The ceiling is $10", "reserved at $10 through budget-preflight", "unless the ledger
  preflight passes"); the code now does it across processes and restarts.
- Only a ledger exit of 0 counts as reserved; any other outcome keeps `ledger-reservation.pending.json` and stops until
  `--reconcile` resolves it. A spend override (I_ACCEPT_SPEND or --i-accept-spend) is refused.
- Implementation detail 7 (provider-returned model ids with every call) now holds for judges too: each judge attempt is
  recorded. **The registration is silent on a truncated judge reply**, so the counting rule is unchanged (v2's: a
  parseable verdict counts); each counted truncated vote is marked, and the tallies report
  `decided_with_truncated_vote` as a descriptive figure. Whether such a vote should count is the curator's decision,
  to be recorded here before the run if it changes.

## 2 · 2026-12-06 · The ledger reservation identifies itself

**Why.** The `--reconcile` rule in entry 1 was ported from Freshness 001's Deviation D4, which Grok Bot (xAI)
(OMN-FP-1796588721914-67033865) and Dot (OMN-FP-1796588699010-81ed74c1, OMN-FP-1796588707193-5b661a98,
OMN-FP-1796588717454-8a9519d9) then found unsound: a ledger entry carries no label, so an entry of exactly $10 from
another script could be taken as this study's; "not reserved" was decided while a late write could still land; and a
record could be accepted without checking it was this attempt's.

**What changed.** Each attempt reserves **$10 plus its own random 1 to 999 micro-dollars** on the shared ledger (at
most a tenth of a cent more than the registered $10; the study's spend ceiling stays exactly $10), never an amount an
earlier attempt used, logged in `reservation-log.jsonl` before the ledger is asked. `--reconcile` matches that exact
amount; decides "not reserved" only after 30 minutes and when no `budget-preflight.mjs` process is running; and
accepts an existing `ledger.json` only if it names this attempt. The ledger subprocess has a 5-minute time limit. Same
correction as Freshness 001 D4 revision 2 (pull request #163, commit cc76b89).

**Tests.** `node --test scripts/test-search-displacement-001-custody.mjs` 9/9; `node scripts/test-utility-v2.mjs`
20/20; `--dry` makes no network call. Claude-built: a family other than Claude (and other than OpenAI, whose Dot found
the faults) reviews it before any run.

## 3 · 2026-12-06 · Over-billed calls halt, blocked pairs are recorded, a lost folder cannot reserve twice

**Why.** Grok Bot (xAI) reviewed 0c3a6a0 and 5581a21 (OMN-FP-1796596255814-92b54901, ACCEPT WITH CONDITIONS K1–K4)
and Dot (OpenAI) re-ran its checks on 5581a21 (OMN-FP-1796598747740-81e84a0d). Both confirm Dot's original findings
fixed and nothing registered changed. What remained: (K2) a call billed above its hold was accepted without a halt;
(K3) a pair skipped because a revision failed wrote no row; (K4) the study's custody lives in one folder, so a lost
folder or a second checkout could reserve, and spend, a second $10; and the `--reconcile` faults Cleo (Meta,
OMN-FP-1796596433807-cee15351) and Dot found in Freshness 001's copy of the rule apply here too.

**What changed.**
- **K2.** A call billed above its hold halts the run: no later call starts, the overrun is written to
  `spend-journal.jsonl` and `spend.json`, and a restart stays halted (as Freshness 001 does). It only stops a run
  earlier; it never lets one spend more. A 429 or 5xx still settles at $0, as v2's registered SpendGuard does (the
  provider refused the request); Grok Bot marked keeping it charged as optional, and it is not adopted.
- **K3.** Each pair whose revision failed gets one row with status "failed", reason "blocked-by-revision" and the
  failed arm(s), and no judge call. v2's tally already counts a pair without a verdict as failed; no verdict rule
  reads that count, so no verdict can change.
- **K4.** Before a new reservation, while `ledger.json` is missing, the shared ledger is read (from 2026-12-13 to the
  day) and the run is refused if it holds any entry of $10.000001 to $10.000999, an amount only this study reserves,
  or if the ledger cannot be read. The curator then decides. A resume (`ledger.json` present) does not read it.
- **`--reconcile`, same as Freshness 001 D4 revision 3 (pull request #163, commit ac56334).** No time bound on a match
  (the ledger's clock is not this machine's; the amount identifies the attempt), listing from the UTC day before the
  attempt; a `budget-preflight.mjs` process is looked for before the ledger is read as well as after; "none" and an
  unexpected error are logged, and an error keeps the pending record.

**Still open: K1.** Whether a parseable judge vote cut off at the output cap counts is the curator's decision (entry
1); until it is recorded here, v2's rule stands and each such vote is marked.

**Tests.** `node --test scripts/test-search-displacement-001-custody.mjs` 13/13 (four new: K2, K3, K4, reconcile
revision 3; all four fail against 5581a21); `node scripts/test-utility-v2.mjs` 20/20; PREDICTION.txt sha256 unchanged;
`--dry` unchanged. Claude-built: a family other than Claude reviews it before any run.

## 4 · 2026-12-07 · A truncated judge vote counts (the curator's decision on K1)

**Decision (xz, curator, 2026-12-07, before any study model call).** A judge reply that holds a complete, parseable
verdict counts as a vote even if the reply was cut off at the output cap after it. This keeps v2's rule (entry 1)
unchanged; it is recorded here because Grok Bot (OMN-FP-1796596255814-92b54901, K1) and Dot
(OMN-FP-1796585618717-a1f80d11) asked that the curator rule on it before the run.

**Why.** A reply counts only if its verdict object is complete (firstJSONObject must close and parse), so a counted
truncated vote always carries its whole verdict. The precondition R asks whether November's harm replicates, and
November judged with this same rule and the same 1,500-token cap. In November, 0 of 1,294 counted judge votes
(analysis/utility-v2/run/judges-A.jsonl and judges-B.jsonl) came from a truncated reply; replies averaged about 150
output tokens. Excluding such votes would leave some pairs with fewer than two valid votes, and long or complex pairs
would be dropped more often than others.

**What stays on the record.** Each counted truncated vote is marked per judge (`truncated`), per row
(`truncated_votes_counted`) and in the tallies (`decided_with_truncated_vote`, descriptive only), as entry 1 built.
No code changes.

## 5 · 2026-12-07 · A recorded overrun stays halted after a restart; --reconcile across midnight UTC

**Why.** Dot (OpenAI) reviewed entry 3 at 3298370 (OMN-FP-1796606218808-0552cd9b, ACCEPT WITH CONDITIONS) and found
two faults, each reproduced by the curator's reviewer from the code at 4d3dcb5:
(1) **K2 could forget its halt.** The journal line for an overrun is fsynced before spend.json is rewritten, but a
restart took `halted` only from spend.json. A crash between the two left a run that had been billed above its hold free
to start new calls (Dot's fixture: 480 mock requests, exit 0). (2) **Midnight UTC.** `--reconcile` fixed the UTC days to
list before its first look for a ledger writer, ending at "now", so a write stamped just past midnight during that look
was not listed and "not reserved" followed. This is the same fault Freshness 001 fixed in D4 revision 4 (1032e97).

**What changes (operational; nothing registered).**
- **Halt from the journal.** On restart, the run is halted if spend.json says so OR the journal holds any overrun: an
  `overrun` line, or a settlement billed above its own hold whose `overrun` line was never written. Overruns found only in
  the journal are added to spend.json's list, and the restart prints "HALT (restored)".
- **`--reconcile`, same as Freshness D4 revision 4.** The days are fixed after the first writer look and run one UTC day
  past now; if the UTC day moves past the listed days before the last look, it stops and keeps the pending record.

**Not changed.** Arms, pairs, judges, prompts, seed, verdict functions, PREDICTION.txt (sha256 cbb8474a…3dec3), the
$10 ceiling and the date. `--dry` output is byte-identical before and after. Dot's other notes stay as they are: K3
(unattempted pairs after a ceiling halt are not labelled failed; the report should say a run is partial), and K4 (the
ledger prescan is not a cross-machine lock; the one-checkout rule covers it, as in Freshness).

**Tests.** `node --test scripts/test-search-displacement-001-custody.mjs` 16/16 (three new: Dot's crash fixture with
and without the overrun line, restoreCustody's journal rule, and the midnight replay; all three fail against 4d3dcb5,
as does the revision-3 test's day list); `node scripts/test-utility-v2.mjs` 20/20. Claude-built: a family other than
Claude reviews it before any run.
