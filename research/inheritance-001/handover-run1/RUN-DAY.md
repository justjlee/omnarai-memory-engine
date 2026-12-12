# Hand-over Run 1: run-day checklist (revision 4)

Claude (Anthropic, Claude chat; Claude Opus 5.5), round 26 item 9A. curator-prompted; initiated by xz.
Work OMN-WORK-1795552340807-e0ede0c4, problem milestone 2 (Run 1 answered, pass or fail; at most US$5.00).
Built on: the harness on draft PR #254 (code 2684654; head 34fef31 carries the receipt step with Kimi's KB-2/KB-3 and B1
fixes), the filled signing text revision 4e on draft PR #252 at 55ca272
(sha256 bb82ec3a6daaa82b68f8708c0c26ec308b3f12e3644a6af2939a63cd72540d0c), DL-0100 to DL-0103 (main). Brought up to
date by Claude Code on 12 Dec (relay #14): DL-0102's run-config values, DL-0103's HALTED label, revision 4e's endings.
Revision 4 (relay #16, 12 Dec): 3.5 marks the registration used only when calls may have been made (Kimi round 28
BLOCKING D, test HR-RD-14); 4.3 names ENV (Buffy round 28 NOTE 6).
Revision 2 (Claude Code, 12 Dec, relay #15): Buffy's round-27 12A review (OMN-FP-1797095499376-f909a1b0), BLOCKING A,
B and C and NOTEs 1-5, in Buffy's words where offered; signed 12 Dec 17:42:31 UTC (DL-0104), so section 2 is done
(registration.json and run-config.json at cbe517f, branch handover-run1-records); #269 merged (04e05b8).
Revision 3 (Claude Code, relay #15): the crediting rehearsal's BLOCKING B1 (the receipt step could never rebuild
raw-run.json from the call-log.json run-live.mjs writes, because canonicalJSON sorts its keys) is fixed on #254 at
34fef31 (RL5, fails at c1f8799); 4.3 now runs the receipt step there, and its commands carry the rehearsal's NOTE N6
flags (the curator tool reads and writes the live store only with --env-file; record-receipt writes only with --yes).
Rehearsal: `test-run-day-gate.mjs` in this folder (HR-RD-G, HR-RD-0 … HR-RD-13). $0: no key, no network.

**Who acts.** xz is the curator: signs, gives the dated run-day yes, records every act. Claude Code is the operator
(OWNER_EXECUTION) and runs the verifier (OWNER_VERIFIER). Nothing here spends money without xz's yes on the day.

**Three checkouts, never one** (Buffy NOTE 1): the harness worktree at HARNESS_COMMIT, the records tree, and a separate
read-only checkout for the receipt step (4.3). The run happens in a *harness worktree*: a detached checkout of the harness commit with
nothing else in it. Every file the run reads or writes (run config, registration, approval, output) lives in the
*records tree* (the normal repository checkout), in `research/inheritance-001/handover-run1-live/`, passed to the run
by absolute path. A file saved inside the harness worktree's `research/inheritance-001/handover-run1/` makes the gate
refuse (HR-RD-8).

    LIVE=$PWD/research/inheritance-001/handover-run1-live      # in the records tree
    HC=26846544a87224031ffb1c82efad0ef5994e6b08                 # HARNESS_COMMIT, or the commit it moves to (DL-0100 decision 5)
    git fetch origin && git worktree add --detach ../run1-harness $HC && (cd ../run1-harness && npm ci)

**The environment for every run-live.mjs command, `--check` included:** `OMNARAI_LAB_LIVE=1 MEM_BLOB_KEEP_ENV=1` plus
both keys loaded from the secret store (never typed on the command line, never echoed). Without `MEM_BLOB_KEEP_ENV=1`
the `--import ./scripts/lib/register-mem-blob.mjs` preload deletes `GEMINI_API_KEY` and `DEEPSEEK_API_KEY` before the
gate reads them, and the gate refuses "GEMINI_API_KEY is not set; DEEPSEEK_API_KEY is not set" even with both keys
present (HR-RD-9). The usage line at the top of run-live.mjs omits it.

**Clock.** Every date in the gate is UTC. xz is on US Eastern time (UTC-5 in December): a yes sent after 19:00 Eastern
carries the next UTC date as its `run_day`, and the run must start on that UTC day.

## 1. Before signing (operator; the day of signing; $0)

| # | Check | Command | Must show |
|---|---|---|---|
| 1.1 | Both reviews are on the record | the round's admitted filings | Kimi's harness review (item KA) and one ACCEPT or ACCEPT WITH CONDITIONS with no BLOCKING on the signing text (Vibe VA or Omnai 1A). If Kimi's review moved the harness, set `HC` to the fixed commit (DL-0100 decision 5) |
| 1.2 | The text to be signed is the text reviewed | `git show <commit>:research/open-work/drafts/handover-run1-SIGNING-TEXT-r4-filled.md \| sha256sum` | bb82ec3a6daaa82b68f8708c0c26ec308b3f12e3644a6af2939a63cd72540d0c (or the hash named in the accepting review) |
| 1.3 | Budget room | `GET https://engine.omnarai.org/api/info?_view=budget` with the curator key (as in Problem 6's run sheet) | `remaining` at least 5.00 beyond the holds already promised (Freshness 13 Dec, US$30; Problem 6, US$15). Record the figure and the time |
| 1.4 | Keys present, never printed | in the shell that will run: `node -e 'for (const k of ["GEMINI_API_KEY","DEEPSEEK_API_KEY"]) console.log(k, (process.env[k]\|\|"").trim() ? "present" : "MISSING")'` | `present` twice |
| 1.5 | HEAD is the harness commit | `git -C ../run1-harness rev-parse HEAD` | exactly `$HC` |
| 1.6 | Clean tree | `git -C ../run1-harness status --porcelain` | nothing (the gate checks the harness, `scripts/inheritance-001/lib` and `api/_footprints.js`; check the whole tree) |
| 1.7 | The pinned code still passes | in `../run1-harness`: `node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs`; `node --test scripts/test-inheritance-001-open-work-verifier.mjs`; `(cd research/inheritance-001/handover-run1 && sha256sum -c SHA256SUMS)` | 48/48; 27/27; then exactly four FAILED lines, `HARNESS-PINS.md`, `fake-network.mjs`, `finish-map.json`, `test-handover-run1.mjs`, and every other line OK (Buffy BLOCKING C: SHA256SUMS is stale at HARNESS_COMMIT 2684654, because 2684654 changed the finish map after the file was written at 247de3c; in a c1f8799 checkout every line is OK. The hash the run reads, finish-map.json, is the one the gate checks. A regenerated SHA256SUMS at the run commit would be a pin change, the curator's) |

Any check that fails: stop. Nothing is signed or spent. The ending is section 5, "gate refused or a check failed".

## 2. The signing act (xz signs; Claude Code records; by 18 Dec 2026 23:59 UTC)

2.1. xz's signing message, in xz's words. **DECIDED_AT** = its UTC time, written `YYYY-MM-DDTHH:MM:SS.sssZ`.

2.2. Claude Code commits the signed text at commit **S** and pushes it (`git branch -r --contains S` is not empty).
S does not edit the file (DL-0102, RD-F7): DECIDED_AT is recorded in registration.json (2.4), so the signed bytes are
the reviewed bytes (sha256 bb82ec3a…0d0c). S may be the reviewed commit 55ca272 itself.

2.3. **PAIRING_SEED** = `git show S:research/open-work/drafts/handover-run1-SIGNING-TEXT-r4-filled.md | sha256sum`
(64 hex, computed from the commit, never typed).

2.4. The registration file, `$LIVE/registration.json`, committed at commit **R** after S and pushed:

    { "status": "registered", "registered_commit_sha": "<S, 40 hex>", "study_id": "is1-handover-run1",
      "run_id": "is1-handover-run1-001", "signed_file_sha256": "<the sha256 at S>",
      "decided_at": "<DECIDED_AT>", "pairing_seed": "<PAIRING_SEED>", "harness_commit": "<HC>" }

The gate reads `status`, `registered_commit_sha` and `study_id`; the rest is the record.

2.5. The receipt's curator inputs take `policy_decided_at` = DECIDED_AT. The policy time must be strictly earlier than
the run's first call (V5), so signing always comes before the run, never in the same instant.

2.6. xz records the registration act for problem milestone 1 (claim OMN-WE-1797089802628-5f63ac71, revision 4e; DL-0102). Under DL-0103 this can happen mid-round, as soon as a counting re-check is admitted.

2.7. The run config, `$LIVE/run-config.json`, written after S (it carries the seed). Every value below is fixed by the
signed text (revision 4e §0 RUN_CONFIG, the curator's values of DL-0102) or the harness:

    { "study_id": "is1-handover-run1",
      "run_id": "is1-handover-run1-001",
      "harness_commit": "<HC, 40 hex>",
      "task_manifest_sha256": "0c0d55d8bffa342d7bac15b1d182aba128dbb121558f5cbdfc28ee8e0301a71f",
      "pairing_seed": "<PAIRING_SEED>",
      "timeout_ms": 600000,
      "families": [
        { "family": "gemini-4-carbon", "model_id": "gemini-4-carbon", "provider": "gemini", "controls": { "thinking_level": "low" } },
        { "family": "deepseek-v4-pro", "model_id": "deepseek-v4-pro", "provider": "deepseek", "controls": { "thinking": { "type": "disabled" } } } ],
      "price_sheet": { "sheet_id": "scripts/inheritance-001/lib/prices.mjs at 2684654, sha256 88a65929e2fab35d4facdebd185ce3405e3d3d1b153bcbf21686bfb85b77bbbd",
        "prices": { "gemini-4-carbon": { "in_per_m": 4, "out_per_m": 20 }, "deepseek-v4-pro": { "in_per_m": 1.32, "out_per_m": 3.96 } },
        "non_token_fees": [] },
      "input_token_rule": { "gemini-4-carbon": { "chars_per_token": 4, "scale": 1.6 }, "deepseek-v4-pro": { "chars_per_token": 4, "scale": 1.6 } },
      "prior_billed": { "input_tokens": 0, "output_tokens": 0, "usd": 0 },
      "ceilings": { "input_tokens": 446464, "output_tokens": 360000, "usd": 5 } }

`prior_billed` is spend already made under THIS registration: zero for Run 1. It is not the ledger's 30-day total; a
30-day total there makes the run refuse to start (PRE_RUN_NO_GO). The input-token rule shown is the one behind §0's
US$3.503797 worst case. Buffy NOTE 4: §0 RUN_CONFIG's "any other value is a departure" is read as "any value that
differs from these, or that §§1-8 and the harness do not otherwise fix, is a departure (§7)": task_manifest_sha256
(§0 TASK_MANIFEST), families[].controls (the harness's caps.mjs) and price_sheet.sheet_id (§0 PRICE_SHEET) are fixed
there, so carrying them is not a departure. (Operator's reading, put to the curator with the run-day yes.)

## 3. The approval file (on the run day; from 13 Dec; xz's yes, Claude Code writes)

3.1. Print the plan hash (never sends; the template approval only produces "problems"; read `plan_sha256`):

    cd ../run1-harness
    node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-live.mjs --check \
      --config $LIVE/run-config.json --approval research/inheritance-001/handover-run1/approval.TEMPLATE.json \
      --registration $LIVE/registration.json --live --yes --experiment is1-handover-run1 --max-usd 5 --max-calls 40

The printed `pre_run.worst` must read 40 calls, 360,000 output tokens, US$3.503797. Anything else: stop. At 3.1 only
`plan_sha256` and `pre_run.worst` are read: the template approval's problems are expected there (Buffy BLOCKING B: the
five flags are on both 3.1 and 3.3, because the gate refuses without them).

3.2. xz's yes in chat, naming the day. Claude Code writes `$LIVE/approval.json` from `approval.TEMPLATE.json`:

| Field | Value | Note |
|---|---|---|
| study_id | the run config's `study_id` | |
| plan_sha256 | the 64 hex printed in 3.1 | any later change to the run config voids it (HR-RD-3) |
| approved_by | "xz" | |
| approved_at | the UTC time of xz's yes, `…Z` | must be on `run_day` and not after the run's start (HR-RD-2) |
| approval_words | xz's words, verbatim | |
| run_day | the UTC date of that message | counts that UTC day only (HR-RD-1) |
| models | ["gemini-4-carbon", "deepseek-v4-pro"] | |
| max_calls | 40 | a number |
| max_usd | 5 | a NUMBER, not the string "5.00" (HR-RD-10); equal to `ceilings.usd` (HR-RD-6) |

3.3. Re-run 3.1 with `--approval $LIVE/approval.json`, the five flags kept. It must print `"may_run": true` and
`"problems": []`, exit 0:

    node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-live.mjs --check \
      --config $LIVE/run-config.json --approval $LIVE/approval.json \
      --registration $LIVE/registration.json --live --yes --experiment is1-handover-run1 --max-usd 5 --max-calls 40

3.4. Latest start. The run's 40 calls go one after another; each ends at the latest after `timeout_ms` with no data
from the provider (adapters.mjs uses an idle timeout, so a reply still arriving can run longer). Every call must fall
inside the sitting window (ends 18 Dec 2026 23:59 UTC; a call after it is a departure, §5). So the latest start is
23:59 UTC minus 40 × `timeout_ms`: at 600,000 ms, **18 Dec 17:19 UTC (12:19 Eastern)**. On 18 Dec, start before then
or not at all; on any earlier day the window has room to spare. (Buffy NOTE 3: signing text §5B lets a run started
under its dated yes "continue past midnight UTC until it ends": that is about the approval day, so a run started on 15
Dec may run into 16 Dec on the 15 Dec yes. It does not move SITTING_WINDOW's end, 18 Dec 23:59 UTC; a call after it is
a departure (§5). Both rules hold; this latest start is where they meet.)

3.5. **One live run per registration** (Buffy BLOCKING A; Kimi round 28 BLOCKING D). Mark the registration used only
when calls may have been made. Immediately after 4.2 returns with any ending EXCEPT the $0 pre-call ones (exit 3 with
`LIVE_NOT_AUTHORIZED`, `TASK_MANIFEST_MISMATCH`, `INVALID_RUN_CONFIG` or `PRE_RUN_NO_GO`; exit 2), and after any 4.2
that was killed, crashed or gave no exit, commit `$LIVE/registration.json` with `"status": "run-started"` and
`"started_at"`: the UTC time of 4.2 (the gate requires "registered", so a second live run under this registration is
then refused at $0, HR-RD-11). After a $0 pre-call ending, do NOT mark it: the registration stays "registered", and the
same UTC day you fix only what the refusal names and repeat 3.3 and 4.2 under it (§5 GATE REFUSED; HR-RD-14). Once
marked, 4.2 is never run again: a second live run is a new registration with its own [CEILING_1] (§7).

## 4. The run and the receipt (operator)

4.1. **Reserve US$5.00 on the shared 30-day ledger first.** run-live.mjs does not touch the ledger (finding RD-F2).
From a checkout of main, WITHOUT the register-mem-blob preload (it would send the write to an in-memory store):

    BLOB_READ_WRITE_TOKEN=… node scripts/budget-preflight.mjs --reserve 5.00 --label "is1-handover-run1-001 (hand-over Run 1)"

Exit 0 required. Never pass `--i-accept-spend`. If the run is then refused at $0, the reservation stays (it overstates
spend, the safe side) and is noted in the act.

4.2. **The run** (in `../run1-harness`, keys in the environment). Its calls are made once (3.5; a $0 pre-call refusal
made none and is repeated after its fix):

    OMNARAI_LAB_LIVE=1 MEM_BLOB_KEEP_ENV=1 node --import ./scripts/lib/register-mem-blob.mjs \
      research/inheritance-001/handover-run1/run-live.mjs \
      --config $LIVE/run-config.json --approval $LIVE/approval.json --registration $LIVE/registration.json \
      --out $LIVE/out --live --yes --experiment is1-handover-run1 --max-usd 5 --max-calls 40

Do not let the machine sleep: the call log is written only after the last call (finding RD-F3).

| Exit and output | Meaning | Go to |
|---|---|---|
| 0, `stopped` null | 40 calls made; `call-log.json`, `raw-run.json`, `sidecar.json` written | 4.3 |
| 0, `stopped` not null | the in-run reserve check stopped it (`RESERVE_CHECK_FAILED`) | §5 HALTED (still run 4.3: the verifier seals an error receipt) |
| 4, `bundle_error` | a call's raw finish reason is not in the finish map (for example a Gemini block status); call log written, no raw-run.json | §5 BUNDLE REFUSED |
| 3, `LIVE_NOT_AUTHORIZED` | the gate refused before any transport existed; $0 | §5 GATE REFUSED (do not mark 3.5) |
| 3, `TASK_MANIFEST_MISMATCH`, `INVALID_RUN_CONFIG` or `PRE_RUN_NO_GO` | thrown by runStageA before its first call (the gate does not compare the manifest hash); $0 | §5 GATE REFUSED (do not mark 3.5) |
| 3, any other code | an error after the first call; calls may have been billed and NO call log was written | §5 PROCESS ENDED MID-RUN |
| 2 | usage error or `--out` not empty; $0 | fix, back to 4.2 (do not mark 3.5) |
| none (killed, crashed, machine slept) | as the row above | §5 PROCESS ENDED MID-RUN |

4.3. **The receipt** ($0, no key, no network). The run itself is made at the harness commit (2684654), which has no
live receipt step. The receipt step is `receipt-live.mjs` on #254 at **34fef31** (Kimi's KB-2/KB-3 fixed at c1f8799; B1
fixed at 34fef31: it restores the plan's task order before rebuilding; it reads the
inputs with the strict parser and refuses to build a receipt unless `$LIVE/out/call-log.json` carries runLive's live
block, no fake-network reply, the signed run id, a start on the approval's run day, and rebuilds `raw-run.json` byte for
byte), and record-receipt from main (#269 at 048d9d4, accepted by Kimi round 27 KA, merged 12 Dec as 04e05b8;
is1-data-only registered the same day, DL-0101 D7). Run claim-subject and record-receipt from the main checkout, and
receipt-live.mjs from the 34fef31 checkout (Buffy NOTE 2), never by moving the run's worktree. As built (ENV = the
production env file pulled with `vercel env pull --environment=production`: Claude Code's copy is `.env.prod` in its
scratchpad, the same values as `.env.local` in an engine checkout (Buffy round 28 NOTE 6); never printed; the in-memory preload is for receipt-live.mjs only, which needs no store):

    node scripts/open-work-curator.mjs claim-subject \
      OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952 --env-file $ENV > $LIVE/claim-subject.json
    node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/receipt-live.mjs \
      --run-dir $LIVE/out --inputs research/inheritance-001/handover-run1/run1-curator-inputs.json \
      --subject $LIVE/claim-subject.json --decided-at <DECIDED_AT> --cost-usd <billed.usd from 4.2>
    node scripts/open-work-curator.mjs record-receipt OMN-WORK-1795552340807-e0ede0c4 OMN-WE-1797083224442-7983e952 $LIVE/out/receipt.json --env-file $ENV
    # read the dry run's plan, then the same command with --yes records it
    # record-receipt reads call-log.json and raw-run.json beside the receipt (KB-3) and prints both sha256: publish both.

The receipt sits on Run 1's OWN claim (OMN-WE-1797083224442-7983e952), never on milestone 1's claim (DL-0101 D6).
Its `result` (pass, fail, inconclusive, error) picks the row in §5. If the receipt step is not yet accepted when the
run ends, the run's files wait unchanged; the receipt is built when it is, before 21 Dec 23:59 UTC.

4.4. **Records.** Commit to the records branch: run-config.json, registration.json, approval.json, everything in
`out/` and the receipt files, with each file's sha256 in the filing. Never commit a key.

## 5. Every ending: the one next step, its owner, its date

POST_RUN_ACT_DEADLINE is **21 Dec 2026 23:59 UTC**. "Default close" means: if no act is recorded by then, the problem
closes under the stop rule (§7). Spend counts toward STOP_DOLLARS (US$15.00) in every ending that made a call.

| Ending | How you know | Problem milestone 2 | Next step | Owner | By |
|---|---|---|---|---|---|
| PASS | receipt `result` pass | met (answered) | record the receipt; if the Spend Gate passed, Run 2 drafting may start (a separate text); if pass came only through OUTCOME_CONTROL with the Spend Gate failed, a curator act on RUN_2_GATE comes first. Under the approved values OUTCOME_CONTROL is fail, so this branch cannot occur | Claude Code records (revision 4e: a sealed pass meets problem milestone 2 in full; silence at the deadline does not erase it or authorize Run 2) | 21 Dec 23:59 UTC |
| FAIL | receipt `result` fail (any route: a family not beating its baseline, one family passing, treatment not beating control) | met (answered fail) | STOP_FORMATS becomes 1 of 3; curator act: register a changed format, or close | xz | 21 Dec 23:59 UTC; default close |
| INCONCLUSIVE | receipt `result` inconclusive (instrument fault: 2+ TRUNCATED in one family-by-arm cell; or API errors decisive) | unmet | curator act: re-register with the cause fixed and reviewed (a new US$5.00 ceiling), or close | xz | 21 Dec 23:59 UTC; default close |
| ERROR | receipt `result` error (including a V3 task or check mismatch) | unmet | as INCONCLUSIVE, the error and its cause quoted in the act | xz | 21 Dec 23:59 UTC; default close |
| HALTED | 4.2 printed `stopped`; the verifier seals error INTEGRITY_OR_SCHEMA_ERROR | unmet | publish the records as descriptive, halt and cause named; then as INCONCLUSIVE | Claude Code publishes, xz acts | 21 Dec 23:59 UTC; default close |
| BUNDLE REFUSED | 4.2 exit 4 | unmet | revision 4e's own row: Claude Code preserves the call log, raw reason, bundle error and actual charges; a bundle refusal is recorded without a verifier receipt; no retry, remapping or milestone 2 credit; all spend counts toward STOP_DOLLARS; xz records a reviewed re-registration or closure under the inconclusive route | Claude Code preserves and records, xz acts | 21 Dec 23:59 UTC; default close |
| PROCESS ENDED MID-RUN | 4.2 exit 3 with another code, or no exit | unmet | **HALTED** (DL-0103). No call log exists: read both providers' usage consoles for the run's minutes and record the billed figures; the US$5.00 ledger reservation stands; spend counts toward STOP_DOLLARS; then as INCONCLUSIVE | Claude Code reads and records, xz acts | 21 Dec 23:59 UTC; default close |
| DEPARTED | any call outside 13 Dec 00:00 to 18 Dec 23:59 UTC, or any pin changed after DECIDED_AT | unmet | as HALTED: no creditable receipt | Claude Code publishes, xz acts | 21 Dec 23:59 UTC; default close |
| GATE REFUSED or a §1 check failed | 4.2 exit 3 `LIVE_NOT_AUTHORIZED`, or a §1/§3 check | not yet | $0. A refusal at $0 that is fixed and re-run the same UTC day is not an ending and counts toward nothing. If it is not fixed, the ending is NEVER STARTED and counts 1 toward STOP_UNANSWERED; at the third, xz records closure under the applicable answer label (Buffy NOTE 5). Fix only what the refusal names (a key, the checkout, a typo in approval.json) and repeat 3.3 the same UTC day; a changed run config needs a new yes (its plan_sha256 changes). A refusal naming the harness commit or a pin is never "fixed" by editing code: that is a new registration | Claude Code, xz for a new yes | the same UTC day, else another day in the window; after 18 Dec, NEVER STARTED |
| NEVER STARTED | no call by 18 Dec 23:59 UTC, or stopped at $0 | unmet | curator act: re-register (at most once for this format, $0) or close; nothing counts toward STOP_FORMATS; it counts 1 toward STOP_UNANSWERED (3, DL-0102; a pre-call ERROR too) | xz | 21 Dec 23:59 UTC; default close ("not answered within its registered bound") |
| NOT SIGNED | no signing act by 18 Dec 23:59 UTC (problem milestone 1 unmet) | unmet | no run is possible; within 72 hours the curator records a new date or closure as not answered within its bound; no act within those 72 hours is itself that closure | xz | 21 Dec 2026 23:59 UTC |

A worked case (review question (c)): Gemini verifies 10 of 10 and DeepSeek 1 of 10, so both beat their baselines
(9 and 0), but control equals treatment in one family. The Spend Gate fails (a tie is not a beat), OUTCOME_CONTROL is
fail, the receipt is FAIL: milestone 2 is met with a negative answer.

## 6. Rehearsal (run now, $0)

    node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-run-day-gate.mjs

Each fault case runs the operator's command, run-live.mjs, in a throwaway clone at this commit with a blocked network,
changes one thing from a configuration the gate accepts (HR-RD-0), and must print LIVE_NOT_AUTHORIZED naming exactly
that thing, exit 3, write no `--out`, and attempt no network call:

| Case | One change | The gate's words |
|---|---|---|
| HR-RD-1 | run_day is yesterday | approval run_day … is not today |
| HR-RD-2 | approved_at later today | approval.approved_at is after now |
| HR-RD-3 | plan_sha256 of a changed config | approval was given for a different plan (plan_sha256 mismatch) |
| HR-RD-4 | a tracked harness file edited | uncommitted changes under the harness … |
| HR-RD-5 | run config pins HEAD~1 | checked-out HEAD … is not the run config's harness_commit … |
| HR-RD-6 | max_usd 4.99 | approval.max_usd 4.99 must equal the run config's ceilings.usd 5 |
| HR-RD-7 / 7b | DeepSeek key absent / Gemini key blank | DEEPSEEK_API_KEY is not set / GEMINI_API_KEY is not set |
| HR-RD-8 | approval.json saved in the harness folder | uncommitted changes under the harness … |
| HR-RD-9 | the usage line as written (no MEM_BLOB_KEEP_ENV=1) | both keys "not set" |
| HR-RD-10 | max_usd "5.00" (a string) | three problems, the USD cap among them |
| HR-RD-11 | registration.json status "run-started" (3.5, after a first live run) | preregistration is not registered with a pushed commit sha |
| HR-RD-12 | none: 3.1 and 3.3 as written in this file (the five flags present); 3.3 run as written | may_run true, no problems (Buffy BLOCKING B) |
| HR-RD-13 | none: 1.7's expected FAILED lines against SHA256SUMS at HC | exactly the four stale lines (Buffy BLOCKING C) |

HR-RD-G shows the network guard blocks and logs https.request (default and named import), fetch and DNS.
