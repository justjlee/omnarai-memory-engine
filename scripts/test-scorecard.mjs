// Hermetic tests for the scorecard's scoring rules. No network.
//   node scripts/test-scorecard.mjs
import assert from "node:assert/strict";
import {
  findSweepers, findFleetBursts, summarizeFrontDoor, summarizeEngine, visitorsInWindow, isSearchReferrer, isCrawlerUA, refererHost,
  machineLadder, isUseEvent, serviceName, readCompleteness, describeShort,
} from "./lib/scorecard-core.mjs";

let pass = 0;
const t = (name, fn) => { try { fn(); pass++; console.log("  ok  " + name); } catch (e) { console.error("FAIL  " + name + "\n      " + e.message); process.exitCode = 1; } };

const ev = (at, path, ip, extra = {}) => ({ at, path, ipHash: ip, category: "external-browser", ...extra });
const PAGES = ["/", "/explore", "/world", "/findings/architecture-differential"];

// The 2026-09-27..29 fleet: one visitor, four pages, ~10 requests, one minute.
const sweep = (day, ip) => PAGES.flatMap((p, i) => [ev(`${day}T23:35:0${i}Z`, p, ip), ev(`${day}T23:35:0${i}Z`, p, ip)]);

t("a four-page sweep inside one minute is a sweeper", () => {
  assert.ok(findSweepers(sweep("2026-09-27", "a1")).has("2026-09-27|a1"));
});
t("a person reading one page is not a sweeper", () => {
  assert.equal(findSweepers([ev("2026-09-30T15:02:00Z", "/", "h1")]).size, 0);
});
t("a person who browses four pages over ten minutes is NOT a sweeper", () => {
  const e = PAGES.map((p, i) => ev(`2026-09-30T15:${String(i * 3).padStart(2, "0")}:00Z`, p, "h2"));
  assert.equal(findSweepers(e).size, 0);
});
t("eight rapid requests to one page still count as a sweep", () => {
  const e = Array.from({ length: 8 }, (_, i) => ev(`2026-09-30T15:00:0${i}Z`, "/", "h3"));
  assert.ok(findSweepers(e).has("2026-09-30|h3"));
});
t("same IP on different days is judged per day", () => {
  const e = [...sweep("2026-09-27", "x"), ev("2026-09-28T10:00:00Z", "/", "x")];
  const s = findSweepers(e);
  assert.ok(s.has("2026-09-27|x"));
  assert.ok(!s.has("2026-09-28|x"));
});

t("front-door summary subtracts sweepers from real visitors", () => {
  const events = [...sweep("2026-09-27", "a"), ...sweep("2026-09-27", "b"), ev("2026-09-27T01:00:00Z", "/", "p1"), ev("2026-09-27T02:00:00Z", "/", "p2")];
  const { perDay } = summarizeFrontDoor(events, ["2026-09-27"]);
  assert.deepEqual(
    { real: perDay[0].real, sweepers: perDay[0].sweepers, raw: perDay[0].raw_browser },
    { real: 2, sweepers: 2, raw: 4 },
  );
});
t("only external-browser visitors count as real (bots and agents are reported separately)", () => {
  const events = [ev("2026-09-27T01:00:00Z", "/", "p1"), { at: "2026-09-27T02:00:00Z", path: "/", ipHash: "b1", category: "bot-crawler" }, { at: "2026-09-27T03:00:00Z", path: "/", ipHash: "g1", category: "ai-agent" }];
  const { perDay } = summarizeFrontDoor(events, ["2026-09-27"]);
  assert.equal(perDay[0].real, 1);
  assert.equal(perDay[0].bots, 1);
  assert.equal(perDay[0].ai_agents, 1);
});

t("window count excludes sweepers and anything outside the window", () => {
  const events = [ev("2026-09-30T21:00:00Z", "/", "p1"), ev("2026-09-30T22:00:00Z", "/", "p2"), ev("2026-09-30T19:00:00Z", "/", "early"), ...sweep("2026-09-30", "s")];
  const { sweepers } = summarizeFrontDoor(events, ["2026-09-30"]);
  assert.equal(visitorsInWindow(events, sweepers, "2026-09-30T20:30:00Z", 24), 2);
});

t("search referrers are recognised, Reddit/none are not", () => {
  assert.ok(isSearchReferrer("https://www.google.com/"));
  assert.ok(isSearchReferrer("https://www.bing.com/"));
  assert.ok(isSearchReferrer("https://duckduckgo.com/"));
  assert.ok(!isSearchReferrer("https://www.reddit.com/r/x"));
  assert.ok(!isSearchReferrer(null));
  assert.equal(refererHost("https://www.google.com/"), "google.com");
});

t("crawler UAs are recognised; ordinary client strings are not", () => {
  for (const ua of ["MCP-Cloud-AboutBot/1.0 (+https://github.com/mcp-cloud)", "rokmcp-collector/0.2", "SaSame-MCP-Audit/0.1", "BrickBlueBot/0.1 (+https://brick.blue/bo", "MCPCatalogSync/1.0"]) assert.ok(isCrawlerUA(ua), ua);
  for (const ua of ["claude-code/2.1", "Cursor/0.42", "mcp/1.0.0", "node"]) assert.ok(!isCrawlerUA(ua), ua);
});

t("engine summary splits crawler tool calls from unidentified ones and ignores monitors", () => {
  const call = (ua, tool, cat = "mcp-client") => ({ at: "2026-09-30T10:00:00Z", endpoint: "mcp", rpc: "tools/call", tool, ua, category: cat, ipHash: "i" });
  const events = [
    call("rokmcp-collector/0.2", "omnarai_divergence"),
    call("mcp/1.0.0", "omnarai_divergence"),
    call("x", "__verifymcp_auth_probe_ab12__"),
    call("SentinelOracle/0.1", "omnarai_info", "monitor"),
  ];
  const { perDay } = summarizeEngine(events, ["2026-09-30"]);
  assert.equal(perDay[0].tool_calls_unidentified, 1);
  assert.equal(perDay[0].tool_calls_crawlers, 2);
});

// ── Machine ladder (2026-11-29) ───────────────────────────────────────────────
const W0 = "2026-11-22T00:00:00Z", W1 = "2026-11-29T00:00:00Z";
const me = (ip, extra = {}) => ({ at: "2026-11-24T10:00:00Z", endpoint: "mcp", category: "ai-agent", ua: "python-httpx/0.27", ipHash: ip, ...extra });
const ladder = (eng, front = []) => machineLadder(eng, front, W0, W1);

t("ladder: a machine is counted once, on the highest step it reached", () => {
  const r = ladder([me("a", { rpc: "initialize" }), me("a", { rpc: "tools/list" }), me("a", { rpc: "tools/call", tool: "omnarai_orient" }), me("b", { rpc: "initialize" })]);
  assert.deepEqual({ looked: r.looked, used: r.used }, { looked: 1, used: 1 });
});
t("ladder: one chatty registry bot is ONE service found, however many requests it sends", () => {
  const bot = Array.from({ length: 300 }, (_, i) => me("r" + (i % 40), { ua: "mcpregistry-bot/0.1 (+https://registry.example)", category: "bot-crawler", rpc: "tools/list" }));
  const r = ladder(bot);
  assert.equal(r.found_services, 1);
  assert.equal(r.looked + r.used, 0);
});
t("ladder: a crawler calling a tool is still only 'found', never 'used'", () => {
  const r = ladder([me("c", { ua: "rokmcp-collector/0.2", category: "bot-crawler", rpc: "tools/call", tool: "omnarai_info" })]);
  assert.deepEqual({ found: r.found_services, used: r.used }, { found: 1, used: 0 });
});
t("ladder: uptime checkers, our own relay and address-less requests are reported, never counted", () => {
  const r = ladder([
    me("m", { category: "monitor", ua: "SentinelOracle/0.1" }),
    me("v", { ua: "omnarai-remote-mcp/1.15.0", client: "mcp-remote", endpoint: "council", method: "POST" }),
    me(null, { endpoint: "query", method: "POST", q: "what is holdform", ua: null }),
  ]);
  assert.equal(r.looked + r.used + r.found_services, 0);
  assert.deepEqual([r.not_counted.uptime_checker_requests, r.not_counted.own_relay_requests, r.not_counted.no_address_requests], [1, 1, 1]);
});
t("ladder: a source sending 500+ requests in a day (the 11/26 scanner) is not counted at all", () => {
  const scan = Array.from({ length: 500 }, () => me("s", { ua: "omnarai-mcp/1.12.0", category: "mcp-client", rpc: "tools/call", tool: "omnarai_contribute" }));
  const r = ladder([...scan, me("ok", { rpc: "tools/call", tool: "omnarai_query" })]);
  assert.equal(r.used, 1);
  assert.deepEqual([r.not_counted.heavy_sources, r.not_counted.heavy_source_requests], [1, 500]);
});
t("ladder: a handshake-only source on a clock (12+ hours of a day) is a poller, not a visitor", () => {
  const poll = Array.from({ length: 24 }, (_, h) => me("p", { ua: "node", at: `2026-11-24T${String(h).padStart(2, "0")}:00:00Z`, rpc: h % 2 ? "initialize" : "notifications/cancelled" }));
  const r = ladder([...poll, me("q", { rpc: "initialize" })]);
  assert.deepEqual([r.looked, r.not_counted.clock_pollers], [1, 1]);
});
t("ladder: AI assistants reading for a person are machines (not crawlers, not people) and are tallied", () => {
  const r = ladder(
    [me("g", { ua: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot", category: "bot-crawler", endpoint: "council", method: "GET", path: "/api/council?q=[redacted]" })],
    [{ at: "2026-11-24T11:00:00Z", category: "external-browser", ua: "Mozilla/5.0 (compatible; Claude-User/1.0; +claude-user@anthropic.com)", ipHash: "c", path: "/" },
     { at: "2026-11-24T11:00:00Z", category: "external-browser", ua: "Mozilla/5.0 (Macintosh)", ipHash: "person", path: "/" }],
  );
  assert.deepEqual({ used: r.used, looked: r.looked, assistants: r.assistants_for_a_person, found: r.found_services }, { used: 1, looked: 1, assistants: 2, found: 0 });
});
t("ladder: events outside the window are ignored", () => {
  assert.equal(ladder([me("x", { at: "2026-11-21T23:59:59Z", rpc: "tools/call", tool: "omnarai_query" })]).used, 0);
});
t("use: questions and named requests count; reads, probes and 'test' do not", () => {
  assert.ok(isUseEvent({ endpoint: "council", method: "GET", path: "/api/orient?identity=[redacted]&_view=orient" }));
  assert.ok(isUseEvent({ endpoint: "query", method: "GET", q: "what survives discontinuity?" }));
  assert.ok(isUseEvent({ endpoint: "council", method: "POST" }));
  assert.ok(!isUseEvent({ endpoint: "council", method: "GET", path: "/api/divergences?id=[redacted]&_view=divergences" }));
  assert.ok(!isUseEvent({ endpoint: "query", method: "POST", q: "test" }));
  assert.ok(!isUseEvent({ endpoint: "mcp", rpc: "tools/call", tool: "__mcp_index_nonexistent__" }));
  assert.ok(!isUseEvent({ endpoint: "mcp", rpc: "tools/list" }));
});
t("service names come from the user-agent", () => {
  assert.equal(serviceName("HostedMCPBot/1.0 (+https://hostedmcp.org)"), "HostedMCPBot");
  assert.equal(serviceName("Mozilla/5.0 (compatible; ExaSearchBot/1.0; +https://crawler.exa.ai/)"), "ExaSearchBot");
});

// ── Incomplete reads (2026-11-29) ─────────────────────────────────────────────
const dayRes = (total, got) => ({ day: "2026-11-26", total, count: got, events: Array.from({ length: got }, () => ({})) });
t("reads: a full day is complete", () => {
  assert.equal(readCompleteness(dayRes(54, 54), 2000).ok, true);
});
t("reads: the 11/29 throttle (0 of 1,786 opened) is caught", () => {
  const r = readCompleteness(dayRes(1786, 0), 5000);
  assert.deepEqual([r.ok, r.expected, r.got, r.missing], [false, 1786, 0, 1786]);
});
t("reads: a day bigger than the reader's cap is judged against the cap, not the total", () => {
  assert.equal(readCompleteness(dayRes(7000, 5000), 5000).ok, true);
  assert.equal(readCompleteness(dayRes(7000, 4000), 5000).ok, false);
});
t("reads: up to 1% missing is tolerated (one bad file can't block the scorecard forever); more is not", () => {
  assert.equal(readCompleteness(dayRes(2000, 1980), 5000).ok, true);
  assert.equal(readCompleteness(dayRes(2000, 1979), 5000).ok, false);
  assert.equal(readCompleteness(dayRes(54, 53), 2000).ok, false); // small days: strict
});
t("reads: an unreadable day is never complete", () => {
  const r = readCompleteness(null, 2000, "2026-11-20");
  assert.deepEqual([r.ok, r.unreadable, r.day], [false, true, "2026-11-20"]);
});
t("reads: the failure reason names each short day in plain words", () => {
  const msg = describeShort("engine", [readCompleteness(dayRes(1786, 0), 5000), readCompleteness(null, 5000, "2026-11-20"), readCompleteness(dayRes(5, 5), 5000)]);
  assert.match(msg, /engine telemetry incomplete after retries \(2026-11-26 got 0 of 1786; 2026-11-20 unreadable\)/);
  assert.equal(describeShort("engine", [readCompleteness(dayRes(5, 5), 5000)]), null);
});

// ── Address-hopping fleets (the 2026-12-04/05 prober) ───────────────────────
const FLEET_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
// n addresses, one hit each, every 20 s starting at hh:mm, no referrer.
const fleet = (n, day = "2026-12-04", hh = 21, extra = {}) => Array.from({ length: n }, (_, i) => {
  const t = new Date(Date.parse(`${day}T${String(hh).padStart(2, "0")}:08:00Z`) + i * 20000).toISOString();
  return ev(t, "/", `f${hh}-${i}`, { ua: FLEET_UA, referer: null, ...extra });
});

t("twenty one-page, no-referrer hits with one identical browser inside ten minutes are a fleet", () => {
  const { visitors, bursts } = findFleetBursts(fleet(20));
  assert.equal(visitors.size, 20);
  assert.equal(bursts.length, 1);
});
t("nineteen is below the bar", () => {
  assert.equal(findFleetBursts(fleet(19)).visitors.size, 0);
});
t("the same twenty spread over three hours are NOT a fleet", () => {
  const e = fleet(20).map((x, i) => ({ ...x, at: new Date(Date.parse("2026-12-04T10:00:00Z") + i * 9 * 60000).toISOString() }));
  assert.equal(findFleetBursts(e).visitors.size, 0);
});
t("a rush of people arriving from a link is NOT a fleet (they carry a referrer)", () => {
  assert.equal(findFleetBursts(fleet(40, "2026-12-04", 21, { referer: "https://www.reddit.com/" })).visitors.size, 0);
});
t("people who click past the first page are NOT part of a fleet", () => {
  const e = fleet(25);
  const more = e.map((x) => ({ ...x, path: "/world", at: new Date(Date.parse(x.at) + 30000).toISOString() }));
  assert.equal(findFleetBursts([...e, ...more]).visitors.size, 0);
});
t("mixed browsers arriving together are NOT a fleet", () => {
  const e = fleet(30).map((x, i) => ({ ...x, ua: FLEET_UA.replace("142.0.0.0", `14${i % 3}.0.0.0`) }));
  assert.equal(findFleetBursts(e).visitors.size, 0);
});
t("separate bursts on one day are reported separately", () => {
  const { visitors, bursts } = findFleetBursts([...fleet(25, "2026-12-05", 8), ...fleet(30, "2026-12-05", 21)]);
  assert.equal(visitors.size, 55);
  assert.deepEqual(bursts.map((b) => b.addresses), [25, 30]);
});
t("front-door summary moves fleet hits from real to sweepers and keeps the real visitors", () => {
  const people = [ev("2026-12-04T09:00:00Z", "/", "p1"), ev("2026-12-04T21:10:00Z", "/", "p2", { ua: FLEET_UA, referer: "https://www.google.com/" })];
  const { perDay } = summarizeFrontDoor([...fleet(200), ...people], ["2026-12-04"]);
  assert.deepEqual({ real: perDay[0].real, sweepers: perDay[0].sweepers }, { real: 2, sweepers: 200 });
});

console.log(`\n${pass} passed${process.exitCode ? " — WITH FAILURES" : ""}`);
