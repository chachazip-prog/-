#!/usr/bin/env python3
"""T-424 미리보기 → art/preview/req052/ (4배: assets-x4, 1배: assets-x1). 원본을 렌더."""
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

c = pg.Canvas(96, 120, col["floor"])


def bar(x, y, ratio, fill):
    c.blit(F["ui/seat_bar_frame"], x, y)
    c.rect(x + 1, y + 1, round(18 * ratio), 2, col[fill])


# 1행: 빈 의자(비교) / 걸림 / 흘러내림 / 팀장 빈 의자(비교), 흰 바탕의 아이콘
for i, k in enumerate(("furn/chair", "ui/jacket_on_chair_0", "ui/jacket_on_chair_1", "furn/chair_high_jacket")):
    c.blit(F[k], 4 + 22 * i, 4)
# 2행: 책상 + 의자 + 막대(가득 / 30%)
for i, (j, r, fill) in enumerate((("ui/jacket_on_chair_0", 1.0, "cool"), ("ui/jacket_on_chair_1", 0.28, "point2"))):
    x = 14 + 40 * i
    bar(x - 2, 26, r, fill)
    c.blit(F["furn/desk_monitor"], x, 32)
    c.blit(F[j], x, 48)
# 3행: 표 계산 화면 겹침 전/후, 플레이어 착석 크기 비교
c.blit(F["furn/desk_monitor"], 4, 70)
c.blit(F["furn/desk_monitor"], 26, 70)
c.blit(F["ui/monitor_sheet"], 30, 72)
c.blit(F["player/idle_up"], 48, 62)
c.blit(F["ui/jacket_on_chair_0"], 72, 72)
# 4행: 아이콘, 막대, 재사용하는 '?'
c.blit(F["ui/jacket_icon"], 4, 96)
bar(16, 98, 0.6, "cool")
for i in range(3):
    c.blit(F["fx/huh_%d" % i], 42 + 16 * i, 94)
out = os.path.join(ART, "preview", "req052")
os.makedirs(out, exist_ok=True)
c.save(os.path.join(out, "assets-x1.png"))
c.scaled(4).save(os.path.join(out, "assets-x4.png"))
