"""T-440 약한 날 미션 후보 탐색. python3 -I t440-search.py <time.mjs> <작업 폴더> <시드 수> <머리말> <일차,…>
일차마다 xm 조합(기존 xm에 0~2개 더하거나 새로)을 바꿔 봇 P·PN·O·ON 완료율을 잼. 같은 미션 구성은 한 번만."""
import json,sys,os,subprocess,itertools
from concurrent.futures import ThreadPoolExecutor
mjs,wd,n,head,days=sys.argv[1:6]; os.makedirs(wd,exist_ok=True)
AUTH={11:[None,[["coffee",3],["restroom",7],["snack",13]],[["restroom",3],["coffee",7],["snack",13]],[["restroom",3],["snack",7],["shopping",13]]],
 12:[None,[["snack",3],["coffee",8],["restroom",14]],[["snack",3],["restroom",8],["nap",14]],[["restroom",3],["coffee",8],["snack",14]]],
 14:[None,[["snack",3],["coffee",8],["restroom",14]],[["snack",3],["restroom",8],["nap",14]],[["restroom",3],["coffee",8],["snack",14]]]}
def run(d,tag,patch,k=n):
    out=f"{wd}/{d}-{tag}.jsonl"
    p=subprocess.run(['node',mjs,f'{d}-{d}',str(k),'data',out,'P,PN,O,ON',head],env={**os.environ,'QA_PATCH':json.dumps(patch)},capture_output=True,text=True)
    if p.returncode: return None
    return [json.loads(l) for l in open(out)]
def show(d,tag,R):
    if not R or any('err' in r for r in R): return f"{d}|{tag}|오류 {(R or [{}])[0].get('err','')[:80]}"
    f=lambda b,g:round(100*sum(map(g,[r for r in R if r['bot'] in b]))/max(1,len([r for r in R if r['bot'] in b])))
    two=lambda r:r['ready2'] is not None
    return f"{d}|{tag}|{' '.join(R[0]['ids'])}|"+'/'.join(str(f([b],two)) for b in ('P','PN','O','ON'))+f"|별2+ {f(['P','PN'],lambda r:r['s']>=2)} 적발 {f(['P','PN'],lambda r:r['o']=='caught')} 야근 {f(['P','PN'],lambda r:r['o']=='overtime')}|최대 {max(r['sec'] for r in R):.0f}"
def day(d):
    L=[]
    if d<16:
        for i,m in enumerate(AUTH[d]):
            o=json.load(open('data/days.json'))['pacing']['ao'].get(str(d),{})
            L.append(show(d,f'm{i}',run(d,f'm{i}',{} if m is None else {f'days.pacing.ao.{d}':{**o,'m':m}})))
    else:
        cur=json.load(open('data/days.json'))['generator']['dayOverrides'].get(str(d),{}); base=cur.get('xm',[]); seen={}; q=[tuple(base),()]; tried=set()
        while q and len(seen)<9:
            x=q.pop(0)
            if x in tried or len(x)>4: continue
            tried.add(x)
            pt={**cur,'xm':list(x)}
            if not x: pt.pop('xm')
            R0=run(d,'probe',{f'days.generator.dayOverrides.{d}':pt},1)
            if not R0 or 'err' in R0[0]: continue
            ids=tuple(R0[0]['ids'])
            if ids in seen: continue
            seen[ids]=x; tag='-'.join(x) or 'none'
            L.append(show(d,tag+('*' if x==tuple(base) else ''),run(d,tag,{f'days.generator.dayOverrides.{d}':pt})))
            q+= [tuple(sorted(set(x)|{m})) for m in ids]
    print('\n'.join(L),flush=True)
with ThreadPoolExecutor(3) as ex: list(ex.map(day,map(int,days.split(','))))
