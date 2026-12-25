#!/usr/bin/env python3
"""T-381 미리보기 → art/preview/req049/icons-x4.png. 생성 결과(시트)를 읽지 않고 원본을 렌더."""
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

mats = "postit pen mug mix stamp ink mirror clip".split()
items = "stamp_set plan coffee mirror clip report".split()
c = pg.Canvas(150, 118, col["floor"])


def put(k, x, y):
    c.blit(F[k], x, y)


for i, m in enumerate(mats):  # 1행 재료, 2행 만든 물건 (바닥 위)
    put("craft/" + m, 4 + 18 * i, 4)
for i, m in enumerate(items):
    put("craft/i/" + m, 4 + 18 * i, 22)
floor = F.get("floor_a") or next((v for k, v in F.items() if k.startswith("tile/floor")), None)
for i, m in enumerate(mats):  # 3행 타일 위 + 반짝
    if floor:
        c.blit(floor, 2 + 18 * i, 40)
    put("craft/" + m, 4 + 18 * i, 42)
    put("fx_mat_glint_%d" % (i % 3), 12 + 18 * i, 40)
# 가방: 빈 틀 / 사용 상태
put("craft/ui/bag", 4, 64)
put("craft/ui/bag", 76, 64)
for i, (slot, icon, dot) in enumerate([("slot_mat", "craft/stamp", None), ("slot_mat", "craft/ink", None),
                                        ("slot_item", "craft/i/coffee", "dot_safe"),
                                        ("slot_item", "craft/i/mirror", "dot_safe")]):
    x = 78 + 16 * i
    put("craft/ui/" + slot, x, 66)
    put(icon, x + 1, 67)
    if dot:
        put("craft/ui/" + dot, x + 10, 63)
put("craft/ui/slot_sel", 78, 66)
put("craft/ui/slot_sel", 94, 66)
put("craft/ui/plus", 90, 57)
put("craft/ui/bar_bg", 111, 80)
c.rect(112, 81, 6, 1, col["cool_sh"])
for i, n in enumerate(["slot_empty", "slot_mat", "slot_item", "slot_sel"]):
    put("craft/ui/" + n, 4 + 18 * i, 88)
for i, n in enumerate(["dot_mission", "dot_safe", "dot_score", "plus"]):
    put("craft/ui/" + n, 80 + 10 * i, 92)
put("craft/ui/bar_bg", 122, 92)
put("craft/ui/bar_fill", 123, 93)
for i in range(3):
    put("fx_mat_glint_%d" % i, 4 + 10 * i, 108)
out = os.path.join(ART, "preview", "req049", "icons-x4.png")
c.scaled(4).save(out)
print(out, "floor tile" if floor else "no floor tile")
