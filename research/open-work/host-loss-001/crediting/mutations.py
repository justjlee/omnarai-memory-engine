# Round 48 item 9A (Claude chat, Anthropic, Claude Opus 5.5; 20 Dec 2026; curator-prompted; initiated by xz).
# Hand mutations of scripts/lib/host-loss-crediting.mjs, each followed by the crediting suite; restores the file.
# Run from the repository root: python3 research/open-work/host-loss-001/crediting/mutations.py
import sys,subprocess,shutil
p='scripts/lib/host-loss-crediting.mjs'
orig=open(p).read()  # the file as committed; restored at the end, and on any error
import atexit; atexit.register(lambda: open(p,'w').write(orig))
muts={
"MUT-1 no byte-for-byte re-score": ('need(rescored === given, "RESCORE_MISMATCH"','need(true || rescored === given, "RESCORE_MISMATCH"'),
"MUT-2 verdict not compared": ('need(r.verdict === verdict, "VERDICT_MISMATCH"','need(true || r.verdict === verdict, "VERDICT_MISMATCH"'),
"MUT-3 no LATE check": ('need(t(receipt.executed_at) <= t(cutoff), "LATE"','need(true, "LATE"'),
"MUT-4 fake network not a mark": ('if (log.network !== "real") marks.push','if (false) marks.push'),
"MUT-5 attempt 2 without predecessor": ('need(predecessorBytes != null, "PREDECESSOR", "attempt 2','need(true, "PREDECESSOR", "attempt 2'),
"MUT-6 INCONCLUSIVE not refused first (the second guard stays)": ('need(receipt.verdict !== "INCONCLUSIVE", "INCONCLUSIVE"','need(true, "INCONCLUSIVE"'),
"MUT-6b both INCONCLUSIVE guards removed": ('need(answer !== undefined, "INCONCLUSIVE"','need(true, "INCONCLUSIVE"'),
"MUT-7 capture act-time order dropped": ('need(t(pins.m1_act_at) <= t(log.started_at), "BAD_TIME"','need(true, "BAD_TIME"'),
"MUT-8 subject may be a run file": ('need(!runHashes.includes(subject.content_sha256), "BAD_SUBJECT"','need(true, "BAD_SUBJECT"'),
}
for name,(a,b) in muts.items():
    assert orig.count(a)==1,name
    src=orig.replace(a,b)
    if name.startswith('MUT-6b'): src=src.replace('need(receipt.verdict !== "INCONCLUSIVE", "INCONCLUSIVE"','need(true, "INCONCLUSIVE"')
    open(p,'w').write(src)
    r=subprocess.run(['node','--test','scripts/test-host-loss-crediting.mjs'],capture_output=True,text=True)
    fails=[l for l in r.stdout.splitlines() if l.startswith('not ok')]
    print(name, '->', len(fails), 'failing:', '; '.join(f.split(' - ',1)[1][:60] for f in fails[:4]))
open(p,'w').write(orig)
