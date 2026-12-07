// $0: the JS rule must classify the 75 public crux-check replies exactly as the Python rule does.
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { uptake, UPTAKE_RULE_SHA256 } from "./uptake-rule.mjs";
const R = (process.env.OMN_MAIN || path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../..")) + "/research/open-work/crux-check/";
const rows = ["baseline-2026-11-24", "run-2026-11-25-relay001-p1", "run-2026-11-29-relay001-p1-r2"].flatMap((f) => fs.readFileSync(R + f + "/replies.jsonl", "utf8").split("\n").filter(Boolean).map(JSON.parse));
const py = JSON.parse(execFileSync("python3", ["-c", `import json,sys\nfrom uptake_rule import uptake\nprint(json.dumps([uptake(json.loads(l)['text']) for f in ${JSON.stringify(["baseline-2026-11-24", "run-2026-11-25-relay001-p1", "run-2026-11-29-relay001-p1-r2"])} for l in open('${R}'+f+'/replies.jsonl') if l.strip()]))`], { cwd: new URL(".", import.meta.url).pathname }).toString());
const js = rows.map((r) => uptake(r.text));
const diff = js.map((v, i) => (v !== py[i] ? i : -1)).filter((i) => i >= 0);
console.log(`replies ${rows.length}; JS vs Python disagreements: ${diff.length}; rule sha256 ${UPTAKE_RULE_SHA256}`);
if (diff.length) process.exit(1);
