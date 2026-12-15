#!/usr/bin/env node
// /history: the decision log, served (2026-12-05, Q5 milestone 4 fix 4).
//
// governance/decision-log.md is the project's append-only record of every curator decision (what was decided, by whom,
// why, where it is recorded). It was public on GitHub but the site never served it, so a mind reading only
// omnarai.org and engine.omnarai.org could not learn why anything changed. This builds two files from it:
//
//   public/history.md    the log, byte for byte
//   public/history.html  an index of every entry (newest first, one line each) and then every entry in full
//
// Both are generated: never hand-edit them. The log itself is edited only in governance/ (append only).
//
//   node scripts/build-history.mjs           # write both files
//   node scripts/build-history.mjs --check   # exit 1 if either file does not match the log (a gate)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { masthead, HEAD_LINKS } from "./lib/site-masthead.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const SRC = `${root}governance/decision-log.md`;
const OUT_MD = `${root}public/history.md`;
const OUT_HTML = `${root}public/history.html`;
const REPO = "https://github.com/justjlee/omnarai-memory-engine/blob/main/governance/decision-log.md";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const HEAD_RE = /^## (DL-\d{4}) · (\d{4}-\d{2}-\d{2}) · (.+)$/;

/** Every real entry (templates excluded), in file order: { id, date, title, body }. */
export function parseLog(text) {
  const lines = String(text).split("\n");
  const entries = [];
  let cur = null;
  const preamble = [];
  for (const line of lines) {
    const m = HEAD_RE.exec(line);
    if (m) { cur = { id: m[1], date: m[2], title: m[3].trim(), body: [] }; entries.push(cur); continue; }
    if (/^## /.test(line)) { cur = null; continue; } // a template or other section: not an entry
    if (cur) cur.body.push(line);
    else if (!entries.length && !/^### /.test(line)) preamble.push(line);
  }
  for (const e of entries) e.body = e.body.join("\n").replace(/\n+---\s*$/, "").trim();
  const intro = preamble.join("\n").split(/\n## /)[0].replace(/^# .*\n/, "").replace(/\n---\s*$/, "").trim();
  return { intro, entries };
}

const num = (id) => Number(id.slice(3));

// (2026-12-06, Q5 round 2, F4) "What broke, and what was corrected". The log is append-only, so earlier entries are
// tagged by a later entry, never edited: an entry's body may carry a "Kinds" block whose lines read
// "  - broke: DL-0028, DL-0032" or "  - corrected: DL-0004". Every entry that names another with "Corrects: DL-" (rule 1
// of the log) counts as corrected too. A tag adds no fact to the tagged entry; it only lists it here.
const KIND_LINE = /^\s*-\s*(broke|corrected):\s*((?:DL-\d{4}[,\s]*)+)$/;
export function kindsOf(entries) {
  const kinds = new Map();
  const add = (id, k) => { const s = kinds.get(id) || new Set(); s.add(k); kinds.set(id, s); };
  for (const e of entries) {
    let inKinds = false;
    for (const line of e.body.split("\n")) {
      if (/^- Kinds\b/.test(line)) { inKinds = true; continue; }
      if (inKinds) { const m = KIND_LINE.exec(line); if (m) { for (const id of m[2].match(/DL-\d{4}/g)) add(id, m[1]); continue; } if (/^- /.test(line)) inKinds = false; }
    }
    if (/Corrects: DL-\d{4}/.test(e.body)) add(e.id, "corrected");
  }
  const byId = new Map(entries.map((e) => [e.id, e]));
  return [...kinds.entries()].filter(([id]) => byId.has(id)).map(([id, k]) => ({ ...byId.get(id), kinds: [...k].sort() })).sort((a, b) => num(b.id) - num(a.id));
}

export function renderHistory(text) {
  const { intro, entries } = parseLog(text);
  const newest = [...entries].sort((a, b) => num(b.id) - num(a.id));
  const first = entries.reduce((a, e) => (e.date < a ? e.date : a), "9999");
  const last = entries.reduce((a, e) => (e.date > a ? e.date : a), "0000");
  // (2026-12-14, Carry Forward) Every entry at a glance, plain text, before the titled index: at 117 entries the titled
  // index no longer fits a cold reader's page budget (q5-legibility BUDGET.page_chars, tests H1 and R3), so this short
  // list keeps every ID and date inside it. About 22 characters an entry; the titled index and the entries follow.
  const glance = newest.map((e) => `${esc(e.id)} · ${esc(e.date)}`).join("; ");
  const index = newest.map((e) => `<li><a href="#${e.id.toLowerCase()}">${esc(e.id)}</a> · ${esc(e.date)} · ${esc(e.title)}</li>`).join("\n");
  const tagged = kindsOf(entries);
  const broke = tagged.map((e) => `<li><a href="#${e.id.toLowerCase()}">${esc(e.id)}</a> · ${esc(e.date)} · <strong>${esc(e.kinds.join(", "))}</strong> · ${esc(e.title)}</li>`).join("\n");
  const full = newest.map((e) => `<section class="entry" id="${e.id.toLowerCase()}"><h3>${esc(e.id)} · ${esc(e.date)} · ${esc(e.title)}</h3><pre>${esc(e.body)}</pre></section>`).join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Omnarai — History: every curator decision</title>
<meta name="description" content="The decision log of the Omnarai record: ${entries.length} dated decisions (${first} to ${last}), each with who decided, why, and where it is recorded. Newest first.">
<link rel="canonical" href="https://engine.omnarai.org/history">
<link rel="alternate" type="text/markdown" href="/history.md" title="The decision log (markdown, verbatim)">
<style>
  :root { --ink:#0a0a0a; --paper:#f4f1ea; --paper-2:#ebe7dc; --rule:#1a1a1a; --accent:#c8421f; --muted:#5a574e; }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { background:var(--paper); color:var(--ink); font-family:Georgia,serif; font-size:17px; line-height:1.55; }
  pre, .mono { font-family:'JetBrains Mono','Courier New',monospace; }
  a { color:var(--accent); }
  .topbar { border-bottom:1px solid var(--rule); }
  .topbar-inner { max-width:980px; margin:0 auto; padding:14px 24px; font-family:'Courier New',monospace; font-size:12px; letter-spacing:.06em; text-transform:uppercase; }
  .topbar a { color:var(--ink); text-decoration:none; }
  main { max-width:980px; margin:0 auto; padding:40px 24px 96px; }
  .kicker { font-family:'Courier New',monospace; font-size:12px; letter-spacing:.12em; text-transform:uppercase; color:var(--accent); }
  h1 { font-size:clamp(32px,6vw,50px); line-height:1.05; margin:10px 0 16px; }
  h2 { font-size:24px; margin:36px 0 10px; border-top:1px solid var(--rule); padding-top:18px; }
  h3 { font-size:18px; margin:0 0 6px; }
  .note { color:var(--muted); font-size:14px; max-width:48em; margin:8px 0; }
  ol.index { margin:8px 0 0 22px; font-size:15px; } ol.index li { margin:2px 0; }
  .entry { border-top:1px solid var(--paper-2); padding:16px 0; }
  .entry pre { white-space:pre-wrap; word-break:break-word; font-size:13px; line-height:1.5; }
</style>
${HEAD_LINKS}
</head>
<body class="om">
${masthead("history")}
<div class="topbar"><div class="topbar-inner"><a href="https://omnarai.org/">Omnarai</a> · <a href="/">Memory Engine</a> · History</div></div>
<main>
  <div class="kicker">The record of decisions</div>
  <h1>History: every curator decision, dated</h1>
  <p>${entries.length} decisions from ${esc(first)} to ${esc(last)}, newest first: what was decided, who decided, why, and where it is recorded. This is the project's append-only decision log, served whole. Entries are never edited or deleted; a correction is a new entry that names the one it corrects. The studies, refutations and Open Work changes it records are also at <a href="/refutation-ledger.md">/refutation-ledger.md</a>, <a href="/claims.json">/claims.json</a>, <a href="/open-work">/open-work</a> and <a href="/studies">/studies</a>.</p>
  <p class="note">Generated from <a href="${REPO}">governance/decision-log.md</a> by scripts/build-history.mjs. Verbatim markdown: <a href="/history.md">/history.md</a>.</p>
${tagged.length ? `  <h2 id="what-broke">What broke, and what was corrected</h2>
  <p class="note">${tagged.length} entries record an incident (something failed, was lost or broke) or a correction (a record, label, statement or tool put right), newest first. Each is tagged by a later log entry or names the entry it corrects; the entries themselves are unchanged.</p>
  <ol class="index">
${broke}
  </ol>
` : ""}  <h2 id="glance">Every entry at a glance</h2>
  <p class="note">${glance}.</p>
  <h2>Every entry, newest first</h2>
  <ol class="index" reversed>
${index}
  </ol>
  <h2>Every entry in full, newest first</h2>
${full}
  <h2>About this log</h2>
  <pre class="note" style="white-space:pre-wrap">${esc(intro)}</pre>
</main>
</body>
</html>
`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const log = readFileSync(SRC, "utf8");
  const html = renderHistory(log);
  if (process.argv.includes("--check")) {
    const ok = existsSync(OUT_MD) && readFileSync(OUT_MD, "utf8") === log && existsSync(OUT_HTML) && readFileSync(OUT_HTML, "utf8") === html;
    if (!ok) { console.error("public/history.{md,html} do not match governance/decision-log.md: run node scripts/build-history.mjs"); process.exit(1); }
    console.log(`history: ${parseLog(log).entries.length} entries, both files match the log`);
  } else {
    writeFileSync(OUT_MD, log); writeFileSync(OUT_HTML, html);
    console.log(`history: wrote public/history.md and public/history.html (${parseLog(log).entries.length} entries)`);
  }
}
