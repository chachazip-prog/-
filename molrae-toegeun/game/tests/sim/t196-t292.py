"""T-292 집계: python3 -I tests/sim/t196-t292.py tests/.out/t196"""
import glob, json, sys, collections
D = sys.argv[1]
R = [json.loads(l) for f in sorted(glob.glob(f'{D}/t292-*.jsonl')) for l in open(f) if l.strip()]
err = [r for r in R if 'error' in r]; R = [r for r in R if 'error' not in r]
ok = lambda r: r['stars'] >= 2 and r['outcome'] in ('leave', 'leave_short')
pct = lambda a, b: 100 * a / b if b else float('nan')
print(f'판 {len(R)} 오류 {len(err)}', err[:1])
off = {(r['day'], r['seed'], r['bot']): r for r in R if r['cfg'] == 'off'}
on = [r for r in R if r['cfg'] == 'on']
print('끔 판에 localTension 키', sum(r['hasLt'] for r in R if r['cfg']=='off'), '켬 판에 키 없음(인턴 제외 예상)', sum(not r['hasLt'] for r in on))
def seg(a, b, cfg, bot): return [r for r in R if r['cfg']==cfg and r['bot']==bot and a<=r['day']<=b]
for a, b in [(6,15),(16,30)]:
    print(f'=== {a}~{b}일')
    for bot in ('disguise','careless'):
        o, n = seg(a,b,'off',bot), seg(a,b,'on',bot)
        ot = lambda L: pct(sum(r['outcome']=='overtime' for r in L), len(L))
        print(f' {bot}: n={len(n)} 적발 끔 {pct(sum(r["outcome"]=="caught" for r in o),len(o)):.1f} 켬 {pct(sum(r["outcome"]=="caught" for r in n),len(n)):.1f} | 칼퇴 끔 {pct(sum(map(ok,o)),len(o)):.1f} 켬 {pct(sum(map(ok,n)),len(n)):.1f} ({pct(sum(map(ok,n)),len(n))-pct(sum(map(ok,o)),len(o)):+.1f}p) | 야근 끔 {ot(o):.1f} 켬 {ot(n):.1f} ({ot(n)-ot(o):+.1f}p) | 판길이 끔 {sum(r["timeSec"] for r in o)/len(o):.1f} 켬 {sum(r["timeSec"] for r in n)/len(n):.1f}')
    fair = [r for r in R if r['cfg']=='on' and a<=r['day']<=b]
    print(' 공정성(켬) 선행미달', sum(r['onsetNoLead'] for r in fair), '짧은전조', sum(r['lookShortTell'] for r in fair), '무전조', sum(r['lookWithoutTell'] for r in fair), '화면밖틱', sum(r['offGaze'] for r in fair), '원인불명판', sum(r['unexplained']>0 for r in fair), '(끔 선행미달', sum(r['onsetNoLead'] for r in R if r['cfg']=='off' and a<=r['day']<=b), '원인불명판', sum(r['unexplained']>0 for r in R if r['cfg']=='off' and a<=r['day']<=b), ')')
# ① 통계
print('=== ① 통계(켬, 위장 봇)')
rk = collections.defaultdict(lambda: collections.Counter()); lead = []; gz = [0, 0]
tot = collections.Counter(); lt = {'a':[], 'b':[]}
for r in on:
    o = r['ot']
    if not o: continue
    if r['bot'] == 'disguise':
        c = rk[r['rank']]; c['판'] += 1
        for k in ('planned','announced','spawned','skipCapFloor','skipCapScreen','skipOnscreen','skipNoDest','skipGate','arrived'): c[k] += o[k]
        gz[0] += o['gazeSec']; gz[1] += o['gazeTopSec']
    for k in ('spawnInsideMargin','capViolations'): tot[k] += o[k]
    lead += o['leads']
for rank, c in rk.items():
    n = c['판']; print(f' {rank}: 판 {n} 계획 {c["planned"]/n:.2f} 예고 {c["announced"]/n:.2f} 생성 {c["spawned"]/n:.2f} 도착 {c["arrived"]/n:.2f} 생략 층상한 {c["skipCapFloor"]} 화면상한 {c["skipCapScreen"]} 화면안 {c["skipOnscreen"]} 목적지없음 {c["skipNoDest"]} 게이트 {c["skipGate"]}')
print(' 화살표 선행 표본', len(lead), '최소', min(lead) if lead else None, '<0.6초', sum(x < 0.6 for x in lead), '평균', sum(lead)/len(lead) if lead else None)
print(' 화면 안 생성', tot['spawnInsideMargin'], '인원 상한 위반', tot['capViolations'])
print(' 복귀자 시선(위장 봇) gazeSec', round(gz[0],1), 'gazeTopSec', round(gz[1],1), '비율', gz[1]/gz[0] if gz[0] else None)
# 생성 있는 판 중 시선 비중
withsp = [r for r in on if r['ot'] and r['ot']['spawned']>0 and r['bot']=='disguise']
print(' 복귀자 시선이 1초 이상 판정에 들어간 판', sum(r['ot']['gazeSec']>=1 for r in withsp), '/', len(withsp))
# 결정론
d = [r for r in on if r['sig2']]; print('결정론 재실행', len(d), '불일치', sum(r['sig2']!=r['sigLt'] for r in d))
# 연쇄 영향: 켬 vs 끔 서명 다른 판
diff = sum(1 for r in on if off[(r['day'],r['seed'],r['bot'])]['sig'] != r['sig']); print('켬/끔 서명 다른 판', diff, '/', len(on))
# 적발 원인 중 복귀자
cc = collections.Counter(r['caughtCause'] for r in on if r['outcome']=='caught' and r['caughtCause'] and 'returnee' in r['caughtCause']); print('복귀자 적발', dict(cc))
