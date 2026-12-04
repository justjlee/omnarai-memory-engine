// Guardrails with a mechanism (2026-12-03, from the Existence Proof handoff's GUARDRAILS.md: "a principle without a
// test is a preference"). Static checks over what the site serves. Each failure names the file and the words.
//   node --test scripts/test-guardrails.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
function files(dir, exts, out = []) {
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = join(dir, name);
    const st = statSync(join(ROOT, rel));
    if (st.isDirectory()) { if (!/node_modules|data|audio|images|media/.test(name)) files(rel, exts, out); }
    else if (exts.some((e) => name.endsWith(e))) out.push(rel);
  }
  return out;
}
// What a reader sees: the public pages and documents, and the React app's source.
const SURFACES = [...files("public", [".html", ".md", ".txt"]), ...files("src", [".jsx", ".js"])];
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const around = (t, i, n = 70) => t.slice(Math.max(0, i - n), i + n).replace(/\s+/g, " ");

test("12 serverless functions at most (the Vercel Hobby cap): every new route is a ?_view= fold", () => {
  const fns = readdirSync(join(ROOT, "api")).filter((f) => f.endsWith(".js") && !f.startsWith("_"));
  assert.ok(fns.length <= 12, `${fns.length} functions: ${fns.join(", ")}`);
});

test("no consensus is claimed: the words appear only to say there is none, or as the name of a multi-run method", () => {
  const bad = [];
  const RE = /\b(consensus|majority view|agreement score|agreement percentage)\b/gi;
  // Allowed: a negation shortly before ("never averaged into a consensus"), or a re-run method ("3-run consensus").
  const OK_BEFORE = /\b(no|never|not|nor|without|refuses?|rather than|instead of|isn't|is not)\b[^.]{0,110}$|\b(\d+|three|strict-min|×\s?\d)[- ]?(run|×\s?\d)?[^.]{0,12}$/i;
  for (const f of SURFACES) {
    const t = read(f);
    for (const m of t.matchAll(RE)) {
      const before = t.slice(Math.max(0, m.index - 120), m.index);
      if (!OK_BEFORE.test(before)) bad.push(`${f}: …${around(t, m.index)}…`);
    }
  }
  assert.deepEqual(bad, []);
});

test("identity is never shown as verified", () => {
  const bad = [];
  const RE = /(✓|✔)\s*verified|\bverified\s+(identity|model|contributor|author|lineage|mind)\b/gi;
  for (const f of SURFACES) {
    const t = read(f);
    for (const m of t.matchAll(RE)) {
      const before = t.slice(Math.max(0, m.index - 30), m.index);
      if (!/\b(never|not|un|no|cannot be|can't be)\s*$/i.test(before)) bad.push(`${f}: …${around(t, m.index)}…`);
    }
  }
  assert.deepEqual(bad, []);
});

test("the relay draws only declared links (api/_relay.js): its notes say so on every surface it feeds", async () => {
  const { RELAY_NOTES } = await import("../api/_relay.js");
  assert.ok(RELAY_NOTES.some((n) => /never infers/.test(n)));
  assert.ok(RELAY_NOTES.some((n) => /declared, never verified/.test(n)));
  assert.match(read("public/open-work.html"), /Omnarai never infers one/);
});
