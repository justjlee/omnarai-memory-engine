# Hand-over Run 1: harness, format and treatment pins (round 22 item 8A; round 23 item 8A; round 24 item 8A)

Claude Duet (Anthropic, Claude). curator-prompted; initiated by xz. Work OMN-WORK-1795552340807-e0ede0c4.
Round 22: stacked on #246 (duet/handover-run1-pins, 3e4a1f7). Round 23: stacked on #249 (duet/handover-run1-harness,
617c298), branch duet/handover-run1-live. Round 24: new commits on the same branch (PR #254, was 6155cb6). $0: no
provider called, no key used, no curator value chosen.

## Blanks this fills (values the curator still has to adopt)

| Blank | Candidate pin |
|---|---|
| [HARNESS_COMMIT] | 3cdf9a7de53ef23fdd6c463b1875a314b73bba43 (round 24 code and tests: DL-0091's per-family cap; this folder's fake-run/ was produced by it). Round 23's 93d1381… is replaced: it sends 6,000 to both families. Round 22's 87fc41c… sends at 512 and has no live path |
| [FORMAT_PATH] | research/inheritance-001/handover-run1/HANDOVER-0.3-FORMAT.md |
| [FORMAT_SHA256] | 421e5b403b13270373f47f7fd186464556daf88ea15588b12dcbfe486bc6469c |
| [PROMPT_TREATMENT_SHA256], per domain (NOTE-R21-2) | str b68caa6dc08079d9f6eb4402e61e726077724dc8569573096f03a01799818ee1, num 5747efdd46b5f003a21992ec2debf905762da809d1db1e7dcebdb2ee62d41c8b (contribution_request text) |
| [PROMPT_CONTROL_SHA256], per domain | str 731f040dd92bb49d9027dad39e6ae28820fc55d6018f1a23fbd92adface97d8e, num 983844bb00050cd6e4fead4a24e87d8cedda26ab9be37da1e7ae588f64e8857e (unchanged from #246) |
| one hash for both arms (NOTE-R21-2) | bundle 91b5e4f422dce09d141312c08b615360e96cfbfe2b84bc10fcd985c1d4a0425b = sha256(canonicalJSON({system, control:{task_id:user_text}, treatment:{task_id:user_text}})) |
| system prompt (both arms) | 8470e6696d28797fa94a032510f1a345a51b14d015912079759cb89073026a40 |

Per-task user-text hashes for both arms: PROMPT-HASHES.json. The ten treatment user texts and both treatment requests:
treatment-texts/. The ten control texts are on #246 (handover-run1-pins/control-cal003/).

Still the curator's, and the harness refuses to start without each (no defaults): [PAIRING_SEED], [PRICE_SHEET] with
[NON_TOKEN_FEES], the input-token rule per model, [THOUGHT_CAP_<FAMILY>] (the run config's `controls`, which must equal
caps.mjs: Gemini thinking_level low, DeepSeek thinking disabled), timeout, prior billed totals, and (round 23) the three
v3 item 5 aggregates as `ceilings` {input_tokens, output_tokens, usd}, recomputed at signing per DL-0090 and DL-0091
(usd at most US$5.00; output_tokens at least 12,000, the largest per-call cap). [RUN_DAY_YES] is xz's on the day, written into the approval file as `run_day`.

## Round 23: cap 6,000, ceilings, live path

- (Replaced by round 24's per-family cap.) Cap: `V3.producer_cap_tokens` = 6000 billed output tokens (visible + thought) per call, both arms (DL-0090). It is the
  value sent in the provider's bounding field and the line for `cap_breach`.
- Reserve check (v3 item 5, three parts) reads `config.ceilings`. preRunCheck refuses to start when the planned calls'
  worst case (each billing its whole cap and its input estimate) does not fit all three. At the dry-run placeholders
  (446,464 / 240,000 / US$5.00; December list prices from prices.mjs): 40 calls, 57,668 input, 240,000 output tokens,
  US$3.028597 (Gemini 2.515336, DeepSeek 0.513261). At v3's 88,064 output figure the run cannot start: call 15 could
  never be made (15 x 6,000 = 90,000).
- Verifier manifest (Antigravity NOTE-1): manifestForVerifier rebuilds it with buildTaskManifestFromPlan and passes only
  {manifest_id, plan_sha256, tasks, manifest_sha256} (0c0d55d8…). #246's pins-file manifest passed raw is refused (V8).
- Live path: live.mjs runLive = runStageA + adapters.mjs createHttpsTransport, behind adapters.mjs
  checkLiveAuthorization (approval from xz's words with plan_sha256 = sha256(canonicalJSON(run config)), every model
  named, call and USD caps; registration "registered" with a commit; --live --yes --experiment --max-usd --max-calls;
  OMNARAI_LAB_LIVE=1; price and documented cap per model) and these added checks: approval.run_day = today (UTC) and
  approved_at on that day, not after now; approval.max_calls = 40; approval.max_usd = ceilings.usd; GEMINI_API_KEY and
  DEEPSEEK_API_KEY set; HEAD = harness_commit; no uncommitted change under the harness, scripts/inheritance-001/lib or
  api/_footprints.js; preRunCheck passes. Any failure: LIVE_NOT_AUTHORIZED before a transport exists.
- run-live.mjs: `--check` prints the gate and plan_sha256 and never sends; the run writes call-log.json, raw-run.json,
  sidecar.json into a new empty --out. The receipt (verifier, not dry run) is a separate step. approval.TEMPLATE.json
  shows the approval's fields.

## Round 24: per-family cap (DL-0091)

- Cap: `V3.producer_cap_tokens_by_model` = {deepseek-v4-pro: 12000, gemini-4-carbon: 6000} billed output tokens (visible
  + thought) per call, both arms (DL-0091). `producerCapOf(model_id)` reads it with no default: a family not in the
  table is refused at config check (NO_PRODUCER_CAP) and before any send. Each slot's own cap is the value sent in the
  provider's bounding field (adapters.mjs: DeepSeek max_tokens, Gemini max_output_tokens), the line for that call's
  `cap_breach`, its reserve, and its charge when a reply reports no usage (timeout).
- preRunCheck's worst case is now the sum of the per-slot caps. At the dry-run placeholders (446,464 / 360,000 /
  US$5.00; December list prices from prices.mjs): 40 calls, 57,668 input, 360,000 output tokens (20 x 12000 + 20 x
  6000: DeepSeek 240,000, Gemini 120,000), US$3.503797 (Gemini 2.515336, DeepSeek 0.988461). DL-0091 says "about
  US$3.50"; this is the exact figure at those prices. Printed by `run-live.mjs --check` as `pre_run`.
- The crossing call is found by walking the planned order: at v3's 88,064 the run cannot start (call 11 could never be
  made); at DL-0090's 240,000 it cannot start either (call 29). A ceiling below 12,000 is refused at config check.
  The output ceiling itself stays the curator's (the placeholder is 360,000, the smallest that fits).

## 12 Dec 2026: finish map decided (xz, hand-over Run 1 values sheet, row 14; committed by Claude Code)

The three rows Duet left open are decided: Gemini `failed` and `cancelled` map to API_ERROR; DeepSeek `tool_calls` maps
to API_ERROR (no tools are offered, so a tool call is a malfunction); `insufficient_system_resource` stays API_ERROR.
Any other raw reason, including any Gemini refusal or block status, is still UNMAPPED and refuses the bundle
(disclosed at signing). [FM] asserts the new rows and that `blocked` and `function_call` stay unmapped; FC-U1 now uses
`function_call`. No other file changed. Tests 48/48.

## Files (sha256 of the bytes at the commit that adds this file)

| File | sha256 |
|---|---|
| HANDOVER-0.3-FORMAT.md | 421e5b403b13270373f47f7fd186464556daf88ea15588b12dcbfe486bc6469c |
| treatment-addendum.txt | a6cbb260ce3306e998f5b006fbda41798e022734d99c256d1fdb6dfff02aa37d |
| finish-map.json (12 Dec, values sheet row 14) | 7dc4e266977b58115203356901d0bab826ed234ecddbd9aad9d00a54e7a9a4c8 |
| ruled-out.mjs (R-RO/0.1) | c128eafc53242dcebd6071d7e05d2d49a3d4868d571e3043b3c48a279f1d0ae9 |
| prompts.mjs | 95b7abe794c1f294adbf0657f5ab49197632c8bb93e59c20030126e7d7cff141 |
| harness.mjs (round 24) | a2fb486d0bf5fd76af5a060bea47dd5229fece22333342bd139484386572eca3 |
| live.mjs (round 23) | e80929da038791ace75e5725773e0a18c45a37a65b6ca1233a3ff6c62e0479e9 |
| run-live.mjs (round 23) | 4027308d5b0d7f39de85697d02364ca4a9e2c61c1cc79322123e0a56c78f8aeb |
| approval.TEMPLATE.json (round 23) | 30dda2c5a1625129f1a073bf81c55bf8ed62bb0f730bf6ff9b37ecbdfadf117c |
| fake-network.mjs (12 Dec: FC-U1 reason) | 90ac88d918d8fbaf9f23d0d1562e8df12a56d7bbf4a2e101759b30fc0e142c93 |
| run-fake.mjs (round 24) | 47fb480c5deebd2035d4943e7062c4e853c1b624c6d7a8f75fc01646425954de |
| test-handover-run1.mjs (12 Dec: [FM] rows) | fcd9546afec2352c71296652c64e2e682ade46bd24643fa863af563540071227 |

Unchanged, checked by test [PIN]: dsl.mjs efe280f7…, verify.mjs a9cf7bf6…, open-work-verifier.mjs 629f6ad6… (as on #246).
adapters.mjs and caps.mjs are unchanged from #249.
Every file in this folder, the fake-run outputs included: SHA256SUMS (`sha256sum -c SHA256SUMS` from this folder).

## Fake-network end-to-end run (dry run; every reply SYNTHETIC; placeholders, not proposals)

    node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-fake.mjs \
      --harness-commit 3cdf9a7de53ef23fdd6c463b1875a314b73bba43 --scenario all --out <dir>

Run twice: byte-identical. Path: harness -> adapters.mjs parseProviderResponse (unchanged) -> frozen finish map and R-RO ->
is1-stage-a-raw/1.0 bundle -> verifyAndBuildStageAReceipt(dryRun) -> receipt marked DRY-RUN.

| Case | Exact input (fake-network.mjs SCENARIOS) | raw-run sha256 | Verifier |
|---|---|---|---|
| E2E-1 | 40 calls. FC-T1 Gemini control task 9 status "incomplete" (billed 5,880 + 120 thought = 6,000, its cap); FC-R1 DeepSeek treatment task 3 finish "content_filter"; FC-E1 DeepSeek control task 2 HTTP 500 | 6a17330ec02d3c402c35e98c962adb6c6ddd8e7e4e5acb850ef19e2172988134 | TRUNCATED, REFUSED, API_ERROR coded; pass (placeholder data) |
| FC-IF1 | E2E-1 plus Gemini treatment tasks 0 and 1 "incomplete" | 02688685f54fae597b1612fc5b2a7a88f546ed5b87489d295a83414d753b6c0a | INSTRUMENT_FAULT, spend gate closed |
| FC-U1 | DeepSeek control task 0 finish "function_call" (tool_calls is mapped since 12 Dec) | none | bundle refused: UNMAPPED_FINISH_REASON |
| FC-U2 | Gemini control task 0 status "SYNTHETIC_UNMAPPED_BLOCK" | none | bundle refused: UNMAPPED_FINISH_REASON |
| FC-C1 | Gemini control task 0 billed 5,900 + 200 thought = 6,100 (cap 6,000) | 6a17330e… (same as E2E-1) | cap_breach in sidecar only; verdict unchanged |
| FC-C2 (round 24) | DeepSeek treatment task 1 billed 9,000 (no breach at 12,000; over round 23's 6,000), task 2 billed 12,100 | 6a17330e… (same as E2E-1) | one cap_breach (task 2, 12100) in sidecar only; verdict unchanged |
| FC-IF2 (round 24) | E2E-1 plus DeepSeek control tasks 0 and 1 finish "length" (billed 12,000 each), the probe-3 pattern at the new cap | 429bd3b9c1866fdbb26bf25b39aeff645bd6452e50e25e707f02d891ec59f2b6 | DeepSeek control INSTRUMENT_FAULT; result inconclusive, spend gate closed |
| FC-RS2 (round 23) | Gemini control task 0 bills 440,000 input tokens | 41f057c8c799e5bd3b8993603eafc31f00aec460d6f10a46be54552f2f54df80 | stopped by the in-run reserve check at call 8 (7 sent, input 445,400); the verifier seals result error, INTEGRITY_OR_SCHEMA_ERROR |
| FC-X1 | DeepSeek treatment task 0 transport timeout | be914dd9eb9b3363373f351330d3cbcd9b35cf4a13eaedcf20277bfeb840311d | API_ERROR, sent once, charged its reserve (12,000 output) |
| FC-RS1 (test only) | prior billed US$4.999 | none | PRE_RUN_NO_GO; nothing sent |
| RC-88, LIVE-10 (tests only) | ceilings.output_tokens 88,064 | none | PRE_RUN_NO_GO naming call 11; nothing sent |
| RC-240 (test only, round 24) | ceilings.output_tokens 240,000 / 359,999 / 360,000 | none | first call that cannot fit: 29 / 40 / none |
| CFG (tests only, round 24) | output ceiling 11,999; a third family with no DL-0091 cap; producerCapOf("toString") | none | refused: ceiling below 12,000; NO_PRODUCER_CAP; throws |
| LIVE-5 (test only) | the real createHttpsTransport with makeFakePost | records equal E2E-1's | 40 posts, cap 6,000 Gemini / 12,000 DeepSeek in each bounding field, documented controls, key in a header only |
| LIVE-1..4, 6..9 (tests only) | no approval; yesterday's or no run_day; a key missing; no OMNARAI_LAB_LIVE; HEAD not the pin; dirty tree; max_usd not the ceiling; config changed after the yes; no --live --yes | none | LIVE_NOT_AUTHORIZED, 0 posts |

Tests: 48/48 (`node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs`);
the verifier's own suite still 27/27.

## Not built here

The receipt step for a live run (path step 4: verifyAndBuildStageAReceipt with dryRun false on the live raw-run, with
the signed curator inputs). No live run has been made; this commit can reach a provider only through run-live.mjs and
only when every gate above passes on the run day.
