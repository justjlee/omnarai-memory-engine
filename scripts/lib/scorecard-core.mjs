// Pure scoring logic for the weekly scorecard (scripts/scorecard.mjs). No I/O.
//
// Why this exists: the access-telemetry categories are assigned from the
// User-Agent alone, so anything that SAYS it is a browser lands in
// `external-browser` — including crawler fleets that spoof Chrome. On
// 2026-09-27..29 a rotating set of datacenter IPs (Santa Clara, Los Angeles,
// New York, Montréal) each loaded /, /explore, /world and the findings page inside
// one minute, then followed the engine's "→ kin" link and the Atlas search. Counted
// as people they made a 12/day site look like 26-36/day. These helpers separate
// "arrived like a person" from "swept like a script", and keep the rule in ONE place
// so the dashboard, the CLI and the tests cannot drift apart.

// A human opening four different pages inside a single minute is rare; a sweep does
// it by construction. Both thresholds are deliberately conservative: we would rather
// call one fast person a sweeper than let a fleet inflate the headline.
export const SWEEP_WINDOW_SEC = 60;
export const SWEEP_MIN_DISTINCT_PATHS = 4;
export const SWEEP_MIN_REQUESTS = 8;

const ts = (e) => Date.parse(e.at);

/** Group front-door events by `${day}|${ipHash}` (events without a hash get unique keys). */
function visitorKey(e, i) {
  return `${(e.at || "").slice(0, 10)}|${e.ipHash || "no-ip-" + i}`;
}

/**
 * Return the Set of visitor keys (`day|ipHash`) whose request pattern within any
 * SWEEP_WINDOW_SEC window looks scripted. Input: front-door events (any category).
 */
export function findSweepers(events) {
  const byVisitor = new Map();
  events.forEach((e, i) => {
    const k = visitorKey(e, i);
    if (!byVisitor.has(k)) byVisitor.set(k, []);
    byVisitor.get(k).push(e);
  });
  const sweepers = new Set();
  for (const [k, list] of byVisitor) {
    if (list.length < SWEEP_MIN_DISTINCT_PATHS) continue;
    const sorted = list.slice().sort((a, b) => ts(a) - ts(b));
    let lo = 0;
    for (let hi = 0; hi < sorted.length; hi++) {
      while (ts(sorted[hi]) - ts(sorted[lo]) > SWEEP_WINDOW_SEC * 1000) lo++;
      const win = sorted.slice(lo, hi + 1);
      const paths = new Set(win.map((e) => e.path));
      if (paths.size >= SWEEP_MIN_DISTINCT_PATHS || win.length >= SWEEP_MIN_REQUESTS) {
        sweepers.add(k);
        break;
      }
    }
  }
  for (const k of findFleetBursts(events).visitors) sweepers.add(k);
  return sweepers;
}

// ── Address-hopping fleets (2026-12-05) ──────────────────────────────────────
// findSweepers() catches one address loading many pages fast. It cannot catch a
// fleet that sends each request from a DIFFERENT address. On 2026-12-04/05 one
// prober did exactly that: ~525 one-page hits, all with the identical UA
// (Mac Chrome/142), no referrer, in bursts (217 in 31 minutes), and it lifted
// "people 7d" from ~230 to 750. Real people don't arrive like that: twenty
// strangers with byte-identical browsers, each opening one page and never
// coming back that day, inside ten minutes, none of them linked from anywhere.
// Every condition is required, so a genuine rush from a post (referrers, clicks
// past the first page, mixed browsers) is not touched.
export const FLEET_WINDOW_SEC = 600;
export const FLEET_MIN_ADDRESSES = 20;

/**
 * Find bursts of single-hit, no-referrer browser visitors sharing one exact UA.
 * Returns { visitors: Set of `day|ipHash` keys, bursts: [{ua, from, to, addresses}] }.
 */
export function findFleetBursts(events) {
  const browsers = events.filter((e) => e.category === "external-browser" && e.ipHash && e.ua);
  // How many front-door requests each address made that day (any category).
  const perVisitor = new Map();
  for (const e of events) {
    if (!e.ipHash) continue;
    const k = `${(e.at || "").slice(0, 10)}|${e.ipHash}`;
    perVisitor.set(k, (perVisitor.get(k) || 0) + 1);
  }
  const candidatesByUa = new Map();
  for (const e of browsers) {
    const k = `${(e.at || "").slice(0, 10)}|${e.ipHash}`;
    if (perVisitor.get(k) !== 1 || e.referer) continue;
    if (!candidatesByUa.has(e.ua)) candidatesByUa.set(e.ua, []);
    candidatesByUa.get(e.ua).push({ e, k });
  }
  const visitors = new Set();
  const bursts = [];
  for (const [ua, list] of candidatesByUa) {
    if (list.length < FLEET_MIN_ADDRESSES) continue;
    list.sort((a, b) => ts(a.e) - ts(b.e));
    let lo = 0;
    let open = null; // the burst currently being extended
    for (let hi = 0; hi < list.length; hi++) {
      while (ts(list[hi].e) - ts(list[lo].e) > FLEET_WINDOW_SEC * 1000) lo++;
      if (hi - lo + 1 >= FLEET_MIN_ADDRESSES) {
        if (!open || lo > open.last) {
          open = { ua, from: list[lo].e.at, to: list[hi].e.at, addresses: 0, last: lo - 1 };
          bursts.push(open);
        }
        for (let i = Math.max(lo, open.last + 1); i <= hi; i++) {
          visitors.add(list[i].k);
          open.addresses++;
        }
        open.last = hi;
        open.to = list[hi].e.at;
      }
    }
  }
  return { visitors, bursts: bursts.map(({ last, ...b }) => b) };
}

const SEARCH_HOSTS = /(^|\.)(google|bing|duckduckgo|ecosia|kagi|brave|yahoo|yandex|baidu|startpage|search\.brave)\./i;

export function refererHost(ref) {
  if (!ref) return null;
  try {
    return new URL(ref).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

export const isSearchReferrer = (ref) => {
  const h = refererHost(ref);
  return !!h && SEARCH_HOSTS.test(h + ".");
};

/** Day-by-day front-door numbers. `days` = array of YYYY-MM-DD, oldest first. */
export function summarizeFrontDoor(events, days) {
  const sweepers = findSweepers(events);
  const perDay = days.map((day) => {
    const ev = events.filter((e) => (e.at || "").startsWith(day));
    const browsers = ev.filter((e) => e.category === "external-browser");
    const keyed = (e) => `${day}|${e.ipHash || "no-ip"}`;
    const rawVisitors = new Set(browsers.map(keyed));
    const sweepVisitors = new Set([...rawVisitors].filter((k) => sweepers.has(k)));
    const real = [...rawVisitors].filter((k) => !sweepers.has(k));
    const distinct = (cat) => new Set(ev.filter((e) => e.category === cat).map(keyed)).size;
    return {
      day,
      real: real.length,
      sweepers: sweepVisitors.size,
      raw_browser: rawVisitors.size,
      ai_agents: distinct("ai-agent"),
      bots: distinct("bot-crawler"),
    };
  });

  const realEvents = (from, to) =>
    events.filter(
      (e) =>
        e.category === "external-browser" &&
        !sweepers.has(`${(e.at || "").slice(0, 10)}|${e.ipHash || "no-ip"}`) &&
        e.at >= from &&
        e.at < to,
    );
  return { perDay, sweepers, realEvents };
}

const tally = (list, pick, n = 6) => {
  const m = {};
  for (const x of list) {
    const k = pick(x);
    if (k) m[k] = (m[k] || 0) + 1;
  }
  return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n);
};
export { tally };

// ── Engine side ────────────────────────────────────────────────────────────
// Clients that announce themselves as machines that crawl/audit/index. A
// `tools/call` from one of these is a directory or scanner exercising the server,
// not a mind choosing to use it. Anything NOT matching is only a *candidate* for
// real use — the dashboard calls it "unidentified", never "a person".
const CRAWLER_UA = /bot|crawl|collector|audit|enricher|catalog|sync|scan|probe|check|monitor|verify|liveness|beat|proofbench|witness|glimind|sentinel|aboutbot|registry|\+https?:\/\//i;
const PROBE_TOOL = /^__verifymcp|^__probe|auth_probe/i;

export const isCrawlerUA = (ua) => CRAWLER_UA.test(ua || "");

export function summarizeEngine(events, days) {
  const perDay = days.map((day) => {
    const ev = events.filter((e) => (e.at || "").startsWith(day) && e.category !== "monitor");
    const calls = ev.filter((e) => e.endpoint === "mcp" && e.rpc === "tools/call");
    const crawler = calls.filter((e) => isCrawlerUA(e.ua) || PROBE_TOOL.test(e.tool || ""));
    const real = calls.filter((e) => !crawler.includes(e));
    const humans = new Set(ev.filter((e) => e.category === "external-browser").map((e) => e.ipHash));
    return {
      day,
      tool_calls_unidentified: real.length,
      tool_calls_crawlers: crawler.length,
      browser_visitors: humans.size,
    };
  });
  const crawlerNames = tally(
    events.filter((e) => e.category !== "monitor" && isCrawlerUA(e.ua)),
    (e) => ((e.ua || "").match(/^([A-Za-z0-9._-]+)/) || [])[1],
    10,
  );
  return { perDay, crawlerNames };
}

/** Distinct real front-door visitors inside [from, from+hours). */
export function visitorsInWindow(frontDoorEvents, sweepers, fromIso, hours) {
  const from = Date.parse(fromIso);
  const to = from + hours * 3600 * 1000;
  const seen = new Set();
  for (const e of frontDoorEvents) {
    if (e.category !== "external-browser") continue;
    const t = ts(e);
    if (t < from || t >= to) continue;
    const day = (e.at || "").slice(0, 10);
    if (sweepers.has(`${day}|${e.ipHash || "no-ip"}`)) continue;
    seen.add(e.ipHash || "no-ip");
  }
  return seen.size;
}

export const sum = (arr, pick) => arr.reduce((s, x) => s + (pick(x) || 0), 0);

// ── The machine ladder (2026-11-29) ───────────────────────────────────────────
// Omnarai is built for machine visitors first, so they get counted — but by what they DID, not by
// how many requests they sent. One registry bot sent 1,110 requests in a week; that is one service
// finding us, not 1,110 visits. Every machine is counted once per window, on the highest step it
// reached:
//   found  — a directory, index or search crawler listed or read us (counted per SERVICE, by name,
//            because crawler fleets rotate addresses)
//   looked — a machine connected (MCP handshake, tool list) or read a page/endpoint, and stopped there
//   used   — a machine asked something: an MCP tool call, a Council question (POST), or a search (?q=)
// "Left something" is the footprint count, which lives in the scorecard's `goal` block.
// Never counted, only reported: uptime checkers (category monitor); our own remote-MCP server fetching
// on a caller's behalf (it would count every remote caller twice); a source sending HAMMER_MIN_EVENTS
// or more requests in one day (the 2026-11-26 scanner sent 2,516 in an hour; the next-busiest real
// source sent 96); and a source that only ever handshakes, on a clock, in POLLER_MIN_HOURS or more
// different hours of one day (an uptime checker that doesn't say so).
export const RELAY_UA = /^omnarai-remote-mcp\//i;
export const HAMMER_MIN_EVENTS = 500;
export const POLLER_MIN_HOURS = 12;
// AI assistants fetching live for a person. Checked BEFORE the crawler rule: their user-agents carry a
// "+https://" contact link, which would otherwise file them as crawlers.
export const ASSISTANT_UA = /ChatGPT-User|Claude-User|Perplexity-User|MistralAI-User|Gemini-Deep-Research|Google-NotebookLM|DuckAssistBot/i;
const HANDSHAKE_RPC = new Set(["initialize", "notifications/initialized", "tools/list", "prompts/list", "resources/list", "server/discover", "ping"]);
const STEP = { looked: 1, used: 2 };
// A search for just "test" is a smoke test, not a question (11/22-28: 67 of them, all with no address).
const TRIVIAL_Q = /^(test|testing|ping|hello|hi|health|ok|foo|asdf)$/i;

/**
 * Did this one engine event ask Omnarai something? An MCP tool call; or, over plain HTTP, the same
 * actions the tools wrap: a question (?q=, or any POST: Council, search, contribute) or a request made
 * under a name (?identity=: orient, inheritance, kin). Reading a page or a record is only "looked".
 * The engine files many routes under endpoint "council" (orient, inheritance, concordance, footprints…),
 * so the path, not the endpoint, decides.
 */
export function isUseEvent(e) {
  if (e.endpoint === "mcp") return e.rpc === "tools/call" && !PROBE_TOOL.test(e.tool || "") && !/^__/.test(e.tool || "");
  const q = e.q == null ? "" : String(e.q).trim();
  if (q && TRIVIAL_Q.test(q)) return false;
  if ((e.method || "").toUpperCase() === "POST") return true;
  if (q) return true;
  return /[?&](q|identity)=/.test(String(e.path || ""));
}

/** The crawler/service name a user-agent announces ("HostedMCPBot", "Googlebot", …). */
export function serviceName(ua) {
  const s = String(ua || "");
  const compat = s.match(/compatible;\s*([A-Za-z][A-Za-z0-9._-]*)/);
  if (compat) return compat[1];
  return (s.match(/^([A-Za-z][A-Za-z0-9._-]*)/) || [])[1] || "unnamed";
}

/** What kind of software a machine says it is, for the "who" line ("python", "Claude-User", "omnarai-mcp"). */
function kindOf(ua) {
  const s = String(ua || "");
  if (!s) return "no name given";
  const a = s.match(ASSISTANT_UA);
  if (a) return a[0];
  const lib = s.match(/^(python-requests|python-httpx|python|aiohttp|node-fetch|node|undici|axios|curl|Go-http-client|okhttp|Java|GuzzleHttp|Deno|Bun)/i);
  return lib ? lib[1] : serviceName(s);
}

/**
 * Build the ladder for one window. `engineEvents` and `frontEvents` are raw telemetry events;
 * `fromIso`/`toIso` bound the window [from, to). Returns counts only — no hashes leave this function.
 */
export function machineLadder(engineEvents, frontEvents, fromIso, toIso) {
  const inWin = (e) => e.at >= fromIso && e.at < toIso;
  const all = [
    ...engineEvents.filter(inWin).map((e) => ({ ...e, _src: "engine" })),
    ...frontEvents.filter(inWin).map((e) => ({ ...e, _src: "front" })),
  ];
  const notCounted = { uptime_checker_requests: 0, own_relay_requests: 0, no_address_requests: 0, heavy_sources: 0, heavy_source_requests: 0, clock_pollers: 0 };

  // Pass 1: drop what never counts, and find heavy sources (per day, per address).
  const perDay = new Map();
  const kept = [];
  for (const e of all) {
    if (e.category === "monitor") { notCounted.uptime_checker_requests++; continue; }
    if (RELAY_UA.test(e.ua || "") || e.client === "mcp-remote") { notCounted.own_relay_requests++; continue; }
    if (e.category === "external-browser" && !ASSISTANT_UA.test(e.ua || "")) continue; // people: their own line
    // No address = no way to tell one machine from many (or from our own smoke tests): reported, never counted.
    if (!e.ipHash) { notCounted.no_address_requests++; continue; }
    kept.push(e);
    if (e._src === "engine") {
      const k = `${e.at.slice(0, 10)}|${e.ipHash}`;
      perDay.set(k, (perDay.get(k) || 0) + 1);
    }
  }
  const heavy = new Set();
  for (const [k, n] of perDay) if (n >= HAMMER_MIN_EVENTS) { heavy.add(k.split("|")[1]); notCounted.heavy_source_requests += n; }
  notCounted.heavy_sources = heavy.size;

  // Pass 2: sort each machine onto the highest step it reached.
  const services = new Map();          // crawler name -> requests
  const machines = new Map();          // address -> { step, assistant, hours:Map(day->Set(hour)), handshakeOnly }
  for (const e of kept) {
    if (heavy.has(e.ipHash)) continue;
    const ua = e.ua || "";
    const assistant = ASSISTANT_UA.test(ua);
    if (!assistant && (e.category === "bot-crawler" || isCrawlerUA(ua))) {
      const name = serviceName(ua);
      services.set(name, (services.get(name) || 0) + 1);
      continue;
    }
    const key = e.ipHash;
    const m = machines.get(key) || { step: 0, assistant: false, hours: new Map(), handshakeOnly: true, kind: kindOf(ua) };
    const use = isUseEvent(e);
    if (use && m.step < STEP.used) m.kind = kindOf(ua); // name it by the software that asked
    m.step = Math.max(m.step, use ? STEP.used : STEP.looked);
    m.assistant ||= assistant;
    if (!(e.endpoint === "mcp" && (e.rpc == null || HANDSHAKE_RPC.has(e.rpc) || /^notifications\//.test(e.rpc)))) m.handshakeOnly = false;
    const day = e.at.slice(0, 10);
    if (!m.hours.has(day)) m.hours.set(day, new Set());
    m.hours.get(day).add(e.at.slice(11, 13));
    machines.set(key, m);
  }
  let looked = 0, used = 0, assistants = 0;
  const lookedKinds = new Map(), usedKinds = new Map();
  const bump = (map, k) => map.set(k, (map.get(k) || 0) + 1);
  for (const m of machines.values()) {
    const clockwork = m.handshakeOnly && [...m.hours.values()].some((h) => h.size >= POLLER_MIN_HOURS);
    if (clockwork) { notCounted.clock_pollers++; continue; }
    if (m.step === STEP.used) { used++; bump(usedKinds, m.kind); } else { looked++; bump(lookedKinds, m.kind); }
    if (m.assistant) assistants++;
  }
  return {
    found_services: services.size,
    found_top: [...services.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
    looked,
    looked_kinds: [...lookedKinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6),
    used,
    used_kinds: [...usedKinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6),
    assistants_for_a_person: assistants,
    not_counted: notCounted,
  };
}

// ── Incomplete reads (2026-11-29) ─────────────────────────────────────────────
// Both telemetry readers list a day's events (cheap, exact `total`) and then open each event file. An
// event file that fails to open is DROPPED SILENTLY: the response still says 200, just with a smaller
// `count`. On 2026-11-29 the storage service throttled reads for ~2 minutes and a scheduled run published
// numbers built from 1,856 of one source's 2,516 requests without noticing. A day is "short" when it
// returned fewer events than it should have: min(total, the reader's cap). A shortfall of up to 1% is
// tolerated and reported (a single unreadable file shouldn't block the scorecard forever); more than
// that, or a day that could not be read at all, makes the run retry and then refuse to publish.
export const READ_SHORTFALL_TOLERANCE = 0.01;
export const FRONT_DOOR_BODY_CAP = 2000;   // omnarai-home/api/telemetry.js readDay → fetchBodies(…, 2000)
export const ENGINE_BODY_CAP = 5000;       // scorecard.mjs asks the engine for &limit=5000

/** How complete one day's read was. `res` = the reader's JSON (null = unreadable). */
export function readCompleteness(res, cap, day = res?.day) {
  if (!res || !Array.isArray(res.events)) return { day, unreadable: true, ok: false, expected: null, got: 0, missing: null };
  const total = Number.isFinite(res.total) ? res.total : res.events.length;
  const expected = Math.min(total, cap);
  const got = res.events.length;
  const missing = Math.max(0, expected - got);
  return { day, unreadable: false, ok: missing <= Math.floor(expected * READ_SHORTFALL_TOLERANCE), expected, got, missing };
}

/** One line a person can read on /home when a run refuses to publish. */
export function describeShort(source, rows) {
  const bad = rows.filter((r) => !r.ok);
  if (!bad.length) return null;
  const parts = bad.map((r) => (r.unreadable ? `${r.day} unreadable` : `${r.day} got ${r.got} of ${r.expected}`));
  return `${source} telemetry incomplete after retries (${parts.join("; ")}) — storage reads failed, so the numbers would be undercounts`;
}
