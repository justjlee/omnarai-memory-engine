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
import { sha256, canonicalJson, hostOf } from "./host-loss-core.mjs";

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
export const PLAN_SOURCES = Object.freeze({
  gh: { content_url_template: "https://raw.github.example.test/repo/main/{path}", index: { mode: "none" }, proof_url_template: "https://api.github.example.test/proof/{path}" },
  hf: { content_url_template: "https://hf.example.test/datasets/x/resolve/main/{path}", index: { mode: "none" }, proof_url_template: "https://hf.example.test/api/proof/{path}" },
  ia: { content_url_template: "https://archive.example.test/web/{path}", index: { mode: "present-json/1", url_template: "https://archive.example.test/cdx/{path}" }, proof_url_template: "https://archive.example.test/proof/{path}" },
});
export const basePlan = (freezeSha) => ({ format: "host-loss-capture-plan/1", freeze_sha256: freezeSha, sources: clone(PLAN_SOURCES) });
export const FILE_BODIES = Object.freeze({ "worksheets/w1.md": W1, "data/d1.json": D1, "code/x1.txt": X1 });
const PROOF_DATE = { gh: "2027-01-04T00:00:00Z", hf: "2027-01-04T00:00:00Z", ia: "2027-01-07T00:00:00Z" };
export const urlFor = (src, kind, path) => {
  const p = PLAN_SOURCES[src];
  const tpl = kind === "content" ? p.content_url_template : kind === "proof" ? p.proof_url_template : p.index.url_template;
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

// The row outcomes each fixture must give once scored (file/removed group -> outcome); empty for a run-level stop.
export const ROWS = Object.freeze(Object.fromEntries(FIXTURES.map((f) => {
  const d1 = f.verdict === "PASS" ? "RECOVERED" : f.verdict === "FAIL" ? "LOST" : "INCONCLUSIVE";
  const special = {
    "HLC-12": {}, "HLC-27": { "d1/engine": "LOST", "w1/engine": "RECOVERED" },
    "HLC-28": { "d1/engine": "RECOVERED", "w1/engine": "RECOVERED", "w1/github": "LOST" },
    "HLC-32": { "d1/engine": "RECOVERED" }, "HLC-33": { "d1/engine": "RECOVERED" },
  };
  return [f.id, special[f.id] ?? { "d1/engine": d1, "w1/engine": "RECOVERED" }];
})));

// Build one fixture's world. The freeze is made by the caller (#363's freeze), because it needs the instrument.
export function world(fx) {
  const c = { values: baseValues(), files: baseFiles(), network: baseNetwork(), options: baseOptions(), planEdit: null };
  fx.edit(c);
  return c;
}
export const fixtureById = (id) => FIXTURES.find((f) => f.id === id) || null;
