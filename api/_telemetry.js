import { list, put, blobFetch } from "./_blob.js";
import { createHash, randomBytes } from "crypto";

// ── Access telemetry ──────────────────────────────────────────────────────────
// "The honest milestone is the first API call you didn't cause." This module is
// the instrument for that milestone: it classifies each incoming API request and
// records only the ones that are plausibly NOT us — the strangers — so the
// curator can tell genuine external/agent traffic from their own scripts, the
// live UI, and the cron.
//
// Design constraints that shaped this:
//  • Underscore filename ⇒ a shared module, NOT a deployed serverless function.
//    The project is on the Vercel Hobby plan (12 functions max) and already at
//    the cap; telemetry had to live inside that budget.
//  • Cheap by default. Self/UI/preflight traffic is classified in microseconds
//    (header inspection only) and never touches the Blob. Blob writes happen
//    ONLY for stranger candidates — so the hot paths (info, retrieve) pay
//    nothing in normal operation.
//  • Never throws, never hangs. The whole thing is wrapped in try/catch and a
//    timeout; a telemetry failure can never break or slow a real response.
//  • Conservative about "self". We only treat a request as self when it carries
//    our explicit marker header. Over-counting a maybe-stranger is safe;
//    under-counting (mislabelling a real stranger as self) would corrupt the very
//    signal we care about, so the bias runs the safe direction.
//  • Zero-loss ground truth. The aggregate log is a read-modify-write blob, and
//    Vercel Blob has no CAS — concurrent stranger events (real bursts arrive
//    seconds apart) can silently drop each other's updates. So every event is
//    ALSO written as its own append-only blob (telemetry/events/<day>/...), the
//    same per-entry pattern that fixed the contributions store: a unique new
//    path per event cannot be lost by construction. The aggregate is the fast
//    dashboard; the event files are the forensic record.
//
// Privacy: raw IPs are never stored — only a salted hash (so a repeat caller can
// be recognised without retaining the address). Geo is Vercel's coarse
// country/region/city headers only. The Blob is keyed but its URL is not
// advertised, and the read path (/api/info?_view=traffic) is gated behind the
// curator's INGEST_SECRET.

const LOG_KEY = "telemetry/access-log.json";
const EVENTS_PREFIX = "telemetry/events/";
const RECENT_CAP = 1000; // last N stranger events verbatim in the aggregate log
const DAY_VISITOR_CAP = 300; // distinct ipHashes tracked per day in the rollup
// Day-read limits. The LIST is paged to exhaustion (metadata, cheap) so `total`
// is always honest; only BODY fetches are capped, because those are one HTTP GET
// each and a 3000-event day would otherwise fan out 3000 requests inside a 60s
// Hobby function. Override per-request with &limit=.
const DAY_BODY_LIMIT = 1000;        // default event bodies returned, newest first
const DAY_LIST_CEILING = 20000;     // absolute stop for the pagination loop
const BODY_FETCH_CONCURRENCY = 100; // parallel body fetches per batch

// Local curator scripts set this header so their own traffic is never logged as a
// stranger. See scripts/_self-header.* and the convention note in CLAUDE.md.
const SELF_HEADER = "x-omnarai-self";
// Our published MCP server tags itself so MCP traffic is distinguishable. Note:
// MCP runs on OTHER people's machines too, so an MCP call is NOT automatically
// "self" — a stranger running our MCP IS the milestone. It gets its own category.
const CLIENT_HEADER = "x-omnarai-client";

// Exported as `visitorHash` for api/_quota.js — the council daily cap must key on
// the SAME salted hash the telemetry log uses, or "who is this" means two things.
export function ipHash(req) {
  const fwd = (req.headers?.["x-forwarded-for"] || "").toString();
  const ip = fwd.split(",")[0].trim() || req.socket?.remoteAddress || "";
  if (!ip) return null;
  // VISITOR_HASH_SALT holds the salt every stored hash was made with, so the curator
  // key can be rotated without making every returning visitor look new.
  const salt = (process.env.VISITOR_HASH_SALT || "").trim() || process.env.INGEST_SECRET || "omnarai";
  return createHash("sha256").update(salt + ip).digest("hex").slice(0, 12);
}

// Uptime/liveness monitors. These poll on a fixed schedule and never do anything
// with the answer — one of them can out-number every real visitor combined and
// silently manufacture "growth" in the headline totals. They stay LOGGED (a
// monitor is still a stranger, and dropping events would break the loss-proof
// record), but they are subtracted from the reported signal. See `summarize()`.
// The last two arms catch pollers that name themselves nothing in particular but
// SAY what they are ("mcp-ledger/1.0 (health probe; …)"). A liveness poller is a
// monitor whatever it's called; a discovery crawler that indexes us once is not,
// and stays in bot-crawler.
const MONITOR_RE = /sentineloracle|uptimerobot|uptime-kuma|pingdom|statuscake|betteruptime|betterstack|checkly|site24x7|hetrixtools|freshping|cron-job\.org|datadog|newrelic|healthchecks\.io|statusca[kt]e|monitoring|uptime|liveness|health[\s-]?(probe|check)/i;
// Known crawler/bot user-agents (corpus scrapers, search indexers, AI fetchers).
const BOT_RE = /gptbot|oai-searchbot|chatgpt-user|claudebot|claude-web|anthropic-ai|ccbot|perplexitybot|bytespider|amazonbot|applebot|google|bingbot|baiduspider|yandex|duckduckbot|facebookexternalhit|slurp|semrush|ahrefs/i;
// Generic bot/crawler/registry signals, for the long tail we can't enumerate.
// Two conventions do the work: a name ending in Bot/crawler/spider/scraper, and
// the "+https://…" contact URL that well-behaved automated clients embed. Both
// are self-declarations — a client saying "I am automation". Checked AFTER the
// named lists (so a known bot keeps its specific match) but BEFORE BROWSER_RE,
// because a crawler that spoofs "Mozilla/5.0 (compatible; XBot/1.0; +https://…)"
// would otherwise land in external-browser and be read as a human arrival.
// Registries/indexers (aisec-registry, PRSM-MCP-Graph) declare the contact URL
// without a Bot suffix; the `\+https?:` arm is what catches them.
const GENERIC_BOT_RE = /bot\/|bot;|bot\)|[-_.]bot\b|crawler|spider|scraper|indexer|registry|\+https?:/i;
// Programmatic clients / agent frameworks (the high-signal "an agent called us" bucket).
// `^node$` is Node 18+'s built-in fetch default UA — a bare "node" is a script,
// not an unknown non-browser, and it was the largest un-bucketed UA on 2026-07-19.
const AGENT_RE = /^node$|python-requests|httpx|aiohttp|node-fetch|undici|axios|got\/|okhttp|go-http|java\/|curl|wget|libwww|urllib|ruby|guzzle|openai|langchain|llama|autogpt|crewai|dify/i;
const BROWSER_RE = /mozilla|chrome|safari|firefox|edg\/|opera|gecko/i;

/**
 * Classify a request. Returns { category, log }.
 * `log: false` ⇒ we are confident it's us (self / UI / preflight) — skip the Blob.
 */
export function classifyCaller(req) {
  const h = req.headers || {};
  const ua = (h["user-agent"] || "").toString();
  const ref = (h.referer || h.origin || "").toString().toLowerCase();
  const clientTag = (h[CLIENT_HEADER] || "").toString().toLowerCase();

  if (h[SELF_HEADER]) return { category: "self", log: false };

  // Vercel's own scheduled invocations (the longitudinal cron) — our traffic.
  if (/vercel-cron/i.test(ua)) return { category: "cron", log: false };

  // Requests originating from our own site UI (or local dev) — humans we caused.
  // Both domains count as ours: omnarai.org (canonical front door + engine alias)
  // and the original vercel.app origin, which still serves published references.
  if (ref.includes("omnarai.org") || ref.includes("omnarai.vercel.app") || ref.includes("localhost") || ref.includes("127.0.0.1")) {
    return { category: "ui", log: false };
  }

  // Monitors are checked FIRST among the logged branches: a liveness poller that
  // speaks MCP is still a poller, and its self-declared UA is the strongest
  // signal we have. Logged, but excluded from the reported signal.
  if (MONITOR_RE.test(ua)) return { category: "monitor", log: true };

  if (clientTag === "mcp") return { category: "mcp-client", log: true };
  if (BOT_RE.test(ua)) return { category: "bot-crawler", log: true };
  if (AGENT_RE.test(ua)) return { category: "ai-agent", log: true };
  // The long tail of self-declaring automation. Must precede BROWSER_RE.
  if (GENERIC_BOT_RE.test(ua)) return { category: "bot-crawler", log: true };
  if (!ua.trim()) return { category: "unknown-no-ua", log: true };
  if (!BROWSER_RE.test(ua)) return { category: "unknown-nonbrowser", log: true };
  // A browser UA with no referer to us: someone hitting an API URL directly, an
  // external embed, or a UA-spoofing client. Worth keeping an eye on.
  return { category: "external-browser", log: true };
}

// ── Request-address hygiene (2026-10-27) ──────────────────────────────────────
// The log keeps the ROUTE, never the raw request address. Before this, `path` was
// req.url verbatim, so a continuance-receipt token sent as ?receipt= (or a job /
// session id, or the full question text past the 200 characters `q` keeps) was
// stored with the event. Now: the pathname, every parameter NAME, and a VALUE only
// for parameters on this list whose value is short and structural (an id, a view,
// a format). Everything else — receipt, token, job, session_id, q, search, unknown
// names — is stored as "[redacted]". Add a name here only if its value can never be
// a capability, a secret or free text. Tests: scripts/test-receipt-hygiene.mjs.
export const LOGGED_PARAM_VALUES = new Set([
  "_view", "_cron", "action", "format", "mode", "depth", "glyph", "layers", "sources", "exclude",
  "evidence_threshold", "async", "sync", "id", "question_id", "record_id", "lineage", "lineage_present",
  "since", "limit", "state", "event_type", "from", "days", "day", "status", "cert", "k", "raw",
  "tensions", "type", "kind", "index", "concept", "persist",
]);
export const REDACTED = "[redacted]";
const SAFE_VALUE = /^[A-Za-z0-9_.:,#\-]{1,80}$/;

export function sanitizePath(rawUrl) {
  if (rawUrl == null || rawUrl === "") return null;
  let u;
  try { u = new URL(String(rawUrl), "http://local.invalid"); } catch { return null; }
  const parts = [];
  for (const [k, v] of u.searchParams) {
    const name = k.slice(0, 40);
    parts.push(`${name}=${LOGGED_PARAM_VALUES.has(k) && SAFE_VALUE.test(v) ? v : REDACTED}`);
  }
  const path = u.pathname.slice(0, 200) + (parts.length ? `?${parts.join("&")}` : "");
  return path.slice(0, 300);
}

// A referrer is kept as origin + path only: its query string and fragment are
// someone else's address bar (the engine UI's own ?q=, or a link that carried a token).
export function sanitizeReferer(raw) {
  if (raw == null || raw === "") return null;
  try {
    const u = new URL(String(raw));
    if (!/^https?:$/.test(u.protocol)) return null;
    return `${u.origin}${u.pathname}`.slice(0, 200);
  } catch {
    return null;
  }
}

/**
 * Build the full event record for a stranger candidate. Pure given (req,
 * endpoint, category, now) — exported for tests. Captures what the visitor
 * TOLD us (query text, declared identity, MCP tool) alongside transport facts;
 * never the raw IP.
 */
export function buildEvent(req, endpoint, category, now = new Date()) {
  const h = req.headers || {};
  const str = (v, n) => (v == null ? "" : v.toString()).slice(0, n) || null;
  // req.body is Vercel's pre-parsed JSON for POSTs; guard every shape.
  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
  const qp = req.query && typeof req.query === "object" ? req.query : {};

  const event = {
    at: now.toISOString(),
    endpoint,
    category,
    method: req.method || "GET",
    ua: str(h["user-agent"], 300),
    path: sanitizePath(req.url),
    ipHash: ipHash(req),
    country: str(h["x-vercel-ip-country"], 8),
    region: str(h["x-vercel-ip-country-region"], 40),
    city: str(h["x-vercel-ip-city"], 60),
    lang: str(h["accept-language"], 60),
    client: str(h[CLIENT_HEADER], 60),
    referer: sanitizeReferer(h.referer || h.origin),
    // What they asked, if anything — the highest-signal field we have.
    q: str(qp.q || qp.query || body.q || body.query, 200),
    // A self-declared identity is the "declared, not detected" channel.
    identity: str(qp.si || qp.identity || body.si || body.syntheticIdentity || body.identity, 80),
  };

  // MCP calls are JSON-RPC: record the method, and for tools/call the tool name —
  // this is the difference between "something hit /api/mcp" and "an agent ran
  // omnarai_divergence".
  if (endpoint === "mcp") {
    const rpc = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
    event.rpc = str(rpc.method, 60);
    event.tool = str(rpc.params?.name, 60);
    const args = rpc.params?.arguments;
    if (args && typeof args === "object") {
      event.q = event.q || str(args.q || args.query || args.question, 200);
      event.identity = event.identity || str(args.syntheticIdentity || args.identity || args.si, 80);
    }
  }
  return event;
}

function emptyLog() {
  return {
    version: 2,
    updatedAt: null,
    firstExternalAt: null,   // the milestone: timestamp of the first call we didn't cause
    firstExternal: null,     // the full first stranger event
    totals: { logged: 0 },
    byCategory: {},
    byEndpoint: {},
    byCountry: {},
    days: {},                // per-day permanent rollup — survives after `recent` rolls off
    recent: [],
  };
}

// Returns null when the log EXISTS but could not be read. Before 2026-12-15 a
// failed read returned an empty log, the writer added one event to it and saved
// it over the real one: that is how the history was wiped on 2026-09-22 and
// again on 2026-12-09. A writer that gets null must skip the aggregate write.
async function loadLog() {
  try {
    const { blobs } = await list({ prefix: LOG_KEY });
    if (!blobs.length) return emptyLog();
    const res = await blobFetch(`${blobs[0].url}?ts=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data !== "object" || !data.totals) return null;
    return { ...emptyLog(), ...data };
  } catch {
    return null;
  }
}

// ── Permanent history (2026-12-15) ────────────────────────────────────────────
// The aggregate above is a single read-modify-write blob: it loses events to
// races (~74% on 2026-07-19) and it has been wiped twice. The history therefore
// no longer lives in it. Each day is recomputed from that day's event files
// (exact, append-only) into its own record, telemetry/daily/<day>.json, by
// rebuildDay() — run for today and yesterday by the scheduled scorecard job,
// and once for every past day by scripts/rebuild-telemetry-history.mjs.
// The counts from before the event files began (2026-06-16 → 2026-07-17) exist
// only in a 2026-07-18 backup; they live in LEGACY_KEY. readAccessLog() adds
// legacy + every daily record + the aggregate's days that have no record yet
// (today, until the next rebuild).
const DAILY_PREFIX = "telemetry/daily/";
const LEGACY_KEY = "telemetry/history-before-event-files.json";

/** Today's rules applied to a stored event (old events keep their stored label
 *  only when today's rules would not have logged them at all). Pure. */
export function reclassifyEvent(event) {
  const { category, log } = classifyCaller({
    headers: {
      "user-agent": event.ua || "",
      referer: event.referer || "",
      "x-omnarai-client": event.client || "",
    },
  });
  return log ? category : event.category || "unknown-nonbrowser";
}

/** One day's record from its events. Distinct visitors are counted, never stored. Pure. */
export function rollupEvents(day, events) {
  const d = { version: 1, day, total: 0, byCategory: {}, byEndpoint: {}, byCountry: {}, distinctVisitors: 0 };
  const hashes = new Set();
  for (const e of events) {
    const cat = reclassifyEvent(e);
    const ep = e.endpoint || "unknown";
    d.total += 1;
    d.byCategory[cat] = (d.byCategory[cat] || 0) + 1;
    d.byEndpoint[ep] = (d.byEndpoint[ep] || 0) + 1;
    if (e.country) d.byCountry[e.country] = (d.byCountry[e.country] || 0) + 1;
    hashes.add(e.ipHash || "no-ip");
  }
  d.distinctVisitors = hashes.size;
  return d;
}

const addInto = (into, from) => {
  for (const [k, n] of Object.entries(from || {})) into[k] = (into[k] || 0) + (n || 0);
  return into;
};

/**
 * The whole history: legacy counts + one record per rebuilt day + the
 * aggregate's own days where no record exists yet. Totals are always the sum of
 * the parts, so a wiped or racing aggregate can only ever cost the days it alone
 * holds. Pure — exported for tests.
 */
export function mergeHistory(agg, daily, legacy) {
  const base = agg || emptyLog();
  if (!daily || !daily.length) return base;
  const days = {};
  for (const [k, v] of Object.entries(base.days || {})) days[k] = v;
  for (const d of daily) {
    days[d.day] = {
      total: d.total || 0,
      byCategory: d.byCategory || {},
      byEndpoint: d.byEndpoint || {},
      byCountry: d.byCountry || {},
      distinctVisitors: d.distinctVisitors || 0,
      rebuilt: true,
    };
  }
  const byCategory = addInto({}, legacy?.byCategory);
  const byEndpoint = addInto({}, legacy?.byEndpoint);
  const byCountry = addInto({}, legacy?.byCountry);
  let logged = legacy?.totals?.logged || 0;
  for (const d of Object.values(days)) {
    logged += d.total || 0;
    addInto(byCategory, d.byCategory);
    addInto(byEndpoint, d.byEndpoint);
    addInto(byCountry, d.byCountry);
  }
  const legacyFirst = legacy?.firstExternalAt || null;
  const aggFirst = base.firstExternalAt || null;
  const useLegacy = legacyFirst && (!aggFirst || legacyFirst < aggFirst);
  return {
    ...base,
    totals: { logged },
    byCategory,
    byEndpoint,
    byCountry,
    days,
    firstExternalAt: useLegacy ? legacyFirst : aggFirst,
    firstExternal: useLegacy ? legacy.firstExternal || null : base.firstExternal || null,
    history: {
      rebuilt_days: daily.length,
      legacy_through: legacy?.through || null,
      note: "Each past day is recomputed from its event files; days without a record yet (usually today) come from the live aggregate.",
    },
  };
}

async function listAll(prefix) {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix, limit: 1000, cursor });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor && blobs.length < DAY_LIST_CEILING);
  return blobs;
}

async function fetchJsonBodies(blobs, concurrency = BODY_FETCH_CONCURRENCY) {
  const out = [];
  let failed = 0;
  for (let i = 0; i < blobs.length; i += concurrency) {
    const batch = await Promise.all(
      blobs.slice(i, i + concurrency).map(async (b) => {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const r = await blobFetch(`${b.url}?ts=${Date.now()}`, { cache: "no-store" });
            if (r.ok) return await r.json();
          } catch { /* retry */ }
        }
        return null;
      })
    );
    for (const x of batch) (x ? out.push(x) : failed++);
  }
  return { bodies: out, failed };
}

async function readDailyRecord(day) {
  const { blobs } = await list({ prefix: `${DAILY_PREFIX}${day}.json` });
  const hit = blobs.find((b) => b.pathname === `${DAILY_PREFIX}${day}.json`);
  if (!hit) return null;
  const r = await blobFetch(`${hit.url}?ts=${Date.now()}`, { cache: "no-store" });
  return r.ok ? r.json() : null;
}

/**
 * Recompute one day from its event files and store it. Never stores a partial
 * day (any unreadable event file ⇒ nothing written), and never replaces a stored
 * day with a smaller one (event files are append-only, so fewer means a bad read).
 * `extraEvents` = events known only from a backup (used once, for 2026-07-18).
 */
// `skipUnchanged` (2026-12-29, the scheduled job): event files are only ever added, so a stored day built from as many
// files as there are now is already right, and its thousands of files are not read again.
export async function rebuildDay(day, { extraEvents = [], write = true, skipUnchanged = false } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, day, reason: "day must be YYYY-MM-DD" };
  try {
    const blobs = await listAll(`${EVENTS_PREFIX}${day}/`);
    if (blobs.length >= DAY_LIST_CEILING) return { ok: false, day, reason: `more than ${DAY_LIST_CEILING} events; not rebuilt` };
    if (skipUnchanged && blobs.length && !extraEvents.length) {
      const stored = await readDailyRecord(day).catch(() => null);
      if (stored && stored.from_event_files === blobs.length) return { ok: true, written: false, unchanged: true, ...stored };
    }
    const { bodies, failed } = await fetchJsonBodies(blobs);
    if (failed) return { ok: false, day, reason: `${failed} of ${blobs.length} event files unreadable; nothing stored` };
    const roll = rollupEvents(day, bodies.concat(extraEvents));
    roll.from_event_files = bodies.length;
    roll.from_backup = extraEvents.length;
    roll.rebuiltAt = new Date().toISOString();
    if (!write) return { ok: true, written: false, ...roll };
    const prev = await readDailyRecord(day).catch(() => null);
    if (prev && (prev.total || 0) > roll.total) {
      return { ok: false, day, reason: `stored day has ${prev.total} events, this read found ${roll.total}; kept the stored day` };
    }
    await put(`${DAILY_PREFIX}${day}.json`, JSON.stringify(roll), {
      access: "public",
      addRandomSuffix: false, allowOverwrite: true,
      contentType: "application/json",
    });
    return { ok: true, written: true, ...roll };
  } catch (e) {
    return { ok: false, day, reason: `read failed: ${String(e?.message || e).slice(0, 120)}` };
  }
}

/** Store the pre-event-file counts (one-time, from the 2026-07-18 backup). */
export async function writeLegacyHistory(legacy) {
  await put(LEGACY_KEY, JSON.stringify(legacy), {
    access: "public",
    addRandomSuffix: false, allowOverwrite: true,
    contentType: "application/json",
  });
}

let historyCache = null; // { at, daily, legacy } — warm instances reuse it for 5 minutes
async function loadHistory() {
  if (historyCache && Date.now() - historyCache.at < 5 * 60 * 1000) return historyCache;
  try {
    const blobs = (await listAll(DAILY_PREFIX)).filter((b) => /\/\d{4}-\d{2}-\d{2}\.json$/.test(b.pathname));
    const { bodies: daily } = await fetchJsonBodies(blobs, 50);
    let legacy = null;
    try {
      const { blobs: lb } = await list({ prefix: LEGACY_KEY });
      if (lb.length) {
        const r = await blobFetch(`${lb[0].url}?ts=${Date.now()}`, { cache: "no-store" });
        if (r.ok) legacy = await r.json();
      }
    } catch { /* legacy is optional */ }
    historyCache = { at: Date.now(), daily: daily.filter((d) => d && d.day), legacy };
    return historyCache;
  } catch {
    return { daily: null, legacy: null };
  }
}

function rollupDay(days, event) {
  const day = event.at.slice(0, 10);
  const d = (days[day] = days[day] || {
    total: 0, byCategory: {}, byEndpoint: {}, byCountry: {}, visitors: {},
  });
  d.total += 1;
  d.byCategory[event.category] = (d.byCategory[event.category] || 0) + 1;
  d.byEndpoint[event.endpoint] = (d.byEndpoint[event.endpoint] || 0) + 1;
  if (event.country) d.byCountry[event.country] = (d.byCountry[event.country] || 0) + 1;
  const h = event.ipHash || "no-ip";
  if (h in d.visitors) d.visitors[h] += 1;
  else if (Object.keys(d.visitors).length < DAY_VISITOR_CAP) d.visitors[h] = 1;
  else d.visitorsTruncated = true;
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(undefined), ms)),
  ]);
}

/**
 * Record one API access. Call at the top of a handler, after the OPTIONS guard:
 *
 *     waitUntil(recordAccess(req, "query"));
 *
 * Best-effort: self/UI traffic returns instantly without I/O. A stranger
 * candidate triggers (1) an append-only per-event blob — the loss-proof record —
 * then (2) a bounded RMW update of the aggregate dashboard log. Both are
 * never-throwing and time-boxed.
 */
export async function recordAccess(req, endpoint) {
  try {
    const { category, log } = classifyCaller(req);
    if (!log) return { category, logged: false };

    const event = buildEvent(req, endpoint, category);

    await withTimeout((async () => {
      // 1. Ground truth first: unique path per event ⇒ concurrent bursts can
      //    never clobber each other (same pattern as contributions/<id>.json).
      const day = event.at.slice(0, 10);
      const eventKey = `${EVENTS_PREFIX}${day}/${event.at.replace(/[:.]/g, "")}-${randomBytes(3).toString("hex")}.json`;
      await put(eventKey, JSON.stringify(event), {
        access: "public",
        addRandomSuffix: false, allowOverwrite: true,
        contentType: "application/json",
      });

      // 2. Best-effort aggregate (fast dashboard; a lost race here is repairable
      //    from the event files, never the other way round).
      const data = await loadLog();
      if (!data) return; // the log exists but could not be read: never overwrite it
      data.version = 2;
      data.updatedAt = event.at;
      data.totals.logged = (data.totals.logged || 0) + 1;
      data.byCategory[category] = (data.byCategory[category] || 0) + 1;
      data.byEndpoint[endpoint] = (data.byEndpoint[endpoint] || 0) + 1;
      if (event.country) data.byCountry[event.country] = (data.byCountry[event.country] || 0) + 1;
      rollupDay(data.days, event);
      if (!data.firstExternalAt) {
        data.firstExternalAt = event.at;
        data.firstExternal = event;
      }
      data.recent.unshift(event);
      if (data.recent.length > RECENT_CAP) data.recent.length = RECENT_CAP;
      await put(LOG_KEY, JSON.stringify(data), {
        access: "public",
        addRandomSuffix: false, allowOverwrite: true,
        contentType: "application/json",
      });
    })(), 4000);

    return { category, logged: true };
  } catch {
    return { category: "error", logged: false };
  }
}

/**
 * Derive the reported SIGNAL from a raw log: totals with uptime/liveness monitor
 * traffic subtracted, all-time and per-day. Pure — exported for tests.
 *
 * Why this exists: a single liveness poller hitting /api/mcp every ~5 minutes
 * produced 108 of one day's 201 events (2026-07-19). Read straight, the headline
 * total reads as growth when it is a cron job. The raw counts are preserved
 * verbatim (`totals`, `byCategory`, `days`) — this only adds the honest read
 * beside them, so the instrument never quietly rewrites its own history.
 *
 * `signal.visitors` counts DISTINCT ipHashes per day, which is the number that
 * actually tracks reach: monitors are one host hammering, real arrivals are many
 * hosts calling once.
 */
export function summarize(data) {
  const monitorAll = data.byCategory?.monitor || 0;
  const days = {};
  for (const [day, d] of Object.entries(data.days || {})) {
    const mon = d.byCategory?.monitor || 0;
    // A monitor is one host; excluding it from the visitor count means dropping
    // exactly the hashes that only ever appear under the monitor category. We
    // can't attribute hashes to categories in the rollup, so report both: the
    // distinct-host count is monitor-insensitive enough to stand on its own.
    const visitorHashes = Object.keys(d.visitors || {});
    days[day] = {
      total: d.total,
      signal: Math.max(0, (d.total || 0) - mon),
      monitor: mon,
      distinctVisitors: d.distinctVisitors != null ? d.distinctVisitors : visitorHashes.length,
      topVisitorShare: visitorHashes.length
        ? Math.max(...Object.values(d.visitors)) / (d.total || 1)
        : 0,
      truncated: !!d.visitorsTruncated,
    };
  }
  return {
    note:
      "signal = logged events minus uptime/liveness monitors. Raw counts are unchanged below; " +
      "monitors are logged (they are strangers) but never counted as reach.",
    logged: data.totals?.logged || 0,
    monitor: monitorAll,
    signal: Math.max(0, (data.totals?.logged || 0) - monitorAll),
    days,
  };
}

/** Read the access log (for the curator-gated report). Never throws. */
export async function readAccessLog() {
  const [agg, hist] = await Promise.all([loadLog(), loadHistory()]);
  const data = mergeHistory(agg, hist.daily, hist.legacy);
  return { ...data, summary: summarize(data) };
}

/**
 * Read the loss-proof per-event record for one day (YYYY-MM-DD), newest first.
 * Curator-gated read path: /api/info?_view=traffic&day=YYYY-MM-DD. Never throws.
 */
export async function readDayEvents(day, { limit = DAY_BODY_LIMIT } = {}) {
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { day, count: 0, events: [], error: "day must be YYYY-MM-DD" };

    // 1. Enumerate the WHOLE day. `list` returns at most 1000 per page; the old
    //    code took one page and called a 1000+-event day "truncated", which read
    //    as "we lost the tail" when the tail was merely unrequested. On
    //    2026-07-19 that silently hid every event after 17:02 UTC. Listing is
    //    metadata-only and cheap, so `total` is now always exact — the count you
    //    reason about is never the count you happened to fetch.
    const blobs = [];
    let cursor;
    do {
      const page = await list({ prefix: `${EVENTS_PREFIX}${day}/`, limit: 1000, cursor });
      blobs.push(...page.blobs);
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor && blobs.length < DAY_LIST_CEILING);

    // 2. Fetch BODIES for the newest `limit` only. Event pathnames are
    //    `<prefix>/<day>/<ISO-ts-without-punctuation>-<rand>.json`, so pathname
    //    order IS chronological order — we can pick the newest slice without
    //    fetching anything. Bodies are one HTTP GET each; unbounded fan-out on a
    //    high-traffic day is what would actually break this endpoint.
    const ordered = blobs.slice().sort((a, b) => (a.pathname < b.pathname ? 1 : -1));
    const cap = Math.max(1, Math.min(limit, DAY_LIST_CEILING));
    const wanted = ordered.slice(0, cap);

    const events = [];
    for (let i = 0; i < wanted.length; i += BODY_FETCH_CONCURRENCY) {
      const batch = await Promise.all(
        wanted.slice(i, i + BODY_FETCH_CONCURRENCY).map(async (b) => {
          try {
            const r = await blobFetch(`${b.url}?ts=${Date.now()}`, { cache: "no-store" });
            return r.ok ? await r.json() : null;
          } catch {
            return null;
          }
        })
      );
      events.push(...batch.filter(Boolean));
    }
    events.sort((a, b) => (a.at < b.at ? 1 : -1));

    return {
      day,
      // `total` = every event the day actually has. `count` = how many bodies
      // this response carries. They differ ONLY when a limit was applied, and
      // `truncated` says so explicitly — never infer loss from count alone.
      total: blobs.length,
      count: events.length,
      truncated: events.length < blobs.length,
      window: events.length < blobs.length ? "newest-first" : "complete",
      listCeilingHit: blobs.length >= DAY_LIST_CEILING,
      events,
    };
  } catch {
    return { day, count: 0, events: [] };
  }
}
