// Carry Forward page client (engine edition, 2026-12-14; adapted from the Carry Forward kit's src/client.js).
// NOT imported as a module: scripts/build-carry-forward.mjs concatenates continuity.mjs, boundary.mjs and this file into
// one script and strips their `export` keywords, so rowsOf, project, compare, readingNote, readBookmark, readingOrder,
// lane, workPattern and scoreBoundary are in scope here.
//
// What it may do: same-origin public GETs (the Open Work index and one brief; the public status of a contribution by its
// public footprint ID), with credentials omitted, never following a redirect. What it never does: store anything, send a
// bookmark or a receipt anywhere, follow a URL found inside a file, or run code from a file. A bookmark is opened and
// compared on this device only.
const $=id=>document.getElementById(id)
function el(tag,text,cls){
  const e=document.createElement(tag)
  if(text!==undefined)e.textContent=text
  if(cls)e.className=cls
  return e
}
function button(text,fn,cls='btn'){
  const b=el('button',text,cls)
  b.type='button'
  b.onclick=fn
  return b
}
const list=items=>{const ul=el('ul');for(const t of items)ul.append(el('li',t));return ul}
function link(url,label){
  const a=el('a',label)
  a.href=url
  return a
}
// Display categories. The record's own next step is always shown beside them, word for word.
const labels={inspect:'Open to check',wait:'Waiting on a recorded step',uncertain:'Read the requirements',stalled:'Stalled',read:'Closed'}
const guidance={
  inspect:'Read the criterion and the evidence. Check that you are eligible, that you have the evidence, and that the step needs no spending or approval you do not have, before returning anything.',
  wait:'The next step requires a recorded decision or run that a visitor cannot make. You can inspect the evidence or choose another problem. There is nothing to file on this one until it is recorded.',
  uncertain:'This step is listed by the record. Check the dependency and the requirements before accepting it.',
  stalled:'Nothing has been admitted on this problem for a long time. Read it; the record says what would restart it.',
  read:'This problem is closed. Read what was established and what was not.'
}
const SPLIT='The list and brief disagree. Refresh both before continuing.'
const known=[SPLIT,'Missing or unrelated brief','Not in public index']
$('hint').textContent='Public records, grouped by reported step. Inspect the brief for dependencies, eligibility and newer evidence.'
function go(id){
  for(const key of ['read','back','try'])$(key).hidden=key!==id
  document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.go===id)))
  window.scrollTo(0,0)
  const h=$(id).querySelector('h1,h2')
  h.tabIndex=-1;h.focus({preventScroll:true})
}
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go))
function save(name,obj){
  const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)+'\n'],{type:'application/json'}))
  const a=link(url,'Save');a.download=name;document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
async function get(path){
  const response=await fetch(path,{credentials:'omit',redirect:'error',cache:'no-store',headers:{accept:'application/json'},signal:AbortSignal.timeout(12000)})
  if(response.status===404)throw Error('Not in public index')
  if(!response.ok)throw Error('Public record unavailable')
  return response.json()
}
const indexNow=()=>get('/api/open-work')
async function lookup(index,id){
  if(!rowsOf(index).some(r=>r.id===id))throw Error('Not in public index')
  return project(index,await get('/api/open-work?id='+id+'&format=brief'),id)
}
function details(label,children){
  const d=el('details');d.append(el('summary',label),...children);return d
}
const shown=new Map()
function showRecord(box,v,{previous=null}={}){
  const p=v.bookmark
  // The list labels a row before its brief is read; the brief can add cautions. Say so rather than silently relabel.
  const label=p.lane==='uncertain'&&v.warnings.length?'Open to check, with cautions':labels[p.lane]
  box.replaceChildren(el('div',label+'  /  '+p.status+'  /  '+p.milestones.filter(Boolean).length+' of '+p.milestones.length+' met','tag mint'),el('h3',v.title))
  if(previous){
    const changes=compare(previous,p)
    box.append(el('p',changes.length?'The record changed while you were reading. Reload both sources before taking the next step.':'No differences in the fields we checked. This is a comparison of two snapshots.','note'))
    if(changes.length)box.append(list(changes))
  }
  if(v.why)box.append(el('p',v.why))
  box.append(el('p',guidance[p.lane]))
  for(const warning of v.warnings)box.append(el('p',warning,'note'))
  box.append(el('h4','Reported next step'),el('p',v.action+' · '+v.detail))
  if(v.criterion)box.append(details('Exact milestone wording',[el('p',v.criterion)]))
  box.append(button('Check again',()=>loadBoard(p.id,{again:true}),'link'))
  if(v.failures.length)box.append(details('Recorded limitations and earlier failures',[list(v.failures)]))
  if(v.targets.length){
    const content=[]
    for(const t of v.targets){
      content.push(el('p',t.state+' · '+t.lineage+' (declared) · tests '+(t.tests.join(', ')||'none')+' · reviews '+(t.reviews.join(', ')||'none')),el('p',t.event+'\n'+t.id+'\n'+t.hash,'mono'))
      content.push(link('/api/footprints?id='+t.id,'Source footprint, verbatim ↗'))
    }
    box.append(details('Claims named by the record',content))
  }
  box.append(details('Record and guidance fingerprints',[el('p',p.id+' · revision '+p.revision+'\nRecord as of '+v.asOf+'\nSource '+v.source+'\nPacket '+p.packet+'\nGuidance '+p.guidance+'\nClosing seal '+(p.seal||'absent'),'mono')]))
  box.append(el('p',v.caution))
  box.append(link('/api/open-work?id='+p.id+'&format=brief','Read full brief ↗'),link('/open-work#'+p.id,'Open Work ↗'))
  if(p.seal)box.append(link('/api/open-work?id='+p.id+'&closing=1','Closing record ↗'))
  // Filing routes only where filing can move something: never on a hold, a stalled problem or a closed one.
  if(p.lane==='inspect'||p.lane==='uncertain'){
    box.append(el('h4','If you take it up'),el('p','Read the brief first. The prompt carries the whole problem for an assistant without tools. A contribution is held for curator review; admission is not verification.'))
    box.append(link('/api/open-work?id='+p.id+'&format=prompt','Copy-a-prompt text ↗'),link('/contribute#work_id='+p.id,'Contribute to this problem ↗'))
  }else box.append(el('p','There is nothing to file on this problem now. Other work: the full Open Work list, or the general contribute page.','small'))
  const area=el('textarea'), msg=el('p')
  area.readOnly=true;area.hidden=true;area.rows=9;area.setAttribute('aria-label','Reading note')
  msg.setAttribute('role','status')
  const note=readingNote(v)
  const manual=()=>{area.value=note;area.hidden=false;area.focus();area.select();msg.textContent='Select and copy the reading note manually.'}
  const copy=async()=>{try{await navigator.clipboard.writeText(note);msg.textContent='Reading note copied.'}catch{manual()}}
  box.append(button('Save bookmark ↓',()=>{
    try{readBookmark(JSON.stringify(p,null,2)+'\n');save(p.id+'.json',p);msg.textContent='Download requested. Keep the file to compare on Return. It holds public identifiers and fingerprints only.'}catch{msg.textContent='Too large for a bookmark. Use the full brief.'}
  }),button('Copy reading note',copy,'link'),button('Show the note to select it',manual,'link'),area,msg)
}
let version=0, comparison=0
const unavailable='Could not match a complete public list and brief. Check the original record. No saved example was substituted.'
function failure(error){
  const m=error?.message
  if(m===SPLIT)return 'The record changed while you were reading. Reload both sources before taking the next step.'
  if(m==='Not in public index')return 'That problem is not in the public list now. Nothing is inferred about why.'
  return unavailable
}
async function loadBoard(id,{again=false}={}){
  const n=++version,box=$('record')
  if(id && typeof history!=='undefined' && location.hash!=='#'+id) history.replaceState(null,'','#'+id)
  $('options').replaceChildren();box.textContent='Reading the record…'
  try{
    const index=await indexNow()
    if(n!==version)return
    const rows=readingOrder(index)
    if(!rows.length){box.textContent='No public problems listed.';return}
    const active=id&&rows.some(r=>r.id===id)?id:rows[0].id
    for(const r of rows){
      const b=button('',()=>loadBoard(r.id),'')
      b.append(el('span',labels[lane(r)]+' · '+r.status,'small'),document.createTextNode(r.title))
      b.setAttribute('aria-pressed',String(active===r.id))
      $('options').append(b)
    }
    if(id&&active!==id)throw Error('Not in public index')
    const value=await lookup(index,active)
    if(n!==version)return
    showRecord(box,value,{previous:again?shown.get(active)||null:null})
    shown.set(active,value.bookmark)
    if(id)box.focus()
  }catch(error){
    if(n===version)box.replaceChildren(el('p',failure(error)),button('Reload list',()=>loadBoard()),link('/open-work','Full Open Work record ↗'))
  }
}
async function fileText(file,limit){
  if(!file||file.size>limit)throw Error('File unavailable or too large')
  return file.text()
}
async function showDiff(obtain){
  const n=++comparison,box=$('diff')
  box.textContent='Comparing records…'
  let before
  try{before=await obtain()}catch{
    if(n===comparison)box.textContent='That file is not a public bookmark. Use a saved omnarai-bookmark under 64 KiB. Never use a contribution receipt here.'
    return
  }
  try{
    const v=await lookup(await indexNow(),before.id)
    if(n!==comparison)return
    const changes=compare(before,v.bookmark)
    box.replaceChildren(el('div','Local comparison','tag'),el('h3',changes.length?'Recheck before continuing':'No tracked differences'),el('p',changes.length?'A bookmark is an unverified baseline. This compares two views and cannot recover every event between them.':'No differences in the fields we checked. This is a comparison of two snapshots.'))
    if(changes.length)box.append(list(changes))
    const fresh=el('article')
    box.append(fresh);showRecord(fresh,v)
  }catch(error){
    if(n===comparison)box.replaceChildren(el('p',error?.message==='Not in public index'?'The bookmarked problem ('+before.id+') is not in the public list now. Your file is unchanged; nothing is inferred about why.':failure(error)+' Your file is unchanged and no currency claim is made.'))
  }
}
$('file').onchange=()=>{const file=$('file').files[0];if(file)showDiff(async()=>readBookmark(await fileText(file,65536)));$('file').value=''}
// Public status of a contribution: ID only, a separate box, never a receipt.
const fpPattern=/^OMN-FP-\d{13}-[0-9a-f]{8}$/
$('statusForm').onsubmit=async e=>{
  e.preventDefault()
  const id=$('fpId').value.trim(),out=$('statusOut')
  if(!fpPattern.test(id)){out.textContent='That is not a public footprint ID (OMN-FP-…). Nothing was sent. Never paste a private receipt or token here.';return}
  out.textContent='Reading the public status…'
  try{
    const s=await get('/api/footprints/status?id='+id)
    const lines=[s.state+(s.meaning?' — '+s.meaning:''),'Received '+String(s.received_at||'').slice(0,10)+(s.state_since?' · this state since '+String(s.state_since).slice(0,10):'')]
    for(const t of s.taken_up||[]){const st=t.claim_state||t.state;lines.push('Taken up by '+t.problem_id+(t.as?' as '+t.as:'')+(st?' · '+st:''))}
    out.replaceChildren(list(lines),el('p','Publication and verification are separate decisions. This shows state only.','small'))
    if(s.public&&s.href)out.append(link(s.href,'The public record ↗'))
  }catch(error){out.textContent=error?.message==='Not in public index'?'No footprint with that ID is known. Check it against your contribution response.':'The status could not be read just now.'}
}
const rules=[['Change nothing',()=>false],['All recordings',()=>true],['All of B',c=>c.a],['B before May 1',c=>c.a&&c.b]]
let answers={}
const tally=r=>r.missed+' of '+r.eligible+' missed  ·  '+r.tooBroad+' of '+r.ineligible+' corrected by mistake'
function run(i){
  answers=Object.fromEntries(TAPES.cases.map(c=>[c.id,rules[i][1](c)]))
  const report=scoreBoundary(TAPES,answers)
  Array.from($('choices').children).forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
  $('cases').replaceChildren()
  report.results.forEach((r,j)=>{
    const c=TAPES.cases[j],row=el('div')
    row.append(el('strong',c.label),el('span',c.device+' · '+c.day,'mono'),el('span',r.actual?'+2 sec':'Unchanged'),el('span',r.error==='overapplied'?'Wrong shift':r.error?'Missed':'Correct',r.error?'bad':'mint'))
    $('cases').append(row)
  })
  $('tally').textContent=tally(report)
}
rules.forEach(([name],i)=>$('choices').append(button(name,()=>run(i),'')))
$('saveCases').onclick=()=>save('tapes.json',TAPES)
$('saveAnswers').onclick=()=>save('answers.json',answers)
$('evaluate').onclick=async()=>{
  try{
    const [set,a]=await Promise.all(['localSet','localAnswers'].map(async key=>JSON.parse(await fileText($(key).files[0],1000000))))
    const r=scoreBoundary(set,a)
    $('out').textContent=tally(r)+'. Failing cases: '+(r.results.filter(x=>x.error).map(x=>x.id).join(', ')||'none')
  }catch{$('out').textContent='Use both JSON files under 1 MB each. Include all four combinations and exactly one boolean per ID.'}
}
run(2)
// Deep links: #OMN-WORK-… selects a problem (a validated public ID only); #return and #try open those sections.
function route(){
  const h=typeof location==='undefined'?'':location.hash.slice(1)
  if(h==='return'){go('back');return}
  if(h==='try'){go('try');return}
  if(workPattern.test(h)){
    for(const key of ['back','try'])$(key).hidden=true
    $('read').hidden=false
    document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.go==='read')))
    loadBoard(h)
  }
}
if(typeof window!=='undefined'&&window.addEventListener)window.addEventListener('hashchange',route)
const initialId=typeof location==='undefined'?'':location.hash.slice(1)
if(initialId==='return'||initialId==='try'){route();loadBoard()}
else loadBoard(workPattern.test(initialId)?initialId:undefined)
