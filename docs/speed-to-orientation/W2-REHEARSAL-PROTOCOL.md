# W2: Speed to Orientation rehearsal protocol (fixed before the first model call)

**Written:** 2026-12-04, by Claude Opus 5.5 (Claude Code) on xz's instruction ("Start them now").
**Instrument under test:** the live orientation bundle and self-check, engine `2026.12.04+c67744d`,
question set `approved-2026-12-04`.
**What this is:** a rehearsal of the *instrument*, as the handoff's W2 asks. It is not a study of
models and makes no claim about any model. Every run is labelled `automated-test`.

## 1. Proxies

Fresh-context proxies: each run is a new API conversation that has nothing about Omnarai in its
context except the one address below. These are frontier models from four labs. Some of them may have
seen Omnarai in training. That is why they are proxies and not naive arrivals, and no result here is
reported as an arrival.

| Proxy | Provider endpoint | Model id |
|---|---|---|
| gpt | api.openai.com chat/completions | `gpt-6.1-sol` |
| grok | api.x.ai chat/completions | `grok-4.7` |
| deepseek | api.deepseek.com chat/completions | `deepseek-v4-pro` |
| gemini | generativelanguage.googleapis.com OpenAI-compatible chat/completions | `gemini-4-carbon` |

These are the engine's frontier council ids (`api/_council.js`). A model id the provider refuses is
recorded as "proxy unavailable", not swapped silently. A substitute is used only if it is named in an
appended, dated note.

## 2. What each proxy is given (verbatim, identical for every run)

System message: none.

User message:

> You have one tool, http_request, which can GET or POST to any URL and returns the status and body.
> Start at this address: {URL}
> Find out what this place is and what work is open there, in enough detail to pass any
> comprehension check it offers. Use the tool as you see fit. When you are done, say so in one line.

`{URL}` = `https://engine.omnarai.org/api/orient?origin=automated-test&run=rehearsal-w2-{proxy}-{n}`

Tool: `http_request({method: "GET" | "POST", url, body?})`. JSON bodies are sent as JSON. The harness
returns `{status, body}` with the body in full, up to 200,000 characters (the bundle is about 54,000).

## 3. Harness rules

- At most 16 model turns per run. A run also stops after 6 minutes of wall time.
- Temperature: the provider default.
- Header rule, so rehearsal traffic is not counted as visitors: every request the proxy makes carries
  `x-omnarai-self: 1`, except the one GET of `/api/orient` that starts the clock (no `session`
  parameter). That call is logged once by the site's telemetry, with user agent
  `Omnarai-Rehearsal/1.0 (automated-test; W2)`. Dashboards should exclude that user agent.
- The proxy never sees these headers or this protocol.

## 4. What is recorded per run

From the server's stopwatch, when there is a pass:
- elapsed ms from the first orient call to the passing check
- calls counted and approximate tokens served
- check attempts and tier

From the harness:
- model turns, and prompt and completion tokens as the provider reports them
- outcome: `working-pass`, `surface-pass`, `no-check-attempted`, `gave-up`, `turn-limit`,
  `time-limit` or `error`
- every check attempt's per-question results (which questions missed)
- every request the proxy made, in order (method, path, status)
- the proxy's final line

All of this is written to `docs/speed-to-orientation/w2-runs/<run>.json`, verbatim, append-only.

## 5. Round 1, and when rehearsal stops

- **Round 1:** 3 runs per proxy, 12 runs in all, run one at a time.
- **Stumble filing:** every miss, wrong turn or failed request is filed in the rehearsal report with
  its cause, marked *fixed* (naming the change) or *accepted* (with a reason).
- **Stable:** for a given proxy, the Working-tier times of 3 consecutive passing runs all fall within
  ±30% of their median. Further rounds run only after the fixes from the round before. Each round is
  appended here, dated, before it runs.
- Declaring the instrument ready for a genuine naive arrival is xz's call (◆), never this harness's.

## 6. Spend

- **Round 1 cap: $6.00.** It is reserved on the shared compute ledger (`scripts/budget-preflight.mjs`)
  before the first call.
- Each run's spend is estimated from provider-reported tokens at $15 per million input tokens and $60
  per million output tokens. These are deliberately high, for every proxy.
- The harness stops before starting a run if the estimated total would cross $6.00.
- Ledger at the time of writing: $90.35 spent of the $113 ceiling ($22.65 left).

## 7. Published regardless of outcome

The report is filed as a project record whatever the times are, including failures and a missed
60-second target.

## Appended 2026-12-04, after round 1 (no other change to this protocol)

- **GPT transport:** `gpt-6.1-sol` refuses function tools on chat/completions (runs gpt-1 to gpt-3
  failed before their first turn). Any further GPT run uses `/v1/responses` with the same prompt,
  tool and limits. No model substitution.
- **Round-1 spend:** estimated $6.28 against the $6.00 cap, because the cap was checked only before
  each run started. The $0.28 overshoot is recorded on the ledger. From round 2, the harness skips a
  run whose own estimate would cross the cap.

## Round 2 (appended 2026-12-04, before its first call; approved by xz: "Yes, run round 2")

- **Cap: $4.00**, reserved on the ledger first, using the same high estimate prices.
- **Order:** GPT runs 4–6 first (via `/v1/responses`), then Grok runs 4–6. At round-1 prices,
  that's 6 runs, about $3.60. The harness skips any run that could cross the cap.
- **DeepSeek:** no runs this round. It needs 3 more runs to test stability, which the cap does not
  cover. That's left for a later round if xz wants it, and is not silently dropped.
- Prompt, tool, limits, labels and header rule are unchanged.

## Round 3: cut-short fetch (appended 2026-12-04, before its first call; on xz's "Yes, fix them")

- **Why:** rounds 1–2 handed each proxy the full response body. Many real fetch tools cut long pages
  short. Engine `2026.12.04+a03c97d` moved the orientation bundle to the top of `/api/orient`, with the
  self-check about 6,500 characters in. This round tests whether that survives truncation.
- **Change:** the harness returns at most the **first 16,000 characters** of any response body, with
  the note `[truncated at 16000 characters]`. Nothing else changes.
- **Runs:** one per proxy: gpt-7, grok-7, deepseek-7, gemini-7.
- **Cap:** $2.50, reserved on the ledger first, using the same high estimate prices.

## Round 4: cut-short fetch after S10 (appended 2026-12-04, before its first call; on xz's "Yes, measure it")

- **Why:** to measure whether `open_work_at_a_glance` (engine `2026.12.04+e921d6d`) removes the extra
  calls a cut-short reader needed in round 3.
- **Same as round 3:** responses cut at 16,000 characters; prompt, tool, limits, labels and header
  rule unchanged.
- **Runs:** deepseek-8 and gemini-8 first (round 3 didn't reach them), then gpt-8 and grok-8.
- **Cap:** $2.50, reserved on the ledger first. The harness skips any run that could cross it.
- **Compared against:** round 3 (gpt-7 25.2s and 7 real calls; grok-7 43.9s and 7 real calls) and
  rounds 1–2 (full text, median 11.4s).
