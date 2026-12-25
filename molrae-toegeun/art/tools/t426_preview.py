#!/usr/bin/env python3
"""T-426 미리보기 → art/preview/req053/ (-x1 = 게임 논리 1배, -x4 = 4배). 원본을 렌더.

  ranks-proposal  직급 7(열) x 남녀 x 정면·옆·뒤·위장·들고 걷기, 제안 색
  ranks-spec      같은 표, req053-spec §1-3 색(비교용)
  ranks-motion    걷기·특수 포즈에서 겹침 어긋남 확인
  ui              '?' 버튼, 경로 점
"""
import os
import sys

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ART, "tools"))
import pixelgen as pg  # noqa: E402

pal = pg.load_json(os.path.join(ART, "palette.json"))
col = {k: pg.hex_rgba(v) for k, v in pal["colors"].items()}
legend = pg.load_json(os.path.join(ART, "src", "legend.json"))["keys"]
frames, _, errs = pg.load_sprites(os.path.join(ART, "src"), legend)
assert not errs, errs
F = {f["key"]: f for f in frames}
TABLE = pg.load_json(os.path.join(ART, "data", "t426-overlay-table.json"))
pg.FONT.update({"3": "110001010001110", "4": "101101111001001", "5": "111100110001110", "6": "011100111101111", "7": "111001010010010"})
OUT = os.path.join(ART, "preview", "req053")

# (표기, 제안 shirt, 제안 shirt_sh, 사양 shirt, 사양 shirt_sh, 머리, 목, 손)
RANKS = [
    ("1", None, None, None, None, 0, None, None),
    ("2", "#f2f4f8", "#a9b5c9", "#3f8fd9", "#2b67a6", 0, None, "pen"),
    ("3", "#cf9a56", "#f2f4f8", "#dfe6ee", "#5a7fa3", 1, "scarf", None),
    ("4", "#2f4a7d", "#1e3158", "#e3e8ee", "#44546a", 1, "tie", "tablet"),
    ("5", "#7b5a43", "#54392a", "#e3e8ee", "#6b5d52", 2, "tie", "tablet"),
    ("6", "#a3adba", "#6d7887", "#e3e8ee", "#7a8b99", 2, "scarf", "case"),
    ("7", "#2e3440", "#1d212b", "#e3e8ee", "#2e3440", 2, "pin", "tumbler"),
]


def person(v, frame, rank, spec=False):
    _, p, ps, sp, sps, hair, neck, hand = rank
    if spec:
        p, ps = sp, sps
        hand = "pen" if rank[0] == "3" else hand
    c2 = dict(col)
    if p:
        c2.update(shirt=pg.hex_rgba(p), shirt_sh=pg.hex_rgba(ps))
    f = F["player_%s/%s" % (v, frame)]
    img = pg.render(f, legend, c2)
    off = f["h"] - 26
    d = next((x for x in ("up", "left", "right") if ("_" + x) in frame), "down")
    if hair and frame not in TABLE["hideHair"]:
        img.blit(pg.render(F["fx/hair/%s_h%d_%s" % (v, hair, d)], legend, col), 0, off + TABLE["headDy"].get(frame, 0))
    for slot, g in (("neck", neck), ("hand", hand)):
        if g and d != "up" and frame.startswith(tuple(TABLE["gearShow"][slot])):
            g_img = pg.render(F["fx/rank_gear/%s_%s" % (g, "down" if d == "down" else "right")], legend, col)
            img.blit(g_img, 0, off + TABLE["headDy"].get(frame, 0), flip=d == "left")
    return img


ROWS = ["idle_down", "idle_right", "idle_up", "walk_left_1", "caught", "disguise", "carry_box_down_0"]


MOTION = ["walk_down_0", "walk_down_1", "walk_right_2", "walk_right_3", "pose_breath_right_1", "pose_nap_on_sofa_down_0",
          "wave", "high5", "slump", "pose_read_document_right"]


def board(spec, rows=ROWS):
    c = pg.Canvas(10 + 26 * 7, 10 + 30 * len(rows) * 2, col["floor"])
    for i, r in enumerate(RANKS):
        pg.draw_text(c, r[0], 20 + 26 * i, 2, col["outline"])
    for j, fr in enumerate(rows):
        for k, v in enumerate("mf"):
            y = 10 + 30 * (2 * j + k)
            pg.draw_text(c, v.upper(), 2, y + 10, col["outline"])
            for i, r in enumerate(RANKS):
                im = person(v, fr, r, spec)
                c.blit(im, 12 + 26 * i, y + 26 - im.h)
    return c


def save(c, name):
    c.save(os.path.join(OUT, name + "-x1.png"))
    c.scaled(4).save(os.path.join(OUT, name + "-x4.png"))


def diff_report(spec):
    for fr in ("idle_down", "idle_right", "idle_up"):
        out = []
        for a, b in zip(RANKS, RANKS[1:]):
            n = []
            for v in "mf":
                x, y = person(v, fr, a, spec).px, person(v, fr, b, spec).px
                n.append(sum(1 for p, q in zip(x, y) if sum(abs(s - t) for s, t in zip(p, q)) > 90))
            out.append("%s>%s %d/%d" % (a[0], b[0], *n))
        print("spec" if spec else "제안", fr, "뚜렷이 바뀐 px(남/여):", ", ".join(out))


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    save(board(False), "ranks-proposal")
    save(board(True), "ranks-spec")
    save(board(False, MOTION), "ranks-motion")
    u = pg.Canvas(90, 34, col["floor"])
    u.blit(pg.render(F["craft/ui/help"], legend, col), 4, 9)
    u.blit(pg.render(F["craft/ui/bag"], legend, col), 18, 6)
    orange = dict(col, white=pg.hex_rgba("#ff8a1f"))
    for i in range(5):
        u.blit(pg.render(F["ui/path_dot"], legend, orange if i in (2, 3) else dict(col, white=col["point2"])), 6 + 16 * i, 28)
    save(u, "ui")
    diff_report(False)
    diff_report(True)
