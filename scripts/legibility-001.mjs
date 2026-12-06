#!/usr/bin/env node
// Legibility 001 harness — PRACTICE MODE ONLY (DRAFT, not registered). No model call, no network, no spend.
//
//   node scripts/legibility-001.mjs --practice                  # mock receivers on the synthetic practice site
//   node scripts/legibility-001.mjs --practice --budget 4       # smaller call budget (shows a "buried" miss)
//   node scripts/legibility-001.mjs --project                   # cost projection for the real study
//
// There is deliberately NO live mode in this file. A live receiver adapter is written only after the design is
// registered, two outside reviewers accept it, and the sealed key's hash is in the registration commit
// (docs/legibility-001/PREREGISTRATION.draft.md §7).
import { readFileSync } from "node:fs";
import { scoreRun, perFamily, projectRunCost, projectStudyCost, validateKey, RUN_SCHEMA } from "./lib/legibility-core.mjs";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };

if (flag("--live")) {
  console.error("Legibility 001 is a DRAFT: not registered, no sealed key, no outside reviews. There is no live mode.");
  process.exit(2);
}

// A mock receiver: reads pages breadth-first from the start URL, following links it sees, up to its call budget, then
// answers each item with the first sentence that mentions the item's probe word. It is deliberately dumb: it exists to
// exercise the plumbing (calls, bytes, answers, scoring, miss codes), not to estimate how a real model would do.
export function mockReceiver(site, items, { family, budget = 8, order = "breadth" } = {}) {
  const calls = [], seen = new Set(), queue = [site.start];
  while (queue.length && calls.length < budget) {
    const url = order === "reverse" && calls.length ? queue.pop() : queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    const text = site.pages[url];
    calls.push({ url, status: text == null ? 404 : 200, chars: text ? text.length : 0 });
    if (!text) continue;
    for (const m of text.matchAll(/\/[a-z/]+/g)) { const next = new URL(m[0], site.start).href; if (!seen.has(next) && site.pages[next]) queue.push(next); }
  }
  const read = calls.filter((c) => c.status === 200).map((c) => ({ url: c.url, text: site.pages[c.url] }));
  const answers = items.map((it) => {
    for (const p of read) {
      const probe = new RegExp("\\b" + it.probe.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i");
      const sentence = p.text.split(/(?<=\.)\s+(?=[A-Z])/).find((s) => probe.test(s));
      if (sentence) return { item_id: it.id, answer: sentence, cited: [p.url] };
    }
    return { item_id: it.id, answer: "not found", said_not_found: true, cited: [] };
  });
  return { schema: RUN_SCHEMA, mode: "practice", receiver: `mock-${family}`, family, origin: "automated-test", calls, answers };
}

if (flag("--practice") || flag("--project")) {
  const site = JSON.parse(readFileSync(new URL("./fixtures/legibility-practice/site.json", import.meta.url), "utf-8"));
  const key = JSON.parse(readFileSync(new URL("./fixtures/legibility-practice/practice-key.json", import.meta.url), "utf-8"));
  const items = key.items;
  const problems = validateKey(key, items);
  if (problems.length) { console.error("practice key invalid:", problems); process.exit(1); }
  const budget = Number(opt("--budget", 8));
  const runs = ["family-a", "family-b"].map((family, i) => mockReceiver(site, items, { family, budget, order: i ? "reverse" : "breadth" }));
  const scored = runs.map((r) => scoreRun(items, key, r));
  if (flag("--practice")) {
    console.log(`PRACTICE MODE · synthetic site · ${items.length} items · call budget ${budget} · no model call, $0`);
    for (const s of scored) {
      console.log(`\n${s.receiver}: ${s.tally.correct}/${s.n} correct (share ${s.share_correct})  correct ${s.tally.correct} · buried ${s.tally.buried} · missing ${s.tally.missing} · misleading ${s.tally.misleading}`);
      for (const m of s.misses) console.log(`  ${m.item_id} ${m.code.padEnd(10)} should have come from ${m.should_have_come_from ?? "(no public surface)"} — ${m.why}`);
    }
    console.log("\nper family:", JSON.stringify(perFamily(scored)));
  }
  if (flag("--project")) {
    // The real study: receivers read the live public surface with a fixed budget. Size one run from the measured
    // orientation rehearsals (one orient call cut at 16,000 characters) plus up to 11 further page reads of up to
    // 16,000 characters each, with every turn re-sending the growing context.
    // Prices: the repository documents list prices only for three receivers (research/inheritance-001/pilot/
    // PILOT-003-BUDGET.md: claude-sonnet-5-5 and gpt-6.1-sol $2/$10, gemini-4-carbon $4/$20 per million tokens).
    // Grok and DeepSeek have no documented price here, so they are charged at the conservative $15/$60. Re-verify
    // every price on the provider pages before registration.
    const LIST = { claude: [2, 10], gpt: [2, 10], gemini: [4, 20], grok: [15, 60], deepseek: [15, 60] };
    const designs = [
      { name: "full (12 calls × 16,000 chars)", calls: 12, chars: 16000 },
      { name: "lean (8 calls × 12,000 chars)", calls: 8, chars: 12000 },
    ];
    console.log("PROJECTION · 5 families × 2 runs × 2 phases (before and after The Record) = 20 receiver runs · scoring $0 (string match, no judge)");
    for (const d of designs) {
      const run = { calls: Array.from({ length: d.calls }, () => ({ chars: d.chars })) };
      const per = projectRunCost(run);
      const conservative = projectStudyCost(per.usd, { families: 5, runsPerFamily: 2, phases: 2 });
      const list = Object.values(LIST).reduce((sum, [i, o]) => sum + 2 * 2 * (per.input_tokens * i + per.output_tokens * o) / 1e6, 0);
      console.log(`\n${d.name}: one run ~${per.input_tokens.toLocaleString()} input + ~${per.output_tokens.toLocaleString()} output tokens`);
      console.log(`  all at the conservative $15/$60: ~$${conservative.usd}`);
      console.log(`  at documented list prices (Grok, DeepSeek still conservative): ~$${list.toFixed(2)} · cap with 50% headroom: $${Math.ceil(list * 1.5)}`);
    }
  }
} else {
  console.log("usage: node scripts/legibility-001.mjs --practice [--budget N] | --project [--calls N --chars N]");
}
