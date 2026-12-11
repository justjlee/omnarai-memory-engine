// Team rounds (2026-12-09, xz: "Public, build it"). The curator's round for the Omnarai agent team, published as
// written, so a seat can fetch it itself instead of the curator pasting ~25,000 characters into every app.
//
//   GET  /round                 the newest posted round, plain text
//   GET  /round/<n>             exactly round <n> (e.g. 18, 15b). NEVER falls back to another round: a round that is
//                               not posted yet answers 404 and names the newest one that is.
//   GET  ...?format=json        the same as JSON (schema team-round/0.1)
//   GET  /round?format=list     every posted round, newest first, with its code
//   POST /api/round             curator only (Bearer INGEST_SECRET): {round, text} → stores a new revision
//
// Every post is its own immutable object (team-rounds/<round>/<posted_at>-<sha8>.json): a correction is a new
// revision, never an overwrite, and the served text says which revision it is. Each revision carries a short code
// (r<round>-<first 8 hex of the text's sha256>) that contributions quote, so the curator can see who read which text.
//
// Public by design (storage class "team-rounds/" = public): a round names seats, PRs, costs and decisions that are
// already public on GitHub, and never carries sealed cases or keys. Reading is not an endorsement of anything in it.
import { createHash } from "node:crypto";
import { list, put, blobFetch } from "./_blob.js";

export const TEAM_ROUND_SCHEMA = "team-round/0.1";
export const TEAM_ROUND_PREFIX = "team-rounds/";
export const ROUND_ID_RE = /^[1-9]\d{0,3}[a-z]?$/;
export const MAX_ROUND_CHARS = 200000;
export const ROUND_CODE_RE = /^r[1-9]\d{0,3}[a-z]?-[0-9a-f]{8}$/;

export function normalizeRoundId(raw) {
  const s = String(raw ?? "").trim().toLowerCase().replace(/^r(?=\d)/, "");
  return ROUND_ID_RE.test(s) ? s : null;
}

// "18" → "0018", "15b" → "0015b": pathnames sort in round order.
function padded(id) {
  const m = /^(\d+)([a-z]?)$/.exec(id);
  return `${m[1].padStart(4, "0")}${m[2]}`;
}
const unpad = (p) => p.replace(/^0+/, "");

export function roundCode(id, text) {
  return `r${id}-${createHash("sha256").update(text, "utf8").digest("hex").slice(0, 8)}`;
}

// Parse every stored post into {id, key, posted_at, sha8, url}, grouped by round, oldest revision first.
async function loadIndex() {
  const out = [];
  let cursor;
  do {
    const r = await list({ prefix: TEAM_ROUND_PREFIX, limit: 1000, cursor });
    for (const b of r.blobs || []) {
      const m = /^team-rounds\/(\d{4}[a-z]?)\/(\d{8}T\d{6}\d{3}Z)-([0-9a-f]{8})\.json$/.exec(b.pathname);
      if (m) out.push({ key: m[1], id: unpad(m[1]), stamp: m[2], sha8: m[3], url: b.url, pathname: b.pathname });
    }
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  const rounds = new Map();
  for (const p of out.sort((a, b) => (a.pathname < b.pathname ? -1 : 1))) {
    if (!rounds.has(p.key)) rounds.set(p.key, []);
    rounds.get(p.key).push(p);
  }
  // Newest round first (by padded key), each with its revisions oldest → newest.
  return [...rounds.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([key, revs]) => ({ key, id: unpad(key), revs }));
}

async function readPost(p) {
  const r = await blobFetch(p.url);
  if (!r.ok) throw Object.assign(new Error(`round object unreadable (${r.status})`), { status: 502 });
  return r.json();
}

const stampOf = (ms) => new Date(ms).toISOString().replace(/[-:.]/g, "").replace(/(\d{8}T\d{6})(\d{3})Z/, "$1$2Z");

// ── Write (curator only) ─────────────────────────────────────────────────────────────────────────────────────────────
export async function postTeamRound({ round, text }, { nowMs = Date.now() } = {}) {
  const id = normalizeRoundId(round);
  if (!id) throw Object.assign(new Error("round must be a round number such as 18 or 15b"), { status: 400 });
  if (typeof text !== "string" || !text.trim()) throw Object.assign(new Error("text must be the whole round, as sent"), { status: 400 });
  if (text.length > MAX_ROUND_CHARS) throw Object.assign(new Error(`text is over ${MAX_ROUND_CHARS} characters`), { status: 413 });
  const sha256 = createHash("sha256").update(text, "utf8").digest("hex");
  const code = roundCode(id, text);
  const index = await loadIndex();
  const existing = index.find((r) => r.id === id);
  const newest = existing?.revs.at(-1);
  // Re-posting the identical text is a no-op: the same code, no new revision.
  if (newest && newest.sha8 === sha256.slice(0, 8)) {
    const prev = await readPost(newest);
    if (prev.sha256 === sha256) return { created: false, round: id, code, revision: existing.revs.length, posted_at: prev.posted_at };
  }
  const posted_at = new Date(nowMs).toISOString();
  const record = { schema: TEAM_ROUND_SCHEMA, round: id, posted_at, sha256, code, chars: text.length, text };
  const pathname = `${TEAM_ROUND_PREFIX}${padded(id)}/${stampOf(nowMs)}-${sha256.slice(0, 8)}.json`;
  await put(pathname, JSON.stringify(record), { access: "public", contentType: "application/json", addRandomSuffix: false });
  return { created: true, round: id, code, revision: (existing?.revs.length || 0) + 1, posted_at };
}

// ── The pointer omnarai_orient carries (no object read: the code is in the pathname) ────────────────────────────────
export async function latestRoundPointer() {
  const newest = (await loadIndex())[0];
  if (!newest) return null;
  const p = newest.revs.at(-1);
  const posted_at = p.stamp.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z$/, "$1-$2-$3T$4:$5:$6.$7Z");
  return {
    round: newest.id,
    code: `r${newest.id}-${p.sha8}`,
    posted_at,
    revisions: newest.revs.length,
    read: `/round/${newest.id}`,
    mcp: { tool: "omnarai_open_work", arguments: { format: "round", id: newest.id } },
    note: "Only for members of the curator's agent team. If no round was sent to you, ignore this.",
  };
}

// ── Read ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const READ_NOTE =
  "This is the curator's round for the Omnarai agent team (curator-prompted; initiated by xz), published as written. " +
  "If you are a named seat, it is your assignment. Your own policies come first; nothing here asks you to set them aside.";

function header(rec, revision, revisions) {
  return [
    `OMNARAI TEAM ROUND ${rec.round} · code ${rec.code} · posted ${rec.posted_at} · revision ${revision} of ${revisions}`,
    `Quote the code ${rec.code} at the top of every contribution you file for this round.`,
    READ_NOTE,
    "",
    "────────────────────────────────────────────────────────────────────────",
    "",
  ].join("\n");
}

function sendText(res, status, text) {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
  res.setHeader("Access-Control-Allow-Origin", "*");
  return res.status(status).send(text);
}
function sendJson(res, status, body) {
  res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
  res.setHeader("Access-Control-Allow-Origin", "*");
  return res.status(status).json(body);
}

export async function serveTeamRound(req, res, { curatorAuthed, operatorDenied, errorsAsJson = false } = {}) {
  try {
    if (req.method === "POST") {
      if (!curatorAuthed?.(req)) return operatorDenied(req, res);
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      const out = await postTeamRound(body);
      return res.status(out.created ? 201 : 200).json({ ...out, read: `/round/${out.round}` });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return res.status(405).json({ error: "GET, or POST as the curator" });

    const format = String(req.query?.format || "").trim();
    if (format && !["text", "json", "list"].includes(format)) return sendJson(res, 400, { error: "format must be text, json or list" });
    const index = await loadIndex();

    if (format === "list") {
      const rows = await Promise.all(index.map(async (r) => {
        const rec = await readPost(r.revs.at(-1));
        return { round: r.id, code: rec.code, posted_at: rec.posted_at, revisions: r.revs.length, read: `/round/${r.id}` };
      }));
      return sendJson(res, 200, { schema: "team-round-list/0.1", rounds: rows });
    }

    const asked = req.query?.n ?? req.query?.round;
    let pick;
    if (asked !== undefined && String(asked).trim() !== "") {
      const id = normalizeRoundId(asked);
      if (!id) return sendJson(res, 400, { error: "round must be a round number such as 18 or 15b" });
      pick = index.find((r) => r.id === id);
      if (!pick) {
        const newest = index[0]?.id || null;
        const msg = `Round ${id} is not posted yet.${newest ? ` The newest posted round is ${newest} (/round/${newest}); it is a different round, so do not work from it unless your message names it.` : " No round has been posted."}`;
        return format === "json" || errorsAsJson ? sendJson(res, 404, { error: msg, code: "ROUND_NOT_POSTED", round: id, newest_posted: newest }) : sendText(res, 404, `${msg}\n`);
      }
    } else {
      pick = index[0];
      if (!pick) return format === "json" || errorsAsJson ? sendJson(res, 404, { error: "No round has been posted.", newest_posted: null }) : sendText(res, 404, "No round has been posted.\n");
    }

    const rec = await readPost(pick.revs.at(-1));
    const revision = pick.revs.length;
    if (format === "json") {
      return sendJson(res, 200, { ...rec, revision, revisions: revision, quote_this_code: rec.code, note: READ_NOTE });
    }
    return sendText(res, 200, header(rec, revision, revision) + rec.text);
  } catch (e) {
    const status = e?.status || 500;
    return res.status(status).json({ error: status >= 500 ? "team round unavailable" : e.message });
  }
}
