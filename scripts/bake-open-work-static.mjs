#!/usr/bin/env node
// Write the current Open Work list into the DEPLOYED /open-work page (2026-12-08), dated and marked, so a reader that does
// not run scripts never gets an empty list when the live fill-in (middleware.js) is too slow, e.g. on a cold start.
// The live fill-in still replaces this copy whenever /api/open-work answers in time. Fail-open: any problem leaves the
// file untouched and exits 0 with a warning, so a deploy is never blocked by it.
//
//   node scripts/bake-open-work-static.mjs .vercel/output/static/open-work.html [--engine https://engine.omnarai.org]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { bakeOpenWorkStatic } from "../api/_open-work-bake.js";

const [file] = process.argv.slice(2).filter((a) => !a.startsWith("--") && !/^https?:/.test(a));
const i = process.argv.indexOf("--engine");
const ENGINE = (i > -1 ? process.argv[i + 1] : "https://engine.omnarai.org").replace(/\/$/, "");
const warn = (m) => { console.log(`   ⚠ open-work static copy not written: ${m} (the page ships as before)`); process.exit(0); };
if (!file || !existsSync(file)) warn(`no page at ${file}`);
let index;
for (let attempt = 1; attempt <= 3 && !index; attempt++) {
  try {
    const r = await fetch(`${ENGINE}/api/open-work`, { headers: { accept: "application/json", "x-omnarai-self": "1" }, signal: AbortSignal.timeout(20000) });
    if (r.ok) index = await r.json();
  } catch { /* retry */ }
}
if (!index) warn(`${ENGINE}/api/open-work did not answer`);
const out = bakeOpenWorkStatic(readFileSync(file, "utf8"), index, new Date().toISOString());
if (out == null) warn("the page or the index is not the shape the bake knows");
writeFileSync(file, out);
console.log(`>> /open-work carries ${index.problems.length} problem(s) as of now for readers without scripts (${file})`);
