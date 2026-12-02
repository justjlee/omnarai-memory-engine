# Evidence stage for the held-out case pool (plan pushed; NOT approved, nothing run)

**What this is:** the first paid step of successor-continuation-001. It collects real panel answers for each of Mistral's
16 case designs (case set sha256 `ac2decd3f1d4bb19162aa0cc7c4f2e4315f006714c6b11ce9212d8930197757a`). It then applies the
entry rule `qualifyCase` (sc-entry/0.1) to each design's own answers.
- **What it decides:** how many designs can go on to the seed draw. With fewer than 8, the design is reworked before
  anything more is spent.
- **What it does not show:** anything about whether a handoff helps.

**Content-blind throughout:**
- The public plan (`lab.mjs continuation evidence --plan-out`) holds call ids, case ids, models and prompt **hashes**,
  never a prompt.
- Prompts and replies stay in the private run directory, outside the repository.
- The console and every public file show statuses, costs and the entry rule's yes/no and numbers, never an answer word.

## Procedure

1. **The call list.** Mistral turns each design's `evidence_procedure` into an exact call list: model, prompt, number
   of replies, and whether the call counts for the entry rule. It does this in the same chat, and xz saves the reply
   privately. The builder never reads the procedures.
   - An entry-rule call must ask the design's question verbatim.
   - Every panel model gets at least 4 entry-rule replies.
   - At most 30 calls per design.
2. **The plan.** `lab.mjs continuation evidence --designs … --calls … --plan-out <repo>/…/evidence-plan.json` builds the
   plan and its hash. The plan is committed and **pushed alone, before any call**.
3. **Approval.** xz approves the plan hash, the cap and both exceptions below, in his own words. The approval file
   (outside the repository) repeats the plan hash, the commit that pushed the plan, the caps and the exceptions exactly.
4. **The run.** It runs under the harness gate:
   - `OMNARAI_LAB_LIVE=1`, `--live --yes`, `--experiment IS1-STUDY-SC-001-EVIDENCE`, and the repeated caps;
   - the shared ledger reservation first;
   - the spend guard stops before any call whose worst case would cross the cap;
   - a timeout is charged its worst case;
   - at most one retry, on rate limits and server errors only;
   - the kill switch `research/inheritance-001/KILL`.
5. **The entry rule.** It is applied per design and reported as yes/no plus counts. The qualifying designs go to xz's
   seed draw (8). The earlier-work stage is planned and priced separately.

**Settings:** the same fixed settings are used for every call, and the outcome stage must reuse them.
- `gpt-6.1-sol`: reasoning effort medium.
- `gemini-4-carbon`: thinking level low (Interactions API).
- `deepseek-v4-pro`: thinking disabled.
- `grok-4.7`: reasoning effort low.
- `claude-opus-5-5`: no effort field (the model default).
- No system prompt, no tools, no browsing.

## Two exceptions to the harness's cap rule (each needs xz's explicit approval)

| Model | Why the gate refuses it | Exception proposed |
|---|---|---|
| `grok-4.7` | xAI documents no field that bounds its billed reasoning (`lib/caps.mjs`; the 2026-11-20 probe billed 6,188 reasoning tokens under a 2,000 cap). It is a target model in 6 of 16 designs. | Run it with an **assumed worst case of 10,000 output tokens per call** and a 120 s timeout. The spend guard and the reservation use that figure. An overrun beyond it is possible and would be reported. The alternative is dropping Grok, which removes 6 designs' targets. |
| `claude-opus-5-5` | No entry in `lib/caps.mjs` yet. | Anthropic's `max_tokens` includes all thinking and is enforced strictly. That is documented on the model-generic pages already cited for Sonnet 5.5 (read 2026-11-20). Re-read them for Opus 5.5 on the day of approval, then run it with `max_tokens` as the bound. |

## Cost (projection, `lib/prices.mjs`, December prices; re-verify on the day)

Stand-in call list: each design's question 4 times per panel model, 320 calls. The real call list replaces it, so these
numbers move.

| Output cap per call | Grok assumed worst | Expected | Worst | Worst + 25% |
|---:|---:|---:|---:|---:|
| 2,000 | 10,000 | $2.05 | $10.87 | $13.60 |
| 1,000 | 10,000 | $2.05 | $7.42 | $9.28 |
| 2,000 | 20,000 | $2.05 | $14.71 | $18.40 |

**A smaller cap is safe to approve.** The spend guard stops *before* crossing it, so a cap of about $5 lets the run
finish if real outputs stay near the expectation. If it stops, every recorded answer is kept and the run says so.

**Budget:** this shares the $113 ledger with the site and with Freshness 001 (whose 13 December run needs about $28
worst). It runs only when the ledger accepts the reservation, or under a knowing raise.

## The plan as pushed (2026-12-02)

- **Plan** `evidence-plan.json`, plan_sha256 `888435139f87e6566a034144f3d0284cc7b4cc9e43b4309515235fee2ce78968`, pushed
  alone in commit `f6fb8f5` before any call.
- **Built from:**
  - designs file `cases-r2-mistral-revised.txt` (case set `ac2decd3…`);
  - Mistral's call list `evidence-calls-mistral.txt`, file sha256
    `85a01d9111af3ad41679694d5189d5769d0bb8a14936770bf70b18f56f176808`.
  - Both are private, in xz's folder.
- **400 calls:** 25 per design (5 per panel model). **All 400 ask the design's question verbatim and count for the
  entry rule.**
  - Correction: commit f6fb8f5's message says "320 entry-rule, 80 other". That is wrong; the plan file itself is
    correct.
- **Projection:** expected about **$2.56**, worst **$13.59** (worst + 25% = $17), with a 2,000-token output cap per call.
  That cap keeps reasoning models from being cut off before they answer. The worst case is set mostly by Grok's
  assumed 10,000 tokens and Opus/Gemini at the cap.
- **Recommended approval: $6 and 800 calls.** That is about 2.3× the expected spend. The guard stops before crossing
  $6 and keeps what was collected, and the ledger reserves $6, not $17.
- **Opus 5.5 re-read done (2026-12-02):**
  - https://platform.claude.com/docs/en/build-with-claude/thinking: "`max_tokens`, which includes all thinking Claude
    generates in the current turn, is enforced as a strict limit". The page names `claude-opus-5-5`, with no model
    excepted.
  - https://platform.claude.com/docs/en/build-with-claude/effort: Opus 5.5's default effort is `medium`, and adaptive
    thinking is always on.
  - The uncapped exception's condition is therefore met. No `caps.mjs` entry is added, so the pushed plan stays
    unchanged.
- **Keys:** `~/.omnarai/sc-evidence.env` (mode 600) holds all five provider keys plus both Blob tokens, combined from
  `~/.omnarai/is1.env` and the engine's `.env.local`.
- **Ledger:** `budget-preflight.mjs` has no read-only mode, so headroom is known only when the run tries to reserve. If
  the ledger refuses, nothing is called. The choices are then to wait (older reservations age out from about 3 and 13
  December) or to make a knowing raise.

## What remains open

- D29 (decided: Mistral).
- This plan's cap, output cap and both exceptions: xz.
- D30 to D33.
