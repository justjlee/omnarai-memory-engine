from fractions import Fraction as F
from math import comb
def binom(n,p): return [comb(n,k)*p**k*(1-p)**(n-k) for k in range(n+1)]
def prob(n,p,d,t):
    m=(n*t+99)//100; x=binom(n,p); y=binom(n,p-F(d,100))
    return sum((x[i]*sum(y[:i-m+1]) for i in range(m,n+1)), F(0))
for p in (F(1,2),F(4,5)):
    n=12; d=next(d for d in range(int(100*p)+1) if prob(n,p,d,20)>=F(4,5))
    print(f"p0={p} N_ARM=12 T1=20: needed step {(12*20+99)//100}/12; min drop for >=0.8: {d} pp; null pass {float(prob(n,p,0,20))*100:.3f}%")
