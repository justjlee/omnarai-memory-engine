// The Record — studies index core (2026-12-04).
// public/studies.json lists every study the project has registered, run or drafted. Each result is a VERBATIM quote
// from the study's own record; this module checks that, and checks that every registration file in the repository
// has a row. Pure functions: the caller supplies how to read a file at a ref, so the hermetic test reads the working
// tree and scripts/check-studies.mjs reads branches through git.

export const STUDIES_SCHEMA = "omnarai-studies/0.1";

// Files that are, by the repository's own naming, a study's registration. A new file matching any of these with no row
// in public/studies.json fails the test: the Record can never silently miss a study again (the 2026-12-03 lesson: a
// careful mind reading the public site could not find Inheritance Study 001 and nearly re-designed it).
export const REGISTRATION_PATTERNS = [
  /^docs\/[^/]+-preregistration\.md$/,
  /^docs\/[^/]+\/[^/]*PROTOCOL\.md$/,
  /^analysis\/[^/]+\/preregistration\.md$/,
  /^research\/.+\/preregistration[^/]*\.(md|ya?ml)$/,
  /^resident\/prompts\/[^/]*preregistration[^/]*\.md$/,
];

// Registrations that are fixtures or examples, not studies. Each needs a reason.
export const NOT_A_STUDY = {
  "docs/handoff-2026-11-23-continuance/fixtures/protocol-001-prereg.example.json": "a fixture inside a handoff package",
};

export const isRegistrationPath = (p) => !NOT_A_STUDY[p] && REGISTRATION_PATTERNS.some((re) => re.test(p));

export function validateShape(doc) {
  const errors = [];
  if (!doc || doc.schema !== STUDIES_SCHEMA) errors.push(`schema must be ${STUDIES_SCHEMA}`);
  const rows = Array.isArray(doc?.studies) ? doc.studies : [];
  if (!rows.length) errors.push("studies must be a non-empty array");
  const seen = new Set();
  for (const s of rows) {
    const where = `study ${s?.id || "(no id)"}`;
    if (!s?.id || !/^[a-z0-9][a-z0-9-]*$/.test(s.id)) errors.push(`${where}: id must be a lowercase slug`);
    if (seen.has(s.id)) errors.push(`${where}: duplicate id`);
    seen.add(s.id);
    for (const k of ["title", "question", "family"]) if (typeof s[k] !== "string" || !s[k].trim()) errors.push(`${where}: ${k} is required`);
    const reg = s.registration || {};
    if (!["registered", "draft", "none"].includes(reg.state)) errors.push(`${where}: registration.state must be registered, draft or none`);
    if (reg.state === "registered" && !(reg.commit && /^[0-9a-f]{7,40}$/.test(reg.commit))) errors.push(`${where}: a registered study names its registration commit`);
    if (reg.state !== "none" && !reg.path) errors.push(`${where}: registration.path is required unless state is none`);
    if (typeof s.location?.merged !== "boolean" || !s.location?.ref) errors.push(`${where}: location.merged and location.ref are required`);
    if (s.location?.merged === false && s.location.ref === "main") errors.push(`${where}: an unmerged study cannot live on main`);
    for (const key of ["result", "result_secondary"]) {
      const r = s[key];
      if (r == null) continue;
      if (typeof r.quote !== "string" || r.quote.trim().length < 8) errors.push(`${where}: ${key}.quote must be a real quote`);
      if (!r.source?.ref || !r.source?.path) errors.push(`${where}: ${key}.source needs ref and path`);
    }
    if (s.run?.spend_usd != null && !(typeof s.run.spend_usd === "number" && s.run.spend_usd >= 0)) errors.push(`${where}: run.spend_usd is a number or null`);
    if (!Array.isArray(s.claim_ids)) errors.push(`${where}: claim_ids must be an array (empty if none)`);
    if (!Array.isArray(s.open_decisions)) errors.push(`${where}: open_decisions must be an array (empty if none)`);
  }
  return errors;
}

// Every registration file found in `paths` (a list of repository paths on one ref) must be some row's registration.path
// on that ref. Returns the paths that have no row.
export function uncoveredRegistrations(doc, paths, ref = "main") {
  const covered = new Set((doc.studies || []).filter((s) => (s.location?.ref || "main") === ref || (ref === "main" && s.location?.merged)).map((s) => s.registration?.path).filter(Boolean));
  return paths.filter(isRegistrationPath).filter((p) => !covered.has(p)).sort();
}

// Every quote must be found verbatim at its source. `read(ref, path)` returns the file's text or null.
export async function checkQuotes(doc, read, { refs = null } = {}) {
  const problems = [];
  let checked = 0;
  for (const s of doc.studies || []) {
    for (const key of ["result", "result_secondary"]) {
      const r = s[key];
      if (!r) continue;
      if (refs && !refs.includes(r.source.ref)) continue;
      const text = await read(r.source.ref, r.source.path);
      checked++;
      if (text == null) { problems.push(`${s.id}: ${key} source ${r.source.ref}:${r.source.path} could not be read`); continue; }
      if (!text.includes(r.quote)) problems.push(`${s.id}: ${key} quote not found verbatim in ${r.source.ref}:${r.source.path}`);
    }
  }
  return { checked, problems };
}

// Every claim a study names must exist in the claims registry. The Record reads each claim's status from there.
export function unknownClaims(doc, claimsRegistry) {
  const ids = new Set((claimsRegistry?.claims || []).map((c) => c.claim_id));
  const out = [];
  for (const s of doc.studies || []) for (const c of s.claim_ids || []) if (!ids.has(c)) out.push(`${s.id}: ${c}`);
  return out;
}
