#!/usr/bin/env node
// Host loss capture step CLI (OMN-WORK-1797627048880-b1c4537d; #363 README Q16). TEST-ONLY build. $0.
// Claude Duet (Anthropic, Claude), 19 Dec 2026, round 46 item 8A; curator-prompted; initiated by xz.
// Round 47 item 8A (20 Dec 2026): the required --plan-place switch, the plan writer, the three real readers.
//
//   node scripts/host-loss-capture.mjs capture --values V --files F --freeze Z --plan P --plan-place file|freeze
//        --out C --log L --network fake:<fixture id>|real --clock fixed:<UTC>|system
//        --timeout-ms N --retries N --min-interval-ms N --max-hops N --max-bytes N [--confirm-real-network yes]
//   node scripts/host-loss-capture.mjs plan --values V --files F --sources S --place file|freeze [--freeze Z] --out P
//        the plan writer (round 47): host-loss-capture-plan/1 from the frozen values and file list and a source sheet
//        (host-loss-capture-sources/1); --freeze is given with --place file only. Never overwrites.
//   node scripts/host-loss-capture.mjs rehearse        every fixture: #363 freeze -> capture (fake network) -> #363 score
//   node scripts/host-loss-capture.mjs instrument      this capture step's own two files, by sha256
//
// Every flag is required and none has a default. The real network is used only with --network real AND
// --confirm-real-network yes AND the system clock AND no input marked test_only; this build has never used it.
// It never overwrites: an existing --out or --log is refused before any request. Exit 0 done, 1 rehearsal
// mismatch, 2 refused (nothing written).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { Refused, sha256 } from "./lib/host-loss-core.mjs";
import { instrumentSha256 } from "./lib/host-loss-core.mjs";
import { runCapture, httpTransport, isUtc, writePlan, PLAN_PLACES, CAPTURE_FILES } from "./lib/host-loss-capture-core.mjs";

function args(argv, allowed) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) throw new Refused("BAD_ARGUMENT", `unexpected ${a}`);
    const k = a.slice(2);
    if (!allowed.includes(k)) throw new Refused("BAD_ARGUMENT", `unknown flag --${k}`);
    if (k in out) throw new Refused("BAD_ARGUMENT", `--${k} given twice`);
    if (i + 1 >= argv.length || argv[i + 1].startsWith("--")) throw new Refused("BAD_ARGUMENT", `--${k} needs a value`);
    out[k] = argv[++i];
  }
  return out;
}
const int = (o, k) => {
  if (o[k] == null) throw new Refused("MISSING_VALUE", `--${k} is required (no default)`);
  if (!/^(0|[1-9]\d{0,15})$/.test(o[k])) throw new Refused("WRONG_TYPE", `--${k} is a non-negative integer`);
  return Number(o[k]);
};
const ROOT = fileURLToPath(new URL("../", import.meta.url));

async function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === "instrument") {
    if (rest.length) throw new Refused("BAD_ARGUMENT", "instrument takes no argument");
    const lines = CAPTURE_FILES.map((p) => `${sha256(readFileSync(ROOT + p))}  ${p}\n`).join("");
    process.stdout.write(lines + `capture_step_sha256 ${sha256(lines)}\n`);
    return 0;
  }
  if (cmd === "rehearse") {
    if (rest.length) throw new Refused("BAD_ARGUMENT", "rehearse takes no argument");
    const { rehearse } = await import("./lib/host-loss-capture-rehearsal.mjs");
    const ins = instrumentSha256();
    const r = await rehearse(ins);
    for (const x of r.results) process.stdout.write(`${x.problems.length ? "MISMATCH" : "ok      "} ${x.id} ${x.verdict.padEnd(12)} (expected ${x.expected}) ${x.title}${x.problems.length ? "\n         " + x.problems.join("; ") : ""}\n`);
    const bad = r.results.filter((x) => x.problems.length);
    process.stdout.write(`fixtures ${r.results.length}, as expected ${r.results.length - bad.length}, mismatched ${bad.length}\n`);
    process.stdout.write(`statuses and verdicts not reached: ${r.missing.length ? r.missing.join(", ") : "none"}\n`);
    process.stdout.write(`instrument_sha256 ${ins.sha256}\ncapture_rehearsal_sha256 ${r.hash}\n`);
    return bad.length || r.missing.length ? 1 : 0;
  }
  if (cmd === "plan") {
    const o = args(rest, ["values", "files", "sources", "place", "freeze", "out"]);
    for (const k of ["values", "files", "sources", "place", "out"]) if (o[k] == null) throw new Refused("MISSING_VALUE", `--${k} is required (no default)`);
    if (!PLAN_PLACES.includes(o.place)) throw new Refused("WRONG_TYPE", "--place is file or freeze");
    if (o.place === "file" && o.freeze == null) throw new Refused("MISSING_VALUE", "--place file needs --freeze (the plan names the freeze)");
    if (existsSync(o.out)) throw new Refused("CAPTURE_EXISTS", `${o.out} exists; a plan is never overwritten`);
    const rd = (k) => { if (!existsSync(o[k])) throw new Refused("MISSING_INPUT", `--${k} ${o[k]} does not exist`); return readFileSync(o[k]); };
    const r = writePlan({ valuesBytes: rd("values"), filesBytes: rd("files"), sourcesBytes: rd("sources"), freezeBytes: o.freeze == null ? null : rd("freeze"), place: o.place });
    writeFileSync(o.out, r.bytes, { flag: "wx" });
    process.stdout.write(`plan ${o.out} capture_plan_sha256 ${r.sha256} (${Object.keys(r.plan.files).length} files, place ${o.place})\n`);
    return 0;
  }
  if (cmd === "capture") {
    const need = ["values", "files", "freeze", "plan", "plan-place", "out", "log", "network", "clock", "timeout-ms", "retries", "min-interval-ms", "max-hops", "max-bytes"];
    const o = args(rest, [...need, "confirm-real-network"]);
    for (const k of need) if (o[k] == null) throw new Refused("MISSING_VALUE", `--${k} is required (no default)`);
    if (!PLAN_PLACES.includes(o["plan-place"])) throw new Refused("WRONG_TYPE", "--plan-place is file or freeze (README C4)");
    // network
    let network, transport;
    if (o.network === "real") {
      if (o["confirm-real-network"] !== "yes") throw new Refused("REAL_NETWORK_NOT_CONFIRMED", "the real network needs --confirm-real-network yes");
      network = { kind: "real", confirmed: true };
    } else if (o.network.startsWith("fake:")) {
      if (o["confirm-real-network"] != null) throw new Refused("BAD_ARGUMENT", "--confirm-real-network is only for the real network");
      const { fixtureById, world, fakeFetch } = await import("./lib/host-loss-capture-fake-network.mjs");
      const fx = fixtureById(o.network.slice(5));
      if (!fx) throw new Refused("BAD_ARGUMENT", `no TEST-ONLY fixture ${o.network.slice(5)}`);
      network = { kind: "fake", fixture: fx.id };
      transport = httpTransport(fakeFetch(world(fx).network).fn, "fake");
    } else throw new Refused("WRONG_TYPE", "--network is fake:<fixture id> or real");
    // clock
    let clock;
    if (o.clock === "system") clock = { kind: "system" };
    else if (o.clock.startsWith("fixed:") && isUtc(o.clock.slice(6))) clock = { kind: "fixed", at: o.clock.slice(6) };
    else throw new Refused("WRONG_TYPE", "--clock is fixed:<UTC time> or system");
    const options = { timeout_ms: int(o, "timeout-ms"), retries: int(o, "retries"), min_interval_ms: int(o, "min-interval-ms"),
      max_hops: int(o, "max-hops"), max_bytes: int(o, "max-bytes"), clock, network, plan_place: o["plan-place"] };
    // never overwrite (checked before any request)
    if (resolve(o.out) === resolve(o.log)) throw new Refused("BAD_ARGUMENT", "--out and --log are two different files");
    for (const k of ["out", "log"]) if (existsSync(o[k])) throw new Refused("CAPTURE_EXISTS", `${o[k]} exists; a capture is never overwritten`);
    const inputs = {};
    for (const k of ["values", "files", "freeze", "plan"]) {
      if (!existsSync(o[k])) throw new Refused("MISSING_INPUT", `--${k} ${o[k]} does not exist`);
      inputs[k] = readFileSync(o[k]);
    }
    if (network.kind === "real") transport = httpTransport(globalThis.fetch, "real");
    const env = clock.kind === "fixed"
      ? { now: () => Date.parse(clock.at), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }
      : { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };
    const r = await runCapture(inputs, options, transport, env);
    writeFileSync(o.out, r.captureBytes, { flag: "wx" });
    writeFileSync(o.log, r.logBytes, { flag: "wx" });
    process.stdout.write(`capture ${o.out} sha256 ${sha256(r.captureBytes)} (${r.capture.copies.length} copies)\nlog ${o.log} sha256 ${sha256(r.logBytes)}\n`);
    return 0;
  }
  throw new Refused("BAD_ARGUMENT", "commands: capture | plan | rehearse | instrument");
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => {
  if (e instanceof Refused) { process.stderr.write(`REFUSED ${e.code}: ${e.detail}\n`); process.exitCode = 2; }
  else { process.stderr.write(`ERROR ${e && e.stack || e}\n`); process.exitCode = 2; }
});
