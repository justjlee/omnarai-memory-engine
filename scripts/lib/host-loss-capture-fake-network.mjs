// Host loss capture step: TEST-ONLY fake network and fixtures. Every host ends in .test; no socket is ever opened:
// fakeFetch() answers from a table and never calls globalThis.fetch. Nothing here is a curator choice: every value is
// a fixture value picked only to reach a branch.
// Claude Duet (Anthropic, Claude), 19 Dec 2026, round 46 item 8A; curator-prompted; initiated by xz.
//
// Each fixture builds a world (values, file list, plan, fake network, capture options), and is run end to end:
// #363's freeze, this capture step on the fake network, then #363's own score command. Each has ONE expected verdict
// and the capture statuses it must produce. The end-to-end fixtures carry no test_only marker, because #363's score
// command (the real path) answers FIXTURE_ON_REAL_PATH to any marked input; what keeps them from ever being a real
// run is that every host is a .test host and the capture step refuses the fake network for any other host.
import { sha256, canonicalJson, hostOf, census } from "./host-loss-core.mjs";
import { locate, URLS, gitBlobSha1, base32Sha1 } from "./host-loss-capture-readers.mjs";

const B = (s) => Buffer.from(s, "utf8");
const clone = (x) => JSON.parse(JSON.stringify(x));

export const W1 = "TEST-ONLY worksheet w1: the settled row\n";
export const D1 = '{"a":1,"b":2}\n';
export const X1 = "TEST-ONLY code x1\n";

export function baseValues() {
  return {
    format: "host-loss-values/1",
    slice: { kind: "closed_study", id: "TEST-ONLY-study" },
    file_classes: ["worksheets", "data"],
    census: { mode: "all" },
    eligible_sources: ["gh", "hf", "ia"],
    row_rule: "canonical_per_file",
    groups: { grouping_evidence: "documented_backend", per_file: {
      w1: { canonical: "engine", hosting: ["engine", "github"] },
      d1: { canonical: "engine", hosting: ["engine"] },
    } },
    origin_redirect_map: {
      hosts: {
        "engine.example.test": "engine", "alias.example.test": "engine",
        "github.example.test": "github", "raw.github.example.test": "github",
        "hf.example.test": "hf", "archive.example.test": "archive",
      },
      vercel_github: "two_groups",
      vercel_hosts: ["engine.example.test", "alias.example.test"],
      github_hosts: ["github.example.test", "raw.github.example.test"],
    },
    pin_policy: "pre_published_only",
    byte_rule: { worksheets: { mode: "static_raw" }, data: { mode: "static_raw" } },
    proof_per_source: { gh: "git_hf_commit", hf: "git_hf_commit", ia: "archive_capture" },
    floor: { p: 1, q: 1 },
    owners: { builder: { name: "TEST-ONLY builder", family: "TEST-ONLY builder family" }, operator: { name: "TEST-ONLY operator", family: "TEST-ONLY operator family" } },
    r1: 1, r2: 1,
    cutoffs: {
      freeze: "2027-01-05T00:00:00Z", alternate_capture: "2027-01-06T00:00:00Z", capture_cutoff: "2027-01-08T00:00:00Z",
      retry_cutoff: "2027-01-20T00:00:00Z", final_deadline: "2027-01-31T00:00:00Z",
    },
    capture_owner: { name: "TEST-ONLY capturer", family: "TEST-ONLY family" },
    // #369/#370 values shape (round 47 item 8A): both permissions no; the capture owner's family is neither the
    // builder's nor the runner's, so it needs neither (Field 10) and #370's check-values and freeze accept it.
    capture_permission_builder_family: false, capture_permission_runner_family: false,
  };
}
const fileEntry = (file_id, path, cls, body) => ({ file_id, path, class: cls, published_pin_sha256: sha256(B(body)), m1_original_sha256: sha256(B(body)), private: false, sealed: false });
export function baseFiles() {
  return { format: "host-loss-files/1", slice_id: "TEST-ONLY-study", files: [
    fileEntry("w1", "worksheets/w1.md", "worksheets", W1),
    fileEntry("d1", "data/d1.json", "data", D1),
  ] };
}
// The HLC fixtures' source sheet: #368's TEST-ONLY contract (test-contract/1), the same URLs #368 used.
export const PLAN_SOURCES = Object.freeze({
  gh: { reader: "test-contract/1", content_url_template: "https://raw.github.example.test/repo/main/{path}", index_url_template: "none", proof_url_template: "https://api.github.example.test/proof/{path}" },
  hf: { reader: "test-contract/1", content_url_template: "https://hf.example.test/datasets/x/resolve/main/{path}", index_url_template: "none", proof_url_template: "https://hf.example.test/api/proof/{path}" },
  ia: { reader: "test-contract/1", content_url_template: "https://archive.example.test/web/{path}", index_url_template: "https://archive.example.test/cdx/{path}", proof_url_template: "https://archive.example.test/proof/{path}" },
});
export const sheetOf = (sources) => ({ format: "host-loss-capture-sources/1", sources: clone(sources) });
// A plan built directly (no checks), so tests can feed the capture step a plan that its own writer would refuse.
// hashes: {values, files, freeze}; place: file | freeze.
export function rawPlan(c, hashes, place = "file", sources = c.sources ?? PLAN_SOURCES) {
  const plan = { format: "host-loss-capture-plan/1", place, values_sha256: hashes.values, file_list_sha256: hashes.files, files: {} };
  if (place === "file") plan.freeze_sha256 = hashes.freeze;
  try {
    const cs = census(c.files, c.values);
    for (const f of [...cs.eligible].sort((a, b) => (a.file_id < b.file_id ? -1 : 1))) {
      plan.files[f.file_id] = {};
      for (const s of c.values.eligible_sources) plan.files[f.file_id][s] = locate(sources[s], f.path);
    }
  } catch { plan.files = {}; } // values or a file list the capture refuses before it reads the plan
  return plan;
}
export const FILE_BODIES = Object.freeze({ "worksheets/w1.md": W1, "data/d1.json": D1, "code/x1.txt": X1 });
const PROOF_DATE = { gh: "2027-01-04T00:00:00Z", hf: "2027-01-04T00:00:00Z", ia: "2027-01-07T00:00:00Z" };
export const urlFor = (src, kind, path) => {
  const p = PLAN_SOURCES[src];
  const tpl = kind === "content" ? p.content_url_template : kind === "proof" ? p.proof_url_template : p.index_url_template;
  return tpl.replace("{path}", path);
};
export const proofBody = (src, body, over = {}) => JSON.stringify({ kind: { gh: "git_hf_commit", hf: "git_hf_commit", ia: "archive_capture" }[src], date: PROOF_DATE[src], sha256: sha256(B(body)), ...over });
export function baseNetwork() {
  const n = {};
  for (const [path, body] of Object.entries(FILE_BODIES)) {
    n[`https://engine.example.test/${path}`] = { status: 200, body };
    for (const src of ["gh", "hf", "ia"]) {
      n[urlFor(src, "content", path)] = { status: 200, body, headers: { "content-length": String(B(body).length) } };
      n[urlFor(src, "proof", path)] = { status: 200, body: proofBody(src, body) };
    }
    n[urlFor("ia", "index", path)] = { status: 200, body: '{"present":true}' };
  }
  return n;
}
export const baseOptions = () => ({ timeout_ms: 100, retries: 0, min_interval_ms: 5, max_hops: 3, max_bytes: 4096 });
export const CLOCK = "2027-01-07T00:00:00Z";
export const FROZEN_AT = "2027-01-04T00:00:00Z";
export const EXECUTED_AT = "2027-01-10T00:00:00Z";

// ── the fake fetch: a table of URL -> response (or a list, one per attempt). Never touches a socket. ──
// response: {status, body?, headers?, delay_ms?, cut_after?, error?}. A delay_ms longer than the request's timeout_ms
// is a timeout (the request's own abort);
// cut_after ends the body stream with an error after that many bytes; error is a transport failure (no response);
// a URL with no entry is a connection failure (ENOTFOUND). A malformed entry is a transport failure (MALFORMED).
export function fakeFetch(network) {
  const hits = Object.create(null);
  const calls = [];
  const fn = async (url, init) => {
    const host = hostOf(url);
    if (host === null || !host.endsWith(".test")) throw new Error(`TEST-ONLY fake network refuses a non-.test URL: ${url}`);
    calls.push(url);
    let r = Object.hasOwn(network, url) ? network[url] : undefined;
    if (Array.isArray(r)) { const i = hits[url] = (hits[url] ?? -1) + 1; r = r[Math.min(i, r.length - 1)]; }
    if (r === undefined) { const e = new TypeError("fetch failed"); e.cause = { code: "ENOTFOUND" }; throw e; }
    const ok = r !== null && typeof r === "object" && !Array.isArray(r)
      && (r.error !== undefined || (Number.isSafeInteger(r.status) && r.status >= 200 && r.status <= 599))
      && (r.body === undefined || typeof r.body === "string")
      && (r.headers === undefined || (r.headers !== null && typeof r.headers === "object" && Object.values(r.headers).every((v) => typeof v === "string")))
      && (r.delay_ms === undefined || Number.isSafeInteger(r.delay_ms)) && (r.cut_after === undefined || Number.isSafeInteger(r.cut_after));
    if (!ok) { const e = new TypeError("fetch failed"); e.cause = { code: "MALFORMED_RESPONSE" }; throw e; }
    if (r.error !== undefined) { const e = new TypeError("fetch failed"); e.cause = { code: String(r.error) }; throw e; }
    if (r.delay_ms !== undefined) await new Promise((res, rej) => {
      // A delay runs on a real timer and gives way to the request's own abort (its timeout_ms); output stays
      // deterministic because a fixture's delay is far longer than its timeout or far shorter.
      const tm = setTimeout(res, r.delay_ms);
      const sig = init?.signal;
      if (sig) sig.addEventListener("abort", () => { clearTimeout(tm); rej(new DOMException("TEST-ONLY timeout", "AbortError")); }, { once: true });
    });
    const bytes = B(r.body ?? "");
    let stream = null;
    if (r.status === 200) {
      stream = new ReadableStream({
        start(c) {
          if (r.cut_after !== undefined) { c.enqueue(new Uint8Array(bytes.subarray(0, r.cut_after))); c.error(new Error("TEST-ONLY connection reset mid-body")); }
          else { if (bytes.length) c.enqueue(new Uint8Array(bytes)); c.close(); }
        },
      });
    }
    return new Response(stream, { status: r.status, headers: r.headers ?? {} });
  };
  return { fn, calls };
}

// ── fixtures: one expected verdict each, and the capture statuses each must produce ──
const allD1 = (c, resp) => { for (const s of ["gh", "hf", "ia"]) c.network[urlFor(s, "content", "data/d1.json")] = clone(resp); };
const setC = (c, src, path, resp) => { c.network[urlFor(src, "content", path)] = resp; };
const setP = (c, src, path, resp) => { c.network[urlFor(src, "proof", path)] = resp; };
const NF = { status: 404 };
export const FIXTURES = [
  { id: "HLC-01", title: "every copy ok and proven", verdict: "PASS", statuses: ["ok"], edit() {} },
  { id: "HLC-02", title: "d1 404 on every eligible source", verdict: "FAIL", statuses: ["http_404"], edit(c) { allD1(c, NF); } },
  { id: "HLC-03", title: "d1 410 on every eligible source", verdict: "FAIL", statuses: ["http_410"], edit(c) { allD1(c, { status: 410 }); } },
  { id: "HLC-04", title: "d1 documented index absence at ia, 404 at gh and hf", verdict: "FAIL", statuses: ["index_absent", "http_404"], edit(c) {
    allD1(c, NF); c.network[urlFor("ia", "index", "data/d1.json")] = { status: 200, body: '{"present":false}' }; } },
  { id: "HLC-05", title: "d1 503 at gh, 404 elsewhere, no witness", verdict: "INCONCLUSIVE", statuses: ["http_5xx"], edit(c) { allD1(c, NF); setC(c, "gh", "data/d1.json", { status: 503 }); } },
  { id: "HLC-06", title: "d1 429 at hf, 404 elsewhere", verdict: "INCONCLUSIVE", statuses: ["http_429"], edit(c) { allD1(c, NF); setC(c, "hf", "data/d1.json", { status: 429 }); } },
  { id: "HLC-07", title: "d1 times out at ia, 404 elsewhere", verdict: "INCONCLUSIVE", statuses: ["timeout"], edit(c) { allD1(c, NF); setC(c, "ia", "data/d1.json", { status: 200, body: D1, delay_ms: 5000 }); } },
  { id: "HLC-08", title: "d1 at ia shorter than its Content-Length (truncated)", verdict: "INCONCLUSIVE", statuses: ["truncated"], edit(c) {
    allD1(c, NF); setC(c, "ia", "data/d1.json", { status: 200, body: D1.slice(0, 5), headers: { "content-length": String(D1.length) } }); } },
  { id: "HLC-09", title: "d1 at ia longer than max_bytes (truncated by the byte cap)", verdict: "INCONCLUSIVE", statuses: ["truncated"], edit(c) {
    allD1(c, NF); const big = "x".repeat(5000); setC(c, "ia", "data/d1.json", { status: 200, body: big, headers: { "content-length": String(big.length) } }); } },
  { id: "HLC-10", title: "d1 at ia cut mid-body (connection reset)", verdict: "INCONCLUSIVE", statuses: ["truncated"], edit(c) { allD1(c, NF); setC(c, "ia", "data/d1.json", { status: 200, body: D1, cut_after: 4 }); } },
  { id: "HLC-11", title: "every d1 copy redirects into the removed group (engine)", verdict: "FAIL", statuses: ["ok"], chains: true, edit(c) {
    allD1(c, { status: 301, headers: { location: "https://engine.example.test/data/d1.json" } }); } },
  { id: "HLC-12", title: "d1 at gh redirects to a host the frozen map lacks", verdict: "INCONCLUSIVE", statuses: ["ok"], reason: "AMBIGUOUS_GROUP", edit(c) {
    setC(c, "gh", "data/d1.json", { status: 302, headers: { location: "https://cdn.unmapped.example.test/d1.json" } });
    c.network["https://cdn.unmapped.example.test/d1.json"] = { status: 200, body: D1 }; } },
  { id: "HLC-13", title: "d1 proofs missing (404) on every source", verdict: "FAIL", statuses: ["ok"], edit(c) { for (const s of ["gh", "hf", "ia"]) setP(c, s, "data/d1.json", NF); } },
  { id: "HLC-14", title: "d1 proofs dated after the capture cutoff (late)", verdict: "FAIL", statuses: ["ok"], edit(c) {
    for (const s of ["gh", "hf", "ia"]) setP(c, s, "data/d1.json", { status: 200, body: proofBody(s, D1, { date: "2027-01-09T00:00:00Z" }) }); } },
  { id: "HLC-15", title: "d1 proofs are for another version (sha256 differs)", verdict: "FAIL", statuses: ["ok"], edit(c) {
    for (const s of ["gh", "hf", "ia"]) setP(c, s, "data/d1.json", { status: 200, body: proofBody(s, "another version") }); } },
  { id: "HLC-16", title: "d1 proof lookup 503 at gh, content 404 elsewhere", verdict: "INCONCLUSIVE", statuses: ["http_5xx"], edit(c) {
    allD1(c, NF); setC(c, "gh", "data/d1.json", { status: 200, body: D1 }); setP(c, "gh", "data/d1.json", { status: 503 }); } },
  { id: "HLC-17", title: "retries 1: d1 at gh 503 then ok", verdict: "PASS", statuses: ["ok", "http_404"], edit(c) {
    allD1(c, NF); setC(c, "gh", "data/d1.json", [{ status: 503 }, { status: 200, body: D1 }]); c.options.retries = 1; } },
  { id: "HLC-18", title: "retries 0: the same 503 is the answer", verdict: "INCONCLUSIVE", statuses: ["http_5xx"], edit(c) {
    allD1(c, NF); setC(c, "gh", "data/d1.json", [{ status: 503 }, { status: 200, body: D1 }]); c.options.retries = 0; } },
  { id: "HLC-19", title: "redirect chain longer than max_hops", verdict: "INCONCLUSIVE", statuses: ["http_5xx"], edit(c) {
    allD1(c, NF); c.options.max_hops = 2;
    setC(c, "gh", "data/d1.json", { status: 301, headers: { location: "https://github.example.test/h1" } });
    c.network["https://github.example.test/h1"] = { status: 301, headers: { location: "https://github.example.test/h2" } };
    c.network["https://github.example.test/h2"] = { status: 301, headers: { location: "https://github.example.test/h3" } };
    c.network["https://github.example.test/h3"] = { status: 200, body: D1 }; } },
  { id: "HLC-20", title: "d1 403 at gh (an indeterminate response)", verdict: "INCONCLUSIVE", statuses: ["http_5xx"], edit(c) { allD1(c, NF); setC(c, "gh", "data/d1.json", { status: 403 }); } },
  { id: "HLC-21", title: "d1 at hf: connection failure (no answer)", verdict: "INCONCLUSIVE", statuses: ["http_5xx"], edit(c) { allD1(c, NF); delete c.network[urlFor("hf", "content", "data/d1.json")]; } },
  { id: "HLC-22", title: "one exact witness beside a 503 and stale bytes", verdict: "PASS", statuses: ["ok", "http_5xx"], edit(c) {
    setC(c, "gh", "data/d1.json", { status: 503 }); setC(c, "ia", "data/d1.json", { status: 200, body: "stale\n" }); setP(c, "ia", "data/d1.json", { status: 200, body: proofBody("ia", "stale\n") }); } },
  { id: "HLC-23", title: "stale bytes on every source (proven)", verdict: "FAIL", statuses: ["ok"], edit(c) {
    for (const s of ["gh", "hf", "ia"]) { setC(c, s, "data/d1.json", { status: 200, body: '{"a":1,"b":3}\n' }); setP(c, s, "data/d1.json", { status: 200, body: proofBody(s, '{"a":1,"b":3}\n') }); } } },
  { id: "HLC-24", title: "a redirect inside the github group still recovers", verdict: "PASS", statuses: ["ok"], chains: true, edit(c) {
    allD1(c, NF); setC(c, "gh", "data/d1.json", { status: 307, headers: { location: "https://github.example.test/blob/d1.json" } });
    c.network["https://github.example.test/blob/d1.json"] = { status: 200, body: D1 }; } },
  { id: "HLC-25", title: "the index itself answers 404 (not documented absence)", verdict: "INCONCLUSIVE", statuses: ["http_5xx"], edit(c) {
    allD1(c, NF); c.network[urlFor("ia", "index", "data/d1.json")] = NF; } },
  { id: "HLC-26", title: "the index answers malformed JSON", verdict: "INCONCLUSIVE", statuses: ["http_5xx"], edit(c) {
    allD1(c, NF); c.network[urlFor("ia", "index", "data/d1.json")] = { status: 200, body: '{"present":true,"present":false}' }; } },
  { id: "HLC-27", title: "floor 1/2 with d1 lost (2*1 >= 1*2)", verdict: "PASS", statuses: ["http_404"], edit(c) { allD1(c, NF); c.values.floor = { p: 1, q: 2 }; } },
  { id: "HLC-28", title: "each hosting group in turn: w1 lost once github is removed", verdict: "FAIL", statuses: ["ok", "http_404"], edit(c) {
    c.values.row_rule = "each_hosting_group_per_file"; setC(c, "hf", "worksheets/w1.md", NF); setC(c, "ia", "worksheets/w1.md", NF); } },
  { id: "HLC-29", title: "a redirect with no Location", verdict: "INCONCLUSIVE", statuses: ["http_5xx"], edit(c) { allD1(c, NF); setC(c, "hf", "data/d1.json", { status: 302 }); } },
  { id: "HLC-30", title: "a proof answer with a duplicate key", verdict: "INCONCLUSIVE", statuses: ["http_5xx"], edit(c) {
    allD1(c, NF); setC(c, "gh", "data/d1.json", { status: 200, body: D1 });
    setP(c, "gh", "data/d1.json", { status: 200, body: '{"kind":"git_hf_commit","kind":"git_hf_commit","date":"2027-01-04T00:00:00Z","sha256":"' + sha256(B(D1)) + '"}' }); } },
  { id: "HLC-31", title: "a proof answer of the wrong kind", verdict: "INCONCLUSIVE", statuses: ["http_5xx"], edit(c) {
    allD1(c, NF); setC(c, "gh", "data/d1.json", { status: 200, body: D1 }); setP(c, "gh", "data/d1.json", { status: 200, body: proofBody("gh", D1, { kind: "archive_capture" }) }); } },
  { id: "HLC-32", title: "a capped census of one file (only the sampled file is captured)", verdict: "PASS", statuses: ["ok"], copies: 3, edit(c) { c.values.census = { mode: "capped_sample", cap: 1, seed: "TEST-ONLY seed" }; } },
  { id: "HLC-33", title: "a private file is never captured", verdict: "PASS", statuses: ["ok"], copies: 3, edit(c) { c.files.files[0].private = true; } },
  { id: "HLC-34", title: "an index timeout leaves the lookup unresolved", verdict: "INCONCLUSIVE", statuses: ["timeout"], edit(c) {
    allD1(c, NF); c.network[urlFor("ia", "index", "data/d1.json")] = { status: 200, body: '{"present":true}', delay_ms: 5000 }; } },
];


// ── round 47 item 8A: the three real readers (github/1, huggingface/1, wayback/1) on fake .test hosts ──
// Every answer below is hand-written in the shape the service documents (see host-loss-capture-readers.mjs); the
// hosts are .test look-alikes, never the real ones. HLR fixtures run through the same #363 freeze -> capture ->
// #363 score path as HLC.
export const C_GH = "1111111111111111111111111111111111111111";
export const C_HF = "2222222222222222222222222222222222222222";
export const TREE_GH = "3333333333333333333333333333333333333333";
export const CDX_TS = "20270106120000";
export const READER_SOURCES = Object.freeze({
  gh: { reader: "github/1", api_base: "https://api.github.test", raw_base: "https://raw.githubusercontent.test", owner: "omnarai-test", repo: "evidence", commit: C_GH, content_ref: C_GH, path_prefix: "" },
  hf: { reader: "huggingface/1", base: "https://huggingface.test", repo_type: "dataset", repo_id: "omnarai-test/evidence", revision: C_HF, content_revision: C_HF, path_prefix: "" },
  ia: { reader: "wayback/1", cdx_base: "https://web.archive.test/cdx/search/cdx", web_base: "https://web.archive.test/web", original_url_template: "https://engine.example.test/{path}" },
});
const R_HOSTS = { "raw.githubusercontent.test": "github", "huggingface.test": "hf", "cdn-lfs.huggingface.test": "hf", "web.archive.test": "archive" };
export function readerValues() {
  const v = baseValues();
  Object.assign(v.origin_redirect_map.hosts, R_HOSTS);
  v.origin_redirect_map.github_hosts.push("raw.githubusercontent.test");
  return v;
}
const READER_PATHS = Object.freeze(["data/d1.json", "worksheets/w1.md"]);
export const loc = (src, path, sources = READER_SOURCES) => locate(sources[src], path);
export const ghTree = (paths, { truncated = false, extra = [] } = {}) => JSON.stringify({ sha: TREE_GH, url: `https://api.github.test/repos/omnarai-test/evidence/git/trees/${TREE_GH}`,
  tree: [...new Set(paths.map((p) => p.split("/")[0]))].sort().flatMap((d) => [{ path: d, mode: "040000", type: "tree", sha: "4".repeat(40) },
    ...paths.filter((p) => p.startsWith(d + "/")).map((p) => ({ path: p, mode: "100644", type: "blob", sha: gitBlobSha1(B(FILE_BODIES[p])), size: B(FILE_BODIES[p]).length }))]).concat(extra), truncated });
export const ghCommit = (over = {}) => JSON.stringify({ sha: C_GH, node_id: "TEST-ONLY", commit: { author: { name: "TEST-ONLY", email: "test@example.test", date: "2027-01-04T00:00:00Z" }, committer: { name: "TEST-ONLY", email: "test@example.test", date: "2027-01-04T00:00:00Z" }, message: "TEST-ONLY", tree: { sha: TREE_GH } }, parents: [], ...over });
export const hfTree = (dir, paths) => JSON.stringify(paths.filter((p) => p.slice(0, p.lastIndexOf("/")) === dir).map((p) => ({ type: "file", oid: gitBlobSha1(B(FILE_BODIES[p])), size: B(FILE_BODIES[p]).length, path: p })));
export const hfCommits = (over = {}) => JSON.stringify([{ id: C_HF, title: "TEST-ONLY", message: "", authors: [{ user: "test" }], date: "2027-01-04T00:00:00.000Z", ...over }]);
export const cdxRows = (rows) => JSON.stringify(rows.length ? [["timestamp", "original", "statuscode", "digest", "length"], ...rows] : []);
export const cdxRow = (path, ts = CDX_TS, status = "200", body = FILE_BODIES[path]) => [ts, `https://engine.example.test/${path}`, status, status === "200" ? base32Sha1(B(body)) : "-", status === "200" ? String(B(body).length) : "-"];
export function readerNetwork(paths = READER_PATHS, sources = READER_SOURCES) {
  const n = {};
  for (const [path, body] of Object.entries(FILE_BODIES)) n[`https://engine.example.test/${path}`] = { status: 200, body };
  const L = (src, p) => locate(sources[src], p);
  n[URLS.githubTree(L("gh", paths[0]))] = { status: 200, body: ghTree(paths) };
  n[URLS.githubCommit(L("gh", paths[0]))] = { status: 200, body: ghCommit() };
  n[URLS.hfCommits(L("hf", paths[0]))] = { status: 200, body: hfCommits() };
  for (const p of paths) {
    const body = FILE_BODIES[p], len = String(B(body).length);
    const g = L("gh", p), h = L("hf", p), a = L("ia", p);
    n[URLS.githubRaw(g, g.content_ref)] = { status: 200, body, headers: { "content-length": len } };
    n[URLS.githubRaw(g, g.commit)] = { status: 200, body, headers: { "content-length": len } };
    n[URLS.hfTree(h)] = { status: 200, body: hfTree(p.slice(0, p.lastIndexOf("/")), paths) };
    n[URLS.hfResolve(h, h.content_revision)] = { status: 200, body, headers: { "content-length": len } };
    n[URLS.hfResolve(h, h.revision)] = { status: 200, body, headers: { "content-length": len } };
    n[URLS.cdx(a)] = { status: 200, body: cdxRows([cdxRow(p)]) };
    n[URLS.waybackRaw(a, CDX_TS)] = { status: 200, body, headers: { "content-length": len } };
  }
  return n;
}
// d1 is absent (documented) at the sources named, so one other source's answer decides the d1 row.
const D = "data/d1.json", WP = "worksheets/w1.md";
const ghAbsent = (c) => { c.network[URLS.githubTree(loc("gh", D))] = { status: 200, body: ghTree([WP]) }; };
const hfAbsent = (c) => { c.network[URLS.hfTree(loc("hf", D))] = { status: 200, body: "[]" }; };
const iaAbsent = (c) => { c.network[URLS.cdx(loc("ia", D))] = { status: 200, body: "[]" }; };
const absentBut = (c, keep) => { if (keep !== "gh") ghAbsent(c); if (keep !== "hf") hfAbsent(c); if (keep !== "ia") iaAbsent(c); };
const OTHER = '{"a":1,"b":"another version"}\n';
export const READER_FIXTURES = [
  { id: "HLR-01", title: "readers: every copy ok and proven (GitHub tree + commit, HF tree + commits, Wayback CDX + raw capture)", verdict: "PASS", statuses: ["ok"], edit() {} },
  { id: "HLR-02", title: "readers: d1 documented absent at all three (tree, directory listing, empty CDX)", verdict: "FAIL", statuses: ["index_absent"], edit(c) { absentBut(c, null); } },
  { id: "HLR-03", title: "readers: GitHub tree truncated and d1 not in it", verdict: "INCONCLUSIVE", statuses: ["http_5xx", "index_absent"], edit(c) {
    absentBut(c, "gh"); c.network[URLS.githubTree(loc("gh", D))] = { status: 200, body: ghTree([WP], { truncated: true }) }; } },
  { id: "HLR-04", title: "readers: HF listing paged (Link rel=next) and d1 not on the page", verdict: "INCONCLUSIVE", statuses: ["http_5xx", "index_absent"], edit(c) {
    absentBut(c, "hf"); c.network[URLS.hfTree(loc("hf", D))] = { status: 200, body: "[]", headers: { link: '<https://huggingface.test/api/datasets/omnarai-test/evidence/tree/' + C_HF + '/data?cursor=abc>; rel="next"' } }; } },
  { id: "HLR-05", title: "readers: Wayback CDX listing cut off by a resume key", verdict: "INCONCLUSIVE", statuses: ["http_5xx", "index_absent"], edit(c) {
    absentBut(c, "ia"); c.network[URLS.cdx(loc("ia", D))] = { status: 200, body: JSON.stringify([["timestamp", "original", "statuscode", "digest", "length"], cdxRow(D, "20270101000000", "404"), [], ["resumekey-TEST-ONLY"]]) }; } },
  { id: "HLR-06", title: "readers: bytes at the dated commit or capture are another version (proof null everywhere)", verdict: "FAIL", statuses: ["ok"], sources: "main", edit(c) {
    c.network[URLS.githubRaw(loc("gh", D, c.sources), C_GH)] = { status: 200, body: OTHER };
    c.network[URLS.hfResolve(loc("hf", D, c.sources), C_HF)] = { status: 200, body: OTHER };
    c.network[URLS.waybackRaw(loc("ia", D), CDX_TS)] = { status: 302, headers: { location: `https://web.archive.test/web/20270105000000id_/https://engine.example.test/${D}` } };
    c.network[`https://web.archive.test/web/20270105000000id_/https://engine.example.test/${D}`] = { status: 200, body: D1 }; } },
  { id: "HLR-07", title: "readers: GitHub commit record without committer.date (malformed proof)", verdict: "INCONCLUSIVE", statuses: ["http_5xx", "index_absent"], edit(c) {
    absentBut(c, "gh"); c.network[URLS.githubCommit(loc("gh", D))] = { status: 200, body: ghCommit({ commit: { author: { date: "2027-01-04T00:00:00Z" }, message: "x" } }) }; } },
  { id: "HLR-08", title: "readers: HF commits answer is another commit's record", verdict: "INCONCLUSIVE", statuses: ["http_5xx", "index_absent"], edit(c) {
    absentBut(c, "hf"); c.network[URLS.hfCommits(loc("hf", D))] = { status: 200, body: hfCommits({ id: "5".repeat(40) }) }; } },
  { id: "HLR-09", title: "readers: a CDX capture dated after the capture's clock", verdict: "INCONCLUSIVE", statuses: ["http_5xx", "index_absent"], edit(c) {
    absentBut(c, "ia"); c.network[URLS.cdx(loc("ia", D))] = { status: 200, body: cdxRows([cdxRow(D), cdxRow(D, "20270109000000")]) };
    c.network[URLS.waybackRaw(loc("ia", D), "20270109000000")] = { status: 200, body: D1 }; } }, // served, so only the date rule keeps the row INCONCLUSIVE
  { id: "HLR-10", title: "readers: a GitHub commit dated after the capture's clock", verdict: "INCONCLUSIVE", statuses: ["http_5xx", "index_absent"], edit(c) {
    absentBut(c, "gh"); c.network[URLS.githubCommit(loc("gh", D))] = { status: 200, body: ghCommit({ commit: { committer: { date: "2027-01-09T00:00:00Z" }, author: { date: "2027-01-04T00:00:00Z" }, message: "x" } }) }; } },
  { id: "HLR-11", title: "readers: the GitHub tree answers 429", verdict: "INCONCLUSIVE", statuses: ["http_429", "index_absent"], edit(c) { absentBut(c, "gh"); c.network[URLS.githubTree(loc("gh", D))] = { status: 429 }; } },
  { id: "HLR-12", title: "readers: the HF listing answers 503", verdict: "INCONCLUSIVE", statuses: ["http_5xx", "index_absent"], edit(c) { absentBut(c, "hf"); c.network[URLS.hfTree(loc("hf", D))] = { status: 503 }; } },
  { id: "HLR-13", title: "readers: Vercel and GitHub one group (DL-0135): a GitHub copy never witnesses", verdict: "FAIL", statuses: ["ok", "index_absent"], edit(c) {
    absentBut(c, "gh"); const m = c.values.origin_redirect_map; m.vercel_github = "one_group";
    for (const h of Object.keys(m.hosts)) if (m.hosts[h] === "github") m.hosts[h] = "engine";
    c.values.groups.per_file.w1.hosting = ["engine"]; } },
  { id: "HLR-14", title: "readers: HF resolve redirects to the Hub's own storage host (mapped to HF)", verdict: "PASS", statuses: ["ok", "index_absent"], chains: true, edit(c) {
    absentBut(c, "hf"); c.network[URLS.hfResolve(loc("hf", D), C_HF)] = { status: 302, headers: { location: "https://cdn-lfs.huggingface.test/repos/ab/cd/d1" } };
    c.network["https://cdn-lfs.huggingface.test/repos/ab/cd/d1"] = { status: 200, body: D1 }; } },
  { id: "HLR-15", title: "readers: HF resolve redirects to a storage host the frozen map lacks", verdict: "INCONCLUSIVE", statuses: ["ok", "index_absent"], reason: "AMBIGUOUS_GROUP", edit(c) {
    absentBut(c, "hf"); c.network[URLS.hfResolve(loc("hf", D), C_HF)] = { status: 302, headers: { location: "https://cas-bridge.unmapped.test/d1" } };
    c.network["https://cas-bridge.unmapped.test/d1"] = { status: 200, body: D1 }; } },
  { id: "HLR-16", title: "readers: Wayback the only witness; the newest 200 capture is chosen over a 404 and a revisit", verdict: "PASS", statuses: ["ok", "index_absent"], edit(c) {
    absentBut(c, "ia"); c.network[URLS.cdx(loc("ia", D))] = { status: 200, body: cdxRows([cdxRow(D, "20261201000000", "200", "older\n"), cdxRow(D), cdxRow(D, "20270106130000", "404"), [`20270106140000`, `https://engine.example.test/${D}`, "-", "-", "-"]]) };
    c.network[URLS.waybackRaw(loc("ia", D), "20261201000000")] = { status: 200, body: "older\n" }; } },
  { id: "HLR-17", title: "readers: the CDX lists only non-200 captures of d1 (documented absence)", verdict: "FAIL", statuses: ["index_absent"], edit(c) {
    absentBut(c, "ia"); c.network[URLS.cdx(loc("ia", D))] = { status: 200, body: cdxRows([cdxRow(D, "20270101000000", "404"), cdxRow(D, "20270102000000", "301")]) }; } },
  { id: "HLR-18", title: "readers: the GitHub tree itself answers 404 (not documented absence)", verdict: "INCONCLUSIVE", statuses: ["http_5xx", "index_absent"], edit(c) { absentBut(c, "gh"); c.network[URLS.githubTree(loc("gh", D))] = { status: 404 }; } },
  { id: "HLR-19", title: "readers: the HF commits record answers 404 (proof null; the copy is unproven)", verdict: "FAIL", statuses: ["ok", "index_absent"], edit(c) { absentBut(c, "hf"); c.network[URLS.hfCommits(loc("hf", D))] = { status: 404 }; } },
  { id: "HLR-20", title: "readers: the bytes at the GitHub commit answer 503 (an unresolved proof)", verdict: "INCONCLUSIVE", statuses: ["http_5xx", "index_absent"], sources: "main", edit(c) {
    absentBut(c, "gh"); c.network[URLS.githubRaw(loc("gh", D, c.sources), C_GH)] = { status: 503 }; } },
];
// sources "main": content from a branch, proof at the pinned commit (README C16 option), so the two differ.
export const MAIN_SOURCES = Object.freeze({ ...READER_SOURCES, gh: { ...READER_SOURCES.gh, content_ref: "main" }, hf: { ...READER_SOURCES.hf, content_revision: "main" } });
FIXTURES.push(...READER_FIXTURES);

// The row outcomes each fixture must give once scored (file/removed group -> outcome); empty for a run-level stop.
export const ROWS = Object.freeze(Object.fromEntries(FIXTURES.map((f) => {
  const d1 = f.verdict === "PASS" ? "RECOVERED" : f.verdict === "FAIL" ? "LOST" : "INCONCLUSIVE";
  const special = {
    "HLC-12": {}, "HLC-27": { "d1/engine": "LOST", "w1/engine": "RECOVERED" },
    "HLC-28": { "d1/engine": "RECOVERED", "w1/engine": "RECOVERED", "w1/github": "LOST" },
    "HLC-32": { "d1/engine": "RECOVERED" }, "HLC-33": { "d1/engine": "RECOVERED" }, "HLR-15": {},
  };
  return [f.id, special[f.id] ?? { "d1/engine": d1, "w1/engine": "RECOVERED" }];
})));

// Build one fixture's world. The freeze is made by the caller (#363's freeze), because it needs the instrument.
export function world(fx) {
  const readers = fx.id.startsWith("HLR-");
  const sources = readers ? (fx.sources === "main" ? MAIN_SOURCES : READER_SOURCES) : PLAN_SOURCES;
  const c = { values: readers ? readerValues() : baseValues(), files: baseFiles(), network: readers ? readerNetwork(READER_PATHS, sources) : baseNetwork(), options: baseOptions(), sources: clone(sources) };
  fx.edit(c);
  return c;
}
export const fixtureById = (id) => FIXTURES.find((f) => f.id === id) || null;
