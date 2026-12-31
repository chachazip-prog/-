"""T-439 집계(95% 오차 = 일차를 묶음으로 본 군집 표준오차, 일차별은 Wilson). python3 -I t439-agg.py [--days] <jsonl…>"""
import json,sys,math,statistics as st
from collections import defaultdict
a=sys.argv[1:]; days='--days' in a
R=[json.loads(l) for p in a if p!='--days' for l in open(p)]
E=[r for r in R if 'err' in r]; R=[r for r in R if 'err' not in r]
if E: print('오류판',len(E),E[0])
B=[(1,5),(6,15),(16,27),(28,40),(41,64),(1,64)]
M={'2개+업무':lambda r:r['ready2'] is not None,'필수+업무':lambda r:r['readyReq'] is not None,'★2+':lambda r:r['s']>=2,'★3':lambda r:r['s']>=3,'적발':lambda r:r['o']=='caught','야근':lambda r:r['o']=='overtime'}
def pc(x,f):
    n=len(x); m=sum(map(f,x))/n; d=defaultdict(list)
    for r in x: d[r['day']].append(f(r))
    w=sum(m*(1-m)/n for _ in [0])  # 시드 표집 오차(일차 고정)
    v=sum((len(q)/n)**2*(sum(q)/len(q))*(1-sum(q)/len(q))/len(q) for q in d.values())
    return f"{100*m:.1f}±{196*math.sqrt(v):.1f}"
print('구간|봇|판|근무|'+'|'.join(M)+'|판 평균/최대')
bots=list(dict.fromkeys(r['bot'] for r in R))
for bt in bots:
    for lo,hi in B:
        x=[r for r in R if r['bot']==bt and lo<=r['day']<=hi]
        if x: print(f"{lo}~{hi}|{bt}|{len(x)}|{st.mean(r['L'] for r in x):.1f}|"+'|'.join(pc(x,f) for f in M.values())+f"|{st.mean(r['sec'] for r in x):.1f}/{max(r['sec'] for r in x):.1f}")
F=defaultdict(int); U=defaultdict(int)
for r in R:
    for k,v in r['fair'].items(): F[k]+=v
    for k,v in r['uby'].items(): U[k]+=v
    F['stopRise']+=r['aud']['stopRise']
print('공정성',dict(F),dict(U)); m=max(R,key=lambda r:r['sec']); print('가장 긴 판',m['day'],m['i'],m['bot'],m['sec'], '90초 초과',sum(r['sec']>90 for r in R))
if days:
    d=defaultdict(list)
    for r in R: d[r['day']].append(r)
    print('날|근무|필수|미션(해금)|'+'|'.join(f'{b} 2개+업무' for b in bots)+'|★2+|★3|적발|야근|최대초|실패 원인')
    for k,x in sorted(d.items()):
        r0=x[0]; fl=defaultdict(int)
        P=lambda y,f:100*sum(map(f,y))/len(y) if y else 0
        for r in x:
            if r['ready2'] is None:
                fl['적발' if r['o']=='caught' and len(r['doneAt'])<r['goal'] and r['leaveStart']<0 else '업무' if len(r['doneAt'])>=r['goal'] else ','.join(sorted(r['fails'])) or '시간']+=1
        print(f"{k}{'대' if r0['ceo'] else ''}|{r0['L']}|{r0['req']}|{' '.join(f'{i}@{u:g}'+('?' if i in r0['hid'] else '') for i,u in zip(r0['ids'],r0['unlock']))}|"+'|'.join(f"{P([r for r in x if r['bot']==b],M['2개+업무']):.0f}" for b in bots)+f"|{P(x,M['★2+']):.0f}|{P(x,M['★3']):.0f}|{P(x,M['적발']):.0f}|{P(x,M['야근']):.0f}|{max(r['sec'] for r in x):.0f}|{sorted(fl.items(),key=lambda t:-t[1])[:3]}")
