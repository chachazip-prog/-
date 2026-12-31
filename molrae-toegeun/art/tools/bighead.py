"""T-451(D-292) 큰 머리·표정·만화 기호. 게임 출력 때만 만들어 시트에 더한다(원본 JSON 없음, 이 파일이 원본).
- head/<캐릭터>_<front|side|back>  머리(24×20 안팎). side 는 오른쪽 보기(왼쪽은 게임에서 반전)
- mood/<표정>                      얼굴만(투명 바탕, 전 캐릭터 공용). 옆보기는 게임에서 3px 밀어 겹침
- acc/<이름>                       얼굴 위 소품(안경)
- emo/<기호>_<n>                   땀·핏대·콧김·음표·물음표·점점점
앵커 = 발(몸 스프라이트와 같은 기준점). 머리 판 26×28 의 턱(22행)이 몸 프레임 15행에 온다.
빨강(point)은 핏대(상사 전용)에만 쓴다.
"""
import polish
from finish import H, PEOPLE, SOFT

CW, CH, FOOT = 26, 28, 33   # 판 크기, 판 윗변에서 발까지
SKIN, SKIN_SH, SKIN_MID, SKIN_HL, SKIN_LINE = "#ffc993", "#e8a46e", "#f5b77f", "#ffdcb4", "#5a3044"
CAP, CAP_HL, CAP_SH = "#3c5278", "#5a7299", "#2c3d5c"

# 앞머리: 가운데에서 떨어진 거리(좌우)와 무관하게 열(2~23)별 머리카락 아랫변 y
def _bangs(kind, x):
    c = x - 12.5
    if kind == "side":      # 옆으로 넘김
        return 8 + (3 if x < 7 else 0) + (1 if 7 <= x < 11 else 0) - (1 if x > 15 else 0) + (2 if x > 20 else 0)
    if kind == "full":      # 일자 앞머리
        return 10 - (1 if x in (8, 14, 19) else 0) + (1 if abs(c) > 8 else 0)
    if kind == "mid":       # 가운데 가르마
        return 6 + int(min(6, abs(c) * .65))
    if kind == "spiky":     # 삐죽
        return 8 + (2 if x % 5 in (1, 2) else 0) + (1 if abs(c) > 8 else 0)
    if kind == "high":      # 넓은 이마
        return 6 + (3 if abs(c) > 9 else 0)
    if kind == "cap":
        return 9
    return 9


# 캐릭터: (앞머리, 길이 0 짧음 1 단발 2 김, 덧붙임)
STYLE = {
    "player_m": ("side", 0, "tuft"), "player_f": ("side", 1, "tuft"),
    "player_m_h1": ("spiky", 0, ""), "player_f_h1": ("mid", 2, ""), "player_m_h2": ("high", 0, ""), "player_f_h2": ("side", 0, "bun"),
    "teamlead_m": ("mid", 0, "tuft1"), "teamlead_f": ("mid", 2, ""), "senior_m": ("side", 0, "tuft"), "senior_f": ("full", 1, ""),
    "exec_m": ("high", 0, ""), "exec_f": ("high", 0, "bun"), "ceo_m": ("high", 0, ""), "ceo_f": ("side", 1, ""),
    "guard_m": ("cap", 0, "cap"), "guard_f": ("cap", 1, "cap"), "hr_m": ("side", 0, ""), "hr_f": ("side", 1, "tuft1"),
    "snitch_m": ("full", 0, ""), "snitch_f": ("full", 2, ""), "accomplice_m": ("spiky", 0, "phones"), "accomplice_f": ("side", 1, "phones"),
    "helper_m": ("spiky", 0, ""), "helper_f": ("side", 1, "tail"), "bg_a_m": ("side", 0, ""), "bg_a_f": ("full", 1, ""),
    "bg_b_m": ("spiky", 0, "tuft1"), "bg_b_f": ("mid", 0, "tail"), "bg_c_m": ("mid", 0, ""), "bg_c_f": ("mid", 2, ""),
    "bg_buddy_m": ("full", 0, ""), "bg_buddy_f": ("side", 1, ""),
}
# 성별 없는 옛 키 → 남성 그림, 도우미 옷 3벌 → 같은 머리
ALIAS = {k[:-2]: k for k in STYLE if k.endswith("_m")}
for v in "mf":
    for o in "abc":
        ALIAS["helper_%s_outfit_%s" % (v, o)] = "helper_%s" % v


def _head(name, view):
    from fnmatch import fnmatch
    bangs, length, extra = STYLE[name]
    base, hl, sd = next(p[1:4] for p in PEOPLE if fnmatch(name, p[0]))
    g = {}
    inside = lambda x, y: (abs(x - 12.5) / 11.2) ** 3.2 + (abs(y - 12.5) / 9.8) ** 3 <= 1
    for y in range(3, 23):
        for x in range(1, 25):
            if not inside(x, y):
                continue
            c = "h"
            if view == "front":
                edge = 3 if length else 2
                if y >= _bangs(bangs, x) and 1 + edge < x < 24 - edge:
                    c = "s"
                elif not length and y >= 13:
                    c = "s"
            elif view == "side":
                if y >= _bangs(bangs, x) and x > 8 and x < 23:
                    c = "s"
                elif not length and y >= 17 and x > 6:
                    c = "s"
                elif not length and x >= 23 and y >= 12:
                    c = "s"
            elif not length and y >= 20:
                c = "s" if 4 < x < 21 else "h"
            g[x, y] = c
    if view == "front" and not length:   # 귀
        for x in (1, 24):
            for y in (13, 14, 15):
                g[x, y] = "s"
    if view == "side" and not length:
        for x, y in ((6, 14), (6, 15), (7, 14), (7, 15), (6, 16)):
            g[x, y] = "k"
    if length:                            # 긴 머리: 얼굴 양옆·뒤로 흘러내림
        end = 22 if length == 1 else 26
        for y in range(12, end + 1):
            for x in range(0, 26):
                side = (x <= 3 or x >= 22) if view == "front" else (x <= 8) if view == "side" else (y <= end - (x % 5 == 2))
                if side and 0 < x < 25 and not (y == end and x in (1, 24)):
                    g[x, y] = "h"
    if extra in ("tuft", "tuft1"):
        for x, y in ((10, 1), (10, 2), (11, 2), (11, 3)) + (((15, 1), (15, 2), (14, 3)) if extra == "tuft" else ()):
            g[x, y] = "h"
    if extra == "bun":
        bx = 12 if view != "side" else 5
        for y in range(0, 5):
            for x in range(bx - 3, bx + 5):
                if (x - bx - .5) ** 2 / 14 + (y - 2) ** 2 / 6 <= 1:
                    g[x, y] = "h"
    if extra == "tail":
        xs = range(21, 25) if view == "front" else range(1, 5) if view == "side" else range(11, 15)
        for y in range(14, 27):
            for x in xs:
                g[x, y] = "h" if y != 15 else "b"
    if extra == "cap":
        for (x, y), c in list(g.items()):
            if y <= 8 and c != "s":
                g[x, y] = "c"
        lo, hi = (0, 25) if view == "front" else (8, 25) if view == "side" else (3, 22)
        for x in range(lo, hi + 1):
            g[x, 9] = "d"
            if view == "front" or view == "side":
                g[x, 8] = "d" if 1 <= x <= 24 else g.get((x, 8), "d")
        if view != "back":
            for x, y in ((12, 5), (13, 5), (12, 6), (13, 6)):
                g[x, y] = "y"
    if extra == "phones":
        for x in range(3, 23):
            if (x, 3) in g:
                g[x, 3] = "G"
            for y in range(2, 9):
                if (x, y) in g and (x, y - 1) not in g:
                    g[x, y] = "G"
        for px in ((0, 1, 2), (23, 24, 25)) if view != "side" else ((3, 4, 5, 6),):
            for x in px:
                for y in range(10, 18):
                    g[x, y] = "G" if (x + y) % 9 else "g"
    # 윤기·그늘
    ink = {"h": base, "s": SKIN, "k": SKIN_SH, "b": "#e8c34a", "c": CAP, "d": CAP_SH, "y": "#ffd21f", "G": "#3ee073", "g": "#169a4a"}
    out, seed = {}, sum(map(ord, name)) % 7
    tones = polish.hair_tones(base, hl, sd)
    for (x, y), c in g.items():
        col = H(ink[c])
        nb = lambda dx, dy: g.get((x + dx, y + dy))
        if c == "h":
            col = polish.hair_tone(x, y, view, tones, seed)
            if nb(0, 1) == "s" or (nb(1, 0) == "s" and x > 12):      # 앞머리 끝 그늘
                col = tones[1]
            elif nb(1, 0) is None or nb(0, 1) is None:
                col = tones[0]
            elif nb(0, -1) is None and x < 17:                       # 윗선 빛
                col = tones[3]
        elif c == "c":
            col = H(CAP_HL if (y in (4, 5) and 6 <= x <= 10) or (nb(0, -1) is None and x < 17) else CAP_SH if x > 20 else CAP)
        elif c == "s":
            if nb(0, -1) in ("h", "d") or nb(0, 1) is None:
                col = H(SKIN_SH)
            elif view != "back" and (nb(1, 0) in (None, "h") or nb(0, 2) is None or (x > 18 and y > 18)):
                col = H(SKIN_MID)
            elif view == "front" and nb(0, -2) != "h" and x < 9 and y < 13:
                col = H(SKIN_HL)
        out[x, y] = col
    if view != "back":                                                # 코
        nx = 12 if view == "front" else 16
        for q in ((nx, 16), (nx + 1, 16)):
            if g.get(q) == "s":
                out[q] = H(SKIN_SH)
    line = {}
    for x, y in out:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q = (x + dx, y + dy)
            if q not in out:
                c = g[x, y]
                lit = (dx < 0 or dy < 0) and x < 19                   # 빛 받는 쪽 외곽선은 재질색
                line[q] = polish.mix(sd, SOFT, .55) if c == "h" and lit else H(SKIN_LINE) if c in "sk" else H(SOFT)
    out.update(line)
    return out


INK = {"o": SOFT, "w": "#ffffff", "k": SKIN_SH, "r": "#f7a58c", "m": "#8a3b4a", "t": "#ffffff", "T": "#e88a8a", "b": "#7fd6f5", "B": "#2f9fd0",
       "R": "#ff2e55", "Y": "#ffd21f", "g": "#c8cde2", "v": "#a99ad0", "n": "#5f9c78"}
# 얼굴 18×13. 왼쪽 위 = 머리 판 (4, 9)
MOOD = {
    "calm": """..................
..................
..................
...ooo......ooo...
...wo........wo...
...ooo......ooo...
...ooo......ooo...
.rr............rr.
.rr............rr.
.......o..o.......
........oo........""",
    "stern": """..................
..ooooo....ooooo..
......o....o......
..................
...ooo......ooo...
...owo......owo...
...ooo......ooo...
..................
..................
......oooooo......
.....o......o.....""",
    "look": """...ooo......ooo...
..................
...oooo....oooo...
..owwwwo..owwwwo..
..owwooo..owwooo..
..owwooo..owwooo..
..owwwwo..owwwwo..
...oooo....oooo...
..................
.........ooo......""",
    "look2": """...ooo......ooo...
..................
...oooo....oooo...
..owwwwo..owwwwo..
..ooowwo..ooowwo..
..ooowwo..ooowwo..
..owwwwo..owwwwo..
...oooo....oooo...
..................
......ooo.........""",
    "suspect": """...........ooooo..
..........o.......
..oooo.....oooo...
......o...owwwwo..
..oooooo..owoowo..
..owwoo...owoowo..
...oooo...owwwwo..
...........oooo...
..................
......ooo.........
.........ooo......""",
    "found": """.oo............oo.
..ooo........ooo..
.oooooo....oooooo.
.owwwwwo..owwwwwo.
.owwwwwo..owwwwwo.
.owwoowo..owoowwo.
.owwwwwo..owwwwwo.
..ooooo....ooooo..
.....oooooooo.....
....owtwtwtwto....
....ommmmmmmmo....
....ommTTTTmmo....
.....oooooooo.....""",
    "blink": """..................
..................
..................
..................
..................
...ooo......ooo...
..................
..................
..................
.......oooo.......""",
    "nod": """..................
..................
..................
..................
..o...o....o...o..
...ooo......ooo...
..................
.rr............rr.
.rr....oooo....rr.
......ommmmo......
.......oooo.......""",
    "tense": """....oo......oo....
..oo..........oo..
...oooo....oooo...
..owwwwo..owwwwo..
..owoowo..owoowo..
..owoowo..owoowo..
..owwwwo..owwwwo..
...oooo....oooo...
..................
.....oo..oo..o....
....o..oo..oo.....""",
    "panic": """.vvvvv.v..v.vvvvv.
..ooooo.vv.ooooo..
.owwwwwo..owwwwwo.
.owwwwwo..owwwwwo.
.owwowwo..owwowwo.
.owwwwwo..owwwwwo.
.owwwwwo..owwwwwo.
..ooooo....ooooo..
b.....oooooo.....b
b....ommmmmmo....b
.b...ommmmmmo...b.
.....ommTTmmo.....
......oooooo......""",
    "relief": """..................
..oo..........oo..
..................
..................
..o...o....o...o..
...ooo......ooo...
..................
.rr............rr.
.rr....ooo.....rr.
......owwwo..gg...
.......ooo..gwwg..
.............gg...""",
    "smug": """..................
.......o..........
..ooooo....ooooo..
...owoo.....owoo..
...ooo......ooo...
..................
..................
.rr..........o.rr.
.rr.oo......oo.rr.
......oooooo......""",
    "poker": """..................
...ooo......ooo...
..................
...ooo......ooo...
...ooo......ooo...
...ooo......ooo...
..................
..................
........oo........
.......owwo.......
........oo........""",
    "sleepy": """..................
..................
..................
..................
..ooooo....ooooo..
...o.o......o.o...
..................
.rr............rr.
.rr.....oo.....rr.
.......ommo..bb...
........oo...bBb..
..............b...""",
    "yum": """..................
..................
...ooo......ooo...
..o...o....o...o..
..................
..................
.rr............rr.
.rroooooooooo..rr.
....ommmmmmo......
....omTTTTmo......
.....oooooo.......""",
}
MOOD["happy"] = MOOD["yum"]
ACC = {"glasses": """..................
..................
.cccccc....cccccc.
.c....cccccc....c.
.c....c....c....c.
.c....c....c....c.
.c....c....c....c.
.cccccc....cccccc."""}
EMO = {
    "sweat_0": """..o..
.obo.
obwbo
obbBo
.ooo.""",
    "sweat_1": """.....
..o..
.obo.
obwBo
.ooo.""",
    "vein_0": """..RR.RR..
..RR.RR..
RRR...RRR
RR.....RR
.........
RR.....RR
RRR...RRR
..RR.RR..
..RR.RR..""",
    "vein_1": """.........
..RR.RR..
.RRR.RRR.
.RR...RR.
.........
.RR...RR.
.RRR.RRR.
..RR.RR..
.........""",
    "steam_0": """..ooo..
.owwwo.
owwwwgo
.owwgo.
..ooo..""",
    "steam_1": """.oo.oo.
owwowwo
owwwwgo
owwwggo
.ooooo.""",
    "note_0": """..oooo.
..oYYYo
..oYooo
..oYo..
oooYo..
oYYYo..
.ooo...""",
    "note_1": """.......
..oooo.
..oYYYo
..oYooo
oooYo..
oYYYo..
.ooo...""",
    "dots_0": """ooooooo
owwwwwo
owowwwo
owwwwwo
ooooooo""",
    "dots_1": """ooooooooo
owwwwwwwo
owowowowo
owwwwwwwo
ooooooooo""",
}


# ── T-453(D-295) 웃긴 숨기 자세. 큰 머리 위에 겹침(기준점 = 발). 눈은 0 = 왼쪽, 1 = 오른쪽을 살핌 ──
GINK = {"o": SOFT, "w": "#ffffff", "k": "#d9a066", "K": "#b87f48", "L": "#edc088", "t": "#f3e3b8", "g": "#3ea55c", "G": "#24784a", "h": "#7fd06a",
        "p": "#f4f1e4", "q": "#c9c8d4", "Q": "#8f93ad", "s": SKIN, "d": "#2a2438"}


def _gag(kind, n):
    g = {}
    if kind == "box":                       # 상자 뒤집어쓰기
        for y in range(0, 22):
            for x in range(0, 26):
                edge = x in (0, 25) or y in (0, 21)
                g[x, y] = "o" if edge else "L" if y <= 2 else "K" if x >= 23 or y >= 20 else "k"
        for y in range(1, 7):
            for x in (12, 13):
                g[x, y] = "t"
        for x in range(4, 22):              # 눈구멍
            for y in range(10, 16):
                g[x, y] = "d"
        for ex in (6, 15):
            for y in range(11, 15):
                for x in range(ex, ex + 5):
                    g[x, y] = "w"
            for y in (12, 13):
                for x in ((ex, ex + 1) if n == 0 else (ex + 3, ex + 4)):
                    g[x, y] = "d"
        for x, y in ((3, 18), (4, 17), (5, 18), (4, 18), (4, 19)):   # 위쪽 화살표 표시
            g[x, y] = "K"
        return g
    if kind == "paper":                     # 구멍 뚫린 신문
        for y in range(5, 28):
            for x in range(0, 26):
                g[x, y] = "o" if x in (0, 25) or y in (5, 27) else "q" if x in (12, 13) else "p"
        for x in list(range(3, 11)) + list(range(15, 23)):
            g[x, 7] = "Q"
            for y in (19, 21, 23, 25):
                g[x, y] = "q" if (x * y) % 7 else "p"
        for x in range(3, 9):
            for y in range(19, 24):
                g[x, y] = "Q" if x in (3, 8) or y in (19, 23) else "q"
        for ex in (4, 16):
            for y in range(10, 17):
                for x in range(ex, ex + 6):
                    if (x in (ex, ex + 5)) and y in (10, 16):
                        continue
                    g[x, y] = "o" if x in (ex, ex + 5) or y in (10, 16) else "w"
            for y in (12, 13, 14):
                for x in ((ex + 1, ex + 2) if n == 0 else (ex + 3, ex + 4)):
                    g[x, y] = "d"
        for y in range(20, 25):             # 손
            for x in (-1, 0, 25, 26):
                g[x, y] = "s"
        return g
    # 화분인 척: 머리 위 새싹 + 양손 나뭇가지
    def leaf(cx, cy, r, flip=1):
        for y in range(-r, r + 1):
            for x in range(-r - 1, r + 2):
                if (x + flip * y * .5) ** 2 / (r + .6) ** 2 + (y / (r + .3)) ** 2 <= 1:
                    q = (cx + x, cy + y)
                    g[q] = "h" if y < -r / 3 and x < 1 else "G" if y > r / 2 else "g"
    sway = n
    for cx, cy, r, f in ((8 + sway, -1, 3, -1), (17 + sway, -2, 3, 1), (13 + sway, -4, 3, 1), (1, 17 - sway, 3, -1), (0, 23, 4, 1), (4, 27, 4, -1),
                         (24, 16 + sway, 3, 1), (25, 22, 4, -1), (21, 27, 4, 1), (12, 28, 4, 1)):
        leaf(cx, cy, r, f)
    solid = dict(g)
    for x, y in solid:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if (x + dx, y + dy) not in solid:
                g[x + dx, y + dy] = "o"
    return g


FLOOR_PROP = {
    "leaf": """....ooo....
..oohhgoo..
.ohhgogggo.
.oggoohggo.
..oogoogo..
....oGo....
...ooooo...
...okkKo...
....ooo....""",
    "box": """..ooooooo..
.oLLLtLLLo.
ooooooooooo
okkkktkkkKo
okddkkkddKo
okddkkkddKo
okkkkkkkkKo
ooooooooooo""",
    "paper": """ooooooooooo
opQQQqQQQpo
opppppppppo
opoopppoopo
opoopppoopo
opppppppppo
opqqqpqqqpo
ooooooooooo""",
}
EMO.update({
    # 팀장 버릇: 통화·커피·살금살금·뒤끝
    "call_0": """.ooooooo.
.oBBBBBo.
.obbbbbo.
.obbbbbo.
.obbbbbo.
.oBBBBBo.
.oBBwBBo.
.ooooooo.""",
    "call_1": """booooooob
.oBBBBBo.
bobbbbbob
.obbbbbo.
bobbbbbob
.oBBBBBo.
boBBwBBob
.ooooooo.""",
    "cup_0": """..g..g...
...g..g..
.ooooooo.
.owwwwwoo
.owwwwwoo
.owwwwwo.
.owwwwwo.
..ooooo..""",
    "cup_1": """...g..g..
..g..g...
.ooooooo.
.owwwwwoo
.owwwwwoo
.owwwwwo.
.owwwwwo.
..ooooo..""",
    "hush_0": """..ooo....
.owwwo...
.owwwo...
.owwwo...
..owwoo..
..owwwwo.
...ooooo.""",
    "hush_1": """.........
..ooo....
.owwwo...
.owwwo...
.owwwwoo.
..owwwwo.
...ooooo.""",
    "back_0": """..ooooo..
.oYYYYYo.
oYYoooYYo
.oo.oYYo.
...oYYo..
...ooo...
...oYo...
...ooo...""",
    "back_1": """.........
..ooooo..
.oYYYYYo.
oYYoooYYo
.oo.oYYo.
...ooo...
...oYo...
...ooo...""",
})


# ── T-460: 진행 막대용 작은 얼굴(11×10)과 타이틀 하늘 ──
def _mini(name):
    from fnmatch import fnmatch
    bangs, length, extra = STYLE[name]
    base, hl, sd = next(p[1:4] for p in PEOPLE if fnmatch(name, p[0]))
    g = {}
    for y in range(1, 9):
        for x in range(1, 10):
            if (x in (1, 9)) and y in (1, 8):
                continue
            b = min(4, max(2, round((_bangs(bangs, 2 + x * 2.3) - 2) / 2.3)))
            hair = y < b or x in ((1, 2, 8, 9) if length else (1, 9)) and y < (9 if length else 4)
            g[x, y] = H(hl if y == 2 and x in (3, 4) else sd if x >= 8 else base) if hair else H(SKIN_SH if y == b or y == 8 else SKIN)
    if extra == "bun":
        for x in (4, 5, 6):
            g[x, 0] = H(base)
    for x in (3, 7):
        for y in (5, 6):
            g[x, y] = H(SOFT)
    g[5, 7] = H("#8a3b4a")
    for x, y in list(g):
        for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            g.setdefault((x + a, y + b), H(SOFT))
    return g


def _title_sky():
    """타이틀 건물 뒤: 옅은 노을 해 + 구름 + 먼 건물. 화면 밖 여백과 이어지게 가장자리는 비워 둔다"""
    g = {}
    sun = ["#fbe9cf", "#fde0b4", "#ffd79c"]
    for y in range(0, 116):
        for x in range(0, 176):
            r = ((x - 88) ** 2 + (y - 72) ** 2) ** .5
            k = 2 if r < 38 else 1 if r < 48 else 0 if r < 56 else None
            if k is None or (y > 90 and (y - 90) % 9 < 2):   # 아래로 갈수록 줄무늬
                continue
            if r > 54 and (x + y) % 2:
                continue
            g[x, y] = H(sun[k])
    for bx, bw, top, c in ((2, 15, 88, 0), (14, 12, 70, 1), (24, 14, 82, 0), (128, 18, 60, 0), (142, 13, 76, 1), (153, 12, 66, 0), (163, 11, 90, 1), (36, 10, 62, 1)):
        for y in range(top, 116):
            for x in range(bx, bx + bw):
                win = (x - bx) % 4 in (1, 2) and (y - top) % 6 in (2, 3) and bx + 1 < x < bx + bw - 2
                g[x, y] = H("#ffe9b0" if win and (x // 4 * 5 + y // 6 * 3) % 4 == 0 else "#dfe5f5" if win else ("#c3cce8", "#b3bee0")[c] if x > bx else "#d3daf0")
    for cx, cy, n in ((22, 46, 1), (150, 36, 1.1), (122, 30, .6)):
        for ox, oy, r in ((-9, 2, 4), (-3, -1, 6), (5, 0, 5), (11, 2, 3)):
            for y in range(-8, 5):
                for x in range(-8, 9):
                    if (x * x + y * y) <= (r * n) ** 2 and oy * n + y <= 3:
                        q = (int(cx + ox * n) + x, int(cy + oy * n) + y)
                        g[q] = H("#ffffff" if y < 1 else "#eef1fb") if g.get(q) != H("#ffffff") else g[q]
    return g


def frames():
    """[(key, w, h, origin, {(x,y): rgba})] — 잘라낸 크기, 원점은 발 기준."""
    out = []

    def add(key, px, ox=None, oy=None):
        x0, x1 = min(x for x, _ in px), max(x for x, _ in px)
        y0, y1 = min(y for _, y in px), max(y for _, y in px)
        w, h = x1 - x0 + 1, y1 - y0 + 1
        org = (round((ox - x0) / w, 6), round((oy - y0) / h, 6)) if ox is not None else (0.5, 0.5)
        out.append((key, w, h, org, {(x - x0, y - y0): c for (x, y), c in px.items()}))

    art = lambda s, dx, dy, ink: {(x + dx, y + dy): H(ink[c]) for y, r in enumerate(s.split("\n")) for x, c in enumerate(r) if c != "."}
    for n in STYLE:
        if n.startswith("player"):
            add("mini/" + n, _mini(n), 5.5, 10)
    add("ui/title_sky", _title_sky(), 88, 116)
    for n, v in polish.new_icons().items():
        if not n.startswith("ui/action_icon/"):
            add(n, {(i % 16, i // 16): c for i, c in enumerate(v) if c[3]})
    heads = {(n, v): _head(n, v) for n in STYLE for v in ("front", "side", "back")}
    for n in list(STYLE) + sorted(ALIAS):
        for v in ("front", "side", "back"):
            add("head/%s_%s" % (n, v), heads[ALIAS.get(n, n), v], 13, FOOT)
    for k in sorted(MOOD):
        add("mood/" + k, art(MOOD[k], 4, 9, INK), 13, FOOT)
    add("acc/glasses", art(ACC["glasses"], 4, 9, {"c": "#2f6f9f"}), 13, FOOT)
    for k in sorted(EMO):
        add("emo/" + k, art(EMO[k], 0, 0, INK))
    for k in ("box", "leaf", "paper"):
        for n in (0, 1):
            add("gag/%s_%d" % (k, n), {q: H(GINK[c]) for q, c in _gag(k, n).items()}, 13, FOOT)
        add("gag/%s_floor" % k, art(FLOOR_PROP[k], 0, 0, GINK))
    return out
