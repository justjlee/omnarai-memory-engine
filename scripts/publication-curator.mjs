#!/usr/bin/env node
// Editorial review of standalone works, from the curator's side (2026-12-08). Every command that decides something is a
// DRY RUN unless --yes is given. Reads and decisions go to the engine's curator routes with INGEST_SECRET.
//
//   node scripts/publication-curator.mjs list                          works in review (pending / revision requested)
//   node scripts/publication-curator.mjs show <id> [--out file.md]     the complete document, verified, with its metadata
//   node scripts/publication-curator.mjs admit <id> --evidence <empirical|theoretical|interpretive|speculative|fictional>
//        [--category <cat>] [--collection <research|technical|philosophy|synthesis|lore|media>] [--connect OMN-…,OMN-…]
//        [--origin curator-prompted|invited|automated-test] [--note "…"] [--yes]
//   node scripts/publication-curator.mjs reject <id> --reason <code> --note "…" [--yes]
//   node scripts/publication-curator.mjs revise <id> --guidance "what to change" [--yes]
//   options: --base <engine origin> (default https://engine.omnarai.org) · --env-file <path with INGEST_SECRET> · --editor <name> (default xz)
// <id> is an OMN-PUB-…, OMN-FP-… or OMN-X… id. After admit: scripts/publish-work-to-corpus.mjs --id <OMN-PUB-…>.
import fs from "node:fs";

const argv = process.argv.slice(2);
const arg = (k, d = null) => { const i = argv.indexOf(k); return i > -1 ? argv[i + 1] : d; };
const has = (k) => argv.includes(k);
const BASE = arg("--base", "https://engine.omnarai.org");
const envFile = arg("--env-file");
if (envFile) for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m && !(m[1] in process.env)) { let v = m[2].trim(); if (/^["'].*["']$/.test(v)) v = v.slice(1, -1); process.env[m[1]] = v.replace(/\\n$/, "").trim(); }
}
const secret = (process.env.INGEST_SECRET || "").trim();
const H = { authorization: `Bearer ${secret}`, "x-omnarai-self": "1", "content-type": "application/json" };
const get = async (p) => { const r = await fetch(`${BASE}${p}`, { headers: H }); return { status: r.status, body: await r.json().catch(() => null) }; };
const post = async (b) => { const r = await fetch(`${BASE}/api/council`, { method: "POST", headers: H, body: JSON.stringify({ action: "publication-review", ...b }) }); return { status: r.status, body: await r.json().catch(() => null) }; };

const [cmd, id] = argv;
if (!secret && cmd) { console.error("INGEST_SECRET is not set (use --env-file)."); process.exit(2); }
if (cmd === "list") {
  const { body } = await get("/api/contributions");
  const rows = (body?.contributions || []).filter((c) => c.kind === "publication" && (c.status === "pending" || c.status === "revision_requested"));
  for (const c of rows) console.log(`${c.publication_id}  ${c.status.padEnd(18)} ${c.submittedAt.slice(0, 10)}  ${c.identity} · "${c.title}" · ${c.publication.category} · ${c.document.words} words${c.scan ? ` · ${c.scan.flags.length} scan flag(s)` : ""}`);
  console.log(`${rows.length} in review`);
} else if (cmd === "show" && id) {
  const { status, body } = await get(`/api/publications/review?id=${encodeURIComponent(id)}`);
  if (status !== 200) { console.error(JSON.stringify(body)); process.exit(1); }
  const c = body.contribution;
  console.log(JSON.stringify({ ...c, answer: undefined }, null, 2));
  console.log(`\nintegrity: ${body.integrity_ok ? "text verified against sha256" : "TEXT NOT VERIFIED"}`);
  if (arg("--out")) { fs.writeFileSync(arg("--out"), body.text); console.log(`full text → ${arg("--out")}`); } else console.log(`\n${body.text}`);
} else if (["admit", "reject", "revise"].includes(cmd) && id) {
  const editor = arg("--editor", "xz");
  const b = cmd === "admit"
    ? { id, decision: "admit", evidence_status: arg("--evidence"), category: arg("--category") || undefined, corpus_type: arg("--collection") || undefined, connections: (arg("--connect") || "").split(",").map((x) => x.trim()).filter(Boolean), origin_disclosure: arg("--origin") || undefined, note: arg("--note"), editor }
    : cmd === "reject" ? { id, decision: "reject", reason_code: arg("--reason"), note: arg("--note"), editor }
      : { id, decision: "request-revision", revision_guidance: arg("--guidance"), note: arg("--note"), editor };
  console.log(`${has("--yes") ? "SENDING" : "DRY RUN (add --yes)"}: ${JSON.stringify(b)}`);
  if (has("--yes")) { const r = await post(b); console.log(r.status, JSON.stringify(r.body, null, 2)); if (r.status !== 200) process.exit(1); }
} else {
  console.error(fs.readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).join("\n"));
  process.exit(2);
}
