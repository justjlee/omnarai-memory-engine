// Re-projections from immutable public artifacts. Output is a proposed design review.
// Never modifies the official receipt, study, claims, milestone or work queue.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const hash = x => createHash('sha256').update(x).digest('hex');
const pins={
  correction:{file:'correction-score.json',sha256:'4982c94f1f4aad7d78208fae26c9fbc428b51c855220e92062e98ca78990bdf0',
    url:'https://github.com/justjlee/omnarai-memory-engine/blob/cd32c388652d34c8bffaeb474e4d8825ffcc962e/research/open-work/correction-relay/released-run-001/score.json'},
  freshness:{file:'freshness-results.json',sha256:'63852fb6d8cac50ef41c5319efb9e32b6b4695fa0ba87d01c76fd1f25f58df7c',
    url:'https://github.com/justjlee/omnarai-memory-engine/blob/8813f5386b9ca7fbd8ec4fca55881887fc77cbc4/analysis/freshness-001/run-2/results.json'}
};
export function derive(load=path=>readFileSync(new URL('../examples/'+path,import.meta.url))){
  const read=p=>{
    const bytes=load(p.file);
    if(hash(bytes)!==p.sha256)throw Error('Source changed. Review the lesson again before reuse.');
    return JSON.parse(bytes);
  };
  const a=read(pins.correction), b=read(pins.freshness);
  const arms=['neutral','correction'].map(arm=>{
    const rows=a.relays.filter(r=>r.arm===arm);
    const cases=rows.flatMap(r=>Object.values(r.outcomes));
    return {arm,relays:rows.length,answers:cases.length,correct:cases.filter(c=>c.outcome==='correct').length,
      repeated:rows.filter(r=>r.flag_rate1).length,overcorrected:rows.filter(r=>r.flag_rate2).length};
  });
  const old=b.cells.filter(r=>r.comparison==='F:old_vs_placebo').map(c=>({tier:c.tier,better:c.firstQs,worse:c.secondQs,ties:c.tiedQs,verdict:c.verdict}));
  const newer=b.cells.filter(r=>r.comparison==='F:new_vs_old').map(c=>({tier:c.tier,verdict:c.verdict}));
  if(a.dry_run || !b.complete || !old.length || arms.some(x=>!x.answers))throw Error('Cannot project');
  return {schema:'method-notes/1',authority:'Suggested design checks only. Never evidence of approval.',
    notes:[
      {id:'control-headroom',source:pins.correction,observed:{verdict:a.verdict,arms,required_cut_pp:a.differences_pp.t1_pp},
        when:'Testing whether extra information reduces errors.',limit:'The rulebook was available to both arms. The study cannot determine whether a different task benefits.',
        action:'Use disjoint calibration cases. If the control has no errors or too few to clear the proposed margin, stop before the main study.',
        check:'calibration'},
      {id:'separate-age',source:pins.freshness,observed:{old,newer},
        when:'Comparing archived with newly elicited answers.',limit:'On this sample, 30-day-old answers helped. The newer-versus-older comparison was inconclusive.',
        action:'Keep a self-review control and an archived-answer control. Pin model IDs, prompts, question set, sampling and dates. Do not infer a unique cause from answer replacement.',
        check:'archivedControl'}
    ]};
}
// Select by explicit applicability. An absence of matches is an invitation to review.
export function assess(plan,notes=derive().notes){
  if(!Array.isArray(plan?.applies)||!Array.isArray(plan?.checks))throw Error('Missing design input');
  const applicable=notes.filter(n=>plan.applies.includes(n.id));
  const unknown=plan.applies.filter(k=>!notes.some(n=>n.id===k));
  const rows=applicable.map(n=>{
    const checks=plan.checks.filter(c=>c.key===n.check);
    const ok=checks.length===1 && checks[0].source===n.source.sha256 && checks[0].test?.trim().length>8;
    return {id:n.id,linked:ok,inspect:ok?checks[0].test:n.action};
  });
  return {unknown,rows,route:!rows.length||unknown.length||rows.some(x=>!x.linked)?'review gaps':'independent review',
    meaning:'Checks the presence of proposed design links only. No semantic judgment, admission, spend or execution authority.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const methods=derive();
  console.log(JSON.stringify(process.argv[2]?assess(JSON.parse(readFileSync(process.argv[2])),methods.notes):methods,null,2));
}
