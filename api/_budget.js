// ── Hard compute-spend ceiling ────────────────────────────────────────────────
// A guaranteed cap on real model spend, measured over a ROLLING 30-day window.
// The council (5 frontier calls/run) is the front-page primary action, and the
// deliberation + trace + longitudinal-cron paths all spend too. This module is
// the guarantee the curator asked for: "I don't want my compute costs to exceed
// $100 in any rolling 30-day period" — traffic may still CALL a spending action,
// but once the window's spend would cross the ceiling the action stops being
// actionable and the caller is pointed at the free, already-captured Atlas.
//
// Design constraints, and how this file answers them:
//
//  1. NO read-modify-write. Vercel Blob has no CAS; a consolidated dollar counter
//     would silently drop concurrent increments — and for a BUDGET, a dropped
//     increment means under-counting, i.e. OVER-spending. So spend is recorded as
//     one marker blob per run, and the dollar amount is encoded IN THE PATHNAME
//     (microdollars). Summing the window is therefore a LIST + parse of pathnames
//     — no body fetches, exact under concurrency, same discipline as _quota.js.
//
//  2. FAIL CLOSED — the opposite of _quota.js. The daily-cap ledger fails OPEN
//     (a blob outage must never block a visitor from the flagship action; the
//     worst case is a recoverable bill). This ledger IS the bill guard, so if it
//     cannot PROVE we are under budget, it must refuse to spend. An outage that
//     makes us blind is exactly when an unbounded spend could run away.
//
//  3. Record the ESTIMATE, not the measured token cost. Per-run costs are
//     conservative, rounded-UP flat estimates. Charging our own ledger the
//     estimate (which is >= the real per-run cost) guarantees the real provider
//     bill lands at or below what the ledger believes we spent — the safe
//     direction. Measuring actual tokens would track more precisely but could
//     under-record when a run comes in cheap, drifting us toward the real cap.
//
//  4. A margin below the stated cap. Blob is not transactional, so N runs can all
//     read "under budget" at once and each spend. Stopping at (cap - margin)
//     leaves headroom for that overshoot: at ~$0.12/run a $5 margin absorbs ~40
//     simultaneous runs before the true $100 could be touched. The unbypassable
//     floor is still provider-side spend limits — this is the graceful layer.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { list, put, blobFetch } from "./_blob.js";

const PREFIX = "budget/spend/";
const CONFIG_KEY = "budget/config.json"; // runtime override — adjust the cap without a redeploy
const DEFAULT_CAP_USD = 100;
const DEFAULT_MARGIN_USD = 5; // stop at cap - margin, to absorb concurrent overshoot
const DEFAULT_WARN_FRACTION = 0.8; // "approaching" once spend crosses this share of the ceiling
const WINDOW_DAYS = 30;

// Conservative, rounded-UP per-run estimates (see constraint 3). Keyed by the
// spending "kind" each call site declares. An unknown kind charges the max known
// estimate rather than $0 — the safe default.
const COST_USD = {
  council: 0.12, // 5 frontier members + synthesis pass + moderation gate
  cron: 0.12, //    the daily longitudinal council run (same shape as council)
  // The frontier-track run: five flagship reasoning models + synthesis. Booked at a
  // worst-case bound, not the typical cost. Measured 2026-11-18 (one run of
  // `scripts/test-council.js --frontier`): about $0.09 (members $0.045, Sonnet
  // synthesis $0.04), about $0.10 at Gemini 4's 2026-12-01 prices. The bound from
  // each member's output cap at those prices is about $0.27.
  cron_frontier: 0.35,
  trace: 0.08, //   baseline + augmented + delta = 3 Sonnet passes
  query: 0.04, //   one Sonnet deliberation (+ Haiku classifier)
  crux: 0.02, //    tensions repair "crux": one Sonnet call, max 900 output tokens (~$0.015)
  synthesis: 0.03, // tensions repair "synthesis-drafted": one Sonnet call, max 1200 output tokens (~$0.02)
};

export function budgetCapUsd() {
  const n = parseFloat(process.env.BUDGET_CAP_USD || "");
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_CAP_USD;
}

export function budgetMarginUsd() {
  const n = parseFloat(process.env.BUDGET_SOFT_MARGIN_USD || "");
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_MARGIN_USD;
}

export function budgetWarnFraction() {
  const n = parseFloat(process.env.BUDGET_WARN_FRACTION || "");
  return Number.isFinite(n) && n > 0 && n < 1 ? n : DEFAULT_WARN_FRACTION;
}

export function effectiveCeilingUsd() {
  return Math.max(0, budgetCapUsd() - budgetMarginUsd());
}

// ── Runtime-adjustable override (extend/adjust without a redeploy) ────────────
// A single operator-set config blob. Precedence at read time: this override >
// env vars > built-in defaults. Env stays the durable floor (survives an override
// reset); the override is the "raise the ceiling NOW during a surge" lever. RMW is
// safe here — it's a single operator writing occasionally, never concurrent runs.
export async function readBudgetConfig() {
  try {
    const { blobs } = await list({ prefix: CONFIG_KEY });
    if (!blobs.length) return {};
    const res = await blobFetch(`${blobs[0].url}?ts=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return {};
    const cfg = await res.json();
    return cfg && typeof cfg === "object" ? cfg : {};
  } catch {
    return {};
  }
}

export async function writeBudgetConfig(patch) {
  const current = await readBudgetConfig();
  const next = { ...current };
  // Only accept well-formed numbers; ignore junk so a bad write can't disable the cap.
  if (Number.isFinite(patch?.cap_usd) && patch.cap_usd > 0) next.cap_usd = patch.cap_usd;
  if (Number.isFinite(patch?.margin_usd) && patch.margin_usd >= 0) next.margin_usd = patch.margin_usd;
  if (Number.isFinite(patch?.warn_fraction) && patch.warn_fraction > 0 && patch.warn_fraction < 1) next.warn_fraction = patch.warn_fraction;
  next.updated_at = new Date().toISOString();
  await put(CONFIG_KEY, JSON.stringify(next), {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: false, allowOverwrite: true,
  });
  return next;
}

// Clear the override so resolution falls back to env/defaults. Writes an empty
// config (no cap/margin/warn keys) rather than deleting, so a stale CDN read can
// never resurrect an old cap.
export async function resetBudgetConfig() {
  await put(CONFIG_KEY, JSON.stringify({ updated_at: new Date().toISOString() }), {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: false, allowOverwrite: true,
  });
  return {};
}

// Merge the override over env/defaults. Never throws — a config read failure
// falls back to env/defaults, which are always safe (they can only be MORE
// conservative than an override that raised the cap).
export async function resolveBudgetConfig() {
  const cfg = await readBudgetConfig();
  const cap = Number.isFinite(cfg.cap_usd) && cfg.cap_usd > 0 ? cfg.cap_usd : budgetCapUsd();
  const margin = Number.isFinite(cfg.margin_usd) && cfg.margin_usd >= 0 ? cfg.margin_usd : budgetMarginUsd();
  const warnFraction = Number.isFinite(cfg.warn_fraction) && cfg.warn_fraction > 0 && cfg.warn_fraction < 1
    ? cfg.warn_fraction : budgetWarnFraction();
  const overridden = ["cap_usd", "margin_usd", "warn_fraction"].some((k) => Number.isFinite(cfg[k]));
  return { cap, margin, ceiling: Math.max(0, cap - margin), warnFraction, source: overridden ? "override" : "env", updatedAt: cfg.updated_at || null };
}

export async function resolvedCeilingUsd() {
  return (await resolveBudgetConfig()).ceiling;
}

// Pure — the "approaching" logic, exported for tests. Returns ok | approaching |
// exhausted for a given spend against a ceiling.
export function spendLevel(spent, ceiling, warnFraction = DEFAULT_WARN_FRACTION) {
  if (!(ceiling > 0)) return "exhausted";
  if (spent >= ceiling) return "exhausted";
  if (spent >= ceiling * warnFraction) return "approaching";
  return "ok";
}

export function estimatedCostUsd(kind) {
  const c = COST_USD[kind];
  if (Number.isFinite(c)) return c;
  // Unknown kind → charge the most expensive known estimate (conservative).
  return Math.max(...Object.values(COST_USD));
}

export function costTable() {
  return { ...COST_USD };
}

// The set of UTC day-strings inside the rolling window: today plus the previous
// (WINDOW_DAYS - 1) days. Day-bucket granularity means the summed window spans
// between 29 and 30 full days of data — the extra partial day is included, which
// is the conservative (stop-sooner) direction.
function windowDaySet() {
  const set = new Set();
  const now = Date.now();
  for (let i = 0; i < WINDOW_DAYS; i++) {
    set.add(new Date(now - i * 86400000).toISOString().slice(0, 10));
  }
  return set;
}

// Sum spend (USD) inside the rolling window by LISTing marker blobs and parsing
// the microdollar amount out of each pathname. THROWS on a list failure — the
// caller (checkBudget) turns that into a fail-closed refusal.
//
// 2026-12-18 (round 44): a settled reservation counts its real spend in place of
// its estimate (see "Settle records" below). With no settle record the sum is the
// same integer of microdollars as before, divided the same way.
export async function spentLast30DaysUsd() {
  return (await windowLedger()).spent;
}

// The window as the ledger sees it: every marker's microdollars, plus the settle
// adjustment. THROWS on a list failure of either prefix.
export async function windowLedger() {
  const days = windowDaySet();
  let micros = 0;
  const markers = new Map(); // pathname -> microdollars, for the markers inside the window
  const markerUrls = new Map(); // pathname -> url, for the one body read of a marker a settle record names
  let cursor;
  do {
    const page = await list({ prefix: PREFIX, cursor, limit: 1000 });
    for (const b of page.blobs || []) {
      // pathname: budget/spend/<YYYY-MM-DD>/<ts>__<rand>__<micros>.json
      const parts = b.pathname.split("/");
      const day = parts[2];
      if (!days.has(day)) continue;
      const m = /__(\d+)\.json$/.exec(parts[parts.length - 1] || "");
      if (m) {
        micros += parseInt(m[1], 10);
        markers.set(b.pathname, parseInt(m[1], 10));
        markerUrls.set(b.pathname, b.url);
      }
    }
    cursor = page.hasMore ? page.cursor : null;
  } while (cursor);
  const { records, kinds } = await readSettleRecords(markers, markerUrls);
  const settle = settleLedger(markers, records, kinds);
  const total = micros + settle.adjustMicros;
  return { spent: total / 1e6, markerMicros: micros, totalMicros: total, markers, markerUrls, records, kinds, settle };
}

// ── Settle records (2026-12-18, round 44; policy of xz, 18 Dec 2026, relay #34; round 46 fix) ──
// A local run reserves its ESTIMATE before it spends (scripts/budget-preflight.mjs).
// Once the run is over, the operator can settle that one reservation with the run's
// REAL spend, read from the run's own spend file, under a curator act
// (scripts/budget-settle.mjs). The window then counts the real spend in place of the
// reservation, on the reservation's own day, so it ages out when the reservation
// would have.
//
//   budget/settle/<reservation day>/<reservation file stem>__<8 hex>__<real micros>.json
//
// The body is one canonical JSON text (settleBody, schema budget-settle/3). The
// curator's policy (docs/budget-settle/README.md, "The curator's answers") is
// enforced HERE as well as in the CLI, so a record that does not meet it is ignored
// and the reservation counts in full:
//   Q1 the amount is the run's spend file's `spent_usd`, and the spend file is the
//      reservation's OWN (round 46, Dot R46-F1/F2): the record carries the spend file's
//      whole text (proof.text) and its sha256; the reader re-hashes the text, parses it
//      with a strict parser (any duplicate key anywhere refuses; exactly one top-level
//      `spent_usd`, a plain decimal number token; a top-level `reservation` naming
//      THIS marker's pathname), and requires real_usd to be that `spent_usd` token's
//      exact text, real_usd_micros its ceiling;
//   Q2 only with a curator act (round 46, Dot R46-F3): the record carries an act
//      { dl, acted_at, mac } whose mac is an HMAC-SHA256, under a key derived from the
//      curator's credential (INGEST_SECRET), over the act payload naming this
//      reservation, its amount, the spend file's sha256, the real amount and the DL
//      number. The reader recomputes and compares it; a form-only DL is not an act;
//   Q3 only paid-run reservations: the marker's own body must say kind "study"
//      (one body read of each marker a settle record names);
//   Q4 no corrections: two or more records naming one reservation are a CONFLICT.
//      The reservation then counts at least in full, and at least the highest amount
//      among the conflicting records that would each be counted on its own; never less.
// Every other rule fails toward counting the reservation IN FULL:
//   • a settle record whose pathname or body is malformed, unreadable, or does not
//     agree with itself, with its spend file, with its act or with its marker is ignored;
//   • with no act key in the environment (INGEST_SECRET unset) no act verifies, so every
//     reservation counts in full;
//   • a settle record naming no marker inside the window changes nothing.
// A LIST failure of the settle prefix THROWS, like a list failure of the markers,
// so checkBudget refuses (fail closed).
export const SETTLE_PREFIX = "budget/settle/";
export const SETTLE_SCHEMA = "budget-settle/3";
export const SETTLE_ACT_SCHEMA = "budget-settle-act/1";
export const SETTLE_KIND = "study"; // Q3: the only marker kind a settle record may name
export const DL_RE = /^DL-\d{4}$/; // Q2: the form of the decision-log number an act names
const ACT_KEY_LABEL = "omnarai/budget-settle-act/1";
const MARKER_RE = /^budget\/spend\/(\d{4}-\d{2}-\d{2})\/((\d{4}-\d{2}-\d{2})T[0-9-]+Z__[a-z0-9]+__(\d+))\.json$/;
const SETTLE_RE = /^budget\/settle\/(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2}T[0-9-]+Z__[a-z0-9]+__\d+)__([0-9a-f]{8})__(\d+)\.json$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const isSha256 = (x) => typeof x === "string" && SHA256_RE.test(x);
const isDl = (x) => typeof x === "string" && DL_RE.test(x);
const isInstant = (x) => {
  if (typeof x !== "string" || !ISO_RE.test(x)) return false;
  const t = new Date(x);
  return !Number.isNaN(t.getTime()) && t.toISOString() === x;
};
export const sha256Hex = (text) => createHash("sha256").update(typeof text === "string" ? Buffer.from(text, "utf8") : text).digest("hex");

/** A reservation marker's parts, or null when the pathname is not a marker the settle step accepts. */
export function parseMarker(pathname) {
  const m = MARKER_RE.exec(String(pathname));
  if (!m || m[1] !== m[3]) return null;
  return { day: m[1], stem: m[2], micros: parseInt(m[4], 10) };
}

/** A settle record pathname's parts, or null when it does not parse. */
export function parseSettlePathname(pathname) {
  const m = SETTLE_RE.exec(String(pathname));
  if (!m) return null;
  return { day: m[1], reservation: `${PREFIX}${m[1]}/${m[2]}.json`, nonce: m[3], realMicros: parseInt(m[4], 10) };
}

/**
 * A decimal USD string (e.g. "0.21") to whole microdollars, rounded UP past six
 * decimals, so the window never counts less than the real spend. Plain decimals
 * only: no sign, no exponent, no spaces. Returns null when refused.
 */
export function usdToMicrosCeil(text) {
  const s = String(text);
  const m = /^(0|[1-9]\d{0,8})(?:\.(\d{1,18}))?$/.exec(s);
  if (!m) return null;
  const frac = (m[2] || "").padEnd(6, "0");
  let micros = BigInt(m[1]) * 1000000n + BigInt(frac.slice(0, 6));
  if (/[1-9]/.test(frac.slice(6))) micros += 1n;
  return Number(micros);
}

/**
 * NOTE 3 (round 46): exact decimal agreement, never "the same microdollar". "0.21" and
 * "0.210000" agree; "0.2099999" and "0.21" do not. False for anything that is not a
 * plain decimal.
 */
export function sameDecimal(a, b) {
  if (usdToMicrosCeil(a) === null || usdToMicrosCeil(b) === null) return false;
  const norm = (s) => { const [i, f = ""] = String(s).split("."); const g = f.replace(/0+$/, ""); return g ? `${i}.${g}` : i; };
  return norm(a) === norm(b);
}

// ── The strict spend-report parser (round 46, Dot R46-F1 and R46-F2) ──────────
// A small RFC 8259 scanner: it validates the whole text, refuses a duplicate key in
// ANY object (keys compared after unescaping), and returns the raw text of each
// top-level member, so the amount is the spend file's own number token, never a
// float re-printed.
class SpendReportRefused extends Error {}
function scanTopObject(text) {
  let i = 0;
  const n = text.length;
  const top = new Map();
  let topIsObject = false;
  const fail = (reason) => { throw new SpendReportRefused(reason); };
  const ws = () => { while (i < n && (text[i] === " " || text[i] === "\t" || text[i] === "\n" || text[i] === "\r")) i++; };
  const NUM = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  const str = () => {
    const s = i;
    if (text[i] !== '"') fail("not-json");
    i++;
    while (i < n) {
      const c = text.charCodeAt(i);
      if (c === 0x22) { i++; return JSON.parse(text.slice(s, i)); }
      if (c < 0x20) fail("not-json");
      if (c === 0x5c) {
        const e = text[i + 1];
        if (e !== undefined && '"\\/bfnrt'.includes(e)) { i += 2; continue; }
        if (e === "u" && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) { i += 6; continue; }
        fail("not-json");
      }
      i++;
    }
    return fail("not-json");
  };
  const value = (depth) => {
    if (depth > 64) fail("too-deep");
    ws();
    const c = text[i];
    if (c === "{") {
      if (depth === 0) topIsObject = true;
      i++;
      const keys = new Set();
      ws();
      if (text[i] === "}") { i++; return; }
      for (;;) {
        ws();
        const k = str();
        if (keys.has(k)) fail("duplicate-key");
        keys.add(k);
        ws();
        if (text[i] !== ":") fail("not-json");
        i++;
        ws();
        const start = i;
        value(depth + 1);
        if (depth === 0) top.set(k, text.slice(start, i));
        ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "}") { i++; return; }
        fail("not-json");
      }
    }
    if (c === "[") {
      i++;
      ws();
      if (text[i] === "]") { i++; return; }
      for (;;) {
        value(depth + 1);
        ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "]") { i++; return; }
        fail("not-json");
      }
    }
    if (c === '"') { str(); return; }
    for (const lit of ["true", "false", "null"]) if (text.startsWith(lit, i)) { i += lit.length; return; }
    NUM.lastIndex = i;
    const m = NUM.exec(text);
    if (!m || !m[0]) fail("not-json");
    i += m[0].length;
  };
  value(0);
  ws();
  if (i !== n) fail("not-json");
  if (!topIsObject) fail("not-an-object");
  return top;
}

/**
 * Parse one spend report (the run's spend.json) strictly. Returns
 * { ok: true, reservation, spentText, spentMicros } or { ok: false, reason }. Never throws.
 * Refused: not text, over MAX_SPEND_REPORT_CHARS ("too-large"), not JSON, not an object, any duplicate key at any depth
 * ("duplicate-key"), no top-level spent_usd ("no-spent-usd"), a spent_usd that is not
 * a plain non-negative decimal number token ("malformed-spent-usd": no sign, no
 * exponent, no string, null or array), no top-level reservation ("no-reservation"), or
 * one that is not a reservation marker pathname ("malformed-reservation").
 */
export const MAX_SPEND_REPORT_CHARS = 1000000; // a spend.json is a few KB; the record carries it whole
export function parseSpendReport(text) {
  if (typeof text !== "string") return { ok: false, reason: "unreadable" };
  if (text.length > MAX_SPEND_REPORT_CHARS) return { ok: false, reason: "too-large" };
  let top;
  try { top = scanTopObject(text); } catch (e) {
    if (e instanceof SpendReportRefused) return { ok: false, reason: e.message };
    return { ok: false, reason: "not-json" };
  }
  if (!top.has("spent_usd")) return { ok: false, reason: "no-spent-usd" };
  const spentText = top.get("spent_usd");
  const spentMicros = usdToMicrosCeil(spentText);
  if (spentMicros === null) return { ok: false, reason: "malformed-spent-usd" };
  if (!top.has("reservation")) return { ok: false, reason: "no-reservation" };
  let reservation;
  try { reservation = JSON.parse(top.get("reservation")); } catch { reservation = null; }
  if (typeof reservation !== "string" || !parseMarker(reservation)) return { ok: false, reason: "malformed-reservation" };
  return { ok: true, reservation, spentText, spentMicros };
}

// ── The settle authorization (round 47, Dot R47-F1) ───────────────────────────
// A decision-log entry authorizes a settle only through ONE structured line, at column 0 of its section:
//   SETTLE-AUTHORIZE: {"reservation":"budget/spend/…json","spend_sha256":"<64 hex>","amount_usd":"0.21","decision":"authorize"}
// The JSON after the prefix is read by the same strict scanner as a spend report (whole text, no BOM, no trailing
// content, a duplicate key anywhere refuses), with exactly these four keys, each a JSON string.
export const SETTLE_AUTHORIZE_PREFIX = "SETTLE-AUTHORIZE: ";
export const SETTLE_AUTHORIZE_KEYS = ["reservation", "spend_sha256", "amount_usd", "decision"];
export const SETTLE_AUTHORIZE_DECISION = "authorize";
export const MAX_SETTLE_AUTHORIZE_CHARS = 4096;

/**
 * Parse the JSON of one SETTLE-AUTHORIZE line (the text after the prefix) strictly. Returns
 * { ok: true, reservation, spendSha256, amountUsd } or { ok: false, reason }. Never throws.
 * Refused: not text, too large, not JSON (a BOM or trailing content included), not an object, too deep, any
 * duplicate key ("duplicate-key"), a key outside the four ("unknown-key"), a missing key ("missing-<key>"), a
 * value that is not a JSON string ("malformed-<key>"), a reservation that is not a marker pathname, a
 * spend_sha256 that is not 64 lowercase hex, an amount_usd that is not a plain non-negative decimal, and any
 * decision other than exactly "authorize" ("not-authorize": a declined or other decision is never an act).
 */
export function parseSettleAuthorization(text) {
  if (typeof text !== "string") return { ok: false, reason: "unreadable" };
  if (text.length > MAX_SETTLE_AUTHORIZE_CHARS) return { ok: false, reason: "too-large" };
  let top;
  try { top = scanTopObject(text); } catch (e) {
    if (e instanceof SpendReportRefused) return { ok: false, reason: e.message };
    return { ok: false, reason: "not-json" };
  }
  for (const k of top.keys()) if (!SETTLE_AUTHORIZE_KEYS.includes(k)) return { ok: false, reason: "unknown-key" };
  const v = {};
  for (const k of SETTLE_AUTHORIZE_KEYS) {
    if (!top.has(k)) return { ok: false, reason: `missing-${k}` };
    let x;
    try { x = JSON.parse(top.get(k)); } catch { x = null; }
    if (typeof x !== "string") return { ok: false, reason: `malformed-${k}` };
    v[k] = x;
  }
  if (!parseMarker(v.reservation)) return { ok: false, reason: "malformed-reservation" };
  if (!/^[0-9a-f]{64}$/.test(v.spend_sha256)) return { ok: false, reason: "malformed-spend_sha256" };
  if (usdToMicrosCeil(v.amount_usd) === null) return { ok: false, reason: "malformed-amount_usd" };
  if (v.decision !== SETTLE_AUTHORIZE_DECISION) return { ok: false, reason: "not-authorize" };
  return { ok: true, reservation: v.reservation, spendSha256: v.spend_sha256, amountUsd: v.amount_usd };
}

/** Q1 (kept for callers of round 45): a JSON number as plain decimal text, or null. */
export function spentUsdToDecimal(n) {
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return null;
  const s = String(n);
  return usdToMicrosCeil(s) === null ? null : s;
}

// ── The curator act (round 46, Dot R46-F3) ─────────────────────────────────────
/** The act key, derived from the curator's credential; null when INGEST_SECRET is unset (then no act verifies). */
export function settleActKey(env = process.env) {
  const s = String(env?.INGEST_SECRET || "").trim();
  return s ? createHmac("sha256", s).update(ACT_KEY_LABEL).digest() : null;
}

/** The one canonical text an act's mac covers. */
export function settleActPayload({ reservation, reservationMicros, proofSha256, realUsd, realMicros, dl, actedAt }) {
  return JSON.stringify({
    schema: SETTLE_ACT_SCHEMA,
    reservation,
    reservation_usd_micros: reservationMicros,
    proof_sha256: proofSha256,
    real_usd: realUsd,
    real_usd_micros: realMicros,
    dl,
    acted_at: actedAt,
  });
}

/** The act's mac (64 hex), or throws when there is no key. */
export function settleActMac(fields, key) {
  if (!key) throw new Error("settle: no act key (INGEST_SECRET is not set)");
  return createHmac("sha256", key).update(settleActPayload(fields)).digest("hex");
}

/** The settle record's one canonical body text. */
export function settleBody({ reservation, reservationMicros, realUsd, realMicros, proofPath, proofSha256, proofText, dl, actedAt, actMac, settledAt }) {
  return JSON.stringify({
    schema: SETTLE_SCHEMA,
    reservation,
    reservation_usd_micros: reservationMicros,
    real_usd: realUsd,
    real_usd_micros: realMicros,
    proof: { path: proofPath, sha256: proofSha256, text: proofText },
    act: { dl, acted_at: actedAt, mac: actMac },
    settled_at: settledAt,
  });
}

/**
 * Check one settle record (pathname + raw body) on its own. Returns { ok, reason, record }. Never throws.
 * `actKey` defaults to the key from the environment (settleActKey()); null means no act can verify.
 */
export function checkSettleRecord(pathname, body, { actKey } = {}) {
  const key = actKey === undefined ? settleActKey() : actKey;
  const p = parseSettlePathname(pathname);
  if (!p) return { ok: false, reason: "malformed-pathname" };
  if (typeof body !== "string") return { ok: false, reason: "unreadable-body" };
  let o;
  try { o = JSON.parse(body); } catch { return { ok: false, reason: "malformed-body" }; }
  const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
  if (!isObj(o) || !isObj(o.proof) || !isObj(o.act)) return { ok: false, reason: "malformed-body" };
  const marker = parseMarker(o.reservation);
  const fields = {
    reservation: o.reservation, reservationMicros: o.reservation_usd_micros, realUsd: o.real_usd,
    realMicros: o.real_usd_micros, proofPath: o.proof.path, proofSha256: o.proof.sha256, proofText: o.proof.text,
    dl: o.act.dl, actedAt: o.act.acted_at, actMac: o.act.mac, settledAt: o.settled_at,
  };
  // Byte-exact to the canonical text: refuses duplicate keys, extra keys, reordered keys and stray whitespace.
  if (o.schema !== SETTLE_SCHEMA || settleBody(fields) !== body) return { ok: false, reason: "malformed-body" };
  if (!marker || o.reservation !== p.reservation) return { ok: false, reason: "reservation-mismatch" };
  if (fields.reservationMicros !== marker.micros) return { ok: false, reason: "reservation-amount-mismatch" };
  if (typeof fields.realUsd !== "string" || usdToMicrosCeil(fields.realUsd) === null) return { ok: false, reason: "malformed-real-usd" };
  if (!Number.isSafeInteger(fields.realMicros) || fields.realMicros < 0 || fields.realMicros !== usdToMicrosCeil(fields.realUsd) || fields.realMicros !== p.realMicros) return { ok: false, reason: "real-amount-mismatch" };
  // B1: the digest must itself be a string of 64 lowercase hex characters (an array that prints as one is refused).
  if (typeof fields.proofPath !== "string" || !fields.proofPath.trim() || !isSha256(fields.proofSha256) || typeof fields.proofText !== "string") return { ok: false, reason: "malformed-proof" };
  // R46-F1: the pinned spend file is the one carried here, byte for byte.
  if (sha256Hex(fields.proofText) !== fields.proofSha256) return { ok: false, reason: "proof-digest-mismatch" };
  // R46-F2: one unambiguous spend report.
  const rep = parseSpendReport(fields.proofText);
  if (!rep.ok) return { ok: false, reason: `spend-report-${rep.reason}` };
  // R46-F1: the spend report is this reservation's own.
  if (rep.reservation !== o.reservation) return { ok: false, reason: "proof-not-bound-to-reservation" };
  // Q1 / B3: the amount is the spend file's own figure, exactly, never one typed beside it.
  if (rep.spentText !== fields.realUsd) return { ok: false, reason: "amount-not-from-proof" };
  // Q2 / R46-F3: a verified curator act for this reservation, this proof and this amount.
  if (!isDl(fields.dl)) return { ok: false, reason: "missing-or-malformed-dl" };
  if (!isInstant(fields.actedAt)) return { ok: false, reason: "malformed-acted-at" };
  if (!isSha256(fields.actMac)) return { ok: false, reason: "act-not-verified" };
  if (!key) return { ok: false, reason: "act-key-unavailable" };
  const want = Buffer.from(settleActMac(fields, key), "hex");
  if (!timingSafeEqual(want, Buffer.from(fields.actMac, "hex"))) return { ok: false, reason: "act-not-verified" };
  // NOTE (round 45): an impossible ISO-shaped instant is refused, never thrown.
  if (!isInstant(fields.settledAt)) return { ok: false, reason: "malformed-settled-at" };
  return { ok: true, reason: null, record: { pathname, ...fields } };
}

/** Q3: the kind a marker body declares, or null when the body is absent, not JSON, or names no kind. */
export function markerKindOf(body) {
  if (typeof body !== "string") return null;
  try {
    const o = JSON.parse(body);
    return o && typeof o === "object" && !Array.isArray(o) && typeof o.kind === "string" ? o.kind : null;
  } catch { return null; }
}

/**
 * Pure: the settle adjustment for a window. `markers` maps each in-window marker
 * pathname to its microdollars; `records` is [{ pathname, body }] (body null when
 * unread); `kinds` maps each marker a record names to the kind its body declares
 * (absent or null = unread, so no record for it counts); `actKey` defaults to the
 * environment's. Returns { adjustMicros, settled, conflicts, ignored }. The adjustment
 * for a reservation is never below what the reservation would count with no record at
 * all, except for one record, valid on its own, that settles it lower.
 */
export function settleLedger(markers, records, kinds = new Map(), { actKey } = {}) {
  const key = actKey === undefined ? settleActKey() : actKey;
  const groups = new Map(); // reservation pathname -> records naming it
  const ignored = [];
  for (const r of records || []) {
    const p = parseSettlePathname(r.pathname);
    if (!p) { ignored.push({ pathname: r.pathname, reason: "malformed-pathname" }); continue; }
    if (!groups.has(p.reservation)) groups.set(p.reservation, []);
    groups.get(p.reservation).push(r);
  }
  let adjustMicros = 0;
  const settled = [];
  const conflicts = [];
  for (const [reservation, rs] of groups) {
    if (!markers.has(reservation)) { for (const r of rs) ignored.push({ pathname: r.pathname, reason: "no-reservation-in-window" }); continue; }
    const reservationMicros = markers.get(reservation);
    const kind = kinds.get(reservation) ?? null;
    // Each record on its own: would it be counted if it were the only one?
    const valid = [];
    for (const r of rs) {
      const c = checkSettleRecord(r.pathname, r.body, { actKey: key });
      if (!c.ok) { ignored.push({ pathname: r.pathname, reason: c.reason }); continue; }
      if (c.record.reservationMicros !== reservationMicros) { ignored.push({ pathname: r.pathname, reason: "reservation-amount-mismatch" }); continue; }
      if (kind !== SETTLE_KIND) { ignored.push({ pathname: r.pathname, reason: kind === null ? "marker-kind-unread" : "not-a-study-reservation" }); continue; }
      valid.push(c.record);
    }
    if (rs.length > 1) {
      // Q4 / B2: a conflict. Count at least the reservation and at least the highest valid settled amount.
      const counted = Math.max(reservationMicros, ...valid.map((v) => v.realMicros));
      for (const v of valid) ignored.push({ pathname: v.pathname, reason: "conflict" });
      adjustMicros += counted - reservationMicros;
      conflicts.push({ reservation, reservationMicros, countedMicros: counted, records: rs.map((r) => r.pathname) });
      continue;
    }
    if (!valid.length) continue;
    adjustMicros += valid[0].realMicros - reservationMicros;
    settled.push({ reservation, reservationMicros, realMicros: valid[0].realMicros, settle: valid[0].pathname });
  }
  return { adjustMicros, settled, conflicts, ignored };
}

async function readBody(url) {
  try {
    const res = await blobFetch(`${url}?ts=${Date.now()}`, { cache: "no-store" });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

/** Q3: read one marker's body (one fetch) and return the kind it declares, or null. Never throws. */
export async function readMarkerKind(url) {
  return url ? markerKindOf(await readBody(url)) : null;
}

// LIST every settle record (THROWS on a list failure) and read the body of each one
// whose reservation is inside the window, plus the body of each marker so named
// (Q3). A body that cannot be read is null, so that record is ignored and its
// reservation counts in full. With no settle record, nothing but the LIST happens.
async function readSettleRecords(markers, markerUrls = new Map()) {
  const out = [];
  let cursor;
  do {
    const page = await list({ prefix: SETTLE_PREFIX, cursor, limit: 1000 });
    for (const b of page.blobs || []) out.push({ pathname: b.pathname, url: b.url, body: null });
    cursor = page.hasMore ? page.cursor : null;
  } while (cursor);
  const kinds = new Map();
  for (const r of out) {
    const p = parseSettlePathname(r.pathname);
    if (!p || !markers.has(p.reservation)) continue;
    r.body = await readBody(r.url);
    if (!kinds.has(p.reservation)) kinds.set(p.reservation, await readMarkerKind(markerUrls.get(p.reservation)));
  }
  return { records: out.map(({ pathname, body }) => ({ pathname, body })), kinds };
}

/**
 * Build one settle record (pathname + canonical body) from the run's spend file text
 * and the curator's act, and check it exactly as the window reader will. Throws on
 * anything the reader would ignore. Pure (no store access).
 */
export function buildSettleRecord({ reservation, proofPath, proofText, dl, actedAt, actMac, now = new Date(), nonce, actKey }) {
  const marker = parseMarker(reservation);
  if (!marker || !/^[0-9a-f]{8}$/.test(String(nonce))) throw new Error("settle: malformed input");
  const rep = parseSpendReport(proofText);
  if (!rep.ok) throw new Error(`settle: the spend report is refused (${rep.reason})`);
  const pathname = `${SETTLE_PREFIX}${marker.day}/${marker.stem}__${nonce}__${rep.spentMicros}.json`;
  const body = settleBody({
    reservation, reservationMicros: marker.micros, realUsd: rep.spentText, realMicros: rep.spentMicros,
    proofPath, proofSha256: sha256Hex(proofText), proofText, dl, actedAt, actMac, settledAt: now.toISOString(),
  });
  const c = checkSettleRecord(pathname, body, { actKey });
  if (!c.ok) throw new Error(`settle: the record would not be counted (${c.reason})`);
  return { pathname, body };
}

/**
 * Write one settle record. Never overwrites. Returns { pathname, body } (throws on a
 * malformed input, on a record the reader would ignore, or on a failed write).
 */
export async function writeSettleRecord(args) {
  const { pathname, body } = buildSettleRecord(args);
  await put(pathname, body, { access: "public", contentType: "application/json", addRandomSuffix: false, allowOverwrite: false });
  return { pathname, body };
}

/**
 * Guard for one spending action. Call BEFORE spending.
 * Returns { allowed, spent, estCost, projected, cap, margin, ceiling, remaining,
 *           windowDays, reason }.
 * On ANY ledger error, returns allowed:false (constraint 2 — fail closed).
 */
export async function checkBudget(kind) {
  const { cap, margin, ceiling, warnFraction } = await resolveBudgetConfig();
  const estCost = estimatedCostUsd(kind);
  try {
    const spent = await spentLast30DaysUsd();
    const projected = spent + estCost;
    const allowed = projected <= ceiling;
    const level = allowed ? spendLevel(spent, ceiling, warnFraction) : "exhausted";
    if (level === "approaching") {
      // Surfaces in Vercel logs while spending near the ceiling — the passive notice.
      console.warn(`[budget] APPROACHING ceiling: $${spent.toFixed(2)} of $${ceiling.toFixed(2)} spent (30d). Raise it via POST /api/info?_view=budget or BUDGET_CAP_USD.`);
    }
    return {
      allowed, spent, estCost, projected, cap, margin, ceiling, level, warnFraction,
      remaining: Math.max(0, ceiling - spent),
      windowDays: WINDOW_DAYS,
      reason: allowed ? null : "budget-exhausted",
    };
  } catch {
    return {
      allowed: false, spent: null, estCost, projected: null, cap, margin, ceiling, level: "unknown", warnFraction,
      remaining: null, windowDays: WINDOW_DAYS,
      reason: "ledger-unavailable-failclosed",
    };
  }
}

// The "limit is approaching" notice — attached to a spending endpoint's SUCCESS
// response when level === "approaching", so the operator sees it in-band. Tells
// them where they stand and, per the request, how to extend or adjust.
export function budgetNotice(budget) {
  if (!budget || budget.level !== "approaching") return null;
  const pct = budget.ceiling > 0 ? Math.round((budget.spent / budget.ceiling) * 100) : 100;
  return {
    level: "approaching",
    message: `Compute budget is ${pct}% used for the rolling ${budget.windowDays}-day window ($${budget.spent.toFixed(2)} of $${budget.ceiling.toFixed(2)}). Live model spend pauses at the ceiling.`,
    spent_usd: budget.spent,
    ceiling_usd: budget.ceiling,
    remaining_usd: budget.remaining,
    extend: {
      now_no_redeploy: "POST /api/info?_view=budget {\"cap_usd\": <new $ cap>} with Bearer INGEST_SECRET — effective immediately.",
      durable: "Set BUDGET_CAP_USD (and optionally BUDGET_SOFT_MARGIN_USD / BUDGET_WARN_FRACTION) in the environment; survives an override reset.",
    },
  };
}

/**
 * Record that a spend happened. Call AFTER a successful run (a failed run that
 * produced nothing the caller got value from spent little and should not be
 * charged — same reasoning as _quota.js's recordCouncilRun). Never throws: a
 * lost marker under-counts by one run (~$0.12), which the margin absorbs.
 */
export async function recordSpend(kind, opts = {}) {
  return (await recordSpendAt(kind, opts)).ok;
}

/**
 * recordSpend, returning the marker's pathname as well: { ok, pathname } (pathname
 * null when the write failed). Round 46: a paid run keeps this pathname and writes it
 * into its spend file as `reservation`, which is what binds the spend file to its
 * own reservation for the settle step. Never throws.
 */
export async function recordSpendAt(kind, { usd } = {}) {
  const cost = Number.isFinite(usd) ? usd : estimatedCostUsd(kind);
  const micros = Math.max(0, Math.round(cost * 1e6));
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const rand = Math.random().toString(36).slice(2, 8);
  const key = `${PREFIX}${day}/${stamp}__${rand}__${micros}.json`;
  try {
    await put(key, JSON.stringify({ at: now.toISOString(), kind, usd: cost }), {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false, allowOverwrite: true,
    });
    return { ok: true, pathname: key };
  } catch {
    return { ok: false, pathname: null };
  }
}

// Read surface for the curator / verification (never throws). Backs
// GET /api/info?_view=budget.
export async function budgetStatus() {
  const { cap, margin, ceiling, warnFraction, source, updatedAt } = await resolveBudgetConfig();
  try {
    const spent = await spentLast30DaysUsd();
    const level = spendLevel(spent, ceiling, warnFraction);
    return {
      ok: true, spent, cap, margin, ceiling,
      remaining: Math.max(0, ceiling - spent),
      level, // ok | approaching | exhausted
      warn_at_usd: +(ceiling * warnFraction).toFixed(2),
      warn_fraction: warnFraction,
      config_source: source, // "override" (live-adjusted) or "env" (default/env)
      config_updated_at: updatedAt,
      windowDays: WINDOW_DAYS,
      costs: costTable(),
      adjust: {
        extend_now: "POST /api/info?_view=budget {\"cap_usd\": <n>, \"margin_usd\"?: <n>, \"warn_fraction\"?: <0-1>} with Bearer INGEST_SECRET — no redeploy.",
        reset_override: "POST /api/info?_view=budget {\"reset\": true} — fall back to env/defaults.",
      },
    };
  } catch (e) {
    return { ok: false, error: String(e?.message || e), cap, margin, ceiling, windowDays: WINDOW_DAYS };
  }
}

// The 429 body a blocked spending endpoint returns. Shared so council / query /
// cron speak the same shape, and so an agent can branch on `code`. `freeCall` is
// the specific free alternative for the endpoint that was blocked.
export function budgetExceededBody(kind, budget, freeCall) {
  const isFailClosed = budget.reason === "ledger-unavailable-failclosed";
  return {
    error: isFailClosed
      ? "Spending is paused: the budget ledger is unreadable, so the engine cannot confirm it is under its compute ceiling and will not spend until it can."
      : `Compute budget reached for the rolling ${budget.windowDays}-day window (ceiling $${budget.ceiling.toFixed(2)}). Live model spend is paused until spend ages out of the window.`,
    code: isFailClosed ? "BUDGET_LEDGER_UNAVAILABLE" : "BUDGET_EXCEEDED",
    agent_action:
      "This is a hard, guaranteed compute-cost ceiling, not a per-visitor rate limit — it protects the operator from an unbounded bill. Everything already captured is free and uncapped: read the stored Divergence Atlas at GET /api/divergences (or /api/divergences/search?q=...), and use the free retrieval layer at GET /api/query?q=...&mode=retrieve.",
    retryable: true,
    budget: {
      window_days: budget.windowDays,
      ceiling_usd: budget.ceiling,
      spent_usd: budget.spent,
      remaining_usd: budget.remaining,
      reason: budget.reason,
    },
    suggested_next_call: freeCall || { method: "GET", url: "/api/divergences" },
  };
}
