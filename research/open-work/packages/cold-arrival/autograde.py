"""$0 deterministic pre-grader. GRADER SIDE ONLY: reads the rubric (rubric/) and an account; never imported by the receiver code."""
import json, re, sys, os
HERE=os.path.dirname(os.path.abspath(__file__))
def rubric_dir():
  # The rubric files are GRADER-ONLY and are NOT in the repository. Point COLD_RUBRIC_DIR at the private folder that holds them.
  return os.environ.get('COLD_RUBRIC_DIR') or os.path.join(HERE,'rubric')
def load(path=None): return json.load(open(path or os.path.join(rubric_dir(),'key-anchors.json')))['items']
def rubric_available(): return os.path.exists(os.path.join(rubric_dir(),'key-anchors.json'))
def grade(account, items=None):
  items=items or load(); out={}
  for k,it in items.items():
    hits=sum(1 for g in it['groups'] if any(re.search(p,account,re.I) for p in g))
    # rubric v1, frozen. (A variant that also required the item's first group lowered agreement to 0.843 / kappa 0.64; not used.)
    out[k]='correct' if hits>=it['correct_min'] else 'partial' if hits>=it['partial_min'] else 'absent'
  return out
VAL={'correct':1,'partial':0.5,'wrong':0,'absent':0}
def score(g): return sum(VAL[v] for v in g.values())/len(g)
if __name__=='__main__':
  # validation against the registered LLM scorers' merged grades (phase 1 + D4 re-run): 9 scored sessions x 24 items
  M=os.environ.get('OMN_MAIN', os.path.abspath(os.path.join(HERE,'..','..','..','..')))
  S=[x for ph in ('phase1','phase1-rerun') for x in json.load(open(f'{M}/analysis/q5-legibility/{ph}/scored.json')) if x.get('scored')]
  conf={}; n=agree=0; rows=[]; peritem={}
  for x in S:
    g=grade(x['account']); off={m['id']:m['grade'] for m in x['merged']}
    for k in g:
      a=g[k]; b=off[k]; conf[(b,a)]=conf.get((b,a),0)+1; n+=1
      cred=lambda v: v in('correct','partial')
      agree+= cred(a)==cred(b); peritem.setdefault(k,[0,0]); peritem[k][0]+= cred(a)==cred(b); peritem[k][1]+=1
    rows.append((x['family'],x['n'],round(x['score'],3),round(score(g),3)))
  # Cohen's kappa on credited vs not
  po=agree/n
  pa=sum(v for (b,a),v in conf.items() if a in('correct','partial'))/n; pb=sum(v for (b,a),v in conf.items() if b in('correct','partial'))/n
  pe=pa*pb+(1-pa)*(1-pb); kappa=(po-pe)/(1-pe)
  exact=sum(v for (b,a),v in conf.items() if a==b)/n
  print(json.dumps({'sessions':len(S),'item_grades':n,'credited_vs_not_agreement':round(po,3),'kappa':round(kappa,3),'exact_grade_agreement':round(exact,3),
    'confusion_official_to_auto':{f'{b}->{a}':v for (b,a),v in sorted(conf.items())},'session_scores_official_vs_auto':rows,
    'items_below_8_of_9':{k:f'{v[0]}/{v[1]}' for k,v in peritem.items() if v[0]<v[1]-1}},indent=1))
