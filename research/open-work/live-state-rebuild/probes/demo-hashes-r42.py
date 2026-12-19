# TEST-ONLY (round 42 item 9A, Claude chat): each demo twice with the instrument in this checkout and twice with the one
# in OLD (a worktree of 3bd0e8b: git worktree add /tmp/old3bd 3bd0e8ba7ea1f1a0becab9cb3c6346de5af6eeaf, with node_modules
# linked); prints both hashes and whether only the pin fields differ. Run from the repository root:
#   python3 research/open-work/live-state-rebuild/probes/demo-hashes-r42.py /tmp/old3bd
import subprocess, hashlib, json, os, sys, glob, tempfile
def run(root):
    out={}
    for case in sorted(glob.glob(root+'/research/open-work/live-state-rebuild/demos/D*.TEST-ONLY.json')):
        name=os.path.basename(case).replace('.TEST-ONLY.json','')
        hs=[]
        for k in (1,2):
            d=tempfile.mkdtemp(); o=d+'/r.json'
            subprocess.run(['node',root+'/scripts/lsr-001.mjs','demo',case,'--out',o],cwd=root,check=True,capture_output=True)
            r=open(o,'rb').read(); dv=open(o+'.derived.json','rb').read()
            hs.append((hashlib.sha256(r).hexdigest(),hashlib.sha256(dv).hexdigest(),r,dv))
        out[name]=hs
    return out
OLD=sys.argv[1] if len(sys.argv)>1 else '/tmp/old3bd'
old=run(OLD); new=run(os.getcwd())
def norm(b):
    j=json.loads(b)
    def strip(x):
        if isinstance(x,dict): return {k:strip(v) for k,v in x.items() if k not in('instrument_sha256','rule_engine_commit','derived_sha256','values_sha256','rerun_of_values_sha256')}
        if isinstance(x,list): return [strip(v) for v in x]
        return x
    return json.dumps(strip(j),sort_keys=True)
rows=[]
for n in old:
    o,nw=old[n],new[n]
    same2=nw[0][0]==nw[1][0] and nw[0][1]==nw[1][1]
    resChanged=o[0][0]!=nw[0][0]; derChanged=o[0][1]!=nw[0][1]
    onlyPins = norm(o[0][2])==norm(nw[0][2]) and norm(o[0][3])==norm(nw[0][3])
    rows.append((n, nw[0][0][:12], nw[0][1][:12], 'yes' if same2 else 'NO', o[0][0][:12], o[0][1][:12], 'changed' if (resChanged or derChanged) else 'same', 'yes' if onlyPins else 'NO'))
print('case | new result sha256 | new derived sha256 | two runs identical | old result | old derived | vs 3bd0e8b | only the three pin fields differ')
for r in rows: print(' | '.join(r))
