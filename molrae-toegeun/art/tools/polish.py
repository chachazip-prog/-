"""T-460(D-298) 도트 다듬기. finish.py(가구·바닥·벽)와 bighead.py(머리)가 부른다.
빛은 항상 왼쪽 위에서 온다.
1. 외곽선에 색: 바깥 오른쪽·아래는 짙은 남보라, 왼쪽·위와 안쪽 선은 그 재질의 어두운 색
2. 덩어리 음영: 점 노이즈 대신 가닥·잎 단위로 5단 명암. 그늘은 남보라, 밝은 곳은 노란 기운
3. 바닥은 배경: 대비를 낮추고 이음매를 줄여 인물·가구가 앞으로 나오게
색 수: 시트 전체 256색 이하(넘으면 팔레트 PNG 가 안 돼 용량이 는다). mix 가 색을 8 단위로 묶고, 그래도 넘으면 pixelgen 이 드문 색부터 가까운 색으로 합친다
"""
import math

SOFT = (42, 33, 64, 255)
WARM = (255, 240, 200, 255)


def rgb(s):
    return s if isinstance(s, tuple) else (int(s[1:3], 16), int(s[3:5], 16), int(s[5:7], 16), 255)


def mix(a, b, t):
    a, b = rgb(a), rgb(b)
    return tuple(min(255, round((a[i] + (b[i] - a[i]) * t) / 8) * 8) for i in range(3)) + (255,)


# ── 머리카락 ──
def hair_tone(x, y, view, tones, seed=0):
    """정수리(가마)에서 퍼지는 가닥 단위 명암. tones = (깊은 그늘, 그늘, 바탕, 밝음, 윤기)"""
    cx = {"front": 11, "side": 9, "back": 12}[view]
    # 가닥: 정수리에서 아래로 벌어지는 세로 띠(폭 2~4)
    spread = .55 + min(y, 14) * .032
    k = int(math.floor((x - cx) / (spread * 3.1) + 20))
    j = (0, 1, -1, .5, -.5)[(k * 3 + seed) % 5]
    light = -(x - 12.5) * .06 - (y - 11) * .03 + j * .15 * min(1, y / 9)
    arc = 5 + abs(x - 9) * .26
    if 3 <= x <= 17 and arc <= y < arc + (2 if j >= 0 else 1) and k % 4 != 1:      # 고리 윤기(가닥마다 끊김)
        return tones[4] if x < 14 else tones[3]
    if y > 14 and (x - cx) / (spread * 3.1) % 1 < .3 and view != "front":           # 가닥 사이 골
        return tones[1] if light > -.2 else tones[0]
    return tones[0] if light < -.78 else tones[1] if light < -.42 else tones[2] if light < .4 else tones[3]


def hair_tones(base, hl, sd):
    return (mix(sd, SOFT, .22), rgb(sd), rgb(base), mix(base, hl, .5), rgb(hl))


# ── 식물: 잎을 뒤에서 앞으로 겹쳐 그림 ──
LEAFC = [rgb(c) for c in ("#14533f", "#1c6e47", "#2f9e5c", "#4fd07f", "#a8f0a0")]


# 넓은 잎 화분. o 윤곽 d 깊은 그늘 s 그늘 g 바탕 G 밝음 H 윤기
BUSH = {"tall": """......ooo.......
.ooo.oHGgo.ooo..
oHGGooHGgooGGgo.
oHGGgoHGgoGGggo.
.oGGgsoGgogggso.
..oGgsdgsdggsoo.
.oooogsdsdgsoGGo
oHGGGoodsdooGGgo
oGGGGggsdsgGGgso
.ogGgggsdsggggso
..ooggssdsgsssoo
.oGGooodsdoooGGo
oHGGGgodsdoGGggo
.ogggssdsdsgggso
..ooooooooooooo.""", "small": """..ooo..oo..
.oHGgooGgo.
oHGgsogGgso
oGGgsdgggso
.oogssdsoo.
...ooooo...
"""}


def bush(kind, x0, y1):
    """왼쪽 x0, 아랫줄 y1 에 맞춘 {(x,y): 색}"""
    ink = dict(zip("dsgGH", LEAFC), o=SOFT)
    rows = BUSH[kind].split()
    return {(x0 + x, y1 - len(rows) + 1 + y): ink[c] for y, r in enumerate(rows) for x, c in enumerate(r) if c != "."}


# ── 바닥 ──
def plank(joint_row):
    a, b, dk, hl, grain = (rgb(c) for c in ("#efdcb8", "#ead4ac", "#d6bd8e", "#f6e8cc", "#e2caa0"))

    def g(x, y):
        row, ry = y // 8, y % 8
        if ry == 7:
            return dk
        if joint_row == row and x == (11 if row else 4):
            return dk
        if ry == 0:
            return hl
        # 나뭇결: 판자마다 길게 이어지는 짧은 줄
        if (ry, row) in ((3, 0), (5, 1)) and (x + row * 5 + joint_row * 3) % 16 < 6:
            return grain
        if (ry, row) in ((5, 0), (2, 1)) and (x + row * 9 + joint_row * 7) % 16 in (9, 10, 11):
            return grain
        return b if row else a
    return g


def window(img, px, w, src):
    """창밖: 하늘 → 옅은 노을 기운 + 건물 실루엣"""
    sky = [rgb(c) for c in ("#5fb4ec", "#84cbf4", "#aee0f8", "#d4effa")]
    bld, bld2, lit = rgb("#7f9cc8"), rgb("#6684ae"), rgb("#fff0b4")
    tops = [5, 5, 7, 7, 7, 4, 4, 4, 6, 6, 8, 8, 5, 5, 5, 7]
    cells = [i for i, r in enumerate(src) if r in ("cool", "cool_sh")] + [i for i, r in enumerate(src) if r == "white" and px[i][3] and 1 < i % w < 14 and 2 < i // w < 8]
    if not cells:
        return
    top = min(i // w for i in cells)
    for i in cells:
        x, y = i % w, i // w
        d = y - top
        c = sky[min(3, d // 2 if d < 4 else 3)]
        if y >= tops[x] + 1:
            c = lit if (x * 3 + y * 5) % 7 == 0 else bld if x % 3 else bld2
        if (x + y) % 16 in (6, 7) and x < 7 or (x + y) % 16 in (13,) and x > 7:   # 유리 반사
            c = mix(c, "#ffffff", .6)
        px[i] = c


# ── 가구 공통: 안쪽 외곽선에 색, 위 테두리 빛, 오른쪽·아래 그늘 ──
def shade_object(img, src, skip=("point", "point2")):
    w, h, px = img.w, img.h, img.px
    old = list(px)
    inside = lambda x, y: 0 <= x < w and 0 <= y < h and old[y * w + x][3] > 0
    role = lambda x, y: src[y * w + x] if inside(x, y) else None
    line = lambda x, y: role(x, y) == "outline"
    for y in range(h):
        for x in range(w):
            i, r = y * w + x, role(x, y)
            if r is None or r in skip:
                continue
            if r == "outline":
                n4 = [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
                if not all(inside(*q) for q in n4):
                    # 바깥 선: 왼쪽·위만 살짝 밝게
                    if (not inside(x, y - 1) or not inside(x - 1, y)) and inside(x + 1, y) and inside(x, y + 1):
                        nb = next((old[(y + b) * w + x + a] for a, b in ((0, 1), (1, 0), (1, 1)) if inside(x + a, y + b) and not line(x + a, y + b)), None)
                        if nb:
                            px[i] = mix(SOFT, nb, .16)
                    continue
                nb = [old[b * w + a] for a, b in n4 if not line(a, b) and role(a, b) not in skip]
                if len(nb) >= 2:
                    avg = tuple(sum(c[k] for c in nb) / len(nb) for k in range(3)) + (255,)
                    px[i] = mix(avg, SOFT, .68)
                continue
            if r in ("dark", "cool", "cool_sh", "green", "green_sh"):
                continue
            up, lf, rt, dn = line(x, y - 1), line(x - 1, y), line(x + 1, y), line(x, y + 1)
            if up and not dn:
                px[i] = mix(old[i], WARM, .35)
            elif rt and not lf:
                px[i] = mix(old[i], SOFT, .16)
            elif dn and not up:
                px[i] = mix(old[i], SOFT, .12)


def title_building(img, src):
    w, px = img.w, img.px
    at = lambda x, y: src[y * w + x] if 0 <= x < w and 0 <= y < img.h else None
    pane = [rgb(c) for c in ("#d4effa", "#aee0f8", "#84cbf4", "#5fb4ec")]
    for i, r in enumerate(src):
        x, y = i % w, i // w
        if r == "cool":
            n = 0
            while at(x, y - n - 1) in ("cool", "white") and n < 9:
                n += 1
            px[i] = pane[min(3, n // 2)]
        elif r == "cool_sh":
            px[i] = rgb("#5a7299")
        elif r == "point2":
            px[i] = rgb("#ffe07a") if (x + y) % 5 else rgb("#fff0b4")
        elif r in ("green", "green_sh"):
            n = 0
            while at(x, y - n - 1) in ("green", "green_sh") and n < 9:
                n += 1
            px[i] = LEAFC[max(1, 4 - n // 2 - (x * 3 + y * 5) % 3 // 2)]
        elif r == "outline":
            px[i] = SOFT


def limit_colors(imgs, keep, cap=250):
    """시트 전체 색을 cap 이하로: 드문 색부터 가장 가까운 색으로 합침. keep(원본 색표·인물 색)은 그대로"""
    from collections import Counter
    n = Counter(p for im in imgs for p in im.px if p[3])
    if len(n) <= cap:
        return len(n)
    order = sorted(n, key=lambda c: (c not in keep, -n[c], c))
    kept, to = order[:cap], {}
    for c in order[cap:]:
        to[c] = min(kept, key=lambda q: (sum((a - b) ** 2 for a, b in zip(c, q)), q))
    for im in imgs:
        im.px = [to.get(p, p) for p in im.px]
    return cap


# ── T-465 옷 음영·구두, 아이콘, 휴게실·화장실·로비 바닥 ──
SHOE, SHOE_HL = rgb("#33283f"), rgb("#6a5a78")
CLOTHES = ("shirt", "suit", "green", "light", "mid", "dark", "wood", "cool")
HL_T = .24                                             # game/src/render/playerPalette.ts CLOTH_HL 과 같아야 함


def cloth_hl(c):
    return mix(c, WARM, HL_T)


def body_shade(img, src, neck, player):
    """목 아래 옷: 왼쪽 위 어깨·바지 왼쪽에 빛, 맨 아래 줄은 구두. 플레이어는 코드가 갈아입히므로 정해진 두 색만 씀"""
    w, h, px = img.w, img.h, img.px
    old = list(px)
    at = lambda x, y: src[y * w + x] if 0 <= x < w and 0 <= y < h else None
    foot = max((i // w for i, r in enumerate(src) if r), default=0)
    for y in range(max(0, neck), h):
        for x in range(w):
            r, i = at(x, y), y * w + x
            if r not in CLOTHES or player and r not in ("shirt", "dark"):
                continue
            if r == "dark" and y == foot - 1 and at(x, foot) == "outline":
                px[i] = SHOE_HL if at(x - 1, y) == "outline" else SHOE
                continue
            up, lf = at(x, y - 1), at(x - 1, y)
            if at(x + 1, y) in ("outline", None):
                continue
            if up != r and up in ("outline", "skin", "skin_sh", "cool", "white") and x < w * .55 or lf == "outline" and at(x + 1, y) == r and y % 3 != 2:
                px[i] = cloth_hl(old[i])


def rest_tile(x, y):
    a, b = x % 8, y % 8
    if a == 7 or b == 7:
        return rgb("#4fb6c4") if a == 7 and b == 7 else rgb("#b5ccd8")
    if a == 0 or b == 0:
        return rgb("#f4fbfd")
    return rgb("#e2eff4") if (x // 8 + y // 8) % 2 else rgb("#d6e7ee")


def lounge_rug(x, y):
    k = (x + y) % 8, (x - y) % 8
    if 0 in k:
        return rgb("#dcc6a8")
    return rgb("#efdcc4") if k[0] in (3, 4) and k[1] in (3, 4) else rgb("#e7d2b7")


def vinyl(x, y):
    n = (x * 7 + y * 11 + x * y) % 37
    return rgb("#b9c4da") if x == 15 or y == 15 else rgb("#eaf0f8") if x == 0 or y == 0 else rgb("#c9d3e6") if n == 3 else rgb("#dfe7f3") if n in (9, 21) else rgb("#d5deed")


def marble(x, y):
    if x == 15 or y == 15:
        return rgb("#cfd6e6")
    v = (x + 2 * y + (1 if y % 5 == 2 else 0)) % 23
    return rgb("#dde3ef") if v == 6 and x > 3 else rgb("#ffffff") if x == 0 or y == 0 or v == 7 else rgb("#f3f6fb")


def dark_plank(x, y):
    b, j = y // 5, (y // 5) * 6 % 16
    if y % 5 == 4 and y < 15 or y == 15:
        return rgb("#8a5a30")
    if x == j + 2:
        return rgb("#9a6a3a")
    if y % 5 == 0:
        return rgb("#e0b176")
    return rgb("#c08a50") if (x * 5 + y * 13) % 29 in (4, 5) else rgb("#cf9b5d") if b % 2 else rgb("#d3a164")


def icon(rows, ink):
    return [ink[c] if c != "." else (0, 0, 0, 0) for r in rows.strip("\n").split("\n") for c in r.ljust(16, ".")]


HAND = """
....oo..........
...osso.........
...osso.........
...osso.........
...osso.........
...ossooo.......
...ossossooo....
...ossossossoo..
.oo.ssossosssso.
osso.ssssssssso.
osssssssssssddo.
.osssssssssddo..
..osssssssddo...
...osssssddo....
...ossssddo.....
...ooooooo......
"""
HAND = HAND.replace(".oo.ssossosssso.", ".oooossosssosso.").replace("osso.ssssssssso.", "ossosssssssssso.")
HIDE = """
.....ooo..oo....
...oogGgoogGo...
..ogGggggggggo..
..oggggGgggGggo.
.ogGgggggggggdo.
.ogggggggggggdo.
oggwwwggwwwgggdo
ogGwoWggwoWgGgdo
oggwoWggwoWgggdo
ogggggggggggggdo
.oggGggggGggggdo
.ogggggggggggdo.
..odggdggddgdo..
...oodoobbooo...
......obbo......
.......oo.......
"""
SEAT = """
...oooooooooo...
..oLbbbbbbbbdo..
..oLBBBBBBBbdo..
..oLBBBBBBBbdo..
..oLBBBBBBBbdo..
..oLbbbbbbbbdo..
...oddddddddo...
.oo.oooooooo.oo.
.omo..omdo..omo.
.omoooooooooomo.
..oLbbbbbbbbdo..
..odddddddddddo.
...ooooomoooo...
.......omo......
....ooommdooo...
....oo.oo..oo...
"""
ICON_INK = {"o": SOFT, "s": rgb("#ffc993"), "d": rgb("#e8a46e"), "g": LEAFC[2], "G": LEAFC[4], "b": rgb("#9a6535"), "w": rgb("#ffffff"), "W": rgb("#ffffff")}
SEAT_INK = {"o": SOFT, "L": rgb("#a9c2f0"), "b": rgb("#6f8fd6"), "B": rgb("#86a5e6"), "d": rgb("#4d67a6"), "m": rgb("#8e98bd")}


def new_icons():
    """이름 → 16×16 픽셀 목록. 손은 검지가 맨 왼쪽인 '톡' 모양(다른 손짓으로 읽히지 않게)"""
    hide = dict(ICON_INK, d=LEAFC[1])
    pale = lambda c: c if not c[3] else mix(c, rgb("#c8cde2"), .72)
    hand = icon(HAND, ICON_INK)
    return {"ui/finger": hand, "ui/action_icon/use": hand, "ui/action_icon/idle": [pale(c) for c in hand],
            "ui/ic_hide": icon(HIDE, hide), "ui/ic_seat": icon(SEAT, SEAT_INK)}
