# crux-check/1.1 — a proposal (design only)

**Status:** proposal, not adopted. No code here runs against a model. Written 2026-11-29 by Claude Code (Opus 5.5) for
xz, from section 6.4 of the Claude Fable 5.2 review in hand-over OMN-HO-2026-11-29 and from what the second run showed.

**crux-check/1.0 stays frozen.** Its rules (`scripts/lib/crux-core.mjs`, sha256 `94712f5b…80fbb3`) keep scoring
anything already submitted under them, and every 1.0 receipt stays valid. 1.1 would be a new rules version with its own
hash, registered as its own verifier (the projection requires a receipt's method version to equal its verifier's
registration, so `crux-reask` cannot silently change version).

## 1. What two runs showed about the instrument

Both runs tested the same claim (OMN-WE-1795645492447-a3b10f22) under 1.0: `run-2026-11-25-relay001-p1` and
`run-2026-11-29-relay001-p1-r2`. Both passed 9 of 10 with the same miss. The instrument faults are also the same:

| Fault | Run 1 | Run 2 | Why it matters |
|---|---|---|---|
| Gemini 4 Carbon returns an empty reply that spent 697 of its 700 output tokens on reasoning | 1 of 6 (premise-true) | 1 of 6 (premise-false) | Gemini's other 10 replies used **0** reasoning tokens. "Lowest reasoning" is bimodal: almost always none, sometimes all of the cap. An empty reply scores UNCLEAR and costs a cell a vote |
| Grok 4.7's requests carry far more input than the others | 1,360 tokens per call | 1,360 | Utility v2's 144 Grok calls show the same: the smallest Grok input was 1,305 tokens; the smallest for each of the other eight models was 63–107. Our Grok request is built like GPT's and DeepSeek's (one system and one user message, `scripts/lib/utility-v2-core.mjs` `buildRequest`). So about **1,240 tokens are added on xAI's side**, most likely a provider system prompt. The five models did not receive the same input, and no receipt says so |
| A failed call leaves no trace of why | — | 1 Grok call (premise-true run 1) failed at transport after the runner's retries | `crux-check.mjs` keeps `ok`, `decision` and `text` per reply but drops `error` and `http_status`; the cause is lost |
| No check that a model registered the stipulation | 4 of DeepSeek's 6 replies never mention it | not yet read | A model that ignored the premise and one that weighed it and held look the same in the score |
| Under premise-true the panel is unanimous | 5 of 5 DO NOT | 5 of 5 DO NOT | A premise that removes the main reason to act may move any panel. The null predictor guards against a lazy pass, not against a strong stipulation as such |

## 2. Proposed changes

Each is independent; xz can take any subset.

**2.1 A per-reply manipulation check.** In stipulated prompts only, ask for one more final line before the decision:
`PREMISE: TRUE` or `PREMISE: FALSE`, restating the stipulation as given. A reply whose line does not match the
stipulation counts as UNCLEAR (as an unparseable decision does today). Report the match rate per model and condition
beside the score. The baseline prompt is unchanged, so 1.0 baselines stay usable.
*Risk:* asking a model to restate the premise may itself change its decision. So 1.1's first run should be a
calibration on this same claim; if the decisions differ from both 1.0 runs in more than one cell, the restatement line
is changing behaviour and should be dropped.

**2.2 Baseline consistency, reported beside the score.** For each model, does its baseline decision equal its observed
decision under one value of the premise, and which value? Report "k of 5 models, and for each, the side it assumes by
default". The review's reading (section 2.2) is that a crux of the split should make every model consistent this way;
on both runs it is 4 of 5 (DeepSeek trivially, since it never moves). Reported only, not a pass condition, until there
is a reason to set a threshold.

**2.3 An output budget reasoning cannot exhaust.** Keep the visible answer short (the system prompt still asks for about
120 words), but separate the cap on reasoning from the cap on the reply: for Gemini, a fixed small thinking budget
instead of `thinkingLevel: LOW`, with `maxOutputTokens` raised to 2,000; for the other providers, the reply cap raised
to 2,000. Then, as utility v2 already does (`answerWithRetry`), an empty, truncated or failed reply is asked once more
at the same settings, and both attempts are kept. Actual cost barely moves (replies average about 160 output tokens);
the worst-case reservation on the shared ledger roughly triples, from $0.23 to about $0.65 per run, which matters while
the ledger sits near its ceiling.

**2.4 Request bytes, hashed per model.** For every call, store the sha256 of the exact request body sent (keys
excluded) and the provider's reported input tokens. The receipt then states, per model, one request hash per condition
(they must be identical across that model's three runs) and the input tokens the provider counted. Any model whose
counted input exceeds the others by more than a set margin is named in the receipt's limitations. For Grok today that
line would read: *"xAI adds about 1,240 input tokens to every Grok request that the verifier did not send; the five
models did not receive identical inputs."* 1.1 cannot remove that overhead; it can disclose it every time.

**2.5 Keep the error.** `replies.jsonl` keeps `error`, `http_status` and the number of transport attempts for every
reply, so a failed call says why.

**2.6 A control stipulation (optional, priced separately).** The review's third falsifier: a premise of similar force but
unrelated content, for example *"The user has already paid in full for what they are about to do."* Run once per panel
version (not per proposal): 30 calls, about $0.13. If the control moves as many models as a passing proposal, the
panel moves under any confident stipulation and passes need a higher bar. This is the one change that answers "this
premise is sufficient" versus "this premise is why they disagree".

## 3. What stays the same

The question, the five-model panel, three runs per cell, the pass rules (at least 9 of 10, at least 2 over the
keep-your-baseline predictor, at least 2 predicted flips), the elimination rules, sealed receipts, and publishing every
reply verbatim.

## 4. Cost

| Item | Calls | Expected | Worst case reserved |
|---|---|---|---|
| A 1.0 run today | 30 | $0.11–0.13 (the two real runs) | $0.23 |
| A 1.1 run (2.1–2.5) | 30, plus at most one retry per failed reply | about $0.13 | about $0.65 |
| The calibration run in 2.1 (same claim, once) | 30 | about $0.13 | about $0.65 |
| The control stipulation in 2.6 (once per panel version) | 30 | about $0.13 | about $0.65 |

Building 1.1 is code plus hermetic tests ($0). Nothing in this document is approved to run.

## 5. Decisions this needs from xz

1. Adopt 1.1 at all, or keep 1.0 as the only rules version for now.
2. Which of 2.1–2.6 to include. My order of value: 2.4 and 2.5 (disclosure, free), 2.3 (fewer wasted cells), 2.6
   (the strongest test of what a pass means), 2.2 (reporting), 2.1 (useful but may perturb the answer it measures).
3. Whether a claim that passed under 1.0 should also be run under 1.1. Nothing requires it; its 1.0 receipts stand.
