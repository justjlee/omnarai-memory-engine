# TEST-ONLY: can [X1] catch a one-line error in rule/3's new code (#316's order)? Round 39 item 9A, Claude chat;
# M9-M17 added in round 42 item 9A for the code carried from 8d3040b to the live commit d23d6ef.
# Each mutation is applied to a temporary copy of scripts/lsr-001.mjs and [X1], [N12] and [N14] are run on it; CAUGHT =
# one of them fails. M13 and M16 are equivalent for the triple (only the first step is compared): in the open branch
# the milestone's own review-for-milestone n is pushed first, and what they change only adds or drops later steps for
# the same milestone. They are listed so a reader can see that, not hidden.
# Run from anywhere after `npm ci` and one normal run of the suite (which fills node_modules/.cache/lsr-engine/):
#   python3 research/open-work/live-state-rebuild/x1-mutations.py
import subprocess, shutil, os, sys, tempfile
ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','..'))
src=open(os.path.join(ROOT,'scripts/lsr-001.mjs')).read()
muts={
 "M1 no wait-for-run lead": ('  if (first && runWait(first)) lead.push({ action: "wait-for-run", milestone: first.index + 1 });\n',''),
 "M2 no first-unmet-act rule": ('    if (firstUnmet && firstUnmet.kind === "curator_act") { (m === first ? lead : rest).push({ action: "wait-for-curator", milestone: n }); continue; }\n',''),
 "M3 old gating": ("j < at || (live.length > 0 && !open.length)","j < at || !open.length"),
 "M4 no no-claim skip": ('    else if (!live.length) continue;\n',''),
 "M5 no G review": ('    if (at < 0) { reviews.push(...creditableReviews(m, live)); continue; }','    if (at < 0) { continue; }'),
 "M6 G ignores tested": ('x.answering_claims.includes(c.id) && c.state !== "tested"','x.answering_claims.includes(c.id)'),
 "M7 answered ignores result": ('const answering = claims.filter((c) => c.state !== "superseded").flatMap((c) => c.tests.filter((t) => t.verifier_id === req.verifier_id && req.answers.includes(t.result))','const answering = claims.filter((c) => c.state !== "superseded").flatMap((c) => c.tests.filter((t) => t.verifier_id === req.verifier_id)'),
 "M8 lead order": ('next.unshift(...lead, ...reviews, ...rest)','next.unshift(...reviews, ...lead, ...rest)'),
 # round 42 item 9A: the code carried from 8d3040b to d23d6ef
 "M9 R40-ORDER off (first-unmet act)": ('if (firstUnmet && firstUnmet.kind === "curator_act") { (m === first ? lead : rest)','if (firstUnmet && firstUnmet.kind === "curator_act") { rest'),
 "M10 R40-ORDER off (gating act)": ('if (gating.length) (m === first ? lead : rest)','if (gating.length) rest'),
 "M11 J off (tested_result)": ('    if (x.kind === "tested_result") {\n      if (live.some(','    if (false) {\n      if (live.some('),
 "M12 J ignores need": ('accepts(c) < x.need','accepts(c) < 1'),
 "M13 J/N off in the open branch": ('reviews.push({ action: "review-for-milestone", milestone: n }); reviews.push(...creditableReviews(m, live, open.map((c) => c.id))); }','reviews.push({ action: "review-for-milestone", milestone: n }); }'),
 "M14 J/N off in the attempt branch": ('rest.push({ action: "attempt", milestone: n }); reviews.push(...creditableReviews(m, live)); }','rest.push({ action: "attempt", milestone: n }); }'),
 "M15 N first answered run only": ('if (x.kind === "answered_by_run" && x.answered && x.reviews_needed > 0) {','if (x.kind === "answered_by_run" && x.answered && x.reviews_needed > 0 && m.requirements.find((y) => y.kind === "answered_by_run" && !y.met && y.answered && y.reviews_needed > 0) === x) {'),
 "M16 exclude ignored (run)": ('c.state !== "tested" && !exclude.includes(c.id)','c.state !== "tested"'),
 "M17 K off": ('  else if (status === "open" && !live.length) next.push({ action: "attempt" }); // K (cecec1e): every claim refuted or superseded\n',''),
}
base=tempfile.mkdtemp(prefix='lsr-mut-')
for name,(a,b) in muts.items():
    assert a in src, name
    shutil.rmtree(base, ignore_errors=True)
    os.makedirs(base+'/research/open-work')
    shutil.copytree(os.path.join(ROOT,'scripts'), base+'/scripts')
    shutil.copytree(os.path.join(ROOT,'research/open-work/live-state-rebuild'), base+'/research/open-work/live-state-rebuild')
    os.symlink(os.path.join(ROOT,'node_modules'), base+'/node_modules')
    open(base+'/scripts/lsr-001.mjs','w').write(src.replace(a,b,1))
    r=subprocess.run(['node','--import','./scripts/lib/register-mem-blob.mjs','--test','--test-name-pattern=X1|N12|N14','scripts/test-lsr-001.mjs'],cwd=base,capture_output=True,text=True)
    caught = '# fail 0' not in r.stdout and '# pass' in r.stdout
    msg=[l for l in r.stdout.splitlines() if "error: '" in l][:1]
    print(name, "CAUGHT" if caught else "not caught", msg[0].strip()[:110] if msg else "")
shutil.rmtree(base, ignore_errors=True)
