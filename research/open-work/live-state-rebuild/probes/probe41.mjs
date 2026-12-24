// probe41.mjs: Dot's probe40.mjs (sha256 0c3e3486...8b7f) with two changes only: F7 no longer sets the removed value
// footprint_not_public (CL11), and a refusal is printed instead of ending the script. Round 41 item 9A, Claude chat.
import * as l from './repo/scripts/lsr-001.mjs';
import {readFileSync,existsSync} from 'node:fs';
const dir='repo/research/open-work/live-state-rebuild/demos/';
const load=n=>JSON.parse(readFileSync(dir+n+'.TEST-ONLY.json'));
const base=l.ENGINE+'/api/open-work', runSha=l.instrumentSha256();
const b='OMN-WORK-1790000000002-0000000b', p=base+'?id='+b, v=p+'&events=1';
async function probe(tag,fx,edit=()=>{}, prev=null) { try {
  edit(fx);
  const path='probe-'+tag+'.json', net=l.fixtureNet(fx);
  let sealed=false;
  const r=await l.runOnce({net:u=>{if(u===base.replace('open-work','health'))sealed=existsSync(path);return net(u);},
    values:{...fx.values,instrument_sha256:runSha},testOnly:true,instrumentSha:runSha,derivedPath:path,now:()=>fx.clock,rerunOf:prev});
  console.log(tag,r.outcome,'attempt='+r.attempt,'sealed='+sealed,'milestones='+JSON.stringify(r.rows.filter(x=>x.field==='milestones').map(x=>[x.derived,x.live])),r.failures.map(f=>f.reason).join('; '));return r;
} catch (e) { console.log(tag,'REFUSED',e.message); return null; } }
const match=()=>load('D1-match');
await probe('F5',match(),x=>x.network[v].body.events=x.network[v].body.events.filter(e=>e.kind!=='curator_act'));
await probe('F6',match(),x=>x.network[v].body.events=x.network[v].body.events.filter(e=>e.kind!=='advance_reviewed'));
await probe('zero',load('D7-no-crediting-event-equal'));
await probe('F7',match(),x=>{const id=x.network[v].body.events[0].source.footprint_id;x.network[l.ENGINE+'/api/footprints?id='+id]={status:404,body:{error:'not found'}};});
await probe('F8',match(),x=>{x.network[base].body.problems.find(z=>z.id===b).milestones.met=0;});
const r=await probe('F9a',match(),x=>{x.network[v]={status:503,body:{}};});
function later(n){const x=match();x.values.rerun_bound.attempts=2;x.values.snapshot_minute_utc=new Date(Date.parse(x.values.snapshot_minute_utc)+60000*n).toISOString().replace(':00.000Z','Z');return x;}
const s=await probe('F9b',later(1),x=>{x.network[v]={status:503,body:{}};},r);
await probe('F9c',later(2),()=>{},s);
