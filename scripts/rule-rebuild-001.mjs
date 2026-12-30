#!/usr/bin/env node
// rule-rebuild-001 kit CLI (milestone 1 of the draft rule-rebuild-001). $0: no network, no key, no model call.
//   node scripts/rule-rebuild-001.mjs verify-frozen
//   node scripts/rule-rebuild-001.mjs packets --all [--out research/open-work/rule-rebuild-001/packets]
//   node scripts/rule-rebuild-001.mjs packets --rule-files <registration-only|named-registrations> --field-shapes <file> [--out <dir>]
//   node scripts/rule-rebuild-001.mjs packets --values <file> [--out <dir>]
//   node scripts/rule-rebuild-001.mjs check-values --values <file> [--test-only]
//   node scripts/rule-rebuild-001.mjs run --values <file> --replies <dir> [--test-only] [--out <table.json>]
//   node scripts/rule-rebuild-001.mjs verify-table --table <table.json>
//   node scripts/rule-rebuild-001.mjs rerun-check --values <file> --runs <runs.json> [--test-only]
// The compared fields are the comparison rule's minus RR-CL1's six, and minus a field the curator's field_shapes value
// puts under option c (RR-CL10); there is no other option for them. --field-shapes is a JSON file holding the
// field_shapes value (RR-CL10, no default). packets --all is a PREVIEW built with option c for both fields; a packet
// under option a or b is built from the curator's own text with --field-shapes.
// packets --values (N4) builds the packets from the rule_files and field_shapes in a values file (the curator's chosen
// options) and prints them in the form of values.pins.packets ({verifier_id: sha256 or "no-written-rule"}): these, not
// the preview, are the packets milestone 1's pins name. It needs only those two values set; it runs nothing.
// rerun-check (RR-CL8): runs.json is a list of {"table": path, "spent_usd"?}, paths relative to runs.json, the runs
// made so far in order; it prints whether one re-run is allowed and, when refused, the closing-act ending (exit 3).
// The real path (no --test-only) refuses until every curator value is set and pinned (V7, V1); --test-only runs only
// files marked test_only (V4). Exit 0 done, 2 refused, 3 re-run refused (closing act).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as R from "./lib/rule-rebuild-001.mjs";

const RULE_FILES = ["registration-only", "named-registrations"];
/** The committed packets are a PREVIEW: RR-CL10's field_shapes is the curator's value, so they are built with option c
 *  for both fields (the fields dropped). It is a label, not a choice: run takes the curator's value, never this one. */
export const PREVIEW_FIELD_SHAPES = Object.freeze(Object.fromEntries(R.SHAPE_FIELDS.map((n) => [n, Object.freeze({ option: "c" })])));

export function packetsIndex(K) {
  const index = {
    schema: "rule-rebuild-001-packets/0.3", kit: R.KIT_VERSION, lock_sha256: R.sha256(fs.readFileSync(path.join(K.kitDir, "frozen/lock.json"))),
    preview: "built with field_shapes option c for both fields (RR-CL10 PREVIEW, not the curator's value); packets under option a or b are built from the curator's text with --field-shapes",
    field_shapes: PREVIEW_FIELD_SHAPES, options: {},
  };
  const files = {};
  for (const rf of RULE_FILES) {
    const ps = R.buildPackets(K, { ruleFiles: rf, fieldShapes: PREVIEW_FIELD_SHAPES });
    index.options[rf] = Object.fromEntries(Object.entries(ps).map(([vid, p]) => {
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
  const known = { "verify-frozen": [], packets: ["--all", "--rule-files", "--field-shapes", "--values", "--out"], "check-values": ["--values", "--test-only"], run: ["--values", "--replies", "--test-only", "--out"], "verify-table": ["--table"], "rerun-check": ["--values", "--runs", "--test-only"] };
  if (!known[cmd]) throw new R.Refusal(`${R.KIT_VERSION}: refused: unknown command ${JSON.stringify(cmd)} (one of: ${Object.keys(known).join(", ")})`);
  for (const a of rest) if (a.startsWith("--") && !known[cmd].includes(a)) throw new R.Refusal(`${R.KIT_VERSION}: refused: unknown option ${a}`);
  const need = (k) => arg(k) ?? (() => { throw new R.Refusal(`${R.KIT_VERSION}: refused: ${k} is required; it has no default (V7)`); })();
  const out = (s) => process.stdout.write(s.endsWith("\n") ? s : `${s}\n`);

  const K = R.loadKit();
  if (cmd === "verify-table") { const v = R.verifyTable(K, R.strictParse(fs.readFileSync(need("--table"), "utf8"), "table")); out(JSON.stringify(v)); return; }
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
    const fromValues = has("--values");
    if (fromValues && (has("--rule-files") || has("--field-shapes"))) throw new R.Refusal(`${R.KIT_VERSION}: refused: packets --values takes rule_files and field_shapes from the values file, not from --rule-files or --field-shapes`);
    let ruleFiles, shapes;
    if (fromValues) {
      const v = R.strictParse(fs.readFileSync(need("--values"), "utf8"), "values");
      const unset = ["rule_files", "field_shapes"].filter((k) => v?.[k] === null || v?.[k] === undefined);
      if (unset.length) throw new R.Refusal(`${R.KIT_VERSION}: refused: curator values not set: ${unset.join(", ")} (V7)`);
      ruleFiles = v.rule_files; shapes = R.checkFieldShapes(v.field_shapes);
    } else {
      shapes = R.checkFieldShapes(R.strictParse(fs.readFileSync(need("--field-shapes"), "utf8"), "field shapes"));
      ruleFiles = need("--rule-files");
    }
    const ps = R.buildPackets(K, { ruleFiles, fieldShapes: shapes });
    const dir = arg("--out");
    if (dir) { fs.mkdirSync(dir, { recursive: true }); for (const [vid, p] of Object.entries(ps)) if (!p.no_written_rule) fs.writeFileSync(path.join(dir, `${vid}.json`), p.text); }
    if (fromValues) out(JSON.stringify(Object.fromEntries(Object.entries(ps).map(([vid, p]) => [vid, p.no_written_rule ? "no-written-rule" : p.sha256])), null, 1));
    else out(JSON.stringify(Object.fromEntries(Object.entries(ps).map(([vid, p]) => [vid, p.no_written_rule ? "no-written-rule" : { sha256: p.sha256, chars: p.chars }])), null, 1));
    return;
  }
  const values = R.strictParse(fs.readFileSync(need("--values"), "utf8"), "values");
  if (cmd === "check-values") { R.checkValues(values, { testOnly: has("--test-only") }); out("every curator value is set"); return; }
  if (cmd === "rerun-check") {
    const runsFile = need("--runs");
    const list = R.strictParse(fs.readFileSync(runsFile, "utf8"), "runs");
    if (!Array.isArray(list)) throw new R.Refusal(`${R.KIT_VERSION}: refused: --runs must be a JSON list of {"table": path, "spent_usd"?}`);
    const runs = list.map((r, i) => {
      if (!r || typeof r.table !== "string") throw new R.Refusal(`${R.KIT_VERSION}: refused: runs[${i}].table must be a path`);
      return { ...r, table: R.strictParse(fs.readFileSync(path.resolve(path.dirname(runsFile), r.table), "utf8"), `runs[${i}].table`) };
    });
    const d = R.rerunCheck(K, { values, runs, testOnly: has("--test-only") });
    out(JSON.stringify(d, null, 1));
    if (d.rerun === "refused") { out(d.ending); process.exitCode = 3; }
    return;
  }
  const table = R.runAll(K, { values, repliesDir: need("--replies"), testOnly: has("--test-only") });
  const text = `${JSON.stringify(table, null, 1)}\n`;
  if (arg("--out")) fs.writeFileSync(arg("--out"), text);
  out(text);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main(process.argv.slice(2)).catch((e) => { process.stderr.write(`${e instanceof R.Refusal ? e.message : `${R.KIT_VERSION}: refused: ${e.stack || e}`}\n`); process.exit(2); });
}
