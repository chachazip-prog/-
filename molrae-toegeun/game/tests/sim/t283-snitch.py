"""T-283 집계: python3 -I tests/sim/t283-snitch.py tests/.out/t283"""
import glob, json, sys, collections
D = sys.argv[1]
R = [json.loads(l) for f in sorted(glob.glob(f'{D}/t283-*.jsonl')) for l in open(f) if l.strip()]
err = [r for r in R if 'error' in r]
pools = [r for r in R if r.get('cfg') == 'pool']
R = [r for r in R if 'error' not in r and r.get('cfg') in ('base', 'friend', 'self') and not r.get('noPool')]
SELF = [r for r in R if r['cfg'] == 'self']; R = [r for r in R if r['cfg'] != 'self']
ok = lambda r: r['stars'] >= 2 and r['outcome'] in ('leave', 'leave_short')
pct = lambda a, b: 100 * a / b if b else float('nan')
print(f"판 {len(R)} 오류 {len(err)} 경로풀 없음 {sum(1 for r in R if r.get('noPool'))}", err[:1])
print('칼퇴 경로 풀(일차별 개수, 잘림):', [(p['day'], p['n'], p['truncated']) for p in sorted(pools, key=lambda p: p['day'])])
key = lambda r: (r['day'], r['seed'], r['bot'])
B = {key(r): r for r in R if r['cfg'] == 'base'}
F = [r for r in R if r['cfg'] == 'friend']
def seg(rows, a, b, bot=None): return [r for r in rows if a <= r['day'] <= b and (bot is None or r['bot'] == bot)]
S = sum
out = {}
for a, b in [(6, 15), (8, 15), (16, 30), (8, 30)]:
    for bot in ('disguise', 'careless'):
        fr = seg(F, a, b, bot)
        # 6~7일은 친구 동료 없음(minDay 8) → 친구 구성 = 기준 그대로
        frx = fr + [B[k] for k in B if a <= k[0] <= b and k[0] < 8 and k[2] == bot]
        bs = [B[key(r)] for r in frx if key(r) in B] if frx else []
        bs = [B[k] for k in B if a <= k[0] <= b and k[2] == bot]
        nonfb = [r for r in fr if not r['fallback']]
        bnf = [B[key(r)] for r in nonfb]
        o = dict(n=len(frx), base_caught=pct(S(r['outcome'] == 'caught' for r in bs), len(bs)), fr_caught=pct(S(r['outcome'] == 'caught' for r in frx), len(frx)),
                 base_leave=pct(S(map(ok, bs)), len(bs)), fr_leave=pct(S(map(ok, frx)), len(frx)),
                 fallback=pct(S(r['fallback'] for r in fr), len(fr)), nFriend=len(fr),
                 nonfb_n=len(nonfb), nonfb_caught=pct(S(r['outcome'] == 'caught' for r in nonfb), len(nonfb)), nonfb_base_caught=pct(S(r['outcome'] == 'caught' for r in bnf), len(bnf)),
                 nonfb_leave=pct(S(map(ok, nonfb)), len(nonfb)), nonfb_base_leave=pct(S(map(ok, bnf)), len(bnf)),
                 tells_base=S(r['tells'] for r in bs), tells_fr=S(r['tells'] for r in frx), friendTells=S(r['friendTells'] for r in fr), friendRuns=S(r['friendRuns'] for r in fr),
                 runs_base=S(r['runs'] for r in bs), runs_fr=S(r['runs'] for r in frx),
                 arrive_base=S(r['rep'].get('arrive', 0) for r in bs), arrive_fr=S(r['rep'].get('arrive', 0) for r in frx),
                 caughtBySnitch_base=S(r['caughtBy'] == 'snitch' for r in bs), caughtBySnitch_fr=S(r['caughtBy'] == 'snitch' for r in frx))
        out[f'{a}-{b}|{bot}'] = o
        print(f"{a}~{b} {bot:9s} n={o['n']} 적발 {o['base_caught']:.1f}→{o['fr_caught']:.1f} ({o['fr_caught']-o['base_caught']:+.1f}p) 칼퇴 {o['base_leave']:.1f}→{o['fr_leave']:.1f} ({o['fr_leave']-o['base_leave']:+.1f}p) 대체 {o['fallback']:.1f}% (친구판 {o['nFriend']})"
              f" | 비대체 {o['nonfb_n']}판 적발 {o['nonfb_base_caught']:.1f}→{o['nonfb_caught']:.1f} 칼퇴 {o['nonfb_base_leave']:.1f}→{o['nonfb_leave']:.1f}"
              f" | 전조 {o['tells_base']}→{o['tells_fr']} (친구 동료 전조 {o['friendTells']}, 추격 {o['friendRuns']}) 추격 {o['runs_base']}→{o['runs_fr']} 도착 {o['arrive_base']}→{o['arrive_fr']} 고자질 적발 {o['caughtBySnitch_base']}→{o['caughtBySnitch_fr']}")
# 공정성·불변
nf = [r for r in F if not r['fallback']]
v = lambda k: S(r[k] for r in F)
fair = dict(
    friendRuns=len(F), nonFallback=len(nf), friendLooks=v('friendLooks'), friendSeeTicks=v('friendSeeTicks'), stopsVisited=S(len(r['stopTiles']) for r in F),
    tellOffscreen=v('tellOffscreen'), coneViol=v('coneViol'), seeViol=v('seeViol'), lookNoTell=v('lookNoTell'),
    nearSeatStops=v('nearSeatStops'), chokeStops=v('chokeStops'), nearLeadStops=v('nearLeadStops'),
    maxStayAtStop=max([r['maxStayAtStop'] for r in F] or [0]), stay_gt6=S(r['maxStayAtStop'] > 6.05 for r in F),
    speedViol=v('speedViol'), wallViol=v('wallViol'),
    notHomeAtDeadline=v('notHomeAtDeadline'), notHomeAtLeave=v('notHomeAtLeave'), lateSecMax=max([r['lateSec'] for r in F] or [0]),
    chaseStartDistMax=max([x for r in F for x in r['chaseStartDist']] or [0]), chaseStarts=S(len(r['chaseStartDist']) for r in F),
    friendAfterRun=v('friendAfterRun'), reportEnds=v('reportEnds'), returnedAfterReport=v('returnedAfterReport'),
    maxSnitches=max(r['maxSnitches'] for r in F), int04=v('int04'), int04WhileAway=v('int04WhileAway'), int04MaxSnitches=max(r['int04MaxSnitches'] for r in F),
    scriptedReports=v('scriptedReports'), scriptedFromFriend=v('scriptedFromFriend'), scriptedFriendAway=v('scriptedFriendAway'), scriptedOffscreen=v('scriptedOffscreen'),
    tattleCfgSame=S(r['tattleSame'] for r in F), routeDet=[S(r['routeDet'] is True for r in F), S(r['routeDet'] is not None for r in F)],
    rerunSame=[S(r.get('rerunSame') is True for r in F), S('rerunSame' in r for r in F)],
    fairGen=dict(onsetNoLead=[S(r['onsetNoLead'] for r in B.values()), v('onsetNoLead')], lookWithoutTell=[S(r['lookWithoutTell'] for r in B.values()), v('lookWithoutTell')],
                 lookShortTell=[S(r['lookShortTell'] for r in B.values()), v('lookShortTell')], offGaze=[S(r['offGaze'] for r in B.values()), v('offGaze')],
                 unexplainedRuns=[S(r['unexplained'] > 0 for r in B.values()), S(r['unexplained'] > 0 for r in F)]),
)
# 자리 비움 비율: awaySec / dayPhaseSec 필요 → 행에 dayPhaseSec 없음, routeAway(계획)와 실제 awaySec 비교
fair['awaySecMax'] = max([r['awaySec'] for r in nf] or [0]); fair['routeAwayMax'] = max([r['routeAway'] for r in nf] or [0])
# 하루 상한·쿨다운
cap = {'intern': 1, 'staff': 1, 'assistant': 1}
fair['runsPerDayMax'] = {f"{c}:{k[0]}:{k[1]}": n for c in ('base','friend') for k, n in collections.Counter((r['rank'], r['runs']) for r in R if r['cfg']==c and r['runs'] > 0).items()}
fair['snitch2'] = {c: [S(r['maxSnitches'] >= 2 for r in R if r['cfg']==c), S(r['int04MaxSnitches'] >= 2 for r in R if r['cfg']==c)] for c in ('base','friend')}
fair['snitch2Ex'] = [(r['day'], r['seed'], r['bot'], r['fallback'], r['int04'], r['int04WhileAway']) for r in F if r['maxSnitches'] >= 2][:10]
fair['runGapMin'] = [min([g for r in R if r['cfg'] == c for g in r['runGaps']] or [None] if True else [0]) for c in ('base', 'friend')]
rej = collections.Counter()
for r in F: rej.update(r['rejected'])
fair['rejected'] = dict(rej); fair['nStopsHist'] = dict(collections.Counter(r['nStops'] for r in F))
fair['fallbackByDay'] = {d: f"{S(r['fallback'] for r in F if r['day']==d)}/{S(1 for r in F if r['day']==d)}" for d in sorted({r['day'] for r in F})}
for k, x in fair.items(): print(k, x)
# 대체되지 않은 친구 판에서 들른 곳 예시
ex = [(r['day'], r['seed'], r['bot'], r['plannedStops'], r['stopTiles'], round(r['awaySec'], 1)) for r in nf][:8]
print('예시', ex)
# 최악 조건(self): 같은 시드 자기 칼퇴 경로(짝 비교 = 같은 시드 기준판, 기준판은 칼퇴 판만이라 기준 적발 0)
selfo = {}
for a, b in [(8, 15), (16, 30), (8, 30)]:
    for bot in ('disguise', 'careless'):
        sr = [r for r in SELF if a <= r['day'] <= b and r['bot'] == bot]; nf2 = [r for r in sr if not r['fallback']]
        bs = [B[key(r)] for r in nf2]
        o = dict(n=len(sr), fallback=pct(S(r['fallback'] for r in sr), len(sr)), nonfb=len(nf2), caught=pct(S(r['outcome'] == 'caught' for r in nf2), len(nf2)), leave=pct(S(map(ok, nf2)), len(nf2)), base_leave=pct(S(map(ok, bs)), len(bs)),
                 tells=S(r['tells'] for r in nf2), base_tells=S(r['tells'] for r in bs), friendTells=S(r['friendTells'] for r in nf2), friendRuns=S(r['friendRuns'] for r in nf2), arrive=S(r['rep'].get('arrive', 0) for r in nf2),
                 blocked=S(r['rep'].get('blocked', 0) for r in nf2), doubt=S(r['rep'].get('doubt', 0) for r in nf2), bySnitch=S(r['caughtBy'] == 'snitch' for r in nf2), friendSee=S(r['friendSeeTicks'] for r in nf2))
        selfo[f'{a}-{b}|{bot}'] = o
        print(f"self {a}~{b} {bot:9s} 판 {o['n']} 대체 {o['fallback']:.1f}% 비대체 {o['nonfb']} 적발 {o['caught']:.1f}% 칼퇴 {o['base_leave']:.1f}→{o['leave']:.1f} 전조 {o['base_tells']}→{o['tells']} (친구 동료 전조 {o['friendTells']} 추격 {o['friendRuns']} 도착 {o['arrive']} 무마 {o['blocked']} 의심 {o['doubt']}) 고자질 적발 {o['bySnitch']} 친구 시선틱 {o['friendSee']}")
NF2 = [r for r in SELF if not r['fallback']]
sv = lambda k: S(r[k] for r in NF2)
fair['self'] = {k: sv(k) for k in ('tellOffscreen', 'coneViol', 'seeViol', 'lookNoTell', 'nearSeatStops', 'chokeStops', 'nearLeadStops', 'speedViol', 'wallViol', 'notHomeAtDeadline', 'notHomeAtLeave', 'friendAfterRun', 'reportEnds', 'returnedAfterReport', 'scriptedFriendAway', 'scriptedOffscreen', 'int04WhileAway')}
fair['self'].update(stay_gt6=S(r['maxStayAtStop'] > 6.05 for r in NF2), maxStay=max([r['maxStayAtStop'] for r in NF2] or [0]), chaseStartDistMax=max([x for r in NF2 for x in r['chaseStartDist']] or [0]), snitch2=S(r['maxSnitches'] >= 2 for r in NF2),
    runGapMin=min([g for r in NF2 for g in r['runGaps']] or [None]) if any(r['runGaps'] for r in NF2) else None, runsMax={f"{k[0]}:{k[1]}": n for k, n in collections.Counter((r['rank'], r['runs']) for r in NF2 if r['runs']).items()},
    onsetNoLead=sv('onsetNoLead'), lookWithoutTell=sv('lookWithoutTell'), awayFracMax=max([r['awaySec'] / r['dayPhaseSec'] for r in NF2 if r.get('dayPhaseSec')] or [0]))
fair['awayFracMax'] = max([r['awaySec'] / r['dayPhaseSec'] for r in R if r['cfg'] == 'friend' and not r['fallback'] and r.get('dayPhaseSec')] or [0])
print('self 공정성', fair['self']); print('awayFracMax(friend)', fair['awayFracMax'])
json.dump({'seg': out, 'self': selfo, 'fair': fair}, open(f'{D}/t283-summary.json', 'w'), ensure_ascii=False, indent=1)
