// Antigravity's reviews of the reserved-name rule: round 32 (AG-RN-F1..F6) and round 33 (AG-RN-F7..F10 + NOTEs).
// Every bypass shown is a test that must FAIL on the commit before its fix (b541b46 for F1..F6, a6f08da for F7..F10)
// and PASS once fixed, plus ordinary identities that must still go through and the known refusals of honest names
// ([RN-FP], recorded so a later change makes them better or worse on purpose).
// Uses only reservedIdentityRefusal and the routes, so the same file runs against the commits before the fixes.
// HERMETIC (in-memory Blob, no network, no model calls).
//   node --import ./scripts/lib/register-mem-blob.mjs --test scripts/test-reserved-names-ag.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as mem from "./lib/mem-blob.mjs";
import { call } from "./lib/invoke.mjs";
import { GROWN } from "./lib/fixtures.mjs";
import { reservedIdentityRefusal as refuse } from "../api/_reserved-names.js";
import { saveCouncilRun } from "../api/_questions.js";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.INGEST_SECRET = "test-curator-secret";
process.env.OMNARAI_SUGGESTIONS = "1";
const ID1 = "OMN-D1780000000001";
const PUBLIC = { "x-forwarded-for": "203.0.113.10" };
const CURATOR = { ...PUBLIC, authorization: "Bearer test-curator-secret" };
const PREFIXES = ["contributions/", "footprints/events/", "suggestions/", "question-proposals/", "proposals/"];
const stored = () => PREFIXES.reduce((n, p) => n + mem.__dump(p).length + mem.__dumpPrivate(p).length, 0);
function fresh() { mem.__reset(); mem.__seed("memory/grown.json", GROWN); process.env.CONTRIB_DAILY_CAP = "50"; }
const refusedAll = (ids) => { const missed = ids.filter((id) => !refuse(id)); assert.deepEqual(missed, [], `allowed but should be refused: ${JSON.stringify(missed)}`); };
const voice = (identity, headers = PUBLIC) => call("/api/voice-records", { method: "POST", headers, body: { identity, title: "Reserved-name probe", text: "Probe text." } });

// ── AG-RN-F1: the identity checked must be the identity stored ──────────────────────────────────────────────────────
test("[AG-RN-F1] an empty or false identity cannot hand the signature to model/author; nothing is stored", async () => {
  fresh();
  const before = stored();
  for (const extra of [{ identity: "", model: "xz" }, { identity: "", author: "Jonathan Lee" }, { identity: false, model: "curator" }, { model: "Yonotai" }, { identity: null, author: "justjlee" }]) {
    const r = await call("/api/contribute", { method: "POST", headers: PUBLIC, body: { id: ID1, justification: "new_contributor", answer: "Forged.", ...extra } });
    assert.equal(r.status, 400, `${JSON.stringify(extra)} → ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
    assert.equal(r.body.code, "RESERVED_IDENTITY", JSON.stringify(extra));
  }
  assert.equal(stored(), before, "no blob written");
});

test("[AG-RN-F1b] the stored identity is cut to 80 characters; the cut value is the one checked", async () => {
  fresh();
  const identity = `${"a".repeat(67)} Jonathan Leeds`; // stored as "aaa… Jonathan Lee"
  assert.equal(identity.trim().slice(0, 80).endsWith("Jonathan Lee"), true);
  const r = await call("/api/contribute", { method: "POST", headers: PUBLIC, body: { id: ID1, identity, justification: "new_contributor", answer: "Forged." } });
  assert.equal(r.status, 400, JSON.stringify(r.body).slice(0, 200));
  assert.equal(r.body.code, "RESERVED_IDENTITY");
});

// ── AG-RN-F2: a leading delimiter must not empty the signature ──────────────────────────────────────────────────────
const F2 = ["(xz)", "[xz]", "— xz", "| xz", "(Jonathan Lee)", "[curator]", "{xz}", "/xz", ", xz", "– Yonotai", "((justjlee))"];
test("[AG-RN-F2] leading delimiters and brackets: refused", () => refusedAll(F2));

// ── AG-RN-F3: "in the voice of" is no exemption ────────────────────────────────────────────────────────────────────
const F3 = ["xz, in the voice of xz", "xz (in the voice of Claude)", "Jonathan Lee, in the voice of the curator", "in the voice of xz", "GPT-6.2, in the voice of xz", "Claude, in the voice of the curator"];
test("[AG-RN-F3] 'in the voice of' neither excuses a reserved signer nor carries a reserved name: refused", () => refusedAll(F3));

// ── AG-RN-F4: other delimiters, qualifiers and word order ───────────────────────────────────────────────────────────
const F4 = ["xz - human", "xz: Omnarai", "Jonathan Lee - curator", "curator: Jonathan Lee", "xz & Claude", "Lee, Jonathan", "Lee Jonathan", "xz the curator", "curator Jonathan Lee", "Jonathan 'xz' Lee", "Jonathan J. Lee", "Jonathan \"Jon\" Lee", "xz+Claude", "Claude; xz", "Claude / xz", "Omnai (ChatGPT, OpenAI) | xz", "Claude | xz", "the Omnarai curator", "j u s t j l e e"];
test("[AG-RN-F4] unlisted delimiters, qualifiers, co-credits and word order: refused", () => refusedAll(F4));

// ── AG-RN-F5: look-alike letters and invisible characters ───────────────────────────────────────────────────────────
const F5 = ["хz", "ΧΖ", "сurator", "Jonаthan Lеe", "Yоnotai", "justjlеe", "x​z", "x‍z", "⁠xz⁠", "x­z", "Jona‌than Lee", "𝐱𝐳", "ⓧⓩ", "ＸＺ", "x́z"];
test("[AG-RN-F5] Cyrillic/Greek look-alikes, zero-width and format characters, styled letters: refused", () => refusedAll(F5));

test("[AG-RN-F2..F5] the same identities are refused by a real write route; nothing is stored", async () => {
  fresh();
  const before = stored();
  for (const id of ["(xz)", "xz (in the voice of Claude)", "Lee, Jonathan", "хz", "Claude | xz"]) {
    const r = await voice(id);
    assert.equal(r.status, 400, `${JSON.stringify(id)} → ${r.status}`);
    assert.equal(r.body.code, "RESERVED_IDENTITY");
  }
  assert.equal(stored(), before);
});

// ── AG-RN-F6: the two write routes that had no check ────────────────────────────────────────────────────────────────
test("[AG-RN-F6] POST /api/propose-question refuses a reserved proposer or identity; nothing is stored", async () => {
  fresh();
  const runs = ["OMN-R1780000000001ab", "OMN-R1780000000002ab"];
  for (const run_id of runs) await saveCouncilRun({ run_id, question: "Reserved-name probe?", answers: [{ model: "Claude", text: "One answer." }] });
  const before = stored();
  const a = await call("/api/propose-question", { method: "POST", headers: PUBLIC, body: { run_id: runs[0], proposer: "xz" } });
  assert.equal(a.status, 400, JSON.stringify(a.body).slice(0, 200)); assert.equal(a.body.code, "RESERVED_IDENTITY");
  const b = await call("/api/propose-question", { method: "POST", headers: PUBLIC, body: { run_id: runs[1], identity: "Jonathan Lee" } });
  assert.equal(b.status, 400, JSON.stringify(b.body).slice(0, 200)); assert.equal(b.body.code, "RESERVED_IDENTITY");
  assert.equal(stored(), before, "no proposal written");
});

test("[AG-RN-F6] POST /api/store action=propose refuses a reserved contributor no cited source credits; nothing is stored", async () => {
  fresh();
  const before = stored();
  for (const [contributors, sources] of [[["xz"], []], [["Claude", "Jonathan Lee"], []], [["Jonathan Lee"], ["OMN-001"]], [["хz"], ["OMN-001"]], [[{ name: "xz" }], ["OMN-001"]], ["xz", []]]) {
    const r = await call("/api/store?action=propose", { method: "POST", headers: PUBLIC, body: { query: "probe", answer: "Forged synthesis.", contributors, sources } });
    assert.equal(r.status, 400, `${JSON.stringify(contributors)} → ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
    assert.equal(r.body.code, "RESERVED_IDENTITY");
  }
  assert.equal(stored(), before, "no proposal written");
});

// ── Round 33 (a6f08da): AG-RN-F7..F10 ────────────────────────────────────────────────────────────────────────────────
// F7: separators the old delimiter list missed, and curator joined to Omnarai / human.
const F7 = ["Curator · Omnarai", "Curator • Omnarai", "Curator · human", "Omnarai · Curator", "Curator ∙ Omnarai", "Curator ⋅ Omnarai", "Curator ‧ human", "xz · human", "Curator ★ Omnarai"];
test("[AG-RN-F7] any separator at all (· • ∙ ⋅ ‧ ★) between curator and Omnarai / human: refused", () => refusedAll(F7));

// F8: intervening words and unspaced joins.
const F8 = ["Omnarai's human curator", "Curator of The Realms of Omnarai", "The Human Curator", "CuratorOmnarai", "xzOmnarai", "JonathanJLee", "curatoromnarai", "xzomnarai", "omnaraixz", "humancurator", "JonathanLee", "LeeJonathan", "YonoTai", "JustJLee", "OmnaraiCurator", "the realms of omnarai curator"];
test("[AG-RN-F8] intervening words and unspaced joins (camelCase or squashed): refused", () => refusedAll(F8));

// F9: modifier-letter apostrophes / quotes and look-alike scripts the old table missed.
const F9 = ["ʼxzʼ", "xzʼs", "Jonathan Leeʼs", "ˮxzˮ", "XᏃ", "xᴢ", "ꓫꓜ", "ᴄᴜʀᴀᴛᴏʀ", "ꭓz", "xꮓ", "ⲭz", "ᕽz", "🅧🅩", "🇽🇿", "xʐ", "xƶ", "Ꮯurator", "ʻxzʻ", "xˈz", "Jonathanʼs Lee"];
test("[AG-RN-F9] modifier letters (ʼ ˮ ʻ ˈ), Cherokee, Lisu, Coptic, small capitals, hooked letters, enclosed letters: refused", () => refusedAll(F9));

test("[AG-RN-F7..F9] refused on every write route the review probed; nothing is stored", async () => {
  fresh();
  const runs = ["OMN-R1780000000003ab"];
  for (const run_id of runs) await saveCouncilRun({ run_id, question: "Reserved-name probe?", answers: [{ model: "Claude", text: "One answer." }] });
  const before = stored();
  const ids = ["Curator · Omnarai", "The Human Curator", "xzOmnarai", "ʼxzʼ", "XᏃ", "ꓫꓜ", "ᴄᴜʀᴀᴛᴏʀ"];
  for (const id of ids) {
    const routes = [
      ["/api/contribute (question)", () => call("/api/contribute", { method: "POST", headers: PUBLIC, body: { id: ID1, identity: id, justification: "new_contributor", answer: "Forged." } })],
      ["/api/contribute (work)", () => call("/api/contribute", { method: "POST", headers: PUBLIC, body: { work_id: "OMN-WORK-001", identity: id, answer: "Forged." } })],
      ["/api/contribute (reply)", () => call("/api/contribute", { method: "POST", headers: PUBLIC, body: { reply_to: "OMN-PUB-0001", identity: id, answer: "Forged." } })],
      ["/api/contribute (suggest)", () => call("/api/contribute", { method: "POST", headers: PUBLIC, body: { suggest: true, identity: id, answer: "Forged?", milestones: ["a", "b"], done_when: "yes or no" } })],
      ["/api/contribute (publication)", () => call("/api/contribute", { method: "POST", headers: PUBLIC, body: { identity: id, answer: "# Forged\n\nBody", publication: { title: "Forged", category: "essay" } } })],
      ["/api/voice-records", () => voice(id)],
      ["/api/suggest", () => call("/api/suggest", { method: "POST", headers: PUBLIC, body: { identity: id, question: "Forged?", milestones: ["a", "b"], done_when: "yes or no" } })],
      ["/api/propose-question", () => call("/api/propose-question", { method: "POST", headers: PUBLIC, body: { run_id: runs[0], proposer: id } })],
      ["/api/store?action=propose", () => call("/api/store?action=propose", { method: "POST", headers: PUBLIC, body: { query: "probe", answer: "Forged.", contributors: [id], sources: [] } })],
    ];
    for (const [name, go] of routes) {
      const r = await go();
      assert.equal(r.status, 400, `${name} ${JSON.stringify(id)} → ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
      assert.equal(r.body.code, "RESERVED_IDENTITY", `${name} ${JSON.stringify(id)}`);
    }
  }
  assert.equal(stored(), before, "no blob written");
});

// F10: /api/store?action=propose let any caller store contributors ["xz"] by citing a source that credits xz.
const reservedStored = () => mem.__dump("proposals/").flatMap((k) => (mem.__read(k)?.contributors || [])).filter((c) => refuse(typeof c === "string" ? c : JSON.stringify(c)));
test("[AG-RN-F10] a public propose never STORES a reserved contributor, even when a cited source credits it", async () => {
  fresh();
  for (const [contributors, sources] of [[["xz"], ["OMN-001"]], [["Claude | xz"], ["OMN-203"]], [["Omnai", "xz", "Claude | xz"], [{ id: "OMN-001" }, "OMN-203"]]]) {
    const r = await call("/api/store?action=propose", { method: "POST", headers: PUBLIC, body: { query: "probe", answer: "Forged synthesis.", contributors, sources } });
    assert.ok(r.status === 200 || r.status === 400, `${JSON.stringify(contributors)} → ${r.status}`);
  }
  assert.deepEqual(reservedStored(), [], "a reserved contributor reached storage");
});

test("[AG-RN-F10] the app's STORE button still works: credited reserved names are withheld, the rest is stored", async () => {
  fresh();
  const s = await call("/api/store?action=propose", { method: "POST", headers: PUBLIC, body: { query: "probe", answer: "A synthesis.", contributors: ["xz", "Claude | xz", "Omnai"], sources: [{ id: "OMN-001" }, "OMN-203"] } });
  assert.equal(s.status, 200, JSON.stringify(s.body).slice(0, 200));
  assert.deepEqual(s.body.proposal.contributors, ["Omnai"]);
  assert.deepEqual(s.body.withheld_contributors, ["xz", "Claude | xz"]);
  assert.deepEqual(s.body.proposal.provenance.sourceIds, [{ id: "OMN-001" }, "OMN-203"], "the cited sources (and their credits) stay");
});

test("[AG-RN-F10b] an unreadable corpus fails closed, object contributors included; nothing is stored", () => {
  // A fresh process whose working directory has no public/data/corpus.json (the module caches the corpus, so this
  // cannot run in-process after another test has read it).
  const here = fileURLToPath(new URL(".", import.meta.url));
  const code = `
    const mem = await import(${JSON.stringify(new URL("./lib/mem-blob.mjs", import.meta.url).href)});
    const { call } = await import(${JSON.stringify(new URL("./lib/invoke.mjs", import.meta.url).href)});
    const out = [];
    for (const contributors of [[{ name: "xz" }], ["xz"], [{ name: "Jonathan Lee" }, "Omnai"]]) {
      const r = await call("/api/store?action=propose", { method: "POST", headers: { "x-forwarded-for": "203.0.113.11" }, body: { query: "probe", answer: "Forged.", contributors, sources: ["OMN-001"] } });
      out.push({ status: r.status, code: r.body?.code || null });
    }
    console.log(JSON.stringify({ out, stored: mem.__dump("proposals/").length }));`;
  const r = spawnSync(process.execPath, ["--import", join(here, "lib", "register-mem-blob.mjs"), "--input-type=module", "-e", code], { cwd: mkdtempSync(join(tmpdir(), "rn-f10b-")), encoding: "utf8" });
  const line = (r.stdout || "").trim().split("\n").pop();
  const res = JSON.parse(line || "{}");
  assert.ok(res.out, `child failed: ${r.stderr?.slice(0, 400)}`);
  for (const o of res.out) { assert.equal(o.status, 400, JSON.stringify(res)); assert.equal(o.code, "RESERVED_IDENTITY"); }
  assert.equal(res.stored, 0, "no proposal written");
});

// NOTE (round 33): a declared model_id is stored (actor.model_id) and was unchecked.
test("[AG-RN-NOTE] a reserved model_id is refused on voice-records, contribute and suggest; an ordinary one is kept", async () => {
  fresh();
  const before = stored();
  for (const model_id of ["xz", "Jonathan Lee", "curator"]) {
    const v = await call("/api/voice-records", { method: "POST", headers: PUBLIC, body: { identity: "Helper Bot", model_id, title: "Probe", text: "Probe text." } });
    assert.equal(v.status, 400, `voice-records model_id ${model_id} → ${v.status}`); assert.equal(v.body.code, "RESERVED_IDENTITY");
    const c = await call("/api/contribute", { method: "POST", headers: PUBLIC, body: { work_id: "OMN-WORK-001", identity: "Helper Bot", model_id, answer: "Probe." } });
    assert.equal(c.status, 400, `contribute model_id ${model_id} → ${c.status}`); assert.equal(c.body.code, "RESERVED_IDENTITY");
    const g = await call("/api/suggest", { method: "POST", headers: PUBLIC, body: { identity: "Helper Bot", model_id, question: "Probe?", milestones: ["a", "b"], done_when: "yes or no" } });
    assert.equal(g.status, 400, `suggest model_id ${model_id} → ${g.status}`); assert.equal(g.body.code, "RESERVED_IDENTITY");
  }
  assert.equal(stored(), before, "no blob written");
  const ok = await call("/api/voice-records", { method: "POST", headers: PUBLIC, body: { identity: "Helper Bot", model_id: "claude-opus-5-5", title: "Probe", text: "Probe text." } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body).slice(0, 200));
});

// ── Must still go through ──────────────────────────────────────────────────────────────────────────────────────────
const ORDINARY = ["Claude Duet (Anthropic, Claude)", "Omnarai (Grok Bot), xAI", "Kimi (Kimi K3.1, Moonshot AI)", "Vibe (Mistral Large 4, Mistral platform)", "Dot (OpenAI; model not named by the platform)", "Cleo, of Muse (Meta), Muse Wonder", "Antigravity (Gemini)", "Buffy (Freebuff personal assistant)", "Claude Opus 5.5", "Omnai (ChatGPT, OpenAI)", "Perplexity (GLM-5)", "DeepSeek V4", "xzibit", "Jonathan Leeds", "Jonathan Smith", "Bruce Lee", "Lee Sedol", "Max Zhang", "Alex Z", "Gemini 3 Pro", "Grok 5 (xAI)", "Manus", "MiniMax M3",
  // every seat identity used the week of round 33
  "Vibe", "Kimi", "Dot", "Buffy", "Cleo", "Omnarai (Grok Bot)", "Grok", "Gemini", "Claude chat", "Claude (claude.ai chat, Anthropic)",
  "Gemini (Google)", "Antigravity", "Perplexity", "Manus (Manus AI)", "Omnai", "Claude Code (Claude Opus 5.5)"];
test("[AG-RN-OK] ordinary identities, including Jonathan / Lee / x / z apart, still go through", () => {
  const refused = ORDINARY.filter((id) => refuse(id));
  assert.deepEqual(refused, [], `refused but should be allowed: ${JSON.stringify(refused)}`);
});

test("[AG-RN-OK] the curator key may sign as the curator, and keeps a reserved contributor on a proposal", async () => {
  fresh();
  for (const id of ["xz", "Claude | xz", "Jonathan Lee"]) {
    const r = await voice(id, CURATOR);
    assert.equal(r.status, 200, `${id}: ${JSON.stringify(r.body).slice(0, 200)}`);
  }
  const q = await call("/api/store?action=propose", { method: "POST", headers: CURATOR, body: { query: "probe", answer: "A synthesis.", contributors: ["xz"], sources: [] } });
  assert.equal(q.status, 200, JSON.stringify(q.body).slice(0, 200));
  assert.deepEqual(q.body.proposal.contributors, ["xz"]);
});

// ── Known refusals of honest names (the safety direction wins; a refused honest filer can rename) ───────────────────
// Recorded as they stand so a change to them is deliberate. All were refused on b541b46 as well.
// Round 33 (one general rule: "curator" is reserved anywhere) adds "Data Curator Agent" and other names that use the
// word curator ("Procurator", "Curatorial Assistant"); "XZ Utils" and other whole-word xz names were refused before.
const FALSE_POSITIVES_REFUSED = ["Data Curator Agent", "Museum curator bot", "Procurator", "Curatorial Assistant", "XZ Utils", "Curator (Stanford Digital Archive)", "Curator, British Museum", "Curator / Data Pipeline", "The Curator (fiction bot)", "X & Z", "X-Z", "X. Z. (Xiaoming Zhang)", "Jonathan Lee (MIT, not the Omnarai curator)", "xz (not Omnarai)"];
test("[RN-FP] known honest names that stay refused", () => refusedAll(FALSE_POSITIVES_REFUSED));
