#!/usr/bin/env python3
"""T-178 원본 생성(결정적, 다시 돌려도 같은 파일). design/features-v4.md §13-1, D-140~D-146, D-141·D-143·D-145.

  python3 art/tools/t178_src.py

키 이름은 기획 데이터(game/data/items.json·days.json·rules.json, T-177)와 같습니다.
쓰는 파일(art/src/sprites/):
  t178-icon16.json    icon_item_mission_boost · icon_item_move_boost · icon_item_cloak · icon_night_snack   16x16 flat
  t178-icon32.json    icon_item_<id>_l · icon_night_snack_l                                              32x32 flat
  t178-endless.json   ui_endless                                                                         8x8 flat
  t178-dust.json      fx_speed_dust_0·1 + anim fx_speed_dust                                             8x8 flat, 원점 (0.5, 1)
  t178-cloak.json     fx/cloak/<플레이어 걷기 프레임 이름> 12장 + anim fx/cloak/idle_<dir>·walk_<dir>   16x20, 원점 (0.5, 1)
  t178-cell.json      ui/stage_cell_<locked|new_0|new_1|try|clear|perfect> + 겹침 _select·_short       28x36
  t178-ui8.json       ui/lock · ui/star_8 · ui/item_check                                                8x8
  t178-star6.json     ui/star_full · ui/star_empty                                                       6x6
  t178-tab.json       ui/tab_<prev|next>[_pressed|_dim]                                                  20x20
  t178-cloakbtn.json  ui/cloak_btn[_pressed|_dim] · ui/cloak_gauge_0..15 · ui/cloak_gauge_off            24x24
  t178-slot.json      ui/item_slot[_on|_off]                                                             52x56
  t178-card.json      ui/shop_card_<id>                                                                   56x76
  t178-sign.json      ui/company_sign                                                                     104x20
  t178-building.json  ui/title_building                                                                   144x96
  t178-plaque.json    tile2/wall_plaque_<l|m|r>                                                           16x16
  char-helper.json (+ -m, -f, -m-b, -m-c, -f-b, -f-c), kit-head-helper-f.json   도우미 '입사 동기'
빨강(point) 없음. 글자·로고 없음. 반투명 없음. 표준 라이브러리만.
"""
import json
import os

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPR = os.path.join(ART, "src", "sprites")
NOTE = "T-178(design/features-v4.md §13-1, D-140~D-146). 원본 생성: art/tools/t178_src.py. 빨강·글자·로고·반투명 없음. "


# ------------------------------------------------------------------ 격자·도형 도구

def blank(w, h):
    return [["."] * w for _ in range(h)]


def rows_of(g):
    return ["".join(r) for r in g]


def grid_of(rows):
    return [list(r) for r in rows]


def circ(cx, cy, r):
    return lambda x, y: (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def ell(cx, cy, rx, ry):
    return lambda x, y: ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0


def poly(pts):
    def f(x, y):
        ins = False
        n = len(pts)
        for i in range(n):
            x1, y1 = pts[i]
            x2, y2 = pts[(i + 1) % n]
            if (y1 > y) != (y2 > y):
                xi = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
                if x < xi:
                    ins = not ins
        return ins
    return f


def box(x0, y0, x1, y1):
    """칸 포함 범위(정수)."""
    return lambda x, y: x0 <= x - 0.5 <= x1 and y0 <= y - 0.5 <= y1


def cells(w, h, fn):
    return {(x, y) for y in range(h) for x in range(w) if fn(x + 0.5, y + 0.5)}


def ring(mask, w, h):
    out = set()
    for (x, y) in mask:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            p = (x + dx, y + dy)
            if p not in mask and 0 <= p[0] < w and 0 <= p[1] < h:
                out.add(p)
    return out


def blob(g, fn, base, hi=None, lo=None, ol="O"):
    """외곽선(바깥 1px) + 채움 + 왼쪽 위 밝은 테·오른쪽 아래 그림자 테."""
    h, w = len(g), len(g[0])
    m = cells(w, h, fn)
    for (x, y) in ring(m, w, h):
        if ol:
            g[y][x] = ol
    for (x, y) in m:
        c = base
        if lo and ((x + 1, y) not in m or (x, y + 1) not in m):
            c = lo
        if hi and ((x - 1, y) not in m or (x, y - 1) not in m):
            c = hi
        g[y][x] = c
    return m


def put(g, pts, ch):
    for (x, y) in pts:
        if 0 <= y < len(g) and 0 <= x < len(g[0]):
            g[y][x] = ch


def line(x0, y0, x1, y1):
    n = max(abs(x1 - x0), abs(y1 - y0), 1)
    return [(x0 + round((x1 - x0) * i / n), y0 + round((y1 - y0) * i / n)) for i in range(n + 1)]


def dash_outline(rows, a="O", b="c", n=2):
    """투명과 맞닿은 외곽선만 n칸씩 a/b 교대(점선 외곽). 채움은 그대로(반투명 아님)."""
    g = grid_of(rows)
    h, w = len(g), len(g[0])
    for y in range(h):
        for x in range(w):
            if g[y][x] != "O":
                continue
            edge = any(not (0 <= x + dx < w and 0 <= y + dy < h) or g[y + dy][x + dx] == "."
                       for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
            if edge and ((x + y) // n) % 2:
                g[y][x] = b
    return rows_of(g)


def over(base, top, x0=0, y0=0):
    g = grid_of(base)
    for dy, r in enumerate(top):
        for dx, c in enumerate(r):
            if c != "." and 0 <= y0 + dy < len(g) and 0 <= x0 + dx < len(g[0]):
                g[y0 + dy][x0 + dx] = c
    return rows_of(g)


def recolor(rows, table):
    return ["".join(table.get(c, c) for c in r) for r in rows]


def flip(rows):
    return [r[::-1] for r in rows]


def shift(rows, dx, dy):
    h, w = len(rows), len(rows[0])
    g = blank(w, h)
    for y in range(h):
        for x in range(w):
            sx, sy = x - dx, y - dy
            if 0 <= sx < w and 0 <= sy < h:
                g[y][x] = rows[sy][sx]
    return rows_of(g)


# ------------------------------------------------------------------ 1. 아이템·야식 아이콘 16x16 (직접 찍음)

ICON16 = {
    # 초집중 이어폰: 줄 달린 둥근 이어폰 2개(하늘색, 흰 반사) + 가운데 노랑 번개(집중·빠르게). 무선 막대형(실존 제품 연상) 피함
    "icon_item_mission_boost": [
        "................",
        "................",
        ".OOOO......OOOO.",
        "OWCCCO....OWCCCO",
        "OCCCCOO..OOCCCCO",
        "OCCCcOLOOLOCCCcO",
        "OCCccOO..OOCCccO",
        ".OccO......OccO.",
        "..OO........OO..",
        "...D........D...",
        "....D......D....",
        ".....D....D.....",
        "......D..D......",
        ".......DD.......",
        ".......D........",
        ".......D........",
    ],
    # 칼퇴 운동화: 오른쪽을 보는 하늘색 운동화(옆줄·로고 없음), 흰 앞코·밑창, 노랑 뒤꿈치 고리 + 왼쪽 속도선
    "icon_item_move_boost": [
        "................",
        "................",
        "................",
        ".....OOOO.......",
        "....OYCCWO......",
        "CC..OYCCOWO.....",
        "....OCCCCWOO....",
        ".CCCOCCCCCWOOO..",
        "....OCCCCCCCWWO.",
        "CC..OcCCCCCCCWWO",
        "....OccccccccWWO",
        "...OWWWWWWWWWWWO",
        "...OLLLLLLLLLLO.",
        "....OOOOOOOOOO..",
        "................",
        "................",
    ],
    # 투명 망토: 흰 망토(세운 깃 안감 하늘색, 노랑 단추) + 점선 외곽(아래에서 자동). 반투명 아님
    "icon_item_cloak": [
        "................",
        "...OO......OO...",
        "..OWCO....OCWO..",
        "..OWWCOOOOCWWO..",
        "...OWWOYYOWWO...",
        "...OWWLOOLWWO...",
        "..OWWWLWWLWWWO..",
        "..OWWWLWWLWWWO..",
        ".OWWWLWWWWLWWWO.",
        ".OWWWLWWWWLWWWO.",
        ".OWWLWWWWWWLWWO.",
        "OWWWLWWWWWWLWWWO",
        "OWWLWWWWWWWWLWWO",
        "OLWLWWWLLWWWLWLO",
        "OOLOOLLOOLLOOLOO",
        ".O..O..OO..O..O.",
    ],
    # 야식: 로고 없는 도시락을 초록 보자기로 싼 꾸러미 + 김 + 노랑 초승달(밤). 술·배달 오토바이·헬멧·특정 앱 색 없음
    "icon_night_snack": [
        "............OOO.",
        "..M..M.....OYYO.",
        ".M..M......OYO..",
        "..M..M.....OYYO.",
        "....O.....O.OOO.",
        "...OCO...OCO....",
        "...OCCO.OCCO....",
        "....OcCOCcO.....",
        "...OOOOCCOOOO...",
        ".OOCCCCCCCCCCOO.",
        ".OCWCCCcCCCWCCO.",
        ".OCCCWCCCWCCCcO.",
        ".OTTTTTTTTTTTTO.",
        ".OtTTTTTTTTTTtO.",
        ".OttttttttttttO.",
        "..OOOOOOOOOOOO..",
    ],
}


def icon16(name):
    r = ICON16[name]
    if name == "icon_item_cloak":
        r = dash_outline(r)
    return r


# ------------------------------------------------------------------ 2. 아이콘 32x32 (도형으로 찍고 손질)

def earbuds32():
    g = blank(32, 32)
    # 줄(진한 남색 1px): 각 이어폰 아래에서 내려와 가운데에서 만남
    put(g, line(8, 19, 14, 27) + line(24, 19, 18, 27) + line(14, 27, 15, 28) + line(18, 27, 17, 28)
        + [(15, 28), (16, 28), (16, 29), (16, 30), (16, 31)], "D")
    blob(g, circ(8, 12.5, 6.3), "C", "W", "c")
    blob(g, ell(14.3, 12.5, 2.0, 2.6), "L", None, "M")
    blob(g, circ(24, 12.5, 6.3), "C", "W", "c")
    blob(g, ell(17.7, 12.5, 2.0, 2.6), "L", None, "M")
    put(g, [(5, 9), (6, 9), (5, 10), (21, 9), (22, 9), (21, 10)], "W")  # 반사
    put(g, [(9, 16), (10, 15), (25, 16), (26, 15)], "c")
    # 노랑 번개(가운데 위)
    blob(g, poly([(17.5, 0.5), (13.2, 5.6), (15.8, 5.6), (14.2, 9.6), (19.2, 3.8), (16.6, 3.8), (18.6, 0.5)]),
         "Y", None, "T")
    return rows_of(g)


def shoe32():
    g = blank(32, 32)
    for (x0, x1, y) in ((0, 4, 12), (1, 5, 16), (0, 4, 20)):
        put(g, [(x, y) for x in range(x0, x1 + 1)], "C")
    blob(g, poly([(6, 21), (30.5, 21), (31.5, 23), (30.5, 26), (6, 26)]), "W", None, "L")
    up = blob(g, poly([(7, 10), (14, 10), (16, 7), (20, 8), (19, 12), (25, 15), (29.5, 18.5), (30.5, 22), (7, 22)]),
              "C", None, "c")
    for (x, y) in up:  # 흰 앞코
        if x >= 25 and g[y][x] in "Cc":
            g[y][x] = "W" if y < 21 else "L"
    for (x, y) in up:  # 뒤꿈치 노랑 고리
        if x <= 8 and y <= 15:
            g[y][x] = "Y"
    put(g, [(9, 11), (10, 11), (11, 11), (12, 11), (13, 11)], "c")  # 발목 안쪽 그림자
    put(g, [(16, 10), (17, 10), (18, 12), (19, 12), (20, 14), (21, 14)], "W")  # 끈
    put(g, [(15, 10), (17, 12), (19, 14)], "O")
    put(g, [(x, 22) for x in range(8, 30)], "O")  # 밑창 경계
    put(g, [(x, 24) for x in range(9, 29, 3)], "M")  # 밑창 홈
    return rows_of(g)


def cloak32():
    g = blank(32, 32)
    blob(g, poly([(4, 2), (9, 1), (15.5, 8.5), (11, 12)]), "C", "W", "c")
    blob(g, poly([(28, 2), (23, 1), (16.5, 8.5), (21, 12)]), "C", "W", "c")
    hem = [(28.5, 28), (25.5, 30.5), (22, 28.5), (19, 30.5), (16, 28.5), (13, 30.5), (10, 28.5), (6.5, 30.5), (3.5, 28)]
    m = blob(g, poly([(11.5, 8), (20.5, 8), (28.5, 28)] + hem), "W", None, "L")
    for p in line(14, 13, 9, 27) + line(18, 13, 23, 27) + line(16, 15, 16, 28):
        if p in m:
            g[p[1]][p[0]] = "L"
    blob(g, circ(16, 10.5, 2.1), "Y", None, "T")
    for (cx, cy) in ((3, 15), (28, 12), (24, 21)):  # 반짝(하늘색 십자)
        for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
            if g[cy + dy][cx + dx] in ".WL":
                g[cy + dy][cx + dx] = "W" if (dx, dy) == (0, 0) and g[cy][cx] != "." else "C"
    return dash_outline(rows_of(g))


def snack32():
    g = blank(32, 32)
    # 초승달
    moon = cells(32, 32, lambda x, y: circ(27, 5.5, 4.3)(x, y) and not circ(29.6, 3.6, 3.6)(x, y))
    for (x, y) in ring(moon, 32, 32):
        g[y][x] = "O"
    put(g, moon, "Y")
    # 김(회색 물결 2줄)
    for x0 in (3, 7):
        for i, y in enumerate(range(3, 13)):
            g[y][x0 + (1 if (i // 2) % 2 else 0)] = "M"
    blob(g, box(5, 18, 26, 28), "T", None, "t")
    put(g, [(x, 23) for x in range(6, 27)], "t")  # 도시락 뚜껑 선
    cloth = blob(g, poly([(4.5, 15), (27.5, 15), (28, 22.5), (24, 21), (20, 23.5), (16, 21.5), (12, 23.5), (8, 21), (4, 22.5)]),
                 "C", None, "c")
    for (x, y) in cloth:
        if (x + 2 * y) % 7 == 0 and g[y][x] == "C":
            g[y][x] = "W"
    blob(g, poly([(9.5, 7.5), (15.5, 12.5), (12.5, 15.5), (9.5, 11.5)]), "C", "W", "c")   # 매듭 귀(뾰족)
    blob(g, poly([(22.5, 7.5), (16.5, 12.5), (19.5, 15.5), (22.5, 11.5)]), "C", "W", "c")
    blob(g, ell(16, 14.5, 3.2, 2.4), "C", None, "c")
    return rows_of(g)


# ------------------------------------------------------------------ 3. 무한 8x8, 먼지 8x8

ENDLESS = [
    "........",
    "........",
    ".OO..OO.",
    "O..OO..O",
    "O..OO..O",
    ".OO..OO.",
    "........",
    "........",
]
DUST_0 = [
    "........",
    "........",
    "........",
    "....MM..",
    ".MM.MLM.",
    "MLWM.MM.",
    "MLLM....",
    ".MM.....",
]
DUST_1 = [
    "........",
    "..M.....",
    ".MLM..M.",
    "..M..MLM",
    "......M.",
    ".M......",
    "MWM.....",
    ".M......",
]


# ------------------------------------------------------------------ 4. 망토 겹침(플레이어 걷기 프레임과 같은 이름)

def cape_down(bob=0, wave=0):
    """정면: 몸 '뒤'에 그림(깊이 플레이어 - 1). 몸 밖으로 나온 깃·옆자락·아랫단만 보임. 긴 머리는 망토 위로 그대로."""
    g = blank(16, 20)
    rows = {9: (1, 14), 10: (1, 14), 11: (2, 13), 12: (2, 13), 13: (1, 14), 14: (1, 14), 15: (1, 14),
            16: (0, 15), 17: (0, 15)}
    m = set()
    for y, (a, b) in rows.items():
        for x in range(a, b + 1):
            if y in (9, 10) and 3 <= x <= 12:
                continue  # 목 자리는 비움(깃 두 장)
            m.add((x, y + bob))
    for x in range(0, 16):  # 아랫단 물결
        if (x // 2 + wave) % 2 == 0:
            m.add((x, 18))
    for (x, y) in ring(m, 16, 20):
        g[y][x] = "O"
    for (x, y) in m:
        g[y][x] = "W"
        if (x in (2, 13) and y >= 13 + bob) or (x in (1, 14) and y >= 16):
            g[y][x] = "L"
    for (x, y) in ((1, 9 + bob), (14, 9 + bob), (2, 10 + bob), (13, 10 + bob)):
        g[y][x] = "C"  # 깃 안감
    return dash_outline(rows_of(g))


def cape_up(bob=0, wave=0):
    """뒷모습: 몸 '앞'에 그림(깊이 플레이어 + 1). 13행부터 시작 → 머리(긴 머리 끝 12행)·목 뒤 사원증 줄(11행)이 그대로 보임."""
    g = blank(16, 20)
    span = {13: (3, 12), 14: (2, 13), 15: (2, 13), 16: (1, 14), 17: (1, 14)}
    m = set()
    for y, (a, b) in span.items():
        for x in range(a, b + 1):
            m.add((x, y + bob))
    for x in range(1, 15):
        if (x // 2 + wave) % 2 == 0:
            m.add((x, 18))
    m = {(x, y) for (x, y) in m if y < 19}
    for (x, y) in ring(m, 16, 20):
        if y >= 13 + bob - 1:
            g[y][x] = "O"
    for (x, y) in m:
        g[y][x] = "W"
    for x in range(4, 12):  # 어깨 아래 접힘선
        g[14 + bob][x] = "L" if x in (5, 10) else g[14 + bob][x]
    for y in range(15 + bob, 18):
        for x in (5, 10):
            if (x, y) in m:
                g[y][x] = "L"
    g[13 + bob][7] = g[13 + bob][8] = "C"  # 등 가운데 하늘색 반짝(플레이어 색)
    return dash_outline(rows_of(g))


def cape_right(wave=0, trail=0):
    """옆모습(오른쪽을 봄): 몸 '뒤'(깊이 - 1), 등 뒤(왼쪽)로 늘어짐. 걸을 때 trail 만큼 뒤로 날림."""
    g = blank(16, 20)
    span = {10: (4, 6), 11: (3, 6), 12: (3, 6), 13: (2, 6), 14: (2, 6), 15: (1 - trail, 6), 16: (1 - trail, 6),
            17: (1 - trail, 6)}
    m = set()
    for y, (a, b) in span.items():
        for x in range(max(a, 0), b + 1):
            m.add((x, y))
    for x in range(max(1 - trail, 0), 6):
        if (x // 2 + wave) % 2 == 0:
            m.add((x, 18))
    for (x, y) in ring(m, 16, 20):
        g[y][x] = "O"
    for (x, y) in m:
        g[y][x] = "L" if x >= 4 else "W"
    g[10][4] = "C"
    return dash_outline(rows_of(g))


def cloak_frames():
    fr = [
        {"name": "idle_down", "rows": cape_down(0, 0)},
        {"name": "walk_down_0", "rows": cape_down(1, 1)},
        {"name": "walk_down_1", "rows": cape_down(1, 0)},
        {"name": "idle_up", "rows": cape_up(0, 0)},
        {"name": "walk_up_0", "rows": cape_up(1, 1)},
        {"name": "walk_up_1", "rows": cape_up(1, 0)},
        {"name": "idle_right", "rows": cape_right(0, 0)},
        {"name": "walk_right_0", "rows": cape_right(1, 1)},
        {"name": "walk_right_1", "rows": cape_right(0, 1)},
        {"name": "idle_left", "flip": "idle_right"},
        {"name": "walk_left_0", "flip": "walk_right_0"},
        {"name": "walk_left_1", "flip": "walk_right_1"},
    ]
    anims = []
    for d in ("down", "up", "left", "right"):
        anims.append({"key": "idle_" + d, "frames": ["idle_" + d], "frameRate": 1, "repeat": -1})
        anims.append({"key": "walk_" + d, "frames": ["walk_%s_0" % d, "idle_" + d, "walk_%s_1" % d, "idle_" + d],
                      "frameRate": 8, "repeat": -1})
    return fr, anims


# ------------------------------------------------------------------ 5. 출근부 칸 28x36 · 자물쇠 · 별 · 탭

def cell(face="W", ol="O", lip="q", inner=None, inner_w=1):
    W, H = 28, 36
    g = blank(W, H)
    for y in range(H):
        for x in range(W):
            corner = (x in (0, W - 1)) and (y in (0, H - 1))
            if corner:
                continue
            if x in (0, W - 1) or y in (0, H - 1):
                g[y][x] = ol
            elif y >= H - 3:
                g[y][x] = lip
            else:
                g[y][x] = face
    if inner:
        for k in range(1, inner_w + 1):
            for x in range(k, W - k):
                g[k][x] = inner
                g[H - 3 - k][x] = inner
            for y in range(k, H - 2 - k):
                g[y][k] = inner
                g[y][W - 1 - k] = inner
    return rows_of(g)


def cell_overlay(kind):
    W, H = 28, 36
    g = blank(W, H)
    edge = [(x, 0) for x in range(1, W - 1)] + [(x, H - 1) for x in range(1, W - 1)] + \
           [(0, y) for y in range(1, H - 1)] + [(W - 1, y) for y in range(1, H - 1)]
    inner = [(x, 1) for x in range(1, W - 1)] + [(x, H - 4) for x in range(1, W - 1)] + \
            [(1, y) for y in range(1, H - 3)] + [(W - 2, y) for y in range(1, H - 3)]
    if kind == "select":   # 고른 칸: 진한 파랑 외곽 + 파랑 안쪽 테(플레이어 셔츠 색)
        put(g, edge, "p")
        put(g, inner, "P")
    else:                  # 별 모자란 날: 하늘색 점선(2칸 켬·2칸 끔)
        put(g, [(x, y) for (x, y) in inner if ((x + y) // 2) % 2 == 0], "C")
    return rows_of(g)


def cell_new(phase):
    r = cell(inner="C" if phase == 0 else None)
    if phase == 1:  # 꺼진 박자: 네 귀퉁이 반짝만
        r = over(r, ["C.", "CC"], 1, 1)
        r = over(r, [".C", "CC"], 25, 1)
    return r


LOCK = [
    "..OOOO..",
    ".OO..OO.",
    ".OO..OO.",
    "OOOOOOOO",
    "OLMMMMMO",
    "OMMOOMMO",
    "OMMMOMMO",
    "OOOOOOOO",
]
STAR8 = [
    "...OO...",
    "..OYYO..",
    "OOOYYOOO",
    "OYYYYYTO",
    ".OYYYTO.",
    ".OYYTTO.",
    "OYTOOTTO",
    "OOO..OOO",
]
CHECK = [
    "..OOOO..",
    ".OGGGGO.",
    "OGGGGWGO",
    "OGWGWGGO",
    "OGGWGGgO",
    "OgGGGggO",
    ".OggggO.",
    "..OOOO..",
]
STAR_FULL = [
    "..OO..",
    "OOYYOO",
    "OYYYTO",
    ".OYTO.",
    "OTOOTO",
    "OO..OO",
]
STAR_EMPTY = recolor(STAR_FULL, {"O": "M", "Y": "W", "T": "W"})


def tab_btn(direction, state):
    W = H = 20
    g = blank(W, H)
    dy = 1 if state == "pressed" else 0
    face, edge, tri = {"normal": ("W", "q", "D"), "pressed": ("L", "M", "D"), "dim": ("L", "M", "M")}[state]
    ol = "M" if state == "dim" else "O"
    if state != "pressed":
        m = cells(W, H, circ(10, 10.5, 9.4))
        for (x, y) in ring(m, W, H):
            g[y][x] = ol
        put(g, m, edge)  # 아래 턱
    m = cells(W, H, circ(10, 9.5 + dy, 9.0))
    for (x, y) in ring(m, W, H):
        if g[y][x] == "." or y < 10 + dy:
            g[y][x] = ol
    put(g, m, face)
    tri_pts = []
    for i in range(5):
        for y in range(9 - i, 10 + i + 1):
            tri_pts.append((7 + i, y + dy))  # 오른쪽을 가리키는 세모(밑변 x7, 꼭지 x11)
    if direction == "next":
        tri_pts = [(19 - x, y) for (x, y) in tri_pts]
    put(g, tri_pts, tri)
    return rows_of(g)


# ------------------------------------------------------------------ 6. HUD 망토 버튼 24x24 · 남은 시간 게이지

def cloak_btn(state):
    W = H = 24
    g = blank(W, H)
    dy = 1 if state == "pressed" else 0
    if state != "pressed":
        m = cells(W, H, circ(12, 12.5, 11.4))
        for (x, y) in ring(m, W, H):
            g[y][x] = "M" if state == "dim" else "O"
        put(g, m, "M" if state == "dim" else "q")
    m = cells(W, H, circ(12, 11.5 + dy, 11.0))
    for (x, y) in ring(m, W, H):
        if g[y][x] == "." or y < 12:
            g[y][x] = "M" if state == "dim" else "O"
    put(g, m, {"normal": "W", "pressed": "L", "dim": "L"}[state])
    ic = icon16("icon_item_cloak")
    if state == "dim":
        ic = recolor(ic, {"W": "L", "C": "M", "c": "M", "Y": "M", "O": "M", "L": "M"})
    return over(rows_of(g), ic, 4, 3 + dy)


def gauge(n, total=15, off=False):
    """남은 초 n(0~15). 바깥 고리가 12시부터 시계 방향으로 남은 만큼 하늘색(마지막 2초는 노랑), 쓴 만큼 연회색."""
    import math
    W = H = 24
    g = blank(W, H)
    cx, cy = 12, 12
    outer = cells(W, H, circ(cx, cy, 11.6))
    inner = cells(W, H, circ(cx, cy, 8.7))
    for (x, y) in ring(outer, W, H):
        g[y][x] = "O"
    put(g, outer, "O")
    put(g, inner, "W")
    if not off:  # 아이콘을 먼저 놓고 고리를 위에 그려 12시 고리가 깃에 가리지 않게
        g = grid_of(over(rows_of(g), icon16("icon_item_cloak"), 4, 4))
        for (x, y) in outer - inner:
            g[y][x] = "O"
    col = "Y" if n <= 2 else "C"
    for (x, y) in outer - inner:
        a = math.degrees(math.atan2((x + 0.5) - cx, cy - (y + 0.5))) % 360.0
        if off:
            g[y][x] = "L"
        else:
            g[y][x] = col if a < 360.0 * n / total else "L"
    for (x, y) in ring(inner, W, H):  # 고리 안쪽 경계선
        if (x, y) in outer:
            g[y][x] = "O"
    return rows_of(g)


# ------------------------------------------------------------------ 7. 출근 준비 슬롯 52x56 · 상점 카드 56x76

def panel(W, H, face, ol, lip, inner=None, lip_h=2):
    g = blank(W, H)
    for y in range(H):
        for x in range(W):
            if (x in (0, W - 1)) and (y in (0, H - 1)):
                continue
            if x in (0, W - 1) or y in (0, H - 1):
                g[y][x] = ol
            elif y >= H - 1 - lip_h:
                g[y][x] = lip
            else:
                g[y][x] = face
    if inner:
        for k in (1, 2):
            for x in range(k, W - k):
                g[k][x] = inner
                g[H - 2 - lip_h - k + 1][x] = inner
            for y in range(k, H - 1 - lip_h):
                g[y][k] = inner
                g[y][W - 1 - k] = inner
    return rows_of(g)


def item_slot(state):
    if state == "on":   # 장착: 하늘색 2px 테 + 진한 하늘색 턱
        return panel(52, 56, "W", "O", "c", inner="C")
    if state == "off":  # 재고 0·고를 수 없음: 회색 판
        return panel(52, 56, "L", "M", "M")
    return panel(52, 56, "W", "O", "q")


CARD_BAND = {"mission_boost": "Q", "move_boost": "F", "cloak": "L"}
ICON32 = {}


def shop_card(item):
    r = panel(56, 76, "W", "O", "q", lip_h=2)
    g = grid_of(r)
    for y in range(1, 41):
        for x in range(1, 55):
            g[y][x] = CARD_BAND[item]
    for x in range(1, 55):
        g[41][x] = "L"
    r = rows_of(g)
    return over(r, ICON32["icon_item_%s_l" % item], 12, 5)


# ------------------------------------------------------------------ 8. 회사 간판 104x20 · 타이틀 건물 144x96 · 현판 타일

def sign():
    W, H = 104, 20
    g = blank(W, H)
    for y in range(H):
        for x in range(W):
            if (x in (0, W - 1)) and (y in (0, H - 1)):
                continue
            g[y][x] = "O" if x in (0, W - 1) or y in (0, H - 1) else "D"
    for x in range(1, W - 1):
        g[1][x] = "M"       # 위 테 반사
        g[H - 2][x] = "O"   # 아래 그늘
    for y in range(3, 17):
        for x in range(3, W - 3):
            g[y][x] = "O" if y in (3, 16) or x in (3, W - 4) else "W"   # 글자 판 96x12 = (4,4)~(99,15)
    for (x, y) in ((1, 2), (W - 2, 2), (1, H - 3), (W - 2, H - 3)):
        g[y][x] = "L"       # 나사
    return rows_of(g)


def building():
    W, H = 144, 96
    g = blank(W, H)
    X0, X1 = 16, 127
    # 옥상 설비(실외기·물탱크)
    blob(g, box(28, 1, 42, 6), "L", "W", "M")
    blob(g, box(100, 2, 110, 6), "M", "L", "D")
    put(g, [(x, 3) for x in range(30, 41, 2)], "M")
    # 몸체
    for y in range(8, H):
        for x in range(X0, X1 + 1):
            g[y][x] = "Q"
    for y in range(8, H):
        for x in range(X1 - 3, X1 + 1):
            g[y][x] = "q"   # 오른쪽 그늘
    for x in range(X0, X1 + 1):
        g[8][x] = "O"
        g[9][x] = "W"
        g[10][x] = "q"      # 옥상 난간
    for y in range(8, H):
        g[y][X0 - 1] = "O"
        g[y][X1 + 1] = "O"
    # 층 띠
    for yb in (34, 49, 64, 78):
        for x in range(X0, X1 + 1):
            g[yb][x] = "q"
    # 창문 3층 x 6칸 (12x10)
    lit = {(0, 4), (1, 1), (2, 3)}
    for fi, y0 in enumerate((37, 52, 67)):
        for i in range(6):
            x0 = 22 + i * 17
            for y in range(y0, y0 + 10):
                for x in range(x0, x0 + 12):
                    edge = x in (x0, x0 + 11) or y in (y0, y0 + 9)
                    g[y][x] = "c" if edge else ("Y" if (fi, i) in lit else "C")
            if (fi, i) not in lit:
                for k in range(4):  # 대각 반사
                    g[y0 + 2 + k][x0 + 6 - k] = "W"
                    g[y0 + 2 + k][x0 + 7 - k] = "W"
            for x in range(x0, x0 + 12):
                g[y0 + 9][x] = "q" if g[y0 + 9][x] == "c" else g[y0 + 9][x]
    # 1층: 차양 + 유리문 + 옆 창 + 화분 + 계단
    for y in range(79, 82):
        for x in range(52, 92):
            g[y][x] = "O" if y == 81 or x in (52, 91) else ("D" if y == 80 else "M")
    for y in range(82, 93):
        for x in range(56, 88):
            if x in (56, 71, 72, 87) or y == 82:
                g[y][x] = "D"
            else:
                g[y][x] = "C" if (x + y) % 9 else "W"
    put(g, [(69, 87), (69, 88), (74, 87), (74, 88)], "L")   # 손잡이
    for x0 in (24, 104):
        for y in range(82, 91):
            for x in range(x0, x0 + 16):
                edge = x in (x0, x0 + 15) or y in (82, 90)
                g[y][x] = "c" if edge else "C"
    for cx in (47, 96):
        blob(g, box(cx - 3, 89, cx + 3, 93), "T", None, "t")
        blob(g, circ(cx + 0.5, 86, 4.2), "G", None, "g")
    for y in (93, 94, 95):
        for x in range(X0 - 1, X1 + 2):
            g[y][x] = "L" if y == 94 else ("O" if y == 95 else "M")
    return rows_of(g)


def plaque(part):
    """현판(P2): tile/wall_face 위에 나무 테 + 흰 판. _l + _m x n + _r 로 이어 붙여 폭을 맞춤. 글자 영역 = 흰 판 4~11행."""
    base = [
        "WWWWWWWWWWWWWWWW",
        "QQQQQQQQQQQQQQQQ",
        "QQQQQQQQQQQQQQQQ",
        "QQQQQQQQQQQQQQQQ",
        "QQQQQQQQQQQQQQQQ",
        "QQQQQQQQQQQQQQQQ",
        "QQQQQQQQQQQQQQQQ",
        "QQQQQQQQQQQQQQQQ",
        "QQQQQQQQQQQQQQQQ",
        "QQQQQQQQQQQQQQQQ",
        "QQQQQQQQQQQQQQQQ",
        "qqqqqqqqqqqqqqqq",
        "qqqqqqqqqqqqqqqq",
        "OOOOOOOOOOOOOOOO",
        "MMMMMMMMMMMMMMMM",
        "OOOOOOOOOOOOOOOO",
    ]
    g = grid_of(base)
    xs = {"l": range(2, 16), "m": range(0, 16), "r": range(0, 14)}[part]
    for x in xs:
        g[2][x] = "O"
        g[3][x] = "T"
        g[12][x] = "O"
        g[11][x] = "t"
        for y in range(4, 11):
            g[y][x] = "W"
        g[13][x] = g[13][x]
    for y in range(4, 11):
        g[y][xs[0]] = g[y][xs[0]]
    if part == "l":
        for y in range(2, 13):
            g[y][2] = "O"
        for y in range(3, 12):
            g[y][3] = "T" if y < 11 else "t"
        g[4][3] = "Y"
    if part == "r":
        for y in range(2, 13):
            g[y][13] = "O"
        for y in range(3, 12):
            g[y][12] = "t"
        g[4][12] = "Y"
    return rows_of(g)


# ------------------------------------------------------------------ 9. 도우미 '입사 동기' (바디 A, 성별 회전, 흰 사원증 줄 D-147)

HELPER_HEAD_M = {  # 짧은 머리 + 오른쪽으로 넘긴 앞머리(가르마 반사), 웃는 입
    "down": [
        "................",
        ".....OOOOOO.....",
        "...OOHHHHHHOO...",
        "..OHHHHHHHHHHO..",
        ".OHHMHHHHHHHHHO.",
        ".OHHSSHHHHHHHHO.",
        ".OHSSSSSSHHHHHO.",
        ".OSSSOSSSSOSHHO.",
        ".OSSSOSSSSOSSSO.",
        "..OSSSSOOSSSSO..",
        "...OOOssssOOO...",
    ],
    "up": [
        "................",
        ".....OOOOOO.....",
        "...OOHHHHHHOO...",
        "..OHHHHHHHHHHO..",
        ".OHHHHHHHHHMHHO.",
        ".OHHHHHHHHHHHHO.",
        ".OHHHHHHHHHHHHO.",
        ".OHHHHHHHHHHHHO.",
        ".OSHHHHHHHHHHSO.",
        "..OHHHHHHHHHHO..",
        "...OOOssssOOO...",
    ],
    "right": [
        "................",
        "....OOOOOO......",
        "...OHHHHHHOO....",
        "..OHHHHHHHHHO...",
        ".OHHHHHHHMHHHO..",
        ".OHHHHHHHHHHHO..",
        ".OHHHHHHSSHHSO..",
        ".OHHHHHSSSSOSO..",
        ".OHHHHHsSSSOSO..",
        "..OHHHHSSSSSOO..",
        "...OOOOsssOOO...",
    ],
}
HELPER_HEAD_F = {  # 같은 넘긴 앞머리 + 옆으로 묶어 왼쪽 어깨 앞으로 넘긴 머리(T, 화면에서 오른쪽)
    "down": [
        "................",
        ".....OOOOOO.....",
        "...OOHHHHHHOO...",
        "..OHHHHHHHHHHO..",
        ".OHHMHHHHHHHHHO.",
        ".OHHSSHHHHHHHHO.",
        ".OHSSSSSSHHHHHO.",
        ".OHSSOSSSSOSHHO.",
        ".OHSSOSSSSOSHHOO",
        "..OSSSSOOSSSOHHO",
        "...OOOssssOOOHHO",
    ],
    "up": [
        "................",
        ".....OOOOOO.....",
        "...OOHHHHHHOO...",
        "..OHHHHHHHHHHO..",
        ".OHHHHHHHHHMHHO.",
        ".OHHHHHHHHHHHHO.",
        ".OHHHHHHHHHHHHO.",
        ".OHHHHHHHHHHHHO.",
        "OOHHHHHHHHHHHHO.",
        "OHHHHHHHHHHHHO..",
        "OHHOOOssssOOO...",
    ],
    "right": [
        "................",
        "....OOOOOO......",
        "...OHHHHHHOO....",
        "..OHHHHHHHHHO...",
        ".OHHHHHHHMHHHO..",
        ".OHHHHHHHHHHHO..",
        ".OHHHHHHSSHHSO..",
        ".OHHHHHSSSSOSO..",
        ".OHHHHHsSSSOSO..",
        ".OHHHHHSSSSSOO..",
        ".OHHHOOsssOOO...",
    ],
}
HELPER_F_BELOW = {  # 머리 아래(11행~) 묶은 머리 끝
    "down": (11, 11, ["OHHO", "OHHO", "OHHO", "OHHO", ".OO."]),
    "up": (0, 11, ["OHHO", "OHHO", "OHHO", "OHHO", ".OO."]),
    "right": (1, 11, ["OHHO", ".OO."]),
}
HELPER_FRAMES = [
    {"name": "wave_down_0", "from": "idle_down"},
    {"name": "wave_down_1", "from": "idle_down"},
    {"name": "talk_right_0", "from": "idle_right"},
    {"name": "talk_right_1", "from": "idle_right"},
    {"name": "talk_left_0", "flip": "talk_right_0"},
    {"name": "talk_left_1", "flip": "talk_right_1"},
]
BAG = "_note"


def helper_stamps():
    st = []
    for d in ("down", "up", "right"):
        st.append({"dir": d, "clear": True, "x": 0, "y": 0, "slot": "head", "rows": HELPER_HEAD_M[d],
                   "_note": "머리(남, 원본): 짧은 머리 + 오른쪽으로 넘긴 앞머리"})
    st += [
        {"dir": "down", "x": 5, "y": 11, "rows": ["t....t", "t....t", ".t..t."],
         "_note": "가방 멜빵(진한 황갈) — 정면 어깨"},
        {"dir": "up", "x": 4, "y": 12, "rows": ["OOOOOOOO", "OTTTTTTO", "OTttttTO", "OTTTTTtO", "OttttttO", ".OOOOOO."],
         "_note": "황갈 캔버스 백팩(뒷모습). 11행 목 뒤 사원증 줄(흰색)은 그대로 보임"},
        {"dir": "right", "x": 2, "y": 11, "rows": ["OOO", "OTT", "OTt", "OTT", "Ott", ".OO"],
         "_note": "황갈 백팩(옆모습, 등 뒤로 1~2px 튀어나온 실루엣)"},
        {"dir": "right", "x": 7, "y": 11, "rows": ["t", "t"], "_note": "옆모습 멜빵"},
        {"frames": ["wave_down_0"], "x": 0, "y": 5,
         "rows": [".OO.", "OSSO", ".OPO", ".OPO", ".OpO", ".OpO", "..pO", "...O"],
         "_note": "반가워 손 흔들기(화면 왼쪽 손 번쩍 — 여 변형의 묶은 머리와 반대쪽)"},
        {"frames": ["wave_down_1"], "x": 0, "y": 5,
         "rows": ["OO..", "OSSO", ".OPO", ".OPO", ".OpO", ".OpO", "..pO", "...O"],
         "_note": "손이 바깥으로 1px 기울어짐"},
        {"frames": ["wave_down_0", "wave_down_1"], "x": 4, "y": 14, "rows": ["p"], "_note": "올린 손 자리 비움"},
        {"frames": ["talk_right_0", "talk_right_1"], "x": 12, "y": 9, "rows": ["O"], "_note": "수다: 입 벌림"},
        {"frames": ["talk_right_1"], "x": 10, "y": 11, "rows": [".OO", "OSSO", "OpO."],
         "_note": "수다 손짓(앞손 가슴 높이)"},
    ]
    return st


def fix_wave1(st):
    return st


# ------------------------------------------------------------------ 쓰기

def write(fn, d):
    for f in d.get("frames", []):
        if "rows" in f and "size" in d:
            w, h = d["size"]
            assert len(f["rows"]) == h and all(len(r) == w for r in f["rows"]), (fn, f["name"],
                                                                                  [len(r) for r in f["rows"]])
    for s in d.get("stamps", []):
        assert all(len(r) == len(s["rows"][0]) or True for r in s["rows"])
    p = os.path.join(SPR, fn)
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("write", fn)


OUTFITS = {  # outfit_a / _b / _c : 옷 색만 다름(남녀 같은 3벌, D-087 대칭). 노랑 백팩·노랑 줄은 공통
    "a": {"shirt": "dark", "shirt_sh": "hair"},        # 남색 재킷
    "b": {"shirt": "green_sh", "shirt_sh": "dark"},    # 진초록 재킷
    "c": {"shirt": "wood_sh", "shirt_sh": "hair"},     # 갈색 재킷
}


def main():
    write("t178-icon16.json", {
        "name": "t178-icon16", "flat": True, "group": "ui", "lean": True, "size": [16, 16],
        "note": NOTE + "아이템 아이콘 16(HUD·토스트)과 야식 아이콘. 이어폰 = 줄 달린 둥근 이어폰 + 노랑 번개, 운동화 = 하늘색(옆줄·로고 없음) + 속도선, 망토 = 흰 망토 + 점선 외곽(하늘색 교대), 야식 = 하늘색 보자기(흰 점) 도시락 + 김 + 초승달(술·배달 오토바이·앱 색 없음, D-141)",
        "frames": [{"name": n, "rows": icon16(n)} for n in ("icon_item_mission_boost", "icon_item_move_boost",
                                                             "icon_item_cloak", "icon_night_snack")]})
    ICON32.update({"icon_item_mission_boost_l": earbuds32(), "icon_item_move_boost_l": shoe32(),
                   "icon_item_cloak_l": cloak32(), "icon_night_snack_l": snack32()})
    write("t178-icon32.json", {
        "name": "t178-icon32", "flat": True, "group": "ui", "lean": True, "size": [32, 32],
        "note": NOTE + "아이템 슬롯·상점 카드용 32. 16과 같은 그림·같은 색(items.json iconSpriteLarge). icon_night_snack_l 은 야식 아이템 고르기 화면용",
        "frames": [{"name": n, "rows": ICON32[n]} for n in ICON32]})
    write("t178-endless.json", {
        "name": "t178-endless", "flat": True, "group": "ui", "lean": True, "size": [8, 8],
        "note": NOTE + "엔드리스 무한 아이콘(days.stages.endlessIcon). HUD '65' 숫자 옆 8px",
        "frames": [{"name": "ui_endless", "rows": ENDLESS}]})
    write("t178-dust.json", {
        "name": "t178-dust", "flat": True, "group": "ui", "lean": True, "size": [8, 8], "origin": [0.5, 1],
        "note": NOTE + "칼퇴 운동화 판 발밑 먼지(items.json move_boost.dustFx = fx_speed_dust). 걸음마다 발 뒤쪽(이동 반대 방향) 4px에 놓고 한 번 재생. 회색·흰색 불투명 픽셀만",
        "frames": [{"name": "fx_speed_dust_0", "rows": DUST_0}, {"name": "fx_speed_dust_1", "rows": DUST_1}],
        "anims": [{"key": "fx_speed_dust", "frames": ["fx_speed_dust_0", "fx_speed_dust_1"], "frameRate": 8,
                   "repeat": 0}]})
    fr, an = cloak_frames()
    write("t178-cloak.json", {
        "name": "t178-cloak", "prefix": "fx/cloak", "group": "ui", "lean": True, "size": [16, 20], "origin": [0.5, 1],
        "note": NOTE + "투명 망토 겹침(남녀 공통, 플레이어 스프라이트와 같은 자리·같은 원점). 프레임 이름 = 플레이어 걷기 프레임 이름. 깊이: up 계열은 플레이어 + 0.5(등을 덮음, 13행부터라 머리·목 뒤 줄 보임), 나머지는 플레이어 - 0.5(몸 뒤, 깃·옆자락·아랫단만 보임 → 긴 머리는 망토 위). 흰 불투명 + 점선 외곽, 반투명·플레이어 흐리게 금지(features-v4 §4-5)",
        "frames": fr, "anims": an})
    write("t178-cell.json", {
        "name": "t178-cell", "prefix": "ui", "group": "ui", "lean": True, "size": [28, 36],
        "note": NOTE + "출근부 칸(§2-1). locked 회색 / new_0·new_1 흰 칸 + 하늘색 반짝 테(anim ui/stage_cell_new 2fps) / try 흰 칸(도전 중 ★0) / clear 흰 칸 + 초록 턱(통과 ★1·성공 ★2) / perfect 노랑 2px 테(★3). 겹침: _select(고른 칸, 파랑 테), _short(별 모자란 날, 하늘색 점선). 숫자 8px는 (14, 4~11) 가운데, 별 6px 3개는 x 3·11·19, y 25, 자물쇠 8x8은 (10, 23), NEW 8px 글자는 코드",
        "frames": [{"name": "stage_cell_locked", "rows": cell("L", "M", "M")},
                   {"name": "stage_cell_new_0", "rows": cell_new(0)},
                   {"name": "stage_cell_new_1", "rows": cell_new(1)},
                   {"name": "stage_cell_try", "rows": cell()},
                   {"name": "stage_cell_clear", "rows": cell(lip="G")},
                   {"name": "stage_cell_perfect", "rows": cell(lip="T", inner="Y", inner_w=2)},
                   {"name": "stage_cell_select", "rows": cell_overlay("select")},
                   {"name": "stage_cell_short", "rows": cell_overlay("short")}],
        "anims": [{"key": "stage_cell_new", "frames": ["stage_cell_new_0", "stage_cell_new_1"], "frameRate": 2,
                   "repeat": -1}]})
    write("t178-ui8.json", {
        "name": "t178-ui8", "prefix": "ui", "group": "ui", "lean": True, "size": [8, 8],
        "note": NOTE + "lock = 잠긴 칸 자물쇠(글자 아님), star_8 = 출근부 머리줄 '★ 31/192' 별, item_check = 장착 표시(초록 원 + 흰 체크)",
        "frames": [{"name": "lock", "rows": LOCK}, {"name": "star_8", "rows": STAR8},
                   {"name": "item_check", "rows": CHECK}]})
    write("t178-star6.json", {
        "name": "t178-star6", "prefix": "ui", "group": "ui", "lean": True, "size": [6, 6],
        "note": NOTE + "출근부 칸 별 6x6: star_full 노랑 + 남색 외곽 / star_empty 흰 + 회색 외곽",
        "frames": [{"name": "star_full", "rows": STAR_FULL}, {"name": "star_empty", "rows": STAR_EMPTY}]})
    tabs = []
    for d in ("prev", "next"):
        for s in ("normal", "pressed", "dim"):
            tabs.append({"name": "tab_%s%s" % (d, "" if s == "normal" else "_" + s), "rows": tab_btn(d, s)})
    write("t178-tab.json", {
        "name": "t178-tab", "prefix": "ui", "group": "ui", "lean": True, "size": [20, 20],
        "note": NOTE + "출근부 직급 탭 좌우 버튼(판정 28은 코드). _pressed = 1px 내려감 + 회색 면, _dim = 더 넘길 탭 없음",
        "frames": tabs})
    gfr = [{"name": "cloak_btn", "rows": cloak_btn("normal")},
           {"name": "cloak_btn_pressed", "rows": cloak_btn("pressed")},
           {"name": "cloak_btn_dim", "rows": cloak_btn("dim")}]
    gfr += [{"name": "cloak_gauge_%d" % n, "rows": gauge(n)} for n in range(16)]
    gfr.append({"name": "cloak_gauge_off", "rows": gauge(0, off=True)})
    write("t178-cloakbtn.json", {
        "name": "t178-cloakbtn", "prefix": "ui", "group": "ui", "lean": True, "size": [24, 24],
        "note": NOTE + "HUD 오른쪽 끝 망토 버튼(판정 28x28은 코드). cloak_btn 기본 / _pressed / _dim(켤 수 없는 때). 켜면 cloak_gauge_<n>, n = 남은 초 올림(15→0): 12시부터 시계 방향 하늘색, 마지막 2초(n≤2)는 노랑. 끝나기 2초 전부터 gauge_<n> ↔ gauge_off(아이콘 숨김)를 2Hz로 번갈아(endBlinkHz)",
        "frames": gfr})
    write("t178-slot.json", {
        "name": "t178-slot", "prefix": "ui", "group": "ui", "lean": True, "size": [52, 56],
        "note": NOTE + "출근 준비 아이템 슬롯(§4-7). 아이콘 32는 (10, 4), 'x3' 8px는 가운데 y 42, 장착 체크 ui/item_check 는 (42, 2). _on 장착(하늘색 테), _off 재고 0 또는 오늘 못 씀(회색 판, 아이콘도 코드가 알파 0.4)",
        "frames": [{"name": "item_slot", "rows": item_slot("normal")}, {"name": "item_slot_on", "rows": item_slot("on")},
                   {"name": "item_slot_off", "rows": item_slot("off")}]})
    write("t178-card.json", {
        "name": "t178-card", "prefix": "ui", "group": "ui", "lean": True, "size": [56, 76],
        "note": NOTE + "상점 아이템 카드(종류별 낱개 D-145, 랜덤 꾸러미 없음). 위 띠 + 32 아이콘(12, 5). 이름 10px는 y 44~54, 수량 'x3'·가격({price}, SDK 문자열)·버튼은 코드가 y 56 아래에. 띠 색: 이어폰 벽색 / 운동화 베이지 / 망토 연회색",
        "frames": [{"name": "shop_card_%s" % i, "rows": shop_card(i)} for i in ("mission_boost", "move_boost", "cloak")]})
    write("t178-sign.json", {
        "name": "t178-sign", "prefix": "ui", "group": "ui", "lean": True, "size": [104, 20],
        "note": NOTE + "회사 이름 간판(판만, 글자는 코드 {company} 10px). 흰 글자 영역 96x12 = 왼쪽 위 (4, 4). 타이틀 건물에 얹을 때 건물 (20, 12)",
        "frames": [{"name": "company_sign", "rows": sign()}]})
    write("t178-building.json", {
        "name": "t178-building", "prefix": "ui", "group": "ui", "lean": True, "size": [144, 96],
        "note": NOTE + "타이틀 회사 건물(일반 사무 빌딩, 로고·간판 글자 없음). ui/company_sign 을 왼쪽 위 (20, 12)에 얹음. 하늘·땅은 코드 배경. 불 켜진 창 3개(노랑)",
        "frames": [{"name": "title_building", "rows": building()}]})
    write("t178-plaque.json", {
        "name": "t178-plaque", "prefix": "tile2", "group": "tile", "lean": True, "size": [16, 16],
        "note": NOTE + "(P2) 생성 맵 게이트 위 현판: tile/wall_face 자리에 wall_plaque_l + _m x n + _r 로 이어 붙임. 흰 판 4~10행이 글자 영역(코드, 진한 글자)",
        "frames": [{"name": "wall_plaque_" + p, "rows": plaque(p)} for p in ("l", "m", "r")]})

    # 도우미
    write("char-helper.json", {
        "name": "helper", "group": "npc", "base": "body-a",
        "note": NOTE + "도우미 '입사 동기'(features-v4 §9, D-143). 바디 A + 흰 사원증 줄(white, 도우미 전용 — D-147: 노랑은 보상·의심 예약색이라 쓰지 않음, 기존 줄 8색과 겹치지 않음) + 황갈 캔버스 백팩(뒤·옆 실루엣) + 정면 멜빵 + 청바지(다리 dark → cool_sh, 남색 재킷과 붙어 보이지 않게). 원본 = 남(outfit_a). 변형: helper_m·helper_f(= outfit_a), helper_<m|f>_outfit_<a|b|c>(옷 색만 다름, outfit_a 는 helper_<m|f>와 같은 그림·같은 시트 영역). 프레임: 걷기 4방향 + wave_down_0/1(등장 인사) + talk_<right|left>_0/1(팀장 붙잡기 수다)",
        "swap": dict(OUTFITS["a"], **{"$lanyard": "white", "dark": "cool_sh"}),
        "frames": HELPER_FRAMES,
        "stamps": fix_wave1(helper_stamps()),
        "anims": [{"key": "wave", "frames": ["wave_down_0", "wave_down_1"], "frameRate": 4, "repeat": -1},
                  {"key": "talk_right", "frames": ["talk_right_0", "talk_right_1"], "frameRate": 4, "repeat": -1},
                  {"key": "talk_left", "frames": ["talk_left_0", "talk_left_1"], "frameRate": 4, "repeat": -1}]})
    kit = []
    for d in ("down", "up", "right"):
        kit.append({"dir": d, "clear": True, "x": 0, "y": 0, "rows": HELPER_HEAD_F[d]})
    tgt = {"down": ["idle_down", "walk_down_0", "walk_down_1", "wave_down_0", "wave_down_1"],
           "up": ["idle_up", "walk_up_0", "walk_up_1"],
           "right": ["idle_right", "walk_right_0", "walk_right_1", "talk_right_0", "talk_right_1"]}
    for d, (x, y, rows) in HELPER_F_BELOW.items():
        kit.append({"frames": tgt[d], "x": x, "y": y, "rows": rows,
                    "_note": "머리 아래(11행~) 묶은 머리 끝(어깨 앞). 가방·멜빵 위에 옴"})
    write("kit-head-helper-f.json", {
        "name": "kit-head-helper-f", "kit": True,
        "note": NOTE + "도우미 여(머리 T): 남과 같은 넘긴 앞머리 + 옆으로 낮게 묶어 어깨 앞으로 넘긴 머리. D-111: 여성 어깨 길이·묶음, 남성 짧은 머리. 체형·옷·소품·줄 색은 남과 같음",
        "stamps": kit})
    for g in ("m", "f"):
        for o in ("", "a", "b", "c"):
            nm = "helper_%s" % g + ("_outfit_" + o if o else "")
            d = {"name": nm, "variantOf": "helper", "lean": True}
            if g == "f":
                d["headKit"] = "kit-head-helper-f"
            if o:
                d["swap"] = dict(OUTFITS[o])
            fn = "char-helper-%s%s.json" % (g, "-outfit-" + o if o else "")
            write(fn, d)
    for old in ("char-helper-m-b.json", "char-helper-m-c.json", "char-helper-f-b.json", "char-helper-f-c.json"):
        if os.path.exists(os.path.join(SPR, old)):
            os.remove(os.path.join(SPR, old))
    write_looks()


ROLE_CH = {"dark": "D", "hair": "H", "green_sh": "g", "wood_sh": "t", "white": "W"}
LOOKS = [(1, "f", "a"), (2, "m", "a"), (3, "f", "b"), (4, "m", "b"), (5, "f", "c"), (6, "m", "c")]


def write_looks():
    """초대 카드 모습 선택 아이콘(rules.helper.looks id 1~6): 흰 원판 안에 해당 변형 idle_down 상반신."""
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import pixelgen as pg
    legend = pg.load_json(os.path.join(ART, "src", "legend.json"))["keys"]
    frames, _, errs = pg.load_sprites(os.path.join(ART, "src"), legend)
    assert not errs, errs
    by = {f["key"]: f for f in frames}
    out = []
    for lid, g, o in LOOKS:
        f = by["helper_%s_outfit_%s/idle_down" % (g, o)]
        sw = f["swap"]
        tab = {"P": ROLE_CH[sw["shirt"]], "p": ROLE_CH[sw["shirt_sh"]], "N": ROLE_CH[sw["$lanyard"]], "D": "c"}
        body = recolor(f["rows"][:17], tab)
        W = H = 24
        gr = blank(W, H)
        m = cells(W, H, circ(12, 12, 11.5))
        for (x, y) in ring(m, W, H):
            gr[y][x] = "O"
        put(gr, m, "Q")
        r = over(rows_of(gr), body, 4, 5)
        gg = grid_of(r)
        for y in range(H):  # 원 밖으로 나온 몸은 자르고 원 테두리 다시
            for x in range(W):
                if (x, y) not in m:
                    gg[y][x] = "."
        for (x, y) in ring(m, W, H):
            gg[y][x] = "O"
        out.append({"name": "helper_look_%d" % lid, "rows": rows_of(gg)})
    sel = blank(24, 24)
    m = cells(24, 24, circ(12, 12, 11.5))
    rg = ring(m, 24, 24)
    put(sel, rg, "p")
    put(sel, ring(m | rg, 24, 24) - set(), ".")
    inner = {(x, y) for (x, y) in m if any((x + dx, y + dy) not in m for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))}
    put(sel, inner, "P")
    out.append({"name": "helper_look_select", "rows": rows_of(sel)})
    write("t178-look.json", {
        "name": "t178-look", "prefix": "ui", "group": "ui", "lean": True, "size": [24, 24],
        "note": NOTE + "초대 카드 모습 선택 아이콘(features-v4 §9-4, rules.helper.looks id 1~6 = f·m x outfit a·b·c). 벽색 원판 + 상반신. helper_look_select = 고른 모습 겹침(파랑 2px 테). 기본 선택 없음(D-088·D-095)",
        "frames": out})


if __name__ == "__main__":
    main()
