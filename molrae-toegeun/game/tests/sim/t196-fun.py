"""T-196 재미 1차 집계: tests/.out/t196/fun-*.jsonl. 사용: python3 -I tests/sim/t196-fun.py tests/.out/t196"""
import glob, json, sys, statistics as st, collections
D = sys.argv[1] if len(sys.argv) > 1 else 'tests/.out/t196'
R = [json.loads(l) for f in sorted(glob.glob(f'{D}/fun-*.jsonl')) for l in open(f) if l.strip()]
err = [r for r in R if 'error' in r]; R = [r for r in R if 'error' not in r]
main = [r for r in R if not r['seed'].startswith('qa196')]
print(f'판 {len(R)}, 오류 {len(err)}', err[:1])
def pct(a, b): return 100 * a / b if b else float('nan')
def sel(bot, a, b): return [r for r in main if r['bot'] == bot and a <= r['day'] <= b]
def line(rs): n = len(rs); return f"n={n} 칼퇴 {pct(sum(r['stars']>=2 and r['outcome'] in('leave','leave_short') for r in rs),n):.1f}% 적발 {pct(sum(r['outcome']=='caught' for r in rs),n):.1f}% ★3 {pct(sum(r['stars']==3 for r in rs),n):.1f}% 점수중앙 {st.median(r['slack'] for r in rs):.0f} 길이평균 {st.mean(r['timeSec'] for r in rs):.1f} 최대 {max(r['timeSec'] for r in rs):.1f}"
for a, b in [(6, 15), (16, 30)]:
    print(f'## {a}~{b}일')
    for bot in ['straight', 'careless', 'disguise', 'sneak']:
        rs = sel(bot, a, b)
        if rs: print(f' {bot}: {line(rs)}')
# 슬쩍 차이
print('## 슬쩍 vs 위장 칼퇴·점수')
for a, b in [(3, 5), (6, 15), (16, 30)]:
    d, s = sel('disguise', a, b), sel('sneak', a, b)
    if not d or not s: continue
    f = lambda rs: pct(sum(r['stars'] >= 2 and r['outcome'] in ('leave', 'leave_short') for r in rs), len(rs))
    print(f' {a}~{b}: 칼퇴 차 {f(s)-f(d):+.1f}%p, 점수 중앙 {st.median(r["slack"] for r in s):.0f} vs {st.median(r["slack"] for r in d):.0f} ({pct(st.median(r["slack"] for r in s),st.median(r["slack"] for r in d))-100:+.1f}%), 평균 점수 {st.mean(r["slack"] for r in s):.0f} vs {st.mean(r["slack"] for r in d):.0f} ({pct(st.mean(r["slack"] for r in s),st.mean(r["slack"] for r in d))-100:+.1f}%)')
sn = [r for r in main if r['bot'] == 'sneak' and r['day'] >= 3]
started = [r for r in sn if r['sneak']]
print(f'## 슬쩍 시작 {len(started)}/{len(sn)}판, 시작 판 칼퇴 {pct(sum(r["stars"]>=2 for r in started),len(started)):.1f}%, 보너스 중앙 {st.median(r["sneak"]["bonus"] for r in started) if started else 0}')
w = [r['sneakT'] - r['readyT'] for r in sn if r['sneakT'] is not None and r['readyT'] is not None]
print(f' 미션(준비) 후 슬쩍 시작까지 대기(초): 평균 {st.mean(w):.2f} p90 {sorted(w)[int(len(w)*.9)]:.2f} 최대 {max(w):.2f} n={len(w)}')
for a, b in [(3, 5), (6, 15), (16, 30)]:
    ww = [r['sneakT'] - r['readyT'] for r in sn if a <= r['day'] <= b and r['sneakT'] is not None and r['readyT'] is not None]
    if ww: print(f'  {a}~{b}일 평균 {st.mean(ww):.2f} 최대 {max(ww):.2f} 5초 초과 {pct(sum(x>5 for x in ww),len(ww)):.1f}%')
# 갸웃
print('## 갸웃(위장 봇)')
for a, b in [(1, 5), (6, 15), (16, 30)]:
    rs = [r for r in main if r['bot'] == 'disguise' and a <= r['day'] <= b and r['stats']]
    sh = [r['stats']['shrugs'] for r in rs]
    print(f' {a}~{b}일: 평균 {st.mean(sh):.2f}회, p10 {sorted(sh)[len(sh)//10]} 최소 {min(sh)} 최대 {max(sh)}, 3~6회 안 {pct(sum(3<=x<=6 for x in sh),len(sh)):.1f}%, 0회 {pct(sum(x==0 for x in sh),len(sh)):.1f}% (n={len(rs)})')
adj = adjA = tot = 0
for r in R:
    s = r['shr']
    for i in range(1, len(s)):
        tot += 1
        if s[i]['line'] is not None and s[i]['line'] == s[i-1]['line']: adj += 1
        # 같은 상사 연속
    by = collections.defaultdict(list)
    for e in s: by[e['actor']].append(e['line'])
    for k, v in by.items():
        for i in range(1, len(v)):
            if v[i] is not None and v[i] == v[i-1]: adjA += 1
print(f' 같은 대사 연속(전체 순서): {adj}/{tot}, 상사별 연속: {adjA}')
sh_all = [r for r in R if r['shr']]
mx = max(len(r['shr']) for r in R); print(f' 판당 최대 갸웃 {mx}; 갸웃 총 {sum(len(r["shr"]) for r in R)}')
# fun 켬/끔
print('## fun 켬/끔 같은 시드 판정 동일성')
KEYS = ['outcome', 'stars', 'timeSec', 'peak', 'work', 'caughtBy', 'caughtCause', 'missionsDone', 'readyAt', 'leaveStart', 'leaveSec', 'closeCalls', 'gateFails', 'earlyBonus']
pairs = collections.defaultdict(dict)
for r in R:
    if r['seed'].startswith('qa196'): pairs[(r['day'], r['bot'], r['seed'])][r['off']] = r
diff = []; n = 0; sneakdiff = 0
for k, v in pairs.items():
    if True in v and False in v:
        n += 1
        a, b = v[False], v[True]
        dk = [x for x in KEYS if a[x] != b[x]]
        # 슬쩍 봇은 fun 끄면 슬쩍 불가라 다른 게 당연
        if dk:
            if k[1] == 'sneak': sneakdiff += 1
            else: diff.append((k, dk))
print(f' 짝 {n}, 슬쩍 봇 제외 판정 불일치 {len(diff)}', diff[:5], f'(슬쩍 봇 차이 {sneakdiff}: 끄면 슬쩍 불가, 정상)')
print(f' 슬쩍 봇 중 fun 켠 판에서 슬쩍을 쓰지 않은 짝은 동일해야 함: ', end='')
bad = 0
for k, v in pairs.items():
    if k[1] == 'sneak' and True in v and False in v and not v[False]['sneak']:
        if any(v[False][x] != v[True][x] for x in KEYS): bad += 1
print(bad)
