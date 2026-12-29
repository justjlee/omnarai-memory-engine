// Crediting path for Design uptake, milestone 2 (OMN-WORK-1797452729705-7310c516): the registered run "design-uptake-001:
// pass or fail". Claude Code (Anthropic), 24 Dec 2026, relay #41; curator-prompted; initiated by xz. TEST-ONLY until the
// curator registers the verifier. $0: data only. No file, clock, key or network is read here: the caller hands over bytes.
//
// DISCLOSED: Anthropic is the designer's family, the one this problem measures (DU-CL9). This file judges no draft and
// sets no value: it re-runs xAI's pinned scorer on the two checkers' labels and refuses what does not match. Its author
// did not read the lessons to write it (only the list's layout, words hidden). It needs a review from outside Anthropic.
//
//   PASS → "pass", FAIL → "fail". INCONCLUSIVE and NO ANSWER never make a receipt (milestone 2 text; DU-CL17).
//   V1 the scorer, the frozen list, the lessons file made from it, the values file and the draft list are pinned by sha256;
//      the last two by a PUBLIC footprint that states both hashes. V2 the scorer runs again and must give the result back
//      byte for byte. V3 the pairs are the scorer's own K x N. V4 TEST-ONLY never mixes with the real path. V5 cutoff <=
//      pin footprint < labels < claim <= receipt, verifier registered before the labels. V6 every pair is in the receipt.
//      V7 no input has a default. V8 strict JSON (the scorer's reader).
//   A fail receipt refutes its claim and a refuted claim takes no review, so an eligible accepting review must already be
//   on the claim (REVIEW_FIRST), whatever the answer.
import { seal, isIntact, validateReceipt, deriveWorkPacket, RECEIPT_ID_RE } from "../../api/_work.js";
import { score, strictParse, sha256 } from "./design-uptake-001-scorer.mjs";

export const DU_PROBLEM_ID = "OMN-WORK-1797452729705-7310c516";
export const DU_MILESTONE_INDEX = 1; // 0-based: milestone 2
export const DU_VERIFIER = Object.freeze({
  id: "design-uptake-001",
  kind: "deterministic-test",
  description: `Design uptake (${DU_PROBLEM_ID}) milestone 2: re-runs the pinned scorer on the two checkers' labels, the frozen lessons list and the pinned draft list, requires its result back byte for byte, and checks the pins, roles and time order against the public record. It judges no draft.`,
  method: Object.freeze({ name: "design-uptake-result-to-receipt", version: "du-receipt/1" }),
  lineage_id: null,
  runs_where: "data-only",
  cost_per_check_usd: 0,
  code: Object.freeze({ path: "scripts/lib/du-crediting.mjs" }),
});
export const DU_SCORER_SHA256 = "f44097b9f4ec6ec605753aacb8cb634d882de05246391e8220ac4c6c3048cc43";
/** What the curator has recorded: DL-0131 (roles), the milestone-1 act, DL-0135 (milestone-2 values),
 *  DL-0142 (the draft list closes at the moment the second eligible draft is registered; the bound is unchanged). */
export const DU_DECIDED = Object.freeze({
  frozen_list_sha256: "c80ccb2c4546f03d463acd5fbed3debf84656241ee53044c4ae0d54aba20753e",
  K: 10,
  values: Object.freeze({ N: 2, embodied_threshold: 0.5, cited_threshold: 0.5, agreement_floor: 0.8, agreement_below_floor_rule: "c", designer_family: "Anthropic", list_maker_family: "OpenAI", m1_freeze_act_at: "2026-12-18T18:11:10.561Z" }),
  bound_day: "2027-01-31",
  barred_family: "Meta",
  checker_families: Object.freeze(["Google", "Mistral"]),
});
// DU-CL20: none of these families reviews milestone 2 (the two checkers' own families are added from the labels).
const LINEAGE = Object.freeze({ anthropic: "anthropic-claude", openai: "openai-gpt", google: "google-gemini", mistral: "mistral-ai", meta: "meta-llama", xai: "xai-grok", moonshot: "moonshot-kimi", "z.ai": "zai-glm" });

const fail = (code, msg) => { const e = new Error(`${code}: ${msg}`); e.code = code; throw e; };
const need = (ok, code, msg) => { if (!ok) fail(code, msg); };
const t = (v) => Date.parse(v);
const fam = (s) => String(s).trim().toLowerCase();
const isUtc = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(v) && !Number.isNaN(t(v));
const lineageOf = (family) => LINEAGE[fam(family)] ?? null;

/** The frozen list (the exact bytes between BEGIN LIST and END LIST) → the scorer's lessons file, as bytes. Words are
 *  carried over unchanged; the source is the id that opens the D line (DU-CL14). Any other layout is refused. */
export function lessonsFromFrozenList(bytes, { testOnly = false } = {}) {
  need(bytes != null, "MISSING_INPUT", "the frozen list is required (V7)");
  const lessons = Buffer.from(bytes).toString("utf8").split("\n\n").map((block, i) => {
    const m = /^(\d+)\. [^\n]+\nP: ([^\n]+)\nS: ([^\n]+)\nD: ([A-Za-z0-9-]+) \| [^\n]+$/.exec(block);
    need(m && Number(m[1]) === i + 1, "BAD_LIST", `lesson ${i + 1} of the frozen list is not "n. / P: / S: / D: <source id> | ..."`);
    return { id: `L${m[1]}`, source: m[4], precondition: m[2], signature: m[3] };
  });
  return Buffer.from(`${JSON.stringify({ schema: "design-uptake-001-lessons/0.1", ...(testOnly ? { test_only: true } : {}), lessons }, null, 1)}\n`);
}

const RUN_FILES = ["resultBytes", "draftsBytes", "checkerABytes", "checkerBBytes"];
/** One scored run, scored again. Returns the parsed files; the result must come back byte for byte (V2). */
function rescore(run, { valuesBytes, lessonsBytes, testOnly }, what) {
  for (const k of RUN_FILES) need(run?.[k] != null, "MISSING_INPUT", `${what}: ${k.replace("Bytes", "")} is required; it has no default (V7)`);
  const p = (b, name) => strictParse(Buffer.from(b).toString("utf8"), name);
  const files = { values: p(valuesBytes, "values"), lessons: p(lessonsBytes, "lessons"), drafts: p(run.draftsBytes, "drafts"), checkers: [p(run.checkerABytes, "checker A"), p(run.checkerBBytes, "checker B")] };
  const again = score({ ...files, testOnly, shas: { values: sha256(valuesBytes), lessons: sha256(lessonsBytes), drafts: sha256(run.draftsBytes), checkers: [sha256(run.checkerABytes), sha256(run.checkerBBytes)] } });
  need(Buffer.from(`${JSON.stringify(again, null, 1)}\n`).equals(Buffer.from(run.resultBytes)), "RESCORE_MISMATCH", `${what}: the pinned scorer does not give this result back byte for byte (it says ${again.answer})`);
  return { ...files, result: again };
}

/** Every check that needs only the files. */
export function checkDuRun({ frozenListBytes, scorerBytes, valuesBytes, lessonsBytes, attempt, first = null, allowTestOnly = false, ...run }) {
  for (const [k, v] of Object.entries({ "the scorer file": scorerBytes, "the values file": valuesBytes, "the lessons file": lessonsBytes })) need(v != null, "MISSING_INPUT", `${k} is required; it has no default (V7)`);
  need(sha256(scorerBytes) === DU_SCORER_SHA256, "PIN_MISMATCH", `the scorer is ${sha256(scorerBytes).slice(0, 12)}, not the reviewed ${DU_SCORER_SHA256.slice(0, 12)} (V1)`);
  need(attempt === 1 || attempt === 2, "BAD_ATTEMPT", "attempt must be 1 or 2; it has no default");
  const testOnly = strictParse(Buffer.from(valuesBytes).toString("utf8"), "values")?.test_only === true;
  need(!testOnly || allowTestOnly, "TEST_ONLY", "TEST-ONLY files are never credited (V4)");
  need(Buffer.from(lessonsBytes).equals(lessonsFromFrozenList(frozenListBytes, { testOnly })), "LESSONS_NOT_FROZEN", "the lessons file is not what the frozen list gives, word for word (V1)");
  const shared = { valuesBytes, lessonsBytes, testOnly };
  const r = rescore(run, shared, "this run"), v = r.values, families = r.checkers.map((c) => fam(c.family)).sort();
  if (!testOnly) {
    const D = DU_DECIDED;
    need(sha256(frozenListBytes) === D.frozen_list_sha256 && r.lessons.lessons.length === D.K, "PIN_MISMATCH", "the frozen list is not the one the milestone-1 act records (V1)");
    for (const [k, x] of Object.entries(D.values)) need(v[k] === x, "NOT_DECIDED", `values.${k} is ${JSON.stringify(v[k])}; the curator decided ${JSON.stringify(x)} (DL-0131, DL-0135)`);
    need(v.m2_bound_at.startsWith(D.bound_day), "NOT_DECIDED", `the bound is ${D.bound_day} (DL-0135)`);
    need(v.barred_families.some((f) => fam(f) === fam(D.barred_family)), "NOT_DECIDED", `${D.barred_family} holds no role (DL-0131): name it in barred_families`);
    for (const f of [...v.barred_families, ...r.checkers.map((c) => c.family)]) need(lineageOf(f), "UNKNOWN_FAMILY", `${f} has no known lineage id here, so a reviewer of that family could not be told apart (DU-CL20)`);
    if (attempt === 1) need(families.join() === D.checker_families.map(fam).join(), "NOT_DECIDED", `the checkers are ${D.checker_families.join(" and ")} (DL-0135), not ${families.join(" and ")}`);
  }
  need(r.result.answer === "PASS" || r.result.answer === "FAIL", "NOT_AN_ANSWER", `${r.result.answer} meets nothing and makes no receipt: ${r.result.reason}`);

  // DL-0142: the list closes when the N-th eligible draft registers, so nothing scored was chosen by picking a date.
  const last = r.drafts.drafts.find((d) => d.id === r.result.scored_drafts.at(-1));
  need(t(r.drafts.cutoff) === t(last.registered_at), "NOT_DECIDED", `the list's cutoff ${r.drafts.cutoff} is not the moment the last scored draft was registered, ${last.registered_at} (DL-0142)`);

  // The one re-check (milestone 2 text; DU-CL7, DU-CL19): bound to the INCONCLUSIVE run it follows.
  let prior = null;
  if (attempt === 1) need(first === null, "BAD_ATTEMPT", "attempt 1 has no earlier run; one given with it is refused, never ignored");
  else {
    need(first !== null, "BAD_ATTEMPT", "attempt 2 needs the first run's result, draft list and both label files");
    const f = rescore(first, shared, "the first run");
    need(f.result.answer === "INCONCLUSIVE", "BAD_ATTEMPT", `the first run is ${f.result.answer}: only an INCONCLUSIVE earns a re-check`);
    const causes = f.result.inconclusive_causes.map((c) => c.cause), has = (c) => causes.includes(c);
    need(!has("zero credited applicable pairs"), "NOT_DECIDED", "which drafts an extended re-check scores is not decided (scorer README Q5): the curator's choice comes first");
    need(f.drafts.fetch === "failed" || sha256(first.draftsBytes) === sha256(run.draftsBytes), "BAD_ATTEMPT", "the re-check is on the same drafts (DU-CL19): the draft list changed");
    if (has("agreement below floor")) {
      need(v.agreement_below_floor_rule !== "a", "BAD_ATTEMPT", "rule (a) closes the milestone; there is no re-check");
      need(v.agreement_below_floor_rule !== "b", "NOT_DECIDED", "which drafts an extended re-check scores is not decided (scorer README Q5)");
      need(!r.checkers.some((c) => f.checkers.some((o) => fam(o.checker) === fam(c.checker))), "BAD_ATTEMPT", "rule (c) asks for a fresh checker pair; a checker of the first run is back");
    }
    need(Math.max(...f.checkers.map((c) => t(c.labelled_at))) < Math.min(...r.checkers.map((c) => t(c.labelled_at))), "BAD_ATTEMPT", "the re-check's labels must be later than the first run's");
    prior = { causes, sha256: sha256(first.resultBytes), checkers: f.checkers };
  }
  return { ...r, testOnly, attempt, prior, answer: r.result.answer === "PASS" ? "pass" : "fail",
    hashes: { result: sha256(run.resultBytes), values: sha256(valuesBytes), lessons: sha256(lessonsBytes), drafts: sha256(run.draftsBytes), checker_A: sha256(run.checkerABytes), checker_B: sha256(run.checkerBBytes), frozen_list: sha256(frozenListBytes) } };
}

/** What the public record must say. `pub` is loadPublicWork()'s value. */
export function checkDuRecord(c, pub, { problemId, claimEventId, pinFootprintId }) {
  need(c.testOnly || problemId === DU_PROBLEM_ID, "WRONG_PROBLEM", `${DU_VERIFIER.id} answers ${DU_PROBLEM_ID}, not ${problemId}`);
  const problem = pub.problems.filter((p) => p.id === problemId).at(-1);
  need(problem, "NOT_PUBLIC", `${problemId} is not a public problem`);
  const packet = deriveWorkPacket({ problem, events: pub.events.filter((e) => e.problem_id === problemId), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results });
  const labelled = [...c.checkers, ...(c.prior?.checkers ?? [])].map((x) => t(x.labelled_at)), firstLabel = Math.min(...labelled), lastLabel = Math.max(...labelled);
  const act = packet.curator_acts.find((a) => a.milestone === 0 && a.occurred_at === c.values.m1_freeze_act_at);
  need(act && act.note.includes(c.hashes.frozen_list), "ACT_MISMATCH", "no public milestone-1 act of that time records this frozen list");
  const ver = pub.verifiers.find((v) => v.id === DU_VERIFIER.id);
  need(ver && ver.method.name === DU_VERIFIER.method.name && ver.method.version === DU_VERIFIER.method.version, "VERIFIER_NOT_REGISTERED", `${DU_VERIFIER.id} is not publicly registered with this method`);
  need(t(ver.registered_at) < firstLabel, "VERIFIER_LATE", `the verifier was registered ${ver.registered_at}, after a checker labelled`);
  // The pin: a public footprint on this problem that states both sha256s, after the list's cutoff and before any label.
  const pin = packet.attempts.find((a) => a.footprint_id === pinFootprintId), pinText = JSON.stringify(pub.publicFootprints.find((f) => f.id === pinFootprintId) ?? null);
  need(pin && [c.hashes.values, c.hashes.drafts].every((h) => pinText.includes(h)), "PIN_NOT_PUBLIC", `no public attempt ${pinFootprintId} on this problem states the sha256 of both the values file and the draft list`);
  need(t(pin.occurred_at) >= t(c.drafts.cutoff), "PIN_EARLY", `the draft list was pinned ${pin.occurred_at}, before its cutoff ${c.drafts.cutoff}: it cannot be complete`);
  need(t(pin.occurred_at) < firstLabel, "PIN_LATE", "a checker labelled before the values and the draft list were pinned (V5)");
  // The draft list against the engine's own (DU-CL15): each entry is that problem's registered text and time.
  const born = (id) => pub.problems.filter((p) => p.id === id).map((p) => p.registered_at).sort()[0];
  for (const d of c.drafts.drafts) {
    need(pub.problems.some((p) => p.id === d.id && p.integrity?.content_sha256 === d.content_sha256 && t(p.registered_at) <= t(c.drafts.cutoff)), "DRAFT_NOT_PUBLIC", `draft ${d.id} at ${d.content_sha256.slice(0, 12)} is not a public problem text by the cutoff`);
    need(born(d.id) === d.registered_at, "DRAFT_NOT_PUBLIC", `draft ${d.id} was registered ${born(d.id)}, not ${d.registered_at}`);
  }
  const listed = new Set(c.drafts.drafts.map((d) => d.id));
  const unlisted = [...new Set(pub.problems.map((p) => p.id))].filter((id) => !listed.has(id) && t(born(id)) > t(c.values.m1_freeze_act_at) && t(born(id)) <= t(c.drafts.cutoff)).sort();
  const claim = packet.claims.find((x) => x.claim_event_id === claimEventId);
  need(claim, "BAD_SUBJECT", `${claimEventId} is not a public claim on ${problemId}`);
  need(t(claim.claimed_at) > lastLabel, "BAD_SUBJECT", "the claim is older than the labels: the receipt goes on the run's own new claim");
  need(!["refuted", "superseded"].includes(claim.state), "BAD_SUBJECT", `the claim is ${claim.state}`);
  // DU-CL20 (and DL-0131 for Meta). An unknown lineage cannot be shown to be outside these, so it does not count.
  const barred = [c.values.designer_family, c.values.list_maker_family, ...c.values.barred_families, ...c.checkers.map((x) => x.family), ...(c.prior?.checkers ?? []).map((x) => x.family)];
  const barredLineages = barred.map((f) => lineageOf(f) ?? fam(f));
  const review = claim.reviews.find((x) => x.decision === "accept" && x.criteria_met.includes(DU_MILESTONE_INDEX) && x.reviewer.kind === "model" && x.reviewer.lineage_id && x.reviewer.lineage_id !== "unresolved" && x.reviewer.lineage_id !== claim.author.lineage_id && !barredLineages.includes(x.reviewer.lineage_id));
  need(review, "REVIEW_FIRST", "record the accepting review for milestone 2 on this claim first, from a family that is not the designer's, the list-maker's or a checker's (DU-CL20). A fail receipt closes the claim to reviews");
  return { subject: { claim_event_id: claim.claim_event_id, footprint_id: claim.footprint_id, content_sha256: claim.content_sha256 }, claim, pin, act, verifier: ver, review, unlisted };
}

const CODE = { "NOT APPLICABLE": "N", ABSENT: "A", "EMBODIED NOT CITED": "E", "EMBODIED AND CITED": "C" };
function pack(head, items, room) {
  const out = []; let cur = head;
  for (const x of items) { if (cur.length + x.length + 2 > 980) { out.push(cur); cur = head; } cur += `${cur === head ? "" : ", "}${x}`; }
  out.push(cur);
  need(out.length <= room, "TOO_LONG", `${out.length} lines of pairs do not fit in the receipt (V6)`);
  return out;
}

/** The run → a sealed receipt for record-receipt. */
export function duReceipt({ pub, problemId, claimEventId, pinFootprintId, id, executedAt, ...input }) {
  const c = checkDuRun(input), rec = checkDuRecord(c, pub, { problemId, claimEventId, pinFootprintId }), R = c.result, P = R.pooled, H = c.hashes;
  need(RECEIPT_ID_RE.test(id || ""), "BAD_ID", "receipt id must be OMN-VR-<13 digits>-<8 hex>");
  need(isUtc(executedAt) && t(executedAt) >= t(rec.claim.claimed_at), "BAD_TIME", "the receipt cannot be earlier than its claim");
  const mark = c.testOnly ? "[TEST-ONLY, not study evidence] " : "", D = R.scored_drafts;
  const scope_note = `${mark}Design uptake (${problemId}) milestone 2 answer: ${c.answer} (attempt ${c.attempt}). ${R.K} lessons x ${D.length} drafts = ${R.agreement.pairs} pairs; the two checkers agree on ${R.agreement.share.fraction} (floor ${R.agreement.floor}). Of ${P.applicable} applicable agreed pairs, ${P.embodied} are embodied (needs ${P.embodied_threshold}: ${P.embodied_gate}); of those, ${P.cited} name the lesson's source (needs ${P.cited_threshold}: ${P.cited_gate}). It measures uptake with the list public and the designer told of it, not in ignorance of it.`;
  const limitations = [
    ...(c.testOnly ? ["TEST-ONLY: built for a rehearsal on a local store; never record it on the live engine."] : []),
    "Counts the checkers' labels; reads no draft and does not show that a label is right. A draft's first filing time and who originated it are the pinned list's word. The converter was written by the designer's family (Anthropic), disclosed; the scorer by xAI.",
    `Scored drafts: ${D.map((d, i) => `d${i + 1} = ${d}`).join("; ")}. Checkers: ${c.checkers.map((x, i) => `${"AB"[i]} ${x.checker} (${x.family}), ${x.labelled_at}`).join("; ")}.`,
    `Registered after the milestone-1 act and by the cutoff but not on the pinned list: ${rec.unlisted.length ? rec.unlisted.slice(0, 15).join(", ") + (rec.unlisted.length > 15 ? ` and ${rec.unlisted.length - 15} more` : "") : "none"}. Each must be another seat's draft (DU-CL11).`,
    `Files (sha256): result ${H.result}; values ${H.values}; lessons ${H.lessons}; frozen list ${H.frozen_list}; draft list ${H.drafts}; labels A ${H.checker_A}; labels B ${H.checker_B}; scorer ${DU_SCORER_SHA256}.`,
    `Times: act ${rec.act.occurred_at}; verifier registered ${rec.verifier.registered_at}; cutoff ${c.drafts.cutoff}; pinned ${rec.pin.occurred_at} (${pinFootprintId}); claim ${rec.claim.claimed_at}; review ${rec.review.event_id}.${c.prior ? ` First run INCONCLUSIVE (${c.prior.causes.join(", ")}), result ${c.prior.sha256}.` : ""}`,
  ];
  const pairs = R.pairs.map((p) => `${p.lesson}/d${D.indexOf(p.draft) + 1} ${CODE[p.A]}${CODE[p.B]}`);
  limitations.push(...pack("Pairs (checker A then B; N not applicable, A absent, E embodied not cited, C embodied and cited; unlike letters are disputed, not credited): ", pairs, 12 - limitations.length));
  const body = { schema: "verifier-receipt/1.0", id, verifier_id: DU_VERIFIER.id, subject: rec.subject, result: c.answer, method: { ...DU_VERIFIER.method }, scope_note, limitations, executed_at: executedAt, cost: { usd: 0, model_tokens: 0 } };
  const errors = validateReceipt(body);
  need(!errors.length, "BAD_RECEIPT", errors.join("; "));
  const r = seal(body);
  need(isIntact(r), "BAD_RECEIPT", "sealing failed");
  return r;
}
