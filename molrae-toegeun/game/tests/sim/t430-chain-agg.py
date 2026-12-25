"""T-430 chain 봇(미션 이어서) 집계"""
import json,sys,statistics as st
R=[json.loads(l) for p in sys.argv[1:] for l in open(p)]; print(len(R),'오류',sum('err' in r for r in R)); R=[r for r in R if 'err' not in r]
def q(v,p,n):
    v=sorted(v);i=int(p*n+.999999)-1
    return f'{v[i]:.1f}' if 0<=i<len(v) else '도달 못 함'
for a,b in [(1,5),(6,15),(16,27),(28,40),(41,64)]:
    for c in ['m1','m1.25','m1.5','m1.75','m2','m2.25']:
        x=[r for r in R if r['cond']==c and a<=r['day']<=b]; n=len(x); f=lambda k:100*sum(k(r) for r in x)/n
        print(f"{a}~{b}|{c}|n{n}|근무 {st.mean(r['L'] for r in x):.1f}|전체+업무 {f(lambda r:r['readyAll'] is not None):.0f}%|필수+업무 {f(lambda r:r['readyReq'] is not None):.0f}%|평균 미션 {st.mean(r['ms'] for r in x):.2f}/{st.mean(r['tot'] for r in x):.2f}|★2+ {f(lambda r:r['s']>=2):.0f}|적발 {f(lambda r:r['o']=='caught'):.0f}|야근 {f(lambda r:r['o']=='overtime'):.0f}|판 {st.mean(r['sec'] for r in x):.0f}/{max(r['sec'] for r in x):.0f}|무입력 {100*sum(r['gap'] for r in x)/sum(r['dur'] for r in x):.0f}%")
    x=[r for r in R if r['cond']=='need' and a<=r['day']<=b]; v=[r['readyAll'] for r in x if r['readyAll'] is not None]; w=[r['readyReq'] for r in x if r['readyReq'] is not None]; z=[r['resolved'] for r in x if r['resolved'] is not None]
    fl={}
    for r in x:
        for k in r['fails']: k=k.split(':'); fl[k[0]+':'+k[1]]=fl.get(k[0]+':'+k[1],0)+1
    print(f"  need n{len(x)}: 전체+업무 끝냄 {100*len(v)/len(x):.0f}% 전체 판 기준 중앙 {q(v,.5,len(x))} 80% {q(v,.8,len(x))} / 끝낸 판만 {q(v,.5,len(v))} {q(v,.8,len(v))} | 정리(성공·실패) 중앙 {q(z,.5,len(x))} 80% {q(z,.8,len(x))} | 실패 {sorted(fl.items(),key=lambda t:-t[1])[:4]}")
