#!/usr/bin/env node
// Full check of public/studies.json, including studies that live on unmerged branches (needs git and the branches
// fetched: `git fetch origin`). The hermetic test (scripts/test-record.mjs) checks the main-tree half without git.
//
//   node scripts/check-studies.mjs            # check quotes on every ref, commits, and registration coverage
//
// Exit 1 on any problem. It reads only; it changes nothing.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { validateShape, checkQuotes, uncoveredRegistrations, unknownClaims, isRegistrationPath } from "./lib/studies-core.mjs";

const git = (...args) => execFileSync("git", args, { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 });
const tryGit = (...args) => { try { return git(...args); } catch { return null; } };
const refName = (ref) => (ref === "main" ? null : `origin/${ref}`);

const doc = JSON.parse(readFileSync("public/studies.json", "utf-8"));
const claims = JSON.parse(readFileSync("public/claims.json", "utf-8"));
const problems = [...validateShape(doc), ...unknownClaims(doc, claims).map((x) => `unknown claim ${x}`)];

const read = async (ref, path) => {
  if (ref === "main") { try { return readFileSync(path, "utf-8"); } catch { return null; } }
  return tryGit("show", `${refName(ref)}:${path}`);
};
const q = await checkQuotes(doc, read);
problems.push(...q.problems);

// Registration files exist where the row says, and registered commits exist in the repository.
let commits = 0;
for (const s of doc.studies) {
  const reg = s.registration || {};
  if (reg.path && (await read(s.location.ref, reg.path)) == null) problems.push(`${s.id}: registration ${s.location.ref}:${reg.path} not found`);
  if (reg.commit) { commits++; if (tryGit("cat-file", "-e", `${reg.commit}^{commit}`) == null) problems.push(`${s.id}: registration commit ${reg.commit} not found (fetch origin?)`); }
}

// Coverage: main and every branch a row names.
const mainFiles = git("ls-files").split("\n").filter(Boolean);
problems.push(...uncoveredRegistrations(doc, mainFiles, "main").map((p) => `main:${p} is a registration with no row`));
const branches = [...new Set(doc.studies.map((s) => s.location.ref).filter((r) => r !== "main"))];
for (const b of branches) {
  const files = (tryGit("ls-tree", "-r", "--name-only", refName(b)) || "").split("\n").filter((p) => p && isRegistrationPath(p) && !mainFiles.includes(p));
  // A branch's registration counts as covered if any row (on any branch) names that path: Study 001's files sit on
  // several branches that share history.
  const named = new Set(doc.studies.map((s) => s.registration?.path).filter(Boolean));
  for (const p of files) if (!named.has(p)) problems.push(`${b}:${p} is a registration with no row`);
}

console.log(`studies: ${doc.studies.length} · quotes checked: ${q.checked} · registration commits checked: ${commits} · branches: ${branches.join(", ") || "none"}`);
if (problems.length) { for (const p of problems) console.log("PROBLEM " + p); process.exit(1); }
console.log("ok: every quote found verbatim at its source; every registration file has a row");
