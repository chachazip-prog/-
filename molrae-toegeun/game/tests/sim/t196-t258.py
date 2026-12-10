"""T-223 집계: tests/.out/t196/t258-*.jsonl. 사용: python3 -I tests/sim/t196-v5.py tests/.out/t196"""
import glob, json, sys, statistics as st, collections
D = sys.argv[1] if len(sys.argv) > 1 else 'tests/.out/t196'
R = [json.loads(l) for f in sorted(glob.glob(f'{D}/t258-*.jsonl')) for l in open(f) if l.strip()]
err = [r for r in R if 'error' in r]; R = [r for r in R if 'error' not in r]
main = [r for r in R if not r['rep']]
reps = [r for r in R if r['rep']]
print(f'판 {len(R)} (본 {len(main)}, 재실행 {len(reps)}), 오류 {len(err)}', err[:1])
pct = lambda a, b: 100 * a / b if b else float('nan')
def sel(bots, a, b, rs=None): return [r for r in (rs or main) if r['bot'] in bots and a <= r['day'] <= b]
ok = lambda r: r['stars'] >= 2 and r['outcome'] in ('leave', 'leave_short')
def line(rs): n = len(rs); return f"n={n} 칼퇴 {pct(sum(map(ok,rs)),n):.1f}% 적발 {pct(sum(r['outcome']=='caught' for r in rs),n):.1f}% 길이평균 {st.mean(r['timeSec'] for r in rs):.1f} 최대 {max(r['timeSec'] for r in rs):.1f}"
print('## 합격선1 판 길이(전 봇)'); 
for a,b in [(1,5),(6,15),(16,30),(31,40)]:
    rs = sel(['disguise','careless','novice'],a,b); print(f' {a}~{b}일 평균 {st.mean(r["timeSec"] for r in rs):.1f} 최대 {max(r["timeSec"] for r in rs):.1f} (>95초 {sum(r["timeSec"]>95 for r in rs)}판)')
print('## 합격선2 1~10일 위장 칼퇴/적발'); print(' ', line(sel(['disguise'],1,10)))
for b in ['disguise','careless','novice']:
    print(f'## {b}')
    for a,z in [(1,5),(6,15),(16,30),(31,40)]:
        rs = sel([b],a,z); print(f'  {a}~{z}: {line(rs)}')
print('## 6~15일 위장 칼퇴 일차별(최저 5일)'); 
byd = sorted(((pct(sum(map(ok,sel(['disguise'],d,d))),len(sel(['disguise'],d,d))),d) for d in range(6,16)))[:5]; print(' ', [(d, round(p,1)) for p,d in byd])
print('## 합격선4 전조/선행 (전 봇 합)')
f = lambda k: sum(r[k] for r in main)
print(f" 시선시작 {f('onsets')}, 선행 미달 {f('onsetNoLead')} (화살표대상 {f('onsetNoLeadArrow')}), 무전조 look {f('lookWithoutTell')}, 짧은 전조(<0.4) {f('lookShortTell')}, 원인불명 상승 틱 판수 {sum(r['unexplained']>0 for r in main)}")
for r in [r for r in main if r['onsetNoLead']][:6]: print('  미달', r['day'], r['bot'], r['seed'], r['onsetNoLeadBy'], r['onsetNoLeadSamples'][:1])
tl = collections.defaultdict(list)
for r in main:
    for k,v in r['tells'].items(): tl[k]+=v
for k,v in tl.items(): print(f' 전조 {k}: n={len(v)} 최소 {min(v):.3f} 평균 {st.mean(v):.3f} 최대 {max(v):.3f}')
hs = collections.defaultdict(list); hand = collections.defaultdict(float)
for r in main:
    ev = r['gev']; last = {}
    for e in ev:
        key = (e['id'])
        if e['stage']=='hand': last[key]=e['t']
        if e['stage']=='got' and key in last: hs[e['kind']].append(round(e['t']-last[key],3))
for k,v in hs.items(): print(f' 선물/부탁 손짓->받기 {k}: n={len(v)} 최소 {min(v):.3f} 최대 {max(v):.3f}')
print(' 설정 손짓 전조', set(r['v5']['handTell'] for r in main if r['v5']['handTell']), '/ 길게보기 tellSec', set(r['v5']['ll']['tell'] for r in main if r['v5']['ll']))
print(' 길게보기 발생 판', sum(r['ll']>0 for r in main), '시계가속 판', sum(r['rush']>0 for r in main), '엿보기 예고 판', sum(r['peekWarn']>0 for r in main))
print('## 합격선5 억울한 적발')
unex = [r for r in main if r['unexplained']>0]
print(f" 원인불명 상승 판 {len(unex)}: 부탁 실패 동반 {sum((r['stats']['asksFailed'] or 0)>0 for r in unex)}")
for r in unex[:6]: print('  ', r['day'], r['bot'], r['seed'], r['outcome'], r['caughtCause'], r['stats'])
print(f" 화면 밖 원인 상승 틱 판수 {sum((r['offscreenRise'] or 0)>0 for r in main)}")
print('## 적발 원인 상위(6~30일)'); c = collections.Counter((r['caughtCause'] or '').split(':')[0]+':'+(r['caughtBy'] or '-') for r in main if r['outcome']=='caught' and r['day']>=6); print(' ', c.most_common(8))
print('## 선물·부탁')
g = [r for r in main if r['day']>=9 and r['bot']=='disguise']
print(f' 9~30일 위장 판 {len(g)}: 계획 선물 평균 {st.mean(sum(o.startswith("good") for o in r["v5"]["offers"]) for r in g):.2f} 부탁 평균 {st.mean(sum(o.startswith("ask") for o in r["v5"]["offers"]) for r in g):.2f}')
print(f' 받음: 선물 {sum(r["stats"]["giftsGot"] or 0 for r in g)} 부탁 {sum(r["stats"]["asksGot"] or 0 for r in g)} 완료 {sum(r["stats"]["asksDone"] or 0 for r in g)} 실패 {sum(r["stats"]["asksFailed"] or 0 for r in g)}')
av = [r for r in main if r['bot']=='avoid']
base = {(r['day'],r['seed']): r for r in g}
pair = [(base[(r['day'],r['seed'])], r) for r in av if (r['day'],r['seed']) in base]
ap = sum(sum(o.startswith('ask') for o in r['v5']['offers']) for r in av)
print(f' 피하기 봇 {len(av)}판: 부탁 계획 {ap}, 받음 {sum(r["stats"]["asksGot"] or 0 for r in av)} (위장 봇 받음 {sum(r["stats"]["asksGot"] or 0 for r in [p[0] for p in pair])}/계획 {sum(sum(o.startswith("ask") for o in p[0]["v5"]["offers"]) for p in pair)})')
print(f' 피하기 vs 위장 칼퇴 {pct(sum(map(ok,[p[1] for p in pair])),len(pair)):.1f}% vs {pct(sum(map(ok,[p[0] for p in pair])),len(pair)):.1f}%, 적발 {pct(sum(p[1]["outcome"]=="caught" for p in pair),len(pair)):.1f}% vs {pct(sum(p[0]["outcome"]=="caught" for p in pair),len(pair)):.1f}%')
print('## 결정성(같은 시드 재실행 서명 비교)')
bm = {(r['day'],r['seed']): r for r in main if r['bot']=='disguise'}
bad = [(r['day'],r['seed']) for r in reps if bm[(r['day'],r['seed'])]['sig'] != r['sig']]
print(f' 재실행 {len(reps)}판 중 불일치 {len(bad)}', bad[:5])
print('## 형태 날(스크롤 판) 결과')
sc = [r for r in main if r['scrolls']]; print(' ', len(sc), '판', sorted(set(r['day'] for r in sc)), line(sc) if sc else '')
print('## T-232 긴장 요소')
print(' fun.tattle.enabled 값 분포', collections.Counter(str(r['sus']) for r in main))
for a,z in [(1,5),(6,15),(16,30),(31,40)]:
    for b in ['disguise','careless','novice']:
        rs = sel([b],a,z); c = collections.Counter(e['k'] for r in rs for e in r['tev'])
        n=len(rs); print(f' {a}~{z} {b} n={n}: ' + ' '.join(f'{k}={v}' for k,v in sorted(c.items())))
# 추격: tell -> run 간격, 판 단위 발동율
tr = []
for r in main:
    lt = None
    for e in r['tev']:
        if e['k']=='tattle:tell': lt = e['t']
        elif e['k']=='tattle:run' and lt is not None: tr.append(round(e['t']-lt,3)); lt = None
print(f' 고자질 tell->run n={len(tr)} 최소 {min(tr) if tr else None} 최대 {max(tr) if tr else None}')
print(' 추격 발동 판 비율(6~30 위장)', f"{pct(sum(any(e['k']=='tattle:run' for e in r['tev']) for r in sel(['disguise'],6,30)), len(sel(['disguise'],6,30))):.1f}%")
# 찍힘
for b in ['disguise','careless']:
    rs = sel([b],1,30); en=sum(e['k']=='marked:enter' for r in rs for e in r['tev']); lv=sum(e['k']=='marked:leave' for r in rs for e in r['tev'])
    print(f' 찍힘 {b}: 진입 {en} 풀림 {lv} (풀림율 {pct(lv,en):.1f}%), 찍힌 판 {sum(any(e["k"]=="marked:enter" for e in r["tev"]) for r in rs)}/{len(rs)}, 찍힌 판 적발 {pct(sum(r["outcome"]=="caught" for r in rs if any(e["k"]=="marked:enter" for e in r["tev"])), max(1,sum(any(e["k"]=="marked:enter" for e in r["tev"]) for r in rs))):.1f}%')
# 엘리베이터: 퇴근 도달 판 중 caught/missed
for b in ['disguise','careless','novice']:
    for a,z in [(1,10),(11,30)]:
        rs = sel([b],a,z); c=sum(any(e['k']=='rush:caught' for e in r['tev']) for r in rs); m=sum(any(e['k']=='rush:missed' for e in r['tev']) for r in rs)
        ld=sum(any(e['k']=='rush:lead' for e in r['tev']) for r in rs)
        print(f' 엘리베이터 {b} {a}~{z}: 탑승 {c} 놓침 {m} 탑승률 {pct(c,c+m):.1f}% (팀장 동승 {ld})')
# 적발 중 고자질 도착
cc = collections.Counter(r['caughtBy'] for r in main if r['outcome']=='caught' and r['day']>=6)
print(' 적발 주체', cc.most_common(6))
tc = [r for r in main if r['outcome']=='caught' and any(e['k']=='report:arrive' for e in r['tev'])]
print(' 고자질 도착이 있던 적발 판', len(tc), collections.Counter(r['caughtBy'] for r in tc).most_common(4))
unx = [r for r in main if r['unexplained']>0]
tt = [r for r in unx if any(e['k'] in ('report:arrive',) for e in r['tev'])]
print(f' 원인불명 상승 판 {len(unx)} 중 고자질 도착 동반 {len(tt)}')

print(' 추격: 발동(run) %d, 막기(blocked) %d, 의심 무마(doubt) %d, 도착(arrive) %d, 포기(giveUp) %d' % tuple(sum(e['k']==k for r in main for e in r['tev']) for k in ['tattle:run','report:blocked','report:doubt','report:arrive','report:giveUp']))
print(' 엘리베이터 위장 일차대별 탑승률')
for a,z in [(1,5),(6,10),(11,15),(16,20),(21,25),(26,30)]:
    rs=sel(['disguise'],a,z); c=sum(any(e['k']=='rush:caught' for e in r['tev']) for r in rs); m=sum(any(e['k']=='rush:missed' for e in r['tev']) for r in rs)
    print(f'  {a}~{z}: {pct(c,c+m):.1f}% ({c}/{c+m})')
print('## T-258 추가')
for a,z in [(1,10),(11,15),(16,20),(21,25),(26,30),(31,40)]:
    for b in ['disguise']:
        rs=sel([b],a,z); c=sum(any(e['k']=='rush:caught' for e in r['tev']) for r in rs); m=sum(any(e['k']=='rush:missed' for e in r['tev']) for r in rs)
        print(f' 엘리베이터 구간 {a}~{z} 위장: {pct(c,c+m):.1f}% ({c}/{c+m})')
c=sum(any(e['k']=='rush:caught' for e in r['tev']) for r in sel(['disguise'],1,40)); m=sum(any(e['k']=='rush:missed' for e in r['tev']) for r in sel(['disguise'],1,40))
print(f' 엘리베이터 위장 전체 {pct(c,c+m):.1f}% ({c}/{c+m})')
ar=[r for r in main if r.get('playSec')]
for a,z in [(1,15),(16,30),(31,40),(1,40)]:
    rs=[r for r in ar if a<=r['day']<=z]
    print(f" 분당 화살표 {a}~{z}: {sum(r['arrows'] for r in rs)/(sum(r['playSec'] for r in rs)/60):.3f} (n={len(rs)})")
print(' 선행 미달 판', [(r['day'],r['bot'],r['seed']) for r in main if r['onsetNoLead']])
print(' 화면 밖 시선 틱 합', sum(r['offGaze'] or 0 for r in main))
