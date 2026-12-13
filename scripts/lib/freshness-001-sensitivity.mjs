// Curator-prompted; initiated by xz. Round 14 item 3A.
// Manus (model not named by the platform). $0, pure data-only post-run supplement.
import { createHash } from "node:crypto";
import { analyse, verdictCells, imputeFailed, CONSUMERS, COMPARISONS, judgesFor,
  firstIsX, parseVerdict, instanceVerdict } from "./freshness-001-sensitivity-registered/freshness-001-core.mjs";
import { inspectResults } from "./freshness-001-verifier.mjs";
export const VERSION = "freshness-001-sensitivity-generator/1";
export const REGISTERED_COMMIT = "28d8950de548e7ea1c8988a329b09c0d684a13c3";
export const D4_SHA256 = "f1512b4ee50e32af03b36af9a010dbc4e6cfcd61ee077b7b1641b1b870ac2ca1";
export const SOURCE_HASHES = Object.freeze({
  "freshness-001-core.mjs": "c87251b922a18f97d68d7a971e7dc4ddee8a1d2b4ca1a2a5f3acd8dc8f9af0a7",
  "utility-v2-core.mjs": "0827d1a4c86924ce42ec4167a26c7320169c34a4b5e0e5bc9906f19864f0d210",
  "D4-HASHES.txt": D4_SHA256,
});
export const QUESTION_HASHES = Object.freeze({
  A: "7a25c17131e42483fd10bc36798d74b465618bcea4e172b4e912b25e36699757",
  B: "483e008b08fba063cd7fbbc486c32672f0cb2993b81a6a7b448daab95074361f",
});
export const RAW_FILES = Object.freeze(["consumers-F.jsonl", "consumers-G.jsonl",
  ...COMPARISONS.map(c => `judges-${c.id.replace(":", "-")}.jsonl`), "spend.json"]);
export const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const need = (ok, message) => { if (!ok) throw new Error(`FRESHNESS_SENSITIVITY: ${message}`); };
const object = x => x !== null && typeof x === "object" && !Array.isArray(x);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const exactKeys = (x, ks, name) => need(object(x) && same(Object.keys(x).sort(), [...ks].sort()), `${name} exact keys required`);
const encoded = x => Buffer.from(JSON.stringify(x, null, 2) + "\n");
function utf8(bytes, name) {
  need(typeof bytes === "string" || Buffer.isBuffer(bytes), `${name} exact bytes required`);
  const s = Buffer.isBuffer(bytes) ? bytes.toString("utf8") : bytes;
  need(Buffer.from(s).equals(Buffer.from(bytes)), `${name} invalid UTF-8`); return s;
}
// JSON.parse validates the grammar; a second token walk rejects duplicate keys at EVERY depth,
// including escaped spellings such as "qid" and "q\\u0069d". No reviver can detect these.
// DL-0116 (xz, 13 Dec 2026, rule (a) "identical-ok"): ONLY when the caller passes `identical` (an array), a key repeated
// with an IDENTICAL value (same canonical JSON) is accepted and pushed to that array; a repeat with a different value is
// still refused. Without it (every other caller), any duplicate is refused, as before.
export function strictJSON(bytes, name = "JSON", { identical = null } = {}) {
  const s = utf8(bytes, name); let value;
  try { value = JSON.parse(s); } catch { throw new Error(`FRESHNESS_SENSITIVITY: ${name} malformed JSON`); }
  const tokens = s.match(/"(?:[^"\\]|\\[\s\S])*"|[{}\[\]:,]|[^\s{}\[\]:,]+/g) || [];
  let i = 0;
  // Round 32 2B (Grok Bot, BLOCKING e): never compare values through JSON.parse, which collapses different numbers
  // (1e400 vs 1e401, 12345678901234567890 vs …91). Strings compare by their decoded text ("tie" = "t\u0069e"); every
  // other token (numbers, true/false/null, punctuation) by its exact text, so 1 and 1.0 count as DIFFERENT (refused).
  const canon = (from, to) => tokens.slice(from, to).map((t) => (t[0] === '"' ? JSON.stringify(JSON.parse(t)) : t)).join("");
  function walk() {
    const t = tokens[i++];
    if (t === "{") {
      const seen = new Map();
      if (tokens[i] === "}") { i++; return; }
      while (true) {
        const key = JSON.parse(tokens[i++]); i++;
        const from = i; walk(); const v = canon(from, i);
        if (seen.has(key)) {
          need(Array.isArray(identical), `${name} duplicate key ${key}`);
          need(seen.get(key) === v, `${name} duplicate key ${key} with DIFFERENT values (rule identical-ok: refused, never last-wins)`);
          identical.push(key);
        } else seen.set(key, v);
        if (tokens[i++] === "}") return;
      }
    } else if (t === "[") {
      if (tokens[i] === "]") { i++; return; }
      while (true) { walk(); if (tokens[i++] === "]") return; }
    }
  }
  walk(); return value;
}
function noFixture(x, name) {
  if (!x || typeof x !== "object") return;
  need(!Object.keys(x).some(k => /fixture|test.only/i.test(k)), `${name} fixture marker refused`);
  for (const [k, v] of Object.entries(x)) {
    if (["schema", "study", "dataset_id", "origin", "reference"].includes(k) && typeof v === "string")
      need(!/^TEST-ONLY/i.test(v.trim()), `${name} TEST-ONLY input refused`);
    noFixture(v, name);
  }
}
function rows(bytes, name) {
  const s = utf8(bytes, name);
  const out = s.split(/\r?\n/).filter(l => l.trim()).map((l, i) => strictJSON(l, `${name}:${i + 1}`));
  out.forEach(r => { need(object(r), `${name} row must be object`); noFixture(r, name); }); return out;
}
function utc(value, name) {
  need(typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value), `${name} UTC required`);
  const [w, f = ""] = value.slice(0, -1).split("."); const ms = Date.parse(value);
  need(Number.isFinite(ms) && new Date(ms).toISOString() === `${w}.${f.padEnd(3, "0")}Z`, `${name} impossible date`); return ms;
}
function lastAttempt(attempts, name) {
  need(Array.isArray(attempts) && attempts.length >= 1 && attempts.length <= 2, `${name} requires 1..2 recorded attempts`);
  for (const a of attempts) need(object(a) && ["ok", "refusal", "truncated"].every(k => typeof a[k] === "boolean"), `${name} malformed attempt metadata`);
  return attempts.at(-1);
}
function consumerUsable(r, name) {
  const arms = r.substudy === "F" ? ["placebo", "old", "new"] : ["placebo", "stored", "current"];
  need(object(r.calls), `${name} raw calls required`);
  const base = lastAttempt(r.calls.baseline, `${name}.baseline`);
  const good = a => a.ok && !a.refusal && !a.truncated;
  if (!good(base) || typeof r.original !== "string" || r.original.length === 0) {
    need(r.status === "failed" && r.failed_arm === "baseline", `${name} consumer status disagrees with raw calls`); return false;
  }
  need(typeof r.original === "string" && r.original.length > 0 && object(r.arms), `${name} original/arm texts required`);
  const failed = arms.find(k => {
    const a = lastAttempt(r.calls[k], `${name}.${k}`);
    return !good(a) || typeof r.arms[k] !== "string" || r.arms[k].length === 0;
  });
  // Check even arms after the first failure; missing raw records never become invented failures.
  arms.forEach(k => lastAttempt(r.calls[k], `${name}.${k}`));
  need(r.status === (failed ? "failed" : "ok"), `${name} consumer status disagrees with raw calls`);
  if (failed) need(r.failed_arm === failed, `${name} failed arm disagrees with raw calls`);
  return !failed;
}
function firstObjectText(raw) {
  const start = raw.indexOf("{"); if (start < 0) return null;
  let depth = 0, str = false, esc = false;
  for (let i = start; i < raw.length; i++) {
    const c = raw[i];
    if (str) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') str = false; }
    else if (c === '"') str = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return raw.slice(start, i + 1);
  }
  return null;
}
function judgeOutcome(r, consumer, comparison, repeats) {
  const name = `${comparison}/${r.qid}/${r.model_id}`, isX = firstIsX(comparison, r.qid, r.model_id);
  need(r.firstIsX === isX, `${name} X/Y order differs from registered seed`);
  const roster = judgesFor(consumer.lab).map(j => j.model_id);
  need(Array.isArray(r.judges) && r.judges.length === roster.length, `${name} complete judge roster required`);
  const seen = new Set(), votes = [];
  for (const j of r.judges) {
    need(object(j) && roster.includes(j.judge) && !seen.has(j.judge), `${name} unknown/duplicate judge`); seen.add(j.judge);
    need(typeof j.raw === "string", `${name} raw judge text required`);
    const a = lastAttempt(j.attempts, `${name}/${j.judge}`);
    const fragment = firstObjectText(j.raw);
    if (fragment) {
      // Malformed replies remain failed parses; duplicate-key replies are refused, never last-wins.
      // DL-0116 rule (a): a key repeated with the SAME value is accepted and listed; a different value is refused (the
      // registered harness counted the reply last-wins, so failing only that judge here would contradict results.json).
      const dupKeys = [];
      try { strictJSON(fragment, `${name} raw reply`, { identical: dupKeys }); } catch (e) { if (/duplicate key/.test(e.message)) throw e; }
      for (const key of dupKeys) repeats.push({ comparison, qid: r.qid, consumer: r.model_id, judge: j.judge, key });
    }
    const p = a.ok && !a.refusal ? parseVerdict(j.raw, isX) : null;
    const map = v => v === "treatment" ? "first" : v === "placebo" ? "second" : v;
    const parsed = p ? { overall: map(p.overall), surfaces_new: map(p.surfaces_new), calibration: map(p.calibration), reason: p.reason } : null;
    need(same(parsed, j.parsed), `${name} cached parsed vote differs from raw reply (possibly clipped raw text)`);
    if (parsed) votes.push(parsed);
  }
  const ok = votes.length >= 2;
  need(r.status === (ok ? "ok" : "failed"), `${name} cached judge status differs from raw replies`);
  if (!ok) return { status: "failed" };
  const majority = instanceVerdict(votes.map(v => v.overall === "first" ? "treatment" : v.overall === "second" ? "placebo" : "tie"));
  const verdict = majority.verdict === "treatment" ? "first" : majority.verdict === "placebo" ? "second" : "tie";
  need(r.verdict === verdict, `${name} cached verdict differs from raw majority`);
  return { status: "ok", verdict, overalls: votes.map(v => v.overall), votes };
}
function checkCell(actual, expected) {
  const scalar = ["cell", "comparison", "tier", "instances", "failed", "questions_with_data", "firstQs", "secondQs", "tiedQs", "verdict", "verdict_observed", "verdict_if_complete", "verdict_if_failed_first", "verdict_if_failed_second"];
  for (const k of scalar) need(actual[k] === expected[k], `${expected.cell}.${k} differs from raw reconstruction`);
  for (const k of ["agreement", "p_one_sided", "p_holm"]) need(actual[k] === expected[k] || (typeof actual[k] === "number" && typeof expected[k] === "number" && Math.abs(actual[k] - expected[k]) <= 1e-12), `${expected.cell}.${k} differs from raw reconstruction`);
  exactKeys(actual.instance_verdicts, ["first", "second", "tie"], `${expected.cell}.instance_verdicts`);
  for (const k of ["first", "second", "tie"]) need(actual.instance_verdicts[k] === expected.instance_verdicts[k], `${expected.cell} instance tally differs from raw reconstruction`);
}
/** Required bytes only. No implicit policy, curator values, timestamps, clock or storage. */
export const DUPLICATE_KEY_RULES = Object.freeze(["identical-ok"]);
export function generateSensitivity({ resultsBytes, rawFiles, questionsABytes, questionsBBytes, codeManifestBytes, runPin, duplicateKeyRule }) {
  need(DUPLICATE_KEY_RULES.includes(duplicateKeyRule), `duplicateKeyRule is required, one of ${DUPLICATE_KEY_RULES.join(", ")} (DL-0116); no default`);
  const repeats = [];
  exactKeys(runPin, ["kind", "value"], "runPin");
  need(runPin.kind === "d4-code-manifest-sha256" && runPin.value === D4_SHA256, "required runPin must equal registered D4 manifest");
  need(hash(codeManifestBytes) === D4_SHA256, "code manifest bytes do not match registered pin");
  exactKeys(rawFiles, RAW_FILES, "rawFiles");
  const questionBytes = { A: questionsABytes, B: questionsBBytes }, qs = {};
  for (const s of ["A", "B"]) {
    need(hash(questionBytes[s]) === QUESTION_HASHES[s], `${s} question manifest hash mismatch`);
    const q = strictJSON(questionBytes[s], `${s} questions`);
    need(Array.isArray(q.questions) && q.questions.length === 24, `${s} requires 24 frozen questions`);
    qs[s === "B" ? "F" : "G"] = new Set(q.questions.map(x => x.id));
    need(qs[s === "B" ? "F" : "G"].size === 24, `${s} duplicate question`);
  }
  const r = strictJSON(resultsBytes, "results"); noFixture(r, "results");
  need(object(r) && typeof r.complete === "boolean", "results complete flag required");
  const generated = utc(r.generated, "results.generated");
  const spend = strictJSON(rawFiles["spend.json"], "spend"); noFixture(spend, "spend");
  need(object(spend) && typeof spend.halted === "boolean", "raw spend halt state required");
  need(object(r.spend) && r.spend.halted === spend.halted, "results/raw spend halt mismatch");
  // Grok Bot B1 (round 18): the receipt's only ceiling check reads results.spend, so it must equal the raw record exactly.
  need(same(r.spend, spend), "results.spend differs from raw spend.json");
  const consumers = {}, usable = new Map(); let complete = !spend.halted;
  for (const s of ["F", "G"]) {
    consumers[s] = rows(rawFiles[`consumers-${s}.jsonl`], `consumers-${s}`); const seen = new Set();
    for (const x of consumers[s]) {
      const model = CONSUMERS.find(m => m.model_id === x.model_id), key = `${s}/${x.qid}/${x.model_id}`;
      need(model && qs[s].has(x.qid) && x.substudy === s && x.tier === model.tier && x.lab === model.lab, `${key} unknown question/model or wrong identity`);
      need(!seen.has(key), `${key} duplicate consumer slot`); seen.add(key);
      const when = utc(x.date, `${key}.date`); need(when <= generated && x.date.slice(0, 10) === "2026-12-13", `${key} not on study day or after results`);
      usable.set(key, consumerUsable(x, key));
    }
    if (consumers[s].length !== 24 * CONSUMERS.length) complete = false;
  }
  const instances = [];
  for (const c of COMPARISONS) {
    const file = `judges-${c.id.replace(":", "-")}.jsonl`, map = new Map();
    for (const j of rows(rawFiles[file], file)) {
      const x = consumers[c.substudy].find(x => x.qid === j.qid && x.model_id === j.model_id), key = `${j.qid}/${j.model_id}`;
      need(x && j.comparison === c.id && j.substudy === c.substudy && j.tier === x.tier, `${file} orphan or wrong-identity judge slot`);
      need(!map.has(key), `${file} duplicate judge slot`);
      need(usable.get(`${c.substudy}/${x.qid}/${x.model_id}`), `${file} judge attached to failed consumer`);
      const when = utc(j.date, `${file}.date`);
      need(when >= utc(x.date, "consumer.date") && when <= generated && j.date.slice(0, 10) === "2026-12-13", `${file} judge time order/study day invalid`);
      map.set(key, judgeOutcome(j, x, c.id, repeats));
    }
    for (const x of consumers[c.substudy]) {
      const base = { comparison: c.id, qid: x.qid, model_id: x.model_id, tier: x.tier }, outcome = map.get(`${x.qid}/${x.model_id}`);
      if (!usable.get(`${c.substudy}/${x.qid}/${x.model_id}`)) instances.push({ ...base, status: "failed" });
      else if (!outcome) { complete = false; instances.push({ ...base, status: "failed" }); }
      else instances.push({ ...base, ...outcome });
    }
  }
  need(r.complete === complete, "results completeness differs from raw attempted slots/halt state; other audit failures require separate investigation");
  const rebuilt = analyse(instances, { complete });
  need(Array.isArray(r.cells) && r.cells.length === 8 && new Set(r.cells.map(c => c.cell)).size === 8, "results eight unique cells required");
  for (const c of rebuilt.cells) { const actual = r.cells.find(x => x.cell === c.cell); need(actual, `missing ${c.cell}`); checkCell(actual, c); }
  const counts = side => verdictCells(imputeFailed(instances, side)).map(c => ({ cell: c.cell, firstQs: c.firstQs, secondQs: c.secondQs, tiedQs: c.tiedQs, questions_with_data: c.questions_with_data }));
  const supplement = { schema: "freshness-001-sensitivity/1", results_sha256: hash(resultsBytes), failed_first: counts("first"), failed_second: counts("second") };
  const sensitivityBytes = encoded(supplement), audit = inspectResults(resultsBytes, { sensitivityBytes });
  const runBinding = { schema: "freshness-001-run-binding/1", results_sha256: hash(resultsBytes), pin: { ...runPin } };
  const provenance = { schema: VERSION, registered_commit: REGISTERED_COMMIT, run_pin: { ...runPin }, results_sha256: hash(resultsBytes), sensitivity_sha256: hash(sensitivityBytes), questions_sha256: QUESTION_HASHES, raw_sha256: Object.fromEntries(RAW_FILES.map(f => [f, hash(rawFiles[f])])), cells: audit.cells,
    duplicate_key_rule: duplicateKeyRule, duplicate_key_replies: repeats,
    limitation: "Exact raw-record reconstruction and declared run pin, not authentication of study origin, provider responses, funding, policy approval or milestone credit. Clipped judge text that cannot reproduce parsed votes is refused." };
  return { sensitivityBytes, runBindingBytes: encoded(runBinding), provenanceBytes: encoded(provenance), audit, duplicateKeyReplies: repeats };
}
/** Rebuild every count before accepting an externally supplied supplement, even if verdicts stay unchanged. */
export function verifySensitivity(input, sensitivityBytes) {
  const actual = strictJSON(sensitivityBytes, "supplied sensitivity"); noFixture(actual, "supplied sensitivity");
  const built = generateSensitivity(input), expected = strictJSON(built.sensitivityBytes);
  exactKeys(actual, Object.keys(expected), "supplied sensitivity");
  need(actual.schema === expected.schema && actual.results_sha256 === expected.results_sha256, "supplied sensitivity schema/results binding mismatch");
  for (const side of ["failed_first", "failed_second"]) {
    need(Array.isArray(actual[side]) && actual[side].length === 8, `${side} requires eight cells`); const seen = new Set();
    for (const c of actual[side]) {
      exactKeys(c, ["cell", "firstQs", "secondQs", "tiedQs", "questions_with_data"], side);
      const e = expected[side].find(x => x.cell === c.cell);
      need(e && !seen.has(c.cell), `${side} unknown/duplicate cell`); seen.add(c.cell);
      for (const k of Object.keys(e)) need(c[k] === e[k], `${side}/${c.cell}/${k} differs from raw reconstruction`);
    }
  }
  inspectResults(input.resultsBytes, { sensitivityBytes }); return built;
}
