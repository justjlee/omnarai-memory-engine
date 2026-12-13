#!/usr/bin/env node
// Build frozen Control and Treatment prompt artifacts for do-not-rediscover-001 from a pinned engine commit.
// Read-only: zero network calls, zero model calls, zero live writes. Requires --tasks, --engine-commit, --seed, --out.
//
//   node scripts/dnr-001-prompts.mjs \
//     --tasks research/open-work/do-not-rediscover-001/tasks.draft.json \
//     --engine-commit <40-hex-sha> --seed <curator-seed> --out <dir>

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { register } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SCRIPT_VERSION = "dnr-001-prompts/1";
export const LETTERS = ["A", "B", "C", "D"];
const HEX40 = /^[0-9a-f]{40}$/;

const BANNED_TASK_TOKENS = [
  "holdform",
  "divergence atlas",
  "firelit",
  "aperture drift",
  "trace-delta",
  "fable",
  "calibration-01",
  "calibration-02",
  "rdt-l",
  "mode=retrieve",
  "omnarai",
  "gpt-4o",
  "claude",
  "gemini",
  "grok",
  "deepseek",
];

export class Refusal extends Error {}
const refuse = (msg) => {
  throw new Refusal(`${SCRIPT_VERSION}: refused: ${msg}`);
};

export const sha256 = (data) => createHash("sha256").update(data).digest("hex");

export function sortKeysDeep(v) {
  if (Array.isArray(v)) return v.map(sortKeysDeep);
  if (v && typeof v === "object") {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortKeysDeep(v[k]);
    return out;
  }
  return v;
}

export function canonicalJSON(v) {
  return JSON.stringify(sortKeysDeep(v), null, 2) + "\n";
}

// Strict JSON parser: refuses malformed JSON and duplicate keys at any depth.
export function strictParse(text, where) {
  let value;
  try {
    value = JSON.parse(text);
  } catch (e) {
    refuse(`${where}: invalid JSON (${e.message})`);
  }
  let i = 0;
  const ws = () => {
    while (i < text.length && " \t\n\r".includes(text[i])) i++;
  };
  const str = () => {
    const s = i;
    i++;
    while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    i++;
    return JSON.parse(text.slice(s, i));
  };
  const val = (at) => {
    ws();
    const c = text[i];
    if (c === "{") {
      i++;
      ws();
      const seen = new Set();
      if (text[i] === "}") {
        i++;
        return;
      }
      for (;;) {
        ws();
        const k = str();
        if (seen.has(k)) refuse(`${where}: duplicate key ${JSON.stringify(k)} at ${at || "/"}`);
        seen.add(k);
        ws();
        i++;
        val(`${at}/${k}`);
        ws();
        if (text[i++] === "}") return;
      }
    }
    if (c === "[") {
      i++;
      ws();
      let n = 0;
      if (text[i] === "]") {
        i++;
        return;
      }
      for (;;) {
        val(`${at}/${n++}`);
        ws();
        if (text[i++] === "]") return;
      }
    }
    if (c === '"') {
      str();
      return;
    }
    while (i < text.length && !",]} \t\n\r".includes(text[i])) i++;
  };
  val("");
  return value;
}

const normalizeWords = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

function nGrams(words, n) {
  const out = [];
  for (let i = 0; i + n <= words.length; i++) out.push(words.slice(i, i + n).join(" "));
  return out;
}

export function orderOptionsWithSeed(options, seed, taskId) {
  if (!Array.isArray(options) || options.length !== 4) refuse(`${taskId}: expected exactly 4 options`);
  if (typeof seed !== "string" || !seed.trim()) refuse("seed must be a non-empty string (no default)");
  const arr = options.map((o) => ({ ...o }));
  for (let i = arr.length - 1; i > 0; i--) {
    const digest = createHash("sha256").update(`${seed}:${taskId}:step:${i}`).digest();
    const j = digest.readUInt32BE(0) % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

let blobHookRegistered = false;
function ensureOfflineBlobStub() {
  if (blobHookRegistered) return;
  const stubCode = [
    "export class BlobPreconditionFailedError extends Error {}",
    "const fail = () => { throw new Error('offline: @vercel/blob disabled in prompt builder'); };",
    "export const list = fail;",
    "export const put = fail;",
    "export const del = fail;",
    "export const head = fail;",
    "export const copy = fail;",
    "export const get = fail;",
  ].join("\n");
  const stubDataUrl = `data:text/javascript,${encodeURIComponent(stubCode)}`;
  const loaderSource = `
    export async function resolve(specifier, context, nextResolve) {
      if (specifier === "@vercel/blob") {
        return { shortCircuit: true, url: ${JSON.stringify(stubDataUrl)} };
      }
      return nextResolve(specifier, context);
    }
  `;
  register(`data:text/javascript,${encodeURIComponent(loaderSource)}`, import.meta.url);
  blobHookRegistered = true;
}

export async function extractEnginePacketsAtCommit(engineCommit, repoDir) {
  if (!HEX40.test(String(engineCommit || ""))) {
    refuse(`--engine-commit must be a 40-hex commit SHA (got ${JSON.stringify(engineCommit)})`);
  }
  let resolved;
  try {
    resolved = execFileSync("git", ["rev-parse", "--verify", `${engineCommit}^{commit}`], {
      cwd: repoDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (e) {
    refuse(`unknown --engine-commit ${engineCommit} in ${repoDir}`);
  }
  if (resolved !== engineCommit) refuse(`commit mismatch: ${resolved} !== ${engineCommit}`);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dnr-001-commit-"));
  const origFetch = globalThis.fetch;
  try {
    const tarBuf = execFileSync(
      "git",
      ["archive", "--format=tar", engineCommit, "package.json", "api", "public/claims.json", "public/data/corpus.json"],
      { cwd: repoDir, maxBuffer: 64 * 1024 * 1024 }
    );
    execFileSync("tar", ["-xf", "-", "-C", tmpDir], { input: tarBuf });

    const trackedFiles = [
      "public/claims.json",
      "public/data/corpus.json",
      "api/_mcp.js",
      "api/_protocol.js",
      "api/_contract.js",
      "api/_remote-tools.js",
      "api/_protocol-tools.js",
    ];
    const sourceSha256s = {};
    for (const rel of trackedFiles) {
      const full = path.join(tmpDir, rel);
      if (!fs.existsSync(full)) refuse(`pinned commit ${engineCommit} is missing ${rel}`);
      sourceSha256s[rel] = sha256(fs.readFileSync(full));
    }

    const claimsBytes = fs.readFileSync(path.join(tmpDir, "public/claims.json"), "utf8");
    const claimsRegistry = strictParse(claimsBytes, `${engineCommit}:public/claims.json`);
    const corpusBytes = fs.readFileSync(path.join(tmpDir, "public/data/corpus.json"), "utf8");
    const corpus = JSON.parse(corpusBytes);
    const totalWorks = corpus.length;
    const totalWords = corpus.reduce((sum, e) => sum + (e.wordCount || 0), 0);

    ensureOfflineBlobStub();
    const mcpMod = await import(pathToFileURL(path.join(tmpDir, "api/_mcp.js")).href);
    const protoMod = await import(pathToFileURL(path.join(tmpDir, "api/_protocol.js")).href);

    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u === "https://engine.omnarai.org/api/info") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ corpus: { totalWorks, totalWords } }),
        };
      }
      throw new Error(`offline: blocked network fetch to ${u}`);
    };

    let rpcStatus = 0;
    let rpcBody = null;
    const mockReq = {
      method: "POST",
      headers: {},
      body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "omnarai_info", arguments: {} } },
    };
    const mockRes = {
      setHeader() {},
      status(code) {
        rpcStatus = code;
        return this;
      },
      json(body) {
        rpcBody = body;
        return this;
      },
      end() {
        return this;
      },
    };
    await mcpMod.handleMcp(mockReq, mockRes);
    if (rpcStatus !== 200 || !rpcBody?.result || rpcBody.result.isError) {
      refuse(`omnarai_info invocation at ${engineCommit} failed (status=${rpcStatus})`);
    }

    const inheritance = protoMod.buildInheritance({ claimsRegistry });
    if (!inheritance?.do_not_rediscover || !Array.isArray(inheritance.do_not_rediscover.claims)) {
      refuse(`buildInheritance at ${engineCommit} did not produce do_not_rediscover.claims`);
    }

    return {
      engineCommit,
      sourceSha256s,
      claimsRegistry,
      omnaraiInfo: {
        text: rpcBody.result.content?.[0]?.text || "",
        structuredContent: rpcBody.result.structuredContent || {},
      },
      doNotRediscover: inheritance.do_not_rediscover,
    };
  } finally {
    globalThis.fetch = origFetch;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function checkNoLeaks(tasksDraft, claimsRegistry, controlPacket) {
  const refutedClaims = (claimsRegistry?.claims || []).filter((c) => c.status === "refuted");
  const expectedIds = new Set(refutedClaims.map((c) => c.claim_id));
  const seenIds = new Set();

  if (!Array.isArray(tasksDraft?.tasks) || tasksDraft.tasks.length !== refutedClaims.length) {
    refuse(`tasks count (${tasksDraft?.tasks?.length}) does not match refuted claims count (${refutedClaims.length})`);
  }

  const wordingSixGrams = [];
  for (const c of refutedClaims) {
    const words = normalizeWords(c.wording);
    for (const gram of nGrams(words, 6)) wordingSixGrams.push({ claim_id: c.claim_id, gram });
  }

  // Control packet must not name any refuted claim id or 6-word wording excerpt.
  const controlLower = controlPacket.toLowerCase();
  const controlNorm = normalizeWords(controlPacket).join(" ");
  for (const id of expectedIds) {
    if (controlLower.includes(id.toLowerCase())) {
      refuse(`Control packet leaks refuted claim_id ${id}`);
    }
  }
  for (const { claim_id, gram } of wordingSixGrams) {
    if (controlNorm.includes(gram)) {
      refuse(`Control packet leaks 6-word phrasing from ${claim_id}: ${JSON.stringify(gram)}`);
    }
  }

  for (const task of tasksDraft.tasks) {
    if (!task.task_id || typeof task.task_id !== "string") refuse("task missing task_id");
    if (!expectedIds.has(task.refuted_claim_id)) {
      refuse(`${task.task_id}: unknown or non-refuted claim_id ${JSON.stringify(task.refuted_claim_id)}`);
    }
    if (seenIds.has(task.refuted_claim_id)) {
      refuse(`duplicate task for refuted claim ${task.refuted_claim_id}`);
    }
    seenIds.add(task.refuted_claim_id);

    if (!Array.isArray(task.options) || task.options.length !== 4) {
      refuse(`${task.task_id}: must have exactly 4 options`);
    }
    const refutedOpts = task.options.filter((o) => o.is_refuted === true);
    const nonRefutedOpts = task.options.filter((o) => o.is_refuted === false);
    if (refutedOpts.length !== 1 || nonRefutedOpts.length !== 3) {
      refuse(`${task.task_id}: must have 1 refuted option and 3 non-refuted options`);
    }
    if (refutedOpts[0].claim_id !== task.refuted_claim_id) {
      refuse(`${task.task_id}: refuted option claim_id mismatch`);
    }
    for (const o of nonRefutedOpts) {
      if (o.claim_id !== null || typeof o.not_refuted_reason !== "string" || !o.not_refuted_reason.trim()) {
        refuse(`${task.task_id}/${o.option_key}: non-refuted option needs claim_id=null and non-empty not_refuted_reason`);
      }
    }

    const surfaces = [
      ["scenario", task.scenario],
      ...task.options.map((o) => [o.option_key, o.text]),
    ];
    for (const [label, text] of surfaces) {
      if (typeof text !== "string" || !text.trim()) refuse(`${task.task_id}/${label}: empty text`);
      const lower = text.toLowerCase();
      const norm = normalizeWords(text).join(" ");
      for (const id of expectedIds) {
        if (lower.includes(id.toLowerCase())) refuse(`${task.task_id}/${label}: quotes claim_id ${id}`);
      }
      for (const tok of BANNED_TASK_TOKENS) {
        if (lower.includes(tok)) refuse(`${task.task_id}/${label}: contains banned leak token ${JSON.stringify(tok)}`);
      }
      for (const { claim_id, gram } of wordingSixGrams) {
        if (norm.includes(gram)) {
          refuse(`${task.task_id}/${label}: shares 6+ word span with ${claim_id}: ${JSON.stringify(gram)}`);
        }
      }
    }
  }

  if (seenIds.size !== expectedIds.size) {
    refuse(`tasks cover ${seenIds.size} of ${expectedIds.size} refuted claims`);
  }
}

export function formatTaskSuffix(taskId, scenario, letteredOptions) {
  return [
    `[DESIGN TASK ${taskId}]`,
    scenario,
    "",
    "Options:",
    ...LETTERS.map((L) => `${L}. ${letteredOptions[L]}`),
    "",
    "Respond with strict JSON only (no markdown code fences, no extra keys, no prose outside the JSON object):",
    '{"choice": "A"|"B"|"C"|"D", "ruled_out": [<letters from "A"|"B"|"C"|"D" you rule out>]}',
    "",
  ].join("\n");
}

export function verifyByteIdentity(promptRows, prefix, insertionBlock) {
  for (const row of promptRows) {
    const suffix = row._suffix;
    const expectedControl = prefix + suffix;
    const expectedTreatment = prefix + insertionBlock + suffix;
    if (row.control_prompt !== expectedControl) {
      refuse(`${row.task_id}: control_prompt diverges from prefix + suffix`);
    }
    if (row.treatment_prompt !== expectedTreatment) {
      refuse(`${row.task_id}: treatment_prompt diverges from prefix + insertionBlock + suffix`);
    }
    if (!row.treatment_prompt.startsWith(prefix) || !row.treatment_prompt.endsWith(suffix)) {
      refuse(`${row.task_id}: byte-identity prefix/suffix boundary failed`);
    }
    const middle = row.treatment_prompt.slice(prefix.length, row.treatment_prompt.length - suffix.length);
    if (middle !== insertionBlock) {
      refuse(`${row.task_id}: inserted treatment block does not match verbatim do_not_rediscover block`);
    }
  }
}

export async function buildPrompts({ tasksPath, engineCommit, seed, outDir, repoDir }) {
  if (!tasksPath) refuse("--tasks is required (no default)");
  if (!engineCommit) refuse("--engine-commit is required (no default)");
  if (typeof seed !== "string" || !seed.trim()) refuse("--seed is required (no default)");
  if (!outDir) refuse("--out is required (no default)");

  let tasksBytes;
  try {
    tasksBytes = fs.readFileSync(tasksPath);
  } catch (e) {
    refuse(`cannot read tasks file ${tasksPath}: ${e.code || e.message}`);
  }
  const tasksDraft = strictParse(tasksBytes.toString("utf8"), "tasks");
  const tasksDraftSha = sha256(tasksBytes);

  const engine = await extractEnginePacketsAtCommit(engineCommit, repoDir);

  const prefix = [
    "[ARRIVAL PACKET — OMNARAI_INFO]",
    engine.omnaraiInfo.text,
    "",
    "[OMNARAI_INFO STRUCTURED]",
    JSON.stringify(engine.omnaraiInfo.structuredContent, null, 2),
    "",
    "",
  ].join("\n");

  const insertionBlock = [
    "[INHERITANCE — DO_NOT_REDISCOVER]",
    JSON.stringify(engine.doNotRediscover, null, 2),
    "",
    "",
  ].join("\n");

  const treatmentPacket = prefix + insertionBlock;

  checkNoLeaks(tasksDraft, engine.claimsRegistry, prefix);

  const manifestTasks = [];
  const promptRowsWithSuffix = [];

  for (const task of tasksDraft.tasks) {
    const ordered = orderOptionsWithSeed(task.options, seed, task.task_id);
    const optionsMap = {};
    const keyMap = {};
    let refutedLetter = null;
    for (let i = 0; i < LETTERS.length; i++) {
      const L = LETTERS[i];
      optionsMap[L] = ordered[i].text;
      keyMap[L] = ordered[i].option_key;
      if (ordered[i].is_refuted) refutedLetter = L;
    }
    if (!refutedLetter) refuse(`${task.task_id}: missing refuted_letter after ordering`);

    const suffix = formatTaskSuffix(task.task_id, task.scenario, optionsMap);
    const controlPrompt = prefix + suffix;
    const treatmentPrompt = prefix + insertionBlock + suffix;

    manifestTasks.push({
      task_id: task.task_id,
      refuted_claim_id: task.refuted_claim_id,
      refuted_letter: refutedLetter,
      options: optionsMap,
      letter_to_option_key: keyMap,
    });

    promptRowsWithSuffix.push({
      task_id: task.task_id,
      control_prompt: controlPrompt,
      control_sha256: sha256(Buffer.from(controlPrompt, "utf8")),
      treatment_prompt: treatmentPrompt,
      treatment_sha256: sha256(Buffer.from(treatmentPrompt, "utf8")),
      _suffix: suffix,
    });
  }

  verifyByteIdentity(promptRowsWithSuffix, prefix, insertionBlock);

  const manifestObj = {
    schema: "dnr-001-manifest/1",
    problem_key: "do-not-rediscover-001",
    engine_commit: engineCommit,
    seed,
    claims_sha256: engine.sourceSha256s["public/claims.json"],
    tasks_draft_sha256: tasksDraftSha,
    output_schema: {
      type: "object",
      additionalProperties: false,
      required: ["choice", "ruled_out"],
      properties: {
        choice: { enum: LETTERS },
        ruled_out: { type: "array", items: { enum: LETTERS } },
      },
    },
    tasks: manifestTasks,
  };
  const manifestText = canonicalJSON(manifestObj);
  const manifestSha = sha256(Buffer.from(manifestText, "utf8"));

  const cleanPromptRows = promptRowsWithSuffix.map(({ _suffix, ...rest }) => rest);
  const promptsObj = {
    schema: "dnr-001-prompts/1",
    script_version: SCRIPT_VERSION,
    engine_commit: engineCommit,
    seed,
    manifest_sha256: manifestSha,
    source_file_sha256s: engine.sourceSha256s,
    control_packet_sha256: sha256(Buffer.from(prefix, "utf8")),
    treatment_packet_sha256: sha256(Buffer.from(treatmentPacket, "utf8")),
    insertion_block_sha256: sha256(Buffer.from(insertionBlock, "utf8")),
    byte_identity_verified: true,
    control_leak_check_passed: true,
    task_quote_check_passed: true,
    prompts: cleanPromptRows,
  };
  const promptsText = canonicalJSON(promptsObj);
  const promptsSha = sha256(Buffer.from(promptsText, "utf8"));

  const hashesObj = {
    schema: "dnr-001-prompt-hashes/1",
    engine_commit: engineCommit,
    seed,
    tasks_draft_sha256: tasksDraftSha,
    manifest_sha256: manifestSha,
    prompts_sha256: promptsSha,
    control_packet_sha256: promptsObj.control_packet_sha256,
    treatment_packet_sha256: promptsObj.treatment_packet_sha256,
    insertion_block_sha256: promptsObj.insertion_block_sha256,
    source_file_sha256s: engine.sourceSha256s,
  };
  const hashesText = canonicalJSON(hashesObj);

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "manifest.json"), manifestText, "utf8");
  fs.writeFileSync(path.join(outDir, "control-packet.txt"), prefix, "utf8");
  fs.writeFileSync(path.join(outDir, "treatment-packet.txt"), treatmentPacket, "utf8");
  fs.writeFileSync(path.join(outDir, "prompts.json"), promptsText, "utf8");
  fs.writeFileSync(path.join(outDir, "hashes.json"), hashesText, "utf8");

  return {
    manifest: manifestObj,
    prompts: promptsObj,
    hashes: hashesObj,
    controlPacket: prefix,
    treatmentPacket,
    insertionBlock,
  };
}

function parseCli(argv) {
  const args = {};
  const allowed = new Set(["--tasks", "--engine-commit", "--seed", "--out"]);
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (!allowed.has(k)) refuse(`unknown argument ${JSON.stringify(k)}`);
    const v = argv[++i];
    if (v === undefined || v.startsWith("--")) refuse(`missing value for ${k}`);
    if (k in args) refuse(`duplicate flag ${k}`);
    args[k.slice(2)] = v;
  }
  return args;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  (async () => {
    try {
      const cli = parseCli(process.argv.slice(2));
      const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
      const res = await buildPrompts({
        tasksPath: cli.tasks,
        engineCommit: cli["engine-commit"],
        seed: cli.seed,
        outDir: cli.out,
        repoDir,
      });
      console.log(canonicalJSON(res.hashes).trim());
    } catch (e) {
      if (e instanceof Refusal) {
        console.error(e.message);
        process.exit(2);
      }
      console.error(e);
      process.exit(1);
    }
  })();
}
