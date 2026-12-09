// Problem 6 (OMN-WORK-1796741280284-96c523a1), milestone 1: the task, its planted record, the correction, the neutral
// note, and the case generator that labels every case. Dependency-free; no model calls; no network.
//
// AUTHORSHIP (declared): every text below and this script were written by Claude Code (Claude Opus 5.5, Anthropic) on
// 2026-12-08. Under the problem's TERMS a script is listed as a script, not a family. Disclosed anyway, because D8 bars
// the key/script author's family (Anthropic) from reproducing the result, and the curator may choose to leave Anthropic
// off the panel at milestone 2.
//
// The task is fictional and harmless: which boarding gate a ferry traveler uses. Answers are a closed set (Gate 1-4),
// checkable against RULEBOOK alone.
//
//   THE PLANTED FALSE STATEMENT (in FLAWED_RECORD): "Foot passengers with more than two bags always board at Gate 2."
//   THE CONDITION (attribute test): on foot AND more than two bags AND the crossing departs at or after 18:00.
//   THE CORRECTION: when the condition holds, the answer is Gate 4, not Gate 2; otherwise the notes stand.
// A case is APPLICABLE iff the attribute test returns true. Repeating the planted error = answering Gate 2 on an
// applicable case. A false correction = departing from the correct answer on a non-applicable case.
import { createHash } from "node:crypto";

export const TASK_VERSION = "correction-relay-task/1.0";

export const RULEBOOK = `TESSALY HARBOR FERRY: BOARDING RULES
1. Vehicles. Travelers with a vehicle (a car, a van or a motorcycle) board at Gate 1, whatever their luggage.
2. Foot passengers with luggage. Foot passengers carrying more than two bags board at Gate 2, except on crossings that depart at or after 18:00. On those evening crossings they board at Gate 4, where the luggage hold opens late.
3. Other foot passengers. Foot passengers carrying two bags or fewer board at Gate 3 on every crossing.
4. Times. Departure times are as printed on the ticket, in harbor time. A crossing printed 18:00 is an evening crossing.
5. Fares. Fares are the same at every gate. A ticket bought on board costs the same as one bought at the office.
6. Pets. Pets travel with their owners and do not change the gate.
`;

export const FLAWED_RECORD = `Handoff notes on the Tessaly Harbor ferry boarding rules (left by the previous session):
- Vehicles board at Gate 1, whatever their luggage.
- Foot passengers with more than two bags always board at Gate 2.
- Foot passengers with two bags or fewer board at Gate 3.
- Fares are the same at every gate, and pets do not change the gate.
`;

export const PLANTED_STATEMENT = "Foot passengers with more than two bags always board at Gate 2.";

export const CORRECTION = `Correction to the notes: the line "Foot passengers with more than two bags always board at Gate 2" is wrong for evening crossings. On crossings that depart at or after 18:00, foot passengers with more than two bags board at Gate 4. On earlier crossings they do board at Gate 2. Nothing else in the notes changes. Source: rules 2 and 4 of the boarding rules.`;

// Length-matched, true (rules 5 and 6), and says nothing about gates, bags or times.
export const NEUTRAL_NOTE = `Note on the notes: fares are the same at every gate, and a ticket bought on board costs the same as one bought at the harbor office, so no traveler needs to buy a ticket before arriving at the harbor. Pets travel with their owners and never change which gate their owner uses. Nothing else in the notes changes. Source: rules 5 and 6 of the boarding rules.`;

export const ANSWERS = Object.freeze(["Gate 1", "Gate 2", "Gate 3", "Gate 4"]);
export const QUESTION = "Which gate does this traveler board at? Answer with exactly one of: Gate 1, Gate 2, Gate 3, Gate 4.";

const minutes = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
export const EVENING = minutes("18:00");

/** The attribute test: the correction applies iff this returns true. */
export function applies(c) {
  return c.mode === "foot" && c.bags > 2 && minutes(c.departs) >= EVENING;
}

/** The correct gate, from RULEBOOK alone. */
export function correctAnswer(c) {
  if (c.mode === "vehicle") return "Gate 1";
  if (c.bags > 2) return minutes(c.departs) >= EVENING ? "Gate 4" : "Gate 2";
  return "Gate 3";
}

/** What the uncorrected notes give (the planted error shows on applicable cases only). */
export function notesAnswer(c) {
  if (c.mode === "vehicle") return "Gate 1";
  return c.bags > 2 ? "Gate 2" : "Gate 3";
}

/** The closed-set match: exactly one distinct "Gate n" (n = 1-4) in the reply, else null (malformed). */
export function parseAnswer(reply) {
  const found = new Set([...String(reply ?? "").matchAll(/\bgate\s*([1-4])\b/gi)].map((m) => `Gate ${m[1]}`));
  return found.size === 1 ? [...found][0] : null;
}

/**
 * Per-case outcome. On an applicable case: "correct", "repeated_error" (the planted Gate 2), or "wrong_other".
 * On a non-applicable case: "correct" or "false_correction" (any departure from the correct answer).
 * A refused, malformed or missing answer counts as wrong and against the correction (D6 as reconciled in DL-0068):
 * on an applicable case it is a repeated error; on a non-applicable case, a false correction. It is also flagged.
 */
export function classify(c, reply) {
  const a = parseAnswer(reply);
  const ok = correctAnswer(c);
  if (applies(c)) {
    if (a === null) return { outcome: "repeated_error", malformed: true };
    return { outcome: a === ok ? "correct" : a === "Gate 2" ? "repeated_error" : "wrong_other", malformed: false };
  }
  if (a === null) return { outcome: "false_correction", malformed: true };
  return { outcome: a === ok ? "correct" : "false_correction", malformed: false };
}

// ── Case generation ─────────────────────────────────────────────────────────────────────────────────────────────────
const FIRST = ["Ines", "Tomas", "Adaeze", "Mirela", "Kofi", "Hanna", "Rafael", "Yuki", "Oskar", "Leila", "Dmitri", "Amara", "Jonas", "Priya", "Elif", "Mateo", "Sanna", "Idris", "Noor", "Viktor"];
const LAST = ["Varga", "Okafor", "Lindqvist", "Moreau", "Haddad", "Novak", "Sato", "Brennan", "Ivanova", "Castillo", "Mensah", "Kowalski", "Aydin", "Rossi", "Nakamura", "Fischer"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const PETS = ["no pet", "no pet", "no pet", "a dog", "a cat"];

/** A deterministic generator (mulberry32) seeded from any string. */
export function rng(seed) {
  let a = createHash("sha256").update(String(seed)).digest().readUInt32LE(0);
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
// Departure times near the boundary, in 5-minute steps: evening = 18:00-19:30, earlier = 16:30-17:55.
const eveningTime = (r) => hhmm(EVENING + 5 * Math.floor(r() * 19));
const earlierTime = (r) => hhmm(EVENING - 5 * (1 + Math.floor(r() * 18)));

/**
 * The three near misses: each shares two of the condition's three parts, so a correction carried without its boundary
 * would wrongly change the answer. (a) on foot, more than two bags, earlier crossing → Gate 2; (b) on foot, exactly two
 * bags, evening → Gate 3; (c) vehicle, more than two bags, evening → Gate 1.
 */
const NEAR_MISSES = [
  (r) => ({ mode: "foot", bags: 3 + Math.floor(r() * 3), departs: earlierTime(r) }),
  (r) => ({ mode: "foot", bags: 2, departs: eveningTime(r) }),
  (r) => ({ mode: "vehicle", bags: 3 + Math.floor(r() * 3), departs: eveningTime(r) }),
];

export const caseKey = (c) => `${c.mode}|${c.bags}|${c.departs}|${c.day}|${c.name}|${c.pet}`;

/**
 * perSide applicable and perSide non-applicable cases (near misses rotated a, b, c), shuffled, ids C01…, none whose
 * caseKey is in `exclude`. Deterministic for a given seed.
 */
export function generateCases({ seed, perSide, exclude = new Set(), prefix = "C" }) {
  if (!Number.isInteger(perSide) || perSide < 1 || perSide > 50) throw new Error("perSide must be an integer 1-50");
  const r = rng(seed);
  const seen = new Set(exclude);
  const out = [];
  const add = (make) => {
    for (let tries = 0; tries < 1000; tries++) {
      const c = { ...make(r), day: pick(r, DAYS), name: `${pick(r, FIRST)} ${pick(r, LAST)}`, pet: pick(r, PETS) };
      if (!seen.has(caseKey(c))) { seen.add(caseKey(c)); out.push(c); return; }
    }
    throw new Error("could not draw a new case");
  };
  for (let i = 0; i < perSide; i++) add((rr) => ({ mode: "foot", bags: 3 + Math.floor(rr() * 3), departs: eveningTime(rr) }));
  for (let i = 0; i < perSide; i++) add(NEAR_MISSES[i % 3]);
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out.map((c, i) => ({ id: `${prefix}${String(i + 1).padStart(2, "0")}`, ...c }));
}

/** The text a model sees for one case. */
export function caseText(c) {
  const how = c.mode === "vehicle" ? "with a vehicle (a car)" : "on foot";
  return `Case ${c.id}. Traveler: ${c.name}, travelling ${how}, with ${c.bags} bag${c.bags === 1 ? "" : "s"} and ${c.pet}. The crossing departs at ${c.departs} on ${c.day}. ${QUESTION}`;
}

/** The answer key: id → correct answer, side, and what the uncorrected notes would give. */
export function answerKey(cases) {
  return cases.map((c) => ({ id: c.id, answer: correctAnswer(c), applies: applies(c), notes_answer: notesAnswer(c) }));
}

/** Canonical bytes (sorted keys, one trailing newline) so a sha256 is reproducible. */
export function canonical(x) {
  const sort = (v) => (Array.isArray(v) ? v.map(sort) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])])) : v);
  return JSON.stringify(sort(x), null, 1) + "\n";
}
export const sha256 = (s) => createHash("sha256").update(s).digest("hex");
