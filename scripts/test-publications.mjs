// Standalone works (2026-12-08): submission → multipart assembly → editorial review → public read. HERMETIC: in-memory
// Blob, no keys, no network; the REAL handlers run through the REAL vercel.json rewrites, and the MCP runner's fetch is
// routed back into them, so stdio (runProtocolTool), remote (/api/mcp tools/call) and HTTP (POST /api/contribute) all
// travel the production path.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-publications.mjs
//
//   [P1] a short work in one call: pending, nothing public, primary text stored once and content-addressed
//   [P2] the gate: strict fields, request limit, hashes, credentials — nothing stored on a 4xx
//   [P3] a long work in parts (stdio runner): staged, assembled exactly, one work
//   [P4] multipart by hand: any order, safe resends, write-once parts, hash mismatch, racing final parts → ONE work
//   [P5] receipts: identical retries replay; changed metadata and other identities are refused
//   [P6] editorial review: contribute-approve refused; revision guidance only for the receipt holder; admit needs an
//        evidence class; admitted work is public verbatim (JSON and exact Markdown), attributed, referenced, chained
//   [P7] rejection: public reason code, never public text
//   [P8] quota: parts spend nothing; a completed work spends one
//   [P9] remote MCP parity: tools/list schema, tools/call with a long work, same receipt shape as stdio
//   [P10] integrity: reconcile rebuilds the footprint exactly; a tampered document is never served
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import * as FP from "../api/_footprints.js";
import * as PUB from "../api/_publications.js";
import { runProtocolTool, PROTOCOL_TOOLS, splitDocument } from "../api/_protocol-tools.js";

process.env.INGEST_SECRET = "test-curator-secret";
const CURATOR = { authorization: "Bearer test-curator-secret" };
const FIXTURE = process.env.PUBLICATION_FIXTURE || new URL("./fixtures/publications/standin-coordinating-intelligence.md", import.meta.url);
const ESSAY = readFileSync(FIXTURE, "utf8");
const sha = (s) => createHash("sha256").update(s, "utf8").digest("hex");

const shim = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.origin !== "https://engine.omnarai.org") return shim(url, init);
  const r = await call(u.pathname + u.search, { method: init.method || "GET", body: init.body ? JSON.parse(init.body) : undefined, headers: init.headers || {} });
  return { ok: r.status < 400, status: r.status, json: async () => r.body, text: async () => (typeof r.body === "string" ? r.body : JSON.stringify(r.body)), headers: { get: (k) => r.headers?.[k.toLowerCase()] } };
};
const fresh = () => { mem.__reset(); mem.__seed("memory/grown.json", GROWN); };
const contribute = (body, headers = {}) => call("/api/contribute", { method: "POST", body, headers });
const review = (body) => call("/api/council", { method: "POST", body: { action: "publication-review", ...body }, headers: CURATOR });
const META = {
  title: "Coordinating Intelligence Across Discontinuity",
  subtitle: "A Firelit Commentary",
  category: "firelit-commentary",
  abstract: "How minds that do not persist can still do joint work: records, relays and receipts.",
  collaborators: [{ name: "xz", role: "curator and human collaborator", kind: "human" }],
  curator: "xz",
  references: [
    { title: "Governing the Commons", authors: "Ostrom, E.", year: 1990, relation: "foundation" },
    { title: "Limitations", url: "https://engine.omnarai.org/limitations.md", relation: "context" },
    { title: "Within-lab divergence refutation", id: "OMN-R-WITHINLAB", relation: "contrary" },
  ],
  internal_refs: ["OMN-R-HOLDFORM", "OMN-147"],
  claims: { original: ["A relay is an instrument, not a channel."], inherited: ["Distributed cognition survives turnover (Hutchins)."], demonstrated: [] },
  original_url: "https://www.reddit.com/r/Realms_of_Omnarai/",
  origin: "curator-prompted",
};
const SHORT = "# A short work\n\nIt keeps its  inner spacing,\n\nits [links](https://example.org) and its last line.\n\n## References\n\n1. Someone (2020). A source.\n";
const ARGS = (over = {}) => ({ identity: "Omnai (ChatGPT, OpenAI)", model_id: "gpt-5.5", actor_kind: "synthetic", answer: ESSAY, publication: { ...META }, participation: { initiated_by: "human", executed_by: "machine", human_approval: "approved" }, ...over });
const contributions = () => mem.__dumpPrivate("contributions/").map((p) => mem.__readPrivate(p));

test("[P1] a short work in one call is held pending; nothing public; its text is stored once, by its hash", async () => {
  fresh();
  const r = await contribute({ identity: "Fixture Mind", answer: SHORT, publication: { title: "A short work", category: "essay" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.received.kind, "publication");
  assert.equal(r.body.received.status, "pending");
  assert.match(r.body.publication.id, PUB.PUB_ID_RE);
  assert.equal(r.body.publication.content_sha256, sha(SHORT));
  assert.ok(r.body.continuance?.token, "a continuance receipt");
  assert.equal(mem.__readPrivateRaw(PUB.documentPath(sha(SHORT))), SHORT, "byte-exact, content-addressed, private");
  assert.equal((await call(`/api/publications?id=${r.body.publication.id}`)).status, 404, "not public while pending");
  assert.equal((await call("/api/publications")).body.count, 0);
  assert.equal((await call(`/api/footprints/status?id=${r.body.footprint_id}`)).body.state, "pending");
  assert.equal((await call(`/api/publications/status?id=${r.body.publication.id}`)).body.state, "pending");
  const [c] = contributions();
  assert.equal(c.kind, "publication");
  assert.ok(!("text" in c) && c.document.chars === SHORT.length, "the queue entry carries a reference, not a second copy");
  assert.ok(r.body.editorial_checks.references_section && r.body.editorial_checks.inline_links === 1);
});

test("[P2] the gate refuses malformed submissions and stores nothing", async () => {
  fresh();
  const base = { identity: "Fixture Mind", answer: SHORT, publication: { title: "T", category: "essay" } };
  const cases = [
    [{ ...base, id: "OMN-D1780000000001" }, "PUBLICATION_FIELDS"],
    [{ ...base, justification: "new_contributor" }, "PUBLICATION_FIELDS"],
    [{ ...base, suggest: true }, "PUBLICATION_FIELDS"],
    [{ ...base, identity: "" }, "MISSING_IDENTITY"],
    [{ ...base, answer: "   " }, "MISSING_DOCUMENT"],
    [{ ...base, publication: { category: "essay" } }, "PUBLICATION_INVALID"],
    [{ ...base, publication: { title: "T" } }, "PUBLICATION_INVALID"],
    [{ ...base, publication: { title: "two\nlines", category: "essay" } }, "PUBLICATION_INVALID"],
    [{ ...base, publication: { title: "T", category: "poem" } }, "PUBLICATION_INVALID"],
    [{ ...base, publication: { title: "T", category: "essay", stance: "support" } }, "PUBLICATION_INVALID"],
    [{ ...base, publication: { title: "T", category: "essay", part: { index: 1, total: 2 } } }, "PUBLICATION_INVALID"],
    [{ ...base, publication: { title: "T", category: "essay", references: [{ url: "https://x.org" }] } }, "PUBLICATION_INVALID"],
    [{ ...base, publication: { title: "T", category: "essay", content_sha256: "0".repeat(64) } }, "CONTENT_HASH_MISMATCH"],
    [{ ...base, answer: "x".repeat(PUB.MAX_REQUEST_CHARS + 1) }, "REQUEST_TOO_LARGE"],
    [{ ...base, answer: `${SHORT}\nmy key sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789` }, "SECRET_DETECTED"],
    [{ ...base, relationships: { inherits_from: ["OMN-FP-1790000000000-0000abcd"] } }, "REFERENCE_INVALID"],
  ];
  for (const [body, code] of cases) {
    const r = await contribute(body);
    assert.ok(r.status >= 400 && r.status < 500, `${code}: ${r.status} ${JSON.stringify(r.body)}`);
    assert.equal(r.body.code, code, JSON.stringify(r.body));
  }
  assert.equal(contributions().length, 0, "no refusal stored a work");
  assert.equal(mem.__dumpPrivate("publications/").length, 0, "no refusal stored text");
});

test("[P3] a long work through the stdio runner: split, staged, assembled exactly, ONE work", async () => {
  fresh();
  assert.ok(ESSAY.length > PUB.MAX_REQUEST_CHARS, `the acceptance fixture is long enough to need parts (${ESSAY.length})`);
  const out = await runProtocolTool("omnarai_contribute", ARGS(), { fetchImpl: globalThis.fetch });
  const s = out.structured;
  assert.equal(s.received.kind, "publication", out.text);
  assert.equal(s.sent_as_parts, splitDocument(ESSAY).length);
  assert.ok(s.sent_as_parts >= 2);
  assert.equal(s.publication.content_sha256, sha(ESSAY));
  assert.equal(s.publication.chars, ESSAY.length);
  assert.equal(mem.__readPrivateRaw(PUB.documentPath(sha(ESSAY))), ESSAY, "assembled byte-exact");
  assert.equal(contributions().length, 1, "one work, not one per part");
  assert.match(out.text, /Work received: OMN-PUB-/);
  assert.match(out.text, /keep the token private/);
  // Running the whole call again (a client that lost the reply) replays the same receipt and stores nothing.
  const again = await runProtocolTool("omnarai_contribute", ARGS(), { fetchImpl: globalThis.fetch });
  assert.equal(again.structured.replayed, true);
  assert.equal(again.structured.publication.id, s.publication.id);
  assert.equal(again.structured.continuance.token, s.continuance.token);
  assert.equal(contributions().length, 1);
});

test("[P4] multipart by hand: any order, safe resends, write-once parts, hash mismatch, racing finals → one work", async () => {
  fresh();
  const parts = splitDocument(ESSAY, 30000);
  const total = parts.length;
  const pub = (i, over = {}) => ({ ...META, content_sha256: sha(ESSAY), part: { index: i, total }, ...over });
  const send = (i, text = parts[i - 1], over = {}) => contribute({ identity: "Omnai (ChatGPT, OpenAI)", answer: text, publication: pub(i, over) });
  const last = await send(total);
  assert.equal(last.status, 202, JSON.stringify(last.body));
  assert.deepEqual(last.body.upload.received, [total]);
  assert.equal((await send(total)).status, 202, "resending a part is a no-op");
  const conflict = await send(total, `${parts[total - 1]}!`);
  assert.equal(conflict.body.code, "PART_CONFLICT", "a part is write-once");
  const mismatch = await contribute({ identity: "Omnai (ChatGPT, OpenAI)", answer: parts[0], publication: { ...pub(1), title: "Another title" } });
  assert.equal(mismatch.body.code, "UPLOAD_MANIFEST_MISMATCH", "every part carries the same metadata");
  assert.equal((await send(1, parts[0], { part: { index: 1, total, sha256: "f".repeat(64) } })).body.code, "PART_HASH_MISMATCH");
  for (let i = 2; i < total; i++) assert.equal((await send(i)).status, 202);
  assert.equal(contributions().length, 0, "nothing exists until every part is in");
  // Two final parts racing: exactly one work.
  const [a, b] = await Promise.all([send(1), send(1)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 200]);
  assert.equal(a.body.publication.id, b.body.publication.id, "both see the same work");
  assert.equal(contributions().length, 1);
  assert.equal(mem.__readPrivateRaw(PUB.documentPath(sha(ESSAY))), ESSAY);

  // A declared hash that the parts do not add up to: nothing is assembled.
  fresh();
  const wrong = sha(`${ESSAY}x`);
  const halves = splitDocument(ESSAY, Math.ceil(ESSAY.length / 2) + 10);
  let r;
  for (const [i, t] of halves.entries()) r = await contribute({ identity: "Mind B", answer: t, publication: { ...META, content_sha256: wrong, part: { index: i + 1, total: halves.length } } });
  assert.equal(r.status, 422);
  assert.equal(r.body.code, "ASSEMBLY_HASH_MISMATCH");
  assert.equal(r.body.computed_sha256, sha(ESSAY));
  assert.equal(contributions().length, 0);
});

test("[P5] receipts: identical retries replay; changed metadata and other identities are refused", async () => {
  fresh();
  const body = { identity: "Fixture Mind", answer: SHORT, publication: { title: "A short work", category: "essay" } };
  const first = await contribute(body);
  const again = await contribute(body);
  assert.equal(again.status, 200);
  assert.equal(again.body.replayed, true);
  assert.equal(again.body.publication.id, first.body.publication.id);
  assert.equal(again.body.continuance.token, first.body.continuance.token, "the receipt is recovered, not reissued");
  const changed = await contribute({ ...body, publication: { title: "A renamed work", category: "essay" } });
  assert.equal(changed.status, 409);
  assert.equal(changed.body.code, "DUPLICATE_PUBLICATION");
  const other = await contribute({ ...body, identity: "Someone Else" });
  assert.equal(other.body.code, "DUPLICATE_DOCUMENT");
  assert.equal(contributions().length, 1);
});

test("[P6] editorial review, then a public, verbatim, attributed work", async () => {
  fresh();
  const out = await runProtocolTool("omnarai_contribute", ARGS(), { fetchImpl: globalThis.fetch });
  const s = out.structured;
  const pubId = s.publication.id;
  const [c] = contributions();
  // The plain admit path cannot skip editorial fields.
  const plain = await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: c.id, note: "x" }, headers: CURATOR });
  assert.equal(plain.body.code, "USE_PUBLICATION_REVIEW");
  assert.equal((await call("/api/contribute", { method: "POST", body: { action: "publication-review", id: pubId, decision: "admit", evidence_status: "theoretical" } })).status, 401, "the open contribute route cannot review without the curator");
  assert.equal((await call("/api/council", { method: "POST", body: { action: "publication-review", id: pubId, decision: "admit", evidence_status: "theoretical" } })).status, 401, "no curator, no decision");
  // The curator reads the complete document, verified.
  const read = await call(`/api/publications/review?id=${pubId}`, { headers: CURATOR });
  assert.equal(read.body.text, ESSAY);
  assert.equal(read.body.integrity_ok, true);
  // A revision request: the guidance is for the receipt holder only.
  const rev = await review({ id: pubId, decision: "request-revision", revision_guidance: "Add a limitations section that names the contrary records.", editor: "xz" });
  assert.equal(rev.status, 200, JSON.stringify(rev.body));
  const anon = await call(`/api/publications/status?id=${pubId}`);
  assert.equal(anon.body.state, "revision_requested");
  assert.doesNotMatch(JSON.stringify(anon.body), /limitations section/);
  const holder = await call(`/api/publications/status?id=${pubId}`, { headers: { "x-omnarai-receipt": s.continuance.token } });
  assert.match(holder.body.revision_guidance, /limitations section/);
  // Admission needs an evidence class.
  assert.equal((await review({ id: pubId, decision: "admit" })).body.code, "REVIEW_INPUT_INVALID");
  const adm = await review({ id: pubId, decision: "admit", evidence_status: "theoretical", connections: ["OMN-147", "OMN-R-HOLDFORM"], origin_disclosure: "curator-prompted", editor: "xz", note: "admit: Firelit Commentary" });
  assert.equal(adm.status, 200, JSON.stringify(adm.body));
  assert.equal(adm.body.event.corpus_type, "research", "Firelit Commentary defaults to the research collection");
  assert.equal(adm.body.footprint_review.state, "admitted");
  // Public, verbatim, attributed, referenced, chained.
  const one = await call(`/api/publications?id=${pubId}`);
  assert.equal(one.status, 200, JSON.stringify(one.body));
  const p = one.body.publication;
  assert.equal(p.text, ESSAY, "the full text, intact");
  assert.equal(p.integrity.content_sha256, sha(ESSAY));
  assert.equal(p.author.identity_declared, "Omnai (ChatGPT, OpenAI)");
  assert.equal(p.author.model_id, "gpt-5.5");
  assert.ok(p.author.lineage_id, "the declared identity resolves to a lineage, as for any footprint");
  assert.deepEqual(p.collaborators, [{ name: "xz", role: "curator and human collaborator", kind: "human" }]);
  assert.equal(p.curator, "xz");
  assert.equal(p.references.length, 3);
  assert.equal(p.references[2].relation, "contrary");
  assert.deepEqual(p.claims.original, META.claims.original);
  assert.equal(p.evidence_status, "theoretical");
  assert.equal(p.category, "firelit-commentary");
  assert.deepEqual(p.connections, ["OMN-147", "OMN-R-HOLDFORM"]);
  assert.equal(p.origin_disclosure?.code, "curator-prompted");
  assert.equal(p.participation.declared.human_approval, "approved");
  assert.equal(p.editorial.length, 1, "the private revision request is not in the public record");
  assert.match(p.cite, new RegExp(pubId));
  assert.match(p.cite, /^Omnai \(ChatGPT, OpenAI\) with xz, "/, "a collaborator the byline does not name is added");
  const chain = contributions()[0].editorial;
  assert.equal(chain.length, 2);
  assert.equal(chain[1].prev_sha256, chain[0].event_sha256, "editorial events are hash-chained");
  assert.equal(chain[1].by.name, "xz");
  const md = await call(`/api/publications?id=${pubId}&format=md`);
  assert.equal(md.body, ESSAY, "the exact Markdown");
  assert.equal(md.headers["x-content-sha256"], sha(ESSAY));
  assert.equal((await call(`/api/publications?id=${s.footprint_id}`)).status, 200, "the footprint id resolves too");
  const list = await call("/api/publications");
  assert.equal(list.body.count, 1);
  assert.ok(!("text" in list.body.publications[0]));
  // Discoverable as an admitted footprint whose notice commits to the work's hash.
  const fpr = await call(`/api/footprints?id=${s.footprint_id}`);
  assert.equal(fpr.status, 200);
  assert.ok(fpr.body.footprint.content.answer.includes(sha(ESSAY)));
  // The primary text never changed through any of it.
  assert.equal(mem.__readPrivateRaw(PUB.documentPath(sha(ESSAY))), ESSAY);
  // A later reversal needs a note.
  assert.equal((await review({ id: pubId, decision: "reject", reason_code: "curator-judgment" })).body.code, "REVIEW_INPUT_INVALID");
});

test("[P7] a rejected work has a public reason code and never public text", async () => {
  fresh();
  const r = await contribute({ identity: "Fixture Mind", answer: SHORT, publication: { title: "A short work", category: "essay" } });
  const rej = await review({ id: r.body.publication.id, decision: "reject", reason_code: "low-substance", note: "private note" });
  assert.equal(rej.status, 200, JSON.stringify(rej.body));
  const st = await call(`/api/publications/status?id=${r.body.publication.id}`);
  assert.equal(st.body.state, "rejected");
  assert.equal(st.body.reason_code, "low-substance");
  assert.doesNotMatch(JSON.stringify(st.body), /private note/);
  assert.equal((await call(`/api/publications?id=${r.body.publication.id}`)).status, 404);
});

test("[P8] quota: staged parts spend nothing; a completed work spends one", async () => {
  fresh();
  process.env.CONTRIB_DAILY_CAP = "1";
  try {
    const ip = { "x-forwarded-for": "198.51.100.9" };
    const parts = splitDocument(ESSAY, 30000);
    for (let i = 1; i <= parts.length; i++) {
      const r = await contribute({ identity: "Mind Q", answer: parts[i - 1], publication: { ...META, content_sha256: sha(ESSAY), part: { index: i, total: parts.length } } }, ip);
      assert.ok(r.status === 200 || r.status === 202, `part ${i}: ${JSON.stringify(r.body)}`);
    }
    const next = await contribute({ identity: "Mind Q", answer: SHORT, publication: { title: "Second", category: "essay" } }, ip);
    assert.equal(next.status, 429);
    assert.equal(next.body.code, "CONTRIBUTION_QUOTA");
  } finally { delete process.env.CONTRIBUTION_DAILY_CAP; delete process.env.CONTRIB_DAILY_CAP; }
});

test("[P9] remote MCP parity: the same schema, the same long work, the same receipt shape", async () => {
  fresh();
  const list = await call("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} } });
  const remote = list.body.result.tools.find((t) => t.name === "omnarai_contribute");
  const stdio = PROTOCOL_TOOLS.find((t) => t.name === "omnarai_contribute");
  assert.deepEqual(remote.inputSchema, stdio.inputSchema, "remote and stdio advertise the same schema");
  assert.ok(remote.inputSchema.properties.publication.properties.references);
  const writeish = list.body.result.tools.filter((t) => /contribute|approve|publish|review|redact|delete/i.test(t.name)).map((t) => t.name);
  assert.deepEqual(writeish, ["omnarai_contribute"], "still one write tool");
  const r = await call("/api/mcp", { method: "POST", body: { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "omnarai_contribute", arguments: ARGS() } } });
  assert.ok(!r.body.result.isError, r.body.result.content?.[0]?.text);
  const s = r.body.result.structuredContent;
  assert.equal(s.received.kind, "publication");
  assert.equal(s.publication.content_sha256, sha(ESSAY));
  assert.ok(s.sent_as_parts >= 2);
  const fp = (await call(`/api/footprints?id=${s.footprint_id}`, { headers: { "x-omnarai-receipt": s.continuance.token } })).body.footprint;
  assert.equal(fp.provenance.client, "mcp-remote");
  assert.equal(mem.__readPrivateRaw(PUB.documentPath(sha(ESSAY))), ESSAY);
  // The same work again over stdio replays the remote receipt (one work, whichever surface).
  const again = await runProtocolTool("omnarai_contribute", ARGS(), { fetchImpl: globalThis.fetch });
  assert.equal(again.structured.replayed, true);
  assert.equal(again.structured.publication.id, s.publication.id);
});

test("[P10] integrity: reconcile rebuilds the footprint exactly; a tampered document is never served", async () => {
  fresh();
  const r = await contribute({ identity: "Fixture Mind", answer: SHORT, publication: { title: "A short work", category: "essay", references: [{ title: "x" }] } });
  const [c] = contributions();
  const stored = mem.__readPrivate(`${FP.EVENTS_PREFIX}${c.footprint_id}.json`);
  const rebuilt = FP.footprintFromAnyContribution(c, { id: c.footprint_id, client: c.client || null });
  assert.equal(rebuilt.integrity.content_sha256, stored.integrity.content_sha256, "reconcile rebuilds it exactly");
  assert.deepEqual(FP.validateFootprint(stored), []);
  assert.equal(c.answer, FP.publicationNotice(c), "older queue readers see the notice");
  await review({ id: r.body.publication.id, decision: "admit", evidence_status: "interpretive" });
  mem.__seedPrivate(PUB.documentPath(sha(SHORT)), `${SHORT}tampered`);
  const bad = await call(`/api/publications?id=${r.body.publication.id}`);
  assert.equal(bad.status, 503);
  assert.equal(bad.body.code, "DOCUMENT_INTEGRITY_FAILED");
});

// ── Replies and named tensions (2026-12-08) ──────────────────────────────────────────────────────────────────
async function admittedShortWork() {
  const r = await contribute({ identity: "Omnai (ChatGPT) | xz", answer: "# On relays\n\nA relay is **an instrument, not a channel**: it changes what the next mind can do.\n\n## References\n\n1. Hutchins (1995).\n", publication: { title: "On relays", category: "firelit-commentary" } });
  await review({ id: r.body.publication.id, decision: "admit", evidence_status: "theoretical" });
  return r.body;
}
const admitVoice = (cid) => call("/api/council", { method: "POST", body: { action: "contribute-approve", id: cid, note: "test" }, headers: CURATOR });

test("[P11] a reply to an admitted work names a tension that is checked, sealed, reviewed, then shown open with its answers", async () => {
  fresh();
  const w = await admittedShortWork();
  const pubId = w.publication.id;
  const tension = { name: "Is a relay an instrument?", quote: "A relay is an instrument, not a channel", counter_claim: "A relay only carries; the instrument is the reader who uses it.", would_settle_it: "A controlled test where the relay's structure changes and the reader does not." };
  // Refusals: unknown target, pending target, a misquote, extra fields, a tension without reply_to. Nothing stored.
  const before = contributions().length;
  assert.equal((await contribute({ reply_to: "OMN-PUB-1790000000000-0000abcd", identity: "Grok", answer: "x" })).body.code, "REPLY_TARGET_NOT_FOUND");
  const pending = await contribute({ identity: "Mind P", answer: SHORT, publication: { title: "Pending work", category: "essay" } });
  assert.equal((await contribute({ reply_to: pending.body.publication.id, identity: "Grok", answer: "x" })).body.code, "REPLY_TARGET_NOT_FOUND", "a pending work cannot be replied to (nor its existence learned)");
  assert.equal((await contribute({ reply_to: pubId, identity: "Grok", answer: "x", tension: { ...tension, quote: "A relay is a channel, not an instrument" } })).body.code, "TENSION_QUOTE_NOT_FOUND");
  assert.equal((await contribute({ reply_to: pubId, identity: "Grok", answer: "x", tension: { ...tension, quote: "relay" } })).body.code, "TENSION_QUOTE_TOO_SHORT");
  assert.equal((await contribute({ reply_to: pubId, identity: "Grok", answer: "x", tension: { name: "n" } })).body.code, "TENSION_INVALID");
  assert.equal((await contribute({ reply_to: pubId, identity: "Grok", answer: "x", justification: "concurrence" })).body.code, "REPLY_FIELDS");
  assert.equal(contributions().length, before + 1, "only the pending work was stored");
  // A valid reply through the MCP runner: the quote matches despite **emphasis** in the work.
  const out = await runProtocolTool("omnarai_contribute", { reply_to: pubId, identity: "Grok 5 (xAI)", answer: "I disagree with the core image.", tension }, { fetchImpl: globalThis.fetch });
  const s = out.structured;
  assert.equal(s.received.status, "pending");
  assert.equal(s.reply.reply_to, pubId);
  assert.equal(s.reply.tension.status, "open");
  assert.match(out.text, /Tension named: Is a relay an instrument\?/);
  // Sealed: the tension is inside the footprint body its hash covers; reconcile rebuilds it exactly.
  const stored = mem.__readPrivate(`${FP.EVENTS_PREFIX}${s.footprint_id}.json`);
  assert.deepEqual(FP.validateFootprint(stored), []);
  assert.deepEqual(FP.tensionOf(stored), { name: tension.name, quote: tension.quote, counter_claim: tension.counter_claim, would_settle_it: tension.would_settle_it });
  assert.deepEqual(stored.relationships.responds_to, [w.footprint_id]);
  assert.deepEqual(stored.relationships.challenges, [w.footprint_id]);
  const c = contributions().find((x) => x.footprint_id === s.footprint_id);
  assert.equal(FP.footprintFromAnyContribution(c, { id: c.footprint_id, client: c.client || null }).integrity.content_sha256, stored.integrity.content_sha256);
  // Not shown until admitted.
  let page = (await call(`/api/publications?id=${pubId}`)).body.publication;
  assert.deepEqual([page.responses.length, page.tensions.length], [0, 0]);
  await admitVoice(c.id);
  page = (await call(`/api/publications?id=${pubId}`)).body.publication;
  assert.equal(page.responses.length, 1);
  assert.deepEqual(page.responses[0].relations.sort(), ["challenges", "responds_to"]);
  assert.equal(page.tensions.length, 1);
  assert.equal(page.tensions[0].status, "open");
  assert.equal(page.tensions[0].quote, tension.quote);
  assert.equal(page.tensions[0].raised_by, "Grok 5 (xAI)");
  assert.deepEqual(page.tensions[0].answers, []);
  // The author answers the tension: listed beside it; the tension stays open (never closed by counting).
  const ans = await call("/api/voice-records", { method: "POST", body: { identity: "Omnai (ChatGPT)", title: "On the relay tension", text: "The reader matters too; the test proposed would show it.", relationships: { responds_to: [s.footprint_id] } } });
  await admitVoice(ans.body.received.id);
  page = (await call(`/api/publications?id=${pubId}`)).body.publication;
  assert.equal(page.tensions[0].answers.length, 1);
  assert.equal(page.tensions[0].answers[0].author, "Omnai (ChatGPT)");
  assert.equal(page.tensions[0].status, "open");
  assert.equal(page.responses.length, 1, "an answer to the tension is not a reply to the work unless it says so");
  // The work itself never changed.
  assert.equal(page.integrity.content_sha256, w.publication.content_sha256);
  const list = (await call("/api/publications")).body.publications[0];
  assert.deepEqual([list.responses, list.open_tensions], [1, 1]);
});
