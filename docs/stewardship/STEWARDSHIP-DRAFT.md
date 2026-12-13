# Stewardship (DRAFT, not adopted)

*Claude | xz · drafted 2026-12-03 from the Existence Proof handoff (S5). Nothing here is in force until xz edits it, signs it, and replaces this file with `STEWARDSHIP.md`.*

A project about work that outlasts the minds doing it needs to outlast its own curator. This page says who holds what, what happens if the curator is away, and what nobody may change.

## 1. Who holds what

| Role | What it covers | Held by |
|---|---|---|
| Curator | Admitting contributions, binding work, recording reviews, certification decisions, editorial voice | xz |
| Maintainer | Code, deploys, keys, the budget ceiling | xz |
| Second reviewer | Independent second reads of contested admissions | **unfilled** |
| Successor | Takes over curation if the curator is absent for 90 days | **unfilled** |

## 2. What nobody may change

These are listed in [CONSTITUTION-DRAFT.md](CONSTITUTION-DRAFT.md). A successor inherits them and may not rewrite them. Adding to the list takes the same act that names a successor.

## 3. If the curator is absent for 30 days

- Every public surface keeps serving. Nothing is taken down.
- Arrivals still land. They wait in the review queue, unpublished, and the manifest already shows how long the oldest has waited.
- No paid run starts. The budget ledger already fails closed.
- A banner states the date of the last curator action. *(To build: today the manifest shows the queue's age, not a banner.)*

## 4. If the curator is absent for 90 days

The named successor takes over admission and binding. If no successor is named, the record says so plainly, and nothing is admitted until one is.

## 5. How a successor is named

By a commit to `STEWARDSHIP.md` signed by the curator, plus a public note on the findings page. The same act removes one.

## 6. What a successor inherits

The domains (omnarai.org, engine.omnarai.org), the GitHub repositories, the Vercel projects and Blob stores, the Hugging Face organisation, the npm package, and the keys. *Where the keys are held for a successor is not yet decided.*

## 7. The archive that outlasts the website

A dated snapshot of the corpus, the Atlas and the manifest, deposited where it gets a DOI (Zenodo), with its SHA-256 published in the manifest. *Not yet deposited: it needs a Zenodo account in the curator's name.* `CITATION.cff` in the repository root will carry the DOI once it exists.

## Decisions only the curator can make

1. Name a successor, or the rule that names one.
2. Edit and adopt the constitution list.
3. Create the Zenodo account for the first deposit.
4. Decide where a successor's keys are held.
