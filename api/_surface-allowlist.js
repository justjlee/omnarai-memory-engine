// Counted figures that are CORRECT but legitimately differ from the live store.
// Read by api/_surface-audit.js (the public /api/sync tracker AND the deploy gates).
//
// Every entry needs a reason a stranger could verify — and because the tracker publishes this list, the
// exceptions are PUBLIC. An entry is a statement about HISTORY or a frozen release, never a way to silence a
// stale live number (fix those at the source: <!--live:KEY--> markers, data-live tokens, sync-doc-counts.py,
// omnarai-home/sync-counts.mjs). `surface` is a substring of the surface label ("/refutation-ledger",
// "hf:/realms-of-omnarai", "front:/").
export const ALLOWLIST = [
  { surface: "/refutation-ledger", key: "records", number: 124,
    reason: "Denominator of the refuted 'divergence is prevalent' test (5 of 124 certify, median DRI 0.987, run 2026-08 on the Atlas as it then stood). A result of record — deliberately NOT recomputed as the Atlas grows." },
  { surface: "/claims.json", key: "records", number: 124,
    reason: "Same refuted-premise denominator, in the evidence_note of the refuted claim cross-model-divergence-is-prevalent ('Of 124 recorded splits, only 5 (4%) certify', the 2026-07 certification campaign). The registry is append-only and a closed claim's evidence is not recomputed. Checked since 2026-12-01, when /claims.json joined the engine sitemap." },
  { surface: "hf:/realms-of-omnarai", key: "records", number: 124,
    reason: "Same refuted-premise denominator (5 of 124), quoted in the card's claims table, plus the dated 2026-07-20 sync note (Atlas v1.1.0 = 124 records)." },
  { surface: "hf:/omnarai-divergence-atlas", key: "records", number: 124,
    reason: "The card states that the figures in its refutation section come from the 124-record test and are 'not recomputed for the records added since'." },
  { surface: "hf:/omnarai-divergence-atlas", key: "records", number: 137,
    reason: "Field-coverage count inside the immutable v1.3.0 release (`holdform_risk` present on 137 of that release's 206 records; unchanged since v1.2.0)." },
  { surface: "hf:/realms-of-omnarai", key: "works", number: 484,
    reason: "Dated history in the card's sync log: the text mirror held 484 works after the 2026-10-05 sync (the 2026-11-29 note says 524, from 484)." },
  { surface: "hf:/realms-of-omnarai", key: "works", number: 436,
    reason: "Dated history in the card's sync log ('2026-07-20 sync brought the text mirror to 436 works')." },
  // /history and /history.md (2026-12-05) serve governance/decision-log.md, an append-only dated log. Each figure below is
  // quoted inside one dated entry and is never recomputed (rule 1 of the log: an entry is never edited).
  { surface: "/history", key: "answers", number: 160,
    reason: "DL-0017 (2026-10-21): the B12 genuine-set pool of 160 answers, as frozen that day. An append-only log entry." },
  { surface: "/history", key: "records", number: 181,
    reason: "DL-0027 (2026-10-27): the Arm B briefing was checked against the 181 records the Atlas then held. An append-only log entry." },
  { surface: "/history", key: "records", number: 187,
    reason: "DL-0034 (2026-11-03): the Atlas figures regenerated that day (187 recorded splits). An append-only log entry." },
  { surface: "/history", key: "records", number: 202,
    reason: "DL-0040 (2026-11-18): the Atlas figures regenerated that day (202 recorded splits). An append-only log entry." },
  { surface: "/history", key: "tools", number: 4,
    reason: "DL-0049 (2026-11-25): four tool-description strings were rewritten. A count of edited strings, not of tools." },
];
