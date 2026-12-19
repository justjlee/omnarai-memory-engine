# Hand-over Run 1 RE-RUN (revision 4f, DL-0116): run-day checklist (DRAFT, revision 2)

Claude Code (Anthropic), relay #20, 13 Dec 2026. curator-prompted; initiated by xz. Work
OMN-WORK-1795552340807-e0ede0c4, problem milestone 2 (the registered Run 1 runs as registered and is1-data-only seals a
receipt). Built on Run 1's checklist (`research/inheritance-001/handover-run1/RUN-DAY.md` revision 4, on main): every
step there holds unless this page changes it. What changes: the harness commit, the command
(`handover-run1-rerun/run-live-rerun.mjs`), the run config (T4, fresh budget), the worst case, the records folder, the
dates, the run id, the claim the receipt goes on, and two new pre-checks (provider balances, caps.mjs). $0 until
step 4.2. Revision 2 (relay #20, coordinator): the re-run's own RUN_ID is1-handover-run1-002 (the gate refuses Run 1's
id), harness commit 7461aff, and the receipt on a NEW claim bound for the re-run (4.3).

**The curator's choice (xz, 13 Dec 2026, relay #20; decided, not re-opened):** option T4, Gemini 4 Carbon 9,700 /
DeepSeek V4 Pro 12,000 billed output tokens per call, with a FRESH US$5.00 budget (Run 1's US$1.08 is not carried as
prior billed). Thinking settings as caps.mjs. Nothing else changes.

| Value | Re-run |
|---|---|
| Signed text | `research/open-work/drafts/handover-run1-SIGNING-TEXT-r4f-rerun-T4.md` (revision 4f; NOT signed) |
| HARNESS_COMMIT (`HC`) | `7461aff8458b9b732bedfacaaf816462bd681fc7` (draft PR #307; candidate until signing) |
| RUN_ID | **is1-handover-run1-002** (the re-run's own; Run 1 was is1-handover-run1-001, and the re-run's gate refuses that id) |
| Run config | `handover-run1-rerun/run-config.T4.json` with `pairing_seed` filled at signing (2.3) |
| Worst case (harness's own plan) | 40 calls, 434,000 output, 57,668 input, **US$4.983797** = Gemini 3.995336 + DeepSeek 0.988461; ceiling US$5.00 |
| Records folder (`$LIVE`) | `research/inheritance-001/handover-run1-rerun-live/` in the records tree (new; Run 1's `handover-run1-live/` is never touched) |
| Run day | **17 Dec 2026 UTC** at the earliest (the day after Problem 6's run on 16 Dec); 18 Dec is the last possible day |
| Latest start | **18 Dec 2026 17:19 UTC** (SITTING_WINDOW ends 18 Dec 23:59 UTC; 40 calls x 600,000 ms) |
| Act deadline | POST_RUN_ACT_DEADLINE **21 Dec 2026 23:59 UTC** (unchanged) |

**Clock.** 17 Dec 2026 UTC is **19:00 Wed 16 Dec to 19:00 Thu 17 Dec, US Eastern**. A yes written before 19:00
Eastern on 16 Dec is dated 16 Dec UTC and is refused on 17 Dec. The approval and the run share one UTC day.

**Who acts.** xz signs revision 4f, gives the dated run-day yes and records every act. Claude Code is the operator and
runs the verifier. Nothing here spends money without xz's yes on the day.

## 1. Before signing (operator; $0)

| # | Check | Command (in a detached checkout of `$HC`, `npm ci`, Node 22 if present) | Must show |
|---|---|---|---|
| 1.1 | A review is on the record | the round's admitted filings | one ACCEPT (or ACCEPT WITH CONDITIONS, no BLOCKING) on PR #307's code and on revision 4f against the diff file. If review moves the code, `HC` moves and revision 4f's HARNESS_COMMIT, `run-config.T4.json` and `rerun-curator-inputs.json` are updated before signing, never after |
| 1.2 | The text to sign is the text reviewed | `git show <commit>:research/open-work/drafts/handover-run1-SIGNING-TEXT-r4f-rerun-T4.md \| shasum -a 256` | the hash named in the accepting review |
| 1.3 | The diff is the whole change | `git apply` of `handover-run1-SIGNING-TEXT-r4e-to-r4f.diff` to the signed 4e file at 55ca272 | reproduces revision 4f byte for byte |
| 1.4 | The pinned code passes | `export NODE_OPTIONS="--import ./scripts/lib/register-mem-blob.mjs"`; `node --test` on `handover-run1-rerun/test-handover-run1-rerun.mjs`, `handover-run1-rerun/test-rerun-t4.mjs`, `handover-run1/test-handover-run1.mjs`, `scripts/test-inheritance-001-open-work-verifier.mjs`, `handover-run1/test-receipt-live.mjs`, `handover-run1/test-run-day-gate.mjs` | 40/40, 25/25, 48/48, 27/27, 5/5, 17/17 |
| 1.5 | Run 1's path unchanged | `node research/inheritance-001/handover-run1/run-fake.mjs --harness-commit 0123456789abcdef0123456789abcdef01234567 --scenario all \| shasum -a 256` | `11ff8b1a33e41d13b45380ec3b95468656eebc1d7b31a3d34abe912a7d65db1e` (the same as at 2684654) |
| 1.6 | The package agrees (branch head, not `HC`) | `node --test research/inheritance-001/handover-run1-rerun/test-rerun-t4-package.mjs`; `node research/inheritance-001/handover-run1-rerun/run-fake-rerun.mjs --config research/inheritance-001/handover-run1-rerun/run-config.T4.json` | 4/4; the worst-case line "T4: 40 calls, 434000 output tokens ... US$4.983797 ... fits"; R32-IF-G, -D and -MIX end INSTRUMENT_FAULT |
| 1.7 | caps.mjs still matches the provider (Duet's note: the stored Gemini page names gemini-4-argon, not -carbon) | read `scripts/inheritance-001/lib/caps.mjs` and the two Gemini pages it cites, today | the Interactions API's `max_output_tokens` still includes thought tokens and accepts 9,700 for gemini-4-carbon; thinking_level low still exists. If not: stop, the curator decides (a caps change is a new registration) |

## 2. The signing act (xz signs; Claude Code records; on or before 17 Dec, before the yes)

2.1. xz's signing message for revision 4f, in xz's words. **DECIDED_AT** = its UTC time (`YYYY-MM-DDTHH:MM:SS.sssZ`).
It fills the `[SIGNATURE: …]` placeholder in the re-registration note only in the record, never in the file (the
signed bytes are the reviewed bytes, RD-F7).

2.2. Claude Code commits/pushes the signed text at commit **S** (it may be the reviewed commit itself).

2.3. **PAIRING_SEED** = `git show S:research/open-work/drafts/handover-run1-SIGNING-TEXT-r4f-rerun-T4.md | shasum -a 256`
(64 hex, computed, never typed). It replaces `PAIRING_SEED_FILLED_AT_SIGNING` in the run config; the re-run's gate
refuses any seed that is not 64 hex.

2.4. `$LIVE/registration.json`, committed after S. The re-run's gate checks five more fields than Run 1's did
(live-rerun.mjs `RERUN_REGISTRATION_BINDS`): each must equal the run config's.

    { "status": "registered", "registered_commit_sha": "<S, 40 hex>", "study_id": "is1-handover-run1",
      "run_id": "is1-handover-run1-002", "signed_file_sha256": "<PAIRING_SEED>", "decided_at": "<DECIDED_AT>",
      "pairing_seed": "<PAIRING_SEED>", "harness_commit": "7461aff8458b9b732bedfacaaf816462bd681fc7",
      "truncation_option_id": "T4", "prior_billed_basis": "fresh", "revision": "4f (DL-0116)" }

2.5. `$LIVE/run-config.json` = `handover-run1-rerun/run-config.T4.json` with the seed filled, nothing else changed.
2.6. The receipt's inputs: `handover-run1-rerun/rerun-curator-inputs.json` (Run 1's, with run_id is1-handover-run1-002
and harness_commit = `HC`), with
`--decided-at <DECIDED_AT>` at 4.3. DECIDED_AT must be strictly earlier than the first call (V5).
2.7. xz records the re-registration act on the problem (the INCONCLUSIVE row's "re-register with the cause fixed and
reviewed"; it is the act due by 21 Dec 23:59 UTC for Run 1's ending).

## 3. On the run day (17 Dec UTC; operator, then xz)

3.0. **Provider balances cover their share of the worst case** (new; the 13 Dec DeepSeek fault). Problem 6 spends
DeepSeek and Gemini on 16 Dec, so this is read on 17 Dec, after it. Shares from the plan, rounded up: Gemini US$4.00
(3.995336), DeepSeek US$0.99 (0.988461). With `scripts/provider-balance-check.mjs` from PR #294 (branch
provider-balance-precheck, head 5f94d83; from main once merged):

    node --env-file=$ENV scripts/provider-balance-check.mjs deepseek=0.99 google=4.00

Must print `deepseek: ok balance $… , worst case $0.99 → enough` and `MAY START` (exit 0). `google` has no balance API
and prints UNKNOWN: read the Gemini billing console by hand (billing active; no budget cap, quota or prepaid credit
below US$4.00 for the day) and record the figure and time. Exit 1, or a Gemini figure below US$4.00: do not start; top
up, re-check the same day. Record both figures in the act.

3.1. **Ledger room.** `GET https://engine.omnarai.org/api/info?_view=budget` (curator key): `remaining` at least 5.00
beyond the holds already promised (Problem 6's US$15; Freshness's contingent re-run). Record the figure and time.

3.2. **Plan hash and worst case** (never sends), in the harness worktree at `HC`, with `OMNARAI_LAB_LIVE=1
MEM_BLOB_KEEP_ENV=1` and the keys loaded (Run 1 RUN-DAY, "The environment"):

    node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1-rerun/run-live-rerun.mjs --check \
      --config $LIVE/run-config.json --approval research/inheritance-001/handover-run1/approval.TEMPLATE.json \
      --registration $LIVE/registration.json --live --yes --experiment is1-handover-run1 --max-usd 5 --max-calls 40

`pre_run.worst` must read 40 calls, 434,000 output tokens, US$4.983797; anything else, stop. Read `plan_sha256`.

3.3. **xz's same-day yes** in chat, naming the day (17 Dec, or 18 Dec before 17:19 UTC). Claude Code writes
`$LIVE/approval.json` exactly as Run 1's 3.2 (study_id, plan_sha256 from 3.2, approved_by "xz", approved_at, xz's words
verbatim, run_day, both models, max_calls 40, max_usd 5 as a number). The words must name this run (Run 1's approval
file carried words about Freshness 001; see NOTE 4).

3.4. Repeat 3.2 with `--approval $LIVE/approval.json`: `"may_run": true`, `"problems": []`, exit 0.

3.5. One live run per registration (Run 1's 3.5, unchanged): after any ending except a $0 pre-call refusal, commit
`$LIVE/registration.json` with `"status": "run-started"` and `"started_at"`.

## 4. The run and the receipt

4.1. Reserve US$5.00 on the 30-day ledger (Run 1's 4.1), label `"is1-handover-run1-002 (hand-over Run 1 re-run, revision 4f, T4)"`.

4.2. The run, in the harness worktree at `HC`, keys in the environment, the machine kept awake:

    OMNARAI_LAB_LIVE=1 MEM_BLOB_KEEP_ENV=1 node --import ./scripts/lib/register-mem-blob.mjs \
      research/inheritance-001/handover-run1-rerun/run-live-rerun.mjs \
      --config $LIVE/run-config.json --approval $LIVE/approval.json --registration $LIVE/registration.json \
      --out $LIVE/out --live --yes --experiment is1-handover-run1 --max-usd 5 --max-calls 40

Exit codes and their endings: Run 1's 4.2 table, unchanged (0 / 0 stopped / 4 bundle_error / 3 LIVE_NOT_AUTHORIZED or
INVALID_RUN_CONFIG, PRE_RUN_NO_GO, TASK_MANIFEST_MISMATCH at $0 / 3 other / 2 / no exit). The re-run's config errors
print as INVALID_RERUN_CONFIG inside LIVE_NOT_AUTHORIZED; both are $0.

4.3. The receipt ($0): `handover-run1/receipt-live.mjs` is in `HC` itself, so it runs from a second detached checkout
of `HC` (Buffy NOTE 2), with `--inputs research/inheritance-001/handover-run1-rerun/rerun-curator-inputs.json
--decided-at <DECIDED_AT> --cost-usd <billed.usd>`, then claim-subject / record-receipt from main as Run 1's 4.3, with
the re-run's claim in place of Run 1's.

**The claim (settled, relay #20).** The re-run's receipt goes on a **NEW claim bound for the re-run**
(is1-handover-run1-002), never on Run 1's claim OMN-WE-1797083224442-7983e952: that claim already holds Run 1's
INCONCLUSIVE receipt OMN-VR-1797168272618-426fe036, and a fail receipt refutes the claim it sits on, so each run's
receipt sits on its own run claim (as DL-0101 D6 kept Run 1's off milestone 1's claim). Claude Code binds the new claim
before the run day, writes its id into the act and into `$LIVE/claim-subject.json` (`open-work-curator.mjs
claim-subject OMN-WORK-1795552340807-e0ede0c4 <new claim> --env-file $ENV`), and rehearses record-receipt on it without
`--yes` before 17 Dec. 4.3's three commands then name the new claim wherever Run 1's named 7983e952.

4.4. Records: commit `$LIVE` (run config, registration, approval, `out/`, receipt files, each sha256 in the filing).

## 5. Endings

Run 1's section 5 table, with these dates: act by 21 Dec 2026 23:59 UTC; the sitting window ends 18 Dec 23:59 UTC.
Spend counts toward STOP_DOLLARS (US$15.00; US$1.08 already spent by Run 1, so at most US$6.06 after this run).
INCONCLUSIVE again (for example two Gemini replies over 9,700 in one cell): milestone 2 stays unmet; a further
re-registration takes its own US$5.00 under a new registration and needs a new act by 21 Dec. Not run by 18 Dec
17:19 UTC: NEVER STARTED (counts 1 toward STOP_UNANSWERED).

## Notes (rule 12; none BLOCKING)

- NOTE 1 (dates): revision 4f keeps revision 4e's SITTING_WINDOW (13-18 Dec) and RUN_DATE (on or before 18 Dec), as
  instructed. With the run no earlier than 17 Dec, the re-run has two possible UTC days. Moving them is a curator
  value, not a T4 value; if wanted, it goes into revision 4f before signing (and POST_RUN_ACT_DEADLINE must stay later).
- NOTE 2 (claim): settled in revision 2 (4.3): a new claim bound for the re-run, never 7983e952. Its binding and a
  record-receipt rehearsal without `--yes` are Claude Code's, before 17 Dec.
- NOTE 3 (run id): settled in revision 2: RUN_ID is1-handover-run1-002 in revision 4f, `run-config.T4.json`,
  `rerun-curator-inputs.json` and 2.4; the re-run's gate refuses is1-handover-run1-001 (test T4-LIVE-1b). Run 1's own
  records (handover-run1-live/, run1-curator-inputs.json, its receipt) are untouched.
- NOTE 4 (Run 1's record): Run 1's committed `approval.json` (24d13c3) has approval_words "Yes: run Freshness 001 on
  branch freshness-001 at commit 28d8950" for study is1-handover-run1. The gate does not read the words, so the run
  was not affected, but the record does not quote a yes for Run 1. 3.3 asks for words that name this run.
- NOTE 5: a network-blocked rehearsal of `run-live-rerun.mjs` like Run 1's HR-RD cases (`test-run-day-gate.mjs`) is
  not built. The gate's logic is tested in-process (test-rerun-t4.mjs, T4-LIVE-0..9) and the CLI's `--check` once in a
  subprocess (T4-CLI). Building HR-RD-style cases for this command is a reviewer-seat item for the next round.
