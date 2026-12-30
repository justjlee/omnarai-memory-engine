#!/usr/bin/env node
// Withdrawn evidence — Milestone 1 instrument (TEST-ONLY, Rule 19).
// Built by Antigravity (Gemini; model version not named by platform), Google.
// Round 40 item 10B, curator-prompted; initiated by xz.
// $0: zero model calls, zero keys, zero network I/O, zero wall-clock reads during scoring.
// Implements WE-CL1 through WE-CL15 and Verifier Contract V1-V8.

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { validate as validateSchema } from "./lib/json-schema-lite.mjs";

export const INSTRUMENT_VERSION = "withdrawn-evidence/0.1";

const THIS_FILE = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(THIS_FILE), "..");
const SCHEMAS_DIR = path.join(REPO_ROOT, "research", "open-work", "withdrawn-evidence", "schemas");

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const INSTRUMENT_SHA256 = sha256(fs.readFileSync(THIS_FILE));

const HEX40 = /^[0-9a-f]{40}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const RECEIPT_ID_RE = /^OMN-VR-\d{13}-[0-9a-f]{8}$/;
const SUBJECT_CLAIM_EVENT_RE = /^OMN-WE-\d{13}-[0-9a-f]{8}$/;
const SUBJECT_FP_RE = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
const TEST_ONLY_REF_RE = /^(TEST-|fixture:\/\/|https?:\/\/fixture\.test\.invalid)/i;
const VALID_LABELS = new Set(["RECHECK", "KEEP"]);

export class Refusal extends Error {
  constructor(message) {
    super(message);
    this.name = "Refusal";
  }
}

const refuse = (msg) => {
  throw new Refusal(`${INSTRUMENT_VERSION}: refused: ${msg}`);
};

export const asciiCompare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Canonical JSON matching api/_footprints.js sorted-keys-json/1 with locale-independent sorting.
export function canonicalJSON(v) {
  if (Array.isArray(v)) return `[${v.map(canonicalJSON).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v).sort(asciiCompare).map((k) => `${JSON.stringify(k)}:${canonicalJSON(v[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

function loadSchema(name) {
  const p = path.join(SCHEMAS_DIR, `${name}.schema.json`);
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

export const SCHEMAS = Object.freeze({
  case: loadSchema("case"),
  manifest: loadSchema("support-manifest"),
  key: loadSchema("key"),
  toolOutput: loadSchema("tool-output"),
  sealing: loadSchema("sealing"),
  values: loadSchema("values"),
  result: loadSchema("result"),
});

// Strict UTF-8 + single JSON value + duplicate-key refusal at every nesting depth (V8, WE-CL4).
export function strictParseJSON(bytes, where = "input") {
  if (typeof bytes !== "string" && !Buffer.isBuffer(bytes)) {
    return { ok: false, code: "MALFORMED_JSON", message: `${where}: expected UTF-8 string or Buffer` };
  }
  let text;
  if (Buffer.isBuffer(bytes)) {
    text = bytes.toString("utf8");
    if (!Buffer.from(text, "utf8").equals(bytes)) {
      return { ok: false, code: "MALFORMED_JSON", message: `${where}: invalid UTF-8 bytes` };
    }
  } else {
    text = bytes;
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return { ok: false, code: "MALFORMED_JSON", message: `${where}: invalid JSON (${err.message})` };
  }

  let i = 0;
  const n = text.length;
  const ws = () => {
    while (i < n && (text[i] === " " || text[i] === "\t" || text[i] === "\n" || text[i] === "\r")) i++;
  };
  const readStr = () => {
    const start = i;
    i++; // opening quote
    while (i < n && text[i] !== '"') {
      i += text[i] === "\\" ? 2 : 1;
    }
    i++; // closing quote
    return JSON.parse(text.slice(start, i));
  };
  const walk = (at) => {
    ws();
    const ch = text[i];
    if (ch === "{") {
      i++;
      ws();
      const seen = new Set();
      if (text[i] === "}") {
        i++;
        return;
      }
      for (;;) {
        ws();
        const k = readStr();
        if (seen.has(k)) {
          const err = new Error(`${where}: duplicate key ${JSON.stringify(k)} at ${at || "/"}`);
          err.code = "DUPLICATE_KEY";
          throw err;
        }
        seen.add(k);
        ws();
        i++; // ':'
        walk(`${at}/${k}`);
        ws();
        if (text[i++] === "}") return;
      }
    }
    if (ch === "[") {
      i++;
      ws();
      let idx = 0;
      if (text[i] === "]") {
        i++;
        return;
      }
      for (;;) {
        walk(`${at}/${idx++}`);
        ws();
        if (text[i++] === "]") return;
      }
    }
    if (ch === '"') {
      readStr();
      return;
    }
    while (i < n && !",]} \t\n\r".includes(text[i])) i++;
  };

  try {
    walk("");
  } catch (err) {
    if (err.code === "DUPLICATE_KEY") {
      return { ok: false, code: "DUPLICATE_KEY", message: err.message };
    }
    return { ok: false, code: "MALFORMED_JSON", message: `${where}: ${err.message}` };
  }
  return { ok: true, value: parsed };
}

function strictParseOrRefuse(bytes, where) {
  const res = strictParseJSON(bytes, where);
  if (!res.ok) refuse(`${res.code}: ${res.message}`);
  return res.value;
}

// Strict UTC timestamp validation rejecting impossible calendar dates (e.g. Feb 30).
export function parseUtcStrict(value, where) {
  if (typeof value !== "string" || !UTC_RE.test(value)) {
    return { ok: false, message: `${where}: must be RFC 3339 UTC timestamp` };
  }
  const ms = Date.parse(value);
  const [whole, fraction = ""] = value.slice(0, -1).split(".");
  const canonicalIso = `${whole}.${fraction.padEnd(3, "0")}Z`;
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== canonicalIso) {
    return { ok: false, message: `${where}: invalid calendar timestamp ${JSON.stringify(value)}` };
  }
  return { ok: true, ms };
}

function requireUtc(value, where) {
  const r = parseUtcStrict(value, where);
  if (!r.ok) refuse(r.message);
  return r.ms;
}

// V4: Strict isolation between TEST-ONLY fixtures and real-path runs.
export function checkTestOnlyIsolation(obj, where, testOnly) {
  if (!obj || typeof obj !== "object") return;
  if (!testOnly) {
    if (obj.test_only === true) {
      refuse(`V4: TEST-ONLY ${where} is refused on the real path`);
    }
  } else if ("test_only" in obj && obj.test_only !== true) {
    refuse(`V4: non-TEST-ONLY ${where} (test_only=${JSON.stringify(obj.test_only)}) is refused under --test-only`);
  }

  if (!testOnly) {
    const visit = (node, p) => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        node.forEach((item, idx) => visit(item, `${p}[${idx}]`));
        return;
      }
      if (typeof node.ref === "string" && TEST_ONLY_REF_RE.test(node.ref)) {
        refuse(`V4: TEST-ONLY reference ${JSON.stringify(node.ref)} at ${p}.ref is refused on the real path`);
      }
      if (typeof node.commit === "string" && /^0{40}$/.test(node.commit)) {
        refuse(`V4: TEST-ONLY zero commit at ${p}.commit is refused on the real path`);
      }
      if (typeof node.constructed_commit === "string" && /^0{40}$/.test(node.constructed_commit)) {
        refuse(`V4: TEST-ONLY zero constructed_commit at ${p}.constructed_commit is refused on the real path`);
      }
      for (const [k, v] of Object.entries(node)) {
        if (v && typeof v === "object") visit(v, `${p}.${k}`);
      }
    };
    visit(obj, where);
  }
}

// V7: Validate all curator values; every required field must be explicitly set (no defaults).
export function validateValues(valuesBytes, { testOnly = false } = {}) {
  const values = strictParseOrRefuse(valuesBytes, "values");
  checkTestOnlyIsolation(values, "values", testOnly);
  const schemaErrors = validateSchema(SCHEMAS.values, values);
  if (schemaErrors.length > 0) {
    refuse(`V7: curator values incomplete or invalid: ${schemaErrors.slice(0, 5).join("; ")}`);
  }

  if (!values.curator_id.trim()) refuse("V7: values.curator_id must be non-empty");
  const decidedMs = requireUtc(values.decided_at, "values.decided_at");

  const { mode, max_constructed_share: maxCon } = values.case_source_policy;
  if (!Number.isFinite(maxCon) || maxCon < 0 || maxCon > 1) {
    refuse("V7: values.case_source_policy.max_constructed_share must be in [0, 1]");
  }
  if (mode === "public_only" && maxCon !== 0) {
    refuse("V7: case_source_policy.mode='public_only' requires max_constructed_share=0");
  }
  if (mode === "constructed_only" && maxCon !== 1) {
    refuse("V7: case_source_policy.mode='constructed_only' requires max_constructed_share=1");
  }

  const { enforce_inconclusive: enforceEx, max_exclusion_share: maxEx } = values.exclusion_bound;
  if (enforceEx) {
    if (typeof maxEx !== "number" || !Number.isFinite(maxEx) || maxEx < 0 || maxEx > 1) {
      refuse("V7: exclusion_bound.max_exclusion_share must be in [0, 1] when enforce_inconclusive=true");
    }
  } else if (maxEx !== null) {
    refuse("V7: exclusion_bound.max_exclusion_share must be null when enforce_inconclusive=false");
  }

  const checkBar = (bar, name) => {
    if (!Number.isFinite(bar.max) || bar.max < 0) refuse(`V7: ${name}.max must be finite >= 0`);
    if (bar.formula === "count") {
      if (!Number.isInteger(bar.max)) refuse(`V7: ${name}.max must be an integer when formula='count'`);
    } else if (bar.max > 1) {
      refuse(`V7: ${name}.max must be <= 1 for rate formula ${bar.formula}`);
    }
  };
  checkBar(values.missed_recheck_bar, "missed_recheck_bar");
  checkBar(values.false_recheck_bar, "false_recheck_bar");

  if (!Number.isFinite(values.coverage_bar.min) || values.coverage_bar.min < 0 || values.coverage_bar.min > 1) {
    refuse("V7: coverage_bar.min must be in [0, 1]");
  }

  const bb = values.baseline_bar;
  if (bb.enabled) {
    if (typeof bb.min_margin !== "number" || !Number.isFinite(bb.min_margin) || bb.min_margin < 0) {
      refuse("V7: baseline_bar.min_margin must be finite >= 0 when enabled=true");
    }
    if ((bb.metric === "false_rechecks_count" || bb.metric === "exact_matches_count") && !Number.isInteger(bb.min_margin)) {
      refuse(`V7: baseline_bar.min_margin must be an integer for count metric ${bb.metric}`);
    }
    if ((bb.metric === "false_rechecks_rate_over_key_keep" || bb.metric === "exact_match_rate") && bb.min_margin > 1) {
      refuse(`V7: baseline_bar.min_margin must be <= 1 for rate metric ${bb.metric}`);
    }
  }

  const r = values.roles;
  const roleNames = [
    "suggester_family",
    "builder_family",
    "manifest_builder_family",
    "key_author_family",
    "m1_reviewer_family",
    "m2_runner_family",
    "m2_reviewer_family",
    // Relay #35: the registration form's two role keys (relay #33 decision 7; form commit 36ef759,
    // research/open-work/drafts/withdrawn-evidence-001.values-addendum.json). Required, no default (V7).
    "case_author_family",
    "rubric_author_family",
  ];
  for (const k of roleNames) {
    if (typeof r[k] !== "string") refuse(`V7: roles.${k} must be a string family name`);
    if (!r[k].trim()) refuse(`V7: roles.${k} must be non-empty`);
  }
  if (r.builder_family === r.suggester_family) {
    refuse("WE-CL11/Draft §10: builder_family must differ from suggester_family");
  }
  if (r.manifest_builder_family === r.suggester_family) {
    refuse("WE-CL11/Draft §10: manifest_builder_family must differ from suggester_family");
  }
  if (r.key_author_family === r.builder_family || r.key_author_family === r.manifest_builder_family) {
    refuse("WE-CL11/Draft §10: key_author_family must differ from builder_family and manifest_builder_family");
  }
  if (!r.allow_openai_key_author && r.key_author_family === r.suggester_family) {
    refuse("WE-CL11: key_author_family cannot be suggester_family when allow_openai_key_author=false");
  }
  if ([r.suggester_family, r.builder_family, r.manifest_builder_family, r.key_author_family].includes(r.m1_reviewer_family)) {
    refuse("WE-CL11: m1_reviewer_family is barred from reviewing (overlaps suggester/builder/manifest_builder/key_author)");
  }
  if ([r.suggester_family, r.builder_family, r.manifest_builder_family, r.key_author_family, r.m2_runner_family].includes(r.m2_reviewer_family)) {
    refuse("WE-CL11: m2_reviewer_family is barred from reviewing (overlaps suggester/builder/manifest_builder/key_author/m2_runner)");
  }
  if (r.require_distinct_m1_m2_reviewers && r.m1_reviewer_family === r.m2_reviewer_family) {
    refuse("WE-CL11: m1_reviewer_family and m2_reviewer_family must be distinct when require_distinct_m1_m2_reviewers=true");
  }

  const d = values.deadlines;
  const d1 = requireUtc(d.m1_freeze_deadline, "deadlines.m1_freeze_deadline");
  const d2 = requireUtc(d.m2_run_deadline, "deadlines.m2_run_deadline");
  const d3 = requireUtc(d.m2_rerun_deadline, "deadlines.m2_rerun_deadline");
  const d4 = requireUtc(d.m2_final_review_deadline, "deadlines.m2_final_review_deadline");
  if (!(decidedMs <= d1 && d1 <= d2 && d2 <= d3 && d3 <= d4)) {
    refuse("V5: deadlines must satisfy decided_at <= m1_freeze <= m2_run <= m2_rerun <= m2_final_review");
  }

  if (!values.m2_crediting.verifier_id.trim()) refuse("V7: m2_crediting.verifier_id must be non-empty");
  return { values, values_sha256: sha256(valuesBytes), decidedMs };
}

// Identity key for a public/pinned evidence record pointer.
function refKey(rec) {
  return `${rec.kind}\0${rec.ref}`;
}

function refFullKey(rec) {
  return `${rec.kind}\0${rec.ref}\0${rec.commit ?? ""}`;
}

function addReason(reasons, code, detail) {
  reasons.push({ code, detail });
}

// Core graph & support analysis shared by validateM1, runTool, and scoreRun.
function analyzeCasesAndManifest({ casesObj, casesSha, manifestObj, values }) {
  const reasons = [];

  if (manifestObj.benchmark_id !== casesObj.benchmark_id) {
    addReason(reasons, "PIN_MISMATCH", `manifest benchmark_id=${manifestObj.benchmark_id} != cases benchmark_id=${casesObj.benchmark_id}`);
  }
  if (manifestObj.cases_sha256 !== casesSha) {
    addReason(reasons, "PIN_MISMATCH", `manifest.cases_sha256=${manifestObj.cases_sha256} != actual ${casesSha}`);
  }
  if (manifestObj.rubric_sha256 !== casesObj.rubric_sha256) {
    addReason(reasons, "PIN_MISMATCH", `manifest.rubric_sha256 != cases.rubric_sha256`);
  }
  if (manifestObj.author_family !== values.roles.manifest_builder_family) {
    addReason(reasons, "ROLE_MISMATCH", `manifest.author_family=${manifestObj.author_family} != roles.manifest_builder_family=${values.roles.manifest_builder_family}`);
  }

  const casesFreezeCheck = parseUtcStrict(casesObj.frozen_at, "cases.frozen_at");
  const manifestSealedCheck = parseUtcStrict(manifestObj.sealed_at, "manifest.sealed_at");
  if (!casesFreezeCheck.ok) addReason(reasons, "INVALID_TIMESTAMP", casesFreezeCheck.message);
  if (!manifestSealedCheck.ok) addReason(reasons, "INVALID_TIMESTAMP", manifestSealedCheck.message);
  if (casesFreezeCheck.ok && manifestSealedCheck.ok && casesFreezeCheck.ms >= manifestSealedCheck.ms) {
    addReason(reasons, "TIME_ORDER_VIOLATION", "cases.frozen_at must precede manifest.sealed_at (WE-CL15)");
  }

  // Check duplicate case_ids in cases and manifest.
  const caseById = new Map();
  for (const c of casesObj.cases) {
    if (caseById.has(c.case_id)) {
      addReason(reasons, "DUPLICATE_CASE_ID", `cases: duplicate case_id ${c.case_id}`);
    } else {
      caseById.set(c.case_id, c);
    }
  }
  const manifestCaseById = new Map();
  for (const mc of manifestObj.cases) {
    if (manifestCaseById.has(mc.case_id)) {
      addReason(reasons, "DUPLICATE_CASE_ID", `manifest: duplicate case_id ${mc.case_id}`);
    } else {
      manifestCaseById.set(mc.case_id, mc);
    }
  }

  // Policy checks (constructed share, strata, constructed author independence).
  const totalCases = caseById.size;
  let constructedCount = 0;
  const stratumCounts = { multi_hop: 0, independent_support: 0, citation_only: 0 };
  for (const c of caseById.values()) {
    if (c.origin === "constructed") {
      constructedCount++;
      if (!c.constructed_commit || !HEX40.test(c.constructed_commit)) {
        addReason(reasons, "MISSING_CONSTRUCTED_COMMIT", `case ${c.case_id}: constructed case must pin constructed_commit (WE-CL15)`);
      }
      if (!c.constructed_author_family) {
        addReason(reasons, "MISSING_CONSTRUCTED_AUTHOR", `case ${c.case_id}: constructed case must name constructed_author_family`);
      } else {
        if (c.constructed_author_family === manifestObj.author_family) {
          addReason(reasons, "CONSTRUCTED_AUTHOR_CONFLICT", `case ${c.case_id}: constructed case authored by manifest builder ${manifestObj.author_family} (WE-CL15)`);
        }
        if (
          c.constructed_author_family === values.roles.m1_reviewer_family ||
          c.constructed_author_family === values.roles.m2_reviewer_family
        ) {
          addReason(reasons, "CONSTRUCTED_AUTHOR_CONFLICT", `case ${c.case_id}: constructed author ${c.constructed_author_family} cannot also review M1/M2 (WE-CL11)`);
        }
      }
    }
  }
  // Relay #35: the form's Assignments item names "the case authors (including any constructed-case author)" as
  // one role, roles.case_author_family. When the frozen slice holds a constructed case, that role includes a
  // constructed-case author, so the two bars the form states for a constructed-case author apply to it:
  // WE-CL15 (not authored by the manifest builder) and WE-CL11 (barred from reviewing M1 and M2).
  // The form states no family bar for case authors of public-record cases, nor for the rubric author.
  if (constructedCount > 0) {
    const caf = values.roles.case_author_family;
    if (caf === manifestObj.author_family || caf === values.roles.manifest_builder_family) {
      addReason(reasons, "CASE_AUTHOR_CONFLICT", `roles.case_author_family=${caf} is the manifest builder, and the slice holds constructed cases (WE-CL15)`);
    }
    if (caf === values.roles.m1_reviewer_family || caf === values.roles.m2_reviewer_family) {
      addReason(reasons, "CASE_AUTHOR_CONFLICT", `roles.case_author_family=${caf} cannot also review M1/M2, and the slice holds constructed cases (WE-CL11)`);
    }
  }
  const constructedShare = totalCases > 0 ? constructedCount / totalCases : 0;
  if (values.case_source_policy.mode === "public_only" && constructedCount > 0) {
    addReason(reasons, "SOURCE_POLICY_VIOLATION", "case_source_policy is public_only but constructed cases were provided");
  }
  if (values.case_source_policy.mode === "constructed_only" && constructedCount !== totalCases) {
    addReason(reasons, "SOURCE_POLICY_VIOLATION", "case_source_policy is constructed_only but public_record cases were provided");
  }
  if (constructedShare > values.case_source_policy.max_constructed_share + 1e-12) {
    addReason(reasons, "SOURCE_POLICY_VIOLATION", `constructed share ${constructedShare} exceeds max_constructed_share ${values.case_source_policy.max_constructed_share}`);
  }

  const caseAnalyses = [];
  let includedCasesCount = 0;
  let excludedCasesWeCl15Count = 0;
  let totalTargetPairs = 0;
  let scoredPairsCount = 0;
  let excludedPairsWeCl14Count = 0;
  let excludedPairsWeCl15Count = 0;
  let unscoredCount = 0;

  const sortedCaseIds = [...caseById.keys()].sort(asciiCompare);
  for (const caseId of sortedCaseIds) {
    const c = caseById.get(caseId);

    // Validate claims inside case for duplicate claim_ids and duplicate withdrawn IDs.
    const claimMap = new Map();
    const rootClaims = new Set();
    const targetClaims = new Set();
    for (const cl of c.claims) {
      if (claimMap.has(cl.claim_id)) {
        addReason(reasons, "DUPLICATE_CLAIM_ID", `case ${caseId}: duplicate claim_id ${cl.claim_id}`);
      } else {
        claimMap.set(cl.claim_id, cl);
        if (cl.role === "root") rootClaims.add(cl.claim_id);
        else targetClaims.add(cl.claim_id);
      }
    }
    const withdrawnSet = new Set();
    for (const w of c.withdrawn) {
      if (withdrawnSet.has(w)) {
        addReason(reasons, "DUPLICATE_WITHDRAWN_ID", `case ${caseId}: duplicate withdrawn id ${w}`);
      } else if (!claimMap.has(w)) {
        addReason(reasons, "UNKNOWN_WITHDRAWN_ID", `case ${caseId}: withdrawn id ${w} does not exist in case graph (WE-CL8)`);
      }
      withdrawnSet.add(w);
    }

    const nonWithdrawnTargets = [...targetClaims].filter((tid) => !withdrawnSet.has(tid)).sort(asciiCompare);
    const withdrawnTargets = [...targetClaims].filter((tid) => withdrawnSet.has(tid)).sort(asciiCompare);

    // Check WE-CL15 disjoint non-empty evidence sets.
    const mRefs = c.manifest_evidence_refs || [];
    const kRefs = c.key_evidence_refs || [];
    const mRefSet = new Map(mRefs.map((r) => [refKey(r), refFullKey(r)]));
    const kRefSet = new Map(kRefs.map((r) => [refKey(r), refFullKey(r)]));

    const isMissingRefs = mRefs.length === 0 || kRefs.length === 0;
    const isExcludedWeCl15 = c.excluded_at_m1 === true || isMissingRefs;

    if (isExcludedWeCl15) {
      excludedCasesWeCl15Count++;
      excludedPairsWeCl15Count += nonWithdrawnTargets.length;
      totalTargetPairs += nonWithdrawnTargets.length;
      if (manifestCaseById.has(caseId)) {
        // Manifest should omit WE-CL15 M1-excluded cases; if included anyway, check overlap or accept clean omission.
        const mc = manifestCaseById.get(caseId);
        if (Object.keys(mc.targets || {}).length > 0 && c.excluded_at_m1 === true) {
          addReason(reasons, "MANIFEST_INCLUDED_M1_EXCLUDED_CASE", `case ${caseId}: manifest provided target entries for WE-CL15 M1-excluded case`);
        }
      }
      caseAnalyses.push({
        case_id: caseId,
        excluded_we_cl15: true,
        stratum: c.stratum,
        nonWithdrawnTargets,
        withdrawnTargets,
        withdrawnSet,
        rootClaims,
        targetClaims,
        targetStates: new Map(
          nonWithdrawnTargets.map((tid) => [
            tid,
            {
              status: "excluded_we_cl15",
              tool_label: null,
              baseline_label: null,
              surviving_support_sets: [],
              cause_of_loss: [],
              detail: c.exclusion_reason || "no_disjoint_evidence_records",
            },
          ])
        ),
      });
      continue;
    }

    // Included case: check strict disjointness between manifest_evidence_refs and key_evidence_refs (WE-CL15).
    for (const rk of mRefSet.keys()) {
      if (kRefSet.has(rk)) {
        addReason(reasons, "EVIDENCE_DISJOINTNESS_VIOLATION", `case ${caseId}: overlapping manifest and key evidence ref ${rk.replace("\0", ":")} (WE-CL15)`);
      }
    }

    includedCasesCount++;
    if (c.stratum === "multi_hop") stratumCounts.multi_hop++;
    else if (c.stratum === "independent_support") stratumCounts.independent_support++;
    else if (c.stratum === "citation_only") stratumCounts.citation_only++;
    else if (c.stratum === "mixed") {
      // Mixed contributes to independent review coverage only when explicit sub-cases exist; do not inflate single strata.
    }

    const mc = manifestCaseById.get(caseId);
    if (!mc) {
      addReason(reasons, "MANIFEST_MISSING_CASE", `manifest is missing included case ${caseId} (V3)`);
      caseAnalyses.push({
        case_id: caseId,
        excluded_we_cl15: false,
        stratum: c.stratum,
        nonWithdrawnTargets,
        withdrawnTargets,
        withdrawnSet,
        rootClaims,
        targetClaims,
        targetStates: new Map(),
      });
      continue;
    }

    // Check WE-CL8(i): roots and targets disjoint, duplicate roots, exact match to case claims.
    const mRootSet = new Set();
    for (const rId of mc.roots) {
      if (mRootSet.has(rId)) addReason(reasons, "DUPLICATE_CLAIM_ID", `manifest case ${caseId}: duplicate root ${rId}`);
      mRootSet.add(rId);
    }
    const mTargetIds = Object.keys(mc.targets || {}).sort(asciiCompare);
    const mTargetSet = new Set(mTargetIds);

    for (const rId of mRootSet) {
      if (mTargetSet.has(rId)) {
        addReason(reasons, "ROOT_TARGET_OVERLAP", `manifest case ${caseId}: claim ${rId} is both a root and a target (WE-CL8)`);
      }
      if (!rootClaims.has(rId)) {
        addReason(reasons, "CLAIM_ROLE_MISMATCH", `manifest case ${caseId}: root ${rId} is not declared as root in cases (V3)`);
      }
    }
    for (const rId of rootClaims) {
      if (!mRootSet.has(rId)) {
        addReason(reasons, "CLAIM_MISSING_FROM_MANIFEST", `manifest case ${caseId}: root ${rId} missing from manifest.roots (V3)`);
      }
    }
    for (const tId of mTargetIds) {
      if (!targetClaims.has(tId)) {
        addReason(reasons, "CLAIM_ROLE_MISMATCH", `manifest case ${caseId}: target ${tId} is not declared as target in cases (V3)`);
      }
    }
    for (const tId of targetClaims) {
      if (!mTargetSet.has(tId)) {
        addReason(reasons, "CLAIM_MISSING_FROM_MANIFEST", `manifest case ${caseId}: target ${tId} missing from manifest.targets (V3)`);
      }
    }

    const allManifestNodes = new Set([...mRootSet, ...mTargetSet]);
    let caseStructuralError = false;

    // 1. Dangling edges FIRST (WE-CL14 & WE-CL4, fixes KA-F2), plus empty support sets & duplicate support members.
    for (const tId of mTargetIds) {
      const spec = mc.targets[tId];
      spec.support_sets.forEach((ss, idx) => {
        if (ss.length === 0) {
          addReason(reasons, "EMPTY_SUPPORT_SET", `case ${caseId}: target ${tId} has empty support set at index ${idx} (WE-CL8)`);
          caseStructuralError = true;
        }
        const seenMembers = new Set();
        for (const m of ss) {
          if (seenMembers.has(m.evidence)) {
            addReason(reasons, "DUPLICATE_SUPPORT_MEMBER", `case ${caseId}: target ${tId} support_sets[${idx}] repeats ${m.evidence}`);
          }
          seenMembers.add(m.evidence);
          if (!allManifestNodes.has(m.evidence)) {
            addReason(reasons, "DANGLING_EDGE", `case ${caseId}: target ${tId} support link references absent node ${m.evidence} (WE-CL14/WE-CL4)`);
            caseStructuralError = true;
          }
        }
      });
      for (const m of spec.citation_only) {
        if (!allManifestNodes.has(m.evidence)) {
          addReason(reasons, "DANGLING_EDGE", `case ${caseId}: target ${tId} citation_only link references absent node ${m.evidence} (WE-CL14/WE-CL4)`);
          caseStructuralError = true;
        }
      }
      for (const m of spec.unresolvable_links) {
        if (!allManifestNodes.has(m.evidence)) {
          addReason(reasons, "DANGLING_EDGE", `case ${caseId}: target ${tId} unresolvable_links references absent node ${m.evidence} (WE-CL14/WE-CL4)`);
          caseStructuralError = true;
        }
      }
    }

    // 2. Cycle detection on supports edges ONLY (WE-CL8(i): citation_only cycles permitted).
    const supportsDeps = new Map();
    for (const tId of mTargetIds) {
      const deps = new Set();
      for (const ss of mc.targets[tId].support_sets) {
        for (const m of ss) deps.add(m.evidence);
      }
      supportsDeps.set(tId, [...deps].sort(asciiCompare));
    }
    const visitColor = new Map(); // 0=unvisited, 1=visiting, 2=done
    const dfsSupports = (node) => {
      const st = visitColor.get(node) || 0;
      if (st === 1) return true;
      if (st === 2) return false;
      visitColor.set(node, 1);
      for (const dep of supportsDeps.get(node) || []) {
        if (mTargetSet.has(dep) && dfsSupports(dep)) return true;
      }
      visitColor.set(node, 2);
      return false;
    };
    for (const tId of mTargetIds) {
      if ((visitColor.get(tId) || 0) === 0 && dfsSupports(tId)) {
        addReason(reasons, "SUPPORTS_CYCLE", `case ${caseId}: cycle detected in supports graph involving ${tId} (WE-CL8/WE-CL4)`);
        caseStructuralError = true;
        break;
      }
    }

    // 3. Validate backed record pointers belong strictly to case.manifest_evidence_refs (WE-CL15),
    // and collect direct WE-CL14 exclusions (present node, record === null).
    const excludedWeCl14 = new Map(); // targetId -> detail
    for (const tId of mTargetIds) {
      const spec = mc.targets[tId];
      const allLinks = [
        ...spec.support_sets.flat(),
        ...spec.citation_only,
        ...spec.unresolvable_links,
      ];
      for (const m of allLinks) {
        if (m.record === null) {
          if (!excludedWeCl14.has(tId)) {
            excludedWeCl14.set(tId, `unresolvable_link:${m.evidence}`);
          }
        } else {
          const rk = refKey(m.record);
          const rfk = refFullKey(m.record);
          if (kRefSet.has(rk)) {
            addReason(reasons, "EVIDENCE_DISJOINTNESS_VIOLATION", `case ${caseId}: manifest target ${tId} cites key evidence ref ${rk.replace("\0", ":")} (WE-CL15)`);
          } else if (!mRefSet.has(rk) || mRefSet.get(rk) !== rfk) {
            addReason(reasons, "MANIFEST_UNPINNED_RECORD", `case ${caseId}: manifest target ${tId} cites unpinned record ${rk.replace("\0", ":")} not in manifest_evidence_refs`);
          }
        }
      }
    }

    // 4. Propagate WE-CL14 exclusion transitively along supports (fixes WE-R40-F1).
    let changedEx = true;
    while (changedEx) {
      changedEx = false;
      for (const tId of mTargetIds) {
        if (excludedWeCl14.has(tId)) continue;
        for (const dep of supportsDeps.get(tId) || []) {
          if (excludedWeCl14.has(dep)) {
            excludedWeCl14.set(tId, `upstream_excluded:${dep}`);
            changedEx = true;
            break;
          }
        }
      }
    }

    // Check any unexpected extra case in manifest will be checked outside loop; compute support if no cycle/missing-node blocks fixpoint.
    const preRefuted = new Set(
      c.claims.filter((cl) => cl.pre_withdrawal_status === "refuted").map((cl) => cl.claim_id)
    );

    const computeActive = (removedSet) => {
      const live = new Set();
      for (const rId of mRootSet) {
        if (!removedSet.has(rId) && !preRefuted.has(rId)) live.add(rId);
      }
      let grew = true;
      while (grew) {
        grew = false;
        for (const tId of mTargetIds) {
          if (live.has(tId) || removedSet.has(tId) || preRefuted.has(tId) || excludedWeCl14.has(tId)) continue;
          const sets = mc.targets[tId]?.support_sets || [];
          if (sets.some((ss) => ss.length > 0 && ss.every((m) => live.has(m.evidence)))) {
            live.add(tId);
            grew = true;
          }
        }
      }
      return live;
    };

    const beforeActive = caseStructuralError ? new Set() : computeActive(new Set());
    const afterActive = caseStructuralError ? new Set() : computeActive(withdrawnSet);

    // 5. All-citations baseline BFS along supports U citation_only (distance >= 1 from withdrawn, WE-CL8(iii)).
    const forwardGraph = new Map();
    const addForwardEdge = (src, dst) => {
      if (!forwardGraph.has(src)) forwardGraph.set(src, new Set());
      forwardGraph.get(src).add(dst);
    };
    for (const tId of mTargetIds) {
      const spec = mc.targets[tId];
      for (const ss of spec.support_sets) {
        for (const m of ss) addForwardEdge(m.evidence, tId);
      }
      for (const m of spec.citation_only) addForwardEdge(m.evidence, tId);
    }
    const baselineReachable = new Set();
    const queue = [];
    for (const w of withdrawnSet) {
      for (const nxt of forwardGraph.get(w) || []) {
        if (!baselineReachable.has(nxt)) {
          baselineReachable.add(nxt);
          queue.push(nxt);
        }
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      for (const nxt of forwardGraph.get(cur) || []) {
        if (!baselineReachable.has(nxt)) {
          baselineReachable.add(nxt);
          queue.push(nxt);
        }
      }
    }

    const targetStates = new Map();
    for (const tId of nonWithdrawnTargets) {
      totalTargetPairs++;
      if (excludedWeCl14.has(tId)) {
        excludedPairsWeCl14Count++;
        targetStates.set(tId, {
          status: "excluded_we_cl14",
          tool_label: null,
          baseline_label: null,
          surviving_support_sets: [],
          cause_of_loss: [],
          detail: excludedWeCl14.get(tId),
        });
        continue;
      }
      if (!beforeActive.has(tId)) {
        unscoredCount++;
        targetStates.set(tId, {
          status: "unscored_not_previously_supported",
          tool_label: null,
          baseline_label: null,
          surviving_support_sets: [],
          cause_of_loss: [],
          detail: "no_intact_pre_withdrawal_support_set",
        });
        continue;
      }

      scoredPairsCount++;
      const label = afterActive.has(tId) ? "KEEP" : "RECHECK";
      const baseLabel = baselineReachable.has(tId) ? "RECHECK" : "KEEP";
      const sets = mc.targets[tId]?.support_sets || [];
      const surviving = [];
      const causeOfLoss = [];
      if (label === "KEEP") {
        for (const ss of sets) {
          if (ss.every((m) => afterActive.has(m.evidence))) {
            surviving.push(ss.map((m) => m.evidence));
          }
        }
      } else {
        sets.forEach((ss, setIndex) => {
          const lostMembers = [];
          for (const m of ss) {
            if (!afterActive.has(m.evidence)) {
              const r = withdrawnSet.has(m.evidence)
                ? "directly_withdrawn"
                : preRefuted.has(m.evidence)
                  ? "pre_refuted"
                  : "upstream_lost";
              lostMembers.push({ claim_id: m.evidence, reason: r });
            }
          }
          if (lostMembers.length > 0) {
            causeOfLoss.push({ set_index: setIndex, lost_members: lostMembers });
          }
        });
      }

      targetStates.set(tId, {
        status: "scored",
        tool_label: label,
        baseline_label: baseLabel,
        surviving_support_sets: surviving,
        cause_of_loss: causeOfLoss,
        detail: label === "KEEP" ? `surviving_sets=${surviving.length}` : "all_support_sets_lost",
      });
    }

    caseAnalyses.push({
      case_id: caseId,
      excluded_we_cl15: false,
      stratum: c.stratum,
      nonWithdrawnTargets,
      withdrawnTargets,
      withdrawnSet,
      rootClaims,
      targetClaims,
      targetStates,
    });
  }

  for (const mCaseId of manifestCaseById.keys()) {
    if (!caseById.has(mCaseId)) {
      addReason(reasons, "MANIFEST_EXTRA_CASE", `manifest contains unknown case_id ${mCaseId} (V3)`);
    }
  }

  // Check minimum stratum counts against included cases.
  for (const [st, need] of Object.entries(values.min_stratum_counts)) {
    if ((stratumCounts[st] || 0) < need) {
      addReason(reasons, "STRATUM_MIN_NOT_MET", `stratum ${st} has ${stratumCounts[st] || 0} included cases, requires ${need}`);
    }
  }

  const excludedPairsTotal = excludedPairsWeCl14Count + excludedPairsWeCl15Count;
  const exclusionShare = totalTargetPairs > 0 ? excludedPairsTotal / totalTargetPairs : null;

  return {
    reasons,
    caseById,
    manifestCaseById,
    caseAnalyses,
    counts: {
      total_cases: totalCases,
      included_cases: includedCasesCount,
      excluded_cases_we_cl15: excludedCasesWeCl15Count,
      total_target_pairs: totalTargetPairs,
      scored_pairs: scoredPairsCount,
      excluded_pairs: excludedPairsTotal,
      excluded_pairs_we_cl14: excludedPairsWeCl14Count,
      excluded_pairs_we_cl15: excludedPairsWeCl15Count,
      unscored_not_previously_supported: unscoredCount,
    },
    exclusionShare,
    stratumCounts,
    constructedCount,
  };
}

// Validate M1 freeze before M2 runs (WE-CL10 guard against doomed manifest-only bars).
export function validateM1({ casesBytes, manifestBytes, valuesBytes, testOnly = false }) {
  const { values } = validateValues(valuesBytes, { testOnly });
  const casesObj = strictParseOrRefuse(casesBytes, "cases");
  const manifestObj = strictParseOrRefuse(manifestBytes, "manifest");
  checkTestOnlyIsolation(casesObj, "cases", testOnly);
  checkTestOnlyIsolation(manifestObj, "manifest", testOnly);

  const errors = [
    ...validateSchema(SCHEMAS.case, casesObj).map((e) => `cases schema: ${e}`),
    ...validateSchema(SCHEMAS.manifest, manifestObj).map((e) => `manifest schema: ${e}`),
  ];

  const casesSha = sha256(casesBytes);
  const analysis = analyzeCasesAndManifest({ casesObj, casesSha, manifestObj, values });
  for (const r of analysis.reasons) errors.push(`${r.code}: ${r.detail}`);

  if (analysis.counts.scored_pairs === 0) {
    errors.push("ZERO_SCORED_PAIRS: slice produces 0 scored pairs (WE-CL4/WE-CL15)");
  }

  if (values.exclusion_bound.enforce_inconclusive && analysis.exclusionShare !== null) {
    if (analysis.exclusionShare > values.exclusion_bound.max_exclusion_share + 1e-12) {
      errors.push(
        `EXCLUSION_SHARE_EXCEEDED: exclusion_share=${analysis.exclusionShare} > max_exclusion_share=${values.exclusion_bound.max_exclusion_share} (WE-CL10)`
      );
    }
  }

  // WE-CL10: Refuse freezing a slice already doomed to fail a manifest-fixed coverage bar.
  const covFormula = values.coverage_bar.formula;
  const covMin = values.coverage_bar.min;
  if (covFormula !== "exact_match_over_scored") {
    const { scored_pairs, total_target_pairs, excluded_pairs } = analysis.counts;
    const nonExcluded = total_target_pairs - excluded_pairs;
    let manifestCov = null;
    if (covFormula === "scored_over_total_targets" && total_target_pairs > 0) {
      manifestCov = scored_pairs / total_target_pairs;
    } else if (covFormula === "non_excluded_over_total_targets" && total_target_pairs > 0) {
      manifestCov = nonExcluded / total_target_pairs;
    } else if (covFormula === "scored_over_non_excluded" && nonExcluded > 0) {
      manifestCov = scored_pairs / nonExcluded;
    }
    if (manifestCov !== null && manifestCov + 1e-12 < covMin) {
      errors.push(
        `MANIFEST_DOOMED_COVERAGE: manifest-fixed ${covFormula}=${manifestCov} < coverage_bar.min=${covMin} (WE-CL10)`
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    counts: analysis.counts,
    exclusion_share: analysis.exclusionShare,
    cases_sha256: casesSha,
    manifest_sha256: sha256(manifestBytes),
  };
}

// Deterministic tool execution: never reads key, omits all non-scored pairs (WE-CL3, WE-CL9, N5).
export function runTool({ casesBytes, manifestBytes, valuesBytes, testOnly = false }) {
  const { values } = validateValues(valuesBytes, { testOnly });
  const casesObj = strictParseOrRefuse(casesBytes, "cases");
  const manifestObj = strictParseOrRefuse(manifestBytes, "manifest");
  checkTestOnlyIsolation(casesObj, "cases", testOnly);
  checkTestOnlyIsolation(manifestObj, "manifest", testOnly);

  const schemaErrors = [
    ...validateSchema(SCHEMAS.case, casesObj),
    ...validateSchema(SCHEMAS.manifest, manifestObj),
  ];
  if (schemaErrors.length > 0) {
    refuse(`schema validation failed: ${schemaErrors.slice(0, 5).join("; ")}`);
  }

  const casesSha = sha256(casesBytes);
  const manifestSha = sha256(manifestBytes);
  const analysis = analyzeCasesAndManifest({ casesObj, casesSha, manifestObj, values });

  // Ignore policy/stratum-only warnings during pure tool graph execution; refuse structural/pin/graph errors.
  const structuralErrors = analysis.reasons.filter(
    (r) => !["STRATUM_MIN_NOT_MET", "SOURCE_POLICY_VIOLATION"].includes(r.code)
  );
  if (structuralErrors.length > 0) {
    refuse(`${structuralErrors[0].code}: ${structuralErrors[0].detail}`);
  }

  const outCases = [];
  for (const ca of analysis.caseAnalyses) {
    if (ca.excluded_we_cl15) continue;
    const labels = {};
    const diagnostics = {};
    const omittedTargets = [];

    for (const wt of ca.withdrawnTargets) {
      omittedTargets.push({
        claim_id: wt,
        reason: "withdrawn_target",
        detail: "excluded from scored targets by WE-CL8(ii)",
      });
    }

    for (const tid of ca.nonWithdrawnTargets) {
      const st = ca.targetStates.get(tid);
      if (st.status === "scored") {
        labels[tid] = st.tool_label;
        diagnostics[tid] = {
          status: st.tool_label,
          surviving_support_sets: st.surviving_support_sets,
          cause_of_loss: st.cause_of_loss,
        };
      } else {
        omittedTargets.push({
          claim_id: tid,
          reason: st.status,
          detail: st.detail,
        });
      }
    }

    outCases.push({
      case_id: ca.case_id,
      labels,
      diagnostics,
      omitted_targets: omittedTargets,
    });
  }

  const output = {
    schema: "withdrawn-evidence-tool-output/1",
    instrument_version: INSTRUMENT_VERSION,
    instrument_sha256: INSTRUMENT_SHA256,
    test_only: Boolean(testOnly),
    benchmark_id: casesObj.benchmark_id,
    cases_sha256: casesSha,
    manifest_sha256: manifestSha,
    cases: outCases,
  };

  const outErrors = validateSchema(SCHEMAS.toolOutput, output);
  if (outErrors.length > 0) refuse(`internal tool output invalid: ${outErrors.join("; ")}`);
  return output;
}

// Compute bar metric and guard against 0/0 (WE-CL10).
function evalRateOrCount({ formula, numerator, denominator, reasonName, reasons }) {
  if (formula === "count") {
    return numerator;
  }
  if (denominator === 0) {
    addReason(reasons, "ZERO_DENOMINATOR", `${reasonName}: formula ${formula} divides ${numerator}/0 (WE-CL10)`);
    return null;
  }
  return numerator / denominator;
}

// Scorer and verifier entrypoint (V1-V8, WE-CL1-WE-CL15).
export function scoreRun({
  casesBytes,
  manifestBytes,
  keyBytes,
  valuesBytes,
  sealingBytes,
  toolOutputBytes = null,
  expectedPins = null,
  executedAt,
  testOnly = false,
}) {
  const { values, values_sha256: valuesSha, decidedMs } = validateValues(valuesBytes, { testOnly });
  const executedCheck = parseUtcStrict(executedAt, "executed_at");
  if (!executedCheck.ok) refuse(executedCheck.message);
  if (executedCheck.ms < decidedMs) {
    refuse(`V5: executed_at (${executedAt}) precedes values.decided_at (${values.decided_at})`);
  }

  const casesSha = sha256(casesBytes);
  const manifestSha = sha256(manifestBytes);
  const keySha = sha256(keyBytes);
  const sealingSha = sha256(sealingBytes);
  const toolSha = toolOutputBytes !== null ? sha256(toolOutputBytes) : null;

  const inconclusiveReasons = [];

  // V1: optional caller pin check against raw file hashes.
  if (expectedPins) {
    const checkExp = (name, actual) => {
      if (expectedPins[name] && expectedPins[name] !== actual) {
        addReason(inconclusiveReasons, "PIN_MISMATCH", `${name} expected ${expectedPins[name]}, got ${actual}`);
      }
    };
    checkExp("cases_sha256", casesSha);
    checkExp("manifest_sha256", manifestSha);
    checkExp("key_sha256", keySha);
    checkExp("values_sha256", valuesSha);
    checkExp("sealing_sha256", sealingSha);
    if (toolSha !== null) checkExp("tool_output_sha256", toolSha);
    if (expectedPins.instrument_sha256 && expectedPins.instrument_sha256 !== INSTRUMENT_SHA256) {
      addReason(inconclusiveReasons, "PIN_MISMATCH", `instrument_sha256 mismatch`);
    }
  }

  const pCases = strictParseJSON(casesBytes, "cases");
  const pManifest = strictParseJSON(manifestBytes, "manifest");
  const pKey = strictParseJSON(keyBytes, "key");
  const pSealing = strictParseJSON(sealingBytes, "sealing");
  const pTool = toolOutputBytes !== null ? strictParseJSON(toolOutputBytes, "tool_output") : { ok: true, value: null };

  for (const [label, pr] of [
    ["cases", pCases],
    ["manifest", pManifest],
    ["key", pKey],
    ["sealing", pSealing],
    ["tool_output", pTool],
  ]) {
    if (!pr.ok) {
      addReason(inconclusiveReasons, pr.code, pr.message);
    } else {
      // V4 must still throw Refusal even if other files are parsed cleanly.
      checkTestOnlyIsolation(pr.value, label, testOnly);
    }
  }

  const buildInconclusiveShell = ({
    benchmarkId = null,
    rubricSha = null,
    casesFrozenAt = null,
    manifestCommittedAt = null,
    keyCommittedAt = null,
    revealedAt = null,
    counts = null,
    metrics = null,
    perPairTable = [],
  } = {}) => {
    const sortedTable = [...perPairTable].sort(
      (a, b) => asciiCompare(a.case_id, b.case_id) || asciiCompare(a.claim_id, b.claim_id)
    );
    const tableSha = sha256(canonicalJSON(sortedTable));
    const base = {
      schema: "withdrawn-evidence-result/1",
      instrument_version: INSTRUMENT_VERSION,
      test_only: Boolean(testOnly),
      benchmark_id: benchmarkId,
      verdict: "INCONCLUSIVE",
      inconclusive_reasons: inconclusiveReasons,
      pins: {
        instrument_sha256: INSTRUMENT_SHA256,
        cases_sha256: casesSha,
        manifest_sha256: manifestSha,
        key_sha256: keySha,
        values_sha256: valuesSha,
        sealing_sha256: sealingSha,
        tool_output_sha256: toolSha,
        rubric_sha256: rubricSha,
      },
      timing: {
        decided_at: values.decided_at,
        cases_frozen_at: casesFrozenAt,
        manifest_committed_at: manifestCommittedAt,
        key_committed_at: keyCommittedAt,
        revealed_at: revealedAt,
        executed_at: executedAt,
      },
      counts,
      metrics,
      per_pair_table: sortedTable,
      table_sha256: tableSha,
    };
    return {
      ...base,
      result_sha256: sha256(canonicalJSON(base)),
    };
  };

  if (inconclusiveReasons.some((r) => r.code === "MALFORMED_JSON" || r.code === "DUPLICATE_KEY")) {
    return buildInconclusiveShell();
  }

  const casesObj = pCases.value;
  const manifestObj = pManifest.value;
  const keyObj = pKey.value;
  const sealingObj = pSealing.value;
  const toolObj = pTool.value;

  // Validate JSON schemas; schema failures on scored inputs become INCONCLUSIVE (WE-CL4, WE-AG-F1).
  const checkSchemaList = [
    ["cases", SCHEMAS.case, casesObj],
    ["manifest", SCHEMAS.manifest, manifestObj],
    ["key", SCHEMAS.key, keyObj],
    ["sealing", SCHEMAS.sealing, sealingObj],
  ];
  if (toolObj !== null) checkSchemaList.push(["tool_output", SCHEMAS.toolOutput, toolObj]);

  let fatalSchemaFailure = false;
  for (const [name, schema, obj] of checkSchemaList) {
    const errs = validateSchema(schema, obj);
    if (errs.length > 0) {
      // Classify invalid enum labels cleanly when possible.
      const labelErr = errs.find((e) => e.includes(".labels."));
      if (labelErr && (name === "key" || name === "tool_output")) {
        addReason(
          inconclusiveReasons,
          name === "key" ? "KEY_INVALID_LABEL" : "TOOL_INVALID_LABEL",
          `${name}: ${labelErr}`
        );
      } else {
        addReason(inconclusiveReasons, "SCHEMA_INVALID", `${name}: ${errs.slice(0, 3).join("; ")}`);
      }
      if (name === "cases" || name === "manifest" || name === "sealing") {
        fatalSchemaFailure = true;
      }
    }
  }

  const safeString = (x) => (typeof x === "string" ? x : null);
  if (fatalSchemaFailure) {
    return buildInconclusiveShell({
      benchmarkId: safeString(casesObj?.benchmark_id),
      rubricSha: safeString(casesObj?.rubric_sha256),
      casesFrozenAt: safeString(casesObj?.frozen_at),
      manifestCommittedAt: safeString(sealingObj?.manifest_committed_at),
      keyCommittedAt: safeString(sealingObj?.key_committed_at),
      revealedAt: safeString(sealingObj?.revealed_at),
    });
  }

  // V1/V5 sealing & key pin and timing checks (WE-CL2, WE-CL15).
  if (sealingObj.benchmark_id !== casesObj.benchmark_id) {
    addReason(inconclusiveReasons, "PIN_MISMATCH", `sealing.benchmark_id != cases.benchmark_id`);
  }
  if (sealingObj.manifest_commit_sha256 !== manifestSha) {
    addReason(inconclusiveReasons, "PIN_MISMATCH", `sealing.manifest_commit_sha256 != manifest_sha256`);
  }
  if (sealingObj.key_commit_sha256 !== keySha) {
    addReason(inconclusiveReasons, "PIN_MISMATCH", `sealing.key_commit_sha256 != key_sha256`);
  }
  if (keyObj.benchmark_id !== casesObj.benchmark_id) {
    addReason(inconclusiveReasons, "PIN_MISMATCH", `key.benchmark_id != cases.benchmark_id`);
  }
  if (keyObj.cases_sha256 !== casesSha) {
    addReason(inconclusiveReasons, "PIN_MISMATCH", `key.cases_sha256 != cases_sha256`);
  }
  if (keyObj.rubric_sha256 !== casesObj.rubric_sha256) {
    addReason(inconclusiveReasons, "PIN_MISMATCH", `key.rubric_sha256 != cases.rubric_sha256`);
  }
  if (keyObj.author_family !== values.roles.key_author_family) {
    addReason(inconclusiveReasons, "ROLE_MISMATCH", `key.author_family=${keyObj.author_family} != roles.key_author_family=${values.roles.key_author_family}`);
  }
  if (expectedPins?.rubric_sha256 && expectedPins.rubric_sha256 !== casesObj.rubric_sha256) {
    addReason(inconclusiveReasons, "PIN_MISMATCH", `cases.rubric_sha256 != expected rubric_sha256`);
  }

  const tFrozen = parseUtcStrict(casesObj.frozen_at, "cases.frozen_at");
  const tKeySealed = parseUtcStrict(keyObj.sealed_at, "key.sealed_at");
  const tManCommit = parseUtcStrict(sealingObj.manifest_committed_at, "sealing.manifest_committed_at");
  const tKeyCommit = parseUtcStrict(sealingObj.key_committed_at, "sealing.key_committed_at");
  const tRevealed = parseUtcStrict(sealingObj.revealed_at, "sealing.revealed_at");

  for (const tr of [tFrozen, tKeySealed, tManCommit, tKeyCommit, tRevealed]) {
    if (!tr.ok) addReason(inconclusiveReasons, "INVALID_TIMESTAMP", tr.message);
  }
  if (tFrozen.ok && tKeySealed.ok && tFrozen.ms >= tKeySealed.ms) {
    addReason(inconclusiveReasons, "TIME_ORDER_VIOLATION", "cases.frozen_at must precede key.sealed_at (WE-CL15)");
  }
  if (tFrozen.ok && tManCommit.ok && tKeyCommit.ok && tRevealed.ok) {
    if (tManCommit.ms <= tFrozen.ms || tKeyCommit.ms <= tFrozen.ms) {
      addReason(inconclusiveReasons, "BLINDNESS_TIME_ORDER_VIOLATION", "manifest/key commits must follow cases.frozen_at (WE-CL15)");
    }
    if (tManCommit.ms > tRevealed.ms || tKeyCommit.ms > tRevealed.ms) {
      addReason(inconclusiveReasons, "BLINDNESS_TIME_ORDER_VIOLATION", "manifest and key must both be committed before revealed_at (WE-CL2/WE-CL15)");
    }
    if (tRevealed.ms > executedCheck.ms) {
      addReason(inconclusiveReasons, "TIME_ORDER_VIOLATION", "sealing.revealed_at cannot follow executed_at (V5)");
    }
  }

  if (toolObj !== null) {
    if (toolObj.benchmark_id !== casesObj.benchmark_id) {
      addReason(inconclusiveReasons, "PIN_MISMATCH", `tool_output.benchmark_id != cases.benchmark_id`);
    }
    if (toolObj.cases_sha256 !== casesSha) {
      addReason(inconclusiveReasons, "PIN_MISMATCH", `tool_output.cases_sha256 != cases_sha256`);
    }
    if (toolObj.manifest_sha256 !== manifestSha) {
      addReason(inconclusiveReasons, "PIN_MISMATCH", `tool_output.manifest_sha256 != manifest_sha256`);
    }
  }

  // Recompute cases & manifest from raw bytes (V2).
  const analysis = analyzeCasesAndManifest({ casesObj, casesSha, manifestObj, values });
  for (const r of analysis.reasons) inconclusiveReasons.push(r);

  // Map key cases & tool output cases, detecting duplicate case entries.
  const keyCaseMap = new Map();
  for (const kc of keyObj.cases) {
    if (keyCaseMap.has(kc.case_id)) {
      addReason(inconclusiveReasons, "DUPLICATE_CASE_ID", `key: duplicate case_id ${kc.case_id}`);
    } else {
      keyCaseMap.set(kc.case_id, kc);
    }
  }
  const toolCaseMap = new Map();
  if (toolObj !== null) {
    for (const tc of toolObj.cases) {
      if (toolCaseMap.has(tc.case_id)) {
        addReason(inconclusiveReasons, "DUPLICATE_CASE_ID", `tool_output: duplicate case_id ${tc.case_id}`);
      } else {
        toolCaseMap.set(tc.case_id, tc);
      }
    }
  }

  for (const kcId of keyCaseMap.keys()) {
    if (!analysis.caseById.has(kcId)) {
      addReason(inconclusiveReasons, "KEY_UNKNOWN_CASE", `key contains unknown case_id ${kcId}`);
    }
  }
  if (toolObj !== null) {
    for (const tcId of toolCaseMap.keys()) {
      if (!analysis.caseById.has(tcId)) {
        addReason(inconclusiveReasons, "TOOL_UNKNOWN_CASE", `tool_output contains unknown case_id ${tcId}`);
      }
    }
  }

  let exactMatches = 0;
  let missedRechecks = 0;
  let falseRechecks = 0;
  let keyRechecks = 0;
  let keyKeeps = 0;
  let baselineExactMatches = 0;
  let baselineMissedRechecks = 0;
  let baselineFalseRechecks = 0;
  const perPairTable = [];

  for (const ca of analysis.caseAnalyses) {
    const caseId = ca.case_id;
    const origCase = analysis.caseById.get(caseId);
    const kc = keyCaseMap.get(caseId);
    const tc = toolObj !== null ? toolCaseMap.get(caseId) : null;

    if (ca.excluded_we_cl15) {
      if (kc) {
        addReason(inconclusiveReasons, "KEY_LABELED_EXCLUDED_CASE", `case ${caseId}: key must omit WE-CL15 M1-excluded case`);
      }
      if (tc) {
        addReason(inconclusiveReasons, "TOOL_LABELED_EXCLUDED_CASE", `case ${caseId}: tool_output must omit WE-CL15 M1-excluded case`);
      }
      for (const tid of ca.nonWithdrawnTargets) {
        const st = ca.targetStates.get(tid);
        perPairTable.push({
          case_id: caseId,
          claim_id: tid,
          status: "excluded_we_cl15",
          tool_label: null,
          key_label: null,
          baseline_label: null,
          outcome: "excluded",
          detail: st.detail,
        });
      }
      continue;
    }

    // Included case: check key case presence and evidence_refs_used disjointness (WE-CL15).
    if (!kc) {
      addReason(inconclusiveReasons, "KEY_MISSING_CASE", `key is missing included case ${caseId}`);
    } else {
      const kAllowed = new Map(origCase.key_evidence_refs.map((r) => [refKey(r), refFullKey(r)]));
      const mForbidden = new Set(origCase.manifest_evidence_refs.map((r) => refKey(r)));
      if (!kc.evidence_refs_used || kc.evidence_refs_used.length === 0) {
        addReason(inconclusiveReasons, "KEY_NO_EVIDENCE_REF", `case ${caseId}: key must declare evidence_refs_used`);
      } else {
        for (const r of kc.evidence_refs_used) {
          const rk = refKey(r);
          const rfk = refFullKey(r);
          if (mForbidden.has(rk)) {
            addReason(inconclusiveReasons, "EVIDENCE_DISJOINTNESS_VIOLATION", `case ${caseId}: key used manifest evidence ref ${rk.replace("\0", ":")}`);
          } else if (!kAllowed.has(rk) || kAllowed.get(rk) !== rfk) {
            addReason(inconclusiveReasons, "KEY_UNPINNED_RECORD", `case ${caseId}: key used unpinned ref ${rk.replace("\0", ":")}`);
          }
        }
      }

      // Check unknown/extra/withdrawn claim IDs in key.labels (WE-CL9).
      const validKeyTargets = new Set(ca.nonWithdrawnTargets);
      for (const [cid, lbl] of Object.entries(kc.labels || {})) {
        if (!origCase.claims.some((cl) => cl.claim_id === cid)) {
          addReason(inconclusiveReasons, "KEY_UNKNOWN_CLAIM_ID", `case ${caseId}: key has unknown claim_id ${cid}`);
        } else if (ca.rootClaims.has(cid)) {
          addReason(inconclusiveReasons, "KEY_LABELED_ROOT", `case ${caseId}: key labeled root claim ${cid}`);
        } else if (ca.withdrawnSet.has(cid)) {
          addReason(inconclusiveReasons, "KEY_LABELED_WITHDRAWN_TARGET", `case ${caseId}: key labeled withdrawn target ${cid}`);
        } else if (!validKeyTargets.has(cid)) {
          addReason(inconclusiveReasons, "KEY_UNKNOWN_CLAIM_ID", `case ${caseId}: key has extra claim_id ${cid}`);
        }
        if (!VALID_LABELS.has(lbl)) {
          addReason(inconclusiveReasons, "KEY_INVALID_LABEL", `case ${caseId}: key label for ${cid} must be RECHECK or KEEP, got ${JSON.stringify(lbl)}`);
        }
      }
    }

    if (toolObj !== null) {
      if (!tc) {
        addReason(inconclusiveReasons, "TOOL_MISSING_CASE", `tool_output is missing included case ${caseId}`);
      } else {
        for (const [cid, lbl] of Object.entries(tc.labels || {})) {
          if (!VALID_LABELS.has(lbl)) {
            addReason(inconclusiveReasons, "TOOL_INVALID_LABEL", `case ${caseId}: tool label for ${cid} must be RECHECK or KEEP, got ${JSON.stringify(lbl)}`);
          }
          const st = ca.targetStates.get(cid);
          if (!st) {
            if (ca.withdrawnSet.has(cid)) {
              addReason(inconclusiveReasons, "TOOL_LABELED_WITHDRAWN_TARGET", `case ${caseId}: tool labeled withdrawn claim ${cid} (WE-CL8/WE-CL9)`);
            } else {
              addReason(inconclusiveReasons, "TOOL_UNKNOWN_CLAIM_ID", `case ${caseId}: tool has unknown claim_id ${cid} (WE-CL9)`);
            }
          } else if (st.status !== "scored") {
            addReason(inconclusiveReasons, "TOOL_LABELED_NON_SCORED_PAIR", `case ${caseId}: tool labeled non-scored target ${cid} (${st.status}) (WE-CL9/KA-F1)`);
          }
        }
      }
    }

    for (const tid of ca.nonWithdrawnTargets) {
      const st = ca.targetStates.get(tid);
      const rawKeyLbl = kc && Object.hasOwn(kc.labels || {}, tid) ? kc.labels[tid] : undefined;
      const keyLbl = VALID_LABELS.has(rawKeyLbl) ? rawKeyLbl : null;

      if (rawKeyLbl === undefined) {
        addReason(inconclusiveReasons, "KEY_MISSING_TARGET_LABEL", `case ${caseId}: key omitted target claim ${tid} (WE-CL2/WE-CL9)`);
      }

      if (st.status === "excluded_we_cl14" || st.status === "unscored_not_previously_supported") {
        perPairTable.push({
          case_id: caseId,
          claim_id: tid,
          status: st.status,
          tool_label: null,
          key_label: keyLbl,
          baseline_label: null,
          outcome: st.status === "excluded_we_cl14" ? "excluded" : "not_scored",
          detail: st.detail,
        });
        continue;
      }

      // Scored pair (status === "scored")
      let toolLbl = st.tool_label;
      let outcome = "inconclusive_mismatch";
      let detail = st.detail;

      if (toolObj !== null && tc) {
        const suppliedToolLbl = Object.hasOwn(tc.labels || {}, tid) ? tc.labels[tid] : undefined;
        if (suppliedToolLbl === undefined) {
          addReason(inconclusiveReasons, "TOOL_MISSING_SCORED_PAIR", `case ${caseId}: tool_output missing scored target ${tid} (WE-CL4/WE-CL9)`);
          toolLbl = null;
        } else if (VALID_LABELS.has(suppliedToolLbl) && suppliedToolLbl !== st.tool_label) {
          addReason(
            inconclusiveReasons,
            "TOOL_RECOMPUTATION_MISMATCH",
            `case ${caseId}: tool_output.${tid}=${suppliedToolLbl} disagrees with raw recomputation ${st.tool_label} (V2)`
          );
        }
      }

      if (toolLbl && keyLbl) {
        if (keyLbl === "RECHECK") keyRechecks++;
        else keyKeeps++;

        if (toolLbl === keyLbl) {
          exactMatches++;
          outcome = "exact_match";
        } else if (keyLbl === "RECHECK" && toolLbl === "KEEP") {
          missedRechecks++;
          outcome = "missed_recheck";
        } else {
          falseRechecks++;
          outcome = "false_recheck";
        }

        if (st.baseline_label === keyLbl) baselineExactMatches++;
        else if (keyLbl === "RECHECK" && st.baseline_label === "KEEP") baselineMissedRechecks++;
        else baselineFalseRechecks++;
      }

      perPairTable.push({
        case_id: caseId,
        claim_id: tid,
        status: "scored",
        tool_label: toolLbl,
        key_label: keyLbl,
        baseline_label: st.baseline_label,
        outcome,
        detail,
      });
    }
  }

  // WE-CL4 & WE-CL15: zero scored pairs (or zero independently keyed scored pairs) -> INCONCLUSIVE.
  const scoredPairs = analysis.counts.scored_pairs;
  if (scoredPairs === 0) {
    addReason(inconclusiveReasons, "ZERO_SCORED_PAIRS", "zero scored pairs over all included cases (WE-CL4/WE-CL15)");
  }

  // WE-CL4 & WE-CL10: exclusion bound checked with INCONCLUSIVE precedence.
  const exclusionShare = analysis.exclusionShare;
  if (values.exclusion_bound.enforce_inconclusive && exclusionShare !== null) {
    if (exclusionShare > values.exclusion_bound.max_exclusion_share + 1e-12) {
      addReason(
        inconclusiveReasons,
        "EXCLUSION_SHARE_EXCEEDED",
        `exclusion_share=${exclusionShare} > max_exclusion_share=${values.exclusion_bound.max_exclusion_share} (WE-CL4)`
      );
    }
  }

  // Compute metric formulas + 0/0 -> INCONCLUSIVE (WE-CL10).
  const missedFormula = values.missed_recheck_bar.formula;
  const missedDenom = missedFormula === "rate_over_key_recheck" ? keyRechecks : scoredPairs;
  const missedVal = evalRateOrCount({
    formula: missedFormula,
    numerator: missedRechecks,
    denominator: missedDenom,
    reasonName: "missed_recheck_bar",
    reasons: inconclusiveReasons,
  });
  const missedBarMet = missedVal !== null ? missedVal <= values.missed_recheck_bar.max + 1e-12 : null;

  const falseFormula = values.false_recheck_bar.formula;
  const falseDenom = falseFormula === "rate_over_key_keep" ? keyKeeps : scoredPairs;
  const falseVal = evalRateOrCount({
    formula: falseFormula,
    numerator: falseRechecks,
    denominator: falseDenom,
    reasonName: "false_recheck_bar",
    reasons: inconclusiveReasons,
  });
  const falseBarMet = falseVal !== null ? falseVal <= values.false_recheck_bar.max + 1e-12 : null;

  const covFormula = values.coverage_bar.formula;
  const { total_target_pairs: totalTargets, excluded_pairs: excludedPairs } = analysis.counts;
  const nonExcludedTargets = totalTargets - excludedPairs;
  let covNum = scoredPairs;
  let covDenom = totalTargets;
  if (covFormula === "non_excluded_over_total_targets") {
    covNum = nonExcludedTargets;
    covDenom = totalTargets;
  } else if (covFormula === "scored_over_non_excluded") {
    covNum = scoredPairs;
    covDenom = nonExcludedTargets;
  } else if (covFormula === "exact_match_over_scored") {
    covNum = exactMatches;
    covDenom = scoredPairs;
  }
  const covVal = evalRateOrCount({
    formula: covFormula,
    numerator: covNum,
    denominator: covDenom,
    reasonName: "coverage_bar",
    reasons: inconclusiveReasons,
  });
  const covBarMet = covVal !== null ? covVal + 1e-12 >= values.coverage_bar.min : null;

  let baselineComparison = {
    enabled: values.baseline_bar.enabled,
    metric: values.baseline_bar.metric,
    tool_value: null,
    baseline_value: null,
    margin: null,
    passed: null,
  };
  let baselineBarMet = true;

  if (values.baseline_bar.enabled) {
    const bm = values.baseline_bar.metric;
    let tVal = null;
    let bVal = null;
    let margin = null;
    if (bm === "false_rechecks_count") {
      tVal = falseRechecks;
      bVal = baselineFalseRechecks;
      margin = bVal - tVal;
    } else if (bm === "false_rechecks_rate_over_key_keep") {
      if (keyKeeps === 0) {
        addReason(inconclusiveReasons, "ZERO_DENOMINATOR", "baseline_bar: 0 key=KEEP pairs for false_rechecks_rate_over_key_keep");
      } else {
        tVal = falseRechecks / keyKeeps;
        bVal = baselineFalseRechecks / keyKeeps;
        margin = bVal - tVal;
      }
    } else if (bm === "exact_matches_count") {
      tVal = exactMatches;
      bVal = baselineExactMatches;
      margin = tVal - bVal;
    } else if (bm === "exact_match_rate") {
      if (scoredPairs === 0) {
        addReason(inconclusiveReasons, "ZERO_DENOMINATOR", "baseline_bar: 0 scored pairs for exact_match_rate");
      } else {
        tVal = exactMatches / scoredPairs;
        bVal = baselineExactMatches / scoredPairs;
        margin = tVal - bVal;
      }
    }
    if (margin !== null) {
      baselineBarMet = values.baseline_bar.strict
        ? margin > values.baseline_bar.min_margin + 1e-12
        : margin + 1e-12 >= values.baseline_bar.min_margin;
    } else {
      baselineBarMet = null;
    }
    baselineComparison = {
      enabled: true,
      metric: bm,
      tool_value: tVal,
      baseline_value: bVal,
      margin,
      passed: baselineBarMet,
    };
  }

  // Final verdict: WE-CL4 INCONCLUSIVE precedence over PASS and FAIL.
  let verdict = "INCONCLUSIVE";
  if (inconclusiveReasons.length === 0) {
    verdict = missedBarMet && falseBarMet && covBarMet && baselineBarMet ? "PASS" : "FAIL";
  }

  const sortedTable = [...perPairTable].sort(
    (a, b) => asciiCompare(a.case_id, b.case_id) || asciiCompare(a.claim_id, b.claim_id)
  );
  const tableSha = sha256(canonicalJSON(sortedTable));

  const counts = {
    ...analysis.counts,
    exact_matches: exactMatches,
    missed_rechecks: missedRechecks,
    false_rechecks: falseRechecks,
    key_rechecks: keyRechecks,
    key_keeps: keyKeeps,
    baseline_exact_matches: baselineExactMatches,
    baseline_missed_rechecks: baselineMissedRechecks,
    baseline_false_rechecks: baselineFalseRechecks,
  };

  const metrics = {
    exclusion_share: exclusionShare,
    missed_recheck_value: missedVal,
    missed_recheck_bar_met: missedBarMet,
    false_recheck_value: falseVal,
    false_recheck_bar_met: falseBarMet,
    coverage_value: covVal,
    coverage_bar_met: covBarMet,
    baseline_bar_met: values.baseline_bar.enabled ? baselineBarMet : null,
    baseline_comparison: baselineComparison,
  };

  const baseResult = {
    schema: "withdrawn-evidence-result/1",
    instrument_version: INSTRUMENT_VERSION,
    test_only: Boolean(testOnly),
    benchmark_id: casesObj.benchmark_id,
    verdict,
    inconclusive_reasons: inconclusiveReasons,
    pins: {
      instrument_sha256: INSTRUMENT_SHA256,
      cases_sha256: casesSha,
      manifest_sha256: manifestSha,
      key_sha256: keySha,
      values_sha256: valuesSha,
      sealing_sha256: sealingSha,
      tool_output_sha256: toolSha,
      rubric_sha256: casesObj.rubric_sha256,
    },
    timing: {
      decided_at: values.decided_at,
      cases_frozen_at: casesObj.frozen_at,
      manifest_committed_at: sealingObj.manifest_committed_at,
      key_committed_at: sealingObj.key_committed_at,
      revealed_at: sealingObj.revealed_at,
      executed_at: executedAt,
    },
    counts,
    metrics,
    per_pair_table: sortedTable,
    table_sha256: tableSha,
  };

  const fullResult = {
    ...baseResult,
    result_sha256: sha256(canonicalJSON(baseResult)),
  };

  const rErrors = validateSchema(SCHEMAS.result, fullResult);
  if (rErrors.length > 0) refuse(`internal result invalid: ${rErrors.join("; ")}`);
  return fullResult;
}

// Compare primary and independent outside rerun receipts on identical pins (WE-CL13).
export function rerunCompare({ primaryBytes, rerunBytes, testOnly = false }) {
  const primary = strictParseOrRefuse(primaryBytes, "primary");
  const rerun = strictParseOrRefuse(rerunBytes, "rerun");
  checkTestOnlyIsolation(primary, "primary", testOnly);
  checkTestOnlyIsolation(rerun, "rerun", testOnly);

  for (const [name, obj] of [
    ["primary", primary],
    ["rerun", rerun],
  ]) {
    const errs = validateSchema(SCHEMAS.result, obj);
    if (errs.length > 0) refuse(`${name}: result schema invalid: ${errs.slice(0, 3).join("; ")}`);

    // V2: recompute table_sha256 and result_sha256 from raw fields instead of trusting supplied hashes.
    const expectedTableSha = sha256(canonicalJSON(obj.per_pair_table));
    if (obj.table_sha256 !== expectedTableSha) {
      refuse(`${name}: V2 table_sha256 mismatch (supplied ${obj.table_sha256} != recomputed ${expectedTableSha})`);
    }
    const withoutResultHash = { ...obj };
    delete withoutResultHash.result_sha256;
    const expectedResultSha = sha256(canonicalJSON(withoutResultHash));
    if (obj.result_sha256 !== expectedResultSha) {
      refuse(`${name}: V2 result_sha256 mismatch (supplied ${obj.result_sha256} != recomputed ${expectedResultSha})`);
    }
  }

  const differences = [];
  const identicalPins = canonicalJSON(primary.pins) === canonicalJSON(rerun.pins);
  if (!identicalPins) differences.push("pins");
  if (primary.benchmark_id !== rerun.benchmark_id) differences.push("benchmark_id");

  const primaryStaticTiming = { ...primary.timing, executed_at: null };
  const rerunStaticTiming = { ...rerun.timing, executed_at: null };
  if (canonicalJSON(primaryStaticTiming) !== canonicalJSON(rerunStaticTiming)) {
    differences.push("timing.static_pins");
  }

  const verdictMatch = primary.verdict === rerun.verdict;
  if (!verdictMatch) differences.push(`verdict (${primary.verdict} vs ${rerun.verdict})`);

  const tableMatch =
    primary.table_sha256 === rerun.table_sha256 &&
    canonicalJSON(primary.per_pair_table) === canonicalJSON(rerun.per_pair_table);
  if (!tableMatch) differences.push("per_pair_table");

  if (canonicalJSON(primary.counts) !== canonicalJSON(rerun.counts)) differences.push("counts");
  if (canonicalJSON(primary.metrics) !== canonicalJSON(rerun.metrics)) differences.push("metrics");
  if (canonicalJSON(primary.inconclusive_reasons) !== canonicalJSON(rerun.inconclusive_reasons)) {
    differences.push("inconclusive_reasons");
  }

  const comparison = differences.length === 0 ? "MATCH" : "MISMATCH";
  return {
    schema: "withdrawn-evidence-rerun-compare/1",
    comparison,
    identical_pins: identicalPins,
    verdict_match: verdictMatch,
    table_match: tableMatch,
    differences,
    we_cl13_consequence:
      comparison === "MATCH"
        ? "eligible_for_accepting_outside_review"
        : "counts_as_inconclusive_consume_single_rerun_or_close_we_cl12",
  };
}

// WE-CL6 & WE-CL7: Build M2 engine receipt payload; FAIL uses advance_tested so claim stays live for review.
export function buildM2ReceiptPayload({ result, values, subject, receiptId, executedAt, testOnly = false }) {
  checkTestOnlyIsolation(result, "result", testOnly);
  checkTestOnlyIsolation(values, "values", testOnly);
  requireUtc(executedAt, "executedAt");

  if (!RECEIPT_ID_RE.test(receiptId || "")) {
    refuse(`BAD_ID: receiptId must match ${RECEIPT_ID_RE}`);
  }
  if (
    !subject ||
    !SUBJECT_CLAIM_EVENT_RE.test(subject.claim_event_id || "") ||
    !SUBJECT_FP_RE.test(subject.footprint_id || "") ||
    !HEX64.test(subject.content_sha256 || "")
  ) {
    refuse("BAD_SUBJECT: subject requires {claim_event_id, footprint_id, content_sha256}");
  }
  if (values.m2_crediting?.fail_recording_mode !== "advance_tested") {
    refuse("WE-CL7: m2_crediting.fail_recording_mode must be 'advance_tested' (advance_refuted blocks M2 review)");
  }

  if (result.verdict === "INCONCLUSIVE") {
    return {
      crediting_eligible: false,
      event_kind: null,
      result: "inconclusive",
      consequence: "use_single_rerun_or_close_we_cl12",
    };
  }

  const normalizedResult = result.verdict.toLowerCase(); // "pass" | "fail"
  return {
    crediting_eligible: true,
    event_kind: "advance_tested",
    receipt_id: receiptId,
    verifier_id: values.m2_crediting.verifier_id,
    result: normalizedResult,
    subject: {
      claim_event_id: subject.claim_event_id,
      footprint_id: subject.footprint_id,
      content_sha256: subject.content_sha256,
    },
    executed_at: executedAt,
    pins: result.pins,
    table_sha256: result.table_sha256,
    result_sha256: result.result_sha256,
    reviews_required: values.m2_crediting.reviews_required,
    test_only: Boolean(testOnly),
  };
}

function parseCliArgs(argv) {
  const [cmd, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--test-only") {
      opts.testOnly = true;
    } else if (a.startsWith("--")) {
      const k = a.slice(2);
      const v = rest[++i];
      if (v === undefined) refuse(`missing value for flag --${k}`);
      opts[k] = v;
    } else {
      refuse(`unexpected positional argument: ${a}`);
    }
  }
  return { cmd, opts };
}

function readReqFile(filePath, flagName) {
  if (!filePath) refuse(`missing required flag --${flagName}`);
  return fs.readFileSync(filePath);
}

function main(argv) {
  const { cmd, opts } = parseCliArgs(argv);
  const testOnly = Boolean(opts.testOnly);
  let outObj = null;
  let exitCode = 0;

  if (cmd === "validate-m1") {
    outObj = validateM1({
      casesBytes: readReqFile(opts.cases, "cases"),
      manifestBytes: readReqFile(opts.manifest, "manifest"),
      valuesBytes: readReqFile(opts.values, "values"),
      testOnly,
    });
    if (!outObj.ok) exitCode = 2;
  } else if (cmd === "run") {
    outObj = runTool({
      casesBytes: readReqFile(opts.cases, "cases"),
      manifestBytes: readReqFile(opts.manifest, "manifest"),
      valuesBytes: readReqFile(opts.values, "values"),
      testOnly,
    });
  } else if (cmd === "score") {
    if (!opts["executed-at"]) refuse("missing required flag --executed-at");
    outObj = scoreRun({
      casesBytes: readReqFile(opts.cases, "cases"),
      manifestBytes: readReqFile(opts.manifest, "manifest"),
      keyBytes: readReqFile(opts.key, "key"),
      valuesBytes: readReqFile(opts.values, "values"),
      sealingBytes: readReqFile(opts.sealing, "sealing"),
      toolOutputBytes: opts["tool-output"] ? fs.readFileSync(opts["tool-output"]) : null,
      executedAt: opts["executed-at"],
      testOnly,
    });
  } else if (cmd === "rerun-compare") {
    outObj = rerunCompare({
      primaryBytes: readReqFile(opts.primary, "primary"),
      rerunBytes: readReqFile(opts.rerun, "rerun"),
      testOnly,
    });
    if (outObj.comparison !== "MATCH") exitCode = 1;
  } else {
    refuse(`unknown command ${JSON.stringify(cmd)}; expected validate-m1 | run | score | rerun-compare`);
  }

  const outText = JSON.stringify(outObj, null, 2) + "\n";
  if (opts.out) fs.writeFileSync(opts.out, outText, "utf8");
  process.stdout.write(outText);
  process.exit(exitCode);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exit(2);
  }
}
