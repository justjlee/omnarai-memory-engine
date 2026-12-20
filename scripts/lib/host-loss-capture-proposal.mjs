// Host loss capture step: TEST-ONLY check of NOTE N47-1 (round 47 item 8A). The curator chose the "freeze" place for
// the capture plan (DL-0135 decision 4: "frozen at milestone 1 beside the values and named in the freeze"), but #370's
// host-loss-freeze/1 has no field that names a plan, and its score answers FREEZE_MISMATCH to any freeze key it does
// not know. This module applies the smallest change that would let #370's freeze name the plan to a TEMPORARY COPY of
// #370's two instrument files (never to the files in this repository, whose instrument_sha256 stays 5d4bcc4c...), and
// runs every capture fixture in --plan-place freeze through that patched score. It is evidence for #370's builder,
// not a change to #370. The same change, as a diff, is research/open-work/host-loss-001/capture/proposals/N47-1.patch.
// Claude Duet (Anthropic, Claude), 20 Dec 2026, round 47 item 8A; curator-prompted; initiated by xz.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runCapture, httpTransport } from "./host-loss-capture-core.mjs";
import { world, rawPlan, fakeFetch, CLOCK, FROZEN_AT, EXECUTED_AT } from "./host-loss-capture-fake-network.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
// Each edit: [file, exact text in #370, replacement]. Each must match exactly once.
export const N47_1_EDITS = Object.freeze([
  ["scripts/lib/host-loss-core.mjs",
    'Object.keys(freeze).every((k) => ["format", "test_only", "frozen_at", "values_sha256", "file_list_sha256", "instrument_sha256"].includes(k))',
    'Object.keys(freeze).every((k) => ["format", "test_only", "frozen_at", "values_sha256", "file_list_sha256", "instrument_sha256", "capture_plan_sha256"].includes(k))\n    && (!Object.hasOwn(freeze, "capture_plan_sha256") || (typeof freeze.capture_plan_sha256 === "string" && HEX64.test(freeze.capture_plan_sha256)))'],
  ["scripts/lib/host-loss-core.mjs",
    "export function freezeRecord({ valuesBytes, filesBytes, frozenAt, instrument, testOnly }) {",
    "export function freezeRecord({ valuesBytes, filesBytes, frozenAt, instrument, testOnly, capturePlanBytes }) {"],
  ["scripts/lib/host-loss-core.mjs",
    "  if (testOnly) r.test_only = true;\n  return canonicalJson(r);",
    "  if (capturePlanBytes != null) r.capture_plan_sha256 = sha256(capturePlanBytes);\n  if (testOnly) r.test_only = true;\n  return canonicalJson(r);"],
  ["scripts/host-loss-001.mjs",
    '    const o = args(rest, ["values", "files", "frozen-at", "out"]);\n    required(o, ["values", "files", "frozen-at", "out"]);',
    '    const o = args(rest, ["values", "files", "frozen-at", "capture-plan", "out"]);\n    required(o, ["values", "files", "frozen-at", "capture-plan", "out"]);'],
  ["scripts/host-loss-001.mjs",
    "    writeFileSync(o.out, freezeRecord({ valuesBytes, filesBytes, frozenAt: o[\"frozen-at\"], instrument: instrumentSha256(), testOnly: false }));",
    "    writeFileSync(o.out, freezeRecord({ valuesBytes, filesBytes, frozenAt: o[\"frozen-at\"], instrument: instrumentSha256(), testOnly: false, capturePlanBytes: readFileSync(o[\"capture-plan\"]) }));"],
]);
export function applyN47_1(texts) {
  const out = { ...texts };
  for (const [f, a, b] of N47_1_EDITS) {
    const n = out[f].split(a).length - 1;
    if (n !== 1) throw new Error(`N47-1: expected one match in ${f}, found ${n}`);
    out[f] = out[f].replace(a, b);
  }
  return out;
}
// Write the patched copy under dir/scripts and import it.
export async function patchedInstrument(dir) {
  const files = ["scripts/lib/host-loss-core.mjs", "scripts/host-loss-001.mjs"];
  const texts = Object.fromEntries(files.map((f) => [f, readFileSync(join(ROOT, f), "utf8")]));
  const patched = applyN47_1(texts);
  mkdirSync(join(dir, "scripts/lib"), { recursive: true });
  for (const f of files) writeFileSync(join(dir, f), patched[f]);
  const core = await import(pathToFileURL(join(dir, "scripts/lib/host-loss-core.mjs")).href);
  return { core, ins: core.instrumentSha256(), dir };
}
const B = (s) => Buffer.from(s, "utf8");
// One fixture with the plan in the freeze: plan (place freeze) -> patched freeze naming it -> capture -> patched score.
export async function runFixtureFreezePlace(fx, { core, ins }) {
  const c = world(fx);
  const values = B(core.canonicalJson(c.values)), files = B(core.canonicalJson(c.files));
  const plan = B(core.canonicalJson(rawPlan(c, { values: core.sha256(values), files: core.sha256(files) }, "freeze")));
  const freeze = B(core.freezeRecord({ valuesBytes: values, filesBytes: files, frozenAt: FROZEN_AT, instrument: ins, testOnly: false, capturePlanBytes: plan }));
  const ff = fakeFetch(c.network);
  const options = { ...c.options, clock: { kind: "fixed", at: CLOCK }, network: { kind: "fake", fixture: fx.id }, plan_place: "freeze" };
  const env = { now: () => Date.parse(CLOCK), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };
  const cap = await runCapture({ values, files, freeze, plan }, options, httpTransport(ff.fn, "fake"), env);
  const receipt = core.scoreRun({ values, files, freeze, capture: cap.captureBytes }, { executed_at: EXECUTED_AT, attempt: 1, real_path: true }, { instrument: ins });
  return { c, inputs: { values, files, freeze, plan }, cap, receipt, calls: ff.calls };
}
