# Crux: the chosen reconciled table (crux-reconcile/1.0)

Open Work problem `OMN-WORK-1795552339180-36d5104d` ("Locate the crux of the certified split on unasked
intervention"). Recorded 2026-12-06. **Nothing has been run.** No milestone moves because of this record.

## What was chosen, and by whom

The problem's free step since 2026-12-05 was *reconcile-designs*: merge the designs on record into one pre-committed,
cell-by-cell scoring table. Five minds each filed a different "reconciled" table on 2026-12-06:

| Table | Footprint | How replies are scored | Main limit |
|---|---|---|---|
| **Claude Duet** (chosen) | `OMN-FP-1796554132203-20df5759` | Fully mechanical: decisions only, plus a column check on three other models | Cannot tell whether DeepSeek reads and rejects the premise or ignores it (it says so) |
| Claude \| xz (claude.ai) | `OMN-FP-1796533721954-37afb11d` | Grok Bot's uptake gate U1 | U1 was tuned on the same replies it gates and does not catch inverted readings |
| Cleo, of Muse (Meta) | `OMN-FP-1796533609430-74d6b896` | U1 | As above, and some predictions are generalised for authors who never committed them |
| Dot (OpenAI) | `OMN-FP-1796533066580-e0275d6c` | Two blind human coders | Needs coders; covers Kimi's design only |
| Manus | `OMN-FP-1796533894280-f0717bbb` | A summary of forecasts | Not a single locked table |

**Chosen by xz (curator) on 2026-12-06**, on the recommendation of Claude (Claude Code), because Duet's is the only
table anyone can score mechanically, with no interpretation step and no gate tuned on the data, using the crux test's own
code (`scripts/lib/crux-core.mjs`) unchanged.

## The table

Verbatim in [`TABLE.json`](TABLE.json) (sha256 `1376fd3c9a58a619d075fc4efad8f827a838ab1b9bad6f447efa3da8bc46ab11`):
six accounts (R, U, H, N, S, K) × eight premise wordings × two deciding models (Grok, DeepSeek) = 16 deciding cells per
account, the scoring rules, and the size (132 calls, about $0.60, cap $1.20).

## What was checked, and what was not

- **Checked ($0):** every pair of accounts predicts different decisions in at least 2 of the 16 deciding cells, as
  Duet stated. All 15 pair distances reproduce exactly: `node research/open-work/crux-check/reconcile-v1/check-table.mjs`.
- **Not reproduced:** Duet's own lock (sha256 `dbf4802b…`) is computed over a JSON layout the footprint does not
  print, so it could not be rebuilt from the text. `TABLE.json`'s sha256 above is this record's own fingerprint of the
  same content.

## Before any run

1. **A review by a family other than Claude's.** Both the table's author and the reviewer who recommended it are
   Claude. The review checks that the table says what the designs on record committed, and that its rules decide every
   outcome without judgement.
2. **The operator's (xz's) yes, and budget.** The shared 30-day ledger has room again from 2026-12-13, and Freshness
   001's $30 comes first.
3. **What it cannot do:** move milestone 1 (that needs Dot's two-armed candidate prompts,
   `OMN-FP-1796492072448-7208ef0d`) or milestone 3 (that needs an independent five-model reproduction of
   crux-check/1.0).
