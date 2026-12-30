// Projection only. No user text, URL, or saved handoff sets the registry state.
const statuses = new Set(['open','under_test','confirmed','refuted','proposed','scoped','superseded','withdrawn']);
const levels = new Set(['untested','anecdotal','measured_differential','replicated','refuted']);
const validDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
const text = s => typeof s === 'string' && s.trim().length > 0;
export function inspect(data){
  const seen=new Set();
  if(!validDay(data?.updated_at) || !Array.isArray(data.claims) || !data.claims.length) throw Error('Missing registry');
  return data.claims.map(c=>{
    const events=c?.status_history;
    if(!text(c?.claim_id) || !/^[a-z0-9-]+$/.test(c.claim_id) || seen.has(c.claim_id) ||
      !statuses.has(c.status) || !levels.has(c.evidence_level) || !Number.isSafeInteger(c.version) || c.version<1 ||
      !text(c.wording) || !text(c.falsification_conditions) || !(text(c.closed_reason)||text(c.evidence_note)) ||
      !Array.isArray(events) || !events.length || events.at(-1)?.to!==c.status ||
      !Array.isArray(c.known_objections) || c.known_objections.some(o=>!text(o?.objection)) ||
      events.some((e,i)=>!text(e?.changed_at) || !validDay(e.changed_at.slice(0,10)) ||
       e.changed_at.slice(0,10)>data.updated_at || !statuses.has(e.to) ||
       (i>0 && (e.from!==events[i-1].to || e.changed_at<events[i-1].changed_at))))
      throw Error('Incomplete or inconsistent record');
    seen.add(c.claim_id);
    return {
      schema:'claim-handoff/1', claim:c.claim_id, as_of:data.updated_at, version:c.version, status:c.status,
      evidence:c.evidence_level, proposition:c.wording, scope:c.scope||null, outcome:c.closed_reason||c.evidence_note,
      evidence_note:c.evidence_note||null, falsifier:c.falsification_conditions, proposed_test:c.required_experiment||null,
      objections:c.known_objections.map(o=>({text:o.objection,status:o.status||'unspecified'})),
      changes:events.map(e=>({date:e.changed_at,status:e.to,reason:e.reason||null})),
      source:'https://engine.omnarai.org/claims.json#'+c.claim_id,
      boundary:'Dated evidence for review. Check the registry again. No work is assigned or authorized.'
    };
  });
}
export function filterClaims(rows,q='',state=''){
  const words = q.toLowerCase().trim().split(/\s+/);
  return rows.filter(r=>(!state||state===r.status) && words.every(w=>
    [r.claim,r.proposition,r.scope,r.outcome,r.evidence_note].join(' ').toLowerCase().includes(w)));
}
export function changesFrom(rows,previous){
  if(previous?.schema!=='claim-handoff/1'||!validDay(previous.as_of)) throw Error('Unsupported file');
  const row=rows.find(r=>r.claim===previous.claim);
  if(!row || row.as_of<previous.as_of) throw Error('Newer or unknown record');
  const fields=Object.keys(row).filter(k=>!['as_of','source','boundary'].includes(k));
  if(fields.some(k=>!Object.hasOwn(previous,k))) throw Error('Missing fields');
  return { row, changed:fields.filter(k=>JSON.stringify(previous[k])!==JSON.stringify(row[k])) };
}
export function handoffText(r){
  return [r.boundary, r.claim+'  /  v'+r.version+'  /  '+r.as_of, 'Registry status — '+r.status+' · '+r.evidence,
    'Proposition under review — '+r.proposition, 'Outcome — '+r.outcome,
    'Scope — '+(r.scope||'No separate scope field. Read the dated evidence and its limits.'),
    'What could change this — '+r.falsifier,
    ...r.objections.map(o=>'Objection ('+o.status+') — '+o.text),
    'Before applying this, name the matching conditions, one changed condition and the comparison that would resolve it.',
    r.source].join('\n\n');
}
