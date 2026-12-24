// Host loss: TEST-ONLY fake network and the rehearsal scenarios. Every host here ends in .test (never a real host),
// every value is a fixture value marked test_only, and nothing here is a curator choice.
// Claude chat (Anthropic, Claude Opus 5.5), 18 Dec 2026, round 45 item 9A; curator-prompted; initiated by xz.
// Round 46 item 9A (19 Dec 2026): owners carry families; the two capture permissions; HL-F52, HL-F53.
//
// (f) Each scenario builds values, a frozen file list, a freeze and a capture (by "fetching" from the fake network
// below while the original still exists), then runs the real scorer offline. Each has ONE expected verdict and, where
// it matters, the expected outcome of each row. Together they reach every verdict, every row outcome and every branch
// of the first-fit order (checked by coverage() below and by the test file).
import { sha256, canonicalJson, freezeRecord, scoreRun } from "./host-loss-core.mjs";

const clone = (x) => JSON.parse(JSON.stringify(x));
const B = (s) => Buffer.from(s, "utf8");

export const TEST_SERIALIZERS = Object.freeze({
  // Execution-failure probe: a serializer that throws. Exists only in the rehearsal; the real path refuses its name.
  "explode@1": () => { throw new Error("TEST-ONLY serializer explode@1 threw"); },
});

const W1 = "TEST-ONLY worksheet w1: the settled row\n";
const D1 = '{"a":1,"b":2}\n';
const X1 = "TEST-ONLY code x1\n";
const D1_CANON = '{"a":1,"b":2}';

function baseValues() {
  return {
    format: "host-loss-values/1", test_only: true,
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
        "mirror.example.test": "mirror",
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
    // round 46 item 9A: fixture permissions are both no; the base capturer's family is neither the builder's nor the
    // runner's, so no permission is needed and the base run scores.
    capture_permission_builder_family: false, capture_permission_runner_family: false,
  };
}
const fileEntry = (file_id, path, cls, body) => ({ file_id, path, class: cls, published_pin_sha256: sha256(B(body)), m1_original_sha256: sha256(B(body)), private: false, sealed: false });
function baseFiles() {
  return { format: "host-loss-files/1", test_only: true, slice_id: "TEST-ONLY-study", files: [
    fileEntry("w1", "worksheets/w1.md", "worksheets", W1),
    fileEntry("d1", "data/d1.json", "data", D1),
  ] };
}
const PROOF = { gh: { kind: "git_hf_commit", date: "2027-01-04T00:00:00Z" }, hf: { kind: "git_hf_commit", date: "2027-01-04T00:00:00Z" }, ia: { kind: "archive_capture", date: "2027-01-07T00:00:00Z" } };
const HOSTS = { origin: "engine.example.test", gh: "raw.github.example.test", hf: "hf.example.test", ia: "archive.example.test" };
const urlOf = (src, path) => `https://${HOSTS[src]}/${path}`;
function baseNetwork() {
  const n = {};
  for (const [path, body] of [["worksheets/w1.md", W1], ["data/d1.json", D1], ["code/x1.txt", X1]])
    for (const src of Object.keys(HOSTS)) n[urlOf(src, path)] = { status: 200, body };
  return n;
}
function baseLookups() {
  const l = [];
  for (const [fid, path] of [["w1", "worksheets/w1.md"], ["d1", "data/d1.json"]])
    for (const src of ["origin", "gh", "hf", "ia"]) l.push({ file_id: fid, source_id: src, url: urlOf(src, path), proof: PROOF[src] || null });
  return l;
}

// The fake network: a table of URL -> response. Redirects are followed (at most 5 hops) and recorded.
export function fakeFetch(network, url) {
  const chain = [];
  let u = url;
  for (let hop = 0; hop <= 5; hop++) {
    const r = network[u];
    if (!r) throw new Error(`TEST-ONLY fake network has no entry for ${u} (fixture bug)`);
    if (r.status === 301) { chain.push(r.location); u = r.location; continue; }
    const status = r.timeout ? "timeout" : r.truncated ? "truncated" : r.index_absent ? "index_absent"
      : r.status === 200 ? "ok" : r.status === 404 ? "http_404" : r.status === 410 ? "http_410" : r.status === 429 ? "http_429"
      : r.status >= 500 ? "http_5xx" : null;
    if (!status) throw new Error(`TEST-ONLY fake network: unsupported response for ${u}`);
    return { status, chain, body: status === "ok" ? r.body : null };
  }
  throw new Error("TEST-ONLY fake network: redirect loop");
}
export function buildCapture(network, lookups, { freezeSha, capturedAt, capturer }) {
  const copies = lookups.map((l) => {
    const r = fakeFetch(network, l.url);
    const body = r.body === null ? null : B(r.body);
    return { file_id: l.file_id, source_id: l.source_id, url: l.url, redirect_chain: r.chain, status: r.status,
      proof: l.proof, body_b64: body ? body.toString("base64") : null, body_sha256: body ? sha256(body) : null };
  });
  return { format: "host-loss-capture/1", test_only: true, freeze_sha256: freezeSha, captured_at: capturedAt, capturer, copies };
}

// helpers for scenarios
const setNet = (ctx, src, path, resp) => { ctx.network[urlOf(src, path)] = resp; };
const allD1 = (ctx, resp) => { for (const s of ["gh", "hf", "ia"]) setNet(ctx, s, "data/d1.json", resp); };

export const SCENARIOS = [
  { id: "HL-F01", title: "every row recovered", expect: { verdict: "PASS", rows: { "d1/engine": "RECOVERED", "w1/engine": "RECOVERED" } }, edit() {} },
  { id: "HL-F02", title: "d1 404 on every eligible source, floor 1/1", expect: { verdict: "FAIL", rows: { "d1/engine": "LOST", "w1/engine": "RECOVERED" } }, edit(c) { allD1(c, { status: 404 }); } },
  { id: "HL-F03", title: "same as F02, floor 1/2 (integer comparison 2*1 >= 1*2)", expect: { verdict: "PASS" }, edit(c) { allD1(c, { status: 404 }); c.values.floor = { p: 1, q: 2 }; } },
  { id: "HL-F04", title: "d1 stale bytes everywhere", expect: { verdict: "FAIL", rows: { "d1/engine": "LOST" }, negatives: ["WRONG_BYTES"] }, edit(c) { allD1(c, { status: 200, body: '{"a":1,"b":3}\n' }); } },
  { id: "HL-F05", title: "d1 410 everywhere", expect: { verdict: "FAIL", negatives: ["HTTP_410"] }, edit(c) { allD1(c, { status: 410 }); } },
  { id: "HL-F06", title: "d1 documented index absence everywhere", expect: { verdict: "FAIL", negatives: ["INDEX_ABSENT"] }, edit(c) { allD1(c, { index_absent: true }); } },
  { id: "HL-F07", title: "d1 5xx on gh, 404 elsewhere, no witness", expect: { verdict: "INCONCLUSIVE", rows: { "d1/engine": "INCONCLUSIVE" }, unresolved: ["HTTP_5XX"] }, edit(c) { allD1(c, { status: 404 }); setNet(c, "gh", "data/d1.json", { status: 503 }); } },
  { id: "HL-F08", title: "d1 429, no witness", expect: { verdict: "INCONCLUSIVE", unresolved: ["HTTP_429"] }, edit(c) { allD1(c, { status: 404 }); setNet(c, "hf", "data/d1.json", { status: 429 }); } },
  { id: "HL-F09", title: "d1 timeout, no witness", expect: { verdict: "INCONCLUSIVE", unresolved: ["TIMEOUT"] }, edit(c) { allD1(c, { status: 404 }); setNet(c, "ia", "data/d1.json", { timeout: true }); } },
  { id: "HL-F10", title: "d1 truncated, no witness", expect: { verdict: "INCONCLUSIVE", unresolved: ["TRUNCATED"] }, edit(c) { allD1(c, { status: 404 }); setNet(c, "ia", "data/d1.json", { truncated: true }); } },
  { id: "HL-F11", title: "d1 ia lookup missing from the capture, others 404", expect: { verdict: "INCONCLUSIVE", unresolved: ["MISSING_REQUIRED_CAPTURE"] }, edit(c) { allD1(c, { status: 404 }); c.lookups = c.lookups.filter((l) => !(l.file_id === "d1" && l.source_id === "ia")); } },
  { id: "HL-F12", title: "one exact witness suffices beside a 5xx", expect: { verdict: "PASS", rows: { "d1/engine": "RECOVERED" } }, edit(c) { setNet(c, "gh", "data/d1.json", { status: 503 }); setNet(c, "ia", "data/d1.json", { status: 200, body: "stale\n" }); } },
  { id: "HL-F13", title: "no pre-published pin under pre_published_only", expect: { verdict: "INCONCLUSIVE", reasons: ["INVALID_PIN"], pinKinds: ["MISSING_PIN"] }, edit(c) { c.files.files[1].published_pin_sha256 = null; } },
  { id: "HL-F14", title: "published pin differs from the live original", expect: { verdict: "INCONCLUSIVE", reasons: ["INVALID_PIN"], pinKinds: ["PIN_MISMATCH"] }, edit(c) { c.files.files[1].published_pin_sha256 = sha256(B("other")); } },
  { id: "HL-F15", title: "fallback policy uses the M1 original hash", expect: { verdict: "PASS", pinSources: ["m1_original"] }, edit(c) { c.values.pin_policy = "pre_published_else_m1_original"; c.files.files[1].published_pin_sha256 = null; } },
  { id: "HL-F16", title: "fallback policy with no M1 hash either", expect: { verdict: "INCONCLUSIVE", reasons: ["INVALID_PIN"], pinKinds: ["MISSING_PIN"] }, edit(c) { c.values.pin_policy = "pre_published_else_m1_original"; c.files.files[1].published_pin_sha256 = null; c.files.files[1].m1_original_sha256 = null; } },
  { id: "HL-F17", title: "pin not lower-case hex", expect: { verdict: "INCONCLUSIVE", reasons: ["INVALID_PIN"], pinKinds: ["MALFORMED_PIN"] }, edit(c) { c.files.files[1].published_pin_sha256 = c.files.files[1].published_pin_sha256.toUpperCase(); } },
  { id: "HL-F18", title: "an eligible copy on an unmapped host", expect: { verdict: "INCONCLUSIVE", reasons: ["AMBIGUOUS_GROUP"] }, edit(c) {
    const u = "https://unmapped.example.test/data/d1.json"; c.network[u] = { status: 200, body: D1 };
    c.lookups.find((l) => l.file_id === "d1" && l.source_id === "hf").url = u; } },
  { id: "HL-F19", title: "an eligible copy redirects to an unmapped target", expect: { verdict: "INCONCLUSIVE", reasons: ["AMBIGUOUS_GROUP"] }, edit(c) {
    const u = "https://cdn.unmapped.example.test/d1.json"; c.network[u] = { status: 200, body: D1 };
    setNet(c, "gh", "data/d1.json", { status: 301, location: u }); } },
  { id: "HL-F20", title: "every d1 copy redirects into the removed group", expect: { verdict: "FAIL", rows: { "d1/engine": "LOST" }, excluded: ["touches_removed_group"] }, edit(c) {
    allD1(c, { status: 301, location: urlOf("origin", "data/d1.json") }); } },
  { id: "HL-F21", title: "an alias of the removed group is not an alternate", expect: { verdict: "FAIL", rows: { "d1/engine": "LOST" } }, edit(c) {
    allD1(c, { status: 404 }); const u = "https://alias.example.test/data/d1.json"; c.network[u] = { status: 200, body: D1 };
    c.lookups.find((l) => l.file_id === "d1" && l.source_id === "hf").url = u; } },
  { id: "HL-F22", title: "duplicate file_id in the frozen list", expect: { verdict: "INCONCLUSIVE", reasons: ["DUPLICATE_ROW"] }, edit(c) { c.files.files.push(clone(c.files.files[1])); } },
  { id: "HL-F23", title: "every file private or sealed: zero eligible rows", expect: { verdict: "INCONCLUSIVE", reasons: ["ZERO_ELIGIBLE_ROWS"] }, edit(c) { c.files.files[0].private = true; c.files.files[1].sealed = true; } },
  { id: "HL-F24", title: "fixture inputs on the real path", expect: { verdict: "INCONCLUSIVE", reasons: ["FIXTURE_ON_REAL_PATH"] }, edit(c) { c.meta.real_path = true; } },
  { id: "HL-F25", title: "an exception while scoring", expect: { verdict: "INCONCLUSIVE", reasons: ["EXECUTION_FAILURE"] }, edit(c) { c.values.byte_rule.data = { mode: "serializer", name: "explode", version: "1" }; } },
  { id: "HL-F26", title: "proofs missing or dated after the capture cutoff", expect: { verdict: "FAIL", rows: { "d1/engine": "LOST" }, excluded: ["unproven"] }, edit(c) {
    for (const l of c.lookups) if (l.file_id === "d1") l.proof = l.source_id === "ia" ? null : { kind: "git_hf_commit", date: "2027-01-09T00:00:00Z" }; } },
  { id: "HL-F27", title: "a new mirror outside the eligible sources never removes the file", expect: { verdict: "FAIL", rows: { "d1/engine": "LOST" }, excludedCopies: ["ineligible_source"] }, edit(c) {
    allD1(c, { status: 404 }); const u = "https://mirror.example.test/d1.json"; c.network[u] = { status: 200, body: D1 };
    c.lookups.push({ file_id: "d1", source_id: "new-mirror", url: u, proof: { kind: "git_hf_commit", date: "2027-01-04T00:00:00Z" } }); } },
  { id: "HL-F28", title: "each hosting group in turn, floor 1/1 (mixed rows)", expect: { verdict: "FAIL", rows: { "w1/engine": "RECOVERED", "w1/github": "LOST", "d1/engine": "RECOVERED" } }, edit(c) {
    c.values.row_rule = "each_hosting_group_per_file"; setNet(c, "hf", "worksheets/w1.md", { status: 404 }); setNet(c, "ia", "worksheets/w1.md", { status: 404 }); } },
  { id: "HL-F29", title: "same rows, floor 2/3 (3*2 >= 2*3)", expect: { verdict: "PASS" }, edit(c) {
    c.values.row_rule = "each_hosting_group_per_file"; c.values.floor = { p: 2, q: 3 }; setNet(c, "hf", "worksheets/w1.md", { status: 404 }); setNet(c, "ia", "worksheets/w1.md", { status: 404 }); } },
  { id: "HL-F30", title: "Vercel and GitHub one group: the GitHub copy goes with the engine", expect: { verdict: "FAIL", rows: { "d1/engine": "LOST" } }, edit(c) {
    const m = c.values.origin_redirect_map; for (const h of [...m.vercel_hosts, ...m.github_hosts]) m.hosts[h] = "engine"; m.vercel_github = "one_group";
    for (const f of Object.values(c.values.groups.per_file)) f.hosting = ["engine"];
    setNet(c, "hf", "data/d1.json", { status: 404 }); setNet(c, "ia", "data/d1.json", { status: 404 }); } },
  { id: "HL-F31", title: "Vercel and GitHub two groups: the same GitHub copy recovers", expect: { verdict: "PASS", rows: { "d1/engine": "RECOVERED" } }, edit(c) {
    setNet(c, "hf", "data/d1.json", { status: 404 }); setNet(c, "ia", "data/d1.json", { status: 404 }); } },
  { id: "HL-F32", title: "named serializer: reformatted JSON matches", expect: { verdict: "PASS", rows: { "d1/engine": "RECOVERED" } }, edit(c) {
    c.values.byte_rule.data = { mode: "serializer", name: "json-sorted-keys", version: "1" };
    c.files.files[1].published_pin_sha256 = sha256(B(D1_CANON)); c.files.files[1].m1_original_sha256 = sha256(B(D1_CANON));
    allD1(c, { status: 200, body: '{ "b": 2,\n  "a": 1 }' }); } },
  { id: "HL-F33", title: "static raw: the same reformatted JSON does not match", expect: { verdict: "FAIL", negatives: ["WRONG_BYTES"] }, edit(c) { allD1(c, { status: 200, body: '{ "b": 2,\n  "a": 1 }' }); } },
  { id: "HL-F34", title: "named serializer: a copy that is not JSON", expect: { verdict: "FAIL", negatives: ["UNREADABLE_AS_CLASS"] }, edit(c) {
    c.values.byte_rule.data = { mode: "serializer", name: "json-sorted-keys", version: "1" };
    c.files.files[1].published_pin_sha256 = sha256(B(D1_CANON)); c.files.files[1].m1_original_sha256 = sha256(B(D1_CANON));
    allD1(c, { status: 200, body: "not json" }); } },
  { id: "HL-F35", title: "each hosting group rule, a file with no hosting group", expect: { verdict: "INCONCLUSIVE", reasons: ["INCOMPLETE_ROW"] }, edit(c) { c.values.row_rule = "each_hosting_group_per_file"; c.values.groups.per_file.d1.hosting = []; } },
  { id: "HL-F36", title: "capture dated after the capture cutoff", expect: { verdict: "INCONCLUSIVE", reasons: ["CAPTURE_OUTSIDE_WINDOW"] }, edit(c) { c.capturedAt = "2027-01-08T00:00:01Z"; } },
  { id: "HL-F37", title: "capture bound to another freeze", expect: { verdict: "INCONCLUSIVE", reasons: ["CAPTURE_NOT_BOUND"] }, edit(c) { c.captureEdit = (cap) => { cap.freeze_sha256 = sha256(B("another freeze")); }; } },
  { id: "HL-F38", title: "executed before the capture", expect: { verdict: "INCONCLUSIVE", reasons: ["TIME_ORDER"] }, edit(c) { c.meta.executed_at = "2027-01-06T12:00:00Z"; } },
  { id: "HL-F39", title: "the replay (attempt 2) after the retry cutoff", expect: { verdict: "INCONCLUSIVE", reasons: ["TIME_ORDER"] }, edit(c) { c.meta.attempt = 2; c.meta.executed_at = "2027-01-21T00:00:00Z"; } },
  { id: "HL-F40", title: "the replay (attempt 2) by the retry cutoff", expect: { verdict: "PASS" }, edit(c) { c.meta.attempt = 2; c.meta.executed_at = "2027-01-19T00:00:00Z"; } },
  { id: "HL-F41", title: "freeze made with another instrument", expect: { verdict: "INCONCLUSIVE", reasons: ["INSTRUMENT_MISMATCH"] }, edit(c) { c.freezeInstrument = { sha256: sha256(B("another instrument")) }; } },
  { id: "HL-F42", title: "values changed after the freeze", expect: { verdict: "INCONCLUSIVE", reasons: ["FREEZE_MISMATCH"] }, edit(c) { c.afterFreeze = (v) => { v.r2 = 2; }; } },
  { id: "HL-F43", title: "capture made by someone other than the capture owner", expect: { verdict: "INCONCLUSIVE", reasons: ["CAPTURER_MISMATCH"] }, edit(c) { c.capturer = { name: "someone else", family: "TEST-ONLY family" }; } },
  { id: "HL-F44", title: "file list from another slice", expect: { verdict: "INCONCLUSIVE", reasons: ["SLICE_MISMATCH"] }, edit(c) { c.files.slice_id = "TEST-ONLY-other"; } },
  { id: "HL-F45", title: "a capture entry with an unknown status", expect: { verdict: "INCONCLUSIVE", reasons: ["MALFORMED_CAPTURE"] }, edit(c) { c.captureEdit = (cap) => { cap.copies[0].status = "http_302"; }; } },
  { id: "HL-F46", title: "capped sample of one (deterministic order)", expect: { verdict: "PASS", sampled: 1 }, edit(c) { c.values.census = { mode: "capped_sample", cap: 1, seed: "TEST-ONLY seed" }; } },
  { id: "HL-F47", title: "three files, two recovered, floor 3/4 (4*2 < 3*3)", expect: { verdict: "FAIL" }, edit(c) {
    c.values.file_classes.push("code"); c.values.byte_rule.code = { mode: "static_raw" }; c.values.floor = { p: 3, q: 4 };
    c.files.files.push(fileEntry("x1", "code/x1.txt", "code", X1)); c.values.groups.per_file.x1 = { canonical: "engine", hosting: ["engine"] };
    for (const src of ["origin", "gh", "hf", "ia"]) c.lookups.push({ file_id: "x1", source_id: src, url: urlOf(src, "code/x1.txt"), proof: PROOF[src] || null });
    allD1(c, { status: 404 }); } },
  { id: "HL-F48", title: "an eligible file with no frozen group entry", expect: { verdict: "INCONCLUSIVE", reasons: ["AMBIGUOUS_GROUP"] }, edit(c) { delete c.values.groups.per_file.d1; } },
  { id: "HL-F49", title: "a group not in the frozen map", expect: { verdict: "INCONCLUSIVE", reasons: ["AMBIGUOUS_GROUP"] }, edit(c) { c.values.groups.per_file.d1.canonical = "nowhere"; } },
  { id: "HL-F50", title: "a group entry for a file the list lacks", expect: { verdict: "INCONCLUSIVE", reasons: ["AMBIGUOUS_GROUP"] }, edit(c) { c.values.groups.per_file.z9 = { canonical: "engine", hosting: ["engine"] }; } },
  { id: "HL-F51", title: "a file-list entry missing a field", expect: { verdict: "INCONCLUSIVE", reasons: ["INCOMPLETE_ROW"] }, edit(c) { delete c.files.files[1].sealed; } },
  // round 46 item 9A: revision 3 Field 10, the capture owner's family permissions
  { id: "HL-F52", title: "capture owner of the builder's family, builder-family permission no", expect: { verdict: "INCONCLUSIVE", reasons: ["CAPTURER_MISMATCH"] }, edit(c) {
    c.values.capture_owner = { name: "TEST-ONLY capturer", family: "TEST-ONLY builder family" }; } },
  { id: "HL-F53", title: "builder, operator and capture owner of one family, both permissions yes", expect: { verdict: "PASS" }, edit(c) {
    c.values.owners.operator.family = "TEST-ONLY builder family"; c.values.capture_owner = { name: "TEST-ONLY operator", family: "TEST-ONLY builder family" };
    c.values.capture_permission_builder_family = true; c.values.capture_permission_runner_family = true; } },
];

export function buildScenario(s, instrument) {
  const ctx = {
    values: baseValues(), files: baseFiles(), network: baseNetwork(), lookups: baseLookups(),
    meta: { executed_at: "2027-01-10T00:00:00Z", attempt: 1, real_path: false },
    capturedAt: "2027-01-07T00:00:00Z", capturer: null, captureEdit: null, freezeInstrument: null, afterFreeze: null,
  };
  s.edit(ctx);
  const valuesBytes = B(canonicalJson(ctx.values));
  const filesBytes = B(canonicalJson(ctx.files));
  const freezeBytes = B(freezeRecord({ valuesBytes, filesBytes, frozenAt: "2027-01-04T00:00:00Z", instrument: ctx.freezeInstrument || instrument, testOnly: true }));
  const capture = buildCapture(ctx.network, ctx.lookups, { freezeSha: sha256(freezeBytes), capturedAt: ctx.capturedAt, capturer: ctx.capturer || (ctx.values.capture_owner ? clone(ctx.values.capture_owner) : { name: "TEST-ONLY capturer", family: "TEST-ONLY family" }) });
  if (ctx.captureEdit) ctx.captureEdit(capture);
  let scoredValues = valuesBytes;
  if (ctx.afterFreeze) { const v = clone(ctx.values); ctx.afterFreeze(v); scoredValues = B(canonicalJson(v)); }
  return { inputs: { values: scoredValues, files: filesBytes, freeze: freezeBytes, capture: B(canonicalJson(capture)) }, meta: ctx.meta };
}

export function check(s, receipt) {
  const e = s.expect, bad = [];
  if (receipt.verdict !== e.verdict) bad.push(`verdict ${receipt.verdict}, expected ${e.verdict}`);
  const codes = receipt.reasons.map((r) => r.code);
  for (const c of e.reasons || []) if (!codes.includes(c)) bad.push(`reason ${c} missing (got ${codes})`);
  if (e.reasons && codes[0] !== e.reasons[0]) bad.push(`first reason ${codes[0]}, expected ${e.reasons[0]}`);
  const rowOut = Object.fromEntries(receipt.rows.map((r) => [`${r.file_id}/${r.removed_group}`, r.outcome]));
  for (const [k, v] of Object.entries(e.rows || {})) if (rowOut[k] !== v) bad.push(`row ${k} ${rowOut[k]}, expected ${v}`);
  const neg = receipt.rows.flatMap((r) => r.negatives.map((n) => n.why)), unr = receipt.rows.flatMap((r) => r.unresolved.map((n) => n.why));
  for (const w of e.negatives || []) if (!neg.includes(w)) bad.push(`negative ${w} missing`);
  for (const w of e.unresolved || []) if (!unr.includes(w)) bad.push(`unresolved ${w} missing`);
  for (const w of e.excluded || []) if (!receipt.rows.some((r) => r.excluded[w] > 0)) bad.push(`excluded ${w} missing`);
  for (const w of e.excludedCopies || []) if (!(receipt.exclusions?.copies?.[w] > 0)) bad.push(`excluded copy ${w} missing`);
  for (const w of e.pinSources || []) if (!receipt.rows.some((r) => r.pin_source === w)) bad.push(`pin source ${w} missing`);
  for (const w of e.pinKinds || []) if (!receipt.reasons.some((r) => r.detail.includes(w))) bad.push(`pin kind ${w} missing`);
  if (e.sampled != null && receipt.counts?.eligible_rows !== e.sampled) bad.push(`sampled ${receipt.counts?.eligible_rows}, expected ${e.sampled}`);
  return bad;
}

// What a complete rehearsal must reach: every verdict, row outcome, reason, negative, unresolved kind, exclusion,
// pin source and invalid-pin kind the scorer can emit.
export const REQUIRED_BRANCHES = Object.freeze([
  "verdict:PASS", "verdict:FAIL", "verdict:INCONCLUSIVE",
  "row:RECOVERED", "row:LOST", "row:INCONCLUSIVE",
  ...["INVALID_PIN", "AMBIGUOUS_GROUP", "DUPLICATE_ROW", "INCOMPLETE_ROW", "ZERO_ELIGIBLE_ROWS", "FIXTURE_ON_REAL_PATH",
    "SLICE_MISMATCH", "FREEZE_MISMATCH", "INSTRUMENT_MISMATCH", "CAPTURE_NOT_BOUND", "CAPTURE_OUTSIDE_WINDOW",
    "CAPTURER_MISMATCH", "TIME_ORDER", "MALFORMED_CAPTURE", "EXECUTION_FAILURE", "INCONCLUSIVE_ROW", "FLOOR"].map((c) => `reason:${c}`),
  ...["WRONG_BYTES", "UNREADABLE_AS_CLASS", "HTTP_404", "HTTP_410", "INDEX_ABSENT"].map((c) => `negative:${c}`),
  ...["HTTP_5XX", "HTTP_429", "TIMEOUT", "TRUNCATED", "MISSING_REQUIRED_CAPTURE"].map((c) => `unresolved:${c}`),
  "excluded:touches_removed_group", "excluded:unproven", "excluded_copy:ineligible_source", "excluded_file:private", "excluded_file:sealed", "excluded_file:not_sampled",
  "pin_source:pre_published", "pin_source:m1_original",
  "pin:MISSING_PIN", "pin:PIN_MISMATCH", "pin:MALFORMED_PIN",
]);
export function branchesOf(receipt) {
  const b = new Set([`verdict:${receipt.verdict}`]);
  for (const r of receipt.reasons) b.add(`reason:${r.code}`);
  for (const k of ["MISSING_PIN", "PIN_MISMATCH", "MALFORMED_PIN"]) if (receipt.reasons.some((r) => r.code === "INVALID_PIN" && r.detail.includes(k))) b.add(`pin:${k}`);
  for (const row of receipt.rows) {
    b.add(`row:${row.outcome}`); b.add(`pin_source:${row.pin_source}`);
    for (const n of row.negatives) b.add(`negative:${n.why}`);
    for (const n of row.unresolved) b.add(`unresolved:${n.why}`);
    for (const [k, v] of Object.entries(row.excluded)) if (v > 0) b.add(`excluded:${k}`);
  }
  for (const [k, v] of Object.entries(receipt.exclusions?.copies || {})) if (v > 0) b.add(`excluded_copy:${k}`);
  for (const [k, v] of Object.entries(receipt.exclusions?.files || {})) if (v > 0) b.add(`excluded_file:${k}`);
  return b;
}

export function rehearse(instrument) {
  const results = [], seen = new Set();
  for (const s of SCENARIOS) {
    const { inputs, meta } = buildScenario(s, instrument);
    const receipt = scoreRun(inputs, meta, { instrument, serializers: TEST_SERIALIZERS });
    for (const b of branchesOf(receipt)) seen.add(b);
    results.push({ id: s.id, title: s.title, expected: s.expect.verdict, receipt, problems: check(s, receipt) });
  }
  const missing = REQUIRED_BRANCHES.filter((b) => !seen.has(b));
  const all = results.map((r) => `${r.id}\n${canonicalJson(r.receipt)}`).join("");
  return { results, missing, reached: [...seen].sort(), hash: sha256(B(all)) };
}
