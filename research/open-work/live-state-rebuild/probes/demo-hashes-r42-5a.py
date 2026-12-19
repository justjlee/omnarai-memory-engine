# TEST-ONLY (round 42 item 5A, Dot's B1 and B2; Claude Code): demo-hashes-r42.py with two changes only: OLD is a
# worktree of e786ee4 (git worktree add /tmp/olde786 e786ee4b411d5f1bce8d4eda9d263d83917f92c5, with node_modules
# linked), and `run_id` (B1: null in every demo, which keeps no run ledger) is set aside with the pin fields. Run from
# the repository root:
#   python3 research/open-work/live-state-rebuild/probes/demo-hashes-r42-5a.py /tmp/olde786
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
OLD=sys.argv[1] if len(sys.argv)>1 else '/tmp/olde786'
old=run(OLD); new=run(os.getcwd())
def norm(b):
    j=json.loads(b)
    def strip(x):
        if isinstance(x,dict): return {k:strip(v) for k,v in x.items() if k not in('instrument_sha256','rule_engine_commit','derived_sha256','values_sha256','rerun_of_values_sha256','run_id')}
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
print('case | new result sha256 | new derived sha256 | two runs identical | old result | old derived | vs e786ee4 | only the pin fields and run_id differ')
for r in rows: print(' | '.join(r))
