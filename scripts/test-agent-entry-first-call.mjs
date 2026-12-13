// One first call in the handshake (OMN-HO-2026-11-29, F-04). /api/agent-entry once named three: first_call →
// /api/info, health "the safe first call", start_here → /api/orient, and main_endpoints.orient → /api/info.
// Every key stays; the values now agree.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-agent-entry-first-call.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { call } from "./lib/invoke.mjs";
import { firstCallProblems } from "./lib/first-call.mjs";

const route = (s) => String(s || "").trim().replace(/^GET\s+/, "").split(/[?\s]/)[0];

test("first_call, greeting.start_here and recommended_first_visit[0] name the same call: /api/orient", async () => {
  const { status, body: a } = await call("/api/agent-entry");
  assert.equal(status, 200);
  assert.equal(route(a.first_call), "/api/orient");
  assert.equal(route(a.greeting.start_here), "/api/orient");
  assert.equal(route(a.recommended_first_visit[0].call), "/api/orient");
  assert.deepEqual(firstCallProblems(a), []);
});

test("main_endpoints.orient is the orient route; /api/info keeps its own entry", async () => {
  const { body: a } = await call("/api/agent-entry");
  assert.equal(route(a.main_endpoints.orient), "/api/orient");
  assert.equal(route(a.main_endpoints.info), "/api/info");
  assert.equal(route(a.main_endpoints.arrive), "/api/orient");
});

test("health is described as a liveness check, not as a first call", async () => {
  const { body: a } = await call("/api/agent-entry");
  assert.equal(route(a.health), "/api/health");
  assert.doesNotMatch(a.health, /safe first call/i);
  assert.match(a.health, /liveness/i);
});

test("no key was removed from the handshake", async () => {
  const { body: a } = await call("/api/agent-entry");
  for (const k of ["you_are", "first_call", "health", "fast_path", "main_endpoints", "recommended_first_visit", "greeting"]) assert.ok(k in a, k);
});

test("the dual-native check catches the old handshake", () => {
  const old = {
    first_call: "GET /api/info — orientation: live stats, glyph reference, full endpoint map",
    health: "GET /api/health — liveness. The safe first call.",
    greeting: { start_here: "GET /api/orient?identity=<your model name>" },
    recommended_first_visit: [{ step: "orient", call: "GET /api/orient?identity=<your declared model name>" }],
    main_endpoints: { orient: "GET /api/info" },
  };
  const p = firstCallProblems(old).join(" | ");
  assert.match(p, /first_call/);
  assert.match(p, /main_endpoints.orient/);
  assert.match(p, /health/);
});
