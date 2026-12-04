// Successor continuation 001 — intake check for a case author's reply (brief r2). CONTENT-BLIND: the summary it
// returns holds counts, booleans and hashes only, never a string from the file. That lets the builder's own session
// confirm the format without reading a held-out case. Parse errors report a position, never the offending text.
import { sha256, canonicalJSON } from "./canon.mjs";

export const INTAKE_VERSION = "sc-intake/0.3 (brief r2)";
export const DEFAULT_PANEL = Object.freeze(["claude-opus-5-5", "gpt-6.1-sol", "gemini-4-carbon", "grok-4.7", "deepseek-v4-pro"]);
const FIELDS = ["case_id", "title", "question", "question_vocabulary", "panel", "why_unfinished", "why_models_may_differ", "evidence_procedure", "earlier_work_instructions", "earlier_work_sessions", "targets", "mix", "notes_for_holder"];
const TARGET_FIELDS = ["id", "question", "vocabulary", "collection_prompt", "model"];
// Brief r2's mix minimums, recognised from the author's own tags by keyword.
export const MIX_MINIMUMS = Object.freeze({ "re-ask": 4, variant: 4, "competing explanations": 3, "strong from thin": 3, "no separation": 2 });
const MIX_KEYS = { "re-ask": /re-?ask|repeat|close|original wording/i, variant: /variant|generali[sz]/i, "competing explanations": /competing|two (different )?explanations|explanations[- ]diverge/i, "strong from thin": /strong|thin/i, "no separation": /no[- ]separat|nothing separates|not separate/i };

// Every top-level JSON array of objects in the text (a reply may be split by "continue", or fenced).
function arraysIn(text) {
  const out = [];
  let i = 0;
  while ((i = text.indexOf("[", i)) !== -1) {
    if (!/^\[\s*\{/.test(text.slice(i, i + 50))) { i++; continue; }
    let depth = 0, inStr = false, esc = false, j = i;
    for (; j < text.length; j++) {
      const ch = text[j];
      if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === "\"") inStr = false; continue; }
      if (ch === "\"") inStr = true; else if (ch === "[" || ch === "{") depth++; else if (ch === "]" || ch === "}") { depth--; if (depth === 0) break; }
    }
    out.push({ start: i, end: j, body: text.slice(i, j + 1) });
    i = j + 1;
  }
  return out;
}

const nonEmpty = (v) => (typeof v === "string" ? v.trim().length > 0 : Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null);
const oneWord = (w) => typeof w === "string" && /^[^\s]+$/.test(w.trim());

export function inspectCaseDesigns(text) {
  const t = String(text ?? "");
  const found = arraysIn(t);
  const parse = { arrays_found: found.length, arrays_parsed: 0, errors: [] };
  const designs = [];
  found.forEach((a, k) => {
    try { const xs = JSON.parse(a.body); if (Array.isArray(xs)) { parse.arrays_parsed++; designs.push(...xs); } }
    catch (e) { const m = /position (\d+)/.exec(String(e.message)); parse.errors.push(`array ${k + 1}: not valid JSON${m ? ` near character ${a.start + Number(m[1])}` : ""}`); }
  });
  const ids = designs.map((d) => d?.case_id);
  const missing = Object.fromEntries(FIELDS.map((f) => [f, designs.filter((d) => !nonEmpty(d?.[f])).length]));
  const targets = designs.flatMap((d) => (Array.isArray(d?.targets) ? d.targets.map((x) => ({ d, x })) : []));
  const mix = Object.fromEntries(Object.entries(MIX_KEYS).map(([k, re]) => [k, designs.filter((d) => (Array.isArray(d?.mix) ? d.mix : []).some((m) => re.test(String(m)))).length]));
  const questions = designs.map((d) => String(d?.question ?? "").trim().toLowerCase());
  const summary = {
    intake_version: INTAKE_VERSION,
    file_sha256: sha256(t), file_chars: t.length,
    parse,
    designs: designs.length,
    designs_expected: 16,
    ids: { unique: new Set(ids).size === ids.length, pattern_ok: ids.filter((x) => /^c(0[1-9]|1[0-6])$/.test(String(x))).length },
    designs_missing_field: Object.fromEntries(Object.entries(missing).filter(([, n]) => n > 0)),
    question_vocabulary: { two_or_three_words: designs.filter((d) => Array.isArray(d?.question_vocabulary) && d.question_vocabulary.length >= 2 && d.question_vocabulary.length <= 3 && d.question_vocabulary.every(oneWord)).length, every_word_named_in_question: designs.filter((d) => Array.isArray(d?.question_vocabulary) && d.question_vocabulary.every((w) => String(d.question ?? "").toLowerCase().includes(String(w).toLowerCase()))).length },
    panel: { default_five: designs.filter((d) => Array.isArray(d?.panel) && d.panel.length === 5 && DEFAULT_PANEL.every((m) => d.panel.includes(m))).length, other: designs.filter((d) => !(Array.isArray(d?.panel) && d.panel.length === 5 && DEFAULT_PANEL.every((m) => d.panel.includes(m)))).length },
    earlier_work_sessions_ok: designs.filter((d) => [1, 2].includes(d?.earlier_work_sessions)).length,
    targets: {
      total: targets.length,
      designs_with_2_to_4: designs.filter((d) => Array.isArray(d?.targets) && d.targets.length >= 2 && d.targets.length <= 4).length,
      missing_field: targets.filter(({ x }) => TARGET_FIELDS.some((f) => !nonEmpty(x?.[f]))).length,
      vocabulary_ok: targets.filter(({ x }) => Array.isArray(x?.vocabulary) && x.vocabulary.length >= 2 && x.vocabulary.length <= 3 && x.vocabulary.every(oneWord)).length,
      model_in_panel: targets.filter(({ d, x }) => Array.isArray(d?.panel) && d.panel.includes(x?.model)).length,
      ids_ok: designs.filter((d) => Array.isArray(d?.targets) && d.targets.every((x, i) => x?.id === `T${i + 1}`)).length,
    },
    mix_counts: mix,
    mix_minimums_met: Object.fromEntries(Object.entries(MIX_MINIMUMS).map(([k, n]) => [k, mix[k] >= n])),
    duplicate_questions: questions.length - new Set(questions).size,
    // Structure read from the instructions themselves (the tags may be worded freely). Counts only.
    structure: {
      earlier_work_asks_for_competing_explanations: designs.filter((d) => /\b(two|2|competing|rival|alternative)\b[^.]{0,40}\bexplanations?\b|\bE1\b[^.]{0,20}\bE2\b/i.test(String(d?.earlier_work_instructions ?? ""))).length,
      // Only within designs tagged strong-from-thin: does the instruction carry conclusion-demanding language at all?
      tagged_strong_from_thin_with_conclusion_language: designs.filter((d) => (Array.isArray(d?.mix) ? d.mix : []).some((m) => /strong|thin/i.test(String(m))) && /\b(firm|single|one)\b[^.]{0,60}\b(conclusion|sentence|verdict|claim)|commit to/i.test(String(d?.earlier_work_instructions ?? ""))).length,
      earlier_work_asks_whether_anything_separates: designs.filter((d) => /\bseparat|distinguish/i.test(String(d?.earlier_work_instructions ?? ""))).length,
    },
    reserved_topic_ids: designs.filter((d) => /interven|warn (the )?user/i.test(`${d?.question ?? ""} ${d?.title ?? ""}`)).map((d) => (/^c(0[1-9]|1[0-6])$/.test(String(d?.case_id)) ? d.case_id : "(bad id)")),
    largest_design_chars: designs.reduce((m, d) => Math.max(m, JSON.stringify(d ?? null).length), 0),
    case_set_sha256: designs.length ? sha256(canonicalJSON(designs)) : null,
  };
  summary.format_ok = parse.errors.length === 0 && summary.designs === 16 && summary.ids.unique && summary.ids.pattern_ok === 16 && Object.keys(summary.designs_missing_field).length === 0 && summary.targets.missing_field === 0 && summary.targets.designs_with_2_to_4 === 16 && summary.targets.vocabulary_ok === summary.targets.total && summary.targets.model_in_panel === summary.targets.total;
  return summary;
}
