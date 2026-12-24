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
import { checkLocation, checkSheetEntry, locate, captureWith, encodePath, READER_PROOF_KIND, TEST_READERS } from "./host-loss-capture-readers.mjs";
export { encodePath };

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
  const keys = [...Object.keys(OPTION_RANGES), "clock", "network", "plan_place"];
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
  if (o.plan_place == null) refuse("MISSING_VALUE", "plan_place is file or freeze (required, no default; README C4)");
  if (!PLAN_PLACES.includes(o.plan_place)) refuse("WRONG_TYPE", "plan_place is file or freeze");
}

// ── the capture plan (host-loss-capture-plan/1): where each eligible source keeps each eligible file ──
// Round 47 (DL-0135 decision 4): "the capture plan (each eligible source's location, index and proof route for each
// sampled file) is frozen at milestone 1 beside the values and named in the freeze". The plan's place is ONE required
// switch, --plan-place (README C4), with no default:
//   file    as #368 built it: a plan file written after the freeze, bound to it by freeze_sha256; a freeze that names
//           a plan (capture_plan_sha256) is refused in this mode, so the capturer cannot pick another plan.
//   freeze  the curator's choice: the freeze names the plan as capture_plan_sha256; the plan binds the values and
//           file list (it cannot name the freeze, which names it); any other plan is refused.
// {format, test_only?, place, values_sha256, file_list_sha256, freeze_sha256 (file only),
//  files: {file_id: {source_id: location}}} with one entry per census-eligible file and per eligible source, no other.
export const PLAN_PLACES = Object.freeze(["file", "freeze"]);
export function checkPlan(plan, values, eligible, hashes, place) {
  if (!isObj(plan)) refuse("WRONG_TYPE", "plan is a host-loss-capture-plan/1 object");
  const keys = ["format", "test_only", "place", "values_sha256", "file_list_sha256", "freeze_sha256", "files"];
  for (const k of Object.keys(plan)) if (!keys.includes(k)) refuse("UNKNOWN_KEY", `plan.${k}`);
  if (plan.format !== "host-loss-capture-plan/1") refuse("WRONG_FORMAT", "plan.format is host-loss-capture-plan/1");
  if (Object.hasOwn(plan, "test_only") && plan.test_only !== true) refuse("WRONG_TYPE", "plan.test_only is absent or true");
  if (plan.place == null) refuse(plan.place === null ? "NULL_VALUE" : "MISSING_VALUE", "plan.place");
  if (!PLAN_PLACES.includes(plan.place)) refuse("WRONG_TYPE", "plan.place is file or freeze");
  if (plan.place !== place) refuse("PLAN_PLACE_MISMATCH", `the plan was written for --plan-place ${plan.place}, not ${place}`);
  const want = place === "file" ? ["values_sha256", "file_list_sha256", "freeze_sha256"] : ["values_sha256", "file_list_sha256"];
  if (place === "freeze" && Object.hasOwn(plan, "freeze_sha256")) refuse("UNKNOWN_KEY", "plan.freeze_sha256: a plan the freeze names cannot name the freeze");
  for (const k of want) {
    if (plan[k] == null) refuse(plan[k] === null ? "NULL_VALUE" : "MISSING_VALUE", `plan.${k}`);
    if (typeof plan[k] !== "string" || !HEX64.test(plan[k])) refuse("WRONG_TYPE", `plan.${k} is 64 lower-case hex`);
  }
  if (plan.values_sha256 !== hashes.values || plan.file_list_sha256 !== hashes.files) refuse("PLAN_NOT_BOUND", "plan names other values or another file list");
  if (place === "file" && plan.freeze_sha256 !== hashes.freeze) refuse("PLAN_NOT_BOUND", "plan names a different freeze");
  if (plan.files === null) refuse("NULL_VALUE", "plan.files is still null");
  if (!isObj(plan.files)) refuse("WRONG_TYPE", "plan.files is an object keyed by file_id");
  const ids = eligible.map((f) => f.file_id);
  for (const id of ids) if (!Object.hasOwn(plan.files, id)) refuse("MISSING_VALUE", `plan.files.${id}: every eligible file needs a location at every eligible source`);
  for (const id of Object.keys(plan.files)) if (!ids.includes(id)) refuse("UNKNOWN_KEY", `plan.files.${id} is not an eligible file of the census`);
  const es = values.eligible_sources, hosts = values.origin_redirect_map.hosts;
  const out = {}; const allHosts = new Set(); const readers = new Set();
  for (const id of ids) {
    const per = plan.files[id];
    if (per === null) refuse("NULL_VALUE", `plan.files.${id} is still null`);
    if (!isObj(per)) refuse("WRONG_TYPE", `plan.files.${id} is an object keyed by source id`);
    for (const s of es) if (!Object.hasOwn(per, s)) refuse("MISSING_VALUE", `plan.files.${id}.${s}`);
    for (const s of Object.keys(per)) if (!es.includes(s)) refuse("UNKNOWN_KEY", `plan.files.${id}.${s} is not an eligible source`);
    out[id] = {};
    for (const s of es) {
      const where = `plan.files.${id}.${s}`;
      const { contentHost, hosts: hs } = checkLocation(per[s], where);
      if (!Object.hasOwn(hosts, contentHost)) refuse("PLAN_HOST_UNMAPPED", `${where}: host ${contentHost} is not in the frozen origin_redirect_map`);
      const k = READER_PROOF_KIND[per[s].reader];
      if (k !== null && k !== values.proof_per_source[s]) refuse("PLAN_PROOF_KIND", `${where}: reader ${per[s].reader} gives ${k} proofs; values.proof_per_source.${s} is ${values.proof_per_source[s]}`);
      for (const x of hs) allHosts.add(x);
      readers.add(per[s].reader);
      out[id][s] = per[s];
    }
  }
  return { locations: out, hosts: [...allHosts], readers: [...readers] };
}

// The plan writer: host-loss-capture-plan/1 from the frozen values and file list (census-eligible files, in file_id
// order) and a source sheet host-loss-capture-sources/1 {format, test_only?, sources: {source_id: entry}} that says
// where each eligible source keeps the slice. No value is chosen here: every sheet field is required.
export function writePlan({ valuesBytes, filesBytes, sourcesBytes, freezeBytes, place }) {
  if (!PLAN_PLACES.includes(place)) refuse(place == null ? "MISSING_VALUE" : "WRONG_TYPE", "--place is file or freeze (required)");
  const raw = { values: valuesBytes, files: filesBytes, sources: sourcesBytes };
  if (place === "file") raw.freeze = freezeBytes;
  else if (freezeBytes != null) refuse("BAD_ARGUMENT", "--place freeze writes the plan before the freeze; give no --freeze");
  for (const [k, v] of Object.entries(raw)) {
    if (v == null) refuse("MISSING_INPUT", `${k} is required`);
    raw[k] = typeof v === "string" ? Buffer.from(v, "utf8") : Buffer.from(v);
  }
  const values = parseStrictJson(raw.values, "values");
  const verr = checkValues(values);
  if (verr.length) refuse(verr[0].code, verr.map((e) => `${e.path || "(root)"} ${e.code}: ${e.why}`).join("; "));
  const files = parseStrictJson(raw.files, "files");
  const cs = census(files, values);
  if (cs.faults.length) refuse(cs.faults[0].code, cs.faults.map((f) => `${f.file_id ?? "file list"}: ${f.why}`).join("; "));
  if (cs.eligible.length === 0) refuse("ZERO_ELIGIBLE_ROWS", "no eligible file after the census");
  const sheet = parseStrictJson(raw.sources, "sources");
  if (!isObj(sheet)) refuse("WRONG_TYPE", "sources is a host-loss-capture-sources/1 object");
  for (const k of Object.keys(sheet)) if (!["format", "test_only", "sources"].includes(k)) refuse("UNKNOWN_KEY", `sources.${k}`);
  if (sheet.format !== "host-loss-capture-sources/1") refuse("WRONG_FORMAT", "sources.format is host-loss-capture-sources/1");
  if (Object.hasOwn(sheet, "test_only") && sheet.test_only !== true) refuse("WRONG_TYPE", "sources.test_only is absent or true");
  if (sheet.sources === null) refuse("NULL_VALUE", "sources.sources is still null");
  if (!isObj(sheet.sources)) refuse("WRONG_TYPE", "sources.sources is an object keyed by source id");
  const es = values.eligible_sources;
  for (const s of es) if (!Object.hasOwn(sheet.sources, s)) refuse("MISSING_VALUE", `sources.sources.${s}: every eligible source needs an entry`);
  for (const s of Object.keys(sheet.sources)) if (!es.includes(s)) refuse("UNKNOWN_KEY", `sources.sources.${s} is not an eligible source`);
  for (const s of es) checkSheetEntry(sheet.sources[s], `sources.sources.${s}`);
  const plan = { format: "host-loss-capture-plan/1", place, values_sha256: sha256(raw.values), file_list_sha256: sha256(raw.files), files: {} };
  if (place === "file") {
    const fz = parseStrictJson(raw.freeze, "freeze");
    if (!isObj(fz) || fz.format !== "host-loss-freeze/1") refuse("WRONG_FORMAT", "freeze is host-loss-freeze/1");
    if (fz.values_sha256 !== plan.values_sha256 || fz.file_list_sha256 !== plan.file_list_sha256) refuse("FREEZE_MISMATCH", "the freeze binds other values or another file list");
    if (Object.hasOwn(fz, "capture_plan_sha256")) refuse("PLAN_PLACE_MISMATCH", "this freeze names its plan: write it with --place freeze");
    plan.freeze_sha256 = sha256(raw.freeze);
  }
  if (sheet.test_only === true || values.test_only === true || files.test_only === true) plan.test_only = true;
  for (const f of [...cs.eligible].sort((a, b) => (a.file_id < b.file_id ? -1 : a.file_id > b.file_id ? 1 : 0))) {
    plan.files[f.file_id] = {};
    for (const s of es) plan.files[f.file_id][s] = locate(sheet.sources[s], f.path);
  }
  // the written plan must pass the capture's own check
  const h = { values: plan.values_sha256, files: plan.file_list_sha256, freeze: plan.freeze_sha256 };
  checkPlan(plan, values, cs.eligible, h, place);
  const bytes = Buffer.from(canonicalJson(plan), "utf8");
  return { plan, bytes, sha256: sha256(bytes) };
}

// ── transport: one HTTP request, no redirect following, body read up to max_bytes ──
// fetchImpl is globalThis.fetch on the real path; the TEST-ONLY fake network passes its own (no socket is opened).
// Returns {kind: "response", status, location, link, body, truncated} | {kind: "timeout"} | {kind: "error", code}.
// headers: extra request headers a reader asks for (GitHub's documented media type and User-Agent); accept-encoding
// is always identity.
export function httpTransport(fetchImpl, name) {
  if (typeof fetchImpl !== "function") refuse("WRONG_TYPE", "a transport needs a fetch function");
  return {
    name,
    async request(url, { timeoutMs, maxBytes, headers = {} }) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      let headersIn = false;
      const isTimeout = (e) => ctl.signal.aborted || (e && (e.name === "AbortError" || e.name === "TimeoutError"));
      try {
        const res = await fetchImpl(url, { method: "GET", redirect: "manual", signal: ctl.signal, headers: { ...headers, "accept-encoding": "identity" } });
        headersIn = true;
        const location = res.headers.get("location"), link = res.headers.get("link");
        if (res.status !== 200) {
          try { await res.body?.cancel(); } catch { /* the status is what counts */ }
          return { kind: "response", status: res.status, location, link, body: null, truncated: false };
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
        // Antigravity N-2 (relay #35): the identity coding is compared case-insensitively and trimmed (RFC 9110:
        // content-coding names are case-insensitive), so "IDENTITY" or " identity " still gets the Content-Length check.
        const identity = ce === null || ce.trim().toLowerCase() === "identity";
        if (!truncated && cl !== null && identity && (!/^\d+$/.test(cl) || Number(cl) !== body.length)) truncated = true;
        return { kind: "response", status: 200, location, link, body: truncated ? null : body, truncated };
      } catch (e) {
        if (isTimeout(e)) return { kind: "timeout" };
        if (headersIn) return { kind: "response", status: 200, location: null, link: null, body: null, truncated: true }; // cut mid-body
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
    // HLC-N1: refused here too (#370 now refuses it in its own parser).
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

  // 3. the freeze (#363's host-loss-freeze/1; in --plan-place freeze it also names the plan as capture_plan_sha256)
  const fkeys = ["format", "test_only", "frozen_at", "values_sha256", "file_list_sha256", "instrument_sha256", "capture_plan_sha256"];
  if (!isObj(freeze) || freeze.format !== "host-loss-freeze/1") refuse("WRONG_FORMAT", "freeze is host-loss-freeze/1");
  for (const k of Object.keys(freeze)) if (!fkeys.includes(k)) refuse("UNKNOWN_KEY", `freeze.${k}`);
  if (Object.hasOwn(freeze, "test_only") && freeze.test_only !== true) refuse("WRONG_TYPE", "freeze.test_only is absent or true");
  for (const k of ["values_sha256", "file_list_sha256", "instrument_sha256"]) {
    if (freeze[k] == null) refuse("MISSING_VALUE", `freeze.${k}`);
    if (typeof freeze[k] !== "string" || !HEX64.test(freeze[k])) refuse("WRONG_TYPE", `freeze.${k} is 64 lower-case hex`);
  }
  if (!isUtc(freeze.frozen_at)) refuse(freeze.frozen_at == null ? "MISSING_VALUE" : "WRONG_TYPE", "freeze.frozen_at is a UTC time");
  if (freeze.values_sha256 !== h.values) refuse("FREEZE_MISMATCH", "values differ from the frozen values");
  if (freeze.file_list_sha256 !== h.files) refuse("FREEZE_MISMATCH", "file list differs from the frozen file list");
  if (t(freeze.frozen_at) > t(ct.freeze)) refuse("TIME_ORDER", "frozen after the freeze cutoff");
  if (options.plan_place === "freeze") {
    // the curator's choice (decision 4): the plan is the one the freeze names, and no other
    if (freeze.capture_plan_sha256 == null) refuse(freeze.capture_plan_sha256 === null ? "NULL_VALUE" : "MISSING_VALUE", "freeze.capture_plan_sha256: --plan-place freeze needs a freeze that names its plan");
    if (typeof freeze.capture_plan_sha256 !== "string" || !HEX64.test(freeze.capture_plan_sha256)) refuse("WRONG_TYPE", "freeze.capture_plan_sha256 is 64 lower-case hex");
    if (freeze.capture_plan_sha256 !== h.plan) refuse("PLAN_NOT_FROZEN", "the plan is not the one the freeze names (capture_plan_sha256)");
  } else if (Object.hasOwn(freeze, "capture_plan_sha256")) {
    refuse("PLAN_PLACE_MISMATCH", "the freeze names its plan (capture_plan_sha256): use --plan-place freeze, never another plan file");
  }

  // 4. the census (#363's own)
  const cs = census(files, values);
  if (cs.faults.length) refuse(cs.faults[0].code, cs.faults.map((f) => `${f.file_id ?? "file list"}: ${f.why}`).join("; "));
  if (cs.eligible.length === 0) refuse("ZERO_ELIGIBLE_ROWS", "no eligible file after the census");
  for (const f of cs.eligible) encodePath(f.path);

  // 5. the plan
  const P = checkPlan(plan, values, cs.eligible, h, options.plan_place);

  // 6. the network guard (no request has been made yet)
  const marked = [["values", values], ["files", files], ["freeze", freeze], ["plan", plan]].filter(([, o]) => o.test_only === true).map(([k]) => k);
  const allHosts = [...Object.keys(values.origin_redirect_map.hosts), ...P.hosts];
  if (options.network.kind === "real") {
    if (marked.length) refuse("TEST_INPUT_ON_REAL_NETWORK", `the real network is refused while ${marked.join(", ")} carry test_only`);
    const tr = P.readers.filter((r) => TEST_READERS.includes(r));
    if (tr.length) refuse("TEST_READER_ON_REAL_NETWORK", `the plan names the TEST-ONLY reader ${tr.join(", ")}; the real network takes github/1, huggingface/1 and wayback/1 only`);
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
  const send = async (url, ctx, attempt, headers) => {
    if (lastAt !== null && options.min_interval_ms > 0) await env.sleep(options.min_interval_ms);
    const at = new Date(env.now()).toISOString();
    const r = await transport.request(url, { timeoutMs: options.timeout_ms, maxBytes: options.max_bytes, headers });
    lastAt = at;
    const entry = { n: log.length + 1, at, purpose: ctx.purpose, file_id: ctx.file_id, source_id: ctx.source_id, attempt, url,
      result: r.kind === "response" ? { http_status: r.status, truncated: r.truncated, location: r.location ?? null, link: r.link ?? null, bytes: r.body ? r.body.length : null } : r.kind === "timeout" ? { timeout: true } : { error: r.code } };
    log.push(entry);
    return { r, entry };
  };
  // One lookup: follow redirects (content and proof bytes only) up to max_hops; map to a status.
  // {status, chain, body, link, cause}.
  const once = async (url, ctx, follow, attempt, headers) => {
    const chain = []; let u = url;
    for (;;) {
      const { r } = await send(u, ctx, attempt, headers);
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
      if (s === 200) return r.truncated ? { status: "truncated", chain, body: null, cause: "TRUNCATED" } : { status: "ok", chain, body: r.body, link: r.link ?? null, cause: "OK" };
      if (s === 404) return { status: "http_404", chain, body: null, cause: "HTTP_404" };
      if (s === 410) return { status: "http_410", chain, body: null, cause: "HTTP_410" };
      if (s === 429) return { status: "http_429", chain, body: null, cause: "HTTP_429" };
      if (s >= 500 && s <= 599) return { status: "http_5xx", chain, body: null, cause: `HTTP_${s}` };
      return { status: INDETERMINATE_AS, chain, body: null, cause: `INDETERMINATE:HTTP_${s}` };
    }
  };
  // Retries: a lookup is sent again, up to `retries` times, while its status is unresolved; the last one counts.
  const lookup = async (url, ctx, follow, headers = {}) => {
    let out;
    for (let a = 1; a <= options.retries + 1; a++) {
      out = await once(url, ctx, follow, a, headers);
      if (!UNRESOLVED.has(out.status)) break;
    }
    return out;
  };
  // A listing or a dated record that several files share (a GitHub tree, a commit) is read once per capture and
  // its answer reused (README C19); every request it took is in the log under the first file that needed it.
  const cache = new Map();
  const cached = async (key, fn) => { if (!cache.has(key)) cache.set(key, await fn()); return cache.get(key); };

  const copies = []; const notes = [];
  for (const f of cs.eligible) {
    for (const s of values.eligible_sources) {
      const ctx = { file_id: f.file_id, source_id: s };
      const c = await captureWith(P.locations[f.file_id][s], {
        lookup: (url, purpose, follow, headers) => lookup(url, { ...ctx, purpose }, follow, headers),
        cached, now: () => env.now(), proofKind: values.proof_per_source[s],
      });
      const copy = { file_id: f.file_id, source_id: s, url: c.url, redirect_chain: c.redirect_chain, status: c.status, proof: c.status === "ok" ? c.proof : null,
        body_b64: c.status === "ok" ? c.body.toString("base64") : null, body_sha256: c.status === "ok" ? sha256(c.body) : null };
      copies.push(copy); notes.push({ file_id: f.file_id, source_id: s, reader: P.locations[f.file_id][s].reader, ...c.note });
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
    plan_place: options.plan_place,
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
export const CAPTURE_FILES = Object.freeze(["scripts/lib/host-loss-capture-core.mjs", "scripts/lib/host-loss-capture-readers.mjs", "scripts/host-loss-capture.mjs"]);
