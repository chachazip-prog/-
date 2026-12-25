"""T-419 불금 집계: python3 -I tests/sim/t419-agg.py <out폴더>"""
import json, sys, glob, collections
rows = [json.loads(l) for f in glob.glob(sys.argv[1] + '/fri-*.jsonl') for l in open(f)]
err = [r for r in rows if 'error' in r]
print('rows', len(rows), 'errors', len(err))
for r in err[:3]: print(r['error'][:300])
rows = [r for r in rows if 'error' not in r]
K = {(r['day'], r['i'], r['bot'], r['cfg']): r for r in rows}
bots = ['disguise', 'novice', 'careless']; days = sorted({r['day'] for r in rows})
def pct(xs): return 100 * sum(xs) / max(1, len(xs))
print('\n일차/봇 | n | ★2+ 끔→켬 (Δp) | ★3 끔→켬 | 적발 끔→켬 | 퇴근구간 끔→켬(초) | 판정변화판')
tot = collections.defaultdict(list)
for b in bots + ['ALL']:
  for d in days + ['ALL']:
    pr = [(K[k], K[(k[0], k[1], k[2], 'on')]) for k in K if k[3] == 'off' and (b == 'ALL' or k[2] == b) and (d == 'ALL' or k[0] == d) and (k[0], k[1], k[2], 'on') in K]
    if not pr: continue
    s2 = [pct([o['stars'] >= 2 for o, _ in pr]), pct([n['stars'] >= 2 for _, n in pr])]
    s3 = [pct([o['stars'] == 3 for o, _ in pr]), pct([n['stars'] == 3 for _, n in pr])]
    ca = [pct([o['outcome'] == 'caught' for o, _ in pr]), pct([n['outcome'] == 'caught' for _, n in pr])]
    ls = [[x['leaveSec'] for x in (o for o, _ in pr) if x['leaveSec']], [x['leaveSec'] for x in (n for _, n in pr) if x['leaveSec']]]
    lm = [sum(v) / max(1, len(v)) for v in ls]
    ch = sum(o['stars'] != n['stars'] or o['outcome'] != n['outcome'] for o, n in pr)
    print(f"{d}/{b} | {len(pr)} | {s2[0]:.1f}→{s2[1]:.1f} ({s2[1]-s2[0]:+.1f}) | {s3[0]:.1f}→{s3[1]:.1f} ({s3[1]-s3[0]:+.1f}) | {ca[0]:.1f}→{ca[1]:.1f} ({ca[1]-ca[0]:+.1f}) | {lm[0]:.1f}→{lm[1]:.1f} | {ch}")
on = [r for r in rows if r['cfg'] == 'on' and r['fri']]
print('\n불금 상태(켬, 퇴근 단계 진입 판만)')
for b in bots + ['ALL']:
  for d in days + ['ALL']:
    xs = [r for r in on if (b == 'ALL' or r['bot'] == b) and (d == 'ALL' or r['day'] == d) and r['fri']['leaveClockStart'] >= 0]
    if not xs: continue
    st = collections.Counter(r['fri']['st'] for r in xs)
    meet = pct([r['fri']['meet'] for r in xs]); cancel = pct([r['fri']['st'] == 'off' for r in xs])
    started = pct([r['fri']['tellClock'] >= 0 for r in xs]); skip = sum(r['fri']['skip'] for r in xs); skipR = pct([r['fri']['skip'] > 0 for r in xs])
    gone = pct([r['fri']['st'] == 'gone' for r in xs])
    print(f"{d}/{b} n={len(xs)} 시작 {started:.0f}% friMeet {meet:.0f}% friCancel {cancel:.1f}% friSkipInt {skip}건({skipR:.0f}%판) 퇴장완료 {gone:.0f}% 최종상태 {dict(st)}")
viol = [r for r in on if r['fri']['leadSees'] or r['fri']['leadTalk'] or r['fri']['leadGain'] > 0]
print('\n불변식: tell 뒤 팀장 시선/말걸기/의심 판 수', len(viol))
early = [r for r in on if r['fri']['tellClock'] >= 0 and r['fri']['tellClock'] < r['fri']['leaveStartMin']]
print('D1: 17:48 전 시작 판', len(early), ' tell 시각 범위', min((r['fri']['tellClock'] for r in on if r['fri']['tellClock'] >= 0), default=None), max((r['fri']['tellClock'] for r in on if r['fri']['tellClock'] >= 0), default=None))
print('퇴근 단계 시작 시각 분포', collections.Counter(round(r['fri']['leaveClockStart']) for r in on))
print('시작 못 한 판 사유', collections.Counter(r['fri']['why'] for r in on if r['fri']['tellClock'] < 0))
print('취소 판 사유', collections.Counter(r['fri']['why'] for r in on if r['fri']['st'] == 'off'))
print('unexplained(켬)', sum(r['unexplained'] for r in on), '(끔)', sum(r['unexplained'] for r in rows if r['cfg'] == 'off'))
print('캐치 원인(켬, 들킨 판)', collections.Counter((r['day'], r['caughtBy']) for r in on if r['outcome'] == 'caught'))
print('캐치 원인(끔, 들킨 판)', collections.Counter((r['day'], r['caughtBy']) for r in rows if r['cfg'] == 'off' and r['outcome'] == 'caught'))
