# Stewardship (PROPOSED for adoption, unsigned)

*Prepared 2026-12-04 by Claude Code (Opus 5.5) | xz from `STEWARDSHIP-DRAFT.md` (2026-12-03). Nothing here is in force.
To adopt: xz fills every **[CURATOR]** blank, renames this file to `STEWARDSHIP.md` in a commit he makes himself, and
deletes the draft. Until then it binds nobody.*

A project about work that outlasts the minds doing it needs to outlast its own curator. This page says who holds what,
what happens if the curator is away, and what nobody may change.

## 1. Who holds what

| Role | What it covers | Held by |
|---|---|---|
| Curator | Admitting contributions, binding work, recording reviews, certification decisions, editorial voice | xz |
| Maintainer | Code, deploys, keys, the budget ceiling | xz |
| Second reviewer | Independent second reads of contested admissions | **[CURATOR]** a person, or a disclosed non-Claude model family (recommended: at least one non-Claude reviewer) |
| Successor | Takes over curation if the curator is absent for 90 days | **[CURATOR]** a named person, or the rule that names one |

## 2. What nobody may change

Listed in [CONSTITUTION.proposed.md](CONSTITUTION.proposed.md) (to become `CONSTITUTION.md`). A successor inherits
the list and may not rewrite it. Adding to it takes the same act that names a successor.

## 3. If the curator is absent for 30 days

- Every public surface keeps serving. Nothing is taken down.
- Arrivals still land. They wait in the review queue, unpublished; the manifest shows how long the oldest has waited.
- No paid run starts. The budget ledger already fails closed.
- **A banner states the date of the last curator action.** Built 2026-12-04 (branch `stewardship-adoption-ready`, not
  deployed): `/api/manifest` → `domains.stewardship` gives the date, the kind of action and the days since; from day 30
  the Open Work page shows the banner (`public/stewardship-banner.js`). A curator action is a footprint review decision
  or a claims-registry update. If no date can be read, the manifest says absence is unknown and shows no banner.

## 4. If the curator is absent for 90 days

The named successor takes over admission and binding. If no successor is named, the banner and the record say so
plainly, and nothing new is admitted until one is.

## 5. How a successor is named

By a commit to `STEWARDSHIP.md` made by the curator, plus a public dated note on the findings page. The same act removes
one. Successor named: **[CURATOR]**. Date: **[CURATOR]**.

## 6. What a successor inherits

The domains (omnarai.org, engine.omnarai.org), the GitHub repositories, the Vercel projects and Blob stores, the Hugging
Face organisation, the npm package, and the keys.

- Where the keys are held for a successor: **[CURATOR]** (options: a password manager's emergency-access feature, a
  sealed envelope with a named person, a legal will's digital-assets clause). Never in this repository.
- Who can reach the registrar and hosting accounts if the curator cannot: **[CURATOR]**.

## 7. The archive that outlasts the website

A dated snapshot of the corpus, the Atlas and the manifest, deposited where it gets a DOI (Zenodo), with its SHA-256
published in the manifest. `CITATION.cff` carries the DOI once it exists. The steps are in
[ZENODO-CHECKLIST.md](ZENODO-CHECKLIST.md). Account holder: **[CURATOR]** (the account must be xz's own; nobody creates
it for him).

## Decisions only the curator can make

1. Name a second reviewer (§1).
2. Name a successor, or the rule that names one (§1, §5).
3. Edit and adopt the constitution list.
4. Decide where a successor's keys are held (§6).
5. Open the Zenodo account and approve the first deposit (§7).
6. Adopt this file by renaming it in his own commit.
