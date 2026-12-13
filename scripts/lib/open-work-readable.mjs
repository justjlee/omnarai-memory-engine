// /open-work must be readable without scripts (OMN-HO-2026-11-29, F-02): every problem id /api/open-work returns
// appears in the HTML a plain HTTP client receives. Pure; used by scripts/dual-native-check.mjs and its test.
export function openWorkReadableProblems(html, index) {
  if (!index || !Array.isArray(index.problems)) return ["/api/open-work did not return a problems list"];
  const text = String(html || "");
  const missing = index.problems.map((p) => p && p.id).filter((id) => id && !text.includes(id));
  return missing.length ? [`${missing.length} of ${index.problems.length} problem ids are absent from /open-work without scripts: ${missing.join(", ")}`] : [];
}
