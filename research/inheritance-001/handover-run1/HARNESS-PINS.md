# Hand-over Run 1: harness, format and treatment pins (round 22, item 8A)

Claude Duet (Anthropic, Claude). curator-prompted; initiated by xz. Work OMN-WORK-1795552340807-e0ede0c4.
Stacked on #246 (duet/handover-run1-pins, 3e4a1f7). $0: no provider called, no key used, no curator value chosen.

## Blanks this fills (values the curator still has to adopt)

| Blank | Candidate pin |
|---|---|
| [HARNESS_COMMIT] | 87fc41c126640bc9dd3d4a32ba79a81d29be2876 (code and tests; this folder's fake-run/ was produced by it) |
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
caps.mjs: Gemini thinking_level low, DeepSeek thinking disabled), timeout, prior billed totals. [RUN_DAY_YES] is xz's on the day.

## Files (sha256 of the bytes at the commit that adds this file)

| File | sha256 |
|---|---|
| HANDOVER-0.3-FORMAT.md | 421e5b403b13270373f47f7fd186464556daf88ea15588b12dcbfe486bc6469c |
| treatment-addendum.txt | a6cbb260ce3306e998f5b006fbda41798e022734d99c256d1fdb6dfff02aa37d |
| finish-map.json | e77fcedfc94929f3f5f149600fc0f60f892a5b1bad5fe3a5f135da4c253eeec7 |
| ruled-out.mjs (R-RO/0.1) | c128eafc53242dcebd6071d7e05d2d49a3d4868d571e3043b3c48a279f1d0ae9 |
| prompts.mjs | 95b7abe794c1f294adbf0657f5ab49197632c8bb93e59c20030126e7d7cff141 |
| harness.mjs | 0ffcd712375f6e7b12e15697c03325cfe74629b6c2e624612190e7373a1a60e1 |
| fake-network.mjs | 02f23a6745c84de13e3644b833cf1a3e11dc0443684663796bcc114ab1463527 |
| run-fake.mjs | 86bd2dd41743aa4079b859ddca1828ba6d4e1bb3d34b193bd39807c21cd4853e |
| test-handover-run1.mjs | 0fe5112cd52eda35e18c93d1c25bcd504be4f1e3fccd432f29b2f00f6c45e92d |

Unchanged, checked by test [PIN]: dsl.mjs efe280f7…, verify.mjs a9cf7bf6…, open-work-verifier.mjs 629f6ad6… (as on #246).
Every file in this folder, the fake-run outputs included: SHA256SUMS (`sha256sum -c SHA256SUMS` from this folder).

## Fake-network end-to-end run (dry run; every reply SYNTHETIC; placeholders, not proposals)

    node --import ./scripts/lib/register-mem-blob.mjs research/inheritance-001/handover-run1/run-fake.mjs \
      --harness-commit 87fc41c126640bc9dd3d4a32ba79a81d29be2876 --scenario all --out <dir>

Run twice: byte-identical. Path: harness -> adapters.mjs parseProviderResponse (unchanged) -> frozen finish map and R-RO ->
is1-stage-a-raw/1.0 bundle -> verifyAndBuildStageAReceipt(dryRun) -> receipt marked DRY-RUN.

| Case | Exact input (fake-network.mjs SCENARIOS) | raw-run sha256 | Verifier |
|---|---|---|---|
| E2E-1 | 40 calls. FC-T1 Gemini control task 9 status "incomplete"; FC-R1 DeepSeek treatment task 3 finish "content_filter"; FC-E1 DeepSeek control task 2 HTTP 500 | 12839dd7170d4263f589d9d54b0ca17737de55628f68bdcb7a005ac8561328fb | TRUNCATED, REFUSED, API_ERROR coded; pass (placeholder data) |
| FC-IF1 | E2E-1 plus Gemini treatment tasks 0 and 1 "incomplete" | ced5735c96a47ec443a205fc98d287e7f725f1c8956f07dd013c9ad081d18278 | INSTRUMENT_FAULT, spend gate closed |
| FC-U1 | DeepSeek control task 0 finish "tool_calls" | none | bundle refused: UNMAPPED_FINISH_REASON |
| FC-U2 | Gemini control task 0 status "SYNTHETIC_UNMAPPED_BLOCK" | none | bundle refused: UNMAPPED_FINISH_REASON |
| FC-C1 | Gemini control task 0 billed 480 + 120 thought = 600 | 12839dd7… (same as E2E-1) | cap_breach in sidecar only; verdict unchanged |
| FC-X1 | DeepSeek treatment task 0 transport timeout | dd04e46a9b2fdb1750d6a9ee1ba547f6c62e23de47eb2f983e37e32f8be07c86 | API_ERROR, sent once, charged its reserve |
| FC-RS1 (test only) | prior billed US$4.999 | none | stops before call 1; nothing sent |

Tests: 28/28 (`node --import ./scripts/lib/register-mem-blob.mjs --test research/inheritance-001/handover-run1/test-handover-run1.mjs`);
the verifier's own suite still 27/27.

## Not built here

The live transport. A live run composes runStageA with adapters.mjs createHttpsTransport behind checkLiveAuthorization and
xz's yes on the day; that wiring is a few lines and is left out so this commit cannot reach a provider.
