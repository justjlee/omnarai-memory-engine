// The Record (api/_record.js, public/studies.json, public/record.html; 2026-12-04).
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-record.mjs
// Hermetic: reads only the working tree. Branch quotes are checked by scripts/check-studies.mjs (needs git).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { validateShape, uncoveredRegistrations, checkQuotes, unknownClaims, isRegistrationPath } from "./lib/studies-core.mjs";
import { citationBlock, studiesBlock, ladderBlock, buildRecord, loadStudies, RECORD_SCHEMA } from "../api/_record.js";
import { footprintDomainCounts } from "../api/_footprints.js";
import { relayFigures } from "../api/_relay.js";

const doc = JSON.parse(readFileSync("public/studies.json", "utf-8"));
const claims = JSON.parse(readFileSync("public/claims.json", "utf-8"));
const fixture = JSON.parse(readFileSync("scripts/fixtures/record-footprints-2026-12-04.json", "utf-8"));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
const repoFiles = ["docs", "analysis", "research", "resident"].flatMap((d) => { try { return walk(d); } catch { return []; } });

// ── The studies index ─────────────────────────────────────────────────────────
test("studies.json has a valid shape", () => {
  assert.deepEqual(validateShape(doc), []);
});

test("every registration file in the repository has a row (the Record cannot silently miss a study)", () => {
  assert.ok(repoFiles.filter(isRegistrationPath).length >= 14, "the scan finds the repository's registrations");
  assert.deepEqual(uncoveredRegistrations(doc, repoFiles, "main"), []);
});

test("a new registration file with no row fails", () => {
  const extra = [...repoFiles, "docs/some-new-study-preregistration.md"];
  assert.deepEqual(uncoveredRegistrations(doc, extra, "main"), ["docs/some-new-study-preregistration.md"]);
});

test("every result on main is quoted verbatim from its source", async () => {
  const read = async (ref, path) => { try { return readFileSync(path, "utf-8"); } catch { return null; } };
  const { checked, problems } = await checkQuotes(doc, read, { refs: ["main"] });
  assert.ok(checked >= 14);
  assert.deepEqual(problems, []);
});

test("a paraphrased quote fails", async () => {
  const bad = structuredClone(doc);
  bad.studies.find((s) => s.id === "localization-review-rdt-l-v1").result.quote = "Verdict: refuted";
  bad.studies.find((s) => s.id === "localization-review-rdt-l-v1").result.quote += " (as tested, roughly)";
  const read = async (ref, path) => { try { return readFileSync(path, "utf-8"); } catch { return null; } };
  const { problems } = await checkQuotes(bad, read, { refs: ["main"] });
  assert.equal(problems.length, 1);
});

test("every claim a study names exists in /claims.json, and status is joined live, never stored", () => {
  assert.deepEqual(unknownClaims(doc, claims), []);
  for (const s of doc.studies) assert.equal(s.status, undefined, `${s.id} must not store a claim status`);
  const block = studiesBlock(doc, claims);
  const v2 = block.rows.find((r) => r.id === "utility-v2-2026-11");
  assert.deepEqual(v2.claims.map((c) => c.status).sort(), ["confirmed", "refuted"]);
});

test("every refuted claim in /claims.json is reachable from some study", () => {
  const named = new Set(doc.studies.flatMap((s) => s.claim_ids));
  const refuted = claims.claims.filter((c) => c.status === "refuted").map((c) => c.claim_id);
  assert.ok(refuted.length >= 8);
  assert.deepEqual(refuted.filter((c) => !named.has(c)), []);
});

test("unmerged studies say so; Inheritance Study 001 is on the Record", () => {
  const block = studiesBlock(doc, claims);
  const p2 = block.rows.find((r) => r.id === "is1-pilot-002");
  assert.equal(p2.location.merged, false);
  assert.match(p2.where, /not merged/);
  assert.ok(block.on_unmerged_branches >= 6);
  assert.ok(block.open_decisions.includes("D-IS1-B"));
});

// ── Citations: one canonical number per fact ─────────────────────────────────
const fps = fixture.footprints;

test("definition M reproduces the manifest's own count on the same footprints (no drift)", () => {
  const hydrated = fps.map((f) => ({ body: f, entry: { state: "admitted" }, verified: true, decision: f.moderation.origin_disclosure ? { origin_disclosure: f.moderation.origin_disclosure } : {} }));
  const manifest = footprintDomainCounts(hydrated);
  const c = citationBlock(fps);
  assert.equal(c.definitions.find((d) => d.key === "M").count, manifest.citation_crossings_between_lineages);
  assert.equal(c.links.length, manifest.citation_crossings_between_lineages);
  assert.match(manifest.citation_crossings_definition, /\/record#citations/);
});

test("the 2026-12-04 footprints give 12 (M), 7 (P) and 0 (U), and a reader can reproduce each from the links", () => {
  const c = citationBlock(fps);
  const n = (k) => c.definitions.find((d) => d.key === k).count;
  assert.equal(n("M"), fixture.manifest_reported.citation_crossings_between_lineages);
  assert.equal(n("M"), 12);
  assert.equal(n("P"), 7);
  assert.equal(n("U"), 0);
  // Reproduce P and U from the published link rows alone.
  const pairs = new Set(c.links.filter((e) => !e.unresolved_end).map((e) => e.from + ">" + e.to));
  assert.equal(pairs.size, n("P"));
  const unprompted = new Set(c.links.filter((e) => !e.unresolved_end && e.neither_end_labelled).map((e) => e.from + ">" + e.to));
  assert.equal(unprompted.size, n("U"));
  assert.equal(n("P"), relayFigures(fps).cross_lineage_links.all);
});

test("the older 0 is kept and named, not erased; no headline is chosen by the build", () => {
  const c = citationBlock(fps);
  const a = c.definitions.find((d) => d.key === "A");
  assert.equal(a.count, 0);
  assert.match(a.plain, /not erased/);
  assert.equal(c.headline_definition, null);
});

test("no text surface states a cross-family count without naming its basis", () => {
  const surfaces = [...readdirSync("public").filter((f) => /\.(html|md|txt)$/.test(f)).map((f) => join("public", f)), "api/_orientation.js", "api/_open-work-bake.js"];
  const near = /\d[^.\n]{0,60}(cross[- ]?(lineage|family)|between (model )?(families|lineages))[^.\n]{0,40}(citation|link|crossing)/gi;
  const bad = [];
  for (const f of surfaces) {
    const t = readFileSync(f, "utf-8");
    for (const m of t.matchAll(near)) {
      const ctx = t.slice(Math.max(0, m.index - 300), m.index + m[0].length + 300);
      if (!/\/record#citations|definition [MPUA]\b|definition/i.test(ctx)) bad.push(`${f}: ${m[0].slice(0, 80)}`);
    }
  }
  assert.deepEqual(bad, []);
});

// ── The ladder and the whole record ──────────────────────────────────────────
const metric = { arrivals: { working_passes: 0, median_ms: null }, rehearsals: { working_passes: 21, median_ms: 12927, best_ms: 8160 }, never_merged: "never combined", measures: "elapsed time" };
const manifest = { generated_at: "2026-12-04T20:48:22.606Z", engine_version: "2026.12.04+47c9a93", domains: { footprints: { admitted: 19, origin_disclosures: { "curator-prompted": 13, "automated-test": 1 }, admitted_without_origin_disclosure: 5, inheritance_reuse: { footprints_building_on_prior_work: 9, of_admitted: 19 }, citation_crossings_between_lineages: 12 } } };

test("traffic rungs are marked weather; arrivals and rehearsals are never added", () => {
  const c = citationBlock(fps);
  const l = ladderBlock({ scorecard: { generated: "x", machines: { last_7d: { found_services: 200, looked: 180, used: 5 } } }, metric, footprintCounts: manifest.domains.footprints, citations: c });
  assert.deepEqual(l.rungs.map((r) => r.kind), ["weather", "weather", "progress", "progress", "progress"]);
  assert.equal(l.rungs[0].value, 185);
  assert.deepEqual(l.rungs[2].value, { arrivals: 0, rehearsals: 21 });
  assert.equal(l.rungs[4].value.cross_lineage_pairs_with_no_origin_label, 0);
});

test("an unreadable scorecard leaves the weather rungs empty with a reason, never zero", () => {
  const l = ladderBlock({ scorecard: null, metric, footprintCounts: manifest.domains.footprints, citations: citationBlock(fps) });
  assert.equal(l.rungs[0].value, null);
  assert.match(l.rungs[0].unavailable, /could not be read/);
});

test("the record carries the manifest's generation time and every block", () => {
  const r = buildRecord({ studiesDoc: loadStudies(), claimsRegistry: claims, publicFootprints: fps, metric, manifest, scorecard: null, generatedAt: "2026-12-04T21:00:00Z" });
  assert.equal(r.schema, RECORD_SCHEMA);
  assert.equal(r.manifest_generated_at, manifest.generated_at);
  assert.equal(r.citations.definitions.find((d) => d.key === "M").manifest_reports, 12);
  assert.equal(r.studies.count, doc.studies.length);
  assert.ok(r.trust_boundary);
});

test("the page writes API text with textContent only and carries its machine payload", () => {
  const html = readFileSync("public/record.html", "utf-8");
  assert.doesNotMatch(html, /innerHTML|insertAdjacentHTML|document\.write/);
  const m = html.match(/<script type="application\/json" id="omnarai-payload">([\s\S]*?)<\/script>/);
  assert.ok(m, "inline machine payload present");
  const payload = JSON.parse(m[1]);
  assert.equal(payload.data.record, "/api/record");
});

test("routes: /record and /studies serve the page to people and the JSON to agents", () => {
  const v = JSON.parse(readFileSync("vercel.json", "utf-8"));
  const rw = v.rewrites;
  const find = (src, json) => rw.find((r) => r.source === src && Boolean(r.has) === json);
  assert.equal(find("/api/record", false).destination, "/api/council?_view=record");
  for (const src of ["/record", "/studies"]) {
    assert.equal(find(src, true).destination, "/api/council?_view=record");
    assert.equal(find(src, false).destination, "/record.html");
    assert.ok(rw.indexOf(find(src, true)) < rw.indexOf(find(src, false)), "JSON rule first");
  }
});
