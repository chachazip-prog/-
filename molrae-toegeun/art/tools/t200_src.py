#!/usr/bin/env python3
"""T-200 원본 생성(결정적, 다시 돌려도 같은 파일). 재미 1차(D-168, design/fun-review.md §4 F1·F2·F3·F5).

  python3 art/tools/t200_src.py

쓰는 파일(art/src/sprites/):
  t200-sweat.json     fx/sweat/drop_0·1·2 + anim fx/sweat/drop                 24x24, 원점 (0.5, 1)  플레이어 땀방울 겹침(남녀 공통)
  t200-huh.json       fx/huh_0·1·2 + anim fx/huh                               12x12, 원점 (0.5, 1)  상사 머리 위 '?' 갸웃
  t200-stamp.json     ui/safe_stamp                                            72x28                 '세이프!' 도장 판(글자는 코드)
  t200-check.json     ui/safe_check                                            24x24                 글자 없는 세이프 체크 도장
  t200-burst.json     fx/safe_burst_0·1·2 + anim fx/safe_burst                 96x44                 도장 튀는 효과(도장과 같은 중심)
  t200-title-r.json   ui/title_ribbon[_locked]                                 88x20                 칭호 배지 틀 1: 리본
  t200-title-c.json   ui/title_card[_locked]                                   80x24                 칭호 배지 틀 2: 사원증 카드
  t200-title-p.json   ui/title_plate[_locked]                                  80x22                 칭호 배지 틀 3: 책상 명패
  t200-aicon.json     ui/action_icon/sneak_out                                 16x16                 '슬쩍 퇴근' 행동 버튼 아이콘
  t200-headicon.json  fx/head_icon/sneak_out                                   8x8                   같은 그림 머리 위 축소판
빨강(point) 없음. 글자·로고 없음. 반투명 없음. 표준 라이브러리만.
"""
import json
import os
import sys

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ART, "tools"))
from t178_src import blank, rows_of, grid_of, cells, ring, put, recolor, flip, box  # noqa: E402

SPR = os.path.join(ART, "src", "sprites")
NOTE = "T-200(D-168, design/fun-review.md §4). 원본 생성: art/tools/t200_src.py. 빨강·글자·로고·반투명 없음. "


def rrect(x0, y0, x1, y1, r):
    """칸 포함 범위 둥근 사각형(모서리 r칸을 깎음)."""
    def f(x, y):
        cx, cy = x - 0.5, y - 0.5
        if not (x0 <= cx <= x1 and y0 <= cy <= y1):
            return False
        dx = max(x0 + r - cx, 0, cx - (x1 - r))
        dy = max(y0 + r - cy, 0, cy - (y1 - r))
        return dx + dy <= r
    return f


def hsh(x, y, seed=0):
    """결정적 의사 난수(0~99)."""
    v = (x * 73856093) ^ (y * 19349663) ^ (seed * 83492791)
    return (v ^ (v >> 13)) % 100


# ------------------------------------------------------------------ 1. 땀방울 겹침 24x24 (플레이어 16x20 과 원점 (0.5, 1) 공유)
# 플레이어 칸 (px, py) = 프레임 (px + 4, py + 4). 머리 오른쪽 바깥(플레이어 x 15~ ) 에 그려 머리·머리카락 픽셀을 가리지 않음.

SWEAT = {
    "drop_0": (6, [  # 뿅: 작은 방울이 머리 옆에 맺힘
        "..O..",
        ".OCO.",
        ".OWO.",
        "..O..",
    ]),
    "drop_1": (5, [  # 맺힌 방울(흰 반사 + 아래 그림자)
        "..O..",
        ".OCO.",
        "OWCCO",
        "OWCcO",
        "OCCcO",
        ".OOO.",
    ]),
    "drop_2": (7, [  # 2px 흘러내림 + 위에 남은 물기 한 점
        "..O..",
        ".OCO.",
        ".OCO.",
        "OWCCO",
        "OCCcO",
        ".OOO.",
    ]),
}


def sweat(name):
    g = blank(24, 24)
    y0, rows = SWEAT[name]
    for dy, r in enumerate(rows):
        for dx, ch in enumerate(r):
            if ch != ".":
                g[y0 + dy][19 + dx] = ch
    if name == "drop_2":
        g[5][21] = "C"  # 방울이 지나간 자리 물기
    return rows_of(g)


# ------------------------------------------------------------------ 2. 상사 머리 위 '?' 갸웃 12x12 (ui/suspect 와 같은 크기·원점)
# 의심 '?'(ui/suspect)는 노랑 말풍선 + 흰 글자. 갸웃은 흰 생각 풍선(꼬리 대신 점) + 남색 '?'가 좌우로 기울어짐 → 색·모양 모두 다름.

HUH_BUBBLE = [
    "..OOOOOOOO..",
    ".OWWWWWWWWO.",
    "OWWWWWWWWWWO",
    "OWWWWWWWWWWO",
    "OWWWWWWWWWWO",
    "OWWWWWWWWWWO",
    "OWWWWWWWWWLO",
    ".OWWWWWWWLLO",
    "..OOOOOOOOO.",
    "............",
    "...OO.......",
    "...OO.......",
]
Q_MARK = [  # 5x6 굵은 '?' (기호, 글자 아님 — 기존 ui/suspect 와 같은 기호). 2px 획이라 실기기 배율에서 '!'와 안 헷갈림
    ".OOO.",
    "OO.OO",
    "...OO",
    "..OO.",
    ".....",
    "..OO.",
]


def huh(tilt):
    """tilt -1 = 왼쪽으로 갸웃(윗부분 왼쪽으로 1칸), 0 = 똑바로, +1 = 오른쪽."""
    g = grid_of(HUH_BUBBLE)
    shear = {0: tilt, 1: tilt, 2: 0, 3: 0, 4: 0, 5: 0}
    if tilt:
        shear = {0: tilt, 1: tilt, 2: tilt, 3: 0, 4: 0, 5: 0}
    for dy, r in enumerate(Q_MARK):
        for dx, ch in enumerate(r):
            if ch == "O":
                g[1 + dy][3 + dx + shear[dy]] = "O"
    return rows_of(g)


# ------------------------------------------------------------------ 3. '세이프!' 도장 판 72x28 · 체크 도장 24x24

STAMP_W, STAMP_H = 72, 28


def safe_stamp():
    W, H = STAMP_W, STAMP_H
    g = blank(W, H)
    outer = cells(W, H, rrect(1, 1, W - 2, H - 2, 4))
    for (x, y) in ring(outer, W, H):
        g[y][x] = "O"
    ink = outer - cells(W, H, rrect(3, 3, W - 4, H - 4, 3))   # 바깥 잉크 테 2px
    face = cells(W, H, rrect(3, 3, W - 4, H - 4, 3))
    inner = cells(W, H, rrect(5, 5, W - 6, H - 6, 2)) - cells(W, H, rrect(6, 6, W - 7, H - 7, 1))  # 안쪽 가는 테 1px
    for (x, y) in face:
        g[y][x] = "W"
    for (x, y) in ink:
        g[y][x] = "G"
        if hsh(x, y, 1) < 7:
            g[y][x] = "W"  # 잉크 긁힘(도장 질감)
    for (x, y) in inner:
        g[y][x] = "G" if hsh(x, y, 2) >= 10 else "W"
    # 아래·오른쪽 잉크 짙은 쪽(눌린 자국)
    for (x, y) in ink:
        if g[y][x] == "G" and (y >= H - 4 or x >= W - 4) and hsh(x, y, 3) < 45:
            g[y][x] = "g"
    # 양옆 별 2개(노랑, 5x5) — 글자 영역 밖
    star = [".Y.", "YWY", ".Y."]
    big = ["..O..", ".OYO.", "OYWYO", ".OYO.", "..O.."]
    for sx in (7, W - 12):
        for dy, r in enumerate(big):
            for dx, ch in enumerate(r):
                if ch != ".":
                    g[11 + dy][sx + dx] = ch
    del star
    return rows_of(g)


def safe_check():
    W = H = 24
    g = blank(W, H)
    disk = cells(W, H, lambda x, y: (x - 12) ** 2 + (y - 12) ** 2 <= 11 * 11)
    for (x, y) in ring(disk, W, H):
        g[y][x] = "O"
    face = cells(W, H, lambda x, y: (x - 12) ** 2 + (y - 12) ** 2 <= 9 * 9)
    inner = cells(W, H, lambda x, y: (x - 12) ** 2 + (y - 12) ** 2 <= 7.6 * 7.6) - \
        cells(W, H, lambda x, y: (x - 12) ** 2 + (y - 12) ** 2 <= 6.6 * 6.6)
    for (x, y) in disk:
        g[y][x] = "G" if hsh(x, y, 4) >= 8 else "W"
        if (x + y) >= 30 and hsh(x, y, 5) < 50:
            g[y][x] = "g"
    for (x, y) in face:
        g[y][x] = "W"
    for (x, y) in inner:
        g[y][x] = "G" if hsh(x, y, 6) >= 12 else "W"
    # 굵은 체크(초록 2px + 남색 외곽)
    chk = set()
    for i in range(4):
        chk |= {(7 + i, 11 + i), (7 + i, 12 + i)}
    for i in range(7):
        chk |= {(10 + i, 14 - i), (11 + i, 14 - i)}
    for (x, y) in ring(chk, W, H):
        if (x, y) in face:
            g[y][x] = "O"
    for (x, y) in chk:
        g[y][x] = "g"
    return rows_of(g)


# ------------------------------------------------------------------ 4. 튀는 효과 96x44 (도장 72x28 을 가운데 (12, 8)에 두는 크기)

BURST_W, BURST_H = 96, 44
SPARK = ["..O..", ".OYO.", "OYWYO", ".OYO.", "..O.."]
SPARK_S = [".O.", "OYO", ".O."]


def burst(phase):
    W, H = BURST_W, BURST_H
    g = blank(W, H)
    cx, cy = W / 2.0, H / 2.0
    # 8방향 충격선(남색 1px). 판 가장자리(가로 36, 세로 14)에서 시작해 phase 마다 바깥으로
    dirs = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, -1), (-1, 1), (1, 1),
            (-1, -0.45), (1, -0.45), (-1, 0.45), (1, 0.45)]
    start = [1, 4, 8][phase]
    ln = [5, 5, 3][phase]
    for (dx, dy) in dirs:
        # 판 가장자리 교점
        tx = 36.5 / abs(dx) if dx else 1e9
        ty = 14.5 / abs(dy) if dy else 1e9
        t0 = min(tx, ty)
        n = (dx * dx + dy * dy) ** 0.5
        for k in range(ln):
            t = t0 + (start + k) / n
            x, y = int(round(cx + dx * t - 0.5)), int(round(cy + dy * t - 0.5))
            if 0 <= x < W and 0 <= y < H:
                g[y][x] = "O"
    # 반짝이(노랑) — phase 1·2
    sp = {1: [(4, 2, SPARK_S), (W - 8, 3, SPARK), (2, H - 9, SPARK), (W - 6, H - 6, SPARK_S)],
          2: [(0, 0, SPARK), (W - 5, 0, SPARK_S), (1, H - 4, SPARK_S), (W - 5, H - 5, SPARK)]}.get(phase, [])
    for (x0, y0, pat) in sp:
        for dy, r in enumerate(pat):
            for dx, ch in enumerate(r):
                if ch != "." and 0 <= x0 + dx < W and 0 <= y0 + dy < H:
                    g[y0 + dy][x0 + dx] = ch
    # 잉크 튐(초록 점) — phase 0·1
    drops = {0: [(10, 6), (85, 7), (9, 36), (86, 35), (30, 4), (66, 39)],
             1: [(6, 13), (89, 14), (7, 30), (88, 29), (24, 1), (72, 42)]}.get(phase, [])
    for (x, y) in drops:
        g[y][x] = "G"
    return rows_of(g)


# ------------------------------------------------------------------ 5. 칭호 배지 틀 3종 (+ 도감 잠김 회색)

LOCK = {"Y": "L", "T": "M", "t": "D", "C": "M", "c": "D", "G": "M", "g": "D", "W": "L", "q": "M", "Q": "L"}


def title_ribbon():
    """리본 띠 88x20: 노랑 띠(위 흰 반사·아래 황갈 그림자) + 양끝 접힌 꼬리(황갈, 제비꼬리 홈). 글자 영역 (14, 4) 60x9."""
    W, H = 88, 20
    g = blank(W, H)
    tailL = cells(W, H, box(0, 5, 10, 17)) - cells(W, H, lambda x, y: x - 0.5 <= 3 - abs(y - 11.5) * 0.9)
    tailR = {(W - 1 - x, y) for (x, y) in tailL}
    for m in (tailL, tailR):
        for (x, y) in ring(m, W, H):
            g[y][x] = "O"
        for (x, y) in m:
            g[y][x] = "T"
            if y >= 15:
                g[y][x] = "t"
    # 접힘 그림자(띠 아래 꼬리 안쪽 삼각)
    for (x, y) in [(7, 15), (8, 15), (9, 15), (8, 16), (9, 16), (9, 17)]:
        g[y][x] = "t"
        g[y][W - 1 - x] = "t"
    band = cells(W, H, box(7, 1, W - 8, 14))
    for (x, y) in ring(band, W, H):
        g[y][x] = "O"
    for (x, y) in band:
        g[y][x] = "Y"
        if y == 2:
            g[y][x] = "W"
        if y == 14:
            g[y][x] = "T"
    # 양끝 작은 별 점(장식)
    for sx in (9, W - 12):
        for (dx, dy, ch) in [(1, 6, "O"), (0, 7, "O"), (1, 7, "W"), (2, 7, "O"), (1, 8, "O")]:
            g[dy][sx + dx] = ch
    return rows_of(g)


def title_card():
    """사원증 카드 80x24: 위 가운데 금속 집게 + 흰 카드 + 왼쪽 하늘색 칸(노랑 별). 글자 영역 (22, 8) 52x12."""
    W, H = 80, 24
    g = blank(W, H)
    card = cells(W, H, rrect(1, 4, W - 2, H - 2, 2))
    for (x, y) in ring(card, W, H):
        g[y][x] = "O"
    for (x, y) in card:
        g[y][x] = "W"
        if y >= H - 3:
            g[y][x] = "L"  # 아래 두께
    band = cells(W, H, rrect(2, 5, 17, H - 4, 1))
    for (x, y) in band:
        g[y][x] = "C" if y < H - 6 else "c"
    for y in range(5, H - 3):
        g[y][18] = "O"
    star = ["....O....", "...OYO...", "OOOOYOOOO", ".OYYWYYO.", "..OYYYO..", ".OYOOOYO.", ".OO...OO."]
    for dy, r in enumerate(star):
        for dx, ch in enumerate(r):
            if ch != ".":
                g[8 + dy][5 + dx] = ch
    # 집게(줄 끼우는 고리): 회색 금속 + 구멍
    clip = ["..OOOOOOOO..", ".OMLLLLLLMO.", ".OMOOOOOOMO.", "OOMMMMMMMMOO", "OMMMMMMMMMMO"]
    for dy, r in enumerate(clip):
        for dx, ch in enumerate(r):
            if ch != ".":
                g[dy][34 + dx] = ch
    return rows_of(g)


def title_plate():
    """책상 명패 80x22: 나무 받침(윗면 밝게) + 흰 글자판(연회색 테). 글자 영역 (10, 7) 60x10."""
    W, H = 80, 22
    g = blank(W, H)
    body = cells(W, H, lambda x, y: (1 <= y - 0.5 <= H - 3) and
                 (1 + max(0, 4 - (y - 0.5)) * 0.5 <= x - 0.5 <= W - 2 - max(0, 4 - (y - 0.5)) * 0.5))
    for (x, y) in ring(body, W, H):
        g[y][x] = "O"
    for (x, y) in body:
        g[y][x] = "T"
        if y <= 3:
            g[y][x] = "W" if y == 1 else "Q"  # 윗면 비침
        if y == 4:
            g[y][x] = "t"
        if y >= H - 4:
            g[y][x] = "t"
    panel = cells(W, H, box(6, 6, W - 7, H - 6))
    for (x, y) in ring(panel, W, H):
        g[y][x] = "t"
    for (x, y) in panel:
        g[y][x] = "W"
    for x in range(7, W - 7):  # 글자판 위 그림자 1px
        g[6][x] = "L"
    # 나사 두 개
    for x in (3, W - 4):
        g[11][x] = "t"
    # 바닥 그림자 다리
    for x in range(2, W - 2):
        g[H - 1][x] = "O"
    return rows_of(g)


# ------------------------------------------------------------------ 6. '슬쩍 퇴근' 아이콘 16x16 · 머리 위 8x8
# 서류 가방(기존 pack 과 같은 황갈·노랑 잠금쇠) + 왼쪽 초록 속도선(출구 = 초록) = '가방 들고 살금 나감'. pack(가방만)·exit(문 + 화살표)와 실루엣이 다름.

SNEAK16 = [
    "................",
    "................",
    "................",
    "................",
    ".........OOOO...",
    "........OO..OO..",
    "......OOOOOOOOOO",
    "GGGG.OTTTTTTTTTO",
    ".....OTTTTTTTTTO",
    "..GGGOttttYYtttO",
    ".....OTTTTOOTTTO",
    "GGGG.OTTTTTTTTTO",
    ".....OttttttttTO",
    "......OOOOOOOOO.",
    "................",
    "................",
]
SNEAK8 = [
    "....OO..",
    "...O..O.",
    "..OOOOOO",
    "GGOTTTTO",
    "..OtYYtO",
    "GGOTTTTO",
    "..OOOOOO",
    "........",
]


# ------------------------------------------------------------------ 쓰기

def write(fn, d):
    for f in d.get("frames", []):
        if "rows" in f and "size" in d:
            w, h = d["size"]
            assert len(f["rows"]) == h and all(len(r) == w for r in f["rows"]), (fn, f["name"],
                                                                                  [len(r) for r in f["rows"]])
    p = os.path.join(SPR, fn)
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("write", fn)


def main():
    write("t200-sweat.json", {
        "name": "t200-sweat", "prefix": "fx/sweat", "group": "ui", "lean": True, "size": [24, 24], "origin": [0.5, 1],
        "note": NOTE + "F1 버팀 땀방울 겹침(남녀 공통). 플레이어(16x20, 원점 (0.5, 1))와 같은 x·y 에 놓으면 플레이어 칸 (px, py) = 이 프레임 (px + 4, py + 4). 방울은 머리 오른쪽 바깥(플레이어 x 15 바로 옆, y 1~9)이라 머리·긴 머리 픽셀을 가리지 않음. 깊이 = 플레이어 + 0.5. 왼쪽을 볼 때는 flipX(원점 가운데라 위치 그대로). anim fx/sweat/drop 6fps 한 번 → 마지막 drop_2 유지 → 상사가 돌아가면 숨김",
        "frames": [{"name": n, "rows": sweat(n)} for n in ("drop_0", "drop_1", "drop_2")],
        "anims": [{"key": "drop", "frames": ["drop_0", "drop_1", "drop_2"], "frameRate": 6, "repeat": 0}]})
    write("t200-huh.json", {
        "name": "t200-huh", "prefix": "fx", "group": "ui", "lean": True, "size": [12, 12], "origin": [0.5, 1],
        "note": NOTE + "F1 상사 머리 위 '?' 갸웃(ui/suspect 와 같은 12x12·원점, 같은 머리 위 자리). 흰 생각 풍선 + 남색 '?' + 아래 점(꼬리 아님). huh_0 왼쪽으로 기울임, huh_1 똑바로, huh_2 오른쪽. 의심 '?'(노랑 판)와 색·모양이 달라 헷갈리지 않음. anim fx/huh 4fps: 1→0→1→2 반복(갸웃갸웃)",
        "frames": [{"name": "huh_0", "rows": huh(-1)}, {"name": "huh_1", "rows": huh(0)},
                   {"name": "huh_2", "rows": huh(1)}],
        "anims": [{"key": "huh", "frames": ["huh_1", "huh_0", "huh_1", "huh_2"], "frameRate": 4, "repeat": -1}]})
    write("t200-stamp.json", {
        "name": "t200-stamp", "prefix": "ui", "group": "ui", "lean": True, "size": [STAMP_W, STAMP_H],
        "note": NOTE + "F2 '세이프!' 도장 판(초록 잉크 이중 테 + 흰 면 + 양옆 노랑 별, 잉크 긁힘 결정적). 빨간 인주 대신 초록(D-025). 글자는 코드: 글자 영역 (16, 7) 40x14(가운데 (36, 14)), 권장 초록 진한색 g #169a4a 또는 남색 #16152b. '×2'도 같은 영역",
        "frames": [{"name": "safe_stamp", "rows": safe_stamp()}]})
    write("t200-check.json", {
        "name": "t200-check", "prefix": "ui", "group": "ui", "lean": True, "size": [24, 24],
        "note": NOTE + "F2 글자 없는 세이프 도장(초록 원 이중 테 + 굵은 체크). 작은 자리·글자 없이 쓸 때. 도감·하이라이트 줄 아이콘으로도 사용 가능",
        "frames": [{"name": "safe_check", "rows": safe_check()}]})
    write("t200-burst.json", {
        "name": "t200-burst", "prefix": "fx", "group": "ui", "lean": True, "size": [BURST_W, BURST_H],
        "note": NOTE + "F2 도장 튀는 효과. 도장(72x28)과 중심을 맞춰 놓음(도장 왼쪽 위 = 이 프레임 (12, 8)). 0 = 판 가장자리 바로 밖 충격선 + 잉크 튐, 1 = 선이 밖으로 + 노랑 반짝이, 2 = 짧은 선 + 바깥 반짝이. anim fx/safe_burst 12fps 한 번(0.25초) 뒤 숨김. 깜빡임 아님(접근성 1초 3회 규칙 무관)",
        "frames": [{"name": "safe_burst_%d" % i, "rows": burst(i)} for i in range(3)],
        "anims": [{"key": "safe_burst", "frames": ["safe_burst_0", "safe_burst_1", "safe_burst_2"],
                   "frameRate": 12, "repeat": 0}]})
    rib = title_ribbon()
    write("t200-title-r.json", {
        "name": "t200-title-r", "prefix": "ui", "group": "ui", "lean": True, "size": [88, 20],
        "note": NOTE + "F5 칭호 배지 틀 1: 리본(노랑 띠 + 황갈 제비꼬리). 글자 영역 (14, 4) 60x9(가운데 (44, 8)), 권장 글자색 남색. _locked = 도감 잠김 회색",
        "frames": [{"name": "title_ribbon", "rows": rib}, {"name": "title_ribbon_locked", "rows": recolor(rib, LOCK)}]})
    card = title_card()
    write("t200-title-c.json", {
        "name": "t200-title-c", "prefix": "ui", "group": "ui", "lean": True, "size": [80, 24],
        "note": NOTE + "F5 칭호 배지 틀 2: 사원증 카드(위 집게 + 왼쪽 하늘색 칸 노랑 별 + 흰 면, 사진·로고 없음). 글자 영역 (22, 8) 52x11(가운데 (48, 13)). _locked = 도감 잠김 회색",
        "frames": [{"name": "title_card", "rows": card}, {"name": "title_card_locked", "rows": recolor(card, LOCK)}]})
    plate = title_plate()
    write("t200-title-p.json", {
        "name": "t200-title-p", "prefix": "ui", "group": "ui", "lean": True, "size": [80, 22],
        "note": NOTE + "F5 칭호 배지 틀 3: 책상 명패(나무 받침 + 흰 글자판). 글자 영역 (8, 8) 64x9(가운데 (40, 12)). _locked = 도감 잠김 회색",
        "frames": [{"name": "title_plate", "rows": plate}, {"name": "title_plate_locked", "rows": recolor(plate, LOCK)}]})
    write("t200-aicon.json", {
        "name": "t200-aicon", "prefix": "ui/action_icon", "group": "ui", "lean": True, "size": [16, 16],
        "note": NOTE + "F3 '슬쩍 퇴근' 행동 버튼 아이콘(ui/action_icon/<name> 규칙, dpad.ts 가 a.icon = 'sneak_out' 로 찾음). 서류 가방 + 왼쪽 초록 속도선",
        "frames": [{"name": "sneak_out", "rows": SNEAK16}]})
    write("t200-headicon.json", {
        "name": "t200-headicon", "prefix": "fx/head_icon", "group": "ui", "lean": True, "size": [8, 8],
        "note": NOTE + "F3 '슬쩍 퇴근' 머리 위 8px(fx/head_icon/<name> 규칙). 16px 과 같은 그림 축소(직접 손질)",
        "frames": [{"name": "sneak_out", "rows": SNEAK8}]})


if __name__ == "__main__":
    main()
