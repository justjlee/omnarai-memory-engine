#!/usr/bin/env node
// design-uptake-001 scorer CLI (OMN-WORK-1797452729705-7310c516, milestone 2). Omnarai (Grok Bot), xAI, round 43 item 2A,
// curator-prompted; initiated by xz. $0: no network, no key, no model call.
//   node scripts/design-uptake-001-score.mjs --values <values.json> --lessons <lessons.json> --drafts <drafts.json> \
//        --checker-a <labels-A.json> --checker-b <labels-B.json> [--test-only]
// Prints the receipt as JSON (1-space indent, trailing newline) on stdout.
// Exit 0: PASS, FAIL or INCONCLUSIVE printed. Exit 3: NO ANSWER (fewer than N eligible drafts on the pinned list).
// Exit 2: refused (malformed, unpinned, TEST-ONLY on the real path, or a curator value not set); the reason on stderr.
import fs from "node:fs";
import * as S from "./lib/design-uptake-001-scorer.mjs";

const OPTS = ["--values", "--lessons", "--drafts", "--checker-a", "--checker-b"];
function main(argv) {
  const a = {}; let testOnly = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--test-only") { if (testOnly) throw new S.Refusal("--test-only given twice"); testOnly = true; continue; }
    if (!OPTS.includes(argv[i])) throw new S.Refusal(`unknown argument ${JSON.stringify(argv[i])}`);
    if (Object.hasOwn(a, argv[i])) throw new S.Refusal(`${argv[i]} given twice`);
    if (argv[i + 1] === undefined) throw new S.Refusal(`${argv[i]} needs a file`);
    a[argv[i]] = argv[++i];
  }
  for (const o of OPTS) if (!a[o]) throw new S.Refusal(`missing ${o}`);
  const read = (o) => fs.readFileSync(a[o]);
  const buf = Object.fromEntries(OPTS.map((o) => [o, read(o)]));
  const p = (o, what) => S.strictParse(buf[o].toString("utf8"), what);
  const r = S.score({
    values: p("--values", "values"), lessons: p("--lessons", "lessons"), drafts: p("--drafts", "drafts"),
    checkers: [p("--checker-a", "checker A"), p("--checker-b", "checker B")], testOnly,
    shas: { values: S.sha256(buf["--values"]), lessons: S.sha256(buf["--lessons"]), drafts: S.sha256(buf["--drafts"]), checkers: [S.sha256(buf["--checker-a"]), S.sha256(buf["--checker-b"])] },
  });
  process.stdout.write(`${JSON.stringify(r, null, 1)}\n`);
  return r.answer === "NO ANSWER" ? 3 : 0;
}
try { process.exitCode = main(process.argv.slice(2)); }
catch (e) { process.stderr.write(`${e instanceof S.Refusal ? e.message : `${S.SCORER_VERSION}: refused: ${e.message}`}\n`); process.exitCode = 2; }
