// Relay audit, milestone 1: the selection script (round 28 item 8A). DRAFT, NOT REGISTERED.
// The registered rule (TERMS v8 section 5 on #209 580d95a, with the dated note of 12 Dec 2026 at a85f973, DL-0105,
// E6 order option (a)): the candidate list is frozen and hashed, the seed is published, then E1-E8 run on the whole
// list by script and every result is published; then, in the seeded order, each candidate reached gets a rule
// reading and E6 is applied with it; the first three eligible from at least two rule-making bodies are chosen.
//
// What this file does NOT do: fetch anything. It reads each candidate's repository from a local git clone that was
// fetched beforehand (`relay-audit-select.mjs fetch-commands` prints the commands; it runs none). Every git call here
// carries `-c protocol.allow=never` and GIT_NO_LAZY_FETCH=1, so a partial clone cannot reach the network either.
// Modules run only in the locked runners: Node (#266, scripts/lib/relay-audit-run.mjs) and python3 -I -S -B (#274,
// scripts/lib/relay_audit_py.py). K, the table share and every census number are required inputs, with no default.
// $0: no model call, no key, no seed written anywhere by this file.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, posix } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sha256, canonical, parseStrictJson, seededRandom, schemaProblems, sampleInputs, tokenizeJs, PLANTER_VERSION } from "./relay-audit-core.mjs";
import { purityProblems, referenceProblems, faultCensus } from "./relay-audit-run.mjs";

export const SELECTION_VERSION = "0.1.0-draft";
export const SELECTION_SCHEMA = "omnarai-relay-audit-selection/0.1";
export const MATERIALS_SCHEMA = "omnarai-relay-audit-selection-materials/0.1";
export const LIST_SCHEMA = "omnarai-relay-audit-candidate-list/1.0";
export const MAX_LINES = 500;                       // E2, as registered (section 2 item 1)
export const CHECKS = Object.freeze(["E5", "E1", "E2", "E3", "E4", "E7", "E8", "E6"]);
export const ALLOWED_LICENCES = Object.freeze(["public-domain", "CC0-1.0", "MIT", "Apache-2.0", "BSD"]);
// The pool shuffle (stated here; #210 has no pool shuffle, only seededRandom and the assignment shuffle). The ids are
// sorted (code-unit order) first, so the order never depends on how the file lists them; then #210's seededRandom
// (sha256 -> mulberry32, Fisher-Yates) is seeded with the published seed text plus "|pool".
export const POOL_SHUFFLE_RULE = "ids sorted ascending (JavaScript code-unit order), then seededRandom(`${seed}|pool`).shuffle(ids) from scripts/lib/relay-audit-core.mjs (sha256 of the text -> mulberry32 -> Fisher-Yates from the last position down)";

const HERE = dirname(fileURLToPath(import.meta.url));
const PY_HELPER = join(HERE, "..", "relay-audit-select-py.py");
const HEX40 = /^[0-9a-f]{40}$/;
const req = (cond, msg) => { if (!cond) throw new Error(msg); };
const nonEmpty = (v) => typeof v === "string" && v.trim().length > 0;

// ------------------------------------------------------------------ inputs (V1 pins, V7 required, V8 strict JSON)
/** Parse and check a candidate list file. Returns { list, sha256 }. Refuses duplicate keys, a wrong pin, a wrong
 *  schema, a repeated id, and (V4) a TEST-ONLY list on the real path or a real list on the test path. */
export function loadList(bytes, { pin, testOnly }) {
  req(typeof testOnly === "boolean", "loadList: testOnly (true or false) is required");
  const text = Buffer.isBuffer(bytes) ? bytes.toString("utf8") : bytes;
  const h = sha256(text);
  req(/^[0-9a-f]{64}$/.test(pin || ""), "--list-sha256 is required (64 hex characters)");
  req(h === pin, `candidate list sha256 ${h} is not the pinned ${pin}`);
  const list = parseStrictJson(text);
  req(list && typeof list === "object" && !Array.isArray(list), "candidate list must be a JSON object");
  req(list.schema === LIST_SCHEMA, `candidate list schema must be ${LIST_SCHEMA}`);
  req(nonEmpty(list.problem_id), "candidate list: problem_id is required");
  if (testOnly) req(list.test_only === true, "TEST-ONLY path: the list must say test_only: true");
  else req(list.test_only === undefined, "real path: a list marked test_only is refused (V4); use --test-only for a mock list");
  req(Array.isArray(list.candidates) && list.candidates.length >= 1, "candidate list: candidates must be a non-empty list");
  const seen = new Set();
  list.candidates.forEach((c, j) => {
    const at = `candidates[${j}]`;
    req(c && typeof c === "object" && !Array.isArray(c), `${at} must be an object`);
    for (const k of ["id", "repository", "commit", "language", "licence_as_stated", "rule", "rule_making_body", "source"]) req(nonEmpty(c[k]), `${at}.${k} is required (non-empty text)`);
    req(c.module === null || nonEmpty(c.module), `${at}.module must be a path or null`);
    req(!seen.has(c.id), `${at}.id "${c.id}" is repeated`);
    seen.add(c.id);
    req(repoSlug(c.repository) !== null, `${at}.repository must name a GitHub repository (owner/name)`);
  });
  return { list, sha256: h };
}

/** owner/name from "owner/name", "github.com/owner/name" or "https://github.com/owner/name(.git)". */
export function repoSlug(repository) {
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(String(repository).trim());
  return m && m[1] !== "." && m[1] !== ".." && m[2] !== "." && m[2] !== ".." ? `${m[1]}/${m[2]}` : null;
}

const VERDICTS = ["pass", "fail"];
/** Parse and check the materials file: one row per candidate, the recorded fields E4, E7, E8 filled (the script
 *  refuses to leave them empty), and the files each row names pinned by sha256 under the materials folder. */
export function loadMaterials(bytes, { listSha256, ids, testOnly, dir }) {
  const text = Buffer.isBuffer(bytes) ? bytes.toString("utf8") : bytes;
  const m = parseStrictJson(text);
  req(m && typeof m === "object" && m.schema === MATERIALS_SCHEMA, `materials schema must be ${MATERIALS_SCHEMA}`);
  req(m.list_sha256 === listSha256, `materials list_sha256 ${m.list_sha256} is not the candidate list's ${listSha256}`);
  if (testOnly) req(m.test_only === true, "TEST-ONLY path: the materials must say test_only: true");
  else req(m.test_only === undefined, "real path: materials marked test_only are refused (V4)");
  req(Array.isArray(m.rows), "materials: rows must be a list");
  const byId = new Map();
  m.rows.forEach((r, j) => {
    const at = `materials.rows[${j}]`;
    req(r && typeof r === "object" && nonEmpty(r.id), `${at}.id is required`);
    req(ids.includes(r.id), `${at}.id "${r.id}" is not on the candidate list`);
    req(!byId.has(r.id), `${at}.id "${r.id}" is repeated`);
    for (const e of ["e4", "e7", "e8"]) {
      const v = r[e];
      req(v && typeof v === "object", `${at}.${e} is required (the script does not leave ${e.toUpperCase()} empty)`);
      req(VERDICTS.includes(v.verdict), `${at}.${e}.verdict must be pass or fail`);
      req(nonEmpty(v.reason), `${at}.${e}.reason is required (non-empty text)`);
      req(nonEmpty(v.by), `${at}.${e}.by is required (who recorded it)`);
    }
    req(nonEmpty(r.e4.citation), `${at}.e4.citation is required (the rule's stable citation)`);
    req(nonEmpty(r.entry), `${at}.entry is required (the function the runner calls)`);
    req(r.schema && typeof r.schema === "object", `${at}.schema is required (the typed input list, E7)`);
    if (r.runnable !== undefined) {
      const x = r.runnable;
      req(x && ["adapter", "extraction"].includes(x.kind), `${at}.runnable.kind must be adapter or extraction`);
      req(nonEmpty(x.path) && /^[0-9a-f]{64}$/.test(x.sha256 || ""), `${at}.runnable needs path and sha256`);
      req(["javascript", "python"].includes(x.language), `${at}.runnable.language must be javascript or python`);
      req(Array.isArray(x.made_from) && x.made_from.length && x.made_from.every(nonEmpty), `${at}.runnable.made_from must list the files at the commit it was made from`);
      req(nonEmpty(x.recipe), `${at}.runnable.recipe is required (how it was made)`);
      if (x.kind === "extraction") req(nonEmpty(x.script) && /^[0-9a-f]{64}$/.test(x.script_sha256 || ""), `${at}.runnable (extraction) needs script and script_sha256`);
      x.text = pinnedFile(dir, x.path, x.sha256, `${at}.runnable`);
    }
    if (r.reading !== undefined) {
      const x = r.reading;
      req(x && nonEmpty(x.path) && /^[0-9a-f]{64}$/.test(x.sha256 || "") && nonEmpty(x.function) && nonEmpty(x.by), `${at}.reading needs path, sha256, function and by`);
      x.text = pinnedFile(dir, x.path, x.sha256, `${at}.reading`);
    }
    byId.set(r.id, r);
  });
  for (const id of ids) req(byId.has(id), `materials: no row for candidate "${id}" (every candidate needs E4, E7 and E8 recorded)`);
  return { byId, sha256: sha256(text) };
}

function pinnedFile(dir, rel, pin, at) {
  req(nonEmpty(dir), `${at}: --materials-dir is required when a row names a file`);
  req(!rel.split(/[\\/]/).includes("..") && !rel.startsWith("/"), `${at}.path must stay inside the materials folder`);
  const text = readFileSync(join(dir, rel), "utf8");
  req(sha256(text) === pin, `${at}: ${rel} sha256 ${sha256(text)} is not the pinned ${pin}`);
  return text;
}

// ------------------------------------------------------------------ git, read-only and offline
export const GIT_OFFLINE_ARGS = Object.freeze(["-c", "protocol.allow=never", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false"]);
const GIT_ENV = () => ({ PATH: process.env.PATH, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", HOME: tmpdir() });
function git(dir, args) {
  const r = spawnSync("git", [...GIT_OFFLINE_ARGS, "-C", dir, ...args], { env: GIT_ENV(), maxBuffer: 256 * 1024 * 1024 });
  return { ok: r.status === 0, out: r.stdout ?? Buffer.alloc(0), err: String(r.stderr ?? "") };
}
const blob = (dir, commit, path) => { const r = git(dir, ["cat-file", "blob", `${commit}:${path}`]); return r.ok ? r.out : null; };
const exists = (dir, commit, path) => git(dir, ["cat-file", "-e", `${commit}:${path}`]).ok;
/** wc -l: the number of newline bytes. */
export const wcL = (buf) => { let n = 0; for (const b of buf) if (b === 10) n++; return n; };

// ------------------------------------------------------------------ E1: the licence file at the commit
const LICENCE_FILE = /^(licen[cs]e|copying|unlicen[cs]e)([._-][A-Za-z0-9._-]*)?$/i;
const ALLOWED_MARKERS = [
  ["MIT", /permission is hereby granted, free of charge, to any person obtaining a copy/i],
  ["Apache-2.0", /apache license,?\s+version 2\.0/i],
  ["BSD", /redistribution and use in source and binary forms, with or without\s+modification, are permitted/i],
  ["CC0-1.0", /\bCC0 1\.0\b|creativecommons\.org\/publicdomain\/zero\/1\.0/i],
  ["public-domain", /\b(is|are|in|into|to) the public domain\b|\bpublic domain dedication\b/i],
];
const REFUSED_MARKERS = [
  ["GPL family", /gnu (affero |lesser |library )?general public licen[cs]e/i],
  ["MPL", /mozilla public licen[cs]e/i],
  ["EPL", /eclipse public licen[cs]e/i],
  ["CC BY-NC/ND/SA", /creative commons attribution[- ](noncommercial|no ?derivatives|share ?alike)|\bCC[- ]BY[- ](NC|ND|SA)\b/i],
  ["SSPL/BSL", /server side public licen[cs]e|business source licen[cs]e/i],
  ["OGL", /open government licen[cs]e/i],
  ["CDDL", /common development and distribution licen[cs]e/i],
];
/** Classify the text of one licence file: the allowed classes it names and any refused licence it names. */
export function classifyLicence(text) {
  return { allowed: ALLOWED_MARKERS.filter(([, re]) => re.test(text)).map(([k]) => k), refused: REFUSED_MARKERS.filter(([, re]) => re.test(text)).map(([k]) => k) };
}
function checkE1(dir, commit) {
  const ls = git(dir, ["ls-tree", "--name-only", commit]);
  if (!ls.ok) return { verdict: "fail", reason: "could not list the repository root at the commit", evidence: {} };
  const files = String(ls.out).split("\n").filter((f) => LICENCE_FILE.test(f)).sort();
  if (!files.length) return { verdict: "fail", reason: "no licence file at the repository root at the commit", evidence: { files: [] } };
  const per = files.map((f) => { const b = blob(dir, commit, f); return b ? { file: f, sha256: sha256(b.toString("utf8")), ...classifyLicence(b.toString("utf8")) } : { file: f, unreadable: true, allowed: [], refused: [] }; });
  const refused = [...new Set(per.flatMap((p) => p.refused))], allowed = [...new Set(per.flatMap((p) => p.allowed))];
  if (refused.length) return { verdict: "fail", reason: `licence outside the allowed list: ${refused.join(", ")}`, evidence: { files: per } };
  if (!allowed.length) return { verdict: "fail", reason: "licence file not recognised as public domain, CC0, MIT, Apache-2.0 or BSD", evidence: { files: per } };
  return { verdict: "pass", reason: `licence file names ${allowed.join(" + ")}`, evidence: { files: per } };
}

// ------------------------------------------------------------------ E2: wc -l of the module and its local closure
function jsSpecifiers(src) {
  const t = tokenizeJs(src), out = [];
  const strOf = (k) => (k.value[0] === '"' ? JSON.parse(k.value) : k.value.slice(1, -1).replace(/\\(.)/g, "$1"));
  t.forEach((k, j) => {
    if (k.type !== "str") return;
    const p = t[j - 1], pp = t[j - 2];
    if ((p?.type === "id" && (p.value === "from" || p.value === "import")) || (p?.value === "(" && pp?.type === "id" && (pp.value === "require" || pp.value === "import"))) out.push({ spec: strOf(k), line: k.line });
  });
  return out;
}
function resolveJs(dir, commit, from, spec) {
  const base = posix.normalize(posix.join(posix.dirname(from), spec));
  for (const p of [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}/index.js`, `${base}/index.mjs`]) if (!p.startsWith("..") && exists(dir, commit, p) && git(dir, ["cat-file", "-t", `${commit}:${p}`]).out.toString().trim() === "blob") return p;
  return null;
}
function pyImports(src) {
  const r = spawnSync("python3", ["-I", "-S", "-B", PY_HELPER, "imports"], { input: JSON.stringify({ source: src }), encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: { PATH: process.env.PATH } });
  if (r.status !== 0) throw new Error(`python helper (imports) exited ${r.status}: ${String(r.stderr).slice(0, 300)}`);
  const a = JSON.parse(r.stdout);
  if (!Array.isArray(a)) throw new Error(a.error || "python helper: bad answer");
  return a;
}
function resolvePy(dir, commit, from, imp) {
  const isFile = (p) => !p.startsWith("..") && exists(dir, commit, p) && git(dir, ["cat-file", "-t", `${commit}:${p}`]).out.toString().trim() === "blob";
  const modFiles = (base) => [`${base}.py`, `${base}/__init__.py`].filter(isFile);
  const found = new Set();
  const walk = (root, dotted, names) => {
    const parts = dotted ? dotted.split(".") : [];
    let cur = root;
    for (let i = 0; i < parts.length; i++) {
      cur = cur ? `${cur}/${parts[i]}` : parts[i];
      const f = modFiles(cur);
      if (!f.length) return i > 0;          // the top part must be local; a missing deeper part is reported by the caller
      f.forEach((x) => found.add(x));
    }
    for (const n of names) modFiles(cur ? `${cur}/${n}` : n).forEach((x) => found.add(x));
    return true;
  };
  if (imp.level > 0) {
    let base = posix.dirname(from);
    for (let i = 1; i < imp.level; i++) base = posix.dirname(base);
    if (base === ".") base = "";
    const before = found.size;
    if (!imp.module) imp.names.forEach((n) => modFiles(base ? `${base}/${n}` : n).forEach((x) => found.add(x)));
    else walk(base, imp.module, imp.names);
    return { local: true, files: [...found], missing: found.size === before };
  }
  const top = imp.module.split(".")[0];
  for (const root of ["", posix.dirname(from) === "." ? "" : posix.dirname(from)]) {
    if (modFiles(root ? `${root}/${top}` : top).length) { walk(root, imp.module, imp.names); return { local: true, files: [...found], missing: !found.size }; }
  }
  return { local: false, files: [], missing: false };
}
/** The module's local dependency closure at the commit, and its wc -l. External imports are listed, not counted
 *  (E3's purity check refuses them). */
export function closureOf(dir, commit, module, language) {
  const files = new Map(), external = new Set(), missing = [], queue = [module];
  while (queue.length) {
    const f = queue.shift();
    if (files.has(f)) continue;
    const b = blob(dir, commit, f);
    if (!b) { missing.push(f); continue; }
    const text = b.toString("utf8");
    files.set(f, { lines: wcL(b), sha256: sha256(text) });
    if (language === "javascript") {
      let specs;
      try { specs = jsSpecifiers(text); } catch (err) { throw new Error(`${f}: could not read its imports (${err.message})`); }
      for (const { spec } of specs) {
        if (!/^\.{1,2}\//.test(spec)) { external.add(spec); continue; }
        const p = resolveJs(dir, commit, f, spec);
        if (p) queue.push(p); else missing.push(`${f} -> ${spec}`);
      }
    } else if (language === "python") {
      for (const imp of pyImports(text)) {
        const r = resolvePy(dir, commit, f, imp);
        if (!r.local) { external.add(imp.module); continue; }
        if (r.missing) missing.push(`${f} -> ${"." .repeat(imp.level)}${imp.module}`);
        r.files.forEach((p) => queue.push(p));
      }
    }
  }
  const list = [...files.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([path, v]) => ({ path, ...v }));
  return { files: list, lines: list.reduce((s, x) => s + x.lines, 0), external: [...external].sort(), missing };
}
function checkE2(dir, c, row, language) {
  const x = row.runnable;
  if (x?.kind === "extraction") {
    const lines = wcL(Buffer.from(x.text, "utf8"));
    const src = x.made_from.map((p) => { const b = blob(dir, c.commit, p); return b ? { path: p, lines: wcL(b), sha256: sha256(b.toString("utf8")) } : { path: p, missing: true }; });
    if (src.some((s) => s.missing)) return { verdict: "fail", reason: `extraction source missing at the commit: ${src.filter((s) => s.missing).map((s) => s.path).join(", ")}`, evidence: { extracted: { path: x.path, sha256: x.sha256, lines }, source: src } };
    return { verdict: lines <= MAX_LINES ? "pass" : "fail", reason: `extracted module (every called function inlined): ${lines} lines by wc -l, limit ${MAX_LINES}`, evidence: { extracted: { path: x.path, sha256: x.sha256, lines, script: x.script, script_sha256: x.script_sha256 }, source: src } };
  }
  if (c.module === null) return { verdict: "fail", reason: "the list names no module and no extraction is supplied", evidence: {} };
  if (!language) return { verdict: "fail", reason: `no import reader for language "${c.language}"; closure not counted`, evidence: {} };
  let cl;
  try { cl = closureOf(dir, c.commit, c.module, language); } catch (err) { return { verdict: "fail", reason: err.message, evidence: {} }; }
  if (cl.missing.length) return { verdict: "fail", reason: `module or a local dependency is missing at the commit: ${cl.missing.join(", ")}`, evidence: cl };
  const ev = { ...cl, ...(x ? { runnable: { kind: x.kind, path: x.path, sha256: x.sha256, lines: wcL(Buffer.from(x.text, "utf8")), made_from: x.made_from } } : {}) };
  if (x) {
    const want = [...x.made_from].sort().join("\n"), have = cl.files.map((f) => f.path).join("\n");
    if (want !== have) return { verdict: "fail", reason: "the adapter's made_from list is not the module's local closure at the commit", evidence: ev };
  }
  return { verdict: cl.lines <= MAX_LINES ? "pass" : "fail", reason: `module and local closure: ${cl.lines} lines by wc -l over ${cl.files.length} file(s), limit ${MAX_LINES}`, evidence: ev };
}

// ------------------------------------------------------------------ E3 and E6: the locked runners and the census
const LANG = { JavaScript: "javascript", Python: "python" };
function runnableOf(dir, c, row) {
  if (row.runnable) return { language: row.runnable.language, source: row.runnable.text, from: `${row.runnable.kind} ${row.runnable.path}` };
  const language = LANG[c.language];
  if (!language) return { error: `no registered runtime for language "${c.language}" (D9 A: Node or Python, standard library only)` };
  if (c.module === null) return { error: "the list names no module and no runnable is supplied" };
  const b = blob(dir, c.commit, c.module);
  if (!b) return { error: "module missing at the commit" };
  return { language, source: b.toString("utf8"), from: `module ${c.module} at the commit` };
}

async function importReading(text, fn) {
  const bad = purityProblems(text);
  if (bad.length) throw new Error(`rule reading refused: ${bad[0]}`);
  const d = realpathSync(mkdtempSync(join(tmpdir(), "relay-audit-reading-")));
  try {
    writeFileSync(join(d, "reading.mjs"), text);
    const m = await import(`${pathToFileURL(join(d, "reading.mjs")).href}?h=${sha256(text)}`);
    if (typeof m[fn] !== "function") throw new Error(`rule reading has no export "${fn}"`);
    return m[fn];
  } finally { rmSync(d, { recursive: true, force: true }); }
}

/** E3 and the census, through the locked runner of the module's language. reading: null, or { text, function }. */
export async function runAndCensus({ id, language, source, entry, schema, census, reading }) {
  const { seed, sample, maxExposureRate, timeoutMs, share } = census;
  if (language === "javascript") {
    const purity = purityProblems(source);
    if (purity.length) return { e3: { verdict: "fail", reason: `refused by the runner's purity check: ${purity[0]}`, evidence: { purity } } };
    if (schemaProblems(schema).length) return { e3: { verdict: "fail", reason: `input schema: ${schemaProblems(schema)[0]}`, evidence: {} } };
    const inputs = sampleInputs(schema, seededRandom(`${seed}|inputs|${id}`), sample);
    let rp;
    try { rp = referenceProblems({ source, entry, inputs, timeoutMs }); } catch (err) { return { e3: { verdict: "fail", reason: `the locked Node runner could not run it: ${err.message}`, evidence: {} } }; }
    if (rp.length) return { e3: { verdict: "fail", reason: `reference not exact, total and repeatable on the sample: ${rp[0]}`, evidence: { reference_problems: rp.slice(0, 5), count: rp.length } } };
    const e3 = { verdict: "pass", reason: `runs in the locked Node runner; exact, total and the same on two runs over ${sample} sampled inputs`, evidence: { runtime: `node ${process.version} --permission`, sample } };
    const oracle = reading ? await importReading(reading.text, reading.function) : undefined;
    const c = faultCensus({ module_id: id, source, entry, schema, seed, sampleSize: sample, maxExposureRate, timeoutMs, oracle, tableShares: [share] });
    return { e3, census: c };
  }
  const job = { module_id: id, source, entry, schema, seed, sample, max_exposure_rate: maxExposureRate, timeout_s: timeoutMs / 1000, table_shares: [share], reading: reading ? { source: reading.text, function: reading.function } : null };
  const r = spawnSync("python3", ["-I", "-S", "-B", PY_HELPER, "census"], { input: JSON.stringify(job), encoding: "utf8", maxBuffer: 256 * 1024 * 1024, env: { PATH: process.env.PATH } });
  if (r.status !== 0) return { e3: { verdict: "fail", reason: `the Python helper exited ${r.status}: ${String(r.stderr).slice(-300)}`, evidence: {} } };
  const a = parseStrictJson(r.stdout);
  if (a.error) return reading && a.error.startsWith("rule reading") ? { e3: { verdict: "pass", reason: "see the census without a reading", evidence: {} }, readingError: a.error } : { e3: { verdict: "fail", reason: a.error, evidence: {} } };
  if (a.purity.length) return { e3: { verdict: "fail", reason: `refused by the runner's purity check: ${a.purity[0]}`, evidence: { purity: a.purity } } };
  if (a.schema_problems) return { e3: { verdict: "fail", reason: `input schema: ${a.schema_problems[0]}`, evidence: {} } };
  if (a.reference_problems.length) return { e3: { verdict: "fail", reason: `reference not exact, total and repeatable on the sample: ${a.reference_problems[0]}`, evidence: { reference_problems: a.reference_problems, count: a.reference_problem_count } } };
  return { e3: { verdict: "pass", reason: `runs in the locked Python runner (python3 -I -S -B, audit hook); exact, total and the same on two runs over ${sample} sampled inputs`, evidence: { runtime: "python3 -I -S -B", sample } }, census: a.census };
}

function e6Of(census, share, K, withReading) {
  const key = String(share), got = census.max_K_by_table_share[key];
  const usable = withReading ? census.totals.usable_rule_agreeing : census.totals.usable;
  return {
    verdict: got >= K ? "pass" : "fail",
    reason: `${withReading ? "with the rule reading (rule-agreeing witness)" : "without a rule reading (an upper bound)"}: largest K at table share ${key} is ${got}; K is ${K}`,
    evidence: { largest_K: got, K, table_share: share, usable_sites: usable, usable_lines: census.totals.usable_lines, sites: census.totals.sites, ...(withReading ? { oracle_agreeing_inputs: census.oracle_agreeing_inputs } : {}), census_sha256: sha256(canonical(census)) },
  };
}

// ------------------------------------------------------------------ the seeded order
/** The seeded order of the whole list (POOL_SHUFFLE_RULE). */
export function seededOrder(ids, seed) {
  req(typeof seed === "string" && seed.length > 0, "seededOrder: a non-empty seed is required");
  const sorted = [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  req(new Set(sorted).size === sorted.length, "seededOrder: ids must be distinct");
  return seededRandom(`${seed}|pool`).shuffle(sorted);
}

// ------------------------------------------------------------------ the whole selection
const NUM = (v, ok) => typeof v === "number" && Number.isFinite(v) && ok(v);
/** Run the selection. Every argument is required (V7). Returns the result object, its canonical text and sha256. */
export async function select({ listBytes, listSha256, seed, materialsBytes, materialsDir, reposDir, K, tableShare, censusSeed, sample, maxExposureRate, timeoutMs, testOnly, progress = () => {} }) {
  req(typeof testOnly === "boolean", "testOnly is required");
  const { list, sha256: lsha } = loadList(listBytes, { pin: listSha256, testOnly });
  req(nonEmpty(seed), "--seed is required (the published pool seed)");
  if (!testOnly) req(/^[0-9a-f]{64}$/.test(seed), "real path: --seed must be the published drand randomness (64 lowercase hex characters)");
  req(NUM(K, (v) => Number.isInteger(v) && v >= 1), "--K is required (a whole number of at least 1; the curator's value)");
  req(NUM(tableShare, (v) => v > 0 && v <= 1), "--table-share is required (more than 0, at most 1; the curator's value)");
  req(nonEmpty(censusSeed), "--census-seed is required (the text seed of the census sample)");
  req(NUM(sample, (v) => Number.isInteger(v) && v >= 1), "--sample is required (a whole number of at least 1)");
  req(NUM(maxExposureRate, (v) => v > 0 && v <= 1), "--max-exposure-rate is required (more than 0, at most 1)");
  req(NUM(timeoutMs, (v) => Number.isInteger(v) && v >= 1), "--timeout-ms is required (a whole number of at least 1)");
  req(nonEmpty(reposDir), "--repos is required (a folder of local clones, <owner>/<name>)");
  const ids = list.candidates.map((c) => c.id);
  const { byId, sha256: msha } = loadMaterials(materialsBytes, { listSha256: lsha, ids, testOnly, dir: materialsDir });
  const census = { seed: censusSeed, sample, maxExposureRate, timeoutMs, share: tableShare };

  // Phase 1 (E6 order option (a)): E1-E5, E7, E8 and the E6 census without readings, on the whole list. Every row is
  // published. Phase 2 adds an "E6R" row (E6 with the rule reading) for each candidate the walk reaches, and only those.
  const rows = [], perCandidate = {};
  for (const c of [...list.candidates].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    progress(`checking ${c.id}`);
    const row = byId.get(c.id), dir = join(reposDir, ...repoSlug(c.repository).split("/")), r = {};
    const add = (check, x) => { r[check] = x; rows.push({ candidate: c.id, check, verdict: x.verdict, reason: x.reason, evidence: x.evidence ?? {} }); };
    const notRun = (why) => ({ verdict: "fail", reason: `not run: ${why}`, evidence: {} });
    // E5: the commit exists in the local clone.
    let e5;
    if (!HEX40.test(c.commit)) e5 = { verdict: "fail", reason: "commit is not a full 40-character hash", evidence: {} };
    else if (!git(dir, ["rev-parse", "--git-dir"]).ok) e5 = { verdict: "fail", reason: `no local clone at <repos>/${repoSlug(c.repository)}`, evidence: {} };
    else if (!git(dir, ["cat-file", "-e", `${c.commit}^{commit}`]).ok) e5 = { verdict: "fail", reason: "the commit does not exist in the repository's clone", evidence: { origin: String(git(dir, ["config", "--get", "remote.origin.url"]).out).trim() || null } };
    else e5 = { verdict: "pass", reason: "the commit exists", evidence: { commit: c.commit, tree: String(git(dir, ["rev-parse", `${c.commit}^{tree}`]).out).trim(), origin: String(git(dir, ["config", "--get", "remote.origin.url"]).out).trim() || null } };
    add("E5", e5);
    const language = row.runnable?.language ?? LANG[c.language];
    add("E1", e5.verdict === "pass" ? checkE1(dir, c.commit) : notRun("the commit is missing (E5)"));
    add("E2", e5.verdict === "pass" ? checkE2(dir, c, row, language) : notRun("the commit is missing (E5)"));
    let ran = null;
    if (e5.verdict !== "pass") add("E3", notRun("the commit is missing (E5)"));
    else {
      const rn = runnableOf(dir, c, row);
      if (rn.error) add("E3", { verdict: "fail", reason: rn.error, evidence: {} });
      else { ran = await runAndCensus({ id: c.id, language: rn.language, source: rn.source, entry: row.entry, schema: row.schema, census, reading: null }); add("E3", { ...ran.e3, evidence: { ...ran.e3.evidence, runs: rn.from, sha256: sha256(rn.source) } }); }
    }
    add("E4", { verdict: row.e4.verdict, reason: row.e4.reason, evidence: { citation: row.e4.citation, recorded_by: row.e4.by } });
    const sp = schemaProblems(row.schema);
    add("E7", sp.length && row.e7.verdict === "pass" ? { verdict: "fail", reason: `recorded pass, but the supplied schema is not a closed, typed list: ${sp[0]}`, evidence: { recorded_by: row.e7.by } } : { verdict: row.e7.verdict, reason: row.e7.reason, evidence: { recorded_by: row.e7.by, schema_sha256: sha256(canonical(row.schema)) } });
    add("E8", { verdict: row.e8.verdict, reason: row.e8.reason, evidence: { recorded_by: row.e8.by } });
    add("E6", ran?.census ? e6Of(ran.census, tableShare, K, false) : notRun("the module did not run (E3)"));
    perCandidate[c.id] = { phase1: CHECKS.every((k) => r[k].verdict === "pass"), failed: CHECKS.filter((k) => r[k].verdict !== "pass"), body: c.rule_making_body.trim(), c, row, dir };
  }

  // Phase 2: the seeded order; rule readings for the candidates reached; three from at least two bodies.
  const order = seededOrder(ids, seed), walk = [], chosen = [];
  let status = "fewer_than_three", needs = null;
  for (const [j, id] of order.entries()) {
    const p = perCandidate[id], at = j + 1;
    if (!p.phase1) { walk.push({ position: at, id, outcome: "skip", reason: `not eligible: fails ${p.failed.join(", ")}` }); continue; }
    if (chosen.length === 2 && chosen.every((x) => perCandidate[x].body === p.body)) { walk.push({ position: at, id, outcome: "skip", reason: `two-body rule: the three would all be from "${p.body}"` }); continue; }
    if (!p.row.reading) { walk.push({ position: at, id, outcome: "stop", reason: "reached: a rule reading is needed before E6 can be applied with it" }); status = "needs_reading"; needs = id; break; }
    // E6 with the rule reading, for this candidate only now that it is reached (option (a)).
    progress(`census with the rule reading for ${id}`);
    const rn = runnableOf(p.dir, p.c, p.row);
    let x;
    try {
      const w = await runAndCensus({ id, language: rn.language, source: rn.source, entry: p.row.entry, schema: p.row.schema, census, reading: { text: p.row.reading.text, function: p.row.reading.function } });
      x = w.readingError ? { verdict: "fail", reason: w.readingError, evidence: {} } : w.census ? e6Of(w.census, tableShare, K, true) : { verdict: "fail", reason: w.e3.reason, evidence: {} };
    } catch (err) { x = { verdict: "fail", reason: String(err.message), evidence: {} }; }
    x.evidence = { ...x.evidence, reading: { path: p.row.reading.path, sha256: p.row.reading.sha256, function: p.row.reading.function, by: p.row.reading.by } };
    rows.push({ candidate: id, check: "E6R", verdict: x.verdict, reason: x.reason, evidence: x.evidence });
    if (x.verdict !== "pass") { walk.push({ position: at, id, outcome: "skip", reason: "E6 with the rule reading: rule-agreeing count below K" }); continue; }
    chosen.push(id); walk.push({ position: at, id, outcome: "chosen", reason: `eligible; choice ${chosen.length}` });
    if (chosen.length === 3) { status = "selected"; break; }
  }
  const scripts = Object.fromEntries(["relay-audit-select.mjs", "relay-audit-run.mjs", "relay-audit-core.mjs", "relay_audit_py.py"].map((f) => [f, sha256(readFileSync(join(HERE, f), "utf8"))]));
  scripts["relay-audit-select-py.py"] = sha256(readFileSync(PY_HELPER, "utf8"));
  const result = {
    schema: SELECTION_SCHEMA, ...(testOnly ? { test_only: true, label: "TEST-ONLY: a mock list, not the selection" } : {}),
    selection_version: SELECTION_VERSION, planter_version: PLANTER_VERSION,
    rule: "TERMS v8 section 5 (#209 580d95a) with the dated note of 12 Dec 2026 (DL-0105, a85f973), E6 order option (a)",
    inputs: { problem_id: list.problem_id, list_sha256: lsha, candidates: ids.length, seed, pool_shuffle: POOL_SHUFFLE_RULE, materials_sha256: msha, K, table_share: tableShare, census: { seed: censusSeed, sample, max_exposure_rate: maxExposureRate, timeout_ms: timeoutMs }, max_lines: MAX_LINES, allowed_licences: ALLOWED_LICENCES, scripts_sha256: scripts },
    checks: rows,
    seeded_order: order, walk, chosen,
    chosen_bodies: chosen.map((x) => perCandidate[x].body),
    status, ...(needs ? { next_reading_needed_for: needs } : {}),
    ...(status === "fewer_than_three" ? { note: "fewer than three eligible modules meet the two-body condition: TERMS section 5 step 5, the curator records (A) or (B) within 72 hours" } : {}),
  };
  const text = canonical(result);
  return { result, text, sha256: sha256(text) };
}

/** Print-only: the git commands that fetch each candidate's commit into <repos>/<owner>/<name>. Runs nothing. */
export function fetchCommands(list, reposDir) {
  return list.candidates.map((c) => { const s = repoSlug(c.repository), d = `${reposDir}/${s}`; return `git init -q '${d}' && git -C '${d}' remote add origin 'https://github.com/${s}' && git -C '${d}' fetch -q --depth 1 origin ${c.commit}`; });
}
