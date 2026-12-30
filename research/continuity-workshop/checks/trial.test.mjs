import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepare,simulate,digest,oracle,coverage,greedy,score,instance,prior,tail} from '../lab/coverage.mjs';
import {derive,assess} from '../lab/learning.mjs';
const read=p=>JSON.parse(readFileSync(new URL('../examples/'+p,import.meta.url)));
const p=prepare('offline-demo'),pin=digest(p),rows=simulate(p);
test('public score and study bytes reproduce both method notes',()=>{
  const d=derive();assert.deepEqual(d,read('method-notes.json'));
  assert.deepEqual(d.notes[0].observed.arms.map(a=>[a.relays,a.answers,a.correct]),[[12,192,192],[12,192,192]]);
  assert.deepEqual(d.notes[1].observed.old.map(x=>x.better),[21,20]);
  assert.throws(()=>derive(()=>Buffer.from('modified')));
});
test('method checklist rejects missing and stale evidence links',()=>{
  const plan=read('next-design.json');
  assert.equal(assess(plan).route,'independent review');
  plan.checks[0].source='stale';assert.equal(assess(plan).route,'review gaps');
  assert.equal(assess({applies:[],checks:[]}).route,'review gaps');
  assert.equal(assess({applies:['unreviewed'],checks:[]}).route,'review gaps');
});
test('prior example is a checked improvement and distinct from evaluation tasks',()=>{
  const a=prior();
  assert.ok(a.after>a.before);
  assert.equal(coverage(a.task,a.first),a.before);assert.equal(coverage(a.task,a.revised),a.after);
  assert.ok(p.blocks.every(b=>digest(b.task)!==digest(a.task)));
});
test('enumeration equals independently calculated tiny example; no duplicated household credit',()=>{
  const t={weights:[3,4,7,2],sites:{A:[1,2],B:[2,3],C:[4]},k:2};
  assert.equal(coverage(t,['A','B']),14);assert.equal(oracle(t).best,14);
  assert.throws(()=>coverage(t,['A','A']));assert.throws(()=>coverage(t,['A','outside']));
});
test('independent bitset enumeration agrees on the whole simulated sample',()=>{
  for(const b of p.blocks){
    const {weights,sites}=b.task, masks=Object.values(sites).map(ids=>ids.reduce((n,i)=>n|(1<<(i-1)),0));
    let max=0;
    for(let i=0;i<4096;i++){
      if(i.toString(2).split('1').length!==5)continue;
      const mask=masks.reduce((n,m,j)=>i&(1<<j)?n|m:n,0);
      max=Math.max(max,weights.reduce((s,w,j)=>s+((mask&(1<<j))?w:0),0));
    }
    assert.equal(max,oracle(b.task).best);
  }
});
test('assignments are deterministic, paired, opaque and balanced',()=>{
  assert.deepEqual(prepare('offline-demo'),p);assert.notEqual(digest(prepare('other-seed')),pin);
  assert.equal(p.queue.length,32);assert.equal(new Set(p.queue.map(j=>j.id)).size,32);
  for(const j of p.queue){assert.deepEqual(Object.keys(j),['id','prompt','max_output_tokens']);assert.doesNotMatch(j.prompt,/witness|operator.json|optimal_score/)}
  assert.throws(()=>prepare('short'));assert.throws(()=>prepare('adequate',5));
});
test('changes, omissions, refusals, malformed output, cap breaches and duplicates fail closed',()=>{
  assert.throws(()=>score({...p,seed:'other'},pin,rows));assert.throws(()=>score(p,pin,[...rows,rows[0]]));
  assert.throws(()=>score(p,pin,[{id:'alien'}]));
  for(const bad of [rows.slice(1),...[{end:'refused'},{tokens:601},{answer:['A','A','B','C']},{answer:null}].map(b=>[{...rows[0],...b},...rows.slice(1)])]){
    const r=score(p,pin,bad);assert.equal(r.verdict,'incomplete');assert.deepEqual(r.comparisons,[]);
  }
});
test('one-sided tail counts independent task wins and excludes ties',()=>{
  assert.equal(tail(5,0),1/32);assert.equal(tail(0,0),1);assert.equal(tail(0,5),1);assert.equal(tail(2,2),11/16);
  assert.equal(score(p,pin,rows).classification,'instrument rehearsal only');
});
test('a perfect control triggers a ceiling warning; no differential success from all ties',()=>{
  const replies=p.blocks.flatMap(b=>Object.values(b.refs).map(id=>({id,end:'ok',tokens:11,answer:oracle(b.task).witness})));
  const r=score(p,pin,replies);assert.equal(r.verdict,'control ceiling');
  assert.ok(r.comparisons.every(x=>x.ties===p.n&&x.pOneSided===1));
});
test('the simulation is reproducible and honestly misses its threshold',()=>{
  const f=read('simulated-report.json');
  assert.deepEqual(score(p,pin,rows),f.score);assert.equal(f.score.verdict,'threshold missed');
  assert.equal(greedy(instance('sample')).length,4);
});
test('strong artificial signal exercises the replication branch',()=>{
  const weak=b=>Object.keys(b.task.sites).slice(0,4);
  const replies=p.blocks.flatMap(b=>Object.entries(b.refs).map(([arm,id])=>({id,end:'ok',tokens:20,answer:arm==='reviewed'?oracle(b.task).witness:weak(b)})));
  assert.equal(score(p,pin,replies).verdict,'candidate for replication');
});
