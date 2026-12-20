#!/usr/bin/env node
// Host loss instrument CLI (bench draft OMN-FP-1797373142733-b0dc87dc, revision 2 OMN-FP-1797595175073-2f1cad4c).
// TEST-ONLY build. $0: no network request on any path, no key, no model call, no clock in any scored output.
// Claude chat (Anthropic, Claude Opus 5.5), 18 Dec 2026, round 45 item 9A; curator-prompted; initiated by xz.
//
//   node scripts/host-loss-001.mjs instrument                       the instrument manifest and its sha256 (V1)
//   node scripts/host-loss-001.mjs check-values <values.json>       exit 0 if every Field 9 value is present and valid
//   node scripts/host-loss-001.mjs rehearse [--out <dir>]           the fake-network rehearsal (f): every scenario,
//                                                                   coverage of every branch, the rehearsal hash
//   node scripts/host-loss-001.mjs freeze --values F --files F --frozen-at T --capture-plan P --out F
//                                                                   (N47-1: the freeze names the capture plan)
//   node scripts/host-loss-001.mjs score --values F --files F --freeze F --capture F --executed-at T --attempt N
//                                                                   THE REAL PATH: offline replay of frozen inputs.
// Every argument is required; none has a default. Exit 0 = done, 1 = rehearsal mismatch, 2 = refused.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { parseStrictJson, checkValues, capturePermissionConflicts, scoreRun, freezeRecord, canonicalJson, instrumentSha256, Refused } from "./lib/host-loss-core.mjs";

function args(argv, need) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) throw new Refused("BAD_ARGUMENT", `unexpected ${a}`);
    const k = a.slice(2);
    if (!need.includes(k)) throw new Refused("BAD_ARGUMENT", `unknown flag --${k}`);
    if (k in out) throw new Refused("BAD_ARGUMENT", `--${k} given twice`);
    if (i + 1 >= argv.length) throw new Refused("BAD_ARGUMENT", `--${k} needs a value`);
    out[k] = argv[++i];
  }
  return out;
}
const required = (o, keys) => { for (const k of keys) if (o[k] == null) throw new Refused("MISSING_VALUE", `--${k} is required (no default)`); };

async function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === "instrument") {
    const ins = instrumentSha256();
    process.stdout.write(ins.manifest + `instrument_sha256 ${ins.sha256}\n`);
    return 0;
  }
  if (cmd === "check-values") {
    if (rest.length !== 1) throw new Refused("BAD_ARGUMENT", "check-values <values.json>");
    const v = parseStrictJson(readFileSync(rest[0]), "values");
    const errs = checkValues(v);
    if (errs.length) { for (const e of errs) process.stdout.write(`${e.code}\t${e.path || "(root)"}\t${e.why}\n`); return 2; }
    const lacks = capturePermissionConflicts(v);
    if (lacks.length) { for (const k of lacks) process.stdout.write(`CAPTURE_OWNER_LACKS_PERMISSION\tcapture_owner\tthe capture owner's family needs ${k} = true (Field 10; README Q20 (b))\n`); return 2; }
    process.stdout.write("values: every Field 9 value present and valid\n");
    return 0;
  }
  if (cmd === "rehearse") {
    const o = args(rest, ["out"]);
    const { rehearse } = await import("./lib/host-loss-fake-network.mjs");
    const ins = instrumentSha256();
    const r = rehearse(ins);
    for (const x of r.results) process.stdout.write(`${x.problems.length ? "MISMATCH" : "ok      "} ${x.id} ${x.receipt.verdict.padEnd(12)} (expected ${x.expected}) ${x.title}${x.problems.length ? "\n         " + x.problems.join("; ") : ""}\n`);
    if (o.out) {
      mkdirSync(o.out, { recursive: true });
      for (const x of r.results) writeFileSync(join(o.out, `${x.id}.receipt.json`), canonicalJson(x.receipt));
    }
    const bad = r.results.filter((x) => x.problems.length);
    process.stdout.write(`scenarios ${r.results.length}, as expected ${r.results.length - bad.length}, mismatched ${bad.length}\n`);
    process.stdout.write(`branches reached ${r.reached.length}; required not reached: ${r.missing.length ? r.missing.join(", ") : "none"}\n`);
    process.stdout.write(`instrument_sha256 ${ins.sha256}\nrehearsal_sha256 ${r.hash}\n`);
    return bad.length || r.missing.length ? 1 : 0;
  }
  if (cmd === "freeze") {
    const o = args(rest, ["values", "files", "frozen-at", "capture-plan", "out"]);
    required(o, ["values", "files", "frozen-at", "capture-plan", "out"]);
    const valuesBytes = readFileSync(o.values), filesBytes = readFileSync(o.files);
    const fv = parseStrictJson(valuesBytes, "values");
    const errs = checkValues(fv);
    if (errs.length) throw new Refused(errs[0].code, errs.map((e) => `${e.path} ${e.code}`).join("; "));
    const lacks = capturePermissionConflicts(fv);
    if (lacks.length) throw new Refused("CAPTURE_OWNER_LACKS_PERMISSION", `the capture owner's family needs ${lacks.join(" and ")} = true (Field 10; README Q20 (b))`);
    parseStrictJson(filesBytes, "files");
    writeFileSync(o.out, freezeRecord({ valuesBytes, filesBytes, frozenAt: o["frozen-at"], instrument: instrumentSha256(), testOnly: false, capturePlanBytes: readFileSync(o["capture-plan"]) }));
    process.stdout.write(`freeze written to ${o.out}\n`);
    return 0;
  }
  if (cmd === "score") {
    const o = args(rest, ["values", "files", "freeze", "capture", "executed-at", "attempt"]);
    required(o, ["values", "files", "freeze", "capture", "executed-at", "attempt"]);
    if (!/^[12]$/.test(o.attempt)) throw new Refused("OUT_OF_RANGE", "--attempt is 1 or 2");
    const inputs = { values: readFileSync(o.values), files: readFileSync(o.files), freeze: readFileSync(o.freeze), capture: readFileSync(o.capture) };
    const receipt = scoreRun(inputs, { executed_at: o["executed-at"], attempt: Number(o.attempt), real_path: true }, { instrument: instrumentSha256() });
    process.stdout.write(canonicalJson(receipt));
    return 0;
  }
  throw new Refused("BAD_ARGUMENT", "commands: instrument | check-values | rehearse | freeze | score");
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => {
  if (e instanceof Refused) { process.stderr.write(`REFUSED ${e.code}: ${e.detail}\n`); process.exitCode = 2; }
  else { process.stderr.write(`ERROR ${e && e.stack || e}\n`); process.exitCode = 2; }
});
