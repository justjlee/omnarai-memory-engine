// Relay audit: the sealed receipt for milestone 3 (verifier relay-audit-001). DRAFT, NOT REGISTERED (DL-0072).
// This wrapper recomputes the practice scores by re-execution, builds the pure receipt body, validates and seals it
// with the registry's own helpers. It imports no storage operation: recording a receipt stays the curator's step.
import { seal, isIntact, validateReceipt } from "../../api/_work.js";
import { draftReceiptBody } from "./relay-audit-verifier.mjs";
import { scorePractice } from "./relay-audit-run.mjs";

export function sealedRelayAuditReceipt({ registrationBytes, runLogBytes, practice, rehearsal, id, executedAt }) {
  const { practiceScores, practiceK } = scorePractice({ registrationBytes, runLogBytes, practice });
  const { body, audit } = draftReceiptBody({ registrationBytes, runLogBytes, practiceScores, practiceK, rehearsal, id, executedAt });
  const errors = validateReceipt(body);
  if (errors.length) throw new Error(`RELAY_AUDIT_RECEIPT: ${errors.join("; ")}`);
  const receipt = seal(body);
  if (validateReceipt(receipt).length || !isIntact(receipt)) throw new Error("RELAY_AUDIT_RECEIPT: sealing failed");
  return { receipt, audit };
}
