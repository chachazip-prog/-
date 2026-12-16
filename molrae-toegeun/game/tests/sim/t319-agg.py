"""T-319 집계: 날 종류(mode)별 son/soff 위장·대충 칼퇴·적발, 공정성, 결정론, 남녀. 사용: python3 -I t319-agg.py <출력폴더> [일차범위 a-b]"""
import json, glob, sys, collections
rows = [json.loads(l) for f in glob.glob(sys.argv[1] + '/t303-*.jsonl') for l in open(f)]
err = [r for r in rows if 'error' in r]; rows = [r for r in rows if 'error' not in r]
print('rows', len(rows), 'errors', len(err), err[:1])
def grp(keyf):
    g = collections.defaultdict(list)
    for r in rows: g[keyf(r)].append(r)
    return g
def st(L):
    n = len(L); lv = sum(r['outcome'] == 'leave' for r in L); ca = sum(r['outcome'] == 'caught' for r in L)
    return n, 100 * lv / n, 100 * ca / n, sum(r['timeSec'] for r in L) / n
def band(d):
    for a, b in [(1, 5), (6, 15), (16, 27), (28, 40), (41, 52), (53, 64)]:
        if a <= d <= b: return f'{a}~{b}'
g = grp(lambda r: (band(r['day']), r.get('mode'), r['cfg'], r['bot']))
for k in sorted(g, key=lambda k: (int(k[0].split('~')[0]), str(k[1]), k[3], k[2])):
    n, lv, ca, t = st(g[k]); print(k, f'n{n} 칼퇴 {lv:.1f} 적발 {ca:.1f} 평균 {t:.1f}s')
g = grp(lambda r: (r.get('mode'), r['cfg'], r['bot']))
for k in sorted(g, key=str):
    n, lv, ca, t = st(g[k]); print('ALL', k, f'n{n} 칼퇴 {lv:.1f} 적발 {ca:.1f} 평균 {t:.1f}s 최대 {max(r["timeSec"] for r in g[k]):.1f}')
fair = collections.Counter()
for r in rows:
    for f in ['onsetNoLead', 'lookShortTell', 'lookWithoutTell', 'offGaze']: fair[(r['cfg'], f)] += r[f] or 0
    fair[(r['cfg'], 'fakeConsec')] += sum(v.get('consecutive', 0) for v in (r['fakes'] or {}).values())
    c = r.get('cone') or {}
    fair[(r['cfg'], 'coneMis')] += c.get('dynMis', 0) + c.get('baseMis', 0) if isinstance(c, dict) else 0
print('fairness', dict(fair))
det = [(r['day'], r['seed'], r['bot']) for r in rows if r.get('sig2') and r['sig2'] != r.get('sigLt')]
print('det checked', sum(1 for r in rows if r.get('sig2')), 'mismatch', len(det), det[:3])
# 남녀: m/f 쌍 sig 비교
pairs = {}
for r in rows: pairs.setdefault((r['day'], r['seed'], r['bot']), {})[r['cfg']] = r['sig']
for a, b in [('son', 'sonf'), ('rel', 'relf')]:
    ps = [v for v in pairs.values() if a in v and b in v]
    if ps: print('gender', a, b, len(ps), 'diff', sum(v[a] != v[b] for v in ps))
# 켬/끔 같은 일(비 leadSneak) 서명 동일?
ps = [(k, v) for k, v in pairs.items() if 'son' in v and 'soff' in v]
diffBy = collections.Counter()
for k, v in ps:
    m = next(r['mode'] for r in rows if (r['day'], r['seed'], r['bot']) == k and r['cfg'] == 'son') if False else None
print('on/off pairs', len(ps))
