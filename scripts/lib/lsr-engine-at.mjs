// The engine at a pinned commit, for TESTS ONLY (scripts/test-lsr-001.mjs [X1] and the demo builder). Round 39 item 9A,
// Claude chat. The instrument (scripts/lsr-001.mjs) never imports this file or anything in api/ (CL7).
//
// It writes `git archive <commit> api scripts/lib` under node_modules/.cache/lsr-engine/<commit>/ (inside node_modules,
// so the engine's own package imports resolve to this checkout's node_modules) and imports api/<file> from there. The
// commit is fetched from the public repository if this clone does not hold it. Load with the in-memory blob loader:
//   node --import ./scripts/lib/register-mem-blob.mjs ...
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
// The ONE engine pin lives in the instrument (round 41 item 9A (e)); this test-only loader reads it from there. The
// dependency runs test → instrument only: the instrument imports nothing from here or from api/ ([CL7c]).
import { RULE_ENGINE_COMMIT, REPO_URL } from "../lsr-001.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
// #316 (every problem's next step), draft PR, branch fix/open-work-next-step-order. instrument-rule/3 follows it.
export const RULE3_ENGINE_COMMIT = RULE_ENGINE_COMMIT;

const git = (...a) => execFileSync("git", ["-C", ROOT, ...a], { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 });

export function engineDir(commit = RULE3_ENGINE_COMMIT) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`engine commit must be 40 hex: ${commit}`);
  const dir = join(ROOT, "node_modules", ".cache", "lsr-engine", commit);
  if (existsSync(join(dir, ".complete"))) return dir;
  try { git("cat-file", "-e", `${commit}^{commit}`); } catch { git("fetch", "-q", "--depth=1", REPO_URL, commit); }
  mkdirSync(dir, { recursive: true });
  const tar = git("archive", "--format=tar", commit, "api", "scripts/lib");
  execFileSync("tar", ["-x", "-C", dir], { input: tar });
  writeFileSync(join(dir, ".complete"), `${commit}\n`);
  return dir;
}

export const engineImport = (file, commit = RULE3_ENGINE_COMMIT) => import(pathToFileURL(join(engineDir(commit), file)).href);
