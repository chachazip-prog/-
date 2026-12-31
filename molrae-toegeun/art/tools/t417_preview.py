#!/usr/bin/env python3
"""T-417 미리보기 → art/preview/req051/ (4배: assets-x4, 1배: assets-x1). 원본을 렌더."""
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

c = pg.Canvas(112, 104, col["floor"])
# 1행: 흰 바탕 / 바닥 / 어두운 바탕
for x, bg in ((4, "white"), (44, "floor"), (64, "dark")):
    c.rect(x, 4, 16, 12, col[bg])
    c.blit(F["ui/journal_mark"], x + 1, 6)
    c.blit(F["prop/tote_bag"], x + 10, 7)
# 2행: 일지 마커(칸 위 -6px) vs 주섬주섬 재료(칸 가운데 + 반짝임)
mats = sorted(k for k in F if k.startswith("craft/") and k.count("/") == 1)[:3]
c.blit(F["ui/journal_mark"], 8, 24)
for i, k in enumerate(mats):
    c.blit(F[k], 26 + 20 * i, 30)
    c.blit(F["fx_mat_glint_1"], 34 + 20 * i, 30)
# 3행: 가방 배치(사양 §4-5, 팀장 발 기준: 오른쪽 +5,-4 / 왼쪽 -11,-4 / 아래 +4,-3)
for i, (k, dx, dy) in enumerate((("teamlead/idle_right", 5, -4), ("teamlead/idle_left", -11, -4),
                                 ("teamlead/idle_down", 4, -3))):
    px, py = 20 + 34 * i, 74  # 발 위치
    c.blit(F[k], px - 10, py - 26)
    c.blit(F["prop/tote_bag"], px + dx, py + dy - 3)
# 재사용 확인: 쿠폰 도장 1배·2배
c.blit(F["ui/coupon_stamp"], 4, 86)
c.blit(F["ui/coupon_stamp"].scaled(2), 20, 81)
out = os.path.join(ART, "preview", "req051")
os.makedirs(out, exist_ok=True)
c.save(os.path.join(out, "assets-x1.png"))
c.scaled(4).save(os.path.join(out, "assets-x4.png"))
