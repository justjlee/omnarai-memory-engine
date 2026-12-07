import json, sys, power2 as P
NSIM=6000
C=json.load(open('cost_per_pair.json'))['flagship']; per=C['per_instance_usd']; calls=C['http_calls_per_instance']
EL=json.load(open('elic_per_q.json'))['elic_per_q_usd']
opts=[('0 registered cell (24Q x1, sign, a/8)',24,1,'sign',0.05/8,0),('A 24Q x2 flip a.05',24,2,'flip',0.05,0),('B 24Q x3 flip a.05',24,3,'flip',0.05,0),
 ('C 24Q x4 flip a.05',24,4,'flip',0.05,0),('C6 24Q x6 flip a.05',24,6,'flip',0.05,0),('D 24Q x3 SIGN a.05',24,3,'sign',0.05,0),('E 48Q x2 flip a.05 (Freshness 002)',48,2,'flip',0.05,24)]
out={'nsim':NSIM,'seed':P.SEED,'tie':P.TIE,'rows':[]}
for name,nQ,r,test,al,newQ in opts:
  n=nQ*5*r; cost=n*per+newQ*EL
  row={'option':name,'instances':n,'calls':round(n*calls+newQ*4),'expected_usd':round(cost,2),'x1_5_usd':round(cost*1.5,2),'power':{}}
  for shape in ('exchangeable','nov_empirical','nov_half_shrunk'):
    for pb in (0.60,0.55):
      for sg in (0,0.5,1.0,1.5):
        if pb==0.55 and sg not in (0,1.0): continue
        for tau in (0,0.5,1.0):
          row['power'][f'{shape}|p{pb}|sigma{sg}|tau{tau}']=round(P.P(pb,tau,sg,r,nQ,test,al,shape,NSIM),2)
  out['rows'].append(row); print(name,flush=True)
# null checks and position bias
out['null']={'flip_a05_B_exch':round(P.P(0.5,0,0,3,24,'flip',0.05,'exchangeable',20000),3),'flip_a05_B_nov':round(P.P(0.5,0,0,3,24,'flip',0.05,'nov_empirical',20000),3)}
out['position_type1']={}
for d in (0.0,0.05,0.10,0.20):
  for r in (2,3,4):
    out['position_type1'][f'delta{d}|r{r}']={'fixed_slot_across_reasks':round(P.type1_position(d,r,24,True,0.05,20000),3),'reseeded_per_reask':round(P.type1_position(d,r,24,False,0.05,20000),3)}
json.dump(out,open('options2.json','w'),indent=1); print('done')
