// Effort log per Open Work problem (xz's standing order, 2026-12-08: "For each Open Work problem, keep a running log of
// every time that problem was worked on, at any capacity and any level, from the day it opens to the day it closes").
//
// Pure functions, no I/O. The CLI (scripts/open-work-effort-log.mjs) gathers the inputs:
//   - the public packet (GET /api/open-work?id=…): every recorded event, with its declared author;
//   - git commits whose message names the work id (code, test and docs work, any branch);
//   - relay rounds whose ROUND file names the work id (private curator files);
//   - optional extra entries the curator records by hand (off-record work: a decision, a run attempt, a review note).
// One entry = one discrete touch: { date, who, kind, what, source }. Nothing is weighted or ranked: a touch is a touch.
// Identities are DECLARED, never verified; "distinct minds" counts distinct declared identities and, separately,
// distinct declared lineages.

const DAY = 86_400_000;

/** The id's own timestamp (OMN-WORK-<ms>-<hex>) is when the problem was opened. */
export function openedAt(workId) {
  const m = /^OMN-WORK-(\d{13})-[0-9a-f]+$/.exec(String(workId || ""));
  return m ? new Date(Number(m[1])).toISOString() : null;
}

const who = (a) => {
  if (!a) return null;
  const id = a.identity_declared || a.id || a.name || null;
  return id ? { name: String(id).trim(), lineage: a.lineage_id || null } : null;
};

/** Map every event id in a packet to its declared author, wherever the packet carries one. */
export function authorsByEvent(packet) {
  const map = new Map();
  for (const a of packet.attempts || []) if (a.event_id) map.set(a.event_id, who(a.author));
  for (const c of packet.claims || []) {
    if (c.claim_event_id) map.set(c.claim_event_id, who(c.author));
    for (const r of c.reviews || []) if (r.event_id) map.set(r.event_id, who(r.reviewer));
    for (const t of c.tests || []) if (t.event_id) map.set(t.event_id, { name: `verifier ${t.verifier_id || "unknown"}`, lineage: "verifier" });
    for (const r of [].concat(c.refuted_by || [])) if (r && r.event_id) map.set(r.event_id, who(r.author || r.reviewer) || { name: "unattributed refutation", lineage: null });
  }
  for (const a of packet.curator_acts || []) if (a.event_id) map.set(a.event_id, { name: `${a.recorded_by || "xz"} (curator)`, lineage: "curator" });
  for (const c of packet.closings || []) if (c.event_id) map.set(c.event_id, { name: "xz (curator)", lineage: "curator" });
  return map;
}

const WHAT = {
  attempt_recorded: "attempt admitted to the record",
  advance_claimed: "advance claimed",
  advance_tested: "registered verifier ran on a claim",
  advance_reviewed: "review recorded on a claim",
  advance_refuted: "refutation filed on a claim",
  curator_act: "curator act",
  closing_sealed: "closing record sealed",
};

/** Entries from the packet's history (every recorded event; refused events are touches too, marked as such). */
export function entriesFromPacket(packet) {
  const authors = authorsByEvent(packet);
  const seen = new Set();
  const out = [];
  for (const h of packet.history || []) {
    const key = `${h.event_id}|${h.kind}|${h.occurred_at}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const a = authors.get(h.event_id) || (h.kind === "closing_sealed" ? { name: "xz (curator)", lineage: "curator" } : null);
    const detail = [h.result && `result ${h.result}`, h.decision && `decision ${h.decision}`, h.milestone != null && `milestone ${Number(h.milestone) + 1}`, h.effect && h.effect !== "applied" && `effect ${h.effect}${h.reason ? ` (${h.reason})` : ""}`].filter(Boolean).join(", ");
    out.push({ date: h.occurred_at, who: a ? a.name : "unattributed in the public packet", lineage: a ? a.lineage : null, kind: h.kind, what: `${WHAT[h.kind] || h.kind}${detail ? `: ${detail}` : ""}`, source: `record ${h.event_id}` });
  }
  return out;
}

/**
 * Entries from git commits that name the work id. `commits`: [{ sha, date, author, subject, body }].
 * The author field is the account that committed (xz's, for every agent working through his repo), so the builder is
 * read from a Co-Authored-By trailer or an "by <name>" in the subject when present, and otherwise says so.
 */
export function entriesFromCommits(commits, workId) {
  const out = [];
  for (const c of commits || []) {
    const text = `${c.subject || ""}\n${c.body || ""}`;
    if (!text.includes(workId)) continue;
    const co = /Co-Authored-By:\s*([^<\n]+?)\s*</i.exec(text);
    const by = /\bby ([A-Z][\w .-]{1,40}?)(?:[:,(]|$)/m.exec(c.subject || "");
    const name = co ? co[1].trim() : by ? by[1].trim() : `git author ${c.author} (builder not named)`;
    out.push({ date: c.date, who: name, lineage: null, kind: "commit", what: (c.subject || "").slice(0, 160), source: `commit ${String(c.sha).slice(0, 7)}` });
  }
  return out;
}

/** Entries from relay rounds: `rounds`: [{ id, date, text }]; a round whose text names the work id is one touch. */
export function entriesFromRounds(rounds, workId) {
  return (rounds || []).filter((r) => (r.text || "").includes(workId)).map((r) => ({ date: r.date, who: "relay round (Claude Code wrote it; xz sent it)", lineage: null, kind: "relay_round", what: `named in relay round ${r.id}`, source: r.file || `round ${r.id}`, round: r.id }));
}

/** Curator-recorded extra entries: [{ work_id, date, who, kind, what, source }]. */
export function entriesFromExtra(extra, workId) {
  return (extra || []).filter((e) => e.work_id === workId).map((e) => ({ date: e.date, who: e.who, lineage: e.lineage || null, kind: e.kind, what: e.what, source: e.source || "curator note" }));
}

const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
/** The name with parenthetical detail removed ("Cleo, of Muse (Meta)" and "Cleo, of Muse" are one mind). */
export const stem = (s) => norm(String(s || "").replace(/\([^)]*\)/g, " ")).replace(/[\s,;:.]+$/, "");
const NOT_A_MIND = /^(unattributed|relay round|git author|verifier )/i;

/** Totals the standing order asks for. `now` is an ISO string (the moment the log is computed). */
export function summarize(packet, entries, now) {
  const workId = packet.problem.id;
  const opened = openedAt(workId) || packet.problem.registered_at;
  const closed = packet.solved_at || packet.closed_at || null;
  const sorted = [...entries].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const minds = new Set();
  const exact = new Set();
  const lineages = new Set();
  for (const e of sorted) {
    if (!e.who || NOT_A_MIND.test(e.who)) continue;
    minds.add(stem(e.who));
    exact.add(norm(e.who));
    if (e.lineage && !["curator", "verifier", "unresolved"].includes(e.lineage)) lineages.add(e.lineage);
  }
  const rounds = new Set(sorted.filter((e) => e.kind === "relay_round").map((e) => e.round));
  const end = closed || now;
  const byKind = {};
  for (const e of sorted) byKind[e.kind] = (byKind[e.kind] || 0) + 1;
  return {
    work_id: workId,
    title: packet.problem.title,
    status: packet.status || (packet.open ? "open" : "closed"),
    opened_at: opened,
    opened_basis: openedAt(workId) ? "the work id's timestamp" : "registered_at of the current revision",
    closed_at: closed,
    days_open: opened ? Math.floor((Date.parse(end) - Date.parse(opened)) / DAY) : null,
    days_basis: closed ? "opening to close" : `opening to ${now}`,
    total_touches: sorted.length,
    touches_by_kind: byKind,
    distinct_minds: minds.size,
    distinct_minds_basis: "distinct declared names with parenthetical detail removed and case folded (declared, never verified; the curator counts as one; one mind filing under two different names counts twice)",
    distinct_identities_exact: exact.size,
    distinct_lineages: lineages.size,
    relay_cycles: rounds.size,
    relay_cycles_list: [...rounds],
    milestones: (packet.milestones || []).map((m) => ({ number: m.index + 1, text: m.text, met: !!m.met, met_at: m.met_at || null })),
    first_touch: sorted[0]?.date || null,
    last_touch: sorted.at(-1)?.date || null,
    entries: sorted,
  };
}

/** The board invariant (standing order: "there are always four open problems on the board"). */
export function boardState(problems, { floor = 4 } = {}) {
  const open = problems.filter((p) => p.status === "open");
  const gap = Math.max(0, floor - open.length);
  return {
    open: open.length,
    floor,
    defect: gap > 0,
    message: gap > 0 ? `DEFECT: the board holds ${open.length} open problem${open.length === 1 ? "" : "s"}, ${gap} below the standing floor of ${floor}. Flag at the top of every cycle ledger and on the curator's list until a selection is made.` : `The board holds ${open.length} open problems (floor ${floor}).`,
    open_ids: open.map((p) => p.id),
  };
}

/** Markdown for one problem's log (private: it can name pending-free public events only; no pending content). */
export function renderLog(s) {
  const lines = [];
  lines.push(`## ${s.title}`, ``, `\`${s.work_id}\` · ${s.status} · opened ${s.opened_at?.slice(0, 10)} (${s.opened_basis})${s.closed_at ? ` · closed ${s.closed_at.slice(0, 10)}` : ""}`, ``);
  lines.push(`| Total touches | Distinct minds (declared) | Lineages | Relay cycles | Days open |`, `|---|---|---|---|---|`);
  lines.push(`| ${s.total_touches} | ${s.distinct_minds} | ${s.distinct_lineages} | ${s.relay_cycles} | ${s.days_open} (${s.days_basis}) |`, ``);
  lines.push(`Touches by kind: ${Object.entries(s.touches_by_kind).map(([k, v]) => `${k} ${v}`).join(", ")}.`, ``);
  lines.push(`Milestones: ${s.milestones.map((m) => `M${m.number} ${m.met ? `met ${String(m.met_at).slice(0, 10)}` : "open"}`).join("; ")}.`, ``);
  lines.push(`<details><summary>All ${s.total_touches} entries</summary>`, ``, `| Date | Who | Kind | What | Source |`, `|---|---|---|---|---|`);
  for (const e of s.entries) lines.push(`| ${String(e.date).slice(0, 16).replace("T", " ")} | ${String(e.who).replace(/\|/g, "/")} | ${e.kind} | ${String(e.what).replace(/\|/g, "/")} | ${e.source} |`);
  lines.push(``, `</details>`, ``);
  return lines.join("\n");
}
