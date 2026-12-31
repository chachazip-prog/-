"""한 파일짜리 시험판 만들기: python3 tools/build.py (venv의 fontTools 필요) → dist/index.html"""
import base64, io, json, os, re, subprocess
from PIL import Image
from fontTools import subset
from fontTools.ttLib import TTFont
G = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); M = G + '/../../molrae-toegeun/game'
F = json.load(open(M + '/assets/sprites/sheet.json'))['frames']; A = Image.open(M + '/assets/sprites/sheet.png').convert('RGBA')
who = ['bg_c_f', 'bg_a_m', 'player_f_h1', 'snitch_m', 'player_m', 'bg_b_f', 'helper_m', 'accomplice_m']
names = [f'head/{w}_front' for w in who] + [f'head/{w}_{d}' for w in ('hr_f', 'teamlead_m', 'senior_f', 'senior_m', 'teamlead_f', 'exec_m', 'guard_m', 'exec_f', 'hr_m', 'ceo_f', 'guard_f', 'ceo_m', 'snitch_f') for d in ('front', 'back', 'side')] + ['acc/glasses'] + ['mood/' + m for m in 'calm sleepy yum happy look tense poker panic found suspect'.split()] + [f'emo/{e}_{i}' for e in ('sweat', 'note') for i in (0, 1)]
im = Image.new('RGBA', (256, 256)); x = y = h = 0; out = {}
for n in names:
    q = F[n]['frame']; a = F[n]['anchor']; s = A.crop((q['x'], q['y'], q['x'] + q['w'], q['y'] + q['h']))
    if x + s.width > 256: x = 0; y += h + 1; h = 0
    im.paste(s, (x, y)); out[n] = [x, y, s.width, s.height, a['x'], a['y']]; x += s.width + 1; h = max(h, s.height)
b = io.BytesIO(); im.crop((0, 0, 256, y + h)).save(b, 'PNG', optimize=True)
sim = open(G + '/src/sim.js').read(); js = open(G + '/src/game.js').read() + open(G + '/src/duel.js').read()
f = TTFont(M + '/public/fonts/mt-ui.woff2'); o = subset.Options(); o.flavor = 'woff2'; ss = subset.Subsetter(o); txt = ''.join(sorted(set(sim + js + ''.join(chr(c) for c in range(32, 127))))); miss = [c for c in re.sub(r'//.*', '', js + sim) if ord(c) > 0x2000 and ord(c) not in f.getBestCmap()]
print('글꼴에 없는 글자', sorted(set(miss))); ss.populate(text=txt); ss.subset(f); fb = io.BytesIO(); f.flavor = 'woff2'; f.save(fb)
os.makedirs(G + '/dist', exist_ok=True); code = subprocess.run([M + '/node_modules/.bin/esbuild', G + '/src/game.js', '--bundle', '--minify', '--format=iife', '--charset=utf8'], capture_output=True, text=True, check=True).stdout
e = lambda v: base64.b64encode(v).decode()
html = f'''<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>몰래딴짓 시험판</title><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"><style>@font-face{{font-family:UI;font-weight:700;src:url(data:font/woff2;base64,{e(fb.getvalue())})}}html,body{{margin:0;height:100%;overflow:hidden;background:#e3e9f5;overscroll-behavior:none}}canvas{{display:block;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}}</style></head><body><canvas id="c" aria-label="몰래딴짓 게임 화면"></canvas><script>window.ATLAS={{src:"data:image/png;base64,{e(b.getvalue())}",f:{json.dumps(out)}}};</script><script>{code}</script></body></html>'''
open(G + '/dist/index.html', 'w').write(html); print('용량', len(html.encode()))
