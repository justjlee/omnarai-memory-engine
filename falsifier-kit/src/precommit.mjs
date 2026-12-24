/**
 * precommit.mjs — hash-frozen falsifier pre-commitment and verification.
 *
 * Extracted from Omnarai `governance/code/precommit.mjs` (2026-10-14).
 * Rule: SHA-256 is computed over the exact UTF-8 bytes of `falsifier_text`,
 * with no trimming or normalization. What is hashed is what is stored.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function sha256Utf8(text) {
  if (typeof text !== "string") {
    throw new TypeError("falsifier text must be a string");
  }
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * Create a pre-commitment record for a falsifier before running any model calls.
 * Refuses empty or whitespace-only falsifiers.
 */
export function createPrecommitment({ claimId, frozenBy, falsifierText, context = "", frozenAt = new Date().toISOString() }) {
  if (!claimId || typeof claimId !== "string") {
    throw new Error("claimId is required");
  }
  if (!frozenBy || typeof frozenBy !== "string") {
    throw new Error("frozenBy is required");
  }
  if (typeof falsifierText !== "string" || !falsifierText.trim()) {
    throw new Error("falsifierText is empty — a falsifier that says nothing commits to nothing");
  }
  return {
    schema: "omnarai-precommit/1.0",
    claim_id: claimId,
    falsifier_text: falsifierText,
    sha256: sha256Utf8(falsifierText),
    frozen_at: frozenAt,
    frozen_by: frozenBy,
    context,
  };
}

/**
 * Verify a pre-commitment record (or raw text against an expected SHA-256).
 */
export function verifyPrecommitment(recordOrText, expectedSha = null) {
  if (typeof recordOrText === "string") {
    if (typeof expectedSha !== "string" || !expectedSha) {
      throw new Error("expectedSha is required when verifying raw text");
    }
    const actual = sha256Utf8(recordOrText);
    return {
      ok: actual === expectedSha,
      expected: expectedSha,
      actual,
    };
  }
  if (!recordOrText || typeof recordOrText.falsifier_text !== "string" || typeof recordOrText.sha256 !== "string") {
    throw new Error("record must include string falsifier_text and sha256");
  }
  const actual = sha256Utf8(recordOrText.falsifier_text);
  return {
    ok: actual === recordOrText.sha256,
    claim_id: recordOrText.claim_id ?? null,
    frozen_at: recordOrText.frozen_at ?? null,
    frozen_by: recordOrText.frozen_by ?? null,
    expected: recordOrText.sha256,
    actual,
  };
}

/**
 * Persist a pre-commitment record to disk and return git pinning commands.
 */
export function writePrecommitment(record, outRoot = "precommitments") {
  const dir = join(outRoot, record.claim_id);
  mkdirSync(dir, { recursive: true });
  const fileName = `${record.frozen_at.replace(/[:.]/g, "-")}.json`;
  const filePath = join(dir, fileName);
  writeFileSync(filePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
  const datePart = record.frozen_at.slice(0, 10).replaceAll("-", "");
  const tag = `precommit/${record.claim_id}/${datePart}`;
  return {
    filePath,
    tag,
    gitCommands: [
      `git add ${filePath}`,
      `git commit -m "precommit: ${record.claim_id} falsifier frozen ${record.frozen_at.slice(0, 10)}"`,
      `git tag ${tag}`,
    ],
  };
}

export function readPrecommitment(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}
