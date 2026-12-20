// Host loss (bench draft OMN-FP-1797373142733-b0dc87dc, revision 2 OMN-FP-1797595175073-2f1cad4c): the offline
// replay scorer and its input checks. TEST-ONLY build: no value is chosen here, no default is supplied, and nothing
// in this file makes a network request, reads the clock or reads a key.
// Claude chat (Anthropic, Claude Opus 5.5), 18 Dec 2026, round 45 item 9A; curator-prompted; initiated by xz.
// Round 46 item 9A (19 Dec 2026): revision 3 (OMN-FP-1797623198512-c50b628e) Field 9's two capture permissions and
// Field 10's capture check (a capturer of the builder's or the runner's family needs the matching permission).
// Relay #35 freeze candidate (Claude Code, Anthropic, 19 Dec 2026): review NOTEs fixed (Grok Bot N2-N4, Kimi N2-N3,
// Claude Duet HLC-N1); see the README section "Freeze candidate (relay #35)".
//
// What it reads (all JSON, parsed by a parser that REFUSES duplicate keys at every depth):
//   values   host-loss-values/1   every Field 9 value; any null refuses the run.
//   files    host-loss-files/1    the frozen file list (census input, pins per file).
//   freeze   host-loss-freeze/1   binds values, file list and instrument by sha256 (M1's freeze); since N47-1 it also
//                                 names the capture plan (capture_plan_sha256, 64 lower-case hex) when one is given.
//   capture  host-loss-capture/1  alternate-source lookups, bound by sha256 to the freeze.
// What it writes: one host-loss-receipt/1 object (deterministic; no clock).
//
// Outcome order (Field 6 and Field 8, first fit), written once here and used by scoreRun:
//   run level, INCONCLUSIVE first: invalid pin, AMBIGUOUS_GROUP, duplicate or incomplete rows, zero eligible rows,
//     fixtures on the real path, then the binding checks (freeze, instrument, capture window, capturer and its
//     Field 10 family permissions, time order),
//     then a malformed capture entry; an exception anywhere is EXECUTION_FAILURE.
//   per row: RECOVERED on one exact witness outside the removed group; otherwise an unresolved eligible lookup
//     (5xx, 429, timeout, truncation, missing required capture) is INCONCLUSIVE; otherwise LOST.
//   run: any INCONCLUSIVE row -> run INCONCLUSIVE; else PASS iff q*RECOVERED >= p*eligible_rows (integers), else FAIL.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const HEX64 = /^[0-9a-f]{64}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const B64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

export class Refused extends Error {
  constructor(code, detail) { super(`${code}: ${detail}`); this.code = code; this.detail = detail; }
}
const refuse = (code, detail) => { throw new Refused(code, detail); };

// ── strict JSON (V8): valid UTF-8, no BOM, no duplicate key, no __proto__ key, nothing after the value ──
export function parseStrictJson(bytes, what) {
  if (bytes == null) refuse("MISSING_INPUT", `${what} is missing`);
  // HLC-N1: TextDecoder drops a leading UTF-8 BOM (EF BB BF), so the raw bytes are checked before decoding.
  if (typeof bytes !== "string" && bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
    refuse("MALFORMED_JSON", `${what} starts with a byte-order mark`);
  let text;
  try { text = typeof bytes === "string" ? bytes : new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { refuse("MALFORMED_JSON", `${what} is not valid UTF-8`); }
  if (text.charCodeAt(0) === 0xfeff) refuse("MALFORMED_JSON", `${what} starts with a byte-order mark`);
  let i = 0;
  const err = (m) => refuse(m === "DUPLICATE_KEY" ? "DUPLICATE_KEY" : "MALFORMED_JSON", `${what}: ${m} at offset ${i}`);
  const ws = () => { while (i < text.length && (text[i] === " " || text[i] === "\t" || text[i] === "\n" || text[i] === "\r")) i++; };
  const lit = (s, v) => { if (text.startsWith(s, i)) { i += s.length; return v; } return err("BAD_LITERAL"); };
  const num = () => {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i, i + 400));
    if (!m) return err("BAD_NUMBER");
    i += m[0].length; return Number(m[0]);
  };
  const str = () => {
    let j = i + 1;
    while (j < text.length) {
      const c = text.charCodeAt(j);
      if (c === 0x5c) { j += 2; continue; }
      if (c === 0x22) break;
      if (c < 0x20) return err("CONTROL_CHARACTER_IN_STRING");
      j++;
    }
    if (j >= text.length) return err("UNTERMINATED_STRING");
    const tok = text.slice(i, j + 1); i = j + 1;
    try { return JSON.parse(tok); } catch { return err("BAD_STRING"); }
  };
  let depth = 0;
  const value = () => {
    ws();
    if (++depth > 64) return err("TOO_DEEP");
    const c = text[i]; let v;
    if (c === "{") v = obj();
    else if (c === "[") v = arr();
    else if (c === '"') v = str();
    else if (c === "t") v = lit("true", true);
    else if (c === "f") v = lit("false", false);
    else if (c === "n") v = lit("null", null);
    else if (c === "-" || (c >= "0" && c <= "9")) v = num();
    else return err("UNEXPECTED_CHARACTER");
    depth--; return v;
  };
  const arr = () => {
    i++; const out = []; ws();
    if (text[i] === "]") { i++; return out; }
    for (;;) {
      out.push(value()); ws();
      if (text[i] === ",") { i++; continue; }
      if (text[i] === "]") { i++; return out; }
      return err("BAD_ARRAY");
    }
  };
  const obj = () => {
    i++; const out = {}; ws();
    if (text[i] === "}") { i++; return out; }
    for (;;) {
      ws();
      if (text[i] !== '"') return err("BAD_KEY");
      const k = str();
      if (k === "__proto__") return err("FORBIDDEN_KEY");
      if (Object.hasOwn(out, k)) return err("DUPLICATE_KEY");
      ws();
      if (text[i] !== ":") return err("MISSING_COLON");
      i++; out[k] = value(); ws();
      if (text[i] === ",") { i++; continue; }
      if (text[i] === "}") { i++; return out; }
      return err("BAD_OBJECT");
    }
  };
  const v = value(); ws();
  if (i !== text.length) err("TRAILING_CONTENT");
  return v;
}

// Deterministic serialisation for receipts and hashes: sorted keys, two-space indent, final LF.
export function canonicalJson(v) {
  const sort = (x) => Array.isArray(x) ? x.map(sort)
    : (x && typeof x === "object") ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort(x[k])])) : x;
  return JSON.stringify(sort(v), null, 2) + "\n";
}

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
// Grok Bot N2: a whitespace-only string is empty (HL-G09).
const isStr = (x) => typeof x === "string" && x.trim().length > 0;
// Grok Bot N3 / Kimi N3: a test_only marker is either absent or exactly true, on every input.
const testOnlyOk = (o) => !Object.hasOwn(o, "test_only") || o.test_only === true;
const isPosInt = (x) => Number.isSafeInteger(x) && x > 0;
const isUtc = (x) => typeof x === "string" && UTC.test(x) && !Number.isNaN(Date.parse(x)) && new Date(Date.parse(x)).toISOString().slice(0, 19) === x.slice(0, 19);
const t = (x) => Date.parse(x);

// ── byte rule: serializers the real path may name (a curator value picks one per class, or static raw) ──
// A serializer returns {ok:true, bytes} or {ok:false} when the bytes cannot be read as that class (a wrong-bytes
// copy, LOST). A serializer that THROWS is an execution failure (run INCONCLUSIVE).
export const SERIALIZERS = Object.freeze({
  "json-sorted-keys@1": (bytes) => {
    let v;
    try { v = parseStrictJson(bytes, "copy"); } catch { return { ok: false }; }
    return { ok: true, bytes: Buffer.from(JSON.stringify(sortDeep(v)), "utf8") };
  },
});
function sortDeep(x) {
  return Array.isArray(x) ? x.map(sortDeep)
    : isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortDeep(x[k])])) : x;
}

// ── (a) values: every Field 9 value present; null refuses; no default anywhere ──
export const VALUE_KEYS = Object.freeze([
  "slice", "file_classes", "census", "eligible_sources", "row_rule", "groups", "origin_redirect_map",
  "pin_policy", "byte_rule", "proof_per_source", "floor", "owners", "r1", "r2", "cutoffs", "capture_owner",
  // revision 3 (OMN-FP-1797623198512-c50b628e) Field 9: "permission to share the builder family (yes or no) and the
  // runner family (yes or no)"; yes = true, no = false. Round 46 item 9A.
  "capture_permission_builder_family", "capture_permission_runner_family",
]);
// Field 10 (revision 3): "Runner family means operator family or xz personally if operating." xz is recognised by
// the exact name "xz" (README Q19).
export const XZ = "xz";
const FILE_CLASSES = ["code", "data", "worksheets"];
const ROW_RULES = ["canonical_per_file", "each_hosting_group_per_file"];
const PIN_POLICIES = ["pre_published_only", "pre_published_else_m1_original"];
const PROOF_KINDS = ["git_hf_commit", "archive_capture"];
const CUTOFF_KEYS = ["freeze", "alternate_capture", "capture_cutoff", "retry_cutoff", "final_deadline"];

export function checkValues(v, serializers = SERIALIZERS) {
  const errs = [];
  const bad = (path, code, why) => errs.push({ code, path, why });
  if (!isObj(v)) { bad("", "WRONG_TYPE", "values must be an object"); return errs; }
  if (v.format !== "host-loss-values/1") bad("format", "WRONG_FORMAT", "format must be host-loss-values/1");
  for (const k of Object.keys(v)) if (!VALUE_KEYS.includes(k) && k !== "format" && k !== "test_only") bad(k, "UNKNOWN_KEY", "not a Field 9 value");
  if (!testOnlyOk(v)) bad("test_only", "WRONG_TYPE", "test_only is either absent or true");
  for (const k of VALUE_KEYS) {
    if (!(k in v)) bad(k, "MISSING_VALUE", "every Field 9 value must be present");
    else if (v[k] === null) bad(k, "NULL_VALUE", "a curator value is still null");
  }
  if (errs.length) return errs;
  // slice
  if (!isObj(v.slice) || !["closed_study", "dated_cohort"].includes(v.slice.kind) || !isStr(v.slice.id) || Object.keys(v.slice).length !== 2)
    bad("slice", "WRONG_TYPE", "{kind: closed_study|dated_cohort, id}");
  // file classes
  if (!Array.isArray(v.file_classes) || v.file_classes.length === 0 || v.file_classes.some((c) => !FILE_CLASSES.includes(c)) || new Set(v.file_classes).size !== v.file_classes.length)
    bad("file_classes", Array.isArray(v.file_classes) && v.file_classes.length === 0 ? "EMPTY_VALUE" : "WRONG_TYPE", "non-empty, distinct, from code|data|worksheets");
  // census
  const c = v.census;
  if (!isObj(c)) bad("census", "WRONG_TYPE", "{mode: all} or {mode: capped_sample, cap, seed}");
  else if (c.mode === "all") { if (Object.keys(c).length !== 1) bad("census", "UNKNOWN_KEY", "mode all takes no other field"); }
  else if (c.mode === "capped_sample") {
    if (Object.keys(c).length !== 3) bad("census", "UNKNOWN_KEY", "capped_sample takes exactly mode, cap, seed");
    if (!isPosInt(c.cap)) bad("census.cap", "OUT_OF_RANGE", "cap is a positive integer");
    if (!isStr(c.seed)) bad("census.seed", "WRONG_TYPE", "seed is a non-empty string");
  } else bad("census.mode", "WRONG_TYPE", "all or capped_sample");
  // eligible sources
  const es = v.eligible_sources;
  if (!Array.isArray(es) || es.length === 0 || es.some((s) => !isStr(s)) || new Set(es).size !== es.length)
    bad("eligible_sources", Array.isArray(es) && es.length === 0 ? "EMPTY_VALUE" : "WRONG_TYPE", "non-empty, distinct source ids");
  // row rule, pin policy
  if (!ROW_RULES.includes(v.row_rule)) bad("row_rule", "WRONG_TYPE", ROW_RULES.join(" or "));
  if (!PIN_POLICIES.includes(v.pin_policy)) bad("pin_policy", "WRONG_TYPE", PIN_POLICIES.join(" or "));
  // groups
  const g = v.groups;
  if (!isObj(g) || Object.keys(g).length !== 2 || !["documented_backend", "storage_operator"].includes(g.grouping_evidence) || !isObj(g.per_file))
    bad("groups", "WRONG_TYPE", "{grouping_evidence: documented_backend|storage_operator, per_file}");
  else if (Object.keys(g.per_file).length === 0) bad("groups.per_file", "EMPTY_VALUE", "per_file names each file's groups");
  else for (const [fid, e] of Object.entries(g.per_file)) {
    if (!isObj(e) || Object.keys(e).length !== 2 || !isStr(e.canonical) || !Array.isArray(e.hosting) || e.hosting.some((h) => !isStr(h)))
      bad(`groups.per_file.${fid}`, "WRONG_TYPE", "{canonical, hosting: [group]}");
  }
  // origin and redirect map
  const m = v.origin_redirect_map;
  const mapErr = checkMapShape(m);
  if (mapErr) bad("origin_redirect_map", mapErr[0], mapErr[1]);
  // byte rule
  const br = v.byte_rule;
  if (!isObj(br)) bad("byte_rule", "WRONG_TYPE", "{class: {mode: static_raw} | {mode: serializer, name, version}}");
  else {
    if (Array.isArray(v.file_classes)) {
      for (const cls of v.file_classes) if (!(cls in br)) bad(`byte_rule.${cls}`, "MISSING_VALUE", "every file class needs a byte rule");
      for (const cls of Object.keys(br)) if (!v.file_classes.includes(cls)) bad(`byte_rule.${cls}`, "UNKNOWN_KEY", "not one of the chosen file classes");
    }
    for (const [cls, r] of Object.entries(br)) {
      if (!isObj(r)) bad(`byte_rule.${cls}`, "WRONG_TYPE", "an object");
      else if (r.mode === "static_raw") { if (Object.keys(r).length !== 1) bad(`byte_rule.${cls}`, "UNKNOWN_KEY", "static_raw takes no other field"); }
      else if (r.mode === "serializer") {
        if (Object.keys(r).length !== 3 || !isStr(r.name) || !isStr(r.version)) bad(`byte_rule.${cls}`, "WRONG_TYPE", "{mode: serializer, name, version}");
        else if (!Object.hasOwn(serializers, `${r.name}@${r.version}`)) bad(`byte_rule.${cls}`, "UNKNOWN_SERIALIZER", `${r.name}@${r.version} is not in this instrument`);
      } else bad(`byte_rule.${cls}.mode`, "WRONG_TYPE", "static_raw or serializer");
    }
  }
  // proof per source: exactly the eligible sources
  const pp = v.proof_per_source;
  if (!isObj(pp)) bad("proof_per_source", "WRONG_TYPE", "{source_id: git_hf_commit|archive_capture}");
  else {
    if (Array.isArray(es)) {
      for (const s of es) if (!(s in pp)) bad(`proof_per_source.${s}`, "MISSING_VALUE", "every eligible source needs a proof kind");
      for (const s of Object.keys(pp)) if (!es.includes(s)) bad(`proof_per_source.${s}`, "UNKNOWN_KEY", "not an eligible source");
    }
    for (const [s, k] of Object.entries(pp)) if (!PROOF_KINDS.includes(k)) bad(`proof_per_source.${s}`, "WRONG_TYPE", PROOF_KINDS.join(" or "));
  }
  // floor p/q: integers, 1 <= p <= q (p = 0 would make PASS certain, rule 19)
  const f = v.floor;
  if (!isObj(f) || Object.keys(f).length !== 2) bad("floor", "WRONG_TYPE", "{p, q}");
  else {
    if (!isPosInt(f.q)) bad("floor.q", "OUT_OF_RANGE", "q is a positive integer");
    if (!isPosInt(f.p)) bad("floor.p", "OUT_OF_RANGE", "p is a positive integer");
    if (isPosInt(f.p) && isPosInt(f.q) && f.p > f.q) bad("floor", "OUT_OF_RANGE", "p <= q");
  }
  // owners (operator from the builder's family, or xz, is a curator value) and reviewer counts. Each owner carries its
  // family, because Field 10's capture check compares the capturer's family with the builder's and the runner's.
  const o = v.owners;
  const isParty = (p) => isObj(p) && Object.keys(p).length === 2 && isStr(p.name) && isStr(p.family);
  if (!isObj(o) || Object.keys(o).length !== 2 || !isParty(o.builder) || !isParty(o.operator)) bad("owners", "WRONG_TYPE", "{builder: {name, family}, operator: {name, family}}");
  if (!isPosInt(v.r1)) bad("r1", "OUT_OF_RANGE", "a positive integer");
  if (!isPosInt(v.r2)) bad("r2", "OUT_OF_RANGE", "a positive integer");
  // cutoffs, strictly ordered: freeze < alternate_capture <= capture_cutoff < retry_cutoff < final_deadline
  const ct = v.cutoffs;
  if (!isObj(ct)) bad("cutoffs", "WRONG_TYPE", "an object of UTC times");
  else {
    for (const k of Object.keys(ct)) if (!CUTOFF_KEYS.includes(k)) bad(`cutoffs.${k}`, "UNKNOWN_KEY", "not a cutoff");
    for (const k of CUTOFF_KEYS) if (!isUtc(ct[k])) bad(`cutoffs.${k}`, ct[k] == null ? "MISSING_VALUE" : "WRONG_TYPE", "a UTC time like 2027-01-05T00:00:00Z");
    if (CUTOFF_KEYS.every((k) => isUtc(ct[k]))) {
      if (!(t(ct.freeze) < t(ct.alternate_capture))) bad("cutoffs", "OUT_OF_ORDER", "freeze < alternate_capture");
      if (!(t(ct.alternate_capture) <= t(ct.capture_cutoff))) bad("cutoffs", "OUT_OF_ORDER", "alternate_capture <= capture_cutoff");
      if (!(t(ct.capture_cutoff) < t(ct.retry_cutoff))) bad("cutoffs", "OUT_OF_ORDER", "capture_cutoff < retry_cutoff");
      if (!(t(ct.retry_cutoff) < t(ct.final_deadline))) bad("cutoffs", "OUT_OF_ORDER", "retry_cutoff < final_deadline");
    }
  }
  // capture owner (Omnai revision 3 names who captures; which families may is a curator value)
  const co = v.capture_owner;
  if (!isObj(co) || Object.keys(co).length !== 2 || !isStr(co.name) || !isStr(co.family)) bad("capture_owner", "WRONG_TYPE", "{name, family}");
  // the two capture permissions: yes (true) or no (false), nothing else
  for (const k of ["capture_permission_builder_family", "capture_permission_runner_family"])
    if (typeof v[k] !== "boolean") bad(k, "WRONG_TYPE", "true (yes) or false (no)");
  return errs;
}

// Field 10 (revision 3): "M1 capture owner needs all applicable Field 9 permissions, including both if families
// coincide. Runner family means operator family or xz personally if operating." Returns the permissions a capturer
// lacks ([] when none is needed or all needed are yes). Families compare as exact strings (README Q18).
export function missingCapturePermissions(capturer, values) {
  const need = [];
  if (capturer.family === values.owners.builder.family) need.push("capture_permission_builder_family");
  const runnerMatch = values.owners.operator.name === XZ ? capturer.name === XZ : capturer.family === values.owners.operator.family;
  if (runnerMatch) need.push("capture_permission_runner_family");
  return need.filter((k) => values[k] !== true);
}

// README Q20, option (b) (curator, 19 Dec 2026, DL-0135): values whose capture owner lacks a Field 10 permission it
// needs are refused at check-values and at freeze, not only caught at scoring (scoring still reports CAPTURER_MISMATCH).
// Call only on values checkValues accepted. Returns the permissions the named capture owner lacks.
export function capturePermissionConflicts(values) {
  return missingCapturePermissions(values.capture_owner, values);
}

// ── (c) group map loader ──
function checkMapShape(m) {
  if (!isObj(m)) return ["WRONG_TYPE", "{hosts, vercel_github, vercel_hosts, github_hosts}"];
  const keys = ["hosts", "vercel_github", "vercel_hosts", "github_hosts"];
  for (const k of Object.keys(m)) if (!keys.includes(k)) return ["UNKNOWN_KEY", `${k} is not a map field`];
  if (!isObj(m.hosts) || Object.keys(m.hosts).length === 0) return [isObj(m.hosts) ? "EMPTY_VALUE" : "WRONG_TYPE", "hosts maps each origin or redirect host to a storage group"];
  for (const [h, grp] of Object.entries(m.hosts)) {
    if (!HOST.test(h)) return ["WRONG_TYPE", `host ${JSON.stringify(h)} is not a lower-case host name`];
    if (!isStr(grp)) return ["WRONG_TYPE", `host ${h} needs a group name`];
  }
  if (!["one_group", "two_groups"].includes(m.vercel_github)) return ["WRONG_TYPE", "vercel_github is one_group or two_groups"];
  for (const k of ["vercel_hosts", "github_hosts"]) {
    if (!Array.isArray(m[k]) || m[k].length === 0 || m[k].some((h) => typeof h !== "string")) return ["WRONG_TYPE", `${k} is a non-empty list of hosts`];
    for (const h of m[k]) if (!Object.hasOwn(m.hosts, h)) return ["UNMAPPED_HOST", `${k} names ${h}, which hosts does not map`];
  }
  const vg = new Set(m.vercel_hosts.map((h) => m.hosts[h])), gg = new Set(m.github_hosts.map((h) => m.hosts[h]));
  if (m.vercel_github === "one_group") {
    const all = new Set([...vg, ...gg]);
    if (all.size !== 1) return ["MAP_INCONSISTENT", "vercel_github one_group but the Vercel and GitHub hosts map to more than one group"];
  } else {
    for (const x of vg) if (gg.has(x)) return ["MAP_INCONSISTENT", "vercel_github two_groups but a Vercel host and a GitHub host share a group"];
  }
  return null;
}

export function loadGroupMap(m) {
  const e = checkMapShape(m);
  if (e) refuse(e[0], e[1]);
  const hosts = Object.freeze({ ...m.hosts });
  return Object.freeze({
    groups: new Set(Object.values(hosts)),
    groupOfHost: (h) => (Object.hasOwn(hosts, h) ? hosts[h] : null),
    // Every hop of a copy's path (its URL, then each redirect target) must be mapped; one unmapped hop is AMBIGUOUS_GROUP.
    groupsOfPath(urls) {
      const out = [];
      for (const u of urls) {
        const h = hostOf(u);
        if (h === null) return { ambiguous: true, host: String(u) };
        const grp = Object.hasOwn(hosts, h) ? hosts[h] : null;
        if (grp === null) return { ambiguous: true, host: h };
        out.push(grp);
      }
      return { ambiguous: false, groups: out };
    },
  });
}
export function hostOf(u) {
  if (typeof u !== "string") return null;
  try { const x = new URL(u); return (x.protocol === "https:" || x.protocol === "http:") ? x.hostname.toLowerCase() : null; }
  catch { return null; }
}

// ── (b) census and pins, read from the frozen file list ──
export function census(fileList, values) {
  const out = { eligible: [], excluded: { private: 0, sealed: 0, out_of_class: 0, not_sampled: 0 }, faults: [] };
  const fault = (code, file_id, why) => out.faults.push({ code, file_id: file_id ?? null, why });
  if (!isObj(fileList) || fileList.format !== "host-loss-files/1" || !Array.isArray(fileList.files)) { fault("INCOMPLETE_ROW", null, "file list must be host-loss-files/1 with a files array"); return out; }
  for (const k of Object.keys(fileList)) if (!["format", "slice_id", "test_only", "files"].includes(k)) fault("INCOMPLETE_ROW", null, `unknown file-list field ${k}`);
  if (!testOnlyOk(fileList)) fault("INCOMPLETE_ROW", null, "file list test_only is either absent or true");
  if (fileList.slice_id !== values.slice.id) fault("SLICE_MISMATCH", null, "file list slice_id differs from the slice value");
  const seen = new Set(); const kept = [];
  for (const [n, f] of fileList.files.entries()) {
    if (!isObj(f)) { fault("INCOMPLETE_ROW", `#${n}`, "file entry is not an object"); continue; }
    const fid = isStr(f.file_id) ? f.file_id : `#${n}`;
    const want = ["file_id", "path", "class", "published_pin_sha256", "m1_original_sha256", "private", "sealed"];
    const extra = Object.keys(f).filter((k) => !want.includes(k)); const missing = want.filter((k) => !(k in f));
    if (extra.length || missing.length) { fault("INCOMPLETE_ROW", fid, `fields missing [${missing}] or unknown [${extra}]`); continue; }
    if (!isStr(f.file_id) || !isStr(f.path) || !isStr(f.class) || typeof f.private !== "boolean" || typeof f.sealed !== "boolean") { fault("INCOMPLETE_ROW", fid, "file_id, path, class are non-empty strings; private and sealed are booleans"); continue; }
    if (seen.has(f.file_id)) { fault("DUPLICATE_ROW", f.file_id, "file_id appears twice in the frozen list"); continue; }
    seen.add(f.file_id);
    if (f.private) { out.excluded.private++; continue; }
    if (f.sealed) { out.excluded.sealed++; continue; }
    if (!values.file_classes.includes(f.class)) { out.excluded.out_of_class++; continue; }
    kept.push(f);
  }
  let chosen = kept;
  if (values.census.mode === "capped_sample") {
    const key = (f) => sha256(`host-loss-sample/1\n${values.census.seed}\n${f.file_id}`);
    chosen = [...kept].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)).slice(0, values.census.cap);
    out.excluded.not_sampled = kept.length - chosen.length;
  }
  out.eligible = [...chosen].sort((a, b) => (a.file_id < b.file_id ? -1 : 1));
  return out;
}

// One pin per eligible file, or an invalid pin (never silently replaced).
export function pinFor(f, policy) {
  const pub = f.published_pin_sha256, m1 = f.m1_original_sha256;
  if (pub !== null && !(typeof pub === "string" && HEX64.test(pub))) return { invalid: "MALFORMED_PIN", why: "published_pin_sha256 is null or 64 lower-case hex" };
  if (m1 !== null && !(typeof m1 === "string" && HEX64.test(m1))) return { invalid: "MALFORMED_PIN", why: "m1_original_sha256 is null or 64 lower-case hex" };
  if (pub !== null && m1 !== null && pub !== m1) return { invalid: "PIN_MISMATCH", why: "the published pin differs from the live original's bytes at M1" };
  if (pub !== null) return { pin: pub, source: "pre_published" };
  if (policy === "pre_published_else_m1_original" && m1 !== null) return { pin: m1, source: "m1_original" };
  return { invalid: "MISSING_PIN", why: policy === "pre_published_only" ? "no pre-published pin (policy allows no fallback)" : "no pre-published pin and no M1 original hash" };
}

// ── (d) capture record, bound by sha256 to the freeze ──
const STATUSES = ["ok", "http_404", "http_410", "http_429", "http_5xx", "timeout", "truncated", "index_absent"];
const DEFINITIVE = ["http_404", "http_410", "index_absent"];
const UNRESOLVED = ["http_5xx", "http_429", "timeout", "truncated"];
export function checkCopy(c) {
  const want = ["file_id", "source_id", "url", "redirect_chain", "status", "proof", "body_b64", "body_sha256"];
  if (!isObj(c)) return "copy is not an object";
  const extra = Object.keys(c).filter((k) => !want.includes(k)); const missing = want.filter((k) => !(k in c));
  if (extra.length || missing.length) return `fields missing [${missing}] or unknown [${extra}]`;
  if (!isStr(c.file_id) || !isStr(c.source_id)) return "file_id and source_id are non-empty strings";
  if (hostOf(c.url) === null) return "url is an http(s) URL";
  if (!Array.isArray(c.redirect_chain) || c.redirect_chain.length > 10) return "redirect_chain is a list of at most 10 URLs";
  // Grok Bot N4: every hop is checked here, so a bad hop is caught even on a copy the scorer later ignores.
  if (c.redirect_chain.some((u) => hostOf(u) === null)) return "every redirect_chain hop is an http(s) URL";
  if (!STATUSES.includes(c.status)) return `status is one of ${STATUSES.join(", ")}`;
  if (c.proof !== null && (!isObj(c.proof) || Object.keys(c.proof).length !== 2 || !PROOF_KINDS.includes(c.proof.kind) || !isUtc(c.proof.date))) return "proof is null or {kind, date}";
  if (c.status === "ok") {
    if (typeof c.body_b64 !== "string" || !B64.test(c.body_b64)) return "an ok copy carries body_b64 (strict base64)";
    if (c.body_sha256 !== null && !(typeof c.body_sha256 === "string" && HEX64.test(c.body_sha256))) return "body_sha256 is null or 64 lower-case hex";
    const real = sha256(Buffer.from(c.body_b64, "base64"));
    if (c.body_sha256 !== null && c.body_sha256 !== real) return "body_sha256 does not match the body (recomputed)";
  } else if (c.body_b64 !== null || c.body_sha256 !== null) return "only an ok copy carries a body";
  return null;
}

// ── instrument manifest (V1): the scorer's own code, by sha256 ──
export const INSTRUMENT_FILES = Object.freeze(["scripts/lib/host-loss-core.mjs", "scripts/host-loss-001.mjs"]);
export function instrumentSha256(root = fileURLToPath(new URL("../../", import.meta.url))) {
  const lines = INSTRUMENT_FILES.map((p) => `${sha256(readFileSync(root + p))}  ${p}\n`).join("");
  return { sha256: sha256(lines), manifest: lines };
}

// ── (e) the offline replay scorer ──
const REASON_ORDER = [
  "INVALID_PIN", "AMBIGUOUS_GROUP", "DUPLICATE_ROW", "INCOMPLETE_ROW", "ZERO_ELIGIBLE_ROWS", "FIXTURE_ON_REAL_PATH",
  "SLICE_MISMATCH", "FREEZE_MISMATCH", "INSTRUMENT_MISMATCH", "CAPTURE_NOT_BOUND", "CAPTURE_OUTSIDE_WINDOW",
  "CAPTURER_MISMATCH", "TIME_ORDER", "MALFORMED_CAPTURE", "EXECUTION_FAILURE",
];

export function checkRunMeta(meta) {
  if (!isObj(meta)) refuse("WRONG_TYPE", "run meta is {executed_at, attempt, real_path}");
  for (const k of Object.keys(meta)) if (!["executed_at", "attempt", "real_path"].includes(k)) refuse("UNKNOWN_KEY", `run meta ${k}`);
  if (!isUtc(meta.executed_at)) refuse(meta.executed_at == null ? "MISSING_VALUE" : "WRONG_TYPE", "executed_at is a UTC time (required, no default)");
  if (meta.attempt !== 1 && meta.attempt !== 2) refuse(meta.attempt == null ? "MISSING_VALUE" : "OUT_OF_RANGE", "attempt is 1 or 2 (Field 7 allows one replay)");
  if (typeof meta.real_path !== "boolean") refuse("WRONG_TYPE", "real_path is a boolean");
}

// inputs: {values, files, freeze, capture} as BYTES (Buffer/Uint8Array/string); meta: {executed_at, attempt, real_path}
// opts.serializers: the rehearsal may pass extra TEST-ONLY serializers; on the real path only SERIALIZERS exist.
// opts.instrument: {sha256} of the code that is running (computed by the CLI; required).
export function scoreRun(inputs, meta, opts) {
  checkRunMeta(meta);
  if (!opts || !isObj(opts.instrument) || !HEX64.test(opts.instrument.sha256 || "")) refuse("MISSING_VALUE", "the running instrument's sha256 is required");
  const serializers = meta.real_path ? SERIALIZERS : { ...SERIALIZERS, ...(opts.serializers || {}) };
  const raw = {};
  for (const k of ["values", "files", "freeze", "capture"]) {
    if (inputs?.[k] == null) refuse("MISSING_INPUT", `${k} is required`);
    raw[k] = typeof inputs[k] === "string" ? Buffer.from(inputs[k], "utf8") : Buffer.from(inputs[k]);
  }
  const values = parseStrictJson(raw.values, "values");
  const verr = checkValues(values, serializers);
  if (verr.length) refuse(verr[0].code, verr.map((e) => `${e.path || "(root)"} ${e.code}: ${e.why}`).join("; "));
  const files = parseStrictJson(raw.files, "files");
  const freeze = parseStrictJson(raw.freeze, "freeze");
  const capture = parseStrictJson(raw.capture, "capture");
  const hashes = {
    values_sha256: sha256(raw.values), file_list_sha256: sha256(raw.files),
    freeze_sha256: sha256(raw.freeze), capture_sha256: sha256(raw.capture), instrument_sha256: opts.instrument.sha256,
  };
  const base = { format: "host-loss-receipt/1", test_only: !meta.real_path, executed_at: meta.executed_at, attempt: meta.attempt, inputs: hashes, floor: { p: values.floor.p, q: values.floor.q }, row_rule: values.row_rule };
  try {
    return { ...base, ...score(values, files, freeze, capture, meta, hashes, serializers) };
  } catch (e) {
    if (e instanceof Refused) throw e;
    return { ...base, verdict: "INCONCLUSIVE", reasons: [{ code: "EXECUTION_FAILURE", detail: String(e && e.message || e) }], counts: null, rows: [], exclusions: null };
  }
}

function score(values, files, freeze, capture, meta, hashes, serializers) {
  const reasons = [];
  const reason = (code, detail) => reasons.push({ code, detail });
  const map = loadGroupMap(values.origin_redirect_map);
  const ct = values.cutoffs;

  // fixtures on the real path (V4): any input marked test_only
  if (meta.real_path) for (const [k, o] of [["values", values], ["files", files], ["freeze", freeze], ["capture", capture]])
    if (isObj(o) && o.test_only === true) reason("FIXTURE_ON_REAL_PATH", `${k} is marked test_only`);

  // binding: freeze binds values, file list and instrument; capture binds the freeze
  const fz = isObj(freeze) && freeze.format === "host-loss-freeze/1" && isUtc(freeze.frozen_at)
    && ["values_sha256", "file_list_sha256", "instrument_sha256"].every((k) => typeof freeze[k] === "string" && HEX64.test(freeze[k]))
    && Object.keys(freeze).every((k) => ["format", "test_only", "frozen_at", "values_sha256", "file_list_sha256", "instrument_sha256", "capture_plan_sha256"].includes(k))
    && (!Object.hasOwn(freeze, "capture_plan_sha256") || (typeof freeze.capture_plan_sha256 === "string" && HEX64.test(freeze.capture_plan_sha256)))
    && testOnlyOk(freeze);
  if (!fz) reason("FREEZE_MISMATCH", "freeze is not a well-formed host-loss-freeze/1 record");
  else {
    if (freeze.values_sha256 !== hashes.values_sha256) reason("FREEZE_MISMATCH", "values differ from the frozen values");
    if (freeze.file_list_sha256 !== hashes.file_list_sha256) reason("FREEZE_MISMATCH", "file list differs from the frozen file list");
    if (freeze.instrument_sha256 !== hashes.instrument_sha256) reason("INSTRUMENT_MISMATCH", "the running scorer is not the frozen instrument");
    if (t(freeze.frozen_at) > t(ct.freeze)) reason("TIME_ORDER", "frozen after the freeze cutoff");
  }
  const capOk = isObj(capture) && capture.format === "host-loss-capture/1" && Array.isArray(capture.copies)
    && Object.keys(capture).every((k) => ["format", "test_only", "freeze_sha256", "captured_at", "capturer", "copies"].includes(k))
    && testOnlyOk(capture);
  let copies = [];
  if (!capOk) reason("MALFORMED_CAPTURE", "capture is not a well-formed host-loss-capture/1 record");
  else {
    if (capture.freeze_sha256 !== hashes.freeze_sha256) reason("CAPTURE_NOT_BOUND", "capture names a different freeze");
    if (!isUtc(capture.captured_at)) reason("MALFORMED_CAPTURE", "captured_at is a UTC time");
    else {
      if (t(capture.captured_at) < t(ct.alternate_capture) || t(capture.captured_at) > t(ct.capture_cutoff)) reason("CAPTURE_OUTSIDE_WINDOW", "captured_at is outside [alternate_capture, capture_cutoff]");
      if (fz && !(t(freeze.frozen_at) < t(capture.captured_at))) reason("TIME_ORDER", "captured before the freeze");
      if (!(t(capture.captured_at) < t(meta.executed_at))) reason("TIME_ORDER", "executed before the capture");
    }
    if (!isObj(capture.capturer) || capture.capturer.name !== values.capture_owner.name || capture.capturer.family !== values.capture_owner.family || Object.keys(capture.capturer).length !== 2)
      reason("CAPTURER_MISMATCH", "capturer is not the named capture owner");
    else for (const k of missingCapturePermissions(capture.capturer, values))
      reason("CAPTURER_MISMATCH", `the capturer's family needs ${k} = true (Field 10); it is false`);
    copies = capture.copies;
    // Kimi N2: one copy per (file_id, source_id); a repeated pair is malformed (K-C3).
    const pairs = new Set();
    for (const [n, c] of copies.entries()) {
      const e = checkCopy(c);
      if (e) { reason("MALFORMED_CAPTURE", `copy #${n}: ${e}`); continue; }
      const pair = `${c.file_id}\u0000${c.source_id}`;
      if (pairs.has(pair)) reason("MALFORMED_CAPTURE", `copy #${n}: (${c.file_id}, ${c.source_id}) appears twice`);
      pairs.add(pair);
    }
  }
  if (meta.attempt === 1 && t(meta.executed_at) > t(ct.final_deadline)) reason("TIME_ORDER", "executed after the final deadline");
  if (meta.attempt === 2 && t(meta.executed_at) > t(ct.retry_cutoff)) reason("TIME_ORDER", "the replay finished after the retry cutoff");

  // census and pins
  const cs = census(files, values);
  for (const f of cs.faults) reason(f.code, `${f.file_id ?? "file list"}: ${f.why}`);
  const pins = new Map();
  for (const f of cs.eligible) {
    const p = pinFor(f, values.pin_policy);
    if (p.invalid) reason("INVALID_PIN", `${f.file_id}: ${p.invalid} (${p.why})`);
    else pins.set(f.file_id, p);
  }
  // rows and groups
  const rows = [];
  const seenRow = new Set();
  for (const f of cs.eligible) {
    const g = values.groups.per_file[f.file_id];
    if (!g) { reason("AMBIGUOUS_GROUP", `${f.file_id}: no frozen group entry (never inferred from absence)`); continue; }
    for (const grp of [g.canonical, ...g.hosting]) if (!map.groups.has(grp)) reason("AMBIGUOUS_GROUP", `${f.file_id}: group ${grp} is not a group of the frozen map`);
    const removed = values.row_rule === "canonical_per_file" ? [g.canonical] : g.hosting;
    if (removed.length === 0) { reason("INCOMPLETE_ROW", `${f.file_id}: no hosting group to remove`); continue; }
    for (const r of removed) {
      const key = `${f.file_id}\u0000${r}`;
      if (seenRow.has(key)) { reason("DUPLICATE_ROW", `${f.file_id} / ${r} appears twice`); continue; }
      seenRow.add(key); rows.push({ file: f, removed_group: r });
    }
  }
  const listed = isObj(files) && Array.isArray(files.files) ? files.files : [];
  for (const k of Object.keys(values.groups.per_file)) if (!listed.some((f) => isObj(f) && f.file_id === k))
    reason("AMBIGUOUS_GROUP", `groups.per_file names ${k}, which the frozen file list lacks`);
  // every hop of every copy of an eligible file from an eligible source must be mapped (any status, proven or not: Q1)
  const eligibleSet = new Set(values.eligible_sources);
  const knownFiles = new Set(cs.eligible.map((f) => f.file_id));
  const exclusionsCopies = { ineligible_source: 0, other_file: 0 };
  const usable = [];
  if (!reasons.some((r) => r.code === "MALFORMED_CAPTURE")) for (const c of copies) {
    if (!knownFiles.has(c.file_id)) { exclusionsCopies.other_file++; continue; }
    if (!eligibleSet.has(c.source_id)) { exclusionsCopies.ineligible_source++; continue; }
    const path = map.groupsOfPath([c.url, ...c.redirect_chain]);
    if (path.ambiguous) { reason("AMBIGUOUS_GROUP", `${c.file_id} via ${c.source_id}: host ${path.host} is not in the frozen map`); continue; }
    usable.push({ ...c, groups: path.groups });
  }
  if (cs.eligible.length === 0 || (rows.length === 0 && !reasons.length)) reason("ZERO_ELIGIBLE_ROWS", "no eligible row remains after the census");

  const exclusions = { files: cs.excluded, copies: exclusionsCopies };
  if (reasons.length) {
    reasons.sort((a, b) => REASON_ORDER.indexOf(a.code) - REASON_ORDER.indexOf(b.code) || (a.detail < b.detail ? -1 : a.detail > b.detail ? 1 : 0));
    return { verdict: "INCONCLUSIVE", reasons, counts: null, rows: [], exclusions };
  }

  // per row, first fit
  const out = [];
  for (const { file: f, removed_group } of rows) {
    const pin = pins.get(f.file_id).pin;
    const rule = values.byte_rule[f.class];
    const digest = (bytes) => {
      if (rule.mode === "static_raw") return sha256(bytes);
      const r = serializers[`${rule.name}@${rule.version}`](bytes);
      return r.ok ? sha256(r.bytes) : null;
    };
    const cell = { file_id: f.file_id, removed_group, pin_source: pins.get(f.file_id).source, outcome: null, witness: null, negatives: [], unresolved: [], excluded: { touches_removed_group: 0, unproven: 0 } };
    const mine = usable.filter((c) => c.file_id === f.file_id).sort((a, b) => (a.source_id + a.url < b.source_id + b.url ? -1 : 1));
    const answeredSources = new Set();
    for (const c of mine) {
      if (c.groups.includes(removed_group)) { cell.excluded.touches_removed_group++; answeredSources.add(c.source_id); continue; }
      answeredSources.add(c.source_id);
      if (c.status === "ok") {
        const need = values.proof_per_source[c.source_id];
        if (!c.proof || c.proof.kind !== need || t(c.proof.date) > t(ct.capture_cutoff)) { cell.excluded.unproven++; continue; }
        const d = digest(Buffer.from(c.body_b64, "base64"));
        if (d === pin) { if (!cell.witness) cell.witness = { source_id: c.source_id, url: c.url, sha256: d }; }
        else cell.negatives.push({ source_id: c.source_id, url: c.url, why: d === null ? "UNREADABLE_AS_CLASS" : "WRONG_BYTES" });
      } else if (DEFINITIVE.includes(c.status)) cell.negatives.push({ source_id: c.source_id, url: c.url, why: c.status.toUpperCase() });
      else if (UNRESOLVED.includes(c.status)) cell.unresolved.push({ source_id: c.source_id, url: c.url, why: c.status.toUpperCase() });
    }
    for (const s of values.eligible_sources) if (!answeredSources.has(s)) cell.unresolved.push({ source_id: s, url: null, why: "MISSING_REQUIRED_CAPTURE" });
    cell.outcome = cell.witness ? "RECOVERED" : cell.unresolved.length ? "INCONCLUSIVE" : "LOST";
    out.push(cell);
  }
  const counts = { eligible_rows: out.length, recovered: 0, lost: 0, inconclusive: 0 };
  for (const r of out) counts[r.outcome.toLowerCase()]++;
  if (counts.inconclusive) return { verdict: "INCONCLUSIVE", reasons: [{ code: "INCONCLUSIVE_ROW", detail: `${counts.inconclusive} row(s) INCONCLUSIVE; any INCONCLUSIVE row makes the run INCONCLUSIVE` }], counts, rows: out, exclusions };
  const lhs = BigInt(values.floor.q) * BigInt(counts.recovered), rhs = BigInt(values.floor.p) * BigInt(counts.eligible_rows);
  return {
    verdict: lhs >= rhs ? "PASS" : "FAIL",
    reasons: [{ code: "FLOOR", detail: `q*RECOVERED = ${values.floor.q}*${counts.recovered} = ${lhs} ${lhs >= rhs ? ">=" : "<"} p*eligible = ${values.floor.p}*${counts.eligible_rows} = ${rhs}` }],
    counts, rows: out, exclusions,
  };
}

export function freezeRecord({ valuesBytes, filesBytes, frozenAt, instrument, testOnly, capturePlanBytes }) {
  if (!isUtc(frozenAt)) refuse("MISSING_VALUE", "frozen_at is a UTC time (required)");
  const r = { format: "host-loss-freeze/1", frozen_at: frozenAt, values_sha256: sha256(valuesBytes), file_list_sha256: sha256(filesBytes), instrument_sha256: instrument.sha256 };
  if (capturePlanBytes != null) r.capture_plan_sha256 = sha256(capturePlanBytes);
  if (testOnly) r.test_only = true;
  return canonicalJson(r);
}
