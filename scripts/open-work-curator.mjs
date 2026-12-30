#!/usr/bin/env node
// Open Work curator tool (decision D-003: the curator registers, admits and binds; there is no public write route).
// Everything defaults to a DRY RUN that prints what it would write. Nothing is written without --yes.
//
//   node scripts/open-work-curator.mjs list                               public problems + pending counts (read-only)
//   node scripts/open-work-curator.mjs register <drafts.json> <draft_key>  write a problem (private until admitted)
//   node scripts/open-work-curator.mjs admit <OMN-WORK-…@r1 | OMN-WE-… | OMN-WC-… | verifier:<slug>> [--note "…"]
//   node scripts/open-work-curator.mjs retract <same record forms> --note "why"   hides a public record at once (append-only;
//                                         the record stays stored). The rollback for one comparison.
//   node scripts/open-work-curator.mjs bind <OMN-WORK-…> <OMN-FP-…> attempt|claim [--kind advance|elimination] [--candidate <n>]
//                                         binds an ADMITTED footprint to a problem (records the event and admits it);
//                                         a claim may say which success-contract candidate it supports or eliminates
//   node scripts/open-work-curator.mjs register-verifier crux-reask|<freshness id>   the crux check (scripts/lib/crux-core.mjs) or the
//                                         Freshness 001 verifier (scripts/lib/freshness-001-verifier.mjs)
//   node scripts/open-work-curator.mjs publish-results <run-dir> [--repository-copy "<repo>: <path>"]
//                                         a recorded receipt's FULL results (every file of the run, verbatim) plus a
//                                         rule-built summary, so every surface links them (2026-11-25). Run it right
//                                         after record-receipt. The receipt must already sit on a public test.
//   node scripts/open-work-curator.mjs record-receipt <OMN-WORK-…> <OMN-WE-claim> <receipt.json>
//                                         a sealed verifier receipt → advance_tested (pass/inconclusive/error) or
//                                         advance_refuted (fail; withdrawn-evidence-001: advance_tested, WE-CL7); the
//                                         projection decides what it changes
//   node scripts/open-work-curator.mjs revise <revision-draft.json> [--criteria-change]
//                                         a NEW revision of a public problem (append-only: supersedes the current one,
//                                         edits nothing). The draft names the revision it replaces and its hash; the dry
//                                         run lists every changed field, old and new, and what the projection would show.
//                                         Written PRIVATE: it goes public only on `admit <OMN-WORK-…>@r<n>`.
//   node scripts/open-work-curator.mjs review <review-draft.json>      (criteria_met is 0-BASED: [0] credits milestone 1)
//                                         an independent review of a tested claim → advance_reviewed (admitted). Refused
//                                         if the projection would refuse it; the projection decides what it changes.
//   node scripts/open-work-curator.mjs compare <comparison-draft.json>
//                                         a sourced comparison of a claim's registered forecast with a rival (2026-12-01,
//                                         api/_work-compare.js). The dry run resolves every hash from the public record and
//                                         prints exactly what readers would see, computed from the sealed results. --yes
//                                         writes it PRIVATE; it shows only after `admit <OMN-WC-…>`. Idempotent; a
//                                         correction is recorded as the next version and supersedes the previous one.
//   node scripts/open-work-curator.mjs act <OMN-WORK-…> <milestone #> --note "what was decided" --evidence "<commit|receipt|record id>"
//                                         a curator decision that meets a curator_act milestone (2026-12-05)
//   node scripts/open-work-curator.mjs retire <OMN-WORK-…> --note "why it closes unsolved"
//   node scripts/open-work-curator.mjs seal <closing-draft.json>      seal the closing record of a solved/retired problem
//   node scripts/open-work-curator.mjs claim-subject <OMN-WORK-…> <OMN-WE-claim>
//                                         prints the bound claim's {claim_event_id, footprint_id, content_sha256}: the ONLY
//                                         subject a run receipt may carry (2026-12-12; a fake run's raw-run hash is refused)
//   node scripts/open-work-curator.mjs p6-receipt <OMN-WORK-…> <OMN-WE-claim> <run-dir> [--started-act <OMN-WE-act>] [--assignment <registration-r21/assignment.json>]
//                                         Problem 6's run (correction-relay-001) → <run-dir>/work-receipt.json, sealed, for
//                                         record-receipt (scripts/lib/run-crediting.mjs). --started-act: a started run with
//                                         no summary (DL-0095/DL-0100), credited as fail on the curator's recorded act
//   node scripts/open-work-curator.mjs lsr-receipt <OMN-WORK-…> <OMN-WE-claim> <result.json> --derived <file> --values <file>
//                                         --instrument-sha256 <hex64> --values-sha256 <hex64>
//                                         --rule-engine-commit <hex40> --frozen-at <ISO UTC> [--capture <file>]
//                                         [--first-result <file> --first-values <file>]
//                                         the live-state rebuild's run (live-state-rebuild-001, milestone 2) → <result.json>.work-receipt.json,
//                                         sealed, for record-receipt (scripts/lib/lsr-crediting.mjs). PASS → pass, FAIL → fail;
//                                         INCONCLUSIVE, TEST-ONLY (without --allow-test-only) and any pin that is not the frozen
//                                         one given here are refused before the public record is read. Every option is required.
//                                         Round 43: a result with a run_id is checked against its run ledger, read from
//                                         research/open-work/live-state-rebuild/runs/ on the real path (--ledger <dir> only
//                                         with --allow-test-only); a result with no run_id (a demo) is refused on the real path.
//                                         Round 43 (Dot's B1-B3): optional --capture (lsr-capture/1, the snapshot packets
//                                         and CL10 second events reads, which the instrument at 47591e7 does not save;
//                                         without it CL10 is bound by the sealed view hashes, option (a)), --frozen-at (the curator's freeze, before the run's
//                                         start) and, for attempt 2 only, the first run's own result and values files.
//   node scripts/open-work-curator.mjs we-receipt <OMN-WORK-…> <OMN-WE-claim> <result.json> --tool-output <file> --cases <file>
//                                         --manifest <file> --key <file> --values <file> --sealing <file> --pins <file>
//                                         --instrument-root <checkout of the freeze commit> --attempt 1|2
//                                         [attempt 2: --first-result <file> | --no-first-result] [--receipt-id <id> --executed-at <UTC>]
//                                         withdrawn evidence's run (withdrawn-evidence-001, milestone 2) → <result.json>.work-receipt.json,
//                                         sealed, for record-receipt (scripts/lib/we-crediting.mjs; run-day order:
//                                         research/open-work/withdrawn-evidence/CREDITING.md). Re-runs the frozen instrument and
//                                         checks the act, the verifier's registration and the claim in the public record.
//                                         A fail is recorded as advance_tested (WE-CL7), by record-receipt itself.
//   node scripts/open-work-curator.mjs rr-receipt <OMN-WORK-…> <OMN-WE-claim> <run-dir> --freeze <file> --sample <file> --rules <file>
//                                         the receipt replay run (receipt-replay-001, milestone 3) → <run-dir>/work-receipt.json,
//                                         sealed, for record-receipt. --freeze: the curator's act as receipt-replay-freeze/1;
//                                         --sample / --rules: the frozen sample and comparison rule (sha256 checked). Refuses
//                                         HALTED.json, a row count other than the sample's, any hash other than the freeze's,
//                                         a row that is not receipt-replay-row/1, duplicate keys, a TEST-ONLY run (13 Dec)
//   record-receipt refuses a TEST-ONLY / DRY-RUN receipt unless --allow-test-only (rehearsals on a local engine only),
//   and checks an is1-data-only receipt's pins and subject (checkStageAReceipt), and binds it to the run's live
//   call-log.json and raw-run.json (beside the receipt, or --call-log / --raw-run): KB-3, refused without them.
//   Every receipt and run file is read with a parser that refuses duplicate keys (KB-2).
//   add --yes to write, --env-file <path> to load the production Blob tokens, --curator <name> (default xz).
//
// Registration is a curator decision with a decision-log entry (DL) first. Binding records where a contribution
// sits in a problem's history; it is not verification (tested and reviewed need a verifier receipt / an independent
// review, recorded separately). Design: docs/open-work/DESIGN-OPEN-WORK-DOOR.md.
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT_DIR = fileURLToPath(new URL("..", import.meta.url)); // the repo root (lsr-receipt's run ledger, B1)
import { createHash } from "node:crypto";
import { registerProblem, registerVerifier, recordWorkEvent, moderateWorkRecord, loadPublicWork, pendingTowardWork, planBinding, bindFootprint, publishResults } from "../api/_work-store.js";
import { WORK_PROBLEM_ID_RE, WORK_EVENT_ID_RE, validateProblem, validateReceipt, isIntact, seal, WORK_PROBLEM_SCHEMA, deriveWorkPacket, openWorkRow } from "../api/_work.js";
import { CRUX_VERIFIER, resultsSummaryInput } from "./lib/crux-core.mjs";
import { FRESHNESS_VERIFIER } from "./lib/freshness-001-verifier.mjs";
import { RUN_VERIFIERS, CORRECTION_RELAY_VERIFIER, IS1_DATA_ONLY_VERIFIER, P6_PINS, RR_PINS, correctionRelayReceipt, correctionRelayStartedRunReceipt, checkStageAReceipt, isTestOnlyReceipt, parseScored, checkReceiptReplayRun, receiptReplayReceipt, receiptEventKind } from "./lib/run-crediting.mjs";
import { mintReceiptId } from "../api/_work.js";
import { randomBytes } from "node:crypto";
// Verifiers the curator tool can register (2026-12-09: Freshness 001 added; before, only crux-reask was known, which
// blocked registering any new verifier). 2026-12-12: correction-relay-001 (Problem 6 M3) and is1-data-only (hand-over
// M2): without them neither registered run could be credited. 2026-12-13: receipt-replay-001 (receipt replay M3).
const KNOWN_VERIFIERS = Object.freeze({ [CRUX_VERIFIER.id]: CRUX_VERIFIER, [FRESHNESS_VERIFIER.id]: FRESHNESS_VERIFIER, ...RUN_VERIFIERS });
import { LSR_PROBLEM_ID, LSR_RUN_LEDGER_DIR, checkLsrResult, lsrReceipt } from "./lib/lsr-crediting.mjs";
import { WE_PROBLEM_ID, WE_MILESTONE_INDEX, WE_INSTRUMENT_EXPECTED, WITHDRAWN_EVIDENCE_VERIFIER, checkWeRun, weReceipt } from "./lib/we-crediting.mjs";
import { UE_PROBLEM_ID, UE_POOL, UE_VALUES, UNREACHABLE_ENDINGS_VERIFIER, pinsFromAct, checkFreeze, checkUeRun, ueReceipt } from "./lib/ue-crediting.mjs";
import { spawnSync } from "node:child_process";
import { loadWeInstrument } from "./lib/we-instrument.mjs";
import { planRevision, registerRevision, planReview, recordReview, planComparison, recordPlannedComparison, planCompletionEvent, recordCompletionEvent } from "./lib/open-work-curation.mjs";

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name, dflt = null) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
const positional = argv.filter((a, i) => !a.startsWith("--") && !(i > 0 && ["--freeze-root", "--env-file", "--curator", "--note", "--kind", "--candidate", "--repository-copy", "--evidence", "--admit-note", "--started-act", "--call-log", "--raw-run", "--assignment", "--freeze", "--sample", "--rules", "--derived", "--values", "--instrument-sha256", "--values-sha256", "--rule-engine-commit", "--ledger", "--capture", "--frozen-at", "--first-result", "--first-values", "--tool-output", "--cases", "--manifest", "--key", "--sealing", "--pins", "--instrument-root", "--attempt", "--receipt-id", "--executed-at"].includes(argv[i - 1])));
const [cmd, ...args] = positional;
const write = flag("--yes");
const curator = opt("--curator", "xz");

const envFile = opt("--env-file");
if (envFile) {
  // Minimal loader: KEY=VALUE lines; surrounding quotes and a literal trailing \n are stripped (vercel env pull quirk).
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1").replace(/\\n$/, "");
  }
}

const say = (...a) => console.log(...a);
const dry = (what, body) => { say(`DRY RUN (add --yes to write): ${what}`); say(JSON.stringify(body, null, 2)); };
// The bound claim a run receipt must name, read from the public record (2026-12-12).
async function claimSubject(problemId, claimEventId) {
  const pub = await loadPublicWork();
  const problem = pub.problems.find((p) => p.id === problemId);
  if (!problem) throw new Error(`${problemId} is not a public problem`);
  const packet = deriveWorkPacket({ problem, events: pub.events.filter((e) => e.problem_id === problemId), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results });
  const c = packet.claims.find((x) => x.claim_event_id === claimEventId);
  if (!c) throw new Error(`${claimEventId} is not a public claim on ${problemId}`);
  return { claim_event_id: c.claim_event_id, footprint_id: c.footprint_id, content_sha256: c.content_sha256 };
}

async function main() {
  if (cmd === "list") {
    const pub = await loadPublicWork();
    const awaiting = await pendingTowardWork();
    const rows = pub.problems.map((problem) => openWorkRow(deriveWorkPacket({ problem, events: pub.events.filter((e) => e.problem_id === problem.id), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results }), { awaiting: awaiting.get(problem.id) || null }));
    if (!rows.length) say("No public problem.");
    for (const r of rows) say(`${r.id}  ${r.open ? (r.stalled ? "STALLED" : "open") : "closed"}  ${r.progress_rung}  claims:${r.live_claims} refuted:${r.refuted_claims} attempts:${r.attempts} awaiting:${r.awaiting_review?.count ?? 0} milestones:${r.milestones.met}/${r.milestones.total}${r.candidates ? ` candidates(open/elim/supp):${r.candidates.open}/${r.candidates.eliminated}/${r.candidates.supported}` : ""}  ${r.title}`);
    const orphan = [...awaiting.keys()].filter((id) => !rows.some((r) => r.id === id));
    if (orphan.length) say(`Pending contributions name non-public problems: ${orphan.join(", ")}`);
    return;
  }
  if (cmd === "register") {
    const [file, key] = args;
    if (!file || !key) throw new Error("usage: register <drafts.json> <draft_key>");
    const d = JSON.parse(readFileSync(file, "utf8")).drafts.find((x) => x.draft_key === key);
    if (!d) throw new Error(`no draft with draft_key ${key}`);
    const input = { title: d.title, objective: d.objective, why_it_matters: d.why_it_matters, ...(d.success_contract ? { success_contract: d.success_contract } : {}), ...(d.completion ? { completion: d.completion } : {}), acceptance_criteria: d.acceptance_criteria, exclusions: d.exclusions || [], open_questions: d.open_questions || [], known_failures: d.known_failures || [], evidence_refs: d.evidence_refs || [] };
    // Validate exactly what would be stored before anything is written (an example id stands in for the minted one).
    const preview = seal({ schema: WORK_PROBLEM_SCHEMA, id: "OMN-WORK-0000000000000-00000000", revision: 1, supersedes_revision: null, ...input, registered_by: { kind: "curator", id: curator }, registered_at: new Date().toISOString() });
    const errors = validateProblem(preview);
    if (errors.length) throw new Error(`draft fails validation: ${errors.join("; ")}`);
    if (!write) return dry(`register problem "${d.title}" (private until admitted)`, input);
    const p = await registerProblem(input, { curator });
    say(`registered ${p.id} r${p.revision} (PRIVATE). Publish it with: admit ${p.id}@r1`);
    return;
  }
  if (cmd === "admit") {
    const [record] = args;
    if (!record) throw new Error("usage: admit <record>");
    if (!write) return dry(`admit ${record} (makes it public)`, { record, action: "admit", curator, note: opt("--note") });
    await moderateWorkRecord({ record, action: "admit", curator, note: opt("--note") });
    say(`admitted ${record}`);
    return;
  }
  if (cmd === "retract") {
    const [record] = args;
    if (!record || !opt("--note")) throw new Error("usage: retract <record> --note \"why\"");
    if (!write) return dry(`retract ${record} (hides it from every public route; the record stays stored)`, { record, action: "retract", curator, note: opt("--note") });
    await moderateWorkRecord({ record, action: "retract", curator, note: opt("--note") });
    say(`retracted ${record}`);
    return;
  }
  if (cmd === "bind") {
    // The same checks and writes as the /home Arrivals panel's "Bind" (POST /api/council {action:"work-bind"}):
    // public problem, admitted footprint, candidate in range, and not already bound the same way.
    const [problemId, fpId, as] = args;
    const raw = { problem_id: problemId, footprint_id: fpId, as, claim_kind: opt("--kind"), candidate: opt("--candidate"), note: opt("--note") };
    const plan = await planBinding(raw);
    if (!plan.references_problem) say(`note: ${fpId} does not itself name ${problemId} in its relationships`);
    if (!write) return dry(`bind ${fpId} to ${problemId} as ${as}, then admit the event`, plan.input);
    const r = await bindFootprint(raw, { curator });
    say(`bound ${fpId} → ${problemId} as ${as} (event ${r.event.id}, admitted)`);
    return;
  }
  if (cmd === "register-verifier") {
    const [which] = args;
    const verifier = Object.hasOwn(KNOWN_VERIFIERS, which) ? KNOWN_VERIFIERS[which] : null;
    if (!verifier) throw new Error(`known verifiers: ${Object.keys(KNOWN_VERIFIERS).join(", ")}`);
    if (!write) return dry(`register verifier ${which}, then admit it (verifier:${which})`, verifier);
    await registerVerifier(verifier, { curator });
    await moderateWorkRecord({ record: `verifier:${which}`, action: "admit", curator, note: opt("--note") });
    say(`registered and admitted verifier:${which}`);
    return;
  }
  if (cmd === "publish-results") {
    const [dir] = args;
    if (!dir) throw new Error("usage: publish-results <run-dir> [--repository-copy \"<repo>: <path>\"]");
    const read = (f) => readFileSync(path.join(dir, f), "utf8");
    const receipt = JSON.parse(read("receipt.json"));
    if (validateReceipt(receipt).length || !isIntact(receipt)) throw new Error("receipt.json is invalid or altered");
    // It must already be a public test (record-receipt first), matched by the receipt's own hash.
    const pub = await loadPublicWork();
    const onTest = pub.problems.some((problem) => deriveWorkPacket({ problem, events: pub.events.filter((e) => e.problem_id === problem.id), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results })
      .claims.some((c) => c.tests.some((t) => t.receipt_id === receipt.id && t.receipt_sha256 === receipt.integrity.content_sha256)));
    if (!onTest) throw new Error(`${receipt.id} is not on a public test yet: run record-receipt first`);
    if (receipt.verifier_id !== CRUX_VERIFIER.id) throw new Error(`no results builder for verifier ${receipt.verifier_id} yet`);
    const names = readdirSync(dir).filter((f) => !f.startsWith(".") && statSync(path.join(dir, f)).isFile()).sort();
    const files = Object.fromEntries(names.map((f) => [f, read(f)]));
    const proposal = JSON.parse(files["proposal.json"]);
    const built = resultsSummaryInput({ score: JSON.parse(files["score.json"]), proposal, cells: JSON.parse(files["cells.json"]), candidateText: proposal.candidate_text ?? null });
    const summaryInput = {
      ...built,
      files: names.map((f) => ({ name: f, sha256: createHash("sha256").update(files[f]).digest("hex"), bytes: Buffer.byteLength(files[f]) })),
      repository_copy: opt("--repository-copy"),
    };
    if (!write) return dry(`publish the full results of ${receipt.id} (${names.length} files, ${Object.values(files).reduce((n, t) => n + Buffer.byteLength(t), 0)} bytes)`, summaryInput);
    const r = await publishResults({ summaryInput, receipt, files }, { curator });
    say(`published results for ${receipt.id}: /api/open-work?results=${receipt.id} (summary ${r.summary.integrity.content_sha256.slice(0, 12)}…)`);
    return;
  }
  if (cmd === "claim-subject") {
    const [problemId, claimEventId] = args;
    if (!WORK_PROBLEM_ID_RE.test(problemId || "") || !WORK_EVENT_ID_RE.test(claimEventId || "")) throw new Error("usage: claim-subject <OMN-WORK-…> <OMN-WE-claim>");
    say(JSON.stringify(await claimSubject(problemId, claimEventId), null, 2));
    return;
  }
  if (cmd === "p6-receipt") {
    const [problemId, claimEventId, dir] = args;
    if (!WORK_PROBLEM_ID_RE.test(problemId || "") || !WORK_EVENT_ID_RE.test(claimEventId || "") || !dir) throw new Error("usage: p6-receipt <OMN-WORK-…> <OMN-WE-claim> <run-dir> [--started-act <OMN-WE-act>]");
    const subject = await claimSubject(problemId, claimEventId);
    const now = Date.now(), id = mintReceiptId(now, randomBytes(4)), executedAt = new Date(now).toISOString();
    const read = (f) => readFileSync(path.join(dir, f));
    const act = opt("--started-act");
    const receipt = act
      ? correctionRelayStartedRunReceipt({ journalFiles: Object.fromEntries(readdirSync(path.join(dir, "journal")).sort().map((f) => [f, read(path.join("journal", f))])), curatorAct: { event_id: act, basis: "DL-0095/DL-0100" }, subject, id, executedAt })
      : correctionRelayReceipt({ summaryBytes: read("summary.json"), recordsBytes: read("records.json"), runlogBytes: read("runlog.jsonl"), assignmentBytes: readFileSync(opt("--assignment", P6_PINS.assignment_path)), subject, id, executedAt, allowTestOnly: flag("--allow-test-only") });
    const out = path.join(dir, "work-receipt.json");
    (await import("node:fs")).writeFileSync(out, JSON.stringify(receipt, null, 2) + "\n");
    say(`${receipt.result} receipt ${receipt.id} on ${claimEventId} written to ${out} (nothing recorded: run record-receipt next)`);
    say(receipt.scope_note);
    return;
  }
  if (cmd === "lsr-receipt") {
    // Round 42 item 8A: the live-state rebuild's result file → a sealed receipt. Every check runs BEFORE the public
    // record is read, so a refused result never touches the store.
    const [problemId, claimEventId, resultFile] = args;
    const usage = "usage: lsr-receipt <OMN-WORK-…> <OMN-WE-claim> <result.json> --derived <file> --values <file> --instrument-sha256 <hex64> --values-sha256 <hex64> --rule-engine-commit <hex40> --frozen-at <ISO UTC> [--capture <file>] [--first-result <file> --first-values <file>] [--allow-test-only [--ledger <dir>]]";
    if (!WORK_PROBLEM_ID_RE.test(problemId || "") || !WORK_EVENT_ID_RE.test(claimEventId || "") || !resultFile) throw new Error(usage);
    for (const f of ["--derived", "--values", "--instrument-sha256", "--values-sha256", "--rule-engine-commit", "--frozen-at"]) if (!opt(f)) throw new Error(`${f} is required; it has no default (V7). ${usage}`);
    // B1 (round 43): an attempt 2 names its first run's own files; the converter refuses a re-run without them.
    if (Boolean(opt("--first-result")) !== Boolean(opt("--first-values"))) throw new Error(`PREDECESSOR: --first-result and --first-values go together (the first run's result file and the values it ran on). ${usage}`);
    const allowTestOnly = flag("--allow-test-only");
    // B1: the run ledger. The real path reads the instrument's one fixed ledger directory (when it exists); --ledger
    // names another only on a TEST-ONLY rehearsal. Every file in it is read; a sub-folder is refused.
    if (opt("--ledger") && !allowTestOnly) throw new Error(`LEDGER: --ledger is for TEST-ONLY rehearsals; the real path reads ${LSR_RUN_LEDGER_DIR}/ (B1)`);
    const ledgerDir = allowTestOnly ? opt("--ledger") : path.join(ROOT_DIR, LSR_RUN_LEDGER_DIR);
    let ledger = null;
    if (ledgerDir && existsSync(ledgerDir)) {
      ledger = {};
      for (const e of readdirSync(ledgerDir, { withFileTypes: true })) {
        if (!e.isFile()) throw new Error(`LEDGER: ${path.join(ledgerDir, e.name)} is not a file; a run ledger holds only its records (B1)`);
        ledger[e.name] = readFileSync(path.join(ledgerDir, e.name));
      }
    } else if (opt("--ledger")) throw new Error(`LEDGER: no run ledger at ${ledgerDir}`);
    const input = {
      resultBytes: readFileSync(resultFile), derivedBytes: readFileSync(opt("--derived")), valuesBytes: readFileSync(opt("--values")), captureBytes: opt("--capture") ? readFileSync(opt("--capture")) : null, ledger,
      predecessor: opt("--first-result") ? { resultBytes: readFileSync(opt("--first-result")), valuesBytes: readFileSync(opt("--first-values")) } : null,
      pins: { instrument_sha256: opt("--instrument-sha256"), values_sha256: opt("--values-sha256"), rule_engine_commit: opt("--rule-engine-commit"), frozen_at: opt("--frozen-at") },
      allowTestOnly,
    };
    const realPathChecks = () => {
      if (problemId !== LSR_PROBLEM_ID) throw new Error(`WRONG_PROBLEM: live-state-rebuild-001 answers ${LSR_PROBLEM_ID}, not ${problemId}`);
      for (const f of [resultFile, opt("--derived"), opt("--values"), opt("--capture"), opt("--first-result"), opt("--first-values")].filter(Boolean)) if (/TEST-ONLY|DRY-RUN/i.test(path.basename(f))) throw new Error(`TEST_ONLY: ${path.basename(f)} is named as a TEST-ONLY or dry-run file; the real path takes only the run's own files (V4)`);
    };
    if (!allowTestOnly) realPathChecks(); // before the files are read as a run (round 43: so they come before the ledger's)
    const checked = checkLsrResult(input);
    if (allowTestOnly && !checked.testOnly) realPathChecks();
    const subject = await claimSubject(problemId, claimEventId);
    const now = Date.now();
    const receipt = lsrReceipt({ ...input, subject, id: mintReceiptId(now, randomBytes(4)), executedAt: new Date(now).toISOString() });
    const out = `${resultFile}.work-receipt.json`;
    writeFileSync(out, JSON.stringify(receipt, null, 2) + "\n");
    say(`${receipt.result} receipt ${receipt.id} on ${claimEventId} written to ${out} (nothing recorded: run record-receipt next)`);
    say(receipt.scope_note);
    if (receipt.result === "fail") say("NOTE: a fail receipt refutes the claim it sits on, and a refuted claim takes no review. Milestone 2 needs one accepting review on this claim: record it BEFORE this receipt (see research/open-work/live-state-rebuild/CREDITING.md).");
    return;
  }
  if (cmd === "ue-receipt") {
    // Relay #42: the frozen "Unreachable endings" audit → a sealed receipt. The pins come from the public milestone-1 act.
    const [problemId, claimEventId, resultFile] = args, root = opt("--freeze-root");
    if (problemId !== UE_PROBLEM_ID || !WORK_EVENT_ID_RE.test(claimEventId || "") || !resultFile || !root) throw new Error(`usage: ue-receipt ${UE_PROBLEM_ID} <OMN-WE-claim> <audit-output.json> --freeze-root <checkout of the freeze commit>`);
    const pub = await loadPublicWork();
    const problem = pub.problems.find((p) => p.id === problemId);
    if (!problem) throw new Error(`${problemId} is not a public problem`);
    const packet = deriveWorkPacket({ problem, events: pub.events.filter((e) => e.problem_id === problemId), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results });
    const claim = packet.claims.find((c) => c.claim_event_id === claimEventId);
    if (!claim) throw new Error(`${claimEventId} is not a public claim on ${problemId}`);
    const acts = packet.curator_acts.filter((a) => a.milestone === 0);
    if (acts.length !== 1) throw new Error(`ACT_NOT_PUBLIC: milestone 1 has ${acts.length} public acts, expected 1`);
    const pins = pinsFromAct(acts[0]), freeze = checkFreeze(pins, (f) => readFileSync(path.join(root, f)));
    const git = spawnSync("git", ["-C", root, "rev-parse", "HEAD"], { encoding: "utf8" });
    if (git.stdout.trim() !== pins.freeze_commit) throw new Error(`WRONG_CHECKOUT: --freeze-root is at ${git.stdout.trim()}, the act names ${pins.freeze_commit}`);
    const rerun = spawnSync(process.execPath, ["--import", "./scripts/lib/register-mem-blob.mjs", "scripts/unreachable-endings.mjs", "audit", "--pool", UE_POOL, "--values", UE_VALUES], { cwd: root, env: { PATH: process.env.PATH, HOME: process.env.HOME }, maxBuffer: 1 << 28 });
    const run = checkUeRun({ resultBytes: readFileSync(resultFile), rerunBytes: rerun.stdout, poolBytes: freeze.poolBytes, valuesBytes: freeze.valuesBytes });
    const now = Date.now();
    const receipt = ueReceipt({ run, freeze, pins, verifier: pub.verifiers.find((v) => v.id === UNREACHABLE_ENDINGS_VERIFIER.id), claim, id: mintReceiptId(now, randomBytes(4)), executedAt: new Date(now).toISOString() });
    const out = `${resultFile}.work-receipt.json`;
    writeFileSync(out, JSON.stringify(receipt, null, 2) + "\n");
    say(`${receipt.result} receipt ${receipt.id} on ${claimEventId} written to ${out} (nothing recorded: run record-receipt next; it records it as ${receiptEventKind(receipt)})`);
    say(receipt.scope_note);
    const accepts = claim.reviews.filter((r) => r.decision === "accept" && r.criteria_met.includes(1)).length;
    say(accepts ? `Milestone 2's accepting rerun is on this claim (${accepts}).` : "STOP before recording a FAIL: no accepting rerun for milestone 2 is on this claim yet, and a fail receipt refutes the claim. Record the review first.");
    return;
  }
  if (cmd === "we-receipt") {
    // Relay #41: withdrawn evidence's score output → a sealed receipt. Every check on the files runs BEFORE the public
    // record is read, so a refused result never touches the store.
    const [problemId, claimEventId, resultFile] = args;
    const inputs = ["--tool-output", "--cases", "--manifest", "--key", "--values", "--sealing", "--pins"];
    const usage = `usage: we-receipt <OMN-WORK-…> <OMN-WE-claim> <result.json> ${inputs.map((f) => `${f} <file>`).join(" ")} --instrument-root <checkout> --attempt 1|2 [--first-result <file> | --no-first-result] [--receipt-id <id> --executed-at <UTC>] [--allow-test-only]`;
    if (!WORK_PROBLEM_ID_RE.test(problemId || "") || !WORK_EVENT_ID_RE.test(claimEventId || "") || !resultFile) throw new Error(usage);
    for (const f of [...inputs, "--instrument-root", "--attempt"]) if (!opt(f) || opt(f).startsWith("--")) throw new Error(`MISSING_INPUT: ${f} is required; it has no default (V7). ${usage}`);
    if (Boolean(opt("--receipt-id")) !== Boolean(opt("--executed-at"))) throw new Error("BAD_ARGUMENT: --receipt-id and --executed-at go together (both or neither)");
    const allowTestOnly = flag("--allow-test-only");
    if (!allowTestOnly) {
      if (problemId !== WE_PROBLEM_ID) throw new Error(`WRONG_PROBLEM: ${WITHDRAWN_EVIDENCE_VERIFIER.id} answers ${WE_PROBLEM_ID}, not ${problemId}`);
      for (const f of [resultFile, ...[...inputs, "--first-result"].map((k) => opt(k))].filter(Boolean)) if (/TEST-?ONLY|DRY-?RUN/i.test(path.resolve(f))) throw new Error(`TEST_ONLY: ${f} is named or kept as a TEST-ONLY or dry-run file (V4)`);
    }
    const rd = (k) => readFileSync(opt(k));
    const input = {
      resultBytes: readFileSync(resultFile), toolOutputBytes: rd("--tool-output"), casesBytes: rd("--cases"), manifestBytes: rd("--manifest"), keyBytes: rd("--key"), valuesBytes: rd("--values"), sealingBytes: rd("--sealing"), pinsBytes: rd("--pins"),
      instrument: await loadWeInstrument(opt("--instrument-root"), WE_INSTRUMENT_EXPECTED),
      attempt: { 1: 1, 2: 2 }[opt("--attempt")], firstResultBytes: opt("--first-result") ? rd("--first-result") : null, noFirstResult: flag("--no-first-result"), allowTestOnly,
    };
    const checked = checkWeRun(input);
    if (!checked.testOnly && problemId !== WE_PROBLEM_ID) throw new Error(`WRONG_PROBLEM: ${WITHDRAWN_EVIDENCE_VERIFIER.id} answers ${WE_PROBLEM_ID}, not ${problemId}`);
    const pub = await loadPublicWork();
    const problem = pub.problems.find((p) => p.id === problemId);
    if (!problem) throw new Error(`${problemId} is not a public problem`);
    const packet = deriveWorkPacket({ problem, events: pub.events.filter((e) => e.problem_id === problemId), publicFootprints: pub.publicFootprints, verifiers: pub.verifiers, results: pub.results });
    const claim = packet.claims.find((c) => c.claim_event_id === claimEventId);
    if (!claim) throw new Error(`${claimEventId} is not a public claim on ${problemId}`);
    const now = Date.now();
    const receipt = weReceipt({ ...input, record: { act: packet.curator_acts.find((a) => a.event_id === checked.pins.m1_act_event_id), verifier: pub.verifiers.find((v) => v.id === WITHDRAWN_EVIDENCE_VERIFIER.id), claim }, id: opt("--receipt-id") ?? mintReceiptId(now, randomBytes(4)), executedAt: opt("--executed-at") ?? new Date(now).toISOString() });
    const out = `${resultFile}.work-receipt.json`;
    writeFileSync(out, JSON.stringify(receipt, null, 2) + "\n");
    say(`${receipt.result} receipt ${receipt.id} on ${claimEventId} written to ${out} (nothing recorded: run record-receipt next; it records it as ${receiptEventKind(receipt)})`);
    say(receipt.scope_note);
    const accepts = claim.reviews.filter((r) => r.decision === "accept" && r.criteria_met.includes(WE_MILESTONE_INDEX)).length;
    say(accepts ? `Milestone 2's accepting review is on this claim (${accepts}).` : "NOTE: no accepting review for milestone 2 is on this claim yet. The run-day order records it first (CREDITING.md, step 5).");
    return;
  }
  if (cmd === "rr-receipt") {
    // Round 31 item 8A: the receipt replay run → a sealed receipt. Every check on the run folder runs BEFORE the public
    // record is read, so a refused folder never touches the store.
    const [problemId, claimEventId, dir] = args;
    const usage = "usage: rr-receipt <OMN-WORK-…> <OMN-WE-claim> <run-dir> --freeze <file> --sample <file> --rules <file> [--allow-test-only]";
    if (!WORK_PROBLEM_ID_RE.test(problemId || "") || !WORK_EVENT_ID_RE.test(claimEventId || "") || !dir) throw new Error(usage);
    for (const f of ["--freeze", "--sample", "--rules"]) if (!opt(f)) throw new Error(`${f} <file> is required; it has no default (V7). ${usage}`);
    const inDir = (f) => { const p = path.join(dir, f); return existsSync(p) ? readFileSync(p) : null; };
    const input = { files: { "rows.jsonl": inDir("rows.jsonl"), "run.json": inDir("run.json"), "HALTED.json": inDir("HALTED.json") }, freezeBytes: readFileSync(opt("--freeze")), sampleBytes: readFileSync(opt("--sample")), rulesBytes: readFileSync(opt("--rules")), allowTestOnly: flag("--allow-test-only") };
    const checked = checkReceiptReplayRun(input);
    if (!checked.testOnly && problemId !== RR_PINS.problem_id) throw new Error(`WRONG_PROBLEM: receipt-replay-001 answers ${RR_PINS.problem_id}, not ${problemId}`);
    const subject = await claimSubject(problemId, claimEventId);
    const now = Date.now();
    const receipt = receiptReplayReceipt({ ...input, subject, id: mintReceiptId(now, randomBytes(4)), executedAt: new Date(now).toISOString() });
    const out = path.join(dir, "work-receipt.json");
    writeFileSync(out, JSON.stringify(receipt, null, 2) + "\n");
    say(`${receipt.result} receipt ${receipt.id} on ${claimEventId} written to ${out} (nothing recorded: run record-receipt next)`);
    say(receipt.scope_note);
    if (receipt.result === "fail") say("NOTE: a fail receipt refutes the claim it sits on, and a refuted claim takes no review. Milestone 3 needs one accepting review on this claim: record it BEFORE this receipt (see the PR for round 31 item 8A).");
    return;
  }
  if (cmd === "record-receipt") {
    const [problemId, claimEventId, file] = args;
    if (!WORK_PROBLEM_ID_RE.test(problemId || "") || !WORK_EVENT_ID_RE.test(claimEventId || "") || !file) throw new Error("usage: record-receipt <OMN-WORK-…> <OMN-WE-claim> <receipt.json>");
    const receipt = parseScored(readFileSync(file), "receipt.json"); // KB-2: duplicate keys refused
    const errors = validateReceipt(receipt);
    if (errors.length || !isIntact(receipt)) throw new Error(`receipt is invalid or altered: ${errors.join("; ") || "integrity"}`);
    if (receipt.subject.claim_event_id !== claimEventId) throw new Error(`the receipt is about ${receipt.subject.claim_event_id}, not ${claimEventId}`);
    if (isTestOnlyReceipt(receipt) && !flag("--allow-test-only")) throw new Error("TEST_ONLY: a DRY-RUN / TEST-ONLY receipt is never recorded (rehearsals on a local engine pass --allow-test-only)");
    const pub = await loadPublicWork({ includeFootprints: false });
    const problem = pub.problems.find((p) => p.id === problemId);
    if (!problem) throw new Error(`${problemId} is not a public problem`);
    let binding = null;
    if (receipt.verifier_id === IS1_DATA_ONLY_VERIFIER.id) {
      // KB-3: the run's live call log and raw run, beside the receipt unless named (--call-log, --raw-run).
      const beside = (f) => { const p = opt(f === "call-log.json" ? "--call-log" : "--raw-run", path.join(path.dirname(file), f)); try { return readFileSync(p); } catch { return null; } };
      binding = checkStageAReceipt(receipt, { subject: await claimSubject(problemId, claimEventId), allowTestOnly: flag("--allow-test-only"), callLogBytes: beside("call-log.json"), rawRunBytes: beside("raw-run.json") }).binding ?? null;
      if (binding) say(`call log bound: call-log.json ${binding.call_log_sha256}, raw-run.json ${binding.raw_run_sha256}, run day ${binding.run_day} (publish both beside the receipt)`);
    }
    const input = { problem_id: problemId, problem_revision: problem.revision, kind: receiptEventKind(receipt), claim_event_id: claimEventId, receipt };
    if (!write) return dry(`record a ${receipt.result} receipt on ${claimEventId} as ${input.kind}, then admit the event`, { ...input, receipt: { id: receipt.id, result: receipt.result, scope_note: receipt.scope_note } });
    const ev = await recordWorkEvent(input, { curator });
    await moderateWorkRecord({ record: ev.id, action: "admit", curator, note: opt("--note") });
    say(`recorded ${receipt.result} receipt on ${claimEventId} as ${input.kind} (event ${ev.id}, admitted)`);
    return;
  }
  if (cmd === "revise") {
    const [file] = args;
    if (!file) throw new Error("usage: revise <revision-draft.json> [--criteria-change]");
    const plan = await planRevision(JSON.parse(readFileSync(file, "utf8")), { curator, allowCriteriaChange: flag("--criteria-change") });
    say(`Revision ${plan.next_revision} of ${plan.base.id} (replaces r${plan.base.revision}, sha256 ${plan.base.content_sha256.slice(0, 12)}…)`);
    say(`Why: ${plan.rationale}`);
    for (const c of plan.changes) say(`\n── ${c.field}\n   BEFORE: ${JSON.stringify(c.before)}\n   AFTER:  ${JSON.stringify(c.after)}`);
    say(`\nProjection now:          ${JSON.stringify(plan.projection.before)}\nProjection under r${plan.next_revision}: ${JSON.stringify(plan.projection.after)}`);
    if (!write) return say(`\nDRY RUN (add --yes to write r${plan.next_revision}, private until admitted). A decision-log entry comes first.`);
    const p = await registerRevision(plan, { curator });
    say(`registered ${p.id} r${p.revision} (PRIVATE, supersedes r${p.supersedes_revision}). Publish it with: admit ${p.id}@r${p.revision}`);
    return;
  }
  if (cmd === "review") {
    const [file] = args;
    if (!file) throw new Error("usage: review <review-draft.json>");
    const plan = await planReview(JSON.parse(readFileSync(file, "utf8")), { curator });
    const r = plan.input.review;
    // criteria_met is 0-based in the JSON; people (and `act`) number milestones from 1. Say both, loudly, because a
    // review recorded with [1] for "milestone 1" credits milestone 2 (2026-12-08: two such records had to be retracted).
    const credits = r.criteria_met.map((i) => `milestone ${i + 1}`).join(", ") || "no milestone";
    say(`Review of ${plan.input.claim_event_id} on ${plan.input.problem_id} r${plan.input.problem_revision}: ${r.decision} by ${r.reviewer.id} (${r.reviewer.lineage_id || r.reviewer.kind})`);
    say(`CREDITS ${credits.toUpperCase()}  (criteria_met ${JSON.stringify(r.criteria_met)} is 0-based: [0] = milestone 1)`);
    if (plan.input.source) say(`Written by the reviewer in footprint ${plan.input.source.footprint_id} (sha256 ${plan.input.source.content_sha256.slice(0, 12)}…), cited by the event`);
    say(`Effect in the projection: ${plan.effect.effect}${plan.effect.claim_state ? ` (claim → ${plan.effect.claim_state})` : ""}${plan.effect.reason ? ` (${plan.effect.reason})` : ""}`);
    say(`Projection now:   ${JSON.stringify(plan.projection.before)}\nProjection after: ${JSON.stringify(plan.projection.after)}`);
    say(`Limitations (${r.limitations.length}):\n${r.limitations.map((l, i) => `  ${i + 1}. ${l}`).join("\n")}`);
    if (!write) return say("\nDRY RUN (add --yes to record it and admit it).");
    const ev = await recordReview(plan, { curator, admitNote: opt("--note") });
    say(`recorded ${r.decision} review on ${plan.input.claim_event_id} as advance_reviewed (event ${ev.id}, admitted)`);
    return;
  }
  // Completion (2026-12-05): act | retire | seal. Each is a dry run unless --yes; each shows the checklist before and after.
  if (cmd === "act" || cmd === "retire" || cmd === "seal") {
    let draft;
    if (cmd === "act") { const [problem_id, n] = args; draft = { kind: "curator_act", problem_id, milestone: Number(n), note: opt("--note"), evidence: opt("--evidence") }; }
    else if (cmd === "retire") { const [problem_id] = args; draft = { kind: "retired", problem_id, note: opt("--note") }; }
    else { const [file] = args; if (!file) throw new Error("usage: seal <closing-draft.json>  ({problem_id, what_we_now_know, checked_by:{kind,id,lineage_id}, follow_ups})"); draft = { kind: "closing_sealed", ...JSON.parse(readFileSync(file, "utf8")) }; }
    const plan = await planCompletionEvent(draft, { curator });
    say(`${plan.input.kind} on ${plan.input.problem_id} r${plan.input.problem_revision}: effect ${plan.effect.effect}${plan.effect.reason ? ` (${plan.effect.reason})` : ""}`);
    say(`Before:\n  ${plan.before.checklist.join("\n  ")}\nAfter:\n  ${plan.after.checklist.join("\n  ")}`);
    if (plan.input.closing) say(`\nClosing record ${plan.input.closing.record_sha256.slice(0, 12)}… (${plan.input.closing.status}, closed ${plan.input.closing.closed_at}); contributors ${plan.input.closing.contributors.length}; ruled out ${plan.input.closing.ruled_out.length}`);
    if (!write) return say("\nDRY RUN (add --yes to record it and admit it).");
    const ev = await recordCompletionEvent(plan, { curator, admitNote: opt("--admit-note") });
    say(`recorded ${plan.input.kind} (event ${ev.id}, admitted)`);
    return;
  }
  if (cmd === "compare") {
    const [file] = args;
    if (!file) throw new Error("usage: compare <comparison-draft.json>");
    const plan = await planComparison(JSON.parse(readFileSync(file, "utf8")), { curator });
    const v = plan.view;
    say(`Comparison "${plan.input.series}" on ${plan.input.claim_event_id} (${plan.input.problem_id} r${plan.input.problem_revision}), version ${plan.preview.version}${plan.preview.supersedes ? `, supersedes ${plan.preview.supersedes}` : ""}`);
    say(`Pinned: claim content ${plan.input.subject_sha256.slice(0, 12)}…, ${plan.input.runs.map((r) => `${r.receipt_id} ${r.receipt_sha256.slice(0, 12)}…`).join(", ")}; computed against packet ${plan.packet_sha256.slice(0, 12)}…`);
    if (plan.prior.length) say(`Earlier versions: ${plan.prior.map((p) => `v${p.version} ${p.id}${p.public ? " (public)" : " (private)"}`).join(", ")}`);
    say(`\nWhat readers would see once admitted (status ${v?.status ?? "none"}):\n${(v?.text || []).join("\n")}`);
    if (v?.unavailable) say(`\nUNAVAILABLE: ${v.unavailable.map((u) => `${u.code}: ${u.detail}`).join("; ")}`);
    if (plan.already_recorded) return say(`\nAlready recorded as ${plan.already_recorded}; nothing to write. Admit it with: admit ${plan.already_recorded}`);
    if (!write) return say("\nDRY RUN (add --yes to record it PRIVATE; it shows only after a separate `admit <OMN-WC-…>`).");
    const rec = await recordPlannedComparison(plan, { curator });
    say(`recorded ${rec.id} (v${rec.version}, PRIVATE). Publish it with: admit ${rec.id}`);
    return;
  }
  // The usage text is the header comment, printed whole (2026-12-13: a fixed line count had cut off the last commands).
  const head = readFileSync(new URL(import.meta.url)).toString().split("\n");
  say(head.slice(1, head.findIndex((l, i) => i > 0 && !l.startsWith("//"))).join("\n"));
  process.exitCode = cmd ? 2 : 0;
}

// Awaited by the TEST-ONLY rehearsal, which runs this file's dry runs inside its own process.
export const done = main().catch((err) => { console.error(`error: ${err.message}`); process.exitCode = 1; });
