#!/usr/bin/env python3
"""T-226 미리보기(4배, 내부 검토 전용): art/preview/t226-ranks.png. 직급별 남녀 정면·오른쪽 + 책상 장식 누적."""
import os
import sys

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ART, "tools"))
import pixelgen as pg  # noqa: E402
import t149_preview as base  # noqa: E402
from t178_preview import Ctx  # noqa: E402
from t226_src import GEAR_ORDER, DESK_ORDER  # noqa: E402


def main():
    ctx = Ctx()
    col = ctx.colors
    W, H = 7 * 34 + 6, 8 + 4 * 30 + 24
    c = pg.Canvas(W, H, col["floor"])
    for i in range(7):  # 0 = 인턴(소품 없음), 1~6
        x = 6 + i * 34
        g = None if i == 0 else GEAR_ORDER[i - 1]
        for r, (sex, d, gk) in enumerate([("m", "down", "down"), ("f", "down", "down"), ("m", "idle_right", "right"),
                                          ("f", "idle_right", "right")]):
            key = "player_%s/%s" % (sex, "idle_down" if d == "down" else d)
            y = 8 + r * 30
            base.put(c, ctx.by, ctx.legend, ctx.colors, ctx.pal, key, x, y, True)
            if g:
                ctx.put(c, "fx/rank_gear/%s_%s" % (g, gk), x, y)
    for i in range(7):
        x = 6 + i * 34
        yy = 8 + 4 * 30 + 4
        pg_c = pg.Canvas(16, 16, col["wood"])
        c.blit(pg_c, x, yy)
        for n in DESK_ORDER[:i]:
            ctx.put(c, "fx/desk_deco/" + n, x, yy)
    out = os.path.join(ART, "preview", "t226-ranks.png")
    c.scaled(4).save(out)
    print("write", out)


if __name__ == "__main__":
    main()
