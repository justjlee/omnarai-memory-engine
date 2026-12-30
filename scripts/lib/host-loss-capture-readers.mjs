// Host loss capture step: the index and proof READERS for the three eligible sources the curator chose (DL-0135
// decision 2: GitHub, Hugging Face, the Internet Archive), README C5 and C6. Each reader is written from that
// service's public documentation (cited below) and is exercised here only against fake .test hosts that serve
// hand-written answers in those documented shapes. No request in this build has reached a real host.
// Claude Duet (Anthropic, Claude), 20 Dec 2026, round 47 item 8A; curator-prompted; initiated by xz.
//
// A reader turns one plan location (where one eligible source keeps one file) into one copy entry of
// host-loss-capture/1: {url, redirect_chain, status, proof, body}. It reads three things, in this order:
//   index   the source's own listing, which can say "not there" (documented absence -> index_absent)
//   content the file's bytes (redirects followed, every hop recorded)
//   proof   only for an ok body: the source's dated record of exactly those bytes (README C6)
// How each answer becomes a status is shared (see captureWith): an index or proof lookup that is unresolved (5xx,
// 429, timeout, truncated) leaves the copy unresolved; an index that is itself missing (404/410) or malformed, a
// paged or cut-off listing that does not show the file, a record for another version, or a date after the
// capture's own clock is "otherwise indeterminate" (Field 6), written as http_5xx (README C3), so #363 scores the
// row INCONCLUSIVE, never LOST. A proof that is definitively missing (404/410) or is for other bytes gives proof null.
//
// Documentation each reader follows (read 20 Dec 2026; quoted shapes only, no request made):
//   GitHub REST "Get a tree"  GET /repos/{owner}/{repo}/git/trees/{tree_sha}?recursive=1
//       -> {sha, url, tree: [{path, mode, type: blob|tree|commit, sha, size?, url?}], truncated}
//       https://docs.github.com/en/rest/git/trees#get-a-tree ("If truncated is true ... the number of items in the
//       tree array exceeded our maximum limit"); tree_sha may be a commit SHA.
//   GitHub REST "Get a commit" GET /repos/{owner}/{repo}/commits/{ref}
//       -> {sha, commit: {author: {date}, committer: {date}, ...}, ...}  https://docs.github.com/en/rest/commits/commits#get-a-commit
//   GitHub raw bytes           https://raw.githubusercontent.com/{owner}/{repo}/{ref}/{path}
//   Hugging Face Hub "list repo tree" GET /api/{repo_type}s/{repo_id}/tree/{revision}/{path}
//       -> [{type: file|directory, oid, size, path, lfs?: {oid, size, pointerSize}}], paged by a Link rel="next"
//       header. https://huggingface.co/docs/hub/api (and huggingface_hub HfApi.list_repo_tree)
//   Hugging Face Hub "list repo commits" GET /api/{repo_type}s/{repo_id}/commits/{revision}
//       -> [{id, title, message, authors, date}], newest first. (huggingface_hub HfApi.list_repo_commits)
//   Hugging Face raw bytes     https://huggingface.co/{datasets/|spaces/|}{repo_id}/resolve/{revision}/{path}
//       (a large file redirects to the Hub's own storage hosts, which DL-0135 maps to Hugging Face)
//   Internet Archive Wayback CDX server  GET /cdx/search/cdx?url=...&output=json&fl=...
//       -> [[field names...], [values...], ...]; [] when nothing is captured; with a resume key, an empty row and
//       then [resumeKey] end a cut-off listing. https://github.com/internetarchive/wayback/tree/master/wayback-cdx-server
//   Internet Archive raw capture  https://web.archive.org/web/{timestamp}id_/{original url}  (the archived bytes,
//       no Wayback rewriting); the CDX "digest" is base32 SHA-1 of the archived payload, so it is logged, never used
//       as the sha256.
import { createHash } from "node:crypto";
import { parseStrictJson, hostOf, sha256, Refused } from "./host-loss-core.mjs";

const refuse = (code, detail) => { throw new Refused(code, detail); };
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isStr = (x) => typeof x === "string" && x.trim().length > 0;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
export const isUtcTime = (x) => typeof x === "string" && UTC.test(x) && !Number.isNaN(Date.parse(x))
  && new Date(Date.parse(x)).toISOString().slice(0, 19) === x.slice(0, 19);
const GIT_ID = /^[0-9a-f]{40}$/;
const GIT_OBJ = /^([0-9a-f]{40}|[0-9a-f]{64})$/;
const HEX64 = /^[0-9a-f]{64}$/;
const HOSTNAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
// a base URL: https, a lower-case host, an optional path of plain segments, no trailing slash, query, port or user
const BASE = /^https:\/\/([a-z0-9.-]+)((\/[A-Za-z0-9._~-]+)*)$/;
const GH_NAME = /^[A-Za-z0-9_.-]+$/;
const HF_PART = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const REF = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;
const HF_TYPES = Object.freeze(["model", "dataset", "space"]);

// The readers a plan may name. test-contract/1 is the TEST-ONLY contract #368 built (present-json/1 index,
// {kind, date, sha256} proof); the real network refuses it.
export const READERS = Object.freeze(["github/1", "huggingface/1", "wayback/1", "test-contract/1"]);
export const TEST_READERS = Object.freeze(["test-contract/1"]);
// The proof kind each reader gives (#363's two kinds); the plan is refused if values.proof_per_source differs.
export const READER_PROOF_KIND = Object.freeze({ "github/1": "git_hf_commit", "huggingface/1": "git_hf_commit", "wayback/1": "archive_capture", "test-contract/1": null });
// GitHub asks API callers for a User-Agent and the JSON media type (docs: "Getting started with the REST API").
// The User-Agent names this tool only, never a person.
export const GITHUB_HEADERS = Object.freeze({ accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "omnarai-host-loss-capture/1" });

export function encodePath(p) {
  if (typeof p !== "string" || p.length === 0) refuse("BAD_PATH", "a file path is a non-empty string");
  const segs = p.split("/");
  if (segs.some((x) => x === "" || x === "." || x === "..")) refuse("BAD_PATH", `file path ${JSON.stringify(p)} has an empty, "." or ".." segment`);
  return segs.map((x) => encodeURIComponent(x)).join("/");
}
const baseHost = (b, where) => {
  if (typeof b !== "string") refuse(b === null ? "NULL_VALUE" : "WRONG_TYPE", `${where} is an https base URL`);
  const m = BASE.exec(b);
  if (!m || !HOSTNAME.test(m[1])) refuse("BAD_TEMPLATE", `${where}: https://<lower-case host>[/path], no trailing slash, query, port or user`);
  return m[1];
};
const req = (cond, code, detail) => { if (!cond) refuse(code, detail); };
const exactKeys = (o, keys, where) => {
  req(isObj(o), "WRONG_TYPE", `${where} is an object`);
  for (const k of Object.keys(o)) req(keys.includes(k), "UNKNOWN_KEY", `${where}.${k}`);
  for (const k of keys) { req(k in o, "MISSING_VALUE", `${where}.${k}`); req(o[k] !== null, "NULL_VALUE", `${where}.${k} is still null`); }
};
// Antigravity N-4 (relay #35): a template (and a plan location URL, below) has no whitespace and no "#" anywhere.
const TEMPLATE = /^https:\/\/([^/{}?#@:\s]+)\/[^{}\s#]*\{path\}[^{}\s#]*$/;
const urlHost = (u, where, { template = false } = {}) => {
  if (typeof u !== "string") refuse(u === null ? "NULL_VALUE" : "WRONG_TYPE", `${where} is a URL`);
  if (template) { const m = TEMPLATE.exec(u); req(m && u.split("{path}").length === 2 && HOSTNAME.test(m[1]), "BAD_TEMPLATE", `${where}: an https URL with exactly one {path} after the host, no port, no user, no whitespace or "#"`); return m[1]; }
  const h = hostOf(u);
  req(h !== null && u.startsWith("https://") && HOSTNAME.test(h) && !/[\s{}#]/.test(u) && !new URL(u).port && !new URL(u).username, "BAD_TEMPLATE", `${where}: an https URL on a lower-case host, no port, no user, no whitespace or "#"`);
  return h;
};

// ── source sheets (what the plan writer reads) and plan locations (what the capture reads) ──
// Each check returns {contentHost, hosts}: contentHost must be in the frozen origin_redirect_map (the scorer maps
// it); hosts are every host the location can make a request to (for the fake-network guard).
export const SHEET_KEYS = Object.freeze({
  "github/1": ["reader", "api_base", "raw_base", "owner", "repo", "commit", "content_ref", "path_prefix"],
  "huggingface/1": ["reader", "base", "repo_type", "repo_id", "revision", "content_revision", "path_prefix"],
  "wayback/1": ["reader", "cdx_base", "web_base", "original_url_template"],
  "test-contract/1": ["reader", "content_url_template", "index_url_template", "proof_url_template"],
});
export const LOCATION_KEYS = Object.freeze({
  "github/1": ["reader", "api_base", "raw_base", "owner", "repo", "commit", "content_ref", "path"],
  "huggingface/1": ["reader", "base", "repo_type", "repo_id", "revision", "content_revision", "path"],
  "wayback/1": ["reader", "cdx_base", "web_base", "original_url"],
  "test-contract/1": ["reader", "content_url", "index_url", "proof_url"],
});
const prefixOk = (p) => p === "" || (typeof p === "string" && p.endsWith("/") && (() => { try { encodePath(p.slice(0, -1)); return true; } catch { return false; } })());
function checkCommon(e, where, kind) {
  const r = e.reader;
  if (r === "github/1") {
    const api = baseHost(e.api_base, `${where}.api_base`), raw = baseHost(e.raw_base, `${where}.raw_base`);
    req(typeof e.owner === "string" && GH_NAME.test(e.owner) && typeof e.repo === "string" && GH_NAME.test(e.repo), "WRONG_TYPE", `${where}: owner and repo are GitHub names`);
    req(typeof e.commit === "string" && GIT_ID.test(e.commit), "WRONG_TYPE", `${where}.commit is a full 40-hex commit id (a proof needs a dated commit, never a branch)`);
    req(typeof e.content_ref === "string" && REF.test(e.content_ref) && !e.content_ref.split("/").some((x) => x === "." || x === ".."), "WRONG_TYPE", `${where}.content_ref is a commit id or a ref name`);
    return { contentHost: raw, hosts: [api, raw] };
  }
  if (r === "huggingface/1") {
    const h = baseHost(e.base, `${where}.base`);
    req(HF_TYPES.includes(e.repo_type), "WRONG_TYPE", `${where}.repo_type is model, dataset or space`);
    req(typeof e.repo_id === "string" && e.repo_id.split("/").length <= 2 && e.repo_id.split("/").every((x) => HF_PART.test(x)), "WRONG_TYPE", `${where}.repo_id is "name" or "namespace/name"`);
    req(typeof e.revision === "string" && GIT_ID.test(e.revision), "WRONG_TYPE", `${where}.revision is a full 40-hex commit id (a proof needs a dated commit, never a branch)`);
    req(typeof e.content_revision === "string" && REF.test(e.content_revision) && !e.content_revision.split("/").some((x) => x === "." || x === ".."), "WRONG_TYPE", `${where}.content_revision is a commit id or a ref name`);
    return { contentHost: h, hosts: [h] };
  }
  if (r === "wayback/1") {
    const c = baseHost(e.cdx_base, `${where}.cdx_base`), w = baseHost(e.web_base, `${where}.web_base`);
    const o = kind === "sheet" ? urlHost(e.original_url_template, `${where}.original_url_template`, { template: true }) : urlHost(e.original_url, `${where}.original_url`);
    // the original URL is never requested (it is a path inside the archive's URL); its host is checked for the guard
    return { contentHost: w, hosts: [c, w, o] };
  }
  if (r === "test-contract/1") {
    const T = kind === "sheet";
    const ch = urlHost(T ? e.content_url_template : e.content_url, `${where}.content_url${T ? "_template" : ""}`, { template: T });
    const ph = urlHost(T ? e.proof_url_template : e.proof_url, `${where}.proof_url${T ? "_template" : ""}`, { template: T });
    const iv = T ? e.index_url_template : e.index_url;
    const ih = iv === "none" ? null : urlHost(iv, `${where}.index_url${T ? "_template" : ""}`, { template: T });
    return { contentHost: ch, hosts: [ch, ph, ih].filter(Boolean) };
  }
  refuse("WRONG_TYPE", `${where}.reader is one of ${READERS.join(", ")}`);
}
// A source sheet entry (host-loss-capture-sources/1). test-contract/1's index_url_template is a template or "none".
export function checkSheetEntry(e, where) {
  req(isObj(e), e === null ? "NULL_VALUE" : "WRONG_TYPE", `${where} is an object`);
  req(READERS.includes(e.reader), e.reader == null ? "MISSING_VALUE" : "WRONG_TYPE", `${where}.reader is one of ${READERS.join(", ")}`);
  exactKeys(e, SHEET_KEYS[e.reader], where);
  if ("path_prefix" in e) req(prefixOk(e.path_prefix), "WRONG_TYPE", `${where}.path_prefix is "" or a relative directory ending in "/"`);
  return checkCommon(e, where, "sheet");
}
export function checkLocation(e, where) {
  req(isObj(e), e === null ? "NULL_VALUE" : "WRONG_TYPE", `${where} is an object`);
  req(READERS.includes(e.reader), e.reader == null ? "MISSING_VALUE" : "WRONG_TYPE", `${where}.reader is one of ${READERS.join(", ")}`);
  exactKeys(e, LOCATION_KEYS[e.reader], where);
  if ("path" in e) encodePath(e.path);
  return checkCommon(e, where, "location");
}
// The plan writer: one source sheet entry and one file path -> that file's location at that source.
export function locate(entry, path) {
  encodePath(path);
  const r = entry.reader;
  if (r === "github/1") return { reader: r, api_base: entry.api_base, raw_base: entry.raw_base, owner: entry.owner, repo: entry.repo, commit: entry.commit, content_ref: entry.content_ref, path: entry.path_prefix + path };
  if (r === "huggingface/1") return { reader: r, base: entry.base, repo_type: entry.repo_type, repo_id: entry.repo_id, revision: entry.revision, content_revision: entry.content_revision, path: entry.path_prefix + path };
  if (r === "wayback/1") return { reader: r, cdx_base: entry.cdx_base, web_base: entry.web_base, original_url: entry.original_url_template.replace("{path}", encodePath(path)) };
  const fill = (tpl) => tpl.replace("{path}", encodePath(path));
  return { reader: r, content_url: fill(entry.content_url_template), index_url: entry.index_url_template === "none" ? "none" : fill(entry.index_url_template), proof_url: fill(entry.proof_url_template) };
}

// ── answer parsers: pure functions, one per documented answer. Each returns {ok: true, ...} or {ok: false, cause}.
// Fields a reader uses are required and typed; other fields in a third-party answer are ignored (README C15). ──
const bad = (cause) => ({ ok: false, cause: `INDETERMINATE:${cause}` });
const strict = (bytes, what) => { try { return { v: parseStrictJson(bytes, what) }; } catch { return null; } };
// Does a Link header (RFC 8288 section 3) name a next page? Link = #link-value, link-value = "<" URI ">" *(";"
// link-param), link-param = token ["=" (token / quoted-string)]. The rel value is one or more relation types
// separated by spaces (section 3.3: rel="prev next" names both), compared case-insensitively (section 2.1.1); only
// the first rel parameter of a link-value counts (section 3.3). Commas and semicolons inside <...> or a quoted string
// are not separators. Only the whole token "next" counts ("nextish" does not). Antigravity AG-N1, round 48 item 10A.
export function linkHasNext(link) {
  if (typeof link !== "string") return false;
  // split on a separator character outside <...> and outside a quoted string (a backslash escapes inside quotes)
  const splitOutside = (s, sep) => {
    const out = []; let cur = "", inQ = false, inA = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inQ) { cur += ch; if (ch === "\\" && i + 1 < s.length) cur += s[++i]; else if (ch === '"') inQ = false; continue; }
      if (inA) { cur += ch; if (ch === ">") inA = false; continue; }
      if (ch === '"') inQ = true; else if (ch === "<") inA = true;
      if (ch === sep) { out.push(cur); cur = ""; } else cur += ch;
    }
    out.push(cur); return out;
  };
  const unquote = (v) => (v.length >= 2 && v[0] === '"' && v[v.length - 1] === '"') ? v.slice(1, -1).replace(/\\(.)/g, "$1") : v;
  for (const value of splitOutside(link, ",")) {
    const parts = splitOutside(value, ";");
    if (!/^\s*<[^>]*>\s*$/.test(parts[0])) continue; // not a link-value
    for (const p of parts.slice(1)) {
      const eq = p.indexOf("=");
      if (eq < 0 || p.slice(0, eq).trim().toLowerCase() !== "rel") continue;
      if (unquote(p.slice(eq + 1).trim()).split(/[ \t]+/).some((t) => t.toLowerCase() === "next")) return true;
      break; // only the first rel of a link-value
    }
  }
  return false;
}
const dateAfter = (iso, nowMs) => Date.parse(iso) > nowMs;

// GitHub "Get a tree" at a commit: is `path` a blob in it?
export function readGithubTree(bytes, path) {
  const j = strict(bytes, "github tree"); if (!j) return bad("MALFORMED_INDEX");
  const v = j.v;
  if (!isObj(v) || typeof v.sha !== "string" || !GIT_OBJ.test(v.sha) || !Array.isArray(v.tree) || typeof v.truncated !== "boolean") return bad("MALFORMED_INDEX");
  const seen = new Set(); let hit = null;
  for (const e of v.tree) {
    if (!isObj(e) || typeof e.path !== "string" || e.path.length === 0 || !["blob", "tree", "commit"].includes(e.type) || typeof e.sha !== "string" || !GIT_OBJ.test(e.sha) || typeof e.mode !== "string") return bad("MALFORMED_INDEX");
    if (e.type === "blob" && "size" in e && !(Number.isSafeInteger(e.size) && e.size >= 0)) return bad("MALFORMED_INDEX");
    if (seen.has(e.path)) return bad("MALFORMED_INDEX"); // one entry per path
    seen.add(e.path);
    if (e.path === path) hit = e;
  }
  if (hit) return hit.type === "blob" ? { ok: true, present: true, git_blob: hit.sha } : { ok: true, present: false, why: `path is a ${hit.type}` };
  if (v.truncated) return bad("INDEX_TRUNCATED"); // a cut-off listing that does not show the file says nothing
  return { ok: true, present: false, why: "not in the tree at that commit" };
}
// GitHub "Get a commit": the commit's own dated record (committer date; README C16).
export function readGithubCommit(bytes, commit, nowMs) {
  const j = strict(bytes, "github commit"); if (!j) return bad("MALFORMED_PROOF");
  const v = j.v;
  if (!isObj(v) || typeof v.sha !== "string" || !isObj(v.commit) || !isObj(v.commit.committer) || !isUtcTime(v.commit.committer.date)) return bad("MALFORMED_PROOF");
  if (v.sha !== commit) return bad("PROOF_OTHER_COMMIT"); // a record for another commit is not this version's record
  if (dateAfter(v.commit.committer.date, nowMs)) return bad("DATE_AFTER_CLOCK");
  return { ok: true, date: v.commit.committer.date };
}
// Hugging Face "list repo tree" of the file's directory: is `path` a file in it?
export function readHfTree(bytes, link, path) {
  const j = strict(bytes, "hf tree"); if (!j) return bad("MALFORMED_INDEX");
  const v = j.v;
  if (!Array.isArray(v)) return bad("MALFORMED_INDEX");
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  const seen = new Set(); let hit = null;
  for (const e of v) {
    if (!isObj(e) || !["file", "directory"].includes(e.type) || typeof e.path !== "string" || e.path.length === 0 || typeof e.oid !== "string" || !GIT_OBJ.test(e.oid) || !(Number.isSafeInteger(e.size) && e.size >= 0)) return bad("MALFORMED_INDEX");
    if ("lfs" in e && !(isObj(e.lfs) && typeof e.lfs.oid === "string" && HEX64.test(e.lfs.oid) && Number.isSafeInteger(e.lfs.size))) return bad("MALFORMED_INDEX");
    const parent = e.path.includes("/") ? e.path.slice(0, e.path.lastIndexOf("/")) : "";
    if (parent !== dir) return bad("MALFORMED_INDEX"); // an entry from another directory: not the listing asked for
    if (seen.has(e.path)) return bad("MALFORMED_INDEX");
    seen.add(e.path);
    if (e.path === path) hit = e;
  }
  if (hit) return hit.type === "file" ? { ok: true, present: true, git_blob: hit.oid, lfs_sha256: hit.lfs ? hit.lfs.oid : null } : { ok: true, present: false, why: "path is a directory" };
  if (linkHasNext(link)) return bad("INDEX_PAGED"); // a paged listing that does not show the file says nothing (README C17)
  return { ok: true, present: false, why: "not in the directory listing at that revision" };
}
// Hugging Face "list repo commits" at the revision: its first entry is that commit's dated record.
export function readHfCommits(bytes, revision, nowMs) {
  const j = strict(bytes, "hf commits"); if (!j) return bad("MALFORMED_PROOF");
  const v = j.v;
  if (!Array.isArray(v) || v.length === 0 || !isObj(v[0]) || typeof v[0].id !== "string" || !isUtcTime(v[0].date)) return bad("MALFORMED_PROOF");
  if (v[0].id !== revision) return bad("PROOF_OTHER_COMMIT");
  if (dateAfter(v[0].date, nowMs)) return bad("DATE_AFTER_CLOCK");
  return { ok: true, date: v[0].date };
}
// Wayback CDX (output=json, fl=CDX_FIELDS): the newest capture with status 200 (README C18).
export const CDX_FIELDS = Object.freeze(["timestamp", "original", "statuscode", "digest", "length"]);
const TS = /^\d{14}$/;
export const tsIso = (ts) => {
  if (typeof ts !== "string" || !TS.test(ts)) return null;
  const iso = `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}T${ts.slice(8, 10)}:${ts.slice(10, 12)}:${ts.slice(12, 14)}Z`;
  return isUtcTime(iso) ? iso : null;
};
export function readCdx(bytes, nowMs) {
  const j = strict(bytes, "cdx"); if (!j) return bad("MALFORMED_INDEX");
  const v = j.v;
  if (!Array.isArray(v)) return bad("MALFORMED_INDEX");
  if (v.length === 0) return { ok: true, present: false, why: "no capture listed" };
  if (!Array.isArray(v[0]) || v[0].length !== CDX_FIELDS.length || v[0].some((x, i) => x !== CDX_FIELDS[i])) return bad("MALFORMED_INDEX");
  const rows = [];
  for (let i = 1; i < v.length; i++) {
    const r = v[i];
    if (Array.isArray(r) && r.length === 0) {
      // the documented end of a cut-off listing: an empty row, then [resumeKey]
      if (i === v.length - 2 && Array.isArray(v[i + 1]) && v[i + 1].length === 1 && typeof v[i + 1][0] === "string") return bad("INDEX_PAGED");
      return bad("MALFORMED_INDEX");
    }
    if (!Array.isArray(r) || r.length !== CDX_FIELDS.length || r.some((x) => typeof x !== "string")) return bad("MALFORMED_INDEX");
    const [timestamp, original, statuscode, digest, length] = r;
    const iso = tsIso(timestamp);
    if (iso === null || hostOf(original) === null || !/^(\d{3}|-)$/.test(statuscode) || !/^([A-Z2-7]{32}|-)$/.test(digest) || !/^(\d+|-)$/.test(length)) return bad("MALFORMED_INDEX");
    if (dateAfter(iso, nowMs)) return bad("DATE_AFTER_CLOCK"); // a capture listed after the capture's own clock is not a possible answer
    rows.push({ timestamp, iso, original, statuscode, digest });
  }
  const ok = rows.filter((r) => r.statuscode === "200");
  if (!ok.length) return { ok: true, present: false, why: rows.length ? "no capture with status 200" : "no capture listed" };
  let best = ok[0];
  for (const r of ok) if (r.timestamp > best.timestamp) best = r;
  return { ok: true, present: true, capture: best };
}
// test-contract/1 (TEST-ONLY, #368 as built): index {present: bool}; proof {kind, date, sha256}.
export function readTestIndex(bytes) {
  const j = strict(bytes, "index"); if (!j) return bad("MALFORMED_INDEX");
  const v = j.v;
  if (isObj(v) && Object.keys(v).length === 1 && typeof v.present === "boolean") return { ok: true, present: v.present, why: v.present ? null : "index says present: false" };
  return bad("MALFORMED_INDEX");
}
export function readTestProof(bytes, kind) {
  const j = strict(bytes, "proof"); if (!j) return bad("MALFORMED_PROOF");
  const v = j.v;
  if (!(isObj(v) && Object.keys(v).length === 3 && v.kind === kind && isUtcTime(v.date) && typeof v.sha256 === "string" && HEX64.test(v.sha256))) return bad("MALFORMED_PROOF");
  return { ok: true, date: v.date, sha256: v.sha256 };
}

export const gitBlobSha1 = (body) => createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${body.length}\0`, "utf8"), body])).digest("hex");
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const base32Sha1 = (body) => {
  const d = createHash("sha1").update(body).digest(); let bits = 0, val = 0, out = "";
  for (const b of d) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
};

// ── the readers' URLs ──
const hfPrefix = (t) => (t === "dataset" ? "datasets/" : t === "space" ? "spaces/" : "");
const hfRepo = (id) => id.split("/").map(encodeURIComponent).join("/");
export const URLS = Object.freeze({
  githubTree: (l) => `${l.api_base}/repos/${l.owner}/${l.repo}/git/trees/${l.commit}?recursive=1`,
  githubCommit: (l) => `${l.api_base}/repos/${l.owner}/${l.repo}/commits/${l.commit}`,
  githubRaw: (l, ref) => `${l.raw_base}/${l.owner}/${l.repo}/${ref}/${encodePath(l.path)}`,
  hfTree: (l) => { const d = l.path.includes("/") ? l.path.slice(0, l.path.lastIndexOf("/")) : ""; return `${l.base}/api/${l.repo_type}s/${hfRepo(l.repo_id)}/tree/${l.revision}${d ? "/" + encodePath(d) : ""}`; },
  hfCommits: (l) => `${l.base}/api/${l.repo_type}s/${hfRepo(l.repo_id)}/commits/${l.revision}`,
  hfResolve: (l, rev) => `${l.base}/${hfPrefix(l.repo_type)}${hfRepo(l.repo_id)}/resolve/${rev}/${encodePath(l.path)}`,
  cdx: (l) => `${l.cdx_base}?url=${encodeURIComponent(l.original_url)}&output=json&fl=${CDX_FIELDS.join(",")}`,
  waybackRaw: (l, ts) => `${l.web_base}/${ts}id_/${l.original_url}`,
});

// ── one copy entry, from one location, with the shared status rules ──
// h: {lookup(url, purpose, follow, headers) -> {status, chain, body, link, cause}, cached(key, fn), now(), proofKind}
// Returns {url, redirect_chain, status, proof, body, note}.
const IS_GONE = (s) => s === "http_404" || s === "http_410";
const INDET = "http_5xx"; // README C3
export async function captureWith(loc, h) {
  const note = { index: null, content: null, proof: null, checks: {} };
  const out = (url, chain, status, body, proof) => ({ url, redirect_chain: chain, status, body: status === "ok" ? body : null, proof: status === "ok" ? proof : null, note });
  // index: a listing answer -> PRESENT | ABSENT | unresolved
  const indexStep = async (url, headers, parse) => {
    const r = await h.cached(`index ${url}`, () => h.lookup(url, "index", false, headers));
    if (r.status === "ok") {
      const p = parse(r.body, r.link);
      if (!p.ok) { note.index = p.cause; return { status: INDET }; }
      note.index = p.present ? "PRESENT" : `ABSENT: ${p.why}`;
      return p.present ? { go: true, p } : { status: "index_absent" };
    }
    if (IS_GONE(r.status)) { note.index = `INDETERMINATE:INDEX_${r.status.toUpperCase()}`; return { status: INDET, gone: r.status }; } // the index itself missing is not documented absence (but see DL-0136 below)
    note.index = r.cause; return { status: r.status };
  };
  // proof: a dated record answer, then (for git) the bytes at that commit, hashed
  const recordStep = async (url, headers, parse) => {
    const r = await h.cached(`proof ${url}`, () => h.lookup(url, "proof", false, headers));
    if (r.status === "ok") { const p = parse(r.body); if (!p.ok) { note.proof = p.cause; return { status: INDET }; } return { p }; }
    if (IS_GONE(r.status)) { note.proof = `PROOF_ABSENT_${r.status.toUpperCase()}`; return { none: true }; }
    note.proof = `PROOF_${r.cause}`; return { status: r.status };
  };
  const bytesAtCommit = async (url, contentUrl, contentBody, bodySha, kind, date) => {
    let b;
    if (url === contentUrl) { b = contentBody; note.checks.proof_bytes = "THE CONTENT REQUEST (same URL, at the commit)"; }
    else {
      const r = await h.lookup(url, "proof-bytes", true, {});
      if (r.status !== "ok") {
        if (IS_GONE(r.status)) { note.proof = `PROOF_BYTES_ABSENT_${r.status.toUpperCase()}`; return { proof: null }; }
        note.proof = `PROOF_BYTES_${r.cause}`; return { status: r.status };
      }
      b = r.body; note.checks.proof_bytes_chain = r.chain;
    }
    if (sha256(b) !== bodySha) { note.proof = "PROOF_OTHER_VERSION"; return { proof: null }; }
    note.proof = "PROOF"; return { proof: { kind, date } };
  };
  const finish = (url, cr, proofRes) => {
    if (proofRes.status) return out(url, cr.chain, proofRes.status, null, null); // an unresolved proof leaves the copy unresolved (C6)
    return out(url, cr.chain, "ok", cr.body, proofRes.proof);
  };

  if (loc.reader === "github/1") {
    const url = URLS.githubRaw(loc, loc.content_ref);
    const ix = await indexStep(URLS.githubTree(loc), GITHUB_HEADERS, (b) => readGithubTree(b, loc.path));
    if (!ix.go) return out(url, [], ix.status, null, null);
    const cr = await h.lookup(url, "content", true, {}); note.content = cr.cause;
    if (cr.status !== "ok") return out(url, cr.chain, cr.status, null, null);
    note.checks.git_blob_sha1_matches_tree = gitBlobSha1(cr.body) === ix.p.git_blob; // logged only
    const rec = await recordStep(URLS.githubCommit(loc), GITHUB_HEADERS, (b) => readGithubCommit(b, loc.commit, h.now()));
    if (rec.status) return out(url, cr.chain, rec.status, null, null);
    if (rec.none) return out(url, cr.chain, "ok", cr.body, null);
    return finish(url, cr, await bytesAtCommit(URLS.githubRaw(loc, loc.commit), url, cr.body, sha256(cr.body), "git_hf_commit", rec.p.date));
  }
  if (loc.reader === "huggingface/1") {
    const url = URLS.hfResolve(loc, loc.content_revision);
    const ix = await indexStep(URLS.hfTree(loc), {}, (b, link) => readHfTree(b, link, loc.path));
    if (ix.gone) {
      // Curator decision of 20 Dec 2026 (DL-0136), replacing README C20 (a) for Hugging Face: a listing of a FOLDER
      // inside the repository that answers 404/410 is documented absence (index_absent) for every planned file under
      // that folder, once a separate read in the same capture shows the repository AND the pinned revision exist.
      // That read is the revision's commit record (the same request as the proof record, read once per capture).
      // A missing repository, revision or commit (the record 404/410), a record for another commit, a record dated
      // after the clock, a malformed record, or the read itself unresolved stays indeterminate. The root listing
      // (a file at the top level) is the repository itself, not a folder inside it: indeterminate as before.
      const dir = loc.path.includes("/") ? loc.path.slice(0, loc.path.lastIndexOf("/")) : "";
      if (dir === "") { note.exists = "NOT_READ: the listing is the repository root"; return out(url, [], ix.status, null, null); }
      const cu = URLS.hfCommits(loc);
      const ex = await h.cached(`proof ${cu}`, () => h.lookup(cu, "proof", false, {}));
      if (ex.status === "ok") {
        const p = readHfCommits(ex.body, loc.revision, h.now());
        if (p.ok) {
          note.exists = `REVISION_EXISTS: ${loc.revision} dated ${p.date}`;
          note.index = `ABSENT: the folder listing answered ${ix.gone}; the repository and the pinned revision exist (DL-0136)`;
          return out(url, [], "index_absent", null, null);
        }
        note.exists = `INDETERMINATE:${p.cause.replace(/^INDETERMINATE:/, "")}`;
        return out(url, [], INDET, null, null);
      }
      if (IS_GONE(ex.status)) { note.exists = `INDETERMINATE:RECORD_${ex.status.toUpperCase()} (the repository, revision or commit is missing)`; return out(url, [], INDET, null, null); }
      note.exists = `UNRESOLVED:${ex.cause}`;
      return out(url, [], ex.status, null, null);
    }
    if (!ix.go) return out(url, [], ix.status, null, null);
    const cr = await h.lookup(url, "content", true, {}); note.content = cr.cause;
    if (cr.status !== "ok") return out(url, cr.chain, cr.status, null, null);
    note.checks.git_blob_sha1_matches_tree = gitBlobSha1(cr.body) === ix.p.git_blob; // logged only (an LFS file's oid is its pointer's)
    note.checks.lfs_sha256_matches_tree = ix.p.lfs_sha256 === null ? null : ix.p.lfs_sha256 === sha256(cr.body); // logged only
    const rec = await recordStep(URLS.hfCommits(loc), {}, (b) => readHfCommits(b, loc.revision, h.now()));
    if (rec.status) return out(url, cr.chain, rec.status, null, null);
    if (rec.none) return out(url, cr.chain, "ok", cr.body, null);
    return finish(url, cr, await bytesAtCommit(URLS.hfResolve(loc, loc.revision), url, cr.body, sha256(cr.body), "git_hf_commit", rec.p.date));
  }
  if (loc.reader === "wayback/1") {
    const cdxUrl = URLS.cdx(loc);
    const ix = await indexStep(cdxUrl, {}, (b) => readCdx(b, h.now()));
    // with no capture chosen, the copy's url is the listing that was read (a URL actually requested)
    if (!ix.go) return out(cdxUrl, [], ix.status, null, null);
    const cap = ix.p.capture;
    const url = URLS.waybackRaw(loc, cap.timestamp);
    const cr = await h.lookup(url, "content", true, {}); note.content = cr.cause;
    if (cr.status !== "ok") return out(url, cr.chain, cr.status, null, null);
    // the proof: the listed capture's timestamp, for the raw capture bytes just fetched and hashed. If the archive
    // served another capture (the last hop names another timestamp), the bytes are not that capture's: proof null.
    const final = cr.chain.length ? cr.chain[cr.chain.length - 1] : url;
    note.checks.cdx_digest_matches_body = cap.digest === "-" ? null : base32Sha1(cr.body) === cap.digest; // logged only (C18)
    if (!final.startsWith(`${loc.web_base}/${cap.timestamp}id_/`)) { note.proof = "PROOF_OTHER_CAPTURE"; return out(url, cr.chain, "ok", cr.body, null); }
    note.proof = "PROOF"; return out(url, cr.chain, "ok", cr.body, { kind: "archive_capture", date: cap.iso });
  }
  if (loc.reader === "test-contract/1") {
    const url = loc.content_url;
    if (loc.index_url !== "none") {
      const ix = await indexStep(loc.index_url, {}, (b) => readTestIndex(b));
      if (!ix.go) return out(url, [], ix.status, null, null);
    }
    const cr = await h.lookup(url, "content", true, {}); note.content = cr.cause;
    if (cr.status !== "ok") return out(url, cr.chain, cr.status, null, null);
    const rec = await recordStep(loc.proof_url, {}, (b) => readTestProof(b, h.proofKind));
    if (rec.status) return out(url, cr.chain, rec.status, null, null);
    if (rec.none) return out(url, cr.chain, "ok", cr.body, null);
    if (rec.p.sha256 !== sha256(cr.body)) { note.proof = "PROOF_OTHER_VERSION"; return out(url, cr.chain, "ok", cr.body, null); }
    note.proof = "PROOF"; return out(url, cr.chain, "ok", cr.body, { kind: h.proofKind, date: rec.p.date });
  }
  refuse("WRONG_TYPE", `unknown reader ${loc.reader}`);
}
