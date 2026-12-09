"""Power of Freshness `old` vs `placebo`, flagship tier, under design options. $0, numpy only.
Model = record E (OMN-FP-1796492169960-a9e58a9e) = the registered oc script's model: per question true instance win
probability logistic(b + tau*z), z~N(0,1), b solved so the marginal win rate is pbar; each instance is a win, a loss, or
(with prob TIE) a tie; question outcome = sign(wins - losses). Tests: 'sign' = exact one-sided sign test on untied
question outcomes (registered); 'flip' = one-sided sign-flip randomisation test on per-question net score (wins-losses)/m.
alpha 0.05/8 is the Bonferroni lower bound on the registered Holm family of eight; 0.05 is a single dedicated test."""
import numpy as np, math, json, sys
from math import comb
SEED=20261205; TIE=0.02; NSIM=int(sys.argv[1]) if len(sys.argv)>1 else 20000
rng=np.random.default_rng(SEED)
def signp_table(n):
  # P(X>=f) for X~Bin(n,1/2), f=0..n
  c=np.array([comb(n,i) for i in range(n+1)],dtype=float)/2**n
  return np.cumsum(c[::-1])[::-1]
SP={n:signp_table(n) for n in range(0,200)}
_b={}
def solve_b(pbar,tau):
  k=(pbar,tau)
  if k in _b: return _b[k]
  zs=np.random.default_rng(1).standard_normal(400000); lo,hi=-6,6
  for _ in range(70):
    mid=(lo+hi)/2
    if (1/(1+np.exp(-(mid+tau*zs)))).mean()<pbar: lo=mid
    else: hi=mid
  _b[k]=(lo+hi)/2; return _b[k]
def draw(pbar,tau,m,nQ,nsim):
  b=solve_b(pbar,tau); z=rng.standard_normal((nsim,nQ)); p=1/(1+np.exp(-(b+tau*z)))
  # among non-tied instances win prob p; ties with prob TIE
  nt=rng.binomial(m,1-TIE,size=(nsim,nQ)); w=rng.binomial(nt,p); l=nt-w
  return w,l,m
def power_sign(w,l,alpha):
  f=(w>l).sum(1); s=(w<l).sum(1); n=f+s
  pv=np.array([SP[int(nn)][int(ff)] for ff,nn in zip(f,n)])
  return float((pv<alpha).mean())
FLIPS=None
def power_flip(w,l,m,alpha,K=4000):
  global FLIPS
  d=(w-l)/m; nQ=d.shape[1]
  if FLIPS is None or FLIPS.shape[1]!=nQ: FLIPS=np.random.default_rng(7).choice([-1.0,1.0],size=(K,nQ))
  obs=d.sum(1); null=FLIPS@d.T   # K x nsim
  pv=((null>=obs[None,:]-1e-12).sum(0)+1)/(K+1)
  return float((pv<alpha).mean())
def P(pbar,tau,r,nQ,test,alpha,nsim=NSIM):
  w,l,m=draw(pbar,tau,5*r,nQ,nsim)
  return power_sign(w,l,alpha) if test=='sign' else power_flip(w,l,m,alpha)
if __name__=='__main__':
  res={'seed':SEED,'tie_rate':TIE,'nsim':NSIM,'rows':[]}
  print(f'nsim={NSIM} seed={SEED} tie={TIE}')
  # 0. check against record E (flagship, 24 Q, m=5, alpha/8): 0.174/0.138/0.094 at pbar .60
  print('CHECK vs record E, registered cell (24 Q x 5 instances, sign, alpha/8):',[round(P(0.60,t,1,24,'sign',0.05/8),3) for t in (0,0.5,1.0)])
  grid=[]
  for nQ in (24,48,72):
    for r in (1,2,3,4,6,8):
      for test in ('sign','flip'):
        for alpha,al in ((0.05/8,'a/8 (in Holm family)'),(0.05,'0.05 (dedicated)')):
          row={'nQ':nQ,'replicates':r,'instances_per_q':5*r,'test':test,'alpha':al}
          for pbar in (0.60,0.55):
            for tau in (0,0.5,1.0):
              row[f'p{pbar}_t{tau}']=round(P(pbar,tau,r,nQ,test,alpha),3)
          res['rows'].append(row); print(json.dumps(row))
  json.dump(res,open('power_grid.json','w'),indent=1)
