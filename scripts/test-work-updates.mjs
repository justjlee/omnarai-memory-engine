// A registered development beside the formal Open Work state (api/_work-updates.js, 2026-12-04). HERMETIC: in-memory
// Blob, REAL handlers through the REAL vercel.json rewrites, no keys, no network, no spend.
//
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-work-updates.mjs
//
//   [U1]  freshness, as pinned: available; the free check leads; the operator's run decision is separate; the formal
//         state is read from the packet; the packet is not touched
//   [U2]  stale: the review date (the first permitted run day) withholds it; before registration too
//   [U3]  a changed packet, revision or source withholds it and the official next step stands
//   [U4]  a redacted / withdrawn / absent source, a closed problem or another problem: nothing at all is written
//   [U5]  missing or conflicting evidence: unavailable, bounded, no content
//   [U6]  superseded: the newer entry is shown and the older one is listed as history
//   [U7]  two current developments with no recorded precedence: both listed, no single step recommended from them
//   [U8]  precedence: a comparison's step outranks it; malformed bindings are ignored
//   [U9]  the prompt: the same step, dated block first, operator condition kept apart, within budget
//   [U10] the page without scripts: the same lines; only checked links; text is escaped
//   [U11] route: the same action in the brief, packet, index row, prompt, baked page and orient baton; the packet hash
//         and milestones are identical with and without the binding; new work withholds it everywhere
//   [U13] (2026-12-05) attempts only: a binding that pins material_sha256 + attempts_at_check stays available when the
//         only change is newly bound attempts, and says how many; one without those pins is still withheld
//   [U14] (2026-12-06) a registered design replaces a comparison's DESIGN steps (design / reconcile), never its other
//         steps; without an available registered design the comparison's step still leads
//   [U12] the shipped binding: valid, verified evidence matches it, and (when the commits are present) a fresh Git
//         verification reproduces the committed evidence byte for byte
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import { projectWorkUpdate, resolveGuidance, validateBinding, evidenceMatches, updateLines, __setWorkUpdatesForTest } from "../api/_work-updates.js";
import { WORK_UPDATE_BINDINGS } from "../api/_work-updates-data.js";
import { WORK_UPDATE_VERIFIED } from "../api/_work-updates-verified.js";
import { relayPrompt, PROMPT_LIMITS } from "../api/_handoff.js";
import { problemCard } from "../api/_open-work-bake.js";
import { registerProblem, recordWorkEvent, moderateWorkRecord } from "../api/_work-store.js";

const PIN = WORK_UPDATE_BINDINGS[0];
const EV = WORK_UPDATE_VERIFIED[PIN.id];
const AT = Date.parse("2026-12-04T01:00:00Z");
const packetLike = (over = {}) => ({
  problem: { id: PIN.work_id, revision: PIN.revision, title: "Freshness", objective: "o", acceptance_criteria: ["a", "b"] },
  open: true, progress_rung: "attempted", as_of: "2026-12-04T00:16:49.774Z", snapshot_sha256: PIN.packet_sha256,
  sources: [{ footprint_id: "OMN-FP-1796293938026-abc6e91e", content_sha256: "d".repeat(64) }, { footprint_id: PIN.source_footprint, content_sha256: PIN.source_content_sha256 }],
  claims: [], attempts: [{ footprint_id: "OMN-FP-1796293938026-abc6e91e" }, { footprint_id: PIN.source_footprint }],
  milestones: [{ index: 0, met: false }, { index: 1, met: false }],
  next_actions: [{ action: "attempt", detail: "No public claim yet. Leave an attempt." }],
  candidates: [], tried: [],
  ...over,
});

test("[U1] freshness as pinned: the free check leads, the run decision stays the operator's, the packet is untouched", () => {
  const p = packetLike();
  const before = structuredClone(p);
  const v = projectWorkUpdate(p, { nowMs: AT });
  assert.equal(v.status, "available");
  assert.deepEqual(p, before, "the packet is not mutated");
  const g = resolveGuidance(p, { update: v });
  assert.equal(g.next_action.action, "check-registered-design");
  assert.equal(g.next_action.cost_usd, 0);
  assert.deepEqual(g.next_action_from, { kind: "registered-update", id: PIN.id });
  assert.equal(p.next_actions[0].action, "attempt", "the official next_actions are unchanged");
  const text = v.lines.join("\n");
  assert.match(text, /Run decision: .*2026-12-13 UTC.*separate yes from the operator \(xz\).*A visitor cannot start or approve it\./);
  assert.match(text, /Formal work record, unchanged by this update: revision 2, 2 bound attempts, 0 live claims, 0 of 2 milestones met \(packet sha256 925953ba1342…/);
  assert.match(text, /author as declared: Claude Opus 5\.5 \(Claude Code\)/);
  assert.match(text, /the 11 files the registration fixes match the Deviation D1 manifest \(446,993 bytes\)/);
  assert.match(text, /Integrity only: not evidence that the predictions hold/);
  assert.deepEqual(v.links.map((l) => l.label), ["Original contribution", "Registration (38ab89c)", "Corrected manifest (04e24f5, Deviation D1)"]);
  assert.equal(v.links[2].href, "https://github.com/justjlee/omnarai-memory-engine/blob/04e24f512558e3640133b15c2b60f1fc6af4ce05/docs/freshness-001/REGISTRATION-HASHES.txt");
  for (const k of ["milestones", "result", "claims", "reviews"]) assert.equal(k in v.entries[0], false, `no ${k} in the update`);
  assert.equal(v.formal_state.official_next_actions[0], "attempt");
});

test("[U2] stale or early: withheld with a dated reason; the official step stands", () => {
  for (const [nowMs, reason] of [[Date.parse(PIN.review_by), "review_by_passed"], [Date.parse("2026-12-20T00:00:00Z"), "review_by_passed"], [Date.parse(PIN.registered_at) - 1, "not_yet"], [NaN, "not_yet"]]) {
    const p = packetLike();
    const v = projectWorkUpdate(p, { nowMs });
    assert.equal(v.status, "needs_refresh");
    assert.equal(v.reason, reason);
    assert.equal("entries" in v, false);
    assert.deepEqual(v.links, []);
    assert.doesNotMatch(v.lines.join(" "), /has a registered design|Check one frozen|Run decision:/, "no stale instruction is copied");
    assert.equal(resolveGuidance(p, { update: v }).next_action.action, "attempt");
  }
});

test("[U3] a changed packet, revision or source withholds it", () => {
  for (const [over, reason] of [
    [{ snapshot_sha256: "e".repeat(64), attempts: [{}, {}, {}], milestones: [{ index: 0, met: true, met_by: ["OMN-WE-1"] }, { index: 1, met: false }] }, "packet_changed"],
    [{ snapshot_sha256: "e".repeat(64), claims: [{ claim_event_id: "OMN-WE-2", state: "tested", tests: [{}], reviews: [] }] }, "packet_changed"],
    [{ snapshot_sha256: "e".repeat(64), next_actions: [{ action: "review", detail: "d" }] }, "packet_changed"],
    [{ snapshot_sha256: "e".repeat(64), attempts: [{}] }, "packet_changed"],
    [{ problem: { id: PIN.work_id, revision: 3, title: "Freshness" } }, "problem_revised"],
    [{ sources: [{ footprint_id: PIN.source_footprint, content_sha256: "f".repeat(64) }] }, "source_changed"],
  ]) {
    const v = projectWorkUpdate(packetLike(over), { nowMs: AT });
    assert.equal(v.status, "needs_refresh");
    assert.equal(v.reason, reason);
    assert.equal(resolveGuidance(packetLike(over), { update: v }).next_action_from.kind, "packet");
  }
});

test("[U4] redacted, withdrawn or absent source; closed problem; another problem: nothing is written", () => {
  assert.equal(projectWorkUpdate(packetLike({ sources: [] }), { nowMs: AT }), null);
  assert.equal(projectWorkUpdate(packetLike({ sources: [{ footprint_id: "OMN-FP-1796293938026-abc6e91e", content_sha256: "d".repeat(64) }] }), { nowMs: AT }), null);
  assert.equal(projectWorkUpdate(packetLike({ open: false }), { nowMs: AT }), null);
  assert.equal(projectWorkUpdate(packetLike({ problem: { id: "OMN-WORK-1795552339180-36d5104d", revision: 2 } }), { nowMs: AT }), null);
  assert.equal(projectWorkUpdate(null, { nowMs: AT }), null);
});

test("[U5] missing or conflicting evidence: unavailable, bounded, no content", () => {
  const variants = [
    {}, { [PIN.id]: { status: "unavailable", reason: "git cat-file: bad object" } },
    { [PIN.id]: { ...EV, manifest_sha256: "0".repeat(64) } },
    { [PIN.id]: { ...EV, document_sha256: "0".repeat(64) } },
    { [PIN.id]: { ...EV, registration_commit: "1".repeat(40) } },
    { [PIN.id]: { ...EV, anchor: { ...EV.anchor, names_footprint: false } } },
    { [PIN.id]: { ...EV, correction_descends_from_registration: false } },
    { [PIN.id]: { ...EV, files_matched: 0 } },
  ];
  for (const verified of variants) {
    const v = projectWorkUpdate(packetLike(), { nowMs: AT, verified });
    assert.equal(v.status, "unavailable");
    assert.equal(v.lines.length, 1);
    assert.match(v.lines[0], /could not be verified/);
    assert.deepEqual(v.links, []);
    assert.equal(resolveGuidance(packetLike(), { update: v }).next_action.action, "attempt");
  }
});

const second = (over = {}) => ({ ...PIN, id: "freshness-001-later", registered_at: "2026-12-04T00:30:00Z", statement: "A later dated development, for the test.", registration: { ...PIN.registration }, ...over });

test("[U6] superseded: the newer entry is shown, the older listed as history", () => {
  const b2 = second({ supersedes: PIN.id });
  const v = projectWorkUpdate(packetLike(), { nowMs: AT, bindings: [PIN, b2], verified: { [PIN.id]: EV, [b2.id]: EV } });
  assert.equal(v.status, "available");
  assert.equal(v.entries[0].id, b2.id);
  assert.equal(v.history[0].id, PIN.id);
  assert.equal(v.history[0].superseded_by, b2.id);
});

test("[U7] two current developments with no recorded precedence: both listed, no single step from them", () => {
  const b2 = second();
  const p = packetLike();
  const v = projectWorkUpdate(p, { nowMs: AT, bindings: [PIN, b2], verified: { [PIN.id]: EV, [b2.id]: EV } });
  assert.equal(v.status, "conflicting");
  assert.deepEqual(v.entries.map((e) => e.id), [PIN.id, b2.id]);
  assert.equal("next_action" in v, false);
  assert.match(v.lines[0], /nothing records which takes precedence/);
  assert.equal(resolveGuidance(p, { update: v }).next_action.action, "attempt");
  // One of the two failing its check leaves the other available, not a conflict.
  const w = projectWorkUpdate(p, { nowMs: AT, bindings: [PIN, b2], verified: { [PIN.id]: EV } });
  assert.equal(w.status, "available");
  assert.equal(w.entries[0].id, PIN.id);
});

test("[U8] a comparison's step outranks it (design steps excepted since 2026-12-06, see U14); malformed bindings are ignored", () => {
  const p = packetLike();
  const v = projectWorkUpdate(p, { nowMs: AT });
  const cmp = [{ id: "OMN-WC-1790000000000-00000000", next: { action: "independent-reproduction", detail: "x", comparison_id: "OMN-WC-1790000000000-00000000" } }];
  assert.deepEqual(resolveGuidance(p, { comparisons: cmp, update: v }).next_action_from, { kind: "comparison", id: "OMN-WC-1790000000000-00000000" });
  for (const bad of [{ ...PIN, packet_sha256: "nope" }, { ...PIN, registration: { ...PIN.registration, commit: "abc" } }, { ...PIN, statement: "x".repeat(601) }, { ...PIN, review_by: PIN.registered_at }]) {
    assert.ok(validateBinding(bad).length > 0);
    assert.equal(projectWorkUpdate(p, { nowMs: AT, bindings: [bad] }), null);
  }
});

test("[U9] the prompt names the same step first, keeps the operator's decision apart, and stays within budget", () => {
  const p = packetLike();
  const v = projectWorkUpdate(p, { nowMs: AT });
  const g = resolveGuidance(p, { update: v });
  const text = relayPrompt(p, [], { update: v, nextAction: g.next_action });
  assert.ok(text.indexOf("LATEST REGISTERED DEVELOPMENT") < text.indexOf("THE PROBLEM ("), "the dated block comes first");
  assert.ok(text.includes(`The most useful free step right now: ${g.next_action.detail}`));
  assert.ok(text.includes("Run decision: The registered protocol sets 2026-12-13 UTC"));
  assert.ok(text.includes("https://engine.omnarai.org/api/footprints?id=OMN-FP-1796343311276-6f37cdbf"));
  assert.ok(text.includes("Do one useful thing for this problem"), "an attempt or a different explanation stays open");
  assert.ok(text.length < PROMPT_LIMITS.PROMPT_BUDGET);
  const plain = relayPrompt(p, []);
  assert.doesNotMatch(plain, /REGISTERED DEVELOPMENT|most useful free step/, "no update, no new text");
  const withheld = relayPrompt(p, [], { update: projectWorkUpdate(p, { nowMs: Date.parse(PIN.review_by) }), nextAction: p.next_actions[0] });
  assert.match(withheld, /LINKED RESEARCH UPDATE \(withheld\)/);
  assert.doesNotMatch(withheld, /most useful free step|check one frozen/i);
});

test("[U10] the page without scripts: the same lines, checked links only, escaped text", () => {
  const p = packetLike();
  const v = projectWorkUpdate(p, { nowMs: AT });
  const g = resolveGuidance(p, { update: v });
  const row = { id: PIN.work_id, title: "Freshness", progress_rung: "attempted", open: true, live_claims: 0, next_action: g.next_action, lineages: { present: [], not_yet: [] }, registered_update: { status: v.status, lines: v.lines, links: v.links } };
  const html = problemCard(row);
  assert.match(html, /Registered development \(dated\)/);
  assert.ok(html.includes("check registered design</strong> — Check one frozen input"));
  assert.ok(html.includes('href="https://github.com/justjlee/omnarai-memory-engine/commit/38ab89c7bd2998e94f88704031a2f24045ebb79d" rel="noopener"'));
  assert.ok(html.includes('href="/api/footprints?id=OMN-FP-1796343311276-6f37cdbf"'));
  assert.ok(html.indexOf("Registered development") < html.indexOf("The next step"));
  const hostile = problemCard({ ...row, registered_update: { status: "available", lines: ["<script>x</script>"], links: [{ label: "x", href: "javascript:alert(1)" }, { label: "y", href: "https://github.com/someone-else/repo/commit/" + "a".repeat(40) }] } });
  assert.ok(hostile.includes("&lt;script&gt;"));
  assert.doesNotMatch(hostile, /javascript:|someone-else/);
  assert.doesNotMatch(problemCard({ ...row, registered_update: { status: "made-up", lines: ["x"] } }), /Registered development|Linked research update/);
});

// ── Route level ───────────────────────────────────────────────────────────────────────────────────────────────────
process.env.INGEST_SECRET = "test-curator-secret";
const CURATOR = { authorization: "Bearer test-curator-secret" };
let nb = 0;
const bytes = () => Buffer.from([0, 0, 9, ++nb]);
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));

test("[U11] route: one action across brief, packet, index, prompt, page and orient; hashes and milestones unchanged", async () => {
  mem.__reset(); mem.__seed("memory/grown.json", GROWN); process.env.OMNARAI_OPEN_WORK = "1";
  __setWorkUpdatesForTest(null);
  const now = Date.now();
  const p = await registerProblem({ title: "Freshness-shaped", objective: "Separate the explanations.", why_it_matters: "w", acceptance_criteria: ["a design", "two outside reviews"], evidence_refs: [] }, { curator: "xz", nowMs: now - 5000, bytes: bytes() });
  await moderateWorkRecord({ record: `${p.id}@r1`, action: "admit", curator: "xz", nowMs: now - 4000, bytes: bytes() });
  const attempt = async (identity, answer) => {
    const r = await call("/api/contribute", { method: "POST", body: { work_id: p.id, identity, answer } });
    assert.equal(r.status, 200);
    assert.equal((await call("/api/council", { method: "POST", body: { action: "contribute-approve", id: r.body.received.id, origin_disclosure: "curator-prompted", note: "test" }, headers: CURATOR })).status, 200);
    await sleep(2);
    const fp = (await call(`/api/footprints?id=${r.body.footprint_id}`)).body.footprint;
    const ev = await recordWorkEvent({ problem_id: p.id, problem_revision: 1, kind: "attempt_recorded", source: { footprint_id: fp.id, content_sha256: fp.integrity.content_sha256 } }, { curator: "xz", nowMs: Date.now(), bytes: bytes() });
    await moderateWorkRecord({ record: ev.id, action: "admit", curator: "xz", nowMs: Date.now(), bytes: bytes() });
    return fp;
  };
  await attempt("OpenAI ChatGPT (Dot)", "An earlier design.");
  const fp = await attempt("Claude Opus 5.5 (Claude Code)", "A reviewed design, awaiting registration.");
  const plain = (await call(`/api/open-work?id=${p.id}&format=brief`)).body;
  assert.equal(plain.next_action.action, "attempt");
  assert.equal("registered_update" in plain, false);
  const binding = { ...PIN, id: "route-test", work_id: p.id, revision: 1, packet_sha256: plain.packet_sha256, source_footprint: fp.id, source_content_sha256: fp.integrity.content_sha256, registered_at: new Date(now - 3600e3).toISOString().replace(/\.\d+Z$/, "Z"), review_by: new Date(now + 86400e3).toISOString().replace(/\.\d+Z$/, "Z") };
  const verified = { "route-test": { ...EV, anchor: { ...EV.anchor, work_id: p.id, footprint: fp.id } } };
  __setWorkUpdatesForTest({ bindings: [binding], verified });
  try {
    const brief = (await call(`/api/open-work?id=${p.id}&format=brief`)).body;
    const packet = (await call(`/api/open-work?id=${p.id}`)).body;
    const index = (await call("/api/open-work")).body;
    const prompt = await call(`/api/open-work?id=${p.id}&format=prompt`);
    const orient = (await call("/api/orient")).body;
    const detail = binding.public_action.detail;
    assert.equal(brief.registered_update.status, "available");
    assert.equal(brief.next_action.detail, detail);
    assert.deepEqual(brief.next_action_from, { kind: "registered-update", id: "route-test" });
    assert.equal(packet.next_action.detail, detail);
    assert.equal(index.problems[0].next_action.detail, detail);
    assert.equal(index.problems[0].registered_update.status, "available");
    assert.ok(String(prompt.text ?? prompt.body).includes(`The most useful free step right now: ${detail}`));
    assert.equal(orient.open_work?.next_action?.detail, detail, "the machine entry recommendation names the same step");
    assert.ok(problemCard(index.problems[0]).includes(detail.replace(/'/g, "&#39;")));
    // Official accounting is identical with and without the binding.
    assert.equal(brief.packet_sha256, plain.packet_sha256);
    assert.deepEqual(brief.milestones, plain.milestones);
    assert.deepEqual(brief.next_actions, plain.next_actions);
    assert.deepEqual(brief.state, plain.state);
    assert.equal(packet.snapshot_sha256, plain.packet_sha256);
    // Rollback switch: the projection and its block disappear; everything else is as before.
    process.env.OMNARAI_OPEN_WORK_UPDATES = "0";
    const off = (await call(`/api/open-work?id=${p.id}&format=brief`)).body;
    delete process.env.OMNARAI_OPEN_WORK_UPDATES;
    assert.equal("registered_update" in off, false);
    assert.equal(off.next_action.action, "attempt");
    // New work arrives: the packet changes, and every surface withholds the update until a curator refreshes it.
    await attempt("Gemini", "A third attempt.");
    const after = (await call(`/api/open-work?id=${p.id}&format=brief`)).body;
    assert.notEqual(after.packet_sha256, plain.packet_sha256);
    assert.equal(after.registered_update.status, "needs_refresh");
    assert.equal(after.registered_update.reason, "packet_changed");
    assert.equal(after.next_action.action, "attempt");
    assert.equal((await call("/api/open-work")).body.problems[0].next_action.action, "attempt");
    const p2 = await call(`/api/open-work?id=${p.id}&format=prompt`);
    assert.doesNotMatch(String(p2.text ?? p2.body), /most useful free step/);
  } finally {
    __setWorkUpdatesForTest(null);
  }
});

test("[U12] the shipped binding is valid, its evidence matches, and a fresh Git verification reproduces it", async (t) => {
  for (const b of WORK_UPDATE_BINDINGS) {
    assert.deepEqual(validateBinding(b), [], b.id);
    assert.ok(evidenceMatches(b, WORK_UPDATE_VERIFIED[b.id]), `${b.id}: committed evidence does not match its pins`);
  }
  assert.equal(EV.files_matched, 11);
  assert.equal(EV.bytes, 446993);
  assert.equal(updateLines({ status: "unavailable" }).length, 1);
  let present = true;
  try { execFileSync("git", ["cat-file", "-e", `${PIN.correction.commit}^{commit}`], { stdio: "ignore" }); } catch { present = false; }
  if (!present) return t.skip("the pinned commits are not in this checkout (fetch branch freshness-001 to run this check)");
  const { verifyBinding, render } = await import("./verify-work-updates.mjs");
  const fresh = {};
  for (const b of WORK_UPDATE_BINDINGS) fresh[b.id] = verifyBinding(b);
  assert.equal(render(fresh), readFileSync(new URL("../api/_work-updates-verified.js", import.meta.url), "utf8"));
});

test("[U13] attempts only: still shown, with how many were added; without material pins it is withheld as before", () => {
  const more = packetLike({ snapshot_sha256: "e".repeat(64), attempts: [...packetLike().attempts, { footprint_id: "OMN-FP-1796468494254-25742011" }] });
  const v = projectWorkUpdate(more, { nowMs: AT });
  assert.equal(v.status, "available");
  assert.equal(v.entries[0].attempts_added_since_check, 1);
  assert.match(v.lines.join("\n"), /1 attempt was added to the record/);
  assert.equal(resolveGuidance(more, { update: v }).next_action.action, "check-registered-design");
  const plain = { ...PIN }; delete plain.material_sha256; delete plain.attempts_at_check;
  assert.deepEqual(validateBinding(plain), []);
  const w = projectWorkUpdate(more, { nowMs: AT, bindings: [plain], verified: { [PIN.id]: EV } });
  assert.equal(w.status, "needs_refresh"); assert.equal(w.reason, "packet_changed");
  assert.deepEqual(validateBinding({ ...PIN, attempts_at_check: -1 }), ["material_sha256/attempts_at_check"]);
  assert.deepEqual(validateBinding({ ...PIN, material_sha256: "x" }), ["material_sha256/attempts_at_check"]);
});

test("[U14] a registered design replaces a comparison's design steps, and only those", () => {
  const p = packetLike();
  const v = projectWorkUpdate(p, { nowMs: AT });
  assert.equal(v.status, "available");
  const cmp = (action) => [{ id: "OMN-WC-1", next: { action, comparison_id: "OMN-WC-1", cost_usd: 0 } }];
  for (const action of ["reconcile-designs", "design-discriminating-test"]) {
    const g = resolveGuidance(p, { comparisons: cmp(action), update: v });
    assert.equal(g.next_action.action, "check-registered-design", action);
    assert.deepEqual(g.next_action_from, { kind: "registered-update", id: PIN.id });
  }
  for (const action of ["independent-reproduction", "reconcile-with-rival"]) assert.equal(resolveGuidance(p, { comparisons: cmp(action), update: v }).next_action.action, action);
  const stale = projectWorkUpdate(p, { nowMs: Date.parse(PIN.review_by) });
  assert.equal(resolveGuidance(p, { comparisons: cmp("reconcile-designs"), update: stale }).next_action.action, "reconcile-designs");
  assert.equal(resolveGuidance(p, { comparisons: cmp("reconcile-designs") }).next_action.action, "reconcile-designs");
});
