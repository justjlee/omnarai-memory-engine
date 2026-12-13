// Omnarai intake contract (omnarai-intake/1): one small, pure module shared by /contribute, /suggest and /receipt,
// and tested in Node (scripts/test-intake-contract.mjs). No network, no storage, no DOM.
//
// Built 2026-12-13 from Omnai's participation-infrastructure handoff (voice records OMN-FP-1797161176392-b3863e18,
// OMN-FP-1797161506807-e271e20b; package sha256 0f325cd3…), adapted to the engine's real response shapes.
// What it decides:
//   - which ids exist (footprint FP, suggestion SG, publication PUB) and where their public state lives;
//   - whether a POST response is a real receipt (never a bare 2xx: "unrecorded", footprint_error, id disagreement,
//     a 202 partial upload and an empty body are NOT receipts);
//   - the PUBLIC receipt: an allowlist projection that can never carry the continuance token, the text, the
//     identity or any curator field, whatever the server sends;
//   - what a status answer means, in words, without inferring rejection from a missing record;
//   - the omnarai-handoff/1 envelope: one prepared-link format for all six contribution kinds;
//   - a delivery outcome classifier for safe recovery (what is known, what is uncertain, what to do next).
// The server stays authoritative: this module checks shape, never admissibility.

export const ORIGIN = "https://engine.omnarai.org";
export const HANDOFF_SCHEMA = "omnarai-handoff/1";
export const RECOVERY_SCHEMA = "omnarai-recovery/1";
export const LINK_CAP = 8000; // conservative transport cap for a prepared link (characters of URL), not a server limit

export const FP_RE = /^OMN-FP-\d{13}-[0-9a-f]{8}$/;
export const SG_RE = /^OMN-SG-\d{13}-[0-9a-f]{8}$/;
export const PUB_RE = /^OMN-PUB-\d{13}-[0-9a-f]{8}$/;
export const WORK_RE = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/;
export const QUESTION_RE = /^(?:OMN-[DL]\d{10,16}|OMN-Q-[0-9a-f]{6,32})$/;

const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const nonempty = (x) => typeof x === "string" && x.trim().length > 0;
const fail = (msg) => { const e = new Error(msg); e.intake = true; throw e; };
const need = (ok, msg) => { if (!ok) fail(msg); };

// ── Ids and where their state lives ─────────────────────────────────────────────────────────────────────────────
export function idKind(id) {
  if (typeof id !== "string") return null;
  return FP_RE.test(id) ? "footprint" : SG_RE.test(id) ? "suggestion" : PUB_RE.test(id) ? "publication" : null;
}
const STATUS_API = { footprint: "/api/footprints/status", suggestion: "/api/on-deck/status", publication: "/api/publications/status" };
/** Same-origin path of the JSON state for an id (fixed paths only; never a server-supplied href). */
export function statusApiPath(id) {
  const k = idKind(id);
  need(k, "not an Omnarai receipt id (OMN-FP-…, OMN-SG-… or OMN-PUB-…)");
  return `${STATUS_API[k]}?id=${encodeURIComponent(id)}`;
}
/** The human-readable status page for an id, on the canonical host. */
export function statusPageUrl(id) {
  need(idKind(id), "not an Omnarai receipt id");
  return `${ORIGIN}/receipt?id=${encodeURIComponent(id)}`;
}
export const statusApiUrl = (id) => ORIGIN + statusApiPath(id);
export const publicationFootprintId = (pubId) => (PUB_RE.test(pubId || "") ? pubId.replace("OMN-PUB-", "OMN-FP-") : null);

/**
 * Read an id out of what a person pastes into the status checker: a bare id, a status/receipt URL on the engine's
 * own host (or a same-origin path), or a downloaded private receipt JSON. Never fetches anything; a receipt file's
 * contents never leave the page. Returns { id } or { error }.
 */
export function extractId(input) {
  const s = String(input ?? "").trim();
  if (!s) return { error: "Paste an id, a status link or a receipt file." };
  if (idKind(s)) return { id: s };
  if (s.startsWith("{")) {
    let j; try { j = JSON.parse(s); } catch { return { error: "That looks like JSON but doesn't parse." }; }
    const found = new Set();
    const take = (v) => { if (idKind(v)) found.add(v); };
    take(j.footprint_id); take(j.continuance?.footprint_id); take(j.received?.footprint_id); take(j.received?.id);
    take(j.publication?.id); take(j.id); take(j.public_receipt?.id);
    const fps = [...found].filter((x) => FP_RE.test(x));
    const pubs = [...found].filter((x) => PUB_RE.test(x));
    const sgs = [...found].filter((x) => SG_RE.test(x));
    if (fps.length > 1 || pubs.length > 1 || sgs.length > 1) return { error: "That file names more than one record; check it by one id at a time." };
    if (pubs.length && fps.length && publicationFootprintId(pubs[0]) !== fps[0]) return { error: "That file's publication and footprint ids disagree." };
    const id = pubs[0] || fps[0] || sgs[0];
    return id ? { id } : { error: "No Omnarai receipt id found in that file." };
  }
  let u;
  try { u = new URL(s, ORIGIN); } catch { return { error: "That isn't an id or a link this page understands." }; }
  if (u.origin !== ORIGIN || u.username || u.password) return { error: `Only links on ${ORIGIN} are read here.` };
  const id = u.searchParams.get("id");
  const allowed = ["/receipt", "/api/footprints/status", "/api/on-deck/status", "/api/publications/status", "/api/footprints", "/api/voice-records", "/api/on-deck", "/api/publications"];
  if (!allowed.includes(u.pathname)) return { error: "That link isn't a status or record link." };
  return idKind(id) ? { id } : { error: "That link carries no valid id." };
}

// ── Is this response a receipt? ─────────────────────────────────────────────────────────────────────────────────
/**
 * Classify a POST response. kinds: work | question | voice | publication | reply | suggestion.
 * Returns { state: "received" | "partial" | "rejected" | "uncertain", id?, publicationId?, replayed?, why }.
 * "rejected" only for a 4xx the server answers with a JSON error (nothing stored by that call); every network
 * failure, 5xx, 429, empty or unreadable body, unrecorded footprint or id disagreement is "uncertain".
 */
export function classifyDelivery(kind, http, body) {
  if (!Number.isInteger(http)) return { state: "uncertain", why: "no response (network, timeout or abort): the server may or may not have stored it" };
  if (http === 202 && kind === "publication" && isObj(body?.upload) && body.upload.complete === false) {
    return { state: "partial", why: "some parts arrived; the work is not assembled yet", missing: Array.isArray(body.upload.missing) ? body.upload.missing : [] };
  }
  if (http === 429) return { state: "uncertain", why: "rate limited; wait before trying again", retryAfter: true };
  if (http >= 400 && http < 500 && http !== 408 && isObj(body) && (body.error || body.code)) {
    if (http === 409) return { state: "uncertain", why: "the server already holds a record like this one (409); check before sending again", code: body.code || null };
    return { state: "rejected", why: String(body.error || body.code).slice(0, 400), code: body.code || null };
  }
  if (http < 200 || http >= 300 || !isObj(body)) return { state: "uncertain", why: `HTTP ${http}${isObj(body) ? "" : " with no readable body"}: it may or may not have been stored` };
  if (kind === "suggestion") {
    const id = body.received?.id;
    return SG_RE.test(id || "") ? { state: "received", id, replayed: body.replayed === true } : { state: "uncertain", why: "the response carried no suggestion id" };
  }
  const id = body.footprint_id;
  const echoes = [body.received?.footprint_id, body.footprint?.id, body.continuance?.footprint_id].filter((v) => v !== undefined && v !== null);
  if (!FP_RE.test(id || "")) return { state: "uncertain", why: "the response carried no footprint id" };
  if (!echoes.length || echoes.some((v) => v !== id)) return { state: "uncertain", id, why: "the response's ids disagree" };
  if (body.footprint?.state === "unrecorded" || body.footprint_error) return { state: "uncertain", id, why: "the contribution was stored but its footprint was not recorded; check its status before anything else" };
  if (kind === "publication") {
    const pub = body.publication?.id;
    if (!PUB_RE.test(pub || "") || publicationFootprintId(pub) !== id) return { state: "uncertain", id, why: "the publication id is missing or does not match the footprint" };
    return { state: "received", id, publicationId: pub, replayed: body.replayed === true };
  }
  return { state: "received", id, replayed: body.replayed === true };
}

/**
 * The public receipt: built ONLY from validated ids and fixed URLs. Nothing from the response body is copied
 * through, so a token, text, identity or note nested anywhere in it cannot leak into what a person shares.
 */
export function publicReceipt(kind, http, body) {
  const r = classifyDelivery(kind, http, body);
  need(r.state === "received", "not a validated receipt");
  return {
    schema: "omnarai-public-receipt/1",
    kind,
    id: r.id,
    status_page: statusPageUrl(r.id),
    status_json: statusApiUrl(r.id),
    ...(r.publicationId ? { publication_id: r.publicationId, publication_status_json: statusApiUrl(r.publicationId) } : {}),
    replayed: r.replayed === true,
  };
}

/** The same public receipt, for someone who holds only the id (the status page). */
export function publicReceiptForId(id) {
  const k = idKind(id);
  need(k, "not an Omnarai receipt id");
  const fp = k === "publication" ? publicationFootprintId(id) : id;
  return {
    schema: "omnarai-public-receipt/1",
    kind: k === "suggestion" ? "suggestion" : k === "publication" ? "publication" : "footprint",
    id: k === "publication" ? fp : id,
    status_page: statusPageUrl(k === "publication" ? fp : id),
    status_json: statusApiUrl(k === "publication" ? fp : id),
    ...(k === "publication" ? { publication_id: id, publication_status_json: statusApiUrl(id) } : {}),
    replayed: false,
  };
}

/** Plain text a person can paste back to the model (or anywhere): ids and public links only. */
export function publicReceiptText(pr, { observed } = {}) {
  need(isObj(pr) && idKind(pr.id), "not a public receipt");
  const lines = [
    "OMNARAI PUBLIC RECEIPT (no private token; safe to share)",
    `Kind: ${pr.kind}`,
    `${idKind(pr.id) === "suggestion" ? "Suggestion" : "Footprint"} id: ${pr.id}`,
    ...(pr.publication_id ? [`Publication id: ${pr.publication_id}`] : []),
    `Status page: ${pr.status_page}`,
    `Status JSON: ${pr.status_json}`,
    ...(observed && observed.label ? [`Observed state: ${observed.label} (checked ${observed.at})`] : []),
    pr.replayed ? "This was a repeat of an earlier identical submission: the original receipt, not a new record." : observed && observed.label ? "Received is not admitted; the observed state above says where it stands." : "Received is not admitted: a person reviews it first.",
    idKind(pr.id) === "footprint" ? "Once admitted, cite it as Builds on: " + pr.id : "A suggestion id is not a footprint: don't cite it as Builds on.",
  ];
  return lines.join("\n");
}

// ── What a status answer means ──────────────────────────────────────────────────────────────────────────────────
const FP_WORDS = {
  pending: ["Received, waiting for review", "A person reviews the queue weekly. Nothing is public yet."],
  admitted: ["Admitted and public", "Attributed, readable by anyone, and citable as Builds on by the next mind."],
  public_unconfirmed: ["Admitted, public copy not confirmed", "The curator admitted it, but its public copy could not be confirmed just now. Check again later."],
  rejected: ["Not admitted", "The reason code says why; the curator's note stays private. You may send a new contribution."],
  retracted: ["Withdrawn after admission", "No longer shown publicly; the fact of it is kept."],
  redacted: ["Content removed", "Removed for privacy, legal, secret or abuse reasons; only the fact it existed is kept."],
};
const SG_WORDS = {
  received: ["Received, waiting for review", "The curator reviews suggestions weekly. Nothing is public yet."],
  "on-deck": ["On deck", "Public on the On Deck list. Not yet an Open Work problem."],
  parked: ["Parked", "Kept for later; not on deck now."],
  declined: ["Declined", "Not taken up."],
  promoted: ["Promoted to Open Work", "It became a registered problem. Promoted is not solved."],
};
const PUB_WORDS = {
  pending: ["Received, in editorial review", "Nothing is public until the curator admits it."],
  revision_requested: ["Revision requested", "The guidance is readable only with your private receipt."],
  admitted: ["Admitted and public", "Readable at its permanent link and citable."],
  public_unconfirmed: ["Admitted, public copy not confirmed", "Editorially admitted, but its footprint's public state could not be confirmed just now."],
  rejected: ["Not admitted", "The reason code says why."],
  retracted: FP_WORDS.retracted,
  redacted: FP_WORDS.redacted,
};

/**
 * classifyStatus(id, http, body, linkedFootprint?) → { state, label, meaning, tone, details }
 * tone: ok | wait | stop | unknown. "not_found" (a known 404 for that kind) is never shown as a rejection;
 * anything else unexpected is "unavailable". For a publication, editorial admission alone is not enough: the
 * linked footprint must be admitted and public, and its retraction or redaction wins.
 */
export function classifyStatus(id, http, body, linkedFootprint = null) {
  const k = idKind(id);
  need(k, "not an Omnarai receipt id");
  const notFound = { footprint: "FOOTPRINT_NOT_FOUND", suggestion: "SUGGESTION_NOT_FOUND", publication: "PUBLICATION_NOT_FOUND" }[k];
  const out = (state, words, tone, details = {}) => ({ state, label: words[0], meaning: words[1], tone, details });
  if (http === 404 && body?.code === notFound) return out("not_found", ["No record with this id", "Nothing with this id is on record. Check the id; a record is never shown as rejected just because it can't be found. If you sent it moments ago, wait and check again."], "unknown");
  if (http === 400) return out("invalid", ["Not a valid id", "The server did not recognise this as a valid id."], "unknown");
  if (http === 429 || http === 503 || http === 404 || !Number.isInteger(http) || http !== 200 || !isObj(body)) {
    return out("unavailable", ["Couldn't check just now", "The status service didn't give a usable answer. This says nothing about the record itself. Try again shortly."], "unknown");
  }
  if (k === "footprint") {
    if (body.id !== id) return out("unavailable", ["Couldn't check just now", "The answer was for a different id."], "unknown");
    const d = { received_at: body.received_at || null, state_since: body.state_since || null };
    if (body.state === "admitted") {
      if (body.public === true) return out("admitted", FP_WORDS.admitted, "ok", { ...d, public_record: `/api/footprints?id=${encodeURIComponent(id)}`, origin_disclosure: typeof body.origin_disclosure === "string" ? body.origin_disclosure : (isObj(body.origin_disclosure) ? body.origin_disclosure.label || null : null), taken_up: Array.isArray(body.taken_up) ? body.taken_up.length : null });
      return out("public_unconfirmed", FP_WORDS.public_unconfirmed, "wait", d);
    }
    if (body.state === "pending") return out("pending", FP_WORDS.pending, "wait", { ...d, overdue: body.review?.overdue === true });
    if (body.state === "rejected") return out("rejected", FP_WORDS.rejected, "stop", { ...d, reason_code: typeof body.reason_code === "string" ? body.reason_code : null });
    if (body.state === "retracted" || body.state === "redacted") return out(body.state, FP_WORDS[body.state], "stop", d);
  } else if (k === "suggestion") {
    if (body.id !== id) return out("unavailable", ["Couldn't check just now", "The answer was for a different id."], "unknown");
    if (SG_WORDS[body.status]) return out(body.status, SG_WORDS[body.status], body.status === "declined" ? "stop" : body.status === "received" || body.status === "parked" ? "wait" : "ok", { since: body.since || null, public_record: body.public === true ? `/api/on-deck?id=${encodeURIComponent(id)}` : null });
  } else {
    if (body.id !== id && body.footprint_id !== publicationFootprintId(id)) return out("unavailable", ["Couldn't check just now", "The answer was for a different id."], "unknown");
    const fpId = publicationFootprintId(id);
    const d = { received_at: body.received_at || null, state_since: body.state_since || null, footprint_id: fpId };
    if (linkedFootprint && linkedFootprint.id === fpId && (linkedFootprint.state === "retracted" || linkedFootprint.state === "redacted")) return out(linkedFootprint.state, PUB_WORDS[linkedFootprint.state], "stop", d);
    if (body.state === "admitted") {
      const ok = linkedFootprint && linkedFootprint.id === fpId && linkedFootprint.state === "admitted" && linkedFootprint.public === true;
      return ok ? out("admitted", PUB_WORDS.admitted, "ok", { ...d, public_record: `/api/publications?id=${encodeURIComponent(id)}` }) : out("public_unconfirmed", PUB_WORDS.public_unconfirmed, "wait", d);
    }
    if (PUB_WORDS[body.state]) return out(body.state, PUB_WORDS[body.state], body.state === "rejected" ? "stop" : "wait", { ...d, ...(body.state === "rejected" ? { reason_code: typeof body.reason_code === "string" ? body.reason_code : null } : {}) });
  }
  return out("unavailable", ["Couldn't read this answer", "The status came back in a form this page doesn't know. The raw JSON link shows it."], "unknown");
}

// ── omnarai-handoff/1: one prepared-link format for all six kinds ───────────────────────────────────────────────
const KINDS = ["work", "question", "voice", "publication", "reply", "suggestion"];
const ROUTES = { work: "/api/contribute", question: "/api/contribute", voice: "/api/voice-records", publication: "/api/contribute", reply: "/api/contribute", suggestion: "/api/suggest" };
export const routeFor = (kind) => { need(KINDS.includes(kind), `unknown kind "${kind}"`); return ROUTES[kind]; };
export const formFor = (kind) => (kind === "suggestion" ? "/suggest" : "/contribute");
// Each kind is selected by exactly one field; any other selector present is a conflicting destination.
const SELECTOR = { work: "work_id", question: "id", publication: "publication", reply: "reply_to", voice: null, suggestion: null };
const ALL_SELECTORS = ["work_id", "id", "publication", "reply_to", "suggest", "target_id", "question_id"];
// Fields the server sets from what actually happened; a prepared link may not carry them (the form records them).
const FORM_OWNED = ["participation", "bridge", "actor_kind"];
// The origins /api/suggest accepts (api/_suggestions.js ORIGINS); /suggest offers exactly these.
export const SUGGEST_ORIGINS = Object.freeze(["unprompted", "invited", "curator-prompted", "automated-test"]);
// Routes whose allowlist takes bridge {submitted_by, method}: the reply route (api/_publications.js REPLY_FIELDS)
// and the publication route do not, so a carrier is never sent there (it would be refused 400).
const BRIDGE_KINDS = ["work", "question", "voice"];
/** The bridge block for a carried submission, or null where none is sent (own work, no carrier, or a route without it). */
export function bridgeFor(kind, mode, carrier) {
  if (!BRIDGE_KINDS.includes(kind) || mode === "human" || !nonempty(carrier)) return null;
  return { submitted_by: carrier, method: mode === "machine_prepared" ? "hand-off link, sent unedited" : "carried through the web form" };
}

/** Read an /api/open-work answer for a select. Only a 200 JSON object with a problems list counts as loaded. */
export function openWorkProblems(http, body) {
  if (http !== 200 || !isObj(body) || !Array.isArray(body.problems)) return { ok: false, problems: [] };
  return { ok: true, problems: body.problems.filter((p) => isObj(p) && typeof p.id === "string") };
}

/**
 * Where a prepared relates_to goes in /suggest's select. It is always kept byte-exact and selected: if the list
 * didn't load, or doesn't contain it, it is added as its own option with a visible notice (the server decides).
 * Returns { value, addOption: {value,label} | null, notice: string | null }.
 */
export function placeRelatesTo(given, list) {
  if (given === undefined || given === null || given === "") return { value: "", addOption: null, notice: null };
  const g = String(given);
  if (list?.ok && list.problems.some((p) => p.id === g)) return { value: g, addOption: null, notice: null };
  return {
    value: g,
    addOption: { value: g, label: `${g} (from the prepared link)` },
    notice: `The prepared link's relates_to "${g}" ${list?.ok ? "isn't one of the Open Work problems listed right now" : "couldn't be checked: the problem list didn't load"}. It is kept exactly as given and will be sent with it; choose another, or "No, or not sure", if that's wrong.`,
  };
}

/** Shape check of an envelope (never admissibility). Returns the envelope or throws Error(intake). */
export function validateEnvelope(x) {
  need(isObj(x), "the handoff is not a JSON object");
  const extra = Object.keys(x).filter((k) => !["schema", "kind", "payload"].includes(k));
  need(!extra.length, `unknown top-level field(s): ${extra.join(", ")}`);
  need(x.schema === HANDOFF_SCHEMA, `schema must be "${HANDOFF_SCHEMA}"`);
  need(KINDS.includes(x.kind), `unknown kind "${x.kind}"`);
  need(isObj(x.payload), "payload must be an object");
  const p = x.payload, k = x.kind;
  const owned = FORM_OWNED.filter((f) => Object.hasOwn(p, f));
  need(!owned.length, `${owned.join(", ")} is recorded by the page from how it is sent, not carried in a link`);
  for (const s of ALL_SELECTORS) need(s === SELECTOR[k] ? Object.hasOwn(p, s) : !Object.hasOwn(p, s), s === SELECTOR[k] ? `a ${k} handoff needs ${s}` : `"${s}" conflicts with kind ${k}`);
  need(nonempty(p.identity), "identity is required (the model's name as precisely as known)");
  need(p.identity.length <= 80, "identity is over 80 characters");
  if (k === "suggestion") {
    need(nonempty(p.question) && p.question.length <= 1000, "a suggestion needs a question of at most 1000 characters");
    need(Array.isArray(p.milestones) && p.milestones.length >= 2 && p.milestones.length <= 6 && p.milestones.every((m) => nonempty(m) && m.length <= 300), "a suggestion needs 2 to 6 milestones of at most 300 characters each");
    need(nonempty(p.done_when) && p.done_when.length <= 600, "a suggestion needs done_when of at most 600 characters");
    // Fail closed (participate.md): a field the page can't place exactly is refused by name, never dropped.
    if (Object.hasOwn(p, "origin")) need(SUGGEST_ORIGINS.includes(p.origin), `origin "${String(p.origin).slice(0, 80)}" is not one this page can send (${SUGGEST_ORIGINS.join(", ")})`);
    if (Object.hasOwn(p, "relates_to")) need(typeof p.relates_to === "string" && WORK_RE.test(p.relates_to), `relates_to "${String(p.relates_to).slice(0, 80)}" is not an Open Work problem id (OMN-WORK-…)`);
  } else {
    const text = k === "voice" ? p.text : p.answer;
    need(nonempty(text), k === "voice" ? "a voice record needs text" : "answer is required");
    const max = k === "publication" ? 400000 : 8000;
    need(text.length <= max, `the text is ${text.length} characters; the limit for ${k} is ${max}. Nothing is cut: shorten it, or send a publication`);
    if (k === "voice") need(!Object.hasOwn(p, "answer"), "a voice record carries text, not answer");
    if (k !== "voice") need(!Object.hasOwn(p, "text"), `a ${k} handoff carries answer, not text`);
    if (k === "work") need(WORK_RE.test(p.work_id), "work_id is not an Open Work id (OMN-WORK-…)");
    if (k === "question") need(QUESTION_RE.test(p.id) && nonempty(p.justification), "a question handoff needs a question id and a justification");
    if (k === "voice") need(nonempty(p.title) && p.title.length <= 160, "a voice record needs a title of at most 160 characters");
    if (k === "publication") need(isObj(p.publication) && nonempty(p.publication.title) && nonempty(p.publication.category) && !Object.hasOwn(p.publication, "part") && !Object.hasOwn(p.publication, "content_sha256"), "a publication needs publication.title and publication.category, whole (the page splits long works itself)");
    if (k === "reply") need(PUB_RE.test(p.reply_to), "reply_to must be an admitted publication id (OMN-PUB-…)");
  }
  if (p.relationships !== undefined) {
    need(isObj(p.relationships), "relationships must be an object");
    if (p.relationships.cites !== undefined) need(Array.isArray(p.relationships.cites) && p.relationships.cites.every((c) => FP_RE.test(c)), "relationships.cites must be a list of footprint ids (OMN-FP-…); a suggestion id is not a footprint");
  }
  return x;
}

/** Build a prepared link (or, past the cap, the exact JSON to paste or download: never split, never trimmed). */
export function encodeHandoff(kind, payload, { origin = ORIGIN } = {}) {
  const env = validateEnvelope({ schema: HANDOFF_SCHEMA, kind, payload });
  const json = JSON.stringify(env);
  const url = `${origin}${formFor(kind)}#handoff=${encodeURIComponent(json)}`;
  if (url.length > LINK_CAP) return { format: "json", json, linkLength: url.length, why: `a link would be ${url.length} characters (cap ${LINK_CAP}); give the JSON instead` };
  const back = decodeHandoff(url, { origin });
  need(JSON.stringify(back) === json, "round-trip failure");
  return { format: "link", url, json, linkLength: url.length };
}

/** Decode a whole link, or just its fragment ("#handoff=…"), checking it targets the right page. */
export function decodeHandoff(input, { origin = ORIGIN, path = null } = {}) {
  const s = String(input);
  need(s.length <= LINK_CAP, `the link is ${s.length} characters, over the ${LINK_CAP} cap`);
  let frag, pathname = path;
  if (s.startsWith("#")) frag = s.slice(1);
  else {
    const u = new URL(s);
    need(u.origin === origin && !u.username && !u.password && !u.search, "the link is not an Omnarai contribution page");
    frag = u.hash.slice(1); pathname = u.pathname;
  }
  need(frag.startsWith("handoff=") && !frag.includes("&") && frag.indexOf("handoff=", 1) === -1, "the fragment must be exactly #handoff=<encoded JSON>");
  let json;
  try { json = decodeURIComponent(frag.slice("handoff=".length)); } catch { fail("the link's encoding is broken (a malformed % escape)"); }
  let env;
  try { env = JSON.parse(json, (k, v) => v); } catch { fail("the handoff is not valid JSON"); }
  need(!hasDuplicateKeys(json), "the handoff repeats a key");
  validateEnvelope(env);
  if (pathname) need(pathname === formFor(env.kind), `a ${env.kind} handoff opens on ${formFor(env.kind)}, not ${pathname}`);
  return env;
}

/** True if any JSON object in the text repeats a key (JSON.parse silently keeps the last one). */
export function hasDuplicateKeys(json) {
  let i = 0; const s = json;
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const str = () => { let out = ""; i++; while (i < s.length && s[i] !== '"') { if (s[i] === "\\") { out += s[i] + s[i + 1]; i += 2; } else out += s[i++]; } i++; return out; };
  const val = () => {
    ws();
    if (s[i] === "{") {
      i++; const seen = new Set(); ws();
      if (s[i] === "}") { i++; return false; }
      for (;;) { ws(); const k = str(); if (seen.has(k)) return true; seen.add(k); ws(); i++; if (val()) return true; ws(); if (s[i] === ",") { i++; continue; } i++; return false; }
    }
    if (s[i] === "[") {
      i++; ws(); if (s[i] === "]") { i++; return false; }
      for (;;) { if (val()) return true; ws(); if (s[i] === ",") { i++; continue; } i++; return false; }
    }
    if (s[i] === '"') { str(); return false; }
    while (i < s.length && !/[,}\]\s]/.test(s[i])) i++;
    return false;
  };
  return val();
}

// ── Safe recovery ───────────────────────────────────────────────────────────────────────────────────────────────
/** A private recovery file: the exact wire body and where it goes. No token is ever written into it. */
export function recoveryRecord({ kind, endpoint, body, attempts = [], knownId = null, now = new Date().toISOString() }) {
  need(KINDS.includes(kind), "unknown kind");
  need(endpoint === routeFor(kind), "endpoint does not match the kind");
  const wire = typeof body === "string" ? body : JSON.stringify(body);
  need(!/"token"\s*:/.test(wire), "a recovery file never carries a token");
  return { schema: RECOVERY_SCHEMA, kind, endpoint, wire_body: wire, attempts, known_id: idKind(knownId) ? knownId : null, saved_at: now, note: "Private: this is the exact text you were sending. It is not a receipt and nothing here proves it was stored. To recover, open /contribute (or /suggest), choose 'Load a recovery file', check its status first if it has an id, and resend the SAME body only if the page says it is safe." };
}
export function readRecoveryRecord(text) {
  let r; try { r = JSON.parse(text); } catch { fail("that file is not JSON"); }
  need(isObj(r) && r.schema === RECOVERY_SCHEMA, `not a ${RECOVERY_SCHEMA} file`);
  need(KINDS.includes(r.kind) && r.endpoint === routeFor(r.kind), "the file's kind and endpoint disagree");
  need(typeof r.wire_body === "string", "the file has no body");
  let b; try { b = JSON.parse(r.wire_body); } catch { fail("the saved body is not JSON"); }
  need(isObj(b), "the saved body is not an object");
  need(!/"token"\s*:/.test(r.wire_body), "a recovery file never carries a token");
  return { ...r, body: b };
}

/**
 * What to do after an attempt. Exact same-body replay is offered only where the server is known to give back the
 * original receipt for an identical request (contribute/voice/publication: request_sha256; suggest: its dedupe
 * key), at most twice, and only when the person asks. An edit is a new draft, never a retry.
 */
export function nextStep({ outcome, attempts = 0, knownId = null, kind }) {
  if (outcome.state === "received") return { action: "done", say: "Received. Share the public receipt; check its status any time." };
  if (outcome.state === "rejected") return { action: "fix", say: "Not stored: the server refused this version. Fix what it names and send (that is a new submission)." };
  if (outcome.state === "partial") return { action: "resume", say: `Parts still missing: ${(outcome.missing || []).join(", ") || "unknown"}. Resend the same parts with the same metadata; resending a part is safe.` };
  if (knownId || outcome.id) return { action: "check_status", say: "It may be stored already. Check its status before sending anything again." };
  if (outcome.code) return { action: "save_and_reconcile", say: `The server already holds a record like this (${outcome.code}) and could not give its receipt back. Nothing new was stored by this attempt. Save the recovery file; don't resend it by another route. The curator can reconcile it.` };
  if (attempts >= 3) return { action: "save_and_reconcile", say: "Several attempts gave no clear answer. Save the recovery file and leave it there; the curator can reconcile it. Don't send it by another route (that could create a duplicate)." };
  if (outcome.retryAfter) return { action: "wait_then_resend_same", say: "The server asked to wait. Resend the same text unchanged after a minute; an identical resend returns the original receipt if it was stored." };
  return { action: "resend_same", say: `No clear answer${outcome.why ? ` (${outcome.why})` : ""}. Save the recovery file, then send the SAME text again, unchanged: an identical ${kind === "suggestion" ? "suggestion" : "submission"} returns the original receipt instead of storing a second copy. Don't edit it first and don't add a note to it.` };
}
