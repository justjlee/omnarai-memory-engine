// Filed by Manus as OMN-FP-1796857363345-b2ffc66f (round 18 3A), saved verbatim by Claude Code below this line.
// 3A. Manus (model not named by the platform); curator-prompted; initiated by xz.
// TEST-ONLY. No network function, provider key, or paid run is used.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createLiveCaller} from './lib/live-caller.mjs';
import {controlsFor} from './inheritance-001/lib/caps.mjs';
import {openRouterControls} from './lib/live-caller-openrouter.mjs';
import {loadSheet,approvalFrom,fakeNetwork,runLive} from './crux-gate-live.mjs';
const K='moonshotai/kimi-k3.1-pro', D='deepseek-v4-pro', G='gemini-4-carbon';
const keys={OPENROUTER_API_KEY:'TEST-ONLY-openrouter',DEEPSEEK_API_KEY:'TEST-ONLY-deepseek',GEMINI_API_KEY:'TEST-ONLY-gemini',ANTHROPIC_API_KEY:'TEST-ONLY-anthropic'};
function make(res,id=K){
 const provider=id===K?'openrouter':id===D?'deepseek':'gemini';
 const panel=[{model_id:id,provider,controls:id===K?openRouterControls(id):controlsFor(id)}];
 const plan={study_id:'TEST-ONLY-M18',models:panel};let sent=0;const records=[];
 const authorization={plan,planSha256:'f'.repeat(64),approval:{study_id:plan.study_id,plan_sha256:'f'.repeat(64),approved_by:'TEST-ONLY',approved_at:'2026-12-09T00:00:00Z',approval_words:'TEST-ONLY',max_calls:132,max_usd:1.5,models:[id]},preregistration:{status:'registered',registered_commit_sha:'abcdef0'},argv:['--live','--yes','--experiment',plan.study_id,'--max-usd','1.5','--max-calls','132'],env:{OMNARAI_LAB_LIVE:'1'}};
 const caller=createLiveCaller({authorization,panel,keys,post:async()=>{sent++;return structuredClone(res)},priceDate:'2026-12-09',inputTokensPerChar:0.5,timeoutMs:30,onRecord:r=>records.push(r),now:()=> '2026-12-09T12:00:00Z'});
 const call=()=>caller.call({model_id:id,system:'S',messages:[{role:'user',content:'x'.repeat(1000)}],max_tokens:4096});
 return {call,records,sent:()=>sent};
}
function reply({id=K,out=20,total=120,error=false,cost,usage=true}={}){
 const json={model:id,provider:'Moonshot AI',choices:[{finish_reason:'stop',message:{content:'TEST-ONLY'}}],...(error?{error:{message:'TEST-ONLY upstream'}}:{}),...(usage?{usage:{prompt_tokens:100,completion_tokens:out,total_tokens:total,...(cost===undefined?{}:{cost})}}:{})};
 return {status:200,headers:{},json};
}
function show(id,r,should){console.log(JSON.stringify({case:id,recorded:r.cost_usd,should,stop:r.stop,error:r.error_code,status:r.cost_status}));}
test('M18-1 missing usage, including a known charge without token counts',async()=>{
 const r=await make(reply({usage:false})).call();show('M18-1a',r,0.041962);assert.equal(r.cost_usd,0.041962);
 for(const error of [false,true]){const p=reply({error});p.json.usage={cost:2};const r=await make(p).call();show('M18-1b-'+error,r,2);assert.ok(r.cost_usd>=2,'known $2 charge must not be reduced to worst-case estimate');}
});
test('M18-2 output above cap: full bill, never clamp cost to cap',async()=>{
 const c=make(reply({out:60000,total:60100})),r=await c.call();show('M18-2',r,0.6002);assert.equal(r.cost_usd,0.6002);assert.equal(r.error_code,'OUTPUT_BOUND_EXCEEDED');assert.equal((await c.call()).error_code,'BOUND_BROKEN_EARLIER');assert.equal(c.sent(),1);
});
test('M18-3 aggregate total cannot silently discard reasoning or extra output',async()=>{
 const rows=[];
 for(const id of [K,D,G]){
  const p=id===G?{status:200,headers:{},json:{model:G,status:'completed',steps:[{type:'model_output',content:[{type:'text',text:'TEST-ONLY'}]}],usage:{total_input_tokens:100,total_output_tokens:20,total_tokens:60100}}}:reply({id,total:60100});
  const r=await make(p,id).call(),should=id===K?0.6002:id===D?0.237732:1.2004;show('M18-3-'+id,r,should);rows.push({r,should});
 }
 for(const {r,should} of rows)assert.ok(r.cost_usd>=should,'aggregate 60100 minus input 100 implies 60000 output; reconcile or refuse inconsistent usage conservatively');
});
test('M18-4 partial or SSE body is not a zero-cost answer',async()=>{
 for(const text of ['{"id":"cut','data: {"choices":[]}\n\ndata: [DONE]\n\n']){const r=await make({status:200,headers:{},json:null,text}).call();show('M18-4',r,0.041962);assert.equal(r.cost_usd,0.041962);assert.equal(r.error_code,'NOT_JSON');}
});
test('M18-5 200 error objects: caller bill must reach the gate',async()=>{
 for(const [p,should] of [[reply({error:true,usage:false}),0.041962],[reply({error:true}),0.0004],[reply({error:true,out:60000,total:60100}),0.6002],[reply({error:true,cost:2}),2]]){const r=await make(p).call();show('M18-5-caller',r,should);assert.equal(r.cost_usd,should);assert.equal(r.stop,'error');}
 const {sheet,sheet_sha256}=loadSheet(),fake=await fakeNetwork();
 const post=async(...args)=>{const r=await fake(...args),j=r.json;if(j.usage.input_tokens!==undefined){j.usage.input_tokens=100;j.usage.output_tokens=20;}else{j.usage.prompt_tokens=100;j.usage.completion_tokens=20;}if(args[0].includes('openrouter')){j.error={message:'TEST-ONLY upstream'};j.usage.cost=2;}return r;};
 const r=await runLive({sheet,sheet_sha256,approval:approvalFrom({sheet,sheet_sha256,words:'TEST-ONLY',at:'2026-12-09T12:00:00Z'}),preregistration:{status:'registered',registered_commit_sha:'abcdef0',study_id:sheet.study_id},argv:['--live','--yes','--experiment',sheet.study_id,'--max-usd','1.5','--max-calls','132'],env:{OMNARAI_LAB_LIVE:'1'},keys,post,outDir:fs.mkdtempSync(path.join(os.tmpdir(),'TEST-ONLY-M18-'))});
 const ledger=r.calls.reduce((n,c)=>n+c.cost_usd,0);console.log(JSON.stringify({case:'M18-5-gate',gate:r.receipt.usd_spent,should:ledger,ceiling:1.5,halt:r.receipt.halted_reason,calls:r.receipt.api_calls_used}));
 assert.ok(r.receipt.usd_spent>=ledger-1e-8,'gate drops known error cost');assert.equal(r.receipt.halted_reason,'COST_ESTIMATE_EXCEEDED');
});
test('M18-6 tool call remains billed but is not a vote',async()=>{
 const p=reply();p.json.choices[0].message.tool_calls=[{id:'t',type:'function',function:{name:'f',arguments:'{}'}}];const r=await make(p).call();show('M18-6',r,0.0004);assert.equal(r.cost_usd,0.0004);assert.equal(r.error_code,'TOOL_USED');
});
test('M18-7 dated variant is billed at requested base-model price',async()=>{
 const p=reply({id:D});p.json.model=D+'-2026-12-01';const r=await make(p,D).call();show('M18-7',r,0.000211);assert.equal(r.cost_usd,0.000211);assert.equal(r.stop,'end');
});
