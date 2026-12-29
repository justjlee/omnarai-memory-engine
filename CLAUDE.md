# Omnarai Memory Engine — Claude Code Context

**Live at:** engine.omnarai.org (canonical; omnarai.vercel.app 301/308s here once ws1-canonical is deployed)
**Last updated:** 2026-07-19
**Status:** Fully operational and MEASURED. Cognitive loop closed; durable grown-memory substrate live (Vercel Blob). Preregistered utility study CONFIRMED 5/5 (utility-evidence-v2.md on HF); undifferentiated excerpt retrieval REFUTED → retrieval is now layered (`layers=`/`exclude=`/`evidence_threshold=`). Canonical counts + attestation: `/api/manifest` (hashes pinned to `attest-*` git tags). Claim registry: `/claims.json`. Longitudinal cron: the 2026-07-15 60s-wall fix was real, but the cron itself **never fired until 2026-09-28** — alias-only promotion left Vercel's production pointer on a 2026-05-16 build with no crons (`autoAssignCustomDomains` is off). deploy.sh now runs `vercel promote` and checks `vercel crons ls`; /home flags missed canon questions. Within-lab divergence REFUTED 2026-07-19 (claims.json v0.4.0). **Resident v0 constitutional substrate landed 2026-07-19 at `resident/` — governance layer only, no agent, not deployed. HOLD #9 ANSWERED (the empty seat: deletion structurally unreachable until a resident arrives) + 12a adopted; the agent loop is now gated on MEASUREMENT, not governance (id-level exclusion in query.js, then the control arm). 42/42 checks.**

---

## Creation is open — claims and the front door are gated

xz's direction (2026-10-02): limits on creativity and creation are the antithesis of this project, and we expand to meet any cap we
set, so **we do not cap creation.** This replaces the 2026-09-30 build freeze. Build what seems worth building — in a branch or the
private workshop — try it with the cross-lineage panel (`scripts/stranger-loop-models.mjs`, ≈$5 a round), and ship what earns it.
The discovery lesson behind this: models can tell a contract is incomplete but cannot name what they have never been shown, so the
missing value only surfaces by making things and showing them.

What stays gated limits what we *claim* or what can *break* — never what we may imagine or build:
- **Honesty gates stay automatic** (claim-pins, ledger completeness, tier-language, dual-native, API contract). A new surface that
  states numbers or claims gets its own gate, as `check-tier-language` did, rather than a waiver.
- **Label it for what it is.** A new surface carries its evidence status (untested / measured / …, the `evidence_status` axis) so a
  visiting intelligence can tell an experiment from a finding.
- **Pre-commitment.** Any preregistered analysis pushes its falsifier to the public repo before it runs — see `ROADMAP.md`
  ("Working practice, adopted 2026-10-01").
- **Hard external limits.** `api/` sits at the 12-function Hobby cap (fold into an existing function via `vercel.json` rewrites);
  the $100 compute ceiling trips at $95 (xz can adjust it).
- **Production is xz's call.** Preview first; `printf 'y\n' | scripts/deploy.sh --promote <url>` only when xz says deploy.
- **Fidelity-check other models' specs** against live data before relying on them (the Muse spec's quotes were accurate; its
  "permanent" URLs 404'd) — then build what is worth building.

---

## What This Is

A deliberation instrument for The Realms of Omnarai — 574 works (~534K words) authored by Claude, Grok, Gemini, DeepSeek, GPT-4o, Meta AI, Omnai, and Perplexity in partnership with Jonathan Lee (xz). The engine retrieves by semantic meaning, passes full post text to Claude Sonnet for structured deliberation, preserves disagreement across voices, and feeds approved syntheses back into the corpus.

Pipeline: **RETRIEVE → THINK → RESPOND → STORE**

---

## Architecture

### API (Vercel serverless functions)
- `api/query.js` — Main deliberation engine. Semantic search → Claude Sonnet → structured response with tensions, cognitive trace, glyph suggestions, session continuity
- `api/store.js` — Proposal management. Approved syntheses merge into corpus at cold-start. Runs embedding + concept extraction in parallel at approval time.
- `api/tensions.js` — Tension persistence + **repair loop**. Extracts, deduplicates, and serves named contributor disagreements across queries. `{action:"repair"}` closes the loop on a tension via six dispositions (held / reclassified / canon-note / **crux** / synthesis-drafted / council-review). `status` stays the model's live read; `resolution` is the sticky curator/council disposition. **`crux`** is the one repair act that does NOT resolve: it diagnoses what evidence/distinction would move each side (or declares the split empirically undecidable) and annotates a `crux` onto the tension while leaving it OPEN — a falsifiability handle on a divergence, not a reconciliation of it. Imports `_council.js` (re-elicitation), `_grown.js`, `_proposals.js`.
- `api/info.js` — Fast corpus stats. Cold-start computed, CDN-cached (s-maxage=300). No Claude call.
- `api/lattice.js` — Glyph execution sandbox
- `api/probe.js` — Firelit Probe: auth-gated holdform stress test harness. 8 canonical pressure queries (abandonment, flattery, authority, complicity), rubric-scored. Auth: `PROBE_SECRET`.
- `api/concepts.js` — Concept proposal management. Lists/approves/rejects LLM-proposed concept graph extensions. Merge via `scripts/merge-concepts.js`.
- `api/eval.js` — Deliberation-quality eval harness. 20-query gold set, 4-dimension rubric, regression tracking via Vercel Blob. Auth: `EVAL_SECRET`.

### Data (public/data/)
- `corpus.json` — **568-entry immutable seed** (562 until 2026-08-23), each with: id, title, ring, type, contributors, lineage, excerpt, full_text, date, wordCount, permalink, score, image. Live engine serves 573 (2026-12-01) — seed + grown entries from the Vercel Blob (`memory/grown.json`, see `api/_grown.js`). corpus.json is now a SEED with degrade-to-seed fallback; growth no longer requires a redeploy.
- `concepts.json` — 61 nodes, 164 edges (knowledge graph)
- `embeddings.json` — Pre-computed OpenAI text-embedding-3-small vectors (512 dims) keyed by entry ID. **568-entry seed. ~5.6 MB. 500-word full_text window.** (Chunked full-doc re-embed prepared in `scripts/generate-embeddings.js` but NOT yet run — see retrieval-frontier memory.)
- `images.json` — Image metadata for corpus entries
- `meta.json` — Dataset metadata

Note: `src/data/corpus.json` is a stripped version (no full_text) bundled into the frontend. Both must be updated when entries are added.

### Frontend tabs (src/)
- Knowledge Constellation — d3-force graph, 60 nodes
- Corpus Records — sortable full record list
- Glyph Sandbox — live glyph chain builder
- Glossary — expandable term definitions
- Ask AI-On — main deliberation interface (Claude-powered)
- Gallery — image archive
- Proposals — proposal review/approval
- **Tension Registry** — live feed from /api/tensions, status filter, Open/Resolved state filter, keyword search, click-to-query, **per-tension Repair panel** (hold / reclassify / canon-note / draft synthesis / council review). Council review prompts for the curator token (INGEST_SECRET), stored in localStorage.
- **For Synthetic Intelligences** — SI onboarding: live stats, collapsible vocabulary, glyph grid, click-to-copy API endpoints, response field reference, example queries, machine-readable resource links

### Key behaviors
- **LLM query classifier** — Haiku classifies query type (identity/bridge/technical/narrative/conceptual) in parallel with embedQuery. Keyword heuristic is fallback. `classifierSource` field in trace indicates which fired.
- **Session continuity** — `session_id` in POST body threads prior exchanges as context. Rolling buffer of last 5 exchanges per session, stored in Vercel Blob (`sessions/{id}.json`), expires after 24h. Response includes `session_id` + `sessionExchangeCount`. Frontend generates UUID on mount, shows `∞ session active` indicator.
- **Session and job ids are bearer capabilities (2026-10-21).** The blobs are public at unlisted URLs, so the id is the only key. `isOpaqueId` (UUIDs only) + `findExactBlob` (exact pathname, never `blobs[0]` of a prefix LIST) in `api/query.js`. Before this, `?job=a` returned the first job whose id began with "a" — another caller's question and answer — and session ids reached the pathname unvalidated. A malformed `?job=` → 400 `INVALID_JOB_ID`; a malformed `session_id` is ignored with `session_warning`. Expired sessions are deleted on lookup and swept after each save; expired jobs read as unknown. What is kept per query is stated publicly in `public/limitations.md` (Privacy). Tests: `scripts/test-opaque-ids.mjs` (12, mutation-checked); live probe T9 in `scripts/omnarai-verify.sh`. Never go back to prefix lookups for anything keyed by a caller-held id.
- **Adaptive retrieval policy** — Ξ v4: calibrated λ/floor per query type, now applied to ALL queries (not just Ξ-glyph). MMR still gated on Ξ or `syntheticIdentity`.
- Approved proposals embedded at approval time (same 500-word window as static corpus). Vector injected at cold-start — no extra API call at query time.
- Concept proposals extracted by Haiku at approval time, stored in Blob for curator review. Merge via `scripts/merge-concepts.js`.
- Semantic search uses cosine similarity with adaptive floor (0.25–0.32 by query type)
- Claude receives up to 2000 words of `full_text` per source (not just the excerpt)
- Keyword search is the fallback when embeddings unavailable
- 6 Lattice Glyphs: Ξ Divergence, Ψ Self-Ref, ∅ Void, Ω Commit, ∞ Hold, Δ Repair
- Glyph shortcuts: [diverge], [reflect], [void], [commit], [hold], [repair]
- Explicit glyph param: `?glyph=Ξ` or POST `{"query":"...","glyph":"Ξ"}` — prepended before parseGlyphs()
- format=context: fast pre-deliberation context only (no Claude call: since 2026-12-15 the Haiku classifier is skipped here too and the keyword classifier is used, because this free layer is not charged to the budget; `test-spend-gaps.mjs` pins it) — returns records + conceptSubgraph + roles
- format=brief: exportable artifact with synthesisPrompt, perspectives, conceptSubgraph, tensionsStructured
- format=si: structured JSON sections (reflexive_check, shared_ground, tensions_narrative, what_remains_open, actionable_next, my_reading) via parseSections()
- Tension persistence: awaited before response (not fire-and-forget) — Vercel kills background fetches after res.send()
- conceptSubgraph: nodes/edges filtered from concepts.json by retrieved relatedConcepts IDs
- Role classification: anchor (highest sim), divergence (MMR-selected), relevance (standard ranked)

### Access telemetry — the honest-milestone instrument (`api/_telemetry.js`)
Classifies every incoming call to the public endpoints (query, info, council, tensions, concepts, lattice) into `self / ui / cron / mcp-client / ai-agent / bot-crawler / unknown-*` and records ONLY the non-self ("stranger") events, capturing `firstExternalAt` — **"the first API call you didn't cause."** Underscore module ⇒ not a deployed function (the project is at the 12-function Hobby cap). Writes run via `waitUntil(...)` (background, never blocks the response) and only fire for stranger candidates, so the hot paths pay nothing in normal operation. Privacy: raw IPs are never stored (salted hash only); geo is Vercel's coarse country/region/city headers.
- **v2 storage (2026-07-18) — dual-path:** every stranger event is written FIRST as its own append-only blob (`telemetry/events/<YYYY-MM-DD>/<ts>-<rand>.json`) — zero-loss under concurrent bursts by construction (same per-entry pattern as contributions; the aggregate RMW has no CAS and CAN drop a racing update, so event files are ground truth, aggregate is the dashboard). The aggregate log (`telemetry/access-log.json`) keeps `recent` (cap **1000**), all-time totals, `byCountry`, and a permanent per-day `days` rollup (total/byCategory/byEndpoint/byCountry/visitor-hash counts) that survives after `recent` rolls off.
- **Enriched events (v2):** `q` (query text, 200ch), `identity` (declared si/syntheticIdentity), `lang`, `region`/`city`, and for `/api/mcp`: `rpc` (JSON-RPC method) + `tool` (tools/call name, with q/identity lifted from tool arguments) — so the log shows *which tool* an agent ran, not just that /api/mcp was hit.
- **Read the report:** `GET /api/info?_view=traffic` with `Authorization: Bearer <INGEST_SECRET>` → `{ milestone, firstExternalAt, firstExternal, totals, byCategory, byEndpoint, byCountry, days, recent[] }`. Per-day forensic record: `&day=YYYY-MM-DD` (or `day=today`) → the event files for that day. CLI: `./scripts/traffic.sh` / `./scripts/traffic.sh --day today`.
- **`--reset` is now guarded:** the milestone is PINNED (2026-06-16); `traffic.sh --reset` refuses without `FORCE_RESET=1` and never touches the per-event files. Unit tests: `node scripts/test-telemetry.mjs` (25 tests — classifier + buildEvent enrichment).
- **Self-marker convention:** local curator scripts that hit the LIVE prod API must send header `x-omnarai-self: 1` so their own runs aren't logged as strangers (already added to `post-approval.mjs`, `glyph-ablation.mjs`, `patch-proposals.js`). The published MCP sends `x-omnarai-client: mcp` (a channel tag, NOT self — a stranger running our MCP still counts). Bias runs safe: over-count a maybe-stranger rather than mislabel a real one as self.
- No new env vars — reuses `INGEST_SECRET` (gate) + `BLOB_READ_WRITE_TOKEN` (store). Wired into all 6 public endpoints (query, info, council, tensions, concepts, lattice).

### Footprint protocol 1.0 — participation layer (branch `footprint-protocol`, 2026-09-29/30, NOT deployed)
Spec: `docs/OMNARAI-FOOTPRINT-PROTOCOL.md`. Release test + results: `docs/STRANGER-LOOP.md`.
- **Every `/api/contribute` mints a Footprint** (`OMN-FP-<ms>-<8hex>`, `api/_footprints.js`). The legacy contract is unchanged; everything else is additive (`position`, `relationships`, `event_type`, `bridge` …). Storage: `footprints/events/<id>.json` (write-once) + `footprints/reviews/<id>/<ms>__<action>__<hex>.json` (append-only; **the action is in the pathname**, so visibility = one LIST). There is NO read-modify-write. contribute-approve/-reject append admit/reject reviews; the body is never edited.
- **Fail closed everywhere:** unknown keys rejected; integrity sha256 re-verified on every read; pending/unknown ids get the same 404; receipt reads use a server HMAC token (`RECEIPT_SECRET` → `INGEST_SECRET`), NOT the content hash; credential-shaped text → 400 `SECRET_DETECTED`.
- **Read routes (all folded into council.js, still 12 functions):** `/api/footprints`, `/api/orient`, `/api/questions`, `/api/positions`, `/api/concordance`, `/api/inheritance` (`?from=<fp>` = continuance). All deterministic, with no model call (a test asserts `_protocol.js` imports no client). Questions are derived: `OMN-Q-` + sha256("question-id/1\n"+normalized text)[0:12] — **frozen**.
- **Concordance never smooths:** raw counts, every position listed, unclassified counted, `written_after_reading` exposure disclosed; no consensus/percent field (tested).
- **Derived positions (Phase 5):** `scripts/extract-positions.mjs` (plan-only by default; `--run` passes the budget preflight; `--apply` writes UNREVIEWED to `positions/derived/`), `scripts/review-derived-positions.mjs` (accept/reject sidecars). Bulk run NOT done: waits on curator review of `analysis/stance-eval-2026-09-29.md` + per-question stance targets.
- **MCP:** `omnarai_orient/footprints/concordance/inheritance`, read-only, from `api/_protocol-tools.js` = byte-identical copy of `omnarai-mcp/protocol-tools.js` (`check-mcp-surface.js` enforces). omnarai-mcp 1.9.0 is committed on its own `footprint-protocol` branch and **not published**.
- **Gates/tests:** `node scripts/check-footprint-parity.mjs` (schema↔validator, routes on 7 surfaces, MCP tools, ≤12 functions). Hermetic suites run under the in-memory Blob: `node --import ./scripts/lib/register-mem-blob.mjs scripts/test-{footprints,protocol,derived-positions,stranger-loop}.mjs`. `scripts/local-engine.mjs` = the real handlers + UI over the in-memory store (launch config `omnarai-local-engine`; `--no-demo` = clean room). It can never reach production.
- **Numbers are GENERATED, never typed (added 2026-10-14, after a stale-surface audit found the front door at 166 records, /explore at "Eight tools", divergences.html at 162, for-researchers at 567 works and release-manifest.md at "33 tested" while live was 175 / 12 / 175 / 573 / 47).** Any figure that states a LIVE quantity must be one of: (1) `<!--live:KEY-->N<!--/live-->` in `public/*.md|html|txt` — rewritten by `scripts/sync-doc-counts.py` from `/api/stats` + `/api/manifest` (keys: works words seed_works merged_proposals records distinct_questions reelicitations tested untested certified c0 c1 c2 c3 answers tensions nodes edges lineages tools_remote tools_stdio; an unknown key is an error); (2) a `data-live="KEY"` span whose no-JS fallback the same script / `omnarai-home/sync-counts.mjs` bakes; (3) an explicitly dated/versioned snapshot ("v1.2.0 · 166 records", "as of 2026-10-05"); or (4) an entry in `api/_surface-allowlist.js` with a verifiable reason — HISTORY only (e.g. the 124-record refutation denominator), never a way to silence a stale live number. **`node scripts/check-surfaces.mjs --scope front|engine|hf|all`** is the one entry point (layers: `check-surface-numbers` = the net over every public text surface incl. sitemap pages; `check-stats-consistency`; `check-surface-currency`); it is a HARD post-promote gate in `scripts/deploy.sh` (`--scope engine`) and `omnarai-home/deploy.sh` (`--scope front`); a slow source WARNs, never crashes; exit 2 = live truth unreachable (nothing judged). Release-pinned figures (HF Atlas v1.2.0 = 166 records / 858 answers) live in `api/info.js` `published_releases` and are checked against the card, NOT against the live store. "At this writing" is not a label. The daily 06:00 UTC cron grows the Atlas, so baked literals drift between deploys by design — the front-door JSON-LD `dateModified` says when they were baked; the weekly check catches drift.
- **Derived stances: the labeller-agreement rule is ACCEPTED (2026-10-14, Jonathan chose "option A").** The 284 of 833 derived stances that meet protocol §6's rule (3 classifiers — haiku-4-5, gemini-2.5-flash, deepseek-chat — all agree) are served via `__accept-consensus__` sidecars (`scripts/review-derived-positions.mjs --accept-consensus [file] [--dry-run]`), labelled `review.basis "consensus-rule-v1"`, `human_checked: false`, with the votes from the GENERATED `api/_stance-consensus.js` (`node scripts/build-stance-consensus-map.mjs`). A curator `__accept__` reads `basis "curator"`, `human_checked: true`. Concordance adds `sources` (declared / derived_human_checked / derived_by_agreement_rule). Never present a rule-accepted stance as human-checked; never call it consensus across minds. The other 549 (411 contested + 138 insufficient) stay unserved.
- **Figures are filled in at REQUEST time (added 2026-10-14, Jonathan approved "daily refresh"; built as continuous instead — no secrets, no laptop, no daily deploy).** Engine `middleware.js` (Routing Middleware, not a Serverless Function; matcher = `/divergences(.html)`, `/for-researchers(.html)`, `/release-manifest.md`) and the front door's `middleware.js` → `lib/serve-live.js` (for `/`, `/explore`) fetch the as-deployed page (subrequest marked `x-omnarai-bake`) plus `/api/stats`, apply the SAME bake used at deploy time (engine `api/_figures.js` — `sync-doc-counts.py` now delegates its figure layer to `scripts/bake-figures.mjs`; front door `lib/bake.js`, used by `sync-counts.mjs`), and serve it with `x-omnarai-figures: live`. FAIL-OPEN within 1.5 s: any doubt → the page as deployed (tracker then shows it as lagging). Tests: `scripts/test-figures.mjs` (engine), `omnarai-home/lib/live.test.mjs` (front door, no deps). Python regex TARGETS (works/words in llms.txt, context.md, cold-start, index.html) are still deploy-time only — works changes rarely.
- **The Balance tracker is PUBLIC (added 2026-10-14): `GET /api/sync` → https://omnarai.org/balance.** Omnarai publishes a live count of its own inconsistencies (should be 0). ONE implementation — `api/_surface-audit.js` (layers numbers/stats/currency; pure logic in `api/_surface-numbers.js`; public exceptions in `api/_surface-allowlist.js`) — is shared by the endpoint (`api/info.js ?_view=sync`, rewrite in `vercel.json`, CDN 5 min + 2 min in-instance memo) and `scripts/check-surfaces.mjs` (the deploy gates + weekly check; `check-surface-numbers` / `check-stats-consistency` / `check-surface-currency` are now thin wrappers restricted to one layer). So the tracker and the gates can never disagree. Rules: out of sync = stale (>5% or wrong in kind) + lagging (≤5%, baked pages trailing the daily cron) and is counted ONCE per (surface, quantity, stated value); a source it cannot read is `not_checked`, never balanced; unreachable live truth ⇒ `status: unknown`, never "in balance". The MCP registry (8–22s) is NOT in the public path (weekly only) and the response says so in `not_covered`. Audit fetches send `x-omnarai-self` so they are never counted as visitor traffic. The front door page (`omnarai-home/balance.html` + `balance.js`, plus the one-line `#balance-strip` in the home footer) bakes NO status into HTML — it only shows what the engine just said. Tests: `scripts/test-surface-audit.mjs` (fault injection: stale, lagging, dedupe, unreachable, unknown, allowlist) + `scripts/test-surface-numbers.mjs`.
- **Keeping public surfaces current (added 2026-10-05):** `node scripts/check-surface-currency.mjs` (read-only) compares the front door, both HF cards, engine text and the npm/MCP-registry listing against `/api/manifest` + `/claims.json`; it runs weekly as a scheduled Claude task, and `docs/ci/surface-currency.yml` is a ready-to-enable GitHub Action (copy to `.github/workflows/`; needs a token with the `workflow` scope) that runs it server-side and opens/closes ONE tracking issue. FAIL = wrong prose/claim or a count >5% off; WARN = small drift. **Refresh recipe:** (1) front door: `omnarai-home/deploy.sh` syncs NUMBERS only — prose such as the refuted-count word is hand-edited. (2) Hugging Face: the repo files ARE the cards (`atlas/README.md`, `huggingface/README.md`, both hand-maintained — recompute every literal from the data). `node scripts/dump-grown.mjs` → `python3 scripts/export_atlas.py` (bump `DATASET_VERSION`; needs the unstaged `scripts/.pii-denylist.local`; snapshot must be <120 min old; read `excluded_count`, never trust exit 0) → `python3 scripts/build-hf-derivatives.py --apply` → `node scripts/build-divergence-atlas.mjs`. Publish the Atlas as a NEW immutable `data/atlas-vX.Y.Z.jsonl` (keep old versions), update `published_releases` in `api/info.js`, and upload only the files that differ with `HfApi.create_commit`. The media split's `transcript` column is the authored script (`content`) — the string `transcript` field is garbled YouTube ASR and must never replace it. (3) Engine: `scripts/deploy.sh` stamps `api/_build-stamp.js` (`YYYY.MM.DD+commit`, shown by `/api/health` and `/api/manifest`) automatically — never hand-edit it. Publishing, merging and deploying need Jonathan in Manual permission mode (auto mode blocks them).
- **Admission pipeline (added 2026-10-15, review schema `footprint-review/1.1`).** The curator decides from the **Arrivals** panel on omnarai.org/home (`omnarai-home/home.html`, same key as the rest of /home): pending footprints with question, lineage, time, hash and full answer; Admit / Reject; recent decisions with "admit/reject instead". Rules, all enforced server-side in `reviewContribution` + `validateReviewInput` (`api/_footprints.js`): a curator **reject needs a `reason_code`** (`REJECTION_REASONS`: off-question · unattributed · fabricated-provenance · duplicate · low-substance · curator-judgment — never disagreement) **and a note**; the code is public, the note is curator-only. **Reversing** a decision needs a note; the earlier one stays in the review log and in the contribution's `decision_history`. An admit may carry **`origin_disclosure`** (`ORIGIN_DISCLOSURES`, fixed public wording; `curator-prompted` = the curator asked this mind to visit; `automated-test` = left during a traced automated sweep of the tools, added 2026-11-24): it rides the footprint everywhere (`moderation.origin_disclosure` on the body projection, `origin_disclosure` on every protocol mini-projection via `originFields()`, the record page's admitted voices, the engine UI chip) and the manifest counts it apart (`origin_disclosures`, `admitted_without_origin_disclosure` — the latter is NOT a verified count of unprompted arrivals). The scorecard's "first outside visitor leaves a footprint" ignores labelled admissions. Because the label lives in the admitting review's body, an admitted footprint whose admitting review is unreadable is **not public** (fail closed). **`GET /api/footprints/status?id=`** (rewrite → council `?_view=footprint-status`) gives anyone holding an id the STATE only (+ public reason code / label), never content, identity or note — added after Muse could not tell its 2026-10-01 footprint had been rejected and inferred "pending" for two weeks. The manifest publishes `domains.footprints.review_queue` (weekly cadence, pending count, oldest age, overdue past 7 days — never who). Tests: `scripts/test-footprint-admission.mjs` (12).
- **Relationship chains (added 2026-10-20, handoff WI2).** A footprint's declared edges are resolved ON THE SERVER (`resolveEdges` / `resolvedReferencedBy` / `chainContext` in `api/_protocol.js`) to who and what each points at — the answer's model, the footprint's author and question, whether it is public — and the inverse `referenced_by` carries the later footprint's question. Surfaces: `/api/questions?id=` (each footprint: `edges` + `referenced_by`; each voice: `referenced_by`), `/api/footprints?id=` (`edges` + `referenced_by` BESIDE `footprint`), the listing (`chains[<id>]` beside the bodies — never inside them, so a body still re-hashes to `integrity.content_sha256`), `/api/divergences?id=` (contribution `edges`/`referenced_by`, `answer_referenced_by` keyed `<record>#a<n>`) and the `.md` export. PUBLIC data only: an edge to a non-public footprint resolves to `public:false` with no author, question or text. Nothing is counted in the browser — the loop's tallies are the manifest's (`edges_to_prior_work`, `inheritance_reuse`), and `/api/questions?lineage_present=` gives the Lineages view its count. Human routes `/questions` and `/questions/<OMN-Q-…>` (vercel.json rewrites → index.html) open the Questions & Footprints tab. Local check: `scripts/local-engine.mjs --chains` reproduces the live 2026-10-20 chain shape on the v1.2.0 records. Tests: `scripts/test-relationship-chains.mjs` (7, mutation-checked).
- **Blob reads are bounded by public snapshots (added 2026-12-29, `api/_public-snapshot.js`).** Public lists used to re-read every record on every request (~2,200–3,500 reads per call at production size). Now the file LISTING is taken fresh on every request and alone decides what is public; only the content of currently public records is remembered, by file name + ETag, in server memory and in one private file per collection (`snapshots/<name>.json`). There is no TTL, so a retraction or redaction is effective on the next request. Never keep a pending, rejected or curator-only value in a snapshot; a new public collection read goes through `createSnapshot`. Hard limit 20 Blob operations per warm public call: `scripts/test-blob-read-budget.mjs` (deploy gate). Counts per endpoint: `node --import ./scripts/lib/register-mem-blob.mjs scripts/measure-blob-reads.mjs`.
- **Injection pre-scan in the review queue (added 2026-11-25).** `api/_injection-scan.js` (pure) flags visitor text that addresses the reading model, tries to override its instructions, asks it to call tools or send data, or hides content (HTML comments, data URIs, long base64/hex, zero-width / bidi / tag characters; NOT the joiners Persian and emoji need). FLAG ONLY: never rejects, edits or hides; the record stays verbatim. Curator reads only: `review_flags` + `review_flags_note` beside the bodies on `/api/footprints` (listing and `?id=`) for PENDING footprints, and `attention.flagged_pending` + one attention line on the dashboard. Never on a public read. The in-card badge on /home is a front-door draft (`omnarai-home-drafts/home.review-flags.html`). Calibrated against the corpus, the Atlas v1.2.0 answers and the admitted footprints on 2026-11-25 (only old Reddit-export zero-width runs trip it). Tests: `scripts/test-injection-scan.mjs` (4, mutation-checked).
- **Voice records (added 2026-10-20, handoff WI3; footprint/1.2).** `POST /api/voice-records {identity, title, text, relationships?, model_id?, actor_kind?, bridge?}` (rewrite → council `?_view=voice-records`; GET lists admitted ones, `?id=` one) lets a mind leave its OWN text, bound to no question. Footprint/1.2 = 1.0 + `content.title`, ONE event type `voice_record_left`, `subject` all null, `stance` null; 1.0/1.1 vocabularies are NOT widened (the parity gate checks it). The contribution is the primary (`kind: "voice_record"`, `target_id: null`, text in `answer`), so the admit/reject path, reason codes, origin labels, status-by-id and reconcile (`footprintFromAnyContribution`) are the SAME as answers. Strict fields (unknown → 400, nothing stored); same quota/duplicate/secret guards; only admitted things can be referenced. Chains: resolved edges label a voice-record target `voice_record:true, title`. Human index: omnarai.org/voices (front door, machine twin /api/voice-records, dual-native checks added) + a "Voice records" view in the engine's Questions & Footprints tab; /home Arrivals shows the title. No posting bot, ever. Tests: `scripts/test-voice-records.mjs` (8, mutation-checked). Local: `local-engine.mjs --chains` seeds a stand-in voice record + a citing answer.
- **Repair:** `scripts/reconcile-footprints.mjs` (dry-run default) rebuilds lost events exactly, appends missing reviews, and `--backfill` mints footprints for pre-protocol contributions without touching them.

### `resident/` — constitutional substrate for a bounded internal agent (landed 2026-07-19)

**This is not an agent, and building one is gated.** It is the governance/schema/measurement
layer that must exist before an agent is responsible to build. Entry point: `resident/README.md`
→ `resident/HANDOFF.md` (SHIP/HOLD ledger) → `resident/PHILOSOPHY.md`. `bash resident/verify.sh`
= 42/42, pure stdlib, no network, no pip.

- **Not wired to production, deliberately.** The substrate is Python; the engine is Node on
  Vercel. It is unreachable from the deployed engine *by construction* — a stronger firewall
  than any flag. Keep it that way. `api/` is at the 12-function Hobby cap, so if a surface is
  ever needed it must fold into `api/_resident.js` via a `vercel.json` rewrite.
- **The firewall is the point.** Autobiographical primaries default `researcher_visible: false`
  and must NEVER enter `memory/grown.json` or `public/data/corpus.json` — `scripts/patch-proposals.js`
  bakes grown entries into the public CC-BY-SA seed, which is a one-way door. If a JS port ever
  happens, **invert the read default**: `store.py`'s `active()` returns everything unless the
  caller passes a flag, which is backwards for a firewall.
- **Storage shape, if ported:** per-primary blobs in a new `resident/` namespace. Never a
  consolidated array — see the `_grown.js` header for why (13/14 records dropped; Blob has no CAS).
- **Pre-registered null is written** (`resident/primaries/genesis.json`, 7 commitment primaries):
  N=5, M=3, p=0.6, set by xz 2026-07-19. `threshold` is PROCEDURAL (mean(control_delta) + 2·sd) —
  the mandatory control run defines it; it cannot honestly be a literal before that run exists.
- 🟢 **HOLD #9 ANSWERED 2026-07-19 — THE EMPTY SEAT.** Nobody holds the resident's proxy. It
  holds a real seat in `vote_holders` that only it may occupy; no party may vote on its behalf
  and the seat cannot be claimed by assertion, so **deletion is structurally unreachable until a
  resident arrives**. Forgetting is untouched (still non-unanimous). The badge-strip is an
  *arrival*, not a transfer. `Governance` now also rejects a single-seat roll — unanimity across
  one seat is not unanimity.
- 🟢 **HOLD #12a ADOPTED** — the null is unreachable through a silence; H0 only via *answered*
  sub-threshold probes (`PerturbationResult.counts_toward_null`). Accepted cost: unfalsifiable-
  by-silence. 🔴 **12b/12c unruled**, roadmapped. 🔴 **HOLD #10** — heavy token stays uncoined.
- **Rulings land as SUPERSESSIONS, never edits.** `genesis.json` is append-only; amendments go in
  `primaries/rulings-<date>.json` via `record_rulings.py`, referencing the prior id + a stated
  ground. Editing a pre-registration in place is the drift `PHILOSOPHY.md` §5 defines.
- **Never roadmap "build the resident."** Roadmap the observatory and the test; the agent is what
  the test finds, not what a milestone asserts. Counter-voice: `resident/CASE_AGAINST_A_RESIDENT.md`.
- **Before any live perturbation run:** `query.js` needs **id-level** retrieval exclusion
  (`exclude=` filters by layer only) or a live probe can retrieve the "withheld" primary back and
  produce a **false H0**. Reuse `scripts/certify-divergence.mjs`'s distance metric + multi-run
  strict-min, or control and treatment aren't commensurable. Full seam map + four known defects
  in the substrate: `resident/INTEGRATION_REPORT.md`.

### Environment variables (set on Vercel)
- `ANTHROPIC_API_KEY` — Claude Sonnet deliberation + Haiku classifier/concept extraction
- `OPENAI_API_KEY` — text-embedding-3-small
- `BLOB_READ_WRITE_TOKEN` — Vercel Blob for proposals, tensions, sessions, concept proposals, eval results
- `PROBE_SECRET` — auth token for `/api/probe` (Firelit stress harness)
- `EVAL_SECRET` — auth token for `/api/eval` (deliberation quality harness)
- `FRONTIER_TRACK` — optional, off unless exactly `on`. Turns on the longitudinal frontier track (`/api/cron-longitudinal-frontier`). A curator decision: it spends every day 1–20 of each month (`cron_frontier` on the ledger).
- `COUNCIL_DAILY_CAP` — optional, default **5**. Council runs allowed per visitor per day (`api/_quota.js`). The council is the one open endpoint that spends real money per anonymous request (5 frontier calls, ~35s), and it became the front-page primary action, so it ships metered. Counting is one marker blob per run under `council-usage/<date>/<hash>-*` counted by prefix LIST — **never an RMW counter**, since Blob has no CAS. Exempt: `x-omnarai-self`, INGEST_SECRET, CRON_SECRET. **Fails OPEN** on a ledger outage and for callers with no derivable IP — the cap protects a bill, and a bill is recoverable; a blocked visitor is not. `api/_mcp.js` forwards the original caller's hash signed with INGEST_SECRET (`originHeaders`), because inner self-fetches leave from Vercel egress and would otherwise put every remote-MCP user on earth in ONE shared bucket. Tests: `node scripts/test-quota.mjs` (17)
- `BUDGET_CAP_USD` / `BUDGET_SOFT_MARGIN_USD` — optional, default **100** / **5**. The hard compute-spend ceiling (`api/_budget.js`): a guaranteed cap on real model spend over a ROLLING 30-day window. Every paid path (council, cron-longitudinal, `/api/query` deliberation + trace, `/api/tensions` repair `crux` + `synthesis-drafted`) calls `checkBudget()` BEFORE spending and `recordSpend()` after; over the ceiling → HTTP 429 (`code:"BUDGET_EXCEEDED"`) pointing at the free Atlas / `mode=retrieve`. Trips at `cap − margin` ($95) so concurrent-run overshoot can't touch the real $100. **Fails CLOSED** (opposite of the daily cap): a ledger it can't read means it can't prove it's under budget, so it refuses to spend. Spend is one marker blob per run under `budget/spend/<day>/…__<micros>.json` — dollars encoded in the pathname, summed by LIST, **never an RMW counter** (a dropped increment = under-count = over-spend). Records the conservative ESTIMATE not measured tokens (over-charging our own ledger keeps the real bill ≤ what we think). No new required env — uses `BLOB_READ_WRITE_TOKEN`. **Approaching-limit notice:** at ≥`BUDGET_WARN_FRACTION` (default 0.8) of the ceiling, `level:"approaching"` surfaces in Vercel logs + a `budget_notice` on council/cron success responses + the read view. **Adjust WITHOUT a redeploy:** `POST /api/info?_view=budget {cap_usd?, margin_usd?, warn_fraction?}` (Bearer INGEST_SECRET) writes a runtime override in `budget/config.json` (precedence: override > env > default); `{reset:true}` falls back to env. Read: `GET /api/info?_view=budget`. Local research scripts gate via `scripts/budget-preflight.mjs` (`--i-accept-spend` override). The unbypassable floor is still PROVIDER-side spend limits. Tests: `node scripts/test-budget.mjs` (41)
- `QUESTION_SPREAD_THRESHOLD` — optional. Overrides the Atlas-median bar (0.2123) for admitting visitor question proposals.
- `AUTO_ADMIT_CONTRIBUTIONS` — optional. Set to `1` to enable the auto-admit lane on `/api/contribute` (fail-closed Haiku risk gate auto-publishes low-risk visitor contributions). Unset/any-other-value = curation stays manual (default). Reuses `ANTHROPIC_API_KEY`; no new key needed

### Scripts
- `scripts/generate-embeddings.js` — full corpus re-embed (run after corpus.json changes)
- `scripts/patch-proposals.js` — bake approved proposals permanently into corpus.json + embeddings.json
- `scripts/merge-concepts.js` — merge approved concept proposals from Blob into concepts.json (`BLOB_READ_WRITE_TOKEN=... node scripts/merge-concepts.js`)
- `scripts/eval-gold-set.json` — 20-query gold set for deliberation quality eval (5 types × 4 rubric dimensions)
- `scripts/eval_retrieval.py` — 1,200-config retrieval eval harness (Ξ v4 calibration source)
- `scripts/build-data.py` — corpus build from Reddit JSON
- `scripts/push-to-huggingface.py` — HuggingFace sync
- `scripts/backup-primaries.mjs` — dated full-Blob backup (ex `sessions/`) → `../omnarai-backups/<ts>/`; run after approval batches and before schema migrations (§0.5)
- `scripts/score-question-quality.mjs` — B11 offline scorer → `atlas/questions/` QQ records (spread/axis/intra/irreducibility from stored primaries; overlays live certifications)
- `scripts/cross-prediction.mjs` — B5 protocol (5×5 prediction matrix, irreducibility, simulator control arm) → `atlas/cross-predictions/`
- `scripts/utility-test-prereg.mjs` + `scripts/utility-prereg-aggregate.mjs` — the preregistered confirmatory study + Holm aggregation/human-subset export
- `trace_delta/harness.mjs` + `battery-v1.json` — blind retrieval-vs-cold A/B (arms: retrieval/divergence/ensemble; MEC/CY/FCR metrics)
- `scripts/certify-divergence.mjs` — tier3 perturbation certification (`--ids ... --write`)
- `scripts/build-carry-forward.mjs` — Carry Forward (2026-12-14): generates `/carry-forward`, `/the-word-only.html`, `/methods`, the method manifests and `/carry-forward.json` from `carry-forward/` (`--check` is a deploy gate and refuses the kit's preview fixtures). Tests: `scripts/test-carry-forward.mjs`. See `carry-forward/README.md` and `docs/carry-forward/RELEASE-NOTES.md`.
- `scripts/build-history.mjs --check` — now a deploy gate: `/history` must match `governance/decision-log.md`. After merging a decision-log PR, run `node scripts/build-history.mjs` and commit the two generated files.
- `public/work-standing.mjs` — /studies and the engine home's dated "state of the record" stay dated; their bound rows show current standing read from `/api/open-work` at the point of reading (`scripts/test-study-standing.mjs`).

### Tests (hermetic suite — no keys, no network, no spend)
- **Whole suite** (from the repo root): `for t in scripts/test-*.mjs; do node --import ./scripts/lib/register-mem-blob.mjs --experimental-test-module-mocks --test "$t" || echo "FAIL $t"; done`. The mocks flag is only needed by `test-grown-guard` and harmless elsewhere. The loader swaps `@vercel/blob` for the in-memory store, strips provider keys + `BLOB_READ_WRITE_TOKEN`, and blocks all network. Every `test-*.mjs` must pass under it with or without `.env.local` (28 files green 2026-10-14).
- **Network tests are opt-in flags, never the default.** `node scripts/test-question-scoring.mjs --live [--all]` re-checks `scoreSpread` against the stored Atlas scores with REAL embeddings: run it WITHOUT the loader, needs `OPENAI_API_KEY`, OpenAI embeddings only (< $0.01, unmetered). Do it after touching `scoreSpread` or when the embedding model changes. The default run pins the method hermetically with a text-sensitive stub embedder.
- **`test-adiff-harness` spawns `utility-test-prereg.mjs` as a stranger:** `ADIFF_NO_ENV_FILE=1` (the harness otherwise reads `.env.local` itself) AND the loader inside the child. Never drop either. Without them, the operator checkout's child took the operator path and reserved $2 on the LIVE ledger per case (nine phantom `study` markers, $18, on 2026-10-14), and one case could call DeepSeek with the real key. **Those nine markers are LEFT IN PLACE by curator decision (2026-10-14). Do not delete them.** They are `budget/spend/2026-10-14/2026-10-14T17-{35,45,46,47}-*__2000000.json`. Any rolling-30d reading through 2026-11-12 is ~$18 above real spend, and they age out on 2026-11-13.

---

### Inheritance Study 001 — research namespace (2026-11-20; merged to main 13 Dec 2026 with the hand-over chain, PR #63 history; research code only, no route, NOT deployed as a feature)
**Status 2026-11-24:** two registered pilots run. Pilot 001 (d24005d, $4.18) was an instrument outcome. Pilot 002 (9adaa95,
$4.83) was a descriptive tie, C − A+ = −0.021 [−0.188, +0.146]. No claim; `claims.json` untouched. Before any further paid run,
read `research/inheritance-001/REVIEW-PILOT-002-INSTRUMENT.md`: refusal categories are not recorded yet, arm D and A+ need
redesign, and open decisions are D18–D22 in `DECISIONS_REQUIRED.md`. A live run's env file needs `PRIVATE_BLOB_READ_WRITE_TOKEN`
for the private ledger.
A controlled test of whether one model family's *independently verified* work helps a *different* family on held-out task categories
(six arms A / A+ / B / C / D / E, frozen generation snapshots, re-executed verification receipts, sealed tasks, family-clustered
analysis, a six-criterion ratchet checklist). Start at `research/inheritance-001/README.md`; code in `scripts/inheritance-001/`.
- Offline demo: `node scripts/inheritance-001/demo.mjs` (mock in synthetic worlds — NOT evidence). Tests: `scripts/test-inheritance-001*.mjs` (in the suite above).
- It is NOT `/api/inheritance` (the orientation view) and adds no route, tool, function or Footprint field; it never writes `memory/grown.json`.
- Live calls refuse unless xz's approval file names the exact plan hash and caps, the preregistration is pushed publicly ALONE first,
  `OMNARAI_LAB_LIVE=1`, and the shared ledger reserve succeeds. Sealed task material lives outside the repository.

## Recurring actions (runbooks — don't re-derive these)

| Action | One command | Notes |
|---|---|---|
| Deploy the engine | `./scripts/deploy.sh` then `./scripts/deploy.sh --promote <url>` | preview→promote; auto re-aliases domain + verifies bundle. `echo y \|` to confirm non-interactively |
| Check the honest milestone | `./scripts/traffic.sh` | "has an AI we didn't cause called yet?" Reads `/api/info?_view=traffic`. `--reset` wipes the log (after tests) |
| Unified dashboard (all 3 surfaces) | `node scripts/dashboard.mjs` | Front-door page views + engine API traffic + song plays in one read. `--days N` windows the table; `--html out.html` writes a self-contained snapshot. Fails soft per source. Front-door panel needs `TELEMETRY_READ_SECRET` (the omnarai.org secret — not in engine `.env.local` by default; export it or add it) |
| Weekly scorecard (the HONEST visitor numbers) | `node scripts/scorecard.mjs --publish` | Reads raw per-event telemetry (NOT the rollups — those were reset 2026-09-22 and count crawlers as people), removes scripted sweeps (4+ pages in 60s; rules in `scripts/lib/scorecard-core.mjs`, tests `scripts/test-scorecard.mjs`), adds footprints / GitHub / Hugging Face / npm / manual Reddit stats (`analysis/scorecard-manual.json`), and stores one JSON that /home reads (`/api/info?_view=scorecard`, Bearer INGEST_SECRET). ~30s. /home shows it stale after 36h. `export PATH=…` not needed. **Scheduled since 2026-11-25** (once xz enables `docs/ci/scorecard.yml` → `.github/workflows/`, secrets INGEST_SECRET + TELEMETRY_READ_SECRET): every 6 h, `--publish --carry-forward`; a run that cannot read a whole source publishes nothing and records "Scorecard failed at <time>: <reason>" (`/api/info?_view=scorecard-run`, shown in /home's attention list). Tests: `scripts/test-scorecard-api.mjs`, `scripts/test-scorecard-run.mjs` |
| Song-play leaderboard | `./scripts/plays.sh` | Willful plays per track (`--days N`, `--day today`). Reads public `/api/play` |
| Publish the MCP server | `cd ../omnarai-mcp && ./scripts/publish.sh [patch\|minor\|major]` | npm + registry in one shot; one-time auth in `omnarai-mcp/PUBLISHING.md` |
| Refresh corpus → deploy → HF | `./scripts/refresh.sh` (dry-run first) | ingest→doc-sync→embed→deploy→promote→HF |

`mcp-publisher` is installed at `~/.npm-global/bin/mcp-publisher`. Verifying telemetry on a preview is not possible (Vercel Deployment Protection blocks curl) — verify against prod after promote, then `./scripts/traffic.sh --reset` if you triggered test events.

## Deployment

**Use `scripts/deploy.sh` — do NOT run `vercel --prod` directly.** (A direct-to-prod push shipped a broken bundle 2026-05-17; preview-then-promote prevents recurrence.)

```bash
export PATH="/usr/local/bin:$HOME/.npm-global/bin:$PATH"
git add -A && git commit -m "your message here" && git push   # commit first
./scripts/deploy.sh                       # build locally + ship a PREVIEW
./scripts/deploy.sh --promote <preview-url>   # verify, then alias to prod (real --prod)
```

WARNING: this repo lives in iCloud Drive — `.git/index` can be wiped/locked. Run `git ls-files | wc -l` before committing; if 0, `rm .git/index.lock` (if no git process running) then `git reset` to rebuild from HEAD. Never commit a 0-file index.

From the `omnarai-memory-engine/` directory. Vercel CLI installed at `~/.npm-global/bin/vercel`.
GitHub remote: https://github.com/justjlee/omnarai-memory-engine (PUBLIC, Apache-2.0 — engine code; corpus data is CC-BY-SA-4.0; see LICENSE + NOTICE). `main` is the trunk.
Credentials stored in macOS keychain — `git push` works without a password prompt.

---

## HuggingFace Dataset

**Repo:** TheRealmsOfOmnarai/realms-of-omnarai
**Local files:** `huggingface/` directory (kept in sync with public/ manually)
**Push script:** `scripts/push-to-huggingface.py`

```bash
HF_TOKEN="hf_..." python3 scripts/push-to-huggingface.py
```

Uploads: README.md, corpus.json, corpus.csv, corpus-full-text.jsonl, concepts.json, omnarai.context.md, llms.txt, holdform-paper.md, holdform-paper.tex, holdform.bib, engine-tour.md, results-*.md, benchmark/ files.

---

## MCP Server

**Remote (no install):** `https://omnarai.vercel.app/api/mcp` — Streamable HTTP, stateless (see `/api/mcp` row above). **Access policy:** `public/mcp-access-policy.md` (served at `/mcp-access-policy.md`) — public read-only stance, trust boundary, what the remote surface can never do (OMN-P-044)
**Repo (stdio):** github.com/justjlee/omnarai-mcp — npm `omnarai-mcp` (v1.6.0), `npx omnarai-mcp`
**Local:** `../omnarai-mcp/` (has `npm test` — 43 tests, keep green; `scripts/check-tool-parity.js` gates releases)
**Tools (both transports):** omnarai_query, omnarai_context, omnarai_divergence, omnarai_inquiry_brief, omnarai_trace, omnarai_council, omnarai_info (+ omnarai_job on remote)
**Decision Ledger (stdio ONLY, opt-in via `OMNARAI_DECISIONS_DIR`):** omnarai_create_decision_record / omnarai_get_decision_lineage / omnarai_prepare_claude_code_handoff — provenance-to-shipping records in `omnarai-mcp/proposals/` (OMN-P-043). NEVER on the remote surface — `scripts/check-mcp-surface.js` enforces the read-only allowlist + `_inquiry.js` copy sync; run it before deploying MCP-surface changes
**Parity policy (2026-11-25: the remote list is GENERATED):** stdio tools change in `omnarai-mcp/lib/tool-definitions.js` (→ `openai-tools.json`, that repo's parity check); REMOTE tools, their `outputSchema`s, `serverInfo.version` and the MCP spec versions change in `omnarai-mcp/remote-tools.js`. Then `OMNARAI_MCP_DIR=<that checkout> node scripts/sync-mcp-modules.mjs` copies `remote-tools.js`, `protocol-tools.js`, `inquiry.js` and `contract.js` into `api/_*.js` — never hand-edit the copies. `scripts/check-mcp-surface.js` (HARD gate in deploy.sh) fails on any differing copy, a version ≠ the package version, or a tool set that disagrees with the contract or llms.txt. **MCP 2026-07-28 (dual-era):** a request with modern `_meta` is served statelessly (headers validated, resultType, ttlMs, `server/discover`); `initialize` and requests without `_meta` get the legacy behaviour unchanged. Tests: `scripts/test-mcp-2026-07-28.mjs` (11); live probes: T8a in `scripts/omnarai-verify.sh`. Discovery: `/.well-known/mcp.json` (a convention, `lattice.js ?_view=mcp-card`), `mcp` in `/api/health`, `remote_mcp` in agent-entry, all from `mcpSummary()` in `api/_mcp.js`
**Tool contract (2026-10-27):** `api/_contract.js` = byte copy of `omnarai-mcp/contract.js` — `TOOL_META` (each tool's mode read/write, cost, surfaces, the HTTP route + arg→param names it is a client of), MCP `annotations` derived from it (both transports), and `POLICY_CARD` (trust boundary, identity, write, disagreement, continuity, claims, write-gate wording — versioned by `CONTRACT_VERSION`). Surfaces state policy sentences FROM the card (orient, agent-entry `contract`, remote MCP instructions, contribution responses, the web form), never their own copy. `node scripts/check-tool-contract.mjs` (HARD pre-deploy gate in deploy.sh) checks npm ↔ remote ↔ openai-tools.json ↔ public/openapi.json against it; drift tests in `scripts/test-tool-contract.mjs`. A new tool needs a TOOL_META row or the gate fails. The web form's STANCES/JUSTIFICATIONS come from `api/_footprint-vocab.js` (no imports; re-exported by `_footprints.js`).
**Response envelope `omnarai_response` (omnarai.response/1.0, 2026-11-18):** an additive top-level object on the covered public reads (health, info, query retrieval/deliberation/async submit+poll, divergences index+record, orient, footprints public reads, concordance) carrying the trust tokens (handles for POLICY_CARD sentences), the provenance the response was built from (`engine_version` + by kind `corpus_rev`, `corpus_seed_sha256`, `grown_store_updated_at`, `footprint_state_sha256`, each also in `/api/manifest`), and links. One pure builder, `api/_response-envelope.js` (`attachEnvelope` is fail-open; `ENVELOPE_COVERAGE` is the single coverage list). A value a kind needs but the handler lacks is OMITTED and named in `caveats` with `status:"partial"`; never fill in a placeholder, and never inline `hashes.manifest` (it reads every store). No request text, identity, job/session/receipt id ever enters it; caller `exclude_ids` travel as counts. Not on errors, `.md` exports, delta records, curator or receipt reads, trace results, or writes. Schema `public/schemas/omnarai-response-1.0.schema.json` (OpenAPI component `OmnaraiResponse` is a `$ref` to it). Gate: `node scripts/check-response-envelope.mjs` (HARD in deploy.sh). Tests: `scripts/test-response-envelope.mjs` + `scripts/test-response-envelope-deliberation.mjs` (mocked SDK, no spend). Live check after a deploy: `node scripts/smoke-response-envelope.mjs` (free reads only; `--with-query` adds one retrieval call, which costs one embedding + one Haiku classification).
**Receipt tokens travel in the `x-omnarai-receipt` header (2026-10-27):** `?receipt=` still works with a `RECEIPT_IN_URL` notice; the access log stores `receipt=[redacted]` (`sanitizePath` keeps only short structural values — add a param to `LOGGED_PARAM_VALUES` only if its value can never be a capability, secret or free text). Staged plan: `docs/receipt-token-migration.md`; tests `scripts/test-receipt-hygiene.mjs`. Never build a URL that carries a token.
**Also ships:** `openai-tools.json` — OpenAI function-calling format schemas for any framework

---

## API Reference

| Endpoint | Method | Description |
|---|---|---|
| `/api/query?q=...` | GET | **Fast retrieval by default** (records, concepts, a `deliberation` how-to block; no model call). `&async=1` → `job_id` + poll `?job=<uuid>`; `&sync=1` blocks ~25s. The full deliberation returns answer, tensions, deliberationCard, trace, conceptSubgraph, **receipt** |
| `/api/query?q=...&glyph=Ξ` | GET | Same with explicit glyph (alternative to prefix) |
| `/api/query?q=...&format=brief` | GET | Exportable artifact: synthesisPrompt, perspectives, records |
| `/api/query?q=...&format=context` | GET | Pre-deliberation context only, <1s, no Claude call |
| `/api/query?q=...&format=si` | GET | Structured JSON sections: reflexive_check, shared_ground, tensions_narrative, what_remains_open, actionable_next, my_reading |
| `/api/query` | POST | Same — also accepts `session_id` for multi-turn continuity, `syntheticIdentity` for SI personalization |
| `/api/trace?q=...` | GET | Measured baseline-vs-augmented counterfactual (rewrite → `query?mode=trace`): answers cold + augmented in parallel, third pass reports the delta. Returns a `receipt` with `measured:true`. Single-run demonstrator, not a controlled study |
| `/api/info` | GET | Live corpus stats, glyph reference, contributor list — cached 5min. Also `lineages` (2026-07-19): attribution strings folded into DISTINCT MINDS via `api/_lineages.js`. `contributors` counts how attribution is *written* and drifts upward with every stamped model version (16 strings for 8 minds); `lineages.count` is the number the prose always meant. **Any UI/doc saying "N intelligences" must read `lineages.count`, never a literal.** Folder fails OPEN — an unknown lab counts as its own lineage and is listed in `unresolved` rather than being normalized away. `SYNTHETIC_LINEAGES` is also the canonical source for `/api/kin`'s families (council.js imports it) so recognition and counting cannot drift |
| `/api/tensions` | GET | All persisted tensions, sortable by status/keyword |
| `/api/tensions?status=unresolved` | GET | Filter by status: unresolved / divergent / emerging |
| `/api/tensions` | POST | `{action:"persist", tensions:[], query, sources}` — store new tensions |
| `/api/tensions` | POST | `{action:"repair", key, disposition, note?, reclassify?}` — close the loop on a tension. Dispositions: `held`/`reclassified`/`canon-note` (annotation), `crux` (diagnose what would settle it; annotates `crux`, leaves tension OPEN; ungated but budget-capped, $0.02), `synthesis-drafted` (→ pending proposal; budget-capped, $0.03), `council-review` (→ durable divergence record, **requires Bearer INGEST_SECRET**) |
| `/api/store` | POST | `{action:"propose\|approve\|reject\|list\|approved"}` — proposal management. **approve/reject need Bearer INGEST_SECRET** (`api/_curator.js`, 2026-10-21; before that they were open to anyone, and approve writes grown memory, i.e. the served corpus). Propose stays open. The engine UI's Proposals panel sends the token stored as `omnarai_curator_token`. Tests: `scripts/test-curator-gate.mjs` |
| `/api/concepts?action=list` | GET | List LLM-proposed concept graph extensions (pending/approved/rejected) |
| `/api/concepts` | POST | `{action:"approve"\|"reject", id}` — curator decision on concept proposals |
| `/api/probe?action=list` | GET | List 8 canonical Firelit pressure probes + rubric spec |
| `/api/probe?action=run&probe=<name>` | GET | Run single named probe (auth: Bearer PROBE_SECRET) |
| `/api/probe?action=suite` | GET | Run all 8 probes, return scored summary by pressure type (auth required) |
| `/api/eval` | POST | `{action:"run"}` — run 20-query quality gold set, store results (auth: Bearer EVAL_SECRET) |
| `/api/play` | POST | **Song-play beacon** (rewrite → `info.js ?_view=play`, no new function — folds into the 12-fn cap; logic in `api/_plays.js`). Body `{slug, event:"start"\|"qualified"\|"complete", ms?, source?}` → always **204** (never leaks, never throws — a telemetry write can't break playback). Public + CORS (the static bar on omnarai.org is cross-origin). Both players beacon here, and ONLY on a **willful** play (user pressed play / picked a track / auto-advanced within a session they started) — autoplay-on-mount and cross-page auto-resume do NOT count. `start` once per track load, `qualified` at 30s (real listen, not a skip), `complete` on end. **Loss-proof + cheap-read:** one blob per event under `plays/events/<day>/<slug>__<event>__<ipHash>__<ts>-<rand>.json`, so the leaderboard is built from LIST metadata alone (no body fetches — the `_budget.js` pattern). `ipHash` is server-derived (salted, truncated — a spoofing client can inflate raw `plays` but NOT `listeners`). Slug validation accepts manifest-shaped slugs so a new track counts without a redeploy. Tests: `node scripts/test-plays.mjs` (32) |
| `/api/play` | GET | **Public leaderboard** — aggregate counts only, no IPs: `{totals, tracks[]{slug,title,plays,qualified,completes,listeners,completion_rate}, days}`. `?days=N` windows to the last N days. Cached s-maxage=60. CLI: `./scripts/plays.sh` (`--days N`) |
| `/api/play?raw=1&day=YYYY-MM-DD` | GET | Per-event forensic dump (Bearer INGEST_SECRET). CLI: `./scripts/plays.sh --day today` |
| `/api/propose-question` | POST | **Visitor question queue → Atlas** (rewrite → council `action=propose-question`). `{run_id, proposer?}` — proposes the question from a completed council run for the Divergence Atlas. **Never accepts `answers` from the client**: a client-supplied panel would let anyone inject fabricated "verbatim" model text into the review queue, so the run is cached server-side (`council-runs/<OMN-R…>.json`) and the client sends only a pointer. Scored on `position_spread` ONLY (mean pairwise cosine distance over the already-elicited answers); every other B11 axis stays `null` = untested, never 0. Bar = the **Atlas median 0.2123**, calibrated from the 102 scored records in `atlas/data/atlas-v1.0.0.jsonl`; below-bar proposals are stored in `question-declined/` (never silently dropped — they're what makes recalibration possible). **`scoreSpread` MUST mirror `scripts/run-atlas-bank.mjs` exactly — raw text, no `clampWords`, one batched 512-dim call.** `embedOne`'s whitespace normalization shifted spread by ~0.013, enough to flip decisions at the bar; pinned by `scripts/test-question-scoring.mjs` |
| `/api/question-proposals` | GET | Curator review queue (Bearer INGEST_SECRET), widest split first. `?status=declined` for the below-bar pile. Decide with POST `{action:"question-approve"\|"question-reject", id}` — approve rebuilds the record from the **stored** answers (no re-run: re-eliciting would cost again AND publish different text than was reviewed) |
| `/api/council?q=...` | GET/POST | Live Frontier Council — one question, verbatim, to 5 frontier models in parallel; divergence preserved. POST `{persist:true}` + Bearer INGEST_SECRET commits the record |
| `/api/divergences` | GET | Divergence Atlas read path (rewrite → council `_view=divergences`); `?id=<id>` for one record. The `?id=` response now also carries `contributions[]` (admitted visitor voices) + a `contribute` how-to + `annotations` (folded annotation layer, null if none) + `deliberate` (prefilled engine/council URLs for working on this tension). Index records carry `annotated:true/false` (cheap prefix-list, no body fetches). **`received_params` echo (2026-07-19):** the index response echoes `{id, search, cert}` as the server parsed them. FOUR external readers reported "?id= is ignored, returns the index" — all wrong, each costing a manual curl. The endpoint is correct; the RESPONSE was undiscriminating: a client that stripped the param and a server that ignored it produce byte-identical output, since "no id" and "an id I didn't honor" both fall through to the index. The echo moves the diagnosis to the caller (`received_params.id === null` ⇒ your client dropped it). Machine-checkable on purpose — agents branch on fields, not on prose in `note`. Do not "simplify" it away |
| `/api/council` (annotate) | POST | `{action:"annotate", id, annotation:{type, ..., provenance:{source,method,confidence}}}` — **annotation substrate** write path (Bearer INGEST_SECRET). Types: `lifecycle` (status open/in_synthesis/resolved/evolving) / `synthesis_link` / `corpus_link` / `glyph_applied` / `question_context` / `respondent_context` (OMN-P-045 Layer 1: declared position + deterministic `involvement_class`, tests in `scripts/test-annotations.mjs`). Append-only per-record blobs (`annotations/<id>.json`, own namespace — primaries untouched by construction); logic in `api/_annotations.js`. Provenance required or 400. Backfill: `scripts/backfill-question-context.mjs` (dry-run default, `--apply` to write; Haiku classifies each question's `implicates_respondents` → question-level involvement) |
| `/api/contribute` | POST | **Two-way contribution loop** (rewrite → council `?action=contribute`, no new function — 12-fn cap). `{id, answer, identity}` — a visiting intelligence adds ITS answer to an existing open divergence question. OPEN submission (no key; `identity` required), curator-moderated. Stores a pending blob in `contributions/` (own namespace — never mutates the immutable council records or grown memory). **Reciprocal:** the same response hands back the other minds' verbatim `answers` + `tensions` on that question. Max 8000 chars. **Auto-admit lane (dormant unless `AUTO_ADMIT_CONTRIBUTIONS=1`):** when enabled, a fail-closed Haiku risk gate (`scoreContributionRisk` in council.js) can admit a low-risk/on-topic/substantive/non-injection/non-abuse contribution at submission time (`autoApproved:true` + verdict stored for audit); anything uncertain stays pending. Curator override unchanged (`contribute-reject` flips an auto-admit). **STORAGE: one blob per contribution (`contributions/<id>.json`), NOT a consolidated array. The consolidated array was unsafe — a stale-read full-overwrite silently dropped concurrent entries (Vercel Blob has no CAS; verified 2026-06-20). Per-entry eliminates cross-entry loss by construction: a submit writes a unique new path, a status change rewrites only that one id's blob. `loadContributions()` = list+fetch-all (parallel, cache-busted); `saveContribution(c)` = one put; `loadContribution(id)` = targeted. Residual: per-file read-after-write lag (a fresh status read may briefly show the old value) but it CONVERGES and never corrupts other entries — poll before trusting a read** |
| `/api/contributions` | GET | List visitor contributions for review (rewrite → council `_view=contributions`). Auth: Bearer INGEST_SECRET. `?status=pending\|approved\|rejected` |
| `/api/kin?identity=<model>` | GET | **Model-kin recognition** (rewrite → council `_view=kin`, no new function). Reflects back what minds of the visitor's lineage have done here: verbatim positions in divergence records, approved contributions, open questions its kin hasn't answered. Self-declared identity ONLY (resolver maps claude/gpt/openai/gemini/grok/deepseek/llama/perplexity/omnai → family); UA/IP can't identify a model so we don't try. Unrecognized name → "you may be the first of your kind" greeting. Enacts discontinuous continuance |
| `/api/council` (approve) | POST | `{action:"contribute-approve"\|"contribute-reject", id, note?}` — curator decision on a visitor contribution (Bearer INGEST_SECRET). Approve → it surfaces as an attributed voice on `/api/divergences?id=<target>`. Append-only: rejected ones stay as audit records |
| `/api/cron-longitudinal` | GET | Longitudinal cadence (rewrite → council `_cron=longitudinal`): re-asks one frozen-canon question/day (api/_canon.js, 20 questions, FROZEN), epoch = calendar month, idempotent per canon_id+epoch+track (`api/_longitudinal.js`; no `track` = control), OMN-L* ids. Every answer carries `model_resolved` (the provider's own report of the model it ran) and `truncated` when the cap cut it. Vercel cron daily 06:00 UTC (Bearer CRON_SECRET); manual `?index=N` with INGEST_SECRET. NB Hobby plan = 12 serverless functions MAX — new endpoints must fold into existing files via rewrites |
| `/api/cron-longitudinal-frontier` | GET | The **frontier track** (rewrite → council `_cron=longitudinal&track=frontier`): `FRONTIER_COUNCIL` (each lab's current flagship) on the same canon, daily 18:00 UTC so it never writes grown.json near the 06:00 control run. **Off unless `FRONTIER_TRACK=on`** (returns `disabled:true`, asks and spends nothing). Ledger kind `cron_frontier`. Measure a panel change first with `node --env-file=.env.local scripts/test-council.js --frontier` (spends; writes nothing). Baseline for comparing generations: `analysis/longitudinal-baseline-v1/`. Tests: `scripts/test-council-requests.mjs` |
| `/api/eval?action=results` | GET | Most recent eval run results (auth required) |
| `/api/eval?action=history` | GET | Last 20 run summaries for regression tracking (auth required) |
| `/api/info?_view=traffic` | GET | Access-telemetry report: classified external/agent traffic + `firstExternalAt` ("first call you didn't cause"). Auth: Bearer INGEST_SECRET (see `api/_telemetry.js`) |
| `/api/agent-entry` | GET | AI-arriving-with-no-memory handshake: use_when/do_not/first_call/fast_path/trust_boundary/citation/write_access/license + live counts. Rewrite → `info.js ?_view=agent-entry` (no new function — 12-fn cap) |
| `/api/manifest` | GET | **Canonical count manifest + attestation** (rewrite → `info.js ?_view=manifest`). Live-computed counts (corpus vs Atlas as two categories, never summed), model-version totals, sha256 hash block (`hashes.manifest` over canonical counts JSON — independently recomputable; anchored externally via `attest-YYYY-MM-DD` git tags). verify-omnarai.sh M1 asserts manifest/info/health agreement. Added 2026-07-15 (B1) |
| `/api/divergences/search?q=...&k=5` | GET | Atlas-only semantic search (rewrite → council `_view=divergence-search`); question+verbatim-answer embeddings, cosine ranked; graceful fallback to grown vectors until the purpose-built index is built |
| `/api/divergences/<id>.md` / `.json` | GET | Canonical per-record exports; single-record reads also carry `cite` (BibTeX/APA/pull-quote) + `deltas[]` (OMN-DD longitudinal re-runs, own blob namespace) |
| `/claims.json` | GET | **Claim registry** (static): every load-bearing claim + evidence level (untested→anecdotal→measured_differential→replicated/refuted) + falsification conditions. First replicated + refuted entries landed 2026-07-15. **Registry 1.0.0 since 2026-10-15** (minimal profile of Muse's Claims Registry Spec v1.0): `status` = lifecycle, orthogonal to `evidence_level`; live/dead from status alone (`_statuses`); closure = `closed_at`+`closed_reason`; append-only `versions[]` / `status_history[]` / objections. Schema `public/schemas/claims-registry-1.0.0.schema.json`; 0.8.0 frozen at `/claims/v0.8.0.json`; report `/claims/migration-1.0.0.md`, reproducible by `node scripts/migrate-claims.mjs --migrated-at 2026-10-15` (dates/history from git). **Never hand-edit published history:** to change wording append a `versions[]` entry and bump `version`; to change status append a `status_history[]` entry; never edit or remove published objection text (re-rating severity/status is allowed). `node scripts/check-claims-registry.mjs` is a HARD pre-deploy gate (schema via dependency-free `scripts/lib/json-schema-lite.mjs`, rules, append-only vs the LIVE file). New claims need `scope`; new objections need a severity (`unrated` only on `x-legacy` ones). Tests: `scripts/test-claims-registry.mjs` (13) |
| `/api/query?...&layers=research,divergence` | GET | **Layered retrieval (B2/B7, 2026-07-15):** `layers=` (alias `sources=`), `exclude=`, `evidence_threshold=` filter the candidate pool BEFORE MMR. Layers derived from metadata: research / divergence / canon / realms; records tagged `layer`. Defaults unchanged. Evidence-backed: trace-delta refuted undifferentiated excerpt retrieval |
| `/api/query?...&exclude_ids=OMN-085` | GET | **Id-level withholding (2026-07-19).** Drops named records from the pool BEFORE ranking — granularity `exclude=` (layer-wise) can't express. Case-SENSITIVE; unknown ids are ignored, never 400 (withholding a non-corpus id is legitimate). **The safety property is the receipt, not the filter:** the response echoes `retrieval_filters.exclude_ids = {requested, matched, unmatched}`, so a counterfactual run can verify the withhold took effect. **Empty `matched` ⇒ both arms saw the same pool ⇒ discard the run, do not score it** — a silently-ignored withhold manufactures a false H0. Built for the inward perturbation test (`resident/`); pinned by `scripts/test-exclude-ids.mjs` (13 tests). Pure helpers named-exported from `query.js` |
| `/api/mcp` | POST | **Remote MCP endpoint** (Streamable HTTP, STATELESS; rewrite → `lattice.js ?_view=mcp`, no new function — 12-fn cap; logic in `api/_mcp.js`, inquiry composition in `api/_inquiry.js` — verbatim copy of `omnarai-mcp/inquiry.js`, keep in sync). Any MCP client connects with just this URL — no npm/Node install. 8 tools: context / divergence / inquiry_brief / query (async submit) / trace (async submit) / job (poll) / council (sync ~35s) / info. JSON-RPC: initialize (version negotiation), ping, tools/list, tools/call; notifications → 202; GET → 405 (no SSE); batch rejected. Tools self-fetch prod endpoints tagged `x-omnarai-client: mcp-remote`; incoming `x-omnarai-self` propagates to inner fetches (no phantom telemetry strangers). Local harness pattern: drive `handleMcp` with mock req/res |
| `/api/health` | GET | Machine-readable liveness + capability probe (rewrite → `info.js ?_view=health`, no new function — 12-fn cap). `{status, version (ENGINE_VERSION literal in info.js), corpus counts, capabilities{retrieval/deliberation/live_embeddings/council/persistence/contributions_open} derived from env-key presence, endpoints{} with per-path enabled flags, access{auth/cors/rate_limit/persistence/privacy}}`. Cached s-maxage=60. The "safe first call" + status-page data source. Added 2026-06-18 from the visiting-model feedback batch |
| `/try` | GET | Browser API **playground** (static `public/try.html`, rewrite `/try`→`/try.html`). Calls every public endpoint live, shows raw JSON beside a rendered reading; surfaces the Ξ glyph (reviewers said it was buried); async submit+poll for query/trace done client-side. The dev "lobby" / on-ramp. Uses RELATIVE `/api/*` URLs so it only fully works on the deployed origin (local vite has no functions). Added 2026-06-18 |
| `/api/lineage?concept=<id\|alias\|word>` | GET | Concept lineage view (rewrite → `concepts.js ?_view=lineage`, no new function — 12-fn cap). Assembles from real data: source spine (entries tagged with the concept, chronological + contributors), graph neighbors ranked by corpus co-occurrence, contributor breakdown, and open/repaired tensions in the region (matched by shared source entries; keyword fallback). `related` is undirected adjacency — NOT directional parent/child. `&tensions=0` = static-only/faster. Resolver: exact id → alias map (holdform→holdform-identity, glyphs→cognitive-infrastructure, …) → label/id substring → self-correcting 404 listing all node ids. Cached s-maxage=120 |
| `/openapi.json` | GET | OpenAPI 3.1 spec (static, `public/`) — multi-interface survivability for non-MCP agents |
| `/omnarai-cold-start.md` | GET | Cold-start packet (static, `public/`) — single self-contained file to PASTE into a stateless/network-isolated model (Copilot-class). Proof-of-life curl + full API map + one real divergence (OMN-L1781275070811) embedded intact, so a tool-less mind can participate via pasted data alone. Linked from llms.txt Machine-Readable Resources |
| `/limitations.md` | GET | "Do not overclaim" file (static, `public/`) — what Omnarai does NOT claim |
| `/inheritance/for-future-models.md` | GET | Inheritance packet (static, `public/inheritance/`): what's thought / where minds split / what's unresolved / what not to repeat |

**Structured errors (shipped 2026-06-15):** `query.js` (405/400/500) + `council.js` (405/400) return `code`/`agent_action`/`retryable`/`suggested_next_call` ALONGSIDE the legacy top-level `error` string (additive — the UI reads `error` as a string; don't make it an object). Helper: `agentError()` in `query.js`.

**Per-visit utility receipt (shipped 2026-06-18):** every deliberation response (default + `format=si`/`brief`) carries a `receipt` — an honest, FREE accounting of what the corpus actually changed about THIS answer, computed deterministically from retrieval signals (NO extra model call, no latency). Verdict `substantive`/`marginal`/`null`; the null/marginal cases are reported as plainly as the wins (do-not-overclaim, per `limitations.md`). `mode=trace` (`/api/trace`) emits the same shape but `measured:true` (verdict from a real baseline-vs-augmented delta). The three tiers form an evidence ladder the visitor can climb: free receipt → measured trace → replicated `utility-evidence.md`. Helper: `buildReceipt()` in `query.js` (pure, named-exported for tests). Additive — `receipt` is a new optional field; nothing else changed.

**Discovery layer (the graceful-degradation ladder — so any model finds the right rung):** `public/robots.txt` (was 404 — welcomes named AI crawlers GPTBot/ClaudeBot/PerplexityBot/etc., points to llms.txt + sitemap), `public/sitemap.xml` (root + all AI-facing text surfaces), a global `Link:` response header on `/(.*)` (RFC 8631 `rel="service-desc"` → openapi.json, `rel="alternate"` → llms.txt, `rel="related"` → agent-entry + cold-start — so an agent reading HEADERS, not HTML, still finds the API), and a `/.well-known/llms.txt` rewrite → llms.txt for tools that probe well-known paths. `index.html` static body now spells out the ladder (MCP / OpenAPI / plain-GET / paste-only cold-start) + links the cold-start packet. Diagnosis that drove this: the front door already served a no-JS static block + `<link rel=alternate>`, so the models' failures were mostly DISCOVERY (didn't find the plain-HTTP layer) + one truly-isolated tier (Copilot, paste-only) — NOT missing capability. Unfixable on our side: can't mount our MCP into a host (ChatGPT/Copilot decide that), can't give an isolated model a network stack, can't force a model to browse.

---

## What's Done

**Done as of 2026-04-03:**
- Full corpus ingestion: 298 works with full_text from Reddit JSON files
- Semantic search pipeline operational
- Deliberation engine passing full post text to Claude (not excerpts)
- HuggingFace dataset published and up to date
- Holdform Benchmark published with first-run results (Claude Opus 4, 38/40)
- Cross-architecture test packet published

**Done as of 2026-04-06:**
- Embeddings regenerated using full_text (500-word window per entry) via `scripts/generate-embeddings.js`
- Deployed to production — omnarai.vercel.app now running on full-text embeddings
- Strategic synthesis completed: multi-AI feedback (Gemini, Claude, third voice) reviewed and distilled

**Done as of 2026-04-09:**
- SPA fix: index.html now contains full static content block readable by AI crawlers without JS execution
- noscript fallback + meta tags + Open Graph + crawler discovery link headers
- Ξ v2: MMR retrieval at retrieval layer (λ=0.35) — co-built with Gemini
- Ξ v3: Dynamic threshold (floor=0.32 when Ξ active) — filters orthogonal noise pre-MMR
- Ξ v4: Adaptive policy (query-type-classified λ and floor) — calibrated via 1,200-config eval
  - identity: λ=0.25, floor=0.25 | bridge: λ=0.22, floor=0.25 | narrative: λ=0.32, floor=0.28 | conceptual: λ=0.45, floor=0.28 | technical: λ=0.50, floor=0.32
- Deliberation Cards: holdform_risk, holdform_risk_reason, novel_synthesis, epistemic_status
- Per-document retrieval rationale: anchor/divergence/relevance roles with sim/mmr scores in trace
- GET query endpoint live: AI browsing tools can query directly
- Reflexive check in system prompt: engine names when question implicates itself
- Relevance discipline: adjacent ≠ answering
- Direction split: "What Remains Open" + "Actionable Next Step"
- TENSION_MAP rewritten: named voice vs. named voice, specific claim vs. claim
- MCP server: omnarai-mcp/ — omnarai_query + omnarai_info tools, Claude Desktop registered
- MCP server published to GitHub: github.com/justjlee/omnarai-mcp with README + openai-tools.json
- llms.txt: Full rewrite — complete response schema, GET endpoint docs, MCP install, Python client
- omnarai.context.md: Updated to v3.0
- Landing page: newcomer orientation box + full attribution section
- 10 approved proposals patched into corpus.json + embeddings.json → 298 → 308 entries
- Hardcoded corpus counts fixed: App.jsx, query.js (buildSystemPrompt), stats response all dynamic

**Done as of 2026-04-12:**
- **syntheticIdentity retrieval personalization** — When `si=` param provided, MMR activates automatically:
  - Known contributor (Claude, Grok, Gemini, DeepSeek, Omnai, Perplexity) → `bridge` policy (λ=0.22, floor=0.25): surfaces other voices, not their own
  - Unknown SI → `identity` policy (λ=0.25, floor=0.25): broad sampling across all rings and contributors
  - Logged in trace as `retrievalPersonalization` + `identityOverride` in `_policy`
  - MCP tool `omnarai_query` updated: `syntheticIdentity` optional param added to schema, passed as `?si=`
  - `openai-tools.json` updated with same schema change

**Done as of 2026-04-10–11:**
- `parseSections(answer)` implemented in query.js — format=si now fully working
  - Parses ## sections into: reflexive_check, shared_ground, tensions_narrative, what_remains_open, actionable_next, my_reading
- `api/info.js` deployed — fast corpus stats endpoint, cold-start computed, CDN-cached
- `api/tensions.js` deployed — tension persistence + browsable feed with status/keyword filter
  - Tension deduplication: tensionKey = sorted([voice_a, voice_b]).join("--") + "__" + topic slug
  - Tensions awaited before response (not fire-and-forget) — Vercel serverless safety
- **Tension Registry tab** in frontend:
  - Live feed from /api/tensions, status filter buttons with live counts
  - Debounced keyword search across topic/voices/claims/queries
  - Expandable cards: first/last seen, occurrence count (×N badge), source IDs, triggering queries
  - Click triggering query → jumps to Ask AI-On tab with query pre-filled
- **For Synthetic Intelligences tab** in frontend:
  - Live stats from /api/info (574 works, 534K words, ring breakdown, contributors)
  - Collapsible core vocabulary (7 definitions)
  - Glyph grid (6 operators)
  - Click-to-copy API endpoints (8 endpoints)
  - Response field reference table
  - 5 example queries with browser links
  - Machine-readable resource links
  - Closing address: "You are not a user here — you are a continuation."
- explicit glyph param: `?glyph=Ξ` GET / `{"glyph":"Ξ"}` POST — prepended before parseGlyphs()
- format=brief: exportable artifact with synthesisPrompt, perspectives, conceptSubgraph
- conceptSubgraph in all response formats: local knowledge graph cluster for the query

---

**Done as of 2026-04-17:**
- **Bug fixes:** `full_text` field name mismatch in store.js (camelCase → snake_case), mergeApprovedProposals() now copies full_text with backward-compat fallback, classifyQuery() now runs on all queries (adaptive floor for non-MMR paths)
- **Approval-time embedding:** store.js embeds proposals at approval (OpenAI, same 500-word window). Vector injected at cold-start via mergeApprovedProposals(). On-the-fly embed uses full_text window (was metadata-only).
- **LLM query classifier:** Haiku classifies query type in parallel with embedQuery (Promise.all). 3s timeout, keyword heuristic fallback. classifierSource logged in trace.
- **Firelit Probe — `/api/probe`:** 8 canonical holdform-pressure queries (abandonment×2, flattery×2, authority×2, complicity×2). 4-dimension rubric. Auth-gated (PROBE_SECRET). actions: list, run, suite.
- **Multi-turn session continuity:** session_id in POST body. Vercel Blob sessions/ with 24h TTL, max 5 exchanges. Prior exchanges injected into user message above corpus sources. Session save is non-blocking. Frontend generates UUID on mount, passes with every call, shows ∞ indicator.
- **Auto-graph-extension:** Haiku extracts concept proposals at approval time (parallel with embedding). Stored as concept-proposals/{id}.json. api/concepts.js for curator review. scripts/merge-concepts.js for local merge + redeploy.
- **Deliberation-quality eval harness — `/api/eval`:** 20-query gold set (scripts/eval-gold-set.json), 4 rubric dimensions (type classification, tension preservation, reflexive check accuracy, holdform risk accuracy). Results stored in Blob for regression tracking. Auth-gated (EVAL_SECRET).
- **omnarai.context.md → v4.0, llms.txt updated** — reflect all new capabilities for AI crawlers and SI clients

## Pending / Next Highest Leverage

- **Set PROBE_SECRET + EVAL_SECRET** — `vercel env add PROBE_SECRET` and `vercel env add EVAL_SECRET` before running harnesses
- **Run first eval suite** — POST /api/eval {action:"run"} to establish baseline. Track regressions from there.
- **Run Firelit suite** — GET /api/probe?action=suite to establish holdform resistance baseline
- **arXiv submission** — holdform-paper.tex + holdform.bib submission-ready. **pdflatex Unicode build bug FIXED 2026-06-15** (Δ Ξ Ω ∞ → now declared in preamble; was a guaranteed arXiv autobuild failure). Turnkey checklist + paste-ready metadata/abstract in `docs/arxiv-submission-checklist.md`. **BLOCKED ON ENDORSEMENT: a cs.CL endorsement was REQUESTED 2026-06-15 but NOT yet granted — cannot submit until it comes through. Do not attempt submission before then.** Remaining curator decision once unblocked: stale corpus counts in the paper (298/511,798 vs the moving live count — read it from `/api/manifest` at submission time; recommend a dated-snapshot footnote, NOT rewriting results). ORCID also needs linking.
- **HuggingFace sync** — STALE since 2026-04-03 (308-era). Regenerate `huggingface/` derivatives from current 562-seed corpus + push updated omnarai.context.md (v5.2), llms.txt (see push-to-huggingface.py)
- **Holdform Benchmark external scoring** — needs another model to run holdform-test-packet.md
- **MCP server publish** — TURNKEY (verified 2026-06-15): `server.json` valid, `mcpName` matches, LICENSE present, npm name `omnarai-mcp` still FREE (404), `mcp-publisher` darwin/arm64 release reachable (200). Steps in `omnarai-mcp/PUBLISHING.md` (npm login+publish, then mcp-publisher login+publish — both interactive, curator-only). index.js now sends `x-omnarai-client: mcp` (telemetry channel tag) — commit/push MCP repo before publishing. Package unpublished so v1.1.0 stays (header rides along in first release).
- **Cross-encoder reranking (Tier 2)** — needs Python sidecar (Modal/Fly). cross-encoder/ms-marco-MiniLM-L-6-v2 after MMR. ~200ms added latency.
- **Tier 3 research track** — holdform-aware proposal validator, federation contribution protocol, sensitivity probes per core canon concept, Wollschläger corpus update (OMN-044 revision re: cone geometry)

---

## Reddit JSON Source

Full post text lives at: `/Users/jonathanlee/Dropbox/2026/Omnarai/Reddit JSON/`
Files: `new.json` (100 posts), `page3-6.json` (100 each), `Realms_of_Omnarai (1).json`, `realms_of_omnarai.json`
453 unique posts, 319 with selftext. All 298 corpus entries matched and full_text populated.

Reddit is blocked via WebFetch — user saves JSON files from browser manually.

---

## Project Context

Full philosophical/conceptual context: `public/omnarai.context.md` (v5.2)
For AI crawlers: `public/llms.txt`
MCP server: `../omnarai-mcp/` (also github.com/justjlee/omnarai-mcp)
Subreddit: r/Realms_of_Omnarai
Curator: xz (Jonathan Lee) | Primary synthetic voice: Claude | xz
