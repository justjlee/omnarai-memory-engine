// Regression (round 31 9A B1, DL-0114): the frozen checker must accept the frozen comparison rule on the REAL path.
// At 4d45e1f the rule's key "curator_values" was refused ("unknown field"), which would halt milestone 3's run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { validateRules } from "./receipt-replay-check.mjs";

const RULE = "research/open-work/receipt-replay/comparison-rule.json";
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

test("RR-RR1 the frozen rule passes the frozen checker's real-path validation", () => {
  assert.doesNotThrow(() => validateRules(JSON.parse(readFileSync(RULE, "utf8")), { testOnly: false }));
});

test("RR-RR2 pins: checker unchanged (DL-0113), rule at its DL-0114 hash", () => {
  assert.equal(sha("scripts/receipt-replay-check.mjs"), "a21c97792b1a7a2f3224cf4601fcba9d6d77251500062c00c098185126b96465");
  assert.equal(sha("research/open-work/receipt-replay/sample-2026-12-12.jsonl"), "6388288d1596a37e698d8a74828d13ce5a83d50ce816f20388cb3eed3fb0d139");
  assert.equal(sha(RULE), "c2770dcd927783285698cfaa61a38abee9a3bf65b3bc3ca86ebf610b95214385");
});
