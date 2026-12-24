// Relay check 001: run both reads on the frozen fixtures and write the local receipt.
//   node --import ./scripts/lib/register-mem-blob.mjs research/relay-check-001/run.mjs [--write]
// $0. No network, no model calls, no production writes. --write saves receipts/RELAY-CHECK-001.receipt.json.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { HERE, loadCase, fixtureFetcher, coldRead, receiptRead, overstatements } from "./lib/relay-check.mjs";
import { isDeepStrictEqual } from "node:util";

const caseSpec = loadCase();
const executedAt = process.env.RELAY_CHECK_EXECUTED_AT || new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const r1 = await coldRead({ fetcher: fixtureFetcher(), caseSpec, executedAt });
if (!r1.completed) { console.log(JSON.stringify(r1, null, 2)); process.exit(1); }
const r2 = await receiptRead({ receipt: r1.receipt, fetcher: fixtureFetcher() });

const same = isDeepStrictEqual(r1.status, r2.status) && r2.problems.length === 0;
const out = {
  read_1: { completed: r1.completed, source_lookups: r1.lookups.length, lookups: r1.lookups, prefix: r1.prefix, overstatements: overstatements(r1.status) },
  read_2: { completed: r2.problems.length === 0, source_lookups: r2.lookups.length, problems: r2.problems, observed_matches_receipt: r2.observed_matches_receipt, overstatements: overstatements(r2.status) },
  same_scoped_status: same,
  checks: r1.status.checks.map((c) => ({ id: c.id, verdict: c.verdict, expected_before_run: r1.receipt.checks.find((x) => x.id === c.id).expected_before_run })),
  receipt_sha256: r1.receipt.integrity.content_sha256,
};
console.log(JSON.stringify(out, null, 2));
if (process.argv.includes("--write")) {
  const p = join(HERE, "receipts", "RELAY-CHECK-001.receipt.json");
  writeFileSync(p, JSON.stringify(r1.receipt, null, 2) + "\n");
  writeFileSync(join(HERE, "receipts", "RUN-OUTPUT.json"), JSON.stringify(out, null, 2) + "\n");
  console.log(`wrote ${p}`);
}
process.exit(same ? 0 : 1);
