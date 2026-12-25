#!/usr/bin/env python3
"""T-344 원본 생성(결정적). REQ-046 B안(D-234) 결과 장면 추가 도트 18프레임.
사양: design/stage-goal-outro-spec.md §7 B안 표.

  python3 art/tools/t344_src.py

쓰는 파일(art/src/sprites/, 모두 lean). 원본 이름(name)을 'zz-t344-*' 로 두어 시트 맨 뒤에 붙는다
(pixelgen 은 name 순서로 선반 패킹 → 기존 1,524프레임의 키·좌표가 그대로 유지됨).
  zz-t344-home.json      cine/bg_home                      176x96  집 현관(찝찝 칼퇴 '아 그거')
  zz-t344-lights.json    cine/bg_street_lights             176x96  밤 거리 창 불빛 겹침(cine/bg_street 와 같은 좌표에 얹음)
  zz-t344-bus.json       cine/bg_transit/bus_go_0·1        32x24 (0.5, 1) 버스 출발(옆모습, 오른쪽으로)
  zz-t344-prop.json      cine/prop/snack_bag               16x16 (0.5, 1) 야식 봉지
  zz-t344-beam.json      cine/prop/flash_beam              32x16 (0, 0.5) 경비 손전등 빛
  zz-t344-pose-<player|player_m|player_f>.json   <p>/wave, <p>/high5        16x24 (0.5, 1)
  zz-t344-cup-<accomplice|accomplice_m|accomplice_f>.json   <p>/cup_0·1   16x24 (0.5, 1)

포즈는 기존 idle_down(머리 키트 적용 후)에서 만들고 swap 을 문자로 구워 넣는다(T-313 과 같은 방식).
빨강(R) 없음, 글자·로고·상표·반투명 없음. 표준 라이브러리만.
"""
import os
import sys

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ART, "tools"))
import pixelgen as pg  # noqa: E402
from t313_src import blank, put, rect, box, rows_of, write, load_chars, bake, tall  # noqa: E402

NOTE = "T-344(REQ-046 B안, D-234). 원본 생성: art/tools/t344_src.py. 빨강·글자·로고·반투명 없음. "


# ---------------------------------------------------------------- 집 현관 176x96
def home():
    W, H = 176, 96
    g = blank(W, H)
    rect(g, 0, 0, W, 6, "W")                 # 천장
    rect(g, 0, 6, W, 1, "L")
    rect(g, 0, 7, W, 62, "F")                # 벽지(따뜻한 베이지)
    for y in range(12, 64, 10):              # 벽지 점무늬(희미)
        for x in range(4 + (y // 10 % 2) * 8, W, 16):
            g[y][x] = "f"
    rect(g, 0, 64, W, 4, "T")                # 걸레받이
    rect(g, 0, 67, W, 1, "t")
    rect(g, 0, 68, W, 1, "O")
    # 천장 등(가운데)
    put(g, 96, 0, ["....OO....", "....OO....", "..OOOOOO..", ".OWWWWWWO.", "OWYYYYYYWO", ".OOOOOOOO."])
    # 오른쪽 거실 통로(어두운 안쪽 + 작은 스탠드)
    box(g, 150, 12, 26, 57, "q")
    rect(g, 151, 13, 25, 2, "L")
    rect(g, 151, 15, 1, 53, "Q")
    put(g, 160, 44, [".OOOO.", "OYYYYO", "OWYYWO", ".OOOO.", "..OO..", "..OM..", "..OM..",
                     "..OM..", "..OM..", "..OM..", "..OM..", "..OM..", ".OOOO.", ".OMMO."])
    for x in range(151, 176):
        g[68][x] = "O"
    # 현관문(왼쪽): 문틀 + 나무문 + 패널 + 손잡이 + 렌즈
    box(g, 10, 10, 38, 59, "L")
    box(g, 13, 13, 32, 55, "T")
    rect(g, 42, 14, 2, 53, "t")
    box(g, 17, 18, 24, 18, "T")
    box(g, 17, 40, 24, 22, "T")
    rect(g, 18, 19, 1, 16, "W")
    rect(g, 18, 41, 1, 20, "W")
    rect(g, 39, 19, 1, 16, "t")
    rect(g, 39, 41, 1, 20, "t")
    put(g, 27, 15, ["OO", "OD"])            # 문 렌즈
    put(g, 36, 34, ["OOOOO", "OYYYO", "OOOYO", "..OOO"])  # 손잡이(노랑)
    # 전등 스위치
    box(g, 54, 34, 5, 7, "W")
    g[36][56] = "M"
    g[37][56] = "M"
    # 신발장(문 오른쪽) + 위 소품(화분·열쇠 접시)
    box(g, 62, 44, 40, 25, "T")
    rect(g, 63, 45, 38, 2, "W")
    rect(g, 63, 47, 38, 1, "O")
    rect(g, 81, 48, 1, 20, "O")
    for x in (77, 85):
        rect(g, x, 54, 1, 4, "Y")
    rect(g, 98, 48, 3, 20, "t")
    put(g, 66, 29, ["...OOO.....", "..OGGGO.OO.", ".OGGgGGOGGO", "OGGGGGgGGgO", "OgGGGGGGggO",
                    ".OgggGgggO.", "..OOOOOOO..", "...OWWWO...", "...OLLLO...", "...OLLLO...",
                    "...OLLLO...", "...OLLLO...", "...OOOOO..."])
    put(g, 86, 39, ["..OOOOOOOO", ".OLLYLLLLO", "OLLLLLLCCLO", ".OOOOOOOOO"])
    # 액자(웃는 해, 글자 없음)
    box(g, 108, 14, 22, 16, "T")
    box(g, 110, 16, 18, 12, "C")
    rect(g, 111, 24, 16, 3, "G")
    put(g, 114, 17, [".YYY.", "YYDYD", "YYYYY", "YDDDY", ".YYY."])
    # 옷걸이(재킷·가방)
    rect(g, 108, 34, 34, 2, "t")
    rect(g, 108, 33, 34, 1, "O")
    rect(g, 108, 36, 34, 1, "O")
    for x in (114, 132):
        put(g, x, 36, ["O", "O"])
    put(g, 109, 38, ["...OOOOOO...", "..OBBOObBO..", ".OBBBOObBBO.", ".OBBBObbBBO.", "OBBBBObbBBBO",
                     "OBBBBObbBBBO", "OBBBBObbBBBO", "OBBBBOYbBBBO", "OBBBBObbBBBO", "OBBBBObbBBBO",
                     "OBBBOOOObBBO", "OOOO....OOOO"])
    put(g, 128, 38, ["..OOOO..", ".O....O.", "O......O", "OOOOOOOO", "OGGGGGGO", "OGGWGGgO",
                     "OGGGGGgO", "OGGGGGgO", "OgggggGO", "OOOOOOOO"])
    # 바닥: 왼쪽 현관 타일(낮음) + 오른쪽 마루(한 단 높음)
    rect(g, 0, 69, 58, 27, "L")
    for y in range(69, 96):
        for x in range(0, 58):
            if (y - 69) % 9 == 8 or x % 12 == 11:
                g[y][x] = "M"
    rect(g, 58, 69, 118, 27, "T")
    for y in range(69, 96):
        for x in range(58, W):
            if (y - 69) % 6 == 5:
                g[y][x] = "t"
            elif x == 58 + ((y - 69) // 6 * 23 + 30) % 118 and x > 60:
                g[y][x] = "t"
    rect(g, 58, 69, 2, 27, "O")              # 마루 턱(단차)
    rect(g, 56, 69, 2, 27, "M")
    # 현관 신발 두 켤레
    put(g, 14, 84, [".OOOO.OOOO", "ODDDDOODDDDO", "OOOOOOOOOOOO"][:1] + ["OODDDOODDDO.", "OOOOOOOOOOO."])
    put(g, 34, 78, [".OOOO..OOOO.", "OCCWCOOCCWCO", "OWWWWOOWWWWO", "OOOOOOOOOOOO"])
    # 마루 깔개(하늘 줄무늬)
    box(g, 104, 82, 52, 10, "C")
    for x in range(106, 155, 6):
        rect(g, x, 83, 2, 8, "W")
    rect(g, 105, 90, 50, 1, "c")
    return rows_of(g)


# ---------------------------------------------------------------- 밤 거리 창 불빛(겹침) 176x96
def street_lights():
    g = blank(176, 96)

    def lit(x, y):        # 회사 창(box 11x9, 창살 x+5 유지)
        for j in range(1, 8):
            for i in range(1, 10):
                if i == 5:
                    continue
                g[y + j][x + i] = "T" if j == 7 else "Y"
        g[y + 1][x + 1] = "W"
    for (x, y) in ((5, 12), (33, 12), (19, 24), (47, 24), (5, 36), (33, 36), (47, 36)):
        lit(x, y)
    for y in (34, 42):    # 먼 건물(가운데 틈) 작은 창
        rect(g, 75, y, 3, 4, "Y")
    rect(g, 82, 26, 3, 4, "Y")
    for (x, y) in ((140, 20), (158, 20), (140, 47), (158, 47)):
        rect(g, x, y, 5, 5, "Y")
        g[y][x] = "W"
    for x in (6, 56):     # 1층 창
        rect(g, x + 1, 52, (10 if x == 6 else 7), 8, "Y")
        g[52][x + 1] = "W"
    rect(g, 23, 51, 13, 12, "Y")             # 회사 유리문(로비 불빛)
    rect(g, 38, 51, 13, 12, "Y")
    rect(g, 33, 56, 2, 3, "M")
    rect(g, 39, 56, 2, 3, "M")
    rect(g, 120, 49, 9, 14, "Y")             # 가게 문 불빛
    rect(g, 127, 55, 1, 3, "M")
    for x, y in ((165, 19), (168, 20), (172, 20), (175, 19), (170, 22)):   # 가로등 불빛 점
        g[y][x] = "Y"
    return rows_of(g)


# ---------------------------------------------------------------- 버스 출발 32x24(옆모습, 오른쪽으로)
def bus(f):
    g = blank(32, 24)
    up = 1 if f else 0
    y0 = 4 - up
    box(g, 4, y0, 27, 15, "C")               # 차체
    rect(g, 5, y0 + 1, 25, 1, "W")
    rect(g, 5, y0 + 10, 25, 3, "c")
    rect(g, 5, y0 + 13, 25, 1, "L")
    for x in range(6, 22, 5):                # 옆 창 3칸
        box(g, x, y0 + 3, 5, 6, "L")
        g[y0 + 4][x + 1] = "W"
    box(g, 21, y0 + 3, 4, 11, "M")           # 문
    rect(g, 22, y0 + 4, 2, 4, "L")
    box(g, 25, y0 + 2, 6, 8, "L")            # 앞유리
    g[y0 + 3][26] = "W"
    g[y0 + 4][27] = "W"
    box(g, 9, y0 - 2 if y0 >= 2 else 0, 9, 3, "W")   # 빈 노선판(글자 없음)
    put(g, 29, y0 + 11, ["YO"])              # 전조등
    # 바퀴(구르는 표시: 프레임마다 바퀴살 위치 다름)
    for wx in (7, 22):
        put(g, wx, 16, [".OOOO.", "ODDDDO", "ODMMDO", "ODMMDO", "ODDDDO", ".OOOO."])
        if f:
            g[18][wx + 1] = "M"
            g[19][wx + 4] = "M"
        else:
            g[17][wx + 2] = "M"
            g[20][wx + 3] = "M"
    # 배기 김(흰 구름, 어둡지 않게) + 속도선
    if f == 0:
        put(g, 0, 13, [".OO.", "OWWO", "OLWO", ".OO."])
    else:
        put(g, 0, 9, [".OOO", "OWWW", "OWLW", ".OOO"])
        put(g, 0, 15, ["OO", "WO", "OO"])
        for y in (6, 10):
            rect(g, 0, y, 3, 1, "M")
    return rows_of(g)


SNACK_BAG = [
    "................",
    "....OO....OO....",
    "...O..O..O..O...",
    "...O..O..O..O...",
    "...OO.OOOO.OO...",
    "..OTOOTTTOOOTO..",
    "..OWOTTtTTOLWO..",
    ".OWWOOOOOOOWWWO.",
    ".OWWWWWWWWWWLWO.",
    ".OWLWWWWWWWWLWO.",
    ".OWWWWWYYWWWLWO.",
    ".OWWWWYWWYWWLWO.",
    ".OWWWWWYYWWWLLO.",
    ".OWWWWWWWWWWLLO.",
    "..OLLLLLLLLLLO..",
    "...OOOOOOOOOO...",
]


def flash_beam():
    g = blank(32, 16)
    put(g, 0, 5, ["OOOOOO", "OMDDDOO", "OMDDDOY", "OOOOOO"])   # 손전등 몸통 + 렌즈(노랑)
    g[5][6] = "O"
    g[8][6] = "O"
    for x in range(7, 32):                   # 쐐기 빛: 위·아래 가장자리 노랑, 안쪽 투명
        t = (x - 7) / 24.0
        yt = int(round(6 - t * 6))
        yb = int(round(9 + t * 6))
        g[yt][x] = "Y"
        g[yb][x] = "Y"
        if x == 31:
            for y in range(yt, yb + 1):
                g[y][x] = "Y"
    for x in range(9, 29, 3):                # 가운데 빛줄기(점선)
        g[7][x] = "Y"
        g[8][x + 1] = "Y"
    for x, y in ((14, 5), (20, 10), (25, 4), (27, 12), (22, 6)):  # 반짝
        g[y][x] = "W"
    return rows_of(g)


# ---------------------------------------------------------------- 포즈(16x24)
def close_side(g, side):
    """정면 바디의 한쪽 팔(16x20 원본 13~14행 → 24 기준 17~18행)을 지워 몸통 외곽으로 닫는다."""
    far, edge, inner = ((0, 1, 2, 3), 4, 5) if side == "L" else ((12, 13, 14, 15), 11, 10)
    for yy in (17, 18):
        for x in far:
            if g[yy][x] not in "H":
                g[yy][x] = "."
        g[yy][edge] = "O"
        if g[yy][inner] == "S":
            g[yy][inner] = "p"


# 손 흔들기: 왼팔(화면 왼쪽)을 머리 위로, 손바닥 펴서 + 흔들림 표시
WAVE_ARM = [
    ".OOO...",
    "OSSSO.M",
    "OSSSO.M",
    "OSSsO..",
    ".OSO.M.",
    ".OPO...",
    ".OPO...",
    ".OPO...",
    ".OPO...",
    ".OPO...",
    ".OPO...",
    ".OPO...",
    ".OPO...",
    ".OPO...",
    ".OPPO..",
    "..OPO..",
]

# 하이파이브: 오른팔(화면 오른쪽)을 머리 옆으로 올려 손바닥 펴서 + 노랑 '짝' 별
HIGH5_ARM = [
    "Y...Y.Y",
    ".Y.Y..Y",
    "..OOOO.",
    ".OSSSSO",
    ".OSSSSO",
    ".OsSSSO",
    "..OSSO.",
    "...OPO.",
    "...OPO.",
    "...OPO.",
    "...OPO.",
    "...OPO.",
    "...OPO.",
    "...OPO.",
    "..OPPO.",
    "..OPO..",
]


def wave(base):
    g = tall(base, 4)
    close_side(g, "L")
    put(g, 0, 0, WAVE_ARM)
    # 웃는 입
    g[13][7] = "O"
    g[13][8] = "O"
    return rows_of(g)


def high5(base):
    g = tall(base, 4)
    close_side(g, "R")
    put(g, 9, 0, HIGH5_ARM)
    g[13][7] = "O"   # 웃는 입
    g[13][8] = "O"
    return rows_of(g)


CUP = ["OLLO", "OWWO", "OTtO", ".OO."]


def cup(base, n):
    g = tall(base, 4)
    for yy in range(15, 20):                 # 양옆 소품 팔 지우고 몸통 외곽 닫기(T-313 clap 과 같음)
        for x in list(range(0, 4)) + list(range(12, 16)):
            if g[yy][x] != "H":
                g[yy][x] = "."
        for x in (4, 11):
            if g[yy][x] in "S":
                g[yy][x] = "O"
    if n == 0:   # 두 손으로 컵을 가슴 앞에 듦
        put(g, 3, 15, ["OPPOLLOPPO", "OPPOWWOPPO", "OPOSTtSOPO", ".OOOOOOOO."])
        put(g, 9, 12, ["W", "L"])          # 김
    else:        # 오른팔을 뻗어 컵 건넴 + 김 + 노랑 반짝
        put(g, 3, 15, ["OO", "OPO", ".OO"])
        put(g, 10, 14, ["..OOO.", ".OPPSO", "OPPOSO", "OOO.O."])
        put(g, 12, 10, CUP)
        put(g, 13, 7, ["W.", ".L", "W."])
        put(g, 10, 6, ["Y"])
        put(g, 15, 9, ["Y"])
    return rows_of(g)


def main():
    write("zz-t344-home.json", {
        "name": "zz-t344-home", "prefix": "cine", "group": "ui", "lean": True, "size": [176, 96],
        "note": NOTE + "집 현관(정면 무대식, 찝찝 칼퇴 '아 그거' 원안). 천장 등·현관문(나무, 노랑 손잡이)·신발장(화분·열쇠 접시)·웃는 해 액자·옷걸이(재킷·가방)·거실 통로 스탠드. 바닥: 왼쪽 현관 타일 x0~57(한 단 낮음), 마루 x60~175. 인물 발밑 권장 y 74~90. 하늘 없음(전부 칠함), 밤 덮개는 코드 ≤ 0.3",
        "frames": [{"name": "bg_home", "rows": home()}]})
    write("zz-t344-lights.json", {
        "name": "zz-t344-lights", "prefix": "cine", "group": "ui", "lean": True, "size": [176, 96],
        "note": NOTE + "밤 거리 창 불빛 겹침. cine/bg_street 와 같은 크기·같은 좌표(원점 0,0)에 얹음. 배경은 밤 tint, 이 겹침은 tint 없이(노랑 창이 켜진 것처럼). 회사 창 7/12·로비 유리문·먼 건물 창·가게 문·가로등 불빛 점. 나머지는 투명",
        "frames": [{"name": "bg_street_lights", "rows": street_lights()}]})
    write("zz-t344-bus.json", {
        "name": "zz-t344-bus", "prefix": "cine/bg_transit", "group": "ui", "lean": True, "size": [32, 24],
        "origin": [0.5, 1],
        "note": NOTE + "버스 출발(옆모습, 오른쪽 진행). 0 = 출발(배기 김 작게), 1 = 1px 들썩 + 김 커짐 + 속도선, 바퀴살 위치 교대. 노선판 빈칸. 왼쪽 진행은 flipX. 이동은 코드가 x 보간. anim 4fps(2Hz) 반복",
        "anims": [{"key": "bus_go", "frames": ["bus_go_0", "bus_go_1"], "frameRate": 4, "repeat": -1}],
        "frames": [{"name": "bus_go_%d" % i, "rows": bus(i)} for i in (0, 1)]})
    write("zz-t344-prop.json", {
        "name": "zz-t344-prop", "prefix": "cine/prop", "group": "ui", "lean": True, "size": [16, 16],
        "origin": [0.5, 1],
        "note": NOTE + "야식 봉지: 흰 비닐봉지(손잡이 묶음) + 위로 보이는 포장 용기 뚜껑, 노랑 동그라미 스티커(글자 없음)",
        "frames": [{"name": "snack_bag", "rows": SNACK_BAG}]})
    write("zz-t344-beam.json", {
        "name": "zz-t344-beam", "prefix": "cine/prop", "group": "ui", "lean": True, "size": [32, 16],
        "origin": [0, 0.5],
        "note": NOTE + "경비 손전등 빛: 손전등(왼쪽, 노랑 렌즈) + 오른쪽으로 퍼지는 노랑 테두리 쐐기 빛(안쪽 투명, 점선 빛줄기·흰 반짝). 원점 = 손전등 뒤 끝 가운데(경비 손 위치). 왼쪽 비춤은 flipX. 면 채움 빛이 필요하면 overlay.cone_guard(코드)와 겹쳐 씀",
        "frames": [{"name": "flash_beam", "rows": flash_beam()}]})

    leg, by = load_chars()
    for p in ("player", "player_m", "player_f"):
        f = by[p + "/idle_down"]
        base = f["rows"]
        write("zz-t344-pose-%s.json" % p.replace("_", "-"), {
            "name": "zz-t344-pose-" + p, "prefix": p, "group": "character", "lean": True, "size": [16, 24],
            "origin": [0.5, 1],
            "note": NOTE + "결과 포즈(정면, 16x24, 발밑 = idle_down). wave = 왼팔(화면 왼쪽) 머리 위로 손 흔들기 + 흔들림 표시, 웃는 입. high5 = 오른팔을 머리 옆으로 뻗어 하이파이브 + 노랑 '짝' 별, 눈 질끈. 상대가 왼쪽이면 flipX. " + p + "/idle_down 에서 생성(swap 구움)",
            "anims": [{"key": "wave", "frames": ["wave"], "frameRate": 1, "repeat": 0},
                      {"key": "high5", "frames": ["high5"], "frameRate": 1, "repeat": 0}],
            "frames": [{"name": "wave", "rows": bake(wave(base), leg, f["swap"])},
                       {"name": "high5", "rows": bake(high5(base), leg, f["swap"])}]})
    for p in ("accomplice", "accomplice_m", "accomplice_f"):
        f = by[p + "/idle_down"]
        write("zz-t344-cup-%s.json" % p.replace("_", "-"), {
            "name": "zz-t344-cup-" + p, "prefix": p, "group": "npc", "lean": True, "size": [16, 24],
            "origin": [0.5, 1],
            "note": NOTE + "컵 건네기(정면, 16x24). cup_0 = 두 손으로 컵(prop/cafe_cup 축소형)을 가슴 앞에 듦, cup_1 = 오른팔(화면 오른쪽) 뻗어 건넴 + 김 + 노랑 반짝. 받는 사람이 왼쪽이면 flipX. anim 3fps 0→1 한 번. " + p + "/idle_down 에서 생성",
            "anims": [{"key": "cup", "frames": ["cup_0", "cup_1"], "frameRate": 3, "repeat": 0}],
            "frames": [{"name": n, "rows": bake(cup(f["rows"], i), leg, f["swap"])} for i, n in enumerate(("cup_0", "cup_1"))]})


if __name__ == "__main__":
    main()
