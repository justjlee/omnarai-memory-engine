// Curator-prompted; initiated by xz. Manus (model not named by the platform).
import { verifySensitivity, strictJSON, hash } from "./freshness-001-sensitivity.mjs";
import { sealedFreshnessReceipt } from "./freshness-001-verifier-receipt.mjs";
import { seal, isIntact, validateReceipt } from "../../api/_work.js";
/** Same required receipt inputs as main, plus raw generator inputs. No curator defaults. */
export function sealedFreshnessReceiptFromRaw(input) {
  const built = verifySensitivity(input, input.sensitivityBytes);
  const policy = strictJSON(input.policyBytes, "receipt policy");
  if (policy.decision_timing !== "before-study-day")
    throw new Error("FRESHNESS_SENSITIVITY: raw receipt requires the M1 claim's before-study-day policy");
  for (const archive of [input.policyArchive, input.runBindingArchive])
    if (typeof archive?.reference === "string" && /^TEST-ONLY/i.test(archive.reference.trim()))
      throw new Error("FRESHNESS_SENSITIVITY: TEST-ONLY receipt archive refused");
  const binding = strictJSON(input.runBindingBytes, "receipt run binding");
  const expected = strictJSON(built.runBindingBytes);
  if (binding.schema !== expected.schema || binding.results_sha256 !== expected.results_sha256 ||
      binding.pin?.kind !== expected.pin.kind || binding.pin?.value !== expected.pin.value)
    throw new Error("FRESHNESS_SENSITIVITY: receipt binding differs from raw-checked registered run pin");
  const output = sealedFreshnessReceipt(input);
  const selected = new Set(output.audit.selected);
  const cells = output.audit.cells.map(c => `${c.cell}=${c.observed}>${policy.verdict_results[c.observed]}/${selected.has(c.cell) ? (c.stable ? policy.verdict_results[c.observed] : "inconclusive") : "not-selected"}`);
  const note = `Raw reconstruction ${hash(built.provenanceBytes)}. All 8 cells, observed>policy-map/selected-effective: ${cells.join("; ")}. Incomplete or suspect-instrument gates still force the whole receipt inconclusive. Synthetic fabrication and origin are not authenticated.`;
  const { integrity, ...body } = output.receipt;
  const reps = built.duplicateKeyReplies;
  const replies = new Set(reps.map(x => `${x.comparison}/${x.qid}/${x.consumer}/${x.judge}`)).size;
  const dupNote = `Duplicate-key rule ${input.duplicateKeyRule} (DL-0116): ${reps.length} repeated key${reps.length === 1 ? "" : "s"} with an identical value, in ${replies} judge repl${replies === 1 ? "y" : "ies"}, accepted${reps.length ? `: ${reps.map(x => `${x.comparison}/${x.qid}/${x.consumer}/${x.judge} "${x.key}"`).join("; ")}` : ""}.`;
  body.limitations = [...body.limitations, note, dupNote];
  const errors = validateReceipt(body);
  if (errors.length) throw new Error(`FRESHNESS_SENSITIVITY: ${errors.join("; ")}`);
  const receipt = seal(body);
  if (validateReceipt(receipt).length || !isIntact(receipt)) throw new Error("FRESHNESS_SENSITIVITY: raw receipt sealing failed");
  return { ...output, receipt, sensitivityProvenanceBytes: built.provenanceBytes };
}
