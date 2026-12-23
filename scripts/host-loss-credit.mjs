#!/usr/bin/env node
// Host loss, milestone 2: the crediting path's CLI (scripts/lib/host-loss-crediting.mjs). TEST-ONLY build, $0, offline:
// no network, no model, no key; it reads files and writes one receipt file. It never records anything: record-receipt
// (scripts/open-work-curator.mjs) does that, on the curator's word.
// Claude chat (Anthropic, Claude Opus 5.5), 20 Dec 2026, round 48 item 9A; curator-prompted; initiated by xz.
//
//   node scripts/host-loss-credit.mjs code
//        the converter's code hash (sha256 of scripts/lib/host-loss-crediting.mjs), recorded with the registration
//   node scripts/host-loss-credit.mjs check   <INPUTS>
//        every check, nothing written: prints the answer (pass or fail) or the refusal
//   node scripts/host-loss-credit.mjs convert <INPUTS> --subject <claim-subject.json> --out <receipt.json>
//        [--receipt-id OMN-VR-… --executed-at <UTC>]   (both or neither; neither: minted from the clock, as rr-receipt does)
// <INPUTS>, every one required (no default): --receipt <the score command's stdout, byte for byte> --values V --files F
//   --freeze Z --capture C --log L --pins P --instrument-root <checkout of the frozen instrument commit>
//   and, for attempt 2 only, --predecessor <the attempt-1 receipt>. --allow-test-only: rehearsals on a local engine only.
// Exit 0 done; 2 refused (nothing written).
import { readFileSync, writeFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { checkHostLossRun, hostLossReceipt, HOST_LOSS_VERIFIER } from "./lib/host-loss-crediting.mjs";
import { loadInstrument } from "./lib/host-loss-crediting-instrument.mjs";
import { mintReceiptId } from "../api/_work.js";
import { parseStrictJson } from "./lib/host-loss-core.mjs";

const refuse = (code, msg) => { const e = new Error(`${code}: ${msg}`); e.code = code; throw e; };
const INPUTS = ["receipt", "values", "files", "freeze", "capture", "log", "pins", "instrument-root"];
function args(argv, allowed, flags) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) refuse("BAD_ARGUMENT", `unexpected ${a}`);
    const k = a.slice(2);
    if (flags.includes(k)) { if (k in o) refuse("BAD_ARGUMENT", `--${k} given twice`); o[k] = true; continue; }
    if (!allowed.includes(k)) refuse("BAD_ARGUMENT", `unknown flag --${k}`);
    if (k in o) refuse("BAD_ARGUMENT", `--${k} given twice`);
    if (i + 1 >= argv.length || argv[i + 1].startsWith("--")) refuse("BAD_ARGUMENT", `--${k} needs a value`);
    o[k] = argv[++i];
  }
  return o;
}
async function inputs(o) {
  for (const k of INPUTS) if (o[k] == null) refuse("MISSING_INPUT", `--${k} is required (no default)`);
  const rd = (k) => readFileSync(o[k]);
  return { receiptBytes: rd("receipt"), valuesBytes: rd("values"), filesBytes: rd("files"), freezeBytes: rd("freeze"), captureBytes: rd("capture"), logBytes: rd("log"), pinsBytes: rd("pins"), predecessorBytes: o.predecessor ? rd("predecessor") : null, instrument: await loadInstrument(o["instrument-root"]), allowTestOnly: o["allow-test-only"] === true };
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === "code") {
    if (rest.length) refuse("BAD_ARGUMENT", "code takes no arguments");
    const p = fileURLToPath(new URL("./lib/host-loss-crediting.mjs", import.meta.url));
    process.stdout.write(`${createHash("sha256").update(readFileSync(p)).digest("hex")}  scripts/lib/host-loss-crediting.mjs\nverifier ${HOST_LOSS_VERIFIER.id} ${HOST_LOSS_VERIFIER.method.name} ${HOST_LOSS_VERIFIER.method.version}\n`);
    return 0;
  }
  if (cmd === "check") {
    const o = args(rest, [...INPUTS, "predecessor"], ["allow-test-only"]);
    const c = checkHostLossRun(await inputs(o));
    process.stdout.write(`${c.testOnly ? "TEST-ONLY " : ""}answer ${c.answer} (instrument ${c.receipt.verdict}, attempt ${c.receipt.attempt}); rows ${c.counts.eligible_rows}, recovered ${c.counts.recovered}, lost ${c.counts.lost}; ${c.floor.detail}\n`);
    process.stdout.write(`instrument receipt ${c.hashes.receipt}\nre-scored byte for byte with instrument ${c.pins.instrument_sha256}\n`);
    return 0;
  }
  if (cmd === "convert") {
    const o = args(rest, [...INPUTS, "predecessor", "subject", "out", "receipt-id", "executed-at"], ["allow-test-only"]);
    for (const k of ["subject", "out"]) if (o[k] == null) refuse("MISSING_INPUT", `--${k} is required (no default)`);
    if ((o["receipt-id"] == null) !== (o["executed-at"] == null)) refuse("BAD_ARGUMENT", "--receipt-id and --executed-at go together (both or neither)");
    const input = await inputs(o);
    const subject = parseStrictJson(readFileSync(o.subject), "the subject");
    const now = Date.now();
    const id = o["receipt-id"] ?? mintReceiptId(now, randomBytes(4));
    const executedAt = o["executed-at"] ?? new Date(now).toISOString();
    const receipt = hostLossReceipt({ ...input, subject, id, executedAt });
    writeFileSync(o.out, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" });
    process.stdout.write(`${receipt.result} receipt ${receipt.id} on ${subject.claim_event_id} written to ${o.out} (nothing recorded: record-receipt next)\n`);
    if (receipt.result === "fail") process.stdout.write("NOTE: a fail receipt refutes the claim it sits on. Under the curator's option (b) milestone 2's accepting review goes on the operator's SECOND live claim, never on this one; before or after this receipt (crediting README, the run-day order, step 7).\n");
    return 0;
  }
  refuse("BAD_ARGUMENT", "commands: code | check | convert");
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => {
  process.stderr.write(`REFUSED ${e.code || "ERROR"}: ${e.code ? e.message.replace(/^[A-Z_]+: /, "") : e.stack || e}\n`);
  process.exitCode = 2;
});
