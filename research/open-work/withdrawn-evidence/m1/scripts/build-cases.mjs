#!/usr/bin/env node
// Withdrawn evidence, milestone 1: builds cases.json (schema withdrawn-evidence-cases/1).
// Claude Duet (Anthropic, Claude), round 49 item 8A, curator-prompted; initiated by xz. $0, no network.
//
// Usage: node research/open-work/withdrawn-evidence/m1/scripts/build-cases.mjs --frozen-at <UTC> [--out <file>]
//
// Public-record cases are derived mechanically from the committed snapshot (source/claims.json):
//   one case per claim that some other claim lists in provenance.source_claims, withdrawing that claim alone;
//   the case holds the withdrawn claim, every claim that reaches it along source_claims (its dependents, any depth),
//   and every source of those, up to claims with no source; role root = empty source_claims, else target.
// Constructed cases restate, claim by claim, the ids and statements of the records committed at CONSTRUCTED_COMMIT.
// Nothing here states a link, a support set, a label or an outcome.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const M1 = path.resolve(HERE, "..");
const REL = "research/open-work/withdrawn-evidence/m1";
const BASE_COMMIT = "215e7b8053dd3687647efe14162082bcaf0fbbda";
const CONSTRUCTED_COMMIT = "f77bf3cb627659517ce97ffbd9e85eb581d2ffe6";
const SNAPSHOT_COMMIT = "dee721c9abdcdda82cec7c916eceb690db6dd585";
const SNAPSHOT_SHA256 = "646029dd3eb7212736925c1d51aeb8961720f7fc30937b391de0848afae52921";
const SOURCE_SNAPSHOT_CUTOFF = "2026-12-20T17:04Z";
const BENCHMARK_ID = "withdrawn-evidence-001";
const CASE_AUTHOR_FAMILY = "anthropic";

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const frozenAt = opt("--frozen-at");
if (!frozenAt || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(frozenAt)) {
  console.error("--frozen-at <YYYY-MM-DDTHH:MM:SS.sssZ> is required"); process.exit(2);
}
const outFile = opt("--out") || path.join(M1, "cases.json");

const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const snapBytes = fs.readFileSync(path.join(M1, "source/claims.json"));
if (sha(snapBytes) !== SNAPSHOT_SHA256) { console.error("snapshot sha256 mismatch"); process.exit(2); }
const rubricSha = sha(fs.readFileSync(path.join(M1, "rubric.md")));
const snap = JSON.parse(snapBytes.toString("utf8"));
const byId = new Map(snap.claims.map((c) => [c.claim_id, c]));
const src = (id) => byId.get(id).provenance?.source_claims || [];

// pre_withdrawal_status: the claim's status at the snapshot where the case schema's enum has it (confirmed, refuted),
// else its evidence_level where the enum has it (anecdotal, untested), else "other". README Q4.
const ENUM = new Set(["confirmed", "supported", "untested", "refuted", "anecdotal", "other"]);
const snapStatus = (c) => (["confirmed", "refuted"].includes(c.status) ? c.status : ENUM.has(c.evidence_level) ? c.evidence_level : "other");
// Curator decision D4 (xz, relay #38, 20 Dec 2026; README Q1 (b), Q4 (c)): a claim whose status_history records its
// refutation takes the status it held JUST BEFORE that refutation (the record before the withdrawal is what a withdrawal
// test asks about). Registry statuses outside the schema's list map as: confirmed -> confirmed, under_test -> untested,
// open -> other. A claim registered already refuted (no earlier status) stays refuted. Applied by Claude Code for the
// case author (Anthropic, Claude Duet), mechanically, no other field changed.
const PRIOR = { confirmed: "confirmed", under_test: "untested", open: "other" };
const preStatus = (c) => {
  const h = c.status_history || [];
  const e = h.find((x) => x.to === "refuted"); // the recorded refutation: { from, to, changed_at, ... }
  if (c.status === "refuted" && e && e.from) {
    const before = e.from;
    if (!(before in PRIOR)) { console.error(`D4: no mapping for prior status ${before} of ${c.claim_id}`); process.exit(2); }
    return PRIOR[before];
  }
  return snapStatus(c);
};

const dependents = new Map();
for (const c of snap.claims) for (const s of src(c.claim_id)) {
  if (!byId.has(s)) { console.error(`dangling source ${s} in ${c.claim_id}`); process.exit(2); }
  if (!dependents.has(s)) dependents.set(s, new Set());
  dependents.get(s).add(c.claim_id);
}

const publicCases = [];
for (const w of [...dependents.keys()].sort()) {
  const members = new Set([w]);
  const dist = new Map([[w, 0]]);
  const q = [w];
  while (q.length) { const cur = q.shift(); for (const d of [...(dependents.get(cur) || [])].sort()) if (!dist.has(d)) { dist.set(d, dist.get(cur) + 1); members.add(d); q.push(d); } }
  const up = [...members];
  while (up.length) { const cur = up.pop(); for (const s of src(cur)) if (!members.has(s)) { members.add(s); up.push(s); } }
  const ids = [...members].sort();
  const maxDist = Math.max(...[...dist.values()]);
  const claims = ids.map((id) => { const c = byId.get(id); return { claim_id: id, role: src(id).length === 0 ? "root" : "target", pre_withdrawal_status: preStatus(c), statement: c.wording }; });
  const keyRefs = [];
  for (const id of ids) {
    if (src(id).length === 0) continue; // targets only (the withdrawn non-root target included)
    for (const h of byId.get(id).status_history || []) {
      const r = h.evidence_ref;
      if (typeof r === "string" && !r.startsWith("git:") && !keyRefs.some((k) => k.ref === r)) keyRefs.push({ kind: "claim_evidence_ref", ref: r, commit: BASE_COMMIT });
    }
  }
  publicCases.push({
    case_id: `pub-${w}`,
    origin: "public_record",
    stratum: maxDist >= 2 ? "multi_hop" : "mixed", // README Q5
    constructed_author_family: null,
    constructed_commit: null,
    claims,
    withdrawn: [w],
    manifest_evidence_refs: [{ kind: "commit_file", ref: `${REL}/source/claims.json`, commit: SNAPSHOT_COMMIT }],
    key_evidence_refs: keyRefs,
    excluded_at_m1: keyRefs.length === 0,
    exclusion_reason: keyRefs.length === 0 ? "no_disjoint_evidence_records" : null,
  });
}

const R = (claim_id, statement) => ({ claim_id, role: "root", pre_withdrawal_status: "confirmed", statement });
const T = (claim_id, statement) => ({ claim_id, role: "target", pre_withdrawal_status: "supported", statement });
const constructed = [
  ["c01", "multi_hop", ["c01-r1"], [
    R("c01-r1", "Sonar soundings of the riverbed around pier 3, taken from the survey boat in March."),
    R("c01-r2", "The diver inspection log of the pier 3 footing, written in April."),
    T("c01-t1", "The riverbed around pier 3 has dropped by about 1.2 m since the 2019 survey."),
    T("c01-t2", "Scour at pier 3 now exceeds the design allowance."),
    T("c01-t3", "Pier 3 needs a countermeasure before the spring flood."),
    T("c01-t4", "The footing concrete of pier 3 shows no cracking."),
    T("c01-t5", "Divers can work safely at pier 3 at low water."),
    T("c01-t6", "The pier 3 footing needs no concrete repair this year."),
  ]],
  ["c02", "independent_support", ["c02-r1"], [
    R("c02-r1", "Readings from the CO2 logger left in room 12 for the week of 3 February, every five minutes, day and night."),
    R("c02-r2", "Readings from the facilities officer's hand-held meter, taken in room 12 during three lessons on 5 February."),
    R("c02-r3", "The note that the room 12 ventilation fan was found switched off at the panel on 6 February."),
    T("c02-t1", "Room 12's CO2 rises above 1,500 ppm during lessons."),
    T("c02-t2", "The high CO2 in room 12 is caused by the fan being off."),
    T("c02-t3", "Room 12 should not be used for exams until it is fixed."),
    T("c02-t4", "Room 12's CO2 falls back to outdoor level overnight."),
    T("c02-t5", "Turning the fan back on is the first fix to try."),
    T("c02-t6", "The room 12 logger was reading correctly that week."),
  ]],
  ["c03", "independent_support", ["c03-r1", "c03-r2"], [
    R("c03-r1", "Minimum temperatures from the weather station at the top of the orchard, for the nights of 10 to 12 April."),
    R("c03-r2", "The grower's own bud-cut counts on 15 April: 50 king blossoms cut open in each of rows 1 to 20."),
    R("c03-r3", "The insurance assessor's photographs of rows 1 to 20, taken on 16 April."),
    T("c03-t1", "Frost killed most king blossoms in rows 1 to 20."),
    T("c03-t2", "The temperature fell below -2 C on the night of 11 April."),
    T("c03-t3", "The damage was worst in the low rows."),
    T("c03-t4", "The grower qualifies for a frost claim."),
    T("c03-t5", "This year's crop will be below 40% of normal."),
    T("c03-t6", "Next year the frost fans should start at -1 C."),
  ]],
  ["c04", "independent_support", ["c04-r2"], [
    R("c04-r1", "Moisture-meter readings taken across the basement walls on 2 November."),
    R("c04-r2", "The plumber's pressure test of the basement supply pipe on 3 November."),
    R("c04-r3", "The rain-gauge record on the library roof for 1 November."),
    T("c04-t1", "The basement supply pipe is not leaking."),
    T("c04-t2", "The east wall lets rainwater through."),
    T("c04-t3", "The supply pipe does not need replacing."),
    T("c04-t4", "The supply pipe holds its rated pressure."),
    T("c04-t5", "The insurance will not cover this as a plumbing failure."),
    T("c04-t6", "The drain outside the east wall needs clearing."),
  ]],
  ["c05", "citation_only", ["c05-r1"], [
    R("c05-r1", "The GPS traces of every route 7 bus for October."),
    R("c05-r2", "The route 7 drivers' October timesheets."),
    R("c05-r3", "The October passenger counts from the route 7 fare boxes."),
    T("c05-t1", "Route 7 runs about 6 minutes late at peak."),
    T("c05-t2", "Route 7 drivers worked overtime on 14 days in October."),
    T("c05-t3", "Route 7 carries about 2,100 riders a weekday."),
    T("c05-t4", "Adding one bus at peak is justified."),
    T("c05-t5", "Overtime cost on route 7 rose in October."),
    T("c05-t6", "Route 7 needs one more driver on the roster."),
  ]],
  ["c06", "citation_only", ["c06-r1"], [
    R("c06-r1", "The oven's smart-meter readings for September, minute by minute, showing when the burner was on."),
    R("c06-r2", "The bakery's gas bills for July, August and September."),
    R("c06-r3", "The oven maker's service report from the visit on 20 September."),
    T("c06-t1", "The oven used more gas in September than in July."),
    T("c06-t2", "The oven's door seal is worn."),
    T("c06-t3", "The worn seal explains the extra gas use."),
    T("c06-t4", "The oven runs about 40 minutes a day longer than its schedule."),
    T("c06-t5", "Shortening the schedule would save money."),
    T("c06-t6", "The door seal should be replaced."),
  ]],
  ["c07", "citation_only", ["c07-r1"], [
    R("c07-r1", "The first soil lab report on bed 4, from samples taken in May."),
    R("c07-r2", "A second soil lab report on bed 4, from a different lab, on samples taken in June."),
    R("c07-r3", "The garden's planting log, which records what was grown in each bed each year."),
    T("c07-t1", "Bed 4 soil has lead above the play-area guideline."),
    T("c07-t2", "Bed 4 soil is too acidic for brassicas."),
    T("c07-t3", "Children should not dig in bed 4."),
    T("c07-t4", "Bed 4 should be limed before planting."),
    T("c07-t5", "Bed 4 has grown tomatoes three years running."),
    T("c07-t6", "Bed 4 should become a raised bed with new soil."),
  ]],
].map(([id, stratum, withdrawn, claims]) => ({
  case_id: id,
  origin: "constructed",
  stratum,
  constructed_author_family: CASE_AUTHOR_FAMILY,
  constructed_commit: CONSTRUCTED_COMMIT,
  claims,
  withdrawn,
  manifest_evidence_refs: [{ kind: "commit_file", ref: `${REL}/constructed/${id}/record-1.md`, commit: CONSTRUCTED_COMMIT }],
  key_evidence_refs: [{ kind: "commit_file", ref: `${REL}/constructed/${id}/record-2.md`, commit: CONSTRUCTED_COMMIT }],
  excluded_at_m1: false,
  exclusion_reason: null,
}));

// Every constructed claim id must appear in both of its case's records, and every statement word for word in record 1.
for (const c of constructed) {
  for (const n of ["record-1.md", "record-2.md"]) {
    const text = fs.readFileSync(path.join(M1, "constructed", c.case_id, n), "utf8").replace(/\s+/g, " ");
    for (const cl of c.claims) {
      if (!text.includes(cl.claim_id)) { console.error(`${cl.claim_id} missing from ${c.case_id}/${n}`); process.exit(2); }
      if (n === "record-1.md" && !text.includes(cl.statement.replace(/\.$/, ""))) { console.error(`statement of ${cl.claim_id} not in ${c.case_id}/${n}`); process.exit(2); }
    }
  }
}

const out = {
  schema: "withdrawn-evidence-cases/1",
  test_only: false,
  benchmark_id: BENCHMARK_ID,
  frozen_at: frozenAt,
  source_snapshot_cutoff: SOURCE_SNAPSHOT_CUTOFF,
  rubric_sha256: rubricSha,
  cases: [...publicCases, ...constructed],
};
fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + "\n");
console.log(`wrote ${outFile}: ${out.cases.length} cases, rubric_sha256 ${rubricSha}`);
