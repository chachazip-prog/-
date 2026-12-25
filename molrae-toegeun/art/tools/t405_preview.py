#!/usr/bin/env python3
"""T-405 미리보기 → art/preview/req050/ (4배: assets-x4, 1배: assets-x1). 원본을 렌더."""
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

icons = ["ui/icon_returning", "ui/trait_quick", "ui/trait_careful", "ui/trait_calm", "ui/trait_steady"]
c = pg.Canvas(96, 80, col["floor"])
for i, k in enumerate(icons):  # 1행 흰 바탕, 2행 바닥, 3행 비교(기존 UI 8px)
    c.rect(4 + 18 * i, 4, 12, 12, col["white"])
    c.blit(F[k], 6 + 18 * i, 6)
    c.blit(F[k], 6 + 18 * i, 22)
for i, k in enumerate(["ui/lock", "ui/star_8", "ui/item_check", "mark/gender_same_s"]):
    c.blit(F[k], 6 + 18 * i, 36)
# 팀원 머리 좌우 배치(사양 §2-4·§4-2) + 탕비실 소품
body = F["bg_a/idle_down"]
c.blit(body, 14, 52)
c.blit(F["ui/icon_returning"], 14 + 10 - 13, 52 + 26 - 22)
c.blit(F["ui/trait_quick"], 14 + 10 + 6, 52 + 26 - 22)
c.blit(F["tile/floor_pantry"], 48, 60)
c.blit(F["prop_snack_box"], 48, 60)
c.blit(F["prop_snack_box"], 70, 60)
out = os.path.join(ART, "preview", "req050")
os.makedirs(out, exist_ok=True)
c.save(os.path.join(out, "assets-x1.png"))
c.scaled(4).save(os.path.join(out, "assets-x4.png"))
