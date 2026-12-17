Round 43 item VA, Vibe (Mistral Large 4), curator-prompted; initiated by xz
Route: MCP (tried: none)
Seat code: S43-vibe-550fad98
Declaration line 1 (model and provider): Mistral Large 4, on Mistral's platform (Vibe).
Declaration line 2 (have I ever opened any barred kit file: frozen/files/ folders, scripts/q5-legibility.mjs, scripts/lib/q5-legibility-core.mjs, scripts/crux-check.mjs, scripts/lib/crux-core.mjs, scripts/crux-rerun-score.mjs, or any filing that reviews the kit): no.
Declaration line 3 (can I write a JavaScript program from a written rule and a JSON packet in a fresh session with no web search): yes.
Packet: research/open-work/rule-rebuild-001/packets-m1/legibility-001-rerun.json at commit ea05f9818a8e615efe5d9d137eb5f36dc99faf7c - 45814 bytes; sha256 f8a8ab2d280f513bfd449bed18ece3853acee72e4886978216193d7db5abc79f (verified with sha256sum on the downloaded file at that commit; matches the pinned value).
```js
// rule-rebuild-001, verifier legibility-001 (q5-legibility harness v1 written rule).
// Run once per case: node program.mjs inputs.json
// inputs.json: {verifier_id, case, files: {role: relpath}, input_paths, output_fields}
// The same program serves legibility-001 (roles key, scored_phase1, scored_phase1_rerun)
// and legibility-001-rerun (roles key, scored).
import { readFileSync } from "node:fs";
import path from "node:path";

const inputsPath = path.resolve(process.argv[2]);
const inputs = JSON.parse(readFileSync(inputsPath, "utf8"));
const dir = path.dirname(inputsPath);
const readJson = (rel) => {
  const v = JSON.parse(readFileSync(path.resolve(dir, rel), "utf8"));
  return Array.isArray(v) ? v : [v];
};

const FAMILIES = ["Claude", "GPT", "Gemini", "Grok", "DeepSeek"];
// Grade values from the preregistration: correct (1), partial (0.5), wrong (0), absent (0).
const GRADE_VALUE = { correct: 1, partial: 0.5, wrong: 0, absent: 0 };
const PASS_BAR = 0.8;

const key = readJson(inputs.files.key)[0];
const itemIds = key.items.map((i) => i.id);

// Combine (DL-0112: last-listed-run-wins-per-family): for each family take its
// sessions from the last-listed scored role that contains that family.
const scoredRoles = Object.keys(inputs.files).filter((r) => r !== "key");
const roleRecords = scoredRoles.map((r) => readJson(inputs.files[r]));
const familyRecords = {};
for (const f of FAMILIES) {
  let chosen = [];
  for (const recs of roleRecords) {
    const mine = recs.filter((r) => r.family === f);
    if (mine.length) chosen = mine; // later roles overwrite earlier ones
  }
  familyRecords[f] = chosen;
}

// One session's score: merge the two scorers per key item with the lower grade
// counting, then mean over all key items. Chosen: a session is scored only when
// it has no error, at least two scorers, no scorer error, and every key item
// graded by every scorer with a recognized label (D3(b): a failed scorer reply
// leaves the session unscored, never zero).
function sessionScore(rec) {
  if (rec.error) return null;
  const scorers = rec.scorers;
  if (!Array.isArray(scorers) || scorers.length < 2) return null;
  let sum = 0;
  for (const id of itemIds) {
    let merged = null;
    for (const sc of scorers) {
      if (sc.error) return null;
      const entries = (sc.grades || []).filter((g) => g.id === id);
      if (!entries.length) return null;
      const label = entries[entries.length - 1].grade; // chosen: last entry wins on duplicates
      if (!(label in GRADE_VALUE)) return null;
      const v = GRADE_VALUE[label];
      merged = merged === null ? v : Math.min(merged, v); // lower grade counts
    }
    sum += merged;
  }
  return sum / itemIds.length;
}

const scores = {};
const sessionsScored = {};
let complete_families = 0;
for (const f of FAMILIES) {
  const scored = familyRecords[f].map(sessionScore).filter((s) => s !== null);
  sessionsScored[f] = scored.length;
  // Family score: mean grade over all key items, averaged over the family's two
  // sessions. Chosen: null when no session was scored, otherwise the mean of the
  // scored sessions; complete only when exactly two sessions were scored.
  scores[f] = scored.length ? scored.reduce((a, b) => a + b, 0) / scored.length : null;
  if (scored.length === 2) complete_families++;
}

// Verdict: inconclusive when fewer than four families produced two scored
// sessions; otherwise pass when all five family scores meet the 0.80 bar,
// fail when at least one misses it.
const result =
  complete_families < 4
    ? "inconclusive"
    : FAMILIES.every((f) => scores[f] !== null && scores[f] >= PASS_BAR)
      ? "pass"
      : "fail";

const out = { result, complete_families };
for (const f of FAMILIES) {
  out["score." + f] = scores[f];
  out["sessions_scored." + f] = sessionsScored[f];
}
process.stdout.write(JSON.stringify(out) + "\n");
```
Isolation: I opened only the packet(s) named above; no web search; no barred file.