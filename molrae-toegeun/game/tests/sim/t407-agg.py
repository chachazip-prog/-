# T-407 집계: python3 -I t407-agg.py <rows.jsonl...>
import json, sys
from collections import defaultdict
rows = [json.loads(l) for f in sys.argv[1:] for l in open(f) if l.strip()]
def pct(a, n): return f"{100*a/n:.1f}" if n else "-"
def grp(sel, key):
    g = defaultdict(list)
    for r in sel: g[key(r)].append(r)
    return g
def s2(rs): return sum(r['stars'] >= 2 for r in rs)
def s3(rs): return sum(r['stars'] >= 3 for r in rs)
RANKS = ['manager', 'deputy_general_manager', 'general_manager', 'executive']
cfgs = sorted({r['cfg'] for r in rows}, key=['off','A','B','C','ABC'].index)
print("## 구성×봇 전체")
print("| 구성 | 봇 | n | ★2+ | ★3 | 업무 | 들킴/판 | 말걸기/판 | 막판비율 | 짝꿍되돌림/짝꿍판 |")
print("|---|---|---|---|---|---|---|---|---|---|")
for c in cfgs:
    for p in ['deadline', 'rough', 'idle']:
        rs = [r for r in rows if r['cfg'] == c and r['pol'] == p]
        if not rs: continue
        tells = sum(r['tells'] for r in rs); fa = sum(r['finActs'] for r in rs)
        bd = [r for r in rs if r['buddyTell'] or r['buddyRevert']]
        print(f"| {c} | {p} | {len(rs)} | {pct(s2(rs),len(rs))} | {pct(s3(rs),len(rs))} | {sum(r['work'] for r in rs)/len(rs):.3f} | {sum(r['caught'] for r in rs)/len(rs):.2f} | {sum(r['talks'] for r in rs)/len(rs):.2f} | {pct(fa,tells) if 'A' in c else '-'} | {sum(r['buddyRevert'] for r in bd)}/{len(bd)} |")
for c in cfgs:
    print(f"\n## {c}: 직급별(마감 봇 ★2+/★3, 자리 고정 ★2+, 대충 ★2+)")
    print("| 직급 | n | 마감 ★2+ | 마감 ★3 | 고정 ★2+ | 대충 ★2+ | 판정 |"); print("|---|---|---|---|---|---|---|")
    for rk in RANKS:
        a = [r for r in rows if r['cfg']==c and r['rank']==rk and r['pol']=='deadline']
        if not a: continue
        b = [r for r in rows if r['cfg']==c and r['rank']==rk and r['pol']=='idle']
        q = [r for r in rows if r['cfg']==c and r['rank']==rk and r['pol']=='rough']
        v2, v3, vi = 100*s2(a)/len(a), 100*s3(a)/len(a), 100*s2(b)/len(b) if b else 0
        bad = [x for x, ok in [('★2+', 55-1e-9 <= v2 <= 75+1e-9), ('★3', 15-1e-9 <= v3 <= 30+1e-9), ('고정', vi <= 15+1e-9)] if not ok]
        print(f"| {rk} | {len(a)} | {v2:.1f} | {v3:.1f} | {vi:.1f} | {pct(s2(q),len(q))} | {'위반 '+','.join(bad) if bad else '통과'} |")
    print(f"\n## {c}: 일차별")
    print("| 일차 | 직급 | 분위기 | 마감 ★2+ | ★3 | 고정 ★2+ | 대충 ★2+ | 말걸기 마감/대충(무시판) | 판정(★2+ 50~78, 고정 ≤15) |"); print("|---|---|---|---|---|---|---|---|---|")
    for d in sorted({r['d'] for r in rows if r['cfg']==c}):
        a = [r for r in rows if r['cfg']==c and r['d']==d and r['pol']=='deadline']
        b = [r for r in rows if r['cfg']==c and r['d']==d and r['pol']=='idle']
        q = [r for r in rows if r['cfg']==c and r['d']==d and r['pol']=='rough']
        qi = [r for r in q if r['ign']]
        v2, vi = 100*s2(a)/len(a), 100*s2(b)/len(b) if b else 0
        bad = [x for x, ok in [('★2+', 50-1e-9 <= v2 <= 78+1e-9), ('고정', vi <= 15+1e-9)] if not ok]
        soft = '' if 52.5-1e-9 <= v2 <= 72.5+1e-9 else ' (지향대 밖)'
        print(f"| {d} | {a[0]['rank']} | {a[0]['mood'] or '-'} | {v2:.1f} | {pct(s3(a),len(a))} | {vi:.1f} | {pct(s2(q),len(q))} | {sum(r['talks'] for r in a)/len(a):.2f}/{sum(r['talks'] for r in q)/max(1,len(q)):.2f}({sum(r['talks'] for r in qi)/max(1,len(qi)):.2f}) | {('위반 '+','.join(bad)) if bad else '통과'}{soft} |")
    moods = sorted({r['mood'] for r in rows if r['cfg']==c and r['mood']})
    if moods:
        print(f"\n## {c}: 분위기별 마감 봇 ★2+(50~78)")
        for m in moods:
            a = [r for r in rows if r['cfg']==c and r['mood']==m and r['pol']=='deadline']
            print(f"- {m}: n{len(a)} ★2+ {pct(s2(a),len(a))} ★3 {pct(s3(a),len(a))}")
# 공정성
print("\n## 공정성(구성별 합계)")
for c in cfgs:
    rs = [r for r in rows if r['cfg']==c]
    fb = sum(not r['fairOk'] for r in rs)
    fun = [r['fair'].get('fun') for r in rs if r['fair'].get('fun')]
    agg = defaultdict(float); tmin = None; mx = 0
    for u in fun:
        for k, v in u.items():
            if k == 'inspTellMinSec':
                if v is not None: tmin = v if tmin is None else min(tmin, v)
            elif k == 'maxActive': mx = max(mx, v)
            else: agg[k] += v
    cnt1 = sum(1 for u in fun if 'B' in c and u['inspCount'] != 1)
    print(f"- {c}: 판 {len(rs)}, 기본 공정성 위반 {fb}, 막판 간격<0.8(독립측정) {sum(r['gapFin'] for r in rs)}, 전체 간격<0.8 {sum(r['gapAll'] for r in rs)}, 17:48 이후 이벤트 {sum(r['lateEv'] for r in rs)}, 끝시각≠17:48 {sum(r['clockEnd']!=1068 for r in rs)}, 최대 동시 {mx}, 점검전조최소 {tmin}, 점검횟수≠1 {cnt1}, " + ", ".join(f"{k} {int(v)}" for k, v in agg.items() if k not in ('finaleActs','inspCount')))
    g = [r for r in rs if 'gDiff' in r]
    if g: print(f"  남녀 차이 {sum(r['gDiff'] for r in g)}/{len(g)}, 결정론 불일치 {sum(r['detDiff'] for r in g)}/{len(g)}")
