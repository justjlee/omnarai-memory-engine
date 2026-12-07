"""Power v2 for the Freshness add-on ($0, numpy). Fixes three things the Dec-5 model (power.py, record E) left out:
 (1) a (question, consumer) random effect sigma_qc: re-asking the same consumer on the same question with the same peer bundle is NOT 3 independent
     draws if that consumer reliably likes or dislikes that bundle (reviewer: Gemini c27de160);
 (2) consumer main effects. November's flagship data are wildly uneven across the five consumers (see consumers.json), which the exchangeable
     model ignored;
 (3) a judge position bias, and the type-I error of the sign-flip test when the X/Y slot is fixed across re-asks vs re-seeded per re-ask
     (reviewers: Cleo ca18dab1, Gemini c27de160).
Model per instance: P(old wins | not tie) = logistic(b + off_c + tau*z_q + sigma*u_qc), b solved so the marginal rate is pbar; tie prob 0.02.
Tests as in power.py: 'sign' (registered, exact) and 'flip' (exact-in-spirit randomisation on per-question net score)."""
import numpy as np, json, sys
import power
SEED=20261206; TIE=0.02
rng=np.random.default_rng(SEED)
CONS=json.load(open('consumers.json'))
OFF_NOV=np.array([CONS['logit_offset'][k] for k in CONS['order']])
SHAPES={'exchangeable':np.zeros(5),'nov_empirical':OFF_NOV,'nov_half_shrunk':OFF_NOV*0.5}
_b={}
def solve_b(pbar,s,off):
  k=(pbar,round(s,6),tuple(np.round(off,4)))
  if k in _b: return _b[k]
  eff=np.random.default_rng(1).standard_normal(300000)*s; lo,hi=-9,9
  for _ in range(60):
    mid=(lo+hi)/2
    m=np.mean([ (1/(1+np.exp(-(mid+o+eff)))).mean() for o in off])
    if m<pbar: lo=mid
    else: hi=mid
  _b[k]=(lo+hi)/2; return _b[k]
def draw(pbar,tau,sigma,r,nQ,nsim,shape):
  off=SHAPES[shape]; b=solve_b(pbar,float(np.hypot(tau,sigma)),off)
  z=rng.standard_normal((nsim,nQ,1)); u=rng.standard_normal((nsim,nQ,5))
  p=1/(1+np.exp(-(b+off[None,None,:]+tau*z+sigma*u)))
  nt=rng.binomial(r,1-TIE,size=(nsim,nQ,5)); w=rng.binomial(nt,p); l=nt-w
  return w.sum(2),l.sum(2),5*r
def P(pbar,tau,sigma,r,nQ,test,alpha,shape,nsim):
  w,l,m=draw(pbar,tau,sigma,r,nQ,nsim,shape)
  return power.power_sign(w,l,alpha) if test=='sign' else power.power_flip(w,l,m,alpha)
def type1_position(delta,r,nQ,fixed,alpha,nsim):
  """Null: old and placebo equally good (rate 0.5 before position). A judge majority favours slot X with probability 0.5+delta.
  fixed=True: each (question, consumer) cell has one X/Y assignment for all r re-asks (the Dec-5 add-on). False: re-seeded per re-ask."""
  s=rng.integers(0,2,size=(nsim,nQ,5,1 if fixed else r))*2-1   # +1: old in X
  p=0.5+delta*s; p=np.broadcast_to(p,(nsim,nQ,5,r))
  nt=rng.binomial(1,1-TIE,size=(nsim,nQ,5,r)); w=rng.binomial(nt,p); l=nt-w
  return power.power_flip(w.sum((2,3)),l.sum((2,3)),5*r,alpha)
