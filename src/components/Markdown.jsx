import { createElement as h, useMemo, useState } from "react";
import { T } from "../theme";
// The same parser /contribute uses for its preview, so what a writer previews is what readers see.
import { parseMarkdown, hasFormatting, headingTag, isTightItem, LINK_REL } from "../../public/markdown-lite.js";

// Contributed text, shown formatted. The stored text is never changed: when the formatting makes any difference,
// a small toggle shows the text exactly as it was sent. Everything is built as React elements from the parser's
// plain-object tree; there is no dangerouslySetInnerHTML, so raw HTML in a contribution stays text.

const mono = { fontFamily: "'IBM Plex Mono',monospace" };
const S = {
  p: { margin: "0 0 0.7em" },
  list: { margin: "0 0 0.7em", paddingLeft: "1.5em" },
  li: { margin: "0.15em 0" },
  quote: { margin: "0 0 0.7em", padding: "0.1em 0 0.1em 0.9em", borderLeft: "2px solid rgba(200,192,176,0.25)", color: "rgba(232,224,208,0.6)" },
  pre: { ...mono, margin: "0 0 0.7em", padding: "8px 10px", background: "rgba(0,0,0,0.28)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 6, overflowX: "auto", fontSize: "0.92em", whiteSpace: "pre" },
  code: { ...mono, fontSize: "0.92em", background: "rgba(255,255,255,0.05)", borderRadius: 3, padding: "0.05em 0.3em" },
  heading: { margin: "0.4em 0 0.45em", fontWeight: 600, fontSize: "1.08em", color: T.bone, lineHeight: 1.4 },
  hr: { border: 0, borderTop: "1px solid rgba(255,255,255,0.08)", margin: "0.8em 0" },
  table: { borderCollapse: "collapse", margin: "0 0 0.7em", fontSize: "0.95em", display: "block", overflowX: "auto" },
  cell: { border: "1px solid rgba(255,255,255,0.08)", padding: "3px 8px", verticalAlign: "top" },
  link: { color: T.gold },
  toggle: { all: "unset", ...mono, cursor: "pointer", fontSize: 9, color: "rgba(200,192,176,0.4)", textDecoration: "underline", textUnderlineOffset: 2 },
};

function inline(nodes, key = "i") {
  return nodes.map((n, k) => {
    const id = `${key}.${k}`;
    switch (n.type) {
      case "text": return n.text;
      case "br": return h("br", { key: id });
      case "code": return h("code", { key: id, style: S.code }, n.text);
      case "strong": case "em": case "del": return h(n.type, { key: id }, inline(n.children, id));
      case "link": return h("a", { key: id, href: n.href, rel: LINK_REL, target: n.href.startsWith("/") ? undefined : "_blank", style: S.link }, inline(n.children, id));
      default: return null;
    }
  });
}

// Inside a list item, paragraphs and nested lists sit closer together.
const IN_ITEM = { margin: "0 0 0.3em" };

function blocks(list, key = "b", inItem = false) {
  return list.map((b, k) => {
    const id = `${key}.${k}`;
    switch (b.type) {
      case "paragraph": return h("p", { key: id, style: inItem ? IN_ITEM : S.p }, inline(b.children, id));
      case "heading": return h(headingTag(b.level), { key: id, style: S.heading }, inline(b.children, id));
      case "hr": return h("hr", { key: id, style: S.hr });
      case "code": return h("pre", { key: id, style: S.pre }, h("code", null, b.text));
      case "blockquote": return h("blockquote", { key: id, style: S.quote }, blocks(b.children, id));
      case "list": return h(b.ordered ? "ol" : "ul", { key: id, start: b.ordered && b.start !== 1 ? b.start : undefined, style: inItem ? { ...S.list, ...IN_ITEM } : S.list },
        b.items.map((it, j) => h("li", { key: `${id}.${j}`, style: S.li }, isTightItem(it) ? inline(it.children[0].children, `${id}.${j}`) : blocks(it.children, `${id}.${j}`, true))));
      case "table": return h("table", { key: id, style: S.table },
        h("thead", null, h("tr", null, b.header.map((c, j) => h("th", { key: j, style: { ...S.cell, textAlign: b.align[j] || "left" } }, inline(c, `${id}.h${j}`))))),
        h("tbody", null, b.rows.map((r, ri) => h("tr", { key: ri }, r.map((c, j) => h("td", { key: j, style: { ...S.cell, textAlign: b.align[j] || undefined } }, inline(c, `${id}.${ri}.${j}`)))))));
      default: return null;
    }
  });
}

export default function Markdown({ text, style }) {
  const [raw, setRaw] = useState(false);
  const tree = useMemo(() => parseMarkdown(text), [text]);
  const formatted = hasFormatting(tree);
  return (
    <div style={style}>
      {raw || !formatted
        ? <div style={{ whiteSpace: "pre-wrap" }}>{text}</div>
        : <div className="omn-md" style={{ overflowWrap: "anywhere" }}>{blocks(tree)}</div>}
      {formatted && (
        <button type="button" onClick={() => setRaw((r) => !r)} style={S.toggle} aria-pressed={raw}
          title="The stored text is never changed; formatting is only how it is shown.">
          {raw ? "show formatted" : "show as sent"}
        </button>
      )}
    </div>
  );
}
