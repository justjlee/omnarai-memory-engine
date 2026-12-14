// Carry Forward page client (engine edition, 2026-12-14; ease-of-understanding pass the same day).
// NOT imported as a module: scripts/build-carry-forward.mjs concatenates continuity.mjs, boundary.mjs, plain.mjs and
// this file into one script and strips their `export` keywords, so rowsOf, project, compare, readingNote, readBookmark,
// readingOrder, lane, workPattern, scoreBoundary, plainAction, plainLane, plainWarning, plainChanges, GROUPS and savedOn
// are in scope here.
//
// What it may do: same-origin public GETs (the Open Work index and one brief; the public status of a contribution by its
// public reference), with credentials omitted, never following a redirect. When the person presses "Save my place", it
// keeps that public bookmark in this browser's own storage (localStorage) and nowhere else. It never sends a bookmark or
// a receipt anywhere, never follows a URL found inside a file, and never runs code from a file.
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
function link(url,label,cls){
  const a=el('a',label,cls)
  a.href=url
  return a
}
function details(label,children,cls){
  const d=el('details',undefined,cls);d.append(el('summary',label),...children);return d
}
const SPLIT='The list and brief disagree. Refresh both before continuing.'
const unavailable='The record could not be read just now, so nothing is shown as current. Try again in a moment, or open the full Open Work record. No saved example was shown in its place.'
function failure(error){
  const m=error?.message
  if(m===SPLIT)return 'The record changed while it was being read. Press "Try again" to read it fresh.'
  if(m==='Not in public index')return 'That problem is not in the public list right now. Nothing is guessed about why.'
  return unavailable
}
// ── navigation ─────────────────────────────────────────────────────────────────────────────────────────
function go(id,target){
  for(const key of ['read','back','try'])$(key).hidden=key!==id
  document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.go===id)))
  if(id==='back')renderSaved()
  const dest=target?$(target):null
  if(dest&&dest.scrollIntoView){dest.scrollIntoView();const h=dest.querySelector('h2');if(h){h.tabIndex=-1;h.focus({preventScroll:true})}return}
  window.scrollTo(0,0)
  const h=$(id).querySelector('h1,h2')
  h.tabIndex=-1;h.focus({preventScroll:true})
}
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=e=>{if(e&&e.preventDefault)e.preventDefault();go(b.dataset.go,b.dataset.target)})
// ── reading the public record ───────────────────────────────────────────────────────────────────────────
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
// ── saved places (this browser only, only when the person asks) ─────────────────────────────────────────
const KEY='omnarai-saved-places/1'
function store(){try{return typeof localStorage!=='undefined'&&localStorage?localStorage:null}catch{return null}}
function readSaved(){
  const s=store();if(!s)return []
  try{
    const all=JSON.parse(s.getItem(KEY)||'[]')
    return Array.isArray(all)?all.flatMap(x=>{try{return [{bookmark:readBookmark(JSON.stringify(x.bookmark)),title:String(x.title||'').slice(0,300),savedAt:String(x.savedAt||'')}]}catch{return []}}):[]
  }catch{return []}
}
function writeSaved(all){const s=store();if(!s)return false;try{s.setItem(KEY,JSON.stringify(all.slice(0,30)));return true}catch{return false}}
function savePlace(v){
  const all=readSaved().filter(x=>x.bookmark.id!==v.bookmark.id)
  all.unshift({bookmark:v.bookmark,title:v.title,savedAt:new Date().toISOString()})
  return writeSaved(all)
}
function forget(id){writeSaved(readSaved().filter(x=>x.bookmark.id!==id));renderSaved()}
function download(name,obj){
  const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)+'\n'],{type:'application/json'}))
  const a=link(url,'Save');a.download=name;document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function renderSaved(){
  const box=$('saved');if(!box)return
  const all=readSaved()
  if(!all.length){
    box.replaceChildren(el('p',store()?'You have not saved a place on this device yet. Open "Look at a problem", pick one, and press "Save my place". It will appear here.':'This browser does not allow saving places (private browsing can do this). You can still download a copy of a place and open it below.','sub'))
    return
  }
  const ul=el('ul',undefined,'placelist')
  for(const x of all){
    const li=el('li')
    li.append(el('strong',x.title||x.bookmark.id),el('span','Saved '+savedOn(x.savedAt)+' · '+plainLane(x.bookmark.lane),'hint'))
    const row=el('div',undefined,'rowbtns')
    row.append(button('See what changed',()=>{showDiff(async()=>x.bookmark,{saved:true});const s=$('step2b');if(s&&s.scrollIntoView)s.scrollIntoView({behavior:'smooth'})}),button('Forget',()=>forget(x.bookmark.id),'link'))
    li.append(row);ul.append(li)
  }
  box.replaceChildren(ul)
}
// ── one problem, in plain words ─────────────────────────────────────────────────────────────────────────
function progress(ms){
  const p=el('div',undefined,'progress')
  const dots=el('span',undefined,'dots');dots.setAttribute('aria-hidden','true')
  for(const m of ms)dots.append(el('span',undefined,m?'dot on':'dot'))
  p.append(dots,el('span',ms.filter(Boolean).length+' of '+ms.length+' steps done'))
  return p
}
function showRecord(box,v,{previous=null,place=true}={}){
  const p=v.bookmark,a=plainAction(v.action),cautions=v.warnings.map(plainWarning)
  box.replaceChildren()
  if(place)box.append(link('#work','← Back to the list','back'))
  const head=el('div',undefined,'cardhead');head.append(el('span',plainLane(p.lane,cautions.length),'pill pill-'+p.lane),progress(p.milestones))
  box.append(head,el('h3',v.title))
  if(previous){
    const changes=plainChanges(previous,p)
    box.append(el('p',changes.length?'The record changed while you were reading:':'Nothing has changed since you opened it.','note'))
    if(changes.length)box.append(list(changes))
  }
  if(v.why)box.append(el('p',v.why))
  const now=el('section',undefined,'now')
  now.append(el('h4','What is happening now'),el('p',a.title,'plainstep'),el('p',a.about))
  if(cautions.length){const c=el('div',undefined,'caution');c.append(el('strong','Before you start'),list([...new Set(cautions)]));now.append(c)}
  if(p.lane==='inspect'||p.lane==='uncertain'){
    const how=el('ol',undefined,'howto')
    const li1=el('li');li1.append(el('strong','Open the problem as text'),document.createTextNode(' and copy all of it into any AI assistant, or read it yourself. '),link('/api/open-work?id='+p.id+'&format=prompt','Open the problem as text ↗'))
    const li2=el('li');li2.append(el('strong','Send what comes back'),document.createTextNode(' on the contribute page. '),link('/contribute?work='+p.id,'Go to the contribute page ↗'))
    const li3=el('li');li3.append(el('strong','A person reviews it'),document.createTextNode(' before it is published. Being published is not the same as being shown correct.'))
    how.append(li1,li2,li3)
    now.append(el('h4','If you want to take part'),how)
    if(/review/.test(v.action))now.append(el('p','A reviewer must come from a different AI family than the claim\'s author. Being listed here does not mean you qualify.','hint'))
  }else if(p.lane==='read'){
    now.append(link(p.seal?'/api/open-work?id='+p.id+'&closing=1':'/open-work#'+p.id,p.seal?'Read the closing summary ↗':'Read the full record ↗','btn'))
  }else now.append(el('p','There is nothing to send on this one now. Save your place and check back later.','hint'))
  box.append(now)
  const msg=el('p','','saved-msg');msg.setAttribute('role','status')
  const actions=el('div',undefined,'rowbtns')
  actions.append(button('Save my place',()=>{
    if(savePlace(v)){msg.replaceChildren(document.createTextNode('Saved on this device. Find it any time under "See what changed". '),button('Go there now',()=>go('back'),'link'))}
    else{download(p.id+'.json',p);msg.textContent='This browser would not save it, so a copy was downloaded instead. Keep the file and open it under "See what changed".'}
  }),button('Check for changes',()=>loadBoard(p.id,{again:true}),'link'))
  box.append(actions,msg)
  // Everything technical, one click away and unchanged.
  const more=[]
  more.push(el('h4','The record\'s own words for the next step'),el('p',v.action+' · '+v.detail))
  if(v.criterion)more.push(el('h4','Exact wording of this step'),el('p',v.criterion))
  if(v.failures.length)more.push(el('h4','Limitations and earlier failures on record'),list(v.failures))
  for(const t of v.targets){
    more.push(el('h4','A claim named by the record'),el('p',t.state+' · '+t.lineage+' (declared) · tests '+(t.tests.join(', ')||'none')+' · reviews '+(t.reviews.join(', ')||'none')),el('p',t.event+'\n'+t.id+'\n'+t.hash,'mono'),link('/api/footprints?id='+t.id,'The claim, word for word ↗'))
  }
  if(v.warnings.length)more.push(el('h4','Cautions, as the tool states them'),list(v.warnings))
  more.push(el('h4','Fingerprints'),el('p',p.id+' · revision '+p.revision+'\nRecord as of '+v.asOf+'\nSource '+v.source+'\nPacket '+p.packet+'\nGuidance '+p.guidance+'\nClosing seal '+(p.seal||'absent'),'mono'))
  const area=el('textarea'),note=readingNote(v),noteMsg=el('p','','hint')
  area.readOnly=true;area.hidden=true;area.rows=9;area.setAttribute('aria-label','Reading note')
  noteMsg.setAttribute('role','status')
  const manual=()=>{area.value=note;area.hidden=false;area.focus();area.select();noteMsg.textContent='Select and copy the note.'}
  more.push(el('p',v.caution,'hint'),link('/api/open-work?id='+p.id+'&format=brief','Full brief (JSON) ↗'),link('/open-work#'+p.id,'Open Work page ↗'))
  more.push(button('Copy a reading note',async()=>{try{await navigator.clipboard.writeText(note);noteMsg.textContent='Reading note copied.'}catch{manual()}},'link'),button('Show the note',manual,'link'),button('Download this place as a file',()=>download(p.id+'.json',p),'link'),area,noteMsg)
  box.append(details('More detail (the record\'s own words, sources and fingerprints)',more,'more'))
}
// ── the list ────────────────────────────────────────────────────────────────────────────────────────────
const shown=new Map()
let version=0,comparison=0
async function loadBoard(id,{again=false}={}){
  const n=++version,box=$('record')
  if(id && typeof history!=='undefined' && location.hash!=='#'+id) history.replaceState(null,'','#'+id)
  box.textContent='Reading the record…'
  try{
    const index=await indexNow()
    if(n!==version)return
    const rows=readingOrder(index)
    if(!rows.length){box.textContent='No public problems are listed right now.';return}
    const active=id&&rows.some(r=>r.id===id)?id:rows[0].id
    const opts=$('options');opts.replaceChildren()
    for(const g of GROUPS){
      const mine=rows.filter(r=>g.lanes.includes(lane(r)))
      if(!mine.length)continue
      const wrap=el('div',undefined,'group')
      const items=mine.map(r=>{
        const b=button('',()=>{loadBoard(r.id);const s=$('step2');if(s&&s.scrollIntoView)s.scrollIntoView()},'')
        b.append(document.createTextNode(r.title),el('span',r.milestones.met+' of '+r.milestones.total+' steps done','count'))
        b.setAttribute('aria-pressed',String(active===r.id))
        return b
      })
      if(g.key==='done'&&!mine.some(r=>r.id===active))wrap.append(details(g.title+' ('+mine.length+')',items,'grouphead'))
      else wrap.append(el('h4',g.title+' ('+mine.length+')','grouptitle'),...items)
      opts.append(wrap)
    }
    if(id&&active!==id)throw Error('Not in public index')
    const value=await lookup(index,active)
    if(n!==version)return
    showRecord(box,value,{previous:again?shown.get(active)||null:null})
    shown.set(active,value.bookmark)
    if(id)box.focus()
  }catch(error){
    if(n===version)box.replaceChildren(el('p',failure(error)),button('Try again',()=>loadBoard(id)),link('/open-work','The full Open Work record ↗'))
  }
}
// ── See what changed ────────────────────────────────────────────────────────────────────────────────────
async function fileText(file,limit){
  if(!file||file.size>limit)throw Error('File unavailable or too large')
  return file.text()
}
async function showDiff(obtain,{saved=false}={}){
  const n=++comparison,box=$('diff')
  box.textContent='Comparing with the record as it is now…'
  let before
  try{before=await obtain()}catch{
    if(n===comparison)box.textContent='That file is not a saved place from this page. Choose a file you downloaded with "Download this place as a file". Never use a private receipt here.'
    return
  }
  try{
    const v=await lookup(await indexNow(),before.id)
    if(n!==comparison)return
    const changes=plainChanges(before,v.bookmark)
    box.replaceChildren(el('h3',changes.length?(changes.length===1?'One thing changed':changes.length+' things changed'):'Nothing has changed'))
    if(changes.length)box.append(list(changes))
    else box.append(el('p','No differences in the parts of the record this page tracks. It compares two moments, so it cannot list everything that happened in between.'))
    const raw=compare(before,v.bookmark)
    if(raw.length)box.append(details('Technical details of the comparison',[list(raw)],'more'))
    box.append(el('h3','Step 3 · Keep going','steplabel'))
    const keep=el('div',undefined,'rowbtns')
    if(saved&&changes.length)keep.append(button('Update my saved place to now',()=>{savePlace(v);renderSaved();keep.replaceChildren(el('p','Your saved place now matches the record as it is today.','hint'))}))
    box.append(keep)
    const fresh=el('article',undefined,'fresh');box.append(fresh);showRecord(fresh,v,{place:false})
  }catch(error){
    if(n===comparison)box.replaceChildren(el('p',error?.message==='Not in public index'?'This problem is not in the public list right now. Your saved place is kept; nothing is guessed about why.':failure(error)+' Your saved place is kept and nothing is described as current.'))
  }
}
$('file').onchange=()=>{const file=$('file').files[0];if(file){showDiff(async()=>readBookmark(await fileText(file,65536)));const s=$('step2b');if(s&&s.scrollIntoView)s.scrollIntoView({behavior:'smooth'})}$('file').value=''}
// Did something I sent arrive? Public reference only, a separate box, never a receipt.
const fpPattern=/^OMN-FP-\d{13}-[0-9a-f]{8}$/
const STATE={pending:'Received, waiting for a person to review it.',admitted:'Published: it is public and others can cite it.',rejected:'Reviewed and not published.',withdrawn:'Withdrawn.'}
$('statusForm').onsubmit=async e=>{
  e.preventDefault()
  const id=$('fpId').value.trim(),out=$('statusOut')
  if(!fpPattern.test(id)){out.textContent='That does not look like a reference starting with OMN-FP-. Nothing was sent. If it is a private code or receipt, keep it to yourself.';return}
  out.textContent='Checking…'
  try{
    const s=await get('/api/footprints/status?id='+id)
    const lines=[STATE[s.state]||s.state+(s.meaning?': '+s.meaning:''),'Received '+savedOn(s.received_at)+(s.state_since?' · in this state since '+savedOn(s.state_since):'')]
    for(const t of s.taken_up||[]){const st=t.claim_state||t.state;lines.push('Used in problem '+t.problem_id+(t.as?' as '+(t.as==='claim'?'a claim':'an attempt'):'')+(st?' ('+st+')':''))}
    out.replaceChildren(list(lines),el('p','Published and shown correct are separate things. This shows only where it is.','hint'))
    if(s.public&&s.href)out.append(link(s.href,'See it as published ↗'))
  }catch(error){out.textContent=error?.message==='Not in public index'?'Nothing with that reference was found. Check it against the message you got when you sent your work.':'It could not be checked just now. Try again in a moment.'}
}
// ── Try a check ─────────────────────────────────────────────────────────────────────────────────────────
const rules=[['Change nothing',()=>false,'Safe, but the recording that needed the fix is left wrong.'],['Change every recording',()=>true,'Fixes the one that needed it, but damages three that were fine.'],['Change all of recorder B',c=>c.a,'Close, but it also shifts the recording made on May 1, after the repair.'],['Change B, only before May 1',c=>c.a&&c.b,'That is the one: it changes exactly the recording that needed it, and nothing else.']]
let answers={}
const tally=r=>'Missed '+r.missed+' of '+r.eligible+' that needed the fix · changed '+r.tooBroad+' of '+r.ineligible+' that were fine'
function run(i){
  answers=Object.fromEntries(TAPES.cases.map(c=>[c.id,rules[i][1](c)]))
  const report=scoreBoundary(TAPES,answers)
  Array.from($('choices').children).forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
  $('cases').replaceChildren()
  report.results.forEach((r,j)=>{
    const c=TAPES.cases[j],row=el('div')
    row.append(el('strong',c.label),el('span','Recorder '+c.device+' · '+c.day,'mono'),el('span',r.actual?'Shifted 2 sec':'Left alone'),el('span',r.error==='overapplied'?'✗ Changed by mistake':r.error?'✗ Missed':'✓ Right',r.error?'bad':'mint'))
    $('cases').append(row)
  })
  $('tally').textContent=tally(report)
  const lesson=$('lesson');lesson.textContent=rules[i][2];lesson.hidden=false
}
rules.forEach(([name],i)=>$('choices').append(button(name,()=>run(i),'')))
$('saveCases').onclick=()=>download('tapes.json',TAPES)
$('saveAnswers').onclick=()=>download('answers.json',answers)
$('evaluate').onclick=async()=>{
  try{
    const [set,a]=await Promise.all(['localSet','localAnswers'].map(async key=>JSON.parse(await fileText($(key).files[0],1000000))))
    const r=scoreBoundary(set,a)
    $('out').textContent=tally(r)+'. Cases to look at: '+(r.results.filter(x=>x.error).map(x=>x.id).join(', ')||'none')
  }catch{$('out').textContent='Use both files under 1 MB each. Include all four combinations and exactly one yes or no per case.'}
}
run(2)
// ── deep links: #OMN-WORK-… selects a problem (a valid public reference only); #return and #try open those parts ──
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
renderSaved()
