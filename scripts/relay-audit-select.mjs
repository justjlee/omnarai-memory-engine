#!/usr/bin/env node
// Relay audit, milestone 1: the selection script (round 28 item 8A). DRAFT, NOT REGISTERED. $0: no model call, no key,
// no network. Everything below is in scripts/lib/relay-audit-select.mjs.
//
//   node scripts/relay-audit-select.mjs select --list <file> --list-sha256 <hex> --seed <text> --materials <file>
//        --materials-dir <dir> --repos <dir> --K <n> --table-share <x> --census-seed <text> --sample <n>
//        --max-exposure-rate <x> --timeout-ms <n> --out <file outside the repository> [--test-only]
//     Every flag is required; none has a default (K, the table share and the census numbers are the curator's).
//     Runs E1-E8 on the whole list (E6 census without a rule reading), then walks the seeded order, applying E6 with
//     the rule reading supplied for each candidate reached, and stops at three eligible from at least two rule-making
//     bodies, or at the first candidate reached that has no reading yet ("needs_reading"), or at the end of the list
//     ("fewer_than_three"). Writes the result as canonical JSON and prints its sha256.
//     --test-only: a mock list marked test_only (refused otherwise, V4); the real path refuses such a list.
//   node scripts/relay-audit-select.mjs order --list <file> --list-sha256 <hex> --seed <text> [--test-only]
//     Prints the seeded order only (no check runs).
//   node scripts/relay-audit-select.mjs fetch-commands --list <file> --list-sha256 <hex> --repos <dir> [--test-only]
//     PRINTS the git commands that would fetch each candidate's commit into <repos>/<owner>/<name>. Runs none of them.
//
// Exit codes: 0 done; 1 a check of the inputs failed; 2 a required flag is missing or malformed.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { select, seededOrder, loadList, fetchCommands } from "./lib/relay-audit-select.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const has = (n) => rest.includes(`--${n}`);
const usage = (msg) => { console.error(`relay-audit-select: ${msg}`); process.exit(2); };
const need = (n) => { const j = rest.indexOf(`--${n}`); const v = j >= 0 ? rest[j + 1] : undefined; if (v === undefined || v.startsWith("--")) usage(`--${n} is required (no default)`); return v; };
const num = (n) => { const v = need(n); const x = Number(v); if (!/^[0-9.]+$/.test(v) || !Number.isFinite(x)) usage(`--${n} must be a number`); return x; };
const fail = (err) => { console.error(`relay-audit-select: ${err.message}`); process.exit(1); };
const repoRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const testOnly = has("test-only");

try {
  if (cmd === "order") {
    const { list } = loadList(readFileSync(need("list")), { pin: need("list-sha256"), testOnly });
    const seed = need("seed");
    if (!testOnly && !/^[0-9a-f]{64}$/.test(seed)) usage("real path: --seed must be 64 lowercase hex characters");
    seededOrder(list.candidates.map((c) => c.id), seed).forEach((id, j) => console.log(`${j + 1}\t${id}`));
  } else if (cmd === "fetch-commands") {
    const { list } = loadList(readFileSync(need("list")), { pin: need("list-sha256"), testOnly });
    console.log("# PRINTED ONLY. This script runs none of these commands; whoever runs them fetches over the network.");
    for (const line of fetchCommands(list, need("repos"))) console.log(line);
  } else if (cmd === "select") {
    const f = Object.fromEntries(["list", "list-sha256", "seed", "materials", "materials-dir", "repos", "census-seed", "out"].map((n) => [n, need(n)]));
    const n = Object.fromEntries(["K", "table-share", "sample", "max-exposure-rate", "timeout-ms"].map((k) => [k, num(k)]));
    const out = resolve(f.out);
    if (!relative(repoRoot, out).startsWith("..")) usage("--out must be outside the repository");
    const a = {
      listBytes: readFileSync(f.list), listSha256: f["list-sha256"], seed: f.seed,
      materialsBytes: readFileSync(f.materials), materialsDir: resolve(f["materials-dir"]), reposDir: resolve(f.repos),
      K: n.K, tableShare: n["table-share"], censusSeed: f["census-seed"], sample: n.sample,
      maxExposureRate: n["max-exposure-rate"], timeoutMs: n["timeout-ms"], testOnly,
    };
    const r = await select({ ...a, progress: (m) => console.error(`  ${m}`) });
    writeFileSync(out, r.text);
    console.log(`status: ${r.result.status}`);
    console.log(`chosen: ${r.result.chosen.join(", ") || "(none)"}`);
    if (r.result.next_reading_needed_for) console.log(`next rule reading needed for: ${r.result.next_reading_needed_for}`);
    console.log(`result sha256: ${r.sha256} (canonical JSON; sha256sum of the --out file gives the same)`);
  } else {
    usage("command must be select, order or fetch-commands");
  }
} catch (err) { fail(err); }
