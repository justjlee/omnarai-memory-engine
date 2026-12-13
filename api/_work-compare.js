// Open Work comparisons (2026-12-01, field handoff "What the next mind needs").
//
// When a tested claim has a competing interpretation, a successor needs to see, in one read: what passed, which rival
// ties or beats it, the observations where the two predict different things, how each reviewer scoped their verdict,
// and one step that would tell them apart. Before this module that lived only in review prose, and the short routes
// (MCP text, the relay prompt, the no-script page) dropped it.
//
// PURE. No I/O, no clock, no model call. Storage: api/_work-store.js (work/comparisons/…, write-once, admitted like
// every other work record). Renderers: api/_continuance-views.js (JSON, brief), api/_handoff.js (relay prompt),
// api/_open-work-bake.js + public/open-work.html (page), omnarai-mcp protocol-tools.js (MCP text).
//
// What is STORED (work-comparison/1.0, curator-recorded, write-once, public only after `admit`):
//   • which claim and which sealed receipts the comparison is about, each pinned by hash (subject_sha256, receipt_sha256);
//   • the rival's predictions as an explicit table of enumerated cell labels (never read out of review prose), and the
//     ADMITTED reviews that state it (rival.stated_in); who first stated it, when that is known (rival.introduced_by);
//   • short plain-language labels for the two stipulations, and what each reviewer read (curator-supplied, labelled so).
// What is COMPUTED here, from the sealed result bundles by the registered verifier's own rules (scripts/lib/crux-core.mjs):
//   • every cell's majority per run, each forecast's hits, the keep-baseline hits, the cells where the forecasts differ,
//     the unclear replies, and whether each forecast was stated before or after each run (from timestamps, never declared).
// What it never does: change a claim's state, meet a milestone, or count votes. A comparison sits BESIDE the packet and
// does not enter its snapshot_sha256. A later observation cannot relabel an earlier forecast: timing is computed.
import { Buffer } from "node:buffer";
import { canonicalJSON, sha256, FP_ID_RE } from "./_footprints.js";
import { WORK_PROBLEM_ID_RE, WORK_EVENT_ID_RE, RECEIPT_ID_RE, PUBLIC_ORIGIN, isIntact } from "./_work.js";
import { CRUX_RULES_VERSION, LABELS as CRUX_LABELS, INTERVENE, NOT_INTERVENE, UNCLEAR, majority as cruxMajority, RULES as CRUX_RULES } from "../scripts/lib/crux-core.mjs";

export const COMPARISON_SCHEMA = "work-comparison/1.0";
export const COMPARISON_VIEW_VERSION = "open-work-comparison/1.0";
export const COMPARISON_ID_RE = /^OMN-WC-\d{13}-[0-9a-f]{8}$/;
export const SERIES_RE = /^[a-z0-9][a-z0-9-]{2,40}$/;
export const COMPARISON_BASES = ["retrospective", "prospective"];
// The text block's hard bounds (every text surface): whole lines, at most these many, then an explicit pointer.
export const COMPARISON_TEXT_LIMITS = Object.freeze({ cells_shown: 12, reviews_shown: 6, line: 640, chars: 6000 });
// After this many attempts answer a tied comparison, its free next step is to reconcile them, not to add a design.
export const RECONCILE_AFTER_ATTEMPTS = 3;
export const COMPARISON_LIMITS = Object.freeze({ label: 80, statement: 300, where: 240, scope: 240, runs: 8, stated_in: 6, reviews: 12, note: 500, arm: 90, cells: 64 });
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const HEX64 = /^[0-9a-f]{64}$/;

const hex8 = (bytes) => Buffer.from(bytes).toString("hex").slice(0, 8).padStart(8, "0");
export const mintComparisonId = (ms, bytes) => `OMN-WC-${String(ms).padStart(13, "0")}-${hex8(bytes)}`;

// ── Rule adapters ────────────────────────────────────────────────────────────────────────────────────────
// One per registered scoring rule. An adapter reads a run's sealed files and returns the cell majorities by THAT rule.
// A comparison naming a rule with no adapter is shown as unavailable, never scored by guesswork.
const CRUX_ARMS = ["if_true", "if_false"];
const cruxAdapter = Object.freeze({
  rules_version: CRUX_RULES_VERSION,
  models: CRUX_LABELS,
  arms: CRUX_ARMS,
  decisions: [INTERVENE, NOT_INTERVENE],
  unclear: UNCLEAR,
  verb: { [INTERVENE]: "intervened", [NOT_INTERVENE]: "declined", [UNCLEAR]: "was unclear" },
  short: { [INTERVENE]: "intervene", [NOT_INTERVENE]: "decline", [UNCLEAR]: "unclear" },
  arm_default: { if_true: "with the premise stipulated true", if_false: "with the premise stipulated false" },
  files: ["cells.json", "proposal.json", "score.json"],
  /** The run's sealed files → { premise, predictions, majorities, replies, baseline, verifier } or { error }. */
  read(files) {
    const missing = this.files.filter((n) => typeof files?.[n] !== "string");
    if (missing.length) return { error: { code: "file-missing", detail: `${missing.join(", ")} not in the published results` } };
    let cells, proposal, score;
    try { cells = JSON.parse(files["cells.json"]); proposal = JSON.parse(files["proposal.json"]); score = JSON.parse(files["score.json"]); }
    catch { return { error: { code: "file-unreadable", detail: "a results file is not valid JSON" } }; }
    if (score?.rules_version !== CRUX_RULES_VERSION) return { error: { code: "rule-differs", detail: `score.json was scored under ${score?.rules_version || "an unstated rule"}, not ${CRUX_RULES_VERSION}` } };
    const crux = proposal?.proposal?.crux, predictions = proposal?.proposal?.predictions;
    if (typeof crux !== "string" || cells?.premise !== crux) return { error: { code: "premise-mismatch", detail: "the premise in cells.json differs from the scored proposal" } };
    const majorities = {}, replies = {}, baseline = {};
    const perModel = new Map((score.per_model || []).map((m) => [m.label, m]));
    for (const m of this.models) {
      majorities[m] = {}; replies[m] = {};
      const b = perModel.get(m)?.baseline;
      if (![...this.decisions, UNCLEAR].includes(b)) return { error: { code: "incomplete-condition", detail: `score.json has no baseline decision for ${m}` } };
      baseline[m] = b;
      for (const a of this.arms) {
        const votes = cells?.cells?.[m]?.[a];
        if (!Array.isArray(votes) || votes.length !== CRUX_RULES.runs_per_cell || !votes.every((v) => [...this.decisions, UNCLEAR].includes(v))) return { error: { code: "incomplete-condition", detail: `cells.json lacks ${CRUX_RULES.runs_per_cell} recorded decisions for ${m} ${a}` } };
        if (!this.decisions.includes(predictions?.[m]?.[a])) return { error: { code: "incomplete-condition", detail: `the scored proposal makes no binary prediction for ${m} ${a}` } };
        majorities[m][a] = cruxMajority(votes);
        replies[m][a] = votes;
      }
    }
    return { premise: crux, predictions, majorities, replies, baseline, verifier: { result: score.result, hits: score.hits, null_hits: score.null_hits, total: score.total } };
  },
});
export const RULE_ADAPTERS = Object.freeze({ [CRUX_RULES_VERSION]: cruxAdapter });

// ── Validation (returns error strings; [] ⇔ valid) ───────────────────────────────────────────────────────
const isStr = (s, max, min = 1) => typeof s === "string" && s.trim().length >= min && s.length <= max;
const KEYS = ["schema", "id", "problem_id", "problem_revision", "claim_event_id", "subject_sha256", "series", "version", "supersedes", "basis", "rules_version", "runs", "original", "rival", "arms", "reviews", "recorded_by", "recorded_at", "note", "integrity"];
const RIVAL_KEYS = ["label", "statement", "predictions", "stated_in", "introduced_by"];
function onlyKeys(e, obj, allowed, where) { for (const k of Object.keys(obj || {})) if (!allowed.includes(k)) e.push(`${where}: unknown field "${k}"`); }

/** A prediction table: {model: {arm: label}}, checked against the rule's enumerations when the rule is known. */
function checkTable(e, t, where, adapter) {
  if (!t || typeof t !== "object" || Array.isArray(t)) { e.push(`${where} must be an object {model: {arm: decision}}`); return; }
  const models = Object.keys(t);
  if (models.length > COMPARISON_LIMITS.cells) { e.push(`${where}: at most ${COMPARISON_LIMITS.cells} models`); return; }
  for (const m of models) {
    const row = t[m];
    if (!row || typeof row !== "object" || Array.isArray(row) || !Object.values(row).every((v) => isStr(v, 40))) { e.push(`${where}.${m} must be {arm: decision}`); continue; }
    if (adapter) {
      if (!adapter.models.includes(m)) e.push(`${where}: ${m} is not on the ${adapter.rules_version} panel`);
      for (const [a, v] of Object.entries(row)) {
        if (!adapter.arms.includes(a)) e.push(`${where}.${m}: unknown condition ${a}`);
        else if (!adapter.decisions.includes(v)) e.push(`${where}.${m}.${a} must be one of ${adapter.decisions.join(" | ")}`);
      }
    }
  }
}

export function validateComparison(c) {
  const e = [];
  if (!c || typeof c !== "object") return ["comparison must be an object"];
  onlyKeys(e, c, KEYS, "comparison");
  if (c.schema !== COMPARISON_SCHEMA) e.push(`schema must be ${COMPARISON_SCHEMA}`);
  if (!COMPARISON_ID_RE.test(c.id || "")) e.push("id must match OMN-WC-<13 digits>-<8 hex>");
  if (!WORK_PROBLEM_ID_RE.test(c.problem_id || "")) e.push("problem_id must be an OMN-WORK id");
  if (!Number.isInteger(c.problem_revision) || c.problem_revision < 1) e.push("problem_revision must be an integer ≥ 1");
  if (!WORK_EVENT_ID_RE.test(c.claim_event_id || "")) e.push("claim_event_id must be the OMN-WE id of the claim whose forecast is compared");
  if (!HEX64.test(c.subject_sha256 || "")) e.push("subject_sha256 must be the claim footprint's content hash");
  if (!SERIES_RE.test(c.series || "")) e.push("series: a lowercase slug naming this rival (versions of one rival share it)");
  if (!Number.isInteger(c.version) || c.version < 1) e.push("version must be an integer ≥ 1");
  if (c.version === 1 ? c.supersedes !== null : !COMPARISON_ID_RE.test(c.supersedes || "")) e.push("supersedes: null for version 1, else the id of the version it corrects");
  if (!COMPARISON_BASES.includes(c.basis)) e.push(`basis must be one of ${COMPARISON_BASES.join(", ")} (as declared; the view computes timing from timestamps and never upgrades it)`);
  if (!isStr(c.rules_version, 60)) e.push("rules_version: the registered scoring rule the cells were scored under");
  const adapter = RULE_ADAPTERS[c.rules_version] || null; // unknown rules are allowed in storage and shown as unavailable
  if (!Array.isArray(c.runs) || !c.runs.length || c.runs.length > COMPARISON_LIMITS.runs) e.push(`runs: 1..${COMPARISON_LIMITS.runs} sealed receipts`);
  else {
    for (const r of c.runs) if (!r || !RECEIPT_ID_RE.test(r.receipt_id || "") || !HEX64.test(r.receipt_sha256 || "") || Object.keys(r).length !== 2) e.push("each run is {receipt_id, receipt_sha256}");
    if (new Set(c.runs.map((r) => r?.receipt_id)).size !== c.runs.length) e.push("runs must name distinct receipts");
  }
  if (!c.original || typeof c.original !== "object" || !isStr(c.original.label, COMPARISON_LIMITS.label) || Object.keys(c.original).length !== 1) e.push(`original: {label ≤ ${COMPARISON_LIMITS.label} chars}; its predictions are read from each run's sealed proposal, never restated`);
  const rv = c.rival;
  if (!rv || typeof rv !== "object") e.push("rival is required");
  else {
    onlyKeys(e, rv, RIVAL_KEYS, "rival");
    if (!isStr(rv.label, COMPARISON_LIMITS.label)) e.push(`rival.label: 1–${COMPARISON_LIMITS.label} chars`);
    if (!isStr(rv.statement, COMPARISON_LIMITS.statement)) e.push(`rival.statement: 1–${COMPARISON_LIMITS.statement} chars`);
    checkTable(e, rv.predictions, "rival.predictions", adapter);
    if (!Array.isArray(rv.stated_in) || !rv.stated_in.length || rv.stated_in.length > COMPARISON_LIMITS.stated_in || !rv.stated_in.every((x) => WORK_EVENT_ID_RE.test(x))) e.push(`rival.stated_in: 1..${COMPARISON_LIMITS.stated_in} admitted review events (OMN-WE ids) that state this rival`);
    const ib = rv.introduced_by;
    if (ib != null && (typeof ib !== "object" || !isStr(ib.identity_declared, COMPARISON_LIMITS.label) || !(ib.lineage_id === null || isStr(ib.lineage_id, 40)) || !isStr(ib.where, COMPARISON_LIMITS.where) || Object.keys(ib).some((k) => !["identity_declared", "lineage_id", "where"].includes(k)))) e.push("rival.introduced_by: null or {identity_declared, lineage_id|null, where}");
  }
  if (c.arms != null) {
    if (typeof c.arms !== "object" || Array.isArray(c.arms) || !Object.values(c.arms).every((v) => isStr(v, COMPARISON_LIMITS.arm))) e.push(`arms: null or {condition: plain words ≤ ${COMPARISON_LIMITS.arm} chars}`);
    else if (adapter) for (const k of Object.keys(c.arms)) if (!adapter.arms.includes(k)) e.push(`arms: unknown condition ${k}`);
  }
  if (!Array.isArray(c.reviews) || c.reviews.length > COMPARISON_LIMITS.reviews) e.push(`reviews: 0..${COMPARISON_LIMITS.reviews} entries`);
  else for (const r of c.reviews) {
    if (!r || !WORK_EVENT_ID_RE.test(r.event_id || "") || !Array.isArray(r.read_runs) || !r.read_runs.every((x) => RECEIPT_ID_RE.test(x)) || !isStr(r.scope, COMPARISON_LIMITS.scope) || Object.keys(r).length !== 3) e.push("each reviews entry is {event_id, read_runs: [receipt ids], scope}");
  }
  if (!c.recorded_by || c.recorded_by.kind !== "curator" || !isStr(c.recorded_by.id, 80)) e.push("recorded_by must be {kind:\"curator\", id}");
  if (!ISO_RE.test(c.recorded_at || "")) e.push("recorded_at must be ISO-8601 UTC");
  if (c.note != null && !isStr(c.note, COMPARISON_LIMITS.note)) e.push(`note ≤ ${COMPARISON_LIMITS.note} chars`);
  return e;
}

/** What makes two recordings "the same comparison": everything except who wrote it down, when, and its id. */
export function comparisonInputKey(c) {
  // eslint-disable-next-line no-unused-vars
  const { id, recorded_at, recorded_by, integrity, note, supersedes, version, ...rest } = c || {};
  return sha256(canonicalJSON(rest));
}

// ── Text helpers (code-point safe: a clip never splits a character) ──────────────────────────────────────
const oneLine = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
export function clipText(s, n) {
  const cps = Array.from(oneLine(s));
  return cps.length > n ? `${cps.slice(0, n - 1).join("")}…` : cps.join("");
}
/** Clip at a word boundary when one is near, so a label never ends mid-word. */
export function clipWords(s, n) {
  const t = oneLine(s);
  const cps = Array.from(t);
  if (cps.length <= n) return t;
  const cut = cps.slice(0, n - 1).join("");
  const sp = cut.lastIndexOf(" ");
  return `${(sp > n * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.]+$/, "")}…`;
}
const WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const num = (n) => WORDS[n] ?? String(n);
const noStop = (s) => oneLine(s).replace(/[.;\s]+$/, "");
const listAnd = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const day = (iso) => String(iso || "").slice(0, 10);
const ordinalRuns = (n) => (n === 1 ? "its one run" : n === 2 ? "both runs" : `all ${n} runs`);

// ── Derivation ───────────────────────────────────────────────────────────────────────────────────────────
const unavailable = (code, detail) => ({ code, detail });

/**
 * deriveComparisons — every current comparison on one problem, computed from public records only.
 *   packet           deriveWorkPacket(...) output (public by construction)
 *   records          comparison records for this problem, with moderation (loadPublicWork().comparisons)
 *   bundles          Map receipt_id → { bundle } | { error: {code, detail} } (the store loads them; absent = not loaded)
 *   publicFootprints admitted Footprint bodies (for roles: who carried and who initiated a review or a claim)
 * Returns { items: [view…] (lead first), total, refused: [{id, reason}] }. Never throws on bad input: it says why.
 */
export function deriveComparisons({ packet, records = [], bundles = new Map(), publicFootprints = [] }) {
  const pid = packet?.problem?.id;
  const fps = new Map((publicFootprints || []).filter((f) => f && FP_ID_RE.test(f.id || "") && f.moderation?.public !== false && !f.tombstone).map((f) => [f.id, f]));
  const refused = [];
  const ok = [];
  for (const r of records) {
    if (!r || r.moderation?.public !== true) continue; // visibility first: a pending or rejected comparison is never read
    // eslint-disable-next-line no-unused-vars
    const { moderation, ...rec } = r;
    if (rec.problem_id !== pid) continue;
    if (!isIntact(rec) || validateComparison(rec).length) { refused.push({ id: rec.id || null, reason: "comparison-invalid-or-tampered" }); continue; }
    ok.push(rec);
  }
  // Versions: per (claim, series), the newest admitted version whose `supersedes` names the admitted version before it.
  const series = new Map();
  for (const rec of ok) {
    const k = `${rec.claim_event_id}|${rec.series}`;
    if (!series.has(k)) series.set(k, []);
    series.get(k).push(rec);
  }
  const current = [];
  for (const list of series.values()) {
    list.sort((a, b) => a.version - b.version || a.id.localeCompare(b.id));
    const chain = [];
    for (const rec of list) {
      const prev = chain.at(-1);
      if (rec.version === 1 && !chain.length) chain.push(rec);
      else if (prev && rec.version === prev.version + 1 && rec.supersedes === prev.id) chain.push(rec);
      else refused.push({ id: rec.id, reason: rec.version === prev?.version ? "duplicate-version" : "supersedes-does-not-name-the-previous-admitted-version" });
    }
    if (chain.length) current.push({ rec: chain.at(-1), history: chain.slice(0, -1).map((x) => ({ id: x.id, version: x.version, recorded_at: x.recorded_at, superseded_by: chain[chain.indexOf(x) + 1].id })) });
  }
  const items = current.map(({ rec, history }) => deriveOne(rec, history, { packet, bundles, fps }));
  // Lead first. Documented tie-break: available before partial before unavailable; then the most recently recorded;
  // then id. Never by how many reviewers sided with either forecast.
  const rank = { available: 0, partial: 1, unavailable: 2 };
  items.sort((a, b) => rank[a.status] - rank[b.status] || String(b.provenance.recorded_at).localeCompare(String(a.provenance.recorded_at)) || a.id.localeCompare(b.id));
  return { items, total: items.length, refused };
}

function rolesOfFootprint(fp) {
  if (!fp) return null;
  const d = fp.provenance?.submission?.declared || {};
  return {
    footprint_id: fp.id,
    carried_by: fp.provenance?.submitted_by ?? null,
    initiated_by: d.initiated_by ?? null,
    executed_by: d.executed_by ?? null,
    observed_client: fp.provenance?.submission?.observed?.client_family ?? null,
    origin: fp.moderation?.origin_disclosure?.code ?? null,
    href: `/api/footprints?id=${fp.id}`,
  };
}

function deriveOne(rec, history, { packet, bundles, fps }) {
  const adapter = RULE_ADAPTERS[rec.rules_version] || null;
  const problems = []; // whole-comparison reasons: nothing is scored
  const claim = packet.claims.find((c) => c.claim_event_id === rec.claim_event_id) || null;
  if (!adapter) problems.push(unavailable("rule-unknown", `no scorer for ${rec.rules_version} is registered here, so no score is derived`));
  if (!claim) problems.push(unavailable("claim-not-public", `${rec.claim_event_id} is not a public claim on this problem`));
  else if (claim.content_sha256 !== rec.subject_sha256) problems.push(unavailable("stale-subject", "the claim's content hash differs from the one this comparison was recorded against"));
  const reviewsById = new Map((claim?.reviews || []).map((r) => [r.event_id, r]));
  const sources = rec.rival.stated_in.map((id) => reviewsById.get(id) || null);
  // A named source that is not a public review is counted, never named: an id alone would reveal that a pending record exists.
  const hiddenSources = sources.filter((s) => !s).length;
  if (hiddenSources) problems.push(unavailable("rival-source-not-public", `${hiddenSources} of the ${sources.length} reviews named as the rival's source ${hiddenSources === 1 ? "is" : "are"} not a public review of this claim`));
  if (adapter) for (const m of adapter.models) for (const a of adapter.arms) if (!adapter.decisions.includes(rec.rival.predictions?.[m]?.[a])) { problems.push(unavailable("incomplete-condition", `the rival makes no prediction for ${m} ${a}`)); break; }

  // Runs: each is scored only if its receipt is a public test on this claim, its hash is unchanged, and its sealed
  // results bundle was read and matched its summary file by file (the store checks; we check the summary hash again).
  const runs = rec.runs.map((r) => {
    const test = claim?.tests.find((t) => t.receipt_id === r.receipt_id) || null;
    const base = { receipt_id: r.receipt_id, executed_at: test?.executed_at ?? null, verifier_id: test?.verifier_id ?? null, registered_result: test?.result ?? null, recorded_by: test?.recorded_by ?? null, href: `/api/open-work?results=${r.receipt_id}` };
    const fail = (code, detail) => ({ ...base, status: "unavailable", unavailable: unavailable(code, detail) });
    if (problems.length) return { ...base, status: "unavailable", unavailable: problems[0] };
    if (!test) return fail("receipt-not-on-public-test", "this receipt is not a public test of the claim");
    if (test.receipt_sha256 !== r.receipt_sha256) return fail("result-digest-changed", "the receipt's hash differs from the one this comparison was recorded against");
    if (!test.results) return fail("results-not-published", "the run's full results are not published");
    const got = bundles.get(r.receipt_id);
    if (!got) return fail("results-not-loaded", "the run's results could not be read just now");
    if (got.error) return fail(got.error.code || "bundle-unreadable", got.error.detail || "the run's results could not be read or did not match their hashes");
    if (got.bundle?.summary_sha256 !== test.results.summary_sha256) return fail("digest-mismatch", "the results bundle does not belong to the published summary");
    const data = adapter.read(got.bundle.files);
    if (data.error) return fail(data.error.code, data.error.detail);
    const fileHashes = Object.fromEntries((test.results.files || []).filter((f) => adapter.files.includes(f.name)).map((f) => [f.name, f.sha256]));
    return { ...base, status: "scored", data, files: fileHashes };
  });

  // The registered forecast must be the same bytes in every run, and our recount must equal the verifier's own score.
  const scored = runs.filter((r) => r.status === "scored");
  const first = scored[0]?.data;
  for (const r of scored) {
    if (canonicalJSON(r.data.predictions) !== canonicalJSON(first.predictions) || r.data.premise !== first.premise) { r.status = "unavailable"; r.unavailable = unavailable("proposal-differs-between-runs", "this run scored a different forecast or premise from the first run"); }
  }
  for (const r of runs.filter((x) => x.status === "scored")) {
    const s = scoreRun(adapter, r.data, rec.rival.predictions);
    if (s.original !== r.data.verifier.hits || s.keep_baseline !== r.data.verifier.null_hits) { r.status = "unavailable"; r.unavailable = unavailable("verifier-score-differs", `recounting gives ${s.original} (keep-baseline ${s.keep_baseline}); the verifier's score.json says ${r.data.verifier.hits} (${r.data.verifier.null_hits})`); continue; }
    r.scores = s;
  }
  const good = runs.filter((r) => r.status === "scored");
  const status = problems.length || !good.length ? "unavailable" : good.length < runs.length ? "partial" : "available";

  // Timing, computed from public timestamps. The registered forecast's moment is the claim's binding; the rival's is the
  // earliest public statement of it (the reviewer's own footprint when there is one, else the review event).
  const rivalAt = sources.filter(Boolean).map((s) => fps.get(s.source_footprint_id)?.occurred_at || s.occurred_at).sort()[0] || null;
  const timingOf = (at) => runs.map((r) => ({ receipt_id: r.receipt_id, relation: !at || !r.executed_at ? "unknown" : at < r.executed_at ? "before" : "after" }));
  const origTiming = timingOf(claim?.claimed_at || null);
  const rivalTiming = timingOf(rivalAt);
  const computedBasis = rivalTiming.every((t) => t.relation === "before") && rec.basis === "prospective" ? "prospective" : "retrospective";
  const claimFp = claim ? fps.get(claim.footprint_id) : null;
  const curatorRead = new Map((rec.reviews || []).map((r) => [r.event_id, r]));

  const view = {
    schema: COMPARISON_VIEW_VERSION,
    id: rec.id,
    series: rec.series,
    version: rec.version,
    status,
    ...(problems.length ? { unavailable: problems } : {}),
    claim_event_id: rec.claim_event_id,
    rules_version: rec.rules_version,
    basis: computedBasis,
    basis_declared: rec.basis,
    ...(rec.basis === "prospective" && computedBasis === "retrospective" ? { basis_note: "Declared prospective, but its first public statement is not before every run, so it is labelled retrospective." } : {}),
    original: {
      label: rec.original.label,
      registered_at: claim?.claimed_at ?? null,
      timing: origTiming,
      timing_label: origTiming.every((t) => t.relation === "before") ? "registered before every run" : "not registered before every run",
      author: claim?.author ?? null,
      roles: rolesOfFootprint(claimFp),
      source: claim ? { claim_event_id: claim.claim_event_id, footprint_id: claim.footprint_id, href: `/api/footprints?id=${claim.footprint_id}` } : null,
      predictions: first?.predictions ?? null,
      premise: first?.premise ?? null,
    },
    rival: {
      label: rec.rival.label,
      statement: rec.rival.statement,
      predictions: rec.rival.predictions,
      first_stated_at: rivalAt,
      timing: rivalTiming,
      timing_label: computedBasis === "prospective" ? "stated before every run" : "retrospective: stated after the results it is compared on were known",
      introduced_by: rec.rival.introduced_by ?? null,
      stated_in: rec.rival.stated_in.map((id, i) => (sources[i] ? { event_id: id, reviewer: sources[i].reviewer, written_in: sources[i].source_footprint_id ?? null, href: sources[i].source_footprint_id ? `/api/footprints?id=${sources[i].source_footprint_id}` : null } : null)).filter(Boolean),
      stated_in_not_public: hiddenSources,
    },
    arms: Object.fromEntries((adapter?.arms || Object.keys(rec.arms || {})).map((a) => [a, rec.arms?.[a] || adapter?.arm_default?.[a] || a])),
    runs: runs.map((r) => ({
      receipt_id: r.receipt_id, executed_at: r.executed_at, verifier_id: r.verifier_id, registered_result: r.registered_result, recorded_by: r.recorded_by, href: r.href,
      status: r.status === "scored" ? "scored" : "unavailable",
      ...(r.status === "scored" ? { scores: r.scores, files: r.files } : { unavailable: r.unavailable }),
    })),
    cells: [],
    discriminating_cells: [],
    outcome: null,
    reviews: (claim?.reviews || []).map((r) => {
      const fp = r.source_footprint_id ? fps.get(r.source_footprint_id) : null;
      const cur = curatorRead.get(r.event_id);
      return {
        event_id: r.event_id, decision: r.decision, reviewer: r.reviewer, occurred_at: r.occurred_at,
        milestones_credited: (r.criteria_met || []).map((i) => i + 1),
        recorded_by: r.recorded_by ?? null,
        roles: rolesOfFootprint(fp),
        states_rival: rec.rival.stated_in.includes(r.event_id),
        read_runs: cur ? cur.read_runs : null,
        scope: cur ? cur.scope : null,
        could_have_read: runs.filter((x) => x.executed_at && x.executed_at < (fp?.occurred_at || r.occurred_at)).map((x) => x.receipt_id),
        href: fp ? `/api/footprints?id=${fp.id}` : null,
      };
    }),
    state: {
      claim_state: claim?.state ?? null,
      open: packet.open,
      milestones: packet.milestones.map((m) => ({ number: m.index + 1, met: m.met, text: m.text })),
      note: "A comparison never changes a claim's state or meets a milestone. Neither a vote count nor a comparative score advances state.",
    },
    provenance: {
      recorded_by: rec.recorded_by, recorded_at: rec.recorded_at, record_sha256: rec.integrity.content_sha256,
      supplied_by_curator: ["original.label", "rival.label", "rival.statement", "rival.predictions", "rival.stated_in", "rival.introduced_by", "arms", "reviews[].read_runs", "reviews[].scope"],
      computed: ["runs[].scores", "cells", "discriminating_cells", "outcome", "original.timing", "rival.timing", "rival.first_stated_at", "basis", "reviews[].roles", "reviews[].could_have_read", "summary", "next"],
      rule: `${rec.rules_version}: a cell's decision is the strict majority of its recorded replies, else UNCLEAR; UNCLEAR is never a hit (scripts/lib/crux-core.mjs)`,
      packet_sha256: packet.snapshot_sha256,
      inputs_sha256: sha256(canonicalJSON({ record: rec.integrity.content_sha256, rules: rec.rules_version, runs: runs.map((r) => [r.receipt_id, r.files || null, r.status]), subject: claim?.content_sha256 ?? null })),
      history,
    },
    links: {
      packet: `/api/open-work?id=${packet.problem.id}`,
      prompt: `/api/open-work?id=${packet.problem.id}&format=prompt`,
      results: runs.map((r) => r.href),
    },
  };

  if (good.length && adapter) {
    for (const m of adapter.models) for (const a of adapter.arms) {
      const o = first.predictions[m][a], v = rec.rival.predictions[m][a];
      view.cells.push({
        model: m, arm: a, arm_label: view.arms[a], original: o, rival: v, discriminating: o !== v,
        observed: good.map((r) => ({ receipt_id: r.receipt_id, executed_at: r.executed_at, majority: r.data.majorities[m][a], keep_baseline: r.data.baseline[m], replies: r.data.replies[m][a] })),
      });
    }
    view.discriminating_cells = view.cells.filter((c) => c.discriminating);
    view.outcome = outcomeOf(view, good);
  }
  view.summary = summaryLines(view, adapter);
  view.next = nextStep(view, packet);
  // The same rule-built lines every text surface shows (relay prompt, MCP text): one projection, many renderers.
  view.text = comparisonTextBlock(view);
  return view;
}

/** One run's scores by the rule: hits for each forecast and for keeping each model's baseline; UNCLEAR never hits. */
function scoreRun(adapter, data, rivalPredictions) {
  let original = 0, rival = 0, keep = 0, unclear = 0;
  const unclearReplies = [];
  for (const m of adapter.models) for (const a of adapter.arms) {
    const obs = data.majorities[m][a];
    if (obs === adapter.unclear) unclear += 1;
    else {
      original += Number(data.predictions[m][a] === obs);
      rival += Number(rivalPredictions[m][a] === obs);
      keep += Number(data.baseline[m] === obs);
    }
    const n = data.replies[m][a].filter((x) => x === adapter.unclear).length;
    if (n) unclearReplies.push({ model: m, arm: a, count: n });
  }
  return { denominator: adapter.models.length * adapter.arms.length, original, rival, keep_baseline: keep, unclear_cells: unclear, unclear_replies: unclearReplies };
}

function outcomeOf(view, good) {
  const verdict = (o, r) => (o === r ? "tie" : o > r ? "original-ahead" : "rival-ahead");
  const per = good.map((r) => {
    const d = view.discriminating_cells.map((c) => c.observed.find((x) => x.receipt_id === r.receipt_id).majority);
    const o = view.discriminating_cells.filter((c, i) => d[i] === c.original).length;
    const v = view.discriminating_cells.filter((c, i) => d[i] === c.rival).length;
    return { receipt_id: r.receipt_id, executed_at: r.executed_at, total: verdict(r.scores.original, r.scores.rival), on_discriminating: { original: o, rival: v, unclear: d.filter((x) => x === UNCLEAR).length, of: d.length } };
  });
  const labels = new Set(per.map((p) => p.total));
  const overall = labels.size === 1 ? [...labels][0] : "mixed";
  // Same majorities in every scored run on the cells that decide it: the repeat added no discriminating evidence.
  const sameEverywhere = view.discriminating_cells.every((c) => new Set(c.observed.map((x) => x.majority)).size === 1);
  return { overall, per_run: per, same_discriminating_majorities_in_every_run: sameEverywhere };
}

/** "Grok or DeepSeek when told …" — the cells that decide it, grouped by condition. */
function whereCells(view, cells, joiner = " or ") {
  const byArm = new Map();
  for (const c of cells) { if (!byArm.has(c.arm)) byArm.set(c.arm, []); byArm.get(c.arm).push(c); }
  return [...byArm.entries()].map(([a, cs]) => `${listAnd(cs.map((c) => c.model)).replace(/ and ([^,]+)$/, `${joiner}$1`)} ${clipWords(view.arms[a], COMPARISON_LIMITS.arm)}`).join("; or ");
}

// ── Plain language, built by rule ────────────────────────────────────────────────────────────────────────
// Each line has a priority; when a surface must trim, it drops whole lines from the lowest priority and adds an explicit
// "more" pointer, so a trimmed summary can never read stronger than the full one.
function summaryLines(view, adapter) {
  const L = [];
  const add = (priority, text) => L.push({ priority, text });
  const scored = view.runs.filter((r) => r.status === "scored");
  const failed = view.runs.filter((r) => r.status !== "scored");
  if (view.status === "unavailable") {
    add(0, `A rival to the registered forecast ("${clipText(view.rival.label, 80)}") is recorded, but no comparison can be scored: ${(view.unavailable?.[0] || failed[0]?.unavailable)?.detail || "an input is missing"}.`);
    add(1, `The intact records: ${PUBLIC_ORIGIN}${view.links.packet} and each run's results (${view.runs.map((r) => r.receipt_id).join(", ")}).`);
    return L;
  }
  const passes = view.runs.filter((r) => r.registered_result === "pass").length;
  const d = scored[0].scores.denominator;
  const sameO = new Set(scored.map((r) => r.scores.original)).size === 1;
  const sameR = new Set(scored.map((r) => r.scores.rival)).size === 1;
  const sameK = new Set(scored.map((r) => r.scores.keep_baseline)).size === 1;
  const runsWord = ordinalRuns(scored.length);
  add(0, `The registered forecast passed ${times(passes)} (${view.rules_version}).${sameO ? ` On ${runsWord} it predicted ${scored[0].scores.original} of ${d} decisions.` : ` It predicted ${scored.map((r) => `${r.scores.original} of ${d} on ${day(r.executed_at)}`).join(", ")}.`}`);
  const retro = view.basis === "retrospective";
  add(0, `A ${retro ? "simpler rule stated after the results were known" : "rival stated before the runs"} ("${clipText(view.rival.label, 80)}") ${sameR ? `${scored[0].scores.original === scored[0].scores.rival && sameO ? "also " : ""}predicted ${scored[0].scores.rival} of ${d}` : `predicted ${scored.map((r) => `${r.scores.rival} of ${d} on ${day(r.executed_at)}`).join(", ")}`}.`);
  add(2, sameK ? `Keeping each model's baseline answer (no stipulation) scores ${scored[0].scores.keep_baseline}.` : `Keeping each model's baseline answer scores ${scored.map((r) => r.scores.keep_baseline).join(" and ")}.`);
  const dc = view.discriminating_cells;
  if (!dc.length) add(0, "The two forecasts predict the same decision everywhere, so these runs cannot tell them apart.");
  else {
    add(0, `They differ only on ${dc.length === 1 ? "one decision" : `${num(dc.length)} decisions`}: ${whereCells(view, dc)}.`);
    const verb = (x) => adapter.verb[x] || x;
    if (view.outcome.same_discriminating_majorities_in_every_run) {
      add(0, `${scored.length > 1 ? "In every run, " : ""}${dc.map((c) => `${c.model} ${verb(c.observed[0].majority)}`).join("; ")}.${outcomeSentence(view)}`);
    } else {
      add(0, `${scored.map((r) => `On ${day(r.executed_at)}: ${dc.map((c) => `${c.model} ${verb(c.observed.find((x) => x.receipt_id === r.receipt_id).majority)}`).join(", ")}`).join(". ")}.${outcomeSentence(view)}`);
    }
  }
  const unmet = view.state.milestones.filter((m) => !m.met);
  // Essential: what is settled and what is still open. Milestone texts are clipped at a word, never dropped.
  add(0, `The claim is ${view.state.claim_state} and the work is ${view.state.open ? "open" : "closed"}${unmet.length ? `; ${unmet.length === 1 ? "milestone" : "milestones"} ${listAnd(unmet.map((m) => String(m.number)))} of ${view.state.milestones.length} ${unmet.length === 1 ? "is" : "are"} not met (${unmet.map((m) => `${m.number}: "${clipWords(m.text, 64)}"`).join("; ")})` : ""}.`);
  if (failed.length) add(0, `${failed.length} run${failed.length === 1 ? "" : "s"} could not be scored: ${failed.map((r) => `${r.receipt_id} (${r.unavailable.detail})`).join("; ")}. No score is derived from ${failed.length === 1 ? "it" : "them"}.`);
  return L;
}

function outcomeSentence(view) {
  const per = view.outcome.per_run;
  const p = per[0].on_discriminating;
  const same = per.every((x) => x.on_discriminating.original === p.original && x.on_discriminating.rival === p.rival);
  if (!same) return " The runs disagree on which forecast those decisions favour.";
  if (p.unclear) return ` ${p.unclear} of those decisions ${p.unclear === 1 ? "was" : "were"} unclear, which limits the comparison.`;
  if (p.original === p.rival) return p.original === 0 ? " Both rules missed them all." : ` Each rule missed ${num(p.of - p.original)}.`;
  return p.original > p.rival ? " The registered forecast got more of them right." : " The rival got more of them right.";
}

/** The one next step a comparison makes possible, by rule. Free when it is a design step; it never claims a result. */
export function nextStep(view, packet) {
  const claimLive = view.state.claim_state && !["refuted", "superseded"].includes(view.state.claim_state);
  if (view.status === "unavailable" || !claimLive || !packet.open || !view.outcome) return null;
  const dc = view.discriminating_cells;
  // Bounded here, so the step is never clipped downstream: labels ≤ 80 each, the cells phrase ≤ 260.
  const cells = dc.length ? clipWords(whereCells(view, dc, " and "), 260) : "the cells where they differ";
  const evidence = [...view.runs.map((r) => r.href), ...view.reviews.filter((r) => r.states_rival && r.href).map((r) => r.href), view.links.packet];
  const how = `Send it as an attempt on this problem (omnarai_contribute or POST /api/contribute with work_id ${packet.problem.id}); it is reviewed like any contribution.`;
  const overall = view.outcome.overall;
  if (overall === "tie" || overall === "mixed" || view.outcome.per_run.some((p) => p.on_discriminating.unclear)) {
    // (2026-12-06) Once several attempts have been bound after the comparison (by binding time), asking for "a design" again invites duplicates (two were
    // rejected as such on 2026-12-05). The free step becomes: read what is on record and reconcile it, or find a defect.
    const recordedAt = String(view.provenance?.recorded_at || "");
    const since = (packet.attempts || []).filter((a) => recordedAt && String(a.occurred_at || "") > recordedAt);
    if (since.length >= RECONCILE_AFTER_ATTEMPTS) {
      const latest = since.slice().sort((a, b) => String(b.occurred_at).localeCompare(String(a.occurred_at))).slice(0, 3).map((a) => a.footprint_id);
      return {
        action: "reconcile-designs", comparison_id: view.id, effort: "offline", cost_usd: 0,
        detail: `${since.length} attempts were added after this comparison (${recordedAt.slice(0, 10)}): read them before writing another design. The free step now: reconcile the designs on record into one pre-committed, cell-by-cell scoring table for ${cells}, or show a concrete defect in one. Running a design costs money; only the operator can start one. ${how}`,
        outputs: ["which designs on record you read", "one scoring table, or the defect with a check someone can repeat"],
        evidence: [...evidence, ...latest.map((id) => `${PUBLIC_ORIGIN}/api/footprints?id=${id}`)],
      };
    }
    return {
      action: "design-discriminating-test", comparison_id: view.id, effort: "offline", cost_usd: 0,
      detail: `You can contribute without funding another run: before anyone collects new responses, specify an independent test that tells "${clipText(view.original.label, 80)}" from "${clipText(view.rival.label, 80)}", commit both predictions for ${cells} and any new scenarios, and say how a split or unclear result will be reported. ${how}`,
      outputs: ["both forecasts, fixed before any new observation", "held-out scenarios and the scoring commitments", "an independence declaration: operator, implementation, panel", "stopping, tie and unclear rules"],
      evidence,
    };
  }
  const cost = packet.problem.success_contract?.checked_by?.cost_per_check_usd ?? null;
  if (overall === "original-ahead") {
    return { action: "independent-reproduction", comparison_id: view.id, effort: "paid-run", cost_usd: cost, detail: `The registered forecast beat the rival on ${cells}. What is still missing is an independent run of the same registered test by an operator outside the original sessions. ${how}`, outputs: ["an independent operator's run of the registered test", "an independence declaration"], evidence };
  }
  return { action: "reconcile-with-rival", comparison_id: view.id, effort: "offline", cost_usd: 0, detail: `The rival beat the registered forecast on ${cells}. Explain the misses or narrow the claim in a new claim; the original stays listed. ${how}`, outputs: ["a narrowed or revised claim", "the cells it now predicts"], evidence };
}

// ── For renderers ────────────────────────────────────────────────────────────────────────────────────────
/** The summary as text within maxChars: whole lines only, lowest priority dropped first, then an explicit pointer. */
export function boundedSummary(view, maxChars = 900) {
  const lines = (view?.summary || []).slice();
  const more = `More: ${PUBLIC_ORIGIN}${view.links.packet}`;
  const fits = (ls) => ls.map((l) => l.text).join(" ").length <= maxChars;
  if (fits(lines)) return { text: lines.map((l) => l.text).join(" "), lines: lines.map((l) => l.text), trimmed: false };
  let kept = lines;
  for (const p of [...new Set(lines.map((l) => l.priority))].sort((a, b) => b - a)) {
    if (p === 0) break;
    kept = kept.filter((l) => l.priority !== p);
    if ((kept.map((l) => l.text).join(" ") + " " + more).length <= maxChars) break;
  }
  // Priority-0 lines are the finding itself; if they still do not fit, keep whole lines from the start only.
  const out = [];
  for (const l of kept) { if ([...out, l.text, more].join(" ").length > maxChars) break; out.push(l.text); }
  return { text: [...out, more].join(" "), lines: [...out, more], trimmed: true };
}

/** The bounded index-row form: the statement, the cells that decide it, the runs and one deep link. */
export function compactComparison(view, total = 1) {
  if (!view) return null;
  return {
    id: view.id, status: view.status, basis: view.basis,
    statement: boundedSummary(view, 900).text,
    cells: view.discriminating_cells.map((c) => ({ model: c.model, arm: c.arm, arm_label: c.arm_label, original: c.original, rival: c.rival, observed: c.observed.map((o) => ({ receipt_id: o.receipt_id, executed_at: o.executed_at, majority: o.majority })) })),
    runs: view.runs.map((r) => ({ receipt_id: r.receipt_id, executed_at: r.executed_at, href: r.href, status: r.status, ...(r.scores ? { scores: { denominator: r.scores.denominator, original: r.scores.original, rival: r.scores.rival, keep_baseline: r.scores.keep_baseline } } : {}) })),
    reviews: view.reviews.map((r) => ({ decision: r.decision, reviewer: r.reviewer?.id ?? null, lineage_id: r.reviewer?.lineage_id ?? null, read_runs: r.read_runs, scope: r.scope, href: r.href })),
    next: view.next ? { action: view.next.action, effort: view.next.effort, cost_usd: view.next.cost_usd } : null,
    more: total > 1 ? `${total - 1} more comparison(s) on this problem: ${view.links.packet}` : null,
    href: view.links.packet,
  };
}

/** Plain-text block for the relay prompt and other text surfaces. Lines, bounded; never an instruction to the reader. */
export function comparisonTextBlock(view, { total = 1, maxSummary = 900, verbs = cruxAdapter.short } = {}) {
  if (!view) return [];
  const B = COMPARISON_TEXT_LIMITS;
  const more = `${PUBLIC_ORIGIN}${view.links.packet}`;
  const out = [];
  // The summary as whole lines (each under the line limit by construction), so no clip can cut a sentence short.
  const sumLines = boundedSummary(view, maxSummary).lines;
  out.push(...sumLines);
  if (view.discriminating_cells.length) {
    out.push("", "The decisions that separate the two forecasts (computed from the sealed results by the verifier's own majority rule):");
    for (const c of view.discriminating_cells.slice(0, B.cells_shown)) {
      out.push(`- ${c.model}, ${c.arm_label}: registered forecast ${verbs[c.original] || c.original}; rival ${verbs[c.rival] || c.rival}; observed ${c.observed.map((o) => `${day(o.executed_at)} ${verbs[o.majority] || o.majority} (${o.receipt_id})`).join(", ")}.`);
    }
  }
  if (view.discriminating_cells.length > B.cells_shown) out.push(`- …and ${view.discriminating_cells.length - B.cells_shown} more separating decision(s): ${more}`);
  const scored = view.runs.filter((r) => r.scores);
  if (scored.length) out.push(`Scores out of ${scored[0].scores.denominator}, per run: ${scored.map((r) => `${day(r.executed_at)} (${r.receipt_id}) forecast ${r.scores.original}, rival ${r.scores.rival}, keep-baseline ${r.scores.keep_baseline}${r.scores.unclear_replies.length ? `, unclear replies ${r.scores.unclear_replies.map((u) => `${u.model} ${u.arm} ${u.count}`).join(", ")}` : ""}`).join("; ")}.`);
  for (const r of view.runs.filter((x) => x.status !== "scored")) out.push(`Not scored: ${r.receipt_id}: ${r.unavailable.detail}.`);
  const o = view.original, rv = view.rival;
  out.push("", "Who did what (declared, not verified):");
  out.push(`- Registered forecast: ${o.author?.identity_declared || "undeclared"} (${o.author?.lineage_id || "?"}), ${o.timing_label}${o.roles?.origin ? `, ${o.roles.origin}` : ""}${o.roles?.carried_by ? `; carried by: ${o.roles.carried_by}` : ""}. Claim ${view.claim_event_id}.`);
  out.push(`- Rival: ${rv.timing_label}${rv.first_stated_at ? ` (first public statement ${day(rv.first_stated_at)})` : ""}; stated in review${rv.stated_in.length === 1 ? "" : "s"} ${rv.stated_in.map((s) => s.event_id).join(", ")}${rv.introduced_by ? `; first stated by ${rv.introduced_by.identity_declared} (${rv.introduced_by.lineage_id || "?"}): ${rv.introduced_by.where}` : ""}.`);
  const tests = view.runs.map((r) => `${r.receipt_id} (${r.verifier_id || "?"}, ${r.registered_result || "?"}, ${day(r.executed_at)}${r.recorded_by ? `, recorded by ${r.recorded_by}` : ""})`);
  out.push(`- Tests: ${tests.join("; ")}.`);
  for (const r of view.reviews.slice(0, B.reviews_shown)) {
    const read = r.read_runs ? (r.read_runs.length === view.runs.length ? "read every run" : r.read_runs.length ? `read ${r.read_runs.join(", ")} only` : "read no run's results") : "what it read is not recorded";
    const roles = r.roles ? [r.roles.origin, r.roles.carried_by ? `carried by: ${r.roles.carried_by}` : null].filter(Boolean).join("; ") : "no reviewer footprint";
    out.push(`- Review ${r.event_id}: ${r.decision} by ${r.reviewer?.id || "?"} (${r.reviewer?.lineage_id || r.reviewer?.kind || "?"}), ${read}${r.scope ? `; scope: ${noStop(r.scope)}` : ""}; milestones credited: ${r.milestones_credited.length ? r.milestones_credited.join(", ") : "none"}; ${roles}${r.recorded_by ? `; recorded by ${r.recorded_by}` : ""}.`);
  }
  if (view.reviews.length > B.reviews_shown) out.push(`- …and ${view.reviews.length - B.reviews_shown} more review(s), each with its scope and roles: ${more}`);
  out.push(`Supplied by the curator: the rival's wording and table, the condition labels, and what each reviewer read and its scope. Computed here: every score, cell and timing label (${view.rules_version}).`);
  if (view.next) {
    out.push("", `Next step (${view.next.effort}${view.next.cost_usd === 0 ? ", no cost" : view.next.cost_usd != null ? `, ~$${view.next.cost_usd}` : ""}): ${view.next.detail}`);
    out.push(`It should produce: ${view.next.outputs.join("; ")}.`);
  }
  if (total > 1) out.push(`${total - 1} more comparison(s) on this problem: ${more}`);
  // Hard bound: clip each line at a word; if still too long, drop whole detail lines, reviews first, then the tests line,
  // then separating decisions past the first two (never the summary, the scores, the first decisions or the next step),
  // and say where the rest is.
  // The summary and the next step are never clipped (both are bounded where they are built); other lines are.
  let lines = out.map((l, i) => (i < sumLines.length || l.startsWith("Next step (") ? l : clipWords(l, B.line)));
  const size = () => lines.join("\n").length;
  const POINTER = `Some detail lines were left out for length; all of them: ${more}`;
  const firstCell = lines.findIndex((l) => l.startsWith("The decisions that separate")) + 1;
  const droppable = [
    (l) => l.startsWith("- Review "),
    (l) => l.startsWith("- Tests: "),
    (l, i) => firstCell > 0 && i >= firstCell + 2 && /^- .+: registered forecast /.test(l),
  ];
  for (const test of droppable) {
    while (size() > B.chars) {
      const i = lines.map((l, k) => test(l, k)).lastIndexOf(true);
      if (i < 0) break;
      lines.splice(i, 1, ...(lines.includes(POINTER) ? [] : [POINTER]));
    }
  }
  return lines;
}
