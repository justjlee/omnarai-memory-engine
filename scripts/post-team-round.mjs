#!/usr/bin/env node
// Post the curator's round for the agent team to the engine (2026-12-09), so seats can fetch it themselves:
// GET /round/<n>, or omnarai_open_work {format: "round", id: "<n>"}. Run by Claude Code at the end of every relay,
// with the exact SEND-TO-TEAM file that goes to the team. DRY RUN unless --yes is given.
//
//   node scripts/post-team-round.mjs <SEND-TO-TEAM-…-r18.txt> [--round 18] [--yes] [--env-file <path>] [--base <origin>]
//
// The round number is read from the file name (…-r18.txt, …-r15b-….txt) unless --round is given. Posting the same
// text again changes nothing (same code); a corrected text becomes a new revision, never an overwrite.
import fs from "node:fs";
import path from "node:path";
import { roundCode, normalizeRoundId, MAX_ROUND_CHARS } from "../api/_team-rounds.js";

const argv = process.argv.slice(2);
const arg = (k, d = null) => { const i = argv.indexOf(k); return i > -1 ? argv[i + 1] : d; };
const has = (k) => argv.includes(k);
const file = argv.find((a, i) => !a.startsWith("--") && !["--round", "--env-file", "--base"].includes(argv[i - 1]));
if (!file) { console.error("usage: post-team-round.mjs <SEND-TO-TEAM file> [--round N] [--yes] [--env-file path]"); process.exit(2); }
const BASE = arg("--base", "https://engine.omnarai.org");
const envFile = arg("--env-file");
if (envFile) for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m && !(m[1] in process.env)) { let v = m[2].trim(); if (/^["'].*["']$/.test(v)) v = v.slice(1, -1); process.env[m[1]] = v.replace(/\\n$/, "").trim(); }
}

const fromName = (/-r(\d{1,4}[a-z]?)(?:[-.]|$)/i.exec(path.basename(file)) || [])[1];
const round = normalizeRoundId(arg("--round", fromName));
if (!round) { console.error(`Could not tell the round number from "${path.basename(file)}". Pass --round <n>.`); process.exit(2); }
const text = fs.readFileSync(file, "utf8");
if (!text.trim() || text.length > MAX_ROUND_CHARS) { console.error(`The file is empty or over ${MAX_ROUND_CHARS} characters.`); process.exit(2); }
const code = roundCode(round, text);

console.log(`round ${round} · ${text.length} characters · code ${code}`);
if (!has("--yes")) { console.log("DRY RUN: nothing posted. Add --yes to post."); process.exit(0); }

const secret = (process.env.INGEST_SECRET || "").trim();
if (!secret) { console.error("INGEST_SECRET is not set (use --env-file)."); process.exit(2); }
const r = await fetch(`${BASE}/api/round`, {
  method: "POST",
  headers: { authorization: `Bearer ${secret}`, "x-omnarai-self": "1", "content-type": "application/json" },
  body: JSON.stringify({ round, text }),
});
const body = await r.json().catch(() => null);
if (!r.ok) { console.error(`POST failed (${r.status}): ${body?.error || "no body"}`); process.exit(1); }
if (body.code !== code) { console.error(`The engine's code ${body.code} differs from the local ${code}: do not send the one-liner until this is understood.`); process.exit(1); }
console.log(`${body.created ? "posted" : "already posted (unchanged)"}: round ${body.round}, revision ${body.revision}, code ${body.code}`);

// Read it back exactly as a seat would, and compare the text byte for byte.
const back = await fetch(`${BASE}/api/round/${round}?format=json`, { headers: { "x-omnarai-self": "1" } });
const rec = await back.json().catch(() => null);
if (!back.ok || rec?.text !== text) { console.error(`Read-back FAILED (${back.status}): the served round does not match the file.`); process.exit(1); }
console.log(`read-back OK: ${BASE}/round/${round}`);
