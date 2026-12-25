#!/usr/bin/env python3
"""T-313 원본 생성(결정적). REQ-043 연출 + REQ-044 직책자 시나리오 도트 에셋(D-219).
사양: design/stage-cinematics-spec.md §5, design/manager-scenario-spec.md §5.

  python3 art/tools/t313_src.py

쓰는 파일(art/src/sprites/, 모두 lean):
  t313-street.json    cine/bg_street                         176x96  건물 밖 거리(하늘 투명 = 코드가 낮·노을·밤 색을 칠함)
  t313-transit.json   cine/bg_transit/<gate|gate_open|bus_stop|bus>   24x24 (0.5, 1)
  t313-prop.json      cine/prop/<paper_stack|postit|icecream|menu|plate_shine_0|plate_shine_1>  16x16 (0.5, 1)
  t313-pose-<player|player_m|player_f>.json   <p>/stretch_0·1, <p>/slump   16x24 (0.5, 1)
  t313-clap-<accomplice|accomplice_m|accomplice_f>.json   <p>/clap_0·1   16x24 (0.5, 1)
  t313-pocket.json    fx/phone_pocket/<a|b>_<0|1>           16x20 (0.5, 1) 휴대폰을 주머니에 넣는 전조 겹침(sit_type_0 위, D-220)
  t313-phone.json     fx/phone_game/<a|b>                    16x20 (0.5, 1) 앉아서 휴대폰 게임 겹침(sit_type_0 위)
  t313-aicon.json     ui/action_icon/cough                   16x16 헛기침 버튼 아이콘

포즈·박수는 기존 캐릭터의 idle_down(스탬프·머리 키트 적용 후)을 읽어 만들고 swap 을 문자로 구워 넣는다.
머리 키트를 보정하면 이 스크립트를 다시 돌리면 된다(같은 입력 = 같은 파일).
빨강(R) 없음, 글자·로고·상표·반투명 없음. 표준 라이브러리만.
"""
import json
import os
import sys

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPR = os.path.join(ART, "src", "sprites")
sys.path.insert(0, os.path.join(ART, "tools"))
import pixelgen as pg  # noqa: E402

NOTE = "T-313(REQ-043·044, D-219). 원본 생성: art/tools/t313_src.py. 빨강·글자·로고·반투명 없음. "


# ---------------------------------------------------------------- 공용
def blank(w, h):
    return [["."] * w for _ in range(h)]


def put(g, x, y, rows, behind=False):
    for j, r in enumerate(rows):
        for i, ch in enumerate(r):
            if ch == ".":
                continue
            yy, xx = y + j, x + i
            if 0 <= yy < len(g) and 0 <= xx < len(g[0]):
                if behind and g[yy][xx] != ".":
                    continue
                g[yy][xx] = ch


def rect(g, x, y, w, h, ch):
    for j in range(h):
        for i in range(w):
            if 0 <= y + j < len(g) and 0 <= x + i < len(g[0]):
                g[y + j][x + i] = ch


def box(g, x, y, w, h, fill, edge="O"):
    rect(g, x, y, w, h, edge)
    rect(g, x + 1, y + 1, w - 2, h - 2, fill)


def rows_of(g):
    return ["".join(r) for r in g]


def mirror(rows):
    return [r[::-1] for r in rows]


def write(fn, d):
    w, h = d["size"]
    for f in d["frames"]:
        if "rows" in f:
            assert len(f["rows"]) == h and all(len(r) == w for r in f["rows"]), (fn, f["name"])
            assert not any("R" in r for r in f["rows"]), (fn, f["name"], "빨강 금지")
    with open(os.path.join(SPR, fn), "w", encoding="utf-8", newline="\n") as fp:
        json.dump(d, fp, ensure_ascii=False, indent=1)
        fp.write("\n")
    print("write", fn)


# ---------------------------------------------------------------- 거리 배경 176x96
def street():
    W, H = 176, 96
    g = blank(W, H)
    # 먼 건물(틈 뒤) — 벽 그림자색, 창 줄
    rect(g, 72, 22, 16, 42, "q")
    for y in range(26, 60, 8):
        rect(g, 75, y, 3, 4, "c")
        rect(g, 82, y, 3, 4, "c")
    rect(g, 136, 16, 40, 48, "q")
    rect(g, 136, 16, 40, 1, "O")
    for y in range(20, 58, 9):
        for x in range(140, 176, 9):
            rect(g, x, y, 5, 5, "c")
            g[y][x] = "C"
    # 회사 건물(왼쪽, 키 큼): 옥상 난간 + 벽 + 창 격자 + 유리문
    box(g, 0, 4, 74, 60, "Q")
    rect(g, 1, 5, 72, 3, "M")
    rect(g, 1, 8, 72, 1, "O")
    rect(g, 66, 9, 7, 54, "q")       # 오른쪽 앞면 그림자(광원 왼쪽 위)
    for y in (12, 24, 36):
        for x in (5, 19, 33, 47):
            box(g, x, y, 11, 9, "C")
            rect(g, x + 1, y + 7, 9, 1, "c")
            g[y + 1][x + 1] = "W"
            g[y + 2][x + 2] = "W"
            rect(g, x + 5, y + 1, 1, 7, "O")   # 창살
    rect(g, 1, 47, 72, 2, "L")            # 1층 처마
    rect(g, 1, 49, 72, 1, "O")
    box(g, 22, 50, 30, 14, "C")           # 유리문 2짝
    rect(g, 36, 51, 2, 12, "O")
    for x in (24, 39):
        g[52][x] = "W"
        g[53][x + 1] = "W"
        g[54][x + 2] = "W"
    rect(g, 33, 56, 2, 3, "M")
    rect(g, 39, 56, 2, 3, "M")
    box(g, 6, 51, 12, 10, "C")            # 1층 창
    box(g, 56, 51, 9, 10, "C")
    g[52][7] = "W"
    g[52][57] = "W"
    box(g, 25, 43, 24, 4, "G")            # 출구 초록 띠(글자 없음)
    rect(g, 27, 44, 2, 2, "W")
    # 가게(가운데): 빈 간판 + 줄무늬 차양 + 진열창 + 문
    box(g, 88, 26, 48, 38, "W")
    rect(g, 130, 27, 5, 36, "L")
    box(g, 94, 29, 36, 9, "L")            # 빈 간판(글자 없음) + 컵 그림
    put(g, 108, 30, ["OOOOOO", "OWWWWO", ".OCCO.", ".OCcO.", "..OO.."])
    put(g, 116, 30, ["..O", ".OY", "OYO"])
    for x in range(88, 136):              # 차양 줄무늬(하늘색/흰), 아래 물결
        ch = "C" if ((x - 88) // 4) % 2 == 0 else "W"
        g[40][x] = "O"
        for y in range(41, 46):
            g[y][x] = ch if y < 45 else ("c" if ch == "C" else "L")
        g[46][x] = "O" if (x - 88) % 4 in (1, 2) else "."
        if (x - 88) % 4 in (1, 2):
            g[46][x] = "O"
    box(g, 91, 48, 26, 15, "C")           # 진열창 + 선반
    for y in (53, 58):
        rect(g, 92, y, 24, 1, "L")
    for i, x in enumerate(range(93, 115, 3)):
        g[52][x] = "YTGW"[i % 4]
        g[57][x + 1] = "GWYT"[i % 4]
    g[49][92] = "W"
    g[50][93] = "W"
    box(g, 119, 48, 11, 16, "C")          # 문
    g[49][120] = "W"
    rect(g, 127, 55, 1, 3, "M")
    # 보도(바닥 타일) + 연석 + 차도
    rect(g, 0, 64, W, 20, "F")
    for x in range(0, W, 16):
        rect(g, x, 64, 1, 20, "f")
    rect(g, 0, 73, W, 1, "f")
    for x in range(8, W, 32):
        g[68][x] = "f"
        if x + 12 < W:
            g[79][x + 12] = "f"
    rect(g, 0, 64, W, 1, "O")             # 건물 접지선
    rect(g, 0, 84, W, 1, "L")
    rect(g, 0, 85, W, 2, "M")
    rect(g, 0, 87, W, 9, "D")
    for x in range(4, W, 20):
        rect(g, x, 91, 10, 1, "W")
    for x in range(14, W, 40):
        g[94][x] = "M"
    # 가로수(오른쪽) + 가로등
    put(g, 140, 30, [
        "......OOOOOOOO......",
        "....OOGGGGGGGGOO....",
        "...OGGGGGGGGGGGGO...",
        "..OGGGWGGGGGGGGGGO..",
        ".OGGGGGGGGGGGGGgGGO.",
        ".OGGGGGGGGGGGGGGgGO.",
        "OGGGGGGGGGGGGGGGGgGO",
        "OGGGGGGGgGGGGGGGgGgO",
        "OGGGGGGGGGGGGGGGGggO",
        "OgGGGGGGGGGGGGGgGggO",
        "OgGGGGgGGGGGGGGGgggO",
        ".OgGGGGGGGGGGGGggg O",
        ".OggGGGGGGGGGGgggggO",
        "..OgggGGGGGGGgggggO.",
        "...OOgggggggggggOO..",
        ".....OOOOOOOOOOO....",
    ])
    for y in range(41, 46):
        g[y][158] = "g" if g[y][158] == " " else g[y][158]
    for j in range(46, 74):
        put(g, 147, j, ["OTtO"])
    put(g, 144, 73, ["OOOOOOOOOO", "OMMMMMMMMO", "OOOOOOOOOO"])
    for j in range(18, 82):
        put(g, 169, j, ["OMO"])
    put(g, 166, 14, [".OOOOOOO.", "OMMMMMMMO", "OOYYWYYOO", "..OOOOO.."])
    put(g, 167, 82, ["OOOOO"])
    for r in g:
        for i, ch in enumerate(r):
            if ch == " ":
                r[i] = "g"
    return rows_of(g)


# ---------------------------------------------------------------- 개찰구·정류장 24x24
def transit():
    out = {}
    top = [
        "........................",
        "........................",
        "........................",
        "........................",
        "........................",
        ".OOOOOOO........OOOOOOO.",
        ".OLLLLLO........OLLLLLO.",
        ".OLCCLLO........OLLLLLO.",
        ".OLccLLO........OLLLLLO.",
        ".OLLLLLO........OLLLLLO.",
        ".OOOOOOO........OOOOOOO.",
    ]
    legs = [".OMMMMDO........OMMMMDO."] * 5 + [".ODDDDDO........ODDDDDO.", ".OOOOOOO........OOOOOOO."]
    out["gate"] = top + [
        ".OMLLMDO........OMLLMDO.",
        ".OMMMMDOOOOOOOOOOMMMMDO.",
        ".OMMMMDOWWWOOWWWOMMMMDO.",
        ".OMMMMDOWWWOOWWWOMMMMDO.",
        ".OMMMMDOLLLOOLLLOMMMMDO.",
        ".OMMMMDOOOOOOOOOOMMMMDO.",
    ] + legs
    op = list(top)
    op[7] = ".OLCWLLO........OLLLLLO."
    out["gate_open"] = op + [
        ".OMGGMDO........OMGGMDO.",
        ".OMMMMDOO......OOMMMMDO.",
        ".OMMMMDOW......WOMMMMDO.",
        ".OMMMMDOW......WOMMMMDO.",
        ".OMMMMDOL......LOMMMMDO.",
        ".OMMMMDOO......OOMMMMDO.",
    ] + legs
    sh = [
        ".................OOOOO..",
        "................OGGGGGO.",
        "................OGWWWGO.",
        "................OGWcWGO.",
        "................OGOGOGO.",
        "................OGGGGGO.",
        "OOOOOOOOOOOOOOOO.OOOOO..",
        "OCCCCCCCCCCCCCcO...OMO..",
        "OOOOOOOOOOOOOOOO...OMO..",
        ".OWLLLLLLLLLLLO....OMO..",
        ".OLWLLLLLLLLLLO....OMO..",
        ".OLLLLLLLLLLLLO....OMO..",
        ".OLLLLLLLLLLLLO....OMO..",
        ".OLLLLLLLLLLLLO....OMO..",
        ".OLLLLLLLLLLLLO....OMO..",
        ".OOOOOOOOOOOOOO....OMO..",
        ".OTTTTTTTTTTTTO....OMO..",
        ".OttttttttttttO....OMO..",
        ".OOOOOOOOOOOOOO....OMO..",
        ".ODO.OO..OO.ODO....OMO..",
        ".ODO.OO..OO.ODO....OMO..",
        ".ODO........ODO....OMO..",
        ".ODO........ODO...OMMMO.",
        ".OOO........OOO...OOOOO.",
    ]
    out["bus_stop"] = sh
    b = ["." * 24] * 2 + [
        "...OOOOOOOOOOOOOOOOOO...",
        "..O" + "C" * 18 + "O..",
        "..OC" + "O" * 16 + "CO..",
        "..OCO" + "D" * 14 + "OCO..",
        "..OC" + "O" * 16 + "CO..",
        "..O" + "C" * 18 + "O..",
        "..OC" + "O" * 16 + "CO..",
        ".OOCOW" + "L" * 13 + "OCOO.",
        ".OOCOLW" + "L" * 12 + "OCOO.",
        "..OCO" + "L" * 14 + "OCO..",
        "..OCO" + "M" * 14 + "OCO..",
        "..OC" + "O" * 16 + "CO..",
        "..O" + "C" * 18 + "O..",
        "..OCOYYO" + "C" * 8 + "OYYOCO..",
        "..OCOOOO" + "C" * 8 + "OOOOCO..",
        "..O" + "c" * 18 + "O..",
        "..O" + "L" * 18 + "O..",
        "..O" + "O" * 18 + "O..",
        "...ODDO" + "." * 10 + "ODDO...",
        "...ODDO" + "." * 10 + "ODDO...",
        "...OOOO" + "." * 10 + "OOOO...",
        "." * 24,
    ]
    out["bus"] = b
    return out


# ---------------------------------------------------------------- 소품 16x16
PROPS = {
    "paper_stack": [
        "................",
        ".......OO.......",
        "......ODDO......",
        "...OOOODDOOOOO..",
        "...OWWWWWWWWWO..",
        "...OLLLLLLLLLO..",
        "..OOOOOOOOOOO...",
        "..OWWWWWWWWWOYO.",
        "..OLLLLLLLLLOOO.",
        "...OOOOOOOOOOO..",
        "...OWWWWWWWWWO..",
        "...OLLLLLLLLLO..",
        "..OOOOOOOOOOOO..",
        "..OWWWWWWWWWO...",
        "..OLLLLLLLLLO...",
        "..OOOOOOOOOOO...",
    ],
    "postit": [
        "................",
        "................",
        "................",
        "................",
        "...OOOOOOOOOO...",
        "...OYYYYYYYYO...",
        "...OYYDYYDYYO...",
        "...OYYDYYDYYO...",
        "...OYYYYYYYYO...",
        "...OYDYYYYDYO...",
        "...OYYDDDDYYO...",
        "...OYYYYYYYtO...",
        "...OYYYYYYtOO...",
        "...OOOOOOOOO....",
        "................",
        "................",
    ],
    "icecream": [
        "................",
        "......OOOO......",
        ".....OWWWWO.....",
        "....OWWYWWLO....",
        "....OWWWWCWO....",
        "...OWCWWWWWLO...",
        "...OWWWWYWWLO...",
        "...OOLOWLOLOO...",
        "....OTTTTTTO....",
        "....OTtTTtTO....",
        ".....OTTtTO.....",
        ".....OtTTTO.....",
        "......OTtO......",
        "......OTTO......",
        ".......OO.......",
        "................",
    ],
    "menu": [
        "................",
        "................",
        "................",
        "................",
        ".OOOOOOOOOOOOOO.",
        ".OWWWWWOOWWWWWO.",
        ".OWTTWWOOWMMMWO.",
        ".OWTtWWOOWWWWWO.",
        ".OWWWWWOOWMMMWO.",
        ".OWMMMWOOWWWWWO.",
        ".OWWWWWOOWCCWWO.",
        ".OWYYWWOOWCcWWO.",
        ".OWMMMWOOWWWWWO.",
        ".OLLLLLOOLLLLLO.",
        ".OOOOOOOOOOOOOO.",
        "................",
    ],
    # 명패(fx/desk_deco/nameplate: x6~14, y12~15) 반짝 겹침. 같은 칸·같은 원점에 얹음
    "plate_shine_0": [
        "................",
        "................",
        "................",
        "................",
        "................",
        "................",
        "................",
        "................",
        ".....Y..........",
        "....YWY.........",
        ".....Y......W...",
        "................",
        "................",
        "................",
        "................",
        "................",
    ],
    "plate_shine_1": [
        "................",
        "................",
        "................",
        "................",
        "................",
        ".............Y..",
        ".............Y..",
        "...........YYWYY",
        ".............Y..",
        "....W........Y..",
        "................",
        "................",
        "................",
        "................",
        "................",
        "................",
    ],
}


# ---------------------------------------------------------------- 캐릭터 포즈(16x24)
def load_chars():
    leg = pg.load_json(os.path.join(ART, "src", "legend.json"))["keys"]
    frames, _, errs = pg.load_sprites(os.path.join(ART, "src"), leg)
    assert not errs, errs
    return leg, {f["key"]: f for f in frames}


def bake(rows, leg, swap):
    inv = {}
    for ch, role in sorted(leg.items()):
        if role and not role.startswith("$") and role not in inv:
            inv[role] = ch
    out = []
    for r in rows:
        s = ""
        for ch in r:
            role = leg[ch]
            if role is None:
                s += "."
                continue
            role = swap.get(role, role)
            assert not role.startswith("$"), role
            s += inv[role]
        out.append(s)
    return out


def tall(rows, dy=4):
    g = blank(16, 24)
    put(g, 0, dy, rows)
    return g


# 기지개 팔(몸·머리 뒤에 그림: 빈 칸에만 찍힘). 깍지 낀 손이 머리 위
STRETCH_ARMS = [
    "......OOOO......",
    ".....OSSSSO.....",
    "....OSSSSSSO....",
    "...OPOOSSOOPO...",
    "..OPPO.OO.OPPO..",
    "..OPO......OPO..",
    ".OPPO......OPPO.",
    ".OPO........OPO.",
    ".OPO........OPO.",
    ".OPO........OPO.",
    ".OPO........OPO.",
    ".OPO........OPO.",
    ".OPO........OPO.",
    ".OPO........OPO.",
    ".OPPO......OPPO.",
    "..OPPO....OPPO..",
    "...OO......OO...",
]


def no_side_arms(g, y0):
    """정면 바디 A 의 양옆 팔(원래 13~14행 x3·4·11·12)을 지워 몸통 외곽으로 닫는다."""
    for yy in (y0 + 13, y0 + 14):
        for x, ch in ((3, "."), (4, "O"), (12, "."), (11, "O")):
            if g[yy][x] not in "H":
                g[yy][x] = ch


def stretch(base, up):
    y0 = 4 - up
    g = tall(base, y0)
    if up:  # 까치발: 다리 한 줄 늘림(발밑 고정)
        g[23] = list(base[19])
        g[22] = list(base[18])
    no_side_arms(g, y0)
    put(g, 0, 1 - up, STRETCH_ARMS, behind=True)
    if up:  # 눈 감고 하품
        for ex in (5, 10):
            g[y0 + 7][ex] = "S"
            g[y0 + 8][ex] = "O"
        g[y0 + 8][6] = "O"
        g[y0 + 8][9] = "O"
        g[y0 + 9][7] = "O"
        g[y0 + 9][8] = "O"
    return rows_of(g)


def slump(base):
    g = blank(16, 24)
    put(g, 0, 4, base[11:], )
    g2 = blank(16, 24)
    put(g2, 0, 4 + 11, base[11:])
    put(g2, 0, 4 + 2, base[:11])      # 머리가 2px 내려앉음(목이 어깨에 묻힘)
    y0 = 6
    for ex in (5, 10):                 # 처진 눈(아래로 감음)
        g2[y0 + 7][ex] = "S"
        g2[y0 + 8][ex] = "O"
    g2[y0 + 8][4] = "O"
    g2[y0 + 8][11] = "O"
    g2[y0 + 9][7] = "O"                # 작은 한숨 입
    put(g2, 4, 1, ["M.M.M", "M.M.M", "..M.."])   # 맥 빠짐 세로줄(만화 기호, 어둡거나 무서운 표현 아님)
    # 팔이 축 처져 손이 1px 내려옴
    for x in (4, 11):
        if g2[19][x] == "O":
            g2[19][x] = "S"
    g2[18][4] = "s" if g2[18][4] == "S" else g2[18][4]
    return rows_of(g2)


CLAP = {
    "clap_0": [  # 손 벌림(어깨 높이)
        "..OO........OO..",
        ".OSSO......OSSO.",
        ".OSSOO....OOSSO.",
        "..OPPO....OPPO..",
        "...OO......OO...",
    ],
    "clap_1": [  # 짝! 가슴 앞에서 손 모음 + 노랑 박수 표시
        "...Y........Y...",
        "..Y...OOOO...Y..",
        ".....OSSSSO.....",
        "....OPOSSOPO....",
        "...OPPOOOOPPO...",
        "...OO......OO...",
    ],
}


def clap(base, name):
    g = tall(base, 4)
    for yy in range(4 + 11, 4 + 16):   # 공범 양옆 소품 팔 영역 지우고 몸통 외곽 닫기
        for x in list(range(0, 4)) + list(range(12, 16)):
            if g[yy][x] != "H":
                g[yy][x] = "."
        for x in (4, 11):
            if g[yy][x] in "S":
                g[yy][x] = "O"
    if name == "clap_0":
        put(g, 0, 4 + 10, CLAP[name])
    else:
        put(g, 0, 4 + 8, CLAP[name])
    return rows_of(g)


# ---------------------------------------------------------------- 휴대폰 게임(앉은 뒷모습 sit_type_0 위)
PHONE = {
    "a": [(10, 5, ["OOOOOO", "OCCCYO", "OCYCCO", "OOOOOO", ".OSOSO", ".OSOSO", "..OPO.", "..OPO."])],
    "b": [(10, 5, ["OOOOOO", "OCCCYO", "OCYCCO", "OOOOOO", ".OSOSO", ".OSOSO", "..OPO.", "..OPO."])],
}

# 휴대폰 주머니에 넣기(전조, D-220): 오른손이 휴대폰을 엉덩이 옆 주머니로. 0 = 꺼내 든 채 내림, 1 = 반쯤 넣음
POCKET = {
    "a": {0: [(12, 11, ["OOOO", "OCWO", "OCCO", "OCCO", "OSSO", "OSsO", ".OO."])],
          1: [(12, 14, ["OOOO", "OCWO", "OSSO", "OSsO", "OOOO"])]},
    "b": {0: [(12, 11, ["OOOO", "OCWO", "OCCO", "OCCO", "OSSO", "OSsO", ".OO."])],
          1: [(12, 14, ["OOOO", "OCWO", "OSSO", "OSsO", "OOOO"])]},
}


def overlay(items, w=16, h=20):
    g = blank(w, h)
    for x, y, r in items:
        put(g, x, y, r)
    return rows_of(g)


AICON_COUGH = [
    "................",
    "....OOOOOO......",
    "...OHHHHHHO.....",
    "..OHHHHHHHHO....",
    "..OHHHSSSSSO....",
    "..OHHSSSOSSO..O.",
    "..OHSSSSSSSO.OWO",
    "..OHSSSSSSSSO.O.",
    "...OSSSSOOOOO...",
    "...OSSSOSSSSSO.O",
    "....OSSOSSSSSOOW",
    "....OOOOSSSSsO.O",
    "...OPPPOOOOOOO..",
    "..OPPPPPPPO.OO..",
    "..OpPPPPPPO.OWO.",
    "..OOOOOOOOO..O..",
]


def main():
    write("t313-street.json", {
        "name": "t313-street", "prefix": "cine", "group": "ui", "lean": True, "size": [176, 96],
        "note": NOTE + "연출 배경 건물 밖 거리(정면 무대식). 하늘(투명)은 코드가 낮·노을·밤 색으로 먼저 칠하고, 노을·밤은 이 그림에 색조(tint)를 곱함. 회사 건물(로고·간판 글자 없음), 가게(빈 간판 + 컵 그림, 하늘색 줄무늬 차양), 가로수·가로등. 보도 y 64~83(인물 발밑 권장 y 72~82), 연석 84~86, 차도 87~95",
        "frames": [{"name": "bg_street", "rows": street()}]})
    tr = transit()
    write("t313-transit.json", {
        "name": "t313-transit", "prefix": "cine/bg_transit", "group": "ui", "lean": True, "size": [24, 24],
        "origin": [0.5, 1],
        "note": NOTE + "교통 소품 4종. gate = 개찰구 닫힘(표시등 꺼짐), gate_open = 통과(문 열림 + 초록 표시등, '삑'), bus_stop = 정류장(지붕·벤치·둥근 표지, 글자 없음), bus = 버스 정면(하늘색, 노선판 빈칸). 거리 배경 보도 위에 세움",
        "frames": [{"name": n, "rows": tr[n]} for n in ("gate", "gate_open", "bus_stop", "bus")]})
    write("t313-prop.json", {
        "name": "t313-prop", "prefix": "cine/prop", "group": "ui", "lean": True, "size": [16, 16], "origin": [0.5, 1],
        "note": NOTE + "연출 소품. paper_stack = 서류 더미(집게 + 노랑 탭, 들킴 결과), postit = 포스트잇(웃는 낙서, 글자는 코드 대사), icecream = 콘 아이스크림, menu = 펼친 야식 메뉴판(그림만), plate_shine_0·1 = 명패 반짝 겹침(fx/desk_deco/nameplate 와 같은 칸·원점, anim 4fps = 2Hz)",
        "anims": [{"key": "plate_shine", "frames": ["plate_shine_0", "plate_shine_1"], "frameRate": 4, "repeat": 1}],
        "frames": [{"name": n, "rows": r} for n, r in PROPS.items()]})

    leg, by = load_chars()
    for p in ("player", "player_m", "player_f"):
        f = by[p + "/idle_down"]
        base = f["rows"]
        fr = [("stretch_0", stretch(base, 0)), ("stretch_1", stretch(base, 1)), ("slump", slump(base))]
        write("t313-pose-%s.json" % p.replace("_", "-"), {
            "name": "t313-pose-" + p, "prefix": p, "group": "character", "lean": True, "size": [16, 24],
            "origin": [0.5, 1],
            "note": NOTE + "연출 포즈(정면, 16x24 = 기존 16x20 위에 4행 여유, 발밑 같음). stretch_0 = 깍지 끼고 기지개, stretch_1 = 까치발 + 눈 감고 하품, slump = 어깨 축 처짐(머리 2px 내려앉음). " + p + "/idle_down 에서 생성(swap 구움)",
            "anims": [{"key": "stretch", "frames": ["stretch_0", "stretch_1"], "frameRate": 3, "repeat": 1},
                      {"key": "slump", "frames": ["slump"], "frameRate": 1, "repeat": 0}],
            "frames": [{"name": n, "rows": bake(r, leg, f["swap"])} for n, r in fr]})
    for p in ("accomplice", "accomplice_m", "accomplice_f"):
        f = by[p + "/idle_down"]
        write("t313-clap-%s.json" % p.replace("_", "-"), {
            "name": "t313-clap-" + p, "prefix": p, "group": "npc", "lean": True, "size": [16, 24],
            "origin": [0.5, 1],
            "note": NOTE + "박수(정면, 16x24). clap_0 = 손 벌림, clap_1 = 짝(노랑 박수 표시). 공범·배경 공용(배경 동료 장면에도 이 몸통을 씀). " + p + "/idle_down 에서 생성",
            "anims": [{"key": "clap", "frames": ["clap_0", "clap_1"], "frameRate": 6, "repeat": -1}],
            "frames": [{"name": n, "rows": bake(clap(f["rows"], n), leg, f["swap"])} for n in ("clap_0", "clap_1")]})
    write("t313-phone.json", {
        "name": "t313-phone", "prefix": "fx/phone_game", "group": "ui", "lean": True, "size": [16, 20],
        "origin": [0.5, 1],
        "note": NOTE + "앉아서 휴대폰 게임 겹침 1프레임 x 바디 2종(a = 바디 A, b = 바디 B). 인물 <npc>/sit_type_0(뒷모습 앉기) 위 같은 x·y, 깊이 = 인물 + 0.1. 오른손을 들어 머리 옆에서 휴대폰(하늘색 화면 + 노랑 점)을 봄. 소매는 기본 셔츠색(P) — 필요하면 코드가 setTint 대신 인물 셔츠색 프레임 없이 그대로 써도 손·화면이 주 신호",
        "frames": [{"name": k, "rows": rows_of((lambda g: ([put(g, x, y, r) for x, y, r in PHONE[k]], g)[1])(blank(16, 20)))}
                   for k in ("a", "b")]})
    write("t313-pocket.json", {
        "name": "t313-pocket", "prefix": "fx/phone_pocket", "group": "ui", "lean": True, "size": [16, 20],
        "origin": [0.5, 1],
        "note": NOTE + "scenario.json acts[away].tellVisual 'phone_pocket'(D-220): 자리에서 휴대폰을 주머니에 넣는 전조 0.6초. 인물 <npc>/sit_type_0 위 같은 x·y, 깊이 = 인물 + 0.1. a = 바디 A, b = 바디 B. 0 = 휴대폰(하늘색 화면)을 든 손이 내려옴, 1 = 엉덩이 옆 주머니에 반쯤 넣음. anim a·b = 3fps 0→1 한 번(0.67초)",
        "anims": [{"key": k, "frames": [k + "_0", k + "_1"], "frameRate": 3, "repeat": 0} for k in ("a", "b")],
        "frames": [{"name": "%s_%d" % (k, i), "rows": overlay(POCKET[k][i])} for k in ("a", "b") for i in (0, 1)]})
    write("t313-aicon.json", {
        "name": "t313-aicon", "prefix": "ui/action_icon", "group": "ui", "lean": True, "size": [16, 16],
        "note": NOTE + "헛기침 행동 버튼 아이콘: 옆얼굴 + 입 앞 주먹 + 흰 '흠' 김 3방울(글자 없음)",
        "frames": [{"name": "cough", "rows": AICON_COUGH}]})


if __name__ == "__main__":
    main()
