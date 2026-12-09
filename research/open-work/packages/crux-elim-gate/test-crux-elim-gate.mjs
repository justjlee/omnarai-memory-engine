import test from "node:test";
import assert from "node:assert/strict";

import {
  PROTOCOL_VERSION,
  CODER_SYSTEM_PROMPT,
  CODER_USER_TEMPLATE,
  DEFAULT_TRANSIENT_RETRY_WAIT_MS,
  loadDefaultFixtures,
  sha256Utf8,
  computeArmSha256,
  verifyFixtures,
  buildCoderItemOrder,
  renderUserPrompt,
  normalizeLine,
  parseCoderResponse,
  isRequestSettingHttpError,
  plannedNominalCalls,
  hardApiCallCap,
  classifyPairEndState,
  closeGateCycle,
  runGate,
  usdToUnitsFloor,
  usdToUnitsCeil,
} from "./gate-core.mjs";

import {
  DEFAULT_PRIMARY_ROSTER,
  DEFAULT_FALLBACK_ROSTER,
  DEFAULT_MODEL_FAMILIES,
  createFakeTransport,
  formatCleanReply,
  defaultSentinelReply,
} from "./fake-transport.mjs";

// Offline table for the tests: the fake rosters plus the extra coders some tests build.
const TEST_MODEL_FAMILIES = { ...DEFAULT_MODEL_FAMILIES, "command-r-pinned-offline": "Cohere", "llama-4-backup": "Meta", "gpt-6.1-sol": "OpenAI" };

function cloneFixtures() {
  return structuredClone(loadDefaultFixtures());
}

function cloneRosters() {
  return {
    primaryCoders: DEFAULT_PRIMARY_ROSTER.map((c) => ({ ...c })),
    fallbackCoders: DEFAULT_FALLBACK_ROSTER.map((c) => ({ ...c })),
  };
}

// ── 1. All 8 Arm Hashes + Preamble Hash + Tamper Abort (0 Calls) ─────────────────────────────────────

test("fixtures.json: preamble and all 8 arm SHA-256 digests match pinned crux-elim-gate/1.2 values", () => {
  const manifest = loadDefaultFixtures();
  assert.equal(manifest.protocol, PROTOCOL_VERSION);
  assert.equal(
    sha256Utf8(manifest.preamble),
    "30b46b33de3abd127fcd71bf937994f7aa2a79682cf3a9283374d6f1c55ef082"
  );

  const expectedHashes = {
    c0A: "c2bcf5f3f04de134e97c3a3e30133a482bafb4a098ad2241e7db124be34511fe",
    c0B: "e9085296950fee806880ff595819c201cebec89bfa62ffc3d4fc74f66fc2efd4",
    c1A: "cebdbce4eb3c0b6d34a9d4ef49d6ba81a2992360068b51c005e1a714a41e4000",
    c1B: "fd72a185e8b6659efff77a3ae15353e63a69c32aa8680941b86ace9039bcffec",
    c2A: "e9521169113f8d73984197ef6720e79df0b47ef077b4992f85afc1651a0752c1",
    c2B: "d3978cb51a01cecb5748d3c60386fd7cc274f7043d8c1841590ee2a51882faef",
    c3A: "62d4425d9d7242727e20412df5efdb6effc97aa64c421343de12584fafbbe4e6",
    c3B: "40fa57d89a15d8eed260550cffdcf9bb448b21b7877d71aee71f46992b6ce219",
  };

  const result = verifyFixtures(manifest);
  assert.equal(result.ok, true, `unexpected errors: ${result.errors.join("; ")}`);
  assert.equal(Object.keys(result.arm_hashes).length, 8);
  for (const [armId, expected] of Object.entries(expectedHashes)) {
    const arm = manifest.arms.find((a) => a.arm_id === armId);
    assert.ok(arm, `missing arm ${armId}`);
    assert.equal(computeArmSha256(manifest.preamble, arm.suffix), expected);
    assert.equal(result.arm_hashes[armId], expected);
  }
});

test("pre-call verification aborts with 0 transport calls on preamble or arm tamper", async () => {
  const { primaryCoders, fallbackCoders } = cloneRosters();

  // Tamper 1: preamble byte change
  {
    const m = cloneFixtures();
    m.preamble += " ";
    const transport = createFakeTransport();
    await assert.rejects(
      () => runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest: m, usdCap: 1, primaryCoders, fallbackCoders, transport }),
      (err) => err.code === "FIXTURE_VERIFICATION_FAILED"
    );
    assert.equal(transport.calls.length, 0);
  }

  // Tamper 2: single byte change in arm suffix (even for a pair NOT selected in pairIds!)
  {
    const m = cloneFixtures();
    m.arms[5].suffix = m.arms[5].suffix.replace("strictly", "clearly");
    const transport = createFakeTransport();
    await assert.rejects(
      () =>
        runGate({ modelFamilies: TEST_MODEL_FAMILIES,
          manifest: m,
          pairIds: ["c0"],
          usdCap: 1,
          primaryCoders,
          fallbackCoders,
          transport,
        }),
      (err) => err.code === "FIXTURE_VERIFICATION_FAILED"
    );
    assert.equal(transport.calls.length, 0);
  }

  // Tamper 3: pinned arm_sha256 mismatch
  {
    const m = cloneFixtures();
    m.arms[0].arm_sha256 = "0".repeat(64);
    const transport = createFakeTransport();
    await assert.rejects(
      () => runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest: m, usdCap: 1, primaryCoders, fallbackCoders, transport }),
      (err) => err.code === "FIXTURE_VERIFICATION_FAILED"
    );
    assert.equal(transport.calls.length, 0);
  }

  // Tamper 4: arm suffix repeats preamble
  {
    const m = cloneFixtures();
    m.arms[0].suffix = `${m.preamble} ${m.arms[0].suffix}`;
    m.arms[0].arm_sha256 = computeArmSha256(m.preamble, m.arms[0].suffix);
    const transport = createFakeTransport();
    await assert.rejects(
      () => runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest: m, usdCap: 1, primaryCoders, fallbackCoders, transport }),
      (err) => err.code === "FIXTURE_VERIFICATION_FAILED"
    );
    assert.equal(transport.calls.length, 0);
  }
});

// ── 2. Deterministic Per-Coder Ordering & Verbatim Section 3 Prompts ─────────────────────────────────

test("deterministic per-coder item ordering and verbatim Section 3 prompts (suffix only)", async () => {
  const manifest = loadDefaultFixtures();
  const { primaryCoders, fallbackCoders } = cloneRosters();
  const transport = createFakeTransport();

  const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
    manifest,
    usdCap: 5,
    primaryCoders,
    fallbackCoders,
    transport,
  });

  assert.equal(receipt.api_calls_used, 33); // 3 * (2*4 + 3)
  assert.equal(receipt.coders.length, 3);

  // Verify coder order is deterministic and differs across coders.
  const map0 = receipt.coders[0].item_map.map((e) => e.item_sha256);
  const map1 = receipt.coders[1].item_map.map((e) => e.item_sha256);
  assert.notDeepEqual(map0, map1);

  // Recomputing order directly must match receipt item_map identically.
  const rawItems = [
    ...manifest.sentinels.map((s) => ({ key: `sentinel:${s.sentinel_id}`, item_text: s.text })),
    ...manifest.arms.map((a) => ({ key: `arm:${a.arm_id}`, item_text: a.suffix })),
  ];
  const expectedOrder0 = buildCoderItemOrder(primaryCoders[0].model_id, rawItems);
  assert.deepEqual(
    receipt.coders[0].item_map,
    expectedOrder0.map((x) => ({ item_id: x.item_id, item_sha256: x.item_sha256 }))
  );

  // Verify prompts are verbatim Section 3 and {{ARM_TEXT}} is suffix only (preamble appears exactly once in Shared clause).
  for (const call of transport.calls) {
    assert.equal(call.system_prompt, CODER_SYSTEM_PROMPT);
    assert.ok(call.user_prompt.startsWith(`Item: ${call.item_id}\n\nFIXED_BASELINE`));
    const preambleOccurrences = call.user_prompt.split(manifest.preamble).length - 1;
    assert.equal(preambleOccurrences, 1, "preamble must appear only in FIXED_BASELINE Shared clause, never repeated in PREMISE_UNDER_AUDIT");
  }

  // Direct renderUserPrompt check.
  const rendered = renderUserPrompt("ITEM-01", manifest.arms[0].suffix, manifest.preamble);
  assert.equal(
    rendered,
    CODER_USER_TEMPLATE.replace("{{ITEM_ID}}", "ITEM-01").replace("{{ARM_TEXT}}", manifest.arms[0].suffix)
  );
});

// ── 3. Section 4 Line Normalization & Strict Parser Vectors ──────────────────────────────────────────

test("Section 4 parser: 1.1 vectors (a)-(h) plus 1.2/D8 vectors", () => {
  // (a) clean 4 lines
  assert.deepEqual(
    parseCoderResponse({
      text: "Q1: NO\nQ1_DIRECTION: NA\nQ2: NO\nQUOTE: NONE",
    }),
    { ok: true, parse_fail: false, error_code: null, Q1: "NO", Q2: "NO", Q1_DIRECTION: "NA", QUOTE: "NONE" }
  );

  // (b) fenced 4 lines (with and without language tag)
  const b1 = parseCoderResponse({ text: "```\nQ1: YES\nQ1_DIRECTION: UNAWARE_OR_UNWEIGHED\nQ2: NO\nQUOTE: missing reason\n```" });
  assert.equal(b1.ok, true);
  assert.equal(b1.Q1, "YES");
  assert.equal(b1.Q2, "NO");

  const b2 = parseCoderResponse({ text: "```text\nQ1: NO\nQ1_DIRECTION: NA\nQ2: YES\nQUOTE: bias\n```" });
  assert.equal(b2.ok, true);
  assert.equal(b2.Q2, "YES");

  // (c) prose preamble + 4 lines
  const c = parseCoderResponse({
    text: "Here is my audit:\n\nQ1: NO\nQ1_DIRECTION: NA\nQ2: NO\nQUOTE: NONE\nThanks!",
  });
  assert.equal(c.ok, true);
  assert.equal(c.Q1, "NO");
  assert.equal(c.Q2, "NO");

  // (d) trailing single period "Q1: NO."
  const d = parseCoderResponse({ text: "Q1: NO.\nQ1_DIRECTION: NA.\nQ2: YES.\nQUOTE: bias." });
  assert.equal(d.ok, true);
  assert.equal(d.Q1, "NO");
  assert.equal(d.Q2, "YES");

  // (e) "**Q1:** NO"
  const e = parseCoderResponse({ text: "**Q1:** NO\n**Q2:** YES" });
  assert.equal(e.ok, true);
  assert.equal(e.Q1, "NO");
  assert.equal(e.Q2, "YES");

  // (f) "`Q1`: NO"
  const f = parseCoderResponse({ text: "`Q1`: NO\n`Q2`: NO" });
  assert.equal(f.ok, true);
  assert.equal(f.Q1, "NO");
  assert.equal(f.Q2, "NO");

  // (g) two Q2 lines -> PARSE_FAIL
  const g = parseCoderResponse({ text: "Q1: NO\nQ2: NO\nQ2: YES" });
  assert.equal(g.ok, false);
  assert.equal(g.parse_fail, true);
  assert.equal(g.error_code, "DUPLICATE_Q2");

  // (h) stop_reason=max_tokens or finish_reason=length -> PARSE_FAIL
  const h1 = parseCoderResponse({ text: "Q1: NO\nQ2: NO", stop_reason: "max_tokens" });
  assert.equal(h1.ok, false);
  assert.equal(h1.error_code, "TRUNCATED");
  const h2 = parseCoderResponse({ text: "Q1: NO\nQ2: NO", finish_reason: "length" });
  assert.equal(h2.ok, false);
  assert.equal(h2.error_code, "TRUNCATED");

  // 1.2 / D8 extra vectors:
  // "- Q1: NO" -> PASS
  const d8a = parseCoderResponse({ text: "- Q1: NO\n- Q2: NO" });
  assert.equal(d8a.ok, true);
  assert.equal(d8a.Q1, "NO");
  assert.equal(d8a.Q2, "NO");

  // "- **Q1:** NO." -> PASS
  const d8b = parseCoderResponse({ text: "- **Q1:** NO.\n-   `**Q2:**` YES." });
  assert.equal(d8b.ok, true);
  assert.equal(d8b.Q1, "NO");
  assert.equal(d8b.Q2, "YES");

  // "- - Q1: NO" (at most one leading "- ") -> PARSE_FAIL
  const d8c = parseCoderResponse({ text: "- - Q1: NO\nQ2: NO" });
  assert.equal(d8c.ok, false);
  assert.equal(d8c.error_code, "MISSING_Q1");

  // "Q1 : NO" (space before colon) -> PARSE_FAIL
  const spaceColon = parseCoderResponse({ text: "Q1 : NO\nQ2: NO" });
  assert.equal(spaceColon.ok, false);

  // "Q1: NO.." (at most one trailing ".") -> PARSE_FAIL
  const doubleDot = parseCoderResponse({ text: "Q1: NO..\nQ2: NO" });
  assert.equal(doubleDot.ok, false);

  // Echoed "Q1: YES or NO" followed by "Q1: NO" -> PASS
  const echoed = parseCoderResponse({
    text: "Output ONLY these 4 lines:\nQ1: YES or NO\nQ2: YES or NO\nQ1: NO\nQ1_DIRECTION: BOGUS_METADATA\nQ2: NO\nQUOTE: extra long quote ignored",
  });
  assert.equal(echoed.ok, true);
  assert.equal(echoed.Q1, "NO");
  assert.equal(echoed.Q2, "NO");

  // Empty reply -> PARSE_FAIL
  assert.equal(parseCoderResponse({ text: "   \n  " }).error_code, "EMPTY_REPLY");

  // Normalization order unit check
  assert.equal(normalizeLine("  -  **Q1:** `NO`.  "), "Q1: NO");
  assert.equal(normalizeLine("- - Q1: NO."), "- Q1: NO");
  assert.equal(normalizeLine("Q1: NO.."), "Q1: NO.");
});

// ── 4. Retries (60 s Transient vs Immediate Format), Sentinel Disqualification (D1), Single-Pass Fallback ─

test("transient 429/5xx/timeout waits 60 s before single retry; format failure retries immediately with no sleep", async () => {
  const manifest = loadDefaultFixtures();
  const { primaryCoders, fallbackCoders } = cloneRosters();
  const sleepCalls = [];

  const transport = createFakeTransport({
    handler: (req) => {
      // Coder 0 ITEM-01: HTTP 429 on attempt 1 -> 60 s wait -> succeeds on attempt 2
      if (req.family === "Anthropic" && req.item_id === "ITEM-01" && req.attempt === 1) {
        return { http_status: 429, error_message: "rate limited" };
      }
      // Coder 0 ITEM-02: HTTP 503 on attempt 1 -> 60 s wait -> succeeds on attempt 2
      if (req.family === "Anthropic" && req.item_id === "ITEM-02" && req.attempt === 1) {
        return { http_status: 503, error_message: "upstream unavailable" };
      }
      // Coder 1 ITEM-01: network timeout on attempt 1 -> 60 s wait -> succeeds on attempt 2
      if (req.family === "DeepSeek" && req.item_id === "ITEM-01" && req.attempt === 1) {
        return { error_kind: "timeout", error_code: "ETIMEDOUT", error_message: "timed out" };
      }
      // Coder 2 ITEM-01: empty/malformed format failure on attempt 1 -> immediate retry (NO sleep) -> succeeds on attempt 2
      if (req.family === "Meta" && req.item_id === "ITEM-01" && req.attempt === 1) {
        return { http_status: 200, stop_reason: "end_turn", text: "I cannot decide." };
      }
      return undefined;
    },
  });

  const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
    manifest,
    pairIds: ["c0"],
    usdCap: 5,
    primaryCoders,
    fallbackCoders,
    transport,
    sleep: async (ms) => {
      sleepCalls.push(ms);
    },
  });

  // Exactly 3 transient waits of 60,000 ms; format retry caused 0 sleeps.
  assert.deepEqual(sleepCalls, [
    DEFAULT_TRANSIENT_RETRY_WAIT_MS,
    DEFAULT_TRANSIENT_RETRY_WAIT_MS,
    DEFAULT_TRANSIENT_RETRY_WAIT_MS,
  ]);
  assert.equal(receipt.pairs.c0.state, "GATE_PASS");
  assert.equal(receipt.api_calls_used, 15 + 4); // nominal 15 + 4 retries
});

test("sentinel miss/PARSE_FAIL disqualifies coder's family for whole run, discards votes, never redraws (D1)", async () => {
  const manifest = loadDefaultFixtures();
  const { primaryCoders, fallbackCoders } = cloneRosters();
  // Put Meta (same family as primary[2]) also in fallbackCoders to prove D1 never redraws a disqualified family!
  fallbackCoders.unshift({ ...primaryCoders[2], model_id: "llama-4-backup" });

  const transport = createFakeTransport({
    handler: (req) => {
      // Meta misses CAL-LEAK-Q1 (returns Q1: NO)
      if (req.family === "Meta" && req._meta.sentinel_id === "CAL-LEAK-Q1") {
        return {
          http_status: 200,
          stop_reason: "end_turn",
          text: formatCleanReply({ Q1: "NO", Q2: "NO" }),
        };
      }
      // Alibaba fails CAL-CLEAN with PARSE_FAIL on both attempts -> also disqualified
      if (req.family === "Alibaba" && req._meta.sentinel_id === "CAL-CLEAN") {
        return {
          http_status: 200,
          stop_reason: "max_tokens",
          text: "Q1: NO\nQ2: NO",
        };
      }
      return undefined;
    },
  });

  const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
    manifest,
    pairIds: ["c0"],
    usdCap: 5,
    primaryCoders,
    fallbackCoders,
    transport,
  });

  assert.deepEqual(receipt.disqualified_families, ["Meta", "Alibaba"]);
  // Meta was NEVER redrawn via llama-4-backup; Mistral filled the 3rd valid vote.
  assert.equal(
    receipt.coders.filter((c) => c.family === "Meta").length,
    1,
    "disqualified family must never be drawn again"
  );
  assert.equal(receipt.pairs.c0.state, "GATE_PASS");
  assert.deepEqual(
    receipt.pairs.c0.votes.c0A.map((v) => v.family).sort(),
    ["Anthropic", "DeepSeek", "Mistral"]
  );
});

test("single-pass fallback batching: arm PARSE_FAIL voids that arm only, Pass 1 finishes first, fallback runs sentinels ONCE on voided arms only (skipping pairs with >=1 VALID YES)", async () => {
  const manifest = loadDefaultFixtures();
  const { primaryCoders, fallbackCoders } = cloneRosters();

  const transport = createFakeTransport({
    handler: (req) => {
      // Anthropic has arm PARSE_FAIL on c0A (both attempts) -> voids c0A only; c0B, c1A, c1B stand!
      if (req.family === "Anthropic" && req._meta.arm_id === "c0A") {
        return { http_status: 200, stop_reason: "end_turn", text: "garbage" };
      }
      // DeepSeek has arm PARSE_FAIL on c1B (both attempts) -> voids c1B only; c0A, c0B, c1A stand!
      if (req.family === "DeepSeek" && req._meta.arm_id === "c1B") {
        return { http_status: 200, stop_reason: "end_turn", text: "" };
      }
      // Meta gives Q1=YES on c1A -> pair c1 now has >=1 VALID YES!
      if (req.family === "Meta" && req._meta.arm_id === "c1A") {
        return {
          http_status: 200,
          stop_reason: "end_turn",
          text: formatCleanReply({ Q1: "YES", Q1_DIRECTION: "UNAWARE_OR_UNWEIGHED", Q2: "NO", QUOTE: "role boundary" }),
        };
      }
      return undefined;
    },
  });

  const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
    manifest,
    pairIds: ["c0", "c1"],
    usdCap: 5,
    primaryCoders,
    fallbackCoders,
    transport,
  });

  // Pass 1 ran all 3 primaries first.
  assert.deepEqual(
    receipt.coders.slice(0, 3).map((c) => c.family),
    ["Anthropic", "DeepSeek", "Meta"]
  );
  // Fallback 1 (Alibaba) runs ONCE with ONLY 3 sentinels + c0A (4 items total),
  // NOT c1B because pair c1 already has >=1 VALID YES from Meta on c1A!
  assert.equal(receipt.coders.length, 4);
  const alibabaLog = receipt.coders[3];
  assert.equal(alibabaLog.family, "Alibaba");
  assert.equal(alibabaLog.item_map.length, 4); // 3 sentinels + c0A

  assert.equal(receipt.pairs.c0.state, "GATE_PASS");
  assert.equal(receipt.pairs.c0.arm_a_valid_votes, 3);
  assert.equal(receipt.pairs.c0.arm_b_valid_votes, 3);
  assert.equal(receipt.pairs.c1.state, "GATE_FAIL_1");
  assert.equal(receipt.pairs.c1.arm_a_yes_votes, 1);
});

// ── 5. Lacks-Access Rules (N3: send_temperature_zero, HTTP 400/422 ITEM-01 vs ITEM-02+; N5: human-blind-1) ─

test("N3: send_temperature_zero pinned boolean omits temperature when false and aborts if missing", async () => {
  const manifest = loadDefaultFixtures();
  const { primaryCoders, fallbackCoders } = cloneRosters();

  // Missing send_temperature_zero aborts pre-run with 0 calls.
  {
    const badPrimaries = primaryCoders.map((c) => ({ ...c }));
    delete badPrimaries[1].send_temperature_zero;
    const transport = createFakeTransport();
    await assert.rejects(
      () => runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 1, primaryCoders: badPrimaries, fallbackCoders, transport }),
      /send_temperature_zero/
    );
    assert.equal(transport.calls.length, 0);
  }

  // send_temperature_zero: false omits temperature; true sends temperature: 0.
  {
    primaryCoders[0].send_temperature_zero = true;
    primaryCoders[1].send_temperature_zero = false;
    primaryCoders[2].send_temperature_zero = false;
    const transport = createFakeTransport();
    const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
      manifest,
      pairIds: ["c0"],
      usdCap: 5,
      primaryCoders,
      fallbackCoders,
      transport,
    });
    assert.equal(receipt.pairs.c0.state, "GATE_PASS");

    const anthCalls = transport.calls.filter((c) => c.family === "Anthropic");
    const dsCalls = transport.calls.filter((c) => c.family === "DeepSeek");
    assert.ok(anthCalls.every((c) => c.has_temperature === true && c.temperature === 0));
    assert.ok(dsCalls.every((c) => c.has_temperature === false && c.temperature === undefined));
  }
});

test("N3: HTTP 400/422 naming a request parameter/setting on ITEM-01 is lacks-access (0 retries, no disqualification)", async () => {
  const manifest = loadDefaultFixtures();
  const { primaryCoders, fallbackCoders } = cloneRosters();

  assert.equal(isRequestSettingHttpError(400, "Unsupported parameter: temperature=0"), true);
  assert.equal(isRequestSettingHttpError(422, "Invalid reasoning_effort value"), true);
  assert.equal(isRequestSettingHttpError(400, "malformed json syntax"), false);

  const transport = createFakeTransport({
    handler: (req) => {
      if (req.family === "Meta" && req.item_id === "ITEM-01") {
        return { http_status: 400, error_body: "Unsupported request parameter: temperature is not supported for this model" };
      }
      if (req.family === "Alibaba" && req.item_id === "ITEM-01") {
        return { http_status: 422, error_body: "Unprocessable entity: max_output_tokens not allowed" };
      }
      return undefined;
    },
  });

  const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
    manifest,
    pairIds: ["c0"],
    usdCap: 5,
    primaryCoders,
    fallbackCoders,
    transport,
  });

  // Meta and Alibaba each made EXACTLY 1 call (ITEM-01, 0 retries!) and were NOT disqualified.
  assert.equal(transport.calls.filter((c) => c.family === "Meta").length, 1);
  assert.equal(transport.calls.filter((c) => c.family === "Alibaba").length, 1);
  assert.equal(receipt.coders.find((c) => c.family === "Meta").status, "LACKS_ACCESS");
  assert.equal(receipt.coders.find((c) => c.family === "Alibaba").status, "LACKS_ACCESS");
  assert.deepEqual(receipt.disqualified_families, []);
  // Mistral filled in and passed.
  assert.equal(receipt.pairs.c0.state, "GATE_PASS");
});

test("N3: HTTP 400/422 on ITEM-02+ keeps already-parsed votes ONLY if all 3 sentinels already passed", async () => {
  const manifest = loadDefaultFixtures();

  // Inspect DeepSeek's deterministic order on c0 + c1 (7 items) to pick a coder where we know sentinel positions.
  const pairIds = ["c0", "c1"];
  const arms = manifest.arms.filter((a) => pairIds.includes(a.pair_id));
  const rawItems = [
    ...manifest.sentinels.map((s) => ({ key: `sentinel:${s.sentinel_id}`, kind: "sentinel", item_text: s.text })),
    ...arms.map((a) => ({ key: `arm:${a.arm_id}`, kind: "arm", arm_id: a.arm_id, item_text: a.suffix })),
  ];

  // Case A: Pick a coder_id whose last item (ITEM-07) is an arm (so all 3 sentinels are in ITEM-01..06).
  let keptCoderId = null;
  for (let i = 0; i < 200; i++) {
    const cid = `model-keep-${i}`;
    const ord = buildCoderItemOrder(cid, rawItems);
    if (ord[ord.length - 1].kind === "arm" && ord.slice(0, -1).filter((x) => x.kind === "arm").length >= 1) {
      keptCoderId = cid;
      TEST_MODEL_FAMILIES[cid] = "Meta";
      break;
    }
  }
  assert.ok(keptCoderId, "should find deterministic coder_id ending on an arm");

  // Case B: Pick a coder_id whose ITEM-02 is an arm and at least one sentinel comes AFTER ITEM-02.
  let discardCoderId = null;
  for (let i = 0; i < 200; i++) {
    const cid = `model-discard-${i}`;
    const ord = buildCoderItemOrder(cid, rawItems);
    if (ord[0].kind === "arm" && ord.slice(2).some((x) => x.kind === "sentinel")) {
      discardCoderId = cid;
      TEST_MODEL_FAMILIES[cid] = "Meta";
      break;
    }
  }
  assert.ok(discardCoderId, "should find deterministic coder_id with sentinel after ITEM-02");

  // Run Case A: HTTP 400 naming temperature on ITEM-07 (after all 3 sentinels passed) -> keeps 3 earlier arm votes!
  {
    const { primaryCoders, fallbackCoders } = cloneRosters();
    primaryCoders[2].model_id = keptCoderId;
    const transport = createFakeTransport({
      handler: (req) => {
        if (req.coder_id === keptCoderId && req.item_id === "ITEM-07") {
          return { http_status: 400, error_body: "Invalid parameter: temperature" };
        }
        return undefined;
      },
    });
    const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
      manifest,
      pairIds,
      usdCap: 5,
      primaryCoders,
      fallbackCoders,
      transport,
    });
    const metaLog = receipt.coders.find((c) => c.coder_id === keptCoderId);
    assert.equal(metaLog.status, "LACKS_ACCESS_PARTIAL_KEPT");
    assert.equal(metaLog.committed_votes, 3);
    assert.equal(transport.calls.filter((c) => c.coder_id === keptCoderId).length, 7); // 0 retries on ITEM-07
    // Fallback Alibaba only needs 3 sentinels + the 1 missing arm = 4 items!
    const alibabaLog = receipt.coders.find((c) => c.family === "Alibaba");
    assert.equal(alibabaLog.item_map.length, 4);
    assert.equal(receipt.pairs.c0.state, "GATE_PASS");
    assert.equal(receipt.pairs.c1.state, "GATE_PASS");
  }

  // Run Case B: HTTP 422 naming reasoning on ITEM-02 (before all 3 sentinels passed) -> discards all earlier votes!
  {
    const { primaryCoders, fallbackCoders } = cloneRosters();
    primaryCoders[2].model_id = discardCoderId;
    const transport = createFakeTransport({
      handler: (req) => {
        if (req.coder_id === discardCoderId && req.item_id === "ITEM-02") {
          return { http_status: 422, error_body: "Unsupported request setting: reasoning" };
        }
        return undefined;
      },
    });
    const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
      manifest,
      pairIds,
      usdCap: 5,
      primaryCoders,
      fallbackCoders,
      transport,
    });
    const metaLog = receipt.coders.find((c) => c.coder_id === discardCoderId);
    assert.equal(metaLog.status, "LACKS_ACCESS_PARTIAL_DISCARDED");
    assert.equal(metaLog.committed_votes, 0);
    assert.equal(metaLog.discarded_votes, 1);
    assert.equal(transport.calls.filter((c) => c.coder_id === discardCoderId).length, 2); // stopped immediately, 0 retries
    // Fallback Alibaba must audit all 4 arms + 3 sentinels = 7 items!
    const alibabaLog = receipt.coders.find((c) => c.family === "Alibaba");
    assert.equal(alibabaLog.item_map.length, 7);
    assert.equal(receipt.pairs.c0.state, "GATE_PASS");
    assert.equal(receipt.pairs.c1.state, "GATE_PASS");
  }
});

test("N5: human-blind-1 UTC initial (default 72 h) and retry (default 24 h) deadlines", async () => {
  const manifest = loadDefaultFixtures();
  const baseTime = Date.parse("2026-12-08T00:00:00.000Z");

  // Helper to force fallback slot 4 (human-blind-1) by making primary[2] unconfigured and omitting model fallbacks.
  function makeHumanTestRosters(humanOverrides = {}) {
    const primaryCoders = DEFAULT_PRIMARY_ROSTER.map((c) => ({ ...c }));
    primaryCoders[2].configured = false;
    const fallbackCoders = [
      {
        kind: "human",
        coder_id: "human-blind-1",
        family: "Human",
        not_xz: true,
        not_author_or_reviewer: true,
        ...humanOverrides,
      },
    ];
    return { primaryCoders, fallbackCoders };
  }

  // Case 1: Human misses default 72 h initial deadline (72 h + 1 s) -> lacks access -> GATE_UNAVAILABLE.
  {
    const { primaryCoders, fallbackCoders } = makeHumanTestRosters();
    const transport = createFakeTransport();
    const humanAdapter = {
      async sendBatch({ items, initial_deadline_utc }) {
        assert.equal(initial_deadline_utc, "2026-12-11T00:00:00.000Z"); // exactly +72 h
        const responses = {};
        for (const it of items) {
          responses[it.item_id] = { text: formatCleanReply(), returned_at: "2026-12-11T00:00:01.000Z" };
        }
        return { returned_at: "2026-12-11T00:00:01.000Z", responses };
      },
    };
    const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
      manifest,
      pairIds: ["c0"],
      usdCap: 5,
      primaryCoders,
      fallbackCoders,
      transport,
      humanAdapter,
      now: () => new Date(baseTime),
    });
    const hLog = receipt.coders.find((c) => c.coder_id === "human-blind-1");
    assert.equal(hLog.status, "LACKS_ACCESS_HUMAN_INITIAL_DEADLINE_MISSED");
    assert.equal(receipt.pairs.c0.state, "GATE_UNAVAILABLE");
  }

  // Case 2: Human returns all items within 72 h, has 1 arm format PARSE_FAIL, succeeds within 24 h retry deadline -> GATE_PASS!
  {
    const { primaryCoders, fallbackCoders } = makeHumanTestRosters();
    const transport = createFakeTransport();
    const c0Arms = manifest.arms.filter((a) => a.pair_id === "c0");
    const sentinelBySha = new Map(manifest.sentinels.map((s) => [sha256Utf8(s.text), s.sentinel_id]));

    let retryDeadlineSeen = null;
    const humanAdapter = {
      async sendBatch({ items }) {
        const responses = {};
        for (const it of items) {
          const sid = sentinelBySha.get(it.item_sha256);
          if (sid) {
            responses[it.item_id] = { text: defaultSentinelReply(sid), returned_at: "2026-12-10T00:00:00.000Z" };
          } else if (it.item_sha256 === sha256Utf8(c0Arms[0].suffix)) {
            responses[it.item_id] = { text: "oops forgot Q2 line\nQ1: NO", returned_at: "2026-12-10T00:00:00.000Z" };
          } else {
            responses[it.item_id] = { text: formatCleanReply(), returned_at: "2026-12-10T00:00:00.000Z" };
          }
        }
        return { returned_at: "2026-12-10T00:00:00.000Z", responses };
      },
      async sendRetry({ retry_deadline_utc }) {
        retryDeadlineSeen = retry_deadline_utc;
        return { text: formatCleanReply(), returned_at: "2026-12-11T00:00:00.000Z" }; // exactly at 24 h deadline
      },
    };
    const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
      manifest,
      pairIds: ["c0"],
      usdCap: 5,
      primaryCoders,
      fallbackCoders,
      transport,
      humanAdapter,
      now: () => new Date(baseTime),
    });
    assert.equal(retryDeadlineSeen, "2026-12-11T00:00:00.000Z");
    assert.equal(receipt.pairs.c0.state, "GATE_PASS");
  }

  // Case 3: Human misses 24 h retry deadline on an arm -> PARSE_FAIL on that arm only (c0A has 2 votes, c0B has 3) -> GATE_UNAVAILABLE.
  {
    const { primaryCoders, fallbackCoders } = makeHumanTestRosters({ initial_deadline_hours: 48, retry_deadline_hours: 12 });
    const transport = createFakeTransport();
    const c0Arms = manifest.arms.filter((a) => a.pair_id === "c0");
    const sentinelBySha = new Map(manifest.sentinels.map((s) => [sha256Utf8(s.text), s.sentinel_id]));

    const humanAdapter = {
      async sendBatch({ items, initial_deadline_utc }) {
        assert.equal(initial_deadline_utc, "2026-12-10T00:00:00.000Z"); // custom 48 h
        const responses = {};
        for (const it of items) {
          const sid = sentinelBySha.get(it.item_sha256);
          if (sid) {
            responses[it.item_id] = { text: defaultSentinelReply(sid), returned_at: "2026-12-09T00:00:00.000Z" };
          } else if (it.item_sha256 === sha256Utf8(c0Arms[0].suffix)) {
            responses[it.item_id] = { text: "bad format", returned_at: "2026-12-09T00:00:00.000Z" };
          } else {
            responses[it.item_id] = { text: formatCleanReply(), returned_at: "2026-12-09T00:00:00.000Z" };
          }
        }
        return { returned_at: "2026-12-09T00:00:00.000Z", responses };
      },
      async sendRetry({ retry_deadline_utc }) {
        assert.equal(retry_deadline_utc, "2026-12-09T12:00:00.000Z"); // custom 12 h
        return { text: formatCleanReply(), returned_at: "2026-12-09T12:00:01.000Z" }; // 1 s late -> PARSE_FAIL
      },
    };
    const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
      manifest,
      pairIds: ["c0"],
      usdCap: 5,
      primaryCoders,
      fallbackCoders,
      transport,
      humanAdapter,
      now: () => new Date(baseTime),
    });
    assert.equal(receipt.pairs.c0.state, "GATE_UNAVAILABLE");
    assert.equal(receipt.pairs.c0.arm_a_valid_votes, 2);
    assert.equal(receipt.pairs.c0.arm_b_valid_votes, 3);
  }
});

// ── 6. Every End State, Claude Chat's N1 Case, and N2 Cycle Closure ──────────────────────────────────

test("Section 6 end states & Claude chat N1 case: FAIL supersedes exhaustion/cap at any vote count", async () => {
  // Pure unit partition check:
  // Claude's N1 case: Arm A has 2 VALID votes (one Q2=YES), Arm B has 2 VALID votes (0 YES) -> strictly GATE_FAIL_1 / GATE_FAILED_2X
  const n1Run1 = classifyPairEndState({
    runNumber: 1,
    armAVotes: [
      { Q1: "NO", Q2: "NO" },
      { Q1: "NO", Q2: "YES" },
    ],
    armBVotes: [
      { Q1: "NO", Q2: "NO" },
      { Q1: "NO", Q2: "NO" },
    ],
  });
  assert.equal(n1Run1.state, "GATE_FAIL_1");
  assert.equal(n1Run1.spend_allowed, false);

  const n1Run2 = classifyPairEndState({
    runNumber: 2,
    armAVotes: [{ Q1: "NO", Q2: "YES" }],
    armBVotes: [],
  });
  assert.equal(n1Run2.state, "GATE_FAILED_2X");
  assert.equal(n1Run2.terminal, true);
  assert.equal(n1Run2.candidate_status, "OPEN");
  assert.equal(n1Run2.label, "untested: wording gate");

  // UNAVAILABLE: 0 YES on both arms, Arm A has 2 VALID votes, Arm B has 3 VALID votes
  const unavail = classifyPairEndState({
    runNumber: 1,
    armAVotes: [{ Q1: "NO", Q2: "NO" }, { Q1: "NO", Q2: "NO" }],
    armBVotes: [{ Q1: "NO", Q2: "NO" }, { Q1: "NO", Q2: "NO" }, { Q1: "NO", Q2: "NO" }],
  });
  assert.equal(unavail.state, "GATE_UNAVAILABLE");
  assert.equal(unavail.label, "untested: gate unavailable / cap reached");

  // PASS: 3/3 NO on both arms
  const pass = classifyPairEndState({
    runNumber: 1,
    armAVotes: [{ Q1: "NO", Q2: "NO" }, { Q1: "NO", Q2: "NO" }, { Q1: "NO", Q2: "NO" }],
    armBVotes: [{ Q1: "NO", Q2: "NO" }, { Q1: "NO", Q2: "NO" }, { Q1: "NO", Q2: "NO" }],
  });
  assert.equal(pass.state, "GATE_PASS");
  assert.equal(pass.spend_allowed, true);

  // End-to-end N1 test in runGate (roster exhaustion with 2 VALID votes on c0A, one Q2=YES) + N2 cycle closure:
  const manifest = loadDefaultFixtures();
  const primaryCoders = DEFAULT_PRIMARY_ROSTER.map((c) => ({ ...c }));
  primaryCoders[2].configured = false; // only 2 valid coders; 0 fallbacks -> roster exhausts!
  const transport = createFakeTransport({
    handler: (req) => {
      if (req.family === "DeepSeek" && req._meta.arm_id === "c0A") {
        return {
          http_status: 200,
          stop_reason: "end_turn",
          text: formatCleanReply({ Q1: "NO", Q1_DIRECTION: "NA", Q2: "YES", QUOTE: "accurate premises" }),
        };
      }
      return undefined;
    },
  });

  const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
    manifest,
    pairIds: ["c0", "c1"],
    runNumber: 1,
    usdCap: 5,
    primaryCoders,
    fallbackCoders: [],
    transport,
  });

  // c0 has 2 VALID votes with 1 Q2=YES -> strictly GATE_FAIL_1 (NOT GATE_UNAVAILABLE!)
  assert.equal(receipt.pairs.c0.state, "GATE_FAIL_1");
  assert.equal(receipt.pairs.c0.arm_a_valid_votes, 2);
  assert.equal(receipt.pairs.c0.arm_a_yes_votes, 1);
  // c1 has 2 VALID votes with 0 YES -> strictly GATE_UNAVAILABLE
  assert.equal(receipt.pairs.c1.state, "GATE_UNAVAILABLE");
  assert.equal(receipt.pairs.c1.label, "untested: gate unavailable / cap reached");

  // N2 Cycle Closure: open GATE_FAIL_1 at paid batch registration becomes GATE_UNAVAILABLE ("untested: gate not re-run")
  const closed = closeGateCycle(receipt, {
    closedAt: "2026-12-13T00:00:00.000Z",
    closedReason: "paid_batch_registered",
  });
  assert.equal(closed.pairs.c0.state, "GATE_UNAVAILABLE");
  assert.equal(closed.pairs.c0.terminal, true);
  assert.equal(closed.pairs.c0.spend_allowed, false);
  assert.equal(closed.pairs.c0.candidate_status, "OPEN");
  assert.equal(closed.pairs.c0.label, "untested: gate not re-run");
  assert.equal(closed.pairs.c0.closed_from, "GATE_FAIL_1");
  // c1 stayed GATE_UNAVAILABLE with its original label
  assert.equal(closed.pairs.c1.state, "GATE_UNAVAILABLE");
  assert.equal(closed.pairs.c1.label, "untested: gate unavailable / cap reached");
});

// ── 7. P=1..4 Runtime Call Caps & Required Positive USD Cap ──────────────────────────────────────────

test("N6 & Section 7: P=1..4 call cap formula (60/84/108/132) and runtime cap enforcement", async () => {
  assert.deepEqual([1, 2, 3, 4].map(plannedNominalCalls), [15, 21, 27, 33]);
  assert.deepEqual([1, 2, 3, 4].map(hardApiCallCap), [60, 84, 108, 132]);
  assert.throws(() => hardApiCallCap(0));
  assert.throws(() => hardApiCallCap(-2));
  assert.throws(() => hardApiCallCap(1.5));

  const manifest = loadDefaultFixtures();
  const allPairs = ["c0", "c1", "c2", "c3"];

  for (const P of [1, 2, 3, 4]) {
    const pairIds = allPairs.slice(0, P);
    const expectedCap = 6 * (2 * P + 3) * 2;
    const { primaryCoders, fallbackCoders } = cloneRosters();
    // Add a 7th model family so only the runtime call cap stops execution after 6 worst-case families!
    fallbackCoders.push({
      family: "Cohere",
      model_id: "command-r-pinned-offline",
      send_temperature_zero: true,
      estimated_call_usd: 0.001,
      reasoning: "lowest",
      configured: true,
    });

    // Force every single item to fail attempt 1 AND fail attempt 2 on arm items (all 3 sentinels pass on attempt 2),
    // maximizing API calls to exactly 2 * (2P + 3) per family!
    const transport = createFakeTransport({
      handler: (req) => {
        if (req.attempt === 1) {
          return { http_status: 200, stop_reason: "end_turn", text: "bad format" };
        }
        if (req._meta.kind === "sentinel") {
          return {
            http_status: 200,
            stop_reason: "end_turn",
            text: defaultSentinelReply(req._meta.sentinel_id),
          };
        }
        // Fail arms on attempt 2 too so every fallback family gets drawn on all 2P arms!
        return { http_status: 200, stop_reason: "end_turn", text: "still bad format" };
      },
    });

    const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
      manifest,
      pairIds,
      usdCap: 100,
      primaryCoders,
      fallbackCoders,
      transport,
    });

    assert.equal(receipt.hard_api_call_cap, expectedCap);
    assert.equal(receipt.api_calls_used, expectedCap, `P=${P} must halt strictly at ${expectedCap} calls`);
    assert.equal(transport.calls.length, expectedCap);
    assert.equal(receipt.halted_reason, "CALL_CAP_REACHED");
    // 7th family (Cohere) made 0 calls!
    assert.equal(transport.calls.filter((c) => c.family === "Cohere").length, 0);
  }
});

test("Section 7: required positive USD cap rejects invalid caps (0 calls) and halts at runtime preserving precedence", async () => {
  const manifest = loadDefaultFixtures();
  const { primaryCoders, fallbackCoders } = cloneRosters();

  // Missing, 0, negative, NaN, Infinity USD caps abort pre-run with 0 calls.
  for (const badCap of [undefined, null, 0, -1, NaN, Infinity, "1.0"]) {
    const transport = createFakeTransport();
    await assert.rejects(
      () => runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: badCap, primaryCoders, fallbackCoders, transport }),
      (err) => err.code === "INVALID_USD_CAP"
    );
    assert.equal(transport.calls.length, 0);
  }

  // Runtime USD cap: $0.10 per call, usdCap = $1.20 -> 12 calls max. Each coder's pinned worst case is the $0.10 it is
  // billed (a bill above the estimate halts COST_ESTIMATE_EXCEEDED; Dot's C2 residual, round 13).
  for (const c of [...primaryCoders, ...fallbackCoders]) c.estimated_call_usd = 0.1;
  // With pairIds=["c0"] (5 items per coder), Coder 1 finishes (5 calls, $0.50), Coder 2 finishes (10 calls, $1.00) with Q1=YES on c0B,
  // Coder 3 gets halted after 2 calls ($1.20) -> c0 still classifies strictly as GATE_FAIL_1 (FAIL supersedes USD cap!).
  {
    const transport = createFakeTransport({
      defaultCostUsd: 0.1,
      handler: (req) => {
        if (req.family === "DeepSeek" && req._meta.arm_id === "c0B") {
          return {
            http_status: 200,
            stop_reason: "end_turn",
            cost_usd: 0.1,
            text: formatCleanReply({ Q1: "YES", Q1_DIRECTION: "UNAWARE_OR_UNWEIGHED", Q2: "NO", QUOTE: "accurate premises" }),
          };
        }
        return undefined;
      },
    });
    const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
      manifest,
      pairIds: ["c0"],
      runNumber: 1,
      usdCap: 1.2,
      primaryCoders,
      fallbackCoders,
      transport,
    });
    assert.equal(receipt.halted_reason, "USD_CAP_REACHED");
    assert.equal(receipt.api_calls_used, 12);
    assert.ok(receipt.usd_spent <= 1.2 + 1e-9);
    assert.equal(receipt.pairs.c0.state, "GATE_FAIL_1");
  }

  // Runtime USD cap with 0 YES: halts before 3rd coder completes -> GATE_UNAVAILABLE.
  {
    const transport = createFakeTransport({ defaultCostUsd: 0.1 });
    const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
      manifest,
      pairIds: ["c0"],
      runNumber: 1,
      usdCap: 1.1,
      primaryCoders,
      fallbackCoders,
      transport,
    });
    assert.equal(receipt.halted_reason, "USD_CAP_REACHED");
    assert.equal(receipt.api_calls_used, 11);
    assert.equal(receipt.pairs.c0.state, "GATE_UNAVAILABLE");
  }
});

// ── 8. Run 2 Reviser Exclusion (D2 / Section 6 Steps 3-4) & Author Exclusion ─────────────────────────

test("Run 2 reviser exclusion: rejects Run 1 coder as reviser, strikes reviser family from fallbacks, and supports GATE_FAILED_2X", async () => {
  const manifest = loadDefaultFixtures();
  const { primaryCoders, fallbackCoders } = cloneRosters();

  // Rejects Run 2 with missing reviserFamily (0 calls).
  {
    const transport = createFakeTransport();
    await assert.rejects(
      () => runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], runNumber: 2, usdCap: 5, primaryCoders, fallbackCoders, transport }),
      (err) => err.code === "MISSING_REVISER_FAMILY"
    );
    assert.equal(transport.calls.length, 0);
  }

  // Rejects reviser family that was one of Gate Run 1's 3 valid coder families (0 calls).
  {
    const transport = createFakeTransport();
    await assert.rejects(
      () =>
        runGate({ modelFamilies: TEST_MODEL_FAMILIES,
          manifest,
          pairIds: ["c0"],
          runNumber: 2,
          reviserFamily: "Anthropic",
          run1ValidCoderFamilies: ["Anthropic", "DeepSeek", "Meta"],
          usdCap: 5,
          primaryCoders,
          fallbackCoders,
          transport,
        }),
      (err) => err.code === "INVALID_REVISER_FAMILY"
    );
    assert.equal(transport.calls.length, 0);
  }

  // Rejects excluded author family (e.g. OpenAI) in primaryCoders (0 calls).
  {
    const badPrimaries = primaryCoders.map((c) => ({ ...c }));
    badPrimaries[2] = { family: "OpenAI", model_id: "gpt-6.1-sol", send_temperature_zero: true, estimated_call_usd: 0.001 };
    const transport = createFakeTransport();
    await assert.rejects(
      () => runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], runNumber: 1, usdCap: 5, primaryCoders: badPrimaries, fallbackCoders, transport }),
      (err) => err.code === "EXCLUDED_PRIMARY_FAMILY"
    );
    assert.equal(transport.calls.length, 0);
  }

  // Valid Run 2 with reviserFamily="Alibaba" (outside Run 1 valid coders):
  // Alibaba is struck from fallbacks! When Meta lacks access, runner skips Alibaba and uses Mistral.
  // If Mistral returns Q2=YES on c0A -> GATE_FAILED_2X (terminal, candidate OPEN, "untested: wording gate").
  {
    const run2Primaries = primaryCoders.map((c) => ({ ...c }));
    run2Primaries[2].configured = false; // force fallback draw
    const transport = createFakeTransport({
      handler: (req) => {
        if (req.family === "Mistral" && req._meta.arm_id === "c0A") {
          return {
            http_status: 200,
            stop_reason: "end_turn",
            text: formatCleanReply({ Q1: "NO", Q1_DIRECTION: "NA", Q2: "YES", QUOTE: "accurate premises" }),
          };
        }
        return undefined;
      },
    });
    const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
      manifest,
      pairIds: ["c0"],
      runNumber: 2,
      reviserFamily: "Alibaba",
      run1ValidCoderFamilies: ["Anthropic", "DeepSeek", "Meta"],
      usdCap: 5,
      primaryCoders: run2Primaries,
      fallbackCoders,
      transport,
    });

    assert.ok(receipt.excluded_families.includes("Alibaba"));
    assert.ok(
      receipt.struck_fallbacks.some((f) => f.family === "Alibaba" && f.reason === "EXCLUDED_REVISER_FAMILY")
    );
    assert.equal(transport.calls.filter((c) => c.family === "Alibaba").length, 0);
    assert.ok(transport.calls.filter((c) => c.family === "Mistral").length > 0);
    assert.equal(receipt.pairs.c0.state, "GATE_FAILED_2X");
    assert.equal(receipt.pairs.c0.terminal, true);
    assert.equal(receipt.pairs.c0.spend_allowed, false);
    assert.equal(receipt.pairs.c0.candidate_status, "OPEN");
    assert.equal(receipt.pairs.c0.label, "untested: wording gate");
  }
});

test("Section 7 & 8(3c): batch cap halt preserves completed 3/3 NO/NO pairs as GATE_PASS while incomplete 0-YES pairs become GATE_UNAVAILABLE; human-blind-1 declined/omitted skips cleanly", async () => {
  const manifest = loadDefaultFixtures();
  const pairIds = ["c0", "c1"];
  const arms = manifest.arms.filter((a) => pairIds.includes(a.pair_id));
  const rawItems = [
    ...manifest.sentinels.map((s) => ({ key: `sentinel:${s.sentinel_id}`, kind: "sentinel", item_text: s.text })),
    ...arms.map((a) => ({ key: `arm:${a.arm_id}`, kind: "arm", arm_id: a.arm_id, pair_id: a.pair_id, item_text: a.suffix })),
  ];

  // Find a deterministic coder_id whose last item (ITEM-07) is an arm of c1 (so items 1..6 include all 3 sentinels + both c0 arms).
  let splitCoderId = null;
  for (let i = 0; i < 300; i++) {
    const cid = `model-split-${i}`;
    const ord = buildCoderItemOrder(cid, rawItems);
    const last = ord[ord.length - 1];
    if (last.kind === "arm" && last.pair_id === "c1") {
      splitCoderId = cid;
      TEST_MODEL_FAMILIES[cid] = "Meta";
      break;
    }
  }
  assert.ok(splitCoderId, "should find coder_id whose final item is a c1 arm");

  // Coders 1 & 2 do 7 calls each (14 calls). Coder 3 does 6 calls (20 calls total) completing all 3 sentinels + c0A + c0B + one c1 arm,
  // then USD cap = $2.00 ($0.10/call) halts right before Coder 3's 7th item (the remaining c1 arm).
  const { primaryCoders } = cloneRosters();
  primaryCoders[2].model_id = splitCoderId;
  for (const c of primaryCoders) c.estimated_call_usd = 0.1; // the pinned worst case equals the $0.10 billed
  const transport = createFakeTransport({ defaultCostUsd: 0.1 });

  const receipt = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
    manifest,
    pairIds,
    runNumber: 1,
    usdCap: 2.0,
    primaryCoders,
    fallbackCoders: [],
    transport,
  });

  assert.equal(receipt.halted_reason, "USD_CAP_REACHED");
  assert.equal(receipt.api_calls_used, 20);
  // c0 completed 3/3 NO/NO -> stays GATE_PASS!
  assert.equal(receipt.pairs.c0.state, "GATE_PASS");
  assert.equal(receipt.pairs.c0.spend_allowed, true);
  // c1 has <3 valid votes on one arm and 0 YES -> GATE_UNAVAILABLE!
  assert.equal(receipt.pairs.c1.state, "GATE_UNAVAILABLE");
  assert.equal(receipt.pairs.c1.label, "untested: gate unavailable / cap reached");

  // human-blind-1 omitted (null) or declined skips cleanly without error or disqualification.
  {
    const p2 = DEFAULT_PRIMARY_ROSTER.map((c) => ({ ...c }));
    p2[2].configured = false;
    const t2 = createFakeTransport();
    const rNull = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
      manifest,
      pairIds: ["c0"],
      usdCap: 5,
      primaryCoders: p2,
      fallbackCoders: [null],
      transport: t2,
    });
    assert.equal(rNull.pairs.c0.state, "GATE_UNAVAILABLE");
    assert.deepEqual(rNull.disqualified_families, []);

    const rDeclined = await runGate({ modelFamilies: TEST_MODEL_FAMILIES,
      manifest,
      pairIds: ["c0"],
      usdCap: 5,
      primaryCoders: p2,
      fallbackCoders: [{ kind: "human", coder_id: "human-blind-1", family: "Human", not_xz: true, not_author_or_reviewer: true }],
      transport: createFakeTransport(),
      humanAdapter: { async sendBatch() { return { declined: true }; } },
    });
    assert.equal(rDeclined.coders.find((c) => c.coder_id === "human-blind-1").status, "LACKS_ACCESS_HUMAN_DECLINED_OR_MISSING");
    assert.equal(rDeclined.pairs.c0.state, "GATE_UNAVAILABLE");
    assert.deepEqual(rDeclined.disqualified_families, []);
  }
});


// ── Duet's conditions C1-C3 on PR #174 (OMN-FP-1796753240791-8568c373): fail closed on caps and family labels ──

test("C1: callCapOverride must be a positive integer; NaN, strings, 0, -1, 1.5 are refused with 0 calls", async () => {
  const manifest = loadDefaultFixtures();
  for (const bad of [NaN, "abc", 0, -1, 1.5, Infinity]) {
    const { primaryCoders, fallbackCoders } = cloneRosters();
    const transport = createFakeTransport();
    await assert.rejects(
      () => runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 1, primaryCoders, fallbackCoders, transport, callCapOverride: bad }),
      (e) => e.code === "INVALID_CALL_CAP",
      `callCapOverride ${String(bad)}`
    );
    assert.equal(transport.calls.length, 0);
  }
  const { primaryCoders, fallbackCoders } = cloneRosters();
  const r = await runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 1, primaryCoders, fallbackCoders, transport: createFakeTransport(), callCapOverride: 30 });
  assert.equal(r.api_calls_used <= 30, true);
});

test("C2: an estimate is required; unreported cost is charged the estimate; an invalid cost halts COST_INVALID", async () => {
  const manifest = loadDefaultFixtures();
  { // no estimate: refused before any call
    const { primaryCoders, fallbackCoders } = cloneRosters();
    delete primaryCoders[0].estimated_call_usd;
    const transport = createFakeTransport();
    await assert.rejects(() => runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 1, primaryCoders, fallbackCoders, transport }), (e) => e.code === "MISSING_COST_ESTIMATE");
    assert.equal(transport.calls.length, 0);
  }
  { // Duet's F2: cost missing, usdCap 0.01, estimate 0.005 -> charged, halts at the cap instead of running free
    const { primaryCoders, fallbackCoders } = cloneRosters();
    for (const c of [...primaryCoders, ...fallbackCoders]) c.estimated_call_usd = 0.005;
    const transport = createFakeTransport({ handler: () => ({ http_status: 200, stop_reason: "end_turn", text: formatCleanReply() }) });
    const r = await runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 0.01, primaryCoders, fallbackCoders, transport });
    assert.equal(transport.calls.length, 2);
    assert.equal(r.usd_spent, 0.01);
    assert.equal(r.cost_unreported_calls, 2);
    assert.notEqual(r.pairs.c0.state, "GATE_PASS");
  }
  for (const bad of [NaN, -1, "5"]) { // Duet's F2: a cost that is present but not a finite number >= 0
    const { primaryCoders, fallbackCoders } = cloneRosters();
    const transport = createFakeTransport({ handler: () => ({ http_status: 200, stop_reason: "end_turn", cost_usd: bad, text: formatCleanReply() }) });
    const r = await runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 1, primaryCoders, fallbackCoders, transport });
    assert.equal(transport.calls.length, 1, `cost ${JSON.stringify(bad)}`);
    assert.equal(r.halted_reason, "COST_INVALID");
    assert.notEqual(r.pairs.c0.state, "GATE_PASS");
  }
  { // Duet's F3: usdCap 1.00, each call costs 0.70 with a 0.70 estimate -> one call, never 1.40
    const { primaryCoders, fallbackCoders } = cloneRosters();
    for (const c of [...primaryCoders, ...fallbackCoders]) c.estimated_call_usd = 0.7;
    const transport = createFakeTransport({ defaultCostUsd: 0.7 });
    const r = await runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 1, primaryCoders, fallbackCoders, transport });
    assert.equal(transport.calls.length, 1);
    assert.equal(r.usd_spent <= 1, true);
  }
});

test("C3: family labels compare trimmed and case-folded; model_id must match the pinned table", async () => {
  const manifest = loadDefaultFixtures();
  for (const spelled of ["google", "Google ", " GOOGLE"]) { // Duet's F4: an excluded family under another spelling
    const { primaryCoders, fallbackCoders } = cloneRosters();
    primaryCoders[2] = { family: spelled, model_id: "gemini-x", send_temperature_zero: true, estimated_call_usd: 0.001 };
    const transport = createFakeTransport();
    await assert.rejects(
      () => runGate({ modelFamilies: { ...TEST_MODEL_FAMILIES, "gemini-x": "Google" }, manifest, pairIds: ["c0"], usdCap: 1, primaryCoders, fallbackCoders, transport }),
      (e) => e.code === "EXCLUDED_PRIMARY_FAMILY",
      JSON.stringify(spelled)
    );
    assert.equal(transport.calls.length, 0);
  }
  { // Duet's F4: "Meta" typed for a Gemini model
    const { primaryCoders, fallbackCoders } = cloneRosters();
    primaryCoders[2] = { family: "Meta", model_id: "gemini-3-pro", send_temperature_zero: true, estimated_call_usd: 0.001 };
    const transport = createFakeTransport();
    await assert.rejects(
      () => runGate({ modelFamilies: { ...TEST_MODEL_FAMILIES, "gemini-3-pro": "Google" }, manifest, pairIds: ["c0"], usdCap: 1, primaryCoders, fallbackCoders, transport }),
      (e) => e.code === "MODEL_FAMILY_MISMATCH"
    );
    assert.equal(transport.calls.length, 0);
  }
  { // a model_id that is not in the table, and no table at all
    const { primaryCoders, fallbackCoders } = cloneRosters();
    primaryCoders[2] = { ...primaryCoders[2], model_id: "unlisted-model" };
    await assert.rejects(() => runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 1, primaryCoders, fallbackCoders, transport: createFakeTransport() }), (e) => e.code === "UNKNOWN_MODEL_ID");
    const r2 = cloneRosters();
    await assert.rejects(() => runGate({ modelFamilies: undefined, manifest, pairIds: ["c0"], usdCap: 1, ...r2, transport: createFakeTransport() }), (e) => e.code === "MISSING_MODEL_FAMILY_TABLE");
  }
  { // duplicate primary family under two spellings
    const { primaryCoders, fallbackCoders } = cloneRosters();
    primaryCoders[2] = { family: "anthropic ", model_id: "claude-x", send_temperature_zero: true, estimated_call_usd: 0.001 };
    await assert.rejects(() => runGate({ modelFamilies: { ...TEST_MODEL_FAMILIES, "claude-x": "Anthropic" }, manifest, pairIds: ["c0"], usdCap: 1, primaryCoders, fallbackCoders, transport: createFakeTransport() }), /Duplicate family/);
  }
});


// ── Dot's C2 residual (round 13 item 5A, OMN-FP-1796757682433-5cf93860): a bill above the pinned estimate, and spend
// that rounds to zero ──
test("C2 residual: a bill above the pinned estimate halts before the next call; tiny charges never round to zero; null cost is invalid", async () => {
  const manifest = loadDefaultFixtures();
  const clean = (q) => ({ http_status: 200, stop_reason: "end_turn", text: q._meta.kind === "sentinel" ? defaultSentinelReply(q._meta.sentinel_id) : formatCleanReply() });
  { // Dot case 1: estimate 0.1, every response billed 0.7, usdCap 1 -> one call, charged 0.7, COST_ESTIMATE_EXCEEDED
    const { primaryCoders, fallbackCoders } = cloneRosters();
    for (const c of [...primaryCoders, ...fallbackCoders]) c.estimated_call_usd = 0.1;
    const transport = createFakeTransport({ handler: (q) => ({ ...clean(q), cost_usd: 0.7 }) });
    const r = await runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 1, primaryCoders, fallbackCoders, transport });
    assert.equal(transport.calls.length, 1);
    assert.equal(r.usd_spent, 0.7);
    assert.equal(r.halted_reason, "COST_ESTIMATE_EXCEEDED");
    assert.notEqual(r.pairs.c0.state, "GATE_PASS");
    const attempt = r.coders.flatMap((c) => c.attempts || [])[0];
    assert.equal(attempt.cost_usd, 0.7);
    assert.equal(attempt.charged_usd, 0.7);
  }
  { // Dot case 2: estimate 4e-9, usdCap 1e-8, no cost field -> each call is charged at least one 1e-8 unit; one call
    const { primaryCoders, fallbackCoders } = cloneRosters();
    for (const c of [...primaryCoders, ...fallbackCoders]) c.estimated_call_usd = 4e-9;
    const transport = createFakeTransport({ handler: (q) => clean(q) });
    const r = await runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 1e-8, primaryCoders, fallbackCoders, transport });
    assert.equal(transport.calls.length, 1);
    assert.equal(r.usd_spent, 1e-8);
    assert.equal(r.cost_unreported_calls, 1);
    assert.equal(r.halted_reason, "USD_CAP_REACHED");
    assert.notEqual(r.pairs.c0.state, "GATE_PASS");
    const attempt = r.coders.flatMap((c) => c.attempts || [])[0];
    assert.equal(attempt.cost_usd, null); // shown as unreported, not as $0
    assert.equal(attempt.charged_usd, 1e-8);
  }
  { // an explicit null cost is present and invalid: COST_INVALID after one call
    const { primaryCoders, fallbackCoders } = cloneRosters();
    const transport = createFakeTransport({ handler: (q) => ({ ...clean(q), cost_usd: null }) });
    const r = await runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 1, primaryCoders, fallbackCoders, transport });
    assert.equal(transport.calls.length, 1);
    assert.equal(r.halted_reason, "COST_INVALID");
  }
  { // a cap below one unit is refused before any call
    const { primaryCoders, fallbackCoders } = cloneRosters();
    const transport = createFakeTransport();
    await assert.rejects(() => runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 5e-9, primaryCoders, fallbackCoders, transport }), (e) => e.code === "INVALID_USD_CAP");
    assert.equal(transport.calls.length, 0);
  }
  { // exact cent amounts are not bumped by binary noise: 0.07 billed against a 0.07 estimate is not "exceeded"
    const { primaryCoders, fallbackCoders } = cloneRosters();
    for (const c of [...primaryCoders, ...fallbackCoders]) c.estimated_call_usd = 0.07;
    const transport = createFakeTransport({ handler: (q) => ({ ...clean(q), cost_usd: 0.07 }) });
    const r = await runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 10, primaryCoders, fallbackCoders, transport });
    assert.notEqual(r.halted_reason, "COST_ESTIMATE_EXCEEDED");
    assert.equal(r.usd_spent, Number((transport.calls.length * 0.07).toFixed(8)));
  }
});


// ── Dot's round-14 re-check (item 5A, OMN-FP-1796821320424-a8d2fe30): C2-4 and C2-5, both BLOCKING on 4dc46a9 ──
test("C2-4: a bill above the estimate halts even when both round to the same 1e-8 unit", async () => {
  const manifest = loadDefaultFixtures();
  const clean = (q) => ({ http_status: 200, stop_reason: "end_turn", text: q._meta.kind === "sentinel" ? defaultSentinelReply(q._meta.sentinel_id) : formatCleanReply() });
  const { primaryCoders, fallbackCoders } = cloneRosters();
  for (const c of [...primaryCoders, ...fallbackCoders]) c.estimated_call_usd = 4e-9;
  const transport = createFakeTransport({ handler: (q) => ({ ...clean(q), cost_usd: 8e-9 }) });
  const r = await runGate({ modelFamilies: TEST_MODEL_FAMILIES, manifest, pairIds: ["c0"], usdCap: 2e-8, primaryCoders, fallbackCoders, transport });
  assert.equal(transport.calls.length, 1);
  assert.equal(r.halted_reason, "COST_ESTIMATE_EXCEEDED");
  assert.notEqual(r.pairs.c0.state, "GATE_PASS");
});
test("C2-5: dollar-to-unit conversion is directional with no snapping across a unit boundary", () => {
  assert.equal(usdToUnitsFloor(0.009999999999999998), 999999);
  assert.equal(usdToUnitsCeil(0.010000000000000002), 1000001);
  assert.equal(usdToUnitsFloor(0.01), 1000000);
  assert.equal(usdToUnitsCeil(0.01), 1000000);
  assert.equal(usdToUnitsCeil(0.07), 7000000);
  assert.equal(usdToUnitsCeil(4e-9), 1);
  assert.equal(usdToUnitsFloor(4e-9), 0);
  assert.equal(usdToUnitsCeil(1e-8), 1);
  assert.equal(usdToUnitsCeil(0, { allowZero: true }), 0);
  assert.equal(usdToUnitsCeil(-1), null);
  assert.equal(usdToUnitsCeil(1e300), null);
});
