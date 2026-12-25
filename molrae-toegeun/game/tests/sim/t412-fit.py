# T-412 funStars 제안 탐색(오프라인): 마감 봇 행의 work·atSeat·coughs로 ★ 재계산. python3 -I t412-fit.py abc.jsonl
import json, sys
rows = [json.loads(l) for l in open(sys.argv[1]) if l.strip()]
def st(r, s2, s3):
    w = r['work']
    if w < 0.6 - 1e-9: return 0
    if w < s2 - 1e-9: return 1
    return 3 if (w >= s3 - 1e-9 and r['atSeat'] and r['coughs'] <= 3) else 2
# 모델 검증
bad = sum(st(r, r['s2t'], r['s3t']) != r['stars'] for r in rows)
print('모델 불일치', bad, '/', len(rows))
grid = [round(1.0 + 0.01 * k, 2) for k in range(21)]
out = {}
for d in sorted({r['d'] for r in rows}):
    a = [r for r in rows if r['d'] == d and r['pol'] == 'deadline']; b = [r for r in rows if r['d'] == d and r['pol'] == 'idle']
    c2, c3 = a[0]['s2t'], a[0]['s3t']
    best = None
    for s2 in grid:
        for s3 in grid:
            if s3 < s2: continue
            v2 = 100 * sum(st(r, s2, s3) >= 2 for r in a) / len(a); v3 = 100 * sum(st(r, s2, s3) >= 3 for r in a) / len(a)
            vi = 100 * sum(st(r, s2, s3) >= 2 for r in b) / len(b)
            if vi > 15: continue
            # 일차 ★2+ 지향 55~72.5, ★3 15~30 지향 → 벗어난 만큼 벌점 + 변경량 작게
            pen = max(0, 55 - v2, v2 - 72.5) * 10 + max(0, 15 - v3, v3 - 30) * 3 + (abs(s2 - c2) + abs(s3 - c3)) * 20
            if best is None or pen < best[0]: best = (pen, s2, s3, v2, v3, vi)
    v2c = 100 * sum(r['stars'] >= 2 for r in a) / len(a); v3c = 100 * sum(r['stars'] >= 3 for r in a) / len(a)
    out[d] = best[1:3]
    print(f"{d} {a[0]['rank'][:6]} 지금 {c2}/{c3} → {v2c:.1f}/{v3c:.1f} | 제안 {best[1]}/{best[2]} → {best[3]:.1f}/{best[4]:.1f} 고정 {best[5]:.1f}")
print(json.dumps({str(d): v for d, v in out.items()}))
