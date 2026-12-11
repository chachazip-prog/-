"""T-273 집계: python3 -I tests/sim/t196-t273.py tests/.out/t196 [md출력경로]"""
import glob, json, sys, collections
D = sys.argv[1]
R = [json.loads(l) for f in sorted(glob.glob(f'{D}/t273-*.jsonl')) for l in open(f) if l.strip()]
err = [r for r in R if 'error' in r]; R = [r for r in R if 'error' not in r]
ok = lambda r: r['stars'] >= 2 and r['outcome'] in ('leave', 'leave_short')
pct = lambda a, b: 100 * a / b if b else float('nan')
cfgs = []
for r in R:
    if r['cfg'] not in cfgs: cfgs.append(r['cfg'])
print(f'판 {len(R)} 오류 {len(err)}', err[:1])
def seg(c, bot, a, b, ceo=None): return [r for r in R if r['cfg']==c and r['bot']==bot and a<=r['day']<=b and (ceo is None or r['ceo']==ceo)]
out = {}
for a, b in [(6,15),(16,30)]:
    base = {bot: seg('base', bot, a, b) for bot in ('disguise','careless')}
    for c in cfgs:
        dg, cl = seg(c,'disguise',a,b), seg(c,'careless',a,b)
        fair = [r for r in R if r['cfg']==c and a<=r['day']<=b]
        fz = (sum(r['onsetNoLead'] for r in fair), sum(r['lookShortTell'] for r in fair), sum(r['lookWithoutTell'] for r in fair), sum(r['offGaze'] for r in fair), sum(r['unexplained']>0 for r in fair), sum(r['onsets'] for r in fair))
        out[(a,b,c)] = dict(n=len(dg), caught=pct(sum(r['outcome']=='caught' for r in dg),len(dg)), leave=pct(sum(map(ok,dg)),len(dg)),
            bleave=pct(sum(map(ok,base['disguise'])),len(base['disguise'])), cl=pct(sum(r['outcome']=='caught' for r in cl),len(cl)), len=sum(r['timeSec'] for r in dg)/len(dg), fair=fz)
for (a,b,c),v in out.items():
    print(f"{a}~{b} {c:30s} n={v['n']} 위장적발 {v['caught']:.1f} 칼퇴 {v['leave']:.1f} (기준 {v['bleave']:.1f}, {v['leave']-v['bleave']:+.1f}p) 대충적발 {v['cl']:.1f} 길이 {v['len']:.1f} 공정성(선행미달,짧은전조,무전조,화면밖틱,원인불명판 / 시선) {v['fair']}")
# 적용 범위: 대표님 날 판은 기준과 결과 동일해야 함
bm = {(r['day'],r['seed'],r['bot']): r['sig'] for r in R if r['cfg']=='base'}
diffceo = collections.Counter(); nceo = collections.Counter()
for r in R:
    if r['cfg']!='base' and r['ceo']:
        nceo[r['cfg']]+=1
        if bm[(r['day'],r['seed'],r['bot'])]!=r['sig']: diffceo[r['cfg']]+=1
print('대표님 날 판 수(구성별)', dict(nceo)); print('대표님 날 기준과 서명 다른 판', dict(diffceo))
pl = [r for r in R if r['cfg']=='plain']; print('plain 기준과 서명 다른 판', sum(bm[(r['day'],r['seed'],r['bot'])]!=r['sig'] for r in pl), '/', len(pl))
import json as j; j.dump({f'{a}-{b}|{c}':v for (a,b,c),v in out.items()}, open(f'{D}/t273-summary.json','w'), ensure_ascii=False)
