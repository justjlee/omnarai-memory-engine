// Request-time figures (2026-10-14). The engine pages that state LIVE numbers get them filled in as they are served,
// so they cannot trail the Atlas the 06:00 UTC cron grows every day. Without this, a page's figures were frozen at
// its last deploy and the public Balance tracker (/api/sync) showed it "lagging" most mornings.
//
// Same function as the deploy-time bake (api/_figures.js), so the two can never disagree.
//
// FAIL-OPEN by construction: a slow engine, an error, a non-text response, or any surprise returns next() — the page
// exactly as deployed, whose figures were baked at deploy time. The tracker then reports it as lagging (honestly).
// It never serves a broken page and never invents a number.
//
// Not a Serverless Function (Routing Middleware), so the Hobby 12-function cap is untouched. It touches only the
// pages in the matcher; /api/* never runs through it.
import { next } from "@vercel/functions/middleware";
import { figuresFrom, bakeFigures } from "./api/_figures.js";
import { bakeOpenWork } from "./api/_open-work-bake.js";

export const config = {
  matcher: ["/", "/index.html", "/divergences", "/divergences.html", "/for-researchers", "/for-researchers.html", "/release-manifest.md", "/open-work", "/open-work.html"],
};

export const BYPASS = "x-omnarai-bake"; // marks our own subrequest for the as-deployed page (prevents recursion)
const SELF = { "x-omnarai-self": "1" }; // never counted as visitor traffic
const BUDGET_MS = 1500;
// /open-work waits longer (2026-12-05, Q5 milestone 4): its index call can cold-start past 1.5 s, and the fallback is a page
// with no problems on it for any reader that does not run scripts (seen 1 of 5 fetches on 2026-12-05). Still fail-open.
const OPEN_WORK_BUDGET_MS = 3500;

// The page as fetched, with the headers that described its old bytes removed (fetch decoded the body, we change it).
function rewritten(page, text, marker) {
  const headers = new Headers(page.headers);
  for (const h of ["content-encoding", "content-length", "etag", "age", "x-vercel-cache"]) headers.delete(h);
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  headers.set(marker, "live");
  return new Response(text, { status: 200, headers });
}

// /open-work (2026-11-29, F-02): write each public problem into the HTML for readers that do not run scripts.
// Same budget and the same fail-open rule as the figures: any doubt serves the page as deployed.
async function openWork(request) {
  const origin = new URL(request.url).origin;
  const signal = AbortSignal.timeout(OPEN_WORK_BUDGET_MS);
  const [page, api] = await Promise.all([
    fetch(request.url, { headers: { ...SELF, [BYPASS]: "1", accept: request.headers.get("accept") || "*/*" }, signal }),
    fetch(origin + "/api/open-work", { headers: { ...SELF, accept: "application/json" }, signal }),
  ]);
  const type = page.headers.get("content-type") || "";
  if (!page.ok || !api.ok || !/^text\/html/.test(type)) return next();
  const html = bakeOpenWork(await page.text(), await api.json());
  return html == null ? next() : rewritten(page, html, "x-omnarai-open-work");
}

export default async function middleware(request) {
  if (request.method !== "GET" || request.headers.get(BYPASS)) return next();
  const path = new URL(request.url).pathname;
  if (path === "/open-work" || path === "/open-work.html") {
    try { return await openWork(request); } catch { return next(); }
  }
  try {
    const origin = new URL(request.url).origin;
    const signal = AbortSignal.timeout(BUDGET_MS);
    const [page, stats, manifest] = await Promise.all([
      fetch(request.url, { headers: { ...SELF, [BYPASS]: "1", accept: request.headers.get("accept") || "*/*" }, signal }),
      fetch(origin + "/api/stats", { headers: SELF, signal }),
      fetch(origin + "/api/manifest", { headers: SELF, signal }),
    ]);
    const type = page.headers.get("content-type") || "";
    if (!page.ok || !stats.ok || !manifest.ok || !/^text\/(html|markdown|plain)/.test(type)) return next();
    const figs = figuresFrom(await stats.json(), await manifest.json());
    const { text } = bakeFigures(await page.text(), figs);
    const headers = new Headers(page.headers);
    // The body was decoded by fetch and then changed: drop every header that described the OLD bytes.
    for (const h of ["content-encoding", "content-length", "etag", "age", "x-vercel-cache"]) headers.delete(h);
    headers.set("cache-control", "public, max-age=0, must-revalidate");
    headers.set("x-omnarai-figures", "live");
    return new Response(text, { status: 200, headers });
  } catch {
    return next();
  }
}
