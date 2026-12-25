"""T-298 집계: python3 -I tests/sim/t196-t298.py tests/.out/t298 [T-292 원자료 폴더(꺼짐 서명 비교)]"""
import glob, json, sys, collections
D = sys.argv[1]; P = sys.argv[2] if len(sys.argv) > 2 else None
R = [json.loads(l) for f in sorted(glob.glob(f'{D}/t298-*.jsonl')) for l in open(f) if l.strip()]
err = [r for r in R if 'error' in r]; R = [r for r in R if 'error' not in r]
ok = lambda r: r['stars'] >= 2 and r['outcome'] in ('leave', 'leave_short')
pct = lambda a, b: 100 * a / b if b else float('nan')
print(f'판 {len(R)} 오류 {len(err)}', err[:1])
idx = {(r['cfg'], r['day'], r['seed'], r['bot']): r for r in R}
CF = ['off', 'ot', 'wc', 'gz', 'hd', 'all']
def seg(a, b, cfg, bot): return [r for r in R if r['cfg'] == cfg and r['bot'] == bot and a <= r['day'] <= b]
def rate(L, f): return pct(sum(map(f, L)), len(L))
print('=== 목표 지표 (적발% / 칼퇴% [끔 대비 p] / 야근% / 판길이 평균·최대)')
for a, b in [(6, 15), (16, 30)]:
    for bot in ('disguise', 'careless'):
        o = seg(a, b, 'off', bot)
        co, ko = rate(o, lambda r: r['outcome'] == 'caught'), rate(o, ok)
        for c in CF:
            L = seg(a, b, c, bot)
            cc, kk = rate(L, lambda r: r['outcome'] == 'caught'), rate(L, ok)
            print(f' {a}~{b} {bot:8s} {c:3s} n={len(L)} 적발 {cc:5.1f} ({cc-co:+.1f}p) 칼퇴 {kk:5.1f} ({kk-ko:+.1f}p) 야근 {rate(L, lambda r: r["outcome"]=="overtime"):5.1f} 판길이 {sum(r["timeSec"] for r in L)/len(L):5.1f} 최대 {max(r["timeSec"] for r in L):5.1f}')
# 실제 시간(③ 슬로 포함) 최대
mx = max((r['timeSec'] + ((r['st'] or {}).get('graze') or {}).get('extraRealSec', 0), r['cfg'], r['day'], r['seed'], r['bot']) for r in R if r['cfg'] in CF)
print('판 길이 최대(③ 추가 실제시간 포함)', mx, ' 95초 초과 판:', collections.Counter(r['cfg'] for r in R if r['cfg'] in CF and r['timeSec'] + ((r['st'] or {}).get('graze') or {}).get('extraRealSec', 0) > 95))
print('=== CEO 날 생존(적발 아님) 위장: ', {c: f"{rate([r for r in R if r['cfg']==c and r['ceo'] and r['bot']=='disguise'], lambda r: r['outcome']!='caught'):.1f}% n={sum(1 for r in R if r['cfg']==c and r['ceo'] and r['bot']=='disguise')}" for c in CF})
print('=== 공정성(설정별 합계: 선행미달·짧은전조·무전조·화면밖시선틱·페이크 비율 최대·연속 / 원인불명 판)')
for c in CF + ['hdf', 'offf']:
    L = [r for r in R if r['cfg'] == c]
    fk = collections.Counter(); fmax = 0.0; cons = 0
    for r in L:
        for k, v in (r['fakes'] or {}).items():
            if v['tells'] >= 1: fk[k] += 0
            cons += v['consecutive']
    # 액터별 전체 페이크 비율
    agg = collections.defaultdict(lambda: [0, 0])
    for r in L:
        for k, v in (r['fakes'] or {}).items(): agg[k][0] += v['fakes']; agg[k][1] += v['tells']
    fr = {k: round(a / b, 3) for k, (a, b) in agg.items() if b >= 20}
    print(f' {c:4s} n={len(L)} 선행미달 {sum(r["onsetNoLead"] for r in L)} 짧은전조 {sum(r["lookShortTell"] for r in L)} 무전조 {sum(r["lookWithoutTell"] for r in L)} 화면밖 {sum(r["offGaze"] for r in L)} 페이크비율최대 {max(fr.values()) if fr else None} 연속 {cons} 원인불명판 {sum(r["unexplained"]>0 for r in L)} 틱 {sum(r["unexplained"] for r in L)}')
print('=== 원인불명 상승 귀속(켬 판에만 있고 끔 같은 판에는 없는 것)')
for c in ['ot', 'wc', 'gz', 'hd', 'all']:
    new = [r for r in R if r['cfg'] == c and r['unexplained'] > 0 and idx[('off', r['day'], r['seed'], r['bot'])]['unexplained'] == 0]
    gone = [r for r in R if r['cfg'] == c and r['unexplained'] == 0 and idx[('off', r['day'], r['seed'], r['bot'])]['unexplained'] > 0]
    sigd = sum(1 for r in R if r['cfg'] == c and r['sig'] != idx[('off', r['day'], r['seed'], r['bot'])]['sig'])
    print(f' {c}: 켬에서 새로 생긴 판 {len(new)}, 켬에서 사라진 판 {len(gone)}, (켬/끔 결과서명 다른 판 {sigd})')
    kc = collections.Counter()
    for r in [x for x in R if x['cfg'] == c]:
        for k, v in r['unexplainedBy'].items(): kc[k.split('/ev')[0] + ' ' + k.split('/ev')[1][:60]] += v
    ko = collections.Counter()
    for r in [x for x in R if x['cfg'] == 'off']:
        for k, v in r['unexplainedBy'].items(): ko[k.split('/ev')[0] + ' ' + k.split('/ev')[1][:60]] += v
    for k, v in kc.most_common(6): print(f'    {v:5d} (끔 {ko.get(k,0)}) {k}')
    for r in new[:2]: print('    예', r['uxs'][:1])
print('=== ① 통계(ot·all, 위장 봇)')
for c in ('ot', 'all'):
    rk = collections.defaultdict(collections.Counter); lead = []; tot = collections.Counter(); gz = [0, 0]
    for r in R:
        if r['cfg'] != c or not r['st'] or not r['st'].get('overtime'): continue
        o = r['st']['overtime']
        for k in ('spawnInsideMargin', 'capViolations'): tot[k] += o[k]
        lead += o['leads']
        if r['bot'] == 'disguise':
            x = rk[r['rank']]; x['판'] += 1
            for k in ('planned', 'announced', 'spawned', 'arrived', 'skipGate', 'skipOnscreen', 'skipCapFloor', 'skipCapScreen'): x[k] += o[k]
            gz[0] += o['gazeSec']; gz[1] += o['gazeTopSec']; x['gaze판'] += o['gazeSec'] > 0
    print(f' {c}: 선행 표본 {len(lead)} 최소 {min(lead) if lead else None} <0.6 {sum(v < 0.6 for v in lead)} 화면안생성 {tot["spawnInsideMargin"]} 상한위반 {tot["capViolations"]} 복귀자 시선 {gz[0]:.1f}s(최대배율 {gz[1]:.1f}s)')
    for k, x in sorted(rk.items()): n = x['판']; print(f'   {k}: 판 {n} 계획 {x["planned"]/n:.2f} 생성 {x["spawned"]/n:.2f} 도착 {x["arrived"]/n:.2f} 게이트생략 {x["skipGate"]} 시선기여판 {x["gaze판"]}')
print('=== ② 잠깐만(wc·all) — 일차별 1행(봇 무관 일정, 위장 봇 기준 outcome)')
for c in ('wc', 'all'):
    W = [r for r in R if r['cfg'] == c and r['st'] and r['st'].get('waitCall')]
    days = collections.defaultdict(collections.Counter)
    viol = sum(r['st']['waitCall']['int01Violations'] for r in W); t2d = [r['st']['waitCall']['tellToDecideSec'] for r in W if r['st']['waitCall']['tellToDecideSec'] is not None]
    ch = collections.Counter((r['bot'], r['st']['waitCall']['choice']) for r in W if r['st']['waitCall']['outcome'] == 'called')
    for r in W:
        if r['bot'] == 'disguise': days[r['day']][r['st']['waitCall']['outcome']] += 1
    called_days = [d for d, x in sorted(days.items()) if x['called'] > 0]
    oc = collections.Counter(r['st']['waitCall']['outcome'] for r in W)
    ceo_called = sum(1 for r in W if r['ceo'] and r['st']['waitCall']['triggered'])
    gate = collections.Counter(r['st']['waitCall']['gateFirstAfterDash'] for r in W if r['st']['waitCall']['choice'] == 'dash')
    print(f' {c}: 일정 날 {sorted(days)} 실제 호출 1회 이상 날 {called_days}({len(called_days)}일) outcome {dict(oc)} 선택 {dict(ch)} INT01위반 {viol} 예고→선택 최소 {min(t2d) if t2d else None} <0.6 {sum(v < 0.6 - 1e-9 for v in t2d)} 대표님날 호출 {ceo_called} 돌파후 게이트첫시도 {dict(gate)}')
    print('   일차별(위장 40시드):', {d: dict(x) for d, x in sorted(days.items())})
print('=== ③ 스침(gz·all)')
for c in ('gz', 'all'):
    G = [r for r in R if r['cfg'] == c and r['st'] and r['st'].get('graze')]
    cd = 0; cap = 0
    for r in G:
        at = r['st']['graze']['at']
        cd += sum(1 for i in range(1, len(at)) if at[i] - at[i-1] < 5 - 1e-6); cap += len(at) > 5
    ex = [r['st']['graze']['extraRealSec'] for r in G]
    for bot in ('disguise', 'careless'):
        cn = [r['st']['graze']['count'] for r in G if r['bot'] == bot]
        print(f' {c} {bot}: 판 {len(cn)} 하루 평균 {sum(cn)/len(cn):.2f} 분포 {dict(sorted(collections.Counter(cn).items()))}')
    print(f' {c}: 쿨다운 위반 {cd} 하루5회 초과 {cap} extraRealSec 최대 {max(ex)}')
gzs = [r for r in R if r['cfg'] == 'gz']
print(' ③만 켬 vs 끔 결과서명 다른 판', sum(r['sig'] != idx[('off', r['day'], r['seed'], r['bot'])]['sig'] for r in gzs), ' 의심시계열 포함 서명 다른 판', sum(r['sigFull'] != idx[('off', r['day'], r['seed'], r['bot'])]['sigFull'] for r in gzs), '/', len(gzs))
print('=== ④ 숨기(hd·all)')
for c in ('hd', 'all'):
    H = [r for r in R if r['cfg'] == c and r['st'] and r['st'].get('hide')]
    v = collections.Counter(); ex = collections.Counter(); res = collections.Counter(); sp = collections.Counter()
    for r in H:
        h = r['st']['hide']
        for k in ('escapeViolations', 'tellViolations', 'offscreenPeekJudged', 'riseWhileHidden', 'found', 'entries', 'botEnters', 'stuffy', 'deniedLimit'): v[k] += h[k]
        v['총숨기초과'] += h['totalSec'] > 15 + 1e-6; v['4회초과'] += h['entries'] > 4; v['1회6초초과'] += h['maxSessionSec'] > 6 + 1e-6; v['추가감소초과'] += h['extraDecay'] > 0.45 + 1e-6
        v['확인3회초과'] += len(h['checks']) > 3
        at = [x['at'] for x in h['checks']]; v['확인쿨다운위반'] += sum(1 for i in range(1, len(at)) if at[i] - at[i-1] < 12 - 1e-6)
        v['확인전조<0.6'] += sum(1 for x in h['checks'] if x['tellSec'] < 0.6 - 1e-9); v['여유<1.6'] += sum(1 for x in h['checks'] if x['escapeSec'] < 1.6 - 1e-9)
        for x in h['checks']: res[x['result']] += 1
        fk = [x['fake'] for x in h['checks']]; v['페이크연속'] += sum(1 for i in range(1, len(fk)) if fk[i] and fk[i-1])
        for k2, n2 in h['exits'].items(): ex[k2] += n2
        for a0, a1 in h['foundSus']: v['들킴후>0.9'] += a1 > 0.9 * 1 + 1e-6 and a1 > a0
        if r['bot'] == 'disguise': sp[h['spots']] += 1
    nch = sum(res.values()); print(f' {c}: 판 {len(H)} {dict(v)}\n    나온 이유 {dict(ex)} 확인 결과 {dict(res)} 페이크 비율 {res["fake"]/nch if nch else None:.3f}\n    하루 숨는 곳 수(위장 판 수) {dict(sorted(sp.items()))}')
    for bot in ('disguise', 'careless'):
        hb = [r for r in H if r['bot'] == bot]; print(f'    {bot}: 숨은 판 비율 {pct(sum(r["st"]["hide"]["entries"]>0 for r in hb), len(hb)):.1f}% 판당 진입 {sum(r["st"]["hide"]["entries"] for r in hb)/len(hb):.2f} 들킴 {sum(r["st"]["hide"]["found"] for r in hb)}')
# 0곳인 날
zero = sorted({r['day'] for r in R if r['cfg'] == 'hd' and r['st'] and r['st'].get('hide') and r['st']['hide']['spots'] == 0}); print(' 숨는 곳 0곳인 일차', zero, ' 1곳인 일차', sorted({r['day'] for r in R if r['cfg']=='hd' and r['st'] and r['st'].get('hide') and r['st']['hide']['spots']==1}))
print(' 숨기 없는 날(hide 통계 없음) 일차', sorted({r['day'] for r in R if r['cfg']=='hd' and not (r['st'] and r['st'].get('hide'))}))
# 남녀
mf = [(r, idx.get(('hdf', r['day'], r['seed'], r['bot']))) for r in R if r['cfg'] == 'hd']
mf = [(a, b) for a, b in mf if b]
print('=== ④ 남/여(hd vs hdf, 같은 시드): 판', len(mf), '숨는 곳 칸 다른 판', sum(((a['st'] or {}).get('hide') or {}).get('spotTiles') != ((b['st'] or {}).get('hide') or {}).get('spotTiles') for a, b in mf),
      '결과서명 다른 판', sum(a['sig'] != b['sig'] for a, b in mf))
mf0 = [(r, idx.get(('offf', r['day'], r['seed'], r['bot']))) for r in R if r['cfg'] == 'off']; mf0 = [(a, b) for a, b in mf0 if b]
print('    기준(끔 남/여) 결과서명 다른 판', sum(a['sig'] != b['sig'] for a, b in mf0), '/', len(mf0))
for a, b in [(6, 15), (16, 30)]:
    for bot in ('disguise', 'careless'):
        for c in ('hd', 'hdf', 'off', 'offf'):
            L = seg(a, b, c, bot); print(f'    {a}~{b} {bot} {c}: 적발 {rate(L, lambda r: r["outcome"]=="caught"):.1f} 칼퇴 {rate(L, ok):.1f} 숨기진입 {sum(((r["st"] or {}).get("hide") or {}).get("entries",0) for r in L)} 들킴 {sum(((r["st"] or {}).get("hide") or {}).get("found",0) for r in L)}')
print('=== 결정론(all 재실행)')
d = [r for r in R if r['sig2']]; print(' 재실행', len(d), '불일치', sum(r['sig2'] != r['sigLt'] for r in d))
if P:
    Q = [json.loads(l) for f in sorted(glob.glob(f'{P}/t292-*.jsonl')) for l in open(f) if l.strip()]
    Q = {(r['day'], r['seed'], r['bot']): r for r in Q if r.get('cfg') == 'off' and 'sig' in r}
    m = [(r, Q.get((r['day'], r['seed'], r['bot']))) for r in R if r['cfg'] == 'off']; m = [(a, b) for a, b in m if b]
    print('=== 꺼짐 서명 vs T-292 원자료(끔):', len(m), '판 비교, 불일치', sum(a['sig'] != b['sig'] for a, b in m))
