# Hand-over Run 1: the truncation fault, its cause, and the options for the re-registration

Round 32 item 8A, Claude Duet (Anthropic, Claude), curator-prompted; initiated by xz. Work OMN-WORK-1795552340807-e0ede0c4,
problem milestone 2. Branch `duet/handover-run1-truncation-options` from 26846544a87224031ffb1c82efad0ef5994e6b08.
Options only: none is chosen and none is a default. The curator picks one (DL-0116). $0: no key, no provider call.

Inputs, read at these commits:

| Input | Where | sha256 |
|---|---|---|
| Run 1 call log | `research/inheritance-001/handover-run1-live/out/call-log.json` at 24d13c33776c1992d016b7940bfce6353995e94f | a0d35fb51cdfa091dba091bbbed3a9130ff1f37904b0e5bd6a290846af51e33f |
| Run 1 run config | `research/inheritance-001/handover-run1-live/run-config.json` at 24d13c3 | 3245632c85499f4994d5f8cde6325002c30ef0274cb519c63b4b092420adc117 |
| Run 1 raw run | `research/inheritance-001/handover-run1-live/out/raw-run.json` at 24d13c3 | fd0d65339a8b6b859e15a01823d23b33201ffe53cf07ec41f41404655660ea0c |
| Harness, finish map, caps | `research/inheritance-001/handover-run1/`, `scripts/inheritance-001/lib/caps.mjs` at 2684654 | as committed |

## 1. Every call that finished other than normally

From `abnormal-finishes.mjs` (it reads the call log and the frozen finish map; nothing else). Gemini's thought count
is the provider's `total_thought_tokens`; DeepSeek ran with thinking disabled, so its reply has no reasoning field.

| Call | Model | Arm | Task | Finish (raw → code) | Billed output | Visible | Thinking | Visible chars | Cap |
|---|---|---|---|---|---|---|---|---|---|
| 5 | gemini-4-carbon | treatment | IS1-TASK-6f3cb55dad5a | incomplete → TRUNCATED | 6,000 | 0 | 6,000 | 0 | 6,000 |
| 6 | deepseek-v4-pro | control | IS1-TASK-6f3cb55dad5a | length → TRUNCATED | 12,000 | 12,000 | not recorded (off) | 33,131 | 12,000 |
| 32 | gemini-4-carbon | treatment | IS1-TASK-b8da78cf8a18 | incomplete → TRUNCATED | 6,000 | 0 | 6,000 | 0 | 6,000 |
| 38 | gemini-4-carbon | control | IS1-TASK-b8da78cf8a18 | incomplete → TRUNCATED | 6,000 | 0 | 6,000 | 0 | 6,000 |
| 39 | deepseek-v4-pro | treatment | IS1-TASK-b8da78cf8a18 | length → TRUNCATED | 12,000 | 12,000 | not recorded (off) | 37,928 | 12,000 |

No call breached its cap. The other 35 calls ended normally; the largest billed output among them was 4,690 for Gemini
(call 10, control, task 6f3cb55dad5a) and 2,929 for DeepSeek (call 29, control). Cells: Gemini treatment 2 (the fault),
Gemini control 1, DeepSeek control 1, DeepSeek treatment 1. All five are on two tasks, 6f3cb55dad5a and b8da78cf8a18.

## 2. The cause, from these numbers only

- Gemini: the cap was reached by thinking. All three replies billed 6,000 thought tokens and 0 visible tokens, under
  thinking_level low, and returned no text.
- DeepSeek: the cap was reached by visible text. Thinking was disabled, and both replies billed 12,000 visible tokens
  (33,131 and 37,928 characters).
- The full length these five replies would have reached is not measured: only that it is at least the cap.

## 3. What can be changed

From `caps.mjs` (read 2026-11-20) and the provider page it cites (a stored copy dated 2026-10-26, read today):

- Gemini thinking cannot be turned off on Gemini 4, and its levels are low, medium and high. Low is already the setting,
  and the page documents no thinking budget field. So a "thinking off" or "thinking budget" option cannot be built: the
  harness refuses any control that differs from `caps.mjs` (pre-registration no-go), and adding one would need a new,
  dated provider source. The page names gemini-4-argon, not gemini-4-carbon; `caps.mjs` should be re-read before any
  live run, as its header says.
- DeepSeek thinking is already disabled.
- So the one lever on file is each family's per-call cap. The options below differ only in the two caps.

The cost formula on the harness's own plan (40 calls, 57,668 estimated input tokens, Run 1's frozen prices, prior billed 0):
worst US$ = 0.153397 + 0.0004 × Gemini cap + 0.0000792 × DeepSeek cap. Under US$5.00 (DL-0116), the largest Gemini cap
is 9,741 with DeepSeek at 12,000, and 11,324 with DeepSeek at 4,000.

## 4. The options (each a row of `truncation-options.json`)

The run config gains one required key, `truncation_fix` = {option_id, producer_cap_tokens_by_model}, equal to one row
exactly. Without it, or with any other value, the harness refuses before any send. Thinking settings stay as `caps.mjs`.

| Option | Gemini cap | DeepSeek cap | Worst case, prior billed 0 | Largest per-call reserve (Gemini / DeepSeek) | Smallest output ceiling | Worst case if Run 1's billed is carried as prior |
|---|---|---|---|---|---|---|
| Run 1 (DL-0091) | 6,000 | 12,000 | US$3.503797 | $0.12706 / $0.04985 | 360,000 | — |
| T1 | 7,000 | 12,000 | US$3.903797 | $0.14706 / $0.04985 | 380,000 | US$4.984310 (fits) |
| T2 | 8,500 | 4,000 | US$3.870197 | $0.17706 / $0.01817 | 250,000 | US$4.950710 (fits) |
| T3 | 9,000 | 12,000 | US$4.703797 | $0.18706 / $0.04985 | 420,000 | US$5.784310 (does not start) |
| T4 | 9,700 | 12,000 | US$4.983797 | $0.20106 / $0.04985 | 434,000 | US$6.064310 (does not start) |
| T5 | 10,000 | 6,000 | US$4.628597 | $0.20706 / $0.02609 | 320,000 | US$5.709110 (does not start) |
| T6 | 11,000 | 4,000 | US$4.870197 | $0.22706 / $0.01817 | 300,000 | US$5.950710 (does not start) |

Per family (prior 0): T1 Gemini 2.915336 / DeepSeek 0.988461; T2 3.515336 / 0.354861; T3 3.715336 / 0.988461; T4
3.995336 / 0.988461; T5 4.115336 / 0.513261; T6 4.515336 / 0.354861. The input ceiling (446,464) is unchanged by every
option. Run 1 billed US$1.08051344, so any option keeps the $15 total across runs.

What Run 1's numbers say about each option:
- Every cap is above the largest normal reply of its family in Run 1 (Gemini 4,690, DeepSeek 2,929), so on Run 1's
  numbers no option adds a truncation, including the lower DeepSeek caps of T2, T5 and T6.
- No option is shown to remove one. The three Gemini replies needed more than 6,000 thought tokens and the two DeepSeek
  replies more than 12,000 visible tokens, and by how much is not measured. A higher Gemini cap gives those three replies
  more room; the DeepSeek caps here give its two "length" replies no more room than Run 1 did, and T2, T5 and T6 give less.
- Whether `prior_billed` carries Run 1's spend against the new ceiling is the curator's (it has no default). If it does,
  only T1 and T2 can start under US$5.00; the harness refuses the others with PRE_RUN_NO_GO and sends nothing.

What every option changes in the signed text (DL-0116 makes this a new registration in any case): the Gemini figure in
THOUGHT_CAP_GEMINI, CONTROL_CAP_CHOICE, §5A "Output caps (per family, DL-0091)" and its disclosure ("a Gemini reply longer
than 6,000 still truncates"), MAX_CALL_RESERVE and the 40-call worst case (US$3.503797), RUN_CONFIG's
ceilings.output_tokens (360,000) and its key list (it gains `truncation_fix`), and HARNESS_COMMIT. T2, T5 and T6 also
change the DeepSeek figure in each of those. No option changes the thinking settings (PRODUCERS_1, the settings
disclosure), the frozen CAL-003 request text (its 6,000-character sentence and 1,024-token reasoning allowance), the
price sheet, the input ceiling, the finish map, the fault rule or the baselines.

## 5. Code and tests

- `harness.mjs`: the cap table is a parameter (`capTable`) of `validateRunConfig`, `preRunCheck` and `runStageA`.
  Run 1's path passes none and runs on DL-0091's table exactly as before (its fake run is byte-identical before and after).
- `handover-run1-rerun/rerun.mjs`: `validateRerunConfig`, `preRunCheckRerun`, `runStageARerun`, `worstCaseByOption`.
- `handover-run1-rerun/fake-rerun.mjs`: a fake network that checks every request carries the chosen option's cap, with
  Run 1's two truncation shapes (Gemini all-thought "incomplete", DeepSeek visible "length").
- `abnormal-finishes.mjs` (section 1) and `run-options.mjs` (section 4) reproduce the tables from the files above.

Fault cases (rule 14), in `fake-rerun.mjs`: R32-IF-G (two Gemini treatment replies all-thought "incomplete"), R32-IF-D
(two DeepSeek control replies "length" at the cap), R32-IF-MIX (one of each shape in the Gemini control cell),
R32-ONE-PER-CELL (one truncation in each of three cells, as Run 1's other three), R32-CLEAN; R32-BAD-1 to -9 and R32-DUP
for refused configs.

Commands (Node 22, repo root):

```
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1-rerun/test-handover-run1-rerun.mjs   # 40/40
node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs                # 48/48
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-inheritance-001-open-work-verifier.mjs                         # 27/27
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-fake.mjs --harness-commit 0123456789abcdef0123456789abcdef01234567 --scenario all   # identical output before and after
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1-rerun/abnormal-finishes.mjs --call-log <call-log.json at 24d13c3>
node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1-rerun/run-options.mjs --run-config <run-config.json at 24d13c3> --call-log <call-log.json at 24d13c3>
```

The 40 new tests: under every option, each of R32-IF-G, -D and -MIX ends INSTRUMENT_FAULT with the spend gate closed and
every request at the option's caps (18); clean and one-per-cell runs end without a fault (6); a missing, null or wrong
`truncation_fix`, an extra key, a third model, a changed thinking level and a duplicate key are refused before any send
(11); the options file's six rows (1); the worst cases above with Run 1's US$3.503797 on its own path, and the
prior-billed column (2); Run 1's path still sends 6,000 / 12,000 (1); no network code or key in the new files (1).

## Notes (rule 12)

- NOTE 1: `handover-run1/SHA256SUMS` is not regenerated. At 2684654 it was already out of date for four files; it now also
  differs for `harness.mjs`. The new folder has its own `SHA256SUMS`.
- NOTE 2: the Gemini cap's upper bound under US$5.00 is set by the price of 20 Gemini calls at the cap: each 1,000 tokens
  of Gemini cap costs US$0.40 of worst case; each 1,000 of DeepSeek cap costs about US$0.08.
- No BLOCKING finding.

Faster path: none seen; the fix needs only the curator's choice of one row.
