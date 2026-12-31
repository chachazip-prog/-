"""몰래딴짓 핵심 화면 시안(180×320). 얼굴은 몰래퇴근 스프라이트를 임시로 빌려 톤만 확인. 사용: python3 concept.py out.png font.ttf"""
import json, sys, os
from PIL import Image, ImageDraw, ImageFont
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../molrae-toegeun/game/assets/sprites/')
A = Image.open(R + 'sheet.png').convert('RGBA'); F = json.load(open(R + 'sheet.json'))['frames']
FT = sys.argv[2]; K = 4; INK = '#1f2340'
def spr(n):
    f = F[n]; q = f['frame']; return A.crop((q['x'], q['y'], q['x'] + q['w'], q['y'] + q['h'])), f['anchor']
def put(im, n, x, y, flip=False):
    s, a = spr(n); im.alpha_composite(s, (max(0, round(x - s.width * a['x'])), max(0, round(y - s.height * a['y']))))
def kid(im, who, mood, x, y, shirt, glasses=False, emo=None):
    d = ImageDraw.Draw(im)
    d.rectangle((x - 9, y - 11, x + 9, y + 1), fill=INK); d.rectangle((x - 8, y - 10, x + 8, y + 1), fill=shirt); d.rectangle((x - 3, y - 10, x + 3, y - 7), fill='#ffffff')
    put(im, f'head/{who}_front', x, y + 6); put(im, f'mood/{mood}', x, y + 6)
    if glasses: put(im, 'acc/glasses', x, y + 6)
    if emo: put(im, f'emo/{emo}_0', x + 14, y - 14)
def desk(d, x, y, item=None):
    d.rectangle((x - 17, y, x + 17, y + 12), fill=INK); d.rectangle((x - 16, y + 1, x + 16, y + 7), fill='#eec07a'); d.rectangle((x - 16, y + 8, x + 16, y + 11), fill='#c98c4a')
    if item == 'book': d.rectangle((x - 9, y - 3, x + 9, y + 5), fill=INK); d.rectangle((x - 8, y - 2, x - 1, y + 4), fill='#fff'); d.rectangle((x + 1, y - 2, x + 8, y + 4), fill='#fff'); [d.line((x + a, y + b, x + a + 4, y + b), fill='#9fb0cc') for a in (-7, 2) for b in (0, 2)]
    if item == 'snack': d.rectangle((x - 5, y - 6, x + 5, y + 5), fill=INK); d.rectangle((x - 4, y - 5, x + 4, y + 4), fill='#ff9d3c'); d.rectangle((x - 2, y - 2, x + 2, y + 1), fill='#ffe58a')
    if item == 'tower':
        for i, c in enumerate(('#fff', '#8fd0ff', '#ffc0d6', '#fff', '#b9ecab')): d.rectangle((x - 5 + i % 2, y + 1 - i * 4, x + 5 + i % 2, y + 5 - i * 4), fill=c, outline=INK)
    if item == 'plane': d.polygon([(x - 9, y + 3), (x + 9, y - 2), (x - 3, y + 6)], fill='#fff', outline=INK)
    if item == 'comic': d.rectangle((x - 9, y - 6, x + 9, y + 5), fill=INK); d.rectangle((x - 8, y - 5, x - 1, y + 4), fill='#ffe36e'); d.rectangle((x + 1, y - 5, x + 8, y + 4), fill='#ff8fa8')
KIDS = [('bg_c_f', '#7bc4f0'), ('bg_a_m', '#f3a65a'), ('player_f_h1', '#b79bf0'), ('snitch_m', '#7ed39a'), ('player_m', '#ffd45c'), ('bg_b_f', '#f28aa0'), ('helper_m', '#8fb4f5'), ('bg_buddy_f', '#8ad7cf'), ('accomplice_m', '#f2b0c8')]
def room(im):
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 180, 320), fill='#e9c994')
    for y in range(66, 250, 9): d.line((0, y, 180, y), fill='#dfba82')
    d.rectangle((0, 26, 180, 65), fill='#fbf3dc'); d.rectangle((0, 58, 180, 66), fill='#8fc3a5'); d.line((0, 66, 180, 66), fill=INK)
    for i in range(6): d.rectangle((6 + i * 13, 34, 18 + i * 13, 62), fill=('#f6a76b', '#7cc1ea', '#8fd19e')[i % 3], outline=INK); d.point((16 + i * 13, 49), fill=INK)
    d.rectangle((94, 32, 142, 56), fill='#c98c4a', outline=INK)
    for i, c in enumerate(('#fff', '#ffe36e', '#ffc0d6', '#b9ecab')): d.rectangle((97 + i * 11, 35 + i % 2 * 3, 105 + i * 11, 48 + i % 2 * 3), fill=c, outline=INK)
    d.ellipse((151, 33, 171, 53), fill='#fff', outline=INK); d.line((161, 43, 161, 36), fill=INK); d.line((161, 43, 166, 45), fill=INK)
def hud(im, t, risk, line):
    d = ImageDraw.Draw(im); d.rectangle((0, 0, 180, 26), fill='#ffffff'); d.line((0, 26, 180, 26), fill=INK)
    d.rectangle((52, 6, 134, 11), fill='#dfe5f2', outline=INK); d.rectangle((53, 7, 53 + int(80 * t), 10), fill='#3aa7f0')
    d.rectangle((52, 16, 134, 21), fill='#dfe5f2', outline=INK); d.rectangle((53, 17, 53 + int(80 * risk), 20), fill='#ff4d5e' if risk > .5 else '#ffc83c')
def ledge(im):
    d = ImageDraw.Draw(im); d.rectangle((0, 246, 180, 256), fill='#7a5230'); d.line((0, 246, 180, 246), fill=INK); d.rectangle((14, 243, 34, 248), fill='#fff', outline=INK); d.rectangle((140, 241, 164, 248), fill='#3c6fd6', outline=INK); d.rectangle((0, 257, 180, 320), fill='#e3e9f5')
def btn(im, x0, x1, c): d = ImageDraw.Draw(im); d.rectangle((x0, 264, x1, 312), fill=INK); d.rectangle((x0 + 1, 265, x1 - 1, 308), fill=c); d.rectangle((x0 + 1, 309, x1 - 1, 311), fill='#b9c4da')
def teacher(im, back):
    body = Image.new('RGBA', (180, 320)); d = ImageDraw.Draw(body); x, y = 90, 240
    d.rectangle((x - 12, y - 12, x + 12, y + 8), fill=INK); d.rectangle((x - 11, y - 11, x + 11, y + 8), fill='#4c8f7c')
    if not back: d.rectangle((x - 3, y - 11, x + 3, y - 2), fill='#fff'); d.rectangle((x + 12, y - 16, x + 27, y - 11), fill='#4c8f7c', outline=INK); d.rectangle((x + 25, y - 18, x + 30, y - 12), fill='#f6c79c', outline=INK); d.rectangle((x + 30, y - 18, x + 35, y - 16), fill='#fff', outline=INK)
    put(body, 'head/hr_f_' + ('back' if back else 'front'), x, y + 5)
    if not back: put(body, 'mood/calm', x, y + 5)
    c = body.crop((40, 180, 140, 252)).resize((140, 101), Image.NEAREST); im.alpha_composite(c.crop((0, 0, 140, 96)), (20, 150))
GX, GY = (32, 90, 148), (96, 133, 170)
def scene(kind):
    im = Image.new('RGBA', (180, 320)); room(im); d = ImageDraw.Draw(im)
    fun = [('sleepy', None, None), ('yum', 'snack', None), ('happy', 'comic', None), ('smug', 'book', None), ('yum', 'comic', None), ('look', 'plane', None), ('happy', 'tower', None), ('look2', None, None), ('smug', 'plane', None)]
    cone = kind == 'look'
    if cone:
        ov = Image.new('RGBA', im.size); od = ImageDraw.Draw(ov); od.polygon([(90, 182), (4, 78), (112, 72)], fill=(255, 60, 80, 90)); im.alpha_composite(ov)
    for i, (who, c) in enumerate(KIDS):
        x, y = GX[i % 3], GY[i // 3]
        if i == 7: continue
        m, it, _ = fun[i]
        if cone and i in (0, 1, 3, 4): m, it = ('poker', 'book')
        if kind == 'pass': m, it = {2: ('happy', 'book'), 4: ('happy', 'book'), 6: ('look', 'book')}.get(i, ('calm', 'book'))
        kid(im, who, 'tense' if cone and i == 4 else m, x, y, c, who.startswith('snitch'), 'sweat' if cone and i == 4 else None)
        desk(ImageDraw.Draw(im), x, y, it)
    d = ImageDraw.Draw(im); d.rectangle((70, 146, 110, 147), fill='#ffc83c'); d.polygon([(86, 98), (94, 98), (90, 103)], fill='#ffc83c', outline=INK)
    if kind == 'pass':
        for a, b in (((40, 150), (78, 132)), ((104, 122), (136, 98))):
            for k in range(8): x = a[0] + (b[0] - a[0]) * k / 7; y = a[1] + (b[1] - a[1]) * k / 7; d.rectangle((x - 1, y - 1, x + 2, y + 2), fill='#fff', outline='#3aa7f0')
        d.rectangle((52, 134, 64, 143), fill='#fff', outline=INK); d.line((52, 134, 58, 139), fill=INK); d.line((58, 139, 64, 134), fill=INK)
    teacher(im, cone); ledge(im); hud(im, {'fun': .45, 'look': .5, 'pass': .7}[kind], {'fun': .2, 'look': .62, 'pass': .3}[kind], '')
    if cone: btn(im, 8, 172, '#ffffff')
    else: btn(im, 8, 172, '#ffe36e')
    return im
def finish(im, labels):
    b = im.resize((180 * K, 320 * K), Image.NEAREST); d = ImageDraw.Draw(b)
    for t, x, y, s, c, an in labels: d.text((x * K, y * K), t, font=ImageFont.truetype(FT, s * K), fill=c, anchor=an)
    return b
base = lambda t: [('2교시', 6, 13, 10, INK, 'lm'), ('딴짓', 50, 9, 7, INK, 'rm'), ('눈치', 50, 19, 7, INK, 'rm'), (t, 174, 13, 10, INK, 'rm')]
out = [(finish(scene('fun'), base('0:32') + [('꾹 누르면 만화책', 90, 288, 13, INK, 'mm')]), '선생님이 판서할 때: 꾹'),
       (finish(scene('look'), base('0:27') + [('손 떼고 바른 자세!', 90, 288, 13, '#e0243c', 'mm')]), '돌아보면: 손 떼기'),
       (finish(scene('pass'), base('0:14') + [('밀어서 쪽지 전달', 90, 288, 13, INK, 'mm')]), '친구가 부르면: 밀어서 전달')]
W = Image.new('RGB', (3 * 720 + 160, 1280 + 170), '#ffffff'); d = ImageDraw.Draw(W)
for i, (b, t) in enumerate(out): x = 40 + i * 760; W.paste(b.convert('RGB'), (x, 120)); d.text((x + 360, 62), t, font=ImageFont.truetype(FT, 48), fill=INK, anchor='mm')
W.save(sys.argv[1])
