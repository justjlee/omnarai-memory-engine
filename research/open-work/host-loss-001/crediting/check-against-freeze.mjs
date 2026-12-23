// Round 48 item 9A (Claude chat, Anthropic, Claude Opus 5.5; 20 Dec 2026; curator-prompted; initiated by xz). TEST-ONLY,
// $0, offline. The converter against the FROZEN instrument (#376 at e95dcb3, instrument_sha256 fe52cef3…): SYNTHETIC
// real-shaped HL-F01, HL-F02 and HL-F07 scored by that instrument with a freeze that names its capture plan (N47-1) and
// a capture log run from plan place "freeze". Expected: pass, fail, INCONCLUSIVE refused; the same files with this
// branch's instrument (bce07fd) refused INSTRUMENT_MISMATCH.
//   git worktree add /tmp/fz e95dcb32a3c266be5944f18d04fc047dea47a21b
//   node research/open-work/host-loss-001/crediting/check-against-freeze.mjs /tmp/fz
import { loadInstrument } from "../../../../scripts/lib/host-loss-crediting-instrument.mjs";
import { realShaped, logFor, pinsFor } from "../../../../scripts/lib/host-loss-crediting-fixtures.mjs";
import { hostLossReceipt, checkHostLossRun } from "../../../../scripts/lib/host-loss-crediting.mjs";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, resolve } from "node:path";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const local = await loadInstrument(fileURLToPath(new URL("../../../../", import.meta.url)));
const root = process.argv[2];
if (!root) { console.error("usage: node research/open-work/host-loss-001/crediting/check-against-freeze.mjs <checkout of e95dcb3 (the milestone-1 freeze)>"); process.exit(2); }
const fz = await loadInstrument(root);
console.log("frozen instrument (e95dcb3)", fz.sha256);
const core = await import(pathToFileURL(join(resolve(root), "scripts/lib/host-loss-core.mjs")).href);
for (const id of ["HL-F01", "HL-F02", "HL-F07"]) {
  const base = realShaped(id, local);
  const plan = Buffer.from("SYNTHETIC capture plan\n");
  const freeze = Buffer.from(core.freezeRecord({ valuesBytes: base.values, filesBytes: base.files, frozenAt: "2027-01-04T00:00:00Z", instrument: fz, testOnly: false, capturePlanBytes: plan }));
  const cap = JSON.parse(base.capture); cap.freeze_sha256 = sha(freeze);
  const capture = Buffer.from(core.canonicalJson(cap));
  const receipt = Buffer.from(core.canonicalJson(core.scoreRun({ values: base.values, files: base.files, freeze, capture }, { executed_at: "2027-01-10T00:00:00Z", attempt: 1, real_path: true }, { instrument: fz })));
  const log0 = JSON.parse(logFor({ id, valuesBytes: base.values, filesBytes: base.files, freezeBytes: freeze, captureBytes: capture, real: true }));
  log0.plan_place = "freeze"; log0.inputs.plan_sha256 = sha(plan);
  const log = Buffer.from(core.canonicalJson(log0));
  const pins = pinsFor({ freezeBytes: freeze, captureBytes: capture, logBytes: log, instrument: fz, real: true });
  const input = { receiptBytes: receipt, valuesBytes: base.values, filesBytes: base.files, freezeBytes: freeze, captureBytes: capture, logBytes: log, pinsBytes: pins, instrument: fz };
  try { const r = hostLossReceipt({ ...input, subject: { claim_event_id: "OMN-WE-1799100000000-0c1a1a00", footprint_id: "OMN-FP-1799100000000-0f0f0f00", content_sha256: sha("c") }, id: "OMN-VR-1799100000001-00000001", executedAt: "2027-01-21T00:00:00.000Z" }); console.log(id, "freeze names plan", JSON.parse(freeze).capture_plan_sha256.slice(0,12), "->", r.result); }
  catch (e) { console.log(id, "->", e.code); }
  try { checkHostLossRun({ ...input, instrument: local }); } catch (e) { console.log("  same files, bce07fd's instrument:", e.code); }
}
