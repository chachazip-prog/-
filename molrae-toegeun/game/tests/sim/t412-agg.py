# T-412 집계: python3 -I t412-agg.py <rows.jsonl...>  (ABC 마감·고정·대충 봇, 몰래 행동 진단 포함)
import json, sys
from collections import defaultdict, Counter
rows = [json.loads(l) for f in sys.argv[1:] for l in open(f) if l.strip()]
P = lambda a, n: f"{100*a/n:.1f}" if n else "-"
s2 = lambda rs: sum(r['stars'] >= 2 for r in rs); s3 = lambda rs: sum(r['stars'] >= 3 for r in rs)
RANKS = ['manager', 'deputy_general_manager', 'general_manager', 'executive']
sel = lambda **k: [r for r in rows if all(r[a] == b for a, b in k.items())]
for c in sorted({r['cfg'] for r in rows}):
    viol = []
    print(f"# {c}")
    print("| 봇 | n | ★2+ | ★3 | 업무 | 말걸기/판 | 무시판 말걸기 |"); print("|---|---|---|---|---|---|---|")
    for p in ['deadline', 'rough', 'idle']:
        rs = sel(cfg=c, pol=p)
        if not rs: continue
        ig = [r for r in rs if r['ign']]
        print(f"| {p} | {len(rs)} | {P(s2(rs),len(rs))} | {P(s3(rs),len(rs))} | {sum(r['work'] for r in rs)/len(rs):.3f} | {sum(r['talks'] for r in rs)/len(rs):.3f} | {sum(r['talks'] for r in ig)/max(1,len(ig)):.3f} |")
    print("\n| 직급 | 마감 ★2+ | ★3 | 고정 ★2+ | 대충 ★2+ | 판정(55~75/15~30/≤15) |"); print("|---|---|---|---|---|---|")
    for rk in RANKS:
        a, b, q = sel(cfg=c, rank=rk, pol='deadline'), sel(cfg=c, rank=rk, pol='idle'), sel(cfg=c, rank=rk, pol='rough')
        if not a: continue
        v2, v3, vi = 100*s2(a)/len(a), 100*s3(a)/len(a), (100*s2(b)/len(b) if b else 0)
        bad = [x for x, ok in [('★2+', 55 <= v2+1e-9 and v2 <= 75+1e-9), ('★3', 15 <= v3+1e-9 and v3 <= 30+1e-9), ('고정', vi <= 15+1e-9)] if not ok]
        if bad: viol.append(f"{rk}:{','.join(bad)}")
        print(f"| {rk} | {v2:.1f} | {v3:.1f} | {vi:.1f} | {P(s2(q),len(q))} | {'위반 '+','.join(bad) if bad else '통과'} |")
    print("\n| 일차 | 직급 | 분위기 | 마감 ★2+ | ★3 | 고정 ★2+ | 말걸기 마감/대충 | 몰래 발생 | 판정(50~78, 고정≤15) |"); print("|---|---|---|---|---|---|---|---|---|")
    for d in sorted({r['d'] for r in rows if r['cfg'] == c}):
        a, b, q = sel(cfg=c, d=d, pol='deadline'), sel(cfg=c, d=d, pol='idle'), sel(cfg=c, d=d, pol='rough')
        if not a: continue
        v2, vi = 100*s2(a)/len(a), (100*s2(b)/len(b) if b else 0)
        bad = [x for x, ok in [('★2+', 50 <= v2+1e-9 and v2 <= 78+1e-9), ('고정', vi <= 15+1e-9)] if not ok]
        if bad: viol.append(f"{d}일:{','.join(bad)}")
        print(f"| {d} | {a[0]['rank']} | {a[0]['mood'] or '-'} | {v2:.1f} | {P(s3(a),len(a))} | {vi:.1f} | {sum(r['talks'] for r in a)/len(a):.2f}/{sum(r['talks'] for r in q)/max(1,len(q)):.2f} | {P(sum(r['sneakStats']>0 for r in a),len(a))} | {'위반 '+','.join(bad) if bad else '통과'} |")
    moods = sorted({r['mood'] for r in rows if r['cfg'] == c and r['mood']})
    if moods:
        print("\n분위기별 마감 봇 ★2+/★3: " + ", ".join(f"{m} {P(s2(sel(cfg=c,mood=m,pol='deadline')),len(sel(cfg=c,mood=m,pol='deadline')))}/{P(s3(sel(cfg=c,mood=m,pol='deadline')),len(sel(cfg=c,mood=m,pol='deadline')))}" for m in moods))
    # 몰래 행동
    if any('sneak' in r for r in rows if r['cfg'] == c):
        print("\n몰래 행동(봇별): 발생률 / 결과 / 미발생 원인(가장 많이 막힌 이유)")
        for p in ['deadline', 'rough', 'idle']:
            rs = sel(cfg=c, pol=p)
            if not rs: continue
            occ = [r for r in rs if r['sneakStats'] > 0]
            out = Counter(r['sneak']['outcome'] for r in occ)
            why = Counter()
            for r in rs:
                if r['sneakStats'] > 0: continue
                sn = r['sneak']; b = sn['block']
                if sn['floorEndedBeforeDelay']: why['층 위 시간 < 지연'] += 1
                elif sn['eligibleTicks'] == 0 and sn['late']: why['17:20 가드'] += 1
                elif sn['eligibleTicks'] == 0: why['조건 창 없음'] += 1
                else: why[max(b, key=b.get)] += 1
            print(f"- {p}: {len(occ)}/{len(rs)} = {P(len(occ),len(rs))}%, 결과 {dict(out)}, 미발생 {dict(why)}")
    # 공정성
    agg = defaultdict(float); tmin = smin = None; mx = 0
    for r in sel(cfg=c):
        u = r['fair'].get('fun') or {}
        for k, v in u.items():
            if k == 'inspTellMinSec': tmin = v if tmin is None or (v is not None and v < tmin) else tmin
            elif k == 'sneakTellMinSec':
                if v is not None: smin = v if smin is None else min(smin, v)
            elif k == 'maxActive': mx = max(mx, v)
            elif v is not None: agg[k] += v
    rs = sel(cfg=c)
    print(f"\n공정성: 판 {len(rs)}, 기본 위반 {sum(not r['fairOk'] for r in rs)}, 전조 간격<0.8 독립 {sum(r['gapAll'] for r in rs)}, 17:48 이후 {sum(r['lateEv'] for r in rs)}, 끝≠17:48 {sum(r['clockEnd']!=1068 for r in rs)}, 최대 동시 {mx}, 점검 전조 최소 {tmin}, 몰래 전조 최소 {smin}, 점검≠1 {sum(1 for r in rs if (r['fair'].get('fun') or {}).get('inspCount',1)!=1)}, " + ", ".join(f"{k} {int(v)}" for k, v in agg.items() if k not in ('finaleActs', 'inspCount', 'sneakStarts')))
    g = [r for r in rs if 'gDiff' in r]
    if g: print(f"남녀 차이 {sum(r['gDiff'] for r in g)}/{len(g)}, 결정론 불일치 {sum(r['detDiff'] for r in g)}/{len(g)}")
    print(f"\n위반 {len(viol)}: {'; '.join(viol)}\n")
