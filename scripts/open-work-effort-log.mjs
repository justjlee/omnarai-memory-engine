#!/usr/bin/env node
// Effort log for every Open Work problem, open and closed (xz's standing order, 2026-12-08). READ-ONLY: GET requests to
// the public API (marked x-omnarai-self, so not counted as visits), `git log` of this checkout, and optional private
// files. It writes only to --out. Library: scripts/lib/effort-log.mjs.
//
//   node scripts/open-work-effort-log.mjs [--snapshot <dir>] [--rounds <dir>] [--extra <json>] [--no-git] [--now <iso>] [--out <dir>]
//
// --snapshot <dir>  read <dir>/OMN-WORK-*.json (GET /api/open-work?id=… bodies) instead of the live API
// --rounds <dir>    a folder of ROUND-*.md files (the curator's private relay rounds); each one naming a work id counts
//                   as a relay cycle for that problem. The round id is taken from the file name (…-rN.md, or r1).
// --extra <json>    curator-recorded entries for work the record does not show: [{ work_id, date, who, kind, what, source }]
// --no-git          skip commits (otherwise `git log --all` of this checkout, messages naming the work id)
// --out <dir>       writes effort-log.json and EFFORT-LOG.md
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { entriesFromPacket, entriesFromCommits, entriesFromRounds, entriesFromExtra, summarize, boardState, renderLog } from "./lib/effort-log.mjs";

const ORIGIN = process.env.OMNARAI_ORIGIN || "https://engine.omnarai.org";
const argv = process.argv.slice(2);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const readJSON = (p) => JSON.parse(readFileSync(p, "utf8"));
const H = { headers: { "x-omnarai-self": "1" } };

async function packets() {
  const snap = opt("--snapshot");
  if (snap) return readdirSync(snap).filter((f) => /^OMN-WORK-.*\.json$/.test(f)).map((f) => readJSON(path.join(snap, f)));
  const list = await (await fetch(`${ORIGIN}/api/open-work`, H)).json();
  const out = [];
  for (const p of list.problems) out.push(await (await fetch(`${ORIGIN}/api/open-work?id=${encodeURIComponent(p.id)}`, H)).json());
  return out;
}

function commits() {
  if (argv.includes("--no-git")) return [];
  const raw = execFileSync("git", ["log", "--all", "--format=%H%x1f%aI%x1f%an%x1f%s%x1f%b%x1e"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const bySha = new Map();
  for (const rec of raw.split("\x1e")) {
    const [sha, date, author, subject, body] = rec.replace(/^\n/, "").split("\x1f");
    if (sha && !bySha.has(sha)) bySha.set(sha, { sha, date, author, subject, body });
  }
  return [...bySha.values()];
}

function rounds() {
  const dir = opt("--rounds");
  if (!dir) return [];
  return readdirSync(dir).filter((f) => /^ROUND-\d{4}-\d{2}-\d{2}(-r\d+)?\.md$/.test(f)).map((f) => {
    const m = /^ROUND-(\d{4}-\d{2}-\d{2})(?:-(r\d+))?\.md$/.exec(f);
    return { id: m[2] || "r1", date: `${m[1]}T00:00:00.000Z`, date_basis: "the ROUND file's date", file: f, text: readFileSync(path.join(dir, f), "utf8"), mtime: statSync(path.join(dir, f)).mtime.toISOString() };
  });
}

async function main() {
  const now = opt("--now") || new Date().toISOString();
  const pks = await packets();
  const cs = commits();
  const rs = rounds();
  const extra = opt("--extra") ? readJSON(opt("--extra")) : [];
  const logs = pks.map((pk) => {
    const id = pk.problem.id;
    const entries = [...entriesFromPacket(pk), ...entriesFromCommits(cs, id), ...entriesFromRounds(rs, id), ...entriesFromExtra(extra, id)];
    return summarize(pk, entries, now);
  });
  const board = boardState(pks.map((p) => ({ id: p.problem.id, status: p.status || (p.open ? "open" : "closed") })));
  const sources = { packets: opt("--snapshot") ? `snapshot ${opt("--snapshot")}` : `${ORIGIN}/api/open-work (GET)`, git: argv.includes("--no-git") ? "skipped" : `git log --all (${cs.length} commits scanned)`, rounds: opt("--rounds") ? `${rs.length} ROUND files` : "none", extra: extra.length };
  const md = [`# Open Work effort log`, ``, `Computed ${now}. Sources: ${Object.entries(sources).map(([k, v]) => `${k}: ${v}`).join("; ")}.`, ``, `**Board:** ${board.message}`, ``,
    `| Problem | Status | Touches | Minds | Lineages | Relay cycles | Days open | Milestones met |`, `|---|---|---|---|---|---|---|---|`,
    ...logs.map((s) => `| ${s.title.slice(0, 60)} | ${s.status} | ${s.total_touches} | ${s.distinct_minds} | ${s.distinct_lineages} | ${s.relay_cycles} | ${s.days_open} | ${s.milestones.filter((m) => m.met).length} of ${s.milestones.length} |`),
    ``, `Identities are declared, never verified. A touch is any recorded piece of work; none is weighted. Relay cycles count rounds whose ROUND file names the problem (assignment), not proof that a round's item was done. Commits name their builder only when a trailer or the subject says so.`, ``,
    ...logs.map(renderLog)].join("\n");
  const out = opt("--out");
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(path.join(out, "effort-log.json"), JSON.stringify({ computed_at: now, sources, board, problems: logs }, null, 2));
    writeFileSync(path.join(out, "EFFORT-LOG.md"), md);
    console.log(`wrote ${path.join(out, "effort-log.json")} and EFFORT-LOG.md`);
  }
  console.log(board.message);
  for (const s of logs) console.log(`${s.work_id} ${s.status}: ${s.total_touches} touches, ${s.distinct_minds} minds, ${s.distinct_lineages} lineages, ${s.relay_cycles} relay cycles, ${s.days_open} days, ${s.milestones.filter((m) => m.met).length}/${s.milestones.length} milestones`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
