#!/usr/bin/env node
// The Inheritance Test — Milestone-1 CLI (TEST-ONLY, $0, no network, zero defaults).
// Antigravity (Gemini; model version not named by platform), Google; round 49 item 10B, curator-prompted; initiated by xz.
//
//   node scripts/inheritance-test.mjs instrument
//   node scripts/inheritance-test.mjs check-values <values.json>
//   node scripts/inheritance-test.mjs rehearse [--out <dir>]
//   node scripts/inheritance-test.mjs score-gate --values F --tasks F --records F --pins F --executed-at T --attempt N --spend-usd X [--allow-test-only] [--out F]
//   node scripts/inheritance-test.mjs score-run --values F --tasks F --gate-receipt F --records F --pins F --executed-at T [--allow-test-only] [--out F]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  Refused,
  canonicalJson,
  instrumentSha256,
  parseStrictJson,
  scoreGate,
  scoreRun,
  validateValues,
} from "./lib/inheritance-test-core.mjs";
import { runAllFixtures } from "./lib/inheritance-test-fixtures.mjs";

function parseArgs(argv, allowed, boolFlags = []) {
  const out = {};
  const allowSet = new Set(allowed);
  const boolSet = new Set(boolFlags);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) throw new Refused("BAD_ARGUMENT", `unexpected positional argument ${a}`);
    const k = a.slice(2);
    if (!allowSet.has(k) && !boolSet.has(k)) throw new Refused("BAD_ARGUMENT", `unknown flag --${k}`);
    if (k in out) throw new Refused("BAD_ARGUMENT", `--${k} given twice`);
    if (boolSet.has(k)) { out[k] = true; continue; }
    if (i + 1 >= argv.length) throw new Refused("BAD_ARGUMENT", `--${k} requires a value`);
    out[k] = argv[++i];
  }
  return out;
}

function needFlags(obj, keys) {
  for (const k of keys) if (obj[k] == null) throw new Refused("MISSING_VALUE", `--${k} is required (no default)`);
}

function readJsonFile(path, label) {
  return parseStrictJson(readFileSync(path), label);
}

export function main(argv = process.argv.slice(2)) {
  const [cmd, ...rest] = argv;
  if (cmd === "instrument") {
    const ins = instrumentSha256();
    process.stdout.write(`${ins.manifest}instrument_sha256 ${ins.sha256}\n`);
    return 0;
  }
  if (cmd === "check-values") {
    if (rest.length !== 1) throw new Refused("BAD_ARGUMENT", "usage: check-values <values.json>");
    const v = readJsonFile(rest[0], "values");
    const errs = validateValues(v);
    if (errs.length) {
      for (const e of errs) process.stdout.write(`${e.code}\t${e.path}\t${e.why}\n`);
      return 2;
    }
    process.stdout.write("values: every Field 5 value present and valid\n");
    return 0;
  }
  if (cmd === "rehearse") {
    const o = parseArgs(rest, ["out"]);
    const ins = instrumentSha256();
    const r = runAllFixtures(ins);
    for (const x of r.results) {
      const tag = x.problems.length ? "MISMATCH" : "ok      ";
      process.stdout.write(`${tag} ${x.id.padEnd(18)} ${`${x.receipt.verdict} (${x.receipt.step})`.padEnd(26)} ${x.title}${x.problems.length ? `\n         ${x.problems.join("; ")}` : ""}\n`);
    }
    if (o.out) {
      mkdirSync(o.out, { recursive: true });
      for (const x of r.results) writeFileSync(join(o.out, `${x.id}.receipt.json`), canonicalJson(x.receipt));
    }
    const mismatched = r.results.filter((x) => x.problems.length).length;
    process.stdout.write(`scenarios ${r.results.length}, as expected ${r.results.length - mismatched}, mismatched ${mismatched}\n`);
    process.stdout.write(`instrument_sha256 ${r.instrument_sha256}\n`);
    process.stdout.write(`rehearsal_sha256 ${r.rehearsal_sha256}\n`);
    return mismatched === 0 ? 0 : 1;
  }
  if (cmd === "score-gate") {
    const o = parseArgs(rest, ["values", "tasks", "records", "pins", "executed-at", "attempt", "spend-usd", "out"], ["allow-test-only"]);
    needFlags(o, ["values", "tasks", "records", "pins", "executed-at", "attempt", "spend-usd"]);
    if (!/^[1-9]\d*$/.test(o.attempt)) throw new Refused("WRONG_TYPE", "--attempt must be a positive integer");
    const spend = Number(o["spend-usd"]);
    if (!/^\d+(\.\d+)?$/.test(o["spend-usd"]) || !Number.isFinite(spend)) throw new Refused("WRONG_TYPE", "--spend-usd must be a finite nonnegative number");
    const receipt = scoreGate({
      values: readJsonFile(o.values, "values"),
      taskManifest: readJsonFile(o.tasks, "tasks"),
      gateRecords: readJsonFile(o.records, "records"),
      pins: readJsonFile(o.pins, "pins"),
      executedAt: o["executed-at"],
      attempt: Number(o.attempt),
      spendSoFarUsd: spend,
      allowTestOnly: Boolean(o["allow-test-only"]),
    });
    const out = canonicalJson(receipt);
    if (o.out) writeFileSync(o.out, out);
    else process.stdout.write(out);
    return receipt.verdict === "GATE_PASS" ? 0 : 2;
  }
  if (cmd === "score-run") {
    const o = parseArgs(rest, ["values", "tasks", "gate-receipt", "records", "pins", "executed-at", "out"], ["allow-test-only"]);
    needFlags(o, ["values", "tasks", "gate-receipt", "records", "pins", "executed-at"]);
    const receipt = scoreRun({
      values: readJsonFile(o.values, "values"),
      taskManifest: readJsonFile(o.tasks, "tasks"),
      gateReceipt: readJsonFile(o["gate-receipt"], "gate-receipt"),
      runRecords: readJsonFile(o.records, "records"),
      pins: readJsonFile(o.pins, "pins"),
      executedAt: o["executed-at"],
      allowTestOnly: Boolean(o["allow-test-only"]),
    });
    const out = canonicalJson(receipt);
    if (o.out) writeFileSync(o.out, out);
    else process.stdout.write(out);
    return receipt.verdict === "INCONCLUSIVE" ? 2 : 0;
  }
  throw new Refused("BAD_ARGUMENT", "usage: instrument | check-values | rehearse | score-gate | score-run");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = main();
  } catch (e) {
    process.stderr.write(`${e instanceof Refused ? e.message : e.stack || e.message}\n`);
    process.exitCode = 2;
  }
}
