#!/usr/bin/env python3
"""T-313 미리보기(4배, 내부 검토 전용).
  art/preview/t313-street.png  거리 배경(낮 하늘색 채움) + 교통 소품 + 플레이어 기지개
  art/preview/t313-assets.png  포즈(player/_m/_f stretch·slump), 박수(accomplice 3종), 소품, 겹침(휴대폰 게임·주머니 전조, 바디 A/B 남녀), 헛기침 아이콘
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

    def draw(c, key, ox, oy, bottom=False):
        f = by[key]
        if bottom:  # oy = 발밑 y, 가운데 x
            ox, oy = ox - f["w"] // 2, oy - f["h"]
        for y, r in enumerate(f["rows"]):
            for x, ch in enumerate(r):
                role = pg.resolve_role(ch, leg, f["swap"])
                if role:
                    c.put(ox + x, oy + y, col[role])

    # 1) 거리
    c = pg.Canvas(176, 96, (150, 205, 245, 255))
    draw(c, "cine/bg_street", 0, 0)
    draw(c, "cine/bg_transit/gate", 20, 80, True)
    draw(c, "cine/bg_transit/gate_open", 46, 80, True)
    draw(c, "player_f/stretch_1", 70, 80, True)
    draw(c, "player_m/stretch_0", 86, 80, True)
    draw(c, "cine/bg_transit/bus_stop", 112, 80, True)
    draw(c, "cine/bg_transit/bus", 136, 82, True)
    draw(c, "accomplice_f/clap_1", 160, 80, True)
    out = os.path.join(ART, "preview", "t313-street.png")
    c.scaled(4).save(out)
    print("write", out)

    # 2) 에셋 보드
    c = pg.Canvas(276, 108, col["floor"])
    x = 2
    for p in ("player", "player_m", "player_f"):
        for n in ("idle_down",):
            draw(c, p + "/" + n, x + 8, 26, True)
            x += 17
        for n in ("stretch_0", "stretch_1", "slump"):
            draw(c, "%s/%s" % (p, n), x + 8, 26, True)
            x += 17
    x = 2
    for p in ("accomplice", "accomplice_m", "accomplice_f"):
        for n in ("idle_down", "clap_0", "clap_1"):
            draw(c, "%s/%s" % (p, n), x + 8, 52, True)
            x += 17
    for i, n in enumerate(("paper_stack", "postit", "icecream", "menu")):
        draw(c, "cine/prop/" + n, 60 + i * 20, 86)
    # 명패 + 반짝
    for i in range(2):
        draw(c, "fx/desk_deco/nameplate", 150 + i * 20, 86)
        draw(c, "cine/prop/plate_shine_%d" % i, 150 + i * 20, 86)
    x = 2
    for npc in ("bg_a", "bg_a_f", "bg_b", "bg_b_f"):
        k = "a" if npc.startswith("bg_a") else "b"
        for ov in ("", "fx/phone_game/" + k, "fx/phone_pocket/%s_0" % k, "fx/phone_pocket/%s_1" % k):
            draw(c, npc + "/sit_type_0", x, 56)
            if ov:
                draw(c, ov, x, 56)
            x += 17
    draw(c, "ui/action_icon/cough", 2, 82)
    draw(c, "ui/action_icon/sneak_out", 22, 82)
    out = os.path.join(ART, "preview", "t313-assets.png")
    c.scaled(4).save(out)
    print("write", out)


if __name__ == "__main__":
    main()
