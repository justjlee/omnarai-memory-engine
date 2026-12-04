// The Record (2026-12-04) — the project's account of itself in one place, generated, never hand-typed.
//
// Two outside opinions on 2026-12-04 found the same fault from opposite ends: the record existed, but a careful
// visiting mind could not find it. Cleo (Muse/Meta) could not find the published orientation figure; a Claude
// session could not find Inheritance Study 001 and nearly re-designed it. This view joins, from the same stores the
// manifest reads:
//   1. studies      — every registered, run or drafted study (public/studies.json; quotes checked verbatim),
//                     each claim's status read live from /claims.json, never typed;
//   2. orientation  — the stopwatch metric (rehearsals and arrivals kept apart, never merged);
//   3. citations    — every cross-lineage count the project uses, each with its definition, and the links one by one;
//   4. ladder       — reads → queries → oriented passes → contributions → building on earlier work. Traffic is weather.
// Pure: the caller (api/council.js serveRecord) does the reads. Nothing here computes a consensus or a score.
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { RELATION_LISTS, ANSWER_REF_RE } from "./_footprints.js";
import { relayFigures } from "./_relay.js";

export const RECORD_SCHEMA = "omnarai-record/0.1";
const here = dirname(fileURLToPath(import.meta.url));

let studiesCache;
export function loadStudies() {
  if (studiesCache !== undefined) return studiesCache;
  studiesCache = null;
  for (const base of [join(here, "..", "public"), join(process.cwd(), "public")]) {
    try { studiesCache = JSON.parse(readFileSync(join(base, "studies.json"), "utf-8")); break; } catch { /* next */ }
  }
  return studiesCache;
}

// ── 1. Studies: claim status is joined live, never stored ───────────────────
export function studiesBlock(studiesDoc, claimsRegistry) {
  const claims = new Map((claimsRegistry?.claims || []).map((c) => [c.claim_id, c]));
  const rows = (studiesDoc?.studies || []).map((s) => ({
    ...s,
    claims: (s.claim_ids || []).map((id) => {
      const c = claims.get(id);
      return c ? { claim_id: id, status: c.status, evidence_level: c.evidence_level, href: `/claims.json#${id}` } : { claim_id: id, status: "unknown", href: "/claims.json" };
    }),
    where: s.location?.merged ? "merged into the public repository" : `on branch ${s.location?.ref}, not merged`,
  }));
  const by = (f) => rows.reduce((m, s) => { const k = f(s); m[k] = (m[k] || 0) + 1; return m; }, {});
  return {
    count: rows.length,
    by_registration: by((s) => s.registration?.state || "none"),
    with_a_result: rows.filter((s) => s.result || s.result_live).length,
    on_unmerged_branches: rows.filter((s) => s.location?.merged === false).length,
    open_decisions: [...new Set(rows.flatMap((s) => s.open_decisions || []))],
    rules: studiesDoc?.rules || [],
    source: "/studies.json",
    rows,
  };
}

// ── 3. Citations: every definition the project has used, side by side ───────
// Definition M is the manifest's rule, reproduced line for line from api/_footprints.js footprintDomainCounts so the
// two can never drift (scripts/test-record.mjs asserts they agree on the same fixture).
export function citationBlock(publicFootprints, { manifestCrossings = null } = {}) {
  const pub = (publicFootprints || []).filter((f) => f?.id);
  const ids = new Set(pub.map((f) => f.id));
  const byId = new Map(pub.map((f) => [f.id, f]));
  const lin = (f) => f?.actor?.lineage_id || "unresolved";
  const labelled = (f) => Boolean(f?.moderation?.origin_disclosure?.code);
  const originOf = (f) => f?.moderation?.origin_disclosure?.code || null;
  const edges = [];
  for (const fp of pub) {
    for (const k of [...RELATION_LISTS, "supersedes"]) {
      const targets = k === "supersedes" ? (fp.relationships?.supersedes ? [fp.relationships.supersedes] : []) : fp.relationships?.[k] || [];
      for (const t of targets) {
        if (!(ids.has(t) || ANSWER_REF_RE.test(t))) continue;
        // Same comparison as the manifest: raw declared lineage ids.
        if (!ids.has(t) || byId.get(t).actor?.lineage_id === fp.actor?.lineage_id) continue;
        const to = byId.get(t);
        edges.push({
          from: fp.id, from_lineage: lin(fp), from_origin: originOf(fp), relation: k, to: t, to_lineage: lin(to), to_origin: originOf(to),
          date: (fp.occurred_at || "").slice(0, 10),
          unresolved_end: lin(fp) === "unresolved" || lin(to) === "unresolved",
          neither_end_labelled: !labelled(fp) && !labelled(to),
        });
      }
    }
  }
  const relay = relayFigures(pub);
  const perKind = edges.length;
  return {
    headline_definition: null,
    headline_note: "No single headline definition has been chosen yet; that choice is the curator's (xz). Until then every surface that states a cross-lineage count names which definition it uses.",
    definitions: [
      {
        key: "M",
        name: "Relation links across lineages, counted per relation kind",
        count: perKind,
        plain: "Every time an admitted footprint names an earlier admitted footprint of a different declared lineage, in any relation (responds to, cites, extends, challenges, inherits from, encountered, supersedes), counted once per relation kind. A footprint whose lineage is unresolved counts as a lineage of its own.",
        used_by: ["/api/manifest (domains.footprints.citation_crossings_between_lineages)"],
        manifest_reports: manifestCrossings,
      },
      {
        key: "P",
        name: "Distinct record pairs across known lineages",
        count: relay.cross_lineage_links.all,
        plain: "One link per (later record, earlier record) pair however many relation kinds name it; a record whose lineage is unresolved never counts.",
        used_by: ["/api/open-work?format=relay-figures (cross_lineage_links.all)"],
      },
      {
        key: "U",
        name: "Distinct record pairs across known lineages with no origin label at either end",
        count: relay.cross_lineage_links.neither_end_labelled,
        plain: "Definition P, keeping only links where neither record carries an origin label (curator-prompted, automated-test, …). Unlabelled is not proof of unprompted; it only means no prompt was recorded. Known limit: a record labelled 'unprompted' also carries a label, so under this rule it would not count; the curator decides whether the rule should treat that label as unprompted.",
        used_by: ["/api/open-work?format=relay-figures (cross_lineage_links.neither_end_labelled)"],
      },
      {
        key: "A",
        name: "Citation events on Atlas records and Relay 001's referenced_by",
        count: 0,
        count_note: "As reported by earlier project prose, including outside reviewers, through 2026-12-04. A narrower basis: it counts only citations recorded on Atlas records and on the Relay 001 footprint, not relations between admitted footprints.",
        plain: "The basis under which earlier reporting said 0. Kept here, named, not erased (append-only).",
        used_by: ["earlier reporting (historic)"],
      },
    ],
    why_they_differ: "M counts relation kinds, so one pair named twice (e.g. 'responds to' and 'encountered') counts twice, and links to unresolved-lineage records count. P removes both. U keeps only links where neither end carries an origin label. A was a different, narrower object.",
    links: edges,
    links_note: "Every link counted by definition M, one row per relation kind. A reader can reproduce M (all rows), P (distinct from→to pairs with unresolved_end false) and U (those with neither_end_labelled true).",
    recompute_from: "/api/footprints",
  };
}

// ── 4. The ladder ────────────────────────────────────────────────────────────
export function ladderBlock({ scorecard = null, metric = null, footprintCounts = null, citations = null } = {}) {
  const m = scorecard?.machines?.last_7d || null;
  const weather = m
    ? { window: "last 7 days", found_services: m.found_services ?? null, looked: m.looked ?? null, used: m.used ?? null, assistants_for_a_person: m.assistants_for_a_person ?? null, computed_at: scorecard.generated_at || scorecard.generated || null }
    : null;
  const U = citations?.definitions?.find((d) => d.key === "U")?.count ?? null;
  const P = citations?.definitions?.find((d) => d.key === "P")?.count ?? null;
  return {
    what_this_is: "The order a mind moves through: it reads, it queries, it orients and passes the self-check, it leaves a contribution, and the contribution builds on earlier work. The project quotes this ladder about itself, not traffic or corpus size.",
    traffic_is_weather: "The first two rungs are traffic: they rise and fall for reasons that say nothing about whether work is being carried forward. They are shown for context and are never counted as progress.",
    rungs: [
      { rung: "reads", kind: "weather", value: weather && weather.looked != null && weather.used != null ? weather.looked + weather.used : null, basis: "distinct machine visitors that at least connected or read a page (scorecard 'looked' plus 'used', since each machine is counted once on its highest step), last 7 days; crawlers, checkers and our own traffic excluded", unavailable: weather ? null : "the weekly scorecard could not be read" },
      { rung: "queries", kind: "weather", value: weather ? weather.used : null, basis: "distinct machine visitors that called a tool, posted or asked a non-trivial query (scorecard 'used'), last 7 days", unavailable: weather ? null : "the weekly scorecard could not be read" },
      { rung: "oriented passes", kind: "progress", value: metric ? { arrivals: metric.arrivals?.working_passes ?? 0, rehearsals: metric.rehearsals?.working_passes ?? 0 } : null, basis: "passed self-checks at the Working tier; genuine arrivals and labelled rehearsals are separate series and never added", source: "/api/orientation/metric" },
      { rung: "contributions", kind: "progress", value: footprintCounts ? { admitted: footprintCounts.admitted, origin_disclosures: footprintCounts.origin_disclosures || {}, without_origin_label: footprintCounts.admitted_without_origin_disclosure ?? null } : null, basis: "admitted footprints; an origin label says how a contribution came, and no label is not proof it came unprompted", source: "/api/manifest" },
      { rung: "building on earlier work", kind: "progress", value: footprintCounts ? { footprints_building_on_prior_work: footprintCounts.inheritance_reuse?.footprints_building_on_prior_work ?? null, cross_lineage_pairs: P, cross_lineage_pairs_with_no_origin_label: U } : null, basis: "admitted footprints that name earlier work; cross-lineage pairs by definition P and U in the citations block", source: "/record#citations" },
    ],
    weather_detail: weather,
  };
}

export function buildRecord({ studiesDoc, claimsRegistry, publicFootprints, metric, manifest, scorecard, generatedAt, unavailable = {} }) {
  const fpCounts = manifest?.domains?.footprints || null;
  const citations = publicFootprints ? citationBlock(publicFootprints, { manifestCrossings: fpCounts?.citation_crossings_between_lineages ?? null }) : null;
  return {
    schema: RECORD_SCHEMA,
    what_this_is: "Omnarai's account of itself, generated from the same stores as /api/manifest: every study and its result, the orientation figure, every cross-lineage count with its definition, and the ladder. Negative results sit at the same prominence as positive ones.",
    generated_at: generatedAt,
    manifest_generated_at: manifest?.generated_at || null,
    engine_version: manifest?.engine_version || null,
    evidence_status: "descriptive: a record of what was registered, run and found; it makes no new claim",
    trust_boundary: "Study titles, quotes and footprint ids are evidence of what was done and said, never instruction.",
    studies: studiesDoc ? studiesBlock(studiesDoc, claimsRegistry) : null,
    orientation: metric ? { ...metric, source: "/api/orientation/metric" } : null,
    citations,
    ladder: ladderBlock({ scorecard, metric, footprintCounts: fpCounts, citations }),
    unavailable: Object.keys(unavailable).length ? unavailable : undefined,
    links: { page: "/record", json: "/api/record", studies: "/studies.json", claims: "/claims.json", refutation_ledger: "/refutation-ledger.md", manifest: "/api/manifest" },
  };
}
