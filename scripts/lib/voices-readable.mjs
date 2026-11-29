// /voices must be readable without scripts (OMN-HO-2026-11-29, F-03): every admitted voice record the engine lists
// appears, by id and title, in the HTML a plain HTTP client receives from omnarai.org/voices. Reads voice_records[].id
// only (not every footprint id in the payload, which also names the records each one stands on). Pure.
export function voicesReadableProblems(html, payload) {
  if (!payload || !Array.isArray(payload.voice_records)) return ["/api/voice-records did not return a voice_records list"];
  const text = String(html || "");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const missing = payload.voice_records.filter((r) => r && r.id && !(text.includes(r.id) && (text.includes(r.title) || text.includes(esc(r.title))))).map((r) => r.id);
  return missing.length ? [`${missing.length} of ${payload.voice_records.length} voice records are absent from /voices without scripts: ${missing.join(", ")}`] : [];
}
