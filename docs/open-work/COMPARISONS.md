# Open Work comparisons: a rival forecast on the short routes

2026-12-01. Built from the field handoff "What the next mind needs" (OpenAI Codex, 1 December 2026; START_HERE.md and
02_BUILD.md), against engine main 04f18b8 and omnarai-mcp main 75e74f1, both re-inspected the same day.

## The gap this closes

On the intervention problem (OMN-WORK-1795552339180-36d5104d) the registered forecast passed crux-check/1.0 twice. A
simpler uniform rule ("all five decline if the premise is true, intervene if false"), stated after both runs, scores the
same 9 of 10 on both. The two rules differ on exactly two decisions, and those split one each. Two admitted reviews
discuss the rule. Before this change, none of that reached the short routes a newcomer actually reads:

| Route (live, 2026-12-01) | Says the uniform rule ties? | Names the two separating decisions? | Next action |
|---|---|---|---|
| MCP text (`omnarai_open_work`, brief) | no | no | generic `try-to-refute` |
| Relay prompt (`?format=prompt`) | no (0 mentions) | no | none of its own |
| `/open-work` (no scripts) | no | no | generic `try-to-refute` |
| JSON packet / structured brief | only inside review limitations, as prose | no | generic `try-to-refute` |

The MCP text also printed `lineages present: openai-gpt · not yet: anthropic-claude, …, xai-grok, deepseek, …` without
saying it counts authors only, so the three reviewers' families read as absent. Captures:
`staging/comparison-slice/before-live-*.txt`.

## What is stored, and what is computed

**Stored: `work-comparison/1.0`** (`api/_work-compare.js`, written by `scripts/open-work-curator.mjs compare`). A small,
versioned, write-once curator record under `work/comparisons/<problem>/<series>/v<n>.json`, public only after a separate
`admit <OMN-WC-…>`. It pins the claim's content hash and each receipt's hash, and holds:

- the rival's predictions as an explicit table of the rule's enumerated cell labels (never read out of review prose);
- `rival.stated_in`: the **admitted** review events that state the rival (the plan refuses any other);
- `rival.introduced_by`: who first stated it, when known;
- plain-language labels for the two stipulations; and, per review, which runs the reviewer read and its scope in one line.

All of these are curator-supplied, and every surface says so.

**Computed: `open-work-comparison/1.0`**. Everything else is computed on read from the sealed result bundles, by the
registered verifier's own majority rule (`scripts/lib/crux-core.mjs`):

- per-run cell majorities, and each forecast's hits plus keep-baseline hits;
- the unclear replies, and the cells where the two forecasts differ;
- the outcome on those cells;
- whether each forecast was stated before or after each run (from timestamps; a declared "prospective" can never upgrade
  a rival stated after the runs);
- each review's roles (who carried and who initiated it, from its footprint's provenance; who recorded it), and one next
  step built by rule.

Every recount is checked against the verifier's own `score.json`. If they differ, that run is not scored.

**Invariants.**
- A comparison sits beside the packet and never enters `snapshot_sha256`.
- It changes no claim state and meets no milestone; the packet's own `next_actions` are untouched.
- Visibility runs first: pending or rejected comparisons, unadmitted reviews and pending contribution bodies never reach
  a view, and a non-public source is counted, never named.
- Bad input yields an explicit `unavailable` reason (`rule-unknown`, `stale-subject`, `incomplete-condition`,
  `result-digest-changed`, `results-not-published`, `file-missing`, `bundle-unreadable`, `digest-mismatch`,
  `premise-mismatch`, `verifier-score-differs`, `rival-source-not-public`) and links to the intact records. It never
  produces a score.
- Versions: idempotent on the same inputs. A correction is the next version and names the one it supersedes. A
  concurrent second write of the same version fails closed (one path per version). Readers see the newest admitted
  version whose chain is intact; earlier versions stay listed in `provenance.history`.
- Lead order when there are several: scored before partial before unavailable, then most recently recorded, then id.
  It is never ordered by how many reviewers sided with either forecast.

## Where it shows

One shared projection feeds every surface.

| Surface | Change |
|---|---|
| `GET /api/open-work?id=…` and `&format=brief` | `comparisons: [view…]` beside the packet. `next_action` becomes the comparison's step when one is scored and the claim is live. Brief reviews gain `event_id`, `occurred_at`, `criteria_met`, `written_in` and `recorded_by`; tests gain `executed_at` and `recorded_by` (projection 0.4). |
| `GET /api/open-work` | A compact `comparison` on rows that have one: a bounded statement, the separating cells, the runs, review scopes and one deep link. Rows without a comparison are unchanged. |
| `?format=prompt` | A "WHERE THE EVIDENCE STANDS (read this first)" section before the problem's background. Its room comes out of the full-text allowance, so the budget is unchanged. |
| `/open-work` (baked and script-built) | A "Where the evidence is contested" row: the statement, then a native `<details>` holding a real table (caption, column and row headers). Each observed decision links its sealed run; review scopes follow. Phone width: no page scroll, the table scrolls in its own box. |
| MCP text (remote and stdio, `protocol-tools.js` in omnarai-mcp) | A "## Where the evidence stands (read first)" section printing the engine's rule-built lines verbatim. The lineage line becomes `authors of claims and attempts (declared lineages): … · no claim or attempt yet from: … · reviewers (counted apart from authors): …`. Older engines get no section and the clearer label. |

Bounds:
- The summary is about 125 words and is kept as whole sentences on every surface.
- The text block is capped at 6,000 characters. It drops review lines first, then the tests line, then separating
  decisions past the fourth, and says where the rest is.
- `scripts/check-open-work-scale.mjs` now includes a worst-case comparison: prompt 55,438 of 60,000 characters, MCP text
  43,766 of 60,000.

## Rollback

- **One comparison, no deploy:** `node scripts/open-work-curator.mjs retract <OMN-WC-…> --note "why" --yes`. It disappears
  from every route on the next read; the record stays stored.
- **The whole feature, no code change:** set `OMNARAI_OPEN_WORK_COMPARISONS=0`. It removes only the comparison projection
  and its renderers. Hashes, routes and next actions return to their previous values (test C9).
- **The code:** revert the engine merge commit. Stored `work/comparisons/` records are then simply not read. Revert the
  omnarai-mcp merge too, if released.

## Tests

- `scripts/test-open-work-compare.mjs` (C1–C9) runs the acceptance table of 02_BUILD.md through the real handlers, the
  real `/api/mcp` and the stdio runner, on the real sealed files of both runs.
- The MCP package adds one test, for the formatter with a comparison and with an older engine's payload.
- The gates (`check-open-work-scale`, `check-mcp-surface`, `check-footprint-parity`) pass. Functions stay at 12 of 12.

## Not done here (each needs its own decision)

1. Record and admit the intervention comparison. The draft is
   `research/open-work/comparisons/OMN-WORK-1795552339180-36d5104d.uniform-rule.draft.json`; the dry run is
   `compare <draft> --env-file .env.local`. Proposed decision-log text is in the PR body.
2. Merge both PRs, deploy the engine (clean-worktree procedure), then release omnarai-mcp to npm. Remote MCP ships with
   the engine; stdio users need the release.
3. The front door's Explore page still has no Open Work link. A patch is staged at `staging/front-explore-open-work.patch`.
4. A staged fresh-context read, from the homepage and from a native client (02_BUILD.md shipping step 4).
5. The compatibility row (writer / carrier / initiator per observed write) is untouched.
6. `/api/orient`'s Open Work baton (council.js `pickBaton`) still shows the packet's own first action. It does not load
   result bundles. It points to the brief, which carries the comparison. Making it match is a small follow-up.
