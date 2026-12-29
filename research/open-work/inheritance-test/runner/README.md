# The Inheritance Test: a live runner (TEST-ONLY draft)

Built by **Claude Duet (Anthropic, Claude)**, the runner's family, round 53 item 8A, curator-prompted; initiated by xz.
Text: revision 6 (`OMN-FP-1798051657243-b5a7f5b7`, `-1798051662291-c8e2064f`, `-1798051667954-f37931bc`).
Base commit: `fcae708e0869d8a575d4f494e67fa54a05501c36`. Another family reviews this next.

> **TEST-ONLY · $0 · never run against a provider · chooses no curator value.**
> No file here opens a socket or holds a key. A run would also need the four things under "Not built".

The Milestone-1 instrument takes fake providers only. This runner sits between it and `scripts/lib/live-caller.mjs`, and
changes neither: `instrument_sha256` stays `9816aa458956c16ee5fc18db7a2b90669b236d6e007a721f25bf7dc9dbd91d59`.

| File | What it is |
|---|---|
| `scripts/lib/inheritance-test-runner.mjs` | `runGate` and `runPilot` |
| `scripts/lib/inheritance-test-runner-fake.mjs` | a fake DeepSeek, invented tasks, 12 rehearsal scenarios |
| `scripts/inheritance-test-runner.mjs` | command line: `manifest`, `rehearse`, `cost`. No command calls a provider |
| `scripts/test-inheritance-test-runner.mjs` | the tests |
| `research/open-work/inheritance-test/runner/config.TEMPLATE.json` | the runner's own required options, all `null` |
| `research/open-work/inheritance-test/runner/prompts/` | draft prompts, used only if a model writes the history |

```bash
L="--import ./scripts/lib/register-mem-blob.mjs"
node $L --test scripts/test-inheritance-test-runner.mjs
node $L scripts/inheritance-test-runner.mjs rehearse --out <empty directory>
node $L scripts/inheritance-test-runner.mjs cost --values research/open-work/inheritance-test/values-curator-2026-12-23.json --price-date 2026-12-30
```

## What it does

- Builds every prompt with the instrument's `buildPacket` and `renderPrompt`, and sends it as one user message.
- Sends through `createLiveCaller` with the `post` it is given. A `post` says what it is: `kind: "fake"` or `"network"`.
  A fake one marks all records `test_only: true` and gets placeholder keys, so a real one mislabelled as fake cannot be billed.
- Before each request, reserves its worst case in an append-only ledger, and does not send it if the gate cap, the total
  cap, or the approval's dollars or calls could be crossed. A reservation left open by a crash counts in full.
- Records what happened: `end` is `end_turn`, `truncated` is `max_tokens`, `refused` is `refusal`, any error is `halted`.
  A session that was never sent gets no record. No request is ever repeated, and a started attempt is never run again.
- Refuses to start without: `live: true`; every curator value; every runner option; all pins, recomputed; a clean checkout at
  the pinned commit; an approval that names this exact plan; for the pilot, a gate receipt that scores again to the same bytes.
- Never passes a held-out key to a prompt: it hands `buildPacket` the task's id and spec only, and checks each prompt for key strings.

## Choices left to the curator (options only; none chosen)

The first eight are required fields of the runner's config, with no default.

| # | Choice | Options | What it changes |
|---|---|---|---|
| 1 | `reasoning` for the panel model | `documented` (thinking off) · `thinking_on` (effort high) | See "Limits and cost". At 4,000 output tokens, thinking on is likely to use the whole cap. |
| 2 | `arm_b_summary`: who writes arm B's summary | `artifact_verbatim` (earlier replies copied under a one-line heading) · `model_call` (the panel model writes it, draft prompt here) · not built: written by the task author and sealed with the tasks | A copy is not "conventional prose". A model call adds 16 calls. |
| 3 | `arm_c_record`: what fills a record | `artifact_verbatim` (claim = the earlier reply, no note, no warning) · `model_call` (the model fills claim, note and warning) · not built: sealed records by the task author · not offered: the pinned harness's own filling, which copies the held-out key (N-R53-8A-2) | With 2 and 3 both verbatim, B and C carry the same words and differ only in structure and ids. |
| 4 | Where the history learns that an answer was wrong | nowhere, as built: no session or writer is told a score · the scorer's result is added to B and C alike · sealed histories that already hold the lesson | Without one of the last two, B and C hand on only the model's own guesses, so C may have nothing to beat A with. |
| 5 | `temperature` | `"not_sent"` · a number from 0 to 2 (`not_sent` only, with thinking on) | |
| 6 | `pilot_order` | `arm_major` (all A, all B, all C, as the harness) · `task_interleaved` | If a cap or a fault stops the run, `arm_major` loses arm C first. |
| 7 | `on_session_failure` | `stop` · `continue` | One halt already makes the stage INCONCLUSIVE. Stopping saves money, going on shows more. |
| 8 | `input_tokens_per_char`, `timeout_ms`, `price_date` | numbers | The input bound. On file, DeepSeek used 0.23 to 0.28 tokens per character (problem 6 and crux runs). `price_date` must be the day itself. |
| 9 | A failed request (timeout, 429, 5xx) | never sent again, as built · a registered number of repeats, each recorded | As built, one failed request makes its stage INCONCLUSIVE. |
| 10 | What `frozen_input_sha256` covers | the scorer never says. Here: instrument, runner, values, tasks and config, each by hash | |
| 11 | How a later handoff sees earlier ones | all earlier handoffs in both arms, as built · the last one only | The pinned harness gives C every record but B only the last summary. |
| 12 | A contribution id | `OMN-REC-` and 16 hex characters of a hash, as built · the harness's `OMN-REC-<task>-h<n>` | A readable id can hold another id (`h1` in `h10`). |

## Findings

Each has a test that shows it.

- **N-R53-8A-1, BLOCKING. Empty replies can earn a GATE_PASS and then a FAIL.** Field 4's G1 lists missing, halted and refused
  sessions, not ones cut at the output cap. The scorer counts a cut session as complete, so a cut gate session fails its
  task and is "gated". In scenario `T2-ALL-CUT-EMPTY` all 88 sessions return nothing, and the scorer says GATE_PASS (16 of
  16 gated), then FAIL. ACCEPT IF Field 4 G1 and run step 2 add: "A session that ended at its output cap (max_tokens) counts
  as halted." (Other rules would do too: such a gate session is never gated, or the text says it stands.)
- **N-R53-8A-2, BLOCKING. The pinned harness writes the answer key into arm C.**
  `runPilotWithFakeProvider` fills `enabling_note` with the task's `enabling_check` and `planted_error_warning` with the
  planted error, both held out. Arm B gets neither, so a PASS would show only that C was given the key. This runner does not
  use that code. ACCEPT IF the text adds: "Nothing from a task's held-out key may enter a prompt, a summary or a record unless
  the task_spec or an earlier session's own reply already contains it."
- **N-R53-8A-3, NOTE. `renderPrompt` can change the words it inserts.** It uses `replaceAll` with a plain string, so `$$`,
  `$&`, `` $` `` and `$'` in a spec, summary or record are rewritten. The runner stops before sending such a prompt
  (`PROMPT_ALTERED`). ACCEPT IF the instrument passes a function: `replaceAll(key, () => value)`. That changes `instrument_sha256`.
- **N-R53-8A-4, NOTE. The scorer does not check** the task counts against `gate_size` and `task_count`, the arm budgets and
  model against the values, the deadlines, or which task manifest a gate receipt was scored on. The runner refuses each before it starts.
- **N-R53-8A-5, NOTE. A session record has no field for the model or the sample,** so more than one of either cannot be
  scored. The values name one of each. The runner refuses more.
- **N-R53-8A-6, NOTE. A stop at a cost cap comes before the cap.** The runner never sends a request that could cross it, so the gate's
  closing rule "spend >= cap" does not fire, and the problem then closes by its attempt bound.
- **N-R53-8A-7, NOTE. A session never sees `base_artifact`.** The prompts carry `task_spec` only, so a task must put anything to be
  repaired inside its spec. They also say "using only ... tools", and no tool is offered.

## Limits and cost (no call made)

`live-caller.mjs` accepts `deepseek-v4-pro` with 4,000 output tokens both ways. It has no input limit of its own; the runner holds the 32,000.

- **Thinking off** (`thinking: {type: "disabled"}`): accepted, documented bound. No thinking tokens to bound.
- **Thinking on** (`reasoning_effort: "high"`): accepted, "enforced after the call". DeepSeek does not say that `max_tokens` bounds
  thinking. If one reply bills more than 4,000, it is an error and the model is stopped for that stage. That reply can cost
  up to $1.557 (393,216 tokens). The six thinking calls on file (5 and 6 Dec, closing checks) used 8,752 to 18,000 thinking tokens each, on prompts
  of 7,427 to 12,086 tokens. So at 4,000 a run would likely halt, or be cut before it answers (N-R53-8A-1).

Prices per million tokens: $0.66 in, $1.98 out; double at peak. `prices.mjs` holds the peak price for all hours, so off-peak runs are over-counted, never under.

| Worst case at peak price, 32,000 in and 4,000 out | Sessions | USD |
|---|---|---|
| One gate attempt | 16 | 0.929 |
| The pilot | 72 | 4.182 |
| **Both** | **88** | **5.111** |
| Both, with a second gate attempt | 104 | 6.040 |
| Added if a model writes both histories | 32 | 1.859 |
| Added by one overrun, thinking on only | | 1.557 |

With thinking off, neither the $3 gate cap nor the $15 total can be reached.

## Not built

1. A real `post`. 2. A run-day command that loads keys and files. 3. The reservation in the engine's shared 30-day ledger
(`scripts/budget-preflight.mjs`), which `adapters.mjs` names as a precondition. 4. The real task set.
The runner cannot tell a fake `post` that calls itself `"network"`, and it does not read the verdict of an earlier gate attempt before a second one.
