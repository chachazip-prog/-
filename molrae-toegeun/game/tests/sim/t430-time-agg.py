"""T-430 근무 시간 배율 집계. python3 -I t430-time-agg.py <jsonl…>"""
import json,sys,statistics as st
from collections import defaultdict
R=[];err=0
for p in sys.argv[1:]:
    for l in open(p):
        r=json.loads(l)
        if 'err' in r: err+=1; continue
        R.append(r)
B=[(1,5),(6,15),(16,27),(28,40),(41,64)]
bn=lambda d: next(f'{a}~{b}' for a,b in B if a<=d<=b)
C=['m1','m1.25','m1.5','m1.75','e1.5']
pct=lambda n,d: 100*n/d if d else float('nan')
def se(x,n): return 100*((x/100*(1-x/100)/n)**.5) if n else 0
def cl(rows,f):
    """일차 묶음 표준오차(같은 일차 판은 서로 닮음)"""
    g=defaultdict(list)
    for r in rows: g[r['day']].append(f(r))
    m=[sum(v)/len(v) for v in g.values()]
    return (100*st.stdev(m)/len(m)**.5) if len(m)>1 else 0
print('행',len(R),'오류',err)
base=[r for r in R if r['bot']!='all']
print('\n## 배율별 (봇 3종 합)')
print('구간|조건|판|근무초|미션 필수/전체|필수+업무 완료%|±|전체 미션+업무(all 봇)%|★2+%|±|★3%|적발%|야근%|미달퇴근%|판 길이 평균/최대|무입력%(판)|무입력%(근무)|완료 뒤 남는 초 중앙')
for a,b in B+[(1,64)]:
    for c in C:
        x=[r for r in base if r['cond']==c and a<=r['day']<=b]; y=[r for r in R if r['bot']=='all' and r['cond']==c and a<=r['day']<=b]
        if not x: continue
        n=len(x); f=lambda q: pct(sum(q(r) for r in x),n)
        done=f(lambda r:r['readyReq'] is not None); s2=f(lambda r:r['s']>=2)
        spare=[r['L']-r['readyReq'] for r in x if r['readyReq'] is not None]
        print(f"{a}~{b}|{c}|{n}|{st.mean(r['L'] for r in x):.1f}|{st.mean(r['req'] for r in x):.2f}/{st.mean(r['tot'] for r in x):.1f}|{done:.1f}|{cl(x,lambda r:r['readyReq'] is not None):.1f}|{pct(sum(r['readyAll'] is not None for r in y),len(y)):.1f}|{s2:.1f}|{cl(x,lambda r:r['s']>=2):.1f}|{f(lambda r:r['s']>=3):.1f}|{f(lambda r:r['o']=='caught'):.1f}|{f(lambda r:r['o']=='overtime'):.1f}|{f(lambda r:r['o']=='leave_short'):.1f}|{st.mean(r['sec'] for r in x):.1f}/{max(r['sec'] for r in x):.0f}|{pct(sum(r['gap'] for r in x),sum(r['dur'] for r in x)):.1f}|{pct(sum(r['dGap'] for r in x),sum(r['dDur'] for r in x)):.1f}|{st.median(spare) if spare else float('nan'):.1f}")
print('\n## 봇별 필수+업무 완료% / ★2+% / 적발% / 야근%')
for a,b in B:
    for bt in ['disguise','novice','careless','all']:
        o=[]
        for c in C:
            x=[r for r in R if r['bot']==bt and r['cond']==c and a<=r['day']<=b]
            n=len(x); g=lambda q: pct(sum(q(r) for r in x),n)
            o.append(f"{c}: {g(lambda r:r['readyReq'] is not None):.0f}/{g(lambda r:r['s']>=2):.0f}/{g(lambda r:r['o']=='caught'):.0f}/{g(lambda r:r['o']=='overtime'):.0f}")
        print(f'{a}~{b}|{bt}|'+'|'.join(o))
print('\n## 필요한 시간(끝만 +90초, 지금 시각표): 필수+업무(위장 봇) / 전체 미션+업무(all 봇). 적발로 끊긴 판은 못 끝낸 것으로 침')
def q(v,p,n):
    v=sorted(v)
    if not v or not n: return '-'
    k=p*n; i=int(k+.999999)-1
    return f'{v[i]:.1f}' if i<len(v) else '도달 못 함'
for a,b in B:
    o=[]
    for bt,key in (('disguise','readyReq'),('all','readyAll'),('all','resolved')):
        x=[r for r in R if r['cond']=='need' and r['bot']==bt and a<=r['day']<=b]; v=[r[key] for r in x if r[key] is not None]
        o.append(f"{key}: n{len(x)} 끝냄 {pct(len(v),len(x)):.0f}% 중앙 {q(v,.5,len(x))} 80% {q(v,.8,len(x))} | 끝낸 판만 중앙 {q(v,.5,len(v))} 80% {q(v,.8,len(v))}")
    L=st.mean(r['L']-90 for r in R if r['cond']=='need' and a<=r['day']<=b)
    print(f'{a}~{b}|지금 근무 {L:.1f}|'+' || '.join(o))
print('\n## 근무 1/4 구간별: 위협 노출 초 비율(%) · 방해 시작 수/판 · 입력 수/판')
for a,b in B:
    for c in C:
        x=[r for r in base if r['cond']==c and a<=r['day']<=b]
        if not x: continue
        full=[r for r in x if r['ev']['sec'][3]>0]
        f=lambda k: ' '.join(f"{pct(sum(r['ev'][k][j] for r in x),sum(r['ev']['sec'][j] for r in x)):.1f}" for j in range(4))
        print(f"{a}~{b}|{c}|위협 {f('thr')}|시선 {f('gaze')}|방해 "+' '.join(f"{sum(r['ev']['int'][j] for r in x)/len(x):.2f}" for j in range(4))+'|입력 '+' '.join(f"{sum(r['inQ'][j] for r in x)/len(x):.1f}" for j in range(4)))
print('\n## 필수+업무를 못 끝낸 이유(m1, 봇 3종): 적발로 끊김 / 미션만 / 업무만 / 둘 다')
for a,b in B:
    x=[r for r in base if r['cond']=='m1' and a<=r['day']<=b]; z=[r for r in x if r['readyReq'] is None]
    k=defaultdict(int)
    for r in z: k['적발' if r['caughtAt'] is not None and r['o']=='caught' and r['ev']['sec'][3]==0 else ('미션' if r['misAt'] is None else '')+('업무' if r['workAt'] is None else '') or '순서']+=1
    print(f'{a}~{b}',len(x),dict(k))
print('\n## 야근 판 중 근무 안에 필수+업무를 이미 끝낸 비율(= 퇴근 구간에서 늦은 것), 퇴근 구간 초(칼퇴 판)')
for a,b in B:
    o=[]
    for c in C:
        x=[r for r in base if r['cond']==c and a<=r['day']<=b]; z=[r for r in x if r['o']=='overtime']; lv=[r['leave'] for r in x if r['leave']]
        o.append(f"{c}: {pct(sum(r['readyReq'] is not None for r in z),len(z)):.0f}%({len(z)}) {st.mean(lv) if lv else 0:.1f}초")
    print(f'{a}~{b}|'+'|'.join(o))
print('\n## 필수 미션 수가 바뀐 날', {c:sorted({r['day'] for r in R if r['cond']==c and r['req']!=next(q['req'] for q in R if q['day']==r['day'] and q['cond']=='m1')}) for c in C})
print('\n## 일차별 m1 필수+업무 완료% (봇 3종)')
d=defaultdict(list)
for r in base:
    if r['cond']=='m1': d[r['day']].append(r['readyReq'] is not None)
print(' '.join(f'{k}:{pct(sum(v),len(v)):.0f}' for k,v in sorted(d.items())))
