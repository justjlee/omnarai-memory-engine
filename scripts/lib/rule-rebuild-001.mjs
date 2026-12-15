// rule-rebuild-001 kit, milestone 1 of the draft rule-rebuild-001 (research/open-work/drafts/rule-rebuild-001.json at
// 31f96c5): "Do our written verifier rules, without their code, decide the credited verdicts?"
//
//   packet builder  one packet per verifier: its registered description, the rule files and decision-log entries the
//                   registration names, and for each case the input files' fields and first record and the output field
//                   names. Never code, receipts, results, scope notes or run outputs (kit.json never_in_a_packet).
//   leak scan       a packet is refused if any trimmed line of 40+ characters in it is also a line of its verifier's code.
//   runner          each implementer's program runs offline on the frozen inputs, one case at a time, in a fresh folder,
//                   with no network module, no child process, no read outside its folder, a time limit and an output cap.
//   comparator      one row per (verifier, receipt), the first that fits: NOT REBUILT (no written rule, or a program
//                   missing, crashed, timed out or gave no usable output), TEXT SUFFICES (both programs equal the record
//                   on every compared field), CODE DEPARTS (both agree on every field and differ from the record),
//                   TEXT AMBIGUOUS (otherwise). FAIL if any CODE DEPARTS or TEXT AMBIGUOUS; else INCONCLUSIVE if the
//                   NOT REBUILT share is above L; else PASS.
//
// The real path refuses until every curator value in values.json is set (V7). $0: no network, no key, no model call;
// collecting the implementers' replies is not in this kit.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { canonicalJSON, equalUnder, sha256, strictParse, Refusal } from "../receipt-replay-check.mjs";

export { canonicalJSON, sha256, strictParse, Refusal };
export const KIT_VERSION = "rule-rebuild-001-kit/0.1";
export const PACKET_SCHEMA = "rule-rebuild-001-packet/0.1";
export const VALUES_SCHEMA = "rule-rebuild-001-values/0.1";
export const REPLIES_SCHEMA = "rule-rebuild-001-replies/0.1";
export const TABLE_SCHEMA = "rule-rebuild-001-table/0.1";
export const ROWS = Object.freeze(["NOT REBUILT", "TEXT SUFFICES", "CODE DEPARTS", "TEXT AMBIGUOUS"]);
export const RESULTS = Object.freeze(["PASS", "FAIL", "INCONCLUSIVE"]);
export const LEAK_MIN = 40;
export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const KIT_DIR = path.join(ROOT, "research/open-work/rule-rebuild-001");
export const GUARD = path.join(ROOT, "scripts/lib/rule-rebuild-001-guard.mjs");
// The files whose bytes the real path pins (V1), besides the packets.
export const KIT_FILES = Object.freeze([
  "scripts/lib/rule-rebuild-001.mjs", "scripts/lib/rule-rebuild-001-guard.mjs", "scripts/rule-rebuild-001.mjs",
  "scripts/receipt-replay-check.mjs", "research/open-work/rule-rebuild-001/kit.json", "research/open-work/rule-rebuild-001/frozen/lock.json",
]);

const refuse = (msg) => { throw new Refusal(`${KIT_VERSION}: refused: ${msg}`); };
const readJSON = (file, where = file) => strictParse(fs.readFileSync(file, "utf8"), where);
const onlyKeys = (obj, allowed, where) => {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) refuse(`${where}: not an object`);
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) refuse(`${where}: unknown field ${JSON.stringify(k)}`);
};

// ── The kit and its frozen files ───────────────────────────────────────────────────────────────────────────────────
/** Reads kit.json and frozen/lock.json and checks every frozen file against the lock (V1, V8). */
export function loadKit(kitDir = KIT_DIR) {
  const kit = readJSON(path.join(kitDir, "kit.json"), "kit.json");
  if (kit.schema !== "rule-rebuild-001-kit/0.1") refuse("kit.json: unknown schema");
  const lock = readJSON(path.join(kitDir, "frozen/lock.json"), "frozen/lock.json");
  const byFile = new Map();
  for (const f of lock.files) {
    const p = path.join(kitDir, "frozen", f.file);
    if (!fs.existsSync(p)) refuse(`frozen/${f.file} is in the lock but not on disk`);
    const b = fs.readFileSync(p);
    if (sha256(b) !== f.sha256) refuse(`frozen/${f.file} hashes ${sha256(b)}, the lock says ${f.sha256}`);
    byFile.set(f.file, { ...f, bytes: b });
  }
  const get = (rel) => byFile.get(rel) || refuse(`frozen/${rel} is not in the lock`);
  const at = (commit, p) => get(`files/${commit.slice(0, 12)}/${p}`);
  const rule = strictParse(get("reference/comparison-rule.json").bytes.toString("utf8"), "comparison-rule.json");
  const sample = get("reference/sample.jsonl").bytes.toString("utf8").split("\n").filter((l) => l.trim()).map((l, i) => strictParse(l, `sample line ${i + 1}`));
  const rows = get("reference/rows.jsonl").bytes.toString("utf8").split("\n").filter((l) => l.trim()).map((l, i) => strictParse(l, `rows line ${i + 1}`));
  const receipts = strictParse(get("receipts.json").bytes.toString("utf8"), "receipts.json");
  const descriptions = strictParse(get("descriptions.json").bytes.toString("utf8"), "descriptions.json");
  for (const [k, ref] of Object.entries({ sample: kit.sources.sample, comparison_rule: kit.sources.comparison_rule, reference_rows: kit.sources.reference_rows })) {
    const rel = { sample: "reference/sample.jsonl", comparison_rule: "reference/comparison-rule.json", reference_rows: "reference/rows.jsonl" }[k];
    if (get(rel).sha256 !== ref.sha256) refuse(`${rel} is not the pinned ${k} (${ref.sha256})`);
  }
  // V3: the receipts are exactly the sample's, in its order, each with one REPRODUCED reference row.
  if (canonicalJSON(receipts.map((r) => r.receipt_id)) !== canonicalJSON(sample.map((s) => s.receipt_id))) refuse("receipts.json is not the sample's 9 receipts in order (V3)");
  for (const r of receipts) {
    const row = rows.filter((x) => x.receipt_id === r.receipt_id);
    if (row.length !== 1 || row[0].row !== "REPRODUCED" || row[0].verifier_id !== r.verifier_id) refuse(`${r.receipt_id}: no single REPRODUCED reference row for ${r.verifier_id}`);
  }
  return { kit, kitDir, lock, get, at, rule, sample, rows, receipts, descriptions };
}

// ── Cases: what a program gets for one receipt, and which fields are compared ─────────────────────────────────────
const codePaths = (K, vid) => K.rule.verifiers[vid].rule_source.map((s) => s.path);
const recordRoles = (K, vid) => new Set(K.rule.verifiers[vid].fields.filter((f) => f.recorded.from === "input").map((f) => f.recorded.role));
/** Compared fields of one receipt: its profile's fields (or the verifier's), minus the rule-outcomes exclusions when
 *  compared_fields = rule-outcomes. receipt.content_sha256 (the engine hash) is never compared: it is not a verifier
 *  field in the comparison rule. */
export function comparedFields(K, receipt, comparedFieldsValue) {
  const v = K.rule.verifiers[receipt.verifier_id];
  const names = receipt.profile ? v.profiles[receipt.profile].fields : v.fields.map((f) => f.name);
  const out = names.map((n) => v.fields.find((f) => f.name === n));
  if (comparedFieldsValue === "all") return out;
  if (comparedFieldsValue === "rule-outcomes") return out.filter((f) => !K.kit.rule_outcomes_exclude.fields.includes(f.name));
  return refuse(`compared_fields ${JSON.stringify(comparedFieldsValue)} is not one of: all, rule-outcomes`);
}
export const outputName = (f) => f.recompute_as || f.name;
export function casesOf(K, vid, comparedFieldsValue) {
  const code = new Set(codePaths(K, vid));
  const record = recordRoles(K, vid);
  return K.receipts.filter((r) => r.verifier_id === vid).map((r, i) => ({
    case: `case-${i + 1}`,
    receipt_id: r.receipt_id,
    inputs: r.inputs.filter((x) => !code.has(x.path) && !record.has(x.role)),
    fields: comparedFields(K, r, comparedFieldsValue),
  }));
}

// ── Input fields and first record ──────────────────────────────────────────────────────────────────────────────────
const formatOf = (p) => (p.endsWith(".jsonl") ? "jsonl" : p.endsWith(".json") ? "json" : refuse(`${p}: not .json or .jsonl`));
const typeOf = (x) => (x === null ? "null" : Array.isArray(x) ? "array" : typeof x);
function fieldPaths(value, prefix, acc) {
  const t = typeOf(value);
  if (prefix) acc.set(prefix, new Set([...(acc.get(prefix) || []), t]));
  if (t === "array") for (const x of value) fieldPaths(x, `${prefix}[]`, acc);
  else if (t === "object") for (const [k, x] of Object.entries(value)) fieldPaths(x, prefix ? `${prefix}.${k}` : k, acc);
  return acc;
}
const cutArrays = (v) => (Array.isArray(v) ? v.slice(0, 1).map(cutArrays) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cutArrays(x)])) : v);
/** fields: every path in the whole file with the types seen there (records of a .jsonl or array file are listed under
 *  "[]"); first record: a .jsonl's first line, a JSON array's first element, or a JSON object with every array in it cut
 *  to its first element. */
/** The bytes a program reads for one input: the frozen file, or, where kit.json input_fields_removed names fields for
 *  this verifier and role, the file with those fields removed from every record (jsonl: one record per line; JSON: the
 *  array's elements), written as JSON.stringify per record. */
export function inputValue(K, vid, input) {
  const text = K.at(input.commit, input.path).bytes.toString("utf8");
  const format = formatOf(input.path);
  const records = format === "jsonl" ? text.split("\n").filter((l) => l.trim()).map((l, i) => strictParse(l, `${input.path} line ${i + 1}`)) : null;
  let value = records ? records : strictParse(text, input.path);
  const drop = K.kit.input_fields_removed?.[vid]?.[input.role];
  if (!drop) return { format, value, bytes: Buffer.from(text), removed: [] };
  if (!Array.isArray(value)) refuse(`${input.path}: input_fields_removed needs records`);
  value = value.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !drop.includes(k))));
  const bytes = Buffer.from(format === "jsonl" ? value.map((r) => `${JSON.stringify(r)}\n`).join("") : `${JSON.stringify(value, null, 1)}\n`);
  return { format, value, bytes, removed: drop };
}
export function describeInput(K, vid, input) {
  const { format, value, removed } = inputValue(K, vid, input);
  const acc = fieldPaths(value, "", new Map());
  const fields = [...acc.entries()].map(([p, ts]) => `${p}: ${[...ts].sort().join("|")}`).sort();
  const first = Array.isArray(value) ? (value.length ? value[0] : null) : cutArrays(value);
  return { role: input.role, path: input.path, format, records: Array.isArray(value) ? value.length : 1, ...(removed.length ? { fields_removed: removed } : {}), fields, first_record: first };
}

// ── The packet ─────────────────────────────────────────────────────────────────────────────────────────────────────
export const TASK = [
  "You are given the written rule of one verifier of a research archive: its registered description, the rule files and decision-log entries its registration names, and, for each case, the fields and first record of each input file and the names of the output fields. You are not given the verifier's code, any of its receipts or results, or any file its runs wrote. Do not look for them.",
  "Write ONE program that applies this written rule: a single-file Node.js 22 ES module using only the standard library, with no network access, no child processes and no files outside the folder it is run in.",
  "It is run once per case as `node program.mjs inputs.json`. inputs.json holds {\"verifier_id\", \"case\", \"files\": {role: path of that input file, relative to inputs.json}, \"input_paths\": {role: the file's path in the archive}, \"output_fields\": [names]}. The input files are the whole files whose fields and first record the packet shows.",
  "The program prints exactly one JSON object to standard output, with exactly the case's output fields as keys, and nothing else. Exit with code 0.",
  "Where the written rule does not settle a step, choose, and say what you chose in a comment. Reply with the program in exactly one fenced code block marked js.",
].join("\n");

const NO_RULE = "no written rule: under this rule_files value the registration names no rule file and no decision-log entry, so no packet is built and no call is made; every row of this verifier is NOT REBUILT";

/** One packet, or {no_written_rule} when the chosen rule_files option names nothing for the verifier. */
export function buildPacket(K, vid, { ruleFiles, comparedFieldsValue }) {
  const kv = K.kit.verifiers[vid] || refuse(`kit.json has no verifier ${vid}`);
  const files = kv.rule_files[ruleFiles] || refuse(`rule_files ${JSON.stringify(ruleFiles)} is not one of: ${Object.keys(kv.rule_files).join(", ")}`);
  const logs = kv.decision_log_entries;
  if (!files.length && !logs.length) return { verifier_id: vid, no_written_rule: true, reason: NO_RULE };
  const desc = K.descriptions[vid] || refuse(`no registered description for ${vid}`);
  const packet = {
    schema: PACKET_SCHEMA,
    verifier_id: vid,
    task: TASK,
    registered_description: desc.entry,
    rule_files: files.map((f) => { const x = K.at(f.commit, f.path); return { path: f.path, commit: f.commit, sha256: x.sha256, named_by: f.named_by, ...withhold(K, x.bytes.toString("utf8")) }; }),
    decision_log: logs.map((id) => { const x = K.get(`decision-log/${id}.md`); return { id, sha256: x.sha256, ...withhold(K, x.bytes.toString("utf8")) }; }),
    cases: casesOf(K, vid, comparedFieldsValue).map((c) => ({
      case: c.case,
      inputs: c.inputs.map((x) => describeInput(K, vid, x)),
      output_fields: [...new Set(c.fields.map(outputName))],
    })),
  };
  const text = `${JSON.stringify(packet, null, 1)}\n`;
  const named = receiptScan(K, text);
  if (named.length) refuse(`packet ${vid} names ${named.length} receipt(s) this run compares (first: ${named[0]}); never receipts or results`);
  const leaks = leakScan(K, vid, packet);
  if (leaks.length) refuse(`packet ${vid} holds ${leaks.length} line(s) of its verifier's code (first: ${JSON.stringify(leaks[0].line.slice(0, 80))} in ${leaks[0].code_file}); a leaked packet is never sent`);
  return { verifier_id: vid, packet, text, sha256: sha256(text), chars: text.length };
}

// ── Receipts never go in a packet ──────────────────────────────────────────────────────────────────────────────────
const receiptMarks = (K) => [...K.sample.map((s) => s.receipt_id), ...K.sample.map((s) => s.receipt_sha256)];
/** Each of the 9 receipts' ids and sha256s that the text names. */
export function receiptScan(K, text) { return receiptMarks(K).filter((m) => text.includes(m)); }
/** A paragraph (lines between blank lines) that names any of the 9 receipts is replaced by one marker line and listed
 *  under withheld (kit.json withheld_paragraphs). */
export function withhold(K, text) {
  const lines = text.split("\n");
  const withheld = [];
  let i = 0;
  const out = [];
  while (i < lines.length) {
    if (!lines[i].trim()) { out.push(lines[i]); i++; continue; }
    let j = i;
    while (j < lines.length && lines[j].trim()) j++;
    const para = lines.slice(i, j).join("\n");
    const named = receiptScan(K, para);
    if (named.length) {
      out.push(`[paragraph withheld by the kit: it names a receipt this run compares (lines ${i + 1}-${j})]`);
      withheld.push({ lines: `${i + 1}-${j}`, why: "names a receipt this run compares" });
    } else out.push(...lines.slice(i, j));
    i = j;
  }
  return { ...(withheld.length ? { withheld } : {}), text: out.join("\n") };
}

// ── The leak scan ──────────────────────────────────────────────────────────────────────────────────────────────────
const longLines = (text) => text.split("\n").map((l) => l.trim()).filter((l) => l.length >= LEAK_MIN);
function strings(v, out = []) {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => strings(x, out));
  return out;
}
/** Every trimmed line of 40+ characters in any string of the packet that is also a trimmed line of the verifier's code
 *  (its rule_source files in the comparison rule, at their commits). */
export function leakScan(K, vid, packet) {
  const code = new Map();
  for (const s of K.rule.verifiers[vid].rule_source) for (const l of longLines(K.at(s.commit, s.path).bytes.toString("utf8"))) if (!code.has(l)) code.set(l, s.path);
  const hits = [];
  for (const s of strings(packet)) for (const l of longLines(s)) if (code.has(l)) hits.push({ line: l, code_file: code.get(l) });
  return hits;
}

// ── Curator values (V7) ────────────────────────────────────────────────────────────────────────────────────────────
export const VALUE_KEYS = Object.freeze({
  decided_at: "ISO time the curator set these values (V5: every reply must be received after it)",
  decision: "the decision-log id that sets them",
  scope: "which receipts: receipt-replay-9 (the only scope this kit builds)",
  kit_builder: "the family that built the kit",
  implementer_families: "[family A, family B]: two different families, neither Anthropic nor the kit builder's",
  route: "api-paid | team-seats",
  rule_files: "registration-only | named-registrations",
  compared_fields: "all | rule-outcomes",
  packet_cap_chars: "largest packet sent, in characters",
  output_cap_bytes: "largest program output read, in bytes",
  time_limit_ms: "per program run",
  not_rebuilt_limit: "L, a share from 0 to 1",
  money_cap_usd: "the run's money cap (route api-paid)",
  dates: "{\"m1_review\": date, \"run_not_before\": date}",
  pins: "{\"packets\": {verifier_id: sha256 or \"no-written-rule\"}, \"kit_files\": {path: sha256}} set by the freeze act",
});
export function checkValues(values, { testOnly }) {
  onlyKeys(values, ["schema", "test_only", "note", ...Object.keys(VALUE_KEYS)], "values");
  if (values.schema !== VALUES_SCHEMA) refuse(`values: schema must be ${VALUES_SCHEMA}`);
  if (values.test_only !== undefined && values.test_only !== true) refuse("values: test_only may only be true");
  if (!testOnly && values.test_only) refuse("values: a TEST-ONLY values file is refused on the real path (V4)");
  if (testOnly && !values.test_only) refuse("values: --test-only runs only with a values file marked test_only");
  const unset = Object.keys(VALUE_KEYS).filter((k) => values[k] === null || values[k] === undefined);
  if (unset.length) refuse(`curator values not set (they have no default; V7): ${unset.join(", ")}`);
  const oneOf = (k, opts) => { if (!opts.includes(values[k])) refuse(`values.${k} = ${JSON.stringify(values[k])} is not one of: ${opts.join(", ")}`); };
  oneOf("scope", ["receipt-replay-9"]);
  oneOf("route", ["api-paid", "team-seats"]);
  oneOf("rule_files", ["registration-only", "named-registrations"]);
  oneOf("compared_fields", ["all", "rule-outcomes"]);
  if (Number.isNaN(Date.parse(values.decided_at))) refuse("values.decided_at is not a time");
  const fam = values.implementer_families;
  if (!Array.isArray(fam) || fam.length !== 2 || !fam.every((f) => typeof f === "string" && f.trim()) || fam[0] === fam[1]) refuse("values.implementer_families must be two different families");
  for (const f of fam) if (/^anthropic$/i.test(f) || f === values.kit_builder) refuse(`values.implementer_families: ${f} may not write the programs (the draft bars Anthropic and the kit builder's family)`);
  for (const k of ["packet_cap_chars", "output_cap_bytes", "time_limit_ms"]) if (!Number.isInteger(values[k]) || values[k] <= 0) refuse(`values.${k} must be a positive integer`);
  if (typeof values.not_rebuilt_limit !== "number" || values.not_rebuilt_limit < 0 || values.not_rebuilt_limit > 1) refuse("values.not_rebuilt_limit (L) must be a share from 0 to 1");
  if (typeof values.money_cap_usd !== "number" || values.money_cap_usd < 0) refuse("values.money_cap_usd must be a number, 0 or more");
  onlyKeys(values.pins, ["packets", "kit_files"], "values.pins");
  return values;
}

// ── Replies → programs ─────────────────────────────────────────────────────────────────────────────────────────────
const FENCE = /^```[ \t]*(js|javascript|mjs|node)[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gim;
export function extractProgram(reply) {
  if (typeof reply !== "string" || !reply.trim()) return { ok: false, reason: "empty reply" };
  const blocks = [...reply.matchAll(FENCE)];
  if (blocks.length === 0) return { ok: false, reason: "no js code block in the reply" };
  if (blocks.length > 1) return { ok: false, reason: `${blocks.length} js code blocks in the reply (exactly one is required)` };
  if (!blocks[0][2].trim()) return { ok: false, reason: "the js code block is empty" };
  return { ok: true, program: blocks[0][2] };
}
export function loadReplies(dir, { testOnly, values, packets }) {
  const m = readJSON(path.join(dir, "manifest.json"), "replies manifest.json");
  onlyKeys(m, ["schema", "test_only", "note", "implementers", "replies"], "replies manifest");
  if (m.schema !== REPLIES_SCHEMA) refuse(`replies: schema must be ${REPLIES_SCHEMA}`);
  if (m.test_only !== undefined && m.test_only !== true) refuse("replies: test_only may only be true");
  if (!testOnly && m.test_only) refuse("replies: TEST-ONLY (fake) replies are refused on the real path (V4)");
  if (testOnly && !m.test_only) refuse("replies: --test-only runs only fake replies marked test_only");
  onlyKeys(m.implementers, ["A", "B"], "replies.implementers");
  if (canonicalJSON([m.implementers.A?.family, m.implementers.B?.family]) !== canonicalJSON(values.implementer_families)) refuse("replies: implementers A and B are not values.implementer_families in order");
  const decided = Date.parse(values.decided_at);
  const got = {};
  for (const r of m.replies) {
    onlyKeys(r, ["implementer", "verifier_id", "packet_sha256", "received_at", "file", "sha256"], "replies[]");
    if (!["A", "B"].includes(r.implementer)) refuse(`replies: implementer ${JSON.stringify(r.implementer)}`);
    const key = `${r.implementer}|${r.verifier_id}`;
    if (got[key]) refuse(`replies: two replies for ${key}`);
    const p = packets[r.verifier_id];
    if (!p) refuse(`replies: verifier ${r.verifier_id} is not in the scope`);
    if (p.no_written_rule) refuse(`replies: ${r.verifier_id} has no written rule, so no call may be made for it`);
    if (r.packet_sha256 !== p.sha256) refuse(`replies: ${key} answers packet ${r.packet_sha256}, not the built packet ${p.sha256} (V1)`);
    const t = Date.parse(r.received_at);
    if (Number.isNaN(t) || !(t > decided)) refuse(`replies: ${key} received_at ${r.received_at} is not after the curator's decided_at ${values.decided_at} (V5)`);
    if (path.isAbsolute(r.file) || r.file.split(/[\\/]/).includes("..")) refuse(`replies: ${key} file must be inside the replies folder`);
    const bytes = fs.readFileSync(path.join(dir, r.file));
    if (sha256(bytes) !== r.sha256) refuse(`replies: ${r.file} hashes ${sha256(bytes)}, manifest says ${r.sha256}`);
    got[key] = { ...r, text: bytes.toString("utf8") };
  }
  return { manifest: m, manifest_sha256: sha256(fs.readFileSync(path.join(dir, "manifest.json"))), get: (imp, vid) => got[`${imp}|${vid}`] || null };
}

// ── The runner ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** Runs one program on one case in a fresh folder: inputs copied from the frozen files, no network module, no child
 *  process, no read or write outside the folder (Node's permission model plus the guard), environment emptied, a time
 *  limit and an output cap. Returns {ok, values} or {ok: false, reason}; a reason never holds a path or a time. */
export function runProgram(K, { program, verifierId, kase, timeLimitMs, outputCapBytes }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rr001-"));
  try {
    fs.mkdirSync(path.join(dir, "inputs"));
    const files = {}, inputPaths = {};
    for (const x of kase.inputs) {
      const rel = `inputs/${x.role}.${formatOf(x.path)}`;
      fs.writeFileSync(path.join(dir, rel), inputValue(K, verifierId, x).bytes);
      files[x.role] = rel; inputPaths[x.role] = x.path;
    }
    const output_fields = [...new Set(kase.fields.map(outputName))];
    fs.writeFileSync(path.join(dir, "inputs.json"), `${JSON.stringify({ verifier_id: verifierId, case: kase.case, files, input_paths: inputPaths, output_fields }, null, 1)}\n`);
    fs.writeFileSync(path.join(dir, "program.mjs"), program);
    const real = fs.realpathSync(dir);
    const r = spawnSync(process.execPath, [
      "--experimental-permission", `--allow-fs-read=${real}`, `--allow-fs-read=${GUARD}`, `--allow-fs-write=${real}`,
      "--disable-warning=ExperimentalWarning", "--import", GUARD, "program.mjs", "inputs.json",
    ], { cwd: real, env: {}, timeout: timeLimitMs, maxBuffer: outputCapBytes, encoding: "utf8", killSignal: "SIGKILL" });
    if (r.error?.code === "ETIMEDOUT") return { ok: false, reason: "timed out" };
    if (r.error?.code === "ENOBUFS") return { ok: false, reason: "output over the cap" };
    if (r.error) return { ok: false, reason: `did not start (${r.error.code})` };
    if (r.signal) return { ok: false, reason: `killed by ${r.signal}` };
    if (r.status !== 0) return { ok: false, reason: `crashed (exit code ${r.status})` };
    if (Buffer.byteLength(r.stdout) > outputCapBytes) return { ok: false, reason: "output over the cap" };
    let out;
    try { out = strictParse(r.stdout, "program output"); } catch (e) { return { ok: false, reason: /duplicate key/.test(e.message) ? "output has a duplicate key" : "output is not one JSON value" }; }
    if (!out || typeof out !== "object" || Array.isArray(out)) return { ok: false, reason: "output is not a JSON object" };
    const missing = output_fields.filter((f) => !Object.hasOwn(out, f));
    if (missing.length) return { ok: false, reason: `output lacks field(s): ${missing.join(", ")}` };
    return { ok: true, values: out };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// ── The comparator ─────────────────────────────────────────────────────────────────────────────────────────────────
/** One row from the two programs' results and the record. Agreement and difference are judged on the whole row: a row
 *  is CODE DEPARTS only when the two programs agree on EVERY compared field (and some field differs from the record). */
export function compareRow({ fields, a, b, record }) {
  if (!a.ok || !b.ok) return { row: "NOT REBUILT", why: { A: a.ok ? null : a.reason, B: b.ok ? null : b.reason }, cells: [] };
  const cells = fields.map((f) => {
    const rec = record[f.name];
    const A = a.values[outputName(f)], B = b.values[outputName(f)];
    return { field: f.name, record: rec.value, A, B, A_equals_record: equalUnder(f, rec, A), B_equals_record: equalUnder(f, rec, B), A_equals_B: canonicalJSON(A) === canonicalJSON(B) };
  });
  return { row: labelOf(cells), cells };
}
export function labelOf(cells) {
  if (cells.every((c) => c.A_equals_record && c.B_equals_record)) return "TEXT SUFFICES";
  if (cells.every((c) => c.A_equals_B)) return "CODE DEPARTS";
  return "TEXT AMBIGUOUS";
}
export function verdictOf(rows, L) {
  const counts = Object.fromEntries(ROWS.map((r) => [r, rows.filter((x) => x.row === r).length]));
  const share = rows.length ? counts["NOT REBUILT"] / rows.length : 1;
  const result = counts["CODE DEPARTS"] || counts["TEXT AMBIGUOUS"] ? "FAIL" : share > L ? "INCONCLUSIVE" : "PASS";
  return { counts, not_rebuilt_share: share, L, result };
}
const recordOf = (K, receiptId, fields) => {
  const row = K.rows.find((x) => x.receipt_id === receiptId);
  return Object.fromEntries(fields.map((f) => {
    const c = row.checks.filter((x) => x.field === f.name);
    if (c.length !== 1) refuse(`${receiptId}: the reference row has no single check ${f.name}`);
    return [f.name, { value: c[0].recorded, text: f.recorded.from === "scope_note" }];
  }));
};

// ── The whole run ──────────────────────────────────────────────────────────────────────────────────────────────────
export function buildPackets(K, { ruleFiles, comparedFieldsValue }) {
  return Object.fromEntries(Object.keys(K.rule.verifiers).map((vid) => [vid, buildPacket(K, vid, { ruleFiles, comparedFieldsValue })]));
}
function checkPins(K, values, packets) {
  const want = values.pins.packets || {};
  for (const [vid, p] of Object.entries(packets)) {
    const got = p.no_written_rule ? "no-written-rule" : p.sha256;
    if (want[vid] !== got) refuse(`pins.packets.${vid} is ${JSON.stringify(want[vid] ?? null)}; the built packet is ${got} (V1)`);
    if (!p.no_written_rule && p.chars > values.packet_cap_chars) refuse(`packet ${vid} is ${p.chars} characters, over packet_cap_chars ${values.packet_cap_chars}`);
  }
  for (const f of KIT_FILES) {
    const h = sha256(fs.readFileSync(path.join(ROOT, f)));
    if (values.pins.kit_files?.[f] !== h) refuse(`pins.kit_files["${f}"] is not ${h} (V1)`);
  }
}
/** values + replies → the table (V6: every cell's values, each row and the result are in it; no time, no path). */
export function runAll(K, { values, repliesDir, testOnly = false }) {
  checkValues(values, { testOnly });
  const packets = buildPackets(K, { ruleFiles: values.rule_files, comparedFieldsValue: values.compared_fields });
  if (!testOnly) checkPins(K, values, packets);
  const replies = loadReplies(repliesDir, { testOnly, values, packets });
  const rows = [];
  const programs = {};
  for (const [vid, p] of Object.entries(packets)) {
    const prog = {};
    if (!p.no_written_rule) for (const imp of ["A", "B"]) {
      const r = replies.get(imp, vid);
      prog[imp] = r ? extractProgram(r.text) : { ok: false, reason: "no reply" };
      programs[`${imp}|${vid}`] = prog[imp].ok ? sha256(prog[imp].program) : null;
    }
    for (const c of casesOf(K, vid, values.compared_fields)) {
      const base = { verifier_id: vid, receipt_id: c.receipt_id, case: c.case };
      if (p.no_written_rule) { rows.push({ ...base, row: "NOT REBUILT", why: { A: "no written rule (no call)", B: "no written rule (no call)" }, cells: [] }); continue; }
      const res = Object.fromEntries(["A", "B"].map((imp) => [imp, prog[imp].ok ? runProgram(K, { program: prog[imp].program, verifierId: vid, kase: c, timeLimitMs: values.time_limit_ms, outputCapBytes: values.output_cap_bytes }) : prog[imp]]));
      rows.push({ ...base, ...compareRow({ fields: c.fields, a: res.A, b: res.B, record: recordOf(K, c.receipt_id, c.fields) }) });
    }
  }
  const order = K.receipts.map((r) => r.receipt_id);
  rows.sort((x, y) => order.indexOf(x.receipt_id) - order.indexOf(y.receipt_id));
  return {
    schema: TABLE_SCHEMA, kit: KIT_VERSION, test_only: testOnly || undefined,
    values_sha256: sha256(canonicalJSON(values)), rule_files: values.rule_files, compared_fields: values.compared_fields,
    packets: Object.fromEntries(Object.entries(packets).map(([k, p]) => [k, p.no_written_rule ? "no-written-rule" : p.sha256])),
    replies_manifest_sha256: replies.manifest_sha256, programs,
    rows, ...verdictOf(rows, values.not_rebuilt_limit),
  };
}
/** V2: recompute every row's label and the result from the table's own cells, and refuse any that differ. */
export function verifyTable(table) {
  for (const r of table.rows) {
    if (r.row === "NOT REBUILT") { if (r.cells.length || !(r.why?.A || r.why?.B)) refuse(`${r.receipt_id}: NOT REBUILT row must name why and hold no cells`); continue; }
    const want = labelOf(r.cells);
    if (want !== r.row) refuse(`${r.receipt_id}: row says ${r.row}, its cells give ${want}`);
  }
  const v = verdictOf(table.rows, table.L);
  if (v.result !== table.result || canonicalJSON(v.counts) !== canonicalJSON(table.counts)) refuse(`table says ${table.result}, its rows give ${v.result}`);
  return v;
}
