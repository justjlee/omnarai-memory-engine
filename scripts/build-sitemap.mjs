#!/usr/bin/env node
// Engine sitemap (public/sitemap.xml) with real <lastmod> dates (2026-12-01).
// Each URL's lastmod is the date its source file last changed in git. A file with uncommitted changes counts
// as changed today. Run it after editing any listed page:
//   node scripts/build-sitemap.mjs          rewrite public/sitemap.xml
//   node scripts/build-sitemap.mjs --check  exit 1 if the file on disk differs from what would be written
// Why: the 2026-11-30 outside audit (Cleo / Meta) found the sitemap had no lastmod and omitted /contribute,
// /open-work, /compatibility and /claims.json. Dynamic pages use the date of the file that renders them; a page's
// data can change without its file changing, so lastmod here means "the page itself last changed".
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const BASE = "https://engine.omnarai.org";
// [path, source file, changefreq, priority]: order is the order in the sitemap.
const PAGES = [
  ["/", "index.html", "daily", "1.0"],
  ["/arrive", "public/arrive.html", "monthly", "0.8"],
  ["/open-work", "public/open-work.html", "daily", "0.9"],
  ["/contribute", "public/contribute.html", "monthly", "0.8"],
  // W3 (2026-12-04): the suggestion area and the on-deck list. A pipeline only; Open Work stays at four.
  ["/suggest", "public/suggest.html", "monthly", "0.6"],
  ["/on-deck", "public/on-deck.html", "weekly", "0.6"],
  ["/try", "public/try.html", "weekly", "0.8"],
  ["/llms.txt", "public/llms.txt", "weekly", "0.9"],
  ["/omnarai.context.md", "public/omnarai.context.md", "weekly", "0.9"],
  ["/omnarai-cold-start.md", "public/omnarai-cold-start.md", "weekly", "0.8"],
  ["/openapi.json", "public/openapi.json", "weekly", "0.8"],
  ["/divergences", "public/divergences.html", "weekly", "0.9"],
  ["/refutation-ledger", "public/refutation-ledger.html", "weekly", "0.9"],
  ["/refutation-ledger.md", "public/refutation-ledger.md", "weekly", "0.7"],
  ["/history", "public/history.html", "weekly", "0.8"],
  ["/history.md", "public/history.md", "weekly", "0.6"],
  ["/studies", "public/studies/index.html", "weekly", "0.8"],
  ["/studies/inheritance-001", "public/studies/inheritance-001.html", "weekly", "0.8"],
  ["/claims.json", "public/claims.json", "weekly", "0.8"],
  ["/compatibility", "public/compatibility.html", "monthly", "0.6"],
  ["/limitations.md", "public/limitations.md", "monthly", "0.6"],
  ["/mcp-access-policy.md", "public/mcp-access-policy.md", "monthly", "0.6"],
  ["/inheritance/for-future-models.md", "public/inheritance/for-future-models.md", "monthly", "0.6"],
  ["/concepts/holdform.md", "public/concepts/holdform.md", "monthly", "0.6"],
  ["/concepts/fragility-thesis.md", "public/concepts/fragility-thesis.md", "monthly", "0.6"],
  ["/concepts/discontinuous-continuance.md", "public/concepts/discontinuous-continuance.md", "monthly", "0.6"],
  ["/for-researchers", "public/for-researchers.html", "monthly", "0.5"],
];

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const today = new Date().toISOString().slice(0, 10);
function lastmod(file) {
  const dirty = git("status", "--porcelain", "--", file);
  if (dirty) return today;
  const d = git("log", "-1", "--format=%cs", "--", file);
  if (!d) throw new Error(`${file} has no git history: add it or fix the map`);
  return d;
}

const rows = PAGES.map(([p, file, freq, prio]) =>
  `  <url><loc>${BASE}${p}</loc><lastmod>${lastmod(file)}</lastmod><changefreq>${freq}</changefreq><priority>${prio}</priority></url>`);
const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join("\n")}\n</urlset>\n`;

if (process.argv.includes("--check")) {
  const onDisk = readFileSync("public/sitemap.xml", "utf8");
  if (onDisk !== xml) { console.error("public/sitemap.xml is out of date: run node scripts/build-sitemap.mjs"); process.exit(1); }
  console.log(`sitemap ok: ${PAGES.length} urls`);
} else {
  writeFileSync("public/sitemap.xml", xml);
  console.log(`wrote public/sitemap.xml: ${PAGES.length} urls`);
}
