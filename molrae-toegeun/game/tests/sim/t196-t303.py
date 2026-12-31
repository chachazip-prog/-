"""T-303 집계: python3 -I tests/sim/t196-t303.py tests/.out/t303 [T-298 원자료 폴더(꺼짐 서명 비교)]"""
import glob, json, sys, collections
D = sys.argv[1]; P = sys.argv[2] if len(sys.argv) > 2 else None
R = [json.loads(l) for f in sorted(glob.glob(f'{D}/t303-*.jsonl')) for l in open(f) if l.strip()]
err = [r for r in R if 'error' in r]; R = [r for r in R if 'error' not in r]
ok = lambda r: r['stars'] >= 2 and r['outcome'] in ('leave', 'leave_short')
pct = lambda a, b: 100 * a / b if b else float('nan')
print(f'판 {len(R)} 오류 {len(err)}', err[:1])
idx = {(r['cfg'], r['day'], r['seed'], r['bot']): r for r in R}
CF = [c for c in ['off', 'rel', 'ng', 'eb', 'cw', 'ps', 'a2', 'hd', 'a8', 'r6', 'r7', 'r8', 'r4', 'r7c', 'rall'] if any(r['cfg'] == c for r in R)]
def seg(a, b, cfg, bot): return [r for r in R if r['cfg'] == cfg and r['bot'] == bot and a <= r['day'] <= b]
def rate(L, f): return pct(sum(map(f, L)), len(L))
st = lambda r, k: ((r['st'] or {}).get(k) or {})
print('=== 목표 지표 (적발% [끔 대비 p] / 칼퇴% [p] / 야근% / 판길이 평균·최대)')
for a, b in [(6, 15), (16, 30)]:
    for bot in ('disguise', 'careless'):
        o = seg(a, b, 'off', bot); co, ko = rate(o, lambda r: r['outcome'] == 'caught'), rate(o, ok)
        for c in CF:
            L = seg(a, b, c, bot); cc, kk = rate(L, lambda r: r['outcome'] == 'caught'), rate(L, ok)
            print(f' {a}~{b} {bot:8s} {c:3s} n={len(L)} 적발 {cc:5.1f} ({cc-co:+.1f}p) 칼퇴 {kk:5.1f} ({kk-ko:+.1f}p) 야근 {rate(L, lambda r: r["outcome"]=="overtime"):5.1f} 판길이 {sum(r["timeSec"] for r in L)/len(L):5.1f} 최대 {max(r["timeSec"] for r in L):5.1f}')
mx = max((r['timeSec'] + st(r, 'graze').get('extraRealSec', 0), r['cfg'], r['day'], r['seed'], r['bot']) for r in R)
print('판 길이 최대(③ 슬로 포함)', mx, ' 95초 초과:', sum(1 for r in R if r['timeSec'] + st(r, 'graze').get('extraRealSec', 0) > 95))
print('대표님 날 위장 생존', {c: f"{rate([r for r in R if r['cfg']==c and r['ceo'] and r['bot']=='disguise'], lambda r: r['outcome']!='caught'):.1f}%" for c in CF})
print('=== 공정성')
for c in CF + ['a8f', 'offf']:
    L = [r for r in R if r['cfg'] == c]
    if not L: continue
    agg = collections.defaultdict(lambda: [0, 0]); cons = 0
    for r in L:
        for k, v in (r['fakes'] or {}).items(): agg[k][0] += v['fakes']; agg[k][1] += v['tells']; cons += v['consecutive']
    fr = [a / b for a, b in agg.values() if b >= 20]
    cc = collections.Counter()
    for r in L:
        for k, v in r['cone'].items():
            if k != 'samples': cc[k] += v
    print(f' {c:4s} n={len(L)} 선행미달 {sum(r["onsetNoLead"] for r in L)} 짧은전조 {sum(r["lookShortTell"] for r in L)} 무전조 {sum(r["lookWithoutTell"] for r in L)} 화면밖 {sum(r["offGaze"] for r in L)} 페이크최대 {max(fr):.3f} 연속 {cons} 원인불명판 {sum(r["unexplained"]>0 for r in L)}')
    print(f'      콘 일치: 가림·어둠 켜진 검사 {cc["dynN"]} 불일치(판정O 그림X {cc["dynJudgedNotDrawn"]}, 그림O 판정X {cc["dynDrawnNotJudged"]}) / 기준 검사 {cc["baseN"]} 불일치({cc["baseJudgedNotDrawn"]}, {cc["baseDrawnNotJudged"]})')
smp = [s for r in R for s in r['cone']['samples']][:3]; print('  콘 불일치 예', smp)
print('=== 원인불명 귀속(켬에만): 직전 시선·이벤트 상위')
for c in [x for x in CF if x != 'off']:
    new = [r for r in R if r['cfg'] == c and r['unexplained'] > 0 and idx[('off', r['day'], r['seed'], r['bot'])]['unexplained'] == 0]
    kc = collections.Counter(k.split('/')[0] + ' ' + k.split('/ev')[1][:50] for r in new for k in r['unexplainedBy'])
    print(f' {c}: 새로 생긴 판 {len(new)}', kc.most_common(4))
print('=== ⑤ 소음(ng·a2·a8)')
for c in ('ng', 'a2', 'a8', 'rel', 'rall'):
    for bot in ('disguise', 'careless'):
        L = [r for r in R if r['cfg'] == c and r['bot'] == bot and st(r, 'noise')]
        if not L: continue
        tr = [st(r, 'noise')['triggers'] for r in L]
        hears = [h for r in L for h in st(r, 'noise')['hears']]
        print(f' {c} {bot}: 판 {len(L)} 판당 발동 {sum(tr)/len(L):.3f} 분포 {dict(sorted(collections.Counter(tr).items()))} 경고 {sum(st(r,"noise")["warns"] for r in L)/len(L):.2f} 듣는사람없음 {sum(st(r,"noise")["noListener"] for r in L)} 미룸 {sum(st(r,"noise")["deferred"] for r in L)} 평소보기2초위반 {sum(st(r,"noise")["ownLookViolations"] for r in L)} 전조위반 {sum(st(r,"noise")["tellViolations"] for r in L)} 화면밖 듣기 {sum(h["offscreen"] for h in hears)} 전조최소 {min([h["tellSec"] for h in hears], default=None)}')
print('=== ⑥ 엘리베이터 상사·탑승률')
for c in ('eb', 'a2', 'a8', 'rel'):
    L = [r for r in R if r['cfg'] == c and st(r, 'elevBoss')]
    if not L: continue
    days = sorted({r['day'] for r in L})
    oc = collections.Counter((r['bot'], st(r, 'elevBoss')['outcome'] or ('skip:' + str(st(r, 'elevBoss')['skip']))) for r in L)
    print(f' {c}: 날 {days} 결과 {dict(oc)} 의심상승최대 {max(st(r,"elevBoss")["susRise"] for r in L)} 추가초 최대 {max([st(r,"elevBoss")["extraSec"] or 0 for r in L])} 예고최소 {min([st(r,"elevBoss")["tellSec"] for r in L if st(r,"elevBoss")["tellSec"] is not None], default=None)} 적발 {sum(r["outcome"]=="caught" and st(r,"elevBoss")["outcome"] is not None for r in L)}')
    # 같은 판 끔 대비 탑승 변화
    ch = sum(1 for r in L if r['elevB'] != idx[('off', r['day'], r['seed'], r['bot'])]['elevB']); print(f'   같은 판 끔 대비 탑승 구분 다른 판 {ch}/{len(L)}, 결과서명 다른 판 {sum(r["sig"] != idx[("off", r["day"], r["seed"], r["bot"])]["sig"] for r in L)}')
def board(L):
    c = sum(r['elevB'] == 'caught' for r in L); m = sum(r['elevB'] == 'missed' for r in L); return f'{pct(c, c+m):.1f}%({c}/{c+m})'
for c in ['off', 'rel', 'relf', 'eb', 'a2', 'a8', 'r4', 'r7c', 'rall']:
    if not any(r['cfg'] == c for r in R): continue
    print(f' 탑승률 {c}: ' + ' '.join(f'{a}~{b}일 {board([r for r in R if r["cfg"]==c and r["bot"]=="disguise" and a<=r["day"]<=b])}' for a, b in [(6, 10), (11, 15), (16, 20), (21, 25), (26, 30)]))
print('=== ⑦ 같이 퇴근')
for c in ('cw', 'a2', 'a8', 'r7c', 'rall'):
    for bot in ('disguise', 'careless'):
        L = [r for r in R if r['cfg'] == c and r['bot'] == bot and st(r, 'coWalk')]
        if not L: continue
        fol = [r for r in L if st(r, 'coWalk')['followSec'] > 0]
        dl = [r['leaveSec'] - idx[('off', r['day'], r['seed'], r['bot'])]['leaveSec'] for r in fol if r['leaveSec'] is not None and idx[('off', r['day'], r['seed'], r['bot'])]['leaveSec'] is not None]
        sk = collections.Counter(st(r, 'coWalk')['skip'] for r in L)
        print(f' {c} {bot}: 일정판 {len(L)} 시작 {sum(st(r,"coWalk")["started"] for r in L)} 초대 {sum(st(r,"coWalk")["invited"] for r in L)} 따라감 {len(fol)} 평균 따라간초 {sum(st(r,"coWalk")["followSec"] for r in fol)/max(1,len(fol)):.2f} 가림틱 {sum(st(r,"coWalk")["blockedTicks"] for r in L)} 앞질러끝 {sum(st(r,"coWalk")["over"] for r in L)} 생략 {dict(sk)} | 따라간 판 퇴근 지연 평균 {sum(dl)/max(1,len(dl)):+.2f}초(n={len(dl)}) | 칼퇴 따라감 {rate(fol, ok):.1f}% 같은판끔 {rate([idx[("off",r["day"],r["seed"],r["bot"])] for r in fol], ok):.1f}%')
print('=== ⑧ 절전')
for c in ('ps', 'a2', 'a8', 'r8', 'rall'):
    L = [r for r in R if r['cfg'] == c and st(r, 'powerSave')]
    if not L: continue
    z = collections.Counter(len(st(r, 'powerSave')['zones']) for r in L if r['bot'] == 'disguise')
    print(f' {c}: 판 {len(L)} 구역 수 분포 {dict(z)} 칸 평균 {sum(st(r,"powerSave")["tiles"] for r in L)/len(L):.1f} 시작판 {sum(st(r,"powerSave")["startedAt"] is not None for r in L)} 센서 {sum(st(r,"powerSave")["sensorOns"] for r in L)} 어둠으로 막힌 틱 {sum(st(r,"powerSave")["savedTicks"] for r in L)} 막힘 있는 판 {sum(st(r,"powerSave")["savedTicks"]>0 for r in L)}')
    print('   구역 종류', collections.Counter(zz for r in L if r['bot']=='disguise' for zz in st(r, 'powerSave')['zones']).most_common())
print('=== ④ 숨기(hd·a8)')
for c in ('hd', 'a8', 'r4', 'rall'):
    H = [r for r in R if r['cfg'] == c and st(r, 'hide')]
    if not H: continue
    v = collections.Counter(); res = collections.Counter()
    for r in H:
        h = st(r, 'hide')
        for k in ('escapeViolations', 'tellViolations', 'offscreenPeekJudged', 'riseWhileHidden', 'found', 'entries', 'foundTalks', 'riseDuringFoundTalk'): v[k] += h.get(k, 0)
        v['총숨기초과'] += h['totalSec'] > 15 + 1e-6; v['4회초과'] += h['entries'] > 4; v['1회6초초과'] += h['maxSessionSec'] > 6 + 1e-6; v['확인3회초과'] += len(h['checks']) > 3
        at = [x['at'] for x in h['checks']]; v['확인쿨다운위반'] += sum(1 for i in range(1, len(at)) if at[i] - at[i-1] < 12 - 1e-6)
        for x in h['checks']: res[x['result']] += 1
        fk = [x['fake'] for x in h['checks']]; v['페이크연속'] += sum(1 for i in range(1, len(fk)) if fk[i] and fk[i-1])
    n = sum(res.values()); print(f' {c}: 판 {len(H)} {dict(v)} 확인 {dict(res)} 페이크 비율 {res["fake"]/n if n else 0:.3f}')
    print('    숨은 판(위장)', f"{rate([r for r in H if r['bot']=='disguise'], lambda r: st(r,'hide')['entries']>0):.1f}%", '하루 숨는 곳', dict(collections.Counter(st(r, 'hide')['spots'] for r in H if r['bot'] == 'disguise')))
for c in ('hd', 'a8', 'r4', 'rall'):
    for r in R:
        if r['cfg'] == c and st(r, 'hide').get('riseWhileHidden'): print('  riseWhileHidden 판', c, r['day'], r['seed'], r['bot'])
print('=== 남녀(a8 vs a8f, off vs offf)')
for x, y in (('a8', 'a8f'), ('off', 'offf'), ('rall', 'rallf'), ('rel', 'relf')):
    m = [(r, idx.get((y, r['day'], r['seed'], r['bot']))) for r in R if r['cfg'] == x]; m = [(a, b) for a, b in m if b]
    print(f' {x}/{y}: 판 {len(m)} 결과서명 다른 판 {sum(a["sig"] != b["sig"] for a, b in m)} 의심시계열 다른 판 {sum(a["sigFull"] != b["sigFull"] for a, b in m)}')
print('=== 결정론(a8 재실행)'); d = [r for r in R if r['sig2']]; print(' 재실행', len(d), '불일치', sum(r['sig2'] != r['sigLt'] for r in d))
if P:
    Q = [json.loads(l) for f in sorted(glob.glob(f'{P}/t298-*.jsonl')) for l in open(f) if l.strip()]
    Q = {(r['day'], r['seed'], r['bot']): r for r in Q if r.get('cfg') == 'off' and 'sig' in r}
    m = [(r, Q.get((r['day'], r['seed'], r['bot']))) for r in R if r['cfg'] == 'off']; m = [(a, b) for a, b in m if b]
    print('=== 꺼짐 서명 vs T-298 끔:', len(m), '판, 결과서명 불일치', sum(a['sig'] != b['sig'] for a, b in m), '의심시계열 포함 불일치', sum(a['sigFull'] != b['sigFull'] for a, b in m))
    Q2 = {(r['day'], r['seed'], r['bot']): r for r in [json.loads(l) for f in sorted(glob.glob(f'{P}/t298-*.jsonl')) for l in open(f) if l.strip()] if r.get('cfg') == 'hd'}
