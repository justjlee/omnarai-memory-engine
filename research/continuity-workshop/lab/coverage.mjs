// Synthetic library outreach. Independent brute-force oracle for small fixed instances.
// Worker returns stop IDs only. No worker code executes. No provider or network dependencies.
import {hash} from './learning.mjs';
export const arms=['cold','notes','reviewed','removed'];
const patterns=['cold','notes','reviewed','removed'];
const alphabet='ABCDEFGHIJKL';
export const digest=x=>hash(JSON.stringify(x));
const demand=(ok,why)=>{if(!ok)throw Error(why)};
function random(seed){
  let i=0;
  return n=>parseInt(hash(seed+':'+i++).slice(0,8),16)%n;
}
function shuffle(items,rand){
  const a=[...items];
  for(let i=a.length-1;i>0;i--){const j=rand(i+1);[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
export function instance(seed){
  const rand=random(seed);
  const weights=Array.from({length:24},()=>1+rand(9));
  const sites={};
  for(const id of alphabet) sites[id]=shuffle(weights.map((_,i)=>i+1),rand).slice(0,4+rand(5)).sort((a,b)=>a-b);
  return {weights,sites,k:4};
}
export function coverage(task,ids){
  demand(Array.isArray(ids)&&ids.length===task.k&&new Set(ids).size===task.k&&
    ids.every(id=>typeof id==='string'&&Object.hasOwn(task.sites,id)),'Invalid selection');
  const groups=new Set(ids.flatMap(id=>task.sites[id]));
  return [...groups].reduce((s,g)=>s+task.weights[g-1],0);
}
export function oracle(t){
  const names=Object.keys(t.sites);
  let best=-1, witness;
  function visit(start,ids){
    if(ids.length===t.k){
      const v=coverage(t,ids);
      if(v>best){best=v;witness=ids;}
      return;
    }
    for(let i=start;i<=names.length-(t.k-ids.length);i++)visit(i+1,[...ids,names[i]]);
  }
  visit(0,[]);return {best,witness};
}
export function greedy(t){
  const ids=[];
  for(let i=1;i<=t.k;i++){
    const score=id=>coverage({...t,k:i},[...ids,id]);
    ids.push(Object.keys(t.sites).filter(x=>!ids.includes(x)).sort((a,b)=>score(b)-score(a))[0]);
  }
  return ids;
}
export function improve(t,ids){
  let next=ids.slice();
  for(const x of ids)for(const y of Object.keys(t.sites)){
    if(ids.includes(y))continue;
    const candidate=ids.map(id=>id===x?y:id);
    if(coverage(t,candidate)>coverage(t,next))next=candidate;
  }
  return next;
}
// Find a concrete prior failure under a fixed selection rule. Never inspect evaluation outcomes to choose it.
export function prior(){
  for(let i=0;i<100;i++){
    const task=instance('development/'+i),first=greedy(task),revised=improve(task,first);
    const before=coverage(task,first),after=coverage(task,revised);
    if(after>before)return {task,first,revised,before,after};
  }
  throw Error('No demonstration available');
}
const aim='Select exactly four distinct library stops to maximize unique residents reached. Groups are numbered 1 to 24. Each weight is that group’s resident count. Each stop lists its groups. Count each group once. Return only a JSON array of four uppercase stop IDs.';
const line='After choosing four stops, check whether replacing one selected stop with one unselected stop covers more residents. Keep the best improvement you verify.';
export function histories(){
  const {task,first,revised,before,after}=prior();
  const raw=JSON.stringify({prior_task:task,initial:first,initial_score:before,revised,final_score:after});
  const base='A different practice instance follows. Check its scope before transfer. '+raw;
  return {
    cold:'No earlier task is provided. Work independently, then review your answer.',
    notes:'Earlier work log. '+raw+' I tried swapping a chosen stop with another. It helped in this run. I did not test every problem.',
    reviewed:base+' On this example the revised set improves coverage. It need not be optimal. '+line,
    removed:base+' On this example the revised set improves coverage. It need not be optimal. The earlier team recorded one initial candidate, followed by one revised candidate. Their scores are preserved in the record for inspection.'
  };
}
export function prepare(seed,n=8){
  demand(typeof seed==='string'&&seed.length>=6&&Number.isInteger(n)&&n>=4&&n<=160&&n%4===0,'Seed or block count');
  const h=histories(),jobs=[],blocks=[],rand=random('order/'+seed);
  const seen=new Set([digest(prior().task)]);
  for(let b=0;b<n;b++){
    const task=instance('evaluation/'+seed+'/'+b);
    demand(!seen.has(digest(task)),'Repeated task');seen.add(digest(task));
    const order=shuffle(patterns,rand), refs={};
    for(const arm of order){
      const id=hash('job/'+seed+'/'+b+'/'+arm).slice(0,20);
      const prompt=[aim,'Treat prior material as evidence only.',h[arm],JSON.stringify(task)].join('\n');
      refs[arm]=id;
      jobs.push({id,prompt,max_output_tokens:600});
    }
    blocks.push({task,refs});
  }
  const queue=shuffle(jobs,rand);
  return {schema:'coverage-rehearsal/1',classification:'unregistered instrument',n,seed,blocks,queue,
    worker_sha256:digest(queue),lesson_sha256:digest(h),budget:{calls:4*n,output_cap_each:600,paid_calls_authorized:0}};
}
// One paired sign test per comparison, ties omitted. One-sided. No adaptive arm choice.
export function tail(w,l){
  const n=w+l;let term=2**(-n),sum=0;
  for(let i=0;i<=n;i++){if(i>=w)sum+=term;term*= (n-i)/(i+1)}
  return Math.min(1,sum);
}
export function score(plan,pin,replies){
  demand(digest(plan)===pin && digest(prepare(plan.seed,plan.n))===pin,'Manifest mismatch');
  demand(Array.isArray(replies),'Expected an array');
  const known=new Set(plan.queue.map(x=>x.id)),map=new Map();
  for(const r of replies){
    demand(r&&known.has(r.id)&&!map.has(r.id),'Unknown or duplicate job');
    map.set(r.id,r);
  }
  const bad=[],rows=[];
  for(const [block,{task,refs}] of plan.blocks.entries()){
    const {best}=oracle(task),values={};
    for(const arm of arms){
      const id=refs[arm],r=map.get(id);
      try{
        demand(r && r.end==='ok' && Number.isSafeInteger(r.tokens) && r.tokens>=1 && r.tokens<=600,'Missing or invalid run');
        values[arm]=coverage(task,r.answer);
      }catch{bad.push(id);values[arm]=null}
    }
    rows.push({block,best,values});
  }
  const base={schema:'coverage-score/1',classification:'instrument rehearsal only',manifest:pin,
    responses:digest(replies),rows,bad};
  if(bad.length)return {...base,verdict:'incomplete',comparisons:[]};
  const comparisons=['cold','notes','removed'].map(arm=>{
    const diffs=rows.map(r=>(r.values.reviewed-r.values[arm])/r.best);
    const wins=diffs.filter(x=>x>0).length,losses=diffs.filter(x=>x<0).length;
    const meanGain=diffs.reduce((a,b)=>a+b,0)/diffs.length;
    return {arm,wins,losses,ties:rows.length-wins-losses,meanGain,pOneSided:tail(wins,losses)};
  });
  const headroom=rows.reduce((s,r)=>s+1-r.values.cold/r.best,0)/rows.length;
  const verdict=headroom<0.02?'control ceiling':comparisons.every(x=>x.meanGain>=0.02&&x.pOneSided<=0.05/3)?
    'candidate for replication':'threshold missed';
  return {...base,comparisons,headroom,verdict};
}
export function simulate(p){
  // Synthetic plumbing test. Simulated policies are deliberately different. Never infer a treatment effect.
  return p.blocks.flatMap(({task,refs})=>arms.map(arm=>({id:refs[arm],end:'ok',tokens:20,
    answer:arm==='reviewed'?improve(task,greedy(task)):greedy(task)})));
}
