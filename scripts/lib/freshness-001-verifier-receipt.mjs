// Curator-prompted; initiated by xz; Manus (OpenAI ChatGPT; exact model identifier unavailable).
// DRAFT only. This wrapper imports registry helpers, never storage operations.
import { seal, isIntact, validateReceipt } from "../../api/_work.js";
import { draftReceiptBody } from "./freshness-001-verifier.mjs";

export function sealedFreshnessReceipt(input) {
  const { body, audit } = draftReceiptBody(input);
  const errors = validateReceipt(body);
  if (errors.length) throw new Error(`FRESHNESS_RECEIPT: ${errors.join("; ")}`);
  const receipt = seal(body);
  if (validateReceipt(receipt).length || !isIntact(receipt)) throw new Error("FRESHNESS_RECEIPT: sealing failed");
  return { receipt, audit };
}
