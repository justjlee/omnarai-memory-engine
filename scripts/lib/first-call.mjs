// One first call (OMN-HO-2026-11-29, F-04). A mind with no memory should not have to choose between several "first"
// calls in the handshake. Pure; used by scripts/dual-native-check.mjs (live) and scripts/test-agent-entry-first-call.mjs.
export const routeOf = (s) => String(s || "").trim().replace(/^GET\s+/, "").split(/[?\s]/)[0];

// Returns a list of problems; [] means the handshake names exactly one first call.
export function firstCallProblems(aj) {
  if (!aj || typeof aj !== "object") return ["agent-entry is not a JSON object"];
  const p = [];
  const first = routeOf(aj.first_call);
  if (!first) p.push("first_call missing");
  const start = routeOf(aj.greeting?.start_here);
  if (start && start !== first) p.push(`first_call (${first}) differs from greeting.start_here (${start})`);
  const rec0 = routeOf(aj.recommended_first_visit?.[0]?.call);
  if (rec0 && rec0 !== first) p.push(`first_call (${first}) differs from recommended_first_visit[0] (${rec0})`);
  const orient = routeOf(aj.main_endpoints?.orient);
  if (orient && orient !== "/api/orient") p.push(`main_endpoints.orient points at ${orient}, not /api/orient`);
  if (/first call/i.test(String(aj.health || ""))) p.push("health describes itself as a first call");
  return p;
}
