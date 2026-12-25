#!/usr/bin/env python3
"""T-370 (REQ-048, D-242) 캐릭터 크기 3안 시안 생성기.

크기별(A 16x20 / B 20x26 / C 24x30) 플레이어(남·녀)와 팀장(남·녀)을
파라메트릭 도형 + 자동 외곽선으로 찍는다. 출력은 art/preview/req048/ 만.
결정론: 난수 없음, 같은 입력이면 같은 PNG.

의존성: Python 3 + Pillow(12.3.0에서 확인). 게임 빌드에는 쓰지 않음(미리보기 전용).

사용: python3 art/tools/t370_size_mock.py
"""
import io
import json
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "art", "preview", "req048")
PAL = json.load(open(os.path.join(ROOT, "art", "palette.json")))["colors"]


def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) + (255,)


COL = {k: rgb(v) for k, v in PAL.items()}

# ---------------------------------------------------------------- 크기 규격
# top: 머리 위 여백(삐침머리용), hh/hw: 머리 채움 높이/너비, th: 몸통 채움 높이,
# lh: 다리 채움 높이, tw: 바디별 몸통 채움 너비(팔 포함), armw: 팔 너비, sep: 팔-몸통 사이 외곽선
SIZES = {
    "A": dict(W=16, H=20, top=1, hh=8, hw=12, th=5, lh=3,
              tw={"A": 8, "B": 10}, armw=1, sep=False, legw=2, gap=2,
              eye=(1, 2), ed=2, rt={"A": 3, "B": 1}, rb=2, side_tw={"A": 6, "B": 7}),
    "B": dict(W=20, H=26, top=2, hh=10, hw=16, th=6, lh=5,
              tw={"A": 10, "B": 12}, armw=2, sep=True, legw=3, gap=2,
              eye=(2, 2), ed=2, rt={"A": 4, "B": 2}, rb=3, side_tw={"A": 7, "B": 8}),
    "C": dict(W=24, H=30, top=2, hh=12, hw=18, th=8, lh=5,
              tw={"A": 12, "B": 14}, armw=2, sep=True, legw=3, gap=2,
              eye=(2, 3), ed=3, rt={"A": 5, "B": 2}, rb=3, side_tw={"A": 8, "B": 9}),
}

CHARS = {
    "player_m": dict(body="A", cloth="shirt", cloth_sh="shirt_sh", lanyard="cool", hair="player", long=False),
    "player_f": dict(body="A", cloth="shirt", cloth_sh="shirt_sh", lanyard="cool", hair="player", long=True),
    "teamlead_m": dict(body="B", cloth="suit", cloth_sh="suit_sh", lanyard="point", hair="lead", long=False),
    "teamlead_f": dict(body="B", cloth="suit", cloth_sh="suit_sh", lanyard="point", hair="lead", long=True),
}


class Spr:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.px = {}

    def inb(self, x, y):
        return 0 <= x < self.w and 0 <= y < self.h

    def set(self, x, y, role):
        if self.inb(x, y):
            if role is None:
                self.px.pop((x, y), None)
            else:
                self.px[(x, y)] = role

    def get(self, x, y):
        return self.px.get((x, y))

    def part(self, mask, fill, ring="empty", keep=()):
        """mask 픽셀을 fill 로 칠하고 4방향 바깥 테두리를 외곽선으로.
        ring: 'empty'=빈 곳에만, 'all'=keep 역할 빼고 덮어씀, None=테두리 없음."""
        mask = set(p for p in mask if self.inb(*p))
        if ring:
            for (x, y) in mask:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    q = (x + dx, y + dy)
                    if q in mask or not self.inb(*q):
                        continue
                    cur = self.px.get(q)
                    if ring == "empty" and cur is not None:
                        continue
                    if cur in keep:
                        continue
                    self.px[q] = "outline"
        for (x, y) in mask:
            r = fill(x, y) if callable(fill) else fill
            if r is not None:
                self.px[(x, y)] = r

    def outline_pass(self):
        add = []
        for y in range(self.h):
            for x in range(self.w):
                if (x, y) in self.px:
                    continue
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    r = self.px.get((x + dx, y + dy))
                    if r is not None and r != "outline":
                        add.append((x, y))
                        break
        for p in add:
            self.px[p] = "outline"

    def image(self, gray=False):
        im = Image.new("RGBA", (self.w, self.h), (0, 0, 0, 0))
        for (x, y), r in self.px.items():
            c = COL[r]
            if gray:
                g = int(0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2])
                c = (g, g, g, 255)
            im.putpixel((x, y), c)
        return im


def rect(x0, y0, w, h):
    return {(x, y) for x in range(x0, x0 + w) for y in range(y0, y0 + h)}


def rrect(x0, y0, w, h, rt, rb):
    """둥근 사각형(위 반지름 rt, 아래 반지름 rb)."""
    s = set()
    for y in range(y0, y0 + h):
        for x in range(x0, x0 + w):
            ok = True
            for (cxr, cyr, r) in (
                (x0 + rt - 0.5, y0 + rt - 0.5, rt), (x0 + w - rt - 0.5, y0 + rt - 0.5, rt),
                (x0 + rb - 0.5, y0 + h - rb - 0.5, rb), (x0 + w - rb - 0.5, y0 + h - rb - 0.5, rb),
            ):
                if r <= 0:
                    continue
                inx = (x < cxr) if cxr < x0 + w / 2 else (x > cxr)
                iny = (y < cyr) if cyr < y0 + h / 2 else (y > cyr)
                if inx and iny and (x - cxr) ** 2 + (y - cyr) ** 2 > (r - 0.1) ** 2 + 0.3:
                    ok = False
            if ok:
                s.add((x, y))
    return s


# ---------------------------------------------------------------- 레이아웃
def layout(S, body, dy=0):
    W, H = S["W"], S["H"]
    cx = W // 2  # 중심은 cx-1 | cx 사이
    head_top = S["top"] + 1 + dy  # 머리 채움 첫 행
    head_bot = head_top + S["hh"] - 1
    torso_top = head_bot + 2
    torso_bot = torso_top + S["th"] - 1
    hw = S["hw"]
    hx0 = cx - hw // 2
    return dict(W=W, H=H, cx=cx, ht=head_top, hb=head_bot, tt=torso_top, tb=torso_bot,
                hx0=hx0, hx1=hx0 + hw - 1, leg_top=S["top"] + S["hh"] + 3 + S["th"],
                foot=H - 2)


# ---------------------------------------------------------------- 얼굴
def eyes_front(sp, S, L, kind, look=0, lead=False):
    """kind: normal / tense / relief / caught / narrow / wide / hidden"""
    ew, eh = S["eye"]
    cx, d = L["cx"], S["ed"]
    mouth_y = L["hb"] if S["W"] == 16 else L["hb"] - 1
    ey1 = mouth_y - (2 if S["W"] == 16 else 2)  # 눈 아래 행
    big = S["W"] > 16
    if S["W"] == 16:
        ey1 = mouth_y - 1
    ey0 = ey1 - eh + 1
    lx = cx - 1 - d - (ew - 1) + look
    rx = cx + d + look
    for ex in (lx, rx):
        if kind in ("normal", "tense", "narrow_eye"):
            for x in range(ex, ex + ew):
                for y in range(ey0, ey1 + 1):
                    sp.set(x, y, "outline")
            if big and kind != "narrow_eye":
                sp.set(ex + (ew - 1 if look < 0 else 0) if False else ex, ey0, "white") if ew > 1 else None
        elif kind == "relief":  # 감은 눈(아래로 볼록 ︶ 아닌 편안한 일자 + 끝 처짐)
            y = ey1
            for x in range(ex - (1 if big else 0), ex + ew + (1 if big else 0)):
                sp.set(x, y, "outline")
            if big:
                sp.set(ex - 1, y - 1, "outline") if ex == lx else sp.set(ex + ew, y - 1, "outline")
        elif kind == "caught" or kind == "wide":
            # 흰자 눈: 흰 사각 + 가운데 작은 동공 + 위 테두리(놀라 치켜뜸)
            ww, wh = (2, 2) if not big else (ew + 1, eh + 1)
            x0 = ex if not big else (ex - 1 if ex == lx else ex)
            if not big and ex == rx:
                x0 = ex - 1
            y0 = ey1 - wh + 1
            for x in range(x0, x0 + ww):
                for y in range(y0, ey1 + 1):
                    sp.set(x, y, "white")
                sp.set(x, y0 - 1, "outline")
            sp.set(x0 - 1, y0, "outline") if ex == lx else sp.set(x0 + ww, y0, "outline")
            px_ = x0 + (ww - 1 if ex == lx else 0) if not big else x0 + ww // 2 - (0 if ex == lx else 1) + (0 if ex == lx else 0)
            if big:
                px_ = x0 + (ww // 2 if ex == lx else (ww - 1) // 2)
            sp.set(px_, ey1 - (0 if not big else 1), "outline")
        elif kind == "narrow":  # 실눈(의심)
            y = ey1
            for x in range(ex - (1 if big else 0), ex + ew + (1 if big else 0)):
                sp.set(x, y, "outline")
            sp.set(ex + (ew - 1 if ex == lx else 0), y - 1, "outline") if big else None
    return dict(ey0=ey0, ey1=ey1, lx=lx, rx=rx, mouth_y=mouth_y, ew=ew)


def mouth(sp, S, L, kind, look=0):
    cx = L["cx"] + look
    y = L["hb"] if S["W"] == 16 else L["hb"] - 1
    big = S["W"] > 16
    if kind == "normal":
        sp.set(cx - 1, y, "skin_sh")
        sp.set(cx, y, "skin_sh")
        if big:
            sp.set(cx - 1, y, "dark")
            sp.set(cx, y, "dark")
    elif kind == "smile":
        if big:
            sp.set(cx - 2, y - 1, "dark")
            sp.set(cx + 1, y - 1, "dark")
        sp.set(cx - 1, y, "dark")
        sp.set(cx, y, "dark")
    elif kind == "wavy":
        if big:
            for i, x in enumerate(range(cx - 2, cx + 2)):
                sp.set(x, y - (i % 2), "dark")
        else:
            sp.set(cx - 1, y, "dark")
            sp.set(cx, y - 0, "skin_sh")
    elif kind == "o":
        sp.set(cx, y, "dark")
        if big:
            sp.set(cx - 1, y, "dark")
            sp.set(cx - 1, y - 1, "dark")
            sp.set(cx, y - 1, "dark")
    elif kind == "open":
        ow, oh = {16: (2, 1), 20: (2, 2), 24: (4, 2)}[S["W"]]
        x0 = cx - ow // 2
        for x in range(x0, x0 + ow):
            for yy in range(y - oh + 1, y + 1):
                sp.set(x, yy, "outline")
        if S["W"] >= 24:
            sp.set(cx - 1, y, "skin_sh"); sp.set(cx, y, "skin_sh")
    elif kind == "flat":
        for x in range(cx - (2 if big else 1), cx + (1 if big else 1)):
            sp.set(x, y, "dark")
        if big:
            sp.set(cx + 1, y - 1, "dark")


def brows(sp, S, L, E, kind="normal", look=0):
    """팀장 굵은 눈썹. kind normal / down(의심, 한쪽 내려감) / up(발견)"""
    big = S["W"] > 16
    bw = 2 if not big else 3
    bh = 1 if S["W"] < 24 else 2
    by = E["ey0"] - 2 - (bh - 1) + (0 if big else 1)
    if kind == "up":
        by -= 1
    for side, ex in (("l", E["lx"]), ("r", E["rx"])):
        x0 = ex - (1 if big else 0) if side == "l" else ex - (0 if not big else 0)
        if side == "l":
            x0 = ex + E["ew"] - bw + (0 if not big else 0)
        for i in range(bw):
            yy = by
            if kind == "down":
                # 왼쪽 눈썹은 안쪽이 내려가고(찌푸림), 오른쪽은 치켜올림
                if side == "l":
                    yy = by + (1 if i == bw - 1 else 0)
                else:
                    yy = by - (1 if i == bw - 1 else 0)
            for k in range(bh):
                sp.set(x0 + i, yy + k, "hair")


def sweat(sp, S, L, side="r"):
    x = L["hx1"] if side == "r" else L["hx0"]
    y = L["ht"] + 2
    if S["W"] == 16:
        sp.set(x + 1, y + 1, "cool")
        sp.set(x + 1, y + 2, "cool")
        sp.set(x + 1, y, "outline")
        sp.set(x + 2, y + 1, "outline")
        sp.set(x + 2, y + 2, "outline")
        sp.set(x + 1, y + 3, "outline")
        sp.set(x, y + 1, "outline") if (x, y + 1) not in sp.px else None
    else:
        big = S["W"] >= 24
        cells = [(0, 0), (0, 1), (1, 1), (0, 2), (1, 2)] + ([(0, 3), (1, 3)] if big else [])
        m = {(x + dx, y + dy) for dx, dy in cells}
        sp.part(m, lambda a, b: "white" if (a, b) == (x, y + 1) else "cool", ring="all",
                keep=())


def puff(sp, S, L):
    x = L["cx"] + (3 if S["W"] > 16 else 2)
    y = L["hb"] + (0 if S["W"] > 16 else 0)
    if S["W"] == 16:
        m = {(x + 1, y), (x + 2, y)}
    else:
        m = {(x + 1, y), (x + 2, y), (x + 3, y), (x + 2, y - 1), (x + 3, y - 1)}
        if S["W"] >= 24:
            m |= {(x + 4, y - 1), (x + 4, y)}
    m = {p for p in m if p[0] > L["hx1"]}
    sp.part(m, "white", ring="empty")


# ---------------------------------------------------------------- 머리카락
def hair_front(sp, S, L, C, kind="normal", hmask=None):
    hx0, hx1, ht, hb, cx = L["hx0"], L["hx1"], L["ht"], L["hb"], L["cx"]
    W = S["W"]
    big = W > 16
    # 앞머리 아래선(열별)
    E_y0 = (hb - 3 - S["eye"][1] + 1) if W > 16 else (hb - 1 - S["eye"][1] + 1)
    base = E_y0 - (2 if W > 16 else 2)  # 앞머리 기본 아래 행
    m = set()
    for x in range(hx0, hx1 + 1):
        i = x - hx0
        if C["hair"] == "player":
            # 톱니 앞머리 + 한 가닥
            b = base - (0 if i % 3 == 1 else 1)
            if x == cx - 2:
                b = base + 1
        else:
            # 팀장: 왼쪽 가르마에서 오른쪽으로 쓸어 넘긴 매끈한 앞머리
            part_x = hx0 + 3
            bh_ = 1 if W < 24 else 2
            brow_top = E_y0 - 2 - (bh_ - 1) + (0 if big else 1)
            lb = brow_top - 2
            if x <= part_x:
                b = lb
            else:
                b = lb + (1 if (x - part_x) < (3 if W > 16 else 2) else 0)
        # 옆머리
        side_w = 1 if W == 16 else 2
        if i < side_w or (hx1 - x) < side_w:
            b = max(b, E_y0 + (0 if W == 16 else 1))
            if C["hair"] == "lead":
                b = max(b, E_y0 + 1)
        for y in range(ht, b + 1):
            m.add((x, y))
    if hmask is not None:
        m &= hmask
    sp.part(m, "hair", ring=None)
    # 하이라이트·가르마
    if C["hair"] == "lead":
        part_x = hx0 + 3
        for y in range(ht, ht + (2 if W == 16 else 3)):
            sp.set(part_x, y, "mid")
    else:
        # 정수리 광택 1~2px
        sp.set(cx - 3, ht + 1, "dark")
        if big:
            sp.set(cx - 2, ht + 1, "dark")
            sp.set(cx - 4, ht + 2, "dark")
    # 긴 머리(L): 어깨까지
    if C["long"]:
        down = L["tt"] + (1 if W == 16 else 2)
        sw = 2 if W == 16 else 3
        lm = set()
        for x in list(range(hx0 - 1, hx0 - 1 + sw)) + list(range(hx1 + 2 - sw, hx1 + 2)):
            for y in range(E_y0 - 1, down + 1):
                lm.add((x, y))
        # 얼굴 영역과 겹치는 안쪽 열은 머리가 얼굴 옆선을 덮도록
        if C["hair"] == "player":
            # 끝이 바깥으로 뻗친 삐침
            lm.add((hx0 - 2, down))
            lm.add((hx1 + 2, down))
            lm.discard((hx0 - 1 + sw - 1, down))
            lm.discard((hx1 + 2 - sw, down))
        else:
            # 끝이 안으로 말린 단정한 단발
            lm.discard((hx0 - 1, down))
            lm.discard((hx1 + 1, down))
        sp.part(lm, "hair", ring="all", keep=("skin", "skin_sh", "hair"))
    # 실루엣 디테일
    top_ring = ht - 1
    if C["hair"] == "player":
        # 오른쪽 위 갈고리 삐침(아호게)
        if W == 16:
            sp.set(cx + 2, top_ring, "hair")
            sp.set(cx + 2, top_ring - 1, "outline")
            sp.set(cx + 3, top_ring - 1, "outline")
            sp.set(cx + 1, top_ring, "outline")
            sp.set(cx + 3, top_ring, "outline")
        else:
            hook = [(cx + 1, top_ring), (cx + 2, top_ring), (cx + 2, top_ring - 1), (cx + 3, top_ring - 1)]
            if W >= 24:
                hook += [(cx + 4, top_ring - 1)]
            sp.part(set(hook), "hair", ring="empty")
        # 왼쪽 옆머리 삐침
        y = E_y0 - 1
        sp.set(hx0 - 1, y, "hair")
        if big:
            sp.set(hx0 - 1, y - 1, "hair")
            sp.set(hx0 - 2, y - 1, "hair")
        if kind == "caught":
            # 곤두선 머리
            xs = [cx - 4, cx - 1, cx + 4] if big else [cx - 4, cx - 1, cx + 4]
            for x in xs:
                for k in range(1, (3 if big else 2)):
                    sp.set(x, top_ring - k + 1, "hair" if big else "outline")
    sp.set(0, 0, sp.get(0, 0))


def head_front(sp, S, L, C, face="normal", look=0):
    body = C["body"]
    m = rrect(L["hx0"], L["ht"], S["hw"], S["hh"], S["rt"][body], S["rb"])
    sp.part(m, "skin", ring="all")
    L["hmask"] = m
    # 턱 그림자
    for x in range(L["cx"] - 2, L["cx"] + 2):
        pass


# ---------------------------------------------------------------- 몸
def torso_front(sp, S, L, C, arms=("down", "down"), swing=(0, 0), hold=None):
    body = C["body"]
    cx, tt, tb = L["cx"], L["tt"], L["tb"]
    tw = S["tw"][body]
    aw = S["armw"]
    sep = S["sep"]
    core_w = tw - (2 * (aw + 1) if sep else 0)
    x0 = cx - core_w // 2
    m = rect(x0, tt, core_w, S["th"])

    def tfill(x, y):
        if y == tb:
            return C["cloth_sh"]
        if x == x0 or x == x0 + core_w - 1:
            return C["cloth_sh"] if not sep else C["cloth"]
        return C["cloth"]
    sp.part(m, tfill, ring="empty")
    # 깃·사원증
    if C["hair"] == "lead":
        # 흰 셔츠 V
        vh = 1 if S["W"] == 16 else 2
        for k in range(vh):
            for x in range(cx - 1 + k, cx + 1 - k):
                sp.set(x, tt + k, "white")
        if S["W"] > 16:
            sp.set(cx - 1, tt, "white"); sp.set(cx, tt, "white")
            sp.set(cx - 2, tt, "white"); sp.set(cx + 1, tt, "white")
    ln = C["lanyard"]
    sp.set(cx - 2, tt, ln)
    sp.set(cx + 1, tt, ln)
    sp.set(cx - 1, tt + 1, ln) if C["hair"] != "lead" or S["W"] > 16 else sp.set(cx - 2, tt + 1, ln)
    sp.set(cx, tt + 1, ln) if C["hair"] != "lead" or S["W"] > 16 else sp.set(cx + 1, tt + 1, ln)
    if S["W"] > 16:
        sp.set(cx - 2, tt + 1, ln) if C["hair"] == "lead" else None
        sp.set(cx + 1, tt + 1, ln) if C["hair"] == "lead" else None
    ch = 2 if S["W"] < 24 else 3
    cy = tt + 2
    for y in range(cy, cy + ch):
        for x in (cx - 1, cx):
            sp.set(x, y, "white")
    if S["W"] >= 24:
        sp.set(cx - 1, cy, ln); sp.set(cx, cy, ln)
    # 팔
    for side in (0, 1):
        mode = arms[side]
        sw = swing[side]
        if sep:
            ax = x0 - 1 - aw if side == 0 else x0 + core_w + 1
        else:
            ax = x0 if side == 0 else x0 + core_w - 1
        if mode == "down":
            a_top = tt + (1 if sep else 0)
            a_bot = tb + (1 if sep else 0) - sw
            am = rect(ax, a_top, aw, a_bot - a_top + 1)
            hand = S["armw"] if sep else 1
            hand_rows = 2 if S["W"] >= 24 else 1

            def af(x, y, a_bot=a_bot, hand_rows=hand_rows, side=side, ax=ax):
                if y > a_bot - hand_rows:
                    return "skin"
                if sep and ((side == 0 and x == ax) or (side == 1 and x == ax + aw - 1)):
                    return C["cloth_sh"]
                return C["cloth_sh"] if not sep else C["cloth"]
            if sep:
                sp.part(am, af, ring="all", keep=("hair",))
                # 어깨 이음: 팔 위 외곽선 대신 옷색
                for x in range(ax, ax + aw):
                    pass
            else:
                for (x, y) in am:
                    sp.set(x, y, af(x, y))
        elif mode == "up":
            pass  # 머리를 그린 뒤 raise_arms() 로 그림
        elif mode == "point":
            ax2 = ax + (0 if sep else 3)
            a_top = L["ht"] + 2
            am = rect(ax2, a_top, aw, tt - a_top + 2)
            sp.part(am, lambda x, y, a_top=a_top: "skin" if y < a_top + 2 else C["cloth_sh"], ring="all",
                    keep=("hair",))
            # 손가락
            sp.part({(ax2 + aw - 1, a_top - 1), (ax2 + aw - 1, a_top - 2)} if S["W"] > 16 else {(ax2, a_top - 1)},
                    "skin", ring="empty")
        elif mode == "none":
            pass
    return x0, core_w


def raise_arms(sp, S, L, C, sides=(0, 1), finger=False):
    """두 손 번쩍: 머리 바깥 양옆, 어깨에서 눈높이까지."""
    aw = S["armw"]
    for side in sides:
        x0 = L["hx0"] - aw if side == 0 else L["hx1"] + 1
        a_top = L["ht"] + (2 if S["W"] > 16 else 3)
        am = rect(x0, a_top, aw, L["tt"] + 1 - a_top)
        hr = 2 if S["W"] >= 20 else 1
        sp.part(am, lambda x, y: "skin" if y < a_top + hr else C["cloth_sh"], ring="all",
                keep=("hair", "skin", "white"))
        if finger:
            fx = x0 + (aw - 1 if side == 1 else 0)
            sp.part({(fx, a_top - 1)} | ({(fx, a_top - 2)} if S["W"] >= 24 else set()), "skin", ring="empty")


def legs_front(sp, S, L, dy, lift=(0, 0), squat=False):
    cx = L["cx"]
    lw, g = S["legw"], S["gap"]
    top = L["leg_top"] + dy
    for side in (0, 1):
        x0 = cx - g // 2 - lw if side == 0 else cx + g // 2
        if squat:
            x0 += -1 if side == 0 else 1
        bot = L["foot"] - lift[side]
        if bot < top:
            bot = top
        m = rect(x0, top, lw, bot - top + 1)
        shoe = S["W"] > 16

        def lf(x, y, bot=bot):
            if shoe and y == bot:
                return "outline"
            return "dark"
        sp.part(m, lf, ring="empty")
        if shoe and S["W"] >= 24:
            sp.set(x0 + (0 if side == 0 else lw - 1), bot, "mid")


# ---------------------------------------------------------------- 소품
def clipboard(sp, S, x, y, held_high=False):
    bw, bh = {16: (3, 5), 20: (4, 6), 24: (5, 7)}[S["W"]]
    m = rect(x, y, bw, bh)

    def f(a, b):
        if a == x or a == x + bw - 1 or b == y + bh - 1:
            return "wood"
        if b == y:
            return "mid" if a == x + bw // 2 else "wood"
        if S["W"] > 16 and (b - y) % 2 == 0 and a < x + bw - 1:
            return "light"
        return "white"
    sp.part(m, f, ring="all", keep=("skin",))


def spreadsheet(sp, S, x, y, w, h):
    m = rect(x, y, w, h)

    def f(a, b):
        if b == y:
            return "light"
        if (a - x) % 3 == 2 or (b - y) % 2 == 0:
            return "light"
        if (a - x) // 3 == 1 and (b - y) == 3:
            return "green"
        return "white"
    sp.part(m, f, ring="all", keep=())


# ---------------------------------------------------------------- 프레임 조립
def frame_front(S, C, face="normal", walk=None, pose=None):
    sp = Spr(S["W"], S["H"])
    dy = 0
    lift = (0, 0)
    swing = (0, 0)
    if walk is not None:
        dy, lift, swing = [
            (0, (1, 0), (1, -1)),
            (1, (0, 0), (0, 0)),
            (0, (0, 1), (-1, 1)),
            (1, (0, 0), (0, 0)),
        ][walk]
    squat = False
    if pose == "hide":
        L0 = layout(S, C["body"], 0)
        dy = (L0["foot"] - 2 - L0["tb"]) if C["hair"] == "player" else 0
        squat = C["hair"] == "player"
    L = layout(S, C["body"], dy)
    L["leg_top"] = layout(S, C["body"], 0)["leg_top"]
    lead = C["hair"] == "lead"
    # 다리
    if not squat:
        legs_front(sp, S, L, dy, lift, squat)
    # 몸통·팔
    arms = ("down", "down")
    if face == "caught":
        arms = ("up", "up")
    if face == "found":
        arms = ("down", "none")
    if pose == "hide":
        arms = ("none", "none")
    hold_clip = lead and pose != "hide"
    torso_front(sp, S, L, C, arms=arms, swing=swing)
    if squat:
        # 쪼그려 앉은 무릎: 몸통 아래 양옆으로 벌어진 짧은 다리
        lw = S["legw"]
        for side in (0, 1):
            x0 = L["cx"] - S["gap"] // 2 - lw - 1 if side == 0 else L["cx"] + S["gap"] // 2 + 1
            m = rect(x0, L["tb"], lw, L["foot"] - L["tb"] + 1)
            sp.part(m, lambda x, y: "outline" if (S["W"] > 16 and y == L["foot"]) else "dark", ring="all")
    # 머리
    head_front(sp, S, L, C)
    look = 0
    kind_e, kind_m, bk = "normal", "normal", "normal"
    if face == "tense":
        kind_e, kind_m, look = "normal", "wavy", -1
    elif face == "relief":
        kind_e, kind_m = "relief", "o"
    elif face == "caught":
        kind_e, kind_m = "caught", "open"
    elif face == "look":
        kind_e, kind_m, look = "normal", "normal", -1
    elif face == "suspect":
        kind_e, kind_m, bk = "narrow", "flat", "down"
    elif face == "found":
        kind_e, kind_m, bk = "wide", "open", "up"
    if pose == "hide":
        kind_e = "narrow" if lead else "normal"
        bk = "down" if lead else "normal"
        look = 0 if lead else 1
    E = eyes_front(sp, S, L, kind_e, look=look if kind_e != "normal" or face in ("tense", "look") or pose else 0, lead=lead)
    if kind_e == "normal" and look != 0:
        pass
    mouth(sp, S, L, kind_m, look=0)
    hair_front(sp, S, L, C, kind=face, hmask=L["hmask"])
    if face == "caught":
        raise_arms(sp, S, L, C)
    if face == "found":
        raise_arms(sp, S, L, C, sides=(1,), finger=True)
    if lead:
        brows(sp, S, L, E, bk)
    if face == "tense" or (pose == "hide" and not lead):
        sweat(sp, S, L)
    if face == "relief":
        puff(sp, S, L)
    # 결재판
    if hold_clip and face != "found":
        bw = {16: 3, 20: 4, 24: 5}[S["W"]]
        tw = S["tw"]["B"]
        x = L["cx"] + tw // 2 - (1 if not S["sep"] else 0)
        clipboard(sp, S, min(x, S["W"] - bw - 1), L["tt"] + (1 if S["W"] == 16 else 2))
    if face == "found" and lead:
        # 결재판은 왼손(화면 왼쪽)으로 옮겨 듦
        bw = {16: 3, 20: 4, 24: 5}[S["W"]]
        x = L["cx"] - S["tw"]["B"] // 2 - bw + (1 if not S["sep"] else 0)
        clipboard(sp, S, max(1, x), L["tt"] + (1 if S["W"] == 16 else 2))
    if pose == "hide":
        if lead:
            bw, bh = {16: (6, 4), 20: (8, 5), 24: (10, 6)}[S["W"]]
            y = L["hb"] - (2 if S["W"] == 16 else 2)
            x = L["cx"] - bw // 2
            m = rect(x, y, bw, bh)

            def f(a, b):
                if a in (x, x + bw - 1) or b == y + bh - 1:
                    return "wood"
                if b == y:
                    return "mid" if a in (L["cx"] - 1, L["cx"]) else "wood"
                return "light" if (b - y) % 2 == 0 else "white"
            sp.part(m, f, ring="all")
            # 양손
            for hx in (x - 1, x + bw):
                sp.part({(hx, y + 1), (hx, y + 2)}, "skin", ring="empty")
        else:
            w = {16: 10, 20: 12, 24: 14}[S["W"]]
            h = {16: 5, 20: 6, 24: 7}[S["W"]]
            y = L["hb"] - 1
            spreadsheet(sp, S, L["cx"] - w // 2, y, w, h)
            for hx in (L["cx"] - w // 2 - 1, L["cx"] + w // 2):
                sp.part({(hx, y + 1), (hx, y + 2)}, "skin", ring="empty")
    sp.outline_pass()
    return sp


# ---------------------------------------------------------------- 옆모습(오른쪽)
def frame_side(S, C, walk=0):
    sp = Spr(S["W"], S["H"])
    dy, spread, arm = [
        (1, 1, -1),
        (0, 0, 0),
        (1, -1, 1),
        (0, 0, 0),
    ][walk]
    lifted = {1: "far", 3: "near"}.get(walk)
    L = layout(S, C["body"], dy)
    leg_top0 = layout(S, C["body"], 0)["leg_top"]
    W = S["W"]
    big = W > 16
    cx = L["cx"]
    stw = S["side_tw"][C["body"]]
    tx0 = cx - stw // 2
    s = {16: 1, 20: 2, 24: 2}[W] * spread
    lw = S["legw"]
    top = leg_top0 + dy

    def leg(off, lift, role):
        m = set()
        bot = L["foot"] - lift
        n = bot - top
        for k, y in enumerate(range(top, bot + 1)):
            xo = round(off * k / max(1, n))
            for x in range(cx - lw // 2 - (0 if lw % 2 else 0) + xo - (1 if lw == 2 else 1),
                           cx - lw // 2 + xo - (1 if lw == 2 else 1) + lw):
                m.add((x, y))
        # 발끝(앞쪽=오른쪽)
        xs = [p[0] for p in m if p[1] == bot]
        m.add((max(xs) + 1, bot))
        return m, bot
    far, fb = leg(-s if spread else 0, 1 if lifted == "far" else 0, "dark")
    sp.part(far, lambda x, y: "outline" if (big and y == fb) else "hair", ring="empty")
    near, nb = leg(s if spread else 0, 1 if lifted == "near" else 0, "dark")
    sp.part(near, lambda x, y: "outline" if (big and y == nb) else "dark", ring="all")
    # 몸통
    m = rect(tx0, L["tt"], stw, S["th"])
    sp.part(m, lambda x, y: C["cloth_sh"] if y == L["tb"] else C["cloth"], ring="empty")
    # 깃/줄: 가슴 앞
    fx = tx0 + stw - 1
    sp.set(fx, L["tt"] + 1, C["lanyard"])
    sp.set(fx, L["tt"] + 2, "white")
    if C["hair"] == "lead":
        sp.set(fx, L["tt"], "white")
        if big:
            sp.set(fx - 1, L["tt"], "white")
    if W >= 24:
        sp.set(fx, L["tt"] + 3, "white")
    # 머리
    hw = S["hw"] - (2 if W == 16 else 2)
    hx0 = cx - hw // 2 + (0 if W == 16 else 0)
    hm = rrect(hx0, L["ht"], hw, S["hh"], S["rt"][C["body"]], S["rb"])
    sp.part(hm, "skin", ring="all")
    hx1 = hx0 + hw - 1
    ht, hb = L["ht"], L["hb"]
    eh = S["eye"][1]
    ey1 = hb - (1 if W == 16 else 2)
    ey0 = ey1 - eh + 1
    # 머리카락: 뒤쪽(왼쪽)과 위
    base = ey0 - 2
    back_w = hw // 2 - (1 if W == 16 else 2)
    hm2 = set()
    for x in range(hx0, hx1 + 1):
        i = x - hx0
        if i < back_w:
            b = hb - (1 if W == 16 else 2)
            if C["long"]:
                b = hb
        else:
            if C["hair"] == "player":
                b = base - (0 if (x - hx0) % 3 == 1 else 1)
            else:
                b = base - 1 + (1 if x > hx1 - 2 else 0)
        for y in range(ht, b + 1):
            hm2.add((x, y))
    sp.part(hm2 & hm, "hair", ring=None)
    # 귀
    ear_x = hx0 + back_w
    sp.set(ear_x, ey1, "skin")
    sp.set(ear_x, ey1 - 1, "skin_sh") if big else None
    sp.set(ear_x, ey0 if big else ey1 - 1, "skin")
    # 눈·입
    ex = hx1 - (2 if W == 16 else 3)
    for y in range(ey0, ey1 + 1):
        for x in range(ex, ex + (1 if W < 24 else 1)):
            sp.set(x, y, "outline")
    if W >= 20:
        sp.set(ex + 1, ey0, "white") if False else None
    sp.set(hx1, hb - (0 if W == 16 else 1), "skin_sh")
    if big:
        sp.set(hx1 - 1, hb - 1, "dark")
    if C["hair"] == "lead":
        bw = 2 if W < 24 else 3
        for i in range(bw):
            sp.set(ex - bw + 2 + i, ey0 - 2 + (0 if W > 16 else 1), "hair")
            if W >= 24:
                sp.set(ex - bw + 2 + i, ey0 - 3, "hair")
        sp.set(hx0 + back_w + 1, ht, "mid")
        sp.set(hx0 + back_w + 1, ht + 1, "mid")
    # 긴 머리: 뒤로 어깨까지
    if C["long"]:
        down = L["tt"] + (1 if W == 16 else 2)
        lm = set()
        for x in range(hx0 - 1, hx0 - 1 + (2 if W == 16 else 3)):
            for y in range(hb - 2, down + 1):
                lm.add((x, y))
        if C["hair"] == "player":
            lm.add((hx0 - 2, down))
        sp.part(lm, "hair", ring="all", keep=("skin", "hair"))
    # 실루엣
    top_ring = ht - 1
    if C["hair"] == "player":
        if W == 16:
            sp.set(cx + 1, top_ring, "hair")
            sp.set(cx + 1, top_ring - 1, "outline"); sp.set(cx + 2, top_ring - 1, "outline")
            sp.set(cx + 2, top_ring, "outline")
        else:
            hook = [(cx, top_ring), (cx + 1, top_ring), (cx + 1, top_ring - 1), (cx + 2, top_ring - 1)]
            sp.part(set(hook), "hair", ring="empty")
        # 뒤통수 삐침
        sp.set(hx0 - 1, ht + 2, "hair")
        if big:
            sp.set(hx0 - 2, ht + 2, "hair")
            sp.set(hx0 - 1, ht + 3, "hair")
    # 팔(가까운 팔)
    aw = S["armw"]
    ax = cx - aw // 2 - 1 + arm * (1 if W == 16 else 1)
    a_top = L["tt"] + (0 if W == 16 else 1)
    a_bot = L["tb"] + (0 if W == 16 else 1)
    am = set()
    for k, y in enumerate(range(a_top, a_bot + 1)):
        xo = round(arm * k / max(1, a_bot - a_top)) * (1 if W == 16 else 2)
        for x in range(ax + xo, ax + xo + aw):
            am.add((x, y))
    hand_rows = 2 if W >= 24 else 1
    sp.part(am, lambda x, y: "skin" if y > a_bot - hand_rows else C["cloth_sh"],
            ring=None)
    if big:
        # 팔 뒤쪽 선만 외곽선으로(몸통과 분리)
        for (x, y) in am:
            if (x - 1, y) not in am and y < a_bot - hand_rows + 1:
                sp.set(x - 1, y, "outline") if sp.get(x - 1, y) not in (None,) else None
    if C["hair"] == "lead":
        hxs = [p[0] for p in am if p[1] == a_bot]
        bx = max(hxs) + 1
        bh = {16: 5, 20: 6, 24: 7}[W]
        cm = rect(bx, a_bot - bh + 2, 2 if W > 16 else 1, bh)
        sp.part(cm, lambda x, y: "wood" if x == bx else "white", ring="all", keep=("skin",))
    sp.outline_pass()
    return sp


def build_char(S, C):
    lead = C["hair"] == "lead"
    faces = ["look", "suspect", "found"] if lead else ["normal", "tense", "relief", "caught"]
    out = {}
    for f in faces:
        out["face_" + f] = frame_front(S, C, face=f)
    for i in range(4):
        out["walk_down_%d" % i] = frame_front(S, C, walk=i)
    for i in range(4):
        out["walk_right_%d" % i] = frame_side(S, C, walk=i)
    out["hide"] = frame_front(S, C, pose="hide")
    return out


# ---------------------------------------------------------------- 출력
def font(sz):
    try:
        return ImageFont.load_default(size=sz)
    except TypeError:
        return ImageFont.load_default()


def make_sheet(allf):
    """1x 시트: 행 = 크기안 x 캐릭터, 열 = 프레임. 4배 확대본도 저장."""
    cell = (28, 34)
    cols = 13
    rows = []
    for sk in "ABC":
        for ck in CHARS:
            rows.append((sk, ck))
    lab_w = 0
    Wd = cols * cell[0] + 4
    Hd = len(rows) * cell[1] + 4 + 3 * 6
    sheet = Image.new("RGBA", (Wd, Hd), COL["wall"])
    sheet_g = Image.new("RGBA", (Wd, Hd), (225, 225, 225, 255))
    y = 2
    keys_order = {}
    for ri, (sk, ck) in enumerate(rows):
        fr = allf[sk][ck]
        keys = list(fr.keys())
        keys_order[(sk, ck)] = keys
        if ri > 0 and rows[ri - 1][0] != sk:
            y += 6
        for i, k in enumerate(keys):
            sp = fr[k]
            x = 2 + i * cell[0] + (cell[0] - sp.w) // 2
            yy = y + (cell[1] - sp.h) - 2
            im = sp.image()
            sheet.alpha_composite(im, (x, yy))
            sheet_g.alpha_composite(sp.image(gray=True), (x, yy))
        y += cell[1]
    return sheet, sheet_g, rows, keys_order, cell


def label_x4(img4, rows, cell, keys_order, title):
    """4배 이미지 위에 라벨 띠를 붙인다."""
    pad_l, pad_t = 190, 70
    big = Image.new("RGBA", (img4.width + pad_l, img4.height + pad_t), (250, 250, 252, 255))
    big.alpha_composite(img4, (pad_l, pad_t))
    d = ImageDraw.Draw(big)
    f = font(18)
    fs = font(13)
    d.text((10, 8), title, fill=(22, 21, 43, 255), font=font(22))
    first = keys_order[rows[0]]
    lead_keys = keys_order[rows[2]]
    for i, k in enumerate(first):
        d.text((pad_l + 8 + i * cell[0] * 4, 40), k.replace("face_", "").replace("walk_", "w_"), fill=(59, 58, 94, 255), font=fs)
    for i, k in enumerate(lead_keys[:3]):
        d.text((pad_l + 8 + i * cell[0] * 4, 54), "(lead) " + k.replace("face_", ""), fill=(122, 79, 224, 255), font=fs)
    y = pad_t + 8
    for ri, (sk, ck) in enumerate(rows):
        if ri > 0 and rows[ri - 1][0] != sk:
            y += 24
        sz = SIZES[sk]
        d.text((10, y + 50), "%s %dx%d" % (sk, sz["W"], sz["H"]), fill=(22, 21, 43, 255), font=f)
        d.text((10, y + 74), ck, fill=(59, 58, 94, 255), font=fs)
        y += cell[1] * 4
    return big


def frame_from_sheet(key):
    d = json.load(open(os.path.join(ROOT, "game", "assets", "sprites", "sheet.json")))["frames"]
    im = Image.open(os.path.join(ROOT, "game", "assets", "sprites", "sheet.png")).convert("RGBA")
    f = d[key]["frame"]
    return im.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"]))


def make_scene(allf):
    """논리 180x320 사무실에 세 안을 띠 3개로 나란히(위에서 A, B, C)."""
    W, H = 180, 320
    sc = Image.new("RGBA", (W, H), COL["floor"])
    floor = frame_from_sheet("tile/floor")
    wall_face = frame_from_sheet("tile/wall_face")
    wall_cap = frame_from_sheet("tile/wall_cap")
    desk = frame_from_sheet("furn/desk_monitor")
    desk2 = frame_from_sheet("furn/desk_papers")
    chair = frame_from_sheet("furn/chair")
    for ty in range(0, H, 16):
        for tx in range(0, W + 16, 16):
            sc.alpha_composite(floor, (tx, ty)) if tx + 16 <= W else sc.alpha_composite(floor.crop((0, 0, W - tx, 16)), (tx, ty)) if tx < W else None
    # 윗벽
    for tx in range(0, W, 16):
        im = wall_cap if True else wall_face
        sc.alpha_composite(wall_cap.crop((0, 0, min(16, W - tx), 16)), (tx, 0))
        sc.alpha_composite(wall_face.crop((0, 0, min(16, W - tx), 16)), (tx, 16))
    band_h = 96
    for bi, sk in enumerate("ABC"):
        y0 = 32 + bi * band_h
        base = y0 + 64  # 발밑선
        # 책상 한 칸(타일 16) + 의자
        sc.alpha_composite(desk, (8, base - 16 - 14))
        sc.alpha_composite(desk2, (24, base - 16 - 14))
        sc.alpha_composite(chair, (16, base - 14 + 2))
        # 숨은 플레이어(책상 옆)
        hid = allf[sk]["player_m"]["hide"].image()
        sc.alpha_composite(hid, (44 - hid.width // 2, base + 2 - hid.height))
        xs = [72, 98, 124, 152]
        for x, ck in zip(xs, CHARS):
            fr = allf[sk][ck]
            k = "face_normal" if "face_normal" in fr else "face_look"
            im = fr[k].image()
            sc.alpha_composite(im, (x - im.width // 2, base - im.height))
        # 걷는 옆모습(플레이어 여) 하나 더 — 이동 장면 느낌
        im = allf[sk]["player_f"]["walk_right_0"].image()
        sc.alpha_composite(im, (52 - im.width // 2, base + 30 - im.height))
        im = allf[sk]["teamlead_m"]["walk_right_2"].image().transpose(Image.FLIP_LEFT_RIGHT)
        sc.alpha_composite(im, (132 - im.width // 2, base + 30 - im.height))
    return sc


def main():
    os.makedirs(OUT, exist_ok=True)
    allf = {sk: {ck: build_char(S, C) for ck, C in CHARS.items()} for sk, S in SIZES.items()}
    sheet, sheet_g, rows, keys_order, cell = make_sheet(allf)
    sheet.save(os.path.join(OUT, "sheet-1x.png"))
    x4 = sheet.resize((sheet.width * 4, sheet.height * 4), Image.NEAREST)
    label_x4(x4, rows, cell, keys_order, "T-370 REQ-048 size options A/B/C (x4)").save(os.path.join(OUT, "sheet-x4.png"))
    g4 = sheet_g.resize((sheet_g.width * 4, sheet_g.height * 4), Image.NEAREST)
    label_x4(g4, rows, cell, keys_order, "T-370 grayscale check (x4)").save(os.path.join(OUT, "sheet-gray-x4.png"))
    sc = make_scene(allf)
    sc.save(os.path.join(OUT, "scene-compare-1x.png"))
    s4 = sc.resize((sc.width * 4, sc.height * 4), Image.NEAREST)
    d = ImageDraw.Draw(s4)
    for bi, sk in enumerate("ABC"):
        S = SIZES[sk]
        y = (32 + bi * 96) * 4 + 8
        d.rectangle((6, y - 2, 150, y + 26), fill=(255, 255, 255, 220))
        d.text((12, y), "%s %dx%d" % (sk, S["W"], S["H"]), fill=(22, 21, 43, 255), font=font(22))
    s4.save(os.path.join(OUT, "scene-compare.png"))
    # 용량 추정용: 크기별 프레임만 모은 팔레트 PNG
    stats = {}
    for sk, S in SIZES.items():
        ims = [sp.image() for ck in CHARS for sp in allf[sk][ck].values()]
        n = len(ims)
        cols = 16
        pk = Image.new("RGBA", (cols * (S["W"] + 1), ((n + cols - 1) // cols) * (S["H"] + 1)), (0, 0, 0, 0))
        for i, im in enumerate(ims):
            pk.alpha_composite(im, ((i % cols) * (S["W"] + 1), (i // cols) * (S["H"] + 1)))
        buf = io.BytesIO()
        pk.quantize(colors=32, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(buf, "PNG", optimize=True)
        stats[sk] = dict(frames=n, bytes=len(buf.getvalue()))
    json.dump(stats, open(os.path.join(OUT, "_pack-stats.json"), "w"), indent=1, sort_keys=True)
    print(json.dumps(stats))


if __name__ == "__main__":
    main()
