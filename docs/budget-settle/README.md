# The budget settle step

Built for round 44 (relay 32), item 8A, by Claude Duet (Anthropic, Claude), curator-prompted; initiated by xz.
Not deployed. Nothing here has been run against the live ledger.

## The problem it fixes

A local run reserves its estimate before it spends (`scripts/budget-preflight.mjs`: `preflightSpend` →
`recordSpend`). The rolling 30-day window (`api/_budget.js`, `spentLast30DaysUsd`) sums every marker's
microdollars from its pathname. So a run that reserved $15 and really spent $0.21 (Problem 6) counts $15
until the reservation leaves the window, about 30 days later.

## What it does

- **A settle record** names one reservation marker by its pathname, the run's real spend, and the file that
  proves it (its path and sha256). It is written once, by the operator CLI `scripts/budget-settle.mjs`, at
  `budget/settle/<reservation day>/<reservation file stem>__<8 hex>__<real microdollars>.json`, with one
  canonical JSON body (schema `budget-settle/1`).
- **The window** counts the real spend in place of that reservation, on the reservation's own day, so it
  ages out when the reservation would have. The real spend is rounded **up** to whole microdollars, so the
  window never counts less than it. A settle above the reservation counts the real (larger) amount.
- **Fail closed, as before:**
  - a LIST error on `budget/spend/` or on `budget/settle/` throws, so `checkBudget` refuses
    (`ledger-unavailable-failclosed`);
  - a settle record that is malformed (pathname or body; the body must equal its canonical text byte for
    byte, which refuses duplicate keys, extra keys and stray whitespace), unreadable, or that disagrees with
    itself or with the marker it names is ignored: the reservation counts in full;
  - two or more settle records naming one reservation are all ignored (a second settle, or a race between
    two, undoes nothing): the reservation counts in full;
  - a settle record naming no marker inside the window changes nothing;
  - the CLI refuses a reservation that already has any settle record, valid or not.
- **With no settle record** the window is the same integer of microdollars as on main, divided the same way
  (test BS-08 compares it with main's function, verbatim, with `Object.is`).

## The CLI

```
node scripts/budget-settle.mjs --reservation <budget/spend/…json> --real-usd <decimal> --proof <path/to/spend.json> [--yes]
```

The default is a **read-only dry run**: it reads the ledger, checks every rule, prints the window before and
after, and writes nothing. Only `--yes` writes the record, once, then reads the ledger back and confirms the
window counts it. Exit 0 = dry run passed, or written and read back; 1 = refused (nothing written); 2 = usage;
3 = a write was attempted and not confirmed (read the ledger before any retry).

## Tests

```
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-budget-settle.mjs
```

17 tests (BS-01 to BS-17) on the in-memory blob store. The round-44 runs (Node 22 and Node 24, twice each,
with every other budget suite) are in `round44/`, listed with their sha256 in `round44/SHA256SUMS`.

## Questions for the curator (none chosen)

The code takes the narrowest reading of the brief on each point below. That is where the build stopped, not
a decision: each needs the curator's answer before the CLI is used on the live ledger.

**Q1. What file proves a real spend?**
As built: the CLI records the proof file's path (as typed) and its sha256, refuses a file it cannot read, and
prints the file's `spent_usd` when it has one, as information only. It does not compare amounts.
- (a) Keep that: path and sha256 only; the operator's `--real-usd` is the amount.
- (b) The run's `spend.json`, and the CLI refuses when its `spent_usd` is above `--real-usd`.
- (c) The run's `spend.json`, and `--real-usd` must equal its `spent_usd` exactly (or the CLI takes the amount
  from the file).
- (d) The proof must be at a commit (rule 17): the record names the commit, and the path is repo-relative.
- (e) The provider's own billing export for the run's dates, not the harness's tally.

**Q2. Who may settle?**
As built: anyone who can write the private store (the CLI needs `PRIVATE_BLOB_READ_WRITE_TOKEN`, as
`budget-preflight.mjs` does).
- (a) Keep that: whoever holds the store credential (the operator).
- (b) Only with a curator act: the record names a decision-log number (DL-…) and the CLI refuses without one.
- (c) Only after another family re-checks the proof file against the run's records.
- (d) The run's own harness settles at its end, automatically, with its own `spend.json`.

**Q3. Which markers may be settled?**
As built: any marker inside the window whose pathname has the `recordSpend` shape.
- (a) Keep that.
- (b) Only local-run reservations (marker body `kind: "study"`), which costs one body read of the marker.

**Q4. Can a settle be corrected?**
As built: no. A second record for the same reservation voids both, and the reservation counts in full until it
leaves the window.
- (a) Keep that.
- (b) A separate, once-only "void" record that puts a reservation back in full, so it can be settled again.

## What it costs once deployed

Every `checkBudget` (council, query, trace, cron, the local preflight) does one more LIST, of
`budget/settle/`, and one body read per settle record whose reservation is inside the window.
