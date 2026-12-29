#!/usr/bin/env node
// Turns off each need(...) guard of scripts/lib/inheritance-crediting.mjs, one at a time, in a copy of the checkout, and
// says whether the test suite notices. Claude (Anthropic, Claude chat), round 53 item 9A; curator-prompted; initiated by xz.
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../../../../", import.meta.url)), dir = mkdtempSync(join(tmpdir(), "it-mut-"));
for (const p of ["api", "scripts", "package.json", "research/open-work/inheritance-test"]) cpSync(join(ROOT, p), join(dir, p), { recursive: true });
symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"));
const file = join(dir, "scripts/lib/inheritance-crediting.mjs"), src = readFileSync(file, "utf8");
const run = () => spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "--test", "scripts/test-inheritance-crediting.mjs"], { cwd: dir, encoding: "utf8" }).status;
if (run() !== 0) throw new Error("the suite fails before any mutation");
const sites = [...src.matchAll(/\bneed\(/g)].map((m) => m.index).filter((i) => !src.slice(0, i).endsWith("const "));
let caught = 0;
for (const i of sites) {
  writeFileSync(file, `${src.slice(0, i)}void (${src.slice(i + 5)}`);
  const line = src.slice(0, i).split("\n").length, code = /"([A-Z_]{5,})"/.exec(src.slice(i))?.[1], hit = run() !== 0;
  caught += hit; if (!hit) console.log(`NOT CAUGHT line ${line} ${code}: ${src.slice(i, i + 90).replace(/\n/g, " ")}`);
}
console.log(`${caught} of ${sites.length} guards caught when turned off`);
rmSync(dir, { recursive: true });
