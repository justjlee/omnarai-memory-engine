// Markdown-lite (public/markdown-lite.js): how contributed text is shown on /contribute's preview and in the engine UI.
// It is display only; the stored text never changes. Run: node --test scripts/test-markdown-lite.mjs
//   [M1] numbered and bulleted lists, including the shapes people type (nested by 2 spaces, blank lines between items)
//   [M2] inline marks, and the marks that must NOT fire (snake_case ids, 2 * 3, code spans)
//   [M3] untrusted text: raw HTML stays text, only http(s) and same-site links become links, unsafe ones show verbatim
//   [M4] the DOM renderer builds nodes only (no innerHTML anywhere) and its output carries no live markup
//   [M5] blocks: headings, quotes, fences, rules, tables
//   [M6] no input throws, and pathological input stays fast
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseMarkdown, parseInline, renderMarkdown, safeHref, hasFormatting, toPlainText } from "../public/markdown-lite.js";

const types = (blocks) => blocks.map((b) => b.type);
const text = (nodes) => nodes.map((n) => (n.type === "text" || n.type === "code" ? n.text : n.type === "br" ? "\n" : text(n.children || []))).join("");
const itemTexts = (list) => list.items.map((it) => text(it.children[0].children));

// A minimal document: enough of the DOM API for renderMarkdown, serialized with escaping like a browser would.
function fakeDocument() {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const escAttr = (s) => esc(s).replace(/"/g, "&quot;");
  class Node {
    constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.ownerDocument = doc; this._text = null; }
    appendChild(c) { this.children.push(c); return c; }
    removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; }
    get firstChild() { return this.children[0] || null; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    set textContent(t) { this.children = [{ text: String(t) }]; }
    set innerHTML(_) { throw new Error("innerHTML used"); }
    get outerHTML() {
      const a = Object.entries(this.attrs).map(([k, v]) => ` ${k}="${escAttr(v)}"`).join("");
      const inner = this.children.map((c) => (c.tag ? c.outerHTML : esc(c.text))).join("");
      return ["br", "hr"].includes(this.tag) ? `<${this.tag}${a}>` : `<${this.tag}${a}>${inner}</${this.tag}>`;
    }
  }
  const doc = { createElement: (t) => new Node(t), createTextNode: (t) => ({ text: String(t) }) };
  return { doc, root: () => new Node("div") };
}
const html = (src) => { const { root } = fakeDocument(); const el = root(); renderMarkdown(el, src); return el.children.map((c) => c.outerHTML).join(""); };

test("[M1] numbered and bulleted lists, as people type them", () => {
  const b = parseMarkdown("Steps:\n1. first\n2. second\n3. third");
  assert.deepEqual(types(b), ["paragraph", "list"]);
  assert.equal(b[1].ordered, true);
  assert.deepEqual(itemTexts(b[1]), ["first", "second", "third"]);

  const u = parseMarkdown("- a\n* b\n+ c");
  assert.equal(u[0].ordered, false);
  assert.equal(u[0].items.length, 3);

  // Numbering that starts elsewhere keeps its start; "1)" works like "1.".
  assert.equal(parseMarkdown("4. four\n5. five")[0].start, 4);
  assert.equal(parseMarkdown("1) one\n2) two")[0].items.length, 2);

  // Blank lines between items keep one list; a paragraph after it ends the list.
  const loose = parseMarkdown("1. a\n\n2. b\n\nAfter.");
  assert.deepEqual(types(loose), ["list", "paragraph"]);
  assert.equal(loose[0].items.length, 2);

  // Nested by two spaces under a numbered item (not the strict three), and by four.
  for (const pad of ["  ", "   ", "    "]) {
    const n = parseMarkdown(`1. parent\n${pad}- child a\n${pad}- child b\n2. next`);
    assert.equal(n.length, 1, `pad ${pad.length}`);
    assert.equal(n[0].items.length, 2);
    const inner = n[0].items[0].children[1];
    assert.equal(inner.type, "list");
    assert.deepEqual(itemTexts(inner), ["child a", "child b"]);
  }

  // A wrapped line continues its item.
  assert.deepEqual(itemTexts(parseMarkdown("- one\ncontinued\n- two")[0]), ["one\ncontinued", "two"]);
  // A rule is not a list.
  assert.deepEqual(types(parseMarkdown("- - -")), ["hr"]);
  // Leading tabs nest like spaces.
  assert.equal(parseMarkdown("- a\n\t- b")[0].items[0].children[1].type, "list");
});

test("[M2] inline marks, and marks that must not fire", () => {
  const n = parseInline("**b** *i* _u_ __s__ ~~d~~ `c` ***x***");
  const kinds = n.filter((x) => x.type !== "text").map((x) => x.type);
  assert.deepEqual(kinds, ["strong", "em", "em", "strong", "del", "code", "strong"]);
  assert.equal(n.at(-1).children[0].type, "em");

  for (const plain of ["work_id and snake_case_name", "2 * 3 * 4", "OMN-FP-1796461371833-a2d853f6", "a * b", "**not closed", "_x_y", "file_name_.txt"]) {
    assert.ok(parseInline(plain).every((x) => x.type === "text"), plain);
    assert.equal(text(parseInline(plain)), plain);
  }
  // Marks inside code stay literal, and code ignores what would close an outer mark.
  assert.equal(parseInline("`a*b*c`")[0].text, "a*b*c");
  assert.equal(parseInline("*a `*` b*")[0].type, "em");
  // Backslash escapes.
  assert.equal(text(parseInline("\\*not em\\*")), "*not em*");
  assert.equal(parseInline("\\*not em\\*").length, 1);
  // Line breaks inside a paragraph are kept.
  assert.ok(parseMarkdown("line one\nline two")[0].children.some((x) => x.type === "br"));
});

test("[M3] untrusted text: HTML stays text; only safe links become links", () => {
  const evil = '<script>alert(1)</script><img src=x onerror=alert(1)> <a href="javascript:alert(1)">x</a>';
  const b = parseMarkdown(evil);
  assert.equal(text(b[0].children), evil);
  assert.ok(b[0].children.every((x) => x.type === "text"));

  for (const bad of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", " javascript:alert(1)", "data:text/html,<b>", "vbscript:x", "//evil.example", "/\\evil.example", "https://a b", "file:///etc/passwd", "mailto:x@y"]) {
    assert.equal(safeHref(bad), null, bad);
    // ("https://a b" is not link syntax at all; its bare "https://a" is autolinked like any URL in prose.)
    if (bad.includes(" ")) continue;
    const nodes = parseInline(`[click](${bad})`);
    assert.ok(nodes.every((x) => x.type !== "link"), bad);
  }
  // An unsafe link is shown exactly as written, not dropped.
  assert.equal(text(parseInline("[click](javascript:alert(1))")), "[click](javascript:alert(1))");

  for (const good of ["https://example.com/a_(b)?q=1#x", "http://x.org", "/api/footprints?id=OMN-FP-1"]) assert.equal(safeHref(good), good);
  const l = parseInline("[the record](/divergences/OMN-D1) and <https://a.org> and https://b.org/x.");
  const links = l.filter((x) => x.type === "link").map((x) => x.href);
  assert.deepEqual(links, ["/divergences/OMN-D1", "https://a.org", "https://b.org/x"]);
  // Images never load: "!" plus an ordinary link.
  const img = parseInline("![alt](https://tracker.example/p.gif)");
  assert.deepEqual(img.map((x) => x.type), ["text", "link"]);
});

test("[M4] the DOM renderer builds nodes only and emits no live markup", () => {
  const src = readFileSync(new URL("../public/markdown-lite.js", import.meta.url), "utf8");
  const jsx = readFileSync(new URL("../src/components/Markdown.jsx", import.meta.url), "utf8");
  // The header comments name the forbidden APIs; the code must not use them.
  const code = (s) => s.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
  for (const forbidden of ["innerHTML", "outerHTML", "insertAdjacentHTML", "document.write", "dangerouslySetInnerHTML", "eval(", "new Function"]) {
    assert.ok(!code(src).includes(forbidden), `markdown-lite.js uses ${forbidden}`);
    assert.ok(!code(jsx).includes(forbidden), `Markdown.jsx uses ${forbidden}`);
  }

  const out = html('1. **one** <b>raw</b>\n2. [x](javascript:alert(1)) [ok](https://e.org "t")\n\n> q\n\n```\n<script>\n```');
  assert.ok(!/<script|<b>|<img/i.test(out), out);
  assert.ok(out.includes("&lt;b&gt;raw&lt;/b&gt;"));
  assert.ok(out.includes("&lt;script&gt;"));
  assert.ok(out.includes('<a href="https://e.org" rel="nofollow noopener noreferrer ugc" target="_blank">ok</a>'), out);
  assert.ok(!/href="javascript/i.test(out));
  assert.match(out, /^<ol><li><strong>one<\/strong>/, "a one-paragraph item is tight");
  assert.ok(html("- a\n\n  more").includes("<li><p>a</p><p>more</p></li>"), "a multi-paragraph item keeps its paragraphs");
  assert.ok(out.includes("<blockquote><p>q</p></blockquote>"));
  assert.ok(html("3. c").startsWith('<ol start="3">'));
  // A contribution's "#" never outranks the page's own headings.
  assert.ok(html("# Big").startsWith("<h3>"));
  // Rendering again replaces, never appends.
  const { root } = fakeDocument(); const el = root();
  renderMarkdown(el, "a"); renderMarkdown(el, "b");
  assert.equal(el.children.length, 1);
});

test("[M5] blocks: headings, quotes, fences, rules, tables", () => {
  const b = parseMarkdown("## Title ##\n\n> quoted *em*\n> more\n\n```json\n{ \"a\": 1 }\n```\n\n---\n\n| a | b |\n|:--|--:|\n| 1 | 2 |\n| 3 |");
  assert.deepEqual(types(b), ["heading", "blockquote", "code", "hr", "table"]);
  assert.equal(b[0].level, 2);
  assert.equal(text(b[0].children), "Title");
  assert.equal(b[2].lang, "json");
  assert.equal(b[2].text, '{ "a": 1 }');
  assert.deepEqual(b[4].align, ["left", "right"]);
  assert.equal(b[4].rows.length, 2);
  assert.equal(b[4].rows[1][1].length, 0, "a short row is padded, not shifted");
  // "#hashtag" and "#1" are not headings; an unclosed fence runs to the end without throwing.
  assert.equal(parseMarkdown("#hashtag")[0].type, "paragraph");
  assert.equal(parseMarkdown("#1 priority")[0].type, "paragraph");
  assert.equal(parseMarkdown("```\nnever closed")[0].text, "never closed");
  // A pipe in prose does not make a table.
  assert.deepEqual(types(parseMarkdown("a | b\n---")), ["paragraph", "hr"]);
});

test("[M6] no input throws; pathological input stays fast", () => {
  const alphabet = ["*", "_", "~", "`", "[", "]", "(", ")", "<", ">", "#", "-", "1.", "|", "\\", "\n", " ", "a", "http://", "!", "\t", ">", "```"];
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let k = 0; k < 2000; k++) {
    let s = ""; const n = Math.floor(rand() * 80);
    for (let j = 0; j < n; j++) s += alphabet[Math.floor(rand() * alphabet.length)];
    assert.doesNotThrow(() => { html(s); toPlainText(parseMarkdown(s)); hasFormatting(parseMarkdown(s)); }, JSON.stringify(s));
  }
  for (const s of ["*a".repeat(4000), "_a ".repeat(2700), "[".repeat(8000), "`".repeat(8000), "**".repeat(4000), "> ".repeat(4000), "- ".repeat(4000), "  ".repeat(100) + "- x\n".repeat(1500), "[a](".repeat(2000), "~~a".repeat(2600)]) {
    const t0 = performance.now();
    html(s);
    const ms = performance.now() - t0;
    assert.ok(ms < 500, `${JSON.stringify(s.slice(0, 12))}… took ${ms.toFixed(0)} ms`);
  }
  assert.deepEqual(parseMarkdown(""), []);
  assert.deepEqual(parseMarkdown(null), []);
});

test("[M7] readers' helpers", () => {
  assert.equal(hasFormatting(parseMarkdown("plain\ntext\n\nparagraphs")), false);
  assert.equal(hasFormatting(parseMarkdown("1. a")), true);
  assert.equal(hasFormatting(parseMarkdown("a **b**")), true);
  assert.equal(toPlainText(parseMarkdown("1. a **b**\n2. c\n\n- d")), "1. a b 2. c • d");
});
