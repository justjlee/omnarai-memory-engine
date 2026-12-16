// Current standing of a bound Open Work problem, read at the moment a page is opened (2026-12-14, Carry Forward step 1).
//
// Pages that keep a DATED edition (/studies, the engine home's "state of the record") also show where each bound
// problem stands NOW. The only source is the public Open Work index (GET /api/open-work, open-work-index/1.0): this
// module stores nothing, invents nothing and never guesses a status from prose. A binding is a declaration in the page
// itself: an element carrying both data-standing and data-work-id="OMN-WORK-…" (the slot). Without scripts, or when the read
// fails, the slot keeps its static text (the edition's date and a link to the canonical record), and says why.
//
// The filled slot carries the fields it shows as data-* attributes, so a test can read back exactly what was rendered
// and compare it with the index (scripts/test-study-standing.mjs, scripts/lib/work-display.mjs). No storage, no
// cookies, no identity: one same-origin GET with credentials omitted.

export const WORK_ID_RE = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/;
const HASH_RE = /^[a-f0-9]{64}$/;
const STATES = ["open", "solved", "retired"];

/** The rows of an Open Work index, or a thrown Error when the index is not one. Never partial. */
export function rowsOf(index) {
  const ok = index && index.schema === "open-work-index/1.0" && Array.isArray(index.problems) && index.count === index.problems.length;
  if (!ok) throw new Error("Incomplete Open Work index");
  for (const r of index.problems) {
    const m = r?.milestones;
    if (!(WORK_ID_RE.test(r?.id) && STATES.includes(r.status) && r.open === (r.status === "open") && typeof r.stalled === "boolean"
      && HASH_RE.test(r.snapshot_sha256) && Number.isSafeInteger(m?.met) && Number.isSafeInteger(m?.total) && m.met >= 0 && m.met <= m.total
      && typeof r.next_action?.action === "string" && typeof r.next_action_from?.kind === "string" && Number.isFinite(Date.parse(r.as_of)))) {
      throw new Error("Malformed Open Work row");
    }
  }
  return index.problems;
}

/** Solved, retired and a finding are three different things; the label never merges them. */
export function standingLabel(row) {
  if (row.status === "solved") return "Solved: every milestone is met. A solved problem is a closed record, not a scientific finding";
  if (row.status === "retired") return "Retired without being solved";
  if (row.stalled) return "Open, stalled";
  if (row.next_action.action === "wait-for-curator") return "Open, waiting on a recorded curator decision";
  return "Open";
}

// A receipt can be public without a result bundle. Only the server's public projection
// can attest a bundle exists. Never take a destination URL from the object itself.
export function publicResultLink(workId, latest, receipt) {
  if (!receipt || !/^OMN-VR-\d{13}-[0-9a-f]{8}$/.test(receipt) || latest?.kind !== "test" || latest.receipt_id !== receipt) return null;
  if (latest.has_public_bundle === true) return `/api/open-work?results=${receipt}`;
  // Freshness run 2 is public in the repo. Exact work AND exact receipt only.
  if (workId === "OMN-WORK-1795552344199-f00030cc" && receipt === "OMN-VR-1797182890210-441e4fbc")
    return "https://github.com/justjlee/omnarai-memory-engine/blob/8813f5386b9ca7fbd8ec4fca55881887fc77cbc4/analysis/freshness-001/run-2/results.json";
  return null;
}

/** The fields a current-standing line shows, from one index row. Pure. */
export function standingOf(row) {
  const latest = row.latest_result && typeof row.latest_result === "object" ? row.latest_result : null;
  const receipt = latest && /^OMN-VR-\d{13}-[0-9a-f]{8}$/.test(latest.receipt_id || "") ? latest.receipt_id : null;
  return {
    id: row.id, revision: row.revision, status: row.status, stalled: row.stalled,
    met: row.milestones.met, total: row.milestones.total,
    packet: row.snapshot_sha256, action: row.next_action.action,
    source: row.next_action_from.kind, source_id: row.next_action_from.id ?? null,
    as_of: row.as_of, label: standingLabel(row),
    link: `/open-work#${row.id}`, brief: `/api/open-work?id=${row.id}&format=brief`,
    latest: latest && typeof latest.kind === "string" && typeof latest.result === "string"
      ? { kind: latest.kind, result: latest.result, at: String(latest.at || "").slice(0, 10), receipt, href: publicResultLink(row.id, latest, receipt) }
      : null,
  };
}

/** One plain sentence, the same words a screen reader, a copy and the test read. */
export function standingSentence(s) {
  const latest = s.latest ? ` Latest registered ${s.latest.kind}: ${s.latest.result}${s.latest.at ? `, ${s.latest.at}` : ""}.` : "";
  return `${s.label}. ${s.met} of ${s.total} milestones met. Record as of ${s.as_of.slice(0, 10)}, revision ${s.revision}.${latest}`;
}

/** The work-display/1 declaration of one rendered slot, read back from its data-* attributes. */
export function declarationOf(el, surface) {
  const d = el.dataset || {};
  if (d.standingState === "current") {
    return { surface, id: d.workId, mode: "current", status: d.status, met: Number(d.met), total: Number(d.total), packet: d.packet,
      action: d.action, source: d.source, source_id: d.sourceId || null, stalled: d.stalled === "true" };
  }
  return { surface, id: d.workId, mode: "historical", as_of: d.asOf || null, current_link: d.currentLink || null };
}

function text(doc, tag, value, attrs = {}) {
  const e = doc.createElement(tag);
  if (value !== undefined) e.textContent = value;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

/** Fill one bound element's [data-standing] slot from a standing. */
export function renderSlot(doc, slot, s) {
  const d = slot.dataset;
  d.standingState = "current"; d.workId = s.id; d.status = s.status; d.met = String(s.met); d.total = String(s.total);
  d.packet = s.packet; d.action = s.action; d.source = s.source; d.sourceId = s.source_id || ""; d.stalled = String(s.stalled);
  const parts = [text(doc, "strong", "Now: "), doc.createTextNode(standingSentence(s) + " ")];
  parts.push(text(doc, "a", "Open Work record", { href: s.link }), doc.createTextNode(" · "), text(doc, "a", "brief", { href: s.brief }));
  if (s.latest?.href) parts.push(doc.createTextNode(" · "), text(doc, "a", "published result", { href: s.latest.href }));
  // A slot that sits above dated text says so, so the two are never read as one statement.
  if (d.datedBelow === "true" && /^\d{4}-\d{2}-\d{2}$/.test(d.asOf || "")) parts.push(doc.createTextNode(` Below, as written on ${d.asOf}:`));
  slot.replaceChildren(...parts);
}

/**
 * Read the index once and fill every bound element on the page. Returns what happened, for the page's status line.
 * `fetchImpl` and `index` are injectable for tests; in a browser neither is passed.
 */
export async function fillStanding(doc, { surface, index = null, fetchImpl = globalThis.fetch, status = null } = {}) {
  const holders = [...doc.querySelectorAll("[data-standing][data-work-id]")].filter((e) => WORK_ID_RE.test(e.dataset.workId || ""));
  const say = (msg, state) => { if (status) { status.textContent = msg; status.dataset.state = state; } };
  if (!holders.length) return { state: "none", filled: 0 };
  let idx = index;
  try {
    if (!idx) {
      const res = await fetchImpl("/api/open-work", { credentials: "omit", cache: "no-store", headers: { accept: "application/json" }, signal: AbortSignal.timeout(12000) });
      if (!res.ok) throw new Error("unavailable");
      idx = await res.json();
    }
    const byId = new Map(rowsOf(idx).map((r) => [r.id, r]));
    let filled = 0;
    const missing = [];
    for (const h of holders) {
      const row = byId.get(h.dataset.workId);
      if (!row) { missing.push(h.dataset.workId); h.dataset.standingState = "missing"; continue; }
      renderSlot(doc, h, standingOf(row)); filled++;
    }
    const partial = Array.isArray(idx.unavailable) && idx.unavailable.length ? ` Some context could not be read (${idx.unavailable.join(", ")}).` : "";
    const gone = missing.length ? ` ${new Set(missing).size} bound record(s) are not in the public list right now; their dated lines stand alone.` : "";
    say(`Read from Open Work just now.${partial}${gone} The dated edition below is unchanged.`, missing.length || partial ? "partial" : "current");
    return { state: missing.length || partial ? "partial" : "current", filled, missing };
  } catch {
    say("Open Work could not be read just now, so nothing below is described as current. Each dated line keeps its date; follow its link for the record.", "unavailable");
    return { state: "unavailable", filled: 0 };
  }
}
