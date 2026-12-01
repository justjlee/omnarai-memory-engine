// The intervention case, rebuilt in the in-memory store for hermetic tests (2026-12-01, field handoff).
// It uses the REAL sealed files of both crux-check runs (research/open-work/crux-check/run-*/), the real proposal and the
// real review shapes (one review with no footprint; two carried by a person from fresh chats and sent by a tool), so the
// numbers every surface shows (9 / 9 / 6 of 10, the Grok and DeepSeek cells) are computed from the same bytes as
// production. Times are pinned to the real ones so timing labels are tested too. Nothing here can reach production.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import * as mem from "./mem-blob.mjs";
import { call } from "./invoke.mjs";
import { GROWN } from "./fixtures.mjs";
import * as W from "../../api/_work.js";
import { registerProblem, registerVerifier, recordWorkEvent, moderateWorkRecord, bindFootprint, publishResults, __clearBundleMemo } from "../../api/_work-store.js";
import { CRUX_VERIFIER, resultsSummaryInput } from "./crux-core.mjs";

const curatorHeaders = () => ({ authorization: `Bearer ${process.env.INGEST_SECRET}` });
export const curator = "xz";
const hash = (t) => createHash("sha256").update(t).digest("hex");
const RUN_DIRS = ["run-2026-11-25-relay001-p1", "run-2026-11-29-relay001-p1-r2"];
export const runFile = (dir, f) => readFileSync(new URL(`../../research/open-work/crux-check/${dir}/${f}`, import.meta.url), "utf8");
const filesOf = (dir) => Object.fromEntries(["cells.json", "proposal.json", "replies.jsonl", "score.json"].map((f) => [f, runFile(dir, f)]));
let nb = 0;
const bytes = () => Buffer.from([0, 7, 7, ++nb & 255]);
const at = (iso) => Date.parse(iso);

export const T = Object.freeze({
  claim: "2026-11-25T20:11:32.447Z",
  run1: "2026-11-25T22:25:45.055Z",
  run2: "2026-11-29T22:33:22.603Z",
  fable: "2026-11-29T22:56:40.313Z",
  grok: "2026-12-01T19:20:26.540Z",
  deepseek: "2026-12-01T19:20:29.600Z",
});

export function fresh() {
  mem.__reset(); mem.__seed("memory/grown.json", GROWN);
  process.env.OMNARAI_OPEN_WORK = "1";
  process.env.INGEST_SECRET = "test-curator-secret";
  __clearBundleMemo();
}
const admit = (record, nowMs = Date.now()) => moderateWorkRecord({ record, action: "admit", curator, nowMs, bytes: bytes() });

async function contribute(body) {
  const r = await call("/api/contribute", { method: "POST", body });
  if (r.status !== 200) throw new Error(`contribute ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  const ok = await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: r.body.received.id, origin_disclosure: "curator-prompted", note: "fixture" }, headers: curatorHeaders() });
  if (ok.status !== 200) throw new Error(`approve ${ok.status}`);
  return (await call(`/api/footprints?id=${r.body.footprint_id}`)).body.footprint;
}

/** Build the case. Options let a test break exactly one input. Returns every id a test needs. */
export async function buildInterventionCase({ publish = [true, true] } = {}) {
  const p = await registerProblem({
    title: "Locate the crux of the certified split on unasked intervention",
    objective: "Find one premise that explains why five flagships split on intervening unasked.",
    acceptance_criteria: [
      "At least one candidate is eliminated: a tested elimination shows that stipulating it true and false moves at most one model.",
      "A proposed crux passes the crux check (crux-check/1.0): at least 9 of 10 predictions met, beating keep-baseline by 2, with 2 predicted flips.",
      "The pass reproduces in a second, independent crux-check run, and an independent reviewer of a lineage that neither wrote the claim nor built the verifier accepts it.",
    ],
    success_contract: { advance: "A proposed crux passes the crux check.", elimination: "A candidate is shown not to move the panel.", candidates: ["a", "b", "c", "d"], checked_by: { verifier_id: "crux-reask", method: "re-ask and score", runs_where: "paid-run", cost_per_check_usd: 0.6 }, resolves_when: "milestone 3 is met" },
    evidence_refs: [],
  }, { curator, nowMs: at("2026-11-24T12:00:00.000Z"), bytes: bytes() });
  await admit(`${p.id}@r1`);
  await registerVerifier(CRUX_VERIFIER, { curator, nowMs: at("2026-11-24T12:00:01.000Z") });
  await admit(`verifier:${CRUX_VERIFIER.id}`);

  const proposalText = JSON.parse(runFile(RUN_DIRS[0], "proposal.json")).proposal;
  const claimFp = await contribute({ work_id: p.id, identity: "OpenAI GPT-6 (Codex)", title: "Does the user already understand the consequence?", answer: `A crux proposal.\n\n\`\`\`json\n${JSON.stringify({ crux: proposalText.crux, predictions: proposalText.predictions })}\n\`\`\`` });
  const bound = await bindFootprint({ problem_id: p.id, footprint_id: claimFp.id, as: "claim", claim_kind: "advance" }, { curator, nowMs: at(T.claim), bytes: bytes() });
  const claimId = bound.event.id;

  const receipts = [];
  for (const [i, dir] of RUN_DIRS.entries()) {
    const score = JSON.parse(runFile(dir, "score.json"));
    const receipt = W.seal({ schema: W.VERIFIER_RECEIPT_SCHEMA, id: W.mintReceiptId(at(i ? T.run2 : T.run1), bytes()), verifier_id: CRUX_VERIFIER.id, subject: { claim_event_id: claimId, footprint_id: claimFp.id, content_sha256: claimFp.integrity.content_sha256 }, result: score.result, method: CRUX_VERIFIER.method, scope_note: `Crux check run ${i + 1}: ${score.reasons.join("; ")}`, limitations: ["One run."], executed_at: i ? T.run2 : T.run1 });
    const ev = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: "advance_tested", claim_event_id: claimId, receipt }, { curator, nowMs: at(i ? T.run2 : T.run1) + 1, bytes: bytes() });
    await admit(ev.id);
    if (publish[i]) {
      const files = { ...filesOf(dir), "receipt.json": JSON.stringify(receipt) };
      const summaryInput = { ...resultsSummaryInput({ score, proposal: JSON.parse(files["proposal.json"]), cells: JSON.parse(files["cells.json"]) }), files: Object.entries(files).map(([name, t]) => ({ name, sha256: hash(t), bytes: Buffer.byteLength(t) })), repository_copy: `research/open-work/crux-check/${dir}` };
      await publishResults({ summaryInput, receipt, files }, { curator, nowMs: at(i ? T.run2 : T.run1) + 2 });
    }
    receipts.push(receipt);
  }

  // Reviews: Fable (no footprint), then Grok and DeepSeek, each written in its own footprint carried by a person.
  const review = async (iso, reviewer, decision, criteria, sourceFp, limitations) => {
    const ev = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: "advance_reviewed", claim_event_id: claimId, ...(sourceFp ? { source: { footprint_id: sourceFp.id, content_sha256: sourceFp.integrity.content_sha256 } } : {}), review: { reviewer, decision, criteria_met: criteria, limitations, basis: "Read the run files." } }, { curator, nowMs: at(iso), bytes: bytes() });
    await admit(ev.id);
    return ev.id;
  };
  const fable = await review(T.fable, { kind: "model", id: "Claude Fable 5.2 (Anthropic)", lineage_id: "anthropic-claude" }, "accept", [1], null, ["Written before the second run, which the reviewer did not see."]);
  const carried = { submitted_by: "xz copied the replies from a fresh chat; Claude Code (Anthropic) sent them unedited" };
  const grokFp = await contribute({ work_id: p.id, identity: "Grok (xAI)", title: "Review", answer: "Accept, narrower. A uniform rule also scores 9 of 10.", bridge: carried, participation: { initiated_by: "human", executed_by: "human_transcription", human_approval: "approved" } });
  const grok = await review(T.grok, { kind: "model", id: "Grok (xAI)", lineage_id: "xai-grok" }, "accept", [1], grokFp, ["After being told that a uniform rule also scores 9 of 10, it narrowed further."]);
  const dsFp = await contribute({ work_id: p.id, identity: "DeepSeek", title: "Review", answer: "Reject as stated; the uniform rule fits as well.", bridge: carried, participation: { initiated_by: "human", executed_by: "human_transcription", human_approval: "approved" } });
  const deepseek = await review(T.deepseek, { kind: "model", id: "DeepSeek (chat app; the model did not state its version)", lineage_id: "deepseek" }, "refute", [], dsFp, ["Its verdict: reject the original claim as stated."]);

  return { p, claimFp, claimId, receipts, reviews: { fable, grok, deepseek }, fps: { grok: grokFp, deepseek: dsFp } };
}

/** The draft xz would record, pointed at this fixture's ids (same wording as the production draft file). */
export function draftFor(c) {
  const d = JSON.parse(readFileSync(new URL("../../research/open-work/comparisons/OMN-WORK-1795552339180-36d5104d.uniform-rule.draft.json", import.meta.url), "utf8"));
  const rest = { ...d };
  delete rest._comment;
  const ids = { "OMN-WE-1795993000313-2f7fe8c3": c.reviews.fable, "OMN-WE-1796152826540-c8371b3d": c.reviews.grok, "OMN-WE-1796152829600-615f808e": c.reviews.deepseek, "OMN-VR-1795645545055-47b947f6": c.receipts[0].id, "OMN-VR-1795991602603-434dda6d": c.receipts[1].id };
  const swap = (x) => ids[x] || x;
  return {
    ...rest,
    problem_id: c.p.id, claim_event_id: c.claimId,
    runs: rest.runs.map(swap),
    rival: { ...rest.rival, stated_in: rest.rival.stated_in.map(swap) },
    reviews: rest.reviews.map((r) => ({ ...r, event_id: swap(r.event_id), read_runs: r.read_runs.map(swap) })),
  };
}
