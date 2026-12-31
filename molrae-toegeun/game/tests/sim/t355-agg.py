import json,glob,sys,collections
d=sys.argv[1]
rows=[json.loads(l) for f in glob.glob(d+'/p-*.jsonl') for l in open(f)]
err=[r for r in rows if 'error' in r]; rows=[r for r in rows if 'error' not in r]
print('rows',len(rows),'errors',len(err))
for e in err[:3]: print(e['error'][:200])
G=collections.defaultdict(list)
for r in rows: G[(r['day'],r['pac'],r['bot'])].append(r)
def st(rs):
    n=len(rs); 
    return dict(n=n,t=sum(r['timeSec'] for r in rs)/n,tmax=max(r['timeSec'] for r in rs),s2=100*sum(r['stars']>=2 for r in rs)/n,s3=100*sum(r['stars']>=3 for r in rs)/n,caught=100*sum(r['outcome']=='caught' for r in rs)/n)
out={}
print('day mode | ON: t(max) dis★2+ nov★2+ dis★3 caught(d/n) | OFF: ...')
for day in range(1,65):
    a=[]
    for pac in (True,False):
        dd=st(G[(day,pac,'disguise')]);nn=st(G[(day,pac,'novice')])
        out[(day,pac)]=(dd,nn); a.append(f"{(dd['t']+nn['t'])/2:5.1f}({max(dd['tmax'],nn['tmax']):4.1f}) {dd['s2']:3.0f}/{nn['s2']:3.0f} ★3 {dd['s3']:3.0f}/{nn['s3']:3.0f} c {dd['caught']:3.0f}/{nn['caught']:3.0f}")
    m=G[(day,True,'disguise')][0]; print(f"{day:2d} {m['mode'][:6]:6s}{'C' if m['ceo'] else ' '} | "+' | '.join(a))
# totals
for pac in (True,False):
    allr=[r for r in rows if r['pac']==pac]
    for bn in ('disguise','novice',None):
        rs=[r for r in allr if bn is None or r['bot']==bn]
        print('ALL pac',pac,bn,'mean t %.1f'%(sum(r['timeSec'] for r in rs)/len(rs)),'max %.1f'%max(r['timeSec'] for r in rs),'>75:',sum(r['timeSec']>75 for r in rs))
# fairness
for pac in (True,False):
    rs=[r for r in rows if r['pac']==pac]
    print('fair pac',pac,{k:sum((r[k] if isinstance(r[k],int) else 0) for r in rs) for k in ('onsetNoLead','lookShortTell','lookWithoutTell','offGaze','camMis','unexplained')},
      'fakeConsec',sum(v['consecutive'] for r in rs for v in r['fakes'].values()), 'fakeMax',max([v['fakes'] for r in rs for v in r['fakes'].values()]+[0]))
    # caught without cause?
    print('  caught total',sum(r['outcome']=='caught' for r in rs),'cause null',sum(r['outcome']=='caught' and not r['caughtCause'] for r in rs))
# determinism
bad=[r for r in rows if r['sig2'] and r['sig']!=r['sig2']]; chk=[r for r in rows if r['sig2']]
print('determinism checked',len(chk),'mismatch',len(bad))
# specific day groups
def grp(name,days,pac=True):
    for bn in ('disguise','novice'):
        rs=[r for r in rows if r['day'] in days and r['pac']==pac and r['bot']==bn]
        if rs: print(name,'pac',pac,bn,'n',len(rs),'t %.1f'%(sum(r['timeSec'] for r in rs)/len(rs)),'★2+ %.0f'%(100*sum(r['stars']>=2 for r in rs)/len(rs)),'★3 %.0f'%(100*sum(r['stars']>=3 for r in rs)/len(rs)),'caught %.0f'%(100*sum(r['outcome']=='caught' for r in rs)/len(rs)))
dl=sorted({r['day'] for r in rows if r['mode']=='crackdown'}); print('deadline days',dl)
for p in (True,False): grp('deadline',set(dl),p); grp('d59',{59},p); grp('d1-5',set(range(1,6)),p); grp('d6-64',set(range(6,65)),p)
