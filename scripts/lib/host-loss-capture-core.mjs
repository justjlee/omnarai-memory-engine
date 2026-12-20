// Host loss (OMN-WORK-1797627048880-b1c4537d): the CAPTURE STEP that milestone 2 needs (#363 README Q16).
// After the freeze, the capture owner collects one copy entry per (eligible file, eligible source) by capture_cutoff
// and writes host-loss-capture/1 exactly as #363 (b17d315) defines it, bound by sha256 to the freeze.
// TEST-ONLY build: no value is chosen, no default is supplied. Every limit (timeout, retries, rate limit, hop cap,
// byte cap) and the clock are required arguments. A request reaches a real host only on the real network with the
// explicit confirmation AND inputs that carry no test_only marker; this build is exercised only on fake .test hosts.
// Claude Duet (Anthropic, Claude), 19 Dec 2026, round 46 item 8A; curator-prompted; initiated by xz.
//
// Order of checks (each refusal happens before any request is sent):
//   1. parse every input strictly (#363's parser: duplicate keys, BOM, bad UTF-8, trailing content refused)
//   2. values: #363's checkValues (every Field 9 value present, non-null, valid); the capture uses eligible_sources,
//      proof_per_source, origin_redirect_map, cutoffs, capture_owner, and slice/file_classes/census for the census
//   3. freeze: host-loss-freeze/1, binds these exact values and file list by sha256, frozen_at <= cutoffs.freeze
//   4. file list: #363's census; any fault (incomplete, duplicate, slice mismatch) or zero eligible files refuses
//   5. plan: host-loss-capture-plan/1, bound to the freeze by sha256, one entry per eligible source, https templates
//      on hosts the frozen origin map names
//   6. network guard: fake network only with .test hosts everywhere; real network only with --confirm-real-network
//      yes, the system clock and no input marked test_only
//   7. options: every limit present and in range; the clock reading is inside [alternate_capture, capture_cutoff]
//      and after frozen_at
//   then, per (file, source) in file_id order and eligible_sources order: index (if the plan names one), content
//   (redirects followed up to the hop cap), proof (only for an ok body); then captured_at = the clock at the end,
//   refused if after capture_cutoff (nothing is written).
import {
  parseStrictJson, checkValues, capturePermissionConflicts, census, canonicalJson, hostOf, sha256, Refused,
} from "./host-loss-core.mjs";

const HEX64 = /^[0-9a-f]{64}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isStr = (x) => typeof x === "string" && x.length > 0;
export const isUtc = (x) => typeof x === "string" && UTC.test(x) && !Number.isNaN(Date.parse(x))
  && new Date(Date.parse(x)).toISOString().slice(0, 19) === x.slice(0, 19);
const t = (x) => Date.parse(x);
const refuse = (code, detail) => { throw new Refused(code, detail); };

// The format's eight statuses (#363 README, host-loss-capture/1) and how this tool reaches each.
export const STATUSES = Object.freeze(["ok", "http_404", "http_410", "http_429", "http_5xx", "timeout", "truncated", "index_absent"]);
const UNRESOLVED = new Set(["http_5xx", "http_429", "timeout", "truncated"]);
// An "otherwise indeterminate response" (Field 6) has no status of its own in host-loss-capture/1. Built reading
// (README C3): it is written as http_5xx, an unresolved status, so the row cannot be LOST on it; the capture log
// keeps the real cause.
export const INDETERMINATE_AS = "http_5xx";

// ── options: every one required, none defaulted. Ranges are sanity bounds, not choices (README C1). ──
export const OPTION_RANGES = Object.freeze({
  timeout_ms: [1, 3_600_000],
  retries: [0, 10],
  min_interval_ms: [0, 86_400_000],
  max_hops: [0, 10], // #363's checkCopy refuses a redirect_chain longer than 10 (its Q14)
  max_bytes: [1, 1_073_741_824],
});
export function checkOptions(o) {
  if (!isObj(o)) refuse("WRONG_TYPE", "options is an object");
  const keys = [...Object.keys(OPTION_RANGES), "clock", "network"];
  for (const k of Object.keys(o)) if (!keys.includes(k)) refuse("UNKNOWN_KEY", `option ${k}`);
  for (const [k, [lo, hi]] of Object.entries(OPTION_RANGES)) {
    if (!(k in o) || o[k] === null || o[k] === undefined) refuse("MISSING_VALUE", `${k} is required (no default)`);
    if (!Number.isSafeInteger(o[k])) refuse("WRONG_TYPE", `${k} is an integer`);
    if (o[k] < lo || o[k] > hi) refuse("OUT_OF_RANGE", `${k} is from ${lo} to ${hi}`);
  }
  if (!isObj(o.clock) || !["fixed", "system"].includes(o.clock.kind)) refuse(o.clock == null ? "MISSING_VALUE" : "WRONG_TYPE", "clock is fixed:<UTC> or system (required)");
  if (o.clock.kind === "fixed" && !isUtc(o.clock.at)) refuse("WRONG_TYPE", "a fixed clock names a UTC time");
  if (!isObj(o.network) || !["fake", "real"].includes(o.network.kind)) refuse(o.network == null ? "MISSING_VALUE" : "WRONG_TYPE", "network is fake:<fixture> or real (required)");
  if (o.network.kind === "real" && o.network.confirmed !== true) refuse("REAL_NETWORK_NOT_CONFIRMED", "the real network needs --confirm-real-network yes");
  if (o.network.kind === "fake" && o.network.confirmed === true) refuse("BAD_ARGUMENT", "--confirm-real-network is only for the real network");
  if (o.network.kind === "real" && o.clock.kind !== "system") refuse("FIXED_CLOCK_ON_REAL_NETWORK", "a real capture is timed by the system clock, never a fixed one");
}

// ── the capture plan: where each eligible source keeps a file, its index and its proof ──
const TEMPLATE = /^https:\/\/([^/{}?#@:]+)\/[^{}]*\{path\}[^{}]*$/;
function checkTemplate(tpl, where, hosts, fakeOnly) {
  if (tpl === null) refuse("NULL_VALUE", `${where} is still null`);
  if (typeof tpl !== "string" || tpl.length === 0) refuse("WRONG_TYPE", `${where} is a URL template`);
  const m = TEMPLATE.exec(tpl);
  if (!m || tpl.split("{path}").length !== 2) refuse("BAD_TEMPLATE", `${where}: an https URL with exactly one {path} after the host, no port, no user`);
  const host = m[1];
  if (!HOST.test(host)) refuse("BAD_TEMPLATE", `${where}: host ${JSON.stringify(host)} is not a lower-case host name`);
  if (hosts && !Object.hasOwn(hosts, host)) refuse("PLAN_HOST_UNMAPPED", `${where}: host ${host} is not in the frozen origin_redirect_map`);
  return host;
}
export const INDEX_MODES = Object.freeze(["none", "present-json/1"]);
export function checkPlan(plan, values, freezeSha) {
  if (!isObj(plan)) refuse("WRONG_TYPE", "plan is a host-loss-capture-plan/1 object");
  for (const k of Object.keys(plan)) if (!["format", "test_only", "freeze_sha256", "sources"].includes(k)) refuse("UNKNOWN_KEY", `plan.${k}`);
  if (plan.format !== "host-loss-capture-plan/1") refuse("WRONG_FORMAT", "plan.format is host-loss-capture-plan/1");
  if ("test_only" in plan && plan.test_only !== true) refuse("WRONG_TYPE", "plan.test_only is absent or true");
  if (plan.freeze_sha256 === null || plan.freeze_sha256 === undefined) refuse(plan.freeze_sha256 === null ? "NULL_VALUE" : "MISSING_VALUE", "plan.freeze_sha256");
  if (typeof plan.freeze_sha256 !== "string" || !HEX64.test(plan.freeze_sha256)) refuse("WRONG_TYPE", "plan.freeze_sha256 is 64 lower-case hex");
  if (plan.freeze_sha256 !== freezeSha) refuse("PLAN_NOT_BOUND", "plan names a different freeze");
  if (plan.sources === null) refuse("NULL_VALUE", "plan.sources is still null");
  if (!isObj(plan.sources)) refuse("WRONG_TYPE", "plan.sources is an object keyed by source id");
  const es = values.eligible_sources;
  for (const s of es) if (!Object.hasOwn(plan.sources, s)) refuse("MISSING_VALUE", `plan.sources.${s}: every eligible source needs a plan entry`);
  for (const s of Object.keys(plan.sources)) if (!es.includes(s)) refuse("UNKNOWN_KEY", `plan.sources.${s} is not an eligible source`);
  const hosts = values.origin_redirect_map.hosts;
  const out = {};
  for (const s of es) {
    const e = plan.sources[s];
    if (e === null) refuse("NULL_VALUE", `plan.sources.${s} is still null`);
    if (!isObj(e)) refuse("WRONG_TYPE", `plan.sources.${s} is an object`);
    const want = ["content_url_template", "index", "proof_url_template"];
    for (const k of Object.keys(e)) if (!want.includes(k)) refuse("UNKNOWN_KEY", `plan.sources.${s}.${k}`);
    for (const k of want) if (!(k in e)) refuse("MISSING_VALUE", `plan.sources.${s}.${k}`);
    const contentHost = checkTemplate(e.content_url_template, `plan.sources.${s}.content_url_template`, hosts);
    const proofHost = checkTemplate(e.proof_url_template, `plan.sources.${s}.proof_url_template`, null);
    if (e.index === null) refuse("NULL_VALUE", `plan.sources.${s}.index is still null`);
    if (!isObj(e.index) || !INDEX_MODES.includes(e.index.mode)) refuse("WRONG_TYPE", `plan.sources.${s}.index is {mode: none} or {mode: present-json/1, url_template}`);
    let indexHost = null;
    if (e.index.mode === "none") { if (Object.keys(e.index).length !== 1) refuse("UNKNOWN_KEY", `plan.sources.${s}.index: mode none takes no other field`); }
    else {
      if (Object.keys(e.index).length !== 2 || !("url_template" in e.index)) refuse("WRONG_TYPE", `plan.sources.${s}.index needs exactly mode and url_template`);
      indexHost = checkTemplate(e.index.url_template, `plan.sources.${s}.index.url_template`, null);
    }
    out[s] = { content: e.content_url_template, index: e.index.mode === "none" ? null : e.index.url_template, proof: e.proof_url_template,
      proofKind: values.proof_per_source[s], hosts: [contentHost, proofHost, indexHost].filter(Boolean) };
  }
  return out;
}

// A file path becomes the {path} part segment by segment; an empty, "." or ".." segment is refused.
export function encodePath(p) {
  const segs = p.split("/");
  if (segs.some((x) => x === "" || x === "." || x === "..")) refuse("BAD_PATH", `file path ${JSON.stringify(p)} has an empty, "." or ".." segment`);
  return segs.map((x) => encodeURIComponent(x)).join("/");
}
const fill = (tpl, path) => tpl.replace("{path}", encodePath(path));

// ── transport: one HTTP request, no redirect following, body read up to max_bytes ──
// fetchImpl is globalThis.fetch on the real path; the TEST-ONLY fake network passes its own (no socket is opened).
// Returns {kind: "response", status, location, body, truncated} | {kind: "timeout"} | {kind: "error", code}.
export function httpTransport(fetchImpl, name) {
  if (typeof fetchImpl !== "function") refuse("WRONG_TYPE", "a transport needs a fetch function");
  return {
    name,
    async request(url, { timeoutMs, maxBytes }) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      let headersIn = false;
      const isTimeout = (e) => ctl.signal.aborted || (e && (e.name === "AbortError" || e.name === "TimeoutError"));
      try {
        const res = await fetchImpl(url, { method: "GET", redirect: "manual", signal: ctl.signal, headers: { "accept-encoding": "identity" } });
        headersIn = true;
        const location = res.headers.get("location");
        if (res.status !== 200) {
          try { await res.body?.cancel(); } catch { /* the status is what counts */ }
          return { kind: "response", status: res.status, location, body: null, truncated: false };
        }
        const chunks = []; let n = 0; let truncated = false;
        if (res.body) {
          const reader = res.body.getReader();
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            n += value.length;
            if (n > maxBytes) { truncated = true; try { await reader.cancel(); } catch { /* cut by the byte cap */ } break; }
            chunks.push(value);
          }
        }
        const body = Buffer.concat(chunks.map((c) => Buffer.from(c)));
        const cl = res.headers.get("content-length"), ce = res.headers.get("content-encoding");
        if (!truncated && cl !== null && (ce === null || ce === "identity") && (!/^\d+$/.test(cl) || Number(cl) !== body.length)) truncated = true;
        return { kind: "response", status: 200, location, body: truncated ? null : body, truncated };
      } catch (e) {
        if (isTimeout(e)) return { kind: "timeout" };
        if (headersIn) return { kind: "response", status: 200, location: null, body: null, truncated: true }; // cut mid-body
        return { kind: "error", code: String(e?.cause?.code || e?.code || e?.name || "ERROR") };
      } finally { clearTimeout(timer); }
    },
  };
}

// ── the capture ──
// inputs: {values, files, freeze, plan} as bytes. options: see checkOptions. transport: httpTransport(...).
// env: {now(): ms, sleep(ms): Promise}. Returns {captureBytes, logBytes, capture, log}. Writes nothing itself.
export async function runCapture(inputs, options, transport, env) {
  checkOptions(options);
  const raw = {};
  for (const k of ["values", "files", "freeze", "plan"]) {
    if (inputs?.[k] == null) refuse("MISSING_INPUT", `${k} is required`);
    raw[k] = typeof inputs[k] === "string" ? Buffer.from(inputs[k], "utf8") : Buffer.from(inputs[k]);
    // #363's parser decodes bytes with TextDecoder, which drops a leading byte-order mark silently; refuse it here.
    if (raw[k].length >= 3 && raw[k][0] === 0xef && raw[k][1] === 0xbb && raw[k][2] === 0xbf) refuse("MALFORMED_JSON", `${k} starts with a byte-order mark`);
  }
  const values = parseStrictJson(raw.values, "values");
  const verr = checkValues(values);
  if (verr.length) refuse(verr[0].code, verr.map((e) => `${e.path || "(root)"} ${e.code}: ${e.why}`).join("; "));
  // #370 README Q20 (b) (DL-0135): the capture owner must hold every Field 10 permission its family needs.
  const lacks = capturePermissionConflicts(values);
  if (lacks.length) refuse("CAPTURE_OWNER_LACKS_PERMISSION", `the capture owner's family needs ${lacks.join(" and ")} = true (Field 10)`);
  const files = parseStrictJson(raw.files, "files");
  const freeze = parseStrictJson(raw.freeze, "freeze");
  const plan = parseStrictJson(raw.plan, "plan");
  const h = { values: sha256(raw.values), files: sha256(raw.files), freeze: sha256(raw.freeze), plan: sha256(raw.plan) };
  const ct = values.cutoffs;

  // 3. the freeze
  const fkeys = ["format", "test_only", "frozen_at", "values_sha256", "file_list_sha256", "instrument_sha256"];
  if (!isObj(freeze) || freeze.format !== "host-loss-freeze/1") refuse("WRONG_FORMAT", "freeze is host-loss-freeze/1");
  for (const k of Object.keys(freeze)) if (!fkeys.includes(k)) refuse("UNKNOWN_KEY", `freeze.${k}`);
  if ("test_only" in freeze && freeze.test_only !== true) refuse("WRONG_TYPE", "freeze.test_only is absent or true");
  for (const k of ["values_sha256", "file_list_sha256", "instrument_sha256"]) {
    if (freeze[k] == null) refuse("MISSING_VALUE", `freeze.${k}`);
    if (typeof freeze[k] !== "string" || !HEX64.test(freeze[k])) refuse("WRONG_TYPE", `freeze.${k} is 64 lower-case hex`);
  }
  if (!isUtc(freeze.frozen_at)) refuse(freeze.frozen_at == null ? "MISSING_VALUE" : "WRONG_TYPE", "freeze.frozen_at is a UTC time");
  if (freeze.values_sha256 !== h.values) refuse("FREEZE_MISMATCH", "values differ from the frozen values");
  if (freeze.file_list_sha256 !== h.files) refuse("FREEZE_MISMATCH", "file list differs from the frozen file list");
  if (t(freeze.frozen_at) > t(ct.freeze)) refuse("TIME_ORDER", "frozen after the freeze cutoff");

  // 4. the census (#363's own)
  const cs = census(files, values);
  if (cs.faults.length) refuse(cs.faults[0].code, cs.faults.map((f) => `${f.file_id ?? "file list"}: ${f.why}`).join("; "));
  if (cs.eligible.length === 0) refuse("ZERO_ELIGIBLE_ROWS", "no eligible file after the census");
  for (const f of cs.eligible) encodePath(f.path);

  // 5. the plan
  const P = checkPlan(plan, values, h.freeze);

  // 6. the network guard (no request has been made yet)
  const marked = [["values", values], ["files", files], ["freeze", freeze], ["plan", plan]].filter(([, o]) => o.test_only === true).map(([k]) => k);
  const allHosts = [...Object.keys(values.origin_redirect_map.hosts), ...Object.values(P).flatMap((p) => p.hosts)];
  if (options.network.kind === "real") {
    if (marked.length) refuse("TEST_INPUT_ON_REAL_NETWORK", `the real network is refused while ${marked.join(", ")} carry test_only`);
  } else {
    const real = allHosts.filter((x) => !x.endsWith(".test"));
    if (real.length) refuse("FAKE_NETWORK_REAL_HOST", `the fake network serves .test hosts only; inputs name ${[...new Set(real)].join(", ")}`);
  }

  // 7. the clock
  const startMs = env.now();
  if (!Number.isFinite(startMs)) refuse("WRONG_TYPE", "the clock gave no time");
  const startIso = new Date(startMs).toISOString();
  if (startMs < t(ct.alternate_capture)) refuse("CAPTURE_OUTSIDE_WINDOW", `the clock reads ${startIso}, before alternate_capture ${ct.alternate_capture}`);
  if (startMs > t(ct.capture_cutoff)) refuse("CAPTURE_OUTSIDE_WINDOW", `the clock reads ${startIso}, after capture_cutoff ${ct.capture_cutoff}`);
  if (!(startMs > t(freeze.frozen_at))) refuse("TIME_ORDER", "the capture would not be after the freeze");

  // the requests
  const log = [];
  let lastAt = null;
  const opt = { timeoutMs: options.timeout_ms, maxBytes: options.max_bytes };
  const send = async (url, ctx, attempt) => {
    if (lastAt !== null && options.min_interval_ms > 0) await env.sleep(options.min_interval_ms);
    const at = new Date(env.now()).toISOString();
    const r = await transport.request(url, opt);
    lastAt = at;
    const entry = { n: log.length + 1, at, purpose: ctx.purpose, file_id: ctx.file_id, source_id: ctx.source_id, attempt, url,
      result: r.kind === "response" ? { http_status: r.status, truncated: r.truncated, location: r.location ?? null, bytes: r.body ? r.body.length : null } : r.kind === "timeout" ? { timeout: true } : { error: r.code } };
    log.push(entry);
    return { r, entry };
  };
  // One lookup: follow redirects (content only) up to max_hops; map to a status. {status, chain, body, cause}.
  const once = async (url, ctx, follow, attempt) => {
    const chain = []; let u = url;
    for (;;) {
      const { r } = await send(u, ctx, attempt);
      if (r.kind === "timeout") return { status: "timeout", chain, body: null, cause: "TIMEOUT" };
      if (r.kind === "error") return { status: INDETERMINATE_AS, chain, body: null, cause: `INDETERMINATE:TRANSPORT_${r.code}` };
      const s = r.status;
      if ([301, 302, 303, 307, 308].includes(s)) {
        if (!follow) return { status: INDETERMINATE_AS, chain, body: null, cause: `INDETERMINATE:REDIRECT_NOT_FOLLOWED_${s}` };
        let next = null;
        try { next = r.location ? new URL(r.location, u).href : null; } catch { next = null; }
        if (next === null || hostOf(next) === null) return { status: INDETERMINATE_AS, chain, body: null, cause: `INDETERMINATE:BAD_LOCATION_${s}` };
        if (chain.length >= options.max_hops) return { status: INDETERMINATE_AS, chain, body: null, cause: "INDETERMINATE:HOP_CAP" };
        chain.push(next); u = next; continue;
      }
      if (s === 200) return r.truncated ? { status: "truncated", chain, body: null, cause: "TRUNCATED" } : { status: "ok", chain, body: r.body, cause: "OK" };
      if (s === 404) return { status: "http_404", chain, body: null, cause: "HTTP_404" };
      if (s === 410) return { status: "http_410", chain, body: null, cause: "HTTP_410" };
      if (s === 429) return { status: "http_429", chain, body: null, cause: "HTTP_429" };
      if (s >= 500 && s <= 599) return { status: "http_5xx", chain, body: null, cause: `HTTP_${s}` };
      return { status: INDETERMINATE_AS, chain, body: null, cause: `INDETERMINATE:HTTP_${s}` };
    }
  };
  // Retries: a lookup is sent again, up to `retries` times, while its status is unresolved; the last one counts.
  const lookup = async (url, ctx, follow) => {
    let out;
    for (let a = 1; a <= options.retries + 1; a++) {
      out = await once(url, ctx, follow, a);
      if (!UNRESOLVED.has(out.status)) break;
    }
    return out;
  };
  const strictBody = (body, what) => { try { return parseStrictJson(body, what); } catch { return undefined; } };

  const copies = []; const notes = [];
  for (const f of cs.eligible) {
    for (const s of values.eligible_sources) {
      const p = P[s];
      const ctx = { file_id: f.file_id, source_id: s };
      const url = fill(p.content, f.path);
      const copy = { file_id: f.file_id, source_id: s, url, redirect_chain: [], status: null, proof: null, body_b64: null, body_sha256: null };
      const note = { file_id: f.file_id, source_id: s, index: null, content: null, proof: null };
      // index first, when the plan names one: documented absence (present: false) is index_absent
      let go = true;
      if (p.index) {
        const ir = await lookup(fill(p.index, f.path), { ...ctx, purpose: "index" }, false);
        if (ir.status === "ok") {
          const j = strictBody(ir.body, "index");
          if (isObj(j) && Object.keys(j).length === 1 && typeof j.present === "boolean") {
            note.index = j.present ? "PRESENT" : "ABSENT";
            if (!j.present) { copy.status = "index_absent"; go = false; }
          } else { note.index = "INDETERMINATE:MALFORMED_INDEX"; copy.status = INDETERMINATE_AS; go = false; }
        } else if (ir.status === "http_404" || ir.status === "http_410") {
          note.index = `INDETERMINATE:INDEX_${ir.status.toUpperCase()}`; copy.status = INDETERMINATE_AS; go = false; // the index itself missing is not documented absence
        } else { note.index = ir.cause; copy.status = ir.status; go = false; }
      }
      if (go) {
        const cr = await lookup(url, { ...ctx, purpose: "content" }, true);
        copy.redirect_chain = cr.chain; copy.status = cr.status; note.content = cr.cause;
        if (cr.status === "ok") {
          const bodySha = sha256(cr.body);
          const pr = await lookup(fill(p.proof, f.path), { ...ctx, purpose: "proof" }, false);
          if (pr.status === "ok") {
            const j = strictBody(pr.body, "proof");
            const good = isObj(j) && Object.keys(j).length === 3 && j.kind === p.proofKind && isUtc(j.date) && typeof j.sha256 === "string" && HEX64.test(j.sha256);
            if (!good) { note.proof = "INDETERMINATE:MALFORMED_PROOF"; copy.status = INDETERMINATE_AS; }
            else if (j.sha256 !== bodySha) { note.proof = "PROOF_OTHER_VERSION"; copy.proof = null; }
            else { note.proof = "PROOF"; copy.proof = { kind: j.kind, date: j.date }; }
          } else if (pr.status === "http_404" || pr.status === "http_410") { note.proof = `PROOF_ABSENT_${pr.status.toUpperCase()}`; copy.proof = null; }
          else { note.proof = `PROOF_${pr.cause}`; copy.status = pr.status; } // an unresolved proof lookup leaves the copy unresolved (README C6)
          if (copy.status === "ok") { copy.body_b64 = cr.body.toString("base64"); copy.body_sha256 = bodySha; }
        }
      }
      copies.push(copy); notes.push(note);
    }
  }
  const endMs = env.now();
  if (!Number.isFinite(endMs) || endMs < startMs) refuse("TIME_ORDER", "the clock went backwards during the capture");
  const capturedAt = new Date(endMs).toISOString().replace(/\.000Z$/, "Z");
  if (endMs > t(ct.capture_cutoff)) refuse("CAPTURE_LATE", `the capture finished at ${capturedAt}, after capture_cutoff ${ct.capture_cutoff}; nothing is written`);

  const capture = { format: "host-loss-capture/1", freeze_sha256: h.freeze, captured_at: capturedAt,
    capturer: { name: values.capture_owner.name, family: values.capture_owner.family }, copies };
  if (marked.length) capture.test_only = true;
  const captureBytes = Buffer.from(canonicalJson(capture), "utf8");
  const logObj = {
    format: "host-loss-capture-log/1",
    note: "Beside the capture, never read by the scorer: every request the capture step sent and why each copy has its status.",
    capture_sha256: sha256(captureBytes), inputs: { values_sha256: h.values, file_list_sha256: h.files, freeze_sha256: h.freeze, plan_sha256: h.plan },
    network: options.network.kind === "fake" ? `fake:${options.network.fixture}` : "real",
    clock: options.clock.kind === "fixed" ? `fixed:${options.clock.at}` : "system",
    options: Object.fromEntries(Object.keys(OPTION_RANGES).map((k) => [k, options[k]])),
    started_at: startIso, captured_at: capturedAt, copies: notes, requests: log,
  };
  if (marked.length) logObj.test_only = true;
  const logBytes = Buffer.from(canonicalJson(logObj), "utf8");
  return { captureBytes, logBytes, capture, log: logObj };
}

// The instrument the capture step itself is (V1 for the capture): its own two files, by sha256.
export const CAPTURE_FILES = Object.freeze(["scripts/lib/host-loss-capture-core.mjs", "scripts/host-loss-capture.mjs"]);
