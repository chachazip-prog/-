#!/usr/bin/env python3
"""T-344 미리보기(4배, 내부 검토 전용).
  art/preview/t344-assets.png  위: 집 현관(+ 플레이어 wave) | 밤 거리(tint 근사 + 창 불빛 겹침 + 버스 출발)
                               아래: 포즈(player/_m/_f idle·wave·high5), 컵 건네기(accomplice 3종), 소품
"""
import os, sys
ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ART, "tools"))
import pixelgen as pg  # noqa: E402


def main():
    pal = pg.load_json(os.path.join(ART, "palette.json"))["colors"]
    leg = pg.load_json(os.path.join(ART, "src", "legend.json"))["keys"]
    frames, _, errs = pg.load_sprites(os.path.join(ART, "src"), leg)
    assert not errs, errs
    by = {f["key"]: f for f in frames}
    col = {k: pg.hex_rgba(v) for k, v in pal.items()}

    def draw(c, key, ox, oy, bottom=False, tint=None, flip=False):
        f = by[key]
        if bottom:
            ox, oy = ox - f["w"] // 2, oy - f["h"]
        for y, r in enumerate(f["rows"]):
            for x, ch in enumerate(r):
                role = pg.resolve_role(ch, leg, f["swap"])
                if role:
                    rgba = col[role]
                    if tint:
                        rgba = tuple(int(rgba[i] * tint[i] / 255) for i in range(3)) + (255,)
                    c.put(ox + (f["w"] - 1 - x if flip else x), oy + y, rgba)

    W = 176 * 2 + 6
    c = pg.Canvas(W, 96 + 112, col["floor"])
    draw(c, "cine/bg_home", 0, 0)
    draw(c, "player_f/wave", 120, 86, True)
    # 밤 거리: 하늘 밤색 + 배경 tint 근사(코드 연출 흉내) + 불빛 겹침(tint 없음)
    night = (70, 80, 130, 255)
    for y in range(96):
        for x in range(176):
            c.put(182 + x, y, night)
    draw(c, "cine/bg_street", 182, 0, tint=(150, 160, 205))
    draw(c, "cine/bg_street_lights", 182, 0)
    draw(c, "cine/bg_transit/bus_go_1", 182 + 120, 90, True, tint=(150, 160, 205))
    draw(c, "player/high5", 182 + 70, 80, True, tint=(150, 160, 205))
    draw(c, "accomplice_m/clap_1", 182 + 86, 80, True, tint=(150, 160, 205))

    y0 = 96 + 30
    x = 4
    for p in ("player", "player_m", "player_f"):
        for n in ("idle_down", "wave", "high5"):
            draw(c, "%s/%s" % (p, n), x + 8, y0, True)
            x += 18
        x += 4
    x = 4
    for p in ("accomplice", "accomplice_m", "accomplice_f"):
        for n in ("idle_down", "cup_0", "cup_1"):
            draw(c, "%s/%s" % (p, n), x + 8, y0 + 30, True)
            x += 18
        x += 4
    y1 = y0 + 60
    draw(c, "cine/bg_transit/bus_go_0", 22, y1, True)
    draw(c, "cine/bg_transit/bus_go_1", 60, y1, True)
    draw(c, "cine/bg_transit/bus_go_1", 98, y1, True, flip=True)
    draw(c, "cine/prop/snack_bag", 130, y1, True)
    draw(c, "cine/prop/flash_beam", 150, y1 - 16)
    draw(c, "cine/prop/flash_beam", 190, y1 - 16, flip=True)
    # 하이파이브 짝 맞춤 예시(플레이어 + 좌우 반전 동료)
    draw(c, "player_m/high5", 250, y1, True)
    draw(c, "player_f/high5", 265, y1, True, flip=True)
    draw(c, "accomplice_f/cup_1", 300, y1, True)
    draw(c, "player/idle_down", 316, y1, True)
    out = os.path.join(ART, "preview", "t344-assets.png")
    c.scaled(4).save(out)
    print("write", out)


if __name__ == "__main__":
    main()
