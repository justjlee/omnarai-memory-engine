import {inspect, filterClaims, changesFrom, handoffText} from './claim-reader.mjs';
const $=id=>document.getElementById(id);
const el=(tag,content,cls)=>{
  const n=document.createElement(tag);
  if(content!=null)n.textContent=content;
  if(cls)n.className=cls;
  return n;
};
function button(text,fn){const b=el('button',text);b.type='button';b.onclick=fn;return b}
function disclosure(text,content){
  const d=el('details');d.append(el('summary',text));
  for(const s of content.filter(Boolean)) d.append(el('p',s));
  return d;
}
const label=s=>s.replaceAll('_',' ');
const ended=s=>['withdrawn','refuted','superseded'].includes(s);
const tag=s=>'tag'+(ended(s)?' negative':'');
function render(r){
  const out=$('reading');out.replaceChildren();
  if(!r){out.append(el('h2','No matching claims'),el('p','Try a shorter phrase or choose all statuses. An empty search says nothing about the evidence elsewhere.'));return}
  const meta=el('div',null,'meta');
  meta.append(el('span',label(r.status),tag(r.status)),document.createTextNode('Evidence · '+label(r.evidence)+'  /  Version '+r.version));
  const result=el('div',null,'outcome'+(ended(r.status)?' ended':''));
  result.append(el('h3','What the record says'),el('p',r.outcome));
  if(r.scope)result.append(el('p','Scope — '+r.scope));
  const actions=el('div',null,'actions'),feedback=el('p');
  feedback.setAttribute('role','status');
  const copy=button('Copy handoff',async()=>{
    const value=handoffText(r);
    try{await navigator.clipboard.writeText(value);feedback.textContent='Handoff copied. Check the source before reuse.'}
    catch{
      feedback.textContent='Select and copy the text here.';
      const box=el('textarea');box.rows=7;box.setAttribute('aria-label','Handoff text');box.value=value;box.readOnly=true;feedback.append(box);box.select();
    }
  });
  const save=button('Save JSON',()=>{
    const a=el('a'),url=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)+'\n'],{type:'application/json'}));
    a.href=url;a.download=r.claim+'-'+r.as_of+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  });
  const src=el('a','Registry entry ↗');src.href=r.source;
  actions.append(copy,save,src);
  out.append(meta,el('div','Proposition under review','eyebrow'),el('h2',r.proposition),result,actions,feedback);
  const timeline=el('ol');
  for(const e of r.changes){
    const li=el('li');
    li.append(el('time',e.date.slice(0,10)),el('span',label(e.status),tag(e.status)));
    timeline.append(li);
  }
  out.append(el('h3','How the judgment changed'),timeline,
    disclosure('What would change this judgment?',[r.falsifier,r.proposed_test&&'Proposed test in the registry — '+r.proposed_test]),
    disclosure('Objections on record ('+r.objections.length+')',r.objections.length?r.objections.map(o=>o.status+' — '+o.text):['None recorded.']),
    disclosure('Evidence notes and dated decisions',[r.evidence_note,...r.changes.map(e=>e.date.slice(0,10)+' · '+e.reason)]),
    el('p','For the next session, identify which conditions still hold, which have changed, and what comparison would settle the difference.','intro'));
}
function start(rows,offline){
  let selected=rows.find(r=>r.claim===location.hash.slice(1))||rows.find(r=>r.claim==='divergence-improves-reasoning')||rows[0];
  $('edition').textContent=(offline?'Offline example · ':'Registry edition · ')+rows[0].as_of;
  for(const s of [...new Set(rows.map(r=>r.status))].sort()){
    const option=el('option',label(s)); option.value=s;$('filter').append(option);
  }
  function draw(){
    const filtered=filterClaims(rows,$('find').value,$('filter').value);
    if(!filtered.includes(selected))selected=filtered[0];
    $('count').textContent=filtered.length+' of '+rows.length+' claims';
    const list=$('list');list.replaceChildren();
    for(const r of filtered){
      const b=button('',()=>{
        $('diff').textContent='';selected=r;history.replaceState(null,'','#'+r.claim);draw();
        if(matchMedia('(max-width:760px)').matches)$('reading').focus();
        else list.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
      });
      b.append(el('small',label(r.status),tag(r.status)),document.createTextNode(r.claim.replaceAll('-',' ')));
      b.setAttribute('aria-pressed',String(r===selected));list.append(b);
    }
    render(selected);
  }
  $('find').oninput=$('filter').onchange=()=>{$('diff').textContent='';draw()};
  $('previous').onchange=async event=>{
    const file=event.target.files[0];if(!file)return;
    try{
      if(file.size>100000)throw Error('File too large');
      const {row,changed}=changesFrom(rows,JSON.parse(await file.text()));
      $('find').value='';$('filter').value='';selected=row;draw();
      $('diff').textContent=(changed.length?'Changed fields — '+changed.join(', '):'No fields differ in this edition.')+' Comparison only. File origin is unverified.';
    }catch{$('diff').textContent='Could not compare. Choose a saved claim from this or an earlier edition, under 100 KB.'}
    event.target.value='';
  };
  // A shared or edited #claim-id selects that claim without a reload; an unknown id changes nothing.
  addEventListener('hashchange',()=>{
    const r=rows.find(r=>r.claim===location.hash.slice(1));
    if(r&&r!==selected){$('find').value='';$('filter').value='';$('diff').textContent='';selected=r;draw();}
  });
  draw();$('workspace').hidden=false;
}
async function registry(){
  const r=await fetch('/claims.json',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error('Registry unavailable');
  return {data:await r.json(),offline:false};
}
registry().then(({data,offline})=>start(inspect(data),offline)).catch(()=>{
  $('edition').textContent='Registry unavailable';
  $('error').textContent='Unable to verify the registry. Follow the registry link below or retry later.';
  $('error').hidden=false;
});
