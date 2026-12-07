// Guards for the Freshness 001 add-on (Claude review 5a3c77dd, conditions 2-5). $0, read-only on the main study's files.
// The add-on may start only when ALL of these hold:
//   1. it is the study day or later (UTC);
//   2. the operator gave the add-on's OWN go-ahead: --addon-go-ahead <YYYY-MM-DD>, and that date is today (UTC);
//   3. Freshness 001's judging is complete: every ok consumer instance of every registered comparison has exactly one judge row,
//      and no Freshness 001 process holds the study lock;
//   4. the add-on's run directory is its own (not inside analysis/freshness-001), and its ledger amount is one that
//      Freshness 001's --reconcile cannot match (never $30.000000 to $30.000999);
//   5. every file in Freshness 001's D4 hash list still matches (the add-on adds files, it edits none).
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";

export const ADDON_LEDGER_BASE_USD = 20;          // the add-on's own ceiling
export const STUDY_LEDGER_BASE_USD = 30;          // Freshness 001's reservation is $30 plus 1-999 micro-dollars
export const PENDING_RESERVATION_FILE = "PENDING-RESERVATION.json";

const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const readJsonl = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

/** 5. Compare every file listed in docs/freshness-001/D4-HASHES.txt with its recorded sha256. Read-only. */
export function checkD4Hashes(harnessRoot) {
  const manifest = path.join(harnessRoot, "docs/freshness-001/D4-HASHES.txt");
  if (!fs.existsSync(manifest)) return { ok: false, checked: 0, problems: [`${manifest} is missing`] };
  const problems = []; let checked = 0;
  for (const line of fs.readFileSync(manifest, "utf8").split("\n")) {
    const m = line.match(/^([0-9a-f]{64})\s+(\S+)\s*$/); if (!m) continue;
    checked++; const f = path.join(harnessRoot, m[2]);
    if (!fs.existsSync(f)) problems.push(`${m[2]}: missing`); else if (sha(fs.readFileSync(f)) !== m[1]) problems.push(`${m[2]}: sha256 differs from D4-HASHES.txt`);
  }
  return { ok: problems.length === 0 && checked > 0, checked, manifest_sha256: sha(fs.readFileSync(manifest)), problems };
}

/** 3. Is Freshness 001's judging complete? Reads its run directory; writes nothing. */
export function mainJudgingStatus({ harnessRoot, mainRunDir, comparisons }) {
  const problems = [];
  const lock = path.join(harnessRoot, "analysis/freshness-001/STUDY.lock");
  if (fs.existsSync(lock)) problems.push("Freshness 001's study lock exists: a Freshness 001 process may still be running");
  if (!fs.existsSync(mainRunDir)) return { complete: false, problems: [...problems, `Freshness 001 run directory ${mainRunDir} does not exist`] };
  const per = {};
  for (const c of comparisons) {
    const cons = readJsonl(path.join(mainRunDir, `consumers-${c.substudy}.jsonl`));
    const judges = readJsonl(path.join(mainRunDir, `judges-${c.id.replace(":", "-")}.jsonl`));
    if (!cons.length) { problems.push(`consumers-${c.substudy}.jsonl is missing or empty`); per[c.id] = { expected: 0, judged: 0 }; continue; }
    const want = cons.filter((r) => r.status === "ok").map((r) => `${r.qid}|${r.model_id}`);
    const count = new Map(); for (const j of judges) { const k = `${j.qid}|${j.model_id}`; count.set(k, (count.get(k) || 0) + 1); }
    const missing = want.filter((k) => !count.has(k)), dup = want.filter((k) => (count.get(k) || 0) > 1);
    per[c.id] = { expected: want.length, judged: want.length - missing.length, missing: missing.length, duplicate: dup.length };
    if (missing.length) problems.push(`${c.id}: ${missing.length} of ${want.length} judged instances missing`);
    if (dup.length) problems.push(`${c.id}: ${dup.length} judged instances appear more than once`);
  }
  return { complete: problems.length === 0, problems, comparisons: per };
}

/** 4a. The add-on's run directory must be its own. */
export function checkRunDirSeparate({ harnessRoot, addonRunDir, mainRunDir }) {
  const a = path.resolve(addonRunDir), study = path.resolve(harnessRoot, "analysis/freshness-001"), m = path.resolve(mainRunDir);
  const inside = (child, parent) => child === parent || child.startsWith(parent + path.sep);
  if (inside(a, study) || inside(a, m)) return { ok: false, problem: `add-on run directory ${a} is inside Freshness 001's own directories; use a separate one` };
  return { ok: true };
}

/** 4b. Ledger amount: $20 plus a nonce of 1-999 micro-dollars, recorded in the add-on's own log so a resumed run reuses it.
 *  Freshness 001 reserves $30 plus 1-999 micro-dollars, so the two ranges cannot overlap and --reconcile cannot match the add-on's entry. */
export function addonLedgerAmount(logFile) {
  if (fs.existsSync(logFile)) { const rows = fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)); const prev = rows.find((r) => r.ledger_usd); if (prev) return prev.ledger_usd; }
  const nonce = 1 + (crypto.randomBytes(2).readUInt16BE(0) % 999);
  return Number((ADDON_LEDGER_BASE_USD + nonce / 1e6).toFixed(6));
}
export function ledgerAmountIsDistinct(usd) {
  const micros = Math.round(Number(usd) * 1e6);
  const lo = STUDY_LEDGER_BASE_USD * 1e6, hi = lo + 999;
  return !(micros >= lo && micros <= hi) && Math.round(ADDON_LEDGER_BASE_USD * 1e6) <= micros && micros <= ADDON_LEDGER_BASE_USD * 1e6 + 999;
}

/** 4c. Pending reservation guard: refuse if an earlier add-on reservation has an unknown outcome. */
export function checkAddonPending(addonRunDir) {
  const pending = path.join(path.resolve(addonRunDir), PENDING_RESERVATION_FILE);
  if (!fs.existsSync(pending)) return { ok: true };
  let p = null;
  try { p = JSON.parse(fs.readFileSync(pending, "utf8")); } catch {}
  const detail = p?.at ? ` (started ${p.at}, $${p.ledger_usd ?? p.reserved_usd ?? "?"})` : "";
  return { ok: false, problem: `${pending} exists${detail}: an earlier add-on ledger reservation has an unknown outcome; inspect the shared ledger and resolve it before starting another paid run` };
}

/** 1 + 2. Study day and the add-on's own go-ahead. */
export function checkGoAhead({ todayUtc, studyDay, goAhead }) {
  const problems = [];
  if (todayUtc < studyDay) problems.push(`today (${todayUtc} UTC) is before the study day ${studyDay}`);
  if (!goAhead) problems.push("the add-on's own go-ahead is missing: pass --addon-go-ahead <YYYY-MM-DD> (the operator's yes for the add-on, separate from Freshness 001's)");
  else if (goAhead !== todayUtc) problems.push(`--addon-go-ahead ${goAhead} is not today (${todayUtc} UTC): the go-ahead must be given on the day`);
  return { ok: problems.length === 0, problems };
}

/** All guards together. */
export function checkAllGuards(o) {
  const day = checkGoAhead(o); const judging = mainJudgingStatus(o); const dir = checkRunDirSeparate(o); const pending = checkAddonPending(o.addonRunDir); const hashes = checkD4Hashes(o.harnessRoot);
  const problems = [...day.problems, ...judging.problems, ...(dir.ok ? [] : [dir.problem]), ...(pending.ok ? [] : [pending.problem]), ...hashes.problems];
  return { ok: problems.length === 0, problems, judging, pending_reservation: !pending.ok, d4_hashes: { ok: hashes.ok, checked: hashes.checked } };
}

// ── served alias + stop reason capture (condition 5) ──
// The harness's callModel returns the echoed alias (`resolved`) and a truncated flag, but not the provider's stop reason. A transport wrapper
// records, for every POST response, the stop reason and echoed alias, keyed by a fingerprint of the reply TEXT. Afterwards each stored attempt is
// matched to its record by the sha256 of the text it produced. Nothing in the harness is modified.
export function stopReasonOf(json) {
  if (!json || typeof json !== "object") return null;
  if (json.stop_reason !== undefined) return json.stop_reason;                                   // anthropic
  if (json.candidates) return json.candidates[0]?.finishReason ?? null;                          // gemini
  return json.choices?.[0]?.finish_reason ?? null;                                               // openai-compatible
}
function replyTextOf(json) {
  if (!json || typeof json !== "object") return "";
  if (Array.isArray(json.content)) return json.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  if (json.candidates) return (json.candidates[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
  return json.choices?.[0]?.message?.content || "";
}
const aliasOf = (json) => (json && (json.model || json.modelVersion)) || null;
export function makeCallLog(inner) {
  const records = [];   // { text_sha256, stop_reason, echoed_alias, http_status }
  const transport = async (a) => {
    const res = await inner(a);
    if (a.method !== "GET" && res?.json) records.push({ text_sha256: sha(replyTextOf(res.json).trim()), stop_reason: stopReasonOf(res.json), echoed_alias: aliasOf(res.json), http_status: res.status ?? null });
    return res;
  };
  // Attach {stop_reason, echoed_alias} to every stored attempt of the consumer rows (calls.*) and judge rows (judges[].attempts), by text fingerprint.
  // Attempts whose text is not stored (failed calls) are counted as unmatched.
  const attach = (runDir) => {
    const pool = new Map(); for (const r of records) { const k = r.text_sha256; (pool.get(k) || pool.set(k, []).get(k)).push(r); }
    const stats = { attempts: 0, matched: 0, unmatched: 0, stop_reasons: {} };
    const take = (text) => { const q = pool.get(sha(String(text || "").trim())); return q && q.length ? q.shift() : null; };
    const files = fs.readdirSync(runDir).filter((f) => /^(consumers|judges)-rep\d+\.jsonl$/.test(f));
    for (const f of files) {
      const rows = readJsonl(path.join(runDir, f));
      for (const row of rows) {
        const arms = { baseline: row.original, ...(row.arms || {}) };
        for (const [arm, attempts] of Object.entries(row.calls || {})) for (const at of attempts || []) {
          stats.attempts++; const rec = take(arms[arm]);
          if (rec) { at.stop_reason = rec.stop_reason; at.echoed_alias = rec.echoed_alias ?? at.resolved ?? null; stats.matched++; } else stats.unmatched++;
          if (at.stop_reason) stats.stop_reasons[at.stop_reason] = (stats.stop_reasons[at.stop_reason] || 0) + 1;
        }
        for (const j of row.judges || []) for (const at of j.attempts || []) {
          stats.attempts++; const rec = take(j.raw);
          if (rec) { at.stop_reason = rec.stop_reason; at.echoed_alias = rec.echoed_alias ?? at.resolved ?? null; stats.matched++; } else stats.unmatched++;
          if (at.stop_reason) stats.stop_reasons[at.stop_reason] = (stats.stop_reasons[at.stop_reason] || 0) + 1;
        }
      }
      fs.writeFileSync(path.join(runDir, f), rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : ""));
    }
    return stats;
  };
  return { transport, attach, records };
}
