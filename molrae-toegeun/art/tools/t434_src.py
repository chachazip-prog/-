#!/usr/bin/env python3
"""T-434 원본 생성(결정적). REQ-054 손맛 연출 29프레임 + 의자 지킴이 12프레임.
사양: design/rules-polish-spec.md §4, design/replay-spec.md §5.

  python3 art/tools/t434_src.py

art/src/sprites/zz-t434-*.json 만 쓴다(시트 맨 뒤 패킹 → 기존 프레임 좌표·픽셀 불변, 모두 lean).
인물 포즈는 기존 idle/found 프레임(20x26, 머리 키트 적용 후)에서 만들어 남녀가 같은 몸·같은 동작이다.
빨강은 팀장 사원증 줄에만. 글자·로고·상표·반투명 없음. 표준 라이브러리만.
"""
import json
import os
import sys

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ART, "tools"))
from t313_src import blank, put, rect, box, rows_of, mirror, load_chars, bake  # noqa: E402

NOTE = "T-434(REQ-054). 원본 생성: art/tools/t434_src.py(손으로 고치지 말 것). 글자·로고·상표·반투명 없음. "
LEG, F = load_chars()


def src(key):
    f = F[key]
    return bake(f["rows"], LEG, f["swap"])


def emit(name, prefix, group, size, origin, frames, note, anims=()):
    d = dict(name="zz-t434-" + name, prefix=prefix, group=group, lean=True, size=list(size), origin=list(origin),
             note=NOTE + note, frames=[{"name": n, "rows": rows_of(g)} for n, g in frames])
    if anims:
        d["anims"] = [dict(key=k, frames=fr, frameRate=r, repeat=p) for k, fr, r, p in anims]
    for f in d["frames"]:
        assert len(f["rows"]) == size[1] and all(len(r) == size[0] for r in f["rows"]), f["name"]
        assert group == "boss" or not any("R" in r for r in f["rows"]), (f["name"], "빨강은 팀장만")
    with open(os.path.join(ART, "src", "sprites", d["name"] + ".json"), "w", encoding="utf-8", newline="\n") as fp:
        json.dump(d, fp, ensure_ascii=False, indent=1)
        fp.write("\n")


def art(text):
    return text.split()


def clear(g, x, y, w, h):
    rect(g, x, y, w, h, ".")


CHAIR = src("furn/chair")

# ---------------------------------------------------------------- 종이(공용)
P_FALL = art("..OOOOO .OWWWWO .OWLLWO OWWWWO. OWLLWO. OWWWWO. OOOOO..")
P_FLAT = art("...OOOOOO ..OWWWWWO .OWLLLWO. OWWWWWO.. OOOOOO...")
P_EDGE = art("OOO..... OWWOOOO. .OOWWWWO ...OOOO.")


# ---------------------------------------------------------------- 1 간발의 차 착석 (32x30)
def near_sit(p):
    side, down, up = src(p + "/idle_right"), src(p + "/idle_down"), src(p + "/idle_up")
    # 0 = 미끄러지며 돌진: 몸은 뒤로 젖고 다리는 앞으로, 볼 빵빵(숨 참음)
    g = blank(32, 30)
    # 기운 의자(등받이 왼쪽, 앞바퀴가 들림)
    put(g, 5, 13, art("OOO... OMDO.. OMDO.. .OMDO. .OMDO. ..OMDO ..OMDO"))
    put(g, 8, 20, art("OOOOOOOOOOOOO. OMMMMMMMMMMMO. .OOOOOOOOOOO.. .....ODO...... ..OOOODOOOOO.. .OMO.....OOMO. .OOO......OOO."))
    rect(g, 0, 26, 7, 1, "M")
    rect(g, 2, 28, 5, 1, "M")
    rect(g, 0, 22, 5, 1, "W")
    # 다리: 앞으로 쭉
    put(g, 17, 15, art("........OOO. .......ODDDO OOOOOOODDDDO ODDDDDDDDDO. ODDDDDDDOO.. OOOOOOOO...."))
    # 몸통(옆) + 머리(2px 뒤로)
    put(g, 5, 14, [r for r in side[14:20]])
    put(g, 3, 0, side[0:14])
    if p.endswith("f"):  # 어깨 아래 머리칼은 뒤로 날림
        clear(g, 0, 14, 9, 3)
        put(g, 0, 13, art(".OHHHHHHH OHHHHHHOO OHHHHOOPP .OOOO.OPP"))
    # 얼굴: 동그란 눈 + 부푼 볼
    put(g, 16, 9, art("WWS WOS WWS"))
    put(g, 18, 12, art("SSOO SSSO SSSO SOO."))
    put(g, 16, 12, art("SSO"))
    put(g, 14, 13, art("OSS"))
    # 팔: 앞으로 뻗어 책상을 잡으려 함
    put(g, 14, 15, art("OOOOOO.. OPPPPSSO OppppSSO OOOOOOO."))
    # 서류 두 장
    put(g, 25, 2, P_FALL)
    put(g, 0, 17, art(".OOOO OWLWO OWWO. OOO.."))
    a = g

    # 1 = 착지: 의자는 책상을 향했는데 고개만 돌려 "휴". 늦게 온 서류 한 장이 머리 위에
    g = blank(32, 30)
    put(g, 6, 3, up[0:])
    clear(g, 6, 20, 20, 9)
    put(g, 6, 3, down[0:14])           # 고개 돌린 정면 머리(등받이 위로 얼굴이 다 보임)
    if p.endswith("f"):
        put(g, 6, 16, [r[:4] + "............" + r[16:] for r in down[13:17]])
    rect(g, 10, 19, 12, 1, "P")
    g[19][9] = g[19][22] = "O"
    put(g, 8, 14, CHAIR)               # 등받이가 몸 앞
    # 얼굴: 감은 눈 + 동그란 입
    for y in (13, 14):
        for x in (11, 12, 13, 14, 17, 18, 19, 20):
            g[y][x] = "S"
    for x0 in (11, 17):
        for dx, dy in ((0, 0), (1, 1), (2, 1), (3, 0)):
            g[13 + dy][x0 + dx] = "O"
    put(g, 14, 15, art("SOOS SOOS"))
    # 숨 '휴' 두 덩이
    put(g, 26, 13, art(".OOO.. OWWWOO OWWWWO .OOOO."))
    put(g, 28, 8, art(".OO. OWWO .OO."))
    # 머리 위 서류(지붕처럼 접힘)
    put(g, 8, 0, art("......OOOOOOOO ....OOWWWWWWWO ...OWWLLLLWWO. ..OWWLLLLWWO.. .OWWWWWWWOO... .OOOOOOOO....."))
    # 바퀴 멈춤 표시
    put(g, 4, 27, art("M. .M"))
    put(g, 26, 27, art(".M M."))
    return a, g


# ---------------------------------------------------------------- 6 칼퇴 폴짝 (28x36)
def happy_face(g, ox, oy, eyes):
    """정면 얼굴(20x26 좌표 기준 ox, oy)을 웃는 눈·큰 입으로."""
    for y in (10, 11):
        for x in (6, 7, 12, 13):
            g[oy + y][ox + x] = "S"
    for x0 in (5, 11):
        for dx, dy in (((1, 0), (2, 0), (0, 1), (3, 1)) if eyes == "^" else ((0, 0), (3, 0), (1, 1), (2, 1))):
            g[oy + 10 + dy][ox + x0 + dx] = "O"


def hop(p):
    d = src(p + "/idle_down")
    # 0 = 웅크림(예비 동작·착지 겸용)
    g = blank(28, 36)
    put(g, 5, 27, art("..OOPPPPCCPPPPOO.. .OPPOPPPWWPPPOPPO. OSSOOPPPWWPPPOOSSO OSSO.OppppppO.OSSO .OO.ODDDDDDDDO.OO. ...ODDDDDDDDDDO... ...ODDDDOODDDDO... ...ODDDO..ODDDO... ...OOOOO..OOOOO..."))
    put(g, 4, 13, d[0:14])
    if p.endswith("f"):
        put(g, 4, 26, [r[:4] + "............" + r[16:] for r in d[13:16]])
        put(g, 4, 29, art("OOOO............OOOO"))
        put(g, 5, 29, art("OSSO..........OSSO OSSO..........OSSO .OO............OO."))
    happy_face(g, 4, 13, "u")
    a = g
    # 1 = 공중: 두 팔 만세, 무릎 접음, 머리칼은 위로
    g = blank(28, 36)
    put(g, 4, 5, d[0:14])
    if p.endswith("f"):                # 뜬 머리칼: 끝이 바깥으로 들림
        put(g, 4, 18, [d[13][:4] + "............" + d[13][16:]])
        put(g, 3, 18, art("OHHHO OOOO."))
        put(g, 20, 18, art("OHHHO .OOOO"))
    put(g, 8, 19, art(".OPPCPPCPPO. OPPPPCCPPPPO .OPPPWWPPPO. .OPPPWWPPPO. .OPPPWWPPPO. .OppppppppO. .ODDDDDDDDO. ODDDDOODDDDO ODDDOOOODDDO .OODDOODDOO. ..OOOOOOOO.."))
    arm = art("..OOOO.. .OSSSSO. .OSSSSO. .OSSSO.. ..OPPO.. ..OPPO.. ..OPPO.. ..OPPO.. ..OPPO.. ..OPPO.. ..OPPO.. ..OPPO.. ..OPPO.. ..OPPO.. ..OPPO.. ..OPPO.. ..OPPO.. ..OPPO.. ..OPPPOO ...OPPPP ....OOPP ......OO")
    arm = [r[1:] for r in arm]
    put(g, 0, 0, arm)
    put(g, 21, 0, mirror(arm))
    happy_face(g, 4, 5, "^")
    put(g, 11, 17, art("OOOOOO OWWWWO .OOOO."))
    # 바닥에 남은 발구름
    put(g, 5, 34, art("MM..............MM ..MMM........MMM.."))
    return a, g


# ---------------------------------------------------------------- 2 팀장이 자리를 봄 (28x26, 발 x=18)
def peek(t):
    d, fd = src(t + "/idle_down"), src(t + "/found_down")
    f = t.endswith("f")
    # 0 = 갸웃: 고개를 의자 쪽으로 기울이고 손끝으로 톡
    g = blank(28, 26)
    put(g, 8, 0, d[0:])
    clear(g, 8, 0, 20, 14)
    clear(g, 8, 14, 4, 6)
    if f:
        clear(g, 23, 14, 5, 1)
    put(g, 7, 14, art(".....OBBB ..OOOOBBB OOBBBBBBB SSbbbbbBB SOOOOOOBB OO.....OB .......OB"))
    put(g, 5, 16, art("OOO SSO SSS OOO"))
    head = d[0:14] if not f else d[0:16]
    for y, r in enumerate(head):
        dx = 2 + (2 if y < 4 else 1 if y < 9 else 0)
        rr = r if y < 14 else r[:4] + "............" + r[16:]
        put(g, 8 - dx, y + 2, [rr])
    # 눈은 왼쪽 아래(의자), 한쪽 눈썹만 번쩍
    ox, oy = 6, 2
    for y in (8, 9, 10, 11):
        for x in range(5, 15):
            g[oy + y][ox + x] = "S"
    put(g, ox + 4, oy + 10, art("OOW OOW"))
    put(g, ox + 11, oy + 10, art("OOW OOW"))
    put(g, ox + 11, oy + 7, art("HHH"))
    put(g, ox + 8, oy + 12, art("OOS"))
    a = g
    # 1 = 발견: 번쩍 들어 올린 손 + 흰자 + 벌린 입, 몸은 뒤로
    g = blank(28, 26)
    put(g, 8, 0, d[0:])
    clear(g, 8, 15, 4, 5)
    if f:
        clear(g, 8, 14, 4, 2)
    put(g, 11, 15, art("OBB OBB OBB OBB ObB"))
    put(g, 2, 4, art(".OOOO.... OSSSSO... OSSSSO... OSSSSO... .ObbO.... .OBBO.... .OBBO.... .OBBBO... ..OBBO... ..OBBBO.. ...OBBBOO ...OBBBBB ....OBBBB .....OOOO"))
    put(g, 9, 0, [r for r in (fd[0:14])])
    if f:
        put(g, 9, 14, art("OHHHO"))
        put(g, 9, 15, art(".OOO."))
        put(g, 8, 14, art(".OHHH"))
    # 벌린 입 크게
    ox = 9
    put(g, ox + 8, 11, art("SOOS SOOS OOOO"))
    put(g, ox + 8, 12, art("OOOO OssO"))
    # 놀람 선
    put(g, 0, 0, art("..M...M.. ...M.M..."))
    return a, g


# ---------------------------------------------------------------- 3 서류 쏟아짐 (48x34)
def spill():
    # 0 = 휘청: 오른쪽 서류 탑이 플레이어 쪽으로 기운다
    a = blank(48, 34)
    lean = [0, 0, 0, 1, 2, 4]
    for i, dx in enumerate(lean):
        y = 29 - i * 4
        put(a, 34 - dx, y - 0, art("OOOOOOOOOOOOO OWWWWWWWWWWWO OLLLLLLLLLLLO OMMMMMMMMMMMO OOOOOOOOOOOOO"))
    put(a, 27, 3, P_FLAT)
    put(a, 46, 8, art(".M M. .M"))
    # 1 = 와르르: 부챗살로 날아감(얼굴 자리 x16~31, y9~21 은 비움)
    b = blank(48, 34)
    put(b, 36, 29, art("OOOOOOOOOOO OWWWWWWWWWO OLLLLLLLLLO OMMMMMMMMMO OOOOOOOOOOO"))
    put(b, 33, 25, art("..OOOOOOOOO .OWWWWWWWWO OLLLLLLLLO. OOOOOOOOOO."))
    put(b, 35, 17, P_FALL)
    put(b, 30, 4, P_FLAT)
    put(b, 40, 9, P_EDGE)
    put(b, 20, 0, P_EDGE)
    put(b, 9, 2, P_FALL)
    put(b, 2, 9, P_FLAT)
    put(b, 6, 19, mirror(P_FALL))
    put(b, 0, 27, P_EDGE)
    # 2 = 여운: 발목까지 쌓인 더미 + 마지막 한 장
    c = blank(48, 34)
    for x, y, p in ((0, 28, P_FLAT), (37, 28, mirror(P_FLAT)), (5, 25, mirror(P_FLAT)), (33, 25, P_FLAT),
                    (12, 28, P_FLAT), (27, 28, mirror(P_FLAT)), (19, 27, P_FLAT), (7, 29, P_EDGE),
                    (24, 29, P_FLAT), (17, 30, P_EDGE), (32, 29, P_EDGE)):
        put(c, x, y, p)
    put(c, 38, 13, P_EDGE)
    put(c, 41, 8, art("..M .M. ..M"))
    return a, b, c


# ---------------------------------------------------------------- 7 재킷 흘러내림 (20x16, furn/chair 와 같은 자리)
SLIP = ["""
....................
....................
........OOOOOOO.....
.....OOOPPppPPPO....
.....OMOPPPppPPPO...
....OOOPPPPpPPPCPO..
...OPPPPPPPpPPPOCO..
...OPOPPPPPpPPPOCO..
...OPOPPPPpPPPOWWO..
...OPOPPPPpPPPOWWO..
...OpOOppppOppOOOO..
...OOOOOOOOOOOO.....
......OOOOOOOO......
......OMO..OMO......
......OOO..OOO......
....................
""", """
....................
....................
....................
.....OOOOOOOO.......
.....OMMMMMOOOO.....
.....OOOOOOPPPPO....
.....ODDDOPPppPPO...
.....ODDOPPPPpPPCO..
.....ODDOPPPPpPPOCO.
.....OOOPPPPpPPPOCO.
......OOPOPPpPPPOWWO
......OOPOPPpPPOOWWO
......OOPOPpppPOOOOO
......OMOpOOOppO....
......OOOOOOOOOO....
....................
""", """
....................
....................
....................
.....OOOOOOOOOO.....
.....OMMMMMMMPPO....
.....OOOOOOOOOPO....
.....ODDDDDDDOPO....
.....ODMDDDDDOPO....
.....ODDDDDDDOPO....
.....OOOOOOOOOpO....
.........OO..OPPOO..
.........OO.OPPPPPO.
......OOOOOOPPpPPCPO
......OMO.OPPPppPPCO
......OOO.OppPPppWWO
..........OOOOOOOOOO
"""]


# ---------------------------------------------------------------- 9 반짝임 (32x36)
def shine():
    big = art("...O... ..OYO.. .OYWYO. OYWWWYO .OYWYO. ..OYO.. ...O...")
    mid = art("..O.. .OYO. OYWYO .OYO. ..O..")
    dot = art(".O. OYO .O.")
    a, b, c = blank(32, 36), blank(32, 36), blank(32, 36)
    for x, y in ((3, 29), (26, 29), (6, 24), (23, 24)):       # 발밑에서 모임
        put(a, x, y, dot)
    put(a, 1, 33, art("..YY......................YY.. YYYYYY..................YYYYYY"))
    for x, y, s in ((0, 12, big), (25, 6, big), (3, 1, mid), (26, 21, mid), (0, 25, mid), (20, 0, dot), (27, 30, dot)):
        put(b, x, y, s)
    for x, y, s in ((1, 6, mid), (28, 2, dot), (27, 15, mid), (0, 20, dot), (9, 0, dot), (29, 26, dot), (2, 31, dot)):
        put(c, x, y, s)
    return a, b, c


# ---------------------------------------------------------------- 의자 지킴이 (20x26). 0 보통 / 1 막대 낮음 / 2 시선 피함
def on_chair():
    g = blank(20, 26)
    put(g, 2, 10, CHAIR)
    return g


def eyes2(g, xs, y, look=None):
    """2x2 검은 눈. look='l' 이면 3x3 흰자 + 왼쪽 눈동자, 'w' 이면 흰자 + 가운데."""
    for x in xs:
        if look is None:
            put(g, x, y, art("OO OO"))
        elif look == "l":
            put(g, x - 1, y - 1, art("WWW OWW OWW"))
        else:
            put(g, x - 1, y - 1, art("WWW WOW WWW"))


SWEAT = art(".O. OCO OCO .O.")


def cushion(g, x, y, w, h, c, s):
    rect(g, x + 1, y, w - 2, h, "O")
    rect(g, x, y + 1, w, h - 2, "O")
    rect(g, x + 1, y + 1, w - 2, h - 2, c)
    rect(g, x + 2, y + h - 2, w - 4, 1, s)


def cushions():
    out = []
    for st in (0, 1, 2):
        g = on_chair()
        dx = (0, 0, 0, 0) if st != 1 else (0, 2, 4, 5)
        cushion(g, 1 + dx[0], 17, 16 if st == 1 else 18, 5, "B", "b")
        cushion(g, 3 + dx[1] - (st == 1), 13, 14, 5, "G", "g")
        cushion(g, 2 + dx[2] - (st == 1), 9, 14 if st == 1 else 16, 5, "Y", "T")
        tx, ty = (3, 1) if st == 0 else (6, 0) if st == 1 else (1, 1)
        cushion(g, tx, ty, 14, 9, "P", "p")
        put(g, tx + 6, ty - 1 if ty else 0, art("OO"))
        for cx, cy, sh in ((9 + dx[0], 19, "b"), (9 + dx[1], 15, "g")):
            put(g, cx, cy, [sh * 2])
        if st == 0:
            eyes2(g, (tx + 3, tx + 9), ty + 3)
            put(g, tx + 5, ty + 5, art("O..O .OO."))
            put(g, 13, 9, art("C.. C.. C.. OOO OWO OWO OOO"))
        elif st == 1:
            eyes2(g, (tx + 3, tx + 9), ty + 3, "w")
            put(g, tx + 6, ty + 5, art("OO OO"))
            put(g, 1, 3, art("..M .M. M.."))
            put(g, 0, 9, art("..M .M. M.."))
        else:
            eyes2(g, (tx + 3, tx + 9), ty + 3, "l")
            put(g, tx + 4, ty + 6, art("OO"))
            put(g, 16, 1, SWEAT)
            put(g, 13, 9, art("C.. C.. C.. OOO OWO OWO OOO"))
        out.append(g)
    return out


BEAR_HEAD = art("""
..OOOO........OOOO..
.OTTTTOOOOOOOOTTTTO.
.OTFFTTTTTTTTTTFFTO.
.OTFTTTTTTTTTTTTFTO.
..OTTTTTTTTTTTTTTO..
..OTTTTTTTTTTTTTTO..
..OTTTTTTTTTTTTTTO..
..OTTTTTTTTTTTTTTO..
..OTTTTTFFFFTTTTTO..
..OTTTTFFOOFFTTTTO..
..OOTTTFFFFFFTTTOO..
...OOOTTFOOFTTOOO...
.....OOOOOOOOOO.....
""")
BEAR_BODY = art("""
..OTTOTCTTTTCTOTTO..
.OTTTOTTCTTCTTOTTTO.
.OTTOTTTTCCTTTTOTTO.
.OTTOTTFFCCFFTTOTTO.
..OOTTFFOOOOFFTTOO..
..OOOTFFOWWOFFTOOO..
.OFFTTOOOWWOOOTTFFO.
.OFFTTOOOOOOOOTTFFO.
..OOOO........OOOO..
""")


def bear():
    out = []
    for st in (0, 1, 2):
        g = on_chair()
        put(g, 0, 13, BEAR_BODY)
        if st == 0:
            put(g, 0, 1, BEAR_HEAD)
            put(g, 4, 6, art("OOOOO..OOOOO OWWWOOOOWWWO OWOWO..OWOWO OOOOO..OOOOO"))
        elif st == 1:   # 꾸벅: 고개가 앞으로 떨어지고 콧방울
            for y, r in enumerate(BEAR_HEAD):
                put(g, 1 if y < 5 else 0, y + 7, [r])
            put(g, 4, 13, art("O..O...O..O .OO.....OO."))
            put(g, 11, 15, art(".OOOO. OCCCCO OCWCCO OCCCCO .OOOO."))
            put(g, 5, 2, art("..OO. .OCCO ..OO."))
            put(g, 10, 0, art(".O. OCO .O."))
        else:
            put(g, -1, 1, BEAR_HEAD)
            put(g, 3, 6, art("OOOOO..OOOOO OWWWOOOOWWWO OOWWO..OOWWO OOOOO..OOOOO"))
            put(g, 4, 10, art(".OOOOOO. OTTTTTTO OTFFFFTO .OOOOOO."))
            put(g, 17, 5, SWEAT)
        out.append(g)
    return out


POT = art("""
..OOOOOOOOOOOOOOOO..
..OWWWWWWWWWWWWWLO..
..OOOOOOOOOOOOOOOO..
...OWCWWWWWWWWCLO...
...OWWCWWWWWWCWLO...
...OWWWWWWWWWWWLO...
...OWWWWWWWWWWWLO...
...OWWWWWWWWWWLLO...
....OWWWWWWWWLLO....
....OWWWWWWWLLLO....
.....OOOOOOOOOO.....
""")


def plant():
    out = []
    up = art("""
........O....OO.....
.......OGO..OGGO....
..OOO..OGO.OGGgO....
.OGGGO.OGGOOGgO.OOO.
.OGGGGOOGGOGGgOOGGGO
..OgGGGOGGOGgOOGGGgO
OOOOgGGGOGOGOOGGGgO.
OGGGOOgGGGGGGGGGgOOO
OGGGGGOgGGGGGGgOGGGO
.OOgGGGGgGGGgOGGGgO.
...OOggGGGGGGGggOO..
""")
    for st in (0, 1, 2):
        g = on_chair()
        if st == 0:
            put(g, 0, 0, up)
            put(g, 0, 11, POT)
            eyes2(g, (6, 12), 15)
            put(g, 8, 17, art("O..O .OO."))
        elif st == 1:   # 시듦: 잎이 화분 옆으로 축, 잎 하나 떨어짐
            put(g, 0, 11, POT)
            put(g, 0, 4, art("""
........OOO.........
......OOgGgOO.......
....OOgGgOgGgOO.....
..OOgTgOOgOOgTgOO...
.OgTgOOOgggOOOgTgO..
.OTTO..OgOgO..OgTTO.
OgTO...OgOgO...OTTO.
OTTO............OTgO
OTtO............OtTO
.OtO............OtO.
..OO............OO..
"""))
            put(g, 0, 11, [r if 0 else r for r in art("""
OTTO............OTgO
OTtO............OtTO
.OtO............OtO.
""")])
            put(g, 8, 8, art("OgO OgO OgO"))
            put(g, 5, 15, art("OOO...OOO"))
            put(g, 6, 16, art("O.....O."))
            put(g, 8, 18, art(".OO. O..O"))
            put(g, 0, 22, art(".OO.. OTTO. .OOO."))
        else:           # 잎으로 얼굴 반쯤 가림
            for y, r in enumerate(up):
                put(g, -2 if y < 4 else -1 if y < 8 else 0, y, [r])
            put(g, 0, 11, POT)
            eyes2(g, (6, 12), 15, "l")
            put(g, 6, 18, art("OO"))
            put(g, 10, 11, art("..OOOO.... .OGGGGOO.. OGGGGGGGO. OgGGGGGGGO .OgggGGGGO ...OOOOOO."))
            put(g, 17, 6, SWEAT)
        out.append(g)
    return out


ROBO_HEAD = art("""
OOOOOOOOOOOOOOOO
OFFFFFFTTFFFFFfO
OFFFFFFTTFFFFFfO
OFOOOOFFFFOOOOfO
OFOCCOFFFFOCCOfO
OFOCCOFFFFOCCOfO
OFOOOOFFFFOOOOfO
OFFFFFFFFFFFFFfO
OFFFFOOOOOOFFFfO
OffffffffffffffO
OOOOOOOOOOOOOOOO
""")
ROBO_BODY = art("""
.OOO.OOOOOOOOOO.OOO.
OLLLOFFCFFFFCFfOLLLO
OMMMOFFFCFFCFFfOMMMO
OLLLOFFFFCCFFFfOLLLO
OMMMOFFFOOOOFFfOMMMO
.OOO.OFFOWWOFFO.OOO.
OSSSOOffOWWOffOOSSSO
.OOO.OOOOOOOOOO.OOO.
""")
ROBO_BODY = [r.replace("S", "T") for r in ROBO_BODY]


def robot():
    out = []
    for st in (0, 1, 2):
        g = on_chair()
        put(g, 0, 14, ROBO_BODY)
        if st == 0:
            put(g, 8, 0, art(".OO. OYYO .OO."))
            g[3][9] = "O"
            put(g, 2, 4, ROBO_HEAD)
        elif st == 1:   # 머리 상자가 기울고 뚜껑이 열림, 눈 하나가 떨어져 매달림
            for y, r in enumerate(ROBO_HEAD):   # 오른쪽 아래로 갸우뚱(5px 마다 1px)
                for x, ch in enumerate(r):
                    put(g, x + 3, y + 4 + x // 5, [ch])
            rect(g, 5, 7, 13, 7, "F")
            put(g, 5, 8, art("OOOOO. ODDDO. OCCCO. OOOOO."))              # 졸린 눈(배터리 부족)
            put(g, 12, 10, art("OOOOO ODDDO ODDDO OOOOO"))               # 꺼진 눈
            put(g, 8, 13, art("OOO. ...O"))
            put(g, 1, 1, art("...OOO.. ..OFFO.. .OFFO... OOOO...."))      # 열린 뚜껑
            put(g, 14, 1, art("..OO. .OYYO O.OO. O.... .O..."))          # 꺾인 안테나
        else:           # 눈 화면이 왼쪽, 안테나도 외면, 입은 일자
            put(g, 2, 0, art(".OO.... OYYO... .OOOO.. ....OO."))
            put(g, 1, 4, ROBO_HEAD)
            for x in (3, 10):
                put(g, x, 7, art("OOOOO OCDDO OCDDO OOOOO"))
            put(g, 6, 12, art("FFFFFF"))
            put(g, 4, 12, art("OOO"))
            put(g, 17, 4, SWEAT)
        out.append(g)
    return out


def balloon():
    out = []
    # 0 신나게 만세
    g = on_chair()
    put(g, 0, 0, art("""
......O.OO.O........
OO....OOYYOO......OO
OYO..OYYYYYYO....OYO
OYYO.OYYYYYYYO..OYYO
.OYO.OYOYYYOYO..OYO.
.OYYOOYOYYYOYO.OYYO.
..OYYOYYYYYYYYOYYO..
..OYYOYOOOOOYYOYYO..
...OYYYOWWWOYYYYO...
...OYYYYOOOYYYYYO...
....OYYYYYYYYYYO....
.....OTTTTTTTTO.....
.....OYYYYYYYYO.....
......OYYCYYCYYO....
......OYYYCCYYYO....
......OTTOOOOTTO....
.....OYYYOWWOYYO....
.....OYYYOWWOYYO....
.....OYYYOOOOYYO....
....OYYYYYYYYYYO....
....OTTTTTTTTTTO....
....OOOOOOOOOOOO....
"""))
    out.append(g)
    # 1 바람 빠짐: 허리가 꺾여 머리가 거꾸로 대롱
    g = on_chair()
    put(g, 0, 5, art("""
......OOOOOO........
....OOYYYYYYOO......
...OYYYTTTYYYYO.....
...OYYTOOOTTYYYO....
..OYYTO...OTYYYO....
..OYYO..OOOOTYYOOO..
..OYYO.OYYYYYYYYYYO.
..OTTO.OYYOOOOOOYYO.
..OYYYOOYYYYYYYYYYO.
..OYYYOOYOOYYYOOYYO.
..OTTTOOYYYYYYYYYYO.
...OYYYOOYYYYYYYYO..
...OTYYO.OOYYYYOO...
...OYYYYO.OTOTOO....
...OYYYYYOOYOYO.....
...OTTTTTO.O.O......
...OOOOOOO..........
"""))
    put(g, 0, 21, art(".OO. OYYO OTTO .OO."))
    put(g, 15, 1, art("..M. .M.. ..M. .M.."))
    out.append(g)
    # 2 시선 피함: 몸을 비틀어 왼쪽 보기, 팔은 뒤로, 휘파람
    g = on_chair()
    put(g, 0, 0, art("""
....O.OO.O..........
....OOYYOO..........
...OYYYYYYO.........
..OYYYYYYYYO........
..OWWWYYWWWO........
..OOWWYYOWWO........
..OOWWYYOWWO........
..OYYYYYYYYO........
..OYOOYYYYYO........
..OYOOYYYYYYO.......
..OTYYYYYYYYYOOO....
...OTTTTTTTYYYYYO...
....OYYYYYYYOYYYYO..
.....OYYCYYCYOOYYO..
.....OYYYCCYYYOYYO..
......OTTOOOOTOYO...
.....OYYYOWWOYYO....
.....OYYYOWWOYYO....
.....OYYYOOOOYYO....
....OYYYYYYYYYYO....
....OTTTTTTTTTTO....
....OOOOOOOOOOOO....
"""))
    put(g, 13, 1, SWEAT)
    out.append(g)
    return out


def snowman():
    out = []
    g = on_chair()
    put(g, 0, 0, art("""
......OOOOOOOO......
.....OBBBBBBBBO.....
.....OBbbbbbbBO.....
...OOOYYYYYYYYOOO...
..OBBBBBBBBBBBBBBO..
...OOOOOOOOOOOOOO...
...OWWWWWWWWWWLLO...
...OWWOOWWWOOWWLO...
...OWWOOWWWOOWWLO...
...OWWWWTTTTTOWLO...
...OWWOWWttOWWLLO...
....OWWOOOOWWLLO....
...OOCCCCCCCCCCOO...
Ot.OOCCCCCcCcCCO..tO
.OtOWOOOOOOCCcOO.tO.
..OtWWWWWWOCCOWLOt..
..OWWWWWWWOCCOWLLO..
..OWWWWOOWOCcOWLLO..
..OWWWWWWWOOOOWLLO..
..OWWWWOOWWWWWLLLO..
...OWWWWWWWWWLLLO...
....OOOOOOOOOOOO....
"""))
    out.append(g)
    g = on_chair()
    put(g, 0, 6, art("""
....OOOOOOOO........
...OBBBBBBBBO.......
...OBbbbbbbBOO......
.OOOYYYYYYYYYYOO....
OBBBBBBBBBBBBBBBO...
.OOOOOOOOOOOOOOO....
...OWWWWWWWWWLLO....
...OWOOWWWWOOWLO....
..OWWOOWWWWOOWLLO...
..OWWWWWWWWWWWLLO...
.OWWWWOOOOWWWWLLLO..
.OWWWOTTTTTOWWWLLO..
OCCCCCOttOCCCCCCCCO.
OWCCcCCOOCCCcCCCWLLO
OWWWWWWWWWWWOCCOLLLO
OLWWOLLWWWWOOCcOLLLO
.OLO.OLLLLOOOCCO.OLO
.OLO..OLLO..OOOO.OO.
..O....OO...........
"""))
    put(g, 0, 23, art("...OOOO........OOO.. ..OCCWWOOO...OCWWO. ...OOOOOO.....OOOO.."))
    out.append(g)
    g = on_chair()
    put(g, 0, 0, art("""
.....OOOOOOOO.......
....OBBBBBBBBO......
....OBbbbbbbBO......
..OOOYYYYYYYYOOO....
.OBBBBBBBBBBBBBBO...
..OOOOOOOOOOOOOO....
..OOWWWOWWWWWWLO....
..OOWWWOWWWWWWLO....
OOOOWWWOWWWWWWLO....
OTTTTTWWWWWWWLLO....
.OOttOWWWWWWWLLO....
...OWOOWWWWWLLO.....
...OOCCCCCCCCCCOO...
Ot.OOCCCCCcCcCCO..tO
.OtOWOOOOOOCCcOO.tO.
..OtWWWWWWOCCOWLOt..
..OWWWWWWWOCCOWLLO..
..OWWWWOOWOCcOWLLO..
..OWWWWWWWOOOOWLLO..
..OWWWWOOWWWWWLLLO..
...OWWWWWWWWWLLLO...
....OOOOOOOOOOOO....
"""))
    put(g, 17, 5, SWEAT)
    out.append(g)
    return out


# ---------------------------------------------------------------- 5 뿌듯한 얼굴 (16x7, face/* 규격)
def proud(p):
    g = [list(r) for r in src("face/%s_normal" % p)]
    for x0 in (3, 9):
        for x in range(x0, x0 + 4):
            for y in (3, 4):
                g[y][x] = "S"
    # 한쪽은 자신만만 반달눈, 한쪽은 윙크
    put(g, 3, 3, art("OOO. .OO."))
    put(g, 9, 3, art(".OO. O..O"))
    put(g, 6, 5, art("SSSOS"))
    put(g, 6, 5, art("SOOO"))
    g[4][10] = g[4][11] = "S"
    g[4][9] = g[4][12] = "O"
    g[5][10] = "S"
    g[4][8] = "S"
    return g


def main():
    for p in ("player_m", "player_f"):
        emit("near-sit-" + p, p, "character", (32, 30), (0.5, 1),
             list(zip(("near_sit_0", "near_sit_1"), near_sit(p))),
             "#1 간발의 차 착석. 0 미끄러짐(숨 참음, 오른쪽 진행), 1 고개 돌려 '휴'(의자 포함). 의자 자리에 놓음",
             [("near_sit", ["near_sit_0", "near_sit_0", "idle_up"] + ["near_sit_1"] * 5 + ["idle_up"], 10, 0)])
        emit("hop-" + p, p, "character", (28, 36), (0.5, 1), list(zip(("hop_0", "hop_1"), hop(p))),
             "#6 칼퇴 폴짝. 0 웅크림(예비·착지), 1 공중",
             [("hop", ["hop_0", "hop_0", "hop_1", "hop_1", "hop_1", "hop_0"], 10, 0)])
        emit("proud-" + p, "face", "character", (16, 7), (0.5, 2.714286), [(p + "_proud", proud(p))],
             "#5 뿌듯한 얼굴. face/* 규격과 같음")
    for t in ("teamlead_m", "teamlead_f"):
        emit("peek-" + t, t, "boss", (28, 26), (18 / 28, 1), list(zip(("peek_seat_0", "peek_seat_1"), peek(t))),
             "#2 자리 확인. 의자는 화면 왼쪽. 0 갸웃, 1 발견(든 손 = 그림 왼쪽 위에서 x 2~7, y 4~7)",
             [("peek_seat", ["idle_left"] + ["peek_seat_0"] * 4 + ["peek_seat_1"] * 7, 10, 0)])
    emit("spill", "fx", "misc", (48, 34), (0.5, 1), [("paper_spill_%d" % i, g) for i, g in enumerate(spill())],
         "#3 서류 쏟아짐. 플레이어와 같은 x·y, 앞에 겹침. 가운데 얼굴 자리는 비움",
         [("paper_spill", ["paper_spill_%d" % i for i in (0, 0, 1, 1, 2, 2, 2, 2)], 10, 0)])
    emit("slip", "ui", "ui", (20, 16), (0.5, 1),
         [("jacket_slip_%d" % i, [list(r) for r in art(s)]) for i, s in enumerate(SLIP)],
         "#7 재킷 흘러내림 3단계. furn/chair 와 바꿔 끼움")
    emit("shine", "fx", "misc", (32, 36), (0.5, 1), [("promo_shine_%d" % i, g) for i, g in enumerate(shine())],
         "#9 승진 반짝임. 인물 발밑 기준, 인물 뒤·앞 어디든",
         [("promo_shine", ["promo_shine_0", "promo_shine_1", "promo_shine_1", "promo_shine_2"], 8, 0)])
    idle, away = [], []
    for name, fn in (("cushion", cushions), ("bear", bear), ("plant", plant), ("robot", robot),
                     ("balloon", balloon), ("snowman", snowman)):
        a, b, c = fn()
        idle += [(name + "_0", a), (name + "_1", b)]
        away.append((name + "_away", c))
    emit("keeper", "keeper", "ui", (20, 26), (0.5, 1), idle + away,
         "의자 지킴이 6종. _0 보통, _1 막대 낮음, _away 팀장(화면 오른쪽) 시선 피함(#2). furn/chair 와 바꿔 끼움")


if __name__ == "__main__":
    main()
