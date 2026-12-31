"""학교편 시험판 그림: 몰래퇴근 그림판을 복사해 필요한 칸만 다시 그림(원본은 건드리지 않음)."""
import json, re
from PIL import Image, ImageDraw

INK, NAVY, WHITE, WOOD, WOOD_D, WOOD_L = '#16152b', '#3b3a5e', '#ffffff', '#c8863c', '#8a5528', '#e8b468'
GREEN, GREEN_D, STEEL, STEEL_D, STEEL_L = '#2f7a5c', '#1f5a44', '#aeb9d3', '#7b809e', '#e3e9f5'
TOP = {  # 학생 옷 → 같은 교복(회색 조끼·남색 바지). 주인공만 파란 윗옷
    '3ee073': 'aeb9d3', '169a4a': '8a94b4', '70e088': 'cfd7ea', '3f7566': '3b3a5e', '2d574c': '2d2c4a', '709080': '55547c',
    'ffd21f': 'aeb9d3', '3f6280': '3b3a5e', '2e4a64': '2d2c4a', '708890': '55547c',
    'f1e2c2': 'cfd7ea', 'dcc79c': 'aeb9d3', '56648c': '3b3a5e', '404b6c': '2d2c4a', 'e3e9f5': 'cfd7ea', '5a7062': '3b3a5e', '435549': '2d2c4a',
    '6c5c78': 'aeb9d3', '50445c': '8a94b4', '454060': '3b3a5e', '312d48': '2d2c4a', '3dd3e6': 'cfd7ea', '1b8db3': 'aeb9d3', '4a6a78': '3b3a5e', '364f5c': '2d2c4a',
}


def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,)


def art(src, out):
    J = json.load(open(src / 'sheet.json'))
    F, A = J['frames'], Image.open(src / 'sheet.png').convert('RGBA')

    def put(key, draw):
        q = F[key]['frame']
        im = Image.new('RGBA', (q['w'], q['h']), (0, 0, 0, 0))
        draw(ImageDraw.Draw(im), q['w'], q['h'])
        A.paste(im, (q['x'], q['y']))

    def remap(key, table, y0=0):
        q, t = F[key]['frame'], {rgb(a)[:3]: rgb(b) for a, b in table.items()}
        for y in range(y0, q['h']):
            for x in range(q['w']):
                p = A.getpixel((q['x'] + x, q['y'] + y))
                if p[3] and p[:3] in t:
                    A.putpixel((q['x'] + x, q['y'] + y), t[p[:3]])

    def cook(k, rows):
        q = F[k]['frame']
        for y in range(rows):
            for x in range(q['w']):
                r, g, b, a = A.getpixel((q['x'] + x, q['y'] + y))
                if a and b > r + 14 and b > 60 and not (r < 45 and g < 45):
                    v = 255 if b > 110 else 232 if b > 88 else 205
                    A.putpixel((q['x'] + x, q['y'] + y), (v, v, min(255, v + 8), 255))
                elif rows < q['h'] and (r, g, b) == (255, 210, 31):
                    A.putpixel((q['x'] + x, q['y'] + y), (255, 255, 255, 255))

    for k in F:
        who = k.split('/')[0]
        h = F[k]['frame']['h']
        if re.match(r'(snitch|accomplice|bg_[a-z]+)(_[mf])?$', who) and h >= 24:
            remap(k, TOP, h - 11)
        if re.match(r'guard(_[mf])?$', who):  # 배식 조리사: 흰옷·흰 모자
            cook(k, F[k]['frame']['h'])
        if re.match(r'head/guard', k):
            cook(k, 10)

    # 책상: 나무 상판 + 교과서·공책 / 교탁
    def desk(kind):
        def d(g, w, h):
            g.rectangle((0, 4, 15, 11), fill=INK)
            g.rectangle((1, 5, 14, 9), fill=WOOD_L)
            g.line((1, 10, 14, 10), fill=WOOD)
            g.line((1, 12, 1, 15), fill=STEEL_D); g.line((14, 12, 14, 15), fill=STEEL_D)
            g.rectangle((2, 12, 13, 12), fill=WOOD_D)
            if kind == 'a':
                g.rectangle((3, 5, 7, 8), fill=WHITE); g.rectangle((8, 5, 12, 8), fill='#f1e2c2'); g.line((8, 5, 8, 8), fill=INK)
                g.line((4, 6, 6, 6), fill=STEEL_D); g.line((10, 7, 11, 7), fill=STEEL_D)
            elif kind == 'b':
                g.rectangle((3, 4, 7, 8), fill='#2f9bff'); g.rectangle((4, 5, 6, 5), fill=WHITE)
                g.line((10, 5, 12, 7), fill='#ff2e55'); g.point((13, 8), fill=INK)
            else:
                g.rectangle((0, 1, 15, 15), fill=INK); g.rectangle((1, 2, 14, 5), fill=WOOD_L); g.rectangle((1, 7, 14, 14), fill=WOOD)
                g.rectangle((3, 9, 12, 12), fill=WOOD_D); g.rectangle((3, 0, 8, 3), fill='#ff2e55'); g.rectangle((4, 1, 7, 1), fill=WHITE); g.rectangle((11, 1, 12, 3), fill=WHITE)
        return d
    put('furn/desk_monitor', desk('a')); put('furn/desk_papers', desk('b')); put('furn/desk_boss', desk('t'))
    for k in ('furn/chair', 'furn/chair_s', 'furn/chair_high'):
        def chair(g, w, h):
            g.rectangle((3, 3, 12, 8), fill=INK); g.rectangle((4, 4, 11, 7), fill=WOOD); g.line((4, 4, 11, 4), fill=WOOD_L)
            g.rectangle((3, 9, 12, 11), fill=INK); g.rectangle((4, 10, 11, 10), fill=WOOD_L)
            g.line((4, 12, 4, 15), fill=STEEL_D); g.line((11, 12, 11, 15), fill=STEEL_D)
        put(k, chair)
    # 사물함 줄(칸막이 자리)
    for k in ('pfull/n', 'pfull/ns', 'pfull/s', 'pfull/o'):
        def locker(g, w, h, k=k):
            top = k in ('pfull/s', 'pfull/o')
            y0 = 14 if top else 26
            g.rectangle((1, y0, 14, 41), fill=INK)
            for y in range(y0 + 1, 40, 9):
                g.rectangle((2, y, 13, min(40, y + 7)), fill='#5fb3c9' if ((y // 9) % 2) else '#7cc7da')
                g.line((2, y, 13, y), fill='#a8e0ec'); g.rectangle((10, y + 3, 11, y + 4), fill=INK)
            if top:
                g.rectangle((1, y0 - 3, 14, y0), fill=INK); g.rectangle((2, y0 - 2, 13, y0 - 1), fill='#a8e0ec')
        put(k, locker)

    # 칠판·게시판(교실 앞벽)
    def wall(g):
        g.rectangle((0, 0, 15, 15), fill=STEEL_L); g.rectangle((0, 13, 15, 15), fill=WOOD_D); g.line((0, 13, 15, 13), fill=INK)
    def board(part):
        def d(g, w, h):
            wall(g)
            a, b = (1 if part == 'l' else 0), (14 if part == 'r' else 15)
            g.rectangle((a, 1, b, 12), fill=WOOD_D)
            g.rectangle((a + (1 if part == 'l' else 0), 2, b - (1 if part == 'r' else 0), 10), fill=GREEN)
            g.line((a, 11, b, 11), fill=WOOD_L)
            if part == 'l': g.line((4, 4, 12, 4), fill=WHITE); g.line((4, 7, 9, 7), fill='#ffd21f')
            if part == 'm': g.line((2, 5, 5, 5), fill=WHITE); g.ellipse((8, 3, 13, 8), outline=WHITE); g.rectangle((3, 11, 6, 11), fill=WHITE)
            if part == 'r': g.line((2, 4, 9, 4), fill=WHITE); g.line((2, 7, 6, 7), fill='#ff9db0'); g.rectangle((8, 9, 11, 10), fill='#f1e2c2')
        return d
    for p in 'lmr': put(f'tile2/wall_plaque_{p}', board(p))

    # 배식대(엘리베이터 자리): 스테인리스 통과 음식
    def serve(part):
        def d(g, w, h):
            g.rectangle((0, 0, 15, 15), fill=STEEL_L)
            for x in range(0, 16, 4): g.rectangle((x, 0, x + 1, 3), fill='#ff7a3d')
            g.rectangle((0, 5, 15, 15), fill=INK); g.rectangle((0, 6, 15, 11), fill=STEEL); g.rectangle((0, 12, 15, 14), fill=STEEL_D); g.line((0, 12, 15, 12), fill=WHITE)
            for x, c in ((1, {'l': '#ffffff', 'm': '#c8401f', 'r': '#ffd21f'}[part]), (9, {'l': '#ff8a4c', 'm': '#8a5528', 'r': '#58b368'}[part])):
                g.rectangle((x, 6, x + 5, 10), fill=INK); g.rectangle((x + 1, 7, x + 4, 9), fill=c); g.point((x + 2, 7), fill=WHITE)
        return d
    for p in 'lmr':
        for k in (f'tile/elev_{p}', f'tile/elev_open_{p}'): put(k, serve(p))

    # 급식실 식탁(회의 탁자·경비 부스 자리)
    def table(g, w, h):
        g.rectangle((0, 6, w - 1, h - 6), fill=INK); g.rectangle((1, 7, w - 2, h - 9), fill='#f1e2c2'); g.line((1, 7, w - 2, 7), fill=WHITE); g.line((1, h - 8, w - 2, h - 8), fill='#dcc79c')
        g.rectangle((3, h - 5, 5, h - 1), fill=STEEL_D); g.rectangle((w - 6, h - 5, w - 4, h - 1), fill=STEEL_D)
        for x in (3, 17):
            g.rectangle((x, 9, x + 11, 16), fill=STEEL_D); g.rectangle((x + 1, 10, x + 10, 15), fill=STEEL_L)
            g.rectangle((x + 1, 13, x + 4, 15), fill=WHITE); g.rectangle((x + 6, 13, x + 9, 15), fill='#ff7a3d'); g.rectangle((x + 2, 10, x + 3, 11), fill='#58b368'); g.rectangle((x + 6, 10, x + 8, 11), fill='#c8401f')
    put('big32/meet_table', table); put('booth/guard', table)

    # 매점 슬러시 기계
    def slush(g, w, h):
        g.rectangle((1, 1, 14, 23), fill=INK); g.rectangle((2, 2, 13, 11), fill='#cfeef5')
        g.rectangle((3, 4, 7, 10), fill='#ff5c8a'); g.rectangle((9, 4, 12, 10), fill='#3dd3e6'); g.point((4, 5), fill=WHITE); g.point((10, 5), fill=WHITE)
        g.rectangle((2, 12, 13, 16), fill=WHITE); g.rectangle((5, 13, 6, 15), fill=INK); g.rectangle((10, 13, 11, 15), fill=INK)
        g.rectangle((2, 17, 13, 22), fill='#ff5c8a'); g.rectangle((4, 18, 11, 20), fill=WHITE); g.line((5, 19, 10, 19), fill='#ff5c8a')
    put('tall/coffee', slush)
    # 청소도구함
    def broom(g, w, h):
        g.rectangle((1, 2, 14, 23), fill=INK); g.rectangle((2, 3, 13, 21), fill=STEEL); g.line((2, 3, 13, 3), fill=WHITE); g.line((7, 4, 7, 21), fill=STEEL_D); g.line((8, 4, 8, 21), fill=INK)
        for y in (6, 8): g.line((3, y, 5, y), fill=INK); g.line((10, y, 12, y), fill=INK)
        g.rectangle((5, 13, 6, 14), fill=INK); g.rectangle((9, 13, 10, 14), fill=INK); g.rectangle((2, 22, 13, 22), fill=STEEL_D)
    put('tall/copier', broom)

    def cup(g, w, h):
        g.line((7, 0, 6, 4), fill='#2f9bff'); g.rectangle((2, 3, 9, 5), fill=INK); g.rectangle((3, 3, 8, 4), fill='#ff9db0')
        g.polygon([(2, 5), (9, 5), (8, 11), (3, 11)], fill=INK); g.rectangle((3, 6, 8, 9), fill='#ff5c8a'); g.rectangle((4, 10, 7, 10), fill='#e03a6a'); g.line((4, 6, 4, 8), fill=WHITE)
    put('icon_coffee', cup)
    def tray(g, w, h):
        g.rectangle((0, 2, 11, 10), fill=INK); g.rectangle((1, 3, 10, 9), fill=STEEL_L)
        g.rectangle((1, 7, 4, 9), fill=WHITE); g.rectangle((6, 7, 10, 9), fill='#ff7a3d'); g.rectangle((1, 3, 3, 5), fill='#58b368'); g.rectangle((5, 3, 7, 5), fill='#c8401f'); g.rectangle((9, 3, 10, 5), fill='#ffd21f')
        g.line((5, 3, 5, 9), fill=STEEL_D); g.line((1, 6, 10, 6), fill=STEEL_D)
    put('icon_leave', tray)
    def seat(g, w, h):
        g.rectangle((1, 1, 12, 6), fill=INK); g.rectangle((2, 2, 11, 5), fill=WOOD); g.line((2, 2, 11, 2), fill=WOOD_L)
        g.rectangle((1, 8, 12, 10), fill=INK); g.rectangle((2, 9, 11, 9), fill=WOOD_L); g.line((3, 7, 3, 15), fill=STEEL_D); g.line((10, 7, 10, 15), fill=STEEL_D)
    put('ui/ic_seat', seat)
    def pour(g, w, h):
        g.line((9, 0, 8, 5), fill='#2f9bff'); g.rectangle((3, 4, 12, 6), fill=INK); g.rectangle((4, 4, 11, 5), fill='#ff9db0')
        g.polygon([(3, 6), (12, 6), (11, 15), (4, 15)], fill=INK); g.rectangle((5, 7, 10, 13), fill='#ff5c8a'); g.line((6, 8, 6, 11), fill=WHITE)
    put('ui/action_icon/stop', pour)
    def bag(g, w, h):
        g.arc((5, 0, 10, 6), 180, 0, fill=INK); g.rectangle((2, 3, 13, 15), fill=INK); g.rectangle((3, 4, 12, 14), fill='#2f9bff'); g.rectangle((4, 9, 11, 13), fill='#1d5fd1'); g.line((3, 7, 12, 7), fill=INK); g.rectangle((7, 10, 8, 11), fill='#ffd21f')
    put('ui/action_icon/pack', bag)

    # 첫 화면: 학교 건물
    def school(g, w, h):
        g.rectangle((2, 30, 141, 95), fill=INK); g.rectangle((3, 31, 140, 94), fill='#f1e2c2'); g.rectangle((3, 31, 140, 34), fill='#c8663c'); g.line((3, 35, 140, 35), fill=INK)
        g.rectangle((52, 2, 91, 95), fill=INK); g.rectangle((53, 3, 90, 94), fill='#ffefd0'); g.polygon([(48, 6), (71, -8), (95, 6)], fill='#c8663c'); g.line((48, 6, 95, 6), fill=INK)
        g.ellipse((64, 34, 79, 49), fill=INK); g.ellipse((65, 35, 78, 48), fill=WHITE); g.line((72, 42, 72, 37), fill=INK); g.line((72, 42, 75, 42), fill=INK)
        for x0 in (8, 24, 40 - 2, 96, 112, 128):
            for y0 in (41, 59, 77):
                x1 = x0 + 10
                if x0 == 38: x1 = 48
                g.rectangle((x0, y0, x1, y0 + 11), fill=INK); g.rectangle((x0 + 1, y0 + 1, x1 - 1, y0 + 10), fill='#8fd3f0'); g.line((x0 + 5, y0 + 1, x0 + 5, y0 + 10), fill=INK); g.line((x0 + 2, y0 + 4, x0 + 4, y0 + 2), fill=WHITE)
        for y0 in (55,):
            for x0 in (58, 75): g.rectangle((x0, y0, x0 + 10, y0 + 10), fill=INK); g.rectangle((x0 + 1, y0 + 1, x0 + 9, y0 + 9), fill='#8fd3f0')
        g.rectangle((58, 72, 85, 95), fill=INK); g.rectangle((60, 74, 71, 94), fill='#5fb3c9'); g.rectangle((73, 74, 83, 94), fill='#5fb3c9'); g.rectangle((54, 69, 89, 72), fill='#c8663c')
        g.line((20, 6, 20, 30), fill=INK); g.rectangle((21, 7, 34, 15), fill=INK); g.rectangle((21, 8, 33, 14), fill='#2f9bff'); g.ellipse((25, 9, 29, 13), fill=WHITE)
    put('ui/title_building', school)

    # 끝 장면: 거리 → 급식실
    def cafe(g, w, h):
        g.rectangle((0, 0, w, 58), fill='#ffefd0'); g.rectangle((0, 52, w, 58), fill='#c8663c'); g.line((0, 59, w, 59), fill=INK)
        for y in range(60, h, 12):
            for x in range(0, w, 12): g.rectangle((x, y, x + 11, y + 11), fill='#f5f0e0' if (x + y) // 12 % 2 else '#dfe6f0')
        for x in (8, 134): g.rectangle((x, 8, x + 34, 34), fill=INK); g.rectangle((x + 1, 9, x + 33, 33), fill='#8fd3f0'); g.line((x + 17, 9, x + 17, 33), fill=INK); g.line((x + 4, 18, x + 12, 10), fill=WHITE)
        g.rectangle((52, 4, 124, 16), fill=INK); g.rectangle((53, 5, 123, 15), fill=GREEN)
        for i, c in enumerate(('#ffffff', '#ffd21f', '#ff9db0', '#ffffff')): g.line((58 + i * 17, 10, 68 + i * 17, 10), fill=c)
        for x in range(48, 128, 8): g.rectangle((x, 20, x + 3, 24), fill='#ff7a3d'); g.rectangle((x + 4, 20, x + 7, 24), fill=WHITE)
        g.rectangle((46, 36, 130, 60), fill=INK); g.rectangle((47, 37, 129, 48), fill=STEEL); g.rectangle((47, 49, 129, 59), fill=STEEL_D); g.line((47, 49, 129, 49), fill=WHITE)
        for i, c in enumerate(('#ffffff', '#ff8a4c', '#c8401f', '#58b368', '#ffd21f')): g.rectangle((50 + i * 16, 38, 62 + i * 16, 46), fill=INK); g.rectangle((51 + i * 16, 39, 61 + i * 16, 45), fill=c); g.line((53 + i * 16, 40, 55 + i * 16, 40), fill=WHITE)
        for x in (4, 128): g.rectangle((x, 72, x + 43, 84), fill=INK); g.rectangle((x + 1, 73, x + 42, 81), fill='#f1e2c2'); g.rectangle((x + 4, 84, x + 6, 93), fill=STEEL_D); g.rectangle((x + 37, 84, x + 39, 93), fill=STEEL_D); g.rectangle((x + 14, 74, x + 28, 79), fill=STEEL_L); g.rectangle((x + 16, 76, x + 20, 78), fill='#ff7a3d'); g.rectangle((x + 23, 75, x + 26, 77), fill='#58b368')
    put('cine/bg_street', cafe)
    put('cine/bg_street_lights', lambda g, w, h: None)

    out.mkdir(parents=True, exist_ok=True)
    A.save(out / 'sheet.png')
    (out / 'sheet.json').write_text((src / 'sheet.json').read_text())
    (out / 'anims.json').write_text((src / 'anims.json').read_text())
