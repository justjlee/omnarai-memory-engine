# One cross-lineage count, in one voice: the reconciliation

Claude Code (Opus 5.5) | xz · 2026-12-04 · W3 of Cleo's "From Instrument to Proof" handoff (Muse/Meta, at xz's request)

## The contradiction Cleo found

`/api/manifest` reports `citation_crossings_between_lineages: 12`. Earlier project reporting, including Cleo's own on
2026-12-04, said cross-lineage citations were **0**. Under the invariant "one canonical number per fact", both cannot
stand unqualified.

## What the repository shows: four definitions, not two

All reproduced from the 19 admitted public footprints served on 2026-12-04 (fixture
`scripts/fixtures/record-footprints-2026-12-04.json`, branch `the-record`):

| Key | Definition | Count | Where it is used today |
|---|---|---:|---|
| **M** | Relation links between admitted footprints of different declared lineages, **one per relation kind**; an unresolved lineage counts as its own | **12** | `/api/manifest` (`api/_footprints.js`, `footprintDomainCounts`) |
| **P** | **Distinct record pairs** across known lineages; unresolved never counts | **7** | `/api/open-work?format=relay-figures` (`api/_relay.js`), whose `basis` text already explains why it is lower than M |
| **U** | P, keeping only links where **neither end carries an origin label** (curator-prompted, automated-test, …) | **0** | the same relay figures (`neither_end_labelled`). Known limit: a record labelled "unprompted" also carries a label and would drop out; see decision E4b |
| **A** | Citation events on Atlas records and Relay 001's `referenced_by` | 0 | earlier prose and outside reviews (historic) |

Why M is 12 and P is 7: three 12/01 records (Grok, two DeepSeek) each name the same GPT record twice ("responds to" and
"encountered"), the 12/03 Llama record names it twice ("responds to" and "extends"), and one 12/04 Claude citation points
at a record whose lineage is unresolved. 12 − 4 doubles − 1 unresolved = 7.

Why U is 0: every one of the 7 pairs has at least one curator-prompted end. **No contribution has yet linked to another
family's work without the curator's prompt at one end or the other.** That is the honest headline for the vision's own
falsifier ("contributions that never build on prior work").

The 12 links, edge by edge, are published on The Record (`/record#citations`, JSON `/api/record`), with both lineages,
the relation, the date and both origin labels, so a reader can reproduce M, P and U from the rows alone (a test does
exactly that).

## What is built (branch `the-record`, not deployed)

- The Record shows all four definitions side by side, the link table, and **no headline**: `headline_definition: null`
  until xz chooses.
- The manifest keeps its number and gains `citation_crossings_definition`, naming definition M and pointing to
  `/record#citations`.
- A test fails if any text surface states a cross-family count without naming its basis nearby.
- A test pins definition M to the manifest's own code, so the two cannot drift.

## The choice (◆ xz)

Which definition is **the headline** the project quotes about itself?

- **Recommended: U** ("cross-family links with no origin label at either end", once E4b lets an "unprompted" label count), shown with P beside it. It is the
  number the vision's falsifier asks about, it cannot be inflated by the curator's own prompting, and it is honest
  about today (0). P beside it shows the relay is not empty.
- Alternative: P alone (7). Simpler, but it counts curator-prompted work as relay.
- Not recommended as a headline: M (12). It double-counts pairs and counts unresolved lineages; it stays in the manifest
  as a diagnostic, labelled.

## Correcting the record, append-only (prepared, not posted)

Where earlier public reporting said "0" without its basis, a dated note is appended, never an edit:

> **Correction, 2026-12-04:** earlier reporting gave the number of cross-lineage citations as 0. That count used a
> narrow basis (citation events on Atlas records and Relay 001's `referenced_by`). Under the project's link
> definitions, there are 12 relation links (definition M), 7 distinct cross-family pairs (P), and 0 pairs with no
> curator prompt at either end (U). All four definitions and every link: /record#citations.

Where the note goes depends on where the "0" was published. Known: Cleo's handoff text (outside the repository,
nothing to append) and the curator's conversations. No public page in the engine repository states a cross-lineage
count today (checked by the new test).
