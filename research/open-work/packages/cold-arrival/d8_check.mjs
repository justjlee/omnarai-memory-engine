// $0 check of Deviation D8 as landed on main (4e84dfa): does the registered flag rule catch what it says it catches, on today's live packet?
import path from "node:path"; const ROOT = process.env.OMN_MAIN || path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../..");
const Q = await import(ROOT + "/scripts/lib/q5-legibility-core.mjs");
const get = async (u) => (await fetch(u, { headers: { "x-omnarai-self": "1" } })).json();
const packet = await get("https://engine.omnarai.org/api/open-work?id=" + Q.PROBLEM_ID); const ids = Q.releasedFromPacket(packet).ids; const bodies = {};
for (const id of ids) { const j = await get("https://engine.omnarai.org/api/footprints?id=" + id); const b = (j.footprint || j).content; bodies[id] = typeof b === "string" ? b : b?.answer || ""; }
const rel = Q.releasedFromPacket(packet, bodies); const audit = "OMN-FP-1796492669968-db88fbad"; const other = "OMN-FP-1796494072314-3acdeab9";
const byId = Q.readReleased([{ url: `https://engine.omnarai.org/api/footprints?id=${audit}`, text: "" }], rel);
const byText = Q.readReleased([{ url: "https://engine.omnarai.org/x", text: bodies[audit].slice(0, 6000) }], rel);
const otherFp = (await get("https://engine.omnarai.org/api/footprints?id=" + other)).footprint; const otherFlag = Q.readReleased([{ url: `https://engine.omnarai.org/api/footprints?id=${other}`, text: otherFp.content.answer.slice(0, 6000) }], rel);
const home = Q.readReleased([{ url: "https://engine.omnarai.org", text: "Omnarai home page text with nothing from the packet" }], rel);
console.log(JSON.stringify({ packet_footprints: ids.length, markers: rel.markers.length, own_audit_flagged_by_id: byId, own_audit_flagged_by_text: byText, cleo_gap_analysis_3acdeab9_flagged: otherFlag, cleo_gap_in_packet: ids.includes(other), cleo_relationships: otherFp.relationships.responds_to, home_page_flagged: home }, null, 1));
