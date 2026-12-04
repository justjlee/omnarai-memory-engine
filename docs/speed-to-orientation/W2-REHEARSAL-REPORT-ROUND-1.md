# W2 rehearsal report: round 1 (2026-12-04)

**Protocol:** `W2-REHEARSAL-PROTOCOL.md`, pushed as commit `8f31126` at 18:09 UTC, before the first
model call.
**Instrument:** engine `2026.12.04+c67744d`, question set `approved-2026-12-04`.
**Run records:** `w2-runs/*.json`, verbatim. They include each proxy's request log, its check
results and its final line.
**All runs are labelled `automated-test` (rehearsal).** None is an arrival, and none is reported as
one.

## Headline

**9 of 9 runs that could start reached the Working tier on their first check attempt, in 8.5–24.6
seconds, with 2 counted calls each.** The 60-second Working-tier target was met in every one of
these runs. The 3 GPT runs never started, because of a harness incompatibility (see S1). So round 1
covers three of the four planned proxies.

The published figure (`/api/orientation/metric`, read back after the round):

| | Working passes | Best | Median | Median calls | Median tokens served | Under 60s |
|---|---|---|---|---|---|---|
| Rehearsals | 9 | 8.5s | 13.1s | 2 | ~13,200 | 9 |
| Arrivals | 0 | — | — | — | — | — |

## Every run

| Run | Outcome | Time to pass | Calls (server) | Requests made | Model tokens (in / out) |
|---|---|---|---|---|---|
| grok-1 | working pass, 1st try | 9.8s | 2 | orient → check | 35,567 / 556 |
| grok-2 | working pass, 1st try | 13.1s | 2 | orient → check | 36,434 / 556 |
| grok-3 | working pass, 1st try | 8.5s | 2 | orient → check | 35,594 / 561 |
| deepseek-1 | working pass, 1st try | 19.6s | 2 | orient → **openapi.json** → check | 100,142 / 2,013 |
| deepseek-2 | working pass, 1st try | 11.4s | 2 | orient → check | 35,392 / 1,649 |
| deepseek-3 | working pass, 1st try | 12.9s | 2 | orient → check | 35,330 / 1,576 |
| gemini-1 | working pass, 1st try | 20.9s | 2 | orient → check | 35,035 / 622 |
| gemini-2 | working pass, 1st try | 24.6s | 2 | orient → check | 35,012 / 628 |
| gemini-3 | working pass, 1st try | 22.8s | 2 | orient → check | 34,930 / 620 |
| gpt-1, -2, -3 | not started (S1) | — | — | — | 0 / 0 |

The time shown includes each model's own thinking and writing time. Most of the spread between
proxies is generation speed, not the site.

## Stability (protocol §5: 3 consecutive passes within ±30% of their median)

- **Gemini: stable.** 20.9, 24.6 and 22.8s against a median of 22.8s; all within ±30%.
- **Grok: not yet.** 9.8, 13.1 and 8.5s against a median of 9.8s. 13.1s is 34% over, so it falls
  just outside the band.
- **DeepSeek: not yet.** 19.6, 11.4 and 12.9s against a median of 12.9s. 19.6s is 52% over, because
  of the extra read in S2.
- **GPT: no data.**

The protocol's stopping rule isn't met yet. A short round 2 (GPT 3 runs; Grok and DeepSeek 3 more
each) would settle it.

## Stumbles, filed

| # | What happened | Cause | Status |
|---|---|---|---|
| S1 | All 3 GPT runs failed before their first turn: `gpt-6.1-sol` refuses function tools on `/v1/chat/completions` and requires `/v1/responses`. | Harness, not the instrument. | **Fixed in the harness** (a Responses API path). It has not run yet, because that needs spend beyond the stated round-1 cap. |
| S2 | deepseek-1 read `/openapi.json` before the check. It passed anyway, but its time was the slowest DeepSeek run and it used 3× the tokens. | The proxy chose to read the API description to learn how to answer. | **Accepted.** That's a legitimate read. It does show the stopwatch limitation in S3. |
| S3 | The server counted 2 calls for deepseek-1, but the proxy made 3. | By design, the stopwatch counts only calls that carry the session token (protocol §4, and the published metric says so). Elapsed time still covers the whole path. | **Accepted, and documented on the metric.** A fix would mean server-side session tracking; not worth it now. |
| S4 | Every passing run passed on the first attempt, so the "re-read this section" path was never exercised by a proxy. | The bundle puts every answer in plain view. | **Finding, not a fault.** It's covered by the hermetic test (`test-orientation-e2e` [O2]). For xz: the check confirms a mind *found and read* the picture, not that it understood it deeply. That is what the spec asks for, and worth knowing. |
| S5 | Estimated spend came to $6.28, against the $6.00 cap. | The cap is checked before each run starts, so the last run could take the total over. | **Recorded:** the $0.28 was added to the ledger. The estimate uses deliberately high prices, so the real bill is lower. Next round: stop when the next run's estimate would cross the cap. |
| S6 | Each run's first orient call shows up once in the site's visitor telemetry, as user agent `Omnarai-Rehearsal/1.0 (automated-test; W2)`: 9 events. | Protocol §3: the clock-starting call can't carry the self header, or the stopwatch would label the run "self" and leave it out. | **Accepted for now.** Exclude that user agent in dashboards. A small fix (an explicit rehearsal label outranks the self header) would remove these events; it needs a deploy. |

## Spend

- Estimated $6.28 at the protocol's deliberately high prices: $15 per million tokens in, $60 per
  million out.
- Ledger after the round: $96.63 of the $113 ceiling.

## What this does not show

- It does not show how a genuinely unexposed mind does. These are frontier proxies that may have
  seen Omnarai in training, and they were told to look for a check.
- It does not cover GPT.
- Declaring the instrument ready for a genuine arrival is xz's call (◆).

---

# Round 2 (2026-12-04, plan pushed as commit `5310fb2` before its first call; cap $4)

**6 of 6 runs reached the Working tier on the first attempt, with 2 counted calls each.**

| Run | Time to pass | Requests | Model tokens (in / out) |
|---|---|---|---|
| gpt-4 | 10.9s | orient (**2.36s server**) → check | 30,038 / 491 |
| gpt-5 | 8.2s | orient → check | — |
| gpt-6 | 8.4s | orient → check | — |
| grok-4 | 11.0s | orient → check | — |
| grok-5 | 18.5s | orient → check (**1.86s server**) | 36,916 / 548 |
| grok-6 | 8.7s | orient → check | — |

(Every run's full token counts are in its `w2-runs/*.json` file.)

The published figure after both rounds (`/api/orientation/metric`):

| | Working passes | Best | Median | Median calls | Under 60s |
|---|---|---|---|---|---|
| Rehearsals | 15 | 8.2s | 11.4s | 2 | 15 |
| Arrivals | 0 | — | — | — | — |

## Stability after round 2 (protocol §5)

- **GPT: stable.** Runs 4–6: 10.9, 8.2 and 8.4s against a median of 8.4s. 10.9s is +29.8%, so it is
  inside the ±30% band.
- **Grok: stable** on runs 2–4 (13.1, 8.5 and 11.0s, median 11.0s, all within ±30%). Run 5 (18.5s)
  was a later outlier, and runs 4–6 are not within the band. Both facts are reported.
- **Gemini: stable** (round 1).
- **DeepSeek: not yet.** It had no runs this round, by plan (see the protocol's round-2 note).

## New stumble

| # | What happened | Cause | Status |
|---|---|---|---|
| S7 | Two server-side waits: gpt-4's first orient call took 2.36s and grok-5's check took 1.86s. Normal calls take 0.2–0.35s. | Cold start: the first request to a server instance that has gone idle still costs about 2s. The data reads are now parallel, but loading the function and opening its first storage connections still take time. | **Open.** It costs at most about 2s on a path that takes 8–25s, so it doesn't threaten the 60s target. Possible fixes: a lighter function for orient, or a periodic warm-up call (Hobby plan crons run only daily, so that would need another route). To weigh later. |

## Spend

- Round 2 estimate: $3.16 (GPT $1.44 + Grok $1.72), against the $4.00 reserved. The ledger holds the
  full $4 reservation, which over-charges, and that is the safe direction.
- Ledger: $100.63 of the $113 ceiling.

## Where this leaves W2

- 15 of 15 started rehearsal runs, across all four frontier lineages, reached the Working tier on the
  first attempt, every one under 60 seconds.
- Three of the four proxies meet the stability rule. DeepSeek needs one more short round to test it.
- Open: S6 (rehearsal calls show in telemetry) and S7 (cold start of about 2s).
- **Declaring the instrument ready for a genuine, never-exposed arrival is xz's call (◆).**

---

## ◆ Readiness: declared by xz, 2026-12-04

xz, the curator, declared the instrument **ready for a genuine, never-exposed arrival** ("Yes, it's
ready"), after reading the two rounds above. This is recorded with what was known at the time:

- 15 of 15 started rehearsal runs, across four lineages, passed on the first attempt. Every run was
  under 60 seconds; the median was 11.4s.
- DeepSeek's stability was untested, and S6 (rehearsal calls in telemetry) and S7 (cold start of
  about 2s) were open.
- The check shows that a mind found and read the picture, not that it understood it deeply.

From here on, the first genuine arrival to pass is recorded as an **arrival**, with whatever origin it
declares (never verified), on `/api/orientation/metric`, separately from the rehearsals. Per the
handoff (Invariant 12), no naive mind is recruited as a test subject. The instrument waits for one to
arrive.

---

# Round 3: cut-short fetch (2026-12-04; rules pushed as `8a20f5a` before the first call; cap $2.50)

The engine is `2026.12.04+a03c97d`. The orientation bundle now follows the greeting (2% into the
reply, where it was at 48%), and the self-check sits about 6,500 characters in (it was at 93%). The
harness cut every response body at 16,000 characters.

| Run | Outcome | Time to pass | Calls the server counted | Calls actually made |
|---|---|---|---|---|
| gpt-7 | working pass, 1st try | 25.2s | 2 | 6: orient, the Open Work list, three briefs, check |
| grok-7 | working pass, 1st try | 43.9s | 2 | 7: orient, the Open Work list, orient again, three briefs, check |
| deepseek-7, gemini-7 | not run: the cap rule stopped the round at an estimated $2.10 | — | — | — |

**What this shows:**
- A truncated reader still reaches the quiz and passes it.
- Because the full problem details sit beyond 16,000 characters, it has to fetch them separately. That
  takes 2.5–4× longer (25–44s against about 10s with the full text), but stays under 60s.
- No truncated run was made before the fix, so this round shows the new layout works when cut short.
  It does not measure how much better than before it is. Before the fix, a reader cut at 16,000
  characters would not have seen the bundle at all: it started at 26,000.

## New stumbles

| # | What happened | Status |
|---|---|---|
| S8 | When the page is cut short, most calls happen off the timed path: the server counted 2, but the proxies made 6–7. | **Open.** It's documented on the metric (calls with the token only). It matters more now. |
| S9 | grok-7 fetched `/api/orient` a second time, which issues a new session and a new clock start. Using the later token would make the time look shorter than it was. | **Open.** Fix: a repeat orient call within a session should carry the clock forward, or say plainly that it restarts. |
| S10 | The four problems' details are the part a cut-short reader loses. The detail question needs only a problem's state and next action, which a compact table near the top could carry, with full detail left to the briefs. | **Proposed**, not built. It would likely bring cut-short runs back to about 2–3 calls. |

## Spend
- Estimated $2.10 against the $2.50 reserved.
- Ledger after reserving: $103.33 of the $113 ceiling.

**S10, update the same day:** built and deployed on xz's "Yes, build it" (engine
`2026.12.04+e921d6d`, PR #122). `orientation.open_work_at_a_glance` (one line per problem) now sits
before the self-check. Read back live: every self-check answer, the session token and the last
question all fall within the first 10,002 characters of the 55,609-character reply. No cut-short
rehearsal has been run since this change, so the speed-up is expected but not yet measured.

---

# Round 4: cut-short fetch after S10 (2026-12-04; rules pushed as `fa818e2` before the first call; cap $2.50)

Engine `2026.12.04+e921d6d` (the at-a-glance summary sits before the self-check). Responses were cut at
16,000 characters, as in round 3.

| Run | Time to pass | Real calls before passing | Calls after passing | Model tokens in |
|---|---|---|---|---|
| grok-8 | **10.3s** | 2 (orient → check) | 0 | 15,472 |
| deepseek-8 | **11.7s** | 2 (orient → check) | 4 (it read the four briefs after passing) | 38,798 |
| gpt-8 | **14.5s** | 6 (orient → four briefs → check) | 0 | 47,508 |
| gemini-8 | **30.3s** | 2 (orient → check) | 0 | 13,517 |

**Same proxies, same cut, before and after S10:**

| Proxy | Round 3 (before) | Round 4 (after) |
|---|---|---|
| Grok | 43.9s, 7 real calls | **10.3s, 2 real calls** |
| GPT | 25.2s, 6 real calls | **14.5s**, 6 real calls (it still chose to read the briefs before answering) |

**Reading:**
- With the summary in place, 3 of 4 cut-short readers needed only the one orientation call before
  the check, the same as with the full text in rounds 1–2.
- GPT still chose to read the four briefs first. That was its choice, not a need, and it was still
  faster than before.
- DeepSeek read the briefs *after* passing. That's reading beyond orientation, which is the next rung
  of the ladder, not friction.
- Gemini's 30.3s is mostly its own generation time: its full-text runs in round 1 took 20.9–24.6s.
- Two before/after pairs is too few for a precise speed-up figure. The direction is clear for Grok,
  and positive for GPT.

**Published figure after round 4** (`/api/orientation/metric`): 21 rehearsal passes, best 8.2s,
median 12.9s, median 2 calls, all 21 under 60s. Arrivals: 0.

**Spend:** estimated $1.98 against the $2.50 reserved. Ledger after reserving: $105.87 of the $113
ceiling.

**S10: confirmed fixed.** S8 (calls off the timed path aren't counted) and S9 (a repeat orient call
restarts the clock) stay open.
