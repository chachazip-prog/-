"""T-438 집계. python3 -I t438-time-agg.py [--days] <jsonl…>"""
import json,sys,statistics as st
from collections import defaultdict
a=sys.argv[1:]; days='--days' in a
R=[json.loads(l) for p in a if p!='--days' for l in open(p)]
B=[(1,5),(6,15),(16,27),(28,40),(41,64),(1,64)]
P=lambda x,f: 100*sum(1 for r in x if f(r))/len(x) if x else float('nan')
print('구간|봇|판|근무초|미션 2개+업무%|필수+업무%|★2+%|★3%|적발%|야근%|판 평균/최대')
for bt in dict.fromkeys(r['bot'] for r in R):
    for lo,hi in B:
        x=[r for r in R if r['bot']==bt and lo<=r['day']<=hi]
        if not x: continue
        print(f"{lo}~{hi}|{bt}|{len(x)}|{st.mean(r['L'] for r in x):.1f}|{P(x,lambda r:r['ready2'] is not None):.1f}|{P(x,lambda r:r['readyReq'] is not None):.1f}|{P(x,lambda r:r['s']>=2):.1f}|{P(x,lambda r:r['s']>=3):.1f}|{P(x,lambda r:r['o']=='caught'):.1f}|{P(x,lambda r:r['o']=='overtime'):.1f}|{st.mean(r['sec'] for r in x):.1f}/{max(r['sec'] for r in x):.1f}")
F=defaultdict(int); A=defaultdict(float)
for r in R:
    for k,v in r['fair'].items(): F[k]+=v
    for k,v in r['aud'].items(): A[k]+=v
print('공정성',dict(F),'정지 감사',dict(A))
if days:
    d=defaultdict(list)
    for r in R: d[r['day'],r['bot']].append(r)
    for (k,bt),x in sorted(d.items()):
        fails=defaultdict(int)
        for r in x:
            for f in r['fails']: fails[f]+=1
        r0=x[0]
        print(k,bt,'대표' if r0['ceo'] else '',f"L{r0['L']} 필수{r0['req']} 2개+업무 {P(x,lambda r:r['ready2'] is not None):.0f}% 적발 {P(x,lambda r:r['o']=='caught'):.0f}% 최대 {max(r['sec'] for r in x):.0f}",list(zip(r0['ids'],r0['unlock'])),'2번째',sorted(r['doneAt'][1] for r in x if len(r['doneAt'])>1)[::max(1,len(x)//4)],dict(fails))
