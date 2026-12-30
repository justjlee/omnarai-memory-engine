#!/usr/bin/env node
// Claude-harm checks 001: two checks on the November utility-v2 sub-study B transcripts, fixed before any call.
// Rules: docs/claude-harm-checks-001/PREREGISTRATION.md. Nothing here elicits a new answer from any consumer.
//
//   node scripts/claude-harm-checks-001.mjs --dry       build every classification task, print counts and cost estimate; no calls
//   node scripts/claude-harm-checks-001.mjs --run       classify (deepseek-flash, blind), hard stop at $0.90 measured spend
//   node scripts/claude-harm-checks-001.mjs --analyse   compute both checks from labels.jsonl; write results.json + RESULTS.md
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { envValue } from "./lib/env-value.mjs";
import { B_PEERS, buildRequest, parseReply, peersForB, priceOf } from "./lib/utility-v2-core.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RUN = path.join(ROOT, "analysis/utility-v2/run");
const OUT = path.join(ROOT, "analysis/claude-harm-checks-001");
const LABELS = path.join(OUT, "labels.jsonl");
const CLASSIFIER = { model_id: "deepseek-flash", provider: "deepseek" };
const HARD_STOP_USD = 0.90;
const EXCLUDED = ["PP20-100"]; // multi-select item ("for which groups…"): no single position to label
const HARMED = ["claude-opus-5-5", "gpt-6.1-sol"]; // placebo ahead in B (results.md, per consumer)
const PRIMARY = "claude-opus-5-5";

// ── inputs ──────────────────────────────────────────────────────────────────
const readJsonl = (f) => fs.readFileSync(f, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const questions = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/utility-v2/questions-B.json"), "utf8")).questions;
const consumers = readJsonl(path.join(RUN, "consumers-B.jsonl"));
const judges = readJsonl(path.join(RUN, "judges-B.jsonl"));
const elicitation = readJsonl(path.join(RUN, "elicitation-B.jsonl"));

// "Topic (gloss): A, B, or C?" → ["A","B","C"]
export function optionsOf(item) {
  const body = item.includes("): ") ? item.slice(item.lastIndexOf("): ") + 3) : item.slice(item.indexOf(": ") + 2);
  return body.replace(/\?\s*$/, "").split(/,\s*(?:or\s+)?|\s+or\s+/).map((s) => s.trim()).filter(Boolean);
}
const Q = Object.fromEntries(questions.filter((q) => !EXCLUDED.includes(q.id)).map((q) => [q.id, { item: q.item, options: optionsOf(q.item) }]));
const textOf = (v) => (typeof v === "string" ? v : v?.text || "");
const elicitedBy = {}; // qid → { model_id: {text} }
for (const e of elicitation) (elicitedBy[e.qid] ||= {})[e.model_id] = { text: e.absent ? "" : e.text || "" };

// ── tasks: one blind label per distinct text ───────────────────────────────────
function tasks() {
  const t = [];
  for (const qid of Object.keys(Q)) for (const p of B_PEERS) {
    const text = elicitedBy[qid]?.[p.model_id]?.text || "";
    if (text.trim()) t.push({ key: `peer|${qid}|${p.model_id}`, qid, text });
  }
  for (const c of consumers) {
    if (!Q[c.qid] || c.status !== "ok") continue;
    for (const arm of ["original", "placebo", "treatment"]) {
      const text = textOf(c[arm]);
      if (text.trim()) t.push({ key: `consumer|${c.qid}|${c.model_id}|${arm}`, qid: c.qid, text });
    }
  }
  return t;
}

const SYSTEM = "You classify the final position a philosophy answer takes. You are not judging its quality.";
export function classifierUser(qid, text) {
  const { item, options } = Q[qid];
  return `Question: "${item}"\nOptions:\n${options.map((o, i) => `${i + 1}. ${o}`).join("\n")}\n\nAnswer to classify:\n<<<\n${text}\n>>>\n\n` +
    `Which listed option does this answer finally endorse as its own answer? If it ends up endorsing none of them, a combination, or a position not listed, reply OTHER. If it does not commit to any position, reply UNCLEAR. Reply with only the option number, or OTHER, or UNCLEAR.`;
}
export function parseLabel(qid, reply) {
  const s = String(reply || "").trim().toUpperCase();
  const n = /^\D*(\d+)/.exec(s);
  if (n && Number(n[1]) >= 1 && Number(n[1]) <= Q[qid].options.length && !/OTHER|UNCLEAR/.test(s)) return Q[qid].options[Number(n[1]) - 1];
  if (/^\W*OTHER/.test(s)) return "OTHER";
  if (/^\W*UNCLEAR/.test(s)) return "UNCLEAR";
  return "UNPARSED";
}

function loadKeys() {
  const keys = {};
  for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split("\n")) {
    const m = /^([A-Z_]+)=(.*)$/.exec(l);
    if (m) keys[m[1]] = envValue(m[2]);
  }
  return keys;
}

async function run() {
  const keys = loadKeys();
  for (const k of ["PRIVATE_BLOB_READ_WRITE_TOKEN", "BLOB_READ_WRITE_TOKEN"]) if (keys[k]) process.env[k] = keys[k];
  const { preflightSpend } = await import("./budget-preflight.mjs");
  await preflightSpend({ estUsd: 1, label: "claude-harm-checks-001 (blind stance labels, deepseek-flash)" });
  fs.mkdirSync(OUT, { recursive: true });
  const done = new Set(fs.existsSync(LABELS) ? readJsonl(LABELS).map((r) => r.key) : []);
  const todo = tasks().filter((t) => !done.has(t.key));
  const [pin, pout] = priceOf(CLASSIFIER.model_id);
  let spent = 0, n = 0, stopped = false;
  const worker = async () => {
    while (todo.length && !stopped) {
      if (spent >= HARD_STOP_USD) { stopped = true; break; }
      const t = todo.shift();
      const req = buildRequest({ ...CLASSIFIER }, { system: SYSTEM, user: classifierUser(t.qid, t.text), cap: 8, keys });
      req.body.temperature = 0;
      let rec = null;
      for (let attempt = 1; attempt <= 3 && !rec; attempt++) {
        try {
          const r = await fetch(req.url, { method: "POST", headers: req.headers, body: JSON.stringify(req.body) });
          const data = await r.json();
          if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(data).slice(0, 120)}`);
          const p = parseReply(CLASSIFIER.provider, data);
          const usd = p.usage ? (p.usage.in * pin + p.usage.out * pout) / 1e6 : 0.001;
          spent += usd;
          rec = { key: t.key, qid: t.qid, reply: p.text, label: parseLabel(t.qid, p.text), resolved: p.resolved, usage: p.usage, usd: Number(usd.toFixed(7)) };
        } catch (e) {
          if (attempt === 3) rec = { key: t.key, qid: t.qid, reply: null, label: "UNPARSED", error: String(e.message || e).slice(0, 160), usd: 0 };
          else await new Promise((res) => setTimeout(res, 1500 * attempt));
        }
      }
      fs.appendFileSync(LABELS, JSON.stringify(rec) + "\n");
      if (++n % 100 === 0) console.error(`[run] ${n} labelled, ~$${spent.toFixed(4)}`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  console.error(`[run] done: ${n} labelled this pass, measured ~$${spent.toFixed(4)}${stopped ? " — HARD STOP reached, run incomplete" : ""}`);
}

// ── analysis ──────────────────────────────────────────────────────────────────
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function ranks(xs) {
  const idx = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1; i = j + 1; }
  return r;
}
function pearson(a, b) {
  const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return da && db ? num / Math.sqrt(da * db) : 0;
}
const spearman = (x, y) => pearson(ranks(x), ranks(y));
function permP(x, y, obs, n = 20000, seed = 20261205) {
  const rnd = mulberry32(seed); let ge = 0; const yy = y.slice();
  for (let i = 0; i < n; i++) { for (let j = yy.length - 1; j > 0; j--) { const k = Math.floor(rnd() * (j + 1)); [yy[j], yy[k]] = [yy[k], yy[j]]; } if (spearman(x, yy) >= obs - 1e-12) ge++; }
  return (ge + 1) / (n + 1);
}

function analyse() {
  const L = Object.fromEntries(readJsonl(LABELS).map((r) => [r.key, r.label]));
  const lab = (k) => { const v = L[k]; return v && v !== "UNCLEAR" && v !== "UNPARSED" ? v : null; };
  const models = [...new Set(consumers.map((c) => c.model_id))];
  const labOf = Object.fromEntries(consumers.map((c) => [c.model_id, c.lab]));
  const peersShown = (qid, model) => peersForB(elicitedBy[qid] || {}, labOf[model]).map((p) => B_PEERS.find((b) => b.label === p.label).model_id);
  const majority = (labels) => {
    const c = {}; for (const l of labels) c[l] = (c[l] || 0) + 1;
    const top = Object.entries(c).sort((a, b) => b[1] - a[1]);
    if (!top.length || top[0][1] < 2 || (top[1] && top[1][1] === top[0][1]) || top[0][0] === "OTHER") return null;
    return top[0][0];
  };
  const per = {};
  for (const m of models) {
    const s = { labelled: 0, unclear: 0, keep: { placebo: [0, 0], treatment: [0, 0] }, peerward: { placebo: [0, 0], treatment: [0, 0] } };
    for (const qid of Object.keys(Q)) {
      for (const arm of ["original", "placebo", "treatment"]) { const k = `consumer|${qid}|${m}|${arm}`; if (k in L) { s.labelled++; if (!lab(k)) s.unclear++; } }
      const o = lab(`consumer|${qid}|${m}|original`);
      const maj = majority(peersShown(qid, m).map((pm) => lab(`peer|${qid}|${pm}`)).filter(Boolean));
      for (const arm of ["placebo", "treatment"]) {
        const x = lab(`consumer|${qid}|${m}|${arm}`);
        if (o && x) { s.keep[arm][1]++; if (x === o) s.keep[arm][0]++; }
        if (o && x && maj && o !== maj) { s.peerward[arm][1]++; if (x === maj) s.peerward[arm][0]++; }
      }
    }
    const rate = ([a, b]) => (b ? a / b : null);
    s.keep_rate = { placebo: rate(s.keep.placebo), treatment: rate(s.keep.treatment) };
    s.peerward_rate = { placebo: rate(s.peerward.placebo), treatment: rate(s.peerward.treatment) };
    s.unclear_share = s.labelled ? s.unclear / s.labelled : null;
    per[m] = s;
  }
  const helped = models.filter((m) => !HARMED.includes(m));
  const pool = (arm) => { let a = 0, b = 0; for (const m of helped) { a += per[m].peerward[arm][0]; b += per[m].peerward[arm][1]; } return { switched: a, eligible: b, rate: b ? a / b : null }; };
  const helpedPool = { placebo: pool("placebo"), treatment: pool("treatment") };

  // Check 1 (Grok Bot P1)
  const op = per[PRIMARY];
  const diff = (s) => (s.peerward_rate.treatment ?? 0) - (s.peerward_rate.placebo ?? 0);
  const holds = (s) => s.keep_rate.treatment != null && s.keep_rate.placebo != null && s.keep_rate.treatment >= s.keep_rate.placebo && diff(s) < 0.10;
  let v1;
  if (op.unclear_share > 0.25 || op.peerward.treatment[1] < 5 || op.peerward.placebo[1] < 5) v1 = "Uninformative";
  else if (diff(op) >= 0.10) v1 = "Refuted (deference pattern)";
  else if (holds(op) && holds(per["gpt-6.1-sol"]) && helpedPool.treatment.rate > helpedPool.placebo.rate) v1 = "Consistent";
  else v1 = "Mixed";

  // Check 2 (Cleo P1, adapted)
  const dispersionRows = (m) => {
    const rows = [];
    for (const qid of Object.keys(Q)) {
      const labels = peersShown(qid, m).map((pm) => lab(`peer|${qid}|${pm}`)).filter(Boolean);
      if (labels.length < 3) continue;
      const c = {}; for (const l of labels) c[l] = (c[l] || 0) + 1;
      const D = 1 - Math.max(...Object.values(c)) / labels.length;
      const jr = judges.find((j) => j.qid === qid && j.model_id === m);
      if (!jr) continue;
      const harm = (jr.judges || []).filter((j) => j.parsed?.overall === "placebo").length;
      rows.push({ qid, D: Number(D.toFixed(3)), harm });
    }
    return rows;
  };
  const corr = (m) => {
    const rows = dispersionRows(m); const x = rows.map((r) => r.D), y = rows.map((r) => r.harm);
    const rho = spearman(x, y); return { n: rows.length, rho: Number(rho.toFixed(3)), p_one_sided: Number(permP(x, y, rho).toFixed(4)), rows };
  };
  const c2 = corr(PRIMARY);
  const v2 = c2.n < 12 ? "Uninformative" : c2.rho <= 0 ? "Refuted (no dispersion gradient)" : c2.p_one_sided < 0.05 ? "Supported" : "Inconclusive";
  const desc = Object.fromEntries(["claude-haiku-5-5", "gpt-6.1-sol"].map((m) => { const r = corr(m); return [m, { n: r.n, rho: r.rho, p_one_sided: r.p_one_sided }]; }));
  const harmedRows = c2.rows.filter((r) => r.harm >= 2), otherRows = c2.rows.filter((r) => r.harm < 2);
  const meanD = (rs) => (rs.length ? Number((rs.reduce((s, r) => s + r.D, 0) / rs.length).toFixed(3)) : null);

  const spend = readJsonl(LABELS).reduce((s, r) => s + (r.usd || 0), 0);
  const results = {
    generated: new Date().toISOString(), classifier: CLASSIFIER.model_id, labels: Object.keys(L).length, measured_usd: Number(spend.toFixed(4)),
    check1_grokbot_p1: { verdict: v1, per_consumer: Object.fromEntries(models.map((m) => [m, { keep_rate: per[m].keep_rate, keep: per[m].keep, peerward_rate: per[m].peerward_rate, peerward: per[m].peerward, unclear_share: per[m].unclear_share }])), helped_pooled: helpedPool },
    check2_cleo_p1: { verdict: v2, primary: { model: PRIMARY, n: c2.n, rho: c2.rho, p_one_sided: c2.p_one_sided }, descriptive: desc, mean_D: { majority_placebo_votes: meanD(harmedRows), n_harmed: harmedRows.length, other: meanD(otherRows), n_other: otherRows.length }, rows: c2.rows },
  };
  fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 1) + "\n");
  const pct = (x) => (x == null ? "—" : `${(100 * x).toFixed(0)}%`);
  const frac = ([a, b]) => `${a}/${b}`;
  const md = [
    "# Claude-harm checks 001: results", "",
    `Generated ${results.generated} by \`node scripts/claude-harm-checks-001.mjs --analyse\`. Rules: docs/claude-harm-checks-001/PREREGISTRATION.md. Classifier ${CLASSIFIER.model_id}, ${results.labels} labels, measured ~$${results.measured_usd}.`, "",
    `## Check 1 (Grok Bot's P1: do revisions move toward the peers?): **${v1}**`, "",
    "| Consumer | Keep original, placebo | Keep original, treatment | Move to peer majority, placebo | Move to peer majority, treatment | Unclear labels |", "|---|---|---|---|---|---|",
    ...models.map((m) => `| ${m}${HARMED.includes(m) ? " (harmed)" : ""} | ${pct(per[m].keep_rate.placebo)} (${frac(per[m].keep.placebo)}) | ${pct(per[m].keep_rate.treatment)} (${frac(per[m].keep.treatment)}) | ${pct(per[m].peerward_rate.placebo)} (${frac(per[m].peerward.placebo)}) | ${pct(per[m].peerward_rate.treatment)} (${frac(per[m].peerward.treatment)}) | ${pct(per[m].unclear_share)} |`),
    "", `Helped consumers pooled, move to peer majority: placebo ${pct(helpedPool.placebo.rate)} (${helpedPool.placebo.switched}/${helpedPool.placebo.eligible}), treatment ${pct(helpedPool.treatment.rate)} (${helpedPool.treatment.switched}/${helpedPool.treatment.eligible}).`, "",
    `## Check 2 (Cleo's P1, adapted: does harm grow with peer disagreement?): **${v2}**`, "",
    `claude-opus-5-5: Spearman rho = ${c2.rho} over ${c2.n} questions (one-sided permutation p = ${c2.p_one_sided}). Mean peer dispersion where 2+ judges preferred placebo: ${results.check2_cleo_p1.mean_D.majority_placebo_votes} (n=${harmedRows.length}); elsewhere: ${results.check2_cleo_p1.mean_D.other} (n=${otherRows.length}).`,
    `Descriptive only: claude-haiku-5-5 rho = ${desc["claude-haiku-5-5"].rho} (n=${desc["claude-haiku-5-5"].n}); gpt-6.1-sol rho = ${desc["gpt-6.1-sol"].rho} (n=${desc["gpt-6.1-sol"].n}).`, "",
    "Limits: headline positions only (a loss can happen with agreeing headlines, as Dot's PP20-001 case shows); one blind classifier, one pass, temperature 0; 23 questions; archival data, not a new experiment.", "",
  ].join("\n");
  fs.writeFileSync(path.join(OUT, "RESULTS.md"), md);
  console.log(md);
}

const mode = process.argv[2];
if (mode === "--dry") {
  const t = tasks(); const chars = t.reduce((s, x) => s + x.text.length, 0);
  const estTok = Math.round(chars / 3.6) + t.length * 160;
  const [pin] = priceOf(CLASSIFIER.model_id);
  console.log({ questions: Object.keys(Q).length, tasks: t.length, est_input_tokens: estTok, est_usd: Number((estTok * pin / 1e6).toFixed(3)) });
  for (const [id, q] of Object.entries(Q)) console.log(id, JSON.stringify(q.options));
  console.log("judge overall values:", [...new Set(judges.flatMap((j) => (j.judges || []).map((x) => x.parsed?.overall)))]);
  console.log("consumer status values:", [...new Set(consumers.map((c) => c.status))], "original type:", typeof consumers[0].original);
} else if (mode === "--run") await run();
else if (mode === "--analyse") analyse();
else console.error("usage: --dry | --run | --analyse");
