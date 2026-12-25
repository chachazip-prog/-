#!/usr/bin/env python3
"""T-436 미리보기 → art/preview/req055/ (1배·4배). 표준 라이브러리만.
icons = 흰 판·회색·바닥 위 5종 + 기존 할 일 아이콘 비교, map = 180x320 지도 프롤로그 견본(벽·길·글자 자리는 막대).

  python3 art/tools/t436_preview.py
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
F = {f["key"]: pg.render(f, legend, col) for f in frames}
OUT = os.path.join(ART, "preview", "req055")
os.makedirs(OUT, exist_ok=True)
NEW = ["icon_face_player_m", "icon_face_player_f", "icon_face_teamlead_m", "icon_face_teamlead_f", "icon_unknown"]
OLD = ["icon_coffee", "icon_snack", "icon_restroom", "icon_print", "icon_leave", "ui/lock"]


def save(c, name):
    c.save(os.path.join(OUT, name + "-x1.png"))
    c.scaled(4).save(os.path.join(OUT, name + "-x4.png"))


def icons():
    keys = NEW + OLD
    c = pg.Canvas(len(keys) * 16 + 4, 3 * 16 + 4, col["white"])
    for j, bg in enumerate(("white", "light", "floor")):
        c.rect(0, 2 + j * 16, c.w, 16, col[bg])
        for i, k in enumerate(keys):
            c.blit(F[k], 4 + i * 16 + (8 if i >= len(NEW) else 0) - (4 if i >= len(NEW) else 0), 4 + j * 16)
    save(c, "icons")


def map_mock():
    c = pg.Canvas(180, 320, col["white"])

    def box(x, y, w, h, fill):
        c.rect(x, y, w, h, col["outline"])
        c.rect(x + 1, y + 1, w - 2, h - 2, col[fill])

    def line(x0, x1, y):
        c.rect(min(x0, x1), y, abs(x1 - x0) + 1, 1, col["mid"])

    def bar(x, y, w):
        c.rect(x, y, w, 5, col["dark"])

    bar(50, 12, 80)
    bar(40, 270, 100)
    bar(56, 308, 68)
    box(50, 44, 80, 200, "floor")
    for y in (70, 110, 150, 190):
        c.rect(62, y, 20, 16, col["wall_sh"])
        c.rect(98, y, 20, 16, col["wall_sh"])
    # (아이콘 키, 왼쪽 기둥?, 화면 y, 지도 칸 x)
    items = [("icon_leave", True, 60, 56), ("icon_face_teamlead_m", False, 74, 108), ("icon_coffee", False, 100, 122),
             ("icon_face_teamlead_f", True, 112, 56), ("icon_unknown", False, 134, 90), ("icon_face_player_m", True, 170, 72),
             ("icon_print", False, 184, 108), ("icon_snack", True, 186, 72), ("icon_face_player_f", True, 216, 72),
             ("icon_unknown", False, 222, 106)]
    for key, left, y, mx in items:
        ix = 24 if left else 144
        line(ix + 13 if left else ix - 2, mx, y + 5)
        c.rect(mx - 1, y + 4, 3, 3, col["outline"])
        c.blit(F[key], ix, y)
    for i, k in enumerate(("icon_coffee", "icon_snack", "icon_restroom", "ui/lock")):
        c.blit(F[k], 60 + i * 18, 286)
    save(c, "map-mock")


icons()
map_mock()
