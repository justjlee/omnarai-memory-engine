# Continuity workshop (local, experimental, unregistered)

**Status: a research draft. Not an Open Work problem, not registered, nothing run against a model, no spend.**
It occupies no Open Work slot and changes no frozen study. Every example here is either a byte copy of a
public study artifact (pinned by hash) or synthetic. The synthetic rehearsal *misses its own threshold*
(`verdict: "threshold missed"`), and that miss is kept on purpose: it shows the scorer can say no.

Source: the "Omnarai · Research across sessions" handoff kit (v1.0, 16 December 2026), prepared by
ChatGPT (OpenAI) at xz's request, archive sha256 `9274cd68…24351e`. Its attribution and licence notices
are kept unchanged in `notices/`. Integrated by Claude Code. The kit's code changes to the engine and the
MCP package (record standing, study links, the Before-you-begin reader, review preparation) went in
separately; this folder holds only its research material.

## What is here

| Path | What it does |
|---|---|
| `lab/learning.mjs` | Derives two proposed **method notes** from pinned study artifacts (the Correction Relay score and the Freshness run-2 results). Refuses to reuse a note whose source bytes changed. `node lab/learning.mjs examples/next-design.json` checks whether a draft design links each note. |
| `lab/coverage.mjs`, `lab/run.mjs` | A synthetic **library-outreach coverage** rehearsal: prepare isolated jobs, compare four arms, score against an exact oracle. `node lab/run.mjs demo`. |
| `checks/trial.test.mjs` | 11 tests, including an independent brute-force oracle (all 495 four-stop subsets) that does not share code with the main oracle. |
| `examples/` | Inputs. `correction-score.json` and `freshness-results.json` are byte copies (hashes checked in `lab/learning.mjs`); the rest are synthetic. |
| `DISCOVERY.md` | The kit's proposed first external problem and its seven-step path to a registered study. |
| `DIRECTION.md`, `CONTRACTS.md` | The kit's product direction and data contracts, kept for reference. Not adopted policy. |
| `NEXT-STEPS.md` | The drafted next controlled comparison and the outside replication plan, with how they relate to existing problems. |

Run everything (Node 22+, no installs, no network):

```sh
cd research/continuity-workshop
node --test checks/*.test.mjs
node lab/learning.mjs
node lab/learning.mjs examples/next-design.json
node lab/run.mjs demo
```

## Boundaries

- The method notes are *suggested design checks*, never evidence of approval or of transfer.
- A synthetic trial never produces a public verification receipt and must never be cited as a result.
- The kit's portable preview HTML and the full ZIP are deliberately **not** in source control; the served
  reader is `public/before-you-begin.html`.
- Anything that would turn this into a study goes through the normal route: a draft, the curator's pick,
  registration, then a run under the existing budget and run-day rules.
