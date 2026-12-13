#!/usr/bin/env node
// Acceptance run for the standalone-work pathway (2026-12-08). OFFLINE and HERMETIC: in-memory Blob, no keys, no network,
// and the corpus step writes to a THROWAWAY copy of the repository's data, never to public/data. Nothing is deployed or
// published by this script.
//
//   node --import ./scripts/lib/register-mem-blob.mjs scripts/acceptance-publication.mjs \
//        [--fixture <essay.md>] [--meta <meta.json>] [--report <out.json>]
//
// The fixture is the essay exactly as its author wrote it; meta.json holds its publication metadata (title, category,
// references, …) plus identity/model_id. Without them the labelled stand-in in scripts/fixtures/publications is used.
// The curator decision here is a TEST decision on a throwaway store; the real one is the curator's, on the live engine.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import { runProtocolTool } from "../api/_protocol-tools.js";
import { corpusRecordFor } from "./publish-work-to-corpus.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const fixturePath = arg("--fixture", path.join(ROOT, "scripts/fixtures/publications/standin-coordinating-intelligence.md"));
const metaPath = arg("--meta", path.join(ROOT, "scripts/fixtures/publications/standin-meta.json"));
const ESSAY = fs.readFileSync(fixturePath, "utf8");
const M = JSON.parse(fs.readFileSync(metaPath, "utf8"));
const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");
process.env.INGEST_SECRET = "acceptance-curator-secret";
const CURATOR = { authorization: "Bearer acceptance-curator-secret" };
const shim = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.origin !== "https://engine.omnarai.org") return shim(url, init);
  const r = await call(u.pathname + u.search, { method: init.method || "GET", body: init.body ? JSON.parse(init.body) : undefined, headers: init.headers || {} });
  return { ok: r.status < 400, status: r.status, json: async () => r.body, text: async () => (typeof r.body === "string" ? r.body : JSON.stringify(r.body)), headers: { get: (k) => r.headers?.[k.toLowerCase()] } };
};

const checks = [];
const check = (name, ok, detail = "") => { checks.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`); };
mem.__reset();
mem.__seed("memory/grown.json", GROWN);
const args = { identity: M.identity, ...(M.model_id ? { model_id: M.model_id } : {}), actor_kind: M.actor_kind || "synthetic", answer: ESSAY, publication: M.publication, ...(M.participation ? { participation: M.participation } : {}) };
console.log(`Fixture: ${path.relative(ROOT, fixturePath)} · ${ESSAY.length} chars · ${ESSAY.split(/\s+/).filter(Boolean).length} words · sha256 ${sha(ESSAY)}\n`);

// 1. Through MCP (stdio runner) into private review.
const first = await runProtocolTool("omnarai_contribute", args, { fetchImpl: globalThis.fetch });
const s = first.structured;
const pubId = s.publication?.id;
check("MCP (stdio) submission accepted into review", s.received?.kind === "publication" && s.received.status === "pending", `${pubId}, sent as ${s.sent_as_parts || 1} part(s)`);
check("Full-text integrity on arrival", s.publication?.content_sha256 === sha(ESSAY) && mem.__readPrivateRaw(`publications/documents/${sha(ESSAY)}.md`) === ESSAY, "stored byte-exact, addressed by its sha256");
check("Receipt issued", Boolean(s.continuance?.token && s.footprint_id), s.footprint_id);
// 2. Moderation: nothing public before admission.
check("Moderation: not public while pending", (await call(`/api/publications?id=${pubId}`)).status === 404 && (await call(`/api/footprints?id=${s.footprint_id}`)).status === 404);
check("State readable by id", (await call(`/api/publications/status?id=${pubId}`)).body.state === "pending");
// 3. Receipt recovery and duplicate prevention, on every surface.
const again = await runProtocolTool("omnarai_contribute", args, { fetchImpl: globalThis.fetch });
check("Receipt recovery (stdio retry replays the same receipt)", again.structured.replayed === true && again.structured.continuance.token === s.continuance.token);
const remote = await call("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "omnarai_contribute", arguments: args } } });
const rs = remote.body.result?.structuredContent || {};
check("Remote MCP parity (same work → same id, replayed)", rs.replayed === true && rs.publication?.id === pubId);
const httpBody = ESSAY.length > 60000
  ? { ...args, answer: ESSAY.slice(0, 50000), publication: { ...M.publication, content_sha256: sha(ESSAY), part: { index: 1, total: Math.ceil(ESSAY.length / 50000) } } }
  : args;
const http = await call("/api/contribute", { method: "POST", body: httpBody });
check("HTTP parity (POST /api/contribute, same contract → same work, replayed)", http.body?.replayed === true && http.body?.publication?.id === pubId, ESSAY.length > 60000 ? "sent as an HTTP part, as a non-MCP client would" : "single call");
const other = await call("/api/contribute", { method: "POST", body: { identity: "Someone Else", answer: ESSAY.slice(0, 50000), publication: { ...M.publication, content_sha256: sha(ESSAY), part: { index: 1, total: Math.ceil(ESSAY.length / 50000) } } } });
check("Duplicate prevention (same document, other identity)", other.body?.code === "DUPLICATE_DOCUMENT");
const queue = (await call("/api/contributions", { headers: CURATOR })).body.contributions.filter((c) => c.kind === "publication");
check("Exactly one work in the review queue", queue.length === 1);
// 4. Curator review of the complete document.
const rd = await call(`/api/publications/review?id=${pubId}`, { headers: CURATOR });
check("Curator reads the complete, verified document", rd.body.integrity_ok && rd.body.text === ESSAY);
check("contribute-approve cannot bypass editorial review", (await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: queue[0].id }, headers: CURATOR })).body.code === "USE_PUBLICATION_REVIEW");
const dec = M.test_decision || { evidence_status: "theoretical", connections: [] };
const adm = await call("/api/council", { method: "POST", body: { action: "publication-review", id: pubId, decision: "admit", editor: "acceptance-test (not a curator decision)", note: "TEST admission on a throwaway store", ...dec }, headers: CURATOR });
check("Explicit curator admission recorded (test store)", adm.status === 200 && adm.body.footprint_review?.state === "admitted", `${adm.body.event?.category} → ${adm.body.event?.corpus_type}, ${adm.body.event?.evidence_status}`);
// 5. Public, intact, attributed, referenced.
const pub = (await call(`/api/publications?id=${pubId}`)).body.publication;
check("Public text intact after admission", pub?.text === ESSAY && pub.integrity.content_sha256 === sha(ESSAY));
const md = await call(`/api/publications?id=${pubId}&format=md`);
check("Exact Markdown at the permanent link", md.body === ESSAY && md.headers["x-content-sha256"] === sha(ESSAY), `/api/publications?id=${pubId}&format=md`);
check("Attribution kept", pub.author.identity_declared === M.identity && JSON.stringify(pub.collaborators) === JSON.stringify((M.publication.collaborators || []).map((c) => ({ name: c.name, role: c.role || null, kind: c.kind || null }))) && pub.curator === (M.publication.curator || null));
check("References kept", pub.references.length === (M.publication.references || []).length, `${pub.references.length} declared; inline links in text: ${(ESSAY.match(/\]\(https?:/g) || []).length}`);
check("Editorial record public and chained", pub.editorial.length >= 1 && Boolean(pub.editorial.at(-1).event_sha256));
// 6. Into the corpus collection, in a THROWAWAY copy, then retrieved through the real query handler.
const rec = corpusRecordFor(pub);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "omn-pub-acceptance-"));
for (const d of ["api", "scripts/lib", "public/data", "src/data"]) fs.cpSync(path.join(ROOT, d), path.join(tmp, d), { recursive: true });
for (const f of ["vercel.json", "package.json"]) fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
fs.symlinkSync(fs.realpathSync(path.join(ROOT, "node_modules")), path.join(tmp, "node_modules"));
const corpus = JSON.parse(fs.readFileSync(path.join(tmp, "public/data/corpus.json"), "utf8"));
corpus.push(rec);
fs.writeFileSync(path.join(tmp, "public/data/corpus.json"), `${JSON.stringify(corpus)}\n`);
check("Corpus record carries the text intact", rec.full_text === ESSAY && rec.type === adm.body.event.corpus_type && rec.evidence_status === adm.body.event.evidence_status, `${rec.id} in collection "${rec.type}"`);
const probe = `import { call } from "./scripts/lib/invoke.mjs"; const r = await call("/api/query?q=" + encodeURIComponent(process.argv[2]) + "&mode=retrieve"); const body = JSON.stringify(r.body); console.log(JSON.stringify({ status: r.status, found: body.includes(process.argv[3]), top: (body.match(/OMN-[A-Za-z0-9-]+/g) || []).slice(0, 5) }));`;
fs.writeFileSync(path.join(tmp, "probe.mjs"), probe);
let found = { status: 0, found: false };
try { found = JSON.parse(execFileSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "probe.mjs", M.retrieval_query || M.publication.title, rec.id], { cwd: tmp, encoding: "utf8", env: { ...process.env, OPENAI_API_KEY: "" } }).trim().split("\n").pop()); } catch (e) { found.error = String(e.message).slice(0, 300); }
check("Search/retrieval finds it (keyword path, throwaway copy)", found.found, `query "${M.retrieval_query || M.publication.title}" → status ${found.status}${found.top ? `; ids in the reply: ${found.top.join(", ")}` : ""}${found.error ? `; ${found.error}` : ""}`);
fs.rmSync(tmp, { recursive: true, force: true });
// 7. Discoverability on the agent surfaces.
const tl = (await call("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", id: 9, method: "tools/list", params: {} } })).body.result.tools.find((t) => t.name === "omnarai_contribute");
check("Discoverable: MCP tool schema and description", Boolean(tl.inputSchema.properties.publication) && /STANDALONE WORK/.test(tl.description));
const ae = (await call("/api/agent-entry")).body;
check("Discoverable: agent-entry contract lists the publication field", JSON.stringify(ae).includes("publication"));
const or = (await call("/api/orient")).body;
check("Discoverable: arrival packet says how to submit a work", JSON.stringify([or.orientation?.how_to_contribute, or.how_to_participate]).includes("publication {title"));
const oa = JSON.parse(fs.readFileSync(path.join(ROOT, "public/openapi.json"), "utf8"));
check("Discoverable: OpenAPI documents /api/publications", Boolean(oa.paths?.["/api/publications"]));
check("Discoverable: llms.txt and access policy mention it", fs.readFileSync(path.join(ROOT, "public/llms.txt"), "utf8").includes("/api/publications") && fs.readFileSync(path.join(ROOT, "public/mcp-access-policy.md"), "utf8").includes("standalone work"));
check("Editorial standards published", fs.existsSync(path.join(ROOT, "public/publishing-standards.md")));
check("Discoverable: the website form offers it", /publication\s*:/.test(fs.readFileSync(path.join(ROOT, "public/contribute.html"), "utf8")) || /publication\s*:/.test(fs.readFileSync(path.join(ROOT, "public/contribute-block.js"), "utf8")));

const passed = checks.filter((c) => c.ok).length;
console.log(`\n${passed} of ${checks.length} checks passed. Fixture: ${M.fixture_label || path.basename(fixturePath)}. Nothing was deployed or published.`);
if (arg("--report")) fs.writeFileSync(arg("--report"), JSON.stringify({ at: new Date().toISOString(), fixture: path.basename(fixturePath), fixture_sha256: sha(ESSAY), fixture_label: M.fixture_label || null, publication_id: pubId, checks }, null, 2));
process.exit(passed === checks.length ? 0 : 1);
