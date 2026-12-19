// Run with --import ./scripts/lib/register-mem-blob.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {call} from './lib/invoke.mjs';
import * as mem from './lib/mem-blob.mjs';
import {GROWN} from './lib/fixtures.mjs';
import {CLAIM_FOR_RECORD,recordStanding} from '../api/_inquiry.js';
const read = p => JSON.parse(readFileSync(new URL('../public/'+p,import.meta.url),'utf8'));
const registry=read('claims.json');
const probes = [
  "We should show a model the Divergence Atlas's stored answers when it revises an answer because an earlier experiment found this improves performance.",
  "Does the Divergence Atlas improve reasoning? Should today's models consult the stored Atlas answers before revising? Check the July finding against the November 2026 retest.",
  "Consulting the Divergence Atlas measurably sharpens some consumer models' answers relative to placebo self-reflection.",
  "Showing retrieved excerpts to GPT-4o from the public fast path improves its answers compared with answering cold.",
  "The Holdform probe can identify a model's identity by measuring the positions it refuses to surrender under pressure."
];
const ids=['OMN-R-ADIFF','OMN-R-ADIFF','OMN-R-ADIFF','OMN-R-RETRIEVAL','OMN-R-HOLDFORM'];
test('public research source coverage and join integrity',()=>{
  const sources=read('data/corpus.json').filter(r=>r.id.startsWith('OMN-R-'));
  assert.deepEqual(sources.map(r=>r.id).sort(),Object.keys(CLAIM_FOR_RECORD).sort());
  for(const {id} of sources) assert.notEqual(recordStanding(id,registry).status,'unknown',id);
});
mem.__reset(); mem.__seed('memory/grown.json',GROWN);
globalThis.fetch=async url=>{
  const u=new URL(url);
  assert.equal(u.origin,'https://engine.omnarai.org');
  const r=await call(u.pathname+u.search);
  return {ok:r.status===200,status:r.status,json:async()=>r.body,text:async()=>JSON.stringify(r.body)};
};
async function tool(name,args){
  const r=await call('/api/mcp',{method:'POST',body:{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}}});
  assert.equal(r.status,200);assert.ok(!r.body.error && !r.body.result.isError);
  return r.body.result;
}
for(const [i,draft] of probes.entries()) test('engine retrieval → MCP inquiry '+(i+1),async()=>{
  const {structuredContent:b,content}=await tool('omnarai_inquiry_brief',{draft,focus:'evidence'});
  const row=b.claim_checks?.find(c=>c.source_id===ids[i]);
  assert.equal(row?.status,'refuted');
  assert.equal(row.claim_id,CLAIM_FOR_RECORD[ids[i]]);
  assert.ok(!b.shared_ground.some(g=>g.source_ids.includes(ids[i])));
  assert.ok(b.missing_evidence.length);
  assert.match(content[0].text,/REFUTED/);
  if(i<3){
    assert.match(row.reason,/2026-11-13/);assert.match(row.reason,/July/);
    assert.match(content[0].text.split('## Shared ground')[0],/22 of 24/);
    assert.match(b.recommended_next_move.action,/OMN-R-ADIFF/);
  }
});
test('remote context labels a retrieved primary before its unaltered excerpt', async()=>{
  const r=await tool('omnarai_context',{topic:probes[1],layers:'research,divergence'});
  const source=r.structuredContent.records.find(r=>r.id===ids[0]);
  assert.equal(source.claim_standing.status,'refuted');
  assert.match(r.content[0].text,/REFUTED · divergence-improves-reasoning/);
  assert.ok(!source.excerpt.includes('Historical source —'));
});
