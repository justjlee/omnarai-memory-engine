// Round 41 item 8A (Claude Duet, Anthropic): why the C6 table hash changed. Builds C6's inputs (TEST-ONLY values, wrap-code replies)
// once, runs the CLI of the old kit (90ce6e4) and the new kit on them, and checks the new table with each row's RR-CL12
// "findings" key removed is byte-identical to the old table. Usage: node c6-explain.mjs <old repo root> <new repo root>
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { spawnSync } from "node:child_process"; import { pathToFileURL } from "node:url";
const [oldRoot, newRoot] = process.argv.slice(2).map((p) => path.resolve(p));
const R = await import(pathToFileURL(path.join(newRoot, "scripts/lib/rule-rebuild-001.mjs")).href);
const F = await import(pathToFileURL(path.join(newRoot, "scripts/fixtures/rule-rebuild-001/fake-network.mjs")).href);
const K = R.loadKit();
const values = JSON.parse(fs.readFileSync(path.join(newRoot, "scripts/fixtures/rule-rebuild-001/values.TEST-ONLY.json"), "utf8"));
const packets = R.buildPackets(K, { ruleFiles: values.rule_files, fieldShapes: values.field_shapes });
const WRAP = F.asReply(F.wrapCodeProgram(K));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "c6x-"));
const rd = F.writeReplies(path.join(dir, "replies"), { packets, replies: F.allReplies(packets, () => WRAP) });
const vf = path.join(dir, "values.json"); fs.writeFileSync(vf, `${JSON.stringify(values, null, 1)}\n`);
const run = (root) => { const r = spawnSync(process.execPath, [path.join(root, "scripts/rule-rebuild-001.mjs"), "run", "--values", vf, "--replies", rd, "--test-only"], { encoding: "utf8" }); if (r.status !== 0) throw new Error(r.stderr); return r.stdout; };
const oldOut = run(oldRoot), newOut = run(newRoot);
const t = JSON.parse(newOut);
const rowsWithFindings = t.rows.filter((r) => r.findings).length;
for (const r of t.rows) delete r.findings;
const stripped = `${JSON.stringify(t, null, 1)}\n`;
console.log(`old table sha256 ${R.sha256(oldOut)}`);
console.log(`new table sha256 ${R.sha256(newOut)} (${rowsWithFindings} of ${t.rows.length} rows carry findings)`);
console.log(`new table without findings sha256 ${R.sha256(stripped)}; byte-identical to old: ${stripped === oldOut}`);
fs.rmSync(dir, { recursive: true, force: true });
