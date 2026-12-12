// replay-va.mjs — Round 30 item VA (Vibe, Mistral Large 4): receipt replay, milestone 1.
// Replays receipt OMN-VR-1796502000000-9856ca53 from the public record alone.
// Runs at repo root checked out at TARGET (4b400745d22324925cbc96667641e0423cfeeba1).
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import * as Q from "./scripts/lib/q5-legibility-core.mjs";

// canonicalJSON copied verbatim from api/_footprints.js at 4b40074 (its sha256 is printed below)
function canonicalJSON(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJSON).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((k) => JSON.stringify(k) + ":" + canonicalJSON(value[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const sha256file = (p) => sha256(readFileSync(p));

const TARGET = "4b400745d22324925cbc96667641e0423cfeeba1";
const RAW = "https://raw.githubusercontent.com/justjlee/omnarai-memory-engine/" + TARGET + "/";
const inputs = [];
const note = (label, url, sha) => inputs.push({ input: label, url, sha256: sha });

const out = { row: null, fields: {}, inputs, checks: [] };
const fail = (field, expected, got) => { out.row = "MISMATCH"; out.fields[field] = { expected, got }; };

try {
  // --- local public run files at the pinned commit ---
  const p1scored = JSON.parse(readFileSync("analysis/q5-legibility/phase1/scored.json", "utf8"));
  const p1rscored = JSON.parse(readFileSync("analysis/q5-legibility/phase1-rerun/scored.json", "utf8"));
  const combined = JSON.parse(readFileSync("analysis/q5-legibility/phase1-combined/results.json", "utf8"));
  note("phase1/scored.json", RAW + "analysis/q5-legibility/phase1/scored.json", sha256file("analysis/q5-legibility/phase1/scored.json"));
  note("phase1-rerun/scored.json", RAW + "analysis/q5-legibility/phase1-rerun/scored.json", sha256file("analysis/q5-legibility/phase1-rerun/scored.json"));
  note("phase1-combined/results.json", RAW + "analysis/q5-legibility/phase1-combined/results.json", sha256file("analysis/q5-legibility/phase1-combined/results.json"));
  note("scripts/lib/q5-legibility-core.mjs (verdict/mergeGrades rule code)", RAW + "scripts/lib/q5-legibility-core.mjs", sha256file("scripts/lib/q5-legibility-core.mjs"));
  note("api/_footprints.js (canonicalJSON source, copied verbatim)", RAW + "api/_footprints.js", sha256file("api/_footprints.js"));

  // --- the public packet (receipt + credited claim) ---
  const PACKET_URL = "https://engine.omnarai.org/api/open-work?id=OMN-WORK-1796483167585-e6e4ef2d&format=packet";
  const res = await fetch(PACKET_URL, { headers: { "x-omnarai-self": "1", "user-agent": "omnarai-receipt-replay/1 (automated-test)" } });
  if (!res.ok) { out.row = "CANNOT REPRODUCE"; out.fields.fetch = { url: PACKET_URL, status: res.status, looked: "engine public API with x-omnarai-self: 1" }; }
  else {
    const packetText = await res.text();
    note("open-work packet (claim + receipt projection)", PACKET_URL + " (header x-omnarai-self: 1)", sha256(packetText));
    const packet = JSON.parse(packetText);
    const claim = packet.claims.find((c) => c.claim_event_id === "OMN-WE-1796504002375-fde0eb7e");
    const test = claim.tests.find((t) => t.receipt_id === "OMN-VR-1796502000000-9856ca53");

    // --- recompute every session from the raw scorers' grade lists ---
    const itemIds = p1scored[0].merged.map((m) => m.id);
    const byKey = new Map(); // combination rule: phase1-rerun overrides phase1 per (family, n)
    const srcOf = {};
    for (const [src, arr] of [["phase1", p1scored], ["phase1-rerun", p1rscored]]) {
      for (const e of arr) {
        const [a, b] = e.scorers;
        const { merged, score } = Q.mergeGrades(itemIds, a && a.grades ? a.grades : [], b && b.grades ? b.grades : []);
        const storedMatch = JSON.stringify(merged) === JSON.stringify(e.merged) && (e.score == null ? score == null || !e.scored : Math.abs(score - e.score) < 1e-12);
        byKey.set(e.family + "|" + e.n, { family: e.family, scored: !!e.scored, score: e.scored ? score : null, merged });
        srcOf[e.family + "|" + e.n] = src + (storedMatch ? "" : " (STORED MISMATCH)");
      }
    }
    const sessions = [...byKey.values()];
    out.checks.push("recomputed merged grades + session scores from scored.json via repo mergeGrades; override rule: " + JSON.stringify(srcOf));

    // cross-check against the harness's own combined file
    const combinedSessions = combined.sessions.map((s) => s.family + "|" + s.n + " score=" + s.score + " run=" + s.run);
    out.checks.push("phase1-combined/results.json sessions: " + JSON.stringify(combinedSessions));

    // --- apply the repository's own verdict() ---
    const v = Q.verdict(sessions, itemIds);
    const famScores = {};
    for (const f of v.families) famScores[f.family] = { score: f.score, sessions_scored: f.sessions_scored, passes: f.passes };
    out.fields.verdict_recomputed = { result: v.result, complete_families: v.complete_families, families: famScores };
    out.fields.verdict_receipt = { result: test.result, scope_note: test.scope_note };

    // expected values the receipt credits, parsed from its own scope_note
    const scopeScores = {};
    for (const m of test.scope_note.matchAll(/([A-Za-z]+) (0\.\d+)/g)) scopeScores[m[1]] = Number(m[2]);
    const completeExpected = /([a-z]+) families completed/.exec(test.scope_note);
    const wordNum = { four: 4, five: 5, three: 3 };
    const completeReceipt = completeExpected ? wordNum[completeExpected[1]] : null;

    // --- rebuild the receipt content_sha256 from the packet fields ---
    const receipt = {
      schema: "verifier-receipt/1.0",
      id: test.receipt_id,
      verifier_id: test.verifier_id,
      subject: { claim_event_id: claim.claim_event_id, footprint_id: claim.footprint_id, content_sha256: claim.content_sha256 },
      result: test.result,
      method: test.method,
      scope_note: test.scope_note,
      limitations: test.limitations,
      executed_at: test.executed_at,
      cost: test.cost
    };
    const hashWithCost = sha256(canonicalJSON(receipt));
    const receiptNoCost = { ...receipt }; delete receiptNoCost.cost;
    const hashNoCost = sha256(canonicalJSON(receiptNoCost));
    out.fields.receipt_hash = { published: test.receipt_sha256, rebuilt_with_cost: hashWithCost, rebuilt_without_cost: hashNoCost };

    // --- the row ---
    let row = "REPRODUCED";
    if (v.result !== test.result) { row = "MISMATCH"; fail("result", test.result, v.result); }
    if (v.complete_families !== completeReceipt || v.complete_families !== combined.complete_families) { row = "MISMATCH"; fail("complete_families", completeReceipt, v.complete_families); }
    for (const f of v.families) {
      const exp = scopeScores[f.family];
      const got = f.score == null ? null : Number(f.score.toFixed(3));
      if (exp == null || got == null || exp !== got) { row = "MISMATCH"; fail("family_score:" + f.family, exp, got); }
    }
    const hashOk = hashWithCost === test.receipt_sha256 ? "with_cost" : hashNoCost === test.receipt_sha256 ? "without_cost" : null;
    if (!hashOk) { row = "MISMATCH"; fail("receipt content_sha256", test.receipt_sha256, hashWithCost); }
    else out.fields.hash_variant = hashOk;
    if (row === "REPRODUCED") out.row = "REPRODUCED";
  }
} catch (e) {
  out.row = "CANNOT REPRODUCE";
  out.fields.error = String(e && e.message || e);
}
console.log("REPLAY-ROW " + JSON.stringify(out.row));
console.log(JSON.stringify(out, null, 1));
