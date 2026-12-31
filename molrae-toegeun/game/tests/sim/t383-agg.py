# python3 -I t383-agg.py <out_dir> [정책...]
import json,glob,sys,statistics as st
rows=[json.loads(l) for f in glob.glob(sys.argv[1]+'/p-*.jsonl') for l in open(f)]
err=[r for r in rows if 'error' in r]
print('판',len(rows),'오류',len(err))
if err: print(err[0])
rows=[r for r in rows if 'error' not in r]
base={(r['day'],r['i'],r['bot']):r for r in rows if r['pol']=='ignore'}
pols=sys.argv[2:] or sorted({r['pol'] for r in rows if r['pol']!='ignore'})
def m(x): return sum(x)/len(x) if x else 0
def line(tag,pairs):
    A=[a for a,_ in pairs];B=[b for _,b in pairs]
    f=lambda R,fn:100*m([1 if fn(r) else 0 for r in R])
    sa,sb=m([r['slack'] for r in A]),m([r['slack'] for r in B])
    out=f"{tag:28s} n={len(A):4d}"
    for nm,fn in (('성공',lambda r:r['outcome'] in('leave','leave_short')),('2+',lambda r:r['stars']>=2),('3',lambda r:r['stars']>=3),('적발',lambda r:r['outcome']=='caught')):
        out+=f" | {nm} {f(A,fn):5.1f}->{f(B,fn):5.1f} ({f(B,fn)-f(A,fn):+5.1f})"
    out+=f" | 길이 {m([r['timeSec'] for r in B])-m([r['timeSec'] for r in A]):+5.2f}s max {max(r['timeSec'] for r in B):.1f} | 점수 {sa:.0f}->{sb:.0f} ({100*(sb-sa)/sa if sa else 0:+.1f}%)"
    print(out)
for p in pols:
    X=[(base[(r['day'],r['i'],r['bot'])],r) for r in rows if r['pol']==p and (r['day'],r['i'],r['bot']) in base]
    print('\n== 정책',p)
    days=sorted({a['day'] for a,_ in X});bots=sorted({a['bot'] for a,_ in X})
    line('전체',X)
    for b in bots: line(b,[x for x in X if x[0]['bot']==b])
    for d in days: line(f'{d}일',[x for x in X if x[0]['day']==d])
    for d in days:
        for b in bots: line(f'  {d}일 {b}',[x for x in X if x[0]['day']==d and x[0]['bot']==b])
    for tag,fn in (('7~15일',lambda d:7<=d<=15),('16~64일',lambda d:16<=d<=64)):
        S=[x for x in X if fn(x[0]['day'])]
        if S: line(tag,S)
    B=[b for _,b in X]
    print('판당 줍기',round(m([b.get('pick',0) for b in B]),2),'/ 배치',round(m([b['placed'] for b in B]),2),'조합',round(m([b.get('make',0) for b in B]),2),'폴백',sum(b['fb'] for b in B))
    keys=sorted({k for b in B for k in b if k[:2] in('u_','b_')})
    print({k:sum(b.get(k,0) for b in B) for k in keys})
    c=[x for x in X if x[0]['ceoStarted']]
    if c: print('대표님 순시 판',len(c),'순시 중 적발',sum(a['ceoCaught'] for a,_ in c),'->',sum(b['ceoCaught'] for _,b in c))
    for k in ('onsetNoLead','lookShortTell','lookWithoutTell','offGaze','unexplained'):
        print(k,sum(a[k] for a,_ in X),'->',sum(b[k] for _,b in X),end='; ')
    print()
if any(r['pol']=='off' for r in rows):
    off=[r for r in rows if r['pol']=='off']
    diff=[r for r in off if any(r[k]!=base[(r['day'],r['i'],r['bot'])][k] for k in ('outcome','stars','timeSec','slack','peak','work','susHash'))]
    print('craft 끔 vs 무시 봇 불일치',len(diff),'/',len(off))
    for r in diff[:5]: b=base[(r['day'],r['i'],r['bot'])]; print(r['day'],r['i'],r['bot'],{k:(r[k],b[k]) for k in ('outcome','stars','timeSec','slack','peak','work')},b.get('pick'))
