// design-uptake-001 scorer: the deterministic milestone-2 scorer for Design uptake (OMN-WORK-1797452729705-7310c516).
// Omnarai (Grok Bot), xAI, round 43 item 2A, curator-prompted; initiated by xz. Model not named by the platform.
// Built ONLY from the registered text (GET /api/open-work?id=OMN-WORK-1797452729705-7310c516, problem content_sha256
// bfa2bb8d...1dbc): milestone 2 and DU-CL4, DU-CL8, DU-CL10, DU-CL13, DU-CL14, DU-CL15, DU-CL17, DU-CL18, DU-CL19, DU-CL21.
// $0: no network, no key, no model call, no dependency. It chooses no curator value: every value is an input with no
// default, and a null or missing value is refused (V7). Cases the sentences decide two ways or not at all are refused or
// flagged and listed in research/open-work/design-uptake-001/scorer/README.md as curator questions.
// Round 47 item 2A: curator decision 3 (README Q1 (c), Q9 (b), Q11 (b)) and Antigravity's N-R46-1.
import { createHash } from "node:crypto";

export const SCORER_VERSION = "design-uptake-001-scorer/0.1";
export const WORK_ID = "OMN-WORK-1797452729705-7310c516";
export const REGISTERED_TEXT_SHA256 = "bfa2bb8dbe17e1ca17840f79cdcd1930cad7a5a10840332f4cf6394cef8a1dbc";
// DU-CL18: the 4-state label set
export const LABELS = Object.freeze(["NOT APPLICABLE", "ABSENT", "EMBODIED NOT CITED", "EMBODIED AND CITED"]);
const EMBODIED = new Set(["EMBODIED NOT CITED", "EMBODIED AND CITED"]);
// DU-CL19: the follow-up each INCONCLUSIVE cause names; agreement below floor follows the curator value (three options)
export const BELOW_FLOOR_RULES = Object.freeze({
  a: "close milestones 2 and 3 unmet",
  b: "extend once to the next eligible draft",
  c: "score again with a fresh checker pair",
});
const DU_CL19_ORDER = ["fetch failure", "completeness miss", "zero credited applicable pairs", "agreement below floor"];
const FOLLOW_UP = {
  "fetch failure": "re-run once on the same N eligible drafts (DU-CL19)",
  "completeness miss": "re-run once on the same N eligible drafts (DU-CL19)",
  "zero credited applicable pairs": "extend once to the next eligible draft within the re-check bound (DU-CL19)",
};

export class Refusal extends Error {
  constructor(msg) { super(`${SCORER_VERSION}: refused: ${msg}`); this.name = "Refusal"; }
}
const refuse = (m) => { throw new Refusal(m); };
export const sha256 = (b) => createHash("sha256").update(b).digest("hex");

// ── V8: strict JSON (duplicate keys refused at any depth, nothing after the value, no BOM) ─────────────────────────
export function strictParse(text, what) {
  if (typeof text !== "string") text = Buffer.from(text).toString("utf8");
  let i = 0;
  const fail = (m) => refuse(`${what}: ${m} at offset ${i} (V8)`);
  const ws = () => { while (i < text.length && " \t\n\r".includes(text[i])) i++; };
  function value(p) {
    ws();
    const c = text[i];
    if (c === "{") {
      i++; const o = {}; const seen = new Set(); ws();
      if (text[i] === "}") { i++; return o; }
      for (;;) {
        ws(); if (text[i] !== '"') fail("expected a key");
        const k = str();
        if (seen.has(k)) refuse(`${what}: duplicate key ${JSON.stringify(k)} at ${p || "/"} (V8)`);
        seen.add(k); ws(); if (text[i] !== ":") fail("expected ':'"); i++;
        Object.defineProperty(o, k, { value: value(`${p}/${k}`), enumerable: true, writable: true, configurable: true });
        ws(); if (text[i] === ",") { i++; continue; } if (text[i] === "}") { i++; return o; } fail("expected ',' or '}'");
      }
    }
    if (c === "[") {
      i++; const a = []; ws();
      if (text[i] === "]") { i++; return a; }
      for (;;) { a.push(value(`${p}/${a.length}`)); ws(); if (text[i] === ",") { i++; continue; } if (text[i] === "]") { i++; return a; } fail("expected ',' or ']'"); }
    }
    if (c === '"') return str();
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i));
    if (m && m[0]) { i += m[0].length; return Number(m[0]); }
    for (const [w, v] of [["true", true], ["false", false], ["null", null]]) if (text.startsWith(w, i)) { i += w.length; return v; }
    return fail("unexpected token");
  }
  function str() {
    const m = /^"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/.exec(text.slice(i));
    if (!m) fail("bad string");
    i += m[0].length; return JSON.parse(m[0]);
  }
  if (text.charCodeAt(0) === 0xfeff) refuse(`${what}: byte-order mark (V8)`);
  const v = value("");
  ws(); if (i !== text.length) fail("trailing content");
  return v;
}

// ── shape checks (V8: unknown keys refused; V2: no supplied counter, share or flag is read) ──────────────────────────
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const HEX = /^[0-9a-f]{64}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
function keysExactly(o, what, required, optional = []) {
  if (!isObj(o)) refuse(`${what}: must be an object (V8)`);
  for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) refuse(`${what}: unknown key ${JSON.stringify(k)} (V8)`);
  for (const k of required) if (!Object.hasOwn(o, k)) refuse(`${what}: missing ${k}`);
}
const iso = (v, what) => {
  if (typeof v !== "string" || !ISO.test(v)) refuse(`${what}: must be an ISO UTC time like 2027-01-02T00:00:00Z`);
  const ms = Date.parse(v);
  if (Number.isNaN(ms)) refuse(`${what}: must be an ISO UTC time like 2027-01-02T00:00:00Z`);
  const norm = v.includes(".") ? `${v.slice(0, v.indexOf("."))}.${v.slice(v.indexOf(".") + 1, -1).padEnd(3, "0")}Z` : `${v.slice(0, -1)}.000Z`;
  if (new Date(ms).toISOString() !== norm) refuse(`${what}: invalid UTC calendar date ${v} (V8)`);
  return v;
};
const id = (v, what) => { if (typeof v !== "string" || !ID.test(v)) refuse(`${what}: must be an id string`); return v; };
const share = (v, what) => { if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1) refuse(`${what}: must be a number from 0 to 1`); return v; };
const testOnlyKey = (o, what) => { if (Object.hasOwn(o, "test_only") && o.test_only !== true) refuse(`${what}: test_only, when present, must be true`); };

// V7: every curator value required, no default; a null is refused by name
export const VALUE_KEYS = Object.freeze([
  "decided_at", "N", "embodied_threshold", "cited_threshold", "agreement_floor", "agreement_below_floor_rule",
  "designer_family", "list_maker_family", "m1_freeze_act_at", "m2_bound_at", "lessons_sha256", "pinned_list",
  "barred_families",
]);
const famKey = (s) => s.trim().toLowerCase();
export function checkValues(v) {
  keysExactly(v, "values", ["schema"], [...VALUE_KEYS, "test_only"]);
  if (v.schema !== "design-uptake-001-values/0.1") refuse("values: schema must be design-uptake-001-values/0.1");
  testOnlyKey(v, "values");
  const unset = VALUE_KEYS.filter((k) => v[k] === null || v[k] === undefined);
  if (unset.length) refuse(`curator values not set (no default; V7): ${unset.join(", ")}`);
  iso(v.decided_at, "values.decided_at");
  if (!Number.isInteger(v.N) || v.N < 1) refuse("values.N: must be a whole number of drafts, 1 or more");
  share(v.embodied_threshold, "values.embodied_threshold"); share(v.cited_threshold, "values.cited_threshold"); share(v.agreement_floor, "values.agreement_floor");
  if (!Object.hasOwn(BELOW_FLOOR_RULES, v.agreement_below_floor_rule)) refuse('values.agreement_below_floor_rule: must be "a", "b" or "c" (DU-CL19, the curator value V1)');
  for (const k of ["designer_family", "list_maker_family"]) if (typeof v[k] !== "string" || !v[k].trim()) refuse(`values.${k}: must be a family name`);
  // (c) README Q11 option (b), decision 3: DU-CL9 bars the designer's family from list-making, so the two differ
  if (famKey(v.designer_family) === famKey(v.list_maker_family)) refuse("values: designer_family and list_maker_family must differ (DU-CL9; README Q11 (b))");
  if (!Array.isArray(v.barred_families) || v.barred_families.length === 0) refuse("values.barred_families: must be a non-empty list of family names (README Q11 (b))");
  v.barred_families.forEach((f, n) => { if (typeof f !== "string" || !f.trim()) refuse(`values.barred_families[${n}]: must be a family name`); });
  iso(v.m1_freeze_act_at, "values.m1_freeze_act_at"); iso(v.m2_bound_at, "values.m2_bound_at");
  if (!(Date.parse(v.m1_freeze_act_at) < Date.parse(v.m2_bound_at))) refuse("values: m1_freeze_act_at must be before m2_bound_at");
  if (!(Date.parse(v.decided_at) < Date.parse(v.m2_bound_at))) refuse("values: decided_at must be before m2_bound_at (V5)");
  if (typeof v.lessons_sha256 !== "string" || !HEX.test(v.lessons_sha256)) refuse("values.lessons_sha256: must be the frozen list's sha256 (V1)");
  keysExactly(v.pinned_list, "values.pinned_list", ["revision", "cutoff"]);
  if (v.pinned_list.revision === null || v.pinned_list.cutoff === null) refuse("curator values not set (no default; V7): pinned_list.revision or pinned_list.cutoff");
  if (typeof v.pinned_list.revision !== "string" || !v.pinned_list.revision.trim()) refuse("values.pinned_list.revision: must be a non-empty string");
  iso(v.pinned_list.cutoff, "values.pinned_list.cutoff");
  return v;
}
export function checkLessons(l) {
  keysExactly(l, "lessons", ["schema", "lessons"], ["test_only"]);
  if (l.schema !== "design-uptake-001-lessons/0.1") refuse("lessons: schema must be design-uptake-001-lessons/0.1");
  testOnlyKey(l, "lessons");
  if (!Array.isArray(l.lessons) || l.lessons.length === 0) refuse("lessons: must list K >= 1 lessons");
  const seen = new Set();
  l.lessons.forEach((x, n) => {
    keysExactly(x, `lessons[${n}]`, ["id", "source", "precondition", "signature"]);
    id(x.id, `lessons[${n}].id`); if (seen.has(x.id)) refuse(`lessons: duplicate lesson id ${x.id} (V8)`); seen.add(x.id);
    for (const k of ["source", "precondition", "signature"]) if (typeof x[k] !== "string" || !x[k].trim()) refuse(`lessons[${n}].${k}: must be text (DU-CL14: the pinned source)`);
  });
  return l;
}
export function checkDraftList(d) {
  keysExactly(d, "drafts", ["schema", "revision", "cutoff", "fetch", "drafts"], ["test_only"]);
  if (d.schema !== "design-uptake-001-drafts/0.1") refuse("drafts: schema must be design-uptake-001-drafts/0.1");
  testOnlyKey(d, "drafts");
  if (!["whole", "failed"].includes(d.fetch)) refuse('drafts.fetch: must be "whole" or "failed"');
  if (typeof d.revision !== "string" || !d.revision.trim()) refuse("drafts.revision: must be a non-empty string"); iso(d.cutoff, "drafts.cutoff");
  if (!Array.isArray(d.drafts)) refuse("drafts.drafts: must be a list");
  if (d.fetch === "failed" && d.drafts.length) refuse('drafts: a list whose fetch "failed" holds no drafts');
  const seen = new Set();
  d.drafts.forEach((x, n) => {
    keysExactly(x, `drafts.drafts[${n}]`, ["id", "registered_at", "first_filed_at", "revision", "content_sha256"]);
    id(x.id, `drafts.drafts[${n}].id`); if (seen.has(x.id)) refuse(`drafts: duplicate draft id ${x.id} (V8)`); seen.add(x.id);
    iso(x.registered_at, `drafts.drafts[${n}].registered_at`); iso(x.first_filed_at, `drafts.drafts[${n}].first_filed_at`);
    if (Date.parse(x.registered_at) > Date.parse(d.cutoff)) refuse(`drafts.drafts[${n}]: registered_at (${x.registered_at}) is after cutoff (${d.cutoff}) (V5, DU-CL15)`);
    if (Date.parse(x.registered_at) < Date.parse(x.first_filed_at)) refuse(`drafts.drafts[${n}]: registered_at (${x.registered_at}) is before first_filed_at (${x.first_filed_at}) (V5, DU-CL15)`);
    // (b) README Q9 option (b), decision 3: each pinned entry carries the draft's revision and content hash
    if (typeof x.revision !== "string" || !x.revision.trim()) refuse(`drafts.drafts[${n}].revision: must be a non-empty string (README Q9 (b))`);
    if (typeof x.content_sha256 !== "string" || !HEX.test(x.content_sha256)) refuse(`drafts.drafts[${n}].content_sha256: must be a 64-hex sha256 (README Q9 (b))`);
  });
  return d;
}
export function checkLabels(c, what, lessonIds) {
  keysExactly(c, what, ["schema", "checker", "family", "labelled_at", "lessons_sha256", "lessons_list_fetch", "drafts", "content_sha256", "labels"], ["test_only", "notes"]);
  if (c.schema !== "design-uptake-001-labels/0.1") refuse(`${what}: schema must be design-uptake-001-labels/0.1`);
  testOnlyKey(c, what);
  id(c.checker, `${what}.checker`);
  if (typeof c.family !== "string" || !c.family.trim()) refuse(`${what}.family: must be a family name`);
  iso(c.labelled_at, `${what}.labelled_at`);
  if (typeof c.lessons_sha256 !== "string" || !HEX.test(c.lessons_sha256)) refuse(`${what}.lessons_sha256: must be a sha256`);
  if (!["whole", "failed"].includes(c.lessons_list_fetch)) refuse(`${what}.lessons_list_fetch: must be "whole" or "failed"`);
  if (!isObj(c.drafts)) refuse(`${what}.drafts: must map each fetched draft id to "whole" or "failed"`);
  for (const [d, s] of Object.entries(c.drafts)) { id(d, `${what}.drafts key`); if (!["whole", "failed"].includes(s)) refuse(`${what}.drafts.${d}: must be "whole" or "failed"`); }
  // (b) README Q9 option (b): the content_sha256 of each draft this checker fetched whole; a draft marked "failed"
  // was not fetched, so it carries null. A missing or malformed hash is refused.
  if (!isObj(c.content_sha256)) refuse(`${what}.content_sha256: must map each draft of this checker's drafts to its fetched content sha256 (README Q9 (b))`);
  for (const d of Object.keys(c.content_sha256)) if (!Object.hasOwn(c.drafts, d)) refuse(`${what}.content_sha256: extra draft ${d} is not in this checker's drafts`);
  for (const [d, s] of Object.entries(c.drafts)) {
    if (!Object.hasOwn(c.content_sha256, d)) refuse(`${what}.content_sha256: missing hash for draft ${d} (README Q9 (b))`);
    const h = c.content_sha256[d];
    if (s === "whole") { if (typeof h !== "string" || !HEX.test(h)) refuse(`${what}.content_sha256.${d}: must be a 64-hex sha256 (README Q9 (b))`); }
    else if (h !== null) refuse(`${what}.content_sha256.${d}: a draft not fetched whole carries null (README Q9 (b))`);
  }
  // one label per (lesson, draft) pair of this checker's own set: a missing or extra pair is refused (README Q2)
  if (!isObj(c.labels)) refuse(`${what}.labels: must be an object`);
  for (const l of Object.keys(c.labels)) if (!lessonIds.includes(l)) refuse(`${what}.labels: extra pair: lesson ${l} is not in the frozen list`);
  for (const l of lessonIds) {
    if (!isObj(c.labels[l])) refuse(`${what}.labels: missing pair: lesson ${l} has no labels`);
    for (const d of Object.keys(c.labels[l])) if (!Object.hasOwn(c.drafts, d)) refuse(`${what}.labels.${l}: extra pair: draft ${d} is not in this checker's drafts`);
    for (const d of Object.keys(c.drafts)) {
      if (!Object.hasOwn(c.labels[l], d)) refuse(`${what}.labels: missing pair (${l}, ${d})`);
      const v = c.labels[l][d];
      const failed = c.lessons_list_fetch === "failed" || c.drafts[d] === "failed";
      if (failed ? v !== null : !LABELS.includes(v)) refuse(failed ? `${what}.labels.${l}.${d}: a pair on a list or draft not fetched whole must be null` : `${what}.labels.${l}.${d}: unknown label ${JSON.stringify(v)} (DU-CL18: one of ${LABELS.join(", ")})`);
    }
  }
  if (Object.hasOwn(c, "notes")) {
    if (!Array.isArray(c.notes)) refuse(`${what}.notes: must be a list`);
    c.notes.forEach((x, n) => {
      keysExactly(x, `${what}.notes[${n}]`, ["lesson", "draft", "stray_citation"]);
      if (!lessonIds.includes(x.lesson) || !Object.hasOwn(c.drafts, x.draft)) refuse(`${what}.notes[${n}]: names a pair outside this checker's labels`);
      if (typeof x.stray_citation !== "string" || !x.stray_citation.trim()) refuse(`${what}.notes[${n}].stray_citation: must be text`);
    });
  }
  return c;
}

// ── exact shares: a JSON number's shortest decimal as a fraction (no float drift at a boundary) ────────────────────
function ratOf(x) {
  const m = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(String(x));
  if (!m) refuse(`cannot read ${x} as a decimal`);
  let num = BigInt(m[1] + (m[2] || "")), den = 10n ** BigInt((m[2] || "").length);
  const e = Number(m[3] || 0);
  if (e > 0) num *= 10n ** BigInt(e); else if (e < 0) den *= 10n ** BigInt(-e);
  return [num, den];
}
const atLeast = (a, b, x) => { const [p, q] = ratOf(x); return BigInt(a) * q >= p * BigInt(b); }; // a/b >= x
const fmt = (a, b) => (b === 0 ? null : { fraction: `${a}/${b}`, decimal: (a / b).toFixed(6) });

/** The answer. Inputs are the parsed objects plus each file's sha256; nothing is read from a supplied total (V2). */
export function score({ values, lessons, drafts, checkers, shas, testOnly = false }) {
  checkValues(values); checkLessons(lessons); checkDraftList(drafts);
  if (!Array.isArray(checkers) || checkers.length !== 2) refuse("exactly two checkers' label maps (DU-CL13)");
  const lessonIds = lessons.lessons.map((l) => l.id);
  // V4: TEST-ONLY inputs only under --test-only, and --test-only only with TEST-ONLY inputs
  const marked = [values, lessons, drafts, ...checkers].map((o) => isObj(o) && o.test_only === true);
  if (!testOnly && marked.some(Boolean)) refuse("a TEST-ONLY input on the real path (V4)");
  if (testOnly && !marked.every(Boolean)) refuse("--test-only takes only inputs marked test_only (V4)");
  // V1: bound to the frozen list and the pinned complete list
  if (shas.lessons !== values.lessons_sha256) refuse(`lessons file sha256 ${shas.lessons} is not values.lessons_sha256 (V1)`);
  if (drafts.revision !== values.pinned_list.revision || drafts.cutoff !== values.pinned_list.cutoff) refuse("the complete list is not at the pinned revision and cutoff (V1, DU-CL15)");
  const K = lessonIds.length, N = values.N;
  const receipt = {
    scorer: SCORER_VERSION, work_id: WORK_ID, registered_text_sha256: REGISTERED_TEXT_SHA256, ...(testOnly ? { test_only: true } : {}),
    inputs: { values: shas.values, lessons: shas.lessons, drafts: shas.drafts, checker_A: shas.checkers[0], checker_B: shas.checkers[1] },
    pinned_list: { revision: drafts.revision, cutoff: drafts.cutoff, fetch: drafts.fetch },
    values: { N, embodied_threshold: values.embodied_threshold, cited_threshold: values.cited_threshold, agreement_floor: values.agreement_floor, agreement_below_floor_rule: values.agreement_below_floor_rule },
    K, checkers: checkers.map((c) => ({ checker: isObj(c) ? c.checker : null, family: isObj(c) ? c.family : null, labelled_at: isObj(c) ? c.labelled_at : null })),
  };
  const causes = [];
  const cause = (name, sentence, detail) => {
    const c = causes.find((x) => x.cause === name);
    if (!c) causes.push({ cause: name, sentence, detail, follow_up: FOLLOW_UP[name] });
    else { c.detail += `; ${detail}`; for (const s of sentence.split(", ")) if (!c.sentence.split(", ").includes(s)) c.sentence += `, ${s}`; }
  };
  // (d) Antigravity N-R46-1: every checker-file check runs before the NO ANSWER exit, so a malformed checker file is
  // refused whatever the draft count
  checkers.forEach((c, n) => checkLabels(c, `checker ${"AB"[n]}`, lessonIds));
  checkers.forEach((c, n) => { if (c.lessons_sha256 !== values.lessons_sha256) refuse(`checker ${"AB"[n]} scored a list other than the frozen list (V1)`); });
  // DU-CL13: two checkers, distinct families, neither the designer's nor the list-maker's
  const fam = (s) => s.trim().toLowerCase();
  if (checkers[0].checker === checkers[1].checker) refuse("the two checkers must be two seats");
  if (fam(checkers[0].family) === fam(checkers[1].family)) refuse("the two checkers must be from distinct families (DU-CL13)");
  for (const c of checkers) for (const k of ["designer_family", "list_maker_family"]) if (fam(c.family) === fam(values[k])) refuse(`checker ${c.checker} is of the ${k.replace("_family", "").replace("_", "-")}'s family (DU-CL13)`);
  // (c) README Q11 option (b): a checker whose family is on the curator's barred_families is refused
  for (const c of checkers) if (values.barred_families.some((f) => fam(f) === fam(c.family))) refuse(`checker ${c.checker} is of a barred family (values.barred_families; README Q11 (b))`);
  // V5: labels after values decided, after freeze act, and (B3) after registered_at for every draft marked "whole"
  const draftById = new Map(drafts.drafts.map((d) => [d.id, d]));
  for (const c of checkers) {
    if (!(Date.parse(values.decided_at) < Date.parse(c.labelled_at))) refuse(`checker ${c.checker} labelled before the values were decided (V5)`);
    if (!(Date.parse(values.m1_freeze_act_at) < Date.parse(c.labelled_at))) refuse(`checker ${c.checker} labelled before the milestone-1 freeze act (V5)`);
    for (const [dId, st] of Object.entries(c.drafts)) {
      if (st === "whole" && draftById.has(dId) && !(Date.parse(draftById.get(dId).registered_at) < Date.parse(c.labelled_at))) {
        refuse(`checker ${c.checker} labelled draft ${dId} at or before its registered_at (${draftById.get(dId).registered_at}) (V5)`);
      }
    }
  }
  // DU-CL15, DU-CL21: the next N eligible drafts on the pinned complete list
  let expected = null;
  if (drafts.fetch === "failed") cause("fetch failure", "DU-CL21", "the complete list could not be fetched");
  else {
    const a = Date.parse(values.m1_freeze_act_at), b = Date.parse(values.m2_bound_at);
    const eligible = drafts.drafts.filter((d) => Date.parse(d.first_filed_at) > a && Date.parse(d.first_filed_at) < b)
      .sort((x, y) => Date.parse(x.registered_at) - Date.parse(y.registered_at) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    if (eligible.length < N) {
      return { ...receipt, eligible_drafts: eligible.map((d) => d.id), answer: "NO ANSWER",
        reason: `${eligible.length} of N = ${N} eligible drafts on the pinned list: nothing is scored. Milestone 2 waits; if its registered bound is reached first, sentence (1) ends milestones 2 and 3 unmet (milestone 2 text).` };
    }
    expected = eligible.slice(0, N).map((d) => d.id);
  }
  receipt.scored_drafts = expected;
  const sets = checkers.map((c) => Object.keys(c.drafts).sort());
  receipt.fetched_sets = { A: sets[0], B: sets[1] };
  // DU-CL4: the frozen list or any draft in the scored set not fetched whole
  checkers.forEach((c) => {
    if (c.lessons_list_fetch === "failed") cause("fetch failure", "DU-CL4", `checker ${c.checker} could not fetch the frozen list whole`);
    for (const [d, s] of Object.entries(c.drafts)) if (s === "failed" && (!expected || expected.includes(d))) cause("fetch failure", "DU-CL4", `checker ${c.checker} could not fetch draft ${d} whole`);
    // (b) decision 6: a checker whose fetched hash for a scored draft differs from the pinned entry has not fetched
    // that draft whole (DU-CL4: INCONCLUSIVE, fetch failure)
    for (const [d, s] of Object.entries(c.drafts)) {
      if (s === "whole" && expected && expected.includes(d) && draftById.has(d) && c.content_sha256[d] !== draftById.get(d).content_sha256) {
        cause("fetch failure", "DU-CL4", `checker ${c.checker}'s fetched hash for scored draft ${d} differs from the pinned entry: not fetched whole`);
      }
    }
  });
  if (expected) {
    const want = [...expected].sort().join("\n");
    sets.forEach((s, n) => { if (s.join("\n") !== want) cause("completeness miss", "DU-CL15, DU-CL21", `checker ${checkers[n].checker}'s fetched set is not the N-element set (missing or extra/ineligible draft)`); });
  }
  if (sets[0].join("\n") !== sets[1].join("\n")) cause("completeness miss", "DU-CL21", "the two checkers' fetched sets differ");
  const blocked = causes.length > 0;
  if (blocked) {
    receipt.agreement = { not_computed: "fetch failure or completeness miss: INCONCLUSIVE whatever the fetched drafts show (DU-CL4)" };
  } else {
    // DU-CL18: pair-level exact-match share over all K x N pairs; DU-CL3/DU-CL13: only pairs coded alike are credited
    const pairs = [];
    for (const l of lessonIds) for (const d of expected) {
      const A = checkers[0].labels[l][d], B = checkers[1].labels[l][d];
      pairs.push({ lesson: l, draft: d, A, B, credited: A === B });
    }
    const match = pairs.filter((p) => p.credited).length, total = K * N;
    const below = !atLeast(match, total, values.agreement_floor);
    receipt.agreement = { matching_pairs: match, pairs: total, share: fmt(match, total), floor: values.agreement_floor, below_floor: below };
    receipt.pairs = pairs;
    const credited = pairs.filter((p) => p.credited);
    receipt.credited_pairs = credited.length; receipt.disputed_pairs = total - credited.length;
    // DU-CL10: pooled over credited pairs
    const applicable = credited.filter((p) => p.A !== "NOT APPLICABLE").length;
    const embodied = credited.filter((p) => EMBODIED.has(p.A)).length;
    const cited = credited.filter((p) => p.A === "EMBODIED AND CITED").length;
    receipt.pooled = {
      applicable, embodied, cited,
      embodied_share: fmt(embodied, applicable), cited_share: fmt(cited, embodied),
      embodied_threshold: values.embodied_threshold, cited_threshold: values.cited_threshold,
    };
    if (below) {
      const r = values.agreement_below_floor_rule;
      causes.push({ cause: "agreement below floor", sentence: "DU-CL13, DU-CL19", detail: `${match}/${total} is below the floor ${values.agreement_floor}`, follow_up: `curator value V1 (${r}): ${BELOW_FLOOR_RULES[r]} (DU-CL19)` });
    }
    if (applicable === 0) cause("zero credited applicable pairs", "DU-CL4, DU-CL17, DU-CL19", "no credited (lesson, draft) pair is applicable");
    if (!causes.length) {
      const eGate = atLeast(embodied, applicable, values.embodied_threshold);
      const cGate = embodied > 0 && atLeast(cited, embodied, values.cited_threshold); // DU-CL8: zero embodied fails the cited gate
      receipt.pooled.embodied_gate = eGate ? "met" : "not met";
      receipt.pooled.cited_gate = embodied === 0 ? "failed: zero embodied pairs (DU-CL8)" : cGate ? "met" : "not met";
      receipt.answer = eGate && cGate ? "PASS" : "FAIL";
      receipt.decided_by = embodied === 0 ? ["DU-CL8", "DU-CL10"] : ["DU-CL10"];
      receipt.reason = receipt.answer === "PASS" ? "both pooled shares meet the curator's thresholds (DU-CL10)"
        : embodied === 0 ? "applicable pairs exist but zero are embodied: embodied share 0, the cited-share gate failed (DU-CL8)"
        : `pooled shares below a threshold: embodied ${eGate ? "met" : "not met"}, cited ${cGate ? "met" : "not met"} (DU-CL10)`;
    }
  }
  // DU-CL4, DU-CL14: stray citations recorded as notes, credited to no lesson
  receipt.notes = checkers.flatMap((c) => (c.notes || []).map((x) => ({ checker: c.checker, lesson: x.lesson, draft: x.draft, stray_citation: x.stray_citation, credited_to: null })));
  if (causes.length) {
    receipt.answer = "INCONCLUSIVE";
    receipt.inconclusive_causes = causes;
    // DU-CL17: any INCONCLUSIVE rule takes precedence over PASS or FAIL
    receipt.decided_by = [...new Set([...causes.flatMap((c) => c.sentence.split(", ")), "DU-CL17"])];
    receipt.reason = causes.map((c) => `${c.cause}: ${c.detail}`).join("; ");
    // (a) README Q1 option (c), decision 3: causes with different DU-CL19 follow-ups give both, in DU-CL19's order
    // (DU-CL19 names fetch failure / completeness miss, then zero credited applicable pairs, then agreement below floor)
    const ordered = [...causes].sort((x, y) => DU_CL19_ORDER.indexOf(x.cause) - DU_CL19_ORDER.indexOf(y.cause));
    const ups = [...new Set(ordered.map((c) => c.follow_up))];
    receipt.follow_up = ups.length === 1 ? ups[0] : ups.map((u, n) => `(${n + 1}) ${u}`).join("; ");
    const isV1aOnly = causes.length === 1 && causes[0].cause === "agreement below floor" && values.agreement_below_floor_rule === "a";
    receipt.milestone_2 = isV1aOnly
      ? "an INCONCLUSIVE meets nothing; under curator value V1 (a) (DU-CL19), milestones 2 and 3 close unmet"
      : "an INCONCLUSIVE meets nothing; follow-up and re-check limits follow DU-CL19 and DU-CL7";
  } else if (receipt.answer) {
    receipt.milestone_2 = "answered PASS or FAIL: the run's answer milestone 2 needs, with its one accepting review (milestone 2 text)";
  }
  return receipt;
}
