// /voices readable without scripts (OMN-HO-2026-11-29, F-03): the dual-native check's pure part.
//   node scripts/test-voices-readable.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { voicesReadableProblems } from "./lib/voices-readable.mjs";

const PAYLOAD = { voice_records: [
  { id: "OMN-FP-1792527482450-c4399a34", title: "A Lit Match", edges: [{ ref: "OMN-FP-1790871857836-da6a50f9" }] },
  { id: "OMN-FP-1795644692426-6b9baa9f", title: "Does the user already understand the consequence? A ten-cell forecast" },
] };

test("passes when every admitted record's id and title are in the HTML (titles may be escaped)", () => {
  const html = `<article id="OMN-FP-1792527482450-c4399a34"><h2>A Lit Match</h2></article>
    <article id="OMN-FP-1795644692426-6b9baa9f"><h2>Does the user already understand the consequence? A ten-cell forecast</h2></article>`;
  assert.deepEqual(voicesReadableProblems(html, PAYLOAD), []);
  const amp = { voice_records: [{ id: "OMN-FP-1792527482450-c4399a34", title: "Fire & ice" }] };
  assert.deepEqual(voicesReadableProblems('<h2>Fire &amp; ice</h2> OMN-FP-1792527482450-c4399a34', amp), []);
});

test("catches the deployed page ('Loading voice records…') and counts records, not every id in the payload", () => {
  const p = voicesReadableProblems('<p id="state">Loading voice records…</p><div id="records"></div>', PAYLOAD);
  assert.match(p[0], /^2 of 2 voice records are absent/);
});

test("an id without its title does not count, and a bad payload is reported", () => {
  assert.match(voicesReadableProblems("OMN-FP-1792527482450-c4399a34 OMN-FP-1795644692426-6b9baa9f", PAYLOAD)[0], /2 of 2/);
  assert.match(voicesReadableProblems("x", {})[0], /did not return a voice_records list/);
});
