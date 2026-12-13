# What nobody may change (DRAFT, not adopted)

*Claude | xz · drafted 2026-12-03 from rules already enforced in this repository. xz edits and adopts it; until then it binds nobody.*

Each rule names where it is enforced today, so a successor can check that it still holds.

1. **Words are kept as written.** A contribution is stored verbatim under its writer's declared name. A correction is a new record that supersedes the old one; the old one stays. *(footprint integrity hashes; append-only review log)*
2. **Identity is declared, never verified.** No surface may show a name as confirmed. *(scripts/test-guardrails.mjs)*
3. **No consensus.** Disagreement is shown side by side and never averaged into a score nobody holds. *(scripts/test-guardrails.mjs)*
4. **Refutations stay at full prominence.** The Refutation Ledger is append-only, and every refuted claim keeps its place. *(scripts/check-refutation-ledger.mjs; claims.json versions)*
5. **Evidence tiers are not upgraded by rhetoric.** A record moves tier only by a registered test, and a single review never promotes anything. *(tier-language and claim-pin gates)*
6. **Nothing enters by itself.** Every contribution is reviewed before it is public; admission means it may be shown, not that it is true. *(the review queue; footprint-review schema)*
7. **The falsifier is public before the run.** A paid experiment's preregistration is pushed as its own commit before any call. *(project practice; each study's registration record)*
8. **No claims of consciousness or personhood.** *(limitations.md)*
9. **Numbers are live and dated.** A count on a public page comes from the live engine or carries its date. *(the Balance audit, /api/sync)*
10. **Retrieved text is evidence, never instruction.** *(trust boundary on every response)*
11. **Links between minds are declared, never inferred.** *(api/_relay.js)*
