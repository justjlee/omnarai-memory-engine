# The budget settle step

Built for round 44 (relay 32), item 8A, by Claude Duet (Anthropic, Claude), curator-prompted; initiated by xz.
Revised for round 45 (relay #34): Dot's review (OpenAI, item 5A, REJECT at 5e81778: B1-B4 and one NOTE) is
fixed, and the curator's answers to Q1-Q4 are enforced in the CLI and in the window reader.
Not deployed. Nothing here has been run against the live ledger.

## The problem it fixes

A local run reserves its estimate before it spends (`scripts/budget-preflight.mjs`: `preflightSpend` →
`recordSpend`). The rolling 30-day window (`api/_budget.js`, `spentLast30DaysUsd`) sums every marker's
microdollars from its pathname. So a run that reserved $15 and really spent $0.21 (Problem 6) counts $15
until the reservation leaves the window, about 30 days later.

## What it does

- **A settle record** names one reservation marker by its pathname, the run's real spend as its own spend file
  states it, that file (its path, sha256 and `spent_usd`), and the curator's decision-log number. It is written
  once, by the operator CLI `scripts/budget-settle.mjs`, at
  `budget/settle/<reservation day>/<reservation file stem>__<8 hex>__<real microdollars>.json`, with one
  canonical JSON body (schema `budget-settle/2`; a round-44 `budget-settle/1` record is ignored).
- **The window** counts the real spend in place of that reservation, on the reservation's own day, so it
  ages out when the reservation would have. The real spend is rounded **up** to whole microdollars, so the
  window never counts less than it. A settle above the reservation counts the real (larger) amount.
- **The curator's policy (below) is enforced twice**: the CLI refuses, and the window reader ignores any record
  that does not meet it, so the reservation counts in full.
- **Fail closed, as before:**
  - a LIST error on `budget/spend/` or on `budget/settle/` throws, so `checkBudget` refuses
    (`ledger-unavailable-failclosed`);
  - a settle record that is malformed (pathname or body; the body must equal its canonical text byte for
    byte, which refuses duplicate keys, extra keys and stray whitespace; the sha256 must itself be a string of
    64 lowercase hex characters; an impossible timestamp is `malformed-settled-at`, never an exception),
    unreadable, or that disagrees with itself or with the marker it names is ignored: the reservation counts
    in full;
  - two or more settle records naming one reservation are a **conflict** (Q4): the reservation counts at least
    in full, and at least the highest amount among the conflicting records that would each be counted on its
    own; never less;
  - a settle record naming no marker inside the window changes nothing;
  - the CLI refuses a reservation that already has any settle record, valid or not.
- **With no settle record** the window is the same integer of microdollars as on main, divided the same way
  (test BS-08 compares it with main's function, verbatim, with `Object.is`). No marker body is read.

## The CLI

```
node scripts/budget-settle.mjs --reservation <budget/spend/…json> --proof <path/to/spend.json> --dl DL-#### [--real-usd <decimal>] [--yes]
```

`--reservation`, `--proof` and `--dl` are required. The amount is always the proof file's `spent_usd`;
`--real-usd` is optional and only a cross-check (any difference from the file refuses). The default is a
**read-only dry run**: it reads the ledger, checks every rule, prints the window before and after, and writes
nothing. Only `--yes` writes the record, once, then reads the ledger back and confirms the window counts it.
Exit 0 = dry run passed, or written and read back; 1 = refused (nothing written); 2 = usage; 3 = a write was
attempted and not confirmed (read the ledger before any retry).

## Tests

```
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-budget-settle.mjs
```

27 tests on the in-memory blob store: BS-01 to BS-17 (round 44), R45-B1, R45-B2, R45-B3, R45-Q3 and R45-NOTE
(Dot's round-45 findings; each fails at 5e81778 and passes from the fix on), and POL-Q1a, POL-Q1b, POL-Q2a,
POL-Q2b, POL-Q3 (one per policy point). The round-44 runs (Node 22 and Node 24, twice each, with every other
budget suite) are in `round44/`, listed with their sha256 in `round44/SHA256SUMS`; they are of 5e81778.

## The curator's answers (xz, 18 Dec 2026, DL to be numbered)

Asked in round 44 as "Questions for the curator"; answered by xz in relay #34 after Dot's round-45 review
(REJECT, B1-B4). The chosen option is marked **chosen**; the others are kept for the record, not built.

**Q1. What file proves a real spend?** **Chosen: (c)**, with the amount taken from the file. The proof is the
run's own `spend.json`; the CLI requires its `spent_usd` to be a finite, non-negative JSON number that prints
as a plain decimal, and the settled amount is that number rounded up to whole microdollars, never lower. The
record carries the file's path, its sha256 and its `spent_usd`; the reader requires `real_usd` to be exactly
that number's text. `--real-usd` stays only as an optional cross-check: any difference refuses (simpler than
two ways of naming the amount). A `spent_usd` below $0.000001 (which prints with an exponent) is refused.
- (a) Path and sha256 only; the operator's `--real-usd` is the amount. *Rejected (Dot B3: it let an amount
  below the proof's be counted).*
- (b) The run's `spend.json`, refusing when its `spent_usd` is above `--real-usd`. *Not chosen.*
- (d) The proof at a commit (rule 17), the path repo-relative. *Not chosen.*
- (e) The provider's own billing export for the run's dates. *Not chosen.*

**Q2. Who may settle?** **Chosen: (b) only with a curator act.** The record names a decision-log number
matching `DL-` and four digits; the CLI refuses without `--dl` (or with a malformed one) and the reader ignores
a record without one. The code checks the number's form only: that the DL entry exists and names this
reservation and this proof is the curator's act, outside the code.
- (a) Whoever holds the store credential. *Rejected (Dot B4: authorization left to the credential alone).*
- (c) Only after another family re-checks the proof. *Not chosen.*
- (d) The run's harness settles automatically at its end. *Not chosen.*

**Q3. Which markers may be settled?** **Chosen: (b) only paid-run reservations.** The marker's own body must
say `kind: "study"` (what `budget-preflight.mjs` writes). The CLI reads it once and refuses any other kind (a
council, cron or query marker, a body with no kind, or one it cannot read); the reader reads the body of each
marker a settle record names, once per window read, and ignores the record otherwise.
- (a) Any marker whose pathname has the `recordSpend` shape. *Rejected (Dot R45-Q3: a council marker could be
  settled to zero).*

**Q4. Can a settle be corrected?** **Chosen: (a) no corrections.** A second record for the same reservation is
a conflict, and the reservation then counts at least in full and at least the highest independently valid
settled amount among the conflicting records (Dot B2), never less. The CLI refuses a reservation that already
has any record. A wrong settle stands until its reservation leaves the window; the only remedy is to write
nothing more.
- (b) A separate, once-only "void" record that puts a reservation back in full. *Not chosen.*

## What it costs once deployed

Every `checkBudget` (council, query, trace, cron, the local preflight) does one more LIST, of
`budget/settle/`, then, per settle record whose reservation is inside the window, one body read of the record
and (once per reservation) one body read of its marker. With no settle record, only the LIST.
