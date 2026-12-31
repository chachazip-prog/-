import json,random
from PIL import Image
S='/tmp/claude-0/s/363627911151/scratchpad/art/'
f=json.load(open('assets/sprites/sheet.json'))['frames']; im=Image.open('assets/sprites/sheet.png').convert('RGBA')
H=lambda s:tuple(int(s[i:i+2],16) for i in(1,3,5))+(255,)
C={k:H(v) for k,v in dict(o='#2a2140',w='#f0c98c',W='#e0ae6a',v='#c98f4e',b='#9a6535',B='#74482a',s='#141a33',c='#2a6f9e',C='#46b7d8',L='#bff3ff',g='#8a90ad',G='#b9bfd6',h='#e6eaf6',p='#ffffff',P='#cfd6ea',r='#4c5a86',R='#6f7fb0',n='#38436b',t='#2f9e5c',T='#4fd07f',Y='#a8f0a0',D='#1c6e47',m='#f26b5b',y='#ffd257',q='#d8713f',Q='#a94e2b').items()}
def put(name,rows):
    r=f[name]['frame']; assert (r['w'],r['h'])==(len(rows[0]),len(rows)),(name,r,len(rows[0]),len(rows))
    for y,l in enumerate(rows):
        assert len(l)==r['w'],(name,y,len(l))
        for x,c in enumerate(l): im.putpixel((r['x']+x,r['y']+y),C[c] if c!='.' else (0,0,0,0))
mon=["..oooooooooo....","..oscccccccso...","..osLCCcCCcso...","..osCcCCCccso...","..oscCCcCCcso...","..osssssssSso...".replace('S','s'),"..ooooggoooo...."]
mon=[(r+'................')[:16] for r in mon]
desk=["owwwwwggggwwwwwo","owwwwwwwwwwwwwwo","owwhPhPhPwwmmwwo","owWgggggggWmqWWo","oWWWWWWWWWWWWWWo","ovvvvvvvvvvvvvvo","obbbbbbbbbbbbbbo","oBBBBBBBBBBBBBBo","oooooooooooooooo"]
put('furn/desk_monitor',mon+desk)
put('furn/desk_papers',["................"]*6+["oooooooooooooooo","owwwwwwwwwwwwwwo","owppppwwpppwwtwo","owpPPpwwpPpwtTto","owppppwwpppwwDwo","oWWWWWWWWWWWWWWo","ovvvvvvvvvvvvvvo","obbbbbbbbbbbbbbo","oBBBBBBBBBBBBBBo","oooooooooooooooo"])
bd=[r for r in desk]; bd[2]="owwhPhPhPwyyywwo"
put('furn/desk_boss',mon+[x.replace('w','W').replace('v','q').replace('b','Q') if i>3 else x for i,x in enumerate(bd)])
ch=["................"]*3+["....oooooooo....","...oRRRRRRRRo...","...oRrrrrrrro...","...oRrrrrrrro...","...ornnnnnnro...","....oooooooo....","...oRRrrrrrro...","...onnnnnnnno...","....oooooooo....",".......og.......","....oggggggo....","....og.og.go....","................"]
put('furn/chair',ch); put('furn/chair_exec',[r.replace('R','q').replace('r','Q').replace('n','B') for r in ch])
def recol(name,mp):
    r=f[name]['frame']
    for y in range(r['h']):
        for x in range(r['w']):
            q=(r['x']+x,r['y']+y); c=im.getpixel(q); k='#%02x%02x%02x'%c[:3]
            if c[3] and k in mp: im.putpixel(q,H(mp[k]))
soft={'#16152b':'#2a2140'}
for k in f:
    if k.split('/')[0] in('tall','tall2','wide','wide2','wide24','furn2','big','big32','booth','furn') and k not in('furn/desk_monitor',): recol(k,soft)
# 칸막이: 파란 천 + 밝은 윗면
for k in('furn/partition_v','furn/partition_v_mid','furn/partition_v_top'): recol(k,{'#c8cde2':'#8fb6d9','#7b809e':'#5b86b3','#ffffff':'#d4e8f7','#aeb9d3':'#7aa3cb'})
# 화분: 잎 명암
r=f['tall/plant']['frame']; W,Hh=r['w'],r['h']; random.seed(4)
cx,cy=W/2-.5,8
for y in range(Hh):
    for x in range(W):
        q=(r['x']+x,r['y']+y); c=im.getpixel(q); k='#%02x%02x%02x'%c[:3]
        if not c[3]: continue
        if k in('#3ee073','#169a4a'):
            d=(x-cx+ (y-cy)*1.3)/8+random.choice((-.35,0,.35)); im.putpixel(q,C['Y' if d<-.75 else 'T' if d<0 else 't' if d<.8 else 'D'])
        elif k in('#c8cde2','#7b809e','#ffffff') : im.putpixel(q,C['q' if x<W/2+1 else 'Q'])
# 낮은 서랍·복합기: 옅은 청회색 3단
for k in('tall/copier','tall2/cabinet','tall2/cabinet_open','wide24/mfp'): recol(k,{'#c8cde2':'#dfe5f2','#7b809e':'#8e98bd'})
# 바닥: 나무 마루(결이 옅음), 탕비실 부드러운 타일
def floor(name,fn):
    r=f[name]['frame']
    for y in range(16):
        for x in range(16): im.putpixel((r['x']+x,r['y']+y),fn(x,y))
a,b,c,d=H('#f0dfbd'),H('#ecd9b4'),H('#e2cda3'),H('#f5e8cd')
def plank(off):
    def g(x,y):
        row=y//8; j=(row*9+off)%16
        if y%8==7: return c
        if x==j and y%8<7: return c
        if (x*5+y*11+off)%37==0: return c
        return a if (row+off)%2 else b
    return g
floor('tile/floor',plank(0)); floor('tile/floor_b',plank(5))
def pan(x,y):
    k=(x//8+y//8)%2; base=H('#f7fafc') if k else H('#cfe3e6')
    return H('#b9d2d6') if (x%8==7 or y%8==7) else (H('#ffffff') if (x%8==0 or y%8==0) and k else base)
floor('tile/floor_pantry',pan)
floor('tile2/floor_team2',lambda x,y:H('#b7c4e0') if (x*3+y*5)%13==0 else H('#c4d0e8') if (x+y)%2 else H('#bfcbe5'))
floor('tile/floor_meet',lambda x,y:H('#a9b6d8') if (x*3+y*7)%11==0 else H('#b4c0de'))
# 벽: 아래 걸레받이 + 위 밝은 띠
for k in f:
    if k.startswith(('tile/wall_','tile2/wall_')) and 'cap' not in k:
        r=f[k]['frame']
        for y in range(16):
            for x in range(16):
                q=(r['x']+x,r['y']+y); c0='#%02x%02x%02x'%im.getpixel(q)[:3]
                if c0=='#e3e9f5': im.putpixel(q,H('#dfeaf0' if y>3 else '#f1f7fa'))
                elif c0=='#aeb9d3' and y>9: im.putpixel(q,H('#b98a57'))
                elif c0=='#aeb9d3': im.putpixel(q,H('#c3d3dc'))
for k in('tile/wall_cap','tile/wall_cap_l','tile/wall_cap_r','tile/wall_cap_v'): recol(k,{'#3b3a5e':'#4a4668','#16152b':'#2a2140'})
im.save(S+'sheet.png')

# C안: 인물 머리·옷 색 밝게 + 머리 윤기
from collections import Counter
who={'player':('#5a3a2e','#8a5c44','#3b3a5e'),'teamlead':('#4a2f52','#7a5484','#6a4fc0'),'snitch':('#3f3a52','#6b6488','#3f7f6a'),'accomplice':('#6b4630','#9a6c49','#2f7d5a'),'senior':('#4b3a33','#7a6153','#456a9e'),'guard':('#3a3f5a','#5f688c','#3a5a8c'),'bg':('#5b4636','#8a6e55','#6a7396')}
done=set(); 
for k in f:
    p=k.split('/')[0]; w=next((v for n,v in who.items() if p.startswith(n)),None)
    if not w or '/' not in k: continue
    r=f[k]['frame']; key=(r['x'],r['y'])
    if key in done: continue
    done.add(key); top=None
    px=lambda x,y:'#%02x%02x%02x'%im.getpixel((r['x']+x,r['y']+y))[:3] if im.getpixel((r['x']+x,r['y']+y))[3] else ''
    G=[[px(x,y) for x in range(r['w'])] for y in range(r['h'])]
    rows=[y for y in range(r['h']) if any(c=='#2c2244' for c in G[y])]
    top=rows[0] if rows else 0
    for y in range(r['h']):
        for x in range(r['w']):
            c=G[y][x]; q=(r['x']+x,r['y']+y)
            if c=='#2c2244': im.putpixel(q,H(w[1] if top+2<=y<=top+3 and r['w']*.25<x<r['w']*.75 and (x+y)%4!=0 else w[0]))
            elif c=='#16152b': im.putpixel(q,H('#2a2140'))
            elif c=='#3b3a5e' and y>top+8: im.putpixel(q,H(w[2]))
im.save(S+'sheet2.png')
