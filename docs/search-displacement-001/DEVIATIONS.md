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
