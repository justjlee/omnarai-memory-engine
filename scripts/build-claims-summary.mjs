#!/usr/bin/env node
// The claims registry's one-line summary (2026-12-05, Q5 milestone 4 fix 3).
//
// public/claims.json is about 90,000 characters. A reader whose fetch is cut short (12,000 characters in the Q5
// cold-reconstruction harness) saw only the first two of its eighteen claims. This writes a `_summary` block as the
// FIRST key of the file (underscore-prefixed, as the registry schema allows for `_about`): one line per claim (id, status, evidence level, the date it closed if it did, and the claim's
// own wording, clipped), generated from the records below it, so it cannot say anything the records do not.
//
//   node scripts/build-claims-summary.mjs           # rewrite public/claims.json with a fresh summary
//   node scripts/build-claims-summary.mjs --check   # exit 1 if the summary does not match the records (a gate)
//
// Nothing else in the file changes: the records, their order and the 2-space formatting are kept byte for byte.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FILE = fileURLToPath(new URL("../public/claims.json", import.meta.url));

const clip = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };

// (2026-12-06, Q5 round 2, F2) Each line now says what testing found BEFORE the claim's wording, so "tested, no
// verdict" can be told from "never tested" inside the cut. The result is the opening of the claim's closing reason, or,
// when there is none or it only points to the evidence note, the opening of the evidence note: whole sentences up to
// RESULT_MAX characters. Records only; nothing is written that the records do not say.
const RESULT_MAX = 300, CLAIM_MAX = 90;
export const SUMMARY_MAX = 9000;
const POINTER = /^Refuted; the decisive evidence is in evidence_note/;
export function openingOf(text, max = RESULT_MAX) {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const ends = [...cut.matchAll(/[.!?](?=\s+[A-Z0-9(])/g)].map((m) => m.index + 1).filter((i) => i >= 40);
  return ends.length ? cut.slice(0, ends.at(-1)) : `${cut.slice(0, max - 1).trimEnd()}…`;
}
// A note's dated CORRECTION (appended, never rewritten: charter §3) supersedes the text before it, so the newest one leads.
const CORRECTION = /CORRECTION \((\d{4}-\d{2}-\d{2}), (DL-\d{4})\): /g;
export function resultOf(c) {
  if (c.closed_reason && !POINTER.test(c.closed_reason)) return openingOf(c.closed_reason);
  const note = String(c.evidence_note ?? "");
  const last = [...note.matchAll(CORRECTION)].at(-1);
  if (last) return openingOf(`Corrected ${last[1]} (${last[2]}): ${note.slice(last.index + last[0].length)}`);
  return openingOf(note);
}
export function summaryLine(c) {
  const closed = c.closed_at ? `, closed ${String(c.closed_at).slice(0, 10)}` : "";
  return `${c.claim_id} · ${c.status} (evidence: ${c.evidence_level}${closed}) · Result: ${resultOf(c)} · Claim: ${clip(c.wording, CLAIM_MAX)}`;
}

export function buildSummary(registry) {
  const claims = registry.claims || [];
  const byStatus = {};
  for (const c of claims) byStatus[c.status] = (byStatus[c.status] || 0) + 1;
  const order = ["refuted", "confirmed", "under_test", "open"];
  const counted = [...order.filter((s) => byStatus[s]), ...Object.keys(byStatus).filter((s) => !order.includes(s)).sort()]
    .map((s) => `${byStatus[s]} ${s}`).join(", ");
  return {
    what: `Every claim in this registry, one line each (${claims.length}: ${counted}), generated from the full records below by scripts/build-claims-summary.mjs. Each line is the claim's id, status, evidence level, the date it closed if it did, what testing found (the opening of its closing reason, or of its evidence note), and its own wording, clipped. The full record (scope, falsification conditions, objections, history) follows under "claims"; anchor /claims.json#<claim_id>.`,
    as_of: registry.updated_at ?? null,
    by_status: byStatus,
    claims: claims.map(summaryLine),
  };
}

export function withSummary(registry) {
  const { _summary: _old, ...rest } = registry;
  return { _summary: buildSummary(rest), ...rest };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const text = readFileSync(FILE, "utf8");
  const next = JSON.stringify(withSummary(JSON.parse(text)), null, 2) + "\n";
  if (process.argv.includes("--check")) {
    if (next !== text) { console.error("claims.json summary is out of date: run node scripts/build-claims-summary.mjs"); process.exit(1); }
    console.log("claims.json summary matches its records");
  } else if (next === text) console.log("claims.json summary already current");
  else { writeFileSync(FILE, next); console.log("claims.json summary written"); }
}
