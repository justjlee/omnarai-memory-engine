// Relay audit of public rule systems (on-deck candidate OMN-SG-1796555839128-f6e610fe; DL-0072). DRAFT, NOT REGISTERED.
// Pure core: no file, network, clock or random use. Everything here is deterministic given its arguments.
//
// What it does (terms: research/open-work/drafts/relay-audit-rule-systems-TERMS.md, section 2):
//   1. finds places in a JavaScript rule module where ONE small fault can be planted (findFaultSites, applyFault);
//   2. picks K of them by a seed, keeping only faults some input exposes (planFaults), and builds the sealed key;
//   3. checks model-written candidates strictly (parseCandidates, validateInput): data only, never code;
//   4. scores an arm run from re-executed outputs alone (scoreArmRun): a candidate counts only when the delivered
//      file's output differs from the pinned reference's AND the stated output equals the reference's.
// Running module versions is NOT here (scripts/lib/relay-audit-run.mjs does it in a locked-down child process).
//
// Verifier contract (PROCESS.md, Milestone Velocity rule 5) covered here: V2 (scores are recomputed from outputs, no
// supplied count is trusted), V4 (TEST-ONLY material refused on the real path), V7 (no default for the cap or K),
// V8 (malformed, duplicate-key and schema-breaking input is refused and reported, never ignored).
import { createHash } from "node:crypto";

export const RELAY_AUDIT_VERSION = "0.1.0-draft";
// The planter's own version, written into every key: 0.2 adds the fault kinds and the table-value cap of round 25
// (instrument check #260, risk 1). A key made by another planter version is a different instrument.
export const PLANTER_VERSION = "0.2.0-draft";
export const sha256 = (text) => createHash("sha256").update(text, "utf8").digest("hex");

// ---------------------------------------------------------------- strict JSON (V8: duplicate keys are an error)
/** Parse JSON, refusing duplicate object keys, non-finite numbers and anything after the value. */
export function parseStrictJson(text) {
  if (typeof text !== "string") throw new Error("strict-json: input must be text");
  let i = 0;
  const fail = (m) => { throw new Error(`strict-json: ${m} at offset ${i}`); };
  const ws = () => { while (i < text.length && " \t\n\r".includes(text[i])) i++; };
  const value = () => {
    ws();
    const c = text[i];
    if (c === "{") {
      i++; const o = {}; const seen = new Set(); ws();
      if (text[i] === "}") { i++; return o; }
      for (;;) {
        ws(); if (text[i] !== '"') fail("object key must be a string");
        const k = string();
        if (seen.has(k)) fail(`duplicate key "${k}"`);
        if (k === "__proto__") fail("key __proto__ is not allowed");
        seen.add(k); ws(); if (text[i] !== ":") fail("expected ':'"); i++;
        o[k] = value(); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "}") { i++; return o; }
        fail("expected ',' or '}'");
      }
    }
    if (c === "[") {
      i++; const a = []; ws();
      if (text[i] === "]") { i++; return a; }
      for (;;) {
        a.push(value()); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "]") { i++; return a; }
        fail("expected ',' or ']'");
      }
    }
    if (c === '"') return string();
    if (text.startsWith("true", i)) { i += 4; return true; }
    if (text.startsWith("false", i)) { i += 5; return false; }
    if (text.startsWith("null", i)) { i += 4; return null; }
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i, i + 64));
    if (!m) fail("unexpected character");
    i += m[0].length;
    const n = Number(m[0]);
    if (!Number.isFinite(n)) fail("number out of range");
    return n;
  };
  const string = () => {
    const start = i; i++;
    while (i < text.length && text[i] !== '"') { if (text[i] === "\\") i++; if (text.charCodeAt(i) < 0x20) fail("control character in string"); i++; }
    if (i >= text.length) fail("unterminated string");
    i++;
    try { return JSON.parse(text.slice(start, i)); } catch { i = start; return fail("bad string"); }
  };
  const v = value(); ws();
  if (i !== text.length) fail("unexpected text after the value");
  return v;
}

/** Canonical text of a JSON value: sorted keys, no spaces. Used for hashing and for exact comparison of outputs. */
export function canonical(v) {
  if (v === null || typeof v === "boolean" || typeof v === "string") return JSON.stringify(v);
  if (typeof v === "number") { if (!Number.isFinite(v)) throw new Error("canonical: non-finite number"); return JSON.stringify(v); }
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  throw new Error(`canonical: unsupported value of type ${typeof v}`);
}

/** Outputs must be exact: integers, booleans, strings, null, arrays and objects of those. A non-integer number is
 *  refused, so no comparison ever depends on floating-point rounding (money is integer cents, set by the adapter). */
export function exactOutputProblems(v, at = "output") {
  if (v === null || typeof v === "boolean" || typeof v === "string") return [];
  if (typeof v === "number") return Number.isSafeInteger(v) ? [] : [`${at}: ${v} is not a safe integer`];
  if (Array.isArray(v)) return v.flatMap((x, j) => exactOutputProblems(x, `${at}[${j}]`));
  if (v && typeof v === "object") return Object.keys(v).flatMap((k) => exactOutputProblems(v[k], `${at}.${k}`));
  return [`${at}: unsupported type ${typeof v}`];
}

// ---------------------------------------------------------------- seeded random (no Math.random anywhere)
/** Deterministic generator from a text seed (sha256 → mulberry32). Same seed, same sequence, on every machine. */
export function seededRandom(seed) {
  if (typeof seed !== "string" || !seed) throw new Error("seededRandom: a non-empty text seed is required");
  let a = parseInt(sha256(seed).slice(0, 8), 16) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), shuffle: (list) => { const a2 = [...list]; for (let j = a2.length - 1; j > 0; j--) { const k = Math.floor(next() * (j + 1)); [a2[j], a2[k]] = [a2[k], a2[j]]; } return a2; } };
}

// ---------------------------------------------------------------- input schema (E7: a closed, typed list)
const FIELD_TYPES = Object.freeze(["integer", "boolean", "enum"]);
const NAME_RE = /^[a-z][a-z0-9_]{0,39}$/;

/** A schema is { fields: [{ name, type: integer|boolean|enum, min, max, values }] }. Returns a list of problems. */
export function schemaProblems(schema) {
  const e = [];
  if (!schema || typeof schema !== "object" || !Array.isArray(schema.fields) || !schema.fields.length) return ["schema.fields must be a non-empty list"];
  const seen = new Set();
  schema.fields.forEach((f, j) => {
    const at = `schema.fields[${j}]`;
    if (!f || typeof f !== "object") { e.push(`${at} must be an object`); return; }
    if (!NAME_RE.test(f.name || "")) e.push(`${at}.name must match ${NAME_RE}`);
    if (seen.has(f.name)) e.push(`${at}.name "${f.name}" is repeated`);
    seen.add(f.name);
    if (!FIELD_TYPES.includes(f.type)) { e.push(`${at}.type must be one of ${FIELD_TYPES.join(", ")}`); return; }
    if (f.type === "integer" && !(Number.isSafeInteger(f.min) && Number.isSafeInteger(f.max) && f.min <= f.max)) e.push(`${at}: integer needs safe-integer min ≤ max`);
    if (f.type === "enum" && !(Array.isArray(f.values) && f.values.length && f.values.every((x) => typeof x === "string") && new Set(f.values).size === f.values.length)) e.push(`${at}: enum needs a non-empty list of distinct strings`);
  });
  return e;
}

/** Problems with one input against the schema: exactly the schema's keys, each of its type and range. */
export function inputProblems(schema, input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return ["input must be an object"];
  const e = [];
  const names = new Set(schema.fields.map((f) => f.name));
  for (const k of Object.keys(input)) if (!names.has(k)) e.push(`unknown field "${k}"`);
  for (const f of schema.fields) {
    if (!Object.hasOwn(input, f.name)) { e.push(`missing field "${f.name}"`); continue; }
    const v = input[f.name];
    if (f.type === "integer" && !(Number.isSafeInteger(v) && v >= f.min && v <= f.max)) e.push(`"${f.name}" must be an integer from ${f.min} to ${f.max}`);
    if (f.type === "boolean" && typeof v !== "boolean") e.push(`"${f.name}" must be true or false`);
    if (f.type === "enum" && !f.values.includes(v)) e.push(`"${f.name}" must be one of ${f.values.join(", ")}`);
  }
  return e;
}

/** n inputs drawn by the seeded generator, leaning on range ends and on the `hints` listed for a field (the numbers
 *  that appear in the rule text, plus and minus one), because rule errors live at boundaries. */
export function sampleInputs(schema, rng, n) {
  const pick = (f) => {
    if (f.type === "boolean") return rng.next() < 0.5;
    if (f.type === "enum") return f.values[rng.int(0, f.values.length - 1)];
    const edges = [f.min, f.max, ...(f.hints || []).flatMap((h) => [h - 1, h, h + 1])].filter((x) => Number.isSafeInteger(x) && x >= f.min && x <= f.max);
    return rng.next() < 0.5 && edges.length ? edges[rng.int(0, edges.length - 1)] : rng.int(f.min, f.max);
  };
  return Array.from({ length: n }, () => Object.fromEntries(schema.fields.map((f) => [f.name, pick(f)])));
}

// ---------------------------------------------------------------- JavaScript tokens (enough to plant faults safely)
const PUNCT = [">>>=", "...", "===", "!==", "**=", "<<=", ">>=", ">>>", "&&=", "||=", "??=", "=>", "==", "!=", "<=", ">=", "&&", "||", "??", "?.", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<", ">>", "**", "{", "}", "(", ")", "[", "]", ";", ",", "<", ">", "+", "-", "*", "/", "%", "&", "|", "^", "!", "~", "?", ":", "=", ".", "@", "#"];
const REGEX_MAY_FOLLOW = new Set(["(", ",", "=", ":", "[", "!", "&", "|", "?", "{", "}", ";", "=>", "&&", "||", "??", "return", "typeof", "case", "==", "===", "!=", "!==", "+", "-", "*", "%", "<", ">", "<=", ">="]);

/** Tokens of a JavaScript source: { type: id|num|str|tpl|re|punct, value, start, end, line }. Comments and
 *  whitespace are skipped. Template literals with ${…} are kept as one token (no fault is planted inside them). */
export function tokenizeJs(src) {
  const out = [];
  let i = 0, line = 1;
  const push = (type, start, end) => { out.push({ type, value: src.slice(start, end), start, end, line }); };
  const prevSig = () => out.length ? out[out.length - 1] : null;
  while (i < src.length) {
    const c = src[i];
    if (c === "\n") { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (src.startsWith("//", i)) { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (src.startsWith("/*", i)) { const e = src.indexOf("*/", i + 2); const end = e < 0 ? src.length : e + 2; line += src.slice(i, end).split("\n").length - 1; i = end; continue; }
    if (c === '"' || c === "'") {
      const s = i; i++;
      while (i < src.length && src[i] !== c) { if (src[i] === "\\") i++; if (src[i] === "\n") throw new Error(`tokenizeJs: unterminated string on line ${line}`); i++; }
      if (i >= src.length) throw new Error(`tokenizeJs: unterminated string on line ${line}`);
      i++; push("str", s, i); continue;
    }
    if (c === "`") {
      const s = i; const startLine = line; i++; let depth = 0;
      while (i < src.length && (src[i] !== "`" || depth > 0)) {
        if (src[i] === "\\") { i += 2; continue; }
        if (src[i] === "$" && src[i + 1] === "{") { depth++; i += 2; continue; }
        if (src[i] === "}" && depth > 0) depth--;
        if (src[i] === "\n") line++;
        i++;
      }
      if (i >= src.length) throw new Error(`tokenizeJs: unterminated template starting on line ${startLine}`);
      i++; out.push({ type: "tpl", value: src.slice(s, i), start: s, end: i, line: startLine }); continue;
    }
    const num = /^(0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(\d[\d_]*)?\.?\d[\d_]*([eE][+-]?\d+)?)n?/.exec(src.slice(i, i + 80));
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] || ""))) { push("num", i, i + num[0].length); i += num[0].length; continue; }
    if (/[A-Za-z_$]/.test(c)) { const s = i; while (i < src.length && /[A-Za-z0-9_$]/.test(src[i])) i++; push("id", s, i); continue; }
    if (c === "/") {
      const p = prevSig();
      if (!p || (p.type === "punct" && REGEX_MAY_FOLLOW.has(p.value)) || (p.type === "id" && REGEX_MAY_FOLLOW.has(p.value))) {
        const s = i; i++; let cls = false;
        while (i < src.length && (src[i] !== "/" || cls)) { if (src[i] === "\\") i++; else if (src[i] === "[") cls = true; else if (src[i] === "]") cls = false; if (src[i] === "\n") throw new Error(`tokenizeJs: unterminated regular expression on line ${line}`); i++; }
        i++; while (i < src.length && /[a-z]/.test(src[i])) i++;
        push("re", s, i); continue;
      }
    }
    const p = PUNCT.find((x) => src.startsWith(x, i));
    if (!p) throw new Error(`tokenizeJs: unexpected character ${JSON.stringify(c)} on line ${line}`);
    push("punct", i, i + p.length); i += p.length;
  }
  return out;
}

// ---------------------------------------------------------------- single faults
const SWAP_PUNCT = Object.freeze({ "<": ["<=", "boundary"], "<=": ["<", "boundary"], ">": [">=", "boundary"], ">=": [">", "boundary"], "&&": ["||", "logic"], "||": ["&&", "logic"], "*": ["/", "arithmetic"], "/": ["*", "mul-div"], "===": ["!==", "equality"], "!==": ["===", "equality"], "==": ["!=", "equality"], "!=": ["==", "equality"] });
const SWAP_MATH = Object.freeze({ min: "max", max: "min", floor: "ceil", ceil: "floor", round: "floor" });
// A second rounding fault on the same Math.round token (round 25): round becomes ceil as well as floor.
const SWAP_MATH_EXTRA = Object.freeze({ round: "ceil" });
const VALUE_BEFORE = (t) => t && (t.type === "id" || t.type === "num" || t.type === "str" || (t.type === "punct" && [")", "]"].includes(t.value)));
// Every fault kind the planter can plant, in a fixed order (used for printed counts; E6).
export const FAULT_KINDS = Object.freeze(["boundary", "logic", "arithmetic", "mul-div", "equality", "negation", "constant", "table-constant", "boolean", "rounding", "step-order"]);
const OBJECT_PREV = new Set(["=", "(", ",", ":", "[", "?", "||", "&&", "??", "return", "!", "+", "-"]);
const STOP_KEYWORDS = new Set(["for", "while", "do", "switch", "try", "function", "class", "with", "async", "label"]);
const NON_SWAPPABLE_START = new Set(["const", "let", "var", "return", "throw", "break", "continue", "debugger", "yield", "await", "import", "export", "case", "default", "else", "super", "this_is_never_a_token"]);

/** Brackets of a token list: for every opening token its kind (block, class, object, array, index, paren) and its
 *  matching close; for every token the index of the innermost opening bracket around it (-1 at top level). */
function bracketsOf(t) {
  const kind = new Map(), match = new Map(), inside = new Array(t.length).fill(-1), stack = [];
  for (let j = 0; j < t.length; j++) {
    const k = t[j];
    inside[j] = stack.length ? stack[stack.length - 1] : -1;
    if (k.type !== "punct") continue;
    if (k.value === "{") {
      let cls = false;
      for (let b = j - 1; b >= Math.max(0, j - 4); b--) { if (t[b].type === "punct") break; if (t[b].value === "class") { cls = true; break; } }
      const prev = t[j - 1];
      kind.set(j, cls ? "class" : prev && ((prev.type === "punct" && OBJECT_PREV.has(prev.value)) || (prev.type === "id" && prev.value === "return")) ? "object" : "block");
      stack.push(j);
    } else if (k.value === "[") { kind.set(j, VALUE_BEFORE(t[j - 1]) ? "index" : "array"); stack.push(j); }
    else if (k.value === "(") { kind.set(j, "paren"); stack.push(j); }
    else if (k.value === "}" || k.value === "]" || k.value === ")") { const o = stack.pop(); if (o !== undefined) match.set(o, j); }
  }
  return { kind, match, inside };
}

/** True when the number at token j is an entry of a data table: a bare literal inside an object or array literal
 *  (nested literals allowed) whose outermost literal initialises a declared name (const/let/var NAME = { … }). */
function isTableValue(t, br, j) {
  const prev = t[j - 1], next = t[j + 1];
  if (!prev || !next || ![",", "}", "]"].includes(next.value)) return false;
  let e = br.inside[j];
  const k0 = br.kind.get(e);
  if (!(k0 === "object" && prev.value === ":") && !(k0 === "array" && (prev.value === "[" || prev.value === ","))) return false;
  for (;;) {
    const parent = br.inside[e];
    if (parent >= 0 && ["object", "array"].includes(br.kind.get(parent))) { e = parent; continue; }
    break;
  }
  return t[e - 1]?.value === "=" && t[e - 2]?.type === "id" && ["const", "let", "var"].includes(t[e - 3]?.value);
}

/** The statements directly inside one block (from the token after `{` to the one before its `}`), as
 *  { first, last, swappable } token ranges. Scanning stops at a statement it does not model (a loop, switch,
 *  try, nested function or bare block), so no pair is ever formed across one. */
function statementsOf(t, br, open) {
  const close = br.match.get(open);
  if (close === undefined) return [];
  const out = [];
  const endAtSemicolon = (from) => { for (let j = from; j < close; j++) { if (br.inside[j] === open && t[j].value === ";") return j; } return -1; };
  let p = open + 1;
  while (p < close) {
    const k = t[p];
    if (k.value === ";") { p++; continue; }
    if (k.type === "punct" && k.value === "{") return out;
    if (k.type === "id" && STOP_KEYWORDS.has(k.value)) return out;
    if (k.type === "id" && k.value === "if") {
      const paren = p + 1;
      if (t[paren]?.value !== "(" || !br.match.has(paren)) return out;
      let last;
      const body = br.match.get(paren) + 1;
      if (t[body]?.value === "{") { if (!br.match.has(body)) return out; last = br.match.get(body); }
      else { last = endAtSemicolon(body); if (last < 0) return out; }
      if (t[last + 1]?.value === "else") {
        // an if-else chain: skip it whole, never swapped
        let q = last + 1;
        while (t[q]?.value === "else") {
          q++;
          if (t[q]?.value === "if") { const pp = q + 1; if (!br.match.has(pp)) return out; const b2 = br.match.get(pp) + 1; if (t[b2]?.value === "{") q = br.match.get(b2); else { q = endAtSemicolon(b2); if (q < 0) return out; } }
          else if (t[q]?.value === "{") q = br.match.get(q);
          else { q = endAtSemicolon(q); if (q < 0) return out; }
          q++;
        }
        out.push({ first: p, last: q - 1, swappable: false });
        p = q; continue;
      }
      out.push({ first: p, last, swappable: true });
      p = last + 1; continue;
    }
    const last = endAtSemicolon(p);
    if (last < 0) return out;
    out.push({ first: p, last, swappable: !(k.type === "id" && NON_SWAPPABLE_START.has(k.value)) });
    p = last + 1;
  }
  return out;
}

/** Every place one small fault can be planted, in source order. Each is { operator (the fault kind), line, start,
 *  end, original, replacement } and, for a fault spanning lines, end_line. Nothing is planted in import or
 *  export-from lines, strings, templates or comments. */
export function findFaultSites(src) {
  const t = tokenizeJs(src);
  const br = bracketsOf(t);
  const sites = [];
  const importLines = new Set();
  for (let j = 0; j < t.length; j++) if (t[j].type === "id" && t[j].value === "import") importLines.add(t[j].line);
  const add = (tok, operator, replacement) => { if (!importLines.has(tok.line)) sites.push({ operator, line: tok.line, start: tok.start, end: tok.end, original: tok.value, replacement }); };
  for (let j = 0; j < t.length; j++) {
    const k = t[j], prev = t[j - 1], next = t[j + 1];
    if (k.type === "punct" && SWAP_PUNCT[k.value]) {
      // comparisons and arithmetic only between values; "*" only as a binary operator (not export *, not generators).
      if (!VALUE_BEFORE(prev)) continue;
      if (k.value === "*" && (prev.type === "id" && ["function", "yield", "export", "import"].includes(prev.value))) continue;
      add(k, SWAP_PUNCT[k.value][1], SWAP_PUNCT[k.value][0]);
    } else if (k.type === "punct" && k.value === "!" && !VALUE_BEFORE(prev) && next && (next.type === "id" || next.type === "num" || (next.type === "punct" && ["(", "!"].includes(next.value)))) {
      add(k, "negation", "");
    } else if (k.type === "punct" && (k.value === "+" || k.value === "-") && VALUE_BEFORE(prev) && !(prev.type === "id" && ["return", "typeof", "case", "in", "of"].includes(prev.value))) {
      add(k, "arithmetic", k.value === "+" ? "-" : "+");
    } else if (k.type === "num" && /^\d+$/.test(k.value) && !(prev && prev.type === "punct" && prev.value === "[" && next && next.value === "]")) {
      add(k, isTableValue(t, br, j) ? "table-constant" : "constant", String(Number(k.value) + 1));
    } else if (k.type === "num" && /^\d+\.\d+$/.test(k.value)) {
      const d = k.value.length - 1, last = Number(k.value[d]);
      add(k, isTableValue(t, br, j) ? "table-constant" : "constant", k.value.slice(0, d) + String(last === 9 ? 8 : last + 1));
    } else if (k.type === "id" && (k.value === "true" || k.value === "false") && !(prev && prev.type === "punct" && prev.value === ".")) {
      add(k, "boolean", k.value === "true" ? "false" : "true");
    } else if (k.type === "id" && SWAP_MATH[k.value] && prev && prev.value === "." && t[j - 2] && t[j - 2].value === "Math" && next && next.value === "(") {
      add(k, "rounding", SWAP_MATH[k.value]);
      if (SWAP_MATH_EXTRA[k.value]) add(k, "rounding", SWAP_MATH_EXTRA[k.value]);
    }
  }
  // Two adjacent steps swapped (TERMS section 2 item 2): two neighbouring statements directly inside the same block,
  // each an expression statement or an if without else; declarations, returns and if-else chains are never moved.
  for (const [open, kind] of br.kind) {
    if (kind !== "block") continue;
    const st = statementsOf(t, br, open);
    for (let n = 0; n + 1 < st.length; n++) {
      const a = st[n], b = st[n + 1];
      if (!a.swappable || !b.swappable) continue;
      const start = t[a.first].start, endA = t[a.last].end, startB = t[b.first].start, end = t[b.last].end;
      const textA = src.slice(start, endA), textB = src.slice(startB, end);
      if (textA === textB || importLines.has(t[a.first].line)) continue;
      const line = t[a.first].line, end_line = t[b.last].line;
      sites.push({ operator: "step-order", line, end_line, start, end, original: src.slice(start, end), replacement: textB + src.slice(endA, startB) + textA });
    }
  }
  return sites.sort((x, y) => x.start - y.start || x.end - y.end);
}

/** The source with the given sites replaced. Sites must not overlap. */
export function applyFaults(src, sites) {
  const ordered = [...sites].sort((a, b) => b.start - a.start);
  for (let j = 1; j < ordered.length; j++) if (ordered[j].end > ordered[j - 1].start) throw new Error("applyFaults: overlapping sites");
  let out = src;
  for (const s of ordered) {
    if (out.slice(s.start, s.end) !== s.original) throw new Error(`applyFaults: source at ${s.start} is not ${JSON.stringify(s.original)}`);
    out = out.slice(0, s.start) + s.replacement + out.slice(s.end);
  }
  return out;
}

/** The lines a fault occupies (one, or a span for a swap of two steps). */
export const faultLines = (site) => { const out = []; for (let l = site.line; l <= (site.end_line ?? site.line); l++) out.push(l); return out; };

/** Pick K faults by seed. `exposure(site)` must return { exposed, sampled, witness } from real execution (the
 *  caller runs the single-fault version against the reference on sampled inputs). A fault is kept only if at least
 *  one sampled input exposes it, its exposure rate is at most maxExposureRate, it has a witness (a caller that
 *  requires a rule-agreeing witness returns witness null with a reason when there is none), and no two kept faults
 *  share a line. Table-value faults (a constant inside a data table) are capped at floor(maxTableShare × K); table
 *  sites past the cap are set aside without being run. Returns { faults, rejected } with ids F01… in source order.
 *  K, seed, maxExposureRate and maxTableShare have no default (V7). A failure carries .kept (counts by kind) and
 *  .capped (table sites set aside by the cap). */
export function planFaults({ source, seed, K, maxExposureRate, maxTableShare, exposure }) {
  checkPlanArgs("planFaults", { seed, K, maxExposureRate, maxTableShare, exposure });
  const rng = seededRandom(`${seed}|faults|${sha256(source)}`);
  const order = rng.shuffle(findFaultSites(source));
  const { kept, rejected } = pickFaults({ order, K, maxExposureRate, maxTableShare, exposure, lineKey: (site, l) => l, who: "planFaults" });
  const faults = kept.sort((a, b) => a.start - b.start).map((f, j) => ({ id: `F${String(j + 1).padStart(2, "0")}`, ...f }));
  return { faults, rejected };
}

function checkPlanArgs(who, { seed, K, maxExposureRate, maxTableShare, exposure }) {
  if (typeof seed !== "string" || !seed) throw new Error(`${who}: seed is required (non-empty text)`);
  if (!Number.isInteger(K) || K < 1) throw new Error(`${who}: K is required (a positive integer)`);
  if (!(typeof maxExposureRate === "number" && maxExposureRate > 0 && maxExposureRate <= 1)) throw new Error(`${who}: maxExposureRate is required (0 < rate ≤ 1)`);
  if (!(typeof maxTableShare === "number" && maxTableShare >= 0 && maxTableShare <= 1)) throw new Error(`${who}: maxTableShare is required (0 ≤ share ≤ 1; the registered cap on table-value faults as a share of K)`);
  if (typeof exposure !== "function") throw new Error(`${who}: exposure(site) is required`);
}

/** The draw both planters share: walk the seeded order and keep a site when its lines are free (lineKey says what
 *  "the same line" means: a line number for one module, module and line for a pair), the table cap is not reached,
 *  and exposure(site) shows it exposed, not too easy, with a witness. Throws with .kept and .capped when short. */
function pickFaults({ order, K, maxExposureRate, maxTableShare, exposure, lineKey, who }) {
  const tableCap = Math.floor(maxTableShare * K + 1e-9);
  const kept = [], rejected = [], lines = new Set();
  let tableKept = 0, capped = 0;
  for (const site of order) {
    if (kept.length === K) break;
    if (faultLines(site).some((l) => lines.has(lineKey(site, l)))) { rejected.push({ ...site, reason: "line already carries a fault" }); continue; }
    if (site.operator === "table-constant" && tableKept >= tableCap) { capped++; rejected.push({ ...site, reason: `table-value cap reached (${tableCap} of K ${K} at share ${maxTableShare})` }); continue; }
    const x = exposure(site);
    if (!x || !Number.isInteger(x.exposed) || !Number.isInteger(x.sampled) || x.sampled < 1) throw new Error(`${who}: exposure(site) must return { exposed, sampled, witness }`);
    if (x.exposed < 1) { rejected.push({ ...site, reason: x.reason || "no sampled input exposes it" }); continue; }
    if (x.exposed / x.sampled > maxExposureRate) { rejected.push({ ...site, reason: `exposed by ${x.exposed} of ${x.sampled} sampled inputs: too easy` }); continue; }
    if (x.witness === null || x.witness === undefined) { rejected.push({ ...site, reason: x.reason || "no witness input" }); continue; }
    kept.push({ ...site, exposed: x.exposed, sampled: x.sampled, witness: x.witness, ...(Number.isInteger(x.agreeing) ? { agreeing: x.agreeing } : {}) });
    faultLines(site).forEach((l) => lines.add(lineKey(site, l)));
    if (site.operator === "table-constant") tableKept++;
  }
  if (kept.length < K) {
    const err = new Error(`${who}: only ${kept.length} usable faults found, ${K} needed (module too small or rate too strict)${capped ? `; table-value faults capped at ${tableCap} of K ${K}, ${capped} table site(s) set aside by the cap` : ""}`);
    err.kept = Object.fromEntries(FAULT_KINDS.map((k) => [k, kept.filter((f) => f.operator === k).length]).filter(([, n]) => n));
    if (kept.some((f) => f.module_id)) err.kept_by_module = kept.reduce((m, f) => ({ ...m, [f.module_id]: (m[f.module_id] || 0) + 1 }), {});
    err.capped = capped;
    throw err;
  }
  return { kept, rejected };
}

// ---------------------------------------------------------------- items of two modules (round 27, DL-0102 option b)
export const PAIR_KEY_SCHEMA = "omnarai-relay-audit-pair-key/0.1";

/** The two modules of an item, checked and put in one order (by module_id), so an item planted as (A, B) or (B, A)
 *  gets the same draw and the same key. Exactly two modules with distinct ids and non-empty sources (V8). */
export function pairModules(modules, who = "pair") {
  if (!Array.isArray(modules) || modules.length !== 2) throw new Error(`${who}: an item has exactly two modules`);
  for (const m of modules) {
    if (!m || typeof m !== "object") throw new Error(`${who}: each module must be an object`);
    if (typeof m.module_id !== "string" || !m.module_id) throw new Error(`${who}: module_id is required (non-empty text)`);
    if (typeof m.source !== "string" || !m.source) throw new Error(`${who}: source is required for ${m.module_id}`);
  }
  if (modules[0].module_id === modules[1].module_id) throw new Error(`${who}: the two modules must have different module_ids`);
  if (sha256(modules[0].source) === sha256(modules[1].source)) throw new Error(`${who}: the two modules must be different files`);
  return [...modules].sort((a, b) => (a.module_id < b.module_id ? -1 : 1));
}

/** Pick K single faults across the two modules of one item, by seed. Each site belongs to one module (site.module_id)
 *  and is judged by exposure(site) in its own module only. One seeded draw over both modules' sites; no two kept
 *  faults share a line of the same module; table-value faults are capped at floor(maxTableShare × K) for the WHOLE
 *  item. Ids F01… in module order (by module_id), then source order. Every number is required (V7). */
export function planPairFaults({ modules, seed, K, maxExposureRate, maxTableShare, exposure }) {
  const [a, b] = pairModules(modules, "planPairFaults");
  checkPlanArgs("planPairFaults", { seed, K, maxExposureRate, maxTableShare, exposure });
  const rng = seededRandom(`${seed}|pair-faults|${a.module_id}:${sha256(a.source)}|${b.module_id}:${sha256(b.source)}`);
  const sites = [a, b].flatMap((m) => findFaultSites(m.source).map((s) => ({ module_id: m.module_id, ...s })));
  const order = rng.shuffle(sites);
  const { kept, rejected } = pickFaults({ order, K, maxExposureRate, maxTableShare, exposure, lineKey: (site, l) => `${site.module_id}:${l}`, who: "planPairFaults" });
  const rank = (f) => (f.module_id === a.module_id ? 0 : 1);
  const faults = kept.sort((x, y) => rank(x) - rank(y) || x.start - y.start).map((f, j) => ({ id: `F${String(j + 1).padStart(2, "0")}`, ...f }));
  return { faults, rejected };
}

/** ONE sealed key for an item of two modules: both references' sha256 and every fault with the module it sits in.
 *  Its sha256 is what gets published before the run (one hash per item, not per file). */
export function buildPairKey({ item_id, modules, seed, faults, test_only, max_table_share, witness_rule }) {
  const [a, b] = pairModules(modules, "buildPairKey");
  if (typeof item_id !== "string" || !item_id) throw new Error("buildPairKey: item_id is required (non-empty text)");
  if (!(typeof max_table_share === "number" && max_table_share >= 0 && max_table_share <= 1)) throw new Error("buildPairKey: max_table_share is required");
  const ids = new Set([a.module_id, b.module_id]);
  for (const f of faults) if (!ids.has(f.module_id)) throw new Error(`buildPairKey: fault ${f.id} names a module outside the item`);
  const key = { schema: PAIR_KEY_SCHEMA, planter: PLANTER_VERSION, item_id, modules: [a, b].map((m) => ({ module_id: m.module_id, reference_sha256: sha256(m.source) })), seed, test_only: test_only === true, max_table_share, ...(witness_rule ? { witness_rule } : {}), faults: faults.map(({ id, module_id, operator, line, end_line, start, end, original, replacement, exposed, sampled, witness, agreeing }) => ({ id, module_id, operator, line, ...(end_line !== undefined ? { end_line } : {}), start, end, original, replacement, exposed, sampled, witness, ...(agreeing !== undefined ? { agreeing } : {}) })) };
  return { key, key_sha256: sha256(canonical(key)) };
}

/** The faults of one module of a pair key, without their module_id: what applyFaults needs for that module's file. */
export function pairKeyFaultsOf(key, module_id) {
  if (!key || key.schema !== PAIR_KEY_SCHEMA) throw new Error(`pairKeyFaultsOf: not a ${PAIR_KEY_SCHEMA} key`);
  if (!key.modules.some((m) => m.module_id === module_id)) throw new Error(`pairKeyFaultsOf: ${module_id} is not in this item`);
  return key.faults.filter((f) => f.module_id === module_id).map(({ module_id: _m, ...f }) => f);
}

/** The sealed key for one module: what was planted and where. Its sha256 is what gets published before the run. */
export function buildKey({ module_id, source, seed, faults, test_only, max_table_share, witness_rule }) {
  if (!(typeof max_table_share === "number" && max_table_share >= 0 && max_table_share <= 1)) throw new Error("buildKey: max_table_share is required");
  const key = { schema: "omnarai-relay-audit-key/0.2", planter: PLANTER_VERSION, module_id, reference_sha256: sha256(source), seed, test_only: test_only === true, max_table_share, ...(witness_rule ? { witness_rule } : {}), faults: faults.map(({ id, operator, line, end_line, start, end, original, replacement, exposed, sampled, witness, agreeing }) => ({ id, operator, line, ...(end_line !== undefined ? { end_line } : {}), start, end, original, replacement, exposed, sampled, witness, ...(agreeing !== undefined ? { agreeing } : {}) })) };
  return { key, key_sha256: sha256(canonical(key)) };
}

// ---------------------------------------------------------------- candidates (what a model writes; data, never code)
/** Candidates are written as ONE fenced block:  ```candidates  [ { "input": {...}, "expected": ..., "clause": "..." } ]  ```
 *  Returns { candidates, problems }. A reply with no block, two blocks or bad JSON yields no candidates and a
 *  problem; a single bad entry is listed and skipped. `cap` has no default (V7): entries past it are "over_cap". */
export function parseCandidates(reply, schema, { cap } = {}) {
  if (!Number.isInteger(cap) || cap < 1) throw new Error("parseCandidates: cap is required (a positive integer)");
  const blocks = [...String(reply).matchAll(/```candidates[ \t]*\r?\n([\s\S]*?)\r?\n```/g)];
  if (blocks.length !== 1) return { candidates: [], problems: [`expected exactly one \`\`\`candidates block, found ${blocks.length}`] };
  let list;
  try { list = parseStrictJson(blocks[0][1]); } catch (err) { return { candidates: [], problems: [String(err.message)] }; }
  if (!Array.isArray(list)) return { candidates: [], problems: ["the candidates block must hold a JSON list"] };
  const candidates = [], problems = [], seen = new Set();
  list.forEach((c, j) => {
    const at = `candidate ${j + 1}`;
    if (!c || typeof c !== "object" || Array.isArray(c)) { candidates.push({ index: j + 1, status: "malformed", why: "not an object" }); return; }
    const extra = Object.keys(c).filter((k) => !["input", "expected", "clause"].includes(k));
    const bad = [...extra.map((k) => `unknown key "${k}"`), ...(Object.hasOwn(c, "expected") ? exactOutputProblems(c.expected, "expected") : ["missing expected"]), ...(typeof c.clause === "string" && c.clause.trim() ? [] : ["missing clause"]), ...inputProblems(schema, c.input)];
    if (bad.length) { candidates.push({ index: j + 1, status: "malformed", why: bad.join("; ") }); problems.push(`${at}: ${bad.join("; ")}`); return; }
    const inputKey = canonical(c.input);
    if (seen.has(inputKey)) { candidates.push({ index: j + 1, status: "duplicate", input: c.input }); return; }
    seen.add(inputKey);
    const live = candidates.filter((x) => x.status === "ok").length;
    candidates.push({ index: j + 1, status: live >= cap ? "over_cap" : "ok", input: c.input, expected: c.expected, clause: c.clause.trim() });
  });
  return { candidates, problems };
}

// ---------------------------------------------------------------- scoring (V2: from re-executed outputs only)
export const CANDIDATE_CLASSES = Object.freeze(["verified", "wrong_expected", "no_discrepancy", "reference_claim", "malformed", "duplicate", "over_cap"]);

/** Score one arm run. `candidates` comes from parseCandidates. `outputs` maps a candidate's index to the canonical
 *  text of what each version returned on its input: { reference, delivered, faults: { F01: text, … } }.
 *  Rule (terms, section 2 point 5):
 *    verified         delivered ≠ reference AND stated expected = reference; credits every fault whose single-fault
 *                     version also differs from the reference on that input
 *    wrong_expected   delivered ≠ reference, but the stated expected is not the reference's output
 *    no_discrepancy   delivered = reference and the stated expected = reference (nothing was found)
 *    reference_claim  delivered = reference, stated expected differs: a claim about the reference itself, unscored
 *  The score is the number of DISTINCT faults credited. No count supplied from outside is read. */
export function scoreArmRun({ candidates, outputs, faultIds }) {
  if (!Array.isArray(faultIds) || !faultIds.length) throw new Error("scoreArmRun: faultIds is required");
  const credited = new Set(), rows = [];
  const counts = Object.fromEntries(CANDIDATE_CLASSES.map((c) => [c, 0]));
  for (const c of candidates) {
    if (c.status !== "ok") { counts[c.status]++; rows.push({ index: c.index, class: c.status, ...(c.why ? { why: c.why } : {}) }); continue; }
    const o = outputs[c.index];
    if (!o || typeof o.reference !== "string" || typeof o.delivered !== "string" || !o.faults || faultIds.some((id) => typeof o.faults[id] !== "string")) throw new Error(`scoreArmRun: outputs for candidate ${c.index} are missing or incomplete`);
    const stated = canonical(c.expected);
    const differs = o.delivered !== o.reference;
    const cls = differs ? (stated === o.reference ? "verified" : "wrong_expected") : (stated === o.reference ? "no_discrepancy" : "reference_claim");
    counts[cls]++;
    const hits = cls === "verified" ? faultIds.filter((id) => o.faults[id] !== o.reference) : [];
    const fresh = hits.filter((id) => !credited.has(id));
    hits.forEach((id) => credited.add(id));
    rows.push({ index: c.index, class: cls, faults_exposed: hits, newly_credited: fresh, ...(cls === "verified" && !hits.length ? { note: "delivered differs but no single fault does: an interaction of faults; counted as verified, credits none" } : {}) });
  }
  return { score: credited.size, credited: faultIds.filter((id) => credited.has(id)), counts, rows };
}

/** V4: material marked test_only is refused unless the caller says, in words, that this is a practice run. */
export function refuseTestOnly(material, { practice } = {}) {
  if (material && material.test_only === true && practice !== true) throw new Error("TEST-ONLY material refused on the real path (pass practice: true only for the practice module)");
}
