#!/usr/bin/env node
// Verify every registered-development binding (api/_work-updates-data.js) against Git, and write the compact evidence
// the engine serves from (api/_work-updates-verified.js). Build-time / explicit refresh only: the serving path never
// runs this, never reads Git and never fetches anything.
//
//   node scripts/verify-work-updates.mjs            report only (exit 1 if a binding fails, 2 if Git objects are absent)
//   node scripts/verify-work-updates.mjs --write    also write api/_work-updates-verified.js
//   node scripts/verify-work-updates.mjs --check    fail if the committed evidence differs from a fresh verification
//   --repo <dir>                                    a checkout holding the pinned commits (default: this repo)
//
// For each binding it checks, reading blob BYTES only (nothing from those commits is ever executed or imported):
//   • the registration commit's message names the binding's work id AND its footprint id (the anchor);
//   • the registered document's sha256 equals the binding's pin;
//   • with a correction: the correction commit descends from the registration commit; its manifest's sha256 equals
//     the pin; every manifest line's file, read from the REGISTRATION commit, has that sha256; no duplicate paths;
//     the registered document is in the manifest.
// A missing commit or blob is "unavailable": the engine then withholds the update, never guesses.
// Fetch the pinned commits first if this checkout lacks them, e.g.
//   git fetch --depth=30 origin +refs/heads/freshness-001:refs/remotes/origin/freshness-001
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { WORK_UPDATE_BINDINGS } from "../api/_work-updates-data.js";
import { validateBinding } from "../api/_work-updates.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const OUT = `${ROOT}api/_work-updates-verified.js`;
const args = process.argv.slice(2);
const repo = args.includes("--repo") ? args[args.indexOf("--repo") + 1] : ROOT;
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

class Unavailable extends Error {}
const git = (argv, { binary = false } = {}) => {
  try { return execFileSync("git", ["--no-replace-objects", "-C", repo, ...argv], { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, ...(binary ? {} : { encoding: "utf8" }) }); }
  catch (err) { throw new Unavailable(`git ${argv.slice(0, 3).join(" ")}: ${String(err.stderr || err.message).trim().split("\n")[0]}`); }
};
const blob = (commit, path) => git(["cat-file", "blob", `${commit}:${path}`], { binary: true });

export function verifyBinding(b) {
  const problems = validateBinding(b);
  if (problems.length) return { status: "invalid", reason: `binding fields: ${problems.join(", ")}` };
  try {
    const message = git(["log", "-1", "--format=%B", b.registration.commit]);
    const committedAt = new Date(git(["log", "-1", "--format=%cI", b.registration.commit]).trim()).toISOString().replace(".000Z", "Z");
    const anchor = { work_id: b.work_id, footprint: b.source_footprint, names_work_id: message.includes(b.work_id), names_footprint: message.includes(b.source_footprint) };
    if (!anchor.names_work_id || !anchor.names_footprint) return { status: "failed", reason: "the registration commit's message does not name this work id and footprint", anchor };
    const doc = blob(b.registration.commit, b.registration.document);
    if (sha256(doc) !== b.registration.document_sha256) return { status: "failed", reason: `${b.registration.document} at the registration commit does not match its pinned sha256` };
    const out = { status: "verified", registration_commit: b.registration.commit, registration_committed_at: committedAt, document: b.registration.document, document_sha256: b.registration.document_sha256, anchor };
    if (!b.correction) return { ...out, files_matched: 1, bytes: doc.length };
    let descends = true;
    try { git(["merge-base", "--is-ancestor", b.registration.commit, b.correction.commit]); } catch (e) { if (e instanceof Unavailable && /fatal|bad|not a valid/i.test(e.message)) throw e; descends = false; }
    if (!descends) return { status: "failed", reason: "the correction commit does not descend from the registration commit" };
    const manifest = blob(b.correction.commit, b.correction.manifest);
    if (sha256(manifest) !== b.correction.manifest_sha256) return { status: "failed", reason: "the correction's manifest does not match its pinned sha256" };
    const expected = new Map();
    for (const line of manifest.toString("utf8").split("\n")) {
      if (!line.trim() || line.startsWith("#")) continue;
      const m = /^([0-9a-f]{64}) {2}(\S.*)$/.exec(line);
      if (!m) return { status: "failed", reason: `unreadable manifest line: ${line.slice(0, 80)}` };
      if (expected.has(m[2])) return { status: "failed", reason: `duplicate manifest entry: ${m[2]}` };
      expected.set(m[2], m[1]);
    }
    if (!expected.has(b.registration.document) || expected.get(b.registration.document) !== b.registration.document_sha256) return { status: "failed", reason: "the registered document is not in the manifest with its pinned sha256" };
    let bytes = 0;
    const files = {};
    for (const [path, digest] of [...expected].sort(([a], [z]) => a.localeCompare(z))) {
      const data = blob(b.registration.commit, path);
      if (sha256(data) !== digest) return { status: "failed", reason: `registered bytes differ from the manifest: ${path}` };
      bytes += data.length;
      files[path] = digest;
    }
    return { ...out, manifest_commit: b.correction.commit, manifest: b.correction.manifest, manifest_sha256: b.correction.manifest_sha256, correction_descends_from_registration: true, files_matched: expected.size, bytes, files };
  } catch (err) {
    if (err instanceof Unavailable) return { status: "unavailable", reason: err.message };
    throw err;
  }
}

export function render(results) {
  const body = JSON.stringify(results, null, 2);
  return `// GENERATED by scripts/verify-work-updates.mjs --write. Do not edit by hand: re-run the script in a checkout that
// holds the pinned commits. Compact, build-time evidence for api/_work-updates.js; the serving path never reads Git.
export const WORK_UPDATE_VERIFIED = Object.freeze(${body});
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = {};
  for (const b of WORK_UPDATE_BINDINGS) results[b.id] = verifyBinding(b);
  for (const [id, r] of Object.entries(results)) console.log(`${r.status === "verified" ? "ok  " : "FAIL"} ${id}: ${r.status}${r.reason ? ` (${r.reason})` : `, ${r.files_matched} file(s), ${r.bytes} bytes`}`);
  const text = render(results);
  if (args.includes("--write")) { writeFileSync(OUT, text); console.log(`wrote ${OUT.replace(ROOT, "")}`); }
  if (args.includes("--check")) {
    let committed = "";
    try { committed = readFileSync(OUT, "utf8"); } catch { /* reported below */ }
    if (committed !== text) { console.error("api/_work-updates-verified.js differs from a fresh verification: run with --write and review the diff."); process.exit(1); }
  }
  const statuses = Object.values(results).map((r) => r.status);
  process.exit(statuses.every((s) => s === "verified") ? 0 : statuses.includes("unavailable") ? 2 : 1);
}
