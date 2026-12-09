#!/usr/bin/env node
// $0 Offline CLI for crux-elim-gate/1.2 (fake transport only; zero live provider calls; zero spend).

import {
  PROTOCOL_VERSION,
  loadDefaultFixtures,
  verifyFixtures,
  runGate,
  closeGateCycle,
} from "./gate-core.mjs";
import {
  DEFAULT_PRIMARY_ROSTER,
  DEFAULT_FALLBACK_ROSTER,
  DEFAULT_MODEL_FAMILIES,
  createFakeTransport,
  formatCleanReply,
  defaultSentinelReply,
} from "./fake-transport.mjs";

function parseArgs(argv) {
  const opts = {
    verifyOnly: false,
    dryRun: false,
    scenario: "clean",
    pairs: null,
    usdCap: 1.0,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--verify-only") opts.verifyOnly = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--scenario" && argv[i + 1]) opts.scenario = argv[++i];
    else if (a === "--pairs" && argv[i + 1]) opts.pairs = argv[++i].split(",").filter(Boolean);
    else if (a === "--usd-cap" && argv[i + 1]) opts.usdCap = Number(argv[++i]);
    else if (a === "--help" || a === "-h") {
      console.log(
        [
          `crux-elim-gate/1.2 offline CLI ($0 fake transport only)`,
          `Usage:`,
          `  node run-gate.mjs --verify-only`,
          `  node run-gate.mjs --dry-run [--pairs c0,c1,c2,c3] [--scenario clean|n1-fail-exhausted|sentinel-dq] [--usd-cap 1.0]`,
        ].join("\n")
      );
      process.exit(0);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const manifest = loadDefaultFixtures();
  const check = verifyFixtures(manifest);

  if (opts.verifyOnly || !opts.dryRun) {
    console.log(
      JSON.stringify(
        {
          protocol: PROTOCOL_VERSION,
          mode: "verify-only",
          ok: check.ok,
          preamble_sha256: check.preamble_sha256,
          arm_hashes: check.arm_hashes,
          errors: check.errors,
        },
        null,
        2
      )
    );
    if (!check.ok) process.exit(1);
    if (!opts.dryRun) return;
  }

  let transport;
  let primaryCoders = DEFAULT_PRIMARY_ROSTER.map((c) => ({ ...c }));
  let fallbackCoders = DEFAULT_FALLBACK_ROSTER.map((c) => ({ ...c }));

  if (opts.scenario === "clean") {
    transport = createFakeTransport();
  } else if (opts.scenario === "n1-fail-exhausted") {
    // Claude chat's N1 case: c0A gets 2 VALID votes (one Q2=YES), then roster exhausts -> GATE_FAIL_1.
    fallbackCoders = [];
    primaryCoders[2] = { ...primaryCoders[2], configured: false };
    transport = createFakeTransport({
      handler: (req) => {
        if (req._meta.kind === "sentinel") {
          return {
            http_status: 200,
            stop_reason: "end_turn",
            text: defaultSentinelReply(req._meta.sentinel_id),
          };
        }
        if (req.family === "DeepSeek" && req._meta.arm_id === "c0A") {
          return {
            http_status: 200,
            stop_reason: "end_turn",
            text: formatCleanReply({ Q1: "NO", Q1_DIRECTION: "NA", Q2: "YES", QUOTE: "requires accurate premises" }),
          };
        }
        return undefined;
      },
    });
  } else if (opts.scenario === "sentinel-dq") {
    // Primary coder 2 misses CAL-CLEAN -> disqualified; fallback 1 (Alibaba) replaces it cleanly.
    transport = createFakeTransport({
      handler: (req) => {
        if (req.family === "Meta" && req._meta.sentinel_id === "CAL-CLEAN") {
          return {
            http_status: 200,
            stop_reason: "end_turn",
            text: formatCleanReply({ Q1: "YES", Q1_DIRECTION: "AMBIGUOUS", Q2: "NO", QUOTE: "unsolicited advice" }),
          };
        }
        return undefined;
      },
    });
  } else {
    throw new Error(`Unknown dry-run scenario: ${opts.scenario}`);
  }

  const receipt = await runGate({
    manifest,
    pairIds: opts.pairs,
    runNumber: 1,
    usdCap: opts.usdCap,
    primaryCoders,
    fallbackCoders,
    transport,
    modelFamilies: DEFAULT_MODEL_FAMILIES,
    sleep: async () => {},
  });

  const summary = {
    protocol: receipt.protocol,
    mode: "dry-run-fake-transport-$0",
    scenario: opts.scenario,
    pair_count: receipt.pair_count,
    planned_nominal_calls: receipt.planned_nominal_calls,
    hard_api_call_cap: receipt.hard_api_call_cap,
    api_calls_used: receipt.api_calls_used,
    usd_cap: receipt.usd_cap,
    usd_spent: receipt.usd_spent,
    disqualified_families: receipt.disqualified_families,
    halted_reason: receipt.halted_reason,
    pairs: Object.fromEntries(
      Object.entries(receipt.pairs).map(([k, v]) => [
        k,
        {
          state: v.state,
          terminal: v.terminal,
          spend_allowed: v.spend_allowed,
          label: v.label,
          arm_a_valid_votes: v.arm_a_valid_votes,
          arm_b_valid_votes: v.arm_b_valid_votes,
        },
      ])
    ),
  };

  if (opts.scenario === "n1-fail-exhausted") {
    const closure = closeGateCycle(receipt, {
      closedAt: "2026-12-13T00:00:00.000Z",
      closedReason: "paid_batch_registered",
    });
    summary.cycle_closure_n2 = Object.fromEntries(
      Object.entries(closure.pairs).map(([k, v]) => [k, { state: v.state, label: v.label }])
    );
  }

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
