#!/usr/bin/env node
// Milestone advancement, the curator's READ-ONLY planning tool (2026-12-08, Omnai's handoff spec 07; library:
// scripts/lib/milestone-advance.mjs). It reads the PUBLIC record and a private curator context file, and prints
// (or writes to --out) a private residual report and a DRAFT round. It never writes to the store, never admits, binds,
// reviews, acts or dispatches, and never calls a model. The curator's existing commands (scripts/open-work-curator.mjs)
// remain the only way anything official changes.
//
//   node scripts/open-work-advance.mjs residuals --context <ctx.json> [--snapshot <dir>]
//   node scripts/open-work-advance.mjs plan      --context <ctx.json> [--snapshot <dir>] [--round-id <id>] [--in-flight <json>] [--out <dir>]
//   node scripts/open-work-advance.mjs assess    --context <ctx.json> --submissions <json> [--trusted <json>] [--assignments <json>] [--snapshot <dir>] [--out <dir>]
//   node scripts/open-work-advance.mjs snapshot  --out <dir>          saves the public packets (GET only) for an offline, repeatable run
//
// --snapshot <dir> reads <dir>/<OMN-WORK-…>.json (the bodies of GET /api/open-work?id=…). Without it, the public API is
// read (GET only, marked x-omnarai-self so it is not counted as a visit). Pending submissions' CONTENT must never be
// written to a public place: --out should be a private folder.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { residualGraph, planRound, renderRound, checkRoundAgreement, assessSubmission, validateContext, earliestReadyBaseline, compareRounds } from "./lib/milestone-advance.mjs";

const ORIGIN = process.env.OMNARAI_ORIGIN || "https://engine.omnarai.org";
const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const cmd = argv[0];
const readJSON = (p) => JSON.parse(readFileSync(p, "utf8"));
const sha = (s) => createHash("sha256").update(s).digest("hex");

async function packets(ctx) {
  const ids = Object.keys(ctx.problems || {});
  const snap = opt("--snapshot");
  if (snap) {
    const files = readdirSync(snap).filter((f) => /^OMN-WORK-.*\.json$/.test(f));
    return files.map((f) => readJSON(path.join(snap, f))).filter((p) => !ids.length || ids.includes(p.problem.id));
  }
  const list = await (await fetch(`${ORIGIN}/api/open-work`, { headers: { "x-omnarai-self": "1" } })).json();
  const want = ids.length ? ids : list.problems.map((p) => p.id);
  const out = [];
  for (const id of want) out.push(await (await fetch(`${ORIGIN}/api/open-work?id=${encodeURIComponent(id)}`, { headers: { "x-omnarai-self": "1" } })).json());
  return out;
}

function write(dir, name, body) {
  mkdirSync(dir, { recursive: true });
  const text = typeof body === "string" ? body : JSON.stringify(body, null, 2);
  writeFileSync(path.join(dir, name), text);
  return `${name} (sha256 ${sha(text).slice(0, 12)}…)`;
}

async function main() {
  if (cmd === "snapshot") {
    const out = opt("--out");
    if (!out) throw new Error("--out <dir> required");
    const list = await (await fetch(`${ORIGIN}/api/open-work`, { headers: { "x-omnarai-self": "1" } })).json();
    for (const p of list.problems) {
      const body = await (await fetch(`${ORIGIN}/api/open-work?id=${encodeURIComponent(p.id)}`, { headers: { "x-omnarai-self": "1" } })).text();
      console.log(write(out, `${p.id}.json`, body));
    }
    return;
  }
  const ctxPath = opt("--context");
  if (!ctxPath) throw new Error("--context <ctx.json> required");
  const ctx = readJSON(ctxPath);
  const errs = validateContext(ctx);
  if (errs.length) { console.error(`Context invalid:\n- ${errs.join("\n- ")}`); process.exit(2); }
  const pks = await packets(ctx);
  const graphs = pks.map((p) => residualGraph(p, ctx));
  const nowIso = opt("--now") || new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const out = opt("--out");

  if (cmd === "residuals") {
    for (const g of graphs) {
      console.log(`\n${g.title} (${g.work_id}, r${g.revision}, packet ${String(g.packet_sha256).slice(0, 12)}…): ${g.status}`);
      for (const m of g.milestones) {
        console.log(`  M${m.number} ${m.met ? "MET" : "open"} [${m.kinds.join("+")}] ${m.requirements.map((r) => (r.met ? "met" : `${r.have}/${r.need}: ${r.missing}`)).join("; ")}`);
        for (const r of m.routes || []) console.log(`    route ${r.id}: ${r.nodes.filter((id) => !g.nodes.find((n) => n.id === id).done).map((id) => id.split(":").slice(1).join(":")).join(" → ")}`);
      }
      for (const a of g.advisories) console.log(`  NOTE (${a.kind}): ${a.text ?? ""}`);
    }
    if (out) console.log(write(out, "residuals.json", graphs));
    return;
  }
  if (cmd === "plan") {
    const inFlight = opt("--in-flight") ? readJSON(opt("--in-flight")) : [];
    const plan = planRound({ graphs, ctx, nowIso, inFlight });
    const text = renderRound(plan, { roundId: opt("--round-id") || "draft" });
    const mismatch = checkRoundAgreement(plan, text);
    if (mismatch.length) { console.error(`Manifest and text disagree:\n- ${mismatch.join("\n- ")}`); process.exit(3); }
    console.log(text);
    if (out) {
      console.log(`\nWrote ${write(out, "plan.json", plan)}, ${write(out, "round-draft.txt", text)}`);
      if (opt("--manual")) {
        const cmp = compareRounds({ plan, manual: readJSON(opt("--manual")), baseline: earliestReadyBaseline({ graphs, ctx, nowIso }), graphs });
        console.log(`and ${write(out, "comparison.json", cmp)}`);
        console.log(JSON.stringify(cmp, null, 2));
      }
    }
    return;
  }
  if (cmd === "assess") {
    const subs = readJSON(opt("--submissions"));
    const trusted = opt("--trusted") ? readJSON(opt("--trusted")) : [];
    const assignments = opt("--assignments") ? readJSON(opt("--assignments")) : [];
    const seen = new Set();
    const rows = subs.map((s) => assessSubmission(s, { graph: graphs.find((g) => g.work_id === s.work_id), trusted, assignments, seen, all: subs, superseded: ctx.superseded_commits || {} }));
    for (const a of rows) console.log(`${a.footprint_id}  ${a.outcome.padEnd(26)} ${a.rows.map((r) => `${r.node.split(":").slice(1).join(":")}=${r.result}`).join(", ") || a.reasons.join(" | ")}`);
    if (out) console.log(write(out, "assessments.json", rows));
    return;
  }
  console.error("usage: residuals | plan | assess | snapshot (see the header)");
  process.exit(1);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
