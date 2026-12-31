#!/usr/bin/env python3
"""T-434 미리보기 → art/preview/req054/. 원본 JSON 을 렌더해 1배·4배 PNG, 순서 띠, 움직이는 GIF 를 만든다.
GIF 저장에만 Pillow 를 쓴다(게임 출력과 무관, 확인한 버전 13.0.0).

  python3 art/tools/t434_preview.py
"""
import os
import sys

from PIL import Image

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ART, "tools"))
import pixelgen as pg  # noqa: E402

pal = pg.load_json(os.path.join(ART, "palette.json"))
col = {k: pg.hex_rgba(v) for k, v in pal["colors"].items()}
legend = pg.load_json(os.path.join(ART, "src", "legend.json"))["keys"]
frames, _, errs = pg.load_sprites(os.path.join(ART, "src"), legend)
assert not errs, errs
F = {}
for f in frames:
    c = pg.render(f, legend, col)
    im = Image.new("RGBA", (c.w, c.h))
    im.putdata([tuple(p) for p in c.px])
    F[f["key"]] = (im, f["origin"] or (0.5, 0.5))
OUT = os.path.join(ART, "preview", "req054")
os.makedirs(OUT, exist_ok=True)
FLOOR = col["floor"]
MS = 50


def put(im, key, x, y, flip=False, crop=None):
    """원점(anchor)을 (x, y)에 맞춰 찍는다."""
    s, (ax, ay) = F[key]
    ox, oy = round(s.width * ax), round(s.height * ay)
    if flip:
        s, ox = s.transpose(Image.Transpose.FLIP_LEFT_RIGHT), s.width - ox
    if crop:
        top = crop[0]
        s = s.crop((0, top, s.width, crop[1]))
        oy -= top
    layer = Image.new("RGBA", im.size)
    layer.paste(s, (round(x) - ox, round(y) - oy))
    im.alpha_composite(layer)


def rect(im, x, y, w, h, c):
    im.paste(col[c], (x, y, x + w, y + h))


def new(w, h, c=None):
    return Image.new("RGBA", (w, h), c or FLOOR)


def save(im, name):
    im.save(os.path.join(OUT, name + "-x1.png"))
    im.resize((im.width * 4, im.height * 4), Image.Resampling.NEAREST).save(os.path.join(OUT, name + "-x4.png"))


def export(name, seq, picks):
    """seq = 50ms 간격 장면들. picks = 띠에 넣을 번호. 끝에 0.8초 머문다."""
    pals = [s.convert("RGB").resize((s.width * 4, s.height * 4), Image.Resampling.NEAREST) for s in seq]
    pals = [p.quantize(64, dither=Image.Dither.NONE) for p in pals]
    pals[0].save(os.path.join(OUT, name + ".gif"), save_all=True, append_images=pals[1:],
                 duration=[MS] * (len(seq) - 1) + [800], loop=0, disposal=1)
    w, h = seq[0].size
    st = new((w + 2) * len(picks) - 2, h, col["outline"])
    for i, p in enumerate(picks):
        st.paste(seq[p], (i * (w + 2), 0))
    save(st, name + "-strip")


def ease(a, b, t):
    t = min(1, max(0, t))
    return a + (b - a) * (1 - (1 - t) ** 2)


def near_sit(p, t_, w=96):
    seq = []
    for i in range(26):
        im = new(w, 62)
        put(im, "furn/desk_monitor", 32, 24)
        tx = ease(94, 66, i / 9)
        x, y = 32, 50
        if i < 4:
            x, k = round(ease(4, 34, i / 3)), "near_sit_0"
        elif i < 6:
            x, k = 34 - (i - 4), "idle_up"
        elif i < 16:
            k = "near_sit_1"
            y += 1 if i == 6 else 0
        else:
            k = "idle_up"
        if k == "idle_up":
            put(im, "furn/chair", x, y)
        put(im, t_ + ("/walk_left_%d" % (i // 3 % 4) if i < 9 else "/idle_left"), tx, 50)
        put(im, p + "/" + k, x, y)
        seq.append(im)
    return seq


def window(im, x, y, i, t_, keeper=None):
    """내 자리 창 48x34. i = 50ms 번호(1.2초 = 24)."""
    w = new(46, 32, col["wall"])
    rect(w, 0, 24, 46, 8, "floor")
    cx, by = 11, 30
    held = i >= 11
    if keeper:
        k = "keeper/%s_%s" % (keeper, "0" if i < 7 else "away")
        put(w, k, cx - (1 if 7 <= i < 9 else 0), by)
    else:
        put(w, "furn/chair", cx, by)
        lift = min(9, max(0, (i - 9) * 3)) + (i % 2 if 14 <= i < 17 else 0)
        # 재킷만(의자 다리 제외)
        put(w, "ui/jacket_on_chair_0", cx - (2 if held else 0), by - lift, crop=(0, 11) if i >= 9 else None)
    if i < 3:
        put(w, t_ + "/walk_left_%d" % i, 46 - i * 4, by)
    else:
        put(w, t_ + ("/peek_seat_1" if held else "/peek_seat_0"), (34 if keeper else 28) + (1 if 11 <= i < 13 else 0), by)
    im.paste(col["outline"], (x, y, x + 48, y + 34))
    im.paste(w, (x + 1, y + 1))


def spill(p):
    seq = []
    for i in range(24):
        im = new(64, 52)
        k = 0 if i < 4 else 1 if i < 8 else 2
        put(im, p + ("/caught" if i < 9 else "/idle_down"), 32, 46)
        if i >= 9:
            put(im, "face/%s_relief" % p, 32, 46)
        put(im, "ui/star_8", 42 if i < 9 else 40, 30 if i < 9 else 38)
        put(im, "fx/paper_spill_%d" % k, 32 + (i % 2 if k == 0 else 0), 46 + (1 if i == 8 else 0))
        seq.append(im)
    return seq


def safe(p):
    seq = []
    for i in range(20):
        im = new(48, 48)
        put(im, p + "/idle_down", 24, 44)
        put(im, "face/%s_%s" % (p, "tense" if i < 8 else "relief"), 24, 44 + (0))
        if i < 12:
            put(im, "fx/sweat/drop_%d" % min(2, i // 3), 24, 44)
        seq.append(im)
    return seq


def read_it(p):
    seq = []
    for i in range(22):
        im = new(80, 44)
        put(im, "teamlead_m/idle_right" if i < 16 else "teamlead_m/idle_down", 12, 40)
        x = 32 + min(i, 11) * 3
        if i < 11:
            for j, (dx, ln) in enumerate(((12, 7), (15, 5))):
                if i > 2 + j:
                    rect(im, x - dx - ln, 38 - j * 3, ln, 1, "white")
            put(im, p + "/walk_right_%d" % (i // 2 % 4), x, 40)
        else:
            put(im, p + "/idle_down", 65, 40)
            put(im, "face/%s_proud" % p, 65, 40)
        seq.append(im)
    return seq


def hop(p):
    seq = []
    lift = [0, 0, 0, 0, 3, 5, 6, 6, 5, 3, 0, 0, 0]
    for i in range(24):
        im = new(48, 58, col["wall_sh"])
        rect(im, 0, 48, 48, 10, "floor")
        if i < 4 or 10 <= i < 13:
            put(im, p + "/hop_0", 24, 54)
        elif i < 10:
            put(im, p + "/hop_1", 24, 54 - lift[i])
        else:
            put(im, p + "/wave", 24, 54)
        seq.append(im)
    return seq


def slip():
    seq = []
    for i in range(40):
        im = new(32, 48)
        r = 1 - i / 42
        put(im, "furn/desk_monitor", 16, 26)
        k = "ui/jacket_on_chair_0" if r > .45 else "ui/jacket_slip_%d" % (0 if r > .3 else 1 if r > .15 else 2)
        put(im, k, 16, 42)
        s = F["ui/seat_bar_frame"][0]
        im.alpha_composite(s, (6, 2))
        rect(im, 7, 3, max(1, round(18 * r)), 2, "cool" if r > .3 else "point2")
        seq.append(im)
    return seq


def shine(p):
    seq = []
    for i in range(16):
        im = new(44, 48)
        k = 0 if i < 3 else 1 if i < 8 else 2 if i < 12 else None
        put(im, p + "/idle_down", 22, 44)
        put(im, "face/%s_proud" % p, 22, 44) if i >= 3 else None
        if k is not None:
            put(im, "fx/promo_shine_%d" % k, 22, 44)
        seq.append(im)
    return seq


def beside(*seqs):
    out = []
    for fr in zip(*seqs):
        im = new(sum(f.width + 2 for f in fr) - 2, max(f.height for f in fr), col["mid"])
        x = 0
        for f in fr:
            im.paste(f, (x, 0))
            x += f.width + 2
        out.append(im)
    return out


KEEP = ("cushion", "bear", "plant", "robot", "balloon", "snowman")
export("01-near-sit", beside(near_sit("player_m", "teamlead_f"), near_sit("player_f", "teamlead_m")), (1, 3, 4, 6, 12, 20))
w1 = []
for i in range(30):
    im = new(108, 42)
    window(im, 4, 4, min(i, 24), "teamlead_m")
    window(im, 56, 4, min(i, 24), "teamlead_f")
    w1.append(im)
export("02-seat-window", w1, (0, 3, 8, 11, 14, 24))
w2 = []
for i in range(30):
    im = new(160, 78)
    for j, k in enumerate(KEEP):
        window(im, 4 + j % 3 * 52, 3 + j // 3 * 38, min(i, 24), "teamlead_" + "mf"[j % 2], k)
    w2.append(im)
export("02-seat-window-keepers", w2, (3, 8, 14))
export("03-greedy-caught", beside(spill("player_m"), spill("player_f")), (0, 3, 5, 8, 14))
export("04-safe", beside(safe("player_m"), safe("player_f")), (0, 4, 7, 9, 16))
export("05-read-it", beside(read_it("player_m"), read_it("player_f")), (0, 5, 9, 13, 18))
export("06-hop", beside(hop("player_m"), hop("player_f")), (0, 5, 7, 11, 16))
export("07-jacket-slip", slip(), (0, 25, 32, 39))
export("09-promo-shine", beside(shine("player_m"), shine("player_f")), (0, 4, 9, 14))

# 지킴이: 1배 구분용 줄 세우기(윗줄 보통, 아랫줄 막대 낮음, 셋째 줄 시선 피함). 왼쪽 끝은 재킷·플레이어 비교
im = new(8 * 24 + 6, 96)
put(im, "ui/jacket_on_chair_0", 14, 30)
put(im, "ui/jacket_slip_2", 14, 60)
put(im, "player_m/idle_up", 38, 30)
put(im, "player_f/idle_up", 38, 60)
for j, k in enumerate(KEEP):
    for r, s in enumerate(("0", "1", "away")):
        put(im, "keeper/%s_%s" % (k, s), 62 + 24 * j, 30 + 30 * r)
save(im, "10-keepers")
seq = []
for i in range(40):
    im = new(6 * 24 + 4, 34)
    for j, k in enumerate(KEEP):
        low = i >= 16
        put(im, "keeper/%s_%s" % (k, "1" if low else "0"), 14 + 24 * j + ((i % 2) if 14 <= i < 18 else 0), 30)
    seq.append(im)
export("10-keepers-low", seq, (0, 20))
# 게임 안 자리 모습: 책상 앞 의자
im = new(6 * 28 + 4, 52)
for j, k in enumerate(KEEP):
    put(im, "furn/desk_monitor", 16 + 28 * j, 32)
    put(im, "keeper/%s_0" % k, 16 + 28 * j, 48)
save(im, "10-keepers-desk")
# 새 41프레임 전부
im = new(210, 226)
x = y = 2
h = 0
for f in frames:
    if "t434" not in f["file"]:
        continue
    s = F[f["key"]][0]
    if x + s.width > 208:
        x, y, h = 2, y + h + 3, 0
    im.alpha_composite(s, (x, y))
    x, h = x + s.width + 3, max(h, s.height)
save(im, "00-all-frames")
