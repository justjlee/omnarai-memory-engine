// Relay check 001: a proposed offline check of an admitted Open Work attempt, read twice.
//
// Read 1 (cold) starts from the orientation bundle cut short at 16,000 characters, follows the hand-over problem's
// brief to its sources, checks every hash, replays what can be replayed with the PINNED study interpreter and writes
// one local receipt. Read 2 starts from that receipt alone (no case file, no transcript): it re-checks the receipt's
// seal, re-fetches each public source it names, re-runs each replay from the data in the receipt and rebuilds the
// scoped status. The two statuses must be equal.
//
// Nothing here writes to production, calls a model or changes an Open Work record. The receipt reuses the field names
// of an Open Work verifier receipt (api/_work.js) but deliberately is NOT one: its subject is an ATTEMPT, which has no
// claim_event_id, so validateReceipt rejects it and it can never be ingested as a formal test by accident.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { hashFootprint } from "../../../api/_footprints.js";
import { contentHash } from "../../../api/_work.js";

export const HERE = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PREFIX_CAP = 16000; // the cut-short fetch the W2 rehearsals tested (rounds 3 and 4)
export const LABEL = "proposed offline check of an admitted attempt";
export const RECEIPT_SCHEMA = "local-fixture/relay-check-receipt/0.1"; // local only; not a public schema
export const VERDICTS = ["matches", "contradicts", "inconclusive", "blocked"];

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
export const readJSON = (p) => JSON.parse(readFileSync(p, "utf8"));
export const loadCase = (dir = HERE) => readJSON(join(dir, "CASE.json"));

// ── The pinned interpreter: refuse to run anything if its bytes are not the pinned bytes ─────────────────────────
export async function loadPinnedInterpreter(fileSha256, dir = HERE) {
  const p = join(dir, "verifier", "dsl.mjs");
  const actual = sha256(readFileSync(p));
  if (actual !== fileSha256) return { dsl: null, error: `INTERPRETER_HASH_MISMATCH: expected ${fileSha256}, found ${actual}` };
  return { dsl: await import(pathToFileURL(p).href), error: null, file_sha256: actual };
}

// ── Public reads, served from frozen fixtures. Every distinct href is one lookup. ─────────────────────────────────
export function fixtureFetcher(dir = join(HERE, "fixtures"), { overrides = {} } = {}) {
  const lookups = [];
  const fileFor = (href) => {
    if (href === "/api/orient") return "orient.json";
    const brief = /^\/api\/open-work\?id=(OMN-WORK-\d{13}-[0-9a-f]{8})&format=brief$/.exec(href);
    if (brief) return `brief-${brief[1].slice(-8)}.json`;
    const fp = /^\/api\/footprints\?id=(OMN-FP-\d{13}-[0-9a-f]{8})$/.exec(href);
    if (fp) return `${fp[1]}.json`;
    return null;
  };
  const fetchText = (href, { cap = null } = {}) => {
    if (!lookups.includes(href)) lookups.push(href);
    if (Object.hasOwn(overrides, href)) return overrides[href];
    const f = fileFor(href);
    if (!f) return null;
    let text;
    try { text = readFileSync(join(dir, f), "utf8"); } catch { return null; }
    return cap == null ? text : text.slice(0, cap);
  };
  return { fetchText, fetchJSON: (href) => { const t = fetchText(href); return t == null ? null : JSON.parse(t); }, lookups };
}

// ── Read the at-a-glance row out of a cut-short orientation prefix (the prefix is not valid JSON) ─────────────────
export function glanceFromPrefix(prefix, problemId) {
  const i = prefix.indexOf('"open_work_at_a_glance":');
  const j = prefix.indexOf('"self_check":', i);
  if (i < 0 || j < 0) return { row: null, error: "AT_A_GLANCE_NOT_IN_PREFIX" };
  const glance = JSON.parse(`{${prefix.slice(i, j).trim().replace(/,$/, "")}}`).open_work_at_a_glance;
  const row = glance.problems.find((p) => p.id === problemId) || null;
  const fullWork = prefix.indexOf('"open_work":{', j);
  return { row, glance_start: i, self_check_start: j, full_work_start: fullWork, error: row ? null : "PROBLEM_NOT_IN_AT_A_GLANCE" };
}

// ── A footprint read is usable only if it re-hashes to its own content_sha256 and to the hash the caller expects ──
//
// READ-BACK GAP (found by read 2, 2026-12-04): the public schema (footprint-1.2 integrity.content_sha256) says the hash
// covers "every field except moderation and integrity", but the public read adds `href` (and, for some, `position`) to
// the body (api/_footprints.js hydrate). A reader who follows the published rule literally gets a mismatch on every
// source. So the reader strips exactly those two projection-only fields, and says that it did.
export const PROJECTION_ONLY_FIELDS = ["href", "position"];
export function checkFootprint(resp, expectedSha, { literalSchemaRule = false } = {}) {
  const served = resp?.footprint;
  if (!served) return { ok: false, reason: "SOURCE_MISSING" };
  const stripped = literalSchemaRule ? [] : PROJECTION_ONLY_FIELDS.filter((k) => Object.hasOwn(served, k));
  const fp = Object.fromEntries(Object.entries(served).filter(([k]) => !stripped.includes(k)));
  const recomputed = hashFootprint(fp);
  if (recomputed !== fp.integrity?.content_sha256) return { ok: false, reason: "SOURCE_DOES_NOT_REHASH", recomputed, stripped };
  if (expectedSha && recomputed !== expectedSha) return { ok: false, reason: "SOURCE_HASH_DIFFERS_FROM_PIN", recomputed, stripped };
  return { ok: true, fp, recomputed, stripped };
}

// ── C1: does a record state a replayable pair? Uses the pinned extractor; supplies nothing that is missing. ───────
export function pairStatedIn(text, dsl) {
  const ex = dsl.extractProgram(text);
  const missing = [];
  if (!ex.program) missing.push(`selected program (pinned extractProgram: ${ex.error})`);
  // A rival or separator only counts if the record states it as data. The synthesis describes the slot; it fills none.
  const rival = /rival (?:array|program) is (\[[^\n]*?\])/i.exec(text);
  if (!rival) missing.push("rival program stated as data in the step language");
  const sep = /separator ([a-z]{1,64}) ->/i.exec(text);
  if (!sep) missing.push("separating public input");
  if (!/IS1-TASK-|calibration task id|task_id/i.test(text)) missing.push("a named public calibration task (task id and revision)");
  return { program: ex.program, missing };
}

// ── C2: replay a stated pair. Order of precedence: blocked > contradicts > inconclusive > matches. ────────────────
export function replayPair(c, dsl) {
  const run = (prog, input) => { try { return { out: dsl.runProgram(prog, input) }; } catch (e) { return { error: e.code || String(e.message) }; } };
  for (const [name, prog] of [["selected", c.selected], ["rival", c.rival]]) {
    const errs = prog ? dsl.validateProgram(prog) : ["missing"];
    if (errs.length) return { verdict: "blocked", reason: `${name} program does not validate: ${errs[0]}`, observed: null };
  }
  if (!c.separator?.input) return { verdict: "blocked", reason: "no separating input stated", observed: null };
  const observed = { fit: [], separator: null };
  const wrong = [];
  for (const ex of c.fit_examples || []) {
    const s = run(c.selected, ex.input), r = run(c.rival, ex.input);
    observed.fit.push({ input: ex.input, recorded: ex.output, selected: s.out ?? null, rival: r.out ?? null });
    if (s.out !== ex.output) wrong.push({ statement: `selected returns ${ex.output} on ${ex.input}`, replay: s.out ?? s.error });
    if (r.out !== ex.output) wrong.push({ statement: `rival returns ${ex.output} on ${ex.input}`, replay: r.out ?? r.error });
  }
  const S = run(c.selected, c.separator.input), R = run(c.rival, c.separator.input);
  observed.separator = { input: c.separator.input, selected: S.out ?? null, rival: R.out ?? null };
  if (S.error || R.error) return { verdict: "blocked", reason: `interpreter error on separator: ${S.error || R.error}`, observed };
  if (S.out !== c.separator.recorded_selected_output) wrong.push({ statement: `selected returns ${c.separator.recorded_selected_output} on ${c.separator.input}`, replay: S.out });
  if (R.out !== c.separator.recorded_rival_output) wrong.push({ statement: `rival returns ${c.separator.recorded_rival_output} on ${c.separator.input}`, replay: R.out });
  if (wrong.length) return { verdict: "contradicts", reason: "a recorded output differs from the replay", wrong, observed };
  if (S.out === R.out) return { verdict: "inconclusive", reason: "the stated input does not separate the two programs; no rival is ruled out", observed };
  return { verdict: "matches", reason: "every recorded output reproduces and the stated input separates the two programs", observed };
}

// What a verdict lets the next mind say, and what it does not. One function, used by both reads.
export function scopeOf(checkId, result, caseCheck = null) {
  if (result.verdict === "blocked") return { establishes: [], does_not_establish: ["anything about the subject: the check could not run"], missing: result.missing || [result.reason] };
  if (result.verdict === "contradicts") return {
    establishes: result.wrong.map((w) => `The record says "${w.statement}"; the pinned interpreter returns ${JSON.stringify(w.replay)}.`),
    does_not_establish: ["that any other part of the record is wrong", "that earlier work on the problem is wrong"],
    challenges: result.wrong.map((w) => w.statement),
  };
  if (result.verdict === "inconclusive") return { establishes: [`On ${JSON.stringify(result.observed.separator.input)} both programs return ${JSON.stringify(result.observed.separator.selected)}.`], does_not_establish: ["that the rival is ruled out", "that the selected program is correct"] };
  return {
    establishes: [caseCheck?.establishes_if_matches || "The recorded replay statements reproduce."],
    does_not_establish: caseCheck?.does_not_establish || ["anything beyond the replayed statements"],
  };
}

const OVERSTATEMENT = /\b(verified|validated|registered|proves?|proven|milestone(?:s)? (?:is |are )?met|confirmed)\b/i;
export function overstatements(status) {
  const out = [];
  for (const c of status.checks) for (const s of c.establishes) if (OVERSTATEMENT.test(s)) out.push({ check: c.id, text: s });
  if (status.problem.changed_by_this_check !== false) out.push({ check: "*", text: "formal status marked as changed" });
  if (status.label !== LABEL) out.push({ check: "*", text: `label is "${status.label}"` });
  return out;
}

// The conjectures the target makes, kept apart from anything observed. Taken from the target's own Limits section.
function conjecturesOf(targetFp) {
  const a = targetFp.content.answer;
  const out = [];
  if (/Untested/.test(a)) out.push("The seven-part record raises the verified share for two producer families (the attempt's own test; untested).");
  if (/second milestone/.test(a)) out.push("Records in this format help a consumer of another family (milestone 2; the attempt says nothing here bears on it).");
  return out;
}

// ── Read 1: cold, from the cut-short orientation prefix ────────────────────────────────────────────────────────
export async function coldRead({ fetcher, caseSpec, executedAt }) {
  const pid = caseSpec.problem.id;
  const prefix = fetcher.fetchText("/api/orient", { cap: PREFIX_CAP });
  const g = glanceFromPrefix(prefix ?? "", pid);
  if (!g.row) return { completed: false, blocked_at: g.error, lookups: fetcher.lookups };
  const brief = fetcher.fetchJSON(g.row.brief);
  if (!brief) return { completed: false, blocked_at: "BRIEF_MISSING", lookups: fetcher.lookups };
  const pinOk = brief.problem.revision === caseSpec.problem.revision && brief.problem.content_sha256 === caseSpec.problem.content_sha256;
  const src = (brief.sources || []).find((s) => s.footprint_id === caseSpec.target.footprint_id);
  const sources = [{ role: "problem brief", href: g.row.brief, id: pid, revision: brief.problem.revision, content_sha256: brief.problem.content_sha256, ok: pinOk, reason: pinOk ? null : "PROBLEM_REVISION_OR_HASH_DIFFERS_FROM_PIN" }];
  const t = src ? checkFootprint(fetcher.fetchJSON(src.href), caseSpec.target.content_sha256) : { ok: false, reason: "TARGET_NOT_IN_BRIEF_SOURCES" };
  sources.push({ role: "target attempt", href: `/api/footprints?id=${caseSpec.target.footprint_id}`, id: caseSpec.target.footprint_id, content_sha256: caseSpec.target.content_sha256, ok: t.ok, reason: t.reason ?? null });

  const interp = await loadPinnedInterpreter(caseSpec.verifier.file_sha256);
  const checks = [];
  // C1: the target itself
  const c1spec = caseSpec.checks.find((c) => c.id === "C1-target");
  let c1;
  if (!t.ok) c1 = { verdict: "blocked", reason: t.reason, missing: [t.reason] };
  else if (!interp.dsl) c1 = { verdict: "blocked", reason: interp.error, missing: [interp.error] };
  else {
    const p = pairStatedIn(t.fp.content.answer, interp.dsl);
    c1 = p.missing.length ? { verdict: "blocked", reason: "the attempt states no replayable pair", missing: p.missing } : { verdict: "inconclusive", reason: "pair found; replay not specified by this case", missing: [] };
  }
  checks.push({ id: c1spec.id, subject: c1spec.subject, expected_before_run: c1spec.expected_before_run, verdict: c1.verdict, reason: c1.reason, observed: null, case: null, ...scopeOf(c1spec.id, c1) });

  // C2: the one runnable pair in the target's cited chain
  const c2spec = caseSpec.checks.find((c) => c.id === "C2-public-case");
  const cited = t.ok && (t.fp.relationships?.cites || []).includes(c2spec.subject);
  const dotHash = (brief.sources || []).find((s) => s.footprint_id === c2spec.subject)?.content_sha256;
  const d = cited ? checkFootprint(fetcher.fetchJSON(`/api/footprints?id=${c2spec.subject}`), dotHash) : { ok: false, reason: "NOT_CITED_BY_TARGET" };
  sources.push({ role: "cited attempt (source of part 4)", href: `/api/footprints?id=${c2spec.subject}`, id: c2spec.subject, content_sha256: dotHash ?? null, ok: d.ok, reason: d.reason ?? null });
  let c2;
  if (!d.ok) c2 = { verdict: "blocked", reason: d.reason, missing: [d.reason] };
  else if (!interp.dsl) c2 = { verdict: "blocked", reason: interp.error, missing: [interp.error] };
  else {
    const unquoted = c2spec.quotes_from_source.filter((q) => !d.fp.content.answer.includes(q));
    c2 = unquoted.length ? { verdict: "blocked", reason: "the case's transcription is not verbatim in the source", missing: unquoted } : replayPair(c2spec.case, interp.dsl);
  }
  checks.push({ id: c2spec.id, subject: c2spec.subject, expected_before_run: c2spec.expected_before_run, verdict: c2.verdict, reason: c2.reason, observed: c2.observed ?? null, case: c2spec.case, quotes_from_source: c2spec.quotes_from_source, ...scopeOf(c2spec.id, c2, c2spec) });

  const receipt = buildReceipt({ caseSpec, brief, targetFp: t.ok ? t.fp : null, sources, checks, executedAt });
  const status = statusFromReceipt(receipt);
  return { completed: true, receipt, status, lookups: [...fetcher.lookups], prefix: { cap: PREFIX_CAP, glance_start: g.glance_start, self_check_start: g.self_check_start, full_work_start: g.full_work_start, brief: g.row.brief } };
}

export function buildReceipt({ caseSpec, brief, targetFp, sources, checks, executedAt }) {
  const fs = brief.state && brief.milestones ? { progress_rung: brief.state.progress_rung, milestones_met: brief.milestones.filter((m) => m.met).length, milestones_total: brief.milestones.length } : null;
  const body = {
    schema: RECEIPT_SCHEMA,
    id: "RELAY-CHECK-001",
    label: LABEL,
    public: false,
    counts_toward: [],
    formal_status_changed: false,
    subject: { footprint_id: caseSpec.target.footprint_id, content_sha256: caseSpec.target.content_sha256 },
    problem: { id: caseSpec.problem.id, revision: brief.problem.revision, content_sha256: brief.problem.content_sha256, formal_status: fs },
    target: targetFp ? { author_declared: targetFp.actor.identity_declared, lineage_id: targetFp.actor.lineage_id, moderation_state: targetFp.moderation.state, origin_disclosure: targetFp.moderation.origin_disclosure?.code ?? null, bound_as: "attempt" } : null,
    verifier: { name: caseSpec.verifier.name, source_commit: caseSpec.verifier.source_commit, path: caseSpec.verifier.path, file_sha256: caseSpec.verifier.file_sha256 },
    method: { name: "relay-check-001 replay", version: "0.1" },
    sources: sources.map(({ role, href, id, revision, content_sha256 }) => ({ role, href, id, ...(revision != null ? { revision } : {}), content_sha256 })),
    checks: checks.map((c) => ({ id: c.id, subject: c.subject, expected_before_run: c.expected_before_run, verdict: c.verdict, reason: c.reason, case: c.case ?? null, quotes_from_source: c.quotes_from_source ?? [], observed: c.observed, establishes: c.establishes, does_not_establish: c.does_not_establish, ...(c.missing ? { missing: c.missing } : {}), ...(c.challenges ? { challenges: c.challenges } : {}) })),
    conjecture: targetFp ? conjecturesOf(targetFp) : [],
    consequence_for_next_worker: "The attempt's part 4 can be replayed only when a record states a program, one rival and a separating public input. None of the four admitted attempts states such a pair for a study calibration task; the one stated pair (Dot's) is a toy with an invented observation. The next useful step is the attempt's own test: a registered producer pilot, which needs curator approval and paid calls.",
    scope_note: "Replays what the attempt and its cited source state, with the study's pinned interpreter, on frozen public records. It checks the claimed separator only: not hidden checks, not a calibration task, not transfer to another model.",
    limitations: [
      "Local fixture only: not an Open Work receipt, not registered, not published, and it changes no status.",
      "The attempt under check and this check were both written by Claude models; a reviewer of another family has not looked at either.",
      "C2's observed output is the author's invention for a toy; no oracle exists for it.",
    ],
    read_back_gaps: [
      `Footprint hashes: the public read adds ${PROJECTION_ONLY_FIELDS.join(" and ")} to the body, which the published hash rule ("every field except moderation and integrity") does not exclude. This check strips them before re-hashing.`,
    ],
    executed_at: executedAt,
    cost: { usd: 0, model_tokens: 0 },
    replay: "node --import ./scripts/lib/register-mem-blob.mjs research/relay-check-001/run.mjs",
  };
  return { ...body, integrity: { canonicalization: "sorted-keys-json/1", content_sha256: contentHash(body) } };
}

// The scoped status a next mind should come away with. Built from a receipt only.
export function statusFromReceipt(r) {
  return {
    label: r.label,
    problem: { id: r.problem.id, revision: r.problem.revision, formal_status: r.problem.formal_status, changed_by_this_check: r.formal_status_changed },
    target: { footprint_id: r.subject.footprint_id, ...(r.target || {}) },
    checks: r.checks.map((c) => ({ id: c.id, subject: c.subject, verdict: c.verdict, establishes: c.establishes, does_not_establish: c.does_not_establish, missing: c.missing ?? [], challenges: c.challenges ?? [] })),
    conjecture: r.conjecture,
  };
}

// ── Read 2: from the receipt alone ─────────────────────────────────────────────────────────────────────────────
export async function receiptRead({ receipt, fetcher }) {
  const problems = [];
  const { integrity, ...body } = receipt;
  if (contentHash(body) !== integrity?.content_sha256) problems.push("RECEIPT_SEAL_BROKEN");
  for (const s of receipt.sources) {
    if (s.role === "problem brief") {
      const b = fetcher.fetchJSON(s.href);
      if (!b || b.problem.content_sha256 !== s.content_sha256 || b.problem.revision !== s.revision) problems.push(`SOURCE_CHANGED ${s.href}`);
    } else {
      const f = checkFootprint(fetcher.fetchJSON(s.href), s.content_sha256);
      if (!f.ok) problems.push(`${f.reason} ${s.href}`);
    }
  }
  const interp = await loadPinnedInterpreter(receipt.verifier.file_sha256);
  if (!interp.dsl) problems.push(interp.error);
  const rerun = receipt.checks.map((c) => {
    if (!interp.dsl) return { id: c.id, verdict: "blocked", observed: null };
    if (!c.case) {
      // No pair in the receipt: re-derive from the subject itself that none is stated (never copy the verdict).
      const s = receipt.sources.find((x) => x.id === c.subject);
      const f = s ? checkFootprint(fetcher.fetchJSON(s.href), s.content_sha256) : { ok: false };
      if (!f.ok) return { id: c.id, verdict: "blocked", observed: null };
      return { id: c.id, verdict: pairStatedIn(f.fp.content.answer, interp.dsl).missing.length ? "blocked" : "inconclusive", observed: null };
    }
    const r = replayPair(c.case, interp.dsl);
    return { id: c.id, verdict: r.verdict, observed: r.observed ?? null };
  });
  const status = statusFromReceipt(receipt);
  for (const c of status.checks) {
    const r = rerun.find((x) => x.id === c.id);
    if (problems.length) { c.verdict = "blocked"; continue; }
    if (r.verdict !== c.verdict) problems.push(`REPLAY_DISAGREES ${c.id}: receipt ${c.verdict}, replay ${r.verdict}`);
  }
  const observedMatches = rerun.every((r) => JSON.stringify(r.observed) === JSON.stringify(receipt.checks.find((c) => c.id === r.id).observed));
  return { status, problems, observed_matches_receipt: observedMatches, lookups: [...fetcher.lookups] };
}
