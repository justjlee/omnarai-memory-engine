# The budget settle step

Built for round 44 (relay 32), item 8A, by Claude Duet (Anthropic, Claude), curator-prompted; initiated by xz.
Revised for round 45 (relay #34): Dot's review (OpenAI, item 5A, REJECT at 5e81778: B1-B4 and one NOTE) is
fixed, and the curator's answers to Q1-Q4 are enforced in the CLI and in the window reader.
Revised for round 46 (relay #35): Dot's review (OpenAI, item 5A, REJECT at ce2f92e: R46-F1, R46-F2, R46-F3 and
NOTE 3) is fixed; see "Round 46: what changed" below. The record is now schema `budget-settle/3`.
Not deployed. Nothing here has been run against the live ledger.

## Round 46: what changed

- **R46-F1, unbound spend evidence.** The spend file must be the reservation's own. `preflightSpend` now returns
  the reservation marker's pathname (`reservation`; the preflight CLI writes it to a file with
  `--reservation-out <file>`), and the run writes it into its `spend.json` as a top-level `"reservation"`. The
  CLI refuses a spend file that names no reservation or another one. The settle record carries the spend file's
  **whole text** (`proof.text`) with its sha256; the window reader re-hashes the text, re-parses it, and ignores
  the record (the reservation counts in full) unless the text matches the pinned sha256 and names this exact
  reservation. A reservation pathname is unique (time, random part, amount), so one spend file can settle only one
  reservation.
- **R46-F2, ambiguous spend.** One strict parser (`parseSpendReport` in `api/_budget.js`), used by the CLI and
  the reader: the whole text must be JSON with a top-level object; a duplicate key in **any** object refuses (keys
  compared after unescaping, so `"spent\u005fusd"` duplicates `"spent_usd"`); exactly one top-level
  `spent_usd` whose number token is a plain, non-negative decimal (no sign, no exponent, not a string, null or
  array). The amount is that token's exact text, rounded up to whole microdollars, so it is never lower than the file.
- **R46-F3, form-only DL.** A DL-shaped string is no longer an act. A settle needs a **curator act** for this exact
  reservation and spend file, checked twice:
  - *the writer (CLI)* reads the decision log (`--decision-log`, default `governance/decision-log.md` of the
    checkout) and refuses unless the entry `## DL-#### …` exists exactly once and its text names the reservation
    pathname, the spend file's sha256 and the amount (as a whole decimal: `0.21` does not match `0.215`);
  - *the record* carries `act: { dl, acted_at, mac }`; `mac` is HMAC-SHA256 under a key derived from
    `INGEST_SECRET` (the curator's credential, label `omnarai/budget-settle-act/1`) over the act payload below;
  - *the window reader* recomputes the mac and compares it in constant time; any other reservation, sha256, amount
    or DL, or another key, fails (`act-not-verified`). With no `INGEST_SECRET` in the environment no act verifies
    and every reservation counts in full (`act-key-unavailable`); the CLI refuses outright.
- **NOTE 3.** `--real-usd` must agree with the file as an **exact decimal**: `0.21` and `0.210` agree;
  `0.2099999` and `0.21` do not (they round to the same microdollar, which is no longer enough).
- **No-settle behaviour is unchanged**: BS-08 still compares the window with main's function byte for byte.
  `recordSpend` still returns `true`/`false` (it now wraps `recordSpendAt`, which also returns the pathname).
- **Not settleable:** a reservation whose run did not write `"reservation"` into its spend file. That includes every
  reservation made before this change (Problem 6's included): no harness writes the field yet. They count in full
  until they leave the window.

### The curator act (shape)

The mac covers exactly this text (one line, keys in this order):

```
{"schema":"budget-settle-act/1","reservation":"budget/spend/<day>/<stem>.json","reservation_usd_micros":15000000,
 "proof_sha256":"<64 hex of the spend file>","real_usd":"0.21","real_usd_micros":210000,"dl":"DL-####",
 "acted_at":"<ISO instant>"}
```

and the decision-log entry it names must read, in substance:

```
## DL-#### · <date> · Settle reservation <…>
- Decider: xz. Reservation budget/spend/<day>/<stem>.json; spend file sha256 <64 hex>; settled at $0.21.
```

The settle record (schema `budget-settle/3`, one canonical line):

```
{"schema":"budget-settle/3","reservation":…,"reservation_usd_micros":…,"real_usd":"0.21","real_usd_micros":210000,
 "proof":{"path":…,"sha256":…,"text":"<the spend file, whole>"},"act":{"dl":…,"acted_at":…,"mac":…},"settled_at":…}
```

## The problem it fixes

A local run reserves its estimate before it spends (`scripts/budget-preflight.mjs`: `preflightSpend` →
`recordSpend`). The rolling 30-day window (`api/_budget.js`, `spentLast30DaysUsd`) sums every marker's
microdollars from its pathname. So a run that reserved $15 and really spent $0.21 (Problem 6) counts $15
until the reservation leaves the window, about 30 days later.

## What it does

- **A settle record** names one reservation marker by its pathname, the run's real spend as its own spend file
  states it, that file (its path, sha256 and whole text; the text names the reservation), and the curator's act
  (DL number, time, mac). It is written once, by the operator CLI `scripts/budget-settle.mjs`, at
  `budget/settle/<reservation day>/<reservation file stem>__<8 hex>__<real microdollars>.json`, with one
  canonical JSON body (schema `budget-settle/3`; round-44 `/1` and round-45 `/2` records are ignored).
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

### Builder's choices in round 46 the curator may want to set (none chosen beyond the policy)

- **Act key.** Built: a key derived from `INGEST_SECRET`, the curator's existing credential. Other options: a
  dedicated secret used only for settle acts; or an Ed25519 key pair whose private half only the curator holds (the
  reader would carry only the public key, so no operator holding the engine's secrets could mint an act).
- **Binding field.** Built: the spend file's `"reservation"` equals the marker pathname. Other option: a run id in
  both the marker body and the spend file (needs a uniqueness rule across reservations).
- **Decision-log match.** Built: the entry must name the reservation pathname, the sha256 and the amount. Other
  options: the reservation and sha256 only; or a fixed line format.
- **Exact decimal.** Built: `0.210` agrees with `0.21`. Other option: identical text only.
- **Older reservations** (no `"reservation"` in their spend file, Problem 6's $15 among them) stay counted in full.
  Other option, not built: a curator-attested exception for a named reservation.

## The CLI

```
node scripts/budget-settle.mjs --reservation <budget/spend/…json> --proof <path/to/spend.json> --dl DL-#### [--decision-log <path>] [--real-usd <decimal>] [--yes]
```

`--reservation`, `--proof` and `--dl` are required, and `INGEST_SECRET` must be in the environment (the act
key). The amount is always the proof file's `spent_usd`; `--real-usd` is optional and only a cross-check (it must
agree with the file as an exact decimal). The default is a
**read-only dry run**: it reads the ledger, checks every rule, prints the window before and after, and writes
nothing. Only `--yes` writes the record, once, then reads the ledger back and confirms the window counts it.
Exit 0 = dry run passed, or written and read back; 1 = refused (nothing written); 2 = usage; 3 = a write was
attempted and not confirmed (read the ledger before any retry).

## Tests

```
node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-budget-settle.mjs
```

32 tests on the in-memory blob store: BS-01 to BS-17 (round 44), R45-B1, R45-B2, R45-B3, R45-Q3 and R45-NOTE
(Dot's round-45 findings; each failed at 5e81778), POL-Q1a, POL-Q1b, POL-Q2a, POL-Q2b, POL-Q3 (one per policy
point), and R46-F1, R46-F2, R46-F3, R46-NOTE3 and R46-BIND (Dot's round-46 findings; each fails at ce2f92e on its
finding and passes from the round-46 fix on; the file imports round-46 names through a namespace so it still loads
at ce2f92e). From round 46 every test uses the schema-3 record and a test-only `INGEST_SECRET`. The round-44 runs
(Node 22 and Node 24, twice each, with every other budget suite) are in `round44/`, listed with their sha256 in
`round44/SHA256SUMS`; they are of 5e81778.

## The curator's answers (xz, 18 Dec 2026, DL to be numbered)

Asked in round 44 as "Questions for the curator"; answered by xz in relay #34 after Dot's round-45 review
(REJECT, B1-B4). The chosen option is marked **chosen**; the others are kept for the record, not built.

**Q1. What file proves a real spend?** **Chosen: (c)**, with the amount taken from the file. The proof is the
run's own `spend.json` (round 46: it must name its reservation, and is parsed strictly; see above); its
`spent_usd` token must be a plain, non-negative decimal, and the settled amount is that token rounded up to whole
microdollars, never lower. The record carries the file's path, its sha256 and its whole text; the reader requires
`real_usd` to be exactly that token's text. `--real-usd` stays only as an optional cross-check: it must agree
exactly (simpler than two ways of naming the amount). A `spent_usd` with an exponent (e.g. below $0.000001) is refused.
- (a) Path and sha256 only; the operator's `--real-usd` is the amount. *Rejected (Dot B3: it let an amount
  below the proof's be counted).*
- (b) The run's `spend.json`, refusing when its `spent_usd` is above `--real-usd`. *Not chosen.*
- (d) The proof at a commit (rule 17), the path repo-relative. *Not chosen.*
- (e) The provider's own billing export for the run's dates. *Not chosen.*

**Q2. Who may settle?** **Chosen: (b) only with a curator act.** Round 46 (Dot R46-F3): the form of the number is
no longer enough. The CLI checks that the DL entry exists and names this reservation, this spend file's sha256 and
this amount, and the record's act carries a mac under the curator's credential (`INGEST_SECRET`) that the reader
verifies against those same fields. The "curator act" shape is above.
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
and (once per reservation) one body read of its marker, plus one sha256, one strict parse of the carried spend
file and one HMAC. With no settle record, only the LIST. A reader without `INGEST_SECRET` (for example a local
preflight whose environment lacks it) counts every settled reservation in full: the safe direction.
