#!/usr/bin/env node
// rule-rebuild-001 kit CLI (milestone 1 of the draft rule-rebuild-001). $0: no network, no key, no model call.
//   node scripts/rule-rebuild-001.mjs verify-frozen
//   node scripts/rule-rebuild-001.mjs packets --all [--out research/open-work/rule-rebuild-001/packets]
//   node scripts/rule-rebuild-001.mjs packets --rule-files <registration-only|named-registrations> --compared-fields <all|rule-outcomes> [--out <dir>]
//   node scripts/rule-rebuild-001.mjs check-values --values <file> [--test-only]
//   node scripts/rule-rebuild-001.mjs run --values <file> --replies <dir> [--test-only] [--out <table.json>]
//   node scripts/rule-rebuild-001.mjs verify-table --table <table.json>
// The real path (no --test-only) refuses until every curator value is set and pinned (V7, V1); --test-only runs only
// files marked test_only (V4). Exit 0 done, 2 refused.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as R from "./lib/rule-rebuild-001.mjs";

const RULE_FILES = ["registration-only", "named-registrations"];
const COMPARED = ["all", "rule-outcomes"];

export function packetsIndex(K) {
  const index = { schema: "rule-rebuild-001-packets/0.1", kit: R.KIT_VERSION, lock_sha256: R.sha256(fs.readFileSync(path.join(K.kitDir, "frozen/lock.json"))), options: {} };
  const files = {};
  for (const rf of RULE_FILES) for (const cf of COMPARED) {
    const ps = R.buildPackets(K, { ruleFiles: rf, comparedFieldsValue: cf });
    index.options[`${rf} / ${cf}`] = Object.fromEntries(Object.entries(ps).map(([vid, p]) => {
      if (p.no_written_rule) return [vid, { no_written_rule: true, reason: p.reason }];
      const file = `${vid}-${p.sha256.slice(0, 12)}.json`;
      files[file] = p.text;
      return [vid, { file, sha256: p.sha256, chars: p.chars, cases: p.packet.cases.length, leak_scan: "0 lines of code" }];
    }));
  }
  return { index, files };
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  const arg = (k) => { const i = rest.indexOf(k); return i > -1 ? rest[i + 1] : undefined; };
  const has = (k) => rest.includes(k);
  const known = { "verify-frozen": [], packets: ["--all", "--rule-files", "--compared-fields", "--out"], "check-values": ["--values", "--test-only"], run: ["--values", "--replies", "--test-only", "--out"], "verify-table": ["--table"] };
  if (!known[cmd]) throw new R.Refusal(`${R.KIT_VERSION}: refused: unknown command ${JSON.stringify(cmd)} (one of: ${Object.keys(known).join(", ")})`);
  for (const a of rest) if (a.startsWith("--") && !known[cmd].includes(a)) throw new R.Refusal(`${R.KIT_VERSION}: refused: unknown option ${a}`);
  const need = (k) => arg(k) ?? (() => { throw new R.Refusal(`${R.KIT_VERSION}: refused: ${k} is required; it has no default (V7)`); })();
  const out = (s) => process.stdout.write(s.endsWith("\n") ? s : `${s}\n`);

  if (cmd === "verify-table") { const v = R.verifyTable(R.strictParse(fs.readFileSync(need("--table"), "utf8"), "table")); out(JSON.stringify(v)); return; }
  const K = R.loadKit();
  if (cmd === "verify-frozen") { out(`${K.lock.files.length} frozen files match lock.json; ${K.receipts.length} receipts are the sample's, in order, each with one REPRODUCED reference row`); return; }
  if (cmd === "packets") {
    if (has("--all")) {
      const { index, files } = packetsIndex(K);
      const dir = arg("--out");
      if (dir) {
        fs.mkdirSync(dir, { recursive: true });
        for (const f of fs.readdirSync(dir)) if (f.endsWith(".json")) fs.rmSync(path.join(dir, f));
        for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), text);
        fs.writeFileSync(path.join(dir, "index.json"), `${JSON.stringify(index, null, 1)}\n`);
      }
      out(JSON.stringify(index, null, 1));
      return;
    }
    const rf = need("--rule-files"), cf = need("--compared-fields");
    const ps = R.buildPackets(K, { ruleFiles: rf, comparedFieldsValue: cf });
    const dir = arg("--out");
    if (dir) { fs.mkdirSync(dir, { recursive: true }); for (const [vid, p] of Object.entries(ps)) if (!p.no_written_rule) fs.writeFileSync(path.join(dir, `${vid}.json`), p.text); }
    out(JSON.stringify(Object.fromEntries(Object.entries(ps).map(([vid, p]) => [vid, p.no_written_rule ? "no-written-rule" : { sha256: p.sha256, chars: p.chars }])), null, 1));
    return;
  }
  const values = R.strictParse(fs.readFileSync(need("--values"), "utf8"), "values");
  if (cmd === "check-values") { R.checkValues(values, { testOnly: has("--test-only") }); out("every curator value is set"); return; }
  const table = R.runAll(K, { values, repliesDir: need("--replies"), testOnly: has("--test-only") });
  const text = `${JSON.stringify(table, null, 1)}\n`;
  if (arg("--out")) fs.writeFileSync(arg("--out"), text);
  out(text);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main(process.argv.slice(2)).catch((e) => { process.stderr.write(`${e instanceof R.Refusal ? e.message : `${R.KIT_VERSION}: refused: ${e.stack || e}`}\n`); process.exit(2); });
}
