# TEST-ONLY: can [X1] catch a one-line error in rule/3's new code (#316's order)? Round 39 item 9A, Claude chat.
# Each mutation is applied to a temporary copy of scripts/lsr-001.mjs and [X1] is run on it; CAUGHT = [X1] fails.
# Run from anywhere after `npm ci` and one normal run of the suite (which fills node_modules/.cache/lsr-engine/):
#   python3 research/open-work/live-state-rebuild/x1-mutations.py
import subprocess, shutil, os, sys, tempfile
ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','..'))
src=open(os.path.join(ROOT,'scripts/lsr-001.mjs')).read()
muts={
 "M1 no wait-for-run lead": ('  if (first && runWait(first)) lead.push({ action: "wait-for-run", milestone: first.index + 1 });\n',''),
 "M2 no first-unmet-act rule": ('    if (firstUnmet && firstUnmet.kind === "curator_act") { rest.push({ action: "wait-for-curator", milestone: n }); continue; }\n',''),
 "M3 old gating": ("j < at || (live.length > 0 && !open.length)","j < at || !open.length"),
 "M4 no no-claim skip": ('    else if (!live.length) continue;\n',''),
 "M5 no G review": ('if (ar && live.some(','if (false && live.some('),
 "M6 G ignores tested": ('ar.answering_claims.includes(c.id) && c.state !== "tested"','ar.answering_claims.includes(c.id)'),
 "M7 answered ignores result": ('const answering = claims.filter((c) => c.state !== "superseded").flatMap((c) => c.tests.filter((t) => t.verifier_id === req.verifier_id && req.answers.includes(t.result))','const answering = claims.filter((c) => c.state !== "superseded").flatMap((c) => c.tests.filter((t) => t.verifier_id === req.verifier_id)'),
 "M8 lead order": ('next.unshift(...lead, ...reviews, ...rest)','next.unshift(...reviews, ...lead, ...rest)'),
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
    r=subprocess.run(['node','--import','./scripts/lib/register-mem-blob.mjs','--test','--test-name-pattern=X1','scripts/test-lsr-001.mjs'],cwd=base,capture_output=True,text=True)
    caught = '# fail 1' in r.stdout
    msg=[l for l in r.stdout.splitlines() if "error: '" in l][:1]
    print(name, "CAUGHT" if caught else "not caught", msg[0].strip()[:110] if msg else "")
shutil.rmtree(base, ignore_errors=True)
