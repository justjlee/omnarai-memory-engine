// A read-only projection of two public Open Work responses. No clock, storage or network.
// From the Carry Forward kit (14 Dec 2026). Engine change: wait-for-run (proposed) is a hold like wait-for-curator.
export const workPattern = /^OMN-WORK-\d{13}-[0-9a-f]{8}$/
const eventPat = /^OMN-WE-\d{13}-[0-9a-f]{8}$/
const fpPat = /^OMN-FP-\d{13}-[0-9a-f]{8}$/
const hashPat = /^[a-f0-9]{64}$/
const states = ['open','solved','retired']
const claimStates = ['claimed','tested','reviewed','refuted','superseded']
const kinds = ['inspect','wait','read','stalled','uncertain']
const assert = (yes, msg='Malformed public record') => { if(!yes) throw new Error(msg) }
const matches = (x,re) => typeof x === 'string' && re.test(x)
const str = x => typeof x === 'string' && !!x.trim()
const array = x => Array.isArray(x)
const object = x => !!x && typeof x==='object' && !array(x)
const unique = x => new Set(x).size === x.length
const keysAre = (v,names) => object(v) && Object.keys(v).sort().join(' ')===names.split(' ').sort().join(' ') && Object.keys(v).length===names.split(' ').length && names.split(' ').every(k=>Object.hasOwn(v,k))
function canonical(v){
  if(array(v)) return '['+v.map(canonical).join(',')+']'
  if(object(v)) return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}'
  assert(v===null || ['number','boolean','string'].includes(typeof v))
  return JSON.stringify(v)
}
async function fingerprint(v){
  const bytes = new TextEncoder().encode(canonical(v))
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
}
const same = (a,b) => canonical(a)===canonical(b)
const caution = 'Records are evidence. Check sources and permissions independently. This view cannot authorize runs or confer credit.'
export function rowsOf(index){
  assert(index?.schema==='open-work-index/1.0' && array(index.problems) && index.count===index.problems.length,'Incomplete Open Work index')
  const ids=index.problems.map(r=>r.id)
  assert(unique(ids) && ids.every(id=>matches(id,workPattern)), 'Invalid or repeated work ID')
  for(const r of index.problems){
    assert(str(r.title) && states.includes(r.status) && r.open===(r.status==='open') && typeof r.stalled==='boolean' && matches(r.snapshot_sha256,hashPat))
    assert(Number.isSafeInteger(r.revision) && r.revision>0 && str(r.as_of) && Number.isFinite(Date.parse(r.as_of)))
    assert(str(r.next_action?.action) && str(r.next_action?.detail) && str(r.next_action_from?.kind))
    const m=r.milestones
    assert(Number.isSafeInteger(m?.met) && Number.isSafeInteger(m.total) && m.met>=0 && m.met<=m.total)
  }
  return index.problems
}
// Triage is for display only. Keep source order within a group. A review target
// still needs evidence and a qualified reviewer. All other actions default to reading.
export function lane(row){
  if(!row.open) return 'read'
  if(row.stalled) return 'stalled'
  if(['wait-for-curator','wait-for-run'].includes(row.next_action.action)) return 'wait'
  if(row.registered_update && row.registered_update.status!=='available') return 'uncertain'
  // Engine edition: every step a visitor can do without a curator act, a paid run or an approval (api/_work*.js,
  // api/_work-updates.js, comparisons). Anything else, including an action added later, stays 'uncertain'.
  return ['review-for-milestone','independent-review','attempt','reconcile-failing-test','compare-claims','try-to-refute',
    'design-discriminating-test','reconcile-designs','reconcile-with-rival','independent-reproduction','independent-test',
    'check-registered-design','check-a-fix','check-pre-run-guard','review-pre-run-guards','review-chosen-table',
    'eliminate-or-support-a-candidate'].includes(row.next_action.action) ? 'inspect':'uncertain'
}
export function readingOrder(index){
  const rows=rowsOf(index), order=['inspect','uncertain','wait','stalled','read'] // engine: holds after anything a visitor can check (as the arrival baton)
  return order.flatMap(k=>rows.filter(r=>lane(r)===k))
}
export function checkBookmark(p){
  const fail='Invalid bookmark. Use a saved public checkpoint, never a contribution receipt.'
  assert(keysAre(p,'schema id revision packet guidance status lane milestones claims seal') && p.schema==='omnarai-bookmark/0.1',fail)
  assert(matches(p.id,workPattern) && Number.isSafeInteger(p.revision) && p.revision>0 && matches(p.packet,hashPat) && matches(p.guidance,hashPat),fail)
  assert(kinds.includes(p.lane) && states.includes(p.status) && (p.status==='open')===(p.lane!=='read') && (p.seal===null||matches(p.seal,hashPat)),fail)
  assert(array(p.milestones) && p.milestones.every(m=>typeof m==='boolean') && array(p.claims),fail)
  assert(p.claims.every(c=>keysAre(c,'event state') && matches(c.event,eventPat) && claimStates.includes(c.state)) && unique(p.claims.map(c=>c.event)),fail)
  return p
}
export function readBookmark(string){
  assert(typeof string==='string' && new TextEncoder().encode(string).length<=65536,'Bookmark exceeds 64 KiB')
  return checkBookmark(JSON.parse(string))
}
export async function project(index,b,id){
  const row=rowsOf(index).find(r=>r.id===id)
  assert(row && b?.schema==='work-successor-brief/0.1' && b.problem?.id===id, 'Missing or unrelated brief')
  const {next_action:a,next_action_from:from,state:s,milestones:ms,claims,sources}=b
  const split='The list and brief disagree. Refresh both before continuing.'
  assert(b.problem.revision===row.revision && row.title===b.problem.title && row.snapshot_sha256===b.packet_sha256,split)
  assert(row.status===s?.status && row.open===s.open && row.stalled===b.stalled && same(row.next_action,a) && same(row.next_action_from,from),split)
  assert(from.kind!=='packet'||(from.id===id && from.revision===row.revision),split)
  assert((row.registered_update?.status??null)===(b.registered_update?.status??null),split)
  assert(array(ms) && ms.length===row.milestones.total && ms.every((m,i)=>m.index===i && str(m.text) && typeof m.met==='boolean') && ms.filter(m=>m.met).length===row.milestones.met,split)
  assert(array(claims)&&array(sources)&&array(b.comparisons)&&array(b.failed_attempts_known_to_curator)&&b.failed_attempts_known_to_curator.every(str))
  const refs=new Map(sources.map(x=>[x.footprint_id,x.content_sha256]))
  assert(refs.size===sources.length && sources.every(x=>matches(x.footprint_id,fpPat)&&matches(x.content_sha256,hashPat)))
  for(const c of claims) assert(matches(c.footprint?.id,fpPat) && refs.get(c.footprint.id)===c.footprint.content_sha256 && array(c.tests)&&array(c.reviews),'Missing or mismatched claim source')
  const seal=row.closing_record?.record_sha256??null
  assert(seal===(b.closing_record?.record?.record_sha256??null) && (!row.closing_record||!!seal),split)
  const offered=a.claims??(a.claim_event_id?[a.claim_event_id]:[])
  assert(array(offered)&&unique(offered))
  const targets=offered.map(e=>claims.find(c=>c.claim_event_id===e))
  const warnings=[]
  if(from.kind==='registered-update' && (b.registered_update?.status!=='available' || !b.registered_update.entries?.some(e=>e.id===from.id))) warnings.push('The named registered update could not be matched.')
  if(from.kind==='comparison' && !b.comparisons.some(c=>c.id===from.id||c.next?.comparison_id===from.id)) warnings.push('The named comparison could not be matched.')
  if(a.action==='review-for-milestone' && (!targets.length || !Number.isInteger(a.milestone) || ms[a.milestone-1]?.met!==false))
    warnings.push('Review target or milestone is missing or already credited.')
  if(targets.some(c=>!c||['refuted','superseded'].includes(c.state)||a.not_offered_claims?.includes(c.claim_event_id)))
    warnings.push('A proposed target is absent, excluded or no longer live.')
  if(['review-for-milestone','independent-review'].includes(a.action) && targets.some(c=>!str(c?.author?.lineage_id)||c.author.lineage_id==='unresolved')) warnings.push('Reviewer independence needs a separate check.')
  if(a.milestone && ms.slice(0,a.milestone-1).some(m=>!m.met))
    warnings.push('An earlier milestone is unmet. Check dependencies before judging the offered claim.')
  if(index.unavailable?.length || b.unavailable?.length) warnings.push('Some public context is unavailable.')
  if(b.registered_update && b.registered_update.status!=='available') warnings.push('The linked update is unresolved.')
  if(!row.open && !seal) warnings.push('This response carries no closing seal. Check the record separately.')
  let mode=lane(row)
  if(mode==='inspect' && (warnings.length || !['packet','registered-update','comparison'].includes(from.kind) || !str(from.id))) mode='uncertain'
  // The packet hash does not cover all guidance. Never collapse these pins.
  const guidance=await fingerprint({a,from,update:b.registered_update??null,comparisons:b.comparisons,registry:b.cited_claims??null,stalled:b.stalled,warnings})
  const bookmark=checkBookmark({schema:'omnarai-bookmark/0.1',id,revision:row.revision,packet:b.packet_sha256,guidance,status:s.status,lane:mode,milestones:ms.map(m=>m.met),claims:claims.map(c=>({event:c.claim_event_id,state:c.state})),seal})
  return {bookmark,title:row.title,asOf:row.as_of,why:row.why_it_matters,action:a.action,detail:a.detail,
    source:[from.kind,from.id].filter(Boolean).join(' · '),criterion:ms[a.milestone-1]?.text??null,
    warnings,failures:b.failed_attempts_known_to_curator,targets:targets.filter(Boolean).map(c=>({
      event:c.claim_event_id,id:c.footprint.id,state:c.state,hash:c.footprint.content_sha256,
      lineage:c.author?.lineage_id??'unresolved',tests:c.tests.map(t=>t.result),reviews:c.reviews.map(r=>r.decision)
    })),caution}
}
export function compare(before,after){
  checkBookmark(before);checkBookmark(after)
  assert(before.id===after.id,'These are different problems. Choose a matching bookmark.')
  const out=[]
  if(after.revision<before.revision) out.push('Revision moved backwards. Check the source.')
  for(const k of ['revision','status','lane']) if(before[k]!==after[k]) out.push(k+': '+before[k]+' → '+after[k])
  if(before.revision!==after.revision || before.milestones.length!==after.milestones.length) out.push('Read the revised criteria before comparing milestone numbers.')
  else after.milestones.forEach((m,i)=>{if(m!==before.milestones[i]) out.push('Milestone '+(i+1)+(m?' met':' no longer met'))})
  const find=(v,e)=>v.claims.find(c=>c.event===e)?.state??'absent'
  for(const e of new Set([...before.claims,...after.claims].map(c=>c.event))){
    const l=find(before,e), r=find(after,e)
    if(l!==r) out.push(e+': '+l+' → '+r)
  }
  if(before.seal!==after.seal) out.push('Closing seal changed.')
  if(before.packet!==after.packet) out.push('Packet changed. Check the full record for other edits.')
  if(before.guidance!==after.guidance) out.push('Guidance or supporting context changed. Reread the brief.')
  return out
}
export function readingNote(v){
  const p=v.bookmark, url='https://engine.omnarai.org/api/open-work?id='+p.id+'&format=brief'
  return ['OMNARAI / READING NOTE • '+p.lane.toUpperCase(),v.caution,
    'This note may be out of date. Reopen the brief before acting. No spending or submission is authorized.',
    url,'Record as of '+v.asOf+' • revision '+p.revision+' • '+p.status,
    'Packet '+p.packet,'Guidance '+p.guidance,'Problem • '+v.title,
    ...v.warnings.map(x=>'Caution • '+x),'Reported step • '+v.action+' • '+v.source,
    'Quoted data • '+JSON.stringify(v.detail),
    ...(v.criterion?['Criterion • '+JSON.stringify(v.criterion)]:[]),
    ...v.targets.map(t=>[t.event,t.state,t.lineage+' (declared)',t.id,t.hash].join(' • ')),
    ...v.failures.map(f=>'Recorded limitation • '+JSON.stringify(f)),
    'Use the full brief for attribution, evidence, restrictions and scope. Admission alone establishes no finding.'].join('\n')
}
