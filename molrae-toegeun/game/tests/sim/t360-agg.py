# T-360 집계: python3 -I tests/sim/t360-agg.py <접두 before|after> -> 일차별 이동 정상화 비율
# 정상 = 이동거리 >= 3칸 이고 누름 중 막힘(위치 불변) 비율 <= 30% (봇 pac/bot 조합 행 단위)
import json, glob, sys, collections
pre = sys.argv[1]
print(f"[{pre}] 일차 | 행수 | 정상% | 무이동(<3칸)% | 막힘>30%% | 모드moving인데 위치불변 평균초 | 평균이동칸 | 막힘 재계획 평균")
tot = [0, 0]
for d in (42, 46, 54, 63):
    rows = []
    for f in glob.glob(f"tests/.out/t360-{pre}-d{d}/p-*.jsonl"):
        rows += [json.loads(l) for l in open(f) if l.strip()]
    rows = [r for r in rows if 'error' not in r]
    if not rows: print(d, "no rows"); continue
    n = len(rows)
    nomove = sum(1 for r in rows if r['mvDist'] < 3)
    stuckhi = sum(1 for r in rows if r['mvDist'] >= 3 and r['mvHeld'] > 0 and r['mvStuck'] / r['mvHeld'] > 0.3)
    ok = n - nomove - stuckhi
    tot[0] += ok; tot[1] += n
    avg = lambda k: sum(r[k] for r in rows) / n
    print(f"{d:2d} | {n} | {100*ok/n:.1f} | {100*nomove/n:.1f} | {100*stuckhi/n:.1f} | {avg('mvModeNoDisp'):.2f} | {avg('mvDist'):.1f} | {avg('mvUnstuck'):.2f}")
print(f"합계 정상 {tot[0]}/{tot[1]} = {100*tot[0]/max(1,tot[1]):.1f}%")
