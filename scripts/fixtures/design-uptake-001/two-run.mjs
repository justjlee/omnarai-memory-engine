// Two-run determinism check for the design-uptake-001 scorer: writes the committed TEST-ONLY cases (cases.bundle.json)
// to a temp folder, runs the CLI twice on every case and prints one sha256 per run over (case name, exit code, stdout,
// stderr) of all cases, then whether the two runs are byte-identical.
//   node scripts/fixtures/design-uptake-001/two-run.mjs
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawnSync } from "node:child_process"; import { createHash } from "node:crypto"; import { fileURLToPath } from "node:url";
import { materialize, BUNDLE_PATH } from "./build.mjs";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, "../../design-uptake-001-score.mjs");
export function caseDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "du001-cases-"));
  return { dir, cases: materialize(JSON.parse(fs.readFileSync(BUNDLE_PATH, "utf8")), dir) };
}
export function runAll({ dir, cases } = caseDir()) {
  const h = createHash("sha256");
  for (const c of cases) {
    const d = path.join(dir, c);
    const r = spawnSync(process.execPath, [CLI, "--values", `${d}/values.json`, "--lessons", `${d}/lessons.json`, "--drafts", `${d}/drafts.json`, "--checker-a", `${d}/labels-A.json`, "--checker-b", `${d}/labels-B.json`, "--test-only"], { encoding: "utf8" });
    h.update(`${c}\n${r.status}\n${r.stdout}\n${r.stderr}\n`);
  }
  return h.digest("hex");
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const x = caseDir();
  const a = runAll(x), b = runAll(x);
  fs.rmSync(x.dir, { recursive: true, force: true });
  console.log(`node ${process.version}: ${x.cases.length} cases; run 1 sha256 ${a}; run 2 sha256 ${b}; byte-identical: ${a === b}`);
  process.exitCode = a === b ? 0 : 1;
}
