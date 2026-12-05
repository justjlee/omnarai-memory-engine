// Post-hoc validity check (NOT in the preregistration; added after the run). Run from the repo root.
import fs from "node:fs";
const rd=(f)=>fs.readFileSync(f,"utf8").trim().split("\n").map(JSON.parse);
const qs=JSON.parse(fs.readFileSync("docs/utility-v2/questions-B.json","utf8")).questions;
const optionsOf=(item)=>{const b=item.includes("): ")?item.slice(item.lastIndexOf("): ")+3):item.slice(item.indexOf(": ")+2);return b.replace(/\?\s*$/,"").split(/,\s*(?:or\s+)?|\s+or\s+/).map(s=>s.trim()).filter(Boolean);};
const O=Object.fromEntries(qs.map(q=>[q.id,optionsOf(q.item)]));
const texts={};
for(const c of rd("analysis/utility-v2/run/consumers-B.jsonl")) for(const a of ["original","placebo","treatment"]) texts[`consumer|${c.qid}|${c.model_id}|${a}`]=c[a];
for(const e of rd("analysis/utility-v2/run/elicitation-B.jsonl")) texts[`peer|${e.qid}|${e.model_id}`]=e.text||"";
let n=0,agree=0,pos1=0; const conf={};
for(const r of rd("analysis/claude-harm-checks-001/labels.jsonl")){
  const t=texts[r.key]||""; const first=t.split("\n").find(l=>l.trim())||"";
  const opts=O[r.qid]; if(opts.some(o=>["Yes","No","None"].includes(o))) continue; // too ambiguous for word match
  const hits=opts.filter(o=>new RegExp(`\\b${o.replace(/[.*+?^${}()|[\]\\/]/g,"\\$&")}\\b`,"i").test(first));
  // "Non-humean" contains "humean": prefer the longest matching option when one contains another
  const uniq=hits.filter(h=>!hits.some(o=>o!==h&&o.toLowerCase().includes(h.toLowerCase())));
  if(uniq.length!==1) continue;
  n++; if(r.label===uniq[0]) agree++; if(r.label===opts[0]) pos1++;
}
console.log({reference_items:n, classifier_agrees:agree, agreement:(agree/n).toFixed(2), classifier_said_option1:pos1});
