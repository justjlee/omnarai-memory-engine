// Stewardship §3 banner (api/_stewardship.js; draft policy, 2026-12-04). Hermetic.
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-stewardship.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { curatorPresence, curatorActions, ABSENCE_BANNER_DAYS } from "../api/_stewardship.js";

const NOW = Date.parse("2026-12-04T21:00:00Z");
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();

test("no banner while the curator acted within 30 days", () => {
  const p = curatorPresence([{ at: daysAgo(2), kind: "footprint review" }, { at: daysAgo(40), kind: "claims registry update" }], { nowMs: NOW });
  assert.equal(p.days_since, 2);
  assert.equal(p.banner, null);
  assert.equal(p.last_action_kind, "footprint review");
});

test("at 30 days the banner states the date and what keeps working, and claims nothing else", () => {
  const p = curatorPresence([{ at: daysAgo(ABSENCE_BANNER_DAYS), kind: "footprint review" }], { nowMs: NOW });
  assert.match(p.banner, /last recorded action was on 2026-11-04 \(30 days ago\)/);
  assert.match(p.banner, /keeps serving/);
  assert.match(p.banner, /No paid run starts/);
  assert.doesNotMatch(p.banner, /verified|approved|endorse/i);
});

test("at 90 days with no successor, it says nothing new is admitted", () => {
  const p = curatorPresence([{ at: daysAgo(91) }], { nowMs: NOW });
  assert.match(p.banner, /No successor is named, so nothing new is admitted/);
  const s = curatorPresence([{ at: daysAgo(91) }], { nowMs: NOW, successorNamed: true });
  assert.match(s.banner, /named successor now holds admission/);
});

test("an unreadable record gives 'unknown', never a banner", () => {
  const p = curatorPresence([], { nowMs: NOW });
  assert.equal(p.banner, null);
  assert.equal(p.last_curator_action_at, null);
  assert.match(p.unknown, /unknown, not assumed/);
  assert.equal(curatorPresence([{ at: "not a date" }], { nowMs: NOW }).banner, null);
});

test("a future-dated action cannot hide an absence", () => {
  const p = curatorPresence([{ at: "2027-06-01T00:00:00Z" }, { at: daysAgo(45) }], { nowMs: NOW });
  assert.equal(p.days_since, 45);
  assert.ok(p.banner);
});

test("actions come from footprint reviews and the claims registry date", () => {
  const a = curatorActions({ hydrated: [{ entry: { reviewed_at: daysAgo(3) } }, { entry: {} }], claimsUpdatedAt: "2026-11-24" });
  assert.deepEqual(a.map((x) => x.kind).sort(), ["claims registry update", "footprint review"]);
});

test("the page script writes the banner with textContent only and never assumes absence on a failed read", () => {
  const js = readFileSync("public/stewardship-banner.js", "utf-8");
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|document\.write/);
  assert.match(js, /\.catch\(\(\) => \{\}\)/);
  assert.match(readFileSync("public/open-work.html", "utf-8"), /stewardship-banner\.js/);
});

test("the manifest carries domains.stewardship", () => {
  const src = readFileSync("api/info.js", "utf-8");
  assert.match(src, /curatorPresence\(curatorActions\(/);
  assert.match(src, /\n\s+stewardship,\n/);
});
