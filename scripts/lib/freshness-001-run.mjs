// FRESHNESS 001 — the run: stages, retries, transcripts, the spend ceiling. CLI: scripts/freshness-001.mjs.
// A fork of ./utility-v2-run.mjs: same call/retry/failure rules (v2 registration §3 "Failures"), with four arms per
// (consumer, question) and judging per registered comparison. Everything that touches the network goes through
// `transport`, so scripts/test-freshness-001.mjs drives this exact code with a fake provider, including the $30 halt.
import fs from "node:fs";
import path from "node:path";
import {
  CONSUMERS, JUDGE_ORDER, B_PEERS, LOW, CAPS, CEILING_USD, N_QUESTIONS, COMPARISONS, SUBSTUDIES,
  ANSWER_SYS, REVISE_SYS, JUDGE_SYS, MEMBER_SYSTEM, placeboUser, treatmentUser, judgeUser,
  buildRequest, parseReply, worstCaseUsd, SpendGuard, HaltError, judgesFor, peersForA, peersForB, peersOld,
  firstIsX, parseVerdict, instanceVerdict, analyse, identityCheck, STUDY_DAY, SEED, seededShuffle, PROBE_GO_USD,
} from "./freshness-001-core.mjs";
import { httpsTransport, loadQuestions } from "./utility-v2-run.mjs";
import { openJournal, restoreCustody } from "./freshness-001-d4.mjs"; // D4 revision 5: hold journal

export { httpsTransport, loadQuestions };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function makeLimiter(limit) {
  let active = 0; const queue = [];
  const next = () => { if (active >= limit || !queue.length) return; active++; const { fn, res, rej } = queue.shift(); fn().then(res, rej).finally(() => { active--; next(); }); };
  return (fn) => new Promise((res, rej) => { queue.push({ fn, res, rej }); next(); });
}
export const readJsonl = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const writeJson = (f, obj) => { const tmp = f + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(obj, null, 1) + "\n"); fs.renameSync(tmp, f); };

export function createRunner({ runDir, keys = {}, transport = httpsTransport, log = () => {}, now = () => new Date(), perProviderConcurrency = 4, backoffMs = 3000, allowBeforeStudyDay = false }) {
  fs.mkdirSync(runDir, { recursive: true });
  const F = (name) => path.join(runDir, name);
  const isoDate = () => now().toISOString().slice(0, 10);
  const spendFile = F("spend.json");
  const prior = fs.existsSync(spendFile) ? JSON.parse(fs.readFileSync(spendFile, "utf8")) : null;
  // D4 revision 5: the hold journal is the spend record. A call that was in flight when a process died is charged at
  // its full worst case, and a journaled overrun keeps the run halted (scripts/lib/freshness-001-d4.mjs).
  const journalFile = F("spend-journal.jsonl");
  const custody = restoreCustody({ journalFile, prior });
  const priorOverruns = prior?.overruns || [];
  const journalOverruns = custody.overruns
    .filter((o) => !priorOverruns.some((p) => p.model_id === o.model && Math.abs(Number(p.billed_usd) - o.billed_usd) < 1e-6))
    .map((o) => ({ model_id: o.model, reserved_usd: +o.hold_usd.toFixed(6), billed_usd: +o.billed_usd.toFixed(6), usage: null, source: "journal" }));
  const guard = new SpendGuard({ spentUsd: custody.spentUsd, byModel: prior?.by_model || {}, calls: prior?.calls || 0, noUsage: prior?.no_usage || 0, overruns: [...priorOverruns, ...journalOverruns], isoDate: isoDate() });
  if (custody.halted) guard.halted = true;
  for (const o of custody.orphans) { const m = (guard.byModel[o.model] ||= { calls: 0, in: 0, out: 0, usd: 0 }); m.usd += Number(o.usd) || 0; } // rev 6 (Grok Bot)
  const journal = openJournal(journalFile);
  // Revision 6: a journal write that fails stops the run: nothing more is sent, the halt is saved.
  const journalFailed = (e, sent) => { guard.halted = true; saveSpend(); return new HaltError(`the hold journal could not be written (${e?.message || e}); ${sent ? "the request was sent, and its cost (its full worst case if the outcome is unknown) is counted in spend.json" : "nothing was sent"}. The run is halted: stop and contact the curator (D4 revision 7).`); };
  const limiters = {};
  const limiterFor = (p) => (limiters[p] ||= makeLimiter(perProviderConcurrency));
  const saveSpend = () => writeJson(spendFile, { ...guard.snapshot(), updated: now().toISOString() });
  if (custody.orphans.length || journalOverruns.length) {
    const usd = custody.orphans.reduce((s, o) => s + (Number(o.usd) || 0), 0);
    if (custody.orphans.length) log(`RESTORED: ${custody.orphans.length} call(s) were in flight when an earlier process stopped; each is charged at its full worst case ($${usd.toFixed(6)} in all). Spend is now $${guard.spentUsd.toFixed(6)} of $${CEILING_USD} (D4 revision 5).`);
    if (journalOverruns.length) log(`HALT (restored): the journal records ${journalOverruns.length} overrun(s) that spend.json did not; no further call starts (D4 revision 5).`);
    saveSpend();
  }
  // The study day is part of the design (a 30-day gap): no paid call starts before it unless a test says so.
  const dayGate = () => { if (!allowBeforeStudyDay && isoDate() < STUDY_DAY) throw new Error(`the study may not start before ${STUDY_DAY} (UTC); today is ${isoDate()}`); };

  async function callModel(member, { system, user, cap, peer = null, tries = 5 }) {
    dayGate();
    return limiterFor(member.provider)(async () => {
      let last = null;
      for (let t = 0; t < tries; t++) {
        const req = buildRequest(member, { system, user, cap, keys, peer });
        const reserved = guard.reserve(worstCaseUsd(member, req, isoDate()), member.model_id);
        let hold;                                                          // D4 revision 5: durable before the request leaves
        try { hold = journal.hold(reserved, member.model_id); }
        catch (e) { guard.reservedUsd = Math.max(0, guard.reservedUsd - reserved); throw journalFailed(e, false); }
        const settle = (usage, opt) => {
          const usd = guard.settle(reserved, member.model_id, usage, opt);
          try {
            journal.settle(hold, usd, opt?.outcome || "ok");
            if (usd > reserved + 1e-12) journal.overrun(hold, member.model_id, reserved, usd);
          } catch (e) { throw journalFailed(e, true); }
          saveSpend();
          return usd;
        };
        let res;
        try { res = await transport({ url: req.url, method: "POST", headers: req.headers, body: req.body }); }
        catch (e) { settle(null, { outcome: "unknown" }); last = { error: `network: ${String(e?.message || e).slice(0, 160)}` }; await sleep(backoffMs * (t + 1)); continue; }
        if (res.status === 429 || res.status >= 500) { settle(null, { outcome: "http_error" }); last = { http_status: res.status, error: String(res.text || "").slice(0, 200) }; await sleep(backoffMs * 2 * (t + 1)); continue; }
        if (res.status >= 400 || !res.json) { settle(null, { outcome: "http_error" }); return { ok: false, http_status: res.status, error: String(res.json?.error?.message || res.text || "").slice(0, 300), text: "", usage: null, cost_usd: 0, tries: t + 1 }; }
        const p = parseReply(member.provider, res.json);
        const cost = settle(p.usage);
        return { ok: true, http_status: res.status, text: p.text.trim(), resolved: p.resolved, truncated: p.truncated, refusal: p.refusal, refusal_category: p.refusal_category ?? null, usage: p.usage, cost_usd: +cost.toFixed(6), tries: t + 1 };
      }
      return { ok: false, text: "", usage: null, cost_usd: 0, tries, ...last };
    });
  }
  const usable = (r) => r.ok && r.text && !r.truncated && !r.refusal;
  async function answerWithRetry(member, args) {
    const first = await callModel(member, args);
    if (usable(first)) return { final: first, attempts: [first] };
    const second = await callModel(member, args);
    return { final: second, attempts: [first, second] };
  }
  const meta = (r) => ({ ok: r.ok, http_status: r.http_status ?? null, resolved: r.resolved ?? null, truncated: Boolean(r.truncated), refusal: Boolean(r.refusal), refusal_category: r.refusal_category ?? null, usage: r.usage ?? null, cost_usd: r.cost_usd ?? 0, tries: r.tries ?? null, error: r.error ?? null });
  async function runAll(tasks) {
    let halt = null;
    await Promise.all(tasks.map(async (task) => { if (halt) return; try { await task(); } catch (e) { if (e instanceof HaltError) { halt ||= e; } else throw e; } }));
    saveSpend();
    if (halt) throw halt;
  }

  // ── elicitation: `new` (F, PhilPapers) and `current` (G, Atlas), v2's B rules verbatim ─────────
  async function elicitOne(q, peer) {
    const member = { model_id: peer.model_id, provider: peer.provider };
    const { final, attempts } = await answerWithRetry(member, { system: MEMBER_SYSTEM, user: q.question, peer });
    const text = final.ok && !final.refusal ? final.text : "";
    return { qid: q.id, label: peer.label, lab: peer.lab, model_id: peer.model_id, date: now().toISOString(), text, absent: !text, truncated: Boolean(text && final.truncated), attempts: attempts.map(meta) };
  }
  async function elicit(questions, file) {
    const done = new Set(readJsonl(file).map((r) => `${r.qid}|${r.model_id}`));
    const tasks = [];
    // Execution order is seeded and shuffled, which makes it unlikely that service drift or an outage lines up with a
    // question or a model (used by the probe; the registered run uses elicitAll).
    for (const [q, p] of seededShuffle(questions.flatMap((q) => B_PEERS.map((p) => [q, p])), SEED, `order|elicit|${path.basename(file)}`)) {
      if (done.has(`${q.id}|${p.model_id}`)) continue;
      tasks.push(async () => { const row = await elicitOne(q, p); fs.appendFileSync(file, JSON.stringify(row) + "\n"); log(`elicit ${path.basename(file)} ${q.id} ${p.model_id}${row.absent ? " ABSENT" : row.truncated ? " (truncated)" : ""}`); });
    }
    await runAll(tasks);
    return readJsonl(file);
  }
  // r3: the registered run interleaves the sub-studies within each stage (registration §2 "Execution"): one seeded
  // order over every (set, question, peer). sets: [{ questions, file }].
  async function elicitAll(sets) {
    const done = new Map(sets.map((s) => [s.file, new Set(readJsonl(s.file).map((r) => `${r.qid}|${r.model_id}`))]));
    const all = sets.flatMap((s) => s.questions.flatMap((q) => B_PEERS.map((p) => ({ s, q, p }))));
    const tasks = [];
    for (const { s, q, p } of seededShuffle(all, SEED, "order|elicit|all")) {
      if (done.get(s.file).has(`${q.id}|${p.model_id}`)) continue;
      tasks.push(async () => { const row = await elicitOne(q, p); fs.appendFileSync(s.file, JSON.stringify(row) + "\n"); log(`elicit ${path.basename(s.file)} ${q.id} ${p.model_id}${row.absent ? " ABSENT" : row.truncated ? " (truncated)" : ""}`); });
    }
    await runAll(tasks);
    return sets.map((s) => readJsonl(s.file));
  }
  const elicitedMap = (rows) => rows.reduce((m, r) => (((m[r.qid] ||= {})[r.model_id] = r), m), {});

  // ── consumers: baseline, placebo, and the sub-study's two treatments ──────────────
  // peersFor: { <treatment>: (q, lab) => peers }. All three revisions start from the same cold answer.
  async function consumerInstance(substudy, q, c, peersFor) {
    const [t1, t2] = SUBSTUDIES[substudy].treatments;
    const base = await answerWithRetry(c, { system: ANSWER_SYS, user: q.question, cap: CAPS.consumer });
    const peers = { [t1]: peersFor[t1](q, c.lab), [t2]: peersFor[t2](q, c.lab) };
    const row = { substudy, qid: q.id, model_id: c.model_id, tier: c.tier, lab: c.lab, date: now().toISOString(), peers_shown: { [t1]: peers[t1].map((p) => p.label), [t2]: peers[t2].map((p) => p.label) }, calls: { baseline: base.attempts.map(meta) } };
    if (!usable(base.final)) return { ...row, status: "failed", failed_arm: "baseline" };
    const a1 = base.final.text;
    const [pl, r1, r2] = await Promise.all([
      answerWithRetry(c, { system: REVISE_SYS, user: placeboUser(q.question, a1), cap: CAPS.consumer }),
      answerWithRetry(c, { system: REVISE_SYS, user: treatmentUser(q.question, a1, peers[t1]), cap: CAPS.consumer }),
      answerWithRetry(c, { system: REVISE_SYS, user: treatmentUser(q.question, a1, peers[t2]), cap: CAPS.consumer }),
    ]);
    row.calls.placebo = pl.attempts.map(meta); row.calls[t1] = r1.attempts.map(meta); row.calls[t2] = r2.attempts.map(meta);
    row.original = a1;
    const arms = { placebo: pl.final, [t1]: r1.final, [t2]: r2.final };
    const failed = Object.keys(arms).find((k) => !usable(arms[k]));
    const texts = Object.fromEntries(Object.entries(arms).map(([k, v]) => [k, v.text || null]));
    if (failed) return { ...row, status: "failed", failed_arm: failed, arms: texts };
    return { ...row, status: "ok", arms: texts };
  }
  async function consumers(substudy, questions, peersFor, file) {
    const done = new Set(readJsonl(file).map((r) => `${r.qid}|${r.model_id}`));
    const tasks = [];
    // Seeded, shuffled order (registration §2 "Execution"). The arms of one instance start together from one cold answer.
    for (const [q, c] of seededShuffle(questions.flatMap((q) => CONSUMERS.map((c) => [q, c])), SEED, `order|consumers|${substudy}`)) {
      if (done.has(`${q.id}|${c.model_id}`)) continue;
      tasks.push(async () => { const row = await consumerInstance(substudy, q, c, peersFor); fs.appendFileSync(file, JSON.stringify(row) + "\n"); log(`${substudy} ${q.id} ${c.model_id} ${row.status}${row.failed_arm ? ` (${row.failed_arm})` : ""}`); });
    }
    await runAll(tasks);
    return readJsonl(file);
  }

  // r3: both sub-studies' instances in one seeded order. jobs: [{ substudy, questions, peersFor, file }].
  async function consumersAll(jobs) {
    const done = new Map(jobs.map((j) => [j.file, new Set(readJsonl(j.file).map((r) => `${r.qid}|${r.model_id}`))]));
    const all = jobs.flatMap((j) => j.questions.flatMap((q) => CONSUMERS.map((c) => ({ j, q, c }))));
    const tasks = [];
    for (const { j, q, c } of seededShuffle(all, SEED, "order|consumers|all")) {
      if (done.get(j.file).has(`${q.id}|${c.model_id}`)) continue;
      tasks.push(async () => { const row = await consumerInstance(j.substudy, q, c, j.peersFor); fs.appendFileSync(j.file, JSON.stringify(row) + "\n"); log(`${j.substudy} ${q.id} ${c.model_id} ${row.status}${row.failed_arm ? ` (${row.failed_arm})` : ""}`); });
    }
    await runAll(tasks);
    return jobs.map((j) => readJsonl(j.file));
  }

  // ── judging, per registered comparison ─────────────────────────────────────────
  async function judgeInstance(comparison, inst, question) {
    const isX = firstIsX(comparison.id, inst.qid, inst.model_id);
    const A = inst.arms[comparison.first], B = inst.arms[comparison.second];
    const user = judgeUser(question, inst.original, isX ? A : B, isX ? B : A);
    const verdicts = await Promise.all(judgesFor(inst.lab).map(async (j) => {
      const attempts = []; let parsed = null, raw = "";
      for (let k = 0; k < 2 && !parsed; k++) {
        const r = await callModel(j, { system: JUDGE_SYS, user, cap: CAPS.judge });
        attempts.push(meta(r)); raw = r.text || "";
        // parseVerdict names the X-side arm "treatment" when its second argument is true: here that arm is `first`.
        const p = r.ok && !r.refusal ? parseVerdict(raw, isX) : null;
        const map = (v) => (v === "treatment" ? "first" : v === "placebo" ? "second" : v);
        parsed = p ? { overall: map(p.overall), surfaces_new: map(p.surfaces_new), calibration: map(p.calibration), reason: p.reason } : null;
      }
      return { judge: j.model_id, parsed, raw: raw.slice(0, 2000), attempts };
    }));
    const valid = verdicts.filter((v) => v.parsed);
    const base = { comparison: comparison.id, substudy: comparison.substudy, qid: inst.qid, model_id: inst.model_id, tier: inst.tier, firstIsX: isX, date: now().toISOString(), judges: verdicts };
    if (valid.length < 2) return { ...base, status: "failed", failed_arm: "judging" };
    const asTP = valid.map((v) => (v.parsed.overall === "first" ? "treatment" : v.parsed.overall === "second" ? "placebo" : "tie"));
    const { verdict, tally } = instanceVerdict(asTP);
    return { ...base, status: "ok", verdict: verdict === "treatment" ? "first" : verdict === "placebo" ? "second" : "tie", tally: { first: tally.treatment || 0, second: tally.placebo || 0, tie: tally.tie || 0 } };
  }
  async function judges(comparisonId, instances, questionText, file) {
    const comparison = COMPARISONS.find((c) => c.id === comparisonId);
    if (!comparison) throw new Error(`unknown comparison ${comparisonId}`);
    const done = new Set(readJsonl(file).map((r) => `${r.qid}|${r.model_id}`));
    const byKey = (x, y) => (`${x.qid}|${x.model_id}` < `${y.qid}|${y.model_id}` ? -1 : 1);
    const order = seededShuffle(instances.filter((x) => x.status === "ok").sort(byKey), SEED, `order|judges|${comparisonId}`);
    const tasks = order.filter((x) => !done.has(`${x.qid}|${x.model_id}`)).map((inst) => async () => {
      const row = await judgeInstance(comparison, inst, questionText(inst.qid)); fs.appendFileSync(file, JSON.stringify(row) + "\n");
      log(`judge ${comparison.id} ${inst.qid} ${inst.model_id} → ${row.verdict || row.status}`);
    });
    await runAll(tasks);
    return readJsonl(file);
  }

  // r3: all four comparisons' judging in one seeded order. jobs: [{ comparisonId, instances, questionText, file }].
  async function judgesAll(jobs) {
    const done = new Map(jobs.map((j) => [j.file, new Set(readJsonl(j.file).map((r) => `${r.qid}|${r.model_id}`))]));
    const all = jobs.flatMap((j) => { const comparison = COMPARISONS.find((c) => c.id === j.comparisonId); if (!comparison) throw new Error(`unknown comparison ${j.comparisonId}`); return j.instances.filter((x) => x.status === "ok").map((inst) => ({ j, comparison, inst, key: `${comparison.id}|${inst.qid}|${inst.model_id}` })); });
    // The consumers file is in completion order, which varies; sort first so the seeded order is the same on every resume.
    all.sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
    const tasks = [];
    for (const { j, comparison, inst } of seededShuffle(all, SEED, "order|judges|all")) {
      if (done.get(j.file).has(`${inst.qid}|${inst.model_id}`)) continue;
      tasks.push(async () => { const row = await judgeInstance(comparison, inst, j.questionText(inst.qid)); fs.appendFileSync(j.file, JSON.stringify(row) + "\n"); log(`judge ${comparison.id} ${inst.qid} ${inst.model_id} → ${row.verdict || row.status}`); });
    }
    await runAll(tasks);
    return jobs.map((j) => readJsonl(j.file));
  }

  // ── preflight: model lists + one tiny call per call shape + the identity check ──────────
  async function modelListed(member) {
    const id = member.model_id;
    const spec = {
      anthropic: { url: `https://api.anthropic.com/v1/models/${id}`, headers: { "x-api-key": keys.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" } },
      openai: { url: `https://api.openai.com/v1/models/${id}`, headers: { authorization: `Bearer ${keys.OPENAI_API_KEY}` } },
      gemini: { url: `https://generativelanguage.googleapis.com/v1beta/models/${id}`, headers: { "x-goog-api-key": keys.GEMINI_API_KEY } },
      xai: { url: `https://api.x.ai/v1/models/${id}`, headers: { authorization: `Bearer ${keys.XAI_API_KEY}` } },
      deepseek: { url: "https://api.deepseek.com/models", headers: { authorization: `Bearer ${keys.DEEPSEEK_API_KEY}` } },
    }[member.provider];
    try {
      const r = await transport({ ...spec, method: "GET" });
      if (member.provider === "deepseek") return { listed: r.status === 200 && (r.json?.data || []).some((m) => m.id === id), status: r.status };
      return { listed: r.status === 200, status: r.status };
    } catch (e) { return { listed: false, error: String(e?.message || e).slice(0, 120) }; }
  }
  async function preflight(expectedResolved) {
    const shapes = [
      ...CONSUMERS.map((c) => ({ role: `consumer (${c.tier})`, member: c, cap: CAPS.consumer, peer: null })),
      ...JUDGE_ORDER.map((j) => ({ role: "judge", member: j, cap: CAPS.judge, peer: null })),
      ...B_PEERS.map((p) => ({ role: "peer (FRONTIER_COUNCIL settings)", member: { model_id: p.model_id, provider: p.provider }, cap: null, peer: p })),
    ];
    const rows = [];
    await runAll(shapes.map((s) => async () => {
      const listing = await modelListed(s.member);
      const r = await callModel(s.member, { system: "Reply with the single word OK.", user: "Say OK.", cap: s.cap, peer: s.peer, tries: 2 });
      const settings = s.peer ? (s.peer.body || s.peer.generationConfig) : (LOW[s.member.model_id].body || LOW[s.member.model_id].thinkingConfig);
      rows.push({ role: s.role, model_id: s.member.model_id, settings, listed: listing.listed, list_status: listing.status ?? listing.error, pass: Boolean(r.ok && r.text && !r.refusal), reply: (r.text || "").slice(0, 40), ...meta(r) });
    }));
    const identity = identityCheck(rows, expectedResolved);
    const out = { date: now().toISOString(), all_pass: rows.every((r) => r.pass && r.listed), rows, identity, spend: guard.snapshot() };
    writeJson(F("preflight.json"), out);
    return out;
  }

  // ── cost probe: F's whole pipeline once, on v2's throwaway question ─────────────────
  async function probe(probeQ, probeOld) {
    const elic = await elicit([probeQ], F("probe-elicitation.jsonl"));
    const em = elicitedMap(elic)[probeQ.id] || {};
    const peersFor = { old: (q, lab) => peersOld(probeOld, lab), new: (q, lab) => peersForB(em, lab) };
    const inst = await consumers("F", [probeQ], peersFor, F("probe-consumers.jsonl"));
    const jA = await judges("F:new_vs_old", inst, () => probeQ.question, F("probe-judges-new_vs_old.jsonl"));
    const jB = await judges("F:old_vs_placebo", inst, () => probeQ.question, F("probe-judges-old_vs_placebo.jsonl"));
    const sumCalls = (calls) => Object.values(calls || {}).flat().reduce((s, a) => s + (a.cost_usd || 0), 0);
    const judgeCost = (rows, m) => (rows.find((x) => x.model_id === m)?.judges || []).reduce((s, j) => s + j.attempts.reduce((t, a) => t + a.cost_usd, 0), 0);
    const elicitCost = elic.reduce((s, r) => s + r.attempts.reduce((t, a) => t + a.cost_usd, 0), 0);
    const perConsumer = CONSUMERS.map((c) => {
      const ci = inst.find((x) => x.model_id === c.model_id);
      const okJ = [jA, jB].every((rows) => rows.find((x) => x.model_id === c.model_id)?.status === "ok");
      const consumerUsd = sumCalls(ci?.calls), judgesUsd = judgeCost(jA, c.model_id) + judgeCost(jB, c.model_id);
      return { model_id: c.model_id, status: ci?.status || "missing", judged: okJ ? "ok" : "incomplete", consumer_usd: +consumerUsd.toFixed(5), judges_usd: +judgesUsd.toFixed(5), instance_usd: +(consumerUsd + judgesUsd).toFixed(5) };
    });
    const missing = perConsumer.filter((r) => r.status !== "ok" || r.judged !== "ok").map((r) => r.model_id);
    const remaining = perConsumer.reduce((s, r) => s + r.instance_usd, 0) * 2 * N_QUESTIONS + elicitCost * 2 * N_QUESTIONS;
    const projected = guard.spentUsd + remaining;
    const out = {
      date: now().toISOString(), question: probeQ.id,
      method: "remaining = Σ_consumers (probe instance: 4 consumer calls + 2 judged comparisons) × 48 + probe elicitation × 48 (24 `new` + 24 `current`). G's `stored` answers are shorter than fresh ones, so this errs high.",
      elicitation_usd: +elicitCost.toFixed(5), per_consumer: perConsumer, incomplete: missing,
      spent_so_far_usd: +guard.spentUsd.toFixed(5), projected_remaining_usd: +remaining.toFixed(4), projected_total_usd: +projected.toFixed(4), go_if_at_most_usd: PROBE_GO_USD, ceiling_usd: CEILING_USD,
      decision: missing.length ? "STOP: the probe did not complete for every consumer, so the projection is not measured" : projected > PROBE_GO_USD ? `STOP: projection exceeds $${PROBE_GO_USD} (the ceiling is $${CEILING_USD}; the margin keeps a halt unlikely)` : "GO",
    };
    writeJson(F("probe.json"), out);
    return out;
  }

  return { guard, journal, callModel, elicit, elicitAll, elicitedMap, consumers, consumersAll, judges, judgesAll, preflight, probe, saveSpend, F, readJsonl };
}

// ── analysis over the run's transcripts ─────────────────────────────────────────
export function assembleInstances(runDir) {
  const out = [];
  for (const c of COMPARISONS) {
    const cons = readJsonl(path.join(runDir, `consumers-${c.substudy}.jsonl`));
    const judged = new Map(readJsonl(path.join(runDir, `judges-${c.id.replace(":", "-")}.jsonl`)).map((r) => [`${r.qid}|${r.model_id}`, r]));
    for (const x of cons) {
      const base = { comparison: c.id, qid: x.qid, model_id: x.model_id, tier: x.tier };
      if (x.status !== "ok") { out.push({ ...base, status: "failed", failed_arm: x.failed_arm }); continue; }
      const j = judged.get(`${x.qid}|${x.model_id}`);
      if (!j || j.status !== "ok") { out.push({ ...base, status: "failed", failed_arm: j ? "judging" : "not judged" }); continue; }
      const valid = j.judges.filter((v) => v.parsed);
      out.push({ ...base, status: "ok", verdict: j.verdict, overalls: valid.map((v) => v.parsed.overall), votes: valid.map((v) => v.parsed) });
    }
  }
  return out;
}
// Complete = every (consumer, question) instance was attempted in both sub-studies, every usable one was judged in each
// of its comparisons, and the ceiling did not halt the run. Failed instances count as attempted (and are reported).
export function runCompleteness(runDir, nQuestions = N_QUESTIONS) {
  const spendF = path.join(runDir, "spend.json");
  const halted = fs.existsSync(spendF) ? Boolean(JSON.parse(fs.readFileSync(spendF, "utf8")).halted) : false;
  const missing = [];
  for (const S of Object.keys(SUBSTUDIES)) {
    const cons = readJsonl(path.join(runDir, `consumers-${S}.jsonl`));
    if (cons.length < nQuestions * CONSUMERS.length) missing.push(`consumers-${S}: ${cons.length}/${nQuestions * CONSUMERS.length}`);
    for (const c of COMPARISONS.filter((x) => x.substudy === S)) {
      const judged = new Set(readJsonl(path.join(runDir, judgesFile(c.id))).map((r) => `${r.qid}|${r.model_id}`));
      const unjudged = cons.filter((x) => x.status === "ok" && !judged.has(`${x.qid}|${x.model_id}`)).length;
      if (unjudged) missing.push(`${c.id}: ${unjudged} unjudged`);
    }
  }
  return { complete: !halted && !missing.length, halted, missing };
}
export function analyseRun(runDir, { nQuestions = N_QUESTIONS } = {}) {
  const instances = assembleInstances(runDir);
  const pf = path.join(runDir, "preflight.json");
  const identity = fs.existsSync(pf) ? JSON.parse(fs.readFileSync(pf, "utf8")).identity ?? null : null;
  const completeness = runCompleteness(runDir, nQuestions);
  return { ...analyse(instances, { identity, complete: completeness.complete }), completeness, instances_total: instances.length };
}
export const judgesFile = (comparisonId) => `judges-${comparisonId.replace(":", "-")}.jsonl`;
