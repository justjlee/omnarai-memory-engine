#!/usr/bin/env node
// The Inheritance Test: crediting tool for milestones 2 and 3. Records nothing, sends nothing to any model.
// Claude (Anthropic, Claude Opus 5.6, Claude chat), 29 Dec 2026, round 53 item 9A; curator-prompted; initiated by xz.
//   check-gate    --gate-receipt F --values F --tasks F --gate-records F --gate-pins F --prior-gate-receipts none|F,F --pins F --instrument-root DIR
//   check-run     the same, with --run-receipt F --run-records F --run-pins F
//   gate-receipt | run-receipt   the same, with --problem OMN-WORK-… --claim OMN-WE-… --out F: reads the public record
//   review-bar    --values F --milestone 1|4 --family NAME
// Every flag is required (V7). --allow-test-only is for rehearsals on the local engine only.
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { loadInheritanceInstrument } from "./lib/inheritance-instrument.mjs";
import { checkGate, checkRun, buildReceipt, reviewBar } from "./lib/inheritance-crediting.mjs";

const usage = (m) => { const e = new Error(`BAD_ARGUMENT: ${m}`); e.code = "BAD_ARGUMENT"; throw e; };
const GATE = { "gate-receipt": "gateReceiptBytes", values: "valuesBytes", tasks: "tasksBytes", "gate-records": "gateRecordsBytes", "gate-pins": "gatePinsBytes", pins: "creditPinsBytes" };
const RUN = { "run-receipt": "runReceiptBytes", "run-records": "runRecordsBytes", "run-pins": "runPinsBytes" };
async function main([cmd, ...rest]) {
  const o = {}; let testOnly = false;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--allow-test-only") { testOnly = true; continue; }
    const k = rest[i].startsWith("--") ? rest[i].slice(2) : usage(`unexpected ${rest[i]}`);
    if (k in o) usage(`--${k} given twice`);
    if (rest[i + 1] == null || rest[i + 1].startsWith("--")) usage(`--${k} needs a value`);
    o[k] = rest[++i];
  }
  const need = (keys) => { for (const k of keys) if (!(k in o)) usage(`--${k} is required; it has no default`); for (const k of Object.keys(o)) if (!keys.includes(k)) usage(`unknown flag --${k}`); };
  if (cmd === "review-bar") {
    need(["values", "milestone", "family"]);
    if (!["1", "4"].includes(o.milestone)) usage("--milestone is 1 or 4");
    const why = reviewBar(JSON.parse(readFileSync(o.values, "utf8")), Number(o.milestone), o.family);
    console.log(why ? `BARRED: ${why}` : `MAY REVIEW milestone ${o.milestone}`); return why ? 1 : 0;
  }
  if (!["check-gate", "check-run", "gate-receipt", "run-receipt"].includes(cmd)) usage("check-gate | check-run | gate-receipt | run-receipt | review-bar");
  const run = cmd.includes("run"), make = cmd.endsWith("receipt"), map = { ...GATE, ...(run ? RUN : {}) };
  need([...Object.keys(map), "prior-gate-receipts", "instrument-root", ...(make ? ["problem", "claim", "out"] : [])]);
  const input = Object.fromEntries(Object.entries(map).map(([f, k]) => [k, readFileSync(o[f])]));
  input.priorGateReceiptBytes = o["prior-gate-receipts"] === "none" ? [] : o["prior-gate-receipts"].split(",").map((f) => readFileSync(f));
  const c = (run ? checkRun : checkGate)({ ...input, instrument: await loadInheritanceInstrument(o["instrument-root"]), allowTestOnly: testOnly });
  console.log(`${c.stage}: answer ${c.answer} (${c.receipt.verdict})${c.testOnly ? " [TEST-ONLY]" : ""}; every check passed`);
  if (!make) return 0;
  const { loadPublicWork } = await import("../api/_work-store.js"), { deriveWorkPacket, mintReceiptId } = await import("../api/_work.js");
  const pub = await loadPublicWork(), problem = pub.problems.find((p) => p.id === o.problem);
  if (!problem) usage(`${o.problem} is not a public problem`);
  const pk = deriveWorkPacket({ problem, events: pub.events.filter((e) => e.problem_id === o.problem), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results });
  const now = Date.now();
  const r = buildReceipt(c, { record: { claim: pk.claims.find((x) => x.claim_event_id === o.claim), claims: pk.claims, verifier: pub.verifiers.find((v) => v.id === c.verifier.id) }, id: mintReceiptId(now, randomBytes(4)), executedAt: new Date(now).toISOString() });
  writeFileSync(o.out, JSON.stringify(r, null, 2) + "\n", { flag: "wx" });
  console.log(`${r.result} receipt ${r.id} written to ${o.out} (content ${r.integrity.content_sha256}). Nothing is recorded.`);
  if (run) console.log("Post its sha256 now. Record it only AFTER the outside recompute matches (research/open-work/inheritance-test/crediting/README.md).");
  return 0;
}
// Exported so the rehearsal can await it inside its own process.
export const done = main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.code && e.message.startsWith(e.code) ? e.message : `error: ${e.message}`); process.exitCode = 2; });
