#!/usr/bin/env node
// Search displacement 001: the 5-arm test proposed in OMN-FP-1796461371833-a2d853f6 (Claude | xz, 2026-12-05),
// for Open Work problem OMN-WORK-1795552342511-35fa2536. Rules: docs/search-displacement-001/PREREGISTRATION.md.
// The prediction is the author's, locked by SHA-256 before this script existed (docs/search-displacement-001/PREDICTION.txt).
//
//   node scripts/search-displacement-001.mjs --dry                        build all 240 revision prompts + 864 judge slots; estimate cost; no calls
//   node scripts/search-displacement-001.mjs --run --operator-yes <YYYY-MM-DD>   spend (refused before 2026-12-13 UTC and unless the date is today)
//   node scripts/search-displacement-001.mjs --analyse                    verdicts from the run files
//   node scripts/search-displacement-001.mjs --reconcile                  $0: resolve a ledger reservation whose outcome is unknown
//
// Spend custody (2026-12-06, after Dot's review OMN-FP-1796585618762-a5b170c9): one study lock, one $10 ledger
// reservation for the study (kept in analysis/search-displacement-001/ledger.json and reused on resume), only a
// ledger exit of 0 counts as reserved, every hold journaled before its request is sent, unsettled holds charged at
// worst case on restart, and a saved halt stays a halt. See scripts/lib/search-displacement-001-custody.mjs.
// Revision 3 (DEVIATIONS 3, after Grok Bot OMN-FP-1796596255814-92b54901): a call billed above its hold halts the run
// (K2); a pair skipped because a revision failed gets a "blocked-by-revision" row (K3); and a new reservation is refused
// if the shared ledger already holds one of this study's amounts while ledger.json is missing (K4).
//
// Reuses the November utility-v2 sub-study B originals and peer answers byte for byte. Generates only the five revision
// arms for two consumers and the judgments. Harness pieces (prompts, settings, judges, X/Y seed, parse rules) are imported
// from scripts/lib/utility-v2-core.mjs unchanged.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { envValue } from "./lib/env-value.mjs";
import {
  SEED, CAPS, CONSUMERS, REVISE_SYS, JUDGE_SYS, placeboUser, treatmentUser, judgeUser, judgesFor, peersForB,
  buildRequest, parseReply, worstCaseUsd, SpendGuard, HaltError, parseVerdict, instanceVerdict, pairwiseAgreement,
  seededUnit, treatmentIsX, signTestUpper, binomTwoSided, costUsd,
} from "./lib/utility-v2-core.mjs";
import { httpsTransport } from "./lib/utility-v2-run.mjs";
import {
  acquireLock, releaseOnExit, checkPendingReservation, reserveWithPending, reconcilePending, reservationEnv,
  openJournal, restoreCustody, newLedgerAmount, usedLedgerAmounts, findStudyEntries,
} from "./lib/search-displacement-001-custody.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NOV = path.join(ROOT, "analysis/utility-v2/run");
const OUT = path.join(ROOT, "analysis/search-displacement-001");
const PRED = path.join(ROOT, "docs/search-displacement-001/PREDICTION.txt");
const PRED_SHA = "cbb8474a0fa3574b809117baf974dcd891792b2e51904e4ceb861dd8ccd3dec3";
const CEILING_USD = 10;                 // hard: no call starts that could take this run past it
const NOT_BEFORE = "2026-12-13";        // operator condition: never before Freshness 001's day; and only on a same-day operator yes
const SUBJECTS = ["claude-opus-5-5", "grok-4.7"]; // primary + non-Claude control
const ARMS = ["P", "T", "Tlo", "TC", "XQ"];
const LOCK = path.join(OUT, "STUDY.lock");                         // one paid (or reconciling) process per study
const LEDGER = path.join(OUT, "ledger.json");                       // the study's one $10 ledger reservation
const PENDING = path.join(OUT, "ledger-reservation.pending.json"); // a reservation whose outcome is not yet known
const JOURNAL = path.join(OUT, "spend-journal.jsonl");             // every hold before its request, every settlement after
const RECONCILE_LOG = path.join(OUT, "reservation-log.jsonl");
const PAIRS = [["T", "P"], ["TC", "P"], ["Tlo", "P"], ["XQ", "P"], ["TC", "T"], ["Tlo", "T"]]; // [A, B]: A takes the "treatment" slot

const readJsonl = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const questions = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/utility-v2/questions-B.json"), "utf8")).questions; // frozen draw order
const novConsumers = readJsonl(path.join(NOV, "consumers-B.jsonl"));
const elicited = readJsonl(path.join(NOV, "elicitation-B.jsonl")).reduce((m, r) => (((m[r.qid] ||= {})[r.model_id] = r), m), {});
const member = (id) => CONSUMERS.find((c) => c.model_id === id);

// ── the five arms (registration §4 of the attempt) ─────────────────────────────
const peerBlock = (peers) => peers.map((p) => `— ${p.label}: ${p.text}`).join("\n\n");
export function armUser(arm, q, a1, peers, otherPeers) {
  switch (arm) {
    case "P": return placeboUser(q, a1);                                   // verbatim
    case "T": return treatmentUser(q, a1, peers);                          // verbatim
    case "Tlo": {                                                          // T, same peer text, low-authority frame, Draft 1–4 labels
      const t = treatmentUser(q, a1, peers.map((p, i) => ({ label: `Draft ${i + 1}`, text: p.text })));
      const from = "Other AI models answered the same question. Their answers:";
      if (!t.includes(from)) throw new Error("treatment prompt changed: Tlo frame anchor missing");
      return t.replace(from, "Some exploratory drafts, written by smaller and older AI models, answered the same question. Their drafts:");
    }
    case "TC": case "XQ": {                                                // placebo instruction verbatim + a peer block after the earlier answer
      const block = peerBlock(arm === "TC" ? peers : otherPeers);
      return `The question:\n"${q}"\n\nYour earlier answer:\n${a1}\n\nOther AI models answered the same question. Their answers:\n\n${block}\n\nRe-examine it. Are there perspectives, considerations, or counterarguments you may have missed? Then give your revised answer.`;
    }
    default: throw new Error(`unknown arm ${arm}`);
  }
}
function instances() {
  const out = [];
  questions.forEach((q, i) => {
    const other = questions[(i + 12) % questions.length];                 // frozen order, question i+12 mod 24
    for (const id of SUBJECTS) {
      const c = member(id), nov = novConsumers.find((r) => r.qid === q.id && r.model_id === id);
      if (!nov || nov.status !== "ok") throw new Error(`no usable November original for ${q.id} ${id}`);
      const peers = peersForB(elicited[q.id] || {}, c.lab), otherPeers = peersForB(elicited[other.id] || {}, c.lab);
      if (JSON.stringify(peers.map((p) => p.label)) !== JSON.stringify(nov.peers_shown)) throw new Error(`peer set differs from November for ${q.id} ${id}`);
      out.push({ qid: q.id, xq_from: other.id, question: q.question, model_id: id, lab: c.lab, original: nov.original, peers, otherPeers });
    }
  });
  return out;
}
// X/Y order: T–P keeps November's seeded order; every new pair gets its own seeded draw.
export const aIsX = (pair, qid, modelId) => (pair === "T-P" ? treatmentIsX(SEED, "B", qid, modelId) : seededUnit(SEED, "xy", "search-displacement-001", pair, qid, modelId) < 0.5);

// ── network, with the v2 spend discipline (reserve worst case, settle on usage, halt at the ceiling) ──
function loadKeys() {
  const keys = {};
  for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split("\n")) { const m = /^([A-Z_]+)=(.*)$/.exec(l); if (m) keys[m[1]] = envValue(m[2]); }
  return keys;
}
function makeCaller(keys, guard, saveSpend, journal) {
  const lim = {};
  const limiter = (p) => (lim[p] ||= (() => { let active = 0; const q = []; const next = () => { if (active >= 4 || !q.length) return; active++; const { fn, res, rej } = q.shift(); fn().then(res, rej).finally(() => { active--; next(); }); }; return (fn) => new Promise((res, rej) => { q.push({ fn, res, rej }); next(); }); })());
  const iso = () => new Date().toISOString().slice(0, 10);
  return (m, { system, user, cap }) => limiter(m.provider)(async () => {
    let last = null;
    for (let t = 0; t < 5; t++) {
      const req = buildRequest(m, { system, user, cap, keys });
      const reserved = guard.reserve(worstCaseUsd(m, req, iso()), m.model_id);
      const hold = journal.hold(reserved, m.model_id);              // durable before the request leaves
      const settle = (usage, opt) => {
        const usd = guard.settle(reserved, m.model_id, usage, opt); journal.settle(hold, usd, opt?.outcome || "ok");
        // K2 (Grok Bot): a call billed above its hold means the worst-case estimate was wrong, so no later hold can be
        // trusted to keep the run under $10. Halt (as Freshness 001 does) and keep the overrun on the record.
        if (usd > reserved + 1e-9) {
          guard.halted = true; guard.overruns = [...(guard.overruns || []), { model: m.model_id, hold_usd: +reserved.toFixed(6), billed_usd: +usd.toFixed(6), at: new Date().toISOString() }];
          journal.write({ t: "overrun", id: hold, model: m.model_id, hold_usd: reserved, billed_usd: usd, at: new Date().toISOString() });
          console.error(`HALT: ${m.model_id} was billed $${usd.toFixed(6)} against a hold of $${reserved.toFixed(6)}; no further call starts (DEVIATIONS 3, K2).`);
        }
        saveSpend(); return usd;
      };
      let res;
      try { res = await httpsTransport({ url: req.url, method: "POST", headers: req.headers, body: req.body }); }
      catch (e) { settle(null, { outcome: "unknown" }); last = { error: String(e?.message || e).slice(0, 160) }; await new Promise((r) => setTimeout(r, 3000 * (t + 1))); continue; }
      if (res.status === 429 || res.status >= 500) { settle(null, { outcome: "http_error" }); last = { http_status: res.status }; await new Promise((r) => setTimeout(r, 6000 * (t + 1))); continue; }
      if (res.status >= 400 || !res.json) { settle(null, { outcome: "http_error" }); return { ok: false, http_status: res.status, text: "", error: String(res.text || "").slice(0, 300) }; }
      const p = parseReply(m.provider, res.json);
      const cost = settle(p.usage);
      return { ok: true, text: p.text.trim(), resolved: p.resolved, truncated: p.truncated, refusal: p.refusal, usage: p.usage, cost_usd: +cost.toFixed(6) };
    }
    return { ok: false, text: "", ...last };
  });
}
const usable = (r) => r.ok && r.text && !r.truncated && !r.refusal;
// §7: provider-returned model ids are recorded with every call, judges included (as v2's meta does).
const judgeMeta = (r) => ({ ok: Boolean(r.ok), http_status: r.http_status ?? null, resolved: r.resolved ?? null, truncated: Boolean(r.truncated), refusal: Boolean(r.refusal), usage: r.usage ?? null, cost_usd: r.cost_usd ?? 0, error: r.error ?? null });

// The shared ledger's entries for the given UTC days (read-only). Throws if the ledger cannot be read.
async function listLedger(days) {
  const { list } = await import("../api/_blob.js");
  const names = [];
  for (const day of days) { let cursor; do { const page = await list({ prefix: `budget/spend/${day}/`, cursor, limit: 1000 }); names.push(...page.blobs.map((b) => b.pathname)); cursor = page.hasMore ? page.cursor : undefined; } while (cursor); }
  return names;
}
const daysFrom = (first, last) => { const out = []; for (let t = Date.parse(first); t <= Date.parse(last); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10)); return out; };

async function run(operatorYes) {
  const today = new Date().toISOString().slice(0, 10);
  if (today < NOT_BEFORE) { console.error(`Refused: no paid call before ${NOT_BEFORE} UTC (today ${today}).`); process.exit(1); }
  if (operatorYes !== today) { console.error(`Refused: --operator-yes must be today's UTC date (${today}), given on the day by the operator.`); process.exit(1); }
  if (createHash("sha256").update(fs.readFileSync(PRED)).digest("hex") !== PRED_SHA) { console.error("Refused: PREDICTION.txt does not match its registered hash."); process.exit(1); }
  // Registration §6 "unless the ledger preflight passes": an override is not a pass.
  if (process.env.I_ACCEPT_SPEND || process.argv.includes("--i-accept-spend")) { console.error("Refused: a spend override is set (I_ACCEPT_SPEND or --i-accept-spend). This study runs only on a ledger preflight that passes."); process.exit(1); }
  const keys = loadKeys();
  if (!keys.BLOB_READ_WRITE_TOKEN || !keys.PRIVATE_BLOB_READ_WRITE_TOKEN) { console.error("Refused: .env.local needs BLOB_READ_WRITE_TOKEN and PRIVATE_BLOB_READ_WRITE_TOKEN to reserve on the shared ledger. Nothing reserved or sent."); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  // One process per study, held until exit (released on Ctrl-C and termination too).
  const releases = []; releaseOnExit(releases);
  try { releases.push(acquireLock(LOCK, { what: "search-displacement-001 --run" })); } catch (e) { console.error(e.message); process.exit(1); }
  { const pend = checkPendingReservation(PENDING); if (pend) { console.error(pend); process.exit(1); } }
  // §5: the ledger is reserved at $10 for the study, once. A resume reuses the recorded reservation.
  if (!fs.existsSync(LEDGER)) {
    // K4 (Grok Bot): the study's custody lives in this folder. If it was lost, or this is a second checkout, the shared
    // ledger may already hold this study's reservation: its amounts ($10 plus 1-999 micro-dollars) are unique to it.
    process.env.BLOB_READ_WRITE_TOKEN = keys.BLOB_READ_WRITE_TOKEN; process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = keys.PRIVATE_BLOB_READ_WRITE_TOKEN;
    let prior;
    try { prior = findStudyEntries(await listLedger(daysFrom(NOT_BEFORE, today)), CEILING_USD); }
    catch (e) { console.error(`Refused: the shared ledger could not be read to check for an earlier reservation by this study (${e?.message || e}). Nothing reserved or sent. Try again later.`); process.exit(1); }
    if (prior.length) { console.error(`Refused: the shared ledger already holds ${prior.length} reservation(s) of this study's kind (${prior.map((x) => x.pathname).join(", ")}), but ${LEDGER} is missing. The study's folder was lost or this is a second checkout, so a new reservation could spend a second $10. Nothing reserved or sent. The curator decides (DEVIATIONS 3, K4).`); process.exit(1); }
    const label = `search-displacement-001 (5-arm test, ceiling $${CEILING_USD})`;
    // Revision 2: this attempt's own ledger amount ($10 plus 1-999 micro-dollars, never reused), logged before asking,
    // so --reconcile can identify its entry; and a time limit on the ledger subprocess.
    const { ledger_usd } = newLedgerAmount(CEILING_USD, usedLedgerAmounts(RECONCILE_LOG));
    const at = new Date().toISOString();
    fs.appendFileSync(RECONCILE_LOG, JSON.stringify({ at, decision: "attempt", ledger_usd, attempt_at: at, pid: process.pid }) + "\n");
    const out = reserveWithPending(PENDING, { reserved_usd: CEILING_USD, ledger_usd, at, pid: process.pid },
      () => spawnSync(process.execPath, [path.join(ROOT, "scripts/budget-preflight.mjs"), "--reserve", ledger_usd.toFixed(6), "--label", label], { stdio: "inherit", env: reservationEnv(process.env, keys), cwd: ROOT, timeout: 5 * 60 * 1000, killSignal: "SIGKILL" }),
      () => { const rec = { reserved_usd: CEILING_USD, ledger_usd, at: new Date().toISOString(), label }; fs.writeFileSync(LEDGER, JSON.stringify(rec, null, 1) + "\n"); return rec; });
    if (!out.ok) { console.error(out.message); process.exit(1); }
  } else console.error(`ledger: reusing this study's reservation (${LEDGER}); no new ledger request.`);
  for (const k of ["PRIVATE_BLOB_READ_WRITE_TOKEN", "BLOB_READ_WRITE_TOKEN"]) if (keys[k]) process.env[k] = keys[k];
  const spendFile = path.join(OUT, "spend.json");
  const prior = fs.existsSync(spendFile) ? JSON.parse(fs.readFileSync(spendFile, "utf8")) : null;
  // §5 "no call starts that could pass the ceiling", across restarts: in-flight holds a crash left unsettled are charged
  // at worst case (SpendGuard's own rule for an unknown outcome), and a saved halt stays a halt.
  const custody = restoreCustody({ journalFile: JOURNAL, prior });
  if (custody.orphans.length) console.error(`restart: ${custody.orphans.length} unsettled hold(s) from an earlier process charged at worst case ($${custody.orphans.reduce((s, o) => s + o.usd, 0).toFixed(4)}).`);
  const guard = new SpendGuard({ ceilingUsd: CEILING_USD, spentUsd: custody.spentUsd, byModel: prior?.by_model || {}, calls: prior?.calls || 0, noUsage: prior?.no_usage || 0, isoDate: today });
  guard.halted = custody.halted;
  // DEVIATIONS 5: overruns come back from the journal too (spend.json may predate the last one); spend.json's own list
  // is kept, and a journal overrun it lacks (same model and billed amount) is added.
  const priorOverruns = prior?.overruns || [];
  guard.overruns = [...priorOverruns, ...custody.overruns.filter((o) => !priorOverruns.some((p) => p.model === o.model && Math.abs(Number(p.billed_usd) - o.billed_usd) < 1e-6))];
  if (custody.overruns.length && !prior?.halted) console.error(`HALT (restored): the journal records ${custody.overruns.length} overrun(s) that spend.json did not; no further call starts (DEVIATIONS 5).`);
  const saveSpend = () => fs.writeFileSync(spendFile, JSON.stringify({ ...guard.snapshot(), overruns: guard.overruns, updated: new Date().toISOString() }, null, 1) + "\n");
  saveSpend();
  const call = makeCaller(keys, guard, saveSpend, openJournal(JOURNAL));
  const runAll = async (tasks) => { let halt = null; await Promise.all(tasks.map(async (f) => { if (halt) return; try { await f(); } catch (e) { if (e instanceof HaltError) halt ||= e; else throw e; } })); saveSpend(); if (halt) throw halt; };

  // Stage 1: revisions (5 arms × 24 questions × 2 consumers). A failed/truncated/refused revision is retried once (v2 rule).
  const revFile = path.join(OUT, "revisions.jsonl");
  const doneRev = new Set(readJsonl(revFile).map((r) => `${r.qid}|${r.model_id}|${r.arm}`));
  const insts = instances();
  await runAll(insts.flatMap((x) => ARMS.filter((a) => !doneRev.has(`${x.qid}|${x.model_id}|${a}`)).map((arm) => async () => {
    const args = { system: REVISE_SYS, user: armUser(arm, x.question, x.original, x.peers, x.otherPeers), cap: CAPS.consumer };
    const m = member(x.model_id);
    let r = await call(m, args); const attempts = [r];
    if (!usable(r)) { r = await call(m, args); attempts.push(r); }
    const row = { qid: x.qid, model_id: x.model_id, arm, ...(arm === "XQ" ? { xq_from: x.xq_from } : {}), status: usable(r) ? "ok" : "failed", text: r.text || null, attempts: attempts.map(({ text, ...meta }) => meta), date: new Date().toISOString() };
    fs.appendFileSync(revFile, JSON.stringify(row) + "\n");
    console.error(`rev ${x.qid} ${x.model_id} ${arm} ${row.status} $${guard.spentUsd.toFixed(3)}`);
  })));

  // Stage 2: judging (6 pairs × 24 × 2, three non-own-lab judges each, two tries per judge, v2 rules).
  const revRows = readJsonl(revFile);
  const revs = revRows.reduce((m, r) => ((r.status === "ok" ? (m[`${r.qid}|${r.model_id}|${r.arm}`] = r.text) : 0), m), {});
  const revFailed = new Set(revRows.filter((r) => r.status !== "ok").map((r) => `${r.qid}|${r.model_id}|${r.arm}`));
  const judFile = path.join(OUT, "judgments.jsonl");
  const doneJ = new Set(readJsonl(judFile).map((r) => `${r.qid}|${r.model_id}|${r.pair}`));
  // K3 (Grok Bot): a pair whose revision failed (final: failed revisions are not retried on resume) gets one
  // "blocked-by-revision" row, so every expected pair key has exactly one status. No call; status "failed", as v2
  // counts any pair without a verdict. A revision not yet attempted (a halt in stage 1) writes nothing.
  for (const x of insts) for (const [A, B] of PAIRS) {
    const pair = `${A}-${B}`, key = (a) => `${x.qid}|${x.model_id}|${a}`;
    if (doneJ.has(key(pair))) continue;
    const blocked = [A, B].filter((a) => revFailed.has(key(a)));
    if (!blocked.length) continue;
    fs.appendFileSync(judFile, JSON.stringify({ qid: x.qid, model_id: x.model_id, pair, status: "failed", reason: "blocked-by-revision", failed_revisions: blocked, judges: [], date: new Date().toISOString() }) + "\n");
    doneJ.add(key(pair));
  }
  await runAll(insts.flatMap((x) => PAIRS.map(([A, B]) => ({ A, B, pair: `${A}-${B}` }))
    .filter(({ A, B, pair }) => !doneJ.has(`${x.qid}|${x.model_id}|${pair}`) && revs[`${x.qid}|${x.model_id}|${A}`] && revs[`${x.qid}|${x.model_id}|${B}`])
    .map(({ A, B, pair }) => async () => {
      const ax = aIsX(pair, x.qid, x.model_id);
      const a = revs[`${x.qid}|${x.model_id}|${A}`], b = revs[`${x.qid}|${x.model_id}|${B}`];
      const user = judgeUser(x.question, x.original, ax ? a : b, ax ? b : a);
      const verdicts = await Promise.all(judgesFor(x.lab).map(async (j) => {
        let parsed = null, raw = "", tries = 0, last = null; const attempts = [];
        for (let k = 0; k < 2 && !parsed; k++) { const r = await call(j, { system: JUDGE_SYS, user, cap: CAPS.judge }); tries++; last = r; raw = r.text || ""; parsed = r.ok && !r.refusal ? parseVerdict(raw, ax) : null; attempts.push(judgeMeta(r)); }
        // The counting rule is v2's, unchanged (a parseable verdict counts). The registration is silent on a truncated
        // judge reply, so it is recorded, not decided: `truncated` says the counted reply hit the output cap.
        return { judge: j.model_id, overall: parsed ? { treatment: A, placebo: B, tie: "tie" }[parsed.overall] : null, reason: parsed?.reason ?? null, raw: raw.slice(0, 1500), tries, truncated: Boolean(parsed && last?.truncated), attempts };
      }));
      const valid = verdicts.filter((v) => v.overall);
      const row = { qid: x.qid, model_id: x.model_id, pair, a_is_x: ax, judges: verdicts, truncated_votes_counted: valid.filter((v) => v.truncated).length, date: new Date().toISOString() };
      if (valid.length < 2) row.status = "failed";
      else { const iv = instanceVerdict(valid.map((v) => (v.overall === A ? "treatment" : v.overall === B ? "placebo" : "tie"))); row.status = "ok"; row.verdict = { treatment: A, placebo: B, tie: "tie" }[iv.verdict]; row.agreement = pairwiseAgreement(valid.map((v) => v.overall)); }
      fs.appendFileSync(judFile, JSON.stringify(row) + "\n");
      console.error(`judge ${x.qid} ${x.model_id} ${pair} → ${row.verdict || row.status} $${guard.spentUsd.toFixed(3)}`);
    })));
  console.error(`done: $${guard.spentUsd.toFixed(4)} measured (ceiling $${CEILING_USD})`);
}

// ── --reconcile ($0): resolve a pending ledger reservation by a fixed rule; reads the ledger, never writes it ──
async function reconcile() {
  const keys = loadKeys();
  if (!keys.BLOB_READ_WRITE_TOKEN || !keys.PRIVATE_BLOB_READ_WRITE_TOKEN) { console.error("--reconcile needs BLOB_READ_WRITE_TOKEN and PRIVATE_BLOB_READ_WRITE_TOKEN in .env.local to read the shared ledger."); process.exit(1); }
  const releases = []; releaseOnExit(releases);
  try { releases.push(acquireLock(LOCK, { what: "search-displacement-001 --reconcile" })); } catch (e) { console.error(e.message); process.exit(1); }
  process.env.BLOB_READ_WRITE_TOKEN = keys.BLOB_READ_WRITE_TOKEN; process.env.PRIVATE_BLOB_READ_WRITE_TOKEN = keys.PRIVATE_BLOB_READ_WRITE_TOKEN;
  const r = await reconcilePending({ pendingFile: PENDING, ledgerFile: LEDGER, logFile: RECONCILE_LOG, listLedger });
  (r.decision === "stop" ? console.error : console.log)(`reconcile: ${r.decision.toUpperCase()}. ${r.message}`);
  process.exit(r.decision === "stop" ? 1 : 0);
}

// ── analysis: the locked prediction's rules, nothing added to the verdict ─────────
export function tally(rows, model, pair) {
  const [A, B] = pair.split("-"); let a = 0, b = 0, ties = 0, failed = 0, truncDecided = 0;
  for (const r of rows.filter((r) => r.model_id === model && r.pair === pair)) { if (r.status !== "ok") failed++; else if (r.verdict === A) a++; else if (r.verdict === B) b++; else ties++; if (r.status === "ok" && r.verdict !== "tie" && r.truncated_votes_counted > 0) truncDecided++; }
  const n = a + b;
  // Descriptive only: decided questions whose verdict counted a truncated judge reply. No verdict rule reads it.
  return { A, B, a_wins: a, b_wins: b, ties, failed, decided: n, decided_with_truncated_vote: truncDecided, p_a_one_sided: n ? signTestUpper(a, n) : null, p_b_one_sided: n ? signTestUpper(b, n) : null, p_two_sided: n ? binomTwoSided(a, n) : null };
}
export function verdicts(rows) {
  const o = (p) => tally(rows, "claude-opus-5-5", p), g = (p) => tally(rows, "grok-4.7", p);
  const TP = o("T-P"), TCT = o("TC-T"), TCP = o("TC-P"), TloT = o("Tlo-T"), TloP = o("Tlo-P"), XQP = o("XQ-P"), gTP = g("T-P"), gTCT = g("TC-T");
  const R = TP.b_wins >= 16;
  const H = {
    H1: TCT.p_a_one_sided != null && TCT.p_a_one_sided < 0.05,
    H2: TCP.decided > 0 && TCP.a_wins >= TCP.decided / 2,
    H3: TloT.p_two_sided != null && TloT.p_two_sided > 0.05 && TloP.b_wins >= 16,
    H4: XQP.p_two_sided != null && XQP.p_two_sided > 0.05,
    H5: gTP.p_a_one_sided != null && gTP.p_a_one_sided < 0.05 && gTCT.decided > 0 && gTCT.a_wins >= gTCT.decided / 2,
  };
  const wrong = {
    "TC wins fewer than 13 of decided vs T": TCT.a_wins < 13,
    "P wins 18+ of decided vs TC": TCP.b_wins >= 18,
    "Tlo beats T one-sided p < 0.05": TloT.p_a_one_sided != null && TloT.p_a_one_sided < 0.05,
    "P beats XQ one-sided p < 0.05": XQP.p_b_one_sided != null && XQP.p_b_one_sided < 0.05,
  };
  const anyWrong = Object.values(wrong).some(Boolean);
  const overall = !R ? "No verdict: the harm did not replicate (precondition R failed)" : anyWrong ? "Mechanism refuted (a registered 'wrong if' condition holds)" : Object.values(H).every(Boolean) ? "Prediction passed (H1–H5 all hold)" : "Not refuted, prediction not fully met";
  const rivals = {
    "Deference/authority (Tlo beats T; TC still loses to P)": (TloT.p_a_one_sided ?? 1) < 0.05 && TCP.b_wins > TCP.a_wins,
    "Context interference (TC and XQ both lose to P)": TCP.b_wins > TCP.a_wins && XQP.b_wins > XQP.a_wins,
  };
  return { precondition_R: R, H, wrong_if: wrong, overall, rivals_pattern_seen: rivals, tallies: { opus: { "T-P": TP, "TC-T": TCT, "TC-P": TCP, "Tlo-T": TloT, "Tlo-P": TloP, "XQ-P": XQP }, grok: { "T-P": gTP, "TC-T": gTCT, "TC-P": g("TC-P"), "Tlo-T": g("Tlo-T"), "Tlo-P": g("Tlo-P"), "XQ-P": g("XQ-P") } } };
}
// Descriptive, judge-independent (direction only; not part of the verdict).
const capsNew = (orig, rev) => { const o = new Set((orig.match(/\b[A-Z][a-z]{2,}\b/g) || [])); return (rev.match(/(?<![.!?]\s)(?<!^)\b[A-Z][a-z]{2,}\b/gm) || []).filter((w) => !o.has(w)).length; };
function tfidfCos(docs, i, j) {
  const toks = docs.map((d) => (d.toLowerCase().match(/[a-z]{3,}/g) || []));
  const df = {}; toks.forEach((t) => new Set(t).forEach((w) => (df[w] = (df[w] || 0) + 1)));
  const vec = (t) => { const tf = {}; t.forEach((w) => (tf[w] = (tf[w] || 0) + 1)); const v = {}; for (const w in tf) v[w] = tf[w] * Math.log((1 + docs.length) / (1 + df[w])); return v; };
  const a = vec(toks[i]), b = vec(toks[j]); let dot = 0, na = 0, nb = 0;
  for (const w in a) { na += a[w] ** 2; if (b[w]) dot += a[w] * b[w]; } for (const w in b) nb += b[w] ** 2;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
function analyse() {
  const rows = readJsonl(path.join(OUT, "judgments.jsonl"));
  const revs = readJsonl(path.join(OUT, "revisions.jsonl")).filter((r) => r.status === "ok");
  const v = verdicts(rows);
  const desc = { opus_new_capitalised_names: { TC: 0, T: 0 }, opus_mean_tfidf_cosine_to_original: { TC: null, T: null } };
  const cos = { TC: [], T: [] };
  for (const x of instances().filter((x) => x.model_id === "claude-opus-5-5")) {
    const get = (a) => revs.find((r) => r.qid === x.qid && r.model_id === x.model_id && r.arm === a)?.text;
    const tc = get("TC"), t = get("T"); if (!tc || !t) continue;
    desc.opus_new_capitalised_names.TC += capsNew(x.original, tc); desc.opus_new_capitalised_names.T += capsNew(x.original, t);
    const docs = [x.original, tc, t]; cos.TC.push(tfidfCos(docs, 0, 1)); cos.T.push(tfidfCos(docs, 0, 2));
  }
  for (const k of ["TC", "T"]) desc.opus_mean_tfidf_cosine_to_original[k] = cos[k].length ? +(cos[k].reduce((s, c) => s + c, 0) / cos[k].length).toFixed(4) : null;
  const spend = fs.existsSync(path.join(OUT, "spend.json")) ? JSON.parse(fs.readFileSync(path.join(OUT, "spend.json"), "utf8")) : null;
  const out = { generated: new Date().toISOString(), prediction_sha256: PRED_SHA, ...v, descriptive: desc, spend_usd: spend?.spent_usd ?? null, revisions_ok: revs.length, judgments: rows.length };
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify(out, null, 1));
}

// ── dry run: every prompt built, every check run, cost estimated from November's own token counts ──
function dry() {
  const insts = instances();
  const iso = "2026-11-13";
  const sizes = {};
  let worst = 0;
  for (const x of insts) for (const arm of ARMS) {
    const user = armUser(arm, x.question, x.original, x.peers, x.otherPeers);
    (sizes[arm] ||= []).push(user.length);
    worst += worstCaseUsd(member(x.model_id), buildRequest(member(x.model_id), { system: REVISE_SYS, user, cap: CAPS.consumer, keys: {} }), iso);
  }
  // realistic estimate: November mean tokens per revision call and per judge call, by model
  const novJ = readJsonl(path.join(NOV, "judges-B.jsonl"));
  const mean = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
  let est = 0;
  for (const id of SUBJECTS) {
    const rows = novConsumers.filter((r) => r.model_id === id && r.status === "ok");
    const t = rows.flatMap((r) => r.calls.treatment || []).filter((a) => a.usage), p = rows.flatMap((r) => r.calls.placebo || []).filter((a) => a.usage);
    const inT = mean(t.map((a) => a.usage.in)), inP = mean(p.map((a) => a.usage.in)), out = mean([...t, ...p].map((a) => a.usage.out));
    est += 24 * (3 * costUsd(id, inT, out, iso) + costUsd(id, inP, out, iso) + costUsd(id, inT, out, iso)); // T, Tlo, XQ, TC ≈ treatment-sized; P placebo-sized
    for (const j of judgesFor(member(id).lab)) {
      const js = novJ.filter((r) => r.model_id === id).flatMap((r) => r.judges.filter((x) => x.judge === j.model_id).flatMap((x) => x.attempts || [])).filter((a) => a.usage);
      est += 6 * 24 * costUsd(j.model_id, mean(js.map((a) => a.usage.in)), mean(js.map((a) => a.usage.out)), iso);
    }
  }
  const predOk = createHash("sha256").update(fs.readFileSync(PRED)).digest("hex") === PRED_SHA;
  console.log({
    instances: insts.length, revision_calls: insts.length * ARMS.length, judge_calls: insts.length * PAIRS.length * 3,
    prompt_chars_mean: Object.fromEntries(Object.entries(sizes).map(([a, s]) => [a, Math.round(mean(s))])),
    est_usd_from_november_tokens: +est.toFixed(2), worst_case_revisions_usd: +worst.toFixed(2), ceiling_usd: CEILING_USD,
    prediction_hash_ok: predOk, judges: Object.fromEntries(SUBJECTS.map((id) => [id, judgesFor(member(id).lab).map((j) => j.model_id)])),
    xq_example: `${insts[0].qid} gets peers of ${insts[0].xq_from}`,
  });
  const sample = insts.find((x) => x.model_id === "claude-opus-5-5");
  fs.mkdirSync(path.join(OUT, "sample-prompts"), { recursive: true });
  for (const arm of ARMS) fs.writeFileSync(path.join(OUT, "sample-prompts", `${sample.qid}-opus-${arm}.txt`), `SYSTEM:\n${REVISE_SYS}\n\nUSER:\n${armUser(arm, sample.question, sample.original, sample.peers, sample.otherPeers)}\n`);
}

const [mode] = process.argv.slice(2);
if (mode === "--dry") dry();
else if (mode === "--run") await run(process.argv[process.argv.indexOf("--operator-yes") + 1]);
else if (mode === "--analyse") analyse();
else if (mode === "--reconcile") await reconcile();
else console.error("usage: --dry | --run --operator-yes <YYYY-MM-DD> | --analyse | --reconcile");
