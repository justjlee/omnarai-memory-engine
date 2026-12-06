// FRESHNESS 001 — Deviation D2 (2026-12-06): pre-run input integrity and descriptive reporting.
// Registration: docs/freshness-001-preregistration.md, "Deviations", D2. Additive: this module imports the registered
// modules unchanged and changes no comparison, test, verdict rule, prompt or ceiling.
//
//   D2(1) inputs: before any paid step, the old arm and three runtime inputs the D1 manifest does not cover must match
//         these sha256 pins, read as raw bytes; the old arm must hold exactly the registered answer slots.
//   D2(2) reporting: peer-set sizes per arm, instances whose two arms showed different peer sets, and median character
//         lengths of peer answers and revisions, per arm. Descriptive only.
//   D2(3) the gap: the registered statements say "30 days old", true only for a run on 2026-12-13. Any other run day is
//         flagged in the results, with the real age.
// Sources: Cleo, of Muse (Meta), OMN-FP-1796512167025-8f0c231b (the three conditions of her accepting review
// OMN-FP-1796494100470-5c01e11f); Dot (OpenAI), OMN-FP-1796511426098-45eee005 (the whole-file digest guard).
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { B_PEERS, peersForA, peersForB } from "./utility-v2-core.mjs";
import { peersOld, STUDY_DAY } from "./freshness-001-core.mjs";

export const D2_PINS = Object.freeze({
  "docs/freshness-001/old-answers.json": "bca4db1aa761c6e050034175d8fe18ae1716b50d03323879a5019c61cdad0557",
  "docs/utility-v2/questions-A.json": "7a25c17131e42483fd10bc36798d74b465618bcea4e172b4e912b25e36699757",
  "docs/utility-v2/questions-B.json": "483e008b08fba063cd7fbbc486c32672f0cb2993b81a6a7b448daab95074361f",
  "scripts/lib/env-value.mjs": "2c0e5504b56753a56e5227a9212f964ac112d8334b104749e6f3a75a5decf562",
});
export const OLD_ANSWERS_DAY = "2026-11-13";
export const sha256Bytes = (buf) => createHash("sha256").update(buf).digest("hex");

/** D2(1): every pinned file, read as bytes, against its pin. Returns the mismatches (empty = all match). */
export function checkPinnedInputs(root, pins = D2_PINS) {
  const bad = [];
  for (const [rel, want] of Object.entries(pins)) {
    const f = path.join(root, rel);
    if (!fs.existsSync(f)) { bad.push({ file: rel, expected: want, got: null }); continue; }
    const got = sha256Bytes(fs.readFileSync(f));
    if (got !== want) bad.push({ file: rel, expected: want, got });
  }
  return bad;
}

/** D2(1): the old arm holds exactly the registered slots: every F question × every peer, and the probe × every peer. */
export function checkOldKeys(old, questionsB, probeId) {
  const want = (ids) => new Set(ids.flatMap((q) => B_PEERS.map((p) => `${q}|${p.model_id}`)));
  const have = (map) => new Set(Object.entries(map || {}).flatMap(([q, byModel]) => Object.keys(byModel || {}).map((m) => `${q}|${m}`)));
  const diff = (w, h, where) => [...[...w].filter((k) => !h.has(k)).map((k) => `${where}: missing ${k}`), ...[...h].filter((k) => !w.has(k)).map((k) => `${where}: unexpected ${k}`)];
  return [...diff(want(questionsB.map((q) => q.id)), have(old?.answers), "answers"), ...diff(want([probeId]), have(old?.probe), "probe")];
}

const median = (xs) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const countStats = (xs) => (xs.length ? { mean: Number((xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(3)), min: Math.min(...xs), max: Math.max(...xs) } : null);

/**
 * D2(2), descriptive only. rows: consumer rows of one sub-study; peers: { <treatment>: (qid, lab) => [{label,text}] }
 * (the run's own peer functions); treatments: the sub-study's two treatments in registered order.
 */
export function describeSubstudy(rows, peers, treatments) {
  const [t1, t2] = treatments;
  const counts = { [t1]: [], [t2]: [] }, peerChars = { [t1]: [], [t2]: [] }, revChars = { placebo: [], [t1]: [], [t2]: [] };
  let different = 0, same = 0;
  for (const r of rows) {
    if (!r.peers_shown) continue;
    const a = r.peers_shown[t1] || [], b = r.peers_shown[t2] || [];
    counts[t1].push(a.length); counts[t2].push(b.length);
    const sa = [...a].sort().join("|"), sb = [...b].sort().join("|");
    if (sa === sb) same++; else different++;
    for (const t of [t1, t2]) for (const p of peers[t](r.qid, r.lab) || []) peerChars[t].push(p.text.length);
    if (r.status === "ok" && r.arms) for (const k of Object.keys(revChars)) if (typeof r.arms[k] === "string") revChars[k].push(r.arms[k].length);
  }
  return {
    instances: counts[t1].length,
    peer_count: { [t1]: countStats(counts[t1]), [t2]: countStats(counts[t2]) },
    different_set_instances: different,
    same_set_instances: same,
    median_peer_chars: { [t1]: median(peerChars[t1]), [t2]: median(peerChars[t2]) },
    median_revision_chars: Object.fromEntries(Object.entries(revChars).map(([k, v]) => [k, median(v)])),
  };
}

/** D2(2) for the whole run, from the run directory's files. Returns null when the consumer stage has not run. */
export function d2Descriptives({ runDir, old, questionsA, readJsonl }) {
  const f = (n) => path.join(runDir, n);
  if (!fs.existsSync(f("consumers-F.jsonl")) && !fs.existsSync(f("consumers-G.jsonl"))) return null;
  const map = (rows) => rows.reduce((m, r) => (((m[r.qid] ||= {})[r.model_id] = r), m), {});
  const read = (n) => (fs.existsSync(f(n)) ? readJsonl(f(n)) : []);
  const emF = map(read("elicitation-F-new.jsonl")), emG = map(read("elicitation-G-current.jsonl"));
  const recA = Object.fromEntries(questionsA.map((q) => [q.id, q]));
  return {
    note: "Descriptive only (Deviation D2(2)); no test, verdict or Holm family uses these numbers. A different-set instance showed different peers in its two arms (for example a study-day elicitation that gave no usable answer, which peersForB drops). The G stored arm's peer labelled GPT-4o is the Atlas's stored label, shown as stored.",
    F: describeSubstudy(read("consumers-F.jsonl"), { old: (q, lab) => peersOld(old.answers[q], lab), new: (q, lab) => peersForB(emF[q] || {}, lab) }, ["old", "new"]),
    G: describeSubstudy(read("consumers-G.jsonl"), { stored: (q, lab) => (recA[q] ? peersForA(recA[q], lab) : []), current: (q, lab) => peersForB(emG[q] || {}, lab) }, ["stored", "current"]),
  };
}

/** D2(3): the run day (earliest consumer row) and the old answers' real age. off_day is true unless it is STUDY_DAY. */
export function runDayCheck(rows) {
  const days = rows.map((r) => String(r.date || "").slice(0, 10)).filter(Boolean).sort();
  if (!days.length) return null;
  const day = days[0];
  const age = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${OLD_ANSWERS_DAY}T00:00:00Z`)) / 86400000);
  return { run_day: day, old_answers_age_days: age, off_day: day !== STUDY_DAY, consequence: day === STUDY_DAY ? null : `The run started on ${day}, so the stored answers were ${age} days old, not 30. Wherever a registered statement says "30 days old", read ${age}; a dated deviation must record this before those statements are cited (Deviation D2(3)).` };
}

/** The results.md section. */
export function d2Markdown(d2, day) {
  const L = [];
  if (day?.off_day) L.push("## Run day (Deviation D2(3))", "", `**${day.consequence}**`, "");
  if (!d2) return L;
  L.push("## Peer sets and lengths (Deviation D2(2), descriptive)", "", d2.note, "", "| Sub-study | Arm | Instances | Peers shown (mean, min–max) | Different-set instances | Median peer chars | Median revision chars |", "|---|---|---|---|---|---|---|");
  for (const [S, arms] of [["F", ["old", "new"]], ["G", ["stored", "current"]]]) {
    const x = d2[S];
    for (const a of arms) { const pc = x.peer_count[a]; L.push(`| ${S} | ${a} | ${x.instances} | ${pc ? `${pc.mean} (${pc.min}–${pc.max})` : "n/a"} | ${x.different_set_instances} | ${x.median_peer_chars[a] ?? "n/a"} | ${x.median_revision_chars[a] ?? "n/a"} |`); }
    L.push(`| ${S} | placebo | ${x.instances} | n/a | n/a | n/a | ${x.median_revision_chars.placebo ?? "n/a"} |`);
  }
  L.push("");
  return L;
}
