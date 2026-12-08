"""T-208 집계: python3 -I tests/sim/t196-x208.py tests/.out/t196"""
import glob, json, sys, statistics as st, collections
D = sys.argv[1] if len(sys.argv) > 1 else 'tests/.out/t196'
R = [json.loads(l) for f in sorted(glob.glob(f'{D}/x208-*.jsonl')) for l in open(f) if l.strip()]
err = [r for r in R if 'error' in r]; R = [r for r in R if 'error' not in r]
reps = [r for r in R if r['rep']]; M = [r for r in R if not r['rep']]
print(f'판 {len(R)} (재현 짝 {len(reps)}), 오류 {len(err)}', err[:1])
def p(a, b): return 100 * a / b if b else float('nan')
def sel(mode=None, bot=None, a=1, b=30): return [r for r in M if (mode is None or r['mode'] == mode) and (bot is None or r['bot'] == bot) and a <= r['day'] <= b]
leave = lambda r: r['outcome'] in ('leave', 'leave_short') and r['stars'] >= 2
cau = lambda r: r['outcome'] == 'caught'
real = lambda r: r['timeSec'] + (4.5 if r['stats'] and r['stats'].get('excuse') else 0)
print('## ① 판 길이(초, 최악=추궁 있으면 +4.5)')
for m in ['off', 'none', 'correct', 'wrong']:
    rs = sel(m); mx = max(rs, key=real)
    print(f' {m}: 판정시간 평균 {st.mean(r["timeSec"] for r in rs):.1f} 최대 {max(r["timeSec"] for r in rs):.1f} / 실제(최악) 최대 {real(mx):.1f} ({mx["bot"]} {mx["day"]}일 {mx["seed"]}), 95 초과 {sum(real(r)>95 for r in rs)}판, 실제 정지 최대 {max(r["exSec"] for r in rs):.1f}')
print(' 1~30일 위장봇 on(none) 실제 평균', f'{st.mean(real(r) for r in sel("none","disguise")):.1f}')
print('## ① 선행 미달·억울한 적발(적발 판 중 후보)')
for m in ['off', 'none', 'correct', 'wrong']:
    rs = sel(m); f = lambda r: r['fair']
    nl = sum(f(r)['noLead'] for r in rs); ls = sum(f(r)['lookShort'] for r in rs); ln = sum((f(r)['lookNoTell'] or 0) for r in rs)
    un = [r for r in rs if cau(r) and (f(r)['noLead'] or f(r)['lookShort'] or f(r)['lookNoTell'] or f(r)['unexpl'])]
    print(f' {m}: 선행 미달 {nl}건, 짧은전조 {ls}, 무전조 {ln}, 억울한 후보 {len(un)}/{sum(cau(r) for r in rs)}', [(r['bot'], r['day'], r['seed']) for r in un[:3]])
print('## ② 칼퇴(★2+)·적발')
for bot in ['disguise', 'careless', 'novice']:
    for a, b in [(1, 10), (6, 15), (16, 30)]:
        out = []
        for m in ['off', 'none', 'correct', 'wrong']:
            rs = sel(m, bot, a, b); out.append(f'{m} 칼퇴 {p(sum(map(leave,rs)),len(rs)):.1f}% 적발 {p(sum(map(cau,rs)),len(rs)):.1f}%')
        print(f' {bot} {a}~{b}일(n={len(sel("off",bot,a,b))}): ' + ' | '.join(out))
print('## ② 추궁 발동·정답 기여(대충 6~15일, 정답 봇)')
for bot in ['disguise', 'careless', 'novice']:
    rs = sel('correct', bot, 3, 30); ex = [r for r in rs if r['stats'] and r['stats'].get('excuse')]
    print(f' {bot} 3~30일 발동 {len(ex)}/{len(rs)}판({p(len(ex),len(rs)):.1f}%), 정답 후 최종 적발 {p(sum(map(cau,ex)),len(ex)):.1f}%')
print('## ③ 대표님 방문(방문 시작 판 기준)')
for m in ['off', 'none', 'correct', 'wrong']:
    for bot in ['disguise', 'careless', 'novice']:
        v = [r for r in sel(m, bot) if r['ceo']['started']]
        if v: print(f' {m} {bot}: n={len(v)} 눈도장 {p(sum(r["ceo"]["eyeContact"] for r in v),len(v)):.1f}% 방문 중 적발 {p(sum(r["ceo"]["caughtDuring"] for r in v),len(v))::.1f}% 방문 판 최종 적발 {p(sum(map(cau,v)),len(v)):.1f}%' if False else f' {m} {bot}: n={len(v)} 눈도장 {p(sum(r["ceo"]["eyeContact"] for r in v),len(v)):.1f}% 방문 중 적발 {p(sum(r["ceo"]["caughtDuring"] for r in v),len(v)):.1f}% 방문 판 최종 적발 {p(sum(map(cau,v)),len(v)):.1f}%')
print('## ④ 등 뒤 지나가기·콤보(none 모드 = 점수만 on, 위장 봇 외 별도)')
for bot in ['disguise', 'careless', 'novice']:
    rs = [r for r in sel('none', bot) if r['stats']]
    bp = [r['stats'].get('backPasses', 0) for r in rs]; bpp = [r['stats'].get('backPassPoints', 0) for r in rs]
    cb = [r['stats'].get('comboBonus', 0) for r in rs]; sc = [r['slack'] for r in rs]
    print(f' {bot}: 하루 지나가기 평균 {st.mean(bp):.2f} 0회 {p(sum(x==0 for x in bp),len(bp)):.0f}% 최대 {max(bp)}, 지나가기 점수 평균 {st.mean(bpp):.0f}, 콤보 보너스 평균 {st.mean(cb):.0f}, 점수 평균 {st.mean(sc):.0f} 콤보 비중 {100*sum(cb)/sum(sc):.1f}% 지나가기 비중 {100*sum(bpp)/sum(sc):.1f}%, comboMax≥2 {p(sum((r["stats"].get("comboMax",0))>=2 for r in rs),len(rs)):.0f}%')
print('## ④ 같은 시드 off 대비(none 모드) 점수·★·결과')
off = {(r['bot'], r['seed']): r for r in sel('off')}
for bot in ['disguise', 'careless', 'novice']:
    ds = []; same = 0; n = 0; sdiff = 0
    for r in sel('none', bot):
        o = off[(bot, r['seed'])]; n += 1
        if (o['outcome'], o['stars'], o['timeSec'], o['peak'], o['caughtBy']) == (r['outcome'], r['stars'], r['timeSec'], r['peak'], r['caughtBy']): same += 1
        if o['outcome'] == r['outcome'] and o['slack']: ds.append(100 * (r['slack'] - o['slack']) / o['slack'])
    print(f' {bot}: 판정 동일 {same}/{n}, 점수 변화 평균 {st.mean(ds):+.1f}% 최대 {max(ds):+.1f}%')
print('## ⑤ 무응답 vs 끈 판 결과 동일(outcome·stars·timeSec·peak·work·caughtBy·missionsDone)')
K = ['outcome', 'stars', 'timeSec', 'peak', 'work', 'caughtBy', 'caughtCause', 'missionsDone', 'leaveSec', 'closeCalls', 'gateFails']
diff = []
for r in sel('none'):
    o = off[(r['bot'], r['seed'])]
    if any(o[k] != r[k] for k in K): diff.append((r['bot'], r['day'], r['seed'], [(k, o[k], r[k]) for k in K if o[k] != r[k]]))
print(f' 불일치 {len(diff)}/{len(sel("none"))}', diff[:5])
ex = [r for r in sel('none') if r['stats'] and r['stats'].get('excuse')]
print(f' 추궁 발동 판(무응답) {len(ex)}, 정지 시간 분포 {collections.Counter(round(r["exSec"],2) for r in ex).most_common(3)}, 정지 중 시계·시간 변화 위반 틱 {sum(r["pauseViol"] for r in R)}')
print('## ⑤ 같은 시드 재현성(correct 두 번)')
a = {(r['bot'], r['seed']): r for r in M if r['mode'] == 'correct'}; bad = 0
for r in reps:
    o = a[(r['bot'], r['seed'])]
    if any(o[k] != r[k] for k in K + ['slack', 'stats', 'exSec', 'hl']): bad += 1
print(f' 재실행 {len(reps)}판 불일치 {bad}')
print('## 추궁 정답/오답 정리')
for m in ['correct', 'wrong', 'none']:
    ex = [r for r in sel(m, None, 3, 30) if r['stats'] and r['stats'].get('excuse')]
    print(f' {m}: 발동 {len(ex)}, 정답 {sum(bool(r["stats"].get("excuseOk")) for r in ex)}, 오답/초과 {sum(bool(r["stats"].get("excuseWrong")) for r in ex)}, 적발 {sum(map(cau,ex))}')
