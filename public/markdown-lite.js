// Markdown-lite (2026-12-06): how contributed text is SHOWN, never how it is stored. A contribution stays the exact
// string that was sent; this only turns it into structure for display: paragraphs and line breaks, numbered and
// bulleted lists (nested by indentation), headings, > quotes, fenced code, rules, simple pipe tables, and inline
// **bold**, *italic*, ~~struck~~, `code` and links.
//
// Contributed text is untrusted, so there is no HTML path through this file:
//   - parseMarkdown() returns plain objects whose only payloads are strings; raw HTML in the text stays text.
//   - renderMarkdown() builds DOM nodes with createElement / textContent, never innerHTML.
//   - A link becomes a link only for http(s) URLs and same-site paths ("/..."); anything else (javascript:, data:,
//     protocol-relative //host) is shown as the literal text that was written, so nothing is hidden or dropped.
//   - Images are never loaded: ![alt](url) renders as "!" followed by an ordinary link.
//
// Used by /contribute (browser, ES module) and by the engine UI (src/components/Markdown.jsx imports this file).
// Keep it dependency-free. Tests: scripts/test-markdown-lite.mjs.

const MAX_BLOCK_DEPTH = 8;
const MAX_INLINE_DEPTH = 16;

// ── Blocks ────────────────────────────────────────────────────────────────────────────────────────────────────────

export function parseMarkdown(src) {
  const text = String(src ?? "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n").map(expandTabs);
  return parseBlocks(lines, 0);
}

function expandTabs(line) {
  // Leading tabs only; a tab inside the text is the writer's and stays.
  const m = /^[ \t]+/.exec(line);
  if (!m || !m[0].includes("\t")) return line;
  let col = 0;
  for (const ch of m[0]) col = ch === "\t" ? col + 4 - (col % 4) : col + 1;
  return " ".repeat(col) + line.slice(m[0].length);
}

const indentOf = (line) => /^ */.exec(line)[0].length;
const isBlank = (line) => !line.trim();

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)[^`]*$/;
const HR_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const QUOTE_RE = /^ {0,3}> ?/;
const LIST_RE = /^( {0,3})([-*+]|\d{1,9}[.)])( +|$)(.*)$/;
const TABLE_SEP_RE = /^ *\|? *:?-+:? *(?:\| *:?-+:? *)*\|? *$/;

function listMarker(line) {
  const m = LIST_RE.exec(line);
  if (!m) return null;
  // "-" alone on a line is a rule or an empty item; "---" is a rule, caught before lists are tried.
  const ordered = /\d/.test(m[2]);
  const spaces = m[3].length;
  return {
    indent: m[1].length,
    marker: m[2],
    ordered,
    start: ordered ? parseInt(m[2], 10) : null,
    // Content starts after the marker and its space(s); more than 4 spaces means 1 space plus indented content.
    contentIndent: m[1].length + m[2].length + (spaces === 0 ? 1 : spaces > 4 ? 1 : spaces),
    rest: spaces > 4 ? " ".repeat(spaces - 1) + m[4] : m[4],
  };
}

function isTableStart(lines, i) {
  return i + 1 < lines.length && lines[i].includes("|") && lines[i + 1].includes("-") && TABLE_SEP_RE.test(lines[i + 1])
    && (lines[i + 1].includes("|") || splitRow(lines[i]).length === 1)
    && splitRow(lines[i]).length === splitRow(lines[i + 1]).length;
}

function startsBlock(lines, i) {
  const l = lines[i];
  return FENCE_RE.test(l) || HR_RE.test(l) || HEADING_RE.test(l) || QUOTE_RE.test(l) || !!listMarker(l) || isTableStart(lines, i);
}

function parseBlocks(lines, depth) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) { i++; continue; }

    if (depth >= MAX_BLOCK_DEPTH) {
      // Too deep to keep nesting: the rest is shown as text, line breaks kept.
      out.push({ type: "paragraph", children: parseInline(lines.slice(i).join("\n").trim()) });
      break;
    }

    let m = FENCE_RE.exec(line);
    if (m) {
      const ch = m[1][0], len = m[1].length;
      const close = new RegExp(`^ {0,3}\\${ch}{${len},}[ \\t]*$`);
      const body = [];
      i++;
      while (i < lines.length && !close.test(lines[i])) body.push(lines[i++]);
      if (i < lines.length) i++;
      out.push({ type: "code", lang: m[2] || null, text: body.join("\n") });
      continue;
    }

    if (HR_RE.test(line)) { out.push({ type: "hr" }); i++; continue; }

    m = HEADING_RE.exec(line);
    if (m) { out.push({ type: "heading", level: m[1].length, children: parseInline(m[2] || "") }); i++; continue; }

    if (QUOTE_RE.test(line)) {
      const inner = [];
      while (i < lines.length && QUOTE_RE.test(lines[i])) inner.push(lines[i++].replace(QUOTE_RE, ""));
      out.push({ type: "blockquote", children: parseBlocks(inner, depth + 1) });
      continue;
    }

    if (isTableStart(lines, i)) {
      const header = splitRow(lines[i]);
      const align = splitRow(lines[i + 1]).map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : null));
      i += 2;
      const rows = [];
      while (i < lines.length && !isBlank(lines[i]) && lines[i].includes("|")) {
        const cells = splitRow(lines[i++]);
        rows.push(header.map((_, k) => parseInline(cells[k] ?? "")));
      }
      out.push({ type: "table", align, header: header.map((c) => parseInline(c)), rows });
      continue;
    }

    const lm = listMarker(line);
    if (lm) { i = parseList(lines, i, lm, depth, out); continue; }

    // Paragraph: runs until a blank line or the start of another block. Single line breaks are kept.
    const para = [line.trim()];
    i++;
    while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines, i)) para.push(lines[i++].trim());
    out.push({ type: "paragraph", children: parseInline(para.join("\n")) });
  }
  return out;
}

function parseList(lines, i, first, depth, out) {
  const list = { type: "list", ordered: first.ordered, start: first.ordered ? first.start : null, items: [] };
  while (i < lines.length) {
    const lm = listMarker(lines[i]);
    if (!lm || lm.ordered !== first.ordered || lm.indent > first.indent + 3 || HR_RE.test(lines[i])) break;
    const itemLines = [lm.rest];
    i++;
    while (i < lines.length) {
      const l = lines[i];
      if (isBlank(l)) {
        let j = i;
        while (j < lines.length && isBlank(lines[j])) j++;
        if (j < lines.length && indentOf(lines[j]) >= lm.contentIndent) { while (i < j) { itemLines.push(""); i++; } continue; }
        break;
      }
      const ind = indentOf(l);
      // Indented far enough, or a nested marker indented past this item's own marker (people nest "1." items with
      // two spaces as often as three), belongs to this item.
      if (ind >= lm.contentIndent || (ind > lm.indent && listMarker(l))) { itemLines.push(l.slice(Math.min(ind, lm.contentIndent))); i++; continue; }
      if (!startsBlock(lines, i)) { itemLines.push(l.trim()); i++; continue; }
      break;
    }
    list.items.push({ children: parseBlocks(itemLines, depth + 1) });
    // Blank lines between items keep the list going when the next item is of the same kind.
    let j = i;
    while (j < lines.length && isBlank(lines[j])) j++;
    const next = j < lines.length ? listMarker(lines[j]) : null;
    if (j > i && next && next.ordered === first.ordered && next.indent <= first.indent + 3 && !HR_RE.test(lines[j])) i = j;
  }
  out.push(list);
  return i;
}

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells = [];
  let cur = "";
  for (let k = 0; k < s.length; k++) {
    if (s[k] === "\\" && s[k + 1] === "|") { cur += "|"; k++; continue; }
    if (s[k] === "|") { cells.push(cur.trim()); cur = ""; continue; }
    cur += s[k];
  }
  cells.push(cur.trim());
  return cells;
}

// ── Inline ────────────────────────────────────────────────────────────────────────────────────────────────────────

const PUNCT = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
const isSpace = (c) => c === undefined || /\s/.test(c);
const isWordChar = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

export function safeHref(url) {
  const u = String(url ?? "").trim();
  if (/^https?:\/\/[^\s<>"'`\\]+$/i.test(u)) return u;
  if (/^\/(?![/\\])[^\s<>"'`\\]*$/.test(u)) return u;
  return null;
}

export function parseInline(src, depth = 0) {
  const s = String(src ?? "");
  const out = [];
  let buf = "";
  const flush = () => { if (buf) { out.push({ type: "text", text: buf }); buf = ""; } };
  const push = (node) => { flush(); out.push(node); };
  // Once a search for a closing delimiter of a kind fails from position p, it fails from every later position too.
  const failed = new Set();
  let i = 0;
  while (i < s.length) {
    const c = s[i];

    if (c === "\\" && i + 1 < s.length && PUNCT.includes(s[i + 1])) { buf += s[i + 1]; i += 2; continue; }
    if (c === "\n") { push({ type: "br" }); i++; continue; }

    if (c === "`") {
      const run = runLength(s, i, "`");
      const end = findCodeClose(s, i + run, run);
      if (end < 0) { buf += "`".repeat(run); i += run; continue; }
      let code = s.slice(i + run, end).replace(/\n/g, " ");
      if (code.length > 2 && code.startsWith(" ") && code.endsWith(" ") && code.trim()) code = code.slice(1, -1);
      push({ type: "code", text: code });
      i = end + run;
      continue;
    }

    if (c === "[" && depth < MAX_INLINE_DEPTH) {
      const link = parseLink(s, i);
      if (link) {
        const href = safeHref(link.url);
        if (href) push({ type: "link", href, children: parseInline(link.label, depth + 1) });
        else buf += s.slice(i, link.end); // shown exactly as written; never a live link
        i = link.end;
        continue;
      }
    }

    if (c === "<") {
      const m = /^<(https?:\/\/[^\s<>]+)>/i.exec(s.slice(i));
      if (m && safeHref(m[1])) { push({ type: "link", href: m[1], children: [{ type: "text", text: m[1] }] }); i += m[0].length; continue; }
    }

    if ((c === "h" || c === "H") && !isWordChar(s[i - 1])) {
      const m = /^https?:\/\/[^\s<>"'`]+/i.exec(s.slice(i));
      if (m) {
        let url = m[0];
        // Sentence punctuation after a URL is not part of it; neither is an unbalanced closing parenthesis.
        while (/[.,;:!?*_~'"]$/.test(url)) url = url.slice(0, -1);
        while (url.endsWith(")") && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length) url = url.slice(0, -1);
        if (safeHref(url) && url.length > url.indexOf("//") + 2) { push({ type: "link", href: url, children: [{ type: "text", text: url }] }); i += url.length; continue; }
      }
    }

    if ((c === "*" || c === "_" || c === "~") && depth < MAX_INLINE_DEPTH) {
      const run = runLength(s, i, c);
      const node = c === "~" ? (run === 2 ? tryDelim(s, i, c, 2, "del", depth, failed) : null)
        : run >= 3 ? tryDelim(s, i, c, 3, "strong-em", depth, failed)
        : run === 2 ? tryDelim(s, i, c, 2, "strong", depth, failed)
        : tryDelim(s, i, c, 1, "em", depth, failed);
      if (node) { push(node.node); i = node.end; continue; }
      buf += c.repeat(run);
      i += run;
      continue;
    }

    buf += c;
    i++;
  }
  flush();
  return out;
}

function runLength(s, i, c) { let n = 0; while (s[i + n] === c) n++; return n; }

function findCodeClose(s, from, run) {
  let j = from;
  while (j < s.length) {
    const k = s.indexOf("`", j);
    if (k < 0) return -1;
    const r = runLength(s, k, "`");
    if (r === run) return k;
    j = k + r;
  }
  return -1;
}

function parseLink(s, i) {
  // [label](url) or [label](url "title"); brackets in the label may nest one level.
  let depth = 0, j = i;
  for (; j < s.length; j++) {
    if (s[j] === "\\") { j++; continue; }
    if (s[j] === "\n" && s[j + 1] === "\n") return null;
    if (s[j] === "[") depth++;
    else if (s[j] === "]" && --depth === 0) break;
  }
  if (j >= s.length || s[j + 1] !== "(") return null;
  const m = /^\(\s*(<[^<>\n]*>|[^\s()<>]*(?:\([^\s()<>]*\)[^\s()<>]*)*)(?:\s+("[^"\n]*"|'[^'\n]*'))?\s*\)/.exec(s.slice(j + 1));
  if (!m) return null;
  let url = m[1];
  if (url.startsWith("<")) url = url.slice(1, -1);
  return { label: s.slice(i + 1, j), url, end: j + 1 + m[0].length };
}

function tryDelim(s, i, c, n, kind, depth, failed) {
  const key = c + n;
  if (failed.has(key)) return null;
  const after = s[i + n];
  if (isSpace(after)) return null;
  if (c === "_" && isWordChar(s[i - 1])) return null; // snake_case and ids like work_id stay as written
  let j = i + n;
  while (j < s.length) {
    const ch = s[j];
    if (ch === "`") { const r = runLength(s, j, "`"); const e = findCodeClose(s, j + r, r); j = e < 0 ? j + r : e + r; continue; }
    if (ch === "\\") { j += 2; continue; }
    if (ch === "\n" && s[j + 1] === "\n") break;
    if (ch === c) {
      const r = runLength(s, j, c);
      const fits = n === 3 ? r >= 3 : r === n;
      if (fits && j > i + n && !isSpace(s[j - 1]) && !(c === "_" && isWordChar(s[j + r]))) {
        const inner = s.slice(i + n, j);
        const kids = parseInline(inner, depth + 1);
        const node = kind === "strong-em" ? { type: "strong", children: [{ type: "em", children: kids }] } : { type: kind, children: kids };
        return { node, end: j + n };
      }
      j += r;
      continue;
    }
    j++;
  }
  failed.add(key);
  return null;
}

// ── Helpers for readers ───────────────────────────────────────────────────────────────────────────────────────────

// True when the text uses any structure beyond plain paragraphs and line breaks, i.e. when "formatted" and "as sent"
// would look different.
export function hasFormatting(blocks) {
  const inl = (nodes) => nodes.some((n) => n.type !== "text" && n.type !== "br");
  return blocks.some((b) => b.type !== "paragraph" || inl(b.children));
}

// A one-line plain reading (for previews and clipped summaries): marks removed, list items numbered or bulleted.
export function toPlainText(blocks) {
  const inl = (nodes) => nodes.map((n) => (n.type === "text" || n.type === "code" ? n.text : n.type === "br" ? " " : inl(n.children || []))).join("");
  const blk = (b) => {
    switch (b.type) {
      case "paragraph": case "heading": return inl(b.children);
      case "code": return b.text;
      case "hr": return "";
      case "blockquote": return b.children.map(blk).filter(Boolean).join(" ");
      case "list": return b.items.map((it, k) => `${b.ordered ? `${(b.start ?? 1) + k}.` : "•"} ${it.children.map(blk).filter(Boolean).join(" ")}`).join(" ");
      case "table": return [b.header, ...b.rows].map((r) => r.map(inl).join(" | ")).join(" ");
      default: return "";
    }
  };
  return blocks.map(blk).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

// ── DOM renderer (browser pages) ──────────────────────────────────────────────────────────────────────────────────

export const isTightItem = (item) => item.children.length === 1 && item.children[0].type === "paragraph";
export const LINK_REL = "nofollow noopener noreferrer ugc";
export const headingTag = (level) => `h${Math.min(6, level + 2)}`; // a contribution's "#" never outranks the page's own headings

export function renderMarkdown(target, src) {
  const doc = target.ownerDocument;
  while (target.firstChild) target.removeChild(target.firstChild);
  const blocks = parseMarkdown(src);
  appendBlocks(doc, target, blocks);
  return blocks;
}

function appendBlocks(doc, parent, blocks) {
  for (const b of blocks) {
    let el;
    switch (b.type) {
      case "paragraph": el = doc.createElement("p"); appendInline(doc, el, b.children); break;
      case "heading": el = doc.createElement(headingTag(b.level)); appendInline(doc, el, b.children); break;
      case "hr": el = doc.createElement("hr"); break;
      case "code": {
        el = doc.createElement("pre");
        const code = doc.createElement("code");
        code.textContent = b.text;
        el.appendChild(code);
        break;
      }
      case "blockquote": el = doc.createElement("blockquote"); appendBlocks(doc, el, b.children); break;
      case "list": {
        el = doc.createElement(b.ordered ? "ol" : "ul");
        if (b.ordered && b.start !== 1) el.setAttribute("start", String(b.start));
        for (const it of b.items) {
          const li = doc.createElement("li");
          // An item that is one paragraph is shown tight, without paragraph spacing.
          if (isTightItem(it)) appendInline(doc, li, it.children[0].children); else appendBlocks(doc, li, it.children);
          el.appendChild(li);
        }
        break;
      }
      case "table": {
        el = doc.createElement("table");
        const thead = doc.createElement("thead"), tbody = doc.createElement("tbody"), hr = doc.createElement("tr");
        b.header.forEach((cell, k) => hr.appendChild(tableCell(doc, "th", cell, b.align[k])));
        thead.appendChild(hr);
        for (const row of b.rows) { const tr = doc.createElement("tr"); row.forEach((cell, k) => tr.appendChild(tableCell(doc, "td", cell, b.align[k]))); tbody.appendChild(tr); }
        el.appendChild(thead); el.appendChild(tbody);
        break;
      }
      default: continue;
    }
    parent.appendChild(el);
  }
}

function tableCell(doc, tag, children, align) {
  const td = doc.createElement(tag);
  if (align) td.setAttribute("style", `text-align:${align}`);
  appendInline(doc, td, children);
  return td;
}

function appendInline(doc, parent, nodes) {
  for (const n of nodes) {
    if (n.type === "text") { parent.appendChild(doc.createTextNode(n.text)); continue; }
    if (n.type === "br") { parent.appendChild(doc.createElement("br")); continue; }
    if (n.type === "code") { const c = doc.createElement("code"); c.textContent = n.text; parent.appendChild(c); continue; }
    let el;
    if (n.type === "link") {
      el = doc.createElement("a");
      el.setAttribute("href", n.href);
      el.setAttribute("rel", LINK_REL);
      if (!n.href.startsWith("/")) el.setAttribute("target", "_blank");
    } else if (n.type === "strong" || n.type === "em" || n.type === "del") el = doc.createElement(n.type);
    else continue;
    appendInline(doc, el, n.children);
    parent.appendChild(el);
  }
}
