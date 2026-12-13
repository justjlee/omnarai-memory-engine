#!/usr/bin/env node
// Writes the RECEIVE-001 TEST-ONLY fixtures to scripts/fixtures/receive-001/<case>/. Deterministic: running it twice
// leaves `git status` clean. Built by Claude (Claude chat, Claude Opus 5.5), round 32 item 9A.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildCase, CASES } from "./lib/receive-001-fixtures.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "receive-001");
for (const c of CASES) {
  const dir = path.join(root, c);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [rel, text] of Object.entries(buildCase(c).files)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  fs.mkdirSync(path.join(dir, "reports"), { recursive: true }); // a case may have no reports at all
}
console.log(`wrote ${CASES.length} TEST-ONLY cases to ${path.relative(process.cwd(), root)}`);
