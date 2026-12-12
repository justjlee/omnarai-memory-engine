#!/usr/bin/env node
// TEST-ONLY. Builds the selection script's mock repositories from scripts/fixtures/relay-audit/selection-mock/repo-src
// as local git repositories with one commit each, made with a fixed author, committer and date, so the commit hashes
// are the same on every machine (they are pinned in MOCK-LIST.json). Holds only #260's six fixtures: the three SNAP
// JavaScript modules (#260, e05bd59) and the three Tax-Calculator extractions (#274). No network.
//   node scripts/relay-audit-select-mock.mjs <dir>     builds <dir>/mock-owner/<name> and prints each commit
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const MOCK_DIR = join(HERE, "fixtures", "relay-audit", "selection-mock");
export const MOCK_OWNER = "mock-owner";
const ENV = { PATH: process.env.PATH, HOME: "/nonexistent", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_AUTHOR_NAME: "Relay Audit Mock", GIT_AUTHOR_EMAIL: "mock@invalid", GIT_AUTHOR_DATE: "2026-12-12T00:00:00Z",
  GIT_COMMITTER_NAME: "Relay Audit Mock", GIT_COMMITTER_EMAIL: "mock@invalid", GIT_COMMITTER_DATE: "2026-12-12T00:00:00Z" };
function git(dir, args) {
  const r = spawnSync("git", ["-c", "init.defaultBranch=main", "-c", "core.autocrlf=false", "-c", "commit.gpgsign=false", "-c", "core.fileMode=false", "-C", dir, ...args], { env: ENV, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${r.stderr}`);
  return r.stdout.trim();
}
/** Make one local repository at <dir>/<owner>/<name> from a folder of files (or from a map of path -> text).
 *  Returns the commit hash. Deterministic for the same files. */
export function makeRepo(dir, owner, name, { from, files, message = "TEST-ONLY mock repository for the relay audit selection tests" }) {
  const d = join(dir, owner, name);
  mkdirSync(d, { recursive: true });
  git(d, ["init", "-q"]);
  if (from) cpSync(from, d, { recursive: true });
  if (files) for (const [p, text] of Object.entries(files)) { mkdirSync(dirname(join(d, p)), { recursive: true }); writeFileSync(join(d, p), text); }
  git(d, ["add", "-A"]);
  git(d, ["commit", "-q", "-m", message]);
  return git(d, ["rev-parse", "HEAD"]);
}
/** Build the two mock repositories. Returns { "mock-owner/<name>": commit }. */
export function buildMockRepos(dir) {
  const src = join(MOCK_DIR, "repo-src"), out = {};
  for (const name of readdirSync(src).sort()) out[`${MOCK_OWNER}/${name}`] = makeRepo(dir, MOCK_OWNER, name, { from: join(src, name) });
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) { console.error("usage: node scripts/relay-audit-select-mock.mjs <dir>"); process.exit(2); }
  for (const [repo, commit] of Object.entries(buildMockRepos(dir))) console.log(`${commit}\t${repo}`);
}
