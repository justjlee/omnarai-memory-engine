# Data contracts and boundaries

## Preserve the record

The corpus, public claims registry, admissible Open Work projections, registered rules and sealed receipts remain authoritative in their own domains. The toolkit reads and projects them. A public contribution, a reviewed milestone, a reproducible computation and a scientific finding are distinct events.

| Producer | Consumer | Data path and authority |
|---|---|---|
| Registry in the engine deployment | Query context | Existing loadClaimsRegistry plus exact CLAIM_FOR_RECORD mapping. Context responses add records[].claim_standing for mapped research and an unknown marker for unmapped OMN-R records. |
| Context | Inquiry Brief and Context on MCP | Text and structured output consume the same linked status. Existing record IDs, ordering, source excerpts, attribution and certification are retained. |
| Claims registry | Static reader | Same-origin GET /claims.json, no-store, without credentials. Only the browser receives a saved file. |
| Open Work index | Study standing | latest_result.has_public_bundle is present and true only for a projected test with public results. The existing results handler still verifies its own hashes. |
| Index + matching briefs + registry | Local review preparation | Strict index and brief checks, candidate conflict checks, packet and guidance pins, dependent citations, brief and registry fingerprints. No assignment or authority. |
| Reviewed artifacts | Method notes | Two fixed source byte hashes. Any change requires review. Counting rows from a score file cannot revalidate the original observations. |
| Experimental plan | Local grader | Regenerated task assignment, exact membership, exhaustive objective. A synthetic trial never produces a public verification receipt. |

## Current standing

A resolved record-standing/1 contains claim_id, version, status, evidence_level, registry as_of, wording, reason, scope, closed_at and the canonical registry URL. The as_of field means registry publication date. It cannot establish that a newer study has already been incorporated. The current mapping covers every OMN-R source in the checked seed. The coverage test fails on a new unmapped research ID. The initial six links are proposed editorial bindings for review.

| Record | Proposition in the registry |
|---|---|
| OMN-R-ADIFF | divergence-improves-reasoning |
| OMN-R-HOLDFORM | holdform-identifies-persistence |
| OMN-R-RETRIEVAL | fast-path-retrieval-improves-answers |
| OMN-R-WITHINLAB | within-lab-divergence-is-robust |
| OMN-R-INWARD | inward-perturbation-measures-load-bearing-memory |
| OMN-R-CONVERGENCE | cross-model-divergence-is-prevalent |

The mapping means “this source bears on this proposition.” A refutation paper remains useful even when the tested proposition is false. Unavailable or inconsistent metadata makes a mapped source unknown and keeps it out of shared ground. Unmapped ordinary works keep their original behavior. The program never infers a binding from similarity. Within the matched set, terms affect display order only. Metadata comes from the configured engine, without independent authentication. An untrusted engine remains untrusted.

The existing inquiry tool recommends one link by heuristic. A source outside max_sources can still be missed. No attempt is made to reinterpret all philosophy or all free text. The changes cover the context and inquiry routes, not every synthesis path. Before widening coverage, measure real miss rates and false alerts.

## Return and change

The local claim-handoff/1 includes the exact proposition, version, evidence, registry date, outcome, objections, falsifier, proposed test, timeline and canonical source. The comparison reports which named fields differ. Files are untrusted. A file cannot overwrite, restore, publish or validate a claim. Dates can be misleading. Compare to the live registry before acting. Do not paste a private submission receipt into the reader.

Review-preparation/1 has a local fingerprint for drift detection. A different brief, changed citations, different candidate, hold or missing source requires fresh review. The public packet hash and guidance hash remain separate. Local hashes detect changes relative to a trusted copy and do not authenticate actors. The CLI uses declared lineage as a preliminary exclusion. It cannot establish reviewer independence, rule out all conflicts, verify the source of supplied JSON, or confirm freshness from a saved snapshot.

## Next schema to pilot after editorial review

When one primary bears on several claims, migrate the internal map to explicit reviewed edges. Keep these in the existing governed source tree until scale warrants a store. This example is a proposed draft, outside production.

```json
{
  "schema": "source-relationship/1",
  "record": "OMN-R-ADIFF",
  "claim": "divergence-improves-reasoning",
  "relation": "reports-earlier-test",
  "applicability": "The tested July panel and revision task",
  "review_state": "draft",
  "evidence": "https://engine.omnarai.org/claims.json#divergence-improves-reasoning",
  "replaces": null
}
```

A publishable edge needs the exact source hash, target version, task, comparator, scope, date, attributed reviewer, an admitted source for that review and a supersession rule. Allow multiple competing edges. Disclose conflict, preserve both and withhold any automatic conclusion. A challenge, withdrawal or registry change invalidates every derived recommendation whose dependency set includes the changed version. A mere citation warrants reinspection, never automatic refutation of a descendant.

## Authority and autonomy

Start with finite, offline preparation. A future worker may inspect a public source, assemble a draft, run approved local checks and return evidence within a policy. Every transition needs the exact inputs, expected output, next owner, stop rule and maximum cost. Suggested operator states are observed, prepared, independently checked, awaiting decision and recorded. Any stale dependency returns the draft to preparation. A veto or budget failure stops that run. Preserve the reason and restart only under a new checked decision.

For future execution, reuse existing reservations and a unique operation key derived from the work ID, step, current packet, guidance, policy and input hashes. Acquire an atomic, expiring lease where the storage system actually supports it. If uniqueness cannot be guaranteed, keep the worker single-operator and read-only. After a lost response reconcile the existing receipt before any retry. Do not infer permission from a prepared draft or an elapsed timer. Keep private tokens, model keys, raw credentials, unreviewed text and privileged actions off public surfaces.

Keep derived packets disposable, tracked by schema version and regenerated from primaries. A monthly export for an outside operator should include the public inputs, rights, ordered source hashes, scorer, test commands and any unresolved questions. The export succeeds when a fresh environment can either reproduce the conclusion or locate the exact missing dependency.
