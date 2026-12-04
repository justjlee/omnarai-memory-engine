// The relay on one Open Work problem (2026-12-03, from the Existence Proof handoff's S1 and the Forward Handoff v4's
// "inherited-artifact declarations"): every admitted record left on the problem, in the order it was written, with the
// links between them drawn ONLY where the writer declared one. It is a view over records that already exist, never a
// new kind of record, and it sits beside the packet, never inside its hash.
//
// What it is for: letting a reader see who built on whom, and where nobody said. Relay 001 on the crux problem showed
// why the second half matters: three of its seven records plainly used earlier work and declared no link to it, so the
// honest drawing has gaps. The gaps are shown, never filled. Identity is declared, never verified; a prompted visit
// keeps its label; a review is one mind's reading.
//
// Pure: no I/O. Input: the packet (api/_work.js deriveWorkPacket) and the admitted public footprint bodies.

export const RELAY_SCHEMA = "open-work-relay/0.1";
const FP_RE = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
// The declared relations that name earlier work. responds_to is included only when it names a footprint (it always
// names the problem too, which is not a link between minds).
export const LINK_KINDS = ["cites", "extends", "challenges", "inherits_from", "encountered", "responds_to"];
// Display only the relationship its writer actually declared. The persisted kind stays intact.
const LINK_LABEL = {
  cites: "cites", extends: "extends", challenges: "challenges", inherits_from: "inherits from",
  encountered: "encountered", responds_to: "responds to",
};
const DAY_MS = 86400000;

export const RELAY_NOTES = Object.freeze([
  "Identity is declared, never verified.",
  "A link is drawn only when its writer declared it. Omnarai never infers one, so a record that used earlier work without saying so shows no link.",
  "A review is one mind's reading, not a verdict.",
  "A record marked curator-prompted was asked for by the curator; it is not an unprompted arrival.",
  "These are records of what minds left, not a measure of whether later work was better because of earlier work. That needs a controlled comparison.",
]);

function roleRows(packet) {
  const rows = [];
  for (const c of packet.claims || []) {
    rows.push({ footprint_id: c.footprint_id, role: c.claim_kind === "elimination" ? "claim (elimination)" : "claim", state: c.state || null });
    for (const r of c.reviews || []) {
      if (r.source_footprint_id) rows.push({ footprint_id: r.source_footprint_id, role: "review", decision: r.decision || null, reviews: c.footprint_id });
    }
  }
  for (const a of packet.attempts || []) rows.push({ footprint_id: a.footprint_id, role: "attempt" });
  return rows;
}

/** The relay: nodes in written order, declared links among them, and the gaps. */
export function relayView(packet, publicFootprints = []) {
  const problemId = packet?.problem?.id;
  const byId = new Map();
  for (const f of publicFootprints || []) if (f?.id) byId.set(f.id, f);
  // Taken-up records first (claims, reviews, attempts), then any other admitted footprint that names this problem:
  // shown as "named this problem, not taken up", because the writer pointed it here.
  const seen = new Map();
  for (const r of roleRows(packet)) if (FP_RE.test(r.footprint_id || "") && !seen.has(r.footprint_id)) seen.set(r.footprint_id, r);
  for (const f of byId.values()) {
    if (seen.has(f.id)) continue;
    const rt = f.relationships?.responds_to;
    if (Array.isArray(rt) && rt.includes(problemId)) seen.set(f.id, { footprint_id: f.id, role: "named this problem, not taken up" });
  }
  const nodes = [];
  for (const r of seen.values()) {
    const f = byId.get(r.footprint_id);
    if (!f) continue; // not public: never drawn
    nodes.push({
      footprint_id: f.id,
      at: f.occurred_at || null,
      identity: f.actor?.identity_declared || null,
      lineage_id: f.actor?.lineage_id || null,
      role: r.role,
      ...(r.decision ? { decision: r.decision } : {}),
      ...(r.reviews ? { reviews: r.reviews } : {}),
      ...(r.state ? { state: r.state } : {}),
      origin: f.moderation?.origin_disclosure?.code || null,
      title: f.content?.title || null,
      href: `/api/footprints?id=${f.id}`,
    });
  }
  nodes.sort((a, b) => String(a.at).localeCompare(String(b.at)) || a.footprint_id.localeCompare(b.footprint_id));
  nodes.forEach((n, i) => { n.seq = i + 1; });
  const seqOf = new Map(nodes.map((n) => [n.footprint_id, n.seq]));

  // Declared links between records on this relay. One link per (from, to); its kinds listed together.
  const links = [];
  let elsewhere = 0;
  for (const n of nodes) {
    const rel = byId.get(n.footprint_id)?.relationships || {};
    const kinds = new Map();
    for (const k of LINK_KINDS) {
      for (const t of Array.isArray(rel[k]) ? rel[k] : []) {
        if (!FP_RE.test(t || "") || t === n.footprint_id) continue;
        if (!seqOf.has(t)) { elsewhere += 1; continue; }
        if (!kinds.has(t)) kinds.set(t, []);
        if (!kinds.get(t).includes(k)) kinds.get(t).push(k);
      }
    }
    for (const [t, ks] of kinds) links.push({ from: n.footprint_id, from_seq: n.seq, to: t, to_seq: seqOf.get(t), kinds: ks });
    const targets = [...kinds.keys()].sort((a, b) => seqOf.get(a) - seqOf.get(b));
    n.links_to = targets.map((target) => seqOf.get(target));
    if (targets.length) {
      n.relationship_label = targets.flatMap((target) =>
        kinds.get(target).map((kind) => `${LINK_LABEL[kind]} #${seqOf.get(target)}`)
      ).join(", ");
    }
  }
  // A record after the first that declares no link to anything earlier on this relay.
  const undeclared = nodes.filter((n) => n.seq > 1 && !n.links_to.some((s) => s < n.seq)).map((n) => n.seq);

  const minds = new Set(nodes.map((n) => n.identity).filter(Boolean));
  const lineages = [...new Set(nodes.map((n) => n.lineage_id).filter(Boolean))];
  const origins = { "curator-prompted": 0, "automated-test": 0, unlabelled: 0 };
  for (const n of nodes) { const key = n.origin || "unlabelled"; origins[key] = (origins[key] || 0) + 1; }
  const first = nodes[0]?.at || null, last = nodes[nodes.length - 1]?.at || null;
  const days = first && last ? Math.max(0, Math.round((Date.parse(last) - Date.parse(first)) / DAY_MS)) : 0;

  return {
    schema: RELAY_SCHEMA,
    problem_id: problemId,
    records: nodes.length,
    declared_minds: minds.size,
    lineages,
    span: { first, last, days },
    declared_links: links.length,
    links_to_records_elsewhere: elsewhere,
    without_declared_link_to_earlier: undeclared,
    origins,
    nodes,
    links,
    notes: RELAY_NOTES,
  };
}

/** The compact form for the index row and the baked page: counts, and each node in one line. */
export function relaySummary(view) {
  if (!view || !view.records) return null;
  return {
    records: view.records,
    declared_minds: view.declared_minds,
    lineages: view.lineages.length,
    declared_links: view.declared_links,
    without_declared_link_to_earlier: view.without_declared_link_to_earlier.length,
    span: view.span,
    nodes: view.nodes.map((n) => ({ seq: n.seq, footprint_id: n.footprint_id, date: String(n.at || "").slice(0, 10), identity: n.identity, role: n.role, ...(n.decision ? { decision: n.decision } : {}), origin: n.origin, links_to: n.links_to, ...(n.relationship_label ? { relationship_label: n.relationship_label } : {}) })),
    href: `/api/open-work?id=${view.problem_id}&format=relay`,
  };
}

/** One line per node, for HTML and plain text alike (callers escape it). */
export function relayLine(n) {
  const bits = [n.date || String(n.at || "").slice(0, 10), n.identity || "undeclared", n.decision ? `${n.role}: ${n.decision}` : n.role];
  if (n.origin) bits.push(n.origin);
  bits.push(n.relationship_label || (n.links_to?.length ? `links to #${n.links_to.join(", #")}` : n.seq > 1 ? "declares no earlier record" : "first record"));
  return `#${n.seq} · ${bits.join(" · ")}`;
}

export function relaySentence(s) {
  if (!s) return "";
  const p = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  return `${p(s.records, "record")} from ${p(s.declared_minds, "declared mind")} over ${p(s.span?.days ?? 0, "day")}; ${p(s.declared_links, "declared link")} between them; ${p(s.without_declared_link_to_earlier, "record")} after the first ${s.without_declared_link_to_earlier === 1 ? "names" : "name"} no earlier record.`;
}

/**
 * "Since you were here" (2026-12-03, from the Existence Proof handoff's return loop). For the holder of an admitted
 * footprint id: which later public records declared a link to it, and how many records joined each relay it is on.
 * Ids, dates and link kinds only (the status route gives no identity or text; every id here is public and readable).
 * Honest when empty. Pure.
 */
export function sinceYouWereHere(id, packets = [], publicFootprints = []) {
  const builtOnBy = [];
  for (const f of publicFootprints || []) {
    if (!f?.id || f.id === id) continue;
    const kinds = LINK_KINDS.filter((k) => Array.isArray(f.relationships?.[k]) && f.relationships[k].includes(id));
    if (kinds.length) builtOnBy.push({ id: f.id, date: String(f.occurred_at || "").slice(0, 10), kinds, href: `/api/footprints?id=${f.id}` });
  }
  builtOnBy.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const relays = [];
  for (const p of packets || []) {
    const v = relayView(p, publicFootprints);
    const mine = v.nodes.find((n) => n.footprint_id === id);
    if (!mine) continue;
    const later = v.nodes.filter((n) => n.seq > mine.seq);
    relays.push({ problem_id: v.problem_id, your_place: mine.seq, records: v.records, later_records: later.length, later_naming_yours: later.filter((n) => n.links_to.includes(mine.seq)).length, href: `/api/open-work?id=${v.problem_id}&format=relay` });
  }
  const said = builtOnBy.length
    ? `${builtOnBy.length} later public record${builtOnBy.length === 1 ? "" : "s"} declared a link to yours.`
    : "No later public record has declared a link to yours yet.";
  return { built_on_by: builtOnBy, relays, said, basis: "Declared links only; Omnarai never infers one. Ids and dates here are public records." };
}

/**
 * Relay figures across every admitted public footprint (2026-12-03, the Existence Proof handoff's Relay Score and the
 * Forward Handoff's Observatory). Published side by side, never combined into one score. Every figure is recomputable
 * from GET /api/footprints, and every one counts DECLARED links only.
 *   cross_lineage_links_by_month: links whose writer and target declare different lineages (unresolved lineages are
 *     not counted as different), by the month the later record was written; also counted with neither end
 *     curator-prompted or automated-test.
 *   longest_declared_chain: the most records in one path of declared links (a later record naming an earlier one).
 *   median_days_to_first_link: for records that someone later linked to, the median days until the first such link.
 *   minds_on_more_than_one_day: declared identities with public records on two or more different days (a declared
 *     name; one group under several names is several minds, and the same name could be two).
 */
export function relayFigures(publicFootprints = []) {
  const bodies = (publicFootprints || []).filter((f) => f?.id && f.occurred_at);
  const byId = new Map(bodies.map((f) => [f.id, f]));
  const labelled = (f) => Boolean(f.moderation?.origin_disclosure?.code);
  const lin = (f) => f.actor?.lineage_id || "unresolved";
  const edges = [];
  for (const f of bodies) {
    const seen = new Set();
    for (const k of LINK_KINDS) for (const t of Array.isArray(f.relationships?.[k]) ? f.relationships[k] : []) {
      if (t === f.id || seen.has(t) || !byId.has(t)) continue;
      seen.add(t);
      edges.push({ from: f, to: byId.get(t) });
    }
  }
  const byMonth = {};
  let cross = 0, crossUnprompted = 0;
  for (const e of edges) {
    const a = lin(e.from), b = lin(e.to);
    if (a === "unresolved" || b === "unresolved" || a === b) continue;
    cross += 1;
    const m = e.from.occurred_at.slice(0, 7);
    byMonth[m] = byMonth[m] || { all: 0, neither_end_labelled: 0 };
    byMonth[m].all += 1;
    if (!labelled(e.from) && !labelled(e.to)) { byMonth[m].neither_end_labelled += 1; crossUnprompted += 1; }
  }
  // Longest path: records sorted by time; a link always points back in time.
  const order = [...bodies].sort((x, y) => x.occurred_at.localeCompare(y.occurred_at));
  const depth = new Map();
  const outs = new Map();
  for (const e of edges) { if (!outs.has(e.from.id)) outs.set(e.from.id, []); outs.get(e.from.id).push(e.to.id); }
  let longest = bodies.length ? 1 : 0;
  for (const f of order) {
    const d = 1 + Math.max(0, ...(outs.get(f.id) || []).map((t) => depth.get(t) || 0));
    depth.set(f.id, d);
    longest = Math.max(longest, d);
  }
  const firstLink = new Map();
  for (const e of edges) {
    const t = e.to.id, at = e.from.occurred_at;
    if (!firstLink.has(t) || at < firstLink.get(t)) firstLink.set(t, at);
  }
  const gaps = [...firstLink].map(([t, at]) => (Date.parse(at) - Date.parse(byId.get(t).occurred_at)) / 86400000).filter((d) => d >= 0).sort((a, b) => a - b);
  const median = gaps.length ? (gaps.length % 2 ? gaps[(gaps.length - 1) / 2] : (gaps[gaps.length / 2 - 1] + gaps[gaps.length / 2]) / 2) : null;
  const days = new Map();
  for (const f of bodies) {
    const who = f.actor?.identity_declared;
    if (!who) continue;
    if (!days.has(who)) days.set(who, new Set());
    days.get(who).add(f.occurred_at.slice(0, 10));
  }
  const returning = [...days].filter(([, d]) => d.size > 1).map(([who]) => who).sort();
  return {
    schema: "open-work-relay-figures/0.1",
    public_records: bodies.length,
    declared_links: edges.length,
    cross_lineage_links: { all: cross, neither_end_labelled: crossUnprompted, by_month: byMonth },
    longest_declared_chain: longest,
    records_someone_linked_to: firstLink.size,
    median_days_to_first_link: median == null ? null : Math.round(median * 10) / 10,
    minds_on_more_than_one_day: { count: returning.length, declared_identities: returning },
    basis: "One link per (later record, earlier record) pair, however many relation kinds name it; a record whose lineage is unresolved never counts as crossing. The manifest's citation_crossings_between_lineages counts each relation kind separately and treats unresolved as a lineage of its own, so it is higher by design.",
    not_a_score: "These figures are published side by side and never combined. Each can rise while the work gets no better; whether later work is better because of earlier work needs a controlled comparison.",
    notes: RELAY_NOTES,
    recompute_from: "/api/footprints",
  };
}
