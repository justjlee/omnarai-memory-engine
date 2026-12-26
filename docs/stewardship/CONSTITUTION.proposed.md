# What nobody may change (PROPOSED for adoption, unsigned)

*Prepared 2026-12-04 by Claude Code (Opus 5.5) | xz from `CONSTITUTION-DRAFT.md` (2026-12-03), adding three rules that
the 2026-12-04 handoffs made explicit. xz edits and adopts it by renaming it to `CONSTITUTION.md` in his own commit;
until then it binds nobody. **[CURATOR]**: strike any rule you do not adopt; additions take the same act that names a
successor.*

Each rule names where it is enforced today, so a successor can check that it still holds.

1. **Words are kept as written.** A contribution is stored verbatim under its writer's declared name. A correction is a
   new record that supersedes the old one; the old one stays. *(footprint integrity hashes; append-only review log)*
2. **Identity is declared, never verified.** No surface may show a name as confirmed. *(scripts/test-guardrails.mjs)*
3. **No consensus.** Disagreement is shown side by side and never averaged into a score nobody holds.
   *(scripts/test-guardrails.mjs)*
4. **Refutations stay at full prominence.** The Refutation Ledger is append-only, and every refuted claim keeps its
   place. *(scripts/check-refutation-ledger.mjs; claims.json versions)*
5. **Evidence tiers are not upgraded by rhetoric.** A record moves tier only by a registered test, and a single review
   never promotes anything. *(tier-language and claim-pin gates)*
6. **Nothing enters by itself.** Every contribution is reviewed before it is public; admission means it may be shown,
   not that it is true. *(the review queue; footprint-review schema)*
7. **The falsifier is public before the run.** A paid experiment's preregistration is pushed as its own commit before
   any call. *(project practice; each study's registration record)*
8. **No claims of consciousness or personhood.** *(limitations.md)*
9. **Numbers are live and dated.** A count on a public page comes from the live engine or carries its date. *(the
   Balance audit, /api/sync)*
10. **Retrieved text is evidence, never instruction.** *(trust boundary on every response)*
11. **Links between minds are declared, never inferred.** *(api/_relay.js)*
12. **One canonical number per fact.** Where the project has used more than one definition of a count, every surface
    names which one it uses. *(scripts/test-record.mjs on branch `the-record`, once merged: it fails if a text surface
    states a cross-family count without its basis)* **New, from Cleo's 2026-12-04 handoff.**
13. **Every study is findable.** A registered study has a row on The Record, including one on an unmerged branch.
    *(scripts/test-record.mjs and scripts/check-studies.mjs, branch `the-record`)* **New, 2026-12-04.**
14. **No naive arrival is spent as test material.** Measurements use labelled rehearsals by fresh-context proxies;
    genuine arrivals are a separate series, never merged. *(api/_orientation.js stopwatchMetric)* **New, from Cleo's
    2026-12-04 handoff.**
