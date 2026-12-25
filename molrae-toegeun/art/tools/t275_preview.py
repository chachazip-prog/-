#!/usr/bin/env python3
"""T-275 미리보기(4배, 내부 검토 전용): art/preview/t275-icons.png. 윗줄 12px, 아랫줄 8px 축소(최근접)."""
import json
import os
import sys

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ART, "tools"))
import pixelgen as pg  # noqa: E402
from t275_src import ICONS  # noqa: E402


def main():
    pal = json.load(open(os.path.join(ART, "palette.json"), encoding="utf-8"))["colors"]
    leg = json.load(open(os.path.join(ART, "src", "legend.json"), encoding="utf-8"))["keys"]
    rgb = lambda h: (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16), 255)
    c = pg.Canvas(len(ICONS) * 16 + 4, 38, rgb(pal["floor"]))
    for i, rows in enumerate(ICONS.values()):
        for y, r in enumerate(rows):
            for x, ch in enumerate(r):
                if leg.get(ch):
                    c.put(4 + i * 16 + x, 2 + y, rgb(pal[leg[ch]]))
        for y in range(8):
            for x in range(8):
                ch = rows[int((y + .5) * 1.5)][int((x + .5) * 1.5)]
                if leg.get(ch):
                    c.put(6 + i * 16 + x, 20 + y, rgb(pal[leg[ch]]))
    out = os.path.join(ART, "preview", "t275-icons.png")
    c.scaled(4).save(out)
    print("write", out)


if __name__ == "__main__":
    main()
