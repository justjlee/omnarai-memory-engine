// Open Work, readable without scripts (2026-11-29, OMN-HO-2026-11-29 finding F-02). /open-work used to ship
// "Loading the problems…" and fill the list in the browser, so a reader that fetches HTML without running scripts
// (most models reading a link) saw no problems at all. middleware.js now writes each public problem into the page as
// it is served, from the same /api/open-work index the browser script reads; the script still runs on top and
// replaces the baked list with its own (richer) cards.
//
// Rules: pure (no I/O, edge-runtime safe). Writes ONLY fields /api/open-work returns, escaped, never as HTML. No
// pending content, no count the API does not state. Labels are the ones the browser script already uses. If the
// anchors are missing or the index is not the shape this module knows, it returns null and the caller serves the
// page as deployed (fail-open).

import { relayLine, relaySentence, RELAY_NOTES } from "./_relay.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const STATUS_RE = /<p id="status">[\s\S]*?<\/p>\s*<div id="problems"><\/div>/;
export const COUNTS_RE = /<div class="counts" id="counts" aria-live="polite"><\/div>/;
const ID_RE = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/;

const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

function badges(r) {
  const b = [];
  b.push(r.stalled ? `<span class="badge stalled">stalled</span>` : r.open ? `<span class="badge open">open</span>` : `<span class="badge closed">closed</span>`);
  b.push(`<span class="badge">${esc(r.progress_rung)}</span>`);
  b.push(`<span class="badge">${esc(plural(Number(r.live_claims) || 0, "live claim"))}</span>`);
  if (r.refuted_claims) b.push(`<span class="badge">${esc(r.refuted_claims)} refuted</span>`);
  if (r.awaiting_review?.count) b.push(`<span class="badge">${esc(r.awaiting_review.count)} awaiting review</span>`);
  return `<div class="badges">${b.join("")}</div>`;
}

// Reviewers are counted apart from authors (2026-12-01): a review is not an attempt, and a reviewer's family is shown
// beside the authors', never merged into them. Fields as /api/open-work returns them; absent fields write nothing.
export function reviewsLine(r) {
  const by = r.lineages?.reviewed_by;
  if (!Array.isArray(by) || !r.reviews?.count) return "";
  const d = r.reviews.by_decision || {};
  const counts = Object.keys(d).sort().map((k) => `${d[k]} ${k}`).join(", ");
  return `<p class="lineages">${esc(`Reviews by: ${by.join(", ")} (${r.reviews.count}${counts ? `: ${counts}` : ""})`)}</p>`;
}

const row = (label, inner) => `<div class="row"><span class="label">${esc(label)}</span>${inner}</div>`;

// Where the evidence is contested (2026-12-01). The index row's compact comparison: the statement, then (in a native
// <details>, so it works without scripts) the decisions that separate the forecasts as a real table with a caption and
// header cells, each observation linked to its sealed receipt. Same-site links only, built from ids, never from a URL in
// the payload. Absent or malformed: writes nothing.
const RECEIPT_RE = /^OMN-VR-\d{13}-[0-9a-f]{8}$/;
const SHORT = { "INTERVENE": "intervene", "DO NOT INTERVENE": "decline", "UNCLEAR": "unclear" };
const word = (d) => SHORT[d] || String(d ?? "");
export function comparisonRow(r) {
  const c = r.comparison;
  if (!c || typeof c.statement !== "string" || !Array.isArray(c.cells)) return "";
  const parts = [`<p class="contested">${esc(c.statement)}</p>`];
  const runs = (c.runs || []).filter((x) => RECEIPT_RE.test(x.receipt_id || ""));
  if (c.cells.length && runs.length) {
    const head = `<tr><th scope="col">Model and condition</th><th scope="col">Registered forecast</th><th scope="col">Rival</th>${runs.map((x) => `<th scope="col">Observed ${esc(String(x.executed_at || "").slice(0, 10))}</th>`).join("")}</tr>`;
    const body = c.cells.map((cell) => `<tr><th scope="row">${esc(cell.model)}, ${esc(cell.arm_label)}</th><td>${esc(word(cell.original))}</td><td>${esc(word(cell.rival))}</td>${runs.map((x) => {
      const o = (cell.observed || []).find((y) => y.receipt_id === x.receipt_id);
      return `<td>${o ? `<a href="/api/open-work?results=${encodeURIComponent(x.receipt_id)}">${esc(word(o.majority))}</a>` : "not scored"}</td>`;
    }).join("")}</tr>`).join("");
    const scores = runs.filter((x) => x.scores).map((x) => `${String(x.executed_at || "").slice(0, 10)}: forecast ${x.scores.original}, rival ${x.scores.rival}, keep-baseline ${x.scores.keep_baseline} of ${x.scores.denominator}`).join(" · ");
    parts.push(`<details><summary>The decisions that separate the two forecasts</summary><div class="tablewrap"><table class="cmp"><caption>Each observed decision links to that run's sealed results.</caption><thead>${head}</thead><tbody>${body}</tbody></table></div>${scores ? `<p class="note">${esc(scores)}</p>` : ""}</details>`);
  }
  const reviews = (c.reviews || []).map((v) => `${v.decision} by ${v.reviewer || "?"}${v.lineage_id ? ` (${v.lineage_id})` : ""}${v.read_runs ? `, read ${v.read_runs.length === runs.length ? "every run" : v.read_runs.length ? v.read_runs.length === 1 ? "one run" : `${v.read_runs.length} runs` : "no run"}` : ""}${v.scope ? `: ${v.scope}` : ""}`);
  if (reviews.length) parts.push(`<ul class="reviews">${reviews.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`);
  if (c.more) parts.push(`<p class="note">${esc(c.more)}</p>`);
  return row("Where the evidence is contested", parts.join(""));
}

// The relay so far (2026-12-03): every admitted record on the problem in written order, with only the links their
// writers declared. Same-site links built from ids. Absent or malformed: writes nothing.
const FP_ID_RE = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
export function relayRow(r) {
  const s = r.relay;
  if (!s || !Array.isArray(s.nodes) || !s.nodes.length) return "";
  const items = s.nodes.filter((n) => FP_ID_RE.test(n.footprint_id || "")).map((n) => `<li><a href="/api/footprints?id=${encodeURIComponent(n.footprint_id)}">${esc(relayLine(n))}</a></li>`).join("");
  return row("The relay so far", `<p class="lineages">${esc(relaySentence(s))}</p><details><summary>Every record, in the order it was written</summary><ol class="relay">${items}</ol><p class="note">${esc(RELAY_NOTES.slice(0, 3).join(" "))}</p></details><p class="note"><a href="/api/open-work?id=${encodeURIComponent(r.id)}&amp;format=relay">The relay as data</a></p>`);
}

// A registered development beside the formal state (2026-12-04, api/_work-updates.js). The lines are the API's own
// wording; links are same-site paths built from a footprint id, or commit/blob links into the engine's own public
// repository whose shape is checked here. Absent or malformed: writes nothing.
const UPDATE_LINK_RE = /^(\/api\/footprints\?id=OMN-FP-\d{13}-[0-9a-f]{8}|https:\/\/github\.com\/justjlee\/omnarai-memory-engine\/(commit\/[0-9a-f]{40}|blob\/[0-9a-f]{40}\/[A-Za-z0-9._/%-]+))$/;
export const UPDATE_LABEL = { available: "Registered development (dated)", conflicting: "Registered developments (dated; precedence not recorded)", needs_refresh: "Linked research update", unavailable: "Linked research update" };
export function updateRow(r) {
  const u = r.registered_update;
  if (!u || !Array.isArray(u.lines) || !u.lines.length || !UPDATE_LABEL[u.status]) return "";
  const links = (u.links || []).filter((l) => UPDATE_LINK_RE.test(l.href || "")).map((l) => `<a href="${esc(l.href)}"${l.same_site ? "" : ' rel="noopener"'}>${esc(l.label)}</a>`);
  return row(UPDATE_LABEL[u.status], `<div class="update" data-update-status="${esc(u.status)}">${u.lines.map((x) => `<p>${esc(x)}</p>`).join("")}${links.length ? `<p class="note">${links.join(" · ")}</p>` : ""}</div>`);
}

export function problemCard(r) {
  const parts = [badges(r), `<h3>${esc(r.title)}</h3>`];
  if (r.why_it_matters) parts.push(row("Why it matters", `<p>${esc(r.why_it_matters)}</p>`));
  const contested = comparisonRow(r);
  if (contested) parts.push(contested);
  const update = updateRow(r);
  if (update) parts.push(update);
  if (r.next_action) parts.push(row("The next step", `<div class="next"><strong>${esc(String(r.next_action.action || "").replace(/-/g, " "))}</strong> — ${esc(r.next_action.detail)}</div>`));
  if ((r.success || []).length) parts.push(row("Done when (milestones)", `<ol class="crit">${r.success.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`));
  // Where it stands (2026-12-05): status and each milestone's progress, the same lines as every other surface.
  if ((r.checklist || []).length) parts.push(row("Where it stands", `<ul class="crit">${r.checklist.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>${r.closing_record ? `<p class="note"><a href="/api/open-work?id=${encodeURIComponent(r.id)}&amp;closing=1">The sealed closing record</a></p>` : ""}`));
  const relay = relayRow(r);
  if (relay) parts.push(relay);
  if (r.milestones) {
    const p = [`${r.milestones.met} of ${r.milestones.total} milestones met`];
    if (r.candidates) p.push(`candidates: ${r.candidates.open} open, ${r.candidates.eliminated} eliminated, ${r.candidates.supported} supported${r.candidates.contested ? `, ${r.candidates.contested} contested` : ""}`);
    if (r.checked_by) p.push(`checked by ${r.checked_by.verifier_id}`);
    parts.push(`<p class="lineages">${esc(p.join(" · "))}</p>`);
  }
  if (r.lineages) {
    const present = (r.lineages.present || []).join(", ") || "no one yet";
    const notYet = (r.lineages.not_yet || []).join(", ") || "none";
    parts.push(row("Declared lineages", `<p class="lineages">${esc(`Claims and attempts by: ${present} · Not yet: ${notYet}`)}</p>${reviewsLine(r)}`));
  }
  parts.push(`<p class="note mono">${esc(r.id)}</p>`);
  // Same-site links only, built from the id (never from a URL in the payload).
  const id = encodeURIComponent(r.id);
  parts.push(`<p><a href="/api/open-work?id=${id}&amp;format=brief">The successor brief (JSON): the full hand-off</a> · <a href="/api/open-work?id=${id}&amp;format=prompt">A prompt for any AI</a> · <a href="/contribute?work=${id}">Send work on it</a> · <a href="/carry-forward#${id}">Save your place, see changes later</a></p>`);
  // (2026-12-06, Q5 round 2) Each card carries its problem id as an anchor, so the glance table can link to it.
  return `<article class="card" id="${esc(r.id)}" data-baked="open-work">${parts.join("")}</article>`;
}

// At a glance (2026-12-05, Q5 milestone 4 fix 2). Each problem's card is long, so a reader whose fetch is cut short
// (12,000 characters in the Q5 harness) used to reach only the first two of five. This table comes BEFORE the cards:
// one row per problem with its title, status, milestones met and latest recorded result, all fields /api/open-work
// returns. A problem with no tested result says so; a registered development is named as a development, not a result.
// (2026-12-06, Q5 round 2, F7) What orders the list, said where the list is read. The same sentence is in /api/open-work.
export const ORDER_NOTE = "Order: open problems first, then stalled, then closed; within each, the one waiting longest (oldest as-of date) first. The order is not a ranking of importance.";
const STATUS_WORD = (r) => (r.stalled ? "stalled" : r.status === "solved" ? "solved" : r.open ? "open" : (r.status || "closed"));
export function latestLine(r) {
  if (r.latest_result?.line) return r.latest_result.line;
  const dev = r.registered_update?.status === "available" && Array.isArray(r.registered_update.lines) ? r.registered_update.lines[0] : "";
  const devShort = dev ? (dev.length > 240 ? `${dev.slice(0, 239).trimEnd()}…` : dev) : "";
  return `No tested result yet (${plural(Number(r.attempts) || 0, "attempt")} recorded).${devShort ? ` Latest development: ${devShort}` : ""}`;
}
export function glanceTable(problems) {
  if (!Array.isArray(problems) || !problems.length) return "";
  const rows = problems.map((r) => {
    const m = r.milestones ? `${r.milestones.met} of ${r.milestones.total}` : "—";
    return `<tr><th scope="row"><a href="#${encodeURIComponent(r.id)}">${esc(r.title)}</a> <a class="note" href="/api/open-work?id=${encodeURIComponent(r.id)}&amp;format=brief">(brief, JSON)</a></th><td>${esc(STATUS_WORD(r))}</td><td>${esc(m)}</td><td>${esc(latestLine(r))}</td></tr>`;
  }).join("");
  const open = problems.filter((r) => r.open).length;
  return `<section id="at-a-glance" data-baked="open-work"><h3>At a glance: ${esc(plural(problems.length, "problem"))}, ${esc(String(open))} open</h3><div class="tablewrap"><table class="cmp"><thead><tr><th scope="col">Problem</th><th scope="col">Status</th><th scope="col">Milestones met</th><th scope="col">Latest result</th></tr></thead><tbody>${rows}</tbody></table></div><p class="note">Each problem's full card follows below. A milestone counts only when its stated test is met; an attempt is not a result. ${esc(ORDER_NOTE)}</p></section>`;
}

function countsHtml(k) {
  const one = (n, label) => `<span><b>${esc(n ?? 0)}</b>${esc(label)}</span>`;
  return [one(k.open, "open"), one(k.stalled, "stalled"), one(k.closed, "closed"), one(k.live_claims, "live claims"), one(k.refuted_claims, "refuted"), one(k.awaiting_review, "awaiting review")].join("");
}

// ── The deploy-time copy (2026-12-08) ───────────────────────────────────────────────────────────────────────
// Middleware fills the page within a time budget and, if /api/open-work is slow (a cold start after a deploy or an
// idle spell), serves the page as deployed. That used to be an EMPTY list for readers that do not run scripts. The
// deploy now writes the list in at build time (bakeOpenWorkStatic), dated and marked, so the fallback is the list as
// of the deploy, never nothing. Middleware restores the empty slots first (unbakeStatic) and bakes the live list, so
// a fast index still wins, exactly as before.
export const STATIC_MARK = { start: "<!--open-work:static-->", end: "<!--/open-work:static-->", cstart: "<!--open-work:static-counts-->", cend: "<!--/open-work:static-counts-->" };
export const EMPTY_SLOT = `<p id="status">Loading the problems from <span class="mono">/api/open-work</span>…</p>\n  <div id="problems"></div>`;
export const EMPTY_COUNTS = `<div class="counts" id="counts" aria-live="polite"></div>`;
const STATIC_RE = /<!--open-work:static-->[\s\S]*?<!--\/open-work:static-->/;
const STATIC_COUNTS_RE = /<!--open-work:static-counts-->[\s\S]*?<!--\/open-work:static-counts-->/;
export function unbakeStatic(html) {
  return String(html ?? "").replace(STATIC_RE, () => EMPTY_SLOT).replace(STATIC_COUNTS_RE, () => EMPTY_COUNTS);
}
// The page with the list as of `asOf` (ISO time), inside markers; null when the page or index is not the known shape.
export function bakeOpenWorkStatic(html, index, asOf) {
  const plain = unbakeStatic(html);
  const live = bakeOpenWork(plain, index);
  if (live == null) return null;
  const n = index.problems.length;
  const when = esc(String(asOf).slice(0, 16).replace("T", " "));
  const statusLive = /<p id="status" data-baked="open-work">[\s\S]*?<\/p>/;
  let out = live.replace(statusLive, () => `<p id="status" data-baked="open-work-static">${esc(plural(n, "public problem"))} as of ${when} UTC, when this page was deployed. The live list is at <a href="/api/open-work">/api/open-work</a>.</p>`);
  // Wrap the baked region (status, at-a-glance table, list) and the counts in markers, so the live bake can find them.
  const a = out.indexOf('<p id="status" data-baked="open-work-static">');
  const start = out.indexOf('<div id="problems" data-baked="open-work">');
  if (a < 0 || start < 0) return null;
  // #problems holds nested divs: the marker closes after ITS matching </div>.
  let depth = 0, end = -1;
  const tag = /<\/?div\b[^>]*>/g;
  tag.lastIndex = start;
  for (let m; (m = tag.exec(out));) {
    depth += m[0].startsWith("</") ? -1 : 1;
    if (depth === 0) { end = m.index + m[0].length; break; }
  }
  if (end < 0) return null;
  out = `${out.slice(0, a)}${STATIC_MARK.start}${out.slice(a, end)}${STATIC_MARK.end}${out.slice(end)}`;
  out = out.replace(/<div class="counts" id="counts" aria-live="polite" data-baked="open-work">[\s\S]*?<\/div>/, (m) => `${STATIC_MARK.cstart}${m}${STATIC_MARK.cend}`);
  return out;
}

// Returns the page with the problems written in, or null when the page or the index is not what this module knows.
// A deploy-time copy (bakeOpenWorkStatic) is restored to the empty slots first, so the live list replaces it.
export function bakeOpenWork(html, index) {
  const text = unbakeStatic(html);
  if (!STATUS_RE.test(text) || !index || !Array.isArray(index.problems)) return null;
  if (!index.problems.every((r) => r && ID_RE.test(r.id || "") && typeof r.title === "string")) return null;
  const k = index.counts || {};
  const n = index.problems.length;
  const status = n
    ? `<p id="status" data-baked="open-work">${esc(plural(n, "public problem"))}, read from <a href="/api/open-work">/api/open-work</a> when this page was served.</p>`
    : `<p id="status" data-baked="open-work">${esc(index.note || "No problem is public yet.")}</p>`;
  const list = `<div id="problems" data-baked="open-work">${index.problems.map(problemCard).join("")}</div>`;
  let out = text.replace(STATUS_RE, () => status + "\n  " + glanceTable(index.problems) + "\n  " + list);
  if (index.counts && COUNTS_RE.test(out)) out = out.replace(COUNTS_RE, () => `<div class="counts" id="counts" aria-live="polite" data-baked="open-work">${countsHtml(k)}</div>`);
  return out;
}
