"""T-430 R1 집계. python3 -I t430-r1-agg.py <jsonl…>. ± = 일차 묶음 짝 비교 표준오차(같은 일차·시드·봇 짝)"""
import json,sys,statistics as st
from collections import defaultdict,Counter
R=[json.loads(l) for p in sys.argv[1:] for l in open(p) if l.endswith('}\n')]
print('행',len(R),'오류',sum('err' in r for r in R)); R=[r for r in R if 'err' not in r]
B=[(1,5),(6,15),(16,27),(28,40),(41,64),(1,64)]; ARMS='ABCDEF'; BT=['disguise','novice','careless']
K={(r['day'],r['i'],r['bot'],r['arm']):r for r in R}
full={k[:3] for k in K if all((*k[:3],a) in K for a in ARMS)}; R=[r for r in R if (r['day'],r['i'],r['bot']) in full]; print('짝 완성',len(full))
F={'★2+':lambda r:r['s']>=2,'★3':lambda r:r['s']>=3,'적발':lambda r:r['o']=='caught','야근':lambda r:r['o']=='overtime','미달':lambda r:r['o']=='leave_short'}
def sel(a,b,arm,bt=None): return [r for r in R if a<=r['day']<=b and r['arm']==arm and (bt is None or r['bot']==bt)]
def m(x,f): return 100*sum(f(r) for r in x)/len(x) if x else float('nan')
def diff(a,b,p,q,f,bt=None):
    g=defaultdict(list)
    for k in full:
        if a<=k[0]<=b and (bt is None or k[2]==bt): g[k[0]].append(f(K[(*k,q)])-f(K[(*k,p)]))
    v=[sum(x)/len(x) for x in g.values()]; allv=[y for x in g.values() for y in x]
    return 100*sum(allv)/len(allv),100*st.stdev(v)/len(v)**.5 if len(v)>1 else 0
print('\n## 구간·봇·팔: ★2+/★3/적발/야근/미달 · 판 길이')
for a,b in B:
    for bt in BT+[None]:
        print(f'{a}~{b}|{bt or "합"}|'+'|'.join(f"{arm}(n{len(sel(a,b,arm,bt))}) "+'/'.join(f'{m(sel(a,b,arm,bt),f):.0f}' for f in F.values())+f" {st.mean(r['sec'] for r in sel(a,b,arm,bt)):.0f}s" for arm in ARMS))
print('\n## 짝 차이(p ±): A→B 화면, B→C 조작만(반응 같음), C→D 탭 고유 비용, A→D 전체, B→E 패드 반응, F→C 탭 반응, E→F 반응0 조작')
for a,b in B:
    for n in ['★2+','적발','야근']:
        print(f'{a}~{b}|{n}|'+'|'.join('%s→%s %+.1f ±%.1f'%(p,q,*diff(a,b,p,q,F[n])) for p,q in ['AB','BC','CD','AD','EB','FC','EF']))
for bt in BT:
    for n in ['★2+','적발','야근']: print(f'1~64 {bt}|{n}|'+'|'.join('%s→%s %+.1f ±%.1f'%(p,q,*diff(1,64,p,q,F[n],bt)) for p,q in ['AB','BC','CD','AD']))
print('\n## 할 일·긴장(판 합산): 판단 입력/판 · 초당 결정 · 모든 입력/판(방향 바꾸기 포함) · 무입력% 전체/판단만/누름 포함 · 걷기% 자리% 서있기% 행동% · 화면 위협% 자리 밖 위협% · 아슬아슬/판')
for a,b in B:
    for arm in 'ABCD':
        x=sel(a,b,arm); T=sum(r['dur'] for r in x); n=len(x); g=lambda f:sum(f(r) for r in x); A=lambda k:100*g(lambda r:r['aud'][k])/T
        go=lambda k:g(lambda r:r['k'].get(k,0))/n
        print(f"{a}~{b}|{arm}|{g(lambda r:r['nDec'])/n:.1f}|{g(lambda r:r['nDec'])/T:.3f}|{(g(lambda r:r['nDec'])+g(lambda r:r['k'].get('turn',0)))/n:.1f}|{100*g(lambda r:r['gapAll'])/T:.0f}/{100*g(lambda r:r['gapDec'])/T:.0f}/{100*g(lambda r:r['gapHold'])/T:.0f}|{A('moveSec'):.0f} {A('seatSec'):.0f} {A('stillSec'):.0f} {A('actSec'):.0f}|{A('threatSec'):.0f} {A('exposedSec'):.0f}|{g(lambda r:r['close'])/n:.2f}|출발 {go('go'):.1f} 정지 {go('stop'):.1f} 행동 {go('act'):.1f} 수락 {go('offer'):.2f}")
print('\n## 길막·공정성')
for arm in 'ABCDEF':
    x=[r for r in R if r['arm']==arm]; n=len(x); s=lambda f:sum(f(r) for r in x)
    lat=[l for r in x for l in r['lat']]
    print(arm,'판',n,'길막 정지/판 %.3f'%(s(lambda r:r['ts']['blockedStops'])/n),'1회+ 판 %.1f%%'%(100*s(lambda r:r['ts']['blockedStops']>0)/n),'최대',max(r['ts']['blockedStops'] for r in x),'| 화면 밖 시선',s(lambda r:r['fair']['off']),'화면 밖 상승',s(lambda r:r['fair']['offRise']),'전조 짧음',s(lambda r:r['fair']['short']),'무전조 look',s(lambda r:r['fair']['noTell']),'선행<0.4',s(lambda r:r['fair']['noLead']),'(화살표 대상',s(lambda r:r['fair']['noLeadArrow']),') / 시작',s(lambda r:r['fair']['onsets']),'| 원인불명 틱',s(lambda r:r['fair']['unexpl']),'중심 이탈',s(lambda r:r['cv']),'멈춘 뒤 이동 상승',s(lambda r:r['aud']['stopRiseTicks']),'| 전조→정지 ≤0.52 %.1f%% (n%d) 중앙 %.3f'%(100*sum(l<=.52+1e-6 for l in lat)/max(1,len(lat)),len(lat),st.median(lat) if lat else 0))
for arm in 'BCD':
    c=Counter()
    for r in R:
        if r['arm']==arm:
            for k,v in r['fair']['noLeadBy'].items(): c[k]+=v
    print(arm,'선행<0.4 원인',c.most_common(6))
    c=Counter()
    for r in R:
        if r['arm']==arm:
            for k,v in r['fair']['unexplBy'].items(): c[k]+=v
    print(arm,'원인불명',c.most_common(5))
print('\n## 적발 감사'); 
for arm in 'BCD':
    c=Counter(); un=[]
    for r in R:
        if r['arm']!=arm or r['o']!='caught': continue
        q=r['ca'] or {}; still=q.get('stillSec',-1); see=q.get('seeSec',-1)
        kind='걷는 중' if q.get('mode')=='moving' else '행동 중('+str(q.get('act'))+')' if q.get('act') else '말걸기' if q.get('mode')=='talked' else '멈춤'
        if str(r['cause']).startswith('gaze')==False: kind='즉시:'+str(r['cause']).split(':')[0]
        c[kind]+=1
        if kind=='멈춤': un.append((r['day'],r['i'],r['bot'],r['cause'],f"멈춘 지 {still:.2f} 본 지 {see:.2f} 마지막 정지 입력 {q.get('sinceStop',0):.2f}초 전 d{q.get('delta',0):.4f} {q.get('stage')} blk{q.get('blockWait')}"))
    print(arm,sum(c.values()),dict(c)); [print('   ',u) for u in un[:14]]
x=[r for r in R if r['day']>=6]
for arm in 'ABCD': y=[r['sec'] for r in x if r['arm']==arm]; print(arm,'6일+ 평균 %.1f 최대 %.1f'%(st.mean(y),max(y)))
for bt in BT: print('대표님 날',bt,{arm:f"{100*sum(r['o']!='caught' for r in z)/len(z):.0f}% ceoCaught {sum(r['ceoCaught'] for r in z)} n{len(z)}" for arm in 'ABCD' for z in [[r for r in R if r['ceoDay'] and r['arm']==arm and r['bot']==bt]] if z})
