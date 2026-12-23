// Open Work store read retries (api/_work-store.js, Round 43 item 10A):
// transient readJson errors retry up to READ_RETRIES times; integrity failures are never retried (fail closed).
// HERMETIC: in-memory Blob, no network, no keys, no spend.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-open-work-read-retry.mjs
//
//   [RR1] named retry constants exported from api/_work-store.js
//   [RR2] throws once (and up to READ_RETRIES times) then succeeds -> every record kind is present
//   [RR3] throws every time -> absent after 1 + READ_RETRIES attempts, as today
//   [RR4] not intact (or missing null) -> absent with NO retry (fail closed)
//   [RR5] createWorkStore HTTP statuses: 502, 429, and truncated JSON retry; 404 does not retry
//   [RR6] existing fixtures: clean vs recovered-transient throws and clean main baseline are byte-identical
//   [F-R44-CC1] /api/on-deck/status keeps main response (200 "received") when on-deck entry returns 503; readJson returns null on 429/5xx
//   [F-R44-CC2] /api/on-deck keeps main response (200, 0 entries) when on-deck entry returns 503
//   [F-R44-CC3] putOnce keeps main response (WorkConflictError 409) when existing body fetch returns 503
//   [MI-1]..[MI-8] malformed-input sweep on readIntact (null, non-JSON, truncated, empty, 429, 5xx, timeout, non-intact JSON)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as mem from "./lib/mem-blob.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import { list as blobList, blobFetch } from "../api/_blob.js";
import * as W from "../api/_work.js";
import * as WorkStore from "../api/_work-store.js";
import { openWorkIndex, serveOpenWork } from "../api/_continuance-views.js";
import { createSuggestionStore, serveSuggestionStatus, serveOnDeck } from "../api/_suggestions.js";
import { fresh, buildInterventionCase, draftFor, curator } from "./lib/open-work-compare-fixture.mjs";
import { planComparison, recordPlannedComparison } from "./lib/open-work-curation.mjs";
import { scaleFixture } from "./lib/open-work-scale-fixture.mjs";

const sha256 = (s) => createHash("sha256").update(s).digest("hex");

function makeTrackedStore(base, handler) {
  const calls = new Map();
  return {
    calls,
    count(url) { return calls.get(url) || 0; },
    listAll: (prefix) => base.listAll(prefix),
    putOnce: (path, rec) => base.putOnce(path, rec),
    async readJson(url) {
      const n = (calls.get(url) || 0) + 1;
      calls.set(url, n);
      return handler(url, n, () => base.readJson(url));
    },
  };
}

async function seedInterventionWithComparison() {
  fresh();
  const c = await buildInterventionCase();
  const plan = await planComparison(draftFor(c), { curator });
  const rec = await recordPlannedComparison(plan, { curator });
  await WorkStore.moderateWorkRecord({ record: rec.id, action: "admit", curator });
  const base = WorkStore.createWorkStore();
  const basePub = await WorkStore.loadPublicWork({ store: base });
  const problemBlobs = await base.listAll(WorkStore.PROBLEMS_PREFIX);
  const eventBlobs = await base.listAll(WorkStore.EVENTS_PREFIX);
  const verifierBlobs = await base.listAll(WorkStore.VERIFIERS_PREFIX);
  const resultBlobs = await base.listAll(WorkStore.RESULTS_PREFIX);
  const summaryBlobs = resultBlobs.filter((b) => b.pathname.endsWith("/summary.json"));
  const bundleBlobs = resultBlobs.filter((b) => b.pathname.endsWith("/bundle.json"));
  const comparisonBlobs = await base.listAll(WorkStore.COMPARISONS_PREFIX);
  assert.equal(problemBlobs.length, 1);
  assert.ok(eventBlobs.length >= 1);
  assert.equal(verifierBlobs.length, 1);
  assert.equal(summaryBlobs.length, 2);
  assert.equal(bundleBlobs.length, 2);
  assert.equal(comparisonBlobs.length, 1);
  return {
    c, rec, base, basePub,
    urls: {
      problem: problemBlobs[0].url,
      event: eventBlobs[0].url,
      verifier: verifierBlobs[0].url,
      summary: summaryBlobs[0].url,
      bundle: bundleBlobs[0].url,
      comparison: comparisonBlobs[0].url,
    },
  };
}

async function seedDeterministicScale(claims = 5, attempts = 3) {
  mem.__reset();
  mem.__seed("memory/grown.json", GROWN);
  process.env.OMNARAI_OPEN_WORK = "1";
  WorkStore.__clearBundleMemo();
  const fx = scaleFixture({ claims, attempts });
  let seq = 0;
  const nextBytes = () => {
    const n = ++seq;
    return Buffer.from([(n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
  };
  const REVIEW_MS = 1790000200000;
  mem.__seedPrivate(`work/problems/${fx.problem.id}/r${fx.problem.revision}.json`, W.stripModeration(fx.problem));
  await WorkStore.moderateWorkRecord({ record: `${fx.problem.id}@r${fx.problem.revision}`, action: "admit", curator: "xz", nowMs: REVIEW_MS, bytes: nextBytes() });
  for (const v of fx.verifiers) {
    mem.__seedPrivate(`work/verifiers/${v.id}.json`, W.stripModeration(v));
    await WorkStore.moderateWorkRecord({ record: `verifier:${v.id}`, action: "admit", curator: "xz", nowMs: REVIEW_MS, bytes: nextBytes() });
  }
  for (const ev of fx.events) {
    mem.__seedPrivate(`work/events/${ev.problem_id}/${ev.id}.json`, W.stripModeration(ev));
    await WorkStore.moderateWorkRecord({ record: ev.id, action: "admit", curator: "xz", nowMs: REVIEW_MS, bytes: nextBytes() });
  }
  for (const r of fx.results) {
    mem.__seedPrivate(`work/results/${r.receipt_id}/summary.json`, r);
  }
  return fx;
}

test("[RR1] named retry constants are exported with bounded values", () => {
  assert.equal(typeof WorkStore.READ_RETRIES, "number");
  assert.ok(Number.isInteger(WorkStore.READ_RETRIES) && WorkStore.READ_RETRIES > 0);
  assert.equal(WorkStore.READ_RETRIES, 2);
  assert.equal(typeof WorkStore.READ_RETRY_BACKOFF_MS, "number");
  assert.ok(Number.isInteger(WorkStore.READ_RETRY_BACKOFF_MS) && WorkStore.READ_RETRY_BACKOFF_MS >= 0);
  assert.equal(WorkStore.READ_RETRY_BACKOFF_MS, 150);
});

test("[RR2] transient readJson throw recovers on retry for every record kind", async () => {
  const { c, rec, base, basePub, urls } = await seedInterventionWithComparison();
  const flakyUrls = new Set([urls.problem, urls.event, urls.verifier, urls.summary, urls.comparison]);
  const flaky = makeTrackedStore(base, async (url, n, read) => {
    if (flakyUrls.has(url) && n === 1) throw new Error(`transient read failure for ${url}`);
    return read();
  });

  const pub = await WorkStore.loadPublicWork({ store: flaky });
  assert.deepEqual(pub.problems.map((x) => x.id), basePub.problems.map((x) => x.id));
  assert.deepEqual(pub.events.map((x) => x.id), basePub.events.map((x) => x.id));
  assert.deepEqual(pub.verifiers.map((x) => x.id), basePub.verifiers.map((x) => x.id));
  assert.deepEqual(pub.results.map((x) => x.receipt_id), basePub.results.map((x) => x.receipt_id));
  assert.deepEqual(pub.comparisons.map((x) => x.id), basePub.comparisons.map((x) => x.id));
  for (const [url, count] of flaky.calls) {
    assert.equal(count, flakyUrls.has(url) ? 2 : 1, url);
  }

  // Throwing READ_RETRIES times (2 throws, succeeding on the 3rd attempt) still recovers.
  const flakyMax = makeTrackedStore(base, async (url, n, read) => {
    if (url === urls.problem && n <= WorkStore.READ_RETRIES) throw new Error("transient twice");
    return read();
  });
  const pubMax = await WorkStore.loadPublicWork({ store: flakyMax, includeFootprints: false });
  assert.equal(pubMax.problems.length, 1);
  assert.equal(flakyMax.count(urls.problem), 1 + WorkStore.READ_RETRIES);

  // loadResultsBundle retries transient errors too.
  const summary = basePub.results.find((r) => urls.bundle.includes(r.receipt_id));
  assert.ok(summary);
  const flakyBundle = makeTrackedStore(base, async (url, n, read) => {
    if (url === urls.bundle && n === 1) throw new Error("transient bundle failure");
    return read();
  });
  const bundle = await WorkStore.loadResultsBundle(summary.receipt_id, summary, { store: flakyBundle });
  assert.ok(bundle);
  assert.equal(bundle.receipt_id, summary.receipt_id);
  assert.equal(flakyBundle.count(urls.bundle), 2);

  // listComparisonVersions retries transient errors too.
  const flakyComp = makeTrackedStore(base, async (url, n, read) => {
    if (url === urls.comparison && n === 1) throw new Error("transient comparison failure");
    return read();
  });
  const versions = await WorkStore.listComparisonVersions(c.p.id, rec.series, { store: flakyComp });
  assert.equal(versions.length, 1);
  assert.equal(versions[0].id, rec.id);
  assert.equal(flakyComp.count(urls.comparison), 2);
});

test("[RR3] persistent readJson throw stays absent after 1 + READ_RETRIES attempts", async () => {
  const { base, basePub, urls } = await seedInterventionWithComparison();
  const maxAttempts = 1 + WorkStore.READ_RETRIES;

  const failProblem = makeTrackedStore(base, async (url, _n, read) => {
    if (url === urls.problem) throw new Error("persistent problem failure");
    return read();
  });
  const rProb = await WorkStore.loadPublicWork({ store: failProblem, includeFootprints: false });
  assert.equal(rProb.problems.length, 0);
  assert.equal(failProblem.count(urls.problem), maxAttempts);

  const failEvent = makeTrackedStore(base, async (url, _n, read) => {
    if (url === urls.event) throw new Error("persistent event failure");
    return read();
  });
  const rEvent = await WorkStore.loadPublicWork({ store: failEvent, includeFootprints: false });
  assert.equal(rEvent.events.length, basePub.events.length - 1);
  assert.equal(failEvent.count(urls.event), maxAttempts);

  const failVerifier = makeTrackedStore(base, async (url, _n, read) => {
    if (url === urls.verifier) throw new Error("persistent verifier failure");
    return read();
  });
  const rVer = await WorkStore.loadPublicWork({ store: failVerifier, includeFootprints: false });
  assert.equal(rVer.verifiers.length, 0);
  assert.equal(failVerifier.count(urls.verifier), maxAttempts);

  const failSummary = makeTrackedStore(base, async (url, _n, read) => {
    if (url === urls.summary) throw new Error("persistent summary failure");
    return read();
  });
  const rSum = await WorkStore.loadPublicWork({ store: failSummary, includeFootprints: false });
  assert.equal(rSum.results.length, basePub.results.length - 1);
  assert.equal(failSummary.count(urls.summary), maxAttempts);

  const failComp = makeTrackedStore(base, async (url, _n, read) => {
    if (url === urls.comparison) throw new Error("persistent comparison failure");
    return read();
  });
  const rComp = await WorkStore.loadPublicWork({ store: failComp, includeFootprints: false });
  assert.equal(rComp.comparisons.length, 0);
  assert.equal(failComp.count(urls.comparison), maxAttempts);

  const summary = basePub.results.find((r) => urls.bundle.includes(r.receipt_id));
  const failBundle = makeTrackedStore(base, async (url, _n, read) => {
    if (url === urls.bundle) throw new Error("persistent bundle failure");
    return read();
  });
  assert.equal(await WorkStore.loadResultsBundle(summary.receipt_id, summary, { store: failBundle }), null);
  assert.equal(failBundle.count(urls.bundle), maxAttempts);
});

test("[RR4] body failing integrity check (or null miss) is never retried and stays absent", async () => {
  const { base, basePub, urls } = await seedInterventionWithComparison();

  const tamperCases = [
    ["problem", urls.problem, (b) => ({ ...b, title: "tampered" }), (pub) => assert.equal(pub.problems.length, 0)],
    ["event", urls.event, (b) => ({ ...b, note: "tampered" }), (pub) => assert.equal(pub.events.length, basePub.events.length - 1)],
    ["verifier", urls.verifier, (b) => ({ ...b, description: "tampered" }), (pub) => assert.equal(pub.verifiers.length, 0)],
    ["summary", urls.summary, (b) => ({ ...b, headline: "tampered" }), (pub) => assert.equal(pub.results.length, basePub.results.length - 1)],
    ["comparison", urls.comparison, (b) => ({ ...b, note: "tampered" }), (pub) => assert.equal(pub.comparisons.length, 0)],
  ];

  for (const [label, targetUrl, mutate, check] of tamperCases) {
    const store = makeTrackedStore(base, async (url, _n, read) => {
      const body = await read();
      return url === targetUrl ? mutate(body) : body;
    });
    const pub = await WorkStore.loadPublicWork({ store, includeFootprints: false });
    check(pub);
    assert.equal(store.count(targetUrl), 1, `${label}: non-intact body must not be retried`);
  }

  // Tampered bundle is never retried.
  const summary = basePub.results.find((r) => urls.bundle.includes(r.receipt_id));
  const tamperedBundle = makeTrackedStore(base, async (url, _n, read) => {
    const body = await read();
    return url === urls.bundle ? { ...body, summary_sha256: "0".repeat(64) } : body;
  });
  assert.equal(await WorkStore.loadResultsBundle(summary.receipt_id, summary, { store: tamperedBundle }), null);
  assert.equal(tamperedBundle.count(urls.bundle), 1);

  // Throw once, then return a tampered body -> stops immediately on attempt 2 (no further retry).
  const throwThenTamper = makeTrackedStore(base, async (url, n, read) => {
    if (url === urls.problem && n === 1) throw new Error("transient before tamper");
    const body = await read();
    return url === urls.problem ? { ...body, title: "tampered" } : body;
  });
  const afterTamper = await WorkStore.loadPublicWork({ store: throwThenTamper, includeFootprints: false });
  assert.equal(afterTamper.problems.length, 0);
  assert.equal(throwThenTamper.count(urls.problem), 2);

  // Missing null response -> absent with no retry.
  const nullMiss = makeTrackedStore(base, async (url, _n, read) => (url === urls.problem ? null : read()));
  const afterNull = await WorkStore.loadPublicWork({ store: nullMiss, includeFootprints: false });
  assert.equal(afterNull.problems.length, 0);
  assert.equal(nullMiss.count(urls.problem), 1);
});

test("[RR5] createWorkStore retries 502, 429, and truncated JSON via fetchImpl, never 404", async () => {
  const { urls } = await seedInterventionWithComparison();
  const baseUrl = (u) => String(u).split("?")[0];

  for (const [label, status, bodyText] of [
    ["502", 502, "read failed"],
    ["429", 429, "rate limited"],
    ["truncated-200", 200, '{"truncated":'],
  ]) {
    const attempts = new Map();
    const store = WorkStore.createWorkStore({
      list: blobList,
      fetchImpl: async (url, init) => {
        const key = baseUrl(url);
        const n = (attempts.get(key) || 0) + 1;
        attempts.set(key, n);
        if (key === urls.problem && n === 1) return new Response(bodyText, { status });
        return blobFetch(url, init);
      },
    });
    const pub = await WorkStore.loadPublicWork({ store, includeFootprints: false });
    assert.equal(pub.problems.length, 1, `${label}: recovered`);
    assert.equal(attempts.get(urls.problem), 2, `${label}: retried once`);
  }

  // 404 is a real miss: never retried.
  const missAttempts = new Map();
  const missStore = WorkStore.createWorkStore({
    list: blobList,
    fetchImpl: async (url, init) => {
      const key = baseUrl(url);
      missAttempts.set(key, (missAttempts.get(key) || 0) + 1);
      if (key === urls.problem) return new Response("not found", { status: 404 });
      return blobFetch(url, init);
    },
  });
  const missPub = await WorkStore.loadPublicWork({ store: missStore, includeFootprints: false });
  assert.equal(missPub.problems.length, 0);
  assert.equal(missAttempts.get(urls.problem), 1);
});

test("[RR6] public index and packet on existing fixtures are byte-identical when no read fails", async () => {
  const nowMs = Date.parse("2026-12-17T00:00:00.000Z");

  // 1. Intervention case + admitted comparison: clean store (0 failures) vs transient-throw recovered store.
  const { base, urls } = await seedInterventionWithComparison();
  const flakySet = new Set([urls.problem, urls.event, urls.verifier, urls.summary, urls.comparison, urls.bundle]);
  const cleanStore = makeTrackedStore(base, async (_url, _n, read) => read());
  const flakyStore = makeTrackedStore(base, async (url, n, read) => {
    if (flakySet.has(url) && n === 1) throw new Error("transient failure");
    return read();
  });

  const cleanPub = await WorkStore.loadPublicWork({ store: cleanStore });
  const flakyPub = await WorkStore.loadPublicWork({ store: flakyStore });
  for (const [url, count] of cleanStore.calls) assert.equal(count, 1, `clean store read ${url} once`);

  WorkStore.__clearBundleMemo();
  const idxClean = await openWorkIndex({ pub: cleanPub, awaiting: new Map(), nowMs });
  WorkStore.__clearBundleMemo();
  const idxFlaky = await openWorkIndex({ pub: flakyPub, awaiting: new Map(), nowMs });
  assert.equal(JSON.stringify(idxClean.rows), JSON.stringify(idxFlaky.rows));
  assert.equal(JSON.stringify(idxClean.counts), JSON.stringify(idxFlaky.counts));
  assert.equal(JSON.stringify(idxClean.packets), JSON.stringify(idxFlaky.packets));
  assert.equal(idxClean.packets[0].snapshot_sha256, idxFlaky.packets[0].snapshot_sha256);

  WorkStore.__clearBundleMemo();
  const bundlesClean = await WorkStore.loadComparisonBundles(cleanPub, cleanPub.comparisons, { store: cleanStore });
  WorkStore.__clearBundleMemo();
  const bundlesFlaky = await WorkStore.loadComparisonBundles(flakyPub, flakyPub.comparisons, { store: flakyStore });
  const sortedEntries = (m) => [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  assert.equal(JSON.stringify(sortedEntries(bundlesClean)), JSON.stringify(sortedEntries(bundlesFlaky)));

  // 2. scaleFixture({ claims: 5, attempts: 3 }): clean vs flaky vs clean-main deterministic baseline hashes.
  const fx = await seedDeterministicScale(5, 3);
  const scaleBase = WorkStore.createWorkStore();
  const scaleProbUrl = (await scaleBase.listAll(WorkStore.PROBLEMS_PREFIX))[0].url;
  const scaleEventUrl = (await scaleBase.listAll(WorkStore.EVENTS_PREFIX))[0].url;
  const scaleClean = makeTrackedStore(scaleBase, async (_url, _n, read) => read());
  const scaleFlaky = makeTrackedStore(scaleBase, async (url, n, read) => {
    if ((url === scaleProbUrl || url === scaleEventUrl) && n === 1) throw new Error("transient scale failure");
    return read();
  });

  const spClean0 = await WorkStore.loadPublicWork({ store: scaleClean, includeFootprints: false });
  const spFlaky0 = await WorkStore.loadPublicWork({ store: scaleFlaky, includeFootprints: false });
  const spClean = { ...spClean0, publicFootprints: fx.publicFootprints };
  const spFlaky = { ...spFlaky0, publicFootprints: fx.publicFootprints };

  const sIdxClean = await openWorkIndex({ pub: spClean, awaiting: new Map(), nowMs });
  const sIdxFlaky = await openWorkIndex({ pub: spFlaky, awaiting: new Map(), nowMs });
  const sPktClean = W.deriveWorkPacket({ problem: spClean.problems[0], events: spClean.events, publicFootprints: spClean.publicFootprints, verifiers: spClean.verifiers, results: spClean.results });
  const sPktFlaky = W.deriveWorkPacket({ problem: spFlaky.problems[0], events: spFlaky.events, publicFootprints: spFlaky.publicFootprints, verifiers: spFlaky.verifiers, results: spFlaky.results });

  assert.equal(JSON.stringify(sIdxClean.rows), JSON.stringify(sIdxFlaky.rows));
  assert.equal(JSON.stringify(sIdxClean.counts), JSON.stringify(sIdxFlaky.counts));
  assert.equal(JSON.stringify(sPktClean), JSON.stringify(sPktFlaky));

  // Verify exact byte-identity against the unmodified main (71277d3 / 7d7f797) baseline hashes.
  assert.equal(sha256(JSON.stringify(sIdxClean.rows)), "da3038215333f6585b543c23d2ffe91439948292357b2be675251ff0837a81cb");
  assert.equal(sha256(JSON.stringify(sIdxClean.counts)), "c707aeaa26bebb577fefbeaf86216c1b1400d80e5c43ff4a5998a3aff8a45509");
  assert.equal(sha256(JSON.stringify(sPktClean)), "e44f517fe3d4e209ac7a8278f295407ab3cba2970d00580928ea90a233a76f25");
  assert.equal(sPktClean.snapshot_sha256, "0511c451d6f24cc8b1e225bed1e3024420e13e0bb14aad6584d3935fcbb8f07a");

  // Full serveOpenWork HTTP responses on the seeded scaleFixture store match clean-main baseline hashes too.
  const callServe = (query) => new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; return this; },
      status(code) { this.statusCode = code; return this; },
      json(o) { resolve({ status: this.statusCode, body: o }); return this; },
      send(s) { resolve({ status: this.statusCode, body: s }); return this; },
    };
    Promise.resolve(serveOpenWork({ method: "GET", query }, res, { nowMs })).catch(reject);
  });
  assert.equal(sha256(JSON.stringify((await callServe({})).body)), "a3535b39f332877b01da339f9b99aebaf5b8bf1966d18d3ef65ecfb85ca0c495");
  assert.equal(sha256(JSON.stringify((await callServe({ id: fx.problem.id })).body)), "48fc476aa4ce5125b8b5c270827dc16aba1bc1d9ec086494408e841133df01d5");
  assert.equal(sha256(JSON.stringify((await callServe({ id: fx.problem.id, format: "brief" })).body)), "0ffbf326e5c8ef8dd051337f56b0c2d0e9668714be9d62bab36d343b2ba3b9e5");
  assert.equal(sha256(JSON.stringify((await callServe({ id: fx.problem.id, events: "1" })).body)), "f56411948df5fbdd4d57ae4b4bf7380aa6ca1fe954e18dc8a462864717b9da02");
});

const callHandler = (fn, req, deps) => new Promise((resolve, reject) => {
  const res = {
    statusCode: 200,
    setHeader() { return this; },
    status(code) { this.statusCode = code; return this; },
    json(o) { resolve({ status: this.statusCode, body: o }); return this; },
  };
  Promise.resolve(fn(req, res, deps)).catch(reject);
});

async function seedSuggestionOnDeck503() {
  mem.__reset();
  const prev = process.env.OMNARAI_SUGGESTIONS;
  process.env.OMNARAI_SUGGESTIONS = "1";
  const id = "OMN-SG-1790000000000-0000abcd";
  const st = createSuggestionStore({ fetchImpl: (...a) => blobFetch(...a) });
  await st.appendStatus(id, { status: "received" }, { nowMs: 1790000000000, bytes: Buffer.from([0, 0, 0, 1]) });
  await st.appendStatus(id, { status: "on-deck", reason: "probe" }, { nowMs: 1790000001000, bytes: Buffer.from([0, 0, 0, 2]) });
  let reads = 0;
  const fetchImpl = (u, o) => {
    if (String(u).includes("__on-deck__")) {
      reads++;
      return Promise.resolve(new Response("busy", { status: 503 }));
    }
    return blobFetch(u, o);
  };
  return {
    id,
    fetchImpl,
    getReads: () => reads,
    restore: () => {
      if (prev === undefined) delete process.env.OMNARAI_SUGGESTIONS;
      else process.env.OMNARAI_SUGGESTIONS = prev;
    },
  };
}

async function runProblemSweep(respond) {
  const { urls } = await seedInterventionWithComparison();
  const baseUrl = (u) => String(u).split("?")[0];
  let attempts = 0;
  const store = WorkStore.createWorkStore({
    list: blobList,
    fetchImpl: async (url, init) => {
      if (baseUrl(url) === urls.problem) {
        attempts++;
        return respond(attempts, url, init);
      }
      return blobFetch(url, init);
    },
  });
  const pub = await WorkStore.loadPublicWork({ store, includeFootprints: false });
  return { pub, attempts };
}

test("[F-R44-CC1] /api/on-deck/status keeps main response (200 received) on 503; readJson returns null on 429/5xx", async () => {
  const fx = await seedSuggestionOnDeck503();
  try {
    const r = await callHandler(
      serveSuggestionStatus,
      { method: "GET", query: { id: fx.id } },
      { store: createSuggestionStore({ fetchImpl: fx.fetchImpl }) },
    );
    assert.equal(r.status, 200);
    assert.equal(r.body?.status, "received");
    assert.equal(fx.getReads(), 1);

    for (const status of [429, 500, 502, 503]) {
      const s = WorkStore.createWorkStore({
        fetchImpl: async () => new Response("err", { status }),
      });
      assert.equal(await s.readJson("https://mem.invalid/test.json"), null, `readJson(${status}) must return null`);
    }
  } finally {
    fx.restore();
  }
});

test("[F-R44-CC2] /api/on-deck keeps main response (200, 0 entries) when on-deck status entry returns 503", async () => {
  const fx = await seedSuggestionOnDeck503();
  try {
    const r = await callHandler(
      serveOnDeck,
      { method: "GET", query: {} },
      { store: createSuggestionStore({ fetchImpl: fx.fetchImpl }), slots: async () => [] },
    );
    assert.equal(r.status, 200);
    assert.equal(r.body?.entries?.length, 0);
    assert.equal(fx.getReads(), 1);
  } finally {
    fx.restore();
  }
});

test("[F-R44-CC3] putOnce keeps main response (WorkConflictError 409) when existing body fetch returns 503", async () => {
  const path = "work/problems/OMN-WORK-1790000000000-0000beef/r1.json";
  const st = WorkStore.createWorkStore({
    put: async () => { throw new Error("exists"); },
    list: async () => ({ blobs: [{ pathname: path, url: `https://mem.invalid/${path}` }] }),
    fetchImpl: async () => new Response("busy", { status: 503 }),
  });
  await assert.rejects(
    () => st.putOnce(path, { integrity: { content_sha256: "a".repeat(64) } }),
    (err) => {
      assert.ok(err instanceof WorkStore.WorkConflictError, `expected WorkConflictError, got ${err?.constructor?.name}`);
      assert.equal(err.code, "WORK_RECORD_CONFLICT");
      assert.equal(err.status, 409);
      return true;
    },
  );
});

test("[MI-1] readIntact: null body (200 JSON null & store null) -> left out at once (1 attempt, 0 retries)", async () => {
  const r1 = await runProblemSweep(() => new Response("null", { status: 200, headers: { "content-type": "application/json" } }));
  assert.equal(r1.pub.problems.length, 0);
  assert.equal(r1.attempts, 1);

  const { base, urls } = await seedInterventionWithComparison();
  const s = makeTrackedStore(base, async (url, _n, read) => (url === urls.problem ? null : read()));
  const pub = await WorkStore.loadPublicWork({ store: s, includeFootprints: false });
  assert.equal(pub.problems.length, 0);
  assert.equal(s.count(urls.problem), 1);
});

test("[MI-2] readIntact: non-JSON body (200 HTML text) -> retried then left out (1 + READ_RETRIES attempts)", async () => {
  const r = await runProblemSweep(() => new Response("<html>502 Bad Gateway</html>", { status: 200, headers: { "content-type": "text/html" } }));
  assert.equal(r.pub.problems.length, 0);
  assert.equal(r.attempts, 1 + WorkStore.READ_RETRIES);
});

test("[MI-3] readIntact: truncated JSON body (200 partial JSON) -> retried then left out (1 + READ_RETRIES attempts)", async () => {
  const r = await runProblemSweep(() => new Response('{"schema":"work-problem/1.0","id":', { status: 200 }));
  assert.equal(r.pub.problems.length, 0);
  assert.equal(r.attempts, 1 + WorkStore.READ_RETRIES);
});

test("[MI-4] readIntact: empty body (200 empty string) -> retried then left out (1 + READ_RETRIES attempts)", async () => {
  const r = await runProblemSweep(() => new Response("", { status: 200 }));
  assert.equal(r.pub.problems.length, 0);
  assert.equal(r.attempts, 1 + WorkStore.READ_RETRIES);
});

test("[MI-5] readIntact: HTTP 429 (with Retry-After: 5 header) -> retried then left out, ignores Retry-After", async () => {
  const t0 = Date.now();
  const r = await runProblemSweep(() => new Response("rate limited", { status: 429, headers: { "Retry-After": "5" } }));
  const elapsed = Date.now() - t0;
  assert.equal(r.pub.problems.length, 0);
  assert.equal(r.attempts, 1 + WorkStore.READ_RETRIES);
  assert.ok(elapsed >= 350 && elapsed < 2500, `expected bounded backoff ignoring Retry-After: 5, got ${elapsed}ms`);
});

test("[MI-6] readIntact: HTTP 5xx (500, 502, 503) -> retried then left out (1 + READ_RETRIES attempts each)", async () => {
  for (const status of [500, 502, 503]) {
    const r = await runProblemSweep(() => new Response("server error", { status }));
    assert.equal(r.pub.problems.length, 0, `HTTP ${status}`);
    assert.equal(r.attempts, 1 + WorkStore.READ_RETRIES, `HTTP ${status}`);
  }
});

test("[MI-7] readIntact: timeout (TimeoutError/AbortError) -> retried then left out; transient timeout recovers", async () => {
  const rPersist = await runProblemSweep(() => {
    const err = new Error("The operation timed out.");
    err.name = "TimeoutError";
    throw err;
  });
  assert.equal(rPersist.pub.problems.length, 0);
  assert.equal(rPersist.attempts, 1 + WorkStore.READ_RETRIES);

  const rTransient = await runProblemSweep((n, url, init) => {
    if (n === 1) {
      const err = new Error("aborted");
      err.name = "AbortError";
      throw err;
    }
    return blobFetch(url, init);
  });
  assert.equal(rTransient.pub.problems.length, 1);
  assert.equal(rTransient.attempts, 2);
});

test("[MI-8] readIntact: non-intact valid JSON ({}, [], 42, string) -> left out at once (1 attempt, 0 retries)", async () => {
  for (const bodyText of ["{}", "[]", "42", '"str"']) {
    const r = await runProblemSweep(() => new Response(bodyText, { status: 200, headers: { "content-type": "application/json" } }));
    assert.equal(r.pub.problems.length, 0, bodyText);
    assert.equal(r.attempts, 1, bodyText);
  }
});

