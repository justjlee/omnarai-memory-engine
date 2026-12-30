// rule-rebuild-001 kit: the freeze. Copies every file the kit reads out of git at its pinned commit into
// research/open-work/rule-rebuild-001/frozen/, checks each one's sha256 against the hash already recorded for it (kit.json,
// the receipt replay bundles' bundle.json), and writes frozen/lock.json. Run once, by the kit builder; reviewers re-run
// `node scripts/rule-rebuild-001.mjs verify-frozen` (no git needed) to check the copies against the lock.
//   node scripts/rule-rebuild-001-freeze.mjs          (needs the pinned commits in the local clone; no network)
// $0: no network, no key, no model call.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { canonicalJSON, sha256, strictParse } from "./receipt-replay-check.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const KIT_DIR = path.join(ROOT, "research/open-work/rule-rebuild-001");
const FROZEN = path.join(KIT_DIR, "frozen");
const fail = (m) => { process.stderr.write(`rule-rebuild-001-freeze: refused: ${m}\n`); process.exit(2); };
const blob = (commit, p) => {
  try { return execFileSync("git", ["-C", ROOT, "cat-file", "blob", `${commit}:${p}`], { maxBuffer: 64 << 20 }); }
  catch { return fail(`${p} at ${commit} is not in this clone (git fetch origin ${commit})`); }
};
const tree = (commit, p) => execFileSync("git", ["-C", ROOT, "ls-tree", "--name-only", commit, `${p}/`], { encoding: "utf8" }).split("\n").filter(Boolean);

const kit = strictParse(fs.readFileSync(path.join(KIT_DIR, "kit.json"), "utf8"), "kit.json");
// RR-CL6: every rule file and code file is pinned by a 40-hex commit; a short or symbolic pin refuses the freeze.
const hex40 = (c, where) => (/^[0-9a-f]{40}$/.test(c) ? c : fail(`${where}: commit ${JSON.stringify(c)} is not 40-hex`));
const lock = [];
const put = (rel, bytes, origin, kind, expect) => {
  const h = sha256(bytes);
  if (expect && h !== expect) fail(`${origin.path}@${origin.commit} hashes ${h}, expected ${expect}`);
  const dest = path.join(FROZEN, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, bytes);
  if (!lock.some((x) => x.file === rel)) lock.push({ file: rel, kind, origin, sha256: h, bytes: bytes.length });
  return rel;
};
const atCommit = (commit, p, kind, expect) => put(`files/${commit.slice(0, 12)}/${p}`, blob(commit, p), { path: p, commit }, kind, expect);

fs.rmSync(FROZEN, { recursive: true, force: true });

// 1. The three pinned reference files.
const S = kit.sources;
put("reference/sample.jsonl", blob(S.sample.commit, S.sample.path), S.sample, "sample", S.sample.sha256);
put("reference/comparison-rule.json", blob(S.comparison_rule.commit, S.comparison_rule.path), S.comparison_rule, "comparison-rule", S.comparison_rule.sha256);
put("reference/rows.jsonl", blob(S.reference_rows.commit, S.reference_rows.path), S.reference_rows, "reference-rows", S.reference_rows.sha256);
const rule = strictParse(fs.readFileSync(path.join(FROZEN, "reference/comparison-rule.json"), "utf8"), "comparison-rule.json");
const sample = fs.readFileSync(path.join(FROZEN, "reference/sample.jsonl"), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));

// 2. Each verifier's code (the comparison rule's rule_source), for the leak scan and the TEST-ONLY wrap-code fake only.
for (const v of Object.values(rule.verifiers)) for (const s of v.rule_source) atCommit(s.commit, s.path, "code");

// 3. Each receipt's inputs, from its bundle.json (path, commit, sha256), copied from the ORIGIN commit and checked against
//    the bundle's declared hash (a code file a bundle also holds keeps kind "code"); the registered description from the bundle's engine packet (reproduce.verifiers_used).
const bundleDirs = tree(S.bundles.commit, S.bundles.path);
const receipts = [];
const descriptions = {};
for (const line of sample) {
  const dir = bundleDirs.find((d) => d.endsWith(`-${line.receipt_id}`));
  if (!dir) fail(`no bundle for ${line.receipt_id}`);
  const bundle = strictParse(blob(S.bundles.commit, `${dir}/bundle.json`).toString("utf8"), `${dir}/bundle.json`);
  const pbytes = blob(S.bundles.commit, `${dir}/packet.json`);
  if (sha256(pbytes) !== bundle.packet.sha256) fail(`${dir}/packet.json does not match its bundle`);
  const used = (strictParse(pbytes.toString("utf8"), "packet.json").reproduce?.verifiers_used || []).filter((v) => v.id === line.verifier_id);
  if (used.length !== 1) fail(`${dir}: the packet names verifier ${line.verifier_id} ${used.length} times`);
  const desc = canonicalJSON(used[0]);
  if (descriptions[line.verifier_id] && descriptions[line.verifier_id].canonical !== desc) fail(`${line.verifier_id}: two different registered descriptions`);
  descriptions[line.verifier_id] ??= { canonical: desc, entry: used[0], source: { path: `${dir}/packet.json`, commit: S.bundles.commit, sha256: bundle.packet.sha256, pointer: "/reproduce/verifiers_used" } };
  const v = rule.verifiers[line.verifier_id];
  const profile = v.receipts?.[line.receipt_id] || null;
  receipts.push({
    receipt_id: line.receipt_id, verifier_id: line.verifier_id, profile,
    inputs: bundle.inputs.map((x) => {
      if (x.missing) fail(`${line.receipt_id}: input ${x.role} is declared missing`);
      return { role: x.role, path: x.path, commit: x.commit, sha256: x.sha256, file: atCommit(x.commit, x.path, "input", x.sha256) };
    }),
  });
}

// 4. Rule files (both options) and decision-log entries.
for (const v of Object.values(kit.verifiers)) {
  for (const list of Object.values(v.rule_files)) for (const f of list) atCommit(f.commit, f.path, "rule-file");
  const log = blob(S.decision_log.commit, S.decision_log.path).toString("utf8").split("\n");
  for (const id of v.decision_log_entries) {
    const start = log.findIndex((l) => l.startsWith(`## ${id} `));
    if (start < 0) fail(`${id} not in ${S.decision_log.path}`);
    let end = log.findIndex((l, i) => i > start && l.startsWith("## "));
    if (end < 0) end = log.length;
    while (end > start && !log[end - 1].trim()) end--;
    put(`decision-log/${id}.md`, Buffer.from(`${log.slice(start, end).join("\n")}\n`), { path: S.decision_log.path, commit: S.decision_log.commit, lines: `${start + 1}-${end}` }, "decision-log");
  }
}

// 5. The dated clarifications RR-CL1-RR-CL6 the kit is aligned to.
if (kit.clarifications) put("reference/clarifications.md", blob(hex40(kit.clarifications.commit, "kit.json clarifications"), kit.clarifications.path), { path: kit.clarifications.path, commit: kit.clarifications.commit }, "clarifications", kit.clarifications.sha256);
// 6. The registration whose RR-CL7-RR-CL10 the kit is aligned to (round 39).
if (kit.registration) put("reference/registration.json", blob(hex40(kit.registration.commit, "kit.json registration"), kit.registration.path), { path: kit.registration.path, commit: kit.registration.commit }, "registration", kit.registration.sha256);
for (const x of lock) if (x.origin.commit) hex40(x.origin.commit, `lock ${x.file}`);

put("descriptions.json", Buffer.from(`${JSON.stringify(Object.fromEntries(Object.entries(descriptions).map(([k, d]) => [k, { entry: d.entry, source: d.source }])), null, 1)}\n`), { built_from: "the receipt replay bundles' packet.json" }, "descriptions");
put("receipts.json", Buffer.from(`${JSON.stringify(receipts, null, 1)}\n`), { built_from: "sample order; each bundle.json's inputs" }, "receipts");
lock.sort((a, b) => (a.file < b.file ? -1 : 1));
fs.writeFileSync(path.join(FROZEN, "lock.json"), `${JSON.stringify({ schema: "rule-rebuild-001-lock/0.1", files: lock }, null, 1)}\n`);
process.stdout.write(`frozen ${lock.length} files; lock.json ${sha256(fs.readFileSync(path.join(FROZEN, "lock.json")))}\n`);
