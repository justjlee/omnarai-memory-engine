// Usage: node --env-file=<env> scripts/provider-balance-check.mjs deepseek=<worst USD> [openai=<USD> ...]
// Exit 0: may start. Exit 1: a provider cannot cover its worst case (do not start the run). Exit 2: bad arguments.
import { checkBalances } from "./lib/provider-balance.mjs";
const need = {};
for (const a of process.argv.slice(2)) {
  const m = /^([a-z]+)=([0-9.]+)$/.exec(a);
  if (!m) { console.error(`bad argument ${a}: give provider=<worst-case USD>`); process.exit(2); }
  need[m[1]] = Number(m[2]);
}
if (!Object.keys(need).length) { console.error("give at least one provider=<worst-case USD>"); process.exit(2); }
const clean = (v) => (v || "").replace(/\\n$/, "").trim();
const res = await checkBalances(need, { deepseek: clean(process.env.DEEPSEEK_API_KEY) });
for (const r of res.rows) console.log(`${r.provider}: ${r.state}${r.balance_usd != null ? ` balance $${r.balance_usd}` : ""}, worst case $${r.worst_case_usd} → ${r.enough === null ? "UNKNOWN (check by hand)" : r.enough ? "enough" : "NOT ENOUGH"}`);
console.log(res.may_start ? "MAY START" : `DO NOT START: ${res.blocking.join(", ")} cannot cover the worst case`);
process.exit(res.may_start ? 0 : 1);
